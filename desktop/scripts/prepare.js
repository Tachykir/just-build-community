'use strict';
// Builds desktop/build/app - the folder Electron runs and electron-builder
// packs:
//   main.js, backend.js, proxy.js, offline.css/js, splash.html  (desktop/)
//   server/, public/, views/                                    (the repo)
//   tools/optimizer/  the Build Optimizer add-on, if it is there
//   node_modules/  the site's dependencies + PGlite
//   assets/npm/    Tesseract.js, its core and English data (jsDelivr copies)
//   assets/fonts/  the Google Fonts stylesheets the site uses (latin only)
//
//   node scripts/prepare.js --native   dependencies for this computer
//   node scripts/prepare.js --win      dependencies for Windows x64 (the
//                                      installer; native parts: esbuild,
//                                      resvg)
// Needs the internet once (npm, Google Fonts); the app itself does not.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const DESK = path.join(__dirname, '..');
const REPO = path.join(DESK, '..');
const OUT = path.join(DESK, 'build', 'app');
const win = process.argv.includes('--win');

const copy = (from, to, skip) => fs.cpSync(from, to, { recursive: true, filter: (src) => !(skip && skip.test(src)) });
const sh = (cmd, cwd) => { console.log(`$ ${cmd}`); execSync(cmd, { cwd, stdio: 'inherit' }); };

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of ['main.js', 'backend.js', 'proxy.js', 'offline.css', 'offline.js', 'splash.html']) fs.copyFileSync(path.join(DESK, f), path.join(OUT, f));
for (const d of ['server', 'public', 'views']) copy(path.join(REPO, d), path.join(OUT, d));
const OPTIMIZER = path.join(REPO, 'tools', 'optimizer');
const hasOptimizer = fs.existsSync(path.join(OPTIMIZER, 'server.js'));
console.log(hasOptimizer ? 'With the Build Optimizer add-on (tools/optimizer).' : 'Without the Build Optimizer add-on (no tools/optimizer).');
if (hasOptimizer) copy(OPTIMIZER, path.join(OUT, 'tools', 'optimizer'), /[\\/]optimizer[\\/]results([\\/]|$)|start-optimizer\.bat$/);

// ---- dependencies ----
const root = require(path.join(REPO, 'package.json'));
const desk = require(path.join(DESK, 'package.json'));
const PGLITE = { '@electric-sql/pglite': '0.5.11', '@electric-sql/pglite-socket': '0.2.14' };
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify({
  name: desk.name, productName: desk.productName, version: desk.version, description: desk.description, main: 'main.js', private: true,
  dependencies: Object.assign({}, root.dependencies, PGLITE),
}, null, 2));
sh(`npm install --omit=dev --no-audit --no-fund${win ? ' --os=win32 --cpu=x64 --ignore-scripts' : ''}`, OUT);

// ---- jsDelivr copies: Tesseract.js (as the site names it), its core,
// the English data ----
const TESS = path.join(DESK, 'build', 'cdn');
fs.rmSync(TESS, { recursive: true, force: true });
fs.mkdirSync(TESS, { recursive: true });
fs.writeFileSync(path.join(TESS, 'package.json'), '{"private":true}');
const tessMin = () => fs.readFileSync(path.join(TESS, 'node_modules', 'tesseract.js', 'dist', 'tesseract.min.js'), 'utf8');
sh('npm install --no-audit --no-fund --ignore-scripts tesseract.js@5.1.1 @tesseract.js-data/eng@1.0.0', TESS);
// The core version tesseract.min.js asks jsDelivr for.
const coreVer = (/tesseract\.js-core@v?([0-9.]+)/.exec(tessMin()) || [])[1] || '5.1.1';
sh(`npm install --no-audit --no-fund --ignore-scripts tesseract.js-core@${coreVer}`, TESS);
const NPM = path.join(OUT, 'assets', 'npm');
copy(path.join(TESS, 'node_modules', 'tesseract.js', 'dist'), path.join(NPM, 'tesseract.js', 'dist'));
copy(path.join(TESS, 'node_modules', 'tesseract.js-core'), path.join(NPM, 'tesseract.js-core'), /[\\/]tesseract\.js-core[\\/](src|node_modules)([\\/]|$)/);
copy(path.join(TESS, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int'), path.join(NPM, '@tesseract.js-data', 'eng', '4.0.0_best_int'));
console.log(`Tesseract.js 5.1.1, core ${coreVer}, English data copied`);

// ---- Google Fonts (latin and latin-ext faces only: the rest - Cyrillic,
// Greek, Japanese ranges - would be tens of MB the site does not need) ----
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const FONTS = path.join(OUT, 'assets', 'fonts');
fs.mkdirSync(path.join(FONTS, 'files'), { recursive: true });
const queries = new Set();
const scan = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'assets') scan(p); continue; }
    if (!/\.(ejs|html|js|css)$/.test(e.name)) continue;
    const t = fs.readFileSync(p, 'utf8');
    for (const m of t.matchAll(/fonts\.googleapis\.com\/css2\?([^"'`\s)]+)/g)) queries.add(m[1].replace(/&amp;/g, '&'));
  }
};
for (const d of ['public', 'views', 'tools', 'server']) if (fs.existsSync(path.join(OUT, d))) scan(path.join(OUT, d));

(async () => {
  let files = 0, bytes = 0;
  for (const q of queries) {
    const res = await fetch(`https://fonts.googleapis.com/css2?${q}`, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`Google Fonts ${res.status} for ${q.slice(0, 80)}`);
    const css = await res.text();
    // Blocks come as "/* subset */\n@font-face {...}".
    // Each @font-face with the subset comment right before it; faces with
    // none (the numbered Japanese ranges) or another subset are left out.
    const blocks = [...css.matchAll(/(\/\*[^*]*\*\/\s*)?@font-face\s*\{[^}]*\}\s*/g)].map((m) => m[0]).filter((b) => /^\/\*\s*(latin|latin-ext)\s*\*\//.test(b));
    const out = [];
    for (const b of blocks) {
      let block = b;
      for (const m of b.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)) {
        const name = crypto.createHash('sha1').update(m[1]).digest('hex').slice(0, 20) + path.extname(new URL(m[1]).pathname);
        const file = path.join(FONTS, 'files', name);
        if (!fs.existsSync(file)) {
          const r = await fetch(m[1]);
          if (!r.ok) throw new Error(`font ${r.status}: ${m[1]}`);
          const buf = Buffer.from(await r.arrayBuffer());
          fs.writeFileSync(file, buf);
          files++; bytes += buf.length;
        }
        block = block.split(m[1]).join(`/offline/fonts/files/${name}`);
      }
      out.push(block);
    }
    const h = crypto.createHash('sha1').update(q).digest('hex').slice(0, 16);
    fs.writeFileSync(path.join(FONTS, h + '.css'), out.join(''));
  }
  console.log(`Fonts: ${queries.size} stylesheet(s), ${files} font files, ${(bytes / 1048576).toFixed(1)} MB`);
  console.log(`Ready: ${OUT}`);
})().catch((e) => { console.error(e); process.exit(1); });
