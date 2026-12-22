// server/routes/battle-sim.js
//
// Battle Simulations backed by the ORIGINAL Just Loot combat code
// (see server/battle-sim/). The browser sends what is equipped (item.data
// per Just Build slot key) + the selected pet, the worker runs the game's
// own simulation and returns an already-classified combat log and the
// same Damage Meter sections the game shows.
//
// GET  /api/battle-sim/meta   -> pet roster/families, playback timings, effect names
// POST /api/battle-sim/fight  -> { mode: 'dummy'|'depth'|'pvp', slots, pet, depth, rounds, opponent }
// POST /api/battle-sim/dpr    -> { slots, pet, depth, rounds, runs }  (Training Dummy average)
// POST /api/battle-sim/stats  -> { slots, pet } game-computed character stats
// POST /api/battle-sim/dungeon -> { kits: [{ name, slots, pet, rune, runeLevel }] x3 (front/mid/back), dungeonLevel }
//
// PLUS gate (same rule as the frontend, see applyPlusGateState() in
// 16-battle-sims-enemy.js): Dummy rounds other than 10 and the Damage
// Breakdown sections need hasBattleSims. Breakdown sections are stripped
// from the response for users without it.

const express = require('express');
const router = express.Router();
const sim = require('../battle-sim');
const { pool } = require('../db');

const MAX_SLOTS = 20;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 40;
const hits = new Map();

function rateLimited(req) {
  const key = req.discordId || req.ip || 'anon';
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > RATE_WINDOW_MS) hits.delete(k);
  }
  return arr.length > RATE_MAX;
}

async function hasBattleSims(req) {
  if (!req.discordId) return false;
  if (req.isAdmin) return true;
  try {
    const { rows } = await pool.query('SELECT has_battle_sims FROM users WHERE discord_id = $1', [req.discordId]);
    return !!(rows.length && rows[0].has_battle_sims);
  } catch (e) {
    return false;
  }
}

function cleanSlots(slots, max = MAX_SLOTS) {
  if (!slots || typeof slots !== 'object') return {};
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(slots)) {
    if (!v || typeof v !== 'object' || ++n > max) continue;
    out[String(k)] = {
      name: String(v.name || '').slice(0, 120),
      type: String(v.type || '').slice(0, 40),
      rarity: String(v.rarity || '').slice(0, 20),
      rarityKey: String(v.rarityKey || '').slice(0, 20),
      depth: v.depth,
      score: v.score,
      quality: v.quality,
      effectName: String(v.effectName || '').slice(0, 60),
      affixes: Array.isArray(v.affixes) ? v.affixes.slice(0, 12).map((a) => String(a).slice(0, 40)) : [],
      affixValues: Array.isArray(v.affixValues) ? v.affixValues.slice(0, 12) : [],
      forged: v.forged === true,
    };
  }
  return out;
}

function cleanPet(pet) {
  if (!pet || typeof pet !== 'object' || !pet.speciesId) return null;
  const carry = pet.carryItem ? cleanSlots({ c: pet.carryItem }).c : null;
  return {
    speciesId: String(pet.speciesId).slice(0, 60),
    rarity: String(pet.rarity || 'common').slice(0, 20),
    level: Number(pet.level) || 1,
    carryItem: carry || null,
  };
}

function stripBreakdown(result) {
  const r = Object.assign({}, result);
  r.damageByType = [];
  r.healingByType = [];
  r.legendary = [];
  r.contributors = [];
  r.breakdownLocked = true;
  return r;
}

router.get('/meta', async (req, res) => {
  try {
    res.json(await sim.call('meta', {}));
  } catch (e) {
    res.status(503).json({ error: e.message });
  }
});

// GET /api/battle-sim/region?depth=N - the depth's region and encounter as
// the game has them (region rule, trait, Guardian / Gatekeeper abilities):
// shown next to the Depth enemy before and after a fight.
router.get('/region', async (req, res) => {
  const depth = Math.floor(Number(req.query.depth));
  if (!Number.isFinite(depth) || depth < 1 || depth > 1e9) return res.status(400).json({ error: 'depth must be a whole number from 1' });
  try {
    res.json(await sim.call('regionInfo', { depth }));
  } catch (e) {
    res.status(503).json({ error: e.message });
  }
});

router.post('/stats', async (req, res) => {
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many simulations - slow down a bit.' });
  try {
    res.json(await sim.call('stats', { slots: cleanSlots(req.body.slots), pet: cleanPet(req.body.pet), pvp: !!req.body.pvp }));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/fight', async (req, res) => {
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many simulations - slow down a bit.' });
  const body = req.body || {};
  const mode = ['dummy', 'depth', 'pvp'].includes(body.mode) ? body.mode : 'dummy';
  const plus = await hasBattleSims(req);
  let rounds = Number(body.rounds) || 10;
  if (!plus) rounds = 10;
  const payload = {
    mode,
    slots: cleanSlots(body.slots),
    pet: cleanPet(body.pet),
    depth: Number(body.depth) || 0,
    rounds,
    opponent: mode === 'pvp' && body.opponent ? {
      name: String(body.opponent.name || 'Opponent').slice(0, 80),
      slots: cleanSlots(body.opponent.slots),
      pet: cleanPet(body.opponent.pet),
    } : null,
  };
  try {
    const result = await sim.call('fight', payload);
    if (result && result.error) return res.status(400).json(result);
    res.json(plus ? result : stripBreakdown(result));
  } catch (e) {
    console.error('[battle-sim] fight failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

router.post('/dpr', async (req, res) => {
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many simulations - slow down a bit.' });
  const body = req.body || {};
  const plus = await hasBattleSims(req);
  const payload = {
    slots: cleanSlots(body.slots),
    pet: cleanPet(body.pet),
    depth: Number(body.depth) || 0,
    rounds: plus ? (Number(body.rounds) || 10) : 10,
    runs: 100,
  };
  try {
    const result = await sim.call('dpr', payload);
    if (result && result.error) return res.status(400).json(result);
    res.json(plus ? result : stripBreakdown(result));
  } catch (e) {
    console.error('[battle-sim] dpr failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// POST /api/battle-sim/dungeon - Dungeons (Season 1): a party of 3 kits
// runs every chamber of the Sunken Crypt with the game's own code.
router.post('/dungeon', async (req, res) => {
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many simulations - slow down a bit.' });
  const body = req.body || {};
  const kits = (Array.isArray(body.kits) ? body.kits : []).slice(0, 3).map((k) => ({
    name: String((k && k.name) || '').slice(0, 40),
    slots: cleanSlots(k && k.slots),
    pet: cleanPet(k && k.pet),
    rune: k && k.rune ? String(k.rune).slice(0, 30) : null,
    runeLevel: Math.max(1, Math.min(10, Math.floor(Number(k && k.runeLevel)) || 1)),
  }));
  try {
    const result = await sim.call('dungeon', {
      kits,
      dungeonId: String(body.dungeonId || 'sunken_crypt').slice(0, 40),
      dungeonLevel: Math.max(1, Math.min(999, Math.floor(Number(body.dungeonLevel)) || 1)),
    });
    if (result && result.error) return res.status(400).json(result);
    res.json(result);
  } catch (e) {
    console.error('[battle-sim] dungeon failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// POST /api/battle-sim/arena3 - PvP lineup vs lineup as ranked Arena is
// since Season 2: one 3v3 fight (engine.arenaTeamFight).
// { team: [{ name, slots, pet }] x3, opponent: [...] x3 } in order (FRONT, MID, BACK).
router.post('/arena3', async (req, res) => {
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many simulations - slow down a bit.' });
  const body = req.body || {};
  const side = (list) => (Array.isArray(list) ? list : []).slice(0, 3).map((k, i) => ({
    name: String((k && k.name) || `Kit ${i + 1}`).slice(0, 40),
    slots: cleanSlots(k && k.slots),
    pet: cleanPet(k && k.pet),
  }));
  try {
    const result = await sim.call('arenaTeamFight', { team: side(body.team), opponent: side(body.opponent) });
    if (result && result.error) return res.status(400).json(result);
    res.json(result);
  } catch (e) {
    console.error('[battle-sim] arena3 failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// POST /api/battle-sim/calcs - Calculations tab: every formula the
// simulator uses with the current build / enemy / pet values (PLUS).
router.post('/calcs', async (req, res) => {
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many requests - slow down a bit.' });
  const plus = await hasBattleSims(req);
  if (!plus) return res.status(403).json({ error: 'Calculations need Battle Simulations PLUS.' });
  const body = req.body || {};
  try {
    const opponent = body.opponent && typeof body.opponent === 'object'
      ? { name: String(body.opponent.name || 'Opponent').slice(0, 80), slots: cleanSlots(body.opponent.slots), pet: cleanPet(body.opponent.pet) }
      : null;
    const result = await sim.call('calcs', {
      mode: ['depth', 'dummy', 'pvp'].includes(body.mode) ? body.mode : 'dummy',
      slots: cleanSlots(body.slots),
      pet: cleanPet(body.pet),
      depth: Number(body.depth) || 0,
      opponent,
    });
    if (result && result.error) return res.status(400).json({ error: result.error });
    res.json(result);
  } catch (e) {
    console.error('[battle-sim] calcs failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// POST /api/battle-sim/build-dpr - the Equipment tab's DPR value.
// Available to everyone (no Battle Sims PLUS needed): fixed 20 rounds,
// 100 runs vs the Training Dummy at gear depth, and ONLY the number is
// returned - no log, no breakdown.
const BUILD_DPR_ROUNDS = 20;
// Build DPR (Equipment tab) for the same slots + pet is served from
// here instead of waking the simulator worker (~120 MB) again. Small
// LRU: oldest entry dropped past the cap, entries expire after an hour.
const BUILD_DPR_CACHE_MAX = 500;
const BUILD_DPR_CACHE_TTL_MS = 60 * 60 * 1000;
const buildDprCache = new Map();
function buildDprCacheGet(key) {
  const hit = buildDprCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > BUILD_DPR_CACHE_TTL_MS) { buildDprCache.delete(key); return null; }
  buildDprCache.delete(key); buildDprCache.set(key, hit);
  return hit.value;
}
function buildDprCacheSet(key, value) {
  buildDprCache.set(key, { at: Date.now(), value });
  if (buildDprCache.size > BUILD_DPR_CACHE_MAX) buildDprCache.delete(buildDprCache.keys().next().value);
}

router.post('/build-dpr', async (req, res) => {
  const body = req.body || {};
  const slots = cleanSlots(body.slots);
  const pet = cleanPet(body.pet);
  const cacheKey = JSON.stringify([slots, pet, BUILD_DPR_ROUNDS]);
  const cached = buildDprCacheGet(cacheKey);
  if (cached) return res.json(cached);
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many simulations - slow down a bit.' });
  try {
    const result = await sim.call('dpr', {
      slots,
      pet,
      depth: 0,
      rounds: BUILD_DPR_ROUNDS,
      runs: 100,
    });
    if (result && result.error) return res.status(400).json({ error: result.error });
    const perRound = result && result.totals ? result.totals.damagePerRound : null;
    if (!Number.isFinite(Number(perRound))) return res.status(500).json({ error: 'No DPR in the simulation result.' });
    const out = {
      dpr: Number(perRound),
      rounds: (result.dpr && result.dpr.rounds) || BUILD_DPR_ROUNDS,
      runs: (result.dpr && result.dpr.runs) || 100,
    };
    buildDprCacheSet(cacheKey, out);
    res.json(out);
  } catch (e) {
    console.error('[battle-sim] build-dpr failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// The game's Power numbers (engine power(): item Power and Item Level,
// the build's Build Power and fit). Light (no fights), so open to everyone
// like build-dpr: { slots, pvp } or { builds: [{ slots, pvp }, ...] } for
// a list of build cards (at most BUILD_POWER_MAX a request).
const BUILD_POWER_MAX = 60;
const ITEM_POWER_MAX = 400;
const buildPowerCache = new Map();
const BUILD_POWER_CACHE_MAX = 2000;
async function buildPowerOf(slots, pvp, pool) {
  const key = JSON.stringify([slots, pvp, pool || null]);
  const hit = buildPowerCache.get(key);
  if (hit) { buildPowerCache.delete(key); buildPowerCache.set(key, hit); return hit; }
  const value = await sim.call('power', { slots, pvp, pool });
  buildPowerCache.set(key, value);
  if (buildPowerCache.size > BUILD_POWER_CACHE_MAX) buildPowerCache.delete(buildPowerCache.keys().next().value);
  return value;
}
router.post('/build-power', async (req, res) => {
  const body = req.body || {};
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many requests - slow down a bit.' });
  try {
    if (Array.isArray(body.builds)) {
      const list = body.builds.slice(0, BUILD_POWER_MAX);
      const builds = [];
      for (const b of list) builds.push(await buildPowerOf(cleanSlots(b && b.slots), !!(b && b.pvp)).catch((e) => ({ error: e.message })));
      return res.json({ builds });
    }
    // (pool: items to read against this kit - each one's Power)
    res.json(await buildPowerOf(cleanSlots(body.slots), !!body.pvp, body.pool ? cleanSlots(body.pool, ITEM_POWER_MAX) : undefined));
  } catch (e) {
    console.error('[battle-sim] build-power failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// POST /api/battle-sim/depth-enemy - the enemy of a depth for the Battle
// Simulations panel: { depth, gearDepth } (gearDepth: the kit's tax depth).
router.post('/depth-enemy', async (req, res) => {
  const body = req.body || {};
  if (rateLimited(req)) return res.status(429).json({ error: 'Too many requests - slow down a bit.' });
  try {
    res.json(await sim.call('depthEnemy', { depth: body.depth, gearDepth: body.gearDepth }));
  } catch (e) {
    console.error('[battle-sim] depth-enemy failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// (the share card shows the same Power as the app - server/routes/share.js)
router.buildPowerOf = buildPowerOf;
router.cleanSlots = cleanSlots;

module.exports = router;
