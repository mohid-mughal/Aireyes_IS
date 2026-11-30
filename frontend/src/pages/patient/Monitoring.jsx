import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Check, Clock, Download, LocateFixed, Pause, Play, ShieldCheck, Square, Trash2, X } from 'lucide-react';
import { api, download, qs } from '../../lib/api';
import { locate, useAction, useApi } from '../../lib/hooks';
import { daysAgo, fmt, today } from '../../lib/format';
import { Alert, AqiPill, Badge, Button, Card, Confirm, Empty, ErrorNote, Field, Input, Modal, Page, Stat, Table, cx } from '../../ui/kit';
import { AqiLine } from '../../ui/Charts';

const STATE = {
  ACTIVE: ['Recording', 'green', 'AirEyes logs the air at your location once an hour while the app is open.'],
  PAUSED: ['Paused', 'amber', 'Nothing is recorded until you resume. Your history is kept.'],
  OFF: ['Off', 'slate', 'Start monitoring to build your hourly exposure history and Air Story.'],
  CONSENT_NEEDED: ['Needs your permission', 'slate', 'Monitoring uses two permissions: your device location and personal monitoring.'],
};

export default function Monitoring() {
  const st = useApi('/monitoring');
  const [range, setRange] = useState({ from: daysAgo(2), to: today() });
  const rq = qs({ from: `${range.from}T00:00:00Z`, to: `${range.to}T23:59:59Z` });
  const recs = useApi(`/monitoring/records${rq}`);
  const [ask, setAsk] = useState(false);
  const a = useAction();
  const s = st.data;

  // while the page is open and monitoring is active, log the current hour from the device location
  useEffect(() => {
    if (!s || s.state !== 'ACTIVE') return undefined;
    const ping = () => locate().then((p) => api.post('/monitoring/ping', p)).then(() => recs.reload()).catch(() => {});
    ping();
    const t = setInterval(ping, 15 * 60_000);
    return () => clearInterval(t);
  }, [s && s.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (body) => a.run(() => api.put('/monitoring', body)).then(() => st.reload());
  async function enable() {
    setAsk(false);
    // explicit, purpose-specific consent for each permission, recorded in the consent history
    const r = await a.run(async () => {
      if (!s.consents.location) await api.put('/consents', { type: 'LOCATION', granted: true, precision: 'approximate' });
      if (!s.consents.monitoring) await api.put('/consents', { type: 'PERSONAL_MONITORING', granted: true });
      return api.put('/monitoring', { active: true, paused: false });
    }, 'Monitoring is on. Keep AirEyes open and it records the air once an hour.');
    if (r) st.reload();
  }
  const rows = useMemo(() => (recs.data ? recs.data.records : []), [recs.data]);
  const avg = rows.filter((r) => r.aqi !== null).length ? Math.round(rows.filter((r) => r.aqi !== null).reduce((x, r) => x + r.aqi, 0) / rows.filter((r) => r.aqi !== null).length) : null;
  const peak = rows.reduce((m, r) => (r.aqi !== null && r.aqi > (m ?? -1) ? r.aqi : m), null);
  const [label, color, text] = s ? STATE[s.state] : ['…', 'slate', ''];
  return (
    <Page title="Personal monitoring" icon={Activity} subtitle="An hourly record of the modelled air quality where you are. It runs only with your permission, and you can pause, edit or delete it at any time.">
      <section className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-soft animate-rise">
        <div className="flex flex-wrap items-center gap-5">
          <span className={cx('relative flex h-14 w-14 items-center justify-center rounded-2xl', s && s.state === 'ACTIVE' ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500')}>
            {s && s.state === 'ACTIVE' && <span className="absolute inset-0 animate-ping rounded-2xl bg-emerald-300/30" />}
            <Activity size={26} />
          </span>
          <div className="min-w-0 flex-1 basis-64">
            <div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Status</h2><Badge color={color}>{label}</Badge></div>
            <p className="mt-0.5 text-sm text-slate-600">{text}</p>
            {s && s.lastLocationAt && <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Clock size={12} />Last location {fmt(s.lastLocationAt)}</p>}
          </div>
          {s && (
            <div className="flex flex-wrap gap-2">
              {s.state === 'CONSENT_NEEDED' && <Button icon={Play} busy={a.busy} onClick={() => setAsk(true)}>Turn on monitoring</Button>}
              {s.state === 'OFF' && <Button icon={Play} busy={a.busy} onClick={() => set({ active: true, paused: false })}>Start monitoring</Button>}
              {s.state === 'ACTIVE' && <Button kind="secondary" icon={Pause} busy={a.busy} onClick={() => set({ paused: true })}>Pause</Button>}
              {s.state === 'PAUSED' && <Button icon={Play} busy={a.busy} onClick={() => set({ paused: false })}>Resume</Button>}
              {(s.state === 'ACTIVE' || s.state === 'PAUSED') && <Button kind="subtle" icon={Square} onClick={() => set({ active: false })}>Stop</Button>}
            </div>
          )}
        </div>
        {s && s.state === 'CONSENT_NEEDED' && (
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {[['Device location', s.consents.location, LocateFixed], ['Personal monitoring', s.consents.monitoring, ShieldCheck]].map(([t, ok, Icon]) => (
              <div key={t} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 text-sm">
                <Icon size={16} className="text-slate-400" /><span className="flex-1 font-medium">{t}</span>
                {ok ? <Badge color="green" icon={Check}>Allowed</Badge> : <Badge icon={X}>Not yet</Badge>}
              </div>
            ))}
          </div>
        )}
        <div className="mt-3"><ErrorNote error={st.error || a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}</div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Hours recorded" value={recs.data ? rows.length : '…'} icon={Clock} hint="In the selected period" />
        <Stat label="Average AQI" value={avg ?? '—'} icon={Activity} tone="sky" />
        <Stat label="Highest AQI" value={peak ?? '—'} icon={Activity} tone="amber" />
      </div>

      <Card icon={Clock} title="Hourly records" description="Hours without a record stay empty. AirEyes never fills gaps with guesses."
        actions={<>
          <Button kind="secondary" size="sm" icon={Download} onClick={() => download(`/monitoring/export.csv${rq}`, 'aireyes-history.csv').catch((e) => a.setError(e))}>Export CSV</Button>
          {rows.length > 0 && <Confirm size="sm" icon={Trash2} text={`Delete ${rows.length} record${rows.length === 1 ? '' : 's'}?`} onConfirm={async () => { await api.post('/monitoring/records/delete', { ids: rows.map((r) => r.id) }); recs.reload(); }}>Delete period</Confirm>}
        </>}>
        <div className="mb-4 flex flex-wrap gap-3">
          <Field label="From"><Input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
          <Field label="To"><Input type="date" value={range.to} max={today()} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        </div>
        <ErrorNote error={recs.error} />
        {rows.filter((r) => r.aqi !== null).length > 1 && <div className="mb-4"><AqiLine height={200} points={[...rows].sort((x, y) => new Date(x.hourStart) - new Date(y.hourStart)).map((r) => ({ time: r.hourStart, value: r.aqi }))} /></div>}
        {recs.data && !rows.length ? (
          <Empty icon={Clock} title="No records in this period">{s && s.state === 'ACTIVE' ? 'Your first record appears within a few minutes.' : 'Turn on monitoring above to start your hourly history.'}</Empty>
        ) : (
          <Table rows={rows} cols={[
            { label: 'Hour', render: (r) => <span className="whitespace-nowrap">{fmt(r.hourStart)}</span> },
            { label: 'AQI', render: (r) => <AqiPill aqi={r.aqi} category={r.category} /> },
            { label: 'Quality', render: (r) => <span className="text-xs text-slate-500">{r.sourceType === 'MODELED' ? 'Modelled' : r.sourceType} · {r.status.toLowerCase()}{r.locationStale && ' · old location'}{r.transition && ' · moving'}{r.manual && ' · manual'}</span> },
            { label: 'Notes', render: (r) => <Notes r={r} onSaved={recs.reload} /> },
          ]} />
        )}
      </Card>
      <p className="text-xs text-slate-500">You can review or withdraw each permission in <Link to="/privacy" className="font-medium text-brand-700 hover:underline">Privacy &amp; data</Link>.</p>

      <Modal open={ask} onClose={() => setAsk(false)} icon={ShieldCheck} title="Turn on personal monitoring?"
        footer={<><Button kind="secondary" onClick={() => setAsk(false)}>Not now</Button><Button icon={Check} busy={a.busy} onClick={enable}>Allow and start</Button></>}>
        <p>To build your hourly exposure history, AirEyes needs two permissions. Each is recorded, and you can withdraw either at any time.</p>
        <ul className="mt-3 space-y-2">
          <li className="flex gap-2"><LocateFixed size={16} className="mt-0.5 shrink-0 text-brand-600" /><span><b className="text-ink">Device location</b>: to look up the air where you are.</span></li>
          <li className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand-600" /><span><b className="text-ink">Personal monitoring</b>: to keep an encrypted hourly record that only you can see.</span></li>
        </ul>
      </Modal>
    </Page>
  );
}

function Notes({ r, onSaved }) {
  const [v, setV] = useState(r.notes || '');
  const [edit, setEdit] = useState(false);
  if (!edit) return <button type="button" className="text-left text-xs text-slate-500 hover:text-brand-700 hover:underline" onClick={() => setEdit(true)}>{r.notes || (r.indoor ? 'Indoors' : 'Add note')}{r.editedAt && ' (edited)'}</button>;
  return (
    <form className="flex min-w-56 gap-1" onSubmit={async (e) => { e.preventDefault(); await api.patch(`/monitoring/records/${r.id}`, { notes: v || null }); setEdit(false); onSaved(); }}>
      <Input value={v} onChange={(e) => setV(e.target.value)} maxLength={500} className="py-1.5" autoFocus /><Button type="submit" kind="secondary" size="sm">Save</Button>
    </form>
  );
}
