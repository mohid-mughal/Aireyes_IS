/**
 * Consent registry (SRS 2.5 "Consent-First Architecture", 5.3.4; FR-05.01).
 * Each change is a new immutable CONSENT_RECORD row (full history with
 * timestamps); the latest row per purpose is the current state. Revoking
 * takes effect immediately (RLS reads it on the next query).
 */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { audit } = require('../security/audit');
const { can, validate } = require('../security/middleware');
const { PURPOSE_TEXT } = require('../services/consentGate');

const router = express.Router();
router.use(can('consent:own'));
const TYPES = Object.keys(PURPOSE_TEXT);

async function current(c, userId) {
  const { rows } = await c.query('SELECT consent_type, granted, precision_level, changed_at FROM app.current_consents WHERE user_id = $1', [userId]);
  const map = Object.fromEntries(rows.map((r) => [r.consent_type, r]));
  return TYPES.map((t) => ({
    type: t, purpose: PURPOSE_TEXT[t], granted: map[t] ? map[t].granted : false,
    precision: map[t] ? map[t].precision_level : null, changedAt: map[t] ? map[t].changed_at : null,
  }));
}

router.get('/', async (req, res, next) => {
  try { res.json({ consents: await asUser(req, (c) => current(c, req.user.id)) }); } catch (e) { next(e); }
});

router.get('/history', async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query(
      'SELECT consent_type, granted, precision_level, changed_at, policy_version FROM app.consent_records WHERE user_id = $1 ORDER BY changed_at DESC LIMIT 200', [req.user.id])).rows);
    res.json({ history: rows });
  } catch (e) { next(e); }
});

router.put('/', validate({ body: z.object({ type: z.enum(TYPES), granted: z.boolean(), precision: z.enum(['exact', 'approximate', 'none']).optional() }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      await c.query('INSERT INTO app.consent_records (user_id, consent_type, granted, precision_level) VALUES ($1,$2,$3,$4)',
        [req.user.id, req.body.type, req.body.granted, req.body.precision || null]);
      if (!req.body.granted && ['PERSONAL_MONITORING', 'LOCATION'].includes(req.body.type)) {
        await c.query('UPDATE app.monitoring_state SET active = false, updated_at = now() WHERE user_id = $1', [req.user.id]);
      }
      await audit(c, { req, action: req.body.granted ? 'consent.grant' : 'consent.revoke', targetType: 'consent', targetId: req.body.type });
      return current(c, req.user.id);
    });
    res.json({ consents: out });
  } catch (e) { next(e); }
});

module.exports = { router, TYPES };
