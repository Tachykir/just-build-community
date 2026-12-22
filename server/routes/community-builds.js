// server/routes/community-builds.js
//
// Community Builds: server-side-persisted builds published from a
// visitor's Local Builds tab ("Make Public"), browsable by everyone
// with site access, with up/down voting and admin-only deletion.
//
// GET    /api/community-builds            -> requires confirmed site access.
//                                             Returns every published build,
//                                             newest first, including each
//                                             voter's own vote (if any).
// POST   /api/community-builds            -> requires confirmed site access.
//                                             Publishes a build snapshot
//                                             (same shape as a Local Build)
//                                             under the caller's Discord
//                                             identity.
// PUT    /api/community-builds/:id        -> requires confirmed site access,
//                                             AND caller must be the
//                                             original publisher (or an
//                                             admin). "Update Public
//                                             Build" - overwrites the
//                                             build's content in place
//                                             (votes/popularity/id/
//                                             attribution untouched) so a
//                                             locally-edited build can be
//                                             re-published without
//                                             duplicating the listing.
// DELETE /api/community-builds/:id        -> admin only.
// POST   /api/community-builds/:id/vote   -> requires confirmed site access.
//                                             Body: { vote: 1 | -1 | 0 }.
//                                             0 clears an existing vote.
//                                             Casting the same vote again
//                                             also clears it (toggle).
// POST   /api/community-builds/:id/load   -> requires confirmed site access.
//                                             Increments the build's load
//                                             counter (fired from the
//                                             frontend's "Load" button),
//                                             deduped per (build, discord_id)
//                                             via community_build_loads
//                                             same pattern as vote's
//                                             PRIMARY KEY (build_id,
//                                             discord_id) - so repeat
//                                             clicks from the same person
//                                             don't move the counter.
//                                             Feeds the "popularity" %
//                                             below.
// GET    /api/community-builds/:id        -> requires confirmed site access.
//                                             A single published build,
//                                             for the "Copy Link" share
//                                             feature on a card.
// GET    /api/community-builds/leaderboard -> requires confirmed site access.
//                                             "Best Builders": ranking
//                                             upvotes (own votes excluded)
//                                             all-time and for the
//                                             calendar week from Monday
//                                             00:00 Europe/Warsaw - see
//                                             server/lib/leaderboard.js.
//
// Every build returned by GET / and GET /builder/:discordId also
// carries a "popularity" field: loadCount relative to the site's
// single most-loaded build, as a rounded 0-100 %. Frontend filtering/
// sorting/searching on Community Builds (by popularity, by score, or
// by tag/effect/mastery-name search) is done client-side over this
// full list - see public/js/12-community-builds.js.

const express = require('express');
const { normalizeDpr } = require('../lib/dpr');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, requireSiteAccess, optionalSiteAccess } = require('../middleware/auth');
const { resolveDisplayName } = require('../lib/display-name');
const { readCurrentBuildTag, readCurrentHuntNumber, parseHuntNumber } = require('../lib/build-tag');
const { publicAppearance } = require('../lib/appearance');
const { cleanDungeon, lineupJson } = require('../lib/lineup');
const { weekBounds, rankBuilders, toLeaderboardEntry, rankedUpvotesFor, trophyCountFor, trophyPlacesFor } = require('../lib/leaderboard');

const MAX_EQUIPMENT_ENTRIES = 20;
const MAX_ITEMS_ENTRIES = 200;
const MAX_DESCRIPTION_LENGTH = 200;

// Shape check for the items a published build carries. Other players
// load these straight into their own workspace, so this is the one
// place that sees every item before it reaches someone else's browser.
// The client escapes what it renders, but a build is stored once and
// read by every future version of the client, so the server does not
// rely on that: text fields are capped and must be text.
const MAX_ITEM_TEXT_LENGTH = 120;
const ITEM_TEXT_FIELDS = ['name', 'effectName', 'effect', 'type', 'slot', 'rarity', 'rarityKey', 'element'];
function itemsProblem(items) {
  if (!Array.isArray(items)) return null;
  for (const entry of items) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return 'Each item entry must be an object.';
    const data = entry.data;
    if (data === undefined || data === null) continue;
    if (typeof data !== 'object' || Array.isArray(data)) return 'Each item\'s "data" must be an object.';
    for (const field of ITEM_TEXT_FIELDS) {
      const value = data[field];
      if (value === undefined || value === null) continue;
      if (typeof value !== 'string') return `Item field "${field}" must be text.`;
      if (value.length > MAX_ITEM_TEXT_LENGTH) return `Item field "${field}" is too long.`;
    }
  }
  return null;
}
const VALID_TAGS = new Set(['pvp', 'pve', 'dung', 'hunt', 'raid', 'map']);
// A published HUNT build keeps the Hunt its Local Build was saved for
// (body huntNo), but never one after the current Hunt; without one it
// takes the current Hunt. Any other tag: none.
async function huntNoFor(tag, requested) {
  if (tag !== 'hunt') return null;
  const current = await readCurrentHuntNumber(pool);
  const asked = parseHuntNumber(requested);
  if (asked && (!current || asked <= current)) return asked;
  return current;
}

function normalizeTag(tag) {
  if (tag === undefined || tag === null || tag === '') return null;
  return VALID_TAGS.has(tag) ? tag : undefined; // undefined = invalid
}

// Whitelisted ORDER BY clauses for GET /api/community-builds?sort=...
// Keyed by the "sort" values the frontend sends (see
// public/js/12-community-builds.js) - never interpolate req.query.sort
// directly into SQL, only ever use it to look up one of these.
// popularity/votes match idx_community_builds_load_count and
// idx_community_builds_score respectively (see server/db.js).
// "newest" means last changed, not first published: pushing "Update
// Public Build" sets updated_at (see PUT /:id) and brings the listing
// back to the top, which is the point of re-publishing an edited
// build. updated_at is NULL until the first update, hence the COALESCE
// - it matches idx_community_builds_updated_at in server/db.js.
const LAST_CHANGED = 'COALESCE(cb.updated_at, cb.created_at)';
const SORT_COLUMNS = {
  newest: `${LAST_CHANGED} DESC`,
  popularity: `cb.load_count DESC, ${LAST_CHANGED} DESC`,
  votes: `(cb.upvotes - cb.downvotes) DESC, ${LAST_CHANGED} DESC`
};
const DEFAULT_PAGE_SIZE = 30;
const MAX_PAGE_SIZE = 30;

// row.discord_username is the Discord name SNAPSHOTTED at publish time
// (see POST / below) - kept permanently in the database as-is, per
// design, even if the poster later changes their Discord name.
// row.live_display_name (present when the query below JOINs `users`)
// is that same person's CURRENT nickname (users.display_name), if
// they've set one. What we expose to the frontend as "discordUsername"
// is the resolved *display* name - nickname if set, otherwise the
// Discord snapshot - so a nickname edit is reflected on every
// build/leaderboard row immediately, exactly like changing your avatar
// or bio would be, without needing to touch the stored snapshot itself.
function rowToBuild(row, myVote) {
  return {
    id: row.id,
    name: row.name,
    mastery: row.mastery,
    masteryColor: row.mastery_color,
    description: row.description || '',
    notes: row.notes || '',
    equipment: row.equipment || [],
    items: row.items || [],
    discordId: row.discord_id,
    discordUsername: resolveDisplayName(row.live_display_name, row.discord_username),
    // The author's own Appearance Options, so their name is drawn in
    // the colour and font THEY picked wherever their build is listed
    // (see applyUserStyle in public/js/12-community-builds.js). Null
    // for anyone who never changed theirs.
    authorAppearance: publicAppearance(row.author_appearance),
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    score: row.upvotes - row.downvotes,
    myVote: myVote || 0,
    loadCount: row.load_count || 0,
    // The site-wide version as it stood the last time this listing was
    // published or updated (see POST / and PUT /:id) - not the live
    // one, so an admin bumping site_settings.currentVersion afterwards
    // doesn't silently re-label everyone's builds. Pushing "Update
    // Public Build" is what re-reads it.
    justLootVersion: row.just_loot_version || '',
    // Build Tag (e.g. "Season 2") copied at the same moments as the
    // version above - see server/lib/build-tag.js.
    siteTag: row.site_tag || '',
    // 'pvp' | 'pve' | null - the single classification carried over
    // from the Local Build's own tag at publish/republish time (see
    // POST / and PUT /:id below). Never any other value.
    tag: row.tag || null,
    huntNo: row.tag === 'hunt' && row.hunt_no != null ? Number(row.hunt_no) : null,
    dpr: row.dpr != null ? Number(row.dpr) : null,
    dprRounds: row.dpr_rounds != null ? Number(row.dpr_rounds) : null,
    pet: row.pet || null,
    dungeon: row.dungeon || null,
    lineup: row.lineup || null,
    archivedAt: row.archived_at || null,
    createdAt: row.created_at,
    // When the listing last changed - the update time once it has been
    // re-published, otherwise the original publish time. This is what
    // "Latest" sorts on and what the card's date shows, so the date on
    // a card always explains its position in the list.
    updatedAt: row.updated_at || null,
    lastChangedAt: row.updated_at || row.created_at
  };
}

// Popularity is "Load" clicks relative to the single most-loaded build
// on the site, expressed as a % (the most-loaded build is always
// 100%). Takes the already-mapped build objects (need .loadCount) and
// the site-wide max load_count - NOT just the max within the current
// response - so the number means the same thing everywhere it's shown
// (list, search results, builder profile).
function attachPopularity(builds, maxLoad) {
  builds.forEach(b => {
    b.popularity = maxLoad > 0 ? Math.round((b.loadCount / maxLoad) * 100) : 0;
  });
  return builds;
}

async function getMaxLoadCount(client) {
  const { rows } = await (client || pool).query(
    'SELECT COALESCE(MAX(load_count), 0)::int AS max FROM community_builds'
  );
  return (rows[0] && rows[0].max) || 0;
}

// GET /api/community-builds?limit=&offset=&sort=newest|popularity|votes
//
// Paginated - mirrors the "Load more" pattern used by Local Builds
// (see public/js/11-local-builds.js), but server-side since this list
// isn't already sitting in memory. sort picks the ORDER BY (paging
// restarts from offset 0 whenever it changes, since a different sort
// is a different row order - see refreshCommunityBuilds() in
// public/js/12-community-builds.js). Response shape:
//   { builds: [...], total: <int>, hasMore: <bool> }
router.get('/', optionalSiteAccess, async (req, res) => {
  try {
    const sort = Object.prototype.hasOwnProperty.call(SORT_COLUMNS, req.query.sort)
      ? req.query.sort
      : 'newest';
    const orderBy = SORT_COLUMNS[sort];

    let limit = parseInt(req.query.limit, 10);
    if (!Number.isFinite(limit) || limit <= 0) limit = DEFAULT_PAGE_SIZE;
    limit = Math.min(limit, MAX_PAGE_SIZE);

    let offset = parseInt(req.query.offset, 10);
    if (!Number.isFinite(offset) || offset < 0) offset = 0;

    // Archived builds are hidden from the normal list and fetched
    // separately by the collapsible section under it.
    const wantArchived = req.query.archived === '1' || req.query.archived === 'true';
    // The archive is listed whole for everyone (logged out too), like the
    // active list. (It was admins only - anyone else saw just their own.)
    const ownArchiveOnly = false;
    const ownerFilter = ownArchiveOnly ? ' AND discord_id = $1' : '';
    const archiveFilter = (wantArchived ? 'cb.archived_at IS NOT NULL' : 'cb.archived_at IS NULL') + (ownArchiveOnly ? ' AND cb.discord_id = $1' : '');
    // Same condition without the alias: the COUNT below queries the
    // table on its own, where "cb" doesn't exist - using the aliased
    // form there made Postgres reject the query ("missing FROM-clause
    // entry for table cb"), which failed the whole endpoint and left
    // the tab showing "Failed to load community builds."
    const archiveFilterNoAlias = wantArchived ? 'archived_at IS NOT NULL' : 'archived_at IS NULL';

    const [{ rows }, { rows: countRows }, maxLoad] = await Promise.all([
      pool.query(
        `SELECT cb.*, v.vote AS my_vote, u.display_name AS live_display_name, u.appearance AS author_appearance
           FROM community_builds cb
           LEFT JOIN community_build_votes v
             ON v.build_id = cb.id AND v.discord_id = $1
           LEFT JOIN users u
             ON u.discord_id = cb.discord_id
          WHERE ${archiveFilter}
          ORDER BY ${orderBy}
          LIMIT $2 OFFSET $3`,
        [req.discordId || null, limit, offset]
      ),
      ownArchiveOnly
        ? pool.query(`SELECT COUNT(*)::int AS count FROM community_builds WHERE ${archiveFilterNoAlias}${ownerFilter}`, [req.discordId || null])
        : pool.query(`SELECT COUNT(*)::int AS count FROM community_builds WHERE ${archiveFilterNoAlias}`),
      // Popularity is relative to the site-wide max load_count, not
      // just the max within this page - otherwise the % would shift
      // depending on which page/sort you're looking at.
      getMaxLoadCount()
    ]);

    const total = countRows[0].count;
    const builds = rows.map(r => rowToBuild(r, r.my_vote));
    attachPopularity(builds, maxLoad);

    res.json({
      builds,
      total,
      hasMore: offset + builds.length < total
    });
  } catch (err) {
    console.error('[community-builds] GET failed:', err);
    res.status(500).json({ error: 'Failed to load community builds.' });
  }
});

// POST /api/community-builds/exists - body { ids: [...] }. Which of
// these listings still exist, so Local Builds can drop the link to one
// removed by its owner elsewhere or by an admin (and offer "Make Public"
// again). Archived listings still exist.
router.post('/exists', requireSiteAccess, async (req, res) => {
  const ids = Array.isArray(req.body && req.body.ids)
    ? [...new Set(req.body.ids.filter(id => typeof id === 'string' && id.length <= 100))].slice(0, 500)
    : [];
  if (!ids.length) return res.json({ existing: [] });
  try {
    const { rows } = await pool.query('SELECT id FROM community_builds WHERE id = ANY($1::text[])', [ids]);
    res.json({ existing: rows.map(r => r.id) });
  } catch (err) {
    console.error('[community-builds] POST /exists failed:', err);
    res.status(500).json({ error: 'Could not check builds.' });
  }
});

// POST /api/community-builds - "Make Public" from the Local Builds tab.
// Body: { name, mastery, masteryColor, description, notes, equipment: [...], items: [...] }
// "description" and "notes" are carried over read-only from the Local
// Build snapshot - there's no way to edit either once published, same
// as equipment/items.
router.post('/', requireSiteAccess, async (req, res) => {
  const { name, mastery, masteryColor, description, notes, equipment, items, tag, dpr, dprRounds, pet, dungeon, huntNo, lineup } = req.body || {};
  const dprFields = normalizeDpr(dpr, dprRounds);
  const safePet = pet && typeof pet === 'object' && !Array.isArray(pet) ? pet : null;

  if (equipment !== undefined && !Array.isArray(equipment)) {
    return res.status(400).json({ error: '"equipment" must be an array.' });
  }
  if (items !== undefined && !Array.isArray(items)) {
    return res.status(400).json({ error: '"items" must be an array.' });
  }
  if (Array.isArray(equipment) && equipment.length > MAX_EQUIPMENT_ENTRIES) {
    return res.status(400).json({ error: 'Too many equipment entries.' });
  }
  if (Array.isArray(items) && items.length > MAX_ITEMS_ENTRIES) {
    return res.status(400).json({ error: 'Too many item entries.' });
  }
  {
    const problem = itemsProblem(items);
    if (problem) return res.status(400).json({ error: problem });
  }
  if (description !== undefined && typeof description !== 'string') {
    return res.status(400).json({ error: '"description" must be a string.' });
  }
  if (typeof description === 'string' && description.length > MAX_DESCRIPTION_LENGTH) {
    return res.status(400).json({ error: 'Description is too long.' });
  }
  if (notes !== undefined && typeof notes !== 'string') {
    return res.status(400).json({ error: '"notes" must be a string.' });
  }
  const normalizedTag = normalizeTag(tag);
  if (normalizedTag === undefined) {
    return res.status(400).json({ error: '"tag" must be "pvp", "pve", "dung", "hunt", or empty.' });
  }

  try {
    const { rows: userRows } = await pool.query(
      'SELECT username FROM users WHERE discord_id = $1',
      [req.discordId]
    );
    const discordUsername = (userRows[0] && userRows[0].username) || 'Unknown';

    // Snapshot the site-wide "current version" at publish time (same
    // value GET /api/site-settings returns) so it's frozen onto this
    // build permanently - see just_loot_version in server/db.js.
    const { rows: versionRows } = await pool.query(
      "SELECT value FROM site_settings WHERE key = 'currentVersion'"
    );
    const justLootVersion = (versionRows[0] && versionRows[0].value) || '';
    const siteTag = await readCurrentBuildTag(pool);
    const safeHuntNo = await huntNoFor(normalizedTag, huntNo);

    const id = 'cbuild-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const safeName = (typeof name === 'string' && name.trim()) || 'Untitled Build';
    const safeDescription = typeof description === 'string' ? description.trim() : '';
    const safeNotes = typeof notes === 'string' ? notes : '';

    const { rows } = await pool.query(
      `INSERT INTO community_builds
         (id, name, mastery, mastery_color, description, notes, equipment, items, discord_id, discord_username, just_loot_version, tag, dpr, dpr_rounds, pet, site_tag, dungeon, hunt_no, lineup)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17::jsonb, $18, $19::jsonb)
       RETURNING *`,
      [
        id,
        safeName,
        typeof mastery === 'string' ? mastery : '',
        typeof masteryColor === 'string' ? masteryColor : '',
        safeDescription,
        safeNotes,
        JSON.stringify(equipment || []),
        JSON.stringify(items || []),
        req.discordId,
        discordUsername,
        justLootVersion,
        normalizedTag,
        dprFields.dpr,
        dprFields.dprRounds,
        safePet ? JSON.stringify(safePet) : null,
        siteTag,
        cleanDungeon(dungeon) ? JSON.stringify(cleanDungeon(dungeon)) : null,
        safeHuntNo,
        lineupJson(lineup)
      ]
    );

    res.status(201).json(rowToBuild(rows[0], 0));
  } catch (err) {
    console.error('[community-builds] POST failed:', err);
    res.status(500).json({ error: 'Failed to publish build.' });
  }
});

// PUT /api/community-builds/:id - "Update Public Build": re-publishes
// a Local Build's current content over an already-published Community
// Build, so an edit made locally (new gear, renamed, redescribed) can
// be pushed live without creating a duplicate listing. Only the
// original publisher (req.discordId === the build's discord_id) or an
// admin may do this - checked explicitly below rather than via
// requireAdmin, since a regular user updating their OWN build is the
// whole point of this route. Preserves id, discord_id/discord_username
// (attribution never changes), upvotes/downvotes/load_count (votes and
// popularity earned so far aren't reset by an edit) and created_at
// (the original publish date) - the build content itself is
// overwritten.
//
// Three things an update deliberately does NOT preserve:
//   - just_loot_version is re-read from site_settings.currentVersion,
//     so the card's version tag describes the gear that is actually in
//     the listing now. Keeping the first-publish version would label a
//     rebuilt-for-the-new-patch build with the old patch.
//   - site_tag (Build Tag) is re-read the same way, for the same
//     reason (server/lib/build-tag.js).
//   - updated_at is stamped, which lifts the build back to the top of
//     "Latest" (see SORT_COLUMNS above) - a re-published build is new
//     content and should be seen as such.
// Body: same shape as POST / - { name, mastery, masteryColor,
// description, notes, equipment, items }.
router.put('/:id', requireSiteAccess, async (req, res) => {
  const { id } = req.params;
  const { name, mastery, masteryColor, description, notes, equipment, items, tag, dpr, dprRounds, pet, dungeon, huntNo, lineup } = req.body || {};
  const dprFields = normalizeDpr(dpr, dprRounds);
  const safePet = pet && typeof pet === 'object' && !Array.isArray(pet) ? pet : null;

  if (equipment !== undefined && !Array.isArray(equipment)) {
    return res.status(400).json({ error: '"equipment" must be an array.' });
  }
  if (items !== undefined && !Array.isArray(items)) {
    return res.status(400).json({ error: '"items" must be an array.' });
  }
  if (Array.isArray(equipment) && equipment.length > MAX_EQUIPMENT_ENTRIES) {
    return res.status(400).json({ error: 'Too many equipment entries.' });
  }
  if (Array.isArray(items) && items.length > MAX_ITEMS_ENTRIES) {
    return res.status(400).json({ error: 'Too many item entries.' });
  }
  {
    const problem = itemsProblem(items);
    if (problem) return res.status(400).json({ error: problem });
  }
  if (description !== undefined && typeof description !== 'string') {
    return res.status(400).json({ error: '"description" must be a string.' });
  }
  if (typeof description === 'string' && description.length > MAX_DESCRIPTION_LENGTH) {
    return res.status(400).json({ error: 'Description is too long.' });
  }
  if (notes !== undefined && typeof notes !== 'string') {
    return res.status(400).json({ error: '"notes" must be a string.' });
  }
  const normalizedTag = normalizeTag(tag);
  if (normalizedTag === undefined) {
    return res.status(400).json({ error: '"tag" must be "pvp", "pve", "dung", "hunt", or empty.' });
  }

  try {
    const { rows: existingRows } = await pool.query(
      'SELECT discord_id FROM community_builds WHERE id = $1',
      [id]
    );
    if (!existingRows.length) {
      return res.status(404).json({ error: 'Build not found - it may have been deleted.' });
    }
    if (existingRows[0].discord_id !== req.discordId && !req.isAdmin) {
      return res.status(403).json({ error: 'You can only update your own published builds.' });
    }

    const safeName = (typeof name === 'string' && name.trim()) || 'Untitled Build';
    const safeDescription = typeof description === 'string' ? description.trim() : '';
    const safeNotes = typeof notes === 'string' ? notes : '';

    // Re-snapshot the site-wide current version, exactly as POST /
    // does at first publish.
    const { rows: versionRows } = await pool.query(
      "SELECT value FROM site_settings WHERE key = 'currentVersion'"
    );
    const justLootVersion = (versionRows[0] && versionRows[0].value) || '';
    const siteTag = await readCurrentBuildTag(pool);
    const safeHuntNo = await huntNoFor(normalizedTag, huntNo);

    const { rows } = await pool.query(
      `UPDATE community_builds
          SET name = $2, mastery = $3, mastery_color = $4, description = $5,
              notes = $6, equipment = $7::jsonb, items = $8::jsonb, tag = $9,
              dpr = COALESCE($10, dpr), dpr_rounds = COALESCE($11, dpr_rounds),
              pet = COALESCE($12::jsonb, pet),
              just_loot_version = $13,
              site_tag = $14,
              dungeon = $15::jsonb,
              hunt_no = $16,
              lineup = $17::jsonb,
              updated_at = now()
        WHERE id = $1
        RETURNING *`,
      [
        id,
        safeName,
        typeof mastery === 'string' ? mastery : '',
        typeof masteryColor === 'string' ? masteryColor : '',
        safeDescription,
        safeNotes,
        JSON.stringify(equipment || []),
        JSON.stringify(items || []),
        normalizedTag,
        dprFields.dpr,
        dprFields.dprRounds,
        safePet ? JSON.stringify(safePet) : null,
        justLootVersion,
        siteTag,
        cleanDungeon(dungeon) ? JSON.stringify(cleanDungeon(dungeon)) : null,
        safeHuntNo,
        lineupJson(lineup)
      ]
    );

    // Preserve the caller's own vote (if any) in the response, same as
    // every other route that returns a single build.
    const { rows: voteRows } = await pool.query(
      'SELECT vote FROM community_build_votes WHERE build_id = $1 AND discord_id = $2',
      [id, req.discordId]
    );
    res.json(rowToBuild(rows[0], voteRows[0] ? voteRows[0].vote : 0));
  } catch (err) {
    console.error('[community-builds] PUT failed:', err);
    res.status(500).json({ error: 'Failed to update published build.' });
  }
});

// POST /api/community-builds/:id/archive - the build's owner or an
// admin. Moves a build out of the active list into the archive (and back
// with { archived: false }). The row is kept, so its votes, load count
// and share link survive.
router.post('/:id/archive', requireSiteAccess, async (req, res) => {
  const id = String(req.params.id || '');
  const archived = !(req.body && req.body.archived === false);
  try {
    const { rows: owner } = await pool.query('SELECT discord_id FROM community_builds WHERE id = $1', [id]);
    if (!owner.length) return res.status(404).json({ error: 'Build not found.' });
    if (owner[0].discord_id !== req.discordId && !req.isAdmin) {
      return res.status(403).json({ error: 'You can only archive your own published builds.' });
    }
    const { rows } = await pool.query(
      `UPDATE community_builds
          SET archived_at = ${archived ? 'now()' : 'NULL'}
        WHERE id = $1
        RETURNING id, archived_at`,
      [id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Build not found.' });
    res.json({ ok: true, archivedAt: rows[0].archived_at || null });
  } catch (err) {
    console.error('[community-builds] POST /:id/archive failed:', err);
    res.status(500).json({ error: 'Could not archive that build.' });
  }
});

// DELETE /api/community-builds/:id - the build's owner or an admin.
// The owner's Local Build stays; its link to this listing is cleared by
// the local_builds.published_id foreign key (ON DELETE SET NULL). The
// upvotes it earned stay with the builder (see below).
router.delete('/:id', requireSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT discord_id FROM community_builds WHERE id = $1',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Build not found.' });
    if (rows[0].discord_id !== req.discordId && !req.isAdmin) {
      return res.status(403).json({ error: 'You can only remove your own published builds.' });
    }
    // One statement: the build's standing upvotes are kept in
    // community_build_retired_upvotes (server/db.js) before the delete
    // cascades them away, so the builder keeps them in the rankings.
    const { rowCount } = await pool.query(
      `WITH kept AS (
         INSERT INTO community_build_retired_upvotes (build_id, builder_id, voter_id, first_upvoted_at)
         SELECT v.build_id, cb.discord_id, v.discord_id, COALESCE(f.first_upvoted_at, v.voted_at)
           FROM community_build_votes v
           JOIN community_builds cb ON cb.id = v.build_id
           LEFT JOIN community_build_upvote_firsts f
             ON f.build_id = v.build_id AND f.discord_id = v.discord_id
          WHERE v.build_id = $1 AND v.vote = 1 AND v.discord_id <> cb.discord_id
         ON CONFLICT DO NOTHING
       )
       DELETE FROM community_builds WHERE id = $1`,
      [req.params.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'Build not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[community-builds] DELETE failed:', err);
    res.status(500).json({ error: 'Failed to delete build.' });
  }
});

// POST /api/community-builds/:id/vote - requires confirmed site access.
// Body: { vote: 1 | -1 | 0 }. Re-casting the same vote, or sending 0,
// clears it. One row per (build, voter) enforced at the DB level.
router.post('/:id/vote', requireSiteAccess, async (req, res) => {
  const { id } = req.params;
  const vote = Number(req.body && req.body.vote);

  if (![1, -1, 0].includes(vote)) {
    return res.status(400).json({ error: '"vote" must be 1, -1, or 0.' });
  }

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[community-builds] vote failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');

    const { rows: buildRows } = await client.query(
      'SELECT id, discord_id FROM community_builds WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!buildRows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Build not found.' });
    }
    const buildOwnerId = buildRows[0].discord_id;

    const { rows: existingRows } = await client.query(
      'SELECT vote FROM community_build_votes WHERE build_id = $1 AND discord_id = $2',
      [id, req.discordId]
    );
    const existingVote = existingRows.length ? existingRows[0].vote : 0;

    // Toggle: casting the same vote again (or explicitly 0) clears it.
    const newVote = (vote === 0 || vote === existingVote) ? 0 : vote;

    if (existingVote !== 0) {
      await client.query(
        'DELETE FROM community_build_votes WHERE build_id = $1 AND discord_id = $2',
        [id, req.discordId]
      );
    }
    if (newVote !== 0) {
      await client.query(
        'INSERT INTO community_build_votes (build_id, discord_id, vote) VALUES ($1, $2, $3)',
        [id, req.discordId, newVote]
      );
    }
    // Keeps the FIRST upvote's date for the weekly ranking (see
    // community_build_upvote_firsts in server/db.js); a re-cast is a
    // no-op here.
    if (newVote === 1) {
      await client.query(
        `INSERT INTO community_build_upvote_firsts (build_id, discord_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [id, req.discordId]
      );
    }

    const upvoteDelta = (newVote === 1 ? 1 : 0) - (existingVote === 1 ? 1 : 0);
    const downvoteDelta = (newVote === -1 ? 1 : 0) - (existingVote === -1 ? 1 : 0);

    const { rows: updatedRows } = await client.query(
      `UPDATE community_builds
          SET upvotes = upvotes + $2, downvotes = downvotes + $3
        WHERE id = $1
        RETURNING upvotes, downvotes`,
      [id, upvoteDelta, downvoteDelta]
    );

    // PRAISE SYSTEM: 1 praise per upvote, awarded to the build's owner
    // (not the voter) - mirrors upvoteDelta exactly, so a retracted
    // upvote takes the praise back with it. GREATEST(0, ...) is just a
    // safety floor; it should never actually bite given upvoteDelta is
    // always +1/0/-1 in lockstep with a real vote row existing or not.
    // Self-votes on your own build still count toward upvotes/downvotes,
    // but never award Praise (no farming your own Praise this way).
    if (upvoteDelta !== 0 && buildOwnerId !== req.discordId) {
      await client.query(
        'UPDATE users SET praise = GREATEST(0, praise + $2) WHERE discord_id = $1',
        [buildOwnerId, upvoteDelta]
      );
    }

    await client.query('COMMIT');

    const { upvotes, downvotes } = updatedRows[0];
    res.json({ ok: true, upvotes, downvotes, score: upvotes - downvotes, myVote: newVote });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[community-builds] vote failed:', err);
    res.status(500).json({ error: 'Failed to record vote.' });
  } finally {
    client.release();
  }
});

// POST /api/community-builds/:id/load - fired whenever someone clicks
// "Load" on a build (Community Builds card or Builder Profile modal).
// Deduped per (build, discord_id) via community_build_loads - same
// pattern as vote above - so a visitor can't inflate their own
// build's popularity by clicking Load repeatedly. The first load from
// a given person increments community_builds.load_count; every
// subsequent load from that same person is a no-op that still
// returns 200 (the frontend fires this without checking the
// response, so it should never surface an error just because someone
// re-loaded a build they'd already loaded before).
router.post('/:id/load', requireSiteAccess, async (req, res) => {
  const { id } = req.params;

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[community-builds] load failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');

    const { rows: buildRows } = await client.query(
      'SELECT id FROM community_builds WHERE id = $1 FOR UPDATE',
      [id]
    );
    if (!buildRows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Build not found.' });
    }

    const { rows: insertedRows } = await client.query(
      `INSERT INTO community_build_loads (build_id, discord_id)
       VALUES ($1, $2)
       ON CONFLICT (build_id, discord_id) DO NOTHING
       RETURNING build_id`,
      [id, req.discordId]
    );
    const isFirstLoad = insertedRows.length > 0;

    const { rows: updatedRows } = await client.query(
      isFirstLoad
        ? `UPDATE community_builds
              SET load_count = load_count + 1
            WHERE id = $1
            RETURNING load_count`
        : `SELECT load_count FROM community_builds WHERE id = $1`,
      [id]
    );

    await client.query('COMMIT');

    res.json({ ok: true, loadCount: updatedRows[0].load_count });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[community-builds] load increment failed:', err);
    res.status(500).json({ error: 'Failed to record load.' });
  } finally {
    client.release();
  }
});

// GET /api/community-builds/builder/:discordId - a single builder's
// profile: their bio (profile_description), total (all-time) upvotes
// across every build they've published, plus the list of those builds
// (newest first). The requester's own vote on each is included, same
// as GET /api/community-builds, so vote buttons in the profile modal
// can reflect it if ever added. Works even for a builder with zero
// published builds, since the profile itself (avatar/name/bio) can
// still be worth viewing - e.g. clicking your own name in Options.
router.get('/builder/:discordId', requireSiteAccess, async (req, res) => {
  const { discordId } = req.params;

  try {
    const { rows: userRows } = await pool.query(
      'SELECT discord_id, username, avatar, profile_description, display_name, appearance FROM users WHERE discord_id = $1',
      [discordId]
    );
    if (!userRows.length) {
      return res.status(404).json({ error: 'Builder not found.' });
    }
    const user = userRows[0];

    const { rows } = await pool.query(
      `SELECT cb.*, v.vote AS my_vote, u.appearance AS author_appearance
         FROM community_builds cb
         LEFT JOIN community_build_votes v
           ON v.build_id = cb.id AND v.discord_id = $2
         LEFT JOIN users u
           ON u.discord_id = cb.discord_id
        WHERE cb.discord_id = $1
        ORDER BY COALESCE(cb.updated_at, cb.created_at) DESC`,
      [discordId, req.discordId]
    );

    // Ranking upvotes, the same number the leaderboard shows for this
    // builder (own votes excluded), not the plain sum of the cards.
    const [totalUpvotes, trophies, trophyPlaces] = await Promise.all([
      rankedUpvotesFor(pool, discordId),
      trophyCountFor(pool, discordId),
      trophyPlacesFor(pool, discordId)
    ]);
    // Every build here belongs to the same builder, so their current
    // nickname (if any) is just `user.display_name` - no per-row JOIN
    // needed, unlike the multi-builder GET / and /leaderboard routes.
    const builds = rows.map(r => rowToBuild({ ...r, live_display_name: user.display_name }, r.my_vote));
    // Unlike the main list, this response only covers one builder's
    // builds, so their max wouldn't be the site-wide max - fetch it
    // separately so "Popularity" reads the same way everywhere.
    const maxLoad = await getMaxLoadCount();
    attachPopularity(builds, maxLoad);

    res.json({
      discordId,
      // Resolved name (nickname if set, else Discord username) - what
      // the modal title and every build card should show.
      discordUsername: resolveDisplayName(user.display_name, user.username || rows[0]?.discord_username),
      // Raw values, needed by the frontend's own-profile edit UI: the
      // nickname input starts pre-filled with exactly what's saved
      // (possibly empty, meaning "no nickname set"), and the Discord
      // username is shown alongside it as fixed, non-editable context.
      displayName: user.display_name || '',
      realDiscordUsername: user.username || rows[0]?.discord_username || 'Unknown',
      avatar: user.avatar || null,
      // This builder's own Appearance Options, so the profile window is
      // framed the way they frame their own app (see openBuilderProfile
      // in public/js/13-best-builders.js).
      appearance: publicAppearance(user.appearance),
      profileDescription: user.profile_description || '',
      totalUpvotes,
      // Weekly Trophies won (top 3 of a week). The modal hides the
      // counter at 0.
      trophies,
      // The same, per place: { 1: n, 2: n, 3: n }.
      trophyPlaces,
      builds
    });
  } catch (err) {
    console.error('[community-builds] builder profile failed:', err);
    res.status(500).json({ error: 'Failed to load builder profile.' });
  }
});

// GET /api/community-builds/leaderboard - "Best Builders".
// Ranks builders by ranking upvotes (see server/lib/leaderboard.js:
// standing upvotes on their builds, archived ones included, the
// builder's own votes excluded). allTime counts every one; thisWeek
// only those first cast since Monday 00:00 Europe/Warsaw. Every entry
// carries its competition rank, so ties share a place.
//
// NOTE: this route is registered before the "/:id" catch-all below,
// so Express never reads "leaderboard" as a build id.
router.get('/leaderboard', requireSiteAccess, async (req, res) => {
  try {
    const week = await weekBounds(pool);
    const [allTimeRows, weekRows] = await Promise.all([
      rankBuilders(pool, { limit: 50 }),
      rankBuilders(pool, { from: week.cur_start, to: week.next_start, limit: 50 })
    ]);

    res.json({
      allTime: allTimeRows.map(toLeaderboardEntry),
      thisWeek: weekRows.map(toLeaderboardEntry),
      // For the "Resets ..." line under This Week, shown in the
      // viewer's own clock.
      weekStart: week.cur_start,
      weekEnd: week.next_start
    });
  } catch (err) {
    console.error('[community-builds] leaderboard failed:', err);
    res.status(500).json({ error: 'Failed to load leaderboard.' });
  }
});

// GET /api/community-builds/:id - a single published build by id. Backs
// the "Copy Link" button on a Community Build card: mirrors the local
// Share Link's ?build=<code> (see public/js/05-build-import-export.js),
// but since a community build already lives server-side rather than
// being embedded in the link itself, the link here is just ?cbuild=<id>
// and this endpoint is what resolves it on load (see
// importCommunityBuildFromShareLink in public/js/09-app-init.js).
// Requires confirmed site access, same as the rest of Community Builds.
// Registered after the other literal-path routes above ("/leaderboard",
// "/builder/:discordId") so this catch-all ":id" segment never shadows
// them.
router.get('/:id', optionalSiteAccess, async (req, res) => {
  const { id } = req.params;

  try {
    const { rows } = await pool.query(
      `SELECT cb.*, v.vote AS my_vote, u.display_name AS live_display_name, u.appearance AS author_appearance
         FROM community_builds cb
         LEFT JOIN community_build_votes v
           ON v.build_id = cb.id AND v.discord_id = $2
         LEFT JOIN users u
           ON u.discord_id = cb.discord_id
        WHERE cb.id = $1`,
      [id, req.discordId || null]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Build not found - it may have been deleted.' });
    }

    const maxLoad = await getMaxLoadCount();
    const build = rowToBuild(rows[0], rows[0].my_vote);
    attachPopularity([build], maxLoad);

    res.json(build);
  } catch (err) {
    console.error('[community-builds] GET /:id failed:', err);
    res.status(500).json({ error: 'Failed to load build.' });
  }
});

module.exports = router;
