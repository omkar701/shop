import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { exec, execSync } from 'child_process';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configurations
const API_URL = process.env.API_URL || 'http://localhost:5000/api';
const SIMULATION_MODE = process.env.SIMULATION_MODE !== 'false'; // true by default
const POLL_INTERVAL = parseInt(process.env.POLL_INTERVAL || '5000', 10);
const TEMP_DIR = path.resolve(__dirname, './temp');

// Target Printer Configuration Names (Matches routing rules)
const PRINTER_BW = 'HP_LaserJet_BW';
const PRINTER_COLOR = 'Epson_Color';

// Ensure temp directory exists for downloads
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

console.log('===================================================');
console.log(' Starting PrintEasy Windows Print Agent...');
console.log(` API Endpoint: ${API_URL}`);
console.log(` Running in: ${SIMULATION_MODE ? 'SIMULATION MODE (Mock Prints)' : 'PRODUCTION MODE (Physical Prints)'}`);
console.log('===================================================');

// 1. Broadcast Heartbeat (Periodically reports online status for both printers)
async function sendHeartbeat() {
  try {
    await axios.post(`${API_URL}/printers/heartbeat`, { name: PRINTER_BW, status: 'Online' });
    await axios.post(`${API_URL}/printers/heartbeat`, { name: PRINTER_COLOR, status: 'Online' });
  } catch (error) {
    console.error('[Heartbeat Error] Failed to reach backend API:', error.message);
  }
}

// 2. Download File Helper
async function downloadFile(filename, localPath) {
  const url = `${API_URL}/print-queue/download/${filename}`;
  const writer = fs.createWriteStream(localPath);

  const response = await axios({
    url,
    method: 'GET',
    responseType: 'stream'
  });

  response.data.pipe(writer);

  return new Promise((resolve, reject) => {
    writer.on('finish', resolve);
    writer.on('error', reject);
  });
}

// 3. Print PDF/Image Document using SumatraPDF
function printPdfOrImage(filePath, printerName, copies, paperSize, printSide) {
  return new Promise((resolve, reject) => {
    // Check if SumatraPDF.exe exists locally or in system path
    const localSumatra = path.join(__dirname, 'SumatraPDF.exe');
    let sumatraPath = 'SumatraPDF'; // Default to path

    if (fs.existsSync(localSumatra)) {
      sumatraPath = `"${localSumatra}"`;
    }

    // Map duplex options
    const duplexSetting = printSide === 'Double Side' ? 'duplex' : 'simplex';
    
    // Construct SumatraPDF printing settings flag
    const printSettings = `${copies}x,${duplexSetting},paper=${paperSize},noscale`;
    const cmd = `${sumatraPath} -print-to "${printerName}" -print-settings "${printSettings}" "${filePath}"`;

    console.log(`[Print Command] Executing: ${cmd}`);

    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        console.error('[SumatraPDF Error]:', stderr || err.message);
        // Fallback: Check if print completed despite warnings
        return reject(new Error(`SumatraPDF failed: ${stderr || err.message}`));
      }
      console.log(`[Print Command Output]: Print job dispatched successfully.`);
      resolve();
    });
  });
}

// 4. Print Word Document using PowerShell COM interface
function printDocxViaPowerShell(filePath, printerName) {
  return new Promise((resolve, reject) => {
    // Headless silent MS Word automation script
    const psScript = `
      $word = New-Object -ComObject Word.Application
      $word.Visible = $false
      $word.ActivePrinter = "${printerName}"
      $doc = $word.Documents.Open("${filePath}")
      $doc.PrintOut()
      $doc.Close()
      $word.Quit()
    `;

    const tempPsFile = path.join(TEMP_DIR, 'print-job.ps1');
    fs.writeFileSync(tempPsFile, psScript, 'utf8');

    // Run powershell command bypassing execution policy
    const cmd = `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${tempPsFile}"`;
    console.log(`[DOCX Print Command] Executing: ${cmd}`);

    exec(cmd, (err, stdout, stderr) => {
      // Cleanup temp script
      if (fs.existsSync(tempPsFile)) fs.unlinkSync(tempPsFile);

      if (err) {
        console.error('[PowerShell DOCX Error]:', stderr || err.message);
        return reject(new Error(`PowerShell print failed: ${stderr || err.message}`));
      }
      console.log(`[DOCX Output]: Word automation print job dispatched.`);
      resolve();
    });
  });
}

// 5. Main Poll Loop
async function pollPrintQueue() {
  try {
    const response = await axios.get(`${API_URL}/print-queue/next`);
    const { job } = response.data;

    if (!job) {
      // No queued jobs
      return;
    }

    console.log(`\n[Job Found] Processing Order: ${job.order_id}`);
    console.log(`File: ${job.file_name} (${job.page_count} Pages)`);
    console.log(`Config: ${job.print_color} | ${job.print_side} | ${job.paper_size} | ${job.copies} Copies`);
    console.log(`Target Printer: ${job.printer_name}`);

    // Update status to Printing
    await axios.post(`${API_URL}/print-queue/status`, {
      orderId: job.order_id,
      status: 'Printing'
    });

    const localFilePath = path.join(TEMP_DIR, job.file_path);

    try {
      console.log('[Downloader] Downloading print file...');
      await downloadFile(job.file_path, localFilePath);
      console.log('[Downloader] Download completed.');

      if (SIMULATION_MODE) {
        // Mock Printing (Wait 4 seconds to simulate printing sheets)
        console.log(`[SIMULATOR] Printing sheets on ${job.printer_name} (${job.copies} Copies)...`);
        await new Promise(res => setTimeout(res, 4000));
        console.log('[SIMULATOR] Print complete.');
      } else {
        // Production Printing
        const ext = job.file_name.split('.').pop().toLowerCase();
        
        if (ext === 'docx') {
          // Print DOCX via MS Word COM object
          await printDocxViaPowerShell(localFilePath, job.printer_name);
        } else {
          // Print PDF, JPG, PNG via SumatraPDF
          await printPdfOrImage(localFilePath, job.printer_name, job.copies, job.paper_size, job.print_side);
        }
      }

      // Update status to Completed
      await axios.post(`${API_URL}/print-queue/status`, {
        orderId: job.order_id,
        status: 'Completed'
      });
      console.log(`[Job Success] Order ${job.order_id} completed successfully.`);

      // Clean up download file
      if (fs.existsSync(localFilePath)) {
        fs.unlinkSync(localFilePath);
      }
    } catch (jobError) {
      console.error(`[Job Failed] Order ${job.order_id} encountered an error:`, jobError.message);
      
      // Update status to Failed
      await axios.post(`${API_URL}/print-queue/status`, {
        orderId: job.order_id,
        status: 'Failed',
        errorMessage: jobError.message
      });

      // Clean up download file if exists
      if (fs.existsSync(localFilePath)) {
        fs.unlinkSync(localFilePath);
      }
    }

  } catch (error) {
    console.error('[Poller Error] Connection issue during poll:', error.message);
  }
}

// Start heartbeats
sendHeartbeat();
setInterval(sendHeartbeat, 10000); // Heartbeat every 10s

// Start polling
setInterval(pollPrintQueue, POLL_INTERVAL);
console.log(`[Poller Active] Checking for paid queue jobs every ${POLL_INTERVAL / 1000}s...`);
