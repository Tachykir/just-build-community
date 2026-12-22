// The wiki's interactive World Map ({{worldmap}}, server/wiki/render.js).
// Data: /wiki-assets/worldmap.json (server/wiki/build-worldmap.js, from the
// game). Pan / zoom like the game's map; a click on a tile shows the tile
// (price, landmark, miniboss), its island (price to take it, boss, its
// abilities at a level you pick) and, on a capital, the Reach behind it.
(() => {
  const box = document.getElementById('wm');
  if (!box) return;
  const NS = 'http://www.w3.org/2000/svg';
  const S3 = Math.sqrt(3);
  const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
  const CORNER = Array.from({ length: 6 }, (_, i) => { const a = (60 * i - 30) * Math.PI / 180; return [Math.cos(a), Math.sin(a)]; });
  const pos = (q, r) => [S3 * (q + r / 2), 1.5 * r];
  const f = (n) => Math.round(n * 100) / 100;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  const wiki = (t) => '/wiki/' + encodeURIComponent(String(t).replace(/ /g, '_')).replace(/%28/g, '(').replace(/%29/g, ')');
  const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  function hexPath(list, size) {
    let d = '';
    for (const [q, r] of list) { const [x, y] = pos(q, r); d += 'M' + CORNER.map(([cx, cy]) => f(x + cx * size) + ' ' + f(y + cy * size)).join('L') + 'Z'; }
    return d;
  }

  box.innerHTML = `<div class="wm-bar">
      <span class="wm-seg" role="group" aria-label="Colour the map by">
        <button type="button" data-view="terrain" class="on">Terrain</button><button type="button" data-view="cost">Tile price</button><button type="button" data-view="land">Lands</button>
      </span>
      <label><input type="checkbox" id="wm-marks" checked> Landmarks &amp; minibosses</label>
      <label><input type="checkbox" id="wm-names" checked> Names</label>
      <label>Reaches <select id="wm-reach" aria-label="Show a land's Reach"><option value="">- pick a land -</option></select></label>
      <span class="wm-zoom"><button type="button" id="wm-zin" aria-label="Zoom in">+</button><button type="button" id="wm-zout" aria-label="Zoom out">−</button><button type="button" id="wm-zfit">Whole map</button></span>
    </div>
    <div class="wm-body"><div class="wm-mapbox"><svg id="wm-map" aria-label="The Season 2 World Map - click a tile"></svg><div class="wm-tip" id="wm-tip" hidden></div><div class="wm-legend" id="wm-legend"></div></div>
    <aside class="wm-panel" id="wm-panel"><p class="dim">Loading the map…</p></aside></div>`;
  const $ = (id) => document.getElementById(id);
  const svg = $('wm-map'), panel = $('wm-panel'), tipEl = $('wm-tip');
  let D = null, view = 'terrain', sel = null;
  const tileAt = new Map();     // "q,r" -> tile row
  const regionTiles = {};       // region index -> its tiles
  const outline = {};           // region index -> its border path
  const lvState = {};
  const reachAt = new Map();    // "q,r" -> { reach, i } (a Reach island's tile)
  let selReach = null;          // { reach, i } picked on the map           // "boss:key" -> level picked

  const src = box.dataset.src || '/wiki-assets/worldmap.json';
  fetch(src).then((r) => r.json()).then((d) => { D = d; init(); }).catch(() => { panel.innerHTML = '<p class="missing">The map could not be loaded.</p>'; });

  const COST_STOPS = [2, 3, 6, 12, 22, 40, 70, 120, 240, 720];
  const costColor = (c) => {
    const i = Math.max(0, COST_STOPS.findIndex((x) => c <= x));
    const t = Math.min(1, i / (COST_STOPS.length - 1));
    // light yellow (cheap) -> deep red (dear)
    const h = 55 - 55 * t, l = 82 - 44 * t;
    return `hsl(${h.toFixed(0)},85%,${l.toFixed(0)}%)`;
  };
  const schoolColor = (s) => (D.schools[s] && D.schools[s].color) || '#999';

  function init() {
    D.tiles.forEach((t) => { tileAt.set(t[0] + ',' + t[1], t); (regionTiles[t[2]] = regionTiles[t[2]] || []).push(t); });
    // the Reach islands drawn on the map: their tiles point at { reach, i }
    Object.entries(D.reaches).forEach(([s, R]) => (R.shapes || []).forEach((sh) => sh.t.forEach((t) => reachAt.set(t[0] + ',' + t[1], { reach: s, i: sh.i, q: t[0], r: t[1] }))));
    $('wm-reach').innerHTML = '<option value="">- pick a land -</option>' + Object.keys(D.reaches).map((s) => `<option value="${esc(s)}">${esc(D.reaches[s].name)} (past ${esc((D.regions.find((r) => r.capital && r.school === s) || {}).name || '')})</option>`).join('');
    $('wm-reach').addEventListener('change', (e) => { const s = e.target.value; if (!s) return; const c = D.regions.find((r) => r.capital && r.school === s); if (c) goIsland(c.key, true); e.target.value = ''; });
    draw();
    fit();
    const m = /(?:^|[#&])tile=(-?\d+),(-?\d+)/.exec(location.hash) || null;
    const isl = /(?:^|[#&])island=([\w-]+)/.exec(location.hash);
    const rh = /(?:^|[#&])reach=(\w+),(\d+)/.exec(location.hash);
    if (rh && D.reaches[rh[1]]) { const sh = (D.reaches[rh[1]].shapes || []).find((x) => x.i === Number(rh[2])); if (sh) { centerOn(sh.c[0], sh.c[1], 60); selectReach({ reach: rh[1], i: sh.i, q: sh.c[0], r: sh.c[1] }); return; } }
    if (m && tileAt.get(m[1] + ',' + m[2])) select(tileAt.get(m[1] + ',' + m[2]));
    else if (isl) { const ri = D.regions.findIndex((r) => r.key === isl[1]); if (ri >= 0) select(D.tiles.find((t) => t[2] === ri && t[0] === D.regions[ri].center[0] && t[1] === D.regions[ri].center[1]) || regionTiles[ri][0]); }
    else intro();
  }

  function draw() {
    svg.innerHTML = '';
    const bd = D.bounds;
    el('rect', { x: bd.minX - 20, y: bd.minY - 20, width: bd.maxX - bd.minX + 40, height: bd.maxY - bd.minY + 40, fill: '#24506f' }, svg);
    const byDepth = {};
    D.shallows.forEach(([q, r, d]) => { (byDepth[d] = byDepth[d] || []).push([q, r]); });
    Object.keys(byDepth).sort((a, b) => b - a).forEach((d) => {
      const t = Math.max(0, Math.min(1, 1 - (d - 1) / 3));
      el('path', { d: hexPath(byDepth[d], 1.02), fill: `rgb(${Math.round(36 + 60 * t)},${Math.round(80 + 70 * t)},${Math.round(111 + 60 * t)})` }, svg);
    });
    const ter = D.terrains;
    const isle = ter.find((t) => t.key === 'island');
    el('path', { d: hexPath(D.islets, 1.02), fill: isle ? isle.color : '#7fae6a', class: 't' }, svg);
    el('path', { d: hexPath(D.mountains, 1.02), fill: '#8f8780', class: 't' }, svg);
    let peaks = '';
    D.mountains.forEach(([q, r]) => { const [x, y] = pos(q, r); peaks += `M${f(x - .62)} ${f(y + .42)}L${f(x)} ${f(y - .55)}L${f(x + .62)} ${f(y + .42)}Z`; });
    el('path', { d: peaks, fill: '#5d5650', stroke: '#e9e6e2', 'stroke-width': .08 }, svg);
    // the land, coloured by the view
    const groups = {};
    D.tiles.forEach((t) => {
      const k = view === 'cost' ? costColor(t[6]) : view === 'land' ? (D.regions[t[2]].school === 'core' ? '#e8e6e3' : schoolColor(D.regions[t[2]].school)) : ter[t[3]].color;
      (groups[k] = groups[k] || []).push([t[0], t[1]]);
    });
    Object.entries(groups).forEach(([c, list]) => el('path', { d: hexPath(list, 1.02), fill: c, class: 't', 'fill-opacity': view === 'land' ? .78 : 1 }, svg));
    if (view === 'terrain') {
      let trees = '', hills = '';
      D.tiles.forEach(([q, r, , t]) => {
        const [x, y] = pos(q, r), gl = ter[t].glyph;
        if (gl === 'tree') trees += `M${f(x - .3)} ${f(y + .3)}L${f(x)} ${f(y - .38)}L${f(x + .3)} ${f(y + .3)}Z`;
        else if (gl === 'hill') hills += `M${f(x - .4)} ${f(y + .2)}Q${f(x)} ${f(y - .45)} ${f(x + .4)} ${f(y + .2)}`;
      });
      el('path', { d: trees, fill: 'rgba(20,40,20,.28)' }, svg);
      el('path', { d: hills, fill: 'none', stroke: 'rgba(40,25,10,.3)', 'stroke-width': .1 }, svg);
    }
    // the Reaches: islands out at sea past each capital, joined by a line
    Object.entries(D.reaches).forEach(([s, R]) => {
      const cap = D.regions.find((r) => r.capital && r.school === s);
      const shapes = R.shapes || [];
      if (!cap || !shapes.length) return;
      el('path', { class: 'rline', d: 'M' + [cap.center].concat(shapes.map((x) => x.c)).map(([q, r]) => pos(q, r).map(f).join(' ')).join('L') }, svg);
      shapes.forEach((sh) => {
        const isl = R.islands[sh.i - 1] || {};
        const byC = {};
        sh.t.forEach(([q, r, c]) => { const k = view === 'cost' ? costColor(isl.cost || 300) : view === 'land' ? schoolColor(s) : D.reachColors[c]; (byC[k] = byC[k] || []).push([q, r]); });
        Object.entries(byC).forEach(([c, list]) => el('path', { d: hexPath(list, 1.02), fill: c, class: 't', 'fill-opacity': view === 'land' ? .55 : 1 }, svg));
        if (view === 'terrain') { let trees = ''; sh.t.forEach(([q, r, , tr]) => { if (!tr) return; const [x, y] = pos(q, r); trees += `M${f(x - .3)} ${f(y + .3)}L${f(x)} ${f(y - .38)}L${f(x + .3)} ${f(y + .3)}Z`; }); el('path', { d: trees, fill: 'rgba(20,40,20,.28)' }, svg); }
        const keys = new Set(sh.t.map(([q, r]) => q + ',' + r));
        let ob = '';
        sh.t.forEach(([q, r]) => { const [x, y] = pos(q, r); DIRS.forEach(([dq, dr], i) => { if (keys.has((q + dq) + ',' + (r + dr))) return; const a = CORNER[i], b = CORNER[(i + 1) % 6]; ob += `M${f(x + a[0])} ${f(y + a[1])}L${f(x + b[0])} ${f(y + b[1])}`; }); });
        outline['R:' + s + ':' + sh.i] = ob;
        el('path', { class: 'lb', d: ob }, svg);
      });
    });
    D.roads.forEach((p) => el('path', { class: 'road', d: 'M' + p.map(([q, r]) => pos(q, r).map(f).join(' ')).join('L') }, svg));
    // borders: islands thin, lands thick
    let rb = '', lb = '';
    const segs = {};
    D.tiles.forEach(([q, r, g]) => {
      const [x, y] = pos(q, r);
      DIRS.forEach(([dq, dr], i) => {
        const o = tileAt.get((q + dq) + ',' + (r + dr));
        if (o && o[2] === g) return;
        const a = CORNER[i], b = CORNER[(i + 1) % 6];
        const s = `M${f(x + a[0])} ${f(y + a[1])}L${f(x + b[0])} ${f(y + b[1])}`;
        segs[g] = (segs[g] || '') + s;
        if (!o || D.regions[o[2]].school !== D.regions[g].school) lb += s; else rb += s;
      });
    });
    Object.assign(outline, segs);
    el('path', { class: 'rb', d: rb }, svg);
    el('path', { class: 'lb', d: lb }, svg);
    // landmarks and minibosses
    const marks = el('g', { class: 'marks' }, svg);
    // (as the game marks them: Shrine a white diamond, Watchtower a white
    // triangle, Cache a black square, the island's boss a big yellow ring on
    // its centre tile, a miniboss a small one)
    D.tiles.forEach(([q, r, , , lm, mini]) => {
      const [x, y] = pos(q, r);
      if (lm === 2) el('path', { d: `M${f(x)} ${f(y - .5)}L${f(x + .42)} ${f(y)}L${f(x)} ${f(y + .5)}L${f(x - .42)} ${f(y)}Z`, fill: '#fff', stroke: '#1b1b1b', 'stroke-width': .13, 'stroke-linejoin': 'round' }, marks);
      else if (lm === 3) el('path', { d: `M${f(x)} ${f(y - .46)}L${f(x + .46)} ${f(y + .36)}L${f(x - .46)} ${f(y + .36)}Z`, fill: '#fff', stroke: '#1b1b1b', 'stroke-width': .13, 'stroke-linejoin': 'round' }, marks);
      else if (lm === 1) el('rect', { x: f(x - .3), y: f(y - .3), width: .6, height: .6, fill: '#2a2a2a', stroke: '#fff', 'stroke-width': .1 }, marks);
      if (mini) el('circle', { cx: f(x), cy: f(y), r: .3, fill: '#f5c542', stroke: '#141414', 'stroke-width': .12 }, marks);
    });
    D.regions.forEach((rg) => { if (rg.school === 'core') return; const [x, y] = pos(rg.center[0], rg.center[1]); el('circle', { cx: f(x), cy: f(y), r: .52, fill: '#f5c542', stroke: '#141414', 'stroke-width': .17 }, marks); });
    // a Reach island's boss: a white ring on its centre (a Wonder's, a hexagon)
    Object.values(D.reaches).forEach((R) => (R.shapes || []).forEach((sh) => {
      const [x, y] = pos(sh.c[0], sh.c[1]);
      if ((R.islands[sh.i - 1] || {}).wonder) el('path', { d: hexPath([sh.c], .55).replace(/Z$/, 'Z'), fill: '#fff', stroke: '#141414', 'stroke-width': .15 }, marks);
      el('circle', { cx: f(x), cy: f(y), r: .36, fill: 'none', stroke: '#fff', 'stroke-width': .16 }, marks);
    }));
    // names
    const names = el('g', { class: 'names' }, svg);
    D.seaLabels.forEach((s) => { const t = el('text', { class: 'sea', x: s.x, y: s.y }, names); t.textContent = s.name; });
    const lands = {};
    D.tiles.forEach(([q, r, g]) => { const s = D.regions[g].school; const [x, y] = pos(q, r); const L = lands[s] || (lands[s] = { x: 0, y: 0, n: 0 }); L.x += x; L.y += y; L.n++; });
    Object.entries(lands).forEach(([s, L]) => { if (s === 'core') return; const t = el('text', { class: 'land', x: f(L.x / L.n), y: f(L.y / L.n), fill: schoolColor(s) }, names); t.textContent = (D.schools[s].land || s).toUpperCase(); });
    Object.entries(D.reaches).forEach(([s, R]) => (R.shapes || []).forEach((sh) => {
      const [x, y] = pos(sh.c[0], sh.c[1]);
      const isl = R.islands[sh.i - 1] || {};
      const t = el('text', { class: 'nm rnm', x: f(x), y: f(y + 1.6) }, names);
      t.textContent = `${isl.wonder ? '★ ' : ''}${isl.name || ''} (${sh.i})`;
    }));
    D.regions.forEach((r) => {
      const [x, y] = pos(r.center[0], r.center[1]);
      const t = el('text', { class: 'nm', x: f(x), y: f(y + 1.6) }, names);
      t.textContent = (r.capital ? '♛ ' : '') + r.name;
      if (r.capital && D.reaches[r.school]) {
        const b = el('text', { class: 'rch', x: f(x), y: f(y + 2.7) }, names);
        b.textContent = 'Reach →';
      }
    });
    el('path', { id: 'wm-hv', class: 'hv', d: '' }, svg);
    el('path', { id: 'wm-hl', class: 'hl', d: '' }, svg);
    el('path', { id: 'wm-ht', class: 'ht', d: '' }, svg);
    applyToggles();
    legend();
    if (sel) highlight();
  }
  function applyToggles() {
    svg.classList.toggle('no-marks', !$('wm-marks').checked);
    svg.classList.toggle('no-names', !$('wm-names').checked);
  }
  function legend() {
    const L = $('wm-legend');
    if (view === 'cost') L.innerHTML = '<b>Depths a tile</b>' + COST_STOPS.map((c) => `<span><i style="background:${costColor(c)}"></i>${c}</span>`).join('');
    else if (view === 'land') L.innerHTML = Object.entries(D.schools).filter(([k]) => k !== 'core').map(([, s]) => `<span><i style="background:${s.color}"></i>${esc(s.land)}</span>`).join('');
    else L.innerHTML = '<span><i class="lm b"></i>Island boss</span><span><i class="lm m"></i>Miniboss</span><span><i class="lm s"></i>Shrine</span><span><i class="lm t"></i>Watchtower</span><span><i class="lm c"></i>Cache</span>';
  }

  // ---- pan and zoom ----
  let vb = { x: 0, y: 0, w: 100, h: 100 };
  const setVb = () => { svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`); svg.classList.toggle('zoomed', vb.w < 70); svg.classList.toggle('far', vb.w > 120); };
  function fit() {
    const bd = D.bounds, r = svg.getBoundingClientRect();
    const w = bd.maxX - bd.minX + 4, h = bd.maxY - bd.minY + 4;
    const aspect = r.width / Math.max(1, r.height);
    vb = w / h > aspect ? { w, h: w / aspect } : { w: h * aspect, h };
    vb.x = (bd.minX + bd.maxX) / 2 - vb.w / 2; vb.y = (bd.minY + bd.maxY) / 2 - vb.h / 2;
    setVb();
  }
  const toMap = (cx, cy) => { const r = svg.getBoundingClientRect(); return [vb.x + (cx - r.left) / r.width * vb.w, vb.y + (cy - r.top) / r.height * vb.h]; };
  function zoom(k, cx, cy) {
    const r = svg.getBoundingClientRect();
    if (cx == null) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    const [mx, my] = toMap(cx, cy);
    const w = Math.max(10, Math.min(520, vb.w / k)), kk = vb.w / w;
    vb = { x: mx - (mx - vb.x) / kk, y: my - (my - vb.y) / kk, w, h: vb.h / kk };
    setVb();
  }
  function centerOn(q, r, w) {
    const [x, y] = pos(q, r);
    const k = vb.h / vb.w;
    vb.w = Math.min(vb.w, w || 40); vb.h = vb.w * k;
    vb.x = x - vb.w / 2; vb.y = y - vb.h / 2; setVb();
  }
  function tileAtPoint(cx, cy) {
    const [x, y] = toMap(cx, cy);
    const qf = (S3 / 3 * x - y / 3), rf = 2 / 3 * y, sf = -qf - rf;
    let q = Math.round(qf), r = Math.round(rf); const s = Math.round(sf);
    const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
    if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
    return tileAt.get(q + ',' + r) || reachAt.get(q + ',' + r) || null;
  }
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX, e.clientY); }, { passive: false });
  $('wm-zin').addEventListener('click', () => zoom(1.4));
  $('wm-zout').addEventListener('click', () => zoom(1 / 1.4));
  $('wm-zfit').addEventListener('click', () => fit());
  window.addEventListener('resize', () => { if (D) fit(); });
  box.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.view;
    box.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x === b));
    const keep = Object.assign({}, vb); draw(); vb = keep; setVb();
  }));
  $('wm-marks').addEventListener('change', applyToggles);
  $('wm-names').addEventListener('change', applyToggles);

  const ptrs = new Map();
  let drag = null, pinch = null;
  svg.addEventListener('pointerdown', (e) => {
    svg.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, vb: Object.assign({}, vb), moved: false };
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; drag = null; }
  });
  svg.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); zoom(d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch.d = d; return; }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
      if (drag.moved) { svg.classList.add('drag'); const r = svg.getBoundingClientRect(); vb.x = drag.vb.x - dx / r.width * vb.w; vb.y = drag.vb.y - dy / r.height * vb.h; setVb(); tip(null); return; }
    }
    if (D && e.pointerType === 'mouse') tip(tileAtPoint(e.clientX, e.clientY), e);
  });
  const up = (e) => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    svg.classList.remove('drag');
    if (drag && !drag.moved && e.type === 'pointerup' && D) { const t = tileAtPoint(e.clientX, e.clientY); if (t) select(t); }
    drag = null;
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  svg.addEventListener('pointerleave', () => tip(null));

  function tip(t, e) {
    const hv = $('wm-hv');
    if (!t) { tipEl.hidden = true; if (hv) hv.setAttribute('d', ''); return; }
    if (t.reach) {
      const x = D.reaches[t.reach].islands[t.i - 1];
      if (hv) hv.setAttribute('d', outline['R:' + t.reach + ':' + t.i] || '');
      tipEl.innerHTML = `<b>${x.wonder ? '★ ' : ''}${esc(x.name)}</b> · ${esc(D.reaches[t.reach].name)} ${t.i}<br>${fmt(x.cost)} depths a tile · boss level ${x.level}`;
    } else {
    const r = D.regions[t[2]];
    if (hv) hv.setAttribute('d', outline[t[2]] || '');
    tipEl.innerHTML = `<b>${esc(r.name)}</b>${r.school !== 'core' ? ` · ${esc(D.schools[r.school].land)}` : ''}<br>${fmt(t[6])} depths${t[4] ? ' · ' + esc(D.rules.landmarks[['', 'cache', 'shrine', 'tower'][t[4]]].label) : ''}${t[5] ? ' · Miniboss' : ''}`;
    }
    tipEl.hidden = false;
    const br = svg.getBoundingClientRect();
    tipEl.style.left = Math.min(e.clientX - br.left + 14, br.width - tipEl.offsetWidth - 6) + 'px';
    tipEl.style.top = Math.min(e.clientY - br.top + 14, br.height - tipEl.offsetHeight - 6) + 'px';
  }
  function highlight() {
    const hl = $('wm-hl'), ht = $('wm-ht');
    if (!sel) { hl.setAttribute('d', ''); ht.setAttribute('d', ''); return; }
    if (sel.reach) { hl.setAttribute('d', outline['R:' + sel.reach + ':' + sel.i] || ''); ht.setAttribute('d', hexPath([[sel.q, sel.r]], 1)); return; }
    hl.setAttribute('d', outline[sel[2]] || '');
    ht.setAttribute('d', hexPath([[sel[0], sel[1]]], 1));
  }

  // ---- the panel ----
  const buildsAt = (L) => (L >= D.rules.buildsFromLevel.three ? 3 : L >= D.rules.buildsFromLevel.two ? 2 : 1);
  const abAt = (school, kind, L) => { const list = (D.bossAb[school] || {})[kind] || []; let ids = []; list.forEach(([from, x]) => { if (from <= L) ids = x; }); return ids; };
  const abHtml = (ids) => `<ul class="wm-ab">${ids.map((i) => { const a = D.abilities[i]; return `<li><b>${esc(a.t)}</b> - ${esc(a.b)}</li>`; }).join('')}</ul>`;
  const weakHtml = (school, n) => (D.weak[school] || []).slice(0, n).map((s) => `<span class="wm-chip" style="--c:${schoolColor(s)}">${esc(cap(s))}</span>`).join(' ');
  const landmarkName = (lm) => ['', 'cache', 'shrine', 'tower'][lm];
  function intro() {
    panel.innerHTML = `<h3>World Map</h3><p>Click a tile to read about it: its price in depths, its landmark or miniboss, its island and boss. A capital (♛) also shows the <a href="${wiki('Reaches')}">Reach</a> behind it - or pick a land under "Reaches" above.</p><p class="dim">The Reaches are the chains of islands out at sea past each capital; they go on without end (the map shows the first 8 of each, up to the first Wonder - the table in a Reach has more).</p>
      <p class="dim">Drag to move, wheel or pinch to zoom. "Tile price" colours every tile by what it costs.</p>
      <h4>Prices</h4><table class="wt"><tr><th>Island</th>${D.rules.stepCost.map((_, i) => `<th>${i + 1}</th>`).join('')}</tr><tr><td>Depths a tile</td>${D.rules.stepCost.map((c) => `<td>${c}</td>`).join('')}</tr></table>
      <p class="dim">The middle (${esc(D.regions.find((r) => r.school === 'core').name)}) costs ${D.rules.coreCost} a tile. Landmarks cost more: ${Object.values(D.rules.landmarks).map((l) => `${esc(l.label)} ×${l.costMult}`).join(', ')}.</p>`;
  }
  function bossBlock(kind, r, title, name) {
    const key = kind + ':' + r.key;
    // (the lowest level it can have: 1 + the island bosses before it in its land)
    const def = Math.max(1, r.order);
    const L = lvState[key] || def;
    const n = buildsAt(L);
    const ak = kind === 'mini' ? 'm' : r.capital ? 'o' : 'b';
    const extra = kind === 'mini' ? `<p class="dim">A miniboss has ${Math.round(D.rules.miniHp * 100)}% of a boss's health and ${Math.round(D.rules.miniAtk * 100)}% of its attack.</p>` : r.capital ? `<p class="dim">The capital's boss is a <b>Sovereign</b>.</p>` : '';
    return `<div class="wm-boss"><h4>${esc(title)}: ${esc(name)}</h4>
      <label class="wm-lv">Level <input type="number" min="1" max="60" value="${L}" data-lv="${esc(key)}"></label>
      <p class="dim">Level = 1 + the bosses and minibosses you have beaten in this land (here at least ${def}).</p>
      <p>${n} build${n > 1 ? 's' : ''} fight · weak to ${weakHtml(r.school, n)}<br><span class="dim">Other schools deal ${Math.round(D.rules.offSchool * 100)}% of their damage · ${D.rules.maxRounds} rounds</span></p>
      ${abHtml(abAt(r.school, ak, L))}${extra}</div>`;
  }
  function select(t) {
    if (t && t.reach) return selectReach(t);
    sel = t; highlight();
    const r = D.regions[t[2]], ri = t[2];
    const tiles = regionTiles[ri];
    const total = tiles.reduce((a, x) => a + x[6], 0);
    const lmKey = landmarkName(t[4]);
    const lm = lmKey ? D.rules.landmarks[lmKey] : null;
    const prereq = r.prereq ? D.regions.find((x) => x.key === r.prereq) : null;
    const step = r.order;
    let h = `<div class="wm-crumb">${r.school === 'core' ? 'The middle' : `<span class="wm-chip" style="--c:${schoolColor(r.school)}">${esc(D.schools[r.school].land)}</span>`}</div>`;
    // the tile
    const isCenter = r.school !== 'core' && t[0] === r.center[0] && t[1] === r.center[1];
    h += `<h3>${lm ? esc(lm.label) : t[5] ? 'Miniboss tile' : isCenter ? 'Boss tile (the island\'s centre)' : 'Tile'} <small>${t[0]}, ${t[1]}</small></h3>
      <p class="wm-big"><b>${fmt(t[6])}</b> depths${lm && lm.costMult > 1 ? ` <span class="dim">(${lm.costMult}× the island's ${fmt(r.cost)})</span>` : ''}</p>
      <p class="dim">${esc(cap(D.terrains[t[3]].key))}</p>`;
    if (lm) {
      const bits = [];
      if (lm.cacheTiles) bits.push(`gives back <b>${fmt(r.cost * lm.cacheTiles)}</b> depths (${lm.cacheTiles} tiles of this island)`);
      if (lm.perkTiles > 1) bits.push(`counts as <b>${lm.perkTiles} tiles</b> for map power`);
      if (lm.sight) bits.push(`shows the map <b>${lm.sight} tiles</b> around it`);
      h += `<p>${esc(lm.label)}: ${bits.join(', ')}.</p>`;
    }
    if (t[5] && r.mini) h += bossBlock('mini', r, 'Miniboss', r.mini.name);
    // the island
    h += `<h3>${r.capital ? '♛ ' : ''}${esc(r.name)}${r.school !== 'core' ? ` <small>island ${step} of 8${r.capital ? ', the capital' : ''}</small>` : ''}</h3>
      <table class="wt wm-kv">
        <tr><td>Tiles</td><td>${r.tiles}</td></tr>
        <tr><td>Depths a tile</td><td>${fmt(r.cost)}</td></tr>
        <tr><td>Whole island</td><td>${fmt(total)} depths</td></tr>
        ${r.bossTiles ? `<tr><td>Boss opens at</td><td>${r.bossTiles} tiles (${Math.round(D.rules.bossShare * 100)}%)</td></tr>` : ''}
        ${r.minis ? `<tr><td>Minibosses</td><td>${r.minis}</td></tr>` : ''}
        ${Object.entries(r.landmarks).filter(([, n]) => n).map(([k, n]) => `<tr><td>${esc(D.rules.landmarks[k].label)}</td><td>${n}</td></tr>`).join('')}
        ${prereq ? `<tr><td>Opens after</td><td><a href="#island=${esc(prereq.key)}" data-go="${esc(prereq.key)}">${esc(prereq.name)}</a>'s boss</td></tr>` : ''}
      </table>`;
    if (r.school !== 'core') h += `<p class="dim">Owning tiles here: ${esc(cap(r.school))} builds deal +${D.rules.perks.perTilePct}% damage a tile (first ${D.rules.perks.fullTiles}, then +${D.rules.perks.slowTilePct}%) in map fights; a whole island +${D.rules.perks.healthPerRegionPct}% health for every build. <a href="${wiki('World Map')}#Map_power">Map power</a></p>`;
    if (r.boss) h += bossBlock('boss', r, r.capital ? 'Capital boss' : 'Island boss', r.boss.name);
    if (r.raid) h += `<div class="wm-boss"><h4>Raid Wars: ${esc(r.raid.name)}</h4><p>Level ${r.raid.level}${r.raid.overlord ? ' · Overlord' : ''} · weak to ${weakHtml(r.school, 3)}</p>${abHtml(r.raid.ab)}<p class="dim">See <a href="${wiki('Raid Wars')}">Raid Wars</a>.</p></div>`;
    if (r.capital && D.reaches[r.school]) h += reachBlock(r.school);
    panel.innerHTML = h;
    panel.querySelectorAll('[data-lv]').forEach((inp) => inp.addEventListener('change', () => { lvState[inp.dataset.lv] = Math.max(1, Math.min(60, Math.floor(Number(inp.value) || 1))); const y = panel.scrollTop; select(sel); panel.scrollTop = y; }));
    panel.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goIsland(a.dataset.go); }));
    panel.querySelectorAll('[data-reach]').forEach((tr) => tr.addEventListener('click', () => reachIsland(r.school, Number(tr.dataset.reach))));
    try { history.replaceState(null, '', '#tile=' + t[0] + ',' + t[1]); } catch (e) { /* ignore */ }
    if (window.innerWidth < 900) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function goIsland(key, toReach) {
    const ri = D.regions.findIndex((x) => x.key === key);
    if (ri < 0) return;
    const c = D.regions[ri].center;
    const t = tileAt.get(c[0] + ',' + c[1]) || regionTiles[ri][0];
    centerOn(t[0], t[1]); select(t);
    if (toReach) { const rb = panel.querySelector('.wm-reach'); if (rb) { panel.scrollTop = rb.offsetTop - panel.offsetTop - 6; if (window.innerWidth < 900) rb.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
  }
  function reachBlock(school) {
    const R = D.reaches[school], T = D.rules.reach;
    return `<div class="wm-reach"><h3>${esc(R.name)}</h3>
      <p>Past the capital the islands go on without end: ${T.tilesPerIsland} tiles each (a Wonder every ${T.wonderEvery}th island: ${T.wonderTiles} tiles), tiles from ${fmt(T.tileCostStart)} depths, +${fmt(T.tileCostStep)} an island. Every Reach tile you own: ${esc(cap(school))} builds ×${1 + T.tileSchoolDamagePct / 100} damage and every build ×${1 + T.tileHealthPct / 100} health (each tile multiplies). <b>Wonders</b> (★, every ${T.wonderEvery}th island): ${T.wonderTiles} tiles, the boss opens at ${T.wonderBossTiles} tiles and has ×${T.wonderHpMult} health; every ${T.wonderEvery} islands cleared in a Reach give <b>every build ×${1 + T.wonderAllDamagePct / 100} damage</b>, whatever its school. All of it counts in map fights. Click an island for its boss. <a href="${wiki('Reaches')}">Reaches</a></p>
      <div class="wt-wrap"><table class="wt wm-rt"><tr><th>#</th><th>Island</th><th>Tiles</th><th>Depths</th><th>Lv</th><th>Twist</th></tr>
      ${R.islands.map((x) => `<tr data-reach="${x.i}" class="${x.wonder ? 'won' : ''}" title="Boss at ${x.bossTiles} tiles · ${x.builds} build${x.builds > 1 ? 's' : ''} fight"><td>${x.i}</td><td>${x.wonder ? '★ ' : ''}${esc(x.name)}</td><td>${x.tiles}</td><td>${fmt(x.cost)}</td><td>${x.level}</td><td>${esc((D.rules.twists[x.twist] || {}).label || x.twist)}</td></tr>`).join('')}
      </table></div><p class="dim">The first ${R.islands.length} islands; the Reach goes on past them.</p></div>`;
  }
  function reachIslandHtml(school, i) {
    const x = D.reaches[school].islands[i - 1];
    if (!x) return '';
    const tw = D.rules.twists[x.twist] || { label: x.twist, text: '' };
    return `<div class="wm-boss wm-reach-isl"><h4>${x.wonder ? '★ Wonder: ' : ''}${esc(x.name)} <small>Reach island ${x.i}</small></h4>
      <p>${x.tiles} tiles at ${fmt(x.cost)} depths (${fmt(x.tiles * x.cost)} in all) · the boss opens at ${x.bossTiles} tiles</p>
      <p><b>${esc(x.boss)}</b> · level ${x.level} · ${x.builds} build${x.builds > 1 ? 's' : ''} fight · weak to ${weakHtml(school, x.builds)}<br><span class="dim">Reach scaling: health ×${fmt(x.hp)}, attack ×${fmt(x.atk)}${x.rounds ? ` · ${x.rounds > 0 ? '+' : ''}${x.rounds} rounds` : ''}</span></p>
      <p><b>${esc(tw.label)}</b> - ${esc(tw.text)}</p>${abHtml(x.ab)}</div>`;
  }
  // A Reach island picked on the map: it, then its whole Reach.
  function selectReach(t) {
    sel = t; highlight();
    const cap0 = D.regions.find((r) => r.capital && r.school === t.reach);
    panel.innerHTML = `<div class="wm-crumb"><span class="wm-chip" style="--c:${schoolColor(t.reach)}">${esc(D.schools[t.reach].land)}</span></div>
      <p class="dim">Past ${cap0 ? `<a href="#island=${esc(cap0.key)}" data-go="${esc(cap0.key)}">♛ ${esc(cap0.name)}</a>` : 'the capital'}: the ${esc(D.reaches[t.reach].name)} opens once its capital's boss is beaten.</p>` + reachBlock(t.reach);
    panel.querySelector('.wm-reach .wt-wrap').insertAdjacentHTML('beforebegin', reachIslandHtml(t.reach, t.i));
    panel.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); goIsland(a.dataset.go); }));
    panel.querySelectorAll('[data-reach]').forEach((tr) => tr.addEventListener('click', () => reachIsland(t.reach, Number(tr.dataset.reach))));
    panel.scrollTop = 0;
    try { history.replaceState(null, '', '#reach=' + t.reach + ',' + t.i); } catch (e) { /* ignore */ }
    if (window.innerWidth < 900) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function reachIsland(school, i) {
    const old = panel.querySelector('.wm-reach-isl');
    const html = reachIslandHtml(school, i);
    if (!html) return;
    // (one drawn on the map: centred and outlined there too)
    const sh = (D.reaches[school].shapes || []).find((x) => x.i === i);
    if (sh) { sel = { reach: school, i, q: sh.c[0], r: sh.c[1] }; highlight(); centerOn(sh.c[0], sh.c[1], vb.w); }
    if (old) old.outerHTML = html; else panel.querySelector('.wm-reach .wt-wrap').insertAdjacentHTML('beforebegin', html);
    panel.querySelector('.wm-reach-isl').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
})();
