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
