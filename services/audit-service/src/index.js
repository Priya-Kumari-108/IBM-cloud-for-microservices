const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const mongoose = require('mongoose');
const amqp = require('amqplib');
const AuditLog = require('./models/AuditLog');
const auditRoutes = require('./routes/audit.routes');

const app = express();
const PORT = process.env.PORT || 3005;

app.use(helmet());
app.use(cors());
app.use(express.json());

// ─── Routes ───────────────────────────────────────────────────────────
app.use('/', auditRoutes);

app.get('/health', (req, res) => {
  res.json({ service: 'audit-service', status: 'healthy', timestamp: new Date() });
});

// ─── Connect to MongoDB ───────────────────────────────────────────────
const connectMongo = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('[Audit Service] MongoDB connected');
};

// ─── RabbitMQ Consumer — Listens to ALL events ────────────────────────
const startConsumer = async (retries = 10) => {
  const EXCHANGE = 'auditflow.events';
  const QUEUE = 'audit.queue';

  for (let i = 0; i < retries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      const channel = await connection.createChannel();

      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      await channel.assertQueue(QUEUE, { durable: true });

      // Subscribe to ALL events (wildcard)
      await channel.bindQueue(QUEUE, EXCHANGE, '#');

      console.log('[Audit Service] Listening to ALL events...');

      channel.consume(QUEUE, async (msg) => {
        if (!msg) return;
        try {
          const data = JSON.parse(msg.content.toString());

          // Create immutable audit log
          const log = new AuditLog({
            action: data.action,
            resource: data.resource,
            user_id: data.user_id,
            role: data.role || 'unknown',
            details: data.details,
            ip_address: data.ip_address || 'internal',
            timestamp: data.timestamp ? new Date(data.timestamp) : new Date()
          });

          await log.save();
          console.log(`[Audit] Logged: ${data.action} by ${data.user_id}`);
          channel.ack(msg);
        } catch (err) {
          console.error('[Audit] Failed to save log:', err.message);
          channel.nack(msg, false, false);
        }
      });

      return;
    } catch (err) {
      console.error(`[RabbitMQ] Attempt ${i + 1} failed: ${err.message}`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  throw new Error('[RabbitMQ] Could not connect');
};

// ─── Bootstrap ────────────────────────────────────────────────────────
const start = async () => {
  await connectMongo();
  await startConsumer();
  app.listen(PORT, () => console.log(`[Audit Service] Running on port ${PORT}`));
};

start().catch(err => {
  console.error('[Audit Service] Failed to start:', err.message);
  process.exit(1);
});
