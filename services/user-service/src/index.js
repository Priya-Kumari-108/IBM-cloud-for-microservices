const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const userRoutes = require('./routes/user.routes');

const app = express();
const PORT = process.env.PORT || 3002;

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10kb' }));
app.use('/', userRoutes);

app.get('/health', (req, res) => {
  res.json({ service: 'user-service', status: 'healthy', timestamp: new Date() });
});

app.use((err, req, res, next) => {
  console.error(`[User Service Error] ${err.message}`);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

const { connect } = require('./rabbitmq');

connect().then(() => {
  app.listen(PORT, () => console.log(`[User Service] Running on port ${PORT}`));
}).catch(err => {
  console.error('[User Service] Failed to connect RabbitMQ:', err.message);
  process.exit(1);
});

module.exports = app;
