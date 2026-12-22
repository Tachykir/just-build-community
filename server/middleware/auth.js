// server/middleware/auth.js
//
// Session model (replaces the old single-shared-password admin login):
//
// - A visitor logs in with Discord (OAuth2, "identify" scope only - no
//   bot involved). We store/update a row in `users` keyed by their
//   Discord ID.
// - We issue a signed session cookie containing just { discordId }.
//   The cookie is the *only* thing that says "this browser belongs to
//   Discord user X" - everything else (do they have access? are they an
//   admin?) is looked up fresh from the database/env on each request,
//   so revoking access or promoting an admin takes effect immediately
//   without needing the user to log in again.
// - "Has access to the site" = users.has_access is true for their
//   Discord ID (set by redeeming a code).
// - "Is an admin" = their Discord ID appears in the ADMIN_DISCORD_IDS
//   env var (comma-separated list). This is intentionally separate from
//   the access-code system - admins are configured by you, not invited.

const jwt = require('jsonwebtoken');
const { pool } = require('../db');

const JWT_SECRET = process.env.JWT_SECRET;
const SESSION_COOKIE = 'jb_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

if (!JWT_SECRET) {
  console.warn(
    '[auth] WARNING: JWT_SECRET is not set. Set it to a long random string ' +
    'in your environment (Railway → Variables) before deploying.'
  );
}

const ADMIN_DISCORD_IDS = (process.env.ADMIN_DISCORD_IDS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

if (ADMIN_DISCORD_IDS.length === 0) {
  console.warn(
    '[auth] WARNING: ADMIN_DISCORD_IDS is not set. Nobody will be able to ' +
    'reach the Admin Panel until you set it to your Discord user ID.'
  );
}

function isAdminDiscordId(discordId) {
  return ADMIN_DISCORD_IDS.includes(discordId);
}

function signSessionToken(discordId) {
  return jwt.sign({ discordId }, JWT_SECRET || 'dev-only-insecure-secret', {
    expiresIn: SESSION_TTL_SECONDS
  });
}

function setSessionCookie(res, discordId) {
  const token = signSessionToken(discordId);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_TTL_SECONDS * 1000
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE);
}

// Reads the session cookie, if any, and returns the Discord ID it names
// - WITHOUT checking the database. Returns null if there's no valid
// session cookie at all.
function readSessionDiscordId(req) {
  const token = req.cookies && req.cookies[SESSION_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET || 'dev-only-insecure-secret');
    return payload.discordId || null;
  } catch (err) {
    return null;
  }
}

// Express middleware: attaches req.discordId (or null) and req.isAdmin
// (bool, computed from env - no DB call needed) to every request. Safe
// to mount globally; it never itself rejects a request.
function attachSession(req, res, next) {
  req.discordId = readSessionDiscordId(req);
  req.isAdmin = req.discordId ? isAdminDiscordId(req.discordId) : false;
  next();
}

// Express middleware: rejects unless the session belongs to a known
// admin Discord ID. Mount on admin-only API routes.
function requireAdmin(req, res, next) {
  if (!req.discordId) {
    return res.status(401).json({ error: 'Not logged in.' });
  }
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Your Discord account is not an admin.' });
  }
  next();
}

// Express middleware for READ-ONLY endpoints that anyone may see:
// a logged-out visitor passes straight through (req.discordId stays
// undefined, so per-user columns like "my vote" come back empty), while
// a logged-in one still has to satisfy the normal access check. Used by
// the Community Builds browse/detail routes so builds can be viewed and
// loaded without a Discord account - publishing, voting and every other
// write still goes through requireSiteAccess.
async function optionalSiteAccess(req, res, next) {
  if (!req.discordId) return next();
  return requireSiteAccess(req, res, next);
}

// Express middleware: rejects unless the session belongs to a Discord
// user who currently has site access (users.has_access = true).
// Admins always pass, even if they haven't redeemed a code themselves.
async function requireSiteAccess(req, res, next) {
  if (!req.discordId) {
    return res.status(401).json({ error: 'Not logged in.' });
  }
  if (req.isAdmin) return next();

  try {
    const { rows } = await pool.query(
      'SELECT has_access FROM users WHERE discord_id = $1',
      [req.discordId]
    );
    if (rows.length && rows[0].has_access) return next();
    return res.status(403).json({ error: 'No access yet - redeem an invite code.' });
  } catch (err) {
    console.error('[auth] requireSiteAccess DB check failed:', err);
    return res.status(500).json({ error: 'Could not verify access.' });
  }
}

module.exports = {
  SESSION_COOKIE,
  isAdminDiscordId,
  setSessionCookie,
  clearSessionCookie,
  readSessionDiscordId,
  attachSession,
  requireAdmin,
  requireSiteAccess,
  optionalSiteAccess
};
