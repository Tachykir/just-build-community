// =========================================================
// BATTLE SIMULATIONS - DUNGEONS (Season 1, OTA 1.0.10.3)
// =========================================================
// A party of 3 Dungeon kits (1 = front line, 3 = back row) runs every
// chamber of a dungeon. The whole run is computed server-side by the
// game's own Dungeons code (POST /api/battle-sim/dungeon,
// server/battle-sim/engine.js dungeon()); this file picks the party in
// the Enemy panel and plays the run back in the Log panel the way the
// game's DungeonsRunOverlay does: chamber marks, a status bar per
// fighter, ability popups, the Checkpoint after each boss, PARTY
// DEFEATED / DUNGEON COMPLETE.
//
// Full run at once (on by default): no playback - the run opens on a
// summary of its chambers (won / lost / not reached, rounds, damage, each
// kit's Health after), and any chamber's log can be read whole or round
// by round, the status bars as they stood at the end of that round. The
// same review opens from the end screens of a played run (REVIEW RUN).
//
// Each kit is a build: Current Equipment or a Local / Community Build.
// Its rune is the one picked under the Equipment switch in Dungeon mode
// (04-equipment-slots.js) - saved with DUNG builds as build.dungeon.
(function(){
  'use strict';

  const STORE_KEY = 'jb.dungeons.v1';
  const LANES = ['FRONT LINE', 'MID', 'BACK ROW'];
  // The game's playback runs at DUNGEONS_PLAYBACK.speedMultiplier (24) -
  // that is "1×" here. The server sends every line's delay at 1×.
  const GAME_SPEED = 24;
  const SPEEDS = [[0.25, '¼×'], [0.5, '½×'], [1, '1×'], [2, '2×'], [4, '4×']];
  const ABILITY_ICONS = {
    wave: '<path d="M2 8.5c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5-1M2 15.5c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5-1" stroke="INK" stroke-width="3" stroke-linecap="round" fill="none"/>',
    spiral: '<path d="M13 12a1.5 1.5 0 1 1-1.5-1.5 3.5 3.5 0 1 1-3.5 3.5 5.8 5.8 0 1 1 5.8 5.8" stroke="INK" stroke-width="2.6" stroke-linecap="round" fill="none"/>',
    crown: '<path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 11H5Z" fill="INK"/><path d="M5 19.5h14V21H5Z" fill="INK"/>',
    cross: '<path d="M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5Z" fill="INK"/>',
    eye: '<path d="M12 5C6.5 5 2.5 12 2.5 12S6.5 19 12 19s9.5-7 9.5-7S17.5 5 12 5Z" fill="INK"/><circle cx="12" cy="12" r="3.6" fill="BG"/><circle cx="12" cy="12" r="1.6" fill="INK"/>',
    ghost: '<path d="M12 2a7 7 0 0 0-7 7v12l2.3-1.8L9.7 21 12 19.2l2.3 1.8 2.4-1.8L19 21V9a7 7 0 0 0-7-7Z" fill="INK"/><circle cx="9.5" cy="10" r="1.7" fill="BG"/><circle cx="14.5" cy="10" r="1.7" fill="BG"/>',
    flame: '<path d="M13.5 2c.4 3-1.2 4.6-2.8 6.2C9 9.9 7 11.9 7 15a5 5 0 0 0 10 0c0-1.9-.8-3.4-1.8-4.6.1 1.6-.5 2.8-1.7 3.3.6-3.3-.4-8.2 0-11.7Z" fill="INK"/>',
    splash: '<path d="M12 2c-2.8 4.2-5 7.3-5 10a5 5 0 0 0 10 0c0-2.7-2.2-5.8-5-10Z" fill="INK"/><path d="M2.5 20.5c1.6-1.4 3.2-1.4 4.8 0s3.2 1.4 4.7 0 3.2-1.4 4.7 0 3.2 1.4 4.8 0" stroke="INK" stroke-width="2.4" stroke-linecap="round" fill="none"/>',
    skull: '<path d="M12 2C7 2 3 5.8 3 10.5c0 2.9 1.5 5.4 3.8 6.9V20a1 1 0 0 0 1 1h1.7v-2.2h1.5V21h2v-2.2h1.5V21h1.7a1 1 0 0 0 1-1v-2.6c2.3-1.5 3.8-4 3.8-6.9C21 5.8 17 2 12 2Z" fill="INK"/><circle cx="8.4" cy="11" r="2.3" fill="BG"/><circle cx="15.6" cy="11" r="2.3" fill="BG"/><path d="M12 13.6l-1.3 2.2h2.6Z" fill="BG"/>'
  };
  // The game's damage-number colours (COMBAT_DAMAGE_STYLES).
  const FLOAT_COLORS = {
    normal: '#E8E6E3', crit: '#F59E0B', fire: '#EF4444', frost: '#38BDF8', lightning: '#FDE047',
    poison: '#84CC16', bleed: '#DC2626', heal: '#4ADE80', execute: '#A855F7', thorns: '#9D9D9D',
    shadow: '#A78BFA', holy: '#FDE68A', barrier: '#7DD3FC'
  };
  const STYLE_CLASS = {
    frost: 'cl-frost', fire: 'cl-fire', lightning: 'cl-lightning', poison: 'cl-poison', bleed: 'cl-bleed',
    shadow: 'cl-shadow', execute: 'cl-execute', thorns: 'cl-thorns', holy: 'cl-holy', heal: 'cl-heal',
    barrier: 'cl-barrier', crit: 'cl-crit'
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => (typeof escapeHtml === 'function' ? escapeHtml(String(s == null ? '' : s)) : String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  // formatCompactNumber() from the game: 999 · 1.2k · 504k · 1.1M · 12M · 9.7B
  function compact(n){
    const v = Math.round(Number(n) || 0);
    const a = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    const f = (x, d) => String(Math.round(x * Math.pow(10, d)) / Math.pow(10, d));
    if(a < 1000) return String(v);
    if(a < 1e6){ const x = a / 1e3; return sign + (x < 10 ? f(x, 1) : f(x, 0)) + 'k'; }
    if(a < 1e9){ const x = a / 1e6; return sign + (x < 10 ? f(x, 1) : f(x, 0)) + 'M'; }
    if(a < 1e12) return sign + f(a / 1e9, 1) + 'B';
    return sign + f(a / 1e12, 1) + 'T';
  }
  // getHealthBarColor() from the game
  function hpColor(ratio){
    if(ratio > 0.5) return '#4ADE80';
    if(ratio > 0.25) return '#FBBF24';
    return '#EF4444';
  }
  function abilityChip(ab, size){
    if(!ab) return '';
    const s = size || 22;
    const icon = (ABILITY_ICONS[ab.icon] || ABILITY_ICONS.skull).replace(/INK/g, ab.color || '#A78BFA').replace(/BG/g, '#0B0B10');
    return `<span class="dg-ability-chip" style="width:${s}px;height:${s}px;border-color:${esc(ab.color)}" title="${esc(ab.title)}">` +
      `<svg viewBox="0 0 24 24" width="${Math.round(s * 0.68)}" height="${Math.round(s * 0.68)}" aria-hidden="true">${icon}</svg></span>`;
  }

  // ---------- state ----------
  let meta = null;             // /api/battle-sim/meta -> dungeons
  let metaPromise = null;
  const state = loadState();
  let communityCache = null;

  function defaultState(){
    return {
      dungeonId: 'sunken_crypt',
      level: 1,
      kits: [{ source: 'current' }, { source: '' }, { source: '' }],
      showPopups: true,
      speed: 1,
      autoProceed: false, // after a won chamber / a Checkpoint the run goes on by itself
      instant: true,  // Full run at once: the summary of chambers, no playback
      manual: false   // the party was picked by hand (it no longer follows the Equipment lineup)
    };
  }
  function loadState(){
    const d = defaultState();
    try{
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if(raw && typeof raw === 'object'){
        d.level = Math.max(1, Math.min(999, parseInt(raw.level, 10) || 1));
        if(typeof raw.dungeonId === 'string') d.dungeonId = raw.dungeonId.slice(0, 40);
        if(Array.isArray(raw.kits)) raw.kits.slice(0, 3).forEach((k, i) => {
          if(k && typeof k.source === 'string') d.kits[i].source = k.source;
          if(k && typeof k.label === 'string') d.kits[i].label = k.label.slice(0, 120);
        });
        if(typeof raw.showPopups === 'boolean') d.showPopups = raw.showPopups;
        if(typeof raw.manual === 'boolean') d.manual = raw.manual;
        if(typeof raw.autoProceed === 'boolean') d.autoProceed = raw.autoProceed;
        if(SPEEDS.some(([v]) => v === raw.speed)) d.speed = raw.speed;
      }
    } catch(e){ /* storage blocked - defaults */ }
    return d;
  }
  function saveState(){
    try{ localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch(e){ /* per-viewer convenience only */ }
  }

  function loadMeta(){
    if(meta) return Promise.resolve(meta);
    if(!metaPromise){
      const fresh = () => fetch('/api/battle-sim/meta').then((r) => (r.ok ? r.json() : null));
      const p = window.__battleSimMetaPromise ? Promise.resolve(window.__battleSimMetaPromise).then((m) => (m && m.dungeons ? m : fresh())) : fresh();
      metaPromise = p.then((m) => {
        meta = (m && m.dungeons) || null;
        if(!meta) metaPromise = null; // try again next time
        return meta;
      }).catch(() => { metaPromise = null; return null; });
    }
    return metaPromise;
  }

  // ---------- builds -> kits ----------
  function slotsFromBuild(build){
    const slots = {};
    if(!build || !Array.isArray(build.equipment)) return slots;
    const byId = Array.isArray(build.items) ? new Map(build.items.map((it) => [it.id, it.data])) : new Map();
    build.equipment.forEach((eq) => {
      if(!eq || !eq.slotKey) return;
      const item = eq.item || byId.get(eq.itemId);
      if(item) slots[eq.slotKey] = item;
    });
    return slots;
  }
  function currentSlots(){
    const slots = {};
    if(typeof equippedBySlot === 'undefined' || typeof itemsRegistry === 'undefined') return slots;
    equippedBySlot.forEach((itemId, slotKey) => {
      const entry = itemsRegistry.get(itemId);
      if(entry && entry.data) slots[slotKey] = entry.data;
    });
    return slots;
  }
  function localBuilds(){
    return typeof loadLocalBuilds === 'function' ? (loadLocalBuilds() || []) : [];
  }
  async function communityBuilds(){
    if(communityCache) return communityCache;
    const res = await fetch('/api/community-builds?limit=100&offset=0&sort=newest');
    if(!res.ok) throw new Error('Could not load Community Builds.');
    const data = await res.json();
    communityCache = Array.isArray(data) ? data : (data.builds || []);
    return communityCache;
  }
  function buildKey(prefix, b, i){ return prefix + ':' + (b.id != null ? b.id : (b.savedAt != null ? b.savedAt : i)); }

  // Resolve a stored source ('current' | 'local:<id>' | 'community:<id>')
  // to { name, slots, pet }.
  function currentRune(){
    return typeof window.__getDungeonRune === 'function' ? window.__getDungeonRune() : { rune: null, level: 1 };
  }
  // A lineup's kit is stored as '<build key>#<kit index>'.
  function findBuild(src, list, prefix){
    const base = String(src).split('#')[0];
    return list.find((x, i) => buildKey(prefix, x, i) === base) || null;
  }
  function lineupKitOf(b, src){
    const m = /#(\d)$/.exec(src || '');
    return m && b && b.lineup && Array.isArray(b.lineup.kits) ? b.lineup.kits[Number(m[1])] || null : null;
  }
  // The Equipment tab's own lineup (46-equipment-lineup.js): 'lineup#<kit>'.
  function equipmentLineupKit(src){
    const m = /^lineup#(\d)$/.exec(src || '');
    if(!m || typeof window.__peekLineupKits !== 'function') return null;
    const k = window.__peekLineupKits()[Number(m[1])];
    return k && k.equipment && k.equipment.length ? k : null;
  }
  const isLineupBuild = (b) => !!(b && b.lineup && Array.isArray(b.lineup.kits) && b.lineup.kits.some((k) => k && k.equipment && k.equipment.length));
  // A lineup fills the whole party, kit by kit (empty kits leave that lane empty).
  function fillPartyFromLineup(b, prefix){
    const list = prefix === 'local' ? localBuilds() : (communityCache || []);
    const key = buildKey(prefix, b, Math.max(0, list.indexOf(b)));
    [0, 1, 2].forEach((j) => {
      const k = b.lineup.kits[j];
      const filled = !!(k && k.equipment && k.equipment.length);
      state.kits[j].source = filled ? `${key}#${j}` : '';
      state.kits[j].label = filled ? `${b.name || 'Lineup'} · ${k.mastery || 'Kit'}` : '';
    });    // Runes of a Community lineup show once this tab has the list too.
    if(prefix === 'community' && !communityCache) communityBuilds().then(renderKits).catch(() => {});
  }
  function fillPartyFromEquipmentLineup(){
    const kits = typeof window.__peekLineupKits === 'function' ? window.__peekLineupKits() : [];
    [0, 1, 2].forEach((j) => {
      const k = kits[j];
      const filled = !!(k && k.equipment && k.equipment.length);
      state.kits[j].source = filled ? `lineup#${j}` : '';
      state.kits[j].label = '';
    });
  }
  function equipmentLineupFilled(){
    const kits = typeof window.__peekLineupKits === 'function' ? window.__peekLineupKits() : [];
    return kits.filter((k) => k && k.equipment && k.equipment.length).length;
  }
  // Resolve a stored source ('current' | 'lineup#<kit>' | 'local:<id>[#kit]' |
  // 'community:<id>[#kit]') to { name, slots, pet, rune: { rune, level } }.
  async function resolveKit(kit, index){
    const src = kit.source || '';
    if(src === 'current'){
      const pet = typeof window.__getBattlePet === 'function' ? window.__getBattlePet() : null;
      return { name: 'Current Equipment', slots: currentSlots(), pet, rune: currentRune() };
    }
    if(src.startsWith('lineup#')){
      const k = equipmentLineupKit(src);
      if(k) return { name: `Equipment lineup · ${k.mastery || 'Kit'}`, slots: slotsFromBuild(k), pet: k.pet || null, rune: k.dungeon || null };
    }
    if(src.startsWith('local:')){
      const b = findBuild(src, localBuilds(), 'local');
      const k = lineupKitOf(b, src);
      if(k) return { name: `${b.name || 'Lineup'} · ${k.mastery || 'Kit'}`, slots: slotsFromBuild(k), pet: k.pet || null, rune: k.dungeon || null };
      if(b) return { name: b.name || 'Local build', slots: slotsFromBuild(b), pet: b.pet || null, rune: b.dungeon || null };
    }
    if(src.startsWith('community:')){
      const b = findBuild(src, await communityBuilds().catch(() => []), 'community');
      const k = lineupKitOf(b, src);
      if(k) return { name: `${b.name || 'Lineup'} · ${k.mastery || 'Kit'}`, slots: slotsFromBuild(k), pet: k.pet || null, rune: k.dungeon || null };
      if(b) return { name: b.name || 'Community build', slots: slotsFromBuild(b), pet: b.pet || null, rune: b.dungeon || null };
    }
    return { name: `Kit ${index + 1}`, slots: {}, pet: null, rune: null };
  }
  // The rune a kit will carry, without loading Community Builds.
  function kitRuneSync(kit){
    const src = kit.source || '';
    if(src === 'current') return currentRune();
    if(src.startsWith('local:')){ const b = findBuild(src, localBuilds(), 'local'); const k = lineupKitOf(b, src); return k ? k.dungeon || null : (b ? b.dungeon || null : null); }
    if(src.startsWith('lineup#')){ const k = equipmentLineupKit(src); return k ? k.dungeon || null : null; }
    if(src.startsWith('community:') && communityCache){ const b = findBuild(src, communityCache, 'community'); const k = lineupKitOf(b, src); return k ? k.dungeon || null : (b ? b.dungeon || null : null); }
    return null;
  }
  function kitLabel(kit){
    if(kit.source === 'current') return 'Current Equipment';
    return kit.label || (kit.source ? 'Saved build' : 'Empty kit');
  }

  // ---------- Enemy panel (dungeon card) ----------
  // The dungeon picked (Sunken Crypt, Emberforge ...); the first one if
  // the saved pick is not in this bundle.
  function dungeonDef(){
    if(!meta || !meta.dungeons) return null;
    return meta.dungeons.find((d) => d.id === state.dungeonId) || meta.dungeons[0];
  }
  function renderDungeonPicker(){
    const el = $('dg-pick');
    if(!el || !meta || !meta.dungeons) return;
    const cur = dungeonDef();
    el.hidden = meta.dungeons.length < 2;
    el.innerHTML = meta.dungeons.map((d) => `<button type="button" class="dg-pick-btn${cur && d.id === cur.id ? ' active' : ''}" data-dungeon="${esc(d.id)}" aria-pressed="${cur && d.id === cur.id ? 'true' : 'false'}">${esc(d.name)}</button>`).join('');
  }
  function abilityById(id){ return meta && meta.abilities ? meta.abilities[id] : null; }

  function renderDungeonEnemy(){
    loadMeta().then(() => {
      const def = dungeonDef();
      const nameEl = $('battle-sims-enemy-name');
      const traitEl = $('battle-sims-enemy-trait');
      const statsEl = $('battle-sims-enemy-stats');
      const gearEl = $('battle-sims-enemy-gear-depth');
      if(!def){
        if(nameEl) nameEl.textContent = 'Dungeons';
        if(statsEl) statsEl.textContent = 'The simulator is starting - try again in a moment.';
        return;
      }
      const bosses = def.encounters.filter((e) => e.type === 'boss').length;
      const checkpoints = def.encounters.filter((e) => e.checkpointAfter).length;
      renderDungeonPicker();
      if(nameEl) nameEl.textContent = `${def.name} +${state.level}`;
      if(traitEl){ traitEl.style.display = ''; traitEl.textContent = `DUNGEON · ${def.encounters.length} CHAMBERS`; }
      if(statsEl) statsEl.textContent = `${def.encounters.length} encounters · ${bosses} bosses · ${checkpoints} checkpoints`;
      if(gearEl) gearEl.textContent = `Kits fight at Depth ${Number(def.baselineDepth).toLocaleString('en-US')}`;
      window.__battleSimsCurrentEnemy = null;
      renderDungeonCard(def);
      const lv = $('dg-level-value');
      if(lv) lv.textContent = '+' + state.level;
      const enter = $('battle-sims-dungeon-enter-btn');
      if(enter) enter.textContent = 'Fight +' + state.level;
      renderKits();
    });
  }
  window.__renderDungeonEnemy = renderDungeonEnemy;

  function renderDungeonCard(def){
    const nameEl = $('battle-sims-enemy-stats-name');
    const subEl = $('battle-sims-enemy-stats-sub');
    const grid = $('battle-sims-enemy-stats-grid');
    if(nameEl) nameEl.textContent = def.name.toUpperCase();
    if(subEl) subEl.textContent = def.description;
    if(!grid) return;
    const lvl = state.level;
    const hpMult = Math.pow(meta.levelHpMult || 1.2, lvl - 1);
    const dmgMult = Math.pow(meta.levelDamageMult || 1.14, lvl - 1);
    const enemies = meta.enemies || {};
    const rows = def.encounters.map((e, i) => {
      const t = e.type === 'boss' ? (i === def.encounters.length - 1 ? 'FINAL BOSS' : 'BOSS') : e.label;
      return `<li class="dg-chamber${e.type === 'boss' ? ' is-boss' : ''}">
        <span class="dg-chamber-glyph">${e.glyph === '○' ? '' : esc(e.glyph)}</span>
        <span class="dg-chamber-name">${i + 1}. ${esc(t)}</span>
        ${e.checkpointAfter ? '<span class="dg-chamber-cp">CHECKPOINT</span>' : ''}
      </li>`;
    }).join('');
    const bossNames = Object.entries(enemies).filter(([id]) => !def.enemyIds || def.enemyIds.includes(id)).map(([, x]) => x).filter((x) => x.role === 'boss' || x.role === 'final_boss')
      .map((x) => `<span style="color:${esc(x.nameColor || '#F59E0B')}">${esc(x.name)}</span>`).join(' · ');
    grid.className = 'dg-enemy-card';
    grid.innerHTML = `
      <div class="dg-pill-row">
        <span class="dg-pill">${def.encounters.length} ENCOUNTERS</span>
        <span class="dg-pill">${def.encounters.filter((e) => e.type === 'boss').length} BOSSES</span>
        <span class="dg-pill">${def.encounters.filter((e) => e.checkpointAfter).length} CHECKPOINTS</span>
      </div>
      <p class="dg-card-line">Level <b>+${lvl}</b> · enemy HP ×${hpMult.toFixed(2)} · damage ×${dmgMult.toFixed(2)}</p>
      <ol class="dg-chamber-list">${rows}</ol>
      <p class="dg-card-line">${bossNames}</p>
      <p class="dg-card-line dim">After each boss: survivors heal ${Math.round(meta.checkpointHealPct * 100)}% max HP, fallen kits revive at ${Math.round(meta.checkpointRevivePct * 100)}%. A wipe ends the run.</p>`;
  }

  // ---------- Party (Enemy panel) ----------
  // A kit's build is picked in the same modal as the PvP opponent
  // (window.__openBuildPicker, 16-battle-sims-enemy.js): Current
  // Equipment / Empty first, then the Local / Community Builds tabs.
  function kitButtonLabel(kit){
    const src = kit.source || '';
    if(!src) return '— Empty —';
    if(src === 'current') return 'Current Equipment';
    if(src.startsWith('local:')){
      const b = findBuild(src, localBuilds(), 'local');
      const k = lineupKitOf(b, src);
      if(k) return `${b.name || 'Lineup'} · ${k.mastery || 'Kit'}`;
      return b ? (b.name || 'Untitled Build') : (kit.label || 'Local build (removed)');
    }
    if(src.startsWith('lineup#')){
      const k = equipmentLineupKit(src);
      return k ? `Equipment lineup · ${k.mastery || 'Kit'}` : 'Equipment lineup · (empty kit)';
    }
    if(src.startsWith('community:') && communityCache){
      const b = findBuild(src, communityCache, 'community');
      const k = lineupKitOf(b, src);
      if(k) return `${b.name || 'Lineup'} · ${k.mastery || 'Kit'}`;
      if(b) return `${b.name || 'Untitled Build'} — ${b.discordUsername || '?'}`;
    }
    return kit.label || 'Community build';
  }

  function pickKitBuild(i){
    if(typeof window.__openBuildPicker !== 'function') return;
    window.__openBuildPicker({
      title: `Choose Kit ${i + 1} · ${['Front', 'Mid', 'Back'][i]}`,
      extras: [{ label: 'Current Equipment', meta: 'What you have equipped now' }, { label: '— Empty —', meta: 'No build in this kit' }],
      onPick(choice){
        const kit = state.kits[i];
        state.manual = true;
        if(choice.extra === 0){ kit.source = 'current'; kit.label = ''; }
        else if(choice.extra === 1){ kit.source = ''; kit.label = ''; }
        else if(choice.build && isLineupBuild(choice.build)){
          // A lineup fills the whole party, kit by kit.
          fillPartyFromLineup(choice.build, choice.source === 'local' ? 'local' : 'community');
        }
        else if(choice.build){
          const prefix = choice.source === 'local' ? 'local' : 'community';
          const list = prefix === 'local' ? localBuilds() : (communityCache || []);
          const idx = list.indexOf(choice.build);
          kit.source = buildKey(prefix, choice.build, idx < 0 ? 0 : idx);
          kit.label = prefix === 'local' ? (choice.build.name || 'Untitled Build')
            : `${choice.build.name || 'Untitled Build'} — ${choice.build.discordUsername || '?'}`;
          if(prefix === 'community' && !communityCache) communityBuilds().then(renderKits).catch(() => {});
        }
        saveState();
        renderKits();
      }
    });
  }

  // "Load Lineup": a whole lineup into the party at once - the one being
  // built in Equipment, or a saved / published one.
  function pickLineup(){
    if(typeof window.__openBuildPicker !== 'function') return;
    const n = equipmentLineupFilled();
    window.__openBuildPicker({
      title: 'Load a Lineup into the Party',
      extras: n ? [{ label: 'Equipment lineup', meta: `The lineup in the Equipment tab · ${n} kit${n === 1 ? '' : 's'}` }] : [],
      filter: isLineupBuild,
      onPick(choice){
        if(choice.extra === 0){ fillPartyFromEquipmentLineup(); state.manual = false; }
        else if(choice.build && isLineupBuild(choice.build)){ fillPartyFromLineup(choice.build, choice.source === 'local' ? 'local' : 'community'); state.manual = true; }
        else return;
        saveState();
        renderKits();
      }
    });
  }

  function runeChipHtml(r){
    const info = r && r.rune && typeof window.__dungeonRuneText === 'function' ? window.__dungeonRuneText(r) : null;
    if(!info) return '<span class="dg-kit-rune is-none" title="No rune - pick one in Equipment (Dungeon mode) and save the build">no rune</span>';
    return `<span class="dg-kit-rune" style="--rune:${esc(info.color)}" title="${esc(info.text)}"><img class="rune-icon" src="${esc(info.icon)}" alt=""> ${esc(info.name)} ${info.level}</span>`;
  }

  function renderKits(){
    const box = $('dg-kits');
    if(!box) return;
    box.innerHTML = `<div class="dg-kits-head"><span class="dg-kits-title">Party</span><button type="button" class="dg-load-lineup-btn" id="dg-load-lineup-btn" title="Fill all 3 kits from one lineup">Load Lineup</button></div>` + state.kits.map((kit, i) => `
      <div class="dg-kit-row">
        <span class="dg-kit-lane">${i + 1} · ${['FRONT', 'MID', 'BACK'][i]}</span>
        <button type="button" class="dg-kit-select${kit.source ? '' : ' is-empty'}" data-kit="${i}" aria-label="Dungeon kit ${i + 1} (${LANES[i]}): choose a build"><span class="dg-kit-select-name">${esc(kitButtonLabel(kit))}</span><span class="dg-kit-select-arrow" aria-hidden="true">▾</span></button>
        ${runeChipHtml(kitRuneSync(kit))}
      </div>`).join('');
    box.querySelectorAll('.dg-kit-select').forEach((btn) => {
      btn.addEventListener('click', () => pickKitBuild(Number(btn.dataset.kit)));
    });
    const loadLineupBtn = $('dg-load-lineup-btn');
    if(loadLineupBtn) loadLineupBtn.addEventListener('click', pickLineup);
    // A saved Community kit shows its name once the list is loaded.
    if(!communityCache && state.kits.some((k) => (k.source || '').startsWith('community:') && !k.label)){
      communityBuilds().then(renderKits).catch(() => {});
    }
  }

  // ---------- Run (Log panel) ----------
  let run = null;   // { data, enc, line, phase, token, fighters, dmg }
  let inline = null;

  // The dungeon stage (chamber marks + status bars) sits above the log
  // like the fight stage of the other modes; speed / SKIP / PROCEED under
  // it; popups and the Checkpoint / end screens cover the Log panel.
  function ensureInline(){
    if(inline) return inline;
    const panel = $('battle-sims-log-panel');
    const body = $('battle-sims-log-body');
    if(!panel || !body) return null;
    const stage = document.createElement('div');
    stage.className = 'dg-stage';
    stage.id = 'dg-stage';
    stage.hidden = true;
    stage.innerHTML = '<div class="dg-marks" id="dg-marks"></div><div class="dg-bars" id="dg-bars"></div>';
    body.parentNode.insertBefore(stage, body);
    // (the review's own row: SUMMARY / PLAY and the rounds of the chamber shown)
    const review = document.createElement('div');
    review.className = 'dg-review';
    review.id = 'dg-review';
    review.hidden = true;
    body.parentNode.insertBefore(review, body);
    review.addEventListener('click', onReviewClick);
    stage.addEventListener('click', onReviewClick);
    body.addEventListener('click', onReviewClick);
    const controls = document.createElement('div');
    controls.className = 'dg-controls';
    controls.id = 'dg-controls';
    controls.hidden = true;
    controls.innerHTML = `
      <div class="dg-speed" role="radiogroup" aria-label="Playback speed" id="dg-speed"></div>
      <label class="dg-auto" title="Go on to the next chamber (and past the Checkpoint) without pressing PROCEED"><input type="checkbox" id="dg-auto"${state.autoProceed ? ' checked' : ''}> AUTO-PROCEED</label>
      <button type="button" class="dg-btn dg-btn-secondary" id="dg-skip">SKIP</button>
      <button type="button" class="dg-btn" id="dg-proceed" hidden>PROCEED</button>`;
    body.parentNode.insertBefore(controls, body.nextSibling);
    const layer = document.createElement('div');
    layer.className = 'dg-panel-layer';
    layer.id = 'dg-panel-layer';
    layer.hidden = true;
    panel.classList.add('dg-host');
    panel.appendChild(layer);
    $('dg-skip').addEventListener('click', skipEncounter);
    $('dg-proceed').addEventListener('click', proceed);
    $('dg-auto').addEventListener('change', (e) => {
      state.autoProceed = e.target.checked; saveState();
      if(state.autoProceed) autoNext();
    });
    renderSpeed();
    inline = { panel, body, stage, controls, layer, review };
    return inline;
  }

  function renderSpeed(){
    const box = $('dg-speed');
    if(!box) return;
    box.innerHTML = SPEEDS.map(([v, label]) => `<button type="button" class="dg-speed-btn${state.speed === v ? ' is-on' : ''}" data-speed="${v}" role="radio" aria-checked="${state.speed === v}">${label}</button>`).join('');
    box.querySelectorAll('.dg-speed-btn').forEach((b) => b.addEventListener('click', () => {
      state.speed = Number(b.dataset.speed); saveState(); renderSpeed();
    }));
  }

  // Stops the run and takes the dungeon stage away (another mode's fight
  // starts, or the run ended and the player left).
  function closeRun(){
    if(run) run.token++;
    run = null;
    if(!inline) return;
    inline.stage.hidden = true;
    inline.controls.hidden = true;
    inline.review.hidden = true;
    hidePanel();
  }

  async function enterDungeon(){
    await loadMeta();
    if(!meta){ alert('The battle simulator is not available right now.'); return; }
    const empty = state.kits.findIndex((k) => !k.source);
    if(empty >= 0){ alert(`Pick a build for kit ${empty + 1} (${LANES[empty]}).`); return; }
    const btn = $('battle-sims-dungeon-enter-btn');
    if(btn){ btn.disabled = true; btn.textContent = 'Starting…'; }
    try{
      const kits = await Promise.all(state.kits.map(async (k, i) => {
        const r = await resolveKit(k, i);
        if(!Object.keys(r.slots).length) throw new Error(`Kit ${i + 1} (${kitLabel(k)}) has no equipped items.`);
        const rune = r.rune && r.rune.rune ? r.rune : null;
        return { name: shortName(r.name, i), slots: r.slots, pet: r.pet, rune: rune ? rune.rune : null, runeLevel: rune ? rune.level : 1 };
      }));
      const res = await fetch('/api/battle-sim/dungeon', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kits, dungeonId: (dungeonDef() || {}).id || state.dungeonId, dungeonLevel: state.level })
      });
      let data = null;
      try{ data = await res.json(); } catch(e){ data = null; }
      if(!res.ok || !data || data.error) throw new Error((data && data.error) || ('HTTP ' + res.status));
      startRun(data);
    } catch(e){
      alert(e.message || 'Dungeon run failed.');
    } finally {
      if(btn){ btn.disabled = false; btn.textContent = 'Fight +' + state.level; }
    }
  }
  function shortName(name, i){
    const n = String(name || '').trim();
    if(!n || n === 'Current Equipment') return `Kit ${i + 1}`;
    return n.length > 18 ? n.slice(0, 17) + '…' : n;
  }

  // ---------- Arena 3v3 (Battle Simulations, PvP lineup vs lineup) ----------
  // One fight shaped like a chamber (engine.arenaTeamFight), played here.
  let arenaOpts = {};
  const isArena = () => !!(run && run.data && run.data.kind === 'arena3');
  const scoreText = (d) => { const s = (d.result && d.result.score) || {}; return `${s.you || 0}:${s.them || 0}`; };
  window.__playArenaTeamFight = function(data, opts){
    arenaOpts = opts || {};
    startRun(data, true);
  };

  function startRun(data, play){
    if(!ensureInline()) return;
    if(typeof window.__stopBattleSimsPlayback === 'function') window.__stopBattleSimsPlayback();
    run = { data, enc: 0, line: 0, token: (run ? run.token : 0) + 1, phase: 'playback', fighters: {}, dmg: 0, rounds: 0 };
    inline.stage.hidden = false;
    hidePanel();
    const roundsRow = $('combat-log-rounds-row');
    if(roundsRow) roundsRow.style.display = 'none';
    inline.panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // (Arena 3v3: the auto-proceed box is about chambers - not shown)
    const auto = $('dg-auto'); if(auto && auto.parentElement) auto.parentElement.hidden = data.kind === 'arena3';
    if(state.instant && !play){ openReview(null); return; }
    playFrom(0);
  }

  // Playback from a chamber on (the game's way: SKIP / PROCEED / Checkpoint).
  function playFrom(i){
    run.token++;
    run.enc = i;
    inline.controls.hidden = false;
    inline.review.hidden = true;
    hidePanel();
    inline.body.innerHTML = (run.data.warnings || []).map((w) => `<p class="cl-line cl-dim">⚠ ${esc(w)}</p>`).join('');
    beginEncounter();
  }

  // ---------- review: the whole run, chamber by chamber, round by round ----------
  // run.rv = { enc: null (the summary) | index, round: 'all' | n }
  function initFighters(enc){
    run.fighters = {};
    enc.fighters.forEach((f) => {
      const before = f.side === 'party' ? enc.before.find((m) => 'party-' + m.slotIndex === f.id) : null;
      run.fighters[f.id] = Object.assign({}, f, {
        health: before ? before.health : f.maxHealth,
        barrier: 0,
        dead: before ? !!before.dead : false,
      });
    });
  }
  // (a line's round: its own, or the last one named before it; 0 = before round 1)
  function linesByRound(enc){
    let cur = 0;
    return enc.lines.map((l) => { if(l.round) cur = l.round; return cur; });
  }
  const full = (n) => Math.round(Number(n) || 0).toLocaleString('de-DE');
  function hpCell(m){
    if(!m) return '<td class="dg-sum-hp">–</td>';
    if(m.dead) return '<td class="dg-sum-hp is-dead">DOWN</td>';
    const r = m.maxHealth > 0 ? Math.max(0, Math.min(1, m.health / m.maxHealth)) : 0;
    return `<td class="dg-sum-hp" style="color:${hpColor(r)}">${Math.round(r * 100)}%</td>`;
  }
  function summaryHtml(){
    if(isArena()) return arenaSummaryHtml();
    const d = run.data, total = d.dungeon.encounterCount, res = d.result || {};
    const won = d.encounters.filter((e) => e.victory).length;
    const lost = d.encounters.find((e) => !e.victory);
    const kits = (d.kits || []).slice().sort((a, b) => a.slotIndex - b.slotIndex);
    const head = lost
      ? `<span class="dg-sum-bad">PARTY DEFEATED</span> at chamber ${lost.index + 1} (${esc(encLabel(lost))}) · cleared ${won} / ${total}`
      : `<span class="dg-sum-good">DUNGEON COMPLETE</span> · ${won} / ${total} chambers${res.avgHpPct != null ? ` · Avg HP ${Number(res.avgHpPct).toFixed(1)}%` : ''}`;
    let rows = '';
    for(let i = 0; i < total; i++){
      const e = d.encounters[i];
      if(!e){ rows += `<tr class="is-none"><td>${i + 1}</td><td colspan="${5 + kits.length}">not reached</td></tr>`; continue; }
      const boss = e.type === 'boss';
      rows += `<tr class="dg-sum-row ${e.victory ? 'is-win' : 'is-loss'}" data-rv-enc="${i}" tabindex="0" title="Open this chamber's log">
        <td>${i + 1}</td>
        <td${boss ? ' style="color:#F59E0B"' : ''}>${esc(encLabel(e))}${e.checkpointAfter && e.victory ? ' <span class="dg-sum-cp" title="Checkpoint after this boss: the party is healed">+ checkpoint</span>' : ''}</td>
        <td class="dg-sum-res">${e.victory ? '✓ WON' : '✕ LOST'}</td>
        <td>${e.rounds != null ? e.rounds : '–'}${e.maxRounds ? `<span class="dg-sum-dim"> / ${e.maxRounds}</span>` : ''}</td>
        <td>${compact(e.totals ? e.totals.damage : 0)}</td>
        <td>${compact(e.totals ? e.totals.taken : 0)}</td>
        ${kits.map((k) => hpCell((e.after || []).find((m) => m.slotIndex === k.slotIndex))).join('')}
      </tr>`;
    }
    return `<div class="dg-sum">
      <p class="dg-sum-head">${head}</p>
      <table class="dg-sum-table">
        <thead><tr><th>#</th><th>Chamber</th><th>Result</th><th>Rounds</th><th>Damage</th><th>Taken</th>${kits.map((k) => `<th title="Health after the chamber">${esc(k.lane || k.name || '')}</th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="dg-sum-hint">Click a chamber (here or its mark above) to read its log - whole, or round by round. The kits' columns: Health after the chamber, before a Checkpoint's heal.</p>
    </div>`;
  }
  // Arena 3v3: both teams lane by lane, how they ended.
  function arenaSummaryHtml(){
    const d = run.data, r = d.result || {};
    const lanes = ['FRONT', 'MID', 'BACK'];
    const mine = r.final || [], theirs = r.theirs || [];
    const rows = lanes.map((lane, i) => `<tr><td>${lane}</td><td>${esc((d.kits[i] || {}).name || '')}</td>${hpCell(mine.find((m) => m.slotIndex === i))}<td>${esc((d.opponents && d.opponents[i] || {}).name || '')}</td>${hpCell(theirs.find((m) => m.slotIndex === i))}</tr>`).join('');
    return `<div class="dg-sum">
      <p class="dg-sum-head"><span class="${r.victory ? 'dg-sum-good' : 'dg-sum-bad'}">${r.victory ? 'VICTORY' : 'DEFEAT'} ${scoreText(d)}</span> · ${r.rounds || 0} / ${r.maxRounds || 40} rounds${r.timedOut ? ' · time ran out' : ''}</p>
      <table class="dg-sum-table">
        <thead><tr><th>Lane</th><th>Your kit</th><th>Health</th><th>${esc(d.opponentName || 'Their')} kit</th><th>Health</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <p class="dg-sum-hint">Ranked Arena since Season 2: one fight, three kits a side in order; everyone hits the other team's front kit, the next steps up when it falls. A win with all three of yours standing is a 3:0 (more LP). ▶ PLAY or the rounds above go through the fight.</p>
    </div>`;
  }
  function openReview(encIdx, round){
    if(!run) return;
    run.token++;
    clearTimeout(autoTimer);
    hidePanel();
    run.phase = 'review';
    run.rv = { enc: encIdx == null ? null : encIdx, round: round == null ? 'all' : round };
    inline.controls.hidden = true;
    inline.review.hidden = false;
    renderReview();
  }
  function renderReview(){
    const d = run.data, rv = run.rv;
    const log = inline.body;
    renderHeader();
    if(rv.enc == null){
      $('dg-bars').innerHTML = '';
      run.dmg = d.encounters.reduce((a, e) => a + ((e.totals && e.totals.damage) || 0), 0);
      run.rounds = d.encounters.reduce((a, e) => a + (e.rounds || 0), 0);
      renderDamage();
      inline.review.innerHTML = `<span class="dg-review-label">FULL RUN</span><span class="dg-review-fill"></span><button type="button" class="dg-btn dg-btn-secondary" data-rv-play="0" title="Play the run back chamber by chamber, as in the game">▶ PLAY RUN</button>`;
      log.innerHTML = (d.warnings || []).map((w) => `<p class="cl-line cl-dim">⚠ ${esc(w)}</p>`).join('') + summaryHtml();
      log.scrollTop = 0;
      return;
    }
    const enc = d.encounters[rv.enc];
    const rounds = linesByRound(enc);
    const maxRound = Math.max(enc.rounds || 0, rounds.length ? rounds[rounds.length - 1] : 0);
    if(rv.round !== 'all' && (rv.round < 1 || rv.round > maxRound)) rv.round = 'all';
    // the bars as they stood at the end of the round shown (All: of the chamber)
    initFighters(enc);
    const seen = new Set();
    let dmg = 0, html = '';
    enc.lines.forEach((l, i) => {
      const r = rounds[i];
      const upTo = rv.round === 'all' || r <= rv.round;
      // (lines before round 1 - the chamber's opening - go with round 1)
      const shown = rv.round === 'all' || r === rv.round || (rv.round === 1 && r === 0);
      if(upTo && l.f) Object.entries(l.f).forEach(([id, v]) => { const f = run.fighters[id]; if(f){ f.health = v[0]; f.barrier = v[1]; f.dead = !!v[2]; seen.add(id); } });
      if(shown){
        const v = l.v;
        if(v && v.kind === 'damage' && v.amount > 0 && String(v.targetId || '').startsWith('enemy')) dmg += v.amount;
        html += lineHtml(l);
      }
    });
    if(rv.round === 'all' || rv.round === maxRound){
      (enc.after || []).forEach((m) => { const f = run.fighters['party-' + m.slotIndex]; if(f){ f.health = m.health; f.dead = !!m.dead; f.barrier = 0; } });
    }
    renderBars(enc);
    seen.forEach((id) => { const f = run.fighters[id]; if(f && f.summoned){ const el = $('dg-bars').querySelector(`[data-fid="${CSS.escape(id)}"]`); if(el) el.hidden = false; } });
    run.dmg = rv.round === 'all' && enc.totals && enc.totals.damage ? enc.totals.damage : dmg;
    run.rounds = rv.round === 'all' ? (enc.rounds || maxRound || 1) : 1;
    renderDamage();
    const btn = (r, label) => `<button type="button" class="combat-log-round-btn${rv.round === r ? ' active' : ''}" data-rv-round="${r}">${label}</button>`;
    let roundBtns = btn('all', 'ALL');
    for(let r = 1; r <= maxRound; r++) roundBtns += btn(r, String(r));
    inline.review.innerHTML = `<button type="button" class="dg-btn dg-btn-secondary" data-rv-enc="summary" title="Back to the summary of the chambers">◀ SUMMARY</button>
      <span class="dg-review-label">${isArena() ? 'ARENA 3v3' : `CHAMBER ${rv.enc + 1} · ${esc(encLabel(enc))}`} · <span class="${enc.victory ? 'dg-sum-good' : 'dg-sum-bad'}">${enc.victory ? (isArena() ? 'VICTORY ' + scoreText(d) : 'WON') : (isArena() ? 'DEFEAT ' + scoreText(d) : 'LOST')}</span> · ROUND</span>
      <span class="dg-review-rounds">${roundBtns}</span>
      <span class="dg-review-fill"></span>
      <button type="button" class="dg-btn dg-btn-secondary" data-rv-play="${rv.enc}" title="Play the run back from this chamber on, as in the game">▶ PLAY</button>`;
    log.innerHTML = `<p class="cl-round-header dg-enc-header">— ${esc(encLabel(enc))}${isArena() ? '' : ` · CHAMBER ${rv.enc + 1}`}${rv.round === 'all' ? '' : ` · ROUND ${rv.round} OF ${maxRound}`} —</p>` + html;
    // (Arena 3v3: their kits' final Health with the whole fight shown)
    if(isArena() && (rv.round === 'all' || rv.round === maxRound)){
      ((d.result && d.result.theirs) || []).forEach((m) => { const f = run.fighters['enemy-' + m.slotIndex]; if(f){ f.health = m.health; f.dead = !!m.dead; f.barrier = 0; updateBar(f.id); } });
    }
    log.scrollTop = 0;
  }
  function onReviewClick(e){
    if(!run || !e.target || !e.target.closest) return;
    const pl = e.target.closest('[data-rv-play]');
    if(pl){ playFrom(Number(pl.dataset.rvPlay)); return; }
    if(run.phase !== 'review') return;
    const rb = e.target.closest('[data-rv-round]');
    if(rb){ run.rv.round = rb.dataset.rvRound === 'all' ? 'all' : Number(rb.dataset.rvRound); renderReview(); return; }
    const en = e.target.closest('[data-rv-enc]');
    if(en){ openReview(en.dataset.rvEnc === 'summary' ? null : Number(en.dataset.rvEnc)); }
  }

  function encLabel(enc){
    if(!enc) return '';
    if(enc.type === 'arena') return 'ARENA 3v3';
    if(enc.type === 'boss') return enc.isFinal ? 'FINAL BOSS' : 'BOSS';
    return enc.label;
  }

  function renderHeader(){
    const d = run.data;
    const total = d.dungeon.encounterCount;
    const enc = d.encounters[run.enc];
    const title = $('battle-sims-log-title');
    const sub = $('battle-sims-log-round-indicator');
    if(isArena()){
      if(title) title.textContent = `ARENA 3v3${d.opponentName ? ' · VS ' + String(d.opponentName).toUpperCase() : ''}`;
      const r = d.result || {};
      if(sub) sub.innerHTML = run.phase === 'playback' || run.phase === 'popup' ? '<span class="dg-now">FIGHT</span> · FRONT / MID / BACK'
        : `<span class="${r.victory ? 'dg-sum-good' : 'dg-sum-bad'}">${r.victory ? 'VICTORY' : 'DEFEAT'} ${scoreText(d)}</span>${r.rounds ? ` · ${r.rounds} rounds` : ''}`;
      $('dg-marks').innerHTML = '';
      renderDamage();
      return;
    }
    if(title) title.textContent = `${d.dungeon.name.toUpperCase()} +${d.dungeon.level}`;
    if(sub){
      if(run.phase === 'complete') sub.innerHTML = '<span class="dg-now">CLEARED</span>';
      else if(run.phase === 'review'){
        const won = d.encounters.filter((x) => x.victory).length;
        sub.innerHTML = run.rv.enc == null ? `Cleared ${won} / ${total} · <span class="dg-now">SUMMARY</span>`
          : `Encounter ${run.rv.enc + 1} / ${total} · <span class="dg-now"${d.encounters[run.rv.enc].type === 'boss' ? ' style="color:#F59E0B"' : ''}>${esc(encLabel(d.encounters[run.rv.enc]))}</span>`;
      }
      else {
        const label = encLabel(enc);
        sub.innerHTML = `Encounter ${Math.min(run.enc + 1, total)} / ${total}` +
          (label ? ` · <span class="dg-now"${enc.type === 'boss' ? ' style="color:#F59E0B"' : ''}>${esc(label)}</span>` : '');
      }
    }
    const marks = [];
    for(let i = 0; i < total; i++){
      let st = 'pending';
      const e = d.encounters[i];
      if(run.phase === 'review'){
        st = e ? (e.victory ? 'win' : 'loss') : 'pending';
        marks.push(`<span class="dg-mark is-${st}${e ? ' is-link' : ''}${run.rv && run.rv.enc === i ? ' is-shown' : ''}"${e ? ` data-rv-enc="${i}" role="button" tabindex="0"` : ''} title="${e ? esc(`Chamber ${i + 1} · ${encLabel(e)} - open its log`) : `Chamber ${i + 1} - not reached`}">${st === 'win' ? '✓' : (st === 'loss' ? '✕' : '')}</span>`);
        continue;
      }
      if(run.phase === 'complete' || i < run.enc) st = 'win';
      else if(i === run.enc){
        if(run.phase === 'wiped') st = 'loss';
        else if(run.phase === 'await' || run.phase === 'checkpoint') st = e && e.victory ? 'win' : 'loss';
        else st = 'active';
      }
      marks.push(`<span class="dg-mark is-${st}" title="${esc(encLabel(e) || '')}">${st === 'win' ? '✓' : (st === 'loss' ? '✕' : (e && e.type === 'boss' ? 'B' : ''))}</span>`);
    }
    $('dg-marks').innerHTML = marks.join('');
    renderDamage();
  }

  // DMG / DMG per round in the Log header: party damage this chamber.
  function renderDamage(){
    const t = $('battle-sims-log-total-dmg');
    const r = $('battle-sims-log-dmg-per-round');
    const full = (n) => Math.round(Number(n) || 0).toLocaleString('de-DE');
    if(t) t.textContent = full(run.dmg);
    if(r) r.textContent = full(run.rounds > 0 ? run.dmg / run.rounds : run.dmg);
  }

  function beginEncounter(){
    const enc = run.data.encounters[run.enc];
    run.line = 0;
    run.phase = 'playback';
    initFighters(enc);
    run.dmg = 0;
    run.rounds = 0;
    renderHeader();
    renderBars(enc);
    $('dg-proceed').hidden = true;
    $('dg-skip').hidden = false;
    const log = inline.body;
    log.insertAdjacentHTML('beforeend', isArena()
      ? `<p class="cl-round-header dg-enc-header">— ARENA 3v3 · YOUR LINEUP VS ${esc(String(run.data.opponentName || 'THEIRS').toUpperCase())} —</p>`
      : `<p class="cl-round-header dg-enc-header">— ${esc(encLabel(enc))} · CHAMBER ${run.enc + 1} —</p>`);
    tick(run.token);
  }

  function renderBars(enc){
    const kits = run.data.kits;
    const html = enc.fighters.map((f) => {
      const k = f.side === 'party' ? kits.find((x) => 'party-' + x.slotIndex === f.id) : null;
      const label = f.side === 'party'
        ? `${esc(k && k.lane ? k.lane : '')}${k && k.rune ? ` · <span style="color:${esc(k.rune.color)}"><img class="rune-icon" src="/icons/runes/${esc(k.rune.id)}.png" alt=""> ${esc(k.rune.name)}</span>` : ''}`
        : (f.lane ? esc(f.lane) : (f.role === 'boss' || f.role === 'final_boss' ? '<span style="color:#F59E0B">BOSS</span>' : ''));
      const abil = f.side === 'enemy' ? `<span class="dg-bar-abilities">${(f.abilityIds || []).map((id) => {
        const ab = abilityById(id);
        return ab ? `<button type="button" class="dg-ability-btn" data-ability="${esc(id)}" aria-label="${esc(ab.title)}">${abilityChip(ab, 20)}</button>` : '';
      }).join('')}</span>` : '';
      return `<div class="dg-bar is-${f.side}" data-fid="${esc(f.id)}"${f.summoned ? ' hidden' : ''}>
        <div class="dg-bar-top">
          <span class="dg-bar-name"${f.nameColor ? ` style="color:${esc(f.nameColor)}"` : ''}>${esc(String(f.name).toUpperCase())}</span>
          ${abil}
          <span class="dg-bar-sub">${label}</span>
        </div>
        <div class="dg-bar-track"><div class="dg-bar-fill"></div><div class="dg-bar-barrier"></div></div>
        <div class="dg-bar-hp"></div>
        <div class="dg-bar-floats" aria-hidden="true"></div>
      </div>`;
    });
    const party = html.filter((h, i) => enc.fighters[i].side === 'party').join('');
    const enemies = html.filter((h, i) => enc.fighters[i].side !== 'party').join('');
    $('dg-bars').innerHTML = `<div class="dg-bars-col is-party">${party}</div><div class="dg-bars-col is-enemy">${enemies}</div>`;
    $('dg-bars').querySelectorAll('.dg-ability-btn').forEach((b) => b.addEventListener('click', () => {
      showAbility(abilityById(b.dataset.ability), 'info');
    }));
    Object.keys(run.fighters).forEach(updateBar);
  }

  function updateBar(id){
    const f = run.fighters[id];
    const el = $('dg-bars').querySelector(`[data-fid="${CSS.escape(id)}"]`);
    if(!f || !el) return;
    const ratio = f.maxHealth > 0 ? Math.max(0, Math.min(1, f.health / f.maxHealth)) : 0;
    const fill = el.querySelector('.dg-bar-fill');
    fill.style.width = (ratio * 100).toFixed(2) + '%';
    fill.style.background = hpColor(ratio);
    el.querySelector('.dg-bar-barrier').style.width = (f.barrier > 0 && f.maxHealth > 0 ? Math.min(100, f.barrier / f.maxHealth * 100) : 0).toFixed(2) + '%';
    el.querySelector('.dg-bar-hp').textContent = f.dead ? 'DOWN' : `${compact(f.health)} / ${compact(f.maxHealth)}${f.barrier > 0 ? ` +${compact(f.barrier)}` : ''}`;
    el.classList.toggle('is-dead', !!f.dead);
  }

  function spawnFloat(id, text, style, big){
    if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = $('dg-bars').querySelector(`[data-fid="${CSS.escape(id)}"] .dg-bar-floats`);
    if(!el) return;
    while(el.childElementCount >= 6) el.firstElementChild.remove();
    const n = document.createElement('span');
    n.className = 'dg-float' + (big ? ' is-big' : '');
    n.textContent = text;
    n.style.color = FLOAT_COLORS[style] || FLOAT_COLORS.normal;
    n.style.setProperty('--fx', `${Math.round((Math.random() - 0.5) * 50)}px`);
    n.addEventListener('animationend', () => n.remove(), { once: true });
    setTimeout(() => n.remove(), 900);
    el.appendChild(n);
  }

  function lineHtml(line){
    if(line.type === 'round') return `<p class="cl-round-header">${esc(line.text)}</p>`;
    let cls = 'cl-line';
    if(line.type === 'outcome') cls += ' cl-outcome';
    if(line.type === 'encounter') cls += ' dg-line-encounter';
    const numCls = line.style ? 'cl-num-' + (line.style === 'crit' ? 'gold' : line.style) : 'cl-num-plain';
    const body = String(line.text).split(/(\d[\d,]*(?:\.\d+)?)/).map((part, i) => {
      if(i % 2 === 0) return esc(part);
      const v = Number(part.replace(/,/g, ''));
      if(!Number.isFinite(v) || v < 1000) return esc(part);
      return `<b class="cl-num ${numCls}">${compact(v)}</b>`;
    }).join('');
    const st = STYLE_CLASS[line.style];
    return `<p class="${cls}">${st ? `<span class="${st}">${body}</span>` : body}</p>`;
  }

  function countLine(line){
    if(line.round) run.rounds = Math.max(run.rounds, line.round);
    const v = line.v;
    if(v && v.kind === 'damage' && v.amount > 0 && String(v.targetId || '').startsWith('enemy')) run.dmg += v.amount;
  }

  function applyLine(line){
    countLine(line);
    if(line.f){
      Object.entries(line.f).forEach(([id, v]) => {
        const f = run.fighters[id];
        if(!f) return;
        f.health = v[0]; f.barrier = v[1]; f.dead = !!v[2];
        // (a foe called in mid-fight shows up with its first line)
        if(f.summoned){ const el = $('dg-bars').querySelector(`[data-fid="${CSS.escape(id)}"]`); if(el) el.hidden = false; }
        updateBar(id);
      });
    }
    const v = line.v;
    if(v && v.targetId){
      if(v.kind === 'damage' && v.amount > 0){
        spawnFloat(v.targetId, compact(v.amount), v.style, v.style === 'crit' || v.style === 'execute');
        const el = $('dg-bars').querySelector(`[data-fid="${CSS.escape(v.targetId)}"]`);
        if(el){ el.classList.remove('is-hit'); void el.offsetWidth; el.classList.add('is-hit'); }
      } else if(v.kind === 'heal' && v.amount > 0){
        spawnFloat(v.targetId, '+' + compact(v.amount), 'heal');
      } else if(v.kind === 'barrier' && v.amount > 0){
        spawnFloat(v.targetId, '+' + compact(v.amount), 'barrier');
      } else if(v.kind === 'critAnnounce' && v.sourceId){
        spawnFloat(v.sourceId, 'CRIT!', 'crit');
      } else if(v.kind === 'dodge' || v.kind === 'block' || v.kind === 'miss'){
        spawnFloat(v.targetId, v.kind.toUpperCase(), 'normal');
      }
    }
    const log = inline.body;
    log.insertAdjacentHTML('beforeend', lineHtml(line));
    if(line.round || (v && v.kind === 'damage')) renderDamage();
    // the game's terminal keeps a window of the latest 40 lines on screen
    while(log.childElementCount > 160) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function tick(token){
    if(!run || token !== run.token || run.phase !== 'playback') return;
    const enc = run.data.encounters[run.enc];
    if(run.line >= enc.lines.length){ endEncounter(); return; }
    const line = enc.lines[run.line++];
    applyLine(line);
    if(line.ability && line.ability.pause && state.showPopups){
      const ab = Object.assign({}, abilityById(line.ability.id) || {}, line.ability);
      run.phase = 'popup';
      showAbility(ab, 'triggered', () => {
        if(!run || token !== run.token) return;
        run.phase = 'playback';
        tick(token);
      });
      return;
    }
    const speed = GAME_SPEED * state.speed;
    const hold = line.ability && line.ability.pause ? 1000 / state.speed : 0;
    const delay = Math.max(16, Math.round((line.d || 260) / speed)) + hold;
    setTimeout(() => tick(token), delay);
  }

  function skipEncounter(){
    if(!run || (run.phase !== 'playback' && run.phase !== 'popup')) return;
    const enc = run.data.encounters[run.enc];
    run.token++;
    hidePanel();
    const rest = enc.lines.slice(run.line);
    const log = inline.body;
    rest.forEach((l) => {
      countLine(l);
      if(l.f) Object.entries(l.f).forEach(([id, v]) => { const f = run.fighters[id]; if(f){ f.health = v[0]; f.barrier = v[1]; f.dead = !!v[2]; } });
    });
    log.insertAdjacentHTML('beforeend', rest.slice(-40).map(lineHtml).join(''));
    while(log.childElementCount > 160) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    Object.keys(run.fighters).forEach(updateBar);
    run.line = enc.lines.length;
    run.phase = 'playback';
    endEncounter();
  }

  function endEncounter(){
    const d = run.data;
    const enc = d.encounters[run.enc];
    // final HP from the result (covers anything the log didn't snapshot)
    enc.after.forEach((m) => {
      const f = run.fighters['party-' + m.slotIndex];
      if(f){ f.health = m.health; f.dead = !!m.dead; f.barrier = 0; updateBar(f.id); }
    });
    $('dg-skip').hidden = true;
    if(enc.totals && enc.totals.damage) run.dmg = enc.totals.damage;
    if(enc.rounds) run.rounds = enc.rounds;
    if(isArena()){
      // their side's final Health too (the fight's own numbers)
      ((d.result && d.result.theirs) || []).forEach((m) => { const f = run.fighters['enemy-' + m.slotIndex]; if(f){ f.health = m.health; f.dead = !!m.dead; f.barrier = 0; updateBar(f.id); } });
      run.phase = 'done';
      renderHeader();
      showArenaEnd();
      return;
    }
    if(!enc.victory){
      run.phase = 'wiped';
      renderHeader();
      showWiped();
      return;
    }
    run.phase = 'await';
    renderHeader();
    const last = run.enc === d.encounters.length - 1;
    const btn = $('dg-proceed');
    btn.hidden = false;
    btn.textContent = last ? 'VIEW RESULTS' : (enc.checkpointAfter ? 'PROCEED TO CHECKPOINT' : 'PROCEED');
    autoNext();
  }

  // Auto-proceed: a short look at the won chamber (or the Checkpoint),
  // shorter at a faster speed, then on. A wipe and the results stop it.
  let autoTimer = null;
  function autoNext(){
    clearTimeout(autoTimer);
    if(!state.autoProceed || !run) return;
    const r = run, wait = (ms) => ms / Math.max(1, state.speed);
    if(r.phase === 'await') autoTimer = setTimeout(() => { if(run === r && r.phase === 'await' && state.autoProceed) proceed(); }, wait(900));
    else if(r.phase === 'checkpoint') autoTimer = setTimeout(() => { const b = $('dg-cp-continue'); if(run === r && r.phase === 'checkpoint' && state.autoProceed && b && !b.disabled) b.click(); }, wait(1800));
  }

  function proceed(){
    if(!run || run.phase !== 'await') return;
    const d = run.data;
    const enc = d.encounters[run.enc];
    $('dg-proceed').hidden = true;
    if(run.enc === d.encounters.length - 1){
      run.phase = 'complete';
      renderHeader();
      showComplete();
      return;
    }
    if(enc.checkpoint){
      run.phase = 'checkpoint';
      renderHeader();
      showCheckpoint(enc);
      return;
    }
    run.enc++;
    beginEncounter();
  }

  // ---------- panels ----------
  function showPanel(html){
    const layer = $('dg-panel-layer');
    layer.innerHTML = html;
    layer.hidden = false;
    return layer;
  }
  function hidePanel(){
    const layer = $('dg-panel-layer');
    if(layer){ layer.hidden = true; layer.innerHTML = ''; }
  }

  function showAbility(ab, mode, onClose){
    if(!ab) return;
    const layer = showPanel(`
      <div class="dg-ability-panel" role="dialog" aria-modal="true" aria-labelledby="dg-ability-title">
        ${abilityChip(ab, 56)}
        <p class="dg-ability-eyebrow">${mode === 'triggered' ? 'ABILITY TRIGGERED' : 'ENEMY ABILITY'}</p>
        <h3 class="dg-ability-title" id="dg-ability-title">${esc(ab.title)}</h3>
        <p class="dg-ability-body">${esc(ab.body)}</p>
        <label class="dg-ability-toggle"><span>SHOW ABILITY POPUPS</span>
          <input type="checkbox" id="dg-popups-toggle"${state.showPopups ? ' checked' : ''}></label>
        <button type="button" class="dg-btn" id="dg-ability-back">${mode === 'triggered' ? 'CONTINUE' : 'BACK'}</button>
      </div>`);
    $('dg-popups-toggle').addEventListener('change', (e) => { state.showPopups = e.target.checked; saveState(); });
    const back = $('dg-ability-back');
    back.focus();
    back.addEventListener('click', () => {
      clearTimeout(back.autoTimer);
      hidePanel();
      if(onClose) onClose();
    });
    // (with Auto-proceed a triggered ability's popup goes on by itself too)
    if(mode === 'triggered' && state.autoProceed) back.autoTimer = setTimeout(() => { if(back.isConnected && state.autoProceed) back.click(); }, 1600 / Math.max(1, state.speed));
    return layer;
  }

  function memberName(slotIndex){
    const k = run.data.kits.find((x) => x.slotIndex === slotIndex);
    return k ? k.name : `Kit ${slotIndex + 1}`;
  }
  function memberLabel(slotIndex){
    const labels = run.data.result.labels || [];
    return labels[slotIndex] || '';
  }

  function showCheckpoint(enc){
    const next = run.data.encounters[run.enc + 1];
    const nextLabel = next ? `${encLabel(next)} · CHAMBER ${run.enc + 2}` : '';
    const rows = enc.checkpoint.map((m) => {
      const before = Math.max(0, m.before);
      const after = m.after;
      const b = m.maxHealth > 0 ? before / m.maxHealth : 0;
      const a = m.maxHealth > 0 ? after / m.maxHealth : 0;
      const tag = m.wasDead ? 'REVIVED' : (before >= m.maxHealth ? 'FULL' : 'HEALED');
      const gainColor = m.wasDead ? '#A78BFA' : '#4ADE80';
      return `<div class="dg-cp-row">
        <div class="dg-cp-top">
          <div class="dg-cp-namecol"><span class="dg-cp-name">${esc(memberName(m.slotIndex).toUpperCase())}</span>
            <span class="dg-cp-arch">${esc(memberLabel(m.slotIndex))}</span></div>
          <span class="dg-cp-tag" style="border-color:${gainColor};color:${gainColor}">${tag}</span>
        </div>
        <div class="dg-cp-track">
          <div class="dg-cp-gain" style="width:${(a * 100).toFixed(1)}%;background:${gainColor}"></div>
          <div class="dg-cp-fill" style="width:${(b * 100).toFixed(1)}%;background:${hpColor(b)}"></div>
        </div>
        <div class="dg-cp-bottom"><span class="dg-cp-hp">${m.wasDead ? 'DOWN' : compact(before)}<span class="dg-cp-arrow">  →  </span><span class="dg-cp-after">${compact(after)}</span><span class="dg-cp-max"> / ${compact(m.maxHealth)}</span></span>
          <span class="dg-cp-gaintext" style="color:${gainColor}">+${compact(after - before)}</span></div>
      </div>`;
    }).join('');
    showPanel(`
      <div class="dg-cp" role="dialog" aria-modal="true" aria-labelledby="dg-cp-title">
        <div class="dg-cp-hero">
          <p class="dg-cp-eyebrow">BOSS DEFEATED</p>
          <h3 class="dg-cp-title" id="dg-cp-title">CHECKPOINT</h3>
          <p class="dg-cp-flavor">The crypt falls silent. Catch your breath — this is the only rest until the next boss.</p>
          <div class="dg-cp-rules">
            <span class="dg-cp-rule" style="border-color:#4ADE80;color:#4ADE80">+${Math.round(meta.checkpointHealPct * 100)}% HP</span>
            <span class="dg-cp-rule" style="border-color:#A78BFA;color:#A78BFA">FALLEN REVIVE AT ${Math.round(meta.checkpointRevivePct * 100)}%</span>
          </div>
        </div>
        <div class="dg-cp-list">${rows}</div>
        <div class="dg-cp-footer">
          ${nextLabel ? `<p class="dg-cp-next">NEXT · ${esc(nextLabel)}</p>` : ''}
          <button type="button" class="dg-btn dg-btn-big" id="dg-cp-continue">CONTINUE THE DESCENT</button>
        </div>
      </div>`);
    const btn = $('dg-cp-continue');
    btn.focus();
    btn.addEventListener('click', () => {
      btn.disabled = true; btn.textContent = 'DESCENDING…';
      hidePanel();
      run.enc++;
      beginEncounter();
    });
    autoNext();
  }

  function showArenaEnd(){
    const d = run.data, r = d.result || {};
    showPanel(`
      <div class="dg-end-panel" role="dialog" aria-modal="true">
        <h3 class="dg-end-title"${r.victory ? '' : ' style="color:#f87171"'}>${r.victory ? 'VICTORY' : 'DEFEAT'} ${esc(scoreText(d))}</h3>
        <p class="dg-end-body">Arena 3v3${d.opponentName ? ' vs ' + esc(d.opponentName) : ''} · ${r.rounds || 0} rounds${r.timedOut ? ' (time ran out)' : ''}</p>
        <p class="dg-end-body">${r.victory ? (r.score && r.score.you === 3 ? 'All three of your kits standing - a 3:0, the most LP.' : 'Won with a kit down - a 2:1.') : 'Their team won this one - fights differ from seed to seed; run it again to see more.'}</p>
        <button type="button" class="dg-btn" id="dg-end-again">FIGHT AGAIN</button>
        <button type="button" class="dg-btn dg-btn-secondary" id="dg-end-review">REVIEW FIGHT</button>
        <button type="button" class="dg-btn dg-btn-secondary" id="dg-end-leave">CLOSE</button>
      </div>`);
    const again = $('dg-end-again');
    again.addEventListener('click', () => { const fn = arenaOpts.again; closeRun(); if(typeof fn === 'function') fn(); });
    $('dg-end-review').addEventListener('click', () => openReview(0));
    $('dg-end-leave').addEventListener('click', closeRun);
    again.focus();
  }

  function showWiped(){
    showPanel(`
      <div class="dg-end-panel" role="dialog" aria-modal="true">
        <h3 class="dg-end-title">PARTY DEFEATED</h3>
        <p class="dg-end-body">Your whole party has fallen — the run is over.</p>
        <p class="dg-end-body">Cleared ${run.data.result.encountersCleared} / ${run.data.dungeon.encounterCount} chambers at +${run.data.dungeon.level}.</p>
        <button type="button" class="dg-btn" id="dg-end-again">RUN AGAIN</button>
        <button type="button" class="dg-btn dg-btn-secondary" id="dg-end-review">REVIEW RUN</button>
        ${run.data.dungeon.level > 1 ? `<button type="button" class="dg-btn dg-btn-secondary" id="dg-end-lower">LOWER TO +${run.data.dungeon.level - 1}</button>` : ''}
        <button type="button" class="dg-btn dg-btn-secondary" id="dg-end-leave">LEAVE DUNGEON</button>
      </div>`);
    bindEnd();
  }

  function showComplete(){
    const r = run.data.result;
    const lvl = run.data.dungeon.level;
    showPanel(`
      <div class="dg-end-panel" role="dialog" aria-modal="true">
        <h3 class="dg-end-title">DUNGEON COMPLETE</h3>
        <p class="dg-end-body">${esc(run.data.dungeon.name)} +${lvl} · Avg HP: ${Number(r.avgHpPct).toFixed(1)}%</p>
        <button type="button" class="dg-btn" id="dg-end-up">INCREASE TO +${lvl + 1}</button>
        <button type="button" class="dg-btn dg-btn-secondary" id="dg-end-again">RUN AGAIN</button>
        <button type="button" class="dg-btn dg-btn-secondary" id="dg-end-review">REVIEW RUN</button>
        <button type="button" class="dg-btn dg-btn-secondary" id="dg-end-leave">BACK TO DUNGEONS</button>
      </div>`);
    bindEnd();
  }

  function bindEnd(){
    const again = $('dg-end-again');
    const up = $('dg-end-up');
    const lower = $('dg-end-lower');
    const leave = $('dg-end-leave');
    const review = $('dg-end-review');
    if(review) review.addEventListener('click', () => openReview(null));
    if(again) again.addEventListener('click', () => { closeRun(); enterDungeon(); });
    if(up) up.addEventListener('click', () => { setLevel(state.level + 1); closeRun(); enterDungeon(); });
    if(lower) lower.addEventListener('click', () => { setLevel(state.level - 1); closeRun(); enterDungeon(); });
    if(leave) leave.addEventListener('click', closeRun);
    (up || again).focus();
  }

  function setLevel(v){
    state.level = Math.max(1, Math.min(999, v));
    saveState();
    renderDungeonEnemy();
  }

  // ---------- wiring ----------
  const enterBtn = $('battle-sims-dungeon-enter-btn');
  const lvlDown = $('dg-level-down');
  const lvlUp = $('dg-level-up');
  if(enterBtn) enterBtn.addEventListener('click', enterDungeon);
  const instantBox = $('dg-instant');
  if(instantBox){
    instantBox.checked = state.instant !== false;
    instantBox.addEventListener('change', () => { state.instant = instantBox.checked; saveState(); });
  }
  if(lvlDown) lvlDown.addEventListener('click', () => setLevel(state.level - 1));
  if(lvlUp) lvlUp.addEventListener('click', () => setLevel(state.level + 1));
  const pick = $('dg-pick');
  if(pick) pick.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dungeon]');
    if(!b || b.dataset.dungeon === state.dungeonId) return;
    if(run) closeRun();
    state.dungeonId = b.dataset.dungeon;
    saveState();
    renderDungeonEnemy();
  });
  // Another mode's fight takes the Log panel back.
  ['battle-sims-fight-depth-btn', 'battle-sims-fight-dummy-btn', 'battle-sims-fight-pvp-btn', 'battle-sims-benchmark-btn',
   'battle-sims-mode-depth-btn', 'battle-sims-mode-dummy-btn', 'battle-sims-mode-pvp-btn'].forEach((id) => {
    const b = $(id);
    if(b) b.addEventListener('click', () => { if(run || (inline && !inline.stage.hidden)) closeRun(); }, true);
  });
  // The Current Equipment kit follows the rune picked in Equipment.
  document.addEventListener('jb:dungeon-rune', renderKits);
  // A PvP / Dungeon lineup in the Equipment tab fills the whole party
  // (it used to stay on "Current Equipment" = only the kit on screen),
  // unless the party was picked by hand; loading a lineup build in
  // Equipment takes the party over again. With the lineup closed the
  // party goes back to Current Equipment.
  function followEquipmentLineup(force){
    if(run || (inline && !inline.stage.hidden)) return;
    if(force === true) state.manual = false;
    if(state.manual) return;
    const auto = force === true || state.kits.every((k) => !k.source || k.source === 'current' || /^lineup#\d$/.test(k.source));
    if(!auto) return;
    const on = typeof window.__isLineupMode === 'function' && window.__isLineupMode() && !(typeof window.__getLineupKind === 'function' && ['raid', 'map'].includes(window.__getLineupKind())) && equipmentLineupFilled() > 0;
    const before = state.kits.map((k) => k.source || '').join('|');
    if(on) fillPartyFromEquipmentLineup();
    else if(state.kits.some((k) => /^lineup#/.test(k.source || ''))) state.kits.forEach((k, i) => { k.source = i === 0 ? 'current' : ''; k.label = ''; });
    if(state.kits.map((k) => k.source || '').join('|') === before) return;
    saveState();
    renderKits();
  }
  document.addEventListener('jb:lineup-change', () => followEquipmentLineup());
  document.addEventListener('jb:lineup-loaded', () => followEquipmentLineup(true));
  renderKits();
  followEquipmentLineup();
  loadMeta();
})();
