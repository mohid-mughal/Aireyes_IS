import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { Alert, Button, ErrorNote, Field, Input } from '../../ui/kit';
import AuthShell from './AuthShell';
import { PasswordInput } from './Register';

const back = <Link className="font-medium text-brand-700 hover:underline" to="/signin">Back to sign in</Link>;

export function Verify() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [email, setEmail] = useState(sp.get('email') || '');
  const [code, setCode] = useState('');
  const a = useAction(); const r = useAction();
  async function submit(e) {
    e.preventDefault();
    if (await a.run(() => api.post('/auth/verify-email', { email, code }, { auth: false }))) nav('/signin');
  }
  return (
    <AuthShell title="Verify your e-mail" subtitle="We sent a 6-digit code. It expires in 10 minutes." footer={back}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Code"><Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required /></Field>
        <ErrorNote error={a.error || r.error} />{r.ok && <Alert kind="ok">{r.ok}</Alert>}
        <Button type="submit" busy={a.busy} size="lg" className="w-full">Verify</Button>
        <Button kind="ghost" onClick={() => r.run(() => api.post('/auth/resend-verification', { email }, { auth: false }), (x) => x.message)}>Send a new code</Button>
      </form>
    </AuthShell>
  );
}

export function Forgot() {
  const info = useApi('/public/info');
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ email: '', code: '', newPassword: '' });
  const a = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function request(e) { e.preventDefault(); if (await a.run(() => api.post('/auth/password/forgot', { email: f.email }, { auth: false }))) setStep(2); }
  async function reset(e) { e.preventDefault(); if (await a.run(() => api.post('/auth/password/reset', f, { auth: false }))) nav('/signin'); }
  return (
    <AuthShell title="Reset your password" subtitle={step === 1 ? 'We will e-mail you a one-time code.' : 'If the address has an account, a code is on its way. Resetting signs you out everywhere.'} footer={back}>
      {step === 1 ? (
        <form onSubmit={request} className="space-y-4">
          <Field label="E-mail"><Input type="email" value={f.email} onChange={set('email')} required /></Field>
          <ErrorNote error={a.error} /><Button type="submit" busy={a.busy} size="lg" className="w-full">Send code</Button>
        </form>
      ) : (
        <form onSubmit={reset} className="space-y-4">
          <Field label="Code"><Input value={f.code} onChange={set('code')} inputMode="numeric" maxLength={6} required /></Field>
          <PasswordInput value={f.newPassword} onChange={set('newPassword')} policy={info.data && info.data.passwordPolicy} />
          <ErrorNote error={a.error} /><Button type="submit" busy={a.busy} size="lg" className="w-full">Set new password</Button>
        </form>
      )}
    </AuthShell>
  );
}

export function Unlock() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState(sp.get('email') || '');
  const [code, setCode] = useState('');
  const a = useAction();
  async function request(e) { e.preventDefault(); if (await a.run(() => api.post('/auth/unlock/request', { email }, { auth: false }))) setStep(2); }
  async function confirm(e) { e.preventDefault(); if (await a.run(() => api.post('/auth/unlock/confirm', { email, code }, { auth: false }))) nav('/signin'); }
  return (
    <AuthShell title="Unlock your account" subtitle="Accounts lock for a short, growing time after 3 wrong passwords. If someone else is trying to lock you out, an e-mailed code lets you back in straight away and trusts this device." footer={back}>
      {step === 1 ? (
        <form onSubmit={request} className="space-y-4">
          <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
          <ErrorNote error={a.error} /><Button type="submit" busy={a.busy} size="lg" className="w-full">E-mail me an unlock code</Button>
        </form>
      ) : (
        <form onSubmit={confirm} className="space-y-4">
          <Alert>If an account exists for {email}, we sent a code.</Alert>
          <Field label="Code"><Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} required /></Field>
          <ErrorNote error={a.error} /><Button type="submit" busy={a.busy} size="lg" className="w-full">Unlock</Button>
        </form>
      )}
    </AuthShell>
  );
}
