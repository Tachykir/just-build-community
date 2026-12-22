// server/routes/presence.js
//
// POST /api/presence        -> anyone. Heartbeat from an open page;
//                              returns { online } (Builders Online in
//                              the menu, see public/js/23-side-drawer.js).
// GET  /api/presence/stats  -> admin. { visitsThisMonth, uniqueThisMonth,
//                              guestsThisMonth, visitsLast24h,
//                              uniqueLast24h, guestsLast24h, online,
//                              onlinePlayers: [{ discordId, name,
//                              username, avatar, lastSeen }],
//                              onlineGuests } for Admin -> Codes & Users.
// See server/lib/site-activity.js.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const activity = require('../lib/site-activity');
const { resolveDisplayName } = require('../lib/display-name');

router.post('/', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ online: activity.ping(req, pool), pingMs: activity.PING_MS });
});

router.get('/stats', requireAdmin, async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const stats = await activity.visitStats(pool);
    // Who is online: names from users (logged-in players only).
    const snap = activity.onlineSnapshot();
    let byId = new Map();
    if (snap.players.length) {
      const { rows } = await pool.query(
        'SELECT discord_id, username, display_name, avatar FROM users WHERE discord_id = ANY($1::text[])',
        [snap.players.map(p => p.discordId)]
      );
      byId = new Map(rows.map(r => [r.discord_id, r]));
    }
    stats.onlinePlayers = snap.players.map(p => {
      const u = byId.get(p.discordId) || {};
      return {
        discordId: p.discordId,
        name: resolveDisplayName(u.display_name, u.username) || p.discordId,
        username: u.username || '',
        avatar: u.avatar || null,
        lastSeen: p.lastSeen
      };
    });
    stats.onlineGuests = snap.guests;
    res.json(stats);
  } catch (err) {
    console.error('[presence] stats failed:', err);
    res.status(500).json({ error: 'Could not load visit stats.' });
  }
});

module.exports = router;
