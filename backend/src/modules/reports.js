/**
 * Consultation reports (SRS 4.12, FR-12.08 - FR-12.20).
 * The patient chooses period, sections and location precision, previews the
 * exact content (FR-12.19), then shares it with one linked doctor for a
 * limited time; revocation is immediate. The shared snapshot is frozen,
 * AES-256-GCM encrypted and integrity-protected with a SHA-256 digest, so
 * what the doctor sees is byte-for-byte what the patient approved.
 * Reports contain no AirEyes diagnosis or prescription (FR-12.20).
 */
const express = require('express');
const { z } = require('zod');
const PDFDocument = require('pdfkit');
const config = require('../config');
const { asUser } = require('../db');
const { encrypt, decrypt, sha256, decJson } = require('../security/crypto');
const { audit } = require('../security/audit');
const { limiter } = require('../security/rateLimit');
const { can, validate, HttpError } = require('../security/middleware');
const { buildStory } = require('./story');
const { notify } = require('../services/notify');

const router = express.Router();
const SECTIONS = ['PROFILE', 'ENVIRONMENT', 'SYMPTOMS', 'SUMMARY'];
const id = z.object({ id: z.string().uuid() });

async function buildContent(c, userId, { periodStart, periodEnd, sections, precision }) {
  const from = new Date(`${periodStart}T00:00:00Z`);
  const to = new Date(`${periodEnd}T23:59:59Z`);
  const content = {
    generatedAt: new Date().toISOString(), period: { start: periodStart, end: periodEnd }, sections, locationPrecision: precision,
    notice: 'Prepared by the patient with AirEyes. Contains environmental context and self-reported symptoms only. AirEyes does not diagnose or prescribe; overlaps in time do not show cause.',
  };
  if (sections.includes('PROFILE')) {
    const p = (await c.query('SELECT age_group, activity_prefs, usual_duration_min FROM app.patient_profiles WHERE user_id = $1', [userId])).rows[0] || {};
    const entries = (await c.query('SELECT kind, label_enc, provenance FROM app.profile_entries WHERE user_id = $1', [userId])).rows;
    content.profile = { ageGroup: p.age_group || null, activities: p.activity_prefs || [], usualOutdoorMinutes: p.usual_duration_min || null,
      items: entries.map((e) => ({ kind: e.kind, label: decrypt(e.label_enc, 'profile.entry'), provenance: e.provenance })) };
  }
  if (sections.some((s) => ['ENVIRONMENT', 'SYMPTOMS', 'SUMMARY'].includes(s))) {
    const story = await buildStory(c, userId, from, to, { precision, includeEnv: sections.includes('ENVIRONMENT') || sections.includes('SUMMARY'), includeSymptoms: sections.includes('SYMPTOMS') || sections.includes('SUMMARY') });
    if (sections.includes('SUMMARY')) content.summary = { ...story.stats, missingHours: story.gapCount };
    if (sections.includes('ENVIRONMENT')) {
      content.environment = story.hours.filter((h) => h.environment).map((h) => ({ hour: h.hour, aqi: h.environment.aqi, category: h.environment.category, status: h.environment.status,
        source: h.environment.source, sourceType: h.environment.sourceType, unit: 'US EPA AQI', pm2_5: h.environment.pollutants && h.environment.pollutants.pm2_5 ? h.environment.pollutants.pm2_5.value : null,
        point: h.environment.point }));
      content.missingPeriods = story.gaps.length;
    }
    if (sections.includes('SYMPTOMS')) {
      content.symptoms = story.hours.flatMap((h) => h.symptoms.map((s) => ({ occurredAt: s.occurredAt, text: s.text, category: s.category, intensity: s.intensity, enteredAt: s.enteredAt, edited: !!s.editedAt })));
    }
  }
  return content;
}

const previewSchema = z.object({
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sections: z.array(z.enum(SECTIONS)).min(1), precision: z.enum(['exact', 'approximate', 'none']).default('approximate'),
}).refine((v) => v.periodEnd >= v.periodStart, { message: 'End must be after start', path: ['periodEnd'] })
  .refine((v) => (new Date(v.periodEnd) - new Date(v.periodStart)) / 86400_000 <= 90, { message: 'Choose 90 days or less', path: ['periodEnd'] });

router.post('/preview', can('reports:patient'), limiter('report-build', { limit: config.rate.reportPerHour, windowSec: 3600, by: 'user' }), validate({ body: previewSchema }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const content = await buildContent(c, req.user.id, req.body);
      const json = JSON.stringify(content);
      const { rows } = await c.query(
        `INSERT INTO app.consultation_reports (patient_id, period_start, period_end, included_sections, location_precision, content_enc, content_sha256)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [req.user.id, req.body.periodStart, req.body.periodEnd, req.body.sections, req.body.precision, encrypt(json, 'report.content'), sha256(json)]);
      await audit(c, { req, action: 'report.preview', targetType: 'report', targetId: rows[0].id });
      return { id: rows[0].id, content, status: 'DRAFT' };
    });
    res.status(201).json(out);
  } catch (e) { next(e); }
});

router.get('/', can('reports:patient'), async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT r.id, r.period_start, r.period_end, r.included_sections, r.location_precision, r.status, r.shared_at, r.expires_at, r.revoked_at, r.created_at, d.full_name AS doctor_name
       FROM app.consultation_reports r LEFT JOIN app.doctor_profiles d ON d.user_id = r.doctor_id WHERE r.patient_id = $1 ORDER BY r.created_at DESC LIMIT 100`, [req.user.id])).rows);
    res.json({ reports: rows });
  } catch (e) { next(e); }
});

async function loadReport(c, reportId) {
  const { rows } = await c.query('SELECT * FROM app.consultation_reports WHERE id = $1', [reportId]);
  const r = rows[0];
  if (!r) throw new HttpError(404, 'NOT_FOUND', 'Report not found');
  const json = decrypt(r.content_enc, 'report.content');
  if (sha256(json) !== r.content_sha256) throw new HttpError(500, 'INTEGRITY', 'Report integrity check failed');
  return { ...r, content: JSON.parse(json), content_enc: undefined };
}

router.get('/:id', can('reports:patient'), validate({ params: id }), async (req, res, next) => {
  try { res.json({ report: await asUser(req, (c) => loadReport(c, req.params.id)) }); } catch (e) { next(e); }
});

router.post('/:id/share', can('reports:patient'), validate({ params: id, body: z.object({ doctorId: z.string().uuid(), expiresInDays: z.number().int().min(1).max(30).default(7) }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const link = (await c.query(
        "SELECT id FROM app.doctor_patient_links WHERE patient_id = $1 AND doctor_id = $2 AND status = 'ACTIVE' AND 'REPORTS' = ANY(scope) AND (expires_at IS NULL OR expires_at > now())",
        [req.user.id, req.body.doctorId])).rows[0];
      if (!link) throw new HttpError(400, 'NO_LINK', 'Link with this doctor first and allow the "Reports" scope');
      const r = await c.query(
        `UPDATE app.consultation_reports SET doctor_id = $3, status = 'SHARED', shared_at = now(), expires_at = now() + make_interval(days => $4), revoked_at = NULL
         WHERE id = $1 AND patient_id = $2 AND status IN ('DRAFT','REVOKED','EXPIRED')`, [req.params.id, req.user.id, req.body.doctorId, req.body.expiresInDays]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Report not found');
      await audit(c, { req, action: 'report.share', targetType: 'report', targetId: req.params.id, details: { days: req.body.expiresInDays } });
    });
    await notify({ userId: req.body.doctorId, type: 'REPORT', title: 'A patient shared a consultation report', body: 'Open your AirEyes doctor dashboard to view it (read-only, time-limited).', dedupeKey: `report:${req.params.id}` });
    res.json({ message: `Shared for ${req.body.expiresInDays} day(s). You can revoke it any time.` });
  } catch (e) { next(e); }
});

router.post('/:id/revoke', can('reports:patient'), validate({ params: id }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query("UPDATE app.consultation_reports SET status = 'REVOKED', revoked_at = now() WHERE id = $1 AND patient_id = $2 AND status = 'SHARED'", [req.params.id, req.user.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'No shared report found');
      await audit(c, { req, action: 'report.revoke', targetType: 'report', targetId: req.params.id });
    });
    res.json({ message: 'Sharing revoked' });
  } catch (e) { next(e); }
});

router.delete('/:id', can('reports:patient'), validate({ params: id }), async (req, res, next) => {
  try {
    await asUser(req, (c) => c.query("DELETE FROM app.consultation_reports WHERE id = $1 AND patient_id = $2 AND status <> 'SHARED'", [req.params.id, req.user.id]));
    res.json({ message: 'Deleted' });
  } catch (e) { next(e); }
});

/** Render a report to PDF (patient or doctor views). */
function renderPdf(res, report, viewer) {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'AirEyes consultation report', Producer: 'AirEyes' } });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="aireyes-report-${report.id.slice(0, 8)}.pdf"`);
  doc.pipe(res);
  // Traceable watermark on every page (deters and attributes leakage after download)
  const mark = `AirEyes · read-only · ${viewer} · report ${report.id.slice(0, 8)} · ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const watermark = () => {
    const { width: w, height: h } = doc.page;
    const size = doc._fontSize; const { x, y } = doc;
    doc.save();
    doc.translate(w / 2, h / 2).rotate(-35).fontSize(13).fillColor('#0e7c6b').fillOpacity(0.16)
      .text(mark, -w * 0.6, -7, { width: w * 1.2, align: 'center', lineBreak: false });
    doc.restore();
    doc.fillOpacity(1).fillColor('#000').fontSize(size);
    doc.x = x; doc.y = y;
  };
  watermark();
  doc.on('pageAdded', watermark);
  const c = report.content;
  doc.fontSize(18).fillColor('#0e7c6b').text('AirEyes consultation report');
  doc.moveDown(0.3).fontSize(10).fillColor('#333')
    .text(`Period: ${c.period.start} to ${c.period.end}   Generated: ${c.generatedAt.slice(0, 16).replace('T', ' ')} UTC   Viewer: ${viewer}`)
    .text(`Integrity (SHA-256): ${report.content_sha256}`);
  doc.moveDown(0.5).fontSize(9).fillColor('#a33').text(c.notice);
  doc.fillColor('#000');
  if (c.summary) {
    doc.moveDown().fontSize(13).text('Summary');
    doc.fontSize(10).text(`Symptom entries: ${c.summary.symptomCount} (severe: ${c.summary.severeCount})`)
      .text(`Hours with air data: ${c.summary.hoursWithData}; missing hours: ${c.summary.missingHours}`)
      .text(`Mean AQI (US EPA, modelled): ${c.summary.meanAqi ?? 'unavailable'}`)
      .text(`Hours with symptoms while AQI > 100: ${c.summary.symptomsDuringUnhealthyAir}`);
  }
  if (c.profile) {
    doc.moveDown().fontSize(13).text('Profile (self-reported unless marked)');
    doc.fontSize(10).text(`Age group: ${c.profile.ageGroup || 'not provided'}; usual outdoor time: ${c.profile.usualOutdoorMinutes ? `${c.profile.usualOutdoorMinutes} min` : 'not provided'}`);
    c.profile.items.forEach((i) => doc.text(`• ${i.kind}: ${i.label} [${i.provenance === 'CLINICIAN_CONFIRMED' ? 'clinician-confirmed' : 'self-reported'}]`));
  }
  if (c.symptoms) {
    doc.moveDown().fontSize(13).text(`Symptom events (${c.symptoms.length})`);
    doc.fontSize(9);
    c.symptoms.slice(0, 200).forEach((s) => doc.text(`${s.occurredAt.slice(0, 16).replace('T', ' ')}  ${s.category || '-'} / ${s.intensity || '-'}${s.edited ? ' (edited)' : ''}: "${s.text}"`));
  }
  if (c.environment) {
    doc.moveDown().fontSize(13).text(`Hourly environment (${c.environment.length} hours, ${c.missingPeriods || 0} missing)`);
    doc.fontSize(8);
    c.environment.slice(0, 400).forEach((h) => doc.text(`${h.hour.slice(0, 13).replace('T', ' ')}h  AQI ${h.aqi ?? 'n/a'} (${h.category})  PM2.5 ${h.pm2_5 ?? 'n/a'} µg/m³  ${h.sourceType}/${h.status}${h.point ? `  ~${h.point.lat},${h.point.lon}` : ''}`));
  }
  doc.end();
}

router.get('/:id/pdf', can('reports:patient'), validate({ params: id }), async (req, res, next) => {
  try {
    const r = await asUser(req, async (c) => { const x = await loadReport(c, req.params.id); await audit(c, { req, action: 'report.export_pdf', targetType: 'report', targetId: req.params.id }); return x; });
    renderPdf(res, r, 'patient');
  } catch (e) { next(e); }
});

module.exports = { router, loadReport, renderPdf, buildContent, decJson };
