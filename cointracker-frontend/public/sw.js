// Cache only the fallback and app icons. Expense data always comes from the server.
const cacheName = 'cointracker-offline-v1'
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(['/offline.html', '/offline.css', '/icon-192.png', '/icon-512.png']))
    .then(() => self.skipWaiting()))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('cointracker-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', event => {
  const req = event.request
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || req.method !== 'GET') return
  if (['/offline.css','/icon-192.png','/icon-512.png'].includes(url.pathname)) {
    event.respondWith(caches.match(req).then(cached => cached || fetch(req)))
  } else if (req.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')))
  }
})
