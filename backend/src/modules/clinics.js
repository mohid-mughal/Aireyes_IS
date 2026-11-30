/** Clinics and availability (SRS 4.13 FR-13.01 - FR-13.06): verified doctors manage their own; everyone signed in can read. */
const express = require('express');
const { z } = require('zod');
const { asUser } = require('../db');
const { audit } = require('../security/audit');
const { can, validate, HttpError } = require('../security/middleware');
const { requireVerifiedDoctor } = require('./doctorGate');

const router = express.Router();
const id = z.object({ id: z.string().uuid() });
const slot = z.object({ weekday: z.number().int().min(1).max(7), start: z.string().regex(/^\d{2}:\d{2}$/), end: z.string().regex(/^\d{2}:\d{2}$/) })
  .refine((s) => s.end > s.start, { message: 'End must be after start' });
const clinicBody = z.object({
  name: z.string().trim().min(2).max(120), address: z.string().trim().min(5).max(200),
  latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(),
  consultMode: z.enum(['in-person', 'remote', 'both']).default('in-person'), contact: z.string().trim().regex(/^[+0-9 ()-]{7,25}$/).optional(),
  availability: z.array(slot).max(28).default([]),
});

async function listFor(c, doctorId) {
  const clinics = (await c.query('SELECT id, doctor_id, name, address, latitude, longitude, consult_mode, contact FROM app.clinics WHERE ($1::uuid IS NULL OR doctor_id = $1) ORDER BY name LIMIT 200', [doctorId])).rows;
  for (const cl of clinics) {
    // eslint-disable-next-line no-await-in-loop
    cl.availability = (await c.query('SELECT weekday, start_time, end_time FROM app.clinic_availability WHERE clinic_id = $1 ORDER BY weekday, start_time', [cl.id])).rows;
  }
  return clinics;
}

router.get('/', can('clinic:read'), validate({ query: z.object({ doctorId: z.string().uuid().optional() }) }), async (req, res, next) => {
  try {
    const out = await asUser(req, async (c) => {
      // only clinics of verified doctors are public
      const all = await listFor(c, req.validQuery.doctorId || null);
      const verified = new Set((await c.query("SELECT user_id FROM app.doctor_profiles WHERE verification_status = 'VERIFIED'")).rows.map((r) => r.user_id));
      return all.filter((cl) => verified.has(cl.doctor_id) || cl.doctor_id === req.user.id);
    });
    res.json({ clinics: out });
  } catch (e) { next(e); }
});

async function saveAvailability(c, clinicId, slots) {
  await c.query('DELETE FROM app.clinic_availability WHERE clinic_id = $1', [clinicId]);
  for (const s of slots) {
    // eslint-disable-next-line no-await-in-loop
    await c.query('INSERT INTO app.clinic_availability (clinic_id, weekday, start_time, end_time) VALUES ($1,$2,$3,$4)', [clinicId, s.weekday, s.start, s.end]);
  }
}

router.post('/', can('clinic:manage'), requireVerifiedDoctor, validate({ body: clinicBody }), async (req, res, next) => {
  try {
    const b = req.body;
    const cid = await asUser(req, async (c) => {
      const n = (await c.query('SELECT count(*)::int AS n FROM app.clinics WHERE doctor_id = $1', [req.user.id])).rows[0].n;
      if (n >= 10) throw new HttpError(400, 'LIMIT', 'Up to 10 clinics');
      const { rows } = await c.query('INSERT INTO app.clinics (doctor_id, name, address, latitude, longitude, consult_mode, contact) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [req.user.id, b.name, b.address, b.latitude ?? null, b.longitude ?? null, b.consultMode, b.contact || null]);
      await saveAvailability(c, rows[0].id, b.availability);
      await audit(c, { req, action: 'clinic.create', targetType: 'clinic', targetId: rows[0].id });
      return rows[0].id;
    });
    res.status(201).json({ id: cid });
  } catch (e) { next(e); }
});

router.put('/:id', can('clinic:manage'), requireVerifiedDoctor, validate({ params: id, body: clinicBody }), async (req, res, next) => {
  try {
    const b = req.body;
    await asUser(req, async (c) => {
      const r = await c.query('UPDATE app.clinics SET name=$3, address=$4, latitude=$5, longitude=$6, consult_mode=$7, contact=$8 WHERE id=$1 AND doctor_id=$2',
        [req.params.id, req.user.id, b.name, b.address, b.latitude ?? null, b.longitude ?? null, b.consultMode, b.contact || null]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Clinic not found');
      await saveAvailability(c, req.params.id, b.availability);
      await audit(c, { req, action: 'clinic.update', targetType: 'clinic', targetId: req.params.id });
    });
    res.json({ message: 'Saved' });
  } catch (e) { next(e); }
});

router.delete('/:id', can('clinic:manage'), validate({ params: id }), async (req, res, next) => {
  try {
    await asUser(req, async (c) => {
      const r = await c.query('DELETE FROM app.clinics WHERE id = $1 AND doctor_id = $2', [req.params.id, req.user.id]);
      if (!r.rowCount) throw new HttpError(404, 'NOT_FOUND', 'Clinic not found');
      await audit(c, { req, action: 'clinic.delete', targetType: 'clinic', targetId: req.params.id });
    });
    res.json({ message: 'Deleted' });
  } catch (e) { next(e); }
});

module.exports = { router };
