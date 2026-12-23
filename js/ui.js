/* Small shared pieces: escaping, icons, words and rows used on several screens. */
import { store } from './store.js';
import { clock, ampm, dowOf, dayOf, dateOf } from './engine.js';
import { report, platform, isLive } from './live.js';
import { sideTrain, livery } from './coaches.js';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const $ = (q, el = document) => el.querySelector(q);
export const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const P = {
  route: '<circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M6 7.5V13a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3"/>',
  
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  far: '<path d="M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2Zm-2 8h14M8 21l2-4m6 4-2-4M9 14h.01M15 14h.01"/>',
  swap: '<path d="M8 4v16m0 0-4-4m4 4 4-4m4 4V4m0 0-4 4m4-4 4 4"/>',
  back: '<path d="M19 12H5m0 0 6-6m-6 6 6 6"/>', go: '<path d="m9 5 7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  gear: '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  star: '<path d="m12 4 2.5 5.2 5.7.700-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.800L8 13.8 3.8 9.900l5.7-.700Z"/>',
  pin: '<path d="M12 21s7-6.3 7-11.500A7 7 0 0 0 5 9.500C5 14.7 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>', walk: '<circle cx="13" cy="4.5" r="1.7"/><path d="m9 21 2-6 3 2v4M7 12l2.5-3.500L13 8l2 3.5 3 1M11 15l1-6"/>',
  
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15ZM10 21h4"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-8.500v.01"/>',
  share: '<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/>', check: '<path d="m5 12.5 4.5 4.500L19 7.5"/>',
  train: '<path d="M7 4h10a2 2 0 0 1 2 2v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2Zm-2 7h14"/>',
};
export const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

export const T = abs => store.h24 ? clock(abs, true) : clock(abs);
export const TT = abs => store.h24 ? clock(abs, true) : `${clock(abs)} ${ampm(abs)}`;
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayName = d => DAYS[dowOf(d)];
export const dateLine = d => { const x = dateOf(d); return `${DAYS[dowOf(d)]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}`; };
export const dateShort = d => { const x = dateOf(d); return `${DAYS[dowOf(d)].slice(0, 3)} ${x.getUTCDate()} ${MON[x.getUTCMonth()].slice(0, 3)}`; };
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const mins = m => { m = Math.max(0, Math.round(m)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
/* How long until `t`: whole minutes, rounded down so nobody is told they have longer than they do. */
export function until(t, now) { const m = t - now; return m <= -1 ? 'left' : m < 1 ? 'now' : m < 60 ? `${Math.floor(m)} min` : `${Math.floor(m / 60)} h ${Math.floor(m % 60)} m`; }

let net; export const useNet = n => { net = n; };
const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((a, x, i) => a + x * [.2126, .7152, .0722][i], 0);
export const onColor = h => 1.05 / (lum(h) + .05) >= 4.5 ? '#fff' : '#141a2b';
export const lineVars = l => `--c:${l.color};--o:${onColor(l.color)}`;
export const lineAccent = l => `--line:${l.color};--on-line:${onColor(l.color)}`;
export const badge = l => `<span class="lb" style="${lineVars(l)}">${esc(l.name)}</span>`;
export const mr = s => store.marathi && s.mr ? `<span class="mr" lang="mr">${esc(s.mr)}</span>` : '';
export const SHORT = { Fast: 'F', Slow: 'S', 'Semi-fast': 'SF' };
export const paceMark = p => `<span class="pace ${p === 'Slow' ? 'S' : 'F'}" aria-hidden="true">${SHORT[p]}</span>`;
export const endOf = tr => net.stations[tr.pat.stops[tr.pat.stops.length - 1]];
export const trainName = (tr, a, b) => `${endOf(tr).name} ${net.pace(tr, a, b).toLowerCase()}`;
export const tags = (tr, day) => (net.isAC(tr, day) ? '<span class="tag ac">AC</span>' : '') + (net.isLadies(tr, day) ? '<span class="tag ladies">Ladies only</span>' : '') + (tr.fl & 32 ? '<span class="tag">15 car</span>' : '');
export const trainHref = l => `#/t/${l.tr.id}/${l.day}/${l.a}/${l.b}`;
export const lineTitle = l => l.full ? `${l.name} (${l.full})` : `${l.name} line`;

/* One plain phrase for where a train is. `k` is your stop, to say how many stops away. */
export function describe(tr, day, abs, k) {
  const W = net.where(tr, day, abs), P = tr.pat, S = i => net.stations[P.stops[i]].name, n = P.stops.length - 1;
  if (W.state === 'before') return `${k === 0 ? 'Starts here' : `Starts from ${S(0)}`}${W.starts < 1 ? ' now' : W.starts < 60 ? ` in ${Math.floor(W.starts)} min` : ` at ${T(day * 1440 + tr.t[0] + net.delay(tr, day))}`}`;
  if (W.state === 'ended') return `Reached ${S(n)}`;
  const away = k === undefined ? 0 : k - (W.state === 'dwell' ? W.at : W.next - 1), tail = away > 0 && !(W.state === 'dwell' && W.at === k) ? away === 1 ? ', your station is next' : `, ${away} stops away` : '';
  if (W.state === 'dwell') return `At ${S(W.at)}${tail}`;
  let i = 0; while (i < P.km.length - 2 && W.km > P.km[i + 1]) i++;
  const near = W.km - P.km[i] < (P.km[i + 1] - P.km[i]) / 2; return `${near ? 'Just past' : 'Near'} ${net.stations[P.full[near ? i : i + 1]].name}${tail}`;
}
export const paceTag = p => `<span class="pace ${p === 'Slow' ? 'S' : 'F'}">${p}</span>`;
export const pfTile = (p, big) => `<span class="pf${p ? '' : ' none'}${big ? ' big' : ''}"><small>Platform</small><b>${p ? esc(p.n.replace(',', ' or ')) : '?'}</b>${p && !p.now ? '<small>usually</small>' : p ? '' : '<small>not known</small>'}</span>`;
/* One train at one station. Everything you need to choose it, on one card. */
export function trainCard(l, now, { first, soon, beaten, state } = {}) {
  const { tr, day } = l, late = net.delay(tr, day), known = isLive(net, tr, day), exp = l.dep + late, left = exp - now, rep = report(net, tr, day);
  const when = rep?.cancelled || /cancel/i.test(rep?.type || '') ? 'Cancelled' : state === 'left' ? `${Math.max(1, Math.floor(-left))} min ago` : state === 'due' || left < 1 ? 'due now' : left < 60 ? `in ${Math.floor(left)} min` : '';
  const how = known ? late > 0 ? `<span class="late">${late} min late</span>` : late < 0 ? `<span class="ok">${-late} min early</span>` : '<span class="ok">On time</span>' : '';
  return { id: `${tr.id}|${day}`, href: trainHref(l), cls: `tcard${state === 'left' ? ' left' : ''}${soon ? ' soon' : ''}`, style: `${lineAccent(net.lines[tr.line])};--p:${Math.max(.13, Math.min(1, 1 - left / 30)).toFixed(3)}`, html: `<span class="t"><b>${T(exp)}</b>${late ? `<s>${T(l.dep)}</s>` : ''}<small>${when || (store.h24 ? '' : ampm(exp))}</small></span>
    <span class="mid"><span class="n">${paceTag(net.pace(tr, l.a, l.b))}${net.isLadies(tr, day) ? '<span class="tag ladies">Ladies only</span>' : ''}<span class="tag ${net.isAC(tr, day) ? 'ac">AC' : '">Non-AC'}</span>${tr.fl & 32 ? '<span class="tag">15 car</span>' : ''}</span>
    <span class="to">${esc(endOf(tr).name)} train</span><span class="w${known ? ' live' : ''}">${known ? '<i class="pulse"></i>' : ''}${esc(state === 'due' ? known ? 'Due at your platform' : 'Due at your platform, if on time' : state === 'left' && !known ? `${describe(tr, day, now, l.a)}, if on time` : describe(tr, day, now, l.a))}${how ? `. ${how}` : ''}</span>
    <span class="d">Reaches ${esc(net.stations[l.to].name)} ${T(l.arr + late)}${first ? '. <b class="ok">Gets there first</b>' : beaten ? `. A later train gets there ${T(beaten)}` : ''}${soon ? '. Too soon to walk' : ''}</span></span>${pfTile(platform(net, tr, day, l.from))}<span class="run" aria-hidden="true"><i>${sideTrain(livery(net, tr, day))}</i></span>` };
}
/* Update a list in place, so a card never vanishes under your thumb. */
export function patch(ul, cards) {
  if (!ul) return; const have = new Map([...ul.children].map(li => [li.dataset.id, li]));
  cards.forEach((c, i) => {
    let li = have.get(c.id); if (!li) { li = document.createElement('li'); li.dataset.id = c.id; li.append(document.createElement('a')); } have.delete(c.id);
    const a = li.firstChild; if (a.getAttribute('href') !== c.href) a.setAttribute('href', c.href); if (a.className !== c.cls) a.className = c.cls; if (a.getAttribute('style') !== c.style) a.setAttribute('style', c.style); if (a._h !== c.html) { a.innerHTML = c.html; a._h = c.html; }
    if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null);
  });
  have.forEach(li => li.remove());
}
export const set = (el, q, h) => { const e = $(q, el); if (e && e._h !== h) { e.innerHTML = h; e._h = h; } };
export const metroRow = (line, to, info) => `<li><a class="row" href="#/l/${net.lines[line].id}" style="${lineAccent(net.lines[line])}"><span class="t">${info.open ? `${String(info.every).replace('.5', '½')}<small>min gap</small>` : `${T(info.first)}<small>first</small>`}</span>
  <span><span class="n">${badge(net.lines[line])}<span>To ${esc(to)}</span></span><span class="d" style="display:block">${info.open ? `About every ${info.every} minutes until ${TT(info.last)}` : `Closed now. Runs ${TT(info.first)} to ${TT(info.last)}`}</span></span>${icon('go')}</a></li>`;
export const legChips = j => `<span class="legs">${j.legs.map(l => l.type === 'walk' ? `<span class="leg walk">Walk ${Math.round(l.arr - l.dep)}</span>` : `<span class="leg" style="${lineVars(net.lines[l.type === 'metro' ? l.line : l.tr.line])}">${l.type === 'metro' ? esc(net.lines[l.line].name) : `${SHORT[net.pace(l.tr, l.a, l.b)]} ${esc(net.lines[l.tr.line].name)}`}</span>`).join('')}</span>`;

let toastTimer;
export function toast(text, action, fn) {
  $('#toast').innerHTML = `<div class="toast" role="status"><span>${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : '<span></span>'}</div>`;
  if (action) $('#toast button').onclick = () => { $('#toast').innerHTML = ''; fn(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, action ? 7000 : 3500);
}
export function sheet(title, body, short) {
  const d = document.createElement('dialog'); d.className = short ? 'short' : ''; d.setAttribute('aria-label', title);
  d.innerHTML = `<div class="head"><h1>${esc(title)}</h1><button class="icon" data-close aria-label="Close">${icon('x')}</button></div><div class="body">${body}</div>`;
  document.body.append(d);
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  d.addEventListener('close', () => d.remove());
  d.showModal(); return d;
}
export const reduced = () => store.still || matchMedia('(prefers-reduced-motion: reduce)').matches;
export const still = reduced;

// ── station search ──────────────────────────────────────────────────────
const NICK = { vt: 'CSMT', cst: 'CSMT', 'victoria terminus': 'CSMT', 'chhatrapati shivaji': 'CSMT', 'mumbai cst': 'CSMT', elphinstone: 'PBHD', bct: 'MMCT', bombay: 'MMCT', belapur: 'BEPR', cbd: 'BEPR', bkc: 'M3-10', 'bandra kurla': 'M3-10', airport: 'M3-7', nsp: 'NSP', nalasopara: 'NSP', vadala: 'VDLR', seawood: 'SWDK' };
const norm = s => s.toLowerCase().replace(/[\u200c\u200d]/g, '').replace(/[^a-z0-9\u0900-\u097f ]/g, ' ').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v').replace(/([a-z])\1/g, '$1').replace(/\s+/g, ' ').trim();
function near1(a, b) { if (Math.abs(a.length - b.length) > 1) return false; let i = 0, j = 0, e = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; } else { if (++e > 1) return false; if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; } } } return e + (a.length - i) + (b.length - j) <= 1; }
export function findPlaces(q, max = 8) {
  const raw = q.trim().toLowerCase(), n = norm(q); if (!n) return [];
  const hits = [];
  for (const p of net.places) {
    const name = norm(p.name), codes = p.members.map(m => net.stations[m].code.toLowerCase());
    let s = 0;
    if (codes.includes(raw)) s = 100; else if (Object.entries(NICK).some(([k, c]) => net.place(c) === p && (k === raw || (raw.length > 3 && k.startsWith(raw))))) s = 95;
    else if (name === n) s = 98; else if (name.startsWith(n)) s = 80; else if (name.split(' ').some(w => w.startsWith(n))) s = 60; else if (norm(p.mr).startsWith(n)) s = 85; else if (n.length > 2 && name.includes(n)) s = 40;
    else if (n.length > 3 && near1(n, name.slice(0, n.length))) s = 30;
    else if (n.length > 4 && near1(n, name)) s = 25;
    if (s) hits.push([s + (p.rail ? 5 : 0) + p.lines.length, p]);
  }
  return hits.sort((a, b) => b[0] - a[0]).slice(0, max).map(h => h[1]);
}
export const placeRow = (p, extra = '', attr = '') => `<li><${attr ? 'button' : 'a'} class="pick" ${attr || `href="#/s/${p.code}"`}><span><b>${esc(p.name)}</b>${mr(p)}${extra ? `<span class="small muted" style="display:block">${extra}</span>` : ''}</span><span class="badges">${p.lines.map(l => badge(net.lines[l])).join('')}</span></${attr ? 'button' : 'a'}></li>`;
/* Ask the phone where it is. Used only on this device. */
export const locate = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => ok([p.coords.latitude, p.coords.longitude]), no, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }) : no(new Error('none')));
export const locateError = e => e?.code === 1 ? 'Location is blocked. Allow it in your browser or app settings.' : 'Could not find your location. Type a station instead.';
export function choosePlace(title, done, skip) {
  const list = (q, near) => {
    if (q.trim()) { const r = findPlaces(q); return r.length ? `<ul class="rows">${r.map(p => placeRow(p, '', `data-code="${p.code}"`)).join('')}</ul>` : `<div class="empty"><h2>No station matches “${esc(q.trim())}”</h2><p>Check the spelling, or try the first few letters.</p></div>`; }
    const rec = store.recent.map(c => net.place(c)).filter(p => p && p !== skip);
    const pop = ['CCG', 'CSMT', 'DDR', 'ADH', 'BVI', 'TNA', 'KYN', 'VSH', 'PNVL', 'VR'].map(c => net.place(c)).filter(p => p !== skip && !rec.includes(p)).slice(0, 8);
    return (near ? `<h2>Nearest to you</h2><ul class="rows">${near.map(({ p, km }) => placeRow(p, `${km < 1 ? `${Math.round(km * 20) * 50} m` : `${km.toFixed(1)} km`} away`, `data-code="${p.code}"`)).join('')}</ul>` : '') +
      (rec.length ? `<h2>Recent</h2><ul class="rows">${rec.map(p => placeRow(p, '', `data-code="${p.code}"`)).join('')}</ul>` : '') + `<h2>Big stations</h2><ul class="rows">${pop.map(p => placeRow(p, '', `data-code="${p.code}"`)).join('')}</ul>`;
  };
  const d = sheet(title, `<div class="stack" style="position:sticky;top:0;background:var(--ground);padding:4px 0 8px;z-index:2;gap:8px"><label><span class="sr">Station name</span><input class="input" type="search" placeholder="Station name or code" autocomplete="off" enterkeyhint="search" spellcheck="false" autofocus></label><button class="btn quiet" data-near>${icon('pin')}Use my location</button></div><div class="stack" data-list aria-live="polite">${list('')}</div>`);
  const input = $('input', d), out = $('[data-list]', d);
  input.oninput = () => { out.innerHTML = list(input.value); };
  input.onkeydown = e => { if (e.key === 'Enter') { const b = $('[data-code]', out); if (b && input.value.trim()) b.click(); } };
  d.addEventListener('click', async e => {
    const b = e.target.closest('[data-code]');
    if (b) { const p = net.place(b.dataset.code); d.close(); remember2(p.code); done(p); return; }
    if (e.target.closest('[data-near]')) { const n = e.target.closest('[data-near]'); n.disabled = true; try { const [a, o] = await locate(); input.value = ''; out.innerHTML = list('', net.nearest(a, o)); } catch (x) { toast2(d, locateError(x)); } n.disabled = false; }
  });
}
const toast2 = (d, m) => { let n = $('.note', d); if (!n) { n = document.createElement('p'); n.className = 'note warn'; n.setAttribute('role', 'alert'); $('[data-list]', d).before(n); } n.textContent = m; };
import { remember as remember2 } from './store.js';

export const header = (title, sub, extra = '', cls = '') => `<header class="sign head ${cls}"><button class="icon" data-act="back" aria-label="Back">${icon('back')}</button><h1>${title}${sub ? `<small>${sub}</small>` : ''}</h1>${extra}</header>`;
