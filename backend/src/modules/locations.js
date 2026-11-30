/**
 * Location search and saved/frequent locations (FR-03.01 - FR-03.03, FR-02.04).
 * Saved coordinates and labels are encrypted (a home address is sensitive).
 */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { encJson, decJson, encrypt, decrypt } = require('../security/crypto');
const { can, validate, HttpError } = require('../security/middleware');
const aqi = require('../services/aqi');

const router = express.Router();
const lat = z.coerce.number().min(-90).max(90);
const lon = z.coerce.number().min(-180).max(180);

router.get('/search', can('aqi:read'), validate({ query: z.object({ q: z.string().trim().min(2).max(80) }) }), async (req, res, next) => {
  try { res.json({ results: await aqi.geocode(req.validQuery.q) }); } catch (e) { next(e); }
});

router.get('/reverse', can('aqi:read'), validate({ query: z.object({ lat, lon }) }), async (req, res, next) => {
  try { res.json({ name: await aqi.reverse(req.validQuery.lat, req.validQuery.lon) }); } catch (e) { next(e); }
});

router.get('/saved', can('locations:own'), async (req, res, next) => {
  try {
    const rows = await asUser(req, async (c) => (await c.query('SELECT * FROM app.saved_locations WHERE user_id = $1 ORDER BY created_at', [req.user.id])).rows);
    res.json({ locations: rows.map((r) => ({ id: r.id, label: decrypt(r.label_enc, 'loc.label'), ...decJson(r.coords_enc, 'loc.coords'), isFrequent: r.is_frequent })) });
  } catch (e) { next(e); }
});

router.post('/saved', can('locations:own'), validate({ body: z.object({ label: z.string().trim().min(1).max(60), lat, lon, isFrequent: z.boolean().default(true) }) }), async (req, res, next) => {
  try {
    const id = await asUser(req, async (c) => {
      const { rows: cnt } = await c.query('SELECT count(*)::int AS n FROM app.saved_locations WHERE user_id = $1', [req.user.id]);
      if (cnt[0].n >= 20) throw new HttpError(400, 'LIMIT', 'You can save up to 20 places');
      const { rows } = await c.query('INSERT INTO app.saved_locations (user_id, label_enc, coords_enc, is_frequent) VALUES ($1,$2,$3,$4) RETURNING id',
        [req.user.id, encrypt(req.body.label, 'loc.label'), encJson({ lat: req.body.lat, lon: req.body.lon }, 'loc.coords'), req.body.isFrequent]);
      return rows[0].id;
    });
    res.status(201).json({ id });
  } catch (e) { next(e); }
});

router.delete('/saved/:id', can('locations:own'), validate({ params: z.object({ id: z.string().uuid() }) }), async (req, res, next) => {
  try {
    await asUser(req, (c) => c.query('DELETE FROM app.saved_locations WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id]));
    res.json({ message: 'Removed' });
  } catch (e) { next(e); }
});

module.exports = { router };
