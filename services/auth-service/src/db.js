const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'auditflow',
  user: process.env.DB_USER || 'audituser',
  password: process.env.DB_PASSWORD || 'auditpass',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  console.error('[Auth Service] DB Pool Error:', err.message);
});

module.exports = pool;
