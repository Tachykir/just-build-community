'use strict';
// Legendary variants (Ancient / Cursed / Fused / Capstone): out on Live
// since Season 2 (1.0.10.79, unlocked by the World Map bosses). Off, the
// site's catalog, Glossary and the wiki would leave them out. A change here
// needs node tools/legendary-variants.js, node server/wiki/build-seed.js and
// a new CATALOG_GAME_SYNC_VERSION in seed.js.
module.exports = { VARIANTS_LIVE: true };
