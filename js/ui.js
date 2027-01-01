/* Small shared pieces: escaping, icons, words and rows used on several screens. */
import { store } from './store.js';
import { clock, ampm, dowOf, dayOf, dateOf } from './engine.js';
import { report, platform, isLive, lastKnown, unseen, live, ago, wentAt, leftAt } from './live.js';
import { sideTrain, livery } from './coaches.js';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/* A computer or a big tablet: there is room for the map beside the page. */
export const wide = globalThis.matchMedia?.('(min-width: 900px)');
export const $ = (q, el = document) => el.querySelector(q);
export const $$ = (q, el = document) => [...el.querySelectorAll(q)];
const P = {
  fit: '<path d="M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4m0 6v4a1 1 0 0 1-1 1h-4m-6 0H5a1 1 0 0 1-1-1v-4"/>',
  route: '<circle cx="6" cy="5" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M6 7.5V13a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3"/>',
  
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  far: '<path d="M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2Zm-2 8h14M8 21l2-4m6 4-2-4M9 14h.01M15 14h.01"/>',
  swap: '<path d="M8 4v16m0 0-4-4m4 4 4-4m4 4V4m0 0-4 4m4-4 4 4"/>',
  back: '<path d="M19 12H5m0 0 6-6m-6 6 6 6"/>', go: '<path d="m9 5 7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  gear: '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  star: '<path d="m12 4 2.5 5.2 5.7.700-4.2 3.9 1.1 5.6-5.1-2.8-5.1 2.800L8 13.8 3.8 9.900l5.7-.700Z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15Zm4 4.500h4"/>', cal: '<path d="M5 6h14v14H5ZM5 10.500h14M9 3.500V7m6-3.500V7"/>', send: '<path d="M20 4 3.500 10.500l6.500 3 3 6.500Zm0 0L10 13.500"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  pin: '<path d="M12 21s7-6.3 7-11.500A7 7 0 0 0 5 9.500C5 14.7 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>', walk: '<circle cx="13" cy="4.5" r="1.7"/><path d="m9 21 2-6 3 2v4M7 12l2.5-3.500L13 8l2 3.5 3 1M11 15l1-6"/>',
  
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15ZM10 21h4"/>', info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5m0-8.500v.01"/>',
  share: '<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/>', check: '<path d="m5 12.5 4.5 4.500L19 7.5"/>',
  ticket: '<path d="M4 7h16v3.500a1.500 1.500 0 0 0 0 3V17H4v-3.500a1.500 1.500 0 0 0 0-3ZM14.500 7v10"/>', up: '<path d="m6 14 6-6 6 6"/>', down: '<path d="m6 10 6 6 6-6"/>', change: '<path d="M4 8h13m0 0-4-4m4 4-4 4M20 16H7m0 0 4-4m-4 4 4 4"/>', map: '<path d="m9 5-5 2v12l5-2 6 2 5-2V5l-5 2-6-2Zm0 0v12m6-10v12"/>', bus: '<path d="M6 5h12a2 2 0 0 1 2 2v10H4V7a2 2 0 0 1 2-2Zm-2 7h16M7 17v2.500m10-2.500v2.500M7.500 14.500h.01M16.500 14.500h.01"/>', boat: '<path d="M4 14h16l-2.500 5h-11ZM7 14V9h8l3 5M11 9V5"/>',
  sound: '<path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500ZM16.500 9a4.300 4.300 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>', mute: '<path d="M5 9.500v5h3.500L13 18.500v-13L8.500 9.500ZM17 10l4 4m0-4-4 4"/>', aa: '<path d="m3 18 4.500-12L12 18M4.500 14.500h6M14 18l2.800-7.500L19.600 18M15 15.800h3.700"/>',
  snow: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500"/>', woman: '<circle cx="12" cy="4.500" r="2"/><path d="M12 8.500 7.500 16h9ZM10.200 16v5m3.600-5v5"/>',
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
export const startOf = tr => net.stations[tr.pat.stops[0]];
/* "Borivali → Churchgate": where a train starts and where it ends. */
export const fromTo = (a, b) => `${esc(a)} <i class="ar" aria-hidden="true">→</i><span class="sr">to</span> ${esc(b)}`;
export const route = tr => fromTo(startOf(tr).name, endOf(tr).name);
const list = a => a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a.join('');
/* Where it stops between two of its stops, the way people say it: "All stops to Andheri,
   then Bandra, Dadar, then every stop from Mumbai Central". */
export function stopsLine(tr, a = 0, b = tr.pat.stops.length - 1) {
  const P = tr.pat, nm = i => net.stations[P.stops[i]].name, gap = i => P.stopAt[i + 1] - P.stopAt[i] - 1, skipped = [], runs = []; let s = a;
  for (let i = a; i < b; i++) { if (gap(i) === 1) skipped.push(net.stations[P.full[P.stopAt[i] + 1]].name); if (gap(i) > 1) { runs.push([s, i]); s = i + 1; } } runs.push([s, b]);
  if (runs.length === 1) return b - a === 1 && !skipped.length ? 'Next stop' : skipped.length ? `All stops except ${list(skipped)}` : 'Stops at every station';
  const out = []; runs.forEach(([x, y], i) => { const last = i === runs.length - 1, solo = y - x < 2; if (solo) { const n = []; for (let q = x; q <= y; q++) if (!(i === 0 && q === a)) n.push(nm(q)); if (n.length) { if (out.at(-1)?.solo) out.at(-1).t += `, ${n.join(', ')}`; else out.push({ solo: true, t: n.join(', ') }); } } else out.push({ t: i === 0 ? `all stops to ${nm(y)}` : `every stop from ${nm(x)}${last ? '' : ` to ${nm(y)}`}` }); });
  const t = out.map(o => o.t).join(', then '); return `${out[0].solo ? `Stops at ${t}` : t[0].toUpperCase() + t.slice(1)}${skipped.length ? `. Skips ${list(skipped)}` : ''}`;
}
/* The same in two or three words, for a card. The whole list is on the train's own page. */
export function stopsShort(tr, a, b) {
  const P = tr.pat, n = b - a, miss = P.stopAt[b] - P.stopAt[a] - n; if (n === 1) return miss ? 'No stops between' : 'Next stop'; if (!miss) return 'Every stop'; if (miss > 2) return `${n - 1} stops between`;
  const out = []; for (let i = P.stopAt[a] + 1; i < P.stopAt[b]; i++) if (!P.stopAt.includes(i)) out.push(net.stations[P.full[i]].name); return `Skips ${esc(list(out))}`;
}
export const trainName = (tr, a, b) => `${endOf(tr).name} ${net.pace(tr, a, b).toLowerCase()}`;
/* AC and ladies' trains have a colour of their own, the same in every list and on the train's page. A class for the
   card, row or page, and a label with a picture, so colour never says it alone. Ladies wins where a train is both. */
export const kindOf = (tr, day) => net.isLadies(tr, day) ? 'ladies' : net.isAC(tr, day) ? 'ac' : '';
export const kindCls = (tr, day) => { const k = kindOf(tr, day); return k && ` k-${k}`; };
export const kindTag = (tr, day, plain) => (net.isLadies(tr, day) ? `<span class="tag ladies">${icon('woman')}Ladies only</span>` : '') + (net.isAC(tr, day) ? `<span class="tag ac">${icon('snow')}AC</span>` : plain ? '<span class="tag">Non-AC</span>' : '');
export const tags = (tr, day) => kindTag(tr, day, true) + (tr.fl & 32 ? '<span class="tag">15 car</span>' : '');
export const trainHref = l => `#/t/${l.tr.id}/${l.day}/${l.a}/${l.b}`;
export const lineTitle = l => /( line| metro| express|section)$/i.test(l.name) && !l.full || / to /.test(l.name) ? l.name : l.full ? `${l.name} (${l.full})` : `${l.name} line`;

/* The printed time is a train's name: it is on the station's board, and people say "the 10:26". So it is always the
   big one and never crossed out. When the train really comes stands under it, in words. */
export const times = (dep, exp, gone) => `<b>${T(dep)}</b>${exp !== null && T(exp) !== T(dep) ? `<em class="nw">${gone ? 'left' : 'comes'} ${T(exp)}</em>` : ''}`;
/* One plain phrase for where a train is. `k` is your stop, to say how many stops away. */
export function describe(tr, day, abs, k) {
  const W = net.where(tr, day, abs), P = tr.pat, S = i => net.stations[P.stops[i]].name, n = P.stops.length - 1;
  if (W.state === 'before') return `${k === 0 ? 'Starts here' : `Starts from ${S(0)}`}${W.starts < 1 ? ' now' : W.starts < 60 ? ` in ${Math.floor(W.starts)} min` : ` at ${T(day * 1440 + tr.t[0] + net.delay(tr, day))}`}`;
  if (W.state === 'ended') return `${wentAt(net, tr, day, n) ? 'Reached' : 'Should have reached'} ${S(n)}`;
  const held = net.held(tr, day, abs);
  const away = k === undefined ? 0 : k - (W.state === 'dwell' ? W.at : W.next - 1), tail = away > 0 && !(W.state === 'dwell' && W.at === k) ? away === 1 ? ', your station is next' : `, ${away} stops away` : '';
  if (W.state === 'dwell') return `At ${S(W.at)}${tail}`;
  if (held) return `Between ${S(W.next - 1)} and ${S(W.next)}${tail}`;   // slower than usual here: where exactly, nobody has said
  let i = 0; while (i < P.km.length - 2 && W.km > P.km[i + 1]) i++;
  const near = W.km - P.km[i] < (P.km[i + 1] - P.km[i]) / 2; return `${near ? 'Just past' : 'Near'} ${net.stations[P.full[near ? i : i + 1]].name}${tail}`;
}
export const paceTag = p => `<span class="pace ${p === 'Slow' ? 'S' : 'F'}">${p}</span>`;
/* Live reports can hold anything, so only something shaped like a platform number goes into a link. */
export const pfHref = (p, code) => { const n = p?.n.split(',')[0]; return `#/p/${code}${/^\w{1,4}$/.test(n || '') ? `/${n}` : ''}`; };
/* `go`: the tile opens the platform's own page. */
export const pfTile = (p, big, go) => `<span class="pf${p ? '' : ' none'}${big ? ' big' : ''}${go ? ' go' : ''}"><small>Platform</small><b>${p ? esc(p.n.replace(',', ' or ')) : '?'}</b><small>${p ? p.now ? go ? 'trains' : '' : p.guess ? 'likely' : 'usually' : go ? 'map' : 'not known'}</small></span>`;
export const pfLink = (p, st, big) => `<a class="pfa" href="${pfHref(p, st.place.code)}" aria-label="${p ? `Platform ${esc(p.n)} at ${esc(st.name)}: its next trains and map` : `Platforms at ${esc(st.name)}`}">${pfTile(p, big, true)}</a>`;
/* One train at one station. Everything you need to choose it, on one card. */
export function trainCard(l, now, { first, soon, beaten, state, asking } = {}) {
  const pf = platform(net, l.tr, l.day, l.from), { tr, day } = l, been = state === 'left', went = been ? leftAt(net, l) : null, late = went !== null ? Math.floor(went) - l.dep : net.delay(tr, day), known = isLive(net, tr, day), exp = l.dep + late, left = exp - now, old = known ? null : lastKnown(net, tr, day), out = !net.going(l);
  const when = out ? 'Cancelled' : been ? `${Math.max(1, Math.floor(-left))} min ago` : state === 'due' && !known && !old && left < -1 ? 'not seen yet' : state === 'due' || left < 1 ? 'due now' : left < 60 ? `in ${Math.floor(left)} min` : '', miss = !known && !been && !out && !asking ? unseen(net, l, now) : null;
  const lateBy = late ? `<b class="late">${been ? 'Left ' : ''}${Math.abs(late)} min ${late > 0 ? 'late' : 'early'}</b>` : `<b class="ok">${been ? 'Left on time' : 'On time'}</b>`, heard = known || old || went !== null;
  const how = out ? '<b class="late">Reported cancelled</b>' : heard ? `${lateBy}${old && !been && now - old.at < 60 ? `, seen ${ago(old.at, now)}` : ''}` : been ? 'No report of how late it left' : miss && (state === 'due' || (left < 20 && !miss.quiet)) ? `${state === 'due' ? miss.quiet ? 'No live report, may be late' : 'It may still be coming' : 'No live report'}${miss.usual >= 3 ? `. Others run ${miss.usual} min late` : ''}` : '';
  const place = out ? '' : been ? '' : state === 'due' ? heard ? 'Due at your platform' : '' : left < 60 ? describe(tr, day, now, l.a).replace(/^(Starts here).*/, '$1').replace(', your station is next', '') : '';
  return { id: `${tr.id}|${day}`, pf: [pfHref(pf, net.stations[l.from].place.code), pf ? `Platform ${pf.n}: its next trains and map` : 'Platforms and map'], href: trainHref(l), cls: `tcard${been ? ' left' : ''}${soon ? ' soon' : ''}${out ? ' out' : ''}${kindCls(tr, day)}`, style: `${lineAccent(net.lines[tr.line])};--p:${Math.max(.13, Math.min(1, 1 - left / 30)).toFixed(3)}`, html: `<span class="t">${times(l.dep, exp, been)}<small>${when || (store.h24 ? '' : ampm(exp))}</small></span>
    <span class="mid"><span class="n">${paceTag(net.pace(tr, l.a, l.b))}${kindTag(tr, day)}${tr.fl & 32 ? '<span class="tag">15 car</span>' : ''}${first ? '<span class="tag best">Fastest</span>' : ''}</span>
    <span class="to">${route(tr)}</span>${how || place ? `<span class="w${known ? ' live' : ''}">${known ? '<i class="pulse"></i>' : ''}${how}${how && place ? '<i class="sep"></i>' : ''}${place ? `<span>${esc(place)}</span>` : ''}</span>` : ''}</span>${pfTile(pf, false, true)}${been ? '' : `<span class="d"><i>Reaches ${T(l.arr + late)}</i><i>${stopsShort(tr, l.a, l.b)}</i>${soon ? '<i>Too soon to walk</i>' : beaten ? `<i>A later train reaches ${T(beaten)}</i>` : ''}</span>`}<span class="run" aria-hidden="true"><i>${sideTrain(livery(net, tr, day))}</i></span>` };
}
/* Trains whose timetable time has passed but which are still to come. Most people take them for gone, so they get
   their own strip at the top: the old time, the new one, and how long you have. `L` is what split() calls ahead. */
export function lateStrip(L, now) {
  const late = L.filter(x => x.l.dep < now - .5 && x.exp - x.l.dep >= 3 && x.exp > now - 1 && (isLive(net, x.l.tr, x.l.day) || lastKnown(net, x.l.tr, x.l.day)) && net.going(x.l)).slice(0, 8); if (!late.length) return '';
  const ways = [...new Set(L.map(x => net.side(x.l.tr, x.l.a)))], usual = ways.length === 1 ? live.usual.get(ways[0]) : null;
  return `<section class="lates"><div class="bar"><h2>Late, but still to come</h2>${usual >= 2 ? `<span class="small muted">Most are ${usual} min late</span>` : ''}</div><ul>${late.map(({ l, exp }) => { const p = platform(net, l.tr, l.day, l.from), left = exp - now, seen = lastKnown(net, l.tr, l.day); return `<li><a class="ltile${kindCls(l.tr, l.day)}" href="${trainHref(l)}" style="${lineAccent(net.lines[l.tr.line])}"><span class="lt">${times(l.dep, exp)}</span><span class="lg">${left < 1 ? 'Due now' : `In ${Math.floor(left)} min`}</span><span class="ls"><span class="late">${Math.round(exp - l.dep)} min late</span> ${net.pace(l.tr, l.a, l.b)} ${kindTag(l.tr, l.day)}</span><span class="ls">To ${esc(endOf(l.tr).name)}${p ? `, platform ${esc(p.n.replace(',', ' or '))}` : ''}</span>${seen ? `<span class="ls">Seen ${ago(seen.at, now)}</span>` : ''}</a></li>`; }).join('')}</ul></section>`;
}
/* The same strip before the first live answer: blurred shapes of the same size. */
export const lateWait = () => `<section class="lates hush"><div class="bar"><h2>Checking for late trains</h2></div><ul aria-hidden="true">${'<li><span class="ltile"><span class="lt"><b>10:00</b><span>comes 10:00</span></span><span class="lg"><i>In 10 min</i></span><span class="ls"><i>10 min late Slow</i></span><span class="ls"><i>To Churchgate, platform 1</i></span></span></li>'.repeat(2)}</ul></section>`;
/* A train that is only on the live board: outstation, or a local that is not in our timetable. */
export function boardCard(r, now, { far, href } = {}) {
  const left = r.exp - now, gone = r.type === 'departed', out = /cancel/i.test(r.type), late = r.delay || 0;
  return { id: `live|${r.no}|${r.day}`, href: href || null, cls: `tcard${gone ? ' left' : ''}`, style: '--line:#2f63a8;--on-line:#fff;--p:0', html: `<span class="t">${times(r.dep, r.exp, gone)}<small>${out ? 'Cancelled' : gone ? `${Math.max(1, Math.floor(-left))} min ago` : left < 1 ? 'due now' : left < 60 ? `in ${Math.floor(left)} min` : store.h24 ? '' : ampm(r.exp)}</small></span>
    <span class="mid"><span class="n"><span class="tag">${far ? 'Outstation' : 'Local'}</span></span><span class="to">${far ? esc(r.name) : fromTo(r.from, r.to)}</span>${far && r.from ? `<span class="d">${fromTo(r.from, r.to)}</span>` : ''}
    <span class="w live"><i class="pulse"></i>${out ? 'Reported cancelled' : gone ? 'Left' : r.type === 'at-station' ? 'At the station now' : r.type === 'not-started' ? 'Has not started yet' : 'On the way'}${out || r.delay === null ? '' : `. ${late ? `<span class="late">${Math.abs(late)} min ${late < 0 ? 'early' : 'late'}</span>` : r.early ? `<span class="ok">Arriving ${r.early} min early</span>` : '<span class="ok">On time</span>'}`}</span>${far ? '' : '<span class="d">Only on the live board. Its stops are not known</span>'}</span>${pfTile(r.platform ? { n: r.platform, now: true } : null, false, !!r.platform)}`, pf: r.platform && r.place ? [pfHref({ n: r.platform }, r.place.code), `Platform ${r.platform}: its next trains and map`] : null };
}
/* Update a list in place, so a card never vanishes under your thumb. */
export function patch(ul, cards) {
  if (!ul) return; const have = new Map([...ul.children].map(li => [li.dataset.id, li]));
  cards.forEach((c, i) => {
    let li = have.get(c.id); if (!li) { li = document.createElement('li'); li.dataset.id = c.id; li.append(document.createElement('a')); } have.delete(c.id);
    const a = li.firstChild; if (a.getAttribute('href') !== c.href) { if (c.href) a.setAttribute('href', c.href); else a.removeAttribute('href'); } if (a.className !== c.cls) a.className = c.cls; if (a.getAttribute('style') !== c.style) a.setAttribute('style', c.style); if (a._h !== c.html) { a.innerHTML = c.html; a._h = c.html; }
    // the platform number is its own link, laid over the card's tile
    let k = li.children[1]; if (c.pf) { if (!k) { k = document.createElement('a'); k.className = 'pfgo'; li.append(k); } if (k.getAttribute('href') !== c.pf[0]) { k.setAttribute('href', c.pf[0]); k.setAttribute('aria-label', c.pf[1]); } } else k?.remove();
    if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null);
  });
  have.forEach(li => li.remove());
}
export const set = (el, q, h) => { const e = $(q, el); if (e && e._h !== h) { e.innerHTML = h; e._h = h; } };
export const metroRow = (line, to, info) => { const shut = !info.open, some = info.every; return `<li><a class="row" href="#/l/${net.lines[line].id}" style="${lineAccent(net.lines[line])}"><span class="t">${shut || !some ? `${T(info.first)}<small>${info.soft ? 'first by' : 'first'}</small>` : `${String(some).replace('.5', '½')}<small>min</small>`}</span>
  <span><span class="n">${badge(net.lines[line])}<span>To ${esc(to)}</span></span><span class="d" style="display:block">${info.off ? 'Not running today' : shut ? `Closed now. ${info.soft ? 'First train by' : 'Runs'} ${TT(info.first)}${info.soft ? ', last' : ' to'} ${TT(info.last)}` : some ? `Last train ${TT(info.last)}${info.short && info.short.every < some ? `. Every ${String(info.short.every).replace('.5', '½')} min to ${esc(net.stations[info.short.to].name)}` : ''}` : `Fixed times, last ${TT(info.last)}. Tap to see them`}</span></span>${icon('go')}</a></li>`; };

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
const NAMES = () => net.names ||= Object.entries(net.city?.code ? net.city.also || {} : NICK);      // short, old and everyday names
export function findPlaces(q, max = 8) {
  const raw = q.trim().toLowerCase(), n = norm(q); if (!n) return [];
  const hits = [];
  for (const p of net.places) {
    const name = norm(p.name), codes = p.members.map(m => net.stations[m].code.toLowerCase());
    let s = 0;
    if (codes.includes(raw)) s = 100; else if (NAMES().some(([k, c]) => net.place(c) === p && (k === raw || (raw.length > 3 && k.startsWith(raw))))) s = 95;
    else if (name === n) s = 98; else if (name.startsWith(n)) s = 80; else if (name.split(' ').some(w => w.startsWith(n))) s = 60; else if (norm(p.mr).startsWith(n)) s = 85; else if (n.length > 2 && name.includes(n)) s = 40;
    else if (n.length > 3 && near1(n, name.slice(0, n.length))) s = 30;
    else if (n.length > 4 && near1(n, name)) s = 25;
    if (s) hits.push([s + (p.rail ? 5 : 0) + p.lines.length, p]);
  }
  return hits.sort((a, b) => b[0] - a[0]).slice(0, max).map(h => h[1]);
}
export const placeRow = (p, extra = '', attr = '') => `<li><${attr ? 'button' : 'a'} class="pick" ${attr || `href="#/s/${p.code}"`}><span><b>${esc(p.name)}</b>${mr(p)}${extra ? `<span class="small muted" style="display:block">${extra}</span>` : ''}</span><span class="badges">${p.lines.map(l => badge(net.lines[l])).join('')}</span></${attr ? 'button' : 'a'}></li>`;
export function choosePlace(title, done, skip) {
  const list = (q, near) => {
    if (q.trim()) { const r = findPlaces(q); return r.length ? `<ul class="rows">${r.map(p => placeRow(p, '', `data-code="${p.code}"`)).join('')}</ul>` : `<div class="empty"><h2>No station matches “${esc(q.trim())}”</h2><p>Check the spelling, or try the first few letters.</p></div>`; }
    const rec = store.recent.map(c => net.place(c)).filter(p => p && p !== skip);
    const pop = net.city.pop.map(c => net.place(c)).filter(p => p !== skip && !rec.includes(p)).slice(0, 8);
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
    if (e.target.closest('[data-near]')) { const n = e.target.closest('[data-near]'); n.disabled = true; try { const [a, o] = await findMe(); input.value = ''; out.innerHTML = list('', net.nearest(a, o)); } catch { /* not now */ } n.disabled = false; }
  });
}
import { remember as remember2 } from './store.js';
import { findMe } from './where.js';

export const header = (title, sub, extra = '', cls = '') => `<header class="sign head ${cls}"><button class="icon" data-act="back" aria-label="Back">${icon('back')}</button><h1>${title}${sub ? `<small>${sub}</small>` : ''}</h1>${extra}</header>`;
/* The button in the top corner: sounds of the train and the city, on or off. */
export const soundBtn = () => `<button class="icon snd" data-act="sound" aria-pressed="${store.sound ? 'true' : 'false'}" aria-label="${store.sound ? 'Turn sounds off' : 'Hear the train and the city'}">${icon(store.sound ? 'sound' : 'mute')}</button>`;
