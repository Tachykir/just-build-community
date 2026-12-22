// server/routes/spins.js
//
// Cosmetic spins, paid out with weekly Trophies (server/lib/leaderboard.js).
//
// GET  /api/spins          -> requires site access. { spins, pool: [{ key, label, tier }],
//                             tiers: [{ key, label, color }] (tiers that
//                             can come up), duplicatePraiseByTier, praisePrizes,
//                             spinPrizes, recentWins: the player's
//                             last 10 spins that paid something }
//                             pool gives the strips real cards.
// GET  /api/spins/tiers    -> public. { tiers, packTiers } so Options ->
//                             Appearance can group the packs by tier.
// POST /api/spins/spin     -> requires site access. body { count: 1-3 }
//                             (default 1); `results` holds one entry per
//                             spin, the first also at the top level.
//                             Each spin is drawn in
//                             two draws: a tier (Common / Rare / Epic /
//                             Legendary / Mythic, each with its own
//                             chance), then which pack of that tier,
//                             weighted per pack (Admin -> Site -> Spins).
//                             The modal shows them as two strips.
//                             Separately, each spin can pay a Praise
//                             prize (5 / 20 / 50 / 100, each with its
//                             own chance) - result 'praise' - or more
//                             Spins (1 / 2 / 3) - result 'spins'. One roll
//                             decides: pack, one prize, or nothing. A drawn
//                             pack goes to the Inventory ('win', or
//                             'duplicate' when the account already has
//                             it); a duplicate can be salvaged there for
//                             that tier's duplicate Praise.
// GET  /api/spins/settings -> admin. Chance, duplicate Praise and
// PUT  /api/spins/settings    spins per Trophy place
//                             (server/lib/spin-settings.js).
//                             Admin -> Site -> Spins.
//
// The draw happens here, never in the browser: the page only animates
// the result it is sent, so nothing a player does client-side can
// change what they get.

const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireSiteAccess, requireAdmin } = require('../middleware/auth');
const { COSMETICS } = require('../lib/cosmetics');
const { addStyle } = require('../lib/inventory');
const {
  loadSpinSettings, saveSpinSettings, parseAdminInput, toAdminView,
  winnablePacks, pickPack, totalWeight, drawOutcome, duplicatePraiseFor, PRAISE_PRIZES, SPIN_PRIZES,
  tierList, CODE_ONLY_TIER, LEGACY_CODE_ONLY_PACKS
} = require('../lib/spin-settings');

// How many past wins GET / sends for the spin modal's log.
const RECENT_WINS = 10;
// Spins one POST /spin can use (the modal's +/- stepper).
const MAX_SPINS_AT_ONCE = 3;

// Only packs with a weight above 0: the strip should not roll past a
// pack that can never land.
function spinPool(settings) {
  return winnablePacks(settings).map(p => ({ key: p.key, label: COSMETICS[p.key].label, tier: p.tier }));
}
// Tiers that can come up (chance above 0 and a pack to give), for the
// first strip's cards. The chances themselves are not sent.
function liveTiers(settings) {
  return tierList().filter(t => (settings.tierChanceBp[t.key] || 0) > 0 && winnablePacks(settings, t.key).length);
}

router.get('/', requireSiteAccess, async (req, res) => {
  try {
    const [{ rows }, settings, { rows: wins }] = await Promise.all([
      pool.query('SELECT spins FROM users WHERE discord_id = $1', [req.discordId]),
      loadSpinSettings(pool),
      // The player's last wins (anything but a loss), for the log under
      // the Spin button.
      pool.query(
        `SELECT spun_at, result, cosmetic_key, tier, praise_added, spins_added
           FROM spin_log
          WHERE discord_id = $1 AND result <> 'lose'
          ORDER BY spun_at DESC, id DESC
          LIMIT ${RECENT_WINS}`,
        [req.discordId]
      )
    ]);
    res.json({
      spins: rows.length ? rows[0].spins : 0,
      pool: spinPool(settings),
      tiers: liveTiers(settings),
      duplicatePraiseByTier: settings.duplicatePraiseByTier,
      // Prize amounts that can come up (chance > 0), for the strip's
      // Praise cards. The chances themselves are not sent.
      praisePrizes: PRAISE_PRIZES.filter(a => (settings.praiseChanceBp[a] || 0) > 0),
      // Spin prizes that can come up, for the strip's Spin cards.
      spinPrizes: SPIN_PRIZES.filter(a => ((settings.spinChanceBp || {})[a] || 0) > 0),
      recentWins: wins.map(w => ({
        at: w.spun_at,
        result: w.result,
        key: w.cosmetic_key || null,
        label: w.cosmetic_key && COSMETICS[w.cosmetic_key] ? COSMETICS[w.cosmetic_key].label : (w.cosmetic_key || null),
        tier: w.tier || null,
        praiseAdded: w.praise_added || 0,
        spinsAdded: w.spins_added || 0
      }))
    });
  } catch (err) {
    console.error('[spins] GET / failed:', err);
    res.status(500).json({ error: 'Could not load your spins.' });
  }
});

// Public: which tier each pack is in, for Options -> Appearance (shown
// to everyone, logged in or not). No chances, no weights.
router.get('/tiers', async (req, res) => {
  try {
    const settings = await loadSpinSettings(pool);
    res.set('Cache-Control', 'no-cache');
    // Bloodweb (outside the pack registry) is always in the code-only tier.
    const legacy = Object.fromEntries(Object.keys(LEGACY_CODE_ONLY_PACKS).map(k => [k, CODE_ONLY_TIER]));
    res.json({ tiers: tierList(), packTiers: { ...settings.packTiers, ...legacy } });
  } catch (err) {
    console.error('[spins] GET /tiers failed:', err);
    res.status(500).json({ error: 'Could not load tiers.' });
  }
});

router.post('/spin', requireSiteAccess, async (req, res) => {
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[spins] spin failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  // Up to MAX_SPINS_AT_ONCE spins in one go, each its own draw.
  const count = req.body && req.body.count !== undefined ? Number(req.body.count) : 1;
  if (!Number.isInteger(count) || count < 1 || count > MAX_SPINS_AT_ONCE) {
    client.release();
    return res.status(400).json({ error: `You can spin 1-${MAX_SPINS_AT_ONCE} at once.` });
  }

  try {
    // Read before BEGIN: a failed read inside the transaction would
    // abort it, and the defaults are a safe answer anyway.
    const settings = await loadSpinSettings(pool);
    await client.query('BEGIN');

    // FOR UPDATE: two clicks racing each other must not both spend the
    // last spin.
    const { rows } = await client.query(
      'SELECT spins, praise, cosmetics FROM users WHERE discord_id = $1 FOR UPDATE',
      [req.discordId]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Account not found.' });
    }
    const user = rows[0];
    if (!(user.spins >= count)) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: user.spins > 0 ? `You have only ${user.spins} spin${user.spins === 1 ? '' : 's'} left.` : 'No spins left.'
      });
    }

    // Each draw on its own, exactly as one spin would be.
    const results = [];
    let spinsNet = 0;
    let praiseNet = 0;
    for (let i = 0; i < count; i++) {
      const outcome = drawOutcome(settings, crypto.randomInt(0, 10000));
      let result = 'lose';
      let key = null;
      let praiseAdded = 0;
      let spinsAdded = 0;
      let tier = null;
      if (outcome.kind === 'praise') {
        result = 'praise';
        praiseAdded = outcome.amount;
      } else if (outcome.kind === 'spins') {
        result = 'spins';
        spinsAdded = outcome.amount;
      } else if (outcome.kind === 'pack') {
        tier = outcome.tier;
        key = pickPack(settings, tier, crypto.randomInt(0, totalWeight(settings, tier)));
        // New or duplicate, the style goes to the Inventory
        // (server/routes/inventory.js): used from there, traded on the
        // Marketplace, or salvaged for the tier's duplicate Praise.
        const owned = Array.isArray(user.cosmetics) && user.cosmetics.includes(key);
        result = owned ? 'duplicate' : 'win';
      }
      spinsNet += spinsAdded - 1;
      praiseNet += praiseAdded;

      let itemId = null;
      if (key) itemId = await addStyle(client, req.discordId, key, 'spin', null);
      await client.query(
        `INSERT INTO spin_log (discord_id, result, cosmetic_key, praise_added, tier, spins_added)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [req.discordId, result, key, praiseAdded, tier, spinsAdded]
      );
      results.push({
        result,
        tier,
        key,
        label: key ? COSMETICS[key].label : null,
        praiseAdded,
        spinsAdded,
        inventory: !!itemId,
        itemId: itemId ? String(itemId) : null,
        salvagePraise: key ? duplicatePraiseFor(settings, tier) : 0
      });
    }

    const { rows: updated } = await client.query(
      `UPDATE users
          SET spins = spins + $3,
              praise = praise + $2
        WHERE discord_id = $1
        RETURNING spins, praise`,
      [req.discordId, praiseNet, spinsNet]
    );

    await client.query('COMMIT');
    // The first draw's fields stay at the top level for single spins.
    res.json({
      ...results[0],
      results,
      praise: updated[0].praise,
      spins: updated[0].spins
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[spins] spin failed:', err);
    res.status(500).json({ error: 'Spin failed.' });
  } finally {
    client.release();
  }
});

router.get('/settings', requireAdmin, async (req, res) => {
  res.json(toAdminView(await loadSpinSettings(pool)));
});

router.put('/settings', requireAdmin, async (req, res) => {
  const parsed = parseAdminInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    await saveSpinSettings(pool, parsed.settings);
    console.log(`[spins] ${req.discordId} set spin settings to ${JSON.stringify(parsed.settings)}.`);
    res.json(toAdminView(parsed.settings));
  } catch (err) {
    console.error('[spins] saving settings failed:', err);
    res.status(500).json({ error: 'Failed to save.' });
  }
});

module.exports = router;
