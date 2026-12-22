// server/routes/wiki.js
//
// The Just Build Wiki at /wiki: pages rendered on the server
// (server/wiki/render.js), edited in place, every version kept.
//
// Ranks (server/wiki/db.js, wiki_roles):
//   reader  anyone logged in with Discord - suggests a change, which waits
//           for an Editor (Special:Review)
//   editor  publishes at once, creates pages, reverts, reviews suggestions
//   admin   site admins (ADMIN_DISCORD_IDS) and wiki admins - also gives
//           and takes the Editor rank and locks pages
//
//   GET  /wiki/<Page>                  read      ?action=edit|history|diff&rev=
//   GET  /wiki/Special:RecentChanges | AllPages | Search?q= | Editors | Review | Season
//   GET  /wiki/Category:<Name>
//   POST /api/wiki/save | preview | revert | review | roles | rank-request | rank-decision | lock | season

const express = require('express');
const path = require('path');
const { pool } = require('../db');
const { renderMarkdown, infobox, esc, slugOf, titleOf, href, data } = require('../wiki/render');
const { SYSTEM_NAME } = require('../wiki/db');

const pages = express.Router();
const api = express.Router();

const MAX_BODY = 200000;

// ---------- who is this ----------
async function viewer(req) {
  if (req._wikiViewer) return req._wikiViewer;
  const v = { id: req.discordId || null, name: '', role: 'anon' };
  if (v.id) {
    try {
      const { rows } = await pool.query(
        `SELECT u.username, u.display_name, r.role FROM users u LEFT JOIN wiki_roles r ON r.discord_id = u.discord_id WHERE u.discord_id = $1`, [v.id]);
      const u = rows[0] || {};
      v.name = u.display_name || u.username || 'Player';
      v.role = req.isAdmin || u.role === 'admin' ? 'admin' : u.role === 'editor' ? 'editor' : 'reader';
    } catch (e) { v.role = req.isAdmin ? 'admin' : 'reader'; }
  }
  req._wikiViewer = v;
  return v;
}
const canEdit = (v) => v.role === 'editor' || v.role === 'admin';
const ago = (d) => {
  const s = Math.max(0, (Date.now() - new Date(d).getTime()) / 1000);
  if (s < 90) return 'just now';
  if (s < 5400) return Math.round(s / 60) + ' min ago';
  if (s < 129600) return Math.round(s / 3600) + ' h ago';
  if (s < 30 * 86400) return Math.round(s / 86400) + ' days ago';
  return new Date(d).toISOString().slice(0, 10);
};
const roleBadge = (role) => (role === 'admin' ? '<i class="role adm">Admin</i>' : role === 'editor' ? '<i class="role ed">Editor</i>' : '');

// Contents from the finished page: every h2, with the h3s under it
// (headings from {{data}} tags too, so tables of medals, slots ... count);
// a heading without an id gets one.
function withToc(html) {
  const ids = new Set();
  const heads = [];
  const out = html.replace(/<h([23])((?:\s[^>]*)?)>([\s\S]*?)<\/h\1>/g, (all, lv, attrs, inner) => {
    const text = inner.replace(/<small>[\s\S]*?<\/small>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
    let id = (/\sid="([^"]+)"/.exec(attrs) || [])[1];
    if (!id) { const base = text.replace(/\s+/g, '_').replace(/[^\w-]/g, '') || 'section'; id = base; for (let n = 2; ids.has(id); n++) id = `${base}_${n}`; attrs = `${attrs} id="${id}"`; }
    ids.add(id);
    heads.push({ level: +lv, id, text });
    return `<h${lv}${attrs}>${inner}</h${lv}>`;
  });
  if (heads.length < 2) return { html: out, tocHtml: '' };
  let list = '', open = false;
  heads.forEach((h, i) => {
    const li = `<a href="#${esc(h.id)}">${esc(h.text)}</a>`;
    if (h.level === 2 || !heads.slice(0, i).some((x) => x.level === 2)) { if (open) { list += '</ol>'; open = false; } list += (i ? '</li>' : '') + `<li>${li}`; }
    else { if (!open) { list += '<ol>'; open = true; } list += `<li>${li}</li>`; }
  });
  list += (open ? '</ol>' : '') + '</li>';
  return { html: out, tocHtml: `<div class="toc"><b>Contents</b><ol>${list}</ol></div>` };
}
// The wiki's own asset version: a hash of public/wiki, so a change to
// wiki.css / wiki.js gets a new ?v= (the app's assetVersion doesn't
// cover public/wiki) and no cache serves the old file.
const WIKI_DIR = path.join(__dirname, '..', '..', 'public', 'wiki');
const wikiAssetVersion = (() => {
  const h = require('crypto').createHash('sha1');
  try { require('fs').readdirSync(WIKI_DIR).sort().forEach((f) => { h.update(f); h.update(require('fs').readFileSync(path.join(WIKI_DIR, f))); }); } catch (e) { /* no folder */ }
  return h.digest('hex').slice(0, 10);
})();

// ---------- layout ----------
const NAV = [
  ['Navigation', [['Main page', 'Main Page'], ['Recent changes', 'Special:RecentChanges'], ['All pages', 'Special:AllPages'], ['Help: editing', 'Help:Editing'], ['Game Rules', 'Game Rules'], ['Editors', 'Special:Editors']]],
  ['Reference', [['Items', 'Items'], ['Legendaries', 'Legendaries'], ['Legendary effects', 'Legendary effects'], ['Mythics', 'Mythics'], ['Prismatic', 'Prismatic'], ['Masteries & schools', 'Masteries & schools'], ['Stats', 'Stats'], ['Status effects', 'Status effects'], ['Pets', 'Pets'], ['Runes', 'Runes'], ['Dungeons', 'Dungeons'], ['Loadouts', 'Loadouts'], ['Reforge', 'Reforge']]],
  ['Progression', [['Depth', 'Depth'], ['Arena', 'Arena'], ['Raid', 'Raid'], ['Hunt', 'Hunt'], ['Achievements', 'Achievements'], ['Dust', 'Dust'], ['Past seasons', 'Past seasons'], ['Past hunts', 'Past hunts']]],
  ['Season 2', [['Season 2', 'Season 2'], ['World Map', 'World Map'], ['Interactive map', 'Interactive map'], ['Map bosses', 'Map bosses'], ['Map talents', 'Map talents'], ['Reaches', 'Reaches'], ['Raid Wars', 'Raid Wars'], ['Forged', 'Forged'], ['Variant unlocks', 'Variant unlocks']]],
  ['Shop', [['Microtransactions', 'Microtransactions'], ['Cosmetics', 'Cosmetics']]],
  // (Lore: the story of the game and its community; the Lore page links a page per Season)
  ['Lore', [['Lore', 'Lore']]],
  ['Guides', [['Getting started', 'Getting started'], ['Quality', 'Quality'], ['Old gear', 'Old gear'], ['Drop rates', 'Drop rates'], ['Build archetypes', 'Build archetypes']]],
  ['Just Build', [['Build planner', null, '/']]],
];
// ---------- Season countdown (above the menu) ----------
// The dates come from Special:Season (server/lib/season-settings.js); the
// page shows them in the reader's own time zone and counts down
// (public/wiki/wiki.js). Without JavaScript: the date in UTC.
const season = require('../lib/season-settings');
season.loadSeason(pool).catch(() => {});
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const utcText = (t, withTime) => { const d = new Date(t); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}${withTime ? ` ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC` : ''}`; };
function seasonBox() {
  const s = season.peekSeason(pool);
  // (a start set without an hour: its date as typed, not moved by time zones)
  // (a colour set on Special:Season: the countdown's frame and digits)
  const row = (label, done, t, withTime, day, color) => `<div class="szr" data-to="${t}" data-done="${esc(done)}"${color ? ` style="--szc:${esc(color)}"` : ''}><b class="szl">${esc(label)}</b><span class="szd"${day ? '' : ` data-ts="${t}" data-time="${withTime ? 1 : 0}"`}>${esc(day ? season.dayText(day) : utcText(t, withTime))}</span><span class="szt" aria-live="off"></span></div>`;
  const rows = [];
  if (s.endsAt) rows.push(row(`Season ${s.current} ends:`, `Season ${s.current} has ended`, s.endsAt, true, null, s.endColor));
  // (with an hour: date and time; set without one: the date alone)
  if (s.nextStartsAt) rows.push(row(`Season ${s.next} starts`, `Season ${s.next} has started`, s.nextStartsAt, !s.nextStartsDate, s.nextStartsDate, s.startColor));
  s.extras.forEach((x) => rows.push(row(x.label, `${x.label} - now`, x.at, !x.date, x.date, x.color)));
  return rows.length ? `<div class="season" id="wiki-season">${rows.join('')}</div>` : '';
}

function layout(res, v, { title, crumbs, tabs, body, status, pendingCount, desc, noindex }) {
  // Collapsible groups: the one holding this page is open; the others
  // remember the reader's choice (public/wiki/wiki.js).
  const here = (t) => t && String(t).toLowerCase() === String(title || '').toLowerCase();
  const navList = v.role === 'admin' ? NAV.map(([h, list]) => [h, h === 'Navigation' ? list.concat([['Season dates', 'Special:Season']]) : list]) : NAV;
  const nav = seasonBox() + navList.map(([h, list]) => {
    const cur = list.some(([, t]) => here(t));
    return `<details class="ng" data-g="${esc(h)}"${cur ? ' open data-cur="1"' : h === 'Navigation' ? ' open' : ''}><summary>${esc(h)}</summary>${list.map(([label, t, url]) => `<a href="${url || href(t)}"${here(t) ? ' class="cur" aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</details>`;
  }).join('');
  const me = v.id
    ? `<span class="me">${esc(v.name)} ${roleBadge(v.role)}${canEdit(v) && pendingCount ? ` <a class="pend" href="${href('Special:Review')}">${pendingCount} to review</a>` : ''}</span>`
    : '<a class="me" href="/api/auth/discord/login">Log in with Discord</a>';
  // Link previews (Discord, Slack ...): the wiki card and the page's
  // first lines.
  const req = res.req;
  const og = {
    url: `${req.protocol}://${req.get('host')}${req.originalUrl.split('?')[0]}`,
    image: require('./share').absoluteWikiCardUrl(req),
    desc: desc || 'The Just Loot Compendium: items, effects, schools, pets, dungeons and every formula.',
  };
  res.status(status || 200).render('wiki', {
    title, nav, me, og, wikiAssetVersion, noindex: !!noindex,
    crumbs: crumbs || '',
    tabs: (tabs || []).map((t) => `<a href="${esc(t.href)}"${t.on ? ' class="on"' : ''}>${esc(t.label)}</a>`).join(''),
    body,
  });
}
async function pendingCount(v) {
  if (!canEdit(v)) return 0;
  try { const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM wiki_revisions WHERE status = 'pending'`); return rows[0].n; } catch (e) { return 0; }
}
async function pageSlugs() {
  const { rows } = await pool.query('SELECT slug FROM wiki_pages');
  return new Set(rows.map((r) => r.slug));
}
const pageTabs = (slug, on) => [
  { label: 'Read', href: href(titleOf(slug)), on: on === 'read' },
  { label: 'Edit', href: href(titleOf(slug)) + '?action=edit', on: on === 'edit' },
  { label: 'History', href: href(titleOf(slug)) + '?action=history', on: on === 'history' },
];

// ---------- diff (lines, LCS) ----------
function lineDiff(a, b) {
  const A = String(a).split('\n'), B = String(b).split('\n');
  const n = A.length, m = B.length;
  if (n * m > 4e6) return [{ t: '-', s: '(too long to compare)' }];
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ t: ' ', s: A[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: '-', s: A[i++] });
    else out.push({ t: '+', s: B[j++] });
  }
  while (i < n) out.push({ t: '-', s: A[i++] });
  while (j < m) out.push({ t: '+', s: B[j++] });
  // only the changed lines with two lines around them
  const keep = out.map((x, k) => x.t !== ' ' || out.slice(Math.max(0, k - 2), k + 3).some((y) => y.t !== ' '));
  const shown = [];
  out.forEach((x, k) => { if (keep[k]) shown.push(x); else if (shown.length && shown[shown.length - 1].t !== '…') shown.push({ t: '…', s: '' }); });
  return shown;
}
const diffHtml = (a, b) => `<div class="diff">${lineDiff(a, b).map((x) => `<div class="${x.t === '+' ? 'dp' : x.t === '-' ? 'dm' : x.t === '…' ? 'dg' : 'd0'}">${x.t === '…' ? '⋯' : esc(x.t + ' ' + x.s)}</div>`).join('')}</div>`;

// ---------- reading ----------
async function readPage(req, res, slug) {
  const v = await viewer(req);
  const action = String(req.query.action || '');
  const { rows } = await pool.query('SELECT * FROM wiki_pages WHERE slug = $1', [slug]);
  const page = rows[0];
  const pc = await pendingCount(v);
  if (!page) {
    if (action === 'edit') return editPage(req, res, v, { slug, title: titleOf(slug), body: '', rev_id: null, kind: 'article', categories: [] }, true, pc);
    return layout(res, v, {
      title: titleOf(slug), status: 404, pendingCount: pc,
      body: `<h1>${esc(titleOf(slug))}</h1><p>This page does not exist yet.${canEdit(v) ? ` <a href="${href(titleOf(slug))}?action=edit">Create it</a>.` : ''}</p><p><a href="${href('Special:Search')}?q=${encodeURIComponent(titleOf(slug))}">Search for "${esc(titleOf(slug))}"</a></p>`,
    });
  }
  if (action === 'edit') return editPage(req, res, v, page, false, pc);
  if (action === 'history') return historyPage(req, res, v, page, pc);
  if (action === 'diff') return diffPage(req, res, v, page, pc);
  const exists = await pageSlugs();
  let recent = [];
  if (page.kind === 'main') {
    const r = await pool.query(`SELECT p.title, r.summary, r.created_at FROM wiki_revisions r JOIN wiki_pages p ON p.id = r.page_id WHERE r.status = 'published' AND r.author_id IS NOT NULL ORDER BY r.id DESC LIMIT 6`);
    recent = r.rows.map((x) => ({ title: x.title, summary: x.summary, when: ago(x.created_at) }));
  }
  // (the main page's page count leaves hidden pages out)
  const shownPages = page.kind === 'main' ? (await pool.query(`SELECT COUNT(*)::int AS n FROM wiki_pages WHERE kind <> 'hidden'`)).rows[0].n : exists.size;
  const ctx = { page, exists: (s) => exists.has(s), recent, pageCount: shownPages };
  const { html, tocHtml } = withToc(renderMarkdown(page.body, ctx).html);
  const ib = infobox(page);
  const cats = (page.categories || []).length ? `<div class="cats">Categories: ${page.categories.map((c) => `<a href="${href('Category:' + c)}">${esc(c)}</a>`).join(' · ')}</div>` : '';
  const D = data();
  const foot = `<div class="pfoot">${page.kind !== 'article' && page.kind !== 'guide' && page.kind !== 'help' && page.kind !== 'hidden' ? `Game version ${esc(D.meta.gameVersion || '')}. ` : ''}Last edited ${esc(ago(page.updated_at))}.${page.locked ? ' This page is locked: only admins can edit it.' : ''}</div>`;
  const crumbs = `<a href="${href('Main Page')}">Wiki</a>${(page.categories || [])[0] ? ` › <a href="${href('Category:' + page.categories[0])}">${esc(page.categories[0])}</a>` : ''}`;
  const isMain = page.kind === 'main';
  const desc = html.replace(/<(table|aside|div class="formula")[\s\S]*?<\/(table|aside|div)>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim().slice(0, 200);
  layout(res, v, {
    // (a hidden page - kind 'hidden': only by its address; not in All pages,
    // search, categories, and search engines are asked to skip it)
    noindex: page.kind === 'hidden',
    title: page.title, crumbs, tabs: pageTabs(slug, 'read'), pendingCount: pc, desc: desc.length > 20 ? desc.replace(/\s\S*$/, '') + '…' : null,
    body: `<h1>${esc(isMain ? 'Just Build Wiki' : page.title)}</h1><div class="art">${ib}${isMain ? '' : tocHtml}${html}</div>${cats}${foot}`,
  });
}

function editPage(req, res, v, page, isNew, pc) {
  const locked = page.locked && v.role !== 'admin';
  let note;
  if (v.role === 'anon') note = `<a href="/api/auth/discord/login">Log in with Discord</a> to edit or suggest a change.`;
  else if (locked) note = 'This page is locked - only admins can edit it.';
  else if (isNew && !canEdit(v)) note = 'Only Editors can create pages. Ask for the rank on <a href="' + href('Special:Editors') + '">Editors</a>.';
  else if (!canEdit(v)) note = 'You are suggesting a change: an Editor reviews it before it shows. Want to publish yourself? Ask for the Editor rank on <a href="' + href('Special:Editors') + '">Editors</a>.';
  else note = `Tables, item cards and values update on their own - write the article around them. Live data: <code>{{item:Briar Crown}}</code>, <code>{{kit:thorns}}</code>, <code>{{stat:Crit Chance}}</code> … see <a href="${href('Help:Editing')}">Help: editing</a>.`;
  const disabled = v.role === 'anon' || locked || (isNew && !canEdit(v));
  layout(res, v, {
    title: (isNew ? 'Creating ' : 'Editing ') + page.title, tabs: pageTabs(page.slug, 'edit'), pendingCount: pc,
    crumbs: `<a href="${href('Main Page')}">Wiki</a> › <a href="${href(page.title)}">${esc(page.title)}</a> › Edit`,
    body: `<h1>${isNew ? 'Creating' : 'Editing'}: ${esc(page.title)}</h1><div class="info">${note}</div>
    <form class="edgrid" id="wiki-edit" data-slug="${esc(page.slug)}" data-rev="${esc(page.rev_id || '')}" data-title="${esc(page.title)}" data-can-publish="${canEdit(v) ? 1 : 0}">
      <div class="ed-l"><div class="tb"><button type="button" data-ins="**|**">B</button><button type="button" data-ins="*|*"><i>I</i></button><button type="button" data-ins="\n## |\n">H2</button><button type="button" data-ins="[[|]]">Link</button><button type="button" data-ins="\n| A | B |\n|---|---|\n| | |\n">Table</button><button type="button" data-ins="\n> |\n">Note</button><button type="button" data-ins="{{item:|}}">{{ Item }}</button><span class="r">Markdown</span></div>
      <textarea id="wiki-body" spellcheck="false"${disabled ? ' disabled' : ''}>${esc(page.body)}</textarea>
      <div class="sum"><input id="wiki-summary" maxlength="200" placeholder="Summary of your change (e.g. added Arena tips)"${disabled ? ' disabled' : ''}><label><input type="checkbox" id="wiki-minor"${disabled ? ' disabled' : ''}> Minor edit</label><button type="button" class="ghost" id="wiki-preview-btn">Preview</button><button type="submit" class="pri"${disabled ? ' disabled' : ''}>${canEdit(v) ? 'Publish' : 'Suggest change'}</button></div>
      <div class="msg" id="wiki-msg" role="status"></div></div>
      <div class="ed-r"><div class="ph">Preview</div><div id="wiki-preview" class="art"></div></div>
    </form>`,
  });
}

async function historyPage(req, res, v, page, pc) {
  const { rows } = await pool.query(`SELECT id, summary, author_id, author_name, minor, status, size_delta, created_at FROM wiki_revisions WHERE page_id = $1 ORDER BY id DESC LIMIT 200`, [page.id]);
  const roles = await rolesOf(rows.map((r) => r.author_id));
  const tr = rows.map((r, i) => `<tr class="st-${esc(r.status)}"><td>${esc(ago(r.created_at))}</td><td>${esc(r.author_name || '?')} ${roleBadge(roles[r.author_id])}${r.author_id ? '' : ' <i class="role">game update</i>'}</td><td>${esc(r.summary || '')}${r.minor ? ' <small>(minor)</small>' : ''}${r.status !== 'published' ? ` <span class="pill">${esc(r.status)}</span>` : ''}${r.id === page.rev_id ? ' <span class="pill cur">current</span>' : ''}</td><td class="${r.size_delta >= 0 ? 'plus' : 'minus'}">${r.size_delta >= 0 ? '+' : ''}${r.size_delta}</td><td>${canEdit(v) ? `<a href="${href(page.title)}?action=diff&rev=${r.id}">diff</a>` : ''}${canEdit(v) && r.status === 'published' && r.id !== page.rev_id ? ` · <button class="linkbtn" data-revert="${r.id}">revert to this</button>` : ''}</td></tr>`).join('');
  layout(res, v, {
    title: 'History: ' + page.title, tabs: pageTabs(page.slug, 'history'), pendingCount: pc,
    crumbs: `<a href="${href('Main Page')}">Wiki</a> › <a href="${href(page.title)}">${esc(page.title)}</a> › History`,
    body: `<h1>History: ${esc(page.title)}</h1><table class="wt full"><tr><th>When</th><th>Who</th><th>Summary</th><th>Size</th><th></th></tr>${tr}</table>
    ${v.role === 'admin' ? `<p><button class="ghost" data-lock="${page.locked ? 0 : 1}" data-slug="${esc(page.slug)}">${page.locked ? 'Unlock page' : 'Lock page (admins only)'}</button></p>` : ''}<div class="msg" id="wiki-msg" role="status"></div>`,
  });
}

async function diffPage(req, res, v, page, pc) {
  // (what exactly changed is for Editors and admins)
  if (!canEdit(v)) return layout(res, v, { title: 'Changes: ' + page.title, status: 403, tabs: pageTabs(page.slug, 'history'), pendingCount: pc, body: `<h1>Changes: ${esc(page.title)}</h1><p>Only Editors and admins can see what changed in a version. See <a href="${href(page.title)}?action=history">the history</a> for who edited the page and when.</p>` });
  const id = Number(req.query.rev);
  const { rows } = await pool.query('SELECT * FROM wiki_revisions WHERE id = $1 AND page_id = $2', [id, page.id]);
  const r = rows[0];
  if (!r) return layout(res, v, { title: 'Not found', status: 404, body: '<h1>No such version</h1>' });
  const prev = await pool.query(`SELECT body FROM wiki_revisions WHERE page_id = $1 AND id < $2 AND status = 'published' ORDER BY id DESC LIMIT 1`, [page.id, id]);
  const before = r.status === 'pending' ? page.body : (prev.rows[0] ? prev.rows[0].body : '');
  layout(res, v, {
    title: 'Changes: ' + page.title, tabs: pageTabs(page.slug, 'history'), pendingCount: pc,
    crumbs: `<a href="${href('Main Page')}">Wiki</a> › <a href="${href(page.title)}">${esc(page.title)}</a> › <a href="${href(page.title)}?action=history">History</a>`,
    body: `<h1>Changes: ${esc(page.title)}</h1><p>${esc(r.author_name)} · ${esc(ago(r.created_at))} · ${esc(r.summary || '')} <span class="pill">${esc(r.status)}</span></p>${r.status === 'pending' ? '<p class="dim">A suggestion, compared with the page as it is now.</p>' : ''}${diffHtml(before, r.body)}
    ${r.status === 'pending' && canEdit(v) ? `<p><button class="pri" data-review="${r.id}" data-accept="1">Accept and publish</button> <button class="ghost" data-review="${r.id}" data-accept="0">Reject</button></p>` : ''}<div class="msg" id="wiki-msg" role="status"></div>`,
  });
}

async function rolesOf(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return {};
  const { rows } = await pool.query('SELECT discord_id, role FROM wiki_roles WHERE discord_id = ANY($1)', [list]);
  const out = Object.fromEntries(rows.map((r) => [r.discord_id, r.role]));
  const { isAdminDiscordId } = require('../middleware/auth');
  list.forEach((id) => { if (isAdminDiscordId(id)) out[id] = 'admin'; });
  return out;
}

// ---------- special pages ----------
async function special(req, res, name) {
  const v = await viewer(req);
  const pc = await pendingCount(v);
  const base = { pendingCount: pc, crumbs: `<a href="${href('Main Page')}">Wiki</a> › Special` };
  if (name === 'RecentChanges') {
    const { rows } = await pool.query(`SELECT r.id, r.summary, r.author_id, r.author_name, r.minor, r.status, r.size_delta, r.created_at, p.title FROM wiki_revisions r JOIN wiki_pages p ON p.id = r.page_id WHERE r.author_id IS NOT NULL ORDER BY r.id DESC LIMIT 150`);
    const roles = await rolesOf(rows.map((r) => r.author_id));
    return layout(res, v, Object.assign(base, { title: 'Recent changes', body: `<h1>Recent changes</h1><p class="dim">Edits by players (automatic updates for new game versions show in each page's history).</p><table class="wt full"><tr><th>When</th><th>Page</th><th>Who</th><th>Summary</th><th>Size</th></tr>${rows.map((r) => `<tr class="st-${esc(r.status)}"><td>${esc(ago(r.created_at))}</td><td><a href="${href(r.title)}">${esc(r.title)}</a>${canEdit(v) ? ` · <a href="${href(r.title)}?action=diff&rev=${r.id}">diff</a>` : ''}</td><td>${esc(r.author_name)} ${roleBadge(roles[r.author_id])}</td><td>${esc(r.summary)}${r.status !== 'published' ? ` <span class="pill">${esc(r.status)}</span>` : ''}</td><td class="${r.size_delta >= 0 ? 'plus' : 'minus'}">${r.size_delta >= 0 ? '+' : ''}${r.size_delta}</td></tr>`).join('')}</table>` }));
  }
  if (name === 'AllPages') {
    const { rows } = await pool.query(`SELECT title, kind FROM wiki_pages WHERE kind <> 'hidden' ORDER BY lower(title)`);
    const groups = {};
    rows.forEach((r) => { const k = r.title[0].toUpperCase(); (groups[k] = groups[k] || []).push(r); });
    return layout(res, v, Object.assign(base, { title: 'All pages', body: `<h1>All pages <small>${rows.length}</small></h1>${Object.entries(groups).map(([k, list]) => `<h3>${esc(k)}</h3><div class="cols">${list.map((r) => `<a href="${href(r.title)}">${esc(r.title)}</a>`).join('')}</div>`).join('')}` }));
  }
  if (name === 'Search') {
    const q = String(req.query.q || '').trim().slice(0, 100);
    let rows = [];
    if (q) {
      const exact = await pool.query(`SELECT title FROM wiki_pages WHERE lower(title) = lower($1) AND kind <> 'hidden'`, [q]);
      if (exact.rows.length) return res.redirect(href(exact.rows[0].title));
      const like = '%' + q.replace(/[%_\\]/g, (c) => '\\' + c) + '%';
      rows = (await pool.query(`SELECT title, substring(body from greatest(1, position(lower($2) in lower(body)) - 60) for 180) AS snip, (lower(title) LIKE lower($1)) AS t FROM wiki_pages WHERE (title ILIKE $1 OR body ILIKE $1) AND kind <> 'hidden' ORDER BY t DESC, lower(title) LIMIT 60`, [like, q])).rows;
    }
    return layout(res, v, Object.assign(base, { title: 'Search', body: `<h1>Search</h1><form class="sbox big" action="${href('Special:Search')}"><input name="q" value="${esc(q)}" placeholder="Search the wiki..." autofocus></form>${q ? `<p>${rows.length} result(s) for <b>${esc(q)}</b>.</p><ul class="results">${rows.map((r) => `<li><a href="${href(r.title)}">${esc(r.title)}</a><br><small>${esc(String(r.snip || '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s+/g, ' '))}</small></li>`).join('')}</ul>` : ''}` }));
  }
  if (name === 'Editors') {
    const eds = await pool.query(`SELECT r.discord_id, r.role, r.granted_at, u.username, u.display_name, (SELECT COUNT(*)::int FROM wiki_revisions w WHERE w.author_id = r.discord_id AND w.status = 'published') AS edits FROM wiki_roles r LEFT JOIN users u ON u.discord_id = r.discord_id ORDER BY r.role, r.granted_at`);
    const reqs = v.role === 'admin' ? (await pool.query(`SELECT q.id, q.reason, q.created_at, u.username, u.display_name FROM wiki_rank_requests q LEFT JOIN users u ON u.discord_id = q.discord_id WHERE q.status = 'pending' ORDER BY q.id`)).rows : [];
    const mine = v.id ? (await pool.query(`SELECT status FROM wiki_rank_requests WHERE discord_id = $1 ORDER BY id DESC LIMIT 1`, [v.id])).rows[0] : null;
    const ask = v.role === 'reader' ? (mine && mine.status === 'pending' ? '<p class="dim">Your request is waiting for an admin.</p>' : `<div class="box"><h3>Become an Editor</h3><p class="dim">Tell the admins what you would like to write about.</p><div class="grant"><input id="rank-reason" maxlength="300" placeholder="e.g. I keep the Dungeons spreadsheet - want to add level notes"><button class="pri" id="rank-ask">Ask for the rank</button></div></div>`) : v.role === 'anon' ? '<p><a href="/api/auth/discord/login">Log in with Discord</a> to ask for the Editor rank.</p>' : '';
    const grant = v.role === 'admin' ? `<div class="box"><h3>Give a rank</h3><div class="grant"><input id="grant-name" placeholder="Discord name or ID"><select id="grant-role"><option value="editor">Editor</option><option value="admin">Admin</option></select><button class="pri" id="grant-btn">Give</button></div><p class="dim">The player must have logged in to Just Build once.</p></div>` : '';
    return layout(res, v, Object.assign(base, { title: 'Editors', body: `<h1>Editors</h1>
      <div class="grid2"><div class="box"><h3>Ranks</h3><table class="wt full"><tr><th>Rank</th><th>Can</th></tr><tr><td><i class="role">Reader</i></td><td>Read; logged in: suggest a change (goes to review)</td></tr><tr><td><i class="role ed">Editor</i></td><td>Edit and create pages, published at once; revert; review suggestions</td></tr><tr><td><i class="role adm">Admin</i></td><td>Everything, plus give and take ranks, lock pages</td></tr></table></div><div class="col">${ask}${grant}</div></div>
      ${reqs.length ? `<div class="box"><h3>Requests</h3><table class="wt full"><tr><th>Player</th><th>Why</th><th>Asked</th><th></th></tr>${reqs.map((r) => `<tr><td>${esc(r.display_name || r.username || '?')}</td><td>${esc(r.reason)}</td><td>${esc(ago(r.created_at))}</td><td><button class="pri sm" data-rank-req="${r.id}" data-accept="1">Accept</button> <button class="ghost sm" data-rank-req="${r.id}" data-accept="0">Decline</button></td></tr>`).join('')}</table></div>` : ''}
      <div class="box"><h3>Editors and admins</h3><table class="wt full"><tr><th>Player</th><th>Rank</th><th>Edits</th><th>Since</th><th></th></tr>${eds.rows.map((r) => `<tr><td>${esc(r.display_name || r.username || r.discord_id)}</td><td>${roleBadge(r.role)}</td><td>${r.edits}</td><td>${esc(ago(r.granted_at))}</td><td>${v.role === 'admin' ? `<button class="linkbtn" data-take="${esc(r.discord_id)}">Take rank</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="dim">Nobody yet.</td></tr>'}</table><p class="dim">Site admins are wiki admins too.</p></div>
      <div class="msg" id="wiki-msg" role="status"></div>` }));
  }
  if (name === 'Review') {
    if (!canEdit(v)) return layout(res, v, Object.assign(base, { title: 'Review', status: 403, body: '<h1>Review</h1><p>Only Editors review suggestions.</p>' }));
    const { rows } = await pool.query(`SELECT r.id, r.summary, r.author_name, r.created_at, p.title FROM wiki_revisions r JOIN wiki_pages p ON p.id = r.page_id WHERE r.status = 'pending' ORDER BY r.id`);
    return layout(res, v, Object.assign(base, { title: 'Review', body: `<h1>Suggestions to review</h1>${rows.length ? `<table class="wt full"><tr><th>Page</th><th>From</th><th>Summary</th><th>When</th><th></th></tr>${rows.map((r) => `<tr><td><a href="${href(r.title)}">${esc(r.title)}</a></td><td>${esc(r.author_name)}</td><td>${esc(r.summary)}</td><td>${esc(ago(r.created_at))}</td><td><a href="${href(r.title)}?action=diff&rev=${r.id}">Review</a></td></tr>`).join('')}</table>` : '<p class="dim">Nothing waiting.</p>'}` }));
  }
  if (name === 'Season') {
    const s = await season.loadSeason(pool);
    const shown = (t, withTime, day) => (day ? `${esc(season.dayText(day))} <span class="dim">(no time set)</span>` : t ? `<span data-ts="${t}" data-time="${withTime ? 1 : 0}">${esc(utcText(t, withTime))}</span>` : '<i class="dim">not set</i>');
    const form = v.role === 'admin' ? `<div class="box"><h3>Change</h3><p class="dim">Times are in your time zone: <b id="season-tz">UTC</b>. Readers see them in theirs.</p>
      <form id="season-form" class="season-form" data-ends="${s.endsAt || ''}" data-starts="${s.nextStartsAt || ''}" data-start-day="${esc(s.nextStartsDate || '')}" data-extras="${esc(JSON.stringify(s.extras))}" data-max-extras="${season.MAX_EXTRAS}">
        <label>Current Season <input type="number" id="season-cur" min="0" max="999" value="${s.current}"></label>
        <label>ends <span class="season-day"><input type="datetime-local" id="season-end"><input type="color" class="sx-color" id="season-end-color" value="${esc(s.endColor || '#f4c430')}" title="Colour of the countdown"></span></label>
        <label>Next Season <input type="number" id="season-next" min="0" max="999" value="${s.next}"></label>
        <label>starts <span class="season-day"><input type="date" id="season-start-day"><input type="time" id="season-start-time"><input type="color" class="sx-color" id="season-start-color" value="${esc(s.startColor || '#f4c430')}" title="Colour of the countdown"></span></label>
        <div class="season-extras" id="season-extras"></div>
        <p><button type="button" class="ghost" id="season-extra-add">+ Add timer</button></p>
        <p><button type="submit" class="pri">Save</button> <span class="dim">An empty date hides its countdown; a timer needs its text and a date. A date without an hour shows only the date; the countdown runs to midnight in your time zone.</span></p>
      </form></div>` : '';
    return layout(res, v, Object.assign(base, { title: 'Season dates', body: `<h1>Season dates</h1>
      <div class="box"><table class="wt full"><tr><th></th><th>Season</th><th>When (your time zone)</th></tr>
      <tr><td>Ends</td><td>Season ${s.current}</td><td>${shown(s.endsAt, true)}</td></tr>
      <tr><td>Starts</td><td>Season ${s.next}</td><td>${shown(s.nextStartsAt, true, s.nextStartsDate)}</td></tr>
      ${s.extras.map((x) => `<tr><td>Timer</td><td>${esc(x.label)}</td><td>${shown(x.at, true, x.date)}</td></tr>`).join('')}</table>
</div>
      ${form}<div class="msg" id="wiki-msg" role="status"></div>` }));
  }
  return layout(res, v, Object.assign(base, { title: 'Not found', status: 404, body: '<h1>No such special page</h1>' }));
}

async function category(req, res, name) {
  const v = await viewer(req);
  const { rows } = await pool.query(`SELECT title FROM wiki_pages WHERE $1 = ANY(categories) AND kind <> 'hidden' ORDER BY lower(title)`, [name]);
  layout(res, v, { title: 'Category: ' + name, pendingCount: await pendingCount(v), crumbs: `<a href="${href('Main Page')}">Wiki</a> › Category`, body: `<h1>Category: ${esc(name)} <small>${rows.length}</small></h1><div class="cols">${rows.map((r) => `<a href="${href(r.title)}">${esc(r.title)}</a>`).join('')}</div>` });
}

pages.get('/', (req, res) => res.redirect('/wiki/Main_Page'));
// Pages that were renamed: the old address leads to the new one.
const MOVED = { Legendary_items: 'Legendaries' };
pages.get('/:slug', async (req, res) => {
  try {
    const slug = slugOf(decodeURIComponent(req.params.slug)).slice(0, 200);
    if (MOVED[slug]) return res.redirect(301, '/wiki/' + MOVED[slug]);
    if (slug.startsWith('Special:')) return await special(req, res, slug.slice(8));
    if (slug.startsWith('Category:')) return await category(req, res, titleOf(slug.slice(9)));
    await readPage(req, res, slug);
  } catch (e) {
    console.error('[wiki] page failed:', e);
    res.status(500).send('The wiki could not show this page.');
  }
});

// ---------- API ----------
const fail = (res, code, error) => res.status(code).json({ error });
// (an error inside a handler answers 500 instead of leaving the request open)
const apiPost = (route, fn) => api.post(route, (req, res) => Promise.resolve(fn(req, res)).catch((e) => {
  console.error('[wiki] ' + route + ' failed:', e);
  if (!res.headersSent) fail(res, 500, 'Something went wrong.');
}));
apiPost('/preview', async (req, res) => {
  const body = String((req.body && req.body.body) || '').slice(0, MAX_BODY);
  const slug = slugOf(String((req.body && req.body.slug) || ''));
  const { rows } = await pool.query('SELECT * FROM wiki_pages WHERE slug = $1', [slug]);
  const page = rows[0] || { slug, title: titleOf(slug), ref: null };
  const exists = await pageSlugs();
  const { html } = renderMarkdown(body, { page, exists: (s) => exists.has(s) });
  res.json({ html: infobox(page) + html });
});

apiPost('/save', async (req, res) => {
  const v = await viewer(req);
  if (v.role === 'anon') return fail(res, 401, 'Log in with Discord to edit.');
  const b = req.body || {};
  const slug = slugOf(String(b.slug || '')).slice(0, 200);
  if (!slug || /^(Special|Category):/.test(slug)) return fail(res, 400, 'Not a page you can edit.');
  const body = String(b.body || '').replace(/\r/g, '');
  if (body.length > MAX_BODY) return fail(res, 400, 'The page is too long.');
  if (!body.trim()) return fail(res, 400, 'The page is empty.');
  const summary = String(b.summary || '').slice(0, 200);
  const minor = !!b.minor;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM wiki_pages WHERE slug = $1 FOR UPDATE', [slug]);
    let page = rows[0];
    if (!page) {
      if (!canEdit(v)) { await client.query('ROLLBACK'); return fail(res, 403, 'Only Editors can create pages.'); }
      const title = String(b.title || titleOf(slug)).slice(0, 200);
      page = (await client.query(`INSERT INTO wiki_pages (slug, title, kind, body) VALUES ($1, $2, 'article', '') RETURNING *`, [slug, title])).rows[0];
    } else {
      if (page.locked && v.role !== 'admin') { await client.query('ROLLBACK'); return fail(res, 403, 'This page is locked.'); }
      if (b.baseRev && page.rev_id && Number(b.baseRev) !== page.rev_id) { await client.query('ROLLBACK'); return fail(res, 409, 'Someone saved this page while you were editing. Copy your text, reload, and apply it again.'); }
      if (page.body === body) { await client.query('ROLLBACK'); return fail(res, 400, 'Nothing changed.'); }
    }
    const status = canEdit(v) ? 'published' : 'pending';
    const rev = (await client.query(
      `INSERT INTO wiki_revisions (page_id, title, body, summary, author_id, author_name, minor, status, size_delta) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [page.id, page.title, body, summary, v.id, v.name, minor, status, body.length - page.body.length])).rows[0];
    if (status === 'published') await client.query('UPDATE wiki_pages SET body = $1, rev_id = $2, updated_at = now() WHERE id = $3', [body, rev.id, page.id]);
    await client.query('COMMIT');
    res.json({ ok: true, status, url: href(page.title) });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[wiki] save failed:', e);
    fail(res, 500, 'Could not save.');
  } finally { client.release(); }
});

async function publishRevision(revId, v, summary) {
  const { rows } = await pool.query('SELECT r.*, p.title AS ptitle, p.body AS pbody, p.locked FROM wiki_revisions r JOIN wiki_pages p ON p.id = r.page_id WHERE r.id = $1', [revId]);
  const r = rows[0];
  if (!r) return null;
  const rev = (await pool.query(
    `INSERT INTO wiki_revisions (page_id, title, body, summary, author_id, author_name, status, size_delta) VALUES ($1, $2, $3, $4, $5, $6, 'published', $7) RETURNING id`,
    [r.page_id, r.ptitle, r.body, summary, v.id, v.name, r.body.length - r.pbody.length])).rows[0];
  await pool.query('UPDATE wiki_pages SET body = $1, rev_id = $2, updated_at = now() WHERE id = $3', [r.body, rev.id, r.page_id]);
  return { title: r.ptitle, rev, r };
}
apiPost('/revert', async (req, res) => {
  const v = await viewer(req);
  if (!canEdit(v)) return fail(res, 403, 'Only Editors can revert.');
  const id = Number((req.body || {}).revId);
  const { rows } = await pool.query(`SELECT r.created_at, p.locked FROM wiki_revisions r JOIN wiki_pages p ON p.id = r.page_id WHERE r.id = $1 AND r.status = 'published'`, [id]);
  if (!rows[0]) return fail(res, 404, 'No such version.');
  if (rows[0].locked && v.role !== 'admin') return fail(res, 403, 'This page is locked.');
  const out = await publishRevision(id, v, `Reverted to the version of ${new Date(rows[0].created_at).toISOString().slice(0, 16).replace('T', ' ')}`);
  res.json({ ok: true, url: href(out.title) });
});
apiPost('/review', async (req, res) => {
  const v = await viewer(req);
  if (!canEdit(v)) return fail(res, 403, 'Only Editors review suggestions.');
  const id = Number((req.body || {}).revId);
  const accept = !!(req.body || {}).accept;
  const { rows } = await pool.query(`SELECT summary, author_name FROM wiki_revisions WHERE id = $1 AND status = 'pending'`, [id]);
  if (!rows[0]) return fail(res, 404, 'Already reviewed.');
  let url = href('Special:Review');
  if (accept) {
    const out = await publishRevision(id, v, `Suggestion by ${rows[0].author_name}${rows[0].summary ? ': ' + rows[0].summary : ''}`);
    url = href(out.title);
  }
  await pool.query(`UPDATE wiki_revisions SET status = $1, reviewed_by = $2, reviewed_at = now() WHERE id = $3`, [accept ? 'accepted' : 'rejected', v.id, id]);
  res.json({ ok: true, url });
});
apiPost('/lock', async (req, res) => {
  const v = await viewer(req);
  if (v.role !== 'admin') return fail(res, 403, 'Only admins lock pages.');
  await pool.query('UPDATE wiki_pages SET locked = $1 WHERE slug = $2', [!!(req.body || {}).locked, slugOf(String((req.body || {}).slug || ''))]);
  res.json({ ok: true });
});
apiPost('/rank-request', async (req, res) => {
  const v = await viewer(req);
  if (v.role !== 'reader') return fail(res, 400, v.role === 'anon' ? 'Log in with Discord first.' : 'You already have a rank.');
  const open = await pool.query(`SELECT 1 FROM wiki_rank_requests WHERE discord_id = $1 AND status = 'pending'`, [v.id]);
  if (open.rows.length) return fail(res, 400, 'Your request is already waiting.');
  await pool.query('INSERT INTO wiki_rank_requests (discord_id, reason) VALUES ($1, $2)', [v.id, String((req.body || {}).reason || '').slice(0, 300)]);
  res.json({ ok: true });
});
apiPost('/rank-decision', async (req, res) => {
  const v = await viewer(req);
  if (v.role !== 'admin') return fail(res, 403, 'Only admins give ranks.');
  const { id, accept } = req.body || {};
  const { rows } = await pool.query(`UPDATE wiki_rank_requests SET status = $1, decided_by = $2, decided_at = now() WHERE id = $3 AND status = 'pending' RETURNING discord_id`, [accept ? 'accepted' : 'declined', v.id, Number(id)]);
  if (!rows[0]) return fail(res, 404, 'Already decided.');
  if (accept) await pool.query(`INSERT INTO wiki_roles (discord_id, role, granted_by) VALUES ($1, 'editor', $2) ON CONFLICT (discord_id) DO NOTHING`, [rows[0].discord_id, v.id]);
  res.json({ ok: true });
});
apiPost('/season', async (req, res) => {
  const v = await viewer(req);
  if (v.role !== 'admin') return fail(res, 403, 'Only admins set the Season dates.');
  const b = req.body || {};
  const t = (x) => (x == null || x === '' ? null : Date.parse(x));
  const endsAt = t(b.endsAt), nextStartsAt = t(b.nextStartsAt);
  if (Number.isNaN(endsAt) || Number.isNaN(nextStartsAt)) return fail(res, 400, 'A date could not be read.');
  // (timers: rows with neither text nor date are dropped; a row with one of them needs the other)
  const extras = [];
  for (const x of Array.isArray(b.extras) ? b.extras : []) {
    const label = String((x && x.label) || '').trim(), at = t(x && x.at);
    if (!label && !at) continue;
    if (Number.isNaN(at)) return fail(res, 400, 'A date could not be read.');
    if (!label) return fail(res, 400, 'Every timer needs its text.');
    if (!at) return fail(res, 400, `Set the date of "${label.slice(0, 60)}".`);
    extras.push({ label, at, date: (x && x.date) || null, color: x && x.color });
  }
  if (extras.length > season.MAX_EXTRAS) return fail(res, 400, `At most ${season.MAX_EXTRAS} timers.`);
  const s = await season.saveSeason(pool, { current: b.current, next: b.next, endsAt, nextStartsAt, nextStartsDate: b.nextStartsDate || null, extras, endColor: b.endColor, startColor: b.startColor });
  res.json({ ok: true, season: s });
});
apiPost('/roles', async (req, res) => {
  const v = await viewer(req);
  if (v.role !== 'admin') return fail(res, 403, 'Only admins give ranks.');
  const b = req.body || {};
  if (b.take) {
    await pool.query('DELETE FROM wiki_roles WHERE discord_id = $1', [String(b.take)]);
    return res.json({ ok: true });
  }
  const who = String(b.name || '').trim();
  const role = b.role === 'admin' ? 'admin' : 'editor';
  if (!who) return fail(res, 400, 'Whose rank?');
  const { rows } = await pool.query(`SELECT discord_id FROM users WHERE discord_id = $1 OR lower(username) = lower($1) OR lower(display_name) = lower($1) LIMIT 2`, [who]);
  if (!rows.length) return fail(res, 404, 'No player with that name has logged in to Just Build.');
  if (rows.length > 1) return fail(res, 400, 'Two players match - use the Discord ID.');
  await pool.query(`INSERT INTO wiki_roles (discord_id, role, granted_by) VALUES ($1, $2, $3) ON CONFLICT (discord_id) DO UPDATE SET role = $2, granted_by = $3, granted_at = now()`, [rows[0].discord_id, role, v.id]);
  res.json({ ok: true });
});

const assets = express.static(WIKI_DIR, { maxAge: '1h' });

module.exports = { pages, api, assets, SYSTEM_NAME };
