// server/lib/minify-assets.js
//
// Serves /js, /js-admin and /css minified: comments stripped, local
// names shortened. The files in public/ stay as they are (readable,
// commented) - only what the browser receives changes. Minified once
// at startup, held in memory, and sent with an ETag so a browser that
// already has a file gets a 304.
//
// Safety:
//   - The scripts are classic <script>s sharing one global scope, so
//     top-level names (functions one file defines and another calls)
//     must survive. esbuild keeps top-level names when no module
//     format is given, which is how it is called here.
//   - Anything that fails - esbuild missing, a file that won't parse -
//     is logged and that file is simply not in the cache: the request
//     falls through to express.static and the original file is sent.
//   - JUSTBUILD_MINIFY=0 turns it off entirely (e.g. to debug with
//     readable stack traces). When on, edits to public/ need a server
//     restart to show, since the cache is built once.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TYPES = {
  '.js': { loader: 'js', mime: 'application/javascript; charset=utf-8' },
  '.css': { loader: 'css', mime: 'text/css; charset=utf-8' }
};

let stopScheduled = false;

function loadEsbuild() {
  try {
    return require('esbuild');
  } catch (err) {
    console.warn('[minify] esbuild not available, serving original assets:', err.message);
    return null;
  }
}

// dir -> Map(fileName -> { body, etag, mime })
function buildCache(dir, esbuild) {
  const cache = new Map();
  let before = 0;
  let after = 0;
  for (const name of fs.readdirSync(dir)) {
    const type = TYPES[path.extname(name)];
    if (!type) continue;
    const src = fs.readFileSync(path.join(dir, name), 'utf8');
    try {
      const { code } = esbuild.transformSync(src, {
        loader: type.loader,
        minify: true,
        legalComments: 'none',
        charset: 'utf8'
      });
      const body = Buffer.from(code, 'utf8');
      const etag = '"' + crypto.createHash('sha1').update(body).digest('base64').slice(0, 27) + '"';
      cache.set(name, { body, etag, mime: type.mime });
      before += Buffer.byteLength(src, 'utf8');
      after += body.length;
    } catch (err) {
      console.warn(`[minify] ${name} left unminified:`, err.message.split('\n')[0]);
    }
  }
  return { cache, before, after };
}

// Express middleware for one directory. Only plain file names are
// looked up, so a path like /js/../x can never reach outside the cache.
function serveMinified(dir) {
  if (process.env.JUSTBUILD_MINIFY === '0') return (req, res, next) => next();
  const esbuild = loadEsbuild();
  if (!esbuild) return (req, res, next) => next();

  let built;
  try {
    built = buildCache(dir, esbuild);
  } catch (err) {
    console.warn(`[minify] ${dir} not minified:`, err.message);
    return (req, res, next) => next();
  }
  const { cache, before, after } = built;
  // esbuild keeps a helper process (~25 MB) alive after transformSync.
  // Every directory is minified synchronously at startup, so once this
  // tick is over it isn't needed again (a later call would restart it).
  if (!stopScheduled && typeof esbuild.stop === 'function') {
    stopScheduled = true;
    setImmediate(() => { try { esbuild.stop(); } catch (e) { /* already gone */ } });
  }
  console.log(`[minify] ${path.basename(dir)}: ${cache.size} files, ${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB`);

  return (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const name = req.path.replace(/^\//, '');
    const entry = !name.includes('/') && cache.get(name);
    if (!entry) return next();

    res.setHeader('Content-Type', entry.mime);
    res.setHeader('ETag', entry.etag);
    // Same policy express.static uses by default: always revalidate,
    // so a deploy is picked up immediately; unchanged files cost a 304.
    res.setHeader('Cache-Control', 'public, max-age=0');
    if (req.headers['if-none-match'] === entry.etag) {
      return res.status(304).end();
    }
    res.setHeader('Content-Length', entry.body.length);
    if (req.method === 'HEAD') return res.end();
    res.end(entry.body);
  };
}

module.exports = { serveMinified };
