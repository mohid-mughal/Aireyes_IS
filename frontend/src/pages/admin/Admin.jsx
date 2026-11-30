import { BadgeCheck, Database, Flag, LayoutDashboard, ScrollText, ShieldAlert, Users as UsersIcon } from 'lucide-react';
import { useState } from 'react';
import { api, qs, request } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { fmt } from '../../lib/format';
import { Alert, Badge, Button, Card, Empty, ErrorNote, Field, Input, Page, Select, Table, Tabs, Textarea } from '../../ui/kit';

const SEV = { INFO: 'slate', LOW: 'blue', MEDIUM: 'amber', HIGH: 'red', CRITICAL: 'red' };
const askReason = (what) => {
  // eslint-disable-next-line no-alert
  const r = window.prompt(`Reason for ${what} (recorded in the audit log):`);
  return r && r.trim().length >= 5 ? r.trim() : null;
};

export function Overview() {
  const s = useApi('/admin/stats');
  const v = useApi('/admin/audit/verify');
  const d = s.data;
  return (
    <Page icon={LayoutDashboard} title="Administration" subtitle="Accounts, doctor verification and security monitoring. Administrators cannot see patient health data.">
      <ErrorNote error={s.error} />
      {d && (
        <div className="grid gap-3 sm:grid-cols-4">
          <Card><div className="text-xs text-slate-500">Users</div><div className="text-2xl font-semibold">{d.users.reduce((a, b) => a + b.n, 0)}</div></Card>
          <Card><div className="text-xs text-slate-500">Doctors awaiting review</div><div className="text-2xl font-semibold">{d.pendingDoctors}</div></Card>
          <Card><div className="text-xs text-slate-500">Accounts locked now</div><div className="text-2xl font-semibold">{d.lockedAccounts}</div></Card>
          <Card><div className="text-xs text-slate-500">Open security events</div><div className="text-2xl font-semibold">{d.openSecurityEvents.reduce((a, b) => a + b.n, 0)}</div><div className="mt-1 flex flex-wrap gap-1">{d.openSecurityEvents.map((e) => <Badge key={e.severity} color={SEV[e.severity]}>{e.severity.toLowerCase()} {e.n}</Badge>)}</div></Card>
        </div>
      )}
      <Card title="Audit log integrity">
        {v.data && (v.data.intact ? <Alert kind="ok">Hash chain intact across {v.data.entries} entries. No record has been altered or removed.</Alert> : <Alert kind="error">Chain broken at entry #{v.data.firstBrokenId}. A critical security event was raised.</Alert>)}
        <Button className="mt-3" kind="secondary" onClick={v.reload}>Verify again</Button>
      </Card>
      {d && <Card title="Accounts by role and status"><Table rows={d.users} cols={[{ label: 'Role', key: 'role' }, { label: 'Status', key: 'status' }, { label: 'Count', key: 'n' }]} /></Card>}
    </Page>
  );
}

export function Users() {
  const { user } = useAuth();
  const [f, setF] = useState({ email: '', role: '', status: '' });
  const [q, setQ] = useState({});
  const list = useApi(`/admin/users${qs(q)}`);
  const a = useAction();
  const act = async (path, body, what) => { const reason = askReason(what); if (!reason) return; await a.run(() => api.post(path, { ...body, reason }), (r) => r.message); list.reload(); };
  return (
    <Page icon={UsersIcon} title="Users" subtitle="Search is by exact e-mail only, because addresses are stored encrypted.">
      <Card>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setQ({ email: f.email || undefined, role: f.role || undefined, status: f.status || undefined }); }}>
          <div className="w-64"><Field label="E-mail"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field></div>
          <div className="w-40"><Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={['', 'PATIENT', 'DOCTOR', 'MODERATOR', 'ADMINISTRATOR']} /></Field></div>
          <div className="w-48"><Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} options={['', 'ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED']} /></Field></div>
          <Button type="submit">Search</Button>
        </form>
      </Card>
      <ErrorNote error={list.error || a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}
      <Card>
        <Table rows={list.data && list.data.users} cols={[
          { label: 'User', render: (u) => <><div className="font-medium">{u.name}</div><div className="text-xs text-slate-500">{u.email}</div></> },
          { label: 'Role', render: (u) => (u.id === user.id ? u.role : <Select value={u.role} onChange={(e) => act(`/admin/users/${u.id}/role`, { role: e.target.value }, `changing the role to ${e.target.value}`)} options={['PATIENT', 'DOCTOR', 'MODERATOR', 'ADMINISTRATOR']} />) },
          { label: 'Status', render: (u) => <div className="flex flex-wrap gap-1"><Badge color={u.status === 'ACTIVE' ? 'green' : 'amber'}>{u.status.toLowerCase()}</Badge>{u.locked && <Badge color="red">locked</Badge>}{u.mfa_enabled && <Badge color="blue">2FA</Badge>}</div> },
          { label: 'Last sign-in', render: (u) => fmt(u.last_login_at) },
          { label: 'Actions', render: (u) => u.id !== user.id && (
            <div className="flex flex-wrap gap-1">
              {u.locked && <Button kind="ghost" onClick={() => act(`/admin/users/${u.id}/unlock`, {}, 'unlocking')}>Unlock</Button>}
              {u.status === 'SUSPENDED' ? <Button kind="ghost" onClick={() => act(`/admin/users/${u.id}/status`, { status: 'ACTIVE' }, 'reactivating')}>Reactivate</Button> : <Button kind="ghost" onClick={() => act(`/admin/users/${u.id}/status`, { status: 'SUSPENDED' }, 'suspending')}>Suspend</Button>}
              <Button kind="ghost" onClick={() => act(`/admin/users/${u.id}/force-password-change`, {}, 'forcing a password change')}>Force password change</Button>
              <Button kind="ghost" onClick={() => act(`/admin/users/${u.id}/revoke-sessions`, {}, 'ending all sessions')}>End sessions</Button>
            </div>
          ) },
        ]} />
      </Card>
    </Page>
  );
}

export function Verification() {
  const [status, setStatus] = useState('PENDING');
  const list = useApi(`/admin/doctors?status=${status}`);
  const [flash, setFlash] = useState('');
  return (
    <Page icon={BadgeCheck} title="Doctor verification" subtitle="Check each licence against the registration authority before approving. Every decision and document view is logged.">
      <Tabs value={status} onChange={setStatus} tabs={['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED_OR_EXPIRED'].map((s) => ({ value: s, label: s.toLowerCase().replace(/_/g, ' ') }))} />
      <ErrorNote error={list.error} />{flash && <Alert kind="ok">{flash}</Alert>}
      {list.data && !list.data.doctors.length && <Card><Empty>No applications here.</Empty></Card>}
      {list.data && list.data.doctors.map((d) => <DoctorReview key={d.user_id} d={d} onDone={(m) => { setFlash(m); list.reload(); }} />)}
    </Page>
  );
}

function DoctorReview({ d, onDone }) {
  const [reason, setReason] = useState('');
  const a = useAction();
  const hasDocs = d.documents.length > 0;
  async function view(doc) {
    const { blob } = await request('GET', `/admin/doctors/credentials/${doc.id}`, undefined, { blob: true });
    const url = URL.createObjectURL(new Blob([blob], { type: doc.mime }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function decide(decision) {
    const r = await a.run(() => api.post(`/admin/doctors/${d.user_id}/decision`, { decision, reason }));
    if (r) { setReason(''); onDone(`${d.full_name}: ${r.message || 'decision saved'}`); }
  }
  const short = reason.trim().length < 5;
  return (
    <Card title={d.full_name} actions={<Badge>{d.verification_status.toLowerCase().replace(/_/g, ' ')}</Badge>}>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        {[['Qualification', d.qualification], ['Specialty', d.specialty], ['Licence no.', d.license_no], ['Authority', d.reg_authority], ['Affiliation', d.affiliation], ['Clinic', `${d.clinic_address} · ${d.clinic_contact}`], ['Applied', fmt(d.created_at)]].map(([k, v]) => <div key={k} className="break-words"><dt className="inline text-slate-500">{k}: </dt><dd className="inline">{v}</dd></div>)}
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">{d.documents.map((doc) => <Button key={doc.id} kind="secondary" onClick={() => view(doc)}>{doc.doc_type} ({Math.max(1, Math.round(doc.size_bytes / 1024))} KB)</Button>)}{!hasDocs && <span className="text-sm text-slate-500">No documents uploaded yet. Approval needs at least one credential document.</span>}</div>
      <div className="mt-3 space-y-2">
        <Textarea placeholder="Reason / evidence checked (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <ErrorNote error={a.error} />
        <div className="flex flex-wrap gap-2">
          <Button kind="primary" busy={a.busy} disabled={short || !hasDocs} title={!hasDocs ? 'Needs a credential document' : undefined} onClick={() => decide('VERIFIED')}>Approve</Button>
          <Button kind="secondary" busy={a.busy} disabled={short} onClick={() => decide('REJECTED')}>Reject</Button>
          <Button kind="danger" busy={a.busy} disabled={short} onClick={() => decide('SUSPENDED_OR_EXPIRED')}>Suspend</Button>
        </div>
      </div>
      {d.reviews.length > 0 && <ul className="mt-3 text-xs text-slate-500">{d.reviews.map((r, i) => <li key={i}>{fmt(r.decided_at)} · {r.decision.toLowerCase().replace(/_/g, ' ')} · {r.reason}</li>)}</ul>}
    </Card>
  );
}

export function Events() {
  const [open, setOpen] = useState('true');
  const list = useApi(`/admin/security-events?open=${open}`);
  return (
    <Page icon={ShieldAlert} title="Security events" subtitle="Lockouts, brute force, token theft, access denials, intrusion attempts and configuration problems. High and critical events are also e-mailed to the security contacts.">
      <Tabs value={open} onChange={setOpen} tabs={[{ value: 'true', label: 'Open' }, { value: 'false', label: 'All' }]} />
      <Card>
        <ErrorNote error={list.error} />
        <Table rows={list.data && list.data.events} empty="No open events." cols={[
          { label: 'When', render: (e) => <span className="whitespace-nowrap text-xs">{fmt(e.created_at)}</span> },
          { label: 'Severity', render: (e) => <Badge color={SEV[e.severity]}>{e.severity}</Badge> },
          { label: 'Event', render: (e) => <code className="text-xs">{e.event_type}</code> },
          { label: 'Details', render: (e) => <span className="block max-w-xs text-xs break-words text-slate-600">{Object.entries(e.details || {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ').slice(0, 160) || '—'}</span> },
          { label: 'Source', render: (e) => <span className="text-xs">{e.ip_hash ? `ip#${e.ip_hash.slice(0, 8)}` : '—'}{e.user_id ? ` · user ${e.user_id.slice(0, 8)}` : ''}</span> },
          { label: '', render: (e) => (e.acknowledged_at ? <span className="text-xs text-slate-500">ack {fmt(e.acknowledged_at)}</span> : <Button kind="ghost" onClick={async () => { await api.post(`/admin/security-events/${e.id}/ack`); list.reload(); }}>Acknowledge</Button>) },
        ]} />
      </Card>
    </Page>
  );
}

export function Audit() {
  const [f, setF] = useState({ action: '', actorId: '' });
  const [q, setQ] = useState({});
  const list = useApi(`/admin/audit${qs(q)}`);
  return (
    <Page icon={ScrollText} title="Audit log" subtitle="Append-only and hash-chained: every row includes the hash of the one before, so any edit or deletion is detectable.">
      <Card>
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setQ({ action: f.action || undefined, actorId: f.actorId || undefined }); }}>
          <div className="w-56"><Field label="Action starts with"><Input value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} placeholder="doctor.patient" /></Field></div>
          <div className="w-80"><Field label="Actor ID"><Input value={f.actorId} onChange={(e) => setF({ ...f, actorId: e.target.value })} /></Field></div>
          <Button type="submit">Filter</Button>
        </form>
      </Card>
      <Card>
        <ErrorNote error={list.error} />
        <Table rows={list.data && list.data.entries} cols={[
          { label: '#', key: 'id' }, { label: 'When', render: (e) => <span className="whitespace-nowrap text-xs">{fmt(e.created_at)}</span> },
          { label: 'Actor', render: (e) => <span className="text-xs">{e.actor_role || '—'} {e.actor_id ? e.actor_id.slice(0, 8) : ''}</span> },
          { label: 'Action', render: (e) => <code className="text-xs">{e.action}</code> },
          { label: 'Target', render: (e) => <span className="text-xs">{e.target_type || ''} {e.target_id ? String(e.target_id).slice(0, 8) : ''}</span> },
          { label: 'Outcome', render: (e) => <Badge color={e.outcome === 'SUCCESS' ? 'green' : 'amber'}>{e.outcome.toLowerCase()}</Badge> },
          { label: 'Hash', render: (e) => <code className="text-[10px] text-slate-500">{e.row_hash.slice(0, 12)}</code> },
        ]} />
      </Card>
    </Page>
  );
}

export function Sources() {
  const s = useApi('/admin/sources');
  const [n, setN] = useState({ message: '', sourceId: '', validTo: '' });
  const a = useAction();
  return (
    <Page icon={Database} title="Data sources & notices" subtitle="Mark a provider as degraded or down and tell users about data problems.">
      <Card title="Sources">
        <Table rows={s.data && s.data.sources} cols={[
          { label: 'Name', key: 'name' }, { label: 'Type', key: 'source_type' }, { label: 'Coverage', key: 'coverage' },
          { label: 'Status', render: (x) => <Select value={x.status} onChange={async (e) => { await api.put(`/admin/sources/${x.id}`, { status: e.target.value }); s.reload(); }} options={['active', 'degraded', 'down']} /> },
        ]} />
      </Card>
      <Card title="Notices">
        <form className="space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/admin/notices', { message: n.message, ...(n.sourceId ? { sourceId: n.sourceId } : {}), ...(n.validTo ? { validTo: new Date(n.validTo).toISOString() } : {}) }))) { setN({ message: '', sourceId: '', validTo: '' }); s.reload(); } }}>
          <Field label="Message shown to users"><Textarea value={n.message} onChange={(e) => setN({ ...n, message: e.target.value })} maxLength={500} required /></Field>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-72"><Field label="About source"><Select value={n.sourceId} onChange={(e) => setN({ ...n, sourceId: e.target.value })} options={[{ value: '', label: 'General' }, ...((s.data && s.data.sources) || []).map((x) => ({ value: x.id, label: x.name }))]} /></Field></div>
            <Field label="Until"><Input type="datetime-local" value={n.validTo} onChange={(e) => setN({ ...n, validTo: e.target.value })} /></Field>
            <Button type="submit" busy={a.busy}>Publish</Button>
          </div>
          <ErrorNote error={a.error} />
        </form>
        <ul className="mt-3 space-y-1 text-sm">{s.data && s.data.notices.map((x) => <li key={x.id} className="flex items-center gap-2">{x.message} <span className="text-xs text-slate-500">{fmt(x.valid_from)}{x.valid_to ? ` – ${fmt(x.valid_to)}` : ''}</span><Button kind="ghost" onClick={async () => { await api.del(`/admin/notices/${x.id}`); s.reload(); }}>Remove</Button></li>)}</ul>
      </Card>
    </Page>
  );
}

export function Moderation() {
  const [status, setStatus] = useState('OPEN');
  const q = useApi(`/moderation/queue?status=${status}`);
  const hist = useApi('/moderation/history');
  const [notes, setNotes] = useState({});
  const a = useAction();
  return (
    <Page icon={Flag} title="Moderation" subtitle="Review flagged community content. You see pseudonyms only and no health data. Hidden content is kept so a decision can be reversed.">
      <Tabs value={status} onChange={setStatus} tabs={[{ value: 'OPEN', label: 'Open' }, { value: 'ESCALATED', label: 'Escalated' }, { value: 'RESOLVED', label: 'Resolved' }]} />
      <ErrorNote error={q.error || a.error} />
      {q.data && !q.data.items.length && <Card><Empty>Nothing to review.</Empty></Card>}
      {q.data && q.data.items.map((i) => (
        <Card key={i.target_id} title={`${i.target_type} · flagged ${i.flag_count}×`} actions={<div className="flex gap-1">{i.reasons.map((r) => <Badge key={r} color="amber">{r}</Badge>)}</div>}>
          {i.content ? <><p className="text-sm whitespace-pre-wrap">{i.content.text}</p><p className="mt-1 text-xs text-slate-500">{i.content.author} · {fmt(i.content.createdAt)} · status {i.content.status}</p></> : <p className="text-sm text-slate-500">Content no longer exists.</p>}
          {i.notes.length > 0 && <ul className="mt-2 text-xs text-slate-600">{i.notes.map((n, k) => <li key={k}>“{n}”</li>)}</ul>}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1"><Input placeholder="Decision notes (required)" value={notes[i.target_id] || ''} onChange={(e) => setNotes({ ...notes, [i.target_id]: e.target.value })} /></div>
            {['keep', 'hide', 'warn', 'escalate', 'restore'].map((act) => (
              <Button key={act} kind={act === 'hide' ? 'danger' : 'secondary'} disabled={(notes[i.target_id] || '').trim().length < 3} busy={a.busy}
                onClick={async () => { if (await a.run(() => api.post('/moderation/act', { targetType: i.target_type, targetId: i.target_id, action: act, notes: notes[i.target_id] }))) { q.reload(); hist.reload(); } }}>{act}</Button>
            ))}
          </div>
        </Card>
      ))}
      <Card title="Recent decisions">
        <Table rows={hist.data && hist.data.actions.slice(0, 50)} cols={[{ label: 'When', render: (x) => fmt(x.created_at) }, { label: 'Target', render: (x) => `${x.target_type} ${x.target_id.slice(0, 8)}` }, { label: 'Action', key: 'action' }, { label: 'Notes', key: 'notes' }]} />
      </Card>
    </Page>
  );
}
