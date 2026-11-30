import { useState } from 'react';
import { api, download } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { daysAgo, fmt, fmtDate, today } from '../../lib/format';
import { Alert, Badge, Button, Card, Confirm, ErrorNote, Field, Input, Page, Select, Table } from '../../ui/kit';

const SECTIONS = [['SUMMARY', 'Summary'], ['PROFILE', 'Health profile'], ['SYMPTOMS', 'Symptom entries'], ['ENVIRONMENT', 'Hourly air exposure']];

export default function Reports() {
  const list = useApi('/reports');
  const links = useApi('/links');
  const [f, setF] = useState({ periodStart: daysAgo(14), periodEnd: today(), sections: ['SUMMARY', 'SYMPTOMS', 'ENVIRONMENT'], precision: 'approximate' });
  const [preview, setPreview] = useState(null);
  const [share, setShare] = useState({ doctorId: '', expiresInDays: 7 });
  const a = useAction();
  const doctors = (links.data ? links.data.links : []).filter((l) => l.status === 'ACTIVE' && l.scope.includes('REPORTS'));
  return (
    <Page title="Consultation reports" subtitle="Build a summary for an appointment, check exactly what it contains, then share it read-only with a linked doctor for a limited time.">
      <Card title="1. Build a report">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="From"><Input type="date" value={f.periodStart} max={f.periodEnd} onChange={(e) => setF({ ...f, periodStart: e.target.value })} /></Field>
          <Field label="To"><Input type="date" value={f.periodEnd} max={today()} onChange={(e) => setF({ ...f, periodEnd: e.target.value })} /></Field>
          <Field label="Locations"><Select value={f.precision} onChange={(e) => setF({ ...f, precision: e.target.value })} options={[{ value: 'none', label: 'Hidden' }, { value: 'approximate', label: 'Approximate' }, { value: 'exact', label: 'Exact' }]} /></Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">{SECTIONS.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={f.sections.includes(k)} onChange={() => setF({ ...f, sections: f.sections.includes(k) ? f.sections.filter((x) => x !== k) : [...f.sections, k] })} />{l}</label>)}</div>
        <ErrorNote error={a.error} />
        <Button className="mt-3" busy={a.busy} disabled={!f.sections.length} onClick={async () => { const r = await a.run(() => api.post('/reports/preview', f)); if (r) { setPreview(r); list.reload(); } }}>Preview</Button>
      </Card>
      {preview && (
        <Card title="2. Check what the doctor will see" actions={<Button kind="secondary" onClick={() => download(`/reports/${preview.id}/pdf`, 'aireyes-report.pdf')}>Download PDF</Button>}>
          <Alert>{preview.content.notice}</Alert>
          {preview.content.summary && <p className="mt-3 text-sm">{preview.content.summary.symptomCount} symptom entries ({preview.content.summary.severeCount} severe); mean AQI {preview.content.summary.meanAqi ?? 'unavailable'}; {preview.content.summary.missingHours} hours without air data.</p>}
          {preview.content.profile && <p className="mt-2 text-sm">Profile items: {preview.content.profile.items.map((i) => `${i.label} (${i.provenance === 'CLINICIAN_CONFIRMED' ? 'confirmed' : 'self-reported'})`).join(', ') || 'none'}</p>}
          {preview.content.symptoms && <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm">{preview.content.symptoms.map((s, i) => <li key={i}>{fmt(s.occurredAt)}: “{s.text}”</li>)}</ul>}
          {preview.content.environment && <p className="mt-2 text-sm">{preview.content.environment.length} hourly air records included.</p>}
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-2 font-medium">3. Share</div>
            {!doctors.length ? <Alert kind="warn">Link with a doctor and allow “Consultation reports” in My doctors first.</Alert> : (
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-64"><Field label="Doctor"><Select value={share.doctorId} onChange={(e) => setShare({ ...share, doctorId: e.target.value })} options={[{ value: '', label: 'Choose…' }, ...doctors.map((d) => ({ value: d.doctor_id, label: d.doctor_name }))]} /></Field></div>
                <div className="w-32"><Field label="For (days)"><Input type="number" min={1} max={30} value={share.expiresInDays} onChange={(e) => setShare({ ...share, expiresInDays: Number(e.target.value) })} /></Field></div>
                <Button disabled={!share.doctorId} busy={a.busy} onClick={async () => { if (await a.run(() => api.post(`/reports/${preview.id}/share`, share), (r) => r.message)) { setPreview(null); list.reload(); } }}>Share read-only</Button>
              </div>
            )}
          </div>
        </Card>
      )}
      {a.ok && <Alert kind="ok">{a.ok}</Alert>}
      <Card title="My reports">
        <Table rows={list.data && list.data.reports} cols={[
          { label: 'Period', render: (r) => `${fmtDate(r.period_start)} – ${fmtDate(r.period_end)}` },
          { label: 'Sections', render: (r) => r.included_sections.join(', ').toLowerCase() },
          { label: 'Status', render: (r) => <Badge color={r.status === 'SHARED' ? 'green' : r.status === 'REVOKED' ? 'red' : 'slate'}>{r.status.toLowerCase()}</Badge> },
          { label: 'Shared with', render: (r) => (r.doctor_name ? `${r.doctor_name}${r.expires_at ? ` until ${fmt(r.expires_at)}` : ''}` : '—') },
          { label: '', render: (r) => (
            <div className="flex flex-wrap gap-1">
              <Button kind="ghost" onClick={() => download(`/reports/${r.id}/pdf`, 'aireyes-report.pdf')}>PDF</Button>
              {r.status === 'SHARED' ? <Confirm text="Stop sharing now?" onConfirm={async () => { await api.post(`/reports/${r.id}/revoke`); list.reload(); }}>Revoke</Confirm>
                : <Confirm text="Delete report?" onConfirm={async () => { await api.del(`/reports/${r.id}`); list.reload(); }}>Delete</Confirm>}
            </div>
          ) },
        ]} />
      </Card>
    </Page>
  );
}
