// server/routes/access.js
//
// Two audiences use this file:
// - Any logged-in Discord user: redeem a code to get site access.
// - Admins only: generate new codes, list existing codes.

const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, isAdminDiscordId } = require('../middleware/auth');
const bans = require('../lib/bans');
const accessCache = require('../lib/access-cache');
const { COSMETICS, isValidCosmeticKey, grantsValueFor, keyFromGrantsValue, bundleFromGrantsValue } = require('../lib/cosmetics');
const { styleKeyFromGrants, addStyle, styleLabel } = require('../lib/inventory');

// Generates a short, human-typeable code like "ALPHA-7K2M9X".
// Not cryptographically hidden - it's an invite code shared out of
// band (Discord DM, etc.), not a secret proving identity on its own.
// Prefix length is capped generously (not the original 10) so longer,
// deliberately-chosen prefixes like ALPHACOSMETIC/BETACOSMETIC come
// through whole instead of getting truncated.
function generateCode(type) {
  const prefix = (type || 'code')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 20) || 'CODE';
  const suffix = crypto.randomBytes(5).toString('hex').toUpperCase().slice(0, 8);
  return `${prefix}-${suffix}`;
}

// POST /api/access/redeem - body: { code: string }
// Requires a logged-in Discord session (req.discordId), but NOT
// existing access - this is exactly how someone goes from "logged in,
// no access" to "logged in, has access".
router.post('/redeem', async (req, res) => {
  if (!req.discordId) {
    return res.status(401).json({ error: 'Log in with Discord first.' });
  }

  const { code } = req.body || {};
  if (typeof code !== 'string' || !code.trim()) {
    return res.status(400).json({ error: 'Enter a code.' });
  }
  const normalized = code.trim().toUpperCase();

  const client = await pool.connect().catch(() => null);
  if (!client) {
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      'SELECT code, grants, expires_at, redeemed_by, max_uses, use_count FROM access_codes WHERE code = $1 FOR UPDATE',
      [normalized]
    );

    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'That code doesn\'t exist.' });
    }

    const row = rows[0];
    const maxUses = Math.max(1, Number(row.max_uses) || 1);

    // One use per player, whatever the code's number of uses.
    const { rows: mine } = await client.query(
      'SELECT 1 FROM access_code_uses WHERE code = $1 AND discord_id = $2',
      [normalized, req.discordId]
    );
    if (mine.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'You have already redeemed this code.' });
    }

    if ((Number(row.use_count) || 0) >= maxUses) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: maxUses > 1 ? 'That code has no uses left.' : 'That code has already been used.'
      });
    }

    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      await client.query('ROLLBACK');
      return res.status(410).json({ error: 'That code has expired.' });
    }

    // Styles (cosmetic packs, Bloodweb) go to the Inventory, even one
    // the account already has: it can be traded on the Marketplace or
    // used later. Site access and PLUS still apply at once, and a code
    // for something the account already has is not used up.
    const styleKey = styleKeyFromGrants(row.grants);
    const spinsGrant = /^spins:(\d+)$/.exec(row.grants || '');
    // A bundle (Supporter) applies all its packs at once; a code for
    // packs the account already has every one of is not used up.
    const bundle = bundleFromGrantsValue(row.grants);
    let bundleMissing = null;
    if (bundle) {
      const { rows: userRows } = await client.query(
        'SELECT cosmetics FROM users WHERE discord_id = $1',
        [req.discordId]
      );
      const have = (userRows[0] && userRows[0].cosmetics) || [];
      bundleMissing = bundle.keys.filter(k => !have.includes(k));
      if (!bundleMissing.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: `You already have all the ${bundle.label}, so this code was not used. Save it for someone else.`
        });
      }
    }
    if (!styleKey && !spinsGrant && !bundle) {
      const { rows: userRows } = await client.query(
        'SELECT has_access, has_battle_sims FROM users WHERE discord_id = $1',
        [req.discordId]
      );
      const user = userRows[0] || {};
      const owned = row.grants === 'battlesims' ? !!user.has_battle_sims : !!user.has_access;
      if (owned) {
        await client.query('ROLLBACK');
        const what = row.grants === 'battlesims' ? 'Battle Simulations PLUS' : 'site access';
        return res.status(409).json({
          error: `You already have ${what}, so this code was not used. Save it for someone else.`
        });
      }
    }

    await client.query(
      'INSERT INTO access_code_uses (code, discord_id) VALUES ($1, $2)',
      [normalized, req.discordId]
    );
    await client.query(
      `UPDATE access_codes
          SET use_count = use_count + 1,
              redeemed_by = COALESCE(redeemed_by, $1),
              redeemed_at = COALESCE(redeemed_at, now())
        WHERE code = $2`,
      [req.discordId, normalized]
    );

    if (spinsGrant) {
      const n = Number(spinsGrant[1]);
      const { rows: bal } = await client.query(
        'UPDATE users SET spins = spins + $2 WHERE discord_id = $1 RETURNING spins',
        [req.discordId, n]
      );
      await client.query('COMMIT');
      return res.json({ ok: true, grants: row.grants, spinsAdded: n, spins: bal[0].spins });
    }

    if (bundle) {
      for (const k of bundleMissing) {
        await client.query(
          `UPDATE users SET cosmetics = array_append(cosmetics, $2)
            WHERE discord_id = $1 AND NOT ($2 = ANY(cosmetics))`,
          [req.discordId, k]
        );
      }
      await client.query('COMMIT');
      return res.json({
        ok: true, grants: row.grants, bundle: bundle.key, label: bundle.label,
        unlocked: bundleMissing.map(k => ({ key: k, label: COSMETICS[k].label }))
      });
    }

    if (styleKey) {
      const itemId = await addStyle(client, req.discordId, styleKey, 'code', normalized);
      await client.query('COMMIT');
      return res.json({ ok: true, grants: row.grants, inventory: true, itemId, key: styleKey, label: styleLabel(styleKey) });
    }

    // - 'access'     -> users.has_access
    // - 'battlesims' -> users.has_battle_sims (gates a whole tab)
    const column = row.grants === 'battlesims' ? 'has_battle_sims' : 'has_access';
    await client.query(
      `UPDATE users SET ${column} = TRUE WHERE discord_id = $1`,
      [req.discordId]
    );

    await client.query('COMMIT');
    accessCache.invalidate(req.discordId);
    res.json({ ok: true, grants: row.grants });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[access] redeem failed:', err);
    res.status(500).json({ error: 'Failed to redeem code.' });
  } finally {
    client.release();
  }
});

// ---- Admin-only below ----

// POST /api/access/codes - body: { count?: number, expiresAt?: ISO string, grants?: 'access' | 'bloodweb' | 'battlesims' | 'cosmetic:<key>' }
// Generates one or more new single-use codes (count defaults to 1, max 100
// per request). The code's prefix always reflects what it grants, so it's
// visually unmistakable in Discord:
//   'access'          -> ACCESS-XXXXXXXX
//   'bloodweb'         -> BLOODWEB-XXXXXXXX
//   'battlesims'        -> PLUS-XXXXXXXX
//   'cosmetic:<key>'   -> <that cosmetic's codePrefix>-XXXXXXXX
//   'bundle:<key>'     -> <that bundle's codePrefix>-XXXXXXXX (SUPPORTER-...)
router.post('/codes', requireAdmin, async (req, res) => {
  const { count, expiresAt, grants, uses, spins } = req.body || {};

  // How many players can redeem each code (each only once).
  let maxUses = 1;
  if (uses !== undefined && uses !== null && uses !== '') {
    const parsedUses = Number(uses);
    if (!Number.isInteger(parsedUses) || parsedUses < 1 || parsedUses > 10000) {
      return res.status(400).json({ error: 'Uses must be an integer between 1 and 10000.' });
    }
    maxUses = parsedUses;
  }

  let codeCount = 1;
  if (count !== undefined) {
    const parsedCount = Number(count);
    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 100) {
      return res.status(400).json({ error: 'Count must be an integer between 1 and 100.' });
    }
    codeCount = parsedCount;
  }

  let expiresAtValue = null;
  if (expiresAt) {
    const parsed = new Date(expiresAt);
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ error: 'Invalid expiresAt date.' });
    }
    expiresAtValue = parsed.toISOString();
  }

  const cosmeticKey = keyFromGrantsValue(grants);
  const bundle = bundleFromGrantsValue(grants);
  let codeGrants, codePrefix;
  if (cosmeticKey) {
    codeGrants = grantsValueFor(cosmeticKey);
    codePrefix = COSMETICS[cosmeticKey].codePrefix;
  } else if (bundle) {
    codeGrants = `bundle:${bundle.key}`;
    codePrefix = bundle.codePrefix;
  } else if (grants === 'bloodweb') {
    codeGrants = 'bloodweb';
    codePrefix = 'bloodweb';
  } else if (grants === 'spins') {
    // Spins: 'spins:<n>', each use adds n Spins to the balance.
    const n = Number(spins);
    if (!Number.isInteger(n) || n < 1 || n > 1000) {
      return res.status(400).json({ error: 'Spins per use must be an integer between 1 and 1000.' });
    }
    codeGrants = `spins:${n}`;
    codePrefix = 'spins';
  } else if (grants === 'battlesims') {
    // Internal grants value stays 'battlesims' everywhere (DB column,
    // session flag, search rules) - only the code text itself uses the
    // shorter player-facing "PLUS" branding, per the requested
    // PLUS-XXXXXX format.
    codeGrants = 'battlesims';
    codePrefix = 'plus';
  } else {
    codeGrants = 'access';
    codePrefix = 'access';
  }

  try {
    const codes = [];
    for (let i = 0; i < codeCount; i++) {
      const code = generateCode(codePrefix);
      await pool.query(
        'INSERT INTO access_codes (code, type, grants, expires_at, generated_by, max_uses) VALUES ($1, $2, $3, $4, $5, $6)',
        [code, codeGrants, codeGrants, expiresAtValue, req.discordId || null, maxUses]
      );
      codes.push(code);
    }
    // Single-code requests keep the original flat shape for backward
    // compatibility; multi-code requests return a `codes` array too.
    res.json({ code: codes[0], codes, grants: codeGrants, expiresAt: expiresAtValue, maxUses });
  } catch (err) {
    console.error('[access] code generation failed:', err);
    res.status(500).json({ error: 'Failed to generate code(s).' });
  }
});

// GET /api/access/codes - lists all codes (used and unused) for the
// admin panel, newest first.
router.get('/codes', requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT ac.code, ac.type, ac.grants, ac.created_at, ac.expires_at, ac.max_uses, ac.use_count,
             ac.redeemed_by, ac.redeemed_at, u.username AS redeemed_by_username,
             ac.generated_by, g.username AS generated_by_username
      FROM access_codes ac
      LEFT JOIN users u ON u.discord_id = ac.redeemed_by
      LEFT JOIN users g ON g.discord_id = ac.generated_by
      ORDER BY ac.created_at DESC
      LIMIT 500
    `);
    res.json(rows);
  } catch (err) {
    console.error('[access] listing codes failed:', err);
    res.status(500).json({ error: 'Failed to load codes.' });
  }
});

// DELETE /api/access/codes/:code - revoke an unused code so it can no
// longer be redeemed.
router.delete('/codes/:code', requireAdmin, async (req, res) => {
  try {
    // A code nobody used is deleted; one with uses left but already
    // used by someone is closed instead (no uses left), so who
    // redeemed it stays on record.
    let { rowCount } = await pool.query(
      'DELETE FROM access_codes WHERE code = $1 AND use_count = 0',
      [req.params.code]
    );
    if (!rowCount) {
      ({ rowCount } = await pool.query(
        'UPDATE access_codes SET max_uses = use_count WHERE code = $1 AND use_count < max_uses',
        [req.params.code]
      ));
    }
    if (!rowCount) {
      return res.status(404).json({ error: 'Code not found or already used up.' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[access] delete code failed:', err);
    res.status(500).json({ error: 'Failed to delete code.' });
  }
});

// GET /api/access/users - lists all known users for the admin panel
// (who's logged in, who has access).
router.get('/users', requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT discord_id, username, display_name, avatar, has_access, has_bloodweb, has_battle_sims, cosmetics,
             first_seen_at, last_login_at, banned, banned_at
      FROM users
      ORDER BY last_login_at DESC
      LIMIT 500
    `);
    res.json(rows);
  } catch (err) {
    console.error('[access] listing users failed:', err);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

// POST /api/access/users/:discordId/ban   -> ban (Access Revoked page)
// POST /api/access/users/:discordId/unban -> lift it
// See server/lib/bans.js. Admin accounts can't be banned.
router.post('/users/:discordId/:action(ban|unban)', requireAdmin, async (req, res) => {
  const { discordId, action } = req.params;
  const ban = action === 'ban';
  if (ban && isAdminDiscordId(discordId)) {
    return res.status(400).json({ error: 'Admins cannot be banned.' });
  }
  try {
    const { rowCount } = await pool.query(
      `UPDATE users SET banned = $2, banned_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE discord_id = $1`,
      [discordId, ban]
    );
    if (!rowCount) return res.status(404).json({ error: 'No such user.' });
    bans.setBanned(discordId, ban);
    accessCache.invalidate(discordId);
    if (ban) require('../lib/chat-hub').disconnectUser(discordId);
    console.log(`[access] ${req.discordId} ${ban ? 'banned' : 'unbanned'} ${discordId}.`);
    res.json({ ok: true, banned: ban });
  } catch (err) {
    console.error(`[access] ${action} failed:`, err);
    res.status(500).json({ error: `Failed to ${action} user.` });
  }
});

// POST /api/access/users/:discordId/revoke - manually revoke a user's
// access without touching the code they used.
router.post('/users/:discordId/revoke', requireAdmin, async (req, res) => {
  try {
    await pool.query(
      'UPDATE users SET has_access = FALSE WHERE discord_id = $1',
      [req.params.discordId]
    );
    accessCache.invalidate(req.params.discordId);
    res.json({ ok: true });
  } catch (err) {
    console.error('[access] revoke failed:', err);
    res.status(500).json({ error: 'Failed to revoke access.' });
  }
});

// POST /api/access/revoke-all - bulk version of the single-user revoke
// above: sets has_access = FALSE for every known user in one shot.
// Meant as a panic button (Admin Panel -> Site tab) for shutting the
// site down to everyone at once without generating/deleting codes one
// by one. Admin accounts are unaffected in practice regardless of this
// flag, since requireSiteAccess always lets admins through - this just
// keeps their DB row consistent with everyone else's.
// POST /api/access/users/:discordId/grant - body: { grants }
// Gives one account what a code would give, without a code: the same
// 'access' | 'bloodweb' | 'battlesims' | 'cosmetic:<key>' values the
// Generate form uses, flipping the same column redeem flips. Only for
// accounts that already exist (they have logged in with Discord at
// least once); there is no row to grant to before that.
router.post('/users/:discordId/grant', requireAdmin, async (req, res) => {
  const { discordId } = req.params;
  const grants = String((req.body && req.body.grants) || '');
  const cosmeticKey = keyFromGrantsValue(grants);
  const bundle = bundleFromGrantsValue(grants);
  if (!cosmeticKey && !bundle && !['access', 'bloodweb', 'battlesims'].includes(grants)) {
    return res.status(400).json({ error: 'Unknown grant.' });
  }

  try {
    let result;
    if (bundle) {
      // Every pack of the bundle the account is missing; a no-op (409
      // below) when it already has them all.
      result = await pool.query(
        `UPDATE users
            SET cosmetics = cosmetics || ARRAY(SELECT k FROM unnest($2::text[]) AS k WHERE NOT (k = ANY(cosmetics)))
          WHERE discord_id = $1 AND NOT ($2::text[] <@ cosmetics)
          RETURNING discord_id`,
        [discordId, bundle.keys]
      );
    } else if (cosmeticKey) {
      // Guarded like redeem, so granting a pack twice cannot duplicate it.
      result = await pool.query(
        `UPDATE users
            SET cosmetics = array_append(cosmetics, $2)
          WHERE discord_id = $1 AND NOT ($2 = ANY(cosmetics))
          RETURNING discord_id`,
        [discordId, cosmeticKey]
      );
    } else {
      const column = grants === 'bloodweb' ? 'has_bloodweb'
        : grants === 'battlesims' ? 'has_battle_sims'
        : 'has_access';
      result = await pool.query(
        `UPDATE users SET ${column} = TRUE WHERE discord_id = $1 AND NOT ${column} RETURNING discord_id`,
        [discordId]
      );
    }

    if (!result.rowCount) {
      // Either no such account, or it already has this.
      const { rowCount: exists } = await pool.query('SELECT 1 FROM users WHERE discord_id = $1', [discordId]);
      if (!exists) return res.status(404).json({ error: 'No account with that Discord ID. They need to log in once first.' });
      return res.status(409).json({ error: 'They already have that.' });
    }

    accessCache.invalidate(discordId);
    res.json({ ok: true, grants });
  } catch (err) {
    console.error('[access] grant failed:', err);
    res.status(500).json({ error: 'Failed to grant.' });
  }
});

// Cosmetic spins by hand (server/routes/spins.js), on top of what
// weekly Trophies pay. Added to the balance, never set, so a grant can
// not wipe spins a player already has.
const MAX_SPIN_GRANT = 1000;
function parseSpinAmount(body) {
  const n = Number(body && body.amount);
  return Number.isInteger(n) && n >= 1 && n <= MAX_SPIN_GRANT ? n : null;
}

// POST /api/access/users/:discordId/spins - body: { amount }
router.post('/users/:discordId/spins', requireAdmin, async (req, res) => {
  const amount = parseSpinAmount(req.body);
  if (!amount) return res.status(400).json({ error: `Amount must be 1-${MAX_SPIN_GRANT}.` });
  try {
    const { rows } = await pool.query(
      'UPDATE users SET spins = spins + $2 WHERE discord_id = $1 RETURNING spins',
      [req.params.discordId, amount]
    );
    if (!rows.length) return res.status(404).json({ error: 'No account with that Discord ID. They need to log in once first.' });
    console.log(`[access] ${req.discordId} granted ${amount} spins to ${req.params.discordId}.`);
    res.json({ ok: true, amount, spins: rows[0].spins });
  } catch (err) {
    console.error('[access] spin grant failed:', err);
    res.status(500).json({ error: 'Failed to grant spins.' });
  }
});

// POST /api/access/spins-all - body: { amount }. Every existing
// account; players without site access keep them until they get it.
router.post('/spins-all', requireAdmin, async (req, res) => {
  const amount = parseSpinAmount(req.body);
  if (!amount) return res.status(400).json({ error: `Amount must be 1-${MAX_SPIN_GRANT}.` });
  try {
    const { rowCount } = await pool.query('UPDATE users SET spins = spins + $1', [amount]);
    console.log(`[access] ${req.discordId} granted ${amount} spins to all ${rowCount} accounts.`);
    res.json({ ok: true, amount, affected: rowCount });
  } catch (err) {
    console.error('[access] spins-all failed:', err);
    res.status(500).json({ error: 'Failed to grant spins.' });
  }
});

router.post('/revoke-all', requireAdmin, async (req, res) => {
  try {
    const { rowCount } = await pool.query('UPDATE users SET has_access = FALSE');
    accessCache.clear();
    res.json({ ok: true, affected: rowCount });
  } catch (err) {
    console.error('[access] revoke-all failed:', err);
    res.status(500).json({ error: 'Failed to revoke all access.' });
  }
});

// POST /api/access/grant-all - bulk opposite of revoke-all: sets
// has_access = TRUE for every known user in one shot. Note this only
// affects accounts that have already logged in at least once (i.e.
// already have a row in `users`) - it does not touch the
// requireInviteCode setting itself, so if that's on, brand new
// accounts logging in AFTER this still won't get access automatically
// (see server/routes/auth.js).
router.post('/grant-all', requireAdmin, async (req, res) => {
  try {
    const { rowCount } = await pool.query('UPDATE users SET has_access = TRUE');
    accessCache.clear();
    res.json({ ok: true, affected: rowCount });
  } catch (err) {
    console.error('[access] grant-all failed:', err);
    res.status(500).json({ error: 'Failed to grant all access.' });
  }
});

// POST /api/access/users/:discordId/revoke-bloodweb - manually revoke a
// user's Bloodweb cosmetic unlock without touching the code they used.
// Bloodweb doesn't gate any static assets, so there's no cache to
// invalidate here (unlike site access above).
router.post('/users/:discordId/revoke-bloodweb', requireAdmin, async (req, res) => {
  try {
    await pool.query(
      'UPDATE users SET has_bloodweb = FALSE WHERE discord_id = $1',
      [req.params.discordId]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[access] bloodweb revoke failed:', err);
    res.status(500).json({ error: 'Failed to revoke Bloodweb.' });
  }
});

// POST /api/access/users/:discordId/revoke-battlesims - manually
// revoke a user's Battle Simulations tab unlock without touching the
// code they used. Same shape as revoke-bloodweb above.
router.post('/users/:discordId/revoke-battlesims', requireAdmin, async (req, res) => {
  try {
    await pool.query(
      'UPDATE users SET has_battle_sims = FALSE WHERE discord_id = $1',
      [req.params.discordId]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[access] battlesims revoke failed:', err);
    res.status(500).json({ error: 'Failed to revoke Battle Simulations.' });
  }
});

// POST /api/access/users/:discordId/revoke-cosmetic/:key - manually
// revoke one general-purpose cosmetic bundle (Matrix Core / Neon Sakura
// / Interstellar) without touching the code that was redeemed for it.
router.post('/users/:discordId/revoke-cosmetic/:key', requireAdmin, async (req, res) => {
  const { key } = req.params;
  if (!isValidCosmeticKey(key)) {
    return res.status(400).json({ error: 'Unknown cosmetic.' });
  }
  try {
    await pool.query(
      'UPDATE users SET cosmetics = array_remove(cosmetics, $2) WHERE discord_id = $1',
      [req.params.discordId, key]
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('[access] cosmetic revoke failed:', err);
    res.status(500).json({ error: 'Failed to revoke cosmetic.' });
  }
});

module.exports = router;
