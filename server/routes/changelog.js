// server/routes/changelog.js
//
// Simple admin-authored "what's new" feed, opened from a small button
// under the Options gear (see views/partials/modal-changelog.html).
// Deliberately minimal - title + description text only, newest first,
// no editing/versioning - matching the rest of the app's "keep it
// simple" admin tools (c.f. server/routes/site-settings.js).
//
// GET    /api/changelog      -> public (optionalSiteAccess)
//                                Returns { entries: [...] }, newest first.
// POST   /api/changelog      -> admin only. Body: { title, description }.
// DELETE /api/changelog/:id  -> admin only. Removes one entry.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireAdmin, optionalSiteAccess } = require('../middleware/auth');

const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 4000;
const MAX_ENTRIES_RETURNED = 100;

// GET /api/changelog
router.get('/', optionalSiteAccess, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.title, c.description, c.created_at,
              COALESCE(u.display_name, u.username, '') AS author_name
         FROM changelog_entries c
         LEFT JOIN users u ON u.discord_id = c.author_discord_id
        ORDER BY c.created_at DESC
        LIMIT $1`,
      [MAX_ENTRIES_RETURNED]
    );
    res.json({ entries: rows });
  } catch (err) {
    console.error('[changelog] GET failed:', err);
    res.status(500).json({ error: 'Failed to load changelog.' });
  }
});

// POST /api/changelog - admin only
// Body: { title: string, description: string }
router.post('/', requireAdmin, async (req, res) => {
  const { title, description } = req.body || {};

  if (typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: '"title" is required.' });
  }
  const safeTitle = title.trim();
  if (safeTitle.length > MAX_TITLE_LENGTH) {
    return res.status(400).json({ error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.` });
  }

  const safeDescription = typeof description === 'string' ? description.trim() : '';
  if (safeDescription.length > MAX_DESCRIPTION_LENGTH) {
    return res.status(400).json({ error: `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.` });
  }

  const id = 'chlog-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);

  try {
    const { rows } = await pool.query(
      `INSERT INTO changelog_entries (id, title, description, author_discord_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, title, description, created_at`,
      [id, safeTitle, safeDescription, req.discordId]
    );

    const { rows: userRows } = await pool.query(
      'SELECT COALESCE(display_name, username, \'\') AS author_name FROM users WHERE discord_id = $1',
      [req.discordId]
    );

    res.json({ ok: true, entry: { ...rows[0], author_name: (userRows[0] && userRows[0].author_name) || '' } });
  } catch (err) {
    console.error('[changelog] POST failed:', err);
    res.status(500).json({ error: 'Failed to save changelog entry.' });
  }
});

// DELETE /api/changelog/:id - admin only
router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM changelog_entries WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'Entry not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('[changelog] DELETE failed:', err);
    res.status(500).json({ error: 'Failed to delete changelog entry.' });
  }
});

module.exports = router;
