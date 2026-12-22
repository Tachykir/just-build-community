// server/db.js
// Postgres connection pool + schema bootstrap.
//
// Railway injects DATABASE_URL automatically when you attach a Postgres
// plugin to this service. Locally, set DATABASE_URL in a .env file
// (see .env.example).

const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn(
    '[db] WARNING: DATABASE_URL is not set. The catalog API will fail until ' +
    'a Postgres connection string is provided (Railway sets this ' +
    'automatically once a Postgres plugin is attached).'
  );
}

const pool = new Pool({
  connectionString,
  // Railway's internal Postgres does not require SSL, but Railway's
  // public/proxy connection strings do. This keeps both working without
  // needing separate config.
  ssl: connectionString && connectionString.includes('railway')
    ? { rejectUnauthorized: false }
    : false
});

pool.on('error', (err) => {
  console.error('[db] Unexpected error on idle Postgres client', err);
});

// Creates the catalog_items table if it doesn't already exist. Safe to
// call on every boot.
async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS catalog_items (
      id        TEXT PRIMARY KEY,
      name      TEXT NOT NULL DEFAULT '',
      type      TEXT NOT NULL,
      rarity    TEXT NOT NULL CHECK (rarity IN ('Legendary', 'Mythic')),
      effect    TEXT NOT NULL DEFAULT '',
      element   TEXT NOT NULL DEFAULT '',
      affixes   JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_catalog_items_rarity ON catalog_items (rarity);
  `);

  // ---- Closed-beta access system ----
  //
  // users: one row per Discord account that has ever logged in. Created
  // the moment someone completes Discord OAuth2, regardless of whether
  // they have access yet - this lets an admin see "who's tried to log
  // in" and separates "known to us" from "has access".
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      discord_id TEXT PRIMARY KEY,
      username   TEXT NOT NULL DEFAULT '',
      avatar     TEXT,
      has_access BOOLEAN NOT NULL DEFAULT FALSE,
      has_bloodweb BOOLEAN NOT NULL DEFAULT FALSE,
      cosmetics  TEXT[] NOT NULL DEFAULT '{}',
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_login_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Columns added after initial release - ensure they exist on databases
  // created before these changes (CREATE TABLE IF NOT EXISTS above is a
  // no-op on an existing table, so it won't add new columns by itself).
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS has_bloodweb BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  // has_battle_sims: unlocks the Battle Simulations tab, gated the same
  // way as Bloodweb (a dedicated boolean rather than the cosmetics[]
  // array, since this isn't a cosmetic - it toggles a whole tab's
  // visibility, see hasBattleSims in loadSessionSummary() in
  // server/index.js). Granted by redeeming a 'battlesims' code, which
  // is generated with the human-facing prefix PLUS- (see codePrefix in
  // POST /api/access/codes in server/routes/access.js) - everything
  // internal still says "battlesims"; only the code text itself says
  // "PLUS" to the person redeeming it.
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS has_battle_sims BOOLEAN NOT NULL DEFAULT FALSE;
  `);
  // cosmetics: general-purpose set of unlocked cosmetic bundle keys
  // beyond Bloodweb (which kept its own dedicated has_bloodweb column
  // for backward compatibility with codes already issued). Each entry
  // is one of COSMETIC_KEYS below - 'matrixcore', 'neonsakura',
  // 'interstellar' - added the moment the matching code is redeemed.
  // Using an array instead of one boolean column per cosmetic means new
  // packs don't need another migration.
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS cosmetics TEXT[] NOT NULL DEFAULT '{}';
  `);
  // profile_description: a short user-written bio shown on their
  // Best Builders profile card (opened by clicking their name there,
  // or by clicking your own name in Options -> Account). Nobody but
  // the account owner can edit it (see PATCH /api/auth/me).
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_description TEXT NOT NULL DEFAULT '';
  `);
  // display_name: an optional player-chosen nickname shown everywhere
  // a builder's name is shown (Community Build cards, Best Builders
  // leaderboard, Builder Profile, share-link previews) INSTEAD of their
  // Discord username - but the Discord username itself (users.username,
  // and community_builds.discord_username on already-published builds)
  // is never overwritten or deleted; it stays in the database as the
  // underlying identity/audit trail regardless of what nickname is set.
  // Empty string (the default) means "no nickname set" - every read
  // site falls back to the Discord username in that case (see
  // resolveDisplayName() in server/lib/display-name.js). Editable only
  // by the account owner, same pattern and same place (Builder Profile
  // modal) as profile_description above - see PATCH /api/auth/me.
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '';
  `);
  // appearance: the player's Appearance Options (theme, frame, corners,
  // name colour, font, and the two sliders), as the same JSON blob the
  // browser used to keep to itself in localStorage. Stored per account
  // so the look follows the player across devices and sessions, and so
  // other people's names and profile frames can be drawn in THEIR
  // style - see server/lib/appearance.js for what is stored and what
  // part of it is public.
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS appearance JSONB;
  `);
  // praise: the PRAISE SYSTEM currency. +1 every time someone upvotes
  // one of this player's Community Builds, -1 if that upvote is later
  // retracted (see the vote transaction in
  // server/routes/community-builds.js) - always mirrors net upvotes
  // received exactly, never touched by anything else. Spent in the
  // Shop (server/routes/shop.js) to unlock cosmetic bundles at prices
  // an admin sets from the Admin Panel -> Site tab. Never goes
  // negative (GREATEST(0, ...) at both the award site and the spend
  // site).
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS praise INTEGER NOT NULL DEFAULT 0;
  `);

  // access_codes: single-use invite codes. redeemed_by is set once used;
  // a code with a non-null redeemed_by can never be used again.
  // expires_at is optional - NULL means "never expires as a code", but
  // note this only controls whether the code itself can still be
  // redeemed, not whether access it already granted expires (that's a
  // separate, simpler model: access, once granted, is permanent, per
  // the product decision already made).
  //
  // grants: what redeeming this code gives the user.
  //   'access'   - the original closed-beta site access.
  //   'bloodweb' - the Bloodweb cosmetic bundle (legacy dedicated column).
  //   'cosmetic:<key>' - one of the general-purpose cosmetic bundles
  //                       (matrixcore / neonsakura / interstellar /
  //                       bloodknight / arcanecosmos / ancientwilds /
  //                       cyberglitch / blazingembers / etchedrunes /
  //                       stormcaller / midashoard / holofoil /
  //                       glacialshatter / abyssaltide / solareclipse /
  //                       phantomveil / clockwork / toxichazard /
  //                       sourcecode / inkbrush / ironsentinel /
  //                       borealis / lanternfest / openingnight /
  //                       origami / sugarrush / vinyllounge /
  //                       chalkboard / blueprint / dune /
  //                       seraphim / zodiac / eventhorizon /
  //                       tsukuyomi / terrazzo / outrun /
  //                       pharaoh / overseer / prismaticvoid /
  //                       koipond / the seven Supporter styles),
  //                       'bundle:supporter' (all seven Supporter
  //                       styles at once, see cosmetics.js BUNDLES),
  //                       appended to users.cosmetics on redeem.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS access_codes (
      code        TEXT PRIMARY KEY,
      type        TEXT NOT NULL DEFAULT 'access',
      grants      TEXT NOT NULL DEFAULT 'access',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at  TIMESTAMPTZ,
      redeemed_by TEXT REFERENCES users(discord_id),
      redeemed_at TIMESTAMPTZ
    );
  `);
  await pool.query(`
    ALTER TABLE access_codes ADD COLUMN IF NOT EXISTS grants TEXT NOT NULL DEFAULT 'access';
  `);
  // The original schema had grants CHECK'd to ('access','bloodweb') only.
  // Cosmetic keys now arrive as free-form 'cosmetic:<key>' strings, so
  // that constraint (if it exists on an older DB) has to go - validation
  // for known grants values happens in application code instead (see
  // routes/access.js), same as everywhere else in this file.
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'access_codes_grants_check'
      ) THEN
        ALTER TABLE access_codes DROP CONSTRAINT access_codes_grants_check;
      END IF;
    END $$;
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_access_codes_redeemed_by ON access_codes (redeemed_by);
  `);
  // generated_by: which admin generated this code, so the admin panel
  // can show "Generated by: <discord name>" next to each one. Nullable
  // for backward compatibility with codes created before this column
  // existed (those just show as unattributed).
  await pool.query(`
    ALTER TABLE access_codes ADD COLUMN IF NOT EXISTS generated_by TEXT REFERENCES users(discord_id);
  `);

  // ---- Editable stat formulas (Equipment tab) ----
  //
  // stat_formulas: one row per formula "key" (e.g. 'critChance',
  // 'dodgeChance', 'thornsMastery'...), storing the numeric parameters
  // that formula uses (scale, cap, base, divisor, multiplier, ...) as a
  // JSON object. Only overrides are stored here - any key missing from
  // this table simply falls back to the built-in default (see
  // server/default-formulas.js), so an empty table behaves exactly like
  // the old hardcoded values.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stat_formulas (
      key        TEXT PRIMARY KEY,
      params     JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Preseason (bundle c593201c): Fire Mastery's apply cap dropped 70 -> 58.
  // A saved override row carries every param, so an admin save made
  // before the change would otherwise pin the old default forever.
  await pool.query(`
    UPDATE stat_formulas SET params = jsonb_set(params, '{cap}', '58'::jsonb), updated_at = now()
    WHERE key = 'fireMastery' AND params->>'cap' = '70';
  `);
  // Season 1 (OTA 1.0.10.3): new rating scales (SEASON_RATING_SCALES) -
  // Crit 350 -> 570, Dodge 350 -> 1820, Block 300 -> 730, Life Steal
  // 250 -> 3670. Same reason as above: move saved overrides that still
  // carry the old default.
  for (const [key, from, to] of [['critChance', 350, 570], ['dodgeChance', 350, 1820], ['blockChance', 300, 730], ['lifeSteal', 250, 3670]]) {
    await pool.query(
      `UPDATE stat_formulas SET params = jsonb_set(params, '{scale}', $3::jsonb), updated_at = now()
       WHERE key = $1 AND params->>'scale' = $2`,
      [key, String(from), String(to)]
    );
  }

  // affix_pool_overrides: one row per item type (e.g. 'Helm', 'Ring'),
  // storing the admin-edited list of affix names allowed to roll on
  // that item type in the Craft form (AFFIX_POOL[type].pool in
  // public/js/02-craft-form.js). Only overrides are stored - an item
  // type missing from this table falls back to
  // DEFAULT_AFFIX_POOLS[type] (server/default-affix-pools.js), same
  // "only store what differs from the default" pattern as
  // stat_formulas above. Deliberately does NOT cover fixedHealth /
  // hasDefense - those stay fixed frontend constants (see
  // server/default-affix-pools.js for why).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS affix_pool_overrides (
      item_type  TEXT PRIMARY KEY,
      pool       JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // glossary_overrides: one row per glossary entry, keyed by
  // "<chapter>::<identifier>" (identifier is that entry's `name` for
  // stats/statuses/arena/constants, or its `effect` for
  // legendary/mythic - see GLOSSARY_ENTRY_ID_FIELD in
  // server/routes/glossary.js). `fields` stores only the EDITED
  // text/value fields for that entry (e.g. { "desc": "..." } or
  // { "summary": "...", "mechanics": "..." }) - never the identifying
  // field itself, so a saved override always stays matched to the
  // right built-in entry even if this table is inspected directly.
  // Only overrides are stored; an entry with no row here simply
  // renders straight from GLOSSARY_DATA (public/js/08-glossary.js),
  // same "only store what differs from the default" pattern as
  // stat_formulas/affix_pool_overrides above. Admin-only edits - see
  // Admin Panel -> Glossary tab.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS glossary_overrides (
      entry_key  TEXT PRIMARY KEY,
      fields     JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // ---- Community Builds ----
  //
  // community_builds: a build "Made Public" from a visitor's Local
  // Builds tab. Snapshot shape mirrors the localStorage local-build
  // snapshot (mastery/masteryColor/equipment/items), plus attribution
  // (discord_id/discord_username, captured at publish time so the
  // card still shows a name even if the poster later changes their
  // Discord display name) and a denormalized vote tally kept in sync
  // by community_build_votes (see below).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS community_builds (
      id               TEXT PRIMARY KEY,
      name             TEXT NOT NULL DEFAULT 'Untitled Build',
      mastery          TEXT NOT NULL DEFAULT '',
      mastery_color    TEXT NOT NULL DEFAULT '',
      description      TEXT NOT NULL DEFAULT '',
      equipment        JSONB NOT NULL DEFAULT '[]'::jsonb,
      items            JSONB NOT NULL DEFAULT '[]'::jsonb,
      discord_id       TEXT NOT NULL REFERENCES users(discord_id),
      discord_username TEXT NOT NULL DEFAULT 'Unknown',
      upvotes          INTEGER NOT NULL DEFAULT 0,
      downvotes        INTEGER NOT NULL DEFAULT 0,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Older deployments created the table before "description" existed.
  await pool.query(`
    ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
  `);
  // load_count: how many DISTINCT visitors have clicked this build's
  // "Load" button (Community Builds list, Builder Profile modal).
  // Drives the "Popularity" % shown on each card - see
  // server/routes/community-builds.js. Deduped per (build, discord_id)
  // via community_build_loads below, same pattern as upvotes/downvotes
  // being deduped via community_build_votes - a single visitor
  // repeatedly clicking Load on their own build can't inflate it.
  await pool.query(`
    ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS load_count INTEGER NOT NULL DEFAULT 0;
  `);
  // just_loot_version: a SNAPSHOT of the site-wide "current version"
  // (site_settings.currentVersion) taken at the moment this build was
  // published, not a live reference to it - so a card's "Just Loot
  // <version>" tag always reflects what was current when that build
  // went up, and doesn't silently change out from under it if an
  // admin later updates the site-wide version. See
  // server/routes/community-builds.js (POST /) for where this is
  // captured, and server/routes/site-settings.js for the source value.
  await pool.query(`
    ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS just_loot_version TEXT NOT NULL DEFAULT '';
  `);
  // notes: the build's Notes textarea content, carried over read-only
  // from the Local Build snapshot at publish time - same treatment as
  // "description" above. Older deployments created the table before
  // this existed, hence the ADD COLUMN IF NOT EXISTS.
  await pool.query(`
    ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';
    ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS lineup JSONB;
  `);
  // tag: 'pvp' | 'pve' | NULL, copied as-is from the Local Build's own
  // `tag` at publish/republish time (see server/routes/community-builds.js
  // POST / and PUT /:id) - the single classification shown publicly
  // on the Community Builds card, kept in sync with the local build's
  // own selection whenever "Update Public Build" is used.
  await pool.query(`
    ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS tag TEXT;
  `);
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'community_builds_tag_check'
      ) THEN
        ALTER TABLE community_builds ADD CONSTRAINT community_builds_tag_check CHECK (tag IS NULL OR tag IN ('pvp', 'pve'));
      END IF;
    END $$;
  `);
  // updated_at: when the publisher last pushed "Update Public Build"
  // over this listing (PUT /api/community-builds/:id). NULL means it
  // has never been updated since it was first published, so every read
  // site treats COALESCE(updated_at, created_at) as "when this listing
  // last changed". created_at itself is never touched, so the original
  // publish date survives an update.
  await pool.query(`
    ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
  `);
  // "Latest" orders by last change, not first publish, so an updated
  // build comes back to the top of the list - hence the index is on
  // the same COALESCE expression the ORDER BY uses (a plain created_at
  // index can't serve it).
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_community_builds_created_at ON community_builds (created_at DESC);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_community_builds_updated_at
      ON community_builds ((COALESCE(updated_at, created_at)) DESC);
  `);
  // Backs the "Most Popular" and "Top Voted" sort options on the
  // paginated GET /api/community-builds (see SORT_COLUMNS in
  // server/routes/community-builds.js) - without these, those two
  // sort orders would need a full-table sort on every page fetched.
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_community_builds_load_count ON community_builds (load_count DESC, created_at DESC);
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_community_builds_score ON community_builds ((upvotes - downvotes) DESC, created_at DESC);
  `);

  // community_build_votes: one row per (build, voter) - the primary key
  // itself enforces "one vote per person per build". vote is 1 (up) or
  // -1 (down); changing your vote updates this row and adjusts the
  // build's upvotes/downvotes tally accordingly (see routes/community-builds.js).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS community_build_votes (
      build_id   TEXT NOT NULL REFERENCES community_builds(id) ON DELETE CASCADE,
      discord_id TEXT NOT NULL REFERENCES users(discord_id),
      vote       SMALLINT NOT NULL CHECK (vote IN (1, -1)),
      voted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (build_id, discord_id)
    );
  `);

  // community_build_loads: one row per (build, loader) - same shape as
  // community_build_votes above, minus the vote value. Its sole job is
  // to make load_count idempotent per visitor: POST /:id/load only
  // increments community_builds.load_count the first time a given
  // discord_id loads a given build (INSERT ... ON CONFLICT DO NOTHING
  // see routes/community-builds.js). Repeat clicks by the same person
  // still succeed (so the frontend's fire-and-forget request never
  // errors) but no longer move the "Popularity" needle.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS community_build_loads (
      build_id   TEXT NOT NULL REFERENCES community_builds(id) ON DELETE CASCADE,
      discord_id TEXT NOT NULL REFERENCES users(discord_id),
      loaded_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (build_id, discord_id)
    );
  `);

  // community_build_upvote_firsts: when a voter FIRST upvoted a build,
  // kept even after the vote is retracted. The vote route deletes and
  // re-inserts community_build_votes rows, so their voted_at restarts
  // on every re-cast; ranking "This Week" by it let anyone move an
  // old upvote into the current week by clearing and re-casting it.
  // The weekly ranking counts a standing upvote in the week of this
  // timestamp instead (see server/lib/leaderboard.js).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS community_build_upvote_firsts (
      build_id         TEXT NOT NULL REFERENCES community_builds(id) ON DELETE CASCADE,
      discord_id       TEXT NOT NULL REFERENCES users(discord_id),
      first_upvoted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (build_id, discord_id)
    );
  `);
  // Backfill for upvotes cast before the table existed. The best date
  // left for those is voted_at. ON CONFLICT keeps this a no-op on
  // every later boot.
  await pool.query(`
    INSERT INTO community_build_upvote_firsts (build_id, discord_id, first_upvoted_at)
    SELECT build_id, discord_id, voted_at
      FROM community_build_votes
     WHERE vote = 1
    ON CONFLICT DO NOTHING;
  `);

  // community_build_retired_upvotes: upvotes of builds that were since
  // removed (by the owner or an admin). Deleting a build cascades its
  // live votes away, so its standing upvotes (the owner's own excluded,
  // as in the rankings) are copied here first, with the week they were
  // first cast in. They keep counting for the builder in every ranking,
  // the Builder Profile total and the weekly Trophies
  // (server/lib/leaderboard.js). No foreign key to the build: it is gone.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS community_build_retired_upvotes (
      build_id         TEXT NOT NULL,
      builder_id       TEXT NOT NULL,
      voter_id         TEXT NOT NULL,
      first_upvoted_at TIMESTAMPTZ NOT NULL,
      retired_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (build_id, voter_id)
    );
    CREATE INDEX IF NOT EXISTS idx_retired_upvotes_builder ON community_build_retired_upvotes (builder_id);
  `);

  // Weekly Trophies: every Monday 00:00 (Europe/Warsaw) the top 3 of
  // the week that just ended get one each (server/lib/leaderboard.js).
  // weekly_trophy_weeks has one row per week already settled; its
  // primary key is what stops a restart or a second instance from
  // awarding the same week twice.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS weekly_trophy_weeks (
      week_start DATE PRIMARY KEY,
      awarded_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS weekly_trophies (
      week_start DATE NOT NULL REFERENCES weekly_trophy_weeks(week_start) ON DELETE CASCADE,
      discord_id TEXT NOT NULL REFERENCES users(discord_id),
      rank       SMALLINT NOT NULL,
      upvotes    INTEGER NOT NULL,
      PRIMARY KEY (week_start, discord_id)
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_weekly_trophies_user ON weekly_trophies (discord_id);
  `);
  // Spins: a Trophy also pays out cosmetic spins (3 / 2 / 1 for places
  // 1 / 2 / 3, see server/lib/leaderboard.js). weekly_trophies.spins
  // records what that week paid, users.spins is the unspent balance.
  await pool.query(`
    ALTER TABLE weekly_trophies ADD COLUMN IF NOT EXISTS spins INTEGER NOT NULL DEFAULT 0;
  `);
  await pool.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS spins INTEGER NOT NULL DEFAULT 0;
  `);
  // spin_log: every spin and what it gave, so a disputed result or a
  // suspected bug can be checked after the fact (server/routes/spins.js).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS spin_log (
      id           SERIAL PRIMARY KEY,
      discord_id   TEXT NOT NULL REFERENCES users(discord_id),
      spun_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      result       TEXT NOT NULL CHECK (result IN ('lose', 'win', 'duplicate')),
      cosmetic_key TEXT,
      praise_added INTEGER NOT NULL DEFAULT 0
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_spin_log_user ON spin_log (discord_id, spun_at DESC);
  `);
  // 'praise': a spin that paid a Praise prize (server/lib/spin-settings.js).
  // The table was created with a CHECK that doesn't allow it; swapped
  // once, only while the old definition is still there.
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'spin_log_result_check'
           AND pg_get_constraintdef(oid) NOT LIKE '%praise%'
      ) THEN
        ALTER TABLE spin_log DROP CONSTRAINT spin_log_result_check;
        ALTER TABLE spin_log ADD CONSTRAINT spin_log_result_check
          CHECK (result IN ('lose', 'win', 'duplicate', 'praise'));
      END IF;
    END $$;
  `);
  // 'spins': a spin that paid more Spins (2026-09-24). Same one-time
  // CHECK swap as above; spins_added records how many.
  await pool.query(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'spin_log_result_check'
           AND pg_get_constraintdef(oid) NOT LIKE '%spins%'
      ) THEN
        ALTER TABLE spin_log DROP CONSTRAINT spin_log_result_check;
        ALTER TABLE spin_log ADD CONSTRAINT spin_log_result_check
          CHECK (result IN ('lose', 'win', 'duplicate', 'praise', 'spins'));
      END IF;
    END $$;
  `);
  await pool.query(`ALTER TABLE spin_log ADD COLUMN IF NOT EXISTS spins_added INTEGER NOT NULL DEFAULT 0;`);
  // Tier the spin drew (2026-09-23, spin tiers); NULL for Praise, a
  // loss, or a spin from before tiers.
  await pool.query(`
    ALTER TABLE spin_log ADD COLUMN IF NOT EXISTS tier TEXT;
  `);
  // spin_purchases: spins bought in the Shop, for the same after-the-fact
  // checks spin_log allows (server/routes/shop.js POST /buy-spins).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS spin_purchases (
      id           SERIAL PRIMARY KEY,
      discord_id   TEXT NOT NULL REFERENCES users(discord_id),
      bought_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      quantity     INTEGER NOT NULL CHECK (quantity > 0),
      praise_spent INTEGER NOT NULL CHECK (praise_spent >= 0)
    );
  `);

  // ---- Local Builds (server-side mirror) ----
  //
  // local_builds: a server-side copy of a visitor's Local Builds tab
  // (which otherwise lives entirely in that browser's localStorage
  // see public/js/11-local-builds.js). Every save/rename/delete done
  // locally is mirrored here too (see server/routes/local-builds.js),
  // keyed by the SAME id the frontend already generates
  // ("build-<timestamp>"), so this table is just a 1:1 backup of what's
  // on-device, not a separate thing to keep in sync by hand.
  //
  // Privacy model: a normal user can only ever read/write rows where
  // discord_id = their own session (see requireSiteAccess + the
  // discord_id filter on every query in local-builds.js) - this is NOT
  // a public or shared list like community_builds. An admin (by
  // ADMIN_DISCORD_IDS, same as everywhere else) can additionally read
  // (never silently write) any user's rows, to help recover a build
  // from a lost/reset device on request.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS local_builds (
      id            TEXT NOT NULL,
      discord_id    TEXT NOT NULL REFERENCES users(discord_id),
      name          TEXT NOT NULL DEFAULT 'Untitled Build',
      mastery       TEXT NOT NULL DEFAULT '',
      mastery_color TEXT NOT NULL DEFAULT '',
      description   TEXT NOT NULL DEFAULT '',
      notes         TEXT NOT NULL DEFAULT '',
      equipment     JSONB NOT NULL DEFAULT '[]'::jsonb,
      items         JSONB NOT NULL DEFAULT '[]'::jsonb,
      saved_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (discord_id, id)
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_local_builds_discord_id ON local_builds (discord_id, updated_at DESC);
  `);
  // published_id: set once this Local Build has been "Made Public"
  // points at the resulting community_builds row so the frontend can
  // tell a build is already published (and offer "Update Public
  // Build" instead of "Make Public" again - see publishLocalBuild in
  // public/js/11-local-builds.js) and so a later edit here can be
  // re-pushed to that same row via PUT /api/community-builds/:id
  // instead of creating a duplicate. ON DELETE SET NULL: if the
  // published build is later deleted (e.g. by an admin), the local
  // build itself is untouched - it just goes back to being
  // unpublished, offering "Make Public" again.
  await pool.query(`
    ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS published_id TEXT REFERENCES community_builds(id) ON DELETE SET NULL;
  `);
  // tag: optional single classification for a build - 'pvp' or 'pve',
  // or NULL for "untagged". Chosen in the Save/Edit modal (see
  // public/js/11-local-builds.js). This is the ONLY tag that ever
  // travels with the build when it's published - see
  // community_builds.tag below and POST/PUT in
  // server/routes/community-builds.js, both of which copy this value
  // as-is rather than letting a build carry any other classification
  // publicly.
  await pool.query(`
    ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS tag TEXT;
  `);
  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'local_builds_tag_check'
      ) THEN
        ALTER TABLE local_builds ADD CONSTRAINT local_builds_tag_check CHECK (tag IS NULL OR tag IN ('pvp', 'pve'));
      END IF;
    END $$;
  `);

  // dpr / dpr_rounds: Training Dummy damage per round (average of the
  // Battle Simulations "Calculate DPR" run: original game combat code,
  // gear depth, dpr_rounds rounds) captured when the build was saved or
  // published. Shown on build cards, chat shares and the share image.
  await pool.query(`ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS dpr DOUBLE PRECISION;`);
  // Archived: kept, but out of the way - under "Archived" in Local
  // Builds and not offered as an enemy (public/js/11-local-builds.js).
  await pool.query(`ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT false;`);
  // Cross-device sync (public/js/11-local-builds.js mergeServerBuildsIntoLocal):
  // a build deleted on one device leaves its id here, so the others drop
  // their copy too (kept 120 days); the player's own groups (empty ones
  // included) and their order, shared by all their devices.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS local_build_deletions (
      discord_id TEXT NOT NULL REFERENCES users(discord_id),
      id         TEXT NOT NULL,
      deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (discord_id, id)
    );
  `);
  await pool.query(`DELETE FROM local_build_deletions WHERE deleted_at < now() - interval '120 days';`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS local_build_prefs (
      discord_id  TEXT PRIMARY KEY REFERENCES users(discord_id),
      groups      JSONB NOT NULL DEFAULT '[]'::jsonb,
      group_order JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // ---- SHARING GROUPS (server/routes/sharing-groups.js) ----
  // A player's own group of Discord accounts. Its owner adds the
  // members; every member can share Local Builds with it and sees what
  // the others shared. A share is a pointer to the owner's local_builds
  // row, so the group always shows the build as it is now, and deleting
  // the build (or leaving the group) takes the share away.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sharing_groups (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      owner_id    TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sharing_group_members (
      group_id    TEXT NOT NULL REFERENCES sharing_groups(id) ON DELETE CASCADE,
      discord_id  TEXT NOT NULL,
      added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (group_id, discord_id)
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_sharing_group_members_user ON sharing_group_members (discord_id);`);
  // Joining by link: the owner turns an invite link on (invite_token) and
  // may set a password the link asks for (password_hash: scrypt, salted).
  await pool.query(`ALTER TABLE sharing_groups ADD COLUMN IF NOT EXISTS invite_token TEXT;`);
  await pool.query(`ALTER TABLE sharing_groups ADD COLUMN IF NOT EXISTS password_hash TEXT;`);
  // Off: only the owner shares builds with the group, members read.
  await pool.query(`ALTER TABLE sharing_groups ADD COLUMN IF NOT EXISTS members_can_share BOOLEAN NOT NULL DEFAULT true;`);
  // The group leaderboard (Leaderboard -> Groups): groups by upvotes, one
  // per account. listed = false keeps a group off it.
  await pool.query(`ALTER TABLE sharing_groups ADD COLUMN IF NOT EXISTS listed BOOLEAN NOT NULL DEFAULT true;`);
  // On: anyone logged in can join from the leaderboard (the group's
  // password, if it has one, is asked for). Off by default.
  await pool.query(`ALTER TABLE sharing_groups ADD COLUMN IF NOT EXISTS open_join BOOLEAN NOT NULL DEFAULT false;`);
  // The group's colour (#rrggbb): its tab, its leaderboard row and its
  // invite card. NULL = the site's gold.
  await pool.query(`ALTER TABLE sharing_groups ADD COLUMN IF NOT EXISTS color TEXT;`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sharing_group_votes (
      group_id    TEXT NOT NULL REFERENCES sharing_groups(id) ON DELETE CASCADE,
      discord_id  TEXT NOT NULL,
      voted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (group_id, discord_id)
    );
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_sharing_groups_invite ON sharing_groups (invite_token) WHERE invite_token IS NOT NULL;`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sharing_group_builds (
      group_id    TEXT NOT NULL REFERENCES sharing_groups(id) ON DELETE CASCADE,
      discord_id  TEXT NOT NULL,
      build_id    TEXT NOT NULL,
      shared_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (group_id, discord_id, build_id),
      FOREIGN KEY (discord_id, build_id) REFERENCES local_builds(discord_id, id) ON DELETE CASCADE
    );
  `);
  await pool.query(`ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS dpr_rounds INTEGER;`);
  await pool.query(`ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS dpr DOUBLE PRECISION;`);
  await pool.query(`ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS dpr_rounds INTEGER;`);

  // pet: the battle pet saved with the build (species, rarity, level and
  // the carried item's effect). Shown on build cards and the share image.
  await pool.query(`ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS pet JSONB;`);
  await pool.query(`ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS pet JSONB;`);
  // Season 1: third build tag 'dung' (Dungeons) next to 'pvp' / 'pve',
  // and dungeon = { rune, level } - the Dungeon kit rune saved with a
  // build saved in Dungeon mode (public/js/11-local-builds.js).
  // Then 'hunt' (the weekly Hunt) and hunt_no: the Hunt number (Admin ->
  // Site) the build was saved for, see server/lib/build-tag.js.
  // Season 2: 'raid' (Raid Wars) and 'map' (World Map bosses).
  for (const table of ['local_builds', 'community_builds']) {
    await pool.query(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${table}_tag_check`);
    await pool.query(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_tag_check CHECK (tag IS NULL OR tag IN ('pvp', 'pve', 'dung', 'hunt', 'raid', 'map'))`);
    await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS dungeon JSONB`);
    await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS hunt_no INTEGER`);
  }
  // folder: the player's own group for a Local Build (Local Builds tab,
  // "Group"); '' = ungrouped. Never copied onto a Community Build.
  await pool.query(`ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS folder TEXT NOT NULL DEFAULT ''`);
  // lineup: a PvP / Dungeon lineup saved as one build - { mode, kits: [3 x
  // { name, mastery, masteryColor, equipment, pet, dungeon, schools }] }
  // (public/js/46-equipment-lineup.js); null for a single build.
  await pool.query(`ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS lineup JSONB`);
  await pool.query(`ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;`);
  // site_tag: the Build Tag (Admin -> Site, e.g. "Season 2") as it was
  // when the build was saved - a copy, not a reference, so changing the
  // setting never re-labels builds already saved. '' = no tag (every
  // build saved before the setting existed). See server/lib/build-tag.js
  // for exactly when each table takes the current value.
  await pool.query(`ALTER TABLE local_builds ADD COLUMN IF NOT EXISTS site_tag TEXT NOT NULL DEFAULT '';`);
  await pool.query(`ALTER TABLE community_builds ADD COLUMN IF NOT EXISTS site_tag TEXT NOT NULL DEFAULT '';`);

  // ---- Site Settings ----
  //
  // site_settings: a tiny generic key/value store for site-wide config
  // that isn't per-user and isn't a formula override - currently just
  // the current game version shown as a "Just Loot <version>" tag on
  // every Community Builds card (see server/routes/site-settings.js).
  // Admin-editable from the Admin Panel -> Site tab.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_settings (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // ---- Changelog ----
  //
  // changelog_entries: admin-authored "what's new" posts shown to every
  // visitor from a small button under the Options gear (see
  // views/partials/modal-changelog.html / server/routes/changelog.js).
  // Deliberately just title + description text (no rich formatting, no
  // versioning) - same "keep it simple" spirit as site_settings above.
  // author_discord_id records who posted it (admin identity at time of
  // posting) for an audit trail; nullable so a manually-inserted row
  // without a matching user still displays fine as unattributed.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS changelog_entries (
      id               TEXT PRIMARY KEY,
      title            TEXT NOT NULL,
      description      TEXT NOT NULL DEFAULT '',
      author_discord_id TEXT REFERENCES users(discord_id),
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_changelog_entries_created_at ON changelog_entries (created_at DESC);
  `);

  // ---- RAID (guild) system ----
  //
  // guilds: one row per guild. owner_discord_id is the founder - the
  // only one who can add/remove members or disband. Kept deliberately
  // simple (no ranks, no description, no invite links yet): a name and
  // an owner is enough for "create a guild, add people to it".
  await pool.query(`
    CREATE TABLE IF NOT EXISTS guilds (
      id               SERIAL PRIMARY KEY,
      name             TEXT NOT NULL,
      owner_discord_id TEXT NOT NULL REFERENCES users(discord_id),
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // Case-insensitive: two Raids named "Foo" and "foo" are the same
  // name as far as players are concerned, so this is a unique index
  // on lower(name), not name - the last line of defense against
  // duplicates if two creations race each other (see the friendly
  // pre-check in POST / in server/routes/guilds.js, which is what
  // players normally see; this index just guarantees it holds true
  // even under concurrent requests).
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_guilds_name_lower ON guilds (lower(name));
  `);
  // guild_members: one row per (guild, player). UNIQUE(discord_id) on
  // its own (not part of the primary key) means a player can only ever
  // be in ONE guild at a time - matches how a "raid roster" is talked
  // about in the request; joining a new one means leaving the old one
  // first via the app's own leave/disband flow. The owner is also a
  // normal row here (inserted at creation time in POST /api/guilds)
  // "is this person the owner" is just owner_discord_id = discord_id,
  // not a separate role column.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS guild_members (
      guild_id   INTEGER NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
      discord_id TEXT NOT NULL REFERENCES users(discord_id) UNIQUE,
      joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (guild_id, discord_id)
    );
  `);
  // guild_requests: pending invites (owner -> player) and applications
  // (player -> guild), unified in one table since they're the same
  // shape (a guild, a player, who needs to say yes) just started from
  // opposite ends. A partial unique index means a given player can
  // only have ONE pending request - invite or application, doesn't
  // matter which - against a given guild at a time; accepting/
  // declining/cancelling always deletes the row rather than leaving a
  // 'declined' one lying around, so a new request can always be made
  // fresh afterward.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS guild_requests (
      id         SERIAL PRIMARY KEY,
      guild_id   INTEGER NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
      discord_id TEXT NOT NULL REFERENCES users(discord_id),
      direction  TEXT NOT NULL CHECK (direction IN ('invite', 'application')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_guild_requests_one_pending_per_player
      ON guild_requests (guild_id, discord_id);
  `);

  // ---- PRAISE SHOP: custom (admin-defined) items ----
  //
  // The 7 cosmetic bundles (server/lib/cosmetics.js) are hardcoded
  // an admin can only set a Praise price for one, not invent a new
  // one out of thin air (there's no theme/border/font behind a name
  // typed into a text box). shop_items is the other half: freeform
  // items an admin creates directly from the Admin Panel -> Site tab,
  // with just a name, an optional description, and a price. They
  // don't unlock anything automatically - owning one just means it
  // shows up as "Owned" in the Shop and in the buyer's Profile, e.g.
  // for a title, a shout-out, a Discord role granted manually, or
  // anything else that doesn't need code to back it.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS shop_items (
      id          SERIAL PRIMARY KEY,
      name        TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price       INTEGER NOT NULL,
      active      BOOLEAN NOT NULL DEFAULT TRUE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // user_shop_items: one row per (player, item) they've bought.
  // ON DELETE CASCADE on item_id so deleting a shop item from the
  // Admin Panel cleans up ownership records rather than leaving
  // orphaned rows around.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_shop_items (
      discord_id   TEXT NOT NULL REFERENCES users(discord_id),
      item_id      INTEGER NOT NULL REFERENCES shop_items(id) ON DELETE CASCADE,
      purchased_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (discord_id, item_id)
    );
  `);

  // ---- LIVE CHAT: Global / Raid / Direct (1-on-1) ----
  //
  // One table for every channel kind, distinguished by `channel`
  // a short string key the rest of the app builds and parses:
  //   'global'                    -> the one shared Global room
  //   'raid:<guildId>'            -> members-only room for that Raid
  //   'dm:<idA>:<idB>'            -> a private 1-on-1, idA/idB always
  //                                  sorted lexicographically so both
  //                                  participants land on the same key
  //                                  regardless of who opened it first
  // No separate "channels" table: a channel simply exists the moment
  // its first message is sent (or, for `dm:`, the moment the thread
  // is opened - see GET /api/chat/dm/:discordId in routes/chat.js).
  // Access to a channel's history/socket is authorized per-request by
  // parsing this key server-side (raid membership check, or that the
  // caller's own discordId is one of the two dm: ids) - see
  // server/routes/chat.js and server/lib/chat-hub.js.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id            BIGSERIAL PRIMARY KEY,
      channel       TEXT NOT NULL,
      discord_id    TEXT NOT NULL REFERENCES users(discord_id),
      body          TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  // share_build_id: set when this message is a shared Community Build
  // card rather than (or alongside) plain text - see
  // server/lib/chat-hub.js and public/js/24-chat.js for how a message
  // carrying this renders as a clickable build card (Load / View)
  // instead of a text bubble. ON DELETE SET NULL rather than CASCADE:
  // if the shared build is later deleted, the chat message stays (it
  // still happened) but degrades to a plain "[shared build removed]"
  // notice rather than vanishing or dangling.
  await pool.query(`
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS share_build_id TEXT REFERENCES community_builds(id) ON DELETE SET NULL;
  `);
  // shared_build_snapshot: the OTHER way a message can carry a build
  // card - used for sharing a Local Build (public/js/11-local-builds.js),
  // which unlike a Community Build has no public id another player
  // could later fetch by (local_builds is private-per-owner by design,
  // see that table's own comment above). Instead of a reference, the
  // full snapshot (name/mastery/masteryColor/description/notes/
  // equipment/items/tag - same shape publishLocalBuild() already sends
  // to Community Builds) travels WITH the message itself, so a
  // recipient's Load button works with zero extra fetch and zero
  // access to the sender's private local_builds row. A message has
  // AT MOST ONE of share_build_id / shared_build_snapshot set, never
  // both - see the buildId/buildSnapshot branch in chat-hub.js's
  // 'message' handler.
  await pool.query(`
    ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS shared_build_snapshot JSONB;
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_created
      ON chat_messages (channel, created_at);
  `);

  // chat_reads: one row per (player, channel) recording the last time
  // they had that channel open/visible. Used only to compute unread
  // badges (GET /api/chat/unread) - comparing each channel's newest
  // message timestamp against this. Upserted whenever the player has
  // a channel actively open (see chat:read socket messages / POST
  // /api/chat/:channel/read).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chat_reads (
      discord_id TEXT NOT NULL REFERENCES users(discord_id),
      channel    TEXT NOT NULL,
      last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (discord_id, channel)
    );
  `);

  // ---- BANS ----
  // A banned account sees only an "Access Revoked" page and every API
  // call is refused (server/lib/bans.js). Admins can't be banned.
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS banned BOOLEAN NOT NULL DEFAULT FALSE;`);
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_at TIMESTAMPTZ;`);

  // ---- DAILY LOGIN REWARD ----
  // The Europe/Warsaw day the account last collected it (see
  // server/lib/daily-reward.js), so it pays once per calendar day.
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_reward_day DATE;`);
  // Consecutive days collected, ending on daily_reward_day. Walks the
  // 7-day table again and again, with a bigger multiplier each week.
  await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_reward_streak INTEGER NOT NULL DEFAULT 0;`);

  // ---- SITE VISITS ----
  // One row per app page load (server/lib/site-activity.js), for the
  // Admin Panel's "Visits this month" / "Visits in last 24h". visitor_id
  // is a random cookie id, so logged-out visitors count too. Rows older
  // than ~70 days are pruned, the admin only looks at this month.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_visits (
      id          BIGSERIAL PRIMARY KEY,
      visitor_id  TEXT NOT NULL,
      discord_id  TEXT,
      visited_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_site_visits_visited_at ON site_visits (visited_at);`);
  // A row is one sitting: last_seen_at moves forward while the visitor
  // stays active (server/lib/site-activity.js). Rows from before this
  // were one page load each and have none.
  await pool.query(`ALTER TABLE site_visits ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_site_visits_discord ON site_visits (discord_id, visited_at DESC);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_site_visits_visitor ON site_visits (visitor_id, visited_at DESC);`);

  // ---- PRAISE SHOP: purchase limit per custom item ----
  // Per player: NULL = unlimited, 1 = once, and so on. A player's
  // copies are counted in user_shop_items.quantity. Items that existed
  // before this get 1 (the column default), which is how they already
  // behaved; new items get whatever the admin sets.
  await pool.query(`ALTER TABLE shop_items ADD COLUMN IF NOT EXISTS purchase_limit INTEGER DEFAULT 1;`);
  await pool.query(`ALTER TABLE user_shop_items ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;`);

  // ---- INVENTORY & MARKETPLACE ----
  // user_inventory: styles a player holds but has not applied yet.
  // Spins (wins AND duplicates) and style codes put a row here instead
  // of unlocking straight away; "Use" applies it to the account
  // (users.cosmetics / has_bloodweb) and deletes the row. A row can
  // also be traded on the Marketplace: while it is offered in an open
  // listing, listing_id points at it and it can't be used or offered
  // again (server/routes/inventory.js, server/routes/market.js).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_inventory (
      id          BIGSERIAL PRIMARY KEY,
      discord_id  TEXT NOT NULL REFERENCES users(discord_id) ON DELETE CASCADE,
      item_type   TEXT NOT NULL DEFAULT 'style',
      item_key    TEXT NOT NULL,
      source      TEXT NOT NULL DEFAULT 'spin',
      source_ref  TEXT,
      listing_id  BIGINT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_user_inventory_owner ON user_inventory (discord_id, created_at DESC);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_user_inventory_listing ON user_inventory (listing_id) WHERE listing_id IS NOT NULL;`);

  // Gifts (2026-09-26): a player sends styles from their Inventory to
  // another player, who accepts or declines. While a gift is pending the
  // styles stay in the sender's Inventory marked with gift_id (like
  // listing_id for the Marketplace) and can't be used, sold or salvaged.
  // Accept moves them to the recipient; decline / cancel unmarks them.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS gifts (
      id            BIGSERIAL PRIMARY KEY,
      sender_id     TEXT NOT NULL REFERENCES users(discord_id) ON DELETE CASCADE,
      recipient_id  TEXT NOT NULL REFERENCES users(discord_id) ON DELETE CASCADE,
      note          TEXT NOT NULL DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      closed_at     TIMESTAMPTZ
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_gifts_recipient_pending ON gifts (recipient_id) WHERE status = 'pending';`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_gifts_sender_pending ON gifts (sender_id) WHERE status = 'pending';`);
  await pool.query(`ALTER TABLE user_inventory ADD COLUMN IF NOT EXISTS gift_id BIGINT;`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_user_inventory_gift ON user_inventory (gift_id) WHERE gift_id IS NOT NULL;`);

  // Codes with a number of uses (2026-09-24): max_uses players can each
  // redeem the code once; use_count counts them. Old codes are single
  // use (1), and redeemed_by keeps pointing at the first redeemer.
  await pool.query(`
    ALTER TABLE access_codes
      ADD COLUMN IF NOT EXISTS max_uses  INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS use_count INTEGER NOT NULL DEFAULT 0;
  `);
  await pool.query(`UPDATE access_codes SET use_count = 1 WHERE redeemed_by IS NOT NULL AND use_count = 0;`);
  // Who redeemed which code: one row per (code, player), so the same
  // player can never redeem the same code twice.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS access_code_uses (
      code        TEXT NOT NULL REFERENCES access_codes(code) ON DELETE CASCADE,
      discord_id  TEXT NOT NULL REFERENCES users(discord_id) ON DELETE CASCADE,
      used_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (code, discord_id)
    );
  `);
  await pool.query(`
    INSERT INTO access_code_uses (code, discord_id, used_at)
    SELECT code, redeemed_by, COALESCE(redeemed_at, created_at) FROM access_codes WHERE redeemed_by IS NOT NULL
    ON CONFLICT DO NOTHING;
  `);

  // market_listings: "I give <offer> for <want>". offer / want are
  // { praise, spins, styles: [key, ...] }. What the seller offers is
  // held while the listing is open (Praise / Spins taken off the
  // balance, styles marked with listing_id) and given back on cancel.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS market_listings (
      id          BIGSERIAL PRIMARY KEY,
      seller_id   TEXT NOT NULL REFERENCES users(discord_id) ON DELETE CASCADE,
      offer       JSONB NOT NULL,
      want        JSONB NOT NULL,
      note        TEXT NOT NULL DEFAULT '',
      status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'cancelled')),
      buyer_id    TEXT REFERENCES users(discord_id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      closed_at   TIMESTAMPTZ
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_market_listings_open ON market_listings (created_at DESC) WHERE status = 'open';`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_market_listings_seller ON market_listings (seller_id, created_at DESC);`);

  // ---- "Elemental Resist Rating" -> "Resist Rating" ----
  // The game renamed the affix (same stat, elementalResistRating). Every
  // stored copy of the name is rewritten once; later boots find nothing
  // to change (WHERE ... LIKE). Only the exact quoted JSON string is
  // replaced, so no other text can be touched. The client also accepts
  // the old name for builds kept in a browser (02a-game-item-formulas.js).
  const RESIST_OLD = '"Elemental Resist Rating"';
  const RESIST_NEW = '"Resist Rating"';
  for (const [table, column] of [
    ['catalog_items', 'affixes'],
    ['affix_pool_overrides', 'pool'],
    ['community_builds', 'equipment'],
    ['community_builds', 'items'],
    ['local_builds', 'equipment'],
    ['local_builds', 'items'],
    ['chat_messages', 'shared_build_snapshot']
  ]) {
    await pool.query(
      `UPDATE ${table} SET ${column} = replace(${column}::text, $1, $2)::jsonb
        WHERE ${column}::text LIKE '%' || $1 || '%'`,
      [RESIST_OLD, RESIST_NEW]
    );
  }
  // Glossary edits made by an admin follow the renamed stat entries.
  for (const [from, to] of [['stats::Elemental Resist', 'stats::Resist'], ['stats::Elemental Resist Rating', 'stats::Resist Rating']]) {
    await pool.query(
      `UPDATE glossary_overrides SET entry_key = $2
        WHERE entry_key = $1 AND NOT EXISTS (SELECT 1 FROM glossary_overrides WHERE entry_key = $2)`,
      [from, to]
    );
  }

  // Buy me a coffee payments from its webhook (server/lib/bmc.js). No
  // names or e-mails: only what the menu total needs.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bmc_payments (
      id          TEXT PRIMARY KEY,
      kind        TEXT NOT NULL,
      amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
      currency    TEXT,
      coffees     INTEGER NOT NULL DEFAULT 0,
      supporter   TEXT,
      refunded    BOOLEAN NOT NULL DEFAULT false,
      received_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  // Short share links (server/routes/share-links.js): a build code (the
  // Export / Share Link payload) kept under a short id, so a build can be
  // shared as /b/<id> without publishing it. The same code always gets
  // the same id (hash).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS share_links (
      id             TEXT PRIMARY KEY,
      hash           TEXT NOT NULL UNIQUE,
      code           TEXT NOT NULL,
      created_by     TEXT,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
      opens          INTEGER NOT NULL DEFAULT 0,
      last_opened_at TIMESTAMPTZ
    );
  `);
}

module.exports = { pool, ensureSchema };
