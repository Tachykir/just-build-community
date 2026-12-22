// server/lib/leaderboard.js
//
// One definition of "ranking upvotes", shared by the Builders
// leaderboard, the Raid leaderboard, Raid rosters, the Builder Profile
// total and the weekly Trophies, so every one of them agrees.
//
// Ranking upvotes are standing upvotes on a builder's published builds
// (archived ones included), EXCLUDING the builder's own votes. A
// self-upvote still shows on the build card, the same way it already
// earns no Praise (see the vote route), but it cannot lift anyone up a
// ranking.
//
// Upvotes of a build that was removed still count: they are kept in
// community_build_retired_upvotes when the build is deleted, and every
// count here reads both (UPVOTES_SQL).
//
// "This Week" is the calendar week in Polish time: Monday 00:00 to the
// next Monday 00:00, Europe/Warsaw. An upvote belongs to the week in
// which that voter first upvoted that build
// (community_build_upvote_firsts), so retracting and re-casting an old
// upvote cannot move it into the current week.

const { resolveDisplayName } = require('./display-name');
const { publicAppearance } = require('./appearance');
const { COSMETIC_KEYS } = require('./cosmetics');
const { isAdminDiscordId } = require('../middleware/auth');

const WEEK_TZ = 'Europe/Warsaw';
const TROPHY_PLACES = 3;
// Cosmetic spins paid with a Trophy, by place, are set in Admin ->
// Site -> Spins (server/lib/spin-settings.js; default 3 / 2 / 1).
// Shared places are paid in full: two players tied at #2 both get #2's.
const { loadSpinSettings } = require('./spin-settings');
const TROPHY_CHECK_MS = 5 * 60 * 1000;

// Every ranking upvote, one row each: (builder_id, voter_id,
// first_upvoted_at). Standing upvotes on live builds (the builder's own
// excluded), plus those kept from removed builds.
const UPVOTES_SQL = `
  SELECT cb.discord_id AS builder_id, v.discord_id AS voter_id, f.first_upvoted_at
    FROM community_build_votes v
    JOIN community_builds cb ON cb.id = v.build_id
    LEFT JOIN community_build_upvote_firsts f
      ON f.build_id = v.build_id AND f.discord_id = v.discord_id
   WHERE v.vote = 1 AND v.discord_id <> cb.discord_id
  UNION ALL
  SELECT builder_id, voter_id, first_upvoted_at
    FROM community_build_retired_upvotes`;

// Per-builder ranking upvotes, all time. Used as a subquery.
const RANKED_UPVOTES_SQL = `
  SELECT up.builder_id AS discord_id, COUNT(*)::int AS total_upvotes
    FROM (${UPVOTES_SQL}) up
   GROUP BY up.builder_id`;

// Week boundaries as timestamptz. date_trunc on the Warsaw wall clock,
// then back to an instant, so the reset follows CET/CEST changes.
// Subtracting 7 days happens on the wall clock too, for the same reason.
async function weekBounds(db) {
  const { rows } = await db.query(
    `SELECT (date_trunc('week', now() AT TIME ZONE $1) AT TIME ZONE $1) AS cur_start,
            ((date_trunc('week', now() AT TIME ZONE $1) + INTERVAL '7 days') AT TIME ZONE $1) AS next_start,
            ((date_trunc('week', now() AT TIME ZONE $1) - INTERVAL '7 days') AT TIME ZONE $1) AS prev_start,
            to_char(date_trunc('week', now() AT TIME ZONE $1) - INTERVAL '7 days', 'YYYY-MM-DD') AS prev_week_date`,
    [WEEK_TZ]
  );
  return rows[0];
}

// Ranked builders. With from/to, only upvotes first cast in [from, to).
// rank is competition ranking (1, 2, 2, 4): equal totals share a place,
// so a tie never hands one of two equal players a better number or a
// Trophy the other misses. Order inside a tie is by name, then id, so
// it is stable between requests and between All Time and This Week.
async function rankBuilders(db, { from = null, to = null, limit = 50 } = {}) {
  const windowed = from && to;
  const { rows } = await db.query(
    `WITH votes AS (
       SELECT up.builder_id AS discord_id, COUNT(*)::int AS upvotes
         FROM (${UPVOTES_SQL}) up
        ${windowed ? 'WHERE up.first_upvoted_at >= $2 AND up.first_upvoted_at < $3' : ''}
        GROUP BY up.builder_id
     ), named AS (
       SELECT vt.discord_id, vt.upvotes,
              u.display_name,
              -- The account's current Discord username, the same one
              -- the Builder Profile shows. The newest build snapshot is
              -- only a fallback for an account row without one.
              COALESCE(NULLIF(u.username, ''), snap.discord_username) AS username,
              u.appearance::text AS appearance_json,
              u.cosmetics
         FROM votes vt
         LEFT JOIN users u ON u.discord_id = vt.discord_id
         LEFT JOIN LATERAL (
           SELECT discord_username
             FROM community_builds
            WHERE discord_id = vt.discord_id
            ORDER BY COALESCE(updated_at, created_at) DESC
            LIMIT 1
         ) snap ON true
     )
     SELECT named.*,
            RANK() OVER (ORDER BY upvotes DESC)::int AS rank
       FROM named
      ORDER BY upvotes DESC,
               lower(COALESCE(NULLIF(btrim(display_name), ''), username, '')) ASC,
               discord_id ASC
      LIMIT $1`,
    windowed ? [limit, from, to] : [limit]
  );
  return rows;
}

function parseAppearance(text) {
  // Decoration only - a malformed blob must not take the list down.
  if (!text) return null;
  try {
    return publicAppearance(JSON.parse(text));
  } catch (e) {
    return null;
  }
}

// The pack whose background the player's row shows: their saved theme,
// but only a pack theme they actually own (admins own every pack). A
// free theme (dark, aurora, light) has no artwork, so no background.
function rowBackground(r, appearance) {
  const theme = appearance && appearance.theme;
  if (!theme || !COSMETIC_KEYS.includes(theme)) return null;
  const owned = isAdminDiscordId(r.discord_id) || (Array.isArray(r.cosmetics) && r.cosmetics.includes(theme));
  return owned ? theme : null;
}

function toLeaderboardEntry(r) {
  const appearance = parseAppearance(r.appearance_json);
  return {
    discordId: r.discord_id,
    discordUsername: resolveDisplayName(r.display_name, r.username),
    appearance,
    background: rowBackground(r, appearance),
    upvotes: r.upvotes,
    rank: r.rank
  };
}

async function rankedUpvotesFor(db, discordId) {
  const { rows } = await db.query(
    `SELECT
       (SELECT COUNT(*)
          FROM community_build_votes v
          JOIN community_builds cb ON cb.id = v.build_id
         WHERE cb.discord_id = $1 AND v.vote = 1 AND v.discord_id <> $1)
       + (SELECT COUNT(*) FROM community_build_retired_upvotes WHERE builder_id = $1) AS total`,
    [discordId]
  );
  return rows[0] ? Number(rows[0].total) || 0 : 0;
}

async function trophyCountFor(db, discordId) {
  const { rows } = await db.query(
    'SELECT COUNT(*)::int AS n FROM weekly_trophies WHERE discord_id = $1',
    [discordId]
  );
  return rows[0] ? rows[0].n : 0;
}

// Trophies won per place: { 1: n, 2: n, 3: n }, every place present.
async function trophyPlacesFor(db, discordId) {
  const { rows } = await db.query(
    'SELECT rank, COUNT(*)::int AS n FROM weekly_trophies WHERE discord_id = $1 GROUP BY rank',
    [discordId]
  );
  const places = {};
  for (let place = 1; place <= TROPHY_PLACES; place++) places[place] = 0;
  rows.forEach(r => { if (r.rank in places) places[r.rank] = r.n; });
  return places;
}

// Settles the week that ended at the latest Monday 00:00, once. Safe to
// call any number of times and from several instances: the week's row
// in weekly_trophy_weeks is inserted first, inside the transaction,
// and a second caller either waits on it and then conflicts, or finds
// it already there.
async function awardWeeklyTrophies(pool) {
  // Read before BEGIN, for the same reason as in the spin route.
  const { spinsByRank } = await loadSpinSettings(pool);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const w = await weekBounds(client);
    const { rows: claimed } = await client.query(
      `INSERT INTO weekly_trophy_weeks (week_start) VALUES ($1::date)
       ON CONFLICT DO NOTHING RETURNING week_start`,
      [w.prev_week_date]
    );
    if (!claimed.length) {
      await client.query('COMMIT');
      return { weekStart: w.prev_week_date, awarded: null };
    }
    const ranked = await rankBuilders(client, { from: w.prev_start, to: w.cur_start, limit: 1000 });
    const winners = ranked.filter(r => r.rank <= TROPHY_PLACES);
    for (const r of winners) {
      const spins = spinsByRank[r.rank] || 0;
      await client.query(
        `INSERT INTO weekly_trophies (week_start, discord_id, rank, upvotes, spins)
         VALUES ($1::date, $2, $3, $4, $5)`,
        [w.prev_week_date, r.discord_id, r.rank, r.upvotes, spins]
      );
      await client.query(
        'UPDATE users SET spins = spins + $2 WHERE discord_id = $1',
        [r.discord_id, spins]
      );
    }
    await client.query('COMMIT');
    return { weekStart: w.prev_week_date, awarded: winners.map(r => ({ discordId: r.discord_id, rank: r.rank, upvotes: r.upvotes, spins: spinsByRank[r.rank] || 0 })) };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Checks on boot and every few minutes rather than sleeping until
// Monday: a deploy or restart over midnight must not skip a week, and
// the check is one INSERT that conflicts on every call but the first.
function startTrophyScheduler(pool) {
  const run = () => awardWeeklyTrophies(pool)
    .then(result => {
      if (result.awarded) {
        console.log(`[trophies] Week of ${result.weekStart} settled: ${result.awarded.length} awarded.`);
      }
    })
    .catch(err => console.error('[trophies] Weekly award failed:', err));
  run();
  const timer = setInterval(run, TROPHY_CHECK_MS);
  if (timer.unref) timer.unref();
  return timer;
}

module.exports = {
  WEEK_TZ,
  RANKED_UPVOTES_SQL,
  weekBounds,
  rankBuilders,
  toLeaderboardEntry,
  parseAppearance,
  rankedUpvotesFor,
  trophyCountFor,
  trophyPlacesFor,
  awardWeeklyTrophies,
  startTrophyScheduler
};
