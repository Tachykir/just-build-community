// server/lib/bans.js
//
// Banned accounts (users.banned, Admin Panel -> Codes & Users -> Ban).
// The set of banned Discord ids is kept in memory, loaded once on boot
// and updated by the ban/unban routes, so checking it on every request
// costs nothing. The app runs as a single process, so memory is the
// one source of truth next to the table.
//
// A banned account gets the "Access Revoked" page instead of the app,
// a 403 from every API route (logging out still works) and no chat
// socket. Admins (ADMIN_DISCORD_IDS) can never be banned.

const banned = new Set();

async function loadBans(pool) {
  const { rows } = await pool.query('SELECT discord_id FROM users WHERE banned');
  banned.clear();
  rows.forEach(r => banned.add(r.discord_id));
  return banned.size;
}

function isBanned(discordId) {
  return !!discordId && banned.has(discordId);
}

function setBanned(discordId, value) {
  if (value) banned.add(discordId);
  else banned.delete(discordId);
}

// Discord profile of the admin to contact, from the environment:
// BAN_CONTACT_DISCORD_ID if set, else the first ADMIN_DISCORD_IDS entry.
function contactDiscordId() {
  const explicit = (process.env.BAN_CONTACT_DISCORD_ID || '').trim();
  if (explicit) return explicit;
  return (process.env.ADMIN_DISCORD_IDS || '').split(',').map(s => s.trim()).filter(Boolean)[0] || '';
}

function contactUrl() {
  const id = contactDiscordId();
  return /^\d{5,25}$/.test(id) ? `https://discord.com/users/${id}` : 'https://discord.com/';
}

// Express middleware, mounted right after attachSession. Lets the
// logout call through so a banned player can still sign out.
function blockBanned(req, res, next) {
  if (!req.discordId || req.isAdmin || !isBanned(req.discordId)) return next();
  if (req.path === '/api/auth/logout') return next();
  if (req.path.startsWith('/api/')) {
    return res.status(403).json({ error: 'Access revoked.', banned: true });
  }
  if (req.method === 'GET' && (req.path === '/' || req.path === '/introduction')) {
    return res.status(403).render('banned', { contactUrl: contactUrl() });
  }
  return next();
}

module.exports = { loadBans, isBanned, setBanned, blockBanned, contactUrl };
