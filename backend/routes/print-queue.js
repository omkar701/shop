import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { getDb } from '../db.js';

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper to resolve document paths
const uploadsDir = path.resolve(__dirname, '../uploads');

// 1. Get next queued job for print agent
router.get('/next', async (req, res) => {
  try {
    const db = await getDb();
    
    // Find oldest queued job
    const job = await db.get(
      `SELECT pq.id as queue_id, pq.status as queue_status, o.id as order_id, o.paper_size, o.print_side, o.print_color, o.copies, o.printer_name,
              d.id as document_id, d.file_name, d.file_path, d.file_size, d.file_type, d.page_count
       FROM print_queue pq
       JOIN orders o ON pq.order_id = o.id
       JOIN documents d ON o.document_id = d.id
       WHERE pq.status = 'Queued'
       ORDER BY pq.created_at ASC
       LIMIT 1`
    );

    if (!job) {
      return res.json({ job: null });
    }

    res.json({ job });
  } catch (error) {
    console.error('Fetch next job error:', error);
    res.status(500).json({ error: 'Failed to retrieve next print job.' });
  }
});

// 2. Download document file for print agent
router.get('/download/:filename', async (req, res) => {
  const { filename } = req.params;
  const filePath = path.join(uploadsDir, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Document file not found on server.' });
  }

  res.download(filePath);
});

// 3. Update job status from print agent
router.post('/status', async (req, res) => {
  const { orderId, status, errorMessage } = req.body;

  if (!orderId || !status) {
    return res.status(400).json({ error: 'Order ID and status are required.' });
  }

  const allowedStatuses = ['Queued', 'Printing', 'Completed', 'Failed'];
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid print status.' });
  }

  try {
    const db = await getDb();
    
    // Check if order exists
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    // Map print agent status to database statuses
    let orderStatus = 'Queued';
    let queueStatus = status;

    if (status === 'Printing') {
      orderStatus = 'Printing';
    } else if (status === 'Completed') {
      orderStatus = 'Ready For Pickup';
    } else if (status === 'Failed') {
      orderStatus = 'Queued'; // Re-queue or park the order
    }

    // Update print queue table
    await db.run(
      `UPDATE print_queue 
       SET status = ?, error_message = ?, printed_at = ?
       WHERE order_id = ?`,
      [queueStatus, errorMessage || null, status === 'Completed' ? new Date().toISOString() : null, orderId]
    );

    // Update order status
    await db.run(
      `UPDATE orders 
       SET order_status = ?, updated_at = CURRENT_TIMESTAMP 
       WHERE id = ?`,
      [orderStatus, orderId]
    );

    // Create log message
    let logMessage = `Print agent updated status to: ${status}.`;
    if (status === 'Failed') {
      logMessage += ` Error: ${errorMessage}`;
    }
    
    await db.run(
      `INSERT INTO print_logs (order_id, printer_name, message, log_level) 
       VALUES (?, ?, ?, ?)`,
      [orderId, order.printer_name, logMessage, status === 'Failed' ? 'ERROR' : 'INFO']
    );

    // Clean up queue entry if print is complete
    if (status === 'Completed') {
      await db.run('DELETE FROM print_queue WHERE order_id = ?', [orderId]);
    }

    res.json({
      success: true,
      message: 'Status updated and logged successfully.'
    });
  } catch (error) {
    console.error('Update status error:', error);
    res.status(500).json({ error: 'Failed to update print status.' });
  }
});

export default router;
