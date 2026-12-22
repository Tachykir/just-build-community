// server/lib/display-name.js
//
// A player's "display name" shown across the app (Community Build
// cards, Best Builders leaderboard, Builder Profile modal, share-link
// previews) is their self-chosen nickname (users.display_name) if
// they've set one, otherwise their Discord username (users.username /
// community_builds.discord_username) - see the display_name column
// comment in server/db.js for the full reasoning. This one function is
// the single source of truth for that fallback so every route computes
// it the same way.

function resolveDisplayName(displayName, discordUsername) {
  const trimmed = (displayName || '').trim();
  return trimmed || discordUsername || 'Unknown';
}

module.exports = { resolveDisplayName };
