/* Home: your route. Everything on it is worked out from the two stations on the
   yellow board, the clock and the day of the week. */
import { esc, icon, $, T, TT, until, mins, plural, dateLine, trainRow, metroRow, legChips, lineAccent, mr, toast, sheet, choosePlace, trainName, tags, trainHref, lineVars, locate, locateError } from '../ui.js';
import { store, save, remember } from '../store.js';
import { dayOf } from '../engine.js';
import { Scene, describe } from '../scene.js';
import { CityMap } from '../map.js';
import { live, liveText, refresh } from '../live.js';
import { HOLIDAYS } from '../config.js';
import { rideHtml, rideTick, startRide } from './ride.js';

let filter = 'all', leaveAt = null, sel = null;
export function setTrip(from, to, now) { save({ from, to }); sel = null; leaveAt = null; if (from) remember(from); if (to) remember(to); }
export const routeIds = (net, l) => { if (l.type === 'metro') { const f = net.metro.find(p => p[0].line === l.line)[l.dir].full; return f.slice(l.a, l.b + 1); } const P = l.tr.pat; return P.full.slice(P.stopAt[l.a], P.stopAt[l.b] + 1); };
const legLine = (net, l) => net.lines[l.type === 'metro' ? l.line : l.tr.line];
const idOf = j => j.legs.map(l => l.type === 'train' ? `${l.tr.id}@${l.day}` : l.type === 'metro' ? `m${l.line}` : 'w').join('_');

export function steps(net, j) {
  return `<ol class="rows">${j.legs.map(l => {
    const a = esc(net.stations[l.from].name), b = esc(net.stations[l.to].name);
    if (l.type === 'walk') return `<li class="row"><span class="t">${icon('walk')}</span><span><span class="n">${a === b ? `Change at ${a}` : `Walk to ${b}`}</span><span class="d" style="display:block">Allow about ${Math.round(l.arr - l.dep)} minutes</span></span></li>`;
    if (l.type === 'metro') return `<li><a class="row" href="#/l/${net.lines[l.line].id}" style="${lineAccent(net.lines[l.line])}"><span class="t">${T(l.dep)}<small>about</small></span><span><span class="n"><span class="lb" style="${lineVars(net.lines[l.line])}">${esc(net.lines[l.line].name)}</span>To ${esc(net.stations[l.end].name)}</span><span class="d" style="display:block">${a} to ${b}, ${plural(l.b - l.a, 'stop')}, ${mins(l.arr - l.dep)}. A train about every ${l.every} min</span></span>${icon('go')}</a></li>`;
    return `<li><a class="row" href="${trainHref(l)}" style="${lineAccent(net.lines[l.tr.line])}"><span class="t">${T(l.dep)}</span><span><span class="n"><span class="pace ${net.pace(l.tr, l.a, l.b) === 'Slow' ? 'S' : 'F'}">${{ Fast: 'F', Slow: 'S', 'Semi-fast': 'SF' }[net.pace(l.tr, l.a, l.b)]}</span>${esc(trainName(l.tr, l.a, l.b))}${tags(l.tr, l.day)}</span><span class="d" style="display:block">${a} to ${b}, arrives ${T(l.arr)}, ${plural(l.b - l.a, 'stop')}</span></span>${icon('go')}</a></li>`;
  }).join('')}</ol>`;
}

export function routeView(ctx) {
  const { net, now } = ctx; let el, scene, map, list = [], cur, key = '', minute = -1;
  const from = () => store.from && net.place(store.from), to = () => store.to && net.place(store.to);
  const start = () => leaveAt ?? now();

  function board() {
    const f = from(), t = to(), saved = f && t && store.saved.some(s => s[0] === f.code && s[1] === t.code || s[1] === f.code && s[0] === t.code);
    const st = (p, w, q) => `<button class="stn ${p ? '' : 'ask'}" data-act="${w}" aria-label="${p ? `${w === 'from' ? 'From' : 'To'} ${esc(p.name)}. Change station` : q}">${p ? `${mr(p)}<span class="en">${esc(p.name)}</span>` : `<span class="en">${q}</span>`}</button>`;
    return `<header class="board" id="board"><div class="top"><span>${dateLine(dayOf(now()))}, <span data-clock>${TT(now())}</span></span><span style="display:flex">${f && t ? `<button class="icon" data-act="save" aria-pressed="${!!saved}" aria-label="${saved ? 'Remove from saved routes' : 'Save this route'}">${icon('star').replace('class="i"', `class="i"${saved ? ' style="fill:currentColor"' : ''}`)}</button>` : ''}<a class="icon" href="#/settings" aria-label="Settings">${icon('gear')}</a></span></div>
    <h1 class="sr">${f && t ? `${esc(f.name)} to ${esc(t.name)}` : 'Your route'}</h1><div class="route"><span class="rail" aria-hidden="true"><i></i></span>${st(f, 'from', 'Where from?')}${st(t, 'to', 'Where to?')}${f || t ? `<button class="icon swap" data-act="swap" aria-label="Swap direction">${icon('swap')}</button>` : ''}</div></header>`;
  }
  function notes() {
    const d = dayOf(start()), out = [], dt = new Date(d * 864e5), md = dt.toISOString().slice(5, 10);
    if (net.holiday(d)) out.push(`${HOLIDAYS[md] ? `${HOLIDAYS[md]}: showing` : 'Showing'} the holiday timetable, with fewer trains.`);
    else if (new Date(d * 864e5).getUTCDay() === 0) out.push('Sunday timetable. Some weekday trains do not run, and maintenance blocks are common. Check before you leave.');
    return out.map(n => `<p class="note warn">${icon('info')}<span>${n}</span></p>`).join('');
  }
  function data() {
    const f = from(), t = to(), at = start(), earliest = leaveAt ? at : at + store.walk;
    const r = net.journeys(f, t, at - (leaveAt ? 0 : .99), 60); let L = r.list;
    if (r.direct) { if (filter === 'fast') L = L.filter(j => net.pace(j.legs[0].tr, j.legs[0].a, j.legs[0].b) !== 'Slow'); if (filter === 'ac') L = L.filter(j => net.isAC(j.legs[0].tr, j.legs[0].day)); }
    list = L; list.direct = r.direct; list.all = r.list.length;
    const ok = L.filter(j => j.dep >= earliest - 1e-6 || j.legs[0].type === 'metro'), pick = L.find(j => idOf(j) === sel) || ok[0] || L[0];
    list.best = ok.reduce((a, j) => !a || j.arr < a.arr ? j : a, null); list.earliest = earliest; cur = pick;
  }
  function stage() {
    if (!cur) return '';
    const l = cur.legs.find(x => x.type !== 'walk'), line = legLine(net, l), walk = cur.legs[0].type === 'walk' ? cur.legs[0] : null;
    if (l.type === 'metro') return `<section class="stage" style="${lineAccent(line)}"><div class="head"><div><p class="lead">A train about every</p><p class="count">${String(l.every).replace('.5', '½')}<small>min</small></p></div><div class="who"><b>${esc(line.name)}</b><span class="lead">towards ${esc(net.stations[l.end].name)}</span></div></div><p class="say">From ${esc(net.stations[l.from].name)}. ${cur.changes ? `Reaches ${esc(net.stations[l.to].name)} in about ${mins(l.arr - l.dep)}` : `Ride about ${mins(l.arr - l.dep)}`}.</p><p class="src" style="padding-bottom:16px">Metro lines publish how often trains run, not exact times</p></section>`;
    return `<section class="stage" style="${lineAccent(line)}" aria-label="Your next train"><div class="head"><div><p class="lead" data-lead></p><p class="count" data-count></p></div><div class="who"><b>${esc(trainName(l.tr, l.a, l.b))}</b><span class="lead">${T(l.dep)} from ${esc(net.stations[l.from].name)}</span></div></div>
      <canvas class="scene" role="img" aria-label="The train moving along its route"></canvas><p class="say" data-say></p><p class="src" data-src></p>
      <div class="acts"><button class="btn main" data-act="ride">${icon('train')}I’m on this train</button><a class="btn" href="${trainHref(l)}">All stops</a></div></section>${walk ? `<p class="small muted">Walk ${Math.round(walk.arr - walk.dep)} min to ${esc(net.stations[l.from].name)} first.</p>` : ''}`;
  }
  function rows() {
    if (list.direct) {
      const vis = list.filter(j => j.dep >= start() - .99).slice(0, 14);
      if (!vis.length) return empty();
      return `<ul class="rows" data-rows>${vis.map(j => trainRow({ ...j.legs[0] }, now(), { dest: true, id: idOf(j), on: j === cur, beaten: j.beaten && j.beaten < j.arr ? j.beaten : 0, first: j === list.best, soon: !leaveAt && store.walk > 0 && j.dep < list.earliest })).join('')}</ul>`;
    }
    if (!list.length) return empty();
    return `<ul class="rows" data-rows>${list.map(j => { const m = j.rides.every(r => r.type === 'metro'); return `<li><button class="row${j === cur ? ' on' : ''}" data-act="sel" data-id="${idOf(j)}" aria-pressed="${j === cur}"><span class="t">${m ? mins(j.arr - j.dep).replace(' min', '<small>minutes</small>') : `${T(j.dep)}<small>${T(j.arr)}</small>`}</span><span><span class="n">${j.changes ? plural(j.changes, 'change') : 'Direct'}${m ? '' : `, ${mins(j.arr - j.dep)}`}</span>${legChips(j)}</span><span class="in">${m ? '' : until(j.dep, now())}</span></button></li>`; }).join('')}</ul>`;
  }
  function empty() {
    if (list.all) return `<div class="empty"><h2>No ${filter === 'ac' ? 'AC' : 'fast'} trains in the next 3 hours</h2><button class="btn" data-act="f-all">Show all trains</button></div>`;
    const f = from(), t = to(), n = net.hasDirect(f, t) ? net.departures(f.members, start(), start() + 1440, t.members)[0] : net.plan(f, t, start() + 240, 1)[0];
    return `<div class="empty"><h2>No trains right now</h2><p>${n ? `The next one leaves ${esc(f.name)} at ${TT(n.dep)}.` : 'No route between these two stations was found in the timetable.'}</p>${n ? `<button class="btn" data-act="jump" data-t="${n.dep}">Show trains from ${TT(n.dep)}</button>` : ''}</div>`;
  }
  function lastTrain() {
    if (!list.direct) return ''; const f = from(), t = to(), d = dayOf(start() - 180) * 1440 + 180;
    const day = net.departures(f.members, d, d + 1440, t.members); if (!day.length) return '';
    return `<p class="small muted">First train ${TT(day[0].dep)}, last ${TT(day[day.length - 1].dep)}. ${plural(day.length, 'direct train')} ${net.sundayTimes(dayOf(d)) ? 'on this holiday timetable' : 'today'}.</p>`;
  }
  const chips = () => `<div class="chips" role="group" aria-label="Filter trains"><button class="chip" data-act="when" aria-pressed="${leaveAt !== null}">${icon('clock')}${leaveAt === null ? 'Leave now' : `${dayOf(leaveAt) === dayOf(now()) ? '' : `${dateLine(dayOf(leaveAt)).split(' ')[0]} `}${TT(leaveAt)}`}</button>${list.direct ? ['all', 'fast', 'ac'].map(k => `<button class="chip" data-act="f-${k}" aria-pressed="${filter === k}">${{ all: 'All trains', fast: 'Fast', ac: 'AC' }[k]}</button>`).join('') : ''}</div>`;
  const savedChips = () => store.saved.length > 1 || (store.saved.length === 1 && !(store.saved[0].includes(store.from) && store.saved[0].includes(store.to))) ? `<div class="chips" role="group" aria-label="Saved routes">${store.saved.map(([a, b], i) => net.place(a) && net.place(b) ? `<button class="chip" data-act="open" data-i="${i}" aria-pressed="${(a === store.from && b === store.to) || (b === store.from && a === store.to)}">${esc(net.place(a).name)} – ${esc(net.place(b).name)}</button>` : '').join('')}</div>` : '';

  function draw() {
    scene?.stop(); map?.stop(); scene = map = null; minute = Math.floor(now());
    if (store.ride && ctx.ride()) { el.innerHTML = rideHtml(ctx); afterRide(); return; }
    const f = from(), t = to();
    if (!f || !t) {
      el.innerHTML = `${board()}<div class="pad two"><div><div class="section" style="margin-top:20px"><h2>${f || t ? 'Now pick the other station' : 'Set your daily route'}</h2><p class="muted">The app then shows your next trains, where each one is, and when to get off. It works without internet.</p>
        <button class="btn main" data-act="${f ? 'to' : 'from'}">${f ? 'Choose where you’re going' : 'Choose your station'}</button>${f ? '' : `<button class="btn quiet" data-act="near">${icon('pin')}Start from the nearest station</button>`}</div>
        <div class="section"><h2>Or try one</h2><ul class="rows">${[['BVI', 'CCG'], ['TNA', 'CSMT'], ['PNVL', 'CSMT'], ['KYN', 'ADH'], ['VR', 'DDR']].map(([a, b]) => `<li><button class="pick" data-act="try" data-a="${a}" data-b="${b}"><b>${esc(net.place(a).name)} to ${esc(net.place(b).name)}</b>${icon('go')}</button></li>`).join('')}</ul></div></div>
        <div class="section side"><h2>All of Mumbai, moving</h2><a class="mini" href="#/map" aria-label="Open the live map"><canvas></canvas></a></div></div>`;
      map = new CityMap($('.mini canvas', el), net, now); return;
    }
    data();
    el.innerHTML = `${board()}<div class="pad two"><div class="stack" style="padding-top:12px;grid-template-columns:minmax(0,1fr)">${savedChips()}${chips()}${notes()}<div data-stage>${stage()}</div>
      ${cur && !list.direct ? `<div class="section" style="margin-top:8px"><h2>Your trip, step by step</h2><div data-steps>${steps(net, cur)}</div></div>` : ''}
      <div class="section" style="margin-top:8px"><header><h2>${list.direct ? 'Next trains' : 'Ways to go'}</h2></header>${rows()}${lastTrain()}</div></div>
      <div class="section side" style="margin-top:12px"><header><h2>Your route now</h2><a class="link" href="#/map">Full map</a></header><a class="mini" href="#/map" aria-label="Open the live map"><canvas></canvas></a><p class="small muted">Trains going your way, placed by ${live.state === 'on' ? 'live delays and the timetable' : 'the timetable'}.</p></div></div>`;
    after();
  }
  function after() {
    const l = cur?.legs.find(x => x.type !== 'walk'), c = $('.scene', el);
    if (c && l.type === 'train') { scene = new Scene(c, net, now); scene.show(l.tr, l.day, l.a, l.b); }
    const mc = $('.mini canvas', el);
    if (mc && cur) {
      const rides = cur.rides, route = rides.map(r => ({ ids: routeIds(net, r), ends: [r.from, r.to], color: legLine(net, r).color }));
      const pairs = new Set(route.flatMap(r => r.ids.slice(1).map((s, i) => `${r.ids[i]},${s}`)));
      map = new CityMap(mc, net, now, { route, keep: r => { const P = r.tr.pat; let i = 0; while (i < P.km.length - 2 && r.km > P.km[i + 1]) i++; return pairs.has(`${P.full[i]},${P.full[i + 1]}`); }, pad: [34, 30, 26, 30] });
      map.bounds = route.flatMap(r => r.ids); map.fit(map.bounds, true); if (l.type === 'train') map.picked = { tr: l.tr, day: l.day };
    }
    tick();
  }
  function afterRide() { const c = $('.scene', el), r = ctx.ride(); if (c && r) { scene = new Scene(c, net, now); scene.show(r.tr, r.day, r.a, r.b); } rideTick(ctx, el); }
  function tick() {
    const n = now(), c = $('[data-clock]', el); if (c) c.textContent = TT(n);
    if (store.ride) { if (!ctx.ride()) { save({ ride: null }); draw(); } else rideTick(ctx, el); return; }
    const l = cur?.legs.find(x => x.type !== 'walk');
    if (l?.type === 'train' && $('[data-count]', el)) {
      const late = net.delay(l.tr, l.day), left = l.dep + late - n, C = $('[data-count]', el), set = (q, h) => { const e = $(q, el); if (e.innerHTML !== h) e.innerHTML = h; };
      if (left < -.98 && !sel) { draw(); return; }
      set('[data-count]', left < 0 ? 'Gone' : left < 1 ? 'Now' : left < 60 ? `${Math.floor(left)}<small>min</small>` : left < 1440 ? `${T(l.dep + late)}` : esc(dateLine(dayOf(l.dep)).split(' ')[0]));
      set('[data-lead]', left < 0 ? 'Left your station' : left < 60 ? 'Leaves in' : 'Leaves at');
      const slack = l.dep + late - store.walk - n;
      set('[data-say]', `${describe(net, l.tr, l.day, n)}.${store.walk && left > 0 && !leaveAt ? ` <b>${slack >= 1 ? `Start walking in ${Math.floor(slack)} min.` : slack > -1 ? 'Start walking now.' : 'Too close to catch on foot.'}</b>` : ''}`);
      set('[data-src]', `${live.state === 'on' && live.info?.has(`${l.tr.no}|${l.day}`) ? '<i class="pulse"></i>' : ''}${esc(!store.live ? 'Position by timetable' : live.state === 'on' && !live.info?.has(`${l.tr.no}|${l.day}`) ? 'By timetable. No live report for this train' : liveText(n))}`);
    }
    if (Math.floor(n) !== minute && !document.querySelector('dialog')) { const y = scrollY, had = document.activeElement?.dataset?.id; draw(); scrollTo(0, y); if (had) $(`[data-id="${had}"]`, el)?.focus({ preventScroll: true }); }
    if (from()) refresh(net, net.stations[l?.from ?? from().i].code, n).then(ch => { if (ch && el?.isConnected) draw(); });
  }
  const choose = (w, other) => choosePlace(w === 'from' ? 'Where from?' : 'Where to?', p => { const o = w === 'from' ? to() : from(); setTrip(w === 'from' ? p.code : store.from, w === 'to' ? p.code : store.to); if (o === p) save(w === 'from' ? { to: null } : { from: null }); draw(); scrollTo(0, 0); }, other);

  return {
    title: 'Your route', tab: 'route',
    mount(e) { el = e; draw(); }, tick, unmount() { scene?.stop(); map?.stop(); },
    act(a, b) {
      if (a === 'from' || a === 'to') choose(a);
      else if (a === 'swap') { b.classList.add('turn'); setTimeout(() => { setTrip(store.to, store.from); draw(); $('.swap', el)?.focus({ preventScroll: true }); }, 160); }
      else if (a === 'near') { b.disabled = true; locate().then(([x, y]) => { const n = net.nearest(x, y, 1)[0]; if (n.km > 60) { toast('You seem to be outside the Mumbai region. Choose a station.'); b.disabled = false; return; } setTrip(n.p.code, store.to); draw(); }, er => { b.disabled = false; toast(locateError(er)); }); }
      else if (a === 'try') { setTrip(b.dataset.a, b.dataset.b); draw(); scrollTo(0, 0); }
      else if (a === 'save') { const { from: f, to: t, saved } = store, has = saved.findIndex(s => s.includes(f) && s.includes(t)); if (has >= 0) { const old = saved; save({ saved: saved.filter((_, i) => i !== has) }); toast('Route removed', 'Undo', () => { save({ saved: old }); draw(); }); } else { save({ saved: [...saved, [f, t]] }); toast('Route saved'); } draw(); }
      else if (a === 'open') { const [x, y] = store.saved[+b.dataset.i]; if (!(store.from === x && store.to === y)) { setTrip(x, y); draw(); } }
      else if (a === 'sel') { sel = b.dataset.id; const top = $('[data-stage]', el); draw(); if (top && $('[data-stage]', el).getBoundingClientRect().top < 0) $('[data-stage]', el).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $(`[data-id="${CSS.escape(sel)}"]`, el)?.focus({ preventScroll: true }); }
      else if (a.startsWith('f-')) { filter = a.slice(2); sel = null; draw(); $(`[data-act="${a}"]`, el)?.focus({ preventScroll: true }); }
      else if (a === 'jump') { leaveAt = +b.dataset.t; sel = null; draw(); }
      else if (a === 'ride') { const l = cur.legs.find(x => x.type === 'train'); startRide(ctx, l, cur.legs.slice(cur.legs.indexOf(l) + 1)); draw(); scrollTo(0, 0); }
      else if (a === 'when') whenSheet();
      else if (a === 'ride-end') { ctx.endRide(); draw(); scrollTo(0, 0); } else if (a.startsWith('ride-')) ctx.rideAct(a, b, draw);
    },
  };
  function whenSheet() {
    const base = leaveAt ?? now(), iso = new Date(Math.floor(base) * 60000).toISOString();
    const d = sheet('When are you leaving?', `<label class="field"><span>Day</span><input class="input" type="date" value="${iso.slice(0, 10)}"></label><label class="field"><span>Time</span><input class="input" type="time" value="${iso.slice(11, 16)}"></label><p class="note warn" role="alert" hidden></p><button class="btn main" data-ok>Show trains</button><button class="btn quiet" data-now>Leave now</button>`, true);
    $('[data-now]', d).onclick = () => { leaveAt = null; sel = null; d.close(); draw(); };
    $('[data-ok]', d).onclick = () => { const [a, b] = [...d.querySelectorAll('input')].map(i => i.value), v = Date.parse(`${a}T${b}:00Z`) / 60000; if (!Number.isFinite(v)) { const n = $('.note', d); n.hidden = false; n.textContent = 'Enter both a day and a time.'; $('input', d).focus(); return; } leaveAt = v; sel = null; d.close(); draw(); };
  }
}
