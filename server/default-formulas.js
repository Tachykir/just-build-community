// server/default-formulas.js
//
// Default numeric parameters for every editable stat formula shown on
// the Equipment tab. This is the single source of truth for:
//  - what GET /api/formulas returns for a key that has no admin
//    override yet (see stat_formulas table in db.js),
//  - which keys/params PUT /api/formulas will accept,
//  - what POST /api/formulas/reset restores.
//
// IMPORTANT: the frontend (public/js/04-equipment-slots.js) keeps its
// own copy of these same numbers as a hardcoded fallback, used only if
// /api/formulas can't be reached at all. If you change a default here,
// update that copy too so the two stay in sync.
//
// Every leaf value must be a plain finite number - the admin panel
// renders one input per key and PUT validates this shape.

const DEFAULT_FORMULAS = {
  // depthMult = max(1, Score / divisor) - feeds every rating/mastery
  // formula below.
  depthMult: { divisor: 10 },

  // Health = base + (sum of Health affixes) × healthMultiplier
  health: { base: 75, healthMultiplier: 3.5 },

  // Defense = (sum of Defense affixes) × multiplier
  defense: { multiplier: 0.45 },

  // Attack = base + Attack Power + Spell Power × spellPowerMultiplier
  attack: { base: 6, spellPowerMultiplier: 0.45 },

  // Crit Chance = min(cap, base + (rating / (rating + scale × depthMult)) × 95)
  critChance: { scale: 570, cap: 50, base: 5 },

  // Crit Damage = min(cap, base + gear bonus)
  critDamage: { base: 150, cap: 300 },

  // Dodge / Block / Life Steal / Attack Speed all share the same shape:
  // chance = min(cap, (rating / (rating + scale × depthMult)) × 95)
  dodgeChance: { scale: 1820, cap: 15 },
  blockChance: { scale: 730, cap: 35 },
  lifeSteal: { scale: 3670, cap: 8 },
  attackSpeed: { scale: 250, cap: 50 },

  // Resist = min(cap, (1 − e^(−Resist Rating / (scale × depthMult))) × 95)
  resist: { scale: 450, cap: 75 },

  // Elemental Mastery apply/proc chance:
  // commitment = min(1, points / (divisor × depthMult)); chance = commitment × cap
  // (masteryCommitment in the game: 14 pieces × 25 = 350 per depthMult;
  // caps from COMBAT_BALANCE, bundle c593201c - Fire is 58 since Preseason)
  frostMastery: { divisor: 350, cap: 30 },
  shadowMastery: { divisor: 350, cap: 30 },
  fireMastery: { divisor: 350, cap: 58 },
  poisonMastery: { divisor: 350, cap: 70 },
  lightningMastery: { divisor: 350, cap: 70 },
  bleedMastery: { divisor: 350, cap: 70 },

  // Execute Mastery (Instant Kill chance) = min(cap, max(minResult, round(points × multiplier)))
  executeMastery: { multiplier: 0.018, minResult: 1, cap: 30 },

  // Holy Mastery (Barrier bonus %) = min(cap, (points / divisor) × 100)
  holyMastery: { divisor: 8000, cap: 35 },

  // Vampire Mastery (shown: Sanguine auto bonus %), commitment =
  // min(1, points / (divisor × depthMult)):
  //   Sanguine autos +commitment × sanguineAutoPct %
  //   Blood Frenzy +commitment × frenzyAsCap % Attack Speed
  //   Blood Siphon commitment × siphonMaxHpPct % max HP per auto
  //   always-on auto amp min(autoAmpCapPct, points / autoAmpScale × 100) %
  vampireMastery: { divisor: 350, sanguineAutoPct: 75, frenzyAsCap: 18, siphonMaxHpPct: 3, autoAmpScale: 250000, autoAmpCapPct: 200 },

  // Thorns Mastery (flat Reflect Damage, THORNS effect only) =
  //   max(1, round(reflectBase × (1 + Attack Power / 100) × (1 + points / 100)))
  // Damage taken: × max(0.5, 1 − commitment × drCap / 100)
  thornsMastery: { reflectBase: 12, divisor: 350, drCap: 24 }
};

module.exports = { DEFAULT_FORMULAS };
