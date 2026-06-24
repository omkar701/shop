import express from 'express';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { getDb } from '../db.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

// Initialize Razorpay (checks for sandbox mode)
const isSandbox = !process.env.RAZORPAY_KEY_ID || 
                  process.env.RAZORPAY_KEY_ID === 'sandbox' || 
                  !process.env.RAZORPAY_KEY_SECRET;

let razorpay = null;
if (!isSandbox) {
  try {
    razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });
    console.log('Razorpay initialized in LIVE mode.');
  } catch (error) {
    console.error('Error initializing Razorpay, falling back to sandbox mode:', error);
  }
} else {
  console.log('Razorpay initialized in SANDBOX mode.');
}

// Generate Unique Order ID: PE-YYYYMMDD-XXXXXX
async function generateOrderId() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomStr = Math.floor(100000 + Math.random() * 900000).toString();
  return `PE-${dateStr}-${randomStr}`;
}

// Get Pricing Rule Helper
async function getRate(db, printColor, printSide) {
  const rule = await db.get(
    'SELECT rate_per_page FROM pricing_rules WHERE print_color = ? AND print_side = ?',
    [printColor, printSide]
  );
  if (!rule) {
    throw new Error(`Pricing rule not found for ${printColor} - ${printSide}`);
  }
  return rule.rate_per_page;
}

// 1. Calculate Price Live (unauthenticated utility endpoint for instant calculator UI)
router.post('/calculate-price', async (req, res) => {
  const { pageCount, copies, printColor, printSide } = req.body;

  if (!pageCount || !copies || !printColor || !printSide) {
    return res.status(400).json({ error: 'Missing required parameters for calculation.' });
  }

  try {
    const db = await getDb();
    const rate = await getRate(db, printColor, printSide);
    
    // Sheets calculation: Double Side fits 2 pages per sheet
    const sheets = printSide === 'Double Side' ? Math.ceil(pageCount / 2) : pageCount;
    const total = sheets * copies * rate;

    res.json({
      rate,
      sheets,
      totalAmount: parseFloat(total.toFixed(2))
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 2. Create Print Order & Initiate Payment
router.post('/create', authenticateToken, async (req, res) => {
  const { documentId, paperSize, printSide, printColor, copies } = req.body;

  if (!documentId || !paperSize || !printSide || !printColor || !copies) {
    return res.status(400).json({ error: 'All fields are required to place an order.' });
  }

  try {
    const db = await getDb();
    
    // Fetch document details to verify page counts
    const doc = await db.get('SELECT * FROM documents WHERE id = ?', [documentId]);
    if (!doc) {
      return res.status(404).json({ error: 'Uploaded document not found.' });
    }

    // Business rule: Double side is only for PDF and DOCX
    const ext = doc.file_name.split('.').pop().toLowerCase();
    const isDocxOrPdf = ['pdf', 'docx'].includes(ext);
    if (printSide === 'Double Side' && !isDocxOrPdf) {
      return res.status(400).json({ error: 'Double-sided printing is only supported for PDF and Word documents.' });
    }

    // Calculate Price
    const rate = await getRate(db, printColor, printSide);
    const sheets = printSide === 'Double Side' ? Math.ceil(doc.page_count / 2) : doc.page_count;
    const totalAmount = parseFloat((sheets * copies * rate).toFixed(2));

    // Router Logic
    const printerName = printColor === 'Color' ? 'Epson_Color' : 'HP_LaserJet_BW';

    // Generate Unique Order ID
    const orderId = await generateOrderId();

    // Create Order inside database
    await db.run(
      `INSERT INTO orders (id, user_id, document_id, paper_size, print_side, print_color, copies, total_amount, payment_status, order_status, printer_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Uploaded', ?)` ,
      [orderId, req.user.id, documentId, paperSize, printSide, printColor, copies, totalAmount, printerName]
    );

    // Integrate Razorpay
    let razorpayOrderId = null;
    if (isSandbox) {
      razorpayOrderId = `order_sand_${crypto.randomBytes(8).toString('hex')}`;
    } else {
      const options = {
        amount: Math.round(totalAmount * 100), // amount in paise (1 INR = 100 paise)
        currency: 'INR',
        receipt: orderId
      };
      const rzpOrder = await razorpay.orders.create(options);
      razorpayOrderId = rzpOrder.id;
    }

    // Record Payment Entry
    await db.run(
      'INSERT INTO payments (order_id, razorpay_order_id, amount, status) VALUES (?, ?, ?, ?)',
      [orderId, razorpayOrderId, totalAmount, 'Created']
    );

    res.status(201).json({
      message: 'Order created successfully',
      orderId,
      totalAmount,
      razorpayOrderId,
      keyId: isSandbox ? 'sandbox' : process.env.RAZORPAY_KEY_ID,
      isSandbox
    });
  } catch (error) {
    console.error('Order creation error:', error);
    res.status(500).json({ error: 'Failed to create order.' });
  }
});

// 3. Verify Payment
router.post('/verify-payment', authenticateToken, async (req, res) => {
  const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature, isSandboxPayment } = req.body;

  if (!orderId || !razorpayOrderId) {
    return res.status(400).json({ error: 'Missing payment verification details.' });
  }

  try {
    const db = await getDb();
    
    // Fetch Order
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    let verified = false;

    if (isSandbox || isSandboxPayment) {
      // Simulator/sandbox verification
      verified = true;
      console.log(`Sandbox payment verified for Order: ${orderId}`);
    } else {
      // Real signature verification
      const body = razorpayOrderId + "|" + razorpayPaymentId;
      const expectedSignature = crypto
        .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
        .update(body.toString())
        .digest('hex');

      if (expectedSignature === razorpaySignature) {
        verified = true;
      }
    }

    if (verified) {
      // Update Payment Record
      await db.run(
        `UPDATE payments 
         SET razorpay_payment_id = ?, razorpay_signature = ?, status = 'Successful' 
         WHERE order_id = ?`,
        [razorpayPaymentId || 'sandbox_payment', razorpaySignature || 'sandbox_sig', orderId]
      );

      // Update Order Status to Paid and Queued
      await db.run(
        `UPDATE orders 
         SET payment_status = 'Paid', order_status = 'Queued', updated_at = CURRENT_TIMESTAMP 
         WHERE id = ?`,
        [orderId]
      );

      // Add to print queue automatically
      await db.run(
        "INSERT INTO print_queue (order_id, status) VALUES (?, 'Queued')",
        [orderId]
      );

      // Write log
      await db.run(
        "INSERT INTO print_logs (order_id, printer_name, message, log_level) VALUES (?, ?, 'Payment verified. Order pushed to print queue.', 'INFO')",
        [orderId, order.printer_name]
      );

      res.json({
        success: true,
        message: 'Payment verified and job placed in queue.'
      });
    } else {
      // Update Payment status to failed
      await db.run("UPDATE payments SET status = 'Failed' WHERE order_id = ?", [orderId]);
      await db.run("UPDATE orders SET payment_status = 'Failed', order_status = 'Uploaded' WHERE id = ?", [orderId]);
      
      res.status(400).json({
        success: false,
        error: 'Invalid payment signature. Verification failed.'
      });
    }
  } catch (error) {
    console.error('Payment verification error:', error);
    res.status(500).json({ error: 'Payment verification failed.' });
  }
});

// 4. Fetch Customer Orders
router.get('/customer-history', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const orders = await db.all(
      `SELECT o.*, d.file_name, d.page_count, d.file_size, d.file_type 
       FROM orders o
       JOIN documents d ON o.document_id = d.id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC`,
      [req.user.id]
    );
    res.json({ orders });
  } catch (error) {
    console.error('Fetch orders error:', error);
    res.status(500).json({ error: 'Failed to retrieve order history.' });
  }
});

// 5. Track Specific Order
router.get('/track/:id', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const order = await db.get(
      `SELECT o.*, d.file_name, d.page_count, d.file_size, d.file_type, u.name as customer_name, u.email as customer_email
       FROM orders o
       JOIN documents d ON o.document_id = d.id
       JOIN users u ON o.user_id = u.id
       WHERE o.id = ?`,
      [req.params.id]
    );

    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    // Ensure users can only track their own orders (unless admin)
    if (req.user.role !== 'admin' && order.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }

    const logs = await db.all(
      'SELECT * FROM print_logs WHERE order_id = ? ORDER BY created_at DESC',
      [order.id]
    );

    res.json({ order, logs });
  } catch (error) {
    console.error('Track order error:', error);
    res.status(500).json({ error: 'Failed to retrieve tracking details.' });
  }
});

export default router;
