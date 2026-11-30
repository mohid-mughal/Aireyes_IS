/**
 * B7 Patient-Doctor Linking (SRS 4.11, FR-11.01 - FR-11.10; SDD Figure 4.5).
 *
 *   patient creates a single-use code (QR) valid 15 min  ->  verified doctor
 *   redeems it (pending request)  ->  patient explicitly approves with a data
 *   scope, an optional expiry and a location precision  ->  doctor gets
 *   read-only access to exactly that scope (enforced by RLS)  ->  patient can
 *   revoke at any time (immediate).
 * Codes are 40-bit random, stored only as HMAC; redemption attempts are rate
 * limited and wrong guesses raise security events.
 */
const express = require('express');
const { z } = require('zod');
const { asUser, asSystem } = require('../db');
const { blindIndex, randomCode, decrypt } = require('../security/crypto');
const { audit, securityEvent } = require('../security/audit');
const { limiter } = require('../security/rateLimit');
const { can, validate, HttpError } = require('../security/middleware');
const { notify } = require('../services/notify');
const { requireVerifiedDoctor } = require('./doctorGate');

const router = express.Router();
const SCOPES = ['PROFILE', 'ENVIRONMENT', 'SYMPTOMS', 'REPORTS'];
const id = z.object({ id: z.string().uuid() });
const codeHash = (code) => blindIndex(code.replace(/[^A-Z0-9]/gi, '').toUpperCase(), 'linkcode');

// FR-11.01/02: search verified doctors
router.get('/doctors', can('links:patient'), validate({ query: z.object({ q: z.string().trim().max(80).default('') }) }), async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT d.user_id AS id, d.full_name, d.qualification, d.specialty, d.affiliation, d.clinic_address, d.clinic_contact, d.verified_at,
              (SELECT json_agg(json_build_object('name', cl.name, 'mode', cl.consult_mode)) FROM app.clinics cl WHERE cl.doctor_id = d.user_id) AS clinics
       FROM app.doctor_profiles d WHERE d.verification_status = 'VERIFIED'
         AND ($1 = '' OR d.full_name ILIKE '%' || $1 || '%' OR d.specialty ILIKE '%' || $1 || '%' OR d.affiliation ILIKE '%' || $1 || '%')
       ORDER BY d.full_name LIMIT 50`, [req.validQuery.q.replace(/[%_\\]/g, '')])).rows);
    res.json({ doctors: rows });
  } catch (e) { next(e); }
});

router.post('/codes', can('links:patient'), limiter('link-code', { limit: 10, windowSec: 3600, by: 'user' }), async (req, res, next) => {
  try {
    const code = randomCode(8);
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await asUser(req, async (c) => {
      await c.query('UPDATE app.link_codes SET expires_at = now() WHERE patient_id = $1 AND used_at IS NULL AND expires_at > now()', [req.user.id]);
      await c.query('INSERT INTO app.link_codes (patient_id, code_hash, expires_at) VALUES ($1,$2,$3)', [req.user.id, codeHash(code), expiresAt]);
      await audit(c, { req, action: 'link.code.create' });
    });
    res.status(201).json({ code, qrPayload: `aireyes-link:${code}`, expiresAt, note: 'Show this to your doctor. It works once and expires in 15 minutes. The doctor gets nothing until you approve.' });
  } catch (e) { next(e); }
});

router.post('/redeem', can('doctor:clinical'), requireVerifiedDoctor, limiter('link-redeem', { limit: 10, windowSec: 3600, by: 'user' }),
  validate({ body: z.object({ code: z.string().trim().min(8).max(12) }) }), async (req, res, next) => {
    try {
      const out = await asSystem(async (c) => {
        const { rows } = await c.query(
          'SELECT * FROM app.link_codes WHERE code_hash = $1 AND used_at IS NULL AND expires_at > now() FOR UPDATE', [codeHash(req.body.code)]);
        if (!rows.length) return { error: true };
        const lc = rows[0];
        await c.query('UPDATE app.link_codes SET used_at = now(), used_by_doctor_id = $2 WHERE id = $1', [lc.id, req.user.id]);
        const existing = (await c.query("SELECT id FROM app.doctor_patient_links WHERE patient_id = $1 AND doctor_id = $2 AND status IN ('PENDING','ACTIVE')", [lc.patient_id, req.user.id])).rows[0];
        if (existing) return { linkId: existing.id, patientId: lc.patient_id };
        const { rows: l } = await c.query("INSERT INTO app.doctor_patient_links (patient_id, doctor_id, status) VALUES ($1,$2,'PENDING') RETURNING id", [lc.patient_id, req.user.id]);
        await audit(c, { req, action: 'link.redeem', targetType: 'link', targetId: l[0].id });
        return { linkId: l[0].id, patientId: lc.patient_id };
      });
      if (out.error) {
        await securityEvent({ severity: 'LOW', type: 'LINK_CODE_INVALID', userId: req.user.id, ipHash: req.ipHash });
        throw new HttpError(400, 'CODE_INVALID', 'This code is not valid or has expired. Ask the patient for a new one.');
      }
      await notify({ userId: out.patientId, type: 'LINK', title: 'A doctor wants to connect', body: 'A verified doctor used your link code. Open AirEyes > Doctors to approve or reject, and choose exactly what they can see.', dedupeKey: `link:${out.linkId}`, email: true });
      res.status(201).json({ linkId: out.linkId, status: 'PENDING', message: 'Request sent. You will get access only after the patient approves.' });
    } catch (e) { next(e); }
  });

router.get('/', async (req, res, next) => {
  try {
    const role = req.user.role;
    if (!['PATIENT', 'DOCTOR'].includes(role)) throw new HttpError(403, 'FORBIDDEN', 'Not available for your role');
    const rows = await asUser(req, async (c) => {
      if (role === 'PATIENT') {
        return (await c.query(
          `SELECT l.*, d.full_name AS doctor_name, d.specialty, d.affiliation FROM app.doctor_patient_links l
           JOIN app.doctor_profiles d ON d.user_id = l.doctor_id WHERE l.patient_id = $1 ORDER BY l.requested_at DESC`, [req.user.id])).rows;
      }
      const links = (await c.query(
        `SELECT l.*, u.full_name_enc FROM app.doctor_patient_links l JOIN app.users u ON u.id = l.patient_id
         WHERE l.doctor_id = $1 ORDER BY l.requested_at DESC`, [req.user.id])).rows;
      return links.map((l) => ({ ...l, patient_name: decrypt(l.full_name_enc, 'users.full_name'), full_name_enc: undefined }));
    });
    res.json({ links: rows });
  } catch (e) { next(e); }
});

router.post('/:id/approve', can('links:patient'), validate({ params: id, body: z.object({
  scope: z.array(z.enum(SCOPES)).min(1),
  expiresAt: z.coerce.date().optional(),
  locationPrecision: z.enum(['exact', 'approximate', 'none']).default('approximate'),
}) }), async (req, res, next) => {
  try {
    if (req.body.expiresAt && req.body.expiresAt <= new Date()) throw new HttpError(422, 'VALIDATION', 'Expiry must be in the future');
    const doctorId = await asUser(req, async (c) => {
      const { rows } = await c.query(
        `UPDATE app.doctor_patient_links SET status = 'ACTIVE', scope = $3, expires_at = $4, location_precision = $5, approved_at = now()
         WHERE id = $1 AND patient_id = $2 AND status = 'PENDING' RETURNING doctor_id`,
        [req.params.id, req.user.id, [...new Set(req.body.scope)], req.body.expiresAt || null, req.body.locationPrecision]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'No pending request found');
      // approving is an explicit, recorded consent to share with this doctor
      await c.query("INSERT INTO app.consent_records (user_id, consent_type, granted, precision_level) VALUES ($1,'DOCTOR_SHARING',true,$2)", [req.user.id, req.body.locationPrecision]);
      await audit(c, { req, action: 'link.approve', targetType: 'link', targetId: req.params.id, details: { scope: req.body.scope, expires: !!req.body.expiresAt } });
      return rows[0].doctor_id;
    });
    await notify({ userId: doctorId, type: 'LINK', title: 'Patient approved your request', body: 'A patient approved your connection. Their shared information is now in your dashboard.', dedupeKey: `link-ok:${req.params.id}` });
    res.json({ message: 'Approved. The doctor can now see only what you selected.' });
  } catch (e) { next(e); }
});

router.post('/:id/reject', can('links:patient'), validate({ params: id }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query("UPDATE app.doctor_patient_links SET status = 'REJECTED' WHERE id = $1 AND patient_id = $2 AND status = 'PENDING'", [req.params.id, req.user.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'No pending request found');
      await audit(c, { req, action: 'link.reject', targetType: 'link', targetId: req.params.id });
    });
    res.json({ message: 'Rejected' });
  } catch (e) { next(e); }
});

router.post('/:id/revoke', can('links:patient'), validate({ params: id }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query("UPDATE app.doctor_patient_links SET status = 'REVOKED', revoked_at = now() WHERE id = $1 AND patient_id = $2 AND status IN ('ACTIVE','PENDING') RETURNING doctor_id", [req.params.id, req.user.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'No active link found');
      // shared reports to that doctor are revoked too
      await c.query("UPDATE app.consultation_reports SET status = 'REVOKED', revoked_at = now() WHERE patient_id = $1 AND doctor_id = $2 AND status = 'SHARED'", [req.user.id, r.rows[0].doctor_id]);
      await audit(c, { req, action: 'link.revoke', targetType: 'link', targetId: req.params.id });
    });
    res.json({ message: 'Access removed immediately.' });
  } catch (e) { next(e); }
});

module.exports = { router, SCOPES };
