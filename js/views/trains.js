/* Trains between two stations: which platform, fast or slow, AC or not, where each one
   is, and the ones that have already gone (or should have, if they are not running late). */
import { times, reduced, paceTag, kindCls, kindTag, lateStrip, lateWait, esc, icon, $, T, TT, mins, plural, dateShort, trainCard, patch, set, sheet, toast, boardCard, header } from '../ui.js';
import { store, save, rememberTrip } from '../store.js';
import { saw } from '../people.js';
import { dayOf, dowOf, dateOf } from '../engine.js';
import { planSvg } from '../plan.js';
import { live, liveText, refreshBoard, progress, perhaps, leftAt } from '../live.js';
import { changes, buses } from './change.js';
import { allTrains } from './all.js';
import { fare, rupees } from '../fares.js';
import { HOLIDAYS } from '../config.js';
import { missing } from './pages.js';
import { approach } from '../approach.js';
import { look, way, atPlatform, follow, windowHtml, postcard } from '../world/window.js';

const picked = { pace: null, kind: null };                                 // filters stay on while the app is open
/* Split departures into gone and still to come, in the order they really run. */
export function split(net, list, now) {
  const seen = list.map(l => { const state = progress(net, l, now); return { l, exp: (state === 'left' ? leftAt(net, l) : null) ?? l.dep + net.delay(l.tr, l.day), state }; });
  return { left: seen.filter(x => x.state === 'left' && now - x.exp < 170).sort((a, b) => b.exp - a.exp), ahead: seen.filter(x => x.state !== 'left').sort((a, b) => a.exp - b.exp) };
}
/* Stations to ask for a live board: yours, then others these trains pass, in case the server does not cover yours. */
export const boards = (net, list, here) => { const own = here.map(s => net.stations[s].code), t = list[0]; if (!t) return own; const P = t.tr.pat.stops; return [net.stations[t.from].code, ...own, ...P.map((s, i) => [Math.abs(i - t.a), net.stations[s].code]).sort((a, b) => a[0] - b[0]).slice(1, 7).map(x => x[1])]; };

export function tripView(ctx, [a, b, hub, at]) {
  const { net, now } = ctx, f = net.place(a), t = net.place(b); if (!f || !t || f === t) return missing('Those two stations do not make a trip');
  rememberTrip(f.code, t.code); saw(ctx, 'trip', f.code, t.code); const via = net.place(hub), go = via && Math.abs(+at - now()) < 2880 ? +at : 0, direct = !via && net.hasDirect(f, t); let el, asked = false, born = performance.now(), moved = 0, old = [], cost = null, leaveAt = null, more = 10, early = 4, minute = -1, open = false; const C = changes(ctx, f, t, () => leaveAt, via, go);
  const start = () => leaveAt ?? now(), isSaved = () => store.saved.some(s => s.includes(f.code) && s.includes(t.code));
  const filter = l => { const p = net.pace(l.tr, l.a, l.b) === 'Slow' ? 'slow' : 'fast', k = net.isAC(l.tr, l.day) ? 'ac' : 'non'; return (!picked.pace || picked.pace === p) && (!picked.kind || picked.kind === k); };
  function note() {
    const d = dayOf(start()), md = dateOf(d).toISOString().slice(5, 10); if (net.holiday(d)) return `${HOLIDAYS[md] || 'Holiday'}: fewer trains today.`; return dowOf(d) === 0 ? 'Sunday timetable. Some weekday trains do not run.' : '';
  }
  const chip = (act, k, on, txt) => `<button class="chip${k === 'ac' ? ' ac' : ''}" data-act="${act}" data-k="${k}" aria-pressed="${on}">${txt}</button>`;
  const chips = () => `<button class="chip" data-act="when" aria-pressed="${leaveAt !== null}">${icon('clock')}${leaveAt === null ? 'Now' : `${dayOf(leaveAt) === dayOf(now()) ? '' : `${dateShort(dayOf(leaveAt)).slice(0, 3)} `}${TT(leaveAt)}`}</button>${direct ? chip('pace', 'fast', picked.pace === 'fast', 'Fast') + chip('pace', 'slow', picked.pace === 'slow', 'Slow') + chip('kind', 'ac', picked.kind === 'ac', `${icon('snow')}AC`) + chip('kind', 'non', picked.kind === 'non', 'Non-AC') : ''}`;
  function draw() {
    const n = note();
    el.innerHTML = `<div class="sky">${header(`${esc(f.name)} <span aria-label="to">→</span> ${esc(t.name)}`, `<span data-clock></span>`, `<button class="icon" data-act="swap" aria-label="Swap direction">${icon('swap')}</button><button class="icon" data-act="save" aria-pressed="${isSaved()}" aria-label="${isSaved() ? 'Remove from your routes' : 'Save to your routes'}">${icon('star').replace('class="i"', `class="i"${isSaved() ? ' style="fill:currentColor"' : ''}`)}</button>`, 'boardy')}</div>
      <div class="page"><div class="pad"><div class="chips" role="group" aria-label="Filter trains">${chips()}</div><div class="cols${direct ? '' : ' chain'}">${n ? `<p class="note warn">${icon('info')}<span>${n}</span></p>` : ''}
      ${direct ? `<section class="cmain"><div data-near hidden></div><div data-late></div><div data-quick></div><div class="bar"><h2>${leaveAt === null ? 'Coming next' : `From ${TT(leaveAt)}`}</h2><span class="small muted" data-src></span></div><ul class="cards next"></ul><div data-none></div><div class="pair"><button class="btn" data-act="more" hidden>Show 10 more</button><button class="btn" data-act="past" hidden aria-expanded="false">${icon('back')}Already left</button><button class="btn" data-act="allday">${icon('clock')}All trains, any day</button></div><div data-left hidden><div class="bar"><h2>Already left</h2><button class="link" data-act="early">Show earlier</button></div><ul class="cards past"></ul></div><p class="small muted" data-day></p></section>`
        : `<div class="ctop"><p class="small muted src" data-src></p><div data-top></div></div><ol class="line" data-legs></ol>`}<aside class="cside">${direct ? '<button class="gf alone" data-act="fare"></button><div data-plan></div>' : ''}<div data-bus></div>${windowHtml()}</aside></div></div></div>`;
    look(direct ? atPlatform(f, now) : way(f, t, now())); follow(el, now);
    if (direct) { const d = dayOf(start() - 180) * 1440 + 180, all = net.departures(f.members, d, d + 1440, t.members); if (all.length) { cost = fare(net, [all[0]]); set(el, '[data-act=fare]', `${icon('ticket')}<span>About <b>${rupees(cost.rail.second)}</b> second class, <b>${rupees(cost.rail.ac)}</b> AC</span><span class="link">All fares</span>`); $('[data-day]', el).textContent = `${plural(all.length, 'direct train')} ${dayOf(start()) === dayOf(now()) ? 'today' : 'that day'}. First ${TT(all[0].dep)}, last ${TT(all.at(-1).dep)}.`; } } 
    if (direct) ctx.loadPlans().then(P => { const k = f.members.map(m => net.stations[m].code).find(c => P[c]); if (k && el.isConnected) set(el, '[data-plan]', `<h2>Platforms at ${esc(f.name)}</h2>${planSvg(net, f, P[k], '')}`); }, () => {});
    buses(ctx, f, t).then(h => { if (h && el.isConnected) set(el, '[data-bus]', h); }, () => {}); fill();
  }
  /* No live answer for this station yet. After three seconds it stops waiting: the timetable is enough. */
  const waiting = () => direct && !asked && leaveAt === null && store.liveData && !live.only && navigator.onLine !== false && !/limit|fail/.test(live.state) && live.board?.place !== f && performance.now() - born < 3000;
  /* If a live answer moves the list or puts another train first, a tap meant for one train must not open another. */
  /* Which train was where just before the list last changed: a tap meant for one must not open another that slid under the finger. */
  const spot = () => [...($('.next', el)?.children || [])].slice(0, 8).map(x => { const r = x.getBoundingClientRect(); return [$('a', x)?.getAttribute('href'), r.top, r.bottom]; });
  const slid = e => { const a = e.target.closest('.next a'); if (!a || !e.detail || performance.now() - moved > 350) return false; const was = old.find(x => e.clientY >= x[1] && e.clientY <= x[2]); return was ? was[0] !== a.getAttribute('href') : e.clientY < old[0][1]; };
  function fill() { const was = direct ? spot() : []; lay(); if (was.length && spot().some((x, i) => x[0] !== was[i]?.[0] || Math.abs(x[1] - was[i][1]) > 24)) { old = was; moved = performance.now(); } }
  function lay() {
    const n = now(); set(el, '[data-clock]', `${dateShort(dayOf(n))}, ${TT(n)}`); set(el, '[data-src]', esc(leaveAt === null ? liveText(n) : 'By timetable'));
    if (!direct) { C.fill(el); return; } if (Math.floor(n) !== minute) { minute = Math.floor(n); faster(); }
    const all = net.departures(f.members, leaveAt === null ? n - 180 : leaveAt, start() + 240, t.members), L = all.filter(filter);
    const { left, ahead } = leaveAt === null ? split(net, L, n) : { left: [], ahead: L.map(l => ({ l, exp: l.dep + net.delay(l.tr, l.day), state: l.dep < n ? progress(net, l, n) : 'ahead' })) };
    const reach = x => leaveAt !== null || !store.walk || x.exp >= n + store.walk, arr = x => x.l.arr + net.delay(x.l.tr, x.l.day), best = ahead.filter(x => reach(x) && net.going(x.l) && !perhaps(net, x.l, n)).reduce((p, x) => !p || arr(x) < arr(p) ? x : p, null);
    let soonest = Infinity; const beat = new Map(); for (let i = ahead.length - 1; i >= 0; i--) { if (!net.going(ahead[i].l)) continue; if (soonest < arr(ahead[i])) beat.set(ahead[i], soonest); soonest = Math.min(soonest, arr(ahead[i])); }
    set(el, '[data-late]', leaveAt === null ? lateStrip(ahead, n) || (waiting() ? lateWait() : '') : ''); const past = $('[data-left]', el), pb = $('[data-act=past]', el); past.hidden = !left.length || !open; pb.hidden = !left.length; pb.setAttribute('aria-expanded', open); approach($('[data-near]', el), net, leaveAt === null ? ahead.find(x => !perhaps(net, x.l, n) && net.going(x.l) && x.state !== 'left')?.l : null, n); patch($('.past', el), (open ? left.slice(0, early) : []).map(x => trainCard(x.l, n, { state: 'left' }))); $('[data-act=early]', el).hidden = left.length <= early;
    // live trains to your stop that the timetable does not have
    const plain = leaveAt === null && !picked.pace && !picked.kind && live.board?.place === f ? live.extra.filter(r => r.goal === t && r.type !== 'departed' && r.exp > n - 3) : [];
    const cards = [...ahead.map(x => [x.exp, () => trainCard(x.l, n, { state: x.state, first: x === best, beaten: beat.get(x), soon: !reach(x), asking: waiting() })]), ...plain.map(r => [r.exp, () => boardCard(r, n)])].sort((x, y) => x[0] - y[0]);
    patch($('.next', el), cards.slice(0, more).map(x => x[1]())); $('[data-act=more]', el).hidden = ahead.length <= more;
    if (ahead.length) set(el, '[data-none]', ''); else { const next = net.departures(f.members, start(), start() + 1440, t.members).find(filter); set(el, '[data-none]', `<div class="empty"><h3>No ${picked.pace || picked.kind ? 'trains like that' : 'trains'} in the next 4 hours</h3>${next ? `<p>The next one leaves at ${TT(next.dep)}.</p>` : ''}${picked.pace || picked.kind ? '<button class="btn main" data-act="clear">Show all trains</button>' : next ? `<button class="btn main" data-act="jump" data-t="${next.dep}">Show trains from ${TT(next.dep)}</button>` : ''}</div>`); }
  }
  /* A slow train to a big station and a fast one from there often beats every direct train. Show the next few. */
  function faster() {
    if (picked.pace === 'slow' || picked.kind) { set(el, '[data-quick]', ''); return; }
    const from = start() + (leaveAt === null ? store.walk : 0), name = l => net.stations[l.to].name, link = j => `#/go/${f.code}/${t.code}/via/${net.stations[j.rides[0].to].place.code}/${Math.floor(j.dep)}`;
    let L = net.relay(f, t, from).slice(0, 2); if (!L.length) { const d = net.departures(f.members, from - 90, from + 240, t.members).filter(l => net.leaves(l) >= from).reduce((m, l) => Math.min(m, net.reaches(l)), Infinity), j = net.ways(f, t, from).find(x => x.changes && x.arr <= d - 5); if (j) L = [{ ...j, gain: d - j.arr }]; }
    const leg = l => `<span class="rl${l.type === 'train' ? kindCls(l.tr, l.day) : ''}"><span class="rt">${times(l.dep, net.leaves(l))}</span><span>${l.type === 'train' ? `${paceTag(net.pace(l.tr, l.a, l.b))}${kindTag(l.tr, l.day)}` : esc(net.lines[l.line].name)} to ${esc(name(l))}</span></span>`;
    set(el, '[data-quick]', L.length ? `<section class="quick"><div class="bar"><h2>Faster with a change</h2></div><ul class="rows">${L.map(j => `<li><a class="relay" href="${link(j)}"><span class="rlegs">${j.rides.map(leg).join('')}</span><span class="rr"><small>Reach</small><b>${T(j.arr)}</b><em>${Number.isFinite(j.gain) ? `${mins(j.gain)} sooner` : 'No direct train'}</em></span>${icon('go')}</a></li>`).join('')}</ul></section>` : '');
  }
  function fares() { sheet('What it costs', direct ? fareList(cost) : C.fares(), true); }
  function when() {
    const iso = new Date(Math.floor(start()) * 60000).toISOString(), d = sheet('When are you leaving?', `<label class="field"><span>Day</span><input class="input" type="date" value="${iso.slice(0, 10)}"></label><label class="field"><span>Time</span><input class="input" type="time" value="${iso.slice(11, 16)}"></label><p class="note warn" role="alert" hidden></p><button class="btn main" data-ok>Show trains</button><button class="btn quiet" data-now>Leave now</button>`, true);
    const go = v => { leaveAt = v; more = 10; d.close(); draw(); scrollTo(0, 0); };
    $('[data-now]', d).onclick = () => go(null);
    $('[data-ok]', d).onclick = () => { const [x, y] = [...d.querySelectorAll('input')].map(i => i.value), v = Date.parse(`${x}T${y}:00Z`) / 60000; if (!Number.isFinite(v)) { const n = $('.note', d); n.hidden = false; n.textContent = 'Enter both a day and a time.'; $('input', d).focus(); return; } go(v); };
  }
  return {
    title: `${f.name} to ${t.name}`, tab: 'route', air: 'platform', up: via ? `#/go/${f.code}/${t.code}` : '#/', mount(e) { el = e; el.addEventListener('click', x => { if (slid(x)) { x.preventDefault(); x.stopPropagation(); } }, true); draw(); this.tick(); },
    tick() {
      fill(); if (leaveAt !== null) return; if (!direct) { C.tick(); return; }
      const first = net.departures(f.members, now() - 20, now() + 90, t.members);
      if (first.length) refreshBoard(net, boards(net, first, f.members), now()).then(c => { if (!asked && !live.busy && (live.state !== 'off' || live.board)) { asked = true; c = true; } if (c && el.isConnected) fill(); });
    },
    act(k, x) {
      if (k === 'postcard') postcard(now());
      if (k === 'pace' || k === 'kind') { picked[k] = picked[k] === x.dataset.k ? null : x.dataset.k; more = 10; el.querySelectorAll(`[data-act=${k}]`).forEach(c => c.setAttribute('aria-pressed', picked[k] === c.dataset.k)); minute = -1; fill(); }
      if (k === 'clear') { picked.pace = picked.kind = null; draw(); }
      if (k === 'more') { more += 15; fill(); } if (k === 'early') { early += 10; fill(); } if (k === 'past') { open = !open; fill(); if (open) $('[data-left]', el).scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); }
      if (k === 'allday') allTrains(ctx, `${f.name} to ${t.name}`, { from: f.members, to: t.members, keep: filter, at: leaveAt ?? undefined, empty: 'No trains like that. Clear the filters to see more.' });
      if (k === 'fare') fares(); if (!direct) C.act(k, x);
      if (k === 'jump') { leaveAt = +x.dataset.t; draw(); scrollTo(0, 0); } if (k === 'when') when();
      if (k === 'swap') ctx.replace(`#/go/${t.code}/${f.code}`);
      if (k === 'save') { const old = store.saved; if (isSaved()) { save({ saved: old.filter(s => !(s.includes(f.code) && s.includes(t.code))) }); toast('Removed from your routes', 'Undo', () => { save({ saved: old }); if (el.isConnected) draw(); }); } else { const pm = now() % 1440 >= 840; save({ saved: [...old, store.flip && pm ? [t.code, f.code] : [f.code, t.code]] }); toast('Saved to your routes'); } draw(); $('[data-act=save]', el).focus({ preventScroll: true }); }
    },
  };
}
const fareList = c => { const r = (n, v, s = '') => `<li class="set"><span><b>${n}</b>${s ? `<p>${s}</p>` : ''}</span><b>${v}</b></li>`, R = c.rail; return `<ul class="rows">${r('Second class', rupees(R.second))}${R.first ? r('First class', rupees(R.first)) : ''}${r('AC local', rupees(R.ac), 'Also valid in first class')}</ul><p class="small muted">Single tickets, worked out from the distance and the published fares. The ticket window or app has the exact price.</p>`; };
