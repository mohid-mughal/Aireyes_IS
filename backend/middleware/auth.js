/**
 * Authentication & Authorization Middleware (Aireyes hardening)
 *
 * The original Airyze backend trusted a `user_id` sent by the client in the
 * body, query string or URL. Any visitor could therefore read or change any
 * other user's profile, badges or alert settings simply by changing a number
 * (Broken Object Level Authorization / IDOR, OWASP API1:2023).
 *
 * Aireyes replaces that with signed JSON Web Tokens:
 *   - /auth/login and /auth/signup issue a short-lived HS256 token.
 *   - requireAuth verifies the signature and expiry and sets req.userId from
 *     the token's `sub` claim. Client-supplied user ids are ignored.
 *   - requireSelf makes sure a :userId route parameter matches the caller.
 *   - requireAdmin restricts admin-only actions (e.g. creating polls).
 *   - requireCronSecret protects maintenance/cron endpoints.
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const TOKEN_TTL = process.env.JWT_EXPIRES_IN || '2h';
const ISSUER = 'aireyes-api';
const AUDIENCE = 'aireyes-web';

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    // Fail closed: never sign or accept tokens with a weak or missing secret.
    const err = new Error('JWT_SECRET is missing or shorter than 32 characters');
    err.code = 'JWT_SECRET_INVALID';
    throw err;
  }
  return secret;
}

/**
 * Issue a signed access token for a user.
 * @param {{id:number,email?:string}} user
 * @returns {string}
 */
function signToken(user) {
  return jwt.sign({ sub: String(user.id) }, getSecret(), {
    algorithm: 'HS256',
    expiresIn: TOKEN_TTL,
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

function extractBearer(req) {
  const header = req.headers && req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) return null;
  return token.trim();
}

/**
 * Require a valid bearer token. Sets req.userId (number).
 */
function requireAuth(req, res, next) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, getSecret(), {
      algorithms: ['HS256'], // pin the algorithm (blocks alg=none / key confusion)
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    const userId = parseInt(payload.sub, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    req.userId = userId;
    return next();
  } catch (err) {
    if (err.code === 'JWT_SECRET_INVALID') {
      console.error('Auth configuration error:', err.message);
      return res.status(500).json({ error: 'Server authentication is not configured' });
    }
    const expired = err.name === 'TokenExpiredError';
    return res.status(401).json({ error: expired ? 'Session expired, please log in again' : 'Invalid token' });
  }
}

/**
 * The :userId route parameter must belong to the authenticated caller.
 * Must run after requireAuth.
 */
function requireSelf(req, res, next) {
  const paramId = parseInt(req.params.userId, 10);
  if (!Number.isInteger(paramId) || paramId !== req.userId) {
    return res.status(403).json({ error: 'You can only access your own account' });
  }
  return next();
}

/**
 * Only user ids listed in ADMIN_USER_IDS (comma separated) may continue.
 * Must run after requireAuth.
 */
function requireAdmin(req, res, next) {
  const admins = (process.env.ADMIN_USER_IDS || '')
    .split(',')
    .map((v) => parseInt(v.trim(), 10))
    .filter(Number.isInteger);
  if (!admins.includes(req.userId)) {
    return res.status(403).json({ error: 'Administrator access required' });
  }
  return next();
}

/**
 * Protect cron / maintenance endpoints with a shared secret
 * (Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`).
 * Uses a constant-time comparison.
 */
function requireCronSecret(req, res, next) {
  const expected = process.env.CRON_SECRET;
  const provided = extractBearer(req) || '';
  if (!expected || expected.length < 16) {
    return res.status(503).json({ error: 'Maintenance endpoint disabled' });
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  return next();
}

module.exports = {
  signToken,
  requireAuth,
  requireSelf,
  requireAdmin,
  requireCronSecret,
};
