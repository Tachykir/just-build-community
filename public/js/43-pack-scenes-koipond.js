// ---- CANVAS PACK BACKGROUND: KOI POND (Unique) ----
//
// Built from Handoff/previews/koi-pond-preview.html (Effects at 100%),
// on the runner in 31-pack-scenes.js (window.JBPackScenes), which owns
// the canvas, Image mode, Background Blur, reduced motion, the frame
// budget and the click mapping.
//
// A pond seen from above: pebbles and caustic light on the bottom, koi
// of seven varieties with their shadows, lily pads and lotus on the
// surface, falling leaves, a dragonfly now and then. Click: a ripple
// that pushes the pads and sends the koi fleeing. A still cursor draws
// the curious koi; a moving one leaves a light wake. Every ~16 s a rain
// shower rings the whole pond (the frames stay as they are).
(function(){
  'use strict';
  const api = window.JBPackScenes;
  if(!api) return;
  const root = document.documentElement;
  let ctx = null, W = 0, H = 0, OX = 0, OY = 0;
  const FX = 1;
  const fine = window.matchMedia('(pointer: fine)');
  const rnd = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;
  function angDiff(a, b){ let d = b - a; while(d > Math.PI) d -= TAU; while(d < -Math.PI) d += TAU; return d; }
  // Pointer (for the curious koi and the wake), and the rain shower
  // (EV: 0 = none, else ms since it started).
  let MX = -1e4, MY = -1e4, stillFor = 0;
  let EV = 0, nextEv = 7000;
  const EV_LEN = 4200;

  const scene = (function(){
    let bg = null, shade = null, caus = null;
    let fish = [], pads = [], ripples = [], leaves = [], fly = null, nextFly = 9000, nextLeaf = 1500;
    let causT = 0, flees = [];
    const mobile = () => W < 700;
    // Varieties: base color, spots [t along body 0..1, lateral -1..1, size, color], fins.
    const VARIETIES = [
      { name: "Kohaku", base: "#f5efe4", fin: "rgba(250,245,236,.55)", spots: [[.12,0,.9,"#e8452c"],[.42,-.2,1.1,"#e8452c"],[.62,.3,.8,"#e8452c"]] },
      { name: "Showa", base: "#1d1b1b", fin: "rgba(40,36,36,.55)", spots: [[.15,.1,1,"#e04a2a"],[.4,-.35,.8,"#f2eee6"],[.55,.3,.9,"#e04a2a"],[.75,-.1,.6,"#f2eee6"]] },
      { name: "Sanke", base: "#f5efe4", fin: "rgba(250,245,236,.55)", spots: [[.2,.15,1,"#e8452c"],[.5,-.25,.9,"#e8452c"],[.38,.45,.35,"#1d1b1b"],[.66,-.4,.3,"#1d1b1b"],[.8,.2,.28,"#1d1b1b"]] },
      { name: "Ogon", base: "#f0b23a", fin: "rgba(255,214,120,.55)", gold: true, spots: [] },
      { name: "Asagi", base: "#7f9db3", fin: "rgba(255,160,90,.5)", edge: "#ff8a3d", spots: [[.05,0,.7,"#cfdde6"]] },
      { name: "Tancho", base: "#f5efe4", fin: "rgba(250,245,236,.55)", spots: [[.07,0,.62,"#e8452c"]] },
      { name: "Chagoi", base: "#9a6a3e", fin: "rgba(170,120,70,.5)", spots: [[.5,0,1.4,"#8a5c33"]] },
      { name: "Kohaku", base: "#f5efe4", fin: "rgba(250,245,236,.55)", spots: [[.25,.2,1.2,"#e8452c"],[.55,-.1,1,"#e8452c"]] },
      { name: "Kigoi", base: "#ff8a2a", fin: "rgba(255,170,90,.55)", spots: [[.1,0,.5,"#ffb46a"]] }
    ];
    const WIDTH = [.62, .86, .98, 1, .95, .84, .68, .5, .33, .2];

    function buildBg(){
      bg = document.createElement("canvas"); bg.width = W; bg.height = H;
      const g = bg.getContext("2d");
      const base = g.createRadialGradient(W * .5, H * .5, 0, W * .5, H * .5, Math.max(W, H) * .75);
      base.addColorStop(0, "#1b5a4e"); base.addColorStop(.55, "#0f4038"); base.addColorStop(1, "#06231f");
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      // pebbles, on their own layer so they can be softened in one pass
      const pl = document.createElement("canvas"); pl.width = bg.width; pl.height = bg.height;
      { const g = pl.getContext("2d");
      const n = Math.round(W * H / (mobile() ? 1100 : 900));
      const tones = ["#6f7a5e", "#8a8468", "#5d6b58", "#9c9277", "#4f5c4c", "#7d6f58", "#a9a189"];
      for(let i = 0; i < n; i++){
        const x = rnd(0, W), y = rnd(0, H), r = rnd(3, 11) * (Math.random() < .08 ? 2 : 1);
        g.save(); g.translate(x, y); g.rotate(rnd(0, TAU));
        g.globalAlpha = rnd(.2, .42);
        g.fillStyle = tones[(Math.random() * tones.length) | 0];
        g.beginPath(); g.ellipse(0, 0, r, r * rnd(.55, .85), 0, 0, TAU); g.fill();
        g.globalAlpha *= .6; g.fillStyle = "rgba(255,255,240,.35)";
        g.beginPath(); g.ellipse(-r * .3, -r * .25, r * .35, r * .2, 0, 0, TAU); g.fill();
        g.restore();
      }
      }
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = "blur(1.4px)"; g.drawImage(pl, 0, 0); g.restore();
      // water depth over the pebbles: deeper in the middle
      g.globalAlpha = 1;
      const deep = g.createRadialGradient(W * .5, H * .52, 0, W * .5, H * .52, Math.max(W, H) * .6);
      deep.addColorStop(0, "rgba(6,50,44,.55)"); deep.addColorStop(.6, "rgba(8,60,52,.3)"); deep.addColorStop(1, "rgba(10,40,34,.15)");
      g.fillStyle = deep; g.fillRect(0, 0, W, H);
      // sunken leaves
      for(let i = 0; i < 10; i++) drawLeaf(g, rnd(0, W), rnd(0, H), rnd(0, TAU), rnd(8, 13), "rgba(110,70,30,.35)");
      // mossy stones at the edges (above water)
      const stones = mobile() ? 5 : 9;
      for(let i = 0; i < stones; i++){
        const side = i % 4, t = rnd(.05, .95);
        const x = side === 0 ? t * W : side === 1 ? W + rnd(-10, 20) : side === 2 ? t * W : rnd(-20, 10);
        const y = side === 0 ? rnd(-20, 10) : side === 1 ? t * H : side === 2 ? H + rnd(-10, 20) : t * H;
        const r = rnd(38, 80) * (mobile() ? .7 : 1);
        g.save(); g.translate(x, y); g.rotate(rnd(0, TAU));
        g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(8, 10, r, r * .75, 0, 0, TAU); g.fill();
        const sg = g.createRadialGradient(-r * .3, -r * .3, 0, 0, 0, r);
        sg.addColorStop(0, "#9a9a88"); sg.addColorStop(.7, "#5f6457"); sg.addColorStop(1, "#3c4238");
        g.fillStyle = sg; g.beginPath(); g.ellipse(0, 0, r, r * .75, 0, 0, TAU); g.fill();
        g.fillStyle = "rgba(90,130,60,.55)"; g.beginPath(); g.ellipse(r * .15, -r * .2, r * .55, r * .32, .4, 0, TAU); g.fill();
        g.restore();
      }
      // shade of the trees above, drawn separately so it can sway
      shade = document.createElement("canvas"); shade.width = Math.round(W / 2); shade.height = Math.round(H / 2);
      const s = shade.getContext("2d"); s.scale(.5, .5);
      for(let i = 0; i < 26; i++){
        const edge = Math.random() < .5;
        const x = edge ? (Math.random() < .5 ? rnd(-60, W * .18) : rnd(W * .82, W + 60)) : rnd(0, W);
        const y = edge ? rnd(0, H) : (Math.random() < .5 ? rnd(-60, H * .15) : rnd(H * .85, H + 60));
        const r = rnd(60, 160);
        const sh = s.createRadialGradient(x, y, 0, x, y, r);
        sh.addColorStop(0, "rgba(0,12,10,.5)"); sh.addColorStop(1, "rgba(0,12,10,0)");
        s.fillStyle = sh; s.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    // Caustics: a tileable Voronoi-edge network, bright where two cells meet.
    function buildCaustics(){
      const S = 192; caus = document.createElement("canvas"); caus.width = caus.height = S;
      const g = caus.getContext("2d"); const img = g.createImageData(S, S);
      const pts = Array.from({ length: 14 }, () => [Math.random() * S, Math.random() * S]);
      for(let y = 0; y < S; y++) for(let x = 0; x < S; x++){
        let d1 = 1e9, d2 = 1e9;
        for(const [px, py] of pts) for(let ox = -S; ox <= S; ox += S) for(let oy = -S; oy <= S; oy += S){
          const dx = x - px - ox, dy = y - py - oy, d = dx * dx + dy * dy;
          if(d < d1){ d2 = d1; d1 = d; } else if(d < d2) d2 = d;
        }
        const e = Math.sqrt(d2) - Math.sqrt(d1);
        const v = Math.max(0, 1 - e / 11);
        const i = (y * S + x) * 4;
        img.data[i] = 190; img.data[i + 1] = 255; img.data[i + 2] = 230; img.data[i + 3] = Math.round(v * v * v * 255);
      }
      g.putImageData(img, 0, 0);
    }
    // Two drifting layers, pre-tiled at low resolution: a scaled
    // drawImage per frame costs far less than a pattern fill.
    let causLayers = [];
    function buildCausLayers(){
      causLayers = [[.010, .006, 2.6, 0], [-.008, .009, 3.3, 97]].map(([sx, sy, sc, o]) => {
        const c = document.createElement("canvas");
        c.width = Math.ceil(W / sc) + 384; c.height = Math.ceil(H / sc) + 384;
        const g = c.getContext("2d"); g.fillStyle = g.createPattern(caus, "repeat"); g.fillRect(0, 0, c.width, c.height);
        return { c, sx, sy, sc, o };
      });
    }
    function drawLeaf(g, x, y, a, s, color){
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = color; g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * .55, s, 0); g.quadraticCurveTo(0, s * .55, -s, 0); g.fill();
      g.strokeStyle = "rgba(0,0,0,.2)"; g.lineWidth = .8; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s * .9, 0); g.stroke();
      g.restore();
    }
    function makePad(){
      const r = rnd(22, 44) * (mobile() ? .8 : 1);
      const c = document.createElement("canvas"); const S = Math.ceil(r * 2 + 8); c.width = c.height = S;
      const g = c.getContext("2d"); g.translate(S / 2, S / 2);
      const notch = .32;
      const pg = g.createRadialGradient(-r * .2, -r * .2, 0, 0, 0, r);
      pg.addColorStop(0, "#6fae5a"); pg.addColorStop(.7, "#3f7e3c"); pg.addColorStop(1, "#2c5e2e");
      g.fillStyle = pg; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, notch / 2, TAU - notch / 2); g.closePath(); g.fill();
      g.strokeStyle = "rgba(20,50,20,.5)"; g.lineWidth = 1.2; g.stroke();
      g.strokeStyle = "rgba(160,210,130,.35)"; g.lineWidth = .8;
      for(let k = 0; k < 9; k++){ const a = notch / 2 + (TAU - notch) * (k + .5) / 9; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * .92, Math.sin(a) * r * .92); g.stroke(); }
      g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.ellipse(-r * .35, -r * .35, r * .3, r * .14, -.7, 0, TAU); g.fill();
      const lotus = Math.random() < .38;
      if(lotus){
        const fr = r * .5;
        for(let layer = 0; layer < 2; layer++){
          const n = layer ? 6 : 8, len = fr * (layer ? .75 : 1);
          for(let k = 0; k < n; k++){
            const a = k / n * TAU + layer * .3;
            g.save(); g.rotate(a);
            const lg = g.createLinearGradient(0, 0, len, 0);
            lg.addColorStop(0, layer ? "#fff3f6" : "#ffd6e4"); lg.addColorStop(1, layer ? "#ff9cc0" : "#f27aa6");
            g.fillStyle = lg; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * .5, -len * .38, len, 0); g.quadraticCurveTo(len * .5, len * .38, 0, 0); g.fill();
            g.restore();
          }
        }
        g.fillStyle = "#ffd84a"; g.beginPath(); g.arc(0, 0, fr * .22, 0, TAU); g.fill();
      }
      return { c, r, S, x: rnd(0, W), y: rnd(0, H), a: rnd(0, TAU), va: rnd(-.00004, .00004), vx: rnd(-.004, .004), vy: rnd(-.004, .004), lotus, bob: rnd(0, TAU) };
    }
    function newFish(i){
      const v = VARIETIES[i % VARIETIES.length];
      const len = rnd(110, 175) * (mobile() ? .62 : 1);
      const x = rnd(W * .1, W * .9), y = rnd(H * .1, H * .9), a = rnd(0, TAU);
      const seg = len / WIDTH.length;
      const pts = WIDTH.map((_, k) => [x - Math.cos(a) * seg * k, y - Math.sin(a) * seg * k]);
      return { v, len, seg, w: len * .15, pts, a, turn: 0, tTurn: 0, speed: rnd(.035, .06), boost: 0, ph: rnd(0, TAU), depth: rnd(0, .6), curious: Math.random() < .6, nextKiss: rnd(6000, 20000) };
    }
    function ripple(x, y, str, max){ ripples.push({ x, y, age: 0, str, max: max || 1800 }); }
    function bodyPath(f, g, dx, dy){
      const L = [], R = [];
      const p = f.pts, n = p.length;
      for(let k = 0; k < n; k++){
        const a = k === 0 ? Math.atan2(p[0][1] - p[1][1], p[0][0] - p[1][0]) : Math.atan2(p[k - 1][1] - p[k][1], p[k - 1][0] - p[k][0]);
        const w = f.w * WIDTH[k];
        const nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
        L.push([p[k][0] + nx + dx, p[k][1] + ny + dy]); R.push([p[k][0] - nx + dx, p[k][1] - ny + dy]);
      }
      const ha = Math.atan2(p[0][1] - p[1][1], p[0][0] - p[1][0]);
      const nose = [p[0][0] + Math.cos(ha) * f.w * .75 + dx, p[0][1] + Math.sin(ha) * f.w * .75 + dy];
      g.beginPath(); g.moveTo(nose[0], nose[1]);
      g.quadraticCurveTo(L[0][0] + Math.cos(ha) * f.w * .4, L[0][1] + Math.sin(ha) * f.w * .4, L[0][0], L[0][1]);
      for(let k = 1; k < n; k++){ const m = [(L[k - 1][0] + L[k][0]) / 2, (L[k - 1][1] + L[k][1]) / 2]; g.quadraticCurveTo(L[k - 1][0], L[k - 1][1], m[0], m[1]); }
      g.lineTo(L[n - 1][0], L[n - 1][1]); g.lineTo(R[n - 1][0], R[n - 1][1]);
      for(let k = n - 1; k > 0; k--){ const m = [(R[k][0] + R[k - 1][0]) / 2, (R[k][1] + R[k - 1][1]) / 2]; g.quadraticCurveTo(R[k][0], R[k][1], m[0], m[1]); }
      g.lineTo(R[0][0], R[0][1]);
      g.quadraticCurveTo(R[0][0] + Math.cos(ha) * f.w * .4, R[0][1] + Math.sin(ha) * f.w * .4, nose[0], nose[1]);
      g.closePath();
    }
    function at(f, t){
      const n = f.pts.length - 1, u = Math.min(n - .001, Math.max(0, t * n)), k = u | 0, r = u - k;
      const p = f.pts[k], q = f.pts[k + 1];
      return [p[0] + (q[0] - p[0]) * r, p[1] + (q[1] - p[1]) * r, Math.atan2(p[1] - q[1], p[0] - q[0])];
    }
    function fin(g, x, y, a, len, wid, color){
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = color; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * .6, -wid, len, 0); g.quadraticCurveTo(len * .5, wid * .4, 0, 0); g.fill();
      g.restore();
    }
    function drawFish(f){
      const n = f.pts.length, alpha = 1 - f.depth * .45;
      // shadow on the bottom
      ctx.globalAlpha = .22 * alpha; ctx.fillStyle = "#001512";
      const so = 10 + f.depth * -4;
      bodyPath(f, ctx, so, so * 1.3); ctx.fill();
      ctx.globalAlpha = alpha;
      const flap = Math.sin(f.ph) * .5;
      // tail
      const [tx, ty, ta] = at(f, 1);
      const tl = f.len * .34;
      fin(ctx, tx, ty, ta + Math.PI + .35 + flap, tl, f.w * .7, f.v.fin);
      fin(ctx, tx, ty, ta + Math.PI - .35 + flap, tl, -f.w * .7, f.v.fin);
      // pectoral fins
      const [px, py, pa] = at(f, .2), pf = Math.sin(f.ph * .7) * .25;
      fin(ctx, px, py, pa + 2.1 + pf, f.w * 1.35, f.w * .55, f.v.fin);
      fin(ctx, px, py, pa - 2.1 - pf, f.w * 1.35, -f.w * .55, f.v.fin);
      // body and pattern
      ctx.save();
      bodyPath(f, ctx, 0, 0);
      if(f.v.gold){
        const [hx, hy] = at(f, 0), [ex, ey] = at(f, 1);
        const gg = ctx.createLinearGradient(hx, hy, ex, ey);
        const s = (Math.sin(f.ph * .2) + 1) / 2;
        gg.addColorStop(0, "#f7c44f"); gg.addColorStop(Math.max(.01, s * .8), "#fff1b8"); gg.addColorStop(Math.min(.99, s * .8 + .2), "#e59a1f"); gg.addColorStop(1, "#f0b23a");
        ctx.fillStyle = gg;
      } else ctx.fillStyle = f.v.base;
      ctx.fill();
      ctx.clip();
      if(f.v.edge){ ctx.strokeStyle = f.v.edge; ctx.lineWidth = f.w * .5; ctx.globalAlpha = alpha * .7; bodyPath(f, ctx, 0, 0); ctx.stroke(); ctx.globalAlpha = alpha; }
      for(const [t, off, sz, col] of f.v.spots){
        const [x, y, a] = at(f, t);
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.ellipse(x - Math.sin(a) * off * f.w, y + Math.cos(a) * off * f.w, f.w * sz * 1.05, f.w * sz * .8, a, 0, TAU); ctx.fill();
      }
      // back highlight and dorsal line
      ctx.strokeStyle = "rgba(255,255,255,.22)"; ctx.lineWidth = f.w * .35; ctx.lineCap = "round";
      ctx.beginPath(); for(let k = 1; k < 7; k++){ const p = f.pts[k]; k === 1 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); } ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = "rgba(0,0,0,.18)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); for(let k = 2; k < 6; k++){ const p = f.pts[k]; k === 2 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]); } ctx.stroke();
      // eyes
      const [hx, hy, ha] = at(f, .02);
      ctx.fillStyle = "#111";
      for(const s of [-1, 1]){ ctx.beginPath(); ctx.arc(hx + Math.cos(ha) * f.w * .25 - Math.sin(ha) * f.w * .55 * s, hy + Math.sin(ha) * f.w * .25 + Math.cos(ha) * f.w * .55 * s, Math.max(1.2, f.w * .12), 0, TAU); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    function steer(f, dt){
      // wander
      if(Math.random() < dt * .0012) f.tTurn = rnd(-.0016, .0016);
      f.turn += (f.tTurn - f.turn) * Math.min(1, dt * .002);
      let want = null, pull = 0;
      // walls
      const m = 70, [x, y] = f.pts[0];
      if(x < m || x > W - m || y < m || y > H - m){ want = Math.atan2(H / 2 - y, W / 2 - x); pull = .003; }
      // curious: come to a still cursor
      if(f.curious && stillFor > 700 && !f.boost){
        const d = Math.hypot(MX - x, MY - y);
        if(d < 340 && d > 40){ want = Math.atan2(MY - y, MX - x); pull = .0022; }
      }
      // flee from clicks
      for(const fl of flees){
        const d = Math.hypot(x - fl.x, y - fl.y);
        if(d < fl.r){ want = Math.atan2(y - fl.y, x - fl.x) + rnd(-.3, .3) * (fl.age < 50 ? 1 : 0); pull = .012; f.boost = Math.max(f.boost, (1 - d / fl.r) * .42 + .12); }
      }
      if(want !== null) f.a += Math.max(-pull * dt, Math.min(pull * dt, angDiff(f.a, want)));
      else f.a += f.turn * dt;
      f.boost *= Math.pow(.9985, dt);
      if(f.boost < .01) f.boost = 0;
      const sp = f.speed + f.boost;
      f.ph += dt * (.006 + sp * .09);
      const wig = Math.sin(f.ph) * .12;
      const hx = f.pts[0][0] + Math.cos(f.a + wig) * sp * dt, hy = f.pts[0][1] + Math.sin(f.a + wig) * sp * dt;
      f.pts[0][0] = hx; f.pts[0][1] = hy;
      for(let k = 1; k < f.pts.length; k++){
        const p = f.pts[k], q = f.pts[k - 1], dx = p[0] - q[0], dy = p[1] - q[1], d = Math.hypot(dx, dy) || 1;
        p[0] = q[0] + dx / d * f.seg; p[1] = q[1] + dy / d * f.seg;
      }
      // koi kiss the surface now and then
      f.nextKiss -= dt;
      if(f.nextKiss <= 0){ f.nextKiss = rnd(9000, 26000); if(f.depth < .3) ripple(hx, hy, .45, 1300); }
    }
    return {
      init(){
        buildBg(); if(!caus) buildCaustics(); buildCausLayers();
        const nf = mobile() ? 6 : 9;
        fish = Array.from({ length: nf }, (_, i) => newFish(i));
        fish.sort((a, b) => b.depth - a.depth);
        pads = Array.from({ length: mobile() ? 6 : 11 }, makePad);
        ripples = []; leaves = []; flees = []; fly = null;
      },
      event(){ /* rain runs from the frame loop while EV is on */ },
      draw(t, dt){
        ctx.drawImage(bg, 0, 0, W, H);
        // caustics, two layers drifting apart
        causT += dt;
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = .075 * Math.min(1, FX);
        causLayers.forEach(L => {
          const ox = (((causT * L.sx + L.o) % 192) + 192) % 192, oy = (((causT * L.sy + L.o) % 192) + 192) % 192;
          ctx.drawImage(L.c, (ox - 192) * L.sc, (oy - 192) * L.sc, L.c.width * L.sc, L.c.height * L.sc);
        });
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";

        // koi (deep ones first)
        for(let i = flees.length - 1; i >= 0; i--){ flees[i].age += dt; if(flees[i].age > 900) flees.splice(i, 1); }
        fish.forEach(f => { steer(f, dt); drawFish(f); });

        // ripples
        for(let i = ripples.length - 1; i >= 0; i--){
          const r = ripples[i]; r.age += dt; const life = r.age / r.max; if(life >= 1){ ripples.splice(i, 1); continue; }
          const rings = r.str > .8 ? 4 : 2;
          for(let k = 0; k < rings; k++){
            const rr = r.age * .09 * (.6 + r.str * .5) - k * 14 * r.str;
            if(rr <= 0) continue;
            const a = (1 - life) * (1 - k / rings) * Math.min(1, FX) * (.35 + r.str * .4);
            ctx.strokeStyle = `rgba(215,255,245,${a})`; ctx.lineWidth = 1.6 + r.str;
            ctx.beginPath(); ctx.ellipse(r.x, r.y, rr, rr * .96, 0, 0, TAU); ctx.stroke();
            ctx.strokeStyle = `rgba(0,30,25,${a * .45})`; ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.ellipse(r.x + 1.5, r.y + 2, Math.max(0, rr - 3), Math.max(0, rr - 3) * .96, 0, 0, TAU); ctx.stroke();
          }
          // ripples push the lily pads and the leaves outward
          if(r.str > .8){
            const front = r.age * .09 * (.6 + r.str * .5);
            for(const p of pads){
              const dx = p.x - r.x, dy = p.y - r.y, d = Math.hypot(dx, dy) || 1;
              if(Math.abs(d - front) < 24){ const k = .0009 * (1 - life) * dt; p.vx += dx / d * k; p.vy += dy / d * k; p.va += rnd(-1, 1) * .000008 * dt; }
            }
          }
        }

        // lily pads (koi swim under them)
        pads.forEach(p => {
          p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
          p.vx *= Math.pow(.9994, dt); p.vy *= Math.pow(.9994, dt); p.va *= Math.pow(.9996, dt);
          p.vx += Math.sin(t * .0001 + p.bob) * .0000015 * dt;
          const m = p.r;
          if(p.x < -m) p.x = W + m; if(p.x > W + m) p.x = -m; if(p.y < -m) p.y = H + m; if(p.y > H + m) p.y = -m;
          const s = 1 + Math.sin(t * .0012 + p.bob) * .015;
          ctx.save(); ctx.translate(p.x + 6, p.y + 8); ctx.rotate(p.a); ctx.globalAlpha = .25;
          ctx.fillStyle = "#001512"; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.fill(); ctx.restore();
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(s, s);
          ctx.drawImage(p.c, -p.S / 2, -p.S / 2); ctx.restore();
        });

        // falling leaves: they land with a ring and drift, then sink
        nextLeaf -= dt;
        if(nextLeaf <= 0){
          nextLeaf = rnd(1800, 4200);
          const cols = ["#d9772e", "#e6a23c", "#c2452d", "#9fb34a", "#ffc3d6"];
          leaves.push({ x: rnd(0, W), y: rnd(0, H), a: rnd(0, TAU), va: rnd(-.002, .002), s: rnd(7, 12), z: 1, col: cols[(Math.random() * cols.length) | 0], age: 0, landed: false });
        }
        for(let i = leaves.length - 1; i >= 0; i--){
          const L = leaves[i]; L.age += dt;
          if(!L.landed){
            L.z -= dt / 1400; L.a += L.va * dt * 2;
            if(L.z <= 0){ L.z = 0; L.landed = true; ripple(L.x, L.y, .4, 1400); }
          } else { L.a += L.va * dt * .15; L.x += Math.sin(L.age * .0006) * .006 * dt; L.y += .004 * dt; }
          const life = L.landed ? (L.age - 1400) / 16000 : 0;
          if(life >= 1 || L.y > H + 20){ leaves.splice(i, 1); continue; }
          const sc = 1 + L.z * 1.6, fall = L.z * 40;
          ctx.globalAlpha = (L.landed ? 1 - life : 1 - L.z * .4);
          if(L.z > 0){ ctx.fillStyle = "rgba(0,21,18,.25)"; ctx.beginPath(); ctx.ellipse(L.x + 5 + fall * .5, L.y + 7 + fall * .5, L.s, L.s * .5, L.a, 0, TAU); ctx.fill(); }
          drawLeaf(ctx, L.x - fall * .3, L.y - fall, L.a, L.s * sc, L.col);
        }
        ctx.globalAlpha = 1;

        // dragonfly
        nextFly -= dt;
        if(!fly && nextFly <= 0){
          nextFly = rnd(14000, 24000);
          const fromLeft = Math.random() < .5;
          fly = { x: fromLeft ? -40 : W + 40, y: rnd(H * .2, H * .8), tx: rnd(W * .25, W * .75), ty: rnd(H * .25, H * .75), st: 0, hover: 0, dir: fromLeft ? 1 : -1, touched: false };
        }
        if(fly){
          const F = fly;
          if(F.st === 0){ const dx = F.tx - F.x, dy = F.ty - F.y, d = Math.hypot(dx, dy); if(d < 6){ F.st = 1; } else { F.x += dx / d * .32 * dt; F.y += dy / d * .32 * dt + Math.sin(t * .01) * .4; } }
          else if(F.st === 1){ F.hover += dt; if(F.hover > 700 && !F.touched){ F.touched = true; ripple(F.x, F.y, .5, 1500); } if(F.hover > 1400){ F.st = 2; F.tx = F.dir > 0 ? W + 60 : -60; F.ty = rnd(0, H); } }
          else { const dx = F.tx - F.x, dy = F.ty - F.y, d = Math.hypot(dx, dy); F.x += dx / d * .45 * dt; F.y += dy / d * .45 * dt; if(d < 10) fly = null; }
          if(fly){
            const ang = F.st === 1 ? Math.sin(t * .004) * .2 + (F.dir > 0 ? 0 : Math.PI) : Math.atan2(F.ty - F.y, F.tx - F.x);
            ctx.save(); ctx.translate(F.x + 14, F.y + 18); ctx.rotate(ang); ctx.fillStyle = "rgba(0,21,18,.22)"; ctx.fillRect(-14, -2, 28, 4); ctx.restore();
            ctx.save(); ctx.translate(F.x, F.y); ctx.rotate(ang);
            const flick = Math.sin(t * .09) * .35;
            ctx.fillStyle = "rgba(200,240,255,.35)"; ctx.strokeStyle = "rgba(220,250,255,.5)"; ctx.lineWidth = .6;
            for(const [ox, s] of [[3, 1], [-3, .9]]) for(const side of [-1, 1]){
              ctx.save(); ctx.translate(ox, 0); ctx.rotate(side * (1.45 + flick)); ctx.beginPath(); ctx.ellipse(9 * s, 0, 10 * s, 2.6 * s, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
            }
            const bg2 = ctx.createLinearGradient(-16, 0, 10, 0); bg2.addColorStop(0, "#1f8fa8"); bg2.addColorStop(1, "#48d6c2");
            ctx.fillStyle = bg2; ctx.fillRect(-16, -1.3, 22, 2.6);
            ctx.fillStyle = "#2bb6b0"; ctx.beginPath(); ctx.arc(7, 0, 2.8, 0, TAU); ctx.fill();
            ctx.restore();
          }
        }

        // tree shade sways over the edges
        ctx.drawImage(shade, Math.sin(t * .0004) * 8, Math.cos(t * .0003) * 6, W, H);

        // rain shower
        if(EV){
          const k = Math.sin(Math.min(1, EV / EV_LEN) * Math.PI);
          const n = dt * .03 * k * (mobile() ? .6 : 1);
          let n2 = n; while(n2 >= 1){ ripple(rnd(0, W), rnd(0, H), rnd(.3, .55), rnd(900, 1400)); n2--; }
          if(Math.random() < n2) ripple(rnd(0, W), rnd(0, H), rnd(.3, .55), rnd(900, 1400));
          ctx.fillStyle = `rgba(20,40,45,${.12 * k})`; ctx.fillRect(0, 0, W, H);
        }
      },
      // Click: a ripple, the pads are pushed, the koi flee.
      burst(b){
        ripple(b.x, b.y, 1.2, 2600);
        setTimeout(() => ripple(b.x, b.y, .7, 1800), 160);
        flees.push({ x: b.x, y: b.y, r: 300, age: 0 });
      },
      wake(x, y){ ripple(x, y, .22, 900); }
    };
  })();

  let lastWake = 0, active = false;
  document.addEventListener("pointermove", e => {
    if(!active || !fine.matches) return;
    MX = e.clientX + OX; MY = e.clientY + OY; stillFor = 0;
    const now = performance.now();
    if(now - lastWake < 90 || e.pointerType !== "mouse") return;
    lastWake = now;
    scene.wake(MX, MY);
  }, { passive: true });

  function bind(v){ ctx = v.ctx; W = v.W; H = v.H; OX = v.ox; OY = v.oy; }
  api.add("koipond", {
    init(v){
      bind(v); active = true; EV = 0; nextEv = 7000; stillFor = 0; MX = MY = -1e4;
      scene.init();
    },
    draw(t, dt, v){
      bind(v); active = root.getAttribute("data-theme") === "koipond";
      stillFor += dt;
      if(dt > 0){
        nextEv -= dt;
        if(nextEv <= 0 && !EV){ EV = 1; nextEv = 16000; }
        if(EV){ EV += dt; if(EV > EV_LEN) EV = 0; }
      }
      scene.draw(t, dt);
    },
    click(x, y){ scene.burst({ x, y }); }
  });
})();
