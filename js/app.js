/* Start here. Loads the data, picks the screen from the address (#/…) and ticks once a second. */
import { Net, Outstation, absNow, dayOf } from './engine.js';
import { store, save } from './store.js';
import { $, esc, icon, useNet, toast } from './ui.js';
import { HOLIDAYS } from './config.js';
import { routeView } from './views/route.js';
import { rideOf, endRide, rideAct, wake } from './views/ride.js';
import { mapView, searchView, stationView, trainView, lineView, outView, farView, settingsView, missing } from './views/pages.js';

/* ?at=2026-12-23T08:20 shows the app at another moment (India time). Handy for testing. */
// ?at=2026-12-23T08:20 shows another time. Checked strictly: Chrome reads "null:00Z" as the year 2000.
const want = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.exec(new URLSearchParams(location.search).get('at') || ''), at = want ? Date.parse(`${want[0]}:00Z`) / 60000 : NaN, shift = Number.isFinite(at) ? at - absNow() : 0;
const now = () => absNow() + shift;
const json = async f => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
const ctx = { now, out: null, net: null, ride: () => rideOf(ctx.net, now()), endRide, rideAct: (a, b, d) => rideAct(ctx, a, b, d), theme,
  loadOut: () => ctx.pending ||= json('data/outstation.json').then(d => (ctx.out = new Outstation(d)), e => { ctx.pending = null; throw e; }) };
const ROUTES = [[/^$/, routeView], [/^map$/, mapView], [/^search(?:\/(.*))?$/, searchView], [/^out$/, outView], [/^settings$/, settingsView], [/^s\/([^/]+)$/, stationView], [/^t\/(\d+)\/(\d+)(?:\/(\d+)\/(\d+))?$/, trainView], [/^l\/([^/]+)(?:\/(\d+))?$/, lineView], [/^o\/(\d+)(?:\/(\d+))?$/, farView]];
let view, depth = 0; const main = $('main'), scrolls = new Map(); let here = '';

function theme() { const dark = store.theme === 'dark' || (store.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches), R = document.documentElement; R.dataset.theme = dark ? 'dark' : 'light'; R.toggleAttribute('data-still', store.still); }
function nav(tab) { $('.nav').innerHTML = [['route', '', 'Route'], ['map', 'map', 'Map'], ['search', 'search', 'Search'], ['far', 'out', 'Outstation']].map(([i, h, n]) => `<a href="#/${h}" ${(tab === i || tab === h) ? 'aria-current="page"' : ''}>${icon(i)}${n}</a>`).join(''); }
function go(first) {
  const path = decodeURI(location.hash.replace(/^#\/?/, '')), [re, make] = ROUTES.find(([r]) => r.test(path)) || [];
  scrolls.set(here, scrollY); const back = !first && scrolls.has(path) && path !== here && ctx.back; ctx.back = false; here = path;
  const swap = () => {
    view?.unmount?.(); document.querySelectorAll('dialog').forEach(d => d.close()); const v = make ? make(ctx, path.match(re).slice(1).map(x => x && decodeURIComponent(x))) : missing('That page does not exist');
    const box = document.createElement('div'); box.className = 'view'; if (make === mapView) box.style.maxWidth = 'none'; main.replaceChildren(box); main.style.padding = ''; main.style.paddingBottom = make === mapView ? '0' : ''; view = v; v.mount(box); nav(v.tab); document.title = `${v.title} | TrainTrack`;
    scrollTo(0, back ? scrolls.get(path) || 0 : 0); if (!first) main.focus({ preventScroll: true });
  };
  if (!first && document.startViewTransition && !document.hidden && !store.still && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(swap); else swap();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.closest('dialog')) return;
  if (b.dataset.act === 'back') { ctx.back = true; if (depth > 0) history.back(); else location.hash = '#/'; return; }
  view?.act?.(b.dataset.act, b);
});
addEventListener('hashchange', () => { depth = ctx.back ? Math.max(0, depth - 1) : depth + 1; go(); });
addEventListener('popstate', () => { ctx.back = true; });
document.addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) setTimeout(() => { ctx.back = false; }); }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); view?.tick?.(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);

async function start() {
  theme();
  try {
    const [local, geo] = await Promise.all([json('data/local.json'), json('data/geo.json')]);
    const net = ctx.net = new Net(local, geo); useNet(net);
    net.holiday = day => { if (store.holiday?.day === day) return store.holiday.on; return !!HOLIDAYS[new Date(day * 864e5).toISOString().slice(5, 10)]; };
    // links from the app icon and from the old version: ?from=BVI&to=CCG
    const q = new URLSearchParams(location.search), a = net.place(q.get('from')), b = net.place(q.get('to')); if (a && b && a !== b) { save({ from: a.code, to: b.code }); q.delete('from'); q.delete('to'); q.delete('line'); history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`); }
    else if (store.flip && !store.ride) { const s = store.saved.find(x => x.includes(store.from) && x.includes(store.to)); if (s) { const pm = (now() % 1440) >= 840 || (now() % 1440) < 180; save(pm ? { from: s[1], to: s[0] } : { from: s[0], to: s[1] }); } }
    go(true); setInterval(() => view?.tick?.(), 1000); document.documentElement.dataset.ready = '1';
  } catch (e) { console.error(e); main.innerHTML = `<div class="empty" style="min-height:70dvh;align-content:center"><h2>The timetable did not load</h2><p>It needs internet the first time. After that it works offline.</p><button class="btn main" id="again">Try again</button></div>`; $('#again').onclick = () => location.reload(); return; }
  // The Android app already carries every file, so it does not need the offline copy.
  if (window.Capacitor || / wv\)/.test(navigator.userAgent)) { navigator.serviceWorker?.getRegistrations().then(l => l.forEach(r => r.unregister()), () => {}); return; }
  if ('serviceWorker' in navigator && location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname)) {
    const had = !!navigator.serviceWorker?.controller;
    navigator.serviceWorker?.register('sw.js').then(r => r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && had) toast('A new version is ready', 'Update', () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); w.postMessage('go'); }); }); }), () => {});
  }
}
$('#skip').onclick = () => { main.querySelector('button, a, input')?.focus(); };
start();
