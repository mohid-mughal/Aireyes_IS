import { useEffect, useState } from 'react';
import { BadgeCheck, Building2, Clock, Eye, History, Phone, QrCode, Search, ShieldCheck, Stethoscope, UserCheck, UserX } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { fmt, fmtTime, initials } from '../../lib/format';
import { Alert, Badge, Button, Card, Chips, Confirm, Empty, ErrorNote, Field, Input, Page, QR, Select } from '../../ui/kit';

const SCOPES = [['PROFILE', 'Health profile'], ['ENVIRONMENT', 'Air exposure history'], ['SYMPTOMS', 'Symptom journal'], ['REPORTS', 'Consultation reports I share']];
const scopeLabel = (s) => (SCOPES.find((x) => x[0] === s) || [s, s])[1];

function Avatar({ name }) {
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-brand-500 text-sm font-semibold text-white">{initials(name)}</span>;
}

export default function Doctors() {
  const [q, setQ] = useState('');
  const docs = useApi(`/links/doctors${qs({ q })}`);
  const links = useApi('/links');
  const [code, setCode] = useState(null);
  const a = useAction();
  const all = links.data ? links.data.links : [];
  const pending = all.filter((l) => l.status === 'PENDING');
  const active = all.filter((l) => l.status === 'ACTIVE');
  const past = all.filter((l) => !['PENDING', 'ACTIVE'].includes(l.status));
  return (
    <Page title="My doctors" icon={Stethoscope} subtitle="Connect with a verified doctor and decide exactly what they can see, and for how long. You can remove access at any time and it stops immediately.">
      {pending.map((l) => <Approve key={l.id} link={l} onDone={links.reload} />)}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card icon={QrCode} title="Connect with your doctor" description="Three steps, and you stay in control.">
          <ol className="mb-4 space-y-2 text-sm text-slate-600">
            {['Create a one-time code here.', 'Show the code or QR to your doctor. It works once and expires in 15 minutes.', 'Approve their request and choose what they may see.'].map((t, i) => (
              <li key={t} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{i + 1}</span>{t}</li>
            ))}
          </ol>
          <ErrorNote error={a.error} />
          {code ? (
            <div className="flex flex-wrap items-center gap-5 rounded-2xl border border-brand-100 bg-brand-50/50 p-4">
              <QR text={code.qrPayload} size={150} />
              <div>
                <div className="text-xs font-medium text-slate-500">Your code</div>
                <div className="font-mono text-3xl font-semibold tracking-[0.2em] text-ink">{code.code}</div>
                <div className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Clock size={12} />Valid until {fmtTime(code.expiresAt)}</div>
                <Button className="mt-3" kind="secondary" size="sm" onClick={async () => setCode(await a.run(() => api.post('/links/codes')))}>New code</Button>
              </div>
            </div>
          ) : <Button icon={QrCode} busy={a.busy} onClick={async () => setCode(await a.run(() => api.post('/links/codes')))}>Create link code</Button>}
        </Card>
        <Card icon={BadgeCheck} title="Verified doctors" description="Every doctor here was checked by an administrator.">
          <span className="relative block">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
            <Input className="pl-10" placeholder="Search by name, specialty or hospital" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search doctors" />
          </span>
          <ul className="mt-3 max-h-72 space-y-2 overflow-y-auto scrollbar-thin">
            {docs.data && docs.data.doctors.map((d) => (
              <li key={d.id} className="flex gap-3 rounded-xl border border-slate-100 p-3">
                <Avatar name={d.full_name} />
                <div className="min-w-0 text-sm">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold">{d.full_name}<Badge color="green" icon={BadgeCheck}>Verified</Badge></div>
                  <div className="text-xs text-slate-600">{[d.qualification, d.specialty].filter(Boolean).join(' · ')}</div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                    {d.affiliation && <span className="flex items-center gap-1"><Building2 size={11} />{d.affiliation}</span>}
                    {d.clinic_contact && <span className="flex items-center gap-1"><Phone size={11} />{d.clinic_contact}</span>}
                  </div>
                </div>
              </li>
            ))}
            {docs.data && !docs.data.doctors.length && <Empty>No verified doctors match your search.</Empty>}
          </ul>
        </Card>
      </div>
      <Card icon={ShieldCheck} title="Doctors with access">
        {!active.length ? <Empty icon={Stethoscope} title="No doctor can see your data">When you approve a doctor, they appear here with exactly what they can see.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {active.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-4 py-4 first:pt-0 last:pb-0">
                <Avatar name={l.doctor_name} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{l.doctor_name} <span className="text-xs font-normal text-slate-500">{[l.specialty, l.affiliation].filter(Boolean).join(' · ')}</span></div>
                  <div className="mt-1.5 flex flex-wrap gap-1">{l.scope.map((s) => <Badge key={s} color="blue" icon={Eye}>{scopeLabel(s)}</Badge>)}<Badge>Locations: {l.location_precision}</Badge><Badge icon={Clock}>{l.expires_at ? `Until ${fmt(l.expires_at)}` : 'No end date'}</Badge></div>
                </div>
                <Confirm icon={UserX} text="Remove this doctor's access now?" onConfirm={async () => { await api.post(`/links/${l.id}/revoke`); links.reload(); }}>Remove access</Confirm>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {past.length > 0 && (
        <Card icon={History} title="History">
          <ul className="space-y-2 text-sm">{past.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2"><span className="font-medium">{l.doctor_name}</span><Badge>{l.status.charAt(0) + l.status.slice(1).toLowerCase()}</Badge><span className="text-xs text-slate-500">Requested {fmt(l.requested_at)}</span></li>)}</ul>
        </Card>
      )}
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
    if (await a.run(async () => {
      if (!consent || !consent.granted) await api.put('/consents', { type: 'DOCTOR_SHARING', granted: true, precision });
      return api.post(`/links/${link.id}/approve`, { scope, locationPrecision: precision, ...(until ? { expiresAt: new Date(until).toISOString() } : {}) });
    })) onDone();
  }
  return (
    <section className="rounded-2xl border-2 border-amber-200 bg-gradient-to-br from-amber-50/80 to-white p-5 shadow-soft animate-rise sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={link.doctor_name} />
        <div className="min-w-0 flex-1"><h2 className="font-semibold">{link.doctor_name} wants to connect</h2><p className="text-xs text-slate-500">{[link.specialty, link.affiliation].filter(Boolean).join(' · ')} · requested {fmt(link.requested_at)}</p></div>
        <Badge color="amber">Waiting for you</Badge>
      </div>
      <div className="mt-4"><Alert kind="warn">Only approve if you gave your code to this doctor.</Alert></div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Field group label="They may see" className="md:col-span-3"><Chips size="sm" multiple options={SCOPES.map(([value, label]) => ({ value, label }))} value={scope} onChange={setScope} /></Field>
        <Field label="Locations shown as"><Select value={precision} onChange={(e) => setPrecision(e.target.value)} options={[{ value: 'none', label: 'Hidden' }, { value: 'approximate', label: 'Approximate (~1 km)' }, { value: 'exact', label: 'Exact' }]} /></Field>
        <Field label="Access ends (optional)"><Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} min={new Date(Date.now() + 86400_000).toISOString().slice(0, 10)} /></Field>
      </div>
      <ErrorNote error={a.error} />
      <div className="mt-4 flex flex-wrap gap-2"><Button icon={UserCheck} busy={a.busy} disabled={!scope.length} onClick={approve}>Approve</Button><Button kind="secondary" icon={UserX} onClick={async () => { await api.post(`/links/${link.id}/reject`); onDone(); }}>Reject</Button></div>
      <p className="mt-3 text-xs text-slate-500">Doctors get read-only access. Every time they open your data, it is recorded.</p>
    </section>
  );
}
