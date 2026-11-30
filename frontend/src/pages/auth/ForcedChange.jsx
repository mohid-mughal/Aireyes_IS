import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { Button, ErrorNote, Field, Input } from '../../ui/kit';
import AuthShell from './AuthShell';
import { PasswordInput, SecretInput } from './Register';

export default function ForcedChange() {
  const { signOutLocal, logout } = useAuth();
  const info = useApi('/public/info');
  const [f, setF] = useState({ currentPassword: '', newPassword: '' });
  const a = useAction();
  async function submit(e) {
    e.preventDefault();
    if (await a.run(() => api.post('/security/password', f))) signOutLocal('Password changed. Please sign in with your new password.');
  }
  return (
    <AuthShell title="Time to change your password" subtitle={`Passwords expire after ${info.data ? info.data.passwordPolicy.maxAgeDays : 90} days, or an administrator asked for a change. You cannot reuse a recent password.`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Current password"><SecretInput value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} autoComplete="current-password" required /></Field>
        <PasswordInput value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} policy={info.data && info.data.passwordPolicy} />
        <ErrorNote error={a.error} />
        <Button type="submit" size="lg" busy={a.busy} className="w-full">Change password</Button>
        <Button kind="subtle" className="w-full" onClick={logout}>Sign out</Button>
      </form>
    </AuthShell>
  );
}
