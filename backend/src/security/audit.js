/**
 * Audit logging and security alerting (SRS 5.3.2 "Access Logging", 5.5.3
 * "Audit Trail"; SDD 5.5.7 "Audit").
 *
 * audit()         -> app.audit_log: append-only (DB trigger blocks UPDATE/DELETE,
 *                    role has no UPDATE/DELETE grant) and hash-chained
 *                    (row_hash = SHA-256(prev_hash | fields)), so any later
 *                    tampering is detectable with app.audit_verify().
 *                    Details never include passwords, tokens, symptom text or
 *                    exact locations.
 * securityEvent() -> app.security_events + real-time alert e-mail to the
 *                    security contacts for HIGH/CRITICAL events, and simple
 *                    correlation rules (e.g. password spraying from one IP).
 */
const { asSystem } = require('../db');
const config = require('../config');
const mailer = require('../services/mailer');

const FORBIDDEN_KEYS = /pass|token|secret|code|otp|text|lat|lon|coords|symptom|note/i;

function scrub(details = {}) {
  const out = {};
  for (const [k, v] of Object.entries(details)) {
    if (FORBIDDEN_KEYS.test(k)) continue;
    out[k] = typeof v === 'string' ? v.slice(0, 200) : v;
  }
  return out;
}

/**
 * @param {object} client pg client inside an open transaction, or null to use a new system tx
 */
async function audit(client, { req, actorId, actorRole, action, targetType, targetId, outcome = 'SUCCESS', details }) {
  const row = [
    actorId || (req && req.user && req.user.id) || null,
    actorRole || (req && req.user && req.user.role) || 'ANON',
    action,
    targetType || null,
    targetId ? String(targetId) : null,
    outcome,
    (req && req.ipHash) || null,
    (req && req.id) || null,
    JSON.stringify(scrub(details)),
  ];
  const sql = `INSERT INTO app.audit_log (actor_id, actor_role, action, target_type, target_id, outcome, ip_hash, request_id, details, prev_hash, row_hash)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'','')`;
  try {
    if (client) await client.query(sql, row);
    else await asSystem((c) => c.query(sql, row));
  } catch (err) {
    // Audit failures are themselves security relevant; never swallow silently.
    console.error('[audit] write failed', action, err.code || err.message);
    if (client) throw err;
  }
}

const SEVERITY_ALERT = new Set(['HIGH', 'CRITICAL']);

async function securityEvent({ severity, type, userId = null, ipHash = null, details = {} }) {
  try {
    await asSystem(async (c) => {
      await c.query(
        `INSERT INTO app.security_events (severity, event_type, user_id, ip_hash, details, alerted)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [severity, type, userId, ipHash, JSON.stringify(scrub(details)), SEVERITY_ALERT.has(severity)],
      );
    });
    if (SEVERITY_ALERT.has(severity) && config.securityAlertEmails.length) {
      await mailer.send({
        to: config.securityAlertEmails.join(','),
        subject: `[AirEyes security] ${severity}: ${type}`,
        title: `Security alert: ${type}`,
        paragraphs: [
          `Severity: ${severity}`,
          `Time (UTC): ${new Date().toISOString()}`,
          `Details: ${JSON.stringify(scrub(details))}`,
          'Review it in the Administrator console > Security events.',
        ],
      });
    }
  } catch (err) {
    console.error('[security-event] failed', type, err.code || err.message);
  }
}

/** Correlation rule: many failed logins for different accounts from one IP = spraying. */
async function detectSpraying(ipHash) {
  if (!ipHash) return;
  try {
    const { rows } = await asSystem((c) => c.query(
      `SELECT count(DISTINCT email_hash)::int AS accounts, count(*)::int AS failures
       FROM app.login_attempts WHERE ip_hash = $1 AND success = false AND created_at > now() - interval '15 minutes'`,
      [ipHash],
    ));
    const r = rows[0];
    if (!r || r.accounts < 5) return;
    // alarm filtering: one alert per source per 15 minutes, not one per failed login
    const { rowCount } = await asSystem((c) => c.query(
      `SELECT 1 FROM app.security_events WHERE event_type = 'PASSWORD_SPRAYING_SUSPECTED' AND ip_hash = $1
       AND created_at > now() - interval '15 minutes' LIMIT 1`, [ipHash],
    ));
    if (!rowCount) {
      await securityEvent({ severity: 'HIGH', type: 'PASSWORD_SPRAYING_SUSPECTED', ipHash, details: r });
    }
  } catch (_) { /* best effort */ }
}

module.exports = { audit, securityEvent, detectSpraying, scrub };
