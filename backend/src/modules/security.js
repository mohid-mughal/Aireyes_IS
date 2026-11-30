/**
 * Account security self-service (/v1/security): password change with aging
 * and history, active sessions and remote sign-out, TOTP MFA enrolment with
 * recovery codes, personal security activity.
 */
const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { asSystem, asUser } = require('../db');
const cu = require('../security/crypto');
const pw = require('../security/passwords');
const totp = require('../security/totp');
const { audit, securityEvent } = require('../security/audit');
const { HttpError, validate, can } = require('../security/middleware');
const { setNewPassword } = require('./auth');

const router = express.Router();
router.use(can('security:self'));

async function loadUser(c, id) {
  const { rows } = await c.query('SELECT * FROM app.users WHERE id = $1', [id]);
  return rows[0];
}

router.post('/password', validate({ body: z.object({ currentPassword: z.string().min(1).max(128), newPassword: z.string().min(1).max(128) }) }), async (req, res, next) => {
  try {
    await asSystem(async (c) => {
      const u = await loadUser(c, req.user.id);
      if (!(await pw.verifyPassword(req.body.currentPassword, u.password_hash))) {
        await audit(c, { req, action: 'security.password.change', outcome: 'FAILED' });
        throw new HttpError(400, 'BAD_PASSWORD', 'Your current password is incorrect');
      }
      const minAgeH = config.password.minAgeHours;
      if (minAgeH && !u.must_change_password && Date.now() - new Date(u.password_changed_at) < minAgeH * 3600_000) {
        throw new HttpError(400, 'PASSWORD_TOO_NEW', `You can change your password again ${minAgeH} h after the last change`);
      }
      await setNewPassword(c, u, req.body.newPassword, { req, reason: 'change' });
    });
    res.json({ message: 'Password changed. Please sign in again on all devices.' });
  } catch (e) { next(e); }
});

router.get('/sessions', async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT id, created_at, last_seen_at, user_agent, mfa_passed FROM app.sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_seen_at DESC`, [req.user.id])).rows);
    res.json({ sessions: rows.map((s) => ({ ...s, current: s.id === req.user.sessionId })) });
  } catch (e) { next(e); }
});

router.delete('/sessions/:id', validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      await c.query("UPDATE app.sessions SET revoked_at = now(), revoke_reason = 'user_revoked' WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]);
      await audit(c, { req, action: 'security.session.revoke', targetType: 'session', targetId: req.params.id });
    });
    res.json({ message: 'Session ended' });
  } catch (e) { next(e); }
});

router.post('/sessions/revoke-all', async (req, res, next) => {
  try {
    await asSystem(async (c) => {
      await c.query("UPDATE app.sessions SET revoked_at = now(), revoke_reason = 'logout_everywhere' WHERE user_id = $1 AND revoked_at IS NULL", [req.user.id]);
      await c.query('UPDATE app.users SET token_version = token_version + 1 WHERE id = $1', [req.user.id]);
      await audit(c, { req, action: 'security.session.revoke_all' });
    });
    res.json({ message: 'Signed out of every device' });
  } catch (e) { next(e); }
});

// ---------- TOTP MFA ----------
router.post('/mfa/setup', async (req, res, next) => {
  try {
    const out = await asSystem(async (c) => {
      const u = await loadUser(c, req.user.id);
      if (u.mfa_enabled) throw new HttpError(409, 'MFA_ALREADY_ON', 'Two-factor authentication is already enabled');
      const secret = totp.generateSecret();
      await c.query('UPDATE app.users SET mfa_totp_secret_enc = $2 WHERE id = $1', [u.id, cu.encrypt(secret, 'users.mfa')]);
      return { secret, otpauthUrl: totp.otpauthUrl(secret, cu.decrypt(u.email_enc, 'users.email')) };
    });
    res.json(out);
  } catch (e) { next(e); }
});

router.post('/mfa/enable', validate({ body: z.object({ code: z.string().regex(/^\d{6}$/) }) }), async (req, res, next) => {
  try {
    const codes = await asSystem(async (c) => {
      const u = await loadUser(c, req.user.id);
      if (!u.mfa_totp_secret_enc || u.mfa_enabled) throw new HttpError(400, 'MFA_SETUP_FIRST', 'Start the set-up first');
      const step = totp.verifyTotp(cu.decrypt(u.mfa_totp_secret_enc, 'users.mfa'), req.body.code);
      if (step < 0) throw new HttpError(400, 'MFA_CODE_INVALID', 'That code is not valid. Check the time on your phone.');
      const recovery = Array.from({ length: 10 }, () => cu.randomCode(8));
      const hashes = recovery.map((r) => cu.blindIndex(r.replace(/[^A-Za-z0-9]/g, ''), 'recovery'));
      await c.query('UPDATE app.users SET mfa_enabled = true, mfa_recovery_hashes = $2, mfa_last_step = $3 WHERE id = $1', [u.id, hashes, step]);
      await c.query('UPDATE app.sessions SET mfa_passed = true WHERE id = $1', [req.user.sessionId]);
      await audit(c, { req, action: 'security.mfa.enable' });
      return recovery;
    });
    res.json({ message: 'Two-factor authentication is on. Save these recovery codes somewhere safe; each works once.', recoveryCodes: codes });
  } catch (e) { next(e); }
});

router.post('/mfa/disable', validate({ body: z.object({ password: z.string().min(1).max(128), code: z.string().regex(/^\d{6}$/) }) }), async (req, res, next) => {
  try {
    await asSystem(async (c) => {
      const u = await loadUser(c, req.user.id);
      if (['DOCTOR', 'ADMINISTRATOR', 'MODERATOR'].includes(u.role)) {
        throw new HttpError(403, 'MFA_MANDATORY', 'Two-factor authentication is mandatory for your role');
      }
      const okPw = await pw.verifyPassword(req.body.password, u.password_hash);
      const okCode = u.mfa_totp_secret_enc && totp.verifyTotp(cu.decrypt(u.mfa_totp_secret_enc, 'users.mfa'), req.body.code) > Number(u.mfa_last_step);
      if (!okPw || !okCode) throw new HttpError(400, 'VERIFY_FAILED', 'Password or code is incorrect');
      await c.query("UPDATE app.users SET mfa_enabled = false, mfa_totp_secret_enc = NULL, mfa_recovery_hashes = '{}' WHERE id = $1", [u.id]);
      await audit(c, { req, action: 'security.mfa.disable' });
    });
    await securityEvent({ severity: 'MEDIUM', type: 'MFA_DISABLED', userId: req.user.id, ipHash: req.ipHash });
    res.json({ message: 'Two-factor authentication turned off' });
  } catch (e) { next(e); }
});

router.get('/activity', async (req, res, next) => {
  try {
    const rows = await asSystem(async (c) => (await c.query(
      `SELECT created_at, success, reason FROM app.login_attempts WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [req.user.id])).rows);
    res.json({ attempts: rows });
  } catch (e) { next(e); }
});

module.exports = { router };
