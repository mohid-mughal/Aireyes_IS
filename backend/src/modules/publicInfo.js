/** Public, non-personal information: disclaimer, data sources, outage notices, password policy. */
const express = require('express');
const config = require('../config');
const { asSystem } = require('../db');

const router = express.Router();

router.get('/info', async (req, res, next) => {
  try {
    const data = await asSystem(async (c) => ({
      sources: (await c.query('SELECT name, source_type, coverage, status FROM app.data_sources ORDER BY name')).rows,
      notices: (await c.query(`SELECT message, valid_from, valid_to FROM app.source_notices
                               WHERE valid_from <= now() AND (valid_to IS NULL OR valid_to > now()) ORDER BY valid_from DESC LIMIT 5`)).rows,
    }));
    res.json({
      ...data,
      disclaimer: 'AirEyes gives environmental information and planning help. It does not diagnose, prescribe or replace your doctor. In an emergency call 1122 (Pakistan) or your local emergency number.',
      passwordPolicy: {
        minLength: config.password.minLength, historyCount: config.password.historyCount, maxAgeDays: config.password.maxAgeDays,
        rules: ['At least 3 of: lowercase, uppercase, digits, symbols', 'Not your name or e-mail', 'Not a common or breached password', `Not one of your last ${config.password.historyCount} passwords`],
      },
      lockoutPolicy: { freeAttempts: config.lockout.freeAttempts, firstLockSeconds: config.lockout.baseSeconds, growth: 'doubles after every further failure', maxLockHours: config.lockout.maxSeconds / 3600 },
    });
  } catch (e) { next(e); }
});

module.exports = { router };
