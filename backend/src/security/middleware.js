/**
 * Request-level security middleware.
 */
const crypto = require('crypto');
const { z } = require('zod');
const config = require('../config');
const { verifyAccessToken, CSRF_COOKIE } = require('./tokens');
const { ipHash, safeEqual } = require('./crypto');
const { allowed, MFA_REQUIRED_ROLES } = require('./rbac');
const { asSystem } = require('../db');
const { securityEvent } = require('./audit');

class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status; this.code = code; this.extra = extra;
  }
}

/** Request id + hashed client IP for logs and rate limits. */
function requestContext(req, res, next) {
  req.id = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  // Vercel sets x-forwarded-for / x-real-ip; Express "trust proxy" resolves req.ip.
  req.clientIp = req.headers['x-real-ip'] || req.ip || '';
  req.ipHash = ipHash(req.clientIp);
  next();
}

/**
 * Authenticate the bearer access token AND re-check the session in the DB:
 * session not revoked, within idle timeout and absolute lifetime, user active,
 * token version unchanged (password change / logout-everywhere bumps it).
 */
async function authenticate(req, res, next) {
  try {
    const h = req.headers.authorization || '';
    const [scheme, token] = h.split(' ');
    if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'AUTH_REQUIRED', 'Please sign in');
    let claims;
    try { claims = verifyAccessToken(token); } catch (e) {
      const expired = e && e.name === 'TokenExpiredError';
      throw new HttpError(401, expired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID', expired ? 'Session expired' : 'Invalid session');
    }
    const { rows } = await asSystem((c) => c.query(
      `UPDATE app.sessions s SET last_seen_at = now()
       FROM app.users u
       WHERE s.id = $1 AND s.user_id = $2 AND u.id = s.user_id
         AND s.revoked_at IS NULL AND s.expires_at > now()
         AND s.last_seen_at > now() - make_interval(secs => $3)
         AND u.status = 'ACTIVE' AND u.deleted_at IS NULL AND u.token_version = $4
       RETURNING u.id, u.role, u.mfa_enabled, u.must_change_password, u.password_changed_at, s.mfa_passed`,
      [claims.sid, claims.sub, config.idleTimeoutSec, claims.tv],
    ));
    if (!rows.length) throw new HttpError(401, 'SESSION_ENDED', 'Your session has ended. Please sign in again.');
    const u = rows[0];
    req.user = {
      id: u.id, role: u.role, sessionId: claims.sid, mfaEnabled: u.mfa_enabled,
      mfaPassed: u.mfa_passed, mustChangePassword: u.must_change_password,
    };
    return next();
  } catch (err) { return next(err); }
}

/** Block everything except password change while a password change is required (aging policy). */
function enforcePasswordChange(req, res, next) {
  if (req.user && req.user.mustChangePassword) {
    const ok = /^\/v1\/(auth\/(password|logout|me)|security\/password)/.test(req.originalUrl);
    if (!ok) return next(new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', 'Your password has expired. Please set a new one.'));
  }
  return next();
}

/** RBAC gate. Also enforces MFA for privileged roles. */
function can(permission) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'AUTH_REQUIRED', 'Please sign in'));
    if (!allowed(req.user.role, permission)) {
      securityEvent({ severity: 'LOW', type: 'RBAC_DENIED', userId: req.user.id, ipHash: req.ipHash, details: { permission, role: req.user.role, path: req.path } });
      return next(new HttpError(403, 'FORBIDDEN', 'You do not have permission for this action'));
    }
    const exempt = permission === 'account:self' || permission === 'security:self' || permission === 'doctor:apply' || permission === 'notifications:self';
    if (MFA_REQUIRED_ROLES.has(req.user.role) && !exempt && !(req.user.mfaEnabled && req.user.mfaPassed)) {
      return next(new HttpError(403, 'MFA_REQUIRED', 'Set up and use two-factor authentication to access this area'));
    }
    return next();
  };
}

/** CSRF defence for cookie-authenticated endpoints: Origin check + double-submit token. */
function csrfProtect(req, res, next) {
  const origin = req.headers.origin || '';
  if (origin && !config.allowedOrigins.includes(origin.replace(/\/$/, ''))) {
    securityEvent({ severity: 'MEDIUM', type: 'CSRF_ORIGIN_REJECTED', ipHash: req.ipHash, details: { origin } });
    return next(new HttpError(403, 'CSRF', 'Request origin not allowed'));
  }
  const cookie = req.cookies && req.cookies[CSRF_COOKIE];
  const header = req.headers['x-csrf-token'];
  if (!cookie || !header || !safeEqual(cookie, header)) {
    return next(new HttpError(403, 'CSRF', 'Missing or invalid CSRF token'));
  }
  return next();
}

/** zod validation; unknown keys are stripped (mass-assignment protection). */
function validate(schemas) {
  return (req, res, next) => {
    try {
      for (const part of ['body', 'query', 'params']) {
        if (schemas[part]) {
          const r = schemas[part].safeParse(req[part] || {});
          if (!r.success) {
            const fields = r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
            throw new HttpError(422, 'VALIDATION', 'Some fields need attention', { fields });
          }
          if (part === 'query') req.validQuery = r.data; else req[part] = r.data;
        }
      }
      return next();
    } catch (e) { return next(e); }
  };
}

/**
 * Lightweight intrusion detection: flag (and block) requests whose URL or
 * body contain classic attack payloads. Parameterised SQL and output encoding
 * already neutralise these; this layer is for detection and alerting.
 */
const ATTACK_PATTERNS = [
  { name: 'SQLI', re: /(\bunion\b[\s\S]{0,40}\bselect\b|\bor\b\s+1\s*=\s*1|;\s*drop\s+table|--\s*$|\bpg_sleep\s*\()/i },
  { name: 'XSS', re: /(<script\b|javascript:|onerror\s*=|onload\s*=|<iframe\b|<svg[^>]*on\w+=)/i },
  { name: 'PATH_TRAVERSAL', re: /(\.\.\/|\.\.\\|%2e%2e%2f)/i },
  { name: 'SSTI', re: /(\{\{\s*7\s*\*\s*7\s*\}\}|\$\{jndi:)/i },
];

function intrusionDetection(req, res, next) {
  let sample = req.originalUrl || '';
  try { sample = decodeURIComponent(sample.replace(/\+/g, ' ')); } catch (_) { /* keep raw */ }
  try { sample += ` ${JSON.stringify(req.body || {}).slice(0, 20000)}`; } catch (_) { /* ignore */ }
  for (const p of ATTACK_PATTERNS) {
    if (p.re.test(sample)) {
      securityEvent({ severity: 'MEDIUM', type: `IDS_${p.name}`, userId: req.user && req.user.id, ipHash: req.ipHash, details: { path: req.path, method: req.method } });
      return next(new HttpError(400, 'REJECTED', 'The request contains content that is not allowed'));
    }
  }
  return next();
}

/** Uniform error body: code + safe message + request id; never stack traces. */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof z.ZodError) err = new HttpError(422, 'VALIDATION', 'Invalid input');
  let status = err.status || err.statusCode || 500;
  let code = err.code && typeof err.code === 'string' && !/^\d/.test(err.code) ? err.code : 'ERROR';
  let message = err instanceof HttpError ? err.message : 'Something went wrong. Please try again.';
  if (err.type === 'entity.too.large') { status = 413; code = 'TOO_LARGE'; message = 'Request too large'; }
  if (err.type === 'entity.parse.failed') { status = 400; code = 'MALFORMED'; message = 'Malformed request'; }
  if (err.code === '23505') { status = 409; code = 'CONFLICT'; message = 'This already exists'; }
  if (err.code === '42501' || /row-level security/.test(err.message || '')) {
    status = 403; code = 'FORBIDDEN'; message = 'You do not have permission for this action';
    securityEvent({ severity: 'MEDIUM', type: 'RLS_DENIED', userId: req.user && req.user.id, ipHash: req.ipHash, details: { path: req.path } });
  }
  if (status >= 500) {
    code = status === 503 ? 'UNAVAILABLE' : 'SERVER_ERROR';
    console.error(`[error] ${req.id} ${req.method} ${req.path}`, err.code || '', err.message);
  }
  res.status(status).json({ error: { code, message, requestId: req.id, ...(err.extra || {}) } });
}

module.exports = {
  HttpError, requestContext, authenticate, enforcePasswordChange, can, csrfProtect, validate,
  intrusionDetection, errorHandler,
};
