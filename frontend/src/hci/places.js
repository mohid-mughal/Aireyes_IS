/**
 * Places used by the Assistant reading and by place autocomplete (FR10).
 * The live app also searches the geocoder through /locations/search; this
 * short list gives instant suggestions while the user types, and lets the
 * question parser recognise common places in Pakistan without a network call.
 */
export const PLACES = [
  { label: 'Islamabad', lat: 33.6844, lon: 73.0479, aliases: ['isb', 'islamabad'] },
  { label: 'G-9, Islamabad', lat: 33.6938, lon: 73.03, aliases: ['g-9', 'g9', 'g 9'] },
  { label: 'F-7, Islamabad', lat: 33.7215, lon: 73.056, aliases: ['f-7', 'f7', 'f 7'] },
  { label: 'G-11, Islamabad', lat: 33.6687, lon: 72.997, aliases: ['g-11', 'g11', 'g 11'] },
  { label: 'I-8, Islamabad', lat: 33.6676, lon: 73.0752, aliases: ['i-8', 'i8', 'i 8'] },
  { label: 'Blue Area, Islamabad', lat: 33.71, lon: 73.06, aliases: ['blue area'] },
  { label: 'H-12 (NUST), Islamabad', lat: 33.6425, lon: 72.991, aliases: ['h-12', 'h12', 'nust'] },
  { label: 'Rawalpindi', lat: 33.5651, lon: 73.0169, aliases: ['rawalpindi', 'pindi', 'rwp'] },
  { label: 'Saddar, Rawalpindi', lat: 33.5973, lon: 73.0479, aliases: ['saddar'] },
  { label: 'Bahria Town, Rawalpindi', lat: 33.53, lon: 73.1, aliases: ['bahria'] },
  { label: 'Lahore', lat: 31.5204, lon: 74.3587, aliases: ['lahore', 'lhr'] },
  { label: 'Gulberg, Lahore', lat: 31.512, lon: 74.348, aliases: ['gulberg'] },
  { label: 'DHA, Lahore', lat: 31.4697, lon: 74.4086, aliases: ['dha'] },
  { label: 'Model Town, Lahore', lat: 31.484, lon: 74.326, aliases: ['model town'] },
  { label: 'Karachi', lat: 24.8607, lon: 67.0011, aliases: ['karachi', 'khi'] },
  { label: 'Clifton, Karachi', lat: 24.8138, lon: 67.03, aliases: ['clifton'] },
  { label: 'Peshawar', lat: 34.0151, lon: 71.5249, aliases: ['peshawar'] },
  { label: 'Faisalabad', lat: 31.4504, lon: 73.135, aliases: ['faisalabad', 'fsd'] },
  { label: 'Multan', lat: 30.1575, lon: 71.5249, aliases: ['multan'] },
  { label: 'Quetta', lat: 30.1798, lon: 66.975, aliases: ['quetta'] },
];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim();

/** Suggestions for a typed prefix: saved places first, then known places. Forgiving about case, dashes and spaces. */
export function suggestPlaces(q, saved = [], limit = 6) {
  const n = norm(q).replace(/-/g, '');
  if (n.length < 1) return [...saved.map((s) => ({ ...s, saved: true })), ...PLACES].slice(0, limit);
  const score = (p) => {
    const l = norm(p.label).replace(/-/g, '');
    const al = (p.aliases || []).map((a) => norm(a).replace(/-/g, ''));
    if (l.startsWith(n) || al.some((a) => a.startsWith(n))) return 2;
    if (l.includes(n) || al.some((a) => a.includes(n))) return 1;
    return 0;
  };
  const all = [...saved.map((s) => ({ ...s, saved: true })), ...PLACES];
  const seen = new Set();
  return all
    .map((p) => ({ p, s: score(p) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p)
    .filter((p) => { const k = `${Number(p.lat).toFixed(3)},${Number(p.lon).toFixed(3)}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, limit);
}

/** Find a known or saved place mentioned anywhere in a question. Longest match wins, so "G-9, Islamabad" beats "Islamabad". */
export function findPlaceIn(text, saved = []) {
  const t = ` ${norm(text)} `;
  const tn = t.replace(/-/g, '');
  let best = null;
  const consider = (p, words) => {
    words.forEach((w) => {
      const wn = norm(w);
      if (!wn) return;
      const hit = t.includes(` ${wn} `) || tn.includes(` ${wn.replace(/-/g, '')} `);
      if (hit && (!best || wn.length > best.len)) best = { place: p, len: wn.length };
    });
  };
  saved.forEach((s) => consider(s, [s.label]));
  PLACES.forEach((p) => consider(p, [p.label.split(',')[0], ...(p.aliases || [])]));
  return best ? best.place : null;
}

/* ---------- last place (Good Defaults) ---------- */

const key = (uid) => `aireyes.lastPlace.${uid || 'anon'}`;
export function getLastPlace(uid) {
  try { const v = JSON.parse(localStorage.getItem(key(uid)) || 'null'); return v && Number.isFinite(Number(v.lat)) ? v : null; } catch { return null; }
}
export function setLastPlace(uid, p) {
  try { if (p) localStorage.setItem(key(uid), JSON.stringify({ lat: Number(p.lat), lon: Number(p.lon), label: p.label })); } catch { /* storage unavailable */ }
}
