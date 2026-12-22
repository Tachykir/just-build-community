  // =========================================================
  // PET (Equipment tab) - pet / rarity / level / item carry.
  // Feeds Battle Simulations (see 16-battle-sims-enemy.js ->
  // window.__getBattlePet()). All pet data (roster, family perks, caps,
  // carry rules) comes from the ORIGINAL game data exposed by
  // GET /api/battle-sim/meta.
  //
  // Pet and Item Carry are chosen from a searchable picker modal
  // (#pet-picker-overlay) styled like the equip-item picker. Pet icons:
  // /icons/pets/<speciesId>.png.
  //
  // Game rules mirrored in the UI (the server enforces them again):
  //  - perk value = (min + (max-min) * (level-1)/49) * rarityMult
  //  - mastery unlocks at level 50
  //  - item carry unlocks at level 25 and Rare+ pet rarity; any Legendary
  //    effect from the catalog can be carried; only the EFFECT counts
  //    (no stats), at a strength that depends on pet rarity.
  // =========================================================
  (function(){
    const PET_STORAGE_KEY = 'justbuild_pet';
    const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];
    const PET_ICON = (id) => `/icons/pets/${encodeURIComponent(id)}.png`;

    const petBtn = document.getElementById('pet-pick-btn');
    const petIconEl = document.getElementById('pet-pick-icon');
    const petNameEl = document.getElementById('pet-pick-name');
    const petSubEl = document.getElementById('pet-pick-sub');
    const raritySel = document.getElementById('pet-rarity-select');
    const levelInput = document.getElementById('pet-level-input');
    const carryBtn = document.getElementById('pet-carry-btn');
    const carryIconEl = document.getElementById('pet-carry-icon');
    const carryNameEl = document.getElementById('pet-carry-name');
    const carrySubEl = document.getElementById('pet-carry-sub');
    const perkLine = document.getElementById('pet-summary-perk');
    const masteryLine = document.getElementById('pet-summary-mastery');
    const carryLine = document.getElementById('pet-summary-carry');

    const overlay = document.getElementById('pet-picker-overlay');
    const pickerTitle = document.getElementById('pet-picker-title');
    const pickerHint = document.getElementById('pet-picker-hint');
    const pickerSearch = document.getElementById('pet-picker-search');
    const pickerList = document.getElementById('pet-picker-list');
    const pickerClose = document.getElementById('pet-picker-close');
    if(!petBtn || !overlay) return;

    let meta = null;
    let pickerMode = null; // 'pet' | 'carry'
    // The saved pet is part of the unsaved build: it only comes back when
    // the "restore your unsaved build" banner is answered Yes (see
    // showUnsavedBuildNotice in 09-app-init.js), like the items.
    const storedPet = loadPet();
    const state = { speciesId: '', rarity: 'common', level: 1, carryItem: null };

    if(!window.__battleSimMetaPromise){
      window.__battleSimMetaPromise = fetch('/api/battle-sim/meta')
        .then(res => res.ok ? res.json() : null)
        .then(m => { window.__battleSimMetaCache = m; return m; })
        .catch(() => null);
    }

    function loadPet(){
      try{
        const raw = JSON.parse(localStorage.getItem(PET_STORAGE_KEY) || 'null');
        if(raw && typeof raw === 'object'){
          // older versions stored a full item for carry - keep the effect only
          if(raw.carryItem && raw.carryItem.effectName){
            raw.carryItem = { name: raw.carryItem.name, type: raw.carryItem.type, rarity: 'Legendary', rarityKey: 'legendary',
              effectName: raw.carryItem.effectName, affixes: [], affixValues: [] };
          } else raw.carryItem = null;
          delete raw.carryItemId;
          return raw;
        }
      } catch(e){ /* ignore */ }
      return { speciesId: '', rarity: 'common', level: 1, carryItem: null };
    }
    function savePet(){
      try{ localStorage.setItem(PET_STORAGE_KEY, JSON.stringify(state)); } catch(e){ /* storage unavailable */ }
      // The PvP / Dungeon kit tabs re-check the pet-carried effect.
      document.dispatchEvent(new CustomEvent('jb:pet-change'));
    }

    function esc(s){
      const d = document.createElement('div');
      d.textContent = s == null ? '' : String(s);
      return d.innerHTML;
    }
    const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

    function speciesById(id){
      return meta && meta.pets.species.find(s => s.id === id);
    }
    function familyOf(sp){
      return sp && meta ? meta.pets.families[sp.familyId] : null;
    }

    function carryUnlocked(){
      if(!meta || !state.speciesId) return false;
      const c = meta.pets.carry;
      return (Number(state.level) || 1) >= c.unlockLevel
        && RARITY_ORDER.indexOf(state.rarity) >= RARITY_ORDER.indexOf(c.minRarity);
    }

    function perkValue(fam, rarity, level){
      const max = meta.pets.maxLevel;
      const lf = (Math.max(1, Math.min(max, Math.floor(level))) - 1) / (max - 1);
      return (fam.minValue + (fam.maxValue - fam.minValue) * lf) * (meta.pets.rarityMult[rarity] || 0);
    }
    function perkText(fam, rarity, level){
      const v = perkValue(fam, rarity, level);
      const shown = fam.passiveType === 'crit_damage' ? v : v * 100;
      return `${fam.passiveLabel} +${shown.toFixed(1)}%`;
    }

    // Legendary effects from the item catalog (one entry per effect).
    function legendaryEffects(){
      const out = [];
      const seen = new Set();
      const list = (typeof LEGEND_MYTHIC_CATALOG !== 'undefined' && Array.isArray(LEGEND_MYTHIC_CATALOG)) ? LEGEND_MYTHIC_CATALOG : [];
      // (not the Cursed / Ancient / Fused variants: game 1.0.11 lets no pet carry them)
      list.filter(it => it.rarity === 'Legendary' && it.effect && (typeof petCanCarryItem !== 'function' || petCanCarryItem(it.name)))
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach(it => {
          const key = it.name + '|' + it.effect;
          if(seen.has(key)) return;
          seen.add(key);
          const desc = typeof getEffectDescription === 'function' ? getEffectDescription(it.name) : null;
          out.push({ name: it.name, type: it.type, effect: it.effect, element: it.element || '', desc });
        });
      return out;
    }

    // Effect-only item handed to the simulator (no affixes/stats).
    function carryItemFromCatalog(entry){
      return {
        name: entry.name,
        type: entry.type,
        rarity: 'Legendary',
        rarityKey: 'legendary',
        effectName: entry.effect,
        affixes: [],
        affixValues: []
      };
    }

    // ---------- panel rendering ----------
    function renderPanel(){
      const sp = speciesById(state.speciesId);
      const fam = familyOf(sp);
      if(sp && fam){
        petIconEl.style.backgroundImage = `url('${PET_ICON(sp.id)}')`;
        petIconEl.classList.add('has-icon');
        petNameEl.textContent = sp.name;
        petSubEl.textContent = (sp.tier ? `T${sp.tier} · ` : '') + fam.name; // (Season 2 pets have no tier)
        petBtn.setAttribute('data-family', fam.id);
      } else {
        petIconEl.style.backgroundImage = '';
        petIconEl.classList.remove('has-icon');
        petNameEl.textContent = meta ? 'Choose a pet…' : 'Pet data unavailable';
        petSubEl.textContent = 'Family bonus applies in Battle Simulations';
        petBtn.removeAttribute('data-family');
      }
      petBtn.disabled = !meta;

      const unlocked = carryUnlocked();
      carryBtn.disabled = !unlocked;
      const ci = state.carryItem;
      const iconSrc = ci && typeof ITEM_ICONS !== 'undefined' ? ITEM_ICONS[ci.type] : null;
      if(ci && iconSrc){
        carryIconEl.style.webkitMaskImage = `url('${iconSrc}')`;
        carryIconEl.style.maskImage = `url('${iconSrc}')`;
        carryIconEl.classList.add('has-icon');
      } else {
        carryIconEl.style.webkitMaskImage = '';
        carryIconEl.style.maskImage = '';
        carryIconEl.classList.remove('has-icon');
      }
      carryNameEl.textContent = ci ? ci.name : 'Nothing carried';
      carrySubEl.textContent = ci ? ci.effectName : (unlocked ? 'Any Legendary effect - no stats' : 'Locked');
      carryBtn.classList.toggle('is-set', !!ci);

      renderSummary();
    }

    function renderSummary(){
      if(!meta){
        perkLine.textContent = 'Pet data unavailable (battle simulator offline).';
        masteryLine.textContent = '';
        carryLine.textContent = '';
        return;
      }
      const sp = speciesById(state.speciesId);
      const fam = familyOf(sp);
      if(!fam){
        perkLine.textContent = 'No pet selected - pets add their family bonus to Battle Simulations.';
        masteryLine.textContent = '';
        carryLine.textContent = '';
        return;
      }
      const capNote = fam.cap !== undefined ? ` (cap ${fam.passiveType === 'crit_damage' ? fam.cap : Math.round(fam.cap * 100)}%)` : '';
      const economy = fam.domain === 'economy' ? ' - economy perk, no effect in combat' : '';
      perkLine.textContent = `${fam.name}: ${perkText(fam, state.rarity, Number(state.level) || 1)}${capNote}${economy}`;
      const lvl = Number(state.level) || 1;
      if(fam.mastery){
        masteryLine.textContent = lvl >= meta.pets.maxLevel
          ? `Mastery active - ${fam.mastery.name}: ${fam.mastery.description}`
          : `Mastery at level ${meta.pets.maxLevel}: ${fam.mastery.name}`;
      } else masteryLine.textContent = '';
      const c = meta.pets.carry;
      if(!carryUnlocked()){
        carryLine.textContent = `Item Carry unlocks at level ${c.unlockLevel} with ${cap(c.minRarity)}+ rarity.`;
      } else {
        const strength = Math.round((c.strengthByRarity[state.rarity] || 0) * 100);
        const blocked = state.carryItem && typeof petCanCarryItem === 'function' && !petCanCarryItem(state.carryItem.name);
        carryLine.textContent = blocked
          ? `${state.carryItem.name}: pets can't carry Cursed, Ancient or Fused items - no effect.`
          : state.carryItem
          ? `Carrying ${state.carryItem.name}: ${state.carryItem.effectName} at ${strength}% strength (effect only, no stats).`
          : `Item Carry: any Legendary effect at ${strength}% strength (effect only, no stats; not Cursed, Ancient or Fused).`;
      }
    }

    // ---------- picker ----------
    function openPicker(mode){
      pickerMode = mode;
      pickerSearch.value = '';
      if(mode === 'pet'){
        pickerTitle.textContent = 'Choose Pet';
        pickerSearch.placeholder = 'Search pets, families, bonuses...';
      } else {
        const strength = meta ? Math.round((meta.pets.carry.strengthByRarity[state.rarity] || 0) * 100) : 0;
        pickerTitle.textContent = 'Item Carry';
        pickerSearch.placeholder = 'Search items, effects, types...';
        pickerHint.textContent = `Legendary effects your pet can carry - effect only, no stats, at ${strength}% strength.`;
      }
      renderPicker();
      overlay.classList.add('open');
      // don't pop the keyboard on phones
      if(window.matchMedia && window.matchMedia('(hover: hover)').matches){
        setTimeout(() => pickerSearch.focus(), 50);
      }
    }
    function closePicker(){
      overlay.classList.remove('open');
      pickerMode = null;
    }

    function matches(q, parts){
      if(!q) return true;
      const hay = parts.filter(Boolean).join(' ').toLowerCase();
      return q.split(/\s+/).every(tok => hay.includes(tok));
    }

    function renderPicker(){
      const q = pickerSearch.value.trim().toLowerCase();
      pickerList.innerHTML = '';
      let count = 0;

      if(pickerMode === 'pet'){
        const lvl = Number(state.level) || 1;
        Object.values(meta.pets.families).forEach(fam => {
          const rows = meta.pets.species
            .filter(s => s.familyId === fam.id)
            .sort((a, b) => (a.tier || 0) - (b.tier || 0) || a.name.localeCompare(b.name))
            .filter(s => matches(q, [s.name, fam.name, fam.passiveLabel, fam.identity, fam.mastery && fam.mastery.name, fam.domain === 'economy' ? 'economy' : 'combat', s.tier ? 't' + s.tier : '']));
          if(!rows.length) return;
          const head = document.createElement('div');
          head.className = 'pet-picker-group';
          head.setAttribute('data-family', fam.id);
          head.innerHTML = `<span class="pet-picker-group-name">${esc(fam.name)}</span>
            <span class="pet-picker-group-perk">${esc(perkText(fam, state.rarity, lvl))}${fam.domain === 'economy' ? ' · no combat bonus' : ''}${fam.mastery ? ` · Mastery: ${esc(fam.mastery.name)}` : ''}</span>`;
          pickerList.appendChild(head);
          rows.forEach(s => {
            const row = document.createElement('div');
            row.className = 'built-item-row pet-picker-row';
            row.setAttribute('data-family', fam.id);
            row.setAttribute('role', 'button');
            row.tabIndex = 0;
            if(s.id === state.speciesId) row.classList.add('is-current');
            row.innerHTML = `
              <span class="pet-picker-icon" style="background-image:url('${PET_ICON(s.id)}')"></span>
              <div class="built-item-info">
                <span class="built-item-name">${esc(s.name)}</span>
                <span class="built-item-effect">${s.tier ? `T${s.tier} · ` : ''}${esc(fam.passiveLabel)}</span>
              </div>`;
            const choose = () => {
              state.speciesId = s.id;
              savePet(); renderPanel(); closePicker();
            };
            row.addEventListener('click', choose);
            row.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); choose(); } });
            pickerList.appendChild(row);
            count++;
          });
        });
        pickerHint.textContent = q ? `${count} pet${count === 1 ? '' : 's'} found` : 'Grouped by family - bonus shown for the selected rarity and level.';
        if(state.speciesId){
          pickerList.appendChild(clearRow('Remove pet', () => {
            state.speciesId = '';
            state.carryItem = null;
            savePet(); renderPanel(); closePicker();
          }));
        }
      } else {
        legendaryEffects()
          .filter(e => matches(q, [e.name, e.effect, e.type, e.element, e.desc && e.desc.summary, e.desc && e.desc.mechanics]))
          .forEach(e => {
            const row = document.createElement('div');
            row.className = 'built-item-row pet-carry-row';
            row.setAttribute('data-rarity', 'legendary');
            row.setAttribute('role', 'button');
            row.tabIndex = 0;
            if(state.carryItem && state.carryItem.name === e.name && state.carryItem.effectName === e.effect) row.classList.add('is-current');
            const iconSrc = typeof ITEM_ICONS !== 'undefined' ? ITEM_ICONS[e.type] : null;
            row.innerHTML = `
              ${iconSrc ? `<span class="built-item-icon" style="-webkit-mask-image:url('${iconSrc}');mask-image:url('${iconSrc}');"></span>` : ''}
              <div class="built-item-info">
                <span class="built-item-name">${esc(e.name)}</span>
                <span class="built-item-effect">${esc(e.effect)} · ${esc(e.type)}</span>
                ${e.desc && e.desc.summary ? `<span class="pet-carry-desc">${esc(e.desc.summary)}</span>` : ''}
              </div>`;
            const choose = () => {
              state.carryItem = carryItemFromCatalog(e);
              savePet(); renderPanel(); closePicker();
            };
            row.addEventListener('click', choose);
            row.addEventListener('keydown', ev => { if(ev.key === 'Enter' || ev.key === ' '){ ev.preventDefault(); choose(); } });
            pickerList.appendChild(row);
            count++;
          });
        if(q) pickerHint.textContent = `${count} effect${count === 1 ? '' : 's'} found`;
        if(state.carryItem){
          pickerList.appendChild(clearRow('Carry nothing', () => {
            state.carryItem = null;
            savePet(); renderPanel(); closePicker();
          }));
        }
      }

      if(!count){
        const empty = document.createElement('div');
        empty.className = 'items-list-empty';
        empty.textContent = 'Nothing matches your search.';
        pickerList.insertBefore(empty, pickerList.firstChild);
      }
    }

    function clearRow(label, onClick){
      const row = document.createElement('div');
      row.className = 'built-item-row';
      row.style.cursor = 'pointer';
      row.innerHTML = `<div class="built-item-info"><span class="built-item-name" style="color:var(--text-dim);">${esc(label)}</span></div>`;
      row.addEventListener('click', onClick);
      return row;
    }

    // ---------- events ----------
    petBtn.addEventListener('click', () => { if(meta) openPicker('pet'); });
    carryBtn.addEventListener('click', () => { if(meta && carryUnlocked()) openPicker('carry'); });
    pickerSearch.addEventListener('input', renderPicker);
    pickerClose.addEventListener('click', closePicker);
    overlay.addEventListener('click', e => { if(e.target === overlay) closePicker(); });
    document.addEventListener('keydown', e => { if(e.key === 'Escape' && overlay.classList.contains('open')) closePicker(); });

    raritySel.addEventListener('change', () => {
      state.rarity = raritySel.value;
      savePet(); renderPanel();
    });
    levelInput.addEventListener('input', () => {
      state.level = Math.max(1, Math.min(50, parseInt(levelInput.value, 10) || 1));
      savePet(); renderPanel();
    });
    levelInput.addEventListener('blur', () => { levelInput.value = String(state.level || 1); });

    raritySel.value = RARITY_ORDER.includes(state.rarity) ? state.rarity : 'common';
    levelInput.value = String(state.level || 1);
    renderPanel();

    window.__battleSimMetaPromise.then(m => {
      meta = m;
      if(meta && state.speciesId && !speciesById(state.speciesId)) state.speciesId = '';
      renderPanel();
    });

    // ---- public hooks ----
    // Current pet for Battle Simulations (carried item = effect only).
    window.__getBattlePet = function(){
      if(!state.speciesId) return null;
      return {
        speciesId: state.speciesId,
        rarity: state.rarity,
        level: Number(state.level) || 1,
        carryItem: carryUnlocked() && state.carryItem ? state.carryItem : null
      };
    };
    // Snapshot for saving inside a build (11-local-builds.js).
    window.__getBattlePetSnapshot = function(){
      if(!state.speciesId) return null;
      return {
        speciesId: state.speciesId, rarity: state.rarity, level: Number(state.level) || 1,
        carryItem: state.carryItem ? JSON.parse(JSON.stringify(state.carryItem)) : null
      };
    };
    // Restore from a saved build (null/undefined clears the pet).
    window.__setBattlePet = function(pet){
      state.speciesId = pet && pet.speciesId ? pet.speciesId : '';
      state.rarity = pet && RARITY_ORDER.includes(pet.rarity) ? pet.rarity : 'common';
      state.level = pet ? Math.max(1, Math.min(50, parseInt(pet.level, 10) || 1)) : 1;
      // older snapshots carried a full item - keep only what matters
      state.carryItem = pet && pet.carryItem && pet.carryItem.effectName ? {
        name: pet.carryItem.name, type: pet.carryItem.type, rarity: 'Legendary', rarityKey: 'legendary',
        effectName: pet.carryItem.effectName, affixes: [], affixValues: []
      } : null;
      raritySel.value = state.rarity;
      levelInput.value = String(state.level);
      savePet(); renderPanel();
    };
    window.__restoreBattlePetFromStorage = function(){
      if(storedPet && storedPet.speciesId && !state.speciesId) window.__setBattlePet(storedPet);
    };
  })();
