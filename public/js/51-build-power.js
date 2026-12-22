  // =========================================================
  // BUILD POWER - the game's "Power" of a build (its Character screen and
  // loadout chips, in place of Gear Level): what the equipped items' stats are
  // worth for the build's top schools, on the depth scale. Not an
  // average of the items' Power - the game weighs every stat by how much
  // the build uses it (kitStatLevel), so it comes from the game code on
  // the server: POST /api/battle-sim/build-power (server/battle-sim
  // engine power()). Results are cached per build fingerprint.
  //
  // Public hooks:
  //   window.__buildPowerOf(slots, pvp) -> Promise<{ buildPower, fit } | null>
  //     (calls made close together go out as one request)
  //   window.__refreshBuildPower()      -> refresh the Equipment / Battle
  //     Simulations "Power" stat for the equipped build
  // =========================================================
  (function(){
    // Suffixed with the game version the numbers come from.
    const CACHE_KEY = 'justbuild_build_power_1.0.10.79';
    const MAX_CACHE = 300;
    const BATCH_MAX = 60;
    const DESCRIPTION = "Power (as in the game): one number for your gear - what your items' stats are worth for your build, on the depth scale. Your top schools' masteries, your damage stat and crit count most (crit only up to its cap), generic stats less, other schools' stats barely. If your Power is at or above the depth, enemies are normal. Your Mythic is shown but not averaged.";

    let cache = null;
    function readCache(){
      if(cache) return cache;
      try{ cache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch(e){ cache = {}; }
      return cache;
    }
    function writeCache(){
      const c = readCache();
      const keys = Object.keys(c).sort((a, b) => (c[b].at || 0) - (c[a].at || 0));
      keys.slice(MAX_CACHE).forEach(k => delete c[k]);
      try{ localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch(e){ /* storage full/unavailable */ }
    }

    function hashString(str){
      let h = 5381;
      for(let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
      return (h >>> 0).toString(36);
    }
    // Everything of the items that changes the result.
    function signature(slots, pvp){
      const keys = Object.keys(slots || {}).sort();
      if(!keys.length) return null;
      return hashString(keys.map(k => {
        const it = slots[k] || {};
        return [k, it.name, it.type, it.rarityKey || it.rarity, it.depth, it.score, it.quality, it.effectName,
          (it.affixes || []).join(','), (it.affixValues || []).join(',')].join('|');
      }).join('#') + (pvp ? '#pvp' : ''));
    }

    // ---- batching: every call within a short moment goes out together ----
    let queue = [];
    let timer = null;
    const inFlight = new Map(); // signature -> Promise
    function flush(){
      timer = null;
      const batch = queue.splice(0, BATCH_MAX);
      if(queue.length) timer = setTimeout(flush, 0);
      if(!batch.length) return;
      fetch('/api/battle-sim/build-power', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ builds: batch.map(b => ({ slots: b.slots, pvp: b.pvp })) })
      })
        .then(res => res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status)))
        .then(data => {
          const list = (data && data.builds) || [];
          batch.forEach((b, i) => {
            const r = list[i];
            const value = r && !r.error && Number.isFinite(Number(r.buildPower)) ? { buildPower: Number(r.buildPower), fit: r.fit || null, gearLevel: r.gearLevel == null ? null : Number(r.gearLevel) } : null;
            if(value){ readCache()[b.sig] = { v: value, at: Date.now() }; }
            b.resolve(value);
          });
          writeCache();
        })
        .catch(() => batch.forEach(b => b.resolve(null)))
        .finally(() => batch.forEach(b => inFlight.delete(b.sig)));
    }

    function buildPowerOf(slots, pvp){
      const sig = signature(slots, pvp);
      if(!sig) return Promise.resolve(null);
      const hit = readCache()[sig];
      if(hit) return Promise.resolve(hit.v);
      if(inFlight.has(sig)) return inFlight.get(sig);
      const p = new Promise(resolve => {
        queue.push({ sig, slots, pvp: !!pvp, resolve });
        if(!timer) timer = setTimeout(flush, 30);
      });
      inFlight.set(sig, p);
      return p;
    }
    window.__buildPowerOf = buildPowerOf;
    // The cached value right away (or undefined), for synchronous renders.
    window.__cachedBuildPowerOf = function(slots, pvp){
      const sig = signature(slots, pvp);
      const hit = sig && readCache()[sig];
      return hit ? hit.v : undefined;
    };

    // ---- Equipment / Battle Simulations rows ----
    function equippedSlots(){
      const slots = {};
      if(typeof equippedBySlot === 'undefined' || typeof itemsRegistry === 'undefined') return slots;
      equippedBySlot.forEach((itemId, slotKey) => {
        const entry = itemsRegistry.get(itemId);
        if(entry && entry.data) slots[slotKey] = entry.data;
      });
      return slots;
    }
    function pvpMode(){
      return typeof window.__getNormMode === 'function' ? window.__getNormMode() !== 'off' : false;
    }
    function paint(value, pending){
      document.querySelectorAll('[data-build-power]').forEach(el => {
        el.textContent = value ? value.buildPower.toLocaleString('en-US') : (pending ? '…' : '-');
        const row = el.closest('.build-power-line');
        if(row) row.title = DESCRIPTION;
      });
      document.querySelectorAll('[data-build-power-fit]').forEach(el => {
        el.textContent = value && value.fit ? value.fit : '';
        el.hidden = !(value && value.fit);
      });
    }
    // ---- each item's Power, read against the kit on screen ----
    // The game's itemStatLevel: the depth an item's stats play like,
    // weighed toward the kit's top schools, so it changes with the kit.
    const itemPower = new WeakMap(); // item data -> Power
    window.__itemPowerOf = (item) => (item && itemPower.has(item) ? itemPower.get(item) : null);
    function askPower(slots, pvp, pool){
      return fetch('/api/battle-sim/build-power', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slots, pvp, pool })
      }).then(res => (res.ok ? res.json() : null)).catch(() => null);
    }
    let itemsSig = null;
    function refreshItems(slots, pvp){
      const pool = {};
      if(typeof itemsRegistry !== 'undefined') itemsRegistry.forEach((entry, id) => { if(entry && entry.data) pool[id] = entry.data; });
      const sig = `${signature(slots, pvp)}/${signature(pool, false)}`;
      if(sig === itemsSig) return;
      itemsSig = sig;
      if(!Object.keys(pool).length) return;
      askPower(slots, pvp, pool).then(r => {
        if(itemsSig !== sig || !r || !r.pool) return;
        Object.keys(pool).forEach(id => { if(Number.isFinite(r.pool[id])) itemPower.set(pool[id], r.pool[id]); });
        if(typeof refreshAllEquippedSlots === 'function') refreshAllEquippedSlots();
        if(typeof refreshItemRowsPower === 'function') refreshItemRowsPower();
      });
    }
    // An item being crafted, against the kit on screen.
    window.__previewItemPower = function(item){
      return askPower(equippedSlots(), pvpMode(), { item }).then(r => (r && r.pool && Number.isFinite(r.pool.item) ? r.pool.item : null));
    };

    let refreshTimer = null;
    let lastSig = null;
    let kitTaxDepth = null;
    // The depth the frontier tax reads for this kit (Power or item depth, the higher).
    window.__kitTaxDepth = () => kitTaxDepth;
    function refresh(){
      const slots = equippedSlots();
      const pvp = pvpMode();
      const sig = signature(slots, pvp);
      lastSig = sig;
      refreshItems(slots, pvp);
      if(!sig){ kitTaxDepth = null; paint(null, false); return; }
      const cached = window.__cachedBuildPowerOf(slots, pvp);
      if(cached !== undefined){ kitTaxDepth = cached ? cached.gearLevel : null; paint(cached, false); return; }
      paint(null, true);
      buildPowerOf(slots, pvp).then(v => { if(lastSig === sig){ kitTaxDepth = v ? v.gearLevel : null; paint(v, false); } });
    }
    window.__refreshBuildPower = function(){
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refresh, 250);
    };
    window.__refreshBuildPower();
  })();

  // =========================================================
  // MAIN STAT TILES - a long number (Dungeon mode: Health and Attack in
  // the billions) shrinks its font until it fits its tile instead of
  // running into the next one (Equipment and Battle Simulations).
  // =========================================================
  (function(){
    const SEL = '.stat-columns:not(.mastery-columns) .stat-line > .stat-value';
    function fit(el){
      // (the themes size these with !important, so the fit is one too)
      el.style.removeProperty('font-size');
      el.style.whiteSpace = 'nowrap';
      const box = el.parentElement;
      if(!box || !box.clientWidth) return;
      const cs = getComputedStyle(box);
      const room = box.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
      const need = Math.max(el.scrollWidth, el.getBoundingClientRect().width);
      if(need <= room) return;
      const base = parseFloat(getComputedStyle(el).fontSize) || 20;
      el.style.setProperty('font-size', Math.max(10, Math.floor(base * room / need * 10) / 10) + 'px', 'important');
    }
    let queued = false;
    function fitAll(){
      queued = false;
      document.querySelectorAll(SEL).forEach(fit);
    }
    function later(){ if(!queued){ queued = true; requestAnimationFrame(fitAll); } }
    const watch = () => {
      document.querySelectorAll('.stat-columns:not(.mastery-columns)').forEach((cols) => {
        if(cols.__fitWatched) return;
        cols.__fitWatched = true;
        new MutationObserver(later).observe(cols, { childList: true, characterData: true, subtree: true });
        if(window.ResizeObserver) new ResizeObserver(later).observe(cols);
      });
      later();
    };
    if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
    window.addEventListener('resize', later);
    document.addEventListener('justbuild:theme-change', later);
  })();
