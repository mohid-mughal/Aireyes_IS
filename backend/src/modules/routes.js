/**
 * B5 Air-Aware Route Planner (SRS 4.9, FR-09.01 - FR-09.11; SDD 5.5.3).
 * Alternatives from OSRM (OpenStreetMap). Each route is sampled roughly every
 * 200 m, the arrival time at each sample is estimated, and the forecast AQI of
 * that grid cell at that time is looked up. Exposure = time-weighted mean.
 * Coverage < 60 % -> exposure "Unknown" (not ranked). The user decides; the
 * app never calls a route "medically safe" (FR-09.11).
 * Origin/destination are stored encrypted.
 */
const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { asUser } = require('../db');
const { encJson } = require('../security/crypto');
const { limiter } = require('../security/rateLimit');
const { can, validate, HttpError } = require('../security/middleware');
const aqi = require('../services/aqi');

const router = express.Router();
router.use(can('routes:use'));

const PROFILE = { driving: 'driving', walking: 'foot', cycling: 'bike' };
const SPEED = { driving: null, walking: 1.3, cycling: 4.2 }; // m/s when OSRM demo lacks the profile

function haversine(a, b) {
  const R = 6371000; const r = (x) => (x * Math.PI) / 180;
  const dLat = r(b[1] - a[1]); const dLon = r(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function sample(coords, everyM = 200) {
  const out = [{ pt: coords[0], dist: 0 }];
  let acc = 0; let since = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const d = haversine(coords[i - 1], coords[i]);
    acc += d; since += d;
    if (since >= everyM) { out.push({ pt: coords[i], dist: acc }); since = 0; }
  }
  out.push({ pt: coords[coords.length - 1], dist: acc });
  return out.slice(0, 400);
}

async function scoreRoute(route, mode, departAt, fcCache) {
  const coords = route.geometry.coordinates;
  const samples = sample(coords);
  const total = route.distance || samples[samples.length - 1].dist || 1;
  const duration = SPEED[mode] && mode !== 'driving' ? total / SPEED[mode] : route.duration;
  let sum = 0; let wsum = 0; let have = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const t = new Date(departAt.getTime() + (s.dist / total) * duration * 1000);
    const cell = aqi.cellOf(s.pt[1], s.pt[0]);
    if (!fcCache.has(cell)) {
      if (fcCache.size >= 12) fcCache.set(cell, null); // cap provider calls per request
      // eslint-disable-next-line no-await-in-loop
      else fcCache.set(cell, await aqi.forecast(s.pt[1], s.pt[0]).catch(() => null));
    }
    const fc = fcCache.get(cell);
    const hit = fc && fc.find((f) => Math.floor(new Date(f.provenance.observedAt).getTime() / 3600_000) === Math.floor(t.getTime() / 3600_000));
    const dt = i === 0 ? 0 : ((s.dist - samples[i - 1].dist) / total) * duration;
    if (hit && hit.aqi !== null) { sum += hit.aqi * (dt || 1); wsum += dt || 1; have += 1; }
  }
  const coverage = Math.round((have / samples.length) * 100);
  const exposure = coverage >= 60 && wsum ? Math.round(sum / wsum) : null;
  return {
    distanceM: Math.round(total), durationS: Math.round(duration), coverage,
    exposure, exposureCategory: exposure === null ? 'Unknown' : aqi.category(exposure).name,
    geometry: coords.filter((_, i) => i % Math.max(1, Math.floor(coords.length / 300)) === 0),
  };
}

const place = z.object({ label: z.string().max(120).optional(), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });

router.post('/compare', limiter('routes', { limit: 30, windowSec: 3600, by: 'user' }), validate({ body: z.object({
  origin: place, destination: place, mode: z.enum(['driving', 'walking', 'cycling']).default('walking'),
  departAt: z.coerce.date().optional(), latestArrival: z.coerce.date().optional(),
}) }), async (req, res, next) => {
  try {
    const b = req.body;
    const departAt = b.departAt || new Date();
    const d = haversine([b.origin.lon, b.origin.lat], [b.destination.lon, b.destination.lat]);
    if (d > 150_000) throw new HttpError(422, 'VALIDATION', 'Route planning supports trips up to 150 km');
    const url = `${config.osrmUrl}/route/v1/${PROFILE[b.mode]}/${b.origin.lon},${b.origin.lat};${b.destination.lon},${b.destination.lat}?alternatives=3&overview=full&geometries=geojson`;
    let routes = [];
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'AirEyes-route-planner' } });
      if (r.ok) routes = (await r.json()).routes || [];
    } catch (_) { /* handled below */ }
    if (!routes.length) throw new HttpError(503, 'ROUTING_UNAVAILABLE', 'The routing service is not available right now. Please try again later.');
    const cache = new Map();
    const scored = [];
    for (const r of routes.slice(0, 3)) {
      // eslint-disable-next-line no-await-in-loop
      scored.push(await scoreRoute(r, b.mode, departAt, cache));
    }
    const known = scored.filter((s) => s.exposure !== null).sort((x, y) => x.exposure - y.exposure || x.durationS - y.durationS);
    const fastest = [...scored].sort((x, y) => x.durationS - y.durationS)[0];
    const options = scored.map((s, i) => {
      const arrives = new Date(departAt.getTime() + s.durationS * 1000);
      const late = b.latestArrival && arrives > b.latestArrival;
      const rank = s.exposure === null ? null : known.indexOf(s) + 1;
      const tradeoff = s === fastest ? 'Fastest option.'
        : `${Math.round((s.durationS - fastest.durationS) / 60)} min slower than the fastest route${s.exposure !== null && fastest.exposure !== null ? `, with ${s.exposure < fastest.exposure ? 'lower' : 'higher or similar'} estimated exposure (${s.exposure} vs ${fastest.exposure})` : ''}.`;
      return { id: i + 1, ...s, arrivesAt: arrives, missesLatestArrival: !!late, exposureRank: rank,
        explanation: s.exposure === null ? `Air data covers only ${s.coverage}% of this route, so its exposure is Unknown. ${tradeoff}` : `Estimated average AQI along the way ${s.exposure} ("${s.exposureCategory}"), data coverage ${s.coverage}%. ${tradeoff}` };
    });
    await asUser(req, (c) => c.query('INSERT INTO app.route_plans (user_id, origin_enc, dest_enc, travel_mode, depart_at, latest_arrival, result) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [req.user.id, encJson(b.origin, 'route.origin'), encJson(b.destination, 'route.dest'), b.mode, departAt, b.latestArrival || null,
        JSON.stringify(options.map((o) => ({ id: o.id, exposure: o.exposure, coverage: o.coverage, durationS: o.durationS, distanceM: o.distanceM })))]));
    res.json({
      options,
      note: 'Exposure values are estimates from forecast models along the route, not measurements. AirEyes does not say any route is medically safe; you choose the route.',
      sources: ['OSRM / OpenStreetMap routing', 'OpenWeather Air Pollution Forecast'],
    });
  } catch (e) { next(e); }
});

module.exports = { router, sample, haversine };
