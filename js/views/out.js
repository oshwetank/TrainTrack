/* Outstation trains: find one by its two stations, by number or name, or from your ticket; then follow it. */
import { esc, icon, $, $$, T, TT, until, mins, plural, dayName, dateLine, dateShort, DAYS, header, sheet, set, toast } from '../ui.js';
import { saw } from '../people.js';
import { store, save } from '../store.js';
import { dayOf, dateOf } from '../engine.js';
import { runs, refreshRun, ago } from '../live.js';
import { pinHtml, movePin } from '../marker.js';
import { missing } from './pages.js';
import { ticketList, addTicket, ticketOf } from './tickets.js';
import { doors, doorRow, toStation, reachable } from './door.js';
import { share, farLink, halts } from '../share.js';
import { look, india, aboardFar, follow, windowHtml, postcard } from '../world/window.js';

export const farWarn = `<p class="note warn">${icon('info')}<span>Outstation times are from April 2026 and some have changed since. Check NTES or your ticket before you travel.</span></p>`;
let only = '', NET = null;
/* What the app holds just now: the trains of the Mumbai region, or all of India. */
const says = all => { only = all ? 'The app shows direct trains only.' : 'So far the app has loaded only the trains of the Mumbai region.'; };
const dayBits = t => !t.days ? 'Running days not known' : t.days === 127 ? 'Every day' : `Runs ${DAYS.filter((_, i) => t.days >> i & 1).map(d => d.slice(0, 3)).join(', ')}`;
export const farPick = t => `<li><a class="pick" href="#/o/${t.no}"><span><b>${esc(t.name)}</b><span class="small muted" style="display:block">${t.no}, ${esc(t.from)} to ${esc(t.to)}. ${dayBits(t)}</span></span>${icon('go')}</a></li>`;
export const farRow = (c, now, to, r) => `<li><a class="row" href="${farHref(c)}"><span class="t">${T(c.dep)}<small>${dayOf(c.dep) === dayOf(now) ? (store.h24 ? 'today' : TT(c.dep).split(' ')[1]) : dayName(dayOf(c.dep)).slice(0, 3)}</small></span><span><span class="n">${esc(c.t.name)}</span><span class="d" style="display:block">${c.t.no} to ${esc(to || c.t.to)}, from ${esc(c.t.stops[c.i].n)}${c.reach ? `. Arrives ${dayOf(c.reach) !== dayOf(c.dep) ? `${dayName(dayOf(c.reach)).slice(0, 3)} ` : ''}${TT(c.reach)}, ${mins(c.reach - c.dep)}` : ''}${c.sure ? '' : '. Check running days'}</span>${r ? `<span class="w live" style="display:block"><i class="pulse"></i> ${r.platform ? `Platform ${esc(r.platform.replace(',', ' or '))}. ` : ''}${/cancel/i.test(r.type) ? 'Reported cancelled' : r.delay ? `<span class="late">${r.delay} min late</span>, expected ${T(r.exp)}` : r.early ? `<span class="ok">Arriving ${r.early} min early</span>` : r.delay === 0 ? '<span class="ok">On time</span>' : ''}</span>` : ''}</span><span class="in">${until(c.dep, now)}</span></a></li>`;
const farHref = c => { const a = c.t.stops[c.i]?.c, b = c.j !== undefined && c.t.stops[c.j]?.c; return `#/o/${c.t.no}/${c.day}${a && b ? `/${a}/${b}` : ''}`; };

/* A city with several stations counts as one place. The words after the bar are other names people type. */
const CITY = { 'Mumbai|bombay': 'CSMT DR DDR LTT MMCT BDTS BVI ADH TNA KYN PNVL BSR', 'Delhi|new': 'NDLS NZM DLI ANVT DEC DEE DKZ', 'Bengaluru|bangalore': 'SMVB SBC YPR BNC KJM', 'Chennai|madras': 'MAS MS TBM MSB', 'Kolkata|calcutta howrah sealdah': 'HWH SDAH KOAA SHM SRC', 'Hyderabad|secunderabad': 'HYB SC KCG', 'Ahmedabad|amdavad': 'ADI SBT SBIB', 'Goa|panaji margao': 'MAO KRMI THVM', 'Varanasi|kashi banaras benares': 'BSB BSBS', 'Prayagraj|allahabad': 'PRYJ PCOI PRG', 'Patna|': 'PNBE PPTA DNR', 'Lucknow|': 'LKO LJN LC', 'Kanpur|': 'CNB CPA', 'Agra|': 'AGC AF', 'Pune|poona': 'PUNE', 'Vadodara|baroda': 'BRC', 'Nashik|nasik': 'NK' };
const cities = Object.entries(CITY).map(([k, v]) => ({ key: `*${k.split('|')[0]}`, name: k.split('|')[0], also: k.toLowerCase(), codes: v.split(' ') }));
/* "*Delhi" is every station of a city, "Surat" is one station. Gives the names used in the timetable. */
const own = key => key?.startsWith('@') ? NET?.place(key.slice(1)) : null;
export function places(out, key) { if (!key) return []; if (own(key)) return out.names.filter(n => n[1]).map(n => n[0]); const c = cities.find(x => x.key === key); return c ? out.names.filter(n => c.codes.includes(n[2] || n[1])).map(n => n[0]) : out.names.some(n => n[0] === key) ? [key] : []; }
const label = key => own(key) ? own(key).name : key?.startsWith('@') ? '' : key?.startsWith('*') ? key.slice(1) : key || '';
function find(out, q) {
  const s = q.trim().toLowerCase(); if (!s) return []; const C = cities.filter(c => c.also.split(/[| ]/).some(w => w && w.startsWith(s))).map(c => ({ key: c.key, name: c.name, sub: c.codes.length > 1 ? `All stations: ${places(out, c.key).slice(0, 3).join(', ')}${c.codes.length > 3 ? ' and more' : ''}` : places(out, c.key)[0] }));
  const L = out.names.filter(n => n[0].toLowerCase().includes(s) || (n[2] || n[1] || '').toLowerCase() === s).sort((a, b) => ((b[2] || b[1]).toLowerCase() === s) - ((a[2] || a[1]).toLowerCase() === s) || b[0].toLowerCase().startsWith(s) - a[0].toLowerCase().startsWith(s) || out.busy.get(b[0]) - out.busy.get(a[0]) || a[0].length - b[0].length);
  const near = s.length < 2 ? [] : NET.places.filter(p => p.lines.length && p.name.toLowerCase().split(/[ (]/).some(w => w.startsWith(s)) | p.name.toLowerCase().startsWith(s)).slice(0, 6).map(p => ({ key: `@${p.code}`, name: p.name, sub: `In ${NET.city.name}. The app plans the way from door to door` }));
  return [...C.filter(c => c.sub), ...near, ...L.slice(0, 30).map(n => ({ key: n[0], name: n[0], sub: n[1] ? `${n[2] || n[1]}. Only trains from this station` : n[2] || '' }))];
}
function chooseFar(ctx, title, skip, done) {
  const out = ctx.out;
  const row = p => `<li><button class="pick" data-key="${esc(p.key)}"><span><b>${esc(p.name)}</b><span class="small muted" style="display:block">${esc(p.sub || '')}</span></span>${icon('go')}</button></li>`;
  const list = q => { const L = q.trim() ? find(out, q) : cities.map(c => ({ key: c.key, name: c.name, sub: places(out, c.key).slice(0, 3).join(', ') })); return L.length ? `${q.trim() ? '' : '<h2>Big cities</h2>'}<ul class="rows">${L.filter(p => p.key !== skip).map(row).join('')}</ul>` : `<div class="empty"><h2>No station matches “${esc(q.trim())}”</h2><p>${only}</p></div>`; };
  const d = sheet(title, `<div class="stack" style="position:sticky;top:0;background:var(--ground);padding:4px 0 8px;z-index:2"><label><span class="sr">City or station</span><input class="input" type="search" placeholder="City, station or code" autocomplete="off" enterkeyhint="search" spellcheck="false" autofocus></label></div><p class="small muted" data-all role="status"></p><div class="stack" data-list aria-live="polite">${list('')}</div>`), i = $('input', d), all = $('[data-all]', d);
  if (ctx.all) all.remove(); else { all.textContent = 'Getting every station in India. This happens once.'; ctx.loadIndia().then(() => { says(true); if (d.isConnected) { all.remove(); $('[data-list]', d).innerHTML = list(i.value); } }, () => { all.textContent = 'Only trains of the Mumbai region for now. Go online once to get the rest of India.'; }); }
  i.oninput = () => { $('[data-list]', d).innerHTML = list(i.value); }; i.onkeydown = e => { if (e.key === 'Enter' && i.value.trim()) $('[data-key]', d)?.click(); };
  d.addEventListener('click', e => { const b = e.target.closest('[data-key]'); if (b) { d.close(); done(b.dataset.key); } });
}

/* The train you were following, at the top of the Outstation page and the first screen. */
export function trackHtml(now) {
  const k = store.track; if (!k) return ''; const r = runs.get(k.no)?.run, live = r && r.day === k.day ? r : null, late = live?.late || 0; if (now > k.arr + late + 180) return ''; const on = now >= k.dep + late, done = now >= k.arr + late, f = Math.max(0, Math.min(1, (now - k.dep - late) / (k.arr - k.dep || 1)));
  return `<div class="track1"><a href="${esc(k.href)}"><span class="tk1"><b>${esc(k.name)}</b><span>${esc(k.no)}</span></span><span class="tk2"><span><b>${T(k.dep + late)}</b>${esc(k.from)}</span><i style="--f:${f.toFixed(3)}" class="${on && !done ? 'on' : ''}"></i><span><b>${T(k.arr + late)}</b>${esc(k.to)}</span></span><span class="tk3">${live?.cancelled ? '<b class="late">Reported cancelled</b>' : done ? 'Should have arrived' : on ? `On its way, ${mins(Math.max(1, Math.round(k.arr + late - now)))} to go` : `Leaves ${dayOf(k.dep) === dayOf(now) ? '' : `${dateLine(dayOf(k.dep))}, `}in ${until(k.dep + late, now)}`}${live && !live.cancelled ? late > 0 ? `. <b class="late">${mins(late)} late</b>` : late < 0 ? `. <b class="ok">${-late} min early</b>` : '. <b class="ok">On time</b>' : done ? ', by timetable' : on ? ' by timetable' : ''}</span></a><button class="icon" data-act="untrack" aria-label="Stop following ${esc(k.name)}">${icon('x')}</button></div>`;
}
export const untrack = again => { const old = store.track; save({ track: null }); again(); toast('Not following it any more', 'Undo', () => { save({ track: old }); again(); }); };
let tab = 'way', query = '', when = null;                                      // stay as they were while the app is open
export function outView(ctx) {
  const { now, net } = ctx; NET = net; says(ctx.all); let el, lim = 20, minute = -1;
  const from = () => store.farFrom ?? net.city.far, to = () => store.farTo;
  const field = (k, v, q) => `<button class="stn ${v ? '' : 'ask'}" data-act="${k}" aria-label="${v ? `${k === 'ffrom' ? 'From' : 'To'} ${esc(label(v))}. Change` : q}"><span class="en">${v ? esc(label(v)) : q}</span></button>`;
  function whole(a, b) {
    const d = dayOf(now()), from1 = when === null ? now() : Math.max(now(), when * 1440), L = doors(net, ctx.out, { a, b, A: a ? [] : places(ctx.out, from()), B: b ? [] : places(ctx.out, to()), from: from1, until: when === null ? now() + ((a ? to() : from()) ? 3 : 1) * 1440 : (when + 1) * 1440 });
    if (a && b) return `<div class="empty"><h2>Both are in ${esc(net.city.name)}</h2><p>For this trip, use the Trains tab.</p></div>`; if (b && !store.farFrom) return '<p class="muted">Choose where you start.</p>'; if (!L.length) return `<div class="empty"><h2>No direct train found</h2><p>${when !== null ? 'Try another day.' : 'Try a bigger station nearby.'} ${only}</p></div>`;
    const soon = L.filter(c => c.leave < L[0].leave + 1440), best = to() ? soon.reduce((p, c) => c.reach < p.reach ? c : p) : null; let last = null;
    return `${L.slice(0, lim).map(c => { const k = dayOf(c.leave), h = k !== last ? `${last === null ? '' : '</ul>'}<h2>${k === d ? 'Leave today' : k === d + 1 ? 'Leave tomorrow' : `Leave ${dateLine(k)}`}</h2><ul class="rows">` : ''; last = k; return h + doorRow(c, now(), a, b, c === best); }).join('')}</ul>${L.length > lim ? '<button class="btn" data-act="more">Show more trains</button>' : ''}<p class="note">${icon('info')}<span>Each trip leaves you time at the station. Tap one for the full directions.</span></p>${farWarn}`;
  }
  function trains() {
    if (own(from()) || own(to())) return whole(own(from()), own(to()));
    const out = ctx.out, A = places(out, from()), B = places(out, to()), d = dayOf(now()), a = when === null ? now() : Math.max(now(), when * 1440), L = out.between(A, B, a, when === null ? now() + (B.length ? 7 : 1.5) * 1440 : (when + 1) * 1440).filter(c => B.length || !c.t.stops.slice(c.i + 1).every(s => s.hub));
    if (!ctx.all && A.length && B.length && ![...A, ...B].some(n => out.names.find(x => x[0] === n)[1])) rest();
    const local = A.length && B.length && [...A, ...B].every(n => out.names.find(x => x[0] === n)[1]);
    if (!L.length) return `<div class="empty"><h2>No direct train found</h2><p>${local ? `For a trip inside ${esc(net.city.name)}, use the Trains tab.` : when !== null ? 'Try another day.' : 'Try a bigger station nearby.'} ${only}</p>${when !== null ? '<button class="btn main" data-act="anyday">Look at the next 7 days</button>' : ''}</div>`;
    let last = null; const rows = L.slice(0, lim).map(c => { c.reach = B.length ? c.arr : null; const k = dayOf(c.dep), h = k !== last ? `${last === null ? '' : '</ul>'}<h2>${k === d ? 'Today' : k === d + 1 ? 'Tomorrow' : dateLine(k)}</h2><ul class="rows">` : ''; last = k; return h + farRow(c, now(), B.length ? c.t.stops[c.j].n : null); }).join('');
    return `${rows}</ul>${L.length > lim ? '<button class="btn" data-act="more">Show more trains</button>' : ''}${farWarn}<p class="small muted">${only}</p>`;
  }
  function numbers() {
    const q = query.trim().toLowerCase(), L = q && ctx.out.trains.filter(t => t.no.startsWith(q) || (q.length > 1 && `${t.name} ${t.from} ${t.to}`.toLowerCase().includes(q))); if (!q) return `<p class="muted">Type a train number, such as 12951, or part of its name.</p>`;
    if (L.length) return `<ul class="rows">${L.slice(0, lim).map(farPick).join('')}</ul>${L.length > lim ? '<button class="btn" data-act="more">Show more trains</button>' : ''}`;
    return /^\d{5}$/.test(q) ? `<div class="empty"><h2>Train ${esc(q)} is not in this app’s timetable</h2><p>It may still be on the live service. You need internet for this.</p><a class="btn main" href="#/o/${esc(q)}">Look it up live</a></div>` : `<div class="empty"><h2>Nothing matches “${esc(query.trim())}”</h2><p>${only}</p></div>`;
  }
  const body = () => tab === 'pnr' ? ticketList(ctx) : !ctx.out ? `<p class="sr">Loading outstation trains</p><ul class="rows ghost" aria-hidden="true">${'<li><span class="row"><span><b>10:00</b></span><span><b>Mumbai Express</b><small>To New Delhi</small></span></span></li>'.repeat(6)}</ul>` : tab === 'no' ? numbers() : trains();
  const days = () => { const d = dayOf(now()), c = (v, t) => `<button class="chip" data-act="day" data-k="${v ?? ''}" aria-pressed="${when === v}">${t}</button>`; return `<div class="chips" role="group" aria-label="Day">${c(null, 'Soonest')}${c(d, 'Today')}${c(d + 1, 'Tomorrow')}<label class="chip datechip${when !== null && when !== d && when !== d + 1 ? ' on' : ''}">${icon('cal')}${when !== null && when !== d && when !== d + 1 ? dateShort(when) : 'Date'}<input type="date" data-date aria-label="Pick a day" min="${dateOf(d).toISOString().slice(0, 10)}" value="${when === null ? '' : dateOf(when).toISOString().slice(0, 10)}"></label></div>`; };
  const top = () => `<div class="seg3" role="group" aria-label="Find by">${[['way', 'Stations'], ['no', 'Train no.'], ['pnr', 'My tickets']].map(([k, n]) => `<button data-act="tab" data-k="${k}" aria-pressed="${tab === k}">${n}</button>`).join('')}</div>
    ${tab === 'way' ? `<div class="sign board farboard"><div class="route"><span class="rail" aria-hidden="true"><i></i></span>${field('ffrom', from(), 'Where from?')}${field('fto', to(), 'Where to?')}<button class="icon swap" data-act="fswap" aria-label="Swap direction">${icon('swap')}</button></div></div>${days()}` : tab === 'no' ? `<label class="field"><span>Train number or name</span><input class="input" type="search" data-q value="${esc(query)}" placeholder="12951 or Rajdhani" autocomplete="off" enterkeyhint="search" spellcheck="false"></label>` : ''}`;
  const show = () => { set(el, '[data-r]', body()); set(el, '[data-track]', trackHtml(now())); };
  function draw() {
    set(el, '[data-top]', top()); show(); const q = $('[data-q]', el); if (q) { q.oninput = () => { query = q.value; lim = 20; if (!ctx.all && query.trim().length > 2) rest(); show(); }; q.onkeydown = e => { if (e.key === 'Enter') { const a = $('[data-r] a', el); if (a && query.trim()) location.hash = a.getAttribute('href'); } }; }
    const d = $('[data-date]', el); if (d) d.onchange = () => { const v = Date.parse(`${d.value}T00:00:00Z`) / 864e5; if (Number.isFinite(v)) { when = v; lim = 20; draw(); } };
  }
  /* The rest of India, when it was fetched before or is needed now. */
  const rest = () => ctx.loadIndia().then(() => { says(true); if (el.isConnected) show(); }, () => {});
  const load = () => ctx.loadOut().then(() => { says(ctx.all); if (el.isConnected) draw(); if (store.india && !ctx.all) rest(); }, () => { if (el.isConnected && tab !== 'pnr') set(el, '[data-r]', `<div class="empty"><h2>Outstation trains did not load</h2><p>They need internet the first time. After that they work offline.</p><button class="btn main" data-act="retry">Try again</button></div>`); });
  return {
    title: 'Outstation trains', tab: 'out',
    mount(e) { el = e; if (when !== null && when < dayOf(now())) when = null; el.innerHTML = `<div class="sky"><header class="sign head"><h1>Outstation trains</h1></header></div><div class="page"><div class="pad finder"><div class="stack fside"><div data-track></div><div class="stack" data-top></div></div><div class="stack" data-r aria-live="polite"></div></div></div>`; look(india()); draw(); if (!ctx.out) load(); },
    tick() { const m = Math.floor(now()); if (m !== minute) { minute = m; show(); } },
    act(a, b) {
      if (a === 'tab') { tab = b.dataset.k; lim = 20; draw(); $(`[data-act=tab][data-k=${tab}]`, el).focus({ preventScroll: true }); if (tab === 'no') $('[data-q]', el).focus(); }
      if (a === 'ffrom' || a === 'fto') { if (!ctx.out) return; const k = a === 'ffrom' ? 'farFrom' : 'farTo'; chooseFar(ctx, a === 'ffrom' ? 'Where from?' : 'Where to?', a === 'ffrom' ? to() : from(), v => { save({ farFrom: from(), [k]: v }); lim = 20; draw(); if (from() && to()) saw(ctx, 'far', from(), to()); }); }
      if (a === 'fswap') { save({ farFrom: to() || '', farTo: from() || null }); if (!store.farFrom) save({ farFrom: net.city.far, farTo: null }); lim = 20; draw(); $('.swap', el)?.focus({ preventScroll: true }); }
      if (a === 'day') { when = b.dataset.k ? +b.dataset.k : null; lim = 20; draw(); } if (a === 'anyday') { when = null; draw(); }
      if (a === 'more') { lim += 30; show(); } if (a === 'retry') load(); if (a === 'untrack') untrack(show); if (a === 'addpnr') addTicket(ctx);
    },
  };
}

// ── one outstation train ────────────────────────────────────────────────
export function farView(ctx, [no, d, A, B]) {
  let el, t, day, asked = false, tried = false, sig = ''; const { net, now } = ctx, run = () => { const r = runs.get(no)?.run; return r && r.day === day ? r : null; };
  /* The live answer carries the stops as they are today, so it replaces the older timetable. */
  const shape = r => { const S = r.stops.map(s => { const p = net.place(s.c); return { n: s.n, c: s.c, hub: p?.rail ? s.c : '', arr: s.arr, dep: s.dep, pf: s.pf }; }); return { no, name: t?.name || r.name || `Train ${no}`, days: t?.days ?? null, stops: S, from: S[0].n, to: S.at(-1).n }; };
  const end = () => day * 1440 + t.stops.at(-1).arr, idx = c => c ? t.stops.findIndex(s => s.c === c) : -1;
  function start() {
    t = ctx.out?.byNo.get(no); if (d) day = +d; if (!t) { lookup(); return; }
    if (!d) { day = dayOf(now()) + 1; for (let k = -3; k < 9; k++) { const q = dayOf(now()) + k; if (ctx.out.runsFrom(t, q) !== false && q * 1440 + t.stops.at(-1).arr > now()) { day = q; break; } } }
    draw(); ask(); keep();
  }
  /* The last train looked at is kept, so that the app can open on it next time. */
  function keep() { const S = t.stops, a = Math.max(0, idx(A)), b = idx(B) > a ? idx(B) : S.length - 1, x = day * 1440; if (x + S[b].arr + 180 > now()) save({ track: { no, name: t.name.slice(0, 90), day, from: S[a].n, to: S[b].n, dep: x + S[a].dep, arr: x + S[b].arr, href: `#/o/${no}/${day}${A && B ? `/${A}/${B}` : ''}` } }); }
  function lookup() {
    if (!ctx.all && !tried) { tried = true; ctx.loadIndia().then(() => { if (el.isConnected) start(); }, () => { if (el.isConnected) lookup(); }); return; }
    const say = (h, p, b = '') => { el.innerHTML = `<div class="sky">${header(`Train ${esc(no)}`, '')}</div><div class="page"><div class="empty"><h2>${h}</h2><p>${p}</p>${b}</div></div>`; }, again = '<button class="btn main" data-act="again">Try again</button>'; if (!/^\d{5}$/.test(no)) { say('No such train', 'Outstation train numbers have 5 digits.'); return; }
    say('Looking it up', 'Asking the live service about this train.'); refreshRun(no, now()).then(() => { if (!el.isConnected || t) return; const r = runs.get(no); if (r?.run) { day = r.run.day; t = shape(r.run); draw(); return; } if (r?.err === 'none') say('Train not found', 'Check the number on your ticket.'); else if (!store.liveData) say('Live times are off', 'Switch them on in Settings to look up this train.'); else say('Could not look it up', r?.err === 'limit' ? 'The live service has reached its limit for now. Try later.' : 'Check your internet and try again.', again); });
  }
  function draw() {
    const r = run(); if (r) t = shape(r); sig = `${day}|${r ? r.at : 0}`; const S = t.stops, n = S.length - 1, a = idx(A), b = idx(B), late = r?.late || 0, i0 = a >= 0 ? a : 0, i1 = b > i0 ? b : n;
    el.innerHTML = `<div style="--line:#2f63a8;--on-line:#fff" class="farpage"><div class="sky" style="--gap:196px">${header(esc(t.name), `Train ${esc(no)}, ${esc(t.from)} to ${esc(t.to)}`, `<button class="icon" data-act="share" aria-label="Share this train">${icon('share')}</button>`)}<section class="now"><div class="head"><div><p class="lead">${esc(S[i0].n)}, ${dateShort(dayOf(day * 1440 + S[i0].dep))}</p><p class="count">${T(day * 1440 + S[i0].dep)}</p></div><div class="who"><b>${mins(S[i1].arr - S[i0].dep)}</b><span class="lead">to ${esc(S[i1].n)}, ${T(day * 1440 + S[i1].arr)}</span></div></div></section></div>
      <div class="page"><div class="pad two"><div class="stack" style="grid-template-columns:minmax(0,1fr)"><div class="saying"><p class="say" data-say></p><p class="src" data-src></p></div>
      <div class="acts"><button class="btn main" data-act="share">${icon('send')}Tell my family</button><button class="btn" data-act="ticket">${icon('ticket')}${ticketOf(no, day) ? 'My ticket' : 'Add my ticket'}</button>${reachable(net, ctx.out, no, i0, i1) ? `<button class="btn" data-act="door">${icon('route')}${S[i0].hub ? `How to get to ${esc(S[i0].n)}` : `Onward from ${esc(S[i1].n)}`}</button>` : ''}</div>${windowHtml()}<p class="facts"><span class="tag">${t.days === null && r ? 'Running today' : dayBits(t)}</span><span class="tag">${plural(n + 1, 'stop')}</span></p>${r ? '' : farWarn}</div>
      <div class="section side" style="margin-top:20px"><h2>Where it is</h2><div class="stops" data-stops>${S.map((s, i) => { const nd = dayOf(day * 1440 + s.arr), pv = i ? dayOf(day * 1440 + S[i - 1].arr) : null, p = s.hub && net.place(s.hub), x = r?.stops[i], own = i === a || i === b, real = x && (i === n ? x.got : x.left ?? x.got), plan = i === n ? s.arr : s.dep, est = real ?? (r && late ? plan + late : null);
      return `<${p ? `a href="#/s/${p.code}"` : 'div'} class="stop${own || (a < 0 && s.hub) ? ' me' : ''}" data-i="${i}"><span class="k"></span><span class="nm">${esc(s.n)} <em data-w></em><small>${[i === a ? 'You get on here' : i === b ? 'You get off here' : '', i && nd !== pv ? dateShort(nd) : '', s.pf ? `Platform ${esc(s.pf)}` : '', s.dep > s.arr && i && i < n ? `Stops ${s.dep - s.arr} min` : ''].filter(Boolean).join(' · ')}</small></span><span class="tm">${T(day * 1440 + plan)}${est !== null && Math.abs(est - plan) >= 1 ? `<small class="${real != null ? 'went' : 'late'}">${real != null ? 'at' : 'comes'} ${T(day * 1440 + est)}</small>` : ''}</span></${p ? 'a' : 'div'}>`; }).join('')}${pinHtml('blue')}</div></div></div></div></div>`; look(aboardFar(ctx.out || POS, t, day)); follow(el, now); ctx.settle?.(); tick(true);
  }
  /* Between two reports the train goes on at its usual speed. */
  function where() {
    return whereRun(t, day, now(), run());
  }
  function tick(jump) {
    if (!t || !$('.stops', el)) return; const r = run(); if (`${day}|${r ? r.at : 0}` !== sig) { const y = scrollY; draw(); scrollTo(0, y); return; }
    const W = where(), S = t.stops, n = S.length - 1, all = $$('.stop', el), late = r?.late || 0, z = now(), err = runs.get(no)?.err, going = W.state === 'moving' || W.state === 'dwell';
    set(el, '[data-say]', r?.cancelled ? 'Reported cancelled. Check with the railway before you go.' : { before: `Has not started yet. Leaves ${esc(S[0].n)} in ${until(day * 1440 + S[0].dep + late, z)}.`, ended: `Reached ${esc(S[n].n)}.`, dwell: `At ${esc(S[W.i].n)} now.`, moving: `Between ${esc(S[W.i].n)} and ${esc(S[Math.min(W.i + 1, n)].n)}.` }[W.state] + (r && r.late !== null && going ? r.late > 0 ? ` <b class="late">${mins(r.late)} late</b>` : r.late < 0 ? ` <b class="ok">${-r.late} min early</b>` : ' <b class="ok">On time</b>' : ''));
    set(el, '[data-src]', r ? `<i class="pulse"></i>Live, checked ${ago(r.at, z)}` : !store.liveData ? 'By timetable. Live times are off in Settings' : asked && err === 'fail' ? 'By timetable. No connection to the live service' : asked && err === 'limit' ? 'By timetable. The live service has reached its limit for now' : asked && (err || runs.get(no)?.run) ? 'By timetable. No live report for this day' : 'By timetable');
    const at = W.state === 'before' ? 0 : W.i; movePin($('.stops', el), all[0], all[at], all[Math.min(n, at + 1)], going ? W.f : 0, true, jump);
    all.forEach((s, i) => { const here = W.state === 'dwell' && i === W.i, soon = W.state === 'moving' && i === W.i + 1, w = $('[data-w]', s), m = day * 1440 + S[i].arr + late - z, x = here ? 'Train is here' : soon ? m < 1 || (r && W.f > .95) ? 'Arriving soon' : `Next stop, in ${mins(Math.floor(m))}` : ''; s.classList.toggle('done', W.state !== 'before' && (W.state === 'ended' || i < W.i + (W.state === 'moving' ? 1 : 0))); s.classList.toggle('nxt', here || soon); if (w.textContent !== x) w.textContent = x; });
  }
  function ask() { if (!t) return; const n = now(); if (n < day * 1440 + t.stops[0].dep - 90 || n > end() + 240) return; refreshRun(no, n, day).then(x => { asked = true; if (x && el.isConnected) tick(); }); }
  return {
    title: `Train ${no}`, tab: 'out', up: '#/out', tick() { tick(); ask(); },
    mount(e) { el = e; if (!Number.isFinite(d ? +d : 0) || (d && Math.abs(+d - dayOf(now())) > 400)) { el.innerHTML = missing('That day is too far away').html || ''; return; } if (ctx.out) start(); else { el.innerHTML = `<div class="sky">${header('Outstation train', '')}</div><div class="page"><p class="pad muted">Loading</p></div>`; ctx.loadOut().then(() => { if (el.isConnected) start(); }, () => { if (el.isConnected) lookup(); }); } },
    act(a) {
      if (a === 'postcard') postcard(now()); if (a === 'again') lookup(); if (a === 'door') { const x = Math.max(0, idx(A)); toStation(ctx, { no, day, i: x, j: idx(B) > x ? idx(B) : ctx.out.byNo.get(no).stops.length - 1 }); } if (a === 'ticket') { const k = ticketOf(no, day); if (k) location.hash = `#/ticket/${k.id}`; else addTicket(ctx, { no, day, a: idx(A), b: idx(B) }); }
      if (a === 'share') { const S = t.stops, W = where(), r = run(), i0 = Math.max(0, idx(A)), i1 = idx(B) > i0 ? idx(B) : S.length - 1, x = day * 1440, going = W.state === 'moving' || W.state === 'dwell', span = S[i1].arr - S[i0].dep || 1, H = going ? halts(S.map((s, i) => ({ n: s.n, arr: x + s.arr, dep: x + s.dep, pf: s.pf, real: r?.stops[i]?.left != null ? x + r.stops[i].left : null })), W, r?.late || 0, now(), i1) : {}, at = going ? S[W.i].dep + (W.f || 0) * ((S[W.i + 1]?.arr ?? S[W.i].dep) - S[W.i].dep) : W.state === 'ended' ? S[i1].arr : S[i0].dep;
        share({ kind: 'blue', title: t.name, sub: `Train ${no}`, from: S[i0].n, to: S[i1].n, dep: x + S[i0].dep, arr: x + S[i1].arr + (r?.late || 0), f: Math.max(0, Math.min(1, (at - S[i0].dep) / span)), going, leg: W.f || 0, ...H, pos: going ? H.pos || `At ${S[W.i].n}` : W.state === 'ended' ? `Reached ${S.at(-1).n}` : `Leaves ${dateLine(dayOf(x + S[i0].dep))}`, note: r ? r.late > 0 ? `${mins(r.late)} late` : r.late < -1 ? `${-r.late} min early` : 'On time' : 'By timetable', link: farLink(no, day, S[i0].c, S[i1].c) }, now()); }
    },
  };
}
/* By its live report `r` when there is one that says so, by its times otherwise. */
export function whereRun(t, day, n, r) {
  const W = POS.at(t, day, n - (r?.late || 0)); if (!r || r.i < 0 || !r.running) return W; const S = t.stops, i = Math.min(r.i, S.length - 1); if (i === S.length - 1) return { state: 'ended', i, f: 0 };
    const leg = Math.max(1, S[i + 1].arr - S[i].dep), f = Math.min(.98, r.f + (r.f ? (n - r.at) / leg : 0)); if (!r.f) return W.i === i ? W : { state: 'dwell', i, f: 0 }; return { state: 'moving', i, f: Math.max(f, W.i === i ? 0 : f) };
  }
/* Where a train is by its own times, for trains the timetable file does not have. */
export const POS = { at(t, day, abs) { const m = abs - day * 1440, S = t.stops, n = S.length - 1; if (m < S[0].dep) return { state: 'before', i: 0, f: 0 }; if (m >= S[n].arr) return { state: 'ended', i: n, f: 0 }; let i = 0; while (m >= S[i + 1].arr) i++; return m < S[i].dep ? { state: 'dwell', i, f: 0 } : { state: 'moving', i, f: (m - S[i].dep) / (S[i + 1].arr - S[i].dep || 1) }; } };
