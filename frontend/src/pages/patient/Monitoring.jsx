import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, download, qs } from '../../lib/api';
import { locate, useAction, useApi } from '../../lib/hooks';
import { daysAgo, fmt, today } from '../../lib/format';
import { Alert, AqiPill, Badge, Button, Card, Confirm, ErrorNote, Field, Input, Page, Table } from '../../ui/kit';

export default function Monitoring() {
  const st = useApi('/monitoring');
  const [range, setRange] = useState({ from: daysAgo(2), to: today() });
  const recs = useApi(`/monitoring/records${qs({ from: `${range.from}T00:00:00Z`, to: `${range.to}T23:59:59Z` })}`);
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
  return (
    <Page title="Personal monitoring" subtitle="An hourly record of the modelled air quality at your location. It only runs with your permission, and you can pause, edit or delete it at any time.">
      <Card title="Status" actions={s && <Badge color={s.state === 'ACTIVE' ? 'green' : s.state === 'PAUSED' ? 'amber' : 'slate'}>{s.state.replace('_', ' ')}</Badge>}>
        <ErrorNote error={st.error || a.error} />
        {s && s.state === 'CONSENT_NEEDED' && (
          <Alert>Monitoring needs two permissions: <b>location</b> {s.consents.location ? '✓' : '✗'} and <b>personal monitoring</b> {s.consents.monitoring ? '✓' : '✗'}. <Link className="font-semibold underline" to="/privacy">Review permissions</Link></Alert>
        )}
        {s && (
          <div className="mt-3 flex flex-wrap gap-2">
            {s.state === 'OFF' && <Button busy={a.busy} onClick={() => set({ active: true, paused: false })}>Start monitoring</Button>}
            {s.state === 'ACTIVE' && <Button kind="secondary" busy={a.busy} onClick={() => set({ paused: true })}>Pause</Button>}
            {s.state === 'PAUSED' && <Button busy={a.busy} onClick={() => set({ paused: false })}>Resume</Button>}
            {(s.state === 'ACTIVE' || s.state === 'PAUSED') && <Button kind="ghost" onClick={() => set({ active: false })}>Stop</Button>}
            {s.lastLocationAt && <span className="self-center text-xs text-slate-500">Last location {fmt(s.lastLocationAt)}</span>}
          </div>
        )}
      </Card>
      <Card title="Hourly records" actions={<>
        <Button kind="secondary" onClick={() => download(`/monitoring/export.csv${qs({ from: `${range.from}T00:00:00Z`, to: `${range.to}T23:59:59Z` })}`, 'aireyes-history.csv')}>Export CSV</Button>
        <Confirm text="Delete all records in this period?" onConfirm={async () => { const ids = (recs.data.records || []).map((r) => r.id); if (ids.length) await api.post('/monitoring/records/delete', { ids }); recs.reload(); }}>Delete period</Confirm>
      </>}>
        <div className="mb-3 flex flex-wrap gap-3">
          <Field label="From"><Input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
          <Field label="To"><Input type="date" value={range.to} max={today()} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        </div>
        <ErrorNote error={recs.error} />
        {recs.data && <p className="mb-2 text-xs text-slate-500">Hours without a record are left empty; AirEyes never fills gaps with guesses.</p>}
        <Table rows={recs.data && recs.data.records} empty="No records in this period." cols={[
          { label: 'Hour', render: (r) => fmt(r.hourStart) },
          { label: 'AQI', render: (r) => <AqiPill aqi={r.aqi} category={r.category} /> },
          { label: 'Quality', render: (r) => <span className="text-xs">{r.sourceType} · {r.status}{r.locationStale && ' · old location'}{r.transition && ' · moving'}{r.manual && ' · manual'}</span> },
          { label: 'Notes', render: (r) => <Notes r={r} onSaved={recs.reload} /> },
        ]} />
      </Card>
    </Page>
  );
}

function Notes({ r, onSaved }) {
  const [v, setV] = useState(r.notes || '');
  const [edit, setEdit] = useState(false);
  if (!edit) return <button type="button" className="text-left text-xs text-slate-600 hover:underline" onClick={() => setEdit(true)}>{r.notes || (r.indoor ? 'Indoors' : 'Add note')}{r.editedAt && ' (edited)'}</button>;
  return (
    <form className="flex gap-1" onSubmit={async (e) => { e.preventDefault(); await api.patch(`/monitoring/records/${r.id}`, { notes: v || null }); setEdit(false); onSaved(); }}>
      <Input value={v} onChange={(e) => setV(e.target.value)} maxLength={500} /><Button type="submit" kind="secondary">Save</Button>
    </form>
  );
}
