// server/lib/cosmetics.js
//
// Registry of general-purpose cosmetic bundles (Matrix Core, Neon
// Sakura, Interstellar and the ones after them below). Source Code
// sits in the Unique tier (code only, see spin-settings.js). Each is one all-or-nothing unlock (background +
// border + corners + font color + font) redeemed via its own code
// prefix, same permanent-once-redeemed model as site access and the
// legacy Bloodweb column.
//
// Bloodweb itself is NOT in this registry - it predates it and keeps
// its own dedicated users.has_bloodweb column so codes already issued
// for it keep working unchanged. These are additive and use the
// newer users.cosmetics TEXT[] column instead, so adding another pack
// later needs no migration - just another entry here.

const COSMETICS = {
  matrixcore: {
    key: 'matrixcore',
    codePrefix: 'ALPHACOSMETIC',
    label: 'Matrix Core'
  },
  neonsakura: {
    key: 'neonsakura',
    codePrefix: 'BUGHUNTER',
    label: 'Neon Sakura'
  },
  interstellar: {
    key: 'interstellar',
    codePrefix: 'BETACOSMETIC',
    label: 'Interstellar'
  },
  bloodknight: {
    key: 'bloodknight',
    codePrefix: 'CRIMSONOATH',
    label: 'Blood Knight'
  },
  arcanecosmos: {
    key: 'arcanecosmos',
    codePrefix: 'STARBINDER',
    label: 'Arcane Cosmos'
  },
  ancientwilds: {
    key: 'ancientwilds',
    codePrefix: 'WILDKEEPER',
    label: 'Ancient Wilds'
  },
  cyberglitch: {
    key: 'cyberglitch',
    codePrefix: 'NEONBREACH',
    label: 'Cyber Glitch'
  },
  blazingembers: {
    key: 'blazingembers',
    codePrefix: 'EMBERFORGE',
    label: 'Blazing Embers'
  },
  etchedrunes: {
    key: 'etchedrunes',
    codePrefix: 'RUNEBOUND',
    label: 'Etched Runes'
  },
  stormcaller: {
    key: 'stormcaller',
    codePrefix: 'THUNDERCALL',
    label: 'Stormcaller'
  },
  midashoard: {
    key: 'midashoard',
    codePrefix: 'GOLDHOARD',
    label: 'Midas Hoard'
  },
  holofoil: {
    key: 'holofoil',
    codePrefix: 'PRISMFOIL',
    label: 'Holo Foil'
  },
  glacialshatter: {
    key: 'glacialshatter',
    codePrefix: 'FROSTBREAK',
    label: 'Glacial Shatter'
  },
  abyssaltide: {
    key: 'abyssaltide',
    codePrefix: 'DEEPTIDE',
    label: 'Abyssal Tide'
  },
  solareclipse: {
    key: 'solareclipse',
    codePrefix: 'BLACKSUN',
    label: 'Solar Eclipse'
  },
  phantomveil: {
    key: 'phantomveil',
    codePrefix: 'VEILWALKER',
    label: 'Phantom Veil'
  },
  clockwork: {
    key: 'clockwork',
    codePrefix: 'GEARWRIGHT',
    label: 'Clockwork'
  },
  toxichazard: {
    key: 'toxichazard',
    codePrefix: 'HAZMAT',
    label: 'Toxic Hazard'
  },
  sourcecode: {
    key: 'sourcecode',
    codePrefix: 'HELLOWORLD',
    label: 'Source Code'
  },
  inkbrush: {
    key: 'inkbrush',
    codePrefix: 'SUMIINK',
    label: 'Ink and Brush'
  },
  ironsentinel: {
    key: 'ironsentinel',
    codePrefix: 'TARGETLOCK',
    label: 'Iron Sentinel'
  },
  borealis: {
    key: 'borealis',
    codePrefix: 'NORTHLIGHT',
    label: 'Aurora Borealis'
  },
  lanternfest: {
    key: 'lanternfest',
    codePrefix: 'SKYLANTERN',
    label: 'Lantern Festival'
  },
  openingnight: {
    key: 'openingnight',
    codePrefix: 'CURTAINCALL',
    label: 'Opening Night'
  },
  origami: {
    key: 'origami',
    codePrefix: 'PAPERFOLD',
    label: 'Origami'
  },
  sugarrush: {
    key: 'sugarrush',
    codePrefix: 'CANDYSHOP',
    label: 'Sugar Rush'
  },
  vinyllounge: {
    key: 'vinyllounge',
    codePrefix: 'NEEDLEDROP',
    label: 'Vinyl Lounge'
  },
  chalkboard: {
    key: 'chalkboard',
    codePrefix: 'CHALKDUST',
    label: 'Chalkboard'
  },
  blueprint: {
    key: 'blueprint',
    codePrefix: 'DRAFTSMAN',
    label: 'Blueprint'
  },
  dune: {
    key: 'dune',
    codePrefix: 'SANDWALKER',
    label: 'Dune'
  },
  seraphim: {
    key: 'seraphim',
    codePrefix: 'SERAPHWING',
    label: 'Seraphim'
  },
  zodiac: {
    key: 'zodiac',
    codePrefix: 'STARCHART',
    label: 'Zodiac'
  },
  eventhorizon: {
    key: 'eventhorizon',
    codePrefix: 'SINGULARITY',
    label: 'Event Horizon'
  },
  tsukuyomi: {
    key: 'tsukuyomi',
    codePrefix: 'MOONGATE',
    label: 'Tsukuyomi'
  },
  terrazzo: {
    key: 'terrazzo',
    codePrefix: 'MOSAIC',
    label: 'Terrazzo'
  },
  outrun: {
    key: 'outrun',
    codePrefix: 'NIGHTDRIVE',
    label: 'Outrun'
  },
  pharaoh: {
    key: 'pharaoh',
    codePrefix: 'GOLDENTOMB',
    label: 'Pharaoh'
  },
  overseer: {
    key: 'overseer',
    codePrefix: 'ALLSEEING',
    label: 'Overseer'
  },
  // The Jackpot tier's pack (0.01% per spin, see spin-settings.js).
  prismaticvoid: {
    key: 'prismaticvoid',
    codePrefix: 'VOIDPRISM',
    label: 'Prismatic Void'
  },
  // Unique (code only by default, see spin-settings.js).
  koipond: {
    key: 'koipond',
    codePrefix: 'KOIPOND',
    label: 'Koi Pond'
  },
  // Supporter styles: a thank-you for supporting Just Build (Buy Me a
  // Coffee). Unique and code only, locked there (spin-settings.js). One
  // SUPPORTER code unlocks all seven (SUPPORTER_BUNDLE below); each also
  // has its own prefix so the Generate form can still make a single one.
  fireflymeadow: { key: 'fireflymeadow', codePrefix: 'FIREFLY', label: 'Firefly Meadow' },
  butterflygarden: { key: 'butterflygarden', codePrefix: 'BUTTERFLY', label: 'Butterfly Garden' },
  forestspirits: { key: 'forestspirits', codePrefix: 'KODAMA', label: 'Forest Spirits' },
  cozycats: { key: 'cozycats', codePrefix: 'COZYCATS', label: 'Cozy Cats' },
  winterbirds: { key: 'winterbirds', codePrefix: 'WINTERBIRD', label: 'Winter Birds' },
  murmuration: { key: 'murmuration', codePrefix: 'STARLING', label: 'Starling Murmuration' },
  glowingtide: { key: 'glowingtide', codePrefix: 'GLOWTIDE', label: 'Glowing Tide' }
};

// One code, several packs: access_codes.grants = 'bundle:supporter'.
// Redeeming applies every pack in it at once (no Inventory items).
const BUNDLES = {
  supporter: {
    key: 'supporter',
    codePrefix: 'SUPPORTER',
    label: 'Supporter Styles',
    keys: ['fireflymeadow', 'butterflygarden', 'forestspirits', 'cozycats', 'winterbirds', 'murmuration', 'glowingtide']
  }
};

const COSMETIC_KEYS = Object.keys(COSMETICS);

function isValidCosmeticKey(key) {
  return COSMETIC_KEYS.includes(key);
}

// 'cosmetic:matrixcore' <-> 'matrixcore' - the grants column stores the
// prefixed form so it stays unambiguous next to 'access' and 'bloodweb'.
function grantsValueFor(key) {
  return `cosmetic:${key}`;
}

function keyFromGrantsValue(grants) {
  if (typeof grants !== 'string' || !grants.startsWith('cosmetic:')) return null;
  const key = grants.slice('cosmetic:'.length);
  return isValidCosmeticKey(key) ? key : null;
}

// 'bundle:supporter' -> the bundle, or null.
function bundleFromGrantsValue(grants) {
  if (typeof grants !== 'string' || !grants.startsWith('bundle:')) return null;
  const key = grants.slice('bundle:'.length);
  return Object.prototype.hasOwnProperty.call(BUNDLES, key) ? BUNDLES[key] : null;
}

module.exports = {
  COSMETICS,
  BUNDLES,
  bundleFromGrantsValue,
  COSMETIC_KEYS,
  isValidCosmeticKey,
  grantsValueFor,
  keyFromGrantsValue
};
