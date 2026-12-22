// =========================================================
// BATTLE SIMULATIONS - CALCULATIONS TAB
// =========================================================
// Every formula the Battle Simulations engine (the game's own combat
// code, server/battle-sim) uses for the current setup - your build, the
// selected enemy (Depth / Dummy / PvP opponent) and your pet - with the
// values substituted and the result. Computed server-side by
// POST /api/battle-sim/calcs (server/battle-sim/calcs.js), so the
// numbers are the ones the simulator really uses.
// PLUS-gated like the Damage Breakdown (applyPlusGateState() in
// 16-battle-sims-enemy.js).

let battleSimsCalcsToken = 0;

function renderBattleSimsCalcsTab(){
  const body = document.getElementById('battle-sims-calcs-body');
  if(!body) return;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const req = typeof window.__battleSimsCalcRequest === 'function' ? window.__battleSimsCalcRequest() : null;
  if(!req || !req.slots || !Object.keys(req.slots).length){
    body.innerHTML = '<p class="db-hint">Equip some items to see the calculations for your build.</p>';
    return;
  }
  const token = ++battleSimsCalcsToken;
  const modeLabel = req.mode === 'pvp' ? 'PvP' : (req.mode === 'depth' ? `Depth ${req.depth ? Number(req.depth).toLocaleString('en-US') : '(gear depth)'}` : 'Training Dummy');
  body.innerHTML = `<p class="db-hint">Calculating for <b>${esc(modeLabel)}</b>…</p>`;
  fetch('/api/battle-sim/calcs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req)
  })
    .then(async res => {
      const data = await res.json().catch(() => null);
      if(!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status));
      return data;
    })
    .then(data => {
      if(token !== battleSimsCalcsToken) return;
      const warnings = (data.warnings || []).map(w => `<p class="db-hint">⚠ ${esc(w)}</p>`).join('');
      const intro = `<div class="calcs-toolbar">
          <span class="calcs-context">Enemy: <b>${esc(modeLabel)}</b> · gear depth <b>${Number(data.gearDepth || 0).toLocaleString('en-US')}</b></span>
          <button type="button" class="calcs-refresh-btn" id="battle-sims-calcs-refresh">Refresh</button>
        </div>`;
      const sections = (data.sections || []).map(sec => `
        <section class="calcs-sheet-section">
          <h3 class="calcs-sheet-title">${esc(sec.title)}</h3>
          <div class="calcs-table-wrap">
            <table class="calcs-table">
              <thead><tr><th>Value</th><th>Formula</th><th>With your numbers</th><th>Result</th></tr></thead>
              <tbody>${(sec.rows || []).map(r => `
                <tr>
                  <th scope="row">${esc(r.label)}</th>
                  <td class="calcs-formula">${esc(r.formula)}${r.note ? `<span class="calcs-note">${esc(r.note)}</span>` : ''}</td>
                  <td class="calcs-calc">${esc(r.calc)}</td>
                  <td class="calcs-result">${esc(r.result)}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>`).join('');
      body.innerHTML = intro + warnings + sections;
      const refresh = document.getElementById('battle-sims-calcs-refresh');
      if(refresh) refresh.addEventListener('click', renderBattleSimsCalcsTab);
    })
    .catch(err => {
      if(token !== battleSimsCalcsToken) return;
      body.innerHTML = `<p class="db-hint">Couldn't load the calculations: ${esc(err.message)}</p>
        <button type="button" class="calcs-refresh-btn" id="battle-sims-calcs-refresh">Try again</button>`;
      const refresh = document.getElementById('battle-sims-calcs-refresh');
      if(refresh) refresh.addEventListener('click', renderBattleSimsCalcsTab);
    });
}

// ---- Sub-tab switching (Simulator / Calcs) ----
// Wired here rather than in 16-battle-sims-enemy.js purely so this
// file's own render function is guaranteed loaded before anything
// tries to call it (script order: this file, then 16, in app.ejs).
(function(){
  const simBtn = document.getElementById('battle-sims-subtab-simulator');
  const calcBtn = document.getElementById('battle-sims-subtab-calcs');
  const simPanel = document.getElementById('battle-sims-simulator-panel');
  const calcPanel = document.getElementById('battle-sims-calcs-panel');
  if(!simBtn || !calcBtn || !simPanel || !calcPanel) return;

  let calcsRendered = false;

  function showSimulator(){
    simBtn.classList.add('active'); simBtn.setAttribute('aria-selected','true');
    calcBtn.classList.remove('active'); calcBtn.setAttribute('aria-selected','false');
    simPanel.style.display = '';
    calcPanel.style.display = 'none';
  }
  function showCalcs(){
    calcBtn.classList.add('active'); calcBtn.setAttribute('aria-selected','true');
    simBtn.classList.remove('active'); simBtn.setAttribute('aria-selected','false');
    simPanel.style.display = 'none';
    calcPanel.style.display = '';
    // Re-render every time the tab is opened rather than once, ever
    // this is a reference sheet, cheap to rebuild, and should always
    // reflect the CURRENT build (equipment changes, formula edits from
    // the Access panel, etc.) rather than a stale first-open snapshot.
    renderBattleSimsCalcsTab();
    calcsRendered = true;
  }

  simBtn.addEventListener('click', showSimulator);
  calcBtn.addEventListener('click', () => {
    if(calcBtn.classList.contains('locked')){
      // openPlusRedeemPrompt() is defined in 16-battle-sims-enemy.js
      // a plain global (that file isn't IIFE-wrapped), guarded here
      // since load order between the two isn't load-bearing for this
      // click-time-only call.
      if(typeof openPlusRedeemPrompt === 'function') openPlusRedeemPrompt();
      return;
    }
    showCalcs();
  });

  showSimulator();
})();
