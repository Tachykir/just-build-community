// server/lib/maintenance.js
//
// Maintenance mode (Admin Panel -> Site -> Maintenance). While it is on,
// everyone except admins gets the "Just Build is currently Offline"
// page (views/maintenance.ejs) and a 503 from the API. Admins keep the
// whole site. The flag lives in site_settings (key 'maintenanceMode')
// and is mirrored in memory, so the per-request check costs nothing.
//
// Still reachable while on: /api/auth/* (so an admin can log in) and
// GET /api/maintenance (open pages poll it and reload into the offline
// page when maintenance starts - see 09-app-init.js).

const KEY = 'maintenanceMode';
let enabled = false;

async function loadMaintenance(pool) {
  try {
    const { rows } = await pool.query('SELECT value FROM site_settings WHERE key = $1', [KEY]);
    enabled = !!(rows.length && rows[0].value === 'true');
  } catch (err) {
    console.error('[maintenance] load failed:', err.message);
  }
  return enabled;
}

async function setMaintenance(pool, on) {
  await pool.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [KEY, on ? 'true' : 'false']
  );
  enabled = !!on;
  return enabled;
}

function isMaintenance() {
  return enabled;
}

function blockDuringMaintenance(req, res, next) {
  if (!enabled || req.isAdmin) return next();
  if (req.path.startsWith('/api/auth/') || req.path === '/api/maintenance') return next();
  res.set('Retry-After', '600');
  res.set('Cache-Control', 'no-store');
  if (req.path.startsWith('/api/')) {
    return res.status(503).json({ error: 'Just Build is currently offline for maintenance.', maintenance: true });
  }
  if (req.method === 'GET' || req.method === 'HEAD') {
    const accept = String(req.headers.accept || '');
    if (accept.includes('text/html') || req.path === '/' || !/\.[a-z0-9]+$/i.test(req.path)) {
      return res.status(503).render('maintenance', { loggedIn: !!req.discordId });
    }
  }
  return res.status(503).end();
}

module.exports = { loadMaintenance, setMaintenance, isMaintenance, blockDuringMaintenance };
