// server/routes/catalog.js
//
// Legendary/Mythic catalog API, backed by Postgres.
//
// GET  /api/catalog        -> public (optionalSiteAccess: a logged-in
//                              account still needs site access)
// PUT  /api/catalog        -> admin only, replaces the whole catalog
//                              (mirrors the old localStorage saveCatalog())
//
// The frontend's Database editor works against one in-memory array and
// calls "save the whole thing" after every edit, so PUT-the-whole-array
// is the smallest change from the original localStorage version. It's a
// perfectly reasonable approach for a catalog of ~100 rows edited by a
// single admin at a time.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, optionalSiteAccess } = require('../middleware/auth');

function rowToItem(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    rarity: row.rarity,
    effect: row.effect,
    element: row.element,
    affixes: row.affixes || []
  };
}

// GET /api/catalog - requires confirmed site access (this app is
// closed-beta end to end, not just the admin editor).
router.get('/', optionalSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, name, type, rarity, effect, element, affixes FROM catalog_items ORDER BY rarity, type, name'
    );
    res.json(rows.map(rowToItem));
  } catch (err) {
    console.error('[catalog] GET failed:', err);
    res.status(500).json({ error: 'Failed to load catalog.' });
  }
});

// PUT /api/catalog - admin only, replaces the entire catalog atomically
// Body: array of { id, name, type, rarity, effect, element, affixes }
router.put('/', requireAdmin, async (req, res) => {
  const items = req.body;

  if (!Array.isArray(items)) {
    return res.status(400).json({ error: 'Expected a JSON array of catalog items.' });
  }

  for (const it of items) {
    if (!it || typeof it.id !== 'string' || typeof it.type !== 'string') {
      return res.status(400).json({ error: 'Each item needs at least an id and a type.' });
    }
    if (it.rarity !== 'Legendary' && it.rarity !== 'Mythic') {
      return res.status(400).json({ error: `Invalid rarity "${it.rarity}" for item "${it.id}".` });
    }
  }

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[catalog] PUT failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM catalog_items');

    for (const it of items) {
      await client.query(
        `INSERT INTO catalog_items (id, name, type, rarity, effect, element, affixes, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, now())`,
        [
          it.id,
          it.name || '',
          it.type,
          it.rarity,
          it.effect || '',
          it.element || '',
          JSON.stringify(Array.isArray(it.affixes) ? it.affixes : [])
        ]
      );
    }

    await client.query('COMMIT');
    res.json({ ok: true, count: items.length });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[catalog] PUT failed:', err);
    res.status(500).json({ error: 'Failed to save catalog.' });
  } finally {
    client.release();
  }
});

module.exports = router;
