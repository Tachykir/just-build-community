  // =========================================================
  // PWA: service worker + updates (public/sw.js), install banner
  // =========================================================
  // Registers /sw.js and keeps the installed app on the newest version:
  //   - the browser re-checks /sw.js (never from its HTTP cache,
  //     updateViaCache: 'none') on every start, and we also ask for a
  //     check whenever the app comes back to the foreground, since an
  //     installed app is often resumed rather than restarted;
  //   - a new version activates at once (sw.js: skipWaiting), and when
  //     it takes control of this page the page reloads to run the new
  //     files. Not on the very first install: nothing is outdated then.
  (function(){
    if(!('serviceWorker' in navigator)) return;
    // http://localhost and https only; a service worker is refused elsewhere.
    if(!window.isSecureContext) return;

    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if(!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then(reg => {
        const check = () => { reg.update().catch(() => { /* offline */ }); };
        document.addEventListener('visibilitychange', () => {
          if(document.visibilityState === 'visible') check();
        });
        // Long sessions (a tab left open for hours) still pick up a deploy.
        setInterval(check, 30 * 60 * 1000);
      }).catch(err => console.warn('[pwa] Service worker not registered:', err && err.message));
    });
  })();

  // Install banner (top of the page) and its steps modal. Shown only on
  // phones and tablets, never inside the installed app, and never again
  // once its ✕ is tapped - from then on the left (tabs) menu has an
  // Install App item instead (same rules otherwise). "Install" opens Android's own install dialog
  // when the browser offers one; otherwise (iPhone/iPad, or a browser
  // without the dialog) the steps for that platform.
  (function(){
    const banner = document.getElementById('install-banner');
    const menuItem = document.getElementById('open-install-app');
    // Below the tabs in the left menu (26-redesign.js moved them in first).
    if(menuItem && menuItem.parentElement) menuItem.parentElement.appendChild(menuItem);
    const overlay = document.getElementById('install-app-overlay');
    if(!banner || !overlay) return;
    const DISMISS_KEY = 'justbuild_install_banner_dismissed';

    const ua = navigator.userAgent || '';
    // iPadOS reports itself as a Mac; the touch points give it away.
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const installed = () => window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
    const dismissed = () => { try{ return localStorage.getItem(DISMISS_KEY) === '1'; } catch(e){ return false; } };

    let deferredPrompt = null;
    let justInstalled = false;
    const canInstall = () => (isIOS || isAndroid) && !installed() && !justInstalled;
    const update = () => {
      banner.hidden = !canInstall() || dismissed();
      if(menuItem) menuItem.hidden = !canInstall() || !dismissed();
    };
    const hide = () => { justInstalled = true; update(); };

    // Chrome/Edge on Android: keep the install dialog for our button.
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      update();
    });
    window.addEventListener('appinstalled', () => { deferredPrompt = null; hide(); closeSteps(); });

    function openSteps(){
      const platform = isIOS ? 'ios' : 'android';
      overlay.querySelectorAll('.install-app-steps').forEach(s => { s.hidden = s.dataset.platform !== platform; });
      overlay.classList.add('open');
    }
    function closeSteps(){ overlay.classList.remove('open'); }

    async function install(){
      document.body.classList.remove('tabs-menu-open');
      if(!deferredPrompt) return openSteps();
      const prompt = deferredPrompt;
      deferredPrompt = null;
      prompt.prompt();
      try{
        const choice = await prompt.userChoice;
        if(choice && choice.outcome === 'accepted') hide();
      } catch(e){ /* dialog closed */ }
    }
    document.getElementById('install-banner-btn').addEventListener('click', install);
    if(menuItem) menuItem.addEventListener('click', install);
    document.getElementById('install-banner-close').addEventListener('click', () => {
      try{ localStorage.setItem(DISMISS_KEY, '1'); } catch(e){ /* storage off: hidden until reload */ }
      banner.hidden = true;
      if(menuItem) menuItem.hidden = !canInstall();
    });

    document.getElementById('close-install-app').addEventListener('click', closeSteps);
    overlay.addEventListener('click', e => { if(e.target === overlay) closeSteps(); });
    document.addEventListener('keydown', e => { if(e.key === 'Escape') closeSteps(); });

    update();
  })();
