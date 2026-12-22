'use strict';
// Wiki page text -> HTML: a small, safe Markdown (everything is escaped
// first; only the syntax below turns into tags) plus {{tags}} that show
// the game data of seed/data.json (made by build-seed.js), so tables and
// item cards always match the game.
//
// Markdown: # / ## / ### headings, **bold**, *italic*, `code`, lists (-,
// 1.), tables (| a | b |), > note, --- rule, [[Page]] / [[Page|text]],
// [text](https://...).

const fs = require('fs');
const path = require('path');

let DATA = null;
function data() {
  if (!DATA) {
    try { DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed', 'data.json'), 'utf8')); } catch (e) { DATA = { items: [], stats: [], statuses: [], schools: [], families: [], dungeons: [], runes: [], quality: [], colors: { rarity: {}, affixText: {} }, slotShort: {}, meta: {} }; }
    DATA.itemByName = Object.fromEntries(DATA.items.map((x) => [x.name.toLowerCase(), x]));
  }
  return DATA;
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugOf = (t) => String(t).trim().replace(/\s+/g, '_').replace(/[?#%]/g, '');
const titleOf = (slug) => String(slug).replace(/_/g, ' ');
const href = (title) => '/wiki/' + encodeURIComponent(slugOf(title)).replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%26/g, '&').replace(/%28/g, '(').replace(/%29/g, ')');
const fmt = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
const pct = (v, d) => { if (!v) return '0%'; const k = d == null ? (v < 1 ? 2 : 1) : d; return (Math.round(v * 10 ** k) / 10 ** k).toLocaleString('en-US') + '%'; };
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

// ---------- game look (from the game files, see build-seed.js) ----------
// EquipmentSlot: a 42 px square, radius 6, 1.5 px border in the rarity
// colour, the slot's short name inside in the same colour.
// prismatic: the slot of an unlocked Prismatic skin - #E8D8FF frame,
// purple glow, purple / cyan / gold washes, a -18deg sweep, a glow ring
// and the ✦ mark (EquipmentSlot's createStyles).
function slotFrame(item, size, prismatic) {
  const D = data();
  const col = D.colors.rarity[item.rarity] || '#9D9D9D';
  const s = size || 42;
  const fs_ = s <= 34 ? 7 : s <= 52 ? 8 : 10;
  // (a Mythic is worn in the Mythic slot, whatever its base type - the
  // game's slot reads "Mythic")
  const label = item.rarity === 'mythic' ? (D.slotShort.Mythic || 'Mythic') : (D.slotShort[item.type] || item.type);
  // (a long label in a small frame gets a smaller font so it fits)
  const fit = Math.floor(((s - 7) / (label.length * 0.62 + 0.4)) * 10) / 10;
  const fx = prismatic ? '<i class="pw1"></i><i class="pw2"></i><i class="pw3"></i><i class="psw"></i><i class="pring"></i><b class="pmark">✦</b>' : '';
  return `<span class="gslot${prismatic ? ' prism' : ''}" style="--r:${col};--s:${s}px;--fs:${Math.min(fs_, fit)}px" title="${esc((prismatic ? 'Prismatic ' : '') + cap(item.rarity) + ' ' + item.type)}">${fx}<span>${esc(label)}</span></span>`;
}
// Ancient / Fused / Cursed tag with the family icon (/icons/variants/), '' for others.
function variantTag(item) {
  const v = item.variant; if (!v) return '';
  return `<span class="vtag" style="--vc:${esc(v.color)}"><i class="vicon vicon-${esc(v.family)}" aria-hidden="true"></i>${esc(v.label)}</span>`;
}
// The items whose effect names a status (its name as a word in the effect text).
function itemsNaming(name) {
  const word = String(name).replace(/\s*\(.*\)\s*$/, '').trim();
  if (!word || /&/.test(word)) return [];
  const re = new RegExp('\\b' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(s|ed|ing)?\\b', 'i');
  return data().items.filter((it) => re.test([it.effect.name, it.effect.text, it.effect.mechanics, it.effect.combat].join(' ')));
}
// A link to an item by name (plain text when there is no such item).
function D_link(name) { const it = data().itemByName[String(name).toLowerCase()]; return it ? `<a href="${href(it.name)}">${esc(it.name)}</a>` : esc(name); }
function itemLink(item, size) {
  return `<a class="ilink" href="${href(item.name)}">${slotFrame(item, size || 28)}<span style="color:${esc(data().colors.rarity[item.rarity])}">${esc(item.name)}</span></a>`;
}
// The panel the game shows an item in (ItemDetailModal: TiltCard >
// LootRevealEffects > ItemRevealCard, compact + dense): a 16 px rounded
// frame, 1.5 px border in the rarity colour at 60%, card fill #0A0A0A
// with a 10% wash of the rarity colour (colorWash), a glow in the rarity
// colour (radius up to 18, opacity x0.85) and sparks twinkling along the
// edges (Epic 8, Legendary 12, Mythic 16). Inside, top to bottom: rarity,
// slot, DROPPED AT DEPTH, quality, name, affixes, the unique effect and
// POWER (itemStatLevel).
const GLOW = { common: [6, 0.15, 0], rare: [10, 0.35, 0], epic: [18, 0.5, 8], legendary: [30, 0.8, 12], mythic: [36, 0.9, 16] };
const rgba = (hex, a) => { const h = String(hex).replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };
function sparks(item, count, grow) {
  // (placed by the item's name, so a page always looks the same)
  let seed = 0;
  for (const c of String(item.name)) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (seed * 9973 + 7919) % 100003; return seed / 100003; };
  const out = [];
  for (let i = 0; i < count; i++) {
    const edge = i % 4, t = 4 + rnd() * 92;
    const [x, y] = edge === 0 ? [t, -1] : edge === 1 ? [101, t] : edge === 2 ? [t, 101] : [-1, t];
    const size = Math.round((2 + Math.round(rnd() * 2)) * (grow || 1) * 10) / 10;
    out.push(`<i style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;width:${size}px;height:${size}px;animation-delay:${Math.round(rnd() * 1500)}ms;animation-duration:${1200 + Math.round(rnd() * 300) * 2}ms"></i>`);
  }
  return `<span class="sparks" aria-hidden="true">${out.join('')}</span>`;
}
// prismatic: the card of an unlocked Prismatic skin (ItemDetailModal
// gives TiltCard holographic="super" and the card enhancedGlow): the fill
// is the holographic foil (HolographicOverlay's shader, drawn by wiki.js;
// a gradient without WebGL) under a 10% dark scrim, the glow is 2.1x
// wider (up to 32), sparks +6 (up to 18) and 1.35x bigger, and the card
// gets a #B44FFF shadow (TiltCard cardSuper).
// The game's VariantBadge between the quality and the name: ANCIENT /
// CURSED, a Fused one with its perk ("FUSED · STORM"), in the family color.
function cardVariantBadge(item) {
  const v = item.variant; if (!v) return '';
  const text = v.perk ? `${v.label} · ${v.perk.name}` : v.label;
  return `<div class="gc-var"><span style="--vc:${esc(v.color)}">${esc(text)}</span></div>`;
}
function itemCard(item, prismatic) {
  const D = data();
  const col = D.colors.rarity[item.rarity] || '#9D9D9D';
  let [gr, go, gn] = GLOW[item.rarity] || GLOW.common;
  if (prismatic) { gr = Math.min(gr * 2.1, 32); gn = Math.min(gn + 6, 18); }
  const glow = `0 0 ${prismatic ? gr : Math.min(gr, 18)}px ${rgba(col, Math.round(go * 0.85 * 100) / 100)}${prismatic ? ', 0 0 5px rgba(180, 79, 255, 0.65)' : ''}`;
  const q = D.quality.filter((x) => D.meta.quality >= x.from).pop() || {};
  const aff = item.affixes.map((a) => `<div>+${fmt(a.value)} ${esc(a.stat)}</div>`).join('') + (item.defense ? `<div>+${fmt(item.defense)} Defense</div>` : '');
  // (a Prismatic card: no wash - the foil - a ✦ PRISMATIC badge, and the
  // slot and POWER labels in white instead of the muted grey; a Mythic
  // has no slot line, as in the game)
  return `<div class="gframe${prismatic ? ' holo' : ''}" style="--r:${col};--rb:${rgba(col, 0.6)};--glow:${glow}">${sparks(item, gn, prismatic ? 1.35 : 1)}<div class="gcard" style="--r:${col};--rt:${D.colors.affixText[item.rarity]}">${prismatic ? '<canvas class="holo-bg" aria-hidden="true"></canvas><i class="holo-scrim"></i><div class="gc-prism">✦ PRISMATIC</div>' : '<i class="gc-wash"></i>'}
    <div class="gc-rar">${esc(item.rarity)}</div>${item.rarity === 'mythic' ? '' : `<div class="gc-slot">${esc(item.type)}</div>`}
    <div class="gc-depth">Dropped at depth ${esc(D.meta.depth)}</div>
    <div class="gc-q" style="--q:${esc(q.color || '#FBBF24')}"><span class="st">${esc(q.stars || '')}</span> <b>${Number(D.meta.quality).toFixed(2)}% Quality</b> <span>${esc(q.label || '')}</span></div>
    ${cardVariantBadge(item)}<div class="gc-name">${esc(item.name)}</div>
    <div class="gc-aff">${aff}</div>
    <div class="gc-uni"><div class="ul">${esc(item.effect.name)}</div><div class="ut">${esc(item.effect.text)}</div></div>
    ${item.power != null ? `<div class="gc-pow"><div class="pl">POWER</div><div class="pv">${fmt(item.power)}</div></div>` : ''}</div></div>`;
}
function infobox(page) {
  const D = data();
  const [kind, key] = String(page.ref || '').split(/:(.*)/);
  if (kind === 'item') {
    const it = D.itemByName[String(key).toLowerCase()];
    if (!it) return '';
    const school = D.schools.find((s) => s.id === it.school);
    return `<aside class="infobox item">${itemCard(it)}
      <div class="ibtable"><div class="ib-slots"><em class="lbl">In-game slot</em>${slotFrame(it, 46)}</div>
      <table>${school ? `<tr><td>School</td><td><a class="chip sm" style="--c:${esc(school.color || '#aaa')}" href="${href(school.name + ' school')}">${esc(school.name)}</a></td></tr>` : ''}
      <tr><td>Rarity</td><td>${esc(cap(it.rarity))}</td></tr><tr><td>Slot</td><td>${esc(slotName(it))}</td></tr>${it.minDepth ? `<tr><td>Drops from</td><td>Depth ${fmt(it.minDepth)}</td></tr>` : ''}</table></div></aside>`;
  }
  if (kind === 'school') {
    const s = D.schools.find((x) => x.id === key);
    if (!s) return '';
    return `<aside class="infobox"><div class="ib-h" style="--r:${esc(s.color || '#F59E0B')}"><b>${esc(s.name)}</b><span>School</span></div><table><tr><td>Mastery</td><td><a href="${href(s.name + ' Mastery')}">${esc(s.name)} Mastery</a></td></tr><tr><td>Legendaries</td><td>${s.items.length}</td></tr></table></aside>`;
  }
  if (kind === 'family') {
    const f = D.families.find((x) => x.id === key);
    if (!f) return '';
    return `<aside class="infobox"><div class="ib-h"><b>${esc(f.name)}</b><span>Pet family</span></div><table><tr><td>Passive</td><td>${esc(f.passive)}</td></tr><tr><td>At max</td><td>${esc(f.passiveMax || '-')}</td></tr><tr><td>Mastery</td><td>${esc(f.mastery ? f.mastery.name : '-')}</td></tr><tr><td>Pets</td><td>${f.pets.length}</td></tr></table></aside>`;
  }
  return '';
}

// ---------- formulas ----------
// Game texts mix prose and formulas ("Formula: Attack = max(1, round(6 +
// Attack Power ...)); at depth 50 ..."). fmtRich splits them into
// sentences; one with = × ÷ or min / max / round( is a formula line,
// coloured by part (stat names, numbers, operators, functions), the
// rest stays text, and "[Trigger: ...]" becomes a tag.
const FX_EXTRA = ['Legendary strength', 'max Health', 'enemy effective Defense', 'effective Defense', 'enemy Attack', 'depth multiplier', 'full-kit budget', 'Gear Level', 'commitment', 'Mastery', 'quality', 'depth'];
let FX_RE = null;
function fxRegex() {
  if (!FX_RE) {
    const terms = [...new Set(data().stats.map((x) => x.name).concat(FX_EXTRA))].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    FX_RE = new RegExp(`(\\b(?:${terms.join('|')})\\b)|\\b(min|max|round|floor|ceil|clamp)(?=\\s*\\()|(\\d+(?:,\\d{3})*(?:\\.\\d+)?%?)|([×÷=+−*/<>≤≥]|\\s-\\s)|([()])`, 'g');
  }
  return FX_RE;
}
function fxLine(text) {
  const re = fxRegex(); re.lastIndex = 0;
  let out = '', last = 0, m;
  const eq = text.indexOf(' = ');
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index));
    if (m[1]) out += `<span class="v">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="fn">${esc(m[2])}</span>`;
    else if (m[3]) out += `<span class="n">${esc(m[3])}</span>`;
    else if (m[4]) out += `<span class="o">${esc(m[4].trim())}</span>`;
    else out += `<span class="p">${esc(m[5])}</span>`;
    last = re.lastIndex;
  }
  out += esc(text.slice(last));
  // the left side of the first "=" is what the line computes
  if (eq > 0 && eq < 60 && !/[(×÷]/.test(text.slice(0, eq))) {
    const at = out.indexOf('<span class="o">=</span>');
    if (at > 0) out = `<span class="lhs">${out.slice(0, at)}</span>${out.slice(at)}`;
  }
  return out;
}
const isFormula = (t) => /[=×÷]|\b(?:min|max|round|floor|ceil)\s*\(/.test(t);
function fmtRich(text) {
  if (!text) return '';
  let t = String(text);
  const trig = [];
  t = t.replace(/\s*\[Trigger:\s*([^\]]+)\]/g, (all, x) => { trig.push(x.trim()); return ''; });
  // sentences (not inside parentheses), then "where ..." clauses
  const parts = [];
  let depth = 0, cur = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    cur += c;
    if (depth === 0 && (c === '.' || c === ';') && /\s/.test(t[i + 1] || ' ')) { parts.push(cur); cur = ''; }
  }
  if (cur.trim()) parts.push(cur);
  const lines = [];
  parts.forEach((p) => p.split(/,\s+(?=where\s)/).forEach((x) => { const y = x.trim(); if (y) lines.push(y); }));
  // (formula lines share a box; plain sentences in a row share a paragraph)
  const out = [];
  let block = [], prose = [];
  const flush = () => {
    if (block.length) { out.push(`<div class="fx">${block.join('')}</div>`); block = []; }
    if (prose.length) { out.push(`<p>${esc(prose.join(' '))}</p>`); prose = []; }
  };
  lines.forEach((ln) => {
    const label = /^Formula:\s*/i.test(ln);
    const body = ln.replace(/^Formula:\s*/i, '').replace(/[.;]$/, '');
    if (isFormula(body)) { if (prose.length) flush(); block.push(`<div class="fl">${fxLine(body)}</div>`); }
    else { if (block.length) flush(); prose.push(label ? body : ln); }
  });
  flush();
  if (trig.length) out.push(`<p class="trig">${trig.map((x) => `<span>Trigger</span> ${esc(x)}`).join(' ')}</p>`);
  return out.join('');
}

// ---------- tables ----------
const table = (head, rows, cls) => `<table class="wt${cls ? ' ' + cls : ''}"><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
// (a Mythic sits in the Mythic slot, whatever its base type)
const slotName = (it) => (it.rarity === 'mythic' ? 'Mythic' : it.type);
const pageItem = (ctx) => { const [k, v] = String(ctx.page.ref || '').split(/:(.*)/); return k === 'item' ? data().itemByName[String(v).toLowerCase()] : null; };

function dropOdds(depth) {
  const Dr = data().drops; const A = Dr.anchors; const d = Math.max(1, depth);
  let w;
  if (d <= A[0].depth) w = Object.assign({}, A[0]);
  else if (d >= A[A.length - 1].depth) w = Object.assign({}, A[A.length - 1]);
  else for (let i = 0; i < A.length - 1; i++) if (d >= A[i].depth && d <= A[i + 1].depth) { const t = (d - A[i].depth) / (A[i + 1].depth - A[i].depth); w = {}; ['rare', 'epic', 'legendary', 'mythic'].forEach((k) => { w[k] = A[i][k] + (A[i + 1][k] - A[i][k]) * t; }); break; }
  w.common = Math.max(Dr.commonFloor, 100 - w.rare - w.epic - w.legendary - w.mythic);
  const tot = w.common + w.rare + w.epic + w.legendary + w.mythic;
  const p = {}; ['common', 'rare', 'epic', 'legendary', 'mythic'].forEach((k) => { p[k] = w[k] / tot * 100; });
  if (depth < Dr.legendaryMinDepth) { p.epic += p.legendary; p.legendary = 0; }
  if (depth < Dr.mythicMinDepth) { p.epic += p.mythic; p.mythic = 0; }
  return p;
}
function qualityTable(depth) {
  const Dr = data().drops; const F = Dr.qualityFloor;
  const floor = Math.max(F.minPct, Math.min(F.maxPct, depth <= 0 ? F.minPct : Math.round((F.minPct + Math.min(1, depth / F.fullDepth) * (F.maxPct - F.minPct)) * 100) / 100));
  const kept = [];
  Dr.quality.forEach((t) => {
    if (t.maxPct <= floor) return;
    if (t.minPct >= floor) { kept.push(Object.assign({}, t)); return; }
    kept.push(Object.assign({}, t, { minPct: floor, chance: t.chance * (t.maxPct - floor) / Math.max(0.01, t.maxPct - t.minPct) }));
  });
  const tot = kept.reduce((a, t) => a + t.chance, 0) || 1;
  return { floor, by: Object.fromEntries(kept.map((t) => [t.tier, t.chance / tot * 100])) };
}

// ---------- cosmetics drawn like the game ----------
// Ported from the game's PlayerProfileCard (createStyles / card chrome
// components) and RevealBackdrop; numbers and seeds are the game's.
const n1 = (v) => Math.round(v * 100) / 100;
// the game's LCG (Starfall stars, Starlit stars)
const lcg = (seed) => { let s = seed; return () => { s = (s * 1103515245 + 12345) & 2147483647; return s / 2147483647; }; };
// the game's hash noise (BLOODWEB web)
const hash = (x) => { const v = Math.sin(x * 12.9898) * 43758.5453; return v - Math.floor(v) - 0.5; };
function bloodwebPaths(w, h, ox, flip) {
  const cx = ox, cy = -8, R = Math.min(w * 0.62, h * 1.9);
  const ang = Array.from({ length: 8 }, (_, i) => { const a = Math.PI - (i / 7) * (Math.PI / 2) + hash(i + 3) * 0.08; return flip ? Math.PI - a : a; });
  const P = (a, r) => `${n1(cx + Math.cos(a) * r)} ${n1(cy + Math.sin(a) * r)}`;
  const spokes = ang.map((a) => `M${n1(cx)} ${cy} L${P(a, R)}`).join(' ');
  let rings = '';
  for (let r = 14, k = 0; r < R; r *= 1.5, k++) {
    for (let i = 0; i < 7; i++) {
      const r0 = r * (1 + hash(k * 17 + i) * 0.12), r1 = r * (1 + hash(k * 17 + i + 1) * 0.12);
      rings += `M${P(ang[i], r0)} Q${P((ang[i] + ang[i + 1]) / 2, ((r0 + r1) / 2) * 0.84)} ${P(ang[i + 1], r1)} `;
    }
  }
  return { spokes, rings };
}
// the BLOODWEB reveal's web (buildWeb): 13 spokes around the drop, rings
// from 46 px growing x1.42
function bloodwebRevealPaths(w, h, cx, cy) {
  const R = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) * 1.05;
  const ang = Array.from({ length: 13 }, (_, i) => (i / 13) * Math.PI * 2 + hash(i + 1) * 0.22 - Math.PI / 2);
  const P = (a, r) => `${n1(cx + Math.cos(a) * r)} ${n1(cy + Math.sin(a) * r)}`;
  const spokes = ang.map((a) => `M${n1(cx)} ${n1(cy)} L${P(a, R)}`).join(' ');
  let rings = '';
  for (let r = 46, k = 0; r < R; r *= 1.42, k++) {
    for (let i = 0; i < 13; i++) {
      const j = (i + 1) % 13, a0 = ang[i], a1 = ang[j];
      const span = a1 > a0 ? a1 - a0 : a1 + Math.PI * 2 - a0;
      const r0 = r * (1 + hash(k * 31 + i) * 0.1), r1 = r * (1 + hash(k * 31 + j) * 0.1);
      rings += `M${P(a0, r0)} Q${P(a0 + span / 2, ((r0 + r1) / 2) * 0.86)} ${P(a1, r1)} `;
    }
  }
  return { spokes, rings };
}
// the Arena rank cards' settings (ArenaPrestigeCardChrome)
const PRESTIGE = {
  challenger: { haze: 0.19, crest: 0.42, crestLayer: 0.35, innerAccent: true, rings: 2, radial: 8, sigil: 0.36, runes: 2, embers: 6, sparks: 3, vivid: true },
  grandmaster: { haze: 0.15, crest: 0.32, crestLayer: 0.28, rings: 2, radial: 8, sigil: 0.3, runes: 2, embers: 4, sparks: 2, vivid: true },
  master: { haze: 0.09, crest: 0.22, crestLayer: 0.16, rings: 1, radial: 4, sigil: 0.22, runes: 1, embers: 2, sparks: 1, vivid: true },
  diamond: { haze: 0.06, crest: 0.14, crestLayer: 0.1, rings: 1, radial: 0, sigil: 0.08, runes: 0, embers: 1, sparks: 0 },
  platinum: { haze: 0.045, crest: 0, rings: 0, radial: 0, sigil: 0, runes: 0, embers: 0, sparks: 0, edge: false },
};
const EMBERS = [['left:18%;bottom:16px'], ['left:42%;bottom:22px'], ['left:62%;bottom:14px'], ['left:28%;top:14px'], ['right:22%;top:18px'], ['right:36%;bottom:20px']];
const SPARKS = ['top:10px;right:72px;width:3px;height:3px', 'bottom:12px;left:48%;width:2px;height:2px', 'top:22px;left:30%;width:2px;height:2px'];
function cardChrome(c, W, H, C) {
  const svg = (inner, defs) => `<svg class="gpc-fx" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${defs ? `<defs>${defs}</defs>` : ''}${inner}</svg>`;
  if (c.id === 'card_style_bloodweb') { const p = bloodwebPaths(W, H, W + 6); return svg(`<path d="${p.spokes}" stroke="${C.BLOODWEB_RED}" stroke-width=".8" fill="none" opacity=".45"/><path d="${p.rings}" stroke="${C.BLOODWEB_RED}" stroke-width=".7" fill="none" opacity=".34"/>`); }
  if (c.id === 'card_style_starlit') {
    const rnd = lcg(23063);
    const stars = Array.from({ length: 26 }, (_, i) => { const b = rnd(); const x = rnd(); const y = rnd(); const size = b > 0.82 ? 2 : 1 + rnd() * 0.6; const o = b > 0.82 ? 0.8 : 0.28 + rnd() * 0.35; return { x, y, size, o: o * (i % 3 === 0 ? 1 : 0.68) }; });
    return svg(stars.map((s) => `<circle cx="${n1(s.x * W + s.size / 2)}" cy="${n1(s.y * H + s.size / 2)}" r="${n1(s.size / 2)}" fill="#E0E7FF" opacity="${n1(s.o)}"/>`).join(''));
  }
  if (c.id === 'card_style_onyx') {
    const cx = W * 0.8, cy = H * 0.46, r = Math.min(H * 0.36, 22), halo = Math.min(H * 0.95, 58), orb = r * 1.7;
    return svg(`<g opacity=".78"><circle cx="${cx}" cy="${cy}" r="${halo}" fill="url(#onyxHalo)"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.ONYX_GLACIER}" opacity=".55"/><circle cx="${cx + 0.6}" cy="${cy + 0.6}" r="${r}" fill="${C.ONYX_WHITE}" opacity=".18"/><circle cx="${cx - 2.2}" cy="${cy - 1.6}" r="${n1(r * 0.97)}" fill="${C.ONYX_BLACK}"/></g><circle cx="${cx}" cy="${cy}" r="${n1(r * 1.28)}" stroke="${C.ONYX_WHITE}" stroke-width=".5" fill="none" opacity=".14"/><circle cx="${cx}" cy="${cy}" r="${n1(orb - 1)}" stroke="${C.ONYX_WHITE}" stroke-dasharray="1 6" fill="none" opacity=".22"/><circle cx="${n1(cx + orb * Math.cos(-0.9))}" cy="${n1(cy + orb * Math.sin(-0.9))}" r="1.4" fill="${C.ONYX_LILAC}" opacity=".85"/>`
      + `<rect x="${W * 0.34}" y="-40" width="22" height="${H + 80}" fill="rgba(255,255,255,.045)" transform="rotate(22 ${W * 0.34 + 11} ${H / 2})"/><rect x="${W * 0.62}" y="${H * 0.2}" width="1.5" height="1.5" rx="1" fill="#fff"/><rect x="${W * 0.93}" y="${H * 0.78}" width="1.5" height="1.5" rx="1" fill="${C.ONYX_GLACIER}"/><rect x="${W * 0.7}" y="${H * 0.82}" width="1.5" height="1.5" rx="1" fill="${C.ONYX_LILAC}" opacity=".35"/>`,
    `<radialGradient id="onyxHalo"><stop offset="0%" stop-color="${C.ONYX_GLACIER}" stop-opacity=".22"/><stop offset="45%" stop-color="${C.ONYX_GLACIER}" stop-opacity=".07"/><stop offset="100%" stop-color="${C.ONYX_GLACIER}" stop-opacity="0"/></radialGradient>`);
  }
  if (c.id === 'card_style_synthwave') {
    const hz = H * 0.64, cx = W * 0.8, r = Math.min(H * 0.46, 30);
    const stripes = [0.28, 0.46, 0.62, 0.78, 0.92].map((f, i) => `<rect x="${cx - r}" y="${n1(hz - r + r * f)}" width="${2 * r}" height="${n1(1 + 0.7 * i)}" fill="${C.SYNTH_CARD}"/>`).join('');
    const grid = Array.from({ length: 13 }, (_, k) => { const i = k - 6; return `<line x1="${n1(cx + i * 1.5)}" y1="${n1(hz)}" x2="${n1(cx + i * 0.2 * W)}" y2="${H}" stroke="${i % 2 === 0 ? C.SYNTH_PINK : C.SYNTH_VIOLET}" stroke-width=".5" opacity=".55"/>`; }).join('')
      + [0.08, 0.2, 0.38, 0.62, 0.9].map((t) => `<line x1="0" y1="${n1(hz + (H - hz) * t)}" x2="${W}" y2="${n1(hz + (H - hz) * t)}" stroke="${C.SYNTH_PINK}" stroke-width=".5" opacity=".35"/>`).join('');
    return svg(`<rect width="${W}" height="${H}" fill="url(#synthSky)"/><circle cx="${cx}" cy="${n1(hz - r * 0.3)}" r="${2 * r}" fill="url(#synthSunGlow)" opacity=".78"/><g clip-path="url(#synthAbove)"><g clip-path="url(#synthDisc)"><rect x="${cx - r}" y="${hz - r}" width="${2 * r}" height="${r}" fill="url(#synthSun)"/>${stripes}</g></g><g clip-path="url(#synthBelow)">${grid}</g><line x1="0" y1="${hz}" x2="${W}" y2="${hz}" stroke="${C.SYNTH_PINK}" opacity=".9"/><line x1="0" y1="${hz + 1.5}" x2="${W}" y2="${hz + 1.5}" stroke="${C.SYNTH_CYAN}" stroke-width=".5" opacity=".6"/><rect x="${W * 0.58}" y="${H * 0.14}" width="1.5" height="1.5" fill="#fff"/><rect x="${W * 0.68}" y="${H * 0.3}" width="1.5" height="1.5" fill="#fff" opacity=".5"/><rect x="${W * 0.94}" y="${H * 0.12}" width="1.5" height="1.5" fill="${C.SYNTH_CYAN}" opacity=".7"/>`,
      `<linearGradient id="synthSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.SYNTH_VIOLET}" stop-opacity="0"/><stop offset=".64" stop-color="${C.SYNTH_PINK}" stop-opacity=".16"/><stop offset=".64" stop-color="${C.SYNTH_VIOLET}" stop-opacity=".1"/><stop offset="1" stop-color="${C.SYNTH_VIOLET}" stop-opacity="0"/></linearGradient><linearGradient id="synthSun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.SYNTH_SUN}"/><stop offset="1" stop-color="${C.SYNTH_PINK}"/></linearGradient><radialGradient id="synthSunGlow"><stop offset="0%" stop-color="${C.SYNTH_PINK}" stop-opacity=".3"/><stop offset="60%" stop-color="${C.SYNTH_PINK}" stop-opacity=".08"/><stop offset="100%" stop-color="${C.SYNTH_PINK}" stop-opacity="0"/></radialGradient><clipPath id="synthAbove"><rect width="${W}" height="${hz}"/></clipPath><clipPath id="synthDisc"><circle cx="${cx}" cy="${hz}" r="${r}"/></clipPath><clipPath id="synthBelow"><rect y="${hz}" width="${W}" height="${H - hz}"/></clipPath>`);
  }
  // The Descent (DescentCardChrome, 1.0.10.78): a rift down the card at 62%
  // of its width - the core bloom, the rift, its black seam and the hairline
  // cracks either side, the flare and surge on it, embers and motes, the
  // broken frame with its corner marks and ticks. Drawn still, each glow at
  // the middle of its pulse.
  if (c.id === 'card_style_descent') {
    const D = data().cosmetics.descent || {}, V = D.DESCENT_VIOLET || '#6B21A8', UV = D.DESCENT_ULTRAVIOLET || '#7C3AED', MG = D.DESCENT_MAGENTA || '#D946EF', CY = D.DESCENT_CYAN || '#22D3EE';
    const cx = W * 0.62, pt = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${n1(cx + x)} ${n1(y)}`).join(' ');
    const rift = pt([[-1.2, -2], [0.8, 0.12 * H], [-2.4, 0.22 * H], [1.6, 0.34 * H], [-0.4, 0.46 * H], [2.8, 0.58 * H], [-1.8, 0.7 * H], [0.6, 0.82 * H], [-2.2, H + 2], [3.4, H + 2], [1.8, 0.82 * H], [4.2, 0.7 * H], [0.2, 0.58 * H], [3.6, 0.46 * H], [1.2, 0.34 * H], [4.8, 0.22 * H], [2.2, 0.12 * H], [3.6, -2]]) + ' Z';
    const seam = pt([[0.4, -2], [1.2, 0.2 * H], [-0.6, 0.4 * H], [1.4, 0.6 * H], [-0.2, 0.8 * H], [0.8, H + 2], [1.6, H + 2], [0.6, 0.8 * H], [2.2, 0.6 * H], [0.4, 0.4 * H], [2, 0.2 * H], [1.4, -2]]) + ' Z';
    const hairL = pt([[-5, 0.18 * H], [-2.2, 0.28 * H], [-6, 0.4 * H], [-1.5, 0.55 * H]]), hairR = pt([[5.5, 0.25 * H], [3, 0.38 * H], [7, 0.5 * H], [2.5, 0.68 * H]]);
    const dot = (x, y, r, col, o) => `<circle cx="${n1(cx + x)}" cy="${n1(y * H)}" r="${r * 3}" fill="${col}" opacity="${n1(o * 0.18)}"/><circle cx="${n1(cx + x)}" cy="${n1(y * H)}" r="${r}" fill="${col}" opacity="${o}"/>`;
    const sparks = [[4, 0.28, 0.75, CY], [-2, 0.48, 0.75, MG], [8, 0.62, 0.75, CY], [2, 0.38, 0.5, UV], [-6, 0.72, 0.75, CY], [5, 0.55, 0.75, MG]].map(([x, y, r, col]) => dot(x, y, r, col, 0.7)).join('')
      + [[-4, 0.58, 1.25, CY], [4, 0.44, 1.25, MG]].map(([x, y, r, col]) => dot(x, y, r, col, 0.5)).join('');
    const surgeH = Math.max(18, H * 0.18), surgeY = H * 0.35;
    const line = 'rgba(180,170,160,0.28)', hot = 'rgba(217,70,239,0.55)';
    const frame = [[0.04 * W, 2.25, 0.28 * W, 0, line], [0.74 * W, 2.25, 0.22 * W, 0, hot], [0.06 * W, H - 2.25, 0.24 * W, 0, line], [0.62 * W, H - 2.25, 0.3 * W, 0, hot],
      [2.25, 0.08 * H, 0, 0.28 * H, line], [2.25, 0.68 * H, 0, 0.22 * H, line], [W - 2.25, 0.06 * H, 0, 0.2 * H, hot], [W - 2.25, 0.62 * H, 0, 0.26 * H, hot]]
      .map(([x, y, w, h, col]) => `<line x1="${n1(x)}" y1="${n1(y)}" x2="${n1(x + w)}" y2="${n1(y + h)}" stroke="${col}" stroke-width=".5" opacity=".65"/>`).join('');
    const marks = `<rect x="5" y="5" width="4" height="4" fill="none" stroke="${line}" stroke-width=".5"/><rect x="${W - 9}" y="5" width="4" height="4" fill="none" stroke="${UV}" stroke-width=".5"/><rect x="5" y="${H - 9}" width="4" height="4" fill="none" stroke="${line}" stroke-width=".5"/>`
      + `<rect x="${W - 9}" y="${H - 9}" width="3" height="3" fill="none" stroke="${MG}" stroke-width=".5" transform="rotate(45 ${W - 7.5} ${H - 7.5})"/>`
      + [[0.22, 5, MG], [0.52, 5, MG], [0.72, 4, CY]].map(([y, w, col]) => `<line x1="${W - 1 - w}" y1="${n1(y * H)}" x2="${W - 1}" y2="${n1(y * H)}" stroke="${col}" stroke-width=".5"/>`).join('');
    return svg(`<rect width="${W}" height="${H}" fill="rgba(88,28,135,0.08)"/><g opacity=".55"><path d="${rift}" fill="url(#dcBloom)" opacity=".95"/><ellipse cx="${n1(cx)}" cy="${n1(H * 0.48)}" rx="${n1(W * 0.26)}" ry="${n1(H * 0.78)}" fill="url(#dcBloom)" opacity=".35"/></g>`
      + `<path d="${rift}" fill="url(#dcRift)" opacity=".55"/><path d="${seam}" fill="#000" opacity=".72"/><path d="${hairL}" stroke="${CY}" stroke-width=".5" fill="none" opacity=".28"/><path d="${hairR}" stroke="${MG}" stroke-width=".45" fill="none" opacity=".22"/>`
      + `<circle cx="${n1(cx)}" cy="${n1(H * 0.38 + 28)}" r="28" fill="url(#dcFlare)" opacity=".3"/>`
      + `<rect x="${n1(cx - 4.5)}" y="${n1(surgeY)}" width="12" height="${n1(surgeH)}" rx="6" fill="url(#dcSurge)" opacity=".45"/><rect x="${n1(cx - 0.5)}" y="${n1(surgeY + 2)}" width="4" height="${n1(surgeH - 4)}" rx="2" fill="${CY}" opacity=".3"/>`
      + `<g opacity=".5"><path d="${rift}" fill="none" stroke="${CY}" stroke-width=".7" opacity=".55"/><path d="${rift}" fill="none" stroke="${MG}" stroke-width=".35" opacity=".35"/></g>${sparks}<g opacity=".7">${frame}${marks}</g>`
      + `<text x="${W - 14}" y="${H - 8}" text-anchor="end" font-family="'Audiowide',sans-serif" font-size="6.5" letter-spacing="1.6" fill="${CY}" opacity=".37">THE DESCENT · LV. 40</text>`,
    `<radialGradient id="dcBloom" cx="${n1(cx)}" cy="${n1(H * 0.48)}" r="${n1(W * 0.26)}" gradientUnits="userSpaceOnUse" gradientTransform="translate(${n1(cx)} ${n1(H * 0.48)}) scale(1 ${n1(0.78 * H / (0.26 * W))}) translate(${n1(-cx)} ${n1(-H * 0.48)})"><stop offset="0%" stop-color="${MG}" stop-opacity=".42"/><stop offset="30%" stop-color="${UV}" stop-opacity=".22"/><stop offset="65%" stop-color="${V}" stop-opacity=".08"/><stop offset="100%" stop-color="#000" stop-opacity="0"/></radialGradient>`
      + `<linearGradient id="dcRift" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${CY}" stop-opacity=".65"/><stop offset="35%" stop-color="${MG}" stop-opacity=".9"/><stop offset="65%" stop-color="${UV}" stop-opacity=".75"/><stop offset="100%" stop-color="${CY}" stop-opacity=".5"/></linearGradient>`
      + `<radialGradient id="dcFlare"><stop offset="0%" stop-color="rgba(217,70,239,0.35)"/><stop offset="55%" stop-color="${MG}" stop-opacity=".12"/><stop offset="100%" stop-color="${MG}" stop-opacity="0"/></radialGradient>`
      + `<linearGradient id="dcSurge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${CY}" stop-opacity="0"/><stop offset=".5" stop-color="${CY}" stop-opacity=".6"/><stop offset="1" stop-color="${CY}" stop-opacity="0"/></linearGradient>`);
  }
  // Season board cards (DungeonRankCardChrome / DepthRankCardChrome, 1.0.10.78):
  // each placing's settings and palette from the game, drawn still (the game
  // animates the torches, embers, ripples and motes).
  const SC = data().cosmetics.seasonCards;
  const scKind = SC && ['dungeon', 'depth'].find((k) => SC[k] && Object.values(SC[k].ids || {}).includes(c.id));
  if (scKind) {
    const K = SC[scKind], place = Object.entries(K.ids).find(([, v]) => v === c.id)[0];
    const p = K.palettes[place], cf = K.configs[place];
    const lines = (arr, f) => arr.map(f).join('');
    let s = '', defs = '';
    if (scKind === 'dungeon') {
      // the gate: an arch on the right with a stone surround, a brick wall
      // from 30% of the width, rays from the gate, a portcullis raised by
      // `raise`, torches either side and a keystone gem
      const half = Math.min(30, H * 0.27), sur = half + 8, cx = W - Math.max(66, H * 0.62), archTop = H * 0.1, springY = archTop + half, wallX = W * 0.3, portalY = H * 0.78;
      const arch = (r, sweep) => `M ${n1(cx - r)} ${H} L ${n1(cx - r)} ${n1(springY)} A ${n1(r)} ${n1(r)} 0 0 ${sweep} ${n1(cx + r)} ${n1(springY)} L ${n1(cx + r)} ${H}`;
      defs += `<radialGradient id="dgw-${place}" gradientUnits="userSpaceOnUse" cx="${n1(cx)}" cy="${n1(portalY)}" r="${n1(W * 0.5)}"><stop offset="0%" stop-color="${p.primary}" stop-opacity="${cf.wallGlow}"/><stop offset="100%" stop-color="${p.primary}" stop-opacity="0"/></radialGradient>`
        + `<radialGradient id="dgp-${place}" gradientUnits="userSpaceOnUse" cx="${n1(cx)}" cy="${n1(portalY)}" r="${n1(half * 1.4)}"><stop offset="0%" stop-color="${p.bright}" stop-opacity="${cf.portal}"/><stop offset="50%" stop-color="${p.primary}" stop-opacity="${n1(cf.portal * 0.5)}"/><stop offset="100%" stop-color="${p.primary}" stop-opacity="0"/></radialGradient>`
        + `<radialGradient id="dgt-${place}" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${p.bright}" stop-opacity=".35"/><stop offset="100%" stop-color="${p.primary}" stop-opacity="0"/></radialGradient>`;
      if (cf.wallGlow) s += `<rect x="0" y="0" width="${W}" height="${H}" fill="url(#dgw-${place})"/>`;
      // bricks: courses every 13, joints every 30 (half a brick on odd courses), fading in from the wall's edge
      for (let y = 13; y < H; y += 13) s += `<line x1="${n1(wallX)}" y1="${y}" x2="${W}" y2="${y}" stroke="${p.primary}" stroke-opacity="${n1(cf.brick)}" stroke-width=".6"/>`;
      for (let i = 0; i * 13 < H; i++) for (let x = wallX + (i % 2 ? 15 : 0); x < W; x += 30) {
        if (Math.abs(x - cx) < sur && i * 13 > archTop) continue;
        s += `<line x1="${n1(x)}" y1="${i * 13}" x2="${n1(x)}" y2="${Math.min(H, (i + 1) * 13)}" stroke="${p.primary}" stroke-opacity="${n1(cf.brick * (x - wallX) / (W - wallX))}" stroke-width=".6"/>`;
      }
      for (let i = 0; i < cf.rayCount; i++) {
        const a = Math.PI + (Math.PI * (i + 0.5)) / cf.rayCount, r = W * 0.5;
        s += `<line x1="${n1(cx)}" y1="${n1(springY)}" x2="${n1(cx + Math.cos(a) * r)}" y2="${n1(springY + Math.sin(a) * r)}" stroke="${p.bright}" stroke-opacity="${cf.rayOpacity}" stroke-width="1.2"/>`;
      }
      s += `<path d="${arch(sur, 1)} Z" fill="#000000" fill-opacity=".35"/><path d="${arch(half, 1)} Z" fill="#000000" fill-opacity=".6"/>`;
      if (cf.portal) s += `<path d="${arch(half, 1)} Z" fill="url(#dgp-${place})"/>`;
      // the portcullis, raised by `raise`
      const barEnd = H - (H - springY) * cf.raise;
      for (let x = cx - half + 5; x < cx + half - 2; x += 8) s += `<line x1="${n1(x)}" y1="${n1(springY - Math.sqrt(Math.max(0, half * half - (x - cx) ** 2)))}" x2="${n1(x)}" y2="${n1(barEnd)}" stroke="${p.muted}" stroke-opacity=".55" stroke-width="1"/>`;
      for (const y of [barEnd - 10, barEnd - 24]) if (y > springY - 4) s += `<line x1="${n1(cx - half)}" y1="${n1(y)}" x2="${n1(cx + half)}" y2="${n1(y)}" stroke="${p.muted}" stroke-opacity=".5" stroke-width=".8"/>`;
      // the stone surround: the arch's outline and its voussoirs
      s += `<path d="${arch(sur, 1)}" fill="none" stroke="${p.primary}" stroke-opacity="${cf.gate}" stroke-width="1"/><path d="${arch(half, 1)}" fill="none" stroke="${p.primary}" stroke-opacity="${n1(cf.gate * 0.8)}" stroke-width=".8"/>`;
      for (let i = 1; i < 7; i++) { const a = Math.PI + (Math.PI * i) / 7; s += `<line x1="${n1(cx + Math.cos(a) * half)}" y1="${n1(springY + Math.sin(a) * half)}" x2="${n1(cx + Math.cos(a) * sur)}" y2="${n1(springY + Math.sin(a) * sur)}" stroke="${p.primary}" stroke-opacity="${n1(cf.gate * 0.7)}" stroke-width=".7"/>`; }
      if (cf.gem) s += `<path d="M ${n1(cx)} ${n1(archTop - 5)} L ${n1(cx + 4)} ${n1(archTop)} L ${n1(cx)} ${n1(archTop + 5)} L ${n1(cx - 4)} ${n1(archTop)} Z" fill="${p.bright}" stroke="${p.primary}" stroke-opacity=".7" stroke-width=".6"/>`;
      if (cf.torches) for (const sx of [-1, 1]) {
        const tx = cx + sx * (sur + 10), ty = springY + 8;
        s += `<circle cx="${n1(tx)}" cy="${n1(ty)}" r="11" fill="url(#dgt-${place})" opacity="${n1(Math.min(1, cf.torchGlow * 3))}"/>`
          + `<line x1="${n1(tx)}" y1="${n1(ty + 2)}" x2="${n1(tx)}" y2="${n1(ty + 10)}" stroke="${p.muted}" stroke-width="1.6"/>`
          + `<path d="M ${n1(tx)} ${n1(ty - 6)} Q ${n1(tx + 3)} ${n1(ty - 1)} ${n1(tx)} ${n1(ty + 2)} Q ${n1(tx - 3)} ${n1(ty - 1)} ${n1(tx)} ${n1(ty - 6)} Z" fill="${p.bright}"/>`;
      }
      const rnd = lcg(5311 + cf.emberCount);
      for (let i = 0; i < cf.emberCount; i++) s += `<circle cx="${n1(cx + (rnd() - 0.5) * half * 2.6)}" cy="${n1(H * (0.35 + rnd() * 0.55))}" r="${n1(0.7 + rnd() * 0.9)}" fill="${p.bright}" opacity="${n1(0.45 + rnd() * 0.45)}"/>`;
    } else {
      // the shaft: rings narrowing into the deep (rx 28 x (1 - 0.86 t^0.85),
      // ry 0.4 rx), its walls, rock strata on the left, light beams from the
      // top, the glowing floor and jagged rock above and below
      const px = W - Math.max(78, H * 0.7), py = H * 0.5, drop = H * 0.36, R0 = 28;
      const rings = Array.from({ length: cf.ringCount }, (_, i) => { const t = cf.ringCount > 1 ? i / (cf.ringCount - 1) : 0, k = Math.pow(t, 0.85), rx = R0 * (1 - 0.86 * k); return { t, rx, ry: rx * 0.4, cy: py + k * drop }; });
      const r0 = rings[0], fl = rings[rings.length - 1];
      defs += `<radialGradient id="dph-${place}" gradientUnits="userSpaceOnUse" cx="${n1(px)}" cy="${n1(py)}" r="${n1(W * 0.55)}"><stop offset="0%" stop-color="${p.primary}" stop-opacity="${cf.haze}"/><stop offset="100%" stop-color="${p.primary}" stop-opacity="0"/></radialGradient>`
        + `<radialGradient id="dpc-${place}" gradientUnits="userSpaceOnUse" cx="${n1(px)}" cy="${n1(fl.cy)}" r="${n1(R0 * 0.9)}"><stop offset="0%" stop-color="${p.bright}" stop-opacity="${cf.core}"/><stop offset="45%" stop-color="${p.primary}" stop-opacity="${n1(cf.core * 0.45)}"/><stop offset="100%" stop-color="${p.primary}" stop-opacity="0"/></radialGradient>`;
      if (cf.haze) s += `<rect width="${W}" height="${H}" fill="url(#dph-${place})"/>`;
      [0.3, 0.52, 0.74, 0.9].forEach((v, i) => { const y = H * v, d = (i % 2 ? -1 : 1) * (2 + i); s += `<path d="M 0 ${n1(y)} Q ${n1(W * 0.15)} ${n1(y - d)} ${n1(W * 0.3)} ${n1(y)} T ${n1(W * 0.6)} ${n1(y + d)}" fill="none" stroke="${p.muted}" stroke-opacity=".22" stroke-width=".7"/>`; });
      [-0.5, 0.12, 0.6].slice(0, cf.beamCount).forEach((v) => { const x = px + v * R0, b = R0 * 0.22; s += `<path d="M ${n1(x - b)} 0 L ${n1(x + b)} 0 L ${n1(px + fl.rx * 0.8)} ${n1(fl.cy)} L ${n1(px - fl.rx * 0.8)} ${n1(fl.cy)} Z" fill="${p.bright}" fill-opacity="${cf.beamOpacity}"/>`; });
      s += `<ellipse cx="${n1(px)}" cy="${n1(fl.cy)}" rx="${n1(R0 * 0.9)}" ry="${n1(R0 * 0.45)}" fill="url(#dpc-${place})"/>`;
      for (const sx of [-1, 1]) s += `<path d="M ${n1(px + sx * r0.rx)} ${n1(r0.cy)} Q ${n1(px + sx * fl.rx * 1.6)} ${n1(fl.cy - drop * 0.2)} ${n1(px + sx * fl.rx)} ${n1(fl.cy)}" fill="none" stroke="${p.primary}" stroke-opacity="${n1(cf.ring * 0.35)}" stroke-width="1"/>`;
      rings.forEach((r) => { s += `<ellipse cx="${n1(px)}" cy="${n1(r.cy)}" rx="${n1(r.rx)}" ry="${n1(r.ry)}" fill="none" stroke="${p.primary}" stroke-opacity="${n1(cf.ring * (1 - r.t * 0.55))}" stroke-width="${r.t === 0 ? 1.2 : 0.8}"/>`; });
      for (let i = 0; i < cf.rippleCount; i++) s += `<ellipse cx="${n1(px)}" cy="${n1(r0.cy)}" rx="${n1(r0.rx * (1.25 + i * 0.3))}" ry="${n1(r0.ry * (1.25 + i * 0.3))}" fill="none" stroke="${p.bright}" stroke-opacity="${n1(0.3 - i * 0.1)}" stroke-width=".7"/>`;
      if (cf.ticks) for (let i = 0; i < 28; i++) { const a = (2 * Math.PI * i) / 28, L = i % 7 === 0 ? 7 : 3; s += `<line x1="${n1(px + Math.cos(a) * r0.rx)}" y1="${n1(r0.cy + Math.sin(a) * r0.ry)}" x2="${n1(px + Math.cos(a) * (r0.rx + L))}" y2="${n1(r0.cy + Math.sin(a) * (r0.ry + L * 0.4))}" stroke="${p.primary}" stroke-opacity="${i % 7 === 0 ? 0.6 : 0.35}" stroke-width=".7"/>`; }
      const rnd = lcg(7919 + cf.moteCount);
      for (let i = 0; i < cf.moteCount; i++) s += `<circle cx="${n1(px + (rnd() - 0.5) * R0 * 1.4)}" cy="${n1(py - 8 + rnd() * (drop + 10))}" r="${n1(0.6 + rnd() * 0.8)}" fill="${p.bright}" opacity="${n1(0.4 + rnd() * 0.5)}"/>`;
      // jagged rock (the game's rockEdge): teeth along the top / bottom edge
      const rock = (top, amt) => { if (!amt) return ''; const r2 = lcg(top ? 401 : 907); let d = `M 0 ${top ? 0 : H}`; for (let x = 0; x <= W; x += 10) d += ` L ${x} ${n1(top ? amt * H * (0.05 + r2() * 0.1) : H - amt * H * (0.05 + r2() * 0.1))}`; return `<path d="${d} L ${W} ${top ? 0 : H} Z" fill="#02040A" fill-opacity=".85"/>`; };
      s += rock(true, cf.spikesTop) + rock(false, cf.spikesBottom);
    }
    // the season sheen (SeasonCardSheen): a light band across the card, here where it starts
    if (cf.sheen) { defs += `<linearGradient id="scs-${scKind}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`; s += `<rect x="${n1(W * 0.3)}" y="-40" width="48" height="${H + 80}" fill="url(#scs-${scKind})" transform="rotate(18 ${n1(W * 0.3 + 24)} ${n1(H / 2)})"/>`; }
    let html = svg(s, defs) + `<i class="gpc-in" style="inset:2px;border-radius:6px;border-color:${cf.vivid ? p.primary : p.dim}"></i>`;
    if (cf.innerAccent) html += `<i class="gpc-in" style="inset:4px;border-radius:5px;border-color:${p.bright}"></i>`;
    return html;
  }
  if (c.tier && PRESTIGE[c.tier]) {
    const t = PRESTIGE[c.tier], p = (data().cosmetics.rankCards.palettes || {})[c.tier]; if (!p) return '';
    const cx = W * 0.78, cy = H * 0.42, gid = 'apg-' + c.tier;
    let s = `<rect width="${W}" height="${H}" fill="${p.glow}" opacity="${t.haze}"/>`;
    // (the crest layer itself pulses between crestGlowMin and crestGlowMax)
    if (t.crest) s += `<circle cx="${cx}" cy="${cy}" r="${Math.min(H * 0.95, 56)}" fill="url(#${gid})" opacity="${t.crestLayer}"/>`;
    if (t.rings) s += `<circle cx="${cx}" cy="${cy}" r="${Math.min(H * 0.7, 40)}" stroke="${p.primary}" stroke-width=".5" fill="none" opacity="${t.sigil}"/>`;
    if (t.rings >= 2) s += `<circle cx="${cx}" cy="${cy}" r="${Math.min(H * 0.46, 26)}" stroke="${p.bright}" stroke-width=".5" fill="none" opacity="${n1(t.sigil * 0.7)}"/>`;
    for (let i = 0; i < t.radial; i++) { const a = (i * 360 / t.radial) * Math.PI / 180, r0 = Math.min(H * 0.5, 28), r1 = Math.min(H * 0.76, 44); s += `<line x1="${n1(cx + Math.cos(a) * r0)}" y1="${n1(cy + Math.sin(a) * r0)}" x2="${n1(cx + Math.cos(a) * r1)}" y2="${n1(cy + Math.sin(a) * r1)}" stroke="${p.primary}" stroke-width=".5" opacity="${n1(t.sigil * 0.55)}"/>`; }
    const defs = t.crest ? `<radialGradient id="${gid}"><stop offset="0%" stop-color="${p.primary}" stop-opacity="${t.crest}"/><stop offset="55%" stop-color="${p.primary}" stop-opacity="${n1(t.crest * 0.35)}"/><stop offset="100%" stop-color="${p.primary}" stop-opacity="0"/></radialGradient>` : '';
    const vivid = t.vivid ? 1 : 0.55;
    let html = svg(s, defs) + `<i class="gpc-in" style="inset:2px;border-radius:6px;border-color:${t.vivid ? p.primary : p.dim}"></i>`;
    if (t.innerAccent) html += `<i class="gpc-in" style="inset:4px;border-radius:5px;border-color:${t.vivid ? p.bright : 'rgba(245,230,163,.28)'}"></i>`;
    if (t.edge !== false) html += `<i class="gpc-tick" style="top:1px;left:42%;background:${p.primary};opacity:${vivid}"></i><i class="gpc-tick" style="bottom:1px;right:38%;background:${p.primary};opacity:${vivid}"></i><i class="gpc-dia" style="left:1px;top:46%;border-color:${p.bright};opacity:${vivid}"></i><i class="gpc-dia" style="right:1px;top:46%;border-color:${p.bright};opacity:${vivid}"></i>`;
    if (t.runes >= 1) html += `<i class="gpc-tick" style="top:14px;right:48px;transform:rotate(90deg);background:${p.bright}"></i>`;
    if (t.runes >= 2) html += `<i class="gpc-tick" style="bottom:16px;left:36px;width:6px;background:${p.bright}"></i>`;
    html += EMBERS.slice(0, t.embers).map((e) => `<i class="gpc-ember" style="${e};background:${p.primary}"></i>`).join('');
    html += SPARKS.slice(0, t.sparks).map((e) => `<i class="gpc-spark" style="${e};background:${p.bright};box-shadow:0 0 5px ${p.primary}"></i>`).join('');
    return html;
  }
  return '';
}
const FONT_CSS = { 'Kode Mono': "'Kode Mono',monospace", Audiowide: "'Audiowide',sans-serif", 'New Rocker': "'New Rocker',serif", 'Chakra Petch': "'Chakra Petch',sans-serif", 'Turret Road': "'Turret Road',sans-serif" };
const PROFILE_FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=New+Rocker&family=Audiowide&family=Chakra+Petch:wght@600;700&family=Turret+Road:wght@700;800&display=swap">';
function profileCard(c) {
  const D = data(), C = D.cosmetics.chrome, RC = D.cosmetics.rankCards;
  const W = 320, H = 118;
  const rank = c.tier ? { label: RC.titles[c.tier], color: RC.palettes[c.tier].primary, lp: RC.lp[c.tier] } : { label: 'Gold II', color: '#FACC15', lp: 64 };
  const wash = c.wash && !c.tier ? `<i class="gpc-wash" style="background:${esc(c.wash)}"></i>` : '';
  return `<div class="gpc" style="--bg:${esc(c.bg)};--bd:${esc(c.border)};--tx:${esc(c.text)};--mu:${esc(c.muted)};--ti:${esc(c.title)};--nm:${esc(c.nameColor || c.text)};--ff:${FONT_CSS[c.font] || FONT_CSS['Kode Mono']};width:${W}px;height:${H}px">${wash}${cardChrome(c, W, H, C)}`
    + `<div class="gpc-row"><div class="gpc-info"><b class="gpc-name">Player</b><span class="gpc-title">${esc(c.label)}</span><span class="gpc-guild"><em>◆</em> [JB] JUST BUILD</span><span class="gpc-build">Frost Lightning</span><span class="gpc-meta">Gear Lvl 1,248</span><span class="gpc-meta">Depth 12,480</span></div>`
    + `<div class="gpc-side"><span class="gpc-lbl">Arena</span><span class="gpc-rank" style="color:${esc(rank.color)}">${esc(rank.label)}</span><span class="gpc-lp">${fmt(rank.lp)} LP</span></div></div></div>`;
}
function revealArt(r) {
  // drawn in phone points (390 x 844), like the game, and scaled down
  const W = 390, H = 844;
  const D = data(); const C = D.cosmetics.chrome;
  const rarity = r.id === 'reveal_radiance' ? 'legendary' : 'rare';
  const rc = D.colors.rarity[rarity];
  const acc = r.accent && !/^reveal_theme_/.test(r.id) ? r.accent : rc;
  const cx = W / 2, cy = H / 2, R = Math.max(W, H) * 0.6, hyp = Math.hypot(W, H);
  let defs = `<radialGradient id="v-${r.id}" cx="50%" cy="50%" r="70%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`;
  let s = `<rect width="${W}" height="${H}" fill="#000"/><rect width="${W}" height="${H}" fill="${r.base}" opacity="${/^reveal_theme_/.test(r.id) ? 1 : 0.94}"/>`;
  const theme = /^reveal_theme_/.test(r.id);
  if (r.id === 'reveal_starfall') {
    const rnd = lcg(16154);
    const stars = Array.from({ length: 48 }, (_, i) => ({ x: rnd(), y: rnd(), r: rnd() > 0.85 ? 1.4 : 0.7, o: 0.25 + rnd() * 0.55, tw: i % 4 === 0 }));
    s += stars.map((t) => `<circle cx="${n1(t.x * W)}" cy="${n1(t.y * H)}" r="${t.tw ? t.r + 0.5 : t.r}" fill="${acc}" opacity="${t.tw ? 0.6 : n1(t.o)}"/>`).join('');
  }
  if (r.id === 'reveal_blueprint') {
    let g = ''; for (let x = (W / 2) % 28; x < W; x += 28) g += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${acc}"/>`; for (let y = (H / 2) % 28; y < H; y += 28) g += `<line x1="0" y1="${y}" x2="${W}" y2="${y}" stroke="${acc}"/>`;
    s += `<g opacity=".13">${g}</g>`;
  }
  if (!theme) s += `<rect width="${W}" height="${H}" fill="url(#v-${r.id})"/>`;
  if (r.id === 'reveal_radiance') {
    const half = Math.PI / 14 / 2.2; let d = '';
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; d += `M${cx} ${cy} L${n1(cx + hyp * Math.cos(a - half))} ${n1(cy + hyp * Math.sin(a - half))} L${n1(cx + hyp * Math.cos(a + half))} ${n1(cy + hyp * Math.sin(a + half))} Z `; }
    defs += `<radialGradient id="rf-${r.id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${hyp}"><stop offset="0" stop-color="${acc}" stop-opacity=".32"/><stop offset=".45" stop-color="${acc}" stop-opacity=".08"/><stop offset="1" stop-color="${acc}" stop-opacity="0"/></radialGradient>`;
    s += `<path d="${d}" fill="url(#rf-${r.id})"/>`;
  } else if (r.id === 'reveal_theme_bloodweb') {
    // (BloodwebWebReveal: a dark-red web and the same web in the drop's
    // colour on top, breathing a little out of step - the beat ring and
    // glitch slices only flash while the card lands)
    const p = bloodwebRevealPaths(W, H, cx, cy);
    s += `<g transform="translate(${cx} ${cy}) scale(1.012) translate(${-cx} ${-cy})"><path d="${p.spokes} ${p.rings}" stroke="${C.BLOODWEB_RED_DARK}" stroke-width="1" fill="none"/></g><path d="${p.spokes}" stroke="${rc}" fill="none" opacity=".45"/><path d="${p.rings}" stroke="${rc}" fill="none" opacity=".33"/>`;
  } else if (r.id === 'reveal_theme_onyx') {
    // (OnyxEclipseReveal: a 150 x 104 emblem above the card - corona r 50,
    // disc r 22, the black moon slid off it, dashed orbit r 35)
    const ex = cx, ey = 166;
    defs += `<radialGradient id="oc-${r.id}"><stop offset="0%" stop-color="${C.ONYX_GLACIER}" stop-opacity=".5"/><stop offset="42%" stop-color="${C.ONYX_GLACIER}" stop-opacity=".16"/><stop offset="100%" stop-color="${C.ONYX_GLACIER}" stop-opacity="0"/></radialGradient><radialGradient id="or-${r.id}"><stop offset="0%" stop-color="${rc}" stop-opacity=".45"/><stop offset="45%" stop-color="${rc}" stop-opacity=".14"/><stop offset="100%" stop-color="${rc}" stop-opacity="0"/></radialGradient>`;
    s += `<circle cx="${ex}" cy="${ey}" r="50" fill="url(#oc-${r.id})" opacity=".55"/><circle cx="${ex}" cy="${ey}" r="50" fill="url(#or-${r.id})" opacity=".4"/><circle cx="${ex}" cy="${ey}" r="35" stroke="#fff" stroke-dasharray="1 6" fill="none" opacity=".35"/><circle cx="${ex}" cy="${ey}" r="22" fill="#D9DCE2"/><circle cx="${ex + 9}" cy="${ey - 7}" r="23" fill="${C.ONYX_BLACK}"/>`;
  } else if (r.id === 'reveal_theme_synthwave') {
    // (SynthwaveSunReveal: a scene 42% of the screen high running past the
    // bottom edge, horizon half way down it, the sun (r = min(24% w, 96))
    // in the drop's colour fading to pink, 19 grid lines below)
    const sceneH = H * 0.42, top0 = H + 46 - sceneH, hz = top0 + sceneH * 0.5, sr = Math.min(W * 0.24, (sceneH * 0.5) / 1.4, 96);
    defs += `<radialGradient id="sg-${r.id}"><stop offset="0%" stop-color="${C.SYNTH_PINK}" stop-opacity=".38"/><stop offset="50%" stop-color="${C.SYNTH_VIOLET}" stop-opacity=".12"/><stop offset="100%" stop-color="${C.SYNTH_VIOLET}" stop-opacity="0"/></radialGradient><linearGradient id="ss-${r.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${rc}"/><stop offset="1" stop-color="${C.SYNTH_PINK}"/></linearGradient><linearGradient id="sf-${r.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.SYNTH_VIOLET}" stop-opacity=".22"/><stop offset="1" stop-color="${C.SYNTH_VIOLET}" stop-opacity="0"/></linearGradient><clipPath id="sc-${r.id}"><rect width="${W}" height="${hz}"/></clipPath><clipPath id="sgr-${r.id}"><rect y="${hz}" width="${W}" height="${H - hz}"/></clipPath>`;
    let grid = ''; for (let k = 0; k < 19; k++) { const i = k - 9; grid += `<line x1="${n1(cx + i * 6)}" y1="${n1(hz)}" x2="${n1(cx + i * W * 0.16)}" y2="${H + 46}" stroke="${i % 2 ? C.SYNTH_VIOLET : C.SYNTH_PINK}" opacity=".7"/>`; }
    [0.07, 0.18, 0.34, 0.56, 0.86].forEach((t) => { const y = hz + (H + 46 - hz) * t; grid += `<line x1="0" y1="${n1(y)}" x2="${W}" y2="${n1(y)}" stroke="${C.SYNTH_PINK}" opacity=".6"/>`; });
    s += `<ellipse cx="${cx}" cy="${n1(hz * 0.98)}" rx="${n1(W * 0.6)}" ry="${n1(sr * 2.4)}" fill="url(#sg-${r.id})"/><g clip-path="url(#sc-${r.id})"><circle cx="${cx}" cy="${n1(hz)}" r="${n1(sr)}" fill="url(#ss-${r.id})"/><rect x="${cx - sr}" y="${n1(hz - sr * 0.2)}" width="${n1(2 * sr)}" height="4" fill="${C.SYNTH_NIGHT}"/></g><g clip-path="url(#sgr-${r.id})"><rect y="${n1(hz)}" width="${W}" height="${n1(H - hz)}" fill="url(#sf-${r.id})"/>${grid}</g><rect y="${n1(hz)}" width="${W}" height="2" fill="${C.SYNTH_PINK}"/><rect y="${n1(hz + 3)}" width="${W}" height="1" fill="${C.SYNTH_CYAN}" opacity=".55"/><circle cx="${W * 0.86}" cy="${H * 0.13}" r="2.4" fill="${C.SYNTH_VIOLET}" opacity=".9"/><circle cx="${W * 0.94}" cy="${H * 0.11}" r="2" fill="${C.SYNTH_VIOLET}" opacity=".7"/>`;
  } else if (!theme) {
    const op = r.id === 'reveal_starfall' || r.id === 'reveal_blueprint' ? 0.16 : 0.34;
    defs += `<radialGradient id="g-${r.id}" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${R}"><stop offset="0" stop-color="${acc}" stop-opacity="${op}"/><stop offset="1" stop-color="${acc}" stop-opacity="0"/></radialGradient>`;
    s += `<rect width="${W}" height="${H}" fill="url(#g-${r.id})" opacity=".9"/>`;
  }
  // the drop's card (ItemRevealCard: ~78% of the width, radius 16)
  const cw = 304, ch = r.id === 'reveal_theme_onyx' ? 372 : 300, top = r.id === 'reveal_theme_onyx' ? 292 : cy - ch / 2;
  defs += `<filter id="cg-${r.id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="8"/></filter>`;
  const label = rarity.toUpperCase(), tx = `font-family="Kode Mono, monospace" text-anchor="middle"`;
  s += `<rect x="${cx - cw / 2}" y="${top}" width="${cw}" height="${ch}" rx="16" fill="${rc}" opacity=".35" filter="url(#cg-${r.id})"/><rect x="${cx - cw / 2}" y="${top}" width="${cw}" height="${ch}" rx="16" fill="#0A0A0A"/><rect x="${cx - cw / 2}" y="${top}" width="${cw}" height="${ch}" rx="16" fill="${rc}" fill-opacity=".08" stroke="${rc}" stroke-opacity=".6" stroke-width="1.5"/>`
    + `<text x="${cx}" y="${top + ch / 2 - 22}" ${tx} font-size="13" font-weight="700" letter-spacing="3" fill="${rc}">${label}</text><text x="${cx}" y="${top + ch / 2 - 3}" ${tx} font-size="11" letter-spacing="3" fill="#7A7A86">GLOVES</text><text x="${cx}" y="${top + ch / 2 + 18}" ${tx} font-size="12" fill="${rc}">★★★★★</text><text x="${cx}" y="${top + ch / 2 + 32}" ${tx} font-size="9" fill="${rc}">96.35% Quality</text>`
    + `<text x="${cx}" y="${top + ch + 90}" ${tx} font-size="9" letter-spacing="2.5" fill="#55555F">TAP ANYWHERE TO CONTINUE</text>`;
  return `<svg class="reveal" viewBox="0 0 ${W} ${H}" width="150" height="${Math.round(150 * H / W)}"><defs>${defs}</defs>${s}</svg>`;
}

// (the map's files: a new ?v= when either changes)
const WM_VERSION = (() => {
  const h = require('crypto').createHash('sha1');
  for (const f of ['worldmap.js', 'worldmap.json']) { try { h.update(fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'wiki', f))); } catch (e) { /* not built */ } }
  return h.digest('hex').slice(0, 10);
})();
const TAGS = {
  // {{image:file.webp|alt text}} - a picture from public/images/wiki/
  image(ctx, arg) {
    const [file, alt] = String(arg).split('|').map((x) => x.trim());
    if (!/^[a-z0-9][a-z0-9._-]*\.(png|gif|webp|jpe?g)$/i.test(file || '')) return `<p class="missing">Image ${esc(file || '')} not found.</p>`;
    return `<figure class="wimg"><img src="/images/wiki/${esc(file)}" alt="${esc(alt || '')}" loading="lazy">${alt ? `<figcaption>${esc(alt)}</figcaption>` : ''}</figure>`;
  },
  effect(ctx) {
    const it = pageItem(ctx); if (!it) return '';
    const P = data().procs;
    return `<p class="lead2">${esc(it.effect.text)}</p>${it.effect.mechanics ? `<h3>Mechanics</h3>${fmtRich(it.effect.mechanics)}` : ''}${it.effect.combat ? `<h3>In combat</h3>${fmtRich(it.effect.combat)}` : ''}${P && it.rarity === 'legendary' ? `<div class="note"><b>Procs:</b> ${esc(P.legendary)} See <a href="${href('Stats')}#Procs">Procs</a>.</div>` : ''}`;
  },
  affixes(ctx) {
    const it = pageItem(ctx); if (!it) return '';
    const D = data();
    return table(['Stat', 'Roll tier', `Value <small>(Depth ${fmt(D.meta.depth)}, ${D.meta.quality}%)</small>`], it.affixes.map((a) => [`<a href="${href(a.stat)}">${esc(a.stat)}</a>`, esc(a.tier), fmt(a.value)]).concat(it.defense ? [[`<a href="${href('Defense')}">Defense</a>`, 'armour', fmt(it.defense)]] : []));
  },
  reforge(ctx) {
    const it = pageItem(ctx); if (!it) return '';
    return `<p>One line can be reforged into any of: ${it.reforgeTo.map((s) => `<a href="${href(s)}">${esc(s)}</a>`).join(', ') || '-'}.</p>`;
  },
  kit(ctx, arg) {
    const D = data();
    const s = D.schools.find((x) => x.id === arg || x.name.toLowerCase() === String(arg).toLowerCase());
    if (!s) return '';
    const list = s.items.map((n) => D.itemByName[n.toLowerCase()]).filter(Boolean);
    return table(['Item', 'Slot', 'Effect'], list.map((it) => [itemLink(it, 30), esc(slotName(it)), esc(it.effect.name)]));
  },
  item(ctx, arg) { const it = data().itemByName[String(arg).toLowerCase()]; return it ? itemLink(it) : `<span class="missing">${esc(arg)}</span>`; },
  stat(ctx, arg) {
    const D = data(); const s = D.stats.find((x) => x.name.toLowerCase() === String(arg).toLowerCase()); if (!s) return '';
    const proc = D.procs && D.procs.mastery[s.name];
    return fmtRich(s.desc) + (proc ? `<h3>How it procs</h3>${fmtRich(proc)}` : '');
  },
  status(ctx, arg) {
    const s = data().statuses.find((x) => x.name.toLowerCase() === String(arg).toLowerCase()); if (!s) return '';
    const users = itemsNaming(s.name).sort((a, b) => (a.rarity === b.rarity ? 0 : a.rarity === 'mythic' ? 1 : -1) || (a.variant ? 1 : 0) - (b.variant ? 1 : 0) || a.name.localeCompare(b.name));
    return fmtRich(s.desc) + (s.details ? fmtRich(s.details) : '')
      + (users.length ? `<h2 id="Items">Items with ${esc(s.name.replace(/\s*\(.*\)\s*$/, ''))} in their effect <small>${users.length}</small></h2>` + table(['Item', 'Slot', 'Effect', 'What it does'], users.map((it) => [itemLink(it, 28), esc(slotName(it)), `<b>${esc(it.effect.name)}</b>${variantTag(it)}`, esc(it.effect.text)])) : '');
  },
  itemlist(ctx, arg) {
    const D = data();
    // (variants under their slot too, tagged; all of them: variantlist)
    const items = arg ? D.items.filter((x) => x.rarity === arg) : D.items;
    return D.slotTypes.map((type) => {
      const list = items.filter((x) => x.type === type);
      if (!list.length) return '';
      const school = (it) => (it.school ? esc(cap(it.school === 'burn' ? 'fire' : it.school)) : '-');
      return `<h3 id="${esc(slugOf(type))}">${esc(type)} <small>${list.length}</small></h3>` + (arg
        ? table(['Item', 'Effect', 'School'], list.map((it) => [itemLink(it, 30) + variantTag(it), esc(it.effect.name), school(it)]))
        : table(['Item', 'Rarity', 'Effect', 'School'], list.map((it) => [itemLink(it, 30) + variantTag(it), esc(cap(it.rarity)), esc(it.effect.name), school(it)])));
    }).join('');
  },
  effectlist(ctx, arg) {
    const list = data().items.filter((x) => x.rarity === (arg || 'legendary'));
    return table(['Effect', 'Item', 'What it does'], list.sort((a, b) => a.effect.name.localeCompare(b.effect.name)).map((it) => [`<b>${esc(it.effect.name)}</b>${variantTag(it)}`, itemLink(it, 28), esc(it.effect.text) + (it.variant ? ` <small>Replaces ${esc(it.variant.baseEffect)} of ${D_link(it.variant.base)}.</small>` : '')]));
  },
  // Ancient / Cursed / Fused / Capstone Legendaries, by family.
  variantlist() {
    const D = data();
    const all = D.items.filter((x) => x.variant);
    return ['ancient', 'cursed', 'fused', 'capstone'].map((f) => {
      const list = all.filter((x) => x.variant.family === f).sort((a, b) => a.name.localeCompare(b.name));
      if (!list.length) return '';
      const v = list[0].variant;
      return `<h3 id="${esc(v.label)}" style="color:${esc(v.color)}"><i class="vicon vicon-${esc(f)}" style="--vc:${esc(v.color)}" aria-hidden="true"></i> ${esc(v.label)} <small>${list.length}</small></h3>`
        + table(['Item', 'Slot', 'Effect', 'Base item', 'What it does'], list.map((it) => [itemLink(it, 28), esc(slotName(it)), `<b>${esc(it.effect.name)}</b>`, D.itemByName[it.variant.base.toLowerCase()] ? itemLink(D.itemByName[it.variant.base.toLowerCase()], 26) : esc(it.variant.base), esc(it.effect.text) + (it.variant.perk ? ` <small>${esc(it.variant.perk.name)} perk: ${esc(it.variant.perk.text)}</small>` : '')]));
    }).join('');
  },
  schoollist() { return table(['School', 'Legendaries', 'Mastery'], data().schools.map((s) => [`<a class="chip" style="--c:${esc(s.color || '#aaa')}" href="${href(s.name + ' school')}">${esc(s.name)}</a>`, String(s.items.length), esc(s.mastery.split('. ')[0] + '.')])); },
  statlist() { return table(['Stat', 'What it does'], data().stats.map((s) => [`<a href="${href(s.name)}">${esc(s.name)}</a>`, esc(s.desc.split('. ')[0] + '.')])); },
  statuslist() { return table(['Status', 'What it does'], data().statuses.map((s) => [`<a href="${href(s.name)}">${esc(s.name)}</a>`, esc(s.desc)])); },
  familylist() { return table(['Family', 'Passive (max)', 'Mastery', 'Pets'], data().families.map((f) => [`<a href="${href(f.name + ' (pet family)')}">${esc(f.name)}</a><br><small>${esc(f.identity || '')}</small>`, `${esc(f.passive)} <b>${esc(f.passiveMax || '')}</b>`, f.mastery ? `<b>${esc(f.mastery.name)}</b>: ${esc(f.mastery.text)}` : '-', f.pets.map((p) => esc(p.name)).join(', ')])); },
  family(ctx, arg) {
    const f = data().families.find((x) => x.id === arg); if (!f) return '';
    return `<p><b>${esc(f.name)}</b> - ${esc(f.identity || '')}.</p><p>Passive: <b>${esc(f.passive)}</b>, up to <b>${esc(f.passiveMax || '')}</b> on a Mythic pet at the top level.</p>${f.mastery ? `<h3>Mastery: ${esc(f.mastery.name)}</h3><p>${esc(f.mastery.text)}</p>` : ''}<h3>Pets</h3>` + (f.pets.some((p) => p.tier) ? table(['Pet', 'Tier'], f.pets.map((p) => [esc(p.name), p.tier ? String(p.tier) : '-'])) : table(['Pet'], f.pets.map((p) => [esc(p.name)])));
  },
  petrules() {
    const r = data().petRules;
    return `<ul><li>Pets level up to <b>${r.maxLevel}</b>; the family passive grows with level and rarity (Common ×${r.rarityEffect.common} … Mythic ×${r.rarityEffect.mythic}).</li><li>From level <b>${r.carryUnlockLevel}</b> a pet of ${esc(r.carryMinRarity)} rarity or better can carry one item; the carried item's effect works at ${Object.entries(r.carryStrength).filter(([, v]) => v).map(([k, v]) => `${esc(cap(k))} ${Math.round(v * 100)}%`).join(', ')} strength.${r.carryBlocked && r.carryBlocked.length ? ` ${esc(r.carryBlocked.join(', ').replace(/, ([^,]*)$/, ' and $1'))} items can't be carried (no effect on a pet).` : ''}</li></ul>`;
  },
  runes() { const R = data().runes; return table(['Rune', 'Role', 'Lv 1 → Lv 10', 'Effect'], R.map((r) => [`<b style="color:${esc(r.color || '#fff')}">${esc(r.name)}</b>`, esc(cap(r.role || '')), esc(r.range || ''), esc(r.text)])); },
  // Every rune's value at every level, then the duplicates per level-up
  // (to reach a level and in total).
  runematrix() {
    const D = data(), R = D.runes.filter((r) => Array.isArray(r.values) && r.values.length);
    if (!R.length) return '';
    const levels = R[0].values.map((_, i) => i + 1);
    const pct = (v) => `${Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
    const values = table(['Rune'].concat(levels.map((l) => `Lv ${l}`)), R.map((r) => [`<b style="color:${esc(r.color || '#fff')}">${esc(r.name)}</b>`].concat(r.values.map(pct))));
    const dupes = (D.dungeonRules && D.dungeonRules.runeDupes) || [];
    if (!dupes.length) return values;
    let total = 0;
    const totals = dupes.map((n) => (total += n));
    const dupeTable = table(['Level'].concat(levels.map((l) => `Lv ${l}`)), [
      ['Duplicates for this level', '-'].concat(dupes.map((n) => fmt(n))),
      ['Duplicates in total', '-'].concat(totals.map((n) => fmt(n))),
    ]);
    return values + dupeTable;
  },
  dungeonrules() {
    const r = data().dungeonRules;
    const st = r.stretch || 1;
    const per = st > 1 ? `(level − 1) ÷ ${st}` : '(level − 1)';
    return `<ul><li>Clearing a level unlocks the next, up to +${fmt(r.maxLevel)}.</li><li>Enemy HP ×${r.levelHp}<sup>${per}</sup> and damage ×${r.levelDamage}<sup>${per}</sup>; abilities (a % of max HP) ×(1 + ${st > 1 ? fmt(Math.round(r.abilityPerLevel / st * 1000) / 1000) : r.abilityPerLevel} × (level − 1)), at most ×${r.abilityMax}.</li>${st > 1 ? `<li>Season 2 stretched the levels ×${st}: one old level is ${st} levels now (old level L = new level ${st}L − ${st - 1}, e.g. old +10 = +${st * 10 - (st - 1)}), so the steps between levels are smaller.</li>` : ''}<li>Elites: HP ×${r.elite.hp}, damage ×${r.elite.dmg}; bosses: HP ×${r.boss.hp}, damage ×${r.boss.dmg}; the final boss another HP ×${r.finalBoss.hp}, damage ×${r.finalBoss.dmg}.</li><li>After each of the first two bosses (Checkpoint): living kits heal ${r.checkpointHeal}% max HP, fallen kits revive at ${r.checkpointRevive}%. A wipe ends the run.</li></ul>`
      + (r.levelTable
        ? table(['Level', 'Old level', 'Enemy HP', 'Enemy damage', 'Ability damage'], r.levelTable.map((x) => [`+${x.level}`, Number.isInteger(x.legacy) ? `+${x.legacy}` : '-', '×' + fmt(Math.round(x.hp * 100) / 100), '×' + fmt(Math.round(x.dmg * 100) / 100), '×' + x.ability.toFixed(2)]))
        : table(['Level', 'Enemy HP', 'Enemy damage', 'Ability damage'], [1, 5, 10, 20, 30, 40].map((l) => [`+${l}`, '×' + fmt(r.levelHp ** (l - 1)), '×' + fmt(r.levelDamage ** (l - 1)), '×' + Math.min(r.abilityMax, 1 + r.abilityPerLevel * (l - 1)).toFixed(2)])));
  },
  dungeonlist() { return `<ul>${data().dungeons.map((d) => `<li><a href="${href(d.name)}">${esc(d.name)}</a> - ${esc(d.description)}</li>`).join('')}</ul>`; },
  dungeon(ctx, arg) {
    const d = data().dungeons.find((x) => x.id === arg); if (!d) return '';
    const T = { trash: 'Trash pack', elite: 'Elite', boss: 'Boss' };
    return '<h2 id="Chambers">Chambers</h2>' + table(['#', 'Type', 'Enemies', 'Reward'], d.chambers.map((c, i) => [String(c.n), esc(i === d.chambers.length - 1 ? 'Final boss' : (T[c.type] || c.type)), esc(c.enemies.map((e) => (e.count > 1 ? e.count + '× ' : '') + e.name).join(', ')) + (c.checkpointAfter ? ' <span class="pill">Checkpoint</span>' : ''), c.reward >= 1 ? 'guaranteed' : pct(c.reward * 100, 0)]))
      + '<h2 id="Enemy_abilities">Enemy abilities</h2>' + table(['Ability', 'Enemy', 'Effect'], d.abilities.map((a) => [`<b>${esc(a.title)}</b>`, esc(a.enemies.join(', ')), esc(a.body)]));
  },
  arena() { return data().arena.map((a) => `<h3>${esc(a.name)}</h3><p>${esc(a.desc)}</p>`).join(''); },
  droprates() {
    const Dr = data().drops;
    return `<p>Rare, Epic, Legendary and Mythic chances move in straight lines between depths 1, 50, 100, 500 and 1,000 (flat after); Common is the rest (at least ${Dr.commonFloor}%). Legendaries drop from depth ${Dr.legendaryMinDepth}, Mythics from depth ${Dr.mythicMinDepth} - before that they drop as Epic.</p>`
      + table(['Depth', 'Common', 'Rare', 'Epic', 'Legendary', 'Mythic'], [1, 10, 20, 50, 100, 200, 500, 1000].map((d) => { const p = dropOdds(d); return [fmt(d) + (d === 1000 ? '+' : ''), pct(p.common), pct(p.rare), pct(p.epic), pct(p.legendary), pct(p.mythic)]; }));
  },
  eggs() { const Dr = data().drops; return `<p>Rolled for every egg type after each won fight at your deepest depth; ${Dr.eggMaxPerType ? `no drop of a type while you hold ${Dr.eggMaxPerType} of it` : 'there is no cap on how many of a type you hold'}. The chances are not published.</p>` + table(['Egg', 'Hatches'], Dr.eggs.map((e) => [esc(e.name), esc(e.hatches) + ' pet'])); },
  qualitytiers() {
    const D = data();
    return table(['Tier', 'Quality', 'Chance', 'In game'], D.drops.quality.map((t) => { const q = D.quality.filter((x) => t.minPct >= x.from).pop() || {}; return [esc(t.tier), `${t.minPct}-${t.maxPct}%`, pct(t.chance * 100), `<span style="color:${esc(q.color || '#ccc')}">${esc(q.stars || '')} ${esc(q.label || '')}</span>`]; }));
  },
  qualityfloor() {
    const D = data(); const F = D.drops.qualityFloor;
    return `<p>floor = min(${F.maxPct}, ${F.minPct} + min(1, depth ÷ ${fmt(F.fullDepth)}) × ${F.maxPct - F.minPct}) %. Tiers below the floor are cut and the rest scaled back to 100%.</p>`
      + table(['Depth', 'Floor'].concat(D.drops.quality.map((t) => esc(t.tier))), [0, 10000, 25000, 50000, 100000].map((d) => { const q = qualityTable(d); return [fmt(d) + (d === 100000 ? '+' : ''), q.floor + '%'].concat(D.drops.quality.map((t) => (q.by[t.tier] ? pct(q.by[t.tier]) : '-'))); }));
  },
  packs() { return table(['Pack', 'Price', 'Rarity boost', 'Depth offset', 'Guarantee', 'Quality floor'], data().packs.map((p) => [esc(p.name), p.shards + ' ◆', '×' + p.boost, `+${p.offMin}-${p.offMax}`, esc(p.guarantee), p.floor ? p.floor + '%' : '-'])); },
  temper() { return '<p>Cost per +1% by rarity; ×1.5 from 80%, ×2 from 90%, ×3 from 95%.</p>' + table(['Rarity', 'Temper per +1%'], data().temper.map(([r, c]) => [esc(r), String(c)])); },
  constants() { return table(['Constant', 'Value'], data().constants.map((c) => [esc(c.name), esc(c.value)])); },
  rules() {
    const r = data().rules; if (!r) return '';
    return `<div class="rules"><div class="eyebrow">${esc(r.eyebrow)}</div><h2>${esc(r.title)}</h2>${r.sections.map((s) => `<h3>${esc(s.title)}</h3><ul>${s.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`).join('')}<p class="rules-foot">${esc(r.footer)}</p></div>`;
  },
  // One school as the base of a build: what it gives, what its effects
  // need and where that comes from, which schools pair with it.
  archetype(ctx, arg) {
    const D = data();
    const a = (D.archetypes || []).find((x) => x.id === arg); if (!a) return '';
    const s = D.schools.find((x) => x.id === a.id) || {};
    const fam = a.family ? D.families.find((f) => f.id === a.family) : null;
    const kit = s.items ? s.items.map((n) => D.itemByName[n.toLowerCase()]).filter((it) => it && it.rarity === 'legendary') : [];
    const chip = (id, name) => { const x = D.schools.find((y) => y.id === id) || {}; return `<a class="chip sm" style="--c:${esc(x.color || '#aaa')}" href="${href(name + ' school')}">${esc(name)}</a>`; };
    return `<ul class="arch">
      ${a.gives.length ? `<li><b>Brings:</b> ${a.gives.map(esc).join(', ')}</li>` : ''}
      <li><b>Kit:</b> ${kit.map((it) => itemLink(it, 24)).join(' ')}</li>
      ${a.needs.length ? `<li><b>Needs:</b><ul>${a.needs.map((n) => `<li><b>${esc(n.need)}</b> for ${n.effects.map(esc).join(', ')} - from ${n.from.map((f) => (D.itemByName[f.toLowerCase()] ? itemLink(D.itemByName[f.toLowerCase()], 20) : esc(f))).join(', ')}</li>`).join('')}</ul></li>` : '<li><b>Needs:</b> nothing outside its own school.</li>'}
      <li><b>Main damage stat:</b> <a href="${href(a.power)}">${esc(a.power)}</a></li>
      ${a.partners.length ? `<li><b>Pairs with:</b> ${a.partners.map((p) => `${chip(p.id, p.name)} <small>(${[p.brings.length ? 'brings ' + p.brings.map(esc).join(', ') : '', p.shares ? 'also rolls ' + esc(p.shares) : ''].filter(Boolean).join('; ')})</small>`).join(' · ')}</li>` : ''}
      ${a.stats.length ? `<li><b>Kit rolls:</b> ${a.stats.map((x) => `<a href="${href(x)}">${esc(x)}</a>`).join(', ')}</li>` : ''}
      ${fam ? `<li><b>Pet family:</b> <a href="${href(fam.name + ' (pet family)')}">${esc(fam.name)}</a> - ${esc(fam.passive)} up to ${esc(fam.passiveMax || '')}</li>` : ''}
    </ul>`;
  },
  archetypes(ctx) {
    const D = data();
    return (D.archetypes || []).map((a) => { const s = D.schools.find((x) => x.id === a.id) || {}; return `<h3 id="${esc(slugOf(a.name))}"><a href="${href(a.name + ' school')}" style="color:${esc(s.color || 'inherit')}">${esc(a.name)}</a></h3>` + TAGS.archetype(ctx, a.id); }).join('');
  },
  // Items: rarities, affix pools, values (build-seed.js itemRules)
  rarities() {
    const D = data(); const R = D.itemRules; if (!R) return '';
    const lines = { common: 'random lines', rare: 'random lines', epic: 'random lines', legendary: 'fixed lines + a unique effect', mythic: 'fixed lines + a Mythic effect, own slot' };
    return table(['Rarity', 'Affixes', 'Lines', 'Power band', 'Drops from'], R.rarities.map((r) => [`<b style="color:${esc(D.colors.rarity[r.id])}">${esc(cap(r.id))}</b>`, String(r.affixes), esc(lines[r.id] || '') + (r.items ? ` (<a href="${href(r.id === 'mythic' ? 'Mythics' : 'Legendaries')}">${r.items} items</a>)` : ''), r.band ? `×${esc(r.band[1])}-×${esc(r.band[2])}` : '-', r.id === 'legendary' ? `Depth ${R.legendaryMinDepth}` : r.id === 'mythic' ? `Depth ${R.mythicMinDepth}` : 'any depth']))
      + (R.rollTiers.length ? `<p class="dim">Every line also rolls a tier: ${R.rollTiers.map((t) => `${esc(t[0])} ${esc(t[1])}`).join(', ')}.</p>` : '');
  },
  affixpools() {
    const D = data(); const R = D.itemRules; if (!R) return '';
    const types = R.pools.map((p) => p.type);
    const stats = [...new Set(R.pools.flatMap((p) => p.stats))];
    const head = ['Affix'].concat(R.pools.map((p) => `<span title="${esc(p.type)}">${slotFrame({ rarity: 'epic', type: p.type }, 30)}</span>`));
    const rows = stats.map((st) => [`<a href="${href(st)}">${esc(st)}</a>`].concat(R.pools.map((p) => (p.stats.includes(st) ? (st === 'Health' && p.armorHealth ? '<b class="yes" title="also a fixed line">✓+</b>' : '<b class="yes">✓</b>') : '<span class="no">·</span>'))));
    return `<div class="tscroll">${table(head, rows, 'pools')}</div><p class="dim">Columns: ${types.map(esc).join(', ')}. ✓+ = in the pool and also a fixed line.</p>`;
  },
  affixvalues() {
    const D = data(); const R = D.itemRules; if (!R) return '';
    const rs = ['common', 'rare', 'epic', 'legendary'];
    return table(['Affix'].concat(rs.map((r) => `<span style="color:${esc(D.colors.rarity[r])}">${esc(cap(r))}</span>`)), R.values.map((v) => [`<a href="${href(v.stat)}">${esc(v.stat)}</a>`].concat(rs.map((r) => fmt(v.values[r])))))
      + '<p class="dim">An Epic\'s random line rolls higher than a Legendary\'s fixed line - the Legendary pays for its unique effect.</p>';
  },
  defense() {
    const D = data(); const R = D.itemRules; if (!R) return '';
    const types = Object.keys(R.defense.common).filter((t) => ['common', 'rare', 'epic', 'legendary'].some((r) => R.defense[r][t]));
    return table(['Rarity'].concat(types.map(esc)), ['common', 'rare', 'epic', 'legendary', 'mythic'].map((r) => [`<span style="color:${esc(D.colors.rarity[r])}">${esc(cap(r))}</span>`].concat(types.map((t) => (R.defense[r][t] ? fmt(R.defense[r][t]) : '-')))));
  },
  prismatic() {
    const pair = (rarity, type) => `<div class="pdemo"><div>${slotFrame({ rarity, type }, 64)}<small>${esc(cap(rarity))}</small></div><div>${slotFrame({ rarity, type }, 64, true)}<small>Prismatic</small></div></div>`;
    return `<div class="pdemos">${pair('legendary', 'Chest')}${pair('mythic', 'Trinket')}</div>`;
  },
  // The whole item card, normal next to Prismatic: a Legendary and a Mythic.
  prismaticcards() {
    const D = data();
    const pick = (name, rarity) => D.itemByName[name.toLowerCase()] || D.items.find((x) => x.rarity === rarity);
    const row = (it) => (it ? `<div class="pcards"><figure>${itemCard(it)}<figcaption>${esc(cap(it.rarity))} - <a href="${href(it.name)}">${esc(it.name)}</a></figcaption></figure><figure>${itemCard(it, true)}<figcaption>Prismatic ${esc(cap(it.rarity))}</figcaption></figure></div>` : '');
    return row(pick('Infernal Chestguard', 'legendary')) + row(pick('Soul Prism', 'mythic'))
      + '<p class="dim">The foil moves with the tilt of the card (here: the mouse, or a slow drift); the game draws it over a galaxy picture, here over a generated one.</p>';
  },
  // ---- Arena ladder ----
  arenaladder() {
    const L = data().ladder;
    const tiers = table(['Rank', 'Divisions', 'LP per division', 'LP after a demotion into it'], L.tiers.map((t) => [`<b class="rk rk-${esc(t.id)}">${esc(t.label)}</b>`, t.divisional ? L.divisions.join(' → ') : 'elite (one rank)', t.divisional ? String(t.lp) : 'no cap - ranked by LP', t.divisional ? String(t.lp - L.demotionBuffer) : '-']));
    const elite = table(['Players in Master+', 'Master', 'Grandmaster', 'Challenger'], L.elite.map((e) => [`${fmt(e.masters)}+`, 'everyone', String(e.grandmaster), String(e.challenger)]));
    return `${tiers}<p>Overflow LP promotes you to the next division; at 0 LP a loss demotes you to the division below with its cap minus ${L.demotionBuffer} LP. Master, Grandmaster and Challenger are elite ranks: how many players hold Grandmaster and Challenger grows with the number of Master+ players:</p>${elite}`;
  },
  arenalp() {
    const L = data().ladder; const P = L.lp;
    return `<ul><li>Everyone starts at <b>${fmt(L.startMmr)} MMR</b> (hidden).</li><li>A win gives <b>${P.winMin}-${P.winMax} LP</b>, about <b>${P.even}</b> against an even opponent; a loss costs ${P.lossMin}-${P.lossMax} LP.</li><li>Beating a higher-rated opponent adds +1 LP per ${P.upsetPerMmr} MMR of difference; against a much weaker opponent the win is worth less:</li></ul>`
      + table(['MMR difference', 'Win LP ×'], P.mmrTiers.map((t, i) => [t.upTo == null ? `over ${fmt(P.mmrTiers[i - 1].upTo)}` : `up to ${fmt(t.upTo)}`, '×' + t.winScale]))
      + `<ul><li>Matchmaking: divisional players meet opponents within <b>${L.match.tierGap} ranks</b>; elite ranks only meet elite ranks. Power ratio between the lineups up to ×${L.match.powerRatio}, relaxed to ×${L.match.relaxedPowerRatio} when no match is found.</li><li>Defending: every defense counts. When someone beats your locked-in lineup you lose LP, when you hold you gain it. There is no daily cap.</li><li>${L.match.queueCooldown} s between searches.</li></ul>`;
  },
  arenafight() {
    const F = data().ladder.fight;
    return `<ul><li>Gear is rescaled to <b>Depth ${fmt(F.depth)}</b>; Quality still matters.</li><li>Health ×${F.hpMult}; Resist capped at <b>${F.resistCap}%</b>.</li><li>A fight lasts at most <b>${F.maxRounds} rounds</b>. Healing and Barriers weaken by ${pct(F.dampenStep * 100)} a round from round ${F.dampenStart} and are gone from round ${F.dampenZero}.</li><li>Thorns reflect ×${F.reflect.reflectMult}, at most ${pct(F.reflect.perStrikeCapMaxHpPct * 100)} of max HP per strike; Barrier absorbs it.</li><li>Every Arena fight gives your pet ${F.petXp} XP.</li></ul>`;
  },
  arenarewards() {
    const L = data().ladder;
    return table(['Final rank', 'Cosmetics', 'Eggs', 'Perfect Reforges'], L.seasonRewards.map((r) => [esc(r.tier), esc(r.cosmetics.join(', ') || '-'), esc(r.eggs.join(', ') || '-'), String(r.perfectReforges || '-')])) + `<p>${esc(L.seasons)}</p>`;
  },
  // ---- Depth ----
  depthpools() { return table(['From depth', 'Unlocks'], data().depth.pools.map((p) => [fmt(p.depth), esc(p.label)])); },
  depthbosses() {
    const B = data().depth.boss;
    return `<ul><li>Every <b>${B.every}</b> depths is a boss checkpoint: HP ×${B.mult.health}, attack ×${B.mult.attack}, defense ×${B.mult.defense}.</li><li>The first clear drops a guaranteed chase item: <b>${Math.round(B.legEarly * 100)}%</b> Legendary / ${Math.round((1 - B.legEarly) * 100)}% Mythic up to depth ${B.lateFrom - 100}, <b>${Math.round(B.legLate * 100)}%</b> / ${Math.round((1 - B.legLate) * 100)}% from depth ${B.lateFrom}.</li><li>${esc(B.hints[2])}</li></ul>`;
  },
  bosstraits() {
    const T = data().depth.traits;
    return `<p>From depth ${T.from} a depth boss can carry one trait. Bring a second school (or physical / crit damage) so one trait can't wall your build.</p>` + table(['Trait', 'Effect', 'Bosses'], T.list.map((t) => [`<b style="color:${esc(t.color)}">${esc(t.name)}</b>`, esc(t.blurb), `<small>${esc(t.bosses.join(', '))}</small>`]));
  },
  depthrewards() { return table(['Depth', 'Milestone', 'Dust', 'Reward'], data().depth.rewards.map((r) => [fmt(r.depth), `<b>${esc(r.label)}</b>`, fmt(r.dust), esc(r.rewards.join(', '))])) + '<p>Claim them in the Loot odds panel of the depth picker. The Dust gift is the base amount.</p>'; },
  // ---- procs ----
  procs() {
    const P = data().procs;
    return P.systems.map((s) => `<p><b>${esc(s.name)}</b> - ${esc(s.desc)} <span class="pill">${esc(s.when)}</span></p>`).join('')
      + `<div class="note">${esc(P.legendary)}</div><h3>Mastery procs</h3>` + table(['Mastery', 'How it procs'], Object.entries(P.mastery).map(([n, t]) => [`<a href="${href(n)}">${esc(n)}</a>`, esc(t)]));
  },
  // ---- Raid ----
  raidabout() {
    const R = data().raid;
    return `<p>${esc(R.texts.about)} ${esc(R.texts.join)}</p><ul><li>Name ${R.name[0]}-${R.name[1]} characters, a description up to ${R.descMax}. ${esc(R.texts.tag)}</li><li>Roles: ${esc(R.roles.join(', '))}. ${esc(R.texts.joinMode)}</li><li>Playstyle tags: ${esc(R.tags.join(', '))}.</li></ul>`;
  },
  raidlevels() {
    const R = data().raid;
    return `<p>Total RAID XP for a level: <b>${R.curve.base} × (level − 1)<sup>${R.curve.exp}</sup></b>.</p>` + table(['Level', 'Total RAID XP'], R.xpAt.map(([l, x]) => [String(l), fmt(x)]));
  },
  raidxp() {
    const R = data().raid;
    return table(['Source', 'RAID XP'], ['common', 'rare', 'epic', 'legendary', 'mythic'].map((r) => [`${cap(r)} drop`, String(R.lootXp[r])]).concat([['Arena series (0 / 1 / 2 / 3 rounds won)', [0, 1, 2, 3].map((w) => R.duelXp[w]).join(' / ')]]));
  },
  raidperks() {
    const R = data().raid; const C = R.perkCats;
    const at = (lvl) => R.perkRows.filter((r) => r[0] <= lvl).pop() || [lvl, 0, 0, 0, 0, 0];
    const cell = (v, i) => (!v ? '-' : i === 0 ? v + '/h' : i === 1 ? '×' + v : '+' + v + '%');
    const head = ['Level'].concat(C.map((c) => esc(c.title)));
    const pick = [2, 3, 4, 5, 10, 15, 20, 30, 40, 50, 60, 80, 100, R.maxPerkLevel];
    return `<ul>${C.map((c) => `<li><b>${esc(c.title)}</b>: ${esc(c.desc)}</li>`).join('')}</ul><p>${esc(R.texts.roadmap)}. ${esc(R.texts.infinite)} Dust Drip piles up for at most ${R.dripMaxHours} hours.</p>`
      + table(head, pick.map((l) => [String(l)].concat(at(l).slice(1).map(cell))))
      + `<details><summary>Every level</summary>${table(head, R.perkRows.map((r) => [String(r[0])].concat(r.slice(1).map(cell))))}</details>`;
  },
  raidgoal() { const G = data().raid.goal; return `<p><b>${esc(G.label)}</b>: ${esc(G.desc)} - ${fmt(G.target)} points. ${esc(G.reward)}</p>`; },
  // ---- Achievements ----
  medals() {
    const M = data().medals;
    const total = M.tracks.reduce((a, t) => a + t.tiers.length, 0); const dust = M.tracks.reduce((a, t) => a + t.tiers.reduce((b, x) => b + x.dust, 0), 0);
    return `<p>${esc(M.subtitle)}. <b>${M.tracks.length}</b> medals, <b>${total}</b> tiers, <b>${fmt(dust)} Dust</b> in total.</p>` + M.categories.map((c) => {
      const list = M.tracks.filter((t) => t.category === c.id); if (!list.length) return '';
      return `<h3 id="${esc(slugOf(c.label))}">${esc(c.label)} <small>${list.length}</small></h3>` + table(['Medal', 'Goal', 'Tiers <small>(goal · name · Dust)</small>'], list.map((t) => [`<b>${esc(t.title)}</b>`, esc(t.desc), `<div class="tiers">${t.tiers.map((x) => `<span>${t.arena ? esc(x.label) : fmt(x.at) + (t.unit ? ` <small>${esc(t.unit)}</small>` : '')}</span><span>${t.arena ? '' : esc(x.label)}</span><b>${fmt(x.dust)}</b>`).join('')}</div>`]));
    }).join('');
  },
  // ---- Dust ----
  dustearn() {
    const D = data().dust; const f = D.duel.factor;
    return table(['Source', 'Dust'], [
      ['Salvage in a Hunt (Common / Rare / Epic / Legendary / Mythic)', ['common', 'rare', 'epic', 'legendary', 'mythic'].map((r) => D.salvage[r]).join(' / ')],
      ['Lost fight in a Hunt', String(D.defeat)],
      ['Arena series', `floor((${D.duel.base} + ${D.duel.per50} per 50 peak depth) × ${[0, 1, 2, 3].map((w) => f[w]).join(' / ')}) for 0 / 1 / 2 / 3 rounds won`],
      ['Pet duplicate (Common … Mythic)', ['common', 'rare', 'epic', 'legendary', 'mythic'].map((r) => D.petDupe[r]).join(' / ')],
      ['Depth milestones', `see <a href="${href('Depth')}#Depth_rewards">Depth</a>`],
      ['Medals', `see <a href="${href('Achievements')}">Achievements</a>`],
    ]);
  },
  dustpacks() { return table(['Pack', 'Dust', ''], data().dust.packs.map((p) => [`<b>${esc(p.name)}</b>`, fmt(p.dust), esc(p.tagline)])); },
  // ---- Hunt ----
  hunt() {
    const H = data().hunt;
    return `<p>${esc(H.what)}</p><h3>Build phase</h3><p>${esc(H.build1)}</p><p>${esc(H.build2)}</p>`
      + `<h3>Formats</h3><ul><li><b>Boss hunt</b> - ${esc(H.boss)}</li><li><b>Community boss</b> - ${esc(H.community)}</li><li><b>Best-damage boss</b> - ${esc(H.best)}</li><li><b>Frontier</b> - ${esc(H.frontier)}</li>${H.rounds ? `<li><b>Rounds</b> - ${esc(H.rounds)}${H.roundsBuild ? ` ${esc(H.roundsBuild)}` : ''}</li>` : ''}<li><b>Hardcore</b> - ${esc(H.hardcore.what)} ${esc(H.hardcore.rules)}</li></ul>`
      + `<h3>Rewards</h3><p>${esc(H.rewards.classic)} ${esc(H.rewards.body2)}</p><p>Brackets: ${esc(H.tiers.join(' · '))}. ${esc(H.rewards.note)}</p><p>${esc(H.rewards.season)}</p><p>${esc(H.rewards.raid)} ${esc(H.raidTiers.join(' · '))}.</p>`
      + `<p>Hardcore ranking: ${esc(H.hardcore.board.replace(/\n/g, ' '))}</p><h3>Leaving</h3><p>${esc(H.leaving)} ${esc(H.autoSalvage)}</p>`;
  },
  // ---- shop ----
  plus() {
    const P = data().shop.plus;
    return `<div class="plusbox"><b>${esc(P.title)}</b><span>${esc(P.tagline)}</span><ul>${P.perks.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div><p>PLUS is a subscription bought through the app store. It can be gifted: ${esc(P.gifts.join(' or '))}.</p>`;
  },
  shopitems() {
    const S = data().shop;
    return table(['Item', 'What you get', 'Price'], S.items.map((i) => [`<b>${esc(i.name)}</b>`, esc(i.what), esc(i.price)]).concat(S.themes.map((t) => [`<b>${esc(t.label)}</b> theme`, `${esc(t.desc)} App theme, ${esc(t.card)} card, ${esc(t.border)} border, ${esc(t.nameColor)} name color, ${esc(t.font)} font${t.corner ? ', ' + esc(t.corner) + ' corner frame' : ''} and its own loot reveal. Free preview: ${esc(S.previewRuns)}`, esc(S.themePrice)])))
      + `<p><small>Prices as the game shows them by default (USD); the store shows your local price.</small></p>`;
  },
  stash() { const S = data().shop.stash; return `<ul><li>${esc(S.intro)}</li><li>${esc(S.plus)}</li><li>${esc(S.groups)}</li><li>${esc(S.over)}</li></ul>`; },
  gifts() { return `<p>Anything in the shop can be sent to another player: ${esc(data().shop.gifts.join(', '))}.</p>`; },
  // ---- cosmetics ----
  cosmeticcards() {
    return PROFILE_FONTS + `<div class="cos-grid cards">${data().cosmetics.cards.map((c) => `<figure class="cos">${profileCard(c)}<figcaption><b>${esc(c.label)}</b>${c.limited ? ' <span class="pill">limited</span>' : ''}<small>${esc(c.source)}</small></figcaption></figure>`).join('')}</div>`;
  },
  cosmeticthemes() {
    return `<div class="cos-grid">${data().cosmetics.themes.map((t) => { const p = t.palette || {}; const ch = t.chrome || {}; return `<figure class="cos"><div class="tmock" style="--bg:${esc(p.background)};--su:${esc(p.surface)};--sb:${esc(p.surfaceBorder)};--tx:${esc(p.textPrimary)};--mu:${esc(p.textMuted)};--cta:${esc(p.cta)};--ctf:${esc(p.ctaForeground || '#000')};--r:${Number(ch.cardRadius || 12) / 2}px"><i class="tm-bar"></i><i class="tm-card"><em></em><em></em></i><i class="tm-cta">FIGHT</i></div><figcaption><b>${esc(t.label)}</b><small>${esc(t.source)}</small></figcaption></figure>`; }).join('')}</div>`;
  },
  cosmeticborders() {
    return `<div class="cos-grid sm">${data().cosmetics.borders.map((b) => `<figure class="cos"><div class="cborder" style="--c:${esc(b.color)};--w:${Number(b.width) || 1}px">JL</div><figcaption><b>${esc(b.label)}</b>${b.limited ? ' <span class="pill">limited</span>' : ''}<small>${esc(b.source)}</small></figcaption></figure>`).join('')}</div>`;
  },
  cosmeticcolors() {
    return `<div class="cos-grid sm">${data().cosmetics.nameColors.map((c) => `<figure class="cos"><div class="ncolor" style="--c:${esc(c.color)}">${esc(c.label)}</div><figcaption><small>${esc(c.source)}</small></figcaption></figure>`).join('')}</div>`;
  },
  cosmeticcorners() {
    const svg = {
      brackets: '<path d="M4 16V4h12M84 16V4H72M4 44v12h12M84 44v12H72"/>',
      doubleBrackets: '<path d="M4 16V4h12M84 16V4H72M4 44v12h12M84 44v12H72M9 16V9h7M79 16V9h-7M9 44v7h7M79 44v7h-7"/>',
      ticks: '<path class="f" d="M3 3h11L3 14zM85 3H74l11 11zM3 57h11L3 46zM85 57H74l11-11z"/>',
      neon: '<path d="M4 20V4h24M60 4h24v16M4 40v16h24M60 56h24V40"/>',
      rivets: '<circle class="f" cx="8" cy="8" r="2.6"/><circle class="f" cx="80" cy="8" r="2.6"/><circle class="f" cx="8" cy="52" r="2.6"/><circle class="f" cx="80" cy="52" r="2.6"/>',
      crosshair: '<path d="M8 2v12M2 8h12M80 2v12M74 8h12M8 46v12M2 52h12M80 46v12M74 52h12"/>',
      arcs: '<path d="M4 18A14 14 0 0 1 18 4M70 4a14 14 0 0 1 14 14M4 42a14 14 0 0 0 14 14M70 56a14 14 0 0 0 14-14"/>',
    };
    return `<div class="cos-grid sm">${data().cosmetics.corners.map((c) => `<figure class="cos"><svg class="corner" viewBox="0 0 88 60">${svg[c.id] || ''}</svg><figcaption><b>${esc(c.label)}</b><small>${esc(c.source)}</small></figcaption></figure>`).join('')}</div>`;
  },
  cosmeticreveals() {
    return `<div class="cos-grid sm">${data().cosmetics.reveals.map((r) => `<figure class="cos">${revealArt(r)}<figcaption><b>${esc(r.label)}</b><small>${esc(r.source)}</small></figcaption></figure>`).join('')}</div>`;
  },
  cosmeticfonts() {
    const fam = { 'Kode Mono': "'Kode Mono',monospace", 'New Rocker': "'New Rocker',serif", 'Chakra Petch': "'Chakra Petch',sans-serif", 'Turret Road': "'Turret Road',sans-serif" };
    return `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=New+Rocker&family=Audiowide&family=Chakra+Petch:wght@600&family=Turret+Road:wght@700&display=swap">` + table(['Font', 'Preview', 'How to get'], data().cosmetics.fonts.map((f) => [`<b>${esc(f.label)}</b>`, `<span style="font-family:${fam[f.label] || 'inherit'};font-size:18px">Just Loot 12,480</span>`, esc(f.source)]));
  },
  cosmetictitles() {
    // (one row per source; a Guardian's trophy titles in one row, the Guardian after each)
    const by = {}; data().cosmetics.titles.forEach((t) => {
      const g = /^Depth Adventure: Gold trophy of (.+) \((\d+) kills\)$/.exec(t.source);
      const k = g ? `Depth Adventure: Gold trophy of a Guardian (${g[2]} kills)` : t.source.replace(/^Arena season reward \(.*\)$/, 'Arena season reward');
      (by[k] = by[k] || []).push(g ? `${t.label} (${g[1]})` : t.label);
    });
    return table(['Source', 'Titles'], Object.entries(by).map(([s, l]) => [esc(s), esc(l.join(', '))])) + `<p>Badges: ${esc(data().cosmetics.badges.map((b) => b.label).join(', '))} (Founders, limited).</p>`;
  },
  dustshop() { const C = data().cosmetics; return `<p>${esc(C.hint)}</p>` + table(['Kind', 'Price'], C.shopKinds.map((k) => [esc(k.label), k.price ? fmt(k.price) + ' Dust' : '-'])); },
  // {{worldmap}} - the interactive Season map (public/wiki/worldmap.js,
  // its data public/wiki/worldmap.json from server/wiki/build-worldmap.js)
  worldmap() {
    return `<div class="wm" id="wm" data-src="/wiki-assets/worldmap.json?v=${WM_VERSION}"><noscript><p class="missing">The map needs JavaScript.</p></noscript></div><script src="/wiki-assets/worldmap.js?v=${WM_VERSION}" defer></script>`;
  },
  mainpage(ctx) {
    const D = data();
    // (Legendaries by slot, then one tile for every Mythic)
    const tile = (link, rarity, type, label, n) => `<a class="tile" href="${link}">${slotFrame({ rarity, type }, 42)}<span>${esc(label)}</span><small>${n} items</small></a>`;
    const tiles = D.slotTypes.map((t) => { const n = D.items.filter((x) => x.type === t && x.rarity === 'legendary').length; return n ? tile(`${href('Legendaries')}#${esc(slugOf(t))}`, 'legendary', t, t, n) : ''; }).join('')
      + tile(href('Mythics'), 'mythic', 'Mythic', 'Mythic', D.items.filter((x) => x.rarity === 'mythic').length);
    const schools = D.schools.map((s) => `<a class="chip" style="--c:${esc(s.color || '#aaa')}" href="${href(s.name + ' school')}">${esc(s.name)}</a>`).join('');
    const runes = D.runes.map((r) => `<a class="rune" href="${href('Runes')}"><img src="/icons/runes/${esc(r.id)}.png" alt=""><span>${esc(r.name)}</span></a>`).join('');
    const recent = (ctx.recent || []).map((r) => `<li><a href="${href(r.title)}">${esc(r.title)}</a> <small>- ${esc(r.summary || 'edited')} · ${esc(r.when)}</small></li>`).join('') || '<li><small>Nothing yet.</small></li>';
    return `<div class="welcome"><div class="wl"><b>Start here</b><span><a href="${href('Getting started')}">Getting started</a> · <a href="${href('Legendaries')}">Legendaries</a> · <a href="${href('Mythics')}">Mythics</a> · <a href="${href('Game Rules')}">Game Rules</a> · <a href="${href('Help:Editing')}">How to edit</a></span><small>Game version ${esc(D.meta.gameVersion || '')}</small></div><div class="stats"><div><b>${D.items.length}</b><span>items</span></div><div><b>${D.schools.length}</b><span>schools</span></div><div><b>${D.families.length}</b><span>pet families</span></div><div><b>${ctx.pageCount || 0}</b><span>pages</span></div></div></div>
    <div class="grid2"><div class="box"><h3>Items by slot</h3><div class="tiles">${tiles}</div></div>
    <div class="col"><div class="box"><h3>Schools</h3><div class="chips">${schools}</div></div><div class="box"><h3>Dungeon runes</h3><div class="runes">${runes}</div></div><div class="box"><h3>Recent changes</h3><ul class="rc">${recent}</ul></div></div></div>
    <div class="grid3"><div class="box"><h3>New players</h3><ul><li><a href="${href('Getting started')}">Getting started</a></li><li><a href="${href('Quality')}">Quality</a></li><li><a href="${href('Stats')}">Stats</a></li><li><a href="${href('Game Rules')}">Game Rules</a></li></ul></div>
    <div class="box"><h3>Reference</h3><ul><li><a href="${href('Legendary effects')}">Legendary effects</a></li><li><a href="${href('Mythics')}">Mythics</a></li><li><a href="${href('Loadouts')}">Loadouts</a> · <a href="${href('Reforge')}">Reforge</a></li><li><a href="${href('Status effects')}">Status effects</a></li><li><a href="${href('Pets')}">Pets</a></li></ul></div>
    <div class="box"><h3>Modes &amp; loot</h3><ul><li><a href="${href('Dungeons')}">Dungeons</a></li><li><a href="${href('Arena')}">Arena</a></li><li><a href="${href('Drop rates')}">Drop rates</a></li><li><a href="${href('Depth')}">Depth</a> · <a href="${href('Depth Adventure')}">Adventure</a></li><li><a href="${href('Raid')}">Raid</a> · <a href="${href('Hunt')}">Hunt</a></li><li><a href="${href('Cosmetics')}">Cosmetics</a> · <a href="${href('Microtransactions')}">Shop</a></li></ul></div></div>`;
  },
};

// ---------- Markdown ----------
function inline(s, ctx) {
  const keep = [];
  const hold = (html) => { keep.push(html); return `\u0000${keep.length - 1}\u0000`; };
  let t = String(s);
  t = t.replace(/\{\{\s*(\w+)(?::([^}]*))?\s*\}\}/g, (m, name, arg) => (TAGS[name] && name === 'item' ? hold(TAGS.item(ctx, (arg || '').trim())) : m));
  t = t.replace(/`([^`]+)`/g, (m, c) => hold(`<code>${esc(c)}</code>`));
  t = t.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (m, target, label) => {
    const hi = target.indexOf('#');
    const tt = (hi < 0 ? target : target.slice(0, hi)).trim();
    const frag = hi < 0 ? '' : '#' + encodeURIComponent(target.slice(hi + 1).trim()).replace(/%3D/g, '=').replace(/%2C/g, ',');
    const exists = !ctx.exists || ctx.exists(slugOf(tt));
    return hold(`<a href="${href(tt)}${frag}"${exists ? '' : ' class="new" title="This page does not exist yet"'}>${esc((label || target).trim())}</a>`);
  });
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (m, label, url) => hold(`<a href="${esc(url)}" rel="nofollow noopener" target="_blank">${esc(label)}</a>`));
  t = esc(t);
  t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  return t.replace(/\u0000(\d+)\u0000/g, (m, i) => keep[Number(i)]);
}

// -> { html, toc: [{ level, id, text }] }
function renderMarkdown(src, ctx) {
  ctx = ctx || {};
  const lines = String(src || '').replace(/\r/g, '').split('\n');
  const out = [], toc = [];
  const ids = new Set();
  let i = 0;
  const idOf = (text) => { let id = slugOf(text.replace(/<[^>]+>/g, '')) || 'section'; let k = id, n = 2; while (ids.has(k)) k = `${id}_${n++}`; ids.add(k); return k; };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) {
      const level = m[1].length === 3 ? 3 : 2; // # / ## -> h2, ### -> h3 (the page title is the h1)
      const text = m[2].trim();
      const id = idOf(text);
      if (level <= 3) toc.push({ level, id, text });
      out.push(`<h${level} id="${esc(id)}">${inline(text, ctx)}</h${level}>`);
      i++; continue;
    }
    if (/^---+\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
    if (/^```/.test(line)) {
      // a formula block: one formula per line
      const f = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) { if (lines[i].trim()) f.push(`<div class="fl">${fxLine(lines[i].trim())}</div>`); i++; }
      i++;
      out.push(`<div class="fx">${f.join('')}</div>`);
      continue;
    }
    if ((m = /^\{\{\s*(\w+)(?::([^}]*))?\s*\}\}\s*$/.exec(line)) && TAGS[m[1]]) {
      try { out.push(TAGS[m[1]](ctx, (m[2] || '').trim())); } catch (e) { out.push(`<p class="missing">{{${esc(m[1])}}} could not be shown.</p>`); }
      i++; continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r)).map(cells);
      const head = body.shift() || [];
      out.push(`<table class="wt"><tr>${head.map((c) => `<th>${inline(c, ctx)}</th>`).join('')}</tr>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c, ctx)}</td>`).join('')}</tr>`).join('')}</table>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, '')); i++; }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map((x) => `<li>${inline(x, ctx)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    if (/^>\s?/.test(line)) {
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, '')); i++; }
      out.push(`<div class="note">${inline(q.join(' '), ctx)}</div>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|---+\s*$|```|\s*\||\s*([-*]|\d+\.)\s+|>)/.test(lines[i]) && !/^\{\{\s*\w+(?::[^}]*)?\s*\}\}\s*$/.test(lines[i])) { para.push(lines[i]); i++; }
    out.push(`<p>${inline(para.join(' '), ctx)}</p>`);
  }
  return { html: out.join('\n'), toc };
}

module.exports = { renderMarkdown, infobox, esc, slugOf, titleOf, href, data, slotFrame };
