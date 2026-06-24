import express from 'express';
import { getDb } from '../db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// Get Printers list (all users can view printer list/status)
router.get('/', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const printers = await db.all('SELECT * FROM printers');
    res.json({ printers });
  } catch (error) {
    console.error('Fetch printers error:', error);
    res.status(500).json({ error: 'Failed to fetch printers.' });
  }
});

// Update Printer settings (Admin Only)
router.put('/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { name, status } = req.body;

  if (!name && !status) {
    return res.status(400).json({ error: 'Printer name or status is required.' });
  }

  try {
    const db = await getDb();
    const printer = await db.get('SELECT * FROM printers WHERE id = ?', [id]);
    if (!printer) {
      return res.status(404).json({ error: 'Printer record not found.' });
    }

    const newName = name || printer.name;
    const newStatus = status || printer.status;

    await db.run(
      'UPDATE printers SET name = ?, status = ?, last_seen = CURRENT_TIMESTAMP WHERE id = ?',
      [newName, newStatus, id]
    );

    res.json({
      message: 'Printer settings updated successfully.',
      printer: { ...printer, name: newName, status: newStatus }
    });
  } catch (error) {
    console.error('Update printer error:', error);
    res.status(500).json({ error: 'Failed to update printer settings.' });
  }
});

// Agent Heartbeat (Agent updates status periodically)
router.post('/heartbeat', async (req, res) => {
  const { name, status } = req.body;

  if (!name || !status) {
    return res.status(400).json({ error: 'Printer name and status are required for heartbeat.' });
  }

  try {
    const db = await getDb();
    
    // Check if printer exists
    const printer = await db.get('SELECT * FROM printers WHERE name = ?', [name]);
    if (printer) {
      await db.run(
        'UPDATE printers SET status = ?, last_seen = CURRENT_TIMESTAMP WHERE name = ?',
        [status, name]
      );
      return res.json({ message: 'Heartbeat recorded successfully.' });
    } else {
      // If a new printer connects, register it automatically
      // Default type is BW unless Epson/Color is in name
      const type = name.toLowerCase().includes('color') ? 'COLOR' : 'BW';
      await db.run(
        'INSERT INTO printers (name, type, status, last_seen) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
        [name, type, status]
      );
      return res.json({ message: 'New printer registered and heartbeat recorded.' });
    }
  } catch (error) {
    console.error('Heartbeat error:', error);
    res.status(500).json({ error: 'Heartbeat processing failed.' });
  }
});

export default router;
