/**
 * C1 Authentication + C3 Session management (SRS FR-1.01 - FR-1.06; 5.3.1; 5.5.4)
 *
 * Routes (all under /v1/auth):
 *   POST /register            create patient or doctor-applicant account, e-mail OTP
 *   POST /verify-email        confirm the e-mail code -> ACTIVE
 *   POST /resend-verification
 *   POST /login               password step (+ lockout) -> session or MFA challenge
 *   POST /mfa/verify          second factor (TOTP / recovery code / e-mail OTP)
 *   POST /mfa/email-code      send an e-mail OTP as the second factor
 *   POST /unlock/request      e-mail an unlock code to the account owner
 *   POST /unlock/confirm      clear the lock with that code, trust this device
 *   POST /password/forgot     e-mail a reset code
 *   POST /password/reset      set a new password with the code
 *   POST /refresh             rotate refresh token (cookie + CSRF)
 *   POST /logout              revoke this session
 *   GET  /me                  current user, password-age and MFA status
 *
 * Responses to /register, /forgot and /unlock/request are identical whether
 * or not the e-mail exists (no account enumeration).
 */
const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { asSystem, withContext } = require('../db');
const cryptoUtil = require('../security/crypto');
const pw = require('../security/passwords');
const tokens = require('../security/tokens');
const lockout = require('../security/lockout');
const totp = require('../security/totp');
const { audit, securityEvent, detectSpraying } = require('../security/audit');
const { limiter } = require('../security/rateLimit');
const { HttpError, validate, authenticate, csrfProtect } = require('../security/middleware');
const mailer = require('../services/mailer');

const router = express.Router();

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(1).max(128);
const code6 = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code');

const authIpLimit = limiter('auth-ip', { limit: config.rate.authPerIpPer15m, windowSec: 900 });
const otpSendLimit = limiter('otp-send', { limit: config.rate.otpSendPerHour, windowSec: 3600 });

const GENERIC_LOGIN_FAIL = 'Incorrect e-mail or password';

// ------------------------------------------------------------------ helpers
const otpHash = (userId, purpose, codeValue) => cryptoUtil.blindIndex(`${userId}:${purpose}:${codeValue}`, 'otp');

async function issueOtp(c, userId, purpose) {
  const value = cryptoUtil.randomDigits(6);
  await c.query(
    "UPDATE app.one_time_codes SET consumed_at = now() WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL",
    [userId, purpose],
  );
  await c.query(
    `INSERT INTO app.one_time_codes (user_id, purpose, code_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4))`,
    [userId, purpose, otpHash(userId, purpose, value), config.otpTtlSec],
  );
  return value;
}

/** Check a code; counts attempts; returns true once and consumes it. */
async function consumeOtp(c, userId, purpose, value) {
  const { rows } = await c.query(
    `SELECT id, code_hash, attempts FROM app.one_time_codes
     WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
    [userId, purpose],
  );
  if (!rows.length) return false;
  const row = rows[0];
  if (row.attempts >= config.otpMaxAttempts) return false;
  if (!cryptoUtil.safeEqual(row.code_hash, otpHash(userId, purpose, value))) {
    await c.query('UPDATE app.one_time_codes SET attempts = attempts + 1 WHERE id = $1', [row.id]);
    return false;
  }
  await c.query('UPDATE app.one_time_codes SET consumed_at = now() WHERE id = $1', [row.id]);
  return true;
}

async function findUserByEmail(c, addr) {
  const { rows } = await c.query('SELECT * FROM app.users WHERE email_hash = $1 AND deleted_at IS NULL', [cryptoUtil.blindIndex(addr)]);
  return rows[0] || null;
}

function publicUser(u) {
  const age = pw.ageStatus(u.password_changed_at);
  return {
    id: u.id,
    email: cryptoUtil.decrypt(u.email_enc, 'users.email'),
    fullName: cryptoUtil.decrypt(u.full_name_enc, 'users.full_name'),
    role: u.role,
    status: u.status,
    mfaEnabled: u.mfa_enabled,
    mfaRequired: ['DOCTOR', 'ADMINISTRATOR', 'MODERATOR'].includes(u.role),
    passwordExpiresInDays: age.daysLeft,
    passwordExpiryWarning: !!age.warn,
    mustChangePassword: u.must_change_password || age.expired,
  };
}

async function createSession(c, req, res, user, mfaPassed) {
  const { rows } = await c.query(
    `INSERT INTO app.sessions (user_id, expires_at, user_agent, ip_hash, mfa_passed)
     VALUES ($1, now() + make_interval(secs => $2), $3, $4, $5) RETURNING id`,
    [user.id, config.sessionAbsoluteSec, String(req.headers['user-agent'] || '').slice(0, 200), req.ipHash, !!mfaPassed],
  );
  const sessionId = rows[0].id;
  const refresh = tokens.newRefreshToken();
  await c.query('INSERT INTO app.refresh_tokens (session_id, token_hash, expires_at) VALUES ($1,$2,$3)', [sessionId, refresh.hash, refresh.expiresAt]);
  tokens.setSessionCookies(res, refresh);
  lockout.setDeviceCookie(res, user.id, user.token_version);
  // password aging: force a change once the password is older than the maximum age
  if (pw.ageStatus(user.password_changed_at).expired && !user.must_change_password) {
    await c.query('UPDATE app.users SET must_change_password = true WHERE id = $1', [user.id]);
    user.must_change_password = true; // eslint-disable-line no-param-reassign
  }
  return {
    accessToken: tokens.signAccessToken({ user, sessionId, mfa: mfaPassed }),
    expiresIn: config.accessTtlSec,
    user: publicUser(user),
  };
}

async function recordAttempt(c, { emailHash, userId, req, success, reason }) {
  await c.query(
    'INSERT INTO app.login_attempts (email_hash, user_id, ip_hash, success, reason) VALUES ($1,$2,$3,$4,$5)',
    [emailHash, userId, req.ipHash, success, reason],
  );
}

function lockedError(lockedUntil) {
  const seconds = Math.max(1, Math.ceil((new Date(lockedUntil) - Date.now()) / 1000));
  return new HttpError(423, 'ACCOUNT_LOCKED',
    `Too many failed attempts. Try again in ${seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds} s`}, or unlock it now with a code sent to your e-mail.`,
    { retryAfterSeconds: seconds, canSelfUnlock: true });
}

// ------------------------------------------------------------------ register
const registerSchema = z.object({
  email,
  password,
  fullName: z.string().trim().min(2).max(120).regex(/^[\p{L} .'-]+$/u, 'Use letters, spaces, . \' -'),
  phone: z.string().trim().regex(/^\+?[0-9]{10,15}$/).optional(),
  accountType: z.enum(['PATIENT', 'DOCTOR']).default('PATIENT'),
  acceptTerms: z.literal(true),
});

router.post('/register', authIpLimit, validate({ body: registerSchema }), async (req, res, next) => {
  try {
    const b = req.body;
    const issues = await pw.validateNewPassword(b.password, { email: b.email, name: b.fullName });
    if (issues.length) throw new HttpError(422, 'WEAK_PASSWORD', issues[0], { problems: issues });

    await asSystem(async (c) => {
      const existing = await findUserByEmail(c, b.email);
      if (existing) {
        // do not reveal; tell the real owner instead
        await mailer.send({ to: b.email, subject: 'AirEyes sign-up attempt', title: 'Someone tried to register with your e-mail',
          paragraphs: ['An attempt was made to create a new AirEyes account with this e-mail address, which already has an account.', 'If this was you, sign in or use "Forgot password". If not, no action is needed.'] });
        await audit(c, { req, action: 'auth.register.duplicate', outcome: 'DENIED', targetType: 'user', targetId: existing.id });
        return;
      }
      const hash = await pw.hashPassword(b.password);
      const { rows } = await c.query(
        `INSERT INTO app.users (email_hash, email_enc, phone_hash, phone_enc, full_name_enc, password_hash, role)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [cryptoUtil.blindIndex(b.email), cryptoUtil.encrypt(b.email, 'users.email'),
          b.phone ? cryptoUtil.blindIndex(b.phone, 'phone') : null, b.phone ? cryptoUtil.encrypt(b.phone, 'users.phone') : null,
          cryptoUtil.encrypt(b.fullName, 'users.full_name'), hash, b.accountType],
      );
      const userId = rows[0].id;
      await c.query('INSERT INTO app.password_history (user_id, password_hash) VALUES ($1,$2)', [userId, hash]);
      if (b.accountType === 'PATIENT') {
        await c.query('INSERT INTO app.patient_profiles (user_id) VALUES ($1)', [userId]);
      }
      await c.query('INSERT INTO app.notification_preferences (user_id) VALUES ($1)', [userId]);
      const otp = await issueOtp(c, userId, 'EMAIL_VERIFY');
      await mailer.send({ to: b.email, subject: 'Verify your AirEyes e-mail', title: 'Welcome to AirEyes',
        paragraphs: ['Enter this code to verify your e-mail address. It expires in 10 minutes.'], code: otp });
      await audit(c, { req, actorId: userId, actorRole: b.accountType, action: 'auth.register', targetType: 'user', targetId: userId });
    });
    res.status(202).json({ message: 'If this e-mail can be used, we have sent a 6-digit verification code to it.' });
  } catch (e) { next(e); }
});

router.post('/verify-email', authIpLimit, validate({ body: z.object({ email, code: code6 }) }), async (req, res, next) => {
  try {
    const ok = await asSystem(async (c) => {
      const u = await findUserByEmail(c, req.body.email);
      if (!u || u.status !== 'PENDING_VERIFICATION') return false;
      if (!(await consumeOtp(c, u.id, 'EMAIL_VERIFY', req.body.code))) {
        await audit(c, { req, actorId: u.id, action: 'auth.verify_email', outcome: 'FAILED' });
        return false;
      }
      await c.query("UPDATE app.users SET status = 'ACTIVE', email_verified_at = now() WHERE id = $1", [u.id]);
      await audit(c, { req, actorId: u.id, actorRole: u.role, action: 'auth.verify_email', targetType: 'user', targetId: u.id });
      return true;
    });
    if (!ok) throw new HttpError(400, 'CODE_INVALID', 'The code is incorrect or has expired');
    res.json({ message: 'E-mail verified. You can now sign in.' });
  } catch (e) { next(e); }
});

router.post('/resend-verification', otpSendLimit, validate({ body: z.object({ email }) }), async (req, res, next) => {
  try {
    await asSystem(async (c) => {
      const u = await findUserByEmail(c, req.body.email);
      if (u && u.status === 'PENDING_VERIFICATION') {
        const otp = await issueOtp(c, u.id, 'EMAIL_VERIFY');
        await mailer.send({ to: req.body.email, subject: 'Your AirEyes verification code', title: 'Verify your e-mail', paragraphs: ['Your new code (valid 10 minutes):'], code: otp });
      }
    });
    res.status(202).json({ message: 'If a pending account exists, a new code has been sent.' });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------ login
router.post('/login', authIpLimit, validate({ body: z.object({ email, password }) }), async (req, res, next) => {
  const emailHash = cryptoUtil.blindIndex(req.body.email);
  try {
    const deviceToken = req.cookies && req.cookies[lockout.DEVICE_COOKIE];
    const result = await asSystem(async (c) => {
      const { rows } = await c.query('SELECT * FROM app.users WHERE email_hash = $1 AND deleted_at IS NULL FOR UPDATE', [emailHash]);
      const u = rows[0];

      if (!u) {
        // Unknown account: same work, same lock schedule (no enumeration oracle).
        await pw.dummyVerify(req.body.password);
        const { rows: f } = await c.query(
          `SELECT count(*)::int AS n, max(created_at) AS last FROM app.login_attempts
           WHERE email_hash = $1 AND success = false AND created_at > now() - interval '24 hours'`, [emailHash]);
        const level = Math.max(0, f[0].n - config.lockout.freeAttempts + 1);
        if (level > 0 && Date.now() < new Date(f[0].last).getTime() + lockout.lockSeconds(level) * 1000) {
          return { error: lockedError(new Date(new Date(f[0].last).getTime() + lockout.lockSeconds(level) * 1000)) };
        }
        await recordAttempt(c, { emailHash, userId: null, req, success: false, reason: 'BAD_CREDENTIALS' });
        return { error: new HttpError(401, 'BAD_CREDENTIALS', GENERIC_LOGIN_FAIL), spray: true };
      }

      const trusted = lockout.verifyDevice(deviceToken, u.id, u.token_version);
      if (lockout.isLocked(u.locked_until) && !trusted) {
        await recordAttempt(c, { emailHash, userId: u.id, req, success: false, reason: 'LOCKED' });
        await audit(c, { req, actorId: u.id, actorRole: u.role, action: 'auth.login', outcome: 'LOCKED' });
        return { error: lockedError(u.locked_until) };
      }

      const valid = await pw.verifyPassword(req.body.password, u.password_hash);
      if (!valid) {
        const s = lockout.onFailure({ failedCount: u.failed_login_count, level: u.lockout_level, lastFailureAt: u.last_failed_at });
        await c.query(
          `UPDATE app.users SET failed_login_count = $2, lockout_level = $3,
             locked_until = CASE WHEN $5 THEN locked_until ELSE COALESCE($4, locked_until) END, last_failed_at = now()
           WHERE id = $1`,
          [u.id, s.failedCount, s.level, s.lockedUntil, trusted],
        );
        await recordAttempt(c, { emailHash, userId: u.id, req, success: false, reason: 'BAD_PASSWORD' });
        await audit(c, { req, actorId: u.id, actorRole: u.role, action: 'auth.login', outcome: 'FAILED', details: { level: s.level } });
        if (s.newlyLocked && !trusted) {
          return { error: lockedError(s.lockedUntil), lockedUser: u, level: s.level };
        }
        return { error: new HttpError(401, 'BAD_CREDENTIALS', GENERIC_LOGIN_FAIL), spray: true };
      }

      if (u.status === 'PENDING_VERIFICATION') return { error: new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Verify your e-mail first. We can resend the code.') };
      if (u.status === 'SUSPENDED' || u.status === 'DELETED') {
        await audit(c, { req, actorId: u.id, action: 'auth.login', outcome: 'DENIED', details: { status: u.status } });
        return { error: new HttpError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Contact support.') };
      }

      // success: reset brute-force counters
      await c.query('UPDATE app.users SET failed_login_count = 0, lockout_level = 0, locked_until = NULL, last_login_at = now() WHERE id = $1', [u.id]);
      await recordAttempt(c, { emailHash, userId: u.id, req, success: true, reason: 'PASSWORD_OK' });

      if (u.mfa_enabled) {
        const { rows: ch } = await c.query(
          `INSERT INTO app.mfa_challenges (user_id, expires_at, ip_hash, user_agent)
           VALUES ($1, now() + interval '5 minutes', $2, $3) RETURNING id`,
          [u.id, req.ipHash, String(req.headers['user-agent'] || '').slice(0, 200)],
        );
        await audit(c, { req, actorId: u.id, actorRole: u.role, action: 'auth.login.password_ok_mfa_pending' });
        return { body: { mfaRequired: true, challengeId: ch[0].id, methods: ['totp', 'recovery', 'email'] } };
      }
      const session = await createSession(c, req, res, u, false);
      await audit(c, { req, actorId: u.id, actorRole: u.role, action: 'auth.login', targetType: 'session' });
      return { body: { ...session, mfaSetupRequired: publicUser(u).mfaRequired } };
    });

    if (result.lockedUser) {
      const u = result.lockedUser;
      await securityEvent({ severity: result.level >= 3 ? 'HIGH' : 'MEDIUM', type: 'ACCOUNT_LOCKED', userId: u.id, ipHash: req.ipHash, details: { level: result.level } });
      await mailer.send({
        to: cryptoUtil.decrypt(u.email_enc, 'users.email'),
        subject: 'Your AirEyes account was temporarily locked',
        title: 'Account temporarily locked',
        paragraphs: [
          `We locked sign-in to your account after ${config.lockout.freeAttempts} incorrect password attempts (lock level ${result.level}, each further failure doubles the wait).`,
          'If this was you, wait or use "Unlock my account" on the sign-in page to get an unlock code.',
          'If this was NOT you, someone may be guessing your password. You can still sign in from devices you used before, and we recommend changing your password and enabling two-factor authentication.',
        ],
      });
    }
    if (result.spray) detectSpraying(req.ipHash);
    if (result.error) throw result.error;
    res.json(result.body);
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------ MFA step
router.post('/mfa/verify', authIpLimit, validate({ body: z.object({
  challengeId: z.string().uuid(), method: z.enum(['totp', 'recovery', 'email']), code: z.string().trim().min(6).max(20),
}) }), async (req, res, next) => {
  try {
    const out = await asSystem(async (c) => {
      const { rows } = await c.query(
        `SELECT ch.*, u.mfa_totp_secret_enc, u.mfa_recovery_hashes, u.mfa_last_step FROM app.mfa_challenges ch
         JOIN app.users u ON u.id = ch.user_id
         WHERE ch.id = $1 AND ch.consumed_at IS NULL AND ch.expires_at > now() FOR UPDATE OF ch`, [req.body.challengeId]);
      const ch = rows[0];
      if (!ch || ch.attempts >= 5) return { error: new HttpError(401, 'MFA_CHALLENGE_INVALID', 'Sign-in step expired. Start again.') };
      let ok = false;
      if (req.body.method === 'totp' && ch.mfa_totp_secret_enc) {
        const step = totp.verifyTotp(cryptoUtil.decrypt(ch.mfa_totp_secret_enc, 'users.mfa'), req.body.code);
        if (step > Number(ch.mfa_last_step)) {
          ok = true;
          await c.query('UPDATE app.users SET mfa_last_step = $2 WHERE id = $1', [ch.user_id, step]);
        }
      } else if (req.body.method === 'recovery') {
        const h = cryptoUtil.blindIndex(req.body.code.replace(/[^A-Za-z0-9]/g, '').toUpperCase(), 'recovery');
        if ((ch.mfa_recovery_hashes || []).includes(h)) {
          ok = true;
          await c.query('UPDATE app.users SET mfa_recovery_hashes = array_remove(mfa_recovery_hashes, $2) WHERE id = $1', [ch.user_id, h]);
          await securityEvent({ severity: 'MEDIUM', type: 'MFA_RECOVERY_CODE_USED', userId: ch.user_id, ipHash: req.ipHash });
        }
      } else if (req.body.method === 'email') {
        ok = await consumeOtp(c, ch.user_id, 'LOGIN_EMAIL_OTP', req.body.code);
      }
      if (!ok) {
        await c.query('UPDATE app.mfa_challenges SET attempts = attempts + 1 WHERE id = $1', [ch.id]);
        await audit(c, { req, actorId: ch.user_id, action: 'auth.mfa', outcome: 'FAILED', details: { method: req.body.method } });
        if (ch.attempts + 1 >= 5) await securityEvent({ severity: 'HIGH', type: 'MFA_BRUTE_FORCE', userId: ch.user_id, ipHash: req.ipHash });
        return { error: new HttpError(401, 'MFA_CODE_INVALID', 'That code is not valid') };
      }
      await c.query('UPDATE app.mfa_challenges SET consumed_at = now() WHERE id = $1', [ch.id]);
      const { rows: ur } = await c.query('SELECT * FROM app.users WHERE id = $1', [ch.user_id]);
      const session = await createSession(c, req, res, ur[0], true);
      await audit(c, { req, actorId: ch.user_id, actorRole: ur[0].role, action: 'auth.login', details: { mfa: req.body.method } });
      return { body: session };
    });
    if (out.error) throw out.error;
    res.json(out.body);
  } catch (e) { next(e); }
});

router.post('/mfa/email-code', otpSendLimit, validate({ body: z.object({ challengeId: z.string().uuid() }) }), async (req, res, next) => {
  try {
    await asSystem(async (c) => {
      const { rows } = await c.query(
        `SELECT ch.user_id, u.email_enc FROM app.mfa_challenges ch JOIN app.users u ON u.id = ch.user_id
         WHERE ch.id = $1 AND ch.consumed_at IS NULL AND ch.expires_at > now()`, [req.body.challengeId]);
      if (!rows.length) return;
      const otp = await issueOtp(c, rows[0].user_id, 'LOGIN_EMAIL_OTP');
      await mailer.send({ to: cryptoUtil.decrypt(rows[0].email_enc, 'users.email'), subject: 'Your AirEyes sign-in code',
        title: 'Sign-in code', paragraphs: ['Use this code to finish signing in. It expires in 10 minutes.'], code: otp });
    });
    res.status(202).json({ message: 'If the sign-in step is still valid, a code has been e-mailed.' });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------ self-service unlock
router.post('/unlock/request', otpSendLimit, validate({ body: z.object({ email }) }), async (req, res, next) => {
  try {
    await asSystem(async (c) => {
      const u = await findUserByEmail(c, req.body.email);
      if (!u) return;
      const otp = await issueOtp(c, u.id, 'ACCOUNT_UNLOCK');
      await mailer.send({ to: req.body.email, subject: 'Your AirEyes unlock code', title: 'Unlock your account',
        paragraphs: ['Enter this code on the sign-in page to unlock your account. It expires in 10 minutes.', 'The device you use will be remembered, so further failed attempts by someone else will not lock you out there.'], code: otp });
      await audit(c, { req, actorId: u.id, action: 'auth.unlock.request', targetType: 'user', targetId: u.id });
    });
    res.status(202).json({ message: 'If an account exists for this e-mail, an unlock code has been sent.' });
  } catch (e) { next(e); }
});

router.post('/unlock/confirm', authIpLimit, validate({ body: z.object({ email, code: code6 }) }), async (req, res, next) => {
  try {
    const user = await asSystem(async (c) => {
      const u = await findUserByEmail(c, req.body.email);
      if (!u || !(await consumeOtp(c, u.id, 'ACCOUNT_UNLOCK', req.body.code))) return null;
      await c.query('UPDATE app.users SET failed_login_count = 0, lockout_level = 0, locked_until = NULL WHERE id = $1', [u.id]);
      await audit(c, { req, actorId: u.id, actorRole: u.role, action: 'auth.unlock', targetType: 'user', targetId: u.id });
      return u;
    });
    if (!user) throw new HttpError(400, 'CODE_INVALID', 'The code is incorrect or has expired');
    lockout.setDeviceCookie(res, user.id, user.token_version);
    await securityEvent({ severity: 'INFO', type: 'ACCOUNT_SELF_UNLOCKED', userId: user.id, ipHash: req.ipHash });
    res.json({ message: 'Your account is unlocked and this device is now trusted. You can sign in.' });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------ password recovery
router.post('/password/forgot', otpSendLimit, validate({ body: z.object({ email }) }), async (req, res, next) => {
  try {
    await asSystem(async (c) => {
      const u = await findUserByEmail(c, req.body.email);
      if (!u) return;
      const otp = await issueOtp(c, u.id, 'PASSWORD_RESET');
      await mailer.send({ to: req.body.email, subject: 'Reset your AirEyes password', title: 'Password reset',
        paragraphs: ['Use this code to choose a new password. It expires in 10 minutes. All your devices will be signed out.'], code: otp });
      await audit(c, { req, actorId: u.id, action: 'auth.password.forgot', targetType: 'user', targetId: u.id });
    });
    res.status(202).json({ message: 'If an account exists for this e-mail, a reset code has been sent.' });
  } catch (e) { next(e); }
});

/** Shared by reset and change: policy + history + aging bookkeeping + global logout. */
async function setNewPassword(c, u, newPassword, { req, reason }) {
  const { rows: hist } = await c.query(
    'SELECT password_hash FROM app.password_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
    [u.id, config.password.historyCount],
  );
  const issues = await pw.validateNewPassword(newPassword, {
    email: cryptoUtil.decrypt(u.email_enc, 'users.email'),
    name: cryptoUtil.decrypt(u.full_name_enc, 'users.full_name'),
    historyHashes: [u.password_hash, ...hist.map((h) => h.password_hash)],
  });
  if (issues.length) throw new HttpError(422, 'WEAK_PASSWORD', issues[0], { problems: issues });
  const hash = await pw.hashPassword(newPassword);
  await c.query(
    `UPDATE app.users SET password_hash = $2, password_changed_at = now(), must_change_password = false,
       token_version = token_version + 1, failed_login_count = 0, lockout_level = 0, locked_until = NULL WHERE id = $1`,
    [u.id, hash],
  );
  await c.query('INSERT INTO app.password_history (user_id, password_hash) VALUES ($1,$2)', [u.id, hash]);
  await c.query(
    `DELETE FROM app.password_history WHERE user_id = $1 AND id NOT IN
       (SELECT id FROM app.password_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2)`,
    [u.id, config.password.historyCount],
  );
  await c.query("UPDATE app.sessions SET revoked_at = now(), revoke_reason = 'password_changed' WHERE user_id = $1 AND revoked_at IS NULL", [u.id]);
  await audit(c, { req, actorId: u.id, actorRole: u.role, action: `auth.password.${reason}`, targetType: 'user', targetId: u.id });
  await mailer.send({ to: cryptoUtil.decrypt(u.email_enc, 'users.email'), subject: 'Your AirEyes password was changed', title: 'Password changed',
    paragraphs: ['Your password was just changed and all devices were signed out.', 'If you did not do this, reset your password immediately and contact support.'] });
}

router.post('/password/reset', authIpLimit, validate({ body: z.object({ email, code: code6, newPassword: password }) }), async (req, res, next) => {
  try {
    // Check the new password first so a weak choice does not burn the code.
    const pre = pw.policyProblems(req.body.newPassword, { email: req.body.email });
    if (pre.length) throw new HttpError(422, 'WEAK_PASSWORD', pre[0], { problems: pre });
    const ok = await asSystem(async (c) => {
      const u = await findUserByEmail(c, req.body.email);
      // a wrong code must COMMIT its attempt counter, so return instead of throwing
      if (!u || !(await consumeOtp(c, u.id, 'PASSWORD_RESET', req.body.code))) return false;
      await setNewPassword(c, u, req.body.newPassword, { req, reason: 'reset' });
      return true;
    });
    if (!ok) throw new HttpError(400, 'CODE_INVALID', 'The code is incorrect or has expired');
    res.json({ message: 'Password updated. Sign in with your new password.' });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------------ refresh / logout / me
router.post('/refresh', csrfProtect, async (req, res, next) => {
  try {
    const raw = req.cookies && req.cookies[tokens.RT_COOKIE];
    if (!raw) throw new HttpError(401, 'NO_SESSION', 'Please sign in');
    const out = await asSystem(async (c) => {
      const { rows } = await c.query(
        `SELECT rt.*, s.user_id, s.revoked_at AS s_revoked, s.expires_at AS s_expires, s.last_seen_at, s.mfa_passed
         FROM app.refresh_tokens rt JOIN app.sessions s ON s.id = rt.session_id
         WHERE rt.token_hash = $1 FOR UPDATE OF rt`, [cryptoUtil.sha256(raw)]);
      const t = rows[0];
      if (!t) return { error: new HttpError(401, 'NO_SESSION', 'Please sign in') };
      if (t.used_at) {
        // Reuse of a rotated token: someone has a stolen copy. Kill the family.
        await c.query("UPDATE app.sessions SET revoked_at = now(), revoke_reason = 'refresh_token_reuse' WHERE id = $1", [t.session_id]);
        await audit(c, { req, actorId: t.user_id, action: 'auth.refresh.reuse_detected', outcome: 'DENIED', targetType: 'session', targetId: t.session_id });
        return { error: new HttpError(401, 'SESSION_REVOKED', 'Your session was ended for your security. Please sign in again.'), theft: t.user_id };
      }
      const idleExpired = new Date(t.last_seen_at).getTime() + config.idleTimeoutSec * 1000 < Date.now();
      if (t.s_revoked || new Date(t.s_expires) < new Date() || new Date(t.expires_at) < new Date() || idleExpired) {
        if (idleExpired && !t.s_revoked) await c.query("UPDATE app.sessions SET revoked_at = now(), revoke_reason = 'idle_timeout' WHERE id = $1", [t.session_id]);
        return { error: new HttpError(401, 'SESSION_ENDED', 'Your session has ended. Please sign in again.') };
      }
      const { rows: ur } = await c.query("SELECT * FROM app.users WHERE id = $1 AND status = 'ACTIVE' AND deleted_at IS NULL", [t.user_id]);
      if (!ur.length) return { error: new HttpError(401, 'SESSION_ENDED', 'Please sign in again.') };
      await c.query('UPDATE app.refresh_tokens SET used_at = now() WHERE id = $1', [t.id]);
      const next2 = tokens.newRefreshToken();
      await c.query('INSERT INTO app.refresh_tokens (session_id, token_hash, expires_at) VALUES ($1,$2,$3)', [t.session_id, next2.hash, next2.expiresAt]);
      await c.query('UPDATE app.sessions SET last_seen_at = now() WHERE id = $1', [t.session_id]);
      tokens.setSessionCookies(res, next2);
      return { body: { accessToken: tokens.signAccessToken({ user: ur[0], sessionId: t.session_id, mfa: t.mfa_passed }), expiresIn: config.accessTtlSec, user: publicUser(ur[0]) } };
    });
    if (out.theft) {
      await securityEvent({ severity: 'CRITICAL', type: 'REFRESH_TOKEN_REUSE', userId: out.theft, ipHash: req.ipHash });
    }
    if (out.error) { tokens.clearSessionCookies(res); throw out.error; }
    res.json(out.body);
  } catch (e) { next(e); }
});

router.post('/logout', csrfProtect, async (req, res, next) => {
  try {
    const raw = req.cookies && req.cookies[tokens.RT_COOKIE];
    if (raw) {
      await asSystem(async (c) => {
        const { rows } = await c.query(
          `UPDATE app.sessions s SET revoked_at = now(), revoke_reason = 'logout' FROM app.refresh_tokens rt
           WHERE rt.token_hash = $1 AND s.id = rt.session_id AND s.revoked_at IS NULL RETURNING s.user_id, s.id`, [cryptoUtil.sha256(raw)]);
        if (rows[0]) await audit(c, { req, actorId: rows[0].user_id, action: 'auth.logout', targetType: 'session', targetId: rows[0].id });
      });
    }
    tokens.clearSessionCookies(res);
    res.json({ message: 'Signed out' });
  } catch (e) { next(e); }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const u = await withContext({ userId: req.user.id, role: req.user.role }, async (c) => {
      const { rows } = await c.query('SELECT * FROM app.users WHERE id = $1', [req.user.id]);
      return rows[0];
    });
    const out = publicUser(u);
    if (u.role === 'DOCTOR') {
      const { rows } = await asSystem((c) => c.query('SELECT verification_status FROM app.doctor_profiles WHERE user_id = $1', [u.id]));
      out.doctorVerification = rows[0] ? rows[0].verification_status : 'NOT_SUBMITTED';
    }
    out.mfaPassedThisSession = req.user.mfaPassed;
    res.json({ user: out });
  } catch (e) { next(e); }
});

module.exports = { router, setNewPassword, publicUser, issueOtp, consumeOtp };
