  // =========================================================
  // ADMIN PANEL ACCESS (edit Legendary / Mythic catalog + manage
  // access codes)
  // =========================================================
  // Closed-beta gate DISABLED (see server/index.js) - a visitor can
  // now reach the whole app whether or not they're logged in with
  // Discord. window.__SESSION__.loggedIn reflects that.
  //
  // Account info / Login with Discord / Log Out used to live here
  // (Options -> Account) - moved to their own Profile modal/button,
  // see 20-profile.js and views/partials/modal-profile.html.
  const SESSION = window.__SESSION__ || { loggedIn: false };

  const databaseTabBtn = document.getElementById('database-tab-btn');
  const dbLogoutBtn = document.getElementById('db-logout-btn');

  let isLoggedIn = !!SESSION.isAdmin;

  // The Admin Panel tab button only exists in the nav for admins.
  if(databaseTabBtn) databaseTabBtn.style.display = isLoggedIn ? '' : 'none';

  // Battle Simulations tab - visible to everyone (see
  // views/partials/view-battle-simulations.html for what's gated
  // WITHIN the tab instead: Damage Breakdown and the 3/6/20 round
  // options blur behind a PLUS-XXXXXX unlock, but the tab itself and
  // everything else in it - Main/Secondary Stats, Enemy Setup, Combat
  // Log, 10-round battles - are open to every visitor).

  async function doLogout(){
    try{ await fetch('/api/auth/logout', { method: 'POST' }); }
    catch(e){ /* best-effort - reload happens regardless */ }
    window.location.reload();
  }

  if(dbLogoutBtn) dbLogoutBtn.addEventListener('click', doLogout);

  // ---- DATABASE PAGE ----
  const dbItemList = document.getElementById('db-item-list');
  const dbAddItemBtn = document.getElementById('db-add-item');
  const dbResetBtn = document.getElementById('db-reset');
  const dbHint = document.getElementById('db-hint');
  const dbTabs = document.querySelectorAll('.db-page .db-tabs:not(.admin-section-tabs) .db-tab');

  let activeDbRarity = 'Legendary';

  function typeOptionsHtml(selectedType){
    return ITEM_TYPES.map(t => `<option value="${t}" ${t === selectedType ? 'selected' : ''}>${t}</option>`).join('');
  }

  // Moved here from 02-craft-form.js: only the admin catalog editor
  // saves the catalog, so players never download this.
  async function saveCatalog(){
    try{
      // Auth is via the httpOnly session cookie (set at Discord login),
      // sent automatically by the browser - no manual token needed.
      const res = await fetch('/api/catalog', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(LEGEND_MYTHIC_CATALOG)
      });
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || ('Save failed: ' + res.status));
      }
      return true;
    } catch(e){
      console.error('Failed to save catalog to server.', e);
      setDbHint('Could not save - ' + e.message, true);
      return false;
    }
  }

  function setDbHint(message, isError){
    dbHint.textContent = message;
    dbHint.style.color = isError ? '#ff6b6b' : '';
  }

  const dbSearchEl = document.getElementById('db-item-search');
  const dbCountEl = document.getElementById('db-item-count');

  // Client-side filter over the rendered rows (name / effect / type /
  // element), so typing never re-renders or loses unsaved focus.
  function applyDbFilter(){
    const q = (dbSearchEl ? dbSearchEl.value : '').trim().toLowerCase();
    const rows = dbItemList.querySelectorAll('.db-row');
    let shown = 0;
    rows.forEach(row => {
      const hay = [
        row.querySelector('.db-type-select') && row.querySelector('.db-type-select').value,
        row.querySelector('.db-name-input') && row.querySelector('.db-name-input').value,
        row.querySelector('.db-effect-input') && row.querySelector('.db-effect-input').value,
        row.querySelector('.db-element-input') && row.querySelector('.db-element-input').value
      ].join(' ').toLowerCase();
      const show = !q || hay.includes(q);
      row.style.display = show ? '' : 'none';
      if(show) shown++;
    });
    if(dbCountEl){
      dbCountEl.textContent = rows.length
        ? (q ? `${shown} of ${rows.length}` : `${rows.length} item${rows.length === 1 ? '' : 's'}`)
        : '';
    }
  }
  if(dbSearchEl) dbSearchEl.addEventListener('input', applyDbFilter);

  function renderDbList(){
    const items = LEGEND_MYTHIC_CATALOG
      .filter(it => it.rarity === activeDbRarity)
      .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

    dbItemList.innerHTML = '';

    if(!items.length){
      dbItemList.innerHTML = `<div class="db-empty">No ${activeDbRarity} items yet - use + Add Item.</div>`;
      applyDbFilter();
      return;
    }

    items.forEach(it => {
      const row = document.createElement('div');
      row.className = 'db-row';
      row.dataset.id = it.id;

      const effectDesc = getEffectDescription(it.name);
      const effectDescHtml = effectDesc
        ? `
          <div class="db-effect-desc">
            <p><span class="db-effect-desc-label">Summary</span>${effectDesc.summary.replace(/</g, '&lt;')}</p>
            ${effectDesc.mechanics ? `<p><span class="db-effect-desc-label">Mechanics</span>${effectDesc.mechanics.replace(/</g, '&lt;')}</p>` : ''}
          </div>
        `
        : `<div class="db-effect-desc db-effect-desc-empty">No glossary description found for this name yet - rename to match a known item, or leave as a custom entry.</div>`;

      row.innerHTML = `
        <div class="db-row-main">
          <label class="admin-field"><span class="admin-field-label">Type</span>
            <select class="db-select db-type-select">${typeOptionsHtml(it.type)}</select></label>
          <label class="admin-field"><span class="admin-field-label">Name</span>
            <input type="text" class="db-input db-name-input" value="${escapeHtml(it.name)}" placeholder="Item name"></label>
          <label class="admin-field"><span class="admin-field-label">Effect</span>
            <input type="text" class="db-input db-effect-input" value="${escapeHtml(it.effect)}" placeholder="e.g. SHATTER"></label>
          <label class="admin-field"><span class="admin-field-label">Element</span>
            <input type="text" class="db-input db-element-input" value="${escapeHtml(it.element)}" placeholder="e.g. frost"></label>
          <div class="db-row-tools">
            <button type="button" class="db-desc-toggle" aria-expanded="false">Effect text</button>
            <button type="button" class="db-delete-btn" title="Delete item" aria-label="Delete item">&times;</button>
          </div>
        </div>
        ${effectDescHtml}
        <div class="db-affixes"></div>
      `;
      dbItemList.appendChild(row);

      const typeSelect = row.querySelector('.db-type-select');
      const nameInputEl = row.querySelector('.db-name-input');
      const effectInputEl = row.querySelector('.db-effect-input');
      const elementInputEl = row.querySelector('.db-element-input');
      const deleteBtn = row.querySelector('.db-delete-btn');
      const descToggle = row.querySelector('.db-desc-toggle');
      descToggle.addEventListener('click', () => {
        const open = row.classList.toggle('show-desc');
        descToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      const affixesContainer = row.querySelector('.db-affixes');

      // Re-looks-up the current name's glossary description and refreshes
      // the summary/mechanics block shown under the row's main fields.
      function refreshEffectDesc(){
        const descEl = row.querySelector('.db-effect-desc');
        if(!descEl) return;
        const desc = getEffectDescription(nameInputEl.value.trim());
        if(desc){
          descEl.classList.remove('db-effect-desc-empty');
          descEl.innerHTML = `
            <p><span class="db-effect-desc-label">Summary</span>${desc.summary.replace(/</g, '&lt;')}</p>
            ${desc.mechanics ? `<p><span class="db-effect-desc-label">Mechanics</span>${desc.mechanics.replace(/</g, '&lt;')}</p>` : ''}
          `;
        } else {
          descEl.classList.add('db-effect-desc-empty');
          descEl.textContent = 'No glossary description for this name.';
        }
      }

      // Renders the affix slot layout for this row: an optional locked
      // Health slot, dropdown-driven rollable affix slots (matching the
      // Craft form's combo behavior), and an optional locked Defense slot.
      function renderAffixInputs(affixes, type){
        affixesContainer.innerHTML = '';
        const slots = getCatalogAffixSlots(type);
        const poolInfo = getAffixPoolInfo(type);

        if(!slots.length){
          affixesContainer.innerHTML = '<div class="db-affixes-empty">No affix slots for this item type.</div>';
          return;
        }

        slots.forEach((slot, i) => {
          const field = document.createElement('div');
          field.className = 'db-affix-field';

          if(slot.kind === 'fixed'){
            field.classList.add('db-affix-fixed');
            field.innerHTML = `
              <span class="db-affix-index">${i + 1}</span>
              <div class="db-input db-affix-input db-affix-fixed-value">${slot.value} <span class="craft-affix-locked-tag">Locked</span></div>
            `;
            affixesContainer.appendChild(field);
            return;
          }

          field.innerHTML = `
            <span class="db-affix-index">${i + 1}</span>
            <div class="craft-combo db-affix-combo">
              <input type="text" class="craft-input db-input db-affix-input" placeholder="Affix ${i + 1}..." autocomplete="off">
              <span class="combo-arrow">▾</span>
              <div class="combo-dropdown"></div>
            </div>
          `;
          affixesContainer.appendChild(field);

          const comboInput = field.querySelector('.db-affix-input');
          comboInput.value = affixes[i] || '';

          buildCombo(field.querySelector('.db-affix-combo'), () => {
            const chosenElsewhere = Array.from(affixesContainer.querySelectorAll('.db-affix-field:not(.db-affix-fixed) .db-affix-input'))
              .filter(inp => inp !== comboInput)
              .map(inp => inp.value.trim())
              .filter(Boolean);
            return poolInfo.pool.filter(a => !chosenElsewhere.includes(a));
          }, () => persistRow());

          comboInput.addEventListener('change', persistRow);
        });
      }

      async function persistRow(){
        const entry = LEGEND_MYTHIC_CATALOG.find(x => x.id === it.id);
        if(!entry) return;

        const typeChanged = entry.type !== typeSelect.value;

        entry.type = typeSelect.value;
        entry.name = nameInputEl.value.trim() || 'Unnamed Item';
        entry.effect = effectInputEl.value.trim();
        entry.element = elementInputEl.value.trim();

        if(typeChanged){
          // Re-render affix slots for the new type's slot layout, carrying
          // over rollable values where the slot kind still matches.
          entry.affixes = normalizeCatalogAffixes(entry.affixes, entry.type);
          renderAffixInputs(entry.affixes, entry.type);
        } else {
          const affixInputs = affixesContainer.querySelectorAll('.db-affix-input:not(.db-affix-fixed-value)');
          const slots = getCatalogAffixSlots(entry.type);
          let rollableI = 0;
          entry.affixes = slots.map(slot => {
            if(slot.kind === 'fixed') return slot.value;
            const inp = affixInputs[rollableI++];
            return inp ? inp.value.trim() : '';
          });
        }

        refreshEffectDesc();
        const ok = await saveCatalog();
        renderCatalogBrowseLists();
        if(ok) setDbHint('Saved.');
      }

      typeSelect.addEventListener('change', persistRow);
      nameInputEl.addEventListener('change', persistRow);
      effectInputEl.addEventListener('change', persistRow);
      elementInputEl.addEventListener('change', persistRow);

      renderAffixInputs(it.affixes, it.type);

      deleteBtn.addEventListener('click', async () => {
        if(!confirm(`Delete "${nameInputEl.value.trim() || 'this item'}" from the ${activeDbRarity} catalog?`)) return;
        const idx = LEGEND_MYTHIC_CATALOG.findIndex(x => x.id === it.id);
        if(idx !== -1) LEGEND_MYTHIC_CATALOG.splice(idx, 1);
        const ok = await saveCatalog();
        renderCatalogBrowseLists();
        renderDbList();
        if(ok) setDbHint('Item deleted.');
      });
    });
    applyDbFilter();
  }

  (dbTabs || []).forEach(tab => {
    tab.addEventListener('click', () => {
      activeDbRarity = tab.dataset.rarity;
      dbTabs.forEach(t => t.classList.toggle('active', t === tab));
      renderDbList();
    });
  });

  // If an admin is on the Database tab when the real catalog arrives
  // from the server, refresh the (until-now empty) list.
  registerCatalogReadyHook(() => { if(isLoggedIn) renderDbList(); });

  dbAddItemBtn && dbAddItemBtn.addEventListener('click', async () => {
    const defaultType = ITEM_TYPES[0];
    const newId = generateCatalogId();
    LEGEND_MYTHIC_CATALOG.push({
      id: newId,
      name: 'New Item',
      type: defaultType,
      rarity: activeDbRarity,
      effect: '',
      element: '',
      affixes: normalizeCatalogAffixes([], defaultType)
    });
    const ok = await saveCatalog();
    renderCatalogBrowseLists();
    if(dbSearchEl) dbSearchEl.value = '';
    renderDbList();
    if(ok) setDbHint('New item added - fill in its fields.');
    // jump straight to the new row and focus its name
    const newRow = dbItemList.querySelector(`.db-row[data-id="${newId}"]`);
    if(newRow){
      newRow.classList.add('admin-row-new');
      newRow.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const nameEl = newRow.querySelector('.db-name-input');
      if(nameEl){ nameEl.focus({ preventScroll: true }); nameEl.select(); }
    }
  });

  dbResetBtn && dbResetBtn.addEventListener('click', async () => {
    if(!confirm('Reset the Legendary and Mythic catalog to the built-in defaults? This discards your edits.')) return;
    LEGEND_MYTHIC_CATALOG = buildDefaultCatalog();
    const ok = await saveCatalog();
    renderCatalogBrowseLists();
    renderDbList();
    if(ok) setDbHint('Catalog reset to defaults.');
  });

