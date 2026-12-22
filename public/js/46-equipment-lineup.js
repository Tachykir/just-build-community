// ---- EQUIPMENT: PvP / DUNGEON LINEUP (3 kits) ----
//
// While the Equipment switch is on PvP or Dungeon, a row of three kit
// tabs sits above the gear: each kit is its own build (gear, pet, rune)
// drawn from the same "Items in your build" pool, and the tab is named
// after that kit's archetype. One lineup, shared by both modes (the
// mode only changes how the gear is normalized).
//
// The game's lock-in rules are checked live (findArenaV2DuplicateUniques
// / getArenaV2LoadoutIdentitySchools in the client):
//   - Arena only: a Legendary / Mythic effect may be in only one kit (an
//     item the pet carries counts too) - the Assign Item list blocks it.
//     Dungeon kits may share them (the Dungeons lock-in checks schools
//     only, runDungeonsEncounterSim, OTA 1.0.10.35);
//   - no two kits may share an identity school (the two highest
//     Masteries with 12+ points) - shown as a warning.
//
// The kit on screen IS the live workspace (equippedBySlot, pet, rune):
// switching tabs stores it and loads the other one. Turning the switch
// back to Off keeps the active kit as the workspace.
// Saved with a build as build.lineup (11-local-builds.js).
//
// Raid Wars (Season 2, OTA 1.0.10.79): the "Raid Wars · 5 kits" button
// opens a second lineup of 5 kits in the game's slot order (RAID_WAR_TUNING
// slots: Tank, Healer, Damage ×3). Raid Wars fight with the gear as it is
// (no normalization: the switch goes to Off) and the 5 builds come from 5
// raid members, so no lock-in rule applies. Kept apart from the PvP /
// Dungeon lineup (its own storage); build.lineup.mode is 'raid'.
// Map (World Map bosses): the "Map · 3 kits" button, the same way - 3
// kits, the gear as it is, its own storage; build.lineup.mode is 'map'.
(function(){
  'use strict';
  const STORE_KEY = 'jb.lineup.v1';
  const LINEUP_MODES = ['pvp', 'dungeon'];
  const RAID_ROLES = ['tank', 'heal', 'dps', 'dps', 'dps'];
  // The lineups beside the PvP / Dungeon one (gear as it is, switch Off).
  const SPECIAL = {
    raid: { key: 'jb.lineup.raid.v1', n: RAID_ROLES.length, roles: RAID_ROLES, label: 'Raid Wars',
      text: 'Raid Wars: 5 builds in slot order - Tank, Healer, Damage ×3. Gear counts as it is (no normalization).' },
    map: { key: 'jb.lineup.map.v1', n: 3, roles: null, label: 'Map',
      text: 'Map: up to 3 builds against a World Map boss (1 below boss level 10, 2 from 10, 3 from 21). Gear counts as it is (no normalization).' },
  };
  const SPECIAL_ON_KEY = 'jb.lineup.special';
  const ROLE_LABEL = { tank: 'Tank', heal: 'Healer', dps: 'Damage' };
  const tabsEl = document.getElementById('lineup-tabs');
  if(!tabsEl || typeof equippedBySlot === 'undefined') return;

  const blankKit = () => ({ slots: {}, pet: null, rune: null, label: '', color: '', schools: [] });
  function cleanKit(k){
    const out = blankKit();
    if(!k || typeof k !== 'object') return out;
    if(k.slots && typeof k.slots === 'object') Object.keys(k.slots).forEach(s => { if(k.slots[s] != null) out.slots[s] = String(k.slots[s]); });
    out.pet = k.pet || null;
    out.rune = k.rune || null;
    out.label = typeof k.label === 'string' ? k.label.slice(0, 60) : '';
    out.color = typeof k.color === 'string' ? k.color.slice(0, 30) : '';
    out.schools = Array.isArray(k.schools) ? k.schools.filter(x => typeof x === 'string').slice(0, 2) : [];
    return out;
  }
  const blankState = (n) => ({ active: 0, kits: Array.from({ length: n }, blankKit) });
  function loadState(key, n){
    try{
      const raw = JSON.parse(localStorage.getItem(key) || 'null');
      if(raw && Array.isArray(raw.kits)){
        return { active: Math.max(0, Math.min(n - 1, raw.active | 0)), kits: Array.from({ length: n }, (_, i) => cleanKit(raw.kits[i])) };
      }
    } catch(e){ /* fresh */ }
    return blankState(n);
  }
  let trio = loadState(STORE_KEY, 3);
  const sp = Object.fromEntries(Object.entries(SPECIAL).map(([k, x]) => [k, loadState(x.key, x.n)]));
  // (a page load starts with it closed, like the PvP / Dungeon switch: it
  // comes back with "restore your unsaved build" - 09-app-init.js)
  let special = null; // 'raid' | 'map' | null
  let specialWas = null;
  try{
    specialWas = localStorage.getItem(SPECIAL_ON_KEY);
    if(!specialWas && localStorage.getItem('jb.lineup.raidOn') === '1') specialWas = 'raid';
    if(!SPECIAL[specialWas]) specialWas = null;
  } catch(e){ /* off */ }
  let state = trio;
  const KITS_OF = () => state.kits.length;
  const indices = () => state.kits.map((_, i) => i);
  function save(){
    try{
      if(special) sp[special] = state; else trio = state;
      localStorage.setItem(STORE_KEY, JSON.stringify(trio));
      Object.keys(SPECIAL).forEach(k => localStorage.setItem(SPECIAL[k].key, JSON.stringify(sp[k])));
      localStorage.setItem(SPECIAL_ON_KEY, special || '');
    } catch(e){ /* per device */ }
  }

  const normMode = () => (typeof window.__getNormMode === 'function' ? window.__getNormMode() : 'off');
  const mode = () => (special || normMode());
  const inLineup = () => !!special || LINEUP_MODES.includes(normMode());
  const roleOf = (i) => (special && SPECIAL[special].roles ? SPECIAL[special].roles[i] || 'dps' : null);
  const kitName = (i) => (roleOf(i) ? `${ROLE_LABEL[roleOf(i)]}${roleOf(i) === 'dps' ? ' ' + (i - 1) : ''}` : special === 'map' ? `Build ${i + 1}` : `Kit ${i + 1}`);
  const lineupLabel = () => (special ? `${SPECIAL[special].label} lineup` : (mode() === 'pvp' ? 'Arena lineup' : 'Dungeon party'));
  // (Arena 3v3 and Dungeon lanes: the kit's place in the fight)
  const arenaPos = (i) => (!special && (mode() === 'pvp' || mode() === 'dungeon') ? ['FRONT', 'MID', 'BACK'][i] || '' : '');
  const kitTitle = (i) => state.kits[i].label ? `${kitName(i)} · ${state.kits[i].label}` : kitName(i);

  // The live workspace into the active kit.
  let lastArchetype = null;
  function captureLive(){
    // (never while a kit or a lineup is being put into the workspace: the
    // workspace is then not the active kit yet - other tabs ask for the
    // kits as soon as the mode changes, and that capture wrote the build's
    // top-level gear over kit 1 of a lineup being loaded)
    if(applying) return;
    const k = state.kits[state.active];
    k.slots = {};
    equippedBySlot.forEach((id, slot) => { k.slots[slot] = String(id); });
    k.pet = typeof window.__getBattlePetSnapshot === 'function' ? window.__getBattlePetSnapshot() : null;
    k.rune = typeof window.__getDungeonRune === 'function' ? window.__getDungeonRune() : null;
    if(lastArchetype){
      k.label = Object.keys(k.slots).length ? lastArchetype.label : '';
      k.color = lastArchetype.color;
      k.schools = Object.keys(k.slots).length ? lastArchetype.schools : [];
    }
  }

  // Loads kit i into the workspace.
  let applying = false;
  function applyKit(i){
    const k = state.kits[i];
    applying = true;
    try{
      document.querySelectorAll('.slot[data-slot]').forEach(el => { if(typeof clearSlotVisual === 'function') clearSlotVisual(el); });
      equippedBySlot.clear();
      Object.keys(k.slots).forEach(slot => { if(itemsRegistry.has(k.slots[slot])) equippedBySlot.set(slot, k.slots[slot]); });
      if(typeof window.__setBattlePet === 'function') window.__setBattlePet(k.pet || null);
      if(typeof window.__setDungeonRune === 'function') window.__setDungeonRune(k.rune || { rune: null, level: 1 });
      refreshAllEquippedSlots();
      saveEquippedToStorage();
    } finally { applying = false; }
  }

  // Moves the active kit one place (dir -1 / +1): the order is the fight's
  // - Arena FRONT / MID / BACK, Dungeon lanes, Raid Wars' Tank / Healer
  // slots, the Map's first build taking the hits. The workspace stays the
  // same kit, only its place changes.
  function moveKit(dir){
    const from = state.active, to = from + dir;
    if(to < 0 || to >= KITS_OF()) return;
    captureLive();
    const t = state.kits[from]; state.kits[from] = state.kits[to]; state.kits[to] = t;
    state.active = to;
    save();
    render();
  }

  function switchKit(i){
    if(i === state.active || i < 0 || i >= KITS_OF()) return;
    captureLive();
    state.active = i;
    applyKit(i);
    captureLive();
    save();
    render();
  }

  // ---- rule checks ----
  const effectKey = (item) => {
    if(!item) return '';
    const r = (item.rarityKey || item.rarity || '').toString().toLowerCase();
    if(r !== 'legendary' && r !== 'mythic' && !item.effectName) return '';
    return (item.effectName || '').trim().toUpperCase();
  };
  // Effects a kit uses: its Legendary / Mythic gear plus the pet's carried item.
  function kitEffects(i){
    const out = new Map(); // EFFECT -> display name
    const k = state.kits[i];
    const ids = i === state.active ? Array.from(equippedBySlot.values()) : Object.values(k.slots);
    ids.forEach(id => {
      const e = itemsRegistry.get(String(id));
      const key = e ? effectKey(e.data) : '';
      if(key) out.set(key, e.data.effectName.trim());
    });
    const pet = i === state.active && typeof window.__getBattlePetSnapshot === 'function' ? window.__getBattlePetSnapshot() : k.pet;
    const carry = pet && pet.carryItem && pet.carryItem.effectName ? pet.carryItem.effectName.trim() : '';
    if(carry) out.set(carry.toUpperCase(), carry);
    return out;
  }
  // (Arena only - see the top of this file)
  const uniqueRule = () => mode() === 'pvp';
  function checks(){
    const effects = uniqueRule() ? indices().map(kitEffects) : [];
    const dupes = [];
    const seen = new Map();
    effects.forEach((m, i) => m.forEach((name, key) => {
      if(!seen.has(key)) seen.set(key, { name, kits: [] });
      seen.get(key).kits.push(i);
    }));
    seen.forEach(v => { if(v.kits.length > 1) dupes.push(v); });
    const schools = [];
    // (Raid Wars / Map: no shared-school rule)
    if(!special) for(let a = 0; a < KITS_OF(); a++) for(let b = a + 1; b < KITS_OF(); b++){
      const shared = (state.kits[a].schools || []).filter(s => (state.kits[b].schools || []).includes(s));
      if(shared.length) schools.push({ kits: [a, b], shared });
    }
    return { dupes, schools };
  }
  // For the Assign Item list (04-equipment-slots.js): which other kit
  // already uses this item's effect, or null.
  window.__lineupEffectOwner = function(item){
    if(!inLineup() || !uniqueRule()) return null;
    const key = effectKey(item);
    if(!key) return null;
    for(let i = 0; i < KITS_OF(); i++){
      if(i === state.active) continue;
      if(kitEffects(i).has(key)) return kitTitle(i);
    }
    return null;
  };

  // ---- UI ----
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function render(){
    tabsEl.hidden = !inLineup();
    Object.keys(specialBtns).forEach(k => { if(specialBtns[k]) specialBtns[k].setAttribute('aria-pressed', special === k ? 'true' : 'false'); });
    // Other tabs (Battle Simulations' "Your kit" row) follow the lineup.
    document.dispatchEvent(new CustomEvent('jb:lineup-change'));
    if(tabsEl.hidden) return;
    const c = checks();
    const bad = new Set();
    c.dupes.forEach(d => d.kits.forEach(i => bad.add(i)));
    c.schools.forEach(s => s.kits.forEach(i => bad.add(i)));
    const tabs = indices().map(i => {
      const k = state.kits[i];
      const empty = i === state.active ? equippedBySlot.size === 0 : !Object.keys(k.slots).length;
      const label = empty ? 'Empty' : (k.label || '…');
      const role = roleOf(i) ? `<span class="lineup-tab-role">${esc(kitName(i))}</span>` : arenaPos(i) ? `<span class="lineup-tab-role">${arenaPos(i)}</span>` : '';
      return `<button type="button" class="lineup-tab${i === state.active ? ' is-active' : ''}${bad.has(i) ? ' is-bad' : ''}${empty ? ' is-empty' : ''}" data-kit="${i}" role="tab" aria-selected="${i === state.active}" style="${k.color && !empty ? `--kit-color:${esc(k.color)}` : ''}">
        <span class="lineup-tab-num">${i + 1}</span>${role}<span class="lineup-tab-name">${esc(label)}</span>${bad.has(i) ? '<span class="lineup-tab-warn" aria-label="Rule broken">!</span>' : ''}</button>`;
    }).join('');
    const notes = [];
    c.dupes.forEach(d => notes.push(`<b>${esc(d.name)}</b> is in ${d.kits.map(kitName).join(' and ')} - each Legendary / Mythic effect may be in only one kit (pet-carried items count).`));
    c.schools.forEach(s => notes.push(`${s.kits.map(kitName).join(' and ')} share the ${s.shared.map(title).join(' / ')} school - no two kits may share an identity school.`));
    const okText = special
      ? SPECIAL[special].text
      : (uniqueRule() ? '✓ Lock-in rules met: no shared Legendary / Mythic, no shared school.' : '✓ Lock-in rules met: no shared school (Dungeon kits may share Legendaries / Mythics).');
    tabsEl.innerHTML = `
      <div class="lineup-tab-row" role="tablist" aria-label="${esc(lineupLabel())}">
        <span class="lineup-label">${esc(lineupLabel())}</span>${tabs}
        <span class="lineup-move" title="Move the open kit - the order is the fight's${special === 'raid' ? ' (Tank, Healer, Damage)' : special === 'map' ? ' (the first build takes the hits)' : ' (FRONT, MID, BACK)'}">
          <button type="button" class="lineup-move-btn" data-move="-1" aria-label="Move the open kit left"${state.active === 0 ? ' disabled' : ''}>◀</button><button type="button" class="lineup-move-btn" data-move="1" aria-label="Move the open kit right"${state.active === KITS_OF() - 1 ? ' disabled' : ''}>▶</button>
        </span>
      </div>
      <p class="lineup-check ${notes.length ? 'is-bad' : 'is-ok'}">${notes.length ? notes.map(n => '⚠ ' + n).join('<br>') : okText}</p>`;
    tabsEl.querySelectorAll('.lineup-tab').forEach(b => b.addEventListener('click', () => switchKit(Number(b.dataset.kit))));
    tabsEl.querySelectorAll('.lineup-move-btn').forEach(b => b.addEventListener('click', () => moveKit(Number(b.dataset.move))));
  }

  document.addEventListener('jb:archetype', (e) => {
    lastArchetype = e.detail || null;
    if(applying || !inLineup()) return;
    captureLive();
    save();
    render();
  });
  document.addEventListener('jb:pet-change', () => {
    if(applying || !inLineup()) return;
    captureLive(); save(); render();
  });
  document.addEventListener('jb:norm-mode', (e) => {
    const m = e.detail && e.detail.mode;
    // PvP / Dungeon picked while the Raid Wars / Map lineup is open: it
    // closes (kept as it is) and the PvP / Dungeon lineup takes the workspace.
    if(special && m !== 'off' && !applying){ leaveSpecial(true); return; }
    // (not while a lineup is being loaded: the workspace then still holds
    // the build's top-level gear - the kit that was open when it was saved
    // or exported - and capturing it wrote that kit over kit 1)
    if(!applying && LINEUP_MODES.includes(m)) captureLive(); // the workspace is the active kit
    save();
    render();
  });

  // ---- saving / loading (11-local-builds.js) ----
  // Every kit with its gear (item data, not just ids), pet and rune.
  window.__isLineupMode = inLineup;
  // 'raid' (Raid Wars, 5 kits) | 'map' (3 kits) | 'pvp' | 'dungeon' | null
  window.__getLineupKind = () => (inLineup() ? mode() : null);
  window.__lineupKitCount = () => KITS_OF();
  window.__lineupRoles = () => (special && SPECIAL[special].roles ? SPECIAL[special].roles.slice() : null);
  // The kit on screen, and switching to another (Battle Simulations).
  window.__getLineupActiveKit = () => state.active;
  // Item ids worn by any kit (Items: "Show only Equipped"); none when Off.
  window.__lineupItemIds = () => (inLineup() ? state.kits.flatMap(k => Object.values(k.slots)) : []);
  // item id -> the kits wearing it [{ kit, label, color, active }], or
  // null with the switch Off. The kit on screen is read live.
  window.__lineupItemKits = function(){
    if(!inLineup()) return null;
    const out = new Map();
    state.kits.forEach((k, i) => {
      const ids = i === state.active ? Array.from(equippedBySlot.values()) : Object.values(k.slots);
      const label = i === state.active ? (lastArchetype && equippedBySlot.size ? lastArchetype.label : '') : (Object.keys(k.slots).length ? k.label : '');
      const color = i === state.active && lastArchetype ? lastArchetype.color : k.color;
      new Set(ids.map(String)).forEach(id => {
        if(!out.has(id)) out.set(id, []);
        out.get(id).push({ kit: i, label: label || '', color: color || '', active: i === state.active });
      });
    });
    return out;
  };
  window.__switchLineupKit = (i) => switchKit(Number(i));
  window.__getLineupSnapshot = function(){
    captureLive();
    save();
    return { mode: mode(), kits: kitsSnapshot() };
  };
  // The Equipment lineup's kits for another tab (Dungeons party): the
  // workspace only counts as the active kit while the switch is on PvP /
  // Dungeon - with it Off the workspace may be some other build.
  window.__peekLineupKits = function(){
    if(inLineup()){ captureLive(); save(); }
    return kitsSnapshot();
  };
  function kitsSnapshot(){
    return state.kits.map((k, i) => ({
        name: k.label || kitName(i),
        mastery: k.label || '',
        masteryColor: k.color || '',
        equipment: Object.keys(k.slots).map(slotKey => {
          const e = itemsRegistry.get(k.slots[slotKey]);
          return e ? { slotKey, itemId: k.slots[slotKey], item: e.data } : null;
        }).filter(Boolean),
        pet: k.pet || null,
        dungeon: k.rune && k.rune.rune ? k.rune : null,
        schools: k.schools || []
      }));
  }
  // Runs every kit through fn(kitIndex) with that kit on screen, then
  // comes back to the kit that was active (for "Save as 3 builds").
  window.__forEachLineupKit = function(fn){
    const back = state.active;
    for(let i = 0; i < KITS_OF(); i++){
      switchKit(i);
      const empty = equippedBySlot.size === 0;
      if(!empty) fn(i, kitTitle(i));
    }
    switchKit(back);
  };
  // After loadBuildSnapshot restored the items: idMap old -> new item id.
  window.__applyLineup = function(lineup, idMap){
    if(!lineup || !Array.isArray(lineup.kits)) return;
    const kind = SPECIAL[lineup.mode] ? lineup.mode : null;
    if(special) sp[special] = state; else trio = state;
    special = kind;
    state = {
      active: 0,
      kits: Array.from({ length: kind ? SPECIAL[kind].n : 3 }, (_, i) => {
        const src = lineup.kits[i] || {};
        const k = blankKit();
        (src.equipment || []).forEach(({ slotKey, itemId }) => {
          const id = idMap && idMap.get ? idMap.get(itemId) : itemId;
          if(slotKey && id) k.slots[slotKey] = String(id);
        });
        k.pet = src.pet || null;
        k.rune = src.dungeon || null;
        k.label = src.mastery || '';
        k.color = src.masteryColor || '';
        k.schools = Array.isArray(src.schools) ? src.schools.slice(0, 2) : [];
        return k;
      })
    };
    if(typeof window.__setNormMode === 'function'){
      applying = true;
      try{ window.__setNormMode(kind ? 'off' : (lineup.mode === 'dungeon' ? 'dungeon' : 'pvp')); } finally { applying = false; }
    }
    applyKit(0);
    captureLive();
    save();
    render();
    // (the Dungeons party takes the whole lineup - 44-battle-dungeons.js)
    document.dispatchEvent(new CustomEvent('jb:lineup-loaded'));
  };

  // ---- a single build into one kit ----
  // Loading a single build while a lineup is open asks where it goes:
  // into one kit (its equipped items join "Items in your build", the
  // other kits stay as they are) or over everything (the normal Load).
  const itemSig = (data) => { try{ return JSON.stringify(data); } catch(e){ return ''; } };
  function buildEffects(build){
    const out = new Map();
    (build.equipment || []).forEach(({ item }) => { const key = effectKey(item); if(key) out.set(key, item.effectName.trim()); });
    const carry = build.pet && build.pet.carryItem && build.pet.carryItem.effectName ? build.pet.carryItem.effectName.trim() : '';
    if(carry) out.set(carry.toUpperCase(), carry);
    return out;
  }
  function loadBuildIntoKit(build, i){
    if(i < 0 || i >= KITS_OF()) return;
    captureLive();
    // Reuse an identical item already in the pool, otherwise add it.
    const bySig = new Map();
    itemsRegistry.forEach((e, id) => { const sig = itemSig(e.data); if(sig && !bySig.has(sig)) bySig.set(sig, id); });
    const itemsById = new Map((build.items || []).map(x => [x && x.id, x && x.data]));
    const slots = {};
    (build.equipment || []).forEach(({ slotKey, itemId, item }) => {
      const data = item || itemsById.get(itemId);
      if(!slotKey || !data || typeof data !== 'object' || !data.name) return;
      const sig = itemSig(data);
      let id = bySig.get(sig);
      if(!id){
        id = String(++itemIdCounter);
        addItemToBuildList(data, id);
        bySig.set(sig, id);
      }
      slots[slotKey] = id;
    });
    if(typeof restoreBuildListEmptyStateIfNeeded === 'function') restoreBuildListEmptyStateIfNeeded();
    if(typeof saveItemsToStorage === 'function') saveItemsToStorage();
    const k = blankKit();
    k.slots = slots;
    k.pet = Object.prototype.hasOwnProperty.call(build, 'pet') ? (build.pet || null) : state.kits[i].pet;
    k.rune = build.dungeon && typeof build.dungeon === 'object' ? build.dungeon : state.kits[i].rune;
    k.label = build.mastery || '';
    k.color = build.masteryColor || '';
    state.kits[i] = k;
    state.active = i;
    applyKit(i);
    captureLive();
    save();
    render();
    const equipmentTabBtn = document.querySelector('.tab-btn[data-tab="equipment"]');
    if(equipmentTabBtn) equipmentTabBtn.click();
  }

  let chooserEl = null;
  function chooseLoadTarget(build, onReplace){
    captureLive();
    if(chooserEl) chooserEl.remove();
    const effects = buildEffects(build);
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const kitBtns = indices().map(i => {
      const k = state.kits[i];
      const empty = !Object.keys(k.slots).length;
      // Effects the build would share with the OTHER kits.
      const clash = [];
      indices().forEach(j => {
        if(j === i || !uniqueRule()) return;
        kitEffects(j).forEach((name, key) => { if(effects.has(key)) clash.push(`${name} (Kit ${j + 1})`); });
      });
      return `<button type="button" class="modal-choice-btn lineup-load-kit" data-kit="${i}" style="${k.color && !empty ? `--kit-color:${esc(k.color)}` : ''}">
        <span class="lineup-load-kit-num">${esc(kitName(i))}${i === state.active ? ' · on screen' : ''}</span>
        <span class="lineup-load-kit-name">${empty ? 'Empty' : esc(k.label || 'Kit')}</span>
        ${clash.length ? `<span class="lineup-load-kit-warn">⚠ Shares ${esc(clash.join(', '))}</span>` : ''}
      </button>`;
    }).join('');
    chooserEl = document.createElement('div');
    chooserEl.className = 'modal-overlay open';
    chooserEl.id = 'lineup-load-overlay';
    chooserEl.innerHTML = `
      <div class="modal lineup-load-modal" role="dialog" aria-modal="true" aria-labelledby="lineup-load-title">
        <div class="modal-header">
          <h3 class="modal-title" id="lineup-load-title">Load "${esc(build.name || 'build')}"</h3>
          <button type="button" class="modal-close" data-act="cancel" aria-label="Close">✕</button>
        </div>
        <p class="lineup-load-hint">Your ${esc(lineupLabel())} is open. Put this build into one kit - the other kits stay as they are - or replace everything.</p>
        <div class="modal-choice-row lineup-load-kits">${kitBtns}</div>
        <div class="lineup-load-foot">
          <button type="button" class="local-build-action-btn" data-act="replace">Replace everything</button>
          <button type="button" class="local-build-action-btn" data-act="cancel">Cancel</button>
        </div>
      </div>`;
    const close = () => { if(chooserEl){ chooserEl.remove(); chooserEl = null; } document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if(e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    chooserEl.addEventListener('click', (e) => {
      if(e.target === chooserEl) return close();
      const kitBtn = e.target.closest('.lineup-load-kit');
      if(kitBtn){ close(); loadBuildIntoKit(build, Number(kitBtn.dataset.kit)); return; }
      const act = e.target.closest('[data-act]');
      if(!act) return;
      close();
      if(act.dataset.act === 'replace') onReplace();
    });
    document.body.appendChild(chooserEl);
    const first = chooserEl.querySelector('.lineup-load-kit');
    if(first) first.focus();
  }
  window.__chooseLineupLoadTarget = chooseLoadTarget;
  window.__loadBuildIntoKit = loadBuildIntoKit;
  // A normal Load replaced "Items in your build", so the kits' item ids
  // are gone: start a fresh lineup from what is on screen.
  window.__resetLineup = function(){
    state = blankState(KITS_OF());
    captureLive();
    save();
    render();
  };

  // ---- Raid Wars / Map lineup on / off ----
  const specialBtns = { raid: document.getElementById('raid-lineup-btn'), map: document.getElementById('map-lineup-btn') };
  const isEmpty = (st) => st.kits.every(k => !Object.keys(k.slots).length);
  function enterSpecial(kind){
    if(special === kind || !SPECIAL[kind]) return;
    if(special){ captureLive(); sp[special] = state; }
    else { if(inLineup()) captureLive(); trio = state; }
    save();
    special = kind;
    state = sp[kind];
    if(typeof window.__setNormMode === 'function'){
      applying = true;
      try{ window.__setNormMode('off'); } finally { applying = false; }
    }
    // A fresh lineup starts from the build on screen (its first kit); one
    // kept from before comes back as it was.
    if(isEmpty(state)) captureLive(); else applyKit(state.active);
    save();
    render();
  }
  // toLineup: another lineup (PvP / Dungeon) takes over.
  function leaveSpecial(toLineup){
    if(!special) return;
    captureLive();
    sp[special] = state;
    special = null;
    state = trio;
    if(toLineup){
      if(isEmpty(state)) captureLive(); else applyKit(state.active);
    }
    // (Off: the kit on screen stays as the workspace)
    save();
    render();
  }
  Object.keys(specialBtns).forEach(k => { if(specialBtns[k]) specialBtns[k].addEventListener('click', () => { if(special === k) leaveSpecial(false); else enterSpecial(k); }); });
  window.__restoreRaidLineup = function(){ if(specialWas) enterSpecial(specialWas); };

  render();
})();
