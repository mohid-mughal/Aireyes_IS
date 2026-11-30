import { BadgeCheck, Building2, FileText, Stethoscope, UserRound, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, download, qs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { daysAgo, fmt, fmtDate, today } from '../../lib/format';
import { Alert, AqiPill, Badge, Button, Card, Confirm, Empty, ErrorNote, Field, Input, Loading, Page, Select, Table } from '../../ui/kit';
import { AqiLine } from '../../ui/Charts';

function Gate({ children }) {
  const app = useApi('/doctor/application');
  const { user } = useAuth();
  if (!user.mfaEnabled) return <Page icon={Stethoscope} title="Doctor console"><Alert kind="warn">Set up two-step verification in <Link className="underline" to="/security">Account security</Link> first. It is required for doctors.</Alert></Page>;
  if (app.loading) return <Loading />;
  const st = app.data && app.data.application && app.data.application.verification_status;
  if (st !== 'VERIFIED') return <Page icon={Stethoscope} title="Doctor console"><Alert kind="warn" title={`Verification: ${st ? st.toLowerCase().replace(/_/g, ' ') : 'not submitted'}`}>Patients and their data become available after an administrator verifies your licence. <Link className="font-semibold underline" to="/doctor/application">Open your application</Link></Alert></Page>;
  return children;
}

export function Application() {
  const app = useApi('/doctor/application');
  const [f, setF] = useState(null);
  const [doc, setDoc] = useState({ docType: 'LICENSE', file: null });
  const a = useAction(); const u = useAction();
  useEffect(() => {
    const x = app.data && app.data.application;
    setF({ fullName: x ? x.full_name : '', qualification: x ? x.qualification : '', specialty: x ? x.specialty : '', licenseNo: x ? x.license_no : '', regAuthority: x ? x.reg_authority : 'PMDC', affiliation: x ? x.affiliation : '', clinicAddress: x ? x.clinic_address : '', clinicContact: x ? x.clinic_contact : '' });
  }, [app.data]);
  if (!f) return <Loading />;
  const x = app.data && app.data.application;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Page icon={BadgeCheck} title="Professional verification" subtitle="Only verified doctors can connect with patients. Your licence number and documents are encrypted and seen only by administrators.">
      {x && <Alert kind={x.verification_status === 'VERIFIED' ? 'ok' : 'info'} title={`Status: ${x.verification_status.toLowerCase().replace(/_/g, ' ')}`}>{x.verification_expires_at && `Valid until ${fmtDate(x.verification_expires_at)}. `}Changing your licence details sends the application back for review.</Alert>}
      <Card title="Details">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.put('/doctor/application', f), (r) => r.message)) app.reload(); }}>
          <Field label="Full name (as registered)"><Input value={f.fullName} onChange={set('fullName')} required /></Field>
          <Field label="Qualifications"><Input value={f.qualification} onChange={set('qualification')} required /></Field>
          <Field label="Specialty"><Input value={f.specialty} onChange={set('specialty')} required /></Field>
          <Field label="Licence / registration number"><Input value={f.licenseNo} onChange={set('licenseNo')} required pattern="[A-Za-z0-9\-/]{3,40}" /></Field>
          <Field label="Registration authority"><Input value={f.regAuthority} onChange={set('regAuthority')} required /></Field>
          <Field label="Hospital / affiliation"><Input value={f.affiliation} onChange={set('affiliation')} required /></Field>
          <Field label="Clinic address"><Input value={f.clinicAddress} onChange={set('clinicAddress')} required /></Field>
          <Field label="Clinic phone"><Input value={f.clinicContact} onChange={set('clinicContact')} required /></Field>
          <div className="sm:col-span-2"><ErrorNote error={a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}<Button type="submit" busy={a.busy} className="mt-2">Submit for review</Button></div>
        </form>
      </Card>
      <Card title="Supporting documents">
        <Table rows={app.data && app.data.documents} empty="No documents yet." cols={[{ label: 'Type', key: 'doc_type' }, { label: 'File', render: (r) => `${r.mime} · ${Math.round(r.size_bytes / 1024)} KB` }, { label: 'SHA-256', render: (r) => <code className="text-xs">{r.sha256.slice(0, 16)}…</code> }, { label: 'Uploaded', render: (r) => fmt(r.uploaded_at) }]} />
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (e) => {
          e.preventDefault(); if (!doc.file) return;
          const b64 = await new Promise((res) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result).split(',')[1]); rd.readAsDataURL(doc.file); });
          if (await u.run(() => api.post('/doctor/credentials', { docType: doc.docType, fileBase64: b64 }))) app.reload();
        }}>
          <div className="w-40"><Field label="Type"><Select value={doc.docType} onChange={(e) => setDoc({ ...doc, docType: e.target.value })} options={['LICENSE', 'DEGREE', 'ID', 'OTHER']} /></Field></div>
          <Field label="PDF, PNG or JPEG (max 3 MB)"><input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setDoc({ ...doc, file: e.target.files[0] })} /></Field>
          <Button type="submit" kind="secondary" busy={u.busy}>Upload</Button>
        </form>
        <ErrorNote error={u.error} />
      </Card>
      {app.data && app.data.reviews.length > 0 && <Card title="Review history"><ul className="space-y-1 text-sm">{app.data.reviews.map((r, i) => <li key={i}><Badge>{r.decision.toLowerCase()}</Badge> {fmt(r.decided_at)} — {r.reason}</li>)}</ul></Card>}
    </Page>
  );
}

export function Patients() {
  return <Gate><PatientsInner /></Gate>;
}
function PatientsInner() {
  const list = useApi('/doctor/patients');
  const [code, setCode] = useState('');
  const a = useAction();
  return (
    <Page icon={Users} title="My patients" subtitle="Patients who approved a connection. You see only what each patient chose to share, read-only, until they remove access. Every view is logged.">
      <Card title="Connect with a patient">
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/links/redeem', { code }), (r) => r.message)) setCode(''); }}>
          <div className="w-56"><Field label="Patient's link code"><Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX" required maxLength={12} /></Field></div>
          <Button type="submit" busy={a.busy}>Send request</Button>
        </form>
        <ErrorNote error={a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}
      </Card>
      <Card>
        <ErrorNote error={list.error} />
        <Table rows={list.data && list.data.patients} empty="No patients have approved access yet." cols={[
          { label: 'Patient', render: (r) => <Link className="font-medium text-brand-700 hover:underline" to={`/doctor/patients/${r.patient_id}`}>{r.name}</Link> },
          { label: 'Shared', render: (r) => <div className="flex flex-wrap gap-1">{r.scope.map((s) => <Badge key={s} color="blue">{s.toLowerCase()}</Badge>)}</div> },
          { label: 'Last symptom', render: (r) => (r.last_symptom_at ? fmt(r.last_symptom_at) : '—') },
          { label: 'Access until', render: (r) => (r.expires_at ? fmt(r.expires_at) : 'until revoked') },
        ]} />
      </Card>
    </Page>
  );
}

export function PatientView() {
  return <Gate><PatientViewInner /></Gate>;
}
function PatientViewInner() {
  const { id } = useParams();
  const [range, setRange] = useState({ from: daysAgo(14), to: today() });
  const s = useApi(`/doctor/patients/${id}/summary${qs({ from: `${range.from}T00:00:00Z`, to: `${range.to}T23:59:59Z` })}`);
  const d = s.data;
  return (
    <Page icon={UserRound} title={d ? d.patient.name : 'Patient'} subtitle="Read-only view of the information this patient chose to share." actions={<Link to="/doctor"><Button kind="secondary">← Patients</Button></Link>}>
      <ErrorNote error={s.error} />{s.loading && <Loading />}
      {d && (
        <>
          <Alert>Shared: {d.scope.join(', ').toLowerCase()} · locations {d.locationPrecision} · {d.expiresAt ? `access until ${fmt(d.expiresAt)}` : 'until the patient revokes it'}. AirEyes shows environmental context and self-reports; it does not diagnose.</Alert>
          {d.profile && (
            <Card title="Profile">
              <p className="text-sm">Age group: {d.profile.ageGroup || '—'} · usual outdoor time: {d.profile.usualOutdoorMinutes ? `${d.profile.usualOutdoorMinutes} min` : '—'} · activities: {d.profile.activities.join(', ') || '—'}</p>
              <ul className="mt-2 space-y-1">
                {d.profile.entries.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-2 text-sm"><Badge>{e.kind.toLowerCase()}</Badge>{e.label}
                    {e.provenance === 'CLINICIAN_CONFIRMED' ? <Badge color="green">clinician-confirmed</Badge> : (
                      <Confirm kind="primary" text="Mark as clinician-confirmed?" onConfirm={async () => { await api.post(`/doctor/patients/${id}/entries/${e.id}/confirm`); s.reload(); }}>Confirm</Confirm>
                    )}</li>
                ))}
              </ul>
            </Card>
          )}
          {d.timeline && (
            <Card title="Timeline" actions={<><Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /><Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></>}>
              <div className="mb-3 grid gap-2 text-sm sm:grid-cols-4">{[['Symptoms', d.timeline.stats.symptomCount], ['Severe', d.timeline.stats.severeCount], ['Mean AQI', d.timeline.stats.meanAqi ?? '—'], ['Missing hours', d.timeline.gapCount]].map(([k, v]) => <div key={k} className="rounded-lg bg-slate-50 p-2"><div className="text-xs text-slate-500">{k}</div><div className="text-lg font-semibold">{v}</div></div>)}</div>
              {d.scope.includes('ENVIRONMENT') && <AqiLine points={d.timeline.hours.filter((h) => h.environment).map((h) => ({ time: h.hour, value: h.environment.aqi }))} />}
              <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto text-sm">
                {d.timeline.hours.filter((h) => h.symptoms.length).reverse().map((h) => h.symptoms.map((x) => <li key={x.id}>{fmt(x.occurredAt)} {h.environment && <AqiPill aqi={h.environment.aqi} category={h.environment.category} />} “{x.text}” {x.intensity && `(${x.intensity.toLowerCase()})`}</li>))}
              </ul>
            </Card>
          )}
          {d.reports && <Card title="Shared reports"><ul className="space-y-1 text-sm">{d.reports.map((r) => <li key={r.id}><Link className="text-brand-700 underline" to={`/doctor/reports/${r.id}`}>{fmtDate(r.period_start)} – {fmtDate(r.period_end)}</Link> · until {fmt(r.expires_at)}</li>)}</ul>{!d.reports.length && <Empty>None shared.</Empty>}</Card>}
        </>
      )}
    </Page>
  );
}

export function DoctorReports() {
  return <Gate><DoctorReportsInner /></Gate>;
}
function DoctorReportsInner() {
  const { id } = useParams();
  const list = useApi('/doctor/reports');
  const one = useApi(id ? `/doctor/reports/${id}` : null);
  const r = one.data && one.data.report;
  return (
    <Page icon={FileText} title="Shared reports" subtitle="Reports patients shared with you. Read-only, time-limited and integrity-checked.">
      {id && (
        <Card title="Report" actions={r && <Button kind="secondary" onClick={() => download(`/doctor/reports/${id}/pdf`, 'report.pdf')}>Download PDF</Button>}>
          <ErrorNote error={one.error} />
          {r && (
            <div className="space-y-2 text-sm">
              <p>{fmtDate(r.period_start)} – {fmtDate(r.period_end)} · sections: {r.included_sections.join(', ').toLowerCase()}</p>
              <p className="text-xs text-slate-500">Integrity (SHA-256) verified: <code>{r.content_sha256.slice(0, 24)}…</code></p>
              <Alert>{r.content.notice}</Alert>
              {r.content.summary && <p>Symptoms {r.content.summary.symptomCount} (severe {r.content.summary.severeCount}) · mean AQI {r.content.summary.meanAqi ?? '—'} · symptom hours in unhealthy air {r.content.summary.symptomsDuringUnhealthyAir}</p>}
              {r.content.profile && <p>Profile: {r.content.profile.items.map((i) => `${i.label} (${i.provenance === 'CLINICIAN_CONFIRMED' ? 'confirmed' : 'self-reported'})`).join(', ') || 'none'}</p>}
              {r.content.symptoms && <ul className="max-h-64 space-y-1 overflow-y-auto">{r.content.symptoms.map((s, i) => <li key={i}>{fmt(s.occurredAt)} — “{s.text}”</li>)}</ul>}
            </div>
          )}
        </Card>
      )}
      <Card>
        <Table rows={list.data && list.data.reports} empty="No reports shared with you." cols={[
          { label: 'Patient', key: 'patient_name' },
          { label: 'Period', render: (x) => <Link className="text-brand-700 hover:underline" to={`/doctor/reports/${x.id}`}>{fmtDate(x.period_start)} – {fmtDate(x.period_end)}</Link> },
          { label: 'Shared', render: (x) => fmt(x.shared_at) },
          { label: 'Expires', render: (x) => fmt(x.expires_at) },
        ]} />
      </Card>
    </Page>
  );
}

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export function Clinics() {
  return <Gate><ClinicsInner /></Gate>;
}
function ClinicsInner() {
  const { user } = useAuth();
  const list = useApi(`/clinics?doctorId=${user.id}`);
  const empty = { name: '', address: '', consultMode: 'in-person', contact: '', availability: [] };
  const [f, setF] = useState(empty);
  const [edit, setEdit] = useState(null);
  const [slot, setSlot] = useState({ weekday: 1, start: '09:00', end: '13:00' });
  const a = useAction();
  async function save(e) {
    e.preventDefault();
    const body = { ...f }; if (!body.contact) delete body.contact;
    if (await a.run(() => (edit ? api.put(`/clinics/${edit}`, body) : api.post('/clinics', body)))) { setF(empty); setEdit(null); list.reload(); }
  }
  return (
    <Page icon={Building2} title="Clinics" subtitle="Where and when patients can see you. Shown on your public verified profile.">
      <Card title={edit ? 'Edit clinic' : 'Add clinic'}>
        <form className="space-y-3" onSubmit={save}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
            <Field label="Address"><Input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} required /></Field>
            <Field label="Consultation"><Select value={f.consultMode} onChange={(e) => setF({ ...f, consultMode: e.target.value })} options={['in-person', 'remote', 'both']} /></Field>
            <Field label="Phone"><Input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} /></Field>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-28"><Field label="Day"><Select value={slot.weekday} onChange={(e) => setSlot({ ...slot, weekday: Number(e.target.value) })} options={DAYS.slice(1).map((d, i) => ({ value: i + 1, label: d }))} /></Field></div>
            <Field label="From"><Input type="time" value={slot.start} onChange={(e) => setSlot({ ...slot, start: e.target.value })} /></Field>
            <Field label="To"><Input type="time" value={slot.end} onChange={(e) => setSlot({ ...slot, end: e.target.value })} /></Field>
            <Button kind="secondary" onClick={() => setF({ ...f, availability: [...f.availability, slot] })}>Add hours</Button>
          </div>
          <div className="flex flex-wrap gap-1">{f.availability.map((s, i) => <Badge key={i}>{DAYS[s.weekday]} {s.start}–{s.end} <button type="button" className="ml-1" onClick={() => setF({ ...f, availability: f.availability.filter((_, j) => j !== i) })}>✕</button></Badge>)}</div>
          <ErrorNote error={a.error} />
          <Button type="submit" busy={a.busy}>{edit ? 'Save' : 'Add clinic'}</Button>
        </form>
      </Card>
      <Card>
        <Table rows={list.data && list.data.clinics} cols={[
          { label: 'Clinic', render: (c) => <><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.address}</div></> },
          { label: 'Hours', render: (c) => c.availability.map((s) => `${DAYS[s.weekday]} ${s.start_time.slice(0, 5)}–${s.end_time.slice(0, 5)}`).join(', ') || '—' },
          { label: 'Mode', key: 'consult_mode' },
          { label: '', render: (c) => <div className="flex gap-1"><Button kind="ghost" onClick={() => { setEdit(c.id); setF({ name: c.name, address: c.address, consultMode: c.consult_mode, contact: c.contact || '', availability: c.availability.map((s) => ({ weekday: s.weekday, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) })) }); }}>Edit</Button><Confirm text="Delete?" onConfirm={async () => { await api.del(`/clinics/${c.id}`); list.reload(); }}>Delete</Confirm></div> },
        ]} />
      </Card>
    </Page>
  );
}
