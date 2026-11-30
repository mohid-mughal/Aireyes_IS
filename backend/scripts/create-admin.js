/**
 * Bootstrap the first administrator (there is no API path to become admin).
 * Usage: ADMIN_EMAIL=.. ADMIN_NAME=.. ADMIN_PASSWORD=.. node scripts/create-admin.js
 * The account is created ACTIVE with must_change_password so the bootstrap
 * password is replaced at first sign-in, and MFA enrolment is then mandatory.
 */
require('dotenv').config();
const { asSystem, end } = require('../src/db');
const { encrypt, blindIndex } = require('../src/security/crypto');
const pw = require('../src/security/passwords');

(async () => {
  const { ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD: password, ADMIN_ROLE: role = 'ADMINISTRATOR' } = process.env;
  if (!email || !name || !password) throw new Error('ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD are required');
  if (!['ADMINISTRATOR', 'MODERATOR'].includes(role)) throw new Error('ADMIN_ROLE must be ADMINISTRATOR or MODERATOR');
  const problems = pw.policyProblems(password, { email, name });
  if (problems.length) throw new Error(problems.join('; '));
  const hash = await pw.hashPassword(password);
  const lower = email.trim().toLowerCase();
  await asSystem(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO app.users (email_hash, email_enc, full_name_enc, password_hash, role, status, email_verified_at, must_change_password)
       VALUES ($1,$2,$3,$4,$5,'ACTIVE',now(),true)
       ON CONFLICT (email_hash) DO UPDATE SET role = EXCLUDED.role RETURNING id`,
      [blindIndex(lower, 'email'), encrypt(lower, 'users.email'), encrypt(name, 'users.full_name'), hash, role]);
    await c.query('INSERT INTO app.audit_log (actor_role, action, target_type, target_id, details, prev_hash, row_hash) VALUES ($1,$2,$3,$4,$5,$6,$6)',
      ['SYSTEM', 'bootstrap.admin', 'user', rows[0].id, JSON.stringify({ role }), '']);
    await c.query('INSERT INTO app.password_history (user_id, password_hash) VALUES ($1,$2)', [rows[0].id, hash]);
    console.log(`${role} ready: ${rows[0].id}`);
  });
  await end();
})().catch((e) => { console.error(e.message); process.exit(1); });
