const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const taskRoutes = require('./routes/task.routes');
const { connect } = require('./rabbitmq');

const app = express();
const PORT = process.env.PORT || 3003;

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10kb' }));
app.use('/', taskRoutes);

app.get('/health', (req, res) => {
  res.json({ service: 'task-service', status: 'healthy', timestamp: new Date() });
});

app.use((err, req, res, next) => {
  console.error(`[Task Service Error] ${err.message}`);
  res.status(500).json({ error: 'Internal server error' });
});

// Connect to RabbitMQ then start server
connect().then(() => {
  app.listen(PORT, () => console.log(`[Task Service] Running on port ${PORT}`));
}).catch(err => {
  console.error('[Task Service] Failed to connect to RabbitMQ:', err.message);
  process.exit(1);
});

module.exports = app;
