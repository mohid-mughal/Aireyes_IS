/**
 * Authentication Routes
 *
 * Aireyes: every per-user route now requires a valid bearer token
 * (requireAuth) AND that the :userId in the URL is the caller's own id
 * (requireSelf). Login/signup are protected by a strict rate limiter.
 */

const express = require('express');
const router = express.Router();
const {
  signup,
  login,
  getMe,
  updateHealthProfile,
  getHealthProfile,
  updateAlertPreferences,
  getAlertPreferences,
  updateBadges,
  getBadges,
  trackAlertOpen
} = require('../controllers/authControllers');
const { requireAuth, requireSelf } = require('../middleware/auth');
const { authLimiter } = require('../middleware/security');

// Public (rate limited)
router.post('/signup', authLimiter, signup);
router.post('/login', authLimiter, login);

// Current user
router.get('/me', requireAuth, getMe);

// Per-user resources: token required and must match :userId
router.patch('/profile/:userId', requireAuth, requireSelf, updateHealthProfile);
router.get('/profile/:userId', requireAuth, requireSelf, getHealthProfile);
router.patch('/alert-prefs/:userId', requireAuth, requireSelf, updateAlertPreferences);
router.get('/alert-prefs/:userId', requireAuth, requireSelf, getAlertPreferences);
router.patch('/badges/:userId', requireAuth, requireSelf, updateBadges);
router.get('/badges/:userId', requireAuth, requireSelf, getBadges);

// Email link target (no identifiers in the URL any more)
router.get('/track-alert', trackAlertOpen);
router.get('/track-alert/:legacyId', trackAlertOpen);

module.exports = router;
