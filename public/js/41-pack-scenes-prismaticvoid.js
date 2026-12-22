// ---- CANVAS PACK BACKGROUND: PRISMATIC VOID (the Jackpot tier's pack) ----
//
// Built from Handoff/previews/prismatic-void-preview.html (Effects at
// 100%), on the runner in 31-pack-scenes.js (window.JBPackScenes), which
// owns the canvas, Image mode, Background Blur, reduced motion, the frame
// budget and the click mapping.
//
// A black hole that splits light: a tilted rainbow accretion disk whose
// far side is lensed into a halo over the void, a photon ring cycling the
// spectrum, polar jets, a prism splitting a white beam into seven rays
// that bend into the void, prism shards spiralling in and flashing at the
// horizon. Every ~14 s a Prismatic Nova: the void flares and rainbow
// shockwaves roll out; while it plays <html> has .prv-ev and the frames
// go full spectrum (style.css, PRISMATIC VOID). Click: a refraction
// burst whose sparks the void pulls in. A rainbow cursor trail falls in
// too. (The Jackpot win fireworks live in 28-spins.js: they play for
// whoever wins, whatever their theme.)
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
  // Pointer parallax (-1..1, eased), cursor trail, and the Nova
  // (EV: 0 = none, else ms since it started).
  let PX = 0, PY = 0, tPX = 0, tPY = 0;
  const trail = [];
  let EV = 0, nextEv = 6000;
  const EV_LEN = 2600;

  const scene = (function(){
    const HUES = [318, 276, 222, 192, 158, 58, 30];
    const hs = HUES.map(h => sprite(`hsla(${h},100%,70%,1)`, 48));
    const white = sprite("rgba(255,255,255,1)", 48);
    const hsla = (h, l, a) => `hsla(${h},100%,${l}%,${a})`;
    const hueIndex = h => { const i = HUES.indexOf(h); return i >= 0 ? i : 0; };
    const TILT = -.16, FLAT = .26;
    let bg = null, disk = [], shards = [], streaks = [], twinkles = [], photons = [];
    let waves = [], sparks = [], bRays = [], flashes = [];
    let nova = 0;
    const mobile = () => W < 700;
    function R(){ return Math.min(W, H) * (mobile() ? .15 : .12); }
    function center(){ return [W * .5 + PX * 18, H * .38 + PY * 12]; }
    function buildBg(){
      bg = document.createElement("canvas"); bg.width = W; bg.height = H;
      const g = bg.getContext("2d");
      const base = g.createRadialGradient(W * .5, H * .44, 0, W * .5, H * .44, Math.max(W, H) * .8);
      base.addColorStop(0, "#0e0822"); base.addColorStop(.5, "#06040f"); base.addColorStop(1, "#010103");
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      for(let i = 0; i < 18; i++){
        const h = HUES[i % HUES.length], x = rnd(0, W), y = rnd(0, H), rr = rnd(140, 420) * (mobile() ? .7 : 1);
        const n = g.createRadialGradient(x, y, 0, x, y, rr);
        n.addColorStop(0, hsla(h, 55, .075)); n.addColorStop(1, hsla(h, 55, 0));
        g.fillStyle = n; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
      }
      const cnt = Math.round(W * H / 2400);
      for(let i = 0; i < cnt; i++){
        const x = rnd(0, W), y = rnd(0, H), s = Math.random();
        g.fillStyle = s > .97 ? hsla(HUES[i % 7], 80, .9) : `rgba(235,230,255,${.2 + s * .5})`;
        const z = s > .92 ? 1.6 : 1; g.fillRect(x, y, z, z);
      }
      g.globalCompositeOperation = "source-over";
    }
    function spawnDisk(p){ p.a = rnd(0, Math.PI * 2); p.d = 1.35 + Math.pow(Math.random(), 1.4) * 1.9; p.hi = (Math.random() * 7) | 0; p.s = rnd(5, 12); return p; }
    function spawnShard(p, far){ p.a = rnd(0, Math.PI * 2); p.d = far ? rnd(5, 8.5) : rnd(2, 8.5); p.h = HUES[(Math.random() * 7) | 0]; p.rot = rnd(0, 6.28); p.vr = rnd(-.004, .004); p.sz = rnd(3.5, 7.5); p.tail = []; p.al = 0; return p; }
    function diskPos(p, cx, cy, r){
      const lx = Math.cos(p.a) * p.d * r * (mobile() ? 1.05 : 1.25), ly = Math.sin(p.a) * p.d * r * FLAT;
      return [cx + lx * Math.cos(TILT) - ly * Math.sin(TILT), cy + lx * Math.sin(TILT) + ly * Math.cos(TILT)];
    }
    function shardPos(p, cx, cy, r){ return [cx + Math.cos(p.a) * p.d * r * (mobile() ? .95 : 1.3), cy + Math.sin(p.a) * p.d * r * .7]; }
    function prismPos(t, cx, cy, r){
      if(mobile()) return [cx - r * 1.7 + Math.cos(t * .0004) * r * .2, cy - r * 2.35 + Math.sin(t * .0005) * r * .18];
      return [cx - r * 4 + Math.cos(t * .0003) * r * .35, cy - r * 1.55 + Math.sin(t * .0004) * r * .3];
    }
    const bez = (p0, c, p1, u) => { const v = 1 - u; return [v * v * p0[0] + 2 * v * u * c[0] + u * u * p1[0], v * v * p0[1] + 2 * v * u * c[1] + u * u * p1[1]]; };
    function rayGeom(t, cx, cy, r){
      const [px, py] = prismPos(t, cx, cy, r), s = r * .55;
      const ex = [px + s * .28, py + s * .12];
      const th0 = Math.atan2(py - cy, px - cx);
      const out = [];
      for(let k = 0; k < 7; k++){
        const th = th0 + (k - 3) * .17;
        const end = [cx + Math.cos(th) * r * 1.03, cy + Math.sin(th) * r * 1.03];
        const dx = end[0] - ex[0], dy = end[1] - ex[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        const c = [ex[0] + dx * .42 + nx * ((k - 3) * r * .36 - r * .3), ex[1] + dy * .42 + ny * ((k - 3) * r * .36 - r * .3)];
        out.push([ex, c, end]);
      }
      return { px, py, s, rays: out };
    }
    return {
      init(){
        buildBg();
        const m = mobile();
        disk = Array.from({ length: m ? 260 : 400 }, () => spawnDisk({}));
        shards = Array.from({ length: m ? 16 : 30 }, () => spawnShard({}, false));
        streaks = Array.from({ length: m ? 34 : 60 }, () => ({ a: rnd(0, 6.28), d: rnd(1.07, 1.75), len: rnd(.15, .7), h: Math.random() < .5 ? null : HUES[(Math.random() * 7) | 0] }));
        twinkles = Array.from({ length: m ? 24 : 46 }, () => ({ x: rnd(0, W), y: rnd(0, H), ph: rnd(0, 6.28), k: (Math.random() * 7) | 0, z: rnd(8, 18) }));
        photons = Array.from({ length: 21 }, (_, i) => ({ k: i % 7, u: rnd(0, 1) }));
        waves = []; sparks = []; bRays = []; flashes = []; nova = 0;
      },
      geom(){ return center(); },
      event(){
        nova = 1; const [cx, cy] = center();
        HUES.forEach((h, k) => waves.push({ x: cx, y: cy, age: -k * 110, h, big: true }));
        shards.forEach(s => { s.d += rnd(2, 4); });
      },
      draw(t, dt){
        const [cx, cy] = center(), r = R();
        ctx.drawImage(bg, 0, 0);
        const hueC = (t * .03) % 360;
        const pulse = .6 + .4 * Math.sin(t * .0032);
        ctx.globalCompositeOperation = "lighter";

        // twinkling stars
        twinkles.forEach(s => {
          const a = Math.max(0, Math.sin(t * .0016 + s.ph)); if(a < .05) return;
          ctx.globalAlpha = a * .8; const z = s.z * a;
          ctx.drawImage(hs[s.k], s.x - z / 2, s.y - z / 2, z, z);
          ctx.fillStyle = `rgba(255,255,255,${a * .9})`; ctx.fillRect(s.x - .6, s.y - z * .35, 1.2, z * .7); ctx.fillRect(s.x - z * .35, s.y - .6, z * .7, 1.2);
        });
        ctx.globalAlpha = 1;

        // polar jets (perpendicular to the disk)
        for(const dir of [-1, 1]){
          ctx.save(); ctx.translate(cx, cy); ctx.rotate(TILT);
          const len = Math.max(W, H) * .9;
          const jg = ctx.createLinearGradient(0, 0, 0, dir * len);
          jg.addColorStop(0, hsla(hueC, 72, .34 * pulse * FX)); jg.addColorStop(.35, hsla((hueC + 90) % 360, 70, .12 * pulse * FX)); jg.addColorStop(1, hsla((hueC + 180) % 360, 70, 0));
          ctx.fillStyle = jg;
          ctx.beginPath(); ctx.moveTo(-r * .07, dir * r * .8); ctx.lineTo(r * .07, dir * r * .8); ctx.lineTo(r * .5, dir * len); ctx.lineTo(-r * .5, dir * len); ctx.closePath(); ctx.fill();
          ctx.fillStyle = `rgba(255,255,255,${.28 * pulse * FX})`;
          const core = Math.max(0, len * .45 - r * .8);
          ctx.fillRect(-.8, dir > 0 ? r * .8 : -len * .45, 1.6, core);
          ctx.restore();
        }

        // light swirling around the horizon
        ctx.lineCap = "round";
        streaks.forEach(s => {
          s.a += dt * .0026 / Math.pow(s.d, 1.5);
          ctx.strokeStyle = s.h === null ? `rgba(240,235,255,${.16 * FX})` : hsla(s.h, 72, .22 * FX);
          ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(cx, cy, s.d * r, s.a, s.a + s.len); ctx.stroke();
        });

        // the prism: a white beam in, seven rays out, bent into the void
        const G = rayGeom(t, cx, cy, r);
        const by = G.py - r * 1.1;
        ctx.strokeStyle = `rgba(255,255,255,${.14 * FX})`; ctx.lineWidth = 9;
        ctx.beginPath(); ctx.moveTo(-20, by); ctx.lineTo(G.px, G.py); ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${.85 * FX})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-20, by); ctx.lineTo(G.px, G.py); ctx.stroke();
        for(let k = 0; k < 7; k++){
          const [p0, c, p1] = G.rays[k];
          ctx.strokeStyle = hsla(HUES[k], 66, .11 * FX); ctx.lineWidth = 10;
          ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.quadraticCurveTo(c[0], c[1], p1[0], p1[1]); ctx.stroke();
          ctx.strokeStyle = hsla(HUES[k], 72, .62 * FX); ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        photons.forEach(p => {
          p.u += dt * .00042; if(p.u > 1) p.u -= 1;
          const [p0, c, p1] = G.rays[p.k]; const [x, y] = bez(p0, c, p1, p.u);
          ctx.drawImage(hs[p.k], x - 7, y - 7, 14, 14);
        });
        for(let i = 0; i < 3; i++){
          const u = ((t * .0006 + i / 3) % 1), x = -20 + (G.px + 20) * u, y = by + (G.py - by) * u;
          ctx.drawImage(white, x - 6, y - 6, 12, 12);
        }
        // the prism itself, turning in 3D
        ctx.save(); ctx.translate(G.px, G.py);
        const turn = Math.cos(t * .0007), sx = .3 + .7 * Math.abs(turn);
        ctx.scale(sx, 1);
        const s = G.s;
        ctx.globalCompositeOperation = "source-over";
        const pg = ctx.createLinearGradient(-s, -s, s, s);
        HUES.forEach((h, i) => pg.addColorStop(i / 6, hsla(h, 70, .22)));
        ctx.fillStyle = pg; ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.lineWidth = 1.3 / sx;
        ctx.beginPath(); ctx.moveTo(0, -s * .62); ctx.lineTo(s * .55, s * .36); ctx.lineTo(-s * .55, s * .36); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,.3)"; ctx.beginPath(); ctx.moveTo(0, -s * .62); ctx.lineTo(0, s * .36); ctx.stroke();
        ctx.restore();
        ctx.globalCompositeOperation = "lighter";
        if(Math.abs(turn) < .12){ const z = 70 * (1 - Math.abs(turn) / .12); ctx.drawImage(white, G.px - z / 2, G.py - s * .62 - z / 2, z, z); }

        // accretion disk: far side first, with its lensed halo
        disk.forEach(p => { p.a += dt * .0016 / Math.pow(p.d, 1.5); });
        const drawDisk = far => {
          disk.forEach(p => {
            const back = Math.sin(p.a) < 0; if(back !== far) return;
            const [x, y] = diskPos(p, cx, cy, r);
            const beam = .5 + .7 * Math.max(0, Math.cos(p.a));
            const fade = Math.max(.15, 1.2 - (p.d - 1.35) / 2);
            ctx.globalAlpha = Math.min(1, beam * fade * FX * .85);
            const z = p.s * (1.25 - (p.d - 1.35) * .2);
            ctx.drawImage(hs[p.hi], x - z / 2, y - z / 2, z, z);
            if(far){
              const lr = r * (1.1 + (p.d - 1.35) * .16);
              const hx = cx + Math.cos(p.a) * lr, hy = cy + Math.sin(p.a) * lr;
              ctx.globalAlpha = Math.min(1, fade * FX * .55);
              ctx.drawImage(hs[p.hi], hx - z * .4, hy - z * .4, z * .8, z * .8);
            } else if(p.d < 2.1){
              const lr = r * (1.04 + (p.d - 1.35) * .08);
              const hx = cx + Math.cos(p.a) * lr, hy = cy + Math.abs(Math.sin(p.a)) * lr;
              ctx.globalAlpha = Math.min(1, fade * FX * .3);
              ctx.drawImage(hs[p.hi], hx - z * .25, hy - z * .25, z * .5, z * .5);
            }
          });
          ctx.globalAlpha = 1;
        };
        drawDisk(true);

        // glow, photon ring and the void itself
        const gl = ctx.createRadialGradient(cx, cy, r * .85, cx, cy, r * 2.8);
        gl.addColorStop(0, hsla(hueC, 70, (.22 + (nova ? .35 : 0)) * FX)); gl.addColorStop(.4, hsla((hueC + 120) % 360, 70, .07 * FX)); gl.addColorStop(1, hsla(hueC, 70, 0));
        ctx.fillStyle = gl; ctx.fillRect(cx - r * 2.8, cy - r * 2.8, r * 5.6, r * 5.6);
        if(ctx.createConicGradient){
          const cg = ctx.createConicGradient(t * .0009, cx, cy);
          HUES.forEach((h, i) => cg.addColorStop(i / 7, hsla(h, 70, 1)));
          cg.addColorStop(1, hsla(HUES[0], 70, 1));
          ctx.strokeStyle = cg;
        } else ctx.strokeStyle = hsla(hueC, 70, 1);
        ctx.globalAlpha = .28 * FX; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(cx, cy, r * 1.04, 0, 7); ctx.stroke();
        ctx.globalAlpha = FX; ctx.lineWidth = 2.4; ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        const vg = ctx.createRadialGradient(cx, cy, r * .8, cx, cy, r);
        vg.addColorStop(0, "#000"); vg.addColorStop(1, "#0a0518");
        ctx.fillStyle = vg; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        drawDisk(false);

        // shards spiralling in
        shards.forEach(p => {
          p.a += dt * .0012 / Math.pow(p.d, 1.3);
          p.d -= dt * .00016 * (1 + 2.2 / p.d);
          p.rot += p.vr * dt; p.al = Math.min(1, p.al + dt / 800);
          const [x, y] = shardPos(p, cx, cy, r);
          if(p.d < 1.04){ flashes.push({ x, y, h: p.h, age: 0 }); spawnShard(p, true); return; }
          if(dt){ p.tail.push([x, y]); if(p.tail.length > 12) p.tail.shift(); }
          if(p.tail.length > 1){
            ctx.strokeStyle = hsla(p.h, 70, .28 * p.al * FX); ctx.lineWidth = p.sz * .45;
            ctx.beginPath(); p.tail.forEach((q, k) => k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
          }
          const z = p.sz * 4.2; ctx.globalAlpha = p.al * FX;
          ctx.drawImage(hs[hueIndex(p.h)], x - z / 2, y - z / 2, z, z);
          ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
          ctx.fillStyle = hsla(p.h, 82, .95); ctx.beginPath(); ctx.moveTo(0, -p.sz * 1.4); ctx.lineTo(p.sz * .7, 0); ctx.lineTo(0, p.sz * 1.4); ctx.lineTo(-p.sz * .7, 0); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(-.8, -p.sz * .6, 1.6, p.sz * 1.2);
          ctx.restore(); ctx.globalAlpha = 1;
        });

        // refraction bursts (click)
        for(let i = bRays.length - 1; i >= 0; i--){
          const b = bRays[i]; b.age += dt; const life = b.age / 650; if(life >= 1){ bRays.splice(i, 1); continue; }
          const len = 40 + life * 170;
          for(let k = 0; k < 14; k++){
            const a = b.a + k * Math.PI / 7;
            ctx.strokeStyle = hsla(HUES[k % 7], 70, (1 - life) * .8 * FX); ctx.lineWidth = 2.2 * (1 - life) + .6;
            ctx.beginPath(); ctx.moveTo(b.x + Math.cos(a) * len * .25, b.y + Math.sin(a) * len * .25); ctx.lineTo(b.x + Math.cos(a) * len, b.y + Math.sin(a) * len); ctx.stroke();
          }
        }
        for(let i = sparks.length - 1; i >= 0; i--){
          const q = sparks[i]; q.age += dt;
          const dx = cx - q.x, dy = cy - q.y, d = Math.hypot(dx, dy) || 1;
          if(d < r * 1.02 || q.age > 9000){ if(d < r * 1.1) flashes.push({ x: q.x, y: q.y, h: HUES[q.k], age: 0 }); sparks.splice(i, 1); continue; }
          q.vx += (dx / d * .00055 - dy / d * .00022) * dt; q.vy += (dy / d * .00055 + dx / d * .00022) * dt;
          const drag = Math.pow(.9985, dt); q.vx *= drag; q.vy *= drag;
          q.x += q.vx * dt; q.y += q.vy * dt;
          ctx.drawImage(hs[q.k], q.x - 6, q.y - 6, 12, 12);
        }

        // horizon flashes
        for(let i = flashes.length - 1; i >= 0; i--){
          const f = flashes[i]; f.age += dt; const life = f.age / 420; if(life >= 1){ flashes.splice(i, 1); continue; }
          const z = 34 * (1 - life * .5);
          ctx.globalAlpha = (1 - life) * FX; ctx.drawImage(white, f.x - z / 2, f.y - z / 2, z, z);
          ctx.drawImage(hs[hueIndex(f.h)], f.x - z, f.y - z, z * 2, z * 2);
        }
        ctx.globalAlpha = 1;

        // shockwaves (the Nova and clicks)
        for(let i = waves.length - 1; i >= 0; i--){
          const w = waves[i]; w.age += dt; if(w.age < 0) continue;
          const life = w.age / (w.big ? 2600 : 900); if(life >= 1){ waves.splice(i, 1); continue; }
          const rr = r + life * (w.big ? Math.max(W, H) * 1.15 : 160);
          ctx.strokeStyle = hsla(w.h, 68, (1 - life) * .8 * FX); ctx.lineWidth = w.big ? 3.5 * (1 - life) + 1 : 2;
          ctx.beginPath(); ctx.arc(w.x, w.y, rr, 0, 7); ctx.stroke();
        }

        // rainbow cursor trail, pulled into the void
        for(let i = trail.length - 1; i >= 0; i--){
          const q = trail[i]; q.age += dt; const life = q.age / 1800;
          const dx = cx - q.x, dy = cy - q.y, d = Math.hypot(dx, dy) || 1;
          if(life >= 1 || d < r){ trail.splice(i, 1); continue; }
          q.x += (dx / d * .16 - dy / d * .11) * dt; q.y += (dy / d * .16 + dx / d * .11) * dt;
          const z = 12 * (1 - life * .5);
          ctx.globalAlpha = (1 - life) * FX;
          ctx.drawImage(hs[(i + ((t * .004) | 0)) % 7], q.x - z / 2, q.y - z / 2, z, z);
        }
        ctx.globalAlpha = 1;

        // the Nova's spectral flash
        if(nova){
          nova += dt; const life = nova / 2600;
          if(life >= 1) nova = 0;
          else {
            const a = Math.pow(1 - life, 3) * .4 * FX;
            const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * .9);
            fg.addColorStop(0, `rgba(255,255,255,${a})`); fg.addColorStop(.25, hsla(hueC, 70, a * .7)); fg.addColorStop(1, hsla((hueC + 180) % 360, 70, 0));
            ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H);
          }
        }
        ctx.globalCompositeOperation = "source-over";
      },
      // Click: a refraction burst - the spot shatters into spectral rays
      // and sparks that the void pulls in.
      burst(b){
        bRays.push({ x: b.x, y: b.y, a: rnd(0, 6.28), age: 0 });
        waves.push({ x: b.x, y: b.y, age: 0, h: HUES[(Math.random() * 7) | 0] });
        for(let i = 0; i < 28; i++){
          const a = rnd(0, Math.PI * 2), sp = rnd(.12, .42);
          sparks.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, k: i % 7, age: 0 });
        }
        if(sparks.length > 400) sparks.splice(0, sparks.length - 400);
      }
    };
  })();

  let lastTrail = 0, active = false;
  document.addEventListener("pointermove", e => {
    if(!active || !fine.matches) return;
    tPX = e.clientX / Math.max(1, window.innerWidth) * 2 - 1; tPY = e.clientY / Math.max(1, window.innerHeight) * 2 - 1;
    const now = performance.now();
    if(now - lastTrail < 28) return;
    lastTrail = now;
    trail.push({ x: e.clientX + OX, y: e.clientY + OY, age: 0 });
    if(trail.length > 70) trail.shift();
  }, { passive: true });

  function bind(v){ ctx = v.ctx; W = v.W; H = v.H; OX = v.ox; OY = v.oy; }
  api.add("prismaticvoid", {
    init(v){
      bind(v); active = true; trail.length = 0;
      EV = 0; nextEv = 6000; root.classList.remove("prv-ev");
      scene.init();
    },
    draw(t, dt, v){
      bind(v); active = root.getAttribute("data-theme") === "prismaticvoid";
      PX += (tPX - PX) * Math.min(1, dt * .004); PY += (tPY - PY) * Math.min(1, dt * .004);
      if(dt > 0){
        nextEv -= dt;
        if(nextEv <= 0 && !EV){ EV = 1; nextEv = 14000; scene.event(); root.classList.add("prv-ev"); }
        if(EV){ EV += dt; if(EV > 1400) root.classList.remove("prv-ev"); if(EV > EV_LEN) EV = 0; }
      }
      scene.draw(t, dt);
    },
    click(x, y){ scene.burst({ x, y }); }
  });
  // The frames' Nova glow must not stay on after leaving the theme.
  new MutationObserver(() => {
    if(root.getAttribute("data-theme") !== "prismaticvoid" || root.getAttribute("data-bgmode") !== "image"){ active = false; root.classList.remove("prv-ev"); }
  }).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-bgmode"] });
})();
