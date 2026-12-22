// Just Build Wiki: the menu on phones, the editor (preview, save) and the
// buttons of History / Review / Editors (server/routes/wiki.js).
(() => {
  const $ = (id) => document.getElementById(id);
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    let d = {};
    try { d = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok) throw new Error(d.error || 'Something went wrong.');
    return d;
  };
  const say = (text, kind) => { const m = $('wiki-msg'); if (m) { m.textContent = text; m.className = 'msg' + (kind ? ' ' + kind : ''); } };

  const menu = $('wiki-menu');
  if (menu) menu.addEventListener('click', () => menu.closest('.side').classList.toggle('open'));

  // ---- menu groups: the reader's open / closed choice is remembered;
  // the group of the page being read always opens ----
  const NAV_KEY = 'wiki.nav';
  let navState = {};
  try { navState = JSON.parse(localStorage.getItem(NAV_KEY) || '{}') || {}; } catch (e) { navState = {}; }
  document.querySelectorAll('nav details.ng').forEach((d) => {
    const g = d.dataset.g;
    if (!d.dataset.cur && g in navState) d.open = !!navState[g];
    d.addEventListener('toggle', () => {
      navState[g] = d.open;
      try { localStorage.setItem(NAV_KEY, JSON.stringify(navState)); } catch (e) { /* storage off */ }
    });
  });

  // ---- editor ----
  const form = $('wiki-edit');
  if (form) {
    const ta = $('wiki-body');
    let timer = null;
    const preview = async () => {
      try { const d = await post('/api/wiki/preview', { slug: form.dataset.slug, body: ta.value }); $('wiki-preview').innerHTML = d.html; } catch (e) { $('wiki-preview').textContent = e.message; }
    };
    ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(preview, 600); });
    $('wiki-preview-btn').addEventListener('click', preview);
    preview();
    form.querySelectorAll('[data-ins]').forEach((b) => b.addEventListener('click', () => {
      const [before, after] = b.dataset.ins.split('|');
      const s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e);
      ta.setRangeText(before + sel + (after || ''), s, e, 'end');
      if (!sel) ta.selectionStart = ta.selectionEnd = s + before.length;
      ta.focus();
      ta.dispatchEvent(new Event('input'));
    }));
    let dirty = false;
    ta.addEventListener('input', () => { dirty = true; });
    window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      say('Saving…');
      try {
        const d = await post('/api/wiki/save', { slug: form.dataset.slug, title: form.dataset.title, baseRev: form.dataset.rev || null, body: ta.value, summary: $('wiki-summary').value, minor: $('wiki-minor').checked });
        dirty = false;
        if (d.status === 'pending') { say('Thanks - your suggestion is waiting for an Editor.', 'ok'); return; }
        location.href = d.url;
      } catch (err) { say(err.message, 'err'); }
    });
  }

  // ---- Prismatic item cards: the game's holographic foil shader
  // (HolographicOverlay) in WebGL. The game feeds it a galaxy picture and
  // a grain texture; here both are generated (a pixel-art pattern, a hash). tilt / touch
  // follow the mouse over the card, with a slow drift when it is away ----
  const holoCards = document.querySelectorAll('.gframe.holo');
  if (holoCards.length) {
    const FS = `precision mediump float;
uniform vec2 resolution; uniform vec2 tilt; uniform vec2 touch; uniform float move; uniform float time;
vec3 foilPalette(float phase){vec3 purple=vec3(.55,.22,.92),blue=vec3(.18,.48,.95),green=vec3(.15,.78,.55),gold=vec3(.92,.72,.22);
 vec3 c=mix(purple,blue,smoothstep(0.,.33,phase));c=mix(c,green,smoothstep(.33,.66,phase));return mix(c,gold,smoothstep(.66,1.,phase));}
float hash21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
vec2 hash22(vec2 p){float n=dot(p,vec2(127.1,311.7));return fract(sin(vec2(n,n*1.27))*43758.5453);}
// (the game's galaxy picture is dark pixel art - small rings, crosses,
// diamonds and specks in blue, violet, teal and gold on near-black - so
// the foil only lights those; generated here on a ~120 px wide grid)
vec3 galaxy(vec2 uv){float cpx=resolution.x/150.;vec2 pp=floor(uv*resolution/cpx);
 vec2 cell=floor(pp/10.);vec2 lp=pp-cell*10.-5.;vec3 col=vec3(0.);
 float dens=.15+.45*smoothstep(.2,.8,hash21(floor(cell/4.)+.5)*.6+hash21(floor(cell/2.)+9.)*.4);
 if(hash21(cell+3.7)<dens){float kind=floor(hash21(cell+11.1)*5.);vec2 q=lp-floor((hash22(cell+5.3)-.5)*5.);float r=1.+floor(hash21(cell+8.8)*3.);float on=0.;
  if(kind<1.)on=step(abs(length(q)-r),.5);
  else if(kind<2.)on=((q.x==0.&&abs(q.y)<=r)||(q.y==0.&&abs(q.x)<=r))?1.:0.;
  else if(kind<3.)on=step(abs(abs(q.x)+abs(q.y)-r),.5);
  else on=step(hash21(pp+1.3),.3)*step(length(q),r+1.5);
  on*=step(.35,hash21(pp+7.1));float c=hash21(cell+21.);
  vec3 tint=c<.35?vec3(.45,.55,1.):c<.62?vec3(.7,.5,1.):c<.86?vec3(.3,.9,.8):vec3(1.,.85,.4);
  col=tint*on*(.7+.3*hash21(cell+2.));}
 col+=vec3(.6,.65,1.)*step(.997,hash21(pp+40.));return col;}
vec2 grain(vec2 uv){return vec2(hash21(floor(uv*resolution)),hash21(floor(uv*resolution)+19.));}
float starCross(vec2 p,float size){vec2 d=abs(p);
 float arms=smoothstep(size*.07,0.,d.x)*smoothstep(size*.52,0.,d.y)+smoothstep(size*.07,0.,d.y)*smoothstep(size*.52,0.,d.x);
 float core=smoothstep(size*.2,0.,length(p));return max(arms,core*.55);}
float starLayer(vec2 uv,float scale,float threshold,float t){vec2 gv=fract(uv*scale)-.5;vec2 id=floor(uv*scale);float rnd=hash21(id);
 if(rnd<threshold)return 0.;vec2 offset=hash22(id+17.)-.5;float sz=.32+hash21(id+31.)*.68;
 float tw=.5+.5*sin(t*2.6+rnd*19.+dot(id,vec2(3.1,7.7)));return starCross(gv-offset*.38,sz)*tw;}
void main(){vec2 uv=vec2(gl_FragCoord.x,resolution.y-gl_FragCoord.y)/resolution;float t=time;
 vec2 parallax=tilt*.18+(touch-vec2(.5))*.06*move;vec2 gCoord=clamp(uv+parallax*.08,vec2(.02),vec2(.98));
 vec2 grainCoord=clamp(uv+tilt*.03,vec2(.02),vec2(.98));vec3 gS=galaxy(gCoord);vec2 grS=grain(grainCoord);
 vec3 color=mix(vec3(.04,.05,.12),vec3(.08,.09,.18),uv.y);
 vec3 foil=gS;float luma=dot(foil,vec3(.299,.587,.114));foil=smoothstep(.14,.9,foil);
 float foilMask=smoothstep(.2,.85,luma)*(.55+gS.b*.25);
 float tiltShift=dot(tilt,vec2(6.,4.5));float foilPhase=dot(uv,vec2(5.5,4.))+tiltShift*7.5+tilt.x*4.-tilt.y*3.5;
 vec3 foilColor=foilPalette(fract(foilPhase*.42));float foilHoloAmt=mix(.3,.46,move)*foilMask;
 color=mix(color,foilColor*(.85+foil*.3),foilHoloAmt);
 float diag=dot(uv-.5,normalize(vec2(.9,.35)));float sweepPos=sin(t)*.42+.48;
 float sweep=(smoothstep(.035,0.,abs(diag-sweepPos))+smoothstep(.08,0.,abs(diag-sweepPos))*.45)*foilMask;
 color+=vec3(1.,.97,.9)*sweep*mix(.14,.38,move);
 vec2 hotspot=clamp(touch+tilt*.14,vec2(.08),vec2(.92));float d=distance(uv,hotspot);
 float sheen=exp(-d*d*12.)*mix(.05,.42,move)*foilMask;color+=vec3(1.,.94,.78)*sheen*.5;color+=vec3(.88,.72,1.)*sheen*.35;
 vec2 starUv=uv+parallax*.14+tilt*.06;float stars=0.;
 stars+=starLayer(starUv,12.,.52,t)*.55;stars+=starLayer(starUv+vec2(t*.018,-t*.011),24.,.7,t)*.38;stars+=starLayer(starUv+vec2(.13,.07),42.,.82,t)*.24;
 float starPhase=fract(dot(uv,vec2(3.7,5.1))+tiltShift*.3+t*.12);vec3 starColor=foilPalette(starPhase);
 color+=starColor*stars*foilMask*mix(.42,.82,move)*.48;color+=vec3(.98,.96,1.)*stars*foilMask*mix(.1,.2,move);
 float glitterGrid=sin(uv.x*140.+grS.x*50.)*sin(uv.y*115.+grS.y*50.);
 color+=vec3(.95,.93,1.)*pow(max(glitterGrid,0.),24.)*smoothstep(.1,.5,move)*foilMask*.14;
 color+=(grS.x-.5)*.008*foilMask;gl_FragColor=vec4(clamp(color,0.,1.),1.);}`;
    const still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cards = [];
    holoCards.forEach((frame) => {
      const cv = frame.querySelector('.holo-bg');
      const gl = cv && (cv.getContext('webgl', { premultipliedAlpha: false }) || cv.getContext('experimental-webgl'));
      if (!gl) return;
      const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const u = {}; ['resolution', 'tilt', 'touch', 'move', 'time'].forEach((k) => { u[k] = gl.getUniformLocation(pr, k); });
      const c = { frame, cv, gl, u, tx: 0, ty: 0, px: 0.5, py: 0.5, hover: false, move: 0, seen: true, phase: Math.random() * 6 };
      frame.addEventListener('pointermove', (e) => { const r = frame.getBoundingClientRect(); c.px = (e.clientX - r.left) / r.width; c.py = (e.clientY - r.top) / r.height; c.hover = true; });
      frame.addEventListener('pointerleave', () => { c.hover = false; });
      cards.push(c);
    });
    if (cards.length) {
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((es) => es.forEach((e) => { const c = cards.find((x) => x.frame === e.target); if (c) c.seen = e.isIntersecting; }));
        cards.forEach((c) => io.observe(c.frame));
      }
      const draw = (c, t) => {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(1, Math.round(c.cv.clientWidth * dpr)), h = Math.max(1, Math.round(c.cv.clientHeight * dpr));
        if (c.cv.width !== w || c.cv.height !== h) { c.cv.width = w; c.cv.height = h; }
        // (away from the mouse the card drifts a little, as a phone in a hand)
        const tx = c.hover ? (c.px - 0.5) * 0.9 : Math.sin(t * 0.45 + c.phase) * 0.18;
        const ty = c.hover ? (c.py - 0.5) * 0.9 : Math.cos(t * 0.33 + c.phase) * 0.14;
        c.tx += (tx - c.tx) * 0.12; c.ty += (ty - c.ty) * 0.12;
        c.move += ((c.hover ? 1 : 0.25) - c.move) * 0.06;
        const { gl, u } = c;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(u.resolution, w, h);
        gl.uniform2f(u.tilt, c.tx, -c.ty);
        gl.uniform2f(u.touch, c.hover ? c.px : 0.5 + c.tx * 0.5, c.hover ? c.py : 0.5 + c.ty * 0.5);
        gl.uniform1f(u.move, c.move);
        gl.uniform1f(u.time, t + c.phase);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (!still) { c.frame.style.setProperty('--ry', (c.tx * 14).toFixed(2) + 'deg'); c.frame.style.setProperty('--rx', (-c.ty * 14).toFixed(2) + 'deg'); }
      };
      if (still) cards.forEach((c) => draw(c, 1.2));
      else {
        const loop = (ms) => { const t = ms / 1000; cards.forEach((c) => { if (c.seen && !document.hidden) draw(c, t); }); requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      }
    }
  }

  // ---- Season dates: in the reader's time zone, with a countdown ----
  // (server/routes/wiki.js seasonBox and Special:Season; data-ts = ms UTC)
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const two = (n) => String(n).padStart(2, '0');
  const localText = (t, withTime) => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}${withTime ? ` ${two(d.getHours())}:${two(d.getMinutes())}` : ''}`; };
  document.querySelectorAll('[data-ts]').forEach((el) => { const t = Number(el.dataset.ts); if (t) el.textContent = localText(t, el.dataset.time === '1'); });
  const rows = [...document.querySelectorAll('.season .szr')];
  if (rows.length) {
    const tick = () => {
      const now = Date.now();
      rows.forEach((r) => {
        const left = Number(r.dataset.to) - now;
        const out = r.querySelector('.szt');
        if (left <= 0) { r.classList.add('done'); r.querySelector('.szl').textContent = r.dataset.done; out.textContent = ''; return; }
        const s = Math.floor(left / 1000);
        out.textContent = `${two(Math.floor(s / 86400))}:${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
      });
    };
    tick();
    setInterval(tick, 1000);
  }
  // Special:Season (admins): the dates typed in the admin's time zone.
  const sf = $('season-form');
  if (sf) {
    try { $('season-tz').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone || 'your browser\'s'; } catch (e) { /* old browser */ }
    const toInput = (t) => { if (!t) return ''; const d = new Date(Number(t)); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
    $('season-end').value = toInput(sf.dataset.ends);
    const st = toInput(sf.dataset.starts);
    $('season-start-day').value = sf.dataset.startDay || st.slice(0, 10);
    $('season-start-time').value = sf.dataset.startDay ? '' : st.slice(11);
    // (the timers: a row each - text, date, optional hour, Remove)
    const box = $('season-extras'), maxX = Number(sf.dataset.maxExtras) || 10;
    const addRow = (x) => {
      const r = document.createElement('div');
      r.className = 'season-extra';
      r.innerHTML = '<input class="sx-label" maxlength="60" placeholder="your text, e.g. Arena reset"><input type="date" class="sx-day"><input type="time" class="sx-time"><input type="color" class="sx-color" title="Colour of the countdown"><button type="button" class="ghost sm sx-del">Remove</button>';
      const v = x ? toInput(x.at) : '';
      r.querySelector('.sx-label').value = (x && x.label) || '';
      r.querySelector('.sx-day').value = (x && x.date) || v.slice(0, 10);
      r.querySelector('.sx-time').value = x && x.date ? '' : v.slice(11);
      r.querySelector('.sx-color').value = (x && x.color) || '#f4c430';
      r.querySelector('.sx-del').addEventListener('click', () => { r.remove(); $('season-extra-add').disabled = false; });
      box.appendChild(r);
      $('season-extra-add').disabled = box.children.length >= maxX;
    };
    let saved = [];
    try { saved = JSON.parse(sf.dataset.extras || '[]'); } catch (e) { saved = []; }
    saved.forEach(addRow);
    if (!saved.length) addRow(null);
    $('season-extra-add').addEventListener('click', () => addRow(null));
    const iso = (v) => (v ? new Date(v).toISOString() : null); // (a datetime-local value is read as local time)
    sf.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        // (the start without an hour: the date alone, its midnight here for the countdown)
        const day = $('season-start-day').value, at = $('season-start-time').value;
        const extras = [...box.querySelectorAll('.season-extra')].map((r) => {
          const d = r.querySelector('.sx-day').value, h = r.querySelector('.sx-time').value;
          return { label: r.querySelector('.sx-label').value, at: d ? iso(`${d}T${h || '00:00'}`) : null, date: d && !h ? d : null, color: r.querySelector('.sx-color').value };
        });
        await post('/api/wiki/season', { current: $('season-cur').value, next: $('season-next').value, endsAt: iso($('season-end').value),
          nextStartsAt: day ? iso(`${day}T${at || '00:00'}`) : null, nextStartsDate: day && !at ? day : null,
          extras, endColor: $('season-end-color').value, startColor: $('season-start-color').value });
        say('Saved.', 'ok');
        setTimeout(() => location.reload(), 600);
      } catch (err) { say(err.message, 'err'); }
    });
  }

  // ---- History / Review / Editors buttons ----
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-revert],[data-review],[data-lock],[data-rank-req],[data-take],#rank-ask,#grant-btn');
    if (!b) return;
    try {
      if (b.dataset.revert) { if (!confirm('Publish this version again as the current one?')) return; const d = await post('/api/wiki/revert', { revId: Number(b.dataset.revert) }); location.href = d.url; }
      else if (b.dataset.review) { const d = await post('/api/wiki/review', { revId: Number(b.dataset.review), accept: b.dataset.accept === '1' }); location.href = d.url; }
      else if (b.dataset.lock) { await post('/api/wiki/lock', { slug: b.dataset.slug, locked: b.dataset.lock === '1' }); location.reload(); }
      else if (b.dataset.rankReq) { await post('/api/wiki/rank-decision', { id: Number(b.dataset.rankReq), accept: b.dataset.accept === '1' }); location.reload(); }
      else if (b.dataset.take) { if (!confirm('Take this rank away?')) return; await post('/api/wiki/roles', { take: b.dataset.take }); location.reload(); }
      else if (b.id === 'rank-ask') { await post('/api/wiki/rank-request', { reason: $('rank-reason').value }); location.reload(); }


      else if (b.id === 'grant-btn') { await post('/api/wiki/roles', { name: $('grant-name').value, role: $('grant-role').value }); location.reload(); }
    } catch (err) { say(err.message, 'err'); if (!$('wiki-msg')) alert(err.message); }
  });
})();
