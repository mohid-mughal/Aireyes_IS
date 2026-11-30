import { useEffect, useState } from 'react';
import { api, qs } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { fmt, fmtTime } from '../../lib/format';
import { Alert, Badge, Button, Card, Confirm, Empty, ErrorNote, Field, Input, Page, QR, Select } from '../../ui/kit';

const SCOPES = [['PROFILE', 'Health profile'], ['ENVIRONMENT', 'Air exposure history'], ['SYMPTOMS', 'Symptom journal'], ['REPORTS', 'Consultation reports I share']];

export default function Doctors() {
  const [q, setQ] = useState('');
  const docs = useApi(`/links/doctors${qs({ q })}`);
  const links = useApi('/links');
  const [code, setCode] = useState(null);
  const a = useAction();
  const pending = (links.data ? links.data.links : []).filter((l) => l.status === 'PENDING');
  const active = (links.data ? links.data.links : []).filter((l) => l.status === 'ACTIVE');
  const past = (links.data ? links.data.links : []).filter((l) => !['PENDING', 'ACTIVE'].includes(l.status));
  return (
    <Page title="My doctors" subtitle="Connect with a verified doctor and decide exactly what they can see, for how long. You can remove access at any time and it stops immediately.">
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Connect with your doctor">
          <p className="text-sm text-slate-600">Create a one-time code and show it to your doctor. It works once, expires in 15 minutes, and gives them nothing until you approve.</p>
          <ErrorNote error={a.error} />
          {code ? (
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <QR text={code.qrPayload} size={160} />
              <div><div className="font-mono text-2xl tracking-widest">{code.code}</div><div className="text-xs text-slate-500">valid until {fmtTime(code.expiresAt)}</div></div>
            </div>
          ) : <Button className="mt-3" busy={a.busy} onClick={async () => setCode(await a.run(() => api.post('/links/codes')))}>Create link code</Button>}
        </Card>
        <Card title="Verified doctors">
          <Input placeholder="Search by name, specialty or hospital" value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto text-sm">
            {docs.data && docs.data.doctors.map((d) => (
              <li key={d.id} className="rounded-lg border border-slate-100 p-2"><div className="font-medium">{d.full_name} <Badge color="green">verified</Badge></div><div className="text-xs text-slate-600">{d.qualification} · {d.specialty} · {d.affiliation}</div><div className="text-xs text-slate-500">{d.clinic_address} · {d.clinic_contact}</div></li>
            ))}
            {docs.data && !docs.data.doctors.length && <Empty>No verified doctors found.</Empty>}
          </ul>
        </Card>
      </div>
      {pending.map((l) => <Approve key={l.id} link={l} onDone={links.reload} />)}
      <Card title="Doctors with access">
        {!active.length && <Empty>No doctor can see your data.</Empty>}
        <ul className="divide-y divide-slate-100">
          {active.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <div className="font-medium">{l.doctor_name} <span className="text-xs text-slate-500">{l.specialty} · {l.affiliation}</span></div>
                <div className="mt-1 flex flex-wrap gap-1">{l.scope.map((s) => <Badge key={s} color="blue">{(SCOPES.find((x) => x[0] === s) || [s, s])[1]}</Badge>)}<Badge>locations: {l.location_precision}</Badge><Badge>{l.expires_at ? `until ${fmt(l.expires_at)}` : 'no end date'}</Badge></div>
              </div>
              <Confirm text="Remove this doctor's access now?" onConfirm={async () => { await api.post(`/links/${l.id}/revoke`); links.reload(); }}>Remove access</Confirm>
            </li>
          ))}
        </ul>
      </Card>
      {past.length > 0 && <Card title="History"><ul className="space-y-1 text-sm">{past.map((l) => <li key={l.id}>{l.doctor_name} · <Badge>{l.status.toLowerCase()}</Badge> · requested {fmt(l.requested_at)}</li>)}</ul></Card>}
    </Page>
  );
}

function Approve({ link, onDone }) {
  const [scope, setScope] = useState(['ENVIRONMENT', 'SYMPTOMS']);
  const [precision, setPrecision] = useState('approximate');
  const [until, setUntil] = useState('');
  const [consent, setConsent] = useState(null);
  const a = useAction();
  useEffect(() => { api.get('/consents').then((c) => setConsent(c.consents.find((x) => x.type === 'DOCTOR_SHARING'))).catch(() => {}); }, []);
  async function approve() {
    if (!consent || !consent.granted) await api.put('/consents', { type: 'DOCTOR_SHARING', granted: true, precision });
    if (await a.run(() => api.post(`/links/${link.id}/approve`, { scope, locationPrecision: precision, ...(until ? { expiresAt: new Date(until).toISOString() } : {}) }))) onDone();
  }
  return (
    <Card title={`${link.doctor_name} wants to connect`} className="border-amber-300">
      <Alert kind="warn">Only approve if you gave your code to this doctor ({link.specialty}, {link.affiliation}). Requested {fmt(link.requested_at)}.</Alert>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <div className="space-y-1 text-sm"><div className="font-medium">They may see</div>{SCOPES.map(([k, label]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={scope.includes(k)} onChange={() => setScope(scope.includes(k) ? scope.filter((x) => x !== k) : [...scope, k])} />{label}</label>)}</div>
        <Field label="Locations shown as"><Select value={precision} onChange={(e) => setPrecision(e.target.value)} options={[{ value: 'none', label: 'Hidden' }, { value: 'approximate', label: 'Approximate (~1 km)' }, { value: 'exact', label: 'Exact' }]} /></Field>
        <Field label="Access ends (optional)"><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} min={new Date(Date.now() + 86400_000).toISOString().slice(0, 10)} /></Field>
      </div>
      <ErrorNote error={a.error} />
      <div className="mt-3 flex gap-2"><Button busy={a.busy} disabled={!scope.length} onClick={approve}>Approve</Button><Button kind="secondary" onClick={async () => { await api.post(`/links/${link.id}/reject`); onDone(); }}>Reject</Button></div>
      <p className="mt-2 text-xs text-slate-500">Doctors get read-only access. Every time they open your data it is recorded.</p>
    </Card>
  );
}
