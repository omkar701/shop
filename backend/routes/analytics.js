import express from 'express';
import { getDb } from '../db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// 1. Dashboard Stats Endpoint (Admin Only)
router.get('/dashboard-stats', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const db = await getDb();

    // Key KPIs
    const totalRevenue = await db.get("SELECT SUM(total_amount) as total FROM orders WHERE payment_status = 'Paid'");
    const totalOrders = await db.get("SELECT COUNT(*) as total FROM orders WHERE payment_status = 'Paid'");
    const pendingOrders = await db.get("SELECT COUNT(*) as total FROM orders WHERE order_status IN ('Uploaded', 'Paid', 'Queued', 'Printing')");
    const activePrinters = await db.get("SELECT COUNT(*) as total FROM printers WHERE status = 'Online'");

    // Revenue by color
    const colorRevenue = await db.all(
      `SELECT print_color, SUM(total_amount) as revenue 
       FROM orders 
       WHERE payment_status = 'Paid' 
       GROUP BY print_color`
    );

    // Revenue by date (Last 7 days)
    const dailyRevenue = await db.all(
      `SELECT DATE(created_at) as date, SUM(total_amount) as revenue, COUNT(*) as count 
       FROM orders 
       WHERE payment_status = 'Paid' 
       GROUP BY DATE(created_at) 
       ORDER BY date DESC 
       LIMIT 7`
    );

    // Printer distribution
    const printerShares = await db.all(
      `SELECT printer_name, COUNT(*) as count 
       FROM orders 
       WHERE payment_status = 'Paid' 
       GROUP BY printer_name`
    );

    // File type distribution
    const fileTypeShares = await db.all(
      `SELECT d.file_type, COUNT(*) as count 
       FROM orders o
       JOIN documents d ON o.document_id = d.id
       WHERE o.payment_status = 'Paid' 
       GROUP BY d.file_type`
    );

    res.json({
      kpis: {
        revenue: totalRevenue.total || 0,
        ordersCount: totalOrders.total || 0,
        pendingCount: pendingOrders.total || 0,
        activePrintersCount: activePrinters.total || 0
      },
      colorRevenue,
      dailyRevenue: dailyRevenue.reverse(), // chronologically ordered
      printerShares,
      fileTypeShares
    });
  } catch (error) {
    console.error('Analytics stats error:', error);
    res.status(500).json({ error: 'Failed to compile dashboard statistics.' });
  }
});

// 2. Search, filter, and paginate orders (Admin Only)
router.get('/orders', authenticateToken, requireAdmin, async (req, res) => {
  const { search, status, paymentStatus, printColor } = req.query;

  try {
    const db = await getDb();
    
    let query = `
      SELECT o.*, d.file_name, d.page_count, d.file_size, d.file_type, u.name as customer_name, u.email as customer_email
      FROM orders o
      JOIN documents d ON o.document_id = d.id
      JOIN users u ON o.user_id = u.id
      WHERE 1=1
    `;
    const params = [];

    if (search) {
      query += ` AND (o.id LIKE ? OR u.name LIKE ? OR d.file_name LIKE ?)`;
      const searchParam = `%${search}%`;
      params.push(searchParam, searchParam, searchParam);
    }

    if (status) {
      query += ` AND o.order_status = ?`;
      params.push(status);
    }

    if (paymentStatus) {
      query += ` AND o.payment_status = ?`;
      params.push(paymentStatus);
    }

    if (printColor) {
      query += ` AND o.print_color = ?`;
      params.push(printColor);
    }

    query += ` ORDER BY o.created_at DESC`;

    const orders = await db.all(query, params);
    res.json({ orders });
  } catch (error) {
    console.error('Search orders error:', error);
    res.status(500).json({ error: 'Failed to fetch search results.' });
  }
});

// 3. Update Order Status Manually (Admin Only - e.g., Collected, Ready for Pickup, etc.)
router.post('/orders/:id/status', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const validStatuses = ['Uploaded', 'Paid', 'Queued', 'Printing', 'Completed', 'Ready For Pickup', 'Collected'];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid order status.' });
  }

  try {
    const db = await getDb();
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [id]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    await db.run(
      'UPDATE orders SET order_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [status, id]
    );

    // If marked Queued manually, add back to queue
    if (status === 'Queued') {
      await db.run('INSERT OR IGNORE INTO print_queue (order_id, status) VALUES (?, ?)', [id, 'Queued']);
    }

    // Write audit log
    await db.run(
      'INSERT INTO print_logs (order_id, printer_name, message, log_level) VALUES (?, ?, ?, ?)',
      [id, order.printer_name, `Order status manually updated to ${status} by admin.`, 'INFO']
    );

    res.json({
      message: `Order status updated to ${status} successfully.`,
      orderId: id,
      status
    });
  } catch (error) {
    console.error('Admin update status error:', error);
    res.status(500).json({ error: 'Failed to update order status.' });
  }
});

// 4. Get System Print Logs (Admin Only)
router.get('/logs', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const db = await getDb();
    const logs = await db.all(
      `SELECT pl.*, o.id as order_id, o.print_color, o.copies 
       FROM print_logs pl
       LEFT JOIN orders o ON pl.order_id = o.id
       ORDER BY pl.created_at DESC 
       LIMIT 100`
    );
    res.json({ logs });
  } catch (error) {
    console.error('Fetch print logs error:', error);
    res.status(500).json({ error: 'Failed to fetch print logs.' });
  }
});

export default router;
