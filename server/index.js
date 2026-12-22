// server/index.js
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const { ensureSchema, pool: dbPool } = require('./db');
const { loadIntroStats } = require('./lib/intro-stats');
const { attachSession, requireAdmin } = require('./middleware/auth');
const { serveMinified } = require('./lib/minify-assets');
const authRoutes = require('./routes/auth');
const catalogRoutes = require('./routes/catalog');
const accessRoutes = require('./routes/access');
const formulasRoutes = require('./routes/formulas');
const affixPoolsRoutes = require('./routes/affix-pools');
const glossaryRoutes = require('./routes/glossary');
const communityBuildsRoutes = require('./routes/community-builds');
const localBuildsRoutes = require('./routes/local-builds');
const siteSettingsRoutes = require('./routes/site-settings');
const appVersion = require('./lib/app-version');
const changelogRoutes = require('./routes/changelog');
const shareRoutes = require('./routes/share');
const guildsRoutes = require('./routes/guilds');
const shopRoutes = require('./routes/shop');
const spinsRoutes = require('./routes/spins');
const chatRoutes = require('./routes/chat');
const battleSimRoutes = require('./routes/battle-sim');
const presenceRoutes = require('./routes/presence');
const wikiRoutes = require('./routes/wiki');
const bans = require('./lib/bans');
const siteActivity = require('./lib/site-activity');
const { dailyRewardStatus } = require('./lib/daily-reward');
const battleSim = require('./battle-sim');
const chatHub = require('./lib/chat-hub');

const app = express();
const PORT = process.env.PORT || 3000;

// Railway (like Heroku/most PaaS) terminates HTTPS at its own edge proxy
// and forwards plain HTTP to this container. Without this, Express has
// no way to know the original request was HTTPS, which breaks anything
// relying on req.secure - including our session cookie's `secure: true`
// flag in production, which browsers silently refuse to store/send
// unless they see it come from a page they consider HTTPS-served.
app.set('trust proxy', 1);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
// ?v= on every script/stylesheet URL in the views (server/lib/app-version.js).
Object.defineProperty(app.locals, 'assetVersion', { get: appVersion.getAppVersion, enumerable: true });

// ---- Security headers ----
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // jsDelivr + wasm: Tesseract.js for Items -> Inventory's screenshot
        // import (public/js/47-item-ocr.js), read on the device.
        scriptSrc: ["'self'", 'https://cdn.jsdelivr.net', "'wasm-unsafe-eval'"],
        workerSrc: ["'self'", 'blob:', 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://cdn.discordapp.com', 'https://img.buymeacoffee.com'],
        // 'self' alone doesn't cover the WS/WSS scheme even when the
        // host matches - the live chat socket (server/lib/chat-hub.js,
        // public/js/24-chat.js) needs its scheme listed explicitly.
        connectSrc: ["'self'", 'ws:', 'wss:', 'https://cdn.jsdelivr.net', 'blob:', 'data:']
      }
    }
  })
);

app.use(cookieParser());

// Buy me a coffee webhook (server/lib/bmc.js): needs the raw body for its
// signature, so it sits before express.json.
const bmc = require('./lib/bmc');
app.post('/api/bmc/webhook', express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!process.env.BMC_WEBHOOK_SECRET) return res.status(503).json({ error: 'BMC_WEBHOOK_SECRET is not set.' });
  if (!bmc.verifyWebhook(raw, req.get('x-signature-sha256'))) return res.status(401).json({ error: 'Bad signature.' });
  try {
    res.json({ ok: true, ...(await bmc.recordWebhook(raw)) });
  } catch (err) {
    console.error('[bmc] webhook failed:', err.message);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Could not record the payment.' });
  }
});

// Local Builds sync whole builds (a lineup, a full inventory): a larger
// body than the rest of the API (parsed here, the global parser skips it).
app.use('/api/local-builds', express.json({ limit: '8mb' }));
app.use(express.json({ limit: '1mb' }));

// Reads the session cookie (if any) into req.discordId / req.isAdmin on
// every request - cheap (no DB call), so safe to run globally.
app.use(attachSession);

// Banned accounts get the Access Revoked page and a 403 from the API
// (server/lib/bans.js). In-memory check, no DB call.
app.use(bans.blockBanned);

// Maintenance mode (Admin Panel -> Site): everyone but admins gets the
// offline page / a 503 (server/lib/maintenance.js). In-memory flag.
const maintenance = require('./lib/maintenance');
app.get('/api/maintenance', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ maintenance: maintenance.isMaintenance(), bypass: !!req.isAdmin });
});
app.use(maintenance.blockDuringMaintenance);

// ---- API routes ----
app.use('/api/auth', authRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/access', accessRoutes);
app.use('/api/formulas', formulasRoutes);
app.use('/api/affix-pools', affixPoolsRoutes);
app.use('/api/glossary-overrides', glossaryRoutes);
app.use('/api/community-builds', communityBuildsRoutes);
app.use('/api/local-builds', localBuildsRoutes);
app.use('/api/sharing-groups', require('./routes/sharing-groups'));
app.use('/api/share-links', require('./routes/share-links'));
app.use('/api/site-settings', siteSettingsRoutes);
app.use('/api/changelog', changelogRoutes);
app.use('/api/guilds', guildsRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/spins', spinsRoutes);
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/market', require('./routes/market'));
app.use('/api/chat', chatRoutes);
app.use('/api/battle-sim', battleSimRoutes);
app.use('/api/presence', presenceRoutes);
// Buy me a coffee in the menu: link and live supporter count.
app.get('/api/bmc', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(bmc.publicInfo());
});
// ---- Wiki (server/routes/wiki.js) ----
// Public like the rest of the site: /wiki pages, /api/wiki edits, the
// wiki's own CSS / JS.
app.use('/api/wiki', wikiRoutes.api);
app.use('/wiki-assets', wikiRoutes.assets);
app.use('/wiki', wikiRoutes.pages);
app.use('/api/daily-reward', require('./routes/daily-reward'));
app.use('/api/overseer', require('./routes/overseer'));
// ---- Public share-link previews ----
//
// Deliberately mounted OUTSIDE /api and before the closed-beta gate
// below: this is the one part of the site link-preview bots (Discord,
// Slack, Twitter/X, ...) and logged-out visitors following a shared
// link can reach without a session. See server/routes/share.js for what
// it does and does not expose.
app.use('/share', shareRoutes);
// Short share links of builds that are not published (routes/share-links.js).
// A sharing group's invite link: a page link previews can read (its
// card: /g/<token>/image.png), then on to the app, which asks to join
// (server/routes/share.js, public/js/52-sharing-groups.js).
app.get('/g/:token', shareRoutes.groupPage);
app.get('/g/:token/image.png', shareRoutes.groupImage);
app.get('/b/:id', shareRoutes.shortPage);
app.get('/b/:id/image.png', shareRoutes.shortImage);
// ---- Closed-beta gate ----
//
// Everything under /js, /css, /icons is the actual application code and
// game data (item names, affixes, glossary text) - during closed
// testing that's exactly what we don't want a logged-out or
// not-yet-approved visitor to see, even via the Network tab. So static
// files are mounted BEHIND the same access check as the page itself,
// not via express.static() at the top level.
//
// hasConfirmedAccess is backed by a short-lived cache (server/lib/access-cache.js)
// so one page load's dozen-plus parallel asset requests don't each hit
// the database - see that file for details.
const accessCache = require('./lib/access-cache');

async function hasConfirmedAccess(req) {
  if (!req.discordId) return false;
  if (req.isAdmin) return true;

  const cached = accessCache.get(req.discordId);
  if (cached !== undefined) return cached;

  const { pool } = require('./db');
  try {
    const { rows } = await pool.query(
      'SELECT has_access FROM users WHERE discord_id = $1',
      [req.discordId]
    );
    const value = !!(rows.length && rows[0].has_access);
    accessCache.set(req.discordId, value);
    return value;
  } catch (err) {
    console.error('[server] access check failed:', err);
    // Deliberately not cached - a transient DB error shouldn't lock
    // someone out (or leave a stale grant in place) for the full TTL.
    return false;
  }
}

async function loadSessionSummary(req) {
  if (!req.discordId) return { loggedIn: false };

  const { pool } = require('./db');
  const { isAdminDiscordId } = require('./middleware/auth');
  const { COSMETIC_KEYS } = require('./lib/cosmetics');
  try {
    const { rows } = await pool.query(
      `SELECT discord_id, username, avatar, has_access, has_bloodweb, has_battle_sims, cosmetics, profile_description, display_name, praise, appearance, spins,
              (SELECT COUNT(*)::int FROM weekly_trophies t WHERE t.discord_id = users.discord_id) AS trophies,
              (SELECT COUNT(*)::int FROM weekly_trophies t WHERE t.discord_id = users.discord_id AND t.rank = 1) AS trophies_1,
              (SELECT COUNT(*)::int FROM weekly_trophies t WHERE t.discord_id = users.discord_id AND t.rank = 2) AS trophies_2,
              (SELECT COUNT(*)::int FROM weekly_trophies t WHERE t.discord_id = users.discord_id AND t.rank = 3) AS trophies_3
         FROM users WHERE discord_id = $1`,
      [req.discordId]
    );
    const user = rows[0];
    if (!user) return { loggedIn: false };
    const isAdmin = isAdminDiscordId(user.discord_id);

    // Every visit counts as a login for Admin -> Users ("Last login"),
    // not only the Discord OAuth round trip, which a 30-day session
    // cookie makes rare.
    pool.query('UPDATE users SET last_login_at = now() WHERE discord_id = $1', [user.discord_id])
      .catch(err => console.error('[server] last_login_at update failed:', err.message));

    // Once a day: the Daily Login Reward (server/lib/daily-reward.js).
    // Only what today's Claim would pay; the page offers it in a modal
    // and the player collects it (POST /api/daily-reward/claim).
    const dailyReward = await dailyRewardStatus(pool, user.discord_id, { hasAccess: user.has_access || isAdmin });
    // Admins get every cosmetic too, same reasoning as hasAccess below.
    const unlockedCosmetics = isAdmin
      ? COSMETIC_KEYS.slice()
      : (user.cosmetics || []).filter(k => COSMETIC_KEYS.includes(k));
    return {
      loggedIn: true,
      discordId: user.discord_id,
      username: user.username,
      // Player-chosen nickname (see server/lib/display-name.js) - the
      // frontend falls back to `username` itself wherever this is
      // empty (e.g. account-username in Options -> Account).
      displayName: user.display_name || '',
      avatar: user.avatar,
      hasAccess: user.has_access || isAdmin,
      hasBloodweb: user.has_bloodweb || isAdmin,
      // Gates the Battle Simulations tab (see public/js-admin/07-database-page.js
      // and 01-ui-core.js) - admins always see it, same as every other
      // gated feature, so they can check on it without needing their
      // own code.
      hasBattleSims: user.has_battle_sims || isAdmin,
      cosmetics: unlockedCosmetics,
      profileDescription: user.profile_description || '',
      // PRAISE SYSTEM balance (server/routes/shop.js, server/routes/
      // community-builds.js). Admins don't get a free pass here the
      // way they do for cosmetics/access above - Praise is a real
      // per-account balance, not a gate to bypass.
      praise: user.praise || 0,
      // Weekly Trophies won (server/lib/leaderboard.js). The Profile
      // modal only shows the row from 1 up.
      trophies: user.trophies || 0,
      // The same, per place (#1 / #2 / #3).
      trophyPlaces: { 1: user.trophies_1 || 0, 2: user.trophies_2 || 0, 3: user.trophies_3 || 0 },
      // Unspent cosmetic spins (server/routes/spins.js).
      spins: user.spins || 0,
      // Appearance Options saved on the account (users.appearance).
      // Sent with the page so the saved look is applied on the first
      // paint rather than after a round trip - see initSettings() in
      // public/js/01-ui-core.js. null means "nothing saved yet", in
      // which case whatever this browser has locally still wins.
      appearance: user.appearance || null,
      // Today's unclaimed Daily Login Reward { day, multiplier, spins,
      // praise, week: [7 days] }, or null - 34-daily-reward.js shows it
      // in a modal with a Claim button.
      dailyReward,
      isAdmin
    };
  } catch (err) {
    console.error('[server] session summary failed:', err);
    return { loggedIn: false };
  }
}

async function renderIntroduction(req, res) {
  const base = `${req.protocol}://${req.get('host')}`;
  // Fact-strip numbers (Admin -> Site -> Introduction). Never throws:
  // an unreadable setting gives the defaults.
  const introStats = await loadIntroStats(dbPool);
  return res.render('introduction', {
    siteCardUrl: shareRoutes.absoluteIntroCardUrl(req, introStats),
    pageUrl: `${base}/introduction`,
    introStats
  });
}

// The introduction page answers both /introduction and /?introduction,
// since the link gets passed around in both shapes.
app.get('/introduction', renderIntroduction);

app.get('/', async (req, res) => {
  if (Object.prototype.hasOwnProperty.call(req.query, 'introduction')) {
    return renderIntroduction(req, res);
  }

  // Closed-beta gate DISABLED at user request - the app now renders
  // for everyone regardless of session/access. `session` (including
  // `loggedIn`) is still computed and passed through exactly as
  // before, since the frontend already reads it to decide what to
  // show (Local Builds falls back to browser-only storage when
  // logged out, Community Builds/Best Builders submission requires
  // Discord, etc. - see 11-local-builds.js, 12-community-builds.js).
  // Only the hard block that used to happen here is gone. The old
  // gate screen (views/gate.ejs, public/js/gate.js) and the invite
  // code system behind it are untouched, just unused for now - the
  // admin "Require Invite Code" toggle in Site Settings still exists
  // if closed testing needs to come back later.
  // Counted before the session is built; never throws.
  await siteActivity.recordVisit(dbPool, req, res);
  const session = await loadSessionSummary(req);
  // og:image for link previews of the main page (banner-style card,
  // GET /share/site-card.png in server/routes/share.js).
  const siteCardUrl = shareRoutes.absoluteSiteCardUrl(req);
  // Always revalidated: the page names this version's files (?v=), so a
  // stale copy would load stale scripts.
  res.set('Cache-Control', 'no-cache');
  return res.render('app', { session, siteCardUrl, siteUrl: `${req.protocol}://${req.get('host')}/` });
});

// ---- PWA (see server/lib/app-version.js) ----
// The service worker, with the current app version written in, so a new
// version is a new worker. Never cached, and it must live at the root to
// control the whole site.
// deploy: gear-level legacy fix (27b1009)
const SW_SOURCE = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
app.get('/sw.js', (req, res) => {
  res.set('Content-Type', 'application/javascript; charset=utf-8');
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.send(SW_SOURCE.replace('__APP_VERSION__', appVersion.getAppVersion()));
});

app.get('/manifest.webmanifest', (req, res) => {
  res.set('Content-Type', 'application/manifest+json; charset=utf-8');
  res.set('Cache-Control', 'no-cache');
  res.send(JSON.stringify({
    id: '/',
    name: 'Just Build',
    short_name: 'Just Build',
    description: 'Build the character before you grind for it.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0a0a0a',
    theme_color: '#0a0a0a',
    icons: [
      { src: '/icons/app/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/app/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  }));
});

// gate.js powered the old closed-beta gate screen. No longer linked
// from anywhere now that '/' always renders the app, but left in
// place (harmless) rather than deleted, in case the gate comes back.
app.get('/js/gate.js', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'js', 'gate.js'));
});

// Static assets (app code, styles, icons, images) - access check
// REMOVED at user request, same as the '/' route above. These used to
// sit behind hasConfirmedAccess so a logged-out/not-yet-approved
// visitor couldn't reach game data via the Network tab even if they
// somehow guessed a URL past the gate; now that the gate itself is
// off, that restriction has nothing left to guard, so everything
// under /js, /css, /icons, /images is just served directly.
//
// JS and CSS go out minified (server/lib/minify-assets.js), falling
// back to the original file for anything not minified. The Admin
// Panel's own scripts live in public/js-admin and are only served to
// admins: views/app.ejs doesn't even link them for anyone else, and a
// player who requests one directly gets the same 401/403 as the admin
// API.
const JS_DIR = path.join(__dirname, '..', 'public', 'js');
const JS_ADMIN_DIR = path.join(__dirname, '..', 'public', 'js-admin');
const CSS_DIR = path.join(__dirname, '..', 'public', 'css');
app.use('/js', serveMinified(JS_DIR), express.static(JS_DIR));
app.use('/js-admin', requireAdmin, serveMinified(JS_ADMIN_DIR), express.static(JS_ADMIN_DIR));
app.use('/css', serveMinified(CSS_DIR), express.static(CSS_DIR));
app.use('/icons', express.static(path.join(__dirname, '..', 'public', 'icons')));
// Self-hosted pack fonts (see SELF-HOSTED PACK FACES in style.css). The
// files never change under the same name, so a long cache is safe.
app.use('/fonts', express.static(path.join(__dirname, '..', 'public', 'fonts'), { maxAge: '30d' }));

// Background images for Options -> Background -> Mode -> Image (see
// --bg-image-layer in public/css/style.css and public/images/backgrounds/README.md).
// No files are checked in yet - this route exists so dropping one in
// later works immediately.
app.use('/images', express.static(path.join(__dirname, '..', 'public', 'images')));

app.use((req, res) => {
  res.status(404).send('Not found');
});

// Last-resort error handler: ensures a thrown/rejected error in any route
// becomes a JSON 500 instead of crashing the whole process.
app.use((err, req, res, next) => {
  console.error('[server] Unhandled route error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Internal server error.' });
});

process.on('unhandledRejection', (reason) => {
  console.error('[server] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[server] Uncaught exception:', err);
});

async function start() {
  try {
    await ensureSchema();
    console.log('[db] Schema ready.');

    // Wiki tables and its first data package (server/wiki/seed, made by
    // server/wiki/build-seed.js). A failure here leaves the rest of the
    // site running.
    try {
      const wikiDb = require('./wiki/db');
      await wikiDb.ensureWikiSchema(dbPool);
      await wikiDb.seedWiki(dbPool);
    } catch (err) {
      console.error('[wiki] setup failed:', err.message);
    }

    // Auto-seed the default Legendary/Mythic catalog on boot. seed()
    // with force:false is a no-op if catalog_items already has rows,
    // so this only ever fills an empty table - it never overwrites or
    // duplicates data an admin has already edited via the PUT endpoint.
    const { seed, syncCatalogToGame } = require('./seed');
    await seed({ force: false });
    // One-time per game version: add new Legendary/Mythic items and
    // update reworked affixes on an already-populated catalog (see
    // syncCatalogToGame in server/seed.js).
    await syncCatalogToGame();

    // Weekly Trophies: settles last week on boot if it is still open,
    // then checks every few minutes for the Monday 00:00 reset.
    require('./lib/leaderboard').startTrophyScheduler(require('./db').pool);

    // Banned accounts, kept in memory for the per-request check.
    // Admin's "Force app update" counter, part of the PWA version.
    console.log(`[pwa] App version ${await appVersion.loadForceCount(require('./db').pool)}.`);

    const bannedCount = await bans.loadBans(require('./db').pool);
    if (bannedCount) console.log(`[bans] ${bannedCount} banned account(s).`);
    if (await maintenance.loadMaintenance(require('./db').pool)) console.log('[maintenance] Maintenance mode is ON - only admins can use the site.');
    await bmc.loadSettings(require('./db').pool);
  } catch (err) {
    console.error('[db] Failed to ensure schema/seed on boot:', err.message);
    console.error('[db] The server will still start, but /api/catalog will fail until Postgres is reachable.');
  }

  // Created explicitly (rather than via app.listen()) so the live-chat
  // WebSocket hub can attach its own 'upgrade' handler to the same
  // HTTP server/port - no separate port or process, which matters on
  // Railway where only one port is exposed per service.
  const http = require('http');
  const server = http.createServer(app);
  chatHub.attach(server);

  server.listen(PORT, () => {
    console.log(`Just Build server listening on port ${PORT}`);
    // Boot the battle-sim worker (original game combat code) in the
    // background so the first Fight click doesn't pay the ~1s start-up.
    battleSim.warmup();
    logMemoryPeriodically();
  });
}

// Railway bills RAM by the minute: one line every 15 minutes in the
// deploy logs shows what the server holds plus the battle-sim engine
// process (when it is up), so a climb can be traced.
function logMemoryPeriodically() {
  const mb = (n) => Math.round(n / 1048576);
  const t = setInterval(() => {
    const m = process.memoryUsage();
    const simMb = battleSim.memoryMb();
    const sim = battleSim.isRunning() ? `on ${simMb != null ? simMb + ' MB' : ''}`.trim() : 'off';
    const total = mb(m.rss) + (simMb || 0);
    console.log(`[mem] total ${total} MB · server rss ${mb(m.rss)} MB · heap ${mb(m.heapUsed)}/${mb(m.heapTotal)} MB · external ${mb(m.external)} MB · battle-sim ${sim}`);
  }, 15 * 60 * 1000);
  if (t.unref) t.unref();
}

start();
