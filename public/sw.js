// Just Build service worker (served at /sw.js by server/index.js, which
// fills in the version below - see server/lib/app-version.js).
//
// Strategy: NETWORK FIRST for everything. The app is live data (builds,
// chat, votes), so an old copy is never preferred while the network
// works; the cache is only a fallback so the installed app still opens
// offline. Each version has its own cache and deletes the older ones.
//
// Updating: a new app version is a new /sw.js. It installs, takes over
// at once (skipWaiting + clients.claim), and public/js/36-pwa.js reloads
// the open app so it runs the new files.
const VERSION = '__APP_VERSION__';
const CACHE = 'jb-' + VERSION;
// Opened once while installing, so a first offline start has a shell.
const PRECACHE = ['/', '/icons/app/icon-192.png', '/manifest.webmanifest'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(PRECACHE))
      .catch(() => { /* offline shell is a nice-to-have */ })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('jb-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Only same-origin GETs of the app itself. The API, the chat socket,
// the admin scripts and other sites always go straight to the network.
function cacheable(url){
  if(url.origin !== self.location.origin) return false;
  if(url.pathname.startsWith('/api/') || url.pathname.startsWith('/js-admin/')) return false;
  if(url.pathname === '/sw.js') return false;
  return url.pathname === '/' || /^\/(js|css|icons|images|fonts)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest';
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  const isPage = req.mode === 'navigate';
  if(!isPage && !cacheable(url)) return;

  event.respondWith(
    fetch(req).then(res => {
      if(res.ok && (isPage ? url.pathname === '/' : true)){
        const copy = res.clone();
        caches.open(CACHE).then(cache => cache.put(isPage ? '/' : req, copy)).catch(() => {});
      }
      return res;
    }).catch(() =>
      caches.match(isPage ? '/' : req).then(hit => hit || (isPage
        ? new Response('<!doctype html><meta name="viewport" content="width=device-width"><title>Just Build</title><body style="background:#0a0a0a;color:#f4c430;font-family:monospace;display:grid;place-items:center;height:100vh;margin:0;text-align:center"><p>You are offline.<br>Just Build needs a connection.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
        : Response.error()))
    )
  );
});

// The page can ask which version this worker is (36-pwa.js).
self.addEventListener('message', event => {
  if(event.data === 'version' && event.source) event.source.postMessage({ type: 'version', version: VERSION });
});
