// ---- OPTIONS MODAL: tabs, Packs, samples, "Your look" ----
//
// Layered on top of the Options cards in views/partials/modal-options.html
// and the pipeline in 01-ui-core.js, which still owns everything that
// matters: applySetting, saving, locking (locked cards are .hidden) and
// the live unlock after a code, a Shop purchase or a spin. This file
// only adds the view:
//
//   - tabs (only .opt-body scrolls; see the CSS note in style.css);
//   - a Packs tab: one tile per pack, drawn in the pack's own style.
//     Owned packs first; a click clicks the pack's five cards in turn,
//     so it goes through exactly the path a player's own clicks take.
//     Packs not owned yet are shown greyed with where they come from;
//   - a sample drawn on every card: a pack's card shows the whole pack
//     (artwork, theme colors, border, corners, font color, font), a
//     free option shows only itself on the current look. The samples
//     reuse the other-player rules (data-user-*, data-theme-sample);
//   - option counts on the tabs and a "Your look" row of the five
//     current picks, each a shortcut to its tab.
(function(){
  const overlay = document.getElementById('options-overlay');
  if(!overlay || !overlay.querySelector('.opt-modal')) return;
  const root = document.documentElement;
  const modal = overlay.querySelector('.opt-modal');
  const body = modal.querySelector('.opt-body');
  const grid = document.getElementById('pack-grid');
  const GROUPS = ['theme', 'border', 'corners', 'name', 'font'];
  const GROUP_TITLE = { theme: 'Theme', border: 'Border', corners: 'Corners', name: 'Font color', font: 'Font' };

  // Order and names of the packs; which cards make up each pack is
  // read from the markup (data-cosmetic, or Bloodweb's legacy classes).
  const PACKS = [
    ['bloodweb', 'Bloodweb'], ['matrixcore', 'Matrix Core'], ['neonsakura', 'Neon Sakura'],
    ['interstellar', 'Interstellar'], ['bloodknight', 'Blood Knight'], ['arcanecosmos', 'Arcane Cosmos'],
    ['ancientwilds', 'Ancient Wilds'], ['cyberglitch', 'Cyber Glitch'], ['blazingembers', 'Blazing Embers'],
    ['etchedrunes', 'Etched Runes'], ['stormcaller', 'Stormcaller'], ['midashoard', 'Midas Hoard'],
    ['holofoil', 'Holo Foil'], ['glacialshatter', 'Glacial Shatter'],
    ['abyssaltide', 'Abyssal Tide'],
    ['solareclipse', 'Solar Eclipse'],
    ['phantomveil', 'Phantom Veil'],
    ['clockwork', 'Clockwork'],
    ['toxichazard', 'Toxic Hazard'],
    ['sourcecode', 'Source Code'],
    ['inkbrush', 'Ink and Brush'],
    ['ironsentinel', 'Iron Sentinel'],
    ['borealis', 'Aurora Borealis'],
    ['lanternfest', 'Lantern Festival'],
    ['openingnight', 'Opening Night'],
    ['origami', 'Origami'],
    ['sugarrush', 'Sugar Rush'],
    ['vinyllounge', 'Vinyl Lounge'],
    ['chalkboard', 'Chalkboard'],
    ['blueprint', 'Blueprint'],
    ['dune', 'Dune'],
    ['seraphim', 'Seraphim'],
    ['zodiac', 'Zodiac'],
    ['eventhorizon', 'Event Horizon'],
    ['tsukuyomi', 'Tsukuyomi'],
    ['terrazzo', 'Terrazzo'],
    ['outrun', 'Outrun'],
    ['pharaoh', 'Pharaoh'],
    ['overseer', 'Overseer'],
    ['prismaticvoid', 'Prismatic Void'],
    ['koipond', 'Koi Pond'],
    ['fireflymeadow', 'Firefly Meadow'],
    ['butterflygarden', 'Butterfly Garden'],
    ['forestspirits', 'Forest Spirits'],
    ['cozycats', 'Cozy Cats'],
    ['winterbirds', 'Winter Birds'],
    ['murmuration', 'Starling Murmuration'],
    ['glowingtide', 'Glowing Tide']
  ];
  // Same as NAME_TEXT_CLASS in 28-spins.js: packs whose font color is
  // gradient text need the class on the text itself.
  const NAME_TEXT_CLASS = {
    blazingembers: 'be-ember-text', etchedrunes: 'er-rune-text',
    stormcaller: 'sc-storm-text', midashoard: 'mh-gold-text',
    holofoil: 'hf-prism-text', glacialshatter: 'gs-frost-text', abyssaltide: 'at-tide-text', solareclipse: 'se-corona-text', phantomveil: 'pv-ghost-text', clockwork: 'cw-brass-text', toxichazard: 'th-acid-text',
    sourcecode: 'sc-syntax-text', inkbrush: 'ib-ink-text', borealis: 'br-aurora-text', lanternfest: 'lf-glow-text', sugarrush: 'sr-gloss-text', dune: 'du-sunset-text',
    seraphim: 'sp-divine-text', zodiac: 'zd-star-text', eventhorizon: 'eh-shift-text', tsukuyomi: 'ty-moon-text',
      outrun: 'or-sunset-text', pharaoh: 'ph-gold-text', overseer: 'ov-root-text', prismaticvoid: 'prv-spectrum-text', koipond: 'kp-scale-text',
      fireflymeadow: 'ffm-name-text', butterflygarden: 'bgd-name-text', forestspirits: 'fsp-name-text', cozycats: 'ccat-name-text', winterbirds: 'wbd-name-text', murmuration: 'smu-name-text', glowingtide: 'gtd-name-text'
  };
  const artFor = theme => `/images/backgrounds/spin/${theme}.jpg`;

  function packKeyOf(card){
    if(card.dataset.cosmetic) return card.dataset.cosmetic;
    if(card.classList.contains('bloodweb-card') || card.classList.contains('blood-name')) return 'bloodweb';
    return null;
  }
  const cards = Array.from(modal.querySelectorAll('.opt-card[data-group]'));
  const packs = PACKS.map(([key, label]) => {
    const parts = {}, partCards = {};
    cards.forEach(card => {
      if(packKeyOf(card) === key){
        parts[card.dataset.group] = card.dataset.value;
        partCards[card.dataset.group] = card;
      }
    });
    return { key, label, parts, partCards };
  }).filter(p => GROUPS.every(g => p.parts[g]));
  // Basic sets: whole looks made of the free options, one per free
  // theme, so a player can go back to a plain matched look in one
  // click. Always owned; shown first on the Packs tab.
  const BASIC_SETS = [
    ['basic-classic', 'Classic', { theme: 'dark', border: 'none', corners: 'none', name: 'gold', font: 'kode' }],
    ['basic-dark', 'Dark', { theme: 'dark', border: 'gold', corners: 'none', name: 'gold', font: 'kode' }],
    ['basic-aurora', 'Aurora', { theme: 'aurora', border: 'teal', corners: 'none', name: 'aurora', font: 'kode' }],
    ['basic-light', 'Light', { theme: 'light', border: 'gold', corners: 'none', name: 'gold', font: 'kode' }]
  ];
  const basics = BASIC_SETS.map(([key, label, parts]) => {
    const partCards = {};
    GROUPS.forEach(g => {
      partCards[g] = cards.find(c => c.dataset.group === g && c.dataset.value === parts[g] && !packKeyOf(c));
    });
    return { key, label, parts, partCards, basic: true };
  }).filter(p => GROUPS.every(g => p.partCards[g]));
  const packByKey = {};
  packs.concat(basics).forEach(p => { packByKey[p.key] = p; });
  // The app sets hidden on every card of a pack the player does not own.
  const owns = p => !p.partCards.theme.hidden;

  function el(tag, cls, text){
    const e = document.createElement(tag);
    if(cls) e.className = cls;
    if(text != null) e.textContent = text;
    return e;
  }

  // ---- samples on the cards ----
  function packScene(p){
    const scene = el('div', 'opt-theme-sample opt-pack-sample');
    scene.setAttribute('data-theme-sample', p.parts.theme);
    scene.style.backgroundImage = `url('${artFor(p.parts.theme)}')`;
    const panel = el('div', 'opt-sample themed-panel');
    panel.setAttribute('data-user-border', p.parts.border);
    panel.setAttribute('data-user-corners', p.parts.corners);
    panel.setAttribute('data-user-name', p.parts.name);
    panel.setAttribute('data-user-font', p.parts.font);
    const cls = NAME_TEXT_CLASS[p.key] ? ' ' + NAME_TEXT_CLASS[p.key] : '';
    const label = el('span', 's-label', 'Health');
    const value = el('span', 's-value' + cls, '282,105');
    [label, value].forEach(x => {
      x.setAttribute('data-user-name', p.parts.name);
      x.setAttribute('data-user-font', p.parts.font);
    });
    panel.append(label, value);
    scene.appendChild(panel);
    return scene;
  }

  function freeSample(group, value){
    let s;
    if(group === 'theme'){
      s = el('div', 'opt-theme-sample');
      s.setAttribute('data-theme-sample', value);
      const mini = el('div', 'opt-theme-mini');
      mini.append(el('b', null, '282,105'), el('i'));
      s.appendChild(mini);
      return s;
    }
    s = el('div', 'opt-sample');
    if(group === 'border'){
      s.classList.add('themed-panel');
      s.setAttribute('data-user-border', value);
      s.append(el('span', 's-label', 'Health'), el('span', 's-value', '282,105'));
    } else if(group === 'corners'){
      s.classList.add('themed-panel');
      s.setAttribute('data-user-border', 'none');
      s.setAttribute('data-user-corners', value);
      s.append(el('span', 's-label', 'Defense'), el('span', 's-value', '57,147'));
    } else if(group === 'name'){
      s.setAttribute('data-user-name', value);
      s.append(el('span', 's-head', 'Dungeon Delver'), el('span', 's-value', '282,105'));
    } else if(group === 'font'){
      s.setAttribute('data-user-font', value);
      s.append(el('span', 's-head', 'Main stats'), el('span', 's-value', '282,105'));
    }
    return s;
  }

  cards.forEach(card => {
    const p = packByKey[packKeyOf(card)];
    const sample = p ? packScene(p) : freeSample(card.dataset.group, card.dataset.value);
    if(!sample) return;
    sample.setAttribute('aria-hidden', 'true');
    card.insertBefore(sample, card.firstChild);
    card.classList.add('has-sample');
    // A pack's card name is written in that pack's own font, whichever
    // part (theme, border, corners, color, font) the card is for.
    const label = p && card.querySelector('.opt-card-label');
    if(label && p.parts.font){
      label.setAttribute('data-user-font', p.parts.font);
      label.classList.add('is-pack-font');
    }
  });

  // ---- Packs tab ----
  function whereFrom(p){
    return p.key === 'bloodweb' ? 'Unlocked with a code' : 'Shop or Cosmetic Spins';
  }

  function tileFor(p, locked){
    const tile = el('button', 'pack-tile' + (locked ? ' locked' : ''));
    tile.type = 'button';
    tile.dataset.pack = p.key;
    const card = el('div', 'spin-card themed-panel');
    card.dataset.pack = p.key;
    card.setAttribute('data-theme-sample', p.parts.theme);
    card.setAttribute('data-user-border', p.parts.border);
    card.setAttribute('data-user-corners', p.parts.corners);
    card.setAttribute('data-user-name', p.parts.name);
    card.setAttribute('data-user-font', p.parts.font);
    const bg = el('div', 'spin-card-bg');
    if(p.basic) tile.classList.add('is-basic');
    else bg.style.backgroundImage = `url('${artFor(p.parts.theme)}')`;
    const name = el('div', 'spin-card-name' + (NAME_TEXT_CLASS[p.key] ? ' ' + NAME_TEXT_CLASS[p.key] : ''), p.label);
    name.setAttribute('data-user-name', p.parts.name);
    name.setAttribute('data-user-font', p.parts.font);
    card.append(bg, el('div', 'spin-card-shade'), name);
    const tier = p.basic ? null : tierOf(p.key);
    if(tier){
      const chip = el('span', 'spin-card-tier', tier.label);
      chip.style.setProperty('--tier-color', tier.color);
      card.appendChild(chip);
    }
    const meta = el('div', 'pack-meta');
    const state = el('span', 'pack-state');
    if(locked){
      const lock = el('span', 'pack-lock', '🔒');
      lock.setAttribute('aria-hidden', 'true');
      card.appendChild(lock);
      state.textContent = whereFrom(p);
      meta.appendChild(state);
      tile.setAttribute('aria-disabled', 'true');
      tile.setAttribute('aria-label', `${p.label}, locked. ${whereFrom(p)}`);
    } else {
      const pips = el('span', 'pack-pips');
      GROUPS.forEach(g => {
        const pip = el('span', 'pack-pip');
        pip.dataset.group = g;
        pip.title = GROUP_TITLE[g];
        pips.appendChild(pip);
      });
      meta.append(pips, state);
      tile.setAttribute('aria-label', `Put on ${p.label}`);
      // The theme card first: picking a pack's theme also switches
      // Background to Image (01-ui-core.js), as a player's click would.
      tile.addEventListener('click', () => {
        GROUPS.forEach(g => { if(!p.partCards[g].classList.contains('selected')) p.partCards[g].click(); });
        // A basic set has no artwork: back to a plain color background.
        if(p.basic){
          const colorMode = modal.querySelector('.bgmode-switch-label[data-group="bgmode"][data-value="color"]');
          if(colorMode && root.getAttribute('data-bgmode') === 'image') colorMode.click();
        }
        refresh();
      });
    }
    tile.append(card, meta);
    return tile;
  }

  // ---- tiers (GET /api/spins/tiers, public) ----
  // Which tier each pack is in is the admin's choice (Admin -> Site ->
  // Spins), so it comes from the server. Until it answers, or if it
  // can't, the tab shows the plain owned / not owned list.
  let tierData = null; // { tiers: [{ key, label, color }], packTiers: { key: tier } }
  function tierOf(key){
    if(!tierData) return null;
    const t = tierData.packTiers[key];
    return t ? tierData.tiers.find(x => x.key === t) || null : null;
  }
  fetch('/api/spins/tiers').then(r => r.ok ? r.json() : null).then(data => {
    if(!data || !Array.isArray(data.tiers) || !data.packTiers) return;
    tierData = data;
    renderPacks();
  }).catch(() => {});

  function tierHead(label, color, mine, total){
    const h = el('p', 'pack-subhead pack-tier-head');
    if(color) h.style.setProperty('--tier-color', color);
    h.append(el('span', 'pack-tier-name', label), el('span', 'pack-tier-count', `${mine}/${total}`));
    return h;
  }

  function renderPacks(){
    grid.textContent = '';
    if(basics.length){
      grid.appendChild(tierHead('Basic', '', basics.length, basics.length));
      basics.forEach(p => grid.appendChild(tileFor(p, false)));
    }
    const mine = packs.filter(owns);
    if(!mine.length){
      grid.appendChild(el('p', 'pack-empty',
        'You have no packs yet. Each one restyles the whole app at once: theme, border, corners, font color and font. Win them in Cosmetic Spins or buy them in the Shop.'));
    }
    if(tierData){
      // One section per tier, Common to Mythic; in each, owned packs
      // first. Packs outside the spin system (Bloodweb) go last.
      tierData.tiers.forEach(t => {
        const inTier = packs.filter(p => tierData.packTiers[p.key] === t.key);
        if(!inTier.length) return;
        const own = inTier.filter(owns);
        grid.appendChild(tierHead(t.label, t.color, own.length, inTier.length));
        own.forEach(p => grid.appendChild(tileFor(p, false)));
        inTier.filter(p => !owns(p)).forEach(p => grid.appendChild(tileFor(p, true)));
      });
      const other = packs.filter(p => !tierData.packTiers[p.key]);
      if(other.length){
        grid.appendChild(tierHead('Code only', '', other.filter(owns).length, other.length));
        other.forEach(p => grid.appendChild(tileFor(p, !owns(p))));
      }
      refresh();
      return;
    }
    const rest = packs.filter(p => !owns(p));
    if(mine.length && basics.length) grid.appendChild(el('p', 'pack-subhead', 'Your packs'));
    mine.forEach(p => grid.appendChild(tileFor(p, false)));
    if(rest.length){
      grid.appendChild(el('p', 'pack-subhead', mine.length ? 'Not yours yet' : 'All packs'));
      rest.forEach(p => grid.appendChild(tileFor(p, true)));
    }
    refresh();
  }

  // ---- tabs ----
  const tabs = Array.from(modal.querySelectorAll('.opt-tab'));
  function openTab(name){
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if(on) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    modal.querySelectorAll('.opt-pane').forEach(p => { p.hidden = p.dataset.pane !== name; });
    body.scrollTop = 0;
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => openTab(t.dataset.tab));
    t.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if(!d) return;
      e.preventDefault();
      const n = tabs[(i + d + tabs.length) % tabs.length];
      n.focus();
      openTab(n.dataset.tab);
    });
    if(t.dataset.tab !== 'sliders') t.appendChild(el('span', 'opt-tab-count'));
  });
  // Swipe hint for the tab row: an arrow on each side that still has
  // tabs out of view. Many players never try to swipe a row that looks
  // complete, so the cut-off tab alone was not enough of a hint.
  const tabRow = modal.querySelector('.opt-tabs');
  const tabWrap = modal.querySelector('.opt-tabs-wrap');
  function updateTabArrows(){
    if(!tabRow || !tabWrap) return;
    const max = tabRow.scrollWidth - tabRow.clientWidth;
    tabWrap.classList.toggle('can-left', max > 1 && tabRow.scrollLeft > 1);
    tabWrap.classList.toggle('can-right', max > 1 && tabRow.scrollLeft < max - 1);
  }
  if(tabRow && tabWrap){
    tabRow.addEventListener('scroll', updateTabArrows, { passive: true });
    window.addEventListener('resize', updateTabArrows);
    tabWrap.querySelectorAll('.opt-tabs-arrow').forEach(a => {
      a.addEventListener('click', () => {
        const dir = a.classList.contains('is-left') ? -1 : 1;
        tabRow.scrollBy({ left: dir * Math.max(80, tabRow.clientWidth * 0.6), behavior: 'smooth' });
      });
    });
    // The row has no size while the modal is closed; measure on open.
    if(window.ResizeObserver) new ResizeObserver(updateTabArrows).observe(tabRow);
  }

  modal.querySelectorAll('.look-chip').forEach(chip => {
    chip.addEventListener('click', () => openTab(chip.dataset.goto));
  });

  // ---- counts, "Your look", pack pips ----
  function labelOf(group){
    const value = root.getAttribute('data-' + group);
    const card = modal.querySelector(`.opt-card[data-group="${group}"][data-value="${value}"]`);
    const l = card && card.querySelector('.opt-card-label');
    const t = l ? l.textContent.trim() : (value || '');
    return t.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());
  }

  function refresh(){
    GROUPS.forEach(g => {
      const b = modal.querySelector(`[data-look="${g}"]`);
      if(b) b.textContent = labelOf(g);
    });
    grid.querySelectorAll('.pack-tile:not(.locked)').forEach(tile => {
      const p = packByKey[tile.dataset.pack];
      let on = 0;
      tile.querySelectorAll('.pack-pip').forEach(pip => {
        const hit = root.getAttribute('data-' + pip.dataset.group) === p.parts[pip.dataset.group];
        pip.classList.toggle('on', hit);
        if(hit) on++;
      });
      tile.classList.toggle('in-use', on === 5);
      tile.querySelector('.pack-state').textContent = on === 5 ? 'In use' : on ? `${on} of 5 in use` : 'Put on';
    });
    tabs.forEach(t => {
      const c = t.querySelector('.opt-tab-count');
      if(!c) return;
      if(t.dataset.tab === 'packs'){
        c.textContent = `${packs.filter(owns).length}/${packs.length}`;
      } else {
        const pane = modal.querySelector(`.opt-pane[data-pane="${t.dataset.tab}"]`);
        c.textContent = pane.querySelectorAll('.opt-card:not([hidden])').length;
      }
    });
  }

  // Any pick (from a card, a tile, a saved look or another tab) lands
  // on <html>; an unlock unhides a pack's cards.
  new MutationObserver(refresh).observe(root, {
    attributes: true, attributeFilter: GROUPS.map(g => 'data-' + g)
  });
  let rerender = 0;
  new MutationObserver(list => {
    if(!list.some(m => m.target.classList && m.target.classList.contains('opt-card'))) return;
    window.cancelAnimationFrame(rerender);
    rerender = window.requestAnimationFrame(renderPacks);
  }).observe(modal, { attributes: true, attributeFilter: ['hidden'], subtree: true });

  // Opens on Packs every time: it is the tab that answers "what can I
  // wear", and a player who wants one part is one click away.
  const openBtn = document.getElementById('open-options');
  if(openBtn) openBtn.addEventListener('click', () => openTab('packs'));

  renderPacks();
  openTab('packs');
})();
