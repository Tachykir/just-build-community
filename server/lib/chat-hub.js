// server/lib/chat-hub.js
//
// Live chat over WebSocket: Global, Raid (per-guild), and Direct
// 1-on-1. One WebSocket server is attached to the same HTTP server
// Express already listens on (see server/index.js) - no separate
// port, so it works as-is on Railway.
//
// AUTH: a socket is authenticated the same way as every HTTP request
// - by reading the existing jb_session cookie during the HTTP
// upgrade handshake (readSessionDiscordId). There is no separate
// login step over the socket itself; an unauthenticated upgrade is
// rejected before it ever becomes a WebSocket connection.
//
// ROOMS: a client subscribes to one or more channel keys (see the
// `channel` column comment in server/db.js for the three shapes:
// 'global', 'raid:<guildId>', 'dm:<idA>:<idB>'). Every subscribe is
// re-authorized server-side against the database (raid membership /
// dm participant check) - the client cannot just claim a channel.
//
// PROTOCOL (JSON messages, both directions):
//   client -> server:
//     { type: 'subscribe', channel }
//     { type: 'unsubscribe', channel }
//     { type: 'message', channel, body, buildId?, buildSnapshot? }
//         buildId: shares a Community Build by reference (public,
//           resolved server-side each time - see fetchSharedBuildSummary).
//         buildSnapshot: shares a Local Build by value (private, the
//           full build travels IN the message - see sanitizeBuildSnapshot).
//         At most one of the two per message.
//     { type: 'read', channel }            // marks channel read "now"
//   server -> client:
//     { type: 'message', channel, message: {...} }
//     { type: 'subscribed', channel }
//     { type: 'error', channel?, error }
//
// This module deliberately has no knowledge of Express routing - it's
// wired up once from server/index.js via attach(server).

const { WebSocketServer } = require('ws');
const { pool } = require('../db');
const { readSessionDiscordId, isAdminDiscordId } = require('../middleware/auth');
const { resolveDisplayName } = require('./display-name');
const { publicAppearance } = require('./appearance');
const accessCache = require('./access-cache');
const bans = require('./bans');

// The live socket server, kept so a ban can drop the player's open
// sockets straight away (disconnectUser below).
let hubWss = null;

const MAX_MESSAGE_LENGTH = 500;

// Every REST route in this app sits behind requireSiteAccess (logged in
// AND users.has_access = true) - the socket handshake below has to
// enforce the exact same rule, or a Discord account that's logged in
// but hasn't redeemed an access code yet could bypass the closed-beta
// gate entirely just by opening a WebSocket (e.g. 'global' chat, which
// authorizeChannel() allows for anyone). Mirrors hasConfirmedAccess()
// in server/index.js, including its access-cache use so a normal page
// load's REST calls and this check share the same cached result.
async function hasConfirmedAccess(discordId) {
  if (isAdminDiscordId(discordId)) return true;
  if (bans.isBanned(discordId)) return false;

  const cached = accessCache.get(discordId);
  if (cached !== undefined) return cached;

  try {
    const { rows } = await pool.query(
      'SELECT has_access FROM users WHERE discord_id = $1',
      [discordId]
    );
    const value = !!(rows.length && rows[0].has_access);
    accessCache.set(discordId, value);
    return value;
  } catch (err) {
    console.error('[chat-hub] access check failed:', err);
    return false;
  }
}

// A Local Build snapshot's equipment/items can legitimately be a few
// KB of JSON - generous but not unbounded, so nobody can wedge an
// enormous payload into chat_messages (which otherwise has no size
// cap on JSONB). Comfortably above what a real build (a few dozen
// items) serializes to.
const MAX_BUILD_SNAPSHOT_BYTES = 40000;
const MAX_BUILD_NAME_LENGTH = 60;

// channel -> Set<ws>
const rooms = new Map();

function roomFor(channel) {
  let set = rooms.get(channel);
  if (!set) {
    set = new Set();
    rooms.set(channel, set);
  }
  return set;
}

function leaveAllRooms(ws) {
  for (const [channel, set] of rooms.entries()) {
    if (set.delete(ws) && set.size === 0) rooms.delete(channel);
  }
}

function send(ws, payload) {
  if (ws.readyState !== ws.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch (err) {
    console.error('[chat-hub] send failed:', err);
  }
}

function broadcast(channel, payload) {
  const set = rooms.get(channel);
  if (!set) return;
  for (const ws of set) send(ws, payload);
}

// ---- Authorization: can this discordId read/write this channel? ----
//
// 'global'            -> anyone with site access (already required to
//                         hold a socket at all - see attach() below)
// 'raid:<guildId>'     -> must currently be a member of that guild
// 'dm:<idA>:<idB>'     -> caller's own discordId must be one of the two
async function authorizeChannel(discordId, channel) {
  if (channel === 'global') return true;

  if (channel.startsWith('raid:')) {
    const guildId = channel.slice('raid:'.length);
    if (!/^\d+$/.test(guildId)) return false;
    const { rows } = await pool.query(
      'SELECT 1 FROM guild_members WHERE guild_id = $1 AND discord_id = $2',
      [guildId, discordId]
    );
    return rows.length > 0;
  }

  if (channel.startsWith('dm:')) {
    const parts = channel.slice('dm:'.length).split(':');
    if (parts.length !== 2) return false;
    return parts.includes(discordId);
  }

  return false;
}

// Builds the canonical dm: key for two ids - always sorted, so both
// sides land on the same channel string regardless of who initiated.
function dmChannelKey(idA, idB) {
  return 'dm:' + [idA, idB].sort().join(':');
}

async function insertMessage(channel, discordId, body, shareBuildId, buildSnapshot) {
  const { rows } = await pool.query(
    `INSERT INTO chat_messages (channel, discord_id, body, share_build_id, shared_build_snapshot)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, channel, discord_id, body, share_build_id, shared_build_snapshot, created_at`,
    [channel, discordId, body, shareBuildId || null, buildSnapshot ? JSON.stringify(buildSnapshot) : null]
  );
  return rows[0];
}

// A shared build only needs a small "card" of fields, not its full
// equipment/items payload - the recipient loads/views the real thing
// via the existing Load/View flow (server/routes/community-builds.js
// GET /:id, /share/build/:id), same as a Community Builds card
// already does. Returns null if the build was since deleted, so the
// caller can render a "[shared build removed]" notice instead of
// dangling on nothing (see share_build_id's ON DELETE SET NULL).
async function fetchSharedBuildSummary(shareBuildId) {
  if (!shareBuildId) return null;
  const { rows } = await pool.query(
    `SELECT cb.id, cb.name, cb.mastery, cb.mastery_color, cb.tag, cb.hunt_no, cb.site_tag, cb.dpr, cb.dpr_rounds,
            u.display_name AS live_display_name, cb.discord_username
       FROM community_builds cb
       LEFT JOIN users u ON u.discord_id = cb.discord_id
      WHERE cb.id = $1`,
    [shareBuildId]
  );
  if (!rows.length) return null;
  const r = rows[0];
  return {
    id: r.id,
    name: r.name,
    mastery: r.mastery,
    masteryColor: r.mastery_color,
    tag: r.tag,
    huntNo: r.tag === 'hunt' && r.hunt_no != null ? Number(r.hunt_no) : null,
    siteTag: r.site_tag || '',
    dpr: r.dpr != null ? Number(r.dpr) : null,
    dprRounds: r.dpr_rounds != null ? Number(r.dpr_rounds) : null,
    authorName: resolveDisplayName(r.live_display_name, r.discord_username)
  };
}

// Sanity-checks a Local Build snapshot handed over the socket before
// it's allowed anywhere near chat_messages - same shape
// publishLocalBuild() sends when "Make Public"-ing
// (name/mastery/masteryColor/description/notes/equipment/items/tag),
// but here it's coming straight from a client over the wire rather
// than being read back from the caller's own local_builds row, so it
// gets treated as untrusted input: wrong shape or oversized -> reject
// outright rather than trying to coerce it. Returns a cleaned copy on
// success, or null if it doesn't look like a build.
function sanitizeBuildSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (JSON.stringify(raw).length > MAX_BUILD_SNAPSHOT_BYTES) return null;
  if (!Array.isArray(raw.equipment) || !Array.isArray(raw.items)) return null;

  const tag = ['pvp', 'pve', 'dung', 'hunt', 'raid', 'map'].includes(raw.tag) ? raw.tag : null;
  const huntNo = tag === 'hunt' && Number.isInteger(raw.huntNo) && raw.huntNo >= 1 && raw.huntNo <= 9999 ? raw.huntNo : null;
  const dungeon = raw.dungeon && typeof raw.dungeon === 'object' && typeof raw.dungeon.rune === 'string'
    ? { rune: String(raw.dungeon.rune).slice(0, 30), level: Math.max(1, Math.min(10, Math.floor(Number(raw.dungeon.level)) || 1)) }
    : null;
  return {
    name: String(raw.name || 'Untitled Build').slice(0, MAX_BUILD_NAME_LENGTH),
    mastery: String(raw.mastery || '').slice(0, 100),
    masteryColor: String(raw.masteryColor || '').slice(0, 20),
    notes: String(raw.notes || '').slice(0, 2000),
    equipment: raw.equipment,
    items: raw.items,
    tag,
    huntNo,
    dungeon,
    ...normalizeDprForChat(raw.dpr, raw.dprRounds)
  };
}

function normalizeDprForChat(dpr, dprRounds) {
  const { normalizeDpr } = require('./dpr');
  return normalizeDpr(dpr, dprRounds);
}

async function formatMessageRow(row) {
  const { rows } = await pool.query(
    'SELECT username, display_name, avatar, appearance FROM users WHERE discord_id = $1',
    [row.discord_id]
  );
  const u = rows[0] || {};
  const sharedBuild = row.share_build_id ? await fetchSharedBuildSummary(row.share_build_id) : null;
  return {
    id: row.id,
    channel: row.channel,
    discordId: row.discord_id,
    username: u.username || '',
    displayName: resolveDisplayName(u.display_name, u.username),
    avatar: u.avatar || null,
    // The sender's own Appearance Options, so their name in the chat
    // reads in the colour and font they picked - same treatment as a
    // build card's author (see server/lib/appearance.js).
    appearance: publicAppearance(u.appearance),
    body: row.body,
    // Present only on a shared-build message. null (not undefined)
    // when share_build_id was set but the build has since been
    // deleted, so the frontend can tell "no build was ever shared"
    // apart from "it was shared but no longer exists".
    sharedBuild: row.share_build_id ? sharedBuild : undefined,
    // A Local Build share instead - the full snapshot travels with
    // the message itself (see shared_build_snapshot's own comment in
    // server/db.js), so unlike sharedBuild above this never needs a
    // follow-up fetch or a "removed" state; it's just data sitting in
    // the row. Present only when this message actually carried one.
    sharedLocalBuild: row.shared_build_snapshot || undefined,
    createdAt: row.created_at
  };
}

async function markRead(discordId, channel) {
  await pool.query(
    `INSERT INTO chat_reads (discord_id, channel, last_read_at)
     VALUES ($1, $2, now())
     ON CONFLICT (discord_id, channel)
     DO UPDATE SET last_read_at = now()`,
    [discordId, channel]
  );
}

function attach(server) {
  const wss = new WebSocketServer({ noServer: true });
  hubWss = wss;

  server.on('upgrade', (req, socket, head) => {
    if (!req.url || !req.url.startsWith('/ws/chat')) return; // let other upgrade handlers (if any) see it
    let discordId = null;
    try {
      // readSessionDiscordId reads req.cookies normally, but the raw
      // upgrade request hasn't gone through cookie-parser - parse the
      // Cookie header manually into the shape it expects.
      const cookieHeader = req.headers.cookie || '';
      req.cookies = Object.fromEntries(
        cookieHeader.split(';').map(p => p.trim()).filter(Boolean).map(p => {
          const idx = p.indexOf('=');
          return idx === -1 ? [p, ''] : [decodeURIComponent(p.slice(0, idx)), decodeURIComponent(p.slice(idx + 1))];
        })
      );
      discordId = readSessionDiscordId(req);
    } catch (err) {
      discordId = null;
    }

    if (!discordId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    hasConfirmedAccess(discordId).then((confirmed) => {
      if (!confirmed) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.discordId = discordId;
        wss.emit('connection', ws, req);
      });
    }).catch((err) => {
      console.error('[chat-hub] upgrade access check failed:', err);
      socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
      socket.destroy();
    });
  });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    ws.on('message', async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch (err) {
        return send(ws, { type: 'error', error: 'Malformed message.' });
      }
      if (!msg || typeof msg.type !== 'string') return;

      try {
        if (msg.type === 'subscribe') {
          const channel = String(msg.channel || '');
          if (!(await authorizeChannel(ws.discordId, channel))) {
            return send(ws, { type: 'error', channel, error: 'Not authorized for that channel.' });
          }
          roomFor(channel).add(ws);
          send(ws, { type: 'subscribed', channel });
          return;
        }

        if (msg.type === 'unsubscribe') {
          const channel = String(msg.channel || '');
          const set = rooms.get(channel);
          if (set) {
            set.delete(ws);
            if (set.size === 0) rooms.delete(channel);
          }
          return;
        }

        if (msg.type === 'message') {
          const channel = String(msg.channel || '');
          const body = String(msg.body || '').trim().slice(0, MAX_MESSAGE_LENGTH);
          // A shared build can stand on its own with no caption - only
          // reject the message if there's neither text nor a build of
          // either kind. A message carries AT MOST ONE of these - if
          // both were somehow sent, the Community Build reference wins
          // and the snapshot is dropped, rather than trying to persist
          // (and later render) both at once.
          const buildId = msg.buildId ? String(msg.buildId) : null;
          let buildSnapshot = buildId ? null : sanitizeBuildSnapshot(msg.buildSnapshot);
          if (msg.buildSnapshot && !buildId && !buildSnapshot) {
            return send(ws, { type: 'error', channel, error: 'That build could not be shared - its data looks invalid.' });
          }
          if (!body && !buildId && !buildSnapshot) return;
          if (!(await authorizeChannel(ws.discordId, channel))) {
            return send(ws, { type: 'error', channel, error: 'Not authorized for that channel.' });
          }
          if (buildId) {
            const build = await fetchSharedBuildSummary(buildId);
            if (!build) {
              return send(ws, { type: 'error', channel, error: 'That build could not be found.' });
            }
          }
          const row = await insertMessage(channel, ws.discordId, body, buildId, buildSnapshot);
          const formatted = await formatMessageRow(row);
          broadcast(channel, { type: 'message', channel, message: formatted });
          // Sending implicitly means you've read up to this point too.
          markRead(ws.discordId, channel).catch(() => {});
          return;
        }

        if (msg.type === 'read') {
          const channel = String(msg.channel || '');
          if (!(await authorizeChannel(ws.discordId, channel))) return;
          await markRead(ws.discordId, channel);
          return;
        }
      } catch (err) {
        console.error('[chat-hub] message handling failed:', err);
        send(ws, { type: 'error', error: 'Server error.' });
      }
    });

    ws.on('close', () => leaveAllRooms(ws));
    ws.on('error', () => leaveAllRooms(ws));
  });

  // Heartbeat: drop sockets that stopped responding (e.g. laptop
  // sleep, network drop without a clean close frame) so `rooms` never
  // accumulates dead connections. Every 30s, pings everyone; anyone
  // who didn't pong since the last sweep is terminated.
  const interval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) {
        leaveAllRooms(ws);
        return ws.terminate();
      }
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on('close', () => clearInterval(interval));

  return wss;
}

// Closes every open chat socket of one player (used when they are
// banned).
function disconnectUser(discordId) {
  if (!hubWss) return;
  hubWss.clients.forEach(ws => {
    if (ws.discordId === discordId) {
      try { ws.close(4003, 'Access revoked'); } catch (e) { /* already closing */ }
    }
  });
}

module.exports = { attach, disconnectUser, dmChannelKey, authorizeChannel, formatMessageRow, markRead, fetchSharedBuildSummary };
