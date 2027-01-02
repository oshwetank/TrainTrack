/* Start here: where from, where to, and your usual routes one tap away. */
import { route, esc, icon, $, T, TT, dateShort, mr, toast, choosePlace, set, describe, pfTile, trainHref, kindCls, mins, soundBtn, wide } from '../ui.js';
import { railMap, ridesOf, area } from '../netmap.js';
import { cityHere, goCity } from '../cities.js';
import { store, save, remember } from '../store.js';
import { dayOf } from '../engine.js';
import { platform, progress, isLive, perhaps } from '../live.js';
import { rideOf } from '../ride.js';
import { findMe, locate, allowed } from '../where.js';
import { row } from './all.js';
import { trackHtml, untrack } from './out.js';
import { approach } from '../approach.js';
import { soonTickets, ticketRow } from './tickets.js';
import { sideTrain } from '../coaches.js';
import { look, tour, way, here, aboard, whereAmI, placeOf, follow, windowHtml, postcard, thumbs } from '../world/window.js';

export const tripHref = (a, b) => `#/go/${a}/${b}`;
export function homeView(ctx) {
  const { net, now } = ctx; let el, map, minute = -1, rode;
  const P = k => store[k] && net.place(store[k]);
  const pm = () => { const m = now() % 1440; return m >= 840 || m < 180; };
  /* Saved routes first (turned around for the way home), then recent ones. */
  function routes() {
    const out = [], has = (a, b) => out.some(r => r.includes(a) && r.includes(b));
    for (const [a, b] of store.saved) if (net.place(a) && net.place(b) && !has(a, b)) out.push(store.flip && pm() ? [b, a, 1] : [a, b, 1]);
    for (const [a, b] of store.trips) if (net.place(a) && net.place(b) && !has(a, b)) out.push([a, b]);
    return out.slice(0, 6);
  }
  function nextLine(a, b) {
    const f = net.place(a), t = net.place(b), l = net.departures(f.members, now() - 60, now() + 240, t.members).find(x => net.going(x) && progress(net, x, now()) !== 'left' && !perhaps(net, x, now()));
    if (!l) return net.hasDirect(f, t) ? 'No train in the next 4 hours' : changeLine(f, t);
    const exp = l.dep + net.delay(l.tr, l.day), p = platform(net, l.tr, l.day, l.from), left = exp - now(); return `Next ${T(exp)} ${net.pace(l.tr, l.a, l.b).toLowerCase()}${p ? `, platform ${esc(p.n.replace(',', ' or '))}` : ''}, ${left < 1 ? 'due now' : left < 60 ? `in ${Math.floor(left)} min` : 'later'}${Math.abs(exp - l.dep) >= 2 ? `, <span class="late">${Math.abs(exp - l.dep)} min ${exp < l.dep ? 'early' : 'late'}</span>` : ''}`;
  }
  /* A route with a change: where to change, and when you would get there. */
  function changeLine(f, t) { const j = net.plan(f, t, now() - .99 + store.walk, 1)[0]; return j ? `Leave ${T(j.dep)}, reach ${T(j.arr)}. Change at ${esc(j.rides.slice(1).map(l => net.stations[l.from].name).join(' and ') || 'no station')}` : 'No trip right now'; }
  const field = (k, q) => { const p = P(k); return `<button class="stn ${p ? '' : 'ask'}" data-act="${k}" aria-label="${p ? `${k === 'from' ? 'From' : 'To'} ${esc(p.name)}. Change station` : q}">${p ? `${mr(p)}<span class="en">${esc(p.name)}</span>` : `<span class="en">${q}</span>`}</button>`; };
  function draw() {
    minute = Math.floor(now()); const f = P('from'), t = P('to'), R = routes(), r = rideOf(net, now());
    rode = !!r; el.innerHTML = `<header class="sky home" style="--gap:186px"><div class="top"><button class="citybtn" data-act="city" aria-label="City: ${esc(net.city.name)}. Change city"><b>${esc(net.city.name)}${icon('down')}</b><span>${dateShort(dayOf(now()))}, <span data-clock>${TT(now())}</span></span></button><span>${soundBtn()}<button class="icon" data-act="place" aria-label="Show the place I am at">${icon('pin')}</button><a class="icon" href="#/settings" aria-label="Settings and style">${icon('gear')}</a></span></div>
      <h1 class="sr">Find a train</h1><a class="find" href="#/search" data-find>${icon('search')}<span>Station, train name or number</span></a><div class="sign board"><div class="route"><span class="rail" aria-hidden="true"><i></i></span>${field('from', 'Where from?')}${field('to', 'Where to?')}${f && t ? `<button class="icon swap" data-act="swap" aria-label="Swap direction">${icon('swap')}</button><a class="btn main deskgo" href="${tripHref(f.code, t.code)}">Show trains</a>` : ''}</div></div></header>
      <div class="page"><div class="pad homep"><div>${f && t ? `<a class="btn main go" href="${tripHref(f.code, t.code)}">Show trains${sideTrain('cream', 2)}</a>` : `<button class="btn main wide" style="margin-top:0" data-act="near">${icon('pin')}Start from the nearest station</button>`}<div data-near hidden></div>${tracked()}${windowHtml()}${r ? `<div class="section"><h2>Your train</h2><a class="mine${kindCls(r.tr, r.day)}" href="${trainHref(r)}">${rideBody(r)}</a></div>` : ''}${soonTickets(now()).length ? `<div class="section"><h2>Your journey</h2><ul class="rows">${soonTickets(now()).map(k => ticketRow(k, now())).join('')}</ul></div>` : ''}${f && t ? `<section class="section nextup"><h2>${net.hasDirect(f, t) ? 'Coming next' : 'Next ways to go'}</h2><ul class="rows lrows" data-next></ul></section>` : ''}
      ${R.length ? `<div class="section"><h2>Your routes</h2><ul class="rows">${R.map(([a, b, s], i) => `<li><a class="pick" href="${tripHref(a, b)}"><span><b>${esc(net.place(a).name)} to ${esc(net.place(b).name)}</b><span class="small muted" style="display:block" data-r="${i}">${nextLine(a, b)}</span></span>${icon(s ? 'star' : 'go')}</a></li>`).join('')}</ul></div>`
      : `<div class="section"><h2>Or try one</h2><ul class="rows">${net.city.tries.map(([a, b]) => `<li><a class="pick withpic" href="${tripHref(a, b)}"><canvas data-pic="${b}" aria-hidden="true"></canvas><b>${esc(net.place(a).name)} to ${esc(net.place(b).name)}</b>${icon('go')}</a></li>`).join('')}</ul></div>`}</div><aside class="hmap"><div data-map></div></aside></div></div>`; outside(); soon(); chart(); near(); thumbs(el, now(), p => net.place(p));
  }
  /* The railway map stands beside the page on a wide screen, with this trip drawn on it. Stations can be chosen there too. */
  function chart() {
    map?.stop(); map = null; const box = $('[data-map]', el), f = P('from'), t = P('to'); if (!wide.matches) return;
    map = railMap(box, net, { pick: (p, k) => { const o = k === 'from' ? 'to' : 'from'; remember(p.code); save({ [k]: p.code, ...(store[o] === p.code ? { [o]: null } : {}) }); draw(); } });
    const R = f && t ? ridesOf(net, f, t, now()) : []; if (R.length) map.trip(R); else map.show(area(net), 1);
  }
  const turned = () => { if (el?.isConnected) draw(); }; wide.addEventListener('change', turned);
  /* A wide screen has room for the next trains themselves. */
  function soon() {
    const f = P('from'), t = P('to'), n = now(); if (!wide.matches || !f || !t) return;
    if (net.hasDirect(f, t)) { set(el, '[data-next]', net.departures(f.members, n - 60, n + 600, t.members).filter(l => progress(net, l, n) !== 'left').slice(0, 5).map(l => `<li><a class="lrow${kindCls(l.tr, l.day)}" href="${trainHref(l)}">${row(net, l, n)}</a></li>`).join('')); return; }
    set(el, '[data-next]', net.plan(f, t, n - .99 + store.walk, 7).slice(0, 3).map(j => `<li><a class="pick jrow" href="${tripHref(f.code, t.code)}"><span><b>${T(j.dep)} → ${T(j.arr)}</b><span class="small muted">${mins(Math.round(j.arr - j.dep))}. Change at ${esc(j.rides.slice(1).map(l => net.stations[l.from].name).join(', then ') || 'no station')}</span><span class="jbar" aria-hidden="true">${j.rides.map(l => { const L = net.lines[l.line ?? l.tr?.line]; return `<i style="background:${L?.color || 'var(--muted)'}"></i>`; }).join('')}</span></span>${icon('go')}</a></li>`).join(''));
  }
  const tracked = () => { const h = trackHtml(now()); return h && `<div class="section"><h2>Pick up where you left off</h2>${h}</div>`; };
  function near() { const f = P('from'), t = P('to'), n = now(); approach($('[data-near]', el), net, f && t && !rode && net.hasDirect(f, t) ? net.departures(f.members, n - 45, n + 60, t.members).filter(l => net.going(l) && progress(net, l, n) !== 'left' && !perhaps(net, l, n)).sort((a, b) => net.leaves(a) - net.leaves(b))[0] : null, n); }
  /* What the window shows: your train if you are on one, else where you are, else the way ahead. */
  let spot = null;
  function outside() { const f = P('from'), t = P('to'), r = rideOf(net, now()); look(r ? aboard(r.tr, r.day, now()) : spot ? here(spot) : f && t ? way(f, t, now()) : tour()); follow(el, now, spot && !r ? spot : null); }
  const find = quiet => (quiet ? allowed().then(ok => { if (!ok) throw 0; return locate(); }) : findMe()).then(xy => whereAmI(net, xy)).then(p => { spot = p; if (!el.isConnected) return; outside(); if (!quiet) { save({ here: true }); toast(p.km < 1.5 ? `You are at ${p.name}` : `Nearest to you: ${p.name}`); } }, () => {});
  function rideBody(r) {
    const n = now(), late = net.delay(r.tr, r.day), dep = r.dep + late, on = n >= dep, left = (on ? r.arr + late : dep) - n;
    return `<span><b>${T(r.dep)} ${route(r.tr)}</b><span class="small" style="display:block">${esc(describe(r.tr, r.day, n, on ? r.b : r.a))}</span><span class="small" style="display:block">${on ? 'Get off at' : 'Reaches'} ${esc(net.stations[on ? r.to : r.from].name)} ${left < 1 ? 'now' : `in ${mins(Math.floor(left))}`}${isLive(net, r.tr, r.day) ? ', live' : ', by timetable'}</span></span>${pfTile(platform(net, r.tr, r.day, on ? r.to : r.from))}`;
  }
  const choose = k => choosePlace(k === 'from' ? 'Where from?' : 'Where to?', p => {
    remember(p.code); const other = k === 'from' ? 'to' : 'from'; save({ [k]: p.code, ...(store[other] === p.code ? { [other]: null } : {}) }); draw();
    if (store.from && store.to) location.hash = tripHref(store.from, store.to); else if (k === 'from') choose('to');
  }, k === 'to' ? P('from') : null);
  return {
    title: 'Find a train', tab: 'route', get air() { const z = store.from && net.place(store.from) ? placeOf(net.place(store.from)).zone : ''; return ['deco', 'coast'].includes(z) ? 'sea' : 'street'; }, mount(e) { el = e; draw(); if (store.here) find(true); },
    unmount() { map?.stop(); wide.removeEventListener('change', turned); },
    tick() { near(); set(el, '[data-clock]', TT(now())); const r = rideOf(net, now()), box = $('.mine', el); if (!!r !== rode) { draw(); return; } if (r) set(el, '.mine', rideBody(r)); if (Math.floor(now()) !== minute) { minute = Math.floor(now()); soon(); routes().forEach(([a, b], i) => set(el, `[data-r="${i}"]`, nextLine(a, b))); } },
    act(a, b) {
      if (a === 'untrack') untrack(draw); if (a === 'place') find(); if (a === 'postcard') postcard(now());
      if (a === 'from' || a === 'to') choose(a);
      if (a === 'swap') { save({ from: store.to, to: store.from }); draw(); $('.swap', el).focus({ preventScroll: true }); }
      if (a === 'near') { b.disabled = true; findMe().then(([x, y]) => { const n = net.nearest(x, y, 1)[0]; b.disabled = false; if (n.km > 60) { const c = cityHere(x, y); if (c && c.id !== net.city.id) toast(`You seem to be in ${c.name}`, 'Change city', () => goCity(c.id)); else toast(`You seem to be outside ${net.city.name}. Choose a station.`); return; } save({ from: n.p.code }); remember(n.p.code); if (!el.isConnected) return; draw(); choose('to'); }, () => { b.disabled = false; }); }
    },
  };
}
