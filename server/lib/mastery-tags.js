// server/lib/mastery-tags.js
//
// Server-side port of computeMasteryTagsForEquipment() from
// public/js/11-local-builds.js (which itself leans on helpers defined in
// public/js/04-equipment-slots.js). The original only ever runs in the
// browser, over whatever build is currently loaded in the app - but the
// public share-link preview (server/routes/share.js) needs the exact same
// "Build Masteries" tags for a build snapshot BEFORE any browser/JS is
// involved, since link-unfurling bots (Discord, Slack, Twitter/X, ...)
// only ever fetch raw HTML.
//
// This file is a plain-data reimplementation with no DOM dependency, so
// it can run directly in Node. It must be kept in sync with the client
// version if the mastery rules ever change:
//   - public/js/04-equipment-slots.js  (AFFIX_TO_STAT, parseAffixNumber,
//     calcDepthMult, masteryApplyChance, executeInstantKillChance,
//     holyBarrierBonus)
//   - public/js/11-local-builds.js     (computeMasteryTagsForEquipment)
//
// Formula *parameters* (caps/divisors/etc.) are NOT duplicated here as
// hardcoded numbers - they're loaded from the same source of truth the
// live app uses (stat_formulas table, falling back to
// server/default-formulas.js), via loadStatFormulas() below, so an
// admin's in-app formula edits are reflected in share-link previews too.

const { DEFAULT_FORMULAS } = require('../default-formulas');

const AFFIX_TO_STAT = {
  'Health': 'health',
  'Defense': 'defense',
  'Armor': 'armor',
  'Attack Power': 'attack-power',
  'Spell Power': 'spell-power',
  'Critical Rating': 'crit-chance',
  'Crit Damage': 'crit-damage',
  'Block Rating': 'block-chance',
  'Dodge Rating': 'dodge-chance',
  'Resist Rating': 'resist',
  'Elemental Resist Rating': 'resist', // old name, stored builds
  'Attack Speed Rating': 'attack-speed',
  'Life Steal Rating': 'life-steal',
  'Frost Mastery': 'frost-mastery',
  'Fire Mastery': 'fire-mastery',
  'Lightning Mastery': 'lightning-mastery',
  'Execute Mastery': 'execute-mastery',
  'Bleed Mastery': 'bleed-mastery',
  'Vampire Mastery': 'vampire-mastery',
  'Thorns Mastery': 'thorns-mastery',
  'Shadow Mastery': 'shadow-mastery',
  'Holy Mastery': 'holy-mastery',
  'Poison Mastery': 'poison-mastery'
};

const CAPPED_DEFS = [
  { key: 'frost-mastery', label: 'Frost Mastery', formulaKey: 'frostMastery' },
  { key: 'fire-mastery', label: 'Fire Mastery', formulaKey: 'fireMastery' },
  { key: 'lightning-mastery', label: 'Lightning Mastery', formulaKey: 'lightningMastery' },
  { key: 'execute-mastery', label: 'Execute Mastery', formulaKey: 'executeMastery' },
  { key: 'bleed-mastery', label: 'Bleed Mastery', formulaKey: 'bleedMastery' },
  { key: 'shadow-mastery', label: 'Shadow Mastery', formulaKey: 'shadowMastery' },
  { key: 'holy-mastery', label: 'Holy Mastery', formulaKey: 'holyMastery' },
  { key: 'poison-mastery', label: 'Poison Mastery', formulaKey: 'poisonMastery' }
];

const ITEM_COUNT_DEFS = [
  { key: 'vampire-mastery', label: 'Vampire Mastery' },
  { key: 'thorns-mastery', label: 'Thorns Mastery' }
];

const THRESHOLD = 0.8;
const MIN_ITEM_COUNT = 5;

function parseAffixNumber(raw) {
  if (raw === null || raw === undefined) return NaN;
  const cleaned = String(raw).replace(/[^0-9.\-]/g, '');
  if (!cleaned) return NaN;
  const num = parseFloat(cleaned);
  return isNaN(num) ? NaN : num;
}

function calcDepthMult(score, formulas) {
  if (score === undefined || score === null || isNaN(score)) return 1;
  return Math.max(1, score / formulas.depthMult.divisor);
}

function masteryApplyChance(points, depthMult, divisor, cap) {
  if (!points || points <= 0) return 0;
  const commitment = Math.min(1, points / (divisor * depthMult));
  return commitment * cap;
}

function executeInstantKillChance(points, formulas) {
  const { multiplier, minResult, cap } = formulas.executeMastery;
  if (!points || points <= 0) return 0;
  return Math.min(cap, Math.max(minResult, Math.round(points * multiplier)));
}

function holyBarrierBonus(points, formulas) {
  const { divisor, cap } = formulas.holyMastery;
  if (!points || points <= 0) return 0;
  return Math.min(cap, (points / divisor) * 100);
}

// Loads the merged (defaults + admin overrides) formula params directly
// from Postgres - same result GET /api/formulas would return for the
// current caller, but in-process, since the share-link route has no
// browser session to make an HTTP round trip through.
async function loadStatFormulas(pool) {
  const merged = JSON.parse(JSON.stringify(DEFAULT_FORMULAS));
  try {
    const { rows } = await pool.query('SELECT key, params FROM stat_formulas');
    rows.forEach(r => {
      if (merged[r.key] && r.params && typeof r.params === 'object') {
        Object.assign(merged[r.key], r.params);
      }
    });
  } catch (err) {
    console.error('[mastery-tags] Failed to load formula overrides, using defaults:', err.message);
  }
  return merged;
}

// equipment: same shape as community_builds.equipment - an array of
// { item } entries, where item.affixes / item.affixValues / item.score
// mirror a saved build snapshot. Returns an array of { label } tags,
// e.g. [{ label: 'Frost Mastery' }, { label: 'Execute Mastery' }].
function computeMasteryTagsForEquipment(equipment, formulas) {
  const totals = {};
  const itemCounts = {};

  (equipment || []).forEach(({ item } = {}) => {
    if (!item) return;
    const affixNames = item.affixes || [];
    const affixValues = item.affixValues || [];
    const touchedThisItem = new Set();

    affixNames.forEach((rawName, i) => {
      const name = (rawName || '').trim();
      const statKey = AFFIX_TO_STAT[name];
      if (!statKey) return;
      const num = parseAffixNumber(affixValues[i]);
      if (isNaN(num)) return;
      totals[statKey] = (totals[statKey] || 0) + num;
      if (!touchedThisItem.has(statKey)) {
        touchedThisItem.add(statKey);
        itemCounts[statKey] = (itemCounts[statKey] || 0) + 1;
      }
    });
  });

  let scoreSum = 0, scoreCount = 0;
  (equipment || []).forEach(({ item } = {}) => {
    if (!item) return;
    const num = parseAffixNumber(item.score);
    if (!isNaN(num)) { scoreSum += num; scoreCount++; }
  });
  const avgScore = scoreCount ? (scoreSum / scoreCount) : undefined;
  const depthMult = calcDepthMult(avgScore, formulas);

  const tags = [];

  CAPPED_DEFS.forEach(def => {
    const raw = totals[def.key];
    if (raw === undefined || raw === null) return;
    const f = formulas[def.formulaKey];
    const cap = f && f.cap;
    if (!cap) return;

    let value;
    if (def.key === 'execute-mastery') {
      value = executeInstantKillChance(raw, formulas);
    } else if (def.key === 'holy-mastery') {
      value = holyBarrierBonus(raw, formulas);
    } else {
      value = masteryApplyChance(raw, depthMult, f.divisor, cap);
    }

    if (value < cap * THRESHOLD) return;
    tags.push({ label: def.label });
  });

  ITEM_COUNT_DEFS.forEach(def => {
    const count = itemCounts[def.key] || 0;
    if (count <= MIN_ITEM_COUNT) return;
    tags.push({ label: def.label });
  });

  return tags;
}

module.exports = { loadStatFormulas, computeMasteryTagsForEquipment };
