const amqp = require('amqplib');

let channel = null;
const EXCHANGE = 'auditflow.events';

const connect = async (retries = 10) => {
  for (let i = 0; i < retries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await connection.createChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      console.log('[RabbitMQ] Task Service connected');
      return;
    } catch (err) {
      console.error(`[RabbitMQ] Attempt ${i + 1} failed: ${err.message}`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  throw new Error('[RabbitMQ] Could not connect');
};

const publish = (routingKey, payload) => {
  if (!channel) return;
  const message = JSON.stringify({ ...payload, timestamp: new Date().toISOString() });
  channel.publish(EXCHANGE, routingKey, Buffer.from(message), { persistent: true });
  console.log(`[RabbitMQ] Published: ${routingKey}`);
};

module.exports = { connect, publish };
