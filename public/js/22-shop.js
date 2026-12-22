  // ---- SHOP MODAL (Praise) ----
  // Opened from "Open Shop" in the Profile modal (see
  // views/partials/modal-profile.html). Talks to server/routes/shop.js.
  // Buying a cosmetic reuses the exact same live-unlock functions
  // 01-ui-core.js already defines for redeeming a code
  // (unlockCosmeticCards / applyGrantToSession) - a Shop purchase is
  // just another way to grant 'cosmetic:<key>', so it should update
  // the Options -> Appearance cards the same way a code redeem does,
  // without needing a page reload.

  const SESSION_SHOP = window.__SESSION__ || { loggedIn: false };

  const shopOverlay = document.getElementById('shop-overlay');
  const shopPraiseValueEl = document.getElementById('shop-praise-value');
  const shopItemList = document.getElementById('shop-item-list');
  const shopCustomItemList = document.getElementById('shop-custom-item-list');
  const shopCustomItemsTitle = document.getElementById('shop-custom-items-title');
  const shopErrorEl = document.getElementById('shop-error');
  const shopSuccessEl = document.getElementById('shop-success');
  const shopSpinOfferEl = document.getElementById('shop-spin-offer');
  const shopSpinsTitle = document.getElementById('shop-spins-title');

  // Kept as a name so the call sites read the same; the work is done by
  // the shared escapeHtml in 01-ui-core.js, which also escapes quotes.
  function escapeHtmlShop(s){ return escapeHtml(s); }

  function clearShopMessages(){
    if(shopErrorEl) shopErrorEl.style.display = 'none';
    if(shopSuccessEl) shopSuccessEl.style.display = 'none';
  }

  function showShopError(message){
    if(!shopErrorEl) return;
    shopErrorEl.textContent = message;
    shopErrorEl.style.display = 'block';
  }

  function showShopSuccess(message){
    if(!shopSuccessEl) return;
    shopSuccessEl.textContent = message;
    shopSuccessEl.style.display = 'block';
  }

  // SPINS: a spin for Praise (price from Admin -> Site -> Spins, sent as
  // spinOffer by GET /api/shop; null = not for sale, row hidden).
  function renderSpinOffer(praise, offer){
    const show = !!(offer && Number.isInteger(offer.price) && offer.price > 0);
    if(shopSpinsTitle) shopSpinsTitle.style.display = show ? '' : 'none';
    if(!shopSpinOfferEl) return;
    if(!show){ shopSpinOfferEl.innerHTML = ''; return; }
    const canAfford = praise >= offer.price;
    shopSpinOfferEl.innerHTML = `<div class="shop-item-row">
      <div class="shop-item-info">
        <span class="shop-item-name">1 Spin</span>
        <span class="shop-item-price">${offer.price} Praise · you have ${Number(offer.owned) || 0}</span>
      </div>
      <button type="button" class="shop-item-buy-btn" data-buy-spins="1" ${canAfford ? '' : 'disabled'}>Buy</button>
    </div>`;
  }

  // One style row (a cosmetic pack).
  function cosmeticRowHtml(item, praise){
    const name = escapeHtmlShop(item.label);
    let right;
    if(item.owned){
      right = `<span class="shop-item-owned-tag">Owned</span>`;
    } else if(item.codeOnly){
      // Unique tier: only a code unlocks it, never Praise.
      right = `<span class="shop-item-code-only">Code only</span>`;
    } else if(item.price === null){
      right = `<button type="button" class="shop-item-buy-btn" disabled>Not for sale</button>`;
    } else {
      const canAfford = praise >= item.price;
      right = `<button type="button" class="shop-item-buy-btn shop-item-buy-themed" data-cosmetic="${escapeHtmlShop(item.key)}" data-buy-key="${escapeHtmlShop(item.key)}" ${canAfford ? '' : 'disabled'}>Buy</button>`;
    }
    const priceText = item.owned ? '' : (item.codeOnly ? 'Redeem a code to unlock' : (item.price === null ? 'Not for sale yet' : `${item.price} Praise`));
    // Cosmetic keys are also theme keys, so each row can preview the
    // pack it sells: the row carries the theme's palette and the
    // button shows its background art.
    const themeKey = escapeHtmlShop(item.key);
    return `<div class="shop-item-row shop-item-cosmetic" data-cosmetic="${themeKey}">
      <div class="shop-item-info">
        <span class="shop-item-swatch" data-cosmetic="${themeKey}" aria-hidden="true"></span>
        <span class="shop-item-name">${name}</span>
        <span class="shop-item-price">${priceText}</span>
      </div>
      ${right}
    </div>`;
  }

  function renderShopItems(praise, items, customItems, tiers){
    if(shopPraiseValueEl) shopPraiseValueEl.textContent = praise;
    // Keep the Profile modal's own balance display in sync too, in
    // case it's still showing from before this purchase.
    const profileBalanceEl = document.getElementById('praise-balance-value');
    if(profileBalanceEl) profileBalanceEl.textContent = praise;
    if(window.__SESSION__) window.__SESSION__.praise = praise;

    // Styles grouped by their spin tier, Common first (the order the
    // server sends). A pack without a known tier goes in a last group.
    if(shopItemList){
      const tierDefs = Array.isArray(tiers) ? tiers : [];
      const known = new Set(tierDefs.map(t => t.key));
      const groups = tierDefs.map(t => ({ tier: t, items: items.filter(i => i.tier === t.key) }));
      const other = items.filter(i => !known.has(i.tier));
      if(other.length) groups.push({ tier: { key: 'other', label: 'Other', color: '' }, items: other });
      shopItemList.innerHTML = groups.filter(g => g.items.length).map(g => `
        <div class="shop-tier-group" data-tier="${escapeHtmlShop(g.tier.key)}"${g.tier.color ? ` style="--tier-color:${escapeHtmlShop(g.tier.color)};"` : ''}>
          <h4 class="shop-tier-title">${escapeHtmlShop(g.tier.label)}<span class="shop-tier-count">${g.items.filter(i => i.owned).length}/${g.items.length}</span></h4>
          ${g.items.map(item => cosmeticRowHtml(item, praise)).join('')}
        </div>`).join('');
    }

    // CUSTOM ITEMS: admin-defined via the Admin Panel -> Site tab (see
    // server/routes/shop.js POST/PUT /items). Always for sale (no
    // "not for sale" state - an inactive one is simply never included
    // in GET /api/shop's customItems in the first place), so this
    // list is only ever Buy-or-Owned.
    const hasCustomItems = Array.isArray(customItems) && customItems.length > 0;
    if(shopCustomItemsTitle) shopCustomItemsTitle.style.display = hasCustomItems ? '' : 'none';
    if(shopCustomItemList){
      shopCustomItemList.innerHTML = !hasCustomItems ? '' : customItems.map(item => {
        const name = escapeHtmlShop(item.name);
        let right;
        if(item.owned){
          right = `<span class="shop-item-owned-tag">Owned</span>`;
        } else {
          const canAfford = praise >= item.price;
          right = `<button type="button" class="shop-item-buy-btn" data-buy-item-id="${item.id}" ${canAfford ? '' : 'disabled'}>Buy</button>`;
        }
        // Limit per player (null = none): "Limit 1", or "Owned 2/5"
        // once some are bought; unlimited items show a count only.
        const qty = Number(item.quantity) || 0;
        const limit = Number.isInteger(item.limit) ? item.limit : null;
        const limitText = limit !== null
          ? (qty > 0 && !item.owned ? ` · Owned ${qty}/${limit}` : (item.owned ? '' : ` · Limit ${limit}`))
          : (qty > 0 ? ` · Owned ${qty}` : '');
        const priceLine = (item.description
          ? `${escapeHtmlShop(item.description)} - ${item.price} Praise`
          : `${item.price} Praise`) + limitText;
        return `<div class="shop-item-row">
          <div class="shop-item-info">
            <span class="shop-item-name">${name}</span>
            <span class="shop-item-price">${priceLine}</span>
          </div>
          ${right}
        </div>`;
      }).join('');
    }
  }

  async function loadShop(){
    clearShopMessages();
    try{
      const res = await fetch('/api/shop');
      if(!res.ok) throw new Error('Could not load the shop.');
      const body = await res.json();
      renderShopItems(body.praise, body.items, body.customItems || [], body.tiers || []);
      renderSpinOffer(body.praise, body.spinOffer || null);
    } catch(e){
      showShopError(e.message || 'Could not reach the server.');
    }
  }

  function openShopModal(){
    // Same "only one modal visible at once" fix as the account row's
    // own-profile click in 13-best-builders.js - "Open Shop" lives
    // inside the Profile modal, so close that one first instead of
    // stacking Shop on top of it.
    const profileOverlayEl = document.getElementById('profile-overlay');
    if(profileOverlayEl) profileOverlayEl.classList.remove('open');
    if(shopOverlay) shopOverlay.classList.add('open');
    if(!SESSION_SHOP.loggedIn){
      showShopError('Log in with Discord to use the Shop.');
      return;
    }
    loadShop();
  }

  function closeShopModal(){
    if(shopOverlay) shopOverlay.classList.remove('open');
  }

  const openShopBtn = document.getElementById('open-shop-btn');
  const shopCloseBtn = document.getElementById('shop-close');
  if(openShopBtn) openShopBtn.addEventListener('click', openShopModal);
  if(shopCloseBtn) shopCloseBtn.addEventListener('click', closeShopModal);
  if(shopOverlay){
    shopOverlay.addEventListener('click', (e) => {
      if(e.target === shopOverlay) closeShopModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape' && shopOverlay && shopOverlay.classList.contains('open')) closeShopModal();
  });

  if(shopItemList){
    shopItemList.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-buy-key]');
      if(!btn) return;
      const key = btn.getAttribute('data-buy-key');
      clearShopMessages();
      btn.disabled = true;
      try{
        const res = await fetch('/api/shop/buy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key })
        });
        const body = await res.json();
        if(!res.ok) throw new Error(body.error || 'Purchase failed.');

        // Same live-unlock path a code redeem uses - see 01-ui-core.js.
        if(typeof unlockCosmeticCards === 'function') unlockCosmeticCards(key);
        if(typeof applyGrantToSession === 'function') applyGrantToSession(`cosmetic:${key}`);

        showShopSuccess('Purchased! Find it under Options -> Appearance.');
        loadShop();
      } catch(err){
        btn.disabled = false;
        showShopError(err.message);
      }
    });
  }

  if(shopSpinOfferEl){
    shopSpinOfferEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-buy-spins]');
      if(!btn) return;
      clearShopMessages();
      btn.disabled = true;
      try{
        const res = await fetch('/api/shop/buy-spins', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quantity: 1 })
        });
        const body = await res.json();
        if(!res.ok) throw new Error(body.error || 'Purchase failed.');
        if(typeof window.__setSpinsLeft === 'function') window.__setSpinsLeft(Number(body.spins));
        showShopSuccess('Bought 1 spin. Spin from the menu.');
        loadShop();
      } catch(err){
        btn.disabled = false;
        showShopError(err.message);
      }
    });
  }

  if(shopCustomItemList){
    shopCustomItemList.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-buy-item-id]');
      if(!btn) return;
      const itemId = Number(btn.getAttribute('data-buy-item-id'));
      clearShopMessages();
      btn.disabled = true;
      try{
        const res = await fetch('/api/shop/buy-item', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId })
        });
        const body = await res.json();
        if(!res.ok) throw new Error(body.error || 'Purchase failed.');
        showShopSuccess('Purchased!');
        loadShop();
      } catch(err){
        btn.disabled = false;
        showShopError(err.message);
      }
    });
  }
