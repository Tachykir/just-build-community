// ---- CANVAS PACK BACKGROUND: OVERSEER (Unique, the Admin's) ----
//
// Built from Handoff/previews/admin-pack-preview.html (Effects at 100%),
// on the runner in 31-pack-scenes.js (window.JBPackScenes), which owns
// the canvas, Image mode, Background Blur, reduced motion, the frame
// budget and the click mapping.
//
// An all-seeing eye in a turning ring of ROOT · SUDO · ADMIN words; it
// follows the cursor and blinks. Every player in the database is a node
// around it (GET /api/overseer/nodes, refreshed every minute): players
// online now hold a node and are lit, the others take turns. Commands
// pulse out to them, a surveillance sweep circles. Every ~14 s a
// broadcast: a shockwave reaches every node and, while it plays, <html>
// has .ov-ev and the frames flare (style.css, OVERSEER). Click: the ban
// hammer - purely visual, it bans nobody.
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
  // Pointer parallax (-1..1, eased), cursor trail, and the broadcast
  // (EV: 0 = none, else ms since it started).
  let PX = 0, PY = 0, tPX = 0, tPY = 0;
  const trail = [];
  let EV = 0, nextEv = 6000;
  const EV_LEN = 2600;

  // UNIQUE: OVERSEER (the Admin's pack)
  // An all-seeing eye in a turning ring of words, players as nodes
  // around it, commands pulsing out, a surveillance sweep. Every ~14 s a
  // broadcast shockwave. Click: the ban hammer.
  const overseer = (function(){
    const RED = "255,51,85";
    const WORDS = "ROOT · SUDO · ADMIN · OVERSEER · ALL SEEING · ";
    let bg = null, ring = null, ringS = 0, nodes = [], pulses = [], bolts = [], stamps = [], waves = [], motes = [];
    let nextPulse = 0, nextSwap = 4000, blink = 0, nextBlink = 4000, eyeX = 0, eyeY = 0;
    // Players from GET /api/overseer/nodes: [{ name, online }]. Online
    // players always hold a node; the others take turns.
    let players = [], queue = [], qi = 0;
    function nodeTarget(){ return Math.round(Math.max(14, Math.min(34, W * H / 38000))); }
    function shown(name){ return nodes.some(q => q.id === name && !q.leaving && !q.banned); }
    function nextPlayer(n){
      if(!players.length) return { name: "user#" + ((Math.random() * 9000 + 1000) | 0), online: false };
      // an online player without a node first, then the offline queue
      const waiting = players.find(p => p.online && !shown(p.name));
      if(waiting) return waiting;
      for(let k = 0; k < queue.length; k++){
        const p = queue[qi++ % queue.length];
        if(!shown(p.name)) return p;
      }
      return players[(Math.random() * players.length) | 0];
    }
    function fillNodes(instant){
      const want = players.length ? Math.min(nodeTarget(), players.length) : nodeTarget();
      while(nodes.length < want){ const n = spawnNode({}); if(instant) n.alpha = 1; nodes.push(n); }
      if(nodes.length > want) nodes.length = want;
    }
    function setPlayers(list){
      const hadReal = players.length > 0;
      players = list;
      queue = list.filter(p => !p.online).sort(() => Math.random() - .5);
      qi = 0;
      if(!nodes.length) return;
      if(!hadReal){ nodes = []; fillNodes(true); return; }   // placeholders -> real names
      // keep the scene, just refresh who is online
      const on = new Set(list.filter(p => p.online).map(p => p.name));
      nodes.forEach(q => { q.online = on.has(q.id); });
      fillNodes(false);
    }
    let lastFetch = 0, fetching = false;
    function loadPlayers(){
      if(fetching || !window.fetch) return;
      fetching = true; lastFetch = performance.now();
      fetch("/api/overseer/nodes", { credentials: "same-origin" })
        .then(r => r.ok ? r.json() : null)
        .then(b => { if(b && Array.isArray(b.users)) setPlayers(b.users.filter(u => u && typeof u.name === "string").map(u => ({ name: u.name.length > 18 ? u.name.slice(0, 17) + "\u2026" : u.name, online: !!u.online }))); })
        .catch(() => {})
        .then(() => { fetching = false; });
    }
    const spark = sprite("rgba(255,70,100,1)", 32);
    const dot = sprite("rgba(255,210,220,1)", 24);
    function R(){ return Math.min(W, H) * (W < 700 ? .34 : .28); }
    function center(){ return [W * .5 + PX * 16, H * .44 + PY * 10]; }
    function buildBg(){
      bg = document.createElement("canvas"); bg.width = W; bg.height = H;
      const g = bg.getContext("2d");
      const gr = g.createRadialGradient(W * .5, H * .44, 0, W * .5, H * .44, Math.max(W, H) * .8);
      gr.addColorStop(0, "#1f0a14"); gr.addColorStop(.45, "#0b050d"); gr.addColorStop(1, "#030205");
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      // a faint console grid
      g.fillStyle = "rgba(255,90,120,.07)";
      for(let y = 14; y < H; y += 28) for(let x = 14; x < W; x += 28) g.fillRect(x, y, 1.2, 1.2);
      g.strokeStyle = "rgba(255,51,85,.035)"; g.lineWidth = 1;
      for(let y = 0; y < H; y += 112){ g.beginPath(); g.moveTo(0, y + .5); g.lineTo(W, y + .5); g.stroke(); }
      for(let x = 0; x < W; x += 112){ g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, H); g.stroke(); }
    }
    // The word ring and its ticks are drawn once and turned as an image.
    function buildRing(){
      const r = R(); ringS = Math.ceil((r + 44) * 2);
      ring = document.createElement("canvas"); ring.width = ring.height = ringS;
      const g = ring.getContext("2d"); g.translate(ringS / 2, ringS / 2);
      g.strokeStyle = `rgba(${RED},.5)`; g.lineWidth = 1.2;
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
      g.beginPath(); g.arc(0, 0, r + 30, 0, 7); g.stroke();
      for(let i = 0; i < 180; i++){
        const a = i / 180 * Math.PI * 2, l = i % 15 === 0 ? 12 : i % 5 === 0 ? 7 : 3;
        g.globalAlpha = i % 15 === 0 ? .9 : .45;
        g.beginPath(); g.moveTo(Math.cos(a) * (r - 3), Math.sin(a) * (r - 3)); g.lineTo(Math.cos(a) * (r - 3 - l), Math.sin(a) * (r - 3 - l)); g.stroke();
      }
      g.globalAlpha = 1;
      const fs = Math.max(10, Math.round(r * .062));
      g.font = `700 ${fs}px "Oxanium", "Trebuchet MS", sans-serif`;
      g.fillStyle = "rgba(255,214,222,.82)"; g.textAlign = "center"; g.textBaseline = "middle";
      const circ = Math.PI * 2 * (r + 15), step = fs * .9;
      const reps = Math.max(1, Math.floor(circ / (WORDS.length * step)));
      const text = WORDS.repeat(reps), n = text.length;
      for(let i = 0; i < n; i++){
        const a = i / n * Math.PI * 2;
        g.save(); g.rotate(a); g.translate(0, -(r + 15)); g.fillText(text[i], 0, 0); g.restore();
      }
    }
    function spawnNode(n){
      const r = R();
      n.a = rnd(0, Math.PI * 2); n.d = r * rnd(1.35, 2.7); n.w = rnd(-.00004, .00004) || .00002;
      const u = nextPlayer(n);
      n.id = u.name; n.online = u.online;
      n.flash = 0; n.banned = 0; n.leaving = 0; n.vy = 0; n.dy = 0; n.alpha = 0;
      return n;
    }
    function nodePos(n, cx, cy){ return [cx + Math.cos(n.a) * n.d * (W > H ? 1.25 : .8), cy + Math.sin(n.a) * n.d * .72 + n.dy]; }
    function eye(g, cx, cy, r, t){
      const w = r * .52, h0 = r * .2;
      const open = EV ? 1.25 : 1;
      const h = h0 * open * (1 - blink);
      // almond
      g.save();
      g.beginPath();
      g.moveTo(cx - w, cy); g.quadraticCurveTo(cx, cy - h * 2, cx + w, cy); g.quadraticCurveTo(cx, cy + h * 2, cx - w, cy); g.closePath();
      g.fillStyle = "#12050a"; g.fill();
      g.shadowColor = `rgba(${RED},.9)`; g.shadowBlur = 18;
      g.strokeStyle = `rgba(${RED},.95)`; g.lineWidth = 2; g.stroke();
      g.shadowBlur = 0;
      if(h > 1){
        g.clip();
        // iris follows the cursor (eased)
        const ir = r * .135;
        const ix = cx + eyeX * w * .45, iy = cy + eyeY * h * .6;
        const ig = g.createRadialGradient(ix, iy, 0, ix, iy, ir);
        ig.addColorStop(0, "#ffd1da"); ig.addColorStop(.25, "#ff3355"); ig.addColorStop(.8, "#7a0a1e"); ig.addColorStop(1, "#2a0610");
        g.fillStyle = ig; g.beginPath(); g.arc(ix, iy, ir, 0, 7); g.fill();
        // iris fibres
        g.strokeStyle = "rgba(255,190,200,.25)"; g.lineWidth = 1;
        for(let k = 0; k < 18; k++){ const a = k / 18 * Math.PI * 2 + t * .0002; g.beginPath(); g.moveTo(ix + Math.cos(a) * ir * .35, iy + Math.sin(a) * ir * .35); g.lineTo(ix + Math.cos(a) * ir * .95, iy + Math.sin(a) * ir * .95); g.stroke(); }
        // slit pupil, wider on a broadcast
        const pw = ir * (EV ? .32 : .16);
        g.fillStyle = "#050103"; g.beginPath(); g.ellipse(ix, iy, pw, ir * .78, 0, 0, 7); g.fill();
        g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.arc(ix - ir * .35, iy - ir * .35, ir * .1, 0, 7); g.fill();
      }
      g.restore();
    }
    function bolt(x0, y0, x1, y1){
      const pts = [[x0, y0]], n = 9;
      for(let k = 1; k < n; k++){
        const u = k / n, j = (1 - Math.abs(u - .5) * 2) * 28;
        pts.push([x0 + (x1 - x0) * u + rnd(-j, j), y0 + (y1 - y0) * u + rnd(-j, j)]);
      }
      pts.push([x1, y1]);
      return pts;
    }
    return {
      trail: { color: "rgba(255,70,100,1)" },
      geom(){ return center(); },
      init(){
        buildBg(); buildRing();
        if(!players.length || performance.now() - lastFetch > 60000) loadPlayers();
        if(document.fonts && document.fonts.load) document.fonts.load('700 14px "Oxanium"').then(() => buildRing()).catch(() => {});
        nodes = [];
        fillNodes(true);
        pulses = []; bolts = []; stamps = []; waves = [];
        motes = Array.from({length: 60}, () => ({ x: rnd(0, W), y: rnd(0, H), v: rnd(.004, .014), ph: rnd(0, 6.3) }));
      },
      event(){
        waves.push({ age: 0, big: true });
        nodes.forEach(n => { n.flash = 0; });
      },
      draw(t, dt){
        if(dt > 0 && performance.now() - lastFetch > 60000) loadPlayers();
        ctx.drawImage(bg, 0, 0);
        const [cx, cy] = center(), r = R();
        eyeX += (PX - eyeX) * Math.min(1, dt * .006); eyeY += (PY - eyeY) * Math.min(1, dt * .006);
        // blinking
        nextBlink -= dt;
        if(nextBlink <= 0){ blink = Math.min(1, blink + dt / 70); if(blink >= 1) nextBlink = -1; }
        if(nextBlink === -1){ blink = Math.max(0, blink - dt / 110); if(blink <= 0) nextBlink = rnd(3500, 7000); }
        if(nextBlink > 0 && blink > 0) blink = Math.max(0, blink - dt / 110);

        // surveillance sweep
        if(ctx.createConicGradient){
          const a = t * .0005;
          const sg = ctx.createConicGradient(a, cx, cy);
          sg.addColorStop(0, `rgba(${RED},.16)`); sg.addColorStop(.08, `rgba(${RED},.02)`); sg.addColorStop(.1, `rgba(${RED},0)`); sg.addColorStop(1, `rgba(${RED},0)`);
          ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
        }
        const sweepA = ((t * .0005) % (Math.PI * 2));

        // nodes and their links
        nextPulse -= dt;
        if(nextPulse <= 0){
          nextPulse = rnd(220, 480);
          const on = nodes.filter(q => q.online && !q.banned && !q.leaving);
          const n = on.length && Math.random() < .7 ? on[(Math.random() * on.length) | 0] : nodes[(Math.random() * nodes.length) | 0];
          if(n && !n.banned && !n.leaving) pulses.push({ n, u: 0, sp: rnd(.0009, .0016) });
        }
        // Rotation: every few seconds an offline player fades out and the
        // next one in the list takes the spot, so everyone comes round.
        nextSwap -= dt;
        if(nextSwap <= 0){
          nextSwap = rnd(2500, 4500);
          const off = nodes.filter(q => !q.online && !q.banned && !q.leaving);
          if(off.length && players.length > nodes.length) off[(Math.random() * off.length) | 0].leaving = 1;
        }
        ctx.font = '600 11px "Oxanium", monospace'; ctx.textAlign = "left"; ctx.textBaseline = "middle";
        nodes.forEach(n => {
          n.a += n.w * dt;
          if(n.alpha < 1 && !n.banned) n.alpha = Math.min(1, n.alpha + dt / 900);
          if(n.banned){ n.banned += dt; n.vy += .0009 * dt; n.dy += n.vy * dt * .06; n.alpha = Math.max(0, 1 - n.banned / 1400); if(n.banned > 1600) spawnNode(n); }
          else if(n.leaving){ n.leaving += dt; n.alpha = Math.max(0, 1 - n.leaving / 900); if(n.leaving > 950) spawnNode(n); }
          const [x, y] = nodePos(n, cx, cy);
          // the sweep lights a node as it passes
          let da = Math.atan2(y - cy, x - cx); if(da < 0) da += Math.PI * 2;
          const off = (sweepA - da + Math.PI * 4) % (Math.PI * 2);
          if(off < .12 && !n.banned) n.flash = Math.max(n.flash, .6);
          n.flash = Math.max(0, n.flash - dt / 900);
          ctx.strokeStyle = `rgba(${RED},${(.05 + n.flash * .25) * n.alpha})`; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
          const hot = n.banned ? 1 : n.flash;
          ctx.globalAlpha = n.alpha * (n.online || hot > .05 ? 1 : .55);
          ctx.fillStyle = n.banned ? "#ff3355" : `rgba(255,${200 - hot * 120},${210 - hot * 120},1)`;
          // online now: a slow ring around the node
          if(n.online && !n.banned){ const k = (t * .0012 + n.a) % 1; ctx.strokeStyle = `rgba(${RED},${(1 - k) * .7})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 5 + k * 9, 0, 7); ctx.stroke(); }
          ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillRect(-3.5, -3.5, 7, 7); ctx.restore();
          if(hot > .05){ ctx.globalCompositeOperation = "lighter"; const z = 26 + hot * 20; ctx.drawImage(spark, x - z / 2, y - z / 2, z, z); ctx.globalCompositeOperation = "source-over"; }
          ctx.fillStyle = n.online ? `rgba(255,235,240,${.85 + hot * .15})` : `rgba(230,190,200,${.4 + hot * .5})`;
          ctx.fillText(n.id, x + 9, y);
          ctx.globalAlpha = 1;
        });
        // command pulses travelling out along the links
        ctx.globalCompositeOperation = "lighter";
        for(let i = pulses.length - 1; i >= 0; i--){
          const p = pulses[i]; p.u += p.sp * dt;
          const [x, y] = nodePos(p.n, cx, cy);
          if(p.u >= 1){ p.n.flash = 1; pulses.splice(i, 1); continue; }
          const px = cx + (x - cx) * p.u, py = cy + (y - cy) * p.u;
          ctx.drawImage(dot, px - 6, py - 6, 12, 12);
        }
        ctx.globalCompositeOperation = "source-over";

        // the word ring (turning slowly) and a counter-turning inner ring
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * .00006);
        ctx.drawImage(ring, -ringS / 2, -ringS / 2);
        ctx.restore();
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t * .00022);
        ctx.strokeStyle = `rgba(${RED},.75)`; ctx.lineWidth = 2.5;
        for(let k = 0; k < 6; k++){ ctx.beginPath(); ctx.arc(0, 0, r * .72, k * Math.PI / 3 + .12, (k + 1) * Math.PI / 3 - .12); ctx.stroke(); }
        ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${RED},.35)`;
        ctx.beginPath(); ctx.arc(0, 0, r * .64, 0, 7); ctx.stroke();
        ctx.restore();
        // glow behind the eye
        const gl = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * .9);
        gl.addColorStop(0, `rgba(${RED},${EV ? .28 : .14})`); gl.addColorStop(1, `rgba(${RED},0)`);
        ctx.fillStyle = gl; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        eye(ctx, cx, cy, r, t);

        // broadcast / hammer shockwaves
        for(let i = waves.length - 1; i >= 0; i--){
          const w = waves[i]; w.age += dt;
          const life = w.age / (w.big ? 2400 : 900); if(life >= 1){ waves.splice(i, 1); continue; }
          const x = w.big ? cx : w.x, y = w.big ? cy : w.y;
          const rr = life * (w.big ? Math.max(W, H) * 1.1 : 150);
          ctx.strokeStyle = `rgba(${RED},${(1 - life) * .8})`; ctx.lineWidth = w.big ? 3 : 2;
          ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.stroke();
          if(w.big){
            ctx.strokeStyle = `rgba(255,220,228,${(1 - life) * .35})`; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(x, y, rr * .92, 0, 7); ctx.stroke();
            nodes.forEach(n => { const [nx, ny] = nodePos(n, cx, cy); if(Math.abs(Math.hypot(nx - cx, ny - cy) - rr) < 30) n.flash = 1; });
          }
        }
        // ban bolts
        ctx.globalCompositeOperation = "lighter";
        for(let i = bolts.length - 1; i >= 0; i--){
          const b = bolts[i]; b.age += dt; if(b.age > 380){ bolts.splice(i, 1); continue; }
          if(b.age % 90 < dt) b.pts = bolt(cx, cy, b.x, b.y);
          const a = 1 - b.age / 380;
          ctx.strokeStyle = `rgba(255,120,150,${a})`; ctx.lineWidth = 3; ctx.shadowColor = "#ff3355"; ctx.shadowBlur = 14;
          ctx.beginPath(); b.pts.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
          ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 1; ctx.stroke();
          ctx.shadowBlur = 0;
        }
        ctx.globalCompositeOperation = "source-over";
        // BANNED stamps
        for(let i = stamps.length - 1; i >= 0; i--){
          const st = stamps[i]; st.age += dt; const life = st.age / 1800; if(life >= 1){ stamps.splice(i, 1); continue; }
          const sc = life < .1 ? 1.8 - life * 8 : 1;
          ctx.save(); ctx.translate(st.x, st.y); ctx.rotate(-.16); ctx.scale(sc, sc);
          ctx.globalAlpha = life > .7 ? (1 - life) / .3 : 1;
          ctx.font = '800 22px "Oxanium", "Trebuchet MS", sans-serif'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          const tw = ctx.measureText("BANNED").width + 22;
          ctx.strokeStyle = "#ff3355"; ctx.lineWidth = 3; ctx.strokeRect(-tw / 2, -17, tw, 34);
          ctx.lineWidth = 1; ctx.strokeRect(-tw / 2 + 4, -13, tw - 8, 26);
          ctx.fillStyle = "#ff3355"; ctx.fillText("BANNED", 0, 1);
          ctx.restore(); ctx.globalAlpha = 1;
        }
        // red dust
        motes.forEach(m => {
          m.y -= m.v * dt; if(m.y < 0){ m.y = H; m.x = rnd(0, W); }
          ctx.fillStyle = `rgba(255,120,140,${.15 + .25 * Math.abs(Math.sin(t * .001 + m.ph))})`;
          ctx.fillRect(m.x + Math.sin(t * .0006 + m.ph) * 6, m.y, 1.4, 1.4);
        });
      },
      // Click: the ban hammer strikes the nearest player node (or the spot).
      burst(b){
        const [cx, cy] = center();
        let best = null, bd = 180;
        nodes.forEach(n => { if(n.banned) return; const [x, y] = nodePos(n, cx, cy); const d = Math.hypot(x - b.x, y - b.y); if(d < bd){ bd = d; best = n; } });
        let x = b.x, y = b.y;
        if(best){ [x, y] = nodePos(best, cx, cy); best.banned = 1; best.vy = -.02; best.flash = 1; }
        bolts.push({ x, y, age: 0, pts: bolt(cx, cy, x, y) });
        waves.push({ x, y, age: 0 });
        stamps.push({ x, y: y - 28, age: 0 });
        if(stamps.length > 5) stamps.shift();
      }
    };
  })();


  const trailSpr = sprite("rgba(255,70,100,1)", 24);
  function drawTrail(dt){
    ctx.globalCompositeOperation = "lighter";
    for(let i = trail.length - 1; i >= 0; i--){
      const q = trail[i]; q.age += dt; const life = q.age / 900;
      if(life >= 1){ trail.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt;
      const z = 12 * (1 - life * .6);
      ctx.globalAlpha = 1 - life;
      ctx.drawImage(trailSpr, q.x - z / 2, q.y - z / 2, z, z);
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
  api.add("overseer", {
    init(v){
      bind(v); active = true; trail.length = 0;
      EV = 0; nextEv = 6000; root.classList.remove("ov-ev");
      overseer.init();
    },
    draw(t, dt, v){
      bind(v); active = root.getAttribute("data-theme") === "overseer";
      PX += (tPX - PX) * Math.min(1, dt * .004); PY += (tPY - PY) * Math.min(1, dt * .004);
      if(dt > 0){
        nextEv -= dt;
        if(nextEv <= 0 && !EV){ EV = 1; nextEv = 14000; overseer.event(); root.classList.add("ov-ev"); }
        if(EV){ EV += dt; if(EV > 1400) root.classList.remove("ov-ev"); if(EV > EV_LEN) EV = 0; }
      }
      overseer.draw(t, dt);
      if(trail.length) drawTrail(dt);
    },
    click(x, y){ overseer.burst({ x, y, age: 0 }); }
  });
  // The frames' broadcast glow must not stay on after leaving the theme.
  new MutationObserver(() => {
    if(root.getAttribute("data-theme") !== "overseer" || root.getAttribute("data-bgmode") !== "image"){ active = false; root.classList.remove("ov-ev"); }
  }).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-bgmode"] });
})();
