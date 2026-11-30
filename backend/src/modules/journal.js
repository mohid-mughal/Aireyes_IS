/**
 * B3 Symptom Journal (SRS 4.6, FR-06.01 - FR-06.07, FR-06.14 - FR-06.17).
 * Original wording is preserved verbatim (AES-256-GCM encrypted at rest).
 * Occurrence time and entry time are stored separately. Deletion is soft
 * (30-day window) then hard-deleted by the retention job.
 */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { encrypt, decrypt } = require('../security/crypto');
const { audit } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');
const { hasConsent } = require('../services/consentGate');

const router = express.Router();
router.use(can('journal:own'));

const SAFETY_PATTERNS = /(can'?t breathe|cannot breathe|unable to breathe|struggling to breathe|blue lips|lips (are )?blue|chest pain|can'?t speak|cannot speak|inhaler (is )?not (working|helping)|fainted|passed out|severe attack|emergency)/i;
const SAFETY_REMINDER = 'This sounds serious. AirEyes cannot assess symptoms. Follow the asthma action plan from your clinician, and if breathing is very hard, lips look blue, or relief medicine is not helping, call 1122 or your local emergency number now.';

function safetyFlag(text, intensity) {
  return intensity === 'SEVERE' || SAFETY_PATTERNS.test(text || '');
}

const entrySchema = z.object({
  text: z.string().trim().min(1).max(2000),
  occurredAt: z.coerce.date(),
  timezone: z.string().regex(/^[A-Za-z_]+\/[A-Za-z_]+$/).max(40).default('Asia/Karachi'),
  category: z.enum(['COUGH', 'WHEEZE', 'TIGHT_CHEST', 'BREATHLESSNESS', 'OTHER']).nullable().optional(),
  intensity: z.enum(['MILD', 'MODERATE', 'SEVERE']).nullable().optional(),
  inputMode: z.enum(['text', 'voice']).default('text'),
});

function present(r) {
  return {
    id: r.id, text: decrypt(r.original_text_enc, 'symptom.text'), occurredAt: r.occurred_at, timezone: r.timezone, enteredAt: r.entered_at,
    category: r.category, intensity: r.intensity, inputMode: r.input_mode, safetyFlag: r.safety_flag, editedAt: r.edited_at,
  };
}

router.get('/entries', validate({ query: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }), async (req, res, next) => {
  try {
    const q = req.validQuery;
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT * FROM app.symptom_events WHERE user_id = $1 AND deleted_at IS NULL AND occurred_at BETWEEN $2 AND $3 ORDER BY occurred_at DESC LIMIT 500`,
      [req.user.id, q.from || new Date(Date.now() - 30 * 86400_000), q.to || new Date(Date.now() + 86400_000)])).rows);
    res.json({ entries: rows.map(present) });
  } catch (e) { next(e); }
});

router.post('/entries', validate({ body: entrySchema }), async (req, res, next) => {
  try {
    const b = req.body;
    if (b.occurredAt > new Date(Date.now() + 5 * 60_000)) throw new HttpError(422, 'VALIDATION', 'The symptom time cannot be in the future');
    const out = await asUser(req, async (c) => {
      if (b.inputMode === 'voice' && !(await hasConsent(c, req.user.id, 'MICROPHONE'))) {
        throw new HttpError(403, 'CONSENT_REQUIRED', 'Allow microphone use in Privacy settings to save voice entries', { consent: 'MICROPHONE' });
      }
      const flag = safetyFlag(b.text, b.intensity);
      const { rows } = await c.query(
        `INSERT INTO app.symptom_events (user_id, original_text_enc, occurred_at, timezone, category, intensity, input_mode, safety_flag)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [req.user.id, encrypt(b.text, 'symptom.text'), b.occurredAt, b.timezone, b.category || null, b.intensity || null, b.inputMode, flag]);
      await audit(c, { req, action: 'journal.create', targetType: 'symptom', targetId: rows[0].id });
      return present(rows[0]);
    });
    res.status(201).json({ entry: out, safetyReminder: out.safetyFlag ? SAFETY_REMINDER : null });
  } catch (e) { next(e); }
});

router.put('/entries/:id', validate({ params: z.object({ id: z.string().uuid() }), body: entrySchema }), async (req, res, next) => {
  try {
    const b = req.body;
    const out = await asUser(req, async (c) => {
      const { rows } = await c.query(
        `UPDATE app.symptom_events SET original_text_enc = $3, occurred_at = $4, timezone = $5, category = $6, intensity = $7, safety_flag = $8, edited_at = now()
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING *`,
        [req.params.id, req.user.id, encrypt(b.text, 'symptom.text'), b.occurredAt, b.timezone, b.category || null, b.intensity || null, safetyFlag(b.text, b.intensity)]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Entry not found');
      await audit(c, { req, action: 'journal.edit', targetType: 'symptom', targetId: req.params.id });
      return present(rows[0]);
    });
    res.json({ entry: out, safetyReminder: out.safetyFlag ? SAFETY_REMINDER : null });
  } catch (e) { next(e); }
});

router.delete('/entries/:id', validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query('UPDATE app.symptom_events SET deleted_at = now() WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL', [req.params.id, req.user.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Entry not found');
      await audit(c, { req, action: 'journal.delete', targetType: 'symptom', targetId: req.params.id });
    });
    res.json({ message: 'Deleted. It will be permanently removed after 30 days.' });
  } catch (e) { next(e); }
});

module.exports = { router, safetyFlag, SAFETY_REMINDER, present };
