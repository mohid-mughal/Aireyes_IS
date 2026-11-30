/**
 * Central configuration. Every security-relevant value is read once here,
 * validated, and frozen. Missing or weak secrets make the API fail closed
 * (it refuses to start in production rather than run insecurely).
 */
require('dotenv').config();

const env = process.env;
const isProd = env.NODE_ENV === 'production' || env.VERCEL_ENV === 'production';
const isTest = env.NODE_ENV === 'test';

function num(name, def) {
  const v = env[name];
  if (v === undefined || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

function list(name, def = []) {
  const v = env[name];
  if (!v) return def;
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

/** Parse DATA_ENC_KEYS="1:<base64 32 bytes>,2:<base64 32 bytes>" (highest = active). */
function parseKeys(raw) {
  const keys = new Map();
  for (const part of (raw || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [ver, b64] = part.split(':');
    const buf = Buffer.from(b64 || '', 'base64');
    if (!/^\d+$/.test(ver) || buf.length !== 32) {
      throw new Error('DATA_ENC_KEYS entries must look like "<version>:<base64 32-byte key>"');
    }
    keys.set(Number(ver), buf);
  }
  return keys;
}

const problems = [];
function requireSecret(name, minLen) {
  const v = env[name];
  if (!v || v.length < minLen) problems.push(`${name} missing or shorter than ${minLen}`);
  return v || '';
}

const config = {
  isProd,
  isTest,
  appName: 'AirEyes',
  appUrl: (env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  allowedOrigins: list('ALLOWED_ORIGINS', ['http://localhost:5173']).map((o) => o.replace(/\/$/, '')),
  databaseUrl: env.DATABASE_URL || '',
  dbSsl: env.DB_SSL !== 'false',

  // ---- secrets ----
  jwtKeys: null, // filled below
  jwtActiveKid: null,
  dataKeys: null,
  activeDataKeyVersion: null,
  hmacKey: null,
  cronSecret: env.CRON_SECRET || '',

  // ---- token / session policy ----
  accessTtlSec: num('ACCESS_TOKEN_TTL_SEC', 15 * 60), // 15 minutes (SDD 5.5.7)
  refreshTtlSec: num('REFRESH_TOKEN_TTL_SEC', 7 * 24 * 3600), // 7 days, rotated on every use
  sessionAbsoluteSec: num('SESSION_ABSOLUTE_SEC', 30 * 24 * 3600),
  idleTimeoutSec: num('SESSION_IDLE_TIMEOUT_SEC', 30 * 60), // inactivity time-out (SRS 5.5.4)

  // ---- password policy ----
  password: {
    minLength: num('PASSWORD_MIN_LENGTH', 12),
    maxLength: 128,
    historyCount: num('PASSWORD_HISTORY', 5),
    maxAgeDays: num('PASSWORD_MAX_AGE_DAYS', 90),
    warnDays: num('PASSWORD_WARN_DAYS', 14),
    minAgeHours: num('PASSWORD_MIN_AGE_HOURS', 0),
    checkBreached: env.PASSWORD_BREACH_CHECK !== 'false',
  },

  // ---- brute force policy ----
  lockout: {
    freeAttempts: num('LOCKOUT_FREE_ATTEMPTS', 3), // lock after the 3rd consecutive failure
    baseSeconds: num('LOCKOUT_BASE_SECONDS', 60), // 1 min, then 2, 4, 8 ... (exponential)
    maxSeconds: num('LOCKOUT_MAX_SECONDS', 24 * 3600),
    resetAfterHours: num('LOCKOUT_RESET_HOURS', 24), // lockout level decays after a quiet day
  },
  otpTtlSec: num('OTP_TTL_SEC', 10 * 60),
  otpMaxAttempts: 5,

  // ---- rate limits (per window) ----
  rate: {
    globalPerMin: num('RATE_GLOBAL_PER_MIN', 120),
    authPerIpPer15m: num('RATE_AUTH_IP_15M', 20),
    otpSendPerHour: num('RATE_OTP_SEND_HOUR', 5),
    aiPerHour: num('RATE_AI_HOUR', 40),
    reportPerHour: num('RATE_REPORT_HOUR', 20),
    writePerMin: num('RATE_WRITE_MIN', 60),
  },

  // ---- external providers ----
  openWeatherKey: env.OPENWEATHER_API_KEY || env.OPENWEATHER_KEY || '',
  groqKey: env.GROQ_API_KEY || '',
  geminiKey: env.GEMINI_API_KEY || '',
  osrmUrl: (env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/$/, ''),
  mail: {
    host: env.EMAIL_HOST || 'smtp.gmail.com',
    port: num('EMAIL_PORT', 465),
    user: env.EMAIL_USER || '',
    pass: env.EMAIL_PASS || '',
    from: env.EMAIL_FROM || env.EMAIL_USER || 'no-reply@aireyes.local',
    mock: env.EMAIL_MOCK_MODE === 'true' || isTest,
  },
  securityAlertEmails: list('SECURITY_ALERT_EMAILS'),
  freshness: { observedSec: 3 * 3600, forecastSec: 3600 },
};

// JWT signing keys: JWT_KEYS="k2026a:<secret>,k2026b:<secret>" ; JWT_ACTIVE_KID picks the signer.
(function loadJwtKeys() {
  const keys = new Map();
  const raw = env.JWT_KEYS || (env.JWT_SECRET ? `k1:${env.JWT_SECRET}` : '');
  for (const part of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const idx = part.indexOf(':');
    const kid = part.slice(0, idx);
    const secret = part.slice(idx + 1);
    if (!kid || secret.length < 32) problems.push('JWT_KEYS entries need a kid and a 32+ character secret');
    keys.set(kid, secret);
  }
  if (!keys.size) problems.push('JWT_KEYS (or JWT_SECRET) is required');
  config.jwtKeys = keys;
  config.jwtActiveKid = env.JWT_ACTIVE_KID && keys.has(env.JWT_ACTIVE_KID) ? env.JWT_ACTIVE_KID : [...keys.keys()].pop();
})();

try {
  config.dataKeys = parseKeys(env.DATA_ENC_KEYS);
  if (!config.dataKeys.size) problems.push('DATA_ENC_KEYS is required (AES-256 field encryption)');
  config.activeDataKeyVersion = Math.max(0, ...config.dataKeys.keys());
} catch (e) {
  problems.push(e.message);
}
config.hmacKey = requireSecret('HMAC_KEY', 32);
if (!config.databaseUrl) problems.push('DATABASE_URL is required');

config.problems = problems;
config.assertReady = () => {
  if (problems.length) {
    const err = new Error(`Insecure or incomplete configuration: ${problems.join('; ')}`);
    err.code = 'CONFIG_INVALID';
    throw err;
  }
};

module.exports = Object.freeze(config);
