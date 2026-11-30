import { useState } from 'react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { fmt, toLocalInput } from '../../lib/format';
import { Alert, Badge, Button, Card, Confirm, Empty, ErrorNote, Field, Input, Page, Select, Textarea } from '../../ui/kit';

const CATS = ['', 'COUGH', 'WHEEZE', 'TIGHT_CHEST', 'BREATHLESSNESS', 'OTHER'];
const INT = ['', 'MILD', 'MODERATE', 'SEVERE'];
const blank = () => ({ text: '', occurredAt: toLocalInput(new Date()), category: '', intensity: '' });

export default function Journal() {
  const list = useApi('/journal/entries');
  const [f, setF] = useState(blank());
  const [editing, setEditing] = useState(null);
  const [reminder, setReminder] = useState(null);
  const a = useAction();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  async function submit(e) {
    e.preventDefault();
    const body = { text: f.text, occurredAt: new Date(f.occurredAt).toISOString(), timezone: /^[A-Za-z_]+\/[A-Za-z_]+$/.test(tz) ? tz : 'Asia/Karachi', category: f.category || null, intensity: f.intensity || null };
    const r = await a.run(() => (editing ? api.put(`/journal/entries/${editing}`, body) : api.post('/journal/entries', body)));
    if (r) { setReminder(r.safetyReminder); setF(blank()); setEditing(null); list.reload(); }
  }
  return (
    <Page title="Symptom journal" subtitle="Write what you notice in your own words. Entries are encrypted and only you (and doctors you approve) can read them.">
      {reminder && <Alert kind="warn" title="Please take care">{reminder}</Alert>}
      <Card title={editing ? 'Edit entry' : 'New entry'}>
        <form onSubmit={submit} className="space-y-3">
          <Field label="What happened?"><Textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={2000} required placeholder="e.g. Coughing after walking past the construction site" /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="When"><Input type="datetime-local" value={f.occurredAt} max={toLocalInput(new Date())} onChange={(e) => setF({ ...f, occurredAt: e.target.value })} required /></Field>
            <Field label="Type (optional)"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={CATS.map((c) => ({ value: c, label: c ? c.replace('_', ' ').toLowerCase() : '—' }))} /></Field>
            <Field label="How strong (optional)"><Select value={f.intensity} onChange={(e) => setF({ ...f, intensity: e.target.value })} options={INT.map((c) => ({ value: c, label: c ? c.toLowerCase() : '—' }))} /></Field>
          </div>
          <ErrorNote error={a.error} />
          <div className="flex gap-2"><Button type="submit" busy={a.busy}>{editing ? 'Save changes' : 'Add entry'}</Button>{editing && <Button kind="secondary" onClick={() => { setEditing(null); setF(blank()); }}>Cancel</Button>}</div>
        </form>
      </Card>
      <Card title="Last 30 days">
        <ErrorNote error={list.error} />
        {list.data && !list.data.entries.length && <Empty>No entries yet.</Empty>}
        <ul className="divide-y divide-slate-100">
          {list.data && list.data.entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{fmt(e.occurredAt)}</span>{e.category && <Badge>{e.category.toLowerCase()}</Badge>}{e.intensity && <Badge color={e.intensity === 'SEVERE' ? 'red' : 'amber'}>{e.intensity.toLowerCase()}</Badge>}
                  {e.safetyFlag && <Badge color="red">safety reminder shown</Badge>}{e.editedAt && <span>edited</span>}
                </div>
                <p className="mt-1 text-sm whitespace-pre-wrap">{e.text}</p>
              </div>
              <div className="flex gap-1">
                <Button kind="ghost" onClick={() => { setEditing(e.id); setF({ text: e.text, occurredAt: toLocalInput(e.occurredAt), category: e.category || '', intensity: e.intensity || '' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</Button>
                <Confirm text="Delete this entry?" onConfirm={async () => { await api.del(`/journal/entries/${e.id}`); list.reload(); }}>Delete</Confirm>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </Page>
  );
}
