import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ChartLine, FileText, Gauge, NotebookPen, ShieldAlert, TriangleAlert } from 'lucide-react';
import { qs } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { daysAgo, fmt, today } from '../../lib/format';
import { Alert, AqiPill, Badge, Button, Card, Chips, Empty, ErrorNote, Field, Input, Page, Select, Skeleton, Stat, Toggle } from '../../ui/kit';
import { AqiLine } from '../../ui/Charts';

const RANGES = [{ value: '1', label: '24 h' }, { value: '3', label: '3 days' }, { value: '7', label: '7 days' }, { value: '14', label: '14 days' }];

export default function Story() {
  const [f, setF] = useState({ from: daysAgo(3), to: today(), precision: 'approximate' });
  const [preset, setPreset] = useState('3');
  const [onlyEvents, setOnlyEvents] = useState(true);
  const s = useApi(`/story${qs({ from: `${f.from}T00:00:00Z`, to: `${f.to}T23:59:59Z`, precision: f.precision })}`);
  const d = s.data;
  const hours = d ? [...d.hours].reverse().filter((h) => !onlyEvents || h.environment || h.symptoms.length) : [];
  return (
    <Page title="Air Story" icon={ChartLine} subtitle="Your hourly exposure and your symptom notes on one timeline, so you and your doctor can see what happened when."
      actions={<Link to="/reports"><Button kind="secondary" icon={FileText}>Turn into a report</Button></Link>}>
      <Card>
        <div className="flex flex-wrap items-end gap-4">
          <Field group label="Period"><Chips size="sm" options={RANGES} value={preset} onChange={(v) => { setPreset(v); setF({ ...f, from: daysAgo(Number(v)), to: today() }); }} /></Field>
          <Field label="From"><Input type="date" value={f.from} onChange={(e) => { setPreset(''); setF({ ...f, from: e.target.value }); }} max={f.to} /></Field>
          <Field label="To"><Input type="date" value={f.to} onChange={(e) => { setPreset(''); setF({ ...f, to: e.target.value }); }} max={today()} /></Field>
          <div className="w-48"><Field label="Show locations"><Select value={f.precision} onChange={(e) => setF({ ...f, precision: e.target.value })} options={[{ value: 'none', label: 'Hidden' }, { value: 'approximate', label: 'Approximate (~1 km)' }, { value: 'exact', label: 'Exact' }]} /></Field></div>
        </div>
      </Card>
      {s.loading && <div className="grid gap-3 sm:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
      <ErrorNote error={s.error} />
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Symptom notes" value={d.stats.symptomCount} icon={NotebookPen} />
            <Stat label="Severe" value={d.stats.severeCount} icon={ShieldAlert} tone="rose" />
            <Stat label="Average AQI" value={d.stats.meanAqi ?? '—'} icon={Gauge} tone="sky" />
            <Stat label="Symptoms in unhealthy air" value={d.stats.symptomsDuringUnhealthyAir} icon={TriangleAlert} tone="amber" />
          </div>
          <Card icon={Activity} title="Exposure" description={`${d.gapCount} hour${d.gapCount === 1 ? '' : 's'} without a record, shown as gaps rather than clean air.`}>
            {d.hours.some((h) => h.environment) ? <AqiLine points={d.hours.filter((h) => h.environment).map((h) => ({ time: h.hour, value: h.environment.aqi }))} />
              : <Empty icon={Activity} title="No exposure recorded" action={<Link to="/monitoring"><Button kind="soft">Turn on monitoring</Button></Link>}>Personal monitoring was off, paused or had no location in this period.</Empty>}
          </Card>
          <Alert>{d.disclaimer}</Alert>
          <Card icon={ChartLine} title="Timeline" actions={<label className="flex items-center gap-2 text-sm text-slate-600"><Toggle checked={onlyEvents} onChange={setOnlyEvents} label="Only hours with data" />Only hours with data</label>}>
            {!hours.length ? <Empty>Nothing recorded in this period.</Empty> : (
              <ol className="relative space-y-3 border-l-2 border-slate-100 pl-5">
                {hours.map((h) => (
                  <li key={h.hour} className="relative">
                    <span className={`absolute top-1.5 -left-[27px] h-3 w-3 rounded-full ring-4 ring-white ${h.overlap ? 'bg-amber-500' : h.environment ? 'bg-brand-400' : 'bg-slate-300'}`} />
                    <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold text-ink">{fmt(h.hour)}</span>
                      {h.environment ? <AqiPill aqi={h.environment.aqi} category={h.environment.category} /> : <Badge>No air record</Badge>}
                      {h.environment && <span className="text-xs text-slate-500">{h.environment.sourceType === 'MODELED' ? 'Modelled' : h.environment.sourceType} · {h.environment.status.toLowerCase()}{h.environment.point ? ` · ~${h.environment.point.lat}, ${h.environment.point.lon}` : ''}</span>}
                      {h.overlap && <Badge color="amber" icon={NotebookPen}>Symptoms this hour</Badge>}
                    </div>
                    {h.symptoms.map((x) => <p key={x.id} className="mt-1.5 rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2 text-sm">“{x.text}” {x.intensity && <span className="text-xs text-slate-500">({x.intensity.toLowerCase()})</span>}</p>)}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </>
      )}
    </Page>
  );
}
