// ---- CANVAS PACK BACKGROUNDS: TERRAZZO, OUTRUN, PHARAOH (2026-09-26) ----
//
// The drawing code is the one from Handoff/previews/new-tiers-preview.html
// with its Effects slider fixed at 100%. It plugs into the runner in
// 31-pack-scenes.js (window.JBPackScenes), which owns the canvas, Image
// mode, Background Blur, reduced motion, the frame budget and the click
// mapping. Effects grow with the tier:
//   - Terrazzo (Common): still speckled stone, painted once.
//   - Outrun (Rare): one slow motion, the neon grid rolls toward you.
//   - Pharaoh (Legendary): hieroglyph wall with streams of sand; a click
//     lights the glyphs around it in gold and bursts sand.
(function(){
  'use strict';
  const api = window.JBPackScenes;
  if(!api) return;
  let ctx = null, W = 0, H = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const bursts = [];

  // COMMON: TERRAZZO (no motion: the scene is drawn once and reused)
  const terrazzo = (function(){
    let img = null;
    return {
      init(){
        img = document.createElement("canvas"); img.width = W; img.height = H;
        const g = img.getContext("2d");
        g.fillStyle = "#2a272c"; g.fillRect(0, 0, W, H);
        for(let i = 0; i < W * H / 40; i++){ g.fillStyle = `rgba(255,255,255,${rnd(.01, .04)})`; g.fillRect(rnd(0, W), rnd(0, H), 1, 1); }
        const cols = ["#e8896a", "#9fb89a", "#e0b85c", "#efe3cf", "#7f8fb3", "#c96f5b", "#5d6a5c"];
        const n = Math.round(W * H / 1100);
        for(let i = 0; i < n; i++){
          const x = rnd(0, W), y = rnd(0, H), r = Math.pow(Math.random(), 2.2) * 22 + 1.5;
          g.fillStyle = cols[(Math.random() * cols.length) | 0];
          g.globalAlpha = rnd(.7, 1);
          g.beginPath();
          const k = 5 + (Math.random() * 4 | 0), a0 = rnd(0, 6.3);
          for(let j = 0; j < k; j++){ const a = a0 + j / k * Math.PI * 2, rr = r * rnd(.6, 1.15); j ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
          g.closePath(); g.fill();
        }
        g.globalAlpha = 1;
        const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.max(W, H) * .8);
        v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.55)");
        g.fillStyle = v; g.fillRect(0, 0, W, H);
      },
      // Nothing moves: paint once, the canvas keeps it until the next init.
      draw(){ if(img){ ctx.drawImage(img, 0, 0); img = null; } }
    };
  })();

  // RARE: OUTRUN (one motion: the grid rolls toward you, the sun's stripes sink)
  const outrun = (function(){
    let stars = [], mtn = [];
    return {
      init(){
        stars = Array.from({length: Math.round(W * H / 3000)}, () => ({ x: rnd(0, W), y: rnd(0, H * .5), a: rnd(.2, .9) }));
        mtn = Array.from({length: 26}, (_, i) => ({ x: i / 25, h: rnd(.04, .16) }));
      },
      draw(t){
        const hz = H * .58;
        const sky = ctx.createLinearGradient(0, 0, 0, hz);
        sky.addColorStop(0, "#0d0221"); sky.addColorStop(.55, "#2b0a4a"); sky.addColorStop(1, "#8a1458");
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, hz);
        stars.forEach(s => { ctx.fillStyle = `rgba(255,220,255,${s.a})`; ctx.fillRect(s.x, s.y, 1.3, 1.3); });
        // sun with stripes sinking through it
        const cx = W * .5, cy = hz - H * .02, R = Math.min(W, H) * .22;
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI, 0); ctx.closePath(); ctx.clip();
        const sg = ctx.createLinearGradient(0, cy - R, 0, cy);
        sg.addColorStop(0, "#ffe66d"); sg.addColorStop(.5, "#ff8c42"); sg.addColorStop(1, "#ff2a6d");
        ctx.fillStyle = sg; ctx.fillRect(cx - R, cy - R, R * 2, R);
        const off = (t * .012) % 18;
        ctx.fillStyle = "#2b0a4a";
        for(let k = 0; k < 9; k++){ const y = cy - R * .55 + k * 18 + off; const hgt = 2 + k * 1.3; if(y < cy) ctx.fillRect(cx - R, y, R * 2, hgt); }
        ctx.restore();
        ctx.globalCompositeOperation = "lighter";
        const glow = ctx.createRadialGradient(cx, cy, R * .8, cx, cy, R * 2.2);
        glow.addColorStop(0, "rgba(255,42,109,.35)"); glow.addColorStop(1, "rgba(255,42,109,0)");
        ctx.fillStyle = glow; ctx.fillRect(0, 0, W, hz);
        ctx.globalCompositeOperation = "source-over";
        // wireframe mountains
        ctx.fillStyle = "#12042a"; ctx.strokeStyle = "rgba(5,217,232,.8)"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, hz);
        mtn.forEach(m => ctx.lineTo(m.x * W, hz - m.h * H * (Math.abs(m.x - .5) > .22 ? 1 : .25)));
        ctx.lineTo(W, hz); ctx.closePath(); ctx.fill(); ctx.stroke();
        // floor grid
        ctx.fillStyle = "#0d0221"; ctx.fillRect(0, hz, W, H - hz);
        ctx.strokeStyle = "rgba(255,42,109,.85)"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(0, hz); ctx.lineTo(W, hz); ctx.stroke();
        const vx = W / 2;
        for(let i = -20; i <= 20; i++){ ctx.beginPath(); ctx.moveTo(vx + i * 12, hz); ctx.lineTo(vx + i * W * .18, H); ctx.stroke(); }
        const phase = (t * .0006) % 1;
        for(let k = 0; k < 14; k++){
          const z = (k + phase) / 14, y = hz + Math.pow(z, 2.2) * (H - hz);
          ctx.globalAlpha = .25 + z * .75; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        const fog = ctx.createLinearGradient(0, hz - 20, 0, hz + 60);
        fog.addColorStop(0, "rgba(255,42,109,0)"); fog.addColorStop(.4, "rgba(255,42,109,.35)"); fog.addColorStop(1, "rgba(13,2,33,0)");
        ctx.fillStyle = fog; ctx.fillRect(0, hz - 20, W, 80);
      }
    };
  })();

  // LEGENDARY: PHARAOH (falling sand, hieroglyphs; click lights them up)
  const pharaoh = (function(){
    let wall = null, glyphs = [], sand = [], grains = [];
    function glyph(g, kind, x, y, s){
      g.save(); g.translate(x, y); g.lineWidth = Math.max(1.2, s * .08); g.lineCap = "round";
      g.beginPath();
      if(kind === 0){ g.ellipse(0, 0, s * .45, s * .22, 0, 0, 7); g.moveTo(s * .08, 0); g.arc(0, 0, s * .08, 0, 7); g.moveTo(-s * .1, s * .2); g.lineTo(-s * .2, s * .5); }  // eye
      else if(kind === 1){ g.ellipse(0, -s * .28, s * .16, s * .2, 0, 0, 7); g.moveTo(0, -s * .08); g.lineTo(0, s * .5); g.moveTo(-s * .3, 0); g.lineTo(s * .3, 0); } // ankh
      else if(kind === 2){ g.moveTo(-s * .4, 0); for(let i = 0; i < 5; i++) g.lineTo(-s * .4 + (i + .5) * s * .16, i % 2 ? s * .08 : -s * .08); }  // water
      else if(kind === 3){ g.moveTo(-s * .3, s * .4); g.quadraticCurveTo(-s * .1, -s * .3, s * .25, -s * .35); g.moveTo(s * .25, -s * .35); g.lineTo(s * .4, -s * .25); g.moveTo(-s * .05, 0); g.lineTo(s * .3, s * .4); } // bird
      else { g.moveTo(0, s * .5); g.lineTo(0, -s * .4); g.moveTo(0, -s * .4); g.quadraticCurveTo(s * .3, -s * .2, 0, -s * .05); } // reed
      g.stroke(); g.restore();
    }
    return {
      init(){
        wall = document.createElement("canvas"); wall.width = W; wall.height = H;
        const g = wall.getContext("2d");
        const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#6b4a26"); bg.addColorStop(1, "#3a2614");
        g.fillStyle = bg; g.fillRect(0, 0, W, H);
        for(let i = 0; i < W * H / 60; i++){ g.fillStyle = `rgba(${200 + rnd(-30, 30) | 0},${150 + rnd(-30, 30) | 0},90,${rnd(.02, .06)})`; g.fillRect(rnd(0, W), rnd(0, H), 2, 2); }
        // stone blocks
        g.strokeStyle = "rgba(0,0,0,.35)"; g.lineWidth = 2;
        for(let y = 0; y < H; y += 90){ g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); for(let x = (y / 90) % 2 ? 60 : 0; x < W; x += 160){ g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 90); g.stroke(); } }
        // glyph columns
        // painted registers: blue / red bands between rows of glyphs
        glyphs = [];
        const s = 38, rowH = 78;
        for(let y = 0, r = 0; y < H; y += rowH, r++){
          g.fillStyle = r % 2 ? "rgba(31,63,160,.45)" : "rgba(160,40,30,.4)"; g.fillRect(0, y, W, 5);
          g.fillStyle = "rgba(231,184,74,.35)"; g.fillRect(0, y + 5, W, 2);
          for(let x = 44; x < W - 20; x += 64) glyphs.push({ x: x + (r % 2) * 32, y: y + rowH / 2 + 4, k: (Math.random() * 5) | 0, lit: 0 });
        }
        // column dividers
        g.fillStyle = "rgba(20,10,4,.3)";
        for(let x = 12; x < W; x += 64 * 4) g.fillRect(x, 0, 3, H);
        g.strokeStyle = "rgba(24,12,4,.75)";
        glyphs.forEach(q => glyph(g, q.k, q.x, q.y, s));
        g.strokeStyle = "rgba(240,200,120,.28)";
        glyphs.forEach(q => glyph(g, q.k, q.x + 1.5, q.y + 1.5, s));
        // soft light falling in from above, darker corners
        const lt = g.createRadialGradient(W / 2, -H * .2, 0, W / 2, -H * .2, Math.max(W, H) * 1.1);
        lt.addColorStop(0, "rgba(255,200,120,.22)"); lt.addColorStop(.6, "rgba(0,0,0,0)"); lt.addColorStop(1, "rgba(0,0,0,.45)");
        g.fillStyle = lt; g.fillRect(0, 0, W, H);
        sand = Array.from({length: 5}, () => ({ x: rnd(W * .1, W * .9), w: rnd(1, 3) }));
        grains = [];
      },
      draw(t, dt){
        ctx.drawImage(wall, 0, 0);
        ctx.globalCompositeOperation = "lighter";
        // lit glyphs (click)
        glyphs.forEach(q => {
          if(q.lit <= 0) return;
          q.lit = Math.max(0, q.lit - dt / 2600);
          ctx.strokeStyle = `rgba(255,215,120,${q.lit})`; ctx.shadowColor = "#ffcc66"; ctx.shadowBlur = 16 * q.lit;
          glyph(ctx, q.k, q.x, q.y, 38);
        });
        ctx.shadowBlur = 0;
        ctx.globalCompositeOperation = "source-over";
        // falling sand streams from cracks in the ceiling
        sand.forEach(s => {
          const gg = ctx.createLinearGradient(0, 0, 0, H);
          gg.addColorStop(0, "rgba(230,190,120,.5)"); gg.addColorStop(1, "rgba(230,190,120,0)");
          ctx.fillStyle = gg; ctx.fillRect(s.x, 0, s.w, H * .8);
          if(Math.random() < dt * .02) grains.push({ x: s.x + rnd(-2, 2), y: rnd(0, H * .6), vx: rnd(-.01, .01), vy: rnd(.1, .2), t: 0 });
        });
        grains = grains.filter(p => (p.t += dt) < 3000 && p.y < H);
        ctx.fillStyle = "rgba(240,200,130,.7)";
        grains.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; ctx.fillRect(p.x, p.y, 1.5, 1.5); });
        // click: a burst of sand
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; if(b.age > 1400){ bursts.splice(i, 1); continue; }
          b.bits.forEach(q => { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += .0006 * dt; ctx.fillStyle = `rgba(255,215,140,${1 - b.age / 1400})`; ctx.fillRect(q.x, q.y, 2, 2); });
        }
      },
      burst(b){
        glyphs.forEach(q => { const d = Math.hypot(q.x - b.x, q.y - b.y); if(d < 170) q.lit = Math.max(q.lit, 1 - d / 220); });
        b.bits = Array.from({length: 50}, () => { const a = rnd(0, 6.3), v = rnd(.05, .3); return { x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - .1 }; });
      }
    };
  })();

  const SCENES = { terrazzo, outrun, pharaoh };
  function bind(v){ ctx = v.ctx; W = v.W; H = v.H; }
  Object.keys(SCENES).forEach(key => {
    const sc = SCENES[key];
    api.add(key, {
      init(v){ bind(v); bursts.length = 0; sc.init(); },
      draw(t, dt, v){ bind(v); sc.draw(t, dt); },
      click: sc.burst ? (x, y) => {
        const b = { x, y, age: 0 };
        sc.burst(b);
        bursts.push(b); if(bursts.length > 8) bursts.shift();
      } : null
    });
  });
})();
