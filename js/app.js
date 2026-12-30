/* Start here. Loads the data, picks the screen from the address (#/…) and ticks once a second. */
import { Net, Outstation, absNow, dayOf } from './engine.js';
import { store, save, used, opensFar } from './store.js';
import { $, icon, useNet, toast, reduced } from './ui.js';
import { HOLIDAYS } from './config.js';
import { homeView } from './views/home.js';
import { welcomeView } from './views/welcome.js';
import { open, settle, paint, dark, world, clean, cloth, useWorld } from './world/window.js';
import { tap, joint, air, kick } from './world/sound.js';
import { sideTrain } from './coaches.js';
import { tripView } from './views/trains.js';
import { trainView } from './views/train.js';
import { mapView } from './views/map.js';
import { platformView } from './views/platform.js';
import { live, recall, settle as keepTime } from './live.js';
import { CITIES, cityFile, cityOf, keepCity, chooseCity } from './cities.js';
import { rideWatch, wake, resumeGps } from './ride.js';
import { searchView, stationView, lineView, settingsView, missing } from './views/pages.js';
import { outView, farView } from './views/out.js';
import { doorView } from './views/door.js';
import { ticketView, listen } from './views/tickets.js';
import { joinView } from './views/join.js';
import { due, report } from './people.js';

// ?at=2026-12-23T08:20 shows another time, for tests on this computer only: a shared link must never show wrong train times. Checked strictly: Chrome reads "null:00Z" as the year 2000.
const want = ['localhost', '127.0.0.1'].includes(location.hostname) && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.exec(new URLSearchParams(location.search).get('at') || ''), at = want ? Date.parse(`${want[0]}:00Z`) / 60000 : NaN, shift = Number.isFinite(at) ? at - absNow() : 0;
const now = () => absNow() + shift;
const json = async f => { const r = await fetch(f); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); };
const ctx = { now, out: null, net: null, theme, settle: () => settle(), slide, landed() { ctx.replace(!due() && opensFar(now()) ? '#/out' : '#/'); }, replace(h) { history.replaceState(history.state, '', h); go(); },
  loadPlans: () => ctx.plans ||= store.city !== 'mumbai' ? Promise.resolve({}) : json('data/plans.json').then(d => d.st, e => { ctx.plans = null; throw e; }), loadBuses: () => ctx.buses ||= store.city !== 'mumbai' ? Promise.resolve([]) : json('data/buses.json').then(d => d.r.map(([op, no, a, b, at]) => ({ op, no, a, b, at: new Set(at.split(' ')) })), e => { ctx.buses = null; throw e; }),
  loadOut: () => ctx.pending ||= json('data/outstation.json').then(d => { ctx.out = new Outstation(d, ctx.net.city.hubs); return store.city === 'mumbai' ? ctx.out : ctx.loadIndia().catch(() => ctx.out); }).catch(e => { ctx.pending = null; throw e; }),
  /* Every other train in India: a bigger file, fetched once, when somebody first looks for a place outside. */
  loadIndia: () => ctx.whole ||= (ctx.out ? Promise.resolve() : ctx.loadOut()).then(() => json('data/india.json')).then(d => { ctx.out.add(d); ctx.all = true; if (!store.india) save({ india: true }); return ctx.out; }).catch(e => { ctx.whole = null; throw e; }) };
const ROUTES = [[/^$/, c => !store.met ? welcomeView(c) : due() ? joinView(c) : homeView(c)], [/^join(?:\/(set))?$/, joinView], [/^go\/([^/]+)\/([^/]+)(?:\/via\/([^/]+)\/(\d+))?$/, tripView], [/^t\/(\d+)\/(\d+)(?:\/(\d+)\/(\d+))?$/, trainView], [/^search(?:\/(.*))?$/, searchView], [/^s\/([^/]+)$/, stationView], [/^p\/([^/]+)(?:\/([^/]+))?$/, platformView], [/^l\/([^/]+)(?:\/(\d+))?$/, lineView], [/^map(?:\/([^/]+))?$/, mapView], [/^out$/, outView], [/^o\/(\d+)(?:\/(\d+)(?:\/([\w-]+)\/([\w-]+))?)?$/, farView], [/^door\/(\d{5})\/(\d+)\/(\d+)\/(\d+)\/([\w-]+)\/([\w-]+)$/, doorView], [/^ticket\/([\w-]+)$/, ticketView], [/^w\/([^/]+)\/([^/]+)\/(\d+)$/, sharedView], [/^settings$/, settingsView]];
/* A shared local train: the one that leaves this station for that one at this minute. */
function sharedView(c, [a, b, at]) { const f = c.net.place(a), t = c.net.place(b), l = f && t && c.net.departures(f.members, +at, +at + 1, t.members)[0]; return l ? trainView(c, [l.tr.id, l.day, l.a, l.b]) : tripView(c, [a, b]); }
let view, bars, step = 0, was = 0; const main = $('main'), scrolls = [];

/* The clock and battery. With no page behind them that bar is always dark, so they must be white. */
function icons() { const R = document.documentElement, b = parseFloat(getComputedStyle(R).getPropertyValue('--safe-t')) > 0 ? R.dataset.theme : 'dark'; if (bars !== b) { bars = b; window.Capacitor?.Plugins?.SystemBars?.setStyle?.({ style: b.toUpperCase() }); } }
/* Dark after sunset, or whenever the phone itself is dark. */
function theme() { const d = store.theme === 'dark' || (store.theme === 'auto' && (dark(now()) || matchMedia('(prefers-color-scheme: dark)').matches)), R = document.documentElement, t = d ? 'dark' : 'light'; if (R.dataset.theme !== t) R.dataset.theme = t; R.dataset.world = world(); R.toggleAttribute('data-clean', clean()); R.toggleAttribute('data-cloth', !!cloth()); R.toggleAttribute('data-still', store.still); R.dataset.size = store.size; icons(); paint(); }
function nav(tab) {
  const T = ['route', 'search', 'map', 'out'], N = $('.nav'), at = T.indexOf(tab); N.style.setProperty('--at', Math.max(0, at)); N.classList.toggle('off', at < 0);
  if (!N.firstChild) N.innerHTML = `<span class="loco" aria-hidden="true"><i>${sideTrain('cream', 2)}</i></span><span class="brand" aria-hidden="true"><img src="icons/icon-192.png" alt="" width="40" height="40">RailVista</span>${[['route', '', 'Trains', 'route'], ['search', 'search', 'Search', 'search'], ['map', 'map', 'Map', 'map'], ['far', 'out', 'Outstation', 'out'], ['gear', 'settings', 'Settings', 'set']].map(([i, h, n, t]) => `<a href="#/${h}" data-tab="${t}">${icon(i)}<span>${n}</span></a>`).join('')}`;
  N.querySelectorAll('a').forEach(a => a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
/* If a screen breaks, say so and offer the way home. Never leave a dead page. */
function broken(e) { console.error(e); try { view?.unmount?.(); } catch { /* already broken */ } view = { tab: 'route', up: '#/' }; main.innerHTML = '<div class="page"><div class="empty" style="min-height:70dvh;align-content:center"><h2>Something went wrong on this screen</h2><p>Your routes are safe.</p><a class="btn main" href="#/" data-home>Go to the start</a></div></div>'; $('[data-home]').onclick = () => { if (/^#?\/?$/.test(location.hash)) location.reload(); }; nav('route'); }
const safely = fn => { try { fn(); } catch (e) { broken(e); } };
const FAR = /^(o|door|ticket)\//, NEAR = /^(go|t|s|p|w)\//;
/* One part of a page glides in from the side you are going to. */
function slide(e, way) { if (!reduced()) e?.animate([{ opacity: 0, transform: `translateX(${way * 34}px)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' }); }
function go(scroll = 0, first) {
  safely(() => {
    let path = ''; try { path = decodeURI(location.hash.replace(/^#\/?/, '')); } catch { path = '?'; }
    const [re, make] = ROUTES.find(([r]) => r.test(path)) || []; view?.unmount?.(); view = null; document.querySelectorAll('dialog').forEach(d => d.close()); if (FAR.test(path)) used('far', dayOf(now())); else if (NEAR.test(path)) used('near', dayOf(now()));
    const v = make ? make(ctx, path.match(re).slice(1)) : missing('That page does not exist'), box = document.createElement('div'); box.className = 'view'; main.replaceChildren(box); view = v; v.mount(box); nav(v.tab); $('.nav').hidden = !!v.bare; const way = step < was ? -1 : step > was && (FAR.test(path) || NEAR.test(path) || /^(l\/|settings)/.test(path)) ? 1 : 0; was = step; settle(first ? null : box, way); document.title = `${v.title} | RailVista`; air(v.air || 'street');
    scrollTo(0, scroll); if (!first) main.focus({ preventScroll: true });
  });
}
/* Back: the previous screen, or the one above when the app was opened deep. */
function back() { const d = document.querySelector('dialog[open]'); if (d) { d.close(); return true; } if (step > 0) { history.back(); return true; } if (!/^#?\/?$/.test(location.hash)) { ctx.replace(view?.up || '#/'); return true; } return false; }
document.addEventListener('pointerdown', e => { if (e.target.closest('.nav a')) joint(); else if (e.target.closest('button, a, label') && !e.target.closest('.tile')) tap(); kick(); }, { passive: true });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.closest('dialog')) return;
  if (b.dataset.act === 'back') { back(); return; } if (b.dataset.act === 'city') { chooseCity(); return; }
  if (b.dataset.act === 'sound') { const on = store.sound !== true; save({ sound: on }); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.setAttribute('aria-label', on ? 'Turn sounds off' : 'Hear the train and the city'); b.innerHTML = on ? icon('sound') : icon('mute'); air(); toast(on ? 'Sounds on' : 'Sounds off'); return; }
  safely(() => view?.act?.(b.dataset.act, b));
});
addEventListener('scroll', () => { scrolls[step] = scrollY; }, { passive: true });
/* Each screen in the history carries its number, so we know whether we moved back or on. */
addEventListener('hashchange', () => { if (!ctx.net) return; const c = cityOf(location.hash); if (c && c !== store.city) { keepCity(c); location.reload(); return; } const i = history.state?.i; if (Number.isInteger(i)) { step = i; go(scrolls[i] || 0); } else { step += 1; scrolls.length = step; history.replaceState({ i: step }, ''); go(); } });
/* The internet went or came back: say so, and ask for live times at once. */
addEventListener('online', () => { live.next = 0; if (ctx.net) tick(); }); addEventListener('offline', () => { if (ctx.net) tick(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && ctx.net) report(now(), true); if (!document.hidden && ctx.net) { wake(); resumeGps(ctx); tick(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme);
addEventListener('style', theme);                 // chosen on the way out of Settings
let lit = 0;
function tick() { safely(() => { keepTime(ctx.net, now()); rideWatch(ctx); view?.tick?.(); }); if (++lit % 60 === 0) theme(); else if (lit < 5) icons(); }
const doors = () => { const d = $('#doors'); if (!d) return; requestAnimationFrame(() => d.classList.add('open')); setTimeout(() => d.remove(), 800); };
/* Android's own Back button. */
function androidBack() { const A = window.Capacitor?.Plugins?.App; if (!A?.addListener) return; A.addListener('backButton', () => { const home = /^#?\/?$/.test(location.hash) && !document.querySelector('dialog[open]'); if (home || !back()) (A.minimizeApp || A.exitApp).call(A); }); }

async function start() {
  open(now); theme();
  try {
    const l = cityOf(location.hash) || (new URLSearchParams(location.search).has('from') ? 'mumbai' : null); if (l) keepCity(l); const M = store.city === 'mumbai';
    const [local, geo, ferry] = await Promise.all(M ? [json('data/local.json'), json('data/geo.json'), json('data/ferry.json')] : [json(cityFile(store.city))]);
    const net = ctx.net = new Net(local, geo || local, ferry); net.city = M ? CITIES.mumbai : { ...CITIES[store.city], ...local, st: 0, lines: 0, seg: 0 }; live.only = net.city.short || ''; useNet(net); useWorld(net);
    net.holiday = day => { if (store.holiday?.day === day) return store.holiday.on; return !!HOLIDAYS[new Date(day * 864e5).toISOString().slice(5, 10)]; };
    // links from the app icon and from the old version: ?from=BVI&to=CCG
    const q = new URLSearchParams(location.search), a = net.place(q.get('from')), b = net.place(q.get('to')); let hash = location.hash; if (a && b && a !== b && /^#?\/?$/.test(hash)) hash = `#/go/${a.code}/${b.code}`; for (const k of ['from', 'to', 'line']) q.delete(k);
    if (!Number.isInteger(history.state?.i) && /^#?\/?$/.test(hash) && store.met && !due() && opensFar(now())) hash = '#/out';   // opened fresh, not reloaded
    step = was = history.state?.i || 0; history.replaceState({ i: step }, '', `${location.pathname}${q.size ? `?${q}` : ''}${hash}`); if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    recall(net, now()); rideWatch(ctx); resumeGps(ctx); go(0, true); report(now()); setInterval(tick, 1000); androidBack(); listen(); document.documentElement.dataset.ready = '1'; doors();
  } catch (e) { console.error(e); doors(); main.innerHTML = `<div class="page empty" style="min-height:70dvh;align-content:center"><h2>The timetable did not load</h2><p>It needs internet the first time. After that it works offline.</p><button class="btn main" id="again">Try again</button>${store.city === 'mumbai' ? '' : '<button class="btn" id="mumbai">Open Mumbai instead</button>'}</div>`; const m = $('#mumbai'); if (m) m.onclick = () => { keepCity('mumbai'); history.replaceState(null, '', location.pathname); location.reload(); }; $('#again').onclick = () => location.reload(); return; }
  // The Android app already carries every file, so it does not need the offline copy.
  if (window.Capacitor || / wv\)/.test(navigator.userAgent)) { navigator.serviceWorker?.getRegistrations().then(l => l.forEach(r => r.unregister()), () => {}); return; }
  if ('serviceWorker' in navigator && location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname)) {
    const had = !!navigator.serviceWorker?.controller;
    // On the first visit these came before the offline copy was ready to keep them. Ask once more, so that it does.
    if (!had) navigator.serviceWorker?.addEventListener('controllerchange', () => { if (store.city !== 'mumbai') fetch(cityFile(store.city)).catch(() => {}); if (ctx.whole) fetch('data/india.json').catch(() => {}); }, { once: true });
    navigator.serviceWorker?.register('sw.js').then(r => r?.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed' && had) toast('A new version is ready', 'Update', () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true }); w.postMessage('go'); }); }); }), () => {});
  }
}
$('#skip').onclick = () => { main.querySelector('button, a, input')?.focus(); };
start();
