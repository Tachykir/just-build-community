'use strict';
// Just Build Offline - the Just Build server with its database, in one
// child process of the app (run with ELECTRON_RUN_AS_NODE).
//
// The site's own server (server/index.js) runs unchanged; its Postgres is
// PGlite (Postgres compiled to WebAssembly, no install) behind a local
// socket, its data in the app's user folder. Nobody logs in: the window
// reaches it through proxy.js, which sends every request as the offline
// player - a user row made here with every local feature open (Battle
// Simulations in full, Bloodweb), while the page itself is told nobody is
// logged in, so the online parts stay hidden.
//
// argv: <dataDir> <dbPort> <jbPort> <jwtSecret>

const path = require('path');

const OFFLINE_ID = 'offline'; // (proxy.js signs its session)

const [dataDir, dbPort, jbPort, secret] = process.argv.slice(2);

(async () => {
  const { PGlite } = require('@electric-sql/pglite');
  const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');
  require('fs').mkdirSync(dataDir, { recursive: true });
  const db = await PGlite.create({ dataDir: path.join(dataDir, 'db') });
  // (several connections queue on the one database - the server's pg
  // pool opens up to ten)
  const sock = new PGLiteSocketServer({ db, port: Number(dbPort), host: '127.0.0.1', maxConnections: 20 });
  await sock.start();
  Object.assign(process.env, {
    DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${dbPort}/postgres`,
    PORT: String(jbPort),
    JWT_SECRET: secret,
    // the battle simulator starts its engine at boot instead of on the
    // first fight (the first Battle Simulation is then not slow)
    BATTLE_SIM_WARMUP: '1',
  });
  require(path.join(__dirname, 'server', 'index.js'));
  // The offline player, once the server has made its tables.
  for (let i = 0; i < 240; i++) {
    try {
      await db.query(`INSERT INTO users (discord_id, username, has_access, has_bloodweb, has_battle_sims) VALUES ($1, 'Offline player', true, true, true)
        ON CONFLICT (discord_id) DO UPDATE SET has_access = true, has_bloodweb = true, has_battle_sims = true`, [OFFLINE_ID]);
      break;
    } catch (e) { await new Promise((r) => setTimeout(r, 500)); }
  }
  if (process.send) process.send({ db: 'ready' });
})().catch((e) => {
  console.error('[backend] could not start:', e);
  process.exit(1);
});
