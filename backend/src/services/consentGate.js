/**
 * ConsentGate (SDD Table 3.2 "Proxy" pattern, module C2).
 * Every read or write of consent-gated personal data calls requireConsent()
 * first. The database adds a second check (app.has_consent in RLS for doctor
 * access), so a missing check in code still cannot expose shared data.
 */
const { HttpError } = require('../security/middleware');

const PURPOSE_TEXT = {
  LOCATION: 'use your device location',
  PERSONAL_MONITORING: 'keep an hourly personal air-exposure history',
  AI_PERSONALISATION: 'let the assistant use your profile and history',
  DOCTOR_SHARING: 'share data with a linked doctor',
  COMMUNITY_LOCATION: 'attach an approximate location to community reports',
  NOTIFICATIONS: 'send you alerts',
  MICROPHONE: 'use the microphone for voice entry',
};

async function hasConsent(c, userId, type) {
  const { rows } = await c.query('SELECT app.has_consent($1, $2) AS ok', [userId, type]);
  return !!rows[0].ok;
}

async function requireConsent(c, userId, type) {
  if (!(await hasConsent(c, userId, type))) {
    throw new HttpError(403, 'CONSENT_REQUIRED', `Turn on consent to ${PURPOSE_TEXT[type] || type} in Privacy settings first`, { consent: type });
  }
}

module.exports = { hasConsent, requireConsent, PURPOSE_TEXT };
