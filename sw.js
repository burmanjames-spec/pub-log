// Pub log offline helper: keeps a copy of the app on the phone so it opens with no signal.
// Visits themselves are handled by the app (they wait on the phone and send when there's signal).
const CACHE = 'publog-v1';
const CORE = ['./', './index.html', './apple-touch-icon.png'];
const LIBS = /^(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function remember(req, res) {
  if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
  return res;
}

// The app's own files: use the latest from GitHub when there's signal, the saved copy when there isn't
// (or when signal is so weak that GitHub takes more than 4 seconds).
function networkFirst(req) {
  return new Promise(resolve => {
    let done = false;
    const fallback = () => caches.match(req, { ignoreSearch: true })
      .then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : null));
    const timer = setTimeout(() => fallback().then(r => { if (r && !done) { done = true; resolve(r); } }), 4000);
    fetch(req).then(res => {
      clearTimeout(timer); remember(req, res);
      if (!done) { done = true; resolve(res); }
    }).catch(() => {
      clearTimeout(timer);
      fallback().then(r => { if (!done) { done = true; resolve(r || Response.error()); } });
    });
  });
}

// Map and font libraries never change at a given address, so the saved copy is used first.
function cacheFirst(req) {
  return caches.match(req).then(r => r || fetch(req).then(res => remember(req, res)));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(networkFirst(req));
  else if (LIBS.test(url.hostname)) e.respondWith(cacheFirst(req));
  // Everything else (the Google Sheet, map tiles, weather) goes straight to the network.
});
