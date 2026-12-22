  // =========================================================
  // REDESIGN - layout behaviour for the refreshed look
  // (public/css/redesign.css). Nothing here changes data or game logic.
  //
  //  - moves the existing tab bar into the compact header
  //  - header "Save" button + current build name
  //  - Equipment stats: MAX badges on capped stats (OVCP when a
  //    Legendary / Mythic effect lifts one past its cap), mastery bars
  //  - phones: collapsible sections (Items tab columns, Pet, Battle Sims
  //    panels) with a one-line summary while collapsed
  // =========================================================
  (function(){
    // ---- header: tabs + actions ----
    const headerTabs = document.getElementById('app-header-tabs');
    const tabBar = document.querySelector('nav.tab-bar');
    if(headerTabs && tabBar) headerTabs.appendChild(tabBar);

    // ---- phones: the tab row becomes a side menu ----
    // Seven tabs never fit across a phone, and a horizontal scroller
    // hides most of them behind an edge with no affordance saying so.
    // Here a burger button opens the same <nav> as a panel down the
    // left edge, where every tab is a full-width row. The panel is the
    // existing #app-header-tabs element - nothing is re-created, so the
    // tab handlers, the Build menu and the Battle Simulations submenu
    // all keep working untouched. Desktop never sees any of it (the
    // button and the panel styling live in a phone media query).
    if(headerTabs && tabBar){
      const tabsToggle = document.createElement('button');
      tabsToggle.type = 'button';
      tabsToggle.className = 'app-tabs-toggle';
      tabsToggle.setAttribute('aria-label', 'Tabs');
      tabsToggle.setAttribute('aria-expanded', 'false');
      tabsToggle.innerHTML = '<span></span><span></span><span></span>';
      headerTabs.parentNode.insertBefore(tabsToggle, headerTabs);

      const scrim = document.createElement('div');
      scrim.className = 'app-tabs-scrim';
      document.body.appendChild(scrim);

      // The header is position: relative with z-index: 60, which makes
      // it a stacking context: a panel inside it can never rise above
      // the dimming scrim on <body>, however large its own z-index -
      // 60 is the ceiling, so the menu came up dimmed along with the
      // page behind it. On phones the panel therefore moves out to
      // <body>; the comment marks where it goes back on desktop, since
      // it has to sit between the brand and the header actions.
      const tabsHome = document.createComment('app-header-tabs');
      headerTabs.parentNode.insertBefore(tabsHome, headerTabs);
      const phoneMQ = window.matchMedia(window.PHONE_LAYOUT_MQ || '(max-width: 820px)');

      const setTabsMenuOpen = (open) => {
        document.body.classList.toggle('tabs-menu-open', open);
        tabsToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      };
      function syncTabsPanelHome(){
        if(phoneMQ.matches){
          if(headerTabs.parentElement !== document.body) document.body.appendChild(headerTabs);
        } else {
          setTabsMenuOpen(false);
          if(headerTabs.nextSibling !== tabsHome && headerTabs.parentElement !== tabsHome.parentElement){
            tabsHome.parentNode.insertBefore(headerTabs, tabsHome);
          }
        }
      }
      syncTabsPanelHome();
      if(phoneMQ.addEventListener) phoneMQ.addEventListener('change', syncTabsPanelHome);
      else if(phoneMQ.addListener) phoneMQ.addListener(syncTabsPanelHome);

      tabsToggle.addEventListener('click', () => {
        setTabsMenuOpen(!document.body.classList.contains('tabs-menu-open'));
      });
      scrim.addEventListener('click', () => setTabsMenuOpen(false));
      document.addEventListener('keydown', (e) => {
        if(e.key === 'Escape') setTabsMenuOpen(false);
      });
      // Picking a tab closes the panel. A trigger that only opens a
      // submenu (Build, Battle Simulations) does not - its dropdown is
      // positioned against that trigger, so the panel has to stay put
      // until an actual item is chosen.
      tabBar.addEventListener('click', (e) => {
        if(e.target.closest('.build-menu-item, .build-group-btn')) return setTabsMenuOpen(false);
        const tab = e.target.closest('.tab-btn[data-tab]');
        if(tab && !tab.closest('.build-menu')) setTabsMenuOpen(false);
      });
    }

    // Profile / Raid / Options / Changelog / Glossary / Best Builders:
    // the old right-edge drawer becomes a dropdown behind a "Menu"
    // button in the header (same element, same ids, same handlers).
    const drawer = document.getElementById('side-drawer');
    const headerActions = document.querySelector('.app-header-actions');
    if(drawer && headerActions){
      headerActions.appendChild(drawer);
      drawer.classList.add('in-header');
      const label = drawer.querySelector('.side-drawer-toggle-label');
      const sess = window.__SESSION__ || {};
      const who = (sess.displayName || sess.username || '').trim();
      if(label && sess.loggedIn && who) label.textContent = who;
    }

    // Battle Simulations: a plain tab now - Simulator / Calculations stay
    // in the view as its own switch (.battle-sims-subtabs), where they
    // are always visible.

    // A fixed dropdown is not clipped by the tab scroller, but it also
    // does not follow its button, so its position is set when it opens.
    const PHONE_MENU = window.matchMedia(window.PHONE_LAYOUT_MQ || '(max-width: 820px)');
    // The tab bar has a backdrop-filter, which makes position:fixed inside
    // it resolve against the bar instead of the viewport (and the bar is
    // only one row tall). So on phones the open dropdown is moved to
    // <body> and put back when it closes. Moving the node keeps its
    // listeners, so the menu items still work.
    function phoneMenuParts(menu){
      return { dropdown: menu.querySelector('.build-menu-dropdown') || menu.__dropdown,
               trigger: menu.querySelector('.tab-btn, .build-menu-btn, button') };
    }
    function positionPhoneMenu(menu){
      const { dropdown, trigger } = phoneMenuParts(menu);
      if(!dropdown || !trigger) return;
      if(!PHONE_MENU.matches){
        dropdown.style.top = '';
        return;
      }
      // Sideways the screen is only ~390px tall and the trigger can sit
      // near the bottom of the tab rail, so the menu is clamped into the
      // viewport instead of hanging off the end of it.
      const top = trigger.getBoundingClientRect().bottom + 6;
      dropdown.style.top = `${Math.round(top)}px`;
      const h = dropdown.getBoundingClientRect().height;
      if(h && top + h > window.innerHeight - 8){
        dropdown.style.top = `${Math.round(Math.max(8, window.innerHeight - 8 - h))}px`;
      }
    }
    function detachPhoneMenu(menu){
      const { dropdown } = phoneMenuParts(menu);
      if(!dropdown) return;
      menu.__dropdown = dropdown;
      dropdown.classList.add('phone-detached');
      document.body.appendChild(dropdown);
      positionPhoneMenu(menu);
    }
    function reattachPhoneMenu(menu){
      const dropdown = menu.__dropdown;
      if(!dropdown || dropdown.parentElement === menu) return;
      dropdown.classList.remove('phone-detached');
      dropdown.style.top = '';
      menu.appendChild(dropdown);
    }
    function closePhoneMenus(){
      document.querySelectorAll('.build-menu.menu-open').forEach(m => {
        m.classList.remove('menu-open');
        reattachPhoneMenu(m);
      });
    }
    document.querySelectorAll('.build-menu').forEach(menu => {
      ['focusin', 'pointerdown', 'mouseenter'].forEach(evt => {
        menu.addEventListener(evt, () => positionPhoneMenu(menu));
      });
      const trigger = menu.querySelector('.tab-btn, .build-menu-btn, button');
      if(!trigger) return;
      trigger.addEventListener('click', () => {
        const open = !menu.classList.contains('menu-open');
        closePhoneMenus();
        if(open){
          menu.classList.add('menu-open');
          // Inside the phone side menu the options open in place, as
          // rows under their trigger - a floating sheet over a panel
          // that is itself a sheet reads as two stacked menus. Anywhere
          // else on a phone the dropdown still has to escape the tab
          // bar's backdrop-filter, so it is moved to <body>.
          if(PHONE_MENU.matches && !menu.closest('#app-header-tabs')) detachPhoneMenu(menu);
        }
      });
      // Picking an item closes the menu.
      const dropdown = menu.querySelector('.build-menu-dropdown');
      if(dropdown){
        dropdown.addEventListener('click', e => {
          if(e.target.closest('button, a')) closePhoneMenus();
        });
      }
    });
    document.addEventListener('pointerdown', e => {
      if(e.target.closest('.build-menu, .build-menu-dropdown')) return;
      closePhoneMenus();
    });
    PHONE_MENU.addEventListener('change', closePhoneMenus);
    window.addEventListener('resize', () => {
      document.querySelectorAll('.build-menu').forEach(positionPhoneMenu);
    });

    const headerSave = document.getElementById('app-header-save-btn');
    const menuSave = document.getElementById('save-build-btn');
    if(headerSave && menuSave) headerSave.addEventListener('click', () => menuSave.click());

    const CURRENT_BUILD_KEY = 'justbuild_current_build_name';
    const currentNameEl = document.getElementById('app-current-build-name');
    function setCurrentBuildName(name){
      const clean = name ? String(name).trim() : '';
      if(currentNameEl){
        currentNameEl.textContent = clean || 'Unsaved build';
        currentNameEl.classList.toggle('is-unsaved', !clean);
      }
      try{
        if(clean) localStorage.setItem(CURRENT_BUILD_KEY, clean);
        else localStorage.removeItem(CURRENT_BUILD_KEY);
      } catch(e){ /* storage unavailable */ }
    }
    window.__setCurrentBuildName = setCurrentBuildName;
    try{ setCurrentBuildName(localStorage.getItem(CURRENT_BUILD_KEY)); } catch(e){ setCurrentBuildName(null); }

    // ---- Equipment / Battle Sims stat decorations ----
    // Caps from the game's calculateCharacterLoadout (resist: 75 PvE, 90 Arena).
    const CAPS = { 'crit-chance': 50, 'crit-damage': 300, 'dodge-chance': 15, 'block-chance': 35, 'life-steal': 8, 'attack-speed': 50 };
    // Mastery bar maximum per stat (chance caps / bonus caps).
    const MASTERY_MAX = {
      'execute-mastery': 30, 'holy-mastery': 35
    };
    // School Masteries: the bar is Commitment, as the game's stat sheet
    // shows it, with the trigger chance / bonus still next to it.
    const COMMIT_KEYS = ['frost-mastery', 'shadow-mastery', 'fire-mastery', 'poison-mastery', 'lightning-mastery',
      'bleed-mastery', 'vampire-mastery', 'thorns-mastery'];

    function decorateStats(){
      const data = window.__battleSimsPlayerData;
      const dt = (data && data.displayTotals) || {};
      const pvp = typeof window.__isPvpNormalization === 'function' && window.__isPvpNormalization();
      document.querySelectorAll('.stat-value[data-stat]').forEach(el => {
        const key = el.getAttribute('data-stat');
        const line = el.closest('.stat-line');
        if(!line) return;
        line.setAttribute('data-stat-line', key);
        const v = Number(dt[key]);
        let cap = CAPS[key];
        if(key === 'resist') cap = pvp ? 90 : 75;
        const atCap = cap !== undefined && Number.isFinite(v) && v >= cap - 1e-9;
        // OVCP: an always-on Legendary / Mythic effect (Hunt Focus,
        // Precision...) lifts the number on screen past the cap. Gear
        // alone stops at the cap and just shows MAX.
        const shown = Number(data && data.shownTotals && data.shownTotals[key]);
        const over = cap !== undefined && Number.isFinite(shown) && shown > cap + 1e-9;
        line.classList.toggle('is-capped', atCap && !over);
        line.classList.toggle('is-overcap', over);
        if(over){
          const from = ((data && data.effectBonuses) || []).filter(bn => bn.stat === key).map(bn => bn.effect).join(' + ');
          line.title = `Over the cap: ${Math.round(shown * 100) / 100}% with ${from || 'an effect'} (cap ${cap}%).`;
        } else if(line.title && line.title.startsWith('Over the cap')) line.removeAttribute('title');
        if(COMMIT_KEYS.includes(key)){
          const c = Number(((data && data.commitment) || {})[key]) || 0;
          let tag = line.querySelector('.stat-commit');
          if(!tag){
            tag = document.createElement('span');
            tag.className = 'stat-commit';
            line.insertBefore(tag, el);
          }
          const full = c >= 99.95;
          tag.hidden = !(c > 0);
          tag.textContent = full ? 'Commitment Full' : `Commitment ${Math.round(c * 10) / 10}%`;
          tag.title = c > 0 && !full ? `${Math.round(100 - c)}% more for full effects.` : (full ? 'Full: every effect at its best.' : '');
          tag.classList.toggle('is-full', full);
          line.classList.add('has-bar');
          line.style.setProperty('--bar-fill', c.toFixed(2) + '%');
          line.classList.toggle('is-empty', c === 0);
        } else if(Object.prototype.hasOwnProperty.call(MASTERY_MAX, key)){
          const fill = Number.isFinite(v) && v > 0 ? Math.min(100, (v / MASTERY_MAX[key]) * 100) : 0;
          line.classList.add('has-bar');
          line.style.setProperty('--bar-fill', fill.toFixed(2) + '%');
          line.classList.toggle('is-empty', fill === 0);
        }
      });
    }

    if(typeof computeEquippedStats === 'function'){
      const originalCompute = computeEquippedStats;
      // eslint-disable-next-line no-global-assign
      computeEquippedStats = function(){
        const out = originalCompute.apply(this, arguments);
        try{ decorateStats(); } catch(e){ /* purely visual */ }
        return out;
      };
      decorateStats();
    }

    // ---- phone collapsibles ----
    const PHONE = window.matchMedia(window.PHONE_LAYOUT_MQ || '(max-width: 820px)');

    // container, heading element, summary getter, collapsed by default on phones
    const sections = [];
    function register(container, heading, summary, collapsedByDefault){
      if(!container || !heading) return;
      container.classList.add('m-collapsible');
      heading.classList.add('m-collapse-heading');
      heading.setAttribute('role', 'button');
      heading.setAttribute('tabindex', '0');
      const sum = document.createElement('span');
      sum.className = 'm-collapse-summary';
      heading.appendChild(sum);
      const entry = { container, heading, summary, sum, collapsedByDefault };
      sections.push(entry);
      const toggle = () => {
        if(!PHONE.matches) return;
        container.classList.toggle('m-collapsed');
        refreshSummary(entry);
      };
      heading.addEventListener('click', toggle);
      heading.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); toggle(); } });
    }
    function refreshSummary(entry){
      const collapsed = entry.container.classList.contains('m-collapsed');
      entry.heading.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      entry.sum.textContent = collapsed && entry.summary ? (entry.summary() || '') : '';
    }
    function applyDefaults(){
      sections.forEach(entry => {
        entry.container.classList.toggle('m-collapsed', PHONE.matches && entry.collapsedByDefault);
        refreshSummary(entry);
      });
    }
    const countRows = (id) => {
      const list = document.getElementById(id);
      return list ? list.querySelectorAll('.built-item-row').length : 0;
    };

    // Items tab: build list + catalog lists
    const buildCol = document.querySelector('#view-items .items-column:not(.items-stack)');
    if(buildCol){
      const label = Array.from(buildCol.querySelectorAll('.items-col-label')).find(l => /items in your build/i.test(l.textContent));
      if(label){
        // wrap everything from the label down so "Your depth" stays visible
        const wrap = document.createElement('div');
        wrap.className = 'items-build-section';
        buildCol.insertBefore(wrap, label);
        let node = label;
        while(node){ const next = node.nextElementSibling; wrap.appendChild(node); node = next; }
        register(wrap, label, () => `${countRows('build-items-list')} items`, false);
      }
    }
    document.querySelectorAll('#view-items .items-stack-row').forEach(row => {
      const label = row.querySelector('.items-col-label');
      const list = row.querySelector('.items-list');
      register(row, label, () => `${list ? list.querySelectorAll('.built-item-row').length : 0}`, true);
    });

    // Equipment: pet panel
    const petPanel = document.getElementById('pet-panel');
    if(petPanel){
      register(petPanel, petPanel.querySelector('.panel-heading'), () => {
        const n = document.getElementById('pet-pick-name');
        return n ? n.textContent : '';
      }, false);
    }

    // Battle Sims: enemy setup, enemy stats, log, breakdown
    const enemyPanel = document.getElementById('battle-sims-enemy-panel');
    if(enemyPanel){
      register(enemyPanel, enemyPanel.querySelector(':scope > .section-heading, :scope .panel-heading'), () => {
        const n = document.getElementById('battle-sims-enemy-name');
        return n ? n.textContent : '';
      }, false);
    }
    // Enemy Stats has its own collapse that works at every width
    // (see 16-battle-sims-enemy.js), so it is not registered here.

    const logPanel = document.getElementById('battle-sims-log-panel');
    if(logPanel){
      register(logPanel, logPanel.querySelector('.panel-heading'), () => {
        const r = document.getElementById('battle-sims-log-round-indicator');
        return r ? r.textContent : '';
      }, false);
    }
    const breakdownPanel = document.getElementById('battle-sims-breakdown-panel');
    if(breakdownPanel){
      register(breakdownPanel, breakdownPanel.querySelector('.panel-heading'), () => {
        const t = document.getElementById('battle-sims-breakdown-total');
        return t ? t.textContent : '';
      }, false);
    }

    applyDefaults();
    // keep collapsed-section summaries current (enemy, pet, totals change later)
    setInterval(() => {
      if(!PHONE.matches) return;
      sections.forEach(entry => { if(entry.container.classList.contains('m-collapsed')) refreshSummary(entry); });
    }, 1000);
    if(PHONE.addEventListener) PHONE.addEventListener('change', applyDefaults);
    else if(PHONE.addListener) PHONE.addListener(applyDefaults);
  })();
