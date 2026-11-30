/**
 * Password security (SRS 5.3.1, 5.5.4; SDD 5.5.7; NIST SP 800-63B; OWASP ASVS V2)
 *
 *  - Hashing: Argon2id (memory-hard, OWASP parameters m=19 MiB, t=2, p=1) with a
 *    random 16-byte salt per hash. Before hashing, the password is keyed with a
 *    server-side pepper (HMAC-SHA256), so a stolen database alone cannot be
 *    brute-forced offline without the application secret.
 *  - Policy: 12-128 chars, at least 3 of 4 character classes, must not contain
 *    the user's name/e-mail, not a common password, not found in known breach
 *    corpora (Have I Been Pwned k-anonymity range API: only the first 5 hex
 *    chars of the SHA-1 ever leave the server).
 *  - History: the last N (default 5) passwords cannot be reused.
 *  - Aging: passwords expire after PASSWORD_MAX_AGE_DAYS (default 90) - the user
 *    is forced to change it at next login; warnings start 14 days before.
 */
const crypto = require('crypto');
const { argon2id, argon2Verify } = require('hash-wasm');
const config = require('../config');

const ARGON = { parallelism: 1, iterations: 2, memorySize: 19456, hashLength: 32, outputType: 'encoded' };

const COMMON = new Set([
  'password', 'password1', 'password123', 'passw0rd', '123456789012', 'qwertyuiop', 'qwerty123456',
  'iloveyou1234', 'admin123456', 'welcome12345', 'letmein12345', 'football1234', 'monkey123456',
  'abc123456789', '111111111111', '123123123123', 'pakistan1234', 'pakistan123', 'aireyes12345',
  'airyze123456', 'asthma123456', 'doctor123456', 'changeme1234', 'p@ssw0rd1234', 'password@123',
  'qwerty@12345', 'admin@123456', 'Password@123', 'Pakistan@123',
].map((p) => p.toLowerCase()));

function pepper(password) {
  return crypto.createHmac('sha256', config.hmacKey).update(String(password).normalize('NFKC')).digest('hex');
}

async function hashPassword(password) {
  return argon2id({ ...ARGON, password: pepper(password), salt: crypto.randomBytes(16) });
}

async function verifyPassword(password, encoded) {
  if (!encoded || typeof password !== 'string') return false;
  try {
    return await argon2Verify({ password: pepper(password), hash: encoded });
  } catch (_) {
    return false;
  }
}

/** A hash to compare against when the account does not exist (equalises timing). */
let dummyHash;
async function dummyVerify(password) {
  if (!dummyHash) dummyHash = await hashPassword(crypto.randomBytes(16).toString('hex'));
  await verifyPassword(password || 'x', dummyHash);
  return false;
}

/** Synchronous rule checks. Returns an array of human-readable problems. */
function policyProblems(password, { email = '', name = '' } = {}) {
  const p = config.password;
  const issues = [];
  if (typeof password !== 'string') return ['Password is required'];
  if (password.length < p.minLength) issues.push(`Use at least ${p.minLength} characters`);
  if (password.length > p.maxLength) issues.push(`Use at most ${p.maxLength} characters`);
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (classes < 3) issues.push('Mix at least three of: lowercase, uppercase, digits, symbols');
  if (/(.)\1{3,}/.test(password)) issues.push('Avoid repeating the same character 4 or more times');
  const lower = password.toLowerCase();
  if (COMMON.has(lower)) issues.push('This password is too common');
  const local = String(email).split('@')[0].toLowerCase();
  if (local.length >= 4 && lower.includes(local)) issues.push('Do not include your e-mail address');
  for (const part of String(name).toLowerCase().split(/\s+/)) {
    if (part.length >= 4 && lower.includes(part)) { issues.push('Do not include your name'); break; }
  }
  return issues;
}

/** HIBP k-anonymity check. Fails open (returns 0) if the service is unreachable. */
async function breachCount(password) {
  if (!config.password.checkBreached || config.isTest) return 0;
  const sha1 = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'AirEyes-password-check' },
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return 0;
    const body = await res.text();
    for (const line of body.split('\n')) {
      const [suf, count] = line.trim().split(':');
      if (suf === suffix) return Number(count) || 0;
    }
    return 0;
  } catch (_) {
    return 0;
  }
}

/**
 * Full validation for a new password. `historyHashes` are previous Argon2 hashes
 * (current one included) which the new password must not match.
 */
async function validateNewPassword(password, { email, name, historyHashes = [] } = {}) {
  const issues = policyProblems(password, { email, name });
  if (issues.length) return issues;
  for (const h of historyHashes.slice(0, config.password.historyCount)) {
    // eslint-disable-next-line no-await-in-loop
    if (await verifyPassword(password, h)) {
      return [`You cannot reuse any of your last ${config.password.historyCount} passwords`];
    }
  }
  const pwned = await breachCount(password);
  if (pwned > 0) return [`This password appeared in ${pwned.toLocaleString()} known data breaches; choose another`];
  return [];
}

/** Password age status for aging policy. */
function ageStatus(passwordChangedAt, now = new Date()) {
  const maxDays = config.password.maxAgeDays;
  if (!maxDays) return { expired: false, daysLeft: null };
  const ageDays = (now - new Date(passwordChangedAt)) / 86_400_000;
  const daysLeft = Math.ceil(maxDays - ageDays);
  return { expired: daysLeft <= 0, daysLeft, warn: daysLeft <= config.password.warnDays };
}

module.exports = {
  hashPassword, verifyPassword, dummyVerify, policyProblems, validateNewPassword, breachCount, ageStatus,
};
