  // =========================================================
  // EQUIPMENT SLOTS - assign items from the build
  // =========================================================
  // Each slot accepts items whose `type` matches the slot's item type
  // (see SLOT_TYPE_MAP), with one exception: any item with rarity Mythic
  // goes into the Mythic slot instead of its normal type-based slot,
  // regardless of what type it is.
  const SLOT_TYPE_MAP = {
    helm: 'Helm',
    shield: 'Shoulders',
    chest: 'Chest',
    bracers: 'Bracers',
    gloves: 'Gloves',
    ring1: 'Ring',
    ring2: 'Ring',
    amulet: 'Amulet',
    waist: 'Waist',
    legs: 'Legs',
    boots: 'Boots',
    trinket1: 'Trinket',
    trinket2: 'Trinket',
    mainhand: 'Main Hand',
    offhand: 'Off Hand'
    // 'mythic' slot has no fixed type - it accepts any Mythic item.
  };

  const equippedBySlot = new Map(); // slotKey -> itemId

  const EQUIPPED_STORAGE_KEY = 'justbuild_equipped_slots';

  // Items tab: rows of equipped items carry .is-equipped and, in "Items
  // in your build", a tag: "Equipped" - or, with a PvP / Dungeon lineup
  // open, one tag per kit wearing it ("Kit 2 · Bleed", the kit on screen
  // filled in). Called whenever what is equipped changes.
  function markEquippedItemRows(){
    const ids = new Set(Array.from(equippedBySlot.values()).map(String));
    const kitMap = typeof window.__lineupItemKits === 'function' ? window.__lineupItemKits() : null;
    document.querySelectorAll('.built-item-row[data-item-id]').forEach(row => {
      const id = String(row.dataset.itemId);
      const kits = kitMap ? (kitMap.get(id) || []) : [];
      row.classList.toggle('is-equipped', kitMap ? kits.length > 0 : ids.has(id));
      if(!row.closest('#build-items-list')) return;
      const info = row.querySelector('.built-item-info');
      if(!info) return;
      let tags = info.querySelector('.built-item-equip-tags');
      const list = kitMap
        ? kits.map(k => ({ text: `Kit ${k.kit + 1}${k.label ? ' · ' + k.label : ''}`, color: k.color, active: k.active }))
        : (ids.has(id) ? [{ text: 'Equipped', active: true }] : []);
      if(!list.length){ if(tags) tags.remove(); return; }
      if(!tags){
        tags = document.createElement('span');
        tags.className = 'built-item-equip-tags';
        info.appendChild(tags);
      }
      tags.replaceChildren(...list.map(t => {
        const el = document.createElement('span');
        el.className = 'built-item-equip-tag' + (t.active ? ' is-active' : '');
        if(t.color) el.style.setProperty('--kit-color', t.color);
        el.textContent = t.text;
        if(kitMap) el.title = t.active ? 'In the kit on screen' : 'In another kit of your lineup';
        return el;
      }));
    });
  }
  window.__markEquippedItemRows = markEquippedItemRows;
  // Kit names change with the lineup (46-equipment-lineup.js).
  document.addEventListener('jb:lineup-change', () => markEquippedItemRows());

  function saveEquippedToStorage(){
    markEquippedItemRows();
    try{
      const obj = {};
      equippedBySlot.forEach((itemId, slotKey) => { obj[slotKey] = itemId; });
      localStorage.setItem(EQUIPPED_STORAGE_KEY, JSON.stringify(obj));
    } catch(e){
      // Storage unavailable - equipped slots just won't persist across reloads.
    }
  }

  function loadEquippedFromStorage(){
    try{
      const raw = localStorage.getItem(EQUIPPED_STORAGE_KEY);
      if(!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch(e){
      return null;
    }
  }

  // ---- NOTES (Equipment tab) - persisted separately so the "restore
  // your unsaved build?" banner in 09-app-init.js can bring the notes
  // text back too, not just the items/equipped slots. Uses the id
  // (rather than the shared .notes-textarea class, which several
  // unrelated modal fields also use) so this always targets the
  // build-notes field specifically. ----
  const NOTES_STORAGE_KEY = 'justbuild_build_notes';

  function saveNotesToStorage(){
    try{
      const notesEl = document.getElementById('build-notes-textarea');
      localStorage.setItem(NOTES_STORAGE_KEY, notesEl ? notesEl.value : '');
    } catch(e){
      // Storage unavailable - notes just won't persist across reloads.
    }
  }

  function loadNotesFromStorage(){
    try{
      return localStorage.getItem(NOTES_STORAGE_KEY) || '';
    } catch(e){
      return '';
    }
  }

  const buildNotesTextarea = document.getElementById('build-notes-textarea');
  if(buildNotesTextarea){
    buildNotesTextarea.addEventListener('input', saveNotesToStorage);
  }

  const equipPickerOverlay = document.getElementById('equip-picker-overlay');
  const equipPickerTitle = document.getElementById('equip-picker-title');
  const equipPickerHint = document.getElementById('equip-picker-hint');
  const equipPickerList = document.getElementById('equip-picker-list');
  const equipPickerEmpty = document.getElementById('equip-picker-empty');
  const equipPickerClose = document.getElementById('equip-picker-close');
  const equipPickerModal = equipPickerOverlay ? equipPickerOverlay.querySelector('.modal') : null;

  let activeEquipSlotKey = null;

  // ---- DESKTOP: picker as a small popover under the slot ----
  // On a phone the picker stays a full-screen sheet (mobile.css turns
  // every .modal into one), but on a desktop window a full-width modal
  // for "pick one of these items" hides the very gear grid and stats
  // panel the choice is being made against. Above this breakpoint the
  // same markup is re-anchored under the clicked slot instead; the
  // overlay stays in place (transparent) so click-outside still closes.
  // Popover mode is "anything that is not the phone layout" (see
  // PHONE_LAYOUT_MQ in 01-ui-core.js), so a phone turned sideways keeps
  // the full-screen sheet rather than a 320px popover on a 390px-tall
  // screen. Negated in JS rather than in the query itself: the phone
  // query is a comma list, and "not" would only negate its first half.
  const EQUIP_POPOVER_MQ = window.PHONE_LAYOUT_MQ || '(max-width: 820px)';
  const EQUIP_POPOVER_GAP = 8;
  const EQUIP_POPOVER_EDGE = 10;

  function isEquipPopoverMode(){
    return !!equipPickerModal && !window.matchMedia(EQUIP_POPOVER_MQ).matches;
  }

  function isHoverPointer(){
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }

  // Places the popover under the slot it belongs to, flipping above it
  // (or clamping to the viewport) when there isn't room below. Runs on
  // open and again on scroll/resize so it stays stuck to its slot.
  function positionEquipPopover(){
    if(!equipPickerModal || !activeEquipSlotKey) return;
    const slotEl = getSlotEl(activeEquipSlotKey);
    if(!slotEl) return;

    const slotRect = slotEl.getBoundingClientRect();
    const rect = equipPickerModal.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    let left = slotRect.left + slotRect.width / 2 - w / 2;
    left = Math.min(Math.max(EQUIP_POPOVER_EDGE, left), Math.max(EQUIP_POPOVER_EDGE, window.innerWidth - w - EQUIP_POPOVER_EDGE));

    let top = slotRect.bottom + EQUIP_POPOVER_GAP;
    if(top + h > window.innerHeight - EQUIP_POPOVER_EDGE){
      const above = slotRect.top - EQUIP_POPOVER_GAP - h;
      top = above >= EQUIP_POPOVER_EDGE
        ? above
        : Math.max(EQUIP_POPOVER_EDGE, window.innerHeight - h - EQUIP_POPOVER_EDGE);
    }

    equipPickerModal.style.left = Math.round(left) + 'px';
    equipPickerModal.style.top = Math.round(top) + 'px';
  }

  // The list's max-height is an inline style in the markup, so the
  // shorter popover cap has to be written the same way to win over it.
  function equipPickerPopoverListCap(){
    return Math.max(180, Math.min(320, window.innerHeight - 220)) + 'px';
  }

  function clearEquipPopoverPosition(){
    if(!equipPickerModal) return;
    equipPickerModal.style.left = '';
    equipPickerModal.style.top = '';
  }

  // ---- PVP MODE ----
  // While on, every equipped item's stats/Score are read from its PvP
  // variant (affixes+Score recomputed as if it dropped at depth 10000
  // see computePvpAffixesAndScore in 02-craft-form.js) instead of its
  // normal values. Turning it back off goes straight back to the item's
  // original numbers - nothing about the item itself is ever modified,
  // this only changes which of its two pre-computed number sets
  // computeEquippedStats()/getAverageEquippedScore() read from.
  let pvpModeEnabled = false;
  // Season 1: the switch has three positions - 'pvp' (left), 'off'
  // (middle), 'dungeon' (right). Both PvP and Dungeon rescale gear to
  // depth 10000 (pvpModeEnabled), only the
  // HP / resist rules differ: PvP = Arena V2 HP normalization and the 90%
  // resist cap, Dungeon = the Dungeon kit numbers (quality power and the
  // party power multiplier, see dungeonKitAdjust below).
  let normMode = 'off';

  // Returns the affix-value array to use for this item given the current
  // PvP mode - the PvP set if present, otherwise falls back to the
  // item's normal affixValues (covers the rare case of a very old
  // imported item with no rarity/quality, which computePvpAffixesAndScore
  // couldn't compute a PvP variant for).
  function getItemAffixValues(item){
    if(pvpModeEnabled && typeof ensurePvpVariant === 'function') ensurePvpVariant(item);
    if(pvpModeEnabled && Array.isArray(item.pvpAffixValues)) return item.pvpAffixValues;
    return item.affixValues || [];
  }

  // Power of the item as it counts right now (PvP variant in PvP mode).
  function getItemPowerValue(item){
    if(pvpModeEnabled && typeof ensurePvpVariant === 'function') ensurePvpVariant(item);
    return typeof window.__itemPowerOf === 'function' ? window.__itemPowerOf(item) : null;
  }

  function getItemScoreValue(item){
    if(pvpModeEnabled && typeof ensurePvpVariant === 'function') ensurePvpVariant(item);
    if(pvpModeEnabled && item.pvpScore !== undefined && item.pvpScore !== '') return item.pvpScore;
    return item.score;
  }

  // Wired down here (after refreshAllEquippedSlots is defined below) via
  // a plain DOMContentLoaded-safe lookup - this file's script tag runs
  // after the Equipment partial's HTML is already in the DOM, so the
  // element exists by the time this line runs.
  const normModeEl = document.getElementById('norm-mode');
  const normModeSwitch = document.getElementById('pvp-mode-switch');
  const NORM_MODES = ['pvp', 'off', 'dungeon'];
  function renderNormMode(){
    if(normModeEl) normModeEl.setAttribute('data-mode', normMode);
    if(normModeSwitch){
      normModeSwitch.setAttribute('aria-valuenow', String(NORM_MODES.indexOf(normMode)));
      normModeSwitch.setAttribute('aria-valuetext', normMode === 'pvp' ? 'PvP' : (normMode === 'dungeon' ? 'Dungeon' : 'Off'));
    }
    if(normModeEl) normModeEl.querySelectorAll('[data-norm]').forEach(b => b.setAttribute('aria-pressed', b.dataset.norm === normMode ? 'true' : 'false'));
    renderRuneBar();
  }
  // Remembered with the unsaved build, so restoring it after a reload
  // (09-app-init.js) brings the switch back too.
  const NORM_MODE_STORAGE_KEY = 'justbuild_norm_mode';
  window.__loadSavedNormMode = function(){
    try{ const m = localStorage.getItem(NORM_MODE_STORAGE_KEY); return NORM_MODES.includes(m) ? m : null; } catch(e){ return null; }
  };
  // Sets 'pvp' | 'off' | 'dungeon'; returns the previous mode. Re-renders
  // every equipped slot and recomputes the stats (refreshAllEquippedSlots).
  // opts.transient: a temporary switch (Battle Simulations' PvP mode)
  // that is not remembered.
  function setNormMode(mode, opts){
    const prev = normMode;
    if(!NORM_MODES.includes(mode)) mode = 'off';
    if(!(opts && opts.transient)){
      try{ localStorage.setItem(NORM_MODE_STORAGE_KEY, mode); } catch(e){ /* per visit */ }
    }
    if(prev === mode) return prev;
    normMode = mode;
    pvpModeEnabled = mode !== 'off';
    renderNormMode();
    if(typeof refreshAllEquippedSlots === 'function') refreshAllEquippedSlots();
    document.dispatchEvent(new CustomEvent('jb:norm-mode', { detail: { mode, prev } }));
    return prev;
  }
  window.__setNormMode = setNormMode;
  window.__getNormMode = function(){ return normMode; };
  // Kept for older callers: true = PvP, false = off. Returns whether
  // PvP was on before.
  window.__setPvpNormalization = function(enabled){
    return setNormMode(enabled ? 'pvp' : 'off') === 'pvp';
  };
  window.__isPvpNormalization = function(){ return normMode === 'pvp'; };
  window.__isDungeonNormalization = function(){ return normMode === 'dungeon'; };
  if(normModeSwitch){
    // The track itself: a click picks the third it lands in.
    normModeSwitch.addEventListener('click', (e) => {
      const r = normModeSwitch.getBoundingClientRect();
      const x = e.clientX ? (e.clientX - r.left) / Math.max(1, r.width) : -1;
      if(x >= 0 && x <= 1) setNormMode(x < 1 / 3 ? 'pvp' : (x > 2 / 3 ? 'dungeon' : 'off'));
      else setNormMode(NORM_MODES[(NORM_MODES.indexOf(normMode) + 1) % 3]);
    });
    normModeSwitch.addEventListener('keydown', (e) => {
      const i = NORM_MODES.indexOf(normMode);
      if(e.key === 'ArrowLeft'){ e.preventDefault(); setNormMode(NORM_MODES[Math.max(0, i - 1)]); }
      if(e.key === 'ArrowRight'){ e.preventDefault(); setNormMode(NORM_MODES[Math.min(2, i + 1)]); }
    });
  }
  if(normModeEl) normModeEl.querySelectorAll('[data-norm]').forEach(b => b.addEventListener('click', () => {
    setNormMode(normMode === b.dataset.norm ? 'off' : b.dataset.norm);
  }));

  // ---- Dungeon rune (Season 1) ----
  // The rune this build's Dungeon kit carries. Picked under the switch
  // while it is on Dungeon, used by Battle Simulations -> Dungeons for
  // "Current Equipment" and saved with the build (build.dungeon) when a
  // build is saved in Dungeon mode. Values / colors match the game's
  // DUNGEON_RUNES; the texts are the game's rune descriptions.
  const DUNGEON_RUNES = [
    { id: 'shared_healing', name: 'Heal Spread', role: 'Support', color: '#34D399', glyph: '✚', min: 0.5, max: 0.8, text: '{v}% of the healing this kit receives is spread to its allies.' },
    { id: 'warding', name: 'Warding', role: 'Support', color: '#60A5FA', glyph: '◈', min: 0.08, max: 0.14, text: 'At fight start and every 3 rounds, all allies gain a Barrier of {v}% max HP.' },
    { id: 'aegis', name: 'Aegis', role: 'Support', color: '#FDE68A', glyph: '⬡', min: 0.1, max: 0.25, text: 'Enemy abilities deal {v}% less damage to your whole party while this kit lives.' },
    { id: 'cleave', name: 'Cleave', role: 'Damage', color: '#F59E0B', glyph: '⟁', min: 0.4, max: 0.6, text: 'Auto attacks splash {v}% of their damage onto the other enemies.' },
    { id: 'bloodlust', name: 'Bloodlust', role: 'Damage', color: '#EF4444', glyph: '♦', min: 0.12, max: 0.25, text: '+{v}% damage dealt.' },
    { id: 'executioner', name: 'Executioner', role: 'Damage', color: '#C084FC', glyph: '✕', min: 0.3, max: 0.6, text: '+{v}% damage against enemies below 30% HP.' },
    { id: 'momentum', name: 'Momentum', role: 'Damage', color: '#22D3EE', glyph: '➤', min: 0.02, max: 0.05, text: "This kit's attacks deal +{v}% damage for every round the fight has lasted (up to 8 rounds)." },
    { id: 'bulwark', name: 'Bulwark', role: 'Tank', color: '#94A3B8', glyph: '▣', min: 0.15, max: 0.28, text: 'Front-lane attacks deal {v}% less damage to this kit.' },
    { id: 'taunt', name: 'Taunt', role: 'Tank', color: '#FB923C', glyph: '◉', min: 0.4, max: 0.6, text: 'Enemy single-target abilities hit this kit instead and deal {v}% less to it. Basic attacks still hit your front fighter.' },
    { id: 'last_stand', name: 'Last Stand', role: 'Tank', color: '#F472B6', glyph: '♥', min: 0.2, max: 0.45, text: 'Once per fight, a killing blow leaves this kit at 1 HP with a Barrier of {v}% max HP.' }
  ];
  const RUNE_MAX_LEVEL = 10;
  const RUNE_STORE_KEY = 'jb.dungeonRune.v1';
  window.__DUNGEON_RUNES = DUNGEON_RUNES;
  // Rune icons (public/icons/runes/<id>.png, "none" for no rune), in the rune's colour.
  const runeIcon = (id) => `/icons/runes/${id || 'none'}.png`;
  window.__runeIcon = runeIcon;
  function normalizeRune(r){
    if(!r || typeof r !== 'object') return { rune: null, level: 1 };
    const id = DUNGEON_RUNES.some(x => x.id === r.rune) ? r.rune : null;
    const level = Math.max(1, Math.min(RUNE_MAX_LEVEL, parseInt(r.level != null ? r.level : r.runeLevel, 10) || 1));
    return { rune: id, level };
  }
  let dungeonRune = (function(){
    try{ return normalizeRune(JSON.parse(localStorage.getItem(RUNE_STORE_KEY) || 'null')); }
    catch(e){ return { rune: null, level: 1 }; }
  })();
  function runeValueText(def, level){
    const v = def.min + (def.max - def.min) * (level - 1) / (RUNE_MAX_LEVEL - 1);
    return def.text.replace('{v}', String(Math.round(v * 1000) / 10));
  }
  window.__getDungeonRune = function(){ return Object.assign({}, dungeonRune); };
  window.__setDungeonRune = function(r){
    dungeonRune = normalizeRune(r);
    try{ localStorage.setItem(RUNE_STORE_KEY, JSON.stringify(dungeonRune)); } catch(e){ /* per-viewer only */ }
    renderRuneBar();
    document.dispatchEvent(new CustomEvent('jb:dungeon-rune', { detail: Object.assign({}, dungeonRune) }));
  };
  window.__dungeonRuneText = function(r){
    const n = normalizeRune(r);
    const def = DUNGEON_RUNES.find(x => x.id === n.rune);
    return def ? { id: def.id, icon: runeIcon(def.id), name: def.name, glyph: def.glyph, color: def.color, role: def.role, level: n.level, text: runeValueText(def, n.level) } : null;
  };
  function renderRuneBar(){
    const bar = document.getElementById('equip-rune-bar');
    if(!bar) return;
    bar.hidden = normMode !== 'dungeon';
    if(bar.hidden) return;
    const cur = DUNGEON_RUNES.find(x => x.id === dungeonRune.rune);
    const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    bar.innerHTML = `
      <div class="equip-rune-head"><span class="equip-rune-label">Dungeon rune</span>
        ${cur ? `<span class="equip-rune-level"><button type="button" class="equip-rune-step" data-step="-1" aria-label="Lower rune level">−</button><span>Lv ${dungeonRune.level}</span><button type="button" class="equip-rune-step" data-step="1" aria-label="Raise rune level">+</button></span>` : ''}</div>
      <div class="equip-rune-row" role="radiogroup" aria-label="Dungeon rune">
        <button type="button" class="equip-rune${!cur ? ' is-on' : ''}" data-rune="" role="radio" aria-checked="${!cur}" title="No rune"><img class="equip-rune-icon" src="${runeIcon(null)}" alt="" draggable="false"><span class="equip-rune-name">None</span></button>
        ${DUNGEON_RUNES.map(r => `<button type="button" class="equip-rune${cur && cur.id === r.id ? ' is-on' : ''}" data-rune="${r.id}" role="radio" aria-checked="${!!(cur && cur.id === r.id)}" style="--rune:${r.color}" title="${esc(r.name)} · ${esc(r.role)}"><img class="equip-rune-icon" src="${runeIcon(r.id)}" alt="" draggable="false"><span class="equip-rune-name">${esc(r.name)}</span></button>`).join('')}
      </div>
      <p class="equip-rune-text">${cur ? `<img class="rune-icon" src="${runeIcon(cur.id)}" alt=""> <b style="color:${cur.color}">${esc(cur.name)}</b> · ${esc(cur.role)} — ${esc(runeValueText(cur, dungeonRune.level))}` : 'No rune on this kit.'}</p>`;
    bar.querySelectorAll('.equip-rune').forEach(b => b.addEventListener('click', () => {
      window.__setDungeonRune({ rune: b.dataset.rune || null, level: dungeonRune.level });
    }));
    bar.querySelectorAll('.equip-rune-step').forEach(b => b.addEventListener('click', () => {
      window.__setDungeonRune({ rune: dungeonRune.rune, level: dungeonRune.level + Number(b.dataset.step) });
    }));
  }
  renderNormMode();

  function isMythicItem(item){
    return (item.rarityKey || '').toLowerCase() === 'mythic';
  }

  // Returns the quality tier key ('perfect' / 'godroll' / etc.) for an
  // item, or null if it has no (valid, numeric) quality value. Reuses
  // getQualityTier() from 03-quality-tiers.js - same thresholds the
  // quality badge on the item row is built from, so this always agrees
  // with what the UI shows.
  function itemQualityTierKey(item){
    const raw = ((item && item.quality) || '').trim();
    if(!raw) return null;
    const num = parseFloat(raw.replace('%', ''));
    if(isNaN(num)) return null;
    const tier = getQualityTier(num);
    return tier ? tier.tier : null;
  }

  // FATE (Orb of Destiny, Mythic): while equipped, affixes on items that
  // are themselves rolled Perfect or God Roll quality count as 50%
  // stronger in stat aggregation (Glossary, Mythic chapter - "FATE").
  // Checked fresh on every computeEquippedStats() call, so unequipping
  // the Orb immediately drops the multiplier.
  //
  // Generic helper - true if ANY equipped Mythic item has this exact
  // effectName (case-insensitive), regardless of which slot it's in.
  // Used by FATE below, and by COLOSSUS / ELEMENTAL ASCENSION further
  // down (see their own comments for what each one does numerically).
  function isMythicEffectEquipped(effectName){
    const target = effectName.trim().toUpperCase();
    for(const itemId of equippedBySlot.values()){
      const entry = itemsRegistry.get(itemId);
      const item = entry && entry.data;
      if(!item) continue;
      if(isMythicItem(item) && (item.effectName || '').trim().toUpperCase() === target) return true;
    }
    return false;
  }

  function isFateEquipped(){
    return isMythicEffectEquipped('FATE');
  }

  // Shared by the Build Archetype detector below AND ELEMENTAL
  // ASCENSION's averaging logic inside computeEquippedStats() above
  // declared up here (rather than down by ARCHETYPE_DOMINANT_ELEMENTS'
  // original spot, later in the file) so it's guaranteed to already
  // exist by the time computeEquippedStats can run, no matter what
  // calls it first.
  // The game's own iteration order when picking the dominant school
  // (fn 17572 in the bundle). It only matters on an exact tie, where
  // the earlier school wins - but it is free to match.
  const ARCHETYPE_DOMINANT_ELEMENTS = ['fire', 'frost', 'lightning', 'poison', 'bleed', 'shadow', 'holy'];

  // Slots that share a "pair" may not both hold the same item at once
  // picking an item already equipped in the sibling slot is blocked.
  const SLOT_PAIRS = {
    ring1: 'ring2',
    ring2: 'ring1',
    trinket1: 'trinket2',
    trinket2: 'trinket1'
  };

  // Which items (by id) are eligible for a given slot.
  function getEligibleItemsForSlot(slotKey){
    const isMythicSlot = slotKey === 'mythic';
    const wantedType = SLOT_TYPE_MAP[slotKey];

    // If this slot is paired (Ring1/Ring2, Trinket1/Trinket2), exclude
    // whatever item is already equipped in the sibling slot so the same
    // item can't be assigned to both at once.
    const pairedSlotKey = SLOT_PAIRS[slotKey];
    const excludedId = pairedSlotKey ? equippedBySlot.get(pairedSlotKey) : null;

    const results = [];
    itemsRegistry.forEach((entry, id) => {
      const item = entry.data;
      if(!item) return;
      if(excludedId && id === excludedId) return;
      const mythic = isMythicItem(item);

      if(isMythicSlot){
        if(mythic) results.push({ id, item });
      } else {
        if(mythic) return; // Mythic items only ever go in the Mythic slot.
        if(item.type === wantedType) results.push({ id, item });
      }
    });
    return results;
  }

  function getSlotEl(slotKey){
    return document.querySelector(`.slot[data-slot="${slotKey}"]`);
  }

  // What an item is called on screen: its own name, or "Epic Chest" when
  // it has none (blank or just a number, as generated builds have).
  function itemDisplayName(item){
    const own = String((item && item.name) || '').trim();
    return own && !/^\d+$/.test(own) ? own : [item && item.rarity, item && item.type].filter(Boolean).join(' ');
  }
  window.itemDisplayName = itemDisplayName;

  const SLOT_LINE_SHORT = { 'Attack Power': 'AP', 'Spell Power': 'SP', 'Resist Rating': 'Resist', 'Block Rating': 'Block', 'Dodge Rating': 'Dodge', 'Critical Rating': 'Crit', 'Crit Damage': 'Crit Dmg', 'Attack Speed Rating': 'Atk Speed', 'Life Steal Rating': 'Life Steal' };
  function slotLinesText(item){
    const list = Array.isArray(item.affixes) ? item.affixes : [];
    return list.map((a) => String((a && a.name) || a || '')).filter((a) => a && a !== 'Defense' && a !== 'Health').slice(0, 3)
      .map((a) => SLOT_LINE_SHORT[a] || a.replace(' Mastery', '')).join(' \u00b7 ');
  }

  function clearSlotVisual(slotEl){
    slotEl.classList.remove('filled');
    slotEl.removeAttribute('data-rarity');
    slotEl.style.removeProperty('--name-color');
    const nameEl = slotEl.querySelector('.slot-item-name');
    if(nameEl) nameEl.remove();
    const iconEl = slotEl.querySelector('.slot-item-icon');
    if(iconEl) iconEl.remove();
    const effectEl = slotEl.querySelector('.slot-item-effect');
    if(effectEl) effectEl.remove();
    const qualityEl = slotEl.querySelector('.slot-item-quality');
    if(qualityEl) qualityEl.remove();
    const scoreEl = slotEl.querySelector('.slot-item-score');
    if(scoreEl) scoreEl.remove();
    const anvilEl = slotEl.querySelector('.slot-reforge');
    if(anvilEl) anvilEl.remove();
    const variantEl = slotEl.querySelector('.slot-variant');
    if(variantEl) variantEl.remove();
    slotEl.classList.remove('has-reforge');
    clearSlotSparkles(slotEl);
  }

  const SPARKLE_COLORS = {
    legendary: '#ffb870',
    mythic: '#ff7a7a'
  };
  const SPARKLE_COUNTS = {
    legendary: 5,
    mythic: 9
  };
  // Item cards are much smaller/flatter than a 92px equipment slot, so they
  // use fewer sparkles too - same ratio as the point-size scale-down.
  const CARD_SPARKLE_COUNTS = {
    legendary: 2,
    mythic: 4
  };
  // The item tooltip has more open space to work with than a card, so it
  // gets its own (denser) sparkle count rather than reusing CARD_SPARKLE_COUNTS.
  const TOOLTIP_SPARKLE_COUNTS = {
    legendary: 6,
    mythic: 11
  };

  function clearSlotSparkles(slotEl){
    slotEl.querySelectorAll('.slot-sparkle').forEach(el => el.remove());
  }

  // `small` (default false) switches to the card-sized sparkle variant:
  // smaller point/glow (via the `sparkle-sm` class) and a lower count from
  // CARD_SPARKLE_COUNTS, sized for built-item-row cards rather than slots.
  // `countsOverride` lets a caller (e.g. the tooltip) supply its own count
  // table instead of the small/large default.
  function applySlotSparkles(slotEl, rarityKey, small, countsOverride){
    clearSlotSparkles(slotEl);
    const counts = countsOverride || (small ? CARD_SPARKLE_COUNTS : SPARKLE_COUNTS);
    const count = counts[rarityKey];
    if(!count) return; // only legendary / mythic sparkle
    const color = SPARKLE_COLORS[rarityKey] || '#fff';
    for(let i = 0; i < count; i++){
      const sp = document.createElement('span');
      sp.className = small ? 'slot-sparkle sparkle-sm' : 'slot-sparkle';
      // Scatter across the whole item frame, edges included.
      const x = 6 + Math.random() * 88; // 6%–94%
      const y = 6 + Math.random() * 88; // 6%–94%
      const dur = 1.8 + Math.random() * 2.2; // 1.8s–4s, unsynced per sparkle
      const delay = Math.random() * dur; // random phase so they don't align
      sp.style.setProperty('--sx', x + '%');
      sp.style.setProperty('--sy', y + '%');
      sp.style.setProperty('--sparkle-color', color);
      sp.style.setProperty('--sparkle-dur', dur.toFixed(2) + 's');
      sp.style.setProperty('--sparkle-delay', '-' + delay.toFixed(2) + 's');
      slotEl.appendChild(sp);
    }
  }

  const RARITY_SLOT_COLORS = {
    common: '#f2f2f2',
    rare: '#6ea8ff',
    epic: '#c298ff',
    legendary: '#ff9a3c',
    mythic: '#ff4d4d'
  };

  function applyItemToSlotVisual(slotEl, item){
    slotEl.classList.add('filled');
    const rarityKey = (item.rarityKey || '').toLowerCase();
    if(rarityKey) slotEl.setAttribute('data-rarity', rarityKey);
    const color = RARITY_SLOT_COLORS[rarityKey];
    if(color) slotEl.style.setProperty('--name-color', color);
    applySlotSparkles(slotEl, rarityKey);

    // Item-type icon (tinted with the rarity colour via CSS mask)
    let iconEl = slotEl.querySelector('.slot-item-icon');
    if(!iconEl){
      iconEl = document.createElement('span');
      iconEl.className = 'slot-item-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      slotEl.insertBefore(iconEl, slotEl.firstChild);
    }
    const iconSrc = (typeof ITEM_ICONS !== 'undefined' && ITEM_ICONS[item.type]) || '';
    if(iconSrc) iconEl.style.setProperty('--slot-icon', `url('${iconSrc}')`);
    else iconEl.style.removeProperty('--slot-icon');

    // Reforged item: the anvil in the slot's corner (its line is lit in
    // the tooltip).
    const reforged = !!(item.reforged || (typeof item.reforgedAffixIndex === 'number' && item.reforgedAffixIndex >= 0));
    let anvilEl = slotEl.querySelector('.slot-reforge');
    if(reforged && !anvilEl){
      anvilEl = document.createElement('span');
      anvilEl.className = 'slot-reforge reforge-anvil';
      anvilEl.title = 'Reforged';
      slotEl.appendChild(anvilEl);
    } else if(!reforged && anvilEl) anvilEl.remove();
    slotEl.classList.toggle('has-reforge', reforged);
    // A Legendary variant (Ancient / Cursed / Fused / Capstone): its family
    // icon in the corner, under the anvil when there is one.
    const variant = typeof legendaryVariantOf === 'function' ? legendaryVariantOf(item.name) : null;
    let variantEl = slotEl.querySelector('.slot-variant');
    if(variant){
      const fam = (typeof LEGENDARY_VARIANT_FAMILIES !== 'undefined' && LEGENDARY_VARIANT_FAMILIES[variant.family]) || { label: variant.family, color: '' };
      if(!variantEl){ variantEl = document.createElement('span'); slotEl.appendChild(variantEl); }
      variantEl.className = `slot-variant variant-icon variant-icon-${variant.family}`;
      variantEl.style.setProperty('--vc', fam.color || '');
      variantEl.title = fam.label;
    } else if(variantEl) variantEl.remove();

    let nameEl = slotEl.querySelector('.slot-item-name');
    if(!nameEl){
      nameEl = document.createElement('span');
      nameEl.className = 'slot-item-name';
      slotEl.appendChild(nameEl);
    }
    // (an Ancient / Fused / Cursed item: its family icon before the name)
    // (no name of its own - blank or just a number, as generated builds have - reads as "Epic Chest")
    const shownName = itemDisplayName(item);
    nameEl.innerHTML = (typeof variantIconHtml === 'function' ? variantIconHtml(item.name) : '') + escapeHtml(shownName);

    let effectEl = slotEl.querySelector('.slot-item-effect');
    if(!effectEl){
      effectEl = document.createElement('span');
      effectEl.className = 'slot-item-effect';
      slotEl.appendChild(effectEl);
    }
    effectEl.textContent = (item.effectName || '').trim();
    // An item with no effect (Epic and below) says what it rolls instead:
    // its first three lines, short, so the tile is not just a name.
    const lines = effectEl.textContent ? '' : slotLinesText(item);
    effectEl.classList.toggle('slot-item-lines', !!lines);
    if(lines) effectEl.textContent = lines;
    effectEl.style.display = effectEl.textContent ? '' : 'none';

    let qualityEl = slotEl.querySelector('.slot-item-quality');
    if(!qualityEl){
      qualityEl = document.createElement('span');
      qualityEl.className = 'slot-item-quality';
      slotEl.appendChild(qualityEl);
    }
    const qualityRaw = (item.quality || '').trim();
    qualityEl.textContent = qualityRaw ? (qualityRaw.includes('%') ? qualityRaw : `${qualityRaw}%`) : '';
    qualityEl.style.display = qualityRaw ? '' : 'none';
    // Season 1: the game's small "70%" tag on old-season gear in kit slots.

    let scoreEl = slotEl.querySelector('.slot-item-score');
    if(!scoreEl){
      scoreEl = document.createElement('span');
      scoreEl.className = 'slot-item-score';
      slotEl.appendChild(scoreEl);
    }
    const scoreRaw = ((getItemScoreValue(item)) || '').trim();
    const powerVal = getItemPowerValue(item);
    // Power with its label (the game's gear slot), the number also in a
    // short form (240K) for the narrow phone tiles.
    const shortNum = (n) => n >= 1e6 ? (Math.round(n / 1e5) / 10) + 'M' : n >= 1e5 ? Math.round(n / 1e3) + 'K' : n >= 1e4 ? (Math.round(n / 100) / 10) + 'K' : n.toLocaleString('en-US');
    const numHtml = (full, n) => `<span class="slot-num-full">${full}</span><span class="slot-num-short">${Number.isFinite(n) ? shortNum(n) : full}</span>`;
    scoreEl.innerHTML = powerVal !== null ? `<span class="slot-score-line slot-power-line"><span class="slot-score-label">Power </span>${numHtml(powerVal.toLocaleString('en-US'), powerVal)}</span>` : '';
    scoreEl.style.display = powerVal !== null ? '' : 'none';
  }

  function refreshSlotVisual(slotKey){
    const slotEl = getSlotEl(slotKey);
    if(!slotEl) return;

    const itemId = equippedBySlot.get(slotKey);
    const entry = itemId ? itemsRegistry.get(itemId) : null;

    if(!entry){
      equippedBySlot.delete(slotKey);
      clearSlotVisual(slotEl);
      saveEquippedToStorage();
      computeEquippedStats();
      return;
    }

    applyItemToSlotVisual(slotEl, entry.data);
    saveEquippedToStorage();
    computeEquippedStats();
  }

  function refreshAllEquippedSlots(){
    equippedBySlot.forEach((itemId, slotKey) => refreshSlotVisual(slotKey));
    // Nothing equipped at all - refreshSlotVisual never ran, so make sure
    // the stats panel still resets to its empty state instead of showing
    // whatever was last computed.
    if(equippedBySlot.size === 0) computeEquippedStats();
  }

  // =========================================================
  // EQUIPPED STATS - sums affix values from every equipped item onto the
  // Mastery panel (Main Stats / Secondary Stats / Build Masteries).
  // =========================================================
  // Maps an affix name (as it appears in item.affixes) to the data-stat
  // key on the stat-value span it feeds. Affixes not listed here have no
  // home yet (e.g. nothing currently produces "Score" or "Barrier") and
  // are simply left showing "-".
  //
  // Notes on a couple of non-obvious mappings:
  // - "Resist Rating" (item affix; "Elemental Resist Rating" before the
  //   game renamed it, still accepted) feeds the "resist" stat key, the
  //   "Resist" line in Main Stats: the rating converted through the
  //   exponential curve (elementalResistRatingToPercent in the game).
  // - "Life Steal Rating" (item affix) feeds the "Life Steal" stat in
  //   Secondary Stats.
  // - "Attack Power" and "Spell Power" are tracked separately (their own
  //   "attack-power"/"spell-power" totals) since the Attack line's formula
  //   weights them differently - see the "attack" case in
  //   describeStatFormula / computeEquippedStats below.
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

  // Affix values are free-text (e.g. "25000", "1,250", "3.5%") - strip
  // anything that isn't part of a number before summing.
  function parseAffixNumber(raw){
    if(raw === null || raw === undefined) return NaN;
    const cleaned = String(raw).replace(/[^0-9.\-]/g, '');
    if(!cleaned) return NaN;
    const num = parseFloat(cleaned);
    return isNaN(num) ? NaN : num;
  }

  function formatStatNumber(num){
    const rounded = Math.round(num * 100) / 100;
    return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  // =========================================================
  // LOOT FORMULAS - converts the *raw* summed Rating / Mastery Points from
  // equipped gear into the actual % chance or bonus the game grants, per
  // just_loot_formulas.md (confirmed against decompiled game bytecode /
  // verified on real game data). Every formula below scales with
  // `depthMult`, derived from the kit's average equipped Score - EXCEPT
  // Execute and Holy Mastery, which are depth-independent in the game.
  //
  // The numeric constants each formula uses (scale, cap, base, divisor,
  // multiplier...) are NOT hardcoded below - they're read from
  // STAT_FORMULAS, which is fetched from GET /api/formulas on load (see
  // fetchFormulasFromServer() near the bottom of this section) and
  // editable by admins from Admin Panel → Formulas, without touching
  // code. DEFAULT_STAT_FORMULAS is only the fallback used if that fetch
  // fails, and must stay in sync with server/default-formulas.js.
  // =========================================================

  const DEFAULT_STAT_FORMULAS = {
    depthMult: { divisor: 10 },
    health: { base: 75, healthMultiplier: 3.5 },
    defense: { multiplier: 0.45 },
    attack: { base: 6, spellPowerMultiplier: 0.45 },
    critChance: { scale: 570, cap: 50, base: 5 },
    critDamage: { base: 150, cap: 300 },
    dodgeChance: { scale: 1820, cap: 15 },
    blockChance: { scale: 730, cap: 35 },
    lifeSteal: { scale: 3670, cap: 8 },
    attackSpeed: { scale: 250, cap: 50 },
    resist: { scale: 450, cap: 75 },
    frostMastery: { divisor: 350, cap: 30 },
    shadowMastery: { divisor: 350, cap: 30 },
    fireMastery: { divisor: 350, cap: 58 },
    poisonMastery: { divisor: 350, cap: 70 },
    lightningMastery: { divisor: 350, cap: 70 },
    bleedMastery: { divisor: 350, cap: 70 },
    executeMastery: { multiplier: 0.018, minResult: 1, cap: 30 },
    holyMastery: { divisor: 8000, cap: 35 },
    vampireMastery: { divisor: 350, sanguineAutoPct: 75, sanguineDamageTakenMult: 0.78, frenzyAsCap: 18, siphonMaxHpPct: 3, autoAmpScale: 250000, autoAmpCapPct: 200 },
    thornsMastery: { reflectBase: 12, divisor: 350, drCap: 24 }
  };

  function cloneDefaultFormulas(){
    return JSON.parse(JSON.stringify(DEFAULT_STAT_FORMULAS));
  }

  // Populated (merged over the defaults above) once fetchFormulasFromServer()
  // resolves. Starts as the defaults so anything that runs before the
  // fetch completes (e.g. an empty Equipment tab on first paint) still
  // computes sane numbers.
  let STAT_FORMULAS = cloneDefaultFormulas();

  async function fetchFormulasFromServer(){
    try{
      const res = await fetch('/api/formulas');
      if(!res.ok) throw new Error('Bad response: ' + res.status);
      const parsed = await res.json();
      if(parsed && typeof parsed === 'object'){
        const merged = cloneDefaultFormulas();
        Object.keys(merged).forEach(key => {
          if(parsed[key] && typeof parsed[key] === 'object'){
            Object.assign(merged[key], parsed[key]);
          }
        });
        STAT_FORMULAS = merged;
      }
    } catch(e){
      console.error('Failed to load stat formulas from server, using built-in defaults.', e);
      STAT_FORMULAS = cloneDefaultFormulas();
    }
    // Numbers on screen may have been computed with the fallback
    // defaults before this resolved - recompute now that the real
    // (possibly admin-edited) params are in.
    if(typeof computeEquippedStats === 'function') computeEquippedStats();
    if(typeof window.__refreshGlossary === 'function') window.__refreshGlossary();
  }

  // depthMult = max(1, Score / divisor); below Score 150 the game's early
  // rating ramp (EARLY_RATING_RAMP, 1.0.10.45) makes first items count more.
  function calcDepthMult(score){
    if(score === undefined || score === null || isNaN(score)) return 1;
    const d = Math.max(1, score), divisor = STAT_FORMULAS.depthMult.divisor;
    if(d >= 150) return Math.max(1, d / divisor);
    return Math.max(0.05, (d / divisor) * Math.exp(Math.log(0.2) * (1 - Math.log(d) / Math.log(150))));
  }

  // Shared shape for Dodge Chance / Block Chance / Life Steal / Attack
  // Speed: chance = (rating / (rating + scale × depthMult)) × 95,
  // then capped at `cap`.
  function chanceFromRating(rating, depthMult, scale, cap){
    if(!rating || rating <= 0) return 0;
    const raw = (rating / (rating + scale * depthMult)) * 95;
    return Math.min(raw, cap);
  }

  // Crit Chance - same diminishing-returns curve as chanceFromRating, but
  // with a flat base (5% before any gear, per Glossary §1) added on top
  // before the overall cap is applied. Total = min(cap, base + gearChance).
  function critChanceFromRating(rating, depthMult, scale, cap, base){
    const gearChance = (rating && rating > 0) ? (rating / (rating + scale * depthMult)) * 95 : 0;
    return Math.min(cap, Math.round(base + gearChance));
  }

  // Resist - exponential curve.
  // resist = (1 − e^(−rating / (scale × depthMult))) × 95, cap `cap`.
  // capOverride lets a caller replace the normal PVE cap
  // (STAT_FORMULAS.resist.cap, 75) with a different one - used by Arena
  // V2 PvP mode, which raises it to 90 (arena_v2_hp_normalization.md
  // §5/6.1: "calculateCharacterLoadout(equipment, undefined,
  // ARENA_V2_RESIST_CAP)"). Optional; every existing call site that
  // doesn't pass it keeps behaving exactly as before.
  function elementalResistFromRating(rating, depthMult, capOverride){
    const { scale, cap } = STAT_FORMULAS.resist;
    const effectiveCap = (capOverride === undefined || capOverride === null) ? cap : capOverride;
    if(!rating || rating <= 0) return 0;
    const raw = (1 - Math.exp(-rating / (scale * depthMult))) * 95;
    return Math.min(Math.round(raw), effectiveCap);
  }

  // Elemental Mastery apply/proc chance:
  // commitment = min(1, points / (divisor × depthMult)); chance = commitment × cap.
  function masteryApplyChance(points, depthMult, divisor, cap){
    if(!points || points <= 0) return 0;
    const commitment = Math.min(1, points / (divisor * depthMult));
    return commitment * cap;
  }

  // Execute Mastery - Instant Kill chance. No depthMult (the only Mastery
  // that doesn't scale with gear depth). chance = min(cap, max(minResult, round(points × multiplier))).
  function executeInstantKillChance(points){
    const { multiplier, minResult, cap } = STAT_FORMULAS.executeMastery;
    if(!points || points <= 0) return 0;
    return Math.min(cap, Math.max(minResult, Math.round(points * multiplier)));
  }

  // Holy Mastery - Barrier bonus %. No depthMult.
  function holyBarrierBonus(points){
    const { divisor, cap } = STAT_FORMULAS.holyMastery;
    if(!points || points <= 0) return 0;
    return Math.min(cap, (points / divisor) * 100);
  }

  // Vampire Mastery (vampireMasteryTo* in the game, Preseason). Every
  // part except the always-on amp scales with commitment:
  // min(1, points / (divisor × depthMult)). The shown value is the
  // Sanguine auto bonus (autos at ≥85% Health).
  function vampireMasteryParts(points, depthMult){
    const f = STAT_FORMULAS.vampireMastery;
    const p = Math.max(0, points || 0);
    const commitment = p > 0 ? Math.min(1, p / (f.divisor * (depthMult || 1))) : 0;
    return {
      commitment,
      sanguinePct: commitment * f.sanguineAutoPct,
      frenzyAsPct: commitment * f.frenzyAsCap,
      siphonPct: commitment * f.siphonMaxHpPct,
      autoAmpPct: p > 0 ? Math.min(f.autoAmpCapPct, p / f.autoAmpScale * 100) : 0
    };
  }
  // Commitment, as the game's stat sheet shows it (masteryCommitment):
  // min(100, points / (divisor × depthMult) × 100) %. Every school
  // Mastery's chance / bonus is commitment × its cap; Execute and Holy
  // have none (they don't scale with gear depth).
  const COMMITMENT_KEYS = [['frost-mastery', 'frostMastery'], ['fire-mastery', 'fireMastery'], ['lightning-mastery', 'lightningMastery'],
    ['poison-mastery', 'poisonMastery'], ['bleed-mastery', 'bleedMastery'], ['shadow-mastery', 'shadowMastery'],
    ['vampire-mastery', 'vampireMastery'], ['thorns-mastery', 'thornsMastery']];
  function masteryCommitments(totals, depthMult){
    const out = {};
    COMMITMENT_KEYS.forEach(([key, fk]) => {
      const pts = Number(totals[key]) || 0;
      if(pts <= 0) return;
      out[key] = Math.min(100, pts / (STAT_FORMULAS[fk].divisor * (depthMult || 1)) * 100);
    });
    return out;
  }
  function vampireEffectBonus(points, depthMult){
    return vampireMasteryParts(points, depthMult).sanguinePct;
  }

  // Thorns Mastery - flat Reflect Damage (NOT a %), THORNS effect only
  // (calculateCharacterLoadout in the game):
  // reflect = max(1, round(reflectBase × (1 + AP / 100) × (1 + points / 100)))
  function thornsReflectDamage(points, attackPower){
    const { reflectBase } = STAT_FORMULAS.thornsMastery;
    return Math.max(1, Math.round(reflectBase * (1 + Math.max(0, attackPower || 0) / 100) * (1 + Math.max(0, points || 0) / 100)));
  }
  // Thorns Mastery damage taken multiplier (thornsMasteryToDamageTakenMult).
  function thornsDamageTakenMult(points, depthMult){
    const { divisor, drCap } = STAT_FORMULAS.thornsMastery;
    if(!points || points <= 0) return 1;
    const commitment = Math.min(1, points / (divisor * (depthMult || 1)));
    return Math.max(0.5, 1 - commitment * drCap / 100);
  }

  // Crit Damage - base%, gear adds on top, total capped. Shown even with
  // nothing equipped (base still applies), no depthMult.
  function critDamageTotalFromGear(gearBonus){
    const { base, cap } = STAT_FORMULAS.critDamage;
    return Math.min(cap, Math.round(base + (gearBonus || 0)));
  }

  // Health - base + sum of Health affixes × healthMultiplier. Shown even
  // with nothing equipped (base still applies), no depthMult.
  function healthFromAffixes(raw){
    const { base, healthMultiplier } = STAT_FORMULAS.health;
    return Math.round(base + (raw || 0) * healthMultiplier);
  }

  // Defense - (Defense affixes + Armor affixes) × multiplier, as in the
  // game's calculateCharacterLoadout (Armor also adds Defense).
  function defenseFromAffixes(raw, armorRaw){
    const { multiplier } = STAT_FORMULAS.defense;
    return Math.max(0, Math.round(((raw || 0) + (armorRaw || 0)) * multiplier));
  }

  // Attack - base + full Attack Power + Spell Power × spellPowerMultiplier.
  // Shown even with nothing equipped (base still applies), no depthMult.
  function attackFromPowers(attackPower, spellPower){
    const { base, spellPowerMultiplier } = STAT_FORMULAS.attack;
    return Math.max(1, Math.round(base + Math.round(attackPower || 0) + Math.round(spellPower || 0) * spellPowerMultiplier));
  }


  // Converts raw affix totals into the displayed stats exactly like the
  // game's calculateCharacterLoadout(): Elemental Ascension on raw
  // mastery points, Colossus into Attack Power, rounding and caps.
  // Returns { displayTotals, depthMult, colossusBonus }.
  function finalizeStatTotals(totals, opts){
    opts = opts || {};
    const has = (k) => Object.prototype.hasOwnProperty.call(totals, k);
    const depthMult = calcDepthMult(totals.score);

    if(opts.elementalAscension){
      const keys = ARCHETYPE_DOMINANT_ELEMENTS.map(el => `${el}-mastery`);
      const bonus = Math.round(keys.reduce((a, k) => a + (totals[k] || 0), 0) / keys.length);
      if(bonus > 0) keys.forEach(k => { totals[k] = (totals[k] || 0) + bonus; });
    }

    const displayTotals = Object.assign({}, totals);
    displayTotals['health'] = healthFromAffixes(totals['health']);
    const colossusBonus = opts.colossus
      ? Math.round((STAT_FORMULAS.health.base + (totals['health'] || 0) * STAT_FORMULAS.health.healthMultiplier) * 0.02) : 0;
    displayTotals['attack'] = attackFromPowers((totals['attack-power'] || 0) + colossusBonus, totals['spell-power']);
    if(has('defense') || has('armor')){
      displayTotals['defense'] = defenseFromAffixes(totals['defense'], totals['armor']);
      const d = displayTotals['defense'];
      displayTotals['effective-defense'] = d <= EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD
        ? d
        : EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD + (d - EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD) * EFFECTIVE_DEFENSE_SOFTCAP_RATE;
    }
    if(has('armor')) displayTotals['armor'] = Math.round(totals['armor']);

    [['dodge-chance', 'dodgeChance'], ['block-chance', 'blockChance'], ['life-steal', 'lifeSteal']].forEach(([key, fk]) => {
      if(has(key)){
        const f = STAT_FORMULAS[fk];
        displayTotals[key] = chanceFromRating(totals[key], depthMult, f.scale, f.cap);
      }
    });
    if(has('attack-speed')){
      const f = STAT_FORMULAS.attackSpeed;
      displayTotals['attack-speed'] = Math.min(f.cap, Math.round(chanceFromRating(totals['attack-speed'], depthMult, f.scale, Infinity)));
    }
    if(has('resist')){
      displayTotals['resist'] = elementalResistFromRating(totals['resist'], depthMult, opts.resistCap);
    }
    [['frost-mastery', 'frostMastery'], ['shadow-mastery', 'shadowMastery'], ['fire-mastery', 'fireMastery'],
     ['poison-mastery', 'poisonMastery'], ['lightning-mastery', 'lightningMastery'], ['bleed-mastery', 'bleedMastery']].forEach(([key, fk]) => {
      if(has(key)){
        const f = STAT_FORMULAS[fk];
        displayTotals[key] = masteryApplyChance(totals[key], depthMult, f.divisor, f.cap);
      }
    });
    if(has('execute-mastery')) displayTotals['execute-mastery'] = executeInstantKillChance(totals['execute-mastery']);
    if(has('holy-mastery')) displayTotals['holy-mastery'] = holyBarrierBonus(totals['holy-mastery']);
    if(has('vampire-mastery')) displayTotals['vampire-mastery'] = vampireEffectBonus(totals['vampire-mastery'], depthMult);
    // Thorns reflect only exists with the THORNS effect equipped (then
    // the base applies even with 0 Thorns Mastery). Attack Power is the
    // gear total before Colossus, as in the game.
    if(opts.thornsEffect) displayTotals['thorns-mastery'] = thornsReflectDamage(totals['thorns-mastery'], totals['attack-power']);
    else delete displayTotals['thorns-mastery'];
    {
      const f = STAT_FORMULAS.critChance;
      displayTotals['crit-chance'] = critChanceFromRating(totals['crit-chance'], depthMult, f.scale, f.cap, f.base);
    }
    displayTotals['crit-damage'] = critDamageTotalFromGear(totals['crit-damage']);

    return { displayTotals, depthMult, colossusBonus };
  }

  // Which rendered stat keys are percentages (get a trailing "%").
  // Thorns Mastery is deliberately excluded - it renders as a flat
  // Reflect Damage number, not a chance/bonus percentage.
  const PERCENT_STAT_KEYS = new Set([
    'crit-chance', 'crit-damage', 'dodge-chance', 'block-chance', 'life-steal', 'attack-speed',
    'resist', 'frost-mastery', 'shadow-mastery', 'fire-mastery', 'poison-mastery',
    'lightning-mastery', 'bleed-mastery', 'execute-mastery', 'holy-mastery',
    'vampire-mastery'
  ]);

  // =========================================================
  // STAT FORMULA TOOLTIP - per-stat metadata describing which formula
  // (if any) produced the displayed number, used to render the hover
  // overlay's explanation text with the kit's real numbers plugged in.
  // =========================================================

  // `formulaKey` points at STAT_FORMULAS[formulaKey] - the tooltip pulls
  // scale/cap/base/divisor from there live, so it always reflects the
  // current (possibly admin-edited) formula params, not a frozen copy.
  // Effective Defense softcap - shared between computeEquippedStats()
  // (which applies it) and describeStatFormula()'s tooltip case below
  // (which explains it), so the two numbers can never drift apart.
  const EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD = 10000;
  const EFFECTIVE_DEFENSE_SOFTCAP_RATE = 0.12;

  const STAT_FORMULA_META = {
    'score': { kind: 'score-avg', name: 'Gear Level' },
    'health': { kind: 'health', name: 'Health', formulaKey: 'health' },
    'defense': { kind: 'defense', name: 'Defense', formulaKey: 'defense' },
    'armor': { kind: 'flat-sum', name: 'Armor' },
    'effective-defense': { kind: 'effective-defense', name: 'Effective Defense' },
    'attack': { kind: 'attack', name: 'Attack', formulaKey: 'attack' },
    'crit-damage': { kind: 'crit-damage-cap', name: 'Crit Damage', formulaKey: 'critDamage' },
    'crit-chance': { kind: 'crit-chance-cap', name: 'Crit Chance', formulaKey: 'critChance', sourceLabel: 'Critical Rating' },
    'dodge-chance': { kind: 'rating-chance', name: 'Dodge Chance', formulaKey: 'dodgeChance', sourceLabel: 'Dodge Rating' },
    'block-chance': { kind: 'rating-chance', name: 'Block Chance', formulaKey: 'blockChance', sourceLabel: 'Block Rating' },
    'life-steal': { kind: 'rating-chance', name: 'Life Steal', formulaKey: 'lifeSteal', sourceLabel: 'Life Steal Rating' },
    'attack-speed': { kind: 'rating-chance', name: 'Attack Speed', formulaKey: 'attackSpeed', sourceLabel: 'Attack Speed Rating' },
    'resist': { kind: 'exp-resist', name: 'Resist', formulaKey: 'resist', sourceLabel: 'Resist Rating' },
    'frost-mastery': { kind: 'mastery-chance', name: 'Frost Mastery', formulaKey: 'frostMastery' },
    'shadow-mastery': { kind: 'mastery-chance', name: 'Shadow Mastery', formulaKey: 'shadowMastery' },
    'fire-mastery': { kind: 'mastery-chance', name: 'Fire Mastery', formulaKey: 'fireMastery' },
    'poison-mastery': { kind: 'mastery-chance', name: 'Poison Mastery', formulaKey: 'poisonMastery' },
    'lightning-mastery': { kind: 'mastery-chance', name: 'Lightning Mastery', formulaKey: 'lightningMastery' },
    'bleed-mastery': { kind: 'mastery-chance', name: 'Bleed Mastery', formulaKey: 'bleedMastery' },
    'execute-mastery': { kind: 'execute', name: 'Execute Mastery', formulaKey: 'executeMastery' },
    'holy-mastery': { kind: 'holy', name: 'Holy Mastery', formulaKey: 'holyMastery' },
    'vampire-mastery': { kind: 'vampire', name: 'Vampire Mastery', formulaKey: 'vampireMastery' },
    'thorns-mastery': { kind: 'thorns', name: 'Thorns Mastery', formulaKey: 'thornsMastery' }
  };

  function fmtNum(n, decimals){
    if(n === undefined || n === null || isNaN(n)) return '0';
    const d = decimals === undefined ? 2 : decimals;
    const factor = Math.pow(10, d);
    return (Math.round(n * factor) / factor).toLocaleString('en-US', { maximumFractionDigits: d });
  }

  // Compact "k" formatting for the Attack tooltip's status-effect multiplier
  // breakdown (Bleed ticks / Burn-Frost-Lightning / Poison) - e.g. 2691 ->
  // "2.7k", but small values (e.g. 931) are shown as plain whole numbers,
  // matching the reference examples.
  function formatCompactMultiplier(n){
    if(n === undefined || n === null || isNaN(n)) return '×0';
    const a = Math.abs(n);
    if(a < 10) return '×' + (Math.round(n * 100) / 100);
    if(a < 1000) return '×' + Math.round(n);
    if(a < 1e6) return '×' + (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return '×' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  }

  // "How damage is calculated" lines for a Mastery's tooltip: the
  // formulas the combat code uses (server/battle-sim, COMBAT_BALANCE)
  // with this kit's Attack Power / Spell Power / Mastery plugged in.
  // Legendary strength = 1 (× 1.5 with Genesis, × carry % for a pet).
  function masteryDamageLines(key, ctx, shown){
    const t = ctx.totals || {};
    const m = Number(t[key]) || 0;
    const ap = Number(t['attack-power']) || 0;
    const sp = Number(t['spell-power']) || 0;
    const hp = Number(shown('health')) || 0;
    const cd = Number(shown('crit-damage')) || 150;
    const atk = Number(shown('attack')) || 0;
    const r = (v) => Math.max(1, Math.round(v));
    const n = (v) => fmtNum(v, 0);
    const out = [];
    const head = (txt) => out.push(`— ${txt} —`);
    switch(key){
      case 'frost-mastery': {
        const sh = r(18 * (1 + sp / 100) * (1 + m / 100));
        head('Damage (Frost)');
        out.push(`Shatter base = max(1, round(18 × (1 + Spell Power / 100) × (1 + Frost Mastery / 100))) = round(18 × ${fmtNum(1 + sp / 100)} × ${fmtNum(1 + m / 100)}) = ${n(sh)}`);
        out.push(`Shatter = base × Legendary strength × 1.15 = ${n(Math.round(sh * 1.15))}; after a crit also × Crit Damage / 100 = ${n(Math.round(sh * cd / 100 * 1.15))}; × 2 with an Ice Nova charge`);
        out.push('Shatter chance vs a Frozen or Brittle enemy = Crit Chance × Legendary strength (Shatter Strike: 100% on a crit)');
        out.push(`Glacial Step tick = round(10 × (1 + Spell Power / 100) × (1 + Frost Mastery / 100)) × Legendary strength = ${n(r(10 * (1 + sp / 100) * (1 + m / 100)))}`);
        out.push(`Ice Lance = round(Attack × 0.48 × Legendary strength) = ${n(Math.round(atk * 0.48))} (crit vs Frozen / Brittle only)`);
        out.push('Freeze deals no damage; it skips the enemy turn (shorter vs deep enemies, Deep Freeze + Legendary strength turns). All Frost damage × (1 − enemy Frost resist / 100).');
        break;
      }
      case 'fire-mastery': {
        const tick = r(12 * (1 + sp / 135) * (1 + m / 135));
        head('Damage (Fire)');
        out.push(`Burn tick = max(1, round((12 + Hellfire + Hot Pursuit) × (1 + Spell Power / 135) × (1 + Fire Mastery / 135))) = round(12 × ${fmtNum(1 + sp / 135)} × ${fmtNum(1 + m / 135)}) = ${n(tick)}`);
        out.push(`Each turn: tick × (1 + ramp / 100), ramp +2.5% per turn up to 20% (Inferno, Combustion, Meteor Core) → up to ${n(Math.round(tick * 1.2))}; × (1 − enemy Fire resist / 100)`);
        out.push(`Burn lasts 4 turns; every 4 ticks it Detonates for tick × 1.55 = ${n(Math.round(tick * 1.55))}`);
        out.push('Hellfire adds + round(1.25 × Legendary strength) per attack (cap 16) and Hot Pursuit + round(1.25 × Legendary strength) per proc (cap 14) to the 12 base');
        break;
      }
      case 'poison-mastery': {
        const per = r(3.8 * (1 + sp / 160) * (1 + m / 180));
        const strike = r(8 * (1 + sp / 160) * (1 + m / 180));
        head('Damage (Poison)');
        out.push(`Damage per stack = max(1, round(3.8 × (1 + Spell Power / 160) × (1 + Poison Mastery / 180))) = round(3.8 × ${fmtNum(1 + sp / 160)} × ${fmtNum(1 + m / 180)}) = ${n(per)}`);
        out.push(`Tick = damage per stack × (1 + (min(stacks, 15) − 1) × 0.34) × (1 + decay ramp / 100, +4% per tick up to 50%) → 1 stack ${n(per)}, 12 stacks ${n(Math.round(per * (1 + 11 * 0.34)))}, 15 stacks ${n(Math.round(per * (1 + 14 * 0.34)))}`);
        out.push(`Poison strike (Miasma, Bile Touch) = round(8 × (1 + Spell Power / 160) × (1 + Poison Mastery / 180)) × Legendary strength × (1 + stacks × 4.5%) × 1.6 = ${n(Math.round(strike * 1.6))} at 0 stacks, ${n(Math.round(strike * (1 + 12 * 0.045) * 1.6))} at 12`);
        out.push('Poison lasts 5 turns, 12 stacks max (400 with Deadly Toxin); never crits. × (1 − enemy Poison resist / 100)');
        break;
      }
      case 'lightning-mastery': {
        const tick = r(8 * (1 + sp / 100) * (1 + m / 100));
        const strike = (base) => Math.round(r(base * (1 + sp / 100) * (1 + m / 100)) * 0.5);
        head('Damage (Lightning)');
        out.push(`Shock tick = max(1, round((8 + surge) × (1 + Spell Power / 100) × (1 + Lightning Mastery / 100))) = round(8 × ${fmtNum(1 + sp / 100)} × ${fmtNum(1 + m / 100)}) = ${n(tick)}`);
        out.push(`Each turn: tick × (1 + sum of ramps / 100) (Static / Overcharge / Shock Overcharge: +5.5% per proc, up to 50% each) × (1 − enemy Lightning resist / 100)`);
        out.push(`Lightning strike = round(base × (1 + Spell Power / 100) × (1 + Lightning Mastery / 100)) × Legendary strength × (1 + Shock stacks × 4.5%) × 0.5 → mastery strike (base 7) ${n(strike(7))}, Thundercall (9) ${n(strike(9))}, Stormblade / Voltaic Touch (11) ${n(strike(11))} at 0 stacks`);
        out.push('Shock lasts 3 turns, 5 stacks max; Lightning procs and Shock ignore Armor (Season 1); Tempest: Shock ticks ignore 10% of enemy Lightning resist; never crits');
        break;
      }
      case 'bleed-mastery': {
        const per = r(11 * (1 + ap / 100) * (1 + m / 100));
        head('Damage (Bleed)');
        out.push(`Damage per stack = max(1, round(11 × (1 + Attack Power / 100) × (1 + Bleed Mastery / 100))) = round(11 × ${fmtNum(1 + ap / 100)} × ${fmtNum(1 + m / 100)}) = ${n(per)}`);
        out.push(`Tick = damage per stack × (1 + (min(stacks, 14) − 1) × 0.16) × (1 − enemy Bleed resist / 100) → 1 stack ${n(per)}, 12 stacks ${n(Math.round(per * (1 + 11 * 0.16)))}`);
        out.push(`Weapon autos × (1 + min(2, Bleed Mastery / 250,000)) = × ${fmtNum(1 + Math.min(2, m / 250000), 4)}`);
        out.push('Bleed lasts 5 turns, 12 stacks max; crits only with Hemorrhage (tick × Crit Damage / 100 × (1 + 0.25 × Legendary strength))');
        break;
      }
      case 'shadow-mastery': {
        head('Damage (Shadow)');
        out.push(`Void Strike = max(1, round(28 × (1 + Spell Power / 100) × (1 + Shadow Mastery / 100) × 1.38)) × Legendary strength = ${n(r(28 * (1 + sp / 100) * (1 + m / 100) * 1.38))}`);
        out.push(`Ambush = max(1, round(18 × (1 + Attack Power / 100) × (1 + Shadow Mastery / 100) × 1.38)) × Legendary strength × max(1, Crit Damage / 100) = ${n(Math.round(r(18 * (1 + ap / 100) * (1 + m / 100) * 1.38) * Math.max(1, cd / 100)))}`);
        out.push(`Umbra poke (each auto, 5 turns) = round(14 × (1 + Spell Power / 100) × (1 + Shadow Mastery / 100)) × Legendary strength = ${n(r(14 * (1 + sp / 100) * (1 + m / 100)))}; autos × (1 + 0.40 × Legendary strength)`);
        out.push('Shadow Echo: bursts × (1 + 0.65 × Legendary strength). Stun deals no damage; it skips the enemy turn. × (1 − enemy Shadow resist / 100)');
        break;
      }
      case 'holy-mastery': {
        const b = 1 + Math.min(0.35, m / 8000);
        head('Barrier (Holy)');
        out.push(`Every Barrier grant × (1 + min(0.35, Holy Mastery / 8000)) = × ${fmtNum(b, 4)}`);
        out.push(`Sanctuary (fight start) = round(max Health × 12% × Legendary strength) × that = ${n(Math.round(r(hp * 0.12) * b))}; Consecration (per round) ${n(Math.round(r(hp * 0.04) * b))}; Ironbound (per Block) ${n(Math.round(r(hp * 0.03) * b))}`);
        out.push(`Barrier cap = round(max Health × 60%) = ${n(Math.round(hp * 0.6))}; expires after 5 turns without a new grant (Unbreakable: never)`);
        break;
      }
      case 'vampire-mastery': {
        head('Damage (Vampire)');
        out.push(`Crimson Strike = max(1, round(18 × (1 + Attack Power / 100) × (1 + Vampire Mastery / 100))) × Legendary strength = ${n(r(18 * (1 + ap / 100) * (1 + m / 100)))}, × 2.25 while Sanguine = ${n(Math.round(r(18 * (1 + ap / 100) * (1 + m / 100)) * 2.25))}`);
        out.push(`Vampiric Touch (on crit) = max(1, round(14 × (1 + Attack Power / 100) × (1 + Vampire Mastery / 100))) × Legendary strength = ${n(r(14 * (1 + ap / 100) * (1 + m / 100)))}`);
        out.push(`Weapon autos × (1 + min(2, Vampire Mastery / 250,000)) = × ${fmtNum(1 + Math.min(2, m / 250000), 4)}; Sanguine (Health ≥ 85%) adds the Sanguine % above and damage taken × (1 − commitment × 22%)`);
        break;
      }
      case 'execute-mastery': {
        head('Damage (Execute)');
        out.push(`Strikes × (1 + min(2, Execute Mastery / 250,000)) = × ${fmtNum(1 + Math.min(2, m / 250000), 4)}`);
        out.push(`Prey Mark tick (4+ Execute pieces, each turn) = round(stacks × (Attack Power × 16 + Execute Mastery × 8)) = ${n(Math.round(ap * 16 + m * 8))} per stack (× 1.45 with full Bloodhunt)`);
        out.push('Execute Crit: crit × (1 + 0.65 × Legendary strength) in Execute range; Finisher × (1 + 0.5 × Legendary strength); 6+ pieces: × (1 + 0.125 × pieces)');
        break;
      }
      case 'thorns-mastery': {
        head('Damage (Thorns)');
        out.push(`Thorns reflect (when hit, THORNS effect) = max(1, round(18 × (1 + Attack Power / 100) × (1 + Thorns Mastery / 100))) = ${n(r(18 * (1 + ap / 100) * (1 + m / 100)))}`);
        out.push(`Razorwire (every hit taken) = max(1, round(36 × (1 + Attack Power / 100) × (1 + Thorns Mastery / 100) × Legendary strength)) = ${n(r(36 * (1 + ap / 100) * (1 + m / 100)))}`);
        out.push('Retribution reflects the full Thorns value on every Block; Living Briar reflects absorbed Barrier × 1.25 × Legendary strength');
        break;
      }
    }
    return out;
  }

  // Builds the lines of text explaining how `key`'s displayed value was
  // computed, plugging in the kit's real numbers wherever a raw total is
  // available. Returns an array of strings (one tooltip line each).
  function describeStatFormula(key, ctx){
    const meta = STAT_FORMULA_META[key];
    if(!meta) return [];

    const raw = ctx.totals[key];
    const depthMult = ctx.depthMult;
    const scoreTxt = ctx.score !== undefined ? fmtNum(ctx.score) : '-';
    const lines = [];
    // Live formula params for this stat (undefined for kinds that don't
    // use STAT_FORMULAS, e.g. 'score-avg' / 'flat-sum').
    const p = meta.formulaKey ? STAT_FORMULAS[meta.formulaKey] : undefined;

    // Results always come from displayTotals (what the panel shows), so a
    // tooltip can never disagree with its number. Formulas match the
    // game's calculateCharacterLoadout().
    const shown = (k) => (ctx.displayTotals && ctx.displayTotals[k] !== undefined) ? ctx.displayTotals[k] : undefined;
    const ascension = typeof isMythicEffectEquipped === 'function' && isMythicEffectEquipped('ELEMENTAL ASCENSION');
    const ascensionKeys = ['frost-mastery', 'fire-mastery', 'poison-mastery', 'lightning-mastery', 'bleed-mastery', 'shadow-mastery', 'holy-mastery'];
    switch(meta.kind){
      case 'score-avg':
        lines.push('Formula: Gear Level = max(1, round(average depth of equipped items, with a bonus for quality))');
        lines.push('Push more than 55 depths past your Power and enemies get stronger with every extra depth.');
        lines.push(`Depth multiplier = max(1, Gear Level / 10) = ${fmtNum(depthMult)}`);
        break;

      case 'flat-sum':
        lines.push(meta.note || `${meta.name} = round(sum of this affix from equipped items)`);
        if(meta.name === 'Armor') lines.push(`Armor also adds × ${STAT_FORMULAS.defense.multiplier} to Defense.`);
        break;

      case 'health':
        lines.push(`Formula: Health = round(${p.base} + Health affixes × ${p.healthMultiplier})`);
        lines.push(`Health affixes: ${fmtNum(raw || 0)}`);
        lines.push(`Result: ${fmtNum(shown('health'))}`);
        break;

      case 'defense':
        lines.push(`Formula: Defense = round((Defense affixes + Armor affixes) × ${p.multiplier})`);
        lines.push(`Defense affixes: ${fmtNum(raw || 0)} · Armor affixes: ${fmtNum(ctx.totals['armor'] || 0)}`);
        lines.push(`Result: ${fmtNum(shown('defense'))}`);
        break;

      case 'effective-defense':
        {
          const def = shown('defense') || 0;
          lines.push(`Formula: Defense ≤ ${fmtNum(EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD)} ? Defense : ${fmtNum(EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD)} + (Defense − ${fmtNum(EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD)}) × ${EFFECTIVE_DEFENSE_SOFTCAP_RATE}`);
          const overCap = Math.max(0, def - EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD);
          lines.push(def > EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD
            ? `${fmtNum(EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD)} + (${fmtNum(def)} − ${fmtNum(EFFECTIVE_DEFENSE_SOFTCAP_THRESHOLD)}) × ${EFFECTIVE_DEFENSE_SOFTCAP_RATE}`
            : `Defense: ${fmtNum(def)} (under the softcap)`);
          lines.push(`Result: ${fmtNum(shown('effective-defense') !== undefined ? shown('effective-defense') : def)}`);
          lines.push('Enemy hits: max(1, round(enemy Attack × 100 / (100 + Effective Defense × 8)))');
        }
        break;

      case 'attack':
        {
          const ap = ctx.totals['attack-power'] || 0;
          const sp = ctx.totals['spell-power'] || 0;
          const colossus = typeof isMythicEffectEquipped === 'function' && isMythicEffectEquipped('COLOSSUS');
          const colossusAp = colossus ? Math.round((STAT_FORMULAS.health.base + (ctx.totals['health'] || 0) * STAT_FORMULAS.health.healthMultiplier) * 0.02) : 0;
          lines.push(`Formula: Attack = max(1, round(${p.base} + Attack Power + Spell Power × ${p.spellPowerMultiplier}))`);
          lines.push(`Attack Power: ${fmtNum(ap)}${colossus ? ` + ${fmtNum(colossusAp)} (Colossus: 2% of max Health)` : ''} · Spell Power: ${fmtNum(sp)}`);
          lines.push(`Result: ${fmtNum(shown('attack'))}`);
          lines.push('Your hit on an enemy: max(1, round(Attack × 100 / (100 + enemy effective Defense))), enemy effective Defense capped at 150 past depth 50');
          // DoT / proc scaling (same multipliers the combat code uses)
          const mAp = 1 + (ap + colossusAp) / 100;
          // Bases and divisors from COMBAT_BALANCE (1.0.10.78).
          const mSp = 1 + sp / 100;
          const mBurn = 1 + sp / 135;
          const mPoison = 1 + sp / 160;
          lines.push(`Bleed per stack: 11 ${formatCompactMultiplier(mAp)} (and × (1 + Bleed Mastery / 100))`);
          lines.push(`Burn tick: 12 ${formatCompactMultiplier(mBurn)} (and × (1 + Fire Mastery / 135))`);
          lines.push(`Shatter: 18 ${formatCompactMultiplier(mSp)} × 1.15 · Shock tick: 8 ${formatCompactMultiplier(mSp)} (and × (1 + Frost / Lightning Mastery / 100))`);
          lines.push(`Poison per stack: 3.8 ${formatCompactMultiplier(mPoison)} (and × (1 + Poison Mastery / 180))`);
        }
        break;

      case 'crit-chance-cap':
        lines.push(`Formula: min(${p.cap}, round(${p.base} + ${meta.sourceLabel} / (${meta.sourceLabel} + ${p.scale} × depth multiplier) × 95))`);
        {
          const ratingVal = raw || 0;
          const gearChance = ratingVal > 0 ? (ratingVal / (ratingVal + p.scale * depthMult)) * 95 : 0;
          lines.push(`${meta.sourceLabel}: ${fmtNum(ratingVal)} · depth multiplier: ${fmtNum(depthMult)} (Gear Level ${scoreTxt})`);
          lines.push(`Base: ${p.base}% · From rating: ${fmtNum(gearChance)}%`);
          lines.push(`Result: ${fmtNum(shown('crit-chance'))}%`);
        }
        break;

      case 'rating-chance':
        {
          const rounded = key === 'attack-speed';
          lines.push(`Formula: min(${p.cap}, ${rounded ? 'round(' : ''}${meta.sourceLabel} / (${meta.sourceLabel} + ${p.scale} × depth multiplier) × 95${rounded ? ')' : ''})`);
          if(raw !== undefined){
            const rawPct = raw > 0 ? raw / (raw + p.scale * depthMult) * 95 : 0;
            lines.push(`${meta.sourceLabel}: ${fmtNum(raw)} · depth multiplier: ${fmtNum(depthMult)} (Gear Level ${scoreTxt})`);
            lines.push(`Before cap: ${fmtNum(rawPct)}%`);
            lines.push(`Result: ${fmtNum(shown(key))}%`);
          }
          if(key === 'attack-speed') lines.push('Chance of a second attack each turn.');
          if(key === 'life-steal') lines.push('Heal per hit: max(1, round(max Health × Life Steal × 0.01))');
        }
        break;

      case 'exp-resist':
        {
          const resistCap = normMode === 'pvp' ? 90 : p.cap;
          lines.push(`Formula: min(${resistCap}, round((1 − e^(−${meta.sourceLabel} / (${p.scale} × depth multiplier))) × 95))${pvpModeEnabled ? ' (PvP cap 90)' : ''}`);
          if(raw !== undefined){
            lines.push(`${meta.sourceLabel}: ${fmtNum(raw)} · depth multiplier: ${fmtNum(depthMult)} (Gear Level ${scoreTxt})`);
            lines.push(`Result: ${fmtNum(shown('resist'))}%`);
          }
          lines.push('Reduces elemental damage (burn, poison, bleed, shock, frost, shadow) by that %.');
        }
        break;

      case 'mastery-chance':
        lines.push(`Formula: min(1, ${meta.name} / full-kit budget) × ${p.cap}%, full-kit budget = ${p.divisor} × depth multiplier`);
        if(raw !== undefined){
          lines.push(`${meta.name}: ${fmtNum(raw)}${ascension && ascensionKeys.includes(key) ? ' (incl. Elemental Ascension)' : ''} · depth multiplier: ${fmtNum(depthMult)} (Gear Level ${scoreTxt})`);
          lines.push(`Full-kit budget: ${p.divisor} × depth multiplier = ${fmtNum(p.divisor * depthMult, 0)} ${meta.name}`);
          lines.push(`Commitment: ${fmtNum((ctx.commitment || {})[key] || 0)}% (${meta.name} / full-kit budget, at most 100%)`);
          lines.push(`Result: ${fmtNum(shown(key))}%`);
        }
        if(ascension && ascensionKeys.includes(key)) lines.push('Elemental Ascension: each of the 7 masteries += round(sum of the 7 / 7)');
        break;

      case 'execute':
        lines.push(`Formula: min(${p.cap}, max(${p.minResult}, round(${meta.name} × ${p.multiplier})))`);
        if(raw !== undefined){
          lines.push(`${meta.name}: ${fmtNum(raw)}`);
          lines.push(`Result: ${fmtNum(shown(key))}% instant kill`);
          lines.push(`Execute range: enemy Health ≤ ${fmtNum((0.35 + Math.min(0.15, raw / 400)) * 100)}% (0.35 + min(0.15, ${meta.name} / 400))`);
        }
        break;

      case 'holy':
        lines.push(`Formula: min(${p.cap}, ${meta.name} / ${p.divisor} × 100)`);
        if(raw !== undefined){
          lines.push(`${meta.name}: ${fmtNum(raw)}${ascension ? ' (incl. Elemental Ascension)' : ''}`);
          lines.push(`Result: +${fmtNum(shown(key))}% barrier`);
        }
        if(ascension) lines.push('Elemental Ascension: each of the 7 masteries += round(sum of the 7 / 7)');
        break;

      case 'vampire':
        lines.push(`Formula: commitment = min(1, ${meta.name} / (${p.divisor} × depth multiplier)); Sanguine autos + commitment × ${p.sanguineAutoPct}%`);
        if(raw !== undefined){
          const v = vampireMasteryParts(raw, depthMult);
          lines.push(`${meta.name}: ${fmtNum(raw)} · depth multiplier: ${fmtNum(depthMult)} (Gear Level ${scoreTxt}) · commitment ${fmtNum(v.commitment * 100)}%`);
          lines.push(`Blood Frenzy: +${fmtNum(v.frenzyAsPct)}% Attack Speed (cap ${p.frenzyAsCap}%)`);
          lines.push(`Blood Siphon: ${fmtNum(v.siphonPct)}% max Health per auto (cap ${p.siphonMaxHpPct}%)`);
          lines.push(`Always-on auto amp: +${fmtNum(v.autoAmpPct)}% (min(${p.autoAmpCapPct}, ${meta.name} / ${fmtNum(p.autoAmpScale)} × 100))`);
          lines.push(`Sanguine damage taken: × ${fmtNum(1 - v.commitment * (1 - p.sanguineDamageTakenMult), 3)} (1 − commitment × ${fmtNum((1 - p.sanguineDamageTakenMult) * 100)}%, ×${p.sanguineDamageTakenMult} at full commitment)`);
          lines.push(`Result: Sanguine autos (Health ≥ 85%) +${fmtNum(shown(key))}%`);
        }
        break;

      case 'thorns':
        lines.push(`Formula: Reflect = max(1, round(${p.reflectBase} × (1 + Attack Power / 100) × (1 + ${meta.name} / 100))) - only with the THORNS effect`);
        if(raw !== undefined){
          lines.push(`${meta.name}: ${fmtNum(raw)} · Attack Power: ${fmtNum(ctx.totals['attack-power'] || 0)} · commitment ${fmtNum((ctx.commitment || {})[key] || 0)}%`);
          const mult = thornsDamageTakenMult(raw, depthMult);
          lines.push(`Damage taken: × ${fmtNum(mult, 3)} (−${fmtNum((1 - mult) * 100)}%, max(0.5, 1 − min(1, ${meta.name} / (${p.divisor} × depth multiplier)) × ${p.drCap}%))`);
        }
        lines.push(shown(key) !== undefined ? `Result: ${fmtNum(shown(key))}` : 'Result: - (THORNS effect not equipped)');
        break;

      case 'crit-damage-cap':
        lines.push(`Formula: min(${p.cap}, round(${p.base} + Crit Damage from gear))`);
        {
          const gearBonus = raw || 0;
          lines.push(`Base: ${p.base}% · From gear: ${fmtNum(gearBonus)}%`);
          lines.push(`Result: ${fmtNum(shown('crit-damage'))}%`);
          lines.push('In combat: + Precision (65 × Legendary strength) + pet crit damage; crit hit = hit × Crit Damage / 100');
        }
        break;
    }

    lines.push(...masteryDamageLines(key, ctx, shown));

    // Always-on Legendary / Mythic bonuses added to the shown number
    // (effectStatBonuses): list them next to the game's sheet value.
    const bonuses = (ctx.effectBonuses || []).filter(b => b.stat === key);
    if(bonuses.length){
      const sheet = ctx.gameTotals && ctx.gameTotals[key];
      if(sheet !== undefined) lines.push(`Game stat sheet: ${fmtNum(sheet)}%`);
      bonuses.forEach(b => {
        let text = `+ ${b.effect}: +${fmtNum(b.amount)}%`;
        if(b.effect === 'HUNT FOCUS') text += ` (+${fmtNum(b.amount / 14 * 20)}% in Execute range, ignores the cap)`;
        if(b.effect === 'TIME DILATION') text += ' flat proc chance';
        lines.push(text);
      });
      lines.push(`Shown (in combat): ${fmtNum(shown(key))}%`);
    }

    return lines;
  }

  // Holds the data the stat-tooltip needs to describe the currently shown
  // numbers: which items contributed how much to each stat, plus the raw
  // totals / depthMult / score used to plug real numbers into the formula
  // text. Rebuilt on every computeEquippedStats() call.
  let lastStatTooltipData = null;

  // Recomputes every stat from scratch across all currently equipped
  // items and writes the results into the Mastery panel. Stats with no
  // contributing affix on any equipped item stay at "-".
  function computeEquippedStats(){
    markEquippedItemRows();
    const totals = {};
    // statKey -> [{ name, rarityKey, amount }] - which equipped item(s)
    // contributed how much raw Rating/Points/value to each stat. Powers
    // the "Sources" list in the stat-formula tooltip.
    const contributions = {};

    function addContribution(statKey, item, amount, tag){
      if(!contributions[statKey]) contributions[statKey] = [];
      contributions[statKey].push({
        name: (item.name || '(bez nazwy)') + (tag ? ` (${tag})` : ''),
        rarityKey: (item.rarityKey || '').toLowerCase(),
        amount
      });
    }

    const fateEquipped = isFateEquipped();

    equippedBySlot.forEach((itemId) => {
      const entry = itemsRegistry.get(itemId);
      if(!entry || !entry.data) return;
      const item = entry.data;
      const affixNames = item.affixes || [];
      const affixValues = getItemAffixValues(item);

      // FATE: this item's own quality roll decides whether ITS affixes
      // get the ×1.5 - every equipped item is checked individually, not
      // just the Orb of Destiny itself.
      const qualityTier = itemQualityTierKey(item);
      const fateBoostsThisItem = fateEquipped && (qualityTier === 'perfect' || qualityTier === 'godroll');

      affixNames.forEach((rawName, i) => {
        const name = (rawName || '').trim();
        const statKey = AFFIX_TO_STAT[name];
        if(!statKey) return;

        let num = parseAffixNumber(affixValues[i]);
        if(isNaN(num)) return;
        if(fateBoostsThisItem) num *= 1.5;

        totals[statKey] = (totals[statKey] || 0) + num;
        addContribution(statKey, item, num, fateBoostsThisItem ? 'FATE ×1.5' : null);

        // Attack Power / Spell Power also feed the combined "attack"
        // Sources list (the Attack line's tooltip), tagged so it's clear
        // which of the two an item is contributing.
        if(statKey === 'attack-power') addContribution('attack', item, num, fateBoostsThisItem ? 'AP · FATE ×1.5' : 'AP');
        if(statKey === 'spell-power') addContribution('attack', item, num, fateBoostsThisItem ? 'SP · FATE ×1.5' : 'SP');
      });

      // Score isn't an affix - it's a per-item field averaged across the
      // kit - so it needs its own contribution entry, built alongside the
      // affix loop rather than inside it.
      const itemScore = parseAffixNumber(getItemScoreValue(item));
      if(!isNaN(itemScore)) addContribution('score', item, itemScore);
    });

    const avgScore = getAverageEquippedScore();
    if(avgScore !== undefined) totals.score = Math.max(1, Math.round(avgScore));

    // Raw rating / mastery-point sums stay in `totals` (archetype heading,
    // tooltips); `displayTotals` holds what the game would show.
    // PvP and Dungeon: the game scales the kit's mastery points by its
    // quality power before the fight (applyArenaV2CombatNormalize /
    // scaleLoadoutByQuality).
    const dungeonQ = normMode !== 'off' ? dungeonQualityMult() : 1;
    const totalsForStats = dungeonQ === 1 ? totals : scaleMasteryTotals(totals, dungeonQ);
    const { displayTotals, depthMult, colossusBonus } = finalizeStatTotals(totalsForStats, {
      resistCap: normMode === 'pvp' ? 90 : undefined,
      colossus: isMythicEffectEquipped('COLOSSUS'),
      elementalAscension: isMythicEffectEquipped('ELEMENTAL ASCENSION'),
      thornsEffect: getEquippedItemsList().some(it => (it.effectName || '').trim().toUpperCase() === 'THORNS')
    });
    if(colossusBonus > 0){
      addContribution('attack', { name: 'Titan\'s Burden', rarityKey: 'mythic' }, colossusBonus, 'COLOSSUS · 2% Max HP');
    }

    // Kit numbers the game actually fights with (applyArenaV2CombatNormalize
    // for PvP, the dungeon party code for Dungeon) - see arenaKitAdjust /
    // dungeonKitAdjust. Both read the formula Health above as the "gear
    // health" source, the same number COLOSSUS reads a few lines up.
    if(normMode === 'dungeon') dungeonKitAdjust(displayTotals, dungeonQ);
    if(normMode === 'pvp') arenaKitAdjust(displayTotals, dungeonQ);

    // Always-on Legendary / Mythic bonuses (Precision, Hunt Focus,
    // Time Dilation, scaled by Genesis) - see effectStatBonuses. They
    // are added only to the numbers on screen (shownTotals): the game's
    // own stat sheet leaves them out and applies them in combat, and
    // the offline Battle Sims engine, which reads displayTotals, adds
    // them itself.
    const effectBonuses = effectStatBonuses(getEquippedItemsList(), getPetCarryInfo());
    const shownTotals = Object.assign({}, displayTotals);
    effectBonuses.forEach(b => {
      if(!Object.prototype.hasOwnProperty.call(shownTotals, b.stat)) return;
      shownTotals[b.stat] = Math.round((shownTotals[b.stat] + b.amount) * 100) / 100;
      addContribution(b.stat, { name: b.itemName, rarityKey: b.rarityKey }, b.amount, `${b.effect} · in combat`);
    });

    // Also updates the Battle Simulations tab's own copy of these same
    // Main/Secondary Stats panels (#battle-sims-main-secondary-stats
    // identical markup/data-stat attributes to the Equipment tab's
    // .center-panel version) from the exact same displayTotals write,
    // so both stay in sync with zero duplicated formatting logic.
    document.querySelectorAll('.center-panel .stat-value[data-stat], #battle-sims-main-secondary-stats .stat-value[data-stat]').forEach(el => {
      const key = el.dataset.stat;
      const hasValue = Object.prototype.hasOwnProperty.call(shownTotals, key);
      el.classList.toggle('stat-value-effect-boosted', effectBonuses.some(b => b.stat === key));
      if(!hasValue){
        el.textContent = '-';
        return;
      }
      const formatted = formatStatNumber(shownTotals[key]);
      el.textContent = PERCENT_STAT_KEYS.has(key) ? `${formatted}%` : formatted;
    });
    // The game's Build Power row (from the game code: 51-build-power.js).
    if(typeof window.__refreshBuildPower === 'function') window.__refreshBuildPower();

    // Snapshot everything the hover tooltip needs to explain "why is this
    // number what it is" - raw totals, the formula-converted values, the
    // depthMult/score they were plugged into, and which items contributed.
    const commitment = masteryCommitments(totals, depthMult);
    lastStatTooltipData = { totals, displayTotals: shownTotals, gameTotals: displayTotals, effectBonuses, contributions, depthMult, score: totals.score, commitment };

    // Exposed for the Battle Simulations engine (17-battle-sims-engine.js,
    // loaded after this file) - same shape as lastStatTooltipData above,
    // just reachable from outside this file's scope. Refreshed every time
    // computeEquippedStats() runs (i.e. every time equipment changes), so
    // Fight/Calculate DPR always read the current build, never a stale one.
    // shownTotals / effectBonuses: the numbers on screen, with the
    // always-on Legendary / Mythic bonuses (for the MAX / OVCP badges in
    // 26-redesign.js).
    window.__battleSimsPlayerData = { totals, displayTotals, shownTotals, effectBonuses, contributions, depthMult, score: totals.score, commitment };

    computeEquippedEffectTags();
    updateBattleSimsPanel(displayTotals, totals);
    computeBuildMasteryTags(displayTotals, contributions);
    // Archetype detection ranks the raw Mastery points (see
    // computeBuildArchetype).
    updateBuildArchetypeHeading(totals);
  }

  // =========================================================
  // "IF EQUIPPED" PREVIEW (Craft form)
  // =========================================================
  // The numbers the Main / Secondary Stats panel would show for any list
  // of items: same aggregation, formulas, PvP switch and always-on
  // Legendary bonuses as computeEquippedStats(), without touching the
  // page. Used to compare the current kit with the kit after equipping
  // the item being crafted.
  function computeShownStatsForItems(itemsList){
    const list = (itemsList || []).filter(Boolean);
    const totals = {};
    const hasMythic = (effect) => list.some(it => isMythicItem(it) && (it.effectName || '').trim().toUpperCase() === effect);
    const fate = hasMythic('FATE');
    list.forEach(item => {
      const affixNames = item.affixes || [];
      const affixValues = getItemAffixValues(item);
      const tier = itemQualityTierKey(item);
      const boost = fate && (tier === 'perfect' || tier === 'godroll');
      affixNames.forEach((rawName, i) => {
        const statKey = AFFIX_TO_STAT[(rawName || '').trim()];
        if(!statKey) return;
        let num = parseAffixNumber(affixValues[i]);
        if(isNaN(num)) return;
        if(boost) num *= 1.5;
        totals[statKey] = (totals[statKey] || 0) + num;
      });
    });
    const scores = list.map(it => parseAffixNumber(getItemScoreValue(it))).filter(n => !isNaN(n));
    if(scores.length) totals.score = Math.max(1, Math.round(scores.reduce((a, b) => a + b, 0) / scores.length));
    const dq = normMode !== 'off' ? dungeonQualityMult(list) : 1;
    const { displayTotals } = finalizeStatTotals(dq === 1 ? totals : scaleMasteryTotals(totals, dq), {
      resistCap: normMode === 'pvp' ? 90 : undefined,
      colossus: hasMythic('COLOSSUS'),
      elementalAscension: hasMythic('ELEMENTAL ASCENSION'),
      thornsEffect: list.some(it => (it.effectName || '').trim().toUpperCase() === 'THORNS')
    });
    if(normMode === 'dungeon') dungeonKitAdjust(displayTotals, dq);
    if(normMode === 'pvp') arenaKitAdjust(displayTotals, dq);
    const shown = Object.assign({}, displayTotals);
    effectStatBonuses(list, getPetCarryInfo()).forEach(b => {
      if(Object.prototype.hasOwnProperty.call(shown, b.stat)) shown[b.stat] = Math.round((shown[b.stat] + b.amount) * 100) / 100;
    });
    return shown;
  }

  // Where the item would go and what it would replace: [{ slotKey,
  // replacedId, replacedName }]. A Mythic goes to the Mythic slot; a
  // Ring / Trinket to an empty one of its two slots, otherwise either.
  // An item being edited that is already equipped stays in its slot.
  function equipCandidatesFor(item, editingId){
    if(editingId != null){
      for(const [slotKey, id] of equippedBySlot){
        if(String(id) === String(editingId)) return [{ slotKey, replacedId: id, replacedName: 'this item (before your edit)' }];
      }
    }
    const slots = isMythicItem(item) ? ['mythic']
      : Object.keys(SLOT_TYPE_MAP).filter(k => SLOT_TYPE_MAP[k] === item.type);
    if(!slots.length) return [];
    const empty = slots.filter(k => !equippedBySlot.get(k));
    const use = empty.length ? [empty[0]] : slots;
    return use.map(slotKey => {
      const id = equippedBySlot.get(slotKey);
      const entry = id ? itemsRegistry.get(id) : null;
      return { slotKey, replacedId: id || null, replacedName: entry && entry.data ? (entry.data.name || 'an item') : null };
    });
  }

  const SLOT_LABELS = { mythic: 'Mythic', helm: 'Helm', shield: 'Shoulders', chest: 'Chest', bracers: 'Bracers', gloves: 'Gloves',
    ring1: 'Ring 1', ring2: 'Ring 2', amulet: 'Amulet', waist: 'Waist', legs: 'Legs', boots: 'Boots',
    trinket1: 'Trinket 1', trinket2: 'Trinket 2', mainhand: 'Main Hand', offhand: 'Off Hand' };

  // Renders the preview into `container` for the crafted `item`.
  function renderEquipPreview(container, item, editingId){
    if(!container) return;
    if(!item || !item.type){
      container.innerHTML = '<p class="equip-preview-empty">Pick a type to see how equipping this item changes your stats.</p>';
      return;
    }
    const current = getEquippedItemsList();
    const before = computeShownStatsForItems(current);
    const cands = equipCandidatesFor(item, editingId);
    if(!cands.length){ container.innerHTML = ''; return; }
    const order = Array.from(document.querySelectorAll('.center-panel .stat-value[data-stat]')).map(el => el.dataset.stat);
    const nameOf = (k) => {
      const el = document.querySelector(`.center-panel .stat-value[data-stat="${k}"]`);
      const line = el && el.closest('.stat-line, .effective-defense-row');
      const n = line && line.querySelector('.stat-name');
      return n ? n.textContent.trim() : ((STAT_FORMULA_META[k] && STAT_FORMULA_META[k].name) || k);
    };
    const fmt = (k, v) => v === undefined ? '-' : (formatStatNumber(v) + (PERCENT_STAT_KEYS.has(k) ? '%' : ''));
    container.innerHTML = cands.map(c => {
      const kept = [];
      equippedBySlot.forEach((id, slotKey) => {
        if(slotKey === c.slotKey) return;
        const entry = itemsRegistry.get(id);
        if(entry && entry.data) kept.push(entry.data);
      });
      const after = computeShownStatsForItems(kept.concat([item]));
      const keys = order.filter(k => before[k] !== after[k] && !(before[k] === undefined && after[k] === undefined));
      const rows = keys.map(k => {
        const b = before[k], a = after[k];
        const diff = (Number(a) || 0) - (Number(b) || 0);
        const cls = diff > 0 ? 'is-up' : (diff < 0 ? 'is-down' : '');
        const sign = diff > 0 ? '+' : (diff < 0 ? '−' : '');
        return `<div class="equip-preview-row ${cls}"><span class="equip-preview-stat">${escapeHtml(nameOf(k))}</span>
          <span class="equip-preview-vals">${escapeHtml(fmt(k, b))} → <b>${escapeHtml(fmt(k, a))}</b></span>
          <span class="equip-preview-diff">${sign}${escapeHtml(fmt(k, Math.abs(diff)))}</span></div>`;
      }).join('');
      const where = `${SLOT_LABELS[c.slotKey] || c.slotKey}${c.replacedName ? ` · replaces ${escapeHtml(c.replacedName)}` : ' · empty slot'}`;
      return `<div class="equip-preview-block"><div class="equip-preview-where">If equipped in ${where}</div>
        ${rows || '<p class="equip-preview-empty">No change to your stats.</p>'}</div>`;
    }).join('');
  }
  window.__renderEquipPreview = renderEquipPreview;

  // =========================================================
  // PvP Arena stats - pure helper for Battle Simulations PvP mode
  // =========================================================
  // Computes the SAME Arena V2 PvP-normalized numbers computeEquippedStats()
  // above writes into Main Stats when the Equipment tab's PvP switch is
  // on - but as a pure function over an arbitrary list of item.data
  // objects, with NO side effects (no DOM writes, doesn't touch
  // equippedBySlot/pvpModeEnabled). Battle Simulations PvP mode needs
  // this because it computes stats for TWO builds at once - the
  // current player's own AND a picked opponent's Local/Community Build
  // - and at most one of those can ever be "what's currently equipped"
  // in this tab.
  //
  // Deliberately duplicates the affix-aggregation + formula-conversion
  // logic in computeEquippedStats() rather than refactoring that
  // function to be parametric: that function is load-bearing for the
  // Equipment tab display and heavily commented against specific
  // historical bugs (Armor not contributing, Elemental Ascension's
  // holy-inclusion, etc.) - duplicating a pure read-only variant here
  // is the lower-risk path, and matches the duplication already
  // accepted elsewhere in this codebase for Elemental Ascension (PvE +
  // P1 PvP + P2 PvP, 3 separate copies per the original audit).
  // Always applies PvP-only math (resist cap 90, Arena HP normalization)
  // since this function only ever exists to feed a PvP fight.
  function computeStatsFromItemsList(itemsList){
    const totals = {};
    const fateBoostActive = (itemsList || []).some(item => {
      const rk = (item.rarityKey || '').toLowerCase();
      return rk === 'mythic' && (item.effectName || '').trim().toUpperCase() === 'FATE';
    });

    (itemsList || []).forEach(item => {
      if(!item) return;
      if(typeof ensurePvpVariant === 'function') ensurePvpVariant(item);
      const affixNames = item.affixes || [];
      const affixValues = Array.isArray(item.pvpAffixValues) ? item.pvpAffixValues : getItemAffixValues(item);
      const qualityTier = itemQualityTierKey(item);
      const fateBoostsThisItem = fateBoostActive && (qualityTier === 'perfect' || qualityTier === 'godroll');

      affixNames.forEach((rawName, i) => {
        const name = (rawName || '').trim();
        const statKey = AFFIX_TO_STAT[name];
        if(!statKey) return;
        let num = parseAffixNumber(affixValues[i]);
        if(isNaN(num)) return;
        if(fateBoostsThisItem) num *= 1.5;
        totals[statKey] = (totals[statKey] || 0) + num;
      });
    });

    const scores = (itemsList || [])
      .map(item => item && typeof ensurePvpVariant === 'function' ? ensurePvpVariant(item) : item)
      .map(item => item ? parseAffixNumber(item.pvpScore != null ? item.pvpScore : getItemScoreValue(item)) : NaN)
      .filter(n => !isNaN(n));
    if(scores.length) totals.score = Math.max(1, Math.round(scores.reduce((a,b)=>a+b,0) / scores.length));

    const arenaQ = dungeonQualityMult((itemsList || []).filter(Boolean));
    const { displayTotals, depthMult } = finalizeStatTotals(arenaQ === 1 ? totals : scaleMasteryTotals(totals, arenaQ), {
      resistCap: 90, // Arena V2
      colossus: isMythicEffectInList(itemsList, 'COLOSSUS'),
      elementalAscension: isMythicEffectInList(itemsList, 'ELEMENTAL ASCENSION'),
      thornsEffect: (itemsList || []).some(it => it && (it.effectName || '').trim().toUpperCase() === 'THORNS')
    });

    // Arena V2 PvP kit numbers - always on here (see file header).
    arenaKitAdjust(displayTotals, arenaQ);

    return { totals, displayTotals, depthMult, score: totals.score };
  }

  // Legendary / Mythic effects whose bonus to a shown stat is always on
  // (numbers from the game's COMBAT_BALANCE, c593 bundle):
  //   PRECISION      Crit Damage  +65 × strength
  //   HUNT FOCUS     Crit Chance  +14 × strength (+20 in Execute range),
  //                  past the Crit Chance cap
  //   TIME DILATION  every mastery apply chance +12 (getProcChanceBonus)
  // strength = 1.5 with GENESIS, else 1, times the pet's carry strength
  // for an effect only the pet carries (legendaryStrength in the game:
  // Genesis × clamp(petCarryEffectStrength, 0, 1) when the effect is in
  // petCarryEffectIds). A carried effect that an equipped item already
  // has adds nothing: the game only lists it once, from the gear.
  // Conditional bonuses (Flurry, Apex Predator, First Blood, Relentless)
  // depend on the fight and stay out.
  const TIME_DILATION_STATS = ['frost-mastery', 'shadow-mastery', 'fire-mastery', 'poison-mastery', 'lightning-mastery', 'bleed-mastery'];
  function effectStatBonuses(itemsList, petCarry){
    const items = (itemsList || []).filter(Boolean);
    const effectOf = it => (it.effectName || '').trim().toUpperCase();
    const mythicItem = name => items.find(it => isMythicItem(it) && effectOf(it) === name);
    // An equipped item with the effect at full strength, else the pet's
    // carried one at its carry strength.
    const legendarySource = name => {
      const item = items.find(it => !isMythicItem(it) && effectOf(it) === name);
      if(item) return { item, mult: 1 };
      if(petCarry && petCarry.effectName.toUpperCase() === name){
        return { item: { name: `${petCarry.itemName || name} (pet ${petCarry.percent}%)`, rarityKey: petCarry.rarityKey }, mult: petCarry.percent / 100 };
      }
      return null;
    };
    const str = mythicItem('GENESIS') ? 1.5 : 1;
    const out = [];
    const push = (stat, amount, effect, item) => out.push({
      stat, amount: Math.round(amount * 100) / 100, effect,
      itemName: item.name || effect,
      rarityKey: (item.rarityKey || '').toLowerCase()
    });
    const precision = legendarySource('PRECISION');
    if(precision) push('crit-damage', 65 * str * precision.mult, 'PRECISION', precision.item);
    const hunt = legendarySource('HUNT FOCUS');
    if(hunt) push('crit-chance', 14 * str * hunt.mult, 'HUNT FOCUS', hunt.item);
    const dilation = mythicItem('TIME DILATION');
    if(dilation) TIME_DILATION_STATS.forEach(stat => push(stat, 12, 'TIME DILATION', dilation));
    return out;
  }

  // Item-list version of isMythicEffectEquipped() - same effectName
  // match, just against an arbitrary array instead of equippedBySlot.
  function isMythicEffectInList(itemsList, effectName){
    return (itemsList || []).some(item => item && isMythicItem(item) &&
      (item.effectName || '').trim().toUpperCase() === effectName.toUpperCase());
  }

  // Currently-equipped items as a plain array of item.data (order
  // doesn't matter) - used by Battle Simulations PvP mode to build the
  // LOCAL player's side of a PvP fight via computeStatsFromItemsList()/
  // buildEffectSetsFromItems(), independent of whatever the Equipment
  // tab's own PvP switch happens to be set to right now.

  // ---- Dungeon kit numbers (Season 1, dungeon party code) ----
  // quality power = getArenaV2QualityPowerMult(average quality %):
  //   q ≤ 100: (q / 100)³, above: 1 + (q − 100) / 5 × 0.4, q in [70, 105]
  function dungeonQualityMult(list){
    const qs = (list || getEquippedItemsList()).map(it => parseFloat(String(it.quality || '').replace(',', '.').replace('%', ''))).filter(n => Number.isFinite(n));
    if(!qs.length) return 1;
    const avg = Math.round(qs.reduce((a, b) => a + b, 0) / qs.length * 10) / 10;
    if(!(avg > 0)) return 1;
    const q = Math.max(70, Math.min(105, avg));
    return q <= 100 ? Math.pow(q / 100, 3) : 1 + (q - 100) / 5 * 0.4;
  }
  function scaleMasteryTotals(totals, q){
    const out = Object.assign({}, totals);
    Object.keys(out).forEach(k => {
      if(/-mastery$/.test(k) && typeof out[k] === 'number') out[k] = Math.max(0, Math.round(out[k] * q));
    });
    return out;
  }
  // Every kit fights at Depth 10,000 with its HP and attack multiplied by
  // the party power multiplier = enemy HP at depth 10,000 / 1,750,000
  // (DUNGEONS_REFERENCE_KIT_HP), after the quality power:
  //   HP = round(round(max(1, Health) × quality) × party)
  //   Attack = max(1, round(round(Attack × quality) × party))
  // Resist keeps the normal 75% cap.
  // ARENA V2 (applyArenaV2CombatNormalize in the game, unchanged in
  // Season 1): every kit is normalized against a depth 10,000 enemy's HP;
  // gear only adds through the Health above the base 75, ×1500, the sum
  // ×1.5 (×2 before 1.0.10.78), then the kit's quality power (same curve as Dungeons):
  //   gearHealth = max(0, Health − 75)
  //   HP     = max(1, round((enemy HP at depth 10,000 + gearHealth × 1500) × 1.5 × quality))
  //   Attack = max(1, round(Attack × quality))
  // (Just Build used ×50 and no quality power before - that matched an
  // older Arena V2 build, not the current one.)
  const ARENA_V2_DEPTH = 10000, ARENA_V2_HP_MULT = 1.5, ARENA_V2_GEAR_HEALTH_MULT = 1500;
  function arenaKitAdjust(displayTotals, q){
    if(typeof scaleEnemyStat !== 'function') return;
    const basePlayerHealth = (STAT_FORMULAS.health && STAT_FORMULAS.health.base) || 75;
    const gearHealth = Math.max(0, (displayTotals['health'] || 0) - basePlayerHealth);
    const baseEnemyHp = Math.max(1, scaleEnemyStat(ARENA_V2_DEPTH).health);
    displayTotals['health'] = Math.max(1, Math.round((baseEnemyHp + gearHealth * ARENA_V2_GEAR_HEALTH_MULT) * ARENA_V2_HP_MULT * q));
    displayTotals['attack'] = Math.max(1, Math.round((displayTotals['attack'] || 0) * q));
  }
  const DUNGEONS_REFERENCE_KIT_HP = 1750000;
  function dungeonPartyMult(){
    if(typeof scaleEnemyStat !== 'function') return 1;
    return Math.max(1, scaleEnemyStat(10000, 10000).health / DUNGEONS_REFERENCE_KIT_HP);
  }
  function dungeonKitAdjust(displayTotals, q){
    const party = dungeonPartyMult();
    const hp = Math.max(1, Math.round(Math.max(1, displayTotals['health'] || 0) * q));
    displayTotals['health'] = Math.max(1, Math.round(hp * party));
    const atk = Math.max(0, Math.round((displayTotals['attack'] || 0) * q));
    displayTotals['attack'] = Math.max(1, Math.round(atk * party));
  }

  function getEquippedItemsList(){
    const list = [];
    equippedBySlot.forEach((itemId) => {
      const entry = itemsRegistry.get(itemId);
      if(entry && entry.data) list.push(entry.data);
    });
    return list;
  }

  window.__computeStatsFromItemsList = computeStatsFromItemsList;
  window.__getEquippedItemsList = getEquippedItemsList;
  // Live getter (not a snapshot) - STAT_FORMULAS is reassigned wholesale
  // once fetchFormulasFromServer() resolves and again if an admin edits
  // it in the Access panel (10-access-panel.js), so anything that wants
  // "whatever the formulas currently are" (e.g. the Battle Simulations
  // Calcs tab) needs a function call, not a copied reference.
  window.__getStatFormulas = function(){ return STAT_FORMULAS; };


  // =========================================================
  // BUILD ARCHETYPE - auto-label the build (e.g. "FROST LIGHTNING")
  // from the equipped Masteries, with the game's own rules (see
  // computeBuildArchetype below).
  // =========================================================

  // Same palette as the Glossary's .gl-entry-tag.tag-* colors (style.css),
  // reused here so the archetype heading always matches the color a player
  // already associates with that school/theme elsewhere in the app.
  const ARCHETYPE_COLORS = {
    frost: '#7fd8ff',
    fire: '#ff9a3c',
    lightning: '#ffe94d',
    poison: '#4dd672',
    bleed: '#ff4444',
    shadow: '#b478f2',
    holy: '#fff6a8',
    crit: '#ff8c78',
    execute: '#b32020',
    thorns: '#a3a3a3',
    vampire: '#9c1f3f',
    neutral: '#f2f2f2'
  };

  // Average Score across currently equipped items (the kit's gear depth).
  function getAverageEquippedScore(){
    let sum = 0, count = 0;
    equippedBySlot.forEach((itemId) => {
      const entry = itemsRegistry.get(itemId);
      if(!entry || !entry.data) return;
      const num = parseAffixNumber(getItemScoreValue(entry.data));
      if(!isNaN(num)){ sum += num; count++; }
    });
    return count ? (sum / count) : undefined;
  }

  // Build identity since the Preseason patch (generateBuildArchetype +
  // rankIdentityMasteries, bundle c593201c): the two highest Masteries
  // with at least 12 points name the build ("FROST LIGHTNING"), highest
  // first, ties broken alphabetically by school key. One qualifying
  // school names it alone. Without one: CRIT (critScore ≥ 28 or crit
  // chance ≥ 40), THORNS (THORNS reflect ≥ 12), VAMPIRE (life steal
  // ≥ 5%), otherwise DUNGEON DELVER. BERSERKER and the three spell
  // names hang on build affixes (berserk / fireball / poisonNova /
  // chainLightning) that items in this app never carry.
  const IDENTITY_MASTERY_KEYS = {
    fire: 'fire-mastery', frost: 'frost-mastery', lightning: 'lightning-mastery', poison: 'poison-mastery',
    bleed: 'bleed-mastery', shadow: 'shadow-mastery', holy: 'holy-mastery', vampire: 'vampire-mastery',
    thorns: 'thorns-mastery', execute: 'execute-mastery'
  };
  const IDENTITY_MIN_POINTS = 12;

  function rankIdentityMasteries(totals){
    return Object.keys(IDENTITY_MASTERY_KEYS)
      .map(key => ({ key, score: totals[IDENTITY_MASTERY_KEYS[key]] || 0 }))
      .filter(x => x.score >= IDENTITY_MIN_POINTS)
      .sort((a, b) => (b.score - a.score) || a.key.localeCompare(b.key));
  }

  function computeBuildArchetype(totals){
    const depthMult = calcDepthMult(totals.score !== undefined ? totals.score : getAverageEquippedScore());
    const cc = STAT_FORMULAS.critChance;
    const critChancePct = critChanceFromRating(totals['crit-chance'] || 0, depthMult, cc.scale, cc.cap, cc.base);
    const critDamageTotal = critDamageTotalFromGear(totals['crit-damage']);
    const ls = STAT_FORMULAS.lifeSteal;
    const lifeStealPct = chanceFromRating(totals['life-steal'] || 0, depthMult, ls.scale, ls.cap);
    const thornsEquipped = getEquippedItemsList().some(it => (it.effectName || '').trim().toUpperCase() === 'THORNS');
    const thornsTotal = thornsEquipped ? thornsReflectDamage(totals['thorns-mastery'], totals['attack-power']) : 0;
    const critScore = critChancePct * 1.4 + Math.max(0, critDamageTotal - 150) / 3;
    const isHighCrit = critScore >= 28 || critChancePct >= 40;

    // Coloured by the leading school (the heading uses ARCHETYPE_COLORS).
    // `why` carries the numbers behind it for the heading's tooltip.
    const ranked = rankIdentityMasteries(totals);
    const why = { ranked, critChancePct, critDamageTotal, critScore, thornsEquipped, thornsTotal, lifeStealPct };
    const withColor = (label, colorKey, rule) => ({ label, colorKey, rule, why });
    if(ranked.length >= 2) return withColor(`${ranked[0].key.toUpperCase()} ${ranked[1].key.toUpperCase()}`, ranked[0].key, 'mastery');
    if(ranked.length === 1) return withColor(ranked[0].key.toUpperCase(), ranked[0].key, 'mastery');
    if(isHighCrit) return withColor('CRIT', 'crit', 'crit');
    if(thornsTotal >= 12) return withColor('THORNS', 'thorns', 'thorns');
    if(lifeStealPct >= 5) return withColor('VAMPIRE', 'vampire', 'vampire');
    return withColor('DUNGEON DELVER', 'neutral', 'none');
  }

  // Lines for the archetype heading's tooltip: the game's rule, in
  // order, with this build's numbers; the rule that named it is marked.
  function describeBuildArchetype(totals){
    const a = computeBuildArchetype(totals || {});
    const w = a.why;
    const mark = rule => (a.rule === rule ? '✓ ' : '· ');
    const title = s => s.charAt(0).toUpperCase() + s.slice(1);
    const points = Object.keys(IDENTITY_MASTERY_KEYS)
      .map(key => ({ key, score: (totals || {})[IDENTITY_MASTERY_KEYS[key]] || 0 }))
      .filter(x => x.score > 0)
      .sort((x, y) => (y.score - x.score) || x.key.localeCompare(y.key));
    const lines = [
      'Picked from equipped gear in this order, the first that fits (generateBuildArchetype in the game):',
      `${mark('mastery')}1. Masteries with ${IDENTITY_MIN_POINTS}+ points: the two highest name the build, highest first (one alone if only one qualifies; ties go alphabetically).`,
      points.length
        ? '     ' + points.slice(0, 6).map(x => `${title(x.key)} ${fmtNum(x.score, 0)}${x.score < IDENTITY_MIN_POINTS ? ' (under ' + IDENTITY_MIN_POINTS + ')' : ''}`).join(' · ')
        : '     No Mastery points equipped.',
      `${mark('crit')}2. CRIT: critScore ≥ 28 or Crit Chance ≥ 40%.`,
      `     critScore = Crit Chance × 1.4 + (Crit Damage − 150) / 3 = ${fmtNum(w.critChancePct)} × 1.4 + (${fmtNum(w.critDamageTotal)} − 150) / 3 = ${fmtNum(w.critScore)}`,
      `${mark('thorns')}3. THORNS: THORNS effect equipped and its reflect ≥ 12.`,
      `     ${w.thornsEquipped ? 'Reflect: ' + fmtNum(w.thornsTotal) : 'THORNS effect not equipped.'}`,
      `${mark('vampire')}4. VAMPIRE: Life Steal ≥ 5%.`,
      `     Life Steal: ${fmtNum(w.lifeStealPct)}%`,
      `${mark('none')}5. Otherwise DUNGEON DELVER.`
    ];
    return { label: a.label, lines };
  }

  const buildArchetypeHeadingEl = document.getElementById('build-archetype-heading');
  // Battle Simulations' fighter panel is headed by the build's archetype
  // too (it used to read a static "Your Fighter"), so both tabs name the
  // build the same way. Same label and color, set from the same place so
  // the two can't drift apart.
  const battleSimsHeadingEl = document.getElementById('battle-sims-main-heading');

  function updateBuildArchetypeHeading(totals){
    if(!buildArchetypeHeadingEl && !battleSimsHeadingEl) return;
    const { label, colorKey, why } = computeBuildArchetype(totals || {});
    const color = ARCHETYPE_COLORS[colorKey] || ARCHETYPE_COLORS.neutral;
    // For the PvP / Dungeon kit tabs (46-equipment-lineup.js): the name and
    // the identity schools (getBuildIdentitySchoolTokens in the game: the
    // two highest Masteries with 12+ points), which no two kits may share.
    document.dispatchEvent(new CustomEvent('jb:archetype', {
      detail: { label, color, schools: ((why && why.ranked) || []).slice(0, 2).map(x => x.key) }
    }));
    [buildArchetypeHeadingEl, battleSimsHeadingEl].forEach(el => {
      if(!el) return;
      // The Battle Sims heading also carries a collapse chevron drawn as
      // a ::after pseudo-element, so setting textContent is safe here.
      el.textContent = label;
      el.style.setProperty('--archetype-color', color);
    });
  }

  // =========================================================
  // EQUIPPED EFFECT TAGS - one Glossary-linked tag per unique Legendary/
  // Mythic effect currently equipped, rendered under the Mastery stats.
  // Hovering a tag pops up the matching Glossary entry's "summary" text
  // (see view-glossary.html, Chapter 3: Legendary/Mythic Effects).
  // =========================================================

  // GLOSSARY_DATA lives in 08-glossary.js, which loads AFTER this script,
  // so the lookup map is built lazily on first use (same pattern as
  // getEffectDescription() in 02-craft-form.js) rather than at load time.
  let _effectGlossaryByName = null;

  function buildEffectGlossaryLookup(){
    const map = {};
    if(typeof GLOSSARY_DATA === 'undefined') return map;
    (GLOSSARY_DATA.legendary || []).forEach(it => {
      map[(it.effect || '').toUpperCase()] = it;
    });
    (GLOSSARY_DATA.mythic || []).forEach(it => {
      map[(it.effect || '').toUpperCase()] = it;
    });
    (GLOSSARY_DATA.variants || []).forEach(it => {
      map[(it.effect || '').toUpperCase()] = it;
    });
    return map;
  }

  // Matches an item's free-text effectName (e.g. "Shatter") against a
  // Glossary effect key (e.g. "SHATTER") case-insensitively. Returns null
  // if nothing matches (e.g. a custom-crafted effect not in the Glossary).
  function getEffectGlossaryEntry(effectName){
    if(!_effectGlossaryByName) _effectGlossaryByName = buildEffectGlossaryLookup();
    return _effectGlossaryByName[(effectName || '').trim().toUpperCase()] || null;
  }

  const equippedEffectsSection = document.getElementById('equipped-effects-section');
  const equippedEffectsTags = document.getElementById('equipped-effects-tags');
  const buildMasteryTagsEl = document.getElementById('build-mastery-tags');

  // ---- BUILD MASTERY TAGS ----
  // Shown under the archetype heading whenever a Build Mastery's
  // displayed value has reached at least 80% of that mastery's own cap
  // (e.g. Frost Mastery caps at 30% - the tag appears once it's showing
  // 24%+). This is a read of the same displayTotals computeEquippedStats()
  // already produced for the stat panel, so it always matches what's on
  // screen.
  //
  // Vampire Mastery and Thorns Mastery are handled separately below:
  // neither has a cap (STAT_FORMULAS.vampireMastery / .thornsMastery has
  // no `cap` field), so "80% of max" isn't a defined threshold for them.
  // Instead they tag in once more than 5 equipped items are contributing
  // to that stat - see the item-count branch in computeBuildMasteryTags().
  const BUILD_MASTERY_TAG_DEFS = [
    { key: 'frost-mastery', label: 'Frost Mastery', formulaKey: 'frostMastery', elementKey: 'frost' },
    { key: 'fire-mastery', label: 'Fire Mastery', formulaKey: 'fireMastery', elementKey: 'fire' },
    { key: 'lightning-mastery', label: 'Lightning Mastery', formulaKey: 'lightningMastery', elementKey: 'lightning' },
    { key: 'execute-mastery', label: 'Execute Mastery', formulaKey: 'executeMastery', elementKey: 'execute' },
    { key: 'bleed-mastery', label: 'Bleed Mastery', formulaKey: 'bleedMastery', elementKey: 'bleed' },
    { key: 'shadow-mastery', label: 'Shadow Mastery', formulaKey: 'shadowMastery', elementKey: 'shadow' },
    { key: 'holy-mastery', label: 'Holy Mastery', formulaKey: 'holyMastery', elementKey: 'holy' },
    { key: 'poison-mastery', label: 'Poison Mastery', formulaKey: 'poisonMastery', elementKey: 'poison' }
  ];

  // Uncapped masteries: tagged by "more than N equipped items contribute
  // to this stat" instead of a %-of-cap threshold.
  const BUILD_MASTERY_ITEM_COUNT_DEFS = [
    { key: 'vampire-mastery', label: 'Vampire Mastery', elementKey: 'vampire' },
    { key: 'thorns-mastery', label: 'Thorns Mastery', elementKey: 'thorns' }
  ];

  const MASTERY_TAG_THRESHOLD = 0.8;
  const MASTERY_TAG_MIN_ITEM_COUNT = 5; // tag shows once MORE than this many items contribute

  function computeBuildMasteryTags(displayTotals, contributions){
    if(!buildMasteryTagsEl) return;

    buildMasteryTagsEl.innerHTML = '';

    function addTag(tagData){
      const el = document.createElement('span');
      el.className = `gl-entry-tag build-mastery-tag tag-${tagData.elementKey}`;
      el.textContent = tagData.label;
      buildMasteryTagsEl.appendChild(el);
      attachMasteryTagTooltip(el, tagData);
    }

    BUILD_MASTERY_TAG_DEFS.forEach(def => {
      const value = displayTotals[def.key];
      if(value === undefined || value === null) return;

      const cap = (STAT_FORMULAS[def.formulaKey] || {}).cap;
      if(!cap) return; // uncapped or missing formula - no "max" to compare against

      if(value < cap * MASTERY_TAG_THRESHOLD) return;

      addTag({ label: def.label, elementKey: def.elementKey, value, cap });
    });

    BUILD_MASTERY_ITEM_COUNT_DEFS.forEach(def => {
      const itemCount = ((contributions && contributions[def.key]) || []).length;
      if(itemCount <= MASTERY_TAG_MIN_ITEM_COUNT) return;

      addTag({ label: def.label, elementKey: def.elementKey, count: itemCount });
    });
  }

  // ---- EFFECT TAG TOOLTIP: shows the Glossary "summary" for a hovered tag ----
  const effectTagTooltip = document.createElement('div');
  effectTagTooltip.className = 'effect-tag-tooltip';
  effectTagTooltip.innerHTML = `
    <div class="effect-tag-tooltip-head">
      <span class="effect-tag-tooltip-name"></span>
      <span class="effect-tag-tooltip-element gl-entry-tag"></span>
    </div>
    <div class="effect-tag-tooltip-item"></div>
    <div class="effect-tag-tooltip-summary"></div>
    <div class="effect-tag-tooltip-combat"><span class="effect-tag-tooltip-combat-label">In combat</span><span class="effect-tag-tooltip-combat-text"></span></div>
  `;
  document.body.appendChild(effectTagTooltip);
  const effectTagTooltipName = effectTagTooltip.querySelector('.effect-tag-tooltip-name');
  const effectTagTooltipElement = effectTagTooltip.querySelector('.effect-tag-tooltip-element');
  const effectTagTooltipItem = effectTagTooltip.querySelector('.effect-tag-tooltip-item');
  const effectTagTooltipSummary = effectTagTooltip.querySelector('.effect-tag-tooltip-summary');
  const effectTagTooltipCombat = effectTagTooltip.querySelector('.effect-tag-tooltip-combat');
  const effectTagTooltipCombatText = effectTagTooltip.querySelector('.effect-tag-tooltip-combat-text');
  const effectTagTooltipCombatLabel = effectTagTooltip.querySelector('.effect-tag-tooltip-combat-label');

  function positionEffectTagTooltip(evt){
    const pad = 16;
    const rect = effectTagTooltip.getBoundingClientRect();
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    if(x + rect.width > window.innerWidth - 8) x = evt.clientX - rect.width - pad;
    if(y + rect.height > window.innerHeight - 8) y = evt.clientY - rect.height - pad;
    effectTagTooltip.style.left = Math.max(8, x) + 'px';
    effectTagTooltip.style.top = Math.max(8, y) + 'px';
  }

  // Title-cases an element key ("execute" -> "Execute") for display in the
  // tooltip's element tag, matching how the Glossary itself labels it.
  function formatElementLabel(raw){
    return (raw || '')
      .split(' ')
      .filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  // Same box for things that are not Legendary effects (the pet chip on
  // build cards): info = { title, tag, tagClass, color, sub, summary,
  // combatLabel, combat }. Only the given lines are shown.
  function showInfoTooltip(info, evt){
    if(info.color) effectTagTooltip.style.setProperty('--tooltip-color', info.color);
    else effectTagTooltip.style.removeProperty('--tooltip-color');
    effectTagTooltipName.textContent = info.title || '';
    effectTagTooltipElement.className = `effect-tag-tooltip-element gl-entry-tag ${info.tagClass || 'tag-neutral'}`;
    effectTagTooltipElement.textContent = info.tag || '';
    effectTagTooltipElement.style.display = info.tag ? '' : 'none';
    effectTagTooltipItem.textContent = info.sub || '';
    effectTagTooltipItem.style.display = info.sub ? '' : 'none';
    effectTagTooltipSummary.textContent = info.summary || '';
    effectTagTooltipSummary.style.display = info.summary ? '' : 'none';
    effectTagTooltipSummary.style.whiteSpace = 'pre-line';
    effectTagTooltipCombatLabel.textContent = info.combatLabel || 'In combat';
    effectTagTooltipCombatText.textContent = info.combat || '';
    effectTagTooltipCombat.style.display = info.combat ? '' : 'none';
    positionEffectTagTooltip(evt);
    effectTagTooltip.classList.add('visible');
  }

  function showEffectTagTooltip(tagData, evt){
    effectTagTooltipCombatLabel.textContent = 'In combat';
    effectTagTooltipSummary.style.whiteSpace = '';
    const color = RARITY_SLOT_COLORS[tagData.rarityKey] || '';
    if(color) effectTagTooltip.style.setProperty('--tooltip-color', color);
    else effectTagTooltip.style.removeProperty('--tooltip-color');

    effectTagTooltipName.textContent = tagData.effectName;

    const glossaryEntry = tagData.glossaryEntry;
    const elementKey = glossaryEntry ? glossaryEntry.element : '';
    effectTagTooltipElement.className = `effect-tag-tooltip-element gl-entry-tag tag-${elementKey || 'neutral'}`;
    effectTagTooltipElement.textContent = elementKey ? formatElementLabel(elementKey) : '';
    effectTagTooltipElement.style.display = elementKey ? '' : 'none';

    if(glossaryEntry){
      effectTagTooltipItem.textContent = tagData.petCarry
        ? `${glossaryEntry.item || tagData.petCarry.itemName} - carried by your pet at ${tagData.petCarry.percent}% strength`
        : (glossaryEntry.item || '');
      // (a variant: its family tag after the item's name)
      const ttVariant = typeof legendaryVariantOfEffect === 'function' ? legendaryVariantOfEffect(tagData.effectName) : null;
      if(ttVariant && effectTagTooltipItem.textContent && typeof variantBadgeHtml === 'function') effectTagTooltipItem.insertAdjacentHTML('beforeend', variantBadgeHtml(ttVariant.name));
      effectTagTooltipItem.style.display = effectTagTooltipItem.textContent ? '' : 'none';
      effectTagTooltipSummary.textContent = glossaryEntry.summary || '';
      effectTagTooltipSummary.style.display = glossaryEntry.summary ? '' : 'none';
      // The formula line ("In combat"). S there already includes a pet
      // carry's strength, so it reads the same for carried effects.
      effectTagTooltipCombatText.textContent = glossaryEntry.combat || '';
      effectTagTooltipCombat.style.display = glossaryEntry.combat ? '' : 'none';
    } else {
      effectTagTooltipCombat.style.display = 'none';
      effectTagTooltipItem.style.display = 'none';
      effectTagTooltipSummary.textContent = 'No matching Glossary entry found for this effect.';
      effectTagTooltipSummary.style.display = '';
    }

    positionEffectTagTooltip(evt);
    effectTagTooltip.classList.add('visible');
  }

  function hideEffectTagTooltip(){
    effectTagTooltip.classList.remove('visible');
  }

  // ---- BUILD MASTERY TAG TOOLTIP ----
  // The mastery tags (under the archetype heading and on build cards)
  // used a plain title attribute, so they showed the browser's own
  // unstyled box after a delay while the Active Effects chips beside
  // them showed this themed one. Same box, same trigger (hover on
  // desktop, long press on touch through attachTooltipTrigger).
  // tagData: { label, elementKey, value?, cap?, count? } - value/cap for
  // the capped masteries, count for Vampire / Thorns.
  function masteryTagDetail(tagData){
    if(tagData.count != null) return `${tagData.count} equipped items contributing`;
    return `${formatStatNumber(tagData.value)}% of a ${tagData.cap}% cap`;
  }
  function masteryTagRule(tagData){
    return tagData.count != null
      ? 'Tagged once more than 5 equipped items carry this mastery.'
      : 'Tagged once the build reaches 80% of the cap.';
  }

  function showMasteryTagTooltip(tagData, evt, tagEl){
    // The tag's own element color (tag-<element> rules), so the frame
    // matches the chip that was hovered.
    const color = tagEl ? getComputedStyle(tagEl).color : '';
    if(color) effectTagTooltip.style.setProperty('--tooltip-color', color);
    else effectTagTooltip.style.removeProperty('--tooltip-color');

    effectTagTooltipName.textContent = tagData.label;
    effectTagTooltipElement.className = `effect-tag-tooltip-element gl-entry-tag tag-${tagData.elementKey || 'neutral'}`;
    effectTagTooltipElement.textContent = tagData.elementKey ? formatElementLabel(tagData.elementKey) : '';
    effectTagTooltipElement.style.display = tagData.elementKey ? '' : 'none';
    effectTagTooltipItem.textContent = masteryTagDetail(tagData);
    effectTagTooltipItem.style.display = '';
    effectTagTooltipSummary.textContent = masteryTagRule(tagData);
    effectTagTooltipSummary.style.display = '';

    positionEffectTagTooltip(evt);
    effectTagTooltip.classList.add('visible');
  }

  function attachMasteryTagTooltip(el, tagData){
    el.removeAttribute('title');
    el.setAttribute('aria-label', `${tagData.label}: ${masteryTagDetail(tagData)}`);
    const show = (e) => showMasteryTagTooltip(tagData, e, el);
    if(typeof attachTooltipTrigger === 'function'){
      attachTooltipTrigger(el, { show, hide: hideEffectTagTooltip, position: positionEffectTagTooltip });
    } else {
      el.addEventListener('mouseenter', show);
      el.addEventListener('mousemove', positionEffectTagTooltip);
      el.addEventListener('mouseleave', hideEffectTagTooltip);
    }
  }

  // Recomputes the set of Legendary/Mythic effect tags across all currently
  // equipped items and re-renders them under the Mastery stats. The same
  // effect equipped on more than one slot (e.g. two rings) is shown once.
  // Shared by both the Equipment tab's "Active Effects" panel and the
  // Battle Simulations sidebar's "Active Effects" panel (see
  // updateBattleSimsPanel below) - both need the exact same
  // dedupe/glossary-lookup logic against whatever's CURRENTLY equipped,
  // just rendered into two different containers.
  function collectEquippedEffectTags(){
    const seen = new Set();
    const tags = [];

    equippedBySlot.forEach((itemId) => {
      const entry = itemsRegistry.get(itemId);
      if(!entry || !entry.data) return;
      const item = entry.data;
      const rarityKey = (item.rarityKey || '').toLowerCase();
      if(rarityKey !== 'legendary' && rarityKey !== 'mythic') return;

      const effectName = (item.effectName || '').trim();
      if(!effectName) return;

      const dedupeKey = effectName.toUpperCase();
      if(seen.has(dedupeKey)) return;
      seen.add(dedupeKey);

      tags.push({
        effectName,
        rarityKey,
        glossaryEntry: getEffectGlossaryEntry(effectName)
      });
    });

    // The pet's carried item contributes its Legendary effect too, at a
    // strength set by the pet's rarity (see pets.carry.strengthByRarity
    // in the battle-sim meta). Shown as a chip like the rest, marked with
    // that percentage so it's clear it isn't running at full power.
    const petTag = collectPetCarryEffectTag(seen);
    if(petTag) tags.push(petTag);

    return tags;
  }

  const PET_CARRY_STRENGTH = { mythic: 1, legendary: 0.75, epic: 0.5, rare: 0.25, common: 0 };
  const PET_CARRY_MIN_LEVEL = 25;

  function getPetCarryInfo(pet){
    const p = pet || (typeof window.__getBattlePetSnapshot === 'function' ? window.__getBattlePetSnapshot() : null);
    if(!p || !p.carryItem) return null;
    const effectName = (p.carryItem.effectName || '').trim();
    if(!effectName) return null;
    const rarityKey = (p.rarity || '').toLowerCase();
    const strength = PET_CARRY_STRENGTH[rarityKey];
    if(!strength) return null;
    if((Number(p.level) || 0) < PET_CARRY_MIN_LEVEL) return null;
    return {
      effectName,
      itemName: p.carryItem.name || '',
      rarityKey: (p.carryItem.rarityKey || 'legendary').toLowerCase(),
      percent: Math.round(strength * 100)
    };
  }
  window.__getPetCarryInfo = getPetCarryInfo;

  function collectPetCarryEffectTag(seen){
    const info = getPetCarryInfo();
    if(!info) return null;
    const dedupeKey = info.effectName.toUpperCase();
    if(seen && seen.has(dedupeKey)) return null;
    if(seen) seen.add(dedupeKey);
    return {
      effectName: info.effectName,
      rarityKey: info.rarityKey,
      petCarry: info,
      glossaryEntry: getEffectGlossaryEntry(info.effectName)
    };
  }

  // Renders `tags` (from collectEquippedEffectTags) into `container`,
  // wiring up the same tooltip/sparkle behavior as the Equipment tab's
  // Active Effects chips wherever they're shown.
  function renderEquippedEffectTagsInto(container, tags){
    if(!container) return;
    container.innerHTML = '';
    tags.forEach(tagData => {
      const el = document.createElement('span');
      const elementKey = tagData.glossaryEntry ? tagData.glossaryEntry.element : 'neutral';
      el.className = `gl-entry-tag effect-tag tag-${elementKey}`;
      el.setAttribute('data-rarity', tagData.rarityKey);
      el.textContent = tagData.petCarry
        ? `${tagData.effectName} ${tagData.petCarry.percent}%`
        : tagData.effectName;
      // (a Legendary variant's effect: its family icon in front)
      const tagVariant = typeof legendaryVariantOfEffect === 'function' ? legendaryVariantOfEffect(tagData.effectName) : null;
      if(tagVariant && typeof variantIconHtml === 'function') el.insertAdjacentHTML('afterbegin', variantIconHtml(tagVariant.name));
      if(tagData.petCarry) el.classList.add('effect-tag-pet-carry');
      attachTooltipTrigger(el, {
        show: (e) => showEffectTagTooltip(tagData, e),
        hide: hideEffectTagTooltip,
        position: positionEffectTagTooltip
      });
      container.appendChild(el);
      applySlotSparkles(el, tagData.rarityKey, true);
    });
  }

  function computeEquippedEffectTags(){
    if(!equippedEffectsTags || !equippedEffectsSection) return;

    const tags = collectEquippedEffectTags();
    // Colored by the item's RARITY (Legendary/Mythic - same
    // orange/red glow+sparkle used on Local/Community Build cards,
    // see renderEffectsSummary in 11-local-builds.js), not by the
    // effect's element, so an effect tag's color always answers "how
    // rare is the item this came from" the same way it does
    // everywhere else a build's effects are shown.
    renderEquippedEffectTagsInto(equippedEffectsTags, tags);
    equippedEffectsSection.style.display = tags.length ? '' : 'none';
  }

  // The pet lives in another module (25-battle-pet.js) and doesn't fire a
  // change event, so its carried effect is polled the same way
  // 27-build-dpr.js watches the pet for its DPR fingerprint.
  let lastPetCarrySignature = null;
  setInterval(() => {
    const info = getPetCarryInfo();
    const sig = info ? `${info.effectName}|${info.percent}` : '';
    if(sig === lastPetCarrySignature) return;
    lastPetCarrySignature = sig;
    // The carried effect can move shown stats too (effectStatBonuses);
    // computeEquippedStats also redraws the Active Effects chips.
    if(typeof computeEquippedStats === 'function') computeEquippedStats();
    else computeEquippedEffectTags();
    if(battleSimsEffectsTags){
      const tags = collectEquippedEffectTags();
      renderEquippedEffectTagsInto(battleSimsEffectsTags, tags);
      battleSimsEffectsTags.style.display = tags.length ? '' : 'none';
      if(battleSimsEffectsEmpty) battleSimsEffectsEmpty.style.display = tags.length ? 'none' : '';
    }
  }, 1000);

  // ---- BATTLE SIMULATIONS SIDEBAR ----
  // The Battle Simulations tab lives on the same single-page app and
  // shares the SAME current-build state (equippedBySlot/itemsRegistry)
  // as the Equipment tab - there's only ever one "current build" at a
  // time, the same one Local Builds saves from. So rather than a
  // separate computation path, this just mirrors the numbers
  // computeEquippedStats() already produced into the sidebar's own
  // elements, and reuses collectEquippedEffectTags() for the effects
  // list. Called every time computeEquippedStats() runs, so it's never
  // stale - including when the tab isn't currently visible (cheap: a
  // handful of DOM writes).
  //
  // displayTotals[key] = the formula-converted % chance shown
  // everywhere else (e.g. "Frost Mastery: 34%").
  // totals[key]        = the RAW pre-formula rating/score total that
  //                       chance was computed from - what the user
  //                       asked to see labeled "Raw" next to the
  //                       chance, using each mastery's own stat name
  //                       (e.g. "Frost Mastery"), not the flavor name
  //                       of what it does (e.g. NOT "Chance to Freeze").
  const BATTLE_SIMS_MASTERY_KEYS = ['frost-mastery', 'fire-mastery', 'lightning-mastery', 'poison-mastery', 'shadow-mastery', 'bleed-mastery'];
  const battleSimsMasteryTable = document.getElementById('battle-sims-mastery-table');
  const battleSimsEffectsTags = document.getElementById('battle-sims-effects-tags');
  const battleSimsEffectsEmpty = document.getElementById('battle-sims-effects-empty');

  function updateBattleSimsPanel(displayTotals, totals){
    if(battleSimsMasteryTable){
      BATTLE_SIMS_MASTERY_KEYS.forEach(key => {
        const row = battleSimsMasteryTable.querySelector(`tr[data-mastery="${key}"]`);
        if(!row) return;
        const chanceCell = row.querySelector('td[data-col="chance"]');
        const rawCell = row.querySelector('td[data-col="raw"]');
        const hasValue = Object.prototype.hasOwnProperty.call(totals, key);
        if(chanceCell) chanceCell.textContent = hasValue ? `${fmtNum(displayTotals[key])}%` : '-';
        if(rawCell) rawCell.textContent = hasValue ? fmtNum(totals[key], 0) : '-';
      });
    }

    if(battleSimsEffectsTags){
      const tags = collectEquippedEffectTags();
      renderEquippedEffectTagsInto(battleSimsEffectsTags, tags);
      battleSimsEffectsTags.style.display = tags.length ? '' : 'none';
      if(battleSimsEffectsEmpty) battleSimsEffectsEmpty.style.display = tags.length ? 'none' : '';
    }

    // Equipment changes shift the kit's average Score, which is fed into
    // scaleEnemyStat() as gearDepth (see 16-battle-sims-enemy.js) - so
    // the Enemy Setup box's HP/ATK and its Gear Depth note need to
    // recompute right along with everything else here, not just when
    // the Depth input itself changes. Guarded because this file loads
    // on every tab, but refreshEnemyDisplay only exists on the Battle
    // Simulations tab (16-battle-sims-enemy.js).
    if(typeof refreshEnemyDisplay === 'function') refreshEnemyDisplay();
  }

  // If an equipped item is removed/edited elsewhere, keep slots in sync.
  const _origRemoveItemRow = removeItemRow;
  removeItemRow = function(id, listKey){
    _origRemoveItemRow(id, listKey);
    // Only unequip once the item is gone from every list (registry entry
    // fully removed) - losing just one of its two rows shouldn't unequip it.
    if(itemsRegistry.has(id)) return;
    equippedBySlot.forEach((itemId, slotKey) => {
      if(itemId === id){
        equippedBySlot.delete(slotKey);
        refreshSlotVisual(slotKey);
      }
    });
  };

  const _origUpdateItem = updateItem;
  updateItem = function(id, item){
    _origUpdateItem(id, item);
    equippedBySlot.forEach((itemId, slotKey) => {
      if(itemId === id){
        // Item may no longer be eligible for this slot (type/rarity changed).
        const stillEligible = getEligibleItemsForSlot(slotKey).some(e => e.id === id);
        if(!stillEligible){
          equippedBySlot.delete(slotKey);
        }
        refreshSlotVisual(slotKey);
      }
    });
  };

  // The name of the Cursed (or Capstone) item equipped outside `slotKey`,
  // when `item` is of that family too (the game allows one of each:
  // wouldExceedCursedLimit / wouldExceedCapstoneLimit), or ''.
  function cursedSlotOtherThan(item, slotKey){
    const v = item && legendaryVariantOf(item.name);
    if(!v || (v.family !== 'cursed' && v.family !== 'capstone')) return '';
    for(const [key, id] of equippedBySlot){
      if(key === slotKey) continue;
      const e = itemsRegistry.get(id);
      const other = e && e.data && legendaryVariantOf(e.data.name);
      if(other && other.family === v.family) return e.data.name;
    }
    return '';
  }

  function openEquipPicker(slotKey){
    activeEquipSlotKey = slotKey;

    const slotLabelEl = getSlotEl(slotKey)?.querySelector('.slot-label');
    const slotLabel = slotLabelEl ? slotLabelEl.textContent : slotKey;
    equipPickerTitle.textContent = `Assign Item - ${slotLabel}`;
    equipPickerHint.textContent = slotKey === 'mythic'
      ? 'Mythic items in your build'
      : `Items in your build - ${SLOT_TYPE_MAP[slotKey] || ''}`;

    const eligible = getEligibleItemsForSlot(slotKey);

    equipPickerList.innerHTML = '';

    const currentItemId = equippedBySlot.get(slotKey);

    // Details of the item currently in this slot - the same info as the
    // hover tooltip, so touch users get it with a plain tap.
    const currentEntry = currentItemId ? itemsRegistry.get(currentItemId) : null;
    if(currentEntry && currentEntry.data){
      const it = currentEntry.data;
      const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const values = getItemAffixValues(it) || [];
      const q = (it.quality || '').trim();
      const pw = getItemPowerValue(it);
      const affixRows = (it.affixes || []).map((a, i) => {
        const name = (a || '').trim();
        if(!name) return '';
        const v = ((values[i] || '') + '').trim();
        return `<span>${v ? '+' + esc(v) + ' ' : ''}${esc(name)}</span>`;
      }).join('');
      const card = document.createElement('div');
      card.className = 'equip-picker-current';
      if(it.rarityKey) card.setAttribute('data-rarity', it.rarityKey);
      card.innerHTML = `
        <p class="equip-picker-current-label">Equipped now</p>
        <p class="equip-picker-current-name">${typeof variantNameHtml === 'function' ? variantNameHtml(it.name) : esc(it.name)}</p>
        <p class="equip-picker-current-sub">${esc(it.type || '')}${typeof variantBadgeHtml === 'function' ? variantBadgeHtml(it.name) : ''}${q ? ' · Quality ' + esc(q.includes('%') ? q : q + '%') : ''}${pw !== null ? ' · Power ' + esc(pw.toLocaleString('en-US')) : ''}</p>
        <div class="equip-picker-current-affixes">${affixRows}</div>
        ${it.effectName ? `<p class="equip-picker-current-effect">${esc(it.effectName)}</p>` : ''}`;
      equipPickerList.appendChild(card);
    }

    if(!eligible.length){
      equipPickerList.appendChild(equipPickerEmpty);
      equipPickerEmpty.style.display = '';
    } else {
      eligible.forEach(({ id, item }) => {
        const row = document.createElement('div');
        row.className = 'built-item-row';
        if(item.rarityKey) row.setAttribute('data-rarity', item.rarityKey);
        if(id === currentItemId) row.style.borderColor = 'var(--name-color, var(--accent))';

        const iconSrc = ITEM_ICONS[item.type];
        row.innerHTML = `
          ${iconSrc ? `<span class="built-item-icon" style="-webkit-mask-image:url('${iconSrc}');mask-image:url('${iconSrc}');"></span>` : ''}
          <div class="built-item-info">
            <span class="built-item-name">${typeof variantNameHtml === 'function' ? variantNameHtml(item.name, itemDisplayName(item)) : escapeHtml(itemDisplayName(item))}</span>
            ${item.effectName ? `<span class="built-item-effect">${escapeHtml(item.effectName)}</span>` : ''}
            ${typeof variantTagHtml === 'function' && variantTagHtml(item.name) ? `<span class="built-item-meta">${variantTagHtml(item.name)}</span>` : ''}
          </div>
        `;
        row.style.cursor = 'pointer';
        // PvP / Dungeon lineup: a Legendary / Mythic effect another kit
        // already uses can't be equipped here (the game's rule).
        const usedBy = typeof window.__lineupEffectOwner === 'function' ? window.__lineupEffectOwner(item) : null;
        // Only one Cursed and one Capstone Legendary can be equipped.
        const cursedIn = cursedSlotOtherThan(item, slotKey);
        const fam = cursedIn && legendaryVariantOf(item.name) ? legendaryVariantOf(item.name).family : '';
        const blocked = usedBy ? `Used in ${usedBy} - one kit per Legendary / Mythic effect`
          : cursedIn ? `Only one ${fam === 'capstone' ? 'Capstone' : 'Cursed'} item can be equipped (${cursedIn})` : '';
        if(blocked){
          row.classList.add('is-lineup-blocked');
          const info = row.querySelector('.built-item-info');
          const note = document.createElement('span');
          note.className = 'built-item-lineup-note';
          note.textContent = blocked;
          info.appendChild(note);
        }
        row.addEventListener('click', () => {
          if(blocked) return;
          withStatDiff(`Equipped ${item.name}`, () => {
            equippedBySlot.set(slotKey, id);
            refreshSlotVisual(slotKey);
          });
          closeEquipPicker();
        });
        attachEquipPreview(row, slotKey, id, item.name);
        // Same item tooltip as in "Items in your build", set beside the
        // stat-change preview (or the popover) instead of at the cursor,
        // so neither covers the other.
        attachTooltipTrigger(row, {
          show: (e) => { showItemTooltip(item, e); positionPickerItemTooltip(row, e); },
          hide: hideSlotTooltip,
          position: (e) => positionPickerItemTooltip(row, e)
        });
        equipPickerList.appendChild(row);
      });
    }

    // Offer an "unequip" action if the slot currently holds an item.
    if(currentItemId){
      const clearRow = document.createElement('div');
      clearRow.className = 'built-item-row';
      clearRow.style.cursor = 'pointer';
      clearRow.innerHTML = `<div class="built-item-info"><span class="built-item-name" style="color:var(--text-dim);">Remove item from slot</span></div>`;
      clearRow.addEventListener('click', () => {
        withStatDiff('Slot cleared', () => {
          equippedBySlot.delete(slotKey);
          refreshSlotVisual(slotKey);
        });
        closeEquipPicker();
      });
      attachEquipPreview(clearRow, slotKey, null, 'Empty slot');
      equipPickerList.appendChild(clearRow);
    }

    const popover = isEquipPopoverMode();
    equipPickerOverlay.classList.toggle('equip-popover', popover);
    equipPickerList.style.maxHeight = popover ? equipPickerPopoverListCap() : '360px';

    equipPickerOverlay.classList.add('open');
    // The slot's own hover tooltip would sit right on top of the popover.
    if(popover) hideSlotTooltip();
    if(popover) positionEquipPopover();
    else clearEquipPopoverPosition();
  }

  function closeEquipPicker(){
    equipPickerOverlay.classList.remove('open');
    equipPickerOverlay.classList.remove('equip-popover');
    clearEquipPopoverPosition();
    hideEquipPreview();
    hideSlotTooltip();
    activeEquipSlotKey = null;
  }

  equipPickerClose.addEventListener('click', closeEquipPicker);
  equipPickerOverlay.addEventListener('click', (e) => {
    if(e.target === equipPickerOverlay) closeEquipPicker();
  });
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && equipPickerOverlay.classList.contains('open')) closeEquipPicker();
  });

  // Keep the popover glued to its slot while the page moves under it.
  // A plain resize can also cross the breakpoint, in which case the
  // picker drops back to the full-screen sheet.
  function syncEquipPopover(){
    if(!equipPickerOverlay.classList.contains('open')) return;
    if(!isEquipPopoverMode()){
      equipPickerOverlay.classList.remove('equip-popover');
      clearEquipPopoverPosition();
      equipPickerList.style.maxHeight = '360px';
      hideEquipPreview();
      return;
    }
    equipPickerOverlay.classList.add('equip-popover');
    equipPickerList.style.maxHeight = equipPickerPopoverListCap();
    positionEquipPopover();
    if(equipPreviewEl && equipPreviewEl.classList.contains('visible')) positionEquipPreview();
  }
  window.addEventListener('resize', syncEquipPopover);
  window.addEventListener('scroll', syncEquipPopover, true);

  // ---- HOVER PREVIEW: what this item would do to the stats ----
  // Hovering a row in the popover runs the real stat pipeline with that
  // item swapped into the slot, reads the result, then puts the build
  // back exactly as it was - so the numbers are the same ones the panel
  // would show after equipping, not an approximation. Both passes are
  // synchronous inside one event handler, so the panel never paints the
  // hypothetical state.
  let equipPreviewEl = null;
  let equipPreviewAnchor = null;

  function simulateEquipInSlot(slotKey, itemId){
    const before = captureStatSnapshot();
    const saved = new Map(equippedBySlot);
    if(itemId) equippedBySlot.set(slotKey, itemId);
    else equippedBySlot.delete(slotKey);
    computeEquippedStats();
    const after = captureStatSnapshot();
    equippedBySlot.clear();
    saved.forEach((v, k) => equippedBySlot.set(k, v));
    computeEquippedStats();
    return { before, after };
  }

  function ensureEquipPreviewEl(){
    if(equipPreviewEl) return equipPreviewEl;
    equipPreviewEl = document.createElement('div');
    equipPreviewEl.className = 'equip-preview';
    document.body.appendChild(equipPreviewEl);
    return equipPreviewEl;
  }

  // Sits beside the popover - to its right when there's room, otherwise
  // to its left - with the top lined up to the hovered row.
  function positionEquipPreview(){
    if(!equipPreviewEl || !equipPickerModal) return;
    const pad = 10;
    const popRect = equipPickerModal.getBoundingClientRect();
    const rect = equipPreviewEl.getBoundingClientRect();

    let left = popRect.right + pad;
    if(left + rect.width > window.innerWidth - pad){
      left = popRect.left - pad - rect.width;
      if(left < pad) left = Math.max(pad, window.innerWidth - rect.width - pad);
    }

    const anchorTop = equipPreviewAnchor
      ? equipPreviewAnchor.getBoundingClientRect().top
      : popRect.top;
    let top = Math.min(anchorTop - 8, popRect.bottom - rect.height);
    top = Math.max(pad, Math.min(top, window.innerHeight - rect.height - pad));

    equipPreviewEl.style.left = Math.round(left) + 'px';
    equipPreviewEl.style.top = Math.round(top) + 'px';
  }

  // Item tooltip for an "Assign Item" row: next to the stat-change
  // preview when it shows (on the side away from the popover), else next
  // to the popover, top lined up with the row. Falls back to the cursor.
  function positionPickerItemTooltip(rowEl, evt){
    if(!equipPickerModal || !isEquipPopoverMode()){ positionSlotTooltip(evt); return; }
    const pad = 10;
    const tip = slotTooltip.getBoundingClientRect();
    const pop = equipPickerModal.getBoundingClientRect();
    const prev = equipPreviewEl && equipPreviewEl.classList.contains('visible') ? equipPreviewEl.getBoundingClientRect() : null;
    const box = prev || pop;
    let left = box.left >= pop.left ? box.right + pad : box.left - pad - tip.width;
    if(left + tip.width > window.innerWidth - pad || left < pad){
      left = box.left >= pop.left ? box.left - pad - tip.width : box.right + pad;
    }
    if(left < pad || left + tip.width > window.innerWidth - pad){ positionSlotTooltip(evt); return; }
    let top = rowEl.getBoundingClientRect().top - 8;
    top = Math.max(pad, Math.min(top, window.innerHeight - tip.height - pad));
    slotTooltip.style.left = Math.round(left) + 'px';
    slotTooltip.style.top = Math.round(top) + 'px';
  }

  function showEquipPreview(slotKey, itemId, title, anchorEl){
    if(!isEquipPopoverMode() || !isHoverPointer()) return;
    const { before, after } = simulateEquipInSlot(slotKey, itemId);

    const rows = [];
    new Set([...Object.keys(before), ...Object.keys(after)]).forEach(key => {
      const from = Number(before[key]) || 0;
      const to = Number(after[key]) || 0;
      if(from === to) return;
      rows.push({ key, from, to, delta: to - from });
    });
    rows.sort((a, b) => Math.abs(b.delta / (Math.abs(b.from) || 1)) - Math.abs(a.delta / (Math.abs(a.from) || 1)));

    const el = ensureEquipPreviewEl();
    equipPreviewAnchor = anchorEl || null;
    el.innerHTML = `
      <div class="stat-diff-head">${statDiffEscape(title)}</div>
      ${rows.length
        ? rows.map(r => `
          <div class="stat-diff-row ${r.delta > 0 ? 'is-up' : 'is-down'}">
            <span class="stat-diff-name">${statDiffEscape(statDiffLabel(r.key))}</span>
            <span class="stat-diff-values">${fmtNum(r.from)} <span class="stat-diff-arrow">-&gt;</span> ${fmtNum(r.to)}</span>
            <span class="stat-diff-delta">${r.delta > 0 ? '+' : ''}${fmtNum(r.delta)}</span>
          </div>`).join('')
        : '<div class="stat-diff-empty">No stat would change.</div>'}`;
    el.classList.add('visible');
    positionEquipPreview();
  }

  function hideEquipPreview(){
    equipPreviewAnchor = null;
    if(equipPreviewEl) equipPreviewEl.classList.remove('visible');
  }

  function attachEquipPreview(rowEl, slotKey, itemId, title){
    rowEl.addEventListener('mouseenter', () => showEquipPreview(slotKey, itemId, title, rowEl));
    rowEl.addEventListener('mouseleave', hideEquipPreview);
  }

  // ---- SLOT TOOLTIP: shows equipped item details on hover ----
  const slotTooltip = document.createElement('div');
  slotTooltip.className = 'slot-tooltip';
  slotTooltip.innerHTML = `
    <div class="slot-tooltip-name"></div>
    <div class="slot-tooltip-type"></div>
    <div class="slot-tooltip-quality-score"></div>
    <div class="slot-tooltip-affixes"></div>
    <div class="slot-tooltip-effect"></div>
    <div class="catalog-preview-summary-label">Summary</div>
    <div class="catalog-preview-summary"></div>
  `;
  slotTooltip.classList.add('catalog-preview-tooltip');
  document.body.appendChild(slotTooltip);
  const slotTooltipName = slotTooltip.querySelector('.slot-tooltip-name');
  const slotTooltipType = slotTooltip.querySelector('.slot-tooltip-type');
  const slotTooltipQS = slotTooltip.querySelector('.slot-tooltip-quality-score');
  const slotTooltipAffixes = slotTooltip.querySelector('.slot-tooltip-affixes');
  const slotTooltipEffect = slotTooltip.querySelector('.slot-tooltip-effect');
  const slotTooltipSummaryLabel = slotTooltip.querySelector('.catalog-preview-summary-label');
  const slotTooltipSummary = slotTooltip.querySelector('.catalog-preview-summary');

  // The effect's glossary Summary, as on the catalog tooltip: looked up by
  // the item's name (catalog items), else by its effect name (a crafted
  // or renamed Legendary / Mythic carrying a catalog effect).
  function itemEffectSummary(item){
    let desc = getEffectDescription(item.name);
    if(!desc && item.effectName){
      const want = item.effectName.trim().toLowerCase();
      const cat = LEGEND_MYTHIC_CATALOG.find(c => formatEffectName(c.effect).toLowerCase() === want);
      if(cat) desc = getEffectDescription(cat.name);
    }
    return ((desc && desc.summary) || '').trim();
  }

  function positionSlotTooltip(evt){
    const pad = 16;
    const rect = slotTooltip.getBoundingClientRect();
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    if(x + rect.width > window.innerWidth - 8) x = evt.clientX - rect.width - pad;
    if(y + rect.height > window.innerHeight - 8) y = evt.clientY - rect.height - pad;
    slotTooltip.style.left = Math.max(8, x) + 'px';
    slotTooltip.style.top = Math.max(8, y) + 'px';
  }

  function showItemTooltip(item, evt){
    if(!item) return;

    const rarityKey = (item.rarityKey || '').toLowerCase();
    const color = RARITY_SLOT_COLORS[rarityKey] || '';
    if(color) slotTooltip.style.setProperty('--tooltip-color', color);
    else slotTooltip.style.removeProperty('--tooltip-color');

    if(typeof variantNameHtml === 'function') slotTooltipName.innerHTML = variantNameHtml(item.name, itemDisplayName(item));
    else slotTooltipName.textContent = itemDisplayName(item);
    if((item.reforged || (typeof item.reforgedAffixIndex === 'number' && item.reforgedAffixIndex >= 0))){
      const a = document.createElement('i');
      a.className = 'reforge-anvil';
      a.title = 'Reforged';
      slotTooltipName.appendChild(a);
    }
    slotTooltipType.innerHTML = escapeHtml(item.type || '') + variantBadgeHtml(item.name);

    const qualityRaw = (item.quality || '').trim();
    const qsParts = [];
    if(qualityRaw) qsParts.push(`Quality ${qualityRaw.includes('%') ? qualityRaw : qualityRaw + '%'}`);
    const powerVal = getItemPowerValue(item);
    if(powerVal !== null) qsParts.push(`Power ${powerVal.toLocaleString('en-US')}`);
    slotTooltipQS.textContent = qsParts.join(' · ');
    slotTooltipQS.style.display = qsParts.length ? '' : 'none';

    slotTooltipAffixes.innerHTML = '';
    const tooltipAffixValues = getItemAffixValues(item);
    (item.affixes || []).forEach((val, i) => {
      const v = (val || '').trim();
      if(!v) return;
      const amount = ((tooltipAffixValues && tooltipAffixValues[i]) || '').toString().trim();
      const row = document.createElement('div');
      row.className = 'slot-tooltip-affix';
      row.textContent = amount ? `+${amount} ${v}` : v;
      // The reforged line: lit, with the anvil.
      if(typeof item.reforgedAffixIndex === 'number' && item.reforgedAffixIndex === i){
        row.classList.add('is-reforged');
        row.title = 'Reforged line';
        const a = document.createElement('i');
        a.className = 'reforge-anvil';
        row.insertBefore(a, row.firstChild);
      }
      slotTooltipAffixes.appendChild(row);
    });
    slotTooltipAffixes.style.display = slotTooltipAffixes.children.length ? '' : 'none';

    const isLegendaryOrMythic = rarityKey === 'legendary' || rarityKey === 'mythic';
    const effectName = (item.effectName || '').trim();
    if(isLegendaryOrMythic && effectName){
      slotTooltipEffect.textContent = effectName;
      slotTooltipEffect.style.display = '';
    } else {
      slotTooltipEffect.style.display = 'none';
    }
    const summary = isLegendaryOrMythic ? itemEffectSummary(item) : '';
    slotTooltipSummary.textContent = summary;
    slotTooltipSummary.style.display = summary ? '' : 'none';
    slotTooltipSummaryLabel.style.display = summary ? '' : 'none';

    // Same twinkling sparkle effect as equipped Legendary/Mythic slots and
    // build-list cards - card-sized variant since the tooltip is roughly
    // that scale. Clears itself for non-Legendary/Mythic items.
    applySlotSparkles(slotTooltip, rarityKey, true, TOOLTIP_SPARKLE_COUNTS);

    positionSlotTooltip(evt);
    slotTooltip.classList.add('visible');
  }

  function showSlotTooltip(slotEl, evt){
    const slotKey = slotEl.dataset.slot;
    const itemId = slotKey ? equippedBySlot.get(slotKey) : null;
    const entry = itemId ? itemsRegistry.get(itemId) : null;
    showItemTooltip(entry ? entry.data : null, evt);
  }

  function showRowTooltip(rowEl, evt){
    const itemId = rowEl.dataset.itemId;
    // Row ids come from either registry - "Other" ids are prefixed
    // ("other-N") but we just check both maps to be safe either way.
    const entry = itemId ? (itemsRegistry.get(itemId) || otherItemsRegistry.get(itemId)) : null;
    showItemTooltip(entry ? entry.data : null, evt);
  }

  function hideSlotTooltip(){
    slotTooltip.classList.remove('visible');
    clearSlotSparkles(slotTooltip);
  }

  document.querySelectorAll('.slot').forEach(slot => {
    slot.addEventListener('click', () => {
      const slotKey = slot.dataset.slot;
      if(!slotKey) return;
      openEquipPicker(slotKey);
    });
    attachTooltipTrigger(slot, {
      show: (e) => showSlotTooltip(slot, e),
      hide: hideSlotTooltip,
      position: (e) => positionSlotTooltip(e)
    });
  });

  // ---- STAT TOOLTIP: shows contributing items + the formula used, on
  // hover over any computed stat in the Main Stats / Secondary Stats /
  // Build Masteries panel ----
  const statTooltip = document.createElement('div');
  statTooltip.className = 'slot-tooltip stat-formula-tooltip';
  statTooltip.innerHTML = `
    <div class="slot-tooltip-name stat-tooltip-name"></div>
    <div class="stat-tooltip-formula"></div>
    <div class="stat-tooltip-sources-label">Sources</div>
    <div class="stat-tooltip-sources"></div>
  `;
  document.body.appendChild(statTooltip);
  const statTooltipName = statTooltip.querySelector('.stat-tooltip-name');
  const statTooltipFormula = statTooltip.querySelector('.stat-tooltip-formula');
  const statTooltipSourcesLabel = statTooltip.querySelector('.stat-tooltip-sources-label');
  const statTooltipSources = statTooltip.querySelector('.stat-tooltip-sources');

  function positionStatTooltip(evt){
    const pad = 16;
    const rect = statTooltip.getBoundingClientRect();
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    if(x + rect.width > window.innerWidth - 8) x = evt.clientX - rect.width - pad;
    if(y + rect.height > window.innerHeight - 8) y = evt.clientY - rect.height - pad;
    // Never past the bottom edge (a tall tooltip on a short landscape
    // screen is capped to the viewport and scrolls, see redesign.css).
    y = Math.min(y, window.innerHeight - Math.min(rect.height, window.innerHeight - 16) - 8);
    statTooltip.style.left = Math.max(8, x) + 'px';
    statTooltip.style.top = Math.max(8, y) + 'px';
  }

  function showStatTooltip(statEl, evt){
    const key = statEl.dataset.stat;
    const meta = key ? STAT_FORMULA_META[key] : null;
    if(!meta) return;

    const nameEl = statEl.closest('.stat-line, .effective-defense-row')?.querySelector('.stat-name');
    statTooltipName.textContent = nameEl ? nameEl.textContent : meta.name;

    const ctx = lastStatTooltipData || { totals: {}, contributions: {}, depthMult: 1, score: undefined };
    const lines = describeStatFormula(key, ctx);
    statTooltipFormula.innerHTML = '';
    // Lines after a "— Damage … —" header are the Mastery damage notes
    // (masteryDamageLines): a header of their own, the Result line stays
    // the highlighted one.
    let inSection = false;
    lines.forEach(line => {
      const p = document.createElement('div');
      p.className = 'stat-tooltip-formula-line';
      if(/^— .* —$/.test(line)){ inSection = true; p.classList.add('is-section'); }
      else if(inSection) p.classList.add('is-detail');
      if(/^Result:/.test(line)) p.classList.add('is-result');
      p.textContent = line;
      statTooltipFormula.appendChild(p);
    });

    // Effective Defense has no affix of its own: it is built from the
    // Defense and Armor lines, so those are what the Sources list shows.
    const contributions = ctx.contributions || {};
    const items = key === 'effective-defense'
      ? [].concat(contributions['defense'] || [], contributions['armor'] || [])
      : (contributions[key] || []);
    statTooltipSources.innerHTML = '';
    if(items.length){
      statTooltipSourcesLabel.style.display = '';
      items.forEach(({ name, rarityKey, amount }) => {
        const row = document.createElement('div');
        row.className = 'stat-tooltip-source-row';
        const color = RARITY_SLOT_COLORS[rarityKey];
        if(color) row.style.color = color;
        row.textContent = `${name} - ${fmtNum(amount)}`;
        statTooltipSources.appendChild(row);
      });
    } else {
      statTooltipSourcesLabel.style.display = '';
      const row = document.createElement('div');
      row.className = 'stat-tooltip-source-row stat-tooltip-source-empty';
      row.textContent = 'No equipped items provide this stat.';
      statTooltipSources.appendChild(row);
    }

    statTooltip.classList.remove('is-archetype');
    positionStatTooltip(evt);
    statTooltip.classList.add('visible');
  }

  function hideStatTooltip(){
    statTooltip.classList.remove('visible');
  }

  document.querySelectorAll('.center-panel .stat-line').forEach(lineEl => {
    const statEl = lineEl.querySelector('.stat-value[data-stat]');
    if(!statEl || !STAT_FORMULA_META[statEl.dataset.stat]) return;
    attachTooltipTrigger(lineEl, {
      show: (e) => showStatTooltip(statEl, e),
      hide: hideStatTooltip,
      position: (e) => {
        if(statTooltip.classList.contains('visible')) positionStatTooltip(e);
      }
    });
  });

  // The Effective Defense row lives outside the .stat-columns grid, so it
  // is wired to the same hover tooltip separately.
  document.querySelectorAll('.effective-defense-row').forEach(rowEl => {
    const statEl = rowEl.querySelector('.stat-value[data-stat]');
    if(!statEl || !STAT_FORMULA_META[statEl.dataset.stat]) return;
    attachTooltipTrigger(rowEl, {
      show: (e) => showStatTooltip(statEl, e),
      hide: hideStatTooltip,
      position: (e) => {
        if(statTooltip.classList.contains('visible')) positionStatTooltip(e);
      }
    });
  });

  // ---- ARCHETYPE HEADING TOOLTIP ----
  // Hovering the build's name ("DUNGEON DELVER", "FROST LIGHTNING")
  // explains where it comes from, in the stat tooltip's box.
  function showArchetypeTooltip(evt){
    const ctx = lastStatTooltipData || { totals: {} };
    const { label, lines } = describeBuildArchetype(ctx.totals || {});
    statTooltipName.textContent = 'Build archetype: ' + label;
    statTooltipFormula.innerHTML = '';
    lines.forEach(line => {
      const p = document.createElement('div');
      p.className = 'stat-tooltip-formula-line' + (line.startsWith('✓') ? ' is-archetype-hit' : '');
      p.textContent = line;
      statTooltipFormula.appendChild(p);
    });
    statTooltipSourcesLabel.style.display = 'none';
    statTooltipSources.innerHTML = '';
    statTooltip.classList.add('is-archetype');
    positionStatTooltip(evt);
    statTooltip.classList.add('visible');
  }
  [buildArchetypeHeadingEl, battleSimsHeadingEl].forEach(el => {
    if(!el) return;
    el.classList.add('has-archetype-tooltip');
    attachTooltipTrigger(el, {
      show: showArchetypeTooltip,
      hide: hideStatTooltip,
      position: (e) => {
        if(statTooltip.classList.contains('visible')) positionStatTooltip(e);
      }
    });
  });

  // ---- STAT CHANGE OVERLAY ----
  // Swapping gear moves a dozen numbers at once and the panel just
  // redraws, so the difference is easy to miss. Equipping or removing an
  // item from the picker snapshots the stats before and after and shows
  // what actually moved.
  const STAT_DIFF_KEYS = [
    'health', 'attack', 'defense', 'armor', 'effective-defense', 'resist',
    'crit-chance', 'crit-damage', 'attack-speed', 'life-steal', 'barrier',
    'dodge-chance', 'block-chance', 'elemental-resist', 'score'
  ];
  let statDiffEl = null;
  let statDiffTimer = null;

  function statDiffEscape(v){
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function captureStatSnapshot(){
    const totals = (lastStatTooltipData && lastStatTooltipData.displayTotals) || {};
    const snap = {};
    STAT_DIFF_KEYS.forEach(key => {
      if(totals[key] !== undefined) snap[key] = Number(totals[key]) || 0;
    });
    return snap;
  }

  function statDiffLabel(key){
    const meta = STAT_FORMULA_META[key];
    if(meta && meta.name) return meta.name;
    return key.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  function showStatDiffOverlay(before, after, title){
    const rows = [];
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    keys.forEach(key => {
      const from = Number(before[key]) || 0;
      const to = Number(after[key]) || 0;
      if(from === to) return;
      rows.push({ key, from, to, delta: to - from });
    });

    if(statDiffTimer) clearTimeout(statDiffTimer);
    if(!statDiffEl){
      statDiffEl = document.createElement('div');
      statDiffEl.className = 'stat-diff-overlay';
      statDiffEl.addEventListener('click', hideStatDiffOverlay);
      document.body.appendChild(statDiffEl);
    }

    if(!rows.length){
      statDiffEl.innerHTML = `
        <div class="stat-diff-head">${statDiffEscape(title)}</div>
        <div class="stat-diff-empty">No stat changed.</div>`;
    } else {
      // Biggest movers first: with fifteen stats in play the interesting
      // ones should not be buried under rounding noise.
      rows.sort((a, b) => Math.abs(b.delta / (Math.abs(b.from) || 1)) - Math.abs(a.delta / (Math.abs(a.from) || 1)));
      statDiffEl.innerHTML = `
        <div class="stat-diff-head">${statDiffEscape(title)}</div>
        ${rows.map(r => `
          <div class="stat-diff-row ${r.delta > 0 ? 'is-up' : 'is-down'}">
            <span class="stat-diff-name">${statDiffEscape(statDiffLabel(r.key))}</span>
            <span class="stat-diff-values">${fmtNum(r.from)} <span class="stat-diff-arrow">-&gt;</span> ${fmtNum(r.to)}</span>
            <span class="stat-diff-delta">${r.delta > 0 ? '+' : ''}${fmtNum(r.delta)}</span>
          </div>`).join('')}`;
    }
    statDiffEl.classList.add('visible');
    statDiffTimer = setTimeout(hideStatDiffOverlay, 7000);
  }

  function hideStatDiffOverlay(){
    if(statDiffTimer) clearTimeout(statDiffTimer);
    if(statDiffEl) statDiffEl.classList.remove('visible');
  }

  // Runs `change`, then reports what it did to the stats - except where
  // the picker popover's hover preview already showed exactly the same
  // numbers before the click, which made the corner overlay a second
  // copy of information the user had just read. On phones (no hover,
  // full-screen sheet) it is still the only report, so it stays.
  function withStatDiff(title, change){
    if(isEquipPopoverMode() && isHoverPointer()){
      change();
      return;
    }
    const before = captureStatSnapshot();
    change();
    showStatDiffOverlay(before, captureStatSnapshot(), title);
  }

  // ---- COLLAPSIBLE STATS SECTIONS (mobile only) ----
  // Main Stats / Secondary Stats / Build Masteries can be collapsed to
  // save vertical space once the layout has stacked into a single mobile
  // column. The actual collapse/expand visuals live entirely in CSS
  // (see the `max-width: 820px` block in style.css) - this only toggles
  // the `.collapsed` class, and only responds to a tap on the heading
  // when that breakpoint is actually active, so a desktop click (were
  // one to somehow land here) can't do anything the CSS wouldn't show
  // anyway. Sections start expanded; state isn't persisted across visits.
  const MOBILE_STATS_BREAKPOINT = window.PHONE_LAYOUT_MQ || '(max-width: 820px)';
  const MOBILE_STATS_MQ = window.matchMedia(MOBILE_STATS_BREAKPOINT);
  const collapsibleStatsSections = Array.from(document.querySelectorAll('.stats-section[data-collapsible="true"]'));

  // Everything in the section except its heading - Main Stats has an
  // Effective Defense row next to its stat grid, and both have to go.
  function statsSectionBodies(section){
    return Array.from(section.children).filter(el => !el.classList.contains('section-heading'));
  }

  // Animates on a real pixel height (read per element, per toggle)
  // rather than a CSS-only trick, so a stat grid of any number of rows
  // collapses all the way to nothing and back to its natural height.
  function setStatsSectionCollapsed(section, collapsed){
    section.classList.toggle('collapsed', collapsed);
    statsSectionBodies(section).forEach(el => {
      el.style.maxHeight = el.scrollHeight + 'px';
      if(collapsed){
        // Read back the height we just set, so the browser has a start
        // value to animate from instead of collapsing in one frame.
        void el.offsetHeight;
        el.style.maxHeight = '0px';
      } else {
        const clear = () => {
          el.style.maxHeight = '';
          el.removeEventListener('transitionend', done);
        };
        const done = (e) => {
          if(e.target !== el || e.propertyName !== 'max-height') return;
          clear();
        };
        el.addEventListener('transitionend', done);
        // Reduced-motion settings switch the transition off entirely, so
        // transitionend may never arrive; without this the pinned height
        // would clip the section as its numbers grow.
        setTimeout(clear, 400);
      }
    });
  }

  collapsibleStatsSections.forEach(section => {
    const heading = section.querySelector(':scope > .section-heading');
    if(!heading) return;
    heading.addEventListener('click', () => {
      if(!MOBILE_STATS_MQ.matches) return;
      setStatsSectionCollapsed(section, !section.classList.contains('collapsed'));
    });
  });

  // The inline max-height is a phone-only device; above the breakpoint
  // (or after rotating into the desktop layout) it would keep a section
  // shut with no heading arrow to reopen it, so it's cleared there.
  function syncCollapsibleStatsForWidth(){
    if(MOBILE_STATS_MQ.matches) return;
    collapsibleStatsSections.forEach(section => {
      section.classList.remove('collapsed');
      statsSectionBodies(section).forEach(el => { el.style.maxHeight = ''; });
    });
  }
  syncCollapsibleStatsForWidth();
  if(MOBILE_STATS_MQ.addEventListener) MOBILE_STATS_MQ.addEventListener('change', syncCollapsibleStatsForWidth);
  else if(MOBILE_STATS_MQ.addListener) MOBILE_STATS_MQ.addListener(syncCollapsibleStatsForWidth);

  // ---- COLLAPSE THE WHOLE STATS PANEL (mobile only) ----
  // Tapping the archetype heading (e.g. "DUNGEON DELVER", "FROST
  // EXECUTE") collapses everything below it - mastery tags, Main/
  // Secondary/Build Masteries, Active Effects, disclaimer - down to
  // just the heading itself. Toggles `.stats-panel-collapsed` on
  // .center-panel; the CSS in the same `max-width: 820px` block as the
  // per-section collapse above does the actual show/hide. Separate
  // class from the per-section `.collapsed` above, so this doesn't
  // affect (and isn't affected by) which individual sections are open.
  const statsPanelCenterEl = document.querySelector('.center-panel');
  if(buildArchetypeHeadingEl && statsPanelCenterEl){
    buildArchetypeHeadingEl.addEventListener('click', () => {
      if(!window.matchMedia(MOBILE_STATS_BREAKPOINT).matches) return;
      statsPanelCenterEl.classList.toggle('stats-panel-collapsed');
    });
  }

