// server/lib/access-cache.js
//
// A single page load fires off requests for every JS/CSS/icon file at
// once, which would otherwise mean a dozen-plus simultaneous "does this
// Discord ID have access" queries per visitor per load. This cache
// collapses that into effectively one DB round-trip per short window,
// while still letting access.js invalidate a specific user's entry the
// moment they redeem a code or get revoked, so changes take effect
// immediately rather than waiting out the TTL.

const TTL_MS = 10_000;
const cache = new Map(); // discordId -> { value: boolean, expiresAt: number }

function get(discordId) {
  const entry = cache.get(discordId);
  if (entry && entry.expiresAt > Date.now()) return entry.value;
  return undefined;
}

function set(discordId, value) {
  cache.set(discordId, { value, expiresAt: Date.now() + TTL_MS });
}

function invalidate(discordId) {
  cache.delete(discordId);
}

// Wipes the entire cache - used by the bulk Revoke All / Grant All
// admin actions (server/routes/access.js), since those touch every
// user row at once and invalidating one ID at a time would mean either
// an extra query to list every affected ID or (worse) leaving stale
// entries around for up to TTL_MS.
function clear() {
  cache.clear();
}

module.exports = { get, set, invalidate, clear };
