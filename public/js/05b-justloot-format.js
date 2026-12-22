  // =========================================================
  // JUST LOOT FORMAT (JL1) - export/import of Equipment slots to/from
  // Just Loot's own build-code format, distinct from this app's native
  // "Just Build" base64 code (05-build-import-export.js), which carries
  // "Items in your build" rather than what's equipped.
  //
  // Code shape: "JL1." + base64url(JSON), where the JSON is:
  //   { v: 1, name: "<build name>", slots: { <justLootSlotKey>: entry } }
  // and each `entry` is either:
  //   { c: "<catalog id>" }   - a Just Loot catalog (Legendary/Mythic) item
  //   { t: "<template id>" } - the same catalog id, written when Just
  //                            Loot can't resolve the collectible
  //   { n: "<name>", r: "<rarity lowercase>" } - a freeform/custom item
  //
  // Just Loot's catalog ids look like "core-<typeSlug>-<effectSlug>"
  // (e.g. "core-helmet-shatterStrike"). There's no shared catalog between
  // the two apps, so on import we try to resolve a "c" id against this
  // app's own LEGEND_MYTHIC_CATALOG by matching (slot type + effect
  // slug); if nothing matches, we fall back to a readable placeholder
  // built from the id itself so the slot still ends up filled with
  // *something* sensible rather than being silently dropped.
  //
  // The JL1 code itself carries no Depth/Quality/affix-value numbers at
  // all - only identity (name/type/rarity/effect). The player picks one
  // Depth and Quality for every imported item in a small modal before
  // the import runs (default Depth 10000 / Quality 100%, the "fully
  // rolled" roll this used to always assume - see IMPORT_ROLL_DEFAULTS).
  // Legendary/Mythic get their affix NAMES from this app's catalog match
  // (values computed at that roll); Epic (and any unresolved "c") gets
  // no affixes at all, since we have no source for what it actually
  // rolled.
  // =========================================================

  const JUSTLOOT_CODE_PREFIX = 'JL1.';

  // Just Loot slot key -> this app's slot key (data-slot attribute).
  const JUSTLOOT_TO_JB_SLOT = {
    mythic: 'mythic',
    helmet: 'helm',
    shoulders: 'shield',
    chest: 'chest',
    bracers: 'bracers',
    gloves: 'gloves',
    ring1: 'ring1',
    ring2: 'ring2',
    necklace: 'amulet',
    waist: 'waist',
    legs: 'legs',
    boots: 'boots',
    trinket1: 'trinket1',
    trinket2: 'trinket2',
    weapon: 'mainhand',
    offhand: 'offhand'
  };
  const JB_TO_JUSTLOOT_SLOT = Object.fromEntries(
    Object.entries(JUSTLOOT_TO_JB_SLOT).map(([jl, jb]) => [jb, jl])
  );

  // this app's item `type` -> the slug Just Loot uses for that gear
  // type in its catalog ids (distinct from the slot key - e.g. Ring
  // items use slot keys ring1/ring2 but the type slug is just "ring").
  const JB_TYPE_TO_JUSTLOOT_TYPE_SLUG = {
    'Helm': 'helmet',
    'Shoulders': 'shoulders',
    'Chest': 'chest',
    'Bracers': 'bracers',
    'Gloves': 'gloves',
    'Ring': 'ring',
    'Amulet': 'necklace',
    'Waist': 'waist',
    'Legs': 'legs',
    'Boots': 'boots',
    'Trinket': 'trinket',
    'Main Hand': 'weapon',
    'Off Hand': 'offhand'
  };
  const JUSTLOOT_TYPE_SLUG_TO_JB_TYPE = Object.fromEntries(
    Object.entries(JB_TYPE_TO_JUSTLOOT_TYPE_SLUG).map(([jb, slug]) => [slug, jb])
  );
  // A catalog id's type slug is taken from the slot itself (e.g.
  // "core-ring1-deepFreeze" carries "ring1", not "ring"), so accept
  // both the slot-key form and the bare type-slug form when parsing.
  Object.keys(JUSTLOOT_TO_JB_SLOT).forEach(slotKey => {
    const jbSlotKey = JUSTLOOT_TO_JB_SLOT[slotKey];
    const wantedType = SLOT_TYPE_MAP[jbSlotKey];
    if(wantedType && !JUSTLOOT_TYPE_SLUG_TO_JB_TYPE[slotKey]){
      JUSTLOOT_TYPE_SLUG_TO_JB_TYPE[slotKey] = wantedType;
    }
  });


  // ---- JUST LOOT'S OWN CATALOG IDS ----
  // Read straight out of the game bundle's string table (the item-name
  // i18n map in main.hbc - see the reverse-engineering workspace), so
  // this is Just Loot's real id list rather than a guess: all 104
  // catalog items, 86 Legendary and 18 Mythic, exactly the set this
  // app's own catalogue holds.
  //
  // Two things about the id shape that a "core-<type>-<effect>" rule
  // gets wrong, and which this table exists to cover:
  //
  //  - Rings and Trinkets are numbered in the id ("core-ring1-decay",
  //    "core-trinket2-tempest"). The number is part of the ITEM's id,
  //    not the slot it happens to sit in - Frozen Band is always
  //    "core-ring1-deepFreeze" even when equipped in ring2.
  //  - 14 of the 18 Mythics use a literal "-mythic" suffix instead of
  //    their effect ("core-trinket2-mythic" is Orb of Destiny). The
  //    suffix names the item, not just "some Mythic of this type", so
  //    Ring/Trinket Mythics resolve exactly like every other item and
  //    no longer need the old "ambiguous, use a placeholder" path. The
  //    other four (First Blood Cord, Iron Will Band, Blade of the Apex,
  //    Cuirass of the Bloodhunt) use effect slugs like the Legendaries do.
  //
  // A couple of Legendaries also have a slug that isn't their effect
  // name ("core-helmet-miasmaCrown", effect MIASMA), which the old
  // effect-slug match missed in both directions.
  const JUSTLOOT_CATALOG_ID_TO_NAME = {
    'core-helmet-execute': 'Helm of the First Hunter',
    'core-helmet-inferno': 'Crown of Eternal Flame',
    'core-helmet-lacerate': 'Crown of Gore',
    'core-helmet-miasmaCrown': 'Miasma Crown',
    'core-helmet-sanctuary': 'Helm of Sanctuary',
    'core-helmet-shatter': 'Bone King\'s Crown',
    'core-helmet-bloodfeast': 'Bloodfeast Crown',
    'core-helmet-briarskin': 'Briar Crown',
    'core-helmet-mythic': 'Crown of the Endless Winter',

    'core-shoulders-aegis': 'Aegis Mantle',
    'core-shoulders-bloodRush': 'Blooddrinker Pauldrons',
    'core-shoulders-overcharge': 'Storm Mantle',
    'core-shoulders-shadowEcho': 'Void Shoulders',
    'core-shoulders-spikeMantle': 'Spike Mantle',
    'core-shoulders-mythic': 'Titan\'s Burden',

    'core-chest-ambush': 'Shroud of Ambush',
    'core-chest-bloodlust': 'Sanguine Plate',
    'core-chest-iceArmor': 'Frostwoven Robe',
    'core-chest-livingFire': 'Infernal Chestguard',
    'core-chest-plagueheart': 'Plagueheart Carapace',
    'core-chest-stormheart': 'Conductor\'s Plate',
    'core-chest-thorns': 'Hollow Plate of Silence',
    'core-chest-sanguineFury': 'Sanguine Cuirass',
    'core-chest-bloodhunt': 'Cuirass of the Bloodhunt',
    'core-chest-mythic': 'Heart of the Mountain',

    'core-bracers-finisher': 'Execution Bindings',
    'core-bracers-spellSurge': 'Arcane Cuffs',
    'core-bracers-toxic': 'Venom Wraps',
    'core-bracers-mythic': 'Timebinder Wraps',

    'core-gloves-bileTouch': 'Bile-Tipped Gauntlets',
    'core-gloves-iceLance': 'Frozen Fingers',
    'core-gloves-ignite': 'Gloves of Embers',
    'core-gloves-layOnHands': 'Gauntlets of Mercy',
    'core-gloves-nightfall': 'Nightshackle Gauntlets',
    'core-gloves-precision': 'Assassin Gloves',
    'core-gloves-voltaicTouch': 'Voltaic Gauntlets',
    'core-gloves-wardbreaker': 'Wardbreaker Gauntlets',
    'core-gloves-razorwire': 'Razorwire Gauntlets',
    'core-gloves-vampiricTouch': 'Vampiric Grasp',
    'core-gloves-mythic': 'Hands of Infinity',

    'core-waist-evasiveFlow': 'Phantom Cord',
    'core-waist-firstBlood': 'First Blood Cord',
    'core-waist-ironbound': 'Girdle of the Bulwark',
    'core-waist-retribution': 'Warlord\'s Belt',

    'core-legs-aftermath': 'Shadowmarked Leggings',
    'core-legs-combustion': 'Flamestride Pants',
    'core-legs-necrotic': 'Gravewalker Leggings',
    'core-legs-static': 'Stormborn Legguards',
    'core-legs-mythic': 'Chrono Legguards',

    'core-boots-bulwark': 'Bulwark Greaves',
    'core-boots-flurry': 'Greaves of the Final Blow',
    'core-boots-frenzy': 'Crimson Greaves',
    'core-boots-glacialStep': 'Frostwalkers',
    'core-boots-hotPursuit': 'Ash Boots',
    'core-boots-shadowstep': 'Silent Boots',
    'core-boots-bloodthrill': 'Bloodthrill Treads',
    'core-boots-ironbark': 'Ironbark Greaves',
    'core-boots-mythic': 'Boots of Acceleration',

    'core-necklace-arcanePower': 'Ancient Charm',
    'core-necklace-beacon': 'Beacon of Hope',
    'core-necklace-bloodMagic': 'Crimson Charm',
    'core-necklace-deathMark': 'Pendant of the Prey',
    'core-necklace-thundercall': 'Stormborn Charm',
    'core-necklace-veilwalk': 'Veilwalk Charm',
    'core-necklace-livingBriar': 'Living Briar',
    'core-necklace-mythic': 'Soul Prism',

    'core-ring1-decay': 'Poison Ring',
    'core-ring1-deepFreeze': 'Frozen Band',
    'core-ring1-scorch': 'Burning Ring',
    'core-ring1-serratedEdge': 'Serrated Band',
    'core-ring1-voidStrike': 'Void Band',
    'core-ring1-exsanguinate': 'Exsanguinate Band',
    'core-ring1-mythic': 'Ring of Eternity',

    'core-ring2-divineLight': 'Holy Ring',
    'core-ring2-huntFocus': 'Band of the Kill',
    'core-ring2-ironWill': 'Iron Will Band',
    'core-ring2-leech': 'Vampire Band',
    'core-ring2-shockOvercharge': 'Thunder Ring',
    'core-ring2-mythic': 'Ring of Chaos',

    'core-trinket1-adrenaline': 'Adrenaline Idol',
    'core-trinket1-consecration': 'Consecrated Relic',
    'core-trinket1-iceNova': 'Frozen Crystal',
    'core-trinket1-meteorCore': 'Burning Ember',
    'core-trinket1-venomSurge': 'Poison Idol',
    'core-trinket1-mythic': 'Eye of Creation',

    'core-trinket2-arcaneEcho': 'Arcane Orb',
    'core-trinket2-hemorrhage': 'Blood Relic',
    'core-trinket2-overkill': 'Relic of the Last Breath',
    'core-trinket2-tempest': 'Storm Totem',
    'core-trinket2-mythic': 'Orb of Destiny',

    'core-weapon-apexPredator': 'Blade of the Apex',
    'core-weapon-coupDeGrace': 'Headsman\'s Blade',
    'core-weapon-deadlyToxin': 'Venom Fang',
    'core-weapon-hellfire': 'Infernal Blade',
    'core-weapon-openWounds': 'Bloodletter',
    'core-weapon-shatterStrike': 'Crimson Sword of Frost',
    'core-weapon-stormblade': 'Stormbreaker Blade',
    'core-weapon-crimsonStrike': 'Crimson Fang',
    'core-weapon-thornlance': 'Thornlance',
    'core-weapon-mythic': 'Worldbreaker',

    'core-offhand-frozenWall': 'Ice Shield',
    'core-offhand-lastStand': 'Blood Shield',
    'core-offhand-spellchain': 'Arcane Tome',
    'core-offhand-mythic': 'Mirror of Worlds',
  };

  // name (lowercased) -> catalog id, for export.
  const JUSTLOOT_NAME_TO_CATALOG_ID = {};
  Object.keys(JUSTLOOT_CATALOG_ID_TO_NAME).forEach(id => {
    JUSTLOOT_NAME_TO_CATALOG_ID[JUSTLOOT_CATALOG_ID_TO_NAME[id].toLowerCase()] = id;
  });

  // This app's catalogue entry for one of those ids, matched on the
  // item name the game itself uses. Returns null when the id is unknown
  // or the catalogue has been edited so the name no longer exists.
  function catalogEntryByJustLootId(catalogId){
    const knownName = JUSTLOOT_CATALOG_ID_TO_NAME[catalogId];
    if(!knownName) return null;
    const wanted = knownName.toLowerCase();
    return LEGEND_MYTHIC_CATALOG.find(it => String(it.name || '').toLowerCase() === wanted) || null;
  }

  // "SHATTER STRIKE" <-> "shatterStrike"
  function effectToSlug(effect){
    return (effect || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map((word, i) => i === 0 ? word : (word.charAt(0).toUpperCase() + word.slice(1)))
      .join('');
  }

  // "shatterStrike" -> "Shatter Strike" (readable fallback name only
  // NOT reversed back into an effect key, since casing splits are lossy
  // for slugs like "hp" or acronyms; only used when no catalog match).
  function slugToTitleCase(slug){
    const spaced = (slug || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2');
    return spaced
      .split(/\s+/)
      .filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  function base64UrlEncode(str){
    const b64 = base64EncodeUnicode(str);
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlDecode(b64url){
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    while(b64.length % 4) b64 += '=';
    return base64DecodeUnicode(b64);
  }

  // Finds this app's catalog entry a Just Loot "c" id most likely refers
  // to: same gear type + matching effect slug. Mythic slot ids that
  // don't encode a specific effect (e.g. "core-helmet-mythic") fall
  // back to "first Mythic entry of that type" instead.
  function findCatalogEntryForJustLootId(catalogId, jbSlotKey){
    // The game's own id list is exact, so it decides whenever it knows
    // the id - including every "-mythic" one, which the type-based
    // guess below could never tell apart for Rings and Trinkets.
    const known = catalogEntryByJustLootId(catalogId);
    if(known) return known;

    const parts = (catalogId || '').split('-');
    if(parts[0] !== 'core' || parts.length < 3) return null;

    const typeSlug = parts[1];
    const effectSlug = parts.slice(2).join('-');
    const wantedType = JUSTLOOT_TYPE_SLUG_TO_JB_TYPE[typeSlug] || SLOT_TYPE_MAP[jbSlotKey];
    if(!wantedType) return null;

    const candidates = LEGEND_MYTHIC_CATALOG.filter(it => it.type === wantedType);

    const byEffect = candidates.find(it => effectToSlug(it.effect) === effectSlug);
    if(byEffect) return byEffect;

    // "core-<type>-mythic" names a type, not an item. Some types have one
    // Mythic (Helm, Chest, ...) and that is safe to resolve; Trinket, Ring
    // and Main Hand have several, and picking the first silently equipped
    // the wrong one, which changes the whole build. Those stay unresolved
    // and the import reports them.
    if(effectSlug.toLowerCase() === 'mythic'){
      const mythics = candidates.filter(it => it.rarity === 'Mythic');
      if(mythics.length === 1) return mythics[0];
      return { ambiguousMythicType: wantedType };
    }
    return null;
  }

  // Depth and Quality given to every item of one Just Loot import (the
  // code has neither). Chosen in the "Import from Just Loot" modal
  // (05-build-import-export.js); these are its defaults and what any
  // caller that passes no roll gets. The limits are the Craft form's:
  // Depth 1-9999999 (#craft-depth), Quality 70-105% (#craft-quality blur).
  const IMPORT_ROLL_DEFAULTS = Object.freeze({ depth: 10000, qualityPct: 100 });
  const IMPORT_ROLL_LIMITS = Object.freeze({ depthMin: 1, depthMax: 9999999, qualityMin: 70, qualityMax: 105 });

  // "87.5" / "87,5%" / 100 -> a checked roll, or { error }. Quality keeps
  // up to 2 decimals, like the Craft form.
  function parseImportRoll(depthRaw, qualityRaw){
    const depthText = String(depthRaw == null ? '' : depthRaw).trim();
    const depth = /^\d+$/.test(depthText) ? Number(depthText) : NaN;
    if(!Number.isInteger(depth) || depth < IMPORT_ROLL_LIMITS.depthMin || depth > IMPORT_ROLL_LIMITS.depthMax){
      return { error: `Depth: whole number, ${IMPORT_ROLL_LIMITS.depthMin}-${IMPORT_ROLL_LIMITS.depthMax}.` };
    }
    const qualityText = String(qualityRaw == null ? '' : qualityRaw).trim().replace('%', '').replace(',', '.').trim();
    const quality = /^\d+(\.\d{1,2})?$/.test(qualityText) ? Number(qualityText) : NaN;
    if(!Number.isFinite(quality) || quality < IMPORT_ROLL_LIMITS.qualityMin || quality > IMPORT_ROLL_LIMITS.qualityMax){
      return { error: `Quality: ${IMPORT_ROLL_LIMITS.qualityMin}-${IMPORT_ROLL_LIMITS.qualityMax}%, up to 2 decimals.` };
    }
    return { roll: { depth, qualityPct: quality } };
  }

  // Same display the Craft form's Quality field gives on blur: comma
  // decimal, no trailing zeros, "%" - so an imported item reads exactly
  // like one crafted by hand (87.5 -> "87,5%", 100 -> "100%").
  function formatImportQuality(qualityPct){
    let display = Number(qualityPct).toFixed(2).replace('.', ',');
    display = display.replace(/,00$/, '').replace(/(,\d)0$/, '$1');
    return display + '%';
  }

  function importRollOrDefault(roll){
    return roll && Number.isFinite(roll.depth) && Number.isFinite(roll.qualityPct) ? roll : IMPORT_ROLL_DEFAULTS;
  }

  // Computes affixValues + score for `affixNames` at the import's roll,
  // mirroring applyQualityToValues()'s math exactly (see
  // 02-craft-form.js) but reading from a plain array of affix names
  // instead of the live Craft form DOM.
  function computeImportedAffixValuesAndScore(affixNames, type, rarityKey, element, hasEffect, roll, itemName){
    // Game formulas (02a-game-item-formulas.js) at the chosen Depth / Quality.
    const { depth, qualityPct } = importRollOrDefault(roll);
    const tiers = gameAffixTiers(type, rarityKey, affixNames, element, itemName);
    const affixValues = affixNames.map((affixName, i) => {
      if(!affixName) return '';
      const value = affixName === 'Defense'
        ? gameDefenseValue(rarityKey, depth, qualityPct)
        : gameAffixValue(affixName, rarityKey, depth, qualityPct, tiers[i]);
      return (value === null) ? '' : String(value);
    });
    const entries = affixNames.map((name, i) => ({ name, value: Number(affixValues[i]) || 0 }));
    const score = String(gameItemScore(depth, rarityKey, qualityPct, entries, !!hasEffect));
    return { affixValues, score };
  }

  // Builds this app's item shape from a resolved catalog entry at the
  // import's roll, affix names from the catalog entry with values
  // computed at that roll.
  function itemFromCatalogEntry(catalogEntry, roll){
    const { depth, qualityPct } = importRollOrDefault(roll);
    const rarityKey = catalogEntry.rarity.toLowerCase();
    const affixNames = (catalogEntry.affixes || []).slice();
    const { affixValues, score } = computeImportedAffixValuesAndScore(affixNames, catalogEntry.type, rarityKey, catalogEntry.element, !!catalogEntry.effect, roll, catalogEntry.name);

    return {
      name: catalogEntry.name,
      type: catalogEntry.type,
      rarity: catalogEntry.rarity,
      rarityKey,
      depth: String(depth),
      depthCustom: true,
      quality: formatImportQuality(qualityPct),
      score,
      affixes: affixNames,
      affixValues,
      effectName: formatEffectName(catalogEntry.effect),
      effectDescription: composeEffectDescription(getEffectDescription(catalogEntry.name)),
      reforged: false,
      reforgedAffixIndex: null,
      formulaVersion: GAME_ITEM_FORMULA_VERSION
    };
  }

  // Fallback for a "c" id with no catalog match, or any custom "{n, r}"
  // entry (typically Epic) - no affixes (we don't know what it actually
  // rolled), but the same Depth / Quality as the rest of the import.
  function itemFromNameAndRarity(name, rarity, jbSlotKey, roll){
    const { depth, qualityPct } = importRollOrDefault(roll);
    const type = SLOT_TYPE_MAP[jbSlotKey] || '';
    const rarityKey = (rarity || '').toLowerCase();
    const rarityLabel = rarityKey ? (rarityKey.charAt(0).toUpperCase() + rarityKey.slice(1)) : '';

    // Affixes unknown -> Score = the item's depth.
    const score = rarityKey ? String(depth) : '';

    return {
      name: name || 'Unknown Item',
      type,
      rarity: rarityLabel,
      rarityKey,
      depth: String(depth),
      depthCustom: true,
      quality: formatImportQuality(qualityPct),
      score,
      affixes: [],
      affixValues: [],
      effectName: '',
      effectDescription: '',
      reforged: false,
      reforgedAffixIndex: null
    };
  }

  function resolveJustLootEntry(entry, jbSlotKey, notes, roll){
    if(!entry || typeof entry !== 'object') return null;
    // Just Loot writes { t: "<template id>" } for a catalog item whose
    // collectible id it can't resolve; template ids are the same
    // "core-<type>-<effect>" ids, so it reads like a "c" entry.
    if(!(typeof entry.c === 'string' && entry.c) && typeof entry.t === 'string' && entry.t) entry = { c: entry.t };

    if(typeof entry.c === 'string' && entry.c){
      const catalogEntry = findCatalogEntryForJustLootId(entry.c, jbSlotKey);
      if(catalogEntry && catalogEntry.ambiguousMythicType){
        if(notes) notes.push(`the code doesn't say which Mythic ${catalogEntry.ambiguousMythicType} you had, so that slot is a placeholder`);
        return itemFromNameAndRarity(`Mythic ${catalogEntry.ambiguousMythicType} (pick one)`, 'Mythic', jbSlotKey, roll);
      }
      if(catalogEntry) return itemFromCatalogEntry(catalogEntry, roll);
      // Unresolvable catalog id - still produce something so the slot
      // isn't silently skipped. "core-<type>-mythic" style ids default
      // to Mythic; everything else we can't identify defaults to
      // Legendary, since "c" ids are only ever used for catalog
      // (Legendary/Mythic) items in Just Loot.
      const effectSlug = entry.c.split('-').slice(2).join('-');
      const guessedRarity = effectSlug.toLowerCase() === 'mythic' ? 'Mythic' : 'Legendary';
      return itemFromNameAndRarity(slugToTitleCase(effectSlug) || 'Unknown Item', guessedRarity, jbSlotKey, roll);
    }

    if(typeof entry.n === 'string' && entry.n){
      // A catalog item by its game name (a base with variants, a variant,
      // or a Forged one - "Bloodforged Bloodfeast Crown"): the full item.
      const want = entry.n.trim().toLowerCase();
      const list = typeof LEGEND_MYTHIC_CATALOG !== 'undefined' ? LEGEND_MYTHIC_CATALOG : [];
      let forged = false;
      let cat = list.find(it => it.name.toLowerCase() === want);
      if(!cat){
        const m = /^(\w+forged) (.+)$/i.exec(entry.n.trim());
        if(m){ cat = list.find(it => it.rarity === 'Legendary' && it.name.toLowerCase() === m[2].toLowerCase()); forged = !!cat; }
      }
      if(cat){ const it = itemFromCatalogEntry(cat, roll); if(forged) it.forged = true; return it; }
      return itemFromNameAndRarity(entry.n, entry.r || '', jbSlotKey, roll);
    }

    return null;
  }

  // Tries to identify a this-app catalog entry an equipped item actually
  // matches (name + type + rarity + effect all equal), so export can
  // emit a proper Just Loot "c" id instead of a "{n, r}" fallback.
  function findJustLootCatalogIdForItem(item){
    if(!item) return null;
    const rarityKey = (item.rarityKey || '').toLowerCase();
    if(rarityKey !== 'legendary' && rarityKey !== 'mythic') return null;

    // The game names the item, so its own id table answers directly -
    // no guessing at ring1/ring2, trinket1/trinket2 or "-mythic".
    const knownId = JUSTLOOT_NAME_TO_CATALOG_ID[String(item.name || '').toLowerCase()];
    if(knownId) return knownId;

    const match = LEGEND_MYTHIC_CATALOG.find(it =>
      it.type === item.type &&
      it.rarity === item.rarity &&
      it.name === item.name &&
      formatEffectName(it.effect) === (item.effectName || '')
    );
    if(!match) return null;

    const byName = JUSTLOOT_NAME_TO_CATALOG_ID[String(match.name || '').toLowerCase()];
    if(byName) return byName;

    const typeSlug = JB_TYPE_TO_JUSTLOOT_TYPE_SLUG[match.type];
    if(!typeSlug) return null;
    const guessed = `core-${typeSlug}-${effectToSlug(match.effect)}`;
    // A constructed id is only worth emitting if it's one Just Loot
    // actually knows; otherwise the entry goes out as a plain name so
    // the other app shows something instead of choking on the id.
    return JUSTLOOT_CATALOG_ID_TO_NAME[guessed] ? guessed : null;
  }

  // A carried item keeps only its identity (name + effect), never affixes,
  // so it is matched on those rather than through findJustLootCatalogIdForItem().
  function findJustLootCatalogIdForCarry(carryItem){
    if(!carryItem) return null;
    const wantedEffect = String(carryItem.effectName || '').toLowerCase();
    const match = LEGEND_MYTHIC_CATALOG.find(it =>
      it.name === carryItem.name ||
      String(it.effect || '').toLowerCase() === wantedEffect
    );
    if(!match) return null;
    const byName = JUSTLOOT_NAME_TO_CATALOG_ID[String(match.name || '').toLowerCase()];
    if(byName) return byName;
    const typeSlug = JB_TYPE_TO_JUSTLOOT_TYPE_SLUG[match.type];
    if(!typeSlug) return null;
    const guessed = `core-${typeSlug}-${effectToSlug(match.effect)}`;
    return JUSTLOOT_CATALOG_ID_TO_NAME[guessed] ? guessed : null;
  }

  // In the game a Legendary variant (Ancient / Cursed / Fused / Capstone)
  // and a Forged item keep their base item's collectible id, and an import
  // takes the highest-depth item with that id - so a "c" for a base item
  // that has variants can equip one of its variants instead. Such an item
  // goes out by its exact name (the import matches names exactly): the
  // base's own name, or the Forged one ("Bloodforged Bloodfeast Crown").
  const FORGED_PREFIX = { frost: 'Frostforged', lightning: 'Stormforged', burn: 'Fireforged', poison: 'Venomforged', shadow: 'Shadowforged', vampire: 'Bloodforged', bleed: 'Crimsonforged', execute: 'Doomforged', thorns: 'Thornforged' };
  function baseHasVariants(name){
    if(typeof LEGENDARY_VARIANTS === 'undefined') return false;
    const n = String(name || '').trim().toLowerCase();
    return LEGENDARY_VARIANTS.some(v => String(v.base || '').toLowerCase() === n);
  }
  function gameItemName(item){
    if(!item.forged) return item.name;
    const cat = (typeof LEGEND_MYTHIC_CATALOG !== 'undefined' ? LEGEND_MYTHIC_CATALOG : []).find(it => it.name === item.name && it.rarity === 'Legendary');
    const prefix = FORGED_PREFIX[(cat && cat.element) || item.element];
    return prefix ? `${prefix} ${item.name}` : item.name;
  }
  function justLootEntryForItem(item){
    const catalogId = findJustLootCatalogIdForItem(item);
    const isVariant = typeof legendaryVariantOf === 'function' && legendaryVariantOf(item.name);
    if(catalogId && !isVariant && baseHasVariants(item.name)) return { n: gameItemName(item), r: 'legendary' };
    if(catalogId) return { c: catalogId };
    return { n: gameItemName(item) || 'Unknown Item', r: (item.rarityKey || '').toLowerCase() || 'common' };
  }

  // ---- EXPORT: current Equipment slots -> JL1 code ----
  function buildJustLootExportCode(buildName){
    const slots = {};
    equippedBySlot.forEach((itemId, jbSlotKey) => {
      const entry = itemsRegistry.get(itemId);
      if(!entry || !entry.data) return;
      const jlSlotKey = JB_TO_JUSTLOOT_SLOT[jbSlotKey];
      if(!jlSlotKey) return;
      slots[jlSlotKey] = justLootEntryForItem(entry.data);
    });

    const payload = { v: 1, name: buildName || '', slots };

    // Pet and its carried item, in Just Loot's own shape. Level is not
    // part of that format, so it is dropped on the way out.
    const pet = typeof window.__getBattlePetSnapshot === 'function'
      ? window.__getBattlePetSnapshot()
      : null;
    if(pet && pet.speciesId){
      payload.pet = { s: pet.speciesId, r: (pet.rarity || 'common').toLowerCase() };
      // (no Cursed / Ancient / Fused carry: the game's share code drops it since 1.0.11)
      const carryOk = pet.carryItem && (typeof petCanCarryItem !== 'function' || petCanCarryItem(pet.carryItem.name));
      const carryId = carryOk ? findJustLootCatalogIdForCarry(pet.carryItem) : null;
      // (a base item with variants: by its name, as for the slots above)
      if(carryId) payload.carry = baseHasVariants(pet.carryItem.name) && !(typeof legendaryVariantOf === 'function' && legendaryVariantOf(pet.carryItem.name)) ? { n: pet.carryItem.name, r: 'legendary' } : { c: carryId };
    }

    // Season 1: the Dungeon kit rune rides along as an extra key the game
    // ignores ({ dg: { r: runeId, l: level } }), only in Dungeon mode.
    if(typeof window.__getNormMode === 'function' && window.__getNormMode() === 'dungeon' && typeof window.__getDungeonRune === 'function'){
      const r = window.__getDungeonRune();
      payload.dg = { r: r.rune || '', l: r.level || 1 };
    }

    return JUSTLOOT_CODE_PREFIX + base64UrlEncode(JSON.stringify(payload));
  }

  // ---- IMPORT: JL1 code -> equips matching slots (adding the backing
  // items to "Items in your build" first, same as any equipped item
  // needs to exist there). Two steps so a bad code is reported before
  // the Depth / Quality modal opens, and nothing is touched until the
  // player confirms it:
  //   readJustLootCode(raw)            -> payload, or throws a
  //                                        user-facing message
  //   applyJustLootPayload(payload, roll) -> { name, slotCount, pet, notes }
  // parseAndApplyJustLootCode(raw, roll) does both. ----
  function parseAndApplyJustLootCode(raw, roll){
    return applyJustLootPayload(readJustLootCode(raw), roll);
  }

  // The game's share text puts a title in front of the code ("FROST
  // EXECUTE — import this build in Just Loot:" + newline + "JL1.…"), and
  // chat apps can wrap a long code over several lines. Only the code
  // counts: it is found wherever it starts. Read first up to the first
  // space or line break; if that doesn't decode, again with the
  // following lines joined on (a wrapped code).
  const JUSTLOOT_CODE_RE = /JL1\.((?:[A-Za-z0-9_\-+/=]|\s(?=[A-Za-z0-9_\-+/=]))+)/;

  function readJustLootCode(raw){
    const match = String(raw || '').match(JUSTLOOT_CODE_RE);
    if(!match){
      throw new Error('That doesn\'t look like a Just Loot code (no "JL1." code found).');
    }

    const whole = match[1];
    const candidates = [whole.split(/\s/)[0], whole.replace(/\s+/g, '')];
    let payload = null;
    for(const body of candidates){
      try{
        payload = JSON.parse(base64UrlDecode(body));
        break;
      } catch(e){ /* try the next reading */ }
    }
    if(payload === null){
      throw new Error('That code could not be read - check it was copied in full.');
    }

    if(!payload || typeof payload !== 'object' || !payload.slots || typeof payload.slots !== 'object'){
      throw new Error('That code doesn\'t contain a valid Just Loot build.');
    }
    return payload;
  }

  function applyJustLootPayload(payload, roll){
    const notes = [];
    let slotCount = 0;
    Object.keys(payload.slots).forEach(jlSlotKey => {
      const jbSlotKey = JUSTLOOT_TO_JB_SLOT[jlSlotKey];
      if(!jbSlotKey) return; // unrecognized slot key - skip rather than fail the whole import

      const item = resolveJustLootEntry(payload.slots[jlSlotKey], jbSlotKey, notes, roll);
      if(!item) return;

      const id = String(++itemIdCounter);
      addItemToBuildList(item, id);
      equippedBySlot.set(jbSlotKey, id);
      slotCount++;
    });

    refreshAllEquippedSlots();

    const pet = applyJustLootPet(payload, notes);
    // Dungeon rune (Just Build's own extra key, see the export above).
    if(payload && payload.dg && typeof payload.dg === 'object' && typeof window.__setDungeonRune === 'function'){
      window.__setDungeonRune({ rune: payload.dg.r || null, level: payload.dg.l });
      if(typeof window.__setNormMode === 'function') window.__setNormMode('dungeon');
    }

    return {
      name: typeof payload.name === 'string' ? payload.name : '',
      slotCount,
      pet,
      notes
    };
  }

  // Just Loot ships the pet next to the slots: { pet: { s, r }, carry: { c } }.
  // Its code carries no pet level, so the level is set to the lowest one
  // that makes the build work: 25 when something is carried (carrying
  // unlocks there), 1 otherwise. The import says so rather than pretending.
  function applyJustLootPet(payload, notes){
    const petRaw = payload && payload.pet;
    if(!petRaw || typeof petRaw !== 'object' || !petRaw.s) return null;
    if(typeof window.__setBattlePet !== 'function') return null;

    const carryRaw = payload.carry;
    let carryItem = null;
    if(carryRaw && typeof carryRaw.c === 'string' && carryRaw.c){
      const catalogEntry = findCatalogEntryForJustLootId(carryRaw.c, null);
      if(catalogEntry && !catalogEntry.ambiguousMythicType && catalogEntry.rarity === 'Legendary'){
        carryItem = {
          name: catalogEntry.name,
          type: catalogEntry.type,
          rarity: 'Legendary',
          rarityKey: 'legendary',
          effectName: catalogEntry.effect,
          affixes: [],
          affixValues: []
        };
      } else if(notes){
        notes.push('the carried item could not be matched to a Legendary in this catalogue');
      }
    }

    const rarity = String(petRaw.r || '').toLowerCase();
    const level = carryItem ? 25 : 1;
    window.__setBattlePet({
      speciesId: String(petRaw.s),
      rarity: rarity || 'common',
      level,
      carryItem
    });
    if(notes) notes.push(`pet level isn't in the code, so it was set to ${level}`);
    return { speciesId: String(petRaw.s), rarity, level, carryItem };
  }
