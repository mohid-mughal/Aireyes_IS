import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowRight, Bookmark, CalendarClock, ChartLine, Check, CircleCheck, Clock, FileText, HeartPulse, KeyRound, MapPin, NotebookPen,
  Route, Sparkles, Stethoscope, Sun, Trash2, Wind, X,
} from 'lucide-react';
import { api, qs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/hooks';
import { aqiColor, bestWindow, catOf, fmtTime, greeting, guidanceFor } from '../../lib/format';
import { AqiGauge, AqiPill, Alert, Button, Card, Disclaimer, Empty, ErrorNote, Field, IconTile, Input, Page, Provenance, Skeleton, Tabs, cx } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';
import { AqiLine } from '../../ui/Charts';
import { Breeze } from '../../ui/Illustrations';
import { getLastPlace, setLastPlace } from '../../hci/places';
import { PresetBar } from '../../hci/ui';

const DISMISS_KEY = 'aireyes.onboarding.dismissed';
const readDismissed = () => { try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } };

export default function Home() {
  const { user } = useAuth();
  // Good Defaults (FR10): open on the last place used, or the first saved place
  const [loc, setLocState] = useState(() => getLastPlace(user.id));
  const setLoc = (p) => { setLocState(p); setLastPlace(user.id, p); };
  const [days, setDays] = useState('7');
  const [savedVersion, setSavedVersion] = useState(0);
  const p = loc ? qs({ lat: loc.lat, lon: loc.lon }) : null;
  const cur = useApi(p && `/aqi/current${p}`);
  const fc = useApi(p && `/aqi/forecast${p}`);
  const hist = useApi(p && `/aqi/history${p}&days=${days}`);
  const c = cur.data;
  const fcPoints = useMemo(() => (fc.data ? fc.data.forecast.map((f) => ({ time: f.provenance.observedAt, value: f.aqi })) : []), [fc.data]);
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <Page title={`${greeting()}, ${user.fullName.split(' ')[0]}`} subtitle={`${today}. Here is the air around you, what is coming, and what to do next.`}
      actions={<><Link to="/assistant"><Button kind="secondary" icon={Sparkles}>Ask the assistant</Button></Link><Link to="/journal"><Button icon={NotebookPen}>Log a symptom</Button></Link></>}>
      <AskCard loc={loc} />
      <MonitoringExplainer />
      <GettingStarted savedVersion={savedVersion} />
      <Card icon={MapPin} title="Where are you?" description={loc ? `Showing ${loc.label || 'your place'}. Type to change it.` : 'Pick a saved place, a city, or use your location.'}>
        <LocationPicker value={loc} onChange={setLoc} savedVersion={savedVersion} />
      </Card>
      {!loc && (
        <Card><Empty icon={Wind} title="Choose a place to begin">Pick a city above or use your location. You will see the air quality now, the forecast and the best time to go outside.</Empty></Card>
      )}
      {loc && (
        <>
          <div className="grid gap-5 lg:grid-cols-5">
            <NowCard cur={cur} c={c} className="lg:col-span-3" />
            <div className="space-y-5 lg:col-span-2">
              <BestTime fc={fc} points={fcPoints} />
              <Pollutants c={c} loading={cur.loading} />
            </div>
          </div>
          <Card icon={ChartLine} title="Forecast" description="Next four days, hourly" actions={<Link to="/planner"><Button kind="ghost" size="sm" icon={CalendarClock}>Plan an activity</Button></Link>}>
            {fc.loading ? <Skeleton className="h-60" /> : <ErrorNote error={fc.error} />}
            {fc.data && (fcPoints.length ? <><ForecastDays points={fcPoints} /><div className="mt-4"><AqiLine points={fcPoints} /></div></> : <Empty>No forecast is available for this place right now.</Empty>)}
          </Card>
          <QuickActions />
          <Card icon={Clock} title="Recent history" description="Modelled air quality for this place" actions={<Tabs value={days} onChange={setDays} tabs={[{ value: '1', label: '24 h' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }]} />}>
            {hist.loading ? <Skeleton className="h-60" /> : <ErrorNote error={hist.error} />}
            {hist.data && (
              <>
                <AqiLine points={hist.data.series.map((s) => ({ time: s.time, value: s.aqi }))} />
                <p className="mt-3 text-sm leading-relaxed text-slate-700">{hist.data.summary.text}</p>
                <p className="mt-1 text-xs text-slate-500">{hist.data.gaps.length ? `${hist.data.gaps.length} missing hour${hist.data.gaps.length === 1 ? ' is' : 's are'} shown as gaps, never as clean air.` : 'No missing hours.'} Source: {hist.data.source}.</p>
              </>
            )}
          </Card>
          <SavedPlaces loc={loc} onChanged={() => setSavedVersion((v) => v + 1)} version={savedVersion} />
        </>
      )}
      <Disclaimer />
    </Page>
  );
}

/** Ask from Home (UR1): one tap on a preset gives an answer on the Assistant screen. */
function AskCard({ loc }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  return (
    <section className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5 shadow-soft animate-rise" aria-labelledby="ask-home">
      <h2 id="ask-home" className="flex items-center gap-2 text-lg font-semibold text-ink"><Sparkles size={20} className="text-brand-700" aria-hidden />Ask AirEyes about the air</h2>
      <p className="mt-0.5 text-base text-slate-700">Tap a quick question{loc ? <> for <b>{loc.label}</b></> : ''}, or type your own.</p>
      <div className="mt-3"><PresetBar onPick={(p) => nav('/assistant', { state: { preset: p.id, place: loc || undefined } })} /></div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); nav('/assistant', { state: { question: q.trim() || undefined, place: loc || undefined } }); }}>
        <label htmlFor="home-ask" className="sr-only">Your question</label>
        <input id="home-ask" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: is it okay to walk at 8?" maxLength={1000}
          className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-base placeholder:text-slate-500 focus:border-brand-500 focus:ring-4 focus:ring-brand-100 focus:outline-none" />
        <Button type="submit" size="lg">Ask</Button>
      </form>
    </section>
  );
}

const MON_KEY = 'aireyes.monitoringExplainer.dismissed';
/** F9, FR11: say what personal monitoring collects, why, and how to turn it off, before asking for permission. */
function MonitoringExplainer() {
  const mon = useApi('/monitoring');
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(MON_KEY) === '1'; } catch { return false; } });
  if (hidden || !mon.data || mon.data.state === 'ACTIVE' || mon.data.state === 'PAUSED') return null;
  const hide = () => { setHidden(true); try { localStorage.setItem(MON_KEY, '1'); } catch { /* ignore */ } };
  return (
    <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-5 animate-rise" aria-labelledby="mon-ex">
      <div className="flex flex-wrap items-start gap-3">
        <Activity size={22} className="mt-0.5 text-sky-700" aria-hidden />
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="mon-ex" className="text-lg font-semibold text-ink">Personal monitoring is off</h2>
          <dl className="mt-2 grid gap-2 text-base text-slate-800 sm:grid-cols-3">
            <div><dt className="font-semibold">What it collects</dt><dd>Once an hour, while AirEyes is open, the modelled air quality at your approximate location.</dd></div>
            <div><dt className="font-semibold">Why</dt><dd>So your Air Story can show the air you breathed when symptoms happened.</dd></div>
            <div><dt className="font-semibold">How to stop</dt><dd>Pause, delete or turn it off at any time in Personal monitoring or Privacy &amp; data.</dd></div>
          </dl>
          <p className="mt-2 text-sm text-slate-600">Everything else, including the Assistant, works without it.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/monitoring"><Button size="lg" icon={Activity}>Review and turn on</Button></Link>
            <Button kind="secondary" size="lg" onClick={hide}>Not now</Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function NowCard({ cur, c, className }) {
  const name = c ? c.category.name : 'Unavailable';
  const g = guidanceFor(name);
  const col = aqiColor(name);
  return (
    <section className={cx('relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft animate-rise', className)}>
      <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full opacity-[0.12] blur-2xl" style={{ background: col }} />
      <Breeze className="pointer-events-none absolute right-0 bottom-0 w-72 text-brand-500" />
      <div className="relative">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-slate-500"><Sun size={16} className="text-amber-500" />Right now</div>
        {cur.loading && <div className="flex items-center gap-6"><Skeleton className="h-28 w-48" /><div className="flex-1 space-y-2"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-full" /></div></div>}
        <ErrorNote error={cur.error} />
        {c && (
          <>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
              <AqiGauge aqi={c.aqi} category={name} size={210} />
              <div className="min-w-0 flex-1 basis-56">
                <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold" style={{ background: `${col}17`, color: col }}><span className="h-2 w-2 rounded-full" style={{ background: col }} />{name}</span>
                <h2 className="mt-3 text-xl font-semibold tracking-tight text-ink">{g.headline}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{g.tip}</p>
                {c.mainPollutant && c.pollutants[c.mainPollutant] && <p className="mt-2 text-xs text-slate-500">Main pollutant: <b className="font-semibold text-slate-700">{c.pollutants[c.mainPollutant].label}</b></p>}
              </div>
            </div>
            <div className="mt-4 space-y-2">
              {c.provenance.status !== 'FRESH' && <Alert kind="warn">This value is {c.provenance.status.toLowerCase()}. Treat it with caution.</Alert>}
              {c.notices && c.notices.map((n) => <Alert key={n.message} kind="warn">{n.message}</Alert>)}
              <Provenance p={c.provenance} />
              <p className="text-xs text-slate-400">US EPA AQI (2024). Modelled values are estimates for an area, not a measurement at your door.</p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Pollutants({ c, loading }) {
  return (
    <Card icon={Wind} title="Pollutants">
      {loading && <div className="grid grid-cols-3 gap-2">{[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-14" />)}</div>}
      {c && (
        <ul className="grid grid-cols-3 gap-2">
          {Object.entries(c.pollutants || {}).filter(([k]) => k !== 'nh3').map(([k, v]) => (
            <li key={k} className={cx('rounded-xl border px-2.5 py-2', k === c.mainPollutant ? 'border-brand-200 bg-brand-50/60' : 'border-slate-100 bg-slate-50/60')}>
              <div className="text-[11px] font-semibold text-slate-500">{v.label}</div>
              <div className="mt-0.5 text-sm font-semibold text-ink tabular-nums">{v.available ? Math.round(v.value) : '—'}<span className="ml-0.5 text-[10px] font-normal text-slate-400">{v.available ? v.unit : ''}</span></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function BestTime({ fc, points }) {
  const best = useMemo(() => bestWindow(points, 2, 24), [points]);
  return (
    <section className="rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 to-white p-5 shadow-soft animate-rise">
      <div className="flex items-center gap-2 text-sm font-semibold text-brand-800"><Sparkles size={16} />Best time outdoors in the next 24 h</div>
      {fc.loading && <Skeleton className="mt-3 h-10" />}
      {best ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-2xl font-semibold tracking-tight text-ink">{fmtTime(best.start)}</div>
            <div className="text-xs text-slate-500">{new Date(best.start).toLocaleDateString(undefined, { weekday: 'long' })} · two-hour window</div>
          </div>
          <AqiPill aqi={best.mean} category={catOf(best.mean)} />
        </div>
      ) : !fc.loading && <p className="mt-2 text-sm text-slate-500">No forecast to compare yet.</p>}
      <Link to="/planner" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">Plan around it <ArrowRight size={14} /></Link>
    </section>
  );
}

function ForecastDays({ points }) {
  const days = useMemo(() => {
    const m = new Map();
    points.forEach((p) => {
      if (p.value === null) return;
      const k = new Date(p.time).toDateString();
      const d = m.get(k) || { time: p.time, max: 0, min: 999, sum: 0, n: 0 };
      d.max = Math.max(d.max, p.value); d.min = Math.min(d.min, p.value); d.sum += p.value; d.n += 1; m.set(k, d);
    });
    return [...m.values()].slice(0, 5);
  }, [points]);
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {days.map((d, i) => {
        const avg = Math.round(d.sum / d.n); const col = aqiColor(catOf(avg));
        return (
          <div key={d.time} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
            <div className="text-xs font-semibold text-slate-500">{i === 0 ? 'Today' : new Date(d.time).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</div>
            <div className="mt-1 flex items-baseline gap-1.5"><span className="text-lg font-semibold tabular-nums" style={{ color: col }}>{avg}</span><span className="text-[11px] text-slate-400">avg</span></div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200/70"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (avg / 200) * 100)}%`, background: col }} /></div>
            <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">{d.min} to {d.max}</div>
          </div>
        );
      })}
    </div>
  );
}

const ACTIONS = [
  ['/planner', 'Plan an activity', 'Find the cleanest hours', CalendarClock, 'brand'],
  ['/routes', 'Compare routes', 'Lower exposure on the way', Route, 'sky'],
  ['/story', 'See my Air Story', 'Exposure and symptoms together', ChartLine, 'violet'],
  ['/reports', 'Prepare for a visit', 'Build a doctor report', FileText, 'amber'],
];

function QuickActions() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {ACTIONS.map(([to, t, d, icon, tone]) => (
        <Link key={to} to={to} className="group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-soft transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift">
          <IconTile icon={icon} tone={tone} />
          <div className="min-w-0 flex-1"><div className="text-sm font-semibold text-ink">{t}</div><div className="truncate text-xs text-slate-500">{d}</div></div>
          <ArrowRight size={16} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
        </Link>
      ))}
    </div>
  );
}

function GettingStarted({ savedVersion }) {
  const { user } = useAuth();
  const [hidden, setHidden] = useState(readDismissed);
  const saved = useApi(hidden ? null : '/locations/saved', [savedVersion]);
  const prof = useApi(hidden ? null : '/profile');
  const mon = useApi(hidden ? null : '/monitoring');
  const jr = useApi(hidden ? null : '/journal/entries');
  const links = useApi(hidden ? null : '/links');
  if (hidden) return null;
  const ready = saved.data && prof.data && mon.data && jr.data && links.data;
  if (!ready) return null;
  const pf = prof.data.profile;
  const steps = [
    ['Save a place you visit often', 'Home, work or school', !!saved.data.locations.length, null, Bookmark],
    ['Complete your health profile', 'Triggers and your action plan', !!(pf.ageGroup || pf.entries.length || pf.actionPlan), '/profile', HeartPulse],
    ['Turn on personal monitoring', 'Builds your hourly exposure history', mon.data.state === 'ACTIVE', '/monitoring', Activity],
    ['Log your first symptom', 'Spot patterns with the air', !!jr.data.entries.length, '/journal', NotebookPen],
    ['Connect your doctor', 'Share only what you choose', links.data.links.some((l) => l.status === 'ACTIVE'), '/doctors', Stethoscope],
    ['Turn on two-step verification', 'Protect your health data', !!user.mfaEnabled, '/security', KeyRound],
  ];
  const done = steps.filter((s) => s[2]).length;
  if (done === steps.length) return null;
  const dismiss = () => { setHidden(true); try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* storage unavailable */ } };
  return (
    <Card icon={CircleCheck} title="Get the most out of AirEyes" description={`${done} of ${steps.length} steps done`}
      actions={<Button kind="subtle" size="sm" icon={X} onClick={dismiss}>Hide</Button>}>
      <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map(([t, d, ok, to, Icon]) => {
          const inner = (
            <>
              <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', ok ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500')}>{ok ? <Check size={16} strokeWidth={3} /> : <Icon size={16} />}</span>
              <span className="min-w-0"><span className={cx('block text-sm font-medium', ok ? 'text-slate-500 line-through' : 'text-ink')}>{t}</span><span className="block truncate text-xs text-slate-500">{d}</span></span>
            </>
          );
          return (
            <li key={t}>
              {to && !ok ? <Link to={to} className="flex items-center gap-3 rounded-xl border border-slate-100 p-2.5 transition hover:border-brand-200 hover:bg-brand-50/40">{inner}</Link>
                : <div className="flex items-center gap-3 rounded-xl border border-slate-100 p-2.5">{inner}</div>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function SavedPlaces({ loc, onChanged, version }) {
  const list = useApi('/locations/saved', [version]);
  const [label, setLabel] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setLabel(loc.label && loc.label !== 'My location' ? loc.label.split(',')[0] : ''); setMsg(null); }, [loc]);
  const locs = (list.data && list.data.locations) || [];
  const already = locs.some((l) => Number(l.lat) === Number(loc.lat) && Number(l.lon) === Number(loc.lon));
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { await api.post('/locations/saved', { label, lat: loc.lat, lon: loc.lon }); setMsg({ ok: true, t: 'Saved. Places are stored encrypted and only you can see them.' }); onChanged(); } catch (err) { setMsg({ ok: false, t: err.message }); } finally { setBusy(false); }
  }
  async function remove(id) {
    try { await api.del(`/locations/saved/${id}`); onChanged(); } catch (err) { setMsg({ ok: false, t: err.message }); }
  }
  return (
    <Card icon={Bookmark} title="Saved places" description="Switch quickly between places you care about. Stored encrypted.">
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          {!locs.length ? <Empty>No saved places yet.</Empty> : (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
              {locs.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                  <MapPin size={16} className="text-brand-600" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{l.label}</span>
                  <button type="button" onClick={() => remove(l.id)} aria-label={`Remove ${l.label}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <form className="space-y-3" onSubmit={save}>
          <Field label={`Save "${loc.label || 'this place'}" as`}><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Home, Work, Park…" required maxLength={60} /></Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" kind="secondary" icon={Bookmark} busy={busy} disabled={already}>{already ? 'Already saved' : 'Save place'}</Button>
            {msg && <span className={cx('text-sm', msg.ok ? 'text-emerald-700' : 'text-rose-600')}>{msg.t}</span>}
          </div>
        </form>
      </div>
    </Card>
  );
}

