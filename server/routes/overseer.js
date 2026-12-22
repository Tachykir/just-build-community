// server/routes/overseer.js
//
// GET /api/overseer/nodes -> { users: [{ name, online }], refreshMs }
//
// The Overseer pack (Unique, the Admin's) draws every player in the
// database as a node around its eye (public/js/40-pack-scenes-overseer.js),
// players online now lit up. Only for someone who can wear the pack: an
// admin (admins own every pack) or a player who owns it. Names only -
// the same display names the Leaderboard already shows publicly.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { resolveDisplayName } = require('../lib/display-name');
const activity = require('../lib/site-activity');

const PACK = 'overseer';
const MAX_USERS = 3000;
const REFRESH_MS = 60 * 1000;

router.get('/nodes', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.discordId) return res.status(401).json({ error: 'Log in first.' });
  try {
    if (!req.isAdmin) {
      const { rows } = await pool.query('SELECT cosmetics FROM users WHERE discord_id = $1', [req.discordId]);
      const owned = rows[0] && Array.isArray(rows[0].cosmetics) && rows[0].cosmetics.includes(PACK);
      if (!owned) return res.status(403).json({ error: 'Only for the Overseer pack.' });
    }
    const { rows } = await pool.query(
      `SELECT discord_id, display_name, username
         FROM users
        ORDER BY last_login_at DESC
        LIMIT $1`,
      [MAX_USERS]
    );
    const online = activity.onlineDiscordIds();
    const users = rows
      .map(r => ({ name: resolveDisplayName(r.display_name, r.username), online: online.has(r.discord_id) }))
      .filter(u => u.name);
    res.json({ users, refreshMs: REFRESH_MS });
  } catch (err) {
    console.error('[overseer] nodes failed:', err);
    res.status(500).json({ error: 'Could not load players.' });
  }
});

module.exports = router;
