import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { Check, Eye, EyeOff, Stethoscope, UserRound } from 'lucide-react';
import { Button, ErrorNote, Field, Input, cx } from '../../ui/kit';
import AuthShell from './AuthShell';

export function strength(pw) {
  let classes = 0;
  [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].forEach((r) => { if (r.test(pw)) classes += 1; });
  if (pw.length < 12 || classes < 3) return { label: 'Too weak', pct: Math.min(40, pw.length * 3), color: 'bg-red-500' };
  if (pw.length < 16) return { label: 'OK', pct: 70, color: 'bg-amber-500' };
  return { label: 'Strong', pct: 100, color: 'bg-emerald-500' };
}

/** Password box with show/hide and a live strength meter. */
export function SecretInput({ value, onChange, autoComplete = 'current-password', ...p }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <Input type={show ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} className="pr-11" {...p} />
      <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  );
}

export function PasswordInput({ value, onChange, policy, autoComplete = 'new-password', label = 'Password' }) {
  const s = strength(value);
  const checks = [[value.length >= ((policy && policy.minLength) || 12), `${(policy && policy.minLength) || 12}+ characters`], [/[a-z]/.test(value) && /[A-Z]/.test(value), 'Upper and lower case'], [/\d/.test(value), 'A number'], [/[^A-Za-z0-9]/.test(value), 'A symbol']];
  return (
    <Field label={label} hint={policy ? `${policy.rules.join('. ')}.` : undefined}>
      <SecretInput value={value} onChange={onChange} autoComplete={autoComplete} required minLength={12} maxLength={128} />
      {value && (
        <>
          <div className="mt-2.5 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-1.5 rounded-full transition-all ${s.color}`} style={{ width: `${s.pct}%` }} /></div><span className="w-16 text-right text-xs font-medium text-slate-600">{s.label}</span></div>
          <ul className="mt-2 grid grid-cols-2 gap-1 text-xs">{checks.map(([ok, t]) => <li key={t} className={ok ? 'flex items-center gap-1 text-emerald-700' : 'flex items-center gap-1 text-slate-400'}><Check size={12} strokeWidth={3} />{t}</li>)}</ul>
        </>
      )}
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
    <AuthShell title="Create your account" subtitle="It takes a minute. We will e-mail you a code to confirm your address." footer={<>Already registered? <Link className="font-medium text-brand-700 hover:underline" to="/signin">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <div role="radiogroup" aria-label="I am a" className="grid grid-cols-2 gap-2">
          {[['PATIENT', 'Patient or carer', 'Track air and symptoms', UserRound], ['DOCTOR', 'Doctor', 'Needs verification', Stethoscope]].map(([v, t, d, Icon]) => (
            <button key={v} type="button" role="radio" aria-checked={f.accountType === v} onClick={() => setF({ ...f, accountType: v })}
              className={cx('flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition', f.accountType === v ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-200 hover:border-slate-300')}>
              <Icon size={18} className={f.accountType === v ? 'text-brand-600' : 'text-slate-400'} />
              <span className="text-sm font-semibold text-ink">{t}</span><span className="text-xs text-slate-500">{d}</span>
            </button>
          ))}
        </div>
        <Field label="Full name"><Input value={f.fullName} onChange={set('fullName')} autoComplete="name" required maxLength={120} /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></Field>
        <Field label="Mobile (optional)" hint="International format, for example +923001234567"><Input value={f.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" /></Field>
        <PasswordInput value={f.password} onChange={set('password')} policy={info.data && info.data.passwordPolicy} />
        <label className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600"><input type="checkbox" checked={f.acceptTerms} onChange={set('acceptTerms')} className="mt-0.5 shrink-0" required />
          <span>I understand AirEyes gives environmental information, not medical advice, and I agree to the privacy notice. I can withdraw each permission later.</span></label>
        <ErrorNote error={a.error} />
        <Button type="submit" size="lg" busy={a.busy} className="w-full">Create account</Button>
      </form>
    </AuthShell>
  );
}
