// ---- JACKPOT WIN: MEGA GIGA FRITTO JACKPOT WIN ----
//
// Built from Handoff/previews/prismatic-void-preview.html ("Jackpot
// win"). When a spin lands on the Jackpot tier (28-spins.js calls
// window.JBJackpotWin.play(text)), a banner covers the page over
// fireworks in every color, whatever theme the winner has. It is its own
// overlay and canvas (style.css, JACKPOT WIN), above the spin modal; it
// goes away by itself after ~6 s, or on a click / Escape. Under reduced
// motion the banner shows without fireworks.
(function(){
  'use strict';
  const HUES = [318, 276, 222, 192, 158, 58, 30];
  const rnd = (a, b) => a + Math.random() * (b - a);
  const hsla = (h, l, a) => `hsla(${h},100%,${l}%,${a})`;
  const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function sprite(color, size){
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'); const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, color); grd.addColorStop(.35, color.replace(/[\d.]+\)$/, '.35)')); grd.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = grd; g.fillRect(0, 0, size, size);
    return c;
  }
  let hs = null, white = null;

  let jp = null, sub = null, cv = null, ctx = null;
  let W = 0, H = 0, DPR = 1, raf = 0, last = 0, winT = 0, nextRocket = 0, hideTimer = 0;
  let rockets = [], fw = [], fwFlash = [], fwWave = [];

  function build(){
    if(jp) return;
    hs = HUES.map(h => sprite(`hsla(${h},100%,70%,1)`, 48));
    white = sprite('rgba(255,255,255,1)', 48);
    jp = document.createElement('div');
    jp.className = 'jp-win';
    jp.setAttribute('role', 'alert');
    const inner = document.createElement('div'); inner.className = 'jp-win-in';
    const badge = document.createElement('div'); badge.className = 'jp-win-badge'; badge.textContent = '✦ Jackpot · 0.01% ✦';
    const banner = document.createElement('div'); banner.className = 'jp-win-banner';
    ['Mega Giga', 'Fritto', 'Jackpot Win'].forEach((t, i) => { if(i) banner.appendChild(document.createElement('br')); banner.appendChild(document.createTextNode(t)); });
    sub = document.createElement('div'); sub.className = 'jp-win-sub';
    inner.append(badge, banner, sub);
    jp.appendChild(inner);
    cv = document.createElement('canvas'); cv.className = 'jp-win-fw'; cv.setAttribute('aria-hidden', 'true');
    ctx = cv.getContext('2d');
    document.body.append(jp, cv);
    jp.addEventListener('click', hide);
    cv.addEventListener('click', hide);
    document.addEventListener('keydown', e => { if(e.key === 'Escape' && jp.classList.contains('on')) hide(); });
    window.addEventListener('resize', () => { if(raf) resize(); });
  }
  function resize(){
    DPR = Math.min(window.devicePixelRatio || 1, 1.75);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  function explode(x, y, h){
    const n = W < 700 ? 46 : 72, rainbow = Math.random() < .4;
    for(let i = 0; i < n; i++){
      const a = rnd(0, Math.PI * 2), sp = rnd(.06, .34);
      fw.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, h: rainbow ? i % 7 : h, age: 0, max: rnd(1100, 1900), ck: Math.random() < .22 });
    }
    fwFlash.push({ x, y, h, age: 0 });
    fwWave.push({ x, y, h, age: 0 });
  }
  function frame(now){
    const dt = Math.min(50, now - last); last = now;
    if(winT){
      winT += dt; nextRocket -= dt;
      if(winT < 6500 && nextRocket <= 0){
        nextRocket = rnd(130, 280);
        rockets.push({ x: rnd(W * .08, W * .92), y: H + 10, vy: -rnd(.72, 1.02), ty: rnd(H * .1, H * .5), h: (Math.random() * 7) | 0, tr: [] });
      }
      if(winT > 10000) winT = 0;
    }
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    for(let i = rockets.length - 1; i >= 0; i--){
      const k = rockets[i]; k.y += k.vy * dt; k.vy += .00032 * dt;
      k.tr.push([k.x, k.y]); if(k.tr.length > 10) k.tr.shift();
      if(k.y <= k.ty || k.vy >= -.12){ explode(k.x, k.y, k.h); rockets.splice(i, 1); continue; }
      ctx.strokeStyle = 'rgba(255,240,200,.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); k.tr.forEach((q, j) => j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
      ctx.drawImage(white, k.x - 8, k.y - 8, 16, 16);
    }
    for(let i = fwWave.length - 1; i >= 0; i--){
      const w = fwWave[i]; w.age += dt; const life = w.age / 800; if(life >= 1){ fwWave.splice(i, 1); continue; }
      ctx.strokeStyle = hsla(HUES[w.h], 70, (1 - life) * .6); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(w.x, w.y, 20 + life * 150, 0, 7); ctx.stroke();
    }
    for(let i = fwFlash.length - 1; i >= 0; i--){
      const f = fwFlash[i]; f.age += dt; const life = f.age / 650; if(life >= 1){ fwFlash.splice(i, 1); continue; }
      const z = 150 * (1 - life * .4); ctx.globalAlpha = (1 - life) * .9;
      ctx.drawImage(white, f.x - z / 4, f.y - z / 4, z / 2, z / 2);
      ctx.drawImage(hs[f.h], f.x - z / 2, f.y - z / 2, z, z);
    }
    ctx.globalAlpha = 1;
    for(let i = fw.length - 1; i >= 0; i--){
      const p = fw[i]; p.age += dt; if(p.age >= p.max){ fw.splice(i, 1); continue; }
      const drag = Math.pow(.985, dt / 16); p.vx *= drag; p.vy *= drag; p.vy += .00015 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.age / p.max;
      ctx.drawImage(hs[p.h], p.x - 8, p.y - 8, 16, 16);
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(p.x - .9, p.y - .9, 1.8, 1.8);
      if(p.ck && Math.sin(p.age * .06) > .3) ctx.drawImage(white, p.x - 5, p.y - 5, 10, 10);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if(winT || rockets.length || fw.length || fwFlash.length || fwWave.length) raf = requestAnimationFrame(frame);
    else { raf = 0; ctx.clearRect(0, 0, W, H); cv.classList.remove('on'); }
  }
  function hide(){
    if(!jp) return;
    clearTimeout(hideTimer);
    jp.classList.remove('on');
    // Rockets already up still burst; no new ones.
    winT = 0;
  }
  function play(text){
    build();
    sub.textContent = text || '';
    jp.classList.remove('on'); void jp.offsetWidth; jp.classList.add('on');
    clearTimeout(hideTimer); hideTimer = setTimeout(hide, 6200);
    if(reduce()) return;
    resize();
    cv.classList.add('on');
    winT = 1; nextRocket = 0;
    if(!raf){ last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  window.JBJackpotWin = { play, hide };
})();
