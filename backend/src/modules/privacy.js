/**
 * Privacy rights (SRS 4.2 FR-2.08 - FR-2.12, 5.3.3; PDPB-style data subject rights).
 *   GET  /export            machine-readable copy of everything the patient owns (decrypted for them only)
 *   POST /erase             delete one category (symptoms, monitoring, AI chats, routes, plans, reports, locations)
 *   POST /delete-account    password re-authentication, then hard delete (cascades); audit keeps only the pseudonymous id
 * Exports are rate limited and audited; responses are no-store.
 */
const express = require('express');
const { z } = require('zod');
const { asUser, asSystem } = require('../db');
const { decrypt } = require('../security/crypto');
const { audit, securityEvent } = require('../security/audit');
const { limiter } = require('../security/rateLimit');
const { can, validate, HttpError } = require('../security/middleware');
const pw = require('../security/passwords');
const { clearSessionCookies } = require('../security/tokens');

const router = express.Router();
router.use(can('privacy:own'));

// table -> [owner column, {encrypted column: AAD label}]
const OWNED = {
  patient_profiles: ['user_id', { outdoor_pattern_enc: 'profile.outdoor', action_plan_enc: 'profile.action_plan' }],
  profile_entries: ['user_id', { label_enc: 'profile.entry' }],
  saved_locations: ['user_id', { label_enc: 'loc.label', coords_enc: 'loc.coords' }],
  consent_records: ['user_id', {}],
  monitoring_state: ['user_id', { last_coords_enc: 'pmon.coords' }],
  personal_env_records: ['user_id', { coords_enc: 'pmon.coords', location_label_enc: 'pmon.label', notes_enc: 'pmon.notes' }],
  symptom_events: ['user_id', { original_text_enc: 'symptom.text' }],
  fixed_events: ['user_id', {}],
  activities: ['user_id', {}],
  route_plans: ['user_id', { origin_enc: 'route.origin', dest_enc: 'route.dest' }],
  recommendations: ['user_id', {}],
  ai_conversations: ['user_id', {}],
  ai_messages: ['user_id', { content_enc: 'ai.msg' }],
  notification_preferences: ['user_id', {}],
  notifications: ['user_id', {}],
  doctor_patient_links: ['patient_id', {}],
  consultation_reports: ['patient_id', { content_enc: 'report.content' }],
  community_reports: ['user_id', { photo_enc: null }],
  forum_topics: ['user_id', {}],
  forum_replies: ['user_id', {}],
  data_export_requests: ['user_id', {}],
};

function clean(row, encMap) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (k in encMap) {
      if (encMap[k] === null || v === null) continue; // binary blobs are not repeated in the export
      const plain = decrypt(v, encMap[k]);
      out[k.replace(/_enc$/, '')] = (() => { try { return JSON.parse(plain); } catch { return plain; } })();
    } else out[k] = v;
  }
  return out;
}

router.get('/export', limiter('export', { limit: 5, windowSec: 3600, by: 'user' }), async (req, res, next) => {
  try {
    const data = await asUser(req, async (c) => {
      const u = (await c.query('SELECT id, email_enc, full_name_enc, phone_enc, role, status, created_at, password_changed_at, mfa_enabled, last_login_at FROM app.users WHERE id = $1', [req.user.id])).rows[0];
      const out = {
        format: 'AirEyes personal data export v1', exportedAt: new Date().toISOString(),
        account: { id: u.id, email: decrypt(u.email_enc, 'users.email'), fullName: decrypt(u.full_name_enc, 'users.full_name'), phone: u.phone_enc ? decrypt(u.phone_enc, 'users.phone') : null,
          role: u.role, status: u.status, createdAt: u.created_at, passwordChangedAt: u.password_changed_at, mfaEnabled: u.mfa_enabled, lastLoginAt: u.last_login_at },
      };
      for (const [table, [owner, enc]] of Object.entries(OWNED)) {
        // eslint-disable-next-line no-await-in-loop
        const rows = (await c.query(`SELECT * FROM app.${table} WHERE ${owner} = $1 LIMIT 20000`, [req.user.id])).rows;
        out[table] = rows.map((r) => clean(r, enc));
      }
      await c.query("INSERT INTO app.data_export_requests (user_id, kind, scope) VALUES ($1,'export','all')", [req.user.id]);
      await audit(c, { req, action: 'privacy.export' });
      return out;
    });
    res.setHeader('Content-Disposition', 'attachment; filename="aireyes-my-data.json"');
    res.json(data);
  } catch (e) { next(e); }
});

const CATEGORIES = {
  symptoms: ['symptom_events'],
  monitoring: ['personal_env_records', 'monitoring_state'],
  assistant: ['ai_messages', 'ai_conversations', 'recommendations'],
  routes: ['route_plans'],
  plans: ['candidate_windows', 'activities', 'fixed_events'],
  reports: ['consultation_reports'],
  locations: ['saved_locations'],
};

router.post('/erase', validate({ body: z.object({ category: z.enum(Object.keys(CATEGORIES)), confirm: z.literal('ERASE') }) }), async (req, res, next) => {
  try {
    const counts = await asUser(req, async (c) => {
      const out = {};
      for (const t of CATEGORIES[req.body.category]) {
        const owner = t === 'consultation_reports' ? 'patient_id' : 'user_id';
        // eslint-disable-next-line no-await-in-loop
        const r = await c.query(`DELETE FROM app.${t} WHERE ${owner} = $1`, [req.user.id]);
        out[t] = r.rowCount;
      }
      await c.query("INSERT INTO app.data_export_requests (user_id, kind, scope) VALUES ($1,'erase',$2)", [req.user.id, req.body.category]);
      await audit(c, { req, action: 'privacy.erase', details: { category: req.body.category, rows: Object.values(out).reduce((a, b) => a + b, 0) } });
      return out;
    });
    res.json({ message: 'Deleted permanently', deleted: counts });
  } catch (e) { next(e); }
});

router.post('/delete-account', limiter('delete-account', { limit: 5, windowSec: 3600, by: 'user' }),
  validate({ body: z.object({ password: z.string().min(1).max(128), confirm: z.literal('DELETE MY ACCOUNT') }) }), async (req, res, next) => {
    try {
      await asSystem(async (c) => {
        const u = (await c.query('SELECT id, password_hash FROM app.users WHERE id = $1', [req.user.id])).rows[0];
        if (!u || !(await pw.verifyPassword(req.body.password, u.password_hash))) throw new HttpError(400, 'VERIFY_FAILED', 'Password is incorrect');
        await audit(c, { req, action: 'privacy.account.delete', targetType: 'user', targetId: req.user.id });
        await c.query('DELETE FROM app.users WHERE id = $1', [req.user.id]);
      });
      await securityEvent({ severity: 'INFO', type: 'ACCOUNT_DELETED', ipHash: req.ipHash, details: { userRef: req.user.id.slice(0, 8) } });
      clearSessionCookies(res);
      res.json({ message: 'Your account and all your data have been deleted.' });
    } catch (e) { next(e); }
  });

module.exports = { router, OWNED, CATEGORIES };
