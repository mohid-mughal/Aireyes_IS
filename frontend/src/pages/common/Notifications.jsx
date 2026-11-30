import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { ago } from '../../lib/format';
import { Bell, BellOff, CheckCheck, Mail, Moon, Save, Settings2, Smartphone } from 'lucide-react';
import { Alert, Badge, Button, Card, Empty, ErrorNote, Field, Input, Page, Toggle } from '../../ui/kit';

export default function Notifications() {
  const list = useApi('/notifications');
  const prefs = useApi('/notifications/preferences');
  const a = useAction();
  const [p, setP] = useState(null);
  useEffect(() => {
    if (prefs.data) {
      const x = prefs.data.preferences;
      setP({ emailEnabled: x.email_enabled, inappEnabled: x.inapp_enabled, quietStart: x.quiet_start ? x.quiet_start.slice(0, 5) : '', quietEnd: x.quiet_end ? x.quiet_end.slice(0, 5) : '', aqiThreshold: x.aqi_threshold, subscribedTypes: x.subscribed_types });
    }
  }, [prefs.data]);
  const toggle = (t) => setP({ ...p, subscribedTypes: p.subscribedTypes.includes(t) ? p.subscribedTypes.filter((x) => x !== t) : [...p.subscribedTypes, t] });
  return (
    <Page title="Notifications" icon={Bell} subtitle="Air-quality alerts, plan reminders and security notices." actions={<Button kind="secondary" icon={CheckCheck} onClick={async () => { await api.post('/notifications/read', {}); list.reload(); }}>Mark all read</Button>}>
      <Card icon={Bell} title="Inbox">
        <ErrorNote error={list.error} />
        {list.data && !list.data.items.length && <Empty icon={BellOff} title="You are all caught up">Alerts about the air, your plans and your account appear here.</Empty>}
        <ul className="divide-y divide-slate-100">
          {list.data && list.data.items.map((n) => (
            <li key={n.id} className="flex gap-3 py-3.5">
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.read_at ? 'bg-slate-200' : 'bg-brand-500 ring-4 ring-brand-100'}`} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{n.title}</span><Badge>{n.type.replace(/_/g, ' ').toLowerCase()}</Badge><span className="text-xs text-slate-500">{ago(n.created_at)}</span></div>
                <p className="text-sm text-slate-600">{n.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {p && (
        <Card icon={Settings2} title="Preferences">
          <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); await a.run(() => api.put('/notifications/preferences', { ...p, quietStart: p.quietStart || null, quietEnd: p.quietEnd || null, aqiThreshold: Number(p.aqiThreshold), subscribedTypes: p.subscribedTypes.filter((t) => t !== 'SECURITY') }), 'Preferences saved.'); }}>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2.5"><Smartphone size={16} className="text-slate-400" />In-app<Toggle checked={p.inappEnabled} onChange={(v) => setP({ ...p, inappEnabled: v })} label="In-app notifications" /></label>
              <label className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2.5"><Mail size={16} className="text-slate-400" />E-mail<Toggle checked={p.emailEnabled} onChange={(v) => setP({ ...p, emailEnabled: v })} label="E-mail notifications" /></label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Alert me when AQI reaches"><Input type="number" min={50} max={300} value={p.aqiThreshold} onChange={(e) => setP({ ...p, aqiThreshold: e.target.value })} /></Field>
              <Field label="Quiet hours from" hint="Non-urgent e-mails wait until quiet hours end"><Input type="time" value={p.quietStart} onChange={(e) => setP({ ...p, quietStart: e.target.value })} /></Field>
              <Field label="Quiet hours until"><Input type="time" value={p.quietEnd} onChange={(e) => setP({ ...p, quietEnd: e.target.value })} /></Field>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              {prefs.data.types.map((t) => (
                <label key={t} className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5"><input type="checkbox" disabled={t === 'SECURITY'} checked={t === 'SECURITY' || p.subscribedTypes.includes(t)} onChange={() => toggle(t)} />{t.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}{t === 'SECURITY' && ' (always on)'}</label>
              ))}
            </div>
            <ErrorNote error={a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}
            <Button type="submit" icon={Save} busy={a.busy}>Save preferences</Button>
          </form>
        </Card>
      )}
    </Page>
  );
}
