// server/routes/formulas.js
//
// Editable stat-formula parameters (Equipment tab), backed by Postgres.
//
// GET   /api/formulas          -> public (optionalSiteAccess) - the
//                                  Equipment tab needs this to compute
//                                  stats for every logged-in user, not
//                                  just admins.
// PUT   /api/formulas          -> admin only, upserts one or more
//                                  formulas' params.
// POST  /api/formulas/reset    -> admin only, resets one formula (body:
//                                  { key }) or all of them (no body) to
//                                  the built-in defaults.
//
// Only overrides are ever stored - a key with no row in stat_formulas
// simply falls back to DEFAULT_FORMULAS, so GET always returns a
// complete object even right after a reset.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, optionalSiteAccess } = require('../middleware/auth');
const { DEFAULT_FORMULAS } = require('../default-formulas');

const VALID_KEYS = new Set(Object.keys(DEFAULT_FORMULAS));

function rowsToOverrideMap(rows) {
  const map = {};
  rows.forEach(r => { map[r.key] = r.params; });
  return map;
}

// GET /api/formulas
router.get('/', optionalSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT key, params FROM stat_formulas');
    const overrides = rowsToOverrideMap(rows);
    // Merge defaults with any stored overrides, key by key, so a
    // partially-edited formula (e.g. only "cap" changed) still has its
    // other params filled in from the default.
    const merged = {};
    for (const key of Object.keys(DEFAULT_FORMULAS)) {
      merged[key] = Object.assign({}, DEFAULT_FORMULAS[key], overrides[key] || {});
    }
    res.json(merged);
  } catch (err) {
    console.error('[formulas] GET failed:', err);
    res.status(500).json({ error: 'Failed to load formulas.' });
  }
});

// PUT /api/formulas - admin only
// Body: { [formulaKey]: { [paramName]: number, ... }, ... }
// Every key must be a known formula; every param value must be a finite
// number. Unknown formula keys or non-numeric params reject the whole
// request (nothing is partially saved).
router.put('/', requireAdmin, async (req, res) => {
  const params = req.body;

  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    return res.status(400).json({ error: 'Expected a JSON object of formula params.' });
  }

  const entries = Object.entries(params);
  for (const [key, value] of entries) {
    if (!VALID_KEYS.has(key)) {
      return res.status(400).json({ error: `Unknown formula key "${key}".` });
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return res.status(400).json({ error: `Formula "${key}" params must be an object.` });
    }
    for (const [paramName, paramValue] of Object.entries(value)) {
      if (typeof paramValue !== 'number' || !Number.isFinite(paramValue)) {
        return res.status(400).json({ error: `"${key}.${paramName}" must be a finite number.` });
      }
    }
  }

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[formulas] PUT failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');
    for (const [key, value] of entries) {
      // Merge onto the current stored override (if any) so saving just
      // one changed field from the admin panel doesn't wipe out other
      // params for that same formula that weren't part of this request.
      const { rows } = await client.query('SELECT params FROM stat_formulas WHERE key = $1', [key]);
      const existing = rows.length ? rows[0].params : {};
      const merged = Object.assign({}, DEFAULT_FORMULAS[key], existing, value);
      await client.query(
        `INSERT INTO stat_formulas (key, params, updated_at) VALUES ($1, $2::jsonb, now())
         ON CONFLICT (key) DO UPDATE SET params = $2::jsonb, updated_at = now()`,
        [key, JSON.stringify(merged)]
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[formulas] PUT failed:', err);
    res.status(500).json({ error: 'Failed to save formulas.' });
  } finally {
    client.release();
  }
});

// POST /api/formulas/reset - admin only
// Body: { key?: string } - resets just that formula if given, otherwise
// clears every override (full reset to defaults).
router.post('/reset', requireAdmin, async (req, res) => {
  const { key } = req.body || {};

  try {
    if (key) {
      if (!VALID_KEYS.has(key)) {
        return res.status(400).json({ error: `Unknown formula key "${key}".` });
      }
      await pool.query('DELETE FROM stat_formulas WHERE key = $1', [key]);
    } else {
      await pool.query('DELETE FROM stat_formulas');
    }
    res.json({ ok: true, formulas: DEFAULT_FORMULAS });
  } catch (err) {
    console.error('[formulas] reset failed:', err);
    res.status(500).json({ error: 'Failed to reset formulas.' });
  }
});

module.exports = router;
