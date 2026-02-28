const express = require('express');
const helmet = require('helmet');
const amqp = require('amqplib');
const nodemailer = require('nodemailer');

const app = express();
const PORT = process.env.PORT || 3004;

app.use(helmet());
app.use(express.json());

// ─── Email Transporter ────────────────────────────────────────────────
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.mailtrap.io',
  port: process.env.SMTP_PORT || 2525,
  auth: {
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || ''
  }
});

// ─── Send Email ───────────────────────────────────────────────────────
const sendEmail = async (to, subject, html) => {
  try {
    await transporter.sendMail({
      from: process.env.FROM_EMAIL || 'noreply@auditflow.com',
      to,
      subject,
      html
    });
    console.log(`[Notification] Email sent to: ${to}`);
  } catch (err) {
    console.error(`[Notification] Email failed: ${err.message}`);
  }
};

// ─── Email Templates ──────────────────────────────────────────────────
const templates = {
  'task.created': (data) => ({
    subject: `[AuditFlow] New Task Assigned: ${data.details}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: #1a73e8; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
          <h2 style="margin:0;">📋 New Task Assigned</h2>
        </div>
        <div style="background: #f9f9f9; padding: 20px; border-radius: 0 0 8px 8px;">
          <p>A new task has been assigned to you.</p>
          <p><strong>Details:</strong> ${data.details}</p>
          <p><strong>Time:</strong> ${data.timestamp}</p>
          <hr/>
          <p style="color: #888; font-size: 12px;">AuditFlow — Secure Task Management</p>
        </div>
      </div>
    `
  }),
  'task.status_changed': (data) => ({
    subject: `[AuditFlow] Task Status Updated`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <div style="background: #34a853; color: white; padding: 20px; border-radius: 8px 8px 0 0;">
          <h2 style="margin:0;">✅ Task Status Changed</h2>
        </div>
        <div style="background: #f9f9f9; padding: 20px; border-radius: 0 0 8px 8px;">
          <p><strong>Update:</strong> ${data.details}</p>
          <p><strong>Time:</strong> ${data.timestamp}</p>
          <hr/>
          <p style="color: #888; font-size: 12px;">AuditFlow — Secure Task Management</p>
        </div>
      </div>
    `
  }),
  'task.deleted': (data) => ({
    subject: `[AuditFlow] Task Deleted`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px;">
        <h3 style="color: #ea4335;">🗑️ Task Deleted</h3>
        <p>${data.details}</p>
        <p><em>${data.timestamp}</em></p>
      </div>
    `
  })
};

// ─── RabbitMQ Consumer ────────────────────────────────────────────────
const startConsumer = async (retries = 10) => {
  const EXCHANGE = 'auditflow.events';
  const QUEUE = 'notification.queue';

  for (let i = 0; i < retries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      const channel = await connection.createChannel();

      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      await channel.assertQueue(QUEUE, { durable: true });

      // Subscribe to task events
      await channel.bindQueue(QUEUE, EXCHANGE, 'task.*');

      console.log('[Notification Service] Listening for task events...');

      channel.consume(QUEUE, async (msg) => {
        if (!msg) return;

        try {
          const routingKey = msg.fields.routingKey;
          const data = JSON.parse(msg.content.toString());

          console.log(`[Notification] Received event: ${routingKey}`);

          const template = templates[routingKey];
          if (template && data.assigned_to) {
            // In real setup, look up user email from DB
            // Here we log it (email lookup would need DB connection)
            const { subject, html } = template(data);
            console.log(`[Notification] Would send email: "${subject}"`);
            // await sendEmail('user@example.com', subject, html);
          }

          channel.ack(msg);
        } catch (err) {
          console.error('[Notification] Failed to process message:', err.message);
          channel.nack(msg, false, false); // Dead letter
        }
      });

      return;
    } catch (err) {
      console.error(`[RabbitMQ] Attempt ${i + 1} failed: ${err.message}`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
};

// ─── API Routes ───────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({ service: 'notification-service', status: 'healthy', timestamp: new Date() });
});

// ─── Start ────────────────────────────────────────────────────────────
startConsumer().then(() => {
  app.listen(PORT, () => console.log(`[Notification Service] Running on port ${PORT}`));
}).catch(err => {
  console.error('[Notification Service] Failed to start:', err.message);
  process.exit(1);
});
