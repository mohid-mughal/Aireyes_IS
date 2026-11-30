import { useState } from 'react';
import { api } from '../../lib/api';
import { useAction, useApi } from '../../lib/hooks';
import { fmt } from '../../lib/format';
import { Alert, Badge, Button, Card, Confirm, ErrorNote, Page, Textarea } from '../../ui/kit';

export default function Assistant() {
  const convs = useApi('/assistant/conversations');
  const [conv, setConv] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [showStages, setShowStages] = useState(false);
  const a = useAction();
  async function send(e) {
    e.preventDefault();
    const q = text.trim(); if (!q) return;
    setMsgs((m) => [...m, { role: 'user', content: q }]); setText('');
    const r = await a.run(() => api.post('/assistant/messages', { message: q, conversationId: conv || undefined }));
    if (r) { setConv(r.conversationId); setMsgs((m) => [...m, { role: 'assistant', content: r.reply, guardrail: r.guardrail, stages: r.stages, personalised: r.personalised }]); convs.reload(); }
  }
  return (
    <Page title="Air quality assistant" subtitle="Ask about air quality, forecasts and planning. Every answer passes an 8-step safety check; it never gives diagnoses, medicines or doses.">
      <Alert kind="warn">In an emergency call 1122 (Pakistan) or your local emergency number. Follow your asthma action plan.</Alert>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Conversation" className="lg:col-span-2" actions={<><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={showStages} onChange={(e) => setShowStages(e.target.checked)} />show safety checks</label><Button kind="ghost" onClick={() => { setConv(null); setMsgs([]); }}>New</Button></>}>
          <div className="mb-3 max-h-[28rem] space-y-3 overflow-y-auto" aria-live="polite">
            {!msgs.length && <p className="text-sm text-slate-500">Try: “Is this evening better than tomorrow morning for a walk?”</p>}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-brand-600 px-3 py-2 text-sm text-white' : 'max-w-[90%] rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 text-sm'}>
                <p className="whitespace-pre-wrap">{m.content}</p>
                {m.guardrail && <div className="mt-1 flex flex-wrap gap-1"><Badge color={m.guardrail === 'PASSED' ? 'green' : m.guardrail === 'REGENERATED' ? 'amber' : 'red'}>{m.guardrail.toLowerCase().replace('_', ' ')}</Badge>{m.personalised && <Badge color="blue">personalised</Badge>}</div>}
                {showStages && m.stages && <ol className="mt-2 space-y-0.5 text-xs text-slate-600">{m.stages.map((s, j) => <li key={j}>{s.stage}. {s.name.replace(/_/g, ' ')} {s.ok === false ? '✗' : '✓'}{s.reason ? ` (${s.reason})` : ''}</li>)}</ol>}
              </div>
            ))}
          </div>
          <form onSubmit={send} className="space-y-2">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Type your question" />
            <ErrorNote error={a.error} />
            <Button type="submit" busy={a.busy}>Send</Button>
          </form>
        </Card>
        <Card title="Previous conversations">
          <ul className="space-y-2 text-sm">
            {convs.data && convs.data.conversations.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2">
                <button type="button" className="truncate text-left hover:underline" onClick={() => { setConv(c.id); setMsgs(c.messages.map((m) => ({ role: m.role, content: m.content, guardrail: m.guardrail }))); }}>{fmt(c.started_at)} {c.is_personalised && '· personal'}</button>
                <Confirm text="Delete?" onConfirm={async () => { await api.del(`/assistant/conversations/${c.id}`); if (conv === c.id) { setConv(null); setMsgs([]); } convs.reload(); }}>✕</Confirm>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Personal answers use your profile only if “AI personalisation” is allowed in Privacy & data.</p>
        </Card>
      </div>
    </Page>
  );
}
