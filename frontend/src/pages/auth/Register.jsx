import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { Button, ErrorNote, Field, Input, Select } from '../../ui/kit';
import AuthShell from './AuthShell';

export function strength(pw) {
  let classes = 0;
  [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].forEach((r) => { if (r.test(pw)) classes += 1; });
  if (pw.length < 12 || classes < 3) return { label: 'Too weak', pct: Math.min(40, pw.length * 3), color: 'bg-red-500' };
  if (pw.length < 16) return { label: 'OK', pct: 70, color: 'bg-amber-500' };
  return { label: 'Strong', pct: 100, color: 'bg-emerald-500' };
}

export function PasswordInput({ value, onChange, policy, autoComplete = 'new-password' }) {
  const s = strength(value);
  return (
    <Field label="Password" hint={policy ? `${policy.minLength}+ characters. ${policy.rules.join('. ')}.` : 'At least 12 characters'}>
      <Input type="password" value={value} onChange={onChange} autoComplete={autoComplete} required minLength={12} maxLength={128} />
      {value && <div className="mt-2 flex items-center gap-2"><div className="h-1.5 flex-1 rounded bg-slate-100"><div className={`h-1.5 rounded ${s.color}`} style={{ width: `${s.pct}%` }} /></div><span className="text-xs text-slate-600">{s.label}</span></div>}
    </Field>
  );
}

export default function Register() {
  const info = useApi('/public/info');
  const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', email: '', password: '', phone: '', accountType: 'PATIENT', acceptTerms: false });
  const a = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  async function submit(e) {
    e.preventDefault();
    const body = { ...f }; if (!body.phone) delete body.phone;
    const r = await a.run(() => api.post('/auth/register', body, { auth: false }));
    if (r) nav(`/verify?email=${encodeURIComponent(f.email)}`);
  }
  return (
    <AuthShell title="Create your account" footer={<>Already registered? <Link className="font-medium text-brand-700 hover:underline" to="/signin">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="I am a"><Select value={f.accountType} onChange={set('accountType')} options={[{ value: 'PATIENT', label: 'Patient or carer' }, { value: 'DOCTOR', label: 'Doctor (needs verification)' }]} /></Field>
        <Field label="Full name"><Input value={f.fullName} onChange={set('fullName')} autoComplete="name" required maxLength={120} /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></Field>
        <Field label="Mobile (optional)" hint="Format +923001234567"><Input value={f.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" /></Field>
        <PasswordInput value={f.password} onChange={set('password')} policy={info.data && info.data.passwordPolicy} />
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={f.acceptTerms} onChange={set('acceptTerms')} className="mt-1" required />
          <span>I understand AirEyes gives environmental information, not medical advice, and I agree to the privacy notice. I can withdraw each permission later.</span></label>
        <ErrorNote error={a.error} />
        <Button type="submit" busy={a.busy} className="w-full">Create account</Button>
      </form>
    </AuthShell>
  );
}
