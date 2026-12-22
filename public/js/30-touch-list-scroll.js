  // =========================================================
  // SLOWER TOUCH SCROLLING IN THE ITEM LISTS
  // =========================================================
  // On phones a fast flick sent "Items in your build" (and the Mythic /
  // Legendary / Other lists) flying, and the user asked for it slower.
  // Native momentum can't be tuned from CSS, so on touch devices these
  // lists scroll themselves:
  //   - while the finger is down the list follows it 1:1 (anything
  //     else feels broken), times DRAG_SCALE;
  //   - on release the list glides on with the finger's speed times
  //     MOMENTUM_SCALE, slowing down with time constant FRICTION_MS;
  //   - it stops dead at either end (no bounce - see the
  //     overscroll-behavior note in redesign.css);
  //   - a tap during the glide stops it and does nothing else, like
  //     native scrolling, so stopping the list can't open an item.
  // With MOMENTUM_SCALE 0.7 and FRICTION_MS 350 a flick travels about
  // half as far as iOS's own momentum (0.7 x 350 / ~500 ms). Mouse,
  // trackpad, keyboard and screen-reader scrolling are untouched: only
  // single-finger touch is taken over.
  (function(){
    const DRAG_SCALE = 1;
    const MOMENTUM_SCALE = 0.7;
    const FRICTION_MS = 350;
    const MAX_SPEED = 2.5;        // px/ms, caps a very hard flick
    const MIN_SPEED = 0.02;       // px/ms, below this the glide ends
    const VELOCITY_WINDOW_MS = 100;
    const START_THRESHOLD_PX = 6; // less than this is still a tap

    const touchLike = window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)');
    const LIST_SELECTOR = '.items-list, .items-list-stack';

    function maxScroll(el){ return Math.max(0, el.scrollHeight - el.clientHeight); }

    function attach(list){
      let startY = 0, startX = 0, startTop = 0;
      let dragging = false, decided = false, tracking = false;
      let samples = [];
      let glideRaf = 0;
      // Set when a touch stopped a running glide: the click (and a
      // double-tap's dblclick) that follows it must not act on a row.
      let swallowUntil = 0;

      function stopGlide(){
        if(glideRaf){ cancelAnimationFrame(glideRaf); glideRaf = 0; return true; }
        return false;
      }

      function glide(v0){
        let v = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v0 * MOMENTUM_SCALE));
        let last = performance.now();
        function step(now){
          const dt = Math.min(48, now - last);
          last = now;
          const before = list.scrollTop;
          list.scrollTop = Math.max(0, Math.min(maxScroll(list), before + v * dt));
          v *= Math.exp(-dt / FRICTION_MS);
          const hitEnd = list.scrollTop === before && dt > 0;
          if(Math.abs(v) < MIN_SPEED || hitEnd){ glideRaf = 0; return; }
          glideRaf = requestAnimationFrame(step);
        }
        if(Math.abs(v) >= MIN_SPEED) glideRaf = requestAnimationFrame(step);
      }

      list.addEventListener('touchstart', (e) => {
        if(!touchLike.matches || e.touches.length !== 1){ tracking = false; return; }
        if(stopGlide()) swallowUntil = performance.now() + 450;
        const t = e.touches[0];
        startY = t.clientY; startX = t.clientX; startTop = list.scrollTop;
        dragging = false; decided = false; tracking = true;
        samples = [{ t: performance.now(), y: t.clientY }];
      }, { passive: true });

      // Not passive, and every move is claimed from the first one: on
      // iOS, once the browser's own scrolling has started, later
      // touchmoves can no longer be cancelled, and the list would then
      // be moved by both the browser and this code at once (a jumpy
      // scroll - the bug this replaces). Claiming a move does not cancel
      // the tap's click (only touchstart/touchend can), so taps, double
      // taps and the long-press preview keep working. The lists never
      // scroll sideways, so there is nothing to hand back.
      list.addEventListener('touchmove', (e) => {
        if(!tracking) return;
        if(e.touches.length !== 1){ tracking = false; dragging = false; return; }
        if(maxScroll(list) <= 0){ tracking = false; return; }
        if(e.cancelable) e.preventDefault();
        const t = e.touches[0];
        const dy = t.clientY - startY, dx = t.clientX - startX;
        if(!decided){
          // Under the threshold it is still a tap: nothing moves.
          if(Math.abs(dy) < START_THRESHOLD_PX && Math.abs(dx) < START_THRESHOLD_PX) return;
          decided = true;
          dragging = true;
        }
        list.scrollTop = Math.max(0, Math.min(maxScroll(list), startTop - dy * DRAG_SCALE));
        const now = performance.now();
        samples.push({ t: now, y: t.clientY });
        while(samples.length > 2 && now - samples[0].t > VELOCITY_WINDOW_MS) samples.shift();
      }, { passive: false });

      function end(){
        if(!tracking){ return; }
        tracking = false;
        if(!dragging) return;
        dragging = false;
        const now = performance.now();
        const first = samples[0], lastS = samples[samples.length - 1];
        // A finger that stopped before lifting gives no glide.
        if(!first || now - lastS.t > 60 || lastS.t === first.t) return;
        const fingerSpeed = (lastS.y - first.y) / (lastS.t - first.t); // px/ms, down = +
        glide(-fingerSpeed * DRAG_SCALE);
      }
      list.addEventListener('touchend', end, { passive: true });
      list.addEventListener('touchcancel', () => { tracking = false; dragging = false; }, { passive: true });

      function swallow(e){
        if(performance.now() < swallowUntil){
          e.stopPropagation();
          e.preventDefault();
        }
      }
      list.addEventListener('click', swallow, { capture: true });
      list.addEventListener('dblclick', swallow, { capture: true });
    }

    document.querySelectorAll(LIST_SELECTOR).forEach(attach);
  })();
