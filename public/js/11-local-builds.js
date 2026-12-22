  // =========================================================
  // LOCAL BUILDS - save/list/load/delete snapshots of a build in
  // localStorage, shown in the "Local Builds" tab.
  //
  // The "Save" button in the Build menu opens the Save/Edit Build modal
  // (name + description), which calls saveLocalBuild() on submit. Each
  // card's "Load" button calls loadLocalBuild(), which wipes the current
  // equipped gear + "Items in your build" (same scope as "New Build")
  // and restores the snapshot in its place. "Edit" reopens the same
  // modal pre-filled to rename/redescribe a saved build in place
  // (updateLocalBuildMeta). "Make Public" calls publishLocalBuild(),
  // which POSTs the snapshot to the server-side Community Builds list
  // (see 12-community-builds.js). This file wires up:
  //   - reading/writing the local-builds list in localStorage
  //   - rendering that list (empty state included) on the Local Builds tab
  //   - Load / Edit / Delete / Make Public actions on already-saved cards
  //   - the shared Save/Edit modal used by both Save and Edit
  //
  // A saved build snapshot shape:
  // {
  //   id: string,                 // unique id, e.g. "build-<timestamp>"
  //   name: string,                // user-facing name (defaults to mastery label)
  //   mastery: string,             // archetype heading text, e.g. "Frost Mastery"
  //   description: string,         // optional user-facing description/blurb.
  //                                 // Carried over read-only when published to
  //                                 // Community Builds (see publishLocalBuild)
  //                                 // there's no way to edit it once public.
  //   savedAt: number,             // Date.now() at save time
  //   equipment: [                 // one entry per filled slot
  //     { slotKey: string, itemId: string, item: <item data> }
  //   ],
  //   items: [                     // full "Items in your build" list
  //     { id: string, data: <item data> }
  //   ],
  //   notes: string                // Notes textarea content
  // }
  // =========================================================

  // localStorage on a shared browser is per-DOMAIN, not per-account
  // if two different Discord accounts ever log into the same browser
  // (shared computer, testing multiple accounts, etc.), a single
  // un-namespaced key would silently hand user B whatever user A left
  // behind, and vice versa. Every read/write below goes through this
  // function instead of a fixed key, so each logged-in Discord account
  // gets its OWN bucket in this browser's localStorage - switching
  // accounts switches which bucket is read, so nobody ever sees
  // another account's local builds, even on a shared machine. Logged
  // out (or before __SESSION__ is available) falls back to a single
  // ":anon" bucket, matching the pre-login behavior this tab already
  // had (Local Builds works without logging in - only the server sync
  // requires it, see isLocalBuildsSessionLoggedIn above).
  function getLocalBuildsStorageKey(){
    const discordId = window.__SESSION__ && window.__SESSION__.loggedIn && window.__SESSION__.discordId;
    return discordId ? `justbuild_local_builds:${discordId}` : 'justbuild_local_builds:anon';
  }

  // ---- SERVER SYNC ----
  // Local Builds still live primarily in this browser's localStorage
  // (unchanged above/below), but every save/rename/delete is also
  // mirrored to the server under the caller's own Discord identity
  // (see server/routes/local-builds.js) - private to that account,
  // readable by an admin on request. Sync calls are fire-and-forget:
  // a failure here (offline, not logged in, DB hiccup) never blocks or
  // reverts the local save, since localStorage remains the source of
  // truth for this device.
  function isLocalBuildsSessionLoggedIn(){
    return !!(window.__SESSION__ && window.__SESSION__.loggedIn);
  }

  // ---- CROSS-DEVICE SYNC ----
  // Each stored build carries two sync marks:
  //   _dirty    changed on this device and not yet confirmed by the
  //             server (a token: a newer change gets a new one)
  //   _syncedAt the server's updatedAt of the copy this device holds
  // A build changed on another device (the server's updatedAt is newer
  // than _syncedAt) is taken from the server; a build changed here, or
  // never uploaded (saved logged out / offline), goes up; a build
  // deleted on another device (the server's deleted list) goes away. A
  // delete that could not reach the server waits in a queue. Groups
  // (empty ones too) and their order are shared the same way.
  const SYNC_FIELDS = ['name', 'mastery', 'masteryColor', 'description', 'notes', 'equipment', 'items', 'pet', 'dungeon',
    'savedAt', 'publishedId', 'tag', 'huntNo', 'folder', 'lineup', 'archived', 'siteTag', 'dpr', 'dprRounds'];
  function fromServerBuild(sb){
    const b = {};
    SYNC_FIELDS.forEach(k => { b[k] = sb[k]; });
    b.id = sb.id;
    b.savedAt = sb.savedAt || Date.now();
    b.equipment = sb.equipment || [];
    b.items = sb.items || [];
    b.notes = sb.notes || '';
    b.description = sb.description || '';
    b.publishedId = sb.publishedId || null;
    b.tag = sb.tag || null;
    b.huntNo = Number.isInteger(sb.huntNo) ? sb.huntNo : null;
    b.folder = typeof sb.folder === 'string' ? sb.folder : '';
    b.lineup = sb.lineup || null;
    b.archived = sb.archived === true;
    b.siteTag = sb.siteTag || '';
    b.pet = sb.pet || null;
    b.dungeon = sb.dungeon || null;
    b.dpr = sb.dpr != null ? sb.dpr : null;
    b.dprRounds = sb.dprRounds != null ? sb.dprRounds : null;
    b._syncedAt = sb.updatedAt || Date.now();
    return b;
  }
  // Changes one stored build in place (by id); returns it, or null.
  function patchStoredBuild(id, fn){
    const builds = loadLocalBuilds();
    const b = builds.find(x => x.id === id);
    if(!b) return null;
    fn(b);
    saveLocalBuildsList(builds);
    return b;
  }

  // opts.stampSiteTag: this save replaced the build's gear ("Update
  // Gear"), so it takes the site's current Build Tag. A brand-new build
  // takes it anyway. The server alone decides the tag
  // (server/lib/build-tag.js); the browser only stores what it answers.
  function syncLocalBuildToServer(build, opts){
    if(!build) return;
    const token = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    // (marked first: logged out or offline, the next sync uploads it)
    patchStoredBuild(build.id, b => { b._dirty = token; });
    pushBuildToServer(build.id, token, !!(opts && opts.stampSiteTag));
  }
  function pushBuildToServer(buildId, token, stampSiteTag){
    if(!isLocalBuildsSessionLoggedIn()) return Promise.resolve(false);
    const build = loadLocalBuilds().find(b => b.id === buildId);
    if(!build) return Promise.resolve(false);
    return fetch('/api/local-builds/' + encodeURIComponent(build.id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: build.name,
        mastery: build.mastery,
        masteryColor: build.masteryColor,
        description: build.description,
        notes: build.notes,
        equipment: build.equipment,
        items: build.items,
        pet: build.pet || null,
        dungeon: build.dungeon || null,
        savedAt: build.savedAt,
        publishedId: build.publishedId || null,
        tag: build.tag || null,
        folder: build.folder || '',
        lineup: build.lineup || null,
        archived: build.archived === true,
        dpr: build.dpr != null ? build.dpr : null,
        dprRounds: build.dprRounds != null ? build.dprRounds : null,
        stampSiteTag
      })
    })
      .then(res => res.ok ? res.json() : res.json().catch(() => ({})).then(d => {
        // (refused: kept on this device, marked with why, shown on its card)
        const why = (d && d.error) || ('HTTP ' + res.status);
        patchStoredBuild(buildId, b => { b._syncError = why; });
        noteSyncState();
        return null;
      }))
      .then(saved => {
        if(!saved) return false;
        let redraw = false;
        patchStoredBuild(buildId, b => {
          delete b._syncError;
          // (a newer change made meanwhile keeps its own mark)
          if(b._dirty === token) delete b._dirty;
          if(saved.updatedAt) b._syncedAt = saved.updatedAt;
          const hunt = Number.isInteger(saved.huntNo) ? saved.huntNo : null;
          if(typeof saved.siteTag === 'string' && ((b.siteTag || '') !== saved.siteTag || (b.huntNo || null) !== hunt)){
            b.siteTag = saved.siteTag;
            b.huntNo = hunt;
            redraw = true;
          }
        });
        if(redraw) renderLocalBuildsList(false);
        noteSyncState();
        return true;
      })
      .catch(() => { noteSyncState(); return false; /* offline - the build stays marked and goes up on the next sync */ });
  }

  // Deletes that have not reached the server yet (logged out, offline).
  function pendingDeletesKey(){ return getLocalBuildsStorageKey() + '|deleted'; }
  function loadPendingDeletes(){
    try{
      const v = JSON.parse(localStorage.getItem(pendingDeletesKey()) || '[]');
      return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
    } catch(e){ return []; }
  }
  function savePendingDeletes(list){
    try{ localStorage.setItem(pendingDeletesKey(), JSON.stringify([...new Set(list)].slice(-500))); } catch(e){ /* ignore */ }
  }
  function deleteLocalBuildFromServer(buildId){
    savePendingDeletes(loadPendingDeletes().concat([buildId]));
    sendDeleteToServer(buildId);
  }
  function sendDeleteToServer(buildId){
    if(!isLocalBuildsSessionLoggedIn()) return Promise.resolve(false);
    return fetch('/api/local-builds/' + encodeURIComponent(buildId), { method: 'DELETE' })
      .then(res => {
        if(!res.ok && res.status !== 404) return false;
        savePendingDeletes(loadPendingDeletes().filter(x => x !== buildId));
        return true;
      })
      .catch(() => false);
  }

  // Recently deleted (this device): every build removed here - by its
  // Delete button or because another device deleted it - is kept 30 days
  // (at most 50) and can be put back. Put back, it goes to the account
  // again as a new save.
  const TRASH_DAYS = 30, TRASH_MAX = 50;
  function trashKey(){ return getLocalBuildsStorageKey() + '|trash'; }
  function loadTrash(){
    try{
      const v = JSON.parse(localStorage.getItem(trashKey()) || '[]');
      const cut = Date.now() - TRASH_DAYS * 864e5;
      return Array.isArray(v) ? v.filter(t => t && t.build && t.at > cut) : [];
    } catch(e){ return []; }
  }
  function saveTrash(list){
    // (storage full: drop the oldest until it fits)
    for(let l = list.slice(-TRASH_MAX); l.length; l = l.slice(1)){
      try{ localStorage.setItem(trashKey(), JSON.stringify(l)); return; } catch(e){ /* smaller */ }
    }
    try{ localStorage.removeItem(trashKey()); } catch(e){ /* ignore */ }
  }
  function toTrash(builds, why){
    if(!builds.length) return;
    const t = loadTrash().filter(x => !builds.some(b => b.id === x.build.id));
    builds.forEach(b => t.push({ at: Date.now(), why, build: b }));
    saveTrash(t);
  }
  function restoreFromTrash(id){
    const t = loadTrash();
    const hit = t.find(x => x.build.id === id);
    if(!hit) return false;
    const builds = loadLocalBuilds().filter(b => b.id !== id);
    const b = Object.assign({}, hit.build);
    delete b._syncedAt; delete b._syncError;
    b._dirty = 'restored-' + Date.now();
    builds.unshift(b);
    if(!saveLocalBuildsList(builds)) return false;
    saveTrash(t.filter(x => x.build.id !== id));
    savePendingDeletes(loadPendingDeletes().filter(x => x !== id));
    renderLocalBuildsList(false);
    pushBuildToServer(b.id, b._dirty, false);
    return true;
  }
  window.__localBuildsTrash = { list: loadTrash, restore: restoreFromTrash };

  // Groups and their order, shared by the player's devices: { dirty,
  // syncedAt } of this device's copy (per account).
  function prefsStateKey(){ return getLocalBuildsStorageKey() + '|groups-sync'; }
  function loadPrefsState(){
    try{ const v = JSON.parse(localStorage.getItem(prefsStateKey()) || 'null'); return v && typeof v === 'object' ? v : {}; } catch(e){ return {}; }
  }
  function savePrefsState(v){
    try{ localStorage.setItem(prefsStateKey(), JSON.stringify(v)); } catch(e){ /* ignore */ }
  }
  let prefsPushTimer = null;
  // Called by saveCustomGroups / saveGroupOrder: this device changed them.
  function markGroupPrefsChanged(){
    const st = loadPrefsState();
    st.dirty = Date.now();
    savePrefsState(st);
    clearTimeout(prefsPushTimer);
    prefsPushTimer = setTimeout(pushGroupPrefs, 800);
  }
  function pushGroupPrefs(){
    if(!isLocalBuildsSessionLoggedIn()) return Promise.resolve(false);
    const token = loadPrefsState().dirty;
    return fetch('/api/local-builds/prefs', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groups: loadCustomGroups(), groupOrder: loadGroupOrder() })
    })
      .then(res => res.ok ? res.json() : null)
      .then(saved => {
        if(!saved) return false;
        const st = loadPrefsState();
        if(st.dirty === token) delete st.dirty;
        st.syncedAt = saved.updatedAt;
        savePrefsState(st);
        return true;
      })
      .catch(() => false);
  }
  // The server's groups into this device. First time on this device:
  // both sides' groups are kept (and uploaded); later the newer side wins.
  function mergeGroupPrefs(sp){
    const st = loadPrefsState();
    const localGroups = loadCustomGroups(), localOrder = loadGroupOrder();
    if(st.dirty) return 'push';
    if(!sp) return (localGroups.length || localOrder.length) ? 'push' : null;
    if(st.syncedAt && sp.updatedAt <= st.syncedAt) return null;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if(!st.syncedAt){
      const groups = [...sp.groups], order = [...sp.groupOrder];
      localGroups.forEach(g => { if(!groups.some(x => x.toLowerCase() === g.toLowerCase())) groups.push(g); });
      localOrder.forEach(o => { if(!order.includes(o)) order.push(o); });
      writeGroupPrefs(groups, order);
      savePrefsState({ syncedAt: sp.updatedAt });
      if(!same(groups, sp.groups) || !same(order, sp.groupOrder)){ savePrefsState({ syncedAt: sp.updatedAt, dirty: Date.now() }); return 'push+redraw'; }
      return 'redraw';
    }
    writeGroupPrefs(sp.groups, sp.groupOrder);
    savePrefsState({ syncedAt: sp.updatedAt });
    return 'redraw';
  }

  // Brings this device in line with the server (and the server with
  // this device): on page load, and again when the tab comes back into
  // view (at most every 20 s) - so a change made on the phone shows on
  // the computer without a reload.
  let syncRunning = false, lastSyncAt = 0;
  // Returns { ok, up, down, removed, failed } (null when it did not run).
  async function mergeServerBuildsIntoLocal(force){
    if(syncRunning || !isLocalBuildsSessionLoggedIn()) return null;
    if(!force && Date.now() - lastSyncAt < 20000) return null;
    const stats = { ok: false, up: 0, down: 0, removed: 0, failed: 0 };
    syncRunning = true;
    lastSyncAt = Date.now();
    try{
      // Deletes made here that have not reached the server yet.
      for(const id of loadPendingDeletes()) await sendDeleteToServer(id);
      const res = await fetch('/api/local-builds');
      if(!res.ok){ stats.error = res.status === 403 ? 'your account has no access yet' : 'the server answered ' + res.status; return stats; }
      const data = await res.json();
      const serverBuilds = Array.isArray(data.builds) ? data.builds : [];
      const deletedElsewhere = new Set((Array.isArray(data.deleted) ? data.deleted : []).map(d => d && d.id));
      const pending = new Set(loadPendingDeletes());

      const localBuilds = loadLocalBuilds();
      const localById = new Map(localBuilds.map(b => [b.id, b]));
      const onServer = new Set();
      const toPush = [];
      let changed = false;

      serverBuilds.forEach(sb => {
        onServer.add(sb.id);
        if(pending.has(sb.id)) return;
        const known = localById.get(sb.id);
        if(!known){
          localBuilds.push(fromServerBuild(sb));
          stats.down++;
          changed = true;
          return;
        }
        // Changed here and not uploaded yet: this copy goes up.
        if(known._dirty){ toPush.push(known); return; }
        // Already the server's copy.
        if(known._syncedAt && sb.updatedAt && sb.updatedAt <= known._syncedAt) return;
        // Changed on another device (or never compared): the server's copy.
        Object.assign(known, fromServerBuild(sb));
        stats.down++;
        changed = true;
      });
      for(let i = localBuilds.length - 1; i >= 0; i--){
        const b = localBuilds[i];
        if(onServer.has(b.id)) continue;
        // Deleted on another device and not changed here since: gone here too.
        if(deletedElsewhere.has(b.id) && !b._dirty){
          toTrash(localBuilds.splice(i, 1), 'deleted on another device');
          stats.removed++;
          changed = true;
          continue;
        }

        // Only on this device (saved logged out, offline, or before the
        // sync existed): it goes up.
        toPush.push(b);
      }

      if(changed){
        localBuilds.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        saveLocalBuildsList(localBuilds);
      }
      const prefs = mergeGroupPrefs(data.prefs || null);
      if(changed || (prefs && prefs.includes('redraw'))) renderLocalBuildsList(false);
      if(prefs && prefs.includes('push')) await pushGroupPrefs();
      for(const b of toPush) if(await pushBuildToServer(b.id, b._dirty, false)) stats.up++; else stats.failed++;
      lastSyncOk = Date.now();
      stats.ok = true;
    } catch(e){ stats.error = 'no connection'; /* the local copy still works on its own */ }
    finally { syncRunning = false; noteSyncState(); }
    return stats;
  }
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') mergeServerBuildsIntoLocal(); });
  window.addEventListener('focus', () => mergeServerBuildsIntoLocal());
  // (an open tab follows the other devices too: every minute while shown)
  setInterval(() => { if(document.visibilityState === 'visible') mergeServerBuildsIntoLocal(); }, 60000);

  // The line under the Local Builds heading: where the builds are kept,
  // any that did not reach the account (with why), Sync devices, and the
  // builds deleted lately (Restore).
  let lastSyncOk = 0, syncNote = '', trashOpen = false;
  function syncDevicesNow(btn){
    if(btn) btn.disabled = true;
    syncNote = 'Syncing…';
    noteSyncState();
    mergeServerBuildsIntoLocal(true).then(st => {
      if(!st){ syncNote = 'A sync is already running - try again in a moment.'; }
      else if(!st.ok){ syncNote = `Could not sync: ${st.error || 'no connection'}. Nothing was removed; your builds stay on this device.`; }
      else {
        const parts = [];
        if(st.up) parts.push(`${st.up} sent to your account`);
        if(st.down) parts.push(`${st.down} brought from your account`);
        if(st.removed) parts.push(`${st.removed} deleted on another device (in Recently deleted)`);
        if(st.failed) parts.push(`${st.failed} could not be sent`);
        syncNote = 'Synced' + (parts.length ? ': ' + parts.join(', ') : ' - everything was already the same') + '.';
      }
      noteSyncState();
    });
  }
  function noteSyncState(){
    const el = document.getElementById('local-builds-sync');
    if(!el) return;
    el.innerHTML = '';
    const line = document.createElement('p');
    line.className = 'local-builds-sync-line';
    el.appendChild(line);
    const btn = (label, title, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'local-builds-sync-btn'; x.textContent = label; if(title) x.title = title; x.addEventListener('click', () => fn(x)); return x; };
    const trash = loadTrash();
    if(!isLocalBuildsSessionLoggedIn()){
      el.className = 'local-builds-sync';
      line.textContent = 'Kept in this browser only. Log in with Discord to keep your builds on your account, the same on every device. ';
    } else {
      const builds = loadLocalBuilds();
      const waiting = builds.filter(b => b._dirty || b._syncError || !b._syncedAt);
      const refused = waiting.filter(b => b._syncError);
      const nDel = loadPendingDeletes().length;
      if(!waiting.length && !nDel){
        el.className = 'local-builds-sync ok';
        line.textContent = 'Saved to your Discord account - the same on every device' + (lastSyncOk ? ` · synced ${new Date(lastSyncOk).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '') + '. ';
      } else {
        el.className = 'local-builds-sync warn';
        const n = waiting.length || nDel;
        line.textContent = `${n} build${n === 1 ? '' : 's'} ${waiting.length ? 'not saved to your account' : 'deletes not sent'}${refused.length ? ` - ${String(refused[0]._syncError).replace(/\.$/, '')}` : ' yet'}. `;
      }
      line.appendChild(btn('Sync devices', 'Sends every build of this device to your account and brings every build of your account here. Nothing is removed (a build deleted on another device goes to Recently deleted).', syncDevicesNow));
    }
    // Builds saved in this browser while logged out (the ":anon" list):
    // offered to the account, never moved on their own (a shared computer)
    if(isLocalBuildsSessionLoggedIn()){
      let anon = [];
      try{ anon = JSON.parse(localStorage.getItem('justbuild_local_builds:anon') || '[]') || []; } catch(e){ anon = []; }
      const mine = new Set(loadLocalBuilds().map(b => b.id));
      const add = Array.isArray(anon) ? anon.filter(b => b && b.id && !mine.has(b.id)) : [];
      if(add.length) line.appendChild(btn(`Add ${add.length} build${add.length === 1 ? '' : 's'} saved while logged out`, 'Builds saved in this browser before you logged in: copies them to your account (they stay in this browser too)', () => {
        const list = loadLocalBuilds();
        add.forEach(b => { const c = Object.assign({}, b); delete c._syncedAt; delete c._syncError; c._dirty = 'anon-' + Date.now(); list.push(c); });
        list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        if(saveLocalBuildsList(list)){ renderLocalBuildsList(false); syncDevicesNow(null); }
      }));
    }
    if(trash.length) line.appendChild(btn(`Recently deleted (${trash.length})`, 'Builds deleted on this device, or on another one, in the last 30 days', () => { trashOpen = !trashOpen; noteSyncState(); }));
    if(syncNote){ const n = document.createElement('p'); n.className = 'local-builds-sync-note'; n.textContent = syncNote; el.appendChild(n); }
    if(trashOpen && trash.length){
      const ul = document.createElement('ul');
      ul.className = 'local-builds-trash';
      trash.slice().reverse().forEach(t => {
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = `${t.build.name || 'Untitled Build'} · ${t.why}, ${new Date(t.at).toLocaleDateString()} `;
        li.appendChild(name);
        li.appendChild(btn('Restore', 'Put it back in your builds (and on your account)', () => { if(restoreFromTrash(t.build.id)) { syncNote = `Restored "${t.build.name || 'Untitled Build'}".`; noteSyncState(); } }));
        ul.appendChild(li);
      });
      el.appendChild(ul);
    }
  }
  window.__noteLocalBuildsSync = noteSyncState;

  function loadLocalBuilds(){
    if(memBuilds) return memBuilds;
    try{
      const raw = localStorage.getItem(getLocalBuildsStorageKey());
      if(!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch(e){
      return [];
    }
  }

  // (this browser's storage full: logged in, the account keeps the builds
  // and this visit works from memory; logged out, the save fails as before)
  let memBuilds = null;
  function saveLocalBuildsList(builds){
    try{
      localStorage.setItem(getLocalBuildsStorageKey(), JSON.stringify(builds));
      memBuilds = null;
      return true;
    } catch(e){
      if(isLocalBuildsSessionLoggedIn()){ memBuilds = builds; return true; }
      // Storage unavailable (full, private browsing, etc.) - caller
      // should treat this as a failed save.
      return false;
    }
  }

  // Local Build descriptions are capped at the same length the server
  // enforces for Community Builds (see MAX_DESCRIPTION_LENGTH in
  // server/routes/community-builds.js), so a build never gets stuck
  // unpublishable because its description is too long.
  const MAX_DESCRIPTION_LENGTH = 200;
  // A Local Build's group ("folder"), same cap as the server's.
  const MAX_FOLDER_LENGTH = 40;
  function normalizeBuildFolder(v){
    return typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_FOLDER_LENGTH) : '';
  }

  // Snapshots the current mastery/equipment/items/notes into a single
  // build object and stores it. Not called from any button yet - kept
  // ready for when the Save button is turned on.
  function buildLocalBuildSnapshot(customName, customDescription, customTag, customFolder){
    const masteryEl = document.getElementById('build-archetype-heading');
    const mastery = masteryEl ? masteryEl.textContent.trim() : '';
    const masteryColor = masteryEl ? masteryEl.style.getPropertyValue('--archetype-color').trim() : '';

    const equipment = [];
    equippedBySlot.forEach((itemId, slotKey) => {
      const entry = itemsRegistry.get(itemId);
      if(!entry || !entry.data) return;
      equipment.push({ slotKey, itemId, item: entry.data });
    });

    const items = Array.from(itemsRegistry.entries()).map(([id, entry]) => ({ id, data: entry.data }));

    const notesEl = document.getElementById('build-notes-textarea');
    const notes = notesEl ? notesEl.value : '';

    return {
      id: 'build-' + Date.now(),
      name: (customName && customName.trim()) || uniqueBuildName(mastery || 'Untitled Build'),
      mastery,
      masteryColor,
      description: (customDescription && customDescription.trim().slice(0, MAX_DESCRIPTION_LENGTH)) || '',
      savedAt: Date.now(),
      equipment,
      items,
      notes,
      // Battle Simulations pet (25-battle-pet.js) - null when no pet.
      pet: typeof window.__getBattlePetSnapshot === 'function' ? window.__getBattlePetSnapshot() : null,
      // Season 1: the Dungeon kit rune, only when the build is saved with
      // the Equipment switch on Dungeon (null otherwise).
      dungeon: currentDungeonSnapshot(),
      publishedId: null,
      tag: normalizeBuildTag(customTag),
      // The player's own group in Local Builds ('' = none).
      folder: normalizeBuildFolder(customFolder),
      // Build Tag (Admin -> Site): filled in from the server's answer
      // to the sync below, never picked here - see pushBuildToServer.
      siteTag: '',
      // DPR vs Training Dummy for exactly this gear + pet (27-build-dpr.js),
      // null until calculated - saveLocalBuild() fills it in afterwards.
      dpr: currentBuildDpr().dpr,
      dprRounds: currentBuildDpr().dprRounds
    };
  }

  function currentDungeonSnapshot(){
    const on = typeof window.__getNormMode === 'function' && window.__getNormMode() === 'dungeon';
    if(!on || typeof window.__getDungeonRune !== 'function') return null;
    const r = window.__getDungeonRune();
    return { rune: r.rune || null, level: r.level || 1 };
  }

  function currentBuildDpr(){
    const d = typeof window.__getCurrentDpr === 'function' ? window.__getCurrentDpr() : null;
    return d ? { dpr: d.dpr, dprRounds: d.rounds } : { dpr: null, dprRounds: null };
  }

  // Score = max(1, round(average Score of equipped items)), the same
  // formula the Equipment tab's Score tile uses. Derived from the saved
  // equipment rather than stored, so builds saved before this still show
  // a Score.
  function buildScoreOf(build){
    const eq = build && Array.isArray(build.equipment) ? build.equipment : [];
    const scores = eq.map(e => {
      const raw = e && e.item ? e.item.score : null;
      const n = parseFloat(String(raw == null ? '' : raw).replace(/[^\d.-]/g, ''));
      return Number.isFinite(n) ? n : null;
    }).filter(n => n !== null);
    if(!scores.length) return null;
    return Math.max(1, Math.round(scores.reduce((a, b) => a + b, 0) / scores.length));
  }
  window.__buildScoreOf = buildScoreOf;

  // The saved build's items by slot, as the build-power request takes them.
  function buildSlotsOf(build){
    const slots = {};
    (build && Array.isArray(build.equipment) ? build.equipment : []).forEach(e => {
      if(e && e.slotKey && e.item) slots[e.slotKey] = e.item;
    });
    return slots;
  }

  // The game's Power chip (its loadout chips: Build Power, from the game
  // code - 51-build-power.js) in the place of the old Gear Level chip,
  // which stays hidden: the game no longer shows Gear Level.
  function renderBuildScoreChip(el, build){
    if(!el) return;
    let powerEl = el.nextElementSibling && el.nextElementSibling.classList.contains('local-build-card-power') ? el.nextElementSibling : null;
    if(!powerEl){
      powerEl = document.createElement('span');
      powerEl.className = 'local-build-card-score local-build-card-power';
      el.after(powerEl);
    }
    const showPower = (v) => {
      powerEl.textContent = v ? `Power ${v.buildPower.toLocaleString('en-US')}` : '';
      powerEl.title = v ? `Power${v.fit ? ' (' + v.fit + ')' : ''}: what the items' stats are worth for this build, on the depth scale - as on the game's loadout chips` : '';
      powerEl.style.display = v ? '' : 'none';
    };
    const slots = buildSlotsOf(build);
    const cached = typeof window.__cachedBuildPowerOf === 'function' ? window.__cachedBuildPowerOf(slots, false) : undefined;
    showPower(cached || null);
    if(cached === undefined && typeof window.__buildPowerOf === 'function'){
      window.__buildPowerOf(slots, false).then(v => { if(powerEl.isConnected) showPower(v); });
    }
    el.textContent = '';
    el.style.display = 'none';
  }
  window.__renderBuildScoreChip = renderBuildScoreChip;

  // Shared "DPR 16.2B" chip for build cards.
  function renderBuildDprChip(el, build){
    if(!el) return;
    const v = build ? Number(build.dpr) : NaN;
    if(build && build.dpr != null && Number.isFinite(v)){
      el.textContent = `DPR ${typeof window.formatDprCompact === 'function' ? window.formatDprCompact(v) : Math.round(v)}`;
      el.title = `${Math.round(v).toLocaleString('en-US')} damage per round vs Training Dummy${build.dprRounds ? ` (${build.dprRounds} rounds)` : ''}`;
      el.style.display = '';
    } else {
      el.textContent = '';
      el.style.display = 'none';
    }
  }

  // After a save without a DPR yet: calculate it for the current build,
  // then write it into that saved build (and its server copy).
  function fillMissingBuildDpr(buildId){
    if(typeof window.__ensureBuildDpr !== 'function') return;
    window.__ensureBuildDpr().then(result => {
      if(!result) return;
      const builds = loadLocalBuilds();
      const b = builds.find(x => x.id === buildId);
      if(!b || b.dpr != null) return;
      b.dpr = result.dpr;
      b.dprRounds = result.rounds;
      if(saveLocalBuildsList(builds)){
        renderLocalBuildsList(false);
        syncLocalBuildToServer(b);
      }
    });
  }

  // 'pvp' | 'pve' | null - the single classification a Local Build can
  // carry (chosen in the Save/Edit modal's Tag tabs below). This is
  // the only value that ever gets copied onto a Community Builds
  // listing when the build is Made Public / Update Public Build'd
  // see publishLocalBuild(). Anything else collapses to null rather
  // than being rejected here, since this only ever comes from our own
  // UI, not user-typed text.
  function normalizeBuildTag(tag){
    return (tag === 'pvp' || tag === 'pve' || tag === 'dung' || tag === 'hunt' || tag === 'raid' || tag === 'map') ? tag : null;
  }
  const BUILD_TAG_LABELS = { pvp: 'PvP', pve: 'PvE', dung: 'DUNG', hunt: 'HUNT', raid: 'RAID', map: 'MAP' };

  // Shared badge renderer for the 'pvp' | 'pve' | null tag - used on
  // Local Build cards here, and also called from
  // public/js/12-community-builds.js and the admin's
  // view-user's-local-builds modal (public/js-admin/10-access-panel.js) so
  // every card that can show a tag renders it identically.
  // huntNo: a HUNT build's Hunt number (set by the server when saved,
  // Admin -> Site -> Hunt number) - "HUNT 12".
  function renderBuildTagBadge(el, tag, huntNo){
    if(!el) return;
    const safeTag = normalizeBuildTag(tag);
    if(!safeTag){
      el.style.display = 'none';
      return;
    }
    el.setAttribute('data-tag', safeTag);
    el.textContent = safeTag === 'hunt' && Number.isInteger(huntNo) ? `HUNT ${huntNo}` : BUILD_TAG_LABELS[safeTag];
    el.style.display = '';
  }

  // Build Tag badge (e.g. "Season 2", Admin -> Site): the text the
  // build was saved with, drawn right after the PvP/PvE badge on every
  // build card. Hidden when the build has none.
  function renderBuildSiteTag(el, siteTag){
    if(!el) return;
    const text = typeof siteTag === 'string' ? siteTag.trim() : '';
    el.textContent = text;
    el.style.display = text ? '' : 'none';
  }
  window.renderBuildSiteTag = renderBuildSiteTag;

  // Proposed names repeat a lot (the archetype heading is the same for
  // every build of that kind), so the suggestion gets a counter when a
  // saved build already uses it: "Thorns Warden", "Thorns Warden 2", and
  // so on. Only the suggestion is made unique; the user is still free to
  // type whatever they want.
  function uniqueBuildName(base){
    const wanted = String(base || '').trim() || 'Untitled Build';
    const taken = new Set(loadLocalBuilds().map(b => String(b && b.name || '').trim().toLowerCase()));
    if(!taken.has(wanted.toLowerCase())) return wanted;
    // Start from the number after any counter the base already carries,
    // so re-saving "Thorns Warden 2" doesn't produce "Thorns Warden 2 2".
    const match = wanted.match(/^(.*?)\s+(\d+)$/);
    const stem = match ? match[1] : wanted;
    let n = match ? parseInt(match[2], 10) : 1;
    while(taken.has(`${stem} ${n + 1}`.toLowerCase())) n++;
    return `${stem} ${n + 1}`;
  }

  // A PvP / Dungeon lineup (46-equipment-lineup.js) as one build: the
  // whole lineup in build.lineup, and kit 1 as the build's own gear, so
  // everything that reads a single build (publish, chat, Battle Sims)
  // still works.
  function applyLineupToBuild(build, lineup){
    build.lineup = lineup;
    const k = lineup.kits[0] || {};
    build.equipment = k.equipment || [];
    build.mastery = k.mastery || build.mastery;
    build.masteryColor = k.masteryColor || build.masteryColor;
    build.pet = k.pet || null;
    build.dungeon = k.dungeon || null;
    build.dpr = null; build.dprRounds = null;
  }

  function saveLocalBuild(customName, customDescription, customTag, customFolder, lineup){
    const snapshot = buildLocalBuildSnapshot(customName, customDescription, customTag, customFolder);
    if(lineup) applyLineupToBuild(snapshot, lineup);
    const builds = loadLocalBuilds();
    builds.unshift(snapshot);
    const ok = saveLocalBuildsList(builds);
    if(ok){
      renderLocalBuildsList();
      syncLocalBuildToServer(snapshot);
      if(typeof window.__setCurrentBuildName === 'function') window.__setCurrentBuildName(snapshot.name);
      if(!lineup && snapshot.dpr == null && snapshot.equipment.length) fillMissingBuildDpr(snapshot.id);
    }
    return ok ? snapshot : null;
  }

  // (the list stays where it was after a delete: the cards already shown
  // stay shown - no reset to the first page - and the page and any
  // scrolling box around the list keep their scroll, which the re-render
  // used to throw back to the top)
  function deleteLocalBuild(buildId){
    const all = loadLocalBuilds();
    toTrash(all.filter(b => b.id === buildId), 'deleted here');
    const builds = all.filter(b => b.id !== buildId);
    saveLocalBuildsList(builds);
    renderLocalBuildsList(false);
    deleteLocalBuildFromServer(buildId);
  }

  // Overwrites an EXISTING saved build's gear/items/notes/mastery with
  // whatever is currently equipped in the Equipment tab - the "edit
  // this build's content" counterpart to updateLocalBuildMeta() above
  // (which only ever touches name/description). Used by the "Update
  // Gear" button on a Local Build card: Load the build, change some
  // gear, then Update Gear to save those changes back into the SAME
  // build instead of creating a new one. id/name/description/
  // publishedId are left untouched, so a build already Made Public
  // keeps its link to that listing - see publishLocalBuild(), which
  // can then push this updated content live via "Update Public Build".
  function updateLocalBuildContent(buildId){
    const builds = loadLocalBuilds();
    const build = builds.find(b => b.id === buildId);
    if(!build) return null;

    const fresh = buildLocalBuildSnapshot(build.name, build.description, build.tag);
    build.mastery = fresh.mastery;
    build.masteryColor = fresh.masteryColor;
    build.equipment = fresh.equipment;
    build.items = fresh.items;
    build.notes = fresh.notes;
    build.pet = fresh.pet;
    // Dungeon rune: replaced when saved in Dungeon mode, kept otherwise.
    if(fresh.dungeon) build.dungeon = fresh.dungeon;
    build.dpr = fresh.dpr;
    build.dprRounds = fresh.dprRounds;
    // A lineup takes the lineup on screen (or becomes a single build again
    // when updated outside PvP / Dungeon).
    if(build.lineup){
      if(typeof window.__isLineupMode === 'function' && window.__isLineupMode()) applyLineupToBuild(build, window.__getLineupSnapshot());
      else build.lineup = null;
    }
    build.savedAt = Date.now();

    const ok = saveLocalBuildsList(builds);
    if(ok){
      renderLocalBuildsList();
      syncLocalBuildToServer(build, { stampSiteTag: true });
      if(build.dpr == null && build.equipment.length) fillMissingBuildDpr(build.id);
    }
    return ok ? build : null;
  }

  // Updates just the name/description/tag of an already-saved build,
  // leaving equipment/items/notes/savedAt untouched. Used by the Edit
  // button on a Local Build card.
  function updateLocalBuildMeta(buildId, name, description, tag, folder){
    const builds = loadLocalBuilds();
    const build = builds.find(b => b.id === buildId);
    if(!build) return null;
    build.name = (name && name.trim()) || build.mastery || 'Untitled Build';
    build.description = (description && description.trim().slice(0, MAX_DESCRIPTION_LENGTH)) || '';
    const newTag = normalizeBuildTag(tag);
    // Switching to HUNT takes the current Hunt number (the server sends
    // it back); any other tag drops it.
    if(newTag !== 'hunt' || build.tag !== 'hunt') build.huntNo = null;
    build.tag = newTag;
    if(folder !== undefined) build.folder = normalizeBuildFolder(folder);
    const ok = saveLocalBuildsList(builds);
    if(ok){
      renderLocalBuildsList();
      syncLocalBuildToServer(build);
    }
    return ok ? build : null;
  }

  // Archived: kept, but under "Archived" at the end of the list and not
  // offered where a build is picked (Choose an Enemy, Dungeons kits).
  function setLocalBuildArchived(buildId, archived){
    const builds = loadLocalBuilds();
    const build = builds.find(b => b.id === buildId);
    if(!build) return;
    build.archived = !!archived;
    if(saveLocalBuildsList(builds)){
      renderLocalBuildsList(false);
      syncLocalBuildToServer(build);
    }
  }
  // Local Builds a build can be picked from: every one not archived.
  window.__pickableLocalBuilds = () => loadLocalBuilds().filter(b => !b.archived);

  function getLocalBuildById(buildId){
    return loadLocalBuilds().find(b => b.id === buildId) || null;
  }

  // Restores a saved build snapshot into the live Equipment/Items state.
  // Shared by both Local Builds ("Load") and Community Builds ("Load")
  // both snapshot shapes carry the same { name, items, equipment, notes }
  // fields (see publishLocalBuild), so either can be dropped in here.
  // Always wipes whatever's currently equipped/in the build first (same
  // scope as "New Build" - equipped slots + "Items in your build"; the
  // independent "Other" list and catalog are untouched), then repopulates
  // from the snapshot. Item ids are re-minted through the normal
  // itemIdCounter sequence (rather than reusing the snapshot's old ids)
  // to avoid ever colliding with ids created later in this session; an
  // old-id -> new-id map is used to reconnect equipped slots to their item.
  function loadBuildSnapshot(build, opts){
    if(!build) return;
    opts = opts || {};

    // A single build while a PvP / Dungeon lineup is open: ask whether
    // it goes into one kit or replaces everything (46-equipment-lineup.js).
    const isLineupBuild = !!(build.lineup && Array.isArray(build.lineup.kits) && build.lineup.kits.length);
    if(!isLineupBuild && !opts.replaceAll && typeof window.__isLineupMode === 'function' && window.__isLineupMode()
      && typeof window.__chooseLineupLoadTarget === 'function'){
      window.__chooseLineupLoadTarget(build, () => loadBuildSnapshot(build, Object.assign({}, opts, { replaceAll: true, confirmed: true })));
      return;
    }

    const hasAnything = itemsRegistry.size > 0 || equippedBySlot.size > 0;
    if(hasAnything && !opts.confirmed){
      let proceed = true;
      try{
        proceed = confirm(opts.confirmMessage || `Load "${build.name || 'this build'}"? This clears your currently equipped gear and every item in "Items in your build".`);
      } catch(e){
        proceed = true;
      }
      if(!proceed) return;
    }

    if(typeof editingItemId !== 'undefined' && editingItemId !== null && typeof cancelEdit === 'function') cancelEdit();

    // ---- Clear current equipment + items (main build list only) ----
    document.querySelectorAll('.slot[data-slot]').forEach(slotEl => clearSlotVisual(slotEl));
    equippedBySlot.clear();

    itemsRegistry.clear();
    buildItemsList.innerHTML = '';

    // ---- Repopulate items, tracking old id -> new id ----
    const idMap = new Map();
    (build.items || []).forEach(({ id: oldId, data }) => {
      if(!data || typeof data !== 'object' || !data.name) return;
      const newId = String(++itemIdCounter);
      addItemToBuildList(data, newId);
      if(oldId) idMap.set(oldId, newId);
    });
    restoreBuildListEmptyStateIfNeeded();

    // ---- Re-equip slots using the remapped ids ----
    (build.equipment || []).forEach(({ slotKey, itemId }) => {
      if(!slotKey) return;
      const newId = idMap.get(itemId);
      if(newId && itemsRegistry.has(newId)) equippedBySlot.set(slotKey, newId);
    });
    refreshAllEquippedSlots();

    // ---- Notes ----
    const notesEl = document.getElementById('build-notes-textarea');
    if(notesEl) notesEl.value = build.notes || '';

    if(typeof window.__setCurrentBuildName === 'function') window.__setCurrentBuildName(build.name);

    // ---- Pet (only builds saved after the pet feature carry this key;
    // older builds leave the current pet untouched) ----
    if(Object.prototype.hasOwnProperty.call(build, 'pet') && typeof window.__setBattlePet === 'function'){
      window.__setBattlePet(build.pet || null);
    }

    // ---- Dungeon rune (Season 1): a build saved in Dungeon mode brings
    // its rune back and switches Equipment to Dungeon ----
    if(build.dungeon && typeof build.dungeon === 'object' && !build.lineup){
      if(typeof window.__setDungeonRune === 'function') window.__setDungeonRune(build.dungeon);
      if(typeof window.__setNormMode === 'function') window.__setNormMode('dungeon');
    }

    // ---- PvP / Dungeon lineup: all 3 kits back, Equipment on that mode ----
    if(isLineupBuild && typeof window.__applyLineup === 'function') window.__applyLineup(build.lineup, idMap);
    // A single build: the old kits pointed at items that are gone now.
    else if(typeof window.__resetLineup === 'function') window.__resetLineup();

    saveItemsToStorage();
    saveEquippedToStorage();
    // Programmatic value assignment above doesn't fire the notes
    // textarea's 'input' listener, so mirror it to storage explicitly
    // otherwise the "unsaved build" snapshot would still hold whatever
    // notes were there before this Load, out of sync with what's on
    // screen.
    saveNotesToStorage();

    // The "Now viewing" bar belongs to the build that is actually in the
    // workspace, so every load decides it: a community load sets it,
    // and a local build or a chat snapshot clears whatever was there.
    if(typeof window.__setNowViewingBuild === 'function'){
      window.__setNowViewingBuild(opts.fromCommunity ? build : null);
    }

    const equipmentTabBtn = document.querySelector('.tab-btn[data-tab="equipment"]');
    if(equipmentTabBtn) equipmentTabBtn.click();
  }

  function loadLocalBuild(buildId){
    const build = getLocalBuildById(buildId);
    if(!build) return;
    loadBuildSnapshot(build);
  }

  // ---- RENDERING ----
  const localBuildsListEl = document.getElementById('local-builds-list');
  const localBuildsEmptyEl = document.getElementById('local-builds-empty');
  const localBuildCardTemplate = document.getElementById('local-build-card-template');
  const localBuildsLoadMoreBtn = document.getElementById('local-builds-load-more');
  const localBuildsLoadMoreCount = document.getElementById('local-builds-load-more-count');

  // Local Builds are just an array in localStorage, so there's no SQL
  // query to slow down - but with 100+ saved builds, rendering every
  // card's DOM at once (effects chips, mastery tags, etc.) noticeably
  // delays opening the tab. Rendered in pages instead, same "Load more"
  // pattern as Community Builds, so opening the tab is always fast
  // regardless of how many builds are saved.
  const LOCAL_BUILDS_PAGE_SIZE = 30;
  let localBuildsRenderCount = LOCAL_BUILDS_PAGE_SIZE;

  function formatSavedDate(ts){
    if(!ts) return '';
    try{
      return new Date(ts).toLocaleString();
    } catch(e){
      return '';
    }
  }

  // Only Legendary/Mythic equipped effects are shown on the card - same
  // "one tag per unique effect name" dedupe as the Equipment tab's Active
  // Effects panel (computeEquippedEffectTags in 04-equipment-slots.js).
  function getEquippedEffectTagsForBuild(equipment){
    const seen = new Set();
    const tags = [];
    (equipment || []).forEach(({ item }) => {
      if(!item) return;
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
        // Same Glossary lookup the Equipment tab tooltip uses, so hovering
        // a saved-build chip shows the identical summary/element info.
        glossaryEntry: typeof getEffectGlossaryEntry === 'function' ? getEffectGlossaryEntry(effectName) : null
      });
    });
    return tags;
  }


  const PET_CARRY_STRENGTH_PCT = { mythic: 100, legendary: 75, epic: 50, rare: 25, common: 0 };

  function petSpeciesLabel(speciesId){
    const meta = window.__battleSimMetaCache;
    const species = meta && meta.pets && Array.isArray(meta.pets.species)
      ? meta.pets.species.find(sp => sp.id === speciesId) : null;
    if(species && species.name) return species.name;
    return String(speciesId || '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  function renderPetSummary(container, build){
    if(!container) return;
    const pet = build && build.pet;
    container.innerHTML = '';
    const rune = build && build.dungeon && typeof window.__dungeonRuneText === 'function' ? window.__dungeonRuneText(build.dungeon) : null;
    if(!pet || !pet.speciesId){
      if(rune) appendRuneChip(container, rune);
      container.style.display = rune ? '' : 'none';
      return;
    }
    container.style.display = '';
    const rarity = (pet.rarity || '').toLowerCase();

    // No data-rarity on these: the rarity colours and sparkles are what
    // says "this came from an equipped Legendary/Mythic", and a pet is
    // neither. The row gets its own PET label and teal styling instead.
    const label = document.createElement('span');
    label.className = 'local-build-card-pet-label';
    label.textContent = 'Pet';
    container.appendChild(label);

    const chip = document.createElement('span');
    chip.className = 'local-build-card-chip local-build-card-pet';
    chip.textContent = `${petSpeciesLabel(pet.speciesId)} - ${rarity ? rarity[0].toUpperCase() + rarity.slice(1) : ''} lvl ${Number(pet.level) || 1}`;
    attachCardTooltip(chip, (e) => showInfoTooltip(petTooltipInfo(pet), e));
    container.appendChild(chip);

    const carry = pet.carryItem;
    const pct = PET_CARRY_STRENGTH_PCT[rarity];
    if(carry && (carry.effectName || carry.name) && pct){
      const carryChip = document.createElement('span');
      carryChip.className = 'local-build-card-chip local-build-card-pet-carry';
      carryChip.textContent = `carries ${carry.effectName || carry.name} ${pct}%`;
      // Same tooltip as the effect chips (Glossary summary + "In combat"),
      // with the source line saying it is carried and at what strength.
      const effectName = carry.effectName || carry.name;
      const tagData = {
        effectName,
        rarityKey: 'legendary',
        petCarry: { itemName: carry.name || '', percent: pct },
        glossaryEntry: typeof getEffectGlossaryEntry === 'function' ? getEffectGlossaryEntry(effectName) : null
      };
      attachCardTooltip(carryChip, (e) => showEffectTagTooltip(tagData, e));
      container.appendChild(carryChip);
    }
    if(rune) appendRuneChip(container, rune);
  }

  // Season 1: the Dungeon kit rune saved with a DUNG build.
  function appendRuneChip(container, rune){
    const chip = document.createElement('span');
    chip.className = 'local-build-card-chip local-build-card-rune';
    chip.style.setProperty('--rune', rune.color);
    if(rune.icon){
      const img = document.createElement('img');
      img.className = 'rune-icon';
      img.src = rune.icon;
      img.alt = '';
      chip.appendChild(img);
    }
    chip.appendChild(document.createTextNode(`${rune.icon ? ' ' : rune.glyph + ' '}${rune.name} Lv ${rune.level}`));
    chip.title = rune.text;
    container.appendChild(chip);
  }

  // Hover on desktop, long press on touch (01b-tooltip-touch.js).
  function attachCardTooltip(el, show){
    if(typeof showEffectTagTooltip !== 'function') return;
    const handlers = { show, hide: hideEffectTagTooltip, position: positionEffectTagTooltip };
    if(typeof attachTooltipTrigger === 'function') attachTooltipTrigger(el, handlers);
    else {
      el.addEventListener('mouseenter', show);
      el.addEventListener('mousemove', positionEffectTagTooltip);
      el.addEventListener('mouseleave', hideEffectTagTooltip);
    }
  }

  // What a build's pet gives, from the game's pet data (/api/battle-sim/meta):
  // family perk = (min + (max - min) * (level - 1) / (maxLevel - 1)) * rarity
  // multiplier, capped; Mastery from maxLevel; Item Carry strength by rarity.
  function petTooltipInfo(pet){
    const rarity = (pet.rarity || '').toLowerCase();
    const rarityLabel = rarity ? rarity[0].toUpperCase() + rarity.slice(1) : '';
    const level = Math.max(1, Number(pet.level) || 1);
    const meta = window.__battleSimMetaCache;
    const pets = meta && meta.pets;
    const species = pets && Array.isArray(pets.species) ? pets.species.find(sp => sp.id === pet.speciesId) : null;
    const fam = species && pets.families ? pets.families[species.familyId] : null;
    const info = {
      title: petSpeciesLabel(pet.speciesId),
      tag: fam ? fam.name : 'Pet',
      tagClass: 'tag-neutral',
      color: '#5ad1c8',
      sub: `${species ? 'T' + species.tier + ' · ' : ''}${rarityLabel} · lvl ${level}`
    };
    if(!fam){
      info.summary = 'Pet data unavailable (battle simulator offline).';
      return info;
    }
    const maxLevel = pets.maxLevel || 50;
    const mult = (pets.rarityMult && pets.rarityMult[rarity]) || 0;
    const lf = (Math.min(maxLevel, Math.floor(level)) - 1) / (maxLevel - 1);
    const raw = (fam.minValue + (fam.maxValue - fam.minValue) * lf) * mult;
    const pts = fam.passiveType === 'crit_damage';
    const scale = pts ? 1 : 100;
    const fmt = (v) => (Math.round(v * scale * 10) / 10) + (pts ? '' : '%');
    const capped = fam.cap !== undefined && raw > fam.cap;
    const value = capped ? fam.cap : raw;
    const sign = fam.display === 'reduction' ? '−' : '+';
    const economy = fam.domain === 'economy';

    const lines = [`${fam.identity}.`, `${fam.passiveLabel} ${sign}${fmt(value)}${economy ? ' (economy perk, no effect in combat)' : ''}.`];
    if(fam.mastery){
      lines.push(level >= maxLevel
        ? `Mastery ${fam.mastery.name}: ${fam.mastery.description}`
        : `Mastery ${fam.mastery.name} unlocks at level ${maxLevel}: ${fam.mastery.description}`);
    }
    const carry = pets.carry;
    if(carry){
      const pct = Math.round(((carry.strengthByRarity || {})[rarity] || 0) * 100);
      lines.push(pct && level >= carry.unlockLevel
        ? `Item Carry: one Legendary effect at ${pct}% strength (effect only, no stats).`
        : `Item Carry unlocks at level ${carry.unlockLevel} with ${carry.minRarity[0].toUpperCase() + carry.minRarity.slice(1)}+ rarity.`);
    }
    info.summary = lines.join('\n');
    info.combatLabel = 'Perk formula';
    info.combat = `${fam.passiveLabel} = (${fmt(fam.minValue)} + (${fmt(fam.maxValue)} − ${fmt(fam.minValue)}) × (level − 1) / ${maxLevel - 1}) × ${mult} (${rarityLabel})`
      + ` = ${fmt(raw)}${fam.cap !== undefined ? `, cap ${fmt(fam.cap)}` : ''}${capped ? ' (capped)' : ''}.`;
    return info;
  }
  window.__renderPetSummary = renderPetSummary;

  // A PvP / Dungeon lineup card (Local and Community Builds): the
  // LINEUP badge and one tab per kit, named by its archetype. A tab
  // swaps the card's Active Effects / pet / Build Masteries to that
  // kit. Returns whether the build is a lineup.
  function renderLineupCardKits(card, build){
    const lineup = build && build.lineup;
    const isLineup = !!(lineup && Array.isArray(lineup.kits) && lineup.kits.length);
    if(!isLineup) return false;
    // Not kit 1's archetype, gear level or DPR: the card speaks for the
    // whole lineup - its type where the archetype goes, and a plain
    // black (PvP) / white (Dungeon) wash instead of kit 1's colour.
    const isDung = lineup.mode === 'dungeon';
    const isRaid = lineup.mode === 'raid';
    const isMap = lineup.mode === 'map';
    card.classList.add('is-lineup', isDung ? 'is-lineup-dungeon' : 'is-lineup-pvp');
    card.style.setProperty('--archetype-color', isDung ? '#ffffff' : '#000000');
    const masteryEl = card.querySelector('.local-build-card-mastery');
    if(masteryEl) masteryEl.textContent = isRaid ? 'Raid Wars Lineup' : isMap ? 'Map Lineup' : (isDung ? 'Dungeon Lineup' : 'Arena Lineup');
    const badge = card.querySelector('.local-build-lineup-badge');
    if(badge) badge.style.display = 'none';
    card.querySelectorAll('.local-build-card-score, .local-build-card-dpr').forEach(el => { el.style.display = 'none'; });
    const row = card.querySelector('.local-build-lineup-kits');
    if(!row) return true;
    row.innerHTML = '';
    const showKit = (i) => {
      const k = lineup.kits[i] || {};
      row.querySelectorAll('.local-build-lineup-kit').forEach((b, j) => {
        b.classList.toggle('is-active', j === i);
        b.setAttribute('aria-pressed', j === i ? 'true' : 'false');
      });
      const eq = Array.isArray(k.equipment) ? k.equipment : [];
      const effectsEl = card.querySelector('.local-build-card-effects');
      if(effectsEl) renderEffectsSummary(effectsEl, eq);
      const petEl = card.querySelector('.local-build-card-pet-row');
      if(petEl) renderPetSummary(petEl, { pet: k.pet || null });
      renderMasteryTagsSummary(card.querySelector('.local-build-card-mastery-tags'), eq);
    };
    lineup.kits.forEach((k, i) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'local-build-lineup-kit';
      if(k.masteryColor) chip.style.setProperty('--kit-color', k.masteryColor);
      chip.textContent = `${isRaid ? (['Tank', 'Healer'][i] || 'Damage') : i + 1} · ${k.mastery || (k.equipment && k.equipment.length ? 'Kit' : 'Empty')}`;
      chip.title = `Show Kit ${i + 1}'s effects`;
      chip.addEventListener('click', () => showKit(i));
      row.appendChild(chip);
    });
    row.style.display = '';
    showKit(0);
    return true;
  }
  window.__renderLineupCardKits = renderLineupCardKits;

  function renderEffectsSummary(container, equipment){
    container.innerHTML = '';
    const tags = getEquippedEffectTagsForBuild(equipment);
    if(!tags.length){
      const empty = document.createElement('span');
      empty.className = 'local-build-card-empty-line';
      empty.textContent = 'No Legendary or Mythic effects equipped.';
      container.appendChild(empty);
      return;
    }
    tags.forEach(tagData => {
      const { effectName, rarityKey } = tagData;
      const row = document.createElement('span');
      row.className = 'local-build-card-chip';
      row.setAttribute('data-rarity', rarityKey);
      row.textContent = effectName;
      // (a Legendary variant's effect: its family icon in front)
      const rowVariant = typeof legendaryVariantOfEffect === 'function' ? legendaryVariantOfEffect(effectName) : null;
      if(rowVariant && typeof variantIconHtml === 'function') row.insertAdjacentHTML('afterbegin', variantIconHtml(rowVariant.name));
      // Same hover tooltip (Glossary summary + element + source item) as
      // the Equipment tab's Active Effects tags - shared instance/functions
      // defined in 04-equipment-slots.js, so both places stay in sync.
      if(typeof showEffectTagTooltip === 'function'){
        row.addEventListener('mouseenter', (e) => showEffectTagTooltip(tagData, e));
        row.addEventListener('mousemove', positionEffectTagTooltip);
        row.addEventListener('mouseleave', hideEffectTagTooltip);
      }
      container.appendChild(row);
      // Same breathing glow as Equipment slots; legendary/mythic chips
      // also get the small twinkling sparkle variant on top (see
      // applySlotSparkles in 04-equipment-slots.js - shared, not
      // duplicated, so both places stay visually in sync).
      if(typeof applySlotSparkles === 'function' && (rarityKey === 'legendary' || rarityKey === 'mythic')){
        applySlotSparkles(row, rarityKey, true);
      }
    });
  }

  // ---- BUILD MASTERY TAGS on saved-build cards (Local Builds, Community
  // Builds, Builder Profile) - mirrors the Equipment tab's tags under the
  // archetype heading (computeBuildMasteryTags in 04-equipment-slots.js),
  // but computed from a build snapshot's `equipment` array instead of the
  // live equippedBySlot/itemsRegistry, since a saved/published build may
  // not be the one currently loaded in the app.
  //
  // Same two rules as the Equipment tab:
  //   - Capped masteries (Frost/Fire/Lightning/Execute/Bleed/Shadow/Holy/
  //     Poison) tag in at >=80% of their cap.
  //   - Vampire/Thorns (uncapped) tag in once more than 5 equipped items
  //     contribute that affix.
  function computeMasteryTagsForEquipment(equipment){
    if(typeof AFFIX_TO_STAT === 'undefined' || typeof STAT_FORMULAS === 'undefined') return [];

    const totals = {};
    const itemCounts = {}; // statKey -> number of equipped items contributing

    (equipment || []).forEach(({ item }) => {
      if(!item) return;
      const affixNames = item.affixes || [];
      const affixValues = item.affixValues || [];
      const touchedThisItem = new Set();

      affixNames.forEach((rawName, i) => {
        const name = (rawName || '').trim();
        const statKey = AFFIX_TO_STAT[name];
        if(!statKey) return;
        const num = typeof parseAffixNumber === 'function' ? parseAffixNumber(affixValues[i]) : parseFloat(affixValues[i]);
        if(isNaN(num)) return;
        totals[statKey] = (totals[statKey] || 0) + num;
        if(!touchedThisItem.has(statKey)){
          touchedThisItem.add(statKey);
          itemCounts[statKey] = (itemCounts[statKey] || 0) + 1;
        }
      });
    });

    // Score average across equipped items - same "depth" input the
    // Equipment tab uses (Score ≈ Gear Depth).
    let scoreSum = 0, scoreCount = 0;
    (equipment || []).forEach(({ item }) => {
      if(!item) return;
      const num = typeof parseAffixNumber === 'function' ? parseAffixNumber(item.score) : parseFloat(item.score);
      if(!isNaN(num)){ scoreSum += num; scoreCount++; }
    });
    const avgScore = scoreCount ? (scoreSum / scoreCount) : undefined;
    const depthMult = typeof calcDepthMult === 'function' ? calcDepthMult(avgScore) : 1;

    const cappedDefs = [
      { key: 'frost-mastery', label: 'Frost Mastery', formulaKey: 'frostMastery', elementKey: 'frost' },
      { key: 'fire-mastery', label: 'Fire Mastery', formulaKey: 'fireMastery', elementKey: 'fire' },
      { key: 'lightning-mastery', label: 'Lightning Mastery', formulaKey: 'lightningMastery', elementKey: 'lightning' },
      { key: 'execute-mastery', label: 'Execute Mastery', formulaKey: 'executeMastery', elementKey: 'execute' },
      { key: 'bleed-mastery', label: 'Bleed Mastery', formulaKey: 'bleedMastery', elementKey: 'bleed' },
      { key: 'shadow-mastery', label: 'Shadow Mastery', formulaKey: 'shadowMastery', elementKey: 'shadow' },
      { key: 'holy-mastery', label: 'Holy Mastery', formulaKey: 'holyMastery', elementKey: 'holy' },
      { key: 'poison-mastery', label: 'Poison Mastery', formulaKey: 'poisonMastery', elementKey: 'poison' }
    ];
    const itemCountDefs = [
      { key: 'vampire-mastery', label: 'Vampire Mastery', elementKey: 'vampire' },
      { key: 'thorns-mastery', label: 'Thorns Mastery', elementKey: 'thorns' }
    ];
    const THRESHOLD = 0.8;
    const MIN_ITEM_COUNT = 5;

    const tags = [];

    cappedDefs.forEach(def => {
      const raw = totals[def.key];
      if(raw === undefined || raw === null) return;
      const f = STAT_FORMULAS[def.formulaKey];
      const cap = f && f.cap;
      if(!cap) return;

      let value;
      if(def.key === 'execute-mastery' && typeof executeInstantKillChance === 'function'){
        value = executeInstantKillChance(raw);
      } else if(def.key === 'holy-mastery' && typeof holyBarrierBonus === 'function'){
        value = holyBarrierBonus(raw);
      } else if(typeof masteryApplyChance === 'function'){
        value = masteryApplyChance(raw, depthMult, f.divisor, cap);
      } else {
        return;
      }

      if(value < cap * THRESHOLD) return;
      const formatted = typeof formatStatNumber === 'function' ? formatStatNumber(value) : Math.round(value * 100) / 100;
      tags.push({
        label: def.label,
        elementKey: def.elementKey,
        value,
        cap,
        title: `${def.label}: ${formatted}% (cap ${cap}%)`
      });
    });

    itemCountDefs.forEach(def => {
      const count = itemCounts[def.key] || 0;
      if(count <= MIN_ITEM_COUNT) return;
      tags.push({
        label: def.label,
        elementKey: def.elementKey,
        count,
        title: `${def.label}: ${count} equipped items contributing`
      });
    });

    return tags;
  }

  function renderMasteryTagsSummary(container, equipment){
    if(!container) return;
    container.innerHTML = '';

    const tags = computeMasteryTagsForEquipment(equipment);
    const section = container.closest('.local-build-card-mastery-tags-section');

    if(!tags.length){
      if(section) section.style.display = 'none';
      return;
    }
    if(section) section.style.display = '';

    tags.forEach(tagData => {
      const el = document.createElement('span');
      el.className = `gl-entry-tag build-mastery-tag tag-${tagData.elementKey}`;
      el.textContent = tagData.label;
      container.appendChild(el);
      // Themed tooltip, same box as the Active Effects chips above
      // (04-equipment-slots.js); the plain title stays only as a
      // fallback if that script is missing.
      if(typeof attachMasteryTagTooltip === 'function') attachMasteryTagTooltip(el, tagData);
      else el.title = tagData.title;
    });
  }

  // One chip per equipped slot: "<Slot label>: <Item name>", colored by
  // the item's rarity. Slot labels are read from the live Equipment tab
  // markup so they always match what's shown there.
  function renderEquipmentSummary(container, equipment){
    container.innerHTML = '';
    const entries = (equipment || []).filter(e => e && e.item);
    if(!entries.length){
      const empty = document.createElement('span');
      empty.className = 'local-build-card-empty-line';
      empty.textContent = 'Nothing equipped.';
      container.appendChild(empty);
      return;
    }
    entries.forEach(({ slotKey, item }) => {
      const slotLabelEl = getSlotEl(slotKey)?.querySelector('.slot-label');
      const slotLabel = slotLabelEl ? slotLabelEl.textContent.trim() : slotKey;
      const chip = document.createElement('span');
      chip.className = 'local-build-card-chip';
      const rarityKey = (item.rarityKey || '').toLowerCase();
      if(rarityKey) chip.setAttribute('data-rarity', rarityKey);
      chip.textContent = slotLabel ? `${slotLabel}: ${item.name}` : item.name;
      container.appendChild(chip);
    });
  }

  // One chip per item in "Items in your build", colored by rarity.
  // (No longer shown on Local Build cards - kept here in case it's
  // needed again later.)
  function renderItemsSummary(container, items){
    container.innerHTML = '';
    const entries = (items || []).filter(e => e && e.data && e.data.name);
    if(!entries.length){
      const empty = document.createElement('span');
      empty.className = 'local-build-card-empty-line';
      empty.textContent = 'No items.';
      container.appendChild(empty);
      return;
    }
    entries.forEach(({ data }) => {
      const chip = document.createElement('span');
      chip.className = 'local-build-card-chip';
      const rarityKey = (data.rarityKey || '').toLowerCase();
      if(rarityKey) chip.setAttribute('data-rarity', rarityKey);
      chip.textContent = data.name;
      container.appendChild(chip);
    });
  }

  // Publishes a saved Local Build to the server-side Community Builds
  // list ("Make Public"), or - if this build has already been
  // published before (build.publishedId is set) - pushes its current
  // content over that same listing instead of creating a duplicate
  // ("Update Public Build"). Either way it sends the build's current
  // equipment/items/notes/mastery, so running "Update Gear" first (see
  // updateLocalBuildContent) and then this is how a published build
  // gets edited and re-published.
  // Drops the link to a Community Builds listing that no longer exists
  // (removed by its owner or an admin), so the card offers "Make
  // Public" again instead of an "Update Public Build" that would 404.
  function unlinkPublishedLocalBuild(publishedId){
    if(!publishedId) return;
    const builds = loadLocalBuilds();
    const linked = builds.filter(b => b.publishedId === publishedId);
    if(!linked.length) return;
    linked.forEach(b => { b.publishedId = null; });
    if(saveLocalBuildsList(builds)){
      linked.forEach(b => syncLocalBuildToServer(b));
      renderLocalBuildsList(false);
    }
  }
  window.unlinkPublishedLocalBuild = unlinkPublishedLocalBuild;

  // Asks the server which of this browser's published links still
  // exist and drops the rest, so a listing removed on another device or
  // by an admin shows "Make Public" again. Runs on load and whenever the
  // Local Builds tab is opened; a failed check changes nothing.
  let publishedCheckInFlight = false;
  async function reconcilePublishedLinks(){
    if(publishedCheckInFlight || !isLocalBuildsSessionLoggedIn()) return;
    const ids = [...new Set(loadLocalBuilds().map(b => b.publishedId).filter(Boolean))];
    if(!ids.length) return;
    publishedCheckInFlight = true;
    try{
      const res = await fetch('/api/community-builds/exists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids })
      });
      if(!res.ok) return;
      const { existing } = await res.json();
      if(!Array.isArray(existing)) return;
      const alive = new Set(existing);
      ids.filter(id => !alive.has(id)).forEach(unlinkPublishedLocalBuild);
    } catch(e){
      /* best-effort */
    } finally {
      publishedCheckInFlight = false;
    }
  }

  // "Remove Public": deletes this build's Community Builds listing. The
  // Local Build itself is kept and can be Made Public again.
  async function unpublishLocalBuild(build, buttonEl){
    if(!build.publishedId) return;
    let proceed = true;
    try{
      proceed = confirm(`Remove "${build.name || 'this build'}" from Community Builds? The upvotes it earned still count for you in the rankings; the listing and its load count are gone. This Local Build is kept, and you can Make Public again later.`);
    } catch(e){
      proceed = true;
    }
    if(!proceed) return;
    if(buttonEl){ buttonEl.disabled = true; buttonEl.textContent = 'Removing…'; }
    try{
      const res = await fetch(`/api/community-builds/${encodeURIComponent(build.publishedId)}`, { method: 'DELETE' });
      // 404: already gone, which is what was asked for.
      if(!res.ok && res.status !== 404){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      unlinkPublishedLocalBuild(build.publishedId);
      if(typeof refreshCommunityBuilds === 'function') refreshCommunityBuilds();
    } catch(e){
      alert("Couldn't remove this build from Community Builds: " + (e.message || 'unknown error'));
      if(buttonEl){ buttonEl.disabled = false; buttonEl.textContent = 'Remove Public'; }
    }
  }

  async function publishLocalBuild(build, buttonEl){
    if(!window.__SESSION__ || !window.__SESSION__.loggedIn){
      alert('You need to be logged in with Discord to publish a build.');
      return;
    }

    const isRepublish = !!build.publishedId;

    let proceed = true;
    try{
      proceed = confirm(isRepublish
        ? `Push your local changes to "${build.name || 'this build'}" live on Community Builds? Its votes and popularity are kept. The listing moves back to the top of Latest and its Just Loot version and build tag are refreshed.`
        : `Make "${build.name || 'this build'}" public? Everyone with site access will be able to see it under Community Builds.`);
    } catch(e){
      proceed = true;
    }
    if(!proceed) return;

    if(buttonEl){
      buttonEl.disabled = true;
      buttonEl.textContent = isRepublish ? 'Updating…' : 'Publishing…';
    }

    try{
      const url = isRepublish ? `/api/community-builds/${encodeURIComponent(build.publishedId)}` : '/api/community-builds';
      const res = await fetch(url, {
        method: isRepublish ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: build.name,
          mastery: build.mastery,
          masteryColor: build.masteryColor,
          description: build.description,
          notes: build.notes,
          equipment: build.equipment,
          items: build.items,
          pet: build.pet || null,
          dungeon: build.dungeon || null,
          // A PvP / Dungeon lineup is published whole (all 3 kits).
          lineup: build.lineup || null,
          tag: build.tag || null,
          // The Hunt this build was saved for (the server caps it at the
          // current one).
          huntNo: build.tag === 'hunt' && Number.isInteger(build.huntNo) ? build.huntNo : null,
          dpr: build.dpr != null ? build.dpr : null,
          dprRounds: build.dprRounds != null ? build.dprRounds : null
        })
      });
      if(isRepublish && res.status === 404){
        // The listing was removed (by you elsewhere, or by an admin).
        unlinkPublishedLocalBuild(build.publishedId);
        build.publishedId = null;
        alert(`"${build.name || 'This build'}" is no longer on Community Builds. Use Make Public to publish it again.`);
        return;
      }
      if(!res.ok){
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Request failed (${res.status})`);
      }
      const published = await res.json();

      if(!isRepublish){
        // Remember the link so this same card offers "Update Public
        // Build" from now on, locally and (best-effort) server-side
        // see updateLocalBuildContent / syncLocalBuildToServer above.
        const builds = loadLocalBuilds();
        const stored = builds.find(b => b.id === build.id);
        if(stored){
          stored.publishedId = published.id;
          saveLocalBuildsList(builds);
          syncLocalBuildToServer(stored);
        }
        build.publishedId = published.id;
      }

      if(typeof refreshCommunityBuilds === 'function') refreshCommunityBuilds();

      // Redrawn either way, so a first publish shows "Update Public
      // Build" / "Remove Public" and the Published badge right away.
      renderLocalBuildsList(false);
      if(!isRepublish){
        const communityTabBtn = document.querySelector('.tab-btn[data-tab="community-builds"]');
        if(communityTabBtn) communityTabBtn.click();
      }
    } catch(e){
      alert((isRepublish ? "Couldn't update this build: " : "Couldn't publish this build: ") + (e.message || 'unknown error'));
    } finally {
      if(buttonEl){
        buttonEl.disabled = false;
        buttonEl.textContent = isRepublish ? 'Update Public Build' : 'Make Public';
      }
    }
  }

  function renderLocalBuildCard(build){
    const frag = localBuildCardTemplate.content.cloneNode(true);
    const card = frag.querySelector('.local-build-card');
    card.dataset.buildId = build.id;

    card.querySelector('.local-build-card-name').textContent = build.name || 'Untitled Build';
    const masteryEl = card.querySelector('.local-build-card-mastery');
    masteryEl.textContent = build.mastery || '';
    // Set on the card root (not just masteryEl) so the card's own
    // background wash (.local-build-card::before/::after, see
    // style.css) - the same archetype-color wash used on the
    // share-link OG-image card - can pick it up too.
    if(build.masteryColor) card.style.setProperty('--archetype-color', build.masteryColor);

    card.querySelector('.local-build-card-date').textContent = formatSavedDate(build.savedAt);
    const itemCount = (build.items || []).length;
    card.querySelector('.local-build-card-count').textContent = `${itemCount} item${itemCount === 1 ? '' : 's'}`;

    const publishedBadge = card.querySelector('.local-build-published-badge');
    if(publishedBadge) publishedBadge.style.display = build.publishedId ? '' : 'none';

    renderBuildTagBadge(card.querySelector('.local-build-tag-badge'), build.tag, build.huntNo);
    // Its group, unless the list is already grouped by it.
    // Click: Edit with the Group field ready, to move it to another group.
    const folderChip = card.querySelector('.local-build-folder-chip');
    if(folderChip){
      const f = normalizeBuildFolder(build.folder);
      folderChip.textContent = f || '+ Group';
      folderChip.classList.toggle('is-empty', !f);
      folderChip.style.display = '';
      folderChip.addEventListener('click', () => {
        openSaveBuildModal({ mode: 'edit', buildId: build.id, name: build.name, description: build.description, tag: build.tag, folder: f });
        const input = document.getElementById('save-build-folder-input');
        if(input) setTimeout(() => { input.focus(); input.select(); }, 20);
      });
    }
    renderBuildSiteTag(card.querySelector('.build-site-tag'), build.siteTag);
    renderBuildDprChip(card.querySelector('.local-build-card-dpr'), build);
    renderBuildScoreChip(card.querySelector('.local-build-card-score'), build);

    const descriptionEl = card.querySelector('.local-build-card-description');
    if(descriptionEl){
      const description = (build.description || '').trim();
      descriptionEl.textContent = description;
      descriptionEl.style.display = description ? '' : 'none';
    }

    renderEffectsSummary(card.querySelector('.local-build-card-effects'), build.equipment);
    renderPetSummary(card.querySelector('.local-build-card-pet-row'), build);
    renderMasteryTagsSummary(card.querySelector('.local-build-card-mastery-tags'), build.equipment);

    card.querySelector('.local-build-delete-btn').addEventListener('click', () => {
      let proceed = true;
      try{
        proceed = confirm(`Delete "${build.name || 'this build'}"? This can't be undone.`);
      } catch(e){
        proceed = true;
      }
      if(proceed) deleteLocalBuild(build.id);
    });

    // A lineup: badge + its three kits by archetype.
    const isLineup = renderLineupCardKits(card, build);

    const publishBtn = card.querySelector('.local-build-publish-btn');
    if(publishBtn){
      if(!isLocalBuildsSessionLoggedIn()){
        // Logged out, builds live in this browser's localStorage only
        // publishing needs a Discord identity to own the listing, so the
        // button is removed rather than shown and then refused on click.
        publishBtn.remove();
      } else {
        publishBtn.textContent = build.publishedId ? 'Update Public Build' : 'Make Public';
        publishBtn.title = build.publishedId
          ? "Push this build's current gear/name/description to its live Community Builds listing"
          : 'Publish this build to Community Builds';
        publishBtn.addEventListener('click', () => publishLocalBuild(build, publishBtn));
      }
    }

    const unpublishBtn = card.querySelector('.local-build-unpublish-btn');
    if(unpublishBtn){
      if(build.publishedId && isLocalBuildsSessionLoggedIn()){
        unpublishBtn.style.display = '';
        unpublishBtn.addEventListener('click', () => unpublishLocalBuild(build, unpublishBtn));
      } else {
        unpublishBtn.remove();
      }
    }

    const updateGearBtn = card.querySelector('.local-build-update-gear-btn');
    if(updateGearBtn){
      updateGearBtn.addEventListener('click', () => {
        const hasAnything = itemsRegistry.size > 0 || equippedBySlot.size > 0;
        if(!hasAnything){
          alert('Nothing is currently equipped/in your build - load or build something first, then Update Gear.');
          return;
        }
        let proceed = true;
        try{
          proceed = confirm(`Overwrite "${build.name || 'this build'}"'s saved gear, items, and notes with what's currently in the Equipment tab? This can't be undone.${build.publishedId ? '\n\nThe live Community Builds listing is NOT updated automatically - use "Update Public Build" afterward to push these changes.' : ''}`);
        } catch(e){
          proceed = true;
        }
        if(!proceed) return;
        const updated = updateLocalBuildContent(build.id);
        if(!updated) alert("Couldn't update this build - local storage may be full or unavailable.");
      });
    }

    card.querySelector('.local-build-load-btn').addEventListener('click', () => {
      loadLocalBuild(build.id);
    });

    // Opens the Share Build to Chat modal (24-chat.js) in "snapshot"
    // mode - unlike Community Builds' Share-to-Chat, which hands over
    // just a public id, a Local Build has no public id to hand over
    // (local_builds is private-per-owner, see that table's comment in
    // server/db.js) so the modal needs the actual build data up front
    // to send along with the message.
    const shareChatBtn = card.querySelector('.local-build-share-chat-btn');
    if(shareChatBtn && !isLocalBuildsSessionLoggedIn()){
      // Chat itself needs a Discord login (see 24-chat.js), so there's
      // nowhere for a logged-out visitor to share to.
      shareChatBtn.remove();
    } else if(shareChatBtn){
      shareChatBtn.addEventListener('click', () => {
        if(typeof window.openShareBuildToChatModal === 'function'){
          window.openShareBuildToChatModal(null, build.name, {
            name: build.name,
            mastery: build.mastery,
            masteryColor: build.masteryColor,
            notes: build.notes,
            equipment: build.equipment,
            items: build.items,
            tag: build.tag,
            huntNo: build.tag === 'hunt' && Number.isInteger(build.huntNo) ? build.huntNo : null
          });
        }
      });
    }

    const archiveBtn = card.querySelector('.local-build-archive-btn');
    if(archiveBtn){
      archiveBtn.textContent = build.archived ? 'Unarchive' : 'Archive';
      archiveBtn.title = build.archived ? 'Move this build back to your list' : archiveBtn.title;
      archiveBtn.addEventListener('click', () => setLocalBuildArchived(build.id, !build.archived));
    }
    if(build.archived) card.classList.add('is-archived');

    // Copy Link: the link Export makes ("Copy share link"), for this
    // saved build - whatever is on screen in Equipment stays as it is.
    const copyLinkBtn = card.querySelector('.local-build-copy-link-btn');
    if(copyLinkBtn){
      copyLinkBtn.addEventListener('click', async () => {
        if(typeof window.__copySavedBuildLink !== 'function') return;
        const label = copyLinkBtn.textContent;
        copyLinkBtn.disabled = true;
        const result = await window.__copySavedBuildLink(build);
        copyLinkBtn.disabled = false;
        copyLinkBtn.textContent = result.copied ? 'Link copied' : result.link ? 'Copy failed' : 'No link';
        if(result.link && !result.copied){ try{ prompt('Copy this link:', result.link); } catch(e){ /* no prompt available */ } }
        setTimeout(() => { copyLinkBtn.textContent = label; }, 1800);
      });
    }

    // Share to Group / the groups it is shared with (52-sharing-groups.js).
    if(typeof window.__wireBuildGroupShare === 'function') window.__wireBuildGroupShare(card, build);
    else { const g = card.querySelector('.local-build-group-share-btn'); if(g) g.remove(); }

    const editBtn = card.querySelector('.local-build-edit-btn');
    if(editBtn){
      editBtn.addEventListener('click', () => {
        openSaveBuildModal({
          mode: 'edit',
          buildId: build.id,
          name: build.name,
          description: build.description,
          tag: build.tag,
          folder: build.folder || ''
        });
      });
    }

    return frag;
  }

  // resetPage: true for a fresh render (tab opened, build saved/edited/
  // deleted) - starts back at one page. false is used internally by
  // "Load more", which wants to keep however many are already showing
  // and just render further into the array.
  // ---- SEARCH + GROUPING ----
  // Search matches name, description, group, mastery, tag (HUNT n), the
  // Build Tag and the equipped Legendary / Mythic effects. "Group by"
  // (Group / Tag / Mastery / None) puts the builds under collapsible
  // headings; both choices and the collapsed headings are remembered on
  // this device. Paging ("Load more") counts cards across the headings.
  const localBuildsFiltersEl = document.getElementById('local-builds-filters');
  const localBuildsSearchEl = document.getElementById('local-builds-search');
  const localBuildsNoMatchEl = document.getElementById('local-builds-no-match');
  const LB_GROUP_BY_KEY = 'justbuild_local_builds_group_by';
  const LB_COLLAPSED_KEY = 'justbuild_local_builds_collapsed';
  const LB_GROUP_EMPTY = { folder: 'Ungrouped', tag: 'No tag', mastery: 'No mastery' };
  let lbGroupBy = 'folder';
  let lbCollapsed = new Set();
  try{
    const g = localStorage.getItem(LB_GROUP_BY_KEY);
    if(['folder', 'tag', 'mastery', 'none'].includes(g)) lbGroupBy = g;
    const c = JSON.parse(localStorage.getItem(LB_COLLAPSED_KEY) || '[]');
    if(Array.isArray(c)) lbCollapsed = new Set(c.filter(x => typeof x === 'string'));
  } catch(e){ /* per-device convenience only */ }
  function saveLbPrefs(){
    try{
      localStorage.setItem(LB_GROUP_BY_KEY, lbGroupBy);
      localStorage.setItem(LB_COLLAPSED_KEY, JSON.stringify([...lbCollapsed].slice(-200)));
    } catch(e){ /* ignore */ }
  }

  // Every group name in use, A-Z (suggestions in the Save / Edit modal).
  // Groups made with "+ New group" (they show even with no build in
  // them yet); a group is otherwise just the name on its builds.
  const LB_GROUPS_KEY = 'justbuild_local_builds_groups';
  function loadCustomGroups(){
    try{
      const g = JSON.parse(localStorage.getItem(LB_GROUPS_KEY) || '[]');
      return Array.isArray(g) ? g.map(normalizeBuildFolder).filter(Boolean) : [];
    } catch(e){ return []; }
  }
  function writeCustomGroups(list){
    const seen = new Set(), out = [];
    list.map(normalizeBuildFolder).forEach(f => { if(f && !seen.has(f.toLowerCase())){ seen.add(f.toLowerCase()); out.push(f); } });
    try{ localStorage.setItem(LB_GROUPS_KEY, JSON.stringify(out.slice(0, 200))); } catch(e){ /* ignore */ }
  }
  // (a change made here: it goes to the player's other devices too)
  function saveCustomGroups(list){ writeCustomGroups(list); markGroupPrefsChanged(); }
  // The order groups are listed in (moved with the ▲ / ▼ on a group's
  // heading): lower-cased names; a group not in it yet goes after these, A-Z.
  const LB_GROUP_ORDER_KEY = 'justbuild_local_builds_group_order';
  function loadGroupOrder(){
    try{
      const o = JSON.parse(localStorage.getItem(LB_GROUP_ORDER_KEY) || '[]');
      return Array.isArray(o) ? o.filter(x => typeof x === 'string' && x) : [];
    } catch(e){ return []; }
  }
  function writeGroupOrder(list){
    try{ localStorage.setItem(LB_GROUP_ORDER_KEY, JSON.stringify([...new Set(list)].slice(0, 300))); } catch(e){ /* ignore */ }
  }
  function saveGroupOrder(list){ writeGroupOrder(list); markGroupPrefsChanged(); }
  // The groups and order from the server (another device): no new upload.
  function writeGroupPrefs(groups, order){ writeCustomGroups(groups); writeGroupOrder(order); }
  function compareGroups(a, b){
    const order = loadGroupOrder();
    const ia = order.indexOf(a.toLowerCase()), ib = order.indexOf(b.toLowerCase());
    if(ia !== ib && (ia < 0 || ib < 0)) return ia < 0 ? 1 : -1;
    if(ia !== ib) return ia - ib;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  }
  function localBuildFolders(){
    const set = new Map();
    loadCustomGroups().concat(loadLocalBuilds().map(b => normalizeBuildFolder(b.folder)))
      .forEach(f => { if(f && !set.has(f.toLowerCase())) set.set(f.toLowerCase(), f); });
    return [...set.values()].sort(compareGroups);
  }
  // Moves a group one place up (-1) or down (+1) among the named groups.
  function shiftGroup(name, dir){
    const names = localBuildFolders().map(f => f.toLowerCase());
    const i = names.indexOf(name.toLowerCase());
    const j = i + dir;
    if(i < 0 || j < 0 || j >= names.length) return;
    [names[i], names[j]] = [names[j], names[i]];
    saveGroupOrder(names);
    renderLocalBuildsList(false);
  }

  // Rename (to = new name) or delete (to = '') a group: every build in it
  // moves along (or to Ungrouped) and is synced.
  function moveGroup(from, to){
    const fromKey = from.toLowerCase();
    const builds = loadLocalBuilds();
    const moved = builds.filter(b => normalizeBuildFolder(b.folder).toLowerCase() === fromKey);
    moved.forEach(b => { b.folder = to; });
    if(moved.length && !saveLocalBuildsList(builds)) return false;
    moved.forEach(b => syncLocalBuildToServer(b));
    saveCustomGroups(loadCustomGroups().filter(f => f.toLowerCase() !== fromKey).concat(to ? [to] : []));
    if(lbCollapsed.delete('folder:' + fromKey) && to) lbCollapsed.add('folder:' + to.toLowerCase());
    const order = loadGroupOrder();
    const at = order.indexOf(fromKey);
    if(at >= 0){ if(to) order[at] = to.toLowerCase(); else order.splice(at, 1); saveGroupOrder(order); }
    saveLbPrefs();
    return true;
  }

  const groupEditor = document.getElementById('local-builds-group-editor');
  const groupInput = document.getElementById('local-builds-group-input');
  const groupEditorTitle = document.getElementById('local-builds-group-editor-title');
  const groupSaveBtn = document.getElementById('local-builds-group-save');
  const groupHint = document.getElementById('local-builds-group-hint');
  let groupEditing = null; // null = new group, else the name being renamed
  function openGroupEditor(renaming){
    if(!groupEditor) return;
    groupEditing = renaming || null;
    groupEditorTitle.textContent = renaming ? `Rename "${renaming}"` : 'New group';
    groupSaveBtn.textContent = renaming ? 'Rename' : 'Create';
    groupInput.value = renaming || '';
    groupHint.textContent = '';
    groupEditor.hidden = false;
    groupInput.focus();
    groupInput.select();
  }
  function closeGroupEditor(){ if(groupEditor){ groupEditor.hidden = true; groupEditing = null; } }
  if(groupEditor){
    document.getElementById('local-builds-new-group').addEventListener('click', () => openGroupEditor(null));
    document.getElementById('local-builds-group-cancel').addEventListener('click', closeGroupEditor);
    groupInput.addEventListener('keydown', e => { if(e.key === 'Escape') closeGroupEditor(); });
    groupEditor.addEventListener('submit', e => {
      e.preventDefault();
      const name = normalizeBuildFolder(groupInput.value);
      if(!name){ groupHint.textContent = 'Give the group a name.'; return; }
      const taken = localBuildFolders().some(f => f.toLowerCase() === name.toLowerCase());
      if(groupEditing){
        if(taken && name.toLowerCase() !== groupEditing.toLowerCase()){ groupHint.textContent = 'There is already a group with that name.'; return; }
        moveGroup(groupEditing, name);
      } else {
        if(taken){ groupHint.textContent = 'There is already a group with that name.'; return; }
        saveCustomGroups(loadCustomGroups().concat([name]));
      }
      closeGroupEditor();
      // Show the groups so the new / renamed one is there to see.
      const groupBtn = document.querySelector('#local-builds-filters [data-group-by="folder"]');
      if(lbGroupBy !== 'folder' && groupBtn) groupBtn.click(); else renderLocalBuildsList(false);
    });
  }

  function buildTagLabel(b){
    const t = normalizeBuildTag(b.tag);
    if(!t) return '';
    return t === 'hunt' && Number.isInteger(b.huntNo) ? `HUNT ${b.huntNo}` : BUILD_TAG_LABELS[t];
  }
  function localBuildSearchText(b){
    const parts = [b.name, b.description, b.folder, b.mastery, buildTagLabel(b), b.siteTag];
    if(b.lineup && Array.isArray(b.lineup.kits)){
      parts.push('lineup', b.lineup.mode === 'dungeon' ? 'dungeon party' : (b.lineup.mode === 'raid' ? 'raid wars' : b.lineup.mode === 'map' ? 'world map' : 'pvp arena'));
      b.lineup.kits.forEach(k => parts.push(k.mastery || ''));
    }
    if(normalizeBuildTag(b.tag) === 'dung') parts.push('dungeon');
    if(normalizeBuildTag(b.tag) === 'raid') parts.push('raid wars');
    if(normalizeBuildTag(b.tag) === 'map') parts.push('world map boss');
    getEquippedEffectTagsForBuild(b.equipment).forEach(t => parts.push(t.effectName));
    if(b.pet && b.pet.species) parts.push(b.pet.species);
    return parts.filter(Boolean).join(' ').toLowerCase();
  }
  function localBuildGroupOf(b){
    if(lbGroupBy === 'folder') return normalizeBuildFolder(b.folder);
    if(lbGroupBy === 'tag') return buildTagLabel(b);
    if(lbGroupBy === 'mastery') return (b.mastery || '').trim();
    return '';
  }

  if(localBuildsSearchEl){
    let t = 0;
    localBuildsSearchEl.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => renderLocalBuildsList(), 120); });
  }
  document.querySelectorAll('#local-builds-filters [data-group-by]').forEach(btn => {
    const on = btn.dataset.groupBy === lbGroupBy;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.addEventListener('click', () => {
      lbGroupBy = btn.dataset.groupBy;
      document.querySelectorAll('#local-builds-filters [data-group-by]').forEach(b => {
        const sel = b === btn;
        b.classList.toggle('active', sel);
        b.setAttribute('aria-pressed', sel ? 'true' : 'false');
      });
      saveLbPrefs();
      renderLocalBuildsList();
    });
  });

  // A re-render that keeps the page (resetPage false: a delete, a group
  // opened or closed, moved, renamed, a sync from another device) keeps
  // the scroll of the page and of any scrolling box around the list too -
  // emptying the list for a moment used to throw it back to the top.
  function renderLocalBuildsList(resetPage){
    if(resetPage !== false || !localBuildsListEl) return renderLocalBuildsListNow(resetPage);
    const boxes = [];
    for(let el = localBuildsListEl.parentElement; el && el !== document.body; el = el.parentElement){
      if(el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) boxes.push([el, el.scrollTop]);
    }
    const winY = window.scrollY, winX = window.scrollX;
    const out = renderLocalBuildsListNow(false);
    const restore = () => { boxes.forEach(([el, top]) => { el.scrollTop = top; }); if(window.scrollY !== winY) window.scrollTo(winX, winY); };
    restore();
    requestAnimationFrame(restore);
    return out;
  }
  function renderLocalBuildsListNow(resetPage){
    noteSyncState();
    if(!localBuildsListEl) return;
    const builds = loadLocalBuilds();

    if(resetPage !== false) localBuildsRenderCount = LOCAL_BUILDS_PAGE_SIZE;

    localBuildsListEl.querySelectorAll('.local-build-card, .local-builds-group-head').forEach(el => el.remove());
    if(localBuildsFiltersEl) localBuildsFiltersEl.hidden = !builds.length;
    if(localBuildsNoMatchEl) localBuildsNoMatchEl.style.display = 'none';

    if(!builds.length){
      if(localBuildsEmptyEl) localBuildsEmptyEl.style.display = '';
      updateLocalBuildsLoadMoreUI(0, 0);
      return;
    }
    if(localBuildsEmptyEl) localBuildsEmptyEl.style.display = 'none';

    const query = localBuildsSearchEl ? localBuildsSearchEl.value.trim().toLowerCase() : '';
    const words = query ? query.split(/\s+/) : [];
    const matches = words.length
      ? builds.filter(b => { const text = localBuildSearchText(b); return words.every(w => text.includes(w)); })
      : builds;
    if(!matches.length){
      if(localBuildsNoMatchEl) localBuildsNoMatchEl.style.display = '';
      updateLocalBuildsLoadMoreUI(0, 0);
      return;
    }

    // Groups A-Z (numbers in order: HUNT 9 before HUNT 12) - or, by
    // Group, in the order the player set - the "none" group last; inside a group the usual newest-first order. No
    // headings when everything lands in the "none" group.
    const groups = new Map();
    // Archived builds wait under their own heading at the end.
    const archivedMatches = matches.filter(b => b.archived);
    const liveMatches = matches.filter(b => !b.archived);
    // Groups made with "+ New group" show even while empty (not in a search).
    if(lbGroupBy === 'folder' && !words.length){
      loadCustomGroups().forEach(f => groups.set(f.toLowerCase(), { label: f, builds: [] }));
    }
    liveMatches.forEach(b => {
      const g = lbGroupBy === 'none' ? '' : localBuildGroupOf(b);
      const k = g.toLowerCase();
      if(!groups.has(k)) groups.set(k, { label: g, builds: [] });
      else if(!groups.get(k).label) groups.get(k).label = g;
      groups.get(k).builds.push(b);
    });
    // Group by Group follows the order set with ▲ / ▼.
    const ordered = [...groups.entries()].sort(([a], [b]) => (a === '') - (b === '') ||
      (lbGroupBy === 'folder' ? compareGroups(a, b) : a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })));
    const namedCount = ordered.filter(([k]) => k !== '').length;
    let namedIndex = -1;
    const headings = lbGroupBy !== 'none' && !(ordered.length === 1 && ordered[0][0] === '');
    if(archivedMatches.length) ordered.push(['\u0000archived', { label: 'Archived', builds: archivedMatches, archived: true }]);

    let shown = 0, total = 0;
    ordered.forEach(([key, g]) => {
      const collapseKey = g.archived ? 'archived-open' : lbGroupBy + ':' + key;
      // A search shows every match, collapsed or not. (Archived: closed
      // until opened.)
      const collapsed = g.archived ? !words.length && !lbCollapsed.has(collapseKey) : headings && !words.length && lbCollapsed.has(collapseKey);
      if(headings || g.archived){
        const head = document.createElement('div');
        head.className = 'local-builds-group-head' + (collapsed ? ' is-collapsed' : '');
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'local-builds-group-toggle';
        toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        const name = document.createElement('span');
        name.className = 'local-builds-group-name' + (key === '' ? ' is-none' : '');
        name.textContent = g.label || LB_GROUP_EMPTY[lbGroupBy];
        const count = document.createElement('span');
        count.className = 'local-builds-group-count';
        count.textContent = String(g.builds.length);
        const arrow = document.createElement('span');
        arrow.className = 'local-builds-group-arrow';
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '▾';
        toggle.append(name, count, arrow);
        head.appendChild(toggle);
        // A named group (Group by Group) can be renamed or deleted.
        if(g.archived) head.classList.add('is-archived');
        if(lbGroupBy === 'folder' && key !== '' && !g.archived){
          const actions = document.createElement('span');
          actions.className = 'local-builds-group-actions';
          namedIndex++;
          // ▲ / ▼: move the group (not while searching - only some groups show).
          if(!words.length && namedCount > 1){
            [['▲', -1, 'Move group up'], ['▼', 1, 'Move group down']].forEach(([glyph, dir, label]) => {
              const mv = document.createElement('button');
              mv.type = 'button';
              mv.className = 'local-builds-group-action is-move';
              mv.textContent = glyph;
              mv.title = label;
              mv.setAttribute('aria-label', `${label}: ${g.label}`);
              mv.disabled = dir < 0 ? namedIndex === 0 : namedIndex === namedCount - 1;
              mv.addEventListener('click', () => shiftGroup(g.label, dir));
              actions.appendChild(mv);
            });
          }
          const ren = document.createElement('button');
          ren.type = 'button';
          ren.className = 'local-builds-group-action';
          ren.textContent = 'Rename';
          ren.addEventListener('click', () => openGroupEditor(g.label));
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'local-builds-group-action is-danger';
          del.textContent = 'Delete';
          del.addEventListener('click', () => {
            const n = g.builds.length;
            let ok = true;
            try{ ok = confirm(n ? `Delete the group "${g.label}"? Its ${n} build${n === 1 ? '' : 's'} move to Ungrouped (nothing is deleted).` : `Delete the empty group "${g.label}"?`); } catch(e){ ok = true; }
            if(!ok) return;
            moveGroup(g.label, '');
            renderLocalBuildsList(false);
          });
          actions.append(ren, del);
          head.appendChild(actions);
        }
        toggle.addEventListener('click', () => {
          if(lbCollapsed.has(collapseKey)) lbCollapsed.delete(collapseKey); else lbCollapsed.add(collapseKey);
          saveLbPrefs();
          renderLocalBuildsList(false);
        });
        // Past the current page: the heading waits for "Load more" too.
        if(shown < localBuildsRenderCount) localBuildsListEl.appendChild(head);
      }
      if(collapsed) return;
      if(headings && !g.archived && !g.builds.length && shown < localBuildsRenderCount){
        const empty = document.createElement('p');
        empty.className = 'local-builds-group-empty local-builds-group-head';
        empty.textContent = 'No builds yet - pick this group when you save or edit a build (or use the group chip on a build).';
        localBuildsListEl.appendChild(empty);
      }
      g.builds.forEach(b => {
        total++;
        if(shown >= localBuildsRenderCount) return;
        localBuildsListEl.appendChild(renderLocalBuildCard(b));
        shown++;
      });
    });
    updateLocalBuildsLoadMoreUI(shown, total);
  }

  // The builds under the headings Local Builds shows now (Group / Tag /
  // Mastery / None, the player's own group order), for the build picker
  // (16-battle-sims-enemy.js): [{ label, builds }], '' = no heading.
  window.__groupLocalBuildsForPicker = (builds) => {
    const groups = new Map();
    builds.forEach(b => {
      const g = lbGroupBy === 'none' ? '' : localBuildGroupOf(b);
      const k = g.toLowerCase();
      if(!groups.has(k)) groups.set(k, { label: g, builds: [] });
      groups.get(k).builds.push(b);
    });
    const ordered = [...groups.entries()].sort(([a], [b]) => (a === '') - (b === '') ||
      (lbGroupBy === 'folder' ? compareGroups(a, b) : a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })));
    if(ordered.length === 1 && ordered[0][0] === '') return [{ label: '', builds: ordered[0][1].builds }];
    return ordered.map(([k, g]) => ({ label: g.label || LB_GROUP_EMPTY[lbGroupBy] || 'Other', builds: g.builds }));
  };

  function updateLocalBuildsLoadMoreUI(shown, total){
    if(!localBuildsLoadMoreBtn) return;
    const remaining = total - shown;
    const show = remaining > 0;
    localBuildsLoadMoreBtn.style.display = show ? '' : 'none';
    if(localBuildsLoadMoreCount){
      localBuildsLoadMoreCount.textContent = show ? `(${remaining} more)` : '';
    }
  }

  if(localBuildsLoadMoreBtn){
    localBuildsLoadMoreBtn.addEventListener('click', () => {
      localBuildsRenderCount += LOCAL_BUILDS_PAGE_SIZE;
      renderLocalBuildsList(false);
    });
  }

  renderLocalBuildsList();
  mergeServerBuildsIntoLocal(true).then(reconcilePublishedLinks);

  // Opening Local Builds redraws it from storage (so the Publish /
  // Update / Remove Public buttons always match what is saved) and
  // re-checks the published links.
  document.querySelectorAll('.tab-btn[data-tab="builds"], .side-drawer-item[data-tab="builds"], .build-menu-item[data-tab="builds"]').forEach(btn => {
    btn.addEventListener('click', () => {
      renderLocalBuildsList(false);
      reconcilePublishedLinks();
    });
  });

  // ---- SAVE / EDIT BUILD MODAL ----
  // Single modal shared by two flows:
  //   - "Save" (Build menu): creates a new Local Build from the current
  //     equipment/items/notes, name + description entered here.
  //   - "Edit" (on a saved card): renames/redescribes that build in
  //     place, leaving its equipment/items/notes/savedAt untouched.
  // Replaces the old prompt()-based flow for both fields.
  const saveBuildOverlay = document.getElementById('save-build-overlay');
  const saveBuildForm = document.getElementById('save-build-form');
  const saveBuildTitle = document.getElementById('save-build-title');
  const saveBuildClose = document.getElementById('save-build-close');
  const saveBuildCancel = document.getElementById('save-build-cancel');
  const saveBuildSubmit = document.getElementById('save-build-submit');
  const saveBuildNameInput = document.getElementById('save-build-name-input');
  const saveBuildDescriptionInput = document.getElementById('save-build-description-input');
  const saveBuildDescriptionCounter = document.getElementById('save-build-description-counter');
  const saveBuildTagBtns = document.querySelectorAll('.save-build-tag-btn');
  const saveBuildFolderInput = document.getElementById('save-build-folder-input');
  const saveBuildFolderList = document.getElementById('save-build-folder-list');
  // Group dropdown: every group in use (and the ones made with "+ New
  // group"), narrowed by what is typed; a new name can just be typed.
  const saveBuildFolderCombo = document.getElementById('save-build-folder-combo');
  let folderActive = -1;
  function folderOptions(){ return saveBuildFolderList ? Array.from(saveBuildFolderList.querySelectorAll('.combo-option')) : []; }
  function fillFolderSuggestions(){
    if(!saveBuildFolderList || !saveBuildFolderInput) return;
    const typed = normalizeBuildFolder(saveBuildFolderInput.value).toLowerCase();
    const all = localBuildFolders();
    const exact = all.some(f => f.toLowerCase() === typed);
    // The list narrows as you type, but shows everything for an exact pick.
    const shown = exact || !typed ? all : all.filter(f => f.toLowerCase().includes(typed));
    saveBuildFolderList.innerHTML = '';
    const addOpt = (value, label, cls) => {
      const o = document.createElement('div');
      o.className = 'combo-option' + (cls ? ' ' + cls : '');
      o.setAttribute('role', 'option');
      o.dataset.value = value;
      o.textContent = label;
      o.addEventListener('mousedown', e => {
        e.preventDefault();
        saveBuildFolderInput.value = value;
        closeFolderList();
      });
      saveBuildFolderList.appendChild(o);
    };
    addOpt('', 'No group', 'folder-none' + (!typed ? ' selected' : ''));
    shown.forEach(f => addOpt(f, f, f.toLowerCase() === typed ? 'selected' : ''));
    if(typed && !exact) addOpt(normalizeBuildFolder(saveBuildFolderInput.value), `+ New group "${normalizeBuildFolder(saveBuildFolderInput.value)}"`, 'folder-new');
    folderActive = -1;
  }
  function openFolderList(){
    if(!saveBuildFolderCombo) return;
    fillFolderSuggestions();
    saveBuildFolderCombo.classList.add('open');
    saveBuildFolderInput.setAttribute('aria-expanded', 'true');
  }
  function closeFolderList(){
    if(!saveBuildFolderCombo) return;
    saveBuildFolderCombo.classList.remove('open');
    saveBuildFolderInput.setAttribute('aria-expanded', 'false');
  }
  if(saveBuildFolderCombo && saveBuildFolderInput){
    saveBuildFolderInput.addEventListener('focus', openFolderList);
    saveBuildFolderInput.addEventListener('click', openFolderList);
    saveBuildFolderInput.addEventListener('input', openFolderList);
    saveBuildFolderInput.addEventListener('blur', () => setTimeout(closeFolderList, 100));
    saveBuildFolderCombo.querySelector('.combo-arrow').style.pointerEvents = 'auto';
    saveBuildFolderCombo.querySelector('.combo-arrow').addEventListener('mousedown', e => {
      e.preventDefault();
      if(saveBuildFolderCombo.classList.contains('open')) closeFolderList();
      else { saveBuildFolderInput.focus(); openFolderList(); }
    });
    saveBuildFolderInput.addEventListener('keydown', e => {
      const opts = folderOptions();
      const open = saveBuildFolderCombo.classList.contains('open');
      if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){
        e.preventDefault();
        if(!open) openFolderList();
        const list = folderOptions();
        if(!list.length) return;
        folderActive = (folderActive + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
        list.forEach((o, i) => o.classList.toggle('active', i === folderActive));
        list[folderActive].scrollIntoView({ block: 'nearest' });
      } else if(e.key === 'Enter' && open && folderActive >= 0 && opts[folderActive]){
        e.preventDefault();
        saveBuildFolderInput.value = opts[folderActive].dataset.value;
        closeFolderList();
      } else if(e.key === 'Escape' && open){
        // Only the list closes, not the whole modal.
        e.preventDefault();
        e.stopPropagation();
        closeFolderList();
      }
    });
  }

  let saveBuildModalState = { mode: 'create', buildId: null, tag: null };

  // "Save as" (PvP / Dungeon lineup only): the whole lineup as one build,
  // each kit as its own build, or just the kit on screen.
  const saveAsSection = document.getElementById('save-build-as-section');
  const saveAsBtns = document.querySelectorAll('.save-build-as-btn');
  const saveAsHint = document.getElementById('save-build-as-hint');
  const SAVE_AS_HINTS = {
    lineup: 'One build holding all its kits (gear, pet, rune). Load brings the whole lineup back.',
    split: 'Each non-empty kit becomes its own build, named "<name> · Kit N · <archetype>".',
    kit: 'Only the kit on screen, as a normal build.'
  };
  let saveAs = 'lineup';
  let saveAsKitName = '';
  function setSaveAs(v){
    saveAs = v;
    saveAsBtns.forEach(b => {
      const on = b.dataset.saveAs === v;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    if(saveAsHint) saveAsHint.textContent = SAVE_AS_HINTS[v] || '';
    // The suggested name follows the choice until the player types one.
    if(saveBuildNameInput && saveBuildModalState.mode === 'create' && saveBuildNameInput.dataset.suggested === saveBuildNameInput.value){
      const kind = typeof window.__getLineupKind === 'function' ? window.__getLineupKind() : null;
      const next = v === 'kit' ? saveAsKitName : uniqueBuildName(kind === 'raid' ? 'Raid Wars Lineup' : kind === 'map' ? 'Map Lineup' : (kind === 'pvp' ? 'Arena Lineup' : 'Dungeon Lineup'));
      saveBuildNameInput.value = next;
      saveBuildNameInput.dataset.suggested = next;
    }
  }
  saveAsBtns.forEach(b => b.addEventListener('click', () => setSaveAs(b.dataset.saveAs)));

  function setSaveBuildTag(tag){
    saveBuildModalState.tag = normalizeBuildTag(tag);
    saveBuildTagBtns.forEach(btn => {
      const isActive = (btn.dataset.tag || '') === (saveBuildModalState.tag || '');
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    });
  }

  saveBuildTagBtns.forEach(btn => {
    btn.addEventListener('click', () => setSaveBuildTag(btn.dataset.tag || null));
  });
  // The HUNT button names this week's Hunt (Admin -> Site -> Hunt
  // number), the number a build saved with it gets.
  const huntTagBtn = document.querySelector('.save-build-tag-btn[data-tag="hunt"]');
  if(huntTagBtn){
    fetch('/api/site-settings')
      .then(r => r.ok ? r.json() : null)
      .then(s => { if(s && Number.isInteger(s.huntNumber)) huntTagBtn.textContent = `HUNT ${s.huntNumber}`; })
      .catch(() => { /* plain "HUNT" */ });
  }

  function updateSaveBuildDescriptionCounter(){
    if(!saveBuildDescriptionCounter || !saveBuildDescriptionInput) return;
    saveBuildDescriptionCounter.textContent = `${saveBuildDescriptionInput.value.length} / ${MAX_DESCRIPTION_LENGTH}`;
  }

  function closeSaveBuildModal(){
    if(saveBuildOverlay) saveBuildOverlay.classList.remove('open');
  }

  // opts: { mode: 'create'|'edit', buildId?, name?, description?, tag?, namePlaceholder? }
  function openSaveBuildModal(opts){
    opts = opts || {};
    // A new save made in Dungeon mode starts on the DUNG tag.
    // (a Raid Wars / Map lineup on screen: its own tag, before DUNG)
    let tag = normalizeBuildTag(opts.tag);
    const lk = typeof window.__getLineupKind === 'function' ? window.__getLineupKind() : null;
    if(!tag && (opts.mode || 'create') === 'create' && (lk === 'raid' || lk === 'map')) tag = lk;
    if(!tag && (opts.mode || 'create') === 'create' && typeof window.__getNormMode === 'function' && window.__getNormMode() === 'dungeon') tag = 'dung';
    saveBuildModalState = { mode: opts.mode || 'create', buildId: opts.buildId || null, tag };

    if(saveBuildTitle) saveBuildTitle.textContent = saveBuildModalState.mode === 'edit' ? 'Edit Build' : 'Save Build';
    if(saveBuildSubmit) saveBuildSubmit.textContent = saveBuildModalState.mode === 'edit' ? 'Save Changes' : 'Save';
    if(saveBuildNameInput){
      saveBuildNameInput.value = opts.name || '';
      saveBuildNameInput.placeholder = opts.namePlaceholder || 'Untitled Build';
    }
    if(saveBuildDescriptionInput) saveBuildDescriptionInput.value = opts.description || '';
    // Lineup choices: a new save while Equipment is on PvP / Dungeon.
    const lineupSave = saveBuildModalState.mode === 'create' && typeof window.__isLineupMode === 'function' && window.__isLineupMode();
    if(saveAsSection) saveAsSection.hidden = !lineupSave;
    const kitCount = typeof window.__lineupKitCount === 'function' ? window.__lineupKitCount() : 3;
    document.querySelectorAll('.save-as-kits').forEach(el => { el.textContent = String(kitCount); });
    if(saveBuildNameInput){
      saveBuildNameInput.dataset.suggested = saveBuildNameInput.value;
      saveAsKitName = saveBuildNameInput.value;
    }
    if(lineupSave) setSaveAs('lineup'); else saveAs = 'kit';
    if(saveBuildFolderInput){
      // A new save starts in the group being viewed (Local Builds filter).
      saveBuildFolderInput.value = opts.folder != null ? opts.folder : '';
      fillFolderSuggestions();
    }
    updateSaveBuildDescriptionCounter();
    setSaveBuildTag(saveBuildModalState.tag);

    if(saveBuildOverlay) saveBuildOverlay.classList.add('open');
    // The suggested name is pre-selected so typing replaces it instead of
    // appending to it.
    if(saveBuildNameInput) setTimeout(() => {
      saveBuildNameInput.focus();
      if(saveBuildModalState.mode === 'create') saveBuildNameInput.select();
    }, 0);
  }

  if(saveBuildDescriptionInput){
    saveBuildDescriptionInput.addEventListener('input', updateSaveBuildDescriptionCounter);
  }
  if(saveBuildClose) saveBuildClose.addEventListener('click', closeSaveBuildModal);
  if(saveBuildCancel) saveBuildCancel.addEventListener('click', closeSaveBuildModal);
  if(saveBuildOverlay){
    saveBuildOverlay.addEventListener('click', (e) => {
      if(e.target === saveBuildOverlay) closeSaveBuildModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && saveBuildOverlay && saveBuildOverlay.classList.contains('open')) closeSaveBuildModal();
  });

  if(saveBuildForm){
    saveBuildForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = saveBuildNameInput ? saveBuildNameInput.value : '';
      const description = saveBuildDescriptionInput ? saveBuildDescriptionInput.value : '';
      const tag = saveBuildModalState.tag;
      const folder = saveBuildFolderInput ? saveBuildFolderInput.value : '';

      if(saveBuildModalState.mode === 'edit'){
        const updated = updateLocalBuildMeta(saveBuildModalState.buildId, name, description, tag, folder);
        if(!updated){
          alert("Couldn't save changes - local storage may be full or unavailable.");
          return;
        }
        closeSaveBuildModal();
        return;
      }

      let saved;
      if(saveAs === 'lineup' && typeof window.__getLineupSnapshot === 'function'){
        saved = saveLocalBuild(name || 'Lineup', description, tag, folder, window.__getLineupSnapshot());
      } else if(saveAs === 'split' && typeof window.__forEachLineupKit === 'function'){
        const base = (name || '').trim() || 'Lineup';
        saved = true;
        window.__forEachLineupKit((i, title) => {
          if(!saveLocalBuild(`${base} · ${title}`, description, tag, folder)) saved = null;
        });
      } else {
        saved = saveLocalBuild(name, description, tag, folder);
      }
      if(!saved){
        alert("Couldn't save this build - local storage may be full or unavailable.");
        return;
      }
      closeSaveBuildModal();

      const buildsTabBtn = document.querySelector('.tab-btn[data-tab="builds"]');
      if(buildsTabBtn) buildsTabBtn.click();
    });
  }

  // ---- SAVE BUTTON (Build menu) ----
  // Wires the previously-disabled "Save" button to open the modal above
  // instead of saving immediately - the name/description are entered
  // there and saveLocalBuild() runs on submit.
  const saveBuildBtn = document.getElementById('save-build-btn');
  if(saveBuildBtn){
    saveBuildBtn.addEventListener('click', () => {
      const hasAnything = itemsRegistry.size > 0 || equippedBySlot.size > 0;
      if(!hasAnything){
        let proceed = true;
        try{
          proceed = confirm('This build is empty - save it anyway?');
        } catch(e){
          proceed = true;
        }
        if(!proceed) return;
      }

      const masteryEl = document.getElementById('build-archetype-heading');
      const mastery = masteryEl ? masteryEl.textContent.trim() : '';

      const suggested = uniqueBuildName(mastery || 'Untitled Build');
      openSaveBuildModal({ mode: 'create', name: suggested, namePlaceholder: suggested });
    });
  }
