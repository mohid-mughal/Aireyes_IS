import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bike, CalendarClock, CalendarX2, Check, ChevronDown, Clock, Dumbbell, Footprints, MapPin, Plus, ShoppingBag, Sparkles, Trash2, Trophy, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { catOf, fmt, toLocalInput } from '../../lib/format';
import { Alert, AqiPill, Badge, Button, Card, Chips, Confirm, Empty, ErrorNote, Field, Input, Page, cx } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';

const PRESETS = [
  { value: 'Walk', label: 'Walk', icon: Footprints, min: 45 },
  { value: 'Run', label: 'Run', icon: Trophy, min: 30 },
  { value: 'Cycling', label: 'Cycling', icon: Bike, min: 60 },
  { value: 'Outdoor sport', label: 'Outdoor sport', icon: Dumbbell, min: 90 },
  { value: 'Errands', label: 'Errands', icon: ShoppingBag, min: 60 },
];
const STATUS = { PLANNED: ['Planned', 'green'], DRAFT: ['Not scheduled', 'slate'], CANCELLED: ['Cancelled', 'slate'], DONE: ['Done', 'blue'] };

export default function Planner() {
  const data = useApi('/plans');
  // FR8: arriving from an Assistant answer carries the same place and time; the user reviews them before anything is saved
  const carried = useLocation().state;
  const fromA = carried && carried.fromAssistant ? carried : null;
  const [loc, setLoc] = useState(fromA ? fromA.place : null);
  const now = new Date();
  const [f, setF] = useState({ title: '', durationMin: 45, earliestStart: fromA ? fromA.earliestStart : toLocalInput(now), latestEnd: fromA ? fromA.latestEnd : toLocalInput(new Date(now.getTime() + 2 * 86400_000)), venueOpen: '', venueClose: '' });
  const [more, setMore] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const [windows, setWindows] = useState({});
  const [fx, setFx] = useState({ title: '', startAt: '', endAt: '' });
  const a = useAction(); const b = useAction();
  async function create(e) {
    e.preventDefault();
    if (!loc) { a.setError(new Error('Choose where the activity happens.')); return; }
    const body = { title: f.title, destination: loc.label, lat: loc.lat, lon: loc.lon, durationMin: Number(f.durationMin), earliestStart: new Date(f.earliestStart).toISOString(), latestEnd: new Date(f.latestEnd).toISOString() };
    if (f.venueOpen && f.venueClose) { body.venueOpen = f.venueOpen; body.venueClose = f.venueClose; }
    const r = await a.run(() => api.post('/plans/activities', body));
    if (r) { await find(r.id); data.reload(); setF({ ...f, title: '' }); }
  }
  async function find(id) {
    const r = await a.run(() => api.post(`/plans/activities/${id}/windows`));
    if (r) setWindows((w) => ({ ...w, [id]: r }));
  }
  const acts = (data.data && data.data.activities) || [];
  const closed = (x) => x.status === 'CANCELLED' || x.status === 'DONE';
  const current = acts.filter((x) => !closed(x));
  const past = acts.filter(closed);
  return (
    <Page title="Activity planner" icon={CalendarClock} subtitle="Tell AirEyes what you want to do, and it suggests the times with the cleanest forecast air that fit your schedule.">
      {fromA && <Alert kind="info" title="Carried over from your Assistant answer">Place: <b>{fromA.place && fromA.place.label}</b>. Time: <b>{fromA.windowText}</b>. Check them, choose what you want to do, then tap "Find the best times". Nothing is saved until you choose a time.</Alert>}
      <div className="grid gap-5 lg:grid-cols-5">
        <Card icon={Plus} title="Plan something new" className="lg:col-span-3">
          <form onSubmit={create} className="space-y-5">
            <Field group label="What do you want to do?">
              <div className="space-y-2.5">
                <Chips size="sm" options={PRESETS} value={f.title} onChange={(v) => { const p = PRESETS.find((x) => x.value === v); setF({ ...f, title: v, durationMin: p.min }); }} />
                <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Or type your own, for example: evening walk in the park" required maxLength={120} />
              </div>
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="How long (minutes)"><Input type="number" min={5} max={720} value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })} required /></Field>
              <Field label="Earliest start"><Input type="datetime-local" value={f.earliestStart} onChange={(e) => setF({ ...f, earliestStart: e.target.value })} required /></Field>
              <Field label="Finish by"><Input type="datetime-local" value={f.latestEnd} onChange={(e) => setF({ ...f, latestEnd: e.target.value })} required /></Field>
            </div>
            <button type="button" onClick={() => setMore(!more)} className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"><ChevronDown size={15} className={cx('transition', more && 'rotate-180')} />Venue opening hours (optional)</button>
            {more && <div className="grid max-w-sm grid-cols-2 gap-3"><Field label="Opens"><Input type="time" value={f.venueOpen} onChange={(e) => setF({ ...f, venueOpen: e.target.value })} /></Field><Field label="Closes"><Input type="time" value={f.venueClose} onChange={(e) => setF({ ...f, venueClose: e.target.value })} /></Field></div>}
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-slate-700"><MapPin size={14} />Where</div>
              <LocationPicker value={loc} onChange={setLoc} />
            </div>
            <ErrorNote error={a.error} />
            <Button type="submit" size="lg" icon={Sparkles} busy={a.busy}>Find the best times</Button>
          </form>
        </Card>
        <Card icon={CalendarX2} title="When you are busy" description="Suggestions never overlap these." className="lg:col-span-2 lg:self-start">
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await b.run(() => api.post('/plans/fixed-events', { title: fx.title, startAt: new Date(fx.startAt).toISOString(), endAt: new Date(fx.endAt).toISOString() }))) { setFx({ title: '', startAt: '', endAt: '' }); data.reload(); } }}>
            <Field label="What"><Input value={fx.title} onChange={(e) => setFx({ ...fx, title: e.target.value })} placeholder="Work, class, appointment…" required /></Field>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Field label="From"><Input type="datetime-local" value={fx.startAt} onChange={(e) => setFx({ ...fx, startAt: e.target.value })} required /></Field>
              <Field label="To"><Input type="datetime-local" value={fx.endAt} min={fx.startAt} onChange={(e) => setFx({ ...fx, endAt: e.target.value })} required /></Field>
            </div>
            <ErrorNote error={b.error} />
            <Button type="submit" kind="secondary" icon={Plus} busy={b.busy}>Add busy time</Button>
          </form>
          {data.data && data.data.fixedEvents.length > 0 && (
            <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4">
              {data.data.fixedEvents.map((x) => (
                <li key={x.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <Clock size={15} className="shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{x.title}</div><div className="text-xs text-slate-500">{fmt(x.start_at)} to {fmt(x.end_at)}</div></div>
                  <Confirm size="sm" kind="subtle" icon={Trash2} text="Remove?" onConfirm={async () => { await api.del(`/plans/fixed-events/${x.id}`); data.reload(); }} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Your activities</h2>{past.length > 0 && <Button kind="subtle" size="sm" onClick={() => setShowPast(!showPast)}>{showPast ? 'Hide' : 'Show'} finished ({past.length})</Button>}</div>
      {data.data && !current.length && <Card><Empty icon={CalendarClock} title="Nothing planned yet">Add an activity above and AirEyes will suggest the cleanest times for it.</Empty></Card>}
      {[...current, ...(showPast ? past : [])].map((act) => {
        const w = windows[act.id]; const [sl, sc] = STATUS[act.status] || [act.status.toLowerCase(), 'slate'];
        return (
          <Card key={act.id} icon={CalendarClock} title={act.title} description={`${act.duration_min} min · between ${fmt(act.earliest_start)} and ${fmt(act.latest_end)}`}
            actions={<><Badge color={sc}>{sl}</Badge>{act.status === 'PLANNED' && <Button kind="soft" size="sm" icon={Check} onClick={async () => { await api.post(`/plans/activities/${act.id}/status`, { status: 'DONE' }); data.reload(); }}>Mark done</Button>}{!closed(act) && <><Button kind="secondary" size="sm" icon={Sparkles} onClick={() => find(act.id)}>Suggest times</Button><Button kind="subtle" size="sm" icon={X} onClick={async () => { await api.post(`/plans/activities/${act.id}/status`, { status: 'CANCELLED' }); data.reload(); }}>Cancel</Button></>}</>}>
            {act.chosen_start && <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900"><Check size={16} className="text-emerald-600" />Planned for <b>{fmt(act.chosen_start)}</b>{act.chosen_aqi !== null && act.chosen_aqi !== undefined && <> · forecast AQI about {act.chosen_aqi}</>}</div>}
            {w && (w.status === 'OK' ? (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {w.windows.map((x) => (
                  <li key={x.start} className={cx('flex flex-col rounded-xl border p-4 transition', x.rank === 1 ? 'border-brand-200 bg-brand-50/50' : 'border-slate-200')}>
                    <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-500">{x.rank === 1 ? 'Best option' : `Option ${x.rank}`}</span><AqiPill aqi={x.meanAqi} category={catOf(x.meanAqi)} /></div>
                    <div className="mt-2 font-semibold text-ink">{fmt(x.start)}</div>
                    <p className="mt-1 flex-1 text-xs leading-relaxed text-slate-600">{x.explanation}</p>
                    <Button className="mt-3" kind={x.rank === 1 ? 'primary' : 'secondary'} size="sm" icon={Check} onClick={async () => { await a.run(() => api.post(`/plans/activities/${act.id}/confirm`, { start: x.start })); data.reload(); }}>Choose this time</Button>
                  </li>
                ))}
              </ul>
            ) : <div className="mt-3"><Alert kind="warn">{w.reason}</Alert></div>)}
            {w && <p className="mt-3 text-xs text-slate-500">Source: {w.source}. Forecasts can change, and we will tell you if it gets much worse.</p>}
          </Card>
        );
      })}
    </Page>
  );
}
