import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { ago, fmt } from '../../lib/format';
import { Alert, Badge, Button, Card, Confirm, ErrorNote, Field, Input, Page, QR, Table } from '../../ui/kit';
import { PasswordInput } from '../auth/Register';

export default function Security() {
  const { user } = useAuth();
  return (
    <Page title="Account security" subtitle="Your password, two-step verification and signed-in devices.">
      <div className="grid gap-5 lg:grid-cols-2">
        <Mfa />
        <PasswordCard />
      </div>
      <Sessions />
      <Activity />
      {user.role === 'PATIENT' && <p className="text-xs text-slate-500">Tip: turn on two-step verification. Even if someone learns your password, they cannot sign in without your phone.</p>}
    </Page>
  );
}

function PasswordCard() {
  const { user, signOutLocal } = useAuth();
  const info = useApi('/public/info');
  const [f, setF] = useState({ currentPassword: '', newPassword: '' });
  const a = useAction();
  async function submit(e) {
    e.preventDefault();
    if (await a.run(() => api.post('/security/password', f))) signOutLocal('Password changed. You were signed out everywhere; sign in with the new password.');
  }
  return (
    <Card title="Password">
      <p className="mb-3 text-sm text-slate-600">
        {user.passwordExpiresInDays !== null ? <>Expires in <b>{user.passwordExpiresInDays}</b> day(s). </> : null}
        Changing it signs you out on every device.
      </p>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Current password"><Input type="password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} autoComplete="current-password" required /></Field>
        <PasswordInput value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} policy={info.data && info.data.passwordPolicy} />
        <ErrorNote error={a.error} />
        <Button type="submit" busy={a.busy}>Change password</Button>
      </form>
    </Card>
  );
}

function Mfa() {
  const { user, reload } = useAuth();
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState(null);
  const [off, setOff] = useState({ password: '', code: '' });
  const a = useAction();
  if (codes) {
    return (
      <Card title="Save your recovery codes">
        <Alert kind="warn">Each code works once if you lose your phone. They will not be shown again.</Alert>
        <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm">{codes.map((c) => <li key={c} className="rounded bg-slate-100 px-2 py-1">{c}</li>)}</ul>
        <div className="mt-3 flex gap-2">
          <Button kind="secondary" onClick={() => navigator.clipboard && navigator.clipboard.writeText(codes.join('\n'))}>Copy</Button>
          <Button onClick={() => { setCodes(null); reload(); }}>I have saved them</Button>
        </div>
      </Card>
    );
  }
  if (user.mfaEnabled) {
    return (
      <Card title="Two-step verification" actions={<Badge color="green">On</Badge>}>
        <p className="text-sm text-slate-600">Sign-in needs a code from your authenticator app (or a recovery code, or an e-mailed code).</p>
        {user.mfaRequired ? <p className="mt-3 text-sm text-slate-500">It is mandatory for your role and cannot be turned off.</p> : (
          <form className="mt-4 space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/security/mfa/disable', off))) reload(); }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Password"><Input type="password" value={off.password} onChange={(e) => setOff({ ...off, password: e.target.value })} required /></Field>
              <Field label="Current code"><Input value={off.code} onChange={(e) => setOff({ ...off, code: e.target.value })} inputMode="numeric" maxLength={6} required /></Field>
            </div>
            <ErrorNote error={a.error} />
            <Button type="submit" kind="secondary" busy={a.busy}>Turn off</Button>
          </form>
        )}
      </Card>
    );
  }
  return (
    <Card title="Two-step verification" actions={<Badge color={user.mfaRequired ? 'red' : 'slate'}>{user.mfaRequired ? 'Required' : 'Off'}</Badge>}>
      {!setup ? (
        <>
          <p className="text-sm text-slate-600">Use an authenticator app (Google Authenticator, Microsoft Authenticator, Aegis…) to generate a code at each sign-in.</p>
          <ErrorNote error={a.error} />
          <Button className="mt-3" busy={a.busy} onClick={async () => { const r = await a.run(() => api.post('/security/mfa/setup')); if (r) setSetup(r); }}>Set up</Button>
        </>
      ) : (
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const r = await a.run(() => api.post('/security/mfa/enable', { code })); if (r) setCodes(r.recoveryCodes); }}>
          <div className="flex flex-wrap items-center gap-4">
            <QR text={setup.otpauthUrl} />
            <div className="min-w-0 text-sm">
              <p>Scan the QR code, or type this key:</p>
              <code className="mt-1 block rounded bg-slate-100 px-2 py-1 font-mono text-xs break-all">{setup.secret.match(/.{1,4}/g).join(' ')}</code>
            </div>
          </div>
          <Field label="Code from the app"><Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} required autoComplete="one-time-code" /></Field>
          <ErrorNote error={a.error} />
          <Button type="submit" busy={a.busy}>Turn on</Button>
        </form>
      )}
    </Card>
  );
}

function Sessions() {
  const s = useApi('/security/sessions');
  const { signOutLocal } = useAuth();
  const a = useAction();
  return (
    <Card title="Signed-in devices" actions={<Confirm text="Sign out of every device, including this one?" busy={a.busy} onConfirm={async () => { if (await a.run(() => api.post('/security/sessions/revoke-all'))) signOutLocal('Signed out of every device.'); }}>Sign out everywhere</Confirm>}>
      <ErrorNote error={s.error || a.error} />
      <Table rows={s.data && s.data.sessions} cols={[
        { label: 'Device', render: (r) => <span className="text-xs">{(r.user_agent || 'Unknown').slice(0, 80)} {r.current && <Badge color="green">This device</Badge>}</span> },
        { label: 'Signed in', render: (r) => fmt(r.created_at) },
        { label: 'Last active', render: (r) => ago(r.last_seen_at) },
        { label: '2-step', render: (r) => (r.mfa_passed ? <Badge color="green">yes</Badge> : <Badge>no</Badge>) },
        { label: '', render: (r) => !r.current && <Button kind="ghost" onClick={async () => { await a.run(() => api.del(`/security/sessions/${r.id}`)); s.reload(); }}>End</Button> },
      ]} />
    </Card>
  );
}

function Activity() {
  const s = useApi('/security/activity');
  return (
    <Card title="Recent sign-in activity">
      <p className="mb-2 text-sm text-slate-600">If you see attempts you do not recognise, change your password and turn on two-step verification.</p>
      <Table rows={s.data && s.data.attempts} cols={[
        { label: 'When', render: (r) => fmt(r.created_at) },
        { label: 'Result', render: (r) => (r.success ? <Badge color="green">success</Badge> : <Badge color="red">failed</Badge>) },
        { label: 'Detail', render: (r) => r.reason.replace(/_/g, ' ').toLowerCase() },
      ]} />
    </Card>
  );
}
