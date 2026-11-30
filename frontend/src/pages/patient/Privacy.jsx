import { useState } from 'react';
import { api, download } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { fmt } from '../../lib/format';
import { Alert, Badge, Button, Card, ErrorNote, Field, Input, Page, Select, Table } from '../../ui/kit';

const CATS = [['symptoms', 'Symptom journal'], ['monitoring', 'Personal monitoring history'], ['assistant', 'Assistant conversations'], ['routes', 'Route searches'], ['plans', 'Activity plans'], ['reports', 'Consultation reports'], ['locations', 'Saved places']];

export default function Privacy() {
  const c = useApi('/consents');
  const h = useApi('/consents/history');
  const a = useAction();
  const { signOutLocal } = useAuth();
  const [erase, setErase] = useState({ category: 'symptoms', confirm: '' });
  const [del, setDel] = useState({ password: '', confirm: '' });
  const set = async (type, granted, precision) => { await a.run(() => api.put('/consents', { type, granted, ...(precision ? { precision } : {}) })); c.reload(); h.reload(); };
  return (
    <Page title="Privacy & data" subtitle="You decide what AirEyes may do. Each permission has one purpose, can be withdrawn at any time, and every change is recorded.">
      <Card title="Permissions">
        <ErrorNote error={c.error || a.error} />
        <ul className="divide-y divide-slate-100">
          {c.data && c.data.consents.map((x) => (
            <li key={x.type} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><div className="font-medium">{x.type.replace(/_/g, ' ').toLowerCase().replace(/^./, (s) => s.toUpperCase())}</div><div className="text-sm text-slate-600">Allows AirEyes to {x.purpose}.</div>{x.changedAt && <div className="text-xs text-slate-500">Changed {fmt(x.changedAt)}</div>}</div>
              <div className="flex items-center gap-2">
                {x.granted && ['LOCATION', 'DOCTOR_SHARING', 'COMMUNITY_LOCATION'].includes(x.type) && <div className="w-36"><Select value={x.precision || 'approximate'} onChange={(e) => set(x.type, true, e.target.value)} options={[{ value: 'approximate', label: 'Approximate' }, { value: 'exact', label: 'Exact' }, { value: 'none', label: 'Hidden' }]} /></div>}
                <Button kind={x.granted ? 'secondary' : 'primary'} onClick={() => set(x.type, !x.granted)}>{x.granted ? 'Withdraw' : 'Allow'}</Button>
                <Badge color={x.granted ? 'green' : 'slate'}>{x.granted ? 'allowed' : 'off'}</Badge>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Consent history">
        <Table rows={h.data && h.data.history.slice(0, 30)} cols={[{ label: 'When', render: (r) => fmt(r.changed_at) }, { label: 'Permission', render: (r) => r.consent_type.toLowerCase().replace(/_/g, ' ') }, { label: 'Change', render: (r) => (r.granted ? 'allowed' : 'withdrawn') }, { label: 'Policy', key: 'policy_version' }]} />
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Download my data">
          <p className="text-sm text-slate-600">A complete copy of your AirEyes data in a machine-readable JSON file.</p>
          <Button className="mt-3" kind="secondary" onClick={() => download('/privacy/export', 'aireyes-my-data.json').catch((e) => a.setError(e))}>Download JSON</Button>
        </Card>
        <Card title="Delete some data">
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await a.run(() => api.post('/privacy/erase', erase), (r) => `${r.message}: ${Object.values(r.deleted).reduce((x, y) => x + y, 0)} item(s)`); setErase({ ...erase, confirm: '' }); }}>
            <Field label="What"><Select value={erase.category} onChange={(e) => setErase({ ...erase, category: e.target.value })} options={CATS.map(([value, label]) => ({ value, label }))} /></Field>
            <Field label='Type "ERASE" to confirm'><Input value={erase.confirm} onChange={(e) => setErase({ ...erase, confirm: e.target.value })} /></Field>
            <Button type="submit" kind="danger" disabled={erase.confirm !== 'ERASE'} busy={a.busy}>Delete permanently</Button>
          </form>
          {a.ok && <Alert kind="ok">{a.ok}</Alert>}
        </Card>
      </div>
      <Card title="Delete my account">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/privacy/delete-account', del))) signOutLocal('Your account and data were deleted.'); }}>
          <Alert kind="warn">This removes your account and all your data. It cannot be undone. Security logs keep only an anonymous reference.</Alert>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Password"><Input type="password" value={del.password} onChange={(e) => setDel({ ...del, password: e.target.value })} required autoComplete="current-password" /></Field>
            <Field label='Type "DELETE MY ACCOUNT"'><Input value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} /></Field>
          </div>
          <Button type="submit" kind="danger" disabled={del.confirm !== 'DELETE MY ACCOUNT'} busy={a.busy}>Delete account</Button>
        </form>
      </Card>
    </Page>
  );
}
