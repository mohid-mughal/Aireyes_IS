/**
 * AirEyes API (v1) - Express application.
 *
 * Layered request pipeline (SDD Figure 3.1 "API and security edge"):
 *   requestContext -> security headers -> CORS allow-list -> body limits ->
 *   cookies -> global rate limit -> intrusion detection -> [authenticate ->
 *   password-aging gate -> RBAC can() -> validate() -> handler -> RLS in DB]
 *   -> uniform error handler.
 */
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const config = require('./config');
const { limiter } = require('./security/rateLimit');
const {
  requestContext, authenticate, enforcePasswordChange, intrusionDetection, errorHandler, HttpError,
} = require('./security/middleware');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.disable('etag');

app.use(requestContext);
app.use(helmet({
  contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  crossOriginOpenerPolicy: { policy: 'same-origin' },
  referrerPolicy: { policy: 'no-referrer' },
  frameguard: { action: 'deny' },
  strictTransportSecurity: { maxAge: 63072000, includeSubDomains: true, preload: true },
}));
app.use((req, res, next) => {
  // API responses carry personal data: never cache them anywhere
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true); // same-origin / server-to-server
    return cb(null, config.allowedOrigins.includes(origin.replace(/\/$/, '')));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  maxAge: 600,
}));
app.use(express.json({ limit: '5mb', strict: true }));
app.use(cookieParser());

// readiness: refuse to serve with insecure configuration
app.use((req, res, next) => {
  try { config.assertReady(); return next(); } catch (e) {
    console.error(e.message);
    return next(new HttpError(503, 'MISCONFIGURED', 'Service temporarily unavailable'));
  }
});

app.get('/v1/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

app.use('/v1', limiter('global', { limit: config.rate.globalPerMin, windowSec: 60 }));
app.use('/v1', intrusionDetection);

// public / pre-authentication
app.use('/v1/auth', require('./modules/auth').router);
app.use('/v1/public', require('./modules/publicInfo').router);
app.use('/v1/jobs', require('./jobs/router').router); // CRON_SECRET protected

// everything below requires a valid session
app.use('/v1', authenticate, enforcePasswordChange);
app.use('/v1/security', require('./modules/security').router);
app.use('/v1/profile', require('./modules/profile').router);
app.use('/v1/consents', require('./modules/consents').router);
app.use('/v1/locations', require('./modules/locations').router);
app.use('/v1/aqi', require('./modules/aqi').router);
app.use('/v1/monitoring', require('./modules/monitoring').router);
app.use('/v1/journal', require('./modules/journal').router);
app.use('/v1/story', require('./modules/story').router);
app.use('/v1/assistant', require('./modules/assistant').router);
app.use('/v1/plans', require('./modules/planner').router);
app.use('/v1/routes', require('./modules/routes').router);
app.use('/v1/community', require('./modules/community').router);
app.use('/v1/moderation', require('./modules/moderation').router);
app.use('/v1/links', require('./modules/links').router);
app.use('/v1/doctor', require('./modules/doctor').router);
app.use('/v1/reports', require('./modules/reports').router);
app.use('/v1/clinics', require('./modules/clinics').router);
app.use('/v1/notifications', require('./modules/notifications').router);
app.use('/v1/privacy', require('./modules/privacy').router);
app.use('/v1/admin', require('./modules/admin').router);

app.use((req, res, next) => next(new HttpError(404, 'NOT_FOUND', 'Not found')));
app.use(errorHandler);

module.exports = app;
