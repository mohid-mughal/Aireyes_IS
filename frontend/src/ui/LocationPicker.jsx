import { useEffect, useState } from 'react';
import { Bookmark, LocateFixed, MapPin, Search } from 'lucide-react';
import { api, qs } from '../lib/api';
import { locate, useApi } from '../lib/hooks';
import { Button, Modal, cx } from './kit';
import { useAuth } from '../lib/auth';
import { suggestPlaces } from '../hci/places';

export const CITIES = [
  { label: 'Islamabad', lat: 33.6844, lon: 73.0479 },
  { label: 'Rawalpindi', lat: 33.5651, lon: 73.0169 },
  { label: 'Lahore', lat: 31.5204, lon: 74.3587 },
  { label: 'Karachi', lat: 24.8607, lon: 67.0011 },
  { label: 'Peshawar', lat: 34.0151, lon: 71.5249 },
];

const same = (a, b) => a && b && Number(a.lat) === Number(b.lat) && Number(a.lon) === Number(b.lon);

function PlaceChip({ active, icon: Icon = MapPin, children, onClick }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[15px] font-medium transition', active ? 'border-brand-500 bg-brand-50 text-brand-800 ring-2 ring-brand-100' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-ink')}>
      <Icon size={14} className={active ? 'text-brand-600' : 'text-slate-400'} />{children}
    </button>
  );
}

/** Choose a place: saved places, popular cities, search, or (with explicit consent) the device location. */
export default function LocationPicker({ value, onChange, allowSaved = true, autoSelect = true, savedVersion = 0 }) {
  const { user } = useAuth();
  // saved places belong to patients; other roles do not have that permission
  const saved = useApi(allowSaved && user?.role === 'PATIENT' ? '/locations/saved' : null, [savedVersion]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (autoSelect && !value && saved.data && saved.data.locations.length) {
      const l = saved.data.locations[0]; onChange({ lat: l.lat, lon: l.lon, label: l.label });
    }
  }, [saved.data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function search(e) {
    e.preventDefault(); setMsg('');
    if (q.trim().length < 2) { setMsg('Type at least two letters.'); return; }
    setBusy(true);
    try { const r = await api.get(`/locations/search${qs({ q })}`); setResults(r.results); if (!r.results.length) setMsg('No places found. Try a nearby city.'); } catch (err) { setMsg(err.message); } finally { setBusy(false); }
  }
  async function readDevice() {
    setMsg(''); setAsk(false);
    try {
      const p = await locate();
      onChange({ ...p, label: 'My location' });
    } catch (err) { setMsg(err.message); }
  }
  async function mine() {
    setMsg('');
    try {
      const c = await api.get('/consents');
      const loc = c.consents.find((x) => x.type === 'LOCATION');
      if (!loc || !loc.granted) { setAsk(true); return; }
      await readDevice();
    } catch (err) { setMsg(err.message); }
  }
  async function grant() {
    // explicit, purpose-specific consent before the browser prompt (SRS 4.2)
    try { await api.put('/consents', { type: 'LOCATION', granted: true, precision: 'approximate' }); await readDevice(); } catch (err) { setAsk(false); setMsg(err.message); }
  }
  const locs = (saved.data && saved.data.locations) || [];
  const quick = locs.length ? [] : CITIES;
  // Autocompletion (FR10): instant suggestions from saved and known places while typing; Search still asks the geocoder.
  const sugg = q.trim().length >= 1 ? suggestPlaces(q, locs.map((l) => ({ ...l, lat: Number(l.lat), lon: Number(l.lon) })), 6) : [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <form onSubmit={search} className="flex w-full min-w-0 gap-2 sm:w-auto sm:max-w-md sm:flex-1">
          <span className="relative min-w-0 flex-1">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
            <input aria-label="Search a city or area" placeholder="Type a place, for example G-9 or Gulberg" value={q} onChange={(e) => { setQ(e.target.value); setResults([]); setMsg(''); }}
              role="combobox" aria-expanded={sugg.length > 0} aria-controls="place-suggestions" aria-autocomplete="list"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-10 text-sm placeholder:text-slate-400 focus:border-brand-400 focus:ring-4 focus:ring-brand-100 focus:outline-none" />
          </span>
          <Button type="submit" kind="secondary" busy={busy}>Search</Button>
        </form>
        <Button kind="soft" icon={LocateFixed} onClick={mine}>Use my location</Button>
      </div>
      {sugg.length > 0 && (
        <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-2">
          <div className="px-1.5 pb-1.5 text-xs font-medium text-slate-600">Suggestions</div>
          <ul id="place-suggestions" role="listbox" aria-label="Suggested places" className="flex flex-wrap gap-2">
            {sugg.map((p) => <li key={`${p.label}-${p.lat}`} role="option" aria-selected={false}><PlaceChip icon={p.saved ? Bookmark : MapPin} onClick={() => { onChange({ lat: Number(p.lat), lon: Number(p.lon), label: p.label }); setQ(''); }}>{p.label}</PlaceChip></li>)}
          </ul>
        </div>
      )}
      {(locs.length > 0 || quick.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500">{locs.length ? 'Saved places' : 'Popular'}</span>
          {locs.map((l) => <PlaceChip key={l.id} icon={Bookmark} active={same(value, l)} onClick={() => onChange({ lat: l.lat, lon: l.lon, label: l.label })}>{l.label}</PlaceChip>)}
          {quick.map((l) => <PlaceChip key={l.label} active={same(value, l)} onClick={() => onChange(l)}>{l.label}</PlaceChip>)}
        </div>
      )}
      {results.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-2">
          <div className="px-1.5 pb-1.5 text-xs font-medium text-slate-500">Choose a result</div>
          <div className="flex flex-wrap gap-2">{results.map((r) => <PlaceChip key={`${r.lat},${r.lon}`} onClick={() => { onChange({ lat: +r.lat.toFixed(4), lon: +r.lon.toFixed(4), label: r.name }); setResults([]); setQ(''); }}>{r.name}</PlaceChip>)}</div>
        </div>
      )}
      {msg && <p className="text-xs text-slate-500">{msg}</p>}
      {value && <p className="flex items-center gap-1.5 text-xs text-slate-500"><MapPin size={13} className="text-brand-600" />Showing <b className="font-semibold text-slate-700">{value.label || `${value.lat}, ${value.lon}`}</b></p>}
      <Modal open={ask} onClose={() => setAsk(false)} icon={LocateFixed} title="Use your device location?"
        footer={<><Button kind="secondary" onClick={() => setAsk(false)}>Not now</Button><Button onClick={grant}>Allow location</Button></>}>
        AirEyes will use your device location only to show air quality where you are. Your browser will ask too. You can withdraw this at any time in Privacy &amp; data.
      </Modal>
    </div>
  );
}
