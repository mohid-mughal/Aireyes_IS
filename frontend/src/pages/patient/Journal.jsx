import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, CalendarDays, ChartLine, CircleDot, Clock, HeartPulse, NotebookPen, Pencil, Plus, ShieldAlert, Trash2, Wind, Waves } from 'lucide-react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { fmtTime, toLocalInput } from '../../lib/format';
import { Alert, Badge, Button, Card, Chips, Confirm, Empty, ErrorNote, Field, Input, Page, Skeleton, Stat, Textarea, cx } from '../../ui/kit';

const TYPES = [
  { value: 'COUGH', label: 'Cough', icon: Wind },
  { value: 'WHEEZE', label: 'Wheeze', icon: Waves },
  { value: 'TIGHT_CHEST', label: 'Tight chest', icon: HeartPulse },
  { value: 'BREATHLESSNESS', label: 'Breathlessness', icon: Activity },
  { value: 'OTHER', label: 'Other', icon: CircleDot },
];
const LEVELS = [{ value: 'MILD', label: 'Mild' }, { value: 'MODERATE', label: 'Moderate' }, { value: 'SEVERE', label: 'Severe' }];
const PHRASES = [
  ['Coughing after being outside', 'COUGH'], ['Wheezing during exercise', 'WHEEZE'], ['Chest felt tight in the evening', 'TIGHT_CHEST'],
  ['Short of breath near traffic', 'BREATHLESSNESS'], ['Woke up coughing at night', 'COUGH'],
];
const typeOf = (v) => TYPES.find((t) => t.value === v);
const LEVEL_COLOR = { MILD: 'green', MODERATE: 'amber', SEVERE: 'red' };
const blank = () => ({ text: '', occurredAt: toLocalInput(new Date()), category: '', intensity: '' });

export default function Journal() {
  const list = useApi('/journal/entries');
  const [f, setF] = useState(blank());
  const [editing, setEditing] = useState(null);
  const [reminder, setReminder] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const a = useAction();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const entries = useMemo(() => (list.data ? list.data.entries : []), [list.data]);

  async function submit(e) {
    e.preventDefault();
    const body = { text: f.text, occurredAt: new Date(f.occurredAt).toISOString(), timezone: /^[A-Za-z_]+\/[A-Za-z_]+$/.test(tz) ? tz : 'Asia/Karachi', category: f.category || null, intensity: f.intensity || null };
    const r = await a.run(() => (editing ? api.put(`/journal/entries/${editing}`, body) : api.post('/journal/entries', body)), editing ? 'Entry updated.' : 'Entry saved. It is encrypted and only you can read it.');
    if (r) { setReminder(r.safetyReminder); setF(blank()); setEditing(null); list.reload(); }
  }

  const stats = useMemo(() => {
    const counts = {}; entries.forEach((e) => { if (e.category) counts[e.category] = (counts[e.category] || 0) + 1; });
    const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
    const days = new Set(entries.map((e) => new Date(e.occurredAt).toDateString())).size;
    return { total: entries.length, severe: entries.filter((e) => e.intensity === 'SEVERE').length, top: top ? typeOf(top[0]).label : '—', days };
  }, [entries]);

  const groups = useMemo(() => {
    const m = new Map();
    entries.filter((e) => filter === 'ALL' || e.category === filter).forEach((e) => {
      const k = new Date(e.occurredAt).toDateString();
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(e);
    });
    return [...m.entries()];
  }, [entries, filter]);

  const dayLabel = (k) => {
    const d = new Date(k); const t = new Date(); const y = new Date(Date.now() - 86400_000);
    if (d.toDateString() === t.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  };

  return (
    <Page title="Symptom journal" icon={NotebookPen} subtitle="Write what you notice, in your own words. Entries are encrypted, and only you (and doctors you approve) can read them."
      actions={<Link to="/story"><Button kind="secondary" icon={ChartLine}>See it against the air</Button></Link>}>
      {reminder && <Alert kind="warn" title="Please take care">{reminder}</Alert>}
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Entries (30 days)" value={list.data ? stats.total : '…'} icon={NotebookPen} />
        <Stat label="Days with symptoms" value={list.data ? stats.days : '…'} icon={CalendarDays} tone="sky" />
        <Stat label="Severe" value={list.data ? stats.severe : '…'} icon={ShieldAlert} tone="rose" />
        <Stat label="Most common" value={list.data ? stats.top : '…'} icon={Activity} tone="violet" />
      </div>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card icon={editing ? Pencil : Plus} title={editing ? 'Edit entry' : 'New entry'} description="Only the description is required." className="lg:col-span-2 lg:self-start lg:sticky lg:top-6">
          <form onSubmit={submit} className="space-y-4">
            <Field label="What happened?">
              <Textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={2000} required placeholder="For example: coughing after walking past the construction site" />
            </Field>
            {!editing && !f.text && (
              <div>
                <div className="mb-1.5 text-xs font-medium text-slate-500">Quick start</div>
                <div className="flex flex-wrap gap-1.5">
                  {PHRASES.map(([t, c]) => <button key={t} type="button" onClick={() => setF({ ...f, text: t, category: c })} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 transition hover:bg-brand-50 hover:text-brand-800">{t}</button>)}
                </div>
              </div>
            )}
            <Field group label="Type (optional)"><div className="pt-0.5"><Chips size="sm" options={TYPES} value={f.category} onChange={(v) => setF({ ...f, category: f.category === v ? '' : v })} /></div></Field>
            <Field group label="How strong (optional)"><div className="pt-0.5"><Chips size="sm" options={LEVELS} value={f.intensity} onChange={(v) => setF({ ...f, intensity: f.intensity === v ? '' : v })} /></div></Field>
            <Field label="When">
              <div className="flex gap-2">
                <Input type="datetime-local" value={f.occurredAt} max={toLocalInput(new Date())} onChange={(e) => setF({ ...f, occurredAt: e.target.value })} required />
                <Button kind="secondary" icon={Clock} onClick={() => setF({ ...f, occurredAt: toLocalInput(new Date()) })}>Now</Button>
              </div>
            </Field>
            <ErrorNote error={a.error} />{a.ok && !reminder && <Alert kind="ok">{a.ok}</Alert>}
            <div className="flex gap-2"><Button type="submit" busy={a.busy} icon={editing ? Pencil : Plus}>{editing ? 'Save changes' : 'Add entry'}</Button>{editing && <Button kind="secondary" onClick={() => { setEditing(null); setF(blank()); }}>Cancel</Button>}</div>
          </form>
        </Card>
        <Card icon={CalendarDays} title="Last 30 days" className="lg:col-span-3"
          actions={entries.length > 0 && <Chips size="sm" options={[{ value: 'ALL', label: 'All' }, ...TYPES.filter((t) => entries.some((e) => e.category === t.value))]} value={filter} onChange={setFilter} />}>
          <ErrorNote error={list.error} />
          {list.loading && !list.data && <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>}
          {list.data && !entries.length && <Empty icon={NotebookPen} title="No entries yet">When you notice a cough, wheeze or tight chest, write it down here. AirEyes lines it up with the air you were breathing.</Empty>}
          {list.data && entries.length > 0 && !groups.length && <Empty>No entries of this type.</Empty>}
          <div className="space-y-6">
            {groups.map(([day, items]) => (
              <div key={day}>
                <div className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{dayLabel(day)}</div>
                <ol className="relative space-y-3 border-l-2 border-slate-100 pl-5">
                  {items.map((e) => {
                    const T = typeOf(e.category);
                    return (
                      <li key={e.id} className="relative">
                        <span className={cx('absolute top-3 -left-[27px] h-3 w-3 rounded-full ring-4 ring-white', e.intensity === 'SEVERE' ? 'bg-rose-500' : e.intensity === 'MODERATE' ? 'bg-amber-400' : 'bg-brand-400')} />
                        <div className={cx('rounded-xl border p-3.5 transition', editing === e.id ? 'border-brand-300 bg-brand-50/50' : 'border-slate-100 bg-slate-50/50 hover:border-slate-200')}>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <span className="font-semibold text-slate-700">{fmtTime(e.occurredAt)}</span>
                            {T && <Badge color="brand" icon={T.icon}>{T.label}</Badge>}
                            {e.intensity && <Badge color={LEVEL_COLOR[e.intensity]}>{e.intensity.charAt(0) + e.intensity.slice(1).toLowerCase()}</Badge>}
                            {e.safetyFlag && <Badge color="red" icon={ShieldAlert}>Safety reminder shown</Badge>}
                            {e.editedAt && <span className="italic">edited</span>}
                          </div>
                          <p className="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-ink">{e.text}</p>
                          <div className="mt-2 flex flex-wrap gap-1">
                            <Button kind="ghost" size="sm" icon={Pencil} onClick={() => { setEditing(e.id); setF({ text: e.text, occurredAt: toLocalInput(e.occurredAt), category: e.category || '', intensity: e.intensity || '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</Button>
                            <Confirm size="sm" icon={Trash2} text="Delete this entry?" onConfirm={async () => { await api.del(`/journal/entries/${e.id}`); list.reload(); }}>Delete</Confirm>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </Page>
  );
}
