'use strict';
// Wiki tables and the first data package (seed/pages.json, made by
// build-seed.js).
//
//   wiki_pages          one row per page; body = its published text
//   wiki_revisions      every version: published, pending (a reader's
//                       suggestion waiting for an Editor) or rejected
//   wiki_roles          Editor / Admin rank (site admins - ADMIN_DISCORD_IDS
//                       - are wiki admins without a row)
//   wiki_rank_requests  players asking for the Editor rank
//
// Seeding: a page missing from the table is added; a page only the game
// data has ever written (every published version by the system) follows a
// new seed; a page a player has edited is left alone.

const fs = require('fs');
const path = require('path');

const SYSTEM_NAME = 'Just Build';

async function ensureWikiSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS wiki_pages (
      id         SERIAL PRIMARY KEY,
      slug       TEXT NOT NULL UNIQUE,
      title      TEXT NOT NULL,
      kind       TEXT NOT NULL DEFAULT 'article',
      categories TEXT[] NOT NULL DEFAULT '{}',
      ref        TEXT,
      body       TEXT NOT NULL DEFAULT '',
      rev_id     INTEGER,
      locked     BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS wiki_revisions (
      id          SERIAL PRIMARY KEY,
      page_id     INTEGER NOT NULL REFERENCES wiki_pages(id) ON DELETE CASCADE,
      title       TEXT NOT NULL,
      body        TEXT NOT NULL,
      summary     TEXT NOT NULL DEFAULT '',
      author_id   TEXT,
      author_name TEXT NOT NULL DEFAULT '',
      minor       BOOLEAN NOT NULL DEFAULT FALSE,
      status      TEXT NOT NULL DEFAULT 'published',
      size_delta  INTEGER NOT NULL DEFAULT 0,
      reviewed_by TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS wiki_revisions_page ON wiki_revisions (page_id, id DESC);
    CREATE INDEX IF NOT EXISTS wiki_revisions_status ON wiki_revisions (status, id DESC);
    CREATE TABLE IF NOT EXISTS wiki_roles (
      discord_id TEXT PRIMARY KEY,
      role       TEXT NOT NULL,
      granted_by TEXT,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS wiki_rank_requests (
      id         SERIAL PRIMARY KEY,
      discord_id TEXT NOT NULL,
      reason     TEXT NOT NULL DEFAULT '',
      status     TEXT NOT NULL DEFAULT 'pending',
      decided_by TEXT,
      decided_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}

function loadSeed() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'seed', 'pages.json'), 'utf8')); } catch (e) { return { pages: [] }; }
}

async function seedWiki(pool) {
  const seed = loadSeed();
  let added = 0, updated = 0;
  for (const p of seed.pages) {
    const { rows } = await pool.query('SELECT id, body FROM wiki_pages WHERE slug = $1', [p.slug]);
    if (!rows.length) {
      const ins = await pool.query(
        `INSERT INTO wiki_pages (slug, title, kind, categories, ref, body) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [p.slug, p.title, p.kind, p.categories || [], p.ref, p.body]);
      const rev = await pool.query(
        `INSERT INTO wiki_revisions (page_id, title, body, summary, author_name, size_delta) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [ins.rows[0].id, p.title, p.body, `Created (game version ${seed.version || '-'})`, SYSTEM_NAME, p.body.length]);
      await pool.query('UPDATE wiki_pages SET rev_id = $1 WHERE id = $2', [rev.rows[0].id, ins.rows[0].id]);
      added++;
      continue;
    }
    const page = rows[0];
    // (kind, categories and data link always follow the seed - only the
    // text is the players')
    await pool.query('UPDATE wiki_pages SET kind = $1, categories = $2, ref = $3 WHERE id = $4', [p.kind, p.categories || [], p.ref, page.id]);
    if (page.body === p.body) continue;
    // Only the system has published it so far: it follows the game data.
    const human = await pool.query(`SELECT 1 FROM wiki_revisions WHERE page_id = $1 AND status = 'published' AND author_id IS NOT NULL LIMIT 1`, [page.id]);
    if (human.rows.length) continue;
    const rev = await pool.query(
      `INSERT INTO wiki_revisions (page_id, title, body, summary, author_name, size_delta) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [page.id, p.title, p.body, `Updated for game version ${seed.version || '-'}`, SYSTEM_NAME, p.body.length - page.body.length]);
    await pool.query('UPDATE wiki_pages SET body = $1, title = $2, kind = $3, categories = $4, ref = $5, rev_id = $6, updated_at = now() WHERE id = $7',
      [p.body, p.title, p.kind, p.categories || [], p.ref, rev.rows[0].id, page.id]);
    updated++;
  }
  // A page the seed no longer has (renamed - "Items" became "Legendary
  // items") goes, unless a player has written on it.
  const slugs = seed.pages.map((p) => p.slug);
  const gone = slugs.length ? await pool.query(
    `DELETE FROM wiki_pages p WHERE NOT (p.slug = ANY($1))
       AND NOT EXISTS (SELECT 1 FROM wiki_revisions r WHERE r.page_id = p.id AND r.author_id IS NOT NULL)
     RETURNING slug`, [slugs]) : { rows: [] };
  if (gone.rows.length) console.log(`[wiki] Seed: ${gone.rows.length} page(s) no longer in the game data removed (${gone.rows.map((r) => r.slug).join(', ')}).`);
  if (added || updated) console.log(`[wiki] Seed ${seed.version || ''}: ${added} page(s) added, ${updated} updated from the game data.`);
}

module.exports = { ensureWikiSchema, seedWiki, SYSTEM_NAME };
