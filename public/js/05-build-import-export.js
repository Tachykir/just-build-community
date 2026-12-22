  // =========================================================
  // BUILD EXPORT / IMPORT (base64)
  // =========================================================
  const exportBtn = document.getElementById('build-export-btn');
  const importBtn = document.getElementById('build-import-btn');
  const exportPanel = document.getElementById('build-export-panel');
  const importPanel = document.getElementById('build-import-panel');
  const exportOutput = document.getElementById('build-export-output');
  const exportHint = document.getElementById('build-export-hint');
  const exportCopyBtn = document.getElementById('build-export-copy');
  const exportCloseBtn = document.getElementById('build-export-close');
  const importInput = document.getElementById('build-import-input');
  const importHint = document.getElementById('build-import-hint');
  const importConfirmBtn = document.getElementById('build-import-confirm');
  const importCloseBtn = document.getElementById('build-import-close');

  // Unicode-safe base64 encode/decode (item names/effects may contain
  // non-ASCII characters, e.g. Polish diacritics).
  function base64EncodeUnicode(str){
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    bytes.forEach(b => { binary += String.fromCharCode(b); });
    return btoa(binary);
  }

  function base64DecodeUnicode(b64){
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for(let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // Full-build code (v2): every item, what is equipped where (slot -> item
  // index), the pet and - with a PvP / Dungeon lineup open - its kits.
  // Older codes (v1) carry the items only.
  // The build's name and archetype go along for the short link's preview
  // card (server/routes/share.js) and come back as the build's name.
  let currentArchetype = null;
  document.addEventListener('jb:archetype', (e) => { currentArchetype = e.detail || null; });
  function currentBuildName(){
    const el = document.getElementById('app-current-build-name');
    return el && !el.classList.contains('is-unsaved') ? el.textContent.trim() : '';
  }
  function fullBuildPayload(){
    const entries = Array.from(itemsRegistry.entries());
    const items = entries.map(([, entry]) => entry.data);
    const index = new Map(entries.map(([id], i) => [String(id), i]));
    const equipped = {};
    equippedBySlot.forEach((id, slot) => { if(index.has(String(id))) equipped[slot] = index.get(String(id)); });
    const pet = typeof window.__getBattlePetSnapshot === 'function' ? window.__getBattlePetSnapshot() : null;
    const payload = { v: 2, items, equipped, pet };
    const name = currentBuildName();
    if(name) payload.name = name;
    if(currentArchetype && currentArchetype.label && equippedBySlot.size){ payload.mastery = currentArchetype.label; payload.masteryColor = currentArchetype.color || ''; }
    if(typeof window.__isLineupMode === 'function' && window.__isLineupMode() && typeof window.__getLineupSnapshot === 'function'){
      const L = window.__getLineupSnapshot();
      payload.lineup = {
        mode: L.mode,
        kits: L.kits.map(k => ({
          name: k.name, mastery: k.mastery, masteryColor: k.masteryColor, pet: k.pet || null, dungeon: k.dungeon || null,
          equipped: Object.fromEntries((k.equipment || []).filter(e => index.has(String(e.itemId))).map(e => [e.slotKey, index.get(String(e.itemId))]))
        }))
      };
    }
    return payload;
  }
  // v2 code -> the build snapshot loadBuildSnapshot() takes.
  function snapshotFromFullBuild(payload){
    const items = payload.items.filter(d => d && typeof d === 'object' && d.name);
    const ref = (i) => (payload.items[i] && payload.items[i].name ? 'imp-' + i : null);
    const equipmentOf = (map) => Object.entries(map || {}).filter(([, i]) => ref(i)).map(([slotKey, i]) => ({ slotKey, itemId: ref(i), item: payload.items[i] }));
    const snap = {
      name: payload.name || 'Imported build',
      items: payload.items.map((data, i) => (data && data.name ? { id: 'imp-' + i, data } : null)).filter(Boolean),
      equipment: equipmentOf(payload.equipped),
      pet: payload.pet || null
    };
    if(payload.lineup && Array.isArray(payload.lineup.kits) && payload.lineup.kits.length){
      snap.lineup = {
        mode: ['dungeon', 'raid', 'map'].includes(payload.lineup.mode) ? payload.lineup.mode : 'pvp',
        kits: payload.lineup.kits.slice(0, payload.lineup.mode === 'raid' ? 5 : 3).map(k => ({
          name: k.name || '', mastery: k.mastery || '', masteryColor: k.masteryColor || '',
          equipment: equipmentOf(k.equipped), pet: k.pet || null, dungeon: k.dungeon || null, schools: []
        }))
      };
    }
    return items.length ? snap : null;
  }
  const isFullBuild = (payload) => !!(payload && payload.v >= 2 && Array.isArray(payload.items) && payload.equipped && typeof payload.equipped === 'object');

  function closeIoPanels(){
    exportPanel.classList.remove('open');
    importPanel.classList.remove('open');
    exportHint.textContent = '';
    exportHint.className = 'craft-io-hint';
    importHint.textContent = '';
    importHint.className = 'craft-io-hint';
    if(ioOverlay) ioOverlay.classList.remove('open');
  }

  // The Just Build code of the build on screen, into the Export panel.
  function showJustBuildExport(){
    importPanel.classList.remove('open');
    exportPanelLabel.textContent = 'Export - copy this code';

    const payload = fullBuildPayload();
    const items = payload.items;

    try{
      const json = JSON.stringify(payload);
      exportOutput.value = base64EncodeUnicode(json);
      const eq = Object.keys(payload.equipped).length;
      exportHint.textContent = `${items.length} item${items.length === 1 ? '' : 's'}, ${eq} equipped${payload.pet ? ', pet' : ''}${payload.lineup ? ', 3-kit lineup' : ''} encoded.`;
      exportHint.className = 'craft-io-hint is-success';
      renderSummary(exportSummary, describePayload(payload));
      if(shareSection) shareSection.hidden = false;
    } catch(e){
      exportOutput.value = '';
      exportHint.textContent = 'Could not encode the build.';
      exportHint.className = 'craft-io-hint is-error';
      if(shareSection) shareSection.hidden = true;
      renderSummary(exportSummary, null);
    }

    if(typeof resetShareState === 'function') resetShareState();
    exportPanel.classList.add('open');
  }
  exportBtn.addEventListener('click', () => openIo('export', 'justbuild'));

  exportCopyBtn.addEventListener('click', async () => {
    if(!exportOutput.value) return;
    try{
      await navigator.clipboard.writeText(exportOutput.value);
      exportHint.textContent = 'Copied to clipboard.';
      exportHint.className = 'craft-io-hint is-success';
    } catch(e){
      exportOutput.select();
      exportHint.textContent = 'Could not access clipboard - code is selected, copy manually (Ctrl/Cmd+C).';
      exportHint.className = 'craft-io-hint is-error';
    }
  });

  if(exportCloseBtn) exportCloseBtn.addEventListener('click', closeIoPanels);

  // ---- SHARE LINK ----
  // A short link (/b/<id>): the server keeps the same base64 build code
  // the text export makes (server/routes/share-links.js) - nothing is
  // published. Without a session (or if that fails) the long link
  // ?build=<code> carries the whole code instead. Either way the build
  // loads on open (09-app-init.js) and the param leaves the address bar.
  const shareSection = document.getElementById('build-export-share');
  const shareBtn = document.getElementById('build-export-share-btn');
  const shareResult = document.getElementById('build-export-share-result');
  const shareLinkInput = document.getElementById('build-export-share-link');
  const shareCopyBtn = document.getElementById('build-export-share-copy');
  const shareHint = document.getElementById('build-export-share-hint');

  // The Just Build code of a SAVED build (a Local Build, or one shared
  // with a sharing group) - the same v2 code Export makes of the build
  // on screen, without loading it.
  function codeFromSavedBuild(build){
    const items = [];
    const index = new Map();
    const add = (id, data) => {
      const k = String(id);
      if(!index.has(k)){ index.set(k, items.length); items.push(data); }
      return index.get(k);
    };
    (build.items || []).forEach(e => { if(e && e.data && e.data.name) add(e.id, e.data); });
    const mapOf = (equipment) => {
      const m = {};
      (equipment || []).forEach(e => { if(e && e.item && e.item.name) m[e.slotKey] = add(e.itemId != null ? e.itemId : `eq-${e.slotKey}-${items.length}`, e.item); });
      return m;
    };
    const payload = { v: 2, items, equipped: mapOf(build.equipment), pet: build.pet || null };
    if(build.name) payload.name = build.name;
    if(build.mastery){ payload.mastery = build.mastery; payload.masteryColor = build.masteryColor || ''; }
    const L = build.lineup;
    if(L && Array.isArray(L.kits) && L.kits.length){
      payload.lineup = {
        mode: ['dungeon', 'raid', 'map'].includes(L.mode) ? L.mode : 'pvp',
        kits: L.kits.slice(0, L.mode === 'raid' ? 5 : 3).map(k => ({ name: k.name || '', mastery: k.mastery || '', masteryColor: k.masteryColor || '', pet: k.pet || null, dungeon: k.dungeon || null, equipped: mapOf(k.equipment) }))
      };
    }
    return base64EncodeUnicode(JSON.stringify(payload));
  }
  // Makes that build's share link (short when logged in, the long one
  // otherwise) and copies it: { link, copied }.
  window.__copySavedBuildLink = async (build) => {
    let link = '';
    try{
      const code = codeFromSavedBuild(build);
      try{ link = await shortShareUrl(code); } catch(e){ link = buildShareUrl(code); }
    } catch(e){ return { link: '', copied: false }; }
    let copied = false;
    try{ await navigator.clipboard.writeText(link); copied = true; } catch(e){ /* the caller shows the link */ }
    return { link, copied };
  };

  function buildShareUrl(code){
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    url.searchParams.set('build', code);
    return url.toString();
  }

  async function shortShareUrl(code){
    const res = await fetch('/api/share-links', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code })
    });
    const body = await res.json().catch(() => ({}));
    if(!res.ok || !body.id) throw new Error(body.error || `Request failed (${res.status})`);
    return `${window.location.origin}/b/${encodeURIComponent(body.id)}`;
  }

  if(shareBtn){
    shareBtn.addEventListener('click', async () => {
      const code = exportOutput.value.trim();
      if(!code){
        shareHint.textContent = 'Nothing to share yet - export a build first.';
        shareHint.className = 'craft-io-hint is-error';
        shareResult.hidden = true;
        return;
      }

      shareBtn.disabled = true;
      shareHint.textContent = 'Making a link…';
      shareHint.className = 'craft-io-hint';
      let link = '', short = true;
      try{
        link = await shortShareUrl(code);
      } catch(e){
        short = false;
        try{ link = buildShareUrl(code); } catch(e2){ link = ''; }
      }
      shareBtn.disabled = false;
      if(!link){
        shareResult.hidden = true;
        shareHint.textContent = 'Could not generate a share link.';
        shareHint.className = 'craft-io-hint is-error';
        return;
      }
      shareLinkInput.value = link;
      shareResult.hidden = false;
      let copied = false;
      try{ await navigator.clipboard.writeText(link); copied = true; } catch(e){ /* shown below, selected */ }
      shareHint.textContent = (copied ? 'Link copied' : 'Link ready - copy it from the box')
        + (short ? ' - anyone who opens it loads this build. It is not published.' : ' (a long one: short links need you to be logged in) - anyone who opens it loads this build.');
      shareHint.className = 'craft-io-hint is-success';
      if(!copied){ shareLinkInput.focus(); shareLinkInput.select(); }
    });
  }

  if(shareCopyBtn){
    shareCopyBtn.addEventListener('click', async () => {
      if(!shareLinkInput.value) return;
      try{
        await navigator.clipboard.writeText(shareLinkInput.value);
        shareHint.textContent = 'Link copied to clipboard.';
        shareHint.className = 'craft-io-hint is-success';
      } catch(e){
        shareLinkInput.select();
        shareHint.textContent = 'Could not access clipboard - link is selected, copy manually (Ctrl/Cmd+C).';
        shareHint.className = 'craft-io-hint is-error';
      }
    });
  }

  // Reset the share sub-panel every time a fresh export is generated,
  // so a stale link from a previous build can't be mistaken for the
  // current one.
  function resetShareState(){
    if(!shareResult) return;
    shareResult.hidden = true;
    shareLinkInput.value = '';
    shareHint.textContent = '';
    shareHint.className = 'craft-io-hint';
  }

  importBtn.addEventListener('click', () => openIo('import', 'justbuild'));

  importConfirmBtn.addEventListener('click', async () => {
    let raw = importInput.value.trim();
    if(!raw){
      importHint.textContent = 'Paste a build code or a share link first.';
      importHint.className = 'craft-io-hint is-error';
      return;
    }
    // A share link works like the code it stands for.
    const link = parseShareLink(raw);
    if(link){
      try{ raw = link.code || await fetchShareCode(link.id); }
      catch(e){
        importHint.textContent = "Couldn't open that link: " + (e.message || 'it may not exist.');
        importHint.className = 'craft-io-hint is-error';
        return;
      }
    }

    if(importPanel.classList.contains('justloot-mode')){
      // Read the code first: a bad code is reported here, and the
      // Depth / Quality modal only opens for one that will import.
      let payload;
      try{
        payload = readJustLootCode(raw);
      } catch(e){
        importHint.textContent = e.message || 'That code could not be read.';
        importHint.className = 'craft-io-hint is-error';
        return;
      }
      openJustLootRollModal(payload);
      return;
    }

    let payload;
    try{
      const json = base64DecodeUnicode(raw);
      payload = JSON.parse(json);
    } catch(e){
      importHint.textContent = 'That code could not be read - check it was copied in full.';
      importHint.className = 'craft-io-hint is-error';
      return;
    }

    // Full-build code: items, equipped slots, pet (and lineup) at once.
    if(isFullBuild(payload)){
      const snap = snapshotFromFullBuild(payload);
      if(!snap){
        importHint.textContent = 'That code doesn\'t contain a valid build.';
        importHint.className = 'craft-io-hint is-error';
        return;
      }
      closeIoPanels();
      if(typeof loadBuildSnapshot === 'function') loadBuildSnapshot(snap, { confirmMessage: 'Import this build? It replaces your equipped gear and every item in "Items in your build".' });
      return;
    }

    const items = Array.isArray(payload) ? payload : payload.items;
    if(!Array.isArray(items) || !items.length){
      importHint.textContent = 'That code doesn\'t contain a valid build.';
      importHint.className = 'craft-io-hint is-error';
      return;
    }

    if(items.length === 1){
      // Single-item code: open it in the craft panel (locked, reforgeable)
      // instead of adding it straight to the build.
      const item = items[0];
      if(!item || typeof item !== 'object' || !item.name){
        importHint.textContent = 'That code doesn\'t contain a valid item.';
        importHint.className = 'craft-io-hint is-error';
        return;
      }

      closeIoPanels();
      goToItemsTab();
      openCraftPanelForImportedItem(item);
      importHint.textContent = '';
      return;
    }

    // Multiple items: replace the current build with the imported one.
    // "Other" is untouched - it's an independent list, unaffected by build
    // import/replace.
    itemsRegistry.clear();
    buildItemsList.innerHTML = '';

    items.forEach(item => {
      if(item && typeof item === 'object' && item.name) addItemToBuildList(item);
    });

    restoreBuildListEmptyStateIfNeeded();

    importHint.textContent = `Imported ${items.length} items.`;
    importHint.className = 'craft-io-hint is-success';
  });

  if(importCloseBtn) importCloseBtn.addEventListener('click', closeIoPanels);

  // ---- JUST LOOT IMPORT: Depth / Quality modal ----
  // A Just Loot code has no Depth or Quality, so one of each is asked
  // for here and given to every imported item (05b-justloot-format.js).
  // Opens with the defaults every time (Depth 10000, Quality 100%, what
  // the import used before this modal existed).
  const jlRollOverlay = document.getElementById('justloot-roll-overlay');
  const jlRollForm = document.getElementById('justloot-roll-form');
  const jlRollDepth = document.getElementById('justloot-roll-depth');
  const jlRollQuality = document.getElementById('justloot-roll-quality');
  const jlRollHint = document.getElementById('justloot-roll-hint');
  let jlRollPayload = null;

  function setJlRollHint(text){
    if(!jlRollHint) return;
    jlRollHint.textContent = text || '';
    jlRollHint.className = text ? 'craft-io-hint is-error' : 'craft-io-hint';
  }

  function closeJustLootRollModal(){
    jlRollPayload = null;
    if(jlRollOverlay) jlRollOverlay.classList.remove('open');
  }

  function openJustLootRollModal(payload){
    if(!jlRollOverlay){
      // Markup missing - import at the defaults rather than not at all.
      finishJustLootImport(payload, IMPORT_ROLL_DEFAULTS);
      return;
    }
    jlRollPayload = payload;
    // An error left from an earlier attempt would sit under the modal
    // looking like it belongs to this code.
    importHint.textContent = '';
    importHint.className = 'craft-io-hint';
    jlRollDepth.value = String(IMPORT_ROLL_DEFAULTS.depth);
    jlRollQuality.value = formatImportQuality(IMPORT_ROLL_DEFAULTS.qualityPct);
    setJlRollHint('');
    jlRollOverlay.classList.add('open');
    // No autofocus on touch: it would pop the keyboard over a modal
    // whose defaults are usually just confirmed.
    if(!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)){
      jlRollDepth.focus();
      jlRollDepth.select();
    }
  }

  function finishJustLootImport(payload, roll){
    try{
      const result = applyJustLootPayload(payload, roll);
      const petPart = result.pet ? ' and the pet' : '';
      const notesPart = result.notes && result.notes.length
        ? ` Note: ${result.notes.join('; ')}.`
        : '';
      const rollPart = ` at Depth ${roll.depth.toLocaleString('en-US')}, Quality ${formatImportQuality(roll.qualityPct)}`;
      importHint.textContent = result.slotCount
        ? `Imported ${result.slotCount} equipped slot${result.slotCount === 1 ? '' : 's'}${petPart}${result.name ? ` from "${result.name}"` : ''}${rollPart}. Check the Equipment tab.${notesPart}`
        : 'That code was read, but contained no recognizable equipped slots.';
      importHint.className = 'craft-io-hint is-success';
    } catch(e){
      importHint.textContent = e.message || 'That code could not be read.';
      importHint.className = 'craft-io-hint is-error';
    }
  }

  if(jlRollForm){
    // Same live clean-up as the Craft form's Depth field: digits only.
    jlRollDepth.addEventListener('input', () => {
      jlRollDepth.value = jlRollDepth.value.replace(/[^0-9]/g, '').slice(0, String(IMPORT_ROLL_LIMITS.depthMax).length);
    });
    jlRollForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if(!jlRollPayload) return closeJustLootRollModal();
      const parsed = parseImportRoll(jlRollDepth.value, jlRollQuality.value);
      if(parsed.error){
        setJlRollHint(parsed.error);
        return;
      }
      const payload = jlRollPayload;
      closeJustLootRollModal();
      finishJustLootImport(payload, parsed.roll);
    });
    document.getElementById('justloot-roll-close').addEventListener('click', closeJustLootRollModal);
    document.getElementById('justloot-roll-cancel').addEventListener('click', closeJustLootRollModal);
    jlRollOverlay.addEventListener('click', (e) => {
      if(e.target === jlRollOverlay) closeJustLootRollModal();
    });
    document.addEventListener('keydown', (e) => {
      if(e.key === 'Escape' && jlRollOverlay.classList.contains('open')) closeJustLootRollModal();
    });
  }

  // ---- SHARE LINK: auto-import on load ----
  // Mirrors the manual "paste a code and hit Import" flow above, but
  // triggered by a ?build=<code> query param instead - the counterpart
  // to the "Generate Share Link" button. Runs once, after the rest of
  // the app has finished wiring up (called from 09-app-init.js), and
  // strips the param from the address bar afterwards so a page refresh
  // doesn't re-import the same build (or clobber changes the person has
  // since made) and so the link isn't left sitting in their history/URL
  // bar looking stale.
  function importBuildFromShareLink(){
    const url = new URL(window.location.href);
    const raw = url.searchParams.get('build');
    const shortId = url.searchParams.get('sb');
    if(!raw && !shortId) return;

    // Always strip the param first - regardless of whether the code
    // turns out to be valid - so a bad/garbled link doesn't get stuck
    // re-attempting itself on every reload.
    url.searchParams.delete('build');
    url.searchParams.delete('sb');
    window.history.replaceState({}, '', url.toString());

    // A short link (/b/<id> -> ?sb=<id>): its code from the server.
    if(shortId){
      fetch(`/api/share-links/${encodeURIComponent(shortId)}`)
        .then(async res => {
          const body = await res.json().catch(() => ({}));
          if(!res.ok || !body.code) throw new Error(body.error || `Request failed (${res.status})`);
          importBuildCode(body.code);
        })
        .catch(e => { alert("Couldn't open that build link: " + (e.message || 'it may not exist.')); });
      return true;
    }
    return importBuildCode(raw);
  }

  // A build code (Export / Share Link) into the workspace.
  function importBuildCode(raw){
    let payload;
    try{
      const json = base64DecodeUnicode(raw);
      payload = JSON.parse(json);
    } catch(e){
      return;
    }

    if(isFullBuild(payload)){
      const snap = snapshotFromFullBuild(payload);
      if(snap && typeof loadBuildSnapshot === 'function') loadBuildSnapshot(snap, { confirmMessage: 'Open the shared build? It replaces your equipped gear and every item in "Items in your build".' });
      return !!snap;
    }

    const items = Array.isArray(payload) ? payload : payload.items;
    if(!Array.isArray(items) || !items.length) return;

    goToItemsTab();

    if(items.length === 1){
      const item = items[0];
      if(!item || typeof item !== 'object' || !item.name) return;
      openCraftPanelForImportedItem(item);
      return;
    }

    itemsRegistry.clear();
    buildItemsList.innerHTML = '';

    items.forEach(item => {
      if(item && typeof item === 'object' && item.name) addItemToBuildList(item);
    });

    restoreBuildListEmptyStateIfNeeded();

    importHint.textContent = `Imported ${items.length} items from share link.`;
    importHint.className = 'craft-io-hint is-success';
    return true;
  }

  // ---- IMPORT / EXPORT: one window ----
  // Opens over whichever tab is showing, with Import / Export tabs and
  // the code format (Just Build / Just Loot) inside. Every entry point
  // (header, side menu, the arrows in Items) calls openIo().
  const ioOverlay = document.getElementById('build-io-overlay');
  const importPanelLabel = importPanel.querySelector('.craft-io-label');
  const exportPanelLabel = exportPanel.querySelector('.craft-io-label');
  const importPreview = document.getElementById('build-import-preview');
  const exportSummary = document.getElementById('build-export-summary');
  let ioTab = 'import';
  let ioSource = 'justbuild';

  function goToItemsTab(){
    const itemsTabBtn = document.querySelector('.tab-btn[data-tab="items"]');
    if(itemsTabBtn) itemsTabBtn.click();
  }

  function setImportSource(source){
    ioSource = source === 'justloot' ? 'justloot' : 'justbuild';
    importPanel.classList.toggle('justloot-mode', ioSource === 'justloot');
    importPanel.classList.toggle('justbuild-mode', ioSource !== 'justloot');
    importPanelLabel.textContent = ioSource === 'justloot' ? 'Paste a Just Loot code' : 'Paste a Just Build code or a share link';
    markIoState();
  }

  function markIoState(){
    if(!ioOverlay) return;
    ioOverlay.querySelectorAll('[data-io-tab]').forEach(b => { const on = b.dataset.ioTab === ioTab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    ioOverlay.querySelectorAll('[data-io-source]').forEach(b => b.classList.toggle('active', b.dataset.ioSource === ioSource));
  }

  function showJustLootExport(){
    importPanel.classList.remove('open');
    exportPanelLabel.textContent = 'Export - copy this code into Just Loot';
    renderSummary(exportSummary, null);
    const masteryEl = document.getElementById('build-archetype-heading');
    const buildName = masteryEl ? masteryEl.textContent.trim() : '';

    try{
      const code = buildJustLootExportCode(buildName);
      exportOutput.value = code;
      const equippedCount = equippedBySlot.size;
      exportHint.textContent = equippedCount
        ? `${equippedCount} equipped slot${equippedCount === 1 ? '' : 's'} encoded.`
        : 'No slots equipped - exported an empty build.';
      exportHint.className = 'craft-io-hint is-success';
    } catch(e){
      exportOutput.value = '';
      exportHint.textContent = 'Could not encode the build.';
      exportHint.className = 'craft-io-hint is-error';
    }

    // The Just Loot code format isn't what the share link / auto-
    // import-on-load logic below understands, so hide that option
    // here to avoid generating a broken link.
    if(typeof resetShareState === 'function') resetShareState();
    if(shareSection) shareSection.hidden = true;
    exportPanel.classList.add('open');
  }

  function openIo(tab, source){
    ioTab = tab === 'export' ? 'export' : 'import';
    if(source) ioSource = source === 'justloot' ? 'justloot' : 'justbuild';
    if(ioOverlay) ioOverlay.classList.add('open');
    if(ioTab === 'export'){
      importPanel.classList.remove('open');
      if(ioSource === 'justloot') showJustLootExport(); else showJustBuildExport();
      markIoState();
      exportOutput.focus();
      exportOutput.select();
    } else {
      exportPanel.classList.remove('open');
      setImportSource(ioSource);
      importPanel.classList.add('open');
      refreshImportPreview();
      importInput.focus();
    }
  }

  if(ioOverlay){
    ioOverlay.querySelectorAll('[data-io-tab]').forEach(b => b.addEventListener('click', () => openIo(b.dataset.ioTab)));
    ioOverlay.querySelectorAll('[data-io-source]').forEach(b => b.addEventListener('click', () => openIo(ioTab, b.dataset.ioSource)));
    document.getElementById('build-io-close').addEventListener('click', closeIoPanels);
    ioOverlay.addEventListener('click', (e) => { if(e.target === ioOverlay) closeIoPanels(); });
    document.addEventListener('keydown', (e) => { if(e.key === 'Escape' && ioOverlay.classList.contains('open')) closeIoPanels(); });
  }
  document.querySelectorAll('.build-group [data-io], .build-tools [data-io]').forEach(btn => {
    btn.addEventListener('click', () => openIo(btn.dataset.io, btn.dataset.source));
  });
  const toolsNew = document.querySelector('.build-tools [data-act="new"]');
  const newBuildBtn = document.getElementById('new-build-btn');
  if(toolsNew && newBuildBtn) toolsNew.addEventListener('click', () => newBuildBtn.click());

  // ---- what a code holds, shown before it is imported ----
  // A share link: its code (a long ?build= link) or its id (a short /b/ one).
  function parseShareLink(text){
    if(!/^https?:\/\//i.test(text) && !/^[\w.-]+\/b\//.test(text)) return null;
    const long = /[?&]build=([^&#\s]+)/.exec(text);
    if(long){ try{ return { code: decodeURIComponent(long[1]) }; } catch(e){ return { code: long[1] }; } }
    const short = /\/b\/([A-Za-z0-9_-]+)/.exec(text) || /[?&]sb=([A-Za-z0-9_-]+)/.exec(text);
    return short ? { id: short[1] } : null;
  }
  async function fetchShareCode(id){
    const res = await fetch(`/api/share-links/${encodeURIComponent(id)}`);
    const body = await res.json().catch(() => ({}));
    if(!res.ok || !body.code) throw new Error(body.error || `Request failed (${res.status})`);
    return body.code;
  }
  // { title, lines:[...], kits:[{label,color}] } for a Just Build payload, or null.
  function describePayload(payload){
    if(isFullBuild(payload)){
      const items = payload.items.filter(d => d && d.name).length;
      const L = payload.lineup && Array.isArray(payload.lineup.kits) && payload.lineup.kits.length ? payload.lineup : null;
      const kits = L ? L.kits.slice(0, L.mode === 'raid' ? 5 : 3).map((k, i) => ({ label: `${L.mode === 'raid' ? (['Tank', 'Healer'][i] || 'Damage') : i + 1} · ${k.mastery || k.name || 'Kit ' + (i + 1)}`, color: k.masteryColor || '' })) : [];
      const pets = L ? L.kits.filter(k => k.pet).length : (payload.pet ? 1 : 0);
      return {
        title: (L ? (L.mode === 'dungeon' ? 'Dungeon party' : L.mode === 'raid' ? 'Raid Wars lineup' : L.mode === 'map' ? 'Map lineup' : 'Arena lineup') : 'Build') + (payload.name ? ` - ${payload.name}` : ''),
        kits,
        lines: [`${items} item${items === 1 ? '' : 's'}`, L ? `${kits.length} kits` : `${Object.keys(payload.equipped || {}).length} equipped`, pets ? `${pets} pet${pets === 1 ? '' : 's'}` : 'no pet']
      };
    }
    const list = Array.isArray(payload) ? payload : (payload && payload.items);
    if(!Array.isArray(list) || !list.length) return null;
    if(list.length === 1) return list[0] && list[0].name ? { title: `One item - ${list[0].name}`, kits: [], lines: ['opens in the item editor'] } : null;
    return { title: `${list.length} items`, kits: [], lines: ['replaces "Items in your build"; equipped gear stays'] };
  }
  function renderSummary(box, info){
    if(!box) return;
    box.replaceChildren();
    box.hidden = !info;
    if(!info) return;
    const t = document.createElement('div'); t.className = 'build-io-preview-title'; t.textContent = info.title; box.appendChild(t);
    if(info.kits.length){
      const row = document.createElement('div'); row.className = 'build-io-preview-kits';
      info.kits.forEach(k => { const c = document.createElement('span'); c.className = 'build-io-kit'; c.textContent = k.label; if(/^#[0-9a-f]{3,8}$/i.test(k.color)) c.style.setProperty('--kit-color', k.color); row.appendChild(c); });
      box.appendChild(row);
    }
    const l = document.createElement('div'); l.className = 'build-io-preview-lines'; l.textContent = info.lines.join(' · '); box.appendChild(l);
  }
  let previewTicket = 0;
  async function refreshImportPreview(){
    const ticket = ++previewTicket;
    let raw = importInput.value.trim();
    const fail = (msg) => { renderSummary(importPreview, null); importHint.textContent = msg; importHint.className = msg ? 'craft-io-hint is-error' : 'craft-io-hint'; };
    if(!raw) return fail('');
    const link = parseShareLink(raw);
    if(link){
      if(ioSource !== 'justbuild') setImportSource('justbuild');
      try{ raw = link.code || await fetchShareCode(link.id); }
      catch(e){ if(ticket === previewTicket) fail("Couldn't open that link: " + (e.message || 'it may not exist.')); return; }
      if(ticket !== previewTicket) return;
    }
    // Whichever format reads it: the format switch follows the code.
    let jb = null, jl = null;
    try{ jb = JSON.parse(base64DecodeUnicode(raw)); } catch(e){ /* not a Just Build code */ }
    const info = jb ? describePayload(jb) : null;
    if(!info){ try{ jl = readJustLootCode(raw); } catch(e){ /* not a Just Loot code either */ } }
    if(info){
      if(ioSource !== 'justbuild') setImportSource('justbuild');
      renderSummary(importPreview, info);
      importHint.textContent = isFullBuild(jb) ? 'Importing replaces your equipped gear and every item in "Items in your build".' : '';
      importHint.className = 'craft-io-hint';
    } else if(jl){
      if(ioSource !== 'justloot') setImportSource('justloot');
      renderSummary(importPreview, { title: 'Just Loot build' + (jl.name ? ` - ${jl.name}` : ''), kits: [], lines: ['you choose Depth and Quality next; it replaces your equipped gear'] });
      importHint.textContent = '';
      importHint.className = 'craft-io-hint';
    } else {
      fail(jb ? "That code doesn't contain a build." : 'That code could not be read - check it was copied in full.');
    }
  }
  let previewTimer = null;
  importInput.addEventListener('input', () => { clearTimeout(previewTimer); previewTimer = setTimeout(refreshImportPreview, 180); });


  function openCraftPanelForEdit(id){
    const entry = itemsRegistry.get(id) || otherItemsRegistry.get(id);
    if(!entry) return;

    editingItemId = id;
    const item = entry.data;

    // Identity (name / type / rarity / affixes / effect) is locked while
    // editing an existing item - only Depth, Quality and Score stay editable
    // by default. Legendary/Mythic items can still be reforged from here:
    // checking "Reforge" unlocks exactly one affix, same as a fresh craft.
    // This must be set BEFORE renderRarityState() below, since it decides
    // which rarity list (and therefore whether the Reforge checkbox +
    // effect fields get built into the DOM at all) is matched against.
    const rarityKey = (item.rarity || '').toLowerCase();
    const canReforge = rarityKey === 'legendary' || rarityKey === 'mythic';
    isCatalogLockedCraft = canReforge;

    nameInput.value = item.name || '';
    typeInput.value = item.type || '';
    rarityInput.value = item.rarity || '';
    if(typeof setDepthCustomEnabled === 'function') setDepthCustomEnabled(!!item.depthCustom, item.depth);
    else syncCraftDepthFromYourDepth();
    qualityInput.value = item.quality || '';
    scoreInput.value = item.score || '';


    // Restore "Exact item" mode BEFORE renderAffixes() so the freshly built
    // value fields come out unlocked (rather than auto-derived + disabled)
    // for an item that was originally scored from exact, typed-in values.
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

    if(scoreExactCheckboxEl && scoreExactCheckboxEl.checked){
      // Score itself is a manually-known exact value - keep it as stored.
      scoreInput.value = item.score || scoreInput.value;
    } else if(exactItemCheckboxEl && exactItemCheckboxEl.checked && typeof applyQualityToValues === 'function'){
      // Exact mode's affix values were just restored above and must not be
      // re-derived - but Score still needs recomputing from them.
      applyQualityToValues();
    } else {
      // renderAffixes() recomputes via the formula - reassert the item's
      // actual stored Score in case of any rounding drift.
      scoreInput.value = item.score || scoreInput.value;
    }

    const effectNameEl = document.getElementById('craft-effect-name');
    const effectDescEl = document.getElementById('craft-effect-description');
    const reforgeEl = document.getElementById('craft-reforge');
    if(effectNameEl) effectNameEl.value = item.effectName || '';
    if(effectDescEl){ effectDescEl.value = item.effectDescription || ''; autoGrowTextarea(effectDescEl); }
    const forgedEl = document.getElementById('craft-forged');
    if(forgedEl) forgedEl.checked = !!item.forged;

    craftStatsRow.classList.remove('stats-hidden');
    craftSubmitBtn.textContent = 'Save Changes';
    craftSubmitHint.textContent = '';
    craftSubmitHint.className = 'craft-submit-hint';

    // "Add to Build" only makes sense when the item being edited lives in
    // "Other" (i.e. isn't already in "Items in your build") - offers a way
    // to copy it over without leaving the Other entry.
    const craftAddToBuildBtn = document.getElementById('craft-add-to-build');
    if(craftAddToBuildBtn) craftAddToBuildBtn.hidden = !otherItemsRegistry.has(id);

    craftPanel.classList.add('open');
    revealCraftPanel();

    setCraftIdentityLocked(true);

    // Affixes stay locked on edit for Legendary/Mythic (unlockable only via
    // the "Reforge" single-slot mechanic below). Common/Rare/Epic items get
    // their affixes freely editable.
    if(!canReforge){
      unlockAllAffixes();
    }

    if(reforgeEl){
      reforgeEl.disabled = !canReforge;
      if(canReforge){
        wireReforgeCheckbox(); // resets checked=false, reforgeAffixIndex=null
        if(item.reforged){
          reforgeEl.checked = true;
          setReforgePickableState(true);
          if(typeof item.reforgedAffixIndex === 'number'){
            setReforgeAffixTarget(item.reforgedAffixIndex);
          }
        }
      }
    }
  }

  // Editing starts with a double tap on an item row, usually far down a
  // long list. On phones (both orientations) the Craft panel then sits
  // well above the screen - measured at 844x390 with 40 items: its top
  // at -132 px, at 390x844: -981 px - so the edit seemed to do nothing.
  // Brings the panel's top into view, only when it isn't already.
  function revealCraftPanel(){
    const top = craftPanel.getBoundingClientRect().top;
    if(top >= 0 && top <= window.innerHeight * 0.5) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: Math.max(0, window.scrollY + top - 8), behavior: reduce ? 'auto' : 'smooth' });
  }

  function cancelEdit(){
    editingItemId = null;
    craftSubmitBtn.textContent = 'Add to Build';
    isCatalogLockedCraft = false;
    setCraftIdentityLocked(false);
    const craftAddToBuildBtn = document.getElementById('craft-add-to-build');
    if(craftAddToBuildBtn) craftAddToBuildBtn.hidden = true;
  }

  // Wipes every field in the Craft an Item form back to its empty/default
  // state - used both after a successful "Add to Build" and by the Cancel
  // button, so Cancel always leaves the form blank for next time.
  function resetCraftForm(){
    if(typeof setDepthCustomEnabled === 'function') setDepthCustomEnabled(false);
    else syncCraftDepthFromYourDepth();
    qualityInput.value = '';
    scoreInput.value = '';
    craftStatsRow.classList.add('stats-hidden');

    const exactItemCheckboxEl = document.getElementById('craft-exact-item');
    if(exactItemCheckboxEl){
      exactItemCheckboxEl.checked = false;
      if(typeof setExactItemMode === 'function') setExactItemMode(false);
    }

    const scoreExactCheckboxEl = document.getElementById('craft-score-exact');
    if(scoreExactCheckboxEl){
      scoreExactCheckboxEl.checked = false;
      if(typeof setScoreExactMode === 'function') setScoreExactMode(false);
    }

    nameInput.value = '';
    autoFilledName = null;
    typeInput.value = '';
    rarityInput.value = '';
    isCatalogLockedCraft = false;
    setCraftIdentityLocked(false);
    renderAffixes();
    renderRarityState();

    craftSubmitHint.textContent = '';
  }

  function setCraftIdentityLocked(locked){
    nameInput.disabled = locked;
    typeInput.disabled = locked;
    rarityInput.disabled = locked;

    document.querySelectorAll('.craft-affix-input').forEach(input => {
      input.disabled = locked;
    });

    const effectNameEl = document.getElementById('craft-effect-name');
    const effectDescEl = document.getElementById('craft-effect-description');
    if(effectNameEl) effectNameEl.disabled = locked;
    if(effectDescEl) effectDescEl.disabled = locked;

    document.querySelectorAll('#combo-name, #combo-type, #combo-rarity, .craft-affix-field .craft-combo').forEach(combo => {
      combo.classList.toggle('locked', locked);
    });
  }

  // When a catalog (predefined Legendary/Mythic) item is loaded into the
  // craft panel, its identity is fully locked. Checking "Reforge" lets the
  // user pick ANY ONE affix slot (via its "Reforge this" button) to unlock
  // for editing; picking a different slot re-locks the previous one, so at
  // most one affix is ever editable at a time.
  let reforgeAffixIndex = null;

  function lockAllAffixes(){
    affixList.querySelectorAll('.craft-affix-field').forEach(field => {
      const input = field.querySelector('.craft-affix-input');
      const combo = field.querySelector('.craft-combo');
      if(input) input.disabled = true;
      if(combo) combo.classList.add('locked');
      field.classList.remove('craft-affix-reforge-target');
    });
  }

  function unlockAllAffixes(){
    affixList.querySelectorAll('.craft-affix-field').forEach(field => {
      const input = field.querySelector('.craft-affix-input');
      const combo = field.querySelector('.craft-combo');
      if(input) input.disabled = false;
      if(combo) combo.classList.remove('locked');
      field.classList.remove('craft-affix-reforge-target');
    });
  }

  function setReforgeAffixTarget(index){
    reforgeAffixIndex = index;
    lockAllAffixes();

    affixList.querySelectorAll('.craft-affix-field').forEach(field => {
      const isTarget = Number(field.dataset.affixIndex) === index;
      // Only the chosen affix keeps its "Reforge this" -> "Reforged" button
      // visible; the buttons on every other (still-locked) affix disappear.
      field.classList.toggle('reforge-pickable', isTarget);
      const btn = field.querySelector('.craft-affix-pick-btn');
      if(btn) btn.textContent = isTarget ? 'Reforged' : 'Reforge this';
    });

    const field = affixList.querySelector(`.craft-affix-field[data-affix-index="${index}"]`);
    if(!field) return;

    const input = field.querySelector('.craft-affix-input');
    const combo = field.querySelector('.craft-combo');
    if(input) input.disabled = false;
    if(combo) combo.classList.remove('locked');
    field.classList.add('craft-affix-reforge-target');
  }

  function setReforgePickableState(pickable){
    reforgeAffixIndex = null;
    affixList.querySelectorAll('.craft-affix-field').forEach(field => {
      field.classList.toggle('reforge-pickable', pickable);
      const btn = field.querySelector('.craft-affix-pick-btn');
      if(btn) btn.textContent = 'Reforge this';
    });
    lockAllAffixes();
  }

  function wireReforgeCheckbox(){
    const reforgeEl = document.getElementById('craft-reforge');
    if(!reforgeEl) return;

    reforgeEl.checked = false;
    reforgeEl.disabled = false;
    reforgeAffixIndex = null;

    reforgeEl.addEventListener('change', () => {
      if(!isCatalogLockedCraft) return;
      setReforgePickableState(reforgeEl.checked);
    });
  }

  // Tracks whether the panel currently holds a locked catalog item (as
  // opposed to a free-craft or an in-build edit), so the Reforge checkbox
  // knows whether it's allowed to unlock an affix slot.
  let isCatalogLockedCraft = false;

