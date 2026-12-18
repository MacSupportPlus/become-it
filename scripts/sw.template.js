// Become It offline worker. The build fills in VERSION and FILES.
const VERSION = '__VERSION__';
const CACHE = 'becomeit-' + VERSION;
const FILES = __FILES__;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('becomeit-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The page itself: try the internet first (to get updates, skipping the browser's 10-minute cache), fall back to the saved copy
// after 3 seconds or when offline. Everything else: saved copy first.
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/version.json')) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match('./', { ignoreSearch: true });
      const net = fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put('./', r.clone()); return r; });
      if (!cached) return net;
      const timeout = new Promise(res => setTimeout(() => res(cached), 3000));
      return Promise.race([net.catch(() => cached), timeout]);
    })());
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req)));
});
