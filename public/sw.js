// Keeps the app opening without a connection: the app's own files are cached after the first visit.
const CACHE = 'garage-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  // Network first, so a new version shows up straight away; the cache is the fallback when offline.
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone()
    caches.open(CACHE).then((c) => c.put(e.request, copy))
    return res
  }).catch(() => caches.match(e.request).then((hit) => hit || caches.match('./'))))
})
