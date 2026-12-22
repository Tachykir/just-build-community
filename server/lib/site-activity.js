// server/lib/site-activity.js
//
// Page visits and "Builders Online".
//
// Visits: one row in site_visits is one sitting, not one page load. A
// visitor (a player by Discord id, anyone else by the random jb_vid
// cookie) who shows up after VISIT_GAP_MS of silence starts a new visit;
// page loads and heartbeats inside a sitting only push its last_seen_at
// forward. So a refresh, a second tab or the reload after a deploy is
// not a second visit, and a tab left open counts again the next day.
// A browser with no cookie yet is not counted on its page load: the
// visit starts with its first heartbeat, which only a real browser that
// kept the cookie and ran the page sends (scripts and crawlers that
// slip past BOT_UA would otherwise be a new visitor on every request).
// The Admin Panel shows visits this calendar month and in the last 24
// hours, with players (by Discord id) and not-logged-in visitors next
// to each (see visitStats). Rows older than RETENTION_DAYS are pruned
// at most once an hour.
//
// Online: an in-memory map of visitor -> last heartbeat. The page pings
// POST /api/presence every PING_MS while it is visible; anyone seen in
// the last ONLINE_WINDOW_MS is online. A logged-in player is counted by
// Discord id, so two tabs (or a phone and a PC) are one builder. Memory
// is fine: the app runs as one process, and a restart only empties the
// count for a minute.

const crypto = require('crypto');

const VISITOR_COOKIE = 'jb_vid';
const VISITOR_TTL_MS = 400 * 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 150 * 1000;
const PING_MS = 60 * 1000;
const RETENTION_DAYS = 70;
const VISIT_GAP_MIN = 30;
// A sitting's last_seen_at is written at most this often per visitor.
const SEEN_WRITE_MS = 10 * 60 * 1000;
const MONTH_TZ = 'Europe/Warsaw';
const VISITOR_ID_PATTERN = /^[a-f0-9]{32}$/;

const lastSeen = new Map(); // key -> timestamp
const lastWrite = new Map(); // key -> when its visit row was last written
// Anyone can ping, so the map is capped (oldest entries go first).
const MAX_TRACKED = 20000;
// Link-preview bots and crawlers load the page too; they are not visits.
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|discord|slack|telegram|whatsapp|embedly|headless/i;

function isBot(req) {
  const ua = String((req.headers && req.headers['user-agent']) || '');
  return !ua || BOT_UA.test(ua);
}
let lastPrune = 0;

function cookieVisitorId(req) {
  const current = req.cookies && req.cookies[VISITOR_COOKIE];
  return typeof current === 'string' && VISITOR_ID_PATTERN.test(current) ? current : null;
}

// The visitor id from the cookie, minting (and setting) one if missing.
function visitorId(req, res) {
  const current = cookieVisitorId(req);
  if (current) return current;
  const id = crypto.randomBytes(16).toString('hex');
  res.cookie(VISITOR_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: VISITOR_TTL_MS
  });
  return id;
}

function presenceKey(req, vid) {
  return req.discordId ? `u:${req.discordId}` : `v:${vid}`;
}

function touch(key) {
  lastSeen.delete(key); // re-insert so Map order stays oldest-first
  lastSeen.set(key, Date.now());
  if (lastSeen.size > MAX_TRACKED) lastSeen.delete(lastSeen.keys().next().value);
}

function onlineCount() {
  const cutoff = Date.now() - ONLINE_WINDOW_MS;
  let n = 0;
  for (const [key, at] of lastSeen) {
    if (at >= cutoff) n++;
    else lastSeen.delete(key);
  }
  return n;
}

// Activity from a known visitor: pushes the open visit's last_seen_at
// forward, or starts a new visit when there is none in the last
// VISIT_GAP_MIN minutes. Never throws: a visit counter must not be able
// to break the page.
async function noteActivity(pool, req, vid) {
  const key = presenceKey(req, vid);
  const now = Date.now();
  const wrote = lastWrite.get(key);
  if (wrote && now - wrote < SEEN_WRITE_MS) return;
  lastWrite.delete(key);
  lastWrite.set(key, now);
  if (lastWrite.size > MAX_TRACKED) lastWrite.delete(lastWrite.keys().next().value);
  try {
    const who = req.discordId ? 'discord_id = $1' : 'visitor_id = $1 AND discord_id IS NULL';
    const open = await pool.query(
      `UPDATE site_visits SET last_seen_at = now()
        WHERE id = (SELECT id FROM site_visits
                     WHERE ${who} AND COALESCE(last_seen_at, visited_at) > now() - interval '${VISIT_GAP_MIN} minutes'
                     ORDER BY visited_at DESC LIMIT 1)`,
      [req.discordId || vid]
    );
    if (!open.rowCount) {
      await pool.query(
        'INSERT INTO site_visits (visitor_id, discord_id, last_seen_at) VALUES ($1, $2, now())',
        [vid || `u${req.discordId}`, req.discordId || null]
      );
    }
    if (now - lastPrune > 60 * 60 * 1000) {
      lastPrune = now;
      await pool.query(`DELETE FROM site_visits WHERE visited_at < now() - interval '${RETENTION_DAYS} days'`);
    }
  } catch (err) {
    lastWrite.delete(key); // try again on the next activity
    console.error('[site-activity] recording a visit failed:', err.message);
  }
}

// A load of the app page: marks the visitor online and counts towards
// a visit. A browser with no cookie yet only gets one here; its visit
// starts with its first heartbeat (see the top of the file).
async function recordVisit(pool, req, res) {
  if (isBot(req)) return;
  try {
    const known = !!cookieVisitorId(req);
    const vid = visitorId(req, res);
    touch(presenceKey(req, vid));
    if (known || req.discordId) await noteActivity(pool, req, vid);
  } catch (err) {
    console.error('[site-activity] recording a visit failed:', err.message);
  }
}

// Heartbeat from an open page. The cookie is not minted here: a page
// always gets it from GET / first.
function ping(req, pool) {
  if (isBot(req)) return onlineCount();
  const vid = cookieVisitorId(req);
  if (req.discordId || vid) {
    touch(presenceKey(req, vid));
    if (pool) noteActivity(pool, req, vid); // not awaited: it never throws
  }
  return onlineCount();
}

// Unique visitors, per period: logged-in players by Discord id (a phone
// and a PC are one player), and separately browsers that never logged
// in during that period (by the jb_vid cookie). A browser that was
// logged in at some point in the period counts only as that player.
async function visitStats(pool) {
  const { rows } = await pool.query(
    `WITH bounds AS (
       SELECT date_trunc('month', now() AT TIME ZONE $1) AT TIME ZONE $1 AS month_start,
              now() - interval '24 hours' AS day_start
     ),
     v AS (
       SELECT s.visitor_id, s.discord_id,
              s.visited_at >= b.month_start AS in_month,
              s.visited_at >= b.day_start AS in_day
         FROM site_visits s, bounds b
        WHERE s.visited_at >= LEAST(b.month_start, b.day_start)
     )
     SELECT
       COUNT(*) FILTER (WHERE in_month)::int AS month,
       COUNT(DISTINCT discord_id) FILTER (WHERE in_month)::int AS month_unique,
       COUNT(DISTINCT visitor_id) FILTER (WHERE in_month AND discord_id IS NULL AND visitor_id NOT IN (
         SELECT visitor_id FROM v WHERE in_month AND discord_id IS NOT NULL))::int AS month_guests,
       COUNT(*) FILTER (WHERE in_day)::int AS day,
       COUNT(DISTINCT discord_id) FILTER (WHERE in_day)::int AS day_unique,
       COUNT(DISTINCT visitor_id) FILTER (WHERE in_day AND discord_id IS NULL AND visitor_id NOT IN (
         SELECT visitor_id FROM v WHERE in_day AND discord_id IS NOT NULL))::int AS day_guests
     FROM v`,
    [MONTH_TZ]
  );
  const r = rows[0] || {};
  return {
    visitsThisMonth: r.month || 0,
    uniqueThisMonth: r.month_unique || 0,
    guestsThisMonth: r.month_guests || 0,
    visitsLast24h: r.day || 0,
    uniqueLast24h: r.day_unique || 0,
    guestsLast24h: r.day_guests || 0,
    online: onlineCount()
  };
}

// Discord ids of the logged-in players online now (the Overseer pack
// lights their nodes, server/routes/overseer.js).
function onlineDiscordIds() {
  const cutoff = Date.now() - ONLINE_WINDOW_MS;
  const ids = new Set();
  for (const [key, at] of lastSeen) {
    if (at >= cutoff && key.startsWith('u:')) ids.add(key.slice(2));
  }
  return ids;
}

// Who is online now, for the Admin Panel: logged-in players (Discord id
// + last heartbeat, newest first) and how many visitors are not logged in.
function onlineSnapshot() {
  const cutoff = Date.now() - ONLINE_WINDOW_MS;
  const players = [];
  let guests = 0;
  for (const [key, at] of lastSeen) {
    if (at < cutoff) continue;
    if (key.startsWith('u:')) players.push({ discordId: key.slice(2), lastSeen: at });
    else guests++;
  }
  players.sort((a, b) => b.lastSeen - a.lastSeen);
  return { players, guests };
}

module.exports = { recordVisit, ping, onlineCount, onlineDiscordIds, onlineSnapshot, visitStats, PING_MS, MONTH_TZ };
