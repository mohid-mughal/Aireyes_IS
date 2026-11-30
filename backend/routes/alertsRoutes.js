/**
 * Alerts Routes
 *
 * Aireyes: instant alert emails require a token, can only be sent to the
 * caller's own address, and are limited to 5 per hour.
 */

const express = require('express');
const router = express.Router();
const { sendInstantAlert } = require('../controllers/alertsController');
const { requireAuth, requireSelf } = require('../middleware/auth');
const { emailLimiter } = require('../middleware/security');

router.post('/instant/:userId', requireAuth, requireSelf, emailLimiter, sendInstantAlert);

module.exports = router;
