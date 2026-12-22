// server/routes/daily-reward.js
//
// GET  /api/daily-reward       -> requires site access. The Daily Login
//   modal's view, claimed or not (dailyRewardView in
//   server/lib/daily-reward.js), for the menu's Daily Login item.
// POST /api/daily-reward/claim -> requires site access. Pays today's
//   Daily Login Reward (server/lib/daily-reward.js) and returns
//   { spins, praise, day, multiplier, totalSpins, totalPraise }, or 409
//   when there is nothing to claim (already claimed today, or off).
//   The page offers it in a modal (public/js/34-daily-reward.js).

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireSiteAccess } = require('../middleware/auth');
const { claimDailyReward, dailyRewardView } = require('../lib/daily-reward');

router.get('/', requireSiteAccess, async (req, res) => {
  const view = await dailyRewardView(pool, req.discordId, { hasAccess: true });
  if (!view) return res.status(500).json({ error: 'Could not load the daily reward.' });
  res.set('Cache-Control', 'no-store');
  res.json(view);
});

router.post('/claim', requireSiteAccess, async (req, res) => {
  const paid = await claimDailyReward(pool, req.discordId, { hasAccess: true });
  if (!paid) return res.status(409).json({ error: 'Nothing to claim today. Come back tomorrow!' });
  res.json({
    spins: paid.spins,
    praise: paid.praise,
    day: paid.day,
    multiplier: paid.multiplier,
    totalSpins: paid.totalSpins,
    totalPraise: paid.totalPraise
  });
});

module.exports = router;
