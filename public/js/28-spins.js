  // ---- COSMETIC SPINS ----
  // Spins come with weekly Trophies (server/lib/leaderboard.js): 3 for
  // #1, 2 for #2, 1 for #3, plus any an admin grants. Each spin is
  // drawn on the server (server/routes/spins.js). This file builds a
  // case-opening strip that stops on the result the server sent, then
  // reflects that result into the menu, the Profile modal, the Praise
  // balance and Options -> Appearance.
  //
  // Two strips since 2026-09-23 (spin tiers): the first lands on a
  // tier card (Common / Rare / Epic / Legendary / Mythic / Celestial /
  // Jackpot), a Praise prize or No Luck; a tier then rolls a second, shorter strip of that
  // tier's packs only, which lands on the pack. Both results come from
  // the one server draw; the strips only show it.
  //
  // Pack cards are drawn in each pack's own style with the same
  // data-user-* attributes applyUserAppearance() uses for other
  // players (01-ui-core.js), so a pack's frame, corners, font and name
  // color here are exactly what the pack gives you.

  (function(){
    // Tuned in the spin preview.
    const STRIP = {
      packShare: 0.7,       // filler cards that are packs. Deliberately NOT the
                            // real odds: a strip of mostly "No Luck" looked dead.
      praiseShare: 0.12,    // filler cards that are Praise prizes (when any
                            // prize can come up)
      spinShare: 0.06,      // filler cards that are Spin prizes; the rest
                            // are "No Luck".
      durationMs: 6000,
      packDurationMs: 4200, // the second strip (packs of the won tier)
      tierPauseMs: 1100,    // on the tier card before the second strip
      cardsBeforePacks: 45, // second strip is shorter
      easePower: 4,         // position = 1 - (1 - t)^easePower
      cardsBefore: 90,      // filler cards before the result card
      cardsAfter: 8,
      idleOffset: 12        // cards shown left of centre before the first spin
    };
    const LOSE_TEXT = 'No Luck this time';
    // How often each tier shows up in the first strip's filler. Not the
    // real odds (those are not sent): enough commons to look honest,
    // enough rare colors that the strip is worth watching.
    const TIER_FILLER_WEIGHT = { common: 34, rare: 26, epic: 18, legendary: 13, mythic: 9, celestial: 5, jackpot: 2 };
    // Same labels/colors as server/lib/spin-settings.js, used until
    // GET /api/spins answers.
    const TIER_FALLBACK = {
      common: { label: 'Common', color: '#f2f2f2' }, rare: { label: 'Rare', color: '#6ea8ff' },
      epic: { label: 'Epic', color: '#c298ff' }, legendary: { label: 'Legendary', color: '#ff9a3c' },
      mythic: { label: 'Mythic', color: '#ff4d4d' }, celestial: { label: 'Celestial', color: '#7fe8ff' },
      jackpot: { label: 'Jackpot', color: '#cdb4ff' }
    };
    // Packs whose name is drawn as a gradient fill (style.css).
    const NAME_TEXT_CLASS = {
      blazingembers: 'be-ember-text', etchedrunes: 'er-rune-text',
      stormcaller: 'sc-storm-text', midashoard: 'mh-gold-text',
      holofoil: 'hf-prism-text', glacialshatter: 'gs-frost-text', abyssaltide: 'at-tide-text', solareclipse: 'se-corona-text', phantomveil: 'pv-ghost-text', clockwork: 'cw-brass-text', toxichazard: 'th-acid-text',
      sourcecode: 'sc-syntax-text', inkbrush: 'ib-ink-text', borealis: 'br-aurora-text', lanternfest: 'lf-glow-text', sugarrush: 'sr-gloss-text', dune: 'du-sunset-text',
      seraphim: 'sp-divine-text', zodiac: 'zd-star-text', eventhorizon: 'eh-shift-text', tsukuyomi: 'ty-moon-text',
      outrun: 'or-sunset-text', pharaoh: 'ph-gold-text', overseer: 'ov-root-text', prismaticvoid: 'prv-spectrum-text', koipond: 'kp-scale-text',
      fireflymeadow: 'ffm-name-text', butterflygarden: 'bgd-name-text', forestspirits: 'fsp-name-text', cozycats: 'ccat-name-text', winterbirds: 'wbd-name-text', murmuration: 'smu-name-text', glowingtide: 'gtd-name-text'
    };

    const SESSION_SPINS = window.__SESSION__ || { loggedIn: false };

    const spinOverlay = document.getElementById('spin-overlay');
    const spinCloseBtn = document.getElementById('spin-close');
    const spinBtn = document.getElementById('spin-btn');
    const stripEl = document.getElementById('spin-strip');
    const trackEl = document.getElementById('spin-track');
    const markerEl = document.getElementById('spin-marker');
    const spinResult = document.getElementById('spin-result');
    const spinLeftCount = document.getElementById('spin-left-count');
    const spinBalanceRow = document.getElementById('spin-balance-row');
    const spinBalanceValue = document.getElementById('spin-balance-value');
    const openSpinBtn = document.getElementById('open-spin-btn');
    const spinDrawerCount = document.getElementById('spin-drawer-count');

    if(!spinOverlay || !spinBtn || !stripEl || !trackEl) return;

    // Up to MAX_AT_ONCE spins at once (server/routes/spins.js), one reel
    // each: reel 0 is the one in the markup, the others are copies.
    const MAX_AT_ONCE = 3;
    const stripsWrap = document.getElementById('spin-strips');
    const strips = [{ stripEl, trackEl, markerEl }];
    const qtyMinus = document.getElementById('spin-qty-minus');
    const qtyPlus = document.getElementById('spin-qty-plus');
    const qtyValue = document.getElementById('spin-qty-value');
    const autoBtn = document.getElementById('spin-auto');
    const autoStopBox = document.getElementById('spin-auto-stop');
    let autoSpin = false, autoTimer = 0;
    let qty = 1;

    let spinsLeft = SESSION_SPINS.loggedIn ? (Number(SESSION_SPINS.spins) || 0) : 0;
    let packs = [];          // [{ key, label, tier, corners, font }]
    let tiers = [];          // tiers that can come up: [{ key, label, color }]
    let praisePrizes = [];   // amounts that can come up, e.g. [5, 20, 50, 100]
    let spinPrizes = [];     // Spin prizes that can come up, e.g. [1, 2, 3]
    const COIN = { praise: '/images/coins/praise-coin.webp', spins: '/images/coins/spin-coin.webp' };
    let spinning = false;
    let glitchTimer = null;
    let recentWins = [];     // last wins, newest first (GET /api/spins)
    const RECENT_WINS = 10;
    const spinLogList = document.getElementById('spin-log-list');
    const spinLogEmpty = document.getElementById('spin-log-empty');

    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // The menu item and the Profile row are there for every player who
    // can spin at all (logged in, with site access - what the spin API
    // requires), even at 0 spins: hiding them until the first Trophy
    // meant nobody could find the feature.
    const canSpin = !!(SESSION_SPINS.loggedIn && SESSION_SPINS.hasAccess);
    function renderSpinCounts(){
      if(spinLeftCount) spinLeftCount.textContent = spinsLeft;
      if(spinBalanceValue) spinBalanceValue.textContent = spinsLeft;
      if(spinDrawerCount) spinDrawerCount.textContent = spinsLeft;
      if(spinBalanceRow) spinBalanceRow.style.display = canSpin ? '' : 'none';
      if(openSpinBtn) openSpinBtn.style.display = canSpin ? '' : 'none';
      const maxQty = Math.max(1, Math.min(MAX_AT_ONCE, spinsLeft));
      // Only the number drops here: reels that just landed stay on
      // screen until the next spin or +/- click.
      if(!spinning && qty > maxQty) qty = maxQty;
      if(qtyValue) qtyValue.textContent = qty;
      if(qtyMinus) qtyMinus.disabled = spinning || qty <= 1;
      if(qtyPlus) qtyPlus.disabled = spinning || qty >= maxQty;
      spinBtn.textContent = qty > 1 ? `Spin ×${qty}` : 'Spin';
      spinBtn.disabled = spinning || autoSpin || spinsLeft < qty;
      if(autoBtn){
        autoBtn.disabled = !autoSpin && spinsLeft < 1;
        autoBtn.setAttribute('aria-pressed', autoSpin ? 'true' : 'false');
        autoBtn.textContent = autoSpin ? 'Stop' : 'Auto';
      }
      if(window.__SESSION__) window.__SESSION__.spins = spinsLeft;
    }

    // ---------- reels ----------
    // Shows the first n reels, making copies of reel 0 as needed. A
    // reel that just appeared gets an idle strip.
    function showStrips(n){
      while(strips.length < n){
        const s = stripEl.cloneNode(false);
        s.removeAttribute('id');
        s.classList.remove('landed');
        const t = document.createElement('div');
        t.className = 'spin-track';
        const m = document.createElement('div');
        m.className = 'spin-marker';
        s.append(t, m);
        (stripsWrap || stripEl.parentNode).appendChild(s);
        strips.push({ stripEl: s, trackEl: t, markerEl: m });
      }
      strips.forEach((s, i) => {
        const shown = i < n;
        const wasHidden = s.stripEl.hidden;
        s.stripEl.hidden = !shown;
        if(shown && wasHidden && spinOverlay.classList.contains('open')) idleStrip(s);
      });
      if(stripsWrap) stripsWrap.dataset.count = String(n);
    }
    // ---------- auto spin ----------
    // Spins again (same number of reels, fewer if the balance runs
    // low) a moment after each result, until it's switched off, the
    // spins run out, the modal closes, a spin fails or - with the box
    // ticked - a new style is won.
    const AUTO_PAUSE_MS = 1300;
    function setAuto(on){
      autoSpin = !!on;
      clearTimeout(autoTimer); autoTimer = 0;
      renderSpinCounts();
    }
    function autoNext(results){
      if(!autoSpin) return;
      if(autoStopBox && autoStopBox.checked && results.some(r => r.result === 'win')){ setAuto(false); return; }
      if(spinsLeft < 1){ setAuto(false); return; }
      autoTimer = setTimeout(() => {
        autoTimer = 0;
        if(!autoSpin || spinning || !spinOverlay.classList.contains('open')) return;
        if(spinsLeft < 1){ setAuto(false); return; }
        if(qty > spinsLeft) setQty(spinsLeft);
        doSpin();
      }, reducedMotion() ? 600 : AUTO_PAUSE_MS);
    }

    function setQty(n){
      qty = Math.max(1, Math.min(MAX_AT_ONCE, n));
      showStrips(qty);
    }
    function shownStrips(){ return strips.filter(s => !s.stripEl.hidden); }

    function setResult(text, kind){
      spinResult.textContent = text;
      spinResult.dataset.kind = kind || '';
    }

    // Corners and font of each pack come from its own option cards in
    // Options -> Appearance, so a pack changed there changes here too.
    function packStyle(key, group){
      const card = document.querySelector(`.opt-card[data-cosmetic="${key}"][data-group="${group}"]`);
      return card ? card.dataset.value : '';
    }
    function setPacks(pool){
      packs = (pool || []).map(p => ({
        key: p.key,
        label: p.label,
        tier: p.tier || null,
        corners: packStyle(p.key, 'corners'),
        font: packStyle(p.key, 'font')
      }));
    }

    // ---------- last wins log ----------
    function timeAgo(at){
      const t = new Date(at).getTime();
      if(!Number.isFinite(t)) return '';
      const s = Math.max(0, Math.round((Date.now() - t) / 1000));
      if(s < 60) return 'just now';
      const m = Math.round(s / 60);
      if(m < 60) return `${m} min ago`;
      const h = Math.round(m / 60);
      if(h < 24) return `${h} h ago`;
      const d = Math.round(h / 24);
      return d === 1 ? 'yesterday' : `${d} days ago`;
    }
    function coin(kind){
      const img = document.createElement('img');
      img.className = 'coin-icon';
      img.src = COIN[kind];
      img.alt = '';
      img.setAttribute('aria-hidden', 'true');
      return img;
    }
    function renderSpinLog(){
      if(!spinLogList) return;
      spinLogList.textContent = '';
      recentWins.slice(0, RECENT_WINS).forEach(w => {
        const li = document.createElement('li');
        li.className = 'spin-log-row';
        li.dataset.result = w.result;
        const what = document.createElement('span');
        what.className = 'spin-log-what';
        if(w.result === 'praise' || w.result === 'spins'){
          const n = w.result === 'praise' ? Number(w.praiseAdded) || 0 : Number(w.spinsAdded) || 0;
          what.appendChild(coin(w.result));
          what.appendChild(document.createTextNode(w.result === 'praise' ? `+${n} Praise` : `+${n} Spin${n === 1 ? '' : 's'}`));
        } else {
          const name = document.createElement('span');
          name.className = 'spin-log-name';
          name.textContent = w.label || w.key || 'Style';
          what.appendChild(name);
          const info = w.tier ? tierInfo(w.tier) : null;
          if(info){
            const tag = document.createElement('span');
            tag.className = 'spin-log-tier';
            tag.style.setProperty('--tier-color', info.color);
            tag.textContent = info.label;
            what.appendChild(tag);
          }
          if(w.result === 'duplicate'){
            const dup = document.createElement('span');
            dup.className = 'spin-log-dup';
            dup.textContent = 'duplicate';
            what.appendChild(dup);
          }
        }
        const when = document.createElement('span');
        when.className = 'spin-log-when';
        when.textContent = timeAgo(w.at);
        if(w.at) when.title = new Date(w.at).toLocaleString();
        li.append(what, when);
        spinLogList.appendChild(li);
      });
      if(spinLogEmpty) spinLogEmpty.style.display = recentWins.length ? 'none' : '';
    }

    function tierInfo(key){
      return tiers.find(t => t.key === key) || (TIER_FALLBACK[key] ? { key, ...TIER_FALLBACK[key] } : null);
    }

    // ---------- cards ----------
    // A tier: its name in its color, a colored frame, nothing else.
    function tierCard(key){
      const info = tierInfo(key) || { key, label: key, color: '#f2f2f2' };
      const card = document.createElement('div');
      card.className = 'spin-card themed-panel is-tier';
      card.dataset.tier = key;
      card.style.setProperty('--tier-color', info.color);
      const name = document.createElement('span');
      name.className = 'spin-card-name spin-card-tier-name';
      name.textContent = info.label;
      const bar = document.createElement('div');
      bar.className = 'spin-card-bar';
      card.append(name, bar);
      return card;
    }
    function packCard(p){
      const card = document.createElement('div');
      card.className = 'spin-card themed-panel';
      card.dataset.pack = p.key;
      card.setAttribute('data-user-border', p.key);
      if(p.corners) card.setAttribute('data-user-corners', p.corners);
      card.setAttribute('data-user-name', p.key);
      if(p.font) card.setAttribute('data-user-font', p.font);

      const bg = document.createElement('div');
      bg.className = 'spin-card-bg';
      bg.style.backgroundImage = `url("/images/backgrounds/spin/${p.key}.jpg")`;
      const shade = document.createElement('div');
      shade.className = 'spin-card-shade';
      const name = document.createElement('span');
      name.className = 'spin-card-name' + (NAME_TEXT_CLASS[p.key] ? ' ' + NAME_TEXT_CLASS[p.key] : '');
      name.setAttribute('data-user-name', p.key);
      if(p.font) name.setAttribute('data-user-font', p.font);
      name.textContent = p.label;
      const bar = document.createElement('div');
      bar.className = 'spin-card-bar';
      card.append(bg, shade, name, bar);
      const info = p.tier ? tierInfo(p.tier) : null;
      if(info){
        const chip = document.createElement('span');
        chip.className = 'spin-card-tier';
        chip.style.setProperty('--tier-color', info.color);
        chip.textContent = info.label;
        card.appendChild(chip);
      }
      return card;
    }
    function loseCard(){
      const card = document.createElement('div');
      card.className = 'spin-card themed-panel is-lose';
      const name = document.createElement('span');
      name.className = 'spin-card-name';
      name.textContent = LOSE_TEXT;
      const bar = document.createElement('div');
      bar.className = 'spin-card-bar';
      card.append(name, bar);
      return card;
    }
    // A prize card: the coin, then the amount in the accent color.
    function coinPrizeCard(kind, amount, word){
      const card = document.createElement('div');
      card.className = `spin-card themed-panel is-praise is-${kind}`;
      card.dataset[kind] = String(amount);
      const coin = document.createElement('img');
      coin.className = 'spin-card-coin';
      coin.src = COIN[kind];
      coin.alt = '';
      coin.decoding = 'async';
      const name = document.createElement('span');
      name.className = 'spin-card-name';
      const num = document.createElement('b');
      num.className = 'spin-card-praise-amount';
      num.textContent = '+' + amount;
      name.append(num, document.createTextNode(' ' + word));
      const bar = document.createElement('div');
      bar.className = 'spin-card-bar';
      card.append(coin, name, bar);
      return card;
    }
    function praiseCard(amount){ return coinPrizeCard('praise', amount, 'Praise'); }
    function spinsCard(amount){ return coinPrizeCard('spins', amount, amount === 1 ? 'Spin' : 'Spins'); }
    function weightedTier(){
      const total = tiers.reduce((t, x) => t + (TIER_FILLER_WEIGHT[x.key] || 1), 0);
      let r = Math.random() * total;
      for(const x of tiers){ r -= (TIER_FILLER_WEIGHT[x.key] || 1); if(r < 0) return x.key; }
      return tiers[tiers.length - 1].key;
    }
    // First strip: tiers, Praise, No Luck. Before tiers existed on the
    // server (no tier list) it falls back to pack cards.
    function fillerCard(){
      const r = Math.random();
      if(r < STRIP.packShare){
        if(tiers.length) return tierCard(weightedTier());
        if(packs.length) return packCard(pick(packs));
      }
      if(praisePrizes.length && r < STRIP.packShare + STRIP.praiseShare) return praiseCard(pick(praisePrizes));
      if(spinPrizes.length && r < STRIP.packShare + STRIP.praiseShare + STRIP.spinShare) return spinsCard(pick(spinPrizes));
      return loseCard();
    }
    // Second strip: only the packs of the won tier.
    function tierPackFiller(tier, fallback){
      const inTier = packs.filter(p => p.tier === tier);
      const list = inTier.length ? inTier : [fallback];
      return () => packCard(pick(list));
    }

    // The result card sits at index STRIP.cardsBefore; every other card
    // is random filler. Nothing is placed next to the result on purpose.
    function buildStrip(s, resultCard, filler, before){
      filler = filler || fillerCard;
      before = before || STRIP.cardsBefore;
      s.trackEl.innerHTML = '';
      const frag = document.createDocumentFragment();
      for(let i = 0; i < before; i++) frag.appendChild(filler());
      frag.appendChild(resultCard);
      for(let i = 0; i < STRIP.cardsAfter; i++) frag.appendChild(filler());
      s.trackEl.appendChild(frag);
      s.stripEl.classList.remove('landed');
      return before;
    }

    function geometry(s){
      const cs = getComputedStyle(s.stripEl);
      const cardW = parseFloat(cs.getPropertyValue('--card-w')) || 220;
      const gap = parseFloat(cs.getPropertyValue('--gap')) || 8;
      return { cardW, pitch: cardW + gap, viewW: s.stripEl.clientWidth };
    }

    // Position that puts card `idx` under the marker, `offset` px off
    // its centre.
    function xFor(s, idx, offset){
      const g = geometry(s);
      return -(idx * g.pitch + g.cardW / 2 + offset - g.viewW / 2);
    }

    function idleStrip(s){
      const idx = buildStrip(s, fillerCard());
      s.trackEl.style.transform = `translateX(${xFor(s, idx - STRIP.idleOffset, 0)}px)`;
    }
    function idleAll(){ shownStrips().forEach(idleStrip); }

    // ---------- tick ----------
    let audio = null;
    // Every reel flashes its marker; only reel 0 clicks, so three reels
    // don't sound like three.
    function tick(s, sound){
      if(s.markerEl){
        s.markerEl.classList.add('tick');
        setTimeout(() => s.markerEl.classList.remove('tick'), 60);
      }
      if(!sound) return;
      try{
        audio = audio || new (window.AudioContext || window.webkitAudioContext)();
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = 'square';
        o.frequency.value = 1800;
        g.gain.setValueAtTime(0.04, audio.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.03);
        o.connect(g).connect(audio.destination);
        o.start();
        o.stop(audio.currentTime + 0.035);
      } catch(e){ /* no audio: the marker flash is enough */ }
    }

    // ---------- the roll ----------
    function roll(s, targetIdx, durationMs, sound){
      durationMs = durationMs || STRIP.durationMs;
      const g = geometry(s);
      // Stops somewhere inside the card rather than dead centre.
      const offset = (Math.random() * 2 - 1) * (g.cardW / 2 - 10);
      const end = xFor(s, targetIdx, offset);
      if(reducedMotion()){
        s.trackEl.style.transform = `translateX(${end}px)`;
        return Promise.resolve();
      }
      const start = 0;
      s.trackEl.style.transform = `translateX(${start}px)`;
      const t0 = performance.now();
      let lastCard = null;
      return new Promise(resolve => {
        const frame = now => {
          const t = Math.min(1, (now - t0) / durationMs);
          const x = start + (end - start) * (1 - Math.pow(1 - t, STRIP.easePower));
          s.trackEl.style.transform = `translateX(${x}px)`;
          const under = Math.floor((g.viewW / 2 - x) / g.pitch);
          if(under !== lastCard){
            if(lastCard !== null) tick(s, sound);
            lastCard = under;
          }
          if(t < 1) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      });
    }

    // ---------- Cyber Glitch cards ----------
    // The app's own scheduler only glitches the viewer's theme, so the
    // modal runs its own while open, reusing fireCyberGlitchBurst().
    function startGlitch(){
      stopGlitch();
      const loop = () => {
        if(!reducedMotion() && typeof fireCyberGlitchBurst === 'function'){
          const cards = spinOverlay.querySelectorAll('.spin-track [data-user-border="cyberglitch"]');
          if(cards.length) fireCyberGlitchBurst(cards[Math.floor(Math.random() * cards.length)]);
        }
        glitchTimer = setTimeout(loop, 1500 + Math.random() * 2000);
      };
      glitchTimer = setTimeout(loop, 1500);
    }
    function stopGlitch(){
      if(glitchTimer) clearTimeout(glitchTimer);
      glitchTimer = null;
    }

    // ---------- open / close ----------
    async function openSpinModal(){
      spinOverlay.classList.add('open');
      if(!spinning) setResult('', '');
      renderSpinCounts();
      try{
        const res = await fetch('/api/spins');
        const body = await res.json();
        if(!res.ok) throw new Error(body.error || 'Could not load your spins.');
        if(!spinning) spinsLeft = Number(body.spins) || 0;
        tiers = Array.isArray(body.tiers) ? body.tiers.filter(t => t && t.key) : [];
        setPacks(body.pool);
        praisePrizes = Array.isArray(body.praisePrizes) ? body.praisePrizes.filter(n => Number.isInteger(n) && n > 0) : [];
        spinPrizes = Array.isArray(body.spinPrizes) ? body.spinPrizes.filter(n => Number.isInteger(n) && n > 0) : [];
        // A spin still rolling adds its own row when it lands.
        if(!spinning && Array.isArray(body.recentWins)) recentWins = body.recentWins;
        renderSpinLog();
        renderSpinCounts();
        if(!spinning && spinsLeft < 1){
          setResult('No spins yet. Buy them in the Shop, or make the weekly top 3 on the Leaderboard.', 'empty');
        }
      } catch(err){
        setResult(err.message, 'error');
      }
      // Laid out only now: the strip has no width while the modal is hidden.
      if(!spinning){ showStrips(qty); idleAll(); }
      startGlitch();
    }

    function closeSpinModal(){
      spinOverlay.classList.remove('open');
      setAuto(false);
      stopGlitch();
    }

    function applyPraise(praise){
      if(!Number.isFinite(praise)) return;
      if(window.__SESSION__) window.__SESSION__.praise = praise;
      ['praise-balance-value', 'shop-praise-value'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.textContent = praise;
      });
    }

    // One reel: the first strip, then for a pack its tier's strip.
    // `single` says the tier out loud between the two, as before
    // several reels existed.
    async function animateReel(s, r, sound, single){
      const pack = r.key ? (packs.find(p => p.key === r.key) || { key: r.key, label: r.label, tier: r.tier || null }) : null;
      const twoStage = !!(pack && r.tier);
      const firstCard = r.result === 'lose' ? loseCard()
        : r.result === 'praise' ? praiseCard(Number(r.praiseAdded) || 0)
        : r.result === 'spins' ? spinsCard(Number(r.spinsAdded) || 0)
        : twoStage ? tierCard(r.tier)
        : packCard(pack);
      await roll(s, buildStrip(s, firstCard), STRIP.durationMs, sound);
      firstCard.classList.add('spin-hit');
      s.stripEl.classList.add('landed');

      if(twoStage){
        // The tier is known: hold on it, then roll its packs.
        const info = tierInfo(r.tier);
        if(single){
          setResult(`${info ? info.label : r.tier}!`, 'tier');
          spinResult.style.setProperty('--tier-color', info ? info.color : '');
        }
        await new Promise(res => setTimeout(res, reducedMotion() ? 400 : STRIP.tierPauseMs));
        const packResult = packCard(pack);
        await roll(s, buildStrip(s, packResult, tierPackFiller(r.tier, pack), STRIP.cardsBeforePacks), STRIP.packDurationMs, sound);
        packResult.classList.add('spin-hit');
        s.stripEl.classList.add('landed');
        if(single) spinResult.style.removeProperty('--tier-color');
      }
    }

    // One spin's result as a message (the single-spin wording).
    function singleResultText(r){
      if(r.result === 'win'){
        // Styles go to the Inventory (37-inventory-market.js) and are
        // applied from there with Use.
        const won = r.tier ? tierInfo(r.tier) : null;
        return [`You won ${r.label}${won ? ` (${won.label})` : ''}! It's in your Inventory - open it and press Use.`, 'win'];
      }
      if(r.result === 'praise') return [`You won ${r.praiseAdded} Praise!` + (spinsLeft >= 1 ? ' Spin again?' : ''), 'praise'];
      if(r.result === 'spins'){
        const n = Number(r.spinsAdded) || 0;
        return [`You won ${n} more Spin${n === 1 ? '' : 's'}! Spin again?`, 'praise'];
      }
      if(r.result === 'duplicate'){
        return [`${r.label} - you already have it, so it went to your Inventory: trade it on the Marketplace or salvage it for ${Number(r.salvagePraise) || 0} Praise.`, 'duplicate'];
      }
      return [spinsLeft >= 1 ? 'No Luck this time. Spin again!' : 'No Luck this time. No spins left.', 'lose'];
    }
    // Short form for several spins at once.
    function shortResultText(r){
      if(r.result === 'win'){
        const won = r.tier ? tierInfo(r.tier) : null;
        return `${r.label}${won ? ` (${won.label})` : ''}`;
      }
      if(r.result === 'duplicate') return `${r.label} (duplicate)`;
      if(r.result === 'praise') return `+${r.praiseAdded} Praise`;
      if(r.result === 'spins'){
        const n = Number(r.spinsAdded) || 0;
        return `+${n} Spin${n === 1 ? '' : 's'}`;
      }
      return 'No Luck';
    }

    async function doSpin(){
      const count = qty;
      if(spinning || spinsLeft < count) return;
      spinning = true;
      renderSpinCounts();
      setResult('', '');

      let body;
      try{
        const res = await fetch('/api/spins/spin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ count })
        });
        body = await res.json();
        if(!res.ok) throw new Error(body.error || 'Spin failed.');
      } catch(err){
        spinning = false;
        setAuto(false);
        setResult(err.message, 'error');
        return;
      }

      // The server has already applied the result; the counter drops
      // now so it can't be clicked past zero while the strips run.
      spinsLeft = Number(body.spins) || 0;
      renderSpinCounts();

      const results = Array.isArray(body.results) && body.results.length ? body.results : [body];
      showStrips(results.length);
      const reels = shownStrips();
      const single = results.length === 1;
      // On a short screen (phone in landscape) the reels can sit above
      // the scrolled-down Spin button: bring them back into view.
      const reelsTop = (stripsWrap || stripEl).getBoundingClientRect().top;
      if(reelsTop < 0 || reelsTop > window.innerHeight / 2){
        (stripsWrap || stripEl).scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
      }
      await Promise.all(results.map((r, i) => animateReel(reels[i], r, i === 0, single)));

      if(results.some(r => r.result === 'praise')) applyPraise(Number(body.praise));
      // The Jackpot tier (0.01%): MEGA GIGA FRITTO JACKPOT WIN over
      // fireworks (42-jackpot-win.js), a duplicate included.
      const jackpot = results.find(r => r.tier === 'jackpot' && r.key);
      if(jackpot && window.JBJackpotWin){
        window.JBJackpotWin.play(jackpot.result === 'duplicate' ? `${jackpot.label} \u00b7 duplicate` : `${jackpot.label} unlocked`);
      }
      if(results.some(r => r.key) && typeof window.__refreshInventoryCount === 'function') window.__refreshInventoryCount();
      if(single){
        const [text, kind] = singleResultText(results[0]);
        setResult(text, kind);
      } else {
        const won = results.filter(r => r.result !== 'lose');
        const styles = results.some(r => r.key);
        const text = !won.length
          ? `No Luck on all ${results.length}. ` + (spinsLeft >= 1 ? 'Spin again!' : 'No spins left.')
          : results.map(shortResultText).join(' · ') + (styles ? ' - styles are in your Inventory.' : '');
        setResult(text, results.some(r => r.result === 'win') ? 'win' : won.length ? 'praise' : 'lose');
      }

      const now = new Date().toISOString();
      results.forEach(r => {
        if(r.result === 'lose') return;
        recentWins.unshift({
          at: now, result: r.result, key: r.key, label: r.label, tier: r.tier,
          praiseAdded: r.praiseAdded, spinsAdded: r.spinsAdded
        });
      });
      recentWins = recentWins.slice(0, RECENT_WINS);
      renderSpinLog();

      spinning = false;
      renderSpinCounts();
      autoNext(results);
    }

    // The Shop sells spins (22-shop.js): it hands the new balance here
    // so the menu, the Profile row and this modal all show it at once.
    window.__setSpinsLeft = function(n){
      if(!Number.isFinite(n) || spinning) return;
      spinsLeft = n;
      renderSpinCounts();
    };

    spinBtn.addEventListener('click', doSpin);
    if(autoBtn) autoBtn.addEventListener('click', () => {
      if(autoSpin){ setAuto(false); return; }
      if(spinsLeft < 1) return;
      setAuto(true);
      if(qty > spinsLeft) setQty(spinsLeft);
      if(!spinning) doSpin();
    });
    if(qtyMinus) qtyMinus.addEventListener('click', () => { if(!spinning){ setQty(qty - 1); renderSpinCounts(); } });
    if(qtyPlus) qtyPlus.addEventListener('click', () => { if(!spinning){ setQty(qty + 1); renderSpinCounts(); } });
    if(openSpinBtn) openSpinBtn.addEventListener('click', openSpinModal);
    if(spinCloseBtn) spinCloseBtn.addEventListener('click', closeSpinModal);
    spinOverlay.addEventListener('click', (e) => {
      if(e.target === spinOverlay) closeSpinModal();
    });
    document.addEventListener('keydown', (e) => {
      if(e.key === 'Escape' && spinOverlay.classList.contains('open')) closeSpinModal();
    });
    window.addEventListener('resize', () => {
      if(spinOverlay.classList.contains('open') && !spinning && !stripEl.classList.contains('landed')) idleAll();
    });

    renderSpinCounts();
  })();
