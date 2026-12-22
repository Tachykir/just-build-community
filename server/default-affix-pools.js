// server/default-affix-pools.js
//
// Default "which affixes can roll on this item type" pools, one entry
// per item type - the server-side source of truth backing the Admin
// Panel's Affix Pools editor.
//
// IMPORTANT: this only covers the ORDINARY, admin-editable affix list
// (what AFFIX_POOL[type].pool holds in public/js/02-craft-form.js).
// It deliberately does NOT cover fixedHealth/hasDefense - those two
// flags control how many affix SLOTS an item type has (not just which
// names can fill them) and are left as fixed, non-editable frontend
// constants to avoid admin edits silently changing slot counts.
//
// Only overrides are ever stored (see affix_pool_overrides table in
// db.js) - an item type with no row here simply falls back to this
// default list, same pattern as server/default-formulas.js.
//
// Keep this in sync with AFFIX_POOL in public/js/02-craft-form.js if
// that list ever changes (e.g. a new item type or a new affix name).

const DEFAULT_AFFIX_POOLS = {
  'Helm': ['Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating','Dodge Rating','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Shoulders': ['Attack Power','Spell Power','Critical Rating','Crit Damage','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Amulet': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Resist Rating','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Chest': ['Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating','Dodge Rating','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Bracers': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating','Dodge Rating','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Gloves': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating','Dodge Rating','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery','Life Steal Rating','Attack Speed Rating'],
  'Waist': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating','Dodge Rating','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Legs': ['Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating','Dodge Rating','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Boots': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating','Dodge Rating','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Ring': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Resist Rating','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery','Life Steal Rating','Attack Speed Rating'],
  'Trinket': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Resist Rating','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery'],
  'Main Hand': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Resist Rating','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery','Life Steal Rating','Attack Speed Rating'],
  'Off Hand': ['Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Resist Rating','Armor','Frost Mastery','Bleed Mastery','Execute Mastery','Fire Mastery','Holy Mastery','Lightning Mastery','Poison Mastery','Shadow Mastery','Thorns Mastery','Vampire Mastery']
};

// Every affix name an admin can toggle on/off for a given item type.
// Defense is excluded on purpose (see the file-level comment above
// it's a fixed-slot flag, not part of the editable pool). Health IS
// included here even though some item types also treat it as a fixed
// first slot (fixedHealth: true) - for the item types where
// fixedHealth is false (Amulet, Bracers, Gloves, Ring, Trinket, Main
// Hand), 'Health' is an ordinary, togglable pool entry like any other.
const ALL_TOGGLEABLE_AFFIXES = [
  'Health','Attack Power','Spell Power','Critical Rating','Crit Damage','Block Rating',
  'Dodge Rating','Resist Rating','Armor','Life Steal Rating',
  'Attack Speed Rating','Frost Mastery','Fire Mastery','Lightning Mastery',
  'Execute Mastery','Bleed Mastery','Vampire Mastery','Thorns Mastery',
  'Shadow Mastery','Holy Mastery','Poison Mastery'
];

module.exports = { DEFAULT_AFFIX_POOLS, ALL_TOGGLEABLE_AFFIXES };
