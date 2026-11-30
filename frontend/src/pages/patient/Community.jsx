import { useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { api, qs, request } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAction, useApi } from '../../lib/hooks';
import { ago, fmt, toLocalInput } from '../../lib/format';
import { ArrowLeft, Camera, Flag as FlagIcon, ImageIcon, MapPinned, MessagesSquare, Plus, Send, ThumbsDown, ThumbsUp, Vote, Users, Heart } from 'lucide-react';
import { Alert, Badge, Button, Card, Chips, Empty, ErrorNote, Field, Input, Modal, Page, Tabs, Textarea, cx } from '../../ui/kit';
import LocationPicker from '../../ui/LocationPicker';

const STATUS = { UNVERIFIED: 'slate', SUPPORTED: 'green', DISPUTED: 'amber' };

export default function Community() {
  const [tab, setTab] = useState('reports');
  return (
    <Page title="Community" icon={Users} subtitle="Local smoke, dust and burning reports from people nearby, plus discussion and polls. Authors are shown only by a pseudonym.">
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'reports', label: 'Local reports', icon: MapPinned }, { value: 'forum', label: 'Forum', icon: MessagesSquare }, { value: 'polls', label: 'Polls', icon: Vote }]} />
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
  if (!open) return <button type="button" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-rose-600" onClick={() => setOpen(true)}><FlagIcon size={12} />Report</button>;
  return (
    <span className="inline-flex items-center gap-1">
      <select aria-label="Reason" className="rounded-lg border border-slate-200 px-1.5 py-1 text-xs" value={reason} onChange={(e) => setReason(e.target.value)}>{['misleading', 'abusive', 'spam', 'harmful', 'fabricated', 'privacy', 'other'].map((r) => <option key={r}>{r}</option>)}</select>
      <Button kind="ghost" size="sm" onClick={async () => { try { const r = await api.post('/community/flags', { targetType: type, targetId: id, reason }); setDone(r.message); } catch (e) { setDone(e.message); } }}>Send</Button>
    </span>
  );
}

function Photo({ id }) {
  const [src, setSrc] = useState(null);
  if (!src) return <button type="button" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline" onClick={async () => { const { blob } = await request('GET', `/community/reports/${id}/photo`, undefined, { blob: true }); setSrc(URL.createObjectURL(blob)); }}><ImageIcon size={13} />View photo</button>;
  return <img src={src} alt="Report" className="mt-2 max-h-56 rounded-xl border border-slate-200" />;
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
  const [ask, setAsk] = useState(false);
  async function submit(e) {
    if (e) e.preventDefault();
    if (!where) { a.setError(new Error('Choose roughly where you saw it.')); return; }
    const body = { ...f, observedAt: new Date(f.observedAt).toISOString(), lat: where.lat, lon: where.lon };
    if (!body.areaLabel) delete body.areaLabel;
    if (photo) body.photoBase64 = photo;
    const r = await a.run(async () => {
      try { return await api.post('/community/reports', body); } catch (err) {
        // explicit, purpose-specific consent is asked for in context, then the post is retried by the user
        if (err.code === 'CONSENT_REQUIRED' && err.extra && err.extra.consent === 'COMMUNITY_LOCATION') { setAsk(true); return undefined; }
        throw err;
      }
    }, (x) => x && x.message);
    if (r) { setF({ ...f, description: '' }); setPhoto(null); list.reload(); }
  }
  async function grant() {
    setAsk(false);
    await a.run(() => api.put('/consents', { type: 'COMMUNITY_LOCATION', granted: true, precision: 'approximate' }));
    await submit();
  }
  const reps = (list.data && list.data.reports) || [];
  return (
    <>
      <Card icon={MapPinned} title="Area" description="Reports from the last 7 days near this place.">
        <LocationPicker value={center} onChange={setCenter} />
        {list.data && <p className="mt-2 text-xs text-slate-500">{list.data.note}</p>}
      </Card>
      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3" padded={false}>
          <div className="p-2"><MapContainer center={center ? [center.lat, center.lon] : [33.6844, 73.0479]} zoom={11} style={{ height: 380 }} key={center ? `${center.lat}${center.lon}` : 'x'} scrollWheelZoom={false}>
            <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {reps.map((r) => (
              <CircleMarker key={r.id} center={[Number(r.approx_lat), Number(r.approx_lon)]} radius={10} pathOptions={{ color: r.status === 'SUPPORTED' ? '#dc2626' : '#f59e0b' }}>
                <Popup><b>{r.category}</b> · {ago(r.observed_at)}<br />{r.description}<br /><i>unverified community report, ~1 km</i></Popup>
              </CircleMarker>
            ))}
          </MapContainer></div>
        </Card>
        {canPost && (
          <Card icon={Camera} title="Report what you see" className="lg:col-span-2">
            <form onSubmit={submit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Field group label="What" className="col-span-2"><Chips size="sm" options={['smoke', 'fire', 'dust', 'burning', 'odour', 'other'].map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) }))} value={f.category} onChange={(v) => setF({ ...f, category: v })} /></Field>
                <Field label="When" className="col-span-2"><Input type="datetime-local" value={f.observedAt} max={toLocalInput(new Date())} onChange={(e) => setF({ ...f, observedAt: e.target.value })} /></Field>
              </div>
              <Field label="Description"><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} minLength={3} maxLength={1000} required /></Field>
              <Field label="Area name (optional)"><Input value={f.areaLabel} onChange={(e) => setF({ ...f, areaLabel: e.target.value })} maxLength={80} /></Field>
              <div className="text-[13px] font-medium text-slate-700">Where (blurred to about 1 km)</div>
              <LocationPicker value={where} onChange={setWhere} allowSaved={false} />
              <Field label="Photo (optional, JPEG/PNG up to 2 MB)" hint="Location and camera data inside the photo are removed before it is stored.">
                <input type="file" accept="image/jpeg,image/png" className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-800 hover:file:bg-brand-100" onChange={(e) => { const file = e.target.files[0]; if (!file) return; if (file.size > 2 * 1024 * 1024) { a.setError(new Error('Photo is larger than 2 MB')); return; } const rd = new FileReader(); rd.onload = () => setPhoto(String(rd.result).split(',')[1]); rd.readAsDataURL(file); }} />
              </Field>
              <ErrorNote error={a.error} />{a.ok && <Alert kind="ok">{a.ok}</Alert>}
              <Button type="submit" icon={Send} busy={a.busy}>Post report</Button>
            </form>
          </Card>
        )}
      </div>
      <Modal open={ask} onClose={() => setAsk(false)} icon={MapPinned} title="Attach an approximate location?"
        footer={<><Button kind="secondary" onClick={() => setAsk(false)}>Not now</Button><Button onClick={grant}>Allow and post</Button></>}>
        Community reports show roughly where something happened, blurred to about 1 km, so neighbours know where to take care. Your name is never shown, only a pseudonym. You can withdraw this in Privacy &amp; data.
      </Modal>
      <Card icon={MapPinned} title="Latest reports" description="Unverified community reports from the last 7 days">
        {!reps.length && <Empty icon={MapPinned} title="No reports nearby">If you see smoke, dust or burning, let others know.</Empty>}
        <ul className="divide-y divide-slate-100">
          {reps.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm"><b className="capitalize">{r.category}</b><Badge color={STATUS[r.status] || 'slate'}>{r.status.charAt(0) + r.status.slice(1).toLowerCase()}</Badge>{r.status !== 'UNVERIFIED' && <Badge>Community report</Badge>}<span className="text-xs text-slate-500">{r.author} · {fmt(r.observed_at)}{r.area_label ? ` · ${r.area_label}` : ''}</span></div>
              <p className="mt-1 text-sm">{r.description}</p>
              {r.has_photo && <Photo id={r.id} />}
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                <span className="text-slate-500">{r.supports} support · {r.disputes} dispute</span>
                {!r.mine && canPost && [['support', ThumbsUp], ['dispute', ThumbsDown]].map(([v, I]) => <button key={v} type="button" className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 capitalize transition', r.my_vote === v ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-600 hover:bg-slate-100')} onClick={async () => { await api.post(`/community/reports/${r.id}/vote`, { vote: v }); list.reload(); }}><I size={12} />{v}</button>)}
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
      <Card icon={Plus} title="Start a discussion">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/community/topics', f))) { setF({ title: '', body: '' }); topics.reload(); } }}>
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} minLength={3} maxLength={160} required /></Field>
          <Field label="Message"><Textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={4000} required /></Field>
          <ErrorNote error={a.error} /><Button type="submit" icon={Send} busy={a.busy}>Post</Button>
        </form>
      </Card>
      <Card icon={MessagesSquare} title="Topics">
        {topics.data && !topics.data.topics.length && <Empty icon={MessagesSquare} title="No discussions yet">Start the first one above.</Empty>}
        <ul className="divide-y divide-slate-100">
          {topics.data && topics.data.topics.map((t) => (
            <li key={t.id}><button type="button" className="-mx-2 w-full rounded-xl px-2 py-3 text-left transition hover:bg-slate-50" onClick={() => setOpen(t.id)}><div className="font-medium text-ink">{t.title}</div><div className="text-xs text-slate-500">{t.author} · {ago(t.created_at)} · {t.replies} replies</div></button></li>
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
  if (!t.data) return <><Button kind="ghost" icon={ArrowLeft} onClick={onBack}>Back</Button><ErrorNote error={t.error} /></>;
  return (
    <Card title={t.data.topic.title} actions={<><Flag type="topic" id={id} /><Button kind="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>Back</Button></>}>
      <p className="text-xs text-slate-500">{t.data.topic.author} · {fmt(t.data.topic.created_at)}</p>
      <p className="mt-2 text-sm whitespace-pre-wrap">{t.data.topic.body}</p>
      <ul className="mt-4 space-y-3 border-t border-slate-100 pt-3">
        {t.data.replies.map((r) => (
          <li key={r.id} className="rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5">
            <div className="text-xs text-slate-500">{r.author} · {ago(r.created_at)}</div>
            <p className="text-sm whitespace-pre-wrap">{r.body}</p>
            <div className="mt-1 flex gap-3 text-xs"><button type="button" className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600" onClick={async () => { await api.post('/community/reactions', { targetType: 'reply', targetId: r.id, reaction: 'helpful' }); t.reload(); }}><Heart size={12} />Helpful ({r.likes})</button>{!r.mine && <Flag type="reply" id={r.id} />}</div>
          </li>
        ))}
      </ul>
      <form className="mt-3 space-y-2" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post(`/community/topics/${id}/replies`, { body }))) { setBody(''); t.reload(); } }}>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} required placeholder="Write a reply" />
        <ErrorNote error={a.error} /><Button type="submit" icon={Send} busy={a.busy}>Reply</Button>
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
        <Card key={p.id} icon={Vote} title={p.question} actions={<><Badge color={p.open ? 'green' : 'slate'}>{p.open ? 'Open' : 'Closed'}</Badge><Flag type="poll" id={p.id} /></>}>
          <ul className="space-y-2">
            {p.options.map((o) => (
              <li key={o.id}>
                <button type="button" disabled={!p.open || !!p.myVote} onClick={async () => { try { await api.post(`/community/polls/${p.id}/vote`, { optionId: o.id }); polls.reload(); } catch (e) { a.setError(e); } }} className="w-full rounded-xl p-2 text-left transition hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-transparent">
                  <div className="flex justify-between text-sm"><span>{o.text}{p.myVote === o.id && ' ✓'}</span><span className="text-slate-500">{o.share}% ({o.votes})</span></div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all" style={{ width: `${o.share}%` }} /></div>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">{p.participants} participant(s) · closes {fmt(p.closes_at)} · by {p.author}</p>
        </Card>
      ))}
      <ErrorNote error={a.error} />
      <Card icon={Plus} title="Create a poll">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api.post('/community/polls', { question: f.question, options: f.options.filter(Boolean), closesAt: new Date(f.closesAt).toISOString() }))) { setF({ ...f, question: '', options: ['', ''] }); polls.reload(); } }}>
          <Field label="Question"><Input value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} minLength={5} maxLength={200} required /></Field>
          {f.options.map((o, i) => <Field key={i} label={`Option ${i + 1}`}><Input value={o} maxLength={120} onChange={(e) => { const x = [...f.options]; x[i] = e.target.value; setF({ ...f, options: x }); }} required={i < 2} /></Field>)}
          {f.options.length < 6 && <Button kind="ghost" size="sm" icon={Plus} onClick={() => setF({ ...f, options: [...f.options, ''] })}>Add option</Button>}
          <Field label="Closes"><Input type="datetime-local" value={f.closesAt} onChange={(e) => setF({ ...f, closesAt: e.target.value })} required /></Field>
          <Button type="submit" icon={Vote} busy={a.busy}>Create poll</Button>
        </form>
      </Card>
    </>
  );
}
