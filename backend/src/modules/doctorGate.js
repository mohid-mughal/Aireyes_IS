/** Verification gate (SRS FR-1.12, 5.5.2 "Verification Gate"): only VERIFIED doctors pass. */
const { asSystem } = require('../db');
const { HttpError } = require('../security/middleware');

async function requireVerifiedDoctor(req, res, next) {
  try {
    if (req.user.role !== 'DOCTOR') throw new HttpError(403, 'FORBIDDEN', 'Doctors only');
    const { rows } = await asSystem((c) => c.query(
      "SELECT verification_status, verification_expires_at FROM app.doctor_profiles WHERE user_id = $1", [req.user.id]));
    const d = rows[0];
    if (!d || d.verification_status !== 'VERIFIED' || (d.verification_expires_at && new Date(d.verification_expires_at) < new Date())) {
      throw new HttpError(403, 'DOCTOR_NOT_VERIFIED', 'Your professional verification must be approved before you can use the doctor module');
    }
    return next();
  } catch (e) { return next(e); }
}

module.exports = { requireVerifiedDoctor };
