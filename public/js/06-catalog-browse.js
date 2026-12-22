  // ---- CATALOG BROWSE LISTS: predefined Legendary / Mythic items ----
  // These render the LEGEND_MYTHIC_CATALOG (editable via Options -> Database)
  // into one list: Mythics first, then Legendaries, each under its heading.
  // Click an entry to open it in "Craft an Item" (see
  // openCraftPanelForCatalogItem below), locked and pre-filled the same way
  // as an edit, but with Quality left blank so the person fills it in
  // themselves before adding it to their build.
  const catalogSearchInput = document.getElementById('catalog-items-search');
  const catalogFilterEl = document.getElementById('catalog-items-filter');
  const catalogCountEl = document.getElementById('catalog-items-count');
  // '' (all), 'mythic' / 'legendary', or a variant family ('ancient' ...).
  let catalogFilter = '';
  // (variants not out on Live: only All / Legendary / Mythic)
  if(!LEGENDARY_VARIANTS_LIVE && catalogFilterEl) ['ancient', 'fused', 'cursed', 'capstone'].forEach(f => {
    const b = catalogFilterEl.querySelector(`[data-filter="${f}"]`);
    if(b) b.remove();
  });

  function openCraftPanelForCatalogItem(catalogItem, silent){
    cancelEdit(); // make sure we're not mid-edit of a built item

    // Legendary/Mythic catalog items are locked: name, type, rarity, affixes
    // and effect can't be changed. Only Reforge (which unlocks exactly one
    // affix slot) can alter anything about the item's identity. This must be
    // set BEFORE renderRarityState() below, since it decides which rarity
    // list is matched against - and therefore whether the effect fields and
    // Reforge checkbox get built into the DOM at all (same as item edit).
    isCatalogLockedCraft = true;

    nameInput.value = catalogItem.name;
    typeInput.value = catalogItem.type;
    rarityInput.value = catalogItem.rarity;

    renderAffixes();
    renderRarityState();

    // Fill in the catalog item's fixed affixes.
    const affixInputs = document.querySelectorAll('.craft-affix-input');
    (catalogItem.affixes || []).forEach((val, i) => {
      if(affixInputs[i]) affixInputs[i].value = val || '';
    });

    // Fill in the catalog item's Legendary/Mythic effect name + description,
    // pulled from the effect key and the glossary text - same as affixes.
    const effectNameEl = document.getElementById('craft-effect-name');
    const effectDescEl = document.getElementById('craft-effect-description');
    if(effectNameEl) effectNameEl.value = formatEffectName(catalogItem.effect);
    if(effectDescEl){ effectDescEl.value = composeEffectDescription(getEffectDescription(catalogItem.name)); autoGrowTextarea(effectDescEl); }

    craftStatsRow.classList.remove('stats-hidden');
    craftSubmitHint.textContent = '';

    setCraftIdentityLocked(true);
    wireReforgeCheckbox();

    if(typeof setDepthCustomEnabled === 'function') setDepthCustomEnabled(false);
    else syncCraftDepthFromYourDepth();
    // Quality is left blank here (rather than defaulted) so the person has
    // to type it in themselves - Affix values / Score stay blank too until
    // they do, since both are derived from Quality.
    qualityInput.value = '';
    if(typeof applyQualityToValues === 'function') applyQualityToValues();

    // "silent" skips the visual open (kept for callers that just want the
    // form filled without showing the panel). The normal click path below
    // always opens and focuses it so Quality can be filled in.
    if(silent) return;

    craftPanel.classList.add('open');
    craftPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    qualityInput.focus();
  }

  // Opens an imported single-item code in the craft panel, locked the same
  // way as a catalog item, pre-filled with everything the code carried
  // (stats, affixes, effect). Reforge behaves identically to catalog items.
  function openCraftPanelForImportedItem(item){
    cancelEdit(); // make sure we're not mid-edit of a built item

    // Only Legendary/Mythic items are locked (name, type, rarity, affixes,
    // effect) with Reforge available to swap one affix. Common/Rare/Epic
    // imports stay fully editable, same as a normal craft. This must be set
    // BEFORE renderRarityState() below - see openCraftPanelForCatalogItem.
    const rarityKey = (item.rarity || '').toLowerCase();
    const shouldLock = rarityKey === 'legendary' || rarityKey === 'mythic';
    isCatalogLockedCraft = shouldLock;

    nameInput.value = item.name || '';
    typeInput.value = item.type || '';
    rarityInput.value = item.rarity || '';


    // Restore "Exact item" mode BEFORE renderAffixes() so value fields come
    // out unlocked, matching how the item was originally scored.
    const exactItemCheckboxEl = document.getElementById('craft-exact-item');
    if(exactItemCheckboxEl) exactItemCheckboxEl.checked = !!item.exactItem;

    // Restore the Score "Exact" checkbox too - before renderAffixes()/
    // applyQualityToValues() below, so a manually-known Score isn't
    // clobbered by an auto-computed one while the form is being filled in.
    const scoreExactCheckboxEl = document.getElementById('craft-score-exact');
    if(scoreExactCheckboxEl){
      scoreExactCheckboxEl.checked = !!item.scoreExact;
      scoreInput.disabled = !scoreExactCheckboxEl.checked;
      scoreInput.placeholder = scoreExactCheckboxEl.checked ? 'exact value' : '25000';
    }

    renderAffixes();
    renderRarityState();

    const affixInputs = document.querySelectorAll('.craft-affix-input');
    (item.affixes || []).forEach((val, i) => {
      if(affixInputs[i]) affixInputs[i].value = val || '';
    });
    const affixValueInputs = document.querySelectorAll('.craft-affix-value-input');
    (item.affixValues || []).forEach((val, i) => {
      if(affixValueInputs[i]) affixValueInputs[i].value = val || '';
    });

    if(typeof setDepthCustomEnabled === 'function') setDepthCustomEnabled(!!item.depthCustom, item.depth);
    else syncCraftDepthFromYourDepth();
    qualityInput.value = item.quality || '';

    if(scoreExactCheckboxEl && scoreExactCheckboxEl.checked){
      scoreInput.value = item.score || '';
    } else if(exactItemCheckboxEl && exactItemCheckboxEl.checked && typeof applyQualityToValues === 'function'){
      applyQualityToValues();
    } else {
      scoreInput.value = item.score || '';
    }

    const effectNameEl = document.getElementById('craft-effect-name');
    const effectDescEl = document.getElementById('craft-effect-description');
    if(effectNameEl) effectNameEl.value = item.effectName || '';
    if(effectDescEl){ effectDescEl.value = item.effectDescription || ''; autoGrowTextarea(effectDescEl); }

    craftStatsRow.classList.remove('stats-hidden');
    craftSubmitHint.textContent = '';

    craftPanel.classList.add('open');
    craftPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    setCraftIdentityLocked(shouldLock);
    if(shouldLock){
      wireReforgeCheckbox();
    }

    depthInput.focus();
  }

  // Builds one lowercased blob of every searchable field on a catalog
  // (Legendary/Mythic) item - name, type, rarity, element, effect name +
  // description, and every affix - so the search box can match anywhere in
  // the item, not just its name.
  function catalogItemSearchText(it){
    if(!it) return '';
    const effectDesc = composeEffectDescription(getEffectDescription(it.name));
    const parts = [
      it.name, it.type, it.rarity, it.element,
      formatEffectName(it.effect), effectDesc,
      ...(it.affixes || [])
    ];
    // (a variant: its family and base item too)
    const variant = legendaryVariantOf(it.name);
    if(variant) parts.push(variant.family, variant.base);
    return parts.filter(Boolean).join(' ').toLowerCase();
  }

  // ---- CATALOG PREVIEW TOOLTIP: hover overlay for Mythic/Legendary catalog
  // rows. Same visual shell as the "Items in your build" slot-tooltip, but
  // shows the effect's glossary "Summary" (not the full mechanics text) and
  // a stat-name preview (no numeric values) instead of quality/score/rolled
  // amounts - these are catalog templates, not crafted items. ----
  const catalogTooltip = document.createElement('div');
  catalogTooltip.className = 'slot-tooltip catalog-preview-tooltip';
  catalogTooltip.innerHTML = `
    <div class="slot-tooltip-name"></div>
    <div class="slot-tooltip-type"></div>
    <div class="slot-tooltip-affixes catalog-preview-stats"></div>
    <div class="slot-tooltip-effect"></div>
    <div class="catalog-preview-summary-label">Summary</div>
    <div class="catalog-preview-summary"></div>
  `;
  document.body.appendChild(catalogTooltip);
  const catalogTooltipName = catalogTooltip.querySelector('.slot-tooltip-name');
  const catalogTooltipType = catalogTooltip.querySelector('.slot-tooltip-type');
  const catalogTooltipEffect = catalogTooltip.querySelector('.slot-tooltip-effect');
  const catalogTooltipSummaryLabel = catalogTooltip.querySelector('.catalog-preview-summary-label');
  const catalogTooltipSummary = catalogTooltip.querySelector('.catalog-preview-summary');
  const catalogTooltipStats = catalogTooltip.querySelector('.catalog-preview-stats');

  function positionCatalogTooltip(evt){
    const pad = 16;
    const rect = catalogTooltip.getBoundingClientRect();
    let x = evt.clientX + pad;
    let y = evt.clientY + pad;
    if(x + rect.width > window.innerWidth - 8) x = evt.clientX - rect.width - pad;
    if(y + rect.height > window.innerHeight - 8) y = evt.clientY - rect.height - pad;
    catalogTooltip.style.left = Math.max(8, x) + 'px';
    catalogTooltip.style.top = Math.max(8, y) + 'px';
  }

  // Stat-name preview (no numbers): fixed Health/Defense slots the item
  // type always carries, plus whichever rollable affix names have been
  // set on this catalog entry (via Options -> Database). Health only
  // gets skipped in the rollable loop when the type ALSO has a fixed
  // Health slot (so it isn't listed twice) - for types where Health is
  // just a normal rollable pick (not fixed), it's kept. Same for Defense.
  function catalogItemStatNames(it){
    const poolInfo = getAffixPoolInfo(it.type);
    const names = [];
    if(poolInfo.fixedHealth) names.push('Health');
    (it.affixes || []).forEach(name => {
      const v = (name || '').trim();
      if(!v) return;
      if(poolInfo.fixedHealth && v === 'Health') return;
      if(poolInfo.hasDefense && v === 'Defense') return;
      names.push(v);
    });
    if(poolInfo.hasDefense) names.push('Defense');
    return names;
  }

  function showCatalogTooltip(it, evt){
    if(!it) return;

    const rarityKey = (it.rarity || '').toLowerCase();
    const color = RARITY_SLOT_COLORS[rarityKey] || '';
    if(color) catalogTooltip.style.setProperty('--tooltip-color', color);
    else catalogTooltip.style.removeProperty('--tooltip-color');

    if(typeof variantNameHtml === 'function') catalogTooltipName.innerHTML = variantNameHtml(it.name || '');
    else catalogTooltipName.textContent = it.name || '';
    catalogTooltipType.innerHTML = escapeHtml(it.type || '') + variantBadgeHtml(it.name);

    const effectName = formatEffectName(it.effect);
    if(effectName){
      catalogTooltipEffect.textContent = effectName;
      catalogTooltipEffect.style.display = '';
    } else {
      catalogTooltipEffect.style.display = 'none';
    }

    const desc = getEffectDescription(it.name);
    const summary = ((desc && desc.summary) || '').trim();
    if(summary){
      catalogTooltipSummaryLabel.style.display = '';
      catalogTooltipSummary.style.display = '';
      catalogTooltipSummary.textContent = summary;
    } else {
      catalogTooltipSummaryLabel.style.display = 'none';
      catalogTooltipSummary.style.display = 'none';
    }

    catalogTooltipStats.innerHTML = '';
    catalogItemStatNames(it).forEach(name => {
      const row = document.createElement('div');
      row.className = 'slot-tooltip-affix';
      row.textContent = name;
      catalogTooltipStats.appendChild(row);
    });
    catalogTooltipStats.style.display = catalogTooltipStats.children.length ? '' : 'none';

    // Same twinkling sparkle effect as equipped slots / built-item cards,
    // sized to the tooltip's card-like scale.
    applySlotSparkles(catalogTooltip, rarityKey, true, TOOLTIP_SPARKLE_COUNTS);

    positionCatalogTooltip(evt);
    catalogTooltip.classList.add('visible');
  }

  function hideCatalogTooltip(){
    catalogTooltip.classList.remove('visible');
    clearSlotSparkles(catalogTooltip);
  }

  function catalogItemShown(it){
    if(!catalogFilter) return true;
    if(catalogFilter === 'mythic' || catalogFilter === 'legendary') return it.rarity.toLowerCase() === catalogFilter;
    const variant = legendaryVariantOf(it.name);
    return !!variant && variant.family === catalogFilter;
  }

  function catalogBrowseRow(it){
    const rarity = it.rarity;
    const row = document.createElement('div');
    row.className = 'built-item-row catalog-item-row';
    row.setAttribute('data-rarity', rarity.toLowerCase());
    row.title = 'Click to craft this item (fill in Quality)';

    const iconSrc = ITEM_ICONS[it.type];
    row.innerHTML = `
      ${iconSrc ? `<span class="built-item-icon" style="-webkit-mask-image:url('${iconSrc}');mask-image:url('${iconSrc}');"></span>` : ''}
      <div class="built-item-info">
        <span class="built-item-name">${typeof variantNameHtml === 'function' ? variantNameHtml(it.name) : escapeHtml(it.name)}</span>
        <span class="built-item-meta">${escapeHtml(it.type)}${variantBadgeHtml(it.name)}</span>
      </div>
    `;

    // Catalog rows are always Legendary or Mythic - same sparkle effect
    // as equipped slots and built item cards, sized down to card scale.
    applySlotSparkles(row, rarity.toLowerCase(), true);

    row.addEventListener('click', () => openCraftPanelForCatalogItem(it));
    attachTooltipTrigger(row, {
      show: (e) => showCatalogTooltip(it, e),
      hide: hideCatalogTooltip,
      position: (e) => positionCatalogTooltip(e)
    });
    return row;
  }

  function renderCatalogBrowseLists(){
    if(!catalogItemsList) return;
    // (several words: each anywhere in the item)
    const needle = (catalogSearchInput && catalogSearchInput.value || '').trim().toLowerCase();
    const items = LEGEND_MYTHIC_CATALOG
      .filter(catalogItemShown)
      .filter(it => { const text = catalogItemSearchText(it); return needle.split(/\s+/).every(word => text.includes(word)); });

    catalogItemsList.innerHTML = '';
    hideCatalogTooltip(); // (re)rendering can remove the row currently under the cursor

    const total = LEGEND_MYTHIC_CATALOG.length;
    if(catalogCountEl) catalogCountEl.textContent = !total ? '' : items.length === total ? `${total} items` : `${items.length} of ${total}`;

    if(!items.length){
      catalogItemsList.innerHTML = `<div class="items-list-empty">${needle || catalogFilter ? 'No items match your search.' : 'No items in the catalog yet.'}</div>`;
      return;
    }

    ['Mythic', 'Legendary'].forEach(rarity => {
      const group = items.filter(it => it.rarity === rarity).sort((a, b) => a.name.localeCompare(b.name));
      if(!group.length) return;
      const head = document.createElement('div');
      head.className = `catalog-group-head catalog-group-${rarity.toLowerCase()}`;
      head.innerHTML = `${rarity} <span>${group.length}</span>`;
      catalogItemsList.appendChild(head);
      group.forEach(it => catalogItemsList.appendChild(catalogBrowseRow(it)));
    });
  }

  if(catalogSearchInput) catalogSearchInput.addEventListener('input', renderCatalogBrowseLists);
  if(catalogFilterEl) catalogFilterEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-filter]');
    if(!btn) return;
    // (the active filter clicked again: back to all)
    catalogFilter = btn.classList.contains('active') ? '' : btn.dataset.filter;
    catalogFilterEl.querySelectorAll('button[data-filter]').forEach(b => b.classList.toggle('active', b.dataset.filter === catalogFilter));
    catalogItemsList.scrollTop = 0;
    renderCatalogBrowseLists();
  });

  // Renders once immediately (shows an empty state until the catalog
  // arrives) and again as soon as /api/catalog resolves.
  renderCatalogBrowseLists();
  registerCatalogReadyHook(renderCatalogBrowseLists);

  // Validates the craft form and builds the itemData object out of its
  // current fields. Returns null (after setting an error hint and
  // focusing the offending field) if something required is missing
  // shared by the main submit button and the "Add to Build" button
  // (which copies an "Other" item into the main build list without
  // otherwise submitting the form).
  // opts.silent: for the live "If equipped" preview - no hints, no
  // focus, no rewriting of the Quality field, just the item (or null).
  function collectCraftFormItemData(opts){
    const silent = !!(opts && opts.silent);
    const name = nameInput.value.trim();
    const type = matchFromList(ITEM_TYPES, typeInput.value);
    // Legendary/Mythic are excluded from the free-craft picker (SELECTABLE_RARITIES),
    // but a catalog-locked craft (double-clicked catalog entry, or editing an
    // existing Legendary/Mythic item) legitimately carries one of those rarities
    // in a disabled field - match against the full list in that case.
    const rarity = isCatalogLockedCraft
      ? matchFromList(RARITIES, rarityInput.value)
      : matchFromList(SELECTABLE_RARITIES, rarityInput.value);

    if(!type && silent) return null;
    if(!name && !silent){
      craftSubmitHint.textContent = 'Give the item a name first.';
      craftSubmitHint.className = 'craft-submit-hint';
      nameInput.focus();
      return null;
    }
    if(!type){
      craftSubmitHint.textContent = 'Pick a valid item type.';
      craftSubmitHint.className = 'craft-submit-hint';
      typeInput.focus();
      return null;
    }

    // Clamp Quality to 70%-105% here too, in case Add to Build is clicked
    // before the field loses focus (the blur handler is the usual path).
    // Must go through parseQualityNumber() (comma-aware) rather than a
    // bare parseFloat() - parseFloat("92,35") stops at the comma and
    // returns 92, silently dropping the decimals on submit even though
    // the blur handler itself preserves up to 2 decimal places.
    const qualityRaw = qualityInput.value.trim();
    if(!silent && qualityRaw !== '' && qualityRaw !== '%' && qualityRaw !== ','){
      const qualityNum = parseQualityNumber(qualityRaw);
      if(qualityNum !== null){
        const clamped = Math.min(Math.max(qualityNum, 70), 105);
        // Same comma-formatted, up-to-2-decimals display as the blur
        // handler, so a value like 92.3 -> "92,3%" not "92,30%".
        let display = clamped.toFixed(2).replace('.', ',');
        display = display.replace(/,00$/, '').replace(/(,\d)0$/, '$1');
        qualityInput.value = display + '%';
      }
    }

    if(!silent){
      craftSubmitHint.textContent = '';
      craftSubmitHint.className = 'craft-submit-hint';
    }

    const effectNameEl = document.getElementById('craft-effect-name');
    const effectDescEl = document.getElementById('craft-effect-description');
    const reforgeEl = document.getElementById('craft-reforge');
    const affixValues = Array.from(document.querySelectorAll('.craft-affix-input')).map(input => {
      // Fixed affix slots (Health / Defense) are rendered as a locked <div>,
      // not an <input>, so they carry their value in data-fixed-value
      // instead of .value.
      if(input.dataset && input.dataset.fixedValue !== undefined) return input.dataset.fixedValue;
      return (input.value || '').trim();
    });
    const affixValueAmounts = Array.from(document.querySelectorAll('.craft-affix-value-input')).map(input => (input.value || '').trim());

    const itemData = {
      name,
      type,
      rarity: rarity || '',
      rarityKey: rarity ? rarity.toLowerCase() : '',
      depth: depthInput.value.trim(),
      depthCustom: document.getElementById('craft-depth-custom') ? document.getElementById('craft-depth-custom').checked : false,
      quality: qualityInput.value.trim(),
      score: scoreInput.value.trim(),
      exactItem: document.getElementById('craft-exact-item') ? document.getElementById('craft-exact-item').checked : false,
      scoreExact: document.getElementById('craft-score-exact') ? document.getElementById('craft-score-exact').checked : false,
      affixes: affixValues,
      affixValues: affixValueAmounts,
      effectName: effectNameEl ? effectNameEl.value.trim() : '',
      effectDescription: effectDescEl ? effectDescEl.value.trim() : '',
      reforged: reforgeEl ? reforgeEl.checked : false,
      reforgedAffixIndex: (reforgeEl && reforgeEl.checked) ? reforgeAffixIndex : null,
      forged: !!(rarity && rarity.toLowerCase() === 'legendary' && document.getElementById('craft-forged') && document.getElementById('craft-forged').checked),
      // values/score computed with the game formulas (02a-game-item-formulas.js)
      formulaVersion: GAME_ITEM_FORMULA_VERSION
    };

    // PvP variant: affixes + Score recomputed as if this item dropped at
    // depth 10000 (see computePvpAffixesAndScore in 02-craft-form.js),
    // stored alongside the normal values rather than replacing them.
    // Equipment's PvP switch (04-equipment-slots.js) reads these instead
    // of item.affixValues/item.score while it's on, and this item keeps
    // its normal numbers the rest of the time (build list, exports,
    // catalog browsing, etc all stay untouched).
    if(typeof computePvpAffixesAndScore === 'function'){
      const pvpVariant = computePvpAffixesAndScore(itemData);
      if(pvpVariant){
        itemData.pvpAffixValues = pvpVariant.pvpAffixValues;
        itemData.pvpScore = pvpVariant.pvpScore;
        itemData.pvpVersion = pvpVariant.pvpVersion;
      }
    }

    return itemData;
  }

  window.__collectCraftPreviewItem = () => collectCraftFormItemData({ silent: true });

  // "Stats if equipped": re-rendered while the Craft panel is open,
  // whenever the item in the form changes (typing, rolls, rerolls,
  // catalog picks - some of those set values without input events, so
  // a light poll compares the item instead of relying on events).
  (function(){
    const body = document.getElementById('craft-equip-preview-body');
    if(!body || typeof window.__renderEquipPreview !== 'function') return;
    let last = null;
    function update(force){
      if(!craftPanel.classList.contains('open')) return;
      let item = null;
      try{ item = collectCraftFormItemData({ silent: true }); } catch(e){ item = null; }
      const key = JSON.stringify(item) + '|' + editingItemId;
      if(!force && key === last) return;
      last = key;
      window.__renderEquipPreview(body, item, editingItemId);
    }
    setInterval(update, 500);
    craftPanel.addEventListener('input', () => update());
    craftPanel.addEventListener('change', () => update());
    new MutationObserver(() => update(true)).observe(craftPanel, { attributes: true, attributeFilter: ['class'] });
  })();

  craftSubmitBtn.addEventListener('click', () => {
    const itemData = collectCraftFormItemData();
    if(!itemData) return;

    if(editingItemId !== null){
      updateItem(editingItemId, itemData);
      cancelEdit();
    } else {
      addItemToBuildList(itemData);
    }

    resetCraftForm();

    craftPanel.classList.remove('open');
  });

  // ---- "Include all unique items" ----
  // Adds every Legendary / Mythic catalog item to "Items in your build"
  // at one Depth and Quality, each one through the same craft form path
  // as a single catalog pick (open locked, set Depth + Quality, collect,
  // add), so the numbers match an item added by hand.
  (function(){
    const btn = document.getElementById('include-uniques-btn');
    const panel = document.getElementById('include-uniques-panel');
    if(!btn || !panel) return;
    const depthEl = document.getElementById('include-uniques-depth');
    const qualityEl = document.getElementById('include-uniques-quality');
    const skipEl = document.getElementById('include-uniques-skip');
    const hint = document.getElementById('include-uniques-hint');
    const confirmBtn = document.getElementById('include-uniques-confirm');
    const say = (text, ok) => { hint.textContent = text; hint.style.color = ok ? '#3ddc6f' : (text ? '#ff6b6b' : ''); };

    btn.addEventListener('click', () => {
      const open = !panel.classList.contains('open');
      panel.classList.toggle('open', open);
      if(!open) return;
      depthEl.value = getYourDepthValue();
      const n = LEGEND_MYTHIC_CATALOG.length;
      confirmBtn.textContent = `Add ${n} item${n === 1 ? '' : 's'}`;
      say('');
      depthEl.focus();
    });
    document.getElementById('include-uniques-close').addEventListener('click', () => panel.classList.remove('open'));

    confirmBtn.addEventListener('click', () => {
      const depth = parseDepthValue(depthEl.value);
      if(!Number.isFinite(depth) || depth < 1){ say('Enter a Depth (1 or more).'); depthEl.focus(); return; }
      const q = parseQualityNumber(qualityEl.value);
      if(q === null || q < 70 || q > 105){ say('Enter a Quality from 70% to 105%.'); qualityEl.focus(); return; }

      const have = new Set();
      if(skipEl.checked) itemsRegistry.forEach(entry => { if(entry && entry.data && entry.data.name) have.add(entry.data.name.toLowerCase()); });
      const items = LEGEND_MYTHIC_CATALOG.filter(it => !have.has(String(it.name || '').toLowerCase()));
      if(!items.length){ say('Every unique item is already in your build.', true); return; }

      // Same Depth as "Your depth": the items follow it like a normal
      // pick; any other Depth is stored per item (Custom).
      const custom = String(depth) !== String(parseDepthValue(getYourDepthValue()));
      let added = 0;
      items.forEach(it => {
        openCraftPanelForCatalogItem(it, true);
        setDepthCustomEnabled(custom, String(depth));
        qualityInput.value = String(q).replace('.', ',') + '%';
        applyQualityToValues();
        const data = collectCraftFormItemData({ silent: true });
        if(data && data.name){ addItemToBuildList(data); added++; }
      });
      resetCraftForm();
      craftPanel.classList.remove('open');
      const skipped = LEGEND_MYTHIC_CATALOG.length - items.length;
      say(`Added ${added} item${added === 1 ? '' : 's'} at Depth ${depth}, ${String(q).replace('.', ',')}% Quality${skipped ? ` (${skipped} already in your build)` : ''}.`, true);
    });
  })();

  // "Add to Build" - only shown while editing an item opened from the
  // "Other" list (see openCraftPanelForEdit() in 05-build-import-export.js).
  // Copies the current form contents into "Items in your build" as a new,
  // independent entry - same as a fresh craft - without touching the
  // "Other" entry being edited, and without closing the panel, so the
  // person can still hit "Save Changes" or "Cancel" afterwards.
  const craftAddToBuildBtn = document.getElementById('craft-add-to-build');
  if(craftAddToBuildBtn){
    craftAddToBuildBtn.addEventListener('click', () => {
      const itemData = collectCraftFormItemData();
      if(!itemData) return;

      addItemToBuildList(itemData);

      craftSubmitHint.textContent = 'Added to your build.';
      craftSubmitHint.className = 'craft-submit-hint is-success';
    });
  }

