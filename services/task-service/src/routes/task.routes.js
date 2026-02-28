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

const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  next();
};

const taskRules = [
  body('title').trim().notEmpty().withMessage('Title is required'),
  body('description').optional().trim(),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']),
  body('due_date').optional().isISO8601().withMessage('Invalid date format'),
];

// ─── POST / — Create Task ─────────────────────────────────────────────
// Admin or Manager only
router.post('/', authenticate, authorize('admin', 'manager'), taskRules, validate, async (req, res) => {
  const { title, description, priority = 'medium', assigned_to, due_date } = req.body;
  try {
    const result = await pool.query(
      `INSERT INTO tasks (title, description, priority, assigned_to, created_by, due_date)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [title, description, priority, assigned_to || null, req.user.user_id, due_date || null]
    );

    const task = result.rows[0];

    publish('task.created', {
      action: 'TASK_CREATED',
      resource: `task_${task.id}`,
      user_id: req.user.user_id,
      role: req.user.role,
      details: `Task "${title}" created${assigned_to ? ` and assigned to user ${assigned_to}` : ''}`,
      ip_address: req.ip,
      task_id: task.id,
      assigned_to: assigned_to || null
    });

    res.status(201).json({ message: 'Task created successfully', task });
  } catch (err) {
    console.error('[Task Create Error]', err.message);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

// ─── GET / — List Tasks ───────────────────────────────────────────────
// Admin/Manager: all tasks | Employee: only their tasks
router.get('/', authenticate, async (req, res) => {
  try {
    let query;
    let params;

    const { status, priority, page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    let conditions = [];
    let values = [];
    let idx = 1;

    // Employees only see their own tasks
    if (req.user.role === 'employee') {
      conditions.push(`t.assigned_to = $${idx++}`);
      values.push(req.user.user_id);
    }
    if (status) {
      conditions.push(`t.status = $${idx++}`);
      values.push(status);
    }
    if (priority) {
      conditions.push(`t.priority = $${idx++}`);
      values.push(priority);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    query = `
      SELECT t.*,
             u1.name as assigned_to_name,
             u2.name as created_by_name
      FROM tasks t
      LEFT JOIN users u1 ON t.assigned_to = u1.id
      LEFT JOIN users u2 ON t.created_by = u2.id
      ${where}
      ORDER BY t.created_at DESC
      LIMIT $${idx++} OFFSET $${idx++}
    `;
    values.push(limit, offset);

    const result = await pool.query(query, values);

    // Count total
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM tasks t ${where}`,
      values.slice(0, values.length - 2)
    );

    res.json({
      tasks: result.rows,
      pagination: {
        total: parseInt(countResult.rows[0].count),
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(parseInt(countResult.rows[0].count) / limit)
      }
    });
  } catch (err) {
    console.error('[Task List Error]', err.message);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// ─── GET /:id — Single Task ───────────────────────────────────────────
router.get('/:id', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT t.*, u1.name as assigned_to_name, u2.name as created_by_name
       FROM tasks t
       LEFT JOIN users u1 ON t.assigned_to = u1.id
       LEFT JOIN users u2 ON t.created_by = u2.id
       WHERE t.id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

    const task = result.rows[0];

    // Employees can only view their own tasks
    if (req.user.role === 'employee' && task.assigned_to !== req.user.user_id) {
      return res.status(403).json({ error: 'Access denied to this task' });
    }

    res.json(task);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch task' });
  }
});

// ─── PUT /:id — Full Update ───────────────────────────────────────────
// Admin or Manager only
router.put('/:id', authenticate, authorize('admin', 'manager'), taskRules, validate, async (req, res) => {
  const { title, description, priority, status, assigned_to, due_date } = req.body;
  try {
    const result = await pool.query(
      `UPDATE tasks SET title=$1, description=$2, priority=$3, status=$4,
       assigned_to=$5, due_date=$6 WHERE id=$7 RETURNING *`,
      [title, description, priority, status, assigned_to, due_date, req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

    publish('task.updated', {
      action: 'TASK_UPDATED',
      resource: `task_${req.params.id}`,
      user_id: req.user.user_id,
      role: req.user.role,
      details: `Task "${title}" updated`,
      ip_address: req.ip,
      task_id: req.params.id
    });

    res.json({ message: 'Task updated', task: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task' });
  }
});

// ─── PATCH /:id/status — Update Status ───────────────────────────────
// Employees can only update their OWN task status
router.patch('/:id/status',
  authenticate,
  body('status').isIn(['pending', 'in_progress', 'completed', 'cancelled']),
  validate,
  async (req, res) => {
    try {
      const taskResult = await pool.query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
      if (taskResult.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

      const task = taskResult.rows[0];

      // Employees can only update their assigned tasks
      if (req.user.role === 'employee' && task.assigned_to !== req.user.user_id) {
        return res.status(403).json({ error: 'You can only update your own tasks' });
      }

      // Employees cannot cancel tasks
      if (req.user.role === 'employee' && req.body.status === 'cancelled') {
        return res.status(403).json({ error: 'Employees cannot cancel tasks' });
      }

      const result = await pool.query(
        'UPDATE tasks SET status = $1 WHERE id = $2 RETURNING *',
        [req.body.status, req.params.id]
      );

      publish('task.status_changed', {
        action: 'TASK_STATUS_CHANGED',
        resource: `task_${req.params.id}`,
        user_id: req.user.user_id,
        role: req.user.role,
        details: `Status changed from "${task.status}" to "${req.body.status}"`,
        ip_address: req.ip,
        task_id: req.params.id,
        assigned_to: task.assigned_to
      });

      res.json({ message: 'Status updated', task: result.rows[0] });
    } catch (err) {
      res.status(500).json({ error: 'Failed to update status' });
    }
  }
);

// ─── DELETE /:id — Delete Task ────────────────────────────────────────
// Admin only
router.delete('/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM tasks WHERE id = $1 RETURNING id, title',
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Task not found' });

    publish('task.deleted', {
      action: 'TASK_DELETED',
      resource: `task_${req.params.id}`,
      user_id: req.user.user_id,
      role: req.user.role,
      details: `Task "${result.rows[0].title}" permanently deleted`,
      ip_address: req.ip,
      task_id: req.params.id
    });

    res.json({ message: 'Task deleted', task: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

module.exports = router;
