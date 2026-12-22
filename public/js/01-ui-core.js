  // =========================================================
  // MODAL BACKDROP - close only on a real click on the backdrop
  // =========================================================
  // Every modal closes when its .modal-overlay itself is clicked. A
  // dropdown that reaches past the modal (e.g. Save Build's group list
  // with many groups) picks its option on mousedown and hides at once,
  // so the mouseup lands on the backdrop and the browser sends the click
  // to it - the modal closed under the pick. A click on a backdrop now
  // counts only if the press started on that same backdrop.
  (function(){
    let downOn = null;
    document.addEventListener('mousedown', (e) => { downOn = e.target; }, true);
    document.addEventListener('touchstart', (e) => { downOn = e.target; }, { capture: true, passive: true });
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (t && t.classList && t.classList.contains('modal-overlay') && downOn && downOn !== t) {
        e.stopImmediatePropagation();
      }
    }, true);
  })();

  // =========================================================
  // HTML ESCAPING - one definition for every script
  // =========================================================
  // Anything a user can type (item names, build names, nicknames,
  // captions) that ends up inside markup built with innerHTML goes
  // through this. It escapes quotes as well as < > &, which is the
  // part the old per-file helpers got wrong: they set textContent and
  // read innerHTML back, and the browser only escapes < > & that way.
  // Fine between tags, but inside an attribute - title="...", src="..."
  // - an unescaped " ends the attribute early, and whatever follows is
  // parsed as new attributes, event handlers included. A nickname like
  //   " onmouseover=alert(1) x="
  // fits in the 32-character limit, so this was reachable.
  //
  // Defined here, in the first script after the session, so every later
  // file sees the same one. It used to be declared twice at the top
  // level (16-battle-sims-enemy.js and 21-raid.js), where the second
  // silently replaced the first.
  function escapeHtml(value){
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  // =========================================================
  // PHONE LAYOUT BREAKPOINT - one definition for every script
  // =========================================================
  // "Phone layout" is two different shapes, not one width: a narrow
  // portrait screen, and a phone turned sideways - wide (844-932px on
  // current handsets) but only ~390px tall. The width-only test every
  // script used before let the landscape case fall through to the
  // desktop branch, which is why menus and collapsibles half-worked
  // there while the phone stylesheet was already loaded.
  //
  // Must stay in step with the media attribute on mobile.css /
  // landscape.css in views/app.ejs and views/index.ejs.
  //
  // pointer: coarse keeps a short desktop window out of it, and
  // max-height 500px keeps tablets (iPad landscape is 768px+ tall) on
  // the desktop layout, which is what they have the room for.
  const LANDSCAPE_PHONE_MQ = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)';
  const PHONE_LAYOUT_MQ = `(max-width: 820px), ${LANDSCAPE_PHONE_MQ}`;
  window.LANDSCAPE_PHONE_MQ = LANDSCAPE_PHONE_MQ;
  window.PHONE_LAYOUT_MQ = PHONE_LAYOUT_MQ;
  window.isPhoneLayout = () => window.matchMedia(PHONE_LAYOUT_MQ).matches;
  window.isLandscapePhone = () => window.matchMedia(LANDSCAPE_PHONE_MQ).matches;

  // Weekly Trophies per place (#1 - 1, #2 - 0, #3 - 3), used by the
  // Profile modal and the Builder Profile. Fills el and returns the
  // total, so the caller can hide the row at 0.
  window.renderTrophyPlaces = function(el, places){
    const p = places || {};
    const counts = [1, 2, 3].map(place => Math.max(0, Number(p[place]) || 0));
    if(el){
      el.innerHTML = counts.map((n, i) =>
        `<span class="trophy-place trophy-place-${i + 1}${n ? '' : ' is-zero'}"><span class="trophy-place-rank">#${i + 1}</span> - ${n}</span>`
      ).join('');
      el.setAttribute('aria-label', counts.map((n, i) => `#${i + 1}: ${n}`).join(', '));
    }
    return counts.reduce((a, b) => a + b, 0);
  };

  // ---- Shorter placeholders on phones ----
  // Search fields on phones use 16px text (anything smaller makes iOS
  // zoom the page on focus), so the desktop placeholders no longer fit
  // and were cut off mid-word ("...mastery, Pv"). An input can carry a
  // data-placeholder-phone with a version that fits; this swaps it in
  // while the phone layout is active and puts the desktop text back
  // when it is not - rotating a tablet, or resizing a desktop window
  // through the breakpoint. The full wording lives in aria-label, so
  // shortening the visible hint costs a screen reader nothing.
  (function(){
    const phoneQuery = window.matchMedia(PHONE_LAYOUT_MQ);
    function applyPhonePlaceholders(){
      document.querySelectorAll('[data-placeholder-phone]').forEach(input => {
        if(!input.hasAttribute('data-placeholder-desktop')){
          input.setAttribute('data-placeholder-desktop', input.getAttribute('placeholder') || '');
        }
        input.setAttribute('placeholder', phoneQuery.matches
          ? input.getAttribute('data-placeholder-phone')
          : input.getAttribute('data-placeholder-desktop'));
      });
    }
    if(typeof phoneQuery.addEventListener === 'function'){
      phoneQuery.addEventListener('change', applyPhonePlaceholders);
    }
    if(document.readyState === 'loading'){
      document.addEventListener('DOMContentLoaded', applyPhonePlaceholders);
    } else {
      applyPhonePlaceholders();
    }
  })();

  // ---- TABS (switches visible view when a matching section exists) ----
  // Best Builders moved out of the top tab bar into the
  // side drawer (see partials/side-drawer.html) - they're still real
  // tabs (data-tab + #view-<tab>), just triggered from a
  // .side-drawer-item button instead of a .tab-btn one, so both
  // selectors are matched/toggled here.
  // Switching views lives in its own function because a button is not
  // the only way in: Battle Simulations' own tab button no longer
  // switches anything (it just opens its two sub-options), so picking
  // one of those has to bring the view forward directly.
  function activateTab(tabName){
    if(!tabName) return;
    document.querySelectorAll('.tab-btn, .side-drawer-item[data-tab]').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-btn[data-tab="' + tabName + '"], .side-drawer-item[data-tab="' + tabName + '"]').forEach(b => b.classList.add('active'));

    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
    const target = document.getElementById('view-' + tabName);
    if(target){
      target.classList.add('active');
    }
    // Phones: keep the active tab visible in the scrollable tab row.
    const scroller = document.querySelector('.tab-scroll');
    const activeTab = document.querySelector('.tab-btn.active');
    if(scroller && activeTab && scroller.scrollWidth > scroller.clientWidth){
      scroller.scrollTo({ left: activeTab.offsetLeft - (scroller.clientWidth - activeTab.offsetWidth) / 2, behavior: 'smooth' });
    }
  }
  window.activateTab = activateTab;

  document.querySelectorAll('.tab-btn, .build-menu-item[data-tab], .side-drawer-item[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      // A menu-only tab (Battle Simulations) opens its options instead
      // of jumping straight into the view - see 26-redesign.js.
      if(btn.dataset.menuOnly === 'true') return;
      activateTab(btn.dataset.tab);
    });
  });

  // ---- NEW BUILD: wipes equipped gear (Equipment tab) and everything in
  // "Items in your build" (Items tab). "Other"/Mythic/Legendary catalog
  // items are untouched - same scope as an import-replace, just emptied
  // instead of repopulated. Wired here but runs after a click, so it's
  // safe to reference registries/functions declared further down the file.
  document.getElementById('new-build-btn').addEventListener('click', () => {
    const hasPet = typeof window.__getBattlePet === 'function' && !!window.__getBattlePet();
    const hasAnything = itemsRegistry.size > 0 || equippedBySlot.size > 0 || hasPet;
    if(hasAnything){
      let proceed = true;
      try{
        proceed = confirm('Start a new build? This clears all equipped gear, your pet, and every item in "Items in your build".');
      } catch(e){
        // confirm() unavailable/blocked in this environment - don't let
        // that silently stop the reset from happening.
        proceed = true;
      }
      if(!proceed) return;
    }

    if(typeof window.__setCurrentBuildName === 'function') window.__setCurrentBuildName(null);
    // Nothing from Community Builds is in the workspace any more, so the
    // "Now viewing" bar goes with it.
    if(typeof window.__setNowViewingBuild === 'function') window.__setNowViewingBuild(null);
    if(typeof editingItemId !== 'undefined' && editingItemId !== null) cancelEdit();

    // Clear every equipment slot, not just the currently-equipped ones,
    // so stray visuals can't linger.
    document.querySelectorAll('.slot[data-slot]').forEach(slotEl => clearSlotVisual(slotEl));
    equippedBySlot.clear();
    saveEquippedToStorage();
    // Slots are wiped directly above (not via refreshSlotVisual), so the
    // Main/Secondary Stats + Masteries panel won't reset on its own
    // force it back to its empty state now that nothing is equipped.
    computeEquippedStats();

    itemsRegistry.clear();
    buildItemsList.innerHTML = '';
    restoreBuildListEmptyStateIfNeeded();
    saveItemsToStorage();

    // Clear the Notes textarea too - same scope as equipment/items.
    // Notes are now also mirrored to localStorage (NOTES_STORAGE_KEY,
    // see 04-equipment-slots.js) so the "restore unsaved build?" banner
    // can bring them back - so clear that storage too, not just the
    // field's value, or a stale note could resurface later.
    const notesEl = document.getElementById('build-notes-textarea');
    if(notesEl) notesEl.value = '';
    try{ localStorage.removeItem(NOTES_STORAGE_KEY); } catch(e){}

    // The pet is part of the build (it is saved with it and feeds DPR and
    // the Active Effects list), so it goes with everything else.
    // __setBattlePet(null) clears the panel and its storage key.
    if(typeof window.__setBattlePet === 'function') window.__setBattlePet(null);
  });

  // ---- SLOTS: equip-item picker wiring happens further down, once the
  // build-items registry (itemsRegistry) exists. See "EQUIPMENT SLOTS
  // assign items from the build" section below.

  // ---- THEME SETTINGS ----
  const DEFAULTS = {
    theme: 'dark',
    bgmode: 'color',
    border: 'none',
    corners: 'none',
    name: 'gold',
    font: 'kode'
  };

  const ATTR_MAP = {
    theme: 'data-theme',
    bgmode: 'data-bgmode',
    border: 'data-border',
    corners: 'data-corners',
    name: 'data-name',
    font: 'data-font'
  };

  const APPEARANCE_STORAGE_KEY = 'justbuild_appearance_settings';

  function loadSavedAppearanceSettings(){
    try{
      const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
      if(!raw) return {};
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch(e){
      return {};
    }
  }

  // Saving goes to two places. localStorage keeps the look instant and
  // keeps working logged out; the account copy (users.appearance, via
  // PATCH /api/auth/me) is what makes it follow the player to another
  // device or browser. The server copy is debounced because dragging a
  // slider fires this on every step.
  let appearanceSyncTimer = null;

  function syncAppearanceToAccount(){
    if(!(window.__SESSION__ && window.__SESSION__.loggedIn)) return;
    if(appearanceSyncTimer) clearTimeout(appearanceSyncTimer);
    appearanceSyncTimer = setTimeout(() => {
      const settings = loadSavedAppearanceSettings();
      fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appearance: settings })
      }).catch(() => {
        // Offline or a failed request: the local copy is already
        // written, so the look is intact here and will be pushed again
        // on the next change.
      });
    }, 600);
  }

  function saveAppearanceSetting(group, value){
    try{
      const saved = loadSavedAppearanceSettings();
      saved[group] = value;
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(saved));
    } catch(e){
      // Storage unavailable (e.g. private browsing) - appearance just won't persist.
    }
    syncAppearanceToAccount();
  }

  function applySetting(group, value, persist){
    document.documentElement.setAttribute(ATTR_MAP[group], value);
    document.querySelectorAll(`.opt-card[data-group="${group}"]`).forEach(card => {
      card.classList.toggle('selected', card.dataset.value === value);
    });

    // BACKGROUND MODE - real on/off switch (#bgmode-switch) instead of
    // a pair of opt-cards, so mirror the selected value onto its
    // aria-checked state and the two labels either side of it.
    if(group === 'bgmode'){
      const toggle = document.getElementById('bgmode-switch');
      if(toggle){
        toggle.setAttribute('aria-checked', value === toggle.dataset.valueOn ? 'true' : 'false');
      }
      document.querySelectorAll('.bgmode-switch-label[data-group="bgmode"]').forEach(label => {
        label.classList.toggle('active', label.dataset.value === value);
      });
      updateBgBlurRowVisibility();
    }

    if(persist) saveAppearanceSetting(group, value);
  }

  // ---- BACKGROUND IMAGE BLUR (slider, not a discrete opt-card group
  // like the ones above - persisted through the same
  // APPEARANCE_STORAGE_KEY blob under its own 'bgBlur' key so it
  // survives a refresh the same way theme/border/etc. do). Generic
  // across every theme's Image mode (see --bg-blur in style.css), not
  // limited to any one cosmetic bundle - only meaningful when Image
  // mode is active, so the row hides itself under One-Color rather
  // than sitting there doing nothing.
  //
  // The slider itself stays a raw 1-30 range (that's what's saved to
  // storage, unchanged, so old saved values keep meaning the same
  // thing), but the label and the actual filter() amount are now both
  // driven off that as a genuine 0-100% scale instead of just
  // relabeling the raw 0-30 as "0-30%": BG_BLUR_MAX_PX is what "100%"
  // (slider value 30) maps to in actual blur(...) pixels, picked by
  // eye so 100% reads as a strong, fully-obscuring blur rather than
  // the barely-there ~30px softening the old 1px-per-1% mapping gave.
  // Every value in between scales linearly off that same max, so the
  // displayed percentage now actually matches how strong the blur is
  // relative to that max, instead of just being the raw px count with
  // a % sign stuck on it. ----
  const BG_BLUR_MAX_PX = 40;
  const BG_BLUR_SLIDER_MAX = 30;
  const bgBlurSlider = document.getElementById('bg-blur-slider');
  const bgBlurRow = document.getElementById('bg-blur-row');
  const bgBlurTitle = document.getElementById('bg-blur-title');
  const bgBlurValue = document.getElementById('bg-blur-value');

  function applyBgBlur(value, persist){
    const clamped = Math.min(BG_BLUR_SLIDER_MAX, Math.max(0, Number(value) || 0));
    const pct = Math.round((clamped / BG_BLUR_SLIDER_MAX) * 100);
    const px = (clamped / BG_BLUR_SLIDER_MAX) * BG_BLUR_MAX_PX;
    document.documentElement.style.setProperty('--bg-blur', `${px}px`);
    if(bgBlurSlider) bgBlurSlider.value = clamped;
    if(bgBlurValue) bgBlurValue.textContent = `${pct}%`;
    if(persist) saveAppearanceSetting('bgBlur', clamped);
  }

  // Background Blur only does anything in Image mode. It stays listed
  // under Sliders in every mode (a missing slider reads as "there is no
  // blur"); outside Image mode it is greyed out and disabled.
  function updateBgBlurRowVisibility(){
    if(!bgBlurRow) return;
    const off = document.documentElement.getAttribute('data-bgmode') !== 'image';
    bgBlurRow.hidden = false;
    bgBlurRow.classList.toggle('is-off', off);
    if(bgBlurSlider) bgBlurSlider.disabled = off;
    if(bgBlurTitle){
      bgBlurTitle.hidden = false;
      bgBlurTitle.classList.toggle('is-off', off);
    }
  }

  if(bgBlurSlider){
    bgBlurSlider.addEventListener('input', () => applyBgBlur(bgBlurSlider.value, true));
  }

  // ---- TEXT SIZE (slider) ----
  // Every font-size in the stylesheets is written as
  // calc(<px> * var(--font-scale, 1)), so this one variable scales all
  // text and nothing else: boxes, gaps and icons keep their size. The
  // range stops at 120% because fixed-height rows (tabs, slots, buttons)
  // start to crowd beyond it. Saved with the other appearance settings.
  const FONT_SCALE_MIN = 90;
  const FONT_SCALE_MAX = 120;
  const fontScaleSlider = document.getElementById('font-scale-slider');
  const fontScaleValue = document.getElementById('font-scale-value');

  function applyFontScale(percent, persist){
    const n = Math.round(Number(percent));
    const clamped = Number.isFinite(n) ? Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, n)) : 100;
    document.documentElement.style.setProperty('--font-scale', clamped / 100);
    if(fontScaleSlider) fontScaleSlider.value = clamped;
    if(fontScaleValue) fontScaleValue.textContent = `${clamped}%`;
    if(persist) saveAppearanceSetting('fontScale', clamped);
  }

  if(fontScaleSlider){
    fontScaleSlider.addEventListener('input', () => applyFontScale(fontScaleSlider.value, true));
  }

  // ---- ANOTHER PLAYER'S LOOK ----
  // Draws one element in some OTHER player's Appearance Options rather
  // than the viewer's. The attributes are the scoped twins of the
  // html[data-name] / html[data-font] / html[data-border] /
  // html[data-corners] rules in style.css - each of those selectors
  // also matches [data-user-*] on the element itself, so the same
  // palette definitions are reused instead of being restated in JS.
  //
  // Only ever cosmetic, and only the keys server/lib/appearance.js
  // marks public; an appearance of null just leaves the element in the
  // viewer's own style.
  // A player who never touched a setting still has a look - the app's
  // default one - and that is what their name and frame should show.
  // Falling back to "nothing set" would leave the element inheriting
  // the VIEWER's choice instead, which is the opposite of the point.
  const USER_APPEARANCE_DEFAULTS = {
    name: DEFAULTS.name,
    font: DEFAULTS.font,
    border: DEFAULTS.border,
    corners: DEFAULTS.corners
  };

  function applyUserAppearance(el, appearance, keys){
    if(!el) return;
    const wanted = keys || ['name', 'font', 'border', 'corners'];
    wanted.forEach(key => {
      // A null appearance means "stop styling this element at all" -
      // used when a modal is reopened for someone else.
      if(!appearance){
        el.removeAttribute(`data-user-${key}`);
        return;
      }
      const value = appearance[key] || USER_APPEARANCE_DEFAULTS[key];
      if(value) el.setAttribute(`data-user-${key}`, value);
      else el.removeAttribute(`data-user-${key}`);
    });
  }
  window.applyUserAppearance = applyUserAppearance;

  // ---- COSMETIC BUNDLE LOCKS ----
  // Several option cards belong to gated cosmetic bundles - Bloodweb
  // (legacy, its own dedicated session flag) plus the general-purpose
  // ones in window.__SESSION__.cosmetics (Matrix Core / Neon Sakura /
  // Interstellar). Each bundle is all-or-nothing: redeeming its code
  // unlocks every card tagged with that bundle's data-cosmetic value at
  // once. window.__SESSION__ is set by 00-session.js, which always runs
  // first.
  const unlockedCosmetics = new Set(
    (window.__SESSION__ && Array.isArray(window.__SESSION__.cosmetics)) ? window.__SESSION__.cosmetics : []
  );
  if(window.__SESSION__ && window.__SESSION__.hasBloodweb) unlockedCosmetics.add('bloodweb');

  // Every card belongs to a bundle via data-cosmetic="<key>". The legacy
  // bloodweb-card/blood-name classes are kept as a fallback so older
  // markup (or a stale cached page) still locks correctly even without
  // the data attribute.
  function cosmeticKeyOf(card){
    if(card.dataset.cosmetic) return card.dataset.cosmetic;
    if(card.classList.contains('bloodweb-card') || card.classList.contains('blood-name')) return 'bloodweb';
    return null;
  }

  // Locked cards are hidden outright rather than shown greyed-out, so a
  // group with no unlocked cosmetics in it just shows its free options.
  function markLockedCosmeticCards(){
    document.querySelectorAll('.opt-card').forEach(card => {
      const key = cosmeticKeyOf(card);
      if(key && !unlockedCosmetics.has(key)) card.hidden = true;
    });
  }

  // If a previously-saved appearance choice used a now-locked cosmetic
  // option (e.g. a bundle was later revoked), fall back to that group's
  // default instead of silently keeping the locked look active.
  function sanitizeSavedSettingsForLock(saved){
    const clean = { ...saved };
    Object.keys(clean).forEach(group => {
      const card = document.querySelector(`.opt-card[data-group="${group}"][data-value="${clean[group]}"]`);
      const key = card && cosmeticKeyOf(card);
      if(key && !unlockedCosmetics.has(key)) delete clean[group];
    });
    return clean;
  }

  function initSettings(){
    // The account's saved look wins over this browser's copy: it is the
    // one that followed the player here. Merged over the local blob
    // rather than replacing it, so a setting added after the account
    // was last saved keeps its local value instead of snapping back to
    // a default.
    const accountAppearance = (window.__SESSION__ && window.__SESSION__.appearance) || null;
    if(accountAppearance){
      try{
        const merged = { ...loadSavedAppearanceSettings(), ...accountAppearance };
        localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(merged));
      } catch(e){
        // Local mirror is optional; the applied settings below don't
        // depend on it having been written.
      }
    }

    const saved = sanitizeSavedSettingsForLock(
      accountAppearance ? { ...loadSavedAppearanceSettings(), ...accountAppearance } : loadSavedAppearanceSettings()
    );
    Object.entries(DEFAULTS).forEach(([group, defaultValue]) => {
      const value = (group in saved) ? saved[group] : defaultValue;
      applySetting(group, value, false);
    });

    const savedBlur = ('bgBlur' in saved) ? saved.bgBlur : 0;
    applyBgBlur(savedBlur, false);
    applyFontScale(('fontScale' in saved) ? saved.fontScale : 100, false);
    updateBgBlurRowVisibility();
  }

  // Auto-expand any collapsed category whose active selection isn't the
  // group's default, so a saved non-default appearance choice (e.g. a
  // font picked from a collapsed section) is visible without the user
  // having to hunt for which <details> it's hiding in.
  function expandSectionsWithNonDefaultSelection(){
    document.querySelectorAll('details.opt-section').forEach(details => {
      const grid = details.querySelector('.opt-grid');
      if(!grid) return;
      const selected = grid.querySelector('.opt-card.selected');
      const group = selected && selected.dataset.group;
      if(selected && group && selected.dataset.value !== DEFAULTS[group]){
        details.open = true;
      }
    });
  }

  document.querySelectorAll('.opt-card').forEach(card => {
    card.addEventListener('click', () => {
      const key = cosmeticKeyOf(card);
      if(key && !unlockedCosmetics.has(key)) return; // hidden cards shouldn't be reachable, but guard anyway
      applySetting(card.dataset.group, card.dataset.value, true);

      // Picking a cosmetic bundle as your THEME (not just its Border
      // style) switches Background Mode to Image automatically, so its
      // photo - and for Cyber Glitch, the background glitch effect,
      // which only ever runs in Image mode (see fireCyberGlitchBackground
      // below) - actually shows up without a second trip to the
      // Background -> Mode switch. This was the #1 reason someone would
      // turn on Cyber Glitch and see the panel/text glitches (gated on
      // Border alone) but never the background one (gated on Theme +
      // Image mode both).
      if(card.dataset.group === 'theme' && key){
        applySetting('bgmode', 'image', true);
      }
    });
  });

  // ---- BACKGROUND MODE SWITCH ----
  // Real toggle: clicking the switch flips between its data-value-off/
  // data-value-on values; clicking either side label jumps straight to
  // that value (like clicking a label next to any checkbox/switch).
  const bgmodeSwitch = document.getElementById('bgmode-switch');
  if(bgmodeSwitch){
    bgmodeSwitch.addEventListener('click', () => {
      const isOn = bgmodeSwitch.getAttribute('aria-checked') === 'true';
      const nextValue = isOn ? bgmodeSwitch.dataset.valueOff : bgmodeSwitch.dataset.valueOn;
      applySetting('bgmode', nextValue, true);
    });
  }
  document.querySelectorAll('.bgmode-switch-label[data-group="bgmode"]').forEach(label => {
    label.addEventListener('click', () => {
      applySetting('bgmode', label.dataset.value, true);
    });
  });

  // Real checkmark element (instead of a ::after content:"✓") so the
  // selected-state indicator never fights over the same pseudo-element
  // corner-style rules use (e.g. L-shapes' bottom-right ::after corner
  // see html[data-corners="lshapes"] .opt-card::after in style.css).
  // Injected once here rather than hand-added to every card in the HTML.
  document.querySelectorAll('.opt-card').forEach(card => {
    if(!card.querySelector(':scope > .opt-card-check')){
      const check = document.createElement('span');
      check.className = 'opt-card-check';
      check.textContent = '✓';
      card.appendChild(check);
    }
  });

  markLockedCosmeticCards();
  initSettings();
  expandSectionsWithNonDefaultSelection();

  // ---- CYBER GLITCH: randomized bursts (ambient + click + text) ----
  // Right before each burst we write fresh random offsets/skew/colors
  // into CSS custom properties, then play the shared .cg-glitch-burst
  // keyframe (see style.css) once - so no two bursts ever look
  // identical and there's no period to notice. Ambient bursts fire on
  // an unpredictable timer (9-23s, rare on purpose). Only runs at all
  // while the Cyber Glitch border style is active (checked inside the
  // scheduler below), so this stays a no-op for every other theme.
  const CG_PALETTE = ['#ff2e97', '#00fff9', '#b026ff', '#f4ff00'];
  const CG_TARGETS = '.modal, .opt-card, .db-row, .access-row, .app-banner, .themed-panel, .slot';

  function cgRand(min, max){ return min + Math.random() * (max - min); }
  function cgPick(arr){ return arr[Math.floor(Math.random() * arr.length)]; }
  function cgTwoColors(){
    const c1 = cgPick(CG_PALETTE);
    let c2 = cgPick(CG_PALETTE);
    while(c2 === c1) c2 = cgPick(CG_PALETTE);
    return [c1, c2];
  }

  function fireCyberGlitchBurst(el, { big = false } = {}){
    const range = big ? 9 : 6;
    const [c1, c2] = cgTwoColors();
    el.style.setProperty('--gx1', `${cgRand(-range, range).toFixed(1)}px`);
    el.style.setProperty('--gy1', `${cgRand(-range / 2, range / 2).toFixed(1)}px`);
    el.style.setProperty('--gskew1', `${cgRand(-5, 5).toFixed(1)}deg`);
    el.style.setProperty('--gc1', c1);
    el.style.setProperty('--gx2', `${cgRand(-range, range).toFixed(1)}px`);
    el.style.setProperty('--gy2', `${cgRand(-range / 2, range / 2).toFixed(1)}px`);
    el.style.setProperty('--gskew2', `${cgRand(-5, 5).toFixed(1)}deg`);
    el.style.setProperty('--gc2', c2);
    el.style.setProperty('--gdur', `${(big ? cgRand(0.45, 0.6) : cgRand(0.3, 0.5)).toFixed(2)}s`);
    el.classList.remove('cg-glitch-burst');
    void el.offsetWidth; // reflow: restarts the animation even if one is already mid-run
    el.classList.add('cg-glitch-burst');
    el.addEventListener('animationend', () => el.classList.remove('cg-glitch-burst'), { once: true });
  }

  function fireCyberGlitchText(){
    const brand = document.querySelector('.banner-brand');
    if(!brand) return;
    const [ca, cb] = cgTwoColors();

    const topA = cgRand(5, 55), heightA = cgRand(15, 35);
    brand.style.setProperty('--gta-top', `${topA.toFixed(0)}%`);
    brand.style.setProperty('--gta-bot', `${Math.max(0, 100 - topA - heightA).toFixed(0)}%`);
    brand.style.setProperty('--gta-x', `${cgRand(-5, 5).toFixed(1)}px`);
    brand.style.setProperty('--gta-color', ca);

    const topB = cgRand(5, 55), heightB = cgRand(15, 35);
    brand.style.setProperty('--gtb-top', `${topB.toFixed(0)}%`);
    brand.style.setProperty('--gtb-bot', `${Math.max(0, 100 - topB - heightB).toFixed(0)}%`);
    brand.style.setProperty('--gtb-x', `${cgRand(-5, 5).toFixed(1)}px`);
    brand.style.setProperty('--gtb-color', cb);

    brand.style.setProperty('--gt-dur', `${cgRand(0.3, 0.45).toFixed(2)}s`);
    brand.classList.remove('cg-text-glitch');
    void brand.offsetWidth;
    brand.classList.add('cg-text-glitch');
    brand.addEventListener('animationend', () => brand.classList.remove('cg-text-glitch'), { once: true });
  }

  // Builds one "noise frame": a tiny SVG containing many randomly
  // placed, randomly sized, INDEPENDENTLY randomly colored rectangles
  // (picked per-rect from CG_PALETTE), plus a scanline-pattern rect
  // drawn first (so the colored rects layer on top of it) - encoded
  // as a data: URI ready to drop straight into a background-image.
  // Both the rects AND the scanline pattern are confined to ONE
  // randomly-placed region (roughly a quarter to a third of the
  // screen) rather than spanning the whole viewBox - RESTORED
  // (previously dropped when the background system was generalized
  // across themes - see fireCyberGlitchBackground below).
  function cgBuildNoiseLayer(count){
    const regionW = cgRand(18, 42);
    const regionH = cgRand(12, 30);
    const regionX = cgRand(0, 100 - regionW);
    const regionY = cgRand(0, 100 - regionH);
    let rects = `<rect x="${regionX.toFixed(1)}" y="${regionY.toFixed(1)}" width="${regionW.toFixed(1)}" height="${regionH.toFixed(1)}" fill="url(#sl)"/>`;
    for(let i = 0; i < count; i++){
      const w = cgRand(0.8, 3);
      const h = cgRand(0.4, 1.4);
      const x = cgRand(regionX, regionX + regionW - w);
      const y = cgRand(regionY, regionY + regionH - h);
      const color = cgPick(CG_PALETTE);
      const op = cgRand(0.5, 0.95).toFixed(2);
      rects += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${color}" fill-opacity="${op}"/>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">`
      + `<defs><pattern id="sl" width="100" height="1.2" patternUnits="userSpaceOnUse">`
      + `<rect width="100" height="0.6" fill="white" fill-opacity="0.18"/></pattern></defs>`
      + rects + `</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  // RESTORED, adapted to the generalized background system: gated on
  // data-bgmode="image" (was data-cg-bg="image") and toggles the class
  // on <html> instead of <body>, since the noise layers themselves now
  // live on html::before/::after (see style.css - body::before is the
  // shared photo+blur layer every theme's Image mode uses now).
  function fireCyberGlitchBackground(big){
    if(document.documentElement.getAttribute('data-theme') !== 'cyberglitch') return;
    if(document.documentElement.getAttribute('data-bgmode') !== 'image') return; // "One Color" selected - nothing to glitch
    const range = big ? 22 : 12;
    document.documentElement.style.setProperty('--gbx1', `${cgRand(-range, range).toFixed(1)}px`);
    document.documentElement.style.setProperty('--gby1', `${cgRand(-range / 3, range / 3).toFixed(1)}px`);
    document.documentElement.style.setProperty('--gbx2', `${cgRand(-range, range).toFixed(1)}px`);
    document.documentElement.style.setProperty('--gby2', `${cgRand(-range / 3, range / 3).toFixed(1)}px`);
    document.documentElement.style.setProperty('--gdur', `${(big ? cgRand(0.5, 0.65) : cgRand(0.4, 0.55)).toFixed(2)}s`);
    const count = Math.round(cgRand(25, 45));
    document.documentElement.style.setProperty('--gnoise-a-1', cgBuildNoiseLayer(count));
    document.documentElement.style.setProperty('--gnoise-a-2', cgBuildNoiseLayer(count));
    document.documentElement.style.setProperty('--gnoise-a-3', cgBuildNoiseLayer(count));
    document.documentElement.style.setProperty('--gnoise-b-1', cgBuildNoiseLayer(count));
    document.documentElement.style.setProperty('--gnoise-b-2', cgBuildNoiseLayer(count));
    document.documentElement.style.setProperty('--gnoise-b-3', cgBuildNoiseLayer(count));
    document.documentElement.classList.remove('cg-bg-glitch');
    void document.documentElement.offsetWidth;
    document.documentElement.classList.add('cg-bg-glitch');
    document.documentElement.addEventListener('animationend', () => document.documentElement.classList.remove('cg-bg-glitch'), { once: true });
  }

  // Ambient burst interval - defaults to these hardcoded 9-23s bounds,
  // then gets overridden once (if at all) by admin-set values from
  // /api/site-settings (Admin Panel -> Site tab -> Cyber Glitch
  // Timing, see server/routes/site-settings.js). Declared before
  // scheduleCyberGlitchBursts() runs its first cycle below so that
  // first setTimeout call - which reads cgBurstTimingMs.min/max - always
  // has at least the defaults to work with, never undefined.
  const cgBurstTimingMs = { min: 9000, max: 23000 };

  function scheduleCyberGlitchBursts(){
    setTimeout(() => {
      if(document.documentElement.getAttribute('data-border') === 'cyberglitch' && !document.hidden){
        const nodes = Array.from(document.querySelectorAll(CG_TARGETS)).filter(n => !n.closest('.opt-sample, .opt-theme-sample, .pack-tile'));
        if(nodes.length){
          const count = Math.random() < 0.25 ? 2 : 1; // occasionally glitch two things at once
          for(let i = 0; i < count; i++) fireCyberGlitchBurst(cgPick(nodes));
          if(Math.random() < 0.4) fireCyberGlitchText();
        }
        if(Math.random() < 0.35) fireCyberGlitchBackground(false);
      }
      scheduleCyberGlitchBursts(); // reschedule regardless - theme may get turned on/tab refocused later
    }, cgRand(cgBurstTimingMs.min, cgBurstTimingMs.max));
  }
  scheduleCyberGlitchBursts();

  // There's no "wait for the fetch before scheduling" step above:
  // scheduleCyberGlitchBursts() already kicked off its first
  // (default-timed) cycle immediately so the effect never stalls
  // waiting on a network round-trip - cgBurstTimingMs is just read
  // fresh by each call, picking up these fetched values from whichever
  // cycle finishes after this request resolves. Silently keeps the
  // defaults on a failed fetch (logged-out guests, network hiccup,
  // etc.) - this is a cosmetic timing tweak, never worth surfacing an
  // error over.
  fetch('/api/site-settings')
    .then(res => res.ok ? res.json() : null)
    .then(data => {
      if(!data) return;
      const min = Number(data.cyberGlitchMinMs);
      const max = Number(data.cyberGlitchMaxMs);
      if(Number.isFinite(min) && Number.isFinite(max) && min > 0 && min < max){
        cgBurstTimingMs.min = min;
        cgBurstTimingMs.max = max;
      }
    })
    .catch(() => {}); // keep defaults

  // Click trigger, ADDED: clicking any glitchable panel/frame (see
  // CG_TARGETS) immediately fires a burst on it - bigger/more dramatic
  // range than the ambient ones (fireCyberGlitchBurst's own `big`
  // option) - plus a chance at the wordmark and background glitching
  // along with it. Delegated on document so it also covers panels/
  // slots added to the DOM later (community builds, battle sims, etc.)
  // without re-binding. Purely additive - never blocks or alters
  // whatever the click was already going to do (opening a modal,
  // selecting a slot, etc.), and is a no-op outside the Cyber Glitch
  // border style, same guard the ambient scheduler uses.
  document.addEventListener('click', (e) => {
    if(document.documentElement.getAttribute('data-border') !== 'cyberglitch') return;
    const target = e.target.closest(CG_TARGETS);
    if(!target) return;
    fireCyberGlitchBurst(target, { big: true });
    if(Math.random() < 0.5) fireCyberGlitchText();
    if(Math.random() < 0.5) fireCyberGlitchBackground(true);
  });

  // ---- BLAZING EMBERS: spark scheduler ----
  //
  // Sits next to scheduleCyberGlitchBursts above and follows the same
  // split: JS decides everything random (which frame,
  // which edge, size, color, drift, lifetime) and writes it onto the
  // element, CSS only plays it back. See the ---- SPARKS ---- block in
  // style.css for .be-spark and blazingembers-spark-rise.
  //
  // A spark is a fixed-position dot, so it is never clipped by the
  // panel it came from - several of the framed containers, .slot
  // included, set overflow: hidden, which would eat any child.

  (function(){
    var FRAME_SELECTOR = '.themed-panel, .modal, .opt-card, .db-row, .access-row, .slot';
    var EMBER_COLORS = ['#ffe2b4', '#ffd08a', '#ff9a3c', '#ff6a00', '#ff2d1a'];
    // Enough to read as a shower, few enough that a long session never
    // ends up animating hundreds of elements at once.
    var MAX_LIVE_SPARKS = 36;
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var liveSparks = 0;
    var timer = null;

    function rand(min, max){ return min + Math.random() * (max - min); }
    function pick(list){ return list[Math.floor(Math.random() * list.length)]; }

    function themeActive(){
      return document.documentElement.getAttribute('data-border') === 'blazingembers';
    }

    // Offscreen frames are skipped rather than spawned and wasted: a
    // long page can hold dozens of .db-row frames the user cannot see.
    function visibleFrames(){
      var out = [];
      var nodes = document.querySelectorAll(FRAME_SELECTOR);
      for(var i = 0; i < nodes.length; i++){
        // Not on the samples drawn inside Options cards.
        if(nodes[i].closest('.opt-sample, .opt-theme-sample, .pack-tile')) continue;
        var r = nodes[i].getBoundingClientRect();
        if(r.width < 40 || r.height < 20) continue;
        if(r.bottom < 0 || r.top > window.innerHeight) continue;
        if(r.right < 0 || r.left > window.innerWidth) continue;
        out.push(r);
      }
      return out;
    }

    function spawnSpark(rect){
      if(liveSparks >= MAX_LIVE_SPARKS) return;

      // Mostly off the top edge, because that is where heat leaves a
      // frame; the rest come off the bottom so the panel looks lit from
      // all round rather than capped.
      var fromTop = Math.random() < 0.72;
      var size = rand(2, 4.5);
      var spark = document.createElement('div');
      spark.className = 'be-spark';
      spark.style.left = (rect.left + rand(2, rect.width - 2)) + 'px';
      spark.style.top = (fromTop ? rect.top : rect.bottom) + 'px';
      spark.style.width = size + 'px';
      spark.style.height = size + 'px';
      spark.style.background = pick(EMBER_COLORS);
      spark.style.boxShadow = '0 0 ' + (size * 2.5) + 'px ' + pick(EMBER_COLORS);
      spark.style.setProperty(
        '--be-spark-end',
        'translate(' + rand(-22, 22) + 'px, ' + (fromTop ? -rand(38, 92) : -rand(10, 30)) + 'px)'
      );
      spark.style.animation = 'blazingembers-spark-rise ' + rand(0.9, 1.8) + 's ease-out 1';

      liveSparks++;
      spark.addEventListener('animationend', function(){
        liveSparks--;
        spark.remove();
      });
      document.body.appendChild(spark);
    }

    // Irregular gaps for the same reason Cyber Glitch schedules its
    // bursts instead of looping them: a fixed interval eventually
    // reads as a metronome.
    function tick(){
      timer = window.setTimeout(function(){
        if(themeActive() && !document.hidden && !reduceMotion.matches){
          var frames = visibleFrames();
          if(frames.length){
            var count = Math.random() < 0.25 ? 2 : 1;
            for(var i = 0; i < count; i++) spawnSpark(pick(frames));
          }
        }
        tick();
      }, rand(140, 420));
    }

    // Nothing spawns on a hidden tab, so a backgrounded planner is not
    // holding a timer's worth of work open.
    document.addEventListener('visibilitychange', function(){
      if(document.hidden){
        window.clearTimeout(timer);
        timer = null;
      } else if(timer === null){
        tick();
      }
    });

    tick();
  })();

  // ---- ETCHED RUNES: rune scheduler ----
  //
  // Sits next to scheduleCyberGlitchBursts and the Blazing Embers
  // spark scheduler above, and follows the same split: JS
  // decides everything random (which frame, which edge, which glyph,
  // size, color, drift, lifetime) and writes it onto the element, CSS
  // only plays it back. See the ---- RUNE MOTES ---- block in
  // style.css for .er-rune-mote and etchedrunes-rune.
  //
  // Deliberately slower and thinner on the ground than Blazing Embers'
  // sparks: that pack throws off a shower, this one lets a mark lift
  // off a carved line now and then.

  (function(){
    var FRAME_SELECTOR = '.themed-panel, .modal, .opt-card, .db-row, .access-row, .slot';
    var RUNE_COLORS = ['#ffffff', '#cfe6ff', '#79b8ff', '#3f8fe8'];
    // Fewer than the old chips: each one now covers real screen area.
    var MAX_LIVE_RUNES = 12;

    // Elder Futhark, U+16A0 to U+16F0. Written out rather than built
    // from a codepoint range because the range also holds punctuation
    // and the later Anglo-Saxon additions, and a stray interpunct
    // drifting off a panel reads as a rendering bug, not a rune.
    var RUNES = (
      'ᚠᚡᚢᚣᚤᚥᚦᚧᚨᚩᚪᚫᚬᚭᚮᚯᚰᚱᚲᚳᚴᚵᚶᚷᚸᚹᚺᚻᚼᚽᚾᚿᛀᛁᛂᛃᛄᛅᛆᛇᛈᛉᛊᛋᛌᛍᛎᛏᛐᛑᛒᛓᛔᛕᛖᛗᛘᛙᛚᛛᛜᛝᛞᛟᛠᛡᛢᛣᛤᛥᛦᛧᛨᛩᛪ'
    ).split('');

    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var liveRunes = 0;
    var timer = null;

    function rand(min, max){ return min + Math.random() * (max - min); }
    function pick(list){ return list[Math.floor(Math.random() * list.length)]; }

    function themeActive(){
      return document.documentElement.getAttribute('data-border') === 'etchedrunes';
    }

    // Runic sits in no system fallback stack, so a page where the
    // webfont failed would rain tofu boxes. document.fonts.check() is
    // not enough on its own - it answers about the declared family,
    // and browsers disagree about what to say for one that resolved to
    // a fallback - so this measures instead: draw one rune in the real
    // stack and the same rune in the fallback alone, and if the widths
    // match, nothing rune-shaped was drawn. Measured once and cached,
    // then re-measured when document.fonts finishes loading, because
    // the first motes can spawn before the webfont arrives.
    var runesReady = null;
    function measureRunes(){
      var probe = document.createElement('span');
      probe.textContent = '\u16A0\u16B1\u16C1';
      probe.style.cssText = 'position:absolute;left:-9999px;top:-9999px;'
        + 'font-size:64px;white-space:nowrap;visibility:hidden;';
      probe.style.fontFamily = 'serif';
      document.body.appendChild(probe);
      var fallbackWidth = probe.offsetWidth;
      probe.style.fontFamily = '"Noto Sans Runic", serif';
      var runicWidth = probe.offsetWidth;
      probe.remove();
      return runicWidth > 0 && runicWidth !== fallbackWidth;
    }
    function runesAvailable(){
      if(runesReady === null) runesReady = measureRunes();
      return runesReady;
    }
    // The webfont has to be asked for explicitly. A browser only
    // downloads a face that something currently rendered actually
    // uses, and nothing on the page is set in Noto Sans Runic until
    // the first mote exists - which never happens, because the check
    // above keeps failing while the font is not there. That deadlock
    // is why the effect fell back to chips forever. document.fonts.load
    // breaks it by requesting the face up front, with the glyphs it is
    // wanted for; the re-measure after it settles is what flips motes
    // over to real runes.
    if(document.fonts && typeof document.fonts.load === 'function'){
      document.fonts.load('16px "Noto Sans Runic"', '\u16A0\u16B1\u16C1')
        .then(function(){ runesReady = measureRunes(); decorateBands(); })
        .catch(function(){ runesReady = false; });
    }
    if(document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function'){
      document.fonts.ready.then(function(){ runesReady = measureRunes(); });
    }

    // Offscreen frames are skipped rather than spawned and wasted: a
    // long catalogue page holds dozens of .db-row frames nobody is
    // looking at.
    function visibleFrames(){
      var out = [];
      var nodes = document.querySelectorAll(FRAME_SELECTOR);
      for(var i = 0; i < nodes.length; i++){
        // Not on the samples drawn inside Options cards.
        if(nodes[i].closest('.opt-sample, .opt-theme-sample, .pack-tile')) continue;
        var r = nodes[i].getBoundingClientRect();
        if(r.width < 40 || r.height < 20) continue;
        if(r.bottom < 0 || r.top > window.innerHeight) continue;
        if(r.right < 0 || r.left > window.innerWidth) continue;
        out.push(r);
      }
      return out;
    }

    function spawnMote(rect){
      if(liveRunes >= MAX_LIVE_RUNES) return;

      // Any of the four edges: light catches a carved line wherever it
      // runs, unlike heat, which only leaves through the top.
      var edge = Math.floor(rand(0, 4));
      var x, y;
      if(edge === 0){ x = rect.left + rand(2, rect.width - 2); y = rect.top; }
      else if(edge === 1){ x = rect.left + rand(2, rect.width - 2); y = rect.bottom; }
      else if(edge === 2){ x = rect.left; y = rect.top + rand(2, rect.height - 2); }
      else { x = rect.right; y = rect.top + rand(2, rect.height - 2); }

      var withRunes = runesAvailable();
      var color = pick(RUNE_COLORS);
      var mote = document.createElement('div');
      mote.style.left = x + 'px';
      mote.style.top = y + 'px';
      mote.style.color = color;

      if(withRunes){
        // Bigger than a spark on purpose: this is a letter, and a
        // glyph has to be readable as a specific rune or it is just a
        // speck. Below ~20px the strokes of the denser runes merge.
        var size = rand(22, 38);
        mote.className = 'er-rune-mote';
        mote.textContent = pick(RUNES);
        mote.style.fontSize = size + 'px';
        mote.style.textShadow = '0 0 ' + (size * 0.45) + 'px ' + color;
        // Nudged up and left by half a glyph so the rune sits ON the
        // edge it came from rather than hanging off it.
        mote.style.marginLeft = (-size / 2) + 'px';
        mote.style.marginTop = (-size / 2) + 'px';
      } else {
        // Bigger than the old 2-4px: if the font never arrives this is
        // the whole effect, and at three pixels it read as dust.
        var chip = rand(4, 7);
        mote.className = 'er-glint';
        mote.style.width = chip + 'px';
        mote.style.height = chip + 'px';
        mote.style.background = color;
        mote.style.boxShadow = '0 0 ' + (chip * 3) + 'px ' + pick(RUNE_COLORS);
      }

      // Drifts away from the edge it came off, so a mote reads as
      // lifting from the frame rather than crossing it.
      // A bigger glyph needs a longer path, or it looks like it barely
      // moved before going out.
      var away = withRunes ? rand(26, 70) : rand(14, 44);
      var along = withRunes ? rand(-24, 24) : rand(-16, 16);
      var dx = edge === 2 ? -away : (edge === 3 ? away : along);
      var dy = edge === 0 ? -away : (edge === 1 ? away : along);
      mote.style.setProperty(withRunes ? '--er-rune-end' : '--er-glint-end',
        'translate(' + dx + 'px, ' + dy + 'px)');
      mote.style.animation = (withRunes ? 'etchedrunes-rune ' : 'etchedrunes-glint ')
        + rand(2.2, 4.2) + 's ease-out 1';

      liveRunes++;
      mote.addEventListener('animationend', function(){
        liveRunes--;
        mote.remove();
      });
      document.body.appendChild(mote);
    }

    // ---- RUNE BANDS ----
    // The inscription running inside the top and bottom of the bigger
    // frames: the top band travels left, the bottom one right. See the
    // ---- RUNE BANDS ---- block in style.css for the look.
    //
    // Built and moved here rather than by a CSS marquee because a
    // keyframed marquee has to loop, and a loop means the same string
    // of runes comes round again every cycle - which is exactly what
    // a reader eventually notices. This scrolls a chunked track by
    // hand instead: a chunk that has fully left the view is removed
    // and a freshly rolled one is appended at the far end, so the
    // sequence is endless and never repeats.
    var BAND_SELECTOR = '.themed-panel, .modal';
    // Small frames are skipped: a line of runes inside a 40px row is
    // not an inscription, it is noise behind the text.
    var BAND_MIN_WIDTH = 260;
    var BAND_MIN_HEIGHT = 90;
    // Glyphs per chunk. Chunks, not single characters, because every
    // recycle costs a layout read (offsetWidth) and doing that once
    // per character would mean one per frame at speed.
    var BAND_CHUNK = 6;
    var bands = [];
    var ticking = false;
    var lastFrameTime = 0;

    function runeString(count){
      var out = '';
      for(var i = 0; i < count; i++) out += pick(RUNES);
      return out;
    }

    function makeChunk(){
      var chunk = document.createElement('span');
      chunk.textContent = runeString(BAND_CHUNK);
      return chunk;
    }

    function buildBand(frame, position){
      var band = document.createElement('div');
      band.className = 'er-rune-band er-rune-band-' + position;
      var track = document.createElement('span');
      track.className = 'er-rune-track';
      band.appendChild(track);

      var state = {
        el: band,
        track: track,
        frame: frame,
        // Left for the top band, right for the bottom one, so a panel
        // reads as a slab whose inscription is turning rather than two
        // strips sliding the same way.
        dir: position === 'top' ? -1 : 1,
        // Own speed per band, so two panels side by side never scroll
        // in step. Slow: this is a surface, not a ticker tape.
        speed: rand(9, 17),
        offset: 0
      };
      bands.push(state);
      return band;
    }

    // Keeps the band's window covered in the direction it is heading
    // and drops whatever has passed out the other side. The track is
    // laid out from x = offset to x = offset + scrollWidth, and the
    // visible window is 0 to width, so "covered" means offset <= 0 and
    // offset + scrollWidth >= width. SLACK keeps a chunk in hand on
    // each side so a glyph is never half-drawn at an edge.
    var BAND_SLACK = 48;
    function refillBand(state){
      var width = state.el.clientWidth;
      if(!width) return;
      var track = state.track;
      var guard = 0;

      // Right edge: append until the track reaches past the window.
      while(track.scrollWidth + state.offset < width + BAND_SLACK && guard++ < 40){
        track.appendChild(makeChunk());
      }
      // Left edge: only a band travelling right opens a gap here.
      // Prepending shifts every glyph along, so the offset is pulled
      // back by the new chunk's width to keep them visually still.
      while(state.offset > -BAND_SLACK && guard++ < 80){
        var head = makeChunk();
        track.insertBefore(head, track.firstChild);
        state.offset -= head.offsetWidth;
      }
      // Shed what has left the view: the front for a band travelling
      // left, the tail for one travelling right.
      while(track.firstChild && guard++ < 120){
        var fw = track.firstChild.offsetWidth;
        if(state.offset + fw > -BAND_SLACK) break;
        state.offset += fw;
        track.removeChild(track.firstChild);
      }
      while(track.lastChild && guard++ < 160){
        var lw = track.lastChild.offsetWidth;
        if(track.scrollWidth + state.offset - lw < width + BAND_SLACK) break;
        track.removeChild(track.lastChild);
      }
    }

    function tickBands(now){
      ticking = false;
      var delta = lastFrameTime ? Math.min((now - lastFrameTime) / 1000, 0.1) : 0;
      lastFrameTime = now;

      // Border switched away in Options: keep the bands (CSS hides them)
      // but stop spending frames on them. decorateBands restarts the
      // ticker on its next sweep once the theme is back.
      if(!themeActive()){
        lastFrameTime = 0;
        return;
      }

      var alive = [];
      for(var i = 0; i < bands.length; i++){
        var state = bands[i];
        // A band whose panel was rebuilt through innerHTML is detached
        // and would otherwise be animated forever.
        if(!state.el.isConnected){ continue; }
        alive.push(state);
        var r = state.frame.getBoundingClientRect();
        // Offscreen panels are not animated. A long catalogue page can
        // hold dozens of them.
        if(r.bottom < 0 || r.top > window.innerHeight) continue;
        state.offset += state.dir * state.speed * delta;
        refillBand(state);
        state.track.style.transform = 'translateX(' + state.offset + 'px)';
      }
      bands = alive;
      if(bands.length) startBandTicker();
    }

    function startBandTicker(){
      if(ticking || document.hidden || reduceMotion.matches) return;
      ticking = true;
      window.requestAnimationFrame(tickBands);
    }

    function decorateBands(){
      if(!themeActive() || reduceMotion.matches || !runesAvailable()) return;
      var nodes = document.querySelectorAll(BAND_SELECTOR);
      for(var i = 0; i < nodes.length; i++){
        var frame = nodes[i];
        if(frame.hasAttribute('data-er-band')) continue;
        if(frame.offsetWidth < BAND_MIN_WIDTH || frame.offsetHeight < BAND_MIN_HEIGHT) continue;
        // Scrolling frames are skipped: the catalogue lists and "Items in
        // your build" are .themed-panel scroll containers. A band placed
        // inside one is positioned against the scrolled content, not the
        // frame, so it cut through the list rows and then scrolled away
        // with them. Checked by overflow style, not by current height,
        // because a list that fits today scrolls as soon as it grows.
        var overflowY = getComputedStyle(frame).overflowY;
        if(overflowY === 'auto' || overflowY === 'scroll') continue;
        frame.setAttribute('data-er-band', '');
        frame.appendChild(buildBand(frame, 'top'));
        frame.appendChild(buildBand(frame, 'bottom'));
      }
      startBandTicker();
    }

    // Panels are rebuilt through innerHTML all over this app (community
    // builds, the catalogue, battle sims), which throws the bands away
    // and takes the marker attribute with them, so a periodic sweep is
    // what keeps them there. Cheap: it only looks at frames that do not
    // already carry the marker.
    function watchBands(){
      decorateBands();
      window.setInterval(function(){
        if(!document.hidden) decorateBands();
      }, 2000);
    }
    if(document.readyState === 'loading'){
      document.addEventListener('DOMContentLoaded', watchBands);
    } else {
      watchBands();
    }

    // Irregular gaps, for the same reason Cyber Glitch schedules its
    // bursts instead of looping them: a fixed interval eventually
    // reads as a metronome. Runes are bigger and stay longer than
    // sparks, so they come less often.
    function tick(){
      timer = window.setTimeout(function(){
        if(themeActive() && !document.hidden && !reduceMotion.matches){
          var frames = visibleFrames();
          if(frames.length) spawnMote(pick(frames));
        }
        tick();
      }, rand(550, 1500));
    }

    // Nothing spawns on a hidden tab, so a backgrounded planner is not
    // holding a timer's worth of work open.
    document.addEventListener('visibilitychange', function(){
      if(document.hidden){
        window.clearTimeout(timer);
        timer = null;
      } else if(timer === null){
        tick();
        lastFrameTime = 0;
        startBandTicker();
      }
    });

    tick();
  })();

  // ---- STORMCALLER / MIDAS HOARD / HOLO FOIL / GLACIAL SHATTER ----
  //
  // Same split as the Cyber Glitch, Blazing Embers and Etched Runes
  // schedulers above: JS decides everything random (target, path,
  // timing) and plays it; the look lives in style.css under each
  // bundle's block. Differences from those three:
  //
  //   - effects are played with the Web Animations API, so a strike
  //     or a jolt never has to be added to a frame's own CSS
  //     animation list (whose per-nth delays would shift it);
  //   - while a modal is open only frames inside it are targets, so
  //     nothing lands on the dimmed page behind it;
  //   - spin-strip cards are never targets (they move).
  //
  // Nothing runs under reduced motion, on a hidden tab, or unless the
  // viewer's own border is the bundle's.
  (function(){
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var root = document.documentElement;
    var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function rand(min, max){ return min + Math.random() * (max - min); }
    function pick(list){ return list[Math.floor(Math.random() * list.length)]; }
    function active(key){
      return root.getAttribute('data-border') === key && !document.hidden && !reduceMotion.matches;
    }

    // Frames the player can actually see right now.
    function visibleFrames(selector){
      var overlays = document.querySelectorAll('.modal-overlay.open');
      var scope = overlays.length ? overlays[overlays.length - 1] : document;
      var vw = window.innerWidth, vh = window.innerHeight, out = [];
      var nodes = scope.querySelectorAll(selector);
      for(var i = 0; i < nodes.length; i++){
        var el = nodes[i];
        if(el.classList.contains('spin-card') || el.closest('.opt-sample, .opt-theme-sample, .pack-tile')) continue;
        var r = el.getBoundingClientRect();
        if(r.width < 24 || r.height < 24) continue;
        if(r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
        out.push({ el: el, r: r });
      }
      return out;
    }

    // A random point on a rect's edge and the outward normal there.
    function edgePoint(r){
      var e = Math.floor(Math.random() * 4);
      if(e === 0) return { x: rand(r.left, r.right), y: r.top, nx: 0, ny: -1, edge: e };
      if(e === 1) return { x: r.right, y: rand(r.top, r.bottom), nx: 1, ny: 0, edge: e };
      if(e === 2) return { x: rand(r.left, r.right), y: r.bottom, nx: 0, ny: 1, edge: e };
      return { x: r.left, y: rand(r.top, r.bottom), nx: -1, ny: 0, edge: e };
    }

    function svgPath(parent, d, cls, width){
      var p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      if(cls) p.setAttribute('class', cls);
      p.setAttribute('stroke-width', width);
      parent.appendChild(p);
      return p;
    }
    function toD(pts){
      return 'M' + pts.map(function(p){ return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('L');
    }
    // Draws a stroke in over `ms`, like something travelling along it.
    function drawIn(p, ms, delay){
      var L = p.getTotalLength();
      p.style.strokeDasharray = L;
      p.style.strokeDashoffset = L;
      p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }],
        { duration: ms, delay: delay || 0, easing: 'ease-out', fill: 'forwards' });
    }
    // Each bundle loop: runs every `gap()` ms, only while active.
    function loop(key, gap, fn){
      (function next(){
        window.setTimeout(function(){
          if(active(key)) fn();
          next();
        }, gap());
      })();
    }
    // Calls fn(on) whenever the border (or reduced motion) switches.
    function onBundleChange(key, fn){
      var was = null;
      function check(){
        var on = root.getAttribute('data-border') === key && !reduceMotion.matches;
        if(on !== was){ was = on; fn(on); }
      }
      new MutationObserver(check).observe(root, { attributes: true, attributeFilter: ['data-border'] });
      if(reduceMotion.addEventListener) reduceMotion.addEventListener('change', check);
      check();
    }

    // ================= STORMCALLER =================
    (function(){
      var KEY = 'stormcaller';
      var BOLT_TARGETS = '.themed-panel, .modal, .app-banner';
      var CRACKLE_TARGETS = '.themed-panel, .modal, .app-banner, .slot, .opt-card, .db-row, .access-row';
      // Two pulses per bolt; at least 2 s between scheduled bolts and
      // 1 s between any two keeps every second under 3 flashes.
      var MIN_GAP_MS = 1000;
      var lastStrike = 0;
      var svg = null, sky = null;

      function layers(){
        if(svg) return;
        svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'sc-bolts');
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML = '<defs><filter id="sc-blur" x="-50%" y="-50%" width="200%" height="200%">' +
          '<feGaussianBlur stdDeviation="3.5"/></filter></defs>';
        sky = document.createElement('div');
        sky.className = 'sc-sky';
        sky.setAttribute('aria-hidden', 'true');
        document.body.appendChild(sky);
        document.body.appendChild(svg);
      }

      // Midpoint displacement: split every segment, push the midpoint
      // sideways, halve the push each pass. Lightning is self-similar
      // the same way, which is why this reads as lightning.
      function jagged(ax, ay, bx, by, passes, rough){
        var pts = [[ax, ay], [bx, by]];
        var d = Math.hypot(bx - ax, by - ay) * rough;
        for(var i = 0; i < passes; i++){
          var next = [pts[0]];
          for(var j = 0; j < pts.length - 1; j++){
            var p = pts[j], q = pts[j + 1];
            var dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1, off = rand(-d, d);
            next.push([(p[0] + q[0]) / 2 - dy / len * off, (p[1] + q[1]) / 2 + dx / len * off], q);
          }
          pts = next;
          d *= 0.52;
        }
        return pts;
      }

      function channel(g, pts, scale){
        var d = toD(pts);
        svgPath(g, d, 'sc-glow', 9 * scale);
        drawIn(svgPath(g, d, 'sc-mid', 2.6 * scale), 80);
        drawIn(svgPath(g, d, 'sc-core', 1.1 * scale), 80);
      }

      function bolt(ax, ay, bx, by, branchy){
        var g = document.createElementNS(SVG_NS, 'g');
        svg.appendChild(g);
        var main = jagged(ax, ay, bx, by, 7, 0.16);
        channel(g, main, 1);
        var n = Math.round(branchy ? rand(2, 5) : rand(0, 2));
        for(var b = 0; b < n; b++){
          var i = Math.floor(rand(0.15, 0.7) * main.length);
          var p = main[i], q = main[Math.min(i + 4, main.length - 1)];
          var ang = Math.atan2(q[1] - p[1], q[0] - p[0]) + (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.9);
          var len = Math.hypot(bx - p[0], by - p[1]) * rand(0.18, 0.42);
          channel(g, jagged(p[0], p[1], p[0] + Math.cos(ang) * len, p[1] + Math.sin(ang) * len, 5, 0.2), 0.5);
        }
        g.animate([
          { opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 0.18, offset: 0.22 },
          { opacity: 1, offset: 0.32 }, { opacity: 0.8, offset: 0.46 }, { opacity: 0 }
        ], { duration: 560, easing: 'linear' }).onfinish = function(){ g.remove(); };
      }

      function jolt(el){
        var s = 2;
        el.animate([
          { transform: 'translate(0,0)', filter: 'brightness(1)' },
          { transform: 'translate(' + s + 'px,' + (-s / 2) + 'px)', filter: 'brightness(1.6) saturate(0.85)',
            boxShadow: '0 0 34px 8px rgba(125,249,255,0.7)', offset: 0.08 },
          { transform: 'translate(' + (-s) + 'px,' + (s / 2) + 'px)', offset: 0.2 },
          { transform: 'translate(' + (s * 0.6) + 'px,0)', filter: 'brightness(1.2)', offset: 0.34 },
          { transform: 'translate(' + (-s * 0.3) + 'px,0)', offset: 0.5 },
          { transform: 'translate(0,0)', filter: 'brightness(1)' }
        ], { duration: 540, easing: 'ease-out' });
      }

      function skyFlash(x, y){
        sky.style.setProperty('--sx', x + 'px');
        sky.style.setProperty('--sy', y + 'px');
        sky.animate([
          { opacity: 0 }, { opacity: 0.9, offset: 0.06 }, { opacity: 0.2, offset: 0.22 },
          { opacity: 0.7, offset: 0.32 }, { opacity: 0 }
        ], { duration: 640, easing: 'ease-out' });
      }

      // A point on the side of r that faces (tx, ty), off the corners.
      function facingPoint(r, tx, ty){
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var nx = (tx - cx) / (r.width / 2), ny = (ty - cy) / (r.height / 2);
        if(Math.abs(nx) > Math.abs(ny)){
          return [nx > 0 ? r.right : r.left, rand(r.top + r.height * 0.2, r.bottom - r.height * 0.2)];
        }
        return [rand(r.left + r.width * 0.2, r.right - r.width * 0.2), ny > 0 ? r.bottom : r.top];
      }

      function strike(){
        var now = performance.now();
        if(now - lastStrike < MIN_GAP_MS) return;
        var targets = visibleFrames(BOLT_TARGETS);
        if(!targets.length) return;
        lastStrike = now;
        layers();
        // Panel to panel only when far enough apart to read as an arc,
        // not a spark across a 16 px grid gap.
        if(targets.length > 1 && Math.random() < 0.45){
          for(var tries = 0; tries < 8; tries++){
            var A = pick(targets), B = pick(targets);
            if(A === B || A.el.contains(B.el) || B.el.contains(A.el)) continue;
            var ca = [A.r.left + A.r.width / 2, A.r.top + A.r.height / 2];
            var cb = [B.r.left + B.r.width / 2, B.r.top + B.r.height / 2];
            var pa = facingPoint(A.r, cb[0], cb[1]), pb = facingPoint(B.r, ca[0], ca[1]);
            var dist = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
            if(dist < 110 || dist > 900) continue;
            bolt(pa[0], pa[1], pb[0], pb[1], false);
            jolt(A.el); jolt(B.el);
            skyFlash((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2);
            return;
          }
        }
        var hittable = targets.filter(function(t){ return t.r.top > 70; });
        var T = hittable.length ? pick(hittable) : pick(targets);
        var hx = rand(T.r.left + T.r.width * 0.15, T.r.right - T.r.width * 0.15);
        var hy = Math.max(T.r.top, 30);
        var sx = hx + rand(-180, 180);
        bolt(sx, -12, hx, hy, true);
        jolt(T.el);
        skyFlash(sx, 0);
      }

      // A tiny arc hugging one edge, ~170 ms.
      function crackle(el){
        layers();
        var r = el.getBoundingClientRect();
        var len = rand(14, 34), p, q, out;
        var e = Math.floor(Math.random() * 4);
        if(e === 0){ p = [rand(r.left, r.right - len), r.top]; q = [p[0] + len, r.top]; out = [0, -1]; }
        else if(e === 1){ p = [r.right, rand(r.top, r.bottom - len)]; q = [r.right, p[1] + len]; out = [1, 0]; }
        else if(e === 2){ p = [rand(r.left, r.right - len), r.bottom]; q = [p[0] + len, r.bottom]; out = [0, 1]; }
        else { p = [r.left, rand(r.top, r.bottom - len)]; q = [r.left, p[1] + len]; out = [-1, 0]; }
        var pts = jagged(p[0], p[1], q[0], q[1], 3, 0.35).map(function(pt, i, all){
          var bow = Math.sin(Math.PI * i / (all.length - 1)) * rand(2, 7);
          return [pt[0] + out[0] * bow, pt[1] + out[1] * bow];
        });
        var g = document.createElementNS(SVG_NS, 'g');
        var d = toD(pts);
        svgPath(g, d, 'sc-glow', 4);
        svgPath(g, d, 'sc-core', 1);
        svg.appendChild(g);
        g.animate([{ opacity: 1 }, { opacity: 0.3, offset: 0.4 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }],
          { duration: 170, easing: 'linear' }).onfinish = function(){ g.remove(); };
      }

      loop(KEY, function(){ return rand(3000, 7000); }, strike);
      loop(KEY, function(){ return rand(330, 980); }, function(){
        var list = visibleFrames(CRACKLE_TARGETS);
        if(list.length) crackle(pick(list).el);
      });

      // Hover sparks the thing under the pointer (answers the player).
      var lastHover = new WeakMap();
      document.addEventListener('pointerover', function(e){
        if(!active(KEY) || !e.target.closest) return;
        var el = e.target.closest(CRACKLE_TARGETS);
        if(!el || el.classList.contains('spin-card')) return;
        var t = performance.now();
        if(t - (lastHover.get(el) || 0) < 300) return;
        lastHover.set(el, t);
        crackle(el);
      });
    })();

    // ================= MIDAS HOARD =================
    (function(){
      var KEY = 'midashoard';
      var FRAMES = '.themed-panel, .modal, .app-banner';
      var GLINT_TARGETS = '.themed-panel, .modal, .app-banner, .slot, .opt-card, .db-row, .access-row';
      var MAX_COINS = 60;
      var COINS_PER_SHOWER = 10;
      var alive = 0, showers = 0;

      // One coin on a real parabola, sampled into keyframes: the
      // animation timeline is the physics, no per-frame JS.
      function coin(x0, y0, vx, vy, drop){
        if(alive >= MAX_COINS) return;
        var g = 1500, size = rand(12, 19);
        var T = (vy + Math.sqrt(vy * vy + 2 * g * drop)) / g;
        var frames = [], N = 14;
        for(var i = 0; i <= N; i++){
          var t = T * i / N;
          frames.push({
            transform: 'translate(' + (x0 + vx * t - size / 2).toFixed(1) + 'px,' + (y0 - vy * t + g * t * t / 2 - size / 2).toFixed(1) + 'px)',
            opacity: i > N * 0.8 ? (N - i) / (N * 0.2) : 1
          });
        }
        var fly = document.createElement('div');
        fly.className = 'mh-coin-fly';
        fly.setAttribute('aria-hidden', 'true');
        var c = document.createElement('span');
        c.className = 'mh-coin';
        c.style.setProperty('--mh-size', size.toFixed(0) + 'px');
        c.style.setProperty('--mh-flip', rand(0.35, 0.8).toFixed(2) + 's');
        fly.appendChild(c);
        document.body.appendChild(fly);
        alive++;
        fly.animate(frames, { duration: T * 1000, easing: 'linear' }).onfinish = function(){
          fly.remove();
          alive--;
        };
      }

      function shower(r, n, strong){
        for(var i = 0; i < n; i++){
          window.setTimeout(function(){
            var x = rand(r.left + r.width * 0.15, r.right - r.width * 0.15);
            coin(x, r.top, rand(-170, 170), rand(strong ? 520 : 340, strong ? 820 : 560), r.height + rand(120, 320));
          }, i * rand(18, 45));
        }
      }

      function star(x, y, scale){
        var s = document.createElement('span');
        s.className = 'mh-star';
        s.setAttribute('aria-hidden', 'true');
        document.body.appendChild(s);
        var k = scale || rand(0.7, 1.4);
        var at = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) ';
        s.animate([
          { transform: at + 'scale(0) rotate(0deg)', opacity: 0 },
          { transform: at + 'scale(' + k + ') rotate(45deg)', opacity: 1, offset: 0.4 },
          { transform: at + 'scale(0) rotate(90deg)', opacity: 0 }
        ], { duration: 520, easing: 'ease-out' }).onfinish = function(){ s.remove(); };
      }

      // The Legendary drop: a column of light onto a panel, a big
      // shower and a ring of glints. A gentle ramp, no strobe.
      function legendary(T){
        var r = T.r, w = Math.min(280, r.width * 0.6);
        var beam = document.createElement('div');
        beam.className = 'mh-beam';
        beam.setAttribute('aria-hidden', 'true');
        beam.style.left = (r.left + r.width / 2 - w / 2) + 'px';
        beam.style.width = w + 'px';
        beam.style.height = (r.top + r.height * 0.55) + 'px';
        document.body.appendChild(beam);
        beam.animate([
          { transform: 'scaleX(0.05) scaleY(0.3)', opacity: 0 },
          { transform: 'scaleX(1) scaleY(1)', opacity: 1, offset: 0.18 },
          { transform: 'scaleX(0.85) scaleY(1)', opacity: 0.8, offset: 0.6 },
          { transform: 'scaleX(0.2) scaleY(1)', opacity: 0 }
        ], { duration: 1500, easing: 'ease-out' }).onfinish = function(){ beam.remove(); };
        T.el.animate([
          { filter: 'brightness(1)' },
          { filter: 'brightness(1.35)', boxShadow: '0 0 46px 10px rgba(255,210,90,0.6)', offset: 0.15 },
          { filter: 'brightness(1)' }
        ], { duration: 1400, easing: 'ease-out' });
        window.setTimeout(function(){ shower(r, Math.round(COINS_PER_SHOWER * 1.8), true); }, 180);
        for(var i = 0; i < 8; i++){
          window.setTimeout(function(){ var p = edgePoint(r); star(p.x, p.y, rand(1, 1.8)); }, 150 + i * 70);
        }
      }

      loop(KEY, function(){ return rand(4200, 7800); }, function(){
        var list = visibleFrames(FRAMES);
        if(!list.length) return;
        showers++;
        // Every fourth shower is a Legendary drop, on a panel with room
        // above it for the beam.
        if(showers % 4 === 0){
          var roomy = list.filter(function(t){ return t.r.top > 60; });
          if(roomy.length){ legendary(pick(roomy)); return; }
        }
        shower(pick(list).r, COINS_PER_SHOWER, false);
      });
      loop(KEY, function(){ return rand(350, 1050); }, function(){
        var list = visibleFrames(GLINT_TARGETS);
        if(list.length){ var p = edgePoint(pick(list).r); star(p.x, p.y); }
      });

      var lastHover = new WeakMap();
      document.addEventListener('pointerover', function(e){
        if(!active(KEY) || !e.target.closest) return;
        var el = e.target.closest(GLINT_TARGETS);
        if(!el || el.classList.contains('spin-card')) return;
        var t = performance.now();
        if(t - (lastHover.get(el) || 0) < 350) return;
        lastHover.set(el, t);
        var p = edgePoint(el.getBoundingClientRect());
        star(p.x, p.y, 1.3);
      });
    })();

    // ================= HOLO FOIL =================
    (function(){
      var KEY = 'holofoil';
      var FOIL = '.themed-panel, .modal, .opt-card, .db-row, .access-row';
      var GLITTER_TARGETS = '.themed-panel, .modal, .opt-card';
      var COLORS = ['#ffffff', '#ffd1f1', '#c9fbff', '#fff1c2', '#e0d4ff'];
      var fine = window.matchMedia('(hover: hover) and (pointer: fine)');
      var pointer = null, dirty = true, lastDrift = 0;
      var touched = new Set();
      var tilted = null;

      window.addEventListener('pointermove', function(e){
        if(e.pointerType === 'mouse' || e.pointerType === 'pen'){
          pointer = { x: e.clientX, y: e.clientY };
          dirty = true;
        }
      }, { passive: true });
      window.addEventListener('scroll', function(){ dirty = true; }, { passive: true, capture: true });

      // The light: the pointer, or (no pointer seen, e.g. phones) a
      // point that follows scroll and drifts slowly, so the foil still
      // moves as the page does. Written once per animation frame and
      // only when something moved, onto the frames on screen.
      // Runs only while the bundle is on (onBundleChange below starts
      // and stops it); it used to spin at the display's frame rate on
      // every page whatever the theme.
      var rafId = 0;
      function frame(t){
        rafId = window.requestAnimationFrame(frame);
        if(!active(KEY)) return;
        var drifting = !pointer;
        if(!dirty && !(drifting && t - lastDrift > 90)) return;
        dirty = false;
        lastDrift = t;
        var vw = window.innerWidth, vh = window.innerHeight;
        var drift = Math.sin(t / 2600) * 0.5 + 0.5;
        var lx = pointer ? pointer.x : vw * (0.2 + 0.6 * drift);
        var ly = pointer ? pointer.y : (window.scrollY * 0.6) % (vh * 2) - vh * 0.5;
        visibleFrames(FOIL).forEach(function(o){
          var r = o.r, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          var ang = Math.atan2(ly - cy, lx - cx) * 180 / Math.PI + 90;
          o.el.style.setProperty('--hf-angle', ang.toFixed(1) + 'deg');
          o.el.style.setProperty('--hf-x', Math.max(0, Math.min(100, (lx - r.left) / r.width * 100)).toFixed(1) + '%');
          o.el.style.setProperty('--hf-y', Math.max(0, Math.min(100, (ly - r.top) / r.height * 100)).toFixed(1) + '%');
          touched.add(o.el);
        });
        root.style.setProperty('--hf-shift', (lx / vw * 100).toFixed(1));
      }

      function untilt(){
        if(!tilted) return;
        tilted.style.transform = '';
        tilted.style.transition = '';
        tilted = null;
      }

      // Leaving the bundle puts every frame back on the fixed look.
      onBundleChange(KEY, function(on){
        if(on){
          dirty = true;
          if(!rafId) rafId = window.requestAnimationFrame(frame);
          return;
        }
        if(rafId){ window.cancelAnimationFrame(rafId); rafId = 0; }
        untilt();
        touched.forEach(function(el){
          el.style.removeProperty('--hf-angle');
          el.style.removeProperty('--hf-x');
          el.style.removeProperty('--hf-y');
        });
        touched.clear();
        root.style.removeProperty('--hf-shift');
      });

      loop(KEY, function(){ return rand(190, 570); }, function(){
        var list = visibleFrames(GLITTER_TARGETS);
        if(!list.length) return;
        var r = pick(list).r;
        var x = rand(r.left + 6, r.right - 6), y = rand(r.top + 6, r.bottom - 6);
        var s = document.createElement('span');
        s.className = 'hf-glitter';
        s.setAttribute('aria-hidden', 'true');
        s.style.setProperty('--hf-c', pick(COLORS));
        document.body.appendChild(s);
        var k = rand(0.6, 1.5), at = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) ';
        s.animate([
          { transform: at + 'scale(0)', opacity: 0 },
          { transform: at + 'scale(' + k + ') rotate(20deg)', opacity: 1, offset: 0.35 },
          { transform: at + 'scale(0) rotate(40deg)', opacity: 0 }
        ], { duration: rand(420, 700), easing: 'ease-out' }).onfinish = function(){ s.remove(); };
      });

      // Tilt: the hovered panel leans toward the pointer like a card
      // turned to catch the light. Mouse only; never on a panel that
      // already has a transform of its own, or one too tall to tilt
      // without its far edge swinging a long way.
      document.addEventListener('pointermove', function(e){
        if(!fine.matches || !active(KEY) || !e.target.closest){ untilt(); return; }
        var el = e.target.closest('.themed-panel, .modal');
        if(el !== tilted) untilt();
        if(!el || el.classList.contains('spin-card')) return;
        var r = el.getBoundingClientRect();
        if(r.height > 520) return;
        if(el !== tilted){
          if(getComputedStyle(el).transform !== 'none') return;
          el.style.transition = 'transform 0.18s ease-out';
        }
        var nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = 'perspective(900px) rotateX(' + (-ny * 6).toFixed(2) + 'deg) rotateY(' + (nx * 6).toFixed(2) + 'deg)';
        tilted = el;
      }, { passive: true });
      document.addEventListener('pointerleave', untilt);
    })();

    // ================= GLACIAL SHATTER =================
    (function(){
      var KEY = 'glacialshatter';
      // Not the banner: in the redesigned header it is the bare wordmark
      // with no panel behind it, so frost there sat on the letters.
      var FRAMES = '.themed-panel, .modal';
      var FROST_TARGETS = '.themed-panel, .modal, .opt-card';
      var MAX_FROST = 6;
      var SNOWFLAKES = 40;
      var frosts = [];
      var lastCrack = 0;
      var snow = null;

      // Frost and cracks are drawn inside their frame so they scroll
      // with it. A frame that scrolls inside is left alone (the layer
      // would scroll with its content), and so is one that is not
      // laid out normally.
      function canHost(el){
        var cs = getComputedStyle(el);
        return !/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && cs.display !== 'contents';
      }
      function layerFor(el, cls){
        var svg = el.querySelector(':scope > svg.' + cls);
        if(svg) return svg;
        if(getComputedStyle(el).position === 'static') el.style.position = 'relative';
        el.style.isolation = 'isolate';
        svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('class', 'gs-layer ' + cls);
        svg.setAttribute('aria-hidden', 'true');
        el.appendChild(svg);
        return svg;
      }
      // An empty layer goes, so nothing extra sits in the frame for
      // longer than its frost or crack is visible.
      function tidy(g){
        var svg = g.parentNode;
        g.remove();
        if(svg && !svg.childNodes.length) svg.remove();
      }

      // A dendrite: a main arm with side arms at 60 degrees, each
      // smaller, alternating sides - the way frost branches (hexagonal
      // ice), which is why it reads as frost and not as twigs.
      function dendrite(x, y, ang, len, depth, delay, out){
        var ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
        out.push({ d: 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'L' + ex.toFixed(1) + ' ' + ey.toFixed(1),
          w: 0.4 + depth * 0.35, delay: delay, dur: len * 22 });
        if(depth === 0) return;
        var steps = depth + 1;
        for(var i = 1; i <= steps; i++){
          var f = i / (steps + 1);
          dendrite(x + Math.cos(ang) * len * f, y + Math.sin(ang) * len * f,
            ang + (i % 2 ? 1 : -1) * (Math.PI / 3), len * (0.55 - f * 0.25), depth - 1, delay + len * f * 22, out);
        }
      }

      function growFrost(el){
        if(!canHost(el)) return;
        var corner = Math.floor(Math.random() * 4);
        if(frosts.some(function(f){ return f.el === el && f.corner === corner; })) return;
        var r = el.getBoundingClientRect();
        var W = r.width, H = r.height;
        var cx = corner % 3 === 0 ? 2 : W - 2, cy = corner < 2 ? 2 : H - 2;
        var sx = cx < W / 2 ? 1 : -1, sy = cy < H / 2 ? 1 : -1;
        var S = Math.min(rand(60, 110), W * 0.35, H * 0.55);
        var g = document.createElementNS(SVG_NS, 'g');
        layerFor(el, 'gs-frost').appendChild(g);
        var segs = [];
        dendrite(cx, cy + sy * 2, sx > 0 ? 0 : Math.PI, S, 3, 0, segs);
        dendrite(cx + sx * 2, cy, sy > 0 ? Math.PI / 2 : -Math.PI / 2, S * 0.8, 3, 120, segs);
        dendrite(cx, cy, Math.atan2(sy, sx), S * 0.4, 2, 250, segs);
        segs.forEach(function(s){ drawIn(svgPath(g, s.d, null, s.w), Math.max(200, s.dur), s.delay); });
        var rec = { el: el, corner: corner };
        frosts.push(rec);
        var hold = 2600 + rand(5000, 9000);
        g.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }],
          { duration: hold + 1800, easing: 'ease-in' }).onfinish = function(){
          tidy(g);
          frosts.splice(frosts.indexOf(rec), 1);
        };
      }

      // A fracture, not a bolt: straight runs that change direction
      // only a little at each kink, fanning out from one impact point,
      // with short straight rings joining neighbouring rays - the
      // spider-web pattern ice and glass break in.
      function pointAlong(pts, f){
        var segs = [], total = 0, i;
        for(i = 1; i < pts.length; i++){
          var l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          segs.push(l);
          total += l;
        }
        var want = Math.min(1, f) * total;
        for(i = 0; i < segs.length; i++){
          if(want <= segs[i]){
            var t = want / segs[i];
            return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
          }
          want -= segs[i];
        }
        return pts[pts.length - 1];
      }
      function fracture(ix, iy, inward, reach, full){
        var n = Math.round(full ? rand(6, 8) : rand(4, 6));
        var spread = full ? Math.PI * 2 : rand(1.9, 2.5);
        var rays = [];
        for(var i = 0; i < n; i++){
          var a = inward - spread / 2 + spread * (i + rand(0.2, 0.8)) / n;
          var pts = [[ix, iy]], x = ix, y = iy, left = reach * rand(0.6, 1);
          var kinks = Math.round(rand(2, 4));
          for(var k = 0; k < kinks; k++){
            var seg = left * (k === kinks - 1 ? 1 : rand(0.3, 0.55));
            a += rand(-0.22, 0.22);
            x += Math.cos(a) * seg;
            y += Math.sin(a) * seg;
            pts.push([x, y]);
            left -= seg;
          }
          rays.push(pts);
        }
        var rings = [];
        [0.35, 0.7].forEach(function(f){
          for(var i = 0; i < (full ? n : n - 1); i++){
            if(Math.random() < 0.35) continue; // broken rings look real
            rings.push([pointAlong(rays[i], f * rand(0.85, 1.15)), pointAlong(rays[(i + 1) % n], f * rand(0.85, 1.15))]);
          }
        });
        // From an edge, one short spur back where the edge chipped.
        if(!full){
          var back = inward + Math.PI + rand(-0.5, 0.5), bl = rand(6, 12);
          rays.push([[ix, iy], [ix + Math.cos(back) * bl, iy + Math.sin(back) * bl]]);
        }
        return { rays: rays, rings: rings };
      }

      function shards(x, y, nx, ny, n){
        for(var i = 0; i < n; i++){
          var s = document.createElement('span');
          s.className = 'gs-shard';
          s.setAttribute('aria-hidden', 'true');
          s.style.setProperty('--gs-w', rand(4, 10).toFixed(0) + 'px');
          s.style.setProperty('--gs-h', rand(6, 14).toFixed(0) + 'px');
          document.body.appendChild(s);
          // Thrown outwards off the edge, then gravity.
          var vx = nx * rand(120, 260) + rand(-120, 120), vy = ny * rand(120, 260) - rand(80, 220);
          var T = rand(0.7, 1.1), g = 1300, spin = rand(-540, 540), frames = [];
          for(var k = 0; k <= 10; k++){
            var t = T * k / 10;
            frames.push({
              transform: 'translate(' + (x + vx * t).toFixed(1) + 'px,' + (y + vy * t + g * t * t / 2).toFixed(1) + 'px) rotate(' + (spin * t).toFixed(0) + 'deg)',
              opacity: k > 6 ? (10 - k) / 4 : 0.95
            });
          }
          s.animate(frames, { duration: T * 1000, easing: 'linear' }).onfinish = (function(el){
            return function(){ el.remove(); };
          })(s);
        }
      }

      function crack(el, at){
        var now = performance.now();
        if(now - lastCrack < 600 || !canHost(el)) return;
        lastCrack = now;
        var r = el.getBoundingClientRect(), p = edgePoint(r);
        if(p.edge % 2 === 0) p.x = rand(r.left + r.width * 0.2, r.right - r.width * 0.2);
        else p.y = rand(r.top + r.height * 0.2, r.bottom - r.height * 0.2);
        var inset = rand(6, 14);
        var ix = p.x - r.left - p.nx * inset, iy = p.y - r.top - p.ny * inset;
        var reach = Math.min(rand(45, 95), (p.edge % 2 ? r.width : r.height) * 0.6);
        var full = false;
        if(at){
          // A click cracks where it lands.
          ix = at.x - r.left;
          iy = at.y - r.top;
          full = true;
          reach = Math.min(rand(40, 70), r.width * 0.4, r.height * 0.45);
        }
        var fr = fracture(ix, iy, Math.atan2(-p.ny, -p.nx), reach, full);
        var g = document.createElementNS(SVG_NS, 'g');
        layerFor(el, 'gs-crack').appendChild(g);
        // Each line three times: a frosted halo, a dark refraction edge
        // 1 px off, and the bright face. No blur: a crack is sharp.
        function line(d, w, delay){
          svgPath(g, d, 'gs-crack-halo', w * 4);
          var shade = svgPath(g, d, 'gs-crack-shade', w);
          shade.setAttribute('transform', 'translate(0.9 0.9)');
          var core = svgPath(g, d, 'gs-crack-core', w);
          [shade, core].forEach(function(q){ drawIn(q, 70 + q.getTotalLength() * 0.6, delay); });
        }
        fr.rays.forEach(function(ray, i){ line(toD(ray), (!full && i === fr.rays.length - 1) ? 1 : 1.1, i * 12); });
        fr.rings.forEach(function(seg, i){ line(toD(seg), 0.7, 90 + i * 15); });
        var chip = document.createElementNS(SVG_NS, 'circle');
        chip.setAttribute('cx', ix.toFixed(1));
        chip.setAttribute('cy', iy.toFixed(1));
        chip.setAttribute('r', '2.6');
        chip.setAttribute('class', 'gs-crack-chip');
        g.appendChild(chip);
        g.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }],
          { duration: 2800, easing: 'ease-in' }).onfinish = function(){ tidy(g); };
        shards(at ? at.x : p.x, at ? at.y : p.y, p.nx, p.ny, Math.round(rand(6, 11)));
        el.animate([
          { transform: 'translate(0,0)' },
          { transform: 'translate(' + (p.nx * -1.5) + 'px,' + (p.ny * -1.5) + 'px)', boxShadow: '0 0 30px 6px rgba(214,243,255,0.55)', offset: 0.15 },
          { transform: 'translate(0,0)' }
        ], { duration: 420, easing: 'ease-out' });
      }

      loop(KEY, function(){ return rand(700, 1600); }, function(){
        if(frosts.length >= MAX_FROST) return;
        var list = visibleFrames(FROST_TARGETS);
        if(list.length) growFrost(pick(list).el);
      });
      loop(KEY, function(){ return rand(4900, 9100); }, function(){
        var list = visibleFrames(FRAMES);
        if(list.length) crack(pick(list).el, null);
      });

      // A click on a panel's own surface (not on a control inside it)
      // cracks it where it lands.
      document.addEventListener('click', function(e){
        if(!active(KEY) || !e.target.closest) return;
        if(e.target.closest('button, a, input, select, textarea, label, summary, [role="button"], [contenteditable]')) return;
        var el = e.target.closest('.themed-panel, .modal');
        if(el && !el.classList.contains('spin-card')) crack(el, { x: e.clientX, y: e.clientY });
      });

      // Snow: plain CSS loops, laid out once while the bundle is on,
      // removed when it is off so nothing keeps animating.
      onBundleChange(KEY, function(on){
        if(!on){
          if(snow){ snow.remove(); snow = null; }
          return;
        }
        if(snow) return;
        snow = document.createElement('div');
        snow.className = 'gs-snow';
        snow.setAttribute('aria-hidden', 'true');
        for(var i = 0; i < SNOWFLAKES; i++){
          var f = document.createElement('span');
          var size = rand(1.5, 5), dur = rand(9, 20);
          f.className = 'gs-flake';
          f.style.setProperty('--gs-left', rand(0, 100).toFixed(1) + '%');
          f.style.setProperty('--gs-size', size.toFixed(1) + 'px');
          f.style.setProperty('--gs-op', rand(0.35, 0.85).toFixed(2));
          f.style.setProperty('--gs-blur', size > 3.8 ? '1px' : '0px');
          f.style.setProperty('--gs-dur', dur.toFixed(1) + 's');
          f.style.setProperty('--gs-delay', (-rand(0, dur)).toFixed(1) + 's');
          f.style.setProperty('--gs-drift', rand(-40, 40).toFixed(0) + 'px');
          snow.appendChild(f);
        }
        document.body.appendChild(snow);
      });
    })();
  })();

  // ---- PANEL TRANSPARENCY SLIDER ----
  // Separate from the opt-card/applySetting pipeline above (this is a
  // continuous CSS variable, not a discrete data-attribute choice), but
  // shares the same localStorage bucket (APPEARANCE_STORAGE_KEY) so it
  // saves/loads alongside every other appearance setting.
  const PANEL_OPACITY_KEY = 'panelOpacity';
  const panelOpacitySlider = document.getElementById('panel-opacity-slider');
  const panelOpacityValue = document.getElementById('panel-opacity-value');

  function applyPanelOpacity(percent, persist){
    const clamped = Math.min(100, Math.max(50, Number(percent) || 100));
    document.documentElement.style.setProperty('--panel-opacity', clamped / 100);
    if(panelOpacitySlider) panelOpacitySlider.value = clamped;
    if(panelOpacityValue) panelOpacityValue.textContent = clamped + '%';
    if(persist) saveAppearanceSetting(PANEL_OPACITY_KEY, clamped);
  }

  if(panelOpacitySlider){
    const savedOpacity = loadSavedAppearanceSettings()[PANEL_OPACITY_KEY];
    applyPanelOpacity(savedOpacity !== undefined ? savedOpacity : 100, false);
    panelOpacitySlider.addEventListener('input', () => {
      applyPanelOpacity(panelOpacitySlider.value, true);
    });
  }

  // ---- COSMETIC CODE REDEMPTION (inside the options modal) ----
  // One persistent form (#redeem-form) handles every code type - site
  // access, Bloodweb, or any cosmetic bundle - since /api/access/redeem
  // itself figures out what a code grants. On success we unlock the
  // relevant option cards and update the session in place instead of
  // reloading the page, so the box never disappears and stays ready for
  // the next code.
  const COSMETIC_LABELS = {
    matrixcore: 'Matrix Core',
    neonsakura: 'Neon Sakura',
    interstellar: 'Interstellar',
    bloodknight: 'Blood Knight',
    arcanecosmos: 'Arcane Cosmos',
    ancientwilds: 'Ancient Wilds',
    cyberglitch: 'Cyber Glitch',
    blazingembers: 'Blazing Embers',
    etchedrunes: 'Etched Runes',
    stormcaller: 'Stormcaller',
    midashoard: 'Midas Hoard',
    holofoil: 'Holo Foil',
    glacialshatter: 'Glacial Shatter',
    abyssaltide: 'Abyssal Tide',
    solareclipse: 'Solar Eclipse',
    phantomveil: 'Phantom Veil',
    clockwork: 'Clockwork',
    toxichazard: 'Toxic Hazard',
    sourcecode: 'Source Code',
    inkbrush: 'Ink and Brush',
    ironsentinel: 'Iron Sentinel',
    borealis: 'Aurora Borealis',
    lanternfest: 'Lantern Festival',
    openingnight: 'Opening Night',
    origami: 'Origami',
    sugarrush: 'Sugar Rush',
    vinyllounge: 'Vinyl Lounge',
    chalkboard: 'Chalkboard',
    blueprint: 'Blueprint',
    dune: 'Dune',
    seraphim: 'Seraphim',
    zodiac: 'Zodiac',
    eventhorizon: 'Event Horizon',
    tsukuyomi: 'Tsukuyomi',
    terrazzo: 'Terrazzo',
    outrun: 'Outrun',
    pharaoh: 'Pharaoh',
    overseer: 'Overseer',
    prismaticvoid: 'Prismatic Void',
    koipond: 'Koi Pond',
    fireflymeadow: 'Firefly Meadow',
    butterflygarden: 'Butterfly Garden',
    forestspirits: 'Forest Spirits',
    cozycats: 'Cozy Cats',
    winterbirds: 'Winter Birds',
    murmuration: 'Starling Murmuration',
    glowingtide: 'Glowing Tide'
  };

  function unlockCosmeticCards(key){
    unlockedCosmetics.add(key);
    document.querySelectorAll('.opt-card').forEach(card => {
      if(cosmeticKeyOf(card) === key){
        card.hidden = false;
        const details = card.closest('details.opt-section');
        if(details) details.open = true;
      }
    });
  }

  // Reflects a successful redeem into window.__SESSION__ too, so any
  // other code reading it during this same session sees the unlock.
  function applyGrantToSession(grants){
    if(!window.__SESSION__) return;
    if(grants === 'bloodweb'){
      window.__SESSION__.hasBloodweb = true;
    } else if(grants === 'access'){
      window.__SESSION__.hasAccess = true;
    } else if(grants === 'battlesims'){
      window.__SESSION__.hasBattleSims = true;
      // Battle Simulations tab itself is unconditionally visible now
      // (see 07-database-page.js) - what this actually needs to
      // refresh live on redeem is the in-tab PLUS blur/lock on Damage
      // Breakdown + the 3/6/20 round options. Guarded since that
      // function only exists once the Battle Simulations tab's script
      // has run (16-battle-sims-enemy.js).
      if(typeof applyPlusGateState === 'function') applyPlusGateState();
    } else if(typeof grants === 'string' && grants.startsWith('cosmetic:')){
      const key = grants.slice('cosmetic:'.length);
      if(!Array.isArray(window.__SESSION__.cosmetics)) window.__SESSION__.cosmetics = [];
      if(!window.__SESSION__.cosmetics.includes(key)) window.__SESSION__.cosmetics.push(key);
    }
  }

  function describeGrant(grants){
    if(grants === 'bloodweb') return 'Bloodweb';
    if(grants === 'access') return 'site access';
    if(grants === 'battlesims') return 'Battle Simulations';
    if(typeof grants === 'string' && grants.startsWith('spins:')) return `${grants.slice(6)} Spins`;
    if(typeof grants === 'string' && grants.startsWith('cosmetic:')){
      const key = grants.slice('cosmetic:'.length);
      return COSMETIC_LABELS[key] || key;
    }
    return 'that';
  }

  const redeemForm = document.getElementById('redeem-form');
  if(redeemForm){
    const input = document.getElementById('redeem-input');
    const errorEl = document.getElementById('redeem-error');
    const successEl = document.getElementById('redeem-success');

    redeemForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.style.display = 'none';
      successEl.style.display = 'none';

      const code = input.value.trim();
      if(!code) return;

      try{
        const res = await fetch('/api/access/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code })
        });
        const body = await res.json().catch(() => ({}));
        if(!res.ok){
          errorEl.textContent = body.error || 'Could not redeem that code.';
          errorEl.style.display = 'block';
          return;
        }

        if(Number.isFinite(body.spinsAdded) && body.spinsAdded > 0){
          if(typeof window.__setSpinsLeft === 'function') window.__setSpinsLeft(Number(body.spins));
          successEl.textContent = `+${body.spinsAdded} Spin${body.spinsAdded === 1 ? '' : 's'}!`;
          successEl.style.display = 'block';
          input.value = '';
          return;
        }
        if(body.bundle && Array.isArray(body.unlocked)){
          // A SUPPORTER code: every style in it is applied at once.
          body.unlocked.forEach(u => {
            applyGrantToSession('cosmetic:' + u.key);
            unlockCosmeticCards(u.key);
          });
          successEl.textContent = `Unlocked ${body.label}: ${body.unlocked.map(u => u.label).join(', ')}. Thank you for your support!`;
          successEl.style.display = 'block';
          input.value = '';
          return;
        }
        if(body.inventory){
          // Styles from codes go to the Inventory (37-inventory-market.js).
          successEl.textContent = `${body.label || describeGrant(body.grants)} is in your Inventory - open it from the menu and press Use.`;
          successEl.style.display = 'block';
          input.value = '';
          if(typeof window.__refreshInventoryCount === 'function') window.__refreshInventoryCount();
          return;
        }
        applyGrantToSession(body.grants);

        successEl.textContent = `Unlocked ${describeGrant(body.grants)}!`;
        successEl.style.display = 'block';
        input.value = '';
      } catch(err){
        errorEl.textContent = 'Could not reach the server - try again.';
        errorEl.style.display = 'block';
      }
    });
  }

  // ---- MODAL OPEN/CLOSE ----
  const overlay = document.getElementById('options-overlay');

  document.getElementById('open-options').addEventListener('click', () => overlay.classList.add('open'));
  document.getElementById('close-options').addEventListener('click', () => overlay.classList.remove('open'));
  overlay.addEventListener('click', (e) => {
    if(e.target === overlay) overlay.classList.remove('open');
  });

  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape') overlay.classList.remove('open');
  });

  // Redeem lives in its own modal (it has nothing to do with appearance),
  // opened from the header menu.
  const redeemOverlay = document.getElementById('redeem-overlay');
  const openRedeemBtn = document.getElementById('open-redeem-btn');
  const closeRedeemBtn = document.getElementById('close-redeem');
  if(redeemOverlay){
    if(openRedeemBtn){
      openRedeemBtn.addEventListener('click', () => {
        redeemOverlay.classList.add('open');
        const input = document.getElementById('redeem-input');
        if(input) setTimeout(() => input.focus(), 40);
      });
    }
    if(closeRedeemBtn) closeRedeemBtn.addEventListener('click', () => redeemOverlay.classList.remove('open'));
    redeemOverlay.addEventListener('click', (e) => {
      if(e.target === redeemOverlay) redeemOverlay.classList.remove('open');
    });
    document.addEventListener('keydown', (e) => {
      if(e.key === 'Escape') redeemOverlay.classList.remove('open');
    });
  }

  // ---- CRAFT PANEL (inline toggle below the button, not a modal) ----
  const craftPanel = document.getElementById('craft-panel');
  const craftStatsRow = document.getElementById('craft-stats-row');

  document.getElementById('open-craft').addEventListener('click', () => {
    const nowOpen = craftPanel.classList.toggle('open');
    if(nowOpen){
      craftStatsRow.classList.remove('stats-hidden');
      if(typeof setDepthCustomEnabled === 'function') setDepthCustomEnabled(false);
      else if(typeof syncCraftDepthFromYourDepth === 'function') syncCraftDepthFromYourDepth();
      if(typeof applyQualityToValues === 'function') applyQualityToValues();
    } else if(typeof editingItemId !== 'undefined' && editingItemId !== null){
      cancelEdit();
    }
  });

  document.getElementById('craft-cancel').addEventListener('click', () => {
    craftPanel.classList.remove('open');
    if(typeof editingItemId !== 'undefined' && editingItemId !== null){
      cancelEdit();
    }
    resetCraftForm();
  });

