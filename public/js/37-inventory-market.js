// =========================================================
// INVENTORY + MARKETPLACE (modals, opened from the side menu)
// =========================================================
// Inventory (server/routes/inventory.js): styles won on spins (new and
// duplicate) and styles from codes wait here. Use -> applied to the
// account; Salvage -> the tier's duplicate Praise; Sell -> opens the
// Marketplace's New listing with that style picked.
//
// Marketplace (server/routes/market.js): "I give X for Y", where both
// sides are styles, Praise and Spins. The server checks and moves
// everything; this file only shows it and sends the choice.
(function(){
  const SESSION = window.__SESSION__ || { loggedIn: false };
  const canUse = !!(SESSION.loggedIn && (SESSION.hasAccess || SESSION.isAdmin));
  const $ = (id) => document.getElementById(id);
  const esc = (v) => (typeof escapeHtml === 'function' ? escapeHtml(v) : String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  const openInvBtn = $('open-inventory-btn');
  const openMarketBtn = $('open-market-btn');
  const invOverlay = $('inventory-overlay');
  const marketOverlay = $('market-overlay');
  if(!invOverlay || !marketOverlay) return;
  if(openInvBtn) openInvBtn.hidden = !canUse;
  if(openMarketBtn) openMarketBtn.hidden = !canUse;

  let inventory = { items: [], praise: 0, spins: 0, tiers: [] };
  let market = null;

  async function api(method, path, body){
    const res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  function note(prefix, kind, text){
    const err = $(prefix + '-error');
    const ok = $(prefix + '-success');
    if(err){ err.hidden = kind !== 'error'; if(kind === 'error') err.textContent = text; }
    if(ok){ ok.hidden = kind !== 'ok'; if(kind === 'ok') ok.textContent = text; }
  }

  // Praise / Spins changed: every place that shows them follows.
  function setBalances(praise, spins){
    if(Number.isFinite(praise)){
      inventory.praise = praise;
      if(market) market.me.praise = praise;
      if(window.__SESSION__) window.__SESSION__.praise = praise;
      ['inventory-praise', 'market-praise', 'praise-balance-value', 'shop-praise-value'].forEach(id => { const el = $(id); if(el) el.textContent = praise; });
    }
    if(Number.isFinite(spins)){
      inventory.spins = spins;
      if(market) market.me.spins = spins;
      ['inventory-spins', 'market-spins'].forEach(id => { const el = $(id); if(el) el.textContent = spins; });
      if(typeof window.__setSpinsLeft === 'function') window.__setSpinsLeft(spins);
    }
  }

  function tierInfo(key, tiers){
    return (tiers || []).find(t => t.key === key) || null;
  }

  function styleChip(style, tiers, extra){
    const t = tierInfo(style.tier, tiers);
    return `<span class="market-style-chip" data-cosmetic="${esc(style.key)}"${t && t.color ? ` style="--tier-color:${esc(t.color)};"` : ''}${extra || ''}>
      <span class="shop-item-swatch" data-cosmetic="${esc(style.key)}" aria-hidden="true"></span>${esc(style.label)}</span>`;
  }

  // Free = not listed on the Marketplace and not in a pending gift.
  const isFree = (i) => !i.listingId && !i.giftId;

  function updateDrawerCount(){
    const el = $('inventory-drawer-count');
    if(el){
      const n = inventory.items.filter(isFree).length;
      el.textContent = n;
      el.hidden = !n;
    }
    setGiftDot(((inventory.gifts || {}).incoming || []).length);
  }

  // Red dot while a gift waits to be accepted: next to Inventory in the
  // side menu and on the menu button itself.
  function setGiftDot(n){
    ['inventory-gift-dot', 'side-drawer-gift-dot'].forEach(id => {
      const el = $(id);
      if(!el) return;
      el.hidden = !n;
      el.title = n ? `${n} gift${n === 1 ? '' : 's'} waiting in your Inventory` : '';
    });
  }

  // ---------------- INVENTORY ----------------
  // One row per style: how many free copies, plus how many are listed
  // or in a pending gift. Actions take the oldest free copy.
  function groupedStyles(){
    const byKey = new Map();
    inventory.items.forEach(it => {
      let g = byKey.get(it.key);
      if(!g){ g = { key: it.key, label: it.label, tier: it.tier, owned: it.owned, salvagePraise: it.salvagePraise, free: [], listed: [], gifting: [] }; byKey.set(it.key, g); }
      (it.listingId ? g.listed : it.giftId ? g.gifting : g.free).push(it);
    });
    byKey.forEach(g => g.free.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || Number(a.id) - Number(b.id)));
    return [...byKey.values()];
  }

  function renderInventory(){
    setBalances(inventory.praise, inventory.spins);
    updateDrawerCount();
    renderGifts();
    const list = $('inventory-list');
    if(!inventory.items.length){
      list.innerHTML = '<p class="db-hint inv-empty">Nothing here yet - styles from spins, codes, gifts and Marketplace trades show up here.</p>';
      return;
    }
    const tiers = inventory.tiers || [];
    const order = tiers.map(t => t.key);
    const groups = new Map();
    groupedStyles().forEach(g => {
      const k = order.includes(g.tier) ? g.tier : 'other';
      if(!groups.has(k)) groups.set(k, []);
      groups.get(k).push(g);
    });
    const keys = order.filter(k => groups.has(k)).concat(groups.has('other') ? ['other'] : []);
    list.innerHTML = keys.map(k => {
      const t = tierInfo(k, tiers) || { key: 'other', label: 'Other', color: '' };
      const styles = groups.get(k).sort((a, b) => a.label.localeCompare(b.label));
      const total = styles.reduce((n, g) => n + g.free.length + g.listed.length + g.gifting.length, 0);
      return `<div class="shop-tier-group" data-tier="${esc(t.key)}"${t.color ? ` style="--tier-color:${esc(t.color)};"` : ''}>
        <h4 class="shop-tier-title">${esc(t.label)}<span class="shop-tier-count">${total}</span></h4>
        ${styles.map(invRow).join('')}
      </div>`;
    }).join('');
  }

  function invRow(g){
    const qty = g.free.length;
    const tags = [];
    if(qty) tags.push(g.owned ? '<span class="inv-tag inv-tag-dup">Already yours</span>' : '<span class="inv-tag inv-tag-new">New</span>');
    if(g.listed.length) tags.push(`<span class="inv-tag inv-tag-listed">${g.listed.length} listed</span>`);
    if(g.gifting.length) tags.push(`<span class="inv-tag inv-tag-gift">${g.gifting.length} in a gift</span>`);
    const first = g.free[0];
    return `<div class="shop-item-row shop-item-cosmetic inv-row" data-cosmetic="${esc(g.key)}">
      <div class="shop-item-info">
        <span class="shop-item-swatch" data-cosmetic="${esc(g.key)}" aria-hidden="true"></span>
        <span class="shop-item-name">${esc(g.label)}</span>
        <span class="inv-qty" title="Free copies (not listed, not in a gift)">Qty: ${qty}</span>
        <span class="shop-item-price">${tags.join(' ')}</span>
      </div>
      <div class="inv-actions">
        ${first ? `<button type="button" class="inv-btn inv-btn-primary" data-inv-use="${esc(first.id)}" ${g.owned ? 'disabled title="You already have this style"' : ''}>Use</button>
             <button type="button" class="inv-btn" data-inv-gift="${esc(g.key)}">Gift</button>
             <button type="button" class="inv-btn" data-inv-sell="${esc(first.id)}">Sell</button>
             <button type="button" class="inv-btn inv-btn-ghost" data-inv-salvage="${esc(first.id)}" title="Remove one for ${esc(g.salvagePraise)} Praise">Salvage +${esc(g.salvagePraise)}</button>` : ''}
        ${g.listed.length ? '<button type="button" class="inv-btn" data-inv-open-listing="1">View listing</button>' : ''}
      </div>
    </div>`;
  }

  // ---- gifts waiting (to me / from me) ----
  function giftStyles(styles){
    const counts = new Map();
    styles.forEach(s => { const c = counts.get(s.key); if(c) c.n++; else counts.set(s.key, { s, n: 1 }); });
    return [...counts.values()].map(({ s, n }) => styleChip({ ...s, label: n > 1 ? `${s.label} ×${n}` : s.label }, inventory.tiers)).join('');
  }
  function renderGifts(){
    const box = $('inventory-gifts');
    if(!box) return;
    const gifts = inventory.gifts || { incoming: [], outgoing: [] };
    const date = (d) => d ? new Date(d).toLocaleDateString() : '';
    const card = (g, incoming) => `<div class="inv-gift" data-gift="${esc(g.id)}">
        <div class="inv-gift-head">${incoming ? `<b>${esc(g.from.name)}</b> sent you a gift` : `To <b>${esc(g.to.name)}</b> · waiting`}<span class="inv-gift-date">${esc(date(g.createdAt))}</span></div>
        <div class="inv-gift-styles">${giftStyles(g.styles)}</div>
        ${g.note ? `<p class="inv-gift-note">“${esc(g.note)}”</p>` : ''}
        <div class="inv-actions">${incoming
          ? `<button type="button" class="inv-btn inv-btn-primary" data-gift-accept="${esc(g.id)}">Accept</button><button type="button" class="inv-btn inv-btn-ghost" data-gift-decline="${esc(g.id)}">Decline</button>`
          : `<button type="button" class="inv-btn inv-btn-ghost" data-gift-cancel="${esc(g.id)}">Cancel gift</button>`}</div>
      </div>`;
    const parts = [];
    if(gifts.incoming.length) parts.push(`<h4 class="shop-tier-title inv-gifts-title">Gifts for you<span class="inv-gift-dot" aria-hidden="true"></span><span class="shop-tier-count">${gifts.incoming.length}</span></h4>` + gifts.incoming.map(g => card(g, true)).join(''));
    if(gifts.outgoing.length) parts.push(`<h4 class="shop-tier-title inv-gifts-title">Gifts you sent<span class="shop-tier-count">${gifts.outgoing.length}</span></h4>` + gifts.outgoing.map(g => card(g, false)).join(''));
    box.innerHTML = parts.join('');
    box.hidden = !parts.length;
  }

  // ---- send a gift ----
  const giftForm = { key: null, to: null };
  let giftSearchTimer = 0, giftSearchAbort = null;
  function openGiftForm(key){
    const g = groupedStyles().find(x => x.key === key);
    if(!g || !g.free.length) return;
    giftForm.key = key;
    giftForm.to = null;
    const panel = $('inventory-gift-form');
    $('gift-style-name').innerHTML = styleChip(g, inventory.tiers);
    const qty = $('gift-qty');
    qty.max = String(Math.min(g.free.length, (inventory.giftLimits || {}).itemsPerGift || 20));
    qty.value = '1';
    $('gift-qty-max').textContent = qty.max;
    $('gift-to-search').value = '';
    $('gift-to-results').innerHTML = '';
    $('gift-to-picked').hidden = true;
    $('gift-to-search').hidden = false;
    $('gift-note').value = '';
    $('gift-send').disabled = true;
    panel.hidden = false;
    panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    $('gift-to-search').focus();
  }
  function closeGiftForm(){ $('inventory-gift-form').hidden = true; giftForm.key = null; giftForm.to = null; }
  function pickRecipient(user){
    giftForm.to = user;
    $('gift-to-picked-name').textContent = user.displayName || user.username;
    $('gift-to-picked-name').title = user.displayName || user.username;
    $('gift-to-picked').hidden = false;
    $('gift-to-search').hidden = true;
    $('gift-to-results').innerHTML = '';
    $('gift-send').disabled = false;
  }
  async function searchRecipients(q){
    if(giftSearchAbort) giftSearchAbort.abort();
    if(!q){ $('gift-to-results').innerHTML = ''; return; }
    giftSearchAbort = new AbortController();
    try{
      const res = await fetch(`/api/chat/dm/users/search?q=${encodeURIComponent(q)}`, { signal: giftSearchAbort.signal });
      const data = await res.json();
      const users = (data.users || []).slice(0, 8);
      $('gift-to-results').innerHTML = users.length
        ? users.map(u => `<button type="button" class="gift-user" data-gift-user="${esc(u.discordId)}">${esc(u.displayName || u.username)}${u.username && u.displayName && u.displayName !== u.username ? ` <span class="gift-user-handle">@${esc(u.username)}</span>` : ''}</button>`).join('')
        : '<span class="db-hint">No players found.</span>';
      $('gift-to-results')._users = users;
    } catch(e){ if(e.name !== 'AbortError') $('gift-to-results').innerHTML = ''; }
  }
  $('gift-to-search').addEventListener('input', (e) => {
    clearTimeout(giftSearchTimer);
    const q = e.target.value.trim();
    giftSearchTimer = setTimeout(() => searchRecipients(q), 220);
  });
  $('gift-to-results').addEventListener('click', (e) => {
    const b = e.target.closest('[data-gift-user]');
    if(!b) return;
    const u = ($('gift-to-results')._users || []).find(x => x.discordId === b.getAttribute('data-gift-user'));
    if(u) pickRecipient(u);
  });
  $('gift-to-change').addEventListener('click', () => {
    giftForm.to = null;
    $('gift-to-picked').hidden = true;
    $('gift-to-search').hidden = false;
    $('gift-send').disabled = true;
    $('gift-to-search').focus();
  });
  $('gift-cancel').addEventListener('click', closeGiftForm);
  $('gift-send').addEventListener('click', async () => {
    const g = groupedStyles().find(x => x.key === giftForm.key);
    if(!g || !giftForm.to) return;
    const n = Math.max(1, Math.min(g.free.length, parseInt($('gift-qty').value, 10) || 1));
    const btn = $('gift-send');
    btn.disabled = true;
    try{
      await api('POST', '/api/inventory/gifts', { to: giftForm.to.discordId, itemIds: g.free.slice(0, n).map(i => i.id), note: $('gift-note').value.trim() });
      note('inventory', 'ok', `Gift sent to ${giftForm.to.displayName || giftForm.to.username}: ${g.label}${n > 1 ? ' ×' + n : ''}. It waits for them to accept; you can cancel it until then.`);
      closeGiftForm();
      await loadInventory();
    } catch(err){
      btn.disabled = false;
      note('inventory', 'error', err.message);
    }
  });

  $('inventory-gifts').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-gift-accept], [data-gift-decline], [data-gift-cancel]');
    if(!b || b.disabled) return;
    const action = b.hasAttribute('data-gift-accept') ? 'accept' : b.hasAttribute('data-gift-decline') ? 'decline' : 'cancel';
    const id = b.getAttribute('data-gift-' + action);
    if(action === 'decline' && !confirm('Decline this gift? The styles go back to the sender.')) return;
    b.disabled = true;
    try{
      const r = await api('POST', `/api/inventory/gifts/${encodeURIComponent(id)}/${action}`);
      note('inventory', 'ok', action === 'accept' ? `Gift accepted: ${r.count} style${r.count === 1 ? '' : 's'} added to your Inventory.` : action === 'decline' ? 'Gift declined.' : 'Gift cancelled - the styles are back.');
      await loadInventory();
    } catch(err){
      b.disabled = false;
      note('inventory', 'error', err.message);
      loadInventory();
    }
  });

  async function loadInventory(){
    try{
      inventory = await api('GET', '/api/inventory');
      renderInventory();
    } catch(e){
      $('inventory-list').innerHTML = '';
      note('inventory', 'error', e.message || 'Could not load your inventory.');
    }
  }

  function openInventory(){
    closeOthers();
    note('inventory', null);
    closeGiftForm();
    invOverlay.classList.add('open');
    loadInventory();
  }
  function closeInventory(){ invOverlay.classList.remove('open'); }

  $('inventory-list').addEventListener('click', async (e) => {
    const useBtn = e.target.closest('[data-inv-use]');
    const salvageBtn = e.target.closest('[data-inv-salvage]');
    const sellBtn = e.target.closest('[data-inv-sell]');
    const giftBtn = e.target.closest('[data-inv-gift]');
    const listingBtn = e.target.closest('[data-inv-open-listing]');
    if(listingBtn){ openMarket('mine'); return; }
    if(giftBtn){ note('inventory', null); openGiftForm(giftBtn.getAttribute('data-inv-gift')); return; }
    if(sellBtn){ openMarket('new', { preselect: sellBtn.getAttribute('data-inv-sell') }); return; }
    const btn = useBtn || salvageBtn;
    if(!btn || btn.disabled) return;
    const id = btn.getAttribute(useBtn ? 'data-inv-use' : 'data-inv-salvage');
    const item = inventory.items.find(i => i.id === id);
    if(salvageBtn && !confirm(`Salvage one ${item ? item.label : 'style'} for ${item ? item.salvagePraise : 0} Praise? It leaves your inventory.`)) return;
    btn.disabled = true;
    try{
      if(useBtn){
        const r = await api('POST', `/api/inventory/${encodeURIComponent(id)}/use`);
        if(typeof unlockCosmeticCards === 'function') unlockCosmeticCards(r.key);
        if(typeof applyGrantToSession === 'function') applyGrantToSession(r.grants);
        note('inventory', 'ok', `${r.label} is now yours - find it under Options → Appearance.`);
      } else {
        const r = await api('POST', `/api/inventory/${encodeURIComponent(id)}/salvage`);
        note('inventory', 'ok', `+${r.praiseAdded} Praise.`);
        setBalances(r.praise);
      }
      await loadInventory();
    } catch(err){
      btn.disabled = false;
      note('inventory', 'error', err.message);
    }
  });

  // ---------------- MARKETPLACE ----------------
  let marketTab = 'browse';
  const offerPicked = new Set();
  const wantStyles = [];

  function heldCounts(){
    const counts = {};
    inventory.items.filter(isFree).forEach(i => { counts[i.key] = (counts[i.key] || 0) + 1; });
    return counts;
  }

  // What the current player lacks to take a listing ('' = nothing).
  function missingFor(l){
    const miss = [];
    if(l.want.praise > market.me.praise) miss.push(`${l.want.praise - market.me.praise} Praise`);
    if(l.want.spins > market.me.spins) miss.push(`${l.want.spins - market.me.spins} Spins`);
    const counts = heldCounts();
    l.want.styles.forEach(s => {
      if((counts[s.key] || 0) > 0) counts[s.key]--;
      else miss.push(s.label);
    });
    return miss.join(', ');
  }

  function sideHtml(side, tiers){
    const parts = [];
    if(side.praise) parts.push(`<span class="market-coin"><img class="coin-icon" src="/images/coins/praise-coin.webp" alt="">${esc(side.praise)} Praise</span>`);
    if(side.spins) parts.push(`<span class="market-coin"><img class="coin-icon" src="/images/coins/spin-coin.webp" alt="">${esc(side.spins)} Spin${side.spins === 1 ? '' : 's'}</span>`);
    side.styles.forEach(s => parts.push(styleChip(s, tiers)));
    return parts.join('') || '<span class="db-hint">nothing</span>';
  }

  function listingCard(l, opts){
    const tiers = market.tiers;
    const when = new Date(l.closedAt || l.createdAt).toLocaleString();
    let action = '';
    if(l.status === 'open'){
      if(l.mine) action = `<button type="button" class="inv-btn" data-market-cancel="${esc(l.id)}">Cancel</button>`;
      else {
        const miss = missingFor(l);
        action = `<button type="button" class="inv-btn inv-btn-primary" data-market-accept="${esc(l.id)}" ${miss ? `disabled title="${esc('You need: ' + miss)}"` : ''}>Take offer</button>`
          + (miss ? `<span class="market-missing">You need: ${esc(miss)}</span>` : '');
      }
    } else {
      const status = l.status === 'filled'
        ? (l.mine ? `Sold to ${esc(l.buyer ? l.buyer.name : '?')}` : `Bought from ${esc(l.seller.name)}`)
        : 'Cancelled';
      action = `<span class="inv-tag ${l.status === 'filled' ? 'inv-tag-new' : 'inv-tag-listed'}">${status}</span>`;
    }
    return `<article class="market-card${l.status !== 'open' ? ' is-closed' : ''}">
      <header class="market-card-head">
        <span class="market-seller">${opts && opts.mine ? (l.mine ? 'Your listing' : 'Your purchase') : esc(l.seller.name)}</span>
        <span class="market-when">${esc(when)}</span>
      </header>
      <div class="market-sides">
        <div class="market-give"><span class="market-side-label">${l.mine ? 'You give' : 'They give'}</span>${sideHtml(l.offer, tiers)}</div>
        <div class="market-for" aria-hidden="true">for</div>
        <div class="market-want"><span class="market-side-label">${l.mine ? 'You want' : 'They want'}</span>${sideHtml(l.want, tiers)}</div>
      </div>
      ${l.note ? `<p class="market-note-text">“${esc(l.note)}”</p>` : ''}
      <footer class="market-card-foot">${action}</footer>
    </article>`;
  }

  function renderBrowse(){
    const q = ($('market-search').value || '').trim().toLowerCase();
    const only = $('market-only-affordable').checked;
    const rows = market.listings.filter(l => {
      if(only && (l.mine || missingFor(l))) return false;
      if(!q) return true;
      const hay = [l.seller.name, l.note].concat(l.offer.styles.map(s => s.label), l.want.styles.map(s => s.label)).join(' ').toLowerCase();
      return q.split(/\s+/).every(t => hay.includes(t));
    });
    $('market-list').innerHTML = rows.length ? rows.map(l => listingCard(l)).join('')
      : `<p class="db-hint inv-empty">${market.listings.length ? 'No offers match.' : 'No open offers yet - post the first one under New listing.'}</p>`;
  }

  function renderMine(){
    $('market-mine').innerHTML = market.mine.length ? market.mine.map(l => listingCard(l, { mine: true })).join('')
      : '<p class="db-hint inv-empty">You have no listings or trades yet.</p>';
  }

  function renderForm(){
    const limit = market.limits.stylesPerSide;
    document.querySelectorAll('#market-form [data-limit="styles"]').forEach(el => { el.textContent = limit; });
    const free = inventory.items.filter(isFree);
    [...offerPicked].forEach(id => { if(!free.some(i => i.id === id)) offerPicked.delete(id); });
    $('market-offer-items').innerHTML = free.length
      ? free.map(i => styleChip(i, market.tiers, ` data-offer-item="${esc(i.id)}" role="button" tabindex="0" aria-pressed="${offerPicked.has(i.id)}"${offerPicked.has(i.id) ? ' data-picked="1"' : ''}`)).join('')
      : '<span class="db-hint">No free styles in your inventory.</span>';
    $('market-want-styles').innerHTML = wantStyles.length
      ? wantStyles.map((k, i) => { const s = market.styles.find(x => x.key === k) || { key: k, label: k }; return styleChip(s, market.tiers, ` data-want-remove="${i}" role="button" tabindex="0" title="Remove"`); }).join('')
      : '<span class="db-hint">No styles - add one above, or ask only for Praise / Spins.</span>';
  }

  function renderMarket(){
    setBalances(market.me.praise, market.me.spins);
    document.querySelectorAll('.market-tab').forEach(b => b.classList.toggle('active', b.getAttribute('data-market-tab') === marketTab));
    document.querySelectorAll('.market-pane').forEach(p => { p.hidden = p.getAttribute('data-market-pane') !== marketTab; });
    renderBrowse();
    renderMine();
    renderForm();
  }

  async function loadMarket(){
    try{
      const [m, inv] = await Promise.all([api('GET', '/api/market'), api('GET', '/api/inventory')]);
      market = m;
      inventory = inv;
      updateDrawerCount();
      renderMarket();
    } catch(e){
      note('market', 'error', e.message || 'Could not load the Marketplace.');
    }
  }

  function openMarket(tab, opts){
    closeOthers();
    note('market', null);
    if(tab) marketTab = tab;
    if(opts && opts.preselect){ offerPicked.clear(); offerPicked.add(String(opts.preselect)); }
    marketOverlay.classList.add('open');
    loadMarket();
  }
  function closeMarket(){ marketOverlay.classList.remove('open'); }

  function closeOthers(){
    ['profile-overlay', 'shop-overlay', 'spin-overlay'].forEach(id => { const el = $(id); if(el) el.classList.remove('open'); });
    invOverlay.classList.remove('open');
    marketOverlay.classList.remove('open');
  }

  document.querySelectorAll('.market-tab').forEach(b => b.addEventListener('click', () => {
    marketTab = b.getAttribute('data-market-tab');
    note('market', null);
    if(market) renderMarket();
  }));
  $('market-search').addEventListener('input', () => market && renderBrowse());
  $('market-only-affordable').addEventListener('change', () => market && renderBrowse());

  function toggleOffer(el){
    const id = el.getAttribute('data-offer-item');
    if(offerPicked.has(id)) offerPicked.delete(id);
    else if(offerPicked.size < market.limits.stylesPerSide) offerPicked.add(id);
    renderForm();
  }
  $('market-offer-items').addEventListener('click', (e) => { const el = e.target.closest('[data-offer-item]'); if(el) toggleOffer(el); });
  $('market-offer-items').addEventListener('keydown', (e) => { const el = e.target.closest('[data-offer-item]'); if(el && (e.key === 'Enter' || e.key === ' ')){ e.preventDefault(); toggleOffer(el); } });
  // "You want" style picker: a searchable dropdown in the site's own
  // style (.craft-combo), grouped by tier, one click adds the style.
  const wantCombo = $('market-want-combo');
  const wantInput = $('market-want-input');
  const wantDropdown = $('market-want-dropdown');
  let wantActive = -1;

  function wantOptions(){
    const q = (wantInput.value || '').trim().toLowerCase();
    return market.styles.filter(s => !q || s.label.toLowerCase().includes(q));
  }
  function renderWantDropdown(){
    if(!market) return;
    const opts = wantOptions();
    const full = wantStyles.length >= market.limits.stylesPerSide;
    if(!opts.length){ wantDropdown.innerHTML = '<div class="combo-empty">No matches</div>'; return; }
    const tiers = market.tiers.concat([{ key: null, label: 'Other', color: '' }]);
    let idx = 0;
    wantDropdown.innerHTML = (full ? `<div class="combo-empty">You can ask for at most ${market.limits.stylesPerSide} styles.</div>` : '') + tiers.map(t => {
      const inTier = opts.filter(s => t.key === null ? !market.tiers.some(x => x.key === s.tier) : s.tier === t.key);
      if(!inTier.length) return '';
      return `<div class="combo-group-label"${t.color ? ` style="--tier-color:${esc(t.color)};"` : ''}>${esc(t.label)}</div>` + inTier.map(s => {
        const i = idx++;
        const count = wantStyles.filter(k => k === s.key).length;
        return `<div class="combo-option market-style-option${i === wantActive ? ' active' : ''}${full ? ' disabled' : ''}" role="option" data-want-key="${esc(s.key)}" data-idx="${i}">
          <span class="shop-item-swatch" data-cosmetic="${esc(s.key)}" aria-hidden="true"></span><span>${esc(s.label)}</span>${count ? `<span class="combo-option-tag">×${count} added</span>` : ''}</div>`;
      }).join('');
    }).join('');
  }
  function openWant(){ wantCombo.classList.add('open'); wantInput.setAttribute('aria-expanded', 'true'); wantActive = -1; renderWantDropdown(); }
  function closeWant(){ wantCombo.classList.remove('open'); wantInput.setAttribute('aria-expanded', 'false'); }
  // One pick closes the list (on a phone an open list covers the form
  // below it, Post listing included); tap the field again for another.
  function addWant(key){
    if(!key || wantStyles.length >= market.limits.stylesPerSide) return;
    wantStyles.push(key);
    wantInput.value = '';
    renderForm();
    closeWant();
    wantInput.blur();
  }
  wantInput.addEventListener('focus', openWant);
  wantInput.addEventListener('click', openWant);
  wantInput.addEventListener('input', () => { wantActive = -1; openWant(); });
  wantInput.addEventListener('keydown', (e) => {
    const n = wantDropdown.querySelectorAll('[data-want-key]').length;
    if(e.key === 'ArrowDown'){ e.preventDefault(); if(!wantCombo.classList.contains('open')) openWant(); wantActive = Math.min(n - 1, wantActive + 1); renderWantDropdown(); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); wantActive = Math.max(0, wantActive - 1); renderWantDropdown(); }
    else if(e.key === 'Enter'){
      e.preventDefault();
      const el = wantDropdown.querySelector(`[data-idx="${wantActive < 0 ? 0 : wantActive}"]`);
      if(el) addWant(el.getAttribute('data-want-key'));
    } else if(e.key === 'Escape'){ e.stopPropagation(); closeWant(); }
  });
  // mousedown, not click: fires before the input's blur closes the list.
  wantDropdown.addEventListener('mousedown', (e) => {
    const el = e.target.closest('[data-want-key]');
    e.preventDefault();
    if(el && !el.classList.contains('disabled')) addWant(el.getAttribute('data-want-key'));
  });
  wantInput.addEventListener('blur', () => setTimeout(closeWant, 120));
  document.addEventListener('pointerdown', (e) => { if(!wantCombo.contains(e.target)) closeWant(); });
  $('market-want-styles').addEventListener('click', (e) => {
    const el = e.target.closest('[data-want-remove]');
    if(el){ wantStyles.splice(Number(el.getAttribute('data-want-remove')), 1); renderForm(); }
  });

  $('market-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const num = (id) => Math.max(0, Math.floor(Number($(id).value) || 0));
    const body = {
      offer: { itemIds: [...offerPicked], praise: num('market-offer-praise'), spins: num('market-offer-spins') },
      want: { styles: wantStyles.slice(), praise: num('market-want-praise'), spins: num('market-want-spins') },
      note: $('market-note').value
    };
    const btn = $('market-submit');
    btn.disabled = true;
    try{
      const r = await api('POST', '/api/market', body);
      setBalances(r.praise, r.spins);
      offerPicked.clear();
      wantStyles.length = 0;
      ['market-offer-praise', 'market-offer-spins', 'market-want-praise', 'market-want-spins'].forEach(id => { $(id).value = 0; });
      $('market-note').value = '';
      marketTab = 'mine';
      await loadMarket();
      note('market', 'ok', 'Listing posted.');
    } catch(err){
      note('market', 'error', err.message);
    } finally {
      btn.disabled = false;
    }
  });

  marketOverlay.addEventListener('click', async (e) => {
    const acc = e.target.closest('[data-market-accept]');
    const cancel = e.target.closest('[data-market-cancel]');
    const btn = acc || cancel;
    if(!btn || btn.disabled) return;
    const id = btn.getAttribute(acc ? 'data-market-accept' : 'data-market-cancel');
    if(acc && !confirm('Take this offer? The trade happens at once.')) return;
    btn.disabled = true;
    try{
      const r = await api('POST', `/api/market/${encodeURIComponent(id)}/${acc ? 'accept' : 'cancel'}`);
      setBalances(r.praise, r.spins);
      await loadMarket();
      note('market', 'ok', acc ? 'Trade done - the styles are in your Inventory.' : 'Listing cancelled - everything is back.');
    } catch(err){
      btn.disabled = false;
      note('market', 'error', err.message);
      loadMarket();
    }
  });

  // ---------------- open / close ----------------
  if(openInvBtn) openInvBtn.addEventListener('click', openInventory);
  if(openMarketBtn) openMarketBtn.addEventListener('click', () => openMarket());
  $('inventory-close').addEventListener('click', closeInventory);
  $('market-close').addEventListener('click', closeMarket);
  $('inventory-open-market').addEventListener('click', () => openMarket());
  $('market-open-inventory').addEventListener('click', openInventory);
  [invOverlay, marketOverlay].forEach(o => o.addEventListener('click', (e) => { if(e.target === o) o.classList.remove('open'); }));
  document.addEventListener('keydown', (e) => {
    if(e.key !== 'Escape') return;
    closeInventory();
    closeMarket();
  });

  // Other modals (spin result, redeem) point here.
  window.__openInventory = openInventory;
  window.__refreshInventoryCount = () => { if(canUse) api('GET', '/api/inventory').then(inv => { inventory = inv; updateDrawerCount(); }).catch(() => {}); };
  if(canUse) window.__refreshInventoryCount();
  // New gifts: a light check every minute (and when the tab comes back)
  // keeps the red dot current without reloading the whole Inventory.
  function pollGifts(){
    if(!canUse || document.hidden) return;
    api('GET', '/api/inventory/gifts/pending').then(r => {
      const known = ((inventory.gifts || {}).incoming || []).length;
      setGiftDot(r.count);
      if(r.count !== known){
        if(invOverlay.classList.contains('open')) loadInventory();
        else window.__refreshInventoryCount();
      }
    }).catch(() => {});
  }
  if(canUse){
    setInterval(pollGifts, 60000);
    document.addEventListener('visibilitychange', () => { if(!document.hidden) pollGifts(); });
  }
})();
