/** Notification centre and preferences (SRS 4.14, FR-14.01 - FR-14.08). */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { can, validate } = require('../security/middleware');

const router = express.Router();
router.use(can('notifications:self'));
const TYPES = ['AQI_ALERT', 'LINK', 'REPORT', 'SECURITY', 'PLAN', 'COMMUNITY'];

router.get('/', validate({ query: z.object({ unread: z.enum(['true', 'false']).default('false') }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => ({
      items: (await c.query(`SELECT id, type, title, body, created_at, read_at FROM app.notifications WHERE user_id = $1 AND channel = 'inapp'
                              AND ($2 = false OR read_at IS NULL) ORDER BY created_at DESC LIMIT 100`, [req.user.id, req.validQuery.unread === 'true'])).rows,
      unread: (await c.query("SELECT count(*)::int AS n FROM app.notifications WHERE user_id = $1 AND channel = 'inapp' AND read_at IS NULL", [req.user.id])).rows[0].n,
    }));
    res.json(out);
  } catch (e) { next(e); }
});

router.post('/read', validate({ body: z.object({ ids: z.array(z.string().uuid()).max(100).optional() }) }), async (req, res, next) => {
  try {
    await asUser(req, (c) => (req.body.ids
      ? c.query("UPDATE app.notifications SET read_at = now(), status = 'READ' WHERE user_id = $1 AND id = ANY($2) AND read_at IS NULL", [req.user.id, req.body.ids])
      : c.query("UPDATE app.notifications SET read_at = now(), status = 'READ' WHERE user_id = $1 AND read_at IS NULL", [req.user.id])));
    res.json({ message: 'Marked as read' });
  } catch (e) { next(e); }
});

router.get('/preferences', async (req, res, next) => {
  try {
    const p = await asUser(req, async (c) => (await c.query('SELECT email_enabled, inapp_enabled, quiet_start, quiet_end, aqi_threshold, subscribed_types FROM app.notification_preferences WHERE user_id = $1', [req.user.id])).rows[0]);
    res.json({ preferences: p || { email_enabled: true, inapp_enabled: true, quiet_start: null, quiet_end: null, aqi_threshold: 150, subscribed_types: ['AQI_ALERT', 'LINK', 'REPORT', 'SECURITY', 'PLAN'] }, types: TYPES });
  } catch (e) { next(e); }
});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable();
router.put('/preferences', validate({ body: z.object({
  emailEnabled: z.boolean(), inappEnabled: z.boolean(), quietStart: hhmm.optional(), quietEnd: hhmm.optional(),
  aqiThreshold: z.number().int().min(50).max(300), subscribedTypes: z.array(z.enum(TYPES)).max(TYPES.length),
}) }), async (req, res, next) => {
  try {
    const b = req.body;
    const types = [...new Set([...b.subscribedTypes, 'SECURITY'])]; // security notices cannot be switched off
    await asUser(req, (c) => c.query(
      `INSERT INTO app.notification_preferences (user_id, email_enabled, inapp_enabled, quiet_start, quiet_end, aqi_threshold, subscribed_types, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now()) ON CONFLICT (user_id) DO UPDATE SET email_enabled=$2, inapp_enabled=$3, quiet_start=$4, quiet_end=$5, aqi_threshold=$6, subscribed_types=$7, updated_at=now()`,
      [req.user.id, b.emailEnabled, b.inappEnabled, b.quietStart || null, b.quietEnd || null, b.aqiThreshold, types]));
    res.json({ message: 'Saved' });
  } catch (e) { next(e); }
});

module.exports = { router, TYPES };
