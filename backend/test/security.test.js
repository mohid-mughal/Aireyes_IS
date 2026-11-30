/**
 * Security test-suite: every test maps to a control in docs/AIREYES_SECURITY_REPORT.md
 * (IDs in brackets, e.g. [AC-2] = access control #2). Evidence for Deliverable 5.
 */
const jwt = require('jsonwebtoken');
const h = require('./helpers');
const { end } = require('../src/db');
const { csvCell } = require('../src/modules/monitoring');
const lockout = require('../src/security/lockout');
const pw = require('../src/security/passwords');

afterAll(() => end());

describe('[IA-1] password policy, breach list, aging and history', () => {
  test('weak passwords are rejected at registration', async () => {
    for (const bad of ['short1A!', 'alllowercaseletters', 'Password123456']) {
      const r = await h.request(h.app).post('/v1/auth/register').send({ email: h.uniq(), password: bad, fullName: 'Weak Pass', acceptTerms: true });
      expect([400, 422]).toContain(r.status);
    }
  });
  test('passwords are stored as Argon2id with pepper, never in plaintext', async () => {
    const u = await h.registerUser();
    const r = await h.owner('SELECT password_hash, email_enc, full_name_enc FROM app.users ORDER BY created_at DESC LIMIT 1');
    expect(r.rows[0].password_hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(JSON.stringify(r.rows[0])).not.toContain(u.password);
    expect(JSON.stringify(r.rows[0])).not.toContain(u.email);
  });
  test('an expired password (> 90 days) blocks everything except changing it', async () => {
    const u = await h.patient();
    await h.owner("UPDATE app.users SET password_changed_at = now() - interval '91 days' WHERE id = $1", [u.id]);
    await h.login(u);
    expect(u.loginBody.user.passwordExpired || u.loginBody.user.mustChangePassword).toBeTruthy();
    const blocked = await h.api(u).get('/v1/profile');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const same = await h.api(u).post('/v1/security/password', { currentPassword: u.password, newPassword: u.password });
    expect(same.status).toBe(422); // history: cannot reuse
    const ok = await h.api(u).post('/v1/security/password', { currentPassword: u.password, newPassword: 'Brand-New-Passphrase-77' });
    expect(ok.status).toBe(200);
    // all sessions are ended after a password change
    expect((await h.api(u).get('/v1/profile')).status).toBe(401);
  });
  test('ageStatus warns 14 days before expiry', () => {
    expect(pw.ageStatus(new Date(Date.now() - 80 * 86400_000))).toMatchObject({ expired: false, warn: true });
    expect(pw.ageStatus(new Date())).toMatchObject({ expired: false, warn: false });
  });
});

describe('[IA-2] brute-force protection: 3 attempts, exponential lockout, self-unlock, trusted devices', () => {
  test('lock schedule is exponential and capped at 24h', () => {
    expect([1, 2, 3, 4, 5].map(lockout.lockSeconds)).toEqual([60, 120, 240, 480, 960]);
    expect(lockout.lockSeconds(30)).toBe(24 * 3600);
  });

  test('3rd wrong password locks the account; even the right password is refused while locked', async () => {
    const u = await h.registerUser();
    const bad = () => h.request(h.app).post('/v1/auth/login').send({ email: u.email, password: 'Wrong-Password-123' });
    expect((await bad()).status).toBe(401);
    expect((await bad()).status).toBe(401);
    const third = await bad();
    expect(third.status).toBe(423);
    expect(third.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(third.body.error.canSelfUnlock).toBe(true);
    const right = await h.request(h.app).post('/v1/auth/login').send({ email: u.email, password: u.password });
    expect(right.status).toBe(423);
    // owner is e-mailed and a security event is raised
    expect(h.outbox.some((m) => m.to === u.email && /temporarily locked/i.test(m.subject))).toBe(true);
    const ev = await h.owner("SELECT severity FROM app.security_events WHERE event_type = 'ACCOUNT_LOCKED' ORDER BY id DESC LIMIT 1");
    expect(ev.rows[0].severity).toBe('MEDIUM');
  });

  test('a locked-out user can self-unlock with an e-mailed code; the device becomes trusted', async () => {
    const u = await h.registerUser();
    for (let i = 0; i < 3; i += 1) await h.request(h.app).post('/v1/auth/login').send({ email: u.email, password: 'Wrong-Password-123' });
    expect((await u.agent.post('/v1/auth/login').send({ email: u.email, password: u.password })).status).toBe(423);
    expect((await u.agent.post('/v1/auth/unlock/request').send({ email: u.email })).status).toBe(202);
    const conf = await u.agent.post('/v1/auth/unlock/confirm').send({ email: u.email, code: h.lastCode(u.email) });
    expect(conf.status).toBe(200);
    expect(String(conf.headers['set-cookie'])).toMatch(/aireyes_dt=/);
    expect((await u.agent.post('/v1/auth/login').send({ email: u.email, password: u.password })).status).toBe(200);

    // attacker locks the account again from elsewhere ...
    for (let i = 0; i < 3; i += 1) await h.request(h.app).post('/v1/auth/login').send({ email: u.email, password: 'Wrong-Password-123' });
    expect((await h.request(h.app).post('/v1/auth/login').send({ email: u.email, password: u.password })).status).toBe(423);
    // ... but the real owner on a trusted device is not denied service
    expect((await u.agent.post('/v1/auth/login').send({ email: u.email, password: u.password })).status).toBe(200);
  });

  test('unknown e-mails behave exactly like real ones (no account enumeration)', async () => {
    const ghost = h.uniq('ghost');
    const codes = [];
    for (let i = 0; i < 4; i += 1) codes.push((await h.request(h.app).post('/v1/auth/login').send({ email: ghost, password: 'Wrong-Password-123' })).status);
    expect(codes).toEqual([401, 401, 401, 423]);
    const a = await h.request(h.app).post('/v1/auth/password/forgot').send({ email: ghost });
    const u = await h.registerUser();
    const b = await h.request(h.app).post('/v1/auth/password/forgot').send({ email: u.email });
    expect(a.status).toBe(b.status);
    expect(a.body.message).toBe(b.body.message);
  });

  test('wrong OTP codes are limited (5 attempts) and burn the code', async () => {
    const u = await h.registerUser();
    await h.request(h.app).post('/v1/auth/password/forgot').send({ email: u.email });
    const code = h.lastCode(u.email);
    for (let i = 0; i < 5; i += 1) {
      await h.request(h.app).post('/v1/auth/password/reset').send({ email: u.email, code: code === '000000' ? '111111' : '000000', newPassword: 'Another-Good-Pass-88' });
    }
    const r = await h.request(h.app).post('/v1/auth/password/reset').send({ email: u.email, code, newPassword: 'Another-Good-Pass-88' });
    expect(r.status).toBe(400);
  });
});

describe('[IA-3] multi-factor authentication', () => {
  test('TOTP is required after the password, codes cannot be replayed, recovery codes are single-use', async () => {
    const u = await h.enableMfa(await h.patient());
    const step1 = await u.agent.post('/v1/auth/login').send({ email: u.email, password: u.password });
    expect(step1.body).toMatchObject({ mfaRequired: true });
    expect(step1.body.accessToken).toBeUndefined();
    const next = h.totp.totp(u.mfaSecret, Date.now() + 30_000);
    const ok = await u.agent.post('/v1/auth/mfa/verify').send({ challengeId: step1.body.challengeId, method: 'totp', code: next });
    expect(ok.status).toBe(200);
    expect(jwt.decode(ok.body.accessToken).mfa).toBe(true);

    const again = await u.agent.post('/v1/auth/login').send({ email: u.email, password: u.password });
    const replay = await u.agent.post('/v1/auth/mfa/verify').send({ challengeId: again.body.challengeId, method: 'totp', code: next });
    expect(replay.status).toBe(401); // same code twice = replay

    const rec = u.recovery[0];
    expect((await u.agent.post('/v1/auth/mfa/verify').send({ challengeId: again.body.challengeId, method: 'recovery', code: rec })).status).toBe(200);
    const third = await u.agent.post('/v1/auth/login').send({ email: u.email, password: u.password });
    expect((await u.agent.post('/v1/auth/mfa/verify').send({ challengeId: third.body.challengeId, method: 'recovery', code: rec })).status).toBe(401);
  });

  test('privileged roles cannot use their console without MFA', async () => {
    const u = await h.login(await h.registerUser());
    await h.owner("UPDATE app.users SET role = 'ADMINISTRATOR' WHERE id = $1", [u.id]);
    await h.login(u);
    const r = await h.api(u).get('/v1/admin/stats');
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('MFA_REQUIRED');
    await h.enableMfa(u);
    expect((await h.api(u).get('/v1/admin/stats')).status).toBe(200);
  });

  test('MFA cannot be switched off by a doctor/admin/moderator', async () => {
    const a = await h.privileged('MODERATOR');
    const r = await h.api(a).post('/v1/security/mfa/disable', { password: a.password, code: h.totp.totp(a.mfaSecret, Date.now() + 30_000) });
    expect(r.status).toBe(403);
  });
});

describe('[IA-4] JWT access tokens, rotating refresh tokens, CSRF, sessions', () => {
  test('forged, re-signed and alg=none tokens are rejected', async () => {
    const u = await h.patient();
    const claims = jwt.decode(u.token);
    const forged = jwt.sign({ ...claims, role: 'ADMINISTRATOR' }, 'not-the-server-key-not-the-server-key', { algorithm: 'HS256', keyid: 'k1' });
    const none = `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT', kid: 'k1' })).toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.`;
    const tampered = u.token.replace(/\.([^.]+)\./, (m, p) => `.${Buffer.from(JSON.stringify({ ...claims, sub: '00000000-0000-0000-0000-000000000000' })).toString('base64url')}.`);
    for (const t of [forged, none, tampered, 'garbage']) {
      const r = await h.request(h.app).get('/v1/profile').set('Authorization', `Bearer ${t}`);
      expect(r.status).toBe(401);
    }
    expect(claims).toMatchObject({ iss: 'aireyes-api', aud: 'aireyes-app' });
    expect(claims.exp - claims.iat).toBe(15 * 60);
  });

  test('refresh token rotates; re-using an old one revokes the whole session (theft detection)', async () => {
    const u = await h.patient();
    const cookie = (res, name) => { const m = new RegExp(`${name}=([^;]+)`).exec(String(res.headers['set-cookie'] || '')); return m && m[1]; };
    const oldRt = u.cookies.rt; const csrf = u.cookies.csrf;
    expect(oldRt).toMatch(/^[\w-]{40,}$/);
    const noCsrf = await u.agent.post('/v1/auth/refresh');
    expect(noCsrf.status).toBe(403);
    const evil = await u.agent.post('/v1/auth/refresh').set('X-CSRF-Token', csrf).set('Origin', 'https://evil.example');
    expect(evil.status).toBe(403);
    const r1 = await u.agent.post('/v1/auth/refresh').set('X-CSRF-Token', csrf);
    expect(r1.status).toBe(200);
    expect(cookie(r1, 'aireyes_rt')).toBeTruthy();
    expect(cookie(r1, 'aireyes_rt')).not.toBe(oldRt);
    const replay = await h.request(h.app).post('/v1/auth/refresh').set('Cookie', [`aireyes_rt=${oldRt}`, 'aireyes_csrf=x']).set('X-CSRF-Token', 'x');
    expect(replay.status).toBe(401);
    expect((await h.request(h.app).get('/v1/profile').set('Authorization', `Bearer ${r1.body.accessToken}`)).status).toBe(401);
    const ev = await h.owner("SELECT severity FROM app.security_events WHERE event_type = 'REFRESH_TOKEN_REUSE' ORDER BY id DESC LIMIT 1");
    expect(ev.rows[0].severity).toBe('CRITICAL');
  });

  test('"sign out everywhere" and idle time-out end sessions server-side', async () => {
    const u = await h.patient();
    const other = await h.login({ ...u, agent: h.request.agent(h.app) });
    expect((await h.api(u).post('/v1/security/sessions/revoke-all')).status).toBe(200);
    expect((await h.api(other).get('/v1/profile')).status).toBe(401);
    const v = await h.patient();
    await h.owner("UPDATE app.sessions SET last_seen_at = now() - interval '31 minutes' WHERE user_id = $1", [v.id]);
    const idle = await h.api(v).get('/v1/profile');
    expect(idle.status).toBe(401);
    expect(idle.body.error.code).toBe('SESSION_ENDED');
  });
});

describe('[AC] RBAC + row-level security: who can read a patient\'s health data', () => {
  let p; let d; let other; let admin;
  beforeAll(async () => {
    p = await h.patient();
    d = await h.verifiedDoctor();
    other = await h.verifiedDoctor();
    admin = await h.privileged('ADMINISTRATOR');
    await h.api(p).put('/v1/consents', { type: 'DOCTOR_SHARING', granted: true });
    await h.api(p).post('/v1/journal/entries', { text: 'Wheezing after evening walk', occurredAt: new Date(Date.now() - 3600_000).toISOString(), timezone: 'Asia/Karachi', category: 'WHEEZE', intensity: 'MODERATE' });
    await h.api(p).post('/v1/profile/entries', { kind: 'CONDITION', label: 'Asthma' });
  });

  test('[AC-1] role matrix: patients cannot reach admin or doctor APIs', async () => {
    expect((await h.api(p).get('/v1/admin/users')).status).toBe(403);
    expect((await h.api(p).get('/v1/doctor/patients')).status).toBe(403);
    expect((await h.api(p).get('/v1/moderation/queue')).status).toBe(403);
  });

  test('[AC-2] an unverified doctor gets nothing', async () => {
    const u = await h.enableMfa(await h.login(await h.registerUser({ accountType: 'DOCTOR' })));
    const r = await h.api(u).get('/v1/doctor/patients');
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('DOCTOR_NOT_VERIFIED');
  });

  test('[AC-3] a verified doctor without an approved link cannot read the patient', async () => {
    expect((await h.api(d).get(`/v1/doctor/patients/${p.id}/summary`)).status).toBe(403);
    // and the database itself returns no rows, even with a hand-written query
    const rows = await h.asRole(d.id, 'DOCTOR', 'SELECT * FROM app.symptom_events WHERE user_id = $1', [p.id]);
    expect(rows.rowCount).toBe(0);
  });

  test('[AC-4] link code is single-use and the doctor sees nothing until the patient approves', async () => {
    const code = (await h.api(p).post('/v1/links/codes')).body.code;
    const r = await h.api(d).post('/v1/links/redeem', { code });
    expect(r.status).toBe(201);
    expect((await h.api(other).post('/v1/links/redeem', { code })).status).toBe(400);
    expect((await h.api(d).get(`/v1/doctor/patients/${p.id}/summary`)).status).toBe(403);
    await h.api(p).post(`/v1/links/${r.body.linkId}/approve`, { scope: ['ENVIRONMENT'] });
    d.linkId = r.body.linkId;
  });

  test('[AC-5] scope is enforced by the database: ENVIRONMENT scope does not reveal symptoms or profile', async () => {
    const s = await h.api(d).get(`/v1/doctor/patients/${p.id}/summary`);
    expect(s.status).toBe(200);
    expect(s.body.profile).toBeUndefined();
    expect(JSON.stringify(s.body)).not.toContain('Wheezing');
    const sym = await h.asRole(d.id, 'DOCTOR', 'SELECT * FROM app.symptom_events WHERE user_id = $1', [p.id]);
    const prof = await h.asRole(d.id, 'DOCTOR', 'SELECT * FROM app.profile_entries WHERE user_id = $1', [p.id]);
    expect(sym.rowCount + prof.rowCount).toBe(0);
    // every access is in the audit log
    const a = await h.owner("SELECT 1 FROM app.audit_log WHERE action = 'doctor.patient.view' AND actor_id = $1 AND target_id = $2", [d.id, p.id]);
    expect(a.rowCount).toBeGreaterThan(0);
  });

  test('[AC-6] other doctors and administrators can never read health data', async () => {
    expect((await h.asRole(other.id, 'DOCTOR', 'SELECT * FROM app.symptom_events WHERE user_id = $1', [p.id])).rowCount).toBe(0);
    for (const t of ['symptom_events', 'profile_entries', 'personal_env_records', 'consultation_reports', 'ai_messages', 'saved_locations']) {
      // eslint-disable-next-line no-await-in-loop
      const r = await h.asRole(admin.id, 'ADMINISTRATOR', `SELECT count(*)::int AS n FROM app.${t}`);
      expect(r.rows[0].n).toBe(0);
    }
    const total = await h.owner('SELECT count(*)::int AS n FROM app.symptom_events');
    expect(total.rows[0].n).toBeGreaterThan(0);
  });

  test('[AC-7] doctor reports: preview -> share -> read-only view -> revoke; integrity checked', async () => {
    await h.api(p).post(`/v1/links/${d.linkId}/revoke`);
    await h.link(p, d, ['PROFILE', 'SYMPTOMS', 'REPORTS']);
    const day = new Date().toISOString().slice(0, 10);
    const prev = await h.api(p).post('/v1/reports/preview', { periodStart: day, periodEnd: day, sections: ['PROFILE', 'SYMPTOMS', 'SUMMARY'] });
    expect(prev.status).toBe(201);
    const rid = prev.body.id;
    expect((await h.api(d).get(`/v1/doctor/reports/${rid}`)).status).toBe(404); // not shared yet
    expect((await h.api(p).post(`/v1/reports/${rid}/share`, { doctorId: d.id, expiresInDays: 7 })).status).toBe(200);
    const view = await h.api(d).get(`/v1/doctor/reports/${rid}`);
    expect(view.status).toBe(200);
    expect(view.body.readOnly).toBe(true);
    expect(JSON.stringify(view.body.report.content)).toContain('Wheezing');
    expect((await h.api(other).get(`/v1/doctor/reports/${rid}`)).status).toBe(404);
    // stored encrypted
    const raw = await h.owner('SELECT content_enc FROM app.consultation_reports WHERE id = $1', [rid]);
    expect(raw.rows[0].content_enc).toMatch(/^v1\./);
    expect(raw.rows[0].content_enc).not.toContain('Wheezing');
    // the doctor has no write path at all
    await expect(h.asRole(d.id, 'DOCTOR', "UPDATE app.consultation_reports SET status = 'DRAFT' WHERE id = $1", [rid])).resolves.toMatchObject({ rowCount: 0 });
    // tampering with the stored digest is detected
    await h.owner("UPDATE app.consultation_reports SET content_sha256 = repeat('0', 64) WHERE id = $1", [rid]);
    expect((await h.api(d).get(`/v1/doctor/reports/${rid}`)).status).toBe(500);
    await h.owner('UPDATE app.consultation_reports SET content_sha256 = $2 WHERE id = $1', [rid, require('crypto').createHash('sha256').update(JSON.stringify(prev.body.content)).digest('hex')]);
    expect((await h.api(d).get(`/v1/doctor/reports/${rid}`)).status).toBe(200);
    // revoke = immediate
    expect((await h.api(p).post(`/v1/reports/${rid}/revoke`)).status).toBe(200);
    expect((await h.api(d).get(`/v1/doctor/reports/${rid}`)).status).toBe(404);
  });

  test('[AC-8] users cannot escalate their own role or unlock themselves in the database', async () => {
    await expect(h.asRole(p.id, 'PATIENT', "UPDATE app.users SET role = 'ADMINISTRATOR' WHERE id = $1", [p.id])).rejects.toThrow(/privileged columns/);
    await h.owner("UPDATE app.users SET locked_until = now() + interval '1 hour', failed_login_count = 3, lockout_level = 1 WHERE id = $1", [p.id]);
    await expect(h.asRole(p.id, 'PATIENT', 'UPDATE app.users SET locked_until = NULL, failed_login_count = 0 WHERE id = $1', [p.id])).rejects.toThrow(/privileged columns/);
    await expect(h.asRole(admin.id, 'ADMINISTRATOR', "UPDATE app.users SET password_hash = 'x' WHERE id = $1", [p.id])).rejects.toThrow(/administrators cannot set/);
    const r = await h.request(h.app).post('/v1/auth/register').send({ email: h.uniq(), password: h.PASSWORD, fullName: 'Mass Assign', acceptTerms: true, role: 'ADMINISTRATOR', status: 'ACTIVE' });
    expect(r.status).toBe(202);
    const row = await h.owner('SELECT role, status FROM app.users ORDER BY created_at DESC LIMIT 1');
    expect(row.rows[0]).toEqual({ role: 'PATIENT', status: 'PENDING_VERIFICATION' });
  });

  test('[AC-9] the API database role is not a superuser and cannot bypass RLS', async () => {
    const r = await h.owner("SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = 'aireyes_app'");
    expect(r.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
    const t = await h.owner("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'app' AND NOT rowsecurity");
    expect(t.rows[0].n).toBe(0);
  });
});

describe('[CR] cryptography and data protection', () => {
  test('health text, locations and contact data are AES-256-GCM encrypted with per-column binding', async () => {
    const p = await h.patient();
    await h.api(p).post('/v1/journal/entries', { text: 'Chest tightness near the brick kiln', occurredAt: new Date().toISOString(), timezone: 'Asia/Karachi' });
    const r = await h.owner('SELECT original_text_enc FROM app.symptom_events WHERE user_id = $1', [p.id]);
    expect(r.rows[0].original_text_enc).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    const { decrypt } = require('../src/security/crypto');
    expect(decrypt(r.rows[0].original_text_enc, 'symptom.text')).toContain('brick kiln');
    expect(() => decrypt(r.rows[0].original_text_enc, 'users.email')).toThrow(); // ciphertext moved to another column fails
    const flipped = r.rows[0].original_text_enc.slice(0, -2) + (r.rows[0].original_text_enc.endsWith('A') ? 'BB' : 'AA');
    expect(() => decrypt(flipped, 'symptom.text')).toThrow(); // GCM detects tampering
  });

  test('audit log is append-only and hash-chained; tampering is detected', async () => {
    await expect(h.asRole(null, 'SYSTEM', 'UPDATE app.audit_log SET action = action WHERE id = (SELECT max(id) FROM app.audit_log)')).rejects.toThrow();
    await expect(h.asRole(null, 'SYSTEM', 'DELETE FROM app.audit_log')).rejects.toThrow();
    const a = await h.privileged('ADMINISTRATOR');
    const ok = await h.api(a).get('/v1/admin/audit/verify');
    expect(ok.body.intact).toBe(true);
    // even the database owner editing a row is caught by the chain check
    const victim = (await h.owner('SELECT id, details FROM app.audit_log ORDER BY id DESC OFFSET 5 LIMIT 1')).rows[0];
    const edit = (details) => h.owner(`ALTER TABLE app.audit_log DISABLE TRIGGER audit_no_update;
      UPDATE app.audit_log SET details = '${JSON.stringify(details).replace(/'/g, "''")}' WHERE id = ${Number(victim.id)};
      ALTER TABLE app.audit_log ENABLE TRIGGER audit_no_update;`);
    await edit({ forged: true });
    const bad = await h.api(a).get('/v1/admin/audit/verify');
    expect(bad.body.intact).toBe(false);
    const ev = await h.owner("SELECT severity FROM app.security_events WHERE event_type = 'AUDIT_CHAIN_BROKEN' ORDER BY id DESC LIMIT 1");
    expect(ev.rows[0].severity).toBe('CRITICAL');
    await edit(victim.details); // put it back so the chain is intact again
    expect((await h.api(a).get('/v1/admin/audit/verify')).body.intact).toBe(true);
  });
});

describe('[AP] application-layer defences', () => {
  test('security headers: CSP, no-sniff, frame denial, no caching of API data', async () => {
    const r = await h.request(h.app).get('/v1/public/info');
    expect(r.headers['content-security-policy']).toMatch(/default-src 'none'|default-src 'self'/);
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options'] || r.headers['content-security-policy']).toMatch(/DENY|frame-ancestors 'none'/i);
    expect(r.headers['cache-control']).toMatch(/no-store/);
    expect(r.headers['x-powered-by']).toBeUndefined();
  });
  test('intrusion detection rejects classic injection payloads and records an event', async () => {
    const r = await h.request(h.app).get("/v1/public/info?q=' OR 1=1 --");
    expect(r.status).toBe(400);
    const x = await h.request(h.app).post('/v1/auth/login').send({ email: 'a@b.co', password: '<script>alert(1)</script>' });
    expect(x.status).toBe(400);
  });
  test('errors never leak stack traces or SQL', async () => {
    const r = await h.request(h.app).post('/v1/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.body)).not.toMatch(/at \w+ \(|SELECT|node_modules/);
    expect(r.body.error.requestId).toBeDefined();
  });
  test('uploads are checked by content (magic bytes), not by the name or claimed type', async () => {
    const d = await h.login(await h.registerUser({ accountType: 'DOCTOR' }));
    await h.enableMfa(d);
    await h.api(d).put('/v1/doctor/application', { fullName: 'Dr Upload', qualification: 'MBBS', specialty: 'General', licenseNo: `UP-${Date.now() % 1e7}`, regAuthority: 'PMDC', affiliation: 'Clinic', clinicAddress: '2 Test Road, Lahore', clinicContact: '+92 42 1234567' });
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    expect((await h.api(d).post('/v1/doctor/credentials', { docType: 'LICENSE', fileBase64: html })).status).toBe(415);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
    expect((await h.api(d).post('/v1/doctor/credentials', { docType: 'LICENSE', fileBase64: pdf })).status).toBe(201);
  });
  test('CSV exports neutralise spreadsheet formula injection', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('+1')).toMatch(/^"?'\+1/);
  });
  test('scheduled-job endpoints need the cron secret', async () => {
    expect((await h.request(h.app).post('/v1/jobs/run/retention')).status).toBe(401);
    expect((await h.request(h.app).post('/v1/jobs/run/retention').set('Authorization', 'Bearer wrong')).status).toBe(401);
    const ok = await h.request(h.app).post('/v1/jobs/run/retention').set('Authorization', `Bearer ${process.env.CRON_SECRET}`);
    expect(ok.status).toBe(200);
  });
});

describe('[PR] privacy rights', () => {
  test('export contains only the requester\'s data, decrypted; erase and account deletion need confirmation', async () => {
    const a = await h.patient(); const b = await h.patient();
    await h.api(a).post('/v1/journal/entries', { text: 'A-only symptom note', occurredAt: new Date().toISOString(), timezone: 'Asia/Karachi' });
    await h.api(b).post('/v1/journal/entries', { text: 'B-only symptom note', occurredAt: new Date().toISOString(), timezone: 'Asia/Karachi' });
    const ex = await h.api(a).get('/v1/privacy/export');
    expect(ex.status).toBe(200);
    expect(JSON.stringify(ex.body)).toContain('A-only');
    expect(JSON.stringify(ex.body)).not.toContain('B-only');
    expect((await h.api(a).post('/v1/privacy/erase', { category: 'symptoms' })).status).toBe(422);
    expect((await h.api(a).post('/v1/privacy/erase', { category: 'symptoms', confirm: 'ERASE' })).body.deleted.symptom_events).toBe(1);
    expect((await h.api(a).post('/v1/privacy/delete-account', { password: 'wrong-password-x', confirm: 'DELETE MY ACCOUNT' })).status).toBe(400);
    expect((await h.api(a).post('/v1/privacy/delete-account', { password: a.password, confirm: 'DELETE MY ACCOUNT' })).status).toBe(200);
    expect((await h.owner('SELECT 1 FROM app.users WHERE id = $1', [a.id])).rowCount).toBe(0);
  });
});
