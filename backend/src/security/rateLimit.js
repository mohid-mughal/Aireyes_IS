/**
 * Distributed rate limiting (SRS 5.3.3 "API Security ... rate limiting").
 *
 * Serverless instances share no memory, so counters live in PostgreSQL
 * (app.rate_limits, fixed windows, atomic UPSERT). A small in-memory
 * pre-filter absorbs floods before they reach the database.
 * Keys are hashed IPs and/or user ids - never raw IPs.
 */
const { asSystem } = require('../db');
const config = require('../config');

const local = new Map(); // bucket -> {resetAt, hits}

function localHit(bucket, limit, windowSec) {
  const now = Date.now();
  let e = local.get(bucket);
  if (!e || e.resetAt <= now) { e = { resetAt: now + windowSec * 1000, hits: 0 }; local.set(bucket, e); }
  e.hits += 1;
  if (local.size > 5000) local.clear();
  return e.hits <= limit * 2; // allow some slack, the DB is authoritative
}

async function consume(bucket, limit, windowSec) {
  if (!localHit(bucket, limit, windowSec)) return { ok: false, retryAfter: windowSec };
  const windowStart = new Date(Math.floor(Date.now() / (windowSec * 1000)) * windowSec * 1000);
  const { rows } = await asSystem((c) => c.query(
    `INSERT INTO app.rate_limits (bucket, window_start, hits) VALUES ($1, $2, 1)
     ON CONFLICT (bucket, window_start) DO UPDATE SET hits = app.rate_limits.hits + 1
     RETURNING hits`,
    [bucket, windowStart],
  ));
  const hits = rows[0].hits;
  const retryAfter = Math.ceil((windowStart.getTime() + windowSec * 1000 - Date.now()) / 1000);
  return { ok: hits <= limit, hits, limit, retryAfter };
}

/**
 * Express middleware factory.
 * @param {string} name
 * @param {{limit:number, windowSec:number, by?:'ip'|'user'|'ip+user'}} opts
 */
function limiter(name, { limit, windowSec, by = 'ip' }) {
  return async (req, res, next) => {
    if (config.isTest && process.env.RATE_LIMIT_IN_TESTS !== 'true') return next();
    const parts = [name];
    if (by.includes('ip')) parts.push(req.ipHash || 'noip');
    if (by.includes('user')) parts.push((req.user && req.user.id) || 'anon');
    try {
      const r = await consume(parts.join(':'), limit, windowSec);
      res.setHeader('RateLimit-Limit', String(limit));
      res.setHeader('RateLimit-Remaining', String(Math.max(0, limit - (r.hits || limit))));
      if (!r.ok) {
        res.setHeader('Retry-After', String(r.retryAfter));
        return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait and try again.' } });
      }
      return next();
    } catch (err) {
      // Fail open for availability but log it; auth endpoints also have lockout.
      console.error('[rate-limit] store error', err.code || err.message);
      return next();
    }
  };
}

module.exports = { limiter, consume };
