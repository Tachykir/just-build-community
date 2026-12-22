// Just Build Offline (proxy.js adds this script to the page): the
// Optimizer tab (only with that add-on in the app), and what still offers the internet or an account
// (publishing to Community Builds, Discord login...) hidden as it appears.
(function(){
  'use strict';
  // The Optimizer: the optimizer of this app, in its own window.
  const withOptimizer = !!(document.currentScript && document.currentScript.dataset.optimizer);
  const tabs = withOptimizer && document.querySelector('.tab-scroll');
  if(tabs && !tabs.querySelector('.jb-offline-optimizer')){
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab-btn jb-offline-optimizer';
    b.textContent = 'Optimizer';
    b.title = 'Build Optimizer - opens in its own window';
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); window.open('/optimizer/', 'jb-optimizer'); });
    const after = tabs.querySelector('[data-tab="builds"]');
    if(after && after.nextSibling) tabs.insertBefore(b, after.nextSibling); else tabs.appendChild(b);
  }
  // Buttons and links that need the internet or an account.
  // (by a button's own text and a link's address - not its tooltip: the
  // Menu button's says "Profile, Raid, Options")
  const ONLINE = /make public|publish|community build|log ?in with|discord|share link|copy link|buy me a coffee|redeem/i;
  const ONLINE_HREF = /^https?:\/\/|^\/raid|discord/i;
  const sweep = (root) => {
    (root.querySelectorAll ? root : document).querySelectorAll('button, a').forEach((el) => {
      if(el.classList.contains('jb-offline-hide') || el.classList.contains('jb-offline-optimizer')) return;
      const href = el.getAttribute('href') || '';
      if(ONLINE.test(el.textContent || '') || ONLINE_HREF.test(href)) el.classList.add('jb-offline-hide');
    });
  };
  sweep(document);
  let queued = false;
  new MutationObserver(() => {
    if(queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; sweep(document); });
  }).observe(document.body, { childList: true, subtree: true });
})();
