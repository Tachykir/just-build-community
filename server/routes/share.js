// server/routes/share.js
//
// Public, no-login-required link-preview page for Community Builds.
//
// The rest of the site sits behind a closed-beta gate (Discord OAuth +
// invite code, see server/middleware/auth.js and server/index.js) - the
// main "/" route renders either the gate screen or the app shell
// depending on session state, and either way the actual build data for
// a "?cbuild=<id>" link only loads afterwards, client-side, via
// GET /api/community-builds/:id (which itself requires site access).
//
// That's correct for real visitors, but it means a link like
// ".../?cbuild=abc123" pasted into Discord/Slack/Twitter can never
// unfurl into anything useful: those platforms' link-preview bots don't
// log in, don't run JavaScript, and would just see the gate screen.
//
// GET /share/build/:id fixes that with a small, deliberately narrow
// public surface:
//   - Looks up ONLY four fields for the build: name, mastery
//     (archetype), computed Build Masteries tags, and the publisher's
//     Discord username. Equipment/items/full description are never
//     exposed here - those still require logging in and opening the
//     build in the app, same as today.
//   - Renders server/views/share-build.ejs, whose <head> carries
//     og:title / og:description / twitter:card meta tags a bot can read
//     directly from the HTML with no JS execution required.
//   - For an actual human visitor (i.e. anyone whose browser follows
//     the immediate redirect below), it bounces straight to
//     "/?cbuild=<id>" - the normal share-link flow, unchanged. This
//     keeps ONE shareable URL that works both as a rich Discord/Slack/
//     Twitter embed AND as the real "open this build" link, rather than
//     needing two different links for the two purposes.
//
// Deliberately NOT using User-Agent sniffing to decide bot vs. human:
// that list of bot UA strings is a moving target (Discordbot,
// Slackbot-LinkExpanding, Twitterbot, FacebookExternalHit, ...) and easy
// to get wrong in a way that silently breaks previews again later. A
// dedicated URL sidesteps that entirely - a crawler fetching this URL
// always gets the meta-tag HTML (crawlers don't follow the meta-refresh/
// JS redirect below), and a person's browser always redirects onward.

const express = require('express');
const router = express.Router();
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { pool } = require('../db');
const { loadStatFormulas, computeMasteryTagsForEquipment } = require('../lib/mastery-tags');
const { resolveDisplayName } = require('../lib/display-name');
const { averagePower } = require('../lib/item-power');

// Fonts for the OG-image card below are loaded directly from these
// files rather than by name via the host's fontconfig - a bare
// hosting environment (e.g. Railway's Nixpacks Node build) has NO
// system fonts installed at all, so resvg would silently fall back to
// drawing empty glyph boxes for every letter instead of failing loudly.
// Bundling DejaVu Sans (Bitstream Vera license, freely redistributable
// - see server/assets/fonts/DEJAVU-LICENSE.txt) makes the card's text
// render identically regardless of what's installed on the box this
// ends up running on.
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const FONT_FAMILY = 'DejaVu Sans';

// GET /share/site-card.png
//
// Link-preview card for the main page ("/"), styled like the app's top
// banner: gold panel, "JUST BUILD" and the logo + "JUST LOOT BUILD
// PLANNER" line, in Kode Mono (bundled, SIL OFL - see
// server/assets/fonts/KODEMONO-OFL.txt). Static content, so it's
// rendered once and kept in memory.
const SITE_CARD_W = 1200;
const SITE_CARD_H = 630;
const SITE_ACCENT = '#f4c430';
const SITE_DARK = '#0a0a0d';
let siteCardPng = null;

function renderSiteCardSvg() {
  const fs = require('fs');
  const logo = fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo-dark.png')).toString('base64');
  const W = SITE_CARD_W;
  const H = SITE_CARD_H;
  const cx = W / 2;
  const FONT = "'Kode Mono', monospace";
  // Full-bleed gold: the card used to be a 1040×330 gold panel floating
  // on a dark 1200×630 background, which every embed showed as thick
  // black bars around the banner (and Discord crops the card's edges on
  // top of that). The accent now covers the whole frame, so there's
  // nothing to letterbox - only the artwork itself gets cropped, and
  // the text sits well inside the safe area.
  const tagline = 'JUST LOOT BUILD PLANNER';
  const tagSize = 34;
  const tagSpacing = 6;
  const tagWidth = tagline.length * (tagSize * 0.6 + tagSpacing);
  const logoSize = 56;
  const gap = 20;
  const rowWidth = logoSize + gap + tagWidth;
  const rowX = cx - rowWidth / 2;
  const rowY = H / 2 + 92;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs>
    <radialGradient id="glow" cx="50%" cy="42%" r="70%">
      <stop offset="0%" stop-color="#ffdf7a" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="${SITE_ACCENT}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${SITE_ACCENT}"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <text x="${cx + 16}" y="${H / 2 + 22}" text-anchor="middle" font-family="${FONT}" font-size="118" font-weight="700" letter-spacing="32" fill="${SITE_DARK}">JUST BUILD</text>
  <image x="${rowX}" y="${rowY - logoSize + 10}" width="${logoSize}" height="${logoSize}" xlink:href="data:image/png;base64,${logo}" href="data:image/png;base64,${logo}"/>
  <text x="${rowX + logoSize + gap}" y="${rowY}" font-family="${FONT}" font-size="${tagSize}" font-weight="700" letter-spacing="${tagSpacing}" fill="${SITE_DARK}">${tagline}</text>
</svg>`;
}

router.get('/site-card.png', (req, res) => {
  try {
    if (!siteCardPng) siteCardPng = renderPng(renderSiteCardSvg(), true);
    res.set('Cache-Control', 'public, max-age=3600');
    res.type('image/png').send(siteCardPng);
  } catch (err) {
    console.error('[share] GET /share/site-card.png failed:', err);
    res.status(500).end();
  }
});

// GET /share/wiki-card.png
//
// Link-preview card of the wiki (/wiki/...): the site card's look, "JUST
// BUILD WIKI" and the logo + "THE JUST LOOT COMPENDIUM" line.
const WIKI_TAGLINE = 'THE JUST LOOT COMPENDIUM';
let wikiCardPng = null;
function renderWikiCardSvg() {
  const fs = require('fs');
  const logo = fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo-dark.png')).toString('base64');
  const W = SITE_CARD_W;
  const H = SITE_CARD_H;
  const cx = W / 2;
  const FONT = "'Kode Mono', monospace";
  const titleSize = 80;
  const titleSpacing = 16;
  const tagSize = 28;
  const tagSpacing = 4;
  const tagWidth = WIKI_TAGLINE.length * (tagSize * 0.6 + tagSpacing);
  const logoSize = 50;
  const gap = 18;
  const rowWidth = logoSize + gap + tagWidth;
  const rowX = cx - rowWidth / 2;
  const rowY = H / 2 + 88;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs>
    <radialGradient id="glow" cx="50%" cy="42%" r="70%">
      <stop offset="0%" stop-color="#ffdf7a" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="${SITE_ACCENT}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="${SITE_ACCENT}"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <text x="${cx + titleSpacing / 2}" y="${H / 2 + 14}" text-anchor="middle" font-family="${FONT}" font-size="${titleSize}" font-weight="700" letter-spacing="${titleSpacing}" fill="${SITE_DARK}">JUST BUILD WIKI</text>
  <image x="${rowX}" y="${rowY - logoSize + 10}" width="${logoSize}" height="${logoSize}" xlink:href="data:image/png;base64,${logo}" href="data:image/png;base64,${logo}"/>
  <text x="${rowX + logoSize + gap}" y="${rowY}" font-family="${FONT}" font-size="${tagSize}" font-weight="700" letter-spacing="${tagSpacing}" fill="${SITE_DARK}">${WIKI_TAGLINE}</text>
</svg>`;
}
router.get('/wiki-card.png', (req, res) => {
  try {
    if (!wikiCardPng) wikiCardPng = renderPng(renderWikiCardSvg(), true);
    res.set('Cache-Control', 'public, max-age=3600');
    res.type('image/png').send(wikiCardPng);
  } catch (err) {
    console.error('[share] GET /share/wiki-card.png failed:', err);
    res.status(500).end();
  }
});
let wikiCardVersion = null;
function absoluteWikiCardUrl(req) {
  if (!wikiCardVersion) wikiCardVersion = require('crypto').createHash('sha1').update(renderWikiCardSvg()).digest('hex').slice(0, 8);
  return `${req.protocol}://${req.get('host')}/share/wiki-card.png?v=${wikiCardVersion}`;
}
router.absoluteWikiCardUrl = absoluteWikiCardUrl;

// GET /share/intro-card.png
//
// Link-preview card of /introduction, in that page's look: dark under a
// gold glow, the logo line, the page's headline and its
// fact strip (the numbers from Admin -> Site -> Introduction, so the
// card is drawn again whenever they change).
const { loadIntroStats } = require('../lib/intro-stats');
const introCards = new Map(); // stats as JSON -> { png, version }
function renderIntroCardSvg(stats) {
  const fs = require('fs');
  const logo = fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo-dark.png')).toString('base64');
  const W = SITE_CARD_W;
  const H = SITE_CARD_H;
  const MONO = "'Kode Mono', monospace";
  const SANS = `'${FONT_FAMILY}', sans-serif`;
  const X = 84;
  const facts = [
    [stats.legendaryEffects, 'LEGENDARY EFFECTS'],
    [stats.mythicEffects, 'MYTHIC EFFECTS'],
    [stats.petSpecies, 'PET SPECIES'],
    [stats.themes, 'THEMES']
  ];
  const colW = (W - 2 * X) / facts.length;
  const factsSvg = facts.map(([n, label], i) => {
    const x = X + i * colW;
    return `${i ? `<line x1="${x - 24}" y1="486" x2="${x - 24}" y2="556" stroke="#34343f" stroke-width="2"/>` : ''}
  <text x="${x}" y="522" font-family="${MONO}" font-size="46" font-weight="700" fill="#f1f1f4">${escapeXml(String(n))}</text>
  <text x="${x}" y="554" font-family="${MONO}" font-size="16" font-weight="600" letter-spacing="2.5" fill="#8a8a97">${label}</text>`;
  }).join('\n  ');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs>
    <radialGradient id="glow" cx="50%" cy="0%" r="75%">
      <stop offset="0%" stop-color="${SITE_ACCENT}" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="${SITE_ACCENT}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#08080b" stop-opacity="0"/>
      <stop offset="78%" stop-color="#08080b" stop-opacity="1"/>
    </linearGradient>
    <filter id="gold" x="0" y="0" width="1" height="1">
      <feFlood flood-color="${SITE_ACCENT}"/>
      <feComposite in2="SourceAlpha" operator="in"/>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#08080b"/>
  <rect width="${W}" height="${H}" fill="url(#fade)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <image x="${X}" y="66" width="44" height="44" filter="url(#gold)" xlink:href="data:image/png;base64,${logo}" href="data:image/png;base64,${logo}"/>
  <text x="${X + 62}" y="99" font-family="${MONO}" font-size="28" font-weight="700" letter-spacing="8" fill="#f1f1f4">JUST BUILD</text>
  <text x="${W - X}" y="98" text-anchor="end" font-family="${MONO}" font-size="17" font-weight="600" letter-spacing="3" fill="#8a8a97">JUST LOOT BUILD PLANNER</text>
  <text x="${X}" y="256" font-family="${SANS}" font-size="76" font-weight="700" letter-spacing="-2" fill="#f1f1f4">Build the character</text>
  <text x="${X}" y="346" font-family="${SANS}" font-size="76" font-weight="700" letter-spacing="-2" fill="#f1f1f4"><tspan fill="${SITE_ACCENT}">before</tspan> you grind for it</text>
  <text x="${X}" y="410" font-family="${SANS}" font-size="27" fill="#a6a6b3">Real stats and real fights, before you spend a single run.</text>
  <line x1="${X}" y1="462" x2="${W - X}" y2="462" stroke="#34343f" stroke-width="2"/>
  ${factsSvg}
</svg>`;
}
function introCard(stats) {
  const key = JSON.stringify([stats.legendaryEffects, stats.mythicEffects, stats.petSpecies, stats.themes]);
  let card = introCards.get(key);
  if (!card) {
    const svg = renderIntroCardSvg(stats);
    card = { png: renderPng(svg, true), version: require('crypto').createHash('sha1').update(svg).digest('hex').slice(0, 8) };
    if (introCards.size > 8) introCards.clear();
    introCards.set(key, card);
  }
  return card;
}
router.get('/intro-card.png', async (req, res) => {
  try {
    const card = introCard(await loadIntroStats(pool));
    res.set('Cache-Control', 'public, max-age=3600');
    res.type('image/png').send(card.png);
  } catch (err) {
    console.error('[share] GET /share/intro-card.png failed:', err);
    res.status(500).end();
  }
});
// Absolute URL of the Introduction card, for og:image on /introduction.
router.absoluteIntroCardUrl = (req, stats) => {
  try { return `${req.protocol}://${req.get('host')}/share/intro-card.png?v=${introCard(stats).version}`; }
  catch (err) { console.error('[share] the Introduction card failed:', err); return absoluteSiteCardUrl(req); }
};

// Version stamp for the card URL, derived from the SVG the card is drawn
// from. Discord, Slack and the rest cache a preview image by URL for days
// and will not re-fetch the same path after the artwork changes, which is
// why the old letterboxed card kept showing up after the redesign. The
// hash changes whenever the drawing does, so a new design always ships
// under a URL nothing has cached yet.
let siteCardVersion = null;
function getSiteCardVersion() {
  if (!siteCardVersion) {
    siteCardVersion = require('crypto')
      .createHash('sha1')
      .update(renderSiteCardSvg())
      .digest('hex')
      .slice(0, 8);
  }
  return siteCardVersion;
}

// Absolute URL of the site card, for og:image on "/" (see server/index.js).
function absoluteSiteCardUrl(req) {
  return `${req.protocol}://${req.get('host')}/share/site-card.png?v=${getSiteCardVersion()}`;
}
router.absoluteSiteCardUrl = absoluteSiteCardUrl;

// GET /share/build/:id
router.get('/build/:id', async (req, res) => {
  const { id } = req.params;

  try {
    // discord_username is the permanent snapshot taken at publish time;
    // u.display_name is that same builder's CURRENT nickname (if any)
    // "Build by:" in the preview should track a nickname change
    // immediately, same as it does everywhere else in the app (see
    // resolveDisplayName in server/lib/display-name.js), not stay
    // frozen to what the snapshot says.
    const { rows } = await pool.query(
      `SELECT cb.name, cb.mastery, cb.mastery_color, cb.equipment, cb.pet, cb.discord_username, cb.tag, cb.hunt_no, cb.site_tag, cb.dpr, cb.dpr_rounds, cb.lineup, u.display_name AS live_display_name
         FROM community_builds cb
         LEFT JOIN users u ON u.discord_id = cb.discord_id
        WHERE cb.id = $1`,
      [id]
    );

    if (!rows.length) {
      // Still a normal, bot-friendly HTML page - just without build
      // fields - so a stale/deleted-build link doesn't 500 in an embed.
      return res.status(404).render('share-build', {
        found: false,
        buildUrl: absoluteAppUrl(req, id)
      });
    }

    const row = rows[0];
    const formulas = await loadStatFormulas(pool);
    const masteryTags = computeMasteryTagsForEquipment(row.equipment, formulas);
    const legendaryEffects = getLegendaryEffectTags(row.equipment);

    res.render('share-build', {
      found: true,
      name: row.name || 'Untitled Build',
      archetype: row.mastery || '',
      archetypeColor: row.mastery_color || DEFAULT_ARCHETYPE_COLOR,
      masteryTags: masteryTags.map(t => t.label),
      legendaryEffects,
      tag: row.tag || null,
      lineupLabel: lineupKits(row.lineup).length ? lineupLabel(row.lineup) : '',
      lineupArchetypes: lineupKits(row.lineup).filter(kitHasGear).map(k => k.mastery || 'Kit').join(' · '),
      builderName: resolveDisplayName(row.live_display_name, row.discord_username),
      buildUrl: absoluteAppUrl(req, id),
      imageUrl: absoluteImageUrl(req, id)
    });
  } catch (err) {
    console.error('[share] GET /share/build/:id failed:', err);
    res.status(500).render('share-build', {
      found: false,
      buildUrl: absoluteAppUrl(req, id)
    });
  }
});

// GET /share/build/:id/image.png
//
// Dynamic OG-image card for the preview above: archetype color as the
// accent/background wash, build name, archetype, up to a few Build
// Masteries tags, and up to a few equipped Legendary/Mythic effect
// names (same "one tag per unique effect" set the app itself shows on
// a build card - see getEquippedEffectTagsForBuild in
// public/js/11-local-builds.js). Laid out as SVG, then rasterized to
// PNG with sharp before being sent - Discord (and most other
// link-preview unfurlers, including Twitter/X's card validator) will
// not render an SVG passed as og:image/twitter:image at all, only
// raster formats, so the SVG itself is never served directly.
router.get('/build/:id/image.png', async (req, res) => {
  const { id } = req.params;

  try {
    const { rows } = await pool.query(
      `SELECT cb.name, cb.mastery, cb.mastery_color, cb.equipment, cb.pet, cb.discord_username, cb.tag, cb.hunt_no, cb.site_tag, cb.dpr, cb.dpr_rounds, cb.lineup, u.display_name AS live_display_name
         FROM community_builds cb
         LEFT JOIN users u ON u.discord_id = cb.discord_id
        WHERE cb.id = $1`,
      [id]
    );

    if (!rows.length) {
      const svg = renderCardSvg({ name: 'Build not found', archetype: '', archetypeColor: DEFAULT_ARCHETYPE_COLOR, tags: [], builderName: '' });
      return res.status(404).type('image/png').send(renderPng(svg));
    }

    const row = rows[0];
    const formulas = await loadStatFormulas(pool);
    const masteryTags = computeMasteryTagsForEquipment(row.equipment, formulas).map(t => t.label);
    const legendaryEffects = getLegendaryEffectTags(row.equipment);

    const kits = lineupKits(row.lineup);
    const svg = kits.length ? renderLineupCardSvg({
      name: row.name || 'Untitled Lineup',
      lineup: row.lineup,
      kits,
      tag: row.tag || null,
      huntNo: row.hunt_no != null ? Number(row.hunt_no) : null,
      siteTag: row.site_tag || '',
      builderName: resolveDisplayName(row.live_display_name, row.discord_username)
    }) : renderCardSvg({
      name: row.name || 'Untitled Build',
      archetype: row.mastery || '',
      archetypeColor: row.mastery_color || DEFAULT_ARCHETYPE_COLOR,
      tags: masteryTags,
      legendaryEffects,
      tag: row.tag || null,
      huntNo: row.hunt_no != null ? Number(row.hunt_no) : null,
      siteTag: row.site_tag || '',
      dpr: row.dpr != null ? Number(row.dpr) : null,
      score: await buildPowerFor(row.equipment),
      avgPower: null,
      pet: row.pet || null,
      builderName: resolveDisplayName(row.live_display_name, row.discord_username)
    });

    // Link-preview bots re-fetch fairly aggressively; a short cache
    // keeps repeat unfurls of the same build cheap without ever
    // serving a stale card for more than a few minutes after an edit
    // (builds are otherwise immutable once published, so staleness
    // isn't really a concern here anyway).
    res.set('Cache-Control', 'public, max-age=300');
    res.type('image/png').send(renderPng(svg));
  } catch (err) {
    console.error('[share] GET /share/build/:id/image.png failed:', err);
    try {
      const svg = renderCardSvg({ name: 'Build not found', archetype: '', archetypeColor: DEFAULT_ARCHETYPE_COLOR, tags: [], builderName: '' });
      res.status(500).type('image/png').send(renderPng(svg));
    } catch (fallbackErr) {
      console.error('[share] fallback PNG render also failed:', fallbackErr);
      res.status(500).end();
    }
  }
});

// Builds the absolute "open this build in the app" URL both the
// meta-refresh/JS redirect and og:url point to. Uses the request's own
// host so this works unmodified across environments (local dev, Railway
// preview URLs, production domain) without needing an extra env var.
function absoluteAppUrl(req, id) {
  return `${req.protocol}://${req.get('host')}/?cbuild=${encodeURIComponent(id)}`;
}

// Absolute URL for this build's dynamic OG-image card (see GET
// /build/:id/image.png above). Same host-relative approach as
// absoluteAppUrl - og:image/twitter:image must be absolute URLs, a
// path alone won't unfurl.
function absoluteImageUrl(req, id) {
  return `${req.protocol}://${req.get('host')}/share/build/${encodeURIComponent(id)}/image.png`;
}

const DEFAULT_ARCHETYPE_COLOR = '#f4c430';

// Same "one tag per unique effect name, Legendary/Mythic only" set the
// app itself shows on a build card - see getEquippedEffectTagsForBuild
// in public/js/11-local-builds.js. Every matching equipped effect is
// included (the card's layout wraps chips onto as many rows as
// needed - see renderCardSvg below), not just a fixed handful.
function getLegendaryEffectTags(equipment) {
  const seen = new Set();
  const tags = [];
  (equipment || []).forEach(({ item } = {}) => {
    if (!item) return;
    const rarityKey = (item.rarityKey || '').toLowerCase();
    if (rarityKey !== 'legendary' && rarityKey !== 'mythic') return;
    const effectName = (item.effectName || '').trim();
    if (!effectName) return;
    const dedupeKey = effectName.toUpperCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    tags.push({ effectName, rarityKey });
  });
  return tags;
}

function escapeXml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&apos;'
  }[c]));
}

// Truncates to a max character length with an ellipsis, so a very long
// build name/tag can't overflow its fixed-width slot on the card.
function truncate(str, max) {
  const s = String(str || '');
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

// Rasterizes an SVG string to a PNG Buffer using the bundled font
// files (see FONT_DIR above) instead of whatever the host does or
// doesn't have installed system-wide.
function renderPng(svg, withKodeMono) {
  const fontFiles = [
    path.join(FONT_DIR, 'DejaVuSans.ttf'),
    path.join(FONT_DIR, 'DejaVuSans-Bold.ttf')
  ];
  if (withKodeMono) {
    fontFiles.push(path.join(FONT_DIR, 'KodeMono-Bold.ttf'), path.join(FONT_DIR, 'KodeMono-SemiBold.ttf'));
  }
  const resvg = new Resvg(svg, {
    font: {
      fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: withKodeMono ? 'Kode Mono' : FONT_FAMILY
    }
  });
  return resvg.render().asPng();
}

// Lays out a row of pill-shaped chips, wrapping onto additional rows
// once the running width would exceed the card's content area - used
// for both the Build Masteries tags and the Legendary/Mythic effect
// tags below, since either list can be arbitrarily long (e.g. a build
// with many equipped Legendary/Mythic items with distinct effects).
// Returns { svg, rows } so the caller can stack the next section
// beneath however many rows this one actually used.
function layoutChipRow({ items, startY, chipH, fontSize, charWidth, maxWidth, marginX, gapX, gapY, colorFor, textFor }) {
  let x = marginX;
  let y = startY;
  let rows = 1;
  const chips = [];

  items.forEach((item) => {
    const text = textFor(item);
    const w = 16 + text.length * charWidth;
    if (x + w > marginX + maxWidth && x > marginX) {
      x = marginX;
      y += chipH + gapY;
      rows += 1;
    }
    const c = colorFor(item);
    chips.push(`
      <rect x="${x}" y="${y}" width="${w}" height="${chipH}" rx="${chipH / 3.7}" fill="${c}" fill-opacity="0.16" stroke="${c}" stroke-opacity="0.55"/>
      <text x="${x + w / 2}" y="${y + chipH / 2 + fontSize * 0.36}" text-anchor="middle" font-family="__FONT__" font-size="${fontSize}" font-weight="700" fill="${c}">${escapeXml(text)}</text>
    `);
    x += w + gapX;
  });

  return { svg: chips.join(''), rows, endY: y + chipH };
}

const RARITY_COLORS = { legendary: '#ff8c1a', mythic: '#ff3d5e' };

// Same colors as the in-app .local-build-tag-badge[data-tag] CSS (see
// public/css/style.css) - keeps the OG-image card's PvP/PvE badge
// visually consistent with every other place the tag is shown
// in-app (Local Builds, Community Builds, Builder Profile, admin's
// user-local-builds modal).
const TAG_COLORS = { pvp: '#ff6b6b', pve: '#6ea8ff', dung: '#a78bfa', hunt: '#4ade80', raid: '#f5a623', map: '#2dd4bf' };
const TAG_LABELS = { pvp: 'PVP', pve: 'PVE', dung: 'DUNG', hunt: 'HUNT', raid: 'RAID', map: 'MAP' };
// Build Tag chip (e.g. "SEASON 2"): same gold as .build-site-tag in
// public/css/style.css.
const SITE_TAG_COLOR = '#f4c430';
const SITE_TAG_MIN_X = 170;

// Advance widths of DejaVu Sans Bold (server/assets/fonts), in font
// units (2048 per em), for ASCII 32-126 - read from the font's hmtx
// table with fontTools. Anything outside that range counts as the
// widest glyph ('W'), so an unknown character can only make the chip
// too roomy, never too tight.
const DEJAVU_BOLD_UPM = 2048;
const DEJAVU_BOLD_WIDEST = 2259;
const DEJAVU_BOLD_ASCII = [
  713, 934, 1067, 1716, 1425, 2052, 1786, 627, 936, 936, 1071, 1716, 778, 850, 778, 748,
  1425, 1425, 1425, 1425, 1425, 1425, 1425, 1425, 1425, 1425, 819, 819, 1716, 1716, 1716, 1188,
  2048, 1585, 1561, 1503, 1700, 1399, 1399, 1681, 1714, 762, 762, 1587, 1305, 2038, 1714, 1741,
  1501, 1741, 1577, 1475, 1397, 1663, 1585, 2259, 1579, 1483, 1485, 936, 748, 936, 1716, 1024,
  1024, 1382, 1466, 1214, 1466, 1389, 891, 1466, 1458, 702, 702, 1362, 702, 2134, 1458, 1407,
  1466, 1466, 1010, 1219, 979, 1458, 1335, 1892, 1321, 1335, 1192, 1458, 748, 1458, 1716
];
function badgeTextWidth(text, fontSize, letterSpacing) {
  let units = 0;
  let count = 0;
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    units += code >= 32 && code <= 126 ? DEJAVU_BOLD_ASCII[code - 32] : DEJAVU_BOLD_WIDEST;
    count++;
  }
  return units / DEJAVU_BOLD_UPM * fontSize + letterSpacing * count;
}

// Same per-element palette as the Glossary's ".gl-entry-tag.tag-<element>"
// classes (see public/css/style.css) and the in-app Build Masteries tags
// (public/js/04-equipment-slots.js BUILD_MASTERY_TAG_DEFS /
// BUILD_MASTERY_ITEM_COUNT_DEFS), keyed by the same tag label
// computeMasteryTagsForEquipment() returns - so e.g. "Frost Mastery"
// renders in the same blue here as everywhere else in the app, instead
// of every chip sharing the build's single archetype color.
const MASTERY_TAG_COLORS = {
  'Frost Mastery': '#7fd8ff',
  'Fire Mastery': '#ff9a3c',
  'Lightning Mastery': '#ffe94d',
  'Execute Mastery': '#b32020',
  'Bleed Mastery': '#ff4444',
  'Shadow Mastery': '#b478f2',
  'Holy Mastery': '#fff6a8',
  'Poison Mastery': '#4dd672',
  'Vampire Mastery': '#9c1f3f',
  'Thorns Mastery': '#a3a3a3'
};

// Renders the OG-image card (600px wide, height grows to fit however
// many Build Masteries / Legendary-Mythic effect chips a build has
// see layoutChipRow above - so a build with a lot of equipped
// Legendary/Mythic effects never gets any of them silently dropped)
// as raw SVG: a soft radial wash of the build's archetype color behind
// a dark panel, the build name, archetype label, then the two chip
// sections, then "Build by <name>" attribution. Text uses the bundled
// DejaVu Sans font (see FONT_DIR/renderPng above) so it always has a
// real font to draw with, regardless of the host.
// Compact damage number for the card: 999 · 1.2k · 504k · 1.1M · 9.7B
function formatCompact(n) {
  const v = Math.round(Number(n) || 0);
  const a = Math.abs(v);
  const r = (x, d) => String(Math.round(x * Math.pow(10, d)) / Math.pow(10, d));
  if (a < 1000) return String(v);
  if (a < 1e6) { const x = a / 1e3; return (x < 10 ? r(x, 1) : r(x, 0)) + 'k'; }
  if (a < 1e9) { const x = a / 1e6; return (x < 10 ? r(x, 1) : r(x, 0)) + 'M'; }
  if (a < 1e12) return r(a / 1e9, 1) + 'B';
  return r(a / 1e12, 2) + 'T';
}

// The build's Power as the app shows it on every build card and on the
// Equipment page (the game's Build Power, from the game code through the
// battle sim - public/js/51-build-power.js). The card used to show "GEAR
// LVL" (the average Item Level, which the game no longer shows) and "AVG
// POWER" by an older formula: 11,500 and 94,551 for a build the app
// called Power 11,615.
async function buildPowerFor(equipment) {
  try {
    const sim = require('./battle-sim');
    const slots = {};
    (Array.isArray(equipment) ? equipment : []).forEach((e) => { if (e && e.slotKey && e.item) slots[e.slotKey] = e.item; });
    if (!Object.keys(slots).length) return null;
    const r = await sim.buildPowerOf(sim.cleanSlots(slots), false);
    const v = r && Number(r.buildPower);
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch (err) {
    console.error('[share] build power failed:', err.message);
    return null;
  }
}

function buildScoreFromEquipment(equipment) {
  const eq = Array.isArray(equipment) ? equipment : [];
  const scores = eq.map((e) => {
    const raw = e && e.item ? e.item.score : null;
    const n = parseFloat(String(raw == null ? '' : raw).replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n : null;
  }).filter((n) => n !== null);
  if (!scores.length) return null;
  return Math.max(1, Math.round(scores.reduce((a, b) => a + b, 0) / scores.length));
}

const PET_CARRY_STRENGTH_PCT = { mythic: 100, legendary: 75, epic: 50, rare: 25, common: 0 };

const PET_COLOR = '#5ad1c8';

function petChipData(pet) {
  if (!pet || typeof pet !== 'object' || !pet.speciesId) return null;
  const species = String(pet.speciesId).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  const rarity = String(pet.rarity || '').toLowerCase();
  const rarityLabel = rarity ? rarity.charAt(0).toUpperCase() + rarity.slice(1) : '';
  const carry = pet.carryItem;
  const pct = PET_CARRY_STRENGTH_PCT[rarity];
  const carryEffect = carry && (carry.effectName || carry.name);
  return {
    species: rarityLabel ? `${species} (${rarityLabel} ${Number(pet.level) || 1})` : species,
    carry: carryEffect && pct ? `${carryEffect} ${pct}%` : ''
  };
}

// The pet row is deliberately unlike the Legendary/Mythic effect chips
// above it: its own "PET" label, a teal outline instead of a rarity
// colour, and the carried effect drawn with a dashed border and a paw
// glyph. A carried effect runs at a fraction of its strength and does
// not come from an equipped item, so it should never read as one.
function renderPetRowSvg({ pet, y, marginX, font }) {
  const data = petChipData(pet);
  if (!data) return { svg: '', endY: y };

  const labelW = 26;
  let x = marginX;
  const chipH = 22;
  const parts = [`<text x="${x}" y="${y + chipH / 2 + 3.5}" font-family="${font}" font-size="9" font-weight="700" letter-spacing="1.4" fill="#7c7c86">PET</text>`];
  x += labelW + 10;

  const chip = (text, dashed) => {
    const w = 16 + text.length * 5.9;
    const svg = `
      <rect x="${x}" y="${y}" width="${w}" height="${chipH}" rx="6" fill="${PET_COLOR}" fill-opacity="0.10" stroke="${PET_COLOR}" stroke-opacity="${dashed ? 0.7 : 0.5}"${dashed ? ' stroke-dasharray="4 3"' : ''}/>
      <text x="${x + w / 2}" y="${y + chipH / 2 + 3.6}" text-anchor="middle" font-family="${font}" font-size="10" font-weight="700" fill="${PET_COLOR}">${escapeXml(text)}</text>
    `;
    x += w + 7;
    return svg;
  };

  parts.push(chip(truncate(data.species, 30), false));
  if (data.carry) parts.push(chip('carries ' + truncate(data.carry, 24), true));
  return { svg: parts.join(''), endY: y + chipH };
}

// The badges in the card's top-right corner, right to left: PvP / PvE /
// DUNG / HUNT n, then the Build Tag.
function headerBadgesSvg({ tag, huntNo, siteTag, W, MARGIN_X, FONT }) {
  // PvP/PvE badge, top-right corner alongside "JUST BUILD" - only one
  // of the two ever renders (or neither, for an untagged build), same
  // "single classification" rule as everywhere else this tag shows up
  // (see server/db.js local_builds_tag_check / community_builds_tag_check).
  const tagColor = TAG_COLORS[tag];
  // HUNT carries the Hunt number it was saved for: "HUNT 12".
  const tagLabel = tag === 'hunt' && huntNo ? `HUNT ${huntNo}` : TAG_LABELS[tag];
  // Chips are laid out right to left from the corner: PvP/PvE first
  // (outermost, where it always was), then the Build Tag to its left,
  // as in the app where the Build Tag follows the PvP/PvE badge.
  const BADGE_FONT = 11;
  const BADGE_H = 24;
  const BADGE_Y = 34;
  const badgeChip = (label, fill, x, w) => `
      <rect x="${x}" y="${BADGE_Y}" width="${w}" height="${BADGE_H}" rx="${BADGE_H / 3.7}" fill="${fill}" fill-opacity="0.16" stroke="${fill}" stroke-opacity="0.55"/>
      <text x="${x + w / 2}" y="${BADGE_Y + BADGE_H / 2 + BADGE_FONT * 0.36}" text-anchor="middle" font-family="${FONT}" font-size="${BADGE_FONT}" font-weight="700" letter-spacing="0.5" fill="${fill}">${escapeXml(label)}</text>
    `;
  let badgeRight = W - MARGIN_X;
  let tagBadgeSvg = '';
  if (tagColor) {
    const w = 20 + tagLabel.length * 8;
    badgeRight -= w;
    tagBadgeSvg += badgeChip(tagLabel, tagColor, badgeRight, w);
    badgeRight -= 8;
  }
  // Upper-cased like the PvP/PvE chip, and measured with the font's
  // real advance widths: the admin types the text, and a flat
  // per-character guess let "WWWW..." run out of its box. Shortened
  // with an ellipsis if it would reach past SITE_TAG_MIN_X (clear of
  // "JUST BUILD").
  let siteTagLabel = String(siteTag || '').trim().toUpperCase();
  if (siteTagLabel) {
    const fits = label => 20 + badgeTextWidth(label, BADGE_FONT, 0.5) <= badgeRight - SITE_TAG_MIN_X;
    if (!fits(siteTagLabel)) {
      while (siteTagLabel.length > 1 && !fits(siteTagLabel + '…')) siteTagLabel = siteTagLabel.slice(0, -1);
      siteTagLabel = siteTagLabel.trimEnd() + '…';
    }
    const w = Math.ceil(20 + badgeTextWidth(siteTagLabel, BADGE_FONT, 0.5));
    badgeRight -= w;
    tagBadgeSvg += badgeChip(siteTagLabel, SITE_TAG_COLOR, badgeRight, w);
  }

  return tagBadgeSvg;
}

function renderCardSvg({ name, archetype, archetypeColor, tags, legendaryEffects, tag, huntNo, siteTag, builderName, dpr, score, avgPower, pet }) {
  const color = /^#[0-9a-fA-F]{3,8}$/.test(archetypeColor || '') ? archetypeColor : DEFAULT_ARCHETYPE_COLOR;
  const W = 600;
  const FONT = `'${FONT_FAMILY}', sans-serif`;
  const MARGIN_X = 40;
  const CONTENT_WIDTH = W - MARGIN_X * 2;

  const masteryTags = tags || [];
  const effectTags = legendaryEffects || [];

  const tagBadgeSvg = headerBadgesSvg({ tag, huntNo, siteTag, W, MARGIN_X, FONT });

  const masteryLayout = layoutChipRow({
    items: masteryTags,
    startY: 200,
    chipH: 26,
    fontSize: 11,
    charWidth: 6.4,
    maxWidth: CONTENT_WIDTH,
    marginX: MARGIN_X,
    gapX: 8,
    gapY: 8,
    colorFor: (label) => MASTERY_TAG_COLORS[label] || color,
    textFor: (label) => truncate(label, 22)
  });

  const effectLayout = layoutChipRow({
    items: effectTags,
    startY: masteryTags.length ? masteryLayout.endY + 12 : 200,
    chipH: 23,
    fontSize: 10,
    charWidth: 6,
    maxWidth: CONTENT_WIDTH,
    marginX: MARGIN_X,
    gapX: 7,
    gapY: 7,
    colorFor: (t) => RARITY_COLORS[t.rarityKey] || color,
    textFor: (t) => truncate(t.effectName, 20)
  });

  const chipsSvg = (masteryLayout.svg + effectLayout.svg).split('__FONT__').join(FONT);

  const chipsEndY = effectTags.length ? effectLayout.endY : (masteryTags.length ? masteryLayout.endY : 200);
  const petRow = renderPetRowSvg({ pet, y: chipsEndY + 14, marginX: MARGIN_X, font: FONT });
  const footerY = (petRow.svg ? petRow.endY : chipsEndY) + 38;
  const H = footerY + 30;

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="wash" cx="18%" cy="12%" r="90%">
      <stop offset="0%" stop-color="${color}" stop-opacity="0.35"/>
      <stop offset="45%" stop-color="${color}" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#0a0a0d" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#0a0a0d"/>
  <rect width="${W}" height="${H}" fill="url(#wash)"/>
  <rect x="0" y="0" width="5" height="${H}" fill="${color}"/>

  <text x="40" y="65" font-family="${FONT}" font-size="11" font-weight="700" letter-spacing="2" fill="${color}">JUST BUILD</text>
  ${tagBadgeSvg}

  <text x="40" y="115" font-family="${FONT}" font-size="29" font-weight="700" fill="#f2f2f5">${escapeXml(truncate(name, Number.isFinite(dpr) && Number.isFinite(score) ? 16 : (Number.isFinite(dpr) || Number.isFinite(score) ? 24 : 30)))}</text>

  ${archetype ? `<text x="40" y="143" font-family="${FONT}" font-size="14" font-weight="700" fill="${color}">${escapeXml(archetype)}</text>` : ''}
  ${Number.isFinite(dpr) ? `<text x="${W - MARGIN_X}" y="115" text-anchor="end" font-family="${FONT}" font-size="10" font-weight="700" letter-spacing="1.5" fill="#9a9aa4">DPR</text>
  <text x="${W - MARGIN_X}" y="143" text-anchor="end" font-family="${FONT}" font-size="24" font-weight="700" fill="${color}">${escapeXml(formatCompact(dpr))}</text>` : ''}
  ${Number.isFinite(score) ? `<text x="${W - MARGIN_X - (Number.isFinite(dpr) ? 135 : 0)}" y="115" text-anchor="end" font-family="${FONT}" font-size="10" font-weight="700" letter-spacing="1.5" fill="#9a9aa4">POWER</text>
  <text x="${W - MARGIN_X - (Number.isFinite(dpr) ? 135 : 0)}" y="143" text-anchor="end" font-family="${FONT}" font-size="24" font-weight="700" fill="#f2f2f5">${escapeXml(Math.round(score).toLocaleString('en-US'))}</text>` : ''}
  ${Number.isFinite(avgPower) ? `<text x="${W - MARGIN_X - (Number.isFinite(dpr) ? 135 : 0)}" y="166" text-anchor="end" font-family="${FONT}" font-size="10" font-weight="700" letter-spacing="1.2" fill="#9a9aa4">AVG POWER <tspan fill="${color}" font-size="12">${escapeXml(Math.round(avgPower).toLocaleString('en-US'))}</tspan></text>` : ''}

  ${chipsSvg}
  ${petRow.svg}

  <text x="40" y="${footerY}" font-family="${FONT}" font-size="11" fill="#9a9aa4">Build by ${escapeXml(truncate(builderName || 'Unknown', 26))}</text>
</svg>`;
}

// ---- PvP / Dungeon lineup (3 kits, see public/js/46-equipment-lineup.js) ----

function lineupKits(lineup) {
  return lineup && Array.isArray(lineup.kits) ? lineup.kits.filter(k => k && typeof k === 'object').slice(0, lineup.mode === 'raid' ? 5 : 3) : [];
}

function kitHasGear(k) {
  return !!(k && Array.isArray(k.equipment) && k.equipment.length);
}

function lineupLabel(lineup) {
  return lineup && lineup.mode === 'dungeon' ? 'DUNGEON LINEUP' : (lineup && lineup.mode === 'raid' ? 'RAID WARS LINEUP' : (lineup && lineup.mode === 'map' ? 'MAP LINEUP' : 'ARENA LINEUP'));
}

// Same frame as renderCardSvg (wash, "JUST BUILD", corner badges, name,
// "Lineup by"), with the archetype line replaced by the lineup badge
// and the chip sections by one card per kit: its number, its archetype
// one school per line (each in that school's colour), and under a rule
// the kit's Mythic effect and how many Legendary effects it carries.
// School colours: MASTERY_TAG_COLORS, the two darkest lifted so they
// read on the black card.
const SCHOOL_WORD_COLORS = {
  FIRE: '#ff9a3c', FROST: '#7fd8ff', LIGHTNING: '#ffe94d', EXECUTE: '#e0484f', BLEED: '#ff5a5a',
  SHADOW: '#b478f2', HOLY: '#fff6a8', POISON: '#4dd672', VAMPIRE: '#e0507a', THORNS: '#bdbdc4'
};
function renderLineupCardSvg({ name, lineup, kits, tag, huntNo, siteTag, builderName }) {
  const colorOf = (c) => (/^#[0-9a-fA-F]{3,8}$/.test(c || '') ? c : DEFAULT_ARCHETYPE_COLOR);
  // Neutral, like the lineup cards in the app: no wash for PvP (black),
  // a white wash for Dungeon; light grey text accents either way.
  const isDung = lineup && lineup.mode === 'dungeon';
  const color = '#e6e6ea';
  const washColor = isDung ? '#ffffff' : '#000000';
  const W = 600;
  const FONT = `'${FONT_FAMILY}', sans-serif`;
  // (Raid Wars: five narrower cards - less margin, gap and padding)
  const isRaid = !!(lineup && lineup.mode === 'raid');
  const MARGIN_X = isRaid ? 24 : 40;
  const GAP = isRaid ? 7 : 12;
  const COLS = isRaid ? 5 : 3;
  const colW = (W - MARGIN_X * 2 - GAP * (COLS - 1)) / COLS;
  const TOP = 170;
  const PAD = isRaid ? 9 : 14;
  // A kit's label: its Raid Wars role, a Map build, else KIT N.
  const RAID_SLOT = ['TANK', 'HEALER', 'DAMAGE 1', 'DAMAGE 2', 'DAMAGE 3'];
  const kitLabel = (i) => (isRaid ? RAID_SLOT[i] || `KIT ${i + 1}` : lineup && lineup.mode === 'map' ? `BUILD ${i + 1}` : `KIT ${i + 1}`);
  const NAME_FONT = 19;
  // DejaVu Sans Bold capitals average ~0.72em: a long school name gets
  // a smaller size rather than running out of its card.
  const nameSize = (word) => Math.min(NAME_FONT, Math.floor((colW - PAD * 2) / (Math.max(1, word.length) * 0.72)));
  const words = (text) => {
    const w = String(text || '').trim().split(/\s+/).filter(Boolean);
    // An archetype is two schools; anything longer keeps its first two
    // words on line one so the card never grows past three lines.
    return w.length > 3 ? [w.slice(0, 2).join(' '), w.slice(2).join(' ')] : (w.length ? w : ['']);
  };

  const cards = [];
  let maxNameLines = 1;
  for (let i = 0; i < COLS; i++) {
    const k = kits[i] || null;
    const empty = !kitHasGear(k);
    const lines = words(empty ? 'Empty' : (k.mastery || 'Kit ' + (i + 1)));
    maxNameLines = Math.max(maxNameLines, lines.length);
    const fx = empty ? [] : getLegendaryEffectTags(k.equipment);
    const mythic = fx.find((t) => t.rarityKey === 'mythic');
    const legendary = fx.filter((t) => t.rarityKey === 'legendary').length;
    const kc = colorOf(k && k.masteryColor);
    // Number, top bar and strip: the first school's (lifted) colour, so a
    // dark kit colour (Vampire, Execute) still reads on the black card.
    const accent = SCHOOL_WORD_COLORS[String(lines[0]).toUpperCase()] || kc;
    cards.push({ i, k, empty, lines, mythic, legendary, kc, accent });
  }
  const nameTop = TOP + 44;
  const lineH = NAME_FONT + 6;
  const ruleY = nameTop + maxNameLines * lineH - 2;
  const hasInfo = cards.some((c) => c.mythic || c.legendary);
  const colH = (ruleY - TOP) + (hasInfo ? 46 : 14);

  const cardSvg = cards.map((c) => {
    const x = MARGIN_X + c.i * (colW + GAP);
    const gid = `kitg${c.i}`;
    const out = [];
    out.push(`<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${c.kc}" stop-opacity="${c.empty ? 0.04 : 0.2}"/>
      <stop offset="100%" stop-color="${c.kc}" stop-opacity="${c.empty ? 0.02 : 0.03}"/>
    </linearGradient></defs>`);
    out.push(`<rect x="${x}" y="${TOP}" width="${colW}" height="${colH}" rx="12" fill="url(#${gid})" stroke="${c.kc}" stroke-opacity="${c.empty ? 0.15 : 0.45}"/>`);
    // Colour bar along the whole top edge, clipped to the card's rounded corners.
    if (!c.empty) out.push(`<clipPath id="kitc${c.i}"><rect x="${x}" y="${TOP}" width="${colW}" height="${colH}" rx="12"/></clipPath>
  <rect x="${x}" y="${TOP}" width="${colW}" height="4" fill="${c.accent}" clip-path="url(#kitc${c.i})"/>`);
    // Kit number: a small filled circle and "KIT".
    out.push(`<circle cx="${x + PAD + 9}" cy="${TOP + 22}" r="9" fill="${c.empty ? '#3a3a42' : c.accent}" fill-opacity="${c.empty ? 1 : 0.9}"/>`);
    out.push(`<text x="${x + PAD + 9}" y="${TOP + 26}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" fill="#0a0a0d">${c.i + 1}</text>`);
    out.push(`<text x="${x + PAD + 22}" y="${TOP + 26}" font-family="${FONT}" font-size="${isRaid ? 8 : 9.5}" font-weight="700" letter-spacing="${isRaid ? 0.6 : 1.6}" fill="#8a8a94">${kitLabel(c.i)}</text>`);
    c.lines.forEach((line, li) => {
      const word = line.toUpperCase();
      const fill = c.empty ? '#5c5c66' : (SCHOOL_WORD_COLORS[word] || c.kc);
      out.push(`<text x="${x + PAD}" y="${nameTop + li * lineH + NAME_FONT - 4}" font-family="${FONT}" font-size="${nameSize(word)}" font-weight="700" fill="${fill}">${escapeXml(word)}</text>`);
    });
    if (hasInfo) {
      out.push(`<rect x="${x + PAD}" y="${ruleY + 6}" width="${colW - PAD * 2}" height="1" fill="#ffffff" fill-opacity="0.1"/>`);
      // (the text kept inside its card: about 0.62em a character)
      const fit = (size) => Math.max(6, Math.floor((colW - PAD * 2) / (size * 0.62)));
      const mSize = isRaid ? 9 : 10.5, lSize = isRaid ? 8.5 : 9.5;
      if (c.mythic) out.push(`<text x="${x + PAD}" y="${ruleY + 24}" font-family="${FONT}" font-size="${mSize}" font-weight="700" fill="${RARITY_COLORS.mythic}">${escapeXml(truncate(c.mythic.effectName, Math.min(17, fit(mSize))))}</text>`);
      if (c.legendary) out.push(`<text x="${x + PAD}" y="${ruleY + 38}" font-family="${FONT}" font-size="${lSize}" fill="#9a9aa4">${escapeXml(isRaid ? `${c.legendary} Legendary` : `${c.legendary} Legendary effect${c.legendary === 1 ? '' : 's'}`)}</text>`);
    }
    return out.join('\n  ');
  }).join('\n  ');

  const footerY = TOP + colH + 34;
  const H = Math.max(315, footerY + 34);
  const stripe = `<rect x="0" y="0" width="5" height="${H}" fill="${isDung ? '#ffffff' : '#2a2a30'}"/>`;
  const label = lineupLabel(lineup);
  // The three kit colours as a thin strip under the name, so the card
  // reads as this lineup even at thumbnail size.
  const strip = cards.map((c, i) => `<rect x="${40 + i * 30}" y="${H - 22}" width="26" height="3" rx="1.5" fill="${c.empty ? '#3a3a42' : c.accent}"/>`).join('');

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="wash" cx="18%" cy="12%" r="90%">
      <stop offset="0%" stop-color="${washColor}" stop-opacity="${isDung ? 0.22 : 0}"/>
      <stop offset="45%" stop-color="${washColor}" stop-opacity="${isDung ? 0.07 : 0}"/>
      <stop offset="100%" stop-color="#0a0a0d" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#0a0a0d"/>
  <rect width="${W}" height="${H}" fill="url(#wash)"/>
  ${stripe}

  <text x="40" y="65" font-family="${FONT}" font-size="11" font-weight="700" letter-spacing="2" fill="${color}">JUST BUILD</text>
  ${headerBadgesSvg({ tag, huntNo, siteTag, W, MARGIN_X, FONT })}

  <text x="40" y="115" font-family="${FONT}" font-size="29" font-weight="700" fill="#f2f2f5">${escapeXml(truncate(name, 30))}</text>
  <text x="40" y="143" font-family="${FONT}" font-size="11" font-weight="700" letter-spacing="1.6" fill="${color}">${label}</text>
  ${cardSvg}

  <text x="40" y="${footerY}" font-family="${FONT}" font-size="11" fill="#9a9aa4">Lineup by ${escapeXml(truncate(builderName || 'Unknown', 26))}</text>
  ${strip}
</svg>`;
}

// ---- Short links: /b/:id (server/routes/share-links.js) ----
// The same preview and card as a published build, read from the stored
// build code instead of community_builds. Mounted at the site root
// (server/index.js) so the link stays short.
async function shortLinkBuild(id) {
  const { rows } = await pool.query(
    `SELECT sl.code, u.username, u.display_name
       FROM share_links sl LEFT JOIN users u ON u.discord_id = sl.created_by
      WHERE sl.id = $1`,
    [String(id)]
  );
  if (!rows.length) return null;
  return buildFromCode(rows[0].code, rows[0].username ? resolveDisplayName(rows[0].display_name, rows[0].username) : '');
}
// A build code (Export / a link's ?build=) as { name, mastery, equipment,
// pet, lineup, builderName }, or null.
function buildFromCode(code, builderName) {
  const p = require('./share-links').decodeBuildCode(code);
  if (!p) return null;
  const items = Array.isArray(p) ? p : p.items;
  const equipmentOf = (map) => Object.entries(map || {}).filter(([, i]) => items[i] && items[i].name).map(([slotKey, i]) => ({ slotKey, item: items[i] }));
  const lineup = p.lineup && Array.isArray(p.lineup.kits) && p.lineup.kits.length ? {
    mode: ['dungeon', 'raid', 'map'].includes(p.lineup.mode) ? p.lineup.mode : 'pvp',
    kits: p.lineup.kits.slice(0, p.lineup.mode === 'raid' ? 5 : 3).map((k) => ({ mastery: k.mastery || '', masteryColor: k.masteryColor || '', equipment: equipmentOf(k.equipped), pet: k.pet || null }))
  } : null;
  return {
    name: (typeof p.name === 'string' && p.name.trim()) || (lineup ? 'Shared lineup' : 'Shared build'),
    mastery: typeof p.mastery === 'string' ? p.mastery : '',
    masteryColor: typeof p.masteryColor === 'string' ? p.masteryColor : '',
    equipment: Array.isArray(p) ? [] : equipmentOf(p.equipped),
    pet: Array.isArray(p) ? null : p.pet || null,
    lineup,
    builderName: builderName || ''
  };
}
router.shortLinkBuild = shortLinkBuild;
router.buildFromCode = buildFromCode;
const shortAppUrl = (req, id) => `${req.protocol}://${req.get('host')}/?sb=${encodeURIComponent(id)}`;
const shortImageUrl = (req, id) => `${req.protocol}://${req.get('host')}/b/${encodeURIComponent(id)}/image.png`;

// ---- A sharing group's invite link (/g/<token>) ----
// The page link previews read: the group's name, owner, members and
// builds on a card in the Introduction card's look, then on to the app,
// which asks to join (public/js/52-sharing-groups.js). Whoever holds the
// link sees those four things and nothing else of the group.
async function inviteGroup(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{10,64}$/.test(token)) return null;
  const { rows } = await pool.query(
    `SELECT g.name, g.color, g.password_hash IS NOT NULL AS locked, u.username, u.display_name,
            (SELECT count(*)::int FROM sharing_group_members m WHERE m.group_id = g.id) AS members,
            (SELECT count(*)::int FROM sharing_group_builds s JOIN sharing_group_members m ON m.group_id = s.group_id AND m.discord_id = s.discord_id WHERE s.group_id = g.id) AS builds
       FROM sharing_groups g LEFT JOIN users u ON u.discord_id = g.owner_id WHERE g.invite_token = $1`, [token]);
  if (!rows[0]) return null;
  const r = rows[0];
  return { name: r.name, color: r.color || null, owner: resolveDisplayName(r.display_name, r.username) || 'Unknown', members: r.members, builds: r.builds, locked: r.locked };
}
function renderGroupCardSvg(g) {
  const fs = require('fs');
  const logo = fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo-dark.png')).toString('base64');
  const W = SITE_CARD_W;
  const H = SITE_CARD_H;
  const MONO = "'Kode Mono', monospace";
  const SANS = `'${FONT_FAMILY}', sans-serif`;
  const X = 84;
  // (the group's own colour, else the site's gold)
  const ACC = g && /^#[0-9a-f]{6}$/i.test(g.color || '') ? g.color : SITE_ACCENT;
  // The name on one line: smaller as it gets longer, cut at 40 (the
  // most a group's name can have).
  const name = g ? g.name : 'Invite not found';
  const nameSize = name.length <= 14 ? 96 : name.length <= 20 ? 80 : name.length <= 28 ? 60 : 40;
  const facts = g ? [[g.members, g.members === 1 ? 'MEMBER' : 'MEMBERS'], [g.builds, g.builds === 1 ? 'SHARED BUILD' : 'SHARED BUILDS']] : [];
  const factsSvg = facts.map(([n, label], i) => {
    const x = X + i * 300;
    return `${i ? `<line x1="${x - 30}" y1="486" x2="${x - 30}" y2="556" stroke="#34343f" stroke-width="2"/>` : ''}
  <text x="${x}" y="522" font-family="${MONO}" font-size="46" font-weight="700" fill="#f1f1f4">${escapeXml(String(n))}</text>
  <text x="${x}" y="554" font-family="${MONO}" font-size="16" font-weight="600" letter-spacing="2.5" fill="#8a8a97">${label}</text>`;
  }).join('\n  ');
  const sub = g ? `Owned by ${g.owner}` : 'This invite link is no longer valid.';
  const lock = g && g.locked ? `<text x="${W - X}" y="540" text-anchor="end" font-family="${MONO}" font-size="17" font-weight="600" letter-spacing="3" fill="${ACC}">PASSWORD NEEDED</text>` : '';
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs>
    <radialGradient id="glow" cx="50%" cy="0%" r="75%">
      <stop offset="0%" stop-color="${ACC}" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="${ACC}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#08080b" stop-opacity="0"/>
      <stop offset="78%" stop-color="#08080b" stop-opacity="1"/>
    </linearGradient>
    <filter id="gold" x="0" y="0" width="1" height="1">
      <feFlood flood-color="${ACC}"/>
      <feComposite in2="SourceAlpha" operator="in"/>
    </filter>
  </defs>
  <rect width="${W}" height="${H}" fill="#08080b"/>
  <rect width="${W}" height="${H}" fill="url(#fade)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect width="${W}" height="10" fill="${ACC}"/>
  <image x="${X}" y="66" width="44" height="44" filter="url(#gold)" xlink:href="data:image/png;base64,${logo}" href="data:image/png;base64,${logo}"/>
  <text x="${X + 62}" y="99" font-family="${MONO}" font-size="28" font-weight="700" letter-spacing="8" fill="#f1f1f4">JUST BUILD</text>
  <text x="${W - X}" y="98" text-anchor="end" font-family="${MONO}" font-size="17" font-weight="600" letter-spacing="3" fill="#8a8a97">SHARING GROUP INVITE</text>
  <text x="${X}" y="232" font-family="${MONO}" font-size="20" font-weight="700" letter-spacing="5" fill="${ACC}">YOU ARE INVITED TO</text>
  <text x="${X}" y="${250 + nameSize}" font-family="${SANS}" font-size="${nameSize}" font-weight="700" letter-spacing="-1" fill="#f1f1f4">${escapeXml(name)}</text>
  <text x="${X}" y="418" font-family="${SANS}" font-size="28" fill="#a6a6b3">${escapeXml(sub)}</text>
  <line x1="${X}" y1="462" x2="${W - X}" y2="462" stroke="#34343f" stroke-width="2"/>
  ${factsSvg}
  ${lock}
</svg>`;
}
router.groupPage = async (req, res) => {
  const token = String(req.params.token || '');
  const ok = /^[A-Za-z0-9_-]{10,64}$/.test(token);
  const base = `${req.protocol}://${req.get('host')}`;
  const appUrl = ok ? `${base}/?sg=${token}` : `${base}/`;
  try {
    const g = ok ? await inviteGroup(token) : null;
    // (the image's address changes with what it shows, so a preview is not stale)
    const v = g ? require('crypto').createHash('sha1').update('nogrid' + JSON.stringify(g)).digest('hex').slice(0, 8) : '0';
    res.status(g ? 200 : 404).render('share-group', { group: g, appUrl, imageUrl: `${base}/g/${encodeURIComponent(token)}/image.png?v=${v}` });
  } catch (err) {
    console.error('[share] GET /g/:token failed:', err);
    res.redirect(appUrl);
  }
};
router.groupImage = async (req, res) => {
  try {
    const g = await inviteGroup(String(req.params.token || ''));
    res.set('Cache-Control', 'public, max-age=300');
    res.status(g ? 200 : 404).type('image/png').send(renderPng(renderGroupCardSvg(g), true));
  } catch (err) {
    console.error('[share] GET /g/:token/image.png failed:', err);
    res.status(500).end();
  }
};

router.shortPage = async (req, res) => {
  const { id } = req.params;
  try {
    const b = await shortLinkBuild(id);
    if (!b) return res.status(404).render('share-build', { found: false, buildUrl: shortAppUrl(req, id) });
    const formulas = await loadStatFormulas(pool);
    res.render('share-build', {
      found: true,
      name: b.name,
      archetype: b.mastery,
      archetypeColor: b.masteryColor || DEFAULT_ARCHETYPE_COLOR,
      masteryTags: computeMasteryTagsForEquipment(b.equipment, formulas).map(t => t.label),
      legendaryEffects: getLegendaryEffectTags(b.equipment),
      tag: null,
      lineupLabel: lineupKits(b.lineup).length ? lineupLabel(b.lineup) : '',
      lineupArchetypes: lineupKits(b.lineup).filter(kitHasGear).map(k => k.mastery || 'Kit').join(' · '),
      builderName: b.builderName,
      buildUrl: shortAppUrl(req, id),
      imageUrl: shortImageUrl(req, id)
    });
  } catch (err) {
    console.error('[share] GET /b/:id failed:', err);
    res.status(500).render('share-build', { found: false, buildUrl: shortAppUrl(req, id) });
  }
};

router.shortImage = async (req, res) => {
  try {
    const b = await shortLinkBuild(req.params.id);
    if (!b) {
      const svg = renderCardSvg({ name: 'Build not found', archetype: '', archetypeColor: DEFAULT_ARCHETYPE_COLOR, tags: [], builderName: '' });
      return res.status(404).type('image/png').send(renderPng(svg));
    }
    const formulas = await loadStatFormulas(pool);
    const kits = lineupKits(b.lineup);
    const svg = kits.length ? renderLineupCardSvg({
      name: b.name, lineup: b.lineup, kits, tag: null, huntNo: null, siteTag: '', builderName: b.builderName
    }) : renderCardSvg({
      name: b.name,
      archetype: b.mastery,
      archetypeColor: b.masteryColor || DEFAULT_ARCHETYPE_COLOR,
      tags: computeMasteryTagsForEquipment(b.equipment, formulas).map(t => t.label),
      legendaryEffects: getLegendaryEffectTags(b.equipment),
      tag: null, huntNo: null, siteTag: '', dpr: null,
      score: await buildPowerFor(b.equipment),
      avgPower: null,
      pet: b.pet,
      builderName: b.builderName
    });
    // (a link's build never changes)
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('image/png').send(renderPng(svg));
  } catch (err) {
    console.error('[share] GET /b/:id/image.png failed:', err);
    res.status(500).end();
  }
};

// For a preview / test render outside a request.
router.renderLineupCardSvg = renderLineupCardSvg;
router.renderPng = renderPng;
module.exports = router;
