const express = require('express');
const router = express.Router();
const AuditLog = require('../models/AuditLog');
const { authenticate, authorize } = require('../middleware/auth.middleware');

// ─── GET /logs — All Logs ─────────────────────────────────────────────
// ADMIN ONLY — Supports filtering by user, action, date range
router.get('/logs', authenticate, authorize('admin'), async (req, res) => {
  try {
    const {
      user_id,
      action,
      resource,
      from,
      to,
      page = 1,
      limit = 20
    } = req.query;

    const filter = {};
    if (user_id) filter.user_id = user_id;
    if (action) filter.action = action;
    if (resource) filter.resource = new RegExp(resource, 'i');
    if (from || to) {
      filter.timestamp = {};
      if (from) filter.timestamp.$gte = new Date(from);
      if (to) filter.timestamp.$lte = new Date(to);
    }

    const skip = (page - 1) * limit;
    const [logs, total] = await Promise.all([
      AuditLog.find(filter)
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .lean(),
      AuditLog.countDocuments(filter)
    ]);

    res.json({
      logs,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    console.error('[Audit] Fetch logs error:', err.message);
    res.status(500).json({ error: 'Failed to fetch audit logs' });
  }
});

// ─── GET /logs/:id — Single Log ───────────────────────────────────────
router.get('/logs/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const log = await AuditLog.findOne({ log_id: req.params.id }).lean();
    if (!log) return res.status(404).json({ error: 'Log not found' });
    res.json(log);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch log' });
  }
});

// ─── GET /stats — Summary Statistics ─────────────────────────────────
router.get('/stats', authenticate, authorize('admin'), async (req, res) => {
  try {
    const [total, byAction, byRole, recent] = await Promise.all([
      AuditLog.countDocuments(),
      AuditLog.aggregate([
        { $group: { _id: '$action', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      AuditLog.aggregate([
        { $group: { _id: '$role', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      AuditLog.find().sort({ timestamp: -1 }).limit(5).lean()
    ]);

    res.json({ total, byAction, byRole, recentActivity: recent });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// ─── SECURITY: No PUT, PATCH, DELETE routes exist ─────────────────────
// Audit logs are append-only and cannot be modified or deleted.
// Any attempt will return 404 (not even 403, to avoid information disclosure)

module.exports = router;
