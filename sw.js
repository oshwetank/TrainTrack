/* Offline copy of the whole app (about 560 KB to download; other cities and the rest of India are kept when first used). Sounds are kept when first heard. Change CACHE with every release. */
const CACHE = 'traintrack-7.0.0';
const FILES = ['./', 'index.html', 'manifest.json', 'privacy.html', 'terms.html', 'css/app.css', 'js/app.js', 'js/config.js', 'js/engine.js', 'js/live.js', 'js/ride.js', 'js/coaches.js', 'js/marker.js', 'js/share.js', 'js/where.js', 'js/store.js', 'js/people.js', 'js/cities.js', 'js/platforms.js', 'js/fares.js', 'js/plan.js', 'js/netmap.js', 'js/ui.js', 'js/mark.js', 'js/approach.js', 'js/views/home.js', 'js/views/trains.js', 'js/views/train.js', 'js/views/pages.js', 'js/views/out.js', 'js/views/door.js', 'js/views/tickets.js', 'js/views/all.js', 'js/views/change.js', 'js/views/platform.js', 'js/views/map.js', 'js/views/welcome.js', 'js/views/join.js', 'js/world/sky.js', 'js/world/art.js', 'js/world/styles.js', 'js/world/heroes.js', 'js/world/scene.js', 'js/world/places.js', 'js/world/window.js', 'js/world/sound.js', 'data/local.json', 'data/geo.json', 'data/outstation.json', 'data/ferry.json', 'data/plans.json', 'data/buses.json', 'fonts/wordmark.woff2', 'fonts/anek-latin.woff2', 'fonts/anek-devanagari.woff2', 'fonts/yatra-one.woff2', 'fonts/horn.woff2', 'fonts/shippori-mincho.woff2', 'fonts/bangers.woff2', 'fonts/staatliches.woff2', 'fonts/marquee.woff2', 'fonts/righteous.woff2', 'fonts/rozha-one.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];
const EXTRA = /\/data\/(india|city\/[a-z]+)\.json$/;
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE); await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  // files fetched only by those who need them: whoever has one keeps it, in its new version
  for (const k of await caches.keys()) if (k !== CACHE && /^traintrack-/.test(k)) for (const r of await (await caches.open(k)).keys()) if (EXTRA.test(new URL(r.url).pathname)) await c.add(new Request(r.url, { cache: 'reload' })).catch(() => {});
  const old = (await caches.keys()).some(k => k.startsWith('traintrack') && !/^traintrack-[2-9]/.test(k)); if (old) await self.skipWaiting();   // the 1.x app cannot ask to update, so replace it
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE && /^(traintrack|tt)/i.test(k)) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.origin === location.origin && e.data === 'go') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => { const c = await caches.open(CACHE), hit = await c.match(e.request.mode === 'navigate' && !/\/\w+\.html$/.test(u.pathname) ? 'index.html' : e.request, { ignoreSearch: true }); if (hit) return hit; if (!EXTRA.test(u.pathname) && !/\/sounds\/\w+\.mp3$/.test(u.pathname)) return fetch(e.request); const r = await fetch(u.href); if (r.status === 200) await c.put(u.href, r.clone()); return r; })());
});
