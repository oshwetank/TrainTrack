/* One train: how long until it reaches you, on which platform, and where it is on the
   track right now. After it leaves with you on board, the same page counts to your stop. */
import { esc, icon, $, $$, T, TT, plural, lineAccent, tags, kindOf, pfLink, paceTag, set, describe, dateLine, dayName, toast, header, startOf, endOf, route, soundBtn } from '../ui.js';
import { store } from '../store.js';
import { dayOf } from '../engine.js';
import { live, liveText, refreshBoard, refreshTrain, report, platform, progress, isLive, lastKnown, unseen, ago, wentAt, leftAt, perhaps } from '../live.js';
import { saw } from '../people.js';
import { startRide, endRide, rideAct, isRide, gpsState } from '../ride.js';
import { coachHtml, turnCoaches, readyCoaches, exitLines, livery } from '../coaches.js';
import { pinHtml, movePin } from '../marker.js';
import { share, localLink, halts } from '../share.js';
import { boards } from './trains.js';
import { missing } from './pages.js';
import { look, aboard, follow, windowHtml, postcard } from '../world/window.js';
import { chime } from '../world/sound.js';

export function trainView(ctx, [id, d, a, b]) {
  const { net, now } = ctx, tr = net.trains[+id], day = +d; if (!tr || !Number.isFinite(day) || Math.abs(day - dayOf(now())) > 400) return missing('That train is not in this timetable');
  const n = tr.t.length - 1, A = Math.min(n - 1, Math.max(0, +a || 0)), B = Math.min(n, Math.max(A + 1, +b || n)), P = tr.pat, line = net.lines[tr.line], base = day * 1440, S = k => net.stations[P.stops[k]], runs = net.runs(tr, day);
  const l = { type: 'train', tr, day, a: A, b: B, from: P.stops[A], to: P.stops[B], dep: base + tr.t[A], arr: base + tr.t[B] }, me = S(A).name, goal = S(B).name; let el, asked = false, drawn = '', all = false, rows = [];
  const mine = () => isRide(tr, day);
  function phase(t) { const W = net.where(tr, day, t); if (!runs) return 'none'; if (W.state === 'ended' || t >= l.arr + net.delay(tr, day) + (mine() ? 4 : 0)) return 'over'; return progress(net, l, t) === 'left' || (mine() && !store.ride.wait && t >= l.dep + net.delay(tr, day) + .3 && progress(net, l, t) !== 'due') ? 'on' : 'wait'; }
  const actions = ph => ph === 'none' || (ph === 'over' && !mine()) ? '' : !mine() ? `<div class="acts"><button class="btn main" data-act="take">${ph === 'on' ? 'I’m on this train' : 'Take this train'}</button></div>`
    : `<div class="acts"><button class="btn" data-act="stop">${ph === 'wait' ? 'Not taking it' : 'I’m off the train'}</button></div>`;
  const options = ph => !mine() || ph === 'over' ? '' : `<div class="rows opts"><label class="set"><span><b>Tell me one stop before ${esc(goal)}</b><p>Sound and vibration, while the app is open</p></span><input class="switch" type="checkbox" data-act="ride-alert" ${store.ride.alert ? 'checked' : ''}></label>${ph === 'on' ? `<label class="set"><span><b>Follow with this phone’s GPS</b><p>Shows how late you really are. Your location stays on the phone.</p></span><input class="switch" type="checkbox" data-act="ride-gps" ${gpsState().on || gpsState().busy ? 'checked' : ''} ${gpsState().busy ? 'disabled' : ''}></label>${gpsState().why ? `<p class="gpswhy" role="status">${gpsState().busy ? '<i class="pulse"></i>' : icon('info')}<span>${gpsState().why}</span>${gpsState().busy ? '' : '<button class="btn" data-act="ride-check">Turn on location</button>'}</p>` : ''}` : ''}</div>`;
  /* Past its time but never reported: keep it at your station, not halfway down the line. */
  const hold = t => { const d = net.delay(tr, day); return progress(net, l, t) !== 'due' ? t : d < 0 ? Math.min(t, l.dep + d) : unseen(net, l, t) ? Math.min(t, l.dep) : t; };
  function draw() {
    const note = net.notes[tr.no], days = tr.fl & 8 ? 'Monday to Friday' : tr.fl & 4 ? 'Not on Sundays or holidays' : tr.fl & 2 ? 'Not on Sundays' : '';
    const kind = kindOf(tr, day); el.innerHTML = `<div${kind ? ` class="kpage k-${kind}"` : ''} style="${lineAccent(line)}"><div class="sky" style="--gap:196px">${header(route(tr), `${TT(l.dep)} from ${esc(me)}, ${esc(line.name)} line`, `${soundBtn()}<button class="icon" data-act="share" aria-label="Share this train">${icon('share')}</button>`, 'boardy')}
      <section class="now" aria-label="Your train now"><div class="nowtop"><div><p class="lead" data-lead></p><p class="count" data-count></p><p class="how" data-how></p></div><span data-pf></span></div></section></div>
      <div class="page">${kind ? `<p class="kbar">${icon(kind === 'ac' ? 'snow' : 'woman')}<b>${kind === 'ac' ? 'AC train' : 'Ladies only train'}</b><span>${kind === 'ac' ? 'You need an AC ticket or pass' : `Every coach is for women${net.isAC(tr, day) ? '. It is an AC train' : ''}`}</span></p>` : ''}<div class="pad two"><div><div class="saying"><p class="say" data-say></p><p class="src" data-src></p><div data-ask></div><div data-acts></div></div>${runs ? windowHtml() : ''}<div data-opts></div>
        <p class="facts">${paceTag(net.pace(tr, A, B))}${tags(tr, day)}${days ? `<span class="tag">${days}</span>` : ''}</p>
        ${note ? `<p class="note">${icon('info')}<span>${esc(note)}</span></p>` : ''}${tr.fl & 64 && !net.isAC(tr, day) ? `<p class="note">${icon('info')}<span>An AC train on weekdays. Runs with ordinary coaches today.</span></p>` : ''}${runs ? '' : `<p class="note warn">${icon('info')}<span>This train does not run on ${dateLine(day)}.</span></p>`}</div>
        <div><div class="section"><h2>Where it is</h2><div class="track" data-track></div></div></div>
        <div class="section wide2"><h2>Where to stand</h2><div data-coach>${coachHtml(net, tr, day, l)}</div></div></div></div></div>`; drawn = ''; readyCoaches(el); exits(); if (runs) { look(aboard(tr, day, now())); follow(el, now); }
  }
  /* Which part of the train stops near a bridge, at your two stations. */
  function exits() { ctx.loadPlans().then(X => { if (el.isConnected) set(el, '[data-exits]', exitLines(net, tr, day, l, X)); }, () => {}); }
  /* Under the printed time: when it really was here, once and for good. Still to come: when it should be here now.
     Already past and nobody saw it: nothing, because today's lateness says nothing about then. */
  const stamp = (plan, was, gone, late) => was !== null ? `<small class="went">${icon('check')}${T(was)}</small>` : gone || !late ? '' : `<small class="late">comes ${T(plan + late)}</small>`;
  /* The stretch of line that matters now: from just behind the train to your stop. */
  function track(t, ph) {
    const W = net.where(tr, day, hold(t)), box = $('[data-track]', el), sa = P.stopAt[A], sb = P.stopAt[B], late = net.delay(tr, day), rep = report(net, tr, day); let jump = false, i = 0; while (i < P.km.length - 2 && W.km > P.km[i + 1]) i++;
    const on = ph === 'on' || ph === 'over', lo = all || ph === 'none' ? 0 : W.state === 'before' ? 0 : Math.max(0, Math.min(i, on ? sb - 1 : sa - 1)), hi = all ? P.full.length - 1 : on || ph === 'none' || sb - sa < 4 ? sb : sa, went = P.stops.map((_, k) => wentAt(net, tr, day, k)), last = went.findLastIndex(x => x !== null), gone = k => k < last || (went[k] !== null && k <= last) || W.state === 'ended' || W.state === 'moving' && W.next > k || W.state === 'dwell' && W.at > k, key = `${lo}|${hi}|${all}|${late}|${ph}|${rep?.at || 0}|${went.join()}|${P.stops.filter((_, k) => gone(k)).length}`;
    if (key !== drawn) {
      drawn = key; const row = j => {
        const s = net.stations[P.full[j]], k = P.stopAt.indexOf(j); if (k < 0) return `<div class="stop pass" data-j="${j}"><span class="k"></span><span class="nm">${esc(s.name)}</span><span class="tm">no stop</span></div>`;
        const pf = platform(net, tr, day, P.stops[k]), own = j === sa || j === sb, other = own ? [] : [...new Set(s.place.lines.filter(x => x !== tr.line).map(x => net.lines[x].name))];
        return `<a class="stop${own ? ' me' : ''}" data-j="${j}" href="#/s/${s.place.code}"><span class="k"></span><span class="nm">${esc(s.name)} <em data-w></em><small>${[j === sa ? 'You get on here' : j === sb ? 'You get off here' : '', pf ? `Platform ${esc(pf.n.replace(',', ' or '))}` : '', other.length && on ? `Change for ${esc(other.join(', '))}` : ''].filter(Boolean).join(' · ')}</small></span><span class="tm">${T(base + tr.t[k])}${stamp(base + tr.t[k], went[k], gone(k), late)}</span></a>`;
      };
      let h = ''; for (let j = lo; j <= hi; j++) h += row(j); const rest = hi < sb ? P.stopAt.filter(j => j > hi && j < sb).length : 0;
      box.innerHTML = `${lo > 0 ? `<button class="fold" data-act="all">Show ${plural(lo, 'earlier station')}</button>` : ''}<div class="stops" data-stops>${h}${hi < sb ? `<button class="stop fold in" data-act="all"><span class="k"></span><span class="nm">${rest ? `Then ${plural(rest, 'more stop')}` : 'Then'}</span><span class="tm">Show</span></button>${row(sb)}` : ''}${pinHtml(livery(net, tr, day))}</div>${all ? '<button class="fold" data-act="less">Show fewer stations</button>' : ''}`;
      rows = $$('.stop[data-j]', box).map(e => ({ e, km: P.km[+e.dataset.j] })); jump = true;
    }
    let q = 0; while (q < rows.length - 2 && W.km > rows[q + 1].km) q++;
    const u = rows[q], v = rows[q + 1] || u, f = Math.max(0, Math.min(1, (W.km - u.km) / (v.km - u.km || 1))), going = W.state === 'dwell' || W.state === 'moving', slow = net.held(tr, day, t), held = hold(t) !== t; movePin(box, rows[0].e, u.e, v.e, f, ph !== 'none', jump);
    const here = held ? rows.find(r => +r.e.dataset.j === sa) : W.state === 'dwell' ? rows.find(r => Math.abs(r.km - W.km) < .01) : null, soon = here || !going ? null : rows.find(r => !r.e.classList.contains('pass') && r.km > W.km + .01);
    rows.forEach(r => {
      r.e.classList.toggle('done', W.state !== 'before' && r !== here && r.km < W.km - .01); r.e.classList.toggle('nxt', r === soon || r === here); const w = $('[data-w]', r.e); if (!w) return;
      const m = r === soon ? base + tr.t[P.stopAt.indexOf(+r.e.dataset.j)] + late - t : 0, x = r === here ? held ? 'Due now' : 'Train is here' : r === soon ? slow ? 'Next stop, running slow' : m < 1 ? 'Arriving now' : `Next stop, in ${Math.floor(m)} min` : ''; if (w.textContent !== x) w.textContent = x;
    });
  }
  function paint() {
    const t = now(), ph = phase(t), late = net.delay(tr, day), W = net.where(tr, day, hold(t)), miss = ph === 'wait' ? unseen(net, l, t) : null, rep = report(net, tr, day), known = isLive(net, tr, day), old = known ? null : lastKnown(net, tr, day), g = gpsState(), byYou = mine() && net.manual.has(net.key(tr, day)), gone = progress(net, l, t), slow = net.held(tr, day, t), there = wentAt(net, tr, day, B), was = leftAt(net, l), sure = !!(there || rep?.passed?.has(S(B).place.code) || g.on);
    const exp = ph === 'on' && was !== null ? was : l.dep + late, left = (ph === 'on' ? l.arr + late : exp) - t, big = left < 1 ? 'Now' : left < 60 ? `${Math.floor(left)}<small>min</small>` : `${Math.floor(left / 60)}<small>h</small> ${Math.floor(left % 60)}<small>min</small>`;
    set(el, '[data-lead]', { none: 'Not running today', over: `${sure ? 'Reached' : 'Should be at'} ${esc(goal)}`, on: mine() ? `Get off at ${esc(goal)}${slow?.j === B ? '' : ' in'}` : `Left ${esc(me)}`, wait: `${A === 0 ? 'Leaves' : 'Reaches'} ${esc(me)}${gone === 'due' ? '' : ' in'}` }[ph]);
    set(el, '[data-count]', ph === 'none' ? T(l.dep) : ph === 'over' ? T(there ?? l.arr + late) : ph === 'on' && mine() && slow && slow.j === B ? 'Next stop' : ph === 'on' && !mine() ? `${Math.max(1, Math.floor(t - exp))}<small>min ago</small>` : ph === 'wait' && gone === 'due' ? perhaps(net, l, t) ? '<span class="nsy">Not seen yet</span>' : 'Due now' : big);
    const plan = ph === 'on' || ph === 'over' ? l.arr : l.dep, off = ph === 'over' && there !== null ? Math.floor(there) - l.arr : late;
    set(el, '[data-how]', !net.going({ tr, day }) ? '<b class="late">Reported cancelled</b>' : known || byYou || old || there !== null ? off ? `${ph === 'on' && !mine() ? `${esc(goal)}, printed` : 'Printed'} <b>${T(plan)}</b>, <b class="late">${Math.abs(off)} min ${off > 0 ? 'late' : 'early'}</b>` : `<b class="ok">On time</b>, ${T(plan)}` : ph === 'none' ? '' : `${T(plan)} by timetable`);
    set(el, '[data-pf]', ph === 'none' ? '' : pfLink(platform(net, tr, day, ph === 'wait' ? l.from : l.to), ph === 'wait' ? S(A) : S(B), true));
    set(el, '[data-say]', ph === 'none' ? `Next runs ${(() => { for (let i = 1; i < 9; i++) if (net.runs(tr, day + i)) return dayName(day + i); return 'on another day'; })()}.` : `${ph === 'wait' && gone === 'due' ? `Due at ${esc(me)}` : esc(describe(tr, day, t, ph === 'wait' ? A : mine() ? B : undefined))}.${rep?.seen ? ` Last reported ${rep.seen.left ? 'leaving' : 'at'} ${esc(rep.seen.name)} ${T(rep.seen.at)}.${W.state === 'moving' && t - rep.seen.at > 15 ? ' <b class="late">Nothing since, so this may be wrong.</b>' : ''}` : ''}`);
    set(el, '[data-src]', g.on && mine() ? `<i class="pulse"></i>${g.why ? 'Location is off' : g.lost ? 'No GPS signal for a while. <button class="link" data-act="ride-check">Check location</button>' : !g.fix ? 'Waiting for GPS' : g.fix.late === null ? 'GPS is away from the track. Using the timetable' : 'From this phone’s GPS'}` : byYou ? store.ride.by === 'gps' ? 'From this phone’s GPS, a moment ago' : 'Timed from your tap' : known ? `<i class="pulse"></i>Live, checked ${ago(rep?.at ?? t, t)}` : old ? `This lateness was seen ${ago(old.at, t)}. ${live.state === 'on' ? 'Nothing newer yet' : esc(liveText(t))}` : esc(live.state === 'on' && store.liveData ? `By timetable. ${rep?.odd ? 'The live report for this train looks wrong, so it is not used' : 'No live report for this train'}${miss?.usual >= 3 ? `. Others are about ${miss.usual} min late` : ''}` : liveText(t)));
    // the timetable says it is due, and nothing live says otherwise: let the rider correct it
    const due = mine() && !g.on && (store.ride.wait || (t > exp - .5 && t < Math.max(exp + 6, miss?.until || 0) && store.ride.off === null && !rep?.seen));
    set(el, '[data-ask]', due ? `<div class="askrow"><span>${store.ride.wait ? 'Tell me when it comes' : 'Is it here?'}</span><button class="btn" data-act="ride-here">It’s here</button>${store.ride.wait ? '' : '<button class="btn" data-act="ride-notyet">Not yet</button>'}</div>` : '');
    set(el, '[data-acts]', actions(ph)); set(el, '[data-opts]', options(ph)); track(t, ph);
  }
  return {
    title: `${startOf(tr).name} to ${endOf(tr).name}, ${T(l.dep)}`, tab: 'route', air: 'start', up: store.from && store.to ? `#/go/${store.from}/${store.to}` : '#/',
    mount(e) { el = e; draw(); paint(); this.ask(); this.ro = new ResizeObserver(() => paint()); this.ro.observe($('[data-track]', el)); }, unmount() { this.ro?.disconnect(); },
    ask() {
      const t = now(); if (!runs || t < base + tr.t[0] - 45 || t > base + tr.t[n] + 90) return; const again = c => { if (c && el.isConnected) paint(); };
      const near = Math.abs(l.dep + net.delay(tr, day) - t) < 15; if (!live.info.has(net.key(tr, day)) && !live.trains.has(net.key(tr, day))) refreshBoard(net, boards(net, [l], [l.from]), t).then(again);
      const over = phase(t) === 'over'; if (over && asked) return; asked = asked || over;      // opened after the trip: ask once, for the real times
      if ((live.board || over || live.bad.size || live.state === 'fail' || live.state === 'empty')) refreshTrain(net, tr, day, t, near ? 2 : 4).then(again);
    },
    tick() { paint(); this.ask(); },
    act(k, x) {
      if (k === 'postcard') postcard(now());
      if (k === 'take') { startRide(ctx, l); saw(ctx, 'ride', net.stations[l.from].place.code, net.stations[l.to].place.code); paint(); chime(); toast(phase(now()) === 'on' ? `You’ll be told one stop before ${goal}` : 'This train is on your home screen now'); }
      if (k === 'turn') turnCoaches(el, x);
      if (k === 'stop') { endRide(net); paint(); } if (k === 'all' || k === 'less') { all = k === 'all'; paint(); } if (k.startsWith('ride-')) { rideAct(ctx, k, x); paint(); }
      if (k === 'share') { const t = now(), W = net.where(tr, day, hold(t)), late = net.delay(tr, day), x = P.km[P.stopAt[A]], y = P.km[P.stopAt[B]], going = (W.state === 'moving' || W.state === 'dwell') && W.km >= x, known = isLive(net, tr, day) || net.manual.has(net.key(tr, day)), z = day * 1440, i = P.stops.reduce((j, _, k) => P.km[P.stopAt[k]] <= W.km + .01 ? k : j, 0), H = going ? halts(P.stops.map((s, k) => ({ n: net.stations[s].name, arr: z + net.arrive(tr, k), dep: z + tr.t[k], real: wentAt(net, tr, day, k), pf: platform(net, tr, day, s)?.now ? platform(net, tr, day, s).n : '' })), { state: W.state, i }, late, t, B) : {}; share({ kind: livery(net, tr, day), title: `${net.pace(tr, A, B)}${net.isAC(tr, day) ? ' AC' : ''} local to ${endOf(tr).name}`, sub: '', from: me, to: goal, dep: l.dep, arr: l.arr + late, going, f: Math.max(0, Math.min(1, (W.km - x) / (y - x || 1))), leg: going && P.km[P.stopAt[i + 1]] ? Math.max(0, Math.min(1, (W.km - P.km[P.stopAt[i]]) / (P.km[P.stopAt[i + 1]] - P.km[P.stopAt[i]]))) : 0, ...H, pos: H.pos || (runs ? describe(tr, day, hold(t), A) : `Leaves ${dateLine(day)}`), note: known ? late ? `${Math.abs(late)} min ${late < 0 ? 'early' : 'late'}` : 'On time' : 'By timetable', link: localLink(S(A).place.code, S(B).place.code, l.dep) }, t); }
    },
  };
}
