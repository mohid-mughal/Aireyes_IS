/**
 * Aireyes security regression tests (offline: no real DB, email or AI calls).
 * Run with:  npm run test:security
 *
 * Test groups map to the threats in docs/03-threat-and-vulnerability-analysis.md.
 */
process.env.JWT_SECRET = 'test-secret-that-is-definitely-longer-than-32-chars';
process.env.ALLOWED_ORIGINS = 'https://aireyes.example';
process.env.CRON_SECRET = 'cron-secret-1234567890';
process.env.ADMIN_USER_IDS = '1';
process.env.RATE_LIMIT_AUTH = '6';
process.env.EMAIL_MOCK_MODE = 'true';
process.env.SUPABASE_URL = 'http://fake.local';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'fake';

jest.mock('../db', () => require('./fakeSupabase').instance);
jest.mock('../services/openweatherService', () => ({
  fetchAQIFromOpenWeather: jest.fn(async () => ({ aqi: 3, components: {} })),
}));

const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../server');
const fake = require('../db');
const { escapeHtml } = require('../services/email');

// Each test uses its own fake client IP so the login rate limiter only
// triggers in the dedicated brute-force test.
let ipCounter = 10;
const nextIp = () => `10.0.0.${ipCounter++}`;

function loginAs(email, password, ip = nextIp()) {
  return request(app).post('/auth/login').set('X-Forwarded-For', ip).send({ email, password });
}

async function tokenFor(email, password) {
  const res = await loginAs(email, password);
  return res.body.token;
}

describe('V1 Broken object level authorization (IDOR) on per-user routes', () => {
  test('profile cannot be read without a token', async () => {
    const res = await request(app).get('/auth/profile/2');
    expect(res.status).toBe(401);
  });

  test("a logged-in user cannot read another user's profile", async () => {
    const token = await tokenFor('alice@example.com', 'Secret123');
    const res = await request(app).get('/auth/profile/2').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  test("a logged-in user cannot change another user's alert preferences", async () => {
    const token = await tokenFor('alice@example.com', 'Secret123');
    const res = await request(app)
      .patch('/auth/alert-prefs/2')
      .set('Authorization', `Bearer ${token}`)
      .send({ on_change: false, daily_time: '03:00', instant_button: false });
    expect(res.status).toBe(403);
    expect(fake._tables.users[1].alert_prefs.daily_time).toBe('09:00');
  });

  test("a logged-in user cannot overwrite another user's badges", async () => {
    const token = await tokenFor('alice@example.com', 'Secret123');
    const res = await request(app)
      .patch('/auth/badges/2')
      .set('Authorization', `Bearer ${token}`)
      .send({ badges: [] });
    expect(res.status).toBe(403);
  });

  test('a user can still read their own profile', async () => {
    const token = await tokenFor('alice@example.com', 'Secret123');
    const res = await request(app).get('/auth/profile/1').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  test('instant alert emails cannot be triggered for another user', async () => {
    const token = await tokenFor('alice@example.com', 'Secret123');
    const res = await request(app).post('/api/alerts/instant/2').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });
});

describe('V2 Identity spoofing and token tampering', () => {
  test('token signed with the wrong secret is rejected', async () => {
    const forged = jwt.sign({ sub: '2' }, 'attacker-secret-attacker-secret-1234', { issuer: 'aireyes-api', audience: 'aireyes-web' });
    const res = await request(app).get('/auth/profile/2').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  test('alg=none token is rejected', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: '2', iss: 'aireyes-api', aud: 'aireyes-web' })).toString('base64url');
    const res = await request(app).get('/auth/profile/2').set('Authorization', `Bearer ${header}.${payload}.`);
    expect(res.status).toBe(401);
  });

  test('expired token is rejected', async () => {
    const expired = jwt.sign({ sub: '1' }, process.env.JWT_SECRET, { issuer: 'aireyes-api', audience: 'aireyes-web', expiresIn: -10 });
    const res = await request(app).get('/auth/profile/1').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  test('a client-supplied user_id is ignored when voting', async () => {
    const token = await tokenFor('alice@example.com', 'Secret123');
    await request(app).post('/api/polls/1/vote').set('Authorization', `Bearer ${token}`).send({ user_id: 2, option: 'A' });
    const vote = fake._tables.poll_votes[fake._tables.poll_votes.length - 1];
    expect(vote.user_id).toBe(1);
  });

  test('voting without a token is rejected even with a user_id', async () => {
    const res = await request(app).post('/api/polls/1/vote').send({ user_id: 2, option: 'B' });
    expect(res.status).toBe(401);
  });
});

describe('V3 Missing function level authorization', () => {
  test('a non-admin cannot create polls', async () => {
    const token = await tokenFor('bob@example.com', 'Hunter222');
    const res = await request(app).post('/api/polls').set('Authorization', `Bearer ${token}`).send({ question: 'x', options: ['a', 'b'] });
    expect(res.status).toBe(403);
  });

  test('the historical bulk-fetch job requires the cron secret', async () => {
    const res = await request(app).post('/api/history/fetch');
    expect(res.status).toBe(401);
  });
});

describe('V4 Input validation', () => {
  const signup = (body) => request(app).post('/auth/signup').set('X-Forwarded-For', nextIp()).send(body);

  test('signup rejects weak passwords', async () => {
    const res = await signup({ name: 'Eve', email: 'eve@example.com', password: '123', city: 'Lahore' });
    expect(res.status).toBe(400);
  });

  test('signup rejects a malformed email', async () => {
    const res = await signup({ name: 'Eve', email: 'not-an-email', password: 'Passw0rd!', city: 'Lahore' });
    expect(res.status).toBe(400);
  });

  test('signup rejects HTML in the name (stored XSS / email injection)', async () => {
    const res = await signup({ name: '<img src=x onerror=alert(1)>', email: 'x@example.com', password: 'Passw0rd!', city: 'Lahore' });
    expect(res.status).toBe(400);
  });

  test('a valid signup returns a token but never the password hash', async () => {
    const res = await signup({ name: 'Carol', email: 'Carol@Example.com', password: 'Passw0rd1', city: 'Lahore' });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$/);
    expect(res.body.user.email).toBe('carol@example.com');
  });

  test('oversized request bodies are rejected', async () => {
    const res = await request(app).post('/api/chatbot/message').send({ message: 'a'.repeat(200 * 1024), sessionId: 's1' });
    expect(res.status).toBe(413);
  });

  test('chatbot prompt length is capped', async () => {
    const res = await request(app).post('/api/chatbot/message').send({ message: 'a'.repeat(1500), sessionId: 's1' });
    expect(res.status).toBe(400);
  });

  test('report photo_url must be an https URL', async () => {
    const token = await tokenFor('alice@example.com', 'Secret123');
    const res = await request(app).post('/api/user-reports').set('Authorization', `Bearer ${token}`)
      .send({ lat: 31.5, lon: 74.3, description: 'smoky', photo_url: 'javascript:alert(1)' });
    expect(res.status).toBe(400);
  });
});

describe('V5 HTML injection in alert emails', () => {
  test('escapeHtml neutralises markup', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(escapeHtml('"x" & \'y\'')).toBe('&quot;x&quot; &amp; &#39;y&#39;');
  });
});

describe('V6 Information disclosure', () => {
  test('login error is identical for an unknown email and a wrong password', async () => {
    const a = await loginAs('nobody@example.com', 'whatever1');
    const b = await loginAs('bob@example.com', 'wrongpass1');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error).toBe(b.body.error);
  });

  test('security headers are present and X-Powered-By is hidden', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toMatch(/max-age/);
    expect(res.headers['x-frame-options']).toBeDefined();
  });

  test('CORS does not allow arbitrary origins', async () => {
    const bad = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
    const ok = await request(app).get('/health').set('Origin', 'https://aireyes.example');
    expect(ok.headers['access-control-allow-origin']).toBe('https://aireyes.example');
  });

  test('the email tracking link no longer carries user ids', async () => {
    const res = await request(app).get('/auth/track-alert/2');
    expect(res.status).toBe(302);
    expect(res.headers.location).not.toMatch(/user_id/);
  });
});

describe('V7 Brute-force protection', () => {
  test('login is rate limited per IP and email', async () => {
    const statuses = [];
    for (let i = 0; i < 9; i++) {
      // eslint-disable-next-line no-await-in-loop
      const r = await loginAs('bob@example.com', `wrong${i}pass`, '10.9.9.9');
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 6).every((s) => s === 401)).toBe(true);
    expect(statuses).toContain(429);
  });
});
