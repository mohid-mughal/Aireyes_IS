/**
 * "How I read your question" (FR1, FR2).
 *
 * A reading is the structured query behind every answer:
 *   { place, pollutant, window, scale, personal }
 * It is built from the typed question (Forgiving Format: "tmrw 8am",
 * "this evening", "pm 2.5", "g9") with the user's defaults filling the
 * blanks (Good Defaults), and every part can then be edited as a chip.
 */
import { findPlaceIn } from './places';

export const SCALE = 'US AQI (EPA 2024)';

export const POLLUTANTS = [
  { value: 'aqi', label: 'Overall AQI', short: 'AQI', help: 'The overall air quality index. It is the highest of the pollutant scores.' },
  { value: 'pm2_5', label: 'PM2.5 (fine particles)', short: 'PM2.5', help: 'Tiny smoke and dust particles. The most common asthma trigger in Pakistani cities.' },
  { value: 'pm10', label: 'PM10 (dust)', short: 'PM10', help: 'Larger dust particles from roads and building work.' },
  { value: 'o3', label: 'Ozone', short: 'Ozone', help: 'A gas formed on sunny afternoons. It can tighten the airways.' },
  { value: 'no2', label: 'NO2 (traffic fumes)', short: 'NO2', help: 'A gas from vehicle exhaust. Highest near busy roads at rush hour.' },
];
export const pollutantOf = (v) => POLLUTANTS.find((p) => p.value === v) || POLLUTANTS[0];

/** One-tap presets (FR4). */
export const PRESETS = [
  { id: 'now', label: 'Now', window: { kind: 'now' } },
  { id: 'next6', label: 'Next 6 hours', window: { kind: 'next6' } },
  { id: 'today', label: 'Today', window: { kind: 'today' } },
  { id: 'week', label: 'This week', window: { kind: 'week' } },
];

export const PARTS = {
  morning: { label: 'morning', from: 6, to: 12 },
  afternoon: { label: 'afternoon', from: 12, to: 17 },
  evening: { label: 'evening', from: 17, to: 21 },
  night: { label: 'night', from: 21, to: 24 },
};

const pad = (h) => `${String(h).padStart(2, '0')}:00`;

/** Plain label for a time window, shown in the interpretation bar and read by screen readers. */
export function windowLabel(w) {
  if (!w) return 'now';
  switch (w.kind) {
    case 'now': return 'right now';
    case 'next6': return 'the next 6 hours';
    case 'today': return w.part ? `this ${PARTS[w.part].label} (${pad(PARTS[w.part].from)} to ${pad(PARTS[w.part].to)})` : 'the rest of today';
    case 'tomorrow': return w.part ? `tomorrow ${PARTS[w.part].label} (${pad(PARTS[w.part].from)} to ${pad(PARTS[w.part].to)})` : 'tomorrow';
    case 'at': return `${w.day === 1 ? 'tomorrow' : 'today'} ${pad(w.hour)} to ${pad((w.hour + 1) % 24)}`;
    case 'week': return 'the last 7 days (daily average)';
    default: return 'now';
  }
}
export function windowShort(w) {
  if (!w) return 'Now';
  switch (w.kind) {
    case 'now': return 'Now';
    case 'next6': return 'Next 6 hours';
    case 'today': return w.part ? `This ${PARTS[w.part].label}` : 'Today';
    case 'tomorrow': return w.part ? `Tomorrow ${PARTS[w.part].label}` : 'Tomorrow';
    case 'at': return `${w.day === 1 ? 'Tomorrow' : 'Today'} ${pad(w.hour)}`;
    case 'week': return 'This week';
    default: return 'Now';
  }
}

/** Start and end of a window as Date objects (week looks back, others look forward). */
export function windowRange(w, now = new Date()) {
  const day = (d) => { const x = new Date(now); x.setDate(x.getDate() + d); x.setMinutes(0, 0, 0); return x; };
  const at = (d, h) => { const x = day(d); x.setHours(h); return x; };
  switch (w.kind) {
    case 'now': return [new Date(now.getTime() - 3600_000), new Date(now.getTime() + 3600_000)];
    case 'next6': return [new Date(now.getTime() - 1800_000), new Date(now.getTime() + 6 * 3600_000)];
    case 'today': return w.part ? [at(0, PARTS[w.part].from), at(0, PARTS[w.part].to)] : [new Date(now.getTime() - 1800_000), at(1, 0)];
    case 'tomorrow': return w.part ? [at(1, PARTS[w.part].from), at(1, PARTS[w.part].to)] : [at(1, 0), at(2, 0)];
    case 'at': return [at(w.day || 0, w.hour), at(w.day || 0, w.hour + 1)];
    case 'week': return [new Date(now.getTime() - 7 * 86400_000), now];
    default: return [now, now];
  }
}

const UNSUPPORTED = [
  [/\b(rain|raining|rainy|umbrella|precipitation)\b/, 'rain'],
  [/\b(temperature|how hot|how cold|degrees|heat ?wave)\b/, 'temperature'],
  [/\b(weather|sunny|cloudy|snow|storm|fog)\b/, 'the weather'],
  [/\b(pollen|grass|hay ?fever)\b/, 'pollen'],
  [/\b(humidity|humid)\b/, 'humidity'],
  [/\b(earthquake|flood|traffic jam)\b/, 'that topic'],
];

const PERSONAL = /\b(i|me|my|mine|i'm|im|for me)\b/i;

/** Read the hour from forgiving formats: "8", "8am", "8 pm", "18:00", "at 6". */
function parseHour(t, now) {
  const m = t.match(/\b(?:at|around|by|@)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?=\b|$)/);
  if (!m) return null;
  const hasCue = /\b(at|around|by|@)\s*\d/.test(t) || m[3] || m[2];
  if (!hasCue) return null;
  let h = Number(m[1]);
  if (h > 23) return null;
  const ap = m[3] ? m[3][0] : null;
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  if (!ap && !m[2] && h >= 1 && h <= 6) h += 12; // "at 6" most likely means the evening
  let day = 0;
  if (h <= now.getHours() - 1 && !/\btoday\b/.test(t)) day = 1; // a past hour means the next one
  return { hour: h, day };
}

/**
 * Parse a question. Returns the reading plus what the parser noticed:
 * `found` (which parts came from the text, so the bar can show what was a default),
 * `unsupported` (topic we cannot answer), `clarify` (one question to ask).
 */
export function parseQuestion(text, { defaults = {}, saved = [], now = new Date() } = {}) {
  const raw = String(text || '');
  const t = ` ${raw.toLowerCase().replace(/(\d)\.(\d)/g, '$1_dot_$2').replace(/[?!.,]/g, ' ').replace(/_dot_/g, '.').replace(/\s+/g, ' ')} `;
  const found = {};

  // topic check first: say clearly what is not supported (FR6)
  const un = UNSUPPORTED.find(([re]) => re.test(t));
  const mentionsAir = /\b(air|aqi|pm|smog|smoke|dust|ozone|pollut|breath|walk|run|outside|outdoor|mask|jog|cycle|cricket|play)\b/.test(t);

  // pollutant
  let pollutant = defaults.pollutant || 'aqi';
  if (/\bpm\s*2[.,]?5\b|\bpm25\b|fine (dust|particle)|\bsmoke\b/.test(t)) { pollutant = 'pm2_5'; found.pollutant = true; }
  else if (/\bpm\s*10\b|\bdust\b/.test(t)) { pollutant = 'pm10'; found.pollutant = true; }
  else if (/\bozone\b|\bo3\b/.test(t)) { pollutant = 'o3'; found.pollutant = true; }
  else if (/\bno2\b|nitrogen|exhaust|traffic fumes/.test(t)) { pollutant = 'no2'; found.pollutant = true; }
  else if (/\baqi\b|air quality/.test(t)) { pollutant = 'aqi'; found.pollutant = true; }

  // time window
  let window = defaults.window || { kind: 'now' };
  const tomorrow = /\b(tomorrow|tmrw|tmr|tmrrw|tomoro|kal)\b/.test(t);
  const part = /\b(morning|am\b)/.test(t) && !/\d\s*am/.test(t) ? 'morning'
    : /\bafternoon\b/.test(t) ? 'afternoon'
      : /\b(evening|tonight|after work|after class)\b/.test(t) ? 'evening'
        : /\bnight\b/.test(t) ? 'night' : null;
  const hour = parseHour(t, now);
  if (/\b(this week|week|7 days|seven days|last few days|bad days)\b/.test(t)) { window = { kind: 'week' }; found.window = true; }
  else if (hour) { window = { kind: 'at', hour: hour.hour, day: tomorrow ? 1 : hour.day }; found.window = true; }
  else if (tomorrow) { window = { kind: 'tomorrow', part: part || undefined }; found.window = true; }
  else if (part) { window = { kind: 'today', part }; found.window = true; }
  else if (/\b(next (few|6|six|couple of) hours|later|soon|next hours)\b/.test(t)) { window = { kind: 'next6' }; found.window = true; }
  else if (/\btoday\b/.test(t)) { window = { kind: 'today' }; found.window = true; }
  else if (/\b(now|right now|currently|at the moment)\b/.test(t)) { window = { kind: 'now' }; found.window = true; }

  // place
  let place = defaults.place || null;
  const p = findPlaceIn(raw, saved);
  let clarify = null;
  if (p) { place = { lat: Number(p.lat), lon: Number(p.lon), label: p.label }; found.place = true; }
  else {
    const m = t.match(/\b(?:in|near|around)\s+([a-z][a-z0-9-]*(?:\s[a-z][a-z0-9-]*)?)\s/);
    const stop = /^(the|a|an|my|this|next|today|tomorrow|morning|evening|afternoon|general|pakistan|summer|winter)\b/;
    const timeWord = /\b(today|tomorrow|tmrw|tmr|tonight|morning|evening|afternoon|night|now|this|next|at|week)\b.*$/;
    const name = m ? m[1].replace(timeWord, '').trim() : '';
    if (name && !stop.test(name)) clarify = { kind: 'place', text: name };
  }
  if (!place) clarify = clarify || { kind: 'place', text: '' };

  const personal = PERSONAL.test(raw);
  const reading = { place, pollutant, window, scale: SCALE, personalRequested: personal };
  // a topic we cannot answer: stop if nothing about air was asked, otherwise answer the air part and say what was left out
  const unsupported = un ? un[1] : null;
  return { reading, found, unsupported, unsupportedOnly: !!un && !mentionsAir, clarify };
}

/** Plain sentence for screen readers and the journal note. */
export function readingSentence(r) {
  return `${pollutantOf(r.pollutant).short} in ${r.place ? r.place.label : 'no place yet'} for ${windowLabel(r.window)}, on the ${r.scale}`;
}

export const sameReading = (a, b) => JSON.stringify([a.place && a.place.label, a.pollutant, a.window]) === JSON.stringify([b.place && b.place.label, b.pollutant, b.window]);
