// server/routes/glossary.js
//
// Admin-editable overrides for individual Glossary entry fields (Admin
// Panel -> Glossary tab). The Glossary's actual content lives in
// GLOSSARY_DATA (public/js/08-glossary.js) - this endpoint does NOT
// duplicate that data server-side. Instead it stores a sparse map of
// "entry X had field Y changed to Z" overrides, keyed by a stable
// entry identifier the frontend computes from GLOSSARY_DATA itself.
// The frontend is responsible for merging these overrides onto the
// built-in defaults before rendering (renderGlossary() in
// 08-glossary.js) - same "server stores diffs, client merges onto its
// own defaults" pattern as /api/formulas and /api/affix-pools.
//
// Entry key format: "<chapter>::<identifier>" - identifier is that
// entry's `name` field for stats/statuses/arena/constants chapters, or
// its `effect` field for legendary/mythic chapters (these are the
// fields GLOSSARY_DATA already uses as each entry's display heading,
// so they're stable and human-readable in the glossary_overrides
// table). The identifying field itself is never a valid override
// target - only the OTHER (descriptive) fields on that entry can be
// overridden, enforced by EDITABLE_FIELDS_BY_CHAPTER below.
//
// GET   /api/glossary-overrides          -> public (optionalSiteAccess)
//                                            - every visitor's
//                                            Glossary tab needs this,
//                                            not just admins.
// PUT   /api/glossary-overrides          -> admin only, upserts one or
//                                            more entries' field edits.
//                                            Body: { [entryKey]: { [field]: string } }
//                                            Merges onto any existing
//                                            override for that entry
//                                            (a partial edit doesn't
//                                            wipe other already-edited
//                                            fields on the same entry).
// POST  /api/glossary-overrides/reset    -> admin only, resets one
//                                            entry (body: { entryKey })
//                                            or all of them (no body).
//
// Only overrides are ever stored - an entry with no row here simply
// renders with its built-in GLOSSARY_DATA text, so GET returns {} on
// a fresh install and the Glossary looks identical to before this
// feature existed.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, optionalSiteAccess } = require('../middleware/auth');

const VALID_CHAPTERS = new Set(['stats', 'statuses', 'legendary', 'mythic', 'arena', 'constants']);

// Which (non-identifying) fields can be overridden per chapter - mirrors
// the shape of each chapter's objects in GLOSSARY_DATA
// (public/js/08-glossary.js). Keep in sync if that shape ever changes.
const EDITABLE_FIELDS_BY_CHAPTER = {
  stats: ['desc'],
  statuses: ['element', 'desc', 'details'],
  legendary: ['item', 'element', 'summary', 'mechanics', 'combat'],
  mythic: ['item', 'element', 'summary', 'mechanics', 'combat'],
  arena: ['desc'],
  constants: ['value']
};

const MAX_FIELD_LENGTH = 4000;
const MAX_ENTRY_KEY_LENGTH = 200;

function parseEntryKey(entryKey) {
  const sepIndex = entryKey.indexOf('::');
  if (sepIndex === -1) return null;
  const chapter = entryKey.slice(0, sepIndex);
  const identifier = entryKey.slice(sepIndex + 2);
  if (!identifier) return null;
  return { chapter, identifier };
}

function rowsToOverrideMap(rows) {
  const map = {};
  rows.forEach(r => { map[r.entry_key] = r.fields; });
  return map;
}

// GET /api/glossary-overrides
router.get('/', optionalSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT entry_key, fields FROM glossary_overrides');
    res.json(rowsToOverrideMap(rows));
  } catch (err) {
    console.error('[glossary] GET failed:', err);
    res.status(500).json({ error: 'Failed to load glossary overrides.' });
  }
});

// PUT /api/glossary-overrides - admin only
// Body: { [entryKey]: { [field]: string, ... }, ... }
router.put('/', requireAdmin, async (req, res) => {
  const body = req.body;

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Expected a JSON object of entryKey -> field edits.' });
  }

  const entries = Object.entries(body);
  if (!entries.length) {
    return res.status(400).json({ error: 'No entries provided.' });
  }

  for (const [entryKey, fields] of entries) {
    if (typeof entryKey !== 'string' || !entryKey || entryKey.length > MAX_ENTRY_KEY_LENGTH) {
      return res.status(400).json({ error: `Invalid entry key "${entryKey}".` });
    }
    const parsed = parseEntryKey(entryKey);
    if (!parsed || !VALID_CHAPTERS.has(parsed.chapter)) {
      return res.status(400).json({ error: `Invalid or unknown chapter in entry key "${entryKey}".` });
    }
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
      return res.status(400).json({ error: `Fields for "${entryKey}" must be an object.` });
    }
    const allowedFields = EDITABLE_FIELDS_BY_CHAPTER[parsed.chapter];
    for (const [field, value] of Object.entries(fields)) {
      if (!allowedFields.includes(field)) {
        return res.status(400).json({ error: `Field "${field}" is not editable on a "${parsed.chapter}" entry.` });
      }
      if (typeof value !== 'string') {
        return res.status(400).json({ error: `"${entryKey}.${field}" must be a string.` });
      }
      if (value.length > MAX_FIELD_LENGTH) {
        return res.status(400).json({ error: `"${entryKey}.${field}" must be ${MAX_FIELD_LENGTH} characters or fewer.` });
      }
    }
  }

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[glossary] PUT failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');
    for (const [entryKey, fields] of entries) {
      const { rows } = await client.query('SELECT fields FROM glossary_overrides WHERE entry_key = $1', [entryKey]);
      const existing = rows.length ? rows[0].fields : {};
      const merged = Object.assign({}, existing, fields);
      await client.query(
        `INSERT INTO glossary_overrides (entry_key, fields, updated_at) VALUES ($1, $2::jsonb, now())
         ON CONFLICT (entry_key) DO UPDATE SET fields = $2::jsonb, updated_at = now()`,
        [entryKey, JSON.stringify(merged)]
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[glossary] PUT failed:', err);
    res.status(500).json({ error: 'Failed to save glossary overrides.' });
  } finally {
    client.release();
  }
});

// POST /api/glossary-overrides/reset - admin only
// Body: { entryKey?: string } - resets just that entry if given,
// otherwise clears every override (full reset to built-in Glossary text).
router.post('/reset', requireAdmin, async (req, res) => {
  const { entryKey } = req.body || {};

  try {
    if (entryKey) {
      if (typeof entryKey !== 'string' || !entryKey) {
        return res.status(400).json({ error: 'Invalid entry key.' });
      }
      await pool.query('DELETE FROM glossary_overrides WHERE entry_key = $1', [entryKey]);
    } else {
      await pool.query('DELETE FROM glossary_overrides');
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[glossary] reset failed:', err);
    res.status(500).json({ error: 'Failed to reset glossary overrides.' });
  }
});

module.exports = router;
