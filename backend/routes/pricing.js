import express from 'express';
import { getDb } from '../db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// Get All Pricing Rules (accessible by all registered users to perform calculator functions)
router.get('/', authenticateToken, async (req, res) => {
  try {
    const db = await getDb();
    const rules = await db.all('SELECT * FROM pricing_rules');
    res.json({ rules });
  } catch (error) {
    console.error('Fetch pricing error:', error);
    res.status(500).json({ error: 'Failed to fetch pricing rules.' });
  }
});

// Update Pricing Rule (Admin Only)
router.put('/:id', authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { rate_per_page } = req.body;

  if (rate_per_page === undefined || isNaN(rate_per_page) || rate_per_page < 0) {
    return res.status(400).json({ error: 'Valid rate per page is required.' });
  }

  try {
    const db = await getDb();
    
    const rule = await db.get('SELECT * FROM pricing_rules WHERE id = ?', [id]);
    if (!rule) {
      return res.status(404).json({ error: 'Pricing rule not found.' });
    }

    await db.run(
      'UPDATE pricing_rules SET rate_per_page = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      [parseFloat(rate_per_page), id]
    );

    res.json({
      message: 'Pricing rule updated successfully.',
      rule: { ...rule, rate_per_page: parseFloat(rate_per_page) }
    });
  } catch (error) {
    console.error('Update pricing rule error:', error);
    res.status(500).json({ error: 'Failed to update pricing rule.' });
  }
});

export default router;
