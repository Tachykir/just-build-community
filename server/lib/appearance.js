// Player appearance settings (Options -> Appearance).
//
// These used to live only in the browser's localStorage, which meant a
// player's look followed the device rather than the account. They are
// now stored per user (users.appearance, JSONB) so the same account
// looks the same everywhere, and so other players' names and frames can
// be drawn in THEIR style rather than the viewer's - see
// publicAppearance() below and 01-ui-core.js on the client.
//
// Values are opaque option keys chosen by the frontend's opt-cards
// (data-group / data-value in views/partials/modal-options.html), so
// this module deliberately does not hold a list of valid themes or
// fonts: a new cosmetic must not require a server deploy. It only
// enforces shape - known groups, short string values, numbers in range
// - which is all the server needs to store something safely.

// Discrete opt-card groups (string values) and the two sliders.
const STRING_GROUPS = ['theme', 'bgmode', 'border', 'corners', 'name', 'font'];
const NUMBER_GROUPS = { bgBlur: [0, 30], panelOpacity: [0, 100], fontScale: [90, 120] };

// An option key is a short slug; anything else is not one of ours.
const VALUE_PATTERN = /^[a-z0-9_-]{1,40}$/i;

function sanitizeAppearance(input) {
  if (!input || typeof input !== 'object') return null;
  const clean = {};

  STRING_GROUPS.forEach((group) => {
    const value = input[group];
    if (typeof value === 'string' && VALUE_PATTERN.test(value)) clean[group] = value;
  });

  Object.entries(NUMBER_GROUPS).forEach(([group, [min, max]]) => {
    // Only real numbers (or numeric strings). Number(null), Number('')
    // and Number(false) are 0, which would be clamped to the minimum
    // and silently saved - e.g. the smallest Text Size.
    const raw = input[group];
    if (typeof raw !== 'number' && !(typeof raw === 'string' && raw.trim() !== '')) return;
    const value = Number(raw);
    if (Number.isFinite(value)) clean[group] = Math.min(max, Math.max(min, Math.round(value)));
  });

  return Object.keys(clean).length ? clean : null;
}

// The subset other players are allowed to see. Everything here is
// cosmetic and already visible to anyone looking at that player's own
// screen; the sliders and the background mode are left out because they
// describe the viewer's page, not the player's identity.
function publicAppearance(appearance) {
  if (!appearance || typeof appearance !== 'object') return null;
  const out = {};
  ['name', 'font', 'border', 'corners', 'theme'].forEach((key) => {
    if (typeof appearance[key] === 'string') out[key] = appearance[key];
  });
  return Object.keys(out).length ? out : null;
}

module.exports = { sanitizeAppearance, publicAppearance };
