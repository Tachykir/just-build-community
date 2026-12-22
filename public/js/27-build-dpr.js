  // =========================================================
  // BUILD DPR - damage per round against the Training Dummy.
  //
  // Same server calculation as Battle Simulations → Calculate DPR
  // (original game combat code, 100 fights, gear depth, 20 rounds,
  // current pet) via POST /api/battle-sim/build-dpr - available without
  // PLUS, returns only the number and never touches the Battle
  // Simulations log or Damage Breakdown. Results are cached per build fingerprint (equipped
  // items + pet), so the Equipment tab shows "DPR <value>" while the
  // build is unchanged and a Calculate button as soon as anything that
  // affects it changes.
  //
  // Public hooks:
  //   window.__getCurrentDpr()      -> { dpr, rounds } | null (fresh only)
  //   window.__ensureBuildDpr()     -> Promise<{ dpr, rounds } | null>
  //   window.__recordBuildDpr(v, r) -> store a result for the current build
  //   window.formatDprCompact(v)    -> "16.2B"
  // =========================================================
  (function(){
    // Suffixed with the game bundle the battle simulator runs, so DPR
    // measured with an older combat engine is not shown as current.
    const CACHE_KEY = 'justbuild_dpr_cache_8a7005f2';
    const DPR_ROUNDS = 20;
    const MAX_CACHE = 40;

    const valueEl = document.getElementById('build-dpr-value');
    const noteEl = document.getElementById('build-dpr-note');
    const calcBtn = document.getElementById('build-dpr-calc-btn');

    function formatDprCompact(n){
      const v = Math.round(Number(n) || 0);
      const a = Math.abs(v);
      const r = (x, d) => String(Math.round(x * Math.pow(10, d)) / Math.pow(10, d));
      if(a < 1000) return String(v);
      if(a < 1e6){ const x = a / 1e3; return (x < 10 ? r(x, 1) : r(x, 0)) + 'k'; }
      if(a < 1e9){ const x = a / 1e6; return (x < 10 ? r(x, 1) : r(x, 0)) + 'M'; }
      if(a < 1e12) return r(a / 1e9, 1) + 'B';
      return r(a / 1e12, 2) + 'T';
    }
    window.formatDprCompact = formatDprCompact;

    function readCache(){
      try{ return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {}; } catch(e){ return {}; }
    }
    function writeCache(cache){
      const keys = Object.keys(cache).sort((a, b) => (cache[b].at || 0) - (cache[a].at || 0));
      keys.slice(MAX_CACHE).forEach(k => delete cache[k]);
      try{ localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch(e){ /* storage full/unavailable */ }
    }

    function gatherSlots(){
      const slots = {};
      if(typeof equippedBySlot === 'undefined' || typeof itemsRegistry === 'undefined') return slots;
      equippedBySlot.forEach((itemId, slotKey) => {
        const entry = itemsRegistry.get(itemId);
        if(entry && entry.data) slots[slotKey] = entry.data;
      });
      return slots;
    }
    function currentPet(){
      return typeof window.__getBattlePet === 'function' ? window.__getBattlePet() : null;
    }

    // Fingerprint of everything that changes the DPR result.
    function hashString(str){
      let h = 5381;
      for(let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
      return (h >>> 0).toString(36);
    }
    function currentSignature(){
      const slots = gatherSlots();
      const keys = Object.keys(slots).sort();
      if(!keys.length) return null;
      const parts = keys.map(k => {
        const it = slots[k] || {};
        return [k, it.name, it.type, it.rarityKey, it.depth, it.quality, it.effectName,
          (it.affixes || []).join(','), (it.affixValues || []).join(',')].join('|');
      });
      const pet = currentPet();
      parts.push(pet ? JSON.stringify([pet.speciesId, pet.rarity, pet.level, pet.carryItem && pet.carryItem.effectName]) : 'nopet');
      return hashString(parts.join('#'));
    }

    function getCurrentDpr(){
      const sig = currentSignature();
      if(!sig) return null;
      const hit = readCache()[sig];
      return hit && hit.rounds === DPR_ROUNDS ? { dpr: hit.dpr, rounds: hit.rounds } : null;
    }
    window.__getCurrentDpr = getCurrentDpr;

    function recordBuildDpr(dpr, rounds){
      const sig = currentSignature();
      if(!sig || !Number.isFinite(Number(dpr))) return;
      if(rounds && Number(rounds) !== DPR_ROUNDS) return; // Equipment DPR is always the 20-round value
      const cache = readCache();
      cache[sig] = { dpr: Number(dpr), rounds: rounds || DPR_ROUNDS, at: Date.now() };
      writeCache(cache);
      render();
    }
    window.__recordBuildDpr = recordBuildDpr;

    let inFlight = null;
    function ensureBuildDpr(){
      const cached = getCurrentDpr();
      if(cached) return Promise.resolve(cached);
      if(inFlight) return inFlight;
      const slots = gatherSlots();
      if(!Object.keys(slots).length) return Promise.resolve(null);
      const sigAtStart = currentSignature();
      setBusy(true);
      inFlight = fetch('/api/battle-sim/build-dpr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slots, pet: currentPet() })
      })
        .then(async res => {
          const data = await res.json().catch(() => null);
          if(!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status));
          const perRound = data ? data.dpr : null;
          const rounds = (data && data.rounds) || DPR_ROUNDS;
          if(!Number.isFinite(Number(perRound))) throw new Error('No DPR in the response.');
          // store under the fingerprint the request was made for
          const cache = readCache();
          cache[sigAtStart] = { dpr: Number(perRound), rounds, at: Date.now() };
          writeCache(cache);
          if(noteEl) noteEl.textContent = '';
          return { dpr: Number(perRound), rounds };
        })
        .catch(err => {
          if(noteEl) noteEl.textContent = err.message || 'Could not calculate DPR.';
          return null;
        })
        .finally(() => {
          inFlight = null;
          setBusy(false);
          render();
        });
      return inFlight;
    }
    window.__ensureBuildDpr = ensureBuildDpr;

    function setBusy(busy){
      if(!calcBtn) return;
      calcBtn.disabled = busy;
      calcBtn.textContent = busy ? 'Calculating…' : 'Calculate';
    }

    let lastRenderedSig;
    function render(){
      if(!valueEl || !calcBtn) return;
      const sig = currentSignature();
      lastRenderedSig = sig;
      const cached = sig ? readCache()[sig] : null;
      const hit = cached && cached.rounds === DPR_ROUNDS ? cached : null;
      if(!sig){
        valueEl.textContent = '-';
        valueEl.title = '';
        calcBtn.style.display = 'none';
        return;
      }
      if(hit){
        valueEl.textContent = formatDprCompact(hit.dpr);
        valueEl.title = `${Math.round(hit.dpr).toLocaleString('en-US')} damage per round · Training Dummy · ${hit.rounds} rounds · 100-run average`;
        calcBtn.style.display = inFlight ? '' : 'none';
      } else {
        valueEl.textContent = '';
        valueEl.title = '';
        calcBtn.style.display = '';
      }
    }

    if(calcBtn) calcBtn.addEventListener('click', () => ensureBuildDpr());

    // Re-check the fingerprint whenever stats are recomputed (any gear
    // change) and periodically (pet changes live in another module).
    if(typeof computeEquippedStats === 'function'){
      const original = computeEquippedStats;
      // eslint-disable-next-line no-global-assign
      computeEquippedStats = function(){
        const out = original.apply(this, arguments);
        try{ render(); } catch(e){ /* visual only */ }
        return out;
      };
    }
    setInterval(() => {
      const sig = currentSignature();
      if(sig !== lastRenderedSig) render();
    }, 1000);
    render();
  })();
