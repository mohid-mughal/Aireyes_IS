/**
 * B5 Personalized Activity Planner (SRS 4.8, FR-08.01 - FR-08.17; SDD 5.5.2).
 * Deterministic window finder: slides the activity over the allowed range in
 * 15-minute steps, skips fixed events and venue closing times, scores each
 * window score = meanAQI * s + 0.5 * peakAQI (s > 1 if the patient reported
 * sensitivities), keeps the best five and explains each from stored numbers.
 * Nothing is scheduled without the user's confirmation (FR-08.14).
 */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { audit } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');
const aqi = require('../services/aqi');
const { notify } = require('../services/notify');

const router = express.Router();
router.use(can('planner:own'));
const STEP = 15 * 60_000;

function findWindows({ durationMin, earliest, latest, fixed = [], forecast, sensitivity = 1, venueOpen, venueClose, tz = 'Asia/Karachi' }) {
  const dur = durationMin * 60_000;
  const hourly = new Map(forecast.filter((f) => f.aqi !== null).map((f) => [Math.floor(new Date(f.provenance.observedAt).getTime() / 3600_000), f.aqi]));
  if (!hourly.size) return { status: 'CANNOT_PLAN', reason: 'No air-quality forecast is available for this place, so AirEyes cannot compare times. You can still choose a time yourself.' };
  const lastCovered = Math.max(...hourly.keys()) * 3600_000 + 3600_000;
  const end = Math.min(latest.getTime(), lastCovered);
  if (end - earliest.getTime() < dur) {
    return { status: 'CANNOT_PLAN', reason: latest.getTime() > lastCovered ? 'The forecast does not reach far enough to cover this time range (forecasts cover about 4 days).' : 'The time range is shorter than the activity.' };
  }
  const minutesOf = (d) => {
    const [h, m] = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d).split(':').map(Number);
    return h * 60 + m;
  };
  const toMin = (t) => (t ? Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5)) : null);
  const open = toMin(venueOpen); const close = toMin(venueClose);
  const windows = [];
  const rejected = { fixed: 0, venue: 0, noData: 0 };
  for (let s = Math.ceil(earliest.getTime() / STEP) * STEP; s + dur <= end; s += STEP) {
    const e = s + dur;
    if (fixed.some((f) => s < new Date(f.end_at).getTime() && e > new Date(f.start_at).getTime())) { rejected.fixed += 1; continue; }
    if (open !== null && close !== null) {
      const sm = minutesOf(new Date(s)); const em = minutesOf(new Date(e));
      if (sm < open || em > close || em < sm) { rejected.venue += 1; continue; }
    }
    let weighted = 0; let covered = 0; let peak = 0; let missing = false;
    for (let t = s; t < e; t = Math.min(e, (Math.floor(t / 3600_000) + 1) * 3600_000)) {
      const v = hourly.get(Math.floor(t / 3600_000));
      const seg = Math.min(e, (Math.floor(t / 3600_000) + 1) * 3600_000) - t;
      if (v === undefined) { missing = true; break; }
      weighted += v * seg; covered += seg; peak = Math.max(peak, v);
    }
    if (missing) { rejected.noData += 1; continue; }
    const mean = weighted / covered;
    windows.push({ start: new Date(s), end: new Date(e), meanAqi: Math.round(mean), peakAqi: peak, score: +(mean * sensitivity + 0.5 * peak).toFixed(1) });
  }
  if (!windows.length) {
    const why = [];
    if (rejected.fixed) why.push('your fixed events');
    if (rejected.venue) why.push('the venue opening hours');
    if (rejected.noData) why.push('missing forecast hours');
    return { status: 'NO_FEASIBLE_WINDOW', reason: `No time fits all your constraints (${why.join(', ') || 'time range'}). Try a wider range or shorter activity.` };
  }
  windows.sort((a, b) => a.score - b.score || a.start - b.start);
  const best = [];
  for (const w of windows) { // keep distinct options (non-overlapping)
    if (best.every((b) => w.end <= b.start || w.start >= b.end)) best.push(w);
    if (best.length === 5) break;
  }
  const worst = windows.reduce((a, b) => (b.score > a.score ? b : a));
  const fmt = (d) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz }).format(d);
  return {
    status: 'OK',
    windows: best.map((w, i) => ({
      ...w, rank: i + 1, category: aqi.category(w.meanAqi).name,
      explanation: `${i === 0 ? 'Best option' : `Option ${i + 1}`}: forecast AQI averages ${w.meanAqi} ("${aqi.category(w.meanAqi).name}") and peaks at ${w.peakAqi}. `
        + `${w.meanAqi < worst.meanAqi ? `That is lower than the worst time in your range (${fmt(worst.start)}, average ${worst.meanAqi}). ` : ''}`
        + 'Forecasts are model estimates and can change.',
    })),
  };
}

const activitySchema = z.object({
  title: z.string().trim().min(2).max(120),
  destination: z.string().trim().max(120).optional(),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  durationMin: z.number().int().min(5).max(720),
  earliestStart: z.coerce.date(),
  latestEnd: z.coerce.date(),
  venueOpen: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  venueClose: z.string().regex(/^\d{2}:\d{2}$/).optional(),
}).refine((v) => v.latestEnd > v.earliestStart, { message: 'Latest completion must be after earliest start', path: ['latestEnd'] });

router.get('/', validate({ query: z.object({ date: z.coerce.date().optional() }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const day = req.validQuery.date || new Date();
      const from = new Date(day); from.setUTCHours(0, 0, 0, 0);
      const to = new Date(from.getTime() + 7 * 86400_000);
      const acts = (await c.query("SELECT * FROM app.activities WHERE user_id = $1 AND (latest_end >= $2 OR status IN ('DRAFT','PLANNED')) ORDER BY COALESCE(chosen_start, earliest_start) LIMIT 100", [req.user.id, from])).rows;
      const fixed = (await c.query('SELECT * FROM app.fixed_events WHERE user_id = $1 AND end_at >= $2 AND start_at <= $3 ORDER BY start_at', [req.user.id, from, to])).rows;
      return { activities: acts, fixedEvents: fixed };
    });
    res.json(out);
  } catch (e) { next(e); }
});

router.post('/fixed-events', validate({ body: z.object({ title: z.string().trim().min(1).max(120), startAt: z.coerce.date(), endAt: z.coerce.date() }) }), async (req, res, next) => {
  try {
    if (req.body.endAt <= req.body.startAt) throw new HttpError(422, 'VALIDATION', 'End must be after start');
    const id = await asUser(req, async (c) => (await c.query('INSERT INTO app.fixed_events (user_id, title, start_at, end_at) VALUES ($1,$2,$3,$4) RETURNING id', [req.user.id, req.body.title, req.body.startAt, req.body.endAt])).rows[0].id);
    res.status(201).json({ id });
  } catch (e) { next(e); }
});

router.delete('/fixed-events/:id', validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res, next) => {
  try { await asUser(req, (c) => c.query('DELETE FROM app.fixed_events WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])); res.json({ message: 'Removed' }); } catch (e) { next(e); }
});

router.post('/activities', validate({ body: activitySchema }), async (req, res, next) => {
  try {
    const b = req.body;
    const id = await asUser(req, async (c) => (await c.query(
      `INSERT INTO app.activities (user_id, title, destination, dest_lat, dest_lon, duration_min, earliest_start, latest_end, venue_open, venue_close)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [req.user.id, b.title, b.destination || null, b.lat, b.lon, b.durationMin, b.earliestStart, b.latestEnd, b.venueOpen || null, b.venueClose || null])).rows[0].id);
    res.status(201).json({ id });
  } catch (e) { next(e); }
});

router.put('/activities/:id', validate({ params: z.object({ id: z.string().uuid() }), body: activitySchema }), async (req, res, next) => {
  try {
    const b = req.body;
    await asUser(req, async (c) => {
      const r = await c.query(
        `UPDATE app.activities SET title=$3, destination=$4, dest_lat=$5, dest_lon=$6, duration_min=$7, earliest_start=$8, latest_end=$9, venue_open=$10, venue_close=$11,
           status = CASE WHEN status = 'PLANNED' THEN 'DRAFT'::app.activity_status ELSE status END, chosen_start = NULL
         WHERE id = $1 AND user_id = $2`,
        [req.params.id, req.user.id, b.title, b.destination || null, b.lat, b.lon, b.durationMin, b.earliestStart, b.latestEnd, b.venueOpen || null, b.venueClose || null]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Activity not found');
    });
    res.json({ message: 'Updated' });
  } catch (e) { next(e); }
});

router.post('/activities/:id/windows', validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const { rows } = await c.query('SELECT * FROM app.activities WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
      const a = rows[0];
      if (!a) throw new HttpError(404, 'NOT_FOUND', 'Activity not found');
      const fixed = (await c.query('SELECT start_at, end_at FROM app.fixed_events WHERE user_id = $1 AND end_at >= $2 AND start_at <= $3', [req.user.id, a.earliest_start, a.latest_end])).rows;
      const { rows: sens } = await c.query("SELECT count(*)::int AS n FROM app.profile_entries WHERE user_id = $1 AND kind IN ('SENSITIVITY','TRIGGER')", [req.user.id]);
      const { rows: prof } = await c.query('SELECT timezone FROM app.patient_profiles WHERE user_id = $1', [req.user.id]);
      const forecast = await aqi.forecast(Number(a.dest_lat), Number(a.dest_lon));
      const result = findWindows({ durationMin: a.duration_min, earliest: new Date(Math.max(Date.now(), new Date(a.earliest_start).getTime())), latest: new Date(a.latest_end), fixed, forecast,
        sensitivity: sens[0].n ? 1.25 : 1, venueOpen: a.venue_open, venueClose: a.venue_close, tz: (prof[0] && prof[0].timezone) || 'Asia/Karachi' });
      await c.query('DELETE FROM app.candidate_windows WHERE activity_id = $1', [a.id]);
      if (result.status === 'OK') {
        for (const w of result.windows) {
          // eslint-disable-next-line no-await-in-loop
          await c.query('INSERT INTO app.candidate_windows (activity_id, user_id, start_at, end_at, mean_aqi, peak_aqi, score, rank, explanation) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [a.id, req.user.id, w.start, w.end, w.meanAqi, w.peakAqi, w.score, w.rank, w.explanation]);
        }
        await c.query("INSERT INTO app.recommendations (user_id, source, ref_id, text, reasoning) VALUES ($1,'planner',$2,$3,$4)", [req.user.id, a.id, `Suggested ${result.windows.length} time windows`, result.windows[0].explanation]);
      }
      return { activity: a, ...result, source: 'OpenWeather Air Pollution Forecast (model estimate)' };
    });
    res.json(out);
  } catch (e) { next(e); }
});

router.post('/activities/:id/confirm', validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ start: z.coerce.date() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const { rows } = await c.query('SELECT mean_aqi FROM app.candidate_windows WHERE activity_id = $1 AND user_id = $2 AND start_at = $3', [req.params.id, req.user.id, req.body.start]);
      const r = await c.query("UPDATE app.activities SET status = 'PLANNED', chosen_start = $3, chosen_aqi = $4 WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id, req.body.start, rows[0] ? rows[0].mean_aqi : null]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Activity not found');
      await c.query("UPDATE app.recommendations SET status = 'ACCEPTED' WHERE user_id = $1 AND ref_id = $2 AND source = 'planner'", [req.user.id, req.params.id]);
      await audit(c, { req, action: 'planner.confirm', targetType: 'activity', targetId: req.params.id });
    });
    res.json({ message: 'Planned. We will tell you if the forecast changes a lot.' });
  } catch (e) { next(e); }
});

router.post('/activities/:id/status', validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ status: z.enum(['DONE', 'CANCELLED', 'DRAFT']) }) }), async (req, res, next) => {
  try {
    await asUser(req, (c) => c.query('UPDATE app.activities SET status = $3 WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id, req.body.status]));
    res.json({ message: 'Updated' });
  } catch (e) { next(e); }
});

/** Job (FR-08.15): notify when the forecast for a planned activity worsens materially. */
async function forecastChangeJob() {
  const { asSystem } = require('../db'); // eslint-disable-line global-require
  const acts = await asSystem(async (c) => (await c.query(
    "SELECT id, user_id, title, dest_lat, dest_lon, chosen_start, duration_min, chosen_aqi FROM app.activities WHERE status = 'PLANNED' AND chosen_start BETWEEN now() AND now() + interval '48 hours'")).rows);
  let notified = 0;
  for (const a of acts) {
    // eslint-disable-next-line no-await-in-loop
    const fc = await aqi.forecast(Number(a.dest_lat), Number(a.dest_lon));
    const start = new Date(a.chosen_start).getTime();
    const vals = fc.filter((f) => { const t = new Date(f.provenance.observedAt).getTime(); return t >= start - 3600_000 && t < start + a.duration_min * 60_000; }).map((f) => f.aqi).filter((v) => v !== null);
    if (!vals.length || a.chosen_aqi === null) continue;
    const now = Math.round(vals.reduce((x, y) => x + y, 0) / vals.length);
    if (now - a.chosen_aqi >= 30 || aqi.category(now).name !== aqi.category(a.chosen_aqi).name) {
      // eslint-disable-next-line no-await-in-loop
      await notify({ userId: a.user_id, type: 'PLAN', title: 'Air forecast changed for a planned activity', body: `The forecast for "${a.title}" moved from about ${a.chosen_aqi} to ${now}. You may want to review the plan.`, dedupeKey: `plan:${a.id}:${now}`, email: true });
      notified += 1;
    }
  }
  return { checked: acts.length, notified };
}

module.exports = { router, findWindows, forecastChangeJob };
