import { useState } from 'react';
import { MapContainer, Polyline, TileLayer, CircleMarker } from 'react-leaflet';
import { api } from '../../lib/api';
import { useAction } from '../../lib/hooks';
import { aqiColor, fmtTime } from '../../lib/format';
import { Alert, Badge, Button, Card, ErrorNote, Field, Page, Select } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';

export default function RoutesPage() {
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [mode, setMode] = useState('walking');
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(1);
  const a = useAction();
  async function go() {
    if (!from || !to) { a.setError(new Error('Choose a start and a destination')); return; }
    const r = await a.run(() => api.post('/routes/compare', { origin: from, destination: to, mode }));
    if (r) { setRes(r); setSel((r.options.find((o) => o.exposureRank === 1) || r.options[0]).id); }
  }
  const cur = res && res.options.find((o) => o.id === sel);
  return (
    <Page title="Route planner" subtitle="Compare up to three routes by estimated air exposure along the way, travel time and distance. You choose.">
      <Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <div><div className="mb-1 text-sm font-medium">Start</div><LocationPicker value={from} onChange={setFrom} /></div>
          <div><div className="mb-1 text-sm font-medium">Destination</div><LocationPicker value={to} onChange={setTo} /></div>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="w-40"><Field label="Travel by"><Select value={mode} onChange={(e) => setMode(e.target.value)} options={['walking', 'cycling', 'driving']} /></Field></div>
          <Button busy={a.busy} onClick={go}>Compare routes</Button>
        </div>
        <div className="mt-2"><ErrorNote error={a.error} /></div>
      </Card>
      {res && (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="space-y-3 lg:col-span-2">
            {res.options.map((o) => (
              <button type="button" key={o.id} onClick={() => setSel(o.id)} className={`w-full rounded-2xl border p-4 text-left ${sel === o.id ? 'border-brand-500 bg-brand-50' : 'border-slate-200 bg-white'}`}>
                <div className="flex items-center justify-between"><span className="font-semibold">Route {o.id}</span>{o.exposureRank === 1 ? <Badge color="green">lowest exposure</Badge> : o.exposure === null ? <Badge>exposure unknown</Badge> : null}</div>
                <div className="mt-1 text-sm">{Math.round(o.durationS / 60)} min · {(o.distanceM / 1000).toFixed(1)} km · arrive {fmtTime(o.arrivesAt)}</div>
                <div className="mt-1 text-sm">Est. AQI along the way: <b style={{ color: aqiColor(o.exposureCategory) }}>{o.exposure ?? 'Unknown'}</b> <span className="text-xs text-slate-500">({o.coverage}% data coverage)</span></div>
                <p className="mt-1 text-xs text-slate-600">{o.explanation}</p>
              </button>
            ))}
            <Alert>{res.note}</Alert>
          </div>
          <Card className="lg:col-span-3">
            {cur && (
              <MapContainer key={sel} bounds={cur.geometry.map(([lon, lat]) => [lat, lon])} style={{ height: 420 }} scrollWheelZoom={false}>
                <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {res.options.filter((o) => o.id !== sel).map((o) => <Polyline key={o.id} positions={o.geometry.map(([lon, lat]) => [lat, lon])} pathOptions={{ color: '#94a3b8', weight: 4 }} />)}
                <Polyline positions={cur.geometry.map(([lon, lat]) => [lat, lon])} pathOptions={{ color: aqiColor(cur.exposureCategory), weight: 6 }} />
                <CircleMarker center={[from.lat, from.lon]} radius={7} pathOptions={{ color: '#0e7c6b' }} />
                <CircleMarker center={[to.lat, to.lon]} radius={7} pathOptions={{ color: '#12212b' }} />
              </MapContainer>
            )}
            <p className="mt-2 text-xs text-slate-500">Sources: {res.sources.join('; ')}.</p>
          </Card>
        </div>
      )}
    </Page>
  );
}
