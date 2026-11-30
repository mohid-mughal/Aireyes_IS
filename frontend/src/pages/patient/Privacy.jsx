import { useState } from 'react';
import { api, download } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { fmt } from '../../lib/format';
import { Bell, Download, Eraser, History, LocateFixed, Mic, ShieldCheck, Sparkles, Stethoscope, Trash2, Users, Activity, UserX } from 'lucide-react';
import { Alert, Badge, Button, Card, ErrorNote, Field, IconTile, Input, Page, Select, Table, Toggle } from '../../ui/kit';

const ICONS = { LOCATION: LocateFixed, PERSONAL_MONITORING: Activity, AI_PERSONALISATION: Sparkles, DOCTOR_SHARING: Stethoscope, COMMUNITY_LOCATION: Users, NOTIFICATIONS: Bell, MICROPHONE: Mic };
const NAMES = { LOCATION: 'Device location', PERSONAL_MONITORING: 'Personal monitoring', AI_PERSONALISATION: 'AI personalisation', DOCTOR_SHARING: 'Doctor sharing', COMMUNITY_LOCATION: 'Community report location', NOTIFICATIONS: 'Notifications', MICROPHONE: 'Microphone' };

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
    <Page title="Privacy & data" icon={ShieldCheck} subtitle="You decide what AirEyes may do. Each permission has one purpose, can be withdrawn at any time, and every change is recorded.">
      <Card icon={ShieldCheck} title="Permissions" description="Switch each one on or off. Changes take effect immediately.">
        <ErrorNote error={c.error || a.error} />
        <ul className="divide-y divide-slate-100">
          {c.data && c.data.consents.map((x) => {
            const Icon = ICONS[x.type] || ShieldCheck;
            return (
              <li key={x.type} className="flex flex-wrap items-center gap-4 py-4 first:pt-1 last:pb-1">
                <IconTile icon={Icon} tone={x.granted ? 'brand' : 'slate'} />
                <div className="min-w-0 flex-1 basis-56">
                  <div className="font-medium">{NAMES[x.type] || x.type}</div>
                  <div className="text-sm text-slate-600">Allows AirEyes to {x.purpose}.</div>
                  {x.changedAt && <div className="mt-0.5 text-xs text-slate-400">Changed {fmt(x.changedAt)}</div>}
                </div>
                <div className="flex items-center gap-3">
                  {x.granted && ['LOCATION', 'DOCTOR_SHARING', 'COMMUNITY_LOCATION'].includes(x.type) && <div className="w-36"><Select aria-label="Precision" value={x.precision || 'approximate'} onChange={(e) => set(x.type, true, e.target.value)} options={[{ value: 'approximate', label: 'Approximate' }, { value: 'exact', label: 'Exact' }, { value: 'none', label: 'Hidden' }]} /></div>}
                  <span className={x.granted ? 'w-14 text-right text-xs font-semibold text-brand-700' : 'w-14 text-right text-xs font-medium text-slate-400'}>{x.granted ? 'Allowed' : 'Off'}</span>
                  <Toggle checked={x.granted} onChange={(v) => set(x.type, v)} label={`${x.granted ? 'Withdraw' : 'Allow'} ${NAMES[x.type] || x.type}`} />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card icon={History} title="Consent history" description="Every change is recorded with the policy version in force.">
        <Table rows={h.data && h.data.history.slice(0, 30)} cols={[{ label: 'When', render: (r) => fmt(r.changed_at) }, { label: 'Permission', render: (r) => NAMES[r.consent_type] || r.consent_type }, { label: 'Change', render: (r) => (r.granted ? <Badge color="green">Allowed</Badge> : <Badge>Withdrawn</Badge>) }, { label: 'Policy', key: 'policy_version' }]} />
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card icon={Download} title="Download my data">
          <p className="text-sm text-slate-600">A complete copy of your AirEyes data in a machine-readable JSON file.</p>
          <Button className="mt-4" kind="secondary" icon={Download} onClick={() => download('/privacy/export', 'aireyes-my-data.json').catch((e) => a.setError(e))}>Download JSON</Button>
        </Card>
        <Card icon={Eraser} title="Delete some data">
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); await a.run(() => api.post('/privacy/erase', erase), (r) => `${r.message}: ${Object.values(r.deleted).reduce((x, y) => x + y, 0)} item(s)`); setErase({ ...erase, confirm: '' }); }}>
            <Field label="What"><Select value={erase.category} onChange={(e) => setErase({ ...erase, category: e.target.value })} options={CATS.map(([value, label]) => ({ value, label }))} /></Field>
            <Field label='Type "ERASE" to confirm'><Input value={erase.confirm} onChange={(e) => setErase({ ...erase, confirm: e.target.value })} /></Field>
            <Button type="submit" kind="danger" icon={Trash2} disabled={erase.confirm !== 'ERASE'} busy={a.busy}>Delete permanently</Button>
          </form>
          {a.ok && <Alert kind="ok">{a.ok}</Alert>}
        </Card>
      </div>
      <Card icon={UserX} title="Delete my account" className="border-rose-200">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/privacy/delete-account', del))) signOutLocal('Your account and data were deleted.'); }}>
          <Alert kind="warn">This removes your account and all your data. It cannot be undone. Security logs keep only an anonymous reference.</Alert>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Password"><Input type="password" value={del.password} onChange={(e) => setDel({ ...del, password: e.target.value })} required autoComplete="current-password" /></Field>
            <Field label='Type "DELETE MY ACCOUNT"'><Input value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} /></Field>
          </div>
          <Button type="submit" kind="danger" icon={UserX} disabled={del.confirm !== 'DELETE MY ACCOUNT'} busy={a.busy}>Delete account</Button>
        </form>
      </Card>
    </Page>
  );
}
