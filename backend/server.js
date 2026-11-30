/**
 * Aireyes (hardened Airyze) - Backend Server
 *
 * Express API for the air quality monitoring application.
 * Security layers added in Aireyes are marked with "Aireyes:" comments and
 * documented in docs/SECURITY.md.
 */

require('dotenv').config();
const express = require('express');
const {
  corsMiddleware,
  helmetMiddleware,
  generalLimiter,
} = require('./middleware/security');
const { requireCronSecret } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 5000;

// Aireyes: correct client IPs behind Vercel / reverse proxies (for rate limiting)
app.set('trust proxy', 1);
// Aireyes: do not advertise the framework
app.disable('x-powered-by');

// Aireyes: security headers, CORS allow-list, global rate limit
app.use(helmetMiddleware());
app.use(corsMiddleware());
app.use(generalLimiter);

// Aireyes: request body size limits (DoS / memory exhaustion)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

// Routes
app.use('/auth', require('./routes/authRoutes'));
app.use('/api/aqi', require('./routes/aqiRoutes'));
app.use('/api/history', require('./routes/historyRoutes'));
app.use('/api/pak_cities', require('./routes/majorCitiesRoutes'));
app.use('/api/user-reports', require('./routes/userReportsRoutes'));
app.use('/api/polls', require('./routes/pollsRoutes'));
app.use('/api/alerts', require('./routes/alertsRoutes'));
app.use('/api/personalization', require('./routes/personalizationRoutes'));
app.use('/api/chatbot', require('./routes/chatbotRoutes'));
app.use('/api/gemini', require('./routes/geminiRoutes'));

// Health check (no internal details)
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Aireyes: scheduled jobs exposed as a protected endpoint for platform cron
app.post('/api/cron/:job', requireCronSecret, async (req, res) => {
  const { runDailyAlerts, runChangeDetection } = require('./jobs/aqiAlerts');
  const jobs = { 'daily-alerts': runDailyAlerts, 'change-detection': runChangeDetection };
  const job = jobs[req.params.job];
  if (!job) return res.status(404).json({ error: 'Unknown job' });
  await job();
  return res.json({ success: true });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Aireyes: error handler never leaks stack traces or internal messages
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Server error:', err.message);
  const safe = status === 413 ? 'Request body too large'
    : status === 400 ? 'Malformed request'
    : status < 500 ? 'Request rejected'
    : 'Internal server error';
  res.status(status).json({ error: safe });
});

// Only listen / start cron when run directly (not on serverless or in tests)
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
  if (process.env.ENABLE_CRON !== 'false') {
    require('./jobs/aqiAlerts').startCronJobs();
  }
}

module.exports = app;
