/**
 * Cryptographic primitives (Node's built-in crypto, no home-made ciphers).
 *
 * encrypt/decrypt : AES-256-GCM field-level encryption for health data and PII.
 *                   Ciphertext = "v<keyVersion>.<iv>.<tag>.<data>" (base64url).
 *                   A random 96-bit IV per value; the GCM tag gives integrity
 *                   (tampered ciphertext fails to decrypt). The column name is
 *                   bound as Additional Authenticated Data so a ciphertext cannot
 *                   be copied from one column/row type into another.
 *                   Key versions allow rotation without downtime.
 * blindIndex      : HMAC-SHA256 so we can look up an encrypted email without
 *                   storing it in clear.
 * sha256 / token  : hashing of high-entropy tokens (refresh tokens, link codes).
 */
const crypto = require('crypto');
const config = require('../config');

const b64u = (buf) => buf.toString('base64url');
const fromB64u = (s) => Buffer.from(s, 'base64url');

function encrypt(plaintext, aad = '') {
  if (plaintext === null || plaintext === undefined) return null;
  const ver = config.activeDataKeyVersion;
  const key = config.dataKeys.get(ver);
  if (!key) throw new Error('No active data encryption key');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad) cipher.setAAD(Buffer.from(aad));
  const data = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v${ver}.${b64u(iv)}.${b64u(tag)}.${b64u(data)}`;
}

function decrypt(value, aad = '') {
  if (value === null || value === undefined) return null;
  const m = /^v(\d+)\.([^.]+)\.([^.]+)\.([^.]*)$/.exec(value);
  if (!m) throw new Error('Malformed ciphertext');
  const key = config.dataKeys.get(Number(m[1]));
  if (!key) throw new Error('Unknown data key version');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, fromB64u(m[2]));
  if (aad) decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(fromB64u(m[3]));
  return Buffer.concat([decipher.update(fromB64u(m[4])), decipher.final()]).toString('utf8');
}

const encJson = (obj, aad) => (obj === null || obj === undefined ? null : encrypt(JSON.stringify(obj), aad));
const decJson = (v, aad) => (v ? JSON.parse(decrypt(v, aad)) : null);

/** True when the value was encrypted with an older key (needs re-encryption). */
function needsRotation(value) {
  const m = /^v(\d+)\./.exec(value || '');
  return !!m && Number(m[1]) !== config.activeDataKeyVersion;
}

function blindIndex(value, purpose = 'email') {
  return crypto.createHmac('sha256', config.hmacKey).update(`${purpose}:${String(value).trim().toLowerCase()}`).digest('hex');
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 32) => b64u(crypto.randomBytes(bytes));

/** Uniformly random numeric code (no modulo bias). */
function randomDigits(n = 6) {
  return String(crypto.randomInt(0, 10 ** n)).padStart(n, '0');
}

/** Human-friendly code without look-alike characters, e.g. link codes "K7QH-2MXP". */
function randomCode(len = 8) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i += 1) out += alphabet[crypto.randomInt(0, alphabet.length)];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Hash an IP for logs/rate limits: correlatable but not reversible to the IP. */
const ipHash = (ip) => crypto.createHmac('sha256', config.hmacKey).update(`ip:${ip || ''}`).digest('hex').slice(0, 32);

module.exports = {
  encrypt, decrypt, encJson, decJson, needsRotation, blindIndex, sha256,
  randomToken, randomDigits, randomCode, safeEqual, ipHash,
};
