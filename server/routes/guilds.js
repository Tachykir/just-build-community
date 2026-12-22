// server/routes/guilds.js
//
// RAID: a lightweight guild system. A player can create one guild and
// be in at most one at a time (see UNIQUE discord_id on guild_members
// in server/db.js). Joining one now always goes through a two-sided
// request instead of an instant add - either the owner INVITES a
// player (who must accept) or a player APPLIES to a guild (which the
// owner must accept). Both directions share one table (guild_requests)
// since they're the same shape, just started from opposite ends.
//
// GET    /api/guilds/mine
//    -> requires site access. If in a guild: full member list, plus
//       (owner only) any pending applications to accept/decline. If
//       not in a guild: any pending invites addressed to the caller,
//       plus any pending applications the caller has sent (so they can
//       see/cancel them).
//
// GET    /api/guilds/search?q=...
//    -> requires site access. Guilds whose name matches (case-
//       insensitive substring), with member count, for the Apply flow.
//       Results whose name STARTS WITH the typed text are flagged
//       recommended:true and sorted first (see the users/search
//       endpoint below for the same idea applied to player invites).
//
// GET    /api/guilds/users/search?q=...
//    -> requires site access. Just Build players whose Discord
//       username or display name matches (case-insensitive substring),
//       for the owner's "Invite Member" autocomplete. Each result is
//       flagged "recommended" when the query matches the START of
//       their name (prefix match) rather than somewhere in the middle
//       - prefix hits are sorted first (the field itself has no
//       visible UI tag; it's ordering only). Players already in a
//       guild are still returned (so typing still shows them) but
//       flagged so the UI can grey them out.
//
// POST   /api/guilds                    -> create a guild. Body: { name }.
// POST   /api/guilds/:id/invites        -> owner only. Body: { username }.
// POST   /api/guilds/:id/apply          -> requires site access, not
//                                           already in a guild. Applies
//                                           to join.
// POST   /api/guilds/requests/:id/accept -> either side of the pending
//                                           request accepts (the
//                                           invited player accepting an
//                                           invite, or the owner
//                                           accepting an application).
// POST   /api/guilds/requests/:id/decline -> same, but declines.
// DELETE /api/guilds/requests/:id       -> the ORIGINATOR cancels their
//                                           own pending request (owner
//                                           cancels an invite they
//                                           sent, or an applicant
//                                           cancels their application).
//
// DELETE /api/guilds/:id/members/:discordId -> owner only. Removes a
//                                       member (not the owner - see
//                                       POST /:id/leave for that).
// POST   /api/guilds/:id/leave      -> any member. If the owner leaves,
//                                       the whole guild is disbanded
//                                       (deleting it cascades to every
//                                       membership + request row)
//                                       rather than picking a new
//                                       owner - keeps the ownership
//                                       model simple.
// DELETE /api/guilds/:id            -> owner only. Disband directly.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { publicAppearance } = require('../lib/appearance');
const { requireSiteAccess } = require('../middleware/auth');
const { RANKED_UPVOTES_SQL } = require('../lib/leaderboard');

const MAX_NAME_LENGTH = 32;
const SEARCH_LIMIT = 20;

async function loadGuildWithMembers(guildId) {
  const { rows: guildRows } = await pool.query(
    'SELECT id, name, owner_discord_id, created_at FROM guilds WHERE id = $1',
    [guildId]
  );
  if (!guildRows.length) return null;
  const guild = guildRows[0];

  // total_upvotes: all-time ranking upvotes across every Community
  // Build the member has published (own votes excluded, see
  // server/lib/leaderboard.js)
  // the same all-time tally the "Best Builders" leaderboard and the
  // Builder Profile modal use (see GET /leaderboard and
  // GET /builder/:discordId in routes/community-builds.js). This is
  // DISTINCT from u.praise: praise is the spendable Shop currency,
  // which goes back down when a member buys something, while this
  // number only ever goes up (or drops if an upvote is retracted)
  // it never reflects spending. The guild header's "Total upvotes"
  // is summed from this field, not from praise.
  const { rows: memberRows } = await pool.query(
    `SELECT u.discord_id, u.username, u.avatar, u.display_name, u.appearance, u.praise, gm.joined_at,
            COALESCE(cb.total_upvotes, 0) AS total_upvotes
     FROM guild_members gm
     JOIN users u ON u.discord_id = gm.discord_id
     LEFT JOIN (${RANKED_UPVOTES_SQL}) cb ON cb.discord_id = u.discord_id
     WHERE gm.guild_id = $1
     ORDER BY gm.joined_at ASC`,
    [guildId]
  );

  return {
    id: guild.id,
    name: guild.name,
    ownerDiscordId: guild.owner_discord_id,
    createdAt: guild.created_at,
    members: memberRows.map(m => ({
      discordId: m.discord_id,
      username: m.username,
      displayName: m.display_name || '',
      avatar: m.avatar,
      // Their own name colour/font, so a Raid roster shows each member
      // the way they present themselves elsewhere in the app (see
      // server/lib/appearance.js).
      appearance: publicAppearance(m.appearance),
      praise: m.praise || 0,
      upvotes: m.total_upvotes || 0,
      isOwner: m.discord_id === guild.owner_discord_id,
      joinedAt: m.joined_at
    }))
  };
}

function formatRequestRow(r) {
  return {
    id: r.id,
    guildId: r.guild_id,
    guildName: r.guild_name,
    direction: r.direction,
    discordId: r.discord_id,
    username: r.username,
    displayName: r.display_name || '',
    avatar: r.avatar,
    praise: r.praise != null ? (r.praise || 0) : undefined,
    createdAt: r.created_at
  };
}

// GET /api/guilds/mine
router.get('/mine', requireSiteAccess, async (req, res) => {
  try {
    const { rows: memberRows } = await pool.query(
      'SELECT guild_id FROM guild_members WHERE discord_id = $1',
      [req.discordId]
    );

    if (memberRows.length) {
      const guildId = memberRows[0].guild_id;
      const guild = await loadGuildWithMembers(guildId);

      let pendingApplications = [];
      if (guild.ownerDiscordId === req.discordId) {
        const { rows } = await pool.query(
          `SELECT gr.id, gr.guild_id, g.name AS guild_name, gr.direction, gr.discord_id, gr.created_at,
                  u.username, u.display_name, u.avatar, u.praise
             FROM guild_requests gr
             JOIN guilds g ON g.id = gr.guild_id
             JOIN users u ON u.discord_id = gr.discord_id
            WHERE gr.guild_id = $1 AND gr.direction = 'application'
            ORDER BY gr.created_at ASC`,
          [guildId]
        );
        pendingApplications = rows.map(formatRequestRow);
      }

      return res.json({ guild, pendingApplications });
    }

    // Not in a guild - surface anything waiting on this player instead.
    const { rows: invitesRaw } = await pool.query(
      `SELECT gr.id, gr.guild_id, g.name AS guild_name, gr.direction, gr.discord_id, gr.created_at
         FROM guild_requests gr
         JOIN guilds g ON g.id = gr.guild_id
        WHERE gr.discord_id = $1 AND gr.direction = 'invite'
        ORDER BY gr.created_at ASC`,
      [req.discordId]
    );
    const { rows: applicationsRaw } = await pool.query(
      `SELECT gr.id, gr.guild_id, g.name AS guild_name, gr.direction, gr.discord_id, gr.created_at
         FROM guild_requests gr
         JOIN guilds g ON g.id = gr.guild_id
        WHERE gr.discord_id = $1 AND gr.direction = 'application'
        ORDER BY gr.created_at ASC`,
      [req.discordId]
    );

    res.json({
      guild: null,
      pendingInvites: invitesRaw.map(formatRequestRow),
      myApplications: applicationsRaw.map(formatRequestRow)
    });
  } catch (err) {
    console.error('[guilds] GET /mine failed:', err);
    res.status(500).json({ error: 'Could not load your Raid.' });
  }
});

// Shared ranking query: every Raid with its member count and the
// combined all-time Community Builds upvotes of its current members
// (same per-member tally as loadGuildWithMembers above).
const RAID_RANKING_SQL = `
  SELECT g.id, g.name,
         COUNT(gm.discord_id)::int AS member_count,
         COALESCE(SUM(cb.total_upvotes), 0)::int AS total_upvotes,
         MAX(COALESCE(NULLIF(ou.display_name, ''), ou.username)) AS owner_name,
         -- jsonb has no MAX, and there is one owner per Raid anyway,
         -- so their Appearance Options travel as text and are parsed
         -- back in formatRaidRankRow.
         MAX(ou.appearance::text) AS owner_appearance_json
    FROM guilds g
    JOIN guild_members gm ON gm.guild_id = g.id
    LEFT JOIN users ou ON ou.discord_id = g.owner_discord_id
    LEFT JOIN (${RANKED_UPVOTES_SQL}) cb ON cb.discord_id = gm.discord_id
   GROUP BY g.id, g.name`;

function formatRaidRankRow(r) {
  let ownerAppearance = null;
  try {
    // Decoration only - a malformed blob must not fail the listing.
    ownerAppearance = r.owner_appearance_json ? publicAppearance(JSON.parse(r.owner_appearance_json)) : null;
  } catch (e) {
    ownerAppearance = null;
  }
  return {
    id: r.id,
    name: r.name,
    memberCount: Number(r.member_count) || 0,
    totalUpvotes: Number(r.total_upvotes) || 0,
    ownerName: r.owner_name || '',
    // Only the leaderboard query computes a rank; /suggested leaves it
    // undefined and the frontend falls back to list position.
    rank: r.rank != null ? Number(r.rank) : undefined,
    // The Raid's owner draws the Raid's identity: their colour and
    // font are used for the owner's name on the card (see
    // 13-best-builders.js).
    ownerAppearance
  };
}

// GET /api/guilds/leaderboard - Raids ranked by their members' combined
// all-time upvotes (Best Builders -> Raids).
router.get('/leaderboard', requireSiteAccess, async (req, res) => {
  try {
    // Same competition ranking as Builders: equal totals share a place.
    const { rows } = await pool.query(
      `SELECT ranked.*, RANK() OVER (ORDER BY ranked.total_upvotes DESC)::int AS rank
         FROM (${RAID_RANKING_SQL}) ranked
        ORDER BY ranked.total_upvotes DESC, ranked.member_count DESC, ranked.name ASC
        LIMIT 50`
    );
    res.json({ raids: rows.map(formatRaidRankRow) });
  } catch (err) {
    console.error('[guilds] GET /leaderboard failed:', err);
    res.status(500).json({ error: 'Could not load the Raid leaderboard.' });
  }
});

// GET /api/guilds/suggested - Raids to offer a player who isn't in one:
// the top-ranked Raids they haven't already applied to / been invited to.
router.get('/suggested', requireSiteAccess, async (req, res) => {
  try {
    const { rows: inRaid } = await pool.query('SELECT 1 FROM guild_members WHERE discord_id = $1', [req.discordId]);
    if (inRaid.length) return res.json({ raids: [] });
    const { rows } = await pool.query(
      `SELECT ranked.* FROM (${RAID_RANKING_SQL}) ranked
        WHERE NOT EXISTS (
          SELECT 1 FROM guild_requests gr WHERE gr.guild_id = ranked.id AND gr.discord_id = $1
        )
        ORDER BY ranked.total_upvotes DESC, ranked.member_count DESC, ranked.name ASC
        LIMIT 6`,
      [req.discordId]
    );
    res.json({ raids: rows.map(formatRaidRankRow) });
  } catch (err) {
    console.error('[guilds] GET /suggested failed:', err);
    res.status(500).json({ error: 'Could not load suggested Raids.' });
  }
});

// GET /api/guilds/search?q=... - for the "Apply to a guild" flow.
router.get('/search', requireSiteAccess, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ guilds: [] });

  try {
    const { rows } = await pool.query(
      `SELECT g.id, g.name, g.owner_discord_id,
              (SELECT COUNT(*) FROM guild_members gm WHERE gm.guild_id = g.id) AS member_count,
              (lower(g.name) LIKE lower($1) || '%') AS recommended
         FROM guilds g
        WHERE g.name ILIKE '%' || $1 || '%'
        ORDER BY recommended DESC, member_count DESC, g.name ASC
        LIMIT $2`,
      [q, SEARCH_LIMIT]
    );
    res.json({
      guilds: rows.map(r => ({
        id: r.id,
        name: r.name,
        memberCount: Number(r.member_count),
        recommended: r.recommended
      }))
    });
  } catch (err) {
    console.error('[guilds] GET /search failed:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

// GET /api/guilds/users/search?q=... - for the "Invite Member"
// autocomplete. Matches on Discord username OR display name. Results
// where the query matches the start of the name are flagged
// recommended:true and sorted first, since that's the far more likely
// intended match (e.g. typing "Ta" should surface "Tachykir" and
// "Tanos" as recommended before some player who merely has "ta"
// buried mid-name).
router.get('/users/search', requireSiteAccess, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ users: [] });

  try {
    const { rows } = await pool.query(
      `SELECT u.discord_id, u.username, u.display_name, u.avatar,
              (gm.guild_id IS NOT NULL) AS in_guild,
              (
                lower(COALESCE(NULLIF(u.display_name, ''), u.username)) LIKE lower($1) || '%'
                OR lower(u.username) LIKE lower($1) || '%'
              ) AS recommended
         FROM users u
         LEFT JOIN guild_members gm ON gm.discord_id = u.discord_id
        WHERE u.discord_id != $2
          AND (
            lower(u.username) LIKE '%' || lower($1) || '%'
            OR lower(u.display_name) LIKE '%' || lower($1) || '%'
          )
        ORDER BY recommended DESC,
                 lower(COALESCE(NULLIF(u.display_name, ''), u.username)) ASC
        LIMIT $3`,
      [q, req.discordId, SEARCH_LIMIT]
    );
    res.json({
      users: rows.map(r => ({
        discordId: r.discord_id,
        username: r.username,
        displayName: r.display_name || '',
        avatar: r.avatar,
        inGuild: r.in_guild,
        recommended: r.recommended
      }))
    });
  } catch (err) {
    console.error('[guilds] GET /users/search failed:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

// POST /api/guilds - create a guild. One per player (see UNIQUE
// discord_id on guild_members in server/db.js) - the INSERT into
// guild_members below is what actually enforces that atomically; the
// upfront SELECT is just there to return a clean error message
// instead of a raw constraint-violation one.
router.post('/', requireSiteAccess, async (req, res) => {
  const name = String((req.body && req.body.name) || '').trim();
  if (!name) return res.status(400).json({ error: 'Raid name is required.' });
  if (name.length > MAX_NAME_LENGTH) {
    return res.status(400).json({ error: `Raid name must be ${MAX_NAME_LENGTH} characters or fewer.` });
  }

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[guilds] POST / failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');

    const { rows: existing } = await client.query(
      'SELECT guild_id FROM guild_members WHERE discord_id = $1 FOR UPDATE',
      [req.discordId]
    );
    if (existing.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: "You're already in a Raid - leave it first." });
    }

    // Case-insensitive duplicate check (matches idx_guilds_name_lower
    // in server/db.js) - this is the friendly path players normally
    // hit; the DB index below is just the race-condition backstop.
    const { rows: nameClash } = await client.query(
      'SELECT id FROM guilds WHERE lower(name) = lower($1)',
      [name]
    );
    if (nameClash.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'A Raid with that name already exists.' });
    }

    const { rows: guildRows } = await client.query(
      'INSERT INTO guilds (name, owner_discord_id) VALUES ($1, $2) RETURNING id',
      [name, req.discordId]
    );
    const guildId = guildRows[0].id;

    await client.query(
      'INSERT INTO guild_members (guild_id, discord_id) VALUES ($1, $2)',
      [guildId, req.discordId]
    );

    await client.query('COMMIT');
    const guild = await loadGuildWithMembers(guildId);
    res.status(201).json({ guild });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    // 23505 = unique_violation. The pre-check above catches this in
    // the common case; this only fires if two creations for the same
    // name raced each other past it (see idx_guilds_name_lower in
    // server/db.js) - still surfaced as the same friendly message,
    // not a generic 500.
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A Raid with that name already exists.' });
    }
    console.error('[guilds] POST / failed:', err);
    res.status(500).json({ error: 'Could not create the Raid.' });
  } finally {
    client.release();
  }
});

// POST /api/guilds/:id/invites - owner only. Sends an invite (pending
// until the target accepts - see POST /requests/:id/accept) to an
// existing Just Build user identified by Discord username.
router.post('/:id/invites', requireSiteAccess, async (req, res) => {
  const guildId = Number(req.params.id);
  const username = String((req.body && req.body.username) || '').trim();
  if (!Number.isInteger(guildId)) return res.status(400).json({ error: 'Invalid Raid id.' });
  if (!username) return res.status(400).json({ error: 'A username is required.' });

  try {
    const { rows: guildRows } = await pool.query('SELECT owner_discord_id FROM guilds WHERE id = $1', [guildId]);
    if (!guildRows.length) return res.status(404).json({ error: 'Raid not found.' });
    if (guildRows[0].owner_discord_id !== req.discordId) {
      return res.status(403).json({ error: 'Only the Raid owner can invite members.' });
    }

    const { rows: userRows } = await pool.query('SELECT discord_id FROM users WHERE lower(username) = lower($1)', [username]);
    if (!userRows.length) {
      return res.status(404).json({ error: `No Just Build player named "${username}" - they need to have logged in with Discord at least once.` });
    }
    const targetId = userRows[0].discord_id;

    const { rows: alreadyIn } = await pool.query('SELECT guild_id FROM guild_members WHERE discord_id = $1', [targetId]);
    if (alreadyIn.length) {
      return res.status(409).json({
        error: alreadyIn[0].guild_id === guildId ? `${username} is already in this Raid.` : `${username} is already in another Raid.`
      });
    }

    const { rows: existingRequest } = await pool.query(
      'SELECT direction FROM guild_requests WHERE guild_id = $1 AND discord_id = $2',
      [guildId, targetId]
    );
    if (existingRequest.length) {
      return res.status(409).json({
        error: existingRequest[0].direction === 'invite'
          ? `${username} already has a pending invite to this guild.`
          : `${username} already applied to this guild - accept their application instead.`
      });
    }

    await pool.query(
      "INSERT INTO guild_requests (guild_id, discord_id, direction) VALUES ($1, $2, 'invite')",
      [guildId, targetId]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('[guilds] POST /:id/invites failed:', err);
    res.status(500).json({ error: 'Could not send that invite.' });
  }
});

// POST /api/guilds/:id/apply - requires site access, not already in a
// guild. Creates a pending application for the guild's owner to
// accept or decline.
router.post('/:id/apply', requireSiteAccess, async (req, res) => {
  const guildId = Number(req.params.id);
  if (!Number.isInteger(guildId)) return res.status(400).json({ error: 'Invalid Raid id.' });

  try {
    const { rows: guildRows } = await pool.query('SELECT id FROM guilds WHERE id = $1', [guildId]);
    if (!guildRows.length) return res.status(404).json({ error: 'Raid not found.' });

    const { rows: alreadyIn } = await pool.query('SELECT guild_id FROM guild_members WHERE discord_id = $1', [req.discordId]);
    if (alreadyIn.length) {
      return res.status(409).json({ error: "You're already in a Raid - leave it first." });
    }

    const { rows: existingRequest } = await pool.query(
      'SELECT direction FROM guild_requests WHERE guild_id = $1 AND discord_id = $2',
      [guildId, req.discordId]
    );
    if (existingRequest.length) {
      return res.status(409).json({
        error: existingRequest[0].direction === 'application'
          ? "You've already applied to this guild."
          : 'This guild already invited you - accept their invite instead.'
      });
    }

    await pool.query(
      "INSERT INTO guild_requests (guild_id, discord_id, direction) VALUES ($1, $2, 'application')",
      [guildId, req.discordId]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('[guilds] POST /:id/apply failed:', err);
    res.status(500).json({ error: 'Could not send that application.' });
  }
});

// POST /api/guilds/requests/:id/accept
router.post('/requests/:id/accept', requireSiteAccess, async (req, res) => {
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId)) return res.status(400).json({ error: 'Invalid request id.' });

  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error('[guilds] POST /requests/:id/accept failed to acquire a DB connection:', err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }

  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `SELECT gr.id, gr.guild_id, gr.discord_id, gr.direction, g.owner_discord_id
         FROM guild_requests gr
         JOIN guilds g ON g.id = gr.guild_id
        WHERE gr.id = $1
        FOR UPDATE OF gr`,
      [requestId]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'This request no longer exists.' });
    }
    const request = rows[0];

    // An invite is accepted by the invited player; an application is
    // accepted by the guild's owner. The player who JOINS is always the
    // one the request is about, whichever way it was sent: reading it as
    // req.discordId for applications made the owner the joining player,
    // so accepting anyone failed with "Already in a Raid" (the owner is,
    // of course, in their own Raid) and deleted the application.
    const joiningPlayerId = request.discord_id;
    const isAllowed = request.direction === 'invite'
      ? request.discord_id === req.discordId
      : request.owner_discord_id === req.discordId;
    if (!isAllowed) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'You cannot accept this request.' });
    }

    const { rows: alreadyIn } = await client.query(
      'SELECT guild_id FROM guild_members WHERE discord_id = $1 FOR UPDATE',
      [joiningPlayerId]
    );
    if (alreadyIn.length) {
      await client.query('DELETE FROM guild_requests WHERE id = $1', [requestId]);
      await client.query('COMMIT');
      return res.status(409).json({ error: 'Already in a Raid - this request has been cleared.' });
    }

    await client.query(
      'INSERT INTO guild_members (guild_id, discord_id) VALUES ($1, $2)',
      [request.guild_id, joiningPlayerId]
    );
    // Accepting one request implicitly resolves every OTHER pending
    // request for that same player - they can only be in one guild
    // now, so a pile of other invites/applications would just 409
    // one-by-one otherwise.
    await client.query('DELETE FROM guild_requests WHERE discord_id = $1', [joiningPlayerId]);

    await client.query('COMMIT');
    const guild = await loadGuildWithMembers(request.guild_id);
    res.json({ ok: true, guild });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[guilds] POST /requests/:id/accept failed:', err);
    res.status(500).json({ error: 'Could not accept that request.' });
  } finally {
    client.release();
  }
});

// POST /api/guilds/requests/:id/decline - same permission rule as
// accept (the receiving side declines), just deletes the request.
router.post('/requests/:id/decline', requireSiteAccess, async (req, res) => {
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId)) return res.status(400).json({ error: 'Invalid request id.' });

  try {
    const { rows } = await pool.query(
      `SELECT gr.id, gr.discord_id, gr.direction, g.owner_discord_id
         FROM guild_requests gr
         JOIN guilds g ON g.id = gr.guild_id
        WHERE gr.id = $1`,
      [requestId]
    );
    if (!rows.length) return res.status(404).json({ error: 'This request no longer exists.' });
    const request = rows[0];

    const isAllowed = request.direction === 'invite'
      ? request.discord_id === req.discordId
      : request.owner_discord_id === req.discordId;
    if (!isAllowed) return res.status(403).json({ error: 'You cannot decline this request.' });

    await pool.query('DELETE FROM guild_requests WHERE id = $1', [requestId]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[guilds] POST /requests/:id/decline failed:', err);
    res.status(500).json({ error: 'Could not decline that request.' });
  }
});

// DELETE /api/guilds/requests/:id - the ORIGINATOR cancels their own
// pending request: the owner cancels an invite they sent, or a player
// cancels an application they sent.
router.delete('/requests/:id', requireSiteAccess, async (req, res) => {
  const requestId = Number(req.params.id);
  if (!Number.isInteger(requestId)) return res.status(400).json({ error: 'Invalid request id.' });

  try {
    const { rows } = await pool.query(
      `SELECT gr.id, gr.discord_id, gr.direction, g.owner_discord_id
         FROM guild_requests gr
         JOIN guilds g ON g.id = gr.guild_id
        WHERE gr.id = $1`,
      [requestId]
    );
    if (!rows.length) return res.status(404).json({ error: 'This request no longer exists.' });
    const request = rows[0];

    const isOriginator = request.direction === 'invite'
      ? request.owner_discord_id === req.discordId
      : request.discord_id === req.discordId;
    if (!isOriginator) return res.status(403).json({ error: 'You cannot cancel this request.' });

    await pool.query('DELETE FROM guild_requests WHERE id = $1', [requestId]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[guilds] DELETE /requests/:id failed:', err);
    res.status(500).json({ error: 'Could not cancel that request.' });
  }
});

// DELETE /api/guilds/:id/members/:discordId - owner only, and not
// against themselves (use POST /:id/leave, which also handles the
// "owner leaving disbands the guild" case).
router.delete('/:id/members/:discordId', requireSiteAccess, async (req, res) => {
  const guildId = Number(req.params.id);
  const targetId = req.params.discordId;
  if (!Number.isInteger(guildId)) return res.status(400).json({ error: 'Invalid Raid id.' });

  try {
    const { rows: guildRows } = await pool.query(
      'SELECT owner_discord_id FROM guilds WHERE id = $1',
      [guildId]
    );
    if (!guildRows.length) return res.status(404).json({ error: 'Raid not found.' });
    if (guildRows[0].owner_discord_id !== req.discordId) {
      return res.status(403).json({ error: 'Only the Raid owner can remove members.' });
    }
    if (targetId === req.discordId) {
      return res.status(400).json({ error: 'Use "Leave Raid" to remove yourself.' });
    }

    await pool.query(
      'DELETE FROM guild_members WHERE guild_id = $1 AND discord_id = $2',
      [guildId, targetId]
    );

    const guild = await loadGuildWithMembers(guildId);
    res.json({ guild });
  } catch (err) {
    console.error('[guilds] DELETE /:id/members/:discordId failed:', err);
    res.status(500).json({ error: 'Could not remove that member.' });
  }
});

// POST /api/guilds/:id/leave
router.post('/:id/leave', requireSiteAccess, async (req, res) => {
  const guildId = Number(req.params.id);
  if (!Number.isInteger(guildId)) return res.status(400).json({ error: 'Invalid Raid id.' });

  try {
    const { rows: guildRows } = await pool.query(
      'SELECT owner_discord_id FROM guilds WHERE id = $1',
      [guildId]
    );
    if (!guildRows.length) return res.status(404).json({ error: 'Raid not found.' });

    if (guildRows[0].owner_discord_id === req.discordId) {
      // Owner leaving disbands the guild outright - see file header.
      // Cascades to guild_members AND guild_requests (both reference
      // guilds.id with ON DELETE CASCADE).
      await pool.query('DELETE FROM guilds WHERE id = $1', [guildId]);
      return res.json({ guild: null, disbanded: true });
    }

    await pool.query(
      'DELETE FROM guild_members WHERE guild_id = $1 AND discord_id = $2',
      [guildId, req.discordId]
    );
    res.json({ guild: null });
  } catch (err) {
    console.error('[guilds] POST /:id/leave failed:', err);
    res.status(500).json({ error: 'Could not leave the Raid.' });
  }
});

// DELETE /api/guilds/:id - owner only, disband directly.
router.delete('/:id', requireSiteAccess, async (req, res) => {
  const guildId = Number(req.params.id);
  if (!Number.isInteger(guildId)) return res.status(400).json({ error: 'Invalid Raid id.' });

  try {
    const { rows: guildRows } = await pool.query(
      'SELECT owner_discord_id FROM guilds WHERE id = $1',
      [guildId]
    );
    if (!guildRows.length) return res.status(404).json({ error: 'Raid not found.' });
    if (guildRows[0].owner_discord_id !== req.discordId) {
      return res.status(403).json({ error: 'Only the Raid owner can disband it.' });
    }

    await pool.query('DELETE FROM guilds WHERE id = $1', [guildId]);
    res.json({ guild: null, disbanded: true });
  } catch (err) {
    console.error('[guilds] DELETE /:id failed:', err);
    res.status(500).json({ error: 'Could not disband the Raid.' });
  }
});

module.exports = router;
