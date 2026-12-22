// server/routes/share-links.js
//
// Short share links for a build that is not published: the Export /
// Share Link code (base64 JSON, public/js/05-build-import-export.js)
// stored under a short id, opened as /b/<id> (public preview + redirect,
// server/routes/share.js) -> /?sb=<id> -> GET /api/share-links/:id.
//
// POST /api/share-links      { code }  -> { id }   requires site access
// GET  /api/share-links/:id            -> { code } requires site access
//
// The same code always gets the same id (sha256 of the code), so sharing
// one build twice does not add rows. Links never expire and are not
// listed anywhere.

const express = require('express');
const crypto = require('crypto');
const { pool } = require('../db');
const { requireSiteAccess } = require('../middleware/auth');

const router = express.Router();

// A full lineup with its items is well under this; the JSON body limit
// (1 MB, server/index.js) is the hard ceiling.
const MAX_CODE_LENGTH = 900000;
const ID_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ID_LENGTH = 8;

function newId() {
  const bytes = crypto.randomBytes(ID_LENGTH);
  let out = '';
  for (let i = 0; i < ID_LENGTH; i++) out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  return out;
}

// The decoded build, or null when the code is not one.
function decodeBuildCode(code) {
  try {
    const payload = JSON.parse(Buffer.from(code, 'base64').toString('utf8'));
    if (Array.isArray(payload)) return payload.length ? payload : null;
    if (payload && typeof payload === 'object' && Array.isArray(payload.items) && payload.items.length) return payload;
  } catch (e) { /* not a build code */ }
  return null;
}

// The short link id of a build code: the one it already has, or a new one.
async function shortIdFor(code, createdBy) {
  const hash = crypto.createHash('sha256').update(code).digest('hex');
  const { rows: found } = await pool.query('SELECT id FROM share_links WHERE hash = $1', [hash]);
  if (found.length) return found[0].id;
  for (let tries = 0; tries < 5; tries++) {
    const { rows } = await pool.query(
      `INSERT INTO share_links (id, hash, code, created_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING RETURNING id`,
      [newId(), hash, code, createdBy]
    );
    if (rows.length) return rows[0].id;
    // (the same code saved meanwhile, or an id taken)
    const { rows: again } = await pool.query('SELECT id FROM share_links WHERE hash = $1', [hash]);
    if (again.length) return again[0].id;
  }
  return null;
}

// The Just Build code of a saved build (a local_builds row as
// rowToBuild gives it) - the code Export / Copy Link make
// (codeFromSavedBuild in public/js/05-build-import-export.js).
function codeFromBuild(build) {
  const items = [];
  const index = new Map();
  const add = (id, data) => {
    const k = String(id);
    if (!index.has(k)) { index.set(k, items.length); items.push(data); }
    return index.get(k);
  };
  (build.items || []).forEach((e) => { if (e && e.data && e.data.name) add(e.id, e.data); });
  const mapOf = (equipment) => {
    const m = {};
    (equipment || []).forEach((e) => { if (e && e.item && e.item.name) m[e.slotKey] = add(e.itemId != null ? e.itemId : `eq-${e.slotKey}-${items.length}`, e.item); });
    return m;
  };
  const payload = { v: 2, items, equipped: mapOf(build.equipment), pet: build.pet || null };
  if (build.name) payload.name = build.name;
  if (build.mastery) { payload.mastery = build.mastery; payload.masteryColor = build.masteryColor || ''; }
  const L = build.lineup;
  if (L && Array.isArray(L.kits) && L.kits.length) {
    payload.lineup = {
      mode: ['dungeon', 'raid', 'map'].includes(L.mode) ? L.mode : 'pvp',
      kits: L.kits.slice(0, L.mode === 'raid' ? 5 : 3).map((k) => ({ name: k.name || '', mastery: k.mastery || '', masteryColor: k.masteryColor || '', pet: k.pet || null, dungeon: k.dungeon || null, equipped: mapOf(k.equipment) }))
    };
  }
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
}

router.post('/', requireSiteAccess, async (req, res) => {
  const code = req.body && typeof req.body.code === 'string' ? req.body.code.trim() : '';
  if (!code) return res.status(400).json({ error: 'No build code.' });
  if (code.length > MAX_CODE_LENGTH) return res.status(413).json({ error: 'This build is too big for a short link.' });
  if (!/^[A-Za-z0-9+/=]+$/.test(code) || !decodeBuildCode(code)) return res.status(400).json({ error: 'Not a Just Build code.' });

  try {
    const id = await shortIdFor(code, req.discordId || null);
    if (id) return res.json({ id });
    res.status(500).json({ error: 'Could not create a link.' });
  } catch (err) {
    console.error('[share-links] POST failed:', err);
    res.status(500).json({ error: 'Could not create a link.' });
  }
});

router.get('/:id', requireSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE share_links SET opens = opens + 1, last_opened_at = now() WHERE id = $1 RETURNING code`,
      [String(req.params.id)]
    );
    if (!rows.length) return res.status(404).json({ error: 'This link does not exist.' });
    res.json({ code: rows[0].code });
  } catch (err) {
    console.error('[share-links] GET failed:', err);
    res.status(500).json({ error: 'Could not open the link.' });
  }
});

router.decodeBuildCode = decodeBuildCode;
router.shortIdFor = shortIdFor;
router.codeFromBuild = codeFromBuild;
module.exports = router;
