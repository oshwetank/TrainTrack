/* Trains between two stations: which platform, fast or slow, AC or not, where each one
   is, and the ones that have already gone (or should have, if they are not running late). */
import { esc, icon, $, T, TT, mins, plural, dateShort, trainCard, patch, set, legChips, lineAccent, lineVars, trainHref, paceTag, pfTile, sheet, toast, route, boardCard, header } from '../ui.js';
import { store, save, rememberTrip } from '../store.js';
import { dayOf, dowOf, dateOf } from '../engine.js';
import { live, liveText, refreshBoard, progress, platform } from '../live.js';
import { HOLIDAYS } from '../config.js';
import { missing } from './pages.js';
import { look, way, atPlatform, follow, windowHtml, postcard } from '../world/window.js';

const picked = { pace: null, kind: null };                                 // filters stay on while the app is open
/* Split departures into gone and still to come, in the order they really run. */
export function split(net, list, now) {
  const seen = list.map(l => ({ l, exp: l.dep + net.delay(l.tr, l.day), state: progress(net, l, now) }));
  return { left: seen.filter(x => x.state === 'left' && now - x.exp < 45).sort((a, b) => b.exp - a.exp), ahead: seen.filter(x => x.state !== 'left').sort((a, b) => a.exp - b.exp) };
}
/* Stations to ask for a live board: yours, then others these trains pass, in case the server does not cover yours. */
export const boards = (net, list, here) => { const own = here.map(s => net.stations[s].code), t = list[0]; if (!t) return own; const P = t.tr.pat.stops; return [net.stations[t.from].code, ...own, ...P.map((s, i) => [Math.abs(i - t.a), net.stations[s].code]).sort((a, b) => a[0] - b[0]).slice(1, 7).map(x => x[1])]; };

export function tripView(ctx, [a, b]) {
  const { net, now } = ctx, f = net.place(a), t = net.place(b); if (!f || !t || f === t) return missing('Those two stations do not make a trip');
  rememberTrip(f.code, t.code); const direct = net.hasDirect(f, t); let el, leaveAt = null, more = 10, early = 2, open = 0, minute = -1, plans = [];
  const start = () => leaveAt ?? now(), isSaved = () => store.saved.some(s => s.includes(f.code) && s.includes(t.code));
  const filter = l => { const p = net.pace(l.tr, l.a, l.b) === 'Slow' ? 'slow' : 'fast', k = net.isAC(l.tr, l.day) ? 'ac' : 'non'; return (!picked.pace || picked.pace === p) && (!picked.kind || picked.kind === k); };
  function note() {
    const d = dayOf(start()), md = dateOf(d).toISOString().slice(5, 10); if (net.holiday(d)) return `${HOLIDAYS[md] || 'Holiday'}: fewer trains today.`; return dowOf(d) === 0 ? 'Sunday timetable. Some weekday trains do not run.' : '';
  }
  const chip = (act, k, on, txt) => `<button class="chip" data-act="${act}" data-k="${k}" aria-pressed="${on}">${txt}</button>`;
  const chips = () => `<button class="chip" data-act="when" aria-pressed="${leaveAt !== null}">${icon('clock')}${leaveAt === null ? 'Now' : `${dayOf(leaveAt) === dayOf(now()) ? '' : `${dateShort(dayOf(leaveAt)).slice(0, 3)} `}${TT(leaveAt)}`}</button>${direct ? chip('pace', 'fast', picked.pace === 'fast', 'Fast') + chip('pace', 'slow', picked.pace === 'slow', 'Slow') + chip('kind', 'ac', picked.kind === 'ac', 'AC') + chip('kind', 'non', picked.kind === 'non', 'Non-AC') : ''}`;
  function draw() {
    const n = note();
    el.innerHTML = `<div class="sky">${header(`${esc(f.name)} <span aria-label="to">→</span> ${esc(t.name)}`, `<span data-clock></span>`, `<button class="icon" data-act="swap" aria-label="Swap direction">${icon('swap')}</button><button class="icon" data-act="save" aria-pressed="${isSaved()}" aria-label="${isSaved() ? 'Remove from your routes' : 'Save to your routes'}">${icon('star').replace('class="i"', `class="i"${isSaved() ? ' style="fill:currentColor"' : ''}`)}</button>`, 'boardy')}</div>
      <div class="page"><div class="pad narrow"><div class="chips" role="group" aria-label="Filter trains">${chips()}</div>${n ? `<p class="note warn">${icon('info')}<span>${n}</span></p>` : ''}
      ${direct ? `<div data-left hidden><div class="bar"><h2>Already left</h2><button class="link" data-act="early">Show earlier</button></div><ul class="cards past"></ul></div>
        <div class="bar"><h2>${leaveAt === null ? 'Coming next' : `From ${TT(leaveAt)}`}</h2><span class="small muted" data-src></span></div><ul class="cards next"></ul><div data-none></div><button class="btn wide" data-act="more" hidden>Show later trains</button><p class="small muted" data-day></p>` : `<div class="bar"><h2>Ways to get there</h2></div><p class="small muted" data-src></p><div data-plans></div>`}${windowHtml()}</div></div>`;
    look(direct ? atPlatform(f, now) : way(f, t, now())); follow(el, now);
    if (direct) { const d = dayOf(start() - 180) * 1440 + 180, all = net.departures(f.members, d, d + 1440, t.members); if (all.length) $('[data-day]', el).textContent = `${plural(all.length, 'direct train')} ${dayOf(start()) === dayOf(now()) ? 'today' : 'that day'}. First ${TT(all[0].dep)}, last ${TT(all.at(-1).dep)}.`; } else makePlans();
    fill();
  }
  function fill() {
    const n = now(); set(el, '[data-clock]', `${dateShort(dayOf(n))}, ${TT(n)}`); set(el, '[data-src]', esc(leaveAt === null ? liveText(n) : 'By timetable'));
    if (!direct) { if (Math.floor(n) !== minute) { minute = Math.floor(n); makePlans(); } showPlans(); return; }
    const all = net.departures(f.members, leaveAt === null ? n - 180 : leaveAt, start() + 240, t.members), L = all.filter(filter);
    const { left, ahead } = leaveAt === null ? split(net, L, n) : { left: [], ahead: L.map(l => ({ l, exp: l.dep + net.delay(l.tr, l.day), state: l.dep < n ? progress(net, l, n) : 'ahead' })) };
    const reach = x => leaveAt !== null || !store.walk || x.exp >= n + store.walk, arr = x => x.l.arr + net.delay(x.l.tr, x.l.day), best = ahead.filter(reach).reduce((p, x) => !p || arr(x) < arr(p) ? x : p, null);
    let soonest = Infinity; const beat = new Map(); for (let i = ahead.length - 1; i >= 0; i--) { if (soonest < arr(ahead[i])) beat.set(ahead[i], soonest); soonest = Math.min(soonest, arr(ahead[i])); }
    const past = $('[data-left]', el); past.hidden = !left.length; patch($('.past', el), left.slice(0, early).reverse().map(x => trainCard(x.l, n, { state: 'left' }))); $('[data-act=early]', el).hidden = left.length <= early;
    // live trains to your stop that the timetable does not have
    const plain = leaveAt === null && !picked.pace && !picked.kind && live.board?.place === f ? live.extra.filter(r => r.goal === t && r.type !== 'departed' && r.exp > n - 3) : [];
    const cards = [...ahead.map(x => [x.exp, () => trainCard(x.l, n, { state: x.state, first: x === best, beaten: beat.get(x), soon: !reach(x) })]), ...plain.map(r => [r.exp, () => boardCard(r, n)])].sort((x, y) => x[0] - y[0]);
    patch($('.next', el), cards.slice(0, more).map(x => x[1]())); $('[data-act=more]', el).hidden = ahead.length <= more;
    if (ahead.length) set(el, '[data-none]', ''); else { const next = net.departures(f.members, start(), start() + 1440, t.members).find(filter); set(el, '[data-none]', `<div class="empty"><h3>No ${picked.pace || picked.kind ? 'trains like that' : 'trains'} in the next 4 hours</h3>${next ? `<p>The next one leaves at ${TT(next.dep)}.</p>` : ''}${picked.pace || picked.kind ? '<button class="btn main" data-act="clear">Show all trains</button>' : next ? `<button class="btn main" data-act="jump" data-t="${next.dep}">Show trains from ${TT(next.dep)}</button>` : ''}</div>`); }
  }
  // ── trips with a change ──
  function makePlans() { plans = net.plan(f, t, start() - (leaveAt === null ? .99 : 0), 4); if (!plans.length) { const p = net.plan(f, t, start() + 240, 1)[0]; plans.next = p?.dep; } }
  function showPlans() {
    if (!plans.length) { set(el, '[data-plans]', `<div class="empty"><h3>No trains right now</h3>${plans.next ? `<p>The first trip leaves at ${TT(plans.next)}.</p><button class="btn main" data-act="jump" data-t="${plans.next}">Show trips from ${TT(plans.next)}</button>` : '<p>No route between these two stations was found.</p>'}</div>`); return; }
    open = Math.min(open, plans.length - 1);
    set(el, '[data-plans]', plans.map((j, i) => `<section class="plan"><button data-act="open" data-i="${i}" aria-expanded="${i === open}"><span class="t"><b>${T(j.dep)}</b><small>to ${T(j.arr)}</small></span><span><b>${mins(j.arr - j.dep)}, ${j.changes ? plural(j.changes, 'change') : 'no change'}</b>${legChips(j)}</span></button>${i === open ? `<ol class="steps">${j.legs.map(step).join('')}</ol>` : ''}</section>`).join(''));
  }
  function step(l) {
    const A = esc(net.stations[l.from].name), B = esc(net.stations[l.to].name);
    if (l.type === 'walk') return `<li class="walk">${icon('walk')}<span>${A === B ? `Change trains at ${A}` : `Walk from ${A} to ${B}`}, about ${Math.round(l.arr - l.dep)} min</span></li>`;
    if (l.type === 'metro') return `<li><a href="#/l/${net.lines[l.line].id}" class="leg2" style="${lineAccent(net.lines[l.line])}"><span class="t"><b>${T(l.dep)}</b><small>about</small></span><span><span class="n"><span class="lb" style="${lineVars(net.lines[l.line])}">${esc(net.lines[l.line].name)}</span></span><span class="to">Towards ${esc(net.stations[l.end].name)}</span><span class="d">${A} to ${B}, ${plural(l.b - l.a, 'stop')}. A train about every ${l.every} min</span></span></a></li>`;
    const late = net.delay(l.tr, l.day);
    return `<li><a href="${trainHref(l)}" class="leg2" style="${lineAccent(net.lines[l.tr.line])}"><span class="t"><b>${T(l.dep + late)}</b>${late ? `<small class="${late > 0 ? 'late' : 'ok'}">${Math.abs(late)} min ${late > 0 ? 'late' : 'early'}</small>` : ''}</span><span><span class="n">${paceTag(net.pace(l.tr, l.a, l.b))}<span class="tag ${net.isAC(l.tr, l.day) ? 'ac">AC' : '">Non-AC'}</span>${net.isLadies(l.tr, l.day) ? '<span class="tag ladies">Ladies only</span>' : ''}</span><span class="to">${route(l.tr)}</span><span class="d">${A} to ${B}, reaches ${T(l.arr + late)}</span></span>${pfTile(platform(net, l.tr, l.day, l.from))}</a></li>`;
  }
  function when() {
    const iso = new Date(Math.floor(start()) * 60000).toISOString(), d = sheet('When are you leaving?', `<label class="field"><span>Day</span><input class="input" type="date" value="${iso.slice(0, 10)}"></label><label class="field"><span>Time</span><input class="input" type="time" value="${iso.slice(11, 16)}"></label><p class="note warn" role="alert" hidden></p><button class="btn main" data-ok>Show trains</button><button class="btn quiet" data-now>Leave now</button>`, true);
    const go = v => { leaveAt = v; more = 10; open = 0; d.close(); draw(); scrollTo(0, 0); };
    $('[data-now]', d).onclick = () => go(null);
    $('[data-ok]', d).onclick = () => { const [x, y] = [...d.querySelectorAll('input')].map(i => i.value), v = Date.parse(`${x}T${y}:00Z`) / 60000; if (!Number.isFinite(v)) { const n = $('.note', d); n.hidden = false; n.textContent = 'Enter both a day and a time.'; $('input', d).focus(); return; } go(v); };
  }
  return {
    title: `${f.name} to ${t.name}`, tab: 'route', up: '#/', mount(e) { el = e; draw(); this.tick(); },
    tick() {
      fill(); if (leaveAt !== null) return;
      const first = direct ? net.departures(f.members, now() - 20, now() + 90, t.members) : plans[0]?.legs.filter(l => l.type === 'train').slice(0, 1) || [];
      if (first.length) refreshBoard(net, boards(net, first, direct ? f.members : []), now()).then(c => { if (c && el.isConnected) fill(); });
    },
    act(k, x) {
      if (k === 'postcard') postcard(now());
      if (k === 'pace' || k === 'kind') { picked[k] = picked[k] === x.dataset.k ? null : x.dataset.k; more = 10; el.querySelectorAll(`[data-act=${k}]`).forEach(c => c.setAttribute('aria-pressed', picked[k] === c.dataset.k)); fill(); }
      if (k === 'clear') { picked.pace = picked.kind = null; draw(); }
      if (k === 'more') { more += 15; fill(); } if (k === 'early') { early += 10; fill(); }
      if (k === 'open') { const i = +x.dataset.i; open = open === i ? -1 : i; showPlans(); $(`[data-act=open][data-i="${i}"]`, el).focus({ preventScroll: true }); }
      if (k === 'jump') { leaveAt = +x.dataset.t; draw(); scrollTo(0, 0); } if (k === 'when') when();
      if (k === 'swap') ctx.replace(`#/go/${t.code}/${f.code}`);
      if (k === 'save') { const old = store.saved; if (isSaved()) { save({ saved: old.filter(s => !(s.includes(f.code) && s.includes(t.code))) }); toast('Removed from your routes', 'Undo', () => { save({ saved: old }); if (el.isConnected) draw(); }); } else { const pm = now() % 1440 >= 840; save({ saved: [...old, store.flip && pm ? [t.code, f.code] : [f.code, t.code]] }); toast('Saved to your routes'); } draw(); $('[data-act=save]', el).focus({ preventScroll: true }); }
    },
  };
}
