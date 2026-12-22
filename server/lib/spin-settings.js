// server/lib/spin-settings.js
//
// Admin-editable spin settings (Admin -> Site -> Spins), stored as one
// JSON blob in site_settings like the Shop's prices. Anything missing
// or invalid in the stored blob falls back to its default, so a bad
// row can never stop spins or the weekly Trophy payout.
//
//   tierChanceBp     { common, rare, epic, legendary, mythic, celestial }: chance
//                    per spin of winning a pack of that tier, in basis
//                    points (500 = 5%), so it stays an exact integer.
//                    A spin that wins a tier then draws WHICH pack of
//                    that tier by packWeights (the second strip in the
//                    spin modal). Since 2026-09-23; before that there
//                    was one winChanceBp for all packs, and a stored
//                    row that still has only that is split over the
//                    tiers in the default proportions (same total).
//   packTiers        { packKey: tier }: which tier each pack is in. A
//                    pack missing from the blob gets its default tier
//                    (DEFAULT_PACK_TIERS, else Common).
//   winChanceBp      derived: the sum of the tier chances.
//   duplicatePraiseByTier { common, rare, epic, legendary, mythic, celestial, jackpot }:
//                    Praise paid instead of a pack already owned, by
//                    the tier the pack was won in. A row saved before
//                    this (one duplicatePraise for all) gives that
//                    value to every tier.
//   spinsByRank      spins paid with a Trophy, per place
//   packWeights      { packKey: weight }: which pack a tier win gives.
//                    A pack's share of its tier's wins is its weight /
//                    the sum of the weights in that tier; 0 takes it
//                    out of the draw. A pack
//                    missing from the blob (added after the settings
//                    were saved) gets DEFAULT_PACK_WEIGHT, so a new
//                    pack is winnable without anyone touching this.
//   praiseChanceBp   { 5: bp, 20: bp, 50: bp, 100: bp }: a separate
//                    chance per spin of each Praise prize (the amounts
//                    are fixed, the chances are the admin's). A spin
//                    gives at most one thing: pack, one Praise prize or
//                    nothing, so the pack chance plus every Praise
//                    chance can't exceed 100%.
//   spinChanceBp     { 1: bp, 2: bp, 3: bp }: chance per spin of
//                    winning that many more Spins. Shares the 100% with
//                    the pack and Praise chances (one thing per spin).
//   spinPrice        Praise for one spin in the Shop; 0 = not for sale.
//
// Default economics. Praise comes only from upvotes (1 each), so the
// Shop must stay a Praise sink: at 10 Praise a spin the prizes pay back
// 5x10% + 20x4% + 50x1% + 100x0.25% = 2.05 Praise per spin on average
// (about a fifth of the price), a pack drawn you already own pays its
// tier's duplicate Praise (10 / 20 / 35 / 60 / 100 / 200 by default: at most
// about 1 more per spin), so a spin always returns well under its cost.
// A pack then costs ~20 spins = ~200 Praise, ~160 net of prizes.

const { COSMETICS, COSMETIC_KEYS } = require('./cosmetics');

const SETTINGS_KEY = 'spinSettings';

// Tiers, lowest first. Colors are the item rarity colors the rest of
// the app uses (RARITY_SLOT_COLORS in 04-equipment-slots.js). Celestial
// (one above Mythic, since 2026-09-26) is spins-only, the game has no
// such rarity; its packs are Seraphim, Zodiac, Event Horizon and Tsukuyomi.
// Jackpot (above Celestial, since 2026-09-30) is the rarest: 0.01% by
// default, its pack is Prismatic Void, and winning it plays the MEGA GIGA
// FRITTO JACKPOT WIN celebration in the Spin tab.
const TIERS = Object.freeze(['common', 'rare', 'epic', 'legendary', 'mythic', 'celestial', 'jackpot']);
const TIER_INFO = Object.freeze({
  common: { label: 'Common', color: '#f2f2f2' },
  rare: { label: 'Rare', color: '#6ea8ff' },
  epic: { label: 'Epic', color: '#c298ff' },
  legendary: { label: 'Legendary', color: '#ff9a3c' },
  mythic: { label: 'Mythic', color: '#ff4d4d' },
  celestial: { label: 'Celestial', color: '#7fe8ff' },
  jackpot: { label: 'Jackpot', color: '#cdb4ff' },
  // Code only: a pack here is never in a spin and never for sale in
  // the Shop; the only way to get it is a code (like Bloodweb, which
  // always sits here).
  unique: { label: 'Unique', color: '#e8c15a', codeOnly: true }
});
// Every tier a pack can be put in. Spin chances and duplicate Praise
// exist only for TIERS; the code-only tier has neither.
const CODE_ONLY_TIER = 'unique';
const PACK_TIERS = Object.freeze([...TIERS, CODE_ONLY_TIER]);
// Packs outside the registry that are always code only.
const LEGACY_CODE_ONLY_PACKS = Object.freeze({ bloodweb: 'Bloodweb' });
// Registry packs locked in the code-only tier: never in a spin or the
// Shop, whatever a stored row or the admin form says.
const LOCKED_CODE_ONLY = Object.freeze(['sourcecode', 'overseer',
  // Supporter styles (cosmetics.js): a thank-you, never spins or the Shop.
  'fireflymeadow', 'butterflygarden', 'forestspirits', 'cozycats', 'winterbirds', 'murmuration', 'glowingtide']);
// Starting assignment; the admin moves packs between tiers.
const DEFAULT_PACK_TIERS = Object.freeze({
  matrixcore: 'common', neonsakura: 'common', interstellar: 'common', bloodknight: 'common',
  arcanecosmos: 'rare', ancientwilds: 'rare', cyberglitch: 'rare', clockwork: 'rare',
  etchedrunes: 'epic', midashoard: 'epic', phantomveil: 'epic', abyssaltide: 'epic',
  blazingembers: 'legendary', stormcaller: 'legendary', glacialshatter: 'legendary', toxichazard: 'legendary',
  holofoil: 'mythic', solareclipse: 'mythic',
  chalkboard: 'common', blueprint: 'common', dune: 'common',
  openingnight: 'rare', origami: 'rare', sugarrush: 'rare', vinyllounge: 'rare',
  borealis: 'epic', lanternfest: 'epic',
  inkbrush: 'legendary', ironsentinel: 'legendary',
  terrazzo: 'common', outrun: 'rare', pharaoh: 'legendary',
  seraphim: 'celestial', zodiac: 'celestial', eventhorizon: 'celestial', tsukuyomi: 'celestial',
  prismaticvoid: 'jackpot',
  sourcecode: 'unique', overseer: 'unique', koipond: 'unique',
  fireflymeadow: 'unique', butterflygarden: 'unique', forestspirits: 'unique', cozycats: 'unique',
  winterbirds: 'unique', murmuration: 'unique', glowingtide: 'unique'
});
const DEFAULT_TIER = 'common';
const DEFAULT_PACK_WEIGHT = 1;
const PRAISE_PRIZES = Object.freeze([5, 20, 50, 100]);
const SPIN_PRIZES = Object.freeze([1, 2, 3]);

const DEFAULTS = Object.freeze({
  // 5% in all, the same as the single pack chance before tiers, plus the
  // Jackpot's 0.01% (1 in 10,000 spins).
  tierChanceBp: Object.freeze({ common: 250, rare: 150, epic: 70, legendary: 25, mythic: 5, celestial: 2, jackpot: 1 }),
  duplicatePraiseByTier: Object.freeze({ common: 10, rare: 20, epic: 35, legendary: 60, mythic: 100, celestial: 200, jackpot: 10000 }),
  spinsByRank: Object.freeze({ 1: 3, 2: 2, 3: 1 }),
  praiseChanceBp: Object.freeze({ 5: 1000, 20: 400, 50: 100, 100: 25 }),
  // 3% / 0.8% / 0.2%: about 0.05 Spins back per spin (~0.5 Praise at
  // the default price), so a spin still returns well under its cost.
  spinChanceBp: Object.freeze({ 1: 300, 2: 80, 3: 20 }),
  spinPrice: 10
});

const LIMITS = {
  winChanceBp: [0, 10000],
  duplicatePraise: [0, 100000],
  spins: [0, 100],
  packWeight: [0, 1000],
  spinPrice: [0, 100000]
};

// Only real numbers (or numeric strings) count. Number(null),
// Number('') and Number(false) are all 0, which would let an empty
// form field save as 0 - e.g. a 0% win chance.
function toNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return NaN;
}

function intIn(value, [min, max]) {
  const n = toNumber(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

// Stored blob -> complete settings, defaults filling any gap.
function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const ranks = src.spinsByRank && typeof src.spinsByRank === 'object' ? src.spinsByRank : {};
  const spinsByRank = {};
  [1, 2, 3].forEach(rank => {
    const n = intIn(ranks[rank], LIMITS.spins);
    spinsByRank[rank] = n === null ? DEFAULTS.spinsByRank[rank] : n;
  });
  const tierChanceBp = normalizeTierChances(src);
  const winChanceBp = sumTiers(tierChanceBp);
  const out = {
    tierChanceBp,
    winChanceBp,
    duplicatePraiseByTier: normalizeDuplicatePraise(src),
    spinsByRank,
    packTiers: normalizePackTiers(src.packTiers),
    packWeights: normalizeWeights(src.packWeights),
    praiseChanceBp: normalizePraise(src.praiseChanceBp, winChanceBp),
    spinChanceBp: null, // set below: needs the pack and Praise chances
    spinPrice: (() => { const n = intIn(src.spinPrice, LIMITS.spinPrice); return n === null ? DEFAULTS.spinPrice : n; })()
  };
  out.spinChanceBp = normalizeSpinPrizes(src.spinChanceBp, winChanceBp + sumPraise(out.praiseChanceBp));
  return out;
}

function sumPraise(obj) {
  return PRAISE_PRIZES.reduce((t, a) => t + (obj[a] || 0), 0);
}
function sumSpinPrizes(obj) {
  return SPIN_PRIZES.reduce((t, a) => t + (obj[a] || 0), 0);
}

// Spin prizes. A row saved before they existed gets the defaults if
// they fit next to the other chances, else none; so does a hand edit
// past 100%.
function normalizeSpinPrizes(raw, usedBp) {
  const src = raw && typeof raw === 'object' ? raw : null;
  const out = {};
  SPIN_PRIZES.forEach(n => {
    const v = src ? intIn(src[n], LIMITS.winChanceBp) : null;
    out[n] = v === null ? DEFAULTS.spinChanceBp[n] : v;
  });
  if (usedBp + sumSpinPrizes(out) <= 10000) return out;
  const defaults = { ...DEFAULTS.spinChanceBp };
  if (usedBp + sumSpinPrizes(defaults) <= 10000) return defaults;
  SPIN_PRIZES.forEach(n => { out[n] = 0; });
  return out;
}

// Per-tier duplicate Praise. A row from before per-tier values has one
// duplicatePraise: every tier gets it, so nothing changes until the
// admin edits them.
function normalizeDuplicatePraise(src) {
  const raw = src.duplicatePraiseByTier && typeof src.duplicatePraiseByTier === 'object' ? src.duplicatePraiseByTier : null;
  const legacy = intIn(src.duplicatePraise, LIMITS.duplicatePraise);
  const out = {};
  TIERS.forEach(t => {
    const n = raw ? intIn(raw[t], LIMITS.duplicatePraise) : null;
    out[t] = n !== null ? n : (legacy !== null ? legacy : DEFAULTS.duplicatePraiseByTier[t]);
  });
  return out;
}

function duplicatePraiseFor(settings, tier) {
  const n = settings.duplicatePraiseByTier && settings.duplicatePraiseByTier[tier];
  return Number.isInteger(n) ? n : 0;
}

function sumTiers(obj) {
  return TIERS.reduce((t, k) => t + (obj[k] || 0), 0);
}

// Tier chances from the blob. A row saved before tiers has only
// winChanceBp: it is split over the tiers in the default proportions,
// so the overall pack chance the admin set is kept. A tier added after
// the row was saved (Celestial, Jackpot) takes its default and keeps the rest.
// Anything invalid, or a total over 100%, falls back to the defaults.
function normalizeTierChances(src) {
  const raw = src.tierChanceBp && typeof src.tierChanceBp === 'object' ? src.tierChanceBp : null;
  if (raw) {
    const out = {};
    let ok = true;
    TIERS.forEach(t => {
      const n = raw[t] === undefined ? DEFAULTS.tierChanceBp[t] : intIn(raw[t], LIMITS.winChanceBp);
      if (n === null) ok = false;
      out[t] = n === null ? DEFAULTS.tierChanceBp[t] : n;
    });
    if (ok && sumTiers(out) <= 10000) return out;
    return { ...DEFAULTS.tierChanceBp };
  }
  const legacy = intIn(src.winChanceBp, LIMITS.winChanceBp);
  if (legacy === null) return { ...DEFAULTS.tierChanceBp };
  const base = sumTiers(DEFAULTS.tierChanceBp);
  const out = {};
  let given = 0;
  TIERS.forEach(t => { out[t] = Math.floor(legacy * DEFAULTS.tierChanceBp[t] / base); given += out[t]; });
  out.common += legacy - given; // rounding remainder, so the total is exact
  return out;
}

function normalizePackTiers(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  COSMETIC_KEYS.forEach(key => {
    if (LOCKED_CODE_ONLY.includes(key)) out[key] = CODE_ONLY_TIER;
    else out[key] = PACK_TIERS.includes(src[key]) ? src[key] : (DEFAULT_PACK_TIERS[key] || DEFAULT_TIER);
  });
  return out;
}

// A stored row whose chances add up past 100% (only a hand edit can do
// that) falls back to the default prizes, or none if even those don't
// fit next to the pack chance.
function normalizePraise(raw, winBp) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  PRAISE_PRIZES.forEach(amount => {
    const n = intIn(src[amount], LIMITS.winChanceBp);
    out[amount] = n === null ? DEFAULTS.praiseChanceBp[amount] : n;
  });
  const sum = obj => PRAISE_PRIZES.reduce((t, a) => t + obj[a], 0);
  if (winBp + sum(out) <= 10000) return out;
  const defaults = { ...DEFAULTS.praiseChanceBp };
  if (winBp + sum(defaults) <= 10000) return defaults;
  PRAISE_PRIZES.forEach(a => { out[a] = 0; });
  return out;
}

// One roll in [0, 10000) -> what the spin gives: a tier, one Praise
// prize, more Spins, or nothing. Tiers first (lowest to highest), then
// the Praise prizes and the Spin prizes smallest to largest, the rest
// is a loss. Each outcome's
// chance is exactly its own basis points, whatever the order. A tier
// that has no winnable pack (all moved out, or all weights 0) counts
// as a loss rather than a win with nothing to give; the admin form
// refuses to save that, only a hand edit can make it.
function drawOutcome(settings, roll) {
  let rest = roll;
  for (const tier of TIERS) {
    const bp = settings.tierChanceBp[tier] || 0;
    if (rest < bp) return winnablePacks(settings, tier).length ? { kind: 'pack', tier } : { kind: 'lose' };
    rest -= bp;
  }
  for (const amount of PRAISE_PRIZES) {
    const bp = settings.praiseChanceBp[amount] || 0;
    if (rest < bp) return { kind: 'praise', amount };
    rest -= bp;
  }
  for (const amount of SPIN_PRIZES) {
    const bp = (settings.spinChanceBp && settings.spinChanceBp[amount]) || 0;
    if (rest < bp) return { kind: 'spins', amount };
    rest -= bp;
  }
  return { kind: 'lose' };
}

// Average Praise a spin pays back in prizes (not counting duplicates).
function expectedPraisePerSpin(settings) {
  return PRAISE_PRIZES.reduce((t, a) => t + a * (settings.praiseChanceBp[a] || 0) / 10000, 0);
}

// Only current packs are kept (a removed pack's weight is dropped).
// If every weight ended up 0 - only a hand-edited row can do that, the
// admin form refuses it - a win falls back to an even draw rather than
// having no pack to give.
function normalizeWeights(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const weights = {};
  COSMETIC_KEYS.forEach(key => {
    const n = intIn(src[key], LIMITS.packWeight);
    weights[key] = n === null ? DEFAULT_PACK_WEIGHT : n;
  });
  if (!COSMETIC_KEYS.some(key => weights[key] > 0)) {
    COSMETIC_KEYS.forEach(key => { weights[key] = DEFAULT_PACK_WEIGHT; });
  }
  return weights;
}

// Packs that can actually be won, with their weights; only those of
// one tier when a tier is given.
function winnablePacks(settings, tier) {
  return COSMETIC_KEYS
    .filter(key => !LOCKED_CODE_ONLY.includes(key) && settings.packTiers[key] !== CODE_ONLY_TIER && (!tier || settings.packTiers[key] === tier))
    .map(key => ({ key, tier: settings.packTiers[key], weight: settings.packWeights[key] || 0 }))
    .filter(p => p.weight > 0);
}

// Weighted pick within a tier. roll must be an integer in
// [0, totalWeight(settings, tier)); the caller draws it
// (crypto.randomInt) so this stays testable.
function pickPack(settings, tier, roll) {
  const packs = winnablePacks(settings, tier);
  let rest = roll;
  for (const p of packs) {
    if (rest < p.weight) return p.key;
    rest -= p.weight;
  }
  return packs.length ? packs[packs.length - 1].key : null;
}

function totalWeight(settings, tier) {
  return winnablePacks(settings, tier).reduce((sum, p) => sum + p.weight, 0);
}

// Admin input -> settings, or an error message. Strict, unlike
// normalize(): a typo in the form must be reported, not replaced.
// Chances come in as percents with up to two decimals.
function parseAdminInput(body) {
  const b = body && typeof body === 'object' ? body : {};
  const rawTier = b.tierChancePercent && typeof b.tierChancePercent === 'object' ? b.tierChancePercent : {};
  const tierChanceBp = {};
  for (const t of TIERS) {
    const bp = pctToBp(rawTier[t]);
    if (bp === null) return { error: `${TIER_INFO[t].label} chance: 0-100, up to 2 decimals.` };
    tierChanceBp[t] = bp;
  }
  const rawDup = b.duplicatePraiseByTier && typeof b.duplicatePraiseByTier === 'object' ? b.duplicatePraiseByTier : {};
  const duplicatePraiseByTier = {};
  for (const t of TIERS) {
    const n = intIn(rawDup[t], LIMITS.duplicatePraise);
    if (n === null) return { error: `${TIER_INFO[t].label} duplicate Praise: 0-${LIMITS.duplicatePraise[1]}, whole number.` };
    duplicatePraiseByTier[t] = n;
  }
  const ranks = b.spinsByRank && typeof b.spinsByRank === 'object' ? b.spinsByRank : {};
  const spinsByRank = {};
  for (const rank of [1, 2, 3]) {
    const n = intIn(ranks[rank], LIMITS.spins);
    if (n === null) return { error: `Spins for #${rank}: 0-${LIMITS.spins[1]}.` };
    spinsByRank[rank] = n;
  }
  const rawTiers = b.packTiers && typeof b.packTiers === 'object' ? b.packTiers : {};
  const packTiers = {};
  for (const key of COSMETIC_KEYS) {
    if (LOCKED_CODE_ONLY.includes(key)) {
      if (rawTiers[key] !== undefined && rawTiers[key] !== CODE_ONLY_TIER) {
        return { error: `${COSMETICS[key].label} is code only and stays in ${TIER_INFO[CODE_ONLY_TIER].label}.` };
      }
      packTiers[key] = CODE_ONLY_TIER;
      continue;
    }
    if (!PACK_TIERS.includes(rawTiers[key])) return { error: `${COSMETICS[key].label}: pick a tier.` };
    packTiers[key] = rawTiers[key];
  }
  const rawWeights = b.packWeights && typeof b.packWeights === 'object' ? b.packWeights : {};
  const packWeights = {};
  for (const key of COSMETIC_KEYS) {
    const n = intIn(rawWeights[key], LIMITS.packWeight);
    if (n === null) return { error: `${COSMETICS[key].label} weight: 0-${LIMITS.packWeight[1]}, whole number.` };
    packWeights[key] = n;
  }
  // A tier that can come up must have something to give.
  for (const t of TIERS) {
    if (tierChanceBp[t] > 0 && !COSMETIC_KEYS.some(k => packTiers[k] === t && packWeights[k] > 0)) {
      return { error: `${TIER_INFO[t].label} has a chance but no pack with a weight above 0.` };
    }
  }
  const rawPraise = b.praiseChancePercent && typeof b.praiseChancePercent === 'object' ? b.praiseChancePercent : {};
  const praiseChanceBp = {};
  for (const amount of PRAISE_PRIZES) {
    const p = pctToBp(rawPraise[amount]);
    if (p === null) return { error: `+${amount} Praise chance: 0-100, up to 2 decimals.` };
    praiseChanceBp[amount] = p;
  }
  const rawSpin = b.spinChancePercent && typeof b.spinChancePercent === 'object' ? b.spinChancePercent : {};
  const spinChanceBp = {};
  for (const amount of SPIN_PRIZES) {
    const p = pctToBp(rawSpin[amount]);
    if (p === null) return { error: `+${amount} Spin${amount === 1 ? '' : 's'} chance: 0-100, up to 2 decimals.` };
    spinChanceBp[amount] = p;
  }
  const winChanceBp = sumTiers(tierChanceBp);
  const total = winChanceBp + sumPraise(praiseChanceBp) + sumSpinPrizes(spinChanceBp);
  if (total > 10000) {
    return { error: `Tier + Praise + Spin chances add up to ${total / 100}%; the most is 100%.` };
  }
  const spinPrice = intIn(b.spinPrice, LIMITS.spinPrice);
  if (spinPrice === null) return { error: `Spin price: 0-${LIMITS.spinPrice[1]} (0 = not for sale).` };
  return { settings: { tierChanceBp, winChanceBp, duplicatePraiseByTier, spinsByRank, packTiers, packWeights, praiseChanceBp, spinChanceBp, spinPrice } };
}

// Percent with up to two decimals -> basis points, or null.
function pctToBp(value) {
  const pct = toNumber(value);
  const bp = Math.round(pct * 100);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100 || Math.abs(pct * 100 - bp) > 1e-6) return null;
  return bp;
}

async function loadSpinSettings(db) {
  try {
    const { rows } = await db.query('SELECT value FROM site_settings WHERE key = $1', [SETTINGS_KEY]);
    return normalize(rows.length ? JSON.parse(rows[0].value) : null);
  } catch (err) {
    console.error('[spin-settings] load failed, using defaults:', err.message);
    return normalize(null);
  }
}

async function saveSpinSettings(db, settings) {
  await db.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [SETTINGS_KEY, JSON.stringify(settings)]
  );
}

// Shape sent to the admin form.
function toAdminView(settings) {
  return {
    tierChancePercent: Object.fromEntries(TIERS.map(t => [t, settings.tierChanceBp[t] / 100])),
    duplicatePraiseByTier: { ...settings.duplicatePraiseByTier },
    spinsByRank: { ...settings.spinsByRank },
    packTiers: { ...settings.packTiers },
    packWeights: { ...settings.packWeights },
    praiseChancePercent: Object.fromEntries(PRAISE_PRIZES.map(a => [a, settings.praiseChanceBp[a] / 100])),
    spinChancePercent: Object.fromEntries(SPIN_PRIZES.map(a => [a, ((settings.spinChanceBp || {})[a] || 0) / 100])),
    spinPrice: settings.spinPrice,
    tiers: tierList(),
    // Order and names for the admin form's pack chips.
    packs: COSMETIC_KEYS.map(key => ({ key, label: COSMETICS[key].label, locked: LOCKED_CODE_ONLY.includes(key) })),
    defaults: {
      tierChancePercent: Object.fromEntries(TIERS.map(t => [t, DEFAULTS.tierChanceBp[t] / 100])),
      duplicatePraiseByTier: { ...DEFAULTS.duplicatePraiseByTier },
      spinsByRank: { ...DEFAULTS.spinsByRank },
      packWeight: DEFAULT_PACK_WEIGHT,
      packTiers: normalizePackTiers(null),
      praiseChancePercent: Object.fromEntries(PRAISE_PRIZES.map(a => [a, DEFAULTS.praiseChanceBp[a] / 100])),
      spinChancePercent: Object.fromEntries(SPIN_PRIZES.map(a => [a, DEFAULTS.spinChanceBp[a] / 100])),
      spinPrice: DEFAULTS.spinPrice
    }
  };
}

// Every pack tier, lowest first, Unique last. codeOnly marks the tier
// that is never rolled or sold.
function tierList() {
  return PACK_TIERS.map(key => ({ key, label: TIER_INFO[key].label, color: TIER_INFO[key].color, codeOnly: !!TIER_INFO[key].codeOnly }));
}

function isCodeOnly(settings, key) {
  return Object.prototype.hasOwnProperty.call(LEGACY_CODE_ONLY_PACKS, key) || LOCKED_CODE_ONLY.includes(key) ||
    settings.packTiers[key] === CODE_ONLY_TIER;
}

module.exports = {
  TIERS,
  PACK_TIERS,
  CODE_ONLY_TIER,
  LEGACY_CODE_ONLY_PACKS,
  LOCKED_CODE_ONLY,
  isCodeOnly,
  TIER_INFO,
  DEFAULT_PACK_TIERS,
  tierList,
  DEFAULTS,
  DEFAULT_PACK_WEIGHT,
  PRAISE_PRIZES,
  SPIN_PRIZES,
  normalize,
  drawOutcome,
  duplicatePraiseFor,
  expectedPraisePerSpin,
  winnablePacks,
  pickPack,
  totalWeight,
  parseAdminInput,
  loadSpinSettings,
  saveSpinSettings,
  toAdminView
};
