/**
 * C4 Doctor verification (applicant side) + B7 doctor dashboard (SRS 4.1
 * FR-1.07 - FR-1.14, 4.12 FR-12.01 - FR-12.07, FR-12.15).
 * Every patient read runs in the doctor's own DB context, so RLS only
 * returns rows the patient approved (scope + expiry + verified + consent).
 * Every access to patient data is audit-logged (SRS 5.3.2 Access Logging).
 */
const express = require('express');
const { z } = require('zod');
const { asUser, asSystem } = require('../db');
const { encrypt, decrypt, blindIndex } = require('../security/crypto');
const { audit } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');
const { acceptUpload } = require('../services/uploads');
const { requireVerifiedDoctor } = require('./doctorGate');
const { buildStory } = require('./story');
const { loadReport, renderPdf } = require('./reports');

const router = express.Router();
const id = z.object({ id: z.string().uuid() });
const text = (min, max) => z.string().trim().min(min).max(max);

// ---------------- application / credentials ----------------
router.get('/application', can('doctor:apply'), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const d = (await c.query('SELECT * FROM app.doctor_profiles WHERE user_id = $1', [req.user.id])).rows[0];
      const docs = (await c.query('SELECT id, doc_type, mime, size_bytes, sha256, uploaded_at FROM app.credential_docs WHERE doctor_id = $1 ORDER BY uploaded_at', [req.user.id])).rows;
      const reviews = (await c.query('SELECT decision, reason, decided_at FROM app.verification_reviews WHERE doctor_id = $1 ORDER BY decided_at DESC', [req.user.id])).rows;
      return { application: d ? { ...d, license_no: decrypt(d.license_no_enc, 'doctor.license'), license_no_enc: undefined, license_hash: undefined } : null, documents: docs, reviews };
    });
    res.json(out);
  } catch (e) { next(e); }
});

router.put('/application', can('doctor:apply'), validate({ body: z.object({
  fullName: text(3, 120), qualification: text(2, 120), specialty: text(2, 80), licenseNo: z.string().trim().regex(/^[A-Za-z0-9\-/]{3,40}$/),
  regAuthority: text(2, 80), affiliation: text(2, 120), clinicAddress: text(5, 200), clinicContact: z.string().trim().regex(/^[+0-9 ()-]{7,25}$/),
}) }), async (req, res, next) => {
  try {
    const b = req.body;
    await asUser(req, async (c) => {
      await c.query(
        `INSERT INTO app.doctor_profiles (user_id, full_name, qualification, specialty, license_no_enc, license_hash, reg_authority, affiliation, clinic_address, clinic_contact)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (user_id) DO UPDATE SET full_name=$2, qualification=$3, specialty=$4, license_no_enc=$5, license_hash=$6, reg_authority=$7, affiliation=$8, clinic_address=$9, clinic_contact=$10`,
        [req.user.id, b.fullName, b.qualification, b.specialty, encrypt(b.licenseNo, 'doctor.license'), blindIndex(b.licenseNo, 'license'), b.regAuthority, b.affiliation, b.clinicAddress, b.clinicContact]);
      await audit(c, { req, action: 'doctor.application.submit', targetType: 'doctor', targetId: req.user.id });
    });
    res.json({ message: 'Submitted. An administrator will review your credentials. Status: Pending.' });
  } catch (e) { next(e); }
});

router.post('/credentials', can('doctor:apply'), validate({ body: z.object({ docType: z.enum(['LICENSE', 'DEGREE', 'ID', 'OTHER']), fileBase64: z.string().max(4_500_000) }) }), async (req, res, next) => {
  try {
    const f = acceptUpload(req.body.fileBase64, { allowed: ['application/pdf', 'image/png', 'image/jpeg'], maxBytes: 3 * 1024 * 1024 });
    const docId = await asUser(req, async (c) => {
      const has = (await c.query('SELECT 1 FROM app.doctor_profiles WHERE user_id = $1', [req.user.id])).rows.length;
      if (!has) throw new HttpError(400, 'APPLY_FIRST', 'Fill in your professional details first');
      const n = (await c.query('SELECT count(*)::int AS n FROM app.credential_docs WHERE doctor_id = $1', [req.user.id])).rows[0].n;
      if (n >= 6) throw new HttpError(400, 'LIMIT', 'You can upload up to 6 documents');
      const { rows } = await c.query('INSERT INTO app.credential_docs (doctor_id, doc_type, mime, size_bytes, sha256, content_enc) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [req.user.id, req.body.docType, f.mime, f.buf.length, f.sha256, encrypt(f.buf.toString('base64'), 'doctor.credential')]);
      await audit(c, { req, action: 'doctor.credential.upload', targetType: 'credential', targetId: rows[0].id, details: { type: req.body.docType } });
      return rows[0].id;
    });
    res.status(201).json({ id: docId, sha256: f.sha256 });
  } catch (e) { next(e); }
});

// ---------------- dashboard ----------------
router.use(can('doctor:clinical'), requireVerifiedDoctor);

router.get('/patients', async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT l.id AS link_id, l.patient_id, l.scope, l.location_precision, l.approved_at, l.expires_at, u.full_name_enc,
              (SELECT max(occurred_at) FROM app.symptom_events s WHERE s.user_id = l.patient_id AND s.deleted_at IS NULL) AS last_symptom_at
       FROM app.doctor_patient_links l JOIN app.users u ON u.id = l.patient_id
       WHERE l.doctor_id = $1 AND l.status = 'ACTIVE' AND (l.expires_at IS NULL OR l.expires_at > now()) ORDER BY l.approved_at DESC`, [req.user.id])).rows);
    res.json({ patients: rows.map((r) => ({ ...r, name: decrypt(r.full_name_enc, 'users.full_name'), full_name_enc: undefined })) });
  } catch (e) { next(e); }
});

router.get('/patients/:id/summary', validate({ params: id, query: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }), async (req, res, next) => {
  try {
    const to = req.validQuery.to || new Date();
    const from = req.validQuery.from || new Date(to.getTime() - 14 * 86400_000);
    if (to - from > 31 * 86400_000) throw new HttpError(422, 'VALIDATION', 'Choose 31 days or less');
    const out = await asUser(req, async (c) => {
      const link = (await c.query(
        "SELECT * FROM app.doctor_patient_links WHERE patient_id = $1 AND doctor_id = $2 AND status = 'ACTIVE' AND (expires_at IS NULL OR expires_at > now())",
        [req.params.id, req.user.id])).rows[0];
      if (!link) throw new HttpError(403, 'NO_ACCESS', 'You do not have an active, approved link with this patient');
      const u = (await c.query('SELECT full_name_enc FROM app.users WHERE id = $1', [req.params.id])).rows[0];
      const result = { patient: { id: req.params.id, name: u ? decrypt(u.full_name_enc, 'users.full_name') : null }, scope: link.scope, locationPrecision: link.location_precision, expiresAt: link.expires_at, readOnly: true };
      if (link.scope.includes('PROFILE')) {
        const p = (await c.query('SELECT age_group, activity_prefs, usual_duration_min FROM app.patient_profiles WHERE user_id = $1', [req.params.id])).rows[0] || {};
        const entries = (await c.query('SELECT id, kind, label_enc, provenance, confirmed_at FROM app.profile_entries WHERE user_id = $1', [req.params.id])).rows;
        result.profile = { ageGroup: p.age_group || null, activities: p.activity_prefs || [], usualOutdoorMinutes: p.usual_duration_min || null,
          entries: entries.map((e) => ({ id: e.id, kind: e.kind, label: decrypt(e.label_enc, 'profile.entry'), provenance: e.provenance, confirmedAt: e.confirmed_at })) };
      }
      if (link.scope.includes('ENVIRONMENT') || link.scope.includes('SYMPTOMS')) {
        // RLS returns nothing for categories outside the scope, even if asked
        result.timeline = await buildStory(c, req.params.id, from, to, { precision: link.location_precision, includeEnv: link.scope.includes('ENVIRONMENT'), includeSymptoms: link.scope.includes('SYMPTOMS') });
      }
      if (link.scope.includes('REPORTS')) {
        result.reports = (await c.query("SELECT id, period_start, period_end, included_sections, shared_at, expires_at FROM app.consultation_reports WHERE patient_id = $1 AND doctor_id = $2 AND status = 'SHARED'", [req.params.id, req.user.id])).rows;
      }
      await audit(c, { req, action: 'doctor.patient.view', targetType: 'patient', targetId: req.params.id, details: { scope: link.scope.join(',') } });
      return result;
    });
    res.json(out);
  } catch (e) { next(e); }
});

router.post('/patients/:id/entries/:entryId/confirm', validate({ params: z.object({ id: z.string().uuid(), entryId: z.string().uuid() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query("UPDATE app.profile_entries SET provenance = 'CLINICIAN_CONFIRMED' WHERE id = $1 AND user_id = $2", [req.params.entryId, req.params.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Entry not found or outside your access');
      await audit(c, { req, action: 'doctor.entry.confirm', targetType: 'profile_entry', targetId: req.params.entryId });
    });
    res.json({ message: 'Marked as clinician-confirmed' });
  } catch (e) { next(e); }
});

router.get('/reports', async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT r.id, r.patient_id, r.period_start, r.period_end, r.included_sections, r.shared_at, r.expires_at, u.full_name_enc
       FROM app.consultation_reports r JOIN app.users u ON u.id = r.patient_id WHERE r.doctor_id = $1 AND r.status = 'SHARED' ORDER BY r.shared_at DESC`, [req.user.id])).rows);
    res.json({ reports: rows.map((r) => ({ ...r, patient_name: decrypt(r.full_name_enc, 'users.full_name'), full_name_enc: undefined })) });
  } catch (e) { next(e); }
});

router.get('/reports/:id', validate({ params: id }), async (req, res, next) => {
  try {
    const r = await asUser(req, async (c) => { const x = await loadReport(c, req.params.id); await audit(c, { req, action: 'doctor.report.view', targetType: 'report', targetId: req.params.id }); return x; });
    res.json({ report: r, readOnly: true });
  } catch (e) { next(e); }
});

router.get('/reports/:id/pdf', validate({ params: id }), async (req, res, next) => {
  try {
    const r = await asUser(req, async (c) => { const x = await loadReport(c, req.params.id); await audit(c, { req, action: 'doctor.report.pdf', targetType: 'report', targetId: req.params.id }); return x; });
    renderPdf(res, r, 'verified doctor (read-only)');
  } catch (e) { next(e); }
});

module.exports = { router, asSystem };
