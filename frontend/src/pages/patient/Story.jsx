import { useState } from 'react';
import { qs } from '../../lib/api';
import { useApi } from '../../lib/hooks';
import { daysAgo, fmt, today } from '../../lib/format';
import { Alert, AqiPill, Badge, Card, ErrorNote, Field, Input, Loading, Page, Select } from '../../ui/kit';
import { AqiLine } from '../../ui/Charts';

export default function Story() {
  const [f, setF] = useState({ from: daysAgo(3), to: today(), precision: 'approximate' });
  const s = useApi(`/story${qs({ from: `${f.from}T00:00:00Z`, to: `${f.to}T23:59:59Z`, precision: f.precision })}`);
  const d = s.data;
  return (
    <Page title="Air Story" subtitle="Your hourly exposure and your symptom notes on one timeline, so you and your doctor can see what happened when.">
      <Card>
        <div className="flex flex-wrap gap-3">
          <Field label="From"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} max={f.to} /></Field>
          <Field label="To"><Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} max={today()} /></Field>
          <Field label="Show locations"><Select value={f.precision} onChange={(e) => setF({ ...f, precision: e.target.value })} options={[{ value: 'none', label: 'Hidden' }, { value: 'approximate', label: 'Approximate (~1 km)' }, { value: 'exact', label: 'Exact' }]} /></Field>
        </div>
      </Card>
      {s.loading && <Loading />}<ErrorNote error={s.error} />
      {d && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {[['Symptom notes', d.stats.symptomCount], ['Severe', d.stats.severeCount], ['Mean AQI', d.stats.meanAqi ?? '—'], ['Symptoms in unhealthy air', d.stats.symptomsDuringUnhealthyAir]].map(([k, v]) => (
              <Card key={k}><div className="text-xs text-slate-500">{k}</div><div className="text-2xl font-semibold">{v}</div></Card>
            ))}
          </div>
          <Card title="Exposure">
            <AqiLine points={d.hours.filter((h) => h.environment).map((h) => ({ time: h.hour, value: h.environment.aqi }))} />
            <p className="mt-2 text-xs text-slate-500">{d.gapCount} hour(s) have no record (monitoring off, paused or no location). These are shown as gaps, not as clean air.</p>
          </Card>
          <Alert>{d.disclaimer}</Alert>
          <Card title="Timeline">
            <ol className="relative space-y-3 border-l border-slate-200 pl-4">
              {[...d.hours].reverse().map((h) => (
                <li key={h.hour}>
                  <span className={`absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full ${h.overlap ? 'bg-amber-500' : 'bg-slate-300'}`} />
                  <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{fmt(h.hour)}</span>
                    {h.environment ? <AqiPill aqi={h.environment.aqi} category={h.environment.category} /> : <Badge>no air record</Badge>}
                    {h.environment && <span className="text-xs text-slate-500">{h.environment.sourceType} · {h.environment.status}{h.environment.point ? ` · ~${h.environment.point.lat}, ${h.environment.point.lon}` : ''}</span>}
                    {h.overlap && <Badge color="amber">symptoms in this hour</Badge>}
                  </div>
                  {h.symptoms.map((x) => <p key={x.id} className="mt-1 rounded-lg bg-amber-50 px-3 py-1.5 text-sm">“{x.text}” {x.intensity && <span className="text-xs text-slate-500">({x.intensity.toLowerCase()})</span>}</p>)}
                </li>
              ))}
            </ol>
            {!d.hours.length && <p className="text-sm text-slate-500">Nothing recorded in this period.</p>}
          </Card>
        </>
      )}
    </Page>
  );
}
