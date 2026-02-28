const amqp = require('amqplib');

let channel = null;

const EXCHANGE = 'auditflow.events';

/**
 * Connect to RabbitMQ and create a channel.
 * Retries every 5 seconds if connection fails (for Docker startup race conditions).
 */
const connect = async (retries = 10) => {
  for (let i = 0; i < retries; i++) {
    try {
      const connection = await amqp.connect(process.env.RABBITMQ_URL);
      channel = await connection.createChannel();
      await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
      console.log('[RabbitMQ] Connected and exchange declared');
      return;
    } catch (err) {
      console.error(`[RabbitMQ] Connection attempt ${i + 1} failed: ${err.message}`);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
  throw new Error('[RabbitMQ] Could not connect after retries');
};

/**
 * Publish an event to RabbitMQ.
 * @param {string} routingKey - e.g. 'user.role_changed', 'task.created'
 * @param {object} payload - event data
 */
const publish = (routingKey, payload) => {
  if (!channel) {
    console.warn('[RabbitMQ] Not connected, skipping publish');
    return;
  }
  const message = JSON.stringify({ ...payload, timestamp: new Date().toISOString() });
  channel.publish(EXCHANGE, routingKey, Buffer.from(message), { persistent: true });
  console.log(`[RabbitMQ] Published: ${routingKey}`);
};

module.exports = { connect, publish };
