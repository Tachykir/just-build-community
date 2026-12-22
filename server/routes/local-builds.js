// server/routes/local-builds.js
//
// Server-side mirror of a visitor's Local Builds tab. The tab itself
// still reads/writes localStorage as its source of truth (see
// public/js/11-local-builds.js) so it keeps working offline / before
// login - but every save, rename, and delete is also mirrored here,
// under the caller's own Discord identity, so a build survives a
// cleared browser or a new device.
//
// Access model - this is the important part:
//   - A normal logged-in user (requireSiteAccess) can only ever read
//     or write rows where discord_id = their own session. There is no
//     route that lets one regular user see another's local builds.
//   - An admin (requireAdmin, same ADMIN_DISCORD_IDS list used
//     everywhere else) can additionally READ any user's local builds,
//     to help recover one on request. Admins do not get a write path
//     into someone else's builds - only their own, via the same
//     routes as everyone else.
//
// Routes:
//   GET    /api/local-builds              -> caller's own builds.
//   PUT    /api/local-builds/:id          -> create/update one of the
//                                             caller's own builds
//                                             (upsert, keyed by the id
//                                             the frontend already
//                                             generates locally).
//   DELETE /api/local-builds/:id          -> delete one of the
//                                             caller's own builds (its
//                                             id is kept as deleted so
//                                             other devices drop it).
//   PUT    /api/local-builds/prefs        -> the caller's groups and
//                                             their order.
//   GET    /api/local-builds/admin/:discordId -> admin only. Read-only
//                                             view of any user's
//                                             synced builds, for the
//                                             Admin Panel.

const express = require('express');
const { normalizeDpr } = require('../lib/dpr');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, requireSiteAccess } = require('../middleware/auth');
const { resolveDisplayName } = require('../lib/display-name');
const { readCurrentBuildTag, readCurrentHuntNumber } = require('../lib/build-tag');
const { cleanLineup, cleanDungeon } = require('../lib/lineup');

const MAX_EQUIPMENT_ENTRIES = 20;
const MAX_ITEMS_ENTRIES = 2000;
const MAX_DESCRIPTION_LENGTH = 200;
const MAX_NAME_LENGTH = 80;
const MAX_FOLDER_LENGTH = 40;
const MAX_BUILDS_PER_USER = 1000;
const VALID_TAGS = new Set(['pvp', 'pve', 'dung', 'hunt', 'raid', 'map']);
function normalizeTag(tag) {
  if (tag === undefined || tag === null || tag === '') return null;
  return VALID_TAGS.has(tag) ? tag : undefined; // undefined = invalid
}

function rowToBuild(row) {
  return {
    id: row.id,
    name: row.name,
    mastery: row.mastery,
    masteryColor: row.mastery_color,
    description: row.description || '',
    notes: row.notes || '',
    equipment: row.equipment || [],
    items: row.items || [],
    savedAt: row.saved_at ? new Date(row.saved_at).getTime() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : null,
    // Set once this build has been "Made Public" - points at the
    // resulting community_builds row (see server/routes/community-builds.js
    // PUT /:id). Lets the frontend offer "Update Public Build" instead
    // of "Make Public" again, and survives across devices since it's
    // stored server-side alongside the rest of the build.
    publishedId: row.published_id || null,
    // 'pvp' | 'pve' | null - the single classification chosen for this
    // build (see public/js/11-local-builds.js Save/Edit modal). This
    // is the only tag that ever gets copied onto a published listing.
    tag: row.tag || null,
    dpr: row.dpr != null ? Number(row.dpr) : null,
    dprRounds: row.dpr_rounds != null ? Number(row.dpr_rounds) : null,
    pet: row.pet || null,
    dungeon: row.dungeon || null,
    // Build Tag as it was when this build was saved (server/lib/build-tag.js).
    // Set here only, never from the request body, so a player can't
    // label a build with a tag the site never had.
    siteTag: row.site_tag || '',
    // HUNT builds: the Hunt number they were saved for, set here only
    // (same reasoning as siteTag). null for every other tag.
    huntNo: row.tag === 'hunt' && row.hunt_no != null ? Number(row.hunt_no) : null,
    // The player's own group (Local Builds "Group"), '' when none.
    folder: row.folder || '',
    lineup: row.lineup || null,
    // Archived in Local Builds (kept, out of the way).
    archived: row.archived === true
  };
}

// GET /api/local-builds - the caller's own synced builds, newest first.
// Also the ids deleted on another device (deleted) and the player's
// groups and their order (prefs), for the cross-device sync.
router.get('/', requireSiteAccess, async (req, res) => {
  try {
    const [{ rows }, { rows: del }, { rows: pr }] = await Promise.all([
      pool.query('SELECT * FROM local_builds WHERE discord_id = $1 ORDER BY updated_at DESC', [req.discordId]),
      pool.query('SELECT id, deleted_at FROM local_build_deletions WHERE discord_id = $1', [req.discordId]),
      pool.query('SELECT groups, group_order, updated_at FROM local_build_prefs WHERE discord_id = $1', [req.discordId])
    ]);
    res.json({
      builds: rows.map(rowToBuild),
      deleted: del.map((r) => ({ id: r.id, deletedAt: new Date(r.deleted_at).getTime() })),
      prefs: pr.length ? { groups: pr[0].groups || [], groupOrder: pr[0].group_order || [], updatedAt: new Date(pr[0].updated_at).getTime() } : null
    });
  } catch (err) {
    console.error('[local-builds] GET failed:', err);
    res.status(500).json({ error: 'Failed to load your server-saved builds.' });
  }
});

// PUT /api/local-builds/prefs - the player's groups (names, empty ones
// included) and their order, shared by all their devices.
const cleanNames = (list, max, lower) => {
  const seen = new Set(), out = [];
  (Array.isArray(list) ? list : []).forEach((v) => {
    if (typeof v !== 'string') return;
    let n = v.trim().replace(/\s+/g, ' ').slice(0, MAX_FOLDER_LENGTH);
    if (lower) n = n.toLowerCase();
    if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); out.push(n); }
  });
  return out.slice(0, max);
};
router.put('/prefs', requireSiteAccess, async (req, res) => {
  try {
    const groups = cleanNames((req.body || {}).groups, 200, false);
    const order = cleanNames((req.body || {}).groupOrder, 300, true);
    const { rows } = await pool.query(
      `INSERT INTO local_build_prefs (discord_id, groups, group_order, updated_at) VALUES ($1, $2::jsonb, $3::jsonb, now())
       ON CONFLICT (discord_id) DO UPDATE SET groups = $2::jsonb, group_order = $3::jsonb, updated_at = now()
       RETURNING updated_at`,
      [req.discordId, JSON.stringify(groups), JSON.stringify(order)]
    );
    res.json({ groups, groupOrder: order, updatedAt: new Date(rows[0].updated_at).getTime() });
  } catch (err) {
    console.error('[local-builds] PUT prefs failed:', err);
    res.status(500).json({ error: 'Failed to sync your groups.' });
  }
});

// PUT /api/local-builds/:id - upsert. Body mirrors the localStorage
// snapshot shape (see buildLocalBuildSnapshot in
// public/js/11-local-builds.js): { name, mastery, masteryColor,
// description, notes, equipment, items, savedAt, publishedId,
// stampSiteTag }. stampSiteTag: true re-takes the current Build Tag
// (sent by "Update Gear"); the response carries the build's siteTag
// so the browser can store it.
// publishedId (nullable) links this row to the community_builds row
// it was published as, if any - see the ownership check below. Always
// writes under req.discordId - the id in the URL only selects WHICH
// of the caller's own builds is being written, it can never target
// someone else's row (the WHERE/ON CONFLICT below is always scoped to
// discord_id = $1).
router.put('/:id', requireSiteAccess, async (req, res) => {
  const { id } = req.params;
  if (!id || typeof id !== 'string' || id.length > 200) {
    return res.status(400).json({ error: 'Invalid build id.' });
  }

  const { name, mastery, masteryColor, description, notes, equipment, items, savedAt, publishedId, tag, dpr, dprRounds, pet, stampSiteTag, dungeon, folder, lineup, archived } = req.body || {};
  const safePet = pet && typeof pet === 'object' && !Array.isArray(pet) ? pet : null;
  const dprFields = normalizeDpr(dpr, dprRounds);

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
    return res.status(400).json({ error: `Too many items (${items.length}, at most ${MAX_ITEMS_ENTRIES}).` });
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
  if (publishedId !== undefined && publishedId !== null && typeof publishedId !== 'string') {
    return res.status(400).json({ error: '"publishedId" must be a string or null.' });
  }
  // (a lineup the server can't keep is an error, not silently dropped -
  // the other devices would get the build without its kits)
  if (lineup && Array.isArray(lineup.kits) && lineup.kits.some((k) => k && typeof k === 'object') && !cleanLineup(lineup)) {
    return res.status(400).json({ error: 'This lineup is too large to save to your account.' });
  }
  const normalizedTag = normalizeTag(tag);
  if (normalizedTag === undefined) {
    return res.status(400).json({ error: '"tag" must be "pvp", "pve", "dung", "hunt", or empty.' });
  }

  try {
    // Cap how many builds a single account can mirror server-side, so
    // this can't be used to fill the database - an existing row (same
    // id) is an update either way, not a new one, so only a brand-new
    // id can hit this limit.
    const { rows: countRows } = await pool.query(
      'SELECT COUNT(*)::int AS count FROM local_builds WHERE discord_id = $1 AND id <> $2',
      [req.discordId, id]
    );
    if (countRows[0].count >= MAX_BUILDS_PER_USER) {
      return res.status(400).json({ error: `You can only sync up to ${MAX_BUILDS_PER_USER} builds.` });
    }

    // If a publishedId is being set (or cleared), make sure it's
    // actually a Community Build the caller owns - otherwise this
    // could be used to silently link a build to someone else's
    // publish, or to a nonexistent one (which would fail the FK
    // constraint below with a less helpful error anyway).
    let safePublishedId = null;
    if (publishedId) {
      const { rows: cbRows } = await pool.query(
        'SELECT discord_id FROM community_builds WHERE id = $1',
        [publishedId]
      );
      if (!cbRows.length || cbRows[0].discord_id !== req.discordId) {
        return res.status(400).json({ error: 'That published build does not belong to you.' });
      }
      safePublishedId = publishedId;
    }

    const safeName = (typeof name === 'string' && name.trim().slice(0, MAX_NAME_LENGTH)) || 'Untitled Build';
    const safeDescription = typeof description === 'string' ? description.trim().slice(0, MAX_DESCRIPTION_LENGTH) : '';
    const safeNotes = typeof notes === 'string' ? notes : '';
    const safeFolder = typeof folder === 'string' ? folder.trim().replace(/\s+/g, ' ').slice(0, MAX_FOLDER_LENGTH) : '';
    const savedAtDate = Number.isFinite(savedAt) ? new Date(savedAt) : new Date();
    // A new row always takes the current Build Tag; an existing one
    // keeps its own unless the client says the gear was just replaced
    // ("Update Gear", stampSiteTag: true). See server/lib/build-tag.js.
    const currentSiteTag = await readCurrentBuildTag(pool);
    // HUNT: the current Hunt number when the build is new, just switched
    // to HUNT, has none yet, or had its gear replaced; otherwise it keeps
    // the Hunt it was saved for. Any other tag clears it.
    const currentHuntNo = await readCurrentHuntNumber(pool);

    const { rows } = await pool.query(
      `INSERT INTO local_builds
         (id, discord_id, name, mastery, mastery_color, description, notes, equipment, items, saved_at, updated_at, published_id, tag, dpr, dpr_rounds, pet, site_tag, dungeon, hunt_no, folder, lineup, archived)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, now(), $11, $12, $13, $14, $15::jsonb, $16, $18::jsonb,
               CASE WHEN $12 = 'hunt' THEN $19::int END, $20, $21::jsonb, $22::boolean)
       ON CONFLICT (discord_id, id) DO UPDATE SET
         name = $3, mastery = $4, mastery_color = $5, description = $6,
         notes = $7, equipment = $8::jsonb, items = $9::jsonb, updated_at = now(),
         published_id = $11, tag = $12, dpr = $13, dpr_rounds = $14, pet = $15::jsonb, dungeon = $18::jsonb, folder = $20, lineup = $21::jsonb, archived = $22::boolean,
         site_tag = CASE WHEN $17::boolean THEN $16 ELSE local_builds.site_tag END,
         hunt_no = CASE
           WHEN $12 IS DISTINCT FROM 'hunt' THEN NULL
           WHEN $17::boolean OR local_builds.tag IS DISTINCT FROM 'hunt' OR local_builds.hunt_no IS NULL THEN $19::int
           ELSE local_builds.hunt_no
         END
       RETURNING *`,
      [
        id,
        req.discordId,
        safeName,
        typeof mastery === 'string' ? mastery : '',
        typeof masteryColor === 'string' ? masteryColor : '',
        safeDescription,
        safeNotes,
        JSON.stringify(equipment || []),
        JSON.stringify(items || []),
        savedAtDate,
        safePublishedId,
        normalizedTag,
        dprFields.dpr,
        dprFields.dprRounds,
        safePet ? JSON.stringify(safePet) : null,
        currentSiteTag,
        stampSiteTag === true,
        cleanDungeon(dungeon) ? JSON.stringify(cleanDungeon(dungeon)) : null,
        currentHuntNo,
        safeFolder,
        cleanLineup(lineup) ? JSON.stringify(cleanLineup(lineup)) : null,
        archived === true
      ]
    );

    // (saved again: no longer deleted for the other devices)
    await pool.query('DELETE FROM local_build_deletions WHERE discord_id = $1 AND id = $2', [req.discordId, id]);
    res.json(rowToBuild(rows[0]));
  } catch (err) {
    console.error('[local-builds] PUT failed:', err);
    res.status(500).json({ error: 'Failed to sync build to the server.' });
  }
});

// DELETE /api/local-builds/:id - always scoped to the caller's own
// discord_id, so this can never delete another user's row.
router.delete('/:id', requireSiteAccess, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM local_builds WHERE discord_id = $1 AND id = $2',
      [req.discordId, req.params.id]
    );
    // (the other devices drop their copy on their next sync)
    if (typeof req.params.id === 'string' && req.params.id.length <= 200) {
      await pool.query(
        `INSERT INTO local_build_deletions (discord_id, id, deleted_at) VALUES ($1, $2, now())
         ON CONFLICT (discord_id, id) DO UPDATE SET deleted_at = now()`,
        [req.discordId, req.params.id]
      );
    }
    if (!rowCount) return res.status(404).json({ error: 'Build not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[local-builds] DELETE failed:', err);
    res.status(500).json({ error: 'Failed to delete synced build.' });
  }
});

// GET /api/local-builds/admin/:discordId - admin only, READ-ONLY.
// Lets an admin look up what's synced for a specific Discord user (by
// their Discord ID) from the Admin Panel -> Access Codes -> Users
// list, e.g. to help recover a build for someone who lost their
// device. Never used to write into another user's builds.
router.get('/admin/:discordId', requireAdmin, async (req, res) => {
  const { discordId } = req.params;

  try {
    const { rows: userRows } = await pool.query(
      'SELECT discord_id, username, avatar, display_name FROM users WHERE discord_id = $1',
      [discordId]
    );
    if (!userRows.length) {
      return res.status(404).json({ error: 'No user with that Discord ID.' });
    }
    const user = userRows[0];

    const { rows } = await pool.query(
      'SELECT * FROM local_builds WHERE discord_id = $1 ORDER BY updated_at DESC',
      [discordId]
    );

    res.json({
      discordId: user.discord_id,
      discordUsername: resolveDisplayName(user.display_name, user.username),
      avatar: user.avatar || null,
      builds: rows.map(rowToBuild)
    });
  } catch (err) {
    console.error('[local-builds] admin GET failed:', err);
    res.status(500).json({ error: "Failed to load that user's builds." });
  }
});

router.rowToBuild = rowToBuild;
module.exports = router;
