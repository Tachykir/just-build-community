'use strict';
// Just Build Offline - the one address the app's windows load
// (http://127.0.0.1:<port>). It passes requests to the local Just Build
// server and, with that add-on in the app, to the local optimizer
// (/optimizer/...; optPort 0: no add-on), and makes the site work offline without changing it:
// - the page's session becomes the offline player: not logged in, but
//   Battle Simulations and the rest open (no Discord, no account);
// - what the site loads from the internet (Tesseract.js for the
//   screenshot reader from jsDelivr, Google Fonts) is served from copies
//   in the app (assets/, made by scripts/prepare.js);
// - offline.css / offline.js go into the page: they hide everything that
//   needs the internet or an account (Community Builds, Leaderboard,
//   chat, Raid, shop, spins...) and add the add-on's Optimizer tab.

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TYPES = { '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.gz': 'application/gzip', '.woff2': 'font/woff2', '.json': 'application/json', '.html': 'text/html; charset=utf-8' };

// The session the page gets (see public/js/00-session.js): nobody is
// logged in, every local feature is open.
const OFFLINE_SESSION = { loggedIn: false, offline: true, hasAccess: true, hasBattleSims: true, hasBloodweb: true, isAdmin: false, cosmetics: [] };

// secret: the local server's session key - every request to it goes as
// the offline player (backend.js), with no cookie in the window.
function startProxy({ port, jbPort, optPort, assetsDir, secret }) {
  const origin = `http://127.0.0.1:${port}`;
  const jwt = require('jsonwebtoken');
  const offlineCookie = secret ? `jb_session=${jwt.sign({ discordId: 'offline' }, secret, { expiresIn: '3650d' })}` : '';
  const rewrite = (text) => text
    .split('https://cdn.jsdelivr.net/npm/').join(`${origin}/offline/npm/`)
    .split('https://fonts.googleapis.com/css2').join(`${origin}/offline/fonts/css2`)
    .replace(/<link[^>]+rel="preconnect"[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/g, '');

  const sendFile = (res, file) => {
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('Not in this app.'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=86400' });
      res.end(buf);
    });
  };

  // /offline/npm/<package>@<version>/<file> - copies of the CDN files.
  // Text files get the same address rewriting as the site (tesseract.min.js
  // names its worker and core on jsDelivr).
  const serveNpm = (req, res, rest) => {
    const m = /^((?:@[^/]+\/)?[^/@]+)(?:@[^/]+)?\/(.+)$/.exec(rest);
    if (!m) { res.writeHead(404); return res.end(); }
    const file = path.join(assetsDir, 'npm', m[1], decodeURIComponent(m[2]).replace(/\.\.+/g, ''));
    if (/\.(js|css|html)$/.test(file)) {
      return fs.readFile(file, 'utf8', (err, txt) => {
        if (err) { res.writeHead(404); return res.end('Not in this app.'); }
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'max-age=86400' });
        res.end(rewrite(txt));
      });
    }
    sendFile(res, file);
  };

  // /offline/fonts/css2?<query> - the Google Fonts stylesheet of that
  // query (saved by prepare.js under its hash), its font files beside it.
  const serveFonts = (req, res, url) => {
    if (url.pathname === '/offline/fonts/css2') {
      const h = crypto.createHash('sha1').update(decodeURIComponent(url.search.slice(1))).digest('hex').slice(0, 16);
      return sendFile(res, path.join(assetsDir, 'fonts', h + '.css'));
    }
    sendFile(res, path.join(assetsDir, 'fonts', 'files', path.basename(url.pathname)));
  };

  const forward = (req, res, target, pathOut, touch, asPlayer) => {
    const headers = Object.assign({}, req.headers, { host: `127.0.0.1:${target}` });
    if (asPlayer && offlineCookie) headers.cookie = [String(req.headers.cookie || '').replace(/(^|;\s*)jb_session=[^;]*/g, ''), offlineCookie].filter(Boolean).join('; ');
    delete headers['accept-encoding']; // (plain text, so it can be rewritten)
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: pathOut, headers }, (r) => {
      const type = String(r.headers['content-type'] || '');
      const out = Object.assign({}, r.headers);
      if (r.headers.location) out.location = String(r.headers.location).replace(`http://127.0.0.1:${target}`, origin);
      if (!touch || !/text\/html|javascript|text\/css/.test(type)) { res.writeHead(r.statusCode, out); return r.pipe(res); }
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => {
        let body = rewrite(Buffer.concat(chunks).toString('utf8'));
        if (/text\/html/.test(type)) body = touch(body);
        delete out['content-length'];
        out['content-length'] = Buffer.byteLength(body);
        res.writeHead(r.statusCode, out);
        res.end(body);
      });
    });
    up.on('error', (e) => { res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end(`Starting up, try again in a moment (${e.code || e.message}).`); });
    req.pipe(up);
  };

  // The page: the offline session, offline.css / offline.js.
  const touchPage = (html) => html
    .replace(/data-session="([^"]*)"/, (all, enc) => {
      let s = {};
      try { s = JSON.parse(decodeURIComponent(enc)); } catch (e) { /* none */ }
      return `data-session="${encodeURIComponent(JSON.stringify(Object.assign(s, OFFLINE_SESSION)))}"`;
    })
    .replace('</head>', `<link rel="stylesheet" href="/offline/offline.css"></head>`)
    .replace('</body>', `<script src="/offline/offline.js"${optPort ? ' data-optimizer="1"' : ''}></script></body>`);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, origin);
    if (url.pathname.startsWith('/offline/npm/')) return serveNpm(req, res, url.pathname.slice('/offline/npm/'.length));
    if (url.pathname.startsWith('/offline/fonts/')) return serveFonts(req, res, url);
    if (url.pathname === '/offline/offline.css' || url.pathname === '/offline/offline.js') return sendFile(res, path.join(__dirname, path.basename(url.pathname)));
    if (!optPort && /^\/optimizer(\/|$)/.test(url.pathname)) { res.writeHead(302, { location: '/' }); return res.end(); }
    if (url.pathname === '/optimizer') { res.writeHead(302, { location: '/optimizer/' }); return res.end(); }
    if (url.pathname.startsWith('/optimizer/')) return forward(req, res, optPort, req.url.slice('/optimizer'.length), (h) => h);
    // Raid pages need the internet (Discord): back to the app.
    if (/^\/raid(\/|$)/i.test(url.pathname)) { res.writeHead(302, { location: '/' }); return res.end(); }
    forward(req, res, jbPort, req.url, touchPage, true);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { startProxy };
