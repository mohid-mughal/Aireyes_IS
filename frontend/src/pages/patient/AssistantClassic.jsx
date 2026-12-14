import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, History, MessageCirclePlus, PhoneCall, Send, ShieldCheck, Sparkles, Trash2, UserRound } from 'lucide-react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { fmt } from '../../lib/format';
import { Alert, Badge, Button, Card, Confirm, Empty, ErrorNote, Page, Toggle, cx } from '../../ui/kit';

const SUGGESTIONS = [
  'Is this evening better than tomorrow morning for a walk?',
  'What does PM2.5 mean for someone with asthma?',
  'When is the air cleanest in Islamabad this week?',
  'How can I keep indoor air cleaner on smoggy days?',
];
const GUARD = { PASSED: ['Safety check passed', 'green'], REGENERATED: ['Rewritten for safety', 'amber'] };

export default function AssistantClassic() {
  const convs = useApi('/assistant/conversations');
  const [conv, setConv] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [showStages, setShowStages] = useState(false);
  const a = useAction();
  const end = useRef(null);
  useEffect(() => { if (end.current) end.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [msgs, a.busy]);

  async function ask(q) {
    q = q.trim(); if (!q || a.busy) return;
    setMsgs((m) => [...m, { role: 'user', content: q }]); setText('');
    const r = await a.run(() => api.post('/assistant/messages', { message: q, conversationId: conv || undefined }));
    if (r) { setConv(r.conversationId); setMsgs((m) => [...m, { role: 'assistant', content: r.reply, guardrail: r.guardrail, stages: r.stages, personalised: r.personalised }]); convs.reload(); }
  }
  const list = (convs.data && convs.data.conversations) || [];
  return (
    <Page title="Air quality assistant" icon={Sparkles} subtitle="Ask about air quality, forecasts and planning. Every answer passes an eight-step safety check, and it never gives diagnoses, medicines or doses.">
      <Alert kind="warn" title="In an emergency">Call 1122 (Pakistan) or your local emergency number, and follow your asthma action plan.</Alert>
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="flex min-h-[32rem] flex-col rounded-2xl border border-slate-200/80 bg-white shadow-soft lg:col-span-2 animate-rise">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-sky-500 text-white"><Bot size={18} /></span>
            <div className="min-w-0 flex-1"><div className="text-sm font-semibold">AirEyes assistant</div><div className="flex items-center gap-1 text-xs text-slate-500"><ShieldCheck size={12} className="text-emerald-600" />Guarded answers</div></div>
            <label className="flex items-center gap-2 text-xs text-slate-600"><Toggle checked={showStages} onChange={setShowStages} label="Show safety checks" />Show safety checks</label>
            <Button kind="secondary" size="sm" icon={MessageCirclePlus} onClick={() => { setConv(null); setMsgs([]); a.setError(null); }}>New chat</Button>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 scrollbar-thin lg:max-h-[30rem]" aria-live="polite">
            {!msgs.length && (
              <div className="flex flex-col items-center py-6 text-center">
                <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-50 to-sky-50 text-brand-600 ring-1 ring-brand-100"><Sparkles size={24} /></span>
                <div className="font-semibold">How can I help today?</div>
                <p className="mt-1 max-w-sm text-sm text-slate-500">Try one of these, or ask your own question.</p>
                <div className="mt-5 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((q) => <button key={q} type="button" onClick={() => ask(q)} className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left text-sm text-slate-700 shadow-soft transition hover:border-brand-200 hover:bg-brand-50/40">{q}</button>)}
                </div>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={cx('flex gap-2.5', m.role === 'user' && 'flex-row-reverse')}>
                <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full', m.role === 'user' ? 'bg-slate-100 text-slate-500' : 'bg-brand-50 text-brand-600')}>{m.role === 'user' ? <UserRound size={16} /> : <Bot size={16} />}</span>
                <div className={cx('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed', m.role === 'user' ? 'rounded-tr-md bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-brand' : 'rounded-tl-md border border-slate-100 bg-slate-50')}>
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.guardrail && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Badge color={(GUARD[m.guardrail] || ['', 'red'])[1]} icon={ShieldCheck}>{(GUARD[m.guardrail] || [m.guardrail.toLowerCase().replace(/_/g, ' ')])[0]}</Badge>
                      {m.personalised && <Badge color="blue">Personalised</Badge>}
                    </div>
                  )}
                  {showStages && m.stages && <ol className="mt-2 space-y-0.5 border-t border-slate-200 pt-2 text-xs text-slate-600">{m.stages.map((s, j) => <li key={j} className="flex gap-1.5"><span className={s.ok === false ? 'text-rose-600' : 'text-emerald-600'}>{s.ok === false ? '✗' : '✓'}</span>{s.stage}. {s.name.replace(/_/g, ' ')}{s.reason ? ` (${s.reason})` : ''}</li>)}</ol>}
                </div>
              </div>
            ))}
            {a.busy && <div className="flex gap-2.5"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-brand-600"><Bot size={16} /></span><div className="flex items-center gap-1 rounded-2xl rounded-tl-md border border-slate-100 bg-slate-50 px-4 py-3">{[0, 1, 2].map((d) => <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" style={{ animationDelay: `${d * 120}ms` }} />)}</div></div>}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="border-t border-slate-100 p-3">
            <ErrorNote error={a.error} />
            <div className="mt-1 flex items-end gap-2 rounded-xl border border-slate-200 bg-white p-1.5 focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100">
              <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(text); } }}
                maxLength={1000} rows={1} placeholder="Ask about the air, forecasts or planning…" aria-label="Your question"
                className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm placeholder:text-slate-400 focus:outline-none" />
              <Button type="submit" icon={Send} busy={a.busy} disabled={!text.trim()}>Send</Button>
            </div>
            <p className="mt-1.5 px-1 text-[11px] text-slate-400">Enter to send, Shift + Enter for a new line.</p>
          </form>
        </section>
        <div className="space-y-5">
          <Card icon={History} title="Previous chats">
            {!list.length ? <Empty>Your conversations appear here.</Empty> : (
              <ul className="-mx-2 space-y-0.5">
                {list.map((c) => (
                  <li key={c.id} className={cx('group flex items-center gap-1 rounded-xl px-2 transition hover:bg-slate-50', conv === c.id && 'bg-brand-50/60')}>
                    <button type="button" className="min-w-0 flex-1 py-2 text-left" onClick={() => { setConv(c.id); setMsgs(c.messages.map((m) => ({ role: m.role, content: m.content, guardrail: m.guardrail }))); }}>
                      <div className="truncate text-sm font-medium text-ink">{(c.messages.find((m) => m.role === 'user') || {}).content || 'Conversation'}</div>
                      <div className="text-xs text-slate-500">{fmt(c.started_at)}{c.is_personalised && ' · personalised'}</div>
                    </button>
                    <Confirm size="sm" kind="subtle" icon={Trash2} text="Delete?" onConfirm={async () => { await api.del(`/assistant/conversations/${c.id}`); if (conv === c.id) { setConv(null); setMsgs([]); } convs.reload(); }} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card icon={PhoneCall} title="Personal answers">
            <p className="text-sm text-slate-600">The assistant uses your health profile only if <b>AI personalisation</b> is allowed. You can change this in <Link to="/privacy" className="font-medium text-brand-700 hover:underline">Privacy &amp; data</Link>.</p>
          </Card>
        </div>
      </div>
    </Page>
  );
}
