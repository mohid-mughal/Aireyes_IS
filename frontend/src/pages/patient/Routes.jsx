import { useState } from 'react';
import { MapContainer, Polyline, TileLayer, CircleMarker } from 'react-leaflet';
import { ArrowDownUp, Bike, Car, Clock, Flag, Footprints, Leaf, MapPin, Route as RouteIcon, Ruler } from 'lucide-react';
import { api } from '../../lib/api';
import { useAction } from '../../lib/hooks';
import { aqiColor, fmtTime } from '../../lib/format';
import { Alert, Badge, Button, Card, Chips, Empty, ErrorNote, Page, cx } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';

const MODES = [{ value: 'walking', label: 'Walk', icon: Footprints }, { value: 'cycling', label: 'Cycle', icon: Bike }, { value: 'driving', label: 'Drive', icon: Car }];

export default function RoutesPage() {
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [mode, setMode] = useState('walking');
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(1);
  const a = useAction();
  async function go() {
    if (!from || !to) { a.setError(new Error('Choose a start and a destination.')); return; }
    if (from.lat === to.lat && from.lon === to.lon) { a.setError(new Error('The start and destination are the same place.')); return; }
    const r = await a.run(() => api.post('/routes/compare', { origin: from, destination: to, mode }));
    if (r) { setRes(r); setSel((r.options.find((o) => o.exposureRank === 1) || r.options[0]).id); }
  }
  const cur = res && res.options.find((o) => o.id === sel);
  return (
    <Page title="Route planner" icon={RouteIcon} subtitle="Compare up to three routes by estimated air exposure along the way, travel time and distance. You choose.">
      <Card>
        <div className="grid gap-5 lg:grid-cols-2">
          <div><div className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-white"><MapPin size={13} /></span>Start</div><LocationPicker value={from} onChange={setFrom} /></div>
          <div><div className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-white"><Flag size={12} /></span>Destination</div><LocationPicker value={to} onChange={setTo} autoSelect={false} /></div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-5">
          <Chips options={MODES} value={mode} onChange={setMode} />
          <Button kind="subtle" icon={ArrowDownUp} onClick={() => { setFrom(to); setTo(from); }} disabled={!from && !to}>Swap</Button>
          <Button className="sm:ml-auto" icon={RouteIcon} busy={a.busy} onClick={go}>Compare routes</Button>
        </div>
        <div className="mt-3"><ErrorNote error={a.error} /></div>
      </Card>
      {!res && <Card><Empty icon={RouteIcon} title="Find a cleaner way there">Choose a start and a destination, then compare. The route with the lowest estimated exposure is highlighted.</Empty></Card>}
      {res && (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-2">
            {res.options.map((o) => (
              <button type="button" key={o.id} onClick={() => setSel(o.id)}
                className={cx('w-full rounded-2xl border bg-white p-4 text-left shadow-soft transition', sel === o.id ? 'border-brand-400 ring-4 ring-brand-100' : 'border-slate-200 hover:border-slate-300')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold"><span className="h-3 w-3 rounded-full" style={{ background: aqiColor(o.exposureCategory) }} />Route {o.id}</span>
                  {o.exposureRank === 1 ? <Badge color="green" icon={Leaf}>Lowest exposure</Badge> : o.exposure === null ? <Badge>Exposure unknown</Badge> : null}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
                  <div><div className="flex items-center gap-1 text-xs text-slate-500"><Clock size={12} />Time</div><div className="font-semibold">{Math.round(o.durationS / 60)} min</div></div>
                  <div><div className="flex items-center gap-1 text-xs text-slate-500"><Ruler size={12} />Distance</div><div className="font-semibold">{(o.distanceM / 1000).toFixed(1)} km</div></div>
                  <div><div className="text-xs text-slate-500">Est. AQI</div><div className="font-semibold" style={{ color: aqiColor(o.exposureCategory) }}>{o.exposure ?? 'Unknown'}</div></div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{o.explanation}</p>
                <p className="mt-1 text-[11px] text-slate-400">Arrive about {fmtTime(o.arrivesAt)} · {o.coverage}% data coverage</p>
              </button>
            ))}
            <Alert>{res.note}</Alert>
          </div>
          <Card className="lg:col-span-3" padded={false}>
            <div className="p-2">
              {cur && (
                <MapContainer key={sel} bounds={cur.geometry.map(([lon, lat]) => [lat, lon])} style={{ height: 460 }} scrollWheelZoom={false}>
                  <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {res.options.filter((o) => o.id !== sel).map((o) => <Polyline key={o.id} positions={o.geometry.map(([lon, lat]) => [lat, lon])} pathOptions={{ color: '#94a3b8', weight: 4, opacity: 0.7 }} />)}
                  <Polyline positions={cur.geometry.map(([lon, lat]) => [lat, lon])} pathOptions={{ color: aqiColor(cur.exposureCategory), weight: 6 }} />
                  <CircleMarker center={[from.lat, from.lon]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#0e8470', fillOpacity: 1 }} />
                  <CircleMarker center={[to.lat, to.lon]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#0f1f2a', fillOpacity: 1 }} />
                </MapContainer>
              )}
            </div>
            <p className="px-5 pb-4 text-xs text-slate-500">Sources: {res.sources.join('; ')}.</p>
          </Card>
        </div>
      )}
    </Page>
  );
}
