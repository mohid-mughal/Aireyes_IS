/**
 * Brute-force protection with progressive (exponential) lockout and a
 * self-service unlock path that an attacker cannot abuse.
 *
 * Policy (configurable, defaults):
 *   - 3 consecutive wrong passwords -> account locked for 1 minute.
 *   - Every further failure while "hot" doubles the lock: 2, 4, 8, 16 ... min,
 *     capped at 24 h. So an online attacker gets ~1 guess per lock period and
 *     the guess rate falls exponentially (about 13 guesses per day instead of
 *     millions).
 *   - The level decays back to 0 after 24 h without failures, and resets on a
 *     successful login.
 *   - The same schedule is simulated for e-mail addresses that do not exist,
 *     so lockout responses cannot be used to discover which accounts exist.
 *
 * Denial-of-service protection for the real user ("someone keeps locking me
 * out on purpose"):
 *   1. Trusted-device token: every successful login (and every unlock) gives
 *      that browser an HttpOnly signed cookie bound to the account. Logins from
 *      a trusted device are NOT blocked by the account-wide lock (they have
 *      their own, separate failure counter), so an attacker on another machine
 *      cannot lock the owner out of their own phone/laptop.
 *   2. Self-service unlock: the owner can request a one-time code by e-mail
 *      (only the mailbox owner can read it). Entering it clears the lock and
 *      trusts that device. The owner is also e-mailed when a lock happens.
 *   3. Per-IP throttling and spraying detection slow the attacker independently.
 */
const crypto = require('crypto');
const config = require('../config');

const DEVICE_COOKIE = config.isProd ? '__Host-aireyes_dt' : 'aireyes_dt';
const DEVICE_TTL_SEC = 30 * 24 * 3600;

/** Lock duration in seconds for a given lockout level (1-based). */
function lockSeconds(level) {
  if (level <= 0) return 0;
  const { baseSeconds, maxSeconds } = config.lockout;
  return Math.min(maxSeconds, baseSeconds * 2 ** (level - 1));
}

/**
 * Pure state transition for a failed attempt.
 * @returns {{failedCount:number, level:number, lockedUntil:Date|null, newlyLocked:boolean}}
 */
function onFailure({ failedCount, level, lastFailureAt }, now = new Date()) {
  const { freeAttempts, resetAfterHours } = config.lockout;
  let lvl = level;
  let count = failedCount;
  if (lastFailureAt && now - new Date(lastFailureAt) > resetAfterHours * 3600_000) { lvl = 0; count = 0; } // decay
  count += 1;
  if (count >= freeAttempts) {
    lvl += 1;
    return { failedCount: count, level: lvl, lockedUntil: new Date(now.getTime() + lockSeconds(lvl) * 1000), newlyLocked: true };
  }
  return { failedCount: count, level: lvl, lockedUntil: null, newlyLocked: false };
}

function isLocked(lockedUntil, now = new Date()) {
  return !!lockedUntil && new Date(lockedUntil) > now;
}

// ---- trusted device tokens (HMAC-signed, bound to user + token version) ----
function signDevice(userId, tokenVersion) {
  const exp = Math.floor(Date.now() / 1000) + DEVICE_TTL_SEC;
  const payload = `${userId}.${tokenVersion}.${exp}`;
  const mac = crypto.createHmac('sha256', config.hmacKey).update(`device:${payload}`).digest('base64url');
  return `${payload}.${mac}`;
}

function verifyDevice(token, userId, tokenVersion) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [uid, tv, exp, mac] = parts;
  const expect = crypto.createHmac('sha256', config.hmacKey).update(`device:${uid}.${tv}.${exp}`).digest('base64url');
  const ok = mac.length === expect.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect));
  return ok && uid === userId && Number(tv) === Number(tokenVersion) && Number(exp) > Date.now() / 1000;
}

function setDeviceCookie(res, userId, tokenVersion) {
  res.cookie(DEVICE_COOKIE, signDevice(userId, tokenVersion), {
    httpOnly: true, secure: config.isProd, sameSite: 'strict', path: '/', maxAge: DEVICE_TTL_SEC * 1000,
  });
}

module.exports = { lockSeconds, onFailure, isLocked, signDevice, verifyDevice, setDeviceCookie, DEVICE_COOKIE };
