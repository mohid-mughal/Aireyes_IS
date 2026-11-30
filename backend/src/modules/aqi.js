/**
 * Live AQI dashboard, history, forecast, comparison (SRS 4.3, 4.4).
 */
const express = require('express');
const { z } = require('zod');
const { asSystem } = require('../db');
const { can, validate } = require('../security/middleware');
const aqi = require('../services/aqi');

const router = express.Router();
router.use(can('aqi:read'));
const point = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) });

async function notices() {
  return asSystem(async (c) => (await c.query(
    `SELECT n.message, n.valid_from, n.valid_to, s.name AS source FROM app.source_notices n LEFT JOIN app.data_sources s ON s.id = n.source_id
     WHERE n.valid_from <= now() AND (n.valid_to IS NULL OR n.valid_to > now()) ORDER BY n.valid_from DESC LIMIT 5`)).rows);
}

router.get('/current', validate({ query: point }), async (req, res, next) => {
  try {
    const { lat, lon } = req.validQuery;
    const [cur, n] = await Promise.all([aqi.current(lat, lon), notices()]);
    res.json({ ...cur, notices: n });
  } catch (e) { next(e); }
});

router.get('/forecast', validate({ query: point }), async (req, res, next) => {
  try { res.json({ forecast: await aqi.forecast(req.validQuery.lat, req.validQuery.lon) }); } catch (e) { next(e); }
});

const histQuery = point.extend({
  days: z.coerce.number().int().min(1).max(30).default(7),
  metric: z.enum(['aqi', 'pm2_5', 'pm10', 'o3', 'no2', 'so2', 'co', 'nh3']).default('aqi'),
});

router.get('/history', validate({ query: histQuery }), async (req, res, next) => {
  try {
    const { lat, lon, days, metric } = req.validQuery;
    const h = await aqi.history(lat, lon, days);
    res.json({ ...h, metric, summary: aqi.summarise(h.series, metric) });
  } catch (e) { next(e); }
});

// Compare two locations over the same period (FR-04.07): only same metric + timeframe allowed.
router.get('/compare', validate({ query: z.object({
  lat1: z.coerce.number().min(-90).max(90), lon1: z.coerce.number().min(-180).max(180),
  lat2: z.coerce.number().min(-90).max(90), lon2: z.coerce.number().min(-180).max(180),
  days: z.coerce.number().int().min(1).max(30).default(7),
  metric: z.enum(['aqi', 'pm2_5', 'pm10', 'o3', 'no2', 'so2', 'co']).default('aqi'),
}) }), async (req, res, next) => {
  try {
    const q = req.validQuery;
    const [a, b] = await Promise.all([aqi.history(q.lat1, q.lon1, q.days), aqi.history(q.lat2, q.lon2, q.days)]);
    res.json({ metric: q.metric, days: q.days, a: { ...a, summary: aqi.summarise(a.series, q.metric) }, b: { ...b, summary: aqi.summarise(b.series, q.metric) } });
  } catch (e) { next(e); }
});

module.exports = { router };
