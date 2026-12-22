// server/routes/sharing-groups.js
//
// Sharing groups: a player's own group of Discord accounts that share
// Local Builds with each other (tables in server/db.js).
//
//   GET    /api/sharing-groups                      the caller's groups, with members and shared builds
//   POST   /api/sharing-groups            { name }  create one (the caller owns it and is its first member)
//   PATCH  /api/sharing-groups/:id        { name }  rename        (owner)
//   DELETE /api/sharing-groups/:id                  delete        (owner)
//   POST   /api/sharing-groups/:id/members { user } add a member by username or Discord id (owner)
//   DELETE /api/sharing-groups/:id/members/:discordId  remove a member (owner), or leave (the member)
//   POST   /api/sharing-groups/:id/invite              turn the invite link on / make a new one (owner)
//   DELETE /api/sharing-groups/:id/invite              turn it off (owner)
//   PUT    /api/sharing-groups/:id/password { password }  set the password the link asks for; '' removes it (owner)
//   GET    /api/sharing-groups/invite/:token           what the link leads to (name, owner, whether it asks a password)
//   POST   /api/sharing-groups/invite/:token/join { password }  join by the link
//   PUT    /api/sharing-groups/:id/settings { membersCanShare, listed, openJoin, color }  who may share; on the group leaderboard or not (owner)
//   GET    /api/sharing-groups/leaderboard             the listed groups by upvotes
//   POST   /api/sharing-groups/:id/join { password }   join a listed group that lets people in from the leaderboard
//   POST   /api/sharing-groups/:id/vote { vote }       upvote a group (true) or take the upvote back (false)
//   PUT    /api/sharing-groups/:id/builds/:buildId     share one of the caller's Local Builds (member, if the group lets members share)
//   DELETE /api/sharing-groups/:id/builds/:buildId?by=<discordId>  the owner takes a member's build out of the group
//   DELETE /api/sharing-groups/:id/builds/:buildId     stop sharing it
//
// Everything needs a Discord login (requireSiteAccess), and every route
// checks membership itself: a group's id alone opens nothing.

const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { pool } = require('../db');
const { requireSiteAccess } = require('../middleware/auth');
const { resolveDisplayName } = require('../lib/display-name');
const { rowToBuild } = require('./local-builds');
const { publicAppearance } = require('../lib/appearance');

const MAX_NAME = 40;
const MAX_OWNED = 20;
const MAX_SHARED_PER_MEMBER = 100;

const MAX_PASSWORD = 100;

// Group passwords: scrypt with a salt of their own, stored as salt:hash.
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${crypto.scryptSync(password, salt, 32).toString('hex')}`;
}
function passwordMatches(stored, password) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash || typeof password !== 'string') return false;
  const want = Buffer.from(hash, 'hex');
  const got = crypto.scryptSync(password, Buffer.from(salt, 'hex'), want.length);
  return crypto.timingSafeEqual(want, got);
}
// Wrong passwords: at most 8 tries in 10 minutes per account.
const joinTries = new Map();
function tooManyTries(discordId) {
  const now = Date.now();
  const list = (joinTries.get(discordId) || []).filter((t) => now - t < 10 * 60 * 1000);
  joinTries.set(discordId, list);
  if (joinTries.size > 5000) joinTries.delete(joinTries.keys().next().value);
  return list.length >= 8;
}
const noteTry = (discordId) => joinTries.get(discordId).push(Date.now());

const cleanName = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) : '');
const fail = (res, status, error) => res.status(status).json({ error });

// The group, if the caller is a member of it (null otherwise).
async function memberGroup(groupId, discordId) {
  const { rows } = await pool.query(
    `SELECT g.* FROM sharing_groups g JOIN sharing_group_members m ON m.group_id = g.id
      WHERE g.id = $1 AND m.discord_id = $2`, [groupId, discordId]);
  return rows[0] || null;
}

async function listGroups(discordId) {
  const groups = (await pool.query(
    `SELECT g.* FROM sharing_groups g JOIN sharing_group_members m ON m.group_id = g.id
      WHERE m.discord_id = $1 ORDER BY lower(g.name), g.created_at`, [discordId])).rows;
  if (!groups.length) return [];
  const ids = groups.map((g) => g.id);
  const members = (await pool.query(
    `SELECT m.group_id, m.discord_id, u.username, u.display_name, u.avatar
       FROM sharing_group_members m LEFT JOIN users u ON u.discord_id = m.discord_id
      WHERE m.group_id = ANY($1) ORDER BY m.added_at`, [ids])).rows;
  const builds = (await pool.query(
    `SELECT s.group_id, s.shared_at, b.* FROM sharing_group_builds s
       JOIN local_builds b ON b.discord_id = s.discord_id AND b.id = s.build_id
       JOIN sharing_group_members m ON m.group_id = s.group_id AND m.discord_id = s.discord_id
      WHERE s.group_id = ANY($1) ORDER BY s.shared_at DESC`, [ids])).rows;
  const votes = (await pool.query(
    `SELECT group_id, count(*)::int AS n, bool_or(discord_id = $2) AS mine FROM sharing_group_votes WHERE group_id = ANY($1) GROUP BY group_id`, [ids, discordId])).rows;

  const votesOf = new Map(votes.map((v) => [v.group_id, v]));
  const nameOf = new Map(members.map((m) => [m.discord_id, resolveDisplayName(m.display_name, m.username) || m.discord_id]));
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    ownerId: g.owner_id,
    isOwner: g.owner_id === discordId,
    hasPassword: !!g.password_hash,
    membersCanShare: g.members_can_share !== false,
    listed: g.listed !== false,
    color: g.color || null,
    openJoin: g.open_join === true,


    upvotes: (votesOf.get(g.id) || { n: 0 }).n,
    voted: !!(votesOf.get(g.id) || {}).mine,
    canShare: g.owner_id === discordId || g.members_can_share !== false,
    // (the link itself is the owner's to hand out)
    inviteOn: !!g.invite_token,
    inviteToken: g.owner_id === discordId ? g.invite_token || null : null,
    members: members.filter((m) => m.group_id === g.id).map((m) => ({
      discordId: m.discord_id, name: nameOf.get(m.discord_id), username: m.username || '', avatar: m.avatar || null, isOwner: m.discord_id === g.owner_id
    })),
    builds: builds.filter((b) => b.group_id === g.id).map((b) => Object.assign(rowToBuild(b), {
      // (the sharer's own bookkeeping stays with them)
      publishedId: null, folder: '', archived: false,
      sharedBy: b.discord_id, sharedByName: nameOf.get(b.discord_id) || 'Unknown', sharedAt: new Date(b.shared_at).getTime(), mine: b.discord_id === discordId
    }))
  }));
}

router.get('/', requireSiteAccess, async (req, res) => {
  try { res.json({ groups: await listGroups(req.discordId) }); }
  catch (err) { console.error('[sharing-groups] GET failed:', err); fail(res, 500, 'Could not load your sharing groups.'); }
});

router.post('/', requireSiteAccess, async (req, res) => {
  const name = cleanName(req.body && req.body.name);
  if (!name) return fail(res, 400, 'Give the group a name.');
  try {
    const owned = await pool.query('SELECT count(*)::int AS n FROM sharing_groups WHERE owner_id = $1', [req.discordId]);
    if (owned.rows[0].n >= MAX_OWNED) return fail(res, 400, `You can own at most ${MAX_OWNED} sharing groups.`);
    const id = crypto.randomBytes(9).toString('base64url');
    await pool.query('INSERT INTO sharing_groups (id, name, owner_id) VALUES ($1, $2, $3)', [id, name, req.discordId]);
    await pool.query('INSERT INTO sharing_group_members (group_id, discord_id) VALUES ($1, $2)', [id, req.discordId]);
    res.status(201).json({ id, groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] POST failed:', err); fail(res, 500, 'Could not create the group.'); }
});

router.patch('/:id', requireSiteAccess, async (req, res) => {
  const name = cleanName(req.body && req.body.name);
  if (!name) return fail(res, 400, 'Give the group a name.');
  try {
    const r = await pool.query('UPDATE sharing_groups SET name = $1 WHERE id = $2 AND owner_id = $3', [name, req.params.id, req.discordId]);
    if (!r.rowCount) return fail(res, 404, 'Only the owner can rename this group.');
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] PATCH failed:', err); fail(res, 500, 'Could not rename the group.'); }
});

router.delete('/:id', requireSiteAccess, async (req, res) => {
  try {
    const r = await pool.query('DELETE FROM sharing_groups WHERE id = $1 AND owner_id = $2', [req.params.id, req.discordId]);
    if (!r.rowCount) return fail(res, 404, 'Only the owner can delete this group.');
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] DELETE failed:', err); fail(res, 500, 'Could not delete the group.'); }
});

// Add a member: an account that has logged in here, by its username,
// display name (when only one account has it) or Discord id.
router.post('/:id/members', requireSiteAccess, async (req, res) => {
  const who = typeof (req.body && req.body.user) === 'string' ? req.body.user.trim().replace(/^@/, '').slice(0, 80) : '';
  if (!who) return fail(res, 400, 'Enter a username or a Discord ID.');
  try {
    const g = await memberGroup(req.params.id, req.discordId);
    if (!g || g.owner_id !== req.discordId) return fail(res, 404, 'Only the owner can add members.');
    const found = (await pool.query(
      `SELECT discord_id FROM users
        WHERE discord_id = $1 OR lower(username) = lower($1) OR lower(display_name) = lower($1)
        ORDER BY (discord_id = $1) DESC, (lower(username) = lower($1)) DESC LIMIT 2`, [who])).rows;
    if (!found.length) return fail(res, 404, 'No account with that name has logged in to Just Build yet.');
    const exact = (await pool.query('SELECT discord_id FROM users WHERE discord_id = $1 OR lower(username) = lower($1)', [who])).rows;
    if (!exact.length && found.length > 1) return fail(res, 400, 'More than one account has that display name - use the username or the Discord ID.');
    const target = (exact[0] || found[0]).discord_id;
    await pool.query('INSERT INTO sharing_group_members (group_id, discord_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [g.id, target]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] add member failed:', err); fail(res, 500, 'Could not add the member.'); }
});

router.delete('/:id/members/:discordId', requireSiteAccess, async (req, res) => {
  try {
    const g = await memberGroup(req.params.id, req.discordId);
    if (!g) return fail(res, 404, 'Group not found.');
    const target = req.params.discordId === 'me' ? req.discordId : req.params.discordId;
    if (target === g.owner_id) return fail(res, 400, 'The owner cannot leave - delete the group instead.');
    if (target !== req.discordId && g.owner_id !== req.discordId) return fail(res, 403, 'Only the owner can remove other members.');
    await pool.query('DELETE FROM sharing_group_builds WHERE group_id = $1 AND discord_id = $2', [g.id, target]);
    await pool.query('DELETE FROM sharing_group_members WHERE group_id = $1 AND discord_id = $2', [g.id, target]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] remove member failed:', err); fail(res, 500, 'Could not remove the member.'); }
});

// ---- joining by link ----
const ownerGroup = async (req) => {
  const g = await memberGroup(req.params.id, req.discordId);
  return g && g.owner_id === req.discordId ? g : null;
};

router.post('/:id/invite', requireSiteAccess, async (req, res) => {
  try {
    const g = await ownerGroup(req);
    if (!g) return fail(res, 404, 'Only the owner can make an invite link.');
    await pool.query('UPDATE sharing_groups SET invite_token = $1 WHERE id = $2', [crypto.randomBytes(16).toString('base64url'), g.id]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] invite failed:', err); fail(res, 500, 'Could not make the invite link.'); }
});

router.delete('/:id/invite', requireSiteAccess, async (req, res) => {
  try {
    const g = await ownerGroup(req);
    if (!g) return fail(res, 404, 'Only the owner can turn the invite link off.');
    await pool.query('UPDATE sharing_groups SET invite_token = NULL WHERE id = $1', [g.id]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] invite off failed:', err); fail(res, 500, 'Could not turn the invite link off.'); }
});

router.put('/:id/password', requireSiteAccess, async (req, res) => {
  const password = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';
  if (password.length > MAX_PASSWORD) return fail(res, 400, `A password is at most ${MAX_PASSWORD} characters.`);
  if (password && password.length < 4) return fail(res, 400, 'A password needs at least 4 characters.');
  try {
    const g = await ownerGroup(req);
    if (!g) return fail(res, 404, 'Only the owner can set the password.');
    await pool.query('UPDATE sharing_groups SET password_hash = $1 WHERE id = $2', [password ? hashPassword(password) : null, g.id]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] password failed:', err); fail(res, 500, 'Could not set the password.'); }
});

router.put('/:id/settings', requireSiteAccess, async (req, res) => {
  const body = req.body || {};
  const v = body.membersCanShare;
  const listed = body.listed;
  const openJoin = body.openJoin;
  // ('' or null: back to the site's colour)
  const color = body.color === '' || body.color === null ? null : body.color;
  const hasColor = 'color' in body;
  if (hasColor && color !== null && !/^#[0-9a-f]{6}$/i.test(String(color))) return fail(res, 400, 'A colour is #rrggbb.');
  if (typeof v !== 'boolean' && typeof listed !== 'boolean' && typeof openJoin !== 'boolean' && !hasColor) return fail(res, 400, 'Nothing to change.');
  try {
    const g = await ownerGroup(req);
    if (!g) return fail(res, 404, 'Only the owner can change the group settings.');
    if (typeof v === 'boolean') await pool.query('UPDATE sharing_groups SET members_can_share = $1 WHERE id = $2', [v, g.id]);
    if (typeof listed === 'boolean') await pool.query('UPDATE sharing_groups SET listed = $1 WHERE id = $2', [listed, g.id]);
    if (typeof openJoin === 'boolean') await pool.query('UPDATE sharing_groups SET open_join = $1 WHERE id = $2', [openJoin, g.id]);
    if (hasColor) await pool.query('UPDATE sharing_groups SET color = $1 WHERE id = $2', [color ? color.toLowerCase() : null, g.id]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] settings failed:', err); fail(res, 500, 'Could not save the setting.'); }
});

// ---- the group leaderboard ----
// Listed groups by upvotes (ties share a place; more members first
// among them). It shows a group's name, owner, members and number of
// shared builds - never the builds or who the members are.
router.get('/leaderboard', requireSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT g.id, g.name, g.color, g.open_join, g.password_hash IS NOT NULL AS locked, u.username, u.display_name, u.appearance,
              (SELECT count(*)::int FROM sharing_group_members m WHERE m.group_id = g.id) AS members,
              (SELECT count(*)::int FROM sharing_group_builds s JOIN sharing_group_members m ON m.group_id = s.group_id AND m.discord_id = s.discord_id WHERE s.group_id = g.id) AS builds,
              (SELECT count(*)::int FROM sharing_group_votes v WHERE v.group_id = g.id) AS upvotes,
              EXISTS (SELECT 1 FROM sharing_group_votes v WHERE v.group_id = g.id AND v.discord_id = $1) AS voted,
              EXISTS (SELECT 1 FROM sharing_group_members m WHERE m.group_id = g.id AND m.discord_id = $1) AS mine
         FROM sharing_groups g LEFT JOIN users u ON u.discord_id = g.owner_id
        WHERE g.listed
        ORDER BY upvotes DESC, members DESC, lower(g.name)
        LIMIT 200`, [req.discordId]);
    let rank = 0;
    res.json({
      groups: rows.map((r, i) => {
        if (i === 0 || r.upvotes !== rows[i - 1].upvotes) rank = i + 1;
        return { id: r.id, rank, name: r.name, color: r.color || null, ownerName: resolveDisplayName(r.display_name, r.username) || 'Unknown', ownerAppearance: publicAppearance(r.appearance), members: r.members, builds: r.builds, upvotes: r.upvotes, voted: r.voted, mine: r.mine,
          // (Join shows on the row; a password, if set, is asked for)
          joinable: r.open_join === true && !r.mine, needsPassword: r.locked === true };
      })
    });
  } catch (err) { console.error('[sharing-groups] leaderboard failed:', err); fail(res, 500, 'Could not load the group leaderboard.'); }
});

router.post('/:id/vote', requireSiteAccess, async (req, res) => {
  const vote = req.body && req.body.vote;
  if (typeof vote !== 'boolean') return fail(res, 400, '"vote" must be true or false.');
  try {
    // (a group on the leaderboard, or one the caller is in)
    const { rows } = await pool.query(
      `SELECT g.id FROM sharing_groups g WHERE g.id = $1 AND (g.listed OR EXISTS (SELECT 1 FROM sharing_group_members m WHERE m.group_id = g.id AND m.discord_id = $2))`, [req.params.id, req.discordId]);
    if (!rows.length) return fail(res, 404, 'Group not found.');
    if (vote) await pool.query('INSERT INTO sharing_group_votes (group_id, discord_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [rows[0].id, req.discordId]);
    else await pool.query('DELETE FROM sharing_group_votes WHERE group_id = $1 AND discord_id = $2', [rows[0].id, req.discordId]);
    const n = await pool.query('SELECT count(*)::int AS n FROM sharing_group_votes WHERE group_id = $1', [rows[0].id]);
    res.json({ upvotes: n.rows[0].n, voted: vote, groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] vote failed:', err); fail(res, 500, 'Could not save the vote.'); }
});

// Join from the leaderboard: only a listed group whose owner lets
// people in there; its password, if it has one, as for the invite link.
router.post('/:id/join', requireSiteAccess, async (req, res) => {
  try {
    // (already in it: nothing to do)
    if (await memberGroup(req.params.id, req.discordId)) return res.json({ id: req.params.id, groups: await listGroups(req.discordId) });
    const { rows } = await pool.query('SELECT * FROM sharing_groups WHERE id = $1 AND listed AND open_join', [req.params.id]);
    const g = rows[0];
    if (!g) return fail(res, 404, 'This group does not take new members from the leaderboard.');
    if (!(await memberGroup(g.id, req.discordId))) {
      if (g.password_hash) {
        if (tooManyTries(req.discordId)) return fail(res, 429, 'Too many wrong passwords - try again in a few minutes.');
        if (!passwordMatches(g.password_hash, req.body && req.body.password)) { noteTry(req.discordId); return fail(res, 403, 'Wrong password.'); }
      }
      await pool.query('INSERT INTO sharing_group_members (group_id, discord_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [g.id, req.discordId]);
    }
    res.json({ id: g.id, groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] leaderboard join failed:', err); fail(res, 500, 'Could not join the group.'); }
});

async function groupOfInvite(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{10,64}$/.test(token)) return null;
  const { rows } = await pool.query(
    `SELECT g.*, u.username, u.display_name, (SELECT count(*)::int FROM sharing_group_members m WHERE m.group_id = g.id) AS members
       FROM sharing_groups g LEFT JOIN users u ON u.discord_id = g.owner_id WHERE g.invite_token = $1`, [token]);
  return rows[0] || null;
}

router.get('/invite/:token', requireSiteAccess, async (req, res) => {
  try {
    const g = await groupOfInvite(req.params.token);
    if (!g) return fail(res, 404, 'This invite link is no longer valid.');
    const mine = await memberGroup(g.id, req.discordId);
    res.json({ name: g.name, ownerName: resolveDisplayName(g.display_name, g.username) || 'Unknown', members: g.members, needsPassword: !!g.password_hash, alreadyMember: !!mine });
  } catch (err) { console.error('[sharing-groups] invite lookup failed:', err); fail(res, 500, 'Could not open the invite link.'); }
});

router.post('/invite/:token/join', requireSiteAccess, async (req, res) => {
  try {
    const g = await groupOfInvite(req.params.token);
    if (!g) return fail(res, 404, 'This invite link is no longer valid.');
    if (!(await memberGroup(g.id, req.discordId))) {
      if (g.password_hash) {
        if (tooManyTries(req.discordId)) return fail(res, 429, 'Too many wrong passwords - try again in a few minutes.');
        if (!passwordMatches(g.password_hash, req.body && req.body.password)) { noteTry(req.discordId); return fail(res, 403, 'Wrong password.'); }
      }
      await pool.query('INSERT INTO sharing_group_members (group_id, discord_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [g.id, req.discordId]);
    }
    res.json({ id: g.id, groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] join failed:', err); fail(res, 500, 'Could not join the group.'); }
});

router.put('/:id/builds/:buildId', requireSiteAccess, async (req, res) => {
  try {
    const g = await memberGroup(req.params.id, req.discordId);
    if (!g) return fail(res, 404, 'Group not found.');
    if (g.owner_id !== req.discordId && g.members_can_share === false) return fail(res, 403, 'In this group only the owner shares builds.');
    const own = await pool.query('SELECT 1 FROM local_builds WHERE discord_id = $1 AND id = $2', [req.discordId, req.params.buildId]);
    if (!own.rowCount) return fail(res, 404, 'That build is not saved to your account yet - try again in a moment.');
    const count = await pool.query('SELECT count(*)::int AS n FROM sharing_group_builds WHERE group_id = $1 AND discord_id = $2', [g.id, req.discordId]);
    if (count.rows[0].n >= MAX_SHARED_PER_MEMBER) return fail(res, 400, `You can share at most ${MAX_SHARED_PER_MEMBER} builds with one group.`);
    await pool.query('INSERT INTO sharing_group_builds (group_id, discord_id, build_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [g.id, req.discordId, req.params.buildId]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] share failed:', err); fail(res, 500, 'Could not share the build.'); }
});

router.delete('/:id/builds/:buildId', requireSiteAccess, async (req, res) => {
  try {
    // (one's own share; the owner may name whose build to take out)
    let whose = req.discordId;
    const by = typeof req.query.by === 'string' ? req.query.by : '';
    if (by && by !== req.discordId) {
      const g = await memberGroup(req.params.id, req.discordId);
      if (!g || g.owner_id !== req.discordId) return fail(res, 403, 'Only the owner can take another member\'s build out of the group.');
      whose = by;
    }
    await pool.query('DELETE FROM sharing_group_builds WHERE group_id = $1 AND discord_id = $2 AND build_id = $3', [req.params.id, whose, req.params.buildId]);
    res.json({ groups: await listGroups(req.discordId) });
  } catch (err) { console.error('[sharing-groups] unshare failed:', err); fail(res, 500, 'Could not stop sharing the build.'); }
});

module.exports = router;
