  // ---- SOURCE CODE: current line under the pointer ----
  // The Source Code frame (style.css, "SOURCE CODE (Unique, code only)")
  // draws a gutter with line numbers every 18px. The current-line bar
  // sits on the row the pointer is over; on touch screens on the row
  // last tapped, until a tap outside the pane. Only the innermost pane
  // under the pointer is lit. Does nothing unless the pane has the
  // Source Code frame (the player's own, or another player's card).
  (function(){
    const root = document.documentElement;
    const LINE = 18;
    const PANES = '.modal, .themed-panel';
    let lit = null;
    let lastY = null;   // pointer's clientY when the bar was placed

    function paneAt(target){
      const pane = target && target.closest ? target.closest(PANES) : null;
      if(!pane) return null;
      const mine = root.getAttribute('data-border') === 'sourcecode' && !pane.hasAttribute('data-user-border');
      const theirs = pane.getAttribute('data-user-border') === 'sourcecode';
      return mine || theirs ? pane : null;
    }
    function clear(){
      if(!lit) return;
      lit.classList.remove('sc-line-on');
      lit.style.removeProperty('--sc-cl');
      lit = null;
    }
    function lightAt(pane, clientY){
      lastY = clientY;
      const top = pane.getBoundingClientRect().top;
      const row = Math.max(0, Math.floor((clientY - top) / LINE));
      if(lit && lit !== pane) clear();
      lit = pane;
      pane.style.setProperty('--sc-cl', (row * LINE) + 'px');
      pane.classList.add('sc-line-on');
    }

    document.addEventListener('pointermove', e => {
      if(e.pointerType === 'touch') return;
      const pane = paneAt(e.target);
      if(pane) lightAt(pane, e.clientY); else clear();
    }, { passive: true });
    document.addEventListener('pointerdown', e => {
      if(e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      const pane = paneAt(e.target);
      if(pane) lightAt(pane, e.clientY); else clear();
    }, { passive: true });
    // A mouse leaving the page clears it; a finger lifting fires
    // pointerleave too, and must not (the tapped row stays lit).
    document.documentElement.addEventListener('pointerleave', e => { if(e.pointerType === 'mouse') clear(); });
    // Scrolling moves the pane under a still pointer: keep the bar on
    // the row that is now under it (touch keeps the tapped row).
    window.addEventListener('scroll', () => {
      if(!lit || lastY === null || !lit.matches(':hover')) return;
      lightAt(lit, lastY);
    }, { passive: true });
  })();
