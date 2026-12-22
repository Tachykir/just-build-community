// server/lib/build-tag.js
//
// The site-wide Build Tag (Admin -> Site, e.g. "Season 2"). Like the
// Just Loot version, a build does not point at it: the text is copied
// onto the build (local_builds.site_tag / community_builds.site_tag)
// when the build is saved, so changing the tag later leaves every
// build already saved with the old text.
//
// When a build takes the CURRENT tag:
//   - a Local Build: when it is first saved, and on "Update Gear"
//     (its gear is replaced, so it is a build of now). Renaming, the
//     PvP/PvE choice, DPR and publishing keep the old text.
//   - a Community Build: on Make Public and on Update Public Build,
//     the same moments the Just Loot version is re-read.

const BUILD_TAG_KEY = 'buildTag';
const MAX_BUILD_TAG_LENGTH = 30;

// '' when unset or unreadable: a build saved while the setting can't
// be read simply gets no tag, which is never wrong-looking.
async function readCurrentBuildTag(db) {
  try {
    const { rows } = await db.query('SELECT value FROM site_settings WHERE key = $1', [BUILD_TAG_KEY]);
    return rows.length ? String(rows[0].value || '').slice(0, MAX_BUILD_TAG_LENGTH) : '';
  } catch (err) {
    console.error('[build-tag] read failed:', err.message);
    return '';
  }
}

// The current Hunt number (Admin -> Site, a new Hunt every week). A
// build tagged HUNT takes it the same way it takes the Build Tag above:
// copied when saved (local_builds.hunt_no / community_builds.hunt_no),
// so moving the setting to next week's Hunt leaves older builds on
// theirs. null when unset.
const HUNT_NUMBER_KEY = 'huntNumber';
const MAX_HUNT_NUMBER = 9999;

function parseHuntNumber(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_HUNT_NUMBER ? n : null;
}

async function readCurrentHuntNumber(db) {
  try {
    const { rows } = await db.query('SELECT value FROM site_settings WHERE key = $1', [HUNT_NUMBER_KEY]);
    return rows.length ? parseHuntNumber(rows[0].value) : null;
  } catch (err) {
    console.error('[build-tag] hunt number read failed:', err.message);
    return null;
  }
}

module.exports = {
  BUILD_TAG_KEY, MAX_BUILD_TAG_LENGTH, readCurrentBuildTag,
  HUNT_NUMBER_KEY, MAX_HUNT_NUMBER, parseHuntNumber, readCurrentHuntNumber
};
