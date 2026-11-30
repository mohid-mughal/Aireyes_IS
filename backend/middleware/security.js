/**
 * Security middleware (Aireyes hardening)
 *
 * - helmet: secure HTTP response headers (HSTS, nosniff, frame denial, CSP for API)
 * - CORS: allow-list driven by the ALLOWED_ORIGINS environment variable
 * - Rate limiting: a general limiter, a strict limiter for login/signup
 *   (brute force / credential stuffing) and one for paid AI/email endpoints.
 */

const helmet = require('helmet');
const cors = require('cors');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

function parseOrigins() {
  const fromEnv = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  if (fromEnv.length) return fromEnv;
  return ['http://localhost:5173', 'http://localhost:3000'];
}

function corsMiddleware() {
  const allowed = parseOrigins();
  return cors({
    origin(origin, cb) {
      // Allow same-origin / server-to-server requests that send no Origin header.
      if (!origin) return cb(null, true);
      if (allowed.includes(origin.replace(/\/$/, ''))) return cb(null, true);
      return cb(null, false); // no CORS headers -> browser blocks the response
    },
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: false,
    maxAge: 600,
  });
}

function helmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
  });
}

const json429 = (message) => (req, res) => res.status(429).json({ error: message });

function makeLimiter({ windowMs, limit, message, keyByEmail = false }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const ip = ipKeyGenerator(req.ip || '');
      if (!keyByEmail) return ip;
      const email = req.body && typeof req.body.email === 'string' ? req.body.email.toLowerCase().trim() : '';
      return `${ip}|${email}`;
    },
    handler: json429(message),
  });
}

const generalLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_GENERAL || 300),
  message: 'Too many requests, please try again later',
});

const authLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_AUTH || 10),
  message: 'Too many login attempts, please wait 15 minutes and try again',
  keyByEmail: true,
});

const expensiveLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_AI || 60),
  message: 'Hourly limit reached for this feature, please try again later',
});

const emailLimiter = makeLimiter({
  windowMs: 60 * 60 * 1000,
  limit: Number(process.env.RATE_LIMIT_EMAIL || 5),
  message: 'You can request at most 5 instant emails per hour',
});

module.exports = {
  corsMiddleware,
  helmetMiddleware,
  generalLimiter,
  authLimiter,
  expensiveLimiter,
  emailLimiter,
};
