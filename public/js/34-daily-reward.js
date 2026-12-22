  // ---- DAILY LOGIN REWARD ----
  // The server sends today's unclaimed reward with the page
  // (session.dailyReward, server/lib/daily-reward.js: { day, multiplier,
  // spins, praise, week }). It is offered here in a modal; nothing is
  // paid until Claim (POST /api/daily-reward/claim). Closing it without
  // claiming keeps the offer, and it shows again on the next visit that
  // day. The menu's Daily Login item opens it any time (fresh state from
  // GET /api/daily-reward), also after claiming or if a claim failed.
  (function(){
    const overlay = document.getElementById('daily-reward-overlay');
    const reward = window.__SESSION__ && window.__SESSION__.dailyReward;
    if(!overlay) return;
    const COIN = { spins: '/images/coins/spin-coin.webp', praise: '/images/coins/praise-coin.webp' };
    const claimBtn = document.getElementById('daily-reward-claim');
    const closeBtn = document.getElementById('daily-reward-close');
    const statusEl = document.getElementById('daily-reward-status');
    const drawerBtn = document.getElementById('open-daily-reward-btn');
    let claimed = false;

    const mult = m => Math.round(Number(m) * 100) / 100;
    function coin(kind, amount, big){
      const wrap = document.createElement('div');
      wrap.className = 'daily-reward-coin' + (big ? ' is-big' : '');
      const img = document.createElement('img');
      img.src = COIN[kind];
      img.alt = '';
      img.decoding = 'async';
      const txt = document.createElement('span');
      txt.className = 'daily-reward-coin-amount';
      txt.textContent = '+' + Number(amount).toLocaleString('en-US');
      const lbl = document.createElement('span');
      lbl.className = 'daily-reward-coin-label';
      lbl.textContent = kind === 'spins' ? (amount === 1 ? 'Spin' : 'Spins') : 'Praise';
      wrap.append(img, txt, lbl);
      return wrap;
    }

    function setClaimState(r){
      claimed = !r.claimable;
      overlay.classList.toggle('is-claimed', claimed);
      claimBtn.disabled = claimed || !r.enabled;
      claimBtn.textContent = claimed ? 'Claimed today' : 'Claim';
      statusEl.dataset.kind = '';
      statusEl.textContent = !r.enabled ? 'Daily rewards are turned off right now.'
        : claimed ? 'Come back tomorrow for Day ' + (r.day + 1) + '.' : '';
      if(drawerBtn) drawerBtn.classList.toggle('has-reward', !!(r.enabled && r.claimable));
    }

    function render(r){
      const body = overlay.querySelector('.daily-reward-body');
      body.classList.toggle('is-off', !r.enabled);
      if(!r.enabled){ setClaimState(r); return; }
      document.getElementById('daily-reward-day-label').textContent = 'Day ' + r.day;
      const m = document.getElementById('daily-reward-mult');
      m.hidden = !(Number(r.multiplier) > 1);
      m.textContent = 'x' + mult(r.multiplier);
      const coins = document.getElementById('daily-reward-coins');
      coins.textContent = '';
      if(r.spins) coins.appendChild(coin('spins', r.spins, true));
      if(r.praise) coins.appendChild(coin('praise', r.praise, true));
      const week = document.getElementById('daily-reward-week');
      week.textContent = '';
      (r.week || []).forEach(d => {
        const li = document.createElement('li');
        li.className = 'daily-reward-cell' + (d.done ? ' is-done' : '') + (d.today ? ' is-today' : '');
        const head = document.createElement('span');
        head.className = 'daily-reward-cell-day';
        head.textContent = 'Day ' + d.day;
        li.appendChild(head);
        [['spins', d.spins], ['praise', d.praise]].forEach(([kind, n]) => {
          if(!n) return;
          const row = document.createElement('span');
          row.className = 'daily-reward-cell-row';
          const img = document.createElement('img');
          img.src = COIN[kind];
          img.alt = kind === 'spins' ? 'Spins' : 'Praise';
          img.decoding = 'async';
          row.append(img, document.createTextNode(Number(n).toLocaleString('en-US')));
          li.appendChild(row);
        });
        if(d.done){
          const tick = document.createElement('span');
          tick.className = 'daily-reward-cell-tick';
          tick.setAttribute('aria-label', 'Claimed');
          tick.textContent = '✓';
          li.appendChild(tick);
        }
        week.appendChild(li);
      });
      setClaimState(r);
    }

    // Menu item: the current state from the server, claimed or not.
    async function openFromServer(){
      statusEl.textContent = 'Loading…';
      statusEl.dataset.kind = '';
      open();
      try{
        const res = await fetch('/api/daily-reward', { cache: 'no-store' });
        const body = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(body.error || 'Could not load the daily reward.');
        render(body);
      } catch(err){
        statusEl.textContent = err.message === 'Failed to fetch' ? 'Could not reach the server.' : err.message;
        statusEl.dataset.kind = 'error';
      }
    }

    function open(){
      overlay.classList.add('open');
      if(claimBtn && !claimed) claimBtn.focus({ preventScroll: true });
    }
    function close(){ overlay.classList.remove('open'); }

    // New balances everywhere they are shown (same ids the Shop and the
    // spin modal update).
    function applyBalances(body){
      if(Number.isFinite(body.totalSpins) && typeof window.__setSpinsLeft === 'function') window.__setSpinsLeft(body.totalSpins);
      if(Number.isFinite(body.totalPraise)){
        if(window.__SESSION__) window.__SESSION__.praise = body.totalPraise;
        ['praise-balance-value', 'shop-praise-value'].forEach(id => {
          const el = document.getElementById(id);
          if(el) el.textContent = body.totalPraise;
        });
      }
    }

    async function claim(){
      if(claimed) return;
      claimBtn.disabled = true;
      statusEl.textContent = 'Claiming…';
      statusEl.dataset.kind = '';
      try{
        const res = await fetch('/api/daily-reward/claim', { method: 'POST' });
        const body = await res.json().catch(() => ({}));
        if(!res.ok) throw new Error(body.error || 'Could not claim.');
        claimed = true;
        applyBalances(body);
        const parts = [];
        if(body.spins) parts.push(`+${body.spins} Spin${body.spins === 1 ? '' : 's'}`);
        if(body.praise) parts.push(`+${body.praise} Praise`);
        statusEl.textContent = 'Claimed! ' + parts.join(', ');
        statusEl.dataset.kind = 'ok';
        claimBtn.textContent = 'Claimed today';
        overlay.querySelector('.daily-reward-cell.is-today')?.classList.add('is-done');
        overlay.classList.add('is-claimed');
        if(drawerBtn) drawerBtn.classList.remove('has-reward');
        if(window.__SESSION__) window.__SESSION__.dailyReward = null;
        setTimeout(close, 1600);
      } catch(err){
        statusEl.textContent = err.message === 'Failed to fetch' ? 'Could not reach the server.' : err.message;
        statusEl.dataset.kind = 'error';
        claimBtn.disabled = false;
      }
    }

    if(closeBtn) closeBtn.addEventListener('click', close);
    overlay.addEventListener('click', e => { if(e.target === overlay) close(); });
    document.addEventListener('keydown', e => { if(e.key === 'Escape' && overlay.classList.contains('open')) close(); });
    if(claimBtn) claimBtn.addEventListener('click', claim);

    const session = window.__SESSION__ || {};
    if(drawerBtn && session.loggedIn && (session.hasAccess || session.isAdmin)){
      drawerBtn.hidden = false;
      drawerBtn.addEventListener('click', openFromServer);
    }
    if(!reward || !(reward.spins || reward.praise)) return;
    render(Object.assign({ enabled: true, claimable: true }, reward));
    // After the page has settled, so it doesn't fight the first paint.
    setTimeout(open, 600);
  })();
