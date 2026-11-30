import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Download, Eye, FileText, Files, Send, Stethoscope, Trash2 } from 'lucide-react';
import { api, download } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { daysAgo, fmt, fmtDate, today } from '../../lib/format';
import { Alert, Badge, Button, Card, Chips, Confirm, Empty, ErrorNote, Field, Input, Page, Select, Table, cx } from '../../ui/kit';

const SECTIONS = [['SUMMARY', 'Summary'], ['PROFILE', 'Health profile'], ['SYMPTOMS', 'Symptom entries'], ['ENVIRONMENT', 'Hourly air exposure']];
const PERIODS = [{ value: '7', label: 'Last 7 days' }, { value: '14', label: 'Last 14 days' }, { value: '30', label: 'Last 30 days' }];

function Step({ n, title, active, done }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cx('flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold', done ? 'bg-emerald-500 text-white' : active ? 'bg-brand-600 text-white shadow-brand' : 'bg-slate-100 text-slate-500')}>{done ? '✓' : n}</span>
      <span className={cx('text-sm font-medium', active || done ? 'text-ink' : 'text-slate-400')}>{title}</span>
    </div>
  );
}

export default function Reports() {
  const list = useApi('/reports');
  const links = useApi('/links');
  const [f, setF] = useState({ periodStart: daysAgo(14), periodEnd: today(), sections: ['SUMMARY', 'SYMPTOMS', 'ENVIRONMENT'], precision: 'approximate' });
  const [period, setPeriod] = useState('14');
  const [preview, setPreview] = useState(null);
  const [share, setShare] = useState({ doctorId: '', expiresInDays: 7 });
  const a = useAction();
  const doctors = (links.data ? links.data.links : []).filter((l) => l.status === 'ACTIVE' && l.scope.includes('REPORTS'));
  return (
    <Page title="Consultation reports" icon={FileText} subtitle="Build a summary for an appointment, check exactly what it contains, then share it read-only with a linked doctor for a limited time.">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-3 shadow-soft sm:gap-6">
        <Step n={1} title="Build" active={!preview} done={!!preview} />
        <span className="hidden h-px w-10 bg-slate-200 sm:block" />
        <Step n={2} title="Check" active={!!preview} />
        <span className="hidden h-px w-10 bg-slate-200 sm:block" />
        <Step n={3} title="Share" active={!!preview && doctors.length > 0} />
      </div>
      <Card icon={Files} title="Build a report">
        <div className="space-y-4">
          <Field group label="Period"><Chips size="sm" options={PERIODS} value={period} onChange={(v) => { setPeriod(v); setF({ ...f, periodStart: daysAgo(Number(v)), periodEnd: today() }); }} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="From"><Input type="date" value={f.periodStart} max={f.periodEnd} onChange={(e) => { setPeriod(''); setF({ ...f, periodStart: e.target.value }); }} /></Field>
            <Field label="To"><Input type="date" value={f.periodEnd} max={today()} onChange={(e) => { setPeriod(''); setF({ ...f, periodEnd: e.target.value }); }} /></Field>
            <Field label="Locations"><Select value={f.precision} onChange={(e) => setF({ ...f, precision: e.target.value })} options={[{ value: 'none', label: 'Hidden' }, { value: 'approximate', label: 'Approximate' }, { value: 'exact', label: 'Exact' }]} /></Field>
          </div>
          <Field group label="Include"><Chips size="sm" multiple options={SECTIONS.map(([value, label]) => ({ value, label }))} value={f.sections} onChange={(v) => setF({ ...f, sections: v })} /></Field>
          <ErrorNote error={a.error} />
          <Button icon={Eye} busy={a.busy} disabled={!f.sections.length} onClick={async () => { const r = await a.run(() => api.post('/reports/preview', f)); if (r) { setPreview(r); list.reload(); } }}>Preview report</Button>
        </div>
      </Card>
      {preview && (
        <Card icon={Eye} title="Check what the doctor will see" actions={<Button kind="secondary" size="sm" icon={Download} onClick={() => download(`/reports/${preview.id}/pdf`, 'aireyes-report.pdf').catch((e) => a.setError(e))}>Download PDF</Button>}>
          <Alert>{preview.content.notice}</Alert>
          {preview.content.summary && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['Symptom entries', preview.content.summary.symptomCount], ['Severe', preview.content.summary.severeCount], ['Average AQI', preview.content.summary.meanAqi ?? '—'], ['Hours without air data', preview.content.summary.missingHours]].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3"><div className="text-xs text-slate-500">{k}</div><div className="text-xl font-semibold tabular-nums">{v}</div></div>
              ))}
            </div>
          )}
          {preview.content.profile && <p className="mt-3 text-sm"><b>Profile items:</b> {preview.content.profile.items.map((i) => `${i.label} (${i.provenance === 'CLINICIAN_CONFIRMED' ? 'confirmed' : 'self-reported'})`).join(', ') || 'none'}</p>}
          {preview.content.symptoms && preview.content.symptoms.length > 0 && <ul className="mt-3 max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-100 p-3 text-sm scrollbar-thin">{preview.content.symptoms.map((s, i) => <li key={i}><span className="text-xs font-medium text-slate-500">{fmt(s.occurredAt)}</span> “{s.text}”</li>)}</ul>}
          {preview.content.environment && <p className="mt-3 text-sm text-slate-600">{preview.content.environment.length} hourly air records included.</p>}
          <div className="mt-5 border-t border-slate-100 pt-5">
            <div className="mb-3 flex items-center gap-2 font-semibold"><Send size={16} className="text-brand-600" />Share</div>
            {!doctors.length ? <Alert kind="warn">To share, link with a doctor and allow “Consultation reports I share” in <Link className="font-semibold underline" to="/doctors">My doctors</Link>. You can still download the PDF.</Alert> : (
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-64"><Field label="Doctor"><Select value={share.doctorId} onChange={(e) => setShare({ ...share, doctorId: e.target.value })} options={[{ value: '', label: 'Choose a doctor…' }, ...doctors.map((d) => ({ value: d.doctor_id, label: d.doctor_name }))]} /></Field></div>
                <div className="w-36"><Field label="For (days)"><Input type="number" min={1} max={30} value={share.expiresInDays} onChange={(e) => setShare({ ...share, expiresInDays: Number(e.target.value) })} /></Field></div>
                <Button icon={Send} disabled={!share.doctorId} busy={a.busy} onClick={async () => { if (await a.run(() => api.post(`/reports/${preview.id}/share`, share), (r) => r.message)) { setPreview(null); list.reload(); } }}>Share read-only</Button>
              </div>
            )}
          </div>
        </Card>
      )}
      {a.ok && <Alert kind="ok">{a.ok}</Alert>}
      <Card icon={FileText} title="My reports">
        {list.data && !list.data.reports.length ? <Empty icon={Stethoscope} title="No reports yet">Build your first report above before your next appointment.</Empty> : (
          <Table rows={list.data && list.data.reports} cols={[
            { label: 'Period', render: (r) => <span className="whitespace-nowrap">{fmtDate(r.period_start)} – {fmtDate(r.period_end)}</span> },
            { label: 'Sections', render: (r) => <span className="text-xs text-slate-600">{r.included_sections.map((s) => (SECTIONS.find((x) => x[0] === s) || [s, s])[1]).join(', ')}</span> },
            { label: 'Status', render: (r) => <Badge color={r.status === 'SHARED' ? 'green' : r.status === 'REVOKED' ? 'red' : 'slate'}>{r.status.charAt(0) + r.status.slice(1).toLowerCase()}</Badge> },
            { label: 'Shared with', render: (r) => (r.doctor_name ? <span className="text-sm">{r.doctor_name}{r.expires_at && <span className="block text-xs text-slate-500">until {fmt(r.expires_at)}</span>}</span> : '—') },
            { label: '', render: (r) => (
              <div className="flex flex-wrap justify-end gap-1">
                <Button kind="ghost" size="sm" icon={Download} onClick={() => download(`/reports/${r.id}/pdf`, 'aireyes-report.pdf').catch((e) => a.setError(e))}>PDF</Button>
                {r.status === 'SHARED' ? <Confirm size="sm" icon={Ban} text="Stop sharing now?" onConfirm={async () => { await api.post(`/reports/${r.id}/revoke`); list.reload(); }}>Revoke</Confirm>
                  : <Confirm size="sm" icon={Trash2} text="Delete report?" onConfirm={async () => { await api.del(`/reports/${r.id}`); list.reload(); }}>Delete</Confirm>}
              </div>
            ) },
          ]} />
        )}
      </Card>
    </Page>
  );
}
