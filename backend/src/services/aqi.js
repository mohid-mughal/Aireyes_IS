/**
 * B1 Environmental Data (SRS 4.3, 4.4; SDD 5.5.1).
 *
 * Provider adapter (OpenWeather Air Pollution API, a CAMS-model product, so
 * values are labelled MODELED / FORECAST) -> normalisation -> US EPA AQI
 * (breakpoints, linear interpolation, max sub-index) -> provenance block ->
 * cache in app.env_observations (shared by all users, reduces provider calls).
 *
 * Provenance discipline: a pollutant the provider did not report is returned
 * as {value:null, available:false}; it is never turned into 0. When the
 * provider fails, the last cached value is returned with status STALE, or the
 * reading is UNAVAILABLE with a reason.
 */
const config = require('../config');
const { asSystem } = require('../db');

const OW = 'https://api.openweathermap.org';
const SOURCES = { MODELED: 'OpenWeather Air Pollution API', FORECAST: 'OpenWeather Air Pollution Forecast' };
const SCALE = 'US-EPA-2024';

// US EPA breakpoints (PM2.5 revised Feb 2024). [Clow, Chigh, Ilow, Ihigh]
const BP = {
  pm2_5: [[0, 9.0, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]],
  pm10: [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 604, 301, 500]],
  o3: [[0, 54, 0, 50], [55, 70, 51, 100], [71, 85, 101, 150], [86, 105, 151, 200], [106, 200, 201, 300]], // ppb, 8 h
  no2: [[0, 53, 0, 50], [54, 100, 51, 100], [101, 360, 101, 150], [361, 649, 151, 200], [650, 1249, 201, 300], [1250, 2049, 301, 500]], // ppb
  so2: [[0, 35, 0, 50], [36, 75, 51, 100], [76, 185, 101, 150], [186, 304, 151, 200], [305, 604, 201, 300], [605, 1004, 301, 500]], // ppb
  co: [[0, 4.4, 0, 50], [4.5, 9.4, 51, 100], [9.5, 12.4, 101, 150], [12.5, 15.4, 151, 200], [15.5, 30.4, 201, 300], [30.5, 50.4, 301, 500]], // ppm
};
// ug/m3 -> ppb (25 C, 1 atm); CO ug/m3 -> ppm
const TO_PPB = { o3: 1.96, no2: 1.88, so2: 2.62 };
const UNITS = { pm2_5: 'µg/m³', pm10: 'µg/m³', o3: 'µg/m³', no2: 'µg/m³', so2: 'µg/m³', co: 'µg/m³', nh3: 'µg/m³' };
const LABELS = { pm2_5: 'PM2.5', pm10: 'PM10', o3: 'O₃', no2: 'NO₂', so2: 'SO₂', co: 'CO', nh3: 'NH₃' };

const CATEGORIES = [
  { max: 50, name: 'Good', color: 'green' },
  { max: 100, name: 'Moderate', color: 'yellow' },
  { max: 150, name: 'Unhealthy for Sensitive Groups', color: 'orange' },
  { max: 200, name: 'Unhealthy', color: 'red' },
  { max: 300, name: 'Very Unhealthy', color: 'purple' },
  { max: 500, name: 'Hazardous', color: 'maroon' },
];

function category(aqi) {
  if (aqi === null || aqi === undefined) return { name: 'Unavailable', color: 'gray' };
  return CATEGORIES.find((c) => aqi <= c.max) || CATEGORIES[CATEGORIES.length - 1];
}

function subIndex(pollutant, ugm3) {
  if (ugm3 === null || ugm3 === undefined || Number.isNaN(Number(ugm3))) return null;
  const table = BP[pollutant];
  if (!table) return null;
  let c = Number(ugm3);
  if (TO_PPB[pollutant]) c /= TO_PPB[pollutant];
  if (pollutant === 'co') c /= 1145;
  c = pollutant === 'co' ? Math.floor(c * 10) / 10 : pollutant.startsWith('pm') ? Math.floor(c * 10) / 10 : Math.floor(c);
  for (const [cl, ch, il, ih] of table) {
    if (c >= cl && c <= ch) return Math.round(((ih - il) / (ch - cl)) * (c - cl) + il);
  }
  const last = table[table.length - 1];
  return c > last[1] ? 500 : null;
}

/** Normalise provider components into the provenance-preserving pollutant map + AQI. */
function normalise(components) {
  const pollutants = {};
  let best = null; let main = null;
  for (const key of ['pm2_5', 'pm10', 'o3', 'no2', 'so2', 'co', 'nh3']) {
    const raw = components ? components[key] : undefined;
    const available = raw !== undefined && raw !== null && Number.isFinite(Number(raw));
    const sub = available ? subIndex(key, raw) : null;
    pollutants[key] = { label: LABELS[key], value: available ? Number(raw) : null, unit: UNITS[key], available, subIndex: sub };
    if (sub !== null && (best === null || sub > best)) { best = sub; main = key; }
  }
  return { aqi: best, mainPollutant: main, pollutants };
}

const cellOf = (lat, lon) => `${(Math.round(lat * 20) / 20).toFixed(2)},${(Math.round(lon * 20) / 20).toFixed(2)}`;

async function owFetch(path, params) {
  if (!config.openWeatherKey) throw new Error('provider not configured');
  const qs = new URLSearchParams({ ...params, appid: config.openWeatherKey });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(`${OW}${path}?${qs}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`provider HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

function provenance(row, kind) {
  const ageSec = (Date.now() - new Date(row.observed_at).getTime()) / 1000;
  const limit = kind === 'FORECAST' ? config.freshness.forecastSec : config.freshness.observedSec;
  const status = row.aqi === null && !Object.values(row.pollutants || {}).some((p) => p.available) ? 'UNAVAILABLE'
    : (kind === 'CURRENT' && ageSec > limit ? 'STALE' : 'FRESH');
  return {
    source: kind === 'FORECAST' ? SOURCES.FORECAST : SOURCES.MODELED,
    sourceType: kind === 'FORECAST' ? 'FORECAST' : 'MODELED',
    observedAt: row.observed_at,
    fetchedAt: row.fetched_at,
    status,
    scale: SCALE,
    freshnessLimitMinutes: Math.round(limit / 60),
  };
}

function shape(row, kind) {
  return {
    obsId: row.id,
    aqi: row.aqi,
    category: category(row.aqi),
    mainPollutant: row.main_pollutant,
    pollutants: row.pollutants,
    provenance: provenance(row, kind),
  };
}

async function sourceId(c, kind) {
  const { rows } = await c.query('SELECT id FROM app.data_sources WHERE name = $1', [kind === 'FORECAST' ? SOURCES.FORECAST : SOURCES.MODELED]);
  return rows[0].id;
}

async function storeMany(kind, lat, lon, entries) {
  return asSystem(async (c) => {
    const sid = await sourceId(c, kind);
    const cell = cellOf(lat, lon);
    const out = [];
    for (const e of entries) {
      const n = normalise(e.components);
      // eslint-disable-next-line no-await-in-loop
      const { rows } = await c.query(
        `INSERT INTO app.env_observations (source_id, cell, latitude, longitude, kind, observed_at, aqi, aqi_scale, main_pollutant, pollutants)
         VALUES ($1,$2,$3,$4,$5,to_timestamp($6),$7,$8,$9,$10)
         ON CONFLICT (cell, kind, observed_at) DO UPDATE SET fetched_at = now(), aqi = EXCLUDED.aqi,
           main_pollutant = EXCLUDED.main_pollutant, pollutants = EXCLUDED.pollutants
         RETURNING *`,
        [sid, cell, lat, lon, kind, e.dt, n.aqi, SCALE, n.mainPollutant, JSON.stringify(n.pollutants)],
      );
      out.push(rows[0]);
    }
    return out;
  });
}

async function cached(kind, lat, lon, maxAgeSec, fromTs, toTs) {
  return asSystem(async (c) => (await c.query(
    `SELECT * FROM app.env_observations WHERE cell = $1 AND kind = $2
       AND ($3::int IS NULL OR fetched_at > now() - make_interval(secs => $3))
       AND ($4::timestamptz IS NULL OR observed_at >= $4) AND ($5::timestamptz IS NULL OR observed_at <= $5)
     ORDER BY observed_at DESC`,
    [cellOf(lat, lon), kind, maxAgeSec, fromTs || null, toTs || null],
  )).rows);
}

/** Current AQI for a location, with provenance, cache and stale fallback. */
async function current(lat, lon) {
  const fresh = await cached('CURRENT', lat, lon, 900);
  if (fresh.length) return shape(fresh[0], 'CURRENT');
  try {
    const data = await owFetch('/data/2.5/air_pollution', { lat, lon });
    const item = data.list && data.list[0];
    if (!item) throw new Error('empty');
    const [row] = await storeMany('CURRENT', lat, lon, [item]);
    return shape(row, 'CURRENT');
  } catch (err) {
    const stale = await cached('CURRENT', lat, lon, null);
    if (stale.length) {
      const s = shape(stale[0], 'CURRENT');
      s.provenance.status = 'STALE';
      s.provenance.reason = 'The data provider is not responding; showing the last reading we have.';
      return s;
    }
    return {
      aqi: null, category: category(null), mainPollutant: null,
      pollutants: normalise({}).pollutants,
      provenance: { source: SOURCES.MODELED, sourceType: 'MODELED', observedAt: null, fetchedAt: null, status: 'UNAVAILABLE', scale: SCALE, reason: 'Location data unavailable: no reading from the provider right now. Try again later or pick a nearby location.' },
    };
  }
}

/** Hourly forecast (about 4 days). */
async function forecast(lat, lon) {
  let rows = await cached('FORECAST', lat, lon, 3600, new Date());
  if (!rows.length) {
    try {
      const data = await owFetch('/data/2.5/air_pollution/forecast', { lat, lon });
      rows = await storeMany('FORECAST', lat, lon, data.list || []);
    } catch (_) {
      rows = await cached('FORECAST', lat, lon, null, new Date());
    }
  }
  return rows.sort((a, b) => new Date(a.observed_at) - new Date(b.observed_at)).map((r) => shape(r, 'FORECAST'));
}

/** Up to 30 days of hourly history; gaps are returned explicitly. */
async function history(lat, lon, days = 7) {
  const d = Math.min(30, Math.max(1, days));
  const end = Math.floor(Date.now() / 1000 / 3600) * 3600;
  const start = end - d * 24 * 3600;
  let rows = await cached('HISTORY', lat, lon, 6 * 3600, new Date(start * 1000), new Date(end * 1000));
  if (rows.length < d * 24 * 0.8) {
    try {
      const data = await owFetch('/data/2.5/air_pollution/history', { lat, lon, start, end });
      rows = await storeMany('HISTORY', lat, lon, data.list || []);
    } catch (_) {
      rows = await cached('HISTORY', lat, lon, null, new Date(start * 1000), new Date(end * 1000));
    }
  }
  const byHour = new Map(rows.map((r) => [Math.floor(new Date(r.observed_at).getTime() / 3600_000), r]));
  const series = [];
  const gaps = [];
  for (let t = start; t < end; t += 3600) {
    const r = byHour.get(Math.floor(t / 3600));
    if (r) series.push({ time: new Date(t * 1000).toISOString(), aqi: r.aqi, pollutants: r.pollutants, status: 'OBSERVED_MODEL' });
    else { series.push({ time: new Date(t * 1000).toISOString(), aqi: null, pollutants: null, status: 'MISSING' }); gaps.push(new Date(t * 1000).toISOString()); }
  }
  return { series, gaps, source: SOURCES.MODELED, sourceType: 'MODELED', scale: SCALE };
}

function summarise(series, metric = 'aqi') {
  const vals = series.map((s) => (metric === 'aqi' ? s.aqi : s.pollutants && s.pollutants[metric] && s.pollutants[metric].value)).filter((v) => v !== null && v !== undefined);
  if (!vals.length) return { text: 'There is not enough data in this period to describe a trend.', min: null, max: null, mean: null, missingHours: series.length };
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const half = Math.floor(vals.length / 2);
  const first = vals.slice(0, half).reduce((a, b) => a + b, 0) / Math.max(1, half);
  const second = vals.slice(half).reduce((a, b) => a + b, 0) / Math.max(1, vals.length - half);
  const trend = second > first * 1.1 ? 'got worse' : second < first * 0.9 ? 'improved' : 'stayed about the same';
  const label = metric === 'aqi' ? 'AQI' : (LABELS[metric] || metric);
  const missing = series.length - vals.length;
  const cat = metric === 'aqi' ? ` (mostly "${category(Math.round(mean)).name}")` : '';
  return {
    text: `Over this period the ${label} averaged ${mean.toFixed(0)}${cat}, ranged from ${Math.min(...vals).toFixed(0)} to ${Math.max(...vals).toFixed(0)}, and ${trend} in the second half.${missing ? ` ${missing} hour(s) have no data and are shown as gaps.` : ''}`,
    min: Math.min(...vals), max: Math.max(...vals), mean: Math.round(mean), missingHours: missing,
  };
}

async function geocode(q) {
  try {
    const data = await owFetch('/geo/1.0/direct', { q, limit: 5 });
    return (data || []).map((p) => ({ name: [p.name, p.state, p.country].filter(Boolean).join(', '), lat: p.lat, lon: p.lon }));
  } catch (_) { return []; }
}

async function reverse(lat, lon) {
  try {
    const data = await owFetch('/geo/1.0/reverse', { lat, lon, limit: 1 });
    const p = data && data[0];
    return p ? [p.name, p.state, p.country].filter(Boolean).join(', ') : null;
  } catch (_) { return null; }
}

module.exports = {
  current, forecast, history, summarise, geocode, reverse, category, subIndex, normalise, cellOf, SCALE, SOURCES, LABELS,
};
