/**
 * C1-C5 Administration console API (SRS 4.1 FR-1.10 - FR-1.14, 5.3.2, 5.5.1).
 * Administrators manage accounts, doctor verification, data-source notices
 * and security monitoring. They have NO access to patient health data:
 * none of these queries touch health tables, RLS gives the ADMINISTRATOR role
 * no policy on them, and rbac.js grants no health permission.
 * Every action is audit-logged; sensitive ones also raise security events.
 * Admin access itself requires MFA (enforced in can()).
 */
const express = require('express');
const { z } = require('zod');
const { asUser, asSystem } = require('../db');
const { decrypt, blindIndex } = require('../security/crypto');
const { audit, securityEvent } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');
const { notify } = require('../services/notify');

const router = express.Router();
const id = z.object({ id: z.string().uuid() });
const reason = z.string().trim().min(5).max(300);

function notSelf(req) { if (req.params.id === req.user.id) throw new HttpError(400, 'SELF_ACTION', 'You cannot perform this action on your own account'); }

async function endSessions(userId, why) {
  await asSystem(async (c) => {
    await c.query('UPDATE app.sessions SET revoked_at = now(), revoke_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL', [userId, why]);
    await c.query('UPDATE app.users SET token_version = token_version + 1 WHERE id = $1', [userId]);
  });
}

// ---------------- dashboard ----------------
router.get('/stats', can('admin:users'), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => ({
      users: (await c.query('SELECT role, status, count(*)::int AS n FROM app.users GROUP BY role, status ORDER BY role, status')).rows,
      pendingDoctors: (await c.query("SELECT count(*)::int AS n FROM app.doctor_profiles WHERE verification_status = 'PENDING'")).rows[0].n,
      openSecurityEvents: (await c.query("SELECT severity, count(*)::int AS n FROM app.security_events WHERE acknowledged_at IS NULL GROUP BY severity")).rows,
      lockedAccounts: (await c.query('SELECT count(*)::int AS n FROM app.users WHERE locked_until > now()')).rows[0].n,
    }));
    res.json(out);
  } catch (e) { next(e); }
});

// ---------------- users ----------------
router.get('/users', can('admin:users'), validate({ query: z.object({
  email: z.string().trim().email().max(254).optional(), role: z.enum(['PATIENT', 'DOCTOR', 'ADMINISTRATOR', 'MODERATOR']).optional(),
  status: z.enum(['PENDING_VERIFICATION', 'ACTIVE', 'LOCKED', 'SUSPENDED', 'DELETED']).optional(), page: z.coerce.number().int().min(1).max(1000).default(1),
}) }), async (req, res, next) => {
  try {
    const q = req.validQuery;
    // e-mails are encrypted, so search is by exact blind index only (no LIKE over plaintext)
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT id, email_enc, full_name_enc, role, status, mfa_enabled, created_at, last_login_at, password_changed_at, locked_until, lockout_level, failed_login_count
       FROM app.users WHERE ($1::text IS NULL OR email_hash = $1) AND ($2::app.user_role IS NULL OR role = $2) AND ($3::app.user_status IS NULL OR status = $3)
       ORDER BY created_at DESC LIMIT 50 OFFSET $4`,
      [q.email ? blindIndex(q.email.toLowerCase(), 'email') : null, q.role || null, q.status || null, (q.page - 1) * 50])).rows);
    await asUser(req, (c) => audit(c, { req, action: 'admin.users.list', details: { filter: q.email ? 'email' : 'none', role: q.role || '', status: q.status || '' } }));
    res.json({ users: rows.map((u) => ({ ...u, email: decrypt(u.email_enc, 'users.email'), name: decrypt(u.full_name_enc, 'users.full_name'), email_enc: undefined, full_name_enc: undefined, locked: !!(u.locked_until && new Date(u.locked_until) > new Date()) })) });
  } catch (e) { next(e); }
});

router.post('/users/:id/status', can('admin:users'), validate({ params: id, body: z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']), reason }) }), async (req, res, next) => {
  try {
    notSelf(req);
    await asUser(req, async (c) => {
      const r = await c.query("UPDATE app.users SET status = $2 WHERE id = $1 AND status <> 'DELETED'", [req.params.id, req.body.status]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'User not found');
      await audit(c, { req, action: `admin.user.${req.body.status.toLowerCase()}`, targetType: 'user', targetId: req.params.id, details: { reason: req.body.reason } });
    });
    if (req.body.status === 'SUSPENDED') await endSessions(req.params.id, 'admin_suspended');
    await securityEvent({ severity: 'MEDIUM', type: `ADMIN_USER_${req.body.status}`, userId: req.params.id, ipHash: req.ipHash, details: { by: req.user.id } });
    res.json({ message: `Account ${req.body.status.toLowerCase()}` });
  } catch (e) { next(e); }
});

router.post('/users/:id/role', can('admin:users'), validate({ params: id, body: z.object({ role: z.enum(['PATIENT', 'DOCTOR', 'ADMINISTRATOR', 'MODERATOR']), reason }) }), async (req, res, next) => {
  try {
    notSelf(req);
    await asUser(req, async (c) => {
      const r = await c.query('UPDATE app.users SET role = $2 WHERE id = $1 RETURNING role', [req.params.id, req.body.role]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'User not found');
      await audit(c, { req, action: 'admin.user.role', targetType: 'user', targetId: req.params.id, details: { role: req.body.role, reason: req.body.reason } });
    });
    await endSessions(req.params.id, 'role_changed'); // new role takes effect on next sign-in (with MFA enrolment if privileged)
    await securityEvent({ severity: req.body.role === 'ADMINISTRATOR' ? 'HIGH' : 'MEDIUM', type: 'ROLE_CHANGED', userId: req.params.id, ipHash: req.ipHash, details: { role: req.body.role, by: req.user.id } });
    res.json({ message: `Role set to ${req.body.role}. The user must sign in again.` });
  } catch (e) { next(e); }
});

router.post('/users/:id/unlock', can('admin:users'), validate({ params: id, body: z.object({ reason }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query('UPDATE app.users SET locked_until = NULL, failed_login_count = 0, lockout_level = 0 WHERE id = $1', [req.params.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'User not found');
      await audit(c, { req, action: 'admin.user.unlock', targetType: 'user', targetId: req.params.id, details: { reason: req.body.reason } });
    });
    res.json({ message: 'Unlocked' });
  } catch (e) { next(e); }
});

router.post('/users/:id/force-password-change', can('admin:users'), validate({ params: id, body: z.object({ reason }) }), async (req, res, next) => {
  try {
    notSelf(req);
    await asUser(req, async (c) => {
      const r = await c.query('UPDATE app.users SET must_change_password = true WHERE id = $1', [req.params.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'User not found');
      await audit(c, { req, action: 'admin.user.force_password_change', targetType: 'user', targetId: req.params.id, details: { reason: req.body.reason } });
    });
    await endSessions(req.params.id, 'admin_forced_password_change');
    res.json({ message: 'The user must set a new password at next sign-in. All sessions ended.' });
  } catch (e) { next(e); }
});

router.post('/users/:id/revoke-sessions', can('admin:users'), validate({ params: id, body: z.object({ reason }) }), async (req, res, next) => {
  try {
    await endSessions(req.params.id, 'admin_revoked');
    await asUser(req, (c) => audit(c, { req, action: 'admin.user.revoke_sessions', targetType: 'user', targetId: req.params.id, details: { reason: req.body.reason } }));
    res.json({ message: 'All sessions ended' });
  } catch (e) { next(e); }
});

// ---------------- doctor verification (C4) ----------------
router.get('/doctors', can('admin:verify-doctors'), validate({ query: z.object({ status: z.enum(['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED_OR_EXPIRED']).default('PENDING') }) }), async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => {
      const ds = (await c.query('SELECT * FROM app.doctor_profiles WHERE verification_status = $1 ORDER BY created_at LIMIT 100', [req.validQuery.status])).rows;
      for (const d of ds) {
        // eslint-disable-next-line no-await-in-loop
        d.documents = (await c.query('SELECT id, doc_type, mime, size_bytes, sha256, uploaded_at FROM app.credential_docs WHERE doctor_id = $1', [d.user_id])).rows;
        // eslint-disable-next-line no-await-in-loop
        d.reviews = (await c.query('SELECT decision, reason, decided_at FROM app.verification_reviews WHERE doctor_id = $1 ORDER BY decided_at DESC', [d.user_id])).rows;
        d.license_no = decrypt(d.license_no_enc, 'doctor.license');
        delete d.license_no_enc; delete d.license_hash;
      }
      await audit(c, { req, action: 'admin.doctors.list', details: { status: req.validQuery.status } });
      return ds;
    });
    res.json({ doctors: rows });
  } catch (e) { next(e); }
});

router.get('/doctors/credentials/:id', can('admin:verify-doctors'), validate({ params: id }), async (req, res, next) => {
  try {
    const d = await asUser(req, async (c) => {
      const r = (await c.query('SELECT doctor_id, mime, sha256, content_enc FROM app.credential_docs WHERE id = $1', [req.params.id])).rows[0];
      if (!r) throw new HttpError(404, 'NOT_FOUND', 'Document not found');
      await audit(c, { req, action: 'admin.credential.view', targetType: 'credential', targetId: req.params.id });
      return r;
    });
    res.setHeader('Content-Type', d.mime);
    res.setHeader('Content-Disposition', `attachment; filename="credential-${req.params.id.slice(0, 8)}"`);
    res.setHeader('X-Content-SHA256', d.sha256);
    res.send(Buffer.from(decrypt(d.content_enc, 'doctor.credential'), 'base64'));
  } catch (e) { next(e); }
});

router.post('/doctors/:id/decision', can('admin:verify-doctors'), validate({ params: id, body: z.object({
  decision: z.enum(['VERIFIED', 'REJECTED', 'SUSPENDED_OR_EXPIRED']), reason, validMonths: z.number().int().min(1).max(36).default(12),
}) }), async (req, res, next) => {
  try {
    notSelf(req);
    const b = req.body;
    await asUser(req, async (c) => {
      const docs = (await c.query('SELECT count(*)::int AS n FROM app.credential_docs WHERE doctor_id = $1', [req.params.id])).rows[0].n;
      if (b.decision === 'VERIFIED' && docs === 0) throw new HttpError(400, 'NO_EVIDENCE', 'At least one credential document is required to verify');
      const r = await c.query(
        `UPDATE app.doctor_profiles SET verification_status = $2::app.verification_status, verified_at = CASE WHEN $2::text = 'VERIFIED' THEN now() ELSE NULL END,
           verification_expires_at = CASE WHEN $2::text = 'VERIFIED' THEN now() + make_interval(months => $3::int) ELSE NULL END WHERE user_id = $1`,
        [req.params.id, b.decision, b.validMonths]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Application not found');
      await c.query('INSERT INTO app.verification_reviews (doctor_id, admin_id, decision, reason) VALUES ($1,$2,$3,$4)', [req.params.id, req.user.id, b.decision, b.reason]);
      await audit(c, { req, action: `admin.doctor.${b.decision.toLowerCase()}`, targetType: 'doctor', targetId: req.params.id, details: { reason: b.reason } });
    });
    await securityEvent({ severity: 'INFO', type: `DOCTOR_${b.decision}`, userId: req.params.id, details: { by: req.user.id } });
    await notify({ userId: req.params.id, type: 'SECURITY', title: 'Your doctor verification was reviewed', body: `Decision: ${b.decision.replace(/_/g, ' ').toLowerCase()}. Reason: ${b.reason}`, dedupeKey: `verify:${req.params.id}:${Date.now()}`, email: true, critical: true });
    res.json({ message: `Doctor ${b.decision.toLowerCase()}` });
  } catch (e) { next(e); }
});

// ---------------- audit and security monitoring ----------------
router.get('/audit', can('admin:audit'), validate({ query: z.object({
  action: z.string().trim().max(60).optional(), actorId: z.string().uuid().optional(), targetId: z.string().max(64).optional(),
  before: z.coerce.number().int().positive().optional(),
}) }), async (req, res, next) => {
  try {
    const q = req.validQuery;
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT id, created_at, actor_id, actor_role, action, target_type, target_id, outcome, ip_hash, request_id, details, row_hash
       FROM app.audit_log WHERE ($1::text IS NULL OR action LIKE $1 || '%') AND ($2::uuid IS NULL OR actor_id = $2) AND ($3::text IS NULL OR target_id = $3)
         AND ($4::bigint IS NULL OR id < $4) ORDER BY id DESC LIMIT 200`,
      [q.action ? q.action.replace(/[%_\\]/g, '') : null, q.actorId || null, q.targetId || null, q.before || null])).rows);
    res.json({ entries: rows });
  } catch (e) { next(e); }
});

router.get('/audit/verify', can('admin:audit'), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const broken = (await c.query('SELECT app.audit_verify() AS broken')).rows[0].broken;
      const n = (await c.query('SELECT count(*)::int AS n, max(id) AS last FROM app.audit_log')).rows[0];
      await audit(c, { req, action: 'admin.audit.verify', outcome: broken ? 'FAILURE' : 'SUCCESS' });
      return { intact: broken === null, firstBrokenId: broken, entries: n.n, lastId: n.last };
    });
    if (!out.intact) await securityEvent({ severity: 'CRITICAL', type: 'AUDIT_CHAIN_BROKEN', details: { id: out.firstBrokenId } });
    res.json(out);
  } catch (e) { next(e); }
});

router.get('/security-events', can('admin:security-events'), validate({ query: z.object({ open: z.enum(['true', 'false']).default('true') }) }), async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      'SELECT * FROM app.security_events WHERE ($1 = false OR acknowledged_at IS NULL) ORDER BY created_at DESC LIMIT 200', [req.validQuery.open === 'true'])).rows);
    res.json({ events: rows });
  } catch (e) { next(e); }
});

router.post('/security-events/:id/ack', can('admin:security-events'), validate({ params: z.object({ id: z.coerce.number().int().positive() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query('UPDATE app.security_events SET acknowledged_by = $2, acknowledged_at = now() WHERE id = $1 AND acknowledged_at IS NULL', [req.params.id, req.user.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Event not found or already acknowledged');
      await audit(c, { req, action: 'admin.security_event.ack', targetType: 'security_event', targetId: String(req.params.id) });
    });
    res.json({ message: 'Acknowledged' });
  } catch (e) { next(e); }
});

// ---------------- data sources and notices (C5) ----------------
router.get('/sources', can('admin:notices'), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => ({
      sources: (await c.query('SELECT * FROM app.data_sources ORDER BY name')).rows,
      notices: (await c.query('SELECT * FROM app.source_notices ORDER BY valid_from DESC LIMIT 100')).rows,
    }));
    res.json(out);
  } catch (e) { next(e); }
});

router.put('/sources/:id', can('admin:notices'), validate({ params: id, body: z.object({ status: z.enum(['active', 'degraded', 'down']) }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query('UPDATE app.data_sources SET status = $2 WHERE id = $1', [req.params.id, req.body.status]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Source not found');
      await audit(c, { req, action: 'admin.source.status', targetType: 'source', targetId: req.params.id, details: { status: req.body.status } });
    });
    res.json({ message: 'Saved' });
  } catch (e) { next(e); }
});

router.post('/notices', can('admin:notices'), validate({ body: z.object({ sourceId: z.string().uuid().optional(), message: z.string().trim().min(5).max(500), validTo: z.coerce.date().optional() }) }), async (req, res, next) => {
  try {
    const nid = await asUser(req, async (c) => {
      const { rows } = await c.query('INSERT INTO app.source_notices (source_id, admin_id, message, valid_to) VALUES ($1,$2,$3,$4) RETURNING id', [req.body.sourceId || null, req.user.id, req.body.message, req.body.validTo || null]);
      await audit(c, { req, action: 'admin.notice.create', targetType: 'notice', targetId: rows[0].id });
      return rows[0].id;
    });
    res.status(201).json({ id: nid });
  } catch (e) { next(e); }
});

router.delete('/notices/:id', can('admin:notices'), validate({ params: id }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      await c.query('DELETE FROM app.source_notices WHERE id = $1', [req.params.id]);
      await audit(c, { req, action: 'admin.notice.delete', targetType: 'notice', targetId: req.params.id });
    });
    res.json({ message: 'Deleted' });
  } catch (e) { next(e); }
});

module.exports = { router };
