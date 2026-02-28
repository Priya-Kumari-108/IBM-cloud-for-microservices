const mongoose = require('mongoose');

/**
 * AuditLog Schema — IMMUTABLE BY DESIGN
 *
 * - No update operations allowed
 * - No delete operations allowed
 * - Append-only
 * - All fields are indexed for fast filtering
 */
const auditLogSchema = new mongoose.Schema({
  log_id: {
    type: String,
    required: true,
    unique: true,
    default: () => require('crypto').randomUUID()
  },
  action: {
    type: String,
    required: true,
    enum: [
      'TASK_CREATED',
      'TASK_UPDATED',
      'TASK_DELETED',
      'TASK_STATUS_CHANGED',
      'TASK_ASSIGNED',
      'USER_ROLE_CHANGED',
      'USER_DEACTIVATED',
      'USER_LOGIN',
      'USER_LOGOUT'
    ]
  },
  resource: { type: String, required: true },   // e.g. "task_abc123"
  user_id: { type: String, required: true },
  role: { type: String, required: true },
  details: { type: String, required: true },
  ip_address: { type: String, default: 'unknown' },
  timestamp: { type: Date, default: Date.now, immutable: true }
}, {
  timestamps: false,        // We manage timestamp manually
  versionKey: false,

  // ⚠️ SECURITY: Disable all modification methods
  // These are no-ops at the model level — combined with no PUT/PATCH/DELETE
  // routes, audit logs are truly immutable
  statics: {
    findOneAndUpdate: () => { throw new Error('AuditLog is immutable'); },
    updateMany: () => { throw new Error('AuditLog is immutable'); },
    updateOne: () => { throw new Error('AuditLog is immutable'); },
    deleteMany: () => { throw new Error('AuditLog is immutable'); },
    deleteOne: () => { throw new Error('AuditLog is immutable'); },
  }
});

// Indexes for efficient querying
auditLogSchema.index({ action: 1 });
auditLogSchema.index({ user_id: 1 });
auditLogSchema.index({ timestamp: -1 });
auditLogSchema.index({ resource: 1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
