// ---- CANVAS PACK BACKGROUNDS (Abyssal Tide, Solar Eclipse, Phantom
// Veil, Clockwork, Toxic Hazard; more register through
// window.JBPackScenes, see 33-pack-scenes-2026.js) ----
//
// These five packs have no artwork: in Image mode their background is
// drawn live here, on one fixed canvas behind the page (z-index -2,
// where body::before paints the other packs' photos). One Color mode
// removes the canvas and the theme's gradient shows, like every other
// theme. Frames, corners, fonts and font colors are plain CSS in
// style.css ("THE FIVE CANVAS PACKS").
//
//   - Runs only while <html> has one of the five themes AND
//     data-bgmode="image"; watches both attributes.
//   - Stops on a hidden tab. Under reduced motion it draws one still
//     frame and nothing moves.
//   - Touch devices: device pixel ratio 1 and 30 frames a second
//     (battery). Desktop: ratio up to 1.5, at most 50 frames a second.
//     If frames keep taking too long the scene steps its quality down
//     (lower ratio, then 30 fps) instead of stuttering more and more.
//   - The Background Blur slider applies (filter on the canvas, only
//     while it is above 0; a blurred scene is drawn at half ratio).
//   - Click positions are mapped into the canvas, which is oversized by
//     20 px on every side (see .pack-scene) - without that the effects
//     landed 20 px up and left of the pointer.
//   - A click on empty page (not a control, not inside a modal) plays
//     the pack's click effect in the background: a ripple, a solar
//     flare, a spirit, sparks, an acid splash.
//
// The drawing code is the one from previews/new-packs-preview.html
// (published for the user), with its Effects slider fixed at 100%.
(function(){
  'use strict';
  const root = document.documentElement;
  const KEYS = ['abyssaltide', 'solareclipse', 'phantomveil', 'clockwork', 'toxichazard'];
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = window.matchMedia('(pointer: coarse)');
  const FX = 1;

  let cv = null, ctx = null, W = 0, H = 0, DPR = 1;
  let cvLeft = 0, cvTop = 0;   // canvas origin in viewport coordinates
  let blurPx = 0;              // Background Blur slider, px
  let quality = 0;             // 0 full, 1 lower ratio, 2 also 30 fps
  let current = null, currentKey = null;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // soft round sprite, tinted, reused by every pack
  function sprite(color, size){
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d"); const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    grd.addColorStop(0, color); grd.addColorStop(.35, color.replace(/[\d.]+\)$/, ".35)")); grd.addColorStop(1, color.replace(/[\d.]+\)$/, "0)"));
    g.fillStyle = grd; g.fillRect(0, 0, size, size);
    return c;
  }

  const bursts = []; // click effects, pack specific

  // 1. ABYSSAL TIDE
  const tide = (function(){
    const glow = sprite("rgba(90,255,235,1)", 64), glowB = sprite("rgba(120,190,255,1)", 64);
    let motes = [];
    return {
      init(){ const n = Math.round(Math.min(140, W * H / 9000)); motes = Array.from({length: n}, () => ({ x: rnd(0,W), y: rnd(0,H), r: rnd(1.5,5), s: rnd(.12,.55), ph: rnd(0,6.3), b: Math.random() < .3 })); },
      draw(t, dt){
        const g = ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,"#043a4f"); g.addColorStop(.35,"#021a2a"); g.addColorStop(1,"#00060c");
        ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
        ctx.globalCompositeOperation = "lighter";
        // light shafts
        // The shaft gradient only depends on H: one per frame, not six.
        const sg = ctx.createLinearGradient(0,0,0,H * .8);
        sg.addColorStop(0, `rgba(120,255,240,${.07 * FX})`); sg.addColorStop(1, "rgba(120,255,240,0)");
        ctx.fillStyle = sg;
        for(let i = 0; i < 6; i++){
          const x = (i + .5) / 6 * W + Math.sin(t * .00025 + i * 1.7) * 90;
          const w = 60 + 40 * Math.sin(t * .0004 + i);
          ctx.beginPath(); ctx.moveTo(x - w/2, 0); ctx.lineTo(x + w/2, 0); ctx.lineTo(x + w * 1.6 + 120, H * .8); ctx.lineTo(x - w * .4 + 120, H * .8); ctx.closePath(); ctx.fill();
        }
        // surface caustics
        ctx.strokeStyle = `rgba(140,255,245,${.05 * FX})`; ctx.lineWidth = 1.2;
        for(let k = 0; k < 7; k++){
          ctx.beginPath();
          for(let x = 0; x <= W; x += 24){
            const y = 30 + k * 26 + Math.sin(x * .012 + t * .0012 + k) * 10 + Math.sin(x * .031 - t * .0009 * (k + 1)) * 6;
            x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.stroke();
        }
        // plankton
        motes.forEach(m => {
          m.y -= m.s * dt * .06; m.x += Math.sin(t * .001 + m.ph) * .25;
          if(m.y < -10){ m.y = H + 10; m.x = rnd(0, W); }
          const a = (.35 + .65 * Math.abs(Math.sin(t * .0015 + m.ph))) * FX;
          ctx.globalAlpha = Math.min(1, a); const s = m.r * 6;
          ctx.drawImage(m.b ? glowB : glow, m.x - s/2, m.y - s/2, s, s);
        });
        ctx.globalAlpha = 1;
        // click ripples
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt;
          const life = b.age / 2200; if(life > 1){ bursts.splice(i,1); continue; }
          for(let k = 0; k < 3; k++){
            const r = (life * 260) - k * 26; if(r <= 0) continue;
            ctx.strokeStyle = `rgba(120,255,240,${(1 - life) * .55 * FX})`; ctx.lineWidth = 2 - k * .5;
            ctx.beginPath(); ctx.ellipse(b.x, b.y, r, r * .45, 0, 0, Math.PI * 2); ctx.stroke();
          }
        }
        ctx.globalCompositeOperation = "source-over";
      }
    };
  })();

  // 2. SOLAR ECLIPSE
  const eclipse = (function(){
    let stars, rays;
    return {
      init(){
        stars = document.createElement("canvas"); stars.width = W; stars.height = H;
        const s = stars.getContext("2d");
        for(let i = 0; i < W * H / 2600; i++){ s.fillStyle = `rgba(255,240,220,${rnd(.1,.7)})`; s.fillRect(rnd(0,W), rnd(0,H), rnd(.5,1.6), rnd(.5,1.6)); }
        rays = Array.from({length: 160}, (_, i) => ({ a: i / 160 * Math.PI * 2 + rnd(-.02,.02), l: rnd(.2, 1), ph: rnd(0, 6.3), w: rnd(.6, 2.2) }));
      },
      draw(t, dt){
        ctx.fillStyle = "#030202"; ctx.fillRect(0,0,W,H);
        ctx.drawImage(stars, 0, 0);
        const cx = W * (W < 700 ? .5 : .72), cy = H * (W < 700 ? .3 : .34), R = Math.min(W, H) * (W < 700 ? .2 : .17);
        ctx.globalCompositeOperation = "lighter";
        const halo = ctx.createRadialGradient(cx, cy, R * .9, cx, cy, R * 3.6);
        halo.addColorStop(0, `rgba(255,190,90,${.5 * FX})`); halo.addColorStop(.25, `rgba(255,120,30,${.18 * FX})`); halo.addColorStop(1, "rgba(80,20,0,0)");
        ctx.fillStyle = halo; ctx.fillRect(0,0,W,H);
        const rot = t * .00004;
        rays.forEach(r => {
          const len = R * (.25 + r.l * (1.1 + .4 * Math.sin(t * .0011 + r.ph)));
          const a = r.a + rot;
          ctx.strokeStyle = `rgba(255,${200 + 40 * r.l | 0},150,${.22 * FX * r.l})`; ctx.lineWidth = r.w;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.lineTo(cx + Math.cos(a) * (R + len), cy + Math.sin(a) * (R + len)); ctx.stroke();
        });
        // diamond ring point
        const da = t * .00035;
        const dx = cx + Math.cos(da) * R * 1.01, dy = cy + Math.sin(da) * R * 1.01;
        const dg = ctx.createRadialGradient(dx, dy, 0, dx, dy, R * .7);
        dg.addColorStop(0, `rgba(255,255,245,${.95 * FX})`); dg.addColorStop(.08, `rgba(255,230,170,${.6 * FX})`); dg.addColorStop(1, "rgba(255,160,60,0)");
        ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(dx, dy, R * .7, 0, Math.PI * 2); ctx.fill();
        // flares from clicks: an arc lifting off the rim toward the click
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; const life = b.age / 1800; if(life > 1){ bursts.splice(i,1); continue; }
          const a = Math.atan2(b.y - cy, b.x - cx);
          const h = R * (.5 + 1.4 * Math.sin(Math.min(1, life * 1.4) * Math.PI / 2));
          ctx.strokeStyle = `rgba(255,${170 + 60 * (1 - life) | 0},90,${(1 - life) * .9 * FX})`; ctx.lineWidth = 3 + 5 * (1 - life);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a - .28) * R, cy + Math.sin(a - .28) * R);
          ctx.quadraticCurveTo(cx + Math.cos(a) * (R + h * 1.4), cy + Math.sin(a) * (R + h * 1.4), cx + Math.cos(a + .28) * R, cy + Math.sin(a + .28) * R);
          ctx.stroke();
          ctx.fillStyle = `rgba(255,220,150,${(1 - life) * FX})`;
          b.sparks.forEach(s => { s.x += s.vx * dt; s.y += s.vy * dt; ctx.fillRect(s.x, s.y, 2, 2); });
          // A flash where the pointer was, so the click visibly lands
          // there and not only on the sun's rim.
          if(life < .5){
            const k = 1 - life * 2, r = 10 + 50 * life;
            const fg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r);
            fg.addColorStop(0, `rgba(255,236,190,${.8 * k * FX})`); fg.addColorStop(1, "rgba(255,170,80,0)");
            ctx.fillStyle = fg; ctx.fillRect(b.x - r, b.y - r, r * 2, r * 2);
          }
        }
        ctx.globalCompositeOperation = "source-over";
        // the moon
        ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(255,236,200,${.55 * FX})`; ctx.lineWidth = 1; ctx.stroke();
        this.center = [cx, cy, R];
      },
      burst(b){
        const [cx, cy, R] = this.center || [W/2, H/3, 100];
        const a = Math.atan2(b.y - cy, b.x - cx);
        b.sparks = Array.from({length: 26}, () => { const s = rnd(.05,.22), d = a + rnd(-.5,.5); return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R, vx: Math.cos(d) * s, vy: Math.sin(d) * s }; });
      }
    };
  })();

  // 3. PHANTOM VEIL
  const phantom = (function(){
    const fog = sprite("rgba(190,180,240,1)", 256), wispS = sprite("rgba(235,230,255,1)", 48);
    let blobs = [], wisps = [];
    return {
      init(){
        blobs = Array.from({length: 16}, () => ({ x: rnd(-200, W), y: rnd(0, H), s: rnd(300, 700), v: rnd(.008, .03), a: rnd(.1, .22) }));
        wisps = Array.from({length: 7}, () => ({ cx: rnd(.1,.9), cy: rnd(.15,.9), rx: rnd(60,220), ry: rnd(30,120), sp: rnd(.00025,.0007) * (Math.random() < .5 ? -1 : 1), ph: rnd(0,6.3), trail: [] }));
      },
      draw(t, dt){
        const g = ctx.createRadialGradient(W*.5, H*.3, 0, W*.5, H*.3, Math.max(W,H) * .8);
        g.addColorStop(0, "#1c1a2c"); g.addColorStop(1, "#07070b");
        ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
        blobs.forEach(b => {
          b.x += b.v * dt; if(b.x - b.s > W){ b.x = -b.s; b.y = rnd(0, H); }
          ctx.globalAlpha = b.a * FX * (.7 + .3 * Math.sin(t * .0005 + b.y));
          ctx.drawImage(fog, b.x - b.s/2, b.y - b.s/2, b.s, b.s * .6);
        });
        ctx.globalCompositeOperation = "lighter";
        wisps.forEach(w => {
          const a = t * w.sp + w.ph;
          const x = w.cx * W + Math.cos(a) * w.rx, y = w.cy * H + Math.sin(a * 1.3) * w.ry;
          w.trail.push([x, y]); if(w.trail.length > 38) w.trail.shift();
          w.trail.forEach(([px, py], i) => { const k = i / w.trail.length; ctx.globalAlpha = k * .55 * FX; const s = 6 + 22 * k; ctx.drawImage(wispS, px - s/2, py - s/2, s, s); });
        });
        // spirits from clicks
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; const life = b.age / 2600; if(life > 1){ bursts.splice(i,1); continue; }
          const y = b.y - life * 180, sway = Math.sin(life * 9) * 14 * (1 - life);
          const fade = life < .15 ? life / .15 : 1 - (life - .15) / .85;
          ctx.globalAlpha = fade * .8 * FX;
          // Centred on the click (it used to start 15-35 px above it).
          ctx.drawImage(wispS, b.x + sway - 38, y - 45, 76, 90);
          ctx.globalAlpha = fade * .5 * FX;
          ctx.drawImage(fog, b.x - sway - 70, y - 55, 140, 110);
          ctx.fillStyle = `rgba(20,18,35,${fade * .8})`;
          ctx.beginPath(); ctx.arc(b.x + sway - 7, y - 7, 3, 0, 7); ctx.arc(b.x + sway + 7, y - 7, 3, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
      }
    };
  })();

  // 4. CLOCKWORK
  const clock = (function(){
    let gears = [], dust = [];
    function gearPath(r, teeth){
      const p = new Path2D(); const ri = r * .84, depth = r * .16;
      for(let i = 0; i < teeth; i++){
        const a0 = i / teeth * Math.PI * 2, a1 = (i + .5) / teeth * Math.PI * 2, st = Math.PI / teeth * .45;
        const pts = [[ri, a0 - st], [ri + depth, a0 - st * .6], [ri + depth, a0 + st * .6], [ri, a0 + st], [ri, a1]];
        pts.forEach(([rr, aa], k) => { const x = Math.cos(aa) * rr, y = Math.sin(aa) * rr; (i === 0 && k === 0) ? p.moveTo(x, y) : p.lineTo(x, y); });
      }
      p.closePath();
      p.moveTo(r * .28, 0); p.arc(0, 0, r * .28, 0, Math.PI * 2, true);
      for(let k = 0; k < 5; k++){ const a = k / 5 * Math.PI * 2; const x = Math.cos(a) * r * .56, y = Math.sin(a) * r * .56; p.moveTo(x + r * .14, y); p.arc(x, y, r * .14, 0, Math.PI * 2, true); }
      return p;
    }
    // Gears and the clock's ring and ticks never change shape, so they
    // are drawn once into sprites at init and only blitted (rotated)
    // every frame - that was ~70 strokes and 6 gradients a frame.
    let face = null;
    function gearSprite(gr){
      const pad = 2, size = Math.ceil((gr.r * 1.02 + pad) * 2), sc = DPR;
      const c = document.createElement('canvas'); c.width = c.height = Math.max(1, Math.round(size * sc));
      const g = c.getContext('2d'); g.scale(sc, sc); g.translate(size / 2, size / 2);
      const lg = g.createLinearGradient(-gr.r, -gr.r, gr.r, gr.r);
      lg.addColorStop(0, `rgba(240,200,120,${.3 * FX})`); lg.addColorStop(.5, `rgba(140,90,35,${.22 * FX})`); lg.addColorStop(1, `rgba(230,180,95,${.28 * FX})`);
      g.fillStyle = lg; g.fill(gr.path, "evenodd");
      g.strokeStyle = `rgba(255,220,150,${.25 * FX})`; g.lineWidth = 1; g.stroke(gr.path);
      return { canvas: c, size };
    }
    function faceSprite(R){
      const size = Math.ceil(R * 2 + 6), sc = DPR;
      const c = document.createElement('canvas'); c.width = c.height = Math.max(1, Math.round(size * sc));
      const g = c.getContext('2d'); g.scale(sc, sc); g.translate(size / 2, size / 2);
      g.strokeStyle = `rgba(227,177,92,${.22 * FX})`; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
      g.beginPath(); g.arc(0, 0, R * .92, 0, 7); g.stroke();
      for(let i = 0; i < 60; i++){ const a = i / 60 * Math.PI * 2, l = i % 5 ? .04 : .1; g.lineWidth = i % 5 ? 1 : 3;
        g.beginPath(); g.moveTo(Math.cos(a) * R * .92, Math.sin(a) * R * .92); g.lineTo(Math.cos(a) * R * (.92 - l), Math.sin(a) * R * (.92 - l)); g.stroke(); }
      return { canvas: c, size, R };
    }
    return {
      init(){
        const S = Math.min(W, H);
        // a meshing train: each next gear touches the previous and turns the other way
        const spec = [[.16, 24], [.09, 14], [.13, 20], [.06, 10], [.11, 18], [.075, 12]];
        gears = []; let x = W * .04, y = H * .86, dir = 1, ang = 0;
        spec.forEach(([rf, teeth], i) => {
          const r = S * rf;
          if(i){ const prev = gears[i - 1]; const d = (prev.r + r) * .93; ang = (i % 2 ? -.55 : .45) + rnd(-.15, .15); x = prev.x + Math.cos(ang) * d; y = prev.y + Math.sin(ang) * d; }
          gears.push({ x, y, r, teeth, dir, speed: 1 / teeth, path: gearPath(r, teeth) });
          dir = -dir;
        });
        gears.forEach(gr => { gr.sprite = gearSprite(gr); });
        face = faceSprite(Math.min(W, H) * .24);
        dust = Array.from({length: 70}, () => ({ x: rnd(0,W), y: rnd(0,H), v: rnd(.004,.02), p: rnd(0,6.3) }));
      },
      draw(t, dt){
        const g = ctx.createRadialGradient(W*.5, H*.45, 0, W*.5, H*.45, Math.max(W,H) * .75);
        g.addColorStop(0, "#2a1a0d"); g.addColorStop(1, "#080503");
        ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
        // clock face, ticking real seconds
        const cx = W * .78, cy = H * .3, R = Math.min(W, H) * .24;
        if(face) ctx.drawImage(face.canvas, cx - face.size / 2, cy - face.size / 2, face.size, face.size);
        ctx.save(); ctx.translate(cx, cy);
        const now = new Date(); const sec = now.getSeconds() + Math.min(1, now.getMilliseconds() / 90) ;
        const hand = (frac, len, w) => { const a = frac * Math.PI * 2 - Math.PI / 2; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(-Math.cos(a) * len * .15, -Math.sin(a) * len * .15); ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len); ctx.stroke(); };
        ctx.strokeStyle = `rgba(240,200,120,${.4 * FX})`;
        hand((now.getHours() % 12 + now.getMinutes() / 60) / 12, R * .5, 5);
        hand((now.getMinutes() + now.getSeconds() / 60) / 60, R * .74, 3);
        ctx.strokeStyle = `rgba(255,120,60,${.55 * FX})`; hand(sec / 60, R * .82, 1.5);
        ctx.restore();
        // gears, meshed by tooth count
        const base = t * .0012;
        gears.forEach(gr => {
          ctx.save(); ctx.translate(gr.x, gr.y); ctx.rotate(base * gr.speed * 10 * gr.dir);
          const sp = gr.sprite;
          ctx.drawImage(sp.canvas, -sp.size / 2, -sp.size / 2, sp.size, sp.size);
          ctx.restore();
        });
        // dust in lamplight
        ctx.fillStyle = `rgba(255,220,160,${.35 * FX})`;
        dust.forEach(d => { d.y -= d.v * dt; d.x += Math.sin(t * .0007 + d.p) * .15; if(d.y < 0){ d.y = H; d.x = rnd(0,W); } ctx.fillRect(d.x, d.y, 1.4, 1.4); });
        // sparks from clicks
        ctx.globalCompositeOperation = "lighter";
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; const life = b.age / 1100; if(life > 1){ bursts.splice(i,1); continue; }
          // One path per burst (same colour for all its sparks).
          ctx.strokeStyle = `rgba(255,${190 - 80 * life | 0},80,${(1 - life) * FX})`; ctx.lineWidth = 1.6;
          ctx.beginPath();
          b.sparks.forEach(s => {
            s.vy += .0009 * dt; const nx = s.x + s.vx * dt, ny = s.y + s.vy * dt;
            ctx.moveTo(s.x, s.y); ctx.lineTo(nx, ny); s.x = nx; s.y = ny;
          });
          ctx.stroke();
        }
        ctx.globalCompositeOperation = "source-over";
      },
      burst(b){ b.sparks = Array.from({length: 34}, () => { const a = rnd(-Math.PI, 0), s = rnd(.15, .5); return { x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s }; }); }
    };
  })();

  // 5. TOXIC HAZARD
  const toxic = (function(){
    const glow = sprite("rgba(170,255,40,1)", 64);
    let drops = [], flash = 0, nextFlash = 0, bubbles = [];
    return {
      init(){
        drops = Array.from({length: Math.round(W / 22)}, () => ({ x: rnd(0,W), y: rnd(-H,H), v: rnd(.08,.3), l: rnd(6,18) }));
        bubbles = Array.from({length: 40}, () => ({ x: rnd(0,W), y: rnd(H*.7,H), r: rnd(2,7), v: rnd(.02,.07) }));
      },
      draw(t, dt){
        ctx.fillStyle = "#040703"; ctx.fillRect(0,0,W,H);
        // pulsing pool of light at the bottom
        const pulse = .7 + .3 * Math.sin(t * .0018);
        const pg = ctx.createRadialGradient(W*.5, H*1.05, 0, W*.5, H*1.05, Math.max(W,H) * .8);
        pg.addColorStop(0, `rgba(160,255,20,${.28 * pulse * FX})`); pg.addColorStop(.4, `rgba(60,140,0,${.12 * FX})`); pg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = pg; ctx.fillRect(0,0,W,H);
        // faint trefoil, slowly turning
        const cx = W * .5, cy = H * .45, R = Math.min(W,H) * .3;
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * .00006);
        ctx.fillStyle = `rgba(200,255,31,${.05 * FX})`;
        for(let k = 0; k < 3; k++){ const a = k * Math.PI * 2 / 3 - Math.PI / 2; ctx.beginPath(); ctx.moveTo(Math.cos(a - .5) * R * .22, Math.sin(a - .5) * R * .22); ctx.arc(0, 0, R, a - .5, a + .5); ctx.arc(0, 0, R * .22, a + .5, a - .5, true); ctx.fill(); }
        ctx.beginPath(); ctx.arc(0, 0, R * .14, 0, 7); ctx.fill();
        ctx.restore();
        ctx.globalCompositeOperation = "lighter";
        // falling acid
        ctx.strokeStyle = `rgba(190,255,40,${.4 * FX})`; ctx.lineWidth = 1.5;
        ctx.beginPath();
        drops.forEach(d => { d.y += d.v * dt; if(d.y > H){ d.y = rnd(-80, -10); d.x = rnd(0,W); } ctx.moveTo(d.x, d.y); ctx.lineTo(d.x, d.y + d.l); });
        ctx.stroke();
        bubbles.forEach(b => { b.y -= b.v * dt; if(b.y < H * .55){ b.y = H + 5; b.x = rnd(0,W); } ctx.globalAlpha = .45 * FX; ctx.drawImage(glow, b.x - b.r * 2, b.y - b.r * 2, b.r * 4, b.r * 4); });
        ctx.globalAlpha = 1;
        // splashes
        for(let i = bursts.length - 1; i >= 0; i--){
          const b = bursts[i]; b.age += dt; const life = b.age / 1300; if(life > 1){ bursts.splice(i,1); continue; }
          b.sparks.forEach(s => { s.vy += .0012 * dt; s.x += s.vx * dt; s.y += s.vy * dt; ctx.globalAlpha = (1 - life) * FX; const r = s.r * (1 - life * .5); ctx.drawImage(glow, s.x - r * 3, s.y - r * 3, r * 6, r * 6); });
          ctx.globalAlpha = 1;
          ctx.strokeStyle = `rgba(200,255,31,${(1 - life) * .7 * FX})`; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(b.x, b.y, life * 90, 0, 7); ctx.stroke();
        }
        // Geiger crackle
        if(t > nextFlash){ flash = 1; nextFlash = t + rnd(700, 3800); }
        if(flash > 0){ ctx.fillStyle = `rgba(170,255,30,${flash * .09 * FX})`; ctx.fillRect(0,0,W,H); flash -= dt / 140; }
        ctx.globalCompositeOperation = "source-over";
      },
      burst(b){ b.sparks = Array.from({length: 28}, () => { const a = rnd(-Math.PI * .95, -Math.PI * .05), s = rnd(.12, .45); return { x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: rnd(2, 5) }; }); }
    };
  })();


  const SCENES = { abyssaltide: tide, solareclipse: eclipse, phantomveil: phantom, clockwork: clock, toxichazard: toxic };
  // What a scene defined in another file needs (33-pack-scenes-2026.js):
  // it has no access to this closure's canvas.
  // ox/oy: where the viewport starts inside the oversized canvas, for a
  // scene that has to fit the visible screen exactly (Source Code).
  function view(){ return { ctx, W, H, ox: Math.max(0, -cvLeft), oy: Math.max(0, -cvTop) }; }
  // Later scene files register here: { init(view), draw(t, dtMs, view),
  // click(x, y) | null }. Re-syncs in case that theme is already on.
  window.JBPackScenes = {
    add(key, scene){
      SCENES[key] = scene;
      if(KEYS.indexOf(key) === -1) KEYS.push(key);
      if(root.getAttribute('data-theme') === key){ currentKey = null; sync(); }
    }
  };

  function pixelRatio(){
    let r = coarse.matches ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    if(quality >= 1) r = Math.min(r, 1) * .75;
    // Blurred, fine detail is invisible anyway: half the pixels.
    if(blurPx > 0) r *= .5;
    return Math.max(.4, r);
  }

  function resize(){
    if(!cv) return;
    DPR = pixelRatio();
    const r = cv.getBoundingClientRect();
    cvLeft = r.left; cvTop = r.top;
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if(current && current.init) current.init(view());
    if(!raf) frame(performance.now());
  }

  // Background Blur: read from <html>'s inline --bg-blur (applyBgBlur in
  // 01-ui-core.js). No filter at all at 0 px - an idle blur(0px) filter
  // still costs a full-screen compositing pass every frame.
  function syncBlur(){
    const raw = root.style.getPropertyValue('--bg-blur');
    const px = Math.max(0, parseFloat(raw) || 0);
    const changed = (px > 0) !== (blurPx > 0);
    blurPx = px;
    if(cv) cv.style.filter = px > 0 ? `blur(${px}px)` : 'none';
    if(changed && cv) resize();
  }

  let last = 0, raf = 0, lastDraw = 0;
  let costSum = 0, costFrames = 0;
  function frameBudget(){
    if(coarse.matches || quality >= 2) return 31;  // ~30 fps
    return 19;                                     // ~50 fps
  }
  // Steps quality down when the average draw keeps eating the frame.
  function trackCost(ms){
    costSum += ms; costFrames++;
    if(costFrames < 90) return;
    const avg = costSum / costFrames;
    costSum = 0; costFrames = 0;
    if(avg > 9 && quality < 2){
      quality++;
      resize();
    }
  }
  function frame(now){
    raf = 0;
    if(!current) return;
    const still = reduce.matches;
    // Skip frames that come sooner than the budget (a 120/144 Hz screen
    // would otherwise draw the whole scene 2-3x as often for nothing).
    if(!still && now - lastDraw < frameBudget() - 2){ raf = requestAnimationFrame(frame); return; }
    const dt = still ? 0 : Math.min(50, now - last);
    last = now; lastDraw = now;
    const t0 = performance.now();
    current.draw(now, dt, view());
    if(!still) trackCost(performance.now() - t0);
    if(!still && !document.hidden) raf = requestAnimationFrame(frame);
  }
  function start(){ if(!raf && current){ last = performance.now(); raf = requestAnimationFrame(frame); } }
  function stop(){ if(raf){ cancelAnimationFrame(raf); raf = 0; } }

  function sync(){
    const theme = root.getAttribute('data-theme');
    const want = root.getAttribute('data-bgmode') === 'image' && KEYS.indexOf(theme) !== -1 ? theme : null;
    if(want === currentKey) return;
    stop();
    bursts.length = 0;
    currentKey = want;
    current = want ? SCENES[want] : null;
    if(!want){
      if(cv){ cv.remove(); cv = null; ctx = null; }
      return;
    }
    if(!cv){
      cv = document.createElement('canvas');
      cv.className = 'pack-scene';
      cv.setAttribute('aria-hidden', 'true');
      ctx = cv.getContext('2d', { alpha: false });
      document.body.insertBefore(cv, document.body.firstChild);
    }
    quality = 0; costSum = 0; costFrames = 0;
    syncBlur();
    resize();
    start();
  }

  new MutationObserver(records => {
    if(records.some(r => r.attributeName === 'style')) syncBlur();
    if(records.some(r => r.attributeName !== 'style')) sync();
  }).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-bgmode', 'style'] });
  // Debounced: a phone's address bar showing/hiding fires a burst of
  // resizes, and each one rebuilt the whole scene.
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    if(!current) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if(current) resize(); }, 150);
  });
  // Scrolling doesn't move a fixed canvas, but keep the origin exact.
  window.addEventListener('scroll', () => {
    if(!cv) return;
    const r = cv.getBoundingClientRect();
    cvLeft = r.left; cvTop = r.top;
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { if(document.hidden) stop(); else start(); });
  if(reduce.addEventListener) reduce.addEventListener('change', () => { stop(); start(); });

  const CONTROLS = 'a, button, input, select, textarea, label, summary, [role="button"], [contenteditable], .opt-card, .slot, .built-item-row, .modal-overlay, .chat-drawer, .side-drawer';
  document.addEventListener('pointerdown', e => {
    if(!current || reduce.matches) return;
    if(e.target.closest && e.target.closest(CONTROLS)) return;
    // Viewport -> canvas coordinates (the canvas starts 20 px off screen).
    const b = { x: e.clientX - cvLeft, y: e.clientY - cvTop, age: 0 };
    if(current.click){ current.click(b.x, b.y); return; }
    if(current.click === null) return;   // a registered scene without one
    if(current.burst) current.burst(b);
    bursts.push(b);
    if(bursts.length > 8) bursts.shift();
  }, { passive: true });

  sync();
})();
