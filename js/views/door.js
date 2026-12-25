/* The whole trip when it does not begin, or end, at a long-distance station: the local, metro, boat and road part in
   the city, joined to the outstation train, with enough time in hand. The local part is the same planner as everywhere else. */
import { esc, icon, $, T, TT, mins, header, set, dateShort, choosePlace, sheet } from '../ui.js';
import { store } from '../store.js';
import { dayOf, kmBetween } from '../engine.js';
import { changes, buses } from './change.js';
import { runs, refreshRun, ago } from '../live.js';
import { railMap } from '../netmap.js';
import { missing } from './pages.js';
import { look, india, follow } from '../world/window.js';

/* Minutes to be there before the train leaves: more where it starts, because the platform is busy and the coach far away. And after it arrives. */
export const EARLY = 30, HALT = 20, OUT = 12;
const spare = i => i ? HALT : EARLY, usual = new Map();
/* About how long it takes between two places by day. Only for choosing a station; the page itself uses the real trains. */
function about(net, f, t, day) {
  if (f === t) return 0; const k = `${f.code}>${t.code}`; if (usual.has(k)) return usual.get(k);
  const w = net.onFoot(f, t), L = net.plan(f, t, day * 1440 + 660, 2).map(j => j.arr - j.dep), m = Math.min(w ? w[0] : Infinity, ...L); usual.set(k, m); return m;
}
const hubOf = (net, s) => s.hub ? net.place(s.hub) : null;
/* Outstation trains with the way to them, or from them. `a` / `b`: a local place, or null when that end is a far station (`A` / `B` are its names). */
export function doors(net, out, { a, b, A, B, from, until }) {
  const L = [], X = new Set(A), Y = new Set(B);
  for (const t of out.trains) {
    const S = t.stops, far = a ? S.findIndex(s => !s.hub && (!Y.size || Y.has(s.n))) : S.findLastIndex(s => !s.hub && X.has(s.n)); if (far < 0) continue; let best = null;
    S.forEach((s, k) => { const p = hubOf(net, s); if (!p || (a ? k >= far : k <= far)) return; const m = about(net, a || p, a ? p : b, dayOf(from)); if (!Number.isFinite(m)) return; const v = a ? s.dep - spare(k) - m : -(s.arr + OUT + m); if (!best || v > best.v) best = { v, k, m }; });
    if (!best) continue; let end = far; if (a && !Y.size) end = S.length - 1; if (a && S[end].hub) continue; const i = a ? best.k : far, j = a ? end : best.k;
    for (let day = dayOf(from - S[i].dep); day * 1440 + S[i].dep < until; day++) { const x = day * 1440, dep = x + S[i].dep, runs = out.runsFrom(t, day), leave = a ? x + best.v : dep, reach = a ? x + S[j].arr : x - best.v; if (leave >= from && dep < until && runs !== false) L.push({ t, i, j, day, dep, arr: x + S[j].arr, leave, reach, sure: runs === true, hub: hubOf(net, S[a ? i : j]) }); }
  }
  return L.sort((x, y) => x.leave - y.leave || x.reach - y.reach);
}
export const doorHref = (c, a, b) => `#/door/${c.t.no}/${c.day}/${c.i}/${c.j}/${a?.code || '-'}/${b?.code || '-'}`;
const when = (m, now) => `${dayOf(m) === dayOf(now) ? '' : `${dateShort(dayOf(m)).slice(0, 3)} `}${TT(m)}`;
export const doorRow = (c, now, a, b, first) => `<li><a class="pick doorrow" href="${doorHref(c, a, b)}"><span><b>${a ? `Leave ${esc(a.name)} about ${when(c.leave, now)}` : `Leave ${esc(c.t.stops[c.i].n)} ${when(c.dep, now)}`}</b><span class="dsteps">${a && a !== c.hub ? `<i>${icon('train')}to ${esc(c.hub.name)}</i>` : ''}<i>${icon('far')}${T(c.dep)} ${esc(c.t.name)}</i>${b && b !== c.hub ? `<i>${icon('train')}${esc(c.hub.name)} on</i>` : ''}</span><span class="small muted">Reach ${esc(b ? b.name : c.t.stops[c.j].n)} ${b ? 'about ' : ''}${when(c.reach, now)}, ${mins(Math.round(c.reach - c.leave))} in all${c.sure ? '' : '. Check running days'}</span>${first ? '<span class="stat ok">Gets there first</span>' : ''}</span>${icon('go')}</a></li>`;

const road = (a, b) => { const km = kmBetween([a.lat, a.lon], [b.lat, b.lon]) * 1.35; return { km: Math.max(1, Math.round(km)), lo: Math.round(km / 32 * 12) * 5 + 5, hi: Math.round(km / 17 * 12) * 5 + 10 }; };
const maps = (a, b, mode) => `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lon}&destination=${b.lat},${b.lon}&travelmode=${mode}`;
export function doorView(ctx, [no, d, x, y, A, B]) {
  const { net, now } = ctx, day = +d, a = A === '-' ? null : net.place(A), b = B === '-' ? null : net.place(B); if (Math.abs(day - dayOf(now())) > 400 || (A !== '-' && !a) || (B !== '-' && !b)) return missing('That trip is not in this app');
  let el, t, C, hub, goBy, leave = null, foot = null, map, asked = false, drawn = '';
  const i = +x, j = +y, base = day * 1440, late = () => { const r = runs.get(no)?.run; return r && r.day === day ? r.late || 0 : 0; }, dep = () => base + t.stops[i].dep + late(), arr = () => base + t.stops[j].arr + late();
  const from = () => leave !== null && leave > now() ? leave : null, ready = () => arr() + OUT;
  function start() {
    t = ctx.out.byNo.get(no); if (!t?.stops[i] || !t.stops[j] || j <= i) { el.innerHTML = '<div class="page"><div class="empty"><h2>That trip is not in this app</h2><a class="btn main" href="#/out">Outstation trains</a></div></div>'; return; }
    const S = t.stops, names = [a?.name || S[i].n, b?.name || S[j].n], q = a || b; hub = hubOf(net, S[a ? i : j]); plan();
    el.innerHTML = `<div class="sky">${header(`${esc(names[0])} <span aria-label="to">→</span> ${esc(names[1])}`, `${dateShort(dayOf(base + S[i].dep))}, with train ${esc(no)}`, '', 'boardy')}</div><div class="page"><div class="pad"><div class="cols chain door"><div class="ctop"><div class="glance" data-sum></div>${q && q !== hub && !foot ? '<div data-top></div>' : ''}<div data-map class="dmap"></div></div>
      <ol class="line" data-steps>${a ? '<li data-local></li><li data-wait></li><li data-far></li><li data-fin></li>' : '<li data-far></li><li data-wait></li><li data-local></li>'}</ol><aside class="cside"><div data-road></div><div data-bus></div></aside></div></div></div>`;
    if (q && q !== hub) { const [p, z] = a ? [a, hub] : [hub, b]; if (!foot) { set(el, '[data-local]', `<ol class="line in" data-legs></ol>`); C = changes(ctx, p, z, a ? from : () => ready()); } else set(el, '[data-local]', walk(p, z)); way(p, z); buses(ctx, p, z).then(h => { if (h && el.isConnected) set(el, '[data-bus]', h); }, () => {}); }
    look(india()); follow(el, now); fill(); if (!foot && q !== hub && C) { map = railMap($('[data-map]', el), net, { legend: false }); chart(); } else $('[data-map]', el).remove(); ctx.settle?.();
  }
  /* The latest way out that still leaves time at the station, with a little more for each change on the way. */
  function plan() { goBy = base + t.stops[i].dep - spare(i); foot = a && a !== hub ? net.onFoot(a, hub) : b && b !== hub ? net.onFoot(hub, b) : null; leave = null; if (a && a !== hub) { if (foot) leave = goBy - foot[0]; else { let w = net.lastWay(a, hub, goBy); if (w?.changes) w = net.lastWay(a, hub, goBy - 6 * w.changes) || w; leave = w?.dep ?? null; } } else if (a) leave = goBy; }
  function chart() { const J = C?.trip; if (!map || !J) return; const k = J.rides.map(l => `${l.from}.${l.to}`).join(); if (k !== drawn) { drawn = k; map.trip(J.rides.map(r => ({ line: r.line ?? r.tr?.line, from: r.from, to: r.to }))); } }
  const walk = (p, z) => `<div class="chg c-ok"><span class="ci">${icon(foot[1] ? 'bus' : 'walk')}</span><div><b class="ct">${foot[1] ? 'Auto or bus' : 'Walk'} to ${esc(z.name)}</b><span class="cw">About ${foot[0]} min from ${esc(p.name)}</span></div></div>`;
  function way(p, z) { const r = road(p, z); set(el, '[data-road]', `<div class="section"><h2>By road instead</h2><p>About ${r.km} km from ${esc(p.name)} to ${esc(z.name)}. Allow ${mins(r.lo)} to ${mins(r.hi)}, more in heavy traffic.</p><div class="pair"><a class="btn" href="${maps(p, z, 'driving')}" target="_blank" rel="noopener noreferrer">${icon('map')}Road map</a><a class="btn" href="${maps(p, z, 'transit')}" target="_blank" rel="noopener noreferrer">${icon('bus')}Bus stops</a></div><p class="small muted">These open Google Maps.</p></div>`); }
  function fill() {
    if (!t || !$('[data-sum]', el)) return; const S = t.stops, n = now(), l = late(), r = runs.get(no)?.run, live = r && r.day === day; if (C) C.fill(el);
    const J = C?.trip, none = C && a && leave === null && !(J && J.arr <= goBy + l + 10), out = a ? foot || a === hub ? leave : from() ?? J?.dep ?? null : dep(), end = b ? b === hub ? arr() : foot ? ready() + foot[0] : J?.arr ?? null : arr(), got = a ? foot ? Math.max(n, leave) + foot[0] : J?.arr : null, left = got ? Math.floor(dep() - got) : null;
    const part = (h, s) => `<li><b>${h}</b><span>${s}</span></li>`, L = [];
    if (a && a !== hub) L.push(part(out && !none ? T(out) : '', `${esc(a.name)} to ${esc(hub.name)}${foot ? foot[1] ? ', by auto or bus' : ', on foot' : J && !none ? `, ${J.changes ? `${J.changes} change${J.changes > 1 ? 's' : ''}` : 'no change'}` : ''}`)); L.push(part(T(dep()), `${esc(t.name)}, ${esc(S[i].n)} to ${esc(S[j].n)}`)); if (b && b !== hub) L.push(part(T(ready()), `${esc(hub.name)} to ${esc(b.name)}`));
    set(el, '[data-sum]', `<div class="gt"><span><small>Leave ${esc(a?.name || S[i].n)}</small><b>${out && !none ? T(out) : '?'}</b></span><span class="gm"><b>${out && end && !none ? mins(Math.round(end - out)) : ''}</b><small>door to door</small></span><span><small>Reach ${esc(b?.name || S[j].n)}</small><b>${end ? T(end) : '?'}</b></span></div><ol class="dlist">${L.join('')}</ol>`);
    if (a) {
      const rd = a !== hub && road(a, hub), s = none || left === null ? 'miss' : left < 10 ? 'miss' : left < spare(i) - 5 ? 'tight' : 'ok';
      set(el, '[data-wait]', a === hub ? `<div class="chg c-ok"><span class="ci">${icon('clock')}</span><div><b class="ct">Be at ${esc(S[i].n)} by ${T(goBy)}</b><span class="cw">${spare(i)} min before the train leaves</span></div></div>` : `<div class="chg c-${s}"><span class="ci">${icon('change')}</span><div><b class="ct">${none ? 'No local gets you there in time' : `At ${esc(S[i].n)}`}</b><span class="cw">${none ? `Go by road. Leave by ${T(goBy + l - rd.hi)}.` : `Arrive ${T(got)}. Find your platform and coach.`}</span>${none ? '' : `<strong class="cs">${left < 0 ? 'You would miss this train' : s === 'miss' ? `Only ${left} min: too risky` : `${left} min before it leaves`}</strong>${s === 'ok' ? '' : `<span class="cw">By road it takes ${mins(rd.lo)} to ${mins(rd.hi)}.</span>`}`}</div></div>`);
    } else set(el, '[data-wait]', `<div class="chg c-ok"><span class="ci">${icon('change')}</span><div><b class="ct">Get off at ${esc(S[j].n)}</b><span class="cw">Arrive ${T(arr())}. ${b === hub ? 'You are there.' : `Allow ${OUT} min to get out${hub.name === S[j].n ? '' : ` to ${esc(hub.name)}`}.`}</span></div></div>`);
    set(el, '[data-far]', `<div class="rd" style="--line:#2f63a8;--on-line:#fff"><div class="rh"><span class="rn">${icon('far')}Outstation train</span><b>${esc(S[i].n)} <i class="ar">→</i> ${esc(S[j].n)}</b></div><a class="mrow" href="#/o/${no}/${day}${S[i].c && S[j].c ? `/${S[i].c}/${S[j].c}` : ''}"><span class="t"><b>${T(dep())}</b>${l ? `<s>${T(dep() - l)}</s>` : ''}</span><span><b>${esc(t.name)}</b><span class="d">Train ${no}. Reaches ${esc(S[j].n)} ${when(arr(), n)}, ${mins(S[j].arr - S[i].dep)}</span><span class="d">${live ? `${l > 0 ? `<span class="late">${mins(l)} late</span>` : '<span class="ok">On time</span>'}, checked ${ago(r.at, n)}` : 'By timetable. Check it before you leave'}</span></span>${icon('go')}</a></div>`);
    if (a) set(el, '[data-fin]', `<div class="fin"><span class="ci">${icon('check')}</span><div><b class="ct">Reach ${esc(S[j].n)}</b><span class="cw">${when(arr(), n)}</span></div></div>`); chart();
  }
  return {
    title: 'Whole trip', tab: 'out', up: '#/out',
    mount(e) { el = e; el.innerHTML = `<div class="sky">${header('Whole trip', '')}</div><div class="page"><p class="pad muted">Loading</p></div>`; const go = () => { if (el.isConnected) start(); }; if (ctx.out) go(); else ctx.loadOut().then(go, () => { if (el.isConnected) el.querySelector('.page').innerHTML = '<div class="empty"><h2>Outstation trains did not load</h2><p>They need internet the first time. After that they work offline.</p><button class="btn main" data-act="again">Try again</button></div>'; }); },
    unmount() { map?.stop(); },
    tick() { if (!t) return; fill(); const n = now(); if (dep() - n < 720 && n < arr() + 240) refreshRun(no, n, day).then(c => { if (c && el.isConnected) fill(); }); if (a && from() === null) C?.tick(); },
    act(k, x) { if (k === 'again') { ctx.replace(location.hash); return; } if (k === 'fare' && C) { sheet('What it costs', C.fares(), true); return; } C?.act(k, x); },
  };
}
/* From a ticket or a train: where do you start? Then the whole trip. */
export function toStation(ctx, { no, day, i, j }) {
  const S = ctx.out?.byNo.get(no)?.stops, { net } = ctx; if (!S) return false; const hub = hubOf(net, S[i]), home = hubOf(net, S[j]), go = (a, b) => { location.hash = doorHref({ t: { no }, day, i, j }, a, b); };
  if (hub) choosePlace('Where do you start?', p => go(p, null), null); else if (home) choosePlace('Where do you go from there?', p => go(null, p), null); else return false; return true;
}
export const reachable = (net, out, no, i, j) => { const S = out?.byNo.get(no)?.stops; return !!(S?.[i] && S[j] && (hubOf(net, S[i]) || hubOf(net, S[j]))); };
