// server/lib/season-settings.js
//
// The season dates the wiki shows above its menu (a countdown to the end of
// the current Season and to the start of the next). Set by a wiki admin on
// Special:Season, in their own time zone (the page turns it into a moment
// in time); stored as one JSON blob in site_settings:
//
//   current        number of the Season running now (1)
//   next           number of the next Season (2)
//   endsAt         when the current Season ends - ms since 1970 (UTC), or null
//   nextStartsAt   when the next Season starts - ms, or null
//   nextStartsDate 'YYYY-MM-DD' when the start was set without an hour:
//                  that date is shown as it is to everyone (no time zone
//                  moves it to the day before), and nextStartsAt is its
//                  midnight in the admin's time zone (for the countdown)
//   extras         more countdowns with the admin's own text (up to MAX_EXTRAS,
//                  in the admin's order): [{ label, at (ms), date ('YYYY-MM-DD'
//                  when set without an hour - shown as typed, like
//                  nextStartsDate) }]. (A row saved with one `extra` becomes
//                  the list's first.)
//   endColor, startColor, extras[].color
//                  '#rrggbb' of each countdown (frame and digits), or null
//                  for the wiki's gold
//
// Anything missing or invalid falls back to its default, so a bad row never
// breaks a wiki page.

const KEY = 'wiki_season';
const DEFAULTS = { current: 1, next: 2, endsAt: null, nextStartsAt: null, nextStartsDate: null, extras: [], endColor: null, startColor: null };
const MAX_EXTRAS = 10;

const num = (x, d) => { const n = Math.floor(Number(x)); return Number.isFinite(n) && n >= 0 && n <= 999 ? n : d; };
const color = (x) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x.toLowerCase() : null);
const time = (x) => { if (x == null || x === '') return null; const t = typeof x === 'number' ? x : Date.parse(x); return Number.isFinite(t) && t > 0 ? t : null; };
function normalize(v) {
  const o = v && typeof v === 'object' ? v : {};
  const nextStartsAt = time(o.nextStartsAt);
  const day = typeof o.nextStartsDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.nextStartsDate) && nextStartsAt ? o.nextStartsDate : null;
  const dayOf = (d, at) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && at ? d : null);
  const list = Array.isArray(o.extras) ? o.extras : o.extra ? [o.extra] : [];
  const extras = list.map((e) => {
    if (!e || typeof e !== 'object') return null;
    const at = time(e.at), label = String(e.label || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    return at && label ? { label, at, date: dayOf(e.date, at), color: color(e.color) } : null;
  }).filter(Boolean).slice(0, MAX_EXTRAS);
  return { current: num(o.current, DEFAULTS.current), next: num(o.next, DEFAULTS.next), endsAt: time(o.endsAt), nextStartsAt, nextStartsDate: day, extras, endColor: color(o.endColor), startColor: color(o.startColor) };
}

// (read on every wiki page: kept for 30 s, and at once after a save)
let cache = null, cacheAt = 0;
async function loadSeason(db) {
  if (cache && Date.now() - cacheAt < 30000) return cache;
  try {
    const { rows } = await db.query('SELECT value FROM site_settings WHERE key = $1', [KEY]);
    cache = normalize(rows.length ? JSON.parse(rows[0].value) : null);
  } catch (err) {
    console.error('[season] load failed, using defaults:', err.message);
    cache = normalize(null);
  }
  cacheAt = Date.now();
  return cache;
}
async function saveSeason(db, value) {
  const s = normalize(value);
  await db.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [KEY, JSON.stringify(s)]
  );
  cache = s; cacheAt = Date.now();
  return s;
}

// For code that cannot wait (the wiki's page layout): what is known now,
// a fresh read started in the background when it is older than 30 s.
function peekSeason(db) {
  if (!cache || Date.now() - cacheAt >= 30000) loadSeason(db).catch(() => {});
  return cache || normalize(null);
}

// 'YYYY-MM-DD' -> '28 November 2026'
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayText = (d) => { const [y, m, dd] = String(d).split('-').map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };

module.exports = { loadSeason, saveSeason, peekSeason, normalize, dayText, KEY, MAX_EXTRAS };
