import { useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { api, qs, request } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { ago, fmt, toLocalInput } from '../../lib/format';
import { Alert, Badge, Button, Card, Empty, ErrorNote, Field, Input, Page, Select, Tabs, Textarea } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';

const STATUS = { UNVERIFIED: 'slate', SUPPORTED: 'green', DISPUTED: 'amber' };

export default function Community() {
  const [tab, setTab] = useState('reports');
  return (
    <Page title="Community" subtitle="Local smoke, dust and burning reports from people nearby, plus discussion and polls. Authors are shown only by a pseudonym.">
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'reports', label: 'Reports' }, { value: 'forum', label: 'Forum' }, { value: 'polls', label: 'Polls' }]} />
      {tab === 'reports' && <Reports />}
      {tab === 'forum' && <Forum />}
      {tab === 'polls' && <Polls />}
    </Page>
  );
}

function Flag({ type, id }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('misleading');
  const [done, setDone] = useState('');
  if (done) return <span className="text-xs text-slate-500">{done}</span>;
  if (!open) return <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setOpen(true)}>Report</button>;
  return (
    <span className="inline-flex items-center gap-1">
      <select className="rounded border border-slate-300 px-1 py-0.5 text-xs" value={reason} onChange={(e) => setReason(e.target.value)}>{['misleading', 'abusive', 'spam', 'harmful', 'fabricated', 'privacy', 'other'].map((r) => <option key={r}>{r}</option>)}</select>
      <Button kind="ghost" onClick={async () => { try { const r = await api.post('/community/flags', { targetType: type, targetId: id, reason }); setDone(r.message); } catch (e) { setDone(e.message); } }}>Send</Button>
    </span>
  );
}

function Photo({ id }) {
  const [src, setSrc] = useState(null);
  if (!src) return <button type="button" className="text-xs text-brand-700 underline" onClick={async () => { const { blob } = await request('GET', `/community/reports/${id}/photo`, undefined, { blob: true }); setSrc(URL.createObjectURL(blob)); }}>View photo</button>;
  return <img src={src} alt="Report" className="mt-2 max-h-56 rounded-lg" />;
}

function Reports() {
  const { user } = useAuth();
  const [center, setCenter] = useState(null);
  const list = useApi(`/community/reports${qs({ hours: 168, lat: center && center.lat, lon: center && center.lon })}`);
  const [f, setF] = useState({ category: 'smoke', observedAt: toLocalInput(new Date()), description: '', areaLabel: '' });
  const [where, setWhere] = useState(null);
  const [photo, setPhoto] = useState(null);
  const a = useAction();
  const canPost = user.role === 'PATIENT' || user.role === 'DOCTOR';
  async function submit(e) {
    e.preventDefault();
    if (!where) { a.setError(new Error('Choose roughly where you saw it')); return; }
    const body = { ...f, observedAt: new Date(f.observedAt).toISOString(), lat: where.lat, lon: where.lon };
    if (!body.areaLabel) delete body.areaLabel;
    if (photo) body.photoBase64 = photo;
    if (await a.run(() => api.post('/community/reports', body), (r) => r.message)) { setF({ ...f, description: '' }); setPhoto(null); list.reload(); }
  }
  const reps = (list.data && list.data.reports) || [];
  return (
    <>
      <Card>
        <LocationPicker value={center} onChange={setCenter} />
        {list.data && <p className="mt-2 text-xs text-slate-500">{list.data.note}</p>}
      </Card>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <MapContainer center={center ? [center.lat, center.lon] : [33.6844, 73.0479]} zoom={11} style={{ height: 380 }} key={center ? `${center.lat}${center.lon}` : 'x'} scrollWheelZoom={false}>
            <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {reps.map((r) => (
              <CircleMarker key={r.id} center={[Number(r.approx_lat), Number(r.approx_lon)]} radius={10} pathOptions={{ color: r.status === 'SUPPORTED' ? '#dc2626' : '#f59e0b' }}>
                <Popup><b>{r.category}</b> · {ago(r.observed_at)}<br />{r.description}<br /><i>unverified community report, ~1 km</i></Popup>
              </CircleMarker>
            ))}
          </MapContainer>
        </Card>
        {canPost && (
          <Card title="Report what you see" className="lg:col-span-2">
            <form onSubmit={submit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label="What"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={['smoke', 'fire', 'dust', 'burning', 'odour', 'other']} /></Field>
                <Field label="When"><Input type="datetime-local" value={f.observedAt} max={toLocalInput(new Date())} onChange={(e) => setF({ ...f, observedAt: e.target.value })} /></Field>
              </div>
              <Field label="Description"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} minLength={3} maxLength={1000} required /></Field>
              <Field label="Area name (optional)"><Input value={f.areaLabel} onChange={(e) => setF({ ...f, areaLabel: e.target.value })} maxLength={80} /></Field>
              <div className="text-sm font-medium">Where (blurred to about 1 km)</div>
              <LocationPicker value={where} onChange={setWhere} allowSaved={false} />
              <Field label="Photo (optional, JPEG/PNG up to 2 MB)" hint="Location and camera data inside the photo are removed before it is stored.">
                <input type="file" accept="image/jpeg,image/png" onChange={(e) => { const file = e.target.files[0]; if (!file) return; if (file.size > 2 * 1024 * 1024) { a.setError(new Error('Photo is larger than 2 MB')); return; } const rd = new FileReader(); rd.onload = () => setPhoto(String(rd.result).split(',')[1]); rd.readAsDataURL(file); }} />
              </Field>
              <ErrorNote error={a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}
              <Button type="submit" busy={a.busy}>Post report</Button>
            </form>
          </Card>
        )}
      </div>
      <Card title="Latest reports (7 days)">
        {!reps.length && <Empty>No reports nearby.</Empty>}
        <ul className="divide-y divide-slate-100">
          {reps.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm"><b className="capitalize">{r.category}</b><Badge color={STATUS[r.status] || 'slate'}>{r.status.toLowerCase()}</Badge><Badge>unverified</Badge><span className="text-xs text-slate-500">{r.author} · {fmt(r.observed_at)}{r.area_label ? ` · ${r.area_label}` : ''}</span></div>
              <p className="mt-1 text-sm">{r.description}</p>
              {r.has_photo && <Photo id={r.id} />}
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                <span>{r.supports} support · {r.disputes} dispute</span>
                {!r.mine && canPost && ['support', 'dispute'].map((v) => <button key={v} type="button" className={`hover:underline ${r.my_vote === v ? 'font-semibold text-brand-700' : 'text-slate-600'}`} onClick={async () => { await api.post(`/community/reports/${r.id}/vote`, { vote: v }); list.reload(); }}>{v}</button>)}
                {!r.mine && <Flag type="report" id={r.id} />}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Forum() {
  const topics = useApi('/community/topics');
  const [open, setOpen] = useState(null);
  const [f, setF] = useState({ title: '', body: '' });
  const a = useAction();
  if (open) return <Topic id={open} onBack={() => { setOpen(null); topics.reload(); }} />;
  return (
    <>
      <Card title="Start a discussion">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/community/topics', f))) { setF({ title: '', body: '' }); topics.reload(); } }}>
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} minLength={3} maxLength={160} required /></Field>
          <Field label="Message"><Textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={4000} required /></Field>
          <ErrorNote error={a.error} /><Button type="submit" busy={a.busy}>Post</Button>
        </form>
      </Card>
      <Card title="Topics">
        <ul className="divide-y divide-slate-100">
          {topics.data && topics.data.topics.map((t) => (
            <li key={t.id} className="py-3"><button type="button" className="text-left" onClick={() => setOpen(t.id)}><div className="font-medium hover:underline">{t.title}</div><div className="text-xs text-slate-500">{t.author} · {ago(t.created_at)} · {t.replies} replies</div></button></li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Topic({ id, onBack }) {
  const t = useApi(`/community/topics/${id}`);
  const [body, setBody] = useState('');
  const a = useAction();
  if (!t.data) return <><Button kind="ghost" onClick={onBack}>← Back</Button><ErrorNote error={t.error} /></>;
  return (
    <Card title={t.data.topic.title} actions={<><Flag type="topic" id={id} /><Button kind="ghost" onClick={onBack}>← Back</Button></>}>
      <p className="text-xs text-slate-500">{t.data.topic.author} · {fmt(t.data.topic.created_at)}</p>
      <p className="mt-2 text-sm whitespace-pre-wrap">{t.data.topic.body}</p>
      <ul className="mt-4 space-y-3 border-t border-slate-100 pt-3">
        {t.data.replies.map((r) => (
          <li key={r.id} className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-xs text-slate-500">{r.author} · {ago(r.created_at)}</div>
            <p className="text-sm whitespace-pre-wrap">{r.body}</p>
            <div className="mt-1 flex gap-3 text-xs"><button type="button" className="hover:underline" onClick={async () => { await api.post('/community/reactions', { targetType: 'reply', targetId: r.id, reaction: 'helpful' }); t.reload(); }}>Helpful ({r.likes})</button>{!r.mine && <Flag type="reply" id={r.id} />}</div>
          </li>
        ))}
      </ul>
      <form className="mt-3 space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post(`/community/topics/${id}/replies`, { body }))) { setBody(''); t.reload(); } }}>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} required placeholder="Write a reply" />
        <ErrorNote error={a.error} /><Button type="submit" busy={a.busy}>Reply</Button>
      </form>
    </Card>
  );
}

function Polls() {
  const polls = useApi('/community/polls');
  const [f, setF] = useState({ question: '', options: ['', ''], closesAt: toLocalInput(new Date(Date.now() + 3 * 86400_000)) });
  const a = useAction();
  return (
    <>
      {polls.data && <Alert>{polls.data.note}</Alert>}
      {polls.data && polls.data.polls.map((p) => (
        <Card key={p.id} title={p.question} actions={<><Badge color={p.open ? 'green' : 'slate'}>{p.open ? 'open' : 'closed'}</Badge><Flag type="poll" id={p.id} /></>}>
          <ul className="space-y-2">
            {p.options.map((o) => (
              <li key={o.id}>
                <button type="button" disabled={!p.open || !!p.myVote} onClick={async () => { try { await api.post(`/community/polls/${p.id}/vote`, { optionId: o.id }); polls.reload(); } catch (e) { a.setError(e); } }} className="w-full text-left disabled:cursor-default">
                  <div className="flex justify-between text-sm"><span>{o.text}{p.myVote === o.id && ' ✓'}</span><span className="text-slate-500">{o.share}% ({o.votes})</span></div>
                  <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-2 rounded bg-brand-500" style={{ width: `${o.share}%` }} /></div>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">{p.participants} participant(s) · closes {fmt(p.closes_at)} · by {p.author}</p>
        </Card>
      ))}
      <ErrorNote error={a.error} />
      <Card title="Create a poll">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/community/polls', { question: f.question, options: f.options.filter(Boolean), closesAt: new Date(f.closesAt).toISOString() }))) { setF({ ...f, question: '', options: ['', ''] }); polls.reload(); } }}>
          <Field label="Question"><Input value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} minLength={5} maxLength={200} required /></Field>
          {f.options.map((o, i) => <Field key={i} label={`Option ${i + 1}`}><Input value={o} maxLength={120} onChange={(e) => { const x = [...f.options]; x[i] = e.target.value; setF({ ...f, options: x }); }} required={i < 2} /></Field>)}
          {f.options.length < 6 && <Button kind="ghost" onClick={() => setF({ ...f, options: [...f.options, ''] })}>+ option</Button>}
          <Field label="Closes"><Input type="datetime-local" value={f.closesAt} onChange={(e) => setF({ ...f, closesAt: e.target.value })} required /></Field>
          <Button type="submit" busy={a.busy}>Create poll</Button>
        </form>
      </Card>
    </>
  );
}
