  // =========================================================
  // RESTORE ON LOAD
  // - "Other" is fully independent: it always restores automatically,
  //   and is never touched by the banner below (Yes/No) or by clearing
  //   the build. Its items persist until removed by hand.
  // - "Items in your build" (+ equipped slots) restore only after the
  //   person confirms via the banner.
  // =========================================================
  function restoreItemsFromStorage(){
    const saved = loadItemsFromStorage();
    if(!saved.length) return;

    let maxNumericId = 0;
    saved.forEach(({ id, data }) => {
      if(!data || !data.name || !id) return;
      addItemToBuildList(data, id);
      const numeric = parseInt(id, 10);
      if(!isNaN(numeric) && numeric > maxNumericId) maxNumericId = numeric;
    });
    itemIdCounter = Math.max(itemIdCounter, maxNumericId);
  }

  function restoreOtherItemsFromStorage(){
    const saved = loadOtherItemsFromStorage();
    if(!saved.length) return;

    let maxNumericId = 0;
    saved.forEach(({ id, data }) => {
      if(!data || !data.name || !id) return;
      addItemToOtherList(data, id);
      const match = /^other-(\d+)$/.exec(id);
      if(match){
        const numeric = parseInt(match[1], 10);
        if(!isNaN(numeric) && numeric > maxNumericId) maxNumericId = numeric;
      }
    });
    otherItemIdCounter = Math.max(otherItemIdCounter, maxNumericId);
  }

  // Same key as PET_STORAGE_KEY in 25-battle-pet.js (loads later).
  const PET_STORAGE_KEY_APP = 'justbuild_pet';

  function showUnsavedBuildNotice(){
    const savedItems = loadItemsFromStorage();
    let savedPet = null;
    try{ savedPet = JSON.parse(localStorage.getItem(PET_STORAGE_KEY_APP) || 'null'); } catch(e){ savedPet = null; }
    const hasPet = !!(savedPet && savedPet.speciesId);
    if(!savedItems.length && !hasPet) return; // nothing saved - nothing to offer

    const banner = document.createElement('div');
    banner.className = 'unsaved-build-banner';
    banner.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:9999;'
      + 'background:var(--card-bg, #1b1b1f);color:var(--text, #eee);border:1px solid var(--border-color, #444);'
      + 'border-radius:10px;padding:12px 16px;display:flex;align-items:center;gap:14px;'
      + 'box-shadow:0 8px 24px rgba(0,0,0,0.4);font-size:calc(14px * var(--font-scale, 1));max-width:92vw;';
    banner.innerHTML = `
      <span>You had an unsaved build. Would you like to restore it?</span>
      <button type="button" class="unsaved-build-yes" style="cursor:pointer;padding:6px 14px;border-radius:6px;border:1px solid var(--accent,#7a4a12);background:var(--accent,#ff9a3c);color:#111;font-weight:600;">Yes</button>
      <button type="button" class="unsaved-build-no" style="cursor:pointer;padding:6px 14px;border-radius:6px;border:1px solid var(--border-color,#444);background:transparent;color:inherit;">No</button>
    `;
    document.body.appendChild(banner);

    banner.querySelector('.unsaved-build-yes').addEventListener('click', () => {
      // Restore the item list first, so equipped slots have something to
      // resolve their itemId references against.
      restoreItemsFromStorage();

      const equippedData = loadEquippedFromStorage();
      if(equippedData){
        const restorable = Object.entries(equippedData).filter(
          ([, itemId]) => itemId && itemsRegistry.has(itemId)
        );
        restorable.forEach(([slotKey, itemId]) => equippedBySlot.set(slotKey, itemId));
        refreshAllEquippedSlots();
        saveEquippedToStorage();
      }

      // Notes text (see NOTES_STORAGE_KEY in 04-equipment-slots.js).
      const notesEl = document.getElementById('build-notes-textarea');
      if(notesEl) notesEl.value = loadNotesFromStorage();

      // Battle pet (25-battle-pet.js keeps it hidden until now).
      if(typeof window.__restoreBattlePetFromStorage === 'function') window.__restoreBattlePetFromStorage();

      // The PvP / Off / Dungeon switch as it was (with a lineup, its tabs
      // come back with it - 46-equipment-lineup.js).
      const savedMode = typeof window.__loadSavedNormMode === 'function' ? window.__loadSavedNormMode() : null;
      if(savedMode && typeof window.__setNormMode === 'function') window.__setNormMode(savedMode);
      // (the Raid Wars lineup, if it was open)
      if(typeof window.__restoreRaidLineup === 'function') window.__restoreRaidLineup();

      banner.remove();
    });

    banner.querySelector('.unsaved-build-no').addEventListener('click', () => {
      // Only the build + equipped slots are discarded - "Other" is
      // independent and is never cleared from here.
      localStorage.removeItem(ITEMS_STORAGE_KEY);
      localStorage.removeItem(EQUIPPED_STORAGE_KEY);
      localStorage.removeItem(NOTES_STORAGE_KEY);
      localStorage.removeItem('justbuild_norm_mode');
      // The pet goes with the build - unless one was picked meanwhile.
      if(!(typeof window.__getBattlePet === 'function' && window.__getBattlePet())) localStorage.removeItem(PET_STORAGE_KEY_APP);
      banner.remove();
    });
  }

  // Resolves a ?cbuild=<id> Community Build "Copy Link" (see the
  // community-build-share-btn wiring in 12-community-builds.js) on
  // page load. Strips the param first regardless of outcome - same
  // reasoning as importBuildFromShareLink() below: a stale/deleted-
  // build link shouldn't keep re-attempting itself on every reload.
  //
  // Defined here rather than in 12-community-builds.js because this
  // needs to run - and claim the "don't also show the restore banner"
  // slot below - before that file has even loaded (script tags execute
  // in order; 12 loads after 09). Only the id-lookup fetch() itself
  // happens synchronously from here; the actual loadBuildSnapshot() /
  // recordCommunityBuildLoad() calls are deferred into the fetch's
  // .then(), which only runs once the browser is idle again - by then
  // every script (including 11 and 12, which define those two
  // functions) has finished loading, so the typeof checks below
  // resolve correctly despite the load-order gap.
  function importCommunityBuildFromShareLink(){
    const url = new URL(window.location.href);
    const id = url.searchParams.get('cbuild');
    if(!id) return false;

    url.searchParams.delete('cbuild');
    window.history.replaceState({}, '', url.toString());

    fetch(`/api/community-builds/${encodeURIComponent(id)}`)
      .then(async res => {
        if(!res.ok){
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }
        return res.json();
      })
      .then(build => {
        if(typeof loadBuildSnapshot === 'function') loadBuildSnapshot(build, { fromCommunity: true });
        if(typeof recordCommunityBuildLoad === 'function') recordCommunityBuildLoad(build.id);
      })
      .catch(e => {
        alert("Couldn't open that build link: " + (e.message || 'it may have been deleted.'));
      });

    return true;
  }

  // Each step below is independent (restoring "Other" items, resolving a
  // share link, showing the "restore your build?" banner, fetching the
  // catalog/formulas) - wrapped individually so a failure in one (e.g.
  // a corrupted/old-format "Other" item that throws while rendering)
  // can't silently take out everything after it in this file, including
  // the restore banner and the catalog/formula fetches below it.
  try{
    restoreOtherItemsFromStorage();
  } catch(e){
    console.error('[app-init] restoreOtherItemsFromStorage failed:', e);
  }

  // A ?build=<code> (local Share Link) or ?cbuild=<id> (Community Build
  // "Copy Link") takes priority over the "restore your unsaved build?"
  // banner below - if someone opened a link a friend sent them, they
  // want THAT build loaded, not a prompt about whatever they were
  // working on last time.
  // Runs once every script has loaded (DOMContentLoaded): a link's build
  // needs loadBuildSnapshot (11-local-builds.js) and the PvP / Dungeon
  // lineup (46-equipment-lineup.js), which load after this file - opened
  // earlier, a lineup came in as kit 1 only and a ?build= code as nothing.
  function openShareLinkOrRestoreNotice(){
    try{
      if(importCommunityBuildFromShareLink()){
        // handled above - don't also show the restore banner.
      } else if(typeof importBuildFromShareLink === 'function' && importBuildFromShareLink()){
        // handled above - a ?build= / ?sb= param was present (valid or
        // not), so don't also show the restore banner.
      } else showUnsavedBuildNotice();
    } catch(e){
      console.error('[app-init] share-link import / restore-banner setup failed:', e);
      // Still worth trying to show the restore banner even if the
      // share-link resolution above blew up partway through.
      try{ showUnsavedBuildNotice(); } catch(e2){ console.error('[app-init] showUnsavedBuildNotice failed:', e2); }
    }
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openShareLinkOrRestoreNotice, { once: true });
  else openShareLinkOrRestoreNotice();

  // ---- CATALOG: kick off the Legendary/Mythic fetch last, once every
  // module above has had a chance to call registerCatalogReadyHook(). ----
  try{
    fetchCatalogFromServer();
  } catch(e){
    console.error('[app-init] fetchCatalogFromServer failed:', e);
  }

  // ---- STAT FORMULAS: fetch the (possibly admin-edited) Equipment tab
  // formula params. Starts from built-in defaults so the panel is never
  // blank while this is in flight; recomputes the visible stats once it
  // resolves (see fetchFormulasFromServer() in 04-equipment-slots.js).
  try{
    fetchFormulasFromServer();
  } catch(e){
    console.error('[app-init] fetchFormulasFromServer failed:', e);
  }

  // ---- AFFIX POOLS: fetch the (possibly admin-edited) "which affixes
  // can roll on this item type" lists for the Craft form. Starts from
  // the built-in AFFIX_POOL defaults so the form works immediately
  // while this is in flight (see fetchAffixPoolsFromServer() in
  // 02-craft-form.js).
  try{
    fetchAffixPoolsFromServer();
  } catch(e){
    console.error('[app-init] fetchAffixPoolsFromServer failed:', e);
  }

// Maintenance mode (server/lib/maintenance.js): an open page checks once
// a minute and reloads into the "Just Build is currently Offline" page
// when an admin turns it on. Admins keep using the site.
(function(){
  setInterval(() => {
    if(document.hidden) return;
    fetch('/api/maintenance', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if(d && d.maintenance && !d.bypass) location.reload(); })
      .catch(() => {});
  }, 60000);
})();
