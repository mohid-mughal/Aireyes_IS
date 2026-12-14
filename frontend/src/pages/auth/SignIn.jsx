import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction } from '../../lib/hooks';
import { Alert, Button, ErrorNote, Field, Input, Tabs } from '../../ui/kit';
import AuthShell from './AuthShell';
import { SecretInput } from './Register';

export default function SignIn() {
  const { accept, notice, setNotice } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [method, setMethod] = useState('totp');
  const [code, setCode] = useState('');
  const a = useAction();

  async function submit(e) {
    e.preventDefault(); setNotice('');
    const r = await a.run(() => api.post('/auth/login', { email, password }, { auth: false }));
    if (!r) return;
    if (r.mfaRequired) { setChallenge(r.challengeId); setPassword(''); return; }
    accept(r); nav('/');
  }
  async function verify(e) {
    e.preventDefault();
    const r = await a.run(() => api.post('/auth/mfa/verify', { challengeId: challenge, method, code: code.trim() }, { auth: false }));
    if (r) { accept(r); nav('/'); }
  }
  const locked = a.error && a.error.code === 'ACCOUNT_LOCKED';

  if (challenge) {
    return (
      <AuthShell title="Two-step verification" subtitle="Your password was correct. Confirm it is you with your second factor.">
        <Tabs value={method} onChange={(m) => { setMethod(m); setCode(''); a.setError(null); }} tabs={[{ value: 'totp', label: 'Authenticator app' }, { value: 'email', label: 'E-mail code' }, { value: 'recovery', label: 'Recovery code' }]} />
        <form onSubmit={verify} className="space-y-4">
          {method === 'email' && (
            <Button kind="secondary" onClick={() => a.run(() => api.post('/auth/mfa/email-code', { challengeId: challenge }, { auth: false }), 'If the sign-in step is still valid, a code is on its way.')}>Send me a code</Button>
          )}
          <Field label={method === 'recovery' ? 'Recovery code (XXXX-XXXX)' : '6-digit code'}>
            <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode={method === 'recovery' ? 'text' : 'numeric'} autoComplete="one-time-code" autoFocus required maxLength={20} />
          </Field>
          {a.ok && <Alert kind="ok">{a.ok}</Alert>}
          <ErrorNote error={a.error} />
          <Button type="submit" size="lg" busy={a.busy} className="w-full">Verify and sign in</Button>
          <button type="button" className="text-sm text-slate-500 hover:underline" onClick={() => { setChallenge(null); a.setError(null); }}>Start again</button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to see the air around you and plan your day." footer={<>New to AirEyes? <Link className="font-medium text-brand-700 hover:underline" to="/register">Create an account</Link><span className="mt-2 block"><a className="font-medium text-brand-700 hover:underline" href="/try">Try the prototype with sample data</a> (no account needed)</span></>}>
      {notice && <Alert>{notice}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></Field>
        <Field label="Password"><SecretInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
        {locked ? (
          <Alert kind="warn" title="Account temporarily locked">
            {a.error.message}
            <div className="mt-2"><Link className="font-semibold underline" to={`/unlock?email=${encodeURIComponent(email)}`}>Unlock it now with an e-mailed code</Link></div>
            <div className="mt-1 text-xs">If you did not make these attempts, someone may be guessing your password. Unlocking also trusts this device, so you will not be locked out again by others.</div>
          </Alert>
        ) : <ErrorNote error={a.error} />}
        {a.error && a.error.code === 'EMAIL_NOT_VERIFIED' && <Link className="text-sm font-medium text-brand-700 underline" to={`/verify?email=${encodeURIComponent(email)}`}>Enter my verification code</Link>}
        <Button type="submit" size="lg" busy={a.busy} className="w-full">Sign in</Button>
      </form>
      <div className="flex justify-between border-t border-slate-100 pt-4 text-sm">
        <Link className="text-brand-700 hover:underline" to="/forgot">Forgot password?</Link>
        <Link className="text-brand-700 hover:underline" to="/unlock">Locked out?</Link>
      </div>
    </AuthShell>
  );
}
