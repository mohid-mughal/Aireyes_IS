const request = require('supertest');
const { Client } = require('pg');
const app = require('../src/app');
const { outbox } = require('../src/services/mailer');
const totp = require('../src/security/totp');

let n = 0;
const uniq = (p = 'user') => `${p}.${Date.now().toString(36)}.${(n += 1)}@example.test`;
const PASSWORD = 'Correct-Horse-Battery-42';

function lastCode(email) {
  for (let i = outbox.length - 1; i >= 0; i -= 1) {
    if (outbox[i].to === email) { const m = /\b(\d{6})\b/.exec(outbox[i].text); if (m) return m[1]; }
  }
  throw new Error(`no code mailed to ${email}`);
}

async function owner(sql, params) {
  const c = new Client({ connectionString: process.env.ADMIN_TEST_DATABASE_URL });
  await c.connect();
  await c.query("SELECT set_config('app.role', 'SYSTEM', false)");
  try { return await c.query(sql, params); } finally { await c.end(); }
}

/** register + verify e-mail; returns { email, agent } */
async function registerUser({ accountType = 'PATIENT', email = uniq(accountType.toLowerCase()), password = PASSWORD, fullName = 'Test Person' } = {}) {
  const agent = request.agent(app);
  const r = await agent.post('/v1/auth/register').send({ email, password, fullName, accountType, acceptTerms: true });
  if (r.status !== 202) throw new Error(`register ${r.status} ${JSON.stringify(r.body)}`);
  const v = await agent.post('/v1/auth/verify-email').send({ email, code: lastCode(email) });
  if (v.status !== 200) throw new Error(`verify ${v.status} ${JSON.stringify(v.body)}`);
  return { email, password, agent };
}

async function login(u) {
  const r = await u.agent.post('/v1/auth/login').send({ email: u.email, password: u.password });
  if (r.status !== 200) throw new Error(`login ${r.status} ${JSON.stringify(r.body)}`);
  u.token = r.body.accessToken;
  const sc = String(r.headers['set-cookie'] || '');
  u.cookies = { rt: (/aireyes_rt=([^;]+)/.exec(sc) || [])[1], csrf: (/aireyes_csrf=([^;]+)/.exec(sc) || [])[1] }; u.id = r.body.user.id; u.loginBody = r.body;
  return u;
}

const api = (u) => ({
  get: (p) => u.agent.get(p).set('Authorization', `Bearer ${u.token}`),
  post: (p, b) => u.agent.post(p).set('Authorization', `Bearer ${u.token}`).send(b || {}),
  put: (p, b) => u.agent.put(p).set('Authorization', `Bearer ${u.token}`).send(b || {}),
  patch: (p, b) => u.agent.patch(p).set('Authorization', `Bearer ${u.token}`).send(b || {}),
  del: (p, b) => u.agent.delete(p).set('Authorization', `Bearer ${u.token}`).send(b || {}),
});

/** turn on TOTP for a signed-in user; returns secret + recovery codes */
async function enableMfa(u) {
  const s = await api(u).post('/v1/security/mfa/setup');
  const e = await api(u).post('/v1/security/mfa/enable', { code: totp.totp(s.body.secret) });
  if (e.status !== 200) throw new Error(`mfa enable ${e.status} ${JSON.stringify(e.body)}`);
  u.mfaSecret = s.body.secret; u.recovery = e.body.recoveryCodes;
  return u;
}

async function patient() { return login(await registerUser()); }

async function privileged(role) {
  const u = await registerUser({ accountType: 'PATIENT', email: uniq(role.toLowerCase()) });
  await login(u);
  await owner('UPDATE app.users SET role = $2 WHERE id = $1', [u.id, role]);
  await login(u); // new role, MFA not yet enabled
  await enableMfa(u);
  return u;
}

async function verifiedDoctor() {
  const d = await login(await registerUser({ accountType: 'DOCTOR' }));
  await enableMfa(d);
  const a = await api(d).put('/v1/doctor/application', { fullName: 'Dr Test Doctor', qualification: 'MBBS FCPS', specialty: 'Pulmonology', licenseNo: `PMDC-${Date.now() % 1e7}`, regAuthority: 'PMDC', affiliation: 'Test Hospital', clinicAddress: '1 Test Road, Islamabad', clinicContact: '+92 51 1234567' });
  if (a.status !== 200) throw new Error(`apply ${a.status} ${JSON.stringify(a.body)}`);
  await owner("UPDATE app.doctor_profiles SET verification_status = 'VERIFIED', verified_at = now(), verification_expires_at = now() + interval '1 year' WHERE user_id = $1", [d.id]);
  return d;
}

/** full SRS linking flow: code -> redeem -> approve with scope */
async function link(p, d, scope, precision = 'approximate') {
  const code = (await api(p).post('/v1/links/codes')).body.code;
  const r = await api(d).post('/v1/links/redeem', { code });
  if (r.status !== 201) throw new Error(`redeem ${r.status} ${JSON.stringify(r.body)}`);
  const ap = await api(p).post(`/v1/links/${r.body.linkId}/approve`, { scope, locationPrecision: precision });
  if (ap.status !== 200) throw new Error(`approve ${ap.status} ${JSON.stringify(ap.body)}`);
  return r.body.linkId;
}

/** run SQL as the API's own least-privilege role with a given RLS identity */
async function asRole(userId, role, sql, params = []) {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.user_id', $1, true), set_config('app.role', $2, true)", [userId || '', role]);
    const r = await c.query(sql, params);
    await c.query('COMMIT');
    return r;
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { await c.end(); }
}

module.exports = { app, request, outbox, uniq, PASSWORD, lastCode, owner, registerUser, login, api, enableMfa, patient, privileged, verifiedDoctor, link, asRole, totp };
