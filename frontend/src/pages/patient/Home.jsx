import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/hooks';
import { AqiPill, Alert, Button, Card, Disclaimer, ErrorNote, Input, Loading, Page, Provenance, Select, Field } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';
import { AqiLine } from '../../ui/Charts';

export default function Home() {
  const { user } = useAuth();
  const [loc, setLoc] = useState(null);
  const [days, setDays] = useState(7);
  const p = loc ? qs({ lat: loc.lat, lon: loc.lon }) : null;
  const cur = useApi(p && `/aqi/current${p}`);
  const fc = useApi(p && `/aqi/forecast${p}`);
  const hist = useApi(p && `/aqi/history${p}&days=${days}`);
  const mon = useApi('/monitoring');
  const c = cur.data;
  return (
    <Page title={`Hello, ${user.fullName.split(' ')[0]}`} subtitle="Air quality where you are, what is coming, and how it has been.">
      <Card><LocationPicker value={loc} onChange={setLoc} /></Card>
      {mon.data && mon.data.state !== 'ACTIVE' && <Alert>{{ CONSENT_NEEDED: 'Personal monitoring needs your permission.', OFF: 'Personal monitoring is off.', PAUSED: 'Personal monitoring is paused.' }[mon.data.state]} <Link className="font-semibold underline" to="/monitoring">Turn it on</Link> to build your hourly exposure history and Air Story.</Alert>}
      {!loc && <Card><p className="text-sm text-slate-600">Choose a place to see its air quality.</p></Card>}
      {loc && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card title="Right now" className="lg:col-span-1">
            {cur.loading ? <Loading /> : <ErrorNote error={cur.error} />}
            {c && (
              <div className="space-y-3">
                <AqiPill aqi={c.aqi} category={c.category.name} size="lg" />
                <Provenance p={c.provenance} />
                {c.provenance.status !== 'FRESH' && <Alert kind="warn">This value is {c.provenance.status.toLowerCase()}. Treat it with caution.</Alert>}
                {c.notices && c.notices.map((n) => <Alert key={n.message} kind="warn">{n.message}</Alert>)}
                <ul className="grid grid-cols-2 gap-2 text-sm">
                  {Object.entries(c.pollutants || {}).map(([k, v]) => (
                    <li key={k} className="rounded-lg bg-slate-50 px-2 py-1.5"><div className="text-xs text-slate-500">{v.label}</div><div className="font-medium">{v.available ? `${v.value} ${v.unit}` : 'Not available'}</div></li>
                  ))}
                </ul>
                <p className="text-xs text-slate-500">Main pollutant: {c.mainPollutant || '—'} · Scale: US EPA AQI (2024). Modelled values are estimates for an area, not a measurement at your door.</p>
              </div>
            )}
          </Card>
          <Card title="Forecast (next 4 days)" className="lg:col-span-2">
            {fc.loading ? <Loading /> : <ErrorNote error={fc.error} />}
            {fc.data && (fc.data.forecast.length ? <AqiLine points={fc.data.forecast.map((f) => ({ time: f.provenance.observedAt, value: f.aqi }))} /> : <p className="text-sm text-slate-500">No forecast available right now.</p>)}
            <div className="mt-3 flex gap-2"><Link to="/planner"><Button kind="secondary">Plan an activity</Button></Link><Link to="/routes"><Button kind="secondary">Compare routes</Button></Link></div>
          </Card>
          <Card title="Recent history" className="lg:col-span-3" actions={<div className="w-32"><Select value={days} onChange={(e) => setDays(Number(e.target.value))} options={[{ value: 1, label: '24 hours' }, { value: 7, label: '7 days' }, { value: 30, label: '30 days' }]} /></div>}>
            {hist.loading ? <Loading /> : <ErrorNote error={hist.error} />}
            {hist.data && (
              <>
                <AqiLine points={hist.data.series.map((s) => ({ time: s.time, value: s.aqi }))} />
                <p className="mt-2 text-sm text-slate-700">{hist.data.summary.text}</p>
                <p className="text-xs text-slate-500">{hist.data.gaps.length} missing hour(s) shown as gaps. Source: {hist.data.source}.</p>
              </>
            )}
          </Card>
          <SaveHere loc={loc} />
        </div>
      )}
      <Disclaimer />
    </Page>
  );
}

function SaveHere({ loc }) {
  const [label, setLabel] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { setLabel(loc.label && loc.label !== 'My location' ? loc.label.split(',')[0] : ''); setMsg(''); }, [loc]);
  return (
    <Card title="Save this place" className="lg:col-span-3">
      <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); try { await api.post('/locations/saved', { label, lat: loc.lat, lon: loc.lon }); setMsg('Saved. Places are stored encrypted and only you can see them.'); } catch (err) { setMsg(err.message); } }}>
        <div className="w-60"><Field label="Name"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home, Work, Park…" required maxLength={60} /></Field></div>
        <Button type="submit" kind="secondary">Save</Button>
        {msg && <span className="text-sm text-slate-600">{msg}</span>}
      </form>
    </Card>
  );
}
