  // =========================================================
  // EQUIPMENT: one Depth / Quality for the items in your build
  // =========================================================
  // The "Depth · Quality" button next to DPR. Every item in "Items in your
  // build" (or only the equipped ones) gets the Depth and/or Quality
  // typed; an empty field keeps each item's own.
  //
  // Values follow the game formulas (02a): a line that is its exact roll
  // at the item's current Depth / Quality (any tier) is rolled again at
  // the new ones in the same tier; any other line (a reforge, a typed-in
  // value) is scaled by how much that roll changes, so it keeps its place
  // in the range. Defense the same way. Item Level is recomputed.
  (function(){
    const $ = (id) => document.getElementById(id);
    const btn = $('build-roll-btn'), panel = $('build-roll-panel');
    if(!btn || !panel) return;
    const depthEl = $('build-roll-depth'), qualityEl = $('build-roll-quality'), hint = $('build-roll-hint');
    const DEFAULT_HINT = hint.textContent;
    const say = (text, cls) => { hint.textContent = text; hint.className = 'build-roll-hint' + (cls ? ' ' + cls : ''); };

    function toggle(open){
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if(open){ say(DEFAULT_HINT); depthEl.focus(); }
    }
    btn.addEventListener('click', () => toggle(panel.hidden));
    $('build-roll-close').addEventListener('click', () => toggle(false));
    depthEl.addEventListener('input', () => { depthEl.value = depthEl.value.replace(/\D/g, '').slice(0, 7); });
    qualityEl.addEventListener('input', () => { qualityEl.value = qualityEl.value.replace(/[^0-9.,%]/g, ''); });

    const qualityText = (q) => (Math.round(q * 100) / 100).toFixed(2).replace('.', ',').replace(/,00$/, '').replace(/(,\d)0$/, '$1') + '%';
    const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : NaN; };

    // Rescales one stored item (item.data) in place; false if it has no
    // rarity or no Depth / Quality to start from.
    function rescale(item, newDepth, newQuality){
      const rk = gameRarityKey(item.rarityKey || item.rarity);
      if(!item.rarityKey && !item.rarity) return false;
      const oldD = parseInt(String(item.depth || '').replace(/\D/g, ''), 10) || 0;
      const oldQ = parseQualityNumber(item.quality);
      const d = newDepth || oldD;
      const q = newQuality != null ? newQuality : oldQ;
      if(!d || q == null) return false;
      const names = (item.affixes || []).map(canonicalAffixName);
      const element = item.element || ((rk === 'legendary' || rk === 'mythic') && typeof findLegendMythicItem === 'function'
        ? (findLegendMythicItem(item.type, item.rarity, item.name) || {}).element : '');
      const tiers = gameAffixTiers(item.type, rk, names, element, item.name);
      const roll = (n, D, Q, t) => (n === 'Defense' ? gameDefenseValue(rk, D, Q) : gameAffixValue(n, rk, D, Q, t));
      item.affixValues = names.map((n, i) => {
        if(!n) return '';
        const old = num((item.affixValues || [])[i]);
        if(!Number.isFinite(old) || !oldD || oldQ == null){
          const v = roll(n, d, q, tiers[i]);
          return v == null ? ((item.affixValues || [])[i] || '') : String(v);
        }
        const tier = [tiers[i], 'mid', 'low', 'high'].find(t => roll(n, oldD, oldQ, t) === old);
        if(tier) return String(roll(n, d, q, tier));
        const a = roll(n, oldD, oldQ, tiers[i]), b = roll(n, d, q, tiers[i]);
        return String(a && b ? Math.max(1, Math.round(old * b / a)) : old);
      });
      item.depth = String(d);
      item.quality = qualityText(q);
      if(item.scoreExact !== true) item.score = String(gameItemScore(d, rk, q));
      item.formulaVersion = GAME_ITEM_FORMULA_VERSION;
      delete item.pvpVersion; // the PvP variant is derived from the values
      if(typeof ensurePvpVariant === 'function') ensurePvpVariant(item);
      return true;
    }

    $('build-roll-apply').addEventListener('click', () => {
      const dRaw = depthEl.value.trim(), qRaw = qualityEl.value.trim();
      const depth = dRaw ? parseInt(dRaw, 10) : null;
      if(dRaw && !(depth >= 1 && depth <= 9999999)) return say('Depth: 1 to 9,999,999.', 'err');
      let quality = null;
      if(qRaw && qRaw !== '%'){
        quality = parseQualityNumber(qRaw);
        if(quality == null || quality < 70 || quality > 105) return say('Quality: 70% to 105%.', 'err');
      }
      if(!depth && quality == null) return say('Type a Depth, a Quality or both.', 'err');
      const scope = (panel.querySelector('input[name="build-roll-scope"]:checked') || {}).value || 'all';
      const equipped = new Set(Array.from(equippedBySlot.values()).map(String));
      let changed = 0, skipped = 0;
      itemsRegistry.forEach((entry, id) => {
        if(!entry || !entry.data) return;
        if(scope === 'equipped' && !equipped.has(String(id))) return;
        const item = JSON.parse(JSON.stringify(entry.data));
        if(rescale(item, depth, quality)){ updateItem(id, item); changed++; } else skipped++;
      });
      // New items follow the new Depth too.
      if(depth){
        const yd = $('your-depth-input');
        if(yd){ yd.value = String(depth); yd.dispatchEvent(new Event('input', { bubbles: true })); yd.dispatchEvent(new Event('change', { bubbles: true })); }
      }
      if(typeof refreshAllEquippedSlots === 'function') refreshAllEquippedSlots();
      const what = [depth ? `Depth ${depth.toLocaleString('en-US')}` : '', quality != null ? `Quality ${qualityText(quality)}` : ''].filter(Boolean).join(' and ');
      say(changed ? `${what} set on ${changed} item${changed === 1 ? '' : 's'}${skipped ? ` (${skipped} without rarity left as they are)` : ''}.` : (scope === 'equipped' ? 'Nothing is equipped.' : 'No items in your build.'), changed ? 'ok' : 'err');
    });
  })();
