// server/lib/intro-stats.js
//
// The four numbers in the Introduction page's fact strip (Legendary
// effects, Mythic effects, Pet species, Themes). Pet species also
// fills the "All N species" heading above it. Admin -> Site ->
// Introduction, stored as one JSON row in site_settings. Anything
// missing or invalid falls back to its default (the numbers the page
// had hard-coded), so a bad row can never break the page.

const SETTINGS_KEY = 'introStats';

const FIELDS = Object.freeze([
  { key: 'legendaryEffects', label: 'Legendary effects', def: 74 },
  { key: 'mythicEffects', label: 'Mythic effects', def: 17 },
  { key: 'petSpecies', label: 'Pet species', def: 44 },
  { key: 'themes', label: 'Themes', def: 11 }
]);
const MAX_VALUE = 9999;

// Same rule as spin-settings.js: Number(null) / Number('') are 0, so
// only real numbers and numeric strings count.
function toInt(value) {
  let n = NaN;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && value.trim() !== '') n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= MAX_VALUE ? n : null;
}

function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  FIELDS.forEach(f => {
    const n = toInt(src[f.key]);
    out[f.key] = n === null ? f.def : n;
  });
  return out;
}

// Strict: a typo in the admin form is reported, not replaced.
function parseAdminInput(body) {
  const b = body && typeof body === 'object' ? body : {};
  const out = {};
  for (const f of FIELDS) {
    const n = toInt(b[f.key]);
    if (n === null) return { error: `${f.label}: whole number, 0-${MAX_VALUE}.` };
    out[f.key] = n;
  }
  return { stats: out };
}

async function loadIntroStats(db) {
  try {
    const { rows } = await db.query('SELECT value FROM site_settings WHERE key = $1', [SETTINGS_KEY]);
    return normalize(rows.length ? JSON.parse(rows[0].value) : null);
  } catch (err) {
    console.error('[intro-stats] load failed, using defaults:', err.message);
    return normalize(null);
  }
}

async function saveIntroStats(db, stats) {
  await db.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [SETTINGS_KEY, JSON.stringify(stats)]
  );
}

module.exports = { FIELDS, MAX_VALUE, normalize, parseAdminInput, loadIntroStats, saveIntroStats };
