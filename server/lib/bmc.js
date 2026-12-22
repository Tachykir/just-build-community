// server/lib/bmc.js
//
// "Buy me a coffee" in the menu (views/partials/side-drawer.html) with the
// live total raised and a progress bar to a goal.
//
// - Admin Panel -> Site -> Buy me a coffee: on/off, the page name, the goal
//   for the progress bar and the amount raised before the webhook was set
//   up (site_settings keys 'bmcEnabled', 'bmcUsername', 'bmcGoal',
//   'bmcBaseAmount', 'bmcMonthly', and 'bmcNote': a short line shown under
//   the button). Off by default.
// - "Reset every month": the total counts only this month's payments (from
//   the 1st, UTC) and the base amount is left out.
// - The total comes from the buymeacoffee.com webhook (Integrations ->
//   Webhook) at POST /api/bmc/webhook: every signed payment is kept in
//   bmc_payments, a refund takes it out again. Total = base amount + the
//   payments. Only signed webhooks are counted, so BMC_WEBHOOK_SECRET (the
//   webhook's secret) must be set - without it anyone could post a fake
//   payment.
// - BMC_ACCESS_TOKEN (env, optional): a Developer API token, if the account
//   has one. Then the supporters list is read from the API every REFRESH_MS
//   instead (BMC_API_URL overrides the endpoint, for tests).
// - Open pages ask GET /api/bmc every minute (public/js/23-side-drawer.js).

const crypto = require('crypto');

const API = 'https://developers.buymeacoffee.com/api/v1/supporters';
const REFRESH_MS = 5 * 60 * 1000;
const MAX_PAGES = 50;
const ENABLED_KEY = 'bmcEnabled';
const USERNAME_KEY = 'bmcUsername';
const GOAL_KEY = 'bmcGoal';
const BASE_KEY = 'bmcBaseAmount';
const MONTHLY_KEY = 'bmcMonthly';
const NOTE_KEY = 'bmcNote';
const MAX_NOTE = 140;
const cleanNote = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE);
const MAX_GOAL = 1000000;
const USERNAME_RE = /^[A-Za-z0-9_.-]{1,60}$/;

let pool = null;
let enabled = false;
let username = '';
let goal = 0; // 0 = no progress bar
let baseAmount = 0;
let monthly = false;
let note = '';
const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
// { supporters, coffees, amount, currency, payments, fetchedAt, error, source }
let stats = { supporters: null, coffees: null, amount: null, currency: null, payments: 0, fetchedAt: null, error: null, source: null };
// The last webhook call, for the Admin Panel status.
let lastWebhook = null;
let timer = null;
let inFlight = null;

const token = () => String(process.env.BMC_ACCESS_TOKEN || '').trim();
const webhookSecret = () => String(process.env.BMC_WEBHOOK_SECRET || '').trim();

function cleanMoney(v, max = MAX_GOAL) {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0;
}
const cleanGoal = (v) => cleanMoney(v);

async function loadSettings(p) {
  pool = p;
  try {
    const { rows } = await pool.query('SELECT key, value FROM site_settings WHERE key = ANY($1)', [[ENABLED_KEY, USERNAME_KEY, GOAL_KEY, BASE_KEY, MONTHLY_KEY, NOTE_KEY]]);
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    enabled = map[ENABLED_KEY] === 'true';
    username = USERNAME_RE.test(map[USERNAME_KEY] || '') ? map[USERNAME_KEY] : '';
    goal = cleanGoal(map[GOAL_KEY]);
    baseAmount = cleanMoney(map[BASE_KEY]);
    monthly = map[MONTHLY_KEY] === 'true';
    note = cleanNote(map[NOTE_KEY]);
  } catch (err) {
    console.error('[bmc] load failed:', err.message);
  }
  schedule();
}

async function saveSettings(p, next) {
  pool = p;
  const put = (key, value) => pool.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`, [key, value]);
  await put(ENABLED_KEY, next.enabled ? 'true' : 'false');
  await put(USERNAME_KEY, next.username);
  await put(GOAL_KEY, String(cleanGoal(next.goal)));
  await put(BASE_KEY, String(cleanMoney(next.baseAmount)));
  await put(MONTHLY_KEY, next.monthly ? 'true' : 'false');
  await put(NOTE_KEY, cleanNote(next.note));
  enabled = !!next.enabled;
  username = next.username;
  goal = cleanGoal(next.goal);
  baseAmount = cleanMoney(next.baseAmount);
  monthly = !!next.monthly;
  note = cleanNote(next.note);
  schedule();
  await refresh().catch(() => {});
}

// ---- Developer API (only with BMC_ACCESS_TOKEN) ----
// Supporters = one-time supporters on the page; coffees = their coffees;
// amount = coffees x the coffee price of each support. Refunds left out.
async function fetchApiStats() {
  let supporters = 0;
  let coffees = 0;
  let amount = 0;
  let currency = null;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetch(`${process.env.BMC_API_URL || API}?page=${page}`, { headers: { Authorization: `Bearer ${token()}`, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`buymeacoffee.com answered ${res.status}`);
    const body = await res.json();
    const data = Array.isArray(body.data) ? body.data : [];
    if (page === 1 && Number.isFinite(Number(body.total))) supporters = Number(body.total);
    for (const s of data) {
      if (s.is_refunded) continue;
      if (monthly && s.support_created_on && new Date(s.support_created_on) < monthStart()) continue;
      const n = Number(s.support_coffees) || 0;
      coffees += n;
      amount += n * (Number.parseFloat(s.support_coffee_price) || 0);
      if (!currency && s.support_currency) currency = String(s.support_currency).toUpperCase();
    }
    if (!body.last_page || page >= Number(body.last_page) || !data.length) break;
  }
  if (monthly) supporters = null; // the API total covers every month
  return { supporters, coffees, amount, currency: currency || 'USD', payments: supporters, source: 'api' };
}

// ---- Webhook payments ----
async function fetchDbStats() {
  if (!pool) return { supporters: 0, coffees: 0, amount: 0, currency: 'USD', payments: 0, source: 'webhook' };
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(amount), 0) AS amount, COALESCE(SUM(coffees), 0) AS coffees, COUNT(*) AS payments,
            COUNT(DISTINCT COALESCE(supporter, id)) AS supporters,
            (SELECT currency FROM bmc_payments WHERE currency IS NOT NULL ORDER BY received_at DESC LIMIT 1) AS currency
       FROM bmc_payments WHERE NOT refunded AND ($1::timestamptz IS NULL OR received_at >= $1)`,
    [monthly ? monthStart().toISOString() : null]);
  const r = rows[0] || {};
  return {
    supporters: Number(r.supporters) || 0,
    coffees: Number(r.coffees) || 0,
    amount: Number(r.amount) || 0,
    currency: r.currency || 'USD',
    payments: Number(r.payments) || 0,
    source: 'webhook'
  };
}

function refresh() {
  if (inFlight) return inFlight;
  inFlight = (token() ? fetchApiStats() : fetchDbStats())
    .then((s) => {
      stats = { ...s, amount: Math.round((s.amount + (monthly ? 0 : baseAmount)) * 100) / 100, month: monthly ? monthStart().toISOString().slice(0, 7) : null, fetchedAt: new Date().toISOString(), error: null };
      return stats;
    })
    .catch((err) => {
      console.error('[bmc] refresh failed:', err.message);
      stats = { ...stats, error: err.message };
      return stats;
    })
    .finally(() => { inFlight = null; });
  return inFlight;
}

function schedule() {
  if (timer) clearInterval(timer);
  timer = null;
  if (!enabled) return;
  refresh();
  // The webhook path is refreshed on every payment; the API is polled, and
  // so is a monthly total (it has to drop back to 0 on the 1st).
  if (token() || monthly) {
    timer = setInterval(refresh, REFRESH_MS);
    timer.unref?.();
  }
}

function verifyWebhook(rawBody, signature) {
  const secret = webhookSecret();
  if (!secret || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature).trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const num = (v) => {
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const truthy = (v) => v === true || v === 'true' || v === 1 || v === '1';

// One webhook call: { type, data: { id, amount, currency, coffee_count,
// coffee_price, supporter_id, refunded, ... } }. Read defensively - only
// new payments count (donation / recurring donation / membership / extra
// events named *.created, *.started, *.completed or *.purchased), and a
// *.refunded event takes one out again.
async function recordWebhook(rawBody) {
  let body;
  try { body = JSON.parse(rawBody.toString('utf8')); } catch (e) { throw Object.assign(new Error('Body is not JSON.'), { status: 400 }); }
  const type = String(body.type || body.event || '').toLowerCase();
  const data = body.data && typeof body.data === 'object' ? body.data : body;
  const kind = type.split('.')[0] || 'unknown';
  lastWebhook = { type: type || 'unknown', at: new Date().toISOString(), counted: false };
  const refundEvent = /refund/.test(type);
  if (!/^(donation|recurring_donation|coffee|support|membership|extra|extra_purchase)$/.test(kind)) return lastWebhook;
  if (!refundEvent && type.includes('.') && !/\.(created|started|completed|purchased|succeeded)$/.test(type)) return lastWebhook;
  const id = String(data.id ?? data.transaction_id ?? body.event_id ?? '').slice(0, 120);
  if (!id) return lastWebhook;
  const refunded = refundEvent || truthy(data.refunded) || truthy(data.is_refunded);
  if (refunded) {
    await pool.query('UPDATE bmc_payments SET refunded = true WHERE id = $1', [`${kind}:${id}`]);
  } else {
    const coffees = Math.max(0, Math.round(num(data.coffee_count ?? data.support_coffees ?? data.coffees) || 0));
    let amount = num(data.amount ?? data.support_amount);
    if (amount == null) amount = coffees * (num(data.coffee_price ?? data.support_coffee_price) || 0);
    if (amount == null || amount < 0) amount = 0;
    const currency = String(data.currency ?? data.support_currency ?? '').toUpperCase().slice(0, 8) || null;
    const supporter = data.supporter_id != null ? String(data.supporter_id).slice(0, 120) : null;
    await pool.query(
      `INSERT INTO bmc_payments (id, kind, amount, currency, coffees, supporter) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [`${kind}:${id}`, kind, Math.round(amount * 100) / 100, currency, coffees, supporter]);
    lastWebhook.amount = Math.round(amount * 100) / 100;
    lastWebhook.currency = currency;
  }
  lastWebhook.counted = true;
  lastWebhook.refund = refunded;
  await refresh();
  return lastWebhook;
}

// The buymeacoffee.com button image for the menu ("Support Just Build ⚡️").
function buttonImage() {
  const q = new URLSearchParams({
    text: 'Support Just Build', emoji: '\u26A1\uFE0F', slug: username,
    button_colour: 'f3f1f1', font_colour: '000000', font_family: 'Arial',
    outline_colour: '000000', coffee_colour: 'FFDD00'
  });
  return `https://img.buymeacoffee.com/button-api/?${q.toString()}`;
}

// What the menu shows.
function publicInfo() {
  if (!enabled || !username) return { enabled: false };
  return {
    enabled: true,
    url: `https://buymeacoffee.com/${encodeURIComponent(username)}`,
    buttonImage: buttonImage(),
    supporters: stats.supporters,
    coffees: stats.coffees,
    amount: stats.amount,
    currency: stats.currency,
    goal: goal || null,
    month: monthly ? stats.month : null,
    note: note || null
  };
}

function adminInfo() {
  return {
    enabled, username, goal: goal || null, baseAmount: baseAmount || null, monthly, note,
    tokenSet: !!token(), webhookSecretSet: !!webhookSecret(), lastWebhook, ...stats
  };
}

module.exports = { MAX_NOTE, cleanGoal, cleanMoney, loadSettings, saveSettings, refresh, recordWebhook, publicInfo, adminInfo, verifyWebhook, USERNAME_RE };
