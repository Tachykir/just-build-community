  // ---- QUALITY TIERS ----
  function getQualityTier(numValue){
    if(numValue >= 100) return { label: 'God Roll', tier: 'godroll' };
    if(numValue >= 99)  return { label: 'Perfect',   tier: 'perfect' };
    if(numValue >= 95)  return { label: 'Excellent', tier: 'excellent' };
    if(numValue >= 90)  return { label: 'Good',      tier: 'good' };
    if(numValue >= 80)  return { label: 'Common',    tier: 'common' };
    if(numValue >= 70)  return { label: 'Broken',    tier: 'broken' };
    return null;
  }

  function buildQualityMeta(rawQuality){
    const raw = (rawQuality || '').trim();
    if(!raw) return '';

    const num = parseFloat(raw.replace('%', ''));
    if(isNaN(num)) return raw;

    const tier = getQualityTier(num);
    const display = raw.includes('%') ? raw : `${raw}%`;

    if(!tier) return display;

    return `<span class="quality-tag" data-tier="${tier.tier}">${display} · ${tier.label}</span>`;
  }

  function restoreBuildListEmptyStateIfNeeded(){
    if(!buildItemsList.querySelector('.built-item-row')){
      buildItemsList.innerHTML = '<div class="items-list-empty">No items yet - craft one to add it here.</div>';
    }
  }

  function restoreOtherListEmptyStateIfNeeded(){
    if(!otherItemsList.querySelector('.built-item-row')){
      otherItemsList.innerHTML = '<div class="items-list-empty">No items yet.</div>';
    }
  }

  function applyItemContentToRow(row, item){
    if(item.rarityKey) row.setAttribute('data-rarity', item.rarityKey);
    else row.removeAttribute('data-rarity');

    const iconSrc = ITEM_ICONS[item.type];
    const qualityMeta = buildQualityMeta(item.quality);
    // Power for the kit on screen, like the game's item card (51-build-power.js).
    const itemPower = typeof window.__itemPowerOf === 'function' ? window.__itemPowerOf(item) : null;
    const scoreMeta = itemPower !== null ? `Power ${itemPower.toLocaleString('en-US')}` : '';
    // Item names and effects are user data: they arrive in other
    // people's Community Builds and go straight into innerHTML below.
    const effectNameMeta = item.effectName ? escapeHtml(item.effectName) : '';
    // (reforged: the flag, or the reforged line's index - codes from the optimizer carry only that)
    const reforgedMeta = (item.reforged || (typeof item.reforgedAffixIndex === 'number' && item.reforgedAffixIndex >= 0)) ? `<span class="reforged-tag"><i class="reforge-anvil" aria-hidden="true"></i>Reforged</span>` : '';
    const forgedMeta = item.forged ? `<span class="reforged-tag forged-tag">Forged</span>` : '';
    const emptyAffixesMeta = itemHasEmptyRollableAffix(item) ? `<span class="no-affixes-tag">Empty Affixes</span>` : '';
    // Ancient / Fused / Cursed: the family tag (02b-legendary-variants.js).
    const variantMeta = typeof variantTagHtml === 'function' ? variantTagHtml(item.name) : '';

    row.innerHTML = `
      ${iconSrc ? `<span class="built-item-icon" style="-webkit-mask-image:url('${iconSrc}');mask-image:url('${iconSrc}');"></span>` : ''}
      <div class="built-item-info">
        <span class="built-item-name">${(() => { const shown = typeof window.itemDisplayName === 'function' ? window.itemDisplayName(item) : item.name; return typeof variantNameHtml === 'function' ? variantNameHtml(item.name, shown) : escapeHtml(shown); })()}</span>
        ${effectNameMeta ? `<span class="built-item-effect">${effectNameMeta}</span>` : ''}
        ${qualityMeta ? `<span class="built-item-meta">${qualityMeta}</span>` : ''}
        ${scoreMeta ? `<span class="built-item-score">${scoreMeta}</span>` : ''}
        ${variantMeta ? `<span class="built-item-meta">${variantMeta}</span>` : ''}
        ${forgedMeta ? `<span class="built-item-meta">${forgedMeta}</span>` : ''}
        ${reforgedMeta ? `<span class="built-item-meta">${reforgedMeta}</span>` : ''}
        ${emptyAffixesMeta ? `<span class="built-item-meta">${emptyAffixesMeta}</span>` : ''}
      </div>
      <button type="button" class="built-item-remove" aria-label="Remove item" title="Remove item">&times;</button>
    `;

    // Same twinkling sparkle effect as equipped Legendary/Mythic slots,
    // scattered across the card frame - sized down (`small`) to match the
    // item card's smaller frame (innerHTML above wiped any previous
    // sparkles, so this always (re)applies fresh ones after it).
    applySlotSparkles(row, (item.rarityKey || '').toLowerCase(), true);
    if(typeof window.__markEquippedItemRows === 'function') window.__markEquippedItemRows();
  }

  // Every row again once the items' Power is in (51-build-power.js).
  function refreshItemRowsPower(){
    itemsRegistry.forEach(entry => {
      if(entry && entry.mainRow && entry.data) applyItemContentToRow(entry.mainRow, entry.data);
    });
  }

  function createItemRow(id){
    const row = document.createElement('div');
    row.className = 'built-item-row';
    row.dataset.itemId = id;

    row.addEventListener('dblclick', () => openCraftPanelForEdit(id));
    attachTooltipTrigger(row, {
      show: (e) => showRowTooltip(row, e),
      hide: hideSlotTooltip,
      position: (e) => positionSlotTooltip(e)
    });

    return row;
  }

  function wireRemoveButton(row, id, listKey){
    const btn = row.querySelector('.built-item-remove');
    if(btn){
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if(listKey === 'other'){
          removeOtherItemRow(id);
        } else {
          removeItemRow(id, listKey);
        }
      });
      btn.addEventListener('dblclick', (e) => {
        e.stopPropagation();
      });
    }
  }

  // Removes an item from "Items in your build" only. Independent of Other.
  function removeItemRow(id, listKey){
    const entry = itemsRegistry.get(id);
    if(!entry) return;

    if(entry.mainRow){
      entry.mainRow.remove();
      entry.mainRow = null;
    }

    if(editingItemId === id) cancelEdit();

    itemsRegistry.delete(id);

    restoreBuildListEmptyStateIfNeeded();
    saveItemsToStorage();
  }

  // Removes an item from "Other" only - fully independent of "Items in
  // your build". Other items persist until removed here, regardless of
  // what happens to the main build list.
  function removeOtherItemRow(id){
    const entry = otherItemsRegistry.get(id);
    if(!entry) return;

    if(editingItemId === id) cancelEdit();

    if(entry.row) entry.row.remove();
    otherItemsRegistry.delete(id);

    restoreOtherListEmptyStateIfNeeded();
    saveOtherItemsToStorage();
  }

  // Builds one lowercased blob of every searchable field on a crafted/built
  // item - name, type, rarity, quality, score, effect name + description,
  // and every affix name/value - so the search boxes can match anywhere in
  // the item, not just its name.
  function itemSearchText(item){
    if(!item) return '';
    const parts = [
      item.name, item.type, item.rarity, item.quality, item.score,
      item.effectName, item.effectDescription,
      ...(item.affixes || []),
      ...(item.affixValues || [])
    ];
    return parts.filter(Boolean).join(' ').toLowerCase();
  }

  // Shows/hides rows in `listEl` (backed by `registry`, keyed off `rowKey`
  // on each entry - 'mainRow' for the build list, 'row' for Crafted) based
  // on whether the item's full text matches the search box's value. Mirrors
  // the "No items match your search." empty state used by the Legendary /
  // Mythic catalog search.
  // keep(id): an extra filter on top of the search (e.g. equipped only).
  function applyItemListSearchFilter(listEl, registry, searchInput, rowKey, emptyMessage, keep){
    if(!searchInput) return;
    const needle = (searchInput.value || '').trim().toLowerCase();
    let visibleCount = 0;

    registry.forEach((entry, id) => {
      const row = entry[rowKey];
      if(!row) return;
      const matches = (!needle || itemSearchText(entry.data).includes(needle)) && (!keep || keep(id));
      row.style.display = matches ? '' : 'none';
      if(matches) visibleCount++;
    });

    let noMatchEl = listEl.querySelector('.items-list-no-match');
    if((needle || keep) && visibleCount === 0 && registry.size > 0){
      if(!noMatchEl){
        noMatchEl = document.createElement('div');
        noMatchEl.className = 'items-list-empty items-list-no-match';
        listEl.appendChild(noMatchEl);
      }
      noMatchEl.textContent = emptyMessage;
    } else if(noMatchEl){
      noMatchEl.remove();
    }
  }

  // Equip filter (one button, each click the next step):
  //   with a PvP / Dungeon lineup open: No Equip Filter > Only Kit 1 >
  //   Only Kit 2 > Only Kit 3 > back;
  //   with the switch Off: No Equip Filter > Only Equipped > back.
  // Kept per browser.
  const EQUIP_FILTER_KEY = 'jb.items.equipFilter';
  const equippedOnlyBtn = document.getElementById('build-items-equipped-only');
  let equipFilter = 'none'; // 'none' | 'equipped' | '0' | '1' | '2'
  try{
    const v = localStorage.getItem(EQUIP_FILTER_KEY);
    if(['none', 'equipped', '0', '1', '2', '3', '4'].includes(v)) equipFilter = v;
  } catch(e){ /* default */ }
  const inLineupNow = () => typeof window.__isLineupMode === 'function' && window.__isLineupMode();
  // The filter as it applies now: a kit step needs a lineup open, and
  // "Only Equipped" becomes the kit on screen.
  function effectiveEquipFilter(){
    if(equipFilter === 'none') return 'none';
    const kitStep = /^[0-4]$/.test(equipFilter) && Number(equipFilter) < (typeof window.__lineupKitCount === 'function' ? window.__lineupKitCount() : 3);
    if(inLineupNow()) return kitStep ? equipFilter : String(typeof window.__getLineupActiveKit === 'function' ? window.__getLineupActiveKit() : 0);
    return 'equipped';
  }
  function filterItemIds(f){
    if(f === 'equipped'){
      // equippedBySlot comes from 04-equipment-slots.js (loaded later).
      return new Set(typeof equippedBySlot === 'undefined' ? [] : Array.from(equippedBySlot.values(), String));
    }
    const kit = Number(f);
    const map = typeof window.__lineupItemKits === 'function' ? window.__lineupItemKits() : null;
    const ids = new Set();
    if(map) map.forEach((kits, id) => { if(kits.some(k => k.kit === kit)) ids.add(String(id)); });
    return ids;
  }
  function kitLabelOf(i){
    const map = typeof window.__lineupItemKits === 'function' ? window.__lineupItemKits() : null;
    let label = '';
    if(map) map.forEach(kits => kits.forEach(k => { if(k.kit === i && k.label && !label) label = k.label; }));
    return label;
  }
  function applyBuildItemsSearchFilter(){
    let keep = null, empty = 'No items match your search.';
    const f = effectiveEquipFilter();
    if(f !== 'none'){
      const ids = filterItemIds(f);
      keep = (id) => ids.has(String(id));
      const what = f === 'equipped' ? 'equipped items' : `items in Kit ${Number(f) + 1}`;
      empty = buildItemsSearchInput && buildItemsSearchInput.value.trim() ? `No ${what} match your search.` : (f === 'equipped' ? 'Nothing equipped yet.' : `Kit ${Number(f) + 1} is empty.`);
    }
    applyItemListSearchFilter(buildItemsList, itemsRegistry, buildItemsSearchInput, 'mainRow', empty, keep);
    syncEquippedOnlyBtn();
  }
  function syncEquippedOnlyBtn(){
    if(!equippedOnlyBtn) return;
    const f = effectiveEquipFilter();
    let text = 'No Equip Filter';
    if(f === 'equipped') text = 'Equipped';
    else if(f !== 'none'){ const l = kitLabelOf(Number(f)); text = `Kit ${Number(f) + 1}${l ? ' · ' + l : ''}`; }
    equippedOnlyBtn.textContent = text;
    equippedOnlyBtn.classList.toggle('active', f !== 'none');
    equippedOnlyBtn.setAttribute('aria-pressed', f !== 'none' ? 'true' : 'false');
    equippedOnlyBtn.title = inLineupNow()
      ? 'Click to step through: all items > only Kit 1 > only Kit 2 > only Kit 3'
      : 'Click to show only the items equipped in Equipment';
  }
  if(equippedOnlyBtn){
    syncEquippedOnlyBtn();
    equippedOnlyBtn.addEventListener('click', () => {
      const f = effectiveEquipFilter();
      if(inLineupNow()) equipFilter = f === 'none' ? '0' : (Number(f) >= (typeof window.__lineupKitCount === 'function' ? window.__lineupKitCount() : 3) - 1 ? 'none' : String(Number(f) + 1));
      else equipFilter = f === 'none' ? 'equipped' : 'none';
      try{ localStorage.setItem(EQUIP_FILTER_KEY, equipFilter); } catch(e){ /* per visit */ }
      applyBuildItemsSearchFilter();
    });
  }
  // Equipping / unequipping, switching kit or mode re-filters the list.
  document.addEventListener('jb:archetype', () => applyBuildItemsSearchFilter());
  document.addEventListener('jb:lineup-change', () => applyBuildItemsSearchFilter());

  function applyOtherItemsSearchFilter(){
    applyItemListSearchFilter(otherItemsList, otherItemsRegistry, otherItemsSearchInput, 'row', 'No items match your search.');
  }

  if(buildItemsSearchInput) buildItemsSearchInput.addEventListener('input', applyBuildItemsSearchFilter);
  if(otherItemsSearchInput) otherItemsSearchInput.addEventListener('input', applyOtherItemsSearchFilter);

  function addItemToBuildList(item, explicitId){
    clearListEmptyState(buildItemsList);

    const id = explicitId || String(++itemIdCounter);

    // Backfill the PvP variant (affixes + Score recomputed at depth
    // 10000 - see computePvpAffixesAndScore in 02-craft-form.js) for
    // items that don't already carry one. Every NEW item crafted through
    // the form gets this at craft-submit time already; this only catches
    // items that skip that path entirely - imported builds (JustLoot
    // format, base64 import), and older saved builds from before this
    // feature existed. Guarded with typeof since 02-craft-form.js is
    // expected to always load first, but this keeps import from hard-
    // failing if that ever changes.
    // Refresh numbers from older formula versions, then the PvP variant.
    if(typeof migrateItemFormulas === 'function') migrateItemFormulas(item);
    // Also refreshes variants computed by an older PvP formula version.
    if(typeof ensurePvpVariant === 'function') ensurePvpVariant(item);

    const mainRow = createItemRow(id);
    applyItemContentToRow(mainRow, item);
    wireRemoveButton(mainRow, id, 'main');
    buildItemsList.prepend(mainRow);

    itemsRegistry.set(id, { data: item, mainRow });
    saveItemsToStorage();
    applyBuildItemsSearchFilter();

    // Common/Rare/Epic items also get an independent copy in "Other" at
    // creation time - a separate entry with its own id, unrelated to this
    // one from this point on.
    if(itemGoesInOtherList(item)){
      addItemToOtherList(item);
    }
  }

  // Adds an independent copy of `item` to the "Other" list/registry. Not
  // linked to any "Items in your build" entry - has its own id space
  // (prefixed so it can never collide with a main-list id) and persists
  // in its own storage key until removed here.
  function addItemToOtherList(item, explicitId){
    clearListEmptyState(otherItemsList);
    if(typeof migrateItemFormulas === 'function') migrateItemFormulas(item);

    const id = explicitId || `other-${++otherItemIdCounter}`;

    const row = createItemRow(id);
    applyItemContentToRow(row, item);
    wireRemoveButton(row, id, 'other');
    otherItemsList.prepend(row);

    otherItemsRegistry.set(id, { data: { ...item }, row });
    saveOtherItemsToStorage();
    applyOtherItemsSearchFilter();
  }

  function updateItem(id, item){
    const isOther = otherItemsRegistry.has(id);
    const entry = isOther ? otherItemsRegistry.get(id) : itemsRegistry.get(id);
    if(!entry) return;

    if(isOther){
      if(entry.row){
        applyItemContentToRow(entry.row, item);
        wireRemoveButton(entry.row, id, 'other');
      }
      entry.data = item;
      saveOtherItemsToStorage();
      applyOtherItemsSearchFilter();
    } else {
      if(entry.mainRow){
        applyItemContentToRow(entry.mainRow, item);
        wireRemoveButton(entry.mainRow, id, 'main');
      }
      entry.data = item;
      saveItemsToStorage();
      applyBuildItemsSearchFilter();
    }
  }

