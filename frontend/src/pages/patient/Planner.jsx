import { useState } from 'react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { fmt, toLocalInput } from '../../lib/format';
import { Alert, AqiPill, Badge, Button, Card, Confirm, ErrorNote, Field, Input, Page } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';
import { catOf } from '../../lib/format';

export default function Planner() {
  const data = useApi('/plans');
  const [loc, setLoc] = useState(null);
  const now = new Date();
  const [f, setF] = useState({ title: '', durationMin: 45, earliestStart: toLocalInput(now), latestEnd: toLocalInput(new Date(now.getTime() + 2 * 86400_000)), venueOpen: '', venueClose: '' });
  const [windows, setWindows] = useState({});
  const [fx, setFx] = useState({ title: '', startAt: '', endAt: '' });
  const a = useAction();
  async function create(e) {
    e.preventDefault();
    if (!loc) { a.setError(new Error('Choose where the activity happens')); return; }
    const body = { title: f.title, destination: loc.label, lat: loc.lat, lon: loc.lon, durationMin: Number(f.durationMin), earliestStart: new Date(f.earliestStart).toISOString(), latestEnd: new Date(f.latestEnd).toISOString() };
    if (f.venueOpen && f.venueClose) { body.venueOpen = f.venueOpen; body.venueClose = f.venueClose; }
    const r = await a.run(() => api.post('/plans/activities', body));
    if (r) { await find(r.id); data.reload(); setF({ ...f, title: '' }); }
  }
  async function find(id) {
    const r = await a.run(() => api.post(`/plans/activities/${id}/windows`));
    if (r) setWindows((w) => ({ ...w, [id]: r }));
  }
  return (
    <Page title="Activity planner" subtitle="Tell AirEyes what you want to do, and it suggests the times with the cleanest forecast air that fit your schedule.">
      <Card title="New activity">
        <form onSubmit={create} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Activity"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Evening walk" required maxLength={120} /></Field>
            <Field label="Duration (minutes)"><Input type="number" min={5} max={720} value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })} required /></Field>
            <div />
            <Field label="Earliest start"><Input type="datetime-local" value={f.earliestStart} onChange={(e) => setF({ ...f, earliestStart: e.target.value })} required /></Field>
            <Field label="Finish by"><Input type="datetime-local" value={f.latestEnd} onChange={(e) => setF({ ...f, latestEnd: e.target.value })} required /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="Opens"><Input type="time" value={f.venueOpen} onChange={(e) => setF({ ...f, venueOpen: e.target.value })} /></Field><Field label="Closes"><Input type="time" value={f.venueClose} onChange={(e) => setF({ ...f, venueClose: e.target.value })} /></Field></div>
          </div>
          <LocationPicker value={loc} onChange={setLoc} />
          <ErrorNote error={a.error} />
          <Button type="submit" busy={a.busy}>Find the best times</Button>
        </form>
      </Card>
      {data.data && data.data.activities.map((act) => (
        <Card key={act.id} title={act.title} actions={<><Badge color={act.status === 'PLANNED' ? 'green' : 'slate'}>{act.status.toLowerCase()}</Badge><Button kind="secondary" onClick={() => find(act.id)}>Suggest times</Button><Button kind="ghost" onClick={async () => { await api.post(`/plans/activities/${act.id}/status`, { status: 'CANCELLED' }); data.reload(); }}>Cancel</Button></>}>
          <p className="text-sm text-slate-600">{act.duration_min} min · between {fmt(act.earliest_start)} and {fmt(act.latest_end)}{act.chosen_start && <> · planned for <b>{fmt(act.chosen_start)}</b> (AQI about {act.chosen_aqi})</>}</p>
          {windows[act.id] && (windows[act.id].status === 'OK' ? (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {windows[act.id].windows.map((w) => (
                <li key={w.start} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center justify-between"><span className="font-medium">#{w.rank} · {fmt(w.start)}</span><AqiPill aqi={w.meanAqi} category={catOf(w.meanAqi)} /></div>
                  <p className="mt-1 text-xs text-slate-600">{w.explanation}</p>
                  <Button className="mt-2" kind="secondary" onClick={async () => { await a.run(() => api.post(`/plans/activities/${act.id}/confirm`, { start: w.start })); data.reload(); }}>Choose this time</Button>
                </li>
              ))}
            </ul>
          ) : <Alert kind="warn">{windows[act.id].reason}</Alert>)}
          {windows[act.id] && <p className="mt-2 text-xs text-slate-500">Source: {windows[act.id].source}. Forecasts can change; we will tell you if it gets much worse.</p>}
        </Card>
      ))}
      <Card title="Fixed commitments" >
        <p className="mb-2 text-sm text-slate-600">Times you are busy. Suggestions never overlap them.</p>
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); await a.run(() => api.post('/plans/fixed-events', { title: fx.title, startAt: new Date(fx.startAt).toISOString(), endAt: new Date(fx.endAt).toISOString() })); setFx({ title: '', startAt: '', endAt: '' }); data.reload(); }}>
          <Field label="What"><Input value={fx.title} onChange={(e) => setFx({ ...fx, title: e.target.value })} required /></Field>
          <Field label="From"><Input type="datetime-local" value={fx.startAt} onChange={(e) => setFx({ ...fx, startAt: e.target.value })} required /></Field>
          <Field label="To"><Input type="datetime-local" value={fx.endAt} onChange={(e) => setFx({ ...fx, endAt: e.target.value })} required /></Field>
          <Button type="submit" kind="secondary">Add</Button>
        </form>
        <ul className="mt-3 space-y-1 text-sm">{data.data && data.data.fixedEvents.map((x) => <li key={x.id} className="flex items-center gap-2">{x.title}: {fmt(x.start_at)} – {fmt(x.end_at)} <Confirm text="Remove?" onConfirm={async () => { await api.del(`/plans/fixed-events/${x.id}`); data.reload(); }}>Remove</Confirm></li>)}</ul>
      </Card>
    </Page>
  );
}
