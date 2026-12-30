/* A trip with a change. One line from top to bottom: ride, change, ride. Every ride offers its
   next five trains, and every change says plainly how long you have. Lateness is counted in. */
import { esc, icon, $, T, TT, mins, plural, lineAccent, lineVars, set, pfHref, kindCls } from '../ui.js';
import { row, allTrains } from './all.js';
import { platform, refreshBoard, live } from '../live.js';
import { fare, rupees, busFare } from '../fares.js';
import { store } from '../store.js';

const listed = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a.join('');
const id = l => `${l.tr.id}.${l.day}.${l.a}`;
const half = v => String(v).replace('.5', '½');
const final = l => !!l.last && l.last - l.dep < .01;      // the last metro of the night
export function changes(ctx, f, t, from, hub, at = 0) {
  const { net, now } = ctx; let ways = [], pick = null, pins = {}, first = null, minute = -1, el, asked = new Map(), J = null, V = -1;
  const place = s => net.stations[s].place, via = j => j.rides.slice(1).map(l => place(l.from).name), key = j => j.rides.map(l => `${place(l.from).code}>${place(l.to).code}`).join(' ');
  const begin = () => from() ?? Math.max(now() - .99 + store.walk, at);
  function find() { ways = net.ways(f, t, begin()); for (const j of net.relay(f, t, begin())) { const i = ways.findIndex(x => key(x) === key(j)); if (i < 0) { if (ways.length < 5) ways.push(j); } else if (j.arr < ways[i].arr) ways[i] = j; }
    if (hub && pick === null) { const j = ways.find(x => x.changes === 1 && place(x.rides[0].to) === hub) || ways.find(x => x.changes); if (j) pick = key(j); } first = ways.length ? null : net.plan(f, t, begin() + 240, 1)[0]; }
  /* The next trains for one ride, once you can be on the platform. */
  function next(l, ready, n = 5) { let L = [], span = 120; while (L.length < n && span < 3000) { L = net.departures([l.from], ready - 90, ready + span, [l.to]).filter(x => net.leaves(x) >= ready - .01); span *= 3; } return L.sort((a, b) => net.leaves(a) - net.leaves(b)).slice(0, n); }
  /* The chosen way with your own choices put in. A later ride follows from the ride before it. */
  function build() {
    const j = ways.find(x => key(x) === pick) || ways[0]; if (!j) return null; const out = []; let at = begin(), moved = false, ride = -1, walked = false;
    for (const l of j.legs) {
      if (l.type === 'walk') { const m = l.arr - l.dep, dep = out.length ? at : l.dep; out.push({ ...l, dep, arr: dep + m }); at = dep + m; walked = true; continue; }
      ride += 1; const ready = ride && !walked ? at + net.change(l.from) : at; walked = false; let x = l;
      if (l.type === 'train') { const L = next(l, ready); if (pins[ride]) { x = pins[ride]; moved = true; } else if (moved) x = L.reduce((p, q) => !p || net.reaches(q) < net.reaches(p) ? q : p, null) || l; const S = L.some(q => id(q) === id(x)) ? L : [x, ...L].sort((a, b) => net.leaves(a) - net.leaves(b)).slice(0, 6); x = { ...x, options: S }; }
      else if (moved) { const d = net.metro.flat().find(q => q.line === l.line && q.dir === l.dir), dep = net.sail(d, l.a, ready, l.b); x = { ...l, dep, last: net.lastSail(d, l.a, dep, l.b), arr: dep + d.cum[l.b] - d.cum[l.a] }; }
      x = { ...x, ready, ride }; out.push(x); at = net.reaches(x);
    }
    const rides = out.filter(l => l.type !== 'walk'); return { legs: out, rides, dep: net.leaves(out[0]), arr: at, changes: rides.length - 1, via: via(j), key: key(j) };
  }
  const lname = l => l.type === 'train' ? net.lines[l.tr.line] : net.lines[l.line], word = l => l.type === 'train' ? 'Train' : lname(l).mode === 'ferry' ? 'Ferry' : 'Metro', sym = l => l.type === 'train' ? 'train' : lname(l).mode === 'ferry' ? 'boat' : 'train';
  const seg = (j, tall) => `<span class="segs${tall ? ' tall' : ''}" aria-hidden="true">${j.rides.map(l => `<i style="${lineVars(lname(l))};flex-grow:${Math.max(6, Math.round(net.reaches(l) - net.leaves(l)))}">${tall ? esc(lname(l).name) : ''}</i>`).join('')}</span>`;
  function top() {
    const best = ways.reduce((a, j) => j.arr < a.arr ? j : a), few = Math.min(...ways.map(j => j.changes)), c = J.changes, cost = fare(net, J.rides);
    return `${ways.length > 1 ? `<div class="ways" role="group" aria-label="Ways to get there">${ways.map((j, i) => { const on = key(j) === J.key, x = on ? J : j; return `<button class="way" data-act="way" data-i="${i}" aria-pressed="${on}"><b>${j.changes ? `Via ${esc(listed(via(j)))}` : 'No change'}</b>${seg(j)}<span>${T(x.dep)} to <strong>${T(x.arr)}</strong></span><span class="small">${j.changes ? plural(j.changes, 'change') : 'direct'}${j === best ? ', <em>gets there first</em>' : j.changes === few && best.changes > few ? ', <em>fewest changes</em>' : ''}</span></button>`; }).join('')}</div>` : ''}
      <div class="glance"><div class="gt"><span><small>Leave ${esc(f.name)}</small><b>${T(J.dep)}</b></span><span class="gm"><b>${mins(J.arr - J.dep)}</b><small>${c ? plural(c, 'change') : 'no change'}</small></span><span><small>Reach ${esc(t.name)}</small><b>${T(J.arr)}</b></span></div>${seg(J, true)}
      ${c ? `<p class="gc">${icon('change')}<span>Change at <b>${J.via.map(esc).join('</b>, then <b>')}</b></span></p>` : ''}<button class="gf" data-act="fare">${icon('ticket')}<span>${cost.total ? `About <b>${rupees(cost.total)}</b>${cost.rail ? ' second class' : ''}${cost.parts.some(p => !p.price) ? ' and one more ticket' : ''}` : 'Buy this line’s own ticket'}</span><span class="link">All fares</span></button></div>`;
  }
  function changeAt(i) {
    const w = J.legs[i].type === 'walk' ? J.legs[i] : null, a = [...J.legs.slice(0, i)].reverse().find(l => l.type !== 'walk'), b = J.legs.slice(w ? i + 1 : i).find(l => l.type !== 'walk'); if (!a || !b) return w ? walk(w, !a) : '';
    const got = net.reaches(a), go = net.leaves(b), need = w ? w.arr - w.dep : net.change(b.from), spare = Math.floor(go - got - need), freq = b.type !== 'train' && b.every, s = freq ? 'ok' : spare < 0 ? 'miss' : spare < 2 ? 'tight' : 'ok', A = net.stations[a.to].name, B = net.stations[b.from].name;
    const pf = b.type === 'train' ? platform(net, b.tr, b.day, b.from) : null, after = b.options?.find(x => net.leaves(x) > go);
    return `<li class="chg c-${s}"><span class="ci">${icon(w?.road ? 'bus' : 'change')}</span><div><b class="ct">${A === B ? `Change at ${esc(A)}` : `Get off at ${esc(A)}, ${w?.road ? 'then auto or bus' : 'then walk'} to ${esc(B)}`}</b>
      <span class="cl">${lname(a) === lname(b) && a.type === 'train' ? 'Same line, different train' : `<span class="lb" style="${lineVars(lname(a))}">${esc(lname(a).name)}</span> to <span class="lb" style="${lineVars(lname(b))}">${esc(lname(b).name)}</span>`}${pf ? `, <a href="${pfHref(pf, place(b.from).code)}">platform ${esc(pf.n.replace(',', ' or '))}</a>` : ''}</span>
      <span class="cw">Arrive ${T(got)}. ${w?.road ? `About ${Math.round(need)} min by road` : `Allow ${Math.round(need)} min to change`}.</span>
      <strong class="cs">${freq && final(b) ? `The last one leaves at ${T(b.dep)}` : freq ? `Then wait up to ${half(b.every)} min` : s === 'miss' ? 'You would miss the next train' : s === 'tight' ? `Tight: ${spare ? `${spare} min` : 'nothing'} to spare` : `${spare} min to spare`}</strong>${s === 'miss' ? `<button class="btn" data-act="fix" data-k="${b.ride}">Pick a train I can catch</button>` : s === 'tight' && after ? `<span class="cw">If you miss it, the next is the ${T(after.dep)}${T(net.leaves(after)) !== T(after.dep) ? `, coming ${T(net.leaves(after))}` : ''}.</span>` : ''}</div></li>`;
  }
  const walk = (w, start) => `<li class="chg c-ok"><span class="ci">${icon(w.road ? 'bus' : 'walk')}</span><div><b class="ct">${start ? `Start at ${esc(net.stations[w.from].name)}` : `Then go to ${esc(net.stations[w.to].name)}`}</b><span class="cw">${w.road ? `Auto or bus to ${esc(net.stations[w.to].name)}, about ${Math.round(w.arr - w.dep)} min` : `Walk to ${esc(net.stations[w.to].name)}, about ${Math.round(w.arr - w.dep)} min`}</span></div></li>`;
  function ride(l) {
    const L = lname(l), A = esc(net.stations[l.from].name), B = esc(net.stations[l.to].name), n = now(), head = `<div class="rh"><span class="rn">${icon(sym(l))}${J.rides.length > 1 ? `${word(l)} ${l.ride + 1} of ${J.rides.length}` : word(l)}${l.type === 'train' ? `<a href="#/p/${place(l.from).code}">${icon('map')}Platforms</a>` : ''}</span><b>${A} <i class="ar">→</i> ${B}</b></div>`;
    if (l.type === 'metro') {
      const d = net.metro.flat().find(q => q.line === l.line && q.dir === l.dir), ts = []; if (d.times) { let r = l.dep - .01; for (let i = 0; i < 5; i++) { const x = net.sail(d, l.a, r); if (!Number.isFinite(x)) break; ts.push(x); r = x + .01; } }
      return `<li class="rd" style="${lineAccent(L)}">${head}<a class="mrow" href="#/l/${L.id}"><span class="t"><b>${T(l.dep)}</b><small>${d.times ? '' : final(l) ? 'last train' : 'at the latest'}</small></span><span><b>Towards ${net.toward(l.line, l.dir, l.a, l.b).map(s => esc(net.stations[s].name)).join(' or ')}</b><span class="d">${d.times ? `Reaches ${B} about ${T(l.arr)}` : final(l) ? `The last one of the night. Be there a few minutes early. Reaches ${B} by ${T(l.arr)}` : `One comes about every ${half(l.every)} min. Reaches ${B} by ${T(l.arr)}`}</span></span>${icon('go')}</a>${ts.length > 1 ? `<p class="also">Then ${ts.slice(1).map(x => T(x)).join(', ')}</p>` : ''}${L.mode === 'ferry' ? `<p class="also">${L.tip ? `${esc(L.tip)} ` : ''}Boat times change with the sea and season. Ask at the jetty.</p>` : ''}</li>`;
    }
    const sel = id(l);
    return `<li class="rd" style="${lineAccent(L)}">${head}<ul class="lrows opts5">${l.options.map(o => { const s = id(o) === sel; return `<li><button class="lrow${s ? ' on' : ''}${kindCls(o.tr, o.day)}" data-act="opt" data-k="${l.ride}" data-id="${id(o)}" aria-pressed="${s}" style="${lineAccent(net.lines[o.tr.line])}">${row(net, o, n, { note: `Reaches ${B} <b>${T(net.reaches(o))}</b>` })}</button></li>`; }).join('')}</ul>
      <div class="ract"><a class="link" href="#/t/${l.tr.id}/${l.day}/${l.a}/${l.b}">See the ${T(l.dep)} train live</a><button class="btn" data-act="all" data-k="${l.ride}">See all trains</button></div></li>`;
  }
  function body() { const out = [], L = J.legs; L.forEach((l, i) => { if (l.type === 'walk') out.push(changeAt(i)); else { if (i && L[i - 1].type !== 'walk') out.push(changeAt(i)); out.push(ride(l)); } }); return `${out.join('')}<li class="fin"><span class="ci">${icon('check')}</span><div><b class="ct">Reach ${esc(t.name)}</b><span class="cw">${TT(J.arr)}, ${mins(J.arr - J.dep)} after you leave</span></div></li>`; }
  function fill(e) {
    el = e; const m = Math.floor(now()); if (m !== minute || V !== live.v) { minute = m; V = live.v; find(); }
    J = build(); if (!J) { set(el, '[data-top]', ''); set(el, '[data-legs]', `<li class="empty"><h3>No way there right now</h3>${first ? `<p>The first trip leaves at ${TT(first.dep)}.</p><button class="btn main" data-act="jump" data-t="${first.dep}">Show trips from ${TT(first.dep)}</button>` : '<p>No route between these two places was found.</p>'}</li>`); return; }
    const keep = $('.ways', el)?.scrollLeft; set(el, '[data-top]', top()); if (keep) $('.ways', el).scrollLeft = keep; set(el, '[data-legs]', body());
  }
  /* Ask for the live board where you change next. Same pace as any other screen: one station at a time. */
  function tick() {
    if (!J || from() !== null) return; const n = now(), codes = [...new Set(J.rides.filter(l => l.type === 'train' && net.leaves(l) > n - 5 && net.leaves(l) < n + 60).map(l => net.stations[l.from].code))]; if (!codes.length) return;
    if (codes.includes(live.want) && n < live.next) return; const c = codes.sort((a, b) => (asked.get(a) || 0) - (asked.get(b) || 0))[0]; asked.set(c, n); refreshBoard(net, [c], n).then(x => { if (x && el.isConnected) { minute = -1; fill(el); } });
  }
  function fares() {
    const c = fare(net, J.rides), R = c.rail, r = (n, v, s = '') => `<li class="set"><span><b>${n}</b>${s ? `<p>${s}</p>` : ''}</span><b>${v}</b></li>`;
    return `<ul class="rows">${R ? r('Second class', rupees(R.second), 'One ticket for all the local trains') + (R.first ? r('First class', rupees(R.first)) : '') + r('AC local', rupees(R.ac), 'Also valid in first class') : ''}${c.parts.map(p => r(esc(p.name), !p.price && p.max ? `Up to ₹${p.max}` : rupees(p.price), p.price ? '' : 'Sold on its own')).join('')}</ul>${R && c.parts.length ? `<p><b>Altogether about ${rupees(c.total)}</b> with a second class ticket.</p>` : ''}<p class="small muted">Single tickets, worked out from the distance and the published fares. The ticket window or app has the exact price.${net.city.fareNote ? ` ${esc(net.city.fareNote)}` : ''}</p>`;
  }
  return {
    fill, tick, fares, get trip() { return J; },
    act(k, x) {
      const again = q => { minute = minute || -1; fill(el); if (q) $(q, el)?.focus({ preventScroll: true }); };
      if (k === 'way') { pick = key(ways[+x.dataset.i]); pins = {}; again(`[data-act=way][data-i="${x.dataset.i}"]`); }
      const pin = (r, l) => { pins = Object.fromEntries(Object.entries(pins).filter(([q]) => +q < r)); pick = J.key; pins[r] = l; again(`[data-act=opt][data-k="${r}"][aria-pressed=true]`); };
      if (k === 'opt') { const r = +x.dataset.k, l = J.rides[r].options.find(o => id(o) === x.dataset.id); if (l) pin(r, l); }
      if (k === 'fix') { const r = +x.dataset.k, l = next(J.rides[r], J.rides[r].ready, 1)[0]; if (l) pin(r, l); }
      if (k === 'all') { const r = +x.dataset.k, l = J.rides[r]; allTrains(ctx, `${net.stations[l.from].name} to ${net.stations[l.to].name}`, { from: [l.from], to: [l.to], at: l.ready, chosen: id(l), pick: y => pin(r, y) }); }
    },
  };
}
/* Buses that pass both stations. Their times are not published anywhere, so none are shown. */
export async function buses(ctx, f, t) {
  const B = await ctx.loadBuses(), { net } = ctx, codes = p => p.members.map(m => net.stations[m].code), F = codes(f), G = codes(t), L = B.filter(b => F.some(c => b.at.has(c)) && G.some(c => b.at.has(c))); if (!L.length) return '';
  const a = net.stations[f.members[0]], b = net.stations[t.members[0]], km = Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 105) * 1.35;
  return `<div class="section"><h2>Or by bus</h2><p class="small muted">These pass near both stations. Ordinary bus about ${busFare(km)}. Bus times are not published, so ask at the stop.</p><ul class="rows">${L.slice(0, 8).map(busRow).join('')}</ul></div>`;
}
export const busRow = b => `<li class="busr"><span class="bn">${esc(b.no)}</span><span><b>${esc(b.a)}</b> <i class="ar">→</i> <b>${esc(b.b)}</b><span class="small muted" style="display:block">${b.op === 'BEST' ? 'BEST' : b.op === 'TMT' ? 'Thane bus' : b.op === 'NMMT' ? 'Navi Mumbai bus' : 'Mira-Bhayandar bus'}${/^A/.test(b.no) ? ', AC' : ''}</span></span></li>`;
