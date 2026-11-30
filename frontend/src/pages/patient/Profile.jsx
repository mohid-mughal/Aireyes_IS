import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { Badge, Button, Card, Confirm, ErrorNote, Field, Input, Page, Select, Textarea } from '../../ui/kit';

export default function Profile() {
  const p = useApi('/profile');
  const [f, setF] = useState(null);
  const [entry, setEntry] = useState({ kind: 'CONDITION', label: '' });
  const a = useAction(); const b = useAction();
  useEffect(() => { if (p.data) { const x = p.data.profile; setF({ ageGroup: x.ageGroup || '', activityPrefs: x.activityPrefs, outdoorPattern: x.outdoorPattern || '', usualDurationMin: x.usualDurationMin || '', actionPlan: x.actionPlan || '' }); } }, [p.data]);
  if (!f) return <Page title="Health profile"><ErrorNote error={p.error} /></Page>;
  const x = p.data.profile;
  return (
    <Page title="Health profile" subtitle="Helps AirEyes tailor planning. Everything here is encrypted; doctors only see it if you allow it.">
      <Card title="About you">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const r = await a.run(() => api.put('/profile', { ageGroup: f.ageGroup || null, activityPrefs: f.activityPrefs, outdoorPattern: f.outdoorPattern || null, usualDurationMin: f.usualDurationMin ? Number(f.usualDurationMin) : null, actionPlan: f.actionPlan || null }), 'Saved'); if (r) p.setData(r); }}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Age group"><Select value={f.ageGroup} onChange={(e) => setF({ ...f, ageGroup: e.target.value })} options={[{ value: '', label: 'Prefer not to say' }, 'child', 'teen', 'adult', 'senior']} /></Field>
            <Field label="Usual time outdoors (minutes)"><Input type="number" min={5} max={600} value={f.usualDurationMin} onChange={(e) => setF({ ...f, usualDurationMin: e.target.value })} /></Field>
          </div>
          <div className="text-sm font-medium">Activities you do outdoors</div>
          <div className="flex flex-wrap gap-3 text-sm">{x.activityOptions.map((o) => <label key={o} className="flex items-center gap-1.5"><input type="checkbox" checked={f.activityPrefs.includes(o)} onChange={() => setF({ ...f, activityPrefs: f.activityPrefs.includes(o) ? f.activityPrefs.filter((y) => y !== o) : [...f.activityPrefs, o] })} />{o}</label>)}</div>
          <Field label="Usual outdoor routine (optional)"><Textarea value={f.outdoorPattern} onChange={(e) => setF({ ...f, outdoorPattern: e.target.value })} maxLength={500} /></Field>
          <Field label="My asthma action plan, as written by my clinician (optional)" hint="AirEyes shows this back to you; it never changes or interprets it."><Textarea value={f.actionPlan} onChange={(e) => setF({ ...f, actionPlan: e.target.value })} maxLength={1000} /></Field>
          <ErrorNote error={a.error} />{a.ok && <span className="text-sm text-emerald-700">{a.ok}</span>}
          <Button type="submit" busy={a.busy}>Save</Button>
        </form>
      </Card>
      <Card title="Conditions, sensitivities and triggers">
        <ul className="mb-3 space-y-2">
          {x.entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm"><Badge>{e.kind.replace('_', ' ').toLowerCase()}</Badge>{e.label}{e.provenance === 'CLINICIAN_CONFIRMED' ? <Badge color="green">confirmed by your doctor</Badge> : <Badge color="slate">self-reported</Badge>}
              <Confirm text="Remove?" onConfirm={async () => { const r = await api.del(`/profile/entries/${e.id}`); p.setData(r); }}>Remove</Confirm></li>
          ))}
        </ul>
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await b.run(() => api.post('/profile/entries', entry)); if (r) { p.setData(r); setEntry({ ...entry, label: '' }); } }}>
          <div className="w-44"><Field label="Type"><Select value={entry.kind} onChange={(e) => setEntry({ ...entry, kind: e.target.value })} options={[{ value: 'CONDITION', label: 'Condition' }, { value: 'SENSITIVITY', label: 'Sensitivity' }, { value: 'TRIGGER', label: 'Trigger' }, { value: 'MEDICATION_NOTE', label: 'Medication note' }]} /></Field></div>
          <div className="w-64"><Field label="Description"><Input value={entry.label} onChange={(e) => setEntry({ ...entry, label: e.target.value })} minLength={2} maxLength={120} required /></Field></div>
          <Button type="submit" kind="secondary" busy={b.busy}>Add</Button>
        </form>
        <ErrorNote error={b.error} />
      </Card>
    </Page>
  );
}
