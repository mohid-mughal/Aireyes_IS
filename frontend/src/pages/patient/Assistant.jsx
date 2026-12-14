/**
 * AirEyes Transparent Assistant (HCI Milestone 2: FR1 to FR9).
 *
 * Every answer shows how the question was read (place, pollutant, time,
 * scale, personal data) as editable blanks. The verdict, chart and table
 * come straight from the AQI endpoints, so they appear quickly; the written
 * explanation comes from the guarded AI pipeline (/assistant/messages), which
 * still runs all eight safety stages. Nothing about the safety rules changes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarClock, History, MessageCircleQuestion, NotebookPen, RotateCcw, Send, Sparkles, Trash2, Undo2, UserRound, X } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useApi } from '../../lib/hooks';
import { toLocalInput } from '../../lib/format';
import { Button, Modal, Page, Textarea, Toggle, cx } from '../../ui/kit';
import { PRESETS, parseQuestion, pollutantOf, readingSentence, windowLabel, windowShort } from '../../hci/reading';
import { buildAnswer, needs } from '../../hci/answer';
import { getLastPlace, setLastPlace } from '../../hci/places';
import { precheck } from '../../hci/safety';
import {
  AiExplanation, ConsentDialog, EmergencyCall, Failure, InterpretationBar, LayeredAnswer, PlaceCombo, PresetBar, Progress, SafetyStrip, Verdict,
} from '../../hci/ui';

const STARTERS = [
  'Is it okay to walk to the bus stop at 8?',
  'Bad days this week?',
  'PM2.5 in Gulberg this evening',
  'Best time for a run tomorrow?',
];
const HINTS = ['Is it safe to walk at 8 a.m.?', 'Dust in Lahore tomorrow morning', 'tmrw 6pm in G-9', 'Ozone this afternoon'];

/* ---------- question history on this device (F6, FR7) ---------- */

function useQuestionHistory(uid) {
  const k = `aireyes.assistant.history.${uid}`; const kon = `${k}.on`;
  const read = (key, d) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? d; } catch { return d; } };
  const [items, setItems] = useState(() => read(k, []));
  const [on, setOnState] = useState(() => read(kon, true));
  const [undo, setUndo] = useState(null);
  const persist = (list) => { setItems(list); try { localStorage.setItem(k, JSON.stringify(list.slice(0, 30))); } catch { /* storage unavailable */ } };
  const setOn = (v) => { setOnState(v); try { localStorage.setItem(kon, JSON.stringify(v)); } catch { /* ignore */ } if (!v) { setUndo({ label: 'History turned off and cleared.', list: items, on: true }); persist([]); } };
  return {
    items, on, undo, setOn,
    add: (e) => { if (on) persist([e, ...items.filter((x) => x.id !== e.id)]); },
    update: (id, patch) => { if (on) persist(items.map((x) => (x.id === id ? { ...x, ...patch } : x))); },
    remove: (id) => { setUndo({ label: 'Question removed.', list: items }); persist(items.filter((x) => x.id !== id)); },
    clear: () => { setUndo({ label: 'History cleared.', list: items }); persist([]); },
    restore: () => { if (undo) { persist(undo.list); if (undo.on) setOnState(true); try { localStorage.setItem(kon, 'true'); } catch { /* ignore */ } setUndo(null); } },
    dismissUndo: () => setUndo(null),
  };
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export default function Assistant() {
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const savedApi = useApi('/locations/saved');
  const consentApi = useApi('/consents');
  const saved = useMemo(() => ((savedApi.data && savedApi.data.locations) || []).map((s) => ({ ...s, lat: Number(s.lat), lon: Number(s.lon) })), [savedApi.data]);
  const allowed = !!(consentApi.data && (consentApi.data.consents.find((c) => c.type === 'AI_PERSONALISATION') || {}).granted);
  const [defPlace, setDefPlace] = useState(() => (loc.state && loc.state.place) || getLastPlace(user.id));
  useEffect(() => { if (!defPlace && saved.length) setDefPlace({ lat: saved[0].lat, lon: saved[0].lon, label: saved[0].label }); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const [turns, setTurns] = useState([]);
  const [text, setText] = useState('');
  const [formError, setFormError] = useState('');
  const [hint, setHint] = useState(0);
  const [conv, setConv] = useState(null);
  const [consentAsk, setConsentAsk] = useState(null);
  const [consentBusy, setConsentBusy] = useState(false);
  const [journalFor, setJournalFor] = useState(null);
  const [showHistory, setShowHistory] = useState(false);
  const cache = useRef(new Map());
  const box = useRef(null);
  const endRef = useRef(null);
  const hist = useQuestionHistory(user.id);
  const convRef = useRef(null);
  convRef.current = conv;

  useEffect(() => { const t = setInterval(() => setHint((h) => (h + 1) % HINTS.length), 4000); return () => clearInterval(t); }, []);

  const patchTurn = useCallback((id, fn) => setTurns((ts) => ts.map((t) => (t.id === id ? fn(t) : t))), []);
  const patchTop = useCallback((id, patch) => patchTurn(id, (t) => {
    const stack = [...t.stack]; stack[stack.length - 1] = { ...stack[stack.length - 1], ...patch }; return { ...t, stack };
  }), [patchTurn]);

  async function load(kind, p) {
    const key = `${kind}:${p.lat},${p.lon}`;
    const hit = cache.current.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.v;
    const q = qs({ lat: p.lat, lon: p.lon });
    let v;
    if (kind === 'current') v = await api.get(`/aqi/current${q}`);
    else if (kind === 'forecast') v = (await api.get(`/aqi/forecast${q}`)).forecast;
    else if (kind === 'history1') v = await api.get(`/aqi/history${q}&days=1`);
    else v = await api.get(`/aqi/history${q}&days=7`);
    cache.current.set(key, { at: Date.now(), v });
    return v;
  }

  /** Answer one reading: data first (verdict, chart, table), then the guarded written explanation. */
  async function run(turnId, reading, question, { explain = true } = {}) {
    patchTop(turnId, { step: 1, ans: null, err: null, ai: { busy: false } });
    try {
      const entries = await Promise.all(needs(reading.window).map(async (k) => [k, await load(k, reading.place)]));
      const ans = buildAnswer(reading, Object.fromEntries(entries));
      patchTop(turnId, { step: explain ? 2 : 3, ans, ai: { busy: explain } });
      if (!explain) return;
      try {
        const r = await api.post('/assistant/messages', {
          message: question, conversationId: convRef.current || undefined, lat: reading.place.lat, lon: reading.place.lon,
          focus: { place: reading.place.label, pollutantLabel: pollutantOf(reading.pollutant).label, windowLabel: windowLabel(reading.window), verdict: { value: ans.verdict.value, category: ans.verdict.category } },
        });
        setConv(r.conversationId);
        patchTop(turnId, { step: 3, ai: { busy: false, text: r.reply, guardrail: r.guardrail, personalised: r.personalised, stages: r.stages } });
      } catch (e) {
        patchTop(turnId, { step: 3, ai: { busy: false, error: e.status === 429 ? 'you have asked many questions this hour' : 'the service did not answer' } });
      }
    } catch (e) {
      patchTop(turnId, { step: 3, err: e.message || 'Could not load the air data.' });
    }
  }

  function startTurn(question, reading, found, extra = {}) {
    const id = newId();
    const turn = { id, question, found, stack: [{ reading, step: 0 }], ...extra };
    setTurns((ts) => [...ts, turn]);
    setTimeout(() => endRef.current && endRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    return id;
  }

  function ask(raw, opts = {}) {
    const q = String(raw || '').trim();
    setFormError('');
    if (!q) { setFormError('Type a question, or tap one of the quick questions above.'); box.current && box.current.focus(); return; }
    setText('');
    const safety = precheck(q);
    if (safety) {
      const id = startTurn(q, null, {}, { failure: { kind: safety === 'emergency' ? 'emergency' : 'safety' } });
      api.post('/assistant/messages', { message: q, conversationId: convRef.current || undefined })
        .then((r) => { setConv(r.conversationId); patchTurn(id, (t) => ({ ...t, failure: { ...t.failure, server: r.reply } })); }).catch(() => {});
      return;
    }
    const parsed = opts.reading ? { reading: opts.reading, found: opts.found || { place: true, window: true, pollutant: true } } : parseQuestion(q, { defaults: { place: defPlace }, saved });
    if (parsed.unsupportedOnly) {
      startTurn(q, null, {}, { failure: { kind: 'unsupported', topic: parsed.unsupported } });
      return;
    }
    if (!parsed.reading.place || (parsed.clarify && parsed.clarify.text && !parsed.found.place)) {
      startTurn(q, parsed.reading, parsed.found, { failure: { kind: 'clarify', text: parsed.clarify ? parsed.clarify.text : '' } });
      return;
    }
    const id = startTurn(q, parsed.reading, parsed.found, { note: parsed.unsupported ? `I answered the air quality part. I can't answer about ${parsed.unsupported}.` : null });
    hist.add({ id, question: q, reading: parsed.reading, at: new Date().toISOString() });
    setLastPlace(user.id, parsed.reading.place);
    run(id, parsed.reading, q);
  }

  function preset(p) {
    if (!defPlace) { ask(`Air quality ${p.label.toLowerCase()}`); return; }
    const reading = { place: defPlace, pollutant: 'aqi', window: p.window, scale: 'US AQI (EPA 2024)', personalRequested: false };
    ask(`What is the air quality ${p.window.kind === 'now' ? 'right now' : p.window.kind === 'week' ? 'this week' : p.window.kind === 'today' ? 'today' : 'over the next 6 hours'} in ${defPlace.label}?`, { reading, found: { place: false, window: true, pollutant: false } });
  }

  // arriving from Home with a preset or a question (UR1: first answer in 3 interactions or fewer)
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current || !loc.state) return;
    arrived.current = true;
    if (loc.state.preset) { const p = PRESETS.find((x) => x.id === loc.state.preset); if (p) preset(p); }
    else if (loc.state.question) ask(loc.state.question);
    nav('.', { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function change(turn, patch) {
    const top = turn.stack[turn.stack.length - 1];
    const reading = { ...top.reading, ...patch };
    patchTurn(turn.id, (t) => ({ ...t, failure: null, found: { ...t.found, ...Object.fromEntries(Object.keys(patch).map((k) => [k === 'window' ? 'window' : k, true])) }, stack: [...t.stack, { reading, step: 0 }] }));
    hist.update(turn.id, { reading });
    if (patch.place) { setLastPlace(user.id, patch.place); setDefPlace(patch.place); }
    run(turn.id, reading, turn.question);
  }
  function notMeant(turn) {
    if (turn.stack.length < 2) return;
    const prev = turn.stack[turn.stack.length - 2];
    patchTurn(turn.id, (t) => ({ ...t, stack: t.stack.slice(0, -1) }));
    hist.update(turn.id, { reading: prev.reading });
  }
  function choosePlace(turn, place) {
    const reading = { ...(turn.stack[0].reading || { pollutant: 'aqi', window: { kind: 'now' }, scale: 'US AQI (EPA 2024)' }), place };
    patchTurn(turn.id, (t) => ({ ...t, failure: null, found: { ...t.found, place: true }, stack: [{ reading, step: 0 }] }));
    hist.add({ id: turn.id, question: turn.question, reading, at: new Date().toISOString() });
    setLastPlace(user.id, place); setDefPlace(place);
    run(turn.id, reading, turn.question);
  }
  async function confirmConsent() {
    setConsentBusy(true);
    try {
      await api.put('/consents', { type: 'AI_PERSONALISATION', granted: consentAsk.turnOn });
      await consentApi.reload();
      const t = turns.find((x) => x.id === consentAsk.turnId);
      if (t && !t.failure) { const top = t.stack[t.stack.length - 1]; run(t.id, top.reading, t.question); }
    } finally { setConsentBusy(false); setConsentAsk(null); }
  }
  function planFrom(reading, ans) {
    const start = ans && reading.window.kind !== 'week' && reading.window.kind !== 'now' ? ans.from : new Date();
    const end = ans && reading.window.kind !== 'week' && reading.window.kind !== 'now' ? ans.to : new Date(Date.now() + 6 * 3600_000);
    nav('/planner', { state: { fromAssistant: true, place: reading.place, earliestStart: toLocalInput(start < new Date() ? new Date() : start), latestEnd: toLocalInput(end), windowText: windowLabel(reading.window) } });
  }
  const searchPlaces = useCallback(async (q) => (await api.get(`/locations/search${qs({ q })}`)).results.map((r) => ({ label: r.name, lat: r.lat, lon: r.lon })), []);

  const empty = !turns.length;
  return (
    <Page title="Ask AirEyes" icon={Sparkles} subtitle="Ask about the air in plain words. I show how I read your question, and you can change any part of it.">
      <SafetyStrip />
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="min-w-0 space-y-5 lg:col-span-2" aria-label="Conversation">
          {empty && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
              <h2 className="text-xl font-semibold text-ink">What would you like to know?</h2>
              <p className="mt-1 text-base text-slate-700">Tap a quick question for {defPlace ? <b>{defPlace.label}</b> : 'your place'}, or try an example.</p>
              <div className="mt-4"><PresetBar onPick={preset} /></div>
              <h3 className="mt-5 text-base font-semibold text-slate-800">Examples</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {STARTERS.map((s) => (
                  <li key={s}><button type="button" onClick={() => ask(s)} className="flex min-h-12 w-full items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-left text-base text-slate-800 hover:border-brand-400 hover:bg-brand-50"><MessageCircleQuestion size={18} className="shrink-0 text-brand-700" aria-hidden />{s}</button></li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-slate-600">I can answer about the AQI, PM2.5, dust (PM10), ozone and traffic fumes (NO2), for a place and a time up to four days ahead or the last seven days.</p>
            </div>
          )}

          {turns.map((t) => <Turn key={t.id} t={t} saved={saved} allowed={allowed} searchPlaces={searchPlaces}
            onChange={(p) => change(t, p)} onNotMeant={() => notMeant(t)} onAsk={ask} onChoosePlace={(p) => choosePlace(t, p)}
            onConsent={(on) => setConsentAsk({ turnOn: on, turnId: t.id })} onPlan={planFrom} onJournal={(r, a) => setJournalFor({ reading: r, ans: a, question: t.question })} />)}
          <div ref={endRef} />

          {/* Improvement after evaluation (finding E1): on phones the sticky composer covered almost half the screen and hid the answer. It now stays in the page flow on small screens, with the presets in one scrollable row. */}
          <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="z-10 rounded-2xl border border-slate-300 bg-white/95 p-3 shadow-lift backdrop-blur lg:sticky lg:bottom-4">
            {!empty && <div className="mb-2"><PresetBar onPick={preset} label="Quick questions" scroll /></div>}
            <label htmlFor="ask-box" className="mb-1 block text-base font-semibold text-ink">Your question</label>
            <div className="flex items-end gap-2">
              <Textarea id="ask-box" ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={1000}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(text); } }}
                placeholder={`For example: ${HINTS[hint]}`} aria-describedby="ask-hint ask-err"
                className="min-h-12! flex-1 text-lg!" />
              <Button type="submit" size="lg" icon={Send} className="min-h-12">Ask</Button>
            </div>
            <p id="ask-hint" className="mt-1 text-sm text-slate-600">Name a place and a time if you like. Short forms work, such as "tmrw 8am" or "g9".</p>
            {formError && <p id="ask-err" role="alert" className="mt-1 text-base font-medium text-rose-800">{formError}</p>}
          </form>
        </section>

        <aside className="space-y-4" aria-label="Your questions">
          <div className="lg:hidden"><Button kind="secondary" size="lg" icon={History} onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>{showHistory ? 'Hide' : 'Show'} your questions ({hist.items.length})</Button></div>
          <div className={cx(!showHistory && 'hidden lg:block')}>
            <HistoryPanel hist={hist} onReopen={(h) => ask(h.question, { reading: h.reading })} onEdit={(h) => { setText(h.question); box.current && box.current.focus(); }} />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-base text-slate-700 shadow-soft">
            <h2 className="mb-1 flex items-center gap-2 text-base font-semibold text-ink"><UserRound size={18} aria-hidden />Your data</h2>
            Personal answers are <b>{allowed ? 'on' : 'off'}</b>. {allowed ? 'Your profile and journal are used only when you ask about yourself.' : 'Answers are general.'}{' '}
            <button type="button" className="font-semibold text-brand-800 underline" onClick={() => setConsentAsk({ turnOn: !allowed, turnId: null })}>{allowed ? 'Turn off' : 'Turn on'}</button>
          </div>
        </aside>
      </div>
      {hist.undo && (
        <div role="status" className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-base text-white shadow-lift lg:bottom-6">
          <span className="flex-1">{hist.undo.label}</span>
          <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 font-semibold text-brand-200 hover:bg-white/10" onClick={hist.restore}><Undo2 size={16} aria-hidden />Undo</button>
          <button type="button" aria-label="Dismiss" className="rounded-lg p-2 hover:bg-white/10" onClick={hist.dismissUndo}><X size={16} /></button>
        </div>
      )}
      <ConsentDialog open={!!consentAsk} turnOn={consentAsk && consentAsk.turnOn} busy={consentBusy} onCancel={() => setConsentAsk(null)} onConfirm={confirmConsent} />
      <JournalDialog item={journalFor} onClose={() => setJournalFor(null)} />
    </Page>
  );
}

function Turn({ t, saved, allowed, searchPlaces, onChange, onNotMeant, onAsk, onChoosePlace, onConsent, onPlan, onJournal }) {
  const top = t.stack[t.stack.length - 1];
  const reading = top.reading;
  return (
    <article className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft animate-rise sm:p-5" aria-label={`Question: ${t.question}`}>
      <div className="flex justify-end"><p className="max-w-[90%] rounded-2xl rounded-tr-md bg-brand-700 px-4 py-2.5 text-lg text-white">{t.question}</p></div>
      {t.failure ? <TurnFailure t={t} reading={reading} saved={saved} searchPlaces={searchPlaces} onAsk={onAsk} onChoosePlace={onChoosePlace} /> : (
        <>
          {/* Improvement after evaluation (finding E3): verdict first, straight under the question, so the answer is visible without scrolling; the reading follows directly. */}
          {top.ans && <Verdict ans={top.ans} reading={reading} />}
          {!top.ans && !top.err && <Progress step={top.step || 0} />}
          <InterpretationBar reading={reading} found={t.found} saved={saved} searchPlaces={searchPlaces} busy={top.step < 3 && !top.ans}
            personal={{ allowed, used: allowed && reading.personalRequested, onAsk: onConsent }}
            onChange={onChange} onNotMeant={onNotMeant} canRestore={t.stack.length > 1} />
          {t.stack.length > 1 && <p className="text-sm text-slate-600">You changed this reading {t.stack.length - 1} time{t.stack.length > 2 ? 's' : ''}. "Not what I meant" goes back one step each time.</p>}
          {t.note && <p className="rounded-xl bg-slate-100 px-3 py-2 text-base text-slate-800">{t.note}</p>}
          {top.err && <Failure kind="data" title="I could not get the air data" suggestions={['Air quality now in Islamabad']} onSuggest={onAsk}>{top.err} Your question is kept. Try again, or pick another place.</Failure>}
          {top.ans && (
            <LayeredAnswer ans={top.ans} reading={reading} stages={top.ai && top.ai.stages} showVerdict={false}
              ai={<AiExplanation {...(top.ai || {})} />}>
              {top.ans.gap && <Failure kind="data" title="No data for that time" suggestions={['Today', 'Tomorrow'].map((w) => `Air quality ${w.toLowerCase()} in ${reading.place.label}`)} onSuggest={onAsk}>Forecasts reach about four days ahead, and history goes back seven days here.</Failure>}
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                <Button size="lg" icon={CalendarClock} onClick={() => onPlan(reading, top.ans)}>Plan an activity</Button>
                <Button kind="secondary" size="lg" icon={NotebookPen} onClick={() => onJournal(reading, top.ans)}>Save to journal</Button>
              </div>
            </LayeredAnswer>
          )}
        </>
      )}
    </article>
  );
}

function TurnFailure({ t, reading, saved, searchPlaces, onAsk, onChoosePlace }) {
  const f = t.failure;
  if (f.kind === 'emergency') {
    return (
      <Failure kind="emergency" title="This may be an emergency" extra={<EmergencyCall />}>
        AirEyes cannot help in an emergency. If breathing is very hard, lips look blue, or your reliever is not helping, call 1122 now and follow your asthma action plan.
      </Failure>
    );
  }
  if (f.kind === 'safety') {
    return (
      <Failure kind="safety" title="I can't answer medical questions" suggestions={['Is the air okay for a walk now?', 'Best time to be outdoors today', 'What is PM2.5 doing this evening?']} onSuggest={onAsk}
        extra={<p className="mt-2 text-base text-slate-800">For medicines, doses or what a symptom means, please use your asthma action plan or ask your doctor. In an emergency call <a className="font-semibold underline" href="tel:1122">1122</a>.</p>}>
        AirEyes explains the air and helps you plan. It never diagnoses or suggests medicines or doses.
      </Failure>
    );
  }
  if (f.kind === 'unsupported') {
    return (
      <Failure kind="info" title={`I can't answer about ${f.topic} yet`} suggestions={['Air quality now', 'Best time to be outdoors today']} onSuggest={onAsk}>
        AirEyes has air quality data only (AQI and pollutants such as PM2.5, dust and ozone), not {f.topic}. Your question is kept above, so you can rephrase it.
      </Failure>
    );
  }
  return (
    <Failure kind="info" title={f.text ? `Which place did you mean by "${f.text}"?` : 'Which place should I check?'}
      extra={<div className="mt-3"><PlaceCombo saved={saved} searchPlaces={searchPlaces} onPick={onChoosePlace} autoFocus /></div>}>
      {f.text ? 'I don\'t know that place yet. Pick the closest one and I will answer straight away.' : 'Choose a place once and I will remember it for next time.'}
      {reading && <span className="block text-sm text-slate-600">I will keep the rest of your question: {pollutantOf(reading.pollutant).short}, {windowShort(reading.window)}.</span>}
    </Failure>
  );
}

function HistoryPanel({ hist, onReopen, onEdit }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><History size={18} aria-hidden />Your questions</h2>
        {hist.items.length > 0 && <Button kind="subtle" size="sm" icon={Trash2} onClick={hist.clear}>Clear all</Button>}
      </div>
      <label className="mt-2 flex items-center justify-between gap-3 text-sm text-slate-700">
        <span>Keep my questions on this device only</span>
        <Toggle checked={hist.on} onChange={hist.setOn} label="Keep question history" />
      </label>
      {!hist.items.length ? <p className="mt-3 text-base text-slate-600">{hist.on ? 'Questions you ask appear here. You can reopen, edit or remove them.' : 'History is off. Nothing is kept.'}</p> : (
        <ul className="mt-3 space-y-2">
          {hist.items.slice(0, 12).map((h) => (
            <li key={h.id} className="rounded-xl border border-slate-200 p-3">
              <div className="text-base font-medium text-ink">{h.question}</div>
              <div className="mt-0.5 text-sm text-slate-600">{h.reading ? readingSentence(h.reading) : ''}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button kind="soft" size="sm" icon={RotateCcw} onClick={() => onReopen(h)}>Reopen</Button>
                <Button kind="secondary" size="sm" onClick={() => onEdit(h)}>Edit</Button>
                <Button kind="subtle" size="sm" icon={X} onClick={() => hist.remove(h.id)} aria-label={`Remove ${h.question}`}>Remove</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** FR8: save an answer as a private journal note, after review. */
function JournalDialog({ item, onClose }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!item) return;
    const v = item.ans.verdict;
    setNote(`Air check: ${v.category}${v.value !== null ? ` (index ${v.value})` : ''}. ${readingSentence(item.reading)}. Source: ${(item.ans.sources[0] || {}).name || 'AirEyes'}.`);
    setDone(false); setErr('');
  }, [item]);
  if (!item) return null;
  async function save() {
    setBusy(true); setErr('');
    try { await api.post('/journal/entries', { text: note, occurredAt: new Date().toISOString(), timezone: 'Asia/Karachi', category: 'OTHER', intensity: null }); setDone(true); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} icon={NotebookPen} title={done ? 'Saved to your journal' : 'Save this answer to your journal?'}
      footer={done ? <><Link to="/journal"><Button kind="secondary" size="lg">Open journal</Button></Link><Button size="lg" onClick={onClose}>Done</Button></> : <><Button kind="secondary" size="lg" onClick={onClose}>Cancel</Button><Button size="lg" busy={busy} onClick={save}>Save note</Button></>}>
      {done ? <p className="text-base">Only you can see it. It is not shared with a doctor unless you choose that in Privacy &amp; data.</p> : (
        <div className="space-y-2">
          <label htmlFor="jn" className="block text-base font-medium text-slate-800">Note (you can edit it)</label>
          <Textarea id="jn" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className="text-base!" />
          <p className="text-sm text-slate-600">Private to you. Nothing is shared with a doctor unless you choose it.</p>
          {err && <p role="alert" className="text-base text-rose-800">{err}</p>}
        </div>
      )}
    </Modal>
  );
}
