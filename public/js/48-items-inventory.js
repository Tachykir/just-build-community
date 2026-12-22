  // =========================================================
  // ITEMS -> INVENTORY: the player's game items, from screenshots
  // =========================================================
  // Screenshots of the game's Inventory are read on the device
  // (47-item-ocr.js) and every complete card becomes an item here. The
  // list lives in this browser (IndexedDB, localStorage as a fallback),
  // apart from the build: New Build and loading builds never touch it.
  // An item goes into the build with "Add to build" (a copy).
  (function(){
    const $ = (id) => document.getElementById(id);
    const tabBtns = Array.from(document.querySelectorAll('.items-subtab-btn'));
    const panel = $('items-inventory');
    const columns = document.querySelector('#view-items .items-columns');
    if(!panel || !columns || !tabBtns.length) return;
    const esc = (v) => (typeof escapeHtml === 'function' ? escapeHtml(v) : String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
    const listEl = $('inv-list'), countEl = $('inv-count'), progressEl = $('inv-progress'), reportEl = $('inv-report');
    const searchEl = $('inv-search'), rarityEl = $('inv-rarity'), sortEl = $('inv-sort');

    // ---- tabs ----
    const TAB_KEY = 'jb.itemsTab';
    function showTab(tab){
      const inv = tab === 'inventory';
      panel.hidden = !inv;
      columns.hidden = inv;
      tabBtns.forEach(b => { const on = b.dataset.itemsTab === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
      try{ localStorage.setItem(TAB_KEY, tab); } catch(e){ /* per visit */ }
    }
    tabBtns.forEach(b => b.addEventListener('click', () => showTab(b.dataset.itemsTab)));
    try{ if(localStorage.getItem(TAB_KEY) === 'inventory') showTab('inventory'); } catch(e){ /* default tab */ }

    // ---- storage ----
    const DB_NAME = 'jb-inventory', STORE = 'items', LS_KEY = 'jb.inventory.v1';
    let dbPromise = null;
    function db(){
      if(!dbPromise){
        dbPromise = new Promise((resolve, reject) => {
          if(!window.indexedDB) return reject(new Error('no IndexedDB'));
          const r = indexedDB.open(DB_NAME, 1);
          r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        }).catch(e => { dbPromise = Promise.resolve(null); return null; });
      }
      return dbPromise;
    }
    async function loadAll(){
      const d = await db();
      if(!d){ try{ return JSON.parse(localStorage.getItem(LS_KEY) || '[]') || []; } catch(e){ return []; } }
      return new Promise((resolve) => {
        const req = d.transaction(STORE, 'readonly').objectStore(STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
    }
    async function persist(changed, removedIds){
      const d = await db();
      if(!d){ try{ localStorage.setItem(LS_KEY, JSON.stringify(entries)); } catch(e){ /* storage full */ } return; }
      await new Promise((resolve) => {
        const tx = d.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE);
        (changed || []).forEach(e => st.put(e));
        (removedIds || []).forEach(id => st.delete(id));
        tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve;
      });
    }

    let entries = []; // { id, item, notes, added }
    const keyOf = (it) => [it.name, it.rarityKey, it.type, it.quality, (it.affixes || []).join('|'), (it.affixValues || []).join('|')].join('#').toLowerCase();

    // ---- list ----
    const RARITY_RANK = { mythic: 5, legendary: 4, epic: 3, rare: 2, common: 1 };
    const fmt = (v) => { const n = Number(v); return Number.isFinite(n) ? n.toLocaleString('en-US') : esc(v); };
    function statsHtml(it, doubt){
      const bad = new Set((doubt && doubt.lines) || []);
      return (it.affixes || []).map((a, i) => {
        const v = (it.affixValues || [])[i];
        const pct = a === 'Crit Damage';
        return `<span class="inv-stat${bad.has(i) ? ' inv-stat-doubt' : ''}"><b>+${fmt(v)}${pct ? '%' : ''}</b> ${esc(a)}${bad.has(i) ? ' <i>!</i>' : ''}</span>`;
      }).join('');
    }
    function render(){
      const q = (searchEl.value || '').trim().toLowerCase();
      const rar = rarityEl.value;
      let list = entries.filter(e => {
        const it = e.item;
        if(rar && it.rarityKey !== rar) return false;
        if(!q) return true;
        return [it.name, it.type, it.rarity, it.effectName].concat(it.affixes || []).join(' ').toLowerCase().includes(q);
      });
      const power = (it) => (typeof gameItemPowerOf === 'function' ? gameItemPowerOf(it) || 0 : 0);
      const by = sortEl.value;
      list.sort((a, b) => by === 'rarity' ? (RARITY_RANK[b.item.rarityKey] || 0) - (RARITY_RANK[a.item.rarityKey] || 0) || b.added - a.added
        : by === 'ilvl' ? (Number(b.item.score) || 0) - (Number(a.item.score) || 0)
        : by === 'power' ? power(b.item) - power(a.item)
        : by === 'name' ? String(a.item.name).localeCompare(String(b.item.name))
        : b.added - a.added);
      countEl.textContent = entries.length ? String(entries.length) : '';
      if(!entries.length){ listEl.innerHTML = '<div class="items-list-empty">No items yet - add screenshots above.</div>'; return; }
      if(!list.length){ listEl.innerHTML = '<div class="items-list-empty">No items match.</div>'; return; }
      listEl.innerHTML = '';
      list.forEach(e => listEl.appendChild(entryEl(e)));
    }
    function entryEl(e){
      const it = e.item;
      const wrap = document.createElement('div');
      wrap.className = 'inv-item';
      wrap.dataset.invId = e.id;
      const row = document.createElement('div');
      row.className = 'built-item-row inv-item-row';
      if(typeof applyItemContentToRow === 'function') applyItemContentToRow(row, it);
      else row.innerHTML = `<div class="built-item-info"><span class="built-item-name">${typeof variantNameHtml === 'function' ? variantNameHtml(it.name) : esc(it.name)}</span></div><button type="button" class="built-item-remove">&times;</button>`;
      const rm = row.querySelector('.built-item-remove');
      if(rm){ rm.title = 'Remove from Inventory'; rm.setAttribute('aria-label', 'Remove from Inventory'); rm.addEventListener('click', (ev) => { ev.stopPropagation(); removeEntry(e.id); }); }
      // "!" next to the name: read with doubt - opens the check (the card
      // as it was read, the doubtful lines marked, and the editor).
      const doubtful = (e.notes || []).length > 0;
      if(doubtful){
        wrap.classList.add('inv-doubtful');
        const nameEl = row.querySelector('.built-item-name');
        const flag = document.createElement('button');
        flag.type = 'button';
        flag.className = 'inv-flag';
        flag.textContent = '!';
        flag.title = 'Read with doubt - check it';
        flag.setAttribute('aria-label', 'Read with doubt - check it');
        flag.addEventListener('click', (ev) => { ev.stopPropagation(); openEditor(e, wrap); });
        if(nameEl) nameEl.after(flag); else row.prepend(flag);
      }
      wrap.appendChild(row);
      const extra = document.createElement('div');
      extra.className = 'inv-item-extra';
      extra.innerHTML = `
        <div class="inv-item-sub">${esc(it.type || '')} · Depth ${fmt(it.depth)} · Quality ${esc(it.quality || '')}</div>
        <div class="inv-stats">${statsHtml(it, e.doubt)}</div>
        ${doubtful ? `<div class="inv-notes">${e.notes.map(n => `<span>! ${esc(n)}</span>`).join('')}</div>` : ''}
        <div class="inv-actions">
          <button type="button" class="inv-act inv-add">Add to build</button>
          <button type="button" class="inv-act inv-edit">${doubtful ? 'Check' : 'Edit'}</button>
        </div>`;
      extra.querySelector('.inv-add').addEventListener('click', (ev) => addToBuild(e, ev.currentTarget));
      extra.querySelector('.inv-edit').addEventListener('click', () => openEditor(e, wrap));
      wrap.appendChild(extra);
      return wrap;
    }
    function addToBuild(e, btn){
      if(typeof addItemToBuildList !== 'function') return;
      const copy = JSON.parse(JSON.stringify(e.item));
      addItemToBuildList(copy);
      btn.textContent = 'Added ✓';
      btn.disabled = true;
      setTimeout(() => { btn.textContent = 'Add to build'; btn.disabled = false; }, 1600);
    }
    async function removeEntry(id){
      entries = entries.filter(x => x.id !== id);
      render();
      await persist([], [id]);
    }

    // Inline editor: name, depth, quality and every stat value (a line
    // the reader flagged, or a reforge).
    function openEditor(e, wrap){
      if(wrap.querySelector('.inv-editor')) return;
      const it = e.item;
      const ed = document.createElement('div');
      ed.className = 'inv-editor';
      const d = e.doubt || { lines: [], quality: false, depth: false };
      const bad = new Set(d.lines || []);
      const pv = e.preview;
      const shot = pv && pv.img ? `<figure class="inv-shot"><div class="inv-shot-frame"><img src="${pv.img}" alt="The card as it was read">${(pv.marks || []).map(m => `<span class="inv-shot-mark" style="top:${(m.top * 100).toFixed(2)}%;height:${Math.max(3, m.height * 100).toFixed(2)}%" title="${esc(m.what)}"></span>`).join('')}</div><figcaption>As read from the screenshot${(pv.marks || []).length ? ' - check the marked lines' : ''}</figcaption></figure>` : '';
      ed.innerHTML = `
        ${shot}
        <label>Name <input type="text" class="craft-input" data-f="name" value="${esc(it.name)}"></label>
        <label${d.depth ? ' class="inv-doubt"' : ''}>Depth${d.depth ? ' !' : ''} <input type="text" class="craft-input" data-f="depth" inputmode="numeric" value="${esc(it.depth)}"></label>
        <label${d.quality ? ' class="inv-doubt"' : ''}>Quality${d.quality ? ' !' : ''} <input type="text" class="craft-input" data-f="quality" inputmode="decimal" value="${esc(it.quality)}"></label>
        ${(it.affixes || []).map((a, i) => `<label${bad.has(i) ? ' class="inv-doubt"' : ''}>${esc(a)}${bad.has(i) ? ' !' : ''} <input type="text" class="craft-input" data-v="${i}" inputmode="numeric" value="${esc((it.affixValues || [])[i])}"></label>`).join('')}
        <div class="inv-actions"><button type="button" class="inv-act inv-save">Save</button><button type="button" class="inv-act inv-cancel">Cancel</button></div>`;
      ed.querySelector('.inv-cancel').addEventListener('click', () => ed.remove());
      ed.querySelector('.inv-save').addEventListener('click', async () => {
        const get = (f) => ed.querySelector(`[data-f="${f}"]`).value.trim();
        const depth = parseInt(get('depth').replace(/\D/g, ''), 10);
        const qn = parseFloat(get('quality').replace('%', '').replace(',', '.'));
        if(get('name')) it.name = get('name');
        if(depth > 0) it.depth = String(depth);
        if(Number.isFinite(qn)){
          const q = Math.min(105, Math.max(70, qn));
          it.quality = q.toFixed(2).replace('.', ',').replace(/,00$/, '').replace(/(,\d)0$/, '$1') + '%';
        }
        ed.querySelectorAll('[data-v]').forEach(inp => { it.affixValues[Number(inp.dataset.v)] = inp.value.replace(/[^\d.]/g, ''); });
        if(typeof gameItemScore === 'function') it.score = String(gameItemScore(Number(it.depth), it.rarityKey, parseFloat(String(it.quality).replace('%', '').replace(',', '.'))));
        delete it.pvpVersion; // the PvP variant is derived from the values
        // Checked: the doubt and the picture are no longer needed.
        e.notes = [];
        delete e.doubt;
        delete e.preview;
        render();
        await persist([e]);
      });
      wrap.appendChild(ed);
      const first = ed.querySelector('.inv-doubt input');
      if(first) first.focus();
    }

    [searchEl, rarityEl, sortEl].forEach(el => el.addEventListener(el === searchEl ? 'input' : 'change', render));
    $('inv-clear').addEventListener('click', async () => {
      if(!entries.length) return;
      if(!window.confirm(`Remove all ${entries.length} items from the Inventory?`)) return;
      const ids = entries.map(e => e.id);
      entries = [];
      render();
      await persist([], ids);
    });

    // ---- screenshots ----
    let busy = false;
    const queue = [];
    const barEl = $('inv-bar'), barFill = barEl ? barEl.querySelector('span') : null;
    function say(text){ progressEl.hidden = !text; progressEl.textContent = text || ''; }
    function bar(f){
      if(!barEl) return;
      barEl.hidden = f == null;
      if(f != null){ barFill.style.width = (Math.max(0, Math.min(1, f)) * 100).toFixed(1) + '%'; barEl.setAttribute('aria-valuenow', String(Math.round(f * 100))); }
    }
    async function addFiles(files){
      const imgs = Array.from(files || []).filter(f => /^image\//.test(f.type));
      if(!imgs.length) return;
      queue.push(...imgs);
      if(busy) return;
      busy = true;
      const report = { added: [], dupes: 0, skipped: [], failed: [] };
      let n = 0;
      while(queue.length){
        const f = queue.shift();
        n++;
        const total = n + queue.length;
        const label = `Screenshot ${n} of ${total}`;
        let step = 'loading the text reader';
        const show = (frac) => { bar((n - 1 + frac) / total); say(`${label} · ${step} · ${Math.round(frac * 100)}%`); };
        try{
          show(0);
          const r = await JBItemOCR.readImage(f, (st) => { step = st.toLowerCase(); }, show);
          const fresh = [];
          r.items.forEach(x => {
            const k = keyOf(x.item);
            if(entries.some(e => keyOf(e.item) === k) || fresh.some(e => keyOf(e.item) === k)){ report.dupes++; return; }
            fresh.push({ id: 'inv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), item: x.item, notes: x.notes || [], doubt: (x.notes || []).length ? x.doubt : undefined, preview: x.preview || undefined, added: Date.now() + fresh.length });
          });
          r.skipped.forEach(s => report.skipped.push(s));
          if(fresh.length){ entries = entries.concat(fresh); report.added.push(...fresh); await persist(fresh); render(); }
        } catch(err){
          report.failed.push(err && err.message ? err.message : String(err));
        }
      }
      busy = false;
      say('');
      bar(null);
      showReport(report);
    }
    function showReport(r){
      const parts = [];
      parts.push(`<b>${r.added.length}</b> item${r.added.length === 1 ? '' : 's'} added`);
      if(r.dupes) parts.push(`${r.dupes} already in the Inventory`);
      if(r.skipped.length) parts.push(`${r.skipped.length} skipped`);
      const flagged = r.added.filter(e => (e.notes || []).length).length;
      let html = `<p>${parts.join(' · ')}${flagged ? ` · <span class="inv-warn">${flagged} to check (!)</span>` : ''}</p>`;
      if(r.skipped.length) html += `<ul>${r.skipped.map(s => `<li>${esc(s.name || 'A card')}: ${esc(s.why)}</li>`).join('')}</ul>`;
      if(r.failed.length) html += `<ul class="inv-fail">${r.failed.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
      reportEl.innerHTML = html;
      reportEl.hidden = false;
    }

    const fileEl = $('inv-file'), drop = $('inv-drop');
    // The whole box picks files on a click / tap (phones cannot drop).
    drop.addEventListener('click', () => fileEl.click());
    drop.addEventListener('keydown', (e) => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); fileEl.click(); } });
    fileEl.addEventListener('change', () => { addFiles(fileEl.files); fileEl.value = ''; });
    ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('drag'); }));
    drop.addEventListener('drop', (e) => addFiles(e.dataTransfer && e.dataTransfer.files));
    // Paste anywhere while the Inventory is open.
    document.addEventListener('paste', (e) => {
      if(panel.hidden || !panel.offsetParent) return;
      const items = Array.from((e.clipboardData && e.clipboardData.items) || []).filter(x => x.kind === 'file' && /^image\//.test(x.type));
      if(!items.length) return;
      e.preventDefault();
      addFiles(items.map(x => x.getAsFile()).filter(Boolean));
    });

    loadAll().then(list => { entries = list.sort((a, b) => b.added - a.added); render(); });
  })();
