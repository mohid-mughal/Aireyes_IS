/**
 * TOTP (RFC 6238, HMAC-SHA1, 30 s step, 6 digits) - compatible with Google
 * Authenticator, Microsoft Authenticator, Authy, 1Password.
 * The shared secret is generated with a CSPRNG (160 bits) and stored only
 * AES-256-GCM encrypted. A +/-1 step window tolerates clock drift; the last
 * accepted time-step is remembered by the caller to stop replay.
 */
const crypto = require('crypto');

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(str) {
  const clean = String(str).replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
  let bits = 0; let value = 0; const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error('bad base32');
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

const generateSecret = () => base32Encode(crypto.randomBytes(20));

function hotp(secret, counter) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
  const off = h[h.length - 1] & 0xf;
  const code = ((h.readUInt32BE(off) & 0x7fffffff) % 1_000_000).toString();
  return code.padStart(6, '0');
}

const stepOf = (t = Date.now()) => Math.floor(t / 1000 / 30);
const totp = (secret, t = Date.now()) => hotp(secret, stepOf(t));

/** Returns the matched time-step or -1. */
function verifyTotp(secret, code, { window = 1, t = Date.now() } = {}) {
  if (!/^\d{6}$/.test(String(code || ''))) return -1;
  const now = stepOf(t);
  for (let w = -window; w <= window; w += 1) {
    const candidate = hotp(secret, now + w);
    if (crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(String(code)))) return now + w;
  }
  return -1;
}

function otpauthUrl(secret, account, issuer = 'AirEyes') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

module.exports = { generateSecret, totp, hotp, verifyTotp, otpauthUrl, base32Encode, base32Decode, stepOf };
