// server/routes/shop.js
//
// PRAISE SHOP: spend Praise (server/routes/community-builds.js awards
// 1 per upvote received) two ways
//
// 1. Cosmetic bundles (server/lib/cosmetics.js) - the same 7 all-or-
//    nothing unlocks normally redeemed via code. An admin can only set
//    a Praise price for one of these, never invent a new one (there's
//    no theme/border/font behind a name typed into a text box).
//    Prices live as one JSON blob in site_settings (key: 'shopPrices').
//
// 2. Custom items (shop_items table) - freeform items an admin creates
//    directly, with just a name/description/price. These don't unlock
//    anything automatically; owning one just means it shows up as
//    "Owned" here and wherever else the app chooses to show it later
//    (e.g. a title, a shout-out, a manually-granted Discord role).
//    purchase_limit caps how many copies one player can buy (null =
//    no cap); the copies owned are user_shop_items.quantity.
//
// GET    /api/shop              -> requires site access. Balance +
//                                   both catalogs (cosmetics, custom
//                                   items), each with price/owned.
// POST   /api/shop/buy          -> requires site access. Body: { key }
//                                   (a cosmetic bundle key).
// POST   /api/shop/buy-item     -> requires site access. Body: { itemId }.
// POST   /api/shop/buy-spins    -> requires site access. Body: { quantity? }
//                                   (1-100, default 1). Price per spin is
//                                   Admin -> Site -> Spins (default 10).
//                                   GET / carries it as spinOffer.
// GET    /api/shop/prices       -> admin only. Cosmetic price map.
// PUT    /api/shop/prices       -> admin only. Body: { prices: { key: price|null } }.
// GET    /api/shop/items        -> admin only. Every custom item (incl. inactive).
// POST   /api/shop/items        -> admin only. Body: { name, description?, price, limit? }.
// PUT    /api/shop/items/:id    -> admin only. Body: any of { name, description, price, limit, active }.
//                                   limit: positive whole number, or null / '' for no limit.
// DELETE /api/shop/items/:id    -> admin only.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireSiteAccess, requireAdmin } = require('../middleware/auth');
const { COSMETICS, COSMETIC_KEYS, isValidCosmeticKey } = require('../lib/cosmetics');
const { loadSpinSettings, tierList, isCodeOnly, CODE_ONLY_TIER, LEGACY_CODE_ONLY_PACKS } = require('../lib/spin-settings');

const MAX_SPINS_PER_PURCHASE = 100;

const PRICES_KEY = 'shopPrices';
const MAX_PRICE = 100000;
const MAX_ITEM_NAME_LENGTH = 60;
const MAX_ITEM_DESCRIPTION_LENGTH = 200;
const MAX_ITEM_LIMIT = 1000;

async function loadPrices() {
  const { rows } = await pool.query('SELECT value FROM site_settings WHERE key = $1', [PRICES_KEY]);
  if (!rows.length) return {};
  try {
    const parsed = JSON.parse(rows[0].value);
    return (parsed && typeof parsed === 'object') ? parsed : {};
  } catch (e) {
    return {};
  }
}

async function savePrices(prices) {
  await pool.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [PRICES_KEY, JSON.stringify(prices)]
  );
}

// GET /api/shop
router.get('/', requireSiteAccess, async (req, res) => {
  try {
    const prices = await loadPrices();
    const [{ rows }, spinSettings] = await Promise.all([
      pool.query('SELECT praise, cosmetics, spins, has_bloodweb FROM users WHERE discord_id = $1', [req.discordId]),
      loadSpinSettings(pool)
    ]);
    const praise = (rows[0] && rows[0].praise) || 0;
    const spins = (rows[0] && rows[0].spins) || 0;
    const owned = new Set((rows[0] && rows[0].cosmetics) || []);

    // tier: the pack's spin tier (Admin -> Site -> Spins), which the
    // Shop groups the styles by. A pack in the Unique tier is code
    // only: listed, never for sale (price null, codeOnly true).
    // Bloodweb, outside the registry, is always one of those.
    const items = COSMETIC_KEYS.map(key => {
      const codeOnly = isCodeOnly(spinSettings, key);
      return {
        key,
        label: COSMETICS[key].label,
        tier: spinSettings.packTiers[key] || null,
        price: !codeOnly && Number.isInteger(prices[key]) ? prices[key] : null,
        codeOnly,
        owned: owned.has(key)
      };
    });
    for (const [key, label] of Object.entries(LEGACY_CODE_ONLY_PACKS)) {
      items.push({
        key, label, tier: CODE_ONLY_TIER, price: null, codeOnly: true,
        owned: !!(rows[0] && rows[0][`has_${key}`])
      });
    }

    const { rows: customRows } = await pool.query(
      `SELECT si.id, si.name, si.description, si.price, si.purchase_limit,
              COALESCE(usi.quantity, 0)::int AS quantity
         FROM shop_items si
         LEFT JOIN user_shop_items usi ON usi.item_id = si.id AND usi.discord_id = $1
        WHERE si.active = TRUE
        ORDER BY si.created_at ASC`,
      [req.discordId]
    );
    const customItems = customRows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      price: r.price,
      // null = no limit. owned = at the limit (nothing more to buy);
      // quantity = copies this player has.
      limit: r.purchase_limit,
      quantity: r.quantity,
      owned: r.purchase_limit !== null && r.quantity >= r.purchase_limit
    }));

    res.json({
      praise,
      items,
      tiers: tierList(),
      customItems,
      // null when an admin set the price to 0 (not for sale).
      spinOffer: spinSettings.spinPrice > 0 ? { price: spinSettings.spinPrice, owned: spins } : null
    });
  } catch (err) {
    console.error('[shop] GET / failed:', err);
    res.status(500).json({ error: 'Could not load the shop.' });
  }
});

// POST /api/shop/buy
router.post('/buy', requireSiteAccess, async (req, res) => {
  const key = String((req.body && req.body.key) || '');
  if (!isValidCosmeticKey(key)) return res.status(400).json({ error: 'Unknown item.' });

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[shop] POST /buy failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');

    const [prices, spinSettings] = await Promise.all([loadPrices(), loadSpinSettings(client)]);
    const price = prices[key];
    if (isCodeOnly(spinSettings, key)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'This style is code only.' });
    }
    if (!Number.isInteger(price) || price <= 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'This item is not for sale right now.' });
    }

    const { rows } = await client.query(
      'SELECT praise, cosmetics FROM users WHERE discord_id = $1 FOR UPDATE',
      [req.discordId]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Account not found.' });
    }
    const { praise, cosmetics } = rows[0];
    if ((cosmetics || []).includes(key)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'You already own this.' });
    }
    if (praise < price) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Not enough Praise - this costs ${price}, you have ${praise}.` });
    }

    const { rows: updatedRows } = await client.query(
      `UPDATE users
          SET praise = praise - $2,
              cosmetics = array_append(cosmetics, $3)
        WHERE discord_id = $1
        RETURNING praise`,
      [req.discordId, price, key]
    );

    await client.query('COMMIT');
    res.json({ ok: true, key, praise: updatedRows[0].praise });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[shop] POST /buy failed:', err);
    res.status(500).json({ error: 'Purchase failed.' });
  } finally {
    client.release();
  }
});

// POST /api/shop/buy-item - buy a custom (admin-defined) item
router.post('/buy-item', requireSiteAccess, async (req, res) => {
  const itemId = Number(req.body && req.body.itemId);
  if (!Number.isInteger(itemId)) return res.status(400).json({ error: 'Invalid item.' });

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[shop] POST /buy-item failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');

    const { rows: itemRows } = await client.query(
      'SELECT id, price, active, purchase_limit FROM shop_items WHERE id = $1 FOR UPDATE',
      [itemId]
    );
    if (!itemRows.length || !itemRows[0].active) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'This item is not for sale right now.' });
    }
    const price = itemRows[0].price;

    const limit = itemRows[0].purchase_limit;

    // User row first: it is the lock that serialises this player's
    // purchases, so the count below can't race a second click.
    const { rows: userRows } = await client.query(
      'SELECT praise FROM users WHERE discord_id = $1 FOR UPDATE',
      [req.discordId]
    );
    if (!userRows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Account not found.' });
    }
    const { rows: ownedRows } = await client.query(
      'SELECT quantity FROM user_shop_items WHERE discord_id = $1 AND item_id = $2',
      [req.discordId, itemId]
    );
    const have = ownedRows.length ? ownedRows[0].quantity : 0;
    if (limit !== null && have >= limit) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: limit === 1 ? 'You already own this.' : `Limit reached - you can buy this ${limit} times.` });
    }
    const praise = userRows[0].praise;
    if (praise < price) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Not enough Praise - this costs ${price}, you have ${praise}.` });
    }

    const { rows: updatedRows } = await client.query(
      'UPDATE users SET praise = praise - $2 WHERE discord_id = $1 RETURNING praise',
      [req.discordId, price]
    );
    const { rows: qtyRows } = await client.query(
      `INSERT INTO user_shop_items (discord_id, item_id, quantity) VALUES ($1, $2, 1)
       ON CONFLICT (discord_id, item_id)
       DO UPDATE SET quantity = user_shop_items.quantity + 1, purchased_at = now()
       RETURNING quantity`,
      [req.discordId, itemId]
    );

    await client.query('COMMIT');
    const quantity = qtyRows[0].quantity;
    res.json({ ok: true, itemId, praise: updatedRows[0].praise, quantity, owned: limit !== null && quantity >= limit });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[shop] POST /buy-item failed:', err);
    res.status(500).json({ error: 'Purchase failed.' });
  } finally {
    client.release();
  }
});

// POST /api/shop/buy-spins - Praise -> spins. Same locking as the other
// purchases: the user row is locked, so two quick clicks can't spend
// the same Praise twice.
router.post('/buy-spins', requireSiteAccess, async (req, res) => {
  const raw = req.body && req.body.quantity;
  const quantity = raw === undefined ? 1 : raw;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_SPINS_PER_PURCHASE) {
    return res.status(400).json({ error: `Quantity: 1-${MAX_SPINS_PER_PURCHASE}.` });
  }

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[shop] POST /buy-spins failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    // Read before BEGIN (same reason as in routes/spins.js): a failed
    // read inside would abort the transaction.
    const settings = await loadSpinSettings(pool);
    if (!(settings.spinPrice > 0)) {
      return res.status(404).json({ error: 'Spins are not for sale right now.' });
    }
    const cost = settings.spinPrice * quantity;

    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT praise FROM users WHERE discord_id = $1 FOR UPDATE',
      [req.discordId]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Account not found.' });
    }
    if (rows[0].praise < cost) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Not enough Praise - this costs ${cost}, you have ${rows[0].praise}.` });
    }
    const { rows: updated } = await client.query(
      `UPDATE users SET praise = praise - $2, spins = spins + $3
        WHERE discord_id = $1
        RETURNING praise, spins`,
      [req.discordId, cost, quantity]
    );
    await client.query(
      'INSERT INTO spin_purchases (discord_id, quantity, praise_spent) VALUES ($1, $2, $3)',
      [req.discordId, quantity, cost]
    );
    await client.query('COMMIT');
    res.json({ ok: true, quantity, praise: updated[0].praise, spins: updated[0].spins });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[shop] POST /buy-spins failed:', err);
    res.status(500).json({ error: 'Purchase failed.' });
  } finally {
    client.release();
  }
});

// GET /api/shop/prices - admin only, raw map for the Admin Panel -> Site form
router.get('/prices', requireAdmin, async (req, res) => {
  try {
    const prices = await loadPrices();
    res.json({ prices });
  } catch (err) {
    console.error('[shop] GET /prices failed:', err);
    res.status(500).json({ error: 'Could not load prices.' });
  }
});

// PUT /api/shop/prices - admin only
// Body: { prices: { <cosmeticKey>: <positive integer or null> } }
// Only recognized cosmetic keys are accepted; anything else is
// ignored rather than erroring, so the Admin Panel form can always
// just send its full current field set without pre-filtering.
router.put('/prices', requireAdmin, async (req, res) => {
  const incoming = (req.body && req.body.prices) || {};
  if (typeof incoming !== 'object' || Array.isArray(incoming)) {
    return res.status(400).json({ error: '"prices" must be an object.' });
  }

  const current = await loadPrices().catch(() => ({}));
  const next = { ...current };

  for (const key of COSMETIC_KEYS) {
    if (!(key in incoming)) continue;
    const value = incoming[key];
    if (value === null || value === '' || value === undefined) {
      delete next[key];
      continue;
    }
    const num = Number(value);
    if (!Number.isInteger(num) || num <= 0 || num > MAX_PRICE) {
      return res.status(400).json({ error: `Price for "${key}" must be a positive whole number up to ${MAX_PRICE}, or left blank.` });
    }
    next[key] = num;
  }

  try {
    await savePrices(next);
    res.json({ ok: true, prices: next });
  } catch (err) {
    console.error('[shop] PUT /prices failed:', err);
    res.status(500).json({ error: 'Could not save prices.' });
  }
});

// ---- Custom shop items (admin CRUD) ----

function validateItemFields(body, { requireName, requirePrice }) {
  const out = {};
  if (requireName || body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name) return { error: 'Item name is required.' };
    if (name.length > MAX_ITEM_NAME_LENGTH) return { error: `Item name must be ${MAX_ITEM_NAME_LENGTH} characters or fewer.` };
    out.name = name;
  }
  if (body.description !== undefined) {
    const description = String(body.description || '').trim();
    if (description.length > MAX_ITEM_DESCRIPTION_LENGTH) return { error: `Description must be ${MAX_ITEM_DESCRIPTION_LENGTH} characters or fewer.` };
    out.description = description;
  }
  if (requirePrice || body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isInteger(price) || price <= 0 || price > MAX_PRICE) {
      return { error: `Price must be a positive whole number up to ${MAX_PRICE}.` };
    }
    out.price = price;
  }
  if (body.limit !== undefined) {
    if (body.limit === null || body.limit === '') {
      out.purchase_limit = null;
    } else {
      const limit = Number(body.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ITEM_LIMIT) {
        return { error: `Limit must be a whole number from 1 to ${MAX_ITEM_LIMIT}, or blank for no limit.` };
      }
      out.purchase_limit = limit;
    }
  }
  if (body.active !== undefined) out.active = !!body.active;
  return { out };
}

// GET /api/shop/items - admin only, every item (including inactive ones)
router.get('/items', requireAdmin, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, description, price, purchase_limit AS "limit", active, created_at
         FROM shop_items ORDER BY created_at ASC`
    );
    res.json({ items: rows });
  } catch (err) {
    console.error('[shop] GET /items failed:', err);
    res.status(500).json({ error: 'Could not load shop items.' });
  }
});

// POST /api/shop/items - admin only. Body: { name, description?, price }
router.post('/items', requireAdmin, async (req, res) => {
  const { error, out } = validateItemFields(req.body || {}, { requireName: true, requirePrice: true });
  if (error) return res.status(400).json({ error });

  try {
    const { rows } = await pool.query(
      `INSERT INTO shop_items (name, description, price, purchase_limit)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, description, price, purchase_limit AS "limit", active, created_at`,
      [out.name, out.description || '', out.price, out.purchase_limit === undefined ? null : out.purchase_limit]
    );
    res.status(201).json({ item: rows[0] });
  } catch (err) {
    console.error('[shop] POST /items failed:', err);
    res.status(500).json({ error: 'Could not create the item.' });
  }
});

// PUT /api/shop/items/:id - admin only. Body: any of { name, description, price, active }
router.put('/items/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid item id.' });

  const { error, out } = validateItemFields(req.body || {}, { requireName: false, requirePrice: false });
  if (error) return res.status(400).json({ error });
  if (!Object.keys(out).length) return res.status(400).json({ error: 'Nothing to update.' });

  const setClauses = [];
  const values = [id];
  for (const field of ['name', 'description', 'price', 'purchase_limit', 'active']) {
    if (field in out) {
      values.push(out[field]);
      setClauses.push(`${field} = $${values.length}`);
    }
  }

  try {
    const { rows } = await pool.query(
      `UPDATE shop_items SET ${setClauses.join(', ')} WHERE id = $1
       RETURNING id, name, description, price, purchase_limit AS "limit", active, created_at`,
      values
    );
    if (!rows.length) return res.status(404).json({ error: 'Item not found.' });
    res.json({ item: rows[0] });
  } catch (err) {
    console.error('[shop] PUT /items/:id failed:', err);
    res.status(500).json({ error: 'Could not update the item.' });
  }
});

// DELETE /api/shop/items/:id - admin only. Cascades to user_shop_items
// (ownership records), see server/db.js.
router.delete('/items/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid item id.' });

  try {
    const { rows } = await pool.query('DELETE FROM shop_items WHERE id = $1 RETURNING id', [id]);
    if (!rows.length) return res.status(404).json({ error: 'Item not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[shop] DELETE /items/:id failed:', err);
    res.status(500).json({ error: 'Could not delete the item.' });
  }
});

module.exports = router;
