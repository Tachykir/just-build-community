// ---- CANVAS PACK BACKGROUNDS, CELESTIAL TIER (2026-09-26):
// Seraphim, Zodiac, Event Horizon, Tsukuyomi ----
//
// The drawing code is the one from
// Handoff/previews/celestial-packs-preview.html with its Effects slider
// fixed at 100%. It plugs into the runner in 31-pack-scenes.js
// (window.JBPackScenes), which owns the canvas, Image mode, Background
// Blur, reduced motion, the frame budget and the click mapping.
//
// Above Mythic, so each scene does more than the older packs:
//   - parallax: the scene follows the pointer a little (mouse only),
//   - a trail behind the cursor (mouse only),
//   - a big moment every ~14 s; while it plays <html> has .cel-ev and
//     the frames light up with it (style.css, THE CELESTIAL PACKS):
//     Seraphim a pillar of light, Zodiac a meteor shower, Event Horizon
//     polar jets and a gravitational wave, Tsukuyomi a golden dragon
//     chasing its pearl, then fireworks (hanabi) reflected in the water.
//   - click: wings of light / a new constellation / matter spiralling in /
//     a burst of sakura petals (on the water: a koi leaps out).
(function(){
  'use strict';
  const api = window.JBPackScenes;
  if(!api) return;
  const root = document.documentElement;
  let ctx = null, W = 0, H = 0, OX = 0, OY = 0;
  const FX = 1;
  const fine = window.matchMedia('(pointer: fine)');
  const rnd = (a, b) => a + Math.random() * (b - a);
  function sprite(color, size){
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d"); const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, color); grd.addColorStop(.35, color.replace(/[\d.]+\)$/, ".35)")); grd.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
    g.fillStyle = grd; g.fillRect(0, 0, size, size);
    return c;
  }
  const bursts = [];
  // Pointer parallax (-1..1, eased), cursor trail and the big moment
  // (EV: 0 = none, else ms since it started).
  let PX = 0, PY = 0, tPX = 0, tPY = 0;
  const trail = [];
  let EV = 0, nextEv = 6000;
  const EV_LEN = 2600;
  let current = null;

  // 1. SERAPHIM
  const seraph = (function(){
    const mote = sprite("rgba(255,236,190,1)", 48);
    let feathers = [], motes = [];
    function feather(fromTop){
      return { x: rnd(0, W), y: fromTop ? rnd(-H * .3, -20) : rnd(0, H), len: rnd(18, 38), rot: rnd(0, 6.3), vr: rnd(-.0012, .0012),
        vy: rnd(.012, .03), sway: rnd(20, 60), ph: rnd(0, 6.3), a: rnd(.35, .8) };
    }
    function drawFeather(f, x, y, alpha){
      ctx.save(); ctx.translate(x, y); ctx.rotate(f.rot); ctx.globalAlpha = alpha;
      const L = f.len, w = L * .28;
      const g = ctx.createLinearGradient(0, -L/2, 0, L/2);
      g.addColorStop(0, "rgba(255,255,250,.95)"); g.addColorStop(1, "rgba(255,226,160,.55)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, -L/2);
      ctx.bezierCurveTo(w, -L * .25, w * .8, L * .25, 0, L/2);
      ctx.bezierCurveTo(-w * .7, L * .2, -w, -L * .3, 0, -L/2); ctx.fill();
      ctx.strokeStyle = "rgba(200,170,110,.7)"; ctx.lineWidth = .8;
      ctx.beginPath(); ctx.moveTo(0, -L/2); ctx.quadraticCurveTo(w * .15, 0, 0, L/2 + 4); ctx.stroke();
      ctx.restore();
    }
    return {
      event(){ this.evX = rnd(W * .2, W * .8); this.evMotes = Array.from({length: 40}, () => ({ dx: rnd(-.6, .6), y: rnd(0, H), v: rnd(.3, 1.2) })); },
      trail: { color: "rgba(255,236,190,1)" },
      init(){
        feathers = Array.from({length: Math.round(Math.min(34, W / 45))}, () => feather(false));
        motes = Array.from({length: Math.round(Math.min(90, W * H / 14000))}, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(1, 3), ph: rnd(0, 6.3), s: rnd(.004, .015) }));
      },
      draw(t, dt){
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "#3a3560"); g.addColorStop(.35, "#171a33"); g.addColorStop(1, "#07080f");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = "lighter";
        // light from above: a fan of god rays from a point over the page
        const ox = W * .5 + PX * 40, oy = -H * .25;
        for(let i = 0; i < 9; i++){
          const a = Math.PI / 2 + (i - 4) * .13 + Math.sin(t * .00021 + i * 2.1) * .04;
          const w = .035 + .02 * Math.sin(t * .0005 + i);
          const len = H * 1.5;
          ctx.fillStyle = `rgba(255,236,190,${(.045 + .03 * Math.sin(t * .0007 + i * 1.3)) * FX})`;
          ctx.beginPath(); ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Math.cos(a - w) * len, oy + Math.sin(a - w) * len);
          ctx.lineTo(ox + Math.cos(a + w) * len, oy + Math.sin(a + w) * len); ctx.closePath(); ctx.fill();
        }
        const top = ctx.createRadialGradient(ox, 0, 0, ox, 0, H * .7);
        top.addColorStop(0, `rgba(255,240,200,${.28 * FX})`); top.addColorStop(1, "rgba(255,240,200,0)");
        ctx.fillStyle = top; ctx.fillRect(0, 0, W, H);
        motes.forEach(m => {
          m.y -= m.s * dt; if(m.y < -5){ m.y = H + 5; m.x = rnd(0, W); }
          ctx.globalAlpha = Math.min(1, (.3 + .7 * Math.abs(Math.sin(t * .0012 + m.ph))) * FX);
          const s = m.r * 5; ctx.drawImage(mote, m.x - s/2, m.y - s/2, s, s);
        });
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        feathers.forEach(f => {
          f.y += f.vy * dt; f.rot += f.vr * dt;
          if(f.y - f.len > H){ Object.assign(f, feather(true)); }
          const depth = f.len / 38;
          drawFeather(f, f.x + Math.sin(t * .0007 + f.ph) * f.sway + PX * 30 * depth, f.y + PY * 18 * depth, f.a * Math.min(1, FX));
        });
        // the big moment: a pillar of light descends, motes rise in it
        if(EV){
          const k = EV / EV_LEN, grow = Math.min(1, k * 3), fade = k < .7 ? 1 : 1 - (k - .7) / .3;
          const bx = this.evX, w = 40 + 140 * grow;
          ctx.globalCompositeOperation = "lighter";
          const pg = ctx.createLinearGradient(bx - w, 0, bx + w, 0);
          pg.addColorStop(0, "rgba(255,236,190,0)"); pg.addColorStop(.5, `rgba(255,250,235,${.45 * fade * FX})`); pg.addColorStop(1, "rgba(255,236,190,0)");
          ctx.fillStyle = pg; ctx.fillRect(bx - w, 0, w * 2, H * grow);
          const core = ctx.createLinearGradient(bx - 8, 0, bx + 8, 0);
          core.addColorStop(0, "rgba(255,255,255,0)"); core.addColorStop(.5, `rgba(255,255,255,${.8 * fade * FX})`); core.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = core; ctx.fillRect(bx - 8, 0, 16, H * grow);
          this.evMotes.forEach(m => { m.y -= m.v * 16; if(m.y < 0) m.y = H; ctx.globalAlpha = fade * Math.min(1, FX); ctx.drawImage(mote, bx + m.dx * w - 6, m.y - 6, 12, 12); });
          ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
        }
        // click: two wings of light open from the point, feathers fan out
        ctx.globalCompositeOperation = "lighter";
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; const life = b.age / 2000; if(life > 1){ bursts.splice(i, 1); continue; }
          const open = Math.sin(Math.min(1, life * 1.6) * Math.PI / 2), fade = 1 - life;
          const rg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, 90);
          rg.addColorStop(0, `rgba(255,248,225,${.7 * fade * FX})`); rg.addColorStop(1, "rgba(255,230,160,0)");
          ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(b.x, b.y, 90, 0, Math.PI * 2); ctx.fill();
          for(const side of [-1, 1]){
            for(let k = 0; k < 9; k++){
              const a = -Math.PI / 2 + side * (.35 + k * .17 * open);
              const L = (60 + k * 9) * open;
              ctx.strokeStyle = `rgba(255,240,200,${.55 * fade * FX})`; ctx.lineWidth = 3 - k * .2;
              ctx.beginPath(); ctx.moveTo(b.x, b.y);
              ctx.quadraticCurveTo(b.x + side * L * .5, b.y - L * .75, b.x + Math.cos(a) * L * side * side, b.y + Math.sin(a) * L * .9);
              ctx.stroke();
            }
          }
        }
        ctx.globalCompositeOperation = "source-over";
      }
    };
  })();

  // 2. ZODIAC
  const zodiac = (function(){
    const GLYPHS = ["♈","♉","♊","♋","♌","♍","♎","♏","♐","♑","♒","♓"];
    const starS = sprite("rgba(210,235,255,1)", 32);
    let stars, field, figs = [], nextFig = 0;
    function makeFig(x, y, size){
      const n = 5 + (Math.random() * 3 | 0), pts = [];
      let px = x, py = y;
      for(let i = 0; i < n; i++){ pts.push([px, py]); const a = rnd(0, 6.3); px += Math.cos(a) * rnd(.3, .7) * size; py += Math.sin(a) * rnd(.3, .6) * size; }
      return { pts, age: 0, life: 7000 };
    }
    function drawFig(f, dt){
      f.age += dt; const p = f.age / f.life;
      const drawn = Math.min(1, p * 2.5) * (f.pts.length - 1);
      const fade = p > .75 ? 1 - (p - .75) / .25 : 1;
      ctx.strokeStyle = `rgba(169,220,255,${.5 * fade * FX})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(f.pts[0][0], f.pts[0][1]);
      for(let i = 1; i <= Math.floor(drawn); i++) ctx.lineTo(f.pts[i][0], f.pts[i][1]);
      const k = Math.floor(drawn), frac = drawn - k;
      if(k < f.pts.length - 1){ const a = f.pts[k], b = f.pts[k + 1]; ctx.lineTo(a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac); }
      ctx.stroke();
      f.pts.forEach((q, i) => { if(i <= drawn + .01){ ctx.globalAlpha = fade * Math.min(1, FX); ctx.drawImage(starS, q[0] - 9, q[1] - 9, 18, 18); } });
      ctx.globalAlpha = 1;
      return p < 1;
    }
    return {
      init(){
        field = document.createElement("canvas"); field.width = W; field.height = H;
        const s = field.getContext("2d");
        const bg = s.createRadialGradient(W * .5, H * .45, 0, W * .5, H * .45, Math.max(W, H) * .75);
        bg.addColorStop(0, "#0f2152"); bg.addColorStop(.6, "#061030"); bg.addColorStop(1, "#02061a");
        s.fillStyle = bg; s.fillRect(0, 0, W, H);
        for(let i = 0; i < W * H / 1800; i++){ s.fillStyle = `rgba(220,235,255,${rnd(.08, .6)})`; s.fillRect(rnd(0, W), rnd(0, H), rnd(.5, 1.5), rnd(.5, 1.5)); }
        stars = Array.from({length: 40}, () => ({ x: rnd(0, W), y: rnd(0, H), ph: rnd(0, 6.3), r: rnd(8, 16) }));
        figs = []; nextFig = 0;
      },
      draw(t, dt){
        ctx.drawImage(field, PX * -8, PY * -6);
        const cx = W * .5 + PX * 22, cy = H * .55 + PY * 14, R = Math.min(W, H) * (W < 700 ? .46 : .42);
        const rot = t * .000025;
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
        ctx.strokeStyle = `rgba(169,220,255,${.22 * FX})`; ctx.lineWidth = 1;
        [1, .86, .7, .3].forEach(k => { ctx.beginPath(); ctx.arc(0, 0, R * k, 0, Math.PI * 2); ctx.stroke(); });
        for(let i = 0; i < 360; i += 2){
          const a = i * Math.PI / 180, l = i % 30 === 0 ? .14 : i % 10 === 0 ? .06 : .03;
          ctx.globalAlpha = (i % 30 === 0 ? .5 : .28) * Math.min(1, FX);
          ctx.beginPath(); ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R); ctx.lineTo(Math.cos(a) * R * (1 - l), Math.sin(a) * R * (1 - l)); ctx.stroke();
        }
        const lit = EV ? Math.sin(Math.min(1, EV / EV_LEN) * Math.PI) : 0;
        ctx.globalAlpha = Math.min(1, (.55 + .45 * lit) * FX);
        ctx.fillStyle = lit > .05 ? "#ffffff" : "#cfe9ff";
        if(lit > .05){ ctx.shadowColor = "#a9dcff"; ctx.shadowBlur = 14 * lit; } ctx.font = `${Math.round(R * .08)}px "Segoe UI Symbol", "Noto Sans Symbols", serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        GLYPHS.forEach((g, i) => { const a = (i + .5) / 12 * Math.PI * 2; ctx.fillText(g + "\uFE0E", Math.cos(a) * R * .78, Math.sin(a) * R * .78); });
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1; ctx.restore();
        // counter-rotating inner ring (the ecliptic)
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-rot * 3);
        ctx.setLineDash([2, 7]); ctx.strokeStyle = `rgba(255,230,170,${.25 * FX})`;
        ctx.beginPath(); ctx.ellipse(0, 0, R * .55, R * .2, .4, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        ctx.restore();
        ctx.globalCompositeOperation = "lighter";
        stars.forEach(s => { const a = (.3 + .7 * Math.abs(Math.sin(t * .0011 + s.ph))) * Math.min(1, FX); ctx.globalAlpha = a; ctx.drawImage(starS, s.x - s.r/2, s.y - s.r/2, s.r, s.r); });
        ctx.globalAlpha = 1;
        nextFig -= dt;
        if(nextFig <= 0 && figs.length < 3){ figs.push(makeFig(rnd(W * .1, W * .8), rnd(H * .1, H * .8), Math.min(W, H) * .18)); nextFig = rnd(1800, 3200); }
        figs = figs.filter(f => drawFig(f, dt));
        for(let i = bursts.length - 1; i >= 0; i--){ if(!drawFig(bursts[i].fig, dt)) bursts.splice(i, 1); }
        // the big moment: a meteor shower
        (this.meteors || []).forEach(m => {
          m.t += dt; if(m.t < 0 || m.t > m.life) return;
          const k = m.t / m.life, x = m.x + m.vx * m.t, y = m.y + m.vy * m.t;
          const tl = 160, a = Math.sin(k * Math.PI) * FX;
          const g = ctx.createLinearGradient(x, y, x - m.vx / Math.hypot(m.vx, m.vy) * tl, y - m.vy / Math.hypot(m.vx, m.vy) * tl);
          g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, "rgba(169,220,255,0)");
          ctx.strokeStyle = g; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - m.vx / Math.hypot(m.vx, m.vy) * tl, y - m.vy / Math.hypot(m.vx, m.vy) * tl); ctx.stroke();
          ctx.globalAlpha = Math.min(1, a); ctx.drawImage(starS, x - 8, y - 8, 16, 16); ctx.globalAlpha = 1;
        });
        ctx.globalCompositeOperation = "source-over";
      },
      burst(b){ b.fig = makeFig(b.x, b.y, Math.min(W, H) * .16); b.fig.life = 5000; },
      event(){ this.meteors = Array.from({length: 7}, (_, i) => { const sp = rnd(.7, 1.1); return { x: rnd(W * .2, W * 1.1), y: rnd(-40, H * .4), vx: -sp, vy: sp * rnd(.35, .6), t: -i * rnd(180, 320), life: rnd(700, 1100) }; }); },
      trail: { color: "rgba(210,235,255,1)", link: true }
    };
  })();

  // 3. EVENT HORIZON
  const horizon = (function(){
    let stars = [], sparks = [], tex = null, buf = null, texR = 0;
    const hot = sprite("rgba(255,225,180,1)", 16), cool = sprite("rgba(190,160,255,1)", 16);
    const TILT = .2, IN = 1.5, OUT = 5.4; // disk radii in units of the hole radius
    // One flat, face-on disk drawn once: a hot inner edge fading to
    // violet, with thin arcs of brighter gas so its turning shows.
    function makeTex(R){
      texR = Math.round(R * OUT);
      const c = document.createElement("canvas"); c.width = c.height = texR * 2;
      const g = c.getContext("2d"), inner = R * IN;
      const rg = g.createRadialGradient(texR, texR, inner * .96, texR, texR, texR);
      rg.addColorStop(0, "rgba(255,255,245,0)"); rg.addColorStop(.02, "rgba(255,250,230,1)");
      rg.addColorStop(.12, "rgba(255,200,120,.95)"); rg.addColorStop(.35, "rgba(255,130,60,.6)");
      rg.addColorStop(.65, "rgba(140,70,200,.3)"); rg.addColorStop(1, "rgba(60,30,120,0)");
      g.fillStyle = rg; g.beginPath(); g.arc(texR, texR, texR, 0, Math.PI * 2); g.arc(texR, texR, inner * .96, 0, Math.PI * 2, true); g.fill();
      g.globalCompositeOperation = "lighter";
      for(let k = 0; k < 260; k++){
        const r = inner + Math.pow(Math.random(), 1.4) * (texR - inner), a0 = rnd(0, 6.3), len = rnd(.3, 1.6);
        const warm = r < inner + (texR - inner) * .4;
        g.strokeStyle = warm ? `rgba(255,${190 + rnd(0, 60) | 0},140,${rnd(.08, .35)})` : `rgba(170,130,255,${rnd(.05, .22)})`;
        g.lineWidth = rnd(.6, 2.4);
        g.beginPath(); g.arc(texR, texR, r, a0, a0 + len); g.stroke();
      }
      tex = c;
      buf = document.createElement("canvas"); buf.width = texR * 2; buf.height = Math.ceil(texR * 2 * TILT) + 2;
    }
    // The disk seen from the side: squashed, turning, the approaching
    // (left) side brighter. Rendered into buf, then masked.
    function diskImage(spin){
      const b = buf.getContext("2d");
      b.globalCompositeOperation = "source-over"; b.clearRect(0, 0, buf.width, buf.height);
      b.save(); b.translate(texR, buf.height / 2); b.scale(1, TILT); b.rotate(spin); b.drawImage(tex, -texR, -texR); b.restore();
      b.globalCompositeOperation = "destination-in";
      const m = b.createLinearGradient(0, 0, buf.width, 0);
      m.addColorStop(0, "rgba(0,0,0,1)"); m.addColorStop(.5, "rgba(0,0,0,.8)"); m.addColorStop(1, "rgba(0,0,0,.35)");
      b.fillStyle = m; b.fillRect(0, 0, buf.width, buf.height);
      return buf;
    }
    return {
      init(){
        stars = Array.from({length: Math.round(W * H / 2200)}, () => ({ x: rnd(0, W), y: rnd(0, H), a: rnd(.15, .8), s: rnd(.6, 1.6) }));
        const R = this.geom()[2]; makeTex(R);
        sparks = Array.from({length: 140}, () => ({ r: IN + Math.pow(Math.random(), 1.3) * (OUT - IN) * .8, a: rnd(0, 6.3) }));
        this.spin = 0;
      },
      geom(){ return [W * .5 + PX * 18, H * (W < 700 ? .3 : .6) + PY * 12, Math.min(W, H) * (W < 700 ? .1 : .11)]; },
      event(){},
      trail: { color: "rgba(255,200,140,1)", pull: true },
      draw(t, dt){
        ctx.fillStyle = "#010103"; ctx.fillRect(0, 0, W, H);
        const [cx, cy, R] = this.geom();
        this.spin = (this.spin || 0) - dt * .00018;
        // lensed stars: pushed away from the hole, stretched along the ring
        stars.forEach(s => {
          const dx = s.x - cx, dy = s.y - cy, d = Math.hypot(dx, dy) || 1;
          const k = (d + (R * R * 2.2) / d) / d;
          const stretch = Math.min(6, 1 + (R * 3) / d);
          ctx.fillStyle = `rgba(230,225,255,${s.a})`;
          ctx.save(); ctx.translate(cx + dx * k, cy + dy * k); ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
          ctx.fillRect(-s.s * stretch / 2, -s.s / 2, s.s * stretch, s.s); ctx.restore();
        });
        ctx.globalCompositeOperation = "lighter";
        const glow = ctx.createRadialGradient(cx, cy, R, cx, cy, R * 7);
        glow.addColorStop(0, `rgba(255,170,90,${.22 * FX})`); glow.addColorStop(.35, `rgba(120,70,200,${.1 * FX})`); glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
        const img = diskImage(this.spin), hw = texR, hh = buf.height / 2;
        // back half of the disk (behind the hole)
        ctx.globalAlpha = Math.min(1, FX);
        ctx.save(); ctx.beginPath(); ctx.rect(cx - hw, cy - hh, hw * 2, hh); ctx.clip();
        ctx.drawImage(img, cx - hw, cy - hh); ctx.restore();
        // the far disk bent over and under the hole: the same disk, face on, squeezed into a thin ring
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.spin * .6);
        const s = (R * 1.75) / texR; ctx.scale(s, s * .96);
        ctx.globalAlpha = .75 * Math.min(1, FX); ctx.drawImage(tex, -texR, -texR); ctx.restore();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = `rgba(255,240,215,${.9 * FX})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(cx, cy, R * 1.06, 0, Math.PI * 2); ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        // front half of the disk (over the hole)
        ctx.globalAlpha = Math.min(1, FX);
        ctx.save(); ctx.beginPath(); ctx.rect(cx - hw, cy, hw * 2, hh + 2); ctx.clip();
        ctx.drawImage(img, cx - hw, cy - hh); ctx.restore();
        // a few bright clumps orbiting, faster near the hole
        sparks.forEach(p => {
          p.a -= dt * .0012 * Math.pow(IN / p.r, 1.5);
          const x = cx + Math.cos(p.a) * p.r * R, y = cy + Math.sin(p.a) * p.r * R * TILT;
          if(Math.sin(p.a) < 0 && Math.hypot(x - cx, y - cy) < R * 1.02) return;
          ctx.globalAlpha = Math.min(1, (.35 + .65 * (1 + Math.cos(p.a)) / 2) * FX);
          const z = p.r < 2.6 ? 6 : 4; ctx.drawImage(p.r < 2.6 ? hot : cool, x - z / 2, y - z / 2, z, z);
        });
        ctx.globalAlpha = 1;
        // the big moment: jets fire from the poles and a gravitational wave rolls out
        if(EV){
          const k = EV / EV_LEN, grow = Math.min(1, k * 2.5), fade = k < .6 ? 1 : 1 - (k - .6) / .4;
          for(const dir of [-1, 1]){
            const L = H * .9 * grow;
            const jg = ctx.createLinearGradient(cx, cy, cx, cy + dir * L);
            jg.addColorStop(0, `rgba(220,235,255,${.85 * fade * FX})`); jg.addColorStop(.4, `rgba(140,170,255,${.35 * fade * FX})`); jg.addColorStop(1, "rgba(120,80,255,0)");
            ctx.fillStyle = jg;
            ctx.beginPath(); ctx.moveTo(cx - R * .12, cy + dir * R * .6); ctx.lineTo(cx + R * .12, cy + dir * R * .6);
            ctx.lineTo(cx + R * .5, cy + dir * L); ctx.lineTo(cx - R * .5, cy + dir * L); ctx.closePath(); ctx.fill();
          }
          for(let w = 0; w < 3; w++){
            const r = R * (1.5 + k * 16 - w * 1.8); if(r <= R) continue;
            ctx.strokeStyle = `rgba(200,190,255,${.35 * fade * FX})`; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(cx, cy, r, r * .55, 0, 0, Math.PI * 2); ctx.stroke();
          }
        }
        // click: a clump of matter spirals in and flashes at the horizon
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; const life = b.age / 2600; if(life > 1){ bursts.splice(i, 1); continue; }
          b.bits.forEach(q => {
            const k = Math.pow(1 - Math.min(1, life * 1.15), 1.6);
            const d = q.d * k + R * (1 - k), a = q.a + (1 - k) * 5.5 * q.dir;
            const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * (TILT + (1 - TILT) * k);
            ctx.globalAlpha = Math.min(1, (1 - life) * 1.4 * FX);
            ctx.drawImage(q.hot ? hot : cool, x - 5, y - 5, 10, 10);
          });
          if(life > .75){ ctx.globalAlpha = (1 - life) * 4 * FX; ctx.strokeStyle = "rgba(255,240,220,1)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, R * (1.1 + (life - .75) * 2), 0, Math.PI * 2); ctx.stroke(); }
          ctx.globalAlpha = 1;
        }
        ctx.globalCompositeOperation = "source-over";
      },
      burst(b){
        const [cx, cy] = this.geom();
        const d = Math.hypot(b.x - cx, b.y - cy), a = Math.atan2(b.y - cy, b.x - cx), dir = Math.random() < .5 ? -1 : 1;
        b.bits = Array.from({length: 40}, () => ({ d: d + rnd(-18, 18), a: a + rnd(-.12, .12), dir, hot: Math.random() < .6 }));
      }
    };
  })();


  // 4. TSUKUYOMI
  const tsuku = (function(){
    const petalGlow = sprite("rgba(255,190,215,1)", 32), spark = sprite("rgba(255,225,170,1)", 24), warm = sprite("rgba(255,170,90,1)", 64);
    let stars = [], petals = [], floaters = [], clouds = [], mtn = null, branch = null, fireworks = [], ripples = [], lanterns = [], koi = [], dragon = null, dust = [];
    const HZ = () => H * (W < 700 ? .66 : .64); // horizon line
    function petal(fromTop){
      return { x: rnd(-40, W), y: fromTop ? rnd(-H * .3, -10) : rnd(0, H), s: rnd(5, 11), rot: rnd(0, 6.3), vr: rnd(-.003, .003),
        vx: rnd(.01, .035), vy: rnd(.018, .045), ph: rnd(0, 6.3), glow: Math.random() < .3, flip: rnd(0, 6.3) };
    }
    function drawPetal(p, x, y, flat){
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
      ctx.scale(1, flat ? .35 : .55 + .45 * Math.abs(Math.sin(p.flip)));
      const s = p.s;
      ctx.fillStyle = p.glow ? "rgba(255,214,230,.95)" : "rgba(247,170,196,.85)";
      ctx.beginPath(); ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * .9, -s * .7, s * .8, s * .5, 0, s);
      ctx.bezierCurveTo(-s * .8, s * .5, -s * .9, -s * .7, -s * .18, -s * .82);
      ctx.lineTo(0, -s * .55); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    function makeMountains(){
      const c = document.createElement("canvas"); c.width = W + 80; c.height = Math.ceil(H * .3);
      const g = c.getContext("2d"), base = c.height;
      [["#231d45", .62, 1.3], ["#141130", .4, 2.1]].forEach(([col, hgt, f]) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(0, base);
        for(let x = 0; x <= c.width; x += 8){
          const y = base - (Math.sin(x * .004 * f + f) * .5 + .5) * base * hgt - Math.sin(x * .013 * f + 2) * base * .06;
          g.lineTo(x, y);
        }
        g.lineTo(c.width, base); g.closePath(); g.fill();
      });
      // a pagoda on the far ridge
      const px = c.width * .58, pb = base - base * .3;
      g.fillStyle = "#141130";
      for(let i = 0; i < 5; i++){
        const w = 34 - i * 5, y = pb - i * 13;
        g.beginPath(); g.moveTo(px - w, y); g.quadraticCurveTo(px, y - 7, px + w, y); g.lineTo(px + w * .6, y - 5); g.lineTo(px - w * .6, y - 5); g.closePath(); g.fill();
        g.fillRect(px - w * .45, y - 13, w * .9, 8);
      }
      g.fillRect(px - 1, pb - 80, 2, 18);
      return c;
    }
    // A cherry branch reaching in from the top-left, drawn once.
    function makeBranch(){
      const S = Math.min(W, H) * (W < 700 ? .75 : .6);
      const c = document.createElement("canvas"); c.width = Math.ceil(S * 1.3); c.height = Math.ceil(S * .8);
      const g = c.getContext("2d");
      const blossoms = [];
      function limb(x, y, a, len, w, depth){
        const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
        const mx = (x + x2) / 2 + Math.sin(a) * len * .15, my = (y + y2) / 2 - Math.cos(a) * len * .15;
        g.strokeStyle = "#1a0f14"; g.lineWidth = w; g.lineCap = "round";
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(mx, my, x2, y2); g.stroke();
        if(depth < 4){
          limb(x2, y2, a + rnd(-.5, -.15), len * rnd(.55, .75), w * .62, depth + 1);
          if(Math.random() < .8) limb(x2, y2, a + rnd(.15, .6), len * rnd(.45, .65), w * .55, depth + 1);
        }
        if(depth >= 2) for(let i = 0; i < 3 + depth * 2; i++) blossoms.push([x2 + rnd(-len * .3, len * .3), y2 + rnd(-len * .25, len * .25), rnd(3, 6.5)]);
      }
      limb(-10, S * .08, .28, S * .42, S * .05, 0);
      limb(-10, S * .02, -.05, S * .3, S * .03, 1);
      blossoms.forEach(([x, y, r]) => {
        const gg = g.createRadialGradient(x, y, 0, x, y, r * 2.2);
        gg.addColorStop(0, "rgba(255,210,228,.5)"); gg.addColorStop(1, "rgba(255,180,210,0)");
        g.fillStyle = gg; g.beginPath(); g.arc(x, y, r * 2.2, 0, 7); g.fill();
        g.fillStyle = Math.random() < .5 ? "#ffc9dc" : "#f7a9c6";
        for(let k = 0; k < 5; k++){ const a = k / 5 * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * r * .55, y + Math.sin(a) * r * .55, r * .55, r * .38, a, 0, 7); g.fill(); }
        g.fillStyle = "#ffe7a0"; g.beginPath(); g.arc(x, y, r * .22, 0, 7); g.fill();
      });
      return { c, blossoms };
    }
    function torii(x, y, s, alpha){
      ctx.save(); ctx.translate(x, y); ctx.globalAlpha = alpha;
      const red = ctx.createLinearGradient(-s, 0, s, 0);
      red.addColorStop(0, "#5a120f"); red.addColorStop(.5, "#c42b1f"); red.addColorStop(1, "#5a120f");
      ctx.fillStyle = red;
      ctx.fillRect(-s * .62, -s * 1.5, s * .12, s * 1.5); ctx.fillRect(s * .5, -s * 1.5, s * .12, s * 1.5);
      ctx.fillRect(-s * .8, -s * 1.22, s * 1.6, s * .1);
      ctx.fillRect(-s * .06, -s * 1.46, s * .12, s * .26);
      ctx.beginPath(); ctx.moveTo(-s * 1.05, -s * 1.62); ctx.quadraticCurveTo(0, -s * 1.5, s * 1.05, -s * 1.62);
      ctx.lineTo(s * .98, -s * 1.5); ctx.quadraticCurveTo(0, -s * 1.4, -s * .98, -s * 1.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#111"; ctx.fillRect(-s * 1.0, -s * 1.66, s * 2.0, s * .05);
      // moonlight rim on the pillars
      ctx.fillStyle = "rgba(255,220,190,.35)"; ctx.fillRect(s * .59, -s * 1.5, s * .03, s * 1.5); ctx.fillRect(-s * .53, -s * 1.5, s * .03, s * 1.5);
      ctx.restore();
    }
    function lantern(l, x, y, t){
      const flick = .8 + .2 * Math.sin(t * .012 + l.ph) * Math.sin(t * .007 + l.ph * 2);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = .55 * flick * FX; ctx.drawImage(warm, x - l.s * 3, y - l.s * 3.2, l.s * 6, l.s * 6);
      // reflection streak
      ctx.globalAlpha = .28 * flick * FX; ctx.drawImage(warm, x - l.s * 1.2, y + l.s * .2, l.s * 2.4, l.s * 5);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      const g = ctx.createLinearGradient(0, y - l.s * 1.6, 0, y);
      g.addColorStop(0, "#ffe2a6"); g.addColorStop(1, "#ff9a3c");
      ctx.fillStyle = g; ctx.fillRect(x - l.s * .55, y - l.s * 1.5, l.s * 1.1, l.s * 1.3);
      ctx.fillStyle = "#3a1a10"; ctx.fillRect(x - l.s * .7, y - l.s * 1.65, l.s * 1.4, l.s * .18); ctx.fillRect(x - l.s * .75, y - l.s * .22, l.s * 1.5, l.s * .24);
    }
    // The dragon: a chain of points following a gliding head.
    function newDragon(){
      const hz = HZ(), n = 64;
      const d = { t: 0, life: 6500, dir: Math.random() < .5 ? 1 : -1, y0: rnd(hz * .22, hz * .45), amp: rnd(40, 80), pts: [], trail: [] };
      const [x, y] = dragonHead(d, 0);
      for(let i = 0; i < n; i++) d.pts.push([x - d.dir * i * 8, y]);
      return d;
    }
    function dragonHead(d, t){
      const k = t / d.life, span = W + 700;
      const x = d.dir > 0 ? -350 + k * span : W + 350 - k * span;
      return [x, d.y0 + Math.sin(k * Math.PI * 3) * d.amp + Math.sin(k * Math.PI * 7) * d.amp * .25];
    }
    function drawDragon(d, dt){
      d.t += dt;
      const [hx, hy] = dragonHead(d, d.t);
      d.pts[0] = [hx, hy];
      const U = Math.min(W, H) / 900 * (W < 700 ? 1.1 : 1.3), seg = 8 * U;
      for(let i = 1; i < d.pts.length; i++){
        const [px, py] = d.pts[i - 1]; const [x, y] = d.pts[i];
        const dx = x - px, dy = y - py, dd = Math.hypot(dx, dy) || 1;
        d.pts[i] = [px + dx / dd * seg, py + dy / dd * seg];
      }
      const fade = Math.min(1, d.t / 500, (d.life - d.t) / 600);
      if(fade <= 0) return false;
      const n = d.pts.length;
      const rad = i => { const k = i / n; return (4 + 15 * Math.sin(Math.min(1, k * 1.25 + .12) * Math.PI) * (1 - k * .55)) * U; };
      const nrm = i => { const a = d.pts[Math.max(0, i - 1)], b = d.pts[Math.min(n - 1, i + 1)]; const ang = Math.atan2(a[1] - b[1], a[0] - b[0]); return [ang, Math.cos(ang - Math.PI / 2), Math.sin(ang - Math.PI / 2)]; };
      ctx.save(); ctx.globalAlpha = fade * FX;
      // soft aura
      ctx.globalCompositeOperation = "lighter";
      for(let i = n - 1; i >= 0; i -= 3){ const [x, y] = d.pts[i], r = rad(i) * 3; ctx.globalAlpha = .12 * fade * FX; ctx.drawImage(spark, x - r, y - r, r * 2, r * 2); }
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = fade * FX;
      // legs with claws, behind the body
      [.2, .28, .55, .63].forEach((k, li) => {
        const i = Math.round(k * n), [x, y] = d.pts[i], [ang, ux, uy] = nrm(i), side = li % 2 ? -1 : 1, r = rad(i);
        const sw = Math.sin(d.t * .008 + li) * .5;
        const kx = x + (ux * side * r * 1.6) + Math.cos(ang + Math.PI) * r * (1 + sw), ky = y + (uy * side * r * 1.6) + Math.sin(ang + Math.PI) * r * (1 + sw);
        ctx.strokeStyle = "#c98a2a"; ctx.lineWidth = r * .45; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ux * side * r * 1.8, y + uy * side * r * 1.8, kx, ky); ctx.stroke();
        ctx.strokeStyle = "#fff2c8"; ctx.lineWidth = 1.2 * U;
        for(let c = -1; c <= 1; c++){ const ca = ang + Math.PI + c * .5; ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(kx + Math.cos(ca) * r * .6, ky + Math.sin(ca) * r * .6); ctx.stroke(); }
      });
      // body, tail to neck: scales in two tones, a pale belly stripe, red dorsal fins
      for(let i = n - 1; i >= 2; i--){
        const [x, y] = d.pts[i], r = rad(i), [ang, ux, uy] = nrm(i);
        const g = ctx.createRadialGradient(x - ux * r * .4, y - uy * r * .4, r * .1, x, y, r);
        g.addColorStop(0, "#ffe9a8"); g.addColorStop(.6, i % 2 ? "#e2a53a" : "#d8962c"); g.addColorStop(1, "#7a4a12");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.strokeStyle = "rgba(255,240,200,.55)"; ctx.lineWidth = .9 * U;
        ctx.beginPath(); ctx.arc(x - Math.cos(ang) * r * .3, y - Math.sin(ang) * r * .3, r * .7, ang - 1.1, ang + 1.1); ctx.stroke();
        ctx.fillStyle = "rgba(255,248,225,.75)"; ctx.beginPath(); ctx.arc(x + ux * r * .55, y + uy * r * .55, r * .28, 0, 7); ctx.fill();
        if(i % 2 === 0){
          const fx = x - ux * r * .9, fy = y - uy * r * .9;
          ctx.fillStyle = "#e0442c";
          ctx.beginPath(); ctx.moveTo(fx + Math.cos(ang) * r * .5, fy + Math.sin(ang) * r * .5);
          ctx.lineTo(fx - ux * r * .9 - Math.cos(ang) * r * .5, fy - uy * r * .9 - Math.sin(ang) * r * .5);
          ctx.lineTo(fx - Math.cos(ang) * r * .5, fy - Math.sin(ang) * r * .5); ctx.closePath(); ctx.fill();
        }
        if(Math.random() < .015 * (dt / 16)) dust.push({ x, y, vx: rnd(-.03, .03), vy: rnd(.01, .05), t: 0 });
      }
      // tail tuft
      { const [x, y] = d.pts[n - 1], [ang] = nrm(n - 1);
        ctx.strokeStyle = "rgba(255,120,80,.85)"; ctx.lineWidth = 1.4 * U;
        for(let k = -2; k <= 2; k++){ const a = ang + Math.PI + k * .25 + Math.sin(d.t * .006 + k) * .15; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * 18 * U, y + Math.sin(a) * 18 * U + k * 3, x + Math.cos(a) * 34 * U, y + Math.sin(a) * 34 * U); ctx.stroke(); } }
      // head
      const [x1, y1] = d.pts[0], [x2, y2] = d.pts[4], a = Math.atan2(y1 - y2, x1 - x2), S = U * 1.25;
      ctx.save(); ctx.translate(x1, y1); ctx.rotate(a); if(d.dir < 0) ctx.scale(1, -1); ctx.scale(S, S);
      // mane flowing back
      ctx.strokeStyle = "#e0442c"; ctx.lineWidth = 2.2;
      for(let k = 0; k < 6; k++){ const w = Math.sin(d.t * .007 + k) * 6; ctx.beginPath(); ctx.moveTo(-6, -8 + k * 2.5); ctx.bezierCurveTo(-20, -14 + k * 3 + w, -32, -6 + k * 3 - w, -46, -12 + k * 4 + w); ctx.stroke(); }
      // horns
      ctx.strokeStyle = "#fff2c8"; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-2, -10); ctx.quadraticCurveTo(-14, -26, -30, -28); ctx.moveTo(4, -10); ctx.quadraticCurveTo(-6, -24, -18, -30); ctx.stroke();
      // skull and snout
      const hg = ctx.createLinearGradient(0, -14, 0, 14); hg.addColorStop(0, "#ffe39a"); hg.addColorStop(1, "#c98a2a");
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.moveTo(34, -2); ctx.quadraticCurveTo(30, -10, 18, -9); ctx.quadraticCurveTo(8, -16, -8, -12); ctx.quadraticCurveTo(-14, 0, -8, 12); ctx.quadraticCurveTo(8, 12, 18, 6); ctx.lineTo(34, 5); ctx.closePath(); ctx.fill();
      // open jaw
      ctx.fillStyle = "#b8321e"; ctx.beginPath(); ctx.moveTo(30, 5); ctx.lineTo(14, 7); ctx.quadraticCurveTo(22, 14 + Math.sin(d.t * .01) * 2, 32, 11); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.moveTo(28, 5); ctx.lineTo(26, 9); ctx.lineTo(24, 5); ctx.fill();
      // eye, nostril, brow
      ctx.fillStyle = "#fff6d0"; ctx.beginPath(); ctx.ellipse(10, -5, 4, 2.6, -.2, 0, 7); ctx.fill();
      ctx.fillStyle = "#e0442c"; ctx.beginPath(); ctx.arc(11, -5, 1.6, 0, 7); ctx.fill();
      ctx.strokeStyle = "#7a4a12"; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(4, -9); ctx.quadraticCurveTo(12, -12, 18, -8); ctx.stroke();
      ctx.fillStyle = "#7a4a12"; ctx.beginPath(); ctx.arc(31, -3, 1.2, 0, 7); ctx.fill();
      // whiskers
      ctx.strokeStyle = "rgba(255,236,190,.95)"; ctx.lineWidth = 1.3; const w = Math.sin(d.t * .006) * 10;
      ctx.beginPath(); ctx.moveTo(30, -3); ctx.bezierCurveTo(46, -22 + w, 66, 8 - w, 92, -10 + w); ctx.moveTo(29, 4); ctx.bezierCurveTo(44, 22 - w, 66, -6 + w, 88, 14 - w); ctx.stroke();
      ctx.restore();
      // the pearl it chases
      const px = x1 + Math.cos(a) * 70 * S, py = y1 + Math.sin(a) * 70 * S + Math.sin(d.t * .004) * 8;
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = fade * FX;
      ctx.drawImage(spark, px - 26 * S, py - 26 * S, 52 * S, 52 * S);
      ctx.fillStyle = "rgba(255,250,235,.95)"; ctx.beginPath(); ctx.arc(px, py, 5 * S, 0, 7); ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      return d.t < d.life;
    }
    function newKoi(x, y){
      return { x0: x, y0: y, t: 0, life: 1500, dir: x < W / 2 ? 1 : -1, h: rnd(90, 150), gold: Math.random() < .6 };
    }
    function drawKoi(k, dt){
      k.t += dt; const p = k.t / k.life; if(p > 1) return false;
      const x = k.x0 + k.dir * p * 160, y = k.y0 - Math.sin(p * Math.PI) * k.h;
      const vy = -Math.cos(p * Math.PI), a = Math.atan2(vy * k.h * Math.PI / 160, k.dir);
      ctx.save(); ctx.translate(x, y); ctx.rotate(k.dir > 0 ? a : Math.PI - a); if(k.dir < 0) ctx.scale(1, -1);
      ctx.fillStyle = k.gold ? "#ffb84a" : "#fff4ec";
      ctx.beginPath(); ctx.ellipse(0, 0, 24, 9, 0, 0, 7); ctx.fill();
      ctx.fillStyle = k.gold ? "#fff0c0" : "#e8392a";
      ctx.beginPath(); ctx.ellipse(6, -2, 8, 5, .3, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(-8, 2, 6, 4, -.2, 0, 7); ctx.fill();
      ctx.fillStyle = k.gold ? "rgba(255,200,110,.9)" : "rgba(255,240,230,.9)";
      const f = Math.sin(k.t * .03) * 5;
      ctx.beginPath(); ctx.moveTo(-22, 0); ctx.lineTo(-38, -10 + f); ctx.lineTo(-34, 0); ctx.lineTo(-38, 10 - f); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = .6 * FX; ctx.drawImage(spark, x - 26, y - 26, 52, 52); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      if(Math.random() < .5) dust.push({ x, y, vx: rnd(-.05, .05), vy: rnd(.02, .08), t: 0, drop: true });
      if(k.t - dt < k.life * .96 && k.t >= k.life * .96) ripples.push({ x: k.x0 + k.dir * 160, y: k.y0, t: 0 });
      return true;
    }
    return {
      init(){
        stars = Array.from({length: Math.round(W * H / 3200)}, () => ({ x: rnd(0, W), y: rnd(0, HZ()), a: rnd(.15, .8), ph: rnd(0, 6.3) }));
        petals = Array.from({length: Math.round(Math.min(46, W / 30))}, () => petal(false));
        clouds = Array.from({length: 5}, () => ({ y: rnd(.12, .5), x: rnd(0, 1), w: rnd(.25, .5), v: rnd(.000004, .00001) }));
        const hz = HZ();
        lanterns = Array.from({length: W < 700 ? 6 : 11}, () => ({ x: rnd(0, W), y: rnd(hz + 14, H - 20), s: rnd(5, 9), v: rnd(.004, .012), ph: rnd(0, 6.3) }));
        lanterns.forEach(l => { l.s *= .6 + .8 * (l.y - hz) / (H - hz); });
        floaters = [];
        mtn = makeMountains(); branch = makeBranch(); fireworks = []; ripples = []; koi = []; dragon = null; dust = [];
      },
      moon(){ return [W * (W < 700 ? .62 : .7) + PX * 14, H * (W < 700 ? .24 : .3) + PY * 8, Math.min(W, H) * (W < 700 ? .14 : .15)]; },
      draw(t, dt){
        const hz = HZ();
        const sky = ctx.createLinearGradient(0, 0, 0, hz);
        sky.addColorStop(0, "#05061a"); sky.addColorStop(.55, "#1a1640"); sky.addColorStop(1, "#4a2a5c");
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, hz + 1);
        stars.forEach(s => { ctx.fillStyle = `rgba(255,240,230,${s.a * (.6 + .4 * Math.sin(t * .0012 + s.ph))})`; ctx.fillRect(s.x - PX * 4, s.y - PY * 3, 1.2, 1.2); });
        const [mx, my, mr] = this.moon();
        ctx.globalCompositeOperation = "lighter";
        const halo = ctx.createRadialGradient(mx, my, mr * .8, mx, my, mr * 4.5);
        halo.addColorStop(0, `rgba(255,236,200,${.4 * FX})`); halo.addColorStop(.3, `rgba(220,170,220,${.14 * FX})`); halo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = halo; ctx.fillRect(0, 0, W, hz);
        // moon rays, turning slowly
        for(let i = 0; i < 16; i++){
          const a = i / 16 * Math.PI * 2 + t * .00003, w = .05;
          ctx.fillStyle = `rgba(255,236,210,${(.035 + .025 * Math.sin(t * .0009 + i * 1.7)) * FX})`;
          ctx.beginPath(); ctx.moveTo(mx, my);
          ctx.lineTo(mx + Math.cos(a - w) * mr * 5, my + Math.sin(a - w) * mr * 5); ctx.lineTo(mx + Math.cos(a + w) * mr * 5, my + Math.sin(a + w) * mr * 5); ctx.closePath(); ctx.fill();
        }
        // the 22° halo ring, faintly iridescent
        const ring = ctx.createRadialGradient(mx, my, mr * 2.2, mx, my, mr * 2.5);
        ring.addColorStop(0, "rgba(0,0,0,0)"); ring.addColorStop(.35, `rgba(255,160,140,${.12 * FX})`); ring.addColorStop(.55, `rgba(255,240,200,${.18 * FX})`); ring.addColorStop(.75, `rgba(150,170,255,${.12 * FX})`); ring.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(mx, my, mr * 2.5, 0, 7); ctx.fill();
        ctx.globalCompositeOperation = "source-over";
        const mg = ctx.createRadialGradient(mx - mr * .3, my - mr * .3, mr * .1, mx, my, mr);
        mg.addColorStop(0, "#fffaf0"); mg.addColorStop(.7, "#f6e6c8"); mg.addColorStop(1, "#e2c9a0");
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, mr, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(190,160,130,.18)";
        [[-.3, -.1, .22], [.25, .2, .16], [.05, -.4, .1], [-.1, .38, .12]].forEach(([a, b, r]) => { ctx.beginPath(); ctx.arc(mx + a * mr, my + b * mr, r * mr, 0, 7); ctx.fill(); });
        clouds.forEach(c => {
          c.x += c.v * dt; if(c.x - c.w > 1.1) c.x = -c.w;
          const cx = c.x * W, cy = c.y * hz, cw = c.w * W;
          ctx.fillStyle = "rgba(20,16,44,.6)";
          ctx.beginPath(); ctx.ellipse(cx, cy, cw / 2, 9, 0, 0, 7); ctx.fill();
          ctx.strokeStyle = `rgba(245,199,126,${.35 * FX})`; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.ellipse(cx, cy - 1, cw / 2, 9, 0, Math.PI * 1.25, Math.PI * 1.75); ctx.stroke();
        });
        // the dragon (big moment) flies behind the mountains' ridge line, in the sky
        if(dragon && !drawDragon(dragon, dt)) dragon = null;
        const drawFW = (mirror) => {
          fireworks.forEach(f => {
            if(f.t < 0) return;
            const k = f.t / f.life, fade = 1 - k;
            const e = 1 - Math.pow(1 - Math.min(1, k * 1.8), 3), e0 = 1 - Math.pow(1 - Math.min(1, Math.max(0, k - .06) * 1.8), 3);
            const COL = ["rgba(255,215,140,", "rgba(255,170,205,", "rgba(255,250,240,"];
            f.parts.forEach(q => {
              const d = f.r * e * q.m, d0 = f.r * e0 * q.m * .82, sag = 46 * k * k;
              const x = f.x + Math.cos(q.a) * d, y0 = f.y + Math.sin(q.a) * d + sag;
              const xs = f.x + Math.cos(q.a) * d0, ys0 = f.y + Math.sin(q.a) * d0 + sag * .8;
              const y = mirror ? hz + (hz - y0) * .6 : y0, ys = mirror ? hz + (hz - ys0) * .6 : ys0;
              if(mirror && y < hz) return;
              const crackle = k > .6 ? (Math.random() < .5 ? 1 : .2) : 1;
              const al = Math.min(1, fade * crackle * (mirror ? .35 : 1) * FX);
              ctx.strokeStyle = COL[q.c] + al + ")"; ctx.lineWidth = mirror ? 1 : 1.8;
              ctx.beginPath(); ctx.moveTo(xs, ys); ctx.lineTo(x, y); ctx.stroke();
              ctx.globalAlpha = al; ctx.drawImage(q.c === 1 ? petalGlow : spark, x - 6, y - 6, 12, 12);
            });
            if(k < .18 && !mirror){ ctx.globalAlpha = (1 - k / .18) * FX; ctx.drawImage(spark, f.x - f.r * .6, f.y - f.r * .6, f.r * 1.2, f.r * 1.2); }
          });
          ctx.globalAlpha = 1;
        };
        fireworks.forEach(f => { f.t += dt; });
        fireworks = fireworks.filter(f => f.t < f.life);
        ctx.globalCompositeOperation = "lighter"; drawFW(false); ctx.globalCompositeOperation = "source-over";
        ctx.drawImage(mtn, -40 - PX * 20, hz - mtn.height + 2);
        const wg = ctx.createLinearGradient(0, hz, 0, H);
        wg.addColorStop(0, "#221a40"); wg.addColorStop(1, "#04040e");
        ctx.fillStyle = wg; ctx.fillRect(0, hz, W, H - hz);
        ctx.globalCompositeOperation = "lighter";
        for(let y = hz + 4; y < H; y += 5){
          const k = (y - hz) / (H - hz), w = mr * (.5 + k * 1.6) * (.6 + .4 * Math.sin(t * .002 + y * .15));
          ctx.fillStyle = `rgba(255,232,190,${(.32 - k * .22) * FX})`;
          ctx.fillRect(mx - w / 2 + Math.sin(t * .0015 + y) * 6, y, w, 1.6);
        }
        drawFW(true);
        ctx.globalCompositeOperation = "source-over";
        const tx = W * (W < 700 ? .22 : .2) + PX * 28, ts = Math.min(W, H) * (W < 700 ? .15 : .17);
        const tb = hz + ts * .35;
        torii(tx, tb, ts, 1);
        ctx.save(); ctx.translate(0, tb * 2); ctx.scale(1, -1); torii(tx, tb, ts, .22); ctx.restore();
        ctx.fillStyle = "rgba(4,4,14,.35)"; ctx.fillRect(tx - ts * 1.2, tb, ts * 2.4, 2);
        // floating lanterns (toro nagashi) drifting on the water
        lanterns.sort((a, b) => a.y - b.y).forEach(l => {
          l.x += l.v * dt; if(l.x > W + 30) l.x = -30;
          lantern(l, l.x + PX * 10 * (l.s / 9), l.y + Math.sin(t * .0015 + l.ph) * 1.5, t);
        });
        // petals resting on the water
        floaters = floaters.filter(f => (f.t += dt) < 9000);
        floaters.forEach(f => { f.x += .006 * dt; ctx.globalAlpha = Math.min(1, (9000 - f.t) / 1500); drawPetal(f.p, f.x, f.y + Math.sin(t * .002 + f.p.ph), true); });
        ctx.globalAlpha = 1;
        ripples = ripples.filter(r => (r.t += dt) < 2200);
        ripples.forEach(r => {
          const k = r.t / 2200;
          for(let i = 0; i < 3; i++){
            const rr = k * 140 - i * 18; if(rr <= 0) continue;
            ctx.strokeStyle = `rgba(255,220,200,${(1 - k) * .5 * FX})`; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.ellipse(r.x, r.y, rr, rr * .28, 0, 0, 7); ctx.stroke();
          }
        });
        koi = koi.filter(k => drawKoi(k, dt));
        // sparkle dust (dragon, koi droplets)
        ctx.globalCompositeOperation = "lighter";
        dust = dust.filter(q => (q.t += dt) < 1400);
        dust.forEach(q => { q.x += q.vx * dt; q.y += q.vy * dt; if(q.drop) q.vy += .0003 * dt; ctx.globalAlpha = (1 - q.t / 1400) * FX; ctx.drawImage(q.drop ? petalGlow : spark, q.x - 4, q.y - 4, 8, 8); });
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
        petals.forEach(p => {
          const py0 = p.y;
          p.x += p.vx * dt + Math.sin(t * .0008 + p.ph) * .2; p.y += p.vy * dt; p.rot += p.vr * dt; p.flip += dt * .003;
          // some petals land on the water and float there a while
          if(py0 < hz + 8 && p.y >= hz + 8 && Math.random() < .5 && floaters.length < 40){ floaters.push({ x: p.x, y: rnd(hz + 8, H - 10), t: 0, p: Object.assign({}, p) }); Object.assign(p, petal(true)); }
          if(p.y > H + 20 || p.x > W + 40) Object.assign(p, petal(true));
          const depth = p.s / 11, x = p.x + PX * 26 * depth, y = p.y + PY * 14 * depth;
          if(p.glow){ ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = .5 * FX; ctx.drawImage(petalGlow, x - p.s * 2, y - p.s * 2, p.s * 4, p.s * 4); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; }
          drawPetal(p, x, y);
        });
        // the cherry branch in the top-left corner, swaying
        ctx.save(); ctx.translate(-PX * 12, -PY * 6); ctx.rotate(Math.sin(t * .0006) * .015);
        ctx.drawImage(branch.c, 0, 0); ctx.restore();
        if(Math.random() < dt * .0015){ const [bx, by] = branch.blossoms[(Math.random() * branch.blossoms.length) | 0]; const np = petal(false); np.x = bx; np.y = by; petals[(Math.random() * petals.length) | 0] = np; }
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; const life = b.age / 1800; if(life > 1){ bursts.splice(i, 1); continue; }
          (b.bits || []).forEach(q => {
            q.x += q.vx * dt; q.y += q.vy * dt; q.vy += .00012 * dt; q.vx *= .985; q.p.rot += q.p.vr * dt;
            ctx.globalAlpha = Math.min(1, (1 - life) * 1.3); drawPetal(q.p, q.x, q.y);
          });
          ctx.globalAlpha = 1;
        }
      },
      burst(b){
        if(b.y > HZ()){ ripples.push({ x: b.x, y: b.y, t: 0 }); koi.push(newKoi(b.x, b.y)); return; }
        b.bits = Array.from({length: 26}, () => { const a = rnd(0, 6.3), v = rnd(.06, .22); return { x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - .05, p: Object.assign(petal(false), { s: rnd(5, 9), vr: rnd(-.01, .01) }) }; });
      },
      event(){
        const hz = HZ();
        dragon = newDragon();
        fireworks = Array.from({length: 4}, (_, i) => ({ x: rnd(W * .15, W * .85), y: rnd(hz * .2, hz * .6), r: rnd(90, 160) * (W < 700 ? .7 : 1), t: 0, life: 2300,
          parts: Array.from({length: 90}, (_, j) => ({ a: j / 90 * Math.PI * 2 + rnd(-.03, .03), m: j % 2 ? rnd(.9, 1) : rnd(.5, .65), c: j % 2 ? i % 2 : 2 })) }));
        fireworks.forEach((f, i) => { f.t = -(3800 + i * 380); }); // after the dragon has passed
      },
      trail: { color: "rgba(255,190,215,1)" }
    };
  })();

  const SCENES = { seraphim: seraph, zodiac, eventhorizon: horizon, tsukuyomi: tsuku };

  const trailSprites = {};
  function drawTrail(T, dt){
    const spr = trailSprites[T.color] || (trailSprites[T.color] = sprite(T.color, 24));
    const [hx, hy] = T.pull && current.geom ? current.geom() : [0, 0];
    ctx.globalCompositeOperation = "lighter";
    for(let i = trail.length - 1; i >= 0; i--){
      const q = trail[i]; q.age += dt; const life = q.age / (T.pull ? 1600 : 900);
      if(life >= 1){ trail.splice(i, 1); continue; }
      if(T.pull){ const dx = hx - q.x, dy = hy - q.y, d = Math.hypot(dx, dy) || 1; q.x += (dx / d * .18 - dy / d * .12) * dt; q.y += (dy / d * .18 + dx / d * .12) * dt; }
      else { q.x += q.vx * dt; q.y += q.vy * dt; }
      const z = (T.pull ? 9 : 12) * (1 - life * .6);
      ctx.globalAlpha = Math.min(1, (1 - life) * FX);
      ctx.drawImage(spr, q.x - z / 2, q.y - z / 2, z, z);
      if(T.link && i > 0 && trail[i - 1].age < 500){ ctx.strokeStyle = `rgba(169,220,255,${(1 - life) * .35 * FX})`; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(trail[i - 1].x, trail[i - 1].y); ctx.stroke(); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  }

  let lastTrail = 0, active = false;
  document.addEventListener("pointermove", e => {
    if(!active || !fine.matches) return;
    tPX = e.clientX / Math.max(1, window.innerWidth) * 2 - 1; tPY = e.clientY / Math.max(1, window.innerHeight) * 2 - 1;
    const now = performance.now();
    if(now - lastTrail < 28) return;
    lastTrail = now;
    trail.push({ x: e.clientX + OX, y: e.clientY + OY, age: 0, vx: rnd(-.02, .02), vy: rnd(.005, .04) });
    if(trail.length > 60) trail.shift();
  }, { passive: true });

  function bind(v){ ctx = v.ctx; W = v.W; H = v.H; OX = v.ox; OY = v.oy; }
  Object.keys(SCENES).forEach(key => {
    const sc = SCENES[key];
    api.add(key, {
      init(v){
        bind(v); current = sc; active = true;
        bursts.length = 0; trail.length = 0;
        EV = 0; nextEv = 6000; root.classList.remove("cel-ev");
        sc.init();
      },
      draw(t, dt, v){
        bind(v); current = sc; active = root.getAttribute("data-theme") === key;
        PX += (tPX - PX) * Math.min(1, dt * .004); PY += (tPY - PY) * Math.min(1, dt * .004);
        if(dt > 0){
          nextEv -= dt;
          if(nextEv <= 0 && !EV){ EV = 1; nextEv = 14000; if(sc.event) sc.event(); root.classList.add("cel-ev"); }
          if(EV){ EV += dt; if(EV > 1400) root.classList.remove("cel-ev"); if(EV > EV_LEN) EV = 0; }
        }
        sc.draw(t, dt);
        if(sc.trail && trail.length) drawTrail(sc.trail, dt);
      },
      click(x, y){
        const b = { x, y, age: 0 };
        if(sc.burst) sc.burst(b);
        bursts.push(b); if(bursts.length > 8) bursts.shift();
      }
    });
  });
  // The frames' big-moment glow must not stay on after leaving the theme.
  new MutationObserver(() => {
    const th = root.getAttribute("data-theme");
    if(!SCENES[th] || root.getAttribute("data-bgmode") !== "image"){ active = false; root.classList.remove("cel-ev"); }
  }).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-bgmode"] });
})();
