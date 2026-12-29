/* The other screens: search, station, line, outstation, settings. */
import { reduced, route, boardCard, lateStrip, esc, icon, $, $$, T, TT, until, mins, plural, trainCard, patch, set, metroRow, lineAccent, lineVars, lineTitle, badge, toast, choosePlace, findPlaces, placeRow, dayName, dateLine, DAYS, endOf, sheet, header, soundBtn, wide } from '../ui.js';
import { railMap } from '../netmap.js';
import { store, save, wipe } from '../store.js';
import { dayOf } from '../engine.js';
import { VERSION, HOLIDAYS } from '../config.js';
import { rupees } from '../fares.js';
import { live, liveText, platform, refreshBoard, off } from '../live.js';
import { split, boards } from './trains.js';
import { allTrains } from './all.js';
import { busRow } from './change.js';
import { findMe, prompt } from '../where.js';
import * as P from '../people.js';
const { saw } = P;
import { planSvg } from '../plan.js';
import { farPick, farRow, farWarn } from './out.js';
import { look, tour, here, india, lineTour, placeOf, atPlatform, aboardFar, follow, windowHtml, postcard, worldPicker, sizePicker, pickWorld } from '../world/window.js';

/* On a wide screen the railway map stands beside a list. Choosing stations there starts a trip. */
function beside(ctx, el, line) {
  const box = $('[data-map]', el); let map = null; const make = () => { map?.stop(); map = null; if (!wide.matches || !box.isConnected) return; map = railMap(box, ctx.net, { pick: (p, k) => { const o = k === 'from' ? 'to' : 'from'; save({ [k]: p.code, ...(store[o] === p.code ? { [o]: null } : {}) }); if (store[o]) location.hash = `#/go/${store.from}/${store.to}`; else toast(k === 'from' ? `From ${p.name}. Now choose where to` : `To ${p.name}. Now choose where from`); } }); if (line) map.line(line.i); else map.show([0, 28, 137, 60, 108], 1); };
  make(); wide.addEventListener('change', make); return { hint: i => map?.line(i, false), stop() { map?.stop(); wide.removeEventListener('change', make); } };
}

// ── search ──────────────────────────────────────────────────────────────
export function searchView(ctx, [q0 = '']) {
  const { net, now } = ctx; let el, map, tok = 0, bus = null; const more = () => Promise.allSettled([ctx.loadOut().then(() => store.india && ctx.loadIndia()), ctx.loadBuses().then(b => { bus = b; })]);
  const locals = q => /^\d{3,5}/.test(q) ? net.trains.filter(t => t.no.startsWith(q)).slice(0, 8) : [];
  function results(q) {
    q = q.trim(); if (!q) return start();
    const P = findPlaces(q, 6), day = dayOf(now()), L = locals(q), far = ctx.out ? ctx.out.trains.filter(t => t.no.startsWith(q) || (q.length > 2 && t.name.toLowerCase().includes(q.toLowerCase()))).slice(0, 8) : [];
    const B = bus && (/\d/.test(q) || q.length > 3) ? bus.filter(b => b.no.toLowerCase().replace(/^[ac]-/, '').startsWith(q.toLowerCase()) || b.no.toLowerCase() === q.toLowerCase() || (q.length > 3 && `${b.a} ${b.b}`.toLowerCase().includes(q.toLowerCase()))).slice(0, 10) : [];
    const near = q.length > 2 && ctx.out ? ctx.out.names.filter(n => !n[1] && n[0].toLowerCase().startsWith(q.toLowerCase())).sort((a, b) => ctx.out.busy.get(b[0]) - ctx.out.busy.get(a[0])).slice(0, 5) : [];
    if (!P.length && !L.length && !far.length && !B.length && !near.length) return `<div class="empty"><h2>Nothing matches “${esc(q)}”</h2><p>Try a station name, or a train or bus number.</p></div>`;
    return (P.length ? `<h2>Stations</h2><ul class="rows">${P.map(p => placeRow(p)).join('')}</ul>` : '') +
      (L.length ? `<h2>Local trains</h2><ul class="rows">${L.map(t => `<li><a class="pick" href="#/t/${t.id}/${day}/0/${t.t.length - 1}"><span><b>${route(t)}</b><span class="small muted" style="display:block">${/^\d/.test(t.no) ? `${t.no}, ` : ''}${TT(t.t[0])} from ${esc(net.stations[t.pat.stops[0]].name)}</span></span>${badge(net.lines[t.line])}</a></li>`).join('')}</ul>` : '') +
      (near.length ? `<h2>Elsewhere in India</h2><ul class="rows">${near.map(n => `<li><button class="pick" data-act="from" data-k="${esc(n[0])}"><span><b>${esc(n[0])}</b><span class="small muted" style="display:block">Trains from here</span></span>${icon('go')}</button></li>`).join('')}</ul>` : '') + (far.length ? `<h2>Outstation trains</h2><ul class="rows">${far.map(farPick).join('')}</ul>` : '') + (B.length ? `<h2>Buses</h2><ul class="rows">${B.map(busRow).join('')}</ul>` : '');
  }
  const start = () => `${store.recent.length ? `<h2>Recent</h2><ul class="rows">${store.recent.map(c => net.place(c)).filter(Boolean).map(p => placeRow(p)).join('')}</ul>` : ''}${[['Local lines', 'rail'], ['Metro', 'metro'], ['Ferries', 'ferry']].filter(([, m]) => net.lines.some(l => l.mode === m)).map(([h, m]) => `<h2>${h}</h2><ul class="rows">${net.lines.filter(l => l.mode === m).map(l => `<li><a class="pick" href="#/l/${l.id}" style="${lineVars(l)}"><span><b>${esc(lineTitle(l))}</b><span class="small muted" style="display:block">${ends(net, l)}</span></span><span class="dot ${l.freq ? 'metro' : ''}" style="width:16px;height:16px"></span></a></li>`).join('')}</ul>`).join('')}<p class="small muted">${esc(net.city.note)}</p>`;
  return {
    title: 'Search', tab: 'search',
    mount(e) {
      el = e; el.innerHTML = `<div class="sky"><header class="sign head"><h1>Search</h1></header></div><div class="page"><div class="pad mapped"><div class="stack read"><div style="display:grid;gap:8px"><label><span class="sr">Station, train or bus number</span><input class="input" type="search" value="${esc(q0)}" placeholder="Station, train name or number" autocomplete="off" spellcheck="false" enterkeyhint="search"></label><button class="btn quiet" data-act="near">${icon('pin')}Stations near me</button></div><div class="stack" data-r aria-live="polite">${results(q0)}</div></div><aside class="hmap"><div data-map></div></aside></div></div>`; look(tour()); map = beside(ctx, el);
      const over = e => { if (e.pointerType !== 'mouse') return; const a = e.target.closest('a[href^="#/l/"]'), l = a && net.lines.find(x => a.getAttribute('href') === `#/l/${x.id}`); if (l && l.mode !== 'ferry') map.hint(l.i); }; el.addEventListener('pointerover', over);
      const i = $('input', el); i.oninput = () => { $('[data-r]', el).innerHTML = results(i.value); history.replaceState(history.state, '', i.value.trim() ? `#/search/${encodeURIComponent(i.value.trim())}` : '#/search'); const t = ++tok; if (!ctx.out || !bus) more().then(() => { if (t === tok && el.isConnected) $('[data-r]', el).innerHTML = results(i.value); }); };
      if (!q0 && !('ontouchstart' in window && document.referrer)) i.focus({ preventScroll: true }); i.onkeydown = e => { if (e.key === 'Enter' && i.value.trim()) { const a = $('[data-r] a[href], [data-r] button', el); if (a) a.click(); } };
      if (q0 && !(ctx.out && bus)) more().then(() => { if (el.isConnected) $('[data-r]', el).innerHTML = results(i.value); });
    },
    unmount() { map?.stop(); }, act(a, b) { if (a === 'from') { save({ farFrom: b.dataset.k, farTo: null }); location.hash = '#/out'; } if (a === 'near') { b.disabled = true; findMe().then(([x, y]) => { $('[data-r]', el).innerHTML = `<h2>Near you</h2><ul class="rows">${net.nearest(x, y, 6).map(({ p, km }) => placeRow(p, `${km < 1 ? `${Math.round(km * 20) * 50} m` : `${km.toFixed(1)} km`} away`)).join('')}</ul>`; }, () => {}).finally(() => { b.disabled = false; }); } },
  };
}
const ends = (net, l) => { if (l.ring) return `A ring of ${l.br[0].length - 1} stations`; const a = net.stations[l.br[0][0]].name, z = [...new Set(l.br.map(b => net.stations[b[b.length - 1]].name))], s = [...new Set(l.br.map(b => net.stations[b[0]].name))]; return esc(`${s.length > 1 ? s.join(', ') : a} to ${z.join(', ')}`); };

/* The metro and boats at a station, one row for each way you can go. Two services to the same end are one row. */
function metroRows(net, p, metro, at) {
  const seen = new Set(); return metro.flatMap(l => { const i = l.br[0].findIndex(s => p.members.includes(s)), n = l.br[0].length - 1; return [[1, 0], [0, n]].filter(([, e]) => l.ring || e !== i).map(([d, e]) => { const to = net.toward(l.i, d, d ? n - i : i), key = l.kin ? `${l.color}${to[0]}` : ''; if (key && seen.has(key)) return ''; seen.add(key); return metroRow(l.i, net.stations[l.ring ? to[0] : l.br[0][e]].name, net.metroAt(l.i, d, at, l.br[0][i])); }); }).join('');
}

// ── station ─────────────────────────────────────────────────────────────
let stTab = 'local', stDir = '', stPf = '';
export function stationView(ctx, [code]) {
  const { net, now } = ctx, p = net.place(code); if (!p) return missing('That station is not in this app'); saw(ctx, 'station', p.code);
  let el, minute = -1, more = 15, early = 4, open = false, feed = [], pfs = ''; stPf = ''; if (!p.lines.length) stTab = 'far'; else if (!p.rail) stTab = 'metro'; else if (stTab === 'metro') stTab = 'local';
  /* Which way a train goes: towards the start or the end of its line. */
  const side = l => net.side(l.tr, l.a);
  function draw() {
    minute = Math.floor(now()); const metro = p.lines.map(l => net.lines[l]).filter(l => l.freq), hubs = p.members.map(m => net.stations[m].code);
    const all = p.rail ? net.departures(p.members, now() - 180, now() + 180) : [], groups = new Map(); all.forEach(l => { const s = side(l); if (!groups.has(s)) groups.set(s, new Map()); const e = endOf(l.tr).name; groups.get(s).set(e, (groups.get(s).get(e) || 0) + 1); });
    if (stDir && !groups.has(stDir)) stDir = ''; const list = stDir ? all.filter(l => side(l) === stDir) : all; feed = list;
    const label = (k, m) => { const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]).join(', '); return `<button class="chip" data-act="dir" data-k="${k}" aria-pressed="${stDir === k}" style="${lineVars(net.lines[+k.slice(0, -1)])}"><span class="dot"></span>To ${esc(top)}</button>`; };
    const walks = p.members.flatMap(m => net.walks[m]).filter(([b]) => net.stations[b].place !== p).map(([b, w]) => `<li><a class="pick" href="#/s/${net.stations[b].place.code}"><span><b>${esc(net.stations[b].name)}</b><span class="small muted" style="display:block">About ${w} minutes on foot</span></span><span class="badges">${net.stations[b].lines.map(l => badge(net.lines[l])).join('')}</span></a></li>`);
    const tabs = [p.rail && ['local', 'Locals'], metro.length && ['metro', p.lines.some(l => net.lines[l].mode === 'metro') ? 'Metro' : 'Ferry'], (net.city.hubs ? Object.values(net.city.hubs) : HUBS).some(h => hubs.includes(h)) && ['far', 'Outstation'], !net.city.code && ['bus', 'Buses']].filter(Boolean);
    el.innerHTML = `${header(esc(p.name), store.marathi && p.mr ? `<span class="mr" lang="mr">${esc(p.mr)}</span>` : '', soundBtn(), 'boardy').replace(/^/, '<div class="sky">')}</div><div class="page"><div class="pad"><div class="cols"><section class="cmain stack stn1">
      <div class="duo"><button class="btn main" data-act="fromhere">Trains from here</button><button class="btn" data-act="tohere">Trains to here</button></div>
      ${tabs.length > 1 ? `<div class="chips" role="tablist">${tabs.map(([k, n]) => `<button class="chip" role="tab" data-act="tab" data-k="${k}" aria-selected="${stTab === k}">${n}</button>`).join('')}</div>` : ''}
      ${stTab === 'metro' ? `<ul class="rows">${metroRows(net, p, metro, now())}</ul>${metro.some(l => l.mode === 'ferry') ? '<p class="small muted">Boat times change with the sea and season. Ask at the jetty.</p>' : '<p class="small muted">First and last times are from the end of the line. Metro lines do not publish a time for every train.</p>'}`
      : stTab === 'bus' ? '<div data-buses><p class="muted">Loading buses</p></div>'
      : stTab === 'far' ? `<div data-far>${farBoard()}</div>`
      : `${groups.size > 1 ? `<div class="chips" role="group" aria-label="Direction"><button class="chip" data-act="dir" data-k="" aria-pressed="${!stDir}">All</button>${[...groups].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, m]) => label(k, m)).join('')}</div>` : ''}
        <div class="chips pfs" role="group" aria-label="Platform" data-pfs hidden></div>
        <div data-late></div><div class="bar"><h2>Coming next</h2><span class="small muted" data-src></span></div><ul class="cards next"></ul><div data-none></div><div class="pair"><button class="btn" data-act="more" hidden>Show 20 more</button><button class="btn" data-act="past" hidden aria-expanded="false">${icon('back')}Already left</button><button class="btn" data-act="allday">${icon('clock')}All trains, any day</button></div><div data-left hidden><div class="bar"><h2>Already left</h2><button class="link" data-act="early">Show earlier</button></div><ul class="cards past"></ul></div>`}</section><aside class="cside stack">${p.rail ? '<div data-plan></div>' : ''}
      ${walks.length ? `<div class="section"><h2>Walk to another line</h2><ul class="rows">${walks.join('')}</ul></div>` : ''}${windowHtml()}</aside></div></div></div>`; extras(); look(p.rail ? atPlatform(p, now) : here(placeOf(p))); follow(el, now); fill();
  }
  function extras() {
    const codes = p.members.map(m => net.stations[m].code);
    if (p.rail) ctx.loadPlans().then(P => { const k = codes.find(c => P[c]); if (k && el.isConnected) set(el, '[data-plan]', `<h2>Platforms</h2>${planSvg(net, p, P[k], '')}`); }, () => {});
    if (stTab === 'bus') ctx.loadBuses().then(B => { const L = B.filter(b => codes.some(c => b.at.has(c))); if (el.isConnected) set(el, '[data-buses]', L.length ? `<ul class="rows">${L.map(busRow).join('')}</ul><p class="small muted">Buses that pass near this station. Their times are not published, so ask at the stop.</p>` : '<div class="empty"><h3>No buses are listed near this station</h3></div>'); }, () => { if (el.isConnected) set(el, '[data-buses]', '<p class="note warn">Buses did not load. Go online once and open this tab again.</p>'); });
  }
  function fill() {
    const ul = $('.next', el); if (!ul) return; const n = now(), { left, ahead } = split(net, feed, n); set(el, '[data-src]', esc(liveText(n)));
    const mine = x => ({ exp: x.exp, pf: platform(net, x.l.tr, x.l.day, x.l.from)?.n, card: () => trainCard(x.l, n, { state: x.state }) }), more1 = others(n), all = [...ahead.map(mine), ...more1.filter(x => !x.gone)].sort((a, b) => a.exp - b.exp), next = all.filter(onPf);
    const past = [...left.map(mine), ...more1.filter(x => x.gone)].sort((a, b) => b.exp - a.exp).filter(onPf); platforms(all); $('[data-left]', el).hidden = !past.length || !open; { const b = $('[data-act=past]', el); b.hidden = !past.length; b.setAttribute('aria-expanded', open); }
    set(el, '[data-late]', lateStrip(stPf ? ahead.filter(x => onPf(mine(x))) : ahead, n)); $('[data-act=early]', el).hidden = past.length <= early; patch($('.past', el), (open ? past.slice(0, early) : []).map(x => x.card())); patch(ul, next.slice(0, more).map(x => x.card())); $('[data-act=more]', el).hidden = next.length <= more;
    if (next.length) set(el, '[data-none]', ''); else if (stPf) set(el, '[data-none]', `<div class="empty"><h3>Nothing known for platform ${esc(stPf)} in the next 3 hours</h3></div>`); else { const x = net.departures(p.members, n, n + 1440)[0]; set(el, '[data-none]', `<div class="empty"><h3>No locals in the next 3 hours</h3>${x ? `<p>The first one leaves at ${TT(x.dep)}.</p>` : ''}</div>`); }
  }
  /* Live rows the timetable list does not have: outstation trains, and locals we do not know. */
  function others(n) {
    if (stDir || live.board?.place !== p) return []; if (live.far.length && !ctx.out && !ctx.outAsked) { ctx.outAsked = true; ctx.loadOut().then(() => { if (el.isConnected) fill(); }, () => {}); }
    const far = live.far.map(r => { const t = ctx.out?.byNo.get(r.no); return [r, { far: true, href: t && `#/o/${r.no}/${r.day}` }, t]; }).map(([r, o, t]) => [t ? { ...r, from: t.from, to: t.to } : r, o]);
    return [...far, ...live.extra.map(r => [r, {}])].filter(([r]) => r.type === 'departed' ? n - r.exp < 45 : r.exp > n - 3).map(([r, o]) => ({ gone: r.type === 'departed', exp: r.exp, pf: r.platform, card: () => boardCard(r, n, o) }));
  }
  const onPf = x => !stPf || (x.pf || '').split(',').includes(stPf);
  function platforms(L) {
    const c = [...new Set(L.flatMap(x => (x.pf || '').split(',')).filter(Boolean))].sort((a, b) => parseInt(a) - parseInt(b) || (a < b ? -1 : 1)); if (stPf && !c.includes(stPf)) c.push(stPf); const box = $('[data-pfs]', el), h = c.length < 2 ? '' : `<button class="chip" data-act="pf" data-k="" aria-pressed="${!stPf}">All platforms</button>${c.map(x => `<button class="chip" data-act="pf" data-k="${esc(x)}" aria-pressed="${stPf === x}"><span class="sr">Platform </span>${esc(x)}</button>`).join('')}`;
    if (pfs !== h) { pfs = h; box.innerHTML = h; box.hidden = !h; }
  }
  function farBoard() {
    if (!ctx.out) { ctx.loadOut().then(() => { if (stTab === 'far') draw(); }, () => { const f = $('[data-far]', el); if (f) f.innerHTML = '<p class="note warn">Outstation trains did not load. Go online once and open this tab again.</p>'; }); return '<p class="muted">Loading outstation trains</p>'; }
    const day = dayOf(now()), L = [...ctx.out.calling(p.members.map(m => net.stations[m].code), day), ...ctx.out.calling(p.members.map(m => net.stations[m].code), day + 1)].map(c => [c, live.board?.place === p ? live.far.find(r => r.no === c.t.no && r.day === c.day) : null]).filter(([c, r]) => !c.ends && r?.type !== 'departed' && Math.max(c.dep, r?.exp || 0) >= now()).sort((a, b) => (a[1]?.exp ?? a[0].dep) - (b[1]?.exp ?? b[0].dep)).slice(0, 15);
    return L.length ? `<ul class="rows">${L.map(([c, r]) => farRow(c, now(), '', r)).join('')}</ul>${farWarn}` : '<div class="empty"><h2>No outstation trains listed here</h2></div>';
  }
  return {
    title: p.name, tab: 'search', air: 'platform', up: '#/search', mount(e) { el = e; draw(); },
    tick() {
      if (stTab === 'bus') return; if (stTab !== 'local') {
        const again = () => { const y = scrollY; draw(); scrollTo(0, y); }; if (Math.floor(now()) !== minute) again();
        if (stTab === 'far') refreshBoard(net, p.members.map(m => net.stations[m].code), now()).then(c => { if (c && el.isConnected && stTab === 'far') again(); }); return;
      }
      if (Math.floor(now()) !== minute) { minute = Math.floor(now()); feed = net.departures(p.members, now() - 180, now() + 180).filter(l => !stDir || side(l) === stDir); } fill();
      const near = feed.filter(l => l.dep > now() - 20); if (near.length) refreshBoard(net, boards(net, near, p.members), now()).then(c => { if (c && el.isConnected) fill(); });
    },
    act(a, b) {
      if (a === 'postcard') postcard(now());
      if (a === 'tab') { stTab = b.dataset.k; draw(); $(`[data-act=tab][data-k=${stTab}]`, el).focus(); } if (a === 'dir') { stDir = b.dataset.k; more = 15; draw(); $(`[data-act=dir][data-k="${stDir}"]`, el)?.focus({ preventScroll: true }); } if (a === 'more') { more += 20; fill(); } if (a === 'early') { early += 10; fill(); } if (a === 'past') { open = !open; fill(); if (open) $('[data-left]', el).scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); }
      if (a === 'pf') { stPf = b.dataset.k; more = 15; fill(); $(`[data-act=pf][data-k="${stPf}"]`, el)?.focus({ preventScroll: true }); }
      if (a === 'allday') allTrains(ctx, `Trains at ${p.name}`, { from: p.members, keep: l => !stDir || side(l) === stDir });
      if (a === 'fromhere') choosePlace('Where to?', q => { location.hash = `#/go/${p.code}/${q.code}`; }, p);
      if (a === 'tohere') choosePlace('Where from?', q => { location.hash = `#/go/${q.code}/${p.code}`; }, p);
    },
  };
}
const HUBS = ['CSMT', 'LTT', 'BDTS', 'DR', 'DDR', 'MMCT', 'BVI', 'ADH', 'TNA', 'KYN', 'PNVL', 'BSR', 'VR', 'PLG', 'BOR', 'DRD', 'KJT', 'KSRA', 'DIVA', 'BUD', 'DI'];

// ── a line and its stations ─────────────────────────────────────────────
export function lineView(ctx, [id, br = '0']) {
  const { net, now } = ctx, line = net.lines.find(l => l.id === id); if (!line) return missing('That line is not in this app');
  const k = Math.min(line.br.length - 1, +br || 0), ids = line.br[k], nm = i => net.stations[i].name; let map;
  return {
    title: lineTitle(line), tab: 'search', up: '#/search',
    mount(e) {
      e.innerHTML = `<div style="${lineAccent(line)}">${header(esc(line.name), line.full ? esc(line.full) : ends(net, line), '', 'boardy').replace(/^/, '<div class="sky">')}</div><div class="page"><div class="pad${line.mode === 'ferry' ? ' narrow' : ' mapped'}"><div class="stack narrow2">
        ${line.br.length > 1 ? `<div class="chips" role="group" aria-label="Branch">${line.br.map((b, i) => `<a class="chip" style="text-decoration:none" href="#/l/${id}/${i}" aria-current="${i === k}">${esc(nm(b[0]))} to ${esc(nm(b[b.length - 1]))}</a>`).join('')}</div>` : ''}
        ${line.freq ? `<ul class="rows">${[0, 1].map(d => metroRow(line.i, nm(net.toward(line.i, d, 0)[0]), net.metroAt(line.i, d, now()))).join('')}</ul><p class="small muted">${line.ring ? 'Once round takes' : 'End to end takes'} about ${Math.round(line.freq.run.reduce((a, b) => a + b, 0))} minutes.${line.fare ? ` About ${rupees(line.fare)}.` : ''}${line.tip ? ` ${esc(line.tip)}` : ''}${line.mode === 'ferry' ? ' Times change with the sea and season. Ask at the jetty.' : ''}</p>${line.freq.times ? line.freq.times.map((L, i) => `<h2>From ${esc(nm(ids[i ? ids.length - 1 : 0]))}</h2><p class="times">${L.map(t => `<span>${TT(t)}</span>`).join('')}</p>`).join('') : ''}` : '<p class="small muted">Tap a station to see its trains.</p>'}
        <div class="stops">${ids.map(s => { const st = net.stations[s], o = st.place.lines.filter(l => l !== line.i); return `<a class="stop" href="#/s/${st.place.code}"><span class="k"></span><span class="nm">${esc(st.name)}${o.length ? `<small>Change for ${esc(o.map(x => net.lines[x].name).join(', '))}</small>` : ''}</span><span></span></a>`; }).join('')}</div></div>${line.mode === 'ferry' ? '' : '<aside class="hmap"><div data-map></div></aside>'}</div></div></div>`; look(lineTour(line)); if (line.mode !== 'ferry') map = beside(ctx, e, line);
    }, unmount() { map?.stop(); },
  };
}

function sheetShare(after) {
  const d = sheet('Share the routes you look up?', '<p>We get the route or station, the hour, your city and the station nearest to you, under a random number. Your exact position never leaves this phone. It helps us fix the right trains first.</p><button class="btn main" data-ok>Yes, I am 18 or older</button><button class="btn quiet" data-close>No thanks</button>', true); d.addEventListener('close', after); $('[data-ok]', d).onclick = () => { P.share(true); d.close(); prompt(); };
}
const page = (file, title) => fetch(file).then(r => r.text()).then(h => { const d = sheet(title, '<div class="prose"></div>'), m = new DOMParser().parseFromString(h, 'text/html').querySelector('main'); m.querySelector('h1').remove(); $('.prose', d).append(...m.childNodes); }).catch(() => toast('The page did not load. Try again.'));
export const privacy = () => page('privacy.html', 'Privacy');
/* Asks first, then deletes on the server too. Without internet nothing is claimed to be gone. */
function account(ctx, what, after) {
  const [title, text, yes, fn] = what === 'leave' ? ['Delete your account?', 'Your email and mobile number are deleted from our server at once. The app keeps working.', 'Delete my account', P.leave] : ['Stop sharing?', 'The routes you shared are deleted from our server too.', 'Stop and delete', P.unshare];
  const d = sheet(title, `<p>${text}</p><button class="btn main" data-ok>${yes}</button><button class="btn quiet" data-close>Keep it</button>`, true), b = $('[data-ok]', d);
  b.onclick = () => { b.disabled = true; fn().then(() => { d.close(); toast('Deleted'); }, () => { d.close(); toast(what === 'leave' ? 'Not deleted yet. This needs internet.' : 'Sharing is off. Deleting the old routes needs internet, so try again later.'); }).finally(after); };
}

// ── settings ────────────────────────────────────────────────────────────
export function settingsView(ctx) {
  const { net, now } = ctx; let el; const today = dayOf(now()), auto = !!HOLIDAYS[new Date(today * 864e5).toISOString().slice(5, 10)];
  const sw = (k, t, on = store[k]) => `<label class="set"><b>${t}</b><input class="switch" type="checkbox" data-act="sw" data-k="${k}" ${on ? 'checked' : ''}></label>`;
  /* Shown only when the server has these switched on, or holds something of this person. */
  const you = () => { const m = P.me, u = m.on?.use; return m.on?.join || m.me || u || m.who ? `<div class="section"><h2>You</h2><div class="rows">${m.me ? `<div class="set"><span><b>${esc(m.me.email)}</b><p>${m.me.phone ? `${esc(m.me.phone)}, ${m.me.ok ? 'confirmed' : 'not confirmed'}` : 'Signed in'}</p></span><button class="link" data-act="leave">Delete</button></div>${m.on?.sms && m.me.phone && !m.me.ok ? '<div class="set"><b>Confirm your number</b><button class="link" data-act="join">Send a code</button></div>' : ''}` : m.on?.join ? '<div class="set"><b>Sign in with your email</b><button class="link" data-act="join">Sign in</button></div>' : ''}${u || m.share ? `<label class="set"><span><b>Share the routes I look up</b><p>With the nearest station, never your exact place</p></span><input class="switch" type="checkbox" data-act="share" ${m.share ? 'checked' : ''}></label>` : ''}${!m.share && m.who ? '<div class="set"><b>Routes shared before are still stored</b><button class="link" data-act="forget">Delete</button></div>' : ''}${u ? `<label class="set"><span><b>Count me</b><p>One “opened” a day, with no name or number</p></span><input class="switch" type="checkbox" data-act="count" ${m.count ? 'checked' : ''}></label>` : ''}</div></div>` : ''; };
  const draw = () => { const b = el && $('[data-you]', el); if (b) b.innerHTML = you(); };
  return {
    title: 'Settings', tab: 'set', up: '#/',
    mount(e) {
      el = e; el.innerHTML = `<div class="sky">${header('Settings', '', soundBtn())}</div><div class="page"><div class="pad"><div class="section" style="margin-top:4px"><h2>Style</h2>${worldPicker()}</div><div class="setcols"><div class="section"><h2>Text size</h2>${sizePicker()}</div>
        <div class="section"><h2>Your trip</h2><div class="rows"><div class="set"><b>City</b><button class="btn" data-act="city" style="width:auto;margin:0">${esc(net.city.name)}</button></div><label class="set"><b>Open the app on</b><select class="input" data-k="land">${[['auto', 'What I use most'], ['near', 'City trains'], ['far', 'Outstation']].map(([v, n]) => `<option value="${v}" ${store.land === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label><div class="set"><b>Walk to the station</b><span class="step"><button data-act="walk" data-d="-1" aria-label="One minute less">−</button><output>${store.walk} min</output><button data-act="walk" data-d="1" aria-label="One minute more">+</button></span></div>${sw('flip', 'Turn saved routes around after 2 pm')}${sw('holiday', 'Holiday timetable today', net.holiday(today))}${sw('liveData', 'Live trains')}</div></div>
        <div class="section"><h2>Display</h2><div class="rows"><label class="set"><b>Light or dark</b><select class="input" data-k="theme">${[['auto', 'Dark after sunset'], ['light', 'Light'], ['dark', 'Dark']].map(([v, n]) => `<option value="${v}" ${store.theme === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${sw('marathi', 'Marathi station names')}${sw('h24', '24-hour clock')}${sw('here', 'Show the place I am in')}${sw('still', 'Less movement')}${navigator.vibrate ? sw('touch', 'Vibrate on tap') : ''}</div></div><div data-you>${you()}</div></div>
        <div class="foot"><button class="link" data-act="privacy">Privacy</button><button class="link" data-act="terms">Terms</button><button class="link" data-act="legal">Legal</button><button class="link" data-act="wipe">Erase my data</button><p class="small muted">RailVista ${VERSION}. Not an official railway app.</p></div></div></div>`;
      pickWorld(el, today, () => { ctx.theme(); ctx.settle(); });
      el.addEventListener('change', x => { if (x.target.name === 'size') { save({ size: +x.target.value }); ctx.theme(); } });
      $$('select', el).forEach(q => { q.onchange = () => { save({ [q.dataset.k]: q.value }); ctx.theme(); }; });
    },
    act(a, b) {
      if (a === 'walk') { save({ walk: Math.max(0, Math.min(45, store.walk + +b.dataset.d)) }); $('output', el).textContent = `${store.walk} min`; }
      if (a === 'sw') { const k = b.dataset.k; if (k === 'holiday') save({ holiday: b.checked === auto ? null : { day: today, on: b.checked } }); else save({ [k]: b.checked }); ctx.theme(); if (k === 'liveData' && !b.checked) off(net); }
      if (a === 'privacy') privacy(); if (a === 'terms') page('terms.html', 'Terms of use'); if (a === 'join') location.hash = '#/join/set'; if (a === 'leave') account(ctx, 'leave', () => draw()); if (a === 'forget') account(ctx, 'forget', () => draw());
      if (a === 'count') P.count(b.checked);
      if (a === 'share') { if (b.checked) sheetShare(draw); else { b.checked = true; account(ctx, 'forget', draw); } }
      if (a === 'legal') sheet('Legal', '<div class="prose small"><p>RailVista is not an official railway app and is not linked to Indian Railways, Mumbai Metro, BEST or any government body. Times and fares can change. Check before you travel.</p><p>Official information: <a href="https://wr.indianrailways.gov.in">Western Railway</a>, <a href="https://cr.indianrailways.gov.in">Central Railway</a>, <a href="https://indianrailways.gov.in">Indian Railways</a>, <a href="https://www.mmrcl.com">Mumbai Metro line 3</a>, <a href="https://www.reliancemumbaimetro.com">line 1</a>, <a href="https://www.delhimetrorail.com">Delhi Metro</a>, <a href="https://english.bmrc.co.in">Bengaluru Metro</a>.</p><p>Contains data adapted from Mumbai Data Atlas (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>) and © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL). Sounds include recordings by sankalp and chhavi (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, shortened).</p></div>', true);
      if (a === 'wipe') { const d = sheet('Erase everything?', `<p>This removes your saved routes, recent stations and settings from this phone${P.me.me || P.me.who ? ', and your account and shared routes from our server' : ''}. It cannot be undone.</p><button class="btn main" data-ok>Erase my data</button><button class="btn quiet" data-close>Keep it</button>`, true); $('[data-ok]', d).onclick = async x => { x.target.disabled = true; try { await P.eraseAll(); } catch { d.close(); toast('Not finished. Deleting what our server holds needs internet.'); return; } wipe(); location.hash = '#/'; location.reload(); }; }
    },
  };
}
export function missing(text) { const html = `<div class="sky">${header('Not found', '')}</div><div class="page"><div class="empty"><h2>${esc(text)}</h2><a class="btn main" href="#/">Go to the start</a></div></div>`; return { title: 'Not found', tab: 'route', up: '#/', html, mount(e) { e.innerHTML = html; } }; }
