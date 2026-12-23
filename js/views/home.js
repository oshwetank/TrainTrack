/* Start here: where from, where to, and your usual routes one tap away. */
import { esc, icon, $, T, TT, dateLine, mr, toast, choosePlace, locate, locateError, set, describe, pfTile, trainHref } from '../ui.js';
import { store, save, remember } from '../store.js';
import { dayOf } from '../engine.js';
import { platform, progress, isLive } from '../live.js';
import { rideOf } from '../ride.js';

export const tripHref = (a, b) => `#/go/${a}/${b}`;
export function homeView(ctx) {
  const { net, now } = ctx; let el, minute = -1;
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
    const f = net.place(a), t = net.place(b), l = net.departures(f.members, now() - 60, now() + 240, t.members).find(x => progress(net, x, now()) !== 'left');
    if (!l) return net.hasDirect(f, t) ? 'No train in the next 4 hours' : 'Change of train needed';
    const exp = l.dep + net.delay(l.tr, l.day), p = platform(net, l.tr, l.day, l.from), left = exp - now(); return `Next ${T(exp)} ${net.pace(l.tr, l.a, l.b).toLowerCase()}${p ? `, platform ${esc(p.n.replace(',', ' or '))}` : ''}, ${left < 1 ? 'due now' : left < 60 ? `in ${Math.floor(left)} min` : 'later'}`;
  }
  const field = (k, q) => { const p = P(k); return `<button class="stn ${p ? '' : 'ask'}" data-act="${k}" aria-label="${p ? `${k === 'from' ? 'From' : 'To'} ${esc(p.name)}. Change station` : q}">${p ? `${mr(p)}<span class="en">${esc(p.name)}</span>` : `<span class="en">${q}</span>`}</button>`; };
  function draw() {
    minute = Math.floor(now()); const f = P('from'), t = P('to'), R = routes(), r = rideOf(net, now());
    el.innerHTML = `<header class="board"><div class="top"><span>${dateLine(dayOf(now()))}, <span data-clock>${TT(now())}</span></span><a class="icon" href="#/settings" aria-label="Settings">${icon('gear')}</a></div>
      <h1 class="sr">Find a train</h1><div class="route"><span class="rail" aria-hidden="true"><i></i></span>${field('from', 'Where from?')}${field('to', 'Where to?')}${f && t ? `<button class="icon swap" data-act="swap" aria-label="Swap direction">${icon('swap')}</button>` : ''}</div>
      ${f && t ? `<a class="btn go" href="${tripHref(f.code, t.code)}">Show trains</a>` : `<button class="btn quiet" data-act="near">${icon('pin')}Start from the nearest station</button>`}</header>
      <div class="pad narrow">${r ? `<div class="section"><h2>Your train</h2><a class="mine" href="${trainHref(r)}">${rideBody(r)}</a></div>` : ''}
      ${R.length ? `<div class="section"><h2>Your routes</h2><ul class="rows">${R.map(([a, b, s], i) => `<li><a class="pick" href="${tripHref(a, b)}"><span><b>${esc(net.place(a).name)} to ${esc(net.place(b).name)}</b><span class="small muted" style="display:block" data-r="${i}">${nextLine(a, b)}</span></span>${icon(s ? 'star' : 'go')}</a></li>`).join('')}</ul></div>`
      : `<div class="section"><h2>Or try one</h2><ul class="rows">${[['BVI', 'CCG'], ['TNA', 'CSMT'], ['PNVL', 'CSMT'], ['KYN', 'ADH']].map(([a, b]) => `<li><a class="pick" href="${tripHref(a, b)}"><b>${esc(net.place(a).name)} to ${esc(net.place(b).name)}</b>${icon('go')}</a></li>`).join('')}</ul></div>`}</div>`;
  }
  function rideBody(r) {
    const n = now(), late = net.delay(r.tr, r.day), dep = r.dep + late, on = n >= dep, left = (on ? r.arr + late : dep) - n;
    return `<span><b>${T(r.dep)} ${net.pace(r.tr, r.a, r.b).toLowerCase()} to ${esc(net.stations[r.tr.pat.stops.at(-1)].name)}</b><span class="small" style="display:block">${esc(describe(r.tr, r.day, n, on ? r.b : r.a))}</span><span class="small" style="display:block">${on ? 'Get off at' : 'Reaches'} ${esc(net.stations[on ? r.to : r.from].name)} ${left < 1 ? 'now' : `in ${Math.floor(left)} min`}${isLive(net, r.tr, r.day) ? ', live' : ', by timetable'}</span></span>${pfTile(platform(net, r.tr, r.day, on ? r.to : r.from))}`;
  }
  const choose = k => choosePlace(k === 'from' ? 'Where from?' : 'Where to?', p => {
    remember(p.code); const other = k === 'from' ? 'to' : 'from'; save({ [k]: p.code, ...(store[other] === p.code ? { [other]: null } : {}) }); draw();
    if (store.from && store.to) location.hash = tripHref(store.from, store.to); else if (k === 'from') choose('to');
  }, k === 'to' ? P('from') : null);
  return {
    title: 'Find a train', tab: 'route', mount(e) { el = e; draw(); },
    tick() { set(el, '[data-clock]', TT(now())); const r = rideOf(net, now()), box = $('.mine', el); if (!!r !== !!box) { draw(); return; } if (r) set(el, '.mine', rideBody(r)); if (Math.floor(now()) !== minute) { minute = Math.floor(now()); routes().forEach(([a, b], i) => set(el, `[data-r="${i}"]`, nextLine(a, b))); } },
    act(a, b) {
      if (a === 'from' || a === 'to') choose(a);
      if (a === 'swap') { save({ from: store.to, to: store.from }); draw(); $('.swap', el).focus({ preventScroll: true }); }
      if (a === 'near') { b.disabled = true; locate().then(([x, y]) => { const n = net.nearest(x, y, 1)[0]; b.disabled = false; if (n.km > 60) { toast('You seem to be outside the Mumbai region. Choose a station.'); return; } save({ from: n.p.code }); remember(n.p.code); if (!el.isConnected) return; draw(); choose('to'); }, er => { b.disabled = false; toast(locateError(er)); }); }
    },
  };
}
