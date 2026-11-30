// Test configuration: local throw-away database, fixed test-only keys, mocked e-mail, no outbound calls.
const crypto = require('crypto');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://aireyes_app:local-test-password-0123456789@localhost:5433/aireyes_test';
process.env.ADMIN_TEST_DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL || 'postgres://postgres@localhost:5433/aireyes_test';
process.env.DB_SSL = 'false';
// deterministic test-only keys so the throw-away database stays readable across runs
const k = (label, n) => crypto.createHash('sha512').update(`aireyes-test-only:${label}`).digest().subarray(0, n);
process.env.JWT_KEYS = `k1:${k('jwt', 48).toString('base64')}`;
process.env.JWT_ACTIVE_KID = 'k1';
process.env.DATA_ENC_KEYS = `1:${k('data', 32).toString('base64')}`;
process.env.HMAC_KEY = k('hmac', 48).toString('base64');
process.env.CRON_SECRET = k('cron', 32).toString('hex');
process.env.ALLOWED_ORIGINS = 'http://localhost:5173';
process.env.PASSWORD_BREACH_CHECK = 'false';
process.env.OPENWEATHER_API_KEY = '';
process.env.GROQ_API_KEY = '';
process.env.GEMINI_API_KEY = '';
process.env.EMAIL_MOCK_MODE = 'true';
process.env.SECURITY_ALERT_EMAILS = 'security-team@example.test';
