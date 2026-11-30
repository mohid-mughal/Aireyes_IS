/**
 * Air & Symptom Story (SRS 4.6, FR-06.08 - FR-06.16; SDD process 4.5).
 * Joins the patient's hourly exposure records and symptom events on one
 * timeline. Missing hours are explicit gaps. Overlap is shown as temporal
 * context only, never as a cause. Map points honour the location-precision
 * consent (exact / approximate ~1 km / none).
 */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { can, validate } = require('../security/middleware');
const monitoring = require('./monitoring');
const journal = require('./journal');

const router = express.Router();
router.use(can('story:own'));

const DISCLAIMER = 'This timeline shows what happened at the same time. It does not show that air quality caused a symptom, and it is not a diagnosis.';

function blur(coords, precision) {
  if (!coords || precision === 'none') return null;
  if (precision === 'exact') return coords;
  return { lat: Math.round(coords.lat * 100) / 100, lon: Math.round(coords.lon * 100) / 100 };
}

/** Shared by the patient view, consultation reports and the doctor summary. */
async function buildStory(c, userId, from, to, { precision = 'approximate', includeEnv = true, includeSymptoms = true } = {}) {
  const env = includeEnv ? ((await c.query(
    'SELECT * FROM app.personal_env_records WHERE user_id = $1 AND deleted_at IS NULL AND hour_start BETWEEN $2 AND $3 ORDER BY hour_start',
    [userId, from, to])).rows.map(monitoring.present)) : [];
  const sym = includeSymptoms ? (await c.query(
    'SELECT * FROM app.symptom_events WHERE user_id = $1 AND deleted_at IS NULL AND occurred_at BETWEEN $2 AND $3 ORDER BY occurred_at',
    [userId, from, to])).rows.map(journal.present) : [];
  const byHour = new Map(env.map((r) => [new Date(r.hourStart).getTime(), r]));
  const hours = [];
  const gaps = [];
  for (let t = Math.floor(from.getTime() / 3600_000) * 3600_000; t <= to.getTime(); t += 3600_000) {
    const r = byHour.get(t);
    const symptoms = sym.filter((s) => Math.floor(new Date(s.occurredAt).getTime() / 3600_000) * 3600_000 === t);
    if (!r) gaps.push(new Date(t).toISOString());
    if (r || symptoms.length) {
      hours.push({
        hour: new Date(t).toISOString(),
        environment: r ? { aqi: r.aqi, category: r.category, status: r.status, source: r.source, sourceType: r.sourceType, observedAt: r.observedAt, pollutants: r.pollutants, locationStale: r.locationStale, transition: r.transition, notes: r.notes, indoor: r.indoor, point: blur(r.coords, precision) } : null,
        symptoms,
        overlap: !!(r && r.aqi !== null && symptoms.length),
      });
    }
  }
  const withAqi = env.filter((r) => r.aqi !== null);
  return {
    from, to, hours, gaps, gapCount: gaps.length,
    stats: {
      symptomCount: sym.length,
      severeCount: sym.filter((s) => s.intensity === 'SEVERE').length,
      hoursWithData: withAqi.length,
      meanAqi: withAqi.length ? Math.round(withAqi.reduce((a, b) => a + b.aqi, 0) / withAqi.length) : null,
      symptomsDuringUnhealthyAir: hours.filter((h) => h.environment && h.environment.aqi > 100 && h.symptoms.length).length,
    },
    disclaimer: DISCLAIMER,
  };
}

router.get('/', validate({ query: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional(), precision: z.enum(['exact', 'approximate', 'none']).default('approximate') }) }), async (req, res, next) => {
  try {
    const q = req.validQuery;
    const to = q.to || new Date();
    const from = q.from || new Date(to.getTime() - 3 * 86400_000);
    if (to - from > 31 * 86400_000) return res.status(422).json({ error: { code: 'VALIDATION', message: 'Choose a period of 31 days or less' } });
    res.json(await asUser(req, (c) => buildStory(c, req.user.id, from, to, { precision: q.precision })));
  } catch (e) { return next(e); }
});

module.exports = { router, buildStory, blur, DISCLAIMER };
