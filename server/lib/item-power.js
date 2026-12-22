// server/lib/item-power.js
//
// Item Power (the game's calculateItemAffixPower, bundle 8a7005f2) on the
// server, for the share card. The formula and its stat tables live in
// public/js/02a-game-item-formulas.js, which the browser loads as a
// plain script; it is evaluated here once in its own context so both
// sides always compute the same number.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

let formulas = null;
function load() {
  if (formulas) return formulas;
  const file = path.join(__dirname, '..', '..', 'public', 'js', '02a-game-item-formulas.js');
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8') + '\n;this.__powerOf = gameItemPowerOf;', ctx, { filename: file });
  formulas = { powerOf: ctx.__powerOf };
  return formulas;
}

// Power of one stored item (item.data shape), or null.
function itemPower(item) {
  try {
    const v = load().powerOf(item);
    return Number.isFinite(v) ? v : null;
  } catch (err) {
    console.error('[item-power] failed:', err.message);
    return null;
  }
}

// Average Power of a build's equipment rows ({ item }), or null.
function averagePower(equipment) {
  const powers = (Array.isArray(equipment) ? equipment : [])
    .map((e) => (e && e.item ? itemPower(e.item) : null))
    .filter((v) => v !== null);
  return powers.length ? Math.round(powers.reduce((a, b) => a + b, 0) / powers.length) : null;
}

module.exports = { itemPower, averagePower };
