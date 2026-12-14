/**
 * Layered answer (FR5): verdict first, then the series for the chart and the
 * table, then details (sources, update time, gaps). Built directly from the
 * same AirEyes AQI endpoints as Home (/aqi/current, /aqi/forecast,
 * /aqi/history), so a preset or a chip edit gets its verdict in about a
 * second, without waiting for the language model.
 *
 * Values for a single pollutant use that pollutant's AQI sub-index, so the
 * category words stay the same for every pollutant. Concentrations are shown
 * in the table. A missing value stays missing (never zero).
 */
import { catOf } from '../lib/format';
import { windowRange } from './reading';

const valueOf = (pt, pollutant) => {
  if (!pt) return null;
  if (pollutant === 'aqi') return pt.aqi ?? null;
  const p = pt.pollutants && pt.pollutants[pollutant];
  return p && p.available !== false && p.subIndex !== undefined ? p.subIndex : null;
};
const concOf = (pt, pollutant) => {
  const key = pollutant === 'aqi' ? (pt && pt.mainPollutant) || 'pm2_5' : pollutant;
  const p = pt && pt.pollutants && pt.pollutants[key];
  return p && p.available !== false && p.value !== null ? { value: Math.round(p.value * 10) / 10, unit: p.unit, label: p.label } : null;
};

/** Which endpoints a window needs. */
export function needs(w) {
  if (w.kind === 'now') return ['current', 'history1'];
  if (w.kind === 'week') return ['history7'];
  return ['forecast'];
}

/**
 * @param reading the interpretation
 * @param data { current, forecast: [...], history1: {series}, history7: {series} }
 */
export function buildAnswer(reading, data, now = new Date()) {
  const { pollutant, window: w } = reading;
  const [from, to] = windowRange(w, now);
  const sources = [];
  let updatedAt = null;
  let rows = [];
  let points = [];
  let verdict = null;
  let basis = '';

  if (w.kind === 'now') {
    const c = data.current;
    const v = valueOf(c, pollutant);
    verdict = { value: v, category: catOf(v), conc: concOf(c, pollutant) };
    basis = 'Latest hourly reading';
    if (c && c.provenance) { sources.push({ name: c.provenance.source, type: c.provenance.sourceType, status: c.provenance.status }); updatedAt = c.provenance.observedAt; }
    const hs = (data.history1 && data.history1.series) || [];
    points = hs.slice(-24).map((s) => ({ time: s.time, value: valueOf(s, pollutant) }));
    if (c && c.provenance && c.provenance.observedAt) points.push({ time: c.provenance.observedAt, value: v });
    rows = hs.slice(-5).map((s) => ({ time: s.time, value: valueOf(s, pollutant), conc: concOf(s, pollutant), kind: s.status === 'MISSING' ? 'Missing' : 'Modelled' }));
    if (c) rows.push({ time: c.provenance.observedAt, value: v, conc: concOf(c, pollutant), kind: 'Now', highlight: true });
    if (data.history1) sources.push({ name: data.history1.source, type: 'MODELED', status: 'HISTORY' });
  } else if (w.kind === 'week') {
    const hs = (data.history7 && data.history7.series) || [];
    const days = new Map();
    hs.forEach((s) => {
      const d = new Date(s.time); const k = d.toDateString();
      const e = days.get(k) || { time: new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString(), vals: [], missing: 0 };
      const v = valueOf(s, pollutant);
      if (v === null) e.missing += 1; else e.vals.push(v);
      days.set(k, e);
    });
    rows = [...days.values()].map((e) => {
      const avg = e.vals.length ? Math.round(e.vals.reduce((a, b) => a + b, 0) / e.vals.length) : null;
      return { time: e.time, value: avg, max: e.vals.length ? Math.max(...e.vals) : null, missing: e.missing, kind: 'Daily average', day: true };
    }).filter((r) => r.value !== null || r.missing).slice(-7);
    points = rows.map((r) => ({ time: r.time, value: r.value }));
    const worst = rows.reduce((m, r) => (r.value !== null && (!m || r.value > m.value) ? r : m), null);
    const bad = rows.filter((r) => r.value !== null && r.value > 100);
    verdict = { value: worst ? worst.value : null, category: catOf(worst ? worst.value : null), worstAt: worst && worst.time, badDays: bad.length, totalDays: rows.length };
    basis = 'Worst daily average in the last 7 days';
    if (data.history7) { sources.push({ name: data.history7.source, type: 'MODELED', status: 'HISTORY' }); updatedAt = hs.length ? hs[hs.length - 1].time : null; }
    rows = rows.map((r) => ({ ...r, highlight: worst && r.time === worst.time }));
  } else if (w.kind === 'at') {
    // Improvement after evaluation (finding E2): a one-hour question used to give a chart with a single dot.
    // Show three hours either side for context; the verdict is still the hour that was asked about.
    const ctxFrom = new Date(from.getTime() - 3 * 3600_000); const ctxTo = new Date(to.getTime() + 3 * 3600_000);
    const fc = (data.forecast || []).filter((f) => { const t = new Date(f.provenance.observedAt); return t >= ctxFrom && t < ctxTo; });
    rows = fc.map((f) => ({ time: f.provenance.observedAt, value: valueOf(f, pollutant), conc: concOf(f, pollutant), kind: 'Forecast', asked: new Date(f.provenance.observedAt) >= from && new Date(f.provenance.observedAt) < to }));
    points = rows.map((r) => ({ time: r.time, value: r.value }));
    const hit = rows.find((r) => r.asked) || null;
    const known = rows.filter((r) => r.value !== null);
    const best = known.reduce((m, r) => (!m || r.value < m.value ? r : m), null);
    verdict = { value: hit ? hit.value : null, category: catOf(hit ? hit.value : null), worstAt: hit && hit.time, best, conc: hit && hit.conc };
    basis = 'Forecast for the hour you asked about; the chart also shows 3 hours either side';
    rows = rows.map((r) => ({ ...r, highlight: r.asked }));
    if (data.forecast && data.forecast[0]) { sources.push({ name: data.forecast[0].provenance.source, type: 'FORECAST', status: data.forecast[0].provenance.status }); updatedAt = data.forecast[0].provenance.fetchedAt || data.forecast[0].provenance.observedAt; }
  } else {
    const fc = (data.forecast || []).filter((f) => {
      const t = new Date(f.provenance.observedAt);
      return t >= from && t < to;
    });
    rows = fc.map((f) => ({ time: f.provenance.observedAt, value: valueOf(f, pollutant), conc: concOf(f, pollutant), kind: 'Forecast' }));
    points = rows.map((r) => ({ time: r.time, value: r.value }));
    const known = rows.filter((r) => r.value !== null);
    const worst = known.reduce((m, r) => (!m || r.value > m.value ? r : m), null);
    const best = known.reduce((m, r) => (!m || r.value < m.value ? r : m), null);
    const mean = known.length ? Math.round(known.reduce((a, r) => a + r.value, 0) / known.length) : null;
    verdict = { value: worst ? worst.value : null, category: catOf(worst ? worst.value : null), worstAt: worst && worst.time, best, mean, conc: worst && worst.conc };
    basis = known.length > 1 ? 'Highest hourly forecast in this time' : 'Forecast for this hour';
    rows = rows.map((r) => ({ ...r, highlight: worst && r.time === worst.time }));
    if (data.forecast && data.forecast[0]) { sources.push({ name: data.forecast[0].provenance.source, type: 'FORECAST', status: data.forecast[0].provenance.status }); updatedAt = data.forecast[0].provenance.fetchedAt || data.forecast[0].provenance.observedAt; }
  }

  const missing = rows.filter((r) => r.value === null).length;
  let gap = null;
  if (verdict.value === null) {
    gap = w.kind === 'tomorrow' || w.kind === 'at' || w.kind === 'today' || w.kind === 'next6'
      ? 'There is no forecast for this time yet. Forecasts cover about the next four days.'
      : 'There is no reading for this place and time right now.';
  }
  return { verdict, basis, points, rows, sources, updatedAt, missing, gap, from, to };
}

/** Facts sent with the question so the model explains exactly this reading (the guardrails check every number against them). */
export function factsFor(reading, ans) {
  return {
    place: reading.place ? reading.place.label : null,
    pollutant: reading.pollutant,
    window: reading.window,
    verdict: ans ? { value: ans.verdict.value, category: ans.verdict.category } : null,
  };
}
