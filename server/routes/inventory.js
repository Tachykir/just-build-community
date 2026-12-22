// server/routes/inventory.js
//
// The player's Inventory: styles won on spins (new ones and duplicates)
// and styles from codes land here instead of unlocking straight away.
//
// GET  /api/inventory              -> { items, praise, spins, tiers }
// POST /api/inventory/:id/use      -> applies the style to the account
//                                     (Options -> Appearance) and removes
//                                     it from the Inventory. Refused when
//                                     the account already has it.
// POST /api/inventory/:id/salvage  -> removes it for that tier's duplicate
//                                     Praise (Admin -> Site -> Spins).
//
// A style offered in an open Marketplace listing can't be used or
// salvaged until the listing is cancelled (server/routes/market.js).
//
// Gifts: styles sent to another player, who accepts or declines.
// GET  /api/inventory/gifts/pending -> { count } of gifts waiting for me
//                                      (the red dot on the menu)
// POST /api/inventory/gifts         -> body { to: discordId, itemIds, note }
//                                      The styles stay here marked with
//                                      gift_id until the gift is closed.
// POST /api/inventory/gifts/:id/accept   -> recipient: styles move over
// POST /api/inventory/gifts/:id/decline  -> recipient: back to the sender
// POST /api/inventory/gifts/:id/cancel   -> sender: back to the sender

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireSiteAccess } = require('../middleware/auth');
const { loadSpinSettings, duplicatePraiseFor, tierList, CODE_ONLY_TIER, LEGACY_CODE_ONLY_PACKS } = require('../lib/spin-settings');
const { styleLabel, ownsStyle, applyStyle } = require('../lib/inventory');
const { resolveDisplayName } = require('../lib/display-name');
const { isAdminDiscordId } = require('../middleware/auth');

const GIFT_LIMITS = { itemsPerGift: 20, pendingPerSender: 10, noteLength: 140 };

function tierOf(settings, key) {
  if (Object.prototype.hasOwnProperty.call(LEGACY_CODE_ONLY_PACKS, key)) return CODE_ONLY_TIER;
  return (settings.packTiers && settings.packTiers[key]) || null;
}

function itemView(row, settings, user) {
  const tier = tierOf(settings, row.item_key);
  return {
    id: String(row.id),
    type: row.item_type,
    key: row.item_key,
    label: styleLabel(row.item_key),
    tier,
    source: row.source,
    createdAt: row.created_at,
    listingId: row.listing_id ? String(row.listing_id) : null,
    giftId: row.gift_id ? String(row.gift_id) : null,
    owned: ownsStyle(user, row.item_key),
    salvagePraise: duplicatePraiseFor(settings, tier)
  };
}

// Pending gifts to and from a player, with their styles.
async function pendingGifts(db, discordId, settings) {
  const { rows } = await db.query(
    `SELECT g.*, s.username AS s_username, s.display_name AS s_display_name,
            r.username AS r_username, r.display_name AS r_display_name,
            COALESCE(array_agg(i.item_key ORDER BY i.id) FILTER (WHERE i.id IS NOT NULL), '{}') AS keys
       FROM gifts g
       JOIN users s ON s.discord_id = g.sender_id
       JOIN users r ON r.discord_id = g.recipient_id
       LEFT JOIN user_inventory i ON i.gift_id = g.id
      WHERE g.status = 'pending' AND (g.sender_id = $1 OR g.recipient_id = $1)
      GROUP BY g.id, s.username, s.display_name, r.username, r.display_name
      ORDER BY g.created_at DESC`,
    [discordId]
  );
  const view = (g) => ({
    id: String(g.id),
    from: { id: g.sender_id, name: resolveDisplayName(g.s_display_name, g.s_username) },
    to: { id: g.recipient_id, name: resolveDisplayName(g.r_display_name, g.r_username) },
    note: g.note || '',
    createdAt: g.created_at,
    styles: g.keys.map((key) => ({ key, label: styleLabel(key), tier: tierOf(settings, key) }))
  });
  return {
    incoming: rows.filter((g) => g.recipient_id === discordId).map(view),
    outgoing: rows.filter((g) => g.sender_id === discordId).map(view)
  };
}

router.get('/', requireSiteAccess, async (req, res) => {
  try {
    const [{ rows: items }, { rows: users }, settings] = await Promise.all([
      pool.query('SELECT * FROM user_inventory WHERE discord_id = $1 ORDER BY created_at DESC, id DESC', [req.discordId]),
      pool.query('SELECT praise, spins, cosmetics, has_bloodweb FROM users WHERE discord_id = $1', [req.discordId]),
      loadSpinSettings(pool)
    ]);
    const user = users[0] || { praise: 0, spins: 0, cosmetics: [] };
    const gifts = await pendingGifts(pool, req.discordId, settings);
    res.json({
      items: items.map((r) => itemView(r, settings, user)),
      gifts,
      praise: user.praise || 0,
      spins: user.spins || 0,
      tiers: tierList(),
      giftLimits: GIFT_LIMITS
    });
  } catch (err) {
    console.error('[inventory] GET / failed:', err);
    res.status(500).json({ error: 'Could not load your inventory.' });
  }
});

// Locks the item and its owner's row; returns { item, user } or sends
// the error itself and returns null.
async function lockOwnItem(client, req, res) {
  const id = String(req.params.id || '');
  if (!/^\d{1,18}$/.test(id)) { res.status(400).json({ error: 'Unknown item.' }); return null; }
  const { rows: users } = await client.query(
    'SELECT praise, spins, cosmetics, has_bloodweb FROM users WHERE discord_id = $1 FOR UPDATE',
    [req.discordId]
  );
  const { rows } = await client.query(
    'SELECT * FROM user_inventory WHERE id = $1 AND discord_id = $2 FOR UPDATE',
    [id, req.discordId]
  );
  if (!rows.length || !users.length) { res.status(404).json({ error: 'That item is not in your inventory.' }); return null; }
  if (rows[0].listing_id) {
    res.status(409).json({ error: 'This item is listed on the Marketplace - cancel the listing first.' });
    return null;
  }
  if (rows[0].gift_id) {
    res.status(409).json({ error: 'This item is in a pending gift - cancel the gift first.' });
    return null;
  }
  return { item: rows[0], user: users[0] };
}

async function withClient(res, label, fn) {
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error(`[inventory] ${label}: no DB connection:`, err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }
  try {
    await client.query('BEGIN');
    const done = await fn(client);
    if (done === null) await client.query('ROLLBACK');
    else await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(`[inventory] ${label} failed:`, err);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong - try again.' });
  } finally {
    client.release();
  }
}

router.post('/:id/use', requireSiteAccess, (req, res) => withClient(res, 'use', async (client) => {
  const locked = await lockOwnItem(client, req, res);
  if (!locked) return null;
  const { item, user } = locked;
  if (ownsStyle(user, item.item_key)) {
    res.status(409).json({ error: `You already have ${styleLabel(item.item_key)}. Trade it on the Marketplace or salvage it for Praise.` });
    return null;
  }
  await applyStyle(client, req.discordId, item.item_key);
  await client.query('DELETE FROM user_inventory WHERE id = $1', [item.id]);
  res.json({ ok: true, key: item.item_key, label: styleLabel(item.item_key), grants: item.item_key === 'bloodweb' ? 'bloodweb' : `cosmetic:${item.item_key}` });
  return true;
}));

router.post('/:id/salvage', requireSiteAccess, (req, res) => withClient(res, 'salvage', async (client) => {
  const settings = await loadSpinSettings(pool);
  const locked = await lockOwnItem(client, req, res);
  if (!locked) return null;
  const { item } = locked;
  const praise = duplicatePraiseFor(settings, tierOf(settings, item.item_key));
  await client.query('DELETE FROM user_inventory WHERE id = $1', [item.id]);
  const { rows } = await client.query(
    'UPDATE users SET praise = praise + $2 WHERE discord_id = $1 RETURNING praise',
    [req.discordId, praise]
  );
  res.json({ ok: true, praiseAdded: praise, praise: rows[0].praise });
  return true;
}));

// ---------------- GIFTS ----------------
router.get('/gifts/pending', requireSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT count(*)::int AS n FROM gifts WHERE recipient_id = $1 AND status = 'pending'",
      [req.discordId]
    );
    res.json({ count: rows[0].n });
  } catch (err) {
    console.error('[inventory] GET /gifts/pending failed:', err);
    res.status(500).json({ error: 'Could not load gifts.' });
  }
});

router.post('/gifts', requireSiteAccess, (req, res) => withClient(res, 'gift', async (client) => {
  const body = req.body || {};
  const to = String(body.to || '');
  const itemIds = Array.isArray(body.itemIds) ? body.itemIds.map(String) : [];
  const note = String(body.note || '').trim();
  const fail = (code, error) => { res.status(code).json({ error }); return null; };
  if (!/^\d{5,25}$/.test(to)) return fail(400, 'Pick who gets the gift.');
  if (to === req.discordId) return fail(400, 'You can\'t send a gift to yourself.');
  if (!itemIds.length) return fail(400, 'Pick at least one style.');
  if (itemIds.length > GIFT_LIMITS.itemsPerGift) return fail(400, `At most ${GIFT_LIMITS.itemsPerGift} styles in one gift.`);
  if (itemIds.some((id) => !/^\d{1,18}$/.test(id)) || new Set(itemIds).size !== itemIds.length) return fail(400, 'Unknown item.');
  if (note.length > GIFT_LIMITS.noteLength) return fail(400, `The note can be at most ${GIFT_LIMITS.noteLength} characters.`);
  const { rows: rec } = await client.query('SELECT discord_id, has_access FROM users WHERE discord_id = $1', [to]);
  if (!rec.length) return fail(404, 'That player was not found.');
  if (!rec[0].has_access && !isAdminDiscordId(to)) return fail(409, 'That player has no site access yet, so they have no Inventory.');
  // Lock the sender's row first: two gifts sent at once are counted one after the other.
  await client.query('SELECT 1 FROM users WHERE discord_id = $1 FOR UPDATE', [req.discordId]);
  const { rows: open } = await client.query(
    "SELECT count(*)::int AS n FROM gifts WHERE sender_id = $1 AND status = 'pending'",
    [req.discordId]
  );
  if (open[0].n >= GIFT_LIMITS.pendingPerSender) return fail(409, `You already have ${GIFT_LIMITS.pendingPerSender} gifts waiting - wait for them or cancel one.`);
  const { rows: items } = await client.query(
    'SELECT id, item_key, listing_id, gift_id FROM user_inventory WHERE discord_id = $1 AND id = ANY($2::bigint[]) FOR UPDATE',
    [req.discordId, itemIds]
  );
  if (items.length !== itemIds.length) return fail(404, 'One of those styles is no longer in your inventory.');
  if (items.some((i) => i.listing_id)) return fail(409, 'One of those styles is listed on the Marketplace.');
  if (items.some((i) => i.gift_id)) return fail(409, 'One of those styles is already in a pending gift.');
  const { rows: g } = await client.query(
    'INSERT INTO gifts (sender_id, recipient_id, note) VALUES ($1, $2, $3) RETURNING id',
    [req.discordId, to, note]
  );
  await client.query('UPDATE user_inventory SET gift_id = $1 WHERE id = ANY($2::bigint[])', [g[0].id, items.map((i) => i.id)]);
  res.json({ ok: true, id: String(g[0].id), count: items.length });
  return true;
}));

// Locks a pending gift the caller may close ('recipient' or 'sender').
async function lockGift(client, req, res, role) {
  const id = String(req.params.id || '');
  if (!/^\d{1,18}$/.test(id)) { res.status(400).json({ error: 'Unknown gift.' }); return null; }
  const { rows } = await client.query('SELECT * FROM gifts WHERE id = $1 FOR UPDATE', [id]);
  const g = rows[0];
  const mine = g && (role === 'recipient' ? g.recipient_id : g.sender_id) === req.discordId;
  if (!g || !mine) { res.status(404).json({ error: 'That gift was not found.' }); return null; }
  if (g.status !== 'pending') { res.status(409).json({ error: 'That gift is no longer waiting.' }); return null; }
  return g;
}

router.post('/gifts/:id/accept', requireSiteAccess, (req, res) => withClient(res, 'gift accept', async (client) => {
  const g = await lockGift(client, req, res, 'recipient');
  if (!g) return null;
  const { rows } = await client.query(
    `UPDATE user_inventory SET discord_id = $1, gift_id = NULL, source = 'gift', source_ref = $2, created_at = now()
      WHERE gift_id = $3 RETURNING item_key`,
    [req.discordId, g.sender_id, g.id]
  );
  await client.query("UPDATE gifts SET status = 'accepted', closed_at = now() WHERE id = $1", [g.id]);
  res.json({ ok: true, count: rows.length, labels: rows.map((r) => styleLabel(r.item_key)) });
  return true;
}));

function closeGift(role, status) {
  return (req, res) => withClient(res, `gift ${status}`, async (client) => {
    const g = await lockGift(client, req, res, role);
    if (!g) return null;
    await client.query('UPDATE user_inventory SET gift_id = NULL WHERE gift_id = $1', [g.id]);
    await client.query('UPDATE gifts SET status = $2, closed_at = now() WHERE id = $1', [g.id, status]);
    res.json({ ok: true });
    return true;
  });
}
router.post('/gifts/:id/decline', requireSiteAccess, closeGift('recipient', 'declined'));
router.post('/gifts/:id/cancel', requireSiteAccess, closeGift('sender', 'cancelled'));

module.exports = router;
module.exports.tierOf = tierOf;
