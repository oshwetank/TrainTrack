/* Offline copy of the whole app (about 250 KB to download). Change CACHE with every release. */
const CACHE = 'traintrack-2.1.0';
const FILES = ['./', 'index.html', 'manifest.json', 'css/app.css', 'js/app.js', 'js/config.js', 'js/engine.js', 'js/live.js', 'js/ride.js', 'js/coaches.js', 'js/store.js', 'js/ui.js', 'js/views/home.js', 'js/views/trains.js', 'js/views/train.js', 'js/views/pages.js', 'data/local.json', 'data/geo.json', 'data/outstation.json', 'fonts/anek-latin.woff2', 'fonts/anek-devanagari.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE); await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  const old = (await caches.keys()).some(k => k.startsWith('traintrack') && !k.startsWith('traintrack-2')); if (old) await self.skipWaiting();   // the 1.x app cannot ask to update, so replace it
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE && /^(traintrack|tt)/i.test(k)) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => { const c = await caches.open(CACHE), hit = await c.match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true }); return hit || fetch(e.request); })());
});
