// server/lib/daily-reward.js
//
// Daily login reward: once per calendar day (Europe/Warsaw, the same
// day the weekly Trophies use) a player with site access who opens the
// app is paid that day's Spins and Praise from a 7-day table set in
// Admin -> Site -> Daily Login Reward.
//
// Streak: logging in on consecutive days counts Day 1, 2, 3, ... and
// walks the table over and over (Day 8 pays the Day 1 slot, Day 9 the
// Day 2 slot, ...). Each week of the streak raises the multiplier:
// week 1 x1, week 2 x2, and from week 3 on x1.5 on top of the week
// before (x3, x4.5, x6.75, ...). Paid amounts are rounded to whole
// numbers. An optional maxMultiplier (0 = none) caps the growth.
// Missing a day resets the streak to Day 1 at x1. A table of
// all zeros (the default) turns the reward off.
//
// Nothing is paid on page load: the page gets dailyRewardStatus() and
// shows a modal, and the player collects with its Claim button (POST
// /api/daily-reward/claim, server/routes/daily-reward.js). The claim is
// one conditional UPDATE, so two tabs cannot both collect the same day.

const SETTINGS_KEY = 'dailyReward';
const DAY_TZ = 'Europe/Warsaw';
const DAYS = 7;
const WEEK2_MULTIPLIER = 2;   // second week of an unbroken streak
const LATER_WEEK_GROWTH = 1.5; // each week after that: previous x 1.5
const BALANCE_CAP = 2000000000; // keeps a very long streak inside INTEGER
const LIMITS = { spins: [0, 100], praise: [0, 100000], maxMultiplier: [0, 1000] };
const DEFAULTS = Object.freeze({
  maxMultiplier: 0, // 0 = no cap
  days: Object.freeze(Array.from({ length: DAYS }, () => Object.freeze({ spins: 0, praise: 0 })))
}); // off until an admin sets it

function intIn(value, [min, max]) {
  const n = typeof value === 'number' ? value
    : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function normalizeDay(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const spins = intIn(src.spins, LIMITS.spins);
  const praise = intIn(src.praise, LIMITS.praise);
  return { spins: spins === null ? 0 : spins, praise: praise === null ? 0 : praise };
}

function normalize(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const cap = intIn(src.maxMultiplier, LIMITS.maxMultiplier);
  const maxMultiplier = cap === null ? DEFAULTS.maxMultiplier : cap;
  // Older settings held one { spins, praise } for every day.
  if (!Array.isArray(src.days)) {
    const same = normalizeDay(src);
    return { maxMultiplier, days: Array.from({ length: DAYS }, () => ({ ...same })) };
  }
  return { maxMultiplier, days: Array.from({ length: DAYS }, (_, i) => normalizeDay(src.days[i])) };
}

// Strict, for the admin form: an error message or the settings.
function parseAdminInput(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (!Array.isArray(b.days) || b.days.length !== DAYS) return { error: `Send ${DAYS} days.` };
  const days = [];
  for (let i = 0; i < DAYS; i++) {
    const d = b.days[i] && typeof b.days[i] === 'object' ? b.days[i] : {};
    const spins = intIn(d.spins, LIMITS.spins);
    if (spins === null) return { error: `Day ${i + 1} Spins: 0-${LIMITS.spins[1]}, whole number.` };
    const praise = intIn(d.praise, LIMITS.praise);
    if (praise === null) return { error: `Day ${i + 1} Praise: 0-${LIMITS.praise[1]}, whole number.` };
    days.push({ spins, praise });
  }
  const maxMultiplier = intIn(b.maxMultiplier, LIMITS.maxMultiplier);
  if (maxMultiplier === null) return { error: `Max multiplier: 0-${LIMITS.maxMultiplier[1]}, whole number (0 = no cap).` };
  return { settings: { maxMultiplier, days } };
}

async function loadDailyReward(db) {
  try {
    const { rows } = await db.query('SELECT value FROM site_settings WHERE key = $1', [SETTINGS_KEY]);
    return normalize(rows.length ? JSON.parse(rows[0].value) : null);
  } catch (err) {
    console.error('[daily-reward] load failed, using defaults:', err.message);
    return normalize(null);
  }
}

async function saveDailyReward(db, settings) {
  await db.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [SETTINGS_KEY, JSON.stringify(settings)]
  );
}

// Streak week (1-based) -> multiplier. Mirrored in SQL in
// claimDailyReward; keep the two in step.
function multiplierForWeek(week, maxMultiplier) {
  const m = week <= 1 ? 1 : WEEK2_MULTIPLIER * Math.pow(LATER_WEEK_GROWTH, week - 2);
  return maxMultiplier > 0 ? Math.min(m, maxMultiplier) : m;
}

// Streak day n (1-based, unbounded) -> table slot, multiplier and pay.
function rewardForStreak(settings, streak) {
  const n = Math.max(1, streak | 0);
  const slot = (n - 1) % DAYS;
  const multiplier = multiplierForWeek(Math.floor((n - 1) / DAYS) + 1, settings.maxMultiplier);
  const base = settings.days[slot];
  return {
    day: n, slot: slot + 1, multiplier,
    spins: Math.round(base.spins * multiplier), praise: Math.round(base.praise * multiplier)
  };
}

// Pays today's reward if it is still unclaimed. Returns what was added
// plus the streak position, or null (already claimed, turned off, no
// access, or any error - never throws).
async function claimDailyReward(db, discordId, { hasAccess }) {
  if (!discordId || !hasAccess) return null;
  try {
    const settings = await loadDailyReward(db);
    if (!settings.days.some(d => d.spins || d.praise)) return null;
    const spinsByDay = settings.days.map(d => d.spins);
    const praiseByDay = settings.days.map(d => d.praise);
    // New streak = yesterday's + 1 when yesterday was claimed, else 1.
    // Slot = (streak - 1) % 7 + 1 (SQL arrays are 1-based); the week's
    // multiplier as in multiplierForWeek(), amounts rounded.
    const { rows } = await db.query(
      `WITH today AS (SELECT (now() AT TIME ZONE $4)::date AS d),
            next AS (
              SELECT u.discord_id,
                     CASE WHEN u.daily_reward_day = today.d - 1
                          THEN COALESCE(u.daily_reward_streak, 0) + 1 ELSE 1 END AS streak
                FROM users u, today
               WHERE u.discord_id = $1
                 AND NOT u.banned
                 AND u.daily_reward_day IS DISTINCT FROM today.d
                 FOR UPDATE OF u
            ),
            pay AS (
              SELECT next.discord_id, next.streak, m.mult,
                     round(($2::int[])[(next.streak - 1) % $5 + 1] * m.mult) AS spins,
                     round(($3::int[])[(next.streak - 1) % $5 + 1] * m.mult) AS praise
                FROM next,
                     LATERAL (SELECT CASE WHEN (next.streak - 1) / $5 = 0 THEN 1::numeric
                                          WHEN $9::int > 0 THEN LEAST($9::numeric, $6::numeric * power($7::numeric, (next.streak - 1) / $5 - 1))
                                          ELSE $6::numeric * power($7::numeric, (next.streak - 1) / $5 - 1)
                                     END AS mult) m
            )
       UPDATE users u
          SET spins  = LEAST(u.spins::numeric  + pay.spins,  $8)::int,
              praise = LEAST(u.praise::numeric + pay.praise, $8)::int,
              daily_reward_day = today.d,
              daily_reward_streak = pay.streak
         FROM pay, today
        WHERE u.discord_id = pay.discord_id
          AND u.daily_reward_day IS DISTINCT FROM today.d
        RETURNING u.spins, u.praise, pay.streak`,
      [discordId, spinsByDay, praiseByDay, DAY_TZ, DAYS, WEEK2_MULTIPLIER, LATER_WEEK_GROWTH, BALANCE_CAP, settings.maxMultiplier]
    );
    if (!rows.length) return null;
    const paid = rewardForStreak(settings, rows[0].streak);
    return {
      ...paid,
      streak: rows[0].streak,
      totalSpins: rows[0].spins,
      totalPraise: rows[0].praise
    };
  } catch (err) {
    console.error('[daily-reward] claim failed:', err.message);
    return null;
  }
}

// The Daily Login modal's view for one player, claimed or not:
// { enabled, claimable, claimedToday, day, multiplier, spins, praise,
// week } - day/amounts are today's (what Claim pays, or what was paid),
// week the 7 days of the streak's current week with this week's
// multiplier (done = collected). null: no access, banned, unknown
// account, or any error. enabled false: the reward is off (all zeros).
async function dailyRewardView(db, discordId, { hasAccess }) {
  if (!discordId || !hasAccess) return null;
  try {
    const settings = await loadDailyReward(db);
    if (!settings.days.some(d => d.spins || d.praise)) return { enabled: false, claimable: false };
    const { rows } = await db.query(
      `SELECT daily_reward_day = (now() AT TIME ZONE $2)::date AS claimed_today,
              CASE WHEN daily_reward_day = (now() AT TIME ZONE $2)::date THEN GREATEST(1, COALESCE(daily_reward_streak, 1))
                   WHEN daily_reward_day = (now() AT TIME ZONE $2)::date - 1 THEN COALESCE(daily_reward_streak, 0) + 1
                   ELSE 1 END AS streak
         FROM users
        WHERE discord_id = $1 AND NOT banned`,
      [discordId, DAY_TZ]
    );
    if (!rows.length) return null;
    const claimedToday = rows[0].claimed_today === true;
    const streak = rows[0].streak;
    const today = rewardForStreak(settings, streak);
    const weekStart = streak - ((streak - 1) % DAYS);
    const week = Array.from({ length: DAYS }, (_, i) => {
      const r = rewardForStreak(settings, weekStart + i);
      const n = weekStart + i;
      return { day: r.day, spins: r.spins, praise: r.praise, done: n < streak || (claimedToday && n === streak), today: n === streak };
    });
    return {
      enabled: true, claimable: !claimedToday, claimedToday,
      day: today.day, multiplier: today.multiplier, spins: today.spins, praise: today.praise, week
    };
  } catch (err) {
    console.error('[daily-reward] view failed:', err.message);
    return null;
  }
}

// What today's Claim would pay, without paying it (the page load
// offer): the view when it can still be claimed, else null.
async function dailyRewardStatus(db, discordId, opts) {
  const view = await dailyRewardView(db, discordId, opts);
  return view && view.claimable && (view.spins || view.praise) ? view : null;
}

module.exports = {
  dailyRewardStatus,
  dailyRewardView,
  DAYS, DEFAULTS, LIMITS,
  loadDailyReward, saveDailyReward, parseAdminInput, claimDailyReward, rewardForStreak, multiplierForWeek
};
