import { useEffect, useState } from 'react';
import { api, qs } from '../lib/api';
import { locate, useApi } from '../lib/hooks';
import { Button, Input, Select } from './kit';
import { useAuth } from '../lib/auth';

/** Choose a place: saved locations, search, or (with consent) the device location. */
export default function LocationPicker({ value, onChange, allowSaved = true }) {
  const { user } = useAuth();
  // saved places belong to patients; other roles do not have that permission
  const saved = useApi(allowSaved && user?.role === 'PATIENT' ? '/locations/saved' : null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!value && saved.data && saved.data.locations.length) {
      const l = saved.data.locations[0]; onChange({ lat: l.lat, lon: l.lon, label: l.label });
    }
  }, [saved.data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function search(e) {
    e.preventDefault(); setMsg('');
    if (q.trim().length < 2) return;
    try { const r = await api.get(`/locations/search${qs({ q })}`); setResults(r.results); if (!r.results.length) setMsg('No places found.'); } catch (err) { setMsg(err.message); }
  }
  async function mine() {
    setMsg('');
    try {
      const c = await api.get('/consents');
      const loc = c.consents.find((x) => x.type === 'LOCATION');
      if (!loc.granted) {
        // explicit, purpose-specific consent before the browser prompt (SRS 4.2)
        // eslint-disable-next-line no-alert
        if (!window.confirm('Allow AirEyes to use your device location to show air quality where you are? You can withdraw this in Privacy & data.')) return;
        await api.put('/consents', { type: 'LOCATION', granted: true, precision: 'approximate' });
      }
      const p = await locate();
      onChange({ ...p, label: 'My location' });
    } catch (err) { setMsg(err.message); }
  }
  const locs = (saved.data && saved.data.locations) || [];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {allowSaved && locs.length > 0 && (
          <div className="w-56"><Select value={value && locs.find((l) => l.lat === value.lat && l.lon === value.lon) ? `${value.lat},${value.lon}` : ''} onChange={(e) => { const l = locs.find((x) => `${x.lat},${x.lon}` === e.target.value); if (l) onChange({ lat: l.lat, lon: l.lon, label: l.label }); }}
            options={[{ value: '', label: 'Saved places…' }, ...locs.map((l) => ({ value: `${l.lat},${l.lon}`, label: l.label }))]} /></div>
        )}
        <form onSubmit={search} className="flex gap-2"><div className="w-52"><Input placeholder="Search a city or area" value={q} onChange={(e) => setQ(e.target.value)} /></div><Button type="submit" kind="secondary">Search</Button></form>
        <Button kind="ghost" onClick={mine}>Use my location</Button>
      </div>
      {results.length > 0 && (
        <div className="flex flex-wrap gap-2">{results.map((r) => <Button key={`${r.lat},${r.lon}`} kind="secondary" onClick={() => { onChange({ lat: +r.lat.toFixed(4), lon: +r.lon.toFixed(4), label: r.name }); setResults([]); }}>{r.name}</Button>)}</div>
      )}
      {msg && <p className="text-xs text-slate-500">{msg}</p>}
      {value && <p className="text-xs text-slate-500">Showing: <b>{value.label || `${value.lat}, ${value.lon}`}</b></p>}
    </div>
  );
}
