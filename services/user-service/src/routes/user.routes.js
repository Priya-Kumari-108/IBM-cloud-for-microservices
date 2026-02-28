const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const { body, validationResult } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth.middleware');
const { publish } = require('../rabbitmq');

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// ─── GET /me ─────────────────────────────────────────────────────────
// Any authenticated user can view their own profile
router.get('/me', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, is_active, created_at FROM users WHERE id = $1',
      [req.user.user_id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// ─── GET / (All Users) ───────────────────────────────────────────────
// Admin & Manager only
router.get('/', authenticate, authorize('admin', 'manager'), async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, is_active, created_at FROM users ORDER BY created_at DESC'
    );
    res.json({ users: result.rows, count: result.rows.length });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// ─── GET /:id ────────────────────────────────────────────────────────
// Admin only
router.get('/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, is_active, created_at FROM users WHERE id = $1',
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// ─── PUT /:id/role ───────────────────────────────────────────────────
// Admin only — assign role to user
router.put('/:id/role',
  authenticate,
  authorize('admin'),
  body('role').isIn(['admin', 'manager', 'employee']).withMessage('Invalid role'),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { role } = req.body;
    try {
      const result = await pool.query(
        'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, name, email, role',
        [role, req.params.id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });

      const updatedUser = result.rows[0];

      // Publish audit event
      publish('user.role_changed', {
        action: 'USER_ROLE_CHANGED',
        resource: `user_${req.params.id}`,
        user_id: req.user.user_id,
        role: req.user.role,
        details: `Role changed to ${role} for user ${req.params.id}`,
        ip_address: req.ip
      });

      res.json({ message: 'Role updated successfully', user: updatedUser });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update role' });
    }
  }
);

// ─── PUT /me ─────────────────────────────────────────────────────────
// Any user can update their own name
router.put('/me',
  authenticate,
  body('name').trim().notEmpty().withMessage('Name is required'),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    try {
      const result = await pool.query(
        'UPDATE users SET name = $1 WHERE id = $2 RETURNING id, name, email, role',
        [req.body.name, req.user.user_id]
      );
      res.json({ message: 'Profile updated', user: result.rows[0] });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update profile' });
    }
  }
);

// ─── DELETE /:id ─────────────────────────────────────────────────────
// Admin only — soft delete (deactivate)
router.delete('/:id', authenticate, authorize('admin'), async (req, res) => {
  if (req.params.id === req.user.user_id) {
    return res.status(400).json({ error: 'You cannot deactivate yourself' });
  }

  try {
    const result = await pool.query(
      'UPDATE users SET is_active = false WHERE id = $1 RETURNING id, name, email',
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    publish('user.deactivated', {
      action: 'USER_DEACTIVATED',
      resource: `user_${req.params.id}`,
      user_id: req.user.user_id,
      role: req.user.role,
      details: `User ${req.params.id} was deactivated`,
      ip_address: req.ip
    });

    res.json({ message: 'User deactivated successfully', user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to deactivate user' });
  }
});

module.exports = router;
