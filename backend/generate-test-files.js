import { PDFDocument } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function generateTestPdf() {
  const doc = await PDFDocument.create();
  
  // Add page 1
  const page1 = doc.addPage([600, 400]);
  page1.drawText('PrintEasy Test Document - Page 1', { x: 50, y: 350, size: 20 });
  page1.drawText('This document has exactly 2 pages to verify page counts and pricing formulas.', { x: 50, y: 300, size: 12 });
  
  // Add page 2
  const page2 = doc.addPage([600, 400]);
  page2.drawText('PrintEasy Test Document - Page 2', { x: 50, y: 350, size: 20 });
  page2.drawText('Sheet-based double-sided pricing will calculate this as 1 sheet total.', { x: 50, y: 300, size: 12 });

  const pdfBytes = await doc.save();
  
  const testFilesDir = path.resolve(__dirname, '../test-files');
  if (!fs.existsSync(testFilesDir)) {
    fs.mkdirSync(testFilesDir, { recursive: true });
  }

  const outputPath = path.join(testFilesDir, 'sample-2pages.pdf');
  fs.writeFileSync(outputPath, pdfBytes);
  console.log(`Successfully generated 2-page test PDF at: ${outputPath}`);
}

generateTestPdf().catch(console.error);
