// server/routes/affix-pools.js
//
// Editable "which affixes can roll on this item type" pools (Admin
// Panel -> Formulas -> Affix Pools by Item Type), backed by Postgres.
// Same shape/pattern as server/routes/formulas.js, just storing a
// JSONB array of affix names per item type instead of an object of
// numeric params.
//
// GET   /api/affix-pools          -> public (optionalSiteAccess)
//                                     the Craft form needs this for
//                                     every logged-in user, not just
//                                     admins.
// PUT   /api/affix-pools          -> admin only, upserts one or more
//                                     item types' pools (full
//                                     replacement per type, not a merge
//                                     - the admin UI always sends the
//                                     complete checked list for a type).
// POST  /api/affix-pools/reset    -> admin only, resets one item type
//                                     (body: { itemType }) or all of
//                                     them (no body) to the built-in
//                                     defaults.
//
// Only overrides are ever stored - an item type with no row in
// affix_pool_overrides simply falls back to DEFAULT_AFFIX_POOLS, so
// GET always returns a complete object even right after a reset.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, optionalSiteAccess } = require('../middleware/auth');
const { DEFAULT_AFFIX_POOLS, ALL_TOGGLEABLE_AFFIXES } = require('../default-affix-pools');

const VALID_ITEM_TYPES = new Set(Object.keys(DEFAULT_AFFIX_POOLS));
const VALID_AFFIX_NAMES = new Set(ALL_TOGGLEABLE_AFFIXES);

function rowsToOverrideMap(rows) {
  const map = {};
  rows.forEach(r => { map[r.item_type] = r.pool; });
  return map;
}

// GET /api/affix-pools
router.get('/', optionalSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT item_type, pool FROM affix_pool_overrides');
    const overrides = rowsToOverrideMap(rows);
    const merged = {};
    for (const itemType of Object.keys(DEFAULT_AFFIX_POOLS)) {
      merged[itemType] = overrides[itemType] || DEFAULT_AFFIX_POOLS[itemType];
    }
    res.json({ pools: merged, allAffixes: ALL_TOGGLEABLE_AFFIXES });
  } catch (err) {
    console.error('[affix-pools] GET failed:', err);
    res.status(500).json({ error: 'Failed to load affix pools.' });
  }
});

// PUT /api/affix-pools - admin only
// Body: { [itemType]: string[], ... } - each array REPLACES that item
// type's pool entirely (not merged), and must only contain names from
// ALL_TOGGLEABLE_AFFIXES.
router.put('/', requireAdmin, async (req, res) => {
  const body = req.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Expected a JSON object of itemType -> affix name array.' });
  }

  const entries = Object.entries(body);
  for (const [itemType, list] of entries) {
    if (!VALID_ITEM_TYPES.has(itemType)) {
      return res.status(400).json({ error: `Unknown item type "${itemType}".` });
    }
    if (!Array.isArray(list)) {
      return res.status(400).json({ error: `Pool for "${itemType}" must be an array of affix names.` });
    }
    for (const name of list) {
      if (typeof name !== 'string' || !VALID_AFFIX_NAMES.has(name)) {
        return res.status(400).json({ error: `Unknown affix name "${name}" for "${itemType}".` });
      }
    }
  }

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[affix-pools] PUT failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');
    for (const [itemType, list] of entries) {
      // De-dupe and drop empty strings, but otherwise store exactly the
      // list the admin UI sent (full replacement, not a merge - a
      // deliberately UNCHECKED box means "not in this item type's pool
      // anymore", so merging with the old list would make unchecking
      // impossible to save).
      const cleaned = Array.from(new Set(list.filter(n => n)));
      await client.query(
        `INSERT INTO affix_pool_overrides (item_type, pool, updated_at) VALUES ($1, $2::jsonb, now())
         ON CONFLICT (item_type) DO UPDATE SET pool = $2::jsonb, updated_at = now()`,
        [itemType, JSON.stringify(cleaned)]
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[affix-pools] PUT failed:', err);
    res.status(500).json({ error: 'Failed to save affix pools.' });
  } finally {
    client.release();
  }
});

// POST /api/affix-pools/reset - admin only
// Body: { itemType?: string } - resets just that item type if given,
// otherwise clears every override (full reset to defaults).
router.post('/reset', requireAdmin, async (req, res) => {
  const { itemType } = req.body || {};

  try {
    if (itemType) {
      if (!VALID_ITEM_TYPES.has(itemType)) {
        return res.status(400).json({ error: `Unknown item type "${itemType}".` });
      }
      await pool.query('DELETE FROM affix_pool_overrides WHERE item_type = $1', [itemType]);
    } else {
      await pool.query('DELETE FROM affix_pool_overrides');
    }
    res.json({ ok: true, pools: DEFAULT_AFFIX_POOLS });
  } catch (err) {
    console.error('[affix-pools] reset failed:', err);
    res.status(500).json({ error: 'Failed to reset affix pools.' });
  }
});

module.exports = router;
