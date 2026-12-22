// server/routes/chat.js
//
// REST half of live chat (the other half - the actual real-time send/
// receive - is server/lib/chat-hub.js over WebSocket at /ws/chat).
// This file covers everything a page load needs before/without a
// socket: message history, unread badges, and the "start a DM" player
// search.
//
// GET  /api/chat/history/:channel   -> last 50 messages (oldest first),
//                                       optional ?before=<id> to page
//                                       further back. Same authorization
//                                       as the socket (global / raid
//                                       membership / dm participant).
// GET  /api/chat/unread             -> { global: bool, raid: bool,
//                                        dms: [{discordId, ...}] }
//                                       one shot summary for badges
//                                       see 24-chat.js for how it's
//                                       polled.
// POST /api/chat/:channel/read      -> marks a channel read "now" (used
//                                       as a fallback when the socket
//                                       isn't open yet on tab switch).
// GET  /api/chat/dm/users/search?q= -> player search for starting a new
//                                       DM, same shape/pattern as
//                                       GET /api/guilds/users/search.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireSiteAccess } = require('../middleware/auth');
const { resolveDisplayName } = require('../lib/display-name');
const { publicAppearance } = require('../lib/appearance');
const { authorizeChannel, dmChannelKey, formatMessageRow, markRead } = require('../lib/chat-hub');

const HISTORY_PAGE_SIZE = 50;
const SEARCH_LIMIT = 20;

router.get('/history/:channel', requireSiteAccess, async (req, res) => {
  const channel = String(req.params.channel || '');
  try {
    if (!(await authorizeChannel(req.discordId, channel))) {
      return res.status(403).json({ error: 'Not authorized for that channel.' });
    }

    const before = req.query.before && /^\d+$/.test(String(req.query.before))
      ? Number(req.query.before)
      : null;

    const { rows } = await pool.query(
      before
        ? `SELECT id, channel, discord_id, body, share_build_id, shared_build_snapshot, created_at
             FROM chat_messages
            WHERE channel = $1 AND id < $2
            ORDER BY id DESC
            LIMIT $3`
        : `SELECT id, channel, discord_id, body, share_build_id, shared_build_snapshot, created_at
             FROM chat_messages
            WHERE channel = $1
            ORDER BY id DESC
            LIMIT $2`,
      before ? [channel, before, HISTORY_PAGE_SIZE] : [channel, HISTORY_PAGE_SIZE]
    );

    const messages = await Promise.all(rows.reverse().map(formatMessageRow));
    res.json({ messages, hasMore: rows.length === HISTORY_PAGE_SIZE });

    // Loading history is itself "having the channel open" - mirrors
    // the read-on-send behavior in chat-hub.js.
    markRead(req.discordId, channel).catch(() => {});
  } catch (err) {
    console.error('[chat] GET /history failed:', err);
    res.status(500).json({ error: 'Could not load chat history.' });
  }
});

router.post('/:channel/read', requireSiteAccess, async (req, res) => {
  const channel = String(req.params.channel || '');
  try {
    if (!(await authorizeChannel(req.discordId, channel))) {
      return res.status(403).json({ error: 'Not authorized for that channel.' });
    }
    await markRead(req.discordId, channel);
    res.json({ ok: true });
  } catch (err) {
    console.error('[chat] POST /:channel/read failed:', err);
    res.status(500).json({ error: 'Could not mark channel read.' });
  }
});

// Unread summary for badges: side-drawer RAID/Chat button + the
// per-channel dots inside the chat tab itself. "Unread" = that
// channel's newest message is newer than the caller's chat_reads row
// for it (or has messages at all and no chat_reads row exists yet).
router.get('/unread', requireSiteAccess, async (req, res) => {
  try {
    const discordId = req.discordId;

    // Global
    const { rows: globalRows } = await pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM chat_messages m
         WHERE m.channel = 'global'
           AND m.created_at > COALESCE(
             (SELECT last_read_at FROM chat_reads WHERE discord_id = $1 AND channel = 'global'),
             'epoch'::timestamptz
           )
       ) AS unread`,
      [discordId]
    );

    // Raid (only if the caller is currently in one)
    const { rows: guildRows } = await pool.query(
      'SELECT guild_id FROM guild_members WHERE discord_id = $1',
      [discordId]
    );
    let raidUnread = false;
    let raidChannel = null;
    if (guildRows.length) {
      raidChannel = `raid:${guildRows[0].guild_id}`;
      const { rows } = await pool.query(
        `SELECT EXISTS (
           SELECT 1 FROM chat_messages m
           WHERE m.channel = $2
             AND m.created_at > COALESCE(
               (SELECT last_read_at FROM chat_reads WHERE discord_id = $1 AND channel = $2),
               'epoch'::timestamptz
             )
         ) AS unread`,
        [discordId, raidChannel]
      );
      raidUnread = rows[0].unread;
    }

    // DMs: every dm: channel the caller has ever exchanged a message
    // in, with whether it currently has anything unread.
    const { rows: dmRows } = await pool.query(
      `SELECT DISTINCT channel FROM chat_messages
        WHERE channel LIKE 'dm:%' AND channel LIKE '%' || $1 || '%'`,
      [discordId]
    );
    const dms = [];
    for (const r of dmRows) {
      const parts = r.channel.slice(3).split(':');
      if (!parts.includes(discordId)) continue; // guard the LIKE above being a loose substring match
      const otherId = parts.find(p => p !== discordId) || discordId;
      const { rows } = await pool.query(
        `SELECT EXISTS (
           SELECT 1 FROM chat_messages m
           WHERE m.channel = $2
             AND m.created_at > COALESCE(
               (SELECT last_read_at FROM chat_reads WHERE discord_id = $1 AND channel = $2),
               'epoch'::timestamptz
             )
         ) AS unread`,
        [discordId, r.channel]
      );
      dms.push({ discordId: otherId, channel: r.channel, unread: rows[0].unread });
    }

    res.json({
      global: globalRows[0].unread,
      raid: raidUnread,
      raidChannel,
      dms
    });
  } catch (err) {
    console.error('[chat] GET /unread failed:', err);
    res.status(500).json({ error: 'Could not load unread status.' });
  }
});

// Player search to start a new DM - same shape as GET
// /api/guilds/users/search (prefix matches flagged recommended, sorted
// first) but without the guild-membership fields, plus the dm channel
// key precomputed so the frontend can subscribe/fetch history in one
// step after picking someone.
router.get('/dm/users/search', requireSiteAccess, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ users: [] });

  try {
    const { rows } = await pool.query(
      `SELECT u.discord_id, u.username, u.display_name, u.avatar, u.appearance,
              (
                lower(COALESCE(NULLIF(u.display_name, ''), u.username)) LIKE lower($1) || '%'
                OR lower(u.username) LIKE lower($1) || '%'
              ) AS recommended
         FROM users u
        WHERE u.discord_id != $2
          AND (
            lower(u.username) LIKE '%' || lower($1) || '%'
            OR lower(u.display_name) LIKE '%' || lower($1) || '%'
          )
        ORDER BY recommended DESC,
                 lower(COALESCE(NULLIF(u.display_name, ''), u.username)) ASC
        LIMIT $3`,
      [q, req.discordId, SEARCH_LIMIT]
    );
    res.json({
      users: rows.map(r => ({
        discordId: r.discord_id,
        username: r.username,
        displayName: resolveDisplayName(r.display_name, r.username),
        avatar: r.avatar,
        // Their own name colour/font - see server/lib/appearance.js.
        appearance: publicAppearance(r.appearance),
        recommended: r.recommended,
        channel: dmChannelKey(req.discordId, r.discord_id)
      }))
    });
  } catch (err) {
    console.error('[chat] GET /dm/users/search failed:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

// Recent DM threads (for the DM sub-tab's default list, before
// searching for someone new) - every dm: channel the caller has
// exchanged a message in, most recently active first, with the other
// participant's profile and a preview of the last message.
router.get('/dm/threads', requireSiteAccess, async (req, res) => {
  try {
    const discordId = req.discordId;
    const { rows } = await pool.query(
      `SELECT channel, MAX(created_at) AS last_at
         FROM chat_messages
        WHERE channel LIKE 'dm:%'
        GROUP BY channel
        ORDER BY last_at DESC`
    );

    const threads = [];
    for (const r of rows) {
      const parts = r.channel.slice(3).split(':');
      if (parts.length !== 2 || !parts.includes(discordId)) continue;
      const otherId = parts.find(p => p !== discordId);
      const { rows: userRows } = await pool.query(
        'SELECT discord_id, username, display_name, avatar, appearance FROM users WHERE discord_id = $1',
        [otherId]
      );
      if (!userRows.length) continue;
      const u = userRows[0];
      const { rows: lastRows } = await pool.query(
        'SELECT body, discord_id, share_build_id, shared_build_snapshot, created_at FROM chat_messages WHERE channel = $1 ORDER BY id DESC LIMIT 1',
        [r.channel]
      );
      const lastIsSharedBuild = !!(lastRows[0] && (lastRows[0].share_build_id || lastRows[0].shared_build_snapshot));
      threads.push({
        channel: r.channel,
        discordId: u.discord_id,
        username: u.username,
        displayName: resolveDisplayName(u.display_name, u.username),
        avatar: u.avatar,
        appearance: publicAppearance(u.appearance),
        lastMessage: lastRows[0] ? (lastIsSharedBuild ? (lastRows[0].body || 'Shared a build') : lastRows[0].body) : '',
        lastFromSelf: lastRows[0] ? lastRows[0].discord_id === discordId : false,
        lastAt: r.last_at
      });
    }

    res.json({ threads });
  } catch (err) {
    console.error('[chat] GET /dm/threads failed:', err);
    res.status(500).json({ error: 'Could not load conversations.' });
  }
});

module.exports = router;
