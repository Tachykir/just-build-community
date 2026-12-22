// server/seed.js
//
// Populates the catalog_items table with the game's built-in Legendary
// and Mythic items. Safe to re-run: it only seeds when the table is
// empty, unless --force is passed.
//
// Usage (CLI, still works exactly as before):
//   node server/seed.js          (seed only if table is empty)
//   node server/seed.js --force  (wipe and reseed)
//   node server/seed.js --sync   (run the game-version catalog sync now,
//                                 add --force to rerun an applied version)
//
// Also exports seed() so server/index.js can call it automatically on
// boot (always with force:false - an empty table gets filled, a
// non-empty one is left untouched either way).

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool, ensureSchema } = require('./db');
const { VARIANTS_LIVE } = require('./variants-live');

const defaultCatalogByType = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'default-catalog.json'), 'utf8')
);

let idCounter = 0;
function generateId() {
  return 'item-' + Date.now().toString(36) + '-' + (++idCounter);
}

// Flattens { Type: [ {name, rarity, effect, element, affixes}, ... ] }
// into rows. `affixes` is the full slot list exactly as the game drops
// the item (bundle 688e, Preseason patch 2026-09-23): [fixed Health on
// Helm/Shoulders/Chest/Legs] + 4 template affixes + [Defense on armor
// slots] - the same layout getCatalogAffixSlots() expects.
function buildRows() {
  const rows = [];
  for (const type of Object.keys(defaultCatalogByType)) {
    for (const item of defaultCatalogByType[type]) {
      if (item.variant && !VARIANTS_LIVE) continue;
      rows.push({
        id: generateId(),
        name: item.name,
        type,
        rarity: item.rarity,
        effect: item.effect || '',
        element: item.element || '',
        affixes: Array.isArray(item.affixes) ? item.affixes : []
      });
    }
  }
  return rows;
}

async function seed({ force }) {
  await ensureSchema();

  const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS count FROM catalog_items');
  const existingCount = countRows[0].count;

  if (existingCount > 0 && !force) {
    console.log(`[seed] catalog_items already has ${existingCount} rows - skipping (use --force to reseed).`);
    return;
  }

  if (force) {
    await pool.query('DELETE FROM catalog_items');
    console.log('[seed] Cleared existing catalog_items.');
  }

  const rows = buildRows();
  for (const row of rows) {
    await pool.query(
      `INSERT INTO catalog_items (id, name, type, rarity, effect, element, affixes)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [row.id, row.name, row.type, row.rarity, row.effect, row.element, JSON.stringify(row.affixes)]
    );
  }

  console.log(`[seed] Inserted ${rows.length} default Legendary/Mythic items.`);
}

// ---- One-time catalog sync to a game version ----
//
// seed() only fills an EMPTY table, so live databases never pick up
// new items or reworked affixes from default-catalog.json on their own.
// syncCatalogToGame() runs once per CATALOG_GAME_SYNC_VERSION (tracked
// in site_settings) and:
//   - inserts every default item whose name is missing from the table,
//   - overwrites affixes/effect/element/rarity/type of items that
//     already exist (matched by name) with the game's current values,
//   - removes Legendary variants while they are not out on Live.
// Items that exist only in the database (admin-added) are left alone.
// Admin edits made AFTER the sync are kept, because the sync does not
// run again until the version string below changes.
const CATALOG_GAME_SYNC_VERSION = '2026-12-01-ota-1.0.10.79-variants-testzone';
const CATALOG_SYNC_SETTING_KEY = 'catalog_game_sync_version';

async function syncCatalogToGame({ force } = {}) {
  await ensureSchema();
  const { rows: done } = await pool.query(
    'SELECT value FROM site_settings WHERE key = $1', [CATALOG_SYNC_SETTING_KEY]
  );
  if (!force && done[0] && done[0].value === CATALOG_GAME_SYNC_VERSION) {
    return { skipped: true };
  }

  const defaults = buildRows();
  const client = await pool.connect();
  let inserted = 0, updated = 0;
  try {
    await client.query('BEGIN');
    const { rows: existing } = await client.query('SELECT id, name FROM catalog_items');
    const idByName = new Map(existing.map((r) => [r.name, r.id]));
    for (const row of defaults) {
      const id = idByName.get(row.name);
      if (id) {
        await client.query(
          `UPDATE catalog_items
              SET type = $2, rarity = $3, effect = $4, element = $5, affixes = $6::jsonb, updated_at = now()
            WHERE id = $1`,
          [id, row.type, row.rarity, row.effect, row.element, JSON.stringify(row.affixes)]
        );
        updated++;
      } else {
        await client.query(
          `INSERT INTO catalog_items (id, name, type, rarity, effect, element, affixes)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
          [row.id, row.name, row.type, row.rarity, row.effect, row.element, JSON.stringify(row.affixes)]
        );
        inserted++;
      }
    }
    if (!VARIANTS_LIVE) {
      const variantNames = Object.values(defaultCatalogByType).flat().filter((it) => it.variant).map((it) => it.name);
      await client.query('DELETE FROM catalog_items WHERE name = ANY($1)', [variantNames]);
    }
    await client.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [CATALOG_SYNC_SETTING_KEY, CATALOG_GAME_SYNC_VERSION]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  console.log(`[seed] Catalog synced to ${CATALOG_GAME_SYNC_VERSION}: ${inserted} inserted, ${updated} updated.`);
  return { inserted, updated };
}

module.exports = { seed, syncCatalogToGame, CATALOG_GAME_SYNC_VERSION };

// Only run as a standalone CLI script when invoked directly
// (`node server/seed.js`), not when required by server/index.js
// otherwise it'd call pool.end()/process.exit() out from under the
// running server.
if (require.main === module) {
  const force = process.argv.includes('--force');

  const syncOnly = process.argv.includes('--sync');
  (syncOnly ? syncCatalogToGame({ force }) : seed({ force }))
    .then(() => pool.end())
    .catch((err) => {
      console.error('[seed] Failed:', err);
      pool.end();
      process.exit(1);
    });
}
