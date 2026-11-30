/**
 * B6 Community Environmental Reporting & Forum (SRS 4.10, FR-10.01 - FR-10.19).
 * Location is always blurred to ~1 km (2 decimals) and only stored with
 * COMMUNITY_LOCATION consent; photos are EXIF-stripped and encrypted; author
 * identities are shown only as pseudonyms; one vote per user per report/poll
 * (DB UNIQUE); community content is always labelled unverified and is never
 * turned into official readings (FR-10.19). Output encoding is done by React.
 */
const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { asUser } = require('../db');
const { encrypt, decrypt, sha256 } = require('../security/crypto');
const { audit } = require('../security/audit');
const { limiter } = require('../security/rateLimit');
const { can, validate, HttpError } = require('../security/middleware');
const { requireConsent } = require('../services/consentGate');
const { acceptUpload } = require('../services/uploads');

const router = express.Router();
const writeLimit = limiter('community-write', { limit: config.rate.reportPerHour, windowSec: 3600, by: 'user' });
const id = z.object({ id: z.string().uuid() });
const pseudonym = (userId) => `Neighbour-${sha256(`${config.hmacKey}:${userId}`).slice(0, 6).toUpperCase()}`;

// ---------------- environmental reports ----------------
router.get('/reports', can('community:read'), validate({ query: z.object({
  lat: z.coerce.number().min(-90).max(90).optional(), lon: z.coerce.number().min(-180).max(180).optional(),
  hours: z.coerce.number().int().min(1).max(720).default(72),
}) }), async (req, res, next) => {
  try {
    const q = req.validQuery;
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT r.id, r.user_id, r.category, r.observed_at, r.approx_lat, r.approx_lon, r.area_label, r.description, r.status, r.created_at, r.corrected_at,
              (r.photo_enc IS NOT NULL) AS has_photo,
              count(v.*) FILTER (WHERE v.vote = 'support')::int AS supports, count(v.*) FILTER (WHERE v.vote = 'dispute')::int AS disputes,
              max(CASE WHEN v.user_id = $4 THEN v.vote END) AS my_vote
       FROM app.community_reports r LEFT JOIN app.report_votes v ON v.report_id = r.id
       WHERE r.created_at > now() - make_interval(hours => $3)
         AND ($1::numeric IS NULL OR abs(r.approx_lat - $1) < 0.5) AND ($2::numeric IS NULL OR abs(r.approx_lon - $2) < 0.5)
       GROUP BY r.id ORDER BY r.created_at DESC LIMIT 200`, [q.lat ?? null, q.lon ?? null, q.hours, req.user.id])).rows);
    res.json({
      reports: rows.map((r) => ({ ...r, user_id: undefined, author: pseudonym(r.user_id), mine: r.user_id === req.user.id, sourceType: 'COMMUNITY', verified: false })),
      note: 'Community reports are unverified observations from users. They are never used as official air-quality readings.',
    });
  } catch (e) { next(e); }
});

const reportSchema = z.object({
  category: z.enum(['smoke', 'fire', 'dust', 'burning', 'odour', 'other']),
  observedAt: z.coerce.date(),
  lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180),
  areaLabel: z.string().trim().max(80).optional(),
  description: z.string().trim().min(3).max(1000),
  photoBase64: z.string().max(3_000_000).optional(),
});

router.post('/reports', can('community:participate'), writeLimit, validate({ body: reportSchema }), async (req, res, next) => {
  try {
    const b = req.body;
    if (b.observedAt > new Date(Date.now() + 5 * 60_000) || b.observedAt < new Date(Date.now() - 7 * 86400_000)) {
      throw new HttpError(422, 'VALIDATION', 'The observation time must be within the last 7 days');
    }
    const photo = b.photoBase64 ? acceptUpload(b.photoBase64, { allowed: ['image/jpeg', 'image/png'], maxBytes: 2 * 1024 * 1024 }) : null;
    const rid = await asUser(req, async (c) => {
      await requireConsent(c, req.user.id, 'COMMUNITY_LOCATION');
      const { rows } = await c.query(
        `INSERT INTO app.community_reports (user_id, category, observed_at, approx_lat, approx_lon, area_label, description, photo_enc, photo_mime)
         VALUES ($1,$2,$3,round($4::numeric,2),round($5::numeric,2),$6,$7,$8,$9) RETURNING id`,
        [req.user.id, b.category, b.observedAt, b.lat, b.lon, b.areaLabel || null, b.description,
          photo ? encrypt(photo.buf.toString('base64'), 'community.photo') : null, photo ? photo.mime : null]);
      await audit(c, { req, action: 'community.report.create', targetType: 'community_report', targetId: rows[0].id });
      return rows[0].id;
    });
    res.status(201).json({ id: rid, message: 'Thanks. Your report is shown as unverified, with its location blurred to about 1 km.' });
  } catch (e) { next(e); }
});

router.get('/reports/:id/photo', can('community:read'), validate({ params: id }), async (req, res, next) => {
  try {
    const r = await asUser(req, async (c) => (await c.query('SELECT photo_enc, photo_mime FROM app.community_reports WHERE id = $1', [req.params.id])).rows[0]);
    if (!r || !r.photo_enc) throw new HttpError(404, 'NOT_FOUND', 'No photo');
    res.setHeader('Content-Type', r.photo_mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.send(Buffer.from(decrypt(r.photo_enc, 'community.photo'), 'base64'));
  } catch (e) { next(e); }
});

async function recomputeStatus(c, reportId) {
  await c.query(
    `UPDATE app.community_reports r SET status = CASE
        WHEN s.sup >= 3 AND s.sup > s.dis * 2 THEN 'SUPPORTED'::app.report_status
        WHEN s.dis >= 3 AND s.dis >= s.sup THEN 'DISPUTED'::app.report_status
        ELSE 'UNVERIFIED'::app.report_status END
     FROM (SELECT count(*) FILTER (WHERE vote='support') AS sup, count(*) FILTER (WHERE vote='dispute') AS dis FROM app.report_votes WHERE report_id = $1) s
     WHERE r.id = $1 AND r.status IN ('UNVERIFIED','SUPPORTED','DISPUTED')`, [reportId]);
}

router.post('/reports/:id/vote', can('community:participate'), writeLimit, validate({ params: id, body: z.object({ vote: z.enum(['support', 'dispute']) }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const { rows } = await c.query('SELECT user_id FROM app.community_reports WHERE id = $1', [req.params.id]);
      if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Report not found');
      if (rows[0].user_id === req.user.id) throw new HttpError(400, 'OWN_REPORT', 'You cannot vote on your own report');
      await c.query(`INSERT INTO app.report_votes (report_id, user_id, vote) VALUES ($1,$2,$3)
                     ON CONFLICT (report_id, user_id) DO UPDATE SET vote = EXCLUDED.vote, created_at = now()`, [req.params.id, req.user.id, req.body.vote]);
      await recomputeStatus(c, req.params.id);
    });
    res.json({ message: 'Vote recorded' });
  } catch (e) { next(e); }
});

router.patch('/reports/:id', can('community:participate'), validate({ params: id, body: z.object({ description: z.string().trim().min(3).max(1000).optional(), withdraw: z.boolean().optional() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = req.body.withdraw
        ? await c.query("UPDATE app.community_reports SET status = 'WITHDRAWN', corrected_at = now() WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id])
        : await c.query('UPDATE app.community_reports SET description = COALESCE($3, description), corrected_at = now() WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id, req.body.description || null]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Report not found or not yours');
      await audit(c, { req, action: req.body.withdraw ? 'community.report.withdraw' : 'community.report.correct', targetType: 'community_report', targetId: req.params.id });
    });
    res.json({ message: 'Updated' });
  } catch (e) { next(e); }
});

// ---------------- forum ----------------
router.get('/topics', can('community:read'), async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      `SELECT t.id, t.user_id, t.title, t.body, t.area, t.status, t.created_at, count(r.*)::int AS replies
       FROM app.forum_topics t LEFT JOIN app.forum_replies r ON r.topic_id = t.id AND r.status = 'visible'
       GROUP BY t.id ORDER BY t.created_at DESC LIMIT 100`)).rows);
    res.json({ topics: rows.map((t) => ({ ...t, user_id: undefined, author: pseudonym(t.user_id), mine: t.user_id === req.user.id })) });
  } catch (e) { next(e); }
});

router.post('/topics', can('community:participate'), writeLimit, validate({ body: z.object({ title: z.string().trim().min(3).max(160), body: z.string().trim().min(1).max(4000), area: z.string().trim().max(80).optional() }) }), async (req, res, next) => {
  try {
    const tid = await asUser(req, async (c) => (await c.query('INSERT INTO app.forum_topics (user_id, title, body, area) VALUES ($1,$2,$3,$4) RETURNING id', [req.user.id, req.body.title, req.body.body, req.body.area || null])).rows[0].id);
    res.status(201).json({ id: tid });
  } catch (e) { next(e); }
});

router.get('/topics/:id', can('community:read'), validate({ params: id }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const t = (await c.query('SELECT * FROM app.forum_topics WHERE id = $1', [req.params.id])).rows[0];
      if (!t) throw new HttpError(404, 'NOT_FOUND', 'Topic not found');
      const replies = (await c.query(
        `SELECT r.id, r.user_id, r.body, r.status, r.created_at, count(x.*)::int AS likes FROM app.forum_replies r
         LEFT JOIN app.reactions x ON x.target_type = 'reply' AND x.target_id = r.id WHERE r.topic_id = $1 GROUP BY r.id ORDER BY r.created_at`, [req.params.id])).rows;
      return { topic: { ...t, user_id: undefined, author: pseudonym(t.user_id) }, replies: replies.map((r) => ({ ...r, user_id: undefined, author: pseudonym(r.user_id), mine: r.user_id === req.user.id })) };
    });
    res.json(out);
  } catch (e) { next(e); }
});

router.post('/topics/:id/replies', can('community:participate'), writeLimit, validate({ params: id, body: z.object({ body: z.string().trim().min(1).max(2000) }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const t = (await c.query('SELECT status FROM app.forum_topics WHERE id = $1', [req.params.id])).rows[0];
      if (!t || t.status !== 'open') throw new HttpError(400, 'CLOSED', 'This topic is not open for replies');
      await c.query('INSERT INTO app.forum_replies (topic_id, user_id, body) VALUES ($1,$2,$3)', [req.params.id, req.user.id, req.body.body]);
    });
    res.status(201).json({ message: 'Reply posted' });
  } catch (e) { next(e); }
});

router.post('/reactions', can('community:participate'), validate({ body: z.object({ targetType: z.enum(['reply', 'report', 'topic']), targetId: z.string().uuid(), reaction: z.enum(['like', 'helpful', 'concern']) }) }), async (req, res, next) => {
  try {
    await asUser(req, (c) => c.query('INSERT INTO app.reactions (user_id, target_type, target_id, reaction) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [req.user.id, req.body.targetType, req.body.targetId, req.body.reaction]));
    res.json({ message: 'Thanks' });
  } catch (e) { next(e); }
});

// ---------------- polls ----------------
router.get('/polls', can('community:read'), async (req, res, next) => {
  try {
    const polls = await asUser(req, async (c) => {
      const ps = (await c.query("SELECT id, creator_id, question, opens_at, closes_at, created_at FROM app.polls WHERE status = 'visible' ORDER BY created_at DESC LIMIT 50")).rows;
      const out = [];
      for (const p of ps) {
        // eslint-disable-next-line no-await-in-loop
        const opts = (await c.query(`SELECT o.id, o.text, o.position, count(v.*)::int AS votes FROM app.poll_options o LEFT JOIN app.poll_votes v ON v.option_id = o.id
                                      WHERE o.poll_id = $1 GROUP BY o.id ORDER BY o.position`, [p.id])).rows;
        // eslint-disable-next-line no-await-in-loop
        const mine = (await c.query('SELECT option_id FROM app.poll_votes WHERE poll_id = $1 AND user_id = $2', [p.id, req.user.id])).rows[0];
        const total = opts.reduce((a, o) => a + o.votes, 0);
        out.push({ ...p, creator_id: undefined, author: pseudonym(p.creator_id), open: new Date(p.opens_at) <= new Date() && new Date(p.closes_at) > new Date(),
          options: opts.map((o) => ({ ...o, share: total ? Math.round((o.votes / total) * 100) : 0 })), participants: total, myVote: mine ? mine.option_id : null });
      }
      return out;
    });
    res.json({ polls, note: 'Results show only the people who chose to answer. They are not a scientific survey.' });
  } catch (e) { next(e); }
});

router.post('/polls', can('community:participate'), writeLimit, validate({ body: z.object({
  question: z.string().trim().min(5).max(200), options: z.array(z.string().trim().min(1).max(120)).min(2).max(6),
  opensAt: z.coerce.date().optional(), closesAt: z.coerce.date(),
}) }), async (req, res, next) => {
  try {
    const opens = req.body.opensAt || new Date();
    if (req.body.closesAt <= opens) throw new HttpError(422, 'VALIDATION', 'Closing time must be after opening time');
    const pid = await asUser(req, async (c) => {
      const { rows } = await c.query('INSERT INTO app.polls (creator_id, question, opens_at, closes_at) VALUES ($1,$2,$3,$4) RETURNING id', [req.user.id, req.body.question, opens, req.body.closesAt]);
      for (let i = 0; i < req.body.options.length; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await c.query('INSERT INTO app.poll_options (poll_id, text, position) VALUES ($1,$2,$3)', [rows[0].id, req.body.options[i], i]);
      }
      return rows[0].id;
    });
    res.status(201).json({ id: pid });
  } catch (e) { next(e); }
});

router.post('/polls/:id/vote', can('community:participate'), validate({ params: id, body: z.object({ optionId: z.string().uuid() }) }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const p = (await c.query('SELECT opens_at, closes_at FROM app.polls WHERE id = $1', [req.params.id])).rows[0];
      if (!p) throw new HttpError(404, 'NOT_FOUND', 'Poll not found');
      if (new Date(p.opens_at) > new Date() || new Date(p.closes_at) <= new Date()) throw new HttpError(400, 'POLL_CLOSED', 'This poll is not open');
      const o = (await c.query('SELECT 1 FROM app.poll_options WHERE id = $1 AND poll_id = $2', [req.body.optionId, req.params.id])).rows[0];
      if (!o) throw new HttpError(400, 'BAD_OPTION', 'Invalid option');
      const r = await c.query('INSERT INTO app.poll_votes (poll_id, option_id, user_id) VALUES ($1,$2,$3) ON CONFLICT (poll_id, user_id) DO NOTHING', [req.params.id, req.body.optionId, req.user.id]);
      if (!r.rowCount) throw new HttpError(409, 'ALREADY_VOTED', 'You have already voted in this poll');
    });
    res.json({ message: 'Vote counted' });
  } catch (e) { next(e); }
});

// ---------------- flags (FR-10.15) ----------------
router.post('/flags', can('community:participate'), writeLimit, validate({ body: z.object({
  targetType: z.enum(['report', 'topic', 'reply', 'poll']), targetId: z.string().uuid(),
  reason: z.enum(['misleading', 'abusive', 'spam', 'harmful', 'fabricated', 'privacy', 'other']), note: z.string().trim().max(500).optional(),
}) }), async (req, res, next) => {
  try {
    await asUser(req, (c) => c.query('INSERT INTO app.content_flags (reporter_id, target_type, target_id, reason, note) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
      [req.user.id, req.body.targetType, req.body.targetId, req.body.reason, req.body.note || null]));
    res.status(201).json({ message: 'Thanks, a moderator will review it.' });
  } catch (e) { next(e); }
});

module.exports = { router, pseudonym };
