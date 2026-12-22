// public/js/14-footer-banner.js
//
// The "Just Build is fan-made and not affiliated with..." disclaimer
// (views/partials/footer.html) is pinned to the bottom of the viewport
// at all times (see .footer-note.site-disclaimer in style.css). Its
// text wraps onto 2-3 lines on narrow mobile widths, so its real height
// varies with viewport width - a hardcoded assumption elsewhere in the
// CSS would either waste space on desktop or, worse, under-reserve
// space on mobile and let the banner cover content/buttons near the
// bottom of the page (e.g. the Craft an Item panel's "Add to Build"
// button - see the mobile .craft-submit-row rule in style.css).
//
// This measures the banner's actual rendered height and publishes it
// as the --footer-banner-height CSS variable on <body> (not <html>
// body's own stylesheet rule declares a hardcoded 46px fallback for
// that variable, which as an element-level declaration always beats
// a value merely inherited from <html>; setting it as an inline style
// directly on body is what actually overrides that fallback), which
// body's padding-bottom, the mobile .craft-submit-row rule, and the
// chat drawer's positioning/height all consume. Re-measures on
// resize/orientation change and whenever the banner's own content
// changes size (ResizeObserver), so it stays correct across rotation,
// font-size settings, and dynamic text.
(function(){
  const banner = document.querySelector('.footer-note.site-disclaimer');
  if(!banner) return;

  // Two short admin-editable tags (e.g. "Alpha", "V1.2.1a" - see the
  // Admin Panel -> Site tab / server/routes/site-settings.js) shown
  // right after "Just Build" in the disclaimer above. Fetched client-
  // side, same pattern as the "Just Loot <version>" tag on Community
  // Builds cards (see 12-community-builds.js). Blank tags are simply
  // omitted rather than leaving stray spacing behind.
  const footerTagsEl = document.getElementById('footer-tags');
  if(footerTagsEl){
    fetch('/api/site-settings')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if(!data) return;
        const tags = [data.footerTag1, data.footerTag2].filter(Boolean);
        footerTagsEl.textContent = tags.length ? ` ${tags.join(' ')}` : '';
      })
      .catch(() => {}); // purely cosmetic - a failed fetch just leaves it blank
  }

  function applyHeight(){
    const height = Math.ceil(banner.getBoundingClientRect().height);
    if(height > 0){
      document.body.style.setProperty('--footer-banner-height', `${height}px`);
    }
  }

  applyHeight();

  if(typeof ResizeObserver === 'function'){
    new ResizeObserver(applyHeight).observe(banner);
  } else {
    // Very old browsers without ResizeObserver: re-measure on the
    // events most likely to change how the banner text wraps.
    window.addEventListener('resize', applyHeight);
    window.addEventListener('orientationchange', applyHeight);
  }
})();
