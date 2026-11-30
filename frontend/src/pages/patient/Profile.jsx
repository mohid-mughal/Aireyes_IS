import { useEffect, useState } from 'react';
import { BadgeCheck, ClipboardList, HeartPulse, Plus, Save, Tag, Trash2, UserRound } from 'lucide-react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { Alert, Badge, Button, Card, Chips, Confirm, Empty, ErrorNote, Field, Input, Loading, Page, Select, Textarea } from '../../ui/kit';

const KINDS = [{ value: 'CONDITION', label: 'Condition' }, { value: 'SENSITIVITY', label: 'Sensitivity' }, { value: 'TRIGGER', label: 'Trigger' }, { value: 'MEDICATION_NOTE', label: 'Medication note' }];
const KIND_COLOR = { CONDITION: 'purple', SENSITIVITY: 'blue', TRIGGER: 'amber', MEDICATION_NOTE: 'slate' };
const SUGGEST = { CONDITION: ['Asthma', 'Allergic rhinitis', 'COPD'], SENSITIVITY: ['PM2.5', 'Ozone', 'Cold air'], TRIGGER: ['Smoke', 'Dust', 'Pollen', 'Exercise', 'Traffic fumes'], MEDICATION_NOTE: [] };
const AGES = [{ value: '', label: 'Prefer not to say' }, { value: 'child', label: 'Child' }, { value: 'teen', label: 'Teen' }, { value: 'adult', label: 'Adult' }, { value: 'senior', label: 'Senior' }];
const cap = (s) => (s.charAt(0).toUpperCase() + s.slice(1)).replace(/_/g, ' ');

export default function Profile() {
  const p = useApi('/profile');
  const [f, setF] = useState(null);
  const [entry, setEntry] = useState({ kind: 'TRIGGER', label: '' });
  const a = useAction(); const b = useAction();
  useEffect(() => { if (p.data) { const x = p.data.profile; setF({ ageGroup: x.ageGroup || '', activityPrefs: x.activityPrefs, outdoorPattern: x.outdoorPattern || '', usualDurationMin: x.usualDurationMin || '', actionPlan: x.actionPlan || '' }); } }, [p.data]);
  if (!f) return <Page title="Health profile" icon={HeartPulse}>{p.error ? <ErrorNote error={p.error} /> : <Loading />}</Page>;
  const x = p.data.profile;
  const addEntry = async (body) => { const r = await b.run(() => api.post('/profile/entries', body)); if (r) { p.setData(r); setEntry({ ...entry, label: '' }); } };
  const existing = new Set(x.entries.map((e) => e.label.toLowerCase()));
  return (
    <Page title="Health profile" icon={HeartPulse} subtitle="Helps AirEyes tailor planning to you. Everything here is encrypted, and doctors only see it if you allow it.">
      <div className="grid gap-5 lg:grid-cols-5">
        <Card icon={UserRound} title="About you" className="lg:col-span-3">
          <form className="space-y-5" onSubmit={async (e) => { e.preventDefault(); const r = await a.run(() => api.put('/profile', { ageGroup: f.ageGroup || null, activityPrefs: f.activityPrefs, outdoorPattern: f.outdoorPattern || null, usualDurationMin: f.usualDurationMin ? Number(f.usualDurationMin) : null, actionPlan: f.actionPlan || null }), 'Profile saved.'); if (r) p.setData(r); }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Age group"><Select value={f.ageGroup} onChange={(e) => setF({ ...f, ageGroup: e.target.value })} options={AGES} /></Field>
              <Field label="Usual time outdoors (minutes)"><Input type="number" min={5} max={600} value={f.usualDurationMin} onChange={(e) => setF({ ...f, usualDurationMin: e.target.value })} placeholder="For example 45" /></Field>
            </div>
            <Field group label="Activities you do outdoors"><Chips size="sm" multiple options={x.activityOptions.map((o) => ({ value: o, label: cap(o) }))} value={f.activityPrefs} onChange={(v) => setF({ ...f, activityPrefs: v })} /></Field>
            <Field label="Usual outdoor routine (optional)"><Textarea value={f.outdoorPattern} onChange={(e) => setF({ ...f, outdoorPattern: e.target.value })} maxLength={500} placeholder="For example: walk to school 7:30 to 8:00, park in the evenings" /></Field>
            <Field label="My asthma action plan, as written by my clinician (optional)" hint="AirEyes shows this back to you exactly as written. It never changes or interprets it."><Textarea value={f.actionPlan} onChange={(e) => setF({ ...f, actionPlan: e.target.value })} maxLength={1000} /></Field>
            <ErrorNote error={a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}
            <Button type="submit" icon={Save} busy={a.busy}>Save profile</Button>
          </form>
        </Card>
        <div className="space-y-5 lg:col-span-2">
          <Card icon={Tag} title="Conditions, sensitivities and triggers">
            {!x.entries.length ? <Empty>Nothing added yet. Add what affects your breathing.</Empty> : (
              <ul className="mb-4 space-y-2">
                {x.entries.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 px-3 py-2 text-sm">
                    <Badge color={KIND_COLOR[e.kind]}>{(KINDS.find((k) => k.value === e.kind) || { label: e.kind }).label}</Badge>
                    <span className="min-w-0 flex-1 font-medium">{e.label}</span>
                    {e.provenance === 'CLINICIAN_CONFIRMED' ? <Badge color="green" icon={BadgeCheck}>Confirmed by your doctor</Badge> : <Badge>Self-reported</Badge>}
                    <Confirm size="sm" kind="subtle" icon={Trash2} text="Remove?" onConfirm={async () => { const r = await api.del(`/profile/entries/${e.id}`); p.setData(r); }} />
                  </li>
                ))}
              </ul>
            )}
            <form className="space-y-3 border-t border-slate-100 pt-4" onSubmit={async (e) => { e.preventDefault(); await addEntry(entry); }}>
              <Field group label="Type"><Chips size="sm" options={KINDS} value={entry.kind} onChange={(v) => setEntry({ ...entry, kind: v })} /></Field>
              {SUGGEST[entry.kind].filter((s) => !existing.has(s.toLowerCase())).length > 0 && (
                <div className="flex flex-wrap gap-1.5">{SUGGEST[entry.kind].filter((s) => !existing.has(s.toLowerCase())).map((s) => <button key={s} type="button" onClick={() => addEntry({ kind: entry.kind, label: s })} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 hover:bg-brand-50 hover:text-brand-800"><Plus size={11} />{s}</button>)}</div>
              )}
              <div className="flex gap-2">
                <Input value={entry.label} onChange={(e) => setEntry({ ...entry, label: e.target.value })} minLength={2} maxLength={120} required placeholder="Describe it" aria-label="Description" />
                <Button type="submit" kind="secondary" icon={Plus} busy={b.busy}>Add</Button>
              </div>
              <ErrorNote error={b.error} />
            </form>
          </Card>
          <Card icon={ClipboardList} title="Why this helps">
            <p className="text-sm leading-relaxed text-slate-600">Your triggers and usual routine help the planner and assistant suggest times that suit you. Only you decide whether a doctor can see this profile.</p>
          </Card>
        </div>
      </div>
    </Page>
  );
}
