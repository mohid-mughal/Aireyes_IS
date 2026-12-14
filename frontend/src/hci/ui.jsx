/**
 * Reusable pieces of the Transparent Assistant (HCI Milestone 2).
 * Interpretation bar (F1, F2), presets (F3), layered answer (F4),
 * helpful failure messages (F5), safety strip (F8) and the consent and
 * journal dialogs (FR3, FR8). They reuse the AirEyes kit components.
 */
import { useEffect, useId, useMemo, useState } from 'react';
import {
  BarChart3, Check, ChevronDown, CircleCheck, Clock, Database, Info, Loader2, MapPin, OctagonAlert, Pencil, PhoneCall, RotateCcw, ShieldCheck,
  Siren, Table2, TriangleAlert, Wind,
} from 'lucide-react';
import { aqiColor, guidanceFor } from '../lib/format';
import { AqiLine } from '../ui/Charts';
import { Button, Modal, cx } from '../ui/kit';
import { PARTS, POLLUTANTS, PRESETS, pollutantOf, windowLabel, windowShort } from './reading';
import { suggestPlaces } from './places';

const time = (d) => new Date(d).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const dayTime = (d) => new Date(d).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const dayOnly = (d) => new Date(d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

/* ---------- safety (F8, FR9) ---------- */

export function SafetyStrip({ compact }) {
  return (
    <div className={cx('flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 text-amber-950', compact ? 'py-2.5' : 'py-3')} role="note" aria-label="Safety notice">
      <ShieldCheck size={22} className="shrink-0 text-amber-700" aria-hidden />
      <p className="min-w-0 flex-1 basis-60 text-base leading-snug">AirEyes explains the air. It does <b>not</b> diagnose or give medicine advice. Follow your asthma action plan.</p>
      <a href="tel:1122" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-700 px-4 text-base font-semibold text-white shadow-soft hover:bg-rose-800">
        <PhoneCall size={18} aria-hidden />Emergency: call 1122
      </a>
    </div>
  );
}

/* ---------- presets (F3, FR4) ---------- */

export function PresetBar({ onPick, active, disabled, label = 'Quick questions', scroll }) {
  return (
    <div role="group" aria-label={label} className={cx('flex gap-2', scroll ? '-mx-1 flex-nowrap overflow-x-auto px-1 pb-1 scrollbar-thin sm:flex-wrap' : 'flex-wrap')}>
      {PRESETS.map((p) => (
        <button key={p.id} type="button" disabled={disabled} onClick={() => onPick(p)}
          className={cx('inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-base font-medium transition disabled:opacity-50',
            active === p.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-brand-400 hover:bg-brand-50')}>
          <Clock size={16} aria-hidden />{p.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- interpretation bar (F1, F2, FR1-FR3) ---------- */

function Blank({ label, value, onClick, open, assumed, icon: Icon }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} aria-label={`${label}: ${value}. Change`}
      className={cx('mx-0.5 my-0.5 inline-flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-dashed px-3 align-middle text-base font-semibold transition',
        open ? 'border-brand-600 bg-brand-600 text-white' : 'border-brand-300 bg-white text-brand-800 hover:border-brand-500 hover:bg-brand-50')}>
      {Icon && <Icon size={16} aria-hidden />}{value}
      {assumed && !open && <span className="rounded bg-amber-100 px-1.5 text-xs font-medium text-amber-900">assumed</span>}
      <Pencil size={14} aria-hidden className="opacity-70" />
    </button>
  );
}

export function InterpretationBar({ reading, found = {}, personal, onChange, onNotMeant, canRestore, saved = [], searchPlaces, busy }) {
  const [open, setOpen] = useState(null);
  const id = useId();
  const toggle = (k) => setOpen((o) => (o === k ? null : k));
  const apply = (patch) => { setOpen(null); onChange(patch); };
  const pol = pollutantOf(reading.pollutant);
  const dataLabel = personal.used ? 'Profile and journal used' : personal.allowed ? 'Not needed here' : 'Not used';
  return (
    <section aria-labelledby={`${id}-t`} className="rounded-2xl border border-brand-200 bg-brand-50/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${id}-t`} className="flex items-center gap-2 text-base font-semibold text-brand-900"><Info size={18} aria-hidden />How I read your question</h3>
        <span className="text-sm text-slate-600">Tap a box to change it</span>
      </div>
      <p className="mt-2 text-lg leading-[2.6rem] text-slate-800">
        <Blank label="Pollutant" value={pol.short} icon={Wind} open={open === 'pollutant'} assumed={!found.pollutant} onClick={() => toggle('pollutant')} />
        {' in '}
        <Blank label="Place" value={reading.place ? reading.place.label : 'choose a place'} icon={MapPin} open={open === 'place'} assumed={!found.place} onClick={() => toggle('place')} />
        {' for '}
        <Blank label="Time" value={windowShort(reading.window)} icon={Clock} open={open === 'time'} assumed={!found.window} onClick={() => toggle('time')} />
        {', on the '}<span className="font-semibold">{reading.scale}</span>{' scale. Your personal data: '}
        <Blank label="Personal data" value={dataLabel} icon={Database} open={open === 'data'} onClick={() => toggle('data')} />
      </p>
      <p className="mt-1 text-sm text-slate-600">Time covered: {windowLabel(reading.window)}.{(!found.place || !found.window || !found.pollutant) && ' Boxes marked "assumed" were not in your question, so I used your last place, the current time or the overall AQI.'}</p>

      {open === 'place' && <PlaceEditor saved={saved} current={reading.place} onPick={(p) => apply({ place: p })} searchPlaces={searchPlaces} onClose={() => setOpen(null)} />}
      {open === 'time' && <TimeEditor value={reading.window} onPick={(w) => apply({ window: w })} />}
      {open === 'pollutant' && <PollutantEditor value={reading.pollutant} onPick={(p) => apply({ pollutant: p })} />}
      {open === 'data' && <DataEditor personal={personal} onClose={() => setOpen(null)} />}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button kind="secondary" size="lg" icon={RotateCcw} disabled={busy} onClick={() => { if (canRestore) onNotMeant(); else setOpen('place'); }}>
          {canRestore ? 'Not what I meant: go back' : 'Not what I meant'}
        </Button>
        {!canRestore && <span className="text-sm text-slate-600">Then change the place, time or pollutant above.</span>}
      </div>
    </section>
  );
}

function Panel({ title, children }) {
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 shadow-soft animate-rise" role="group" aria-label={title}>
      <div className="mb-2 text-sm font-semibold text-slate-700">{title}</div>
      {children}
    </div>
  );
}

const optCls = (on) => cx('inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-base font-medium transition', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-800 hover:border-brand-400 hover:bg-brand-50');

/** Place combobox with autocompletion (Autocompletion pattern, FR10). */
export function PlaceCombo({ saved = [], onPick, searchPlaces, autoFocus, placeholder = 'Type a place, for example G-9 or Gulberg' }) {
  const [q, setQ] = useState('');
  const [remote, setRemote] = useState([]);
  const [hi, setHi] = useState(0);
  const [busy, setBusy] = useState(false);
  const lid = useId();
  const local = useMemo(() => suggestPlaces(q, saved, 6), [q, saved]);
  useEffect(() => {
    if (!searchPlaces || q.trim().length < 3) { setRemote([]); return undefined; }
    const t = setTimeout(async () => { setBusy(true); try { setRemote(await searchPlaces(q.trim())); } catch { setRemote([]); } finally { setBusy(false); } }, 450);
    return () => clearTimeout(t);
  }, [q, searchPlaces]);
  const list = useMemo(() => {
    const seen = new Set(local.map((p) => `${Number(p.lat).toFixed(2)},${Number(p.lon).toFixed(2)}`));
    return [...local, ...remote.filter((p) => !seen.has(`${Number(p.lat).toFixed(2)},${Number(p.lon).toFixed(2)}`))].slice(0, 8);
  }, [local, remote]);
  const pick = (p) => { onPick({ lat: Number(p.lat), lon: Number(p.lon), label: p.label }); setQ(''); };
  return (
    <div>
      <input autoFocus={autoFocus} value={q} onChange={(e) => { setQ(e.target.value); setHi(0); }} placeholder={placeholder}
        role="combobox" aria-expanded={list.length > 0} aria-controls={lid} aria-autocomplete="list" aria-label="Place"
        aria-activedescendant={list[hi] ? `${lid}-${hi}` : undefined}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
          if (e.key === 'Enter' && list[hi]) { e.preventDefault(); pick(list[hi]); }
        }}
        className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base placeholder:text-slate-500 focus:border-brand-500 focus:ring-4 focus:ring-brand-100 focus:outline-none" />
      <ul id={lid} role="listbox" aria-label="Suggested places" className="mt-2 flex flex-wrap gap-2">
        {list.map((p, i) => (
          <li key={`${p.label}-${p.lat}`} id={`${lid}-${i}`} role="option" aria-selected={i === hi}>
            <button type="button" onClick={() => pick(p)} className={cx(optCls(false), i === hi && q && 'border-brand-500 ring-2 ring-brand-100')}>
              <MapPin size={15} aria-hidden />{p.label}{p.saved && <span className="text-xs text-slate-500">saved</span>}
            </button>
          </li>
        ))}
        {busy && <li className="flex items-center gap-1 text-sm text-slate-500"><Loader2 size={14} className="animate-spin" />Searching…</li>}
        {!list.length && !busy && <li className="text-sm text-slate-600">No match. Try a city name such as Lahore.</li>}
      </ul>
    </div>
  );
}

function PlaceEditor({ saved, onPick, searchPlaces }) {
  return <Panel title="Which place?"><PlaceCombo saved={saved} onPick={onPick} searchPlaces={searchPlaces} autoFocus /></Panel>;
}

function TimeEditor({ value, onPick }) {
  const [hour, setHour] = useState(value.kind === 'at' ? value.hour : 8);
  const [day, setDay] = useState(value.day || (value.kind === 'tomorrow' ? 1 : 0));
  const opts = [
    { w: { kind: 'now' } }, { w: { kind: 'next6' } }, { w: { kind: 'today' } }, { w: { kind: 'tomorrow' } }, { w: { kind: 'week' } },
    { w: { kind: 'today', part: 'morning' } }, { w: { kind: 'today', part: 'evening' } }, { w: { kind: 'tomorrow', part: 'morning' } }, { w: { kind: 'tomorrow', part: 'evening' } },
  ];
  const same = (a, b) => a.kind === b.kind && (a.part || null) === (b.part || null);
  return (
    <Panel title="Which time?">
      <div className="flex flex-wrap gap-2">
        {opts.map((o) => <button key={windowShort(o.w)} type="button" className={optCls(same(value, o.w))} aria-pressed={same(value, o.w)} onClick={() => onPick(o.w)}>{windowShort(o.w)}</button>)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-base">
        <span className="text-slate-700">Or a set hour:</span>
        <select aria-label="Day" value={day} onChange={(e) => setDay(Number(e.target.value))} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3"><option value={0}>Today</option><option value={1}>Tomorrow</option></select>
        <select aria-label="Hour" value={hour} onChange={(e) => setHour(Number(e.target.value))} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3">
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>)}
        </select>
        <Button kind="soft" onClick={() => onPick({ kind: 'at', hour, day })}>Use this hour</Button>
      </div>
      <p className="mt-2 text-sm text-slate-600">Parts of the day: morning {PARTS.morning.from}:00 to 12:00, evening 17:00 to 21:00.</p>
    </Panel>
  );
}

function PollutantEditor({ value, onPick }) {
  return (
    <Panel title="Which pollutant?">
      <ul className="grid gap-2 sm:grid-cols-2">
        {POLLUTANTS.map((p) => (
          <li key={p.value}>
            <button type="button" onClick={() => onPick(p.value)} aria-pressed={value === p.value}
              className={cx('flex min-h-11 w-full flex-col items-start rounded-xl border px-3 py-2 text-left transition', value === p.value ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-200 hover:border-brand-300')}>
              <span className="flex items-center gap-1.5 text-base font-semibold text-ink">{value === p.value && <Check size={16} className="text-brand-700" aria-hidden />}{p.label}</span>
              <span className="text-sm text-slate-600">{p.help}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function DataEditor({ personal, onClose }) {
  return (
    <Panel title="Your personal data in this answer">
      <ul className="space-y-1 text-base text-slate-800">
        <li><b>Health profile</b> (age group, triggers): {personal.used ? 'used' : 'not used'}</li>
        <li><b>Symptom journal</b> (last 48 hours, counts only): {personal.used ? 'used' : 'not used'}</li>
        <li><b>Personal monitoring</b>: not used by the Assistant</li>
      </ul>
      <p className="mt-2 text-sm text-slate-600">
        {personal.allowed
          ? (personal.used ? 'AI personalisation is on, and your question was about you.' : 'AI personalisation is on. It is used only when you ask about yourself, for example "Is it okay for me to walk?".')
          : 'AI personalisation is off, so answers are general.'}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button kind={personal.allowed ? 'secondary' : 'primary'} size="lg" onClick={() => { onClose(); personal.onAsk(!personal.allowed); }}>
          {personal.allowed ? 'Stop using my data' : 'Let the Assistant use my data'}
        </Button>
      </div>
    </Panel>
  );
}

/** FR3: the consent change is applied only after the user confirms, with its purpose shown. */
export function ConsentDialog({ open, turnOn, onCancel, onConfirm, busy }) {
  return (
    <Modal open={open} onClose={onCancel} icon={Database} title={turnOn ? 'Use your health profile and journal in answers?' : 'Stop using your data in answers?'}
      footer={<><Button kind="secondary" size="lg" onClick={onCancel}>Cancel</Button><Button size="lg" busy={busy} onClick={onConfirm}>{turnOn ? 'Yes, allow' : 'Yes, stop'}</Button></>}>
      {turnOn ? (
        <div className="space-y-2 text-base text-slate-700">
          <p><b>Purpose:</b> let the assistant use your profile and history, so answers can mention your own triggers.</p>
          <p><b>What is used:</b> your age group, the triggers you listed, and how many symptoms you logged in the last 48 hours. Never your name, e-mail or exact location.</p>
          <p><b>Who sees it:</b> only you. Nothing is shared with a doctor unless you choose that in Privacy &amp; data.</p>
          <p><b>How to turn it off:</b> here, or in Privacy &amp; data, at any time.</p>
        </div>
      ) : <p className="text-base text-slate-700">Answers will be general and will not use your profile or journal. You can turn this on again at any time.</p>}
    </Modal>
  );
}

/* ---------- layered answer (F4, FR5) ---------- */

const CAT_ICON = { Good: CircleCheck, Moderate: Info, 'Unhealthy for Sensitive Groups': TriangleAlert, Unhealthy: OctagonAlert, 'Very Unhealthy': Siren, Hazardous: Siren, Unavailable: Info };
const SHORT = { 'Unhealthy for Sensitive Groups': 'Unhealthy for sensitive groups' };

export function Verdict({ ans, reading }) {
  const v = ans.verdict; const name = v.category; const col = aqiColor(name); const Icon = CAT_ICON[name] || Info;
  const g = guidanceFor(name);
  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="flex items-center gap-3 rounded-2xl border-2 px-4 py-3" style={{ borderColor: col, background: `${col}12` }}>
        <Icon size={34} style={{ color: col }} aria-hidden />
        <div>
          <div className="text-xl font-bold leading-tight" style={{ color: name === 'Moderate' ? '#854d0e' : col }}>{SHORT[name] || name}</div>
          <div className="text-base font-semibold text-ink tabular-nums">{v.value === null ? 'No data' : `${pollutantOf(reading.pollutant).value === 'aqi' ? 'AQI' : `${pollutantOf(reading.pollutant).short} index`} ${v.value}`}</div>
        </div>
      </div>
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-lg font-semibold text-ink">{g.headline}</p>
        <p className="mt-0.5 text-base leading-relaxed text-slate-700">{g.tip}</p>
        <p className="mt-1 text-sm text-slate-600">
          {ans.basis}{v.worstAt && reading.window.kind !== 'week' ? ` (${dayTime(v.worstAt)})` : ''}{v.worstAt && reading.window.kind === 'week' ? ` (${dayOnly(v.worstAt)})` : ''}.
          {v.best && v.best.value !== null && v.best.time !== v.worstAt && ` Cleanest hour: ${dayTime(v.best.time)}, index ${v.best.value}.`}
          {reading.window.kind === 'week' && v.badDays !== undefined && ` ${v.badDays} of ${v.totalDays} days were above 100.`}
        </p>
      </div>
    </div>
  );
}

export function LayeredAnswer({ ans, reading, ai, stages, children, showVerdict = true }) {
  const [view, setView] = useState('chart');
  const id = useId();
  const table = view === 'table';
  const summary = `${pollutantOf(reading.pollutant).short} in ${reading.place && reading.place.label}, ${windowLabel(reading.window)}: ${ans.rows.filter((r) => r.value !== null).map((r) => `${ans.rows[0] && ans.rows[0].day ? dayOnly(r.time) : time(r.time)} ${r.value}`).join(', ')}`;
  return (
    <div className="space-y-4">
      {showVerdict && <Verdict ans={ans} reading={reading} />}
      {ans.gap && <div className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-base text-slate-800">{ans.gap}</div>}
      {ans.rows.length > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-base font-semibold text-ink">{reading.window.kind === 'week' ? 'Day by day' : 'Hour by hour'}</h4>
            <div role="tablist" aria-label="Show as" className="inline-flex rounded-xl border border-slate-300 bg-white p-1">
              {[['chart', 'Chart', BarChart3], ['table', 'Exact values', Table2]].map(([k, l, Icon]) => (
                <button key={k} role="tab" type="button" aria-selected={view === k} aria-controls={`${id}-p`} onClick={() => setView(k)}
                  className={cx('inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-base font-medium', view === k ? 'bg-brand-700 text-white' : 'text-slate-700 hover:bg-slate-100')}>
                  <Icon size={16} aria-hidden />{l}
                </button>
              ))}
            </div>
          </div>
          <div id={`${id}-p`} role="tabpanel">
            {!table && <AqiLine points={ans.points} label={pollutantOf(reading.pollutant).short} height={200} ariaLabel={`Chart. ${summary}. Use Exact values for a table.`} />}
            {table && <ValuesTable ans={ans} reading={reading} />}
            {!table && <p className="mt-1 text-sm text-slate-600">Gaps in the line are hours with no data. They are never drawn as clean air.</p>}
          </div>
        </div>
      )}
      {ai}
      <Details ans={ans} reading={reading} stages={stages} />
      {children}
    </div>
  );
}

function ValuesTable({ ans, reading }) {
  const day = ans.rows[0] && ans.rows[0].day;
  return (
    <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
      <table className="min-w-full text-base">
        <caption className="sr-only">Exact values for {pollutantOf(reading.pollutant).short}</caption>
        <thead className="sticky top-0 bg-slate-100 text-left text-sm text-slate-700">
          <tr><th scope="col" className="px-3 py-2">{day ? 'Day' : 'Time'}</th><th scope="col" className="px-3 py-2">{day ? 'Average' : 'Index'}</th><th scope="col" className="px-3 py-2">Category</th><th scope="col" className="px-3 py-2">{day ? 'Highest hour' : 'Amount'}</th><th scope="col" className="px-3 py-2">Type</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {ans.rows.map((r) => (
            <tr key={r.time} className={cx(r.highlight && 'bg-amber-50 font-semibold')}>
              <td className="px-3 py-2 whitespace-nowrap">{day ? dayOnly(r.time) : dayTime(r.time)}{r.highlight && <span className="ml-1 text-xs font-medium text-amber-800">({r.asked ? 'asked' : 'highest'})</span>}</td>
              <td className="px-3 py-2 tabular-nums">{r.value === null ? 'No data' : r.value}</td>
              <td className="px-3 py-2">{r.value === null ? 'Missing' : (SHORT[guidanceCat(r.value)] || guidanceCat(r.value))}</td>
              <td className="px-3 py-2 tabular-nums whitespace-nowrap">{day ? (r.max ?? 'No data') : r.conc ? `${r.conc.value} ${r.conc.unit}` : 'No data'}</td>
              <td className="px-3 py-2 text-sm text-slate-600">{r.kind}{day && r.missing ? `, ${r.missing} h missing` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function guidanceCat(v) { if (v <= 50) return 'Good'; if (v <= 100) return 'Moderate'; if (v <= 150) return 'Unhealthy for Sensitive Groups'; if (v <= 200) return 'Unhealthy'; if (v <= 300) return 'Very Unhealthy'; return 'Hazardous'; }

function Details({ ans, reading, stages }) {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-base font-medium text-slate-800">
        <ChevronDown size={18} className="transition group-open:rotate-180" aria-hidden />Details: sources, update time and how this was checked
      </summary>
      <div className="space-y-2 border-t border-slate-100 px-3 py-3 text-base text-slate-700">
        {ans.sources.map((s) => <p key={s.name + s.status}><b>Source:</b> {s.name} ({s.type === 'FORECAST' ? 'forecast, can change' : 'modelled estimate for the area'})</p>)}
        <p><b>Updated:</b> {ans.updatedAt ? new Date(ans.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'unknown'}</p>
        <p><b>Scale:</b> {reading.scale}. 0 to 50 Good, 51 to 100 Moderate, 101 to 150 Unhealthy for sensitive groups, 151 to 200 Unhealthy.</p>
        <p><b>{pollutantOf(reading.pollutant).label}:</b> {pollutantOf(reading.pollutant).help}</p>
        {ans.missing > 0 && <p><b>Missing data:</b> {ans.missing} {ans.rows[0] && ans.rows[0].day ? 'day(s)' : 'hour(s)'} with no value. They are shown as gaps.</p>}
        {stages && stages.length > 0 && <p><b>Safety checks on the explanation:</b> {stages.filter((s) => s.ok !== false).length} of {stages.length} steps passed{stages.some((s) => s.ok === false) ? ', and the text was rewritten or replaced where a step failed' : ''}.</p>}
      </div>
    </details>
  );
}

export function AiExplanation({ busy, text, error, guardrail, personalised }) {
  if (!busy && !text && !error) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3" aria-live="polite">
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-700">In plain words{guardrail === 'PASSED' && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 text-xs text-emerald-900"><ShieldCheck size={12} aria-hidden />Safety checked</span>}{personalised && <span className="rounded-full bg-sky-100 px-2 text-xs text-sky-900">Uses your profile</span>}</div>
      {busy && <p className="flex items-center gap-2 text-base text-slate-600"><Loader2 size={16} className="animate-spin" aria-hidden />Writing a short explanation and checking it for safety…</p>}
      {error && <p className="text-base text-slate-700">The written explanation is not available right now ({error}). The verdict and values above are still correct.</p>}
      {text && <p className="text-base leading-relaxed whitespace-pre-wrap text-slate-800">{text}</p>}
    </div>
  );
}

/* ---------- progress (UR4) ---------- */

export function Progress({ step }) {
  const steps = ['Reading your question', 'Getting the air data', 'Writing the answer'];
  return (
    <ol className="flex flex-wrap gap-x-5 gap-y-1 text-base" aria-live="polite" aria-label="Progress">
      {steps.map((s, i) => (
        <li key={s} className={cx('flex items-center gap-1.5', i < step ? 'text-emerald-800' : i === step ? 'font-semibold text-ink' : 'text-slate-500')}>
          {i < step ? <Check size={16} aria-hidden /> : i === step ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <span className="h-4 w-4 rounded-full border border-slate-400" aria-hidden />}{s}
        </li>
      ))}
    </ol>
  );
}

/* ---------- helpful failures (F5, FR6) ---------- */

export function Failure({ kind, title, children, suggestions = [], onSuggest, extra }) {
  const Icon = kind === 'safety' ? ShieldCheck : kind === 'emergency' ? Siren : Info;
  return (
    <div className={cx('rounded-2xl border p-4', kind === 'emergency' ? 'border-rose-300 bg-rose-50' : 'border-slate-300 bg-white')} role={kind === 'emergency' ? 'alert' : 'status'}>
      <div className="flex items-start gap-3">
        <Icon size={24} className={kind === 'emergency' ? 'text-rose-700' : 'text-brand-700'} aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold text-ink">{title}</h3>
          <div className="mt-1 text-base leading-relaxed text-slate-800">{children}</div>
          {extra}
          {suggestions.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 text-sm font-semibold text-slate-700">I can answer these instead:</div>
              <div className="flex flex-wrap gap-2">{suggestions.map((s) => <button key={s} type="button" onClick={() => onSuggest(s)} className={optCls(false)}>{s}</button>)}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmergencyCall() {
  return <a href="tel:1122" className="mt-3 inline-flex min-h-12 items-center gap-2 rounded-xl bg-rose-700 px-5 text-lg font-semibold text-white hover:bg-rose-800"><PhoneCall size={20} aria-hidden />Call 1122 now</a>;
}
