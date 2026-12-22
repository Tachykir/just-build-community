// server/lib/inventory.js
//
// Styles held in a player's Inventory (user_inventory, see db.js):
// what counts as a style, its label, and the three moves every route
// shares - put one in, apply one to the account, check ownership.
// All of them take a pg client so they run inside the caller's
// transaction.

const { COSMETICS, isValidCosmeticKey } = require('./cosmetics');
const { LEGACY_CODE_ONLY_PACKS } = require('./spin-settings');

// Bloodweb predates the pack registry (own users.has_bloodweb column)
// but is a style like the others.
function isStyleKey(key) {
  return isValidCosmeticKey(key) || Object.prototype.hasOwnProperty.call(LEGACY_CODE_ONLY_PACKS, key);
}

function styleLabel(key) {
  if (COSMETICS[key]) return COSMETICS[key].label;
  return LEGACY_CODE_ONLY_PACKS[key] || key;
}

// Every style, for pickers ("I want style X").
function allStyles() {
  return Object.keys(LEGACY_CODE_ONLY_PACKS).concat(Object.keys(COSMETICS))
    .map((key) => ({ key, label: styleLabel(key) }));
}

// 'cosmetic:<key>' / 'bloodweb' (access_codes.grants) -> style key, or null.
function styleKeyFromGrants(grants) {
  if (grants === 'bloodweb') return 'bloodweb';
  if (typeof grants === 'string' && grants.startsWith('cosmetic:')) {
    const key = grants.slice('cosmetic:'.length);
    return isValidCosmeticKey(key) ? key : null;
  }
  return null;
}

async function addStyle(client, discordId, key, source, sourceRef) {
  const { rows } = await client.query(
    `INSERT INTO user_inventory (discord_id, item_type, item_key, source, source_ref)
     VALUES ($1, 'style', $2, $3, $4) RETURNING id`,
    [discordId, key, source, sourceRef == null ? null : String(sourceRef)]
  );
  return rows[0].id;
}

// Does the account already have this style applied?
function ownsStyle(userRow, key) {
  if (key === 'bloodweb') return !!userRow.has_bloodweb;
  return Array.isArray(userRow.cosmetics) && userRow.cosmetics.includes(key);
}

async function applyStyle(client, discordId, key) {
  if (key === 'bloodweb') {
    await client.query('UPDATE users SET has_bloodweb = TRUE WHERE discord_id = $1', [discordId]);
  } else {
    await client.query(
      `UPDATE users SET cosmetics = array_append(cosmetics, $2)
        WHERE discord_id = $1 AND NOT ($2 = ANY(cosmetics))`,
      [discordId, key]
    );
  }
}

module.exports = { isStyleKey, styleLabel, allStyles, styleKeyFromGrants, addStyle, ownsStyle, applyStyle };
