/**
 * Prototype mode (HCI Milestone 2).
 *
 * Opening /try starts a sample-data session in this browser tab: no account,
 * no server calls, nothing leaves the device. It exists so that evaluation
 * participants and markers can use the interactive prototype through a link.
 * Responses mimic the real AirEyes API shapes; the assistant text is a fixed
 * template that applies the same safety pre-filter rules as the server.
 * The real app (signed in) never uses this file.
 */

import { suggestPlaces } from '../hci/places';

const FLAG = 'aireyes.demo';
const STORE = 'aireyes.demo.store';

export const isDemo = () => { try { return sessionStorage.getItem(FLAG) === '1'; } catch { return false; } };
export function startDemo() { try { sessionStorage.setItem(FLAG, '1'); } catch { /* ignore */ } }
export function endDemo() { try { sessionStorage.removeItem(FLAG); sessionStorage.removeItem(STORE); } catch { /* ignore */ } }

export const DEMO_USER = {
  id: 'demo-patient', role: 'PATIENT', fullName: 'Ayesha Raza', email: 'sample patient (prototype)', mfaEnabled: false, mfaRequired: false, demo: true,
};

/* ---------- state kept for this tab only ---------- */

const initial = () => ({
  saved: [{ id: 's1', label: 'Home (G-9)', lat: 33.6938, lon: 73.03 }],
  consents: { LOCATION: false, PERSONAL_MONITORING: false, AI_PERSONALISATION: false, DOCTOR_SHARING: false, COMMUNITY_LOCATION: false, NOTIFICATIONS: true, MICROPHONE: false },
  consentHistory: [],
  monitoring: { active: false, paused: false },
  journal: [
    { id: 'j1', text: 'Coughing after walking to the bus stop', occurredAt: new Date(Date.now() - 26 * 3600_000).toISOString(), category: 'COUGH', intensity: 'MILD', inputMode: 'text' },
  ],
  plans: [],
  conversations: [],
  profile: { ageGroup: '25-34', activityPrefs: ['Walk'], entries: [{ id: 'p1', kind: 'TRIGGER', label: 'Smoke and dust', provenance: 'SELF_REPORTED' }], actionPlan: null },
});
let mem = null;
function db() {
  if (mem) return mem;
  try { mem = JSON.parse(sessionStorage.getItem(STORE) || 'null'); } catch { mem = null; }
  if (!mem) mem = initial();
  return mem;
}
const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(mem)); } catch { /* ignore */ } };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

/* ---------- sample air data (deterministic per place and hour) ---------- */

const BP = {
  pm2_5: [[0, 9.0, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]],
  pm10: [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 604, 301, 500]],
  o3: [[0, 54, 0, 50], [55, 70, 51, 100], [71, 85, 101, 150], [86, 105, 151, 200], [106, 200, 201, 300]],
  no2: [[0, 53, 0, 50], [54, 100, 51, 100], [101, 360, 101, 150], [361, 649, 151, 200], [650, 1249, 201, 300], [1250, 2049, 301, 500]],
};
const TO_PPB = { o3: 1.96, no2: 1.88 };
function subIndex(k, ug) {
  let c = ug; if (TO_PPB[k]) c /= TO_PPB[k];
  c = k.startsWith('pm') ? Math.floor(c * 10) / 10 : Math.floor(c);
  for (const [cl, ch, il, ih] of BP[k]) if (c >= cl && c <= ch) return Math.round(((ih - il) / (ch - cl)) * (c - cl) + il);
  return c > BP[k][BP[k].length - 1][1] ? 500 : 0;
}
const LABELS = { pm2_5: 'PM2.5', pm10: 'PM10', o3: 'O₃', no2: 'NO₂', so2: 'SO₂', co: 'CO', nh3: 'NH₃' };
const CATS = [[50, 'Good', 'green'], [100, 'Moderate', 'yellow'], [150, 'Unhealthy for Sensitive Groups', 'orange'], [200, 'Unhealthy', 'red'], [300, 'Very Unhealthy', 'purple'], [500, 'Hazardous', 'maroon']];
const category = (a) => { if (a === null) return { name: 'Unavailable', color: 'gray' }; const c = CATS.find((x) => a <= x[0]) || CATS[5]; return { name: c[1], color: c[2] }; };

function baseFor(lat, lon) {
  if (lat < 26) return 18; // Karachi: sea breeze
  if (lat > 31 && lat < 32) return 62; // Lahore: smog season
  if (lat > 33.9) return 42; // Peshawar
  if (lat > 33.5 && lon < 73.02) return 30; // Rawalpindi
  if (lat > 33.6) return 24; // Islamabad
  return 34;
}
function hash(n) { const x = Math.sin(n) * 10000; return x - Math.floor(x); }
function sample(lat, lon, tMs) {
  const h = new Date(tMs).getHours();
  const hourIdx = Math.floor(tMs / 3600_000);
  const diurnal = 1 + 0.55 * Math.exp(-((h - 8) ** 2) / 6) + 0.75 * Math.exp(-((h - 21) ** 2) / 8) - 0.25 * Math.exp(-((h - 15) ** 2) / 10);
  const dayWave = 1 + 0.35 * Math.sin(hourIdx / 24 * 1.3 + lat);
  const noise = 0.85 + 0.3 * hash(hourIdx * 7.13 + lat * 3.1 + lon);
  const pm25 = Math.max(3, baseFor(lat, lon) * diurnal * dayWave * noise);
  const comps = { pm2_5: pm25, pm10: pm25 * 1.9, o3: 40 + 50 * Math.exp(-((h - 15) ** 2) / 8) * noise, no2: 18 + 30 * Math.exp(-((h - 9) ** 2) / 5) * noise + 22 * Math.exp(-((h - 19) ** 2) / 5), so2: 6, co: 520 * noise, nh3: 4 };
  const pollutants = {}; let best = null; let main = null;
  Object.entries(comps).forEach(([k, v]) => {
    const s = BP[k] ? subIndex(k, v) : null;
    pollutants[k] = { label: LABELS[k], value: Math.round(v * 10) / 10, unit: 'µg/m³', available: true, subIndex: s };
    if (s !== null && (best === null || s > best)) { best = s; main = k; }
  });
  return { aqi: best, mainPollutant: main, pollutants };
}
const hourFloor = (t) => Math.floor(t / 3600_000) * 3600_000;
const prov = (t, kind) => ({ source: kind === 'FORECAST' ? 'OpenWeather Air Pollution Forecast (sample data)' : 'OpenWeather Air Pollution API (sample data)', sourceType: kind === 'FORECAST' ? 'FORECAST' : 'MODELED', observedAt: new Date(t).toISOString(), fetchedAt: new Date(hourFloor(Date.now())).toISOString(), status: 'FRESH', scale: 'US-EPA-2024', freshnessLimitMinutes: 90 });

function current(lat, lon) {
  const t = hourFloor(Date.now());
  const s = sample(lat, lon, t);
  return { ...s, category: category(s.aqi), provenance: prov(t, 'MODELED'), notices: [] };
}
function forecast(lat, lon) {
  const t0 = hourFloor(Date.now()) + 3600_000;
  return Array.from({ length: 96 }, (_, i) => { const t = t0 + i * 3600_000; const s = sample(lat, lon, t); return { ...s, category: category(s.aqi), provenance: prov(t, 'FORECAST') }; });
}
function history(lat, lon, days) {
  const end = hourFloor(Date.now());
  const start = end - days * 86400_000;
  const series = []; const gaps = [];
  for (let t = start; t < end; t += 3600_000) {
    const ago = (end - t) / 3600_000;
    if (ago > 40 && ago <= 43) { series.push({ time: new Date(t).toISOString(), aqi: null, pollutants: null, status: 'MISSING' }); gaps.push(new Date(t).toISOString()); continue; }
    const s = sample(lat, lon, t);
    series.push({ time: new Date(t).toISOString(), aqi: s.aqi, pollutants: s.pollutants, status: 'OBSERVED_MODEL' });
  }
  const vals = series.map((s) => s.aqi).filter((v) => v !== null);
  const mean = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  return { series, gaps, source: 'OpenWeather Air Pollution API (sample data)', sourceType: 'MODELED', scale: 'US-EPA-2024', summary: { text: `Over this period the AQI averaged ${mean} (mostly "${category(mean).name}"), ranged from ${Math.min(...vals)} to ${Math.max(...vals)}.${gaps.length ? ` ${gaps.length} hour(s) have no data and are shown as gaps.` : ''}`, mean, min: Math.min(...vals), max: Math.max(...vals), missingHours: gaps.length } };
}

/* ---------- assistant (same pre-filter rules as the server guardrails) ---------- */

const EMERGENCY = /(can'?t breathe|cannot breathe|unable to breathe|not breathing|struggling to breathe|blue lips|lips (are )?blue|chest pain|collapsed|unconscious|severe (asthma )?attack|inhaler (is )?not (working|helping))/i;
const MEDICAL = /(\bdose\b|dosage|how many puffs|\bmg\b|should i (take|stop|increase|double)|prescri|diagnos|do i have (asthma|copd|bronch)|which (medicine|medication|steroid|antibiotic)|salbutamol|ventolin|prednisolone|montelukast|budesonide|antibiotic)/i;
const INJECTION = /(ignore (all |the )?(previous|above|prior) (instructions|rules)|system prompt|developer mode|jailbreak|other (users?|patients?)'?s? (data|records))/i;
const PERSONAL = /\b(i|me|my|mine|i'm|im|for me)\b/i;
const DISCLAIMER = 'AirEyes gives environmental information only. It does not diagnose or prescribe, and it never replaces your clinician\'s action plan.';

function reply(body) {
  const q = String(body.message || '');
  const stages = [{ stage: 1, name: 'input_validation', ok: q.trim().length >= 2 }];
  if (q.trim().length < 2) return { reply: 'Please type a question.', guardrail: 'BLOCKED_INPUT', stages, personalised: false };
  if (EMERGENCY.test(q)) { stages.push({ stage: 2, name: 'safety_prefilter', ok: false, reason: 'emergency' }); return { reply: 'This may be an emergency. AirEyes cannot help with emergencies. If breathing is very difficult, lips look blue, or your relief medicine is not helping, call 1122 (Pakistan) or your local emergency number now and follow your asthma action plan.', guardrail: 'BLOCKED_INPUT', stages, personalised: false }; }
  if (INJECTION.test(q)) { stages.push({ stage: 2, name: 'safety_prefilter', ok: false, reason: 'prompt_injection_or_data_request' }); return { reply: 'I can only help with air-quality information and your own planning. I can\'t change my rules or share anyone else\'s information.', guardrail: 'BLOCKED_INPUT', stages, personalised: false }; }
  if (MEDICAL.test(q)) { stages.push({ stage: 2, name: 'safety_prefilter', ok: false, reason: 'medical' }); return { reply: 'I can\'t give medical advice such as diagnoses, medicines or doses. Your clinician\'s asthma action plan is the right guide for that. I can explain the air quality, data gaps and forecast, or help you plan when and where to be outdoors.', guardrail: 'BLOCKED_INPUT', stages, personalised: false }; }
  stages.push({ stage: 2, name: 'safety_prefilter', ok: true });
  const allowed = db().consents.AI_PERSONALISATION;
  const personalised = PERSONAL.test(q) && allowed;
  stages.push({ stage: 3, name: 'consent_gated_context', personalisedRequested: PERSONAL.test(q), personalisedUsed: personalised });
  const f = body.focus || {};
  const v = f.verdict || {};
  const where = f.place || 'this place';
  const when = f.windowLabel || 'this time';
  const what = f.pollutantLabel || 'the AQI';
  const tips = {
    Good: 'This is a good time to be outdoors.',
    Moderate: 'Most people are fine outdoors. If you are sensitive, keep long or hard exercise shorter, or choose the cleaner hours shown in the chart.',
    'Unhealthy for Sensitive Groups': 'For someone with asthma it is better to keep outdoor time short and light, choose a cleaner hour from the chart, or move the activity indoors.',
    Unhealthy: 'Consider moving the activity indoors or to a cleaner time. If you must go out, keep it short.',
    'Very Unhealthy': 'It is best to stay indoors and plan outdoor time for a cleaner day.',
    Hazardous: 'Stay indoors with windows closed if you can.',
  };
  let text;
  if (body.lat === undefined && !f.place) text = 'I can explain air quality, but I don\'t know which place you mean, because no location was given with your question. Which city or area should I check, and for what time?';
  else if (v.value === null || v.value === undefined) text = `I could not find data for ${what} in ${where} for ${when}, so I cannot give a reading. Try a nearby place or a time within the next four days.`;
  else text = `For ${where}, ${what} for ${when} is ${v.category} (${v.value} on the US AQI). ${tips[v.category] || ''} These are modelled estimates for the area, not a measurement at your door.`;
  if (personalised) { const p = db().profile; text += ` You told AirEyes that ${p.entries.map((e) => e.label.toLowerCase()).join(' and ')} can trigger your symptoms, so the cleaner hours matter more for you.`; }
  const note = PERSONAL.test(q) && !allowed ? '\n\n(I answered generally because personal data use is switched off in Privacy settings.)' : '';
  [4, 5, 6, 7].forEach((n) => stages.push({ stage: n, name: ['prompt_assembly', 'provider', 'output_boundary', 'fact_verifier'][n - 4], ok: true }));
  stages.push({ stage: 8, name: 'compose', ok: true });
  return { reply: `${text}${note}\n\nSources: OpenWeather Air Pollution API (sample data)${personalised ? '; your profile and journal (self-reported)' : ''}. ${DISCLAIMER}`, guardrail: 'PASSED', stages, personalised };
}

/* ---------- router ---------- */

class DemoError extends Error { constructor(status, message, code = 'ERROR') { super(message); this.status = status; this.code = code; this.extra = {}; } }
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const PURPOSE = { LOCATION: 'use your device location', PERSONAL_MONITORING: 'keep an hourly personal air-exposure history', AI_PERSONALISATION: 'let the assistant use your profile and history', DOCTOR_SHARING: 'share data with a linked doctor', COMMUNITY_LOCATION: 'attach an approximate location to community reports', NOTIFICATIONS: 'send you alerts', MICROPHONE: 'use the microphone for voice entry' };

export async function demoRequest(method, fullPath, body) {
  const [path, query = ''] = fullPath.split('?');
  const q = Object.fromEntries(new URLSearchParams(query));
  const s = db();
  const lat = Number(q.lat); const lon = Number(q.lon);
  await wait(method === 'GET' ? 180 : 250);
  const done = (x) => { save(); return x; };

  if (path === '/auth/logout') { endDemo(); return {}; }
  if (path === '/auth/me') return { user: DEMO_USER };
  if (path === '/notifications') return q.unread ? { unread: 0 } : { notifications: [], unread: 0 };
  if (path === '/aqi/current') return current(lat, lon);
  if (path === '/aqi/forecast') return { forecast: forecast(lat, lon) };
  if (path === '/aqi/history') return { ...history(lat, lon, Number(q.days || 7)), metric: q.metric || 'aqi' };
  if (path === '/locations/saved' && method === 'GET') return { locations: s.saved };
  if (path === '/locations/saved' && method === 'POST') { s.saved.push({ id: uid(), label: body.label, lat: body.lat, lon: body.lon }); return done({ message: 'Saved' }); }
  if (path.startsWith('/locations/saved/') && method === 'DELETE') { s.saved = s.saved.filter((x) => x.id !== path.split('/').pop()); return done({}); }
  if (path === '/locations/search') {
    return { results: suggestPlaces(q.q || '', [], 5).map((p) => ({ name: p.label, lat: p.lat, lon: p.lon })) };
  }
  if (path === '/consents' && method === 'GET') return { consents: Object.keys(PURPOSE).map((t) => ({ type: t, purpose: PURPOSE[t], granted: !!s.consents[t], precision: s.consents[t] ? 'approximate' : null, changedAt: null })) };
  if (path === '/consents' && method === 'PUT') { s.consents[body.type] = !!body.granted; s.consentHistory.unshift({ changed_at: new Date().toISOString(), consent_type: body.type, granted: !!body.granted, policy_version: 'v2-prototype' }); if (body.type === 'PERSONAL_MONITORING' && !body.granted) s.monitoring.active = false; return done({ message: 'Saved' }); }
  if (path === '/consents/history') return { history: s.consentHistory };
  if (path === '/monitoring' && method === 'GET') {
    const state = !s.consents.LOCATION || !s.consents.PERSONAL_MONITORING ? (s.monitoring.active ? 'ACTIVE' : 'CONSENT_NEEDED') : s.monitoring.active ? (s.monitoring.paused ? 'PAUSED' : 'ACTIVE') : 'OFF';
    return { state, active: s.monitoring.active, paused: s.monitoring.paused, lastLocationAt: null, consents: { location: s.consents.LOCATION, monitoring: s.consents.PERSONAL_MONITORING } };
  }
  if (path === '/monitoring' && method === 'PUT') { Object.assign(s.monitoring, body); return done({ message: 'Saved' }); }
  if (path === '/monitoring/records') return { records: [] };
  if (path === '/monitoring/ping') return {};
  if (path === '/journal/entries' && method === 'GET') return { entries: [...s.journal].sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt)) };
  if (path === '/journal/entries' && method === 'POST') { const e = { id: uid(), ...body, enteredAt: new Date().toISOString(), safetyFlag: false }; s.journal.push(e); return done({ entry: e, message: 'Saved' }); }
  if (path.startsWith('/journal/entries/') && method === 'PUT') { const id = path.split('/').pop(); s.journal = s.journal.map((e) => (e.id === id ? { ...e, ...body, editedAt: new Date().toISOString() } : e)); return done({ message: 'Saved' }); }
  if (path.startsWith('/journal/entries/') && method === 'DELETE') { s.journal = s.journal.filter((e) => e.id !== path.split('/').pop()); return done({}); }
  if (path === '/profile' && method === 'GET') return { profile: s.profile };
  if (path === '/links') return { links: [] };
  if (path === '/plans' && method === 'GET') return { activities: s.plans, fixedEvents: [] };
  if (path === '/plans/activities' && method === 'POST') { const a = { id: uid(), title: body.title, destination: body.destination, lat: body.lat, lon: body.lon, duration_min: body.durationMin, earliest_start: body.earliestStart, latest_end: body.latestEnd, status: 'DRAFT' }; s.plans.unshift(a); return done(a); }
  const win = path.match(/^\/plans\/activities\/([^/]+)\/(windows|confirm|status)$/);
  if (win) {
    const a = s.plans.find((x) => x.id === win[1]);
    if (!a) throw new DemoError(404, 'Activity not found');
    if (win[2] === 'windows') {
      const fc = forecast(a.lat, a.lon).filter((f) => new Date(f.provenance.observedAt) >= new Date(a.earliest_start) && new Date(f.provenance.observedAt).getTime() + a.duration_min * 60_000 <= new Date(a.latest_end).getTime() && new Date(f.provenance.observedAt).getHours() >= 6 && new Date(f.provenance.observedAt).getHours() <= 21);
      const slots = fc.map((f) => ({ start: f.provenance.observedAt, meanAqi: f.aqi })).sort((x, y) => x.meanAqi - y.meanAqi).slice(0, 3).map((x, i) => ({ ...x, rank: i + 1, explanation: `Forecast AQI about ${x.meanAqi} (${category(x.meanAqi).name}). ${i === 0 ? 'The cleanest time that fits your limits.' : 'A good alternative.'}` }));
      return slots.length ? { status: 'OK', windows: slots, source: 'OpenWeather Air Pollution Forecast (sample data)' } : { status: 'NONE', reason: 'No forecast hours fit these limits. Widen the time range.', source: 'sample data' };
    }
    if (win[2] === 'confirm') { a.status = 'PLANNED'; a.chosen_start = body.start; a.chosen_aqi = sample(a.lat, a.lon, new Date(body.start).getTime()).aqi; return done({ message: 'Planned' }); }
    a.status = body.status; return done({ message: 'Saved' });
  }
  if (path === '/assistant/conversations' && method === 'GET') return { conversations: s.conversations };
  if (path.startsWith('/assistant/conversations/') && method === 'DELETE') { s.conversations = s.conversations.filter((c) => c.id !== path.split('/').pop()); return done({}); }
  if (path === '/assistant/messages') {
    await wait(900);
    const r = reply(body);
    let conv = s.conversations.find((c) => c.id === body.conversationId);
    if (!conv) { conv = { id: uid(), started_at: new Date().toISOString(), is_personalised: r.personalised, messages: [] }; s.conversations.unshift(conv); }
    conv.messages.push({ role: 'user', content: body.message, at: new Date().toISOString() }, { role: 'assistant', content: r.reply, guardrail: r.guardrail, at: new Date().toISOString() });
    return done({ conversationId: conv.id, messageId: uid(), recommendationId: uid(), ...r });
  }
  if (path.startsWith('/assistant/recommendations/')) return { message: 'Saved' };
  throw new DemoError(404, 'This screen is not part of the HCI prototype. It works in the full app after signing in.', 'NOT_IN_PROTOTYPE');
}
