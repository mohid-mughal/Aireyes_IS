/**
 * Session tokens (SDD 3.3 decision "JWT access token with rotating refresh token").
 *
 * Access token  : JWT, HS256, 15 minutes, kept only in browser memory.
 *                 Header carries `kid` so signing keys can be rotated; algorithm
 *                 is pinned on verify (blocks alg=none and key-confusion attacks);
 *                 iss/aud/exp/nbf are checked. Claims: sub, role, sid (session),
 *                 tv (user token version), mfa, jti.
 *                 On every request the session is checked in the database, so
 *                 logout / "log out everywhere" / admin suspension take effect
 *                 immediately instead of waiting for expiry.
 * Refresh token : 256-bit random opaque value in an HttpOnly, Secure,
 *                 SameSite=Strict, __Host- cookie. Only its SHA-256 is stored.
 *                 Single use: each refresh rotates it; presenting an already
 *                 used token is treated as theft -> the whole session (token
 *                 family) is revoked and the user + admins are alerted.
 */
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config');
const { sha256, randomToken } = require('./crypto');

const ISSUER = 'aireyes-api';
const AUDIENCE = 'aireyes-app';

function signAccessToken({ user, sessionId, mfa }) {
  const kid = config.jwtActiveKid;
  return jwt.sign(
    { role: user.role, sid: sessionId, tv: user.token_version, mfa: !!mfa },
    config.jwtKeys.get(kid),
    {
      algorithm: 'HS256',
      expiresIn: config.accessTtlSec,
      issuer: ISSUER,
      audience: AUDIENCE,
      subject: user.id,
      jwtid: crypto.randomUUID(),
      keyid: kid,
    },
  );
}

/** Verify signature + standard claims. Throws on any problem. */
function verifyAccessToken(token) {
  const decoded = jwt.decode(token, { complete: true });
  if (!decoded || !decoded.header || decoded.header.alg !== 'HS256') throw new Error('bad token');
  const secret = config.jwtKeys.get(decoded.header.kid);
  if (!secret) throw new Error('unknown key id');
  return jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE, clockTolerance: 5 });
}

function newRefreshToken() {
  const token = randomToken(32);
  return { token, hash: sha256(token), expiresAt: new Date(Date.now() + config.refreshTtlSec * 1000) };
}

const RT_COOKIE = config.isProd ? '__Host-aireyes_rt' : 'aireyes_rt';
const CSRF_COOKIE = config.isProd ? '__Host-aireyes_csrf' : 'aireyes_csrf';

function cookieOpts(maxAgeSec, httpOnly = true) {
  return {
    httpOnly,
    secure: config.isProd,
    sameSite: 'strict',
    path: '/',
    maxAge: maxAgeSec * 1000,
  };
}

function setSessionCookies(res, refresh) {
  res.cookie(RT_COOKIE, refresh.token, cookieOpts(config.refreshTtlSec, true));
  // double-submit CSRF token (readable by our JS, sent back in X-CSRF-Token)
  res.cookie(CSRF_COOKIE, randomToken(16), cookieOpts(config.refreshTtlSec, false));
}

function clearSessionCookies(res) {
  res.clearCookie(RT_COOKIE, { path: '/', secure: config.isProd, sameSite: 'strict', httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { path: '/', secure: config.isProd, sameSite: 'strict' });
}

module.exports = {
  signAccessToken, verifyAccessToken, newRefreshToken, setSessionCookies, clearSessionCookies,
  RT_COOKIE, CSRF_COOKIE, ISSUER, AUDIENCE,
};
