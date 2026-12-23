/* The other screens: map, search, station, train, line, outstation, settings. */
import { esc, icon, $, $$, T, TT, until, mins, plural, trainRow, metroRow, lineAccent, lineVars, lineTitle, badge, mr, toast, choosePlace, trainName, tags, findPlaces, placeRow, locate, locateError, dayName, dateLine, DAYS, endOf, paceMark, sheet, trainHref } from '../ui.js';
import { store, save, wipe } from '../store.js';
import { dayOf } from '../engine.js';
import { Scene, describe } from '../scene.js';
import { CityMap } from '../map.js';
import { stopList, hereTick, startRide } from './ride.js';
import { setTrip } from './route.js';
import { VERSION, HOLIDAYS } from '../config.js';
import { live, liveText, refresh } from '../live.js';

export const header = (title, sub, extra = '', cls = '') => `<header class="head ${cls}"><button class="icon" data-act="back" aria-label="Back">${icon('back')}</button><h1>${title}${sub ? `<small>${sub}</small>` : ''}</h1>${extra}</header>`;

// ── map with a time machine ─────────────────────────────────────────────
export function mapView(ctx) {
  const { net, now } = ctx; let el, map, off = 0, play = false, last = 0, raf, pick = null;
  const at = () => now() + off, mid = () => dayOf(now()) * 1440;
  const chips = () => `<div class="chips" role="group" aria-label="Lines on the map"><button class="chip" data-act="line" data-l="" aria-pressed="${!store.lines}">All lines</button>${net.lines.map(l => `<button class="chip" data-act="line" data-l="${l.i}" aria-pressed="${!!store.lines?.includes(l.i)}" style="${lineVars(l)}"><span class="dot ${l.freq ? 'metro' : ''}"></span>${esc(l.name)}</button>`).join('')}</div>`;
  function panel() {
    const n = net.running(at(), store.lines).length;
    $('[data-time]', el).textContent = TT(at()); $('[data-n]', el).textContent = `${plural(n, 'local train')} running. ${off ? 'Time moved' : 'Right now'}, by timetable`;
    const r = $('input[type=range]', el), v = Math.round(at() - mid()); if (document.activeElement !== r || play) r.value = v; r.setAttribute('aria-valuetext', TT(at())); $('[data-act=now]', el).hidden = !off;
    if (pick?.train) { const W = net.where(pick.train.tr, pick.train.day, at()); if (W.state === 'ended') { pick = null; map.picked = null; card(); } else { const s = $('[data-where]', el); if (s) s.innerHTML = describe(net, pick.train.tr, pick.train.day, at()); } }
  }
  function card() {
    const c = $('[data-card]', el); if (!pick) { c.innerHTML = ''; return; }
    if (pick.place) { const p = pick.place; c.innerHTML = `<div class="panel picked"><span><b style="font-size:19px">${esc(p.name)}</b>${mr(p)}</span><a class="btn main" href="#/s/${p.code}">Trains here</a><span class="badges" style="justify-content:flex-start;max-width:none;grid-column:1/-1">${p.lines.map(l => badge(net.lines[l])).join('')}</span></div>`; return; }
    const { tr, day } = pick.train; c.innerHTML = `<div class="panel picked" style="${lineAccent(net.lines[tr.line])}"><span><span style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:19px;font-weight:700">${paceMark(net.pace(tr))}${esc(trainName(tr))}${tags(tr, day)}</span><span class="small muted" data-where></span></span><a class="btn main" href="#/t/${tr.id}/${day}/0/${tr.t.length - 1}">Open</a></div>`;
  }
  const frame = t => { raf = requestAnimationFrame(frame); if (play) { off += Math.min(.1, (t - last) / 1000) * 2; if (at() > mid() + 1439) { play = false; btn(); } panelSlow(t); } last = t; };
  let ps = 0; const panelSlow = t => { if (t - ps > 180) { ps = t; panel(); } };
  const btn = () => { const b = $('[data-act=play]', el); b.innerHTML = icon(play ? 'pause' : 'play'); b.setAttribute('aria-label', play ? 'Pause' : 'Play the day forward'); map.fast = play; };
  return {
    title: 'Live map', tab: 'map',
    mount(e) {
      el = e; el.innerHTML = `<div class="mapview"><h1 class="sr">Map of trains in Mumbai</h1><canvas tabindex="0" aria-label="Map of Mumbai railways with moving trains. The same trains are listed on station and line pages. Arrow keys move, plus and minus zoom."></canvas><div class="over tl">${chips()}</div>
        <div class="over tools"><button class="icon" data-act="in" aria-label="Zoom in">${icon('plus')}</button><button class="icon" data-act="out" aria-label="Zoom out">${icon('minus')}</button><button class="icon" data-act="fit" aria-label="Show the whole network">${icon('fit')}</button><button class="icon" data-act="me" aria-label="Show my location">${icon('pin')}</button></div>
        <div class="over bl"><div data-card aria-live="polite"></div><div class="panel"><div class="scrub"><button class="icon" data-act="play" aria-label="Play the day forward">${icon('play')}</button><div><b data-time></b><p data-n></p></div><button class="btn" data-act="now" hidden>Now</button></div><label><span class="sr">Time of day</span><input type="range" min="0" max="1439" step="1"></label></div></div></div>`;
      map = new CityMap($('canvas', el), net, at, { interactive: true, pad: [70, 24, 150, 24], onPick: p => { pick = p; map.picked = p?.train || null; card(); panel(); } });
      map.lines = store.lines; map.fit(focus(), true); map.moved = false;
      $('input[type=range]', el).oninput = e2 => { play = false; off = mid() + +e2.target.value - now(); if (Math.abs(off) < 1) off = 0; btn(); map.dirtyTrains = 1; map.last = 0; panel(); };
      panel(); raf = requestAnimationFrame(frame);
    },
    tick() { if (!play) panel(); }, unmount() { cancelAnimationFrame(raf); map.stop(); },
    act(a, b) {
      if (a === 'in') map.zoom(1.7); if (a === 'out') map.zoom(1 / 1.7); if (a === 'fit') { map.fit(store.lines ? focus() : net.stations.map(s => s.i)); }
      if (a === 'play') { play = !play; last = performance.now(); btn(); } if (a === 'now') { off = 0; play = false; btn(); panel(); }
      if (a === 'line') { const l = b.dataset.l; let L = l === '' ? null : [...(store.lines || [])]; if (L) { L = L.includes(+l) ? L.filter(x => x !== +l) : [...L, +l]; if (!L.length || L.length === net.lines.length) L = null; } save({ lines: L }); map.lines = L; map.dirty = true; $$('[data-act=line]', el).forEach(c => c.setAttribute('aria-pressed', c.dataset.l === '' ? !L : !!L?.includes(+c.dataset.l))); map.fit(focus()); panel(); }
      if (a === 'me') locate().then(([x, y]) => { map.me = [x, y]; map.centre(x, y, 6); }, e => toast(locateError(e)));
    },
  };
  function focus() { return store.lines ? [...new Set(store.lines.flatMap(i => net.lines[i].br.flat()))] : null; }
}

// ── search ──────────────────────────────────────────────────────────────
export function searchView(ctx, [q0 = '']) {
  const { net, now } = ctx; let el, tok = 0;
  const locals = q => /^\d{3,5}/.test(q) ? net.trains.filter(t => t.no.startsWith(q)).slice(0, 8) : [];
  function results(q) {
    q = q.trim(); if (!q) return start();
    const P = findPlaces(q, 6), day = dayOf(now()), L = locals(q), far = ctx.out ? ctx.out.trains.filter(t => t.no.startsWith(q) || (q.length > 2 && t.name.toLowerCase().includes(q.toLowerCase()))).slice(0, 8) : [];
    if (!P.length && !L.length && !far.length) return `<div class="empty"><h2>Nothing matches “${esc(q)}”</h2><p>Try a station name, a station code such as BVI, or a train number.</p></div>`;
    return (P.length ? `<h2>Stations</h2><ul class="rows">${P.map(p => placeRow(p)).join('')}</ul>` : '') +
      (L.length ? `<h2>Local trains</h2><ul class="rows">${L.map(t => `<li><a class="pick" href="#/t/${t.id}/${day}/0/${t.t.length - 1}"><span><b>${esc(trainName(t))}</b><span class="small muted" style="display:block">${t.no}, ${TT(t.t[0])} from ${esc(net.stations[t.pat.stops[0]].name)}</span></span>${badge(net.lines[t.line])}</a></li>`).join('')}</ul>` : '') +
      (far.length ? `<h2>Outstation trains</h2><ul class="rows">${far.map(farPick).join('')}</ul>` : '');
  }
  const start = () => `${store.recent.length ? `<h2>Recent</h2><ul class="rows">${store.recent.map(c => net.place(c)).filter(Boolean).map(p => placeRow(p)).join('')}</ul>` : ''}<h2>Lines</h2><ul class="rows">${net.lines.map(l => `<li><a class="pick" href="#/l/${l.id}" style="${lineVars(l)}"><span><b>${esc(lineTitle(l))}</b><span class="small muted" style="display:block">${ends(net, l)}</span></span><span class="dot ${l.freq ? 'metro' : ''}" style="width:16px;height:16px"></span></a></li>`).join('')}</ul><p class="small muted">The monorail has been closed since September 2025, so it is not shown.</p>`;
  return {
    title: 'Search', tab: 'search',
    mount(e) {
      el = e; el.innerHTML = `<header class="head plain"><h1>Search</h1></header><div class="pad stack"><div style="display:grid;gap:8px"><label><span class="sr">Station, train number or name</span><input class="input" type="search" value="${esc(q0)}" placeholder="Station, train number or name" autocomplete="off" spellcheck="false" enterkeyhint="search"></label><button class="btn quiet" data-act="near">${icon('pin')}Stations near me</button></div><div class="stack" data-r aria-live="polite">${results(q0)}</div></div>`;
      const i = $('input', el); i.oninput = () => { $('[data-r]', el).innerHTML = results(i.value); history.replaceState(null, '', i.value.trim() ? `#/search/${encodeURIComponent(i.value.trim())}` : '#/search'); const t = ++tok; if (!ctx.out) ctx.loadOut().then(() => { if (t === tok) $('[data-r]', el).innerHTML = results(i.value); }, () => {}); };
      if (q0 && !ctx.out) ctx.loadOut().then(() => { $('[data-r]', el).innerHTML = results(i.value); }, () => {});
    },
    act(a, b) { if (a === 'near') { b.disabled = true; locate().then(([x, y]) => { $('[data-r]', el).innerHTML = `<h2>Near you</h2><ul class="rows">${net.nearest(x, y, 6).map(({ p, km }) => placeRow(p, `${km < 1 ? `${Math.round(km * 20) * 50} m` : `${km.toFixed(1)} km`} away`)).join('')}</ul>`; }, er => toast(locateError(er))).finally(() => { b.disabled = false; }); } },
  };
}
const ends = (net, l) => { const a = net.stations[l.br[0][0]].name, z = [...new Set(l.br.map(b => net.stations[b[b.length - 1]].name))], s = [...new Set(l.br.map(b => net.stations[b[0]].name))]; return esc(`${s.length > 1 ? s.join(', ') : a} to ${z.join(', ')}`); };

// ── station ─────────────────────────────────────────────────────────────
let stTab = 'local', stDir = '';
export function stationView(ctx, [code]) {
  const { net, now } = ctx, p = net.place(code); if (!p) return missing('That station is not in this app');
  let el, minute = -1, more = 20; if (!p.rail) stTab = 'metro'; else if (stTab === 'metro') stTab = 'local';
  /* Which way a train goes: towards the start or the end of its line. */
  const side = l => { const L = net.lines[l.tr.line], at = l.tr.pat.stopAt[l.a], a = l.tr.pat.full[at], b = l.tr.pat.full[at + 1]; for (const br of L.br) { const i = br.indexOf(a), j = br.indexOf(b); if (i >= 0 && j >= 0) return `${L.i}${j > i ? 'd' : 'u'}`; } return `${L.i}d`; };
  function draw() {
    minute = Math.floor(now()); const metro = p.lines.map(l => net.lines[l]).filter(l => l.freq), hubs = p.members.map(m => net.stations[m].code);
    const all = p.rail ? net.departures(p.members, now() - .99, now() + 180) : [], groups = new Map(); all.forEach(l => { const s = side(l); if (!groups.has(s)) groups.set(s, new Map()); const e = endOf(l.tr).name; groups.get(s).set(e, (groups.get(s).get(e) || 0) + 1); });
    if (stDir && !groups.has(stDir)) stDir = ''; const list = stDir ? all.filter(l => side(l) === stDir) : all;
    const label = (k, m) => { const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]).join(', '); return `<button class="chip" data-act="dir" data-k="${k}" aria-pressed="${stDir === k}" style="${lineVars(net.lines[+k.slice(0, -1)])}"><span class="dot"></span>To ${esc(top)}</button>`; };
    const walks = p.members.flatMap(m => net.walks[m]).filter(([b]) => net.stations[b].place !== p).map(([b, w]) => `<li><a class="pick" href="#/s/${net.stations[b].place.code}"><span><b>${esc(net.stations[b].name)}</b><span class="small muted" style="display:block">About ${w} minutes on foot</span></span><span class="badges">${net.stations[b].lines.map(l => badge(net.lines[l])).join('')}</span></a></li>`);
    const tabs = [p.rail && ['local', 'Locals'], metro.length && ['metro', 'Metro'], HUBS.some(h => hubs.includes(h)) && ['far', 'Outstation']].filter(Boolean);
    el.innerHTML = `${header(esc(p.name), store.marathi && p.mr ? `<span class="mr" lang="mr">${esc(p.mr)}</span>` : '', '', 'boardy')}<div class="pad stack" style="padding-top:14px;max-width:760px">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button class="btn main" data-act="fromhere">Trains from here</button><button class="btn" data-act="tohere">Trains to here</button></div>
      ${tabs.length > 1 ? `<div class="chips" role="tablist">${tabs.map(([k, n]) => `<button class="chip" role="tab" data-act="tab" data-k="${k}" aria-selected="${stTab === k}">${n}</button>`).join('')}</div>` : ''}
      ${stTab === 'metro' ? `<ul class="rows">${metro.flatMap(l => { const i = l.br[0].findIndex(s => p.members.includes(s)), n = l.br[0].length - 1; return [[1, 0], [0, n]].filter(([, e]) => e !== i).map(([d, e]) => metroRow(l.i, net.stations[l.br[0][e]].name, net.metroAt(l.i, d, now()))); }).join('')}</ul><p class="small muted">First and last times are from the end of the line. Metro lines do not publish a time for every train.</p>`
      : stTab === 'far' ? `<div data-far>${farBoard()}</div>`
      : `${groups.size > 1 ? `<div class="chips" role="group" aria-label="Direction"><button class="chip" data-act="dir" data-k="" aria-pressed="${!stDir}">All</button>${[...groups].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, m]) => label(k, m)).join('')}</div>` : ''}
        ${list.length ? `<ul class="rows">${list.slice(0, more).map(l => trainRow(l, now(), { go: true })).join('')}</ul>${list.length > more ? `<button class="btn" data-act="more">Show more trains</button>` : ''}<p class="small muted">${esc(store.live ? liveText(now()) : 'By timetable')}. Next 3 hours.</p>` : `<div class="empty"><h2>No locals in the next 3 hours</h2><p>${(n => n ? `The first one leaves at ${TT(n.dep)}.` : '')(net.departures(p.members, now(), now() + 1440)[0])}</p></div>`}`}
      ${walks.length ? `<div class="section"><h2>Walk to another line</h2><ul class="rows">${walks.join('')}</ul></div>` : ''}</div>`;
  }
  function farBoard() {
    if (!ctx.out) { ctx.loadOut().then(() => { if (stTab === 'far') draw(); }, () => { const f = $('[data-far]', el); if (f) f.innerHTML = '<p class="note warn">Outstation trains did not load. Go online once and open this tab again.</p>'; }); return '<p class="muted">Loading outstation trains</p>'; }
    const day = dayOf(now()), L = [...ctx.out.calling(p.members.map(m => net.stations[m].code), day), ...ctx.out.calling(p.members.map(m => net.stations[m].code), day + 1)].filter(c => !c.ends && c.dep >= now()).slice(0, 15);
    return L.length ? `<ul class="rows">${L.map(c => farRow(c, now())).join('')}</ul>${farWarn}` : '<div class="empty"><h2>No outstation trains listed here</h2></div>';
  }
  return {
    title: p.name, tab: 'search', mount(e) { el = e; draw(); },
    tick() { if (Math.floor(now()) !== minute) { const y = scrollY, a = document.activeElement, k = a?.dataset?.act && `[data-act="${a.dataset.act}"]${a.dataset.k !== undefined ? `[data-k="${a.dataset.k}"]` : ''}`; draw(); scrollTo(0, y); if (k) $(k, el)?.focus({ preventScroll: true }); } if (p.rail && stTab === 'local') refresh(net, net.stations[p.members[0]].code, now()).then(c => { if (c && el.isConnected) draw(); }); },
    act(a, b) {
      if (a === 'tab') { stTab = b.dataset.k; draw(); $(`[data-act=tab][data-k=${stTab}]`, el).focus(); } if (a === 'dir') { stDir = b.dataset.k; more = 20; draw(); $(`[data-act=dir][data-k="${stDir}"]`, el)?.focus({ preventScroll: true }); } if (a === 'more') { more += 30; draw(); }
      if (a === 'fromhere') { setTrip(p.code, store.to === p.code ? null : store.to); if (store.to) location.hash = '#/'; else choosePlace('Where to?', q => { setTrip(p.code, q.code); location.hash = '#/'; }, p); }
      if (a === 'tohere') { setTrip(store.from === p.code ? null : store.from, p.code); if (store.from) location.hash = '#/'; else choosePlace('Where from?', q => { setTrip(q.code, p.code); location.hash = '#/'; }, p); }
    },
  };
}
const HUBS = ['CSMT', 'DR', 'DDR', 'MMCT', 'BVI', 'ADH', 'TNA', 'KYN', 'PNVL', 'BSR', 'VR', 'PLG', 'BOR', 'DRD', 'KJT', 'KSRA', 'DIVA', 'BUD', 'DI'];

// ── one local train ─────────────────────────────────────────────────────
export function trainView(ctx, [id, d, a, b]) {
  const { net, now } = ctx, tr = net.trains[+id], day = +d; if (!tr || !Number.isFinite(day)) return missing('That train is not in this timetable');
  const n = tr.t.length - 1, A = Math.min(n - 1, Math.max(0, +a || 0)), B = Math.min(n, Math.max(A + 1, +b || n)), l = { tr, day, a: A, b: B }, line = net.lines[tr.line], S = i => net.stations[tr.pat.stops[i]].name; let el, scene;
  const days = tr.fl & 8 ? 'Monday to Friday' : tr.fl & 4 ? 'Not on Sundays or holidays' : tr.fl & 2 ? 'Not on Sundays' : 'Every day', name = `${S(n)} ${net.pace(tr).toLowerCase()}`;
  return {
    title: name, tab: 'route',
    mount(e) {
      el = e; const note = net.notes[tr.no];
      el.innerHTML = `<div style="${lineAccent(line)}">${header(esc(name), `Train ${tr.no}, ${esc(line.name)} line`, `<button class="icon" data-act="share" aria-label="Share this train">${icon('share')}</button>`)}<div class="pad two"><div class="stack" style="grid-template-columns:minmax(0,1fr)"><section class="stage"><div class="head"><div><p class="lead" data-lead></p><p class="count" data-count></p></div><div class="who"><b>${T(day * 1440 + tr.t[A])} to ${T(day * 1440 + tr.t[B])}</b><span class="lead">${esc(S(A))} to ${esc(S(B))}</span></div></div><canvas class="scene" role="img" aria-label="The train moving along its route"></canvas><p class="say" data-say></p><p class="src" data-src></p><div class="acts"><button class="btn main" data-act="ride">${icon('train')}I’m on this train</button></div></section>
        <p class="facts">${tags(tr, day)}<span class="tag">${days}</span><span class="tag">${plural(n + 1, 'stop')}</span><span class="tag">${mins(tr.t[n] - tr.t[0])}</span></p>${tr.fl & 64 ? `<p class="note">${icon('info')}<span>Runs with ordinary, non-AC coaches on Saturdays and Sundays.</span></p>` : ''}${tr.fl & 16 ? `<p class="note">${icon('info')}<span>Ladies special.${tr.fl & 128 ? ' Open to everyone on Sundays.' : ''}</span></p>` : ''}${note ? `<p class="note">${icon('info')}<span>${esc(note)}</span></p>` : ''}${net.runs(tr, day) ? '' : `<p class="note warn">${icon('info')}<span>This train does not run on ${dateLine(day)}.</span></p>`}</div>
        <div class="section side" style="margin-top:20px"><h2>Stops</h2>${stopList(net, tr, day, A, B)}</div></div></div>`;
      scene = new Scene($('.scene', el), net, now); scene.show(tr, day, A, B); this.tick();
    },
    tick() {
      const t = now(), W = net.where(tr, day, t), x = day * 1440 + net.delay(tr, day), set = (q, h) => { const e = $(q, el); if (e.innerHTML !== h) e.innerHTML = h; }, run = net.runs(tr, day);
      const left = W.state === 'before' ? x + tr.t[0] - t : x + net.arrive(tr, W.next) - t;
      set('[data-lead]', !run ? 'Not today' : W.state === 'before' ? (left < 60 ? 'Starts in' : `Starts ${day === dayOf(t) ? 'today' : dayName(day)} at`) : W.state === 'ended' ? 'Trip over' : W.state === 'dwell' ? 'At a stop' : `${esc(S(W.next))} in`);
      set('[data-count]', !run ? T(tr.t[0]) : W.state === 'ended' ? T(x + tr.t[n]) : W.state === 'dwell' ? 'Doors' : left >= 60 ? T(x + tr.t[0]) : left < 1 ? 'Now' : `${Math.ceil(left)}<small>min</small>`);
      set('[data-say]', run ? `${describe(net, tr, day, t)}.` : `Next runs ${(k => { for (let i = 1; i < 9; i++) if (net.runs(tr, day + i)) return dayName(day + i); return 'on another day'; })()}.`); set('[data-src]', esc(live.state === 'on' && live.info?.has(`${tr.no}|${day}`) ? liveText(t) : 'Position by timetable')); if (run) hereTick(net, el, tr, day, t);
    },
    unmount() { scene.stop(); },
    act(k) { if (k === 'ride') { if (!net.runs(tr, day)) { toast('This train does not run today.'); return; } startRide(ctx, l, []); location.hash = '#/'; } if (k === 'share') share(`${name} from ${S(A)}, ${dayName(day)} ${TT(tr.t[A])}. Reaches ${S(B)} at ${TT(tr.t[B])}. Train ${tr.no}.`); },
  };
}
async function share(text) { try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Copied. Paste it in any chat.'); } } catch (e) { if (e.name !== 'AbortError') toast('Could not share from this browser.'); } }

// ── a whole line, moving ────────────────────────────────────────────────
export function lineView(ctx, [id, br = '0']) {
  const { net, now } = ctx, line = net.lines.find(l => l.id === id); if (!line) return missing('That line is not in this app');
  const k = Math.min(line.br.length - 1, +br || 0), ids = line.br[k], pos = new Map(ids.map((s, i) => [s, i])); let el, nodes = new Map(), Y;
  const nm = i => net.stations[i].name;
  function place() {
    const box = $('.diagram', el), t = now(), seen = new Set(); Y ||= $$('a[data-s]', box).map(a => a.offsetTop + a.offsetHeight / 2);
    for (const r of net.running(t)) {
      const P = r.tr.pat; let i = 0; while (i < P.km.length - 2 && r.km > P.km[i + 1]) i++; const a = pos.get(P.full[i]), b = pos.get(P.full[i + 1]);
      if (a === undefined || b === undefined || r.tr.line !== line.i) continue;
      const f = (r.km - P.km[i]) / (P.km[i + 1] - P.km[i] || 1), y = Y[a] + (Y[b] - Y[a]) * f, key = `${r.tr.id}|${r.day}`; seen.add(key); let e = nodes.get(key);
      if (!e) { e = document.createElement('a'); const pc = net.pace(r.tr); e.className = `mv ${b > a ? 'down' : 'up'} ${pc === 'Slow' ? 'S' : 'F'}${net.isAC(r.tr, r.day) ? ' ac' : ''}`; e.style.transition = 'none'; e.href = `#/t/${r.tr.id}/${r.day}/0/${r.tr.t.length - 1}`; e.textContent = `${{ Fast: 'F', Slow: 'S', 'Semi-fast': 'SF' }[pc]} ${b > a ? '↓' : '↑'}`; e.setAttribute('aria-label', `${trainName(r.tr)}, ${describe(net, r.tr, r.day, t)}`); box.append(e); nodes.set(key, e); requestAnimationFrame(() => { e.style.transition = ''; }); }
      e.style.transform = `translateY(${y}px)`;
    }
    for (const [key, e] of nodes) if (!seen.has(key)) { e.remove(); nodes.delete(key); }
    $('[data-n]', el).textContent = line.freq ? '' : `${plural(nodes.size, 'train')} on this stretch right now, by timetable. Tap one to follow it.`;
  }
  return {
    title: lineTitle(line), tab: 'search',
    mount(e) {
      el = e; const q = line.freq && net.metroAt(line.i, 0, now());
      el.innerHTML = `<div style="${lineAccent(line)}">${header(esc(line.name), line.full ? esc(line.full) : ends(net, line))}<div class="pad stack" style="max-width:640px;grid-template-columns:minmax(0,1fr)">
        ${line.br.length > 1 ? `<div class="chips" role="group" aria-label="Branch">${line.br.map((b, i) => `<a class="chip" style="text-decoration:none" href="#/l/${id}/${i}" ${i === k ? 'aria-current="true"' : ''} aria-pressed="${i === k}">${esc(nm(b[0]))} – ${esc(nm(b[b.length - 1]))}</a>`).join('')}</div>` : ''}
        ${q ? `<ul class="rows">${metroRow(line.i, nm(ids[ids.length - 1]), net.metroAt(line.i, 0, now()))}${metroRow(line.i, nm(ids[0]), net.metroAt(line.i, 1, now()))}</ul><p class="small muted">End to end takes about ${Math.round(line.freq.run.reduce((a, b) => a + b, 0))} minutes. Times: ${esc(line.src)}.</p>` : ''}
        <p class="small muted" data-n></p>${line.freq ? '' : `<div class="sides"><span>↑ Towards ${esc(nm(ids[0]))}</span><span>Towards ${esc(nm(ids[ids.length - 1]))} ↓</span></div>`}
        <div class="diagram ${QUAD.has(line.id) ? 'quad' : ''}">${ids.map(s => { const st = net.stations[s], o = st.place.lines.filter(l => l !== line.i); return `<a data-s href="#/s/${st.place.code}" class="${o.length || s === ids[0] || s === ids[ids.length - 1] ? 'big' : ''}"><span>${esc(st.name)}${o.length ? `<span class="small muted" style="display:block;font-weight:500">${esc(o.map(x => net.lines[x].name).join(', '))}</span>` : ''}</span></a>`; }).join('')}</div></div></div>`;
      place(); this.r = new ResizeObserver(() => { Y = null; place(); }); this.r.observe($('.diagram', el)); document.fonts?.ready.then(() => { Y = null; if (el.isConnected) place(); });
    }, tick: () => place(), unmount() { this.r.disconnect(); },
  };
}
const QUAD = new Set(['W', 'C']);                                          // fast and slow trains have their own tracks on these lines

// ── outstation ──────────────────────────────────────────────────────────
const farWarn = `<p class="note warn">${icon('info')}<span>Outstation times are from April 2026 and some have changed since. Always confirm on NTES or your ticket before you travel.</span></p>`;
const dayBits = t => !t.days ? 'Running days not known' : t.days === 127 ? 'Every day' : `Runs ${DAYS.filter((_, i) => t.days >> i & 1).map(d => d.slice(0, 3)).join(', ')}`;
const farPick = t => `<li><a class="pick" href="#/o/${t.no}"><span><b>${esc(t.name)}</b><span class="small muted" style="display:block">${t.no}, ${esc(t.from)} to ${esc(t.to)}</span></span>${icon('go')}</a></li>`;
const farRow = (c, now, to) => `<li><a class="row" href="#/o/${c.t.no}/${c.day}"><span class="t">${T(c.dep)}<small>${dayOf(c.dep) === dayOf(now) ? (store.h24 ? 'today' : TT(c.dep).split(' ')[1]) : dayName(dayOf(c.dep)).slice(0, 3)}</small></span><span><span class="n">${esc(c.t.name)}</span><span class="d" style="display:block">${c.t.no} to ${esc(to || c.t.to)}, from ${esc(c.t.stops[c.i].n)}${c.reach ? `. Arrives ${dayOf(c.reach) !== dayOf(c.dep) ? `${dayName(dayOf(c.reach)).slice(0, 3)} ` : ''}${TT(c.reach)}, ${mins(c.reach - c.dep)}` : ''}${c.sure ? '' : '. Check running days'}</span></span><span class="in">${until(c.dep, now)}</span></a></li>`;
const CITY = [['All of Mumbai', ['CSMT', 'LTT', 'DR', 'DDR', 'MMCT', 'BDTS', 'BVI', 'ADH', 'TNA', 'KYN', 'PNVL', 'BSR']], ['CSMT', ['CSMT']], ['LTT', ['LTT']], ['Dadar', ['DR', 'DDR']], ['Mumbai Central', ['MMCT']], ['Bandra Terminus', ['BDTS']], ['Borivali', ['BVI']], ['Thane', ['TNA']], ['Kalyan', ['KYN']], ['Panvel', ['PNVL']], ['Vasai Road', ['BSR']]];
let oFrom = 0, oTo = '';
export function outView(ctx) {
  const { net, now } = ctx; let el, lim = 20;
  function body() {
    if (!ctx.out) return '<p class="muted">Loading outstation trains</p>';
    const q = oTo.trim().toLowerCase(), codes = CITY[oFrom][1], d = dayOf(now()), seen = new Set(), L = [];
    const D = q && [...new Set(ctx.out.names.filter(n => !n[1] || !HUBS.includes(n[1])).map(n => n[0]).filter(n => n.toLowerCase().includes(q)))];
    for (let k = 0; k < (q ? 7 : 2); k++) for (const c of ctx.out.calling(codes, d + k)) {
      if (c.ends || c.dep < now()) continue; const key = c.t.no + c.day; if (seen.has(key)) continue;
      if (q) { const j = c.t.stops.findIndex((s, i) => i > c.i && D.includes(s.n)); if (j < 0) continue; c.reach = c.day * 1440 + c.t.stops[j].arr; c.goal = c.t.stops[j].n; } else if (c.t.stops.slice(c.i + 1).every(s => s.hub)) continue;
      seen.add(key); L.push(c);
    }
    if (!L.length) return `<div class="empty"><h2>No trains found${q ? ` to “${esc(oTo.trim())}”` : ''}</h2><p>${q ? 'Try a nearby bigger city, or choose “All of Mumbai”.' : 'Choose another station.'}</p></div>`;
    return `${q ? '' : '<h2>Leaving soon</h2>'}<ul class="rows">${L.slice(0, lim).map(c => farRow(c, now(), c.goal)).join('')}</ul>${L.length > lim ? '<button class="btn" data-act="more">Show more trains</button>' : ''}${farWarn}`;
  }
  const show = () => { $('[data-r]', el).innerHTML = body(); };
  return {
    title: 'Outstation trains', tab: 'out',
    mount(e) {
      el = e; el.innerHTML = `<header class="head plain"><h1>Outstation trains</h1></header><div class="pad stack" style="max-width:760px;grid-template-columns:minmax(0,1fr)"><label class="field"><span>Where to?</span><input class="input" type="search" list="cities" value="${esc(oTo)}" placeholder="City, such as Pune or Surat" autocomplete="off"></label><datalist id="cities"></datalist>
        <div class="chips" role="group" aria-label="Leaving from">${CITY.map((c, i) => `<button class="chip" data-act="from" data-i="${i}" aria-pressed="${i === oFrom}">${c[0]}</button>`).join('')}</div><div class="stack" data-r aria-live="polite">${body()}</div></div>`;
      $('input', el).oninput = x => { oTo = x.target.value; lim = 20; show(); };
      const fill = () => { const n = {}; ctx.out.trains.forEach(t => t.stops.forEach(s => { if (!s.hub) n[s.n] = (n[s.n] || 0) + 1; })); $('#cities').innerHTML = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 120).map(x => `<option value="${esc(x[0])}">`).join(''); };
      if (ctx.out) fill(); else ctx.loadOut().then(() => { if (el.isConnected) { fill(); show(); } }, () => { $('[data-r]', el).innerHTML = `<div class="empty"><h2>Outstation trains did not load</h2><p>They need internet the first time. After that they work offline.</p><button class="btn main" data-act="retry">Try again</button></div>`; });
    },
    act(a, b) { if (a === 'from') { oFrom = +b.dataset.i; lim = 20; $$('[data-act=from]', el).forEach(c => c.setAttribute('aria-pressed', c === b)); show(); } if (a === 'more') { lim += 30; show(); } if (a === 'retry') this.mount(el); },
  };
}
export function farView(ctx, [no, d]) {
  let el, t, day; const { now } = ctx;
  const start = () => {
    t = ctx.out.byNo.get(no); if (!t) { el.innerHTML = missing('That train is not in this app').html; return; }
    if (d) day = +d; else { day = dayOf(now()) + 1; for (let k = -3; k < 9; k++) { const q = dayOf(now()) + k; if (ctx.out.runsFrom(t, q) !== false && q * 1440 + t.stops[t.stops.length - 1].arr > now()) { day = q; break; } } }
    const S = t.stops, n = S.length - 1;
    el.innerHTML = `<div style="--line:#141a2b;--on-line:#fff" class="farpage">${header(esc(t.name), `Train ${t.no}, ${esc(t.from)} to ${esc(t.to)}`)}<div class="pad two"><div class="stack" style="grid-template-columns:minmax(0,1fr)"><section class="stage"><div class="head"><div><p class="lead">Starts ${dateLine(day)}</p><p class="count">${T(day * 1440 + S[0].dep)}</p></div><div class="who"><b>${mins(S[n].arr - S[0].dep)}</b><span class="lead">${plural(n + 1, 'stop')}</span></div></div><p class="say" data-say></p><p class="src" style="padding-bottom:16px">Position by timetable</p></section><p class="facts"><span class="tag">${dayBits(t)}</span></p>${farWarn}</div>
      <div class="section side" style="margin-top:20px"><h2>Stops</h2><div class="stops" data-stops>${S.map((s, i) => { const nd = dayOf(day * 1440 + s.arr), pv = i ? dayOf(day * 1440 + S[i - 1].arr) : null, p = s.hub && ctx.net.place(s.hub); return `<${p ? `a href="#/s/${p.code}"` : 'div'} class="stop${s.hub ? ' me' : ''}" data-i="${i}"><span class="k"></span><span class="nm">${esc(s.n)}${i && nd !== pv ? `<small>${dateLine(nd)}</small>` : ''}</span><span class="tm">${T(day * 1440 + (i === n ? s.arr : s.dep))}${s.dep > s.arr ? `<small>stops ${s.dep - s.arr} min</small>` : ''}</span></${p ? 'a' : 'div'}>`; }).join('')}<span class="here" aria-hidden="true" hidden><i>${icon('train')}</i></span></div></div></div></div>`; tick();
  };
  const tick = () => {
    if (!t) return; const W = ctx.out.at(t, day, now()), S = t.stops, all = $$('.stop', el), here = $('.here', el), Y = e => e.offsetTop + e.offsetHeight / 2;
    $('[data-say]', el).textContent = { before: `Has not started yet. Leaves in ${until(day * 1440 + S[0].dep, now())}.`, ended: `Reached ${S[S.length - 1].n}.`, dwell: `At ${S[W.i].n} now.`, moving: `Between ${S[W.i].n} and ${S[Math.min(W.i + 1, S.length - 1)].n}.` }[W.state];
    all.forEach((s, i) => s.classList.toggle('done', W.state !== 'before' && i < W.i)); here.hidden = W.state === 'before' || W.state === 'ended'; if (!here.hidden) here.style.transform = `translateY(${Y(all[W.i]) + (Y(all[Math.min(all.length - 1, W.i + 1)]) - Y(all[W.i])) * W.f}px)`;
  };
  return { title: `Train ${no}`, tab: 'out', mount(e) { el = e; if (ctx.out) start(); else { el.innerHTML = `${header('Outstation train', '')}<p class="pad muted">Loading</p>`; ctx.loadOut().then(() => { if (el.isConnected) start(); }, () => { el.innerHTML = `${header('Outstation train', '')}<div class="empty"><h2>This train did not load</h2><p>Go online once, then it works offline.</p></div>`; }); } }, tick };
}

// ── settings ────────────────────────────────────────────────────────────
export function settingsView(ctx) {
  const { net, now } = ctx; let el; const today = dayOf(now()), auto = !!HOLIDAYS[new Date(today * 864e5).toISOString().slice(5, 10)];
  const sw = (k, t, d, on = store[k]) => `<label class="set"><span><b>${t}</b><p>${d}</p></span><input class="switch" type="checkbox" data-act="sw" data-k="${k}" ${on ? 'checked' : ''}></label>`;
  return {
    title: 'Settings', tab: 'route',
    mount(e) {
      el = e; el.innerHTML = `${header('Settings', '')}<div class="pad" style="max-width:680px"><div class="section" style="margin-top:8px"><h2>Your trip</h2><div class="rows"><div class="set"><span><b>Walk to the station</b><p>Marks trains you can’t reach in time</p></span><span class="step"><button data-act="walk" data-d="-1" aria-label="One minute less">−</button><output>${store.walk} min</output><button data-act="walk" data-d="1" aria-label="One minute more">+</button></span></div>
        ${sw('flip', 'Turn the route around after 2 pm', 'Shows the way home in the afternoon, for the route saved with the star')}${sw('holiday', 'Use the holiday timetable today', 'Turn on when the railway announces a holiday or Sunday timetable', net.holiday(today))}</div></div>
        <div class="section"><h2>Live delays</h2><div class="rows">${sw('live', 'Show live delays (trial)', 'Asks the TrainTrack server for your station’s live board. Needs its RailRadar key to be set up. If it fails, you still get the timetable.')}</div></div>
        <div class="section"><h2>Display</h2><div class="rows"><label class="set"><span><b>Theme</b></span><select class="input" data-k="theme">${[['auto', 'Same as phone'], ['light', 'Light'], ['dark', 'Dark']].map(([v, n]) => `<option value="${v}" ${store.theme === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${sw('marathi', 'Marathi station names', 'Shown with the English name')}${sw('h24', '24-hour clock', '18:30 instead of 6:30 pm')}${sw('still', 'Less movement', 'Trains still update, once a second')}</div></div>
        <div class="section"><h2>About the times</h2><div class="prose"><p>Local trains come from the printed timetables: Western and Harbour from 1 May 2026, Central main line from October 2024, Trans-Harbour from January 2024 and the Uran line from December 2025. Western Railway changed some trains on 1 September 2026. Only the changes it announced train by train are included.</p><p>A moving train shows where the timetable says it should be. It is not a live position unless the screen says so.</p><p>The Vasai Road, Diva and Panvel shuttle is listed under Outstation but not used when planning a trip. Buses are not included.</p></div></div>
        <div class="section"><h2>Credits</h2><div class="prose small"><p>Suburban timetables and interchanges: <a href="https://github.com/naijilnj/mumbai-data-atlas">Mumbai Data Atlas</a> by Naijil Aji, from Western and Central Railway documents, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, changed for this app. Tracks and coastline © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL. Outstation trains: “Indian Railways” dataset by antareepdey (CC0), running days from rohan26x (MIT) and bhavyarajdev (Apache 2.0). Typeface: Anek by Ek Type, SIL OFL.</p><p>TrainTrack ${VERSION}. Not an official railway app.</p></div></div>
        <div class="section"><button class="btn quiet" data-act="wipe">Erase my routes and settings</button></div></div>`;
      $('select', el).onchange = x => { save({ theme: x.target.value }); ctx.theme(); };
    },
    act(a, b) {
      if (a === 'walk') { save({ walk: Math.max(0, Math.min(45, store.walk + +b.dataset.d)) }); $('output', el).textContent = `${store.walk} min`; }
      if (a === 'sw') { const k = b.dataset.k; if (k === 'holiday') save({ holiday: b.checked === auto ? null : { day: today, on: b.checked } }); else save({ [k]: b.checked }); ctx.theme(); if (k === 'live' && !b.checked) net.delays.clear(); }
      if (a === 'wipe') { const d = sheet('Erase everything?', '<p>This removes your saved routes, recent stations and settings from this phone. It cannot be undone.</p><button class="btn main" data-ok>Erase my data</button><button class="btn quiet" data-close>Keep it</button>', true); $('[data-ok]', d).onclick = () => { wipe(); location.hash = '#/'; location.reload(); }; }
    },
  };
}
export function missing(text) { const html = `${header('Not found', '')}<div class="empty"><h2>${esc(text)}</h2><a class="btn main" href="#/search">Search instead</a></div>`; return { title: 'Not found', tab: 'search', html, mount(e) { e.innerHTML = html; } }; }
export { trainHref };
