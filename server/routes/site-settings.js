// server/routes/site-settings.js
//
// Tiny site-wide config store, backed by the generic site_settings
// key/value table (server/db.js). A few independent things live here:
//
// - currentVersion: the current *game* version, shown as a
//   non-editable "Just Loot <version>" tag on every Community Builds
//   card (see 12-community-builds.js).
// - buildTag: short text (e.g. "Season 2") copied onto each build as
//   it is saved and shown next to its PvP/PvE badge, on cards and in
//   the share-link preview. See server/lib/build-tag.js.
// - footerTag1 / footerTag2: two short free-text tags shown right
//   after "Just Build" in the fan-made disclaimer pinned to the
//   bottom of every page (views/partials/footer.html) - e.g. a build
//   stage ("Alpha") and a version string ("V1.2.1a"). Purely cosmetic,
//   admin-editable from the Admin Panel -> Site tab, same as the game
//   version above.
// - requireInviteCode: master switch for the closed-beta gate (see
//   server/routes/auth.js and views/gate.ejs). OFF (default) means
//   every brand-new Discord account gets site access automatically on
//   first login - the gate then only ever shows the "access revoked,
//   contact Tachykir" dead end for accounts an admin has since
//   revoked. ON restores the old invite-code flow: new accounts do
//   NOT get access automatically, and the gate shows the invite-code
//   redemption form instead of the revoked message. Flipping this
//   does not retroactively touch anyone's existing has_access - use
//   the Revoke All / Grant All buttons in the Admin Panel -> Site tab
//   for that (server/routes/access.js).
// - cyberGlitchMinMs / cyberGlitchMaxMs: the random interval range
//   (in milliseconds) between each ambient Cyber Glitch burst - see
//   scheduleCyberGlitchBursts in 01-ui-core.js, which picks a random
//   delay in [min, max) after every burst before scheduling the next
//   one. Defaults (9000 / 23000) match what was previously hardcoded
//   there; admin-editable from the Admin Panel -> Site tab so the
//   pacing can be tuned without a redeploy. Only affects the ambient
//   timer - click-triggered bursts are unaffected.
// - combatLogRoundDelayMs: how long the Battle Sims Combat Log waits
//   between revealing each round's block of lines - see
//   renderCombatLog in 16-battle-sims-enemy.js, which groups the
//   engine's flat log by round and reveals one group at a time on a
//   setTimeout loop using this value. Default 150ms (matches what was
//   previously hardcoded); admin-editable from the Admin Panel -> Site
//   tab.
//
// GET  /api/site-settings                  -> public.
//                                              Returns { version, buildTag, huntNumber, footerTag1, footerTag2, requireInviteCode, cyberGlitchMinMs, cyberGlitchMaxMs, combatLogRoundDelayMs }.
// PUT  /api/site-settings/version           -> admin only. Body: { version: string }.
// PUT  /api/site-settings/build-tag         -> admin only. Body: { buildTag: string }.
// PUT  /api/site-settings/hunt-number       -> admin only. Body: { huntNumber: 1-9999 }.
// GET|PUT /api/site-settings/intro-stats    -> admin only. Introduction page numbers.
// PUT  /api/site-settings/footer-tags       -> admin only. Body: { footerTag1: string, footerTag2: string }.
// PUT  /api/site-settings/require-invite-code -> admin only. Body: { requireInviteCode: boolean }.
// PUT  /api/site-settings/cyberglitch-timing  -> admin only. Body: { minMs: number, maxMs: number }.
// PUT  /api/site-settings/combat-log-round-delay -> admin only. Body: { delayMs: number }.
// GET|PUT /api/site-settings/daily-reward   -> admin only. Body: { days: [{ spins, praise }] x7 }.
// GET|PUT /api/site-settings/maintenance    -> admin only. Body: { maintenance: boolean } (server/lib/maintenance.js).
// GET|PUT /api/site-settings/bmc            -> admin only. Body: { enabled: boolean, username: string, goal: number, baseAmount: number, monthly: boolean, note: string } (server/lib/bmc.js).

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin } = require('../middleware/auth');
const appVersion = require('../lib/app-version');
const { BUILD_TAG_KEY, MAX_BUILD_TAG_LENGTH, HUNT_NUMBER_KEY, MAX_HUNT_NUMBER, parseHuntNumber } = require('../lib/build-tag');
const introStats = require('../lib/intro-stats');
const dailyReward = require('../lib/daily-reward');
const maintenance = require('../lib/maintenance');
const bmc = require('../lib/bmc');

const VERSION_KEY = 'currentVersion';
const MAX_VERSION_LENGTH = 40;

const FOOTER_TAG1_KEY = 'footerTag1';
const FOOTER_TAG2_KEY = 'footerTag2';
const MAX_FOOTER_TAG_LENGTH = 20;

const REQUIRE_INVITE_CODE_KEY = 'requireInviteCode';

const CG_MIN_MS_KEY = 'cyberGlitchMinMs';
const CG_MAX_MS_KEY = 'cyberGlitchMaxMs';
const CG_DEFAULT_MIN_MS = 9000;
const CG_DEFAULT_MAX_MS = 23000;
// Generous but sane bounds - guards against an admin fat-fingering a
// value that either fires bursts almost continuously (too low) or
// effectively turns the ambient effect off for the whole session (too
// high), while still leaving lots of room either side of the defaults.
const CG_MIN_MS_FLOOR = 500;
const CG_MAX_MS_CEILING = 300000; // 5 minutes

const COMBAT_LOG_ROUND_DELAY_MS_KEY = 'combatLogRoundDelayMs';
const COMBAT_LOG_ROUND_DELAY_MS_DEFAULT = 150;
// Generous bounds: 0 (instant, no animation) up to 10s/round, which is
// already well past the point of being usable for anything but a very
// deliberate slow-reveal effect.
const COMBAT_LOG_ROUND_DELAY_MS_FLOOR = 0;
const COMBAT_LOG_ROUND_DELAY_MS_CEILING = 10000;

// GET /api/site-settings - public: versions and cosmetic timings only,
// read by the menu footer and page footer for logged-out visitors too
// (the closed-beta gate that used to guard it is off).
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT key, value FROM site_settings WHERE key = ANY($1)',
      [[VERSION_KEY, BUILD_TAG_KEY, HUNT_NUMBER_KEY, FOOTER_TAG1_KEY, FOOTER_TAG2_KEY, REQUIRE_INVITE_CODE_KEY, CG_MIN_MS_KEY, CG_MAX_MS_KEY, COMBAT_LOG_ROUND_DELAY_MS_KEY]]
    );
    const byKey = Object.fromEntries(rows.map(r => [r.key, r.value]));
    const parsedMin = Number(byKey[CG_MIN_MS_KEY]);
    const parsedMax = Number(byKey[CG_MAX_MS_KEY]);
    const parsedCombatLogDelay = Number(byKey[COMBAT_LOG_ROUND_DELAY_MS_KEY]);
    res.json({
      version: byKey[VERSION_KEY] || '',
      buildTag: byKey[BUILD_TAG_KEY] || '',
      huntNumber: parseHuntNumber(byKey[HUNT_NUMBER_KEY]),
      footerTag1: byKey[FOOTER_TAG1_KEY] || '',
      footerTag2: byKey[FOOTER_TAG2_KEY] || '',
      requireInviteCode: byKey[REQUIRE_INVITE_CODE_KEY] === 'true',
      cyberGlitchMinMs: Number.isFinite(parsedMin) ? parsedMin : CG_DEFAULT_MIN_MS,
      cyberGlitchMaxMs: Number.isFinite(parsedMax) ? parsedMax : CG_DEFAULT_MAX_MS,
      combatLogRoundDelayMs: Number.isFinite(parsedCombatLogDelay) ? parsedCombatLogDelay : COMBAT_LOG_ROUND_DELAY_MS_DEFAULT
    });
  } catch (err) {
    console.error('[site-settings] GET failed:', err);
    res.status(500).json({ error: 'Failed to load site settings.' });
  }
});

// GET|PUT /api/site-settings/daily-reward - admin only. { days: [7 x
// { spins, praise }] }, paid once a day on the first visit, following
// the login streak, x2 after day 7 (server/lib/daily-reward.js).
router.get('/daily-reward', requireAdmin, async (req, res) => {
  res.json(await dailyReward.loadDailyReward(pool));
});

router.put('/daily-reward', requireAdmin, async (req, res) => {
  const parsed = dailyReward.parseAdminInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    await dailyReward.saveDailyReward(pool, parsed.settings);
    console.log(`[site-settings] ${req.discordId} set the daily reward to ${JSON.stringify(parsed.settings)}.`);
    res.json(parsed.settings);
  } catch (err) {
    console.error('[site-settings] saving daily reward failed:', err);
    res.status(500).json({ error: 'Failed to save.' });
  }
});

// PUT /api/site-settings/version - admin only
// Body: { version: string }
router.put('/version', requireAdmin, async (req, res) => {
  const { version } = req.body || {};

  if (typeof version !== 'string') {
    return res.status(400).json({ error: '"version" must be a string.' });
  }
  const trimmed = version.trim();
  if (trimmed.length > MAX_VERSION_LENGTH) {
    return res.status(400).json({ error: `Version must be ${MAX_VERSION_LENGTH} characters or fewer.` });
  }

  try {
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [VERSION_KEY, trimmed]
    );
    res.json({ ok: true, version: trimmed });
  } catch (err) {
    console.error('[site-settings] PUT version failed:', err);
    res.status(500).json({ error: 'Failed to save version.' });
  }
});

// GET /api/site-settings/app-version - admin only. The PWA version
// (server/lib/app-version.js). POST .../app-version/force makes a new
// one without a deploy: every installed app and open tab reloads into it.
router.get('/app-version', requireAdmin, (req, res) => {
  res.json({ version: appVersion.getAppVersion() });
});

router.post('/app-version/force', requireAdmin, async (req, res) => {
  try {
    res.json({ ok: true, version: await appVersion.bumpForceCount(pool) });
  } catch (err) {
    console.error('[site-settings] POST app-version/force failed:', err);
    res.status(500).json({ error: 'Could not force an app update.' });
  }
});

// GET /api/site-settings/intro-stats - admin only. The Introduction
// page's fact-strip numbers (server/lib/intro-stats.js), plus the
// field list the admin form is built from.
router.get('/intro-stats', requireAdmin, async (req, res) => {
  const stats = await introStats.loadIntroStats(pool);
  res.json({ stats, fields: introStats.FIELDS.map(f => ({ key: f.key, label: f.label, def: f.def })) });
});

// PUT /api/site-settings/intro-stats - admin only. Body: the four
// numbers, each a whole number 0-9999; all or nothing.
router.put('/intro-stats', requireAdmin, async (req, res) => {
  const parsed = introStats.parseAdminInput(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    await introStats.saveIntroStats(pool, parsed.stats);
    console.log(`[site-settings] ${req.discordId} set intro stats to ${JSON.stringify(parsed.stats)}.`);
    res.json({ stats: parsed.stats });
  } catch (err) {
    console.error('[site-settings] PUT intro-stats failed:', err);
    res.status(500).json({ error: 'Failed to save.' });
  }
});

// PUT /api/site-settings/hunt-number - admin only
// Body: { huntNumber: 1-9999 }. The Hunt a build saved with the HUNT tag
// from now on belongs to (a new Hunt every week); builds already saved
// keep theirs (server/lib/build-tag.js).
router.put('/hunt-number', requireAdmin, async (req, res) => {
  const huntNumber = parseHuntNumber((req.body || {}).huntNumber);
  if (!huntNumber) {
    return res.status(400).json({ error: `Hunt number must be a whole number from 1 to ${MAX_HUNT_NUMBER}.` });
  }
  try {
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [HUNT_NUMBER_KEY, String(huntNumber)]
    );
    console.log(`[site-settings] ${req.discordId} set the Hunt number to ${huntNumber}.`);
    res.json({ ok: true, huntNumber });
  } catch (err) {
    console.error('[site-settings] PUT hunt-number failed:', err);
    res.status(500).json({ error: 'Failed to save the Hunt number.' });
  }
});

// PUT /api/site-settings/build-tag - admin only
// Body: { buildTag: string }. '' turns the tag off for builds saved
// from now on; builds already saved keep theirs.
router.put('/build-tag', requireAdmin, async (req, res) => {
  const { buildTag } = req.body || {};
  if (typeof buildTag !== 'string') {
    return res.status(400).json({ error: '"buildTag" must be a string.' });
  }
  const trimmed = buildTag.trim().replace(/\s+/g, ' ');
  if (trimmed.length > MAX_BUILD_TAG_LENGTH) {
    return res.status(400).json({ error: `Build tag must be ${MAX_BUILD_TAG_LENGTH} characters or fewer.` });
  }
  try {
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [BUILD_TAG_KEY, trimmed]
    );
    console.log(`[site-settings] ${req.discordId} set the build tag to ${JSON.stringify(trimmed)}.`);
    res.json({ ok: true, buildTag: trimmed });
  } catch (err) {
    console.error('[site-settings] PUT build-tag failed:', err);
    res.status(500).json({ error: 'Failed to save build tag.' });
  }
});

// PUT /api/site-settings/footer-tags - admin only
// Body: { footerTag1: string, footerTag2: string }
// Saved together (one row each, one request) since they're always
// edited as a pair in the Admin Panel -> Site tab.
router.put('/footer-tags', requireAdmin, async (req, res) => {
  const { footerTag1, footerTag2 } = req.body || {};

  if (typeof footerTag1 !== 'string' || typeof footerTag2 !== 'string') {
    return res.status(400).json({ error: '"footerTag1" and "footerTag2" must both be strings.' });
  }
  const trimmed1 = footerTag1.trim();
  const trimmed2 = footerTag2.trim();
  if (trimmed1.length > MAX_FOOTER_TAG_LENGTH || trimmed2.length > MAX_FOOTER_TAG_LENGTH) {
    return res.status(400).json({ error: `Footer tags must be ${MAX_FOOTER_TAG_LENGTH} characters or fewer.` });
  }

  try {
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [FOOTER_TAG1_KEY, trimmed1]
    );
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [FOOTER_TAG2_KEY, trimmed2]
    );
    res.json({ ok: true, footerTag1: trimmed1, footerTag2: trimmed2 });
  } catch (err) {
    console.error('[site-settings] PUT footer-tags failed:', err);
    res.status(500).json({ error: 'Failed to save footer tags.' });
  }
});

// GET|PUT /api/site-settings/maintenance - admin only. While on, everyone
// but admins sees "Just Build is currently Offline" (server/lib/maintenance.js).
router.get('/maintenance', requireAdmin, (req, res) => {
  res.json({ maintenance: maintenance.isMaintenance() });
});
router.put('/maintenance', requireAdmin, async (req, res) => {
  const { maintenance: on } = req.body || {};
  if (typeof on !== 'boolean') return res.status(400).json({ error: '"maintenance" must be a boolean.' });
  try {
    await maintenance.setMaintenance(pool, on);
    console.log(`[site-settings] ${req.discordId} turned maintenance mode ${on ? 'ON' : 'OFF'}.`);
    res.json({ maintenance: on });
  } catch (err) {
    console.error('[site-settings] PUT maintenance failed:', err);
    res.status(500).json({ error: 'Failed to save maintenance mode.' });
  }
});

// GET|PUT /api/site-settings/bmc - admin only. The "Buy me a coffee" menu
// button: on/off and the buymeacoffee.com page name (server/lib/bmc.js).
router.get('/bmc', requireAdmin, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(bmc.adminInfo());
});
router.put('/bmc', requireAdmin, async (req, res) => {
  const { enabled } = req.body || {};
  const username = String((req.body || {}).username || '').trim().replace(/^https?:\/\/(www\.)?buymeacoffee\.com\//i, '').replace(/\/+$/, '');
  if (typeof enabled !== 'boolean') return res.status(400).json({ error: '"enabled" must be a boolean.' });
  if (username && !bmc.USERNAME_RE.test(username)) return res.status(400).json({ error: 'Page name: letters, digits, "_", "-" or "." only.' });
  const goalIn = (req.body || {}).goal;
  if (goalIn != null && goalIn !== '' && !(Number(goalIn) >= 0)) return res.status(400).json({ error: 'Goal: a number of dollars, or empty for no bar.' });
  const baseIn = (req.body || {}).baseAmount;
  if (baseIn != null && baseIn !== '' && !(Number(baseIn) >= 0)) return res.status(400).json({ error: 'Raised before the webhook: a number of dollars.' });
  if (String((req.body || {}).note || '').trim().length > bmc.MAX_NOTE) return res.status(400).json({ error: `Description: at most ${bmc.MAX_NOTE} characters.` });
  if (enabled && !username) return res.status(400).json({ error: 'Enter the buymeacoffee.com page name first.' });
  try {
    await bmc.saveSettings(pool, { enabled, username, goal: (req.body || {}).goal, baseAmount: (req.body || {}).baseAmount, monthly: (req.body || {}).monthly === true, note: (req.body || {}).note });
    console.log(`[site-settings] ${req.discordId} turned Buy me a coffee ${enabled ? 'ON' : 'OFF'} (${username || 'no page'}).`);
    res.json(bmc.adminInfo());
  } catch (err) {
    console.error('[site-settings] PUT bmc failed:', err);
    res.status(500).json({ error: 'Failed to save Buy me a coffee.' });
  }
});

// PUT /api/site-settings/require-invite-code - admin only
// Body: { requireInviteCode: boolean }
router.put('/require-invite-code', requireAdmin, async (req, res) => {
  const { requireInviteCode } = req.body || {};

  if (typeof requireInviteCode !== 'boolean') {
    return res.status(400).json({ error: '"requireInviteCode" must be a boolean.' });
  }

  try {
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [REQUIRE_INVITE_CODE_KEY, requireInviteCode ? 'true' : 'false']
    );
    res.json({ ok: true, requireInviteCode });
  } catch (err) {
    console.error('[site-settings] PUT require-invite-code failed:', err);
    res.status(500).json({ error: 'Failed to save invite-code requirement.' });
  }
});

// PUT /api/site-settings/cyberglitch-timing - admin only
// Body: { minMs: number, maxMs: number }
// Controls the random delay range between ambient Cyber Glitch bursts
// (see scheduleCyberGlitchBursts in 01-ui-core.js). minMs must be
// strictly less than maxMs so Math.random() * (max - min) never goes
// negative on the client.
router.put('/cyberglitch-timing', requireAdmin, async (req, res) => {
  const { minMs, maxMs } = req.body || {};

  if (typeof minMs !== 'number' || typeof maxMs !== 'number' || !Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
    return res.status(400).json({ error: '"minMs" and "maxMs" must both be numbers.' });
  }
  const min = Math.round(minMs);
  const max = Math.round(maxMs);
  if (min < CG_MIN_MS_FLOOR || max > CG_MAX_MS_CEILING) {
    return res.status(400).json({ error: `"minMs"/"maxMs" must be between ${CG_MIN_MS_FLOOR} and ${CG_MAX_MS_CEILING}.` });
  }
  if (min >= max) {
    return res.status(400).json({ error: '"minMs" must be less than "maxMs".' });
  }

  try {
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [CG_MIN_MS_KEY, String(min)]
    );
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [CG_MAX_MS_KEY, String(max)]
    );
    res.json({ ok: true, cyberGlitchMinMs: min, cyberGlitchMaxMs: max });
  } catch (err) {
    console.error('[site-settings] PUT cyberglitch-timing failed:', err);
    res.status(500).json({ error: 'Failed to save Cyber Glitch timing.' });
  }
});

// PUT /api/site-settings/combat-log-round-delay - admin only
// Body: { delayMs: number }
// Controls how long the Battle Sims Combat Log waits between revealing
// each round's lines (see renderCombatLog in 16-battle-sims-enemy.js).
router.put('/combat-log-round-delay', requireAdmin, async (req, res) => {
  const { delayMs } = req.body || {};

  if (typeof delayMs !== 'number' || !Number.isFinite(delayMs)) {
    return res.status(400).json({ error: '"delayMs" must be a number.' });
  }
  const ms = Math.round(delayMs);
  if (ms < COMBAT_LOG_ROUND_DELAY_MS_FLOOR || ms > COMBAT_LOG_ROUND_DELAY_MS_CEILING) {
    return res.status(400).json({ error: `"delayMs" must be between ${COMBAT_LOG_ROUND_DELAY_MS_FLOOR} and ${COMBAT_LOG_ROUND_DELAY_MS_CEILING}.` });
  }

  try {
    await pool.query(
      `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [COMBAT_LOG_ROUND_DELAY_MS_KEY, String(ms)]
    );
    res.json({ ok: true, combatLogRoundDelayMs: ms });
  } catch (err) {
    console.error('[site-settings] PUT combat-log-round-delay failed:', err);
    res.status(500).json({ error: 'Failed to save Combat Log round delay.' });
  }
});

// Shared helper (used by server/routes/auth.js and server/index.js) so
// they don't need to duplicate this query or make an internal HTTP
// call just to read one boolean.
async function isInviteCodeRequired() {
  try {
    const { rows } = await pool.query(
      'SELECT value FROM site_settings WHERE key = $1',
      [REQUIRE_INVITE_CODE_KEY]
    );
    return (rows[0] && rows[0].value) === 'true';
  } catch (err) {
    console.error('[site-settings] isInviteCodeRequired check failed:', err);
    return false; // fail open - same default as when the key has never been set
  }
}

module.exports = router;
module.exports.isInviteCodeRequired = isInviteCodeRequired;
