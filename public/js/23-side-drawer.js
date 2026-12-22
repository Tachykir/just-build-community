// public/js/23-side-drawer.js
//
// The collapsible bar on the right edge of the viewport that holds
// Profile / RAID / Options / Changelog (see
// views/partials/side-drawer.html - those four buttons used to be
// small circular badges stacked in the top banner's corner; this file
// only owns the drawer's own open/close behavior and its version
// footer. The buttons' own click handlers (opening their respective
// modals) are unchanged and still live in 20-profile.js / 21-raid.js /
// 01-ui-core.js / 15-changelog.js, wired to the same element ids.
(function(){
  const drawer = document.getElementById('side-drawer');
  const toggleBtn = document.getElementById('side-drawer-toggle');
  if(!drawer || !toggleBtn) return;

  function setOpen(open){
    drawer.classList.toggle('open', open);
    toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  toggleBtn.addEventListener('click', () => {
    setOpen(!drawer.classList.contains('open'));
  });

  // Close on outside click/tap, same pattern as the app's other
  // dropdowns (see .build-menu handling in 01-ui-core.js), so the
  // drawer doesn't stay stuck open over the page content.
  document.addEventListener('click', (e) => {
    if(!drawer.classList.contains('open')) return;
    if(drawer.contains(e.target)) return;
    setOpen(false);
  });

  // Close whenever one of the drawer's own buttons opens its modal
  // keeps the drawer from just sitting open behind the modal overlay.
  drawer.querySelectorAll('.side-drawer-item').forEach(btn => {
    btn.addEventListener('click', () => setOpen(false));
  });

  document.addEventListener('keydown', (e) => {
    if(e.key === 'Escape') setOpen(false);
  });

  // Version footer: "Just Loot" / <version> and "Just Build" / <tags>,
  // each on its own line now (see the label/number span split in
  // side-drawer.html), pulled from the same admin-editable settings
  // shown in the Admin Panel -> Site tab (server/routes/site-settings.js)
  // and already surfaced elsewhere in the app - the Community Builds
  // version tag (12-community-builds.js) and the footer disclaimer's
  // tags (14-footer-banner.js). Purely cosmetic, so a failed fetch just
  // leaves the number line blank (and CSS hides the whole row via
  // :has(.side-drawer-version-number:empty) so no stray label-only row
  // is left behind).
  const lootVersionNumberEl = document.getElementById('side-drawer-loot-version-number');
  const buildVersionNumberEl = document.getElementById('side-drawer-build-version-number');
  if(lootVersionNumberEl || buildVersionNumberEl){
    fetch('/api/site-settings')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if(!data) return;
        if(lootVersionNumberEl){
          lootVersionNumberEl.textContent = data.version || '';
        }
        if(buildVersionNumberEl){
          const tags = [data.footerTag1, data.footerTag2].filter(Boolean).join(' ');
          buildVersionNumberEl.textContent = tags || '';
        }
      })
      .catch(() => {});
  }

  // ---- Builders Online ----
  // Heartbeat while the page is visible; the reply is the number of
  // builders seen in the last couple of minutes (server/lib/
  // site-activity.js). A hidden tab stops pinging and drops off.
  const onlineEl = document.getElementById('side-drawer-online');
  const onlineCountEl = document.getElementById('side-drawer-online-count');
  const onlineLabelEl = document.getElementById('side-drawer-online-label');
  let pingTimer = null;
  let pingEvery = 60000;
  function ping(){
    refreshBmc();
    fetch('/api/presence', { method: 'POST', cache: 'no-store' })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if(!data || !onlineEl) return;
        const online = Number(data.online || 0);
        onlineCountEl.textContent = online.toLocaleString();
        // "1 Builder Online", otherwise "Builders".
        if(onlineLabelEl) onlineLabelEl.textContent = online === 1 ? 'Builder Online' : 'Builders Online';
        onlineEl.hidden = false;
        if(data.pingMs >= 15000 && data.pingMs !== pingEvery){
          pingEvery = data.pingMs;
          schedule();
        }
      })
      .catch(() => {});
  }
  // Buy me a coffee (server/lib/bmc.js): shown when an admin turns it on,
  // with the supporter count, refreshed with every presence ping.
  const bmcBtn = document.getElementById('bmc-btn');
  const bmcCountEl = document.getElementById('bmc-count');
  const bmcProgress = document.getElementById('bmc-progress');
  const bmcFill = document.getElementById('bmc-progress-fill');
  const bmcProgressText = document.getElementById('bmc-progress-text');
  const bmcNote = document.getElementById('bmc-note');
  const bmcImg = document.getElementById('bmc-img');
  const bmcFallback = document.getElementById('bmc-fallback');
  let bmcImageOk = false;
  // The BMC button image; if it cannot load, the icon + label come back.
  function showBmcImage(on){
    bmcImageOk = on;
    if(bmcImg) bmcImg.hidden = !on;
    if(bmcFallback) bmcFallback.hidden = on;
    bmcBtn.classList.toggle('has-image', on);
    [bmcProgress, bmcNote].forEach(el => el && el.classList.toggle('bmc-under-image', on));
  }
  if(bmcImg){
    bmcImg.addEventListener('load', () => showBmcImage(true));
    bmcImg.addEventListener('error', () => showBmcImage(false));
  }
  function refreshBmc(){
    if(!bmcBtn) return;
    fetch('/api/bmc', { cache: 'no-store' })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if(!data) return;
        bmcBtn.hidden = !data.enabled;
        if(bmcProgress) bmcProgress.hidden = true;
        if(bmcNote){
          bmcNote.hidden = !(data.enabled && data.note);
          bmcNote.textContent = data.enabled && data.note ? data.note : '';
        }
        if(!data.enabled) return;
        if(data.url) bmcBtn.href = data.url;
        if(bmcImg && data.buttonImage && bmcImg.getAttribute('src') !== data.buttonImage) bmcImg.src = data.buttonImage;
        if(bmcImg && !data.buttonImage) showBmcImage(false);
        // The badge: the total raised (e.g. $125); the tooltip adds supporters and coffees.
        const n = data.supporters;
        bmcCountEl.hidden = data.amount == null;
        if(data.amount != null){
          let money;
          try{
            money = new Intl.NumberFormat('en-US', { style: 'currency', currency: data.currency || 'USD', maximumFractionDigits: data.amount % 1 ? 2 : 0 }).format(data.amount);
          } catch(e){
            money = `${data.amount} ${data.currency || ''}`.trim();
          }
          bmcCountEl.textContent = money;
          const monthName = data.month ? new Date(data.month + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }) : '';
          const tip = `${money}${monthName ? ' in ' + monthName : ''} from ${Number(n || 0).toLocaleString()} supporter${n === 1 ? '' : 's'}`
            + (data.coffees != null ? ` · ${Number(data.coffees).toLocaleString()} coffee${data.coffees === 1 ? '' : 's'}` : '');
          bmcCountEl.title = tip;
          bmcBtn.title = `Support Just Build - ${tip}`;
          // With a goal: a bar under the button, "$12 / $20"; the badge
          // would repeat the amount, so it hides.
          if(data.goal > 0 && bmcProgress){
            const fmt = (v) => {
              try{ return new Intl.NumberFormat('en-US', { style: 'currency', currency: data.currency || 'USD', maximumFractionDigits: v % 1 ? 2 : 0 }).format(v); }
              catch(e){ return String(v); }
            };
            const pct = Math.min(100, Math.round((data.amount / data.goal) * 100));
            bmcFill.style.width = pct + '%';
            bmcProgress.querySelector('.bmc-progress-bar').setAttribute('aria-valuenow', String(pct));
            bmcProgress.classList.toggle('is-full', data.amount >= data.goal);
            bmcProgressText.textContent = `${fmt(data.amount)} / ${fmt(data.goal)}`;
            bmcProgress.title = tip;
            bmcProgress.classList.remove('no-bar');
            bmcProgress.hidden = false;
            bmcCountEl.hidden = true;
          } else if(bmcImageOk && bmcProgress){
            // No goal, but the image has no room for the badge: "$28 raised".
            bmcProgressText.textContent = `${money} raised${monthName ? ' in ' + monthName : ''}`;
            bmcProgress.title = tip;
            bmcProgress.classList.add('no-bar');
            bmcProgress.hidden = false;
          }
        }
      })
      .catch(() => {});
  }
  window.__refreshBmc = refreshBmc;
  function schedule(){
    clearInterval(pingTimer);
    pingTimer = null;
    if(document.visibilityState === 'visible') pingTimer = setInterval(ping, pingEvery);
  }
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'visible') ping();
    schedule();
  });
  ping();
  schedule();

  // The Daily Login Reward is offered in its own modal (34-daily-reward.js).
})();
