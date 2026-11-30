/**
 * C3 Community moderation (SRS 4.10 FR-10.15 - FR-10.17, 5.5.1).
 * Moderators work only on community content: they never see health data,
 * author identities are shown as pseudonyms, and every decision is recorded
 * in moderation_actions and the tamper-evident audit log. Hidden content is
 * kept (not destroyed) so a decision can be restored on appeal.
 */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { audit } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');
const { pseudonym } = require('./community');

const router = express.Router();
router.use(can('moderation:act'));

const TABLE = { report: 'community_reports', topic: 'forum_topics', reply: 'forum_replies', poll: 'polls' };
const TEXT = { report: 'description', topic: "title || ': ' || body", reply: 'body', poll: 'question' };
const OWNER = { report: 'user_id', topic: 'user_id', reply: 'user_id', poll: 'creator_id' };
const STATUS = {
  report: { hide: 'HIDDEN', remove: 'REMOVED', restore: 'UNVERIFIED', keep: null },
  topic: { hide: 'hidden', remove: 'hidden', restore: 'open', keep: null },
  reply: { hide: 'hidden', remove: 'hidden', restore: 'visible', keep: null },
  poll: { hide: 'hidden', remove: 'hidden', restore: 'visible', keep: null },
};

router.get('/queue', validate({ query: z.object({ status: z.enum(['OPEN', 'ESCALATED', 'RESOLVED']).default('OPEN') }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      const flags = (await c.query(
        `SELECT target_type, target_id, array_agg(DISTINCT reason) AS reasons, count(*)::int AS flag_count, min(created_at) AS first_flagged,
                array_agg(id) AS flag_ids, array_remove(array_agg(note), NULL) AS notes
         FROM app.content_flags WHERE status = $1 GROUP BY target_type, target_id ORDER BY count(*) DESC, min(created_at) LIMIT 100`, [req.validQuery.status])).rows;
      for (const f of flags) {
        // eslint-disable-next-line no-await-in-loop
        const t = (await c.query(`SELECT ${TEXT[f.target_type]} AS text, status::text AS status, ${OWNER[f.target_type]} AS owner, created_at FROM app.${TABLE[f.target_type]} WHERE id = $1`, [f.target_id])).rows[0];
        f.content = t ? { text: t.text, status: t.status, author: pseudonym(t.owner), createdAt: t.created_at } : null;
      }
      return flags;
    });
    res.json({ items: out });
  } catch (e) { next(e); }
});

router.post('/act', validate({ body: z.object({
  targetType: z.enum(['report', 'topic', 'reply', 'poll']), targetId: z.string().uuid(),
  action: z.enum(['hide', 'keep', 'warn', 'escalate', 'remove', 'restore']), notes: z.string().trim().min(3).max(500),
}) }), async (req, res, next) => {
  try {
    const { targetType, targetId, action, notes } = req.body;
    const result = await asUser(req, async (c) => {
      const exists = (await c.query(`SELECT ${OWNER[targetType]} AS owner FROM app.${TABLE[targetType]} WHERE id = $1`, [targetId])).rows[0];
      if (!exists) throw new HttpError(404, 'NOT_FOUND', 'Content not found');
      const newStatus = STATUS[targetType][action];
      if (newStatus) await c.query(`UPDATE app.${TABLE[targetType]} SET status = $2 WHERE id = $1`, [targetId, newStatus]);
      const flagStatus = action === 'escalate' ? 'ESCALATED' : 'RESOLVED';
      const flags = await c.query("UPDATE app.content_flags SET status = $3 WHERE target_type = $1 AND target_id = $2 AND status IN ('OPEN','ESCALATED') RETURNING id", [targetType, targetId, flagStatus]);
      await c.query('INSERT INTO app.moderation_actions (flag_id, target_type, target_id, moderator_id, action, notes) VALUES ($1,$2,$3,$4,$5,$6)',
        [flags.rows[0] ? flags.rows[0].id : null, targetType, targetId, req.user.id, action, notes]);
      await audit(c, { req, action: `moderation.${action}`, targetType, targetId, details: { flags: flags.rowCount } });
      return { owner: exists.owner, flags: flags.rowCount, newStatus };
    });
    if (action === 'warn' || action === 'hide' || action === 'remove') {
      const { notify } = require('../services/notify'); // eslint-disable-line global-require
      await notify({ userId: result.owner, type: 'SECURITY', title: 'A moderator reviewed your post', body: `Outcome: ${action}. Reason: ${notes}`, dedupeKey: `mod:${targetId}:${action}` });
    }
    res.json({ message: `Done: ${action}`, resolvedFlags: result.flags, status: result.newStatus });
  } catch (e) { next(e); }
});

router.get('/history', async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query('SELECT id, target_type, target_id, action, notes, moderator_id, created_at FROM app.moderation_actions ORDER BY created_at DESC LIMIT 200')).rows);
    res.json({ actions: rows });
  } catch (e) { next(e); }
});

module.exports = { router };
