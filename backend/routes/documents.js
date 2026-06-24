import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { PDFDocument } from 'pdf-lib';
import AdmZip from 'adm-zip';
import { getDb } from '../db.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure uploads directory exists
const uploadsDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer Storage Configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

// File filter for supported formats
const fileFilter = (req, file, cb) => {
  const allowedExts = ['.pdf', '.docx', '.jpg', '.jpeg', '.png'];
  const ext = path.extname(file.originalname).toLowerCase();
  
  if (allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Supported formats are: PDF, DOCX, JPG, JPEG, PNG.'));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB file size limit
});

// Document Page Counter Logic
async function countPages(filePath, ext) {
  if (ext === '.pdf') {
    const fileBuffer = fs.readFileSync(filePath);
    const pdfDoc = await PDFDocument.load(fileBuffer, { 
      ignoreEncryption: true 
    });
    return pdfDoc.getPageCount();
  } else if (ext === '.docx') {
    try {
      const zip = new AdmZip(filePath);
      const zipEntries = zip.getEntries();
      const appXmlEntry = zipEntries.find(entry => entry.entryName === 'docProps/app.xml');
      
      if (!appXmlEntry) {
        // Fallback if metadata app.xml not found
        return 1;
      }
      
      const xmlString = appXmlEntry.getData().toString('utf8');
      const matches = xmlString.match(/<Pages>(\d+)<\/Pages>/);
      return matches ? parseInt(matches[1], 10) : 1;
    } catch (err) {
      console.error('Error counting DOCX pages, falling back to 1:', err);
      return 1;
    }
  } else {
    // Images: JPG, JPEG, PNG
    return 1;
  }
}

// Upload file endpoint
router.post('/upload', authenticateToken, (req, res) => {
  upload.single('file')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    
    try {
      const pageCount = await countPages(req.file.path, ext);
      
      const db = await getDb();
      const result = await db.run(
        'INSERT INTO documents (file_name, file_path, file_size, file_type, page_count) VALUES (?, ?, ?, ?, ?)',
        [
          req.file.originalname,
          req.file.filename, // Store unique filename in DB
          req.file.size,
          ext.substring(1).toUpperCase(), // PDF, DOCX, JPG, etc.
          pageCount
        ]
      );

      res.status(201).json({
        message: 'File uploaded and parsed successfully.',
        document: {
          id: result.lastID,
          file_name: req.file.originalname,
          file_size: req.file.size,
          file_type: ext.substring(1).toUpperCase(),
          page_count: pageCount
        }
      });
    } catch (parseError) {
      console.error('Error parsing document:', parseError);
      // Clean up file on parse failure
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      res.status(500).json({ error: 'Failed to process document pages. The file might be corrupted.' });
    }
  });
});

export default router;
