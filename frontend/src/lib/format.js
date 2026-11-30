export const AQI_COLORS = {
  Good: '#16a34a', Moderate: '#ca8a04', 'Unhealthy for Sensitive Groups': '#ea580c', Unhealthy: '#dc2626',
  'Very Unhealthy': '#7e22ce', Hazardous: '#7f1d1d', Unavailable: '#6b7280',
};
export const aqiColor = (name) => AQI_COLORS[name] || AQI_COLORS.Unavailable;
export function catOf(aqi) {
  if (aqi === null || aqi === undefined) return 'Unavailable';
  if (aqi <= 50) return 'Good'; if (aqi <= 100) return 'Moderate'; if (aqi <= 150) return 'Unhealthy for Sensitive Groups';
  if (aqi <= 200) return 'Unhealthy'; if (aqi <= 300) return 'Very Unhealthy'; return 'Hazardous';
}
const dtf = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const tf = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const df = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
export const fmt = (d) => (d ? dtf.format(new Date(d)) : '—');
export const fmtTime = (d) => (d ? tf.format(new Date(d)) : '—');
export const fmtDate = (d) => (d ? df.format(new Date(d)) : '—');
export const ago = (d) => {
  if (!d) return '—';
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.round(s / 60)} min ago`; if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
export const toLocalInput = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
export const today = () => new Date().toISOString().slice(0, 10);
export const daysAgo = (n) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);

/** Plain-language planning guidance per AQI category (environmental guidance only, not medical advice). */
export const AQI_GUIDANCE = {
  Good: { headline: 'Air is clean', tip: 'A good time for outdoor activity. Enjoy it.' },
  Moderate: { headline: 'Air is acceptable', tip: 'Most people are fine outdoors. If you are very sensitive, keep long or hard exercise shorter.' },
  'Unhealthy for Sensitive Groups': { headline: 'Take care if you have asthma', tip: 'Plan shorter, lighter outdoor time and keep your reliever with you, as your action plan says.' },
  Unhealthy: { headline: 'Limit time outdoors', tip: 'Choose indoor activities where you can, and keep windows closed during the worst hours.' },
  'Very Unhealthy': { headline: 'Stay indoors if you can', tip: 'Avoid outdoor exercise. Follow your asthma action plan if symptoms start.' },
  Hazardous: { headline: 'Health alert', tip: 'Stay indoors with windows closed. Follow your asthma action plan and seek help if you need it.' },
  Unavailable: { headline: 'No reading right now', tip: 'We could not get a value for this place. Try again shortly.' },
};
export const guidanceFor = (name) => AQI_GUIDANCE[name] || AQI_GUIDANCE.Unavailable;

/** Lowest-AQI window of `hours` consecutive forecast hours within the next `horizon` hours. */
export function bestWindow(points, hours = 2, horizon = 24) {
  const now = Date.now();
  const pts = points.filter((p) => p.value !== null && new Date(p.time).getTime() >= now - 3600_000 && new Date(p.time).getTime() <= now + horizon * 3600_000);
  let best = null;
  for (let i = 0; i + hours <= pts.length; i += 1) {
    const slice = pts.slice(i, i + hours);
    const mean = Math.round(slice.reduce((s, p) => s + p.value, 0) / hours);
    if (!best || mean < best.mean) best = { start: slice[0].time, mean };
  }
  return best;
}

export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
