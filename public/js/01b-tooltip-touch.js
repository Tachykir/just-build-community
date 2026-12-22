  // ---- TOOLTIP TRIGGER: shared hover/long-press wiring for all item
  // tooltips ----
  // All tooltips in the app (slot tooltip, build-list row tooltip, catalog
  // preview tooltip, effect-tag tooltip, stat-formula tooltip) used to be
  // wired with mouseenter/mousemove/mouseleave only, which never fires on
  // touch devices - so on phones the tooltip was effectively dead code
  // (and the CSS even hid it below 720px). This wraps that wiring so the
  // exact same show/hide/position functions work on touch too, without
  // changing what a normal tap does:
  //   - Desktop (has a mouse): unchanged hover/move/leave behaviour.
  //   - Touch: a normal (short) tap still performs the trigger's own
  //     click action immediately (open equip picker, craft from catalog,
  //     etc.) - exactly like a click on desktop. A LONG PRESS instead
  //     shows the tooltip, pinned under the finger, and suppresses the
  //     click action for that press. The tooltip then stays open until
  //     the person taps elsewhere or scrolls - it does not disappear on
  //     release.
  //
  // `attachTooltipTrigger(el, { show, hide, position })` replaces the old
  // three-listener block. `show`/`hide`/`position` are the exact same
  // per-tooltip functions already defined in each file - this only
  // decides *when* to call them.
  (function(){
    const LONG_PRESS_MS = 450;
    // A finger drifting more than this many px before the long-press
    // fires cancels it - treat that as a scroll/swipe, not a press.
    const MOVE_CANCEL_PX = 10;

    // Coarse pointer / no hover = touch-style device. Re-checked lazily
    // (not cached at load) in case of hybrid devices, but cheap enough
    // to just call each time.
    function isTouchLike(){
      return window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;
    }

    // Tracks the single currently-open long-press tooltip so a tap
    // anywhere else (or another trigger's long-press) closes it first.
    let activeTouchTooltip = null;

    function closeActiveTouchTooltip(){
      if(activeTouchTooltip){
        activeTouchTooltip.hide();
        activeTouchTooltip = null;
      }
    }

    // Any tap outside the currently-pinned tooltip's trigger closes it.
    // Capture phase so this runs before a tap on a different trigger's
    // own click/long-press handling.
    // A tall tooltip (e.g. a Mastery's formula + damage lines in
    // landscape) scrolls inside itself on touch (redesign.css): touching
    // or scrolling it must not count as "elsewhere".
    const insideTooltip = (t) => !!(t && t.nodeType === 1 && t.closest && t.closest('.slot-tooltip, .effect-tag-tooltip'));
    document.addEventListener('touchstart', (e) => {
      if(activeTouchTooltip && !activeTouchTooltip.el.contains(e.target) && !insideTooltip(e.target)){
        closeActiveTouchTooltip();
      }
    }, { capture: true, passive: true });

    // Belt and braces for the CSS in redesign.css (touch: no text
    // selection): some iOS versions still start a selection from a long
    // press inside the item lists, and dragging that selection
    // auto-scrolls the list at high speed. The lists hold no text
    // fields, so refusing selection there costs nothing.
    document.addEventListener('selectstart', (e) => {
      if(!isTouchLike()) return;
      const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      if(t && t.closest && t.closest('.items-list, .items-list-stack')) e.preventDefault();
    }, { capture: true });

    // Marks an item list as being scrolled on touch devices, so CSS can
    // switch its row sparkles off until it settles (redesign.css, "touch:
    // smooth flicks in the item lists"). 200 ms after the last scroll
    // event covers the gaps between momentum frames.
    const scrollingLists = new Map();
    document.addEventListener('scroll', (e) => {
      const list = e.target;
      if(!list || list.nodeType !== 1 || !list.classList) return;
      if(!list.classList.contains('items-list') && !list.classList.contains('items-list-stack')) return;
      if(!isTouchLike()) return;
      list.classList.add('is-touch-scrolling');
      clearTimeout(scrollingLists.get(list));
      scrollingLists.set(list, setTimeout(() => {
        list.classList.remove('is-touch-scrolling');
        scrollingLists.delete(list);
      }, 200));
    }, { capture: true, passive: true });

    // Scrolling away from the trigger should also dismiss it - otherwise
    // it stays pinned in place while the page moves underneath it.
    document.addEventListener('scroll', (e) => {
      if(insideTooltip(e.target)) return;
      if(activeTouchTooltip) closeActiveTouchTooltip();
    }, { capture: true, passive: true });

    window.attachTooltipTrigger = function(el, { show, hide, position }){
      el.addEventListener('mouseenter', (e) => {
        if(isTouchLike()) return; // avoid ghost-hover right after a touch
        show(e);
      });
      el.addEventListener('mousemove', (e) => {
        if(isTouchLike()) return;
        (position || show)(e);
      });
      el.addEventListener('mouseleave', () => {
        if(isTouchLike()) return;
        hide();
      });

      // ---- Long-press detection ----
      // A short tap is left completely alone here: no listener on this
      // element touches `click` unless a long-press actually fired, so
      // the trigger's own click handler (set up separately, e.g.
      // `slot.addEventListener('click', ...)`) runs exactly as it does
      // on desktop. Only once the press has been held long enough do we
      // take over: cancel the click that follows finger-lift, and show
      // the tooltip instead.
      let pressTimer = null;
      let startX = 0, startY = 0;
      let longPressFired = false;

      function clearPressTimer(){
        if(pressTimer){ clearTimeout(pressTimer); pressTimer = null; }
      }

      el.addEventListener('touchstart', (e) => {
        if(!e.touches || e.touches.length !== 1) return;
        const touch = e.touches[0];
        startX = touch.clientX;
        startY = touch.clientY;
        longPressFired = false;
        clearPressTimer();
        pressTimer = setTimeout(() => {
          longPressFired = true;
          closeActiveTouchTooltip();
          // Build a minimal fake event carrying the coordinates show()/
          // position() need - same shape as the mouse events they were
          // originally written for.
          show({ clientX: startX, clientY: startY });
          activeTouchTooltip = { el, hide };
        }, LONG_PRESS_MS);
      }, { passive: true });

      el.addEventListener('touchmove', (e) => {
        if(!pressTimer || !e.touches || !e.touches.length) return;
        const touch = e.touches[0];
        if(Math.abs(touch.clientX - startX) > MOVE_CANCEL_PX ||
           Math.abs(touch.clientY - startY) > MOVE_CANCEL_PX){
          clearPressTimer();
        }
      }, { passive: true });

      el.addEventListener('touchend', () => clearPressTimer(), { passive: true });
      el.addEventListener('touchcancel', () => clearPressTimer(), { passive: true });

      // A long press ends in a `click` on most browsers once the finger
      // lifts - suppress just that one click so it doesn't also fire the
      // trigger's normal action right after opening the tooltip.
      el.addEventListener('click', (e) => {
        if(longPressFired){
          e.stopPropagation();
          e.preventDefault();
          longPressFired = false;
        }
      }, { capture: true });
    };
  })();
