// server/routes/auth.js
//
// Discord OAuth2 login. Asks for "identify" (who is this person -
// Discord ID, username, avatar) plus "guilds.members.read", which is
// used for exactly one thing: reading the caller's roles on ONE
// configured server, to hand out Battle Simulations PLUS to holders of
// one configured role (see PLUS_GUILD_ID / PLUS_ROLE_ID below).
// Everything else - site access, admin, cosmetics - is still decided
// entirely by our own database, never by Discord.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { sanitizeAppearance } = require('../lib/appearance');
const {
  setSessionCookie,
  clearSessionCookie,
  isAdminDiscordId
} = require('../middleware/auth');
const { isInviteCodeRequired } = require('./site-settings');

const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID;
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
const DISCORD_REDIRECT_URI = process.env.DISCORD_REDIRECT_URI;

// ---- ROLE -> PLUS ----
// Members of PLUS_ROLE_ID on PLUS_GUILD_ID get Battle Simulations PLUS
// (users.has_battle_sims) granted at login. Overridable from the
// environment so the server/role can be changed without a deploy; the
// defaults are the ones this was set up with.
//
// The grant is one-way on purpose: having the role turns PLUS on, but
// NOT having it never turns PLUS off, because the same column is what
// redeemed PLUS- codes and admin grants write to (see
// server/routes/access.js). Taking it away on every login would revoke
// paid-for or admin-granted PLUS from anyone who simply isn't on that server.
// Removing PLUS stays a deliberate admin action.
const PLUS_GUILD_ID = process.env.DISCORD_PLUS_GUILD_ID || '';
const PLUS_ROLE_ID = process.env.DISCORD_PLUS_ROLE_ID || '';
const PLUS_ROLE_CHECK_ENABLED = !!(PLUS_GUILD_ID && PLUS_ROLE_ID);

// Reads the caller's member object on the configured guild with their
// own OAuth token. Returns true only on a clear "yes": not a member
// (404), the token lacking the scope (403), Discord being down or the
// shape being unexpected all return false, so a hiccup at Discord can
// never block or break a login - it just means no PLUS this time.
async function hasPlusRole(accessToken) {
  if (!PLUS_ROLE_CHECK_ENABLED || !accessToken) return false;
  try {
    const res = await fetch(
      `https://discord.com/api/users/@me/guilds/${PLUS_GUILD_ID}/member`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) {
      // 404 = not on that server, which is the normal case for most
      // visitors and not worth logging as an error.
      if (res.status !== 404) {
        console.warn('[auth] PLUS role lookup returned', res.status);
      }
      return false;
    }
    const member = await res.json();
    return Array.isArray(member.roles) && member.roles.includes(PLUS_ROLE_ID);
  } catch (err) {
    console.error('[auth] PLUS role lookup failed:', err);
    return false;
  }
}

if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET || !DISCORD_REDIRECT_URI) {
  console.warn(
    '[auth] WARNING: DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET / ' +
    'DISCORD_REDIRECT_URI are not fully set. Discord login will fail ' +
    'until all three are configured (Railway → Variables).'
  );
}

// GET /api/auth/discord/login - redirect the browser to Discord's
// consent screen.
// ?next=/some/path brings the browser back there after the login (the
// Raid management pages use it); only same-site paths are accepted.
const NEXT_COOKIE = 'jb_login_next';
function safeNext(v) {
  const next = String(v || '');
  return /^\/(?!\/)[\w\-./%?=&]*$/.test(next) && !next.includes('\\') ? next : null;
}

router.get('/discord/login', (req, res) => {
  const next = safeNext(req.query.next);
  if (next) res.cookie(NEXT_COOKIE, next, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 10 * 60 * 1000 });
  else res.clearCookie(NEXT_COOKIE);
  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID || '',
    redirect_uri: DISCORD_REDIRECT_URI || '',
    response_type: 'code',
    scope: PLUS_ROLE_CHECK_ENABLED ? 'identify guilds.members.read' : 'identify'
  });
  res.redirect(`https://discord.com/api/oauth2/authorize?${params.toString()}`);
});

// GET /api/auth/discord/callback - Discord redirects back here with a
// one-time ?code=. We exchange it for an access token, fetch the
// user's identity, upsert them into our `users` table, and set our own
// session cookie.
router.get('/discord/callback', async (req, res) => {
  const { code, error } = req.query;

  if (error) {
    return res.redirect('/?login_error=' + encodeURIComponent(error));
  }
  if (!code || typeof code !== 'string') {
    return res.redirect('/?login_error=missing_code');
  }
  if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET || !DISCORD_REDIRECT_URI) {
    return res.redirect('/?login_error=server_not_configured');
  }

  try {
    // Step 1: exchange the authorization code for an access token.
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: DISCORD_REDIRECT_URI
      })
    });

    if (!tokenRes.ok) {
      console.error('[auth] Discord token exchange failed:', tokenRes.status, await tokenRes.text());
      return res.redirect('/?login_error=token_exchange_failed');
    }

    const tokenBody = await tokenRes.json();

    // Step 2: use the access token to fetch the user's identity.
    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenBody.access_token}` }
    });

    if (!userRes.ok) {
      console.error('[auth] Discord user fetch failed:', userRes.status, await userRes.text());
      return res.redirect('/?login_error=profile_fetch_failed');
    }

    const discordUser = await userRes.json();
    const discordId = discordUser.id;
    const username = discordUser.global_name || discordUser.username || 'Unknown';
    const avatar = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${discordId}/${discordUser.avatar}.png`
      : null;

    // Step 3: upsert into our own users table. Admins (by env var) are
    // recorded the same way as anyone else - admin status itself is
    // never stored in the DB, only checked against ADMIN_DISCORD_IDS at
    // request time, so promoting/demoting an admin needs no migration.
    //
    // has_access on INSERT (a brand new Discord account we've never
    // seen before) depends on the requireInviteCode site setting (see
    // server/routes/site-settings.js, Admin Panel -> Site tab):
    //   - OFF (default): new players get in immediately, no code needed.
    //   - ON: new players land on the gate and must redeem an invite
    //     code, same as the old closed-beta flow.
    // Either way, ON CONFLICT (a returning visitor) leaves has_access
    // untouched, so an admin revoking someone's access still sticks
    // the next time that person logs back in.
    const requireCode = await isInviteCodeRequired();
    // Battle Simulations PLUS from the Discord role (see hasPlusRole
    // above). Written in the same upsert so a first-time visitor who
    // already has the role gets PLUS on their very first login, not
    // only on the second one.
    const plusFromRole = await hasPlusRole(tokenBody.access_token);
    await pool.query(
      `INSERT INTO users (discord_id, username, avatar, has_access, has_battle_sims, last_login_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (discord_id)
       DO UPDATE SET username = $2,
                     avatar = $3,
                     -- one-way: the role can grant PLUS, never remove it
                     has_battle_sims = users.has_battle_sims OR $5,
                     last_login_at = now()`,
      [discordId, username, avatar, !requireCode, plusFromRole]
    );

    setSessionCookie(res, discordId);
    const next = safeNext(req.cookies && req.cookies[NEXT_COOKIE]);
    res.clearCookie(NEXT_COOKIE);
    res.redirect(next || '/');
  } catch (err) {
    console.error('[auth] Discord OAuth callback failed:', err);
    res.redirect('/?login_error=unexpected');
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// GET /api/auth/me - tells the frontend who's logged in (if anyone),
// whether they have site access, and whether they're an admin. This is
// the one call the frontend makes on every page load to decide what to
// show: login screen / code-redemption screen / the app itself.
router.get('/me', async (req, res) => {
  if (!req.discordId) {
    return res.json({ loggedIn: false });
  }

  try {
    const { rows } = await pool.query(
      'SELECT discord_id, username, avatar, has_access, display_name FROM users WHERE discord_id = $1',
      [req.discordId]
    );
    const user = rows[0];
    if (!user) {
      // Session cookie names a Discord ID we've never stored - treat as
      // logged out rather than crashing.
      return res.json({ loggedIn: false });
    }

    res.json({
      loggedIn: true,
      discordId: user.discord_id,
      username: user.username,
      displayName: user.display_name || '',
      avatar: user.avatar,
      hasAccess: user.has_access || isAdminDiscordId(user.discord_id),
      isAdmin: isAdminDiscordId(user.discord_id)
    });
  } catch (err) {
    console.error('[auth] /me failed:', err);
    // A DB hiccup here shouldn't strand the visitor on a broken page
    // fall back to "logged out" so the gate screen renders instead of
    // an error the frontend has no good way to display.
    res.json({ loggedIn: false });
  }
});

// PATCH /api/auth/me - update the caller's own profile description
// and/or nickname (display name).
// Body: { profileDescription?: string, displayName?: string }. Either
// field may be sent alone - only the fields present in the body are
// updated, so the Builder Profile modal's separate "Save" actions for
// each don't clobber the other. Anyone with a session can edit their
// own profile, regardless of site access - it's just self-expression,
// not a gated feature.
//
// displayName is a purely cosmetic nickname shown instead of the
// caller's Discord username everywhere a builder's name appears (see
// server/lib/display-name.js) - it never touches users.username or any
// already-published community_builds.discord_username, both of which
// keep the real Discord name permanently, per design. Sending an empty
// string clears the nickname (falls back to showing the Discord name
// again), same as leaving it unset.
const MAX_PROFILE_DESCRIPTION_LENGTH = 200;
const MAX_DISPLAY_NAME_LENGTH = 32;

router.patch('/me', async (req, res) => {
  if (!req.discordId) {
    return res.status(401).json({ error: 'Not logged in.' });
  }

  const { profileDescription, displayName, appearance } = req.body || {};
  const hasProfileDescription = profileDescription !== undefined;
  const hasDisplayName = displayName !== undefined;
  const hasAppearance = appearance !== undefined;

  if (!hasProfileDescription && !hasDisplayName && !hasAppearance) {
    return res.status(400).json({ error: 'Nothing to update.' });
  }
  if (hasProfileDescription && typeof profileDescription !== 'string') {
    return res.status(400).json({ error: '"profileDescription" must be a string.' });
  }
  if (hasProfileDescription && profileDescription.length > MAX_PROFILE_DESCRIPTION_LENGTH) {
    return res.status(400).json({ error: 'Description is too long.' });
  }
  if (hasDisplayName && typeof displayName !== 'string') {
    return res.status(400).json({ error: '"displayName" must be a string.' });
  }
  if (hasDisplayName && displayName.length > MAX_DISPLAY_NAME_LENGTH) {
    return res.status(400).json({ error: `Nickname must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer.` });
  }

  try {
    const sets = [];
    const values = [req.discordId];
    const responseBody = { ok: true };

    if (hasProfileDescription) {
      const safeDescription = profileDescription.trim();
      values.push(safeDescription);
      sets.push(`profile_description = $${values.length}`);
      responseBody.profileDescription = safeDescription;
    }
    if (hasDisplayName) {
      const safeDisplayName = displayName.trim();
      values.push(safeDisplayName);
      sets.push(`display_name = $${values.length}`);
      responseBody.displayName = safeDisplayName;
    }
    if (hasAppearance) {
      // Whole-blob replace, not a merge: the client always sends its
      // complete set of choices, and a merge would make a reset to
      // defaults impossible to express. null clears it (back to the
      // app's own defaults everywhere).
      const safeAppearance = sanitizeAppearance(appearance);
      values.push(safeAppearance ? JSON.stringify(safeAppearance) : null);
      sets.push(`appearance = $${values.length}::jsonb`);
      responseBody.appearance = safeAppearance;
    }

    await pool.query(
      `UPDATE users SET ${sets.join(', ')} WHERE discord_id = $1`,
      values
    );
    res.json(responseBody);
  } catch (err) {
    console.error('[auth] PATCH /me failed:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

module.exports = router;
