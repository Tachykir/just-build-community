// PvP / Dungeon lineup (three kits worn together, see
// public/js/46-equipment-lineup.js): { mode, kits: [up to 3 kits] }, or
// a Raid Wars lineup: mode 'raid', 5 kits (Tank, Healer, Damage ×3), or
// a World Map lineup: mode 'map', 3 kits.
// Shared by Local Builds and Community Builds so both store the same
// shape.
const MAX_EQUIPMENT_ENTRIES = 20;
const MAX_LINEUP_BYTES = 400000;

// Season 1 Dungeon kit rune saved with a build: { rune, level } or null.
function cleanDungeon(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const rune = typeof d.rune === 'string' && /^[a-z_]{1,30}$/.test(d.rune) ? d.rune : null;
  const level = Math.max(1, Math.min(10, Math.floor(Number(d.level)) || 1));
  return { rune, level };
}

function cleanLineup(l) {
  if (!l || typeof l !== 'object' || !Array.isArray(l.kits) || !l.kits.length) return null;
  const out = {
    mode: ['dungeon', 'raid', 'map'].includes(l.mode) ? l.mode : 'pvp',
    kits: l.kits.slice(0, l.mode === 'raid' ? 5 : 3).map(k => (k && typeof k === 'object' ? {
      name: typeof k.name === 'string' ? k.name.slice(0, 80) : '',
      mastery: typeof k.mastery === 'string' ? k.mastery.slice(0, 80) : '',
      masteryColor: typeof k.masteryColor === 'string' ? k.masteryColor.slice(0, 30) : '',
      equipment: Array.isArray(k.equipment) ? k.equipment.slice(0, MAX_EQUIPMENT_ENTRIES) : [],
      pet: k.pet && typeof k.pet === 'object' ? k.pet : null,
      dungeon: cleanDungeon(k.dungeon),
      schools: Array.isArray(k.schools) ? k.schools.filter(x => typeof x === 'string').slice(0, 2) : []
    } : null)).filter(Boolean)
  };
  if (!out.kits.length) return null;
  return JSON.stringify(out).length <= MAX_LINEUP_BYTES ? out : null;
}

function lineupJson(l) {
  const c = cleanLineup(l);
  return c ? JSON.stringify(c) : null;
}

module.exports = { cleanLineup, cleanDungeon, lineupJson };
