/**
 * B4 Patient Health & Activity Profile (SRS 4.2, FR-02.01 - FR-02.07).
 * Sensitive answers are AES-GCM encrypted. Every item carries provenance:
 * SELF_REPORTED unless a linked, verified doctor confirms it. Skipped
 * questions stay NULL - nothing is invented.
 */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { encrypt, decrypt } = require('../security/crypto');
const { audit } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');

const router = express.Router();
router.use(can('profile:own'));

const ACTIVITIES = ['walking', 'running', 'cycling', 'sports', 'gardening', 'commuting', 'outdoor_work', 'playground', 'prayer_outdoors', 'shopping'];

async function load(c, userId) {
  const { rows } = await c.query('SELECT * FROM app.patient_profiles WHERE user_id = $1', [userId]);
  const p = rows[0] || {};
  const { rows: entries } = await c.query(
    'SELECT id, kind, label_enc, provenance, confirmed_at, created_at FROM app.profile_entries WHERE user_id = $1 ORDER BY created_at', [userId]);
  return {
    ageGroup: p.age_group || null,
    activityPrefs: p.activity_prefs || [],
    outdoorPattern: p.outdoor_pattern_enc ? decrypt(p.outdoor_pattern_enc, 'profile.outdoor') : null,
    usualDurationMin: p.usual_duration_min || null,
    timezone: p.timezone || 'Asia/Karachi',
    actionPlan: p.action_plan_enc ? decrypt(p.action_plan_enc, 'profile.action_plan') : null,
    entries: entries.map((e) => ({ id: e.id, kind: e.kind, label: decrypt(e.label_enc, 'profile.entry'), provenance: e.provenance, confirmedAt: e.confirmed_at, createdAt: e.created_at })),
    activityOptions: ACTIVITIES,
  };
}

router.get('/', async (req, res, next) => {
  try { res.json({ profile: await asUser(req, (c) => load(c, req.user.id)) }); } catch (e) { next(e); }
});

const profileSchema = z.object({
  ageGroup: z.enum(['child', 'teen', 'adult', 'senior']).nullable().optional(),
  activityPrefs: z.array(z.enum(ACTIVITIES)).max(10).optional(),
  outdoorPattern: z.string().trim().max(500).nullable().optional(),
  usualDurationMin: z.number().int().min(5).max(600).nullable().optional(),
  timezone: z.string().regex(/^[A-Za-z_]+\/[A-Za-z_]+$/).max(40).optional(),
  actionPlan: z.string().trim().max(1000).nullable().optional(),
});

router.put('/', validate({ body: profileSchema }), async (req, res, next) => {
  try {
    const b = req.body;
    const profile = await asUser(req, async (c) => {
      await c.query(
        `INSERT INTO app.patient_profiles (user_id, age_group, activity_prefs, outdoor_pattern_enc, usual_duration_min, timezone, action_plan_enc, updated_at)
         VALUES ($1,$2,COALESCE($3::text[],'{}'),$4,$5,COALESCE($6,'Asia/Karachi'),$7,now())
         ON CONFLICT (user_id) DO UPDATE SET
           age_group = CASE WHEN $8 THEN EXCLUDED.age_group ELSE app.patient_profiles.age_group END,
           activity_prefs = COALESCE($3::text[], app.patient_profiles.activity_prefs),
           outdoor_pattern_enc = CASE WHEN $9 THEN EXCLUDED.outdoor_pattern_enc ELSE app.patient_profiles.outdoor_pattern_enc END,
           usual_duration_min = CASE WHEN $10 THEN EXCLUDED.usual_duration_min ELSE app.patient_profiles.usual_duration_min END,
           timezone = COALESCE($6, app.patient_profiles.timezone),
           action_plan_enc = CASE WHEN $11 THEN EXCLUDED.action_plan_enc ELSE app.patient_profiles.action_plan_enc END,
           updated_at = now()`,
        [req.user.id, b.ageGroup ?? null, b.activityPrefs ?? null,
          b.outdoorPattern ? encrypt(b.outdoorPattern, 'profile.outdoor') : null, b.usualDurationMin ?? null, b.timezone ?? null,
          b.actionPlan ? encrypt(b.actionPlan, 'profile.action_plan') : null,
          'ageGroup' in b, 'outdoorPattern' in b, 'usualDurationMin' in b, 'actionPlan' in b],
      );
      await audit(c, { req, action: 'profile.update', targetType: 'profile', targetId: req.user.id, details: { fields: Object.keys(b) } });
      return load(c, req.user.id);
    });
    res.json({ profile });
  } catch (e) { next(e); }
});

router.post('/entries', validate({ body: z.object({ kind: z.enum(['CONDITION', 'SENSITIVITY', 'TRIGGER', 'MEDICATION_NOTE']), label: z.string().trim().min(2).max(120) }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const { rows } = await c.query(
        "INSERT INTO app.profile_entries (user_id, kind, label_enc, provenance) VALUES ($1,$2,$3,'SELF_REPORTED') RETURNING id",
        [req.user.id, req.body.kind, encrypt(req.body.label, 'profile.entry')]);
      await audit(c, { req, action: 'profile.entry.add', targetType: 'profile_entry', targetId: rows[0].id });
      return load(c, req.user.id);
    });
    res.status(201).json({ profile: out });
  } catch (e) { next(e); }
});

router.delete('/entries/:id', validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const r = await c.query('DELETE FROM app.profile_entries WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Entry not found');
      await audit(c, { req, action: 'profile.entry.delete', targetType: 'profile_entry', targetId: req.params.id });
      return load(c, req.user.id);
    });
    res.json({ profile: out });
  } catch (e) { next(e); }
});

module.exports = { router, load };
