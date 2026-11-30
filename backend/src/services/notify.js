/**
 * B8 Notification service (SDD 5.5.6): de-duplication key, quiet hours,
 * per-type subscriptions, in-app + e-mail channels. Notification text never
 * contains health details (only "you have a new message" style content).
 */
const { asSystem } = require('../db');
const { decrypt } = require('../security/crypto');
const mailer = require('./mailer');

function inQuietHours(pref, now = new Date(), tz = 'Asia/Karachi') {
  if (!pref.quiet_start || !pref.quiet_end) return false;
  const hm = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(now);
  const cur = hm.replace(':', '');
  const s = String(pref.quiet_start).slice(0, 5).replace(':', '');
  const e = String(pref.quiet_end).slice(0, 5).replace(':', '');
  return s <= e ? cur >= s && cur < e : cur >= s || cur < e;
}

/**
 * @param {{userId:string,type:string,title:string,body:string,dedupeKey:string,critical?:boolean,email?:boolean}} n
 */
async function notify(n) {
  return asSystem(async (c) => {
    const { rows } = await c.query(
      `SELECT p.*, u.email_enc, pp.timezone FROM app.notification_preferences p JOIN app.users u ON u.id = p.user_id
       LEFT JOIN app.patient_profiles pp ON pp.user_id = p.user_id WHERE p.user_id = $1`, [n.userId]);
    const pref = rows[0] || { inapp_enabled: true, email_enabled: false, subscribed_types: [n.type] };
    if (n.type !== 'SECURITY' && pref.subscribed_types && !pref.subscribed_types.includes(n.type)) return { skipped: 'unsubscribed' };
    const quiet = !n.critical && inQuietHours(pref, new Date(), pref.timezone || 'Asia/Karachi');
    const results = {};
    if (pref.inapp_enabled !== false || n.type === 'SECURITY') {
      const r = await c.query(
        `INSERT INTO app.notifications (user_id, type, title, body, channel, dedupe_key, status, sent_at)
         VALUES ($1,$2,$3,$4,'inapp',$5,'SENT',now()) ON CONFLICT (user_id, channel, dedupe_key) DO NOTHING RETURNING id`,
        [n.userId, n.type, n.title, n.body, n.dedupeKey]);
      results.inapp = r.rowCount ? 'sent' : 'duplicate';
    }
    if (n.email && pref.email_enabled && pref.email_enc) {
      const r = await c.query(
        `INSERT INTO app.notifications (user_id, type, title, body, channel, dedupe_key, status)
         VALUES ($1,$2,$3,$4,'email',$5,$6) ON CONFLICT (user_id, channel, dedupe_key) DO NOTHING RETURNING id`,
        [n.userId, n.type, n.title, n.body, n.dedupeKey, quiet ? 'SUPPRESSED' : 'QUEUED']);
      if (r.rowCount && !quiet) {
        const sent = await mailer.send({ to: decrypt(pref.email_enc, 'users.email'), subject: `AirEyes: ${n.title}`, title: n.title, paragraphs: [n.body] });
        await c.query('UPDATE app.notifications SET status = $2, sent_at = now() WHERE id = $1', [r.rows[0].id, sent.sent || sent.mocked ? 'SENT' : 'FAILED']);
        results.email = 'sent';
      } else results.email = quiet ? 'suppressed_quiet_hours' : 'duplicate';
    }
    return results;
  });
}

module.exports = { notify, inQuietHours };
