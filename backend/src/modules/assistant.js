/**
 * B5 AI Environmental & Conversational Assistant (SRS 4.7, FR-07.01 - FR-07.15).
 * Facts given to the model are minimised: AQI/forecast for the chosen point,
 * and - only with AI_PERSONALISATION consent - age group, sensitivity labels
 * and symptom counts (never names, e-mails, exact locations or other users).
 */
const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { asUser } = require('../db');
const { encrypt, decrypt } = require('../security/crypto');
const { audit } = require('../security/audit');
const { limiter } = require('../security/rateLimit');
const { can, validate, HttpError } = require('../security/middleware');
const { hasConsent } = require('../services/consentGate');
const aqi = require('../services/aqi');
const guard = require('../services/guardrails');

const router = express.Router();
router.use(can('assistant:use'));

async function buildFacts(c, userId, { lat, lon }, personal) {
  const facts = { sources: [], dataGaps: [] };
  if (lat !== undefined && lon !== undefined) {
    const cur = await aqi.current(lat, lon);
    facts.current = { aqi: cur.aqi, category: cur.category.name, status: cur.provenance.status, observedAt: cur.provenance.observedAt, mainPollutant: cur.mainPollutant,
      pm2_5: cur.pollutants.pm2_5.value, pm10: cur.pollutants.pm10.value, o3: cur.pollutants.o3.value, no2: cur.pollutants.no2.value };
    facts.sources.push(`${cur.provenance.source} (${cur.provenance.sourceType.toLowerCase()} estimate, ${cur.provenance.status.toLowerCase()})`);
    if (cur.aqi === null) facts.dataGaps.push('current AQI unavailable');
    const fc = (await aqi.forecast(lat, lon)).slice(0, 24).filter((_, i) => i % 3 === 0);
    facts.next24hForecast = fc.map((f) => ({ time: f.provenance.observedAt, aqi: f.aqi }));
    if (!fc.length) facts.dataGaps.push('forecast unavailable'); else facts.sources.push('OpenWeather forecast (estimate, uncertain)');
  } else facts.dataGaps.push('no location chosen');
  if (personal) {
    const { rows: p } = await c.query('SELECT age_group, activity_prefs, usual_duration_min FROM app.patient_profiles WHERE user_id = $1', [userId]);
    const { rows: e } = await c.query("SELECT kind, label_enc, provenance FROM app.profile_entries WHERE user_id = $1 AND kind IN ('SENSITIVITY','TRIGGER','CONDITION')", [userId]);
    const { rows: s } = await c.query(
      `SELECT category, intensity, count(*)::int AS n FROM app.symptom_events WHERE user_id = $1 AND deleted_at IS NULL AND occurred_at > now() - interval '48 hours' GROUP BY 1,2`, [userId]);
    facts.profile = p[0] ? { ageGroup: p[0].age_group, activities: p[0].activity_prefs, usualOutdoorMinutes: p[0].usual_duration_min } : null;
    facts.selfReported = e.map((x) => ({ kind: x.kind, label: decrypt(x.label_enc, 'profile.entry'), provenance: x.provenance }));
    facts.symptomsLast48h = s;
    facts.sources.push('your profile and journal (self-reported)');
  }
  return facts;
}

router.post('/messages', limiter('ai', { limit: config.rate.aiPerHour, windowSec: 3600, by: 'user' }), validate({ body: z.object({
  message: z.string().max(1000),
  conversationId: z.string().uuid().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
  // HCI Milestone 2: the reading shown in the interpretation bar, so the explanation covers exactly that reading
  focus: z.object({
    place: z.string().max(120).optional(),
    pollutantLabel: z.string().max(40).optional(),
    windowLabel: z.string().max(80).optional(),
    verdict: z.object({ value: z.number().min(0).max(1000).nullable().optional(), category: z.string().max(40).optional() }).optional(),
  }).optional(),
}) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const allowed = await hasConsent(c, req.user.id, 'AI_PERSONALISATION');
      const facts = await buildFacts(c, req.user.id, req.body, allowed);
      if (req.body.focus) facts.reading = req.body.focus; // shown to the user as "How I read your question"; numbers still go through the fact verifier
      const r = await guard.run({ message: req.body.message, facts, personalisedAllowed: allowed, llm: req.app.locals.llm });
      let convId = req.body.conversationId;
      if (convId) {
        const { rows } = await c.query('SELECT id FROM app.ai_conversations WHERE id = $1 AND user_id = $2', [convId, req.user.id]);
        if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Conversation not found');
      } else {
        const { rows } = await c.query('INSERT INTO app.ai_conversations (user_id, is_personalised) VALUES ($1,$2) RETURNING id', [req.user.id, r.personalised]);
        convId = rows[0].id;
      }
      await c.query("INSERT INTO app.ai_messages (conv_id, user_id, role, content_enc) VALUES ($1,$2,'user',$3)", [convId, req.user.id, encrypt(req.body.message, 'ai.msg')]);
      const { rows: m } = await c.query(
        "INSERT INTO app.ai_messages (conv_id, user_id, role, content_enc, guardrail_result, stages) VALUES ($1,$2,'assistant',$3,$4,$5) RETURNING id",
        [convId, req.user.id, encrypt(r.reply, 'ai.msg'), r.result, JSON.stringify(r.stages)]);
      const { rows: rec } = await c.query("INSERT INTO app.recommendations (user_id, source, ref_id, text, reasoning) VALUES ($1,'assistant',$2,$3,$4) RETURNING id",
        [req.user.id, m[0].id, r.reply.slice(0, 2000), `guardrail=${r.result}`]);
      await audit(c, { req, action: 'assistant.message', targetType: 'conversation', targetId: convId, details: { guardrail: r.result, personalised: r.personalised } });
      return { conversationId: convId, messageId: m[0].id, recommendationId: rec[0].id, reply: r.reply, guardrail: r.result, personalised: r.personalised, stages: r.stages };
    });
    res.json(out);
  } catch (e) { next(e); }
});

router.get('/conversations', async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT c.id, c.started_at, c.is_personalised, json_agg(json_build_object('role', m.role, 'content', m.content_enc, 'guardrail', m.guardrail_result, 'at', m.created_at) ORDER BY m.created_at) AS messages
       FROM app.ai_conversations c LEFT JOIN app.ai_messages m ON m.conv_id = c.id WHERE c.user_id = $1 GROUP BY c.id ORDER BY c.started_at DESC LIMIT 20`, [req.user.id])).rows);
    res.json({ conversations: rows.map((r) => ({ ...r, messages: (r.messages || []).filter((m) => m.content).map((m) => ({ ...m, content: decrypt(m.content, 'ai.msg') })) })) });
  } catch (e) { next(e); }
});

router.delete('/conversations/:id', validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      await c.query('DELETE FROM app.ai_conversations WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]);
      await audit(c, { req, action: 'assistant.conversation.delete', targetType: 'conversation', targetId: req.params.id });
    });
    res.json({ message: 'Conversation deleted' });
  } catch (e) { next(e); }
});

// FR-07.10 accept / reject / edit / ignore a recommendation
router.post('/recommendations/:id', validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ status: z.enum(['ACCEPTED', 'REJECTED', 'EDITED', 'IGNORED']), text: z.string().max(2000).optional() }) }), async (req, res, next) => {
  try {
    await asUser(req, (c) => c.query('UPDATE app.recommendations SET status = $3, text = COALESCE($4, text) WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id, req.body.status, req.body.text || null]));
    res.json({ message: 'Saved' });
  } catch (e) { next(e); }
});

module.exports = { router, buildFacts };
