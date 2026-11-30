/**
 * B2 Personal Environmental Monitoring (SRS 4.5, FR-05.01 - FR-05.18; SDD 5.5.4).
 *
 * - Opt-in: requires LOCATION and PERSONAL_MONITORING consent (ConsentGate).
 * - Pause/resume; status always visible.
 * - One record per user per hour (UNIQUE), so retries never duplicate.
 * - Two clocks: location_recorded_at vs observed_at (env data time).
 * - Missing values stay null with status UNAVAILABLE - never zero.
 * - Coordinates and notes are AES-256-GCM encrypted; only the owner (and a
 *   doctor the owner approved with the ENVIRONMENT scope) can read them (RLS).
 */
const express = require('express');
const { z } = require('zod');
const { asUser, asSystem } = require('../db');
const { encJson, decJson, encrypt, decrypt } = require('../security/crypto');
const { audit } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');
const { requireConsent, hasConsent } = require('../services/consentGate');
const aqi = require('../services/aqi');

const router = express.Router();
router.use(can('monitoring:own'));

const hourStart = (d = new Date()) => new Date(Math.floor(d.getTime() / 3600_000) * 3600_000);
const distKm = (a, b) => {
  const R = 6371; const r = (x) => (x * Math.PI) / 180;
  const dLat = r(b.lat - a.lat); const dLon = r(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Create or refresh the record for `hour` using coords (shared with the hourly job). */
async function recordHour(c, userId, coords, locationAt, hour = hourStart()) {
  const reading = await aqi.current(coords.lat, coords.lon);
  const { rows: prev } = await c.query(
    'SELECT coords_enc FROM app.personal_env_records WHERE user_id = $1 AND hour_start < $2 AND deleted_at IS NULL ORDER BY hour_start DESC LIMIT 1', [userId, hour]);
  const prevCoords = prev[0] && prev[0].coords_enc ? decJson(prev[0].coords_enc, 'pmon.coords') : null;
  const transition = !!(prevCoords && distKm(prevCoords, coords) > 1);
  const stale = Date.now() - new Date(locationAt).getTime() > 3600_000;
  await c.query(
    `INSERT INTO app.personal_env_records (user_id, hour_start, coords_enc, location_recorded_at, location_stale, transition_flag,
        obs_id, observed_at, source_name, source_type, status, aqi, pollutants)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (user_id, hour_start) DO UPDATE SET coords_enc = EXCLUDED.coords_enc, location_recorded_at = EXCLUDED.location_recorded_at,
        location_stale = EXCLUDED.location_stale, transition_flag = app.personal_env_records.transition_flag OR EXCLUDED.transition_flag,
        obs_id = EXCLUDED.obs_id, observed_at = EXCLUDED.observed_at, source_name = EXCLUDED.source_name, source_type = EXCLUDED.source_type,
        status = EXCLUDED.status, aqi = EXCLUDED.aqi, pollutants = EXCLUDED.pollutants
     WHERE app.personal_env_records.manual = false AND app.personal_env_records.deleted_at IS NULL`,
    [userId, hour, encJson(coords, 'pmon.coords'), locationAt, stale, transition, reading.obsId || null,
      reading.provenance.observedAt, reading.provenance.source, reading.provenance.sourceType, reading.provenance.status,
      reading.aqi, JSON.stringify(reading.pollutants)],
  );
  return reading;
}

async function status(c, userId) {
  const { rows } = await c.query('SELECT active, paused, last_location_at FROM app.monitoring_state WHERE user_id = $1', [userId]);
  const s = rows[0] || { active: false, paused: false, last_location_at: null };
  const consents = { location: await hasConsent(c, userId, 'LOCATION'), monitoring: await hasConsent(c, userId, 'PERSONAL_MONITORING') };
  const state = !consents.location || !consents.monitoring ? 'CONSENT_NEEDED' : !s.active ? 'OFF' : s.paused ? 'PAUSED' : 'ACTIVE';
  return { state, active: s.active, paused: s.paused, lastLocationAt: s.last_location_at, consents };
}

router.get('/', async (req, res, next) => {
  try { res.json(await asUser(req, (c) => status(c, req.user.id))); } catch (e) { next(e); }
});

router.put('/', validate({ body: z.object({ active: z.boolean().optional(), paused: z.boolean().optional() }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      if (req.body.active) {
        await requireConsent(c, req.user.id, 'LOCATION');
        await requireConsent(c, req.user.id, 'PERSONAL_MONITORING');
      }
      await c.query(
        `INSERT INTO app.monitoring_state (user_id, active, paused) VALUES ($1, COALESCE($2,false), COALESCE($3,false))
         ON CONFLICT (user_id) DO UPDATE SET active = COALESCE($2, app.monitoring_state.active), paused = COALESCE($3, app.monitoring_state.paused), updated_at = now()`,
        [req.user.id, req.body.active ?? null, req.body.paused ?? null]);
      await audit(c, { req, action: 'monitoring.update', details: req.body });
      return status(c, req.user.id);
    });
    res.json(out);
  } catch (e) { next(e); }
});

// Called by the app while open (and when the user allows location) to log the current hour
router.post('/ping', validate({ body: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const s = await status(c, req.user.id);
      if (s.state !== 'ACTIVE') return { recorded: false, state: s.state };
      const coords = { lat: req.body.lat, lon: req.body.lon };
      await c.query('UPDATE app.monitoring_state SET last_coords_enc = $2, last_location_at = now() WHERE user_id = $1', [req.user.id, encJson(coords, 'pmon.coords')]);
      const reading = await recordHour(c, req.user.id, coords, new Date());
      return { recorded: true, state: s.state, aqi: reading.aqi, status: reading.provenance.status };
    });
    res.json(out);
  } catch (e) { next(e); }
});

const POLL = ['pm2_5', 'pm10', 'o3', 'no2', 'so2', 'co', 'nh3'];

function present(r) {
  return {
    id: r.id, hourStart: r.hour_start, coords: r.coords_enc ? decJson(r.coords_enc, 'pmon.coords') : null,
    locationRecordedAt: r.location_recorded_at, locationStale: r.location_stale, transition: r.transition_flag,
    observedAt: r.observed_at, source: r.source_name, sourceType: r.source_type, status: r.status, aqi: r.aqi,
    category: aqi.category(r.aqi).name, pollutants: r.pollutants, notes: r.notes_enc ? decrypt(r.notes_enc, 'pmon.notes') : null,
    indoor: r.indoor, editedAt: r.edited_at, manual: r.manual,
  };
}

const range = z.object({
  from: z.coerce.date().optional(), to: z.coerce.date().optional(), pollutant: z.enum(POLL).optional(),
});

async function listRecords(c, userId, q) {
  const from = q.from || new Date(Date.now() - 7 * 86400_000);
  const to = q.to || new Date();
  const { rows } = await c.query(
    `SELECT * FROM app.personal_env_records WHERE user_id = $1 AND deleted_at IS NULL AND hour_start BETWEEN $2 AND $3 ORDER BY hour_start DESC LIMIT 1000`,
    [userId, from, to]);
  let recs = rows.map(present);
  if (q.pollutant) recs = recs.map((r) => ({ ...r, focus: r.pollutants && r.pollutants[q.pollutant] ? r.pollutants[q.pollutant] : { value: null, available: false } }));
  return { records: recs, from, to };
}

router.get('/records', validate({ query: range }), async (req, res, next) => {
  try { res.json(await asUser(req, (c) => listRecords(c, req.user.id, req.validQuery))); } catch (e) { next(e); }
});

// manual entry for an hour (FR-05.14/15), labelled USER_ENTERED
router.post('/records', validate({ body: z.object({ hourStart: z.coerce.date(), notes: z.string().trim().max(500).optional(), indoor: z.boolean().optional(), label: z.string().max(60).optional() }) }), async (req, res, next) => {
  try {
    const id = await asUser(req, async (c) => {
      const { rows } = await c.query(
        `INSERT INTO app.personal_env_records (user_id, hour_start, status, source_name, source_type, notes_enc, indoor, manual, location_label_enc)
         VALUES ($1,$2,'UNAVAILABLE','Patient manual entry','USER_ENTERED',$3,$4,true,$5)
         ON CONFLICT (user_id, hour_start) DO UPDATE SET notes_enc = EXCLUDED.notes_enc, indoor = EXCLUDED.indoor, edited_at = now()
         RETURNING id`,
        [req.user.id, hourStart(req.body.hourStart), req.body.notes ? encrypt(req.body.notes, 'pmon.notes') : null, req.body.indoor ?? null,
          req.body.label ? encrypt(req.body.label, 'pmon.label') : null]);
      await audit(c, { req, action: 'monitoring.record.manual', targetType: 'env_record', targetId: rows[0].id });
      return rows[0].id;
    });
    res.status(201).json({ id });
  } catch (e) { next(e); }
});

router.patch('/records/:id', validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ notes: z.string().trim().max(500).nullable().optional(), indoor: z.boolean().nullable().optional() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query(
        `UPDATE app.personal_env_records SET notes_enc = CASE WHEN $3 THEN $4 ELSE notes_enc END, indoor = CASE WHEN $5 THEN $6 ELSE indoor END, edited_at = now()
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [req.params.id, req.user.id, 'notes' in req.body, req.body.notes ? encrypt(req.body.notes, 'pmon.notes') : null, 'indoor' in req.body, req.body.indoor ?? null]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Record not found');
      await audit(c, { req, action: 'monitoring.record.edit', targetType: 'env_record', targetId: req.params.id });
    });
    res.json({ message: 'Saved (marked as edited)' });
  } catch (e) { next(e); }
});

// delete selected (ids) or all private history (FR-05.17): soft delete now, hard delete by retention job after 30 days
router.post('/records/delete', validate({ body: z.object({ ids: z.array(z.string().uuid()).max(1000).optional(), all: z.boolean().optional() }) }), async (req, res, next) => {
  try {
    const n = await asUser(req, async (c) => {
      let r;
      if (req.body.all) r = await c.query('UPDATE app.personal_env_records SET deleted_at = now(), coords_enc = NULL, notes_enc = NULL WHERE user_id = $1 AND deleted_at IS NULL', [req.user.id]);
      else r = await c.query('UPDATE app.personal_env_records SET deleted_at = now(), coords_enc = NULL, notes_enc = NULL WHERE user_id = $1 AND id = ANY($2) AND deleted_at IS NULL', [req.user.id, req.body.ids || []]);
      await audit(c, { req, action: 'monitoring.record.delete', details: { count: r.rowCount, all: !!req.body.all } });
      return r.rowCount;
    });
    res.json({ deleted: n });
  } catch (e) { next(e); }
});

// export (FR-05.16) as CSV; formula-injection safe
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

router.get('/export.csv', validate({ query: range }), async (req, res, next) => {
  try {
    const { records } = await asUser(req, async (c) => {
      await audit(c, { req, action: 'monitoring.export' });
      return listRecords(c, req.user.id, { ...req.validQuery, from: req.validQuery.from || new Date(Date.now() - 365 * 86400_000) });
    });
    const head = ['hour_start', 'aqi', 'status', 'source', 'source_type', 'observed_at', 'location_recorded_at', 'location_stale', 'transition', ...POLL, 'indoor', 'notes', 'edited_at'];
    const lines = [head.join(',')];
    for (const r of records) {
      lines.push([r.hourStart && new Date(r.hourStart).toISOString(), r.aqi, r.status, r.source, r.sourceType, r.observedAt && new Date(r.observedAt).toISOString(),
        r.locationRecordedAt && new Date(r.locationRecordedAt).toISOString(), r.locationStale, r.transition,
        ...POLL.map((p) => (r.pollutants && r.pollutants[p] && r.pollutants[p].available ? r.pollutants[p].value : '')), r.indoor, r.notes, r.editedAt && new Date(r.editedAt).toISOString()].map(csvCell).join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="aireyes-personal-history.csv"');
    res.send(lines.join('\n'));
  } catch (e) { next(e); }
});

/** Hourly job: one record per consenting, active, non-paused user from the last permitted location. */
async function hourlyJob() {
  const users = await asSystem(async (c) => (await c.query(
    `SELECT m.user_id, m.last_coords_enc, m.last_location_at FROM app.monitoring_state m
     WHERE m.active AND NOT m.paused AND m.last_coords_enc IS NOT NULL
       AND app.has_consent(m.user_id, 'PERSONAL_MONITORING') AND app.has_consent(m.user_id, 'LOCATION')`)).rows);
  let done = 0;
  for (const u of users) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await asSystem((c) => recordHour(c, u.user_id, decJson(u.last_coords_enc, 'pmon.coords'), u.last_location_at));
      done += 1;
    } catch (err) { console.error('[monitoring-job]', err.message); }
  }
  return { users: users.length, recorded: done };
}

module.exports = { router, hourlyJob, recordHour, present, csvCell };
