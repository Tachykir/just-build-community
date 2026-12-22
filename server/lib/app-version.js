// App version for the PWA: what tells an installed app that it is out
// of date.
//
// The version is a hash of every file the browser runs or renders
// (public/js, public/js-admin, public/css, views), computed once at
// boot, so any deploy that changes the app changes it by itself. On
// top of that comes a counter an admin can bump (Admin -> Site ->
// "Force app update") to push a new version without a code change.
//
// Where it is used:
//   - /sw.js carries it, so a new version is a new service worker,
//     which the browser installs and which reloads open copies of the
//     app (public/sw.js, public/js/36-pwa.js);
//   - every script and stylesheet URL in views/app.ejs gets ?v=<it>,
//     so no cache (browser, proxy, service worker) can hand back a
//     file from the previous version.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const HASHED_DIRS = ['public/js', 'public/js-admin', 'public/css', 'views'];
const FORCE_KEY = 'appForceUpdate';

function hashFiles() {
  const h = crypto.createHash('sha1');
  const walk = (dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name)).forEach(e => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return walk(p);
      h.update(path.relative(ROOT, p));
      h.update(fs.readFileSync(p));
    });
  };
  HASHED_DIRS.forEach(d => walk(path.join(ROOT, d)));
  // The service worker's own code is part of the version too.
  try { h.update(fs.readFileSync(path.join(ROOT, 'public', 'sw.js'))); } catch (e) { /* none */ }
  return h.digest('hex').slice(0, 10);
}

const filesHash = hashFiles();
let forceCount = 0;

function getAppVersion() {
  return forceCount ? `${filesHash}.${forceCount}` : filesHash;
}

// Reads the admin's counter once at boot. Never throws: without it the
// version is just the file hash.
async function loadForceCount(pool) {
  try {
    const { rows } = await pool.query('SELECT value FROM site_settings WHERE key = $1', [FORCE_KEY]);
    const n = rows[0] ? parseInt(rows[0].value, 10) : 0;
    forceCount = Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) {
    console.warn('[app-version] Could not read the force-update counter:', e.message);
  }
  return getAppVersion();
}

async function bumpForceCount(pool) {
  const { rows } = await pool.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, '1', now())
     ON CONFLICT (key) DO UPDATE
       SET value = (COALESCE(NULLIF(site_settings.value, ''), '0')::int + 1)::text, updated_at = now()
     RETURNING value`,
    [FORCE_KEY]
  );
  forceCount = parseInt(rows[0].value, 10) || forceCount + 1;
  return getAppVersion();
}

module.exports = { getAppVersion, loadForceCount, bumpForceCount };
