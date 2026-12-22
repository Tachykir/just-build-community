// server/routes/market.js
//
// Marketplace: players post offers "I give <offer> for <want>" and
// anyone else can take one. Both sides are made of Praise, Spins and
// styles (from the Inventory, server/routes/inventory.js).
//
// GET  /api/market             -> { listings (open, everyone's), mine
//                                  (my open + last closed), styles,
//                                  tiers, limits, me }
// POST /api/market             -> body { offer: { praise, spins, itemIds },
//                                         want: { praise, spins, styles }, note }
//                                  Creates a listing. What is offered is
//                                  held right away: Praise / Spins leave
//                                  the balance, the styles stay in the
//                                  Inventory marked as listed.
// POST /api/market/:id/cancel  -> seller (or an admin): gives the held
//                                  offer back.
// POST /api/market/:id/accept  -> anyone but the seller who has the
//                                  wanted Praise, Spins and styles (in
//                                  their Inventory, not listed): both
//                                  sides swap in one transaction.
//
// Everything is checked and moved here, inside one transaction with
// the rows locked, so two players taking the same listing, or a seller
// cancelling while someone takes it, can't both succeed.

const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { requireSiteAccess } = require('../middleware/auth');
const { resolveDisplayName } = require('../lib/display-name');
const { loadSpinSettings, tierList } = require('../lib/spin-settings');
const { isStyleKey, styleLabel, allStyles } = require('../lib/inventory');
const { tierOf } = require('./inventory');

const LIMITS = { openPerSeller: 2, stylesPerSide: 6, maxPraise: 1000000, maxSpins: 1000, noteLength: 140 };

function intIn(v, max) {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

function sideView(side, settings) {
  const s = side || {};
  return {
    praise: Number(s.praise) || 0,
    spins: Number(s.spins) || 0,
    styles: (Array.isArray(s.styles) ? s.styles : []).map((key) => ({ key, label: styleLabel(key), tier: tierOf(settings, key) }))
  };
}

function listingView(r, settings, me) {
  return {
    id: String(r.id),
    seller: { id: r.seller_id, name: resolveDisplayName(r.seller_display_name, r.seller_username) },
    buyer: r.buyer_id ? { id: r.buyer_id, name: resolveDisplayName(r.buyer_display_name, r.buyer_username) } : null,
    offer: sideView(r.offer, settings),
    want: sideView(r.want, settings),
    note: r.note || '',
    status: r.status,
    createdAt: r.created_at,
    closedAt: r.closed_at,
    mine: r.seller_id === me
  };
}

const LISTING_SELECT = `
  SELECT l.*, s.username AS seller_username, s.display_name AS seller_display_name,
         b.username AS buyer_username, b.display_name AS buyer_display_name
    FROM market_listings l
    JOIN users s ON s.discord_id = l.seller_id
    LEFT JOIN users b ON b.discord_id = l.buyer_id`;

router.get('/', requireSiteAccess, async (req, res) => {
  try {
    const settings = await loadSpinSettings(pool);
    const [{ rows: open }, { rows: mine }, { rows: me }] = await Promise.all([
      pool.query(`${LISTING_SELECT} WHERE l.status = 'open' ORDER BY l.created_at DESC LIMIT 300`),
      pool.query(`${LISTING_SELECT} WHERE l.seller_id = $1 OR l.buyer_id = $1 ORDER BY (l.status = 'open') DESC, COALESCE(l.closed_at, l.created_at) DESC LIMIT 40`, [req.discordId]),
      pool.query('SELECT praise, spins FROM users WHERE discord_id = $1', [req.discordId])
    ]);
    res.json({
      listings: open.map((r) => listingView(r, settings, req.discordId)),
      mine: mine.map((r) => listingView(r, settings, req.discordId)),
      styles: allStyles().map((s) => ({ ...s, tier: tierOf(settings, s.key) })),
      tiers: tierList(),
      limits: LIMITS,
      me: { id: req.discordId, praise: (me[0] || {}).praise || 0, spins: (me[0] || {}).spins || 0 }
    });
  } catch (err) {
    console.error('[market] GET / failed:', err);
    res.status(500).json({ error: 'Could not load the Marketplace.' });
  }
});

async function tx(res, label, fn) {
  let client;
  try {
    client = await pool.connect();
  } catch (err) {
    console.error(`[market] ${label}: no DB connection:`, err);
    return res.status(500).json({ error: 'Database is unreachable.' });
  }
  try {
    await client.query('BEGIN');
    const ok = await fn(client);
    if (ok === null) await client.query('ROLLBACK');
    else await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error(`[market] ${label} failed:`, err);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong - try again.' });
  } finally {
    client.release();
  }
}

function fail(res, status, error) { res.status(status).json({ error }); return null; }

router.post('/', requireSiteAccess, (req, res) => tx(res, 'create', async (client) => {
  const body = req.body || {};
  const offer = body.offer || {};
  const want = body.want || {};
  const offerPraise = intIn(offer.praise, LIMITS.maxPraise);
  const offerSpins = intIn(offer.spins, LIMITS.maxSpins);
  const wantPraise = intIn(want.praise, LIMITS.maxPraise);
  const wantSpins = intIn(want.spins, LIMITS.maxSpins);
  if ([offerPraise, offerSpins, wantPraise, wantSpins].includes(null)) {
    return fail(res, 400, `Praise must be 0-${LIMITS.maxPraise}, Spins 0-${LIMITS.maxSpins}.`);
  }
  const itemIds = [...new Set((Array.isArray(offer.itemIds) ? offer.itemIds : []).map(String))];
  const wantStyles = (Array.isArray(want.styles) ? want.styles : []).map(String);
  if (itemIds.length > LIMITS.stylesPerSide || wantStyles.length > LIMITS.stylesPerSide) {
    return fail(res, 400, `At most ${LIMITS.stylesPerSide} styles on each side.`);
  }
  if (itemIds.some((id) => !/^\d{1,18}$/.test(id))) return fail(res, 400, 'Unknown item.');
  if (wantStyles.some((k) => !isStyleKey(k))) return fail(res, 400, 'Unknown style.');
  if (!(offerPraise || offerSpins || itemIds.length)) return fail(res, 400, 'Offer something: Praise, Spins or styles.');
  if (!(wantPraise || wantSpins || wantStyles.length)) return fail(res, 400, 'Ask for something: Praise, Spins or styles.');
  const note = String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.noteLength);

  const { rows: users } = await client.query('SELECT praise, spins FROM users WHERE discord_id = $1 FOR UPDATE', [req.discordId]);
  if (!users.length) return fail(res, 404, 'Account not found.');
  const { rows: openCount } = await client.query(`SELECT count(*)::int AS n FROM market_listings WHERE seller_id = $1 AND status = 'open'`, [req.discordId]);
  if (openCount[0].n >= LIMITS.openPerSeller) return fail(res, 409, `You can have at most ${LIMITS.openPerSeller} open listings.`);
  if (users[0].praise < offerPraise) return fail(res, 400, `Not enough Praise - you have ${users[0].praise}.`);
  if (users[0].spins < offerSpins) return fail(res, 400, `Not enough Spins - you have ${users[0].spins}.`);

  let items = [];
  if (itemIds.length) {
    ({ rows: items } = await client.query(
      'SELECT id, item_key, listing_id, gift_id FROM user_inventory WHERE discord_id = $1 AND id = ANY($2::bigint[]) FOR UPDATE',
      [req.discordId, itemIds]
    ));
    if (items.length !== itemIds.length) return fail(res, 404, 'One of those styles is no longer in your inventory.');
    if (items.some((i) => i.listing_id)) return fail(res, 409, 'One of those styles is already listed.');
    if (items.some((i) => i.gift_id)) return fail(res, 409, 'One of those styles is in a pending gift - cancel the gift first.');
  }

  const offerJson = { praise: offerPraise, spins: offerSpins, styles: items.map((i) => i.item_key) };
  const wantJson = { praise: wantPraise, spins: wantSpins, styles: wantStyles };
  const { rows: created } = await client.query(
    `INSERT INTO market_listings (seller_id, offer, want, note) VALUES ($1, $2, $3, $4) RETURNING id`,
    [req.discordId, offerJson, wantJson, note]
  );
  const listingId = created[0].id;
  if (items.length) {
    await client.query('UPDATE user_inventory SET listing_id = $1 WHERE id = ANY($2::bigint[])', [listingId, items.map((i) => i.id)]);
  }
  const { rows: bal } = await client.query(
    'UPDATE users SET praise = praise - $2, spins = spins - $3 WHERE discord_id = $1 RETURNING praise, spins',
    [req.discordId, offerPraise, offerSpins]
  );
  console.log(`[market] ${req.discordId} listed #${listingId}: ${JSON.stringify(offerJson)} for ${JSON.stringify(wantJson)}`);
  res.json({ ok: true, id: String(listingId), praise: bal[0].praise, spins: bal[0].spins });
  return true;
}));

async function lockListing(client, res, id) {
  if (!/^\d{1,18}$/.test(String(id || ''))) return fail(res, 400, 'Unknown listing.');
  const { rows } = await client.query('SELECT * FROM market_listings WHERE id = $1 FOR UPDATE', [id]);
  if (!rows.length) return fail(res, 404, 'That listing does not exist.');
  if (rows[0].status !== 'open') return fail(res, 409, rows[0].status === 'filled' ? 'Someone already took this offer.' : 'This listing was cancelled.');
  return rows[0];
}

router.post('/:id/cancel', requireSiteAccess, (req, res) => tx(res, 'cancel', async (client) => {
  const l = await lockListing(client, res, req.params.id);
  if (!l) return null;
  if (l.seller_id !== req.discordId && !req.isAdmin) return fail(res, 403, 'Only the seller can cancel this listing.');
  const offer = l.offer || {};
  await client.query('SELECT 1 FROM users WHERE discord_id = $1 FOR UPDATE', [l.seller_id]);
  await client.query('UPDATE user_inventory SET listing_id = NULL WHERE listing_id = $1', [l.id]);
  const { rows: bal } = await client.query(
    'UPDATE users SET praise = praise + $2, spins = spins + $3 WHERE discord_id = $1 RETURNING praise, spins',
    [l.seller_id, Number(offer.praise) || 0, Number(offer.spins) || 0]
  );
  await client.query(`UPDATE market_listings SET status = 'cancelled', closed_at = now() WHERE id = $1`, [l.id]);
  console.log(`[market] ${req.discordId} cancelled #${l.id}`);
  const self = l.seller_id === req.discordId;
  res.json({ ok: true, praise: self ? bal[0].praise : undefined, spins: self ? bal[0].spins : undefined });
  return true;
}));

router.post('/:id/accept', requireSiteAccess, (req, res) => tx(res, 'accept', async (client) => {
  const l = await lockListing(client, res, req.params.id);
  if (!l) return null;
  const buyer = req.discordId;
  const seller = l.seller_id;
  if (buyer === seller) return fail(res, 409, 'You can\'t take your own listing - cancel it instead.');
  // Both user rows, in a fixed order so two swaps can't deadlock.
  const { rows: users } = await client.query(
    'SELECT discord_id, praise, spins FROM users WHERE discord_id = ANY($1::text[]) ORDER BY discord_id FOR UPDATE',
    [[buyer, seller]]
  );
  const b = users.find((u) => u.discord_id === buyer);
  if (!b || !users.find((u) => u.discord_id === seller)) return fail(res, 404, 'Account not found.');
  const offer = l.offer || {};
  const want = l.want || {};
  const wantPraise = Number(want.praise) || 0;
  const wantSpins = Number(want.spins) || 0;
  if (b.praise < wantPraise) return fail(res, 400, `You need ${wantPraise} Praise - you have ${b.praise}.`);
  if (b.spins < wantSpins) return fail(res, 400, `You need ${wantSpins} Spins - you have ${b.spins}.`);

  // One free (not listed) inventory row of each wanted style.
  const wantStyles = Array.isArray(want.styles) ? want.styles : [];
  const pay = [];
  if (wantStyles.length) {
    const { rows: held } = await client.query(
      `SELECT id, item_key FROM user_inventory
        WHERE discord_id = $1 AND listing_id IS NULL AND gift_id IS NULL AND item_key = ANY($2::text[])
        ORDER BY created_at, id FOR UPDATE`,
      [buyer, wantStyles]
    );
    const used = new Set();
    for (const key of wantStyles) {
      const row = held.find((h) => h.item_key === key && !used.has(h.id));
      if (!row) return fail(res, 400, `You need ${styleLabel(key)} in your inventory (not listed).`);
      used.add(row.id);
      pay.push(row.id);
    }
  }

  // Swap: buyer's styles -> seller, held styles -> buyer.
  if (pay.length) {
    await client.query(
      `UPDATE user_inventory SET discord_id = $1, source = 'market', source_ref = $2, created_at = now() WHERE id = ANY($3::bigint[])`,
      [seller, String(l.id), pay]
    );
  }
  await client.query(
    `UPDATE user_inventory SET discord_id = $1, listing_id = NULL, source = 'market', source_ref = $2, created_at = now() WHERE listing_id = $3`,
    [buyer, String(l.id), l.id]
  );
  const { rows: bal } = await client.query(
    'UPDATE users SET praise = praise - $2 + $3, spins = spins - $4 + $5 WHERE discord_id = $1 RETURNING praise, spins',
    [buyer, wantPraise, Number(offer.praise) || 0, wantSpins, Number(offer.spins) || 0]
  );
  await client.query(
    'UPDATE users SET praise = praise + $2, spins = spins + $3 WHERE discord_id = $1',
    [seller, wantPraise, wantSpins]
  );
  await client.query(`UPDATE market_listings SET status = 'filled', buyer_id = $2, closed_at = now() WHERE id = $1`, [l.id, buyer]);
  console.log(`[market] ${buyer} took #${l.id} from ${seller}`);
  res.json({ ok: true, praise: bal[0].praise, spins: bal[0].spins });
  return true;
}));

module.exports = router;
