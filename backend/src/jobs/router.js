/**
 * Scheduled jobs (SDD 5.5.6 / 6.x). Called by GitHub Actions (hourly) or
 * Vercel Cron with `Authorization: Bearer <CRON_SECRET>`; compared in
 * constant time. No user context: each job runs as SYSTEM inside the DB.
 */
const express = require('express');
const config = require('../config');
const { asSystem } = require('../db');
const { safeEqual, decJson } = require('../security/crypto');
const { securityEvent } = require('../security/audit');
const { HttpError } = require('../security/middleware');
const { ageStatus } = require('../security/passwords');
const { notify } = require('../services/notify');
const aqi = require('../services/aqi');
const { hourlyJob } = require('../modules/monitoring');
const { forecastChangeJob } = require('../modules/planner');

const router = express.Router();

router.use(async (req, res, next) => {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!config.cronSecret || config.cronSecret.length < 32 || !safeEqual(token, config.cronSecret)) {
    await securityEvent({ severity: 'MEDIUM', type: 'CRON_AUTH_FAILED', ipHash: req.ipHash, details: { path: req.path } }).catch(() => {});
    return next(new HttpError(401, 'UNAUTHENTICATED', 'Not allowed'));
  }
  return next();
});

/** Threshold alerts (FR-14.02): consenting monitored users whose current AQI crosses their threshold. */
async function aqiAlertsJob() {
  const users = await asSystem(async (c) => (await c.query(
    `SELECT m.user_id, m.last_coords_enc, COALESCE(p.aqi_threshold, 150) AS threshold FROM app.monitoring_state m
     LEFT JOIN app.notification_preferences p ON p.user_id = m.user_id
     WHERE m.active AND NOT m.paused AND m.last_coords_enc IS NOT NULL
       AND app.has_consent(m.user_id, 'LOCATION') AND app.has_consent(m.user_id, 'NOTIFICATIONS')`)).rows);
  let alerted = 0;
  const hourKey = new Date().toISOString().slice(0, 13);
  for (const u of users) {
    try {
      const pt = decJson(u.last_coords_enc, 'pmon.coords');
      // eslint-disable-next-line no-await-in-loop
      const cur = await aqi.current(pt.lat, pt.lon);
      if (cur.aqi !== null && cur.aqi >= u.threshold) {
        // eslint-disable-next-line no-await-in-loop
        await notify({ userId: u.user_id, type: 'AQI_ALERT', title: `Air quality is ${cur.category.name}`, body: `The modelled AQI near you is ${cur.aqi} (your alert level is ${u.threshold}). Consider limiting time outdoors.`, dedupeKey: `aqi:${hourKey}`, email: true });
        alerted += 1;
      }
    } catch (err) { console.error('[aqi-alerts]', err.message); }
  }
  return { checked: users.length, alerted };
}

/** Data retention and expiry (SRS 5.3.3 storage limitation). */
async function retentionJob() {
  return asSystem(async (c) => {
    const q = async (sql) => (await c.query(sql)).rowCount;
    return {
      reportsExpired: await q("UPDATE app.consultation_reports SET status = 'EXPIRED' WHERE status = 'SHARED' AND expires_at < now()"),
      linksExpired: await q("UPDATE app.doctor_patient_links SET status = 'EXPIRED' WHERE status = 'ACTIVE' AND expires_at < now()"),
      doctorsExpired: await q("UPDATE app.doctor_profiles SET verification_status = 'SUSPENDED_OR_EXPIRED' WHERE verification_status = 'VERIFIED' AND verification_expires_at < now()"),
      pendingLinksDropped: await q("UPDATE app.doctor_patient_links SET status = 'EXPIRED' WHERE status = 'PENDING' AND requested_at < now() - interval '14 days'"),
      sessionsPurged: await q("DELETE FROM app.sessions WHERE expires_at < now() - interval '30 days' OR revoked_at < now() - interval '30 days'"),
      codesPurged: await q("DELETE FROM app.one_time_codes WHERE expires_at < now() - interval '1 day'"),
      challengesPurged: await q("DELETE FROM app.mfa_challenges WHERE expires_at < now() - interval '1 day'"),
      linkCodesPurged: await q("DELETE FROM app.link_codes WHERE expires_at < now() - interval '7 days'"),
      rateBucketsPurged: await q("DELETE FROM app.rate_limits WHERE window_start < now() - interval '1 day'"),
      loginAttemptsPurged: await q("DELETE FROM app.login_attempts WHERE created_at < now() - interval '90 days'"),
      envCachePurged: await q("DELETE FROM app.env_observations WHERE observed_at < now() - interval '120 days'"),
      notificationsPurged: await q("DELETE FROM app.notifications WHERE created_at < now() - interval '180 days'"),
    };
  });
}

/** Password aging (SDD 5.5.7): warn before expiry; expired passwords are forced to change at next sign-in. */
async function passwordExpiryJob() {
  const users = await asSystem(async (c) => (await c.query("SELECT id, password_changed_at FROM app.users WHERE status = 'ACTIVE'")).rows);
  let warned = 0; let expired = 0;
  const day = new Date().toISOString().slice(0, 10);
  for (const u of users) {
    const s = ageStatus(u.password_changed_at);
    if (s.expired) {
      // eslint-disable-next-line no-await-in-loop
      await asSystem((c) => c.query('UPDATE app.users SET must_change_password = true WHERE id = $1 AND NOT must_change_password', [u.id]));
      expired += 1;
    } else if (s.warn) {
      // eslint-disable-next-line no-await-in-loop
      await notify({ userId: u.id, type: 'SECURITY', title: 'Your password will expire soon', body: `Your password expires in ${s.daysLeft} day(s). Change it in Settings > Security.`, dedupeKey: `pwexp:${day}`, email: s.daysLeft <= 3 });
      warned += 1;
    }
  }
  return { checked: users.length, warned, expired };
}

const JOBS = {
  'hourly-monitoring': hourlyJob,
  'aqi-alerts': aqiAlertsJob,
  'plan-changes': forecastChangeJob,
  retention: retentionJob,
  'password-expiry': passwordExpiryJob,
};

async function runAll() {
  const out = {};
  for (const [name, fn] of Object.entries(JOBS)) {
    try { out[name] = await fn(); } catch (err) { out[name] = { error: err.message }; } // eslint-disable-line no-await-in-loop
  }
  return out;
}

router.all('/run/:name', async (req, res, next) => {
  try {
    if (req.params.name === 'all') return res.json(await runAll());
    const fn = JOBS[req.params.name];
    if (!fn) throw new HttpError(404, 'NOT_FOUND', 'Unknown job');
    return res.json({ [req.params.name]: await fn() });
  } catch (e) { return next(e); }
});

module.exports = { router, JOBS, runAll, aqiAlertsJob, retentionJob, passwordExpiryJob };
