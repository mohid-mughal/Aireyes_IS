/**
 * Input validation helpers (Aireyes hardening)
 *
 * Small, dependency-free validators used by the auth controllers.
 */

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && EMAIL_RE.test(email);
}

/**
 * Password policy: 8-72 characters (bcrypt only uses the first 72 bytes),
 * at least one letter and one digit.
 * @returns {string|null} error message or null when valid
 */
function passwordProblem(password) {
  if (typeof password !== 'string') return 'Password is required';
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Password must be at most 72 bytes';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain at least one letter and one number';
  }
  return null;
}

/** Plain text field: trimmed, 1..max chars, no angle brackets or control characters. */
function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const v = value.trim();
  if (!v || v.length > max) return null;
  if (/[<>\u0000-\u001F\u007F]/.test(v)) return null;
  return v;
}

module.exports = { normalizeEmail, isValidEmail, passwordProblem, cleanText };
