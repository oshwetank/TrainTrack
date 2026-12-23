/* On board: next stop, where to get off, an alert before your stop, and (if
   allowed) the phone's own GPS to see how late the train really is. */
import { esc, icon, $, T, mins, plural, lineAccent, trainName, tags, toast, trainHref, locateError } from '../ui.js';
import { store, save } from '../store.js';
import { describe } from '../scene.js';
import { steps } from './route.js';

let watch = null, lock = null, gps = null, bell = null;
export function startRide(ctx, l, rest) {
  save({ ride: { id: l.tr.id, no: l.tr.no, day: l.day, a: l.a, b: l.b, off: 0, alert: true, rang: false, rest: rest.map(r => ({ type: r.type, to: r.to, from: r.from, min: Math.round(r.arr - r.dep), name: r.type === 'walk' ? '' : r.type === 'metro' ? ctx.net.lines[r.line].name : `${T(r.dep)} ${trainName(r.tr, r.a, r.b)}` })) } });
  try { bell = new (window.AudioContext || window.webkitAudioContext)(); } catch { bell = null; }
  wake();
}
export async function wake() { try { if (store.ride && !document.hidden) lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } }
export function endRide() { stopGps(); lock?.release?.(); lock = null; save({ ride: null }); }
function stopGps() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; gps = null; }
export function rideOf(net, now) {
  const r = store.ride; if (!r) return null; const tr = net.trains[r.id];
  if (!tr || tr.no !== r.no || now - r.day * 1440 > tr.t[r.b] + r.off + 45) return null;
  return { ...r, tr };
}
/* Turn a GPS fix into "how many minutes behind the timetable". */
export function gpsDelay(net, tr, day, abs, lat, lon) { const s = net.snap(tr.pat, lat, lon); return s.off > 350 ? null : { late: Math.round(abs - day * 1440 - net.timeAtKm(tr, s.km)), km: s.km }; }

export function rideHtml(ctx) {
  const { net } = ctx, r = ctx.ride(), P = r.tr.pat, line = net.lines[r.tr.line], end = net.stations[P.stops[r.b]];
  return `<div style="${lineAccent(line)}"><header class="head boardy"><h1 style="padding-left:12px"><small>Get off at</small>${esc(end.name)}</h1><button class="btn" data-act="ride-end">I’m off</button></header>
  <div class="pad two"><div class="stack" style="padding-top:16px;grid-template-columns:minmax(0,1fr)"><section class="stage" aria-label="Your ride"><div class="head"><div><p class="lead" data-lead></p><p class="count" data-count></p></div><div class="who"><b data-next></b><span class="lead">${esc(trainName(r.tr, r.a, r.b))}</span></div></div>
    <canvas class="scene" role="img" aria-label="The train moving along its route"></canvas><p class="say" data-say></p><p class="src" data-src style="padding-bottom:16px"></p></section>
    <div class="rows"><label class="set"><span><b>Tell me one stop before</b><p>Sound and vibration. Keep the app open on screen.</p></span><input class="switch" type="checkbox" data-act="ride-alert" ${r.alert ? 'checked' : ''}></label>
    <label class="set" style="border-top:1px solid var(--rule)"><span><b>Follow the real train with GPS</b><p>Uses this phone’s location to see how late you are. Nothing leaves the phone.</p></span><input class="switch" type="checkbox" data-act="ride-gps" ${watch !== null ? 'checked' : ''}></label></div>
    ${r.rest.length ? `<div class="section" style="margin-top:8px"><h2>Then</h2><ol class="rows">${r.rest.map(x => `<li class="set"><span><b>${x.type === 'walk' ? (net.stations[x.from].name === net.stations[x.to].name ? 'Change platforms' : `Walk to ${esc(net.stations[x.to].name)}`) : esc(x.name)}</b><p>${x.type === 'walk' ? `About ${x.min} minutes` : `${esc(net.stations[x.from].name)} to ${esc(net.stations[x.to].name)}`}</p></span></li>`).join('')}</ol></div>` : ''}</div>
    <div class="section side" style="margin-top:16px"><h2>Your stops</h2>${stopList(net, r.tr, r.day, r.a, r.b, true)}</div></div></div>`;
}
export function rideTick(ctx, el) {
  const { net, now } = ctx, r = ctx.ride(); if (!r || !$('[data-count]', el)) return;
  const n = now() - r.off, W = net.where(r.tr, r.day, n), P = r.tr.pat, d = net.delay(r.tr, r.day), left = r.day * 1440 + net.arrive(r.tr, r.b) + d - n, next = Math.min(W.next, r.b), stopsLeft = r.b - (W.state === 'dwell' ? W.at : W.next - 1);
  const set = (q, h) => { const e = $(q, el); if (e && e.innerHTML !== h) e.innerHTML = h; };
  const inNext = r.day * 1440 + net.arrive(r.tr, next) + d - n, done = left <= 0, name = i => esc(net.stations[P.stops[i]].name);
  set('[data-lead]', done ? 'You should be at' : W.state === 'before' ? 'Leaves in' : W.state === 'dwell' ? 'Now at' : next === r.b ? 'Your stop is next' : 'Next stop');
  set('[data-count]', done ? 'Here' : W.state === 'before' ? `${Math.max(1, Math.ceil(W.starts))}<small>min</small>` : W.state === 'dwell' ? 'Doors' : inNext < 1 ? 'Now' : `${Math.ceil(inNext)}<small>min</small>`);
  set('[data-next]', name(W.state === 'before' ? 0 : W.state === 'dwell' ? W.at : next));
  set('[data-say]', done ? `Timetable arrival was ${T(r.day * 1440 + r.tr.t[r.b] + r.off)}. Tap “I’m off” when you are out.` : `${plural(Math.max(1, stopsLeft), 'stop')} and ${mins(left)} to ${name(r.b)}, about ${T(now() + left)}.`);
  set('[data-src]', gps ? `<i class="pulse"></i>${gps.late === null ? 'GPS is away from the track, using the timetable' : r.off ? `${mins(Math.abs(r.off))} ${r.off > 0 ? 'late' : 'early'}, from your GPS` : 'On time, from your GPS'}` : watch !== null ? 'Waiting for GPS' : 'Position by timetable');
  hereTick(net, el, r.tr, r.day, n);
  if (r.alert && !r.rang && W.state !== 'before' && left > -2 && (stopsLeft <= 1 || left < 2)) { save({ ride: { ...store.ride, rang: true } }); ring(net.stations[P.stops[r.b]].name); }
}
function ring(name) {
  navigator.vibrate?.([400, 150, 400, 150, 700]); toast(`${name} is next. Get ready to get off.`);
  try { bell?.resume(); [0, .28, .56].forEach((t, i) => { const o = bell.createOscillator(), g = bell.createGain(); o.frequency.value = [660, 660, 880][i]; o.connect(g).connect(bell.destination); g.gain.setValueAtTime(.0001, bell.currentTime + t); g.gain.exponentialRampToValueAtTime(.35, bell.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, bell.currentTime + t + .24); o.start(bell.currentTime + t); o.stop(bell.currentTime + t + .26); }); } catch { /* no sound available: vibration and the message still show */ }
}
export function rideAct(ctx, a, b, draw) {
  if (a === 'ride-alert') save({ ride: { ...store.ride, alert: b.checked, rang: false } });
  if (a === 'ride-gps') {
    if (!b.checked) { stopGps(); save({ ride: { ...store.ride, off: 0 } }); return; }
    if (!navigator.geolocation) { b.checked = false; toast('This device has no location service.'); return; }
    watch = navigator.geolocation.watchPosition(p => {
      const r = ctx.ride(); if (!r) return stopGps();
      if (p.coords.accuracy > 400) return; const g = gpsDelay(ctx.net, r.tr, r.day, ctx.now(), p.coords.latitude, p.coords.longitude);
      gps = g && Math.abs(g.late) < 90 ? g : { late: null }; save({ ride: { ...store.ride, off: gps.late ?? 0 } });
    }, e => { stopGps(); b.checked = false; toast(locateError(e)); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }
}

// ── the list of stops with the train travelling down it (also on the train page) ──
export function stopList(net, tr, day, a, b, only) {
  const P = tr.pat, lo = only ? P.stopAt[a] : 0, hi = only ? P.stopAt[b] : P.full.length - 1; let h = '';
  for (let i = lo; i <= hi; i++) {
    const s = net.stations[P.full[i]], k = P.stopAt.indexOf(i);
    if (k < 0) { h += `<div class="stop pass" data-km="${P.km[i]}"><span class="k"></span><span class="nm">${esc(s.name)}</span><span class="tm">no stop</span></div>`; continue; }
    const other = [...new Set(s.place.lines.filter(l => l !== tr.line).map(l => net.lines[l].name))];
    h += `<a class="stop${k === a || k === b ? ' me' : ''}" data-km="${P.km[i]}" data-k="${k}" href="#/s/${s.place.code}"><span class="k"></span><span class="nm">${esc(s.name)}${other.length && k !== 0 ? `<small>Change for ${esc(other.join(', '))}</small>` : ''}</span><span class="tm">${T(day * 1440 + tr.t[k])}</span></a>`;
  }
  return `<div class="stops" data-stops>${h}<span class="here" aria-hidden="true" hidden><i>${icon('train')}</i></span></div>`;
}
export function hereTick(net, el, tr, day, abs) {
  const box = $('[data-stops]', el); if (!box) return; const W = net.where(tr, day, abs), all = [...box.querySelectorAll('.stop')], here = $('.here', box), km = all.map(s => +s.dataset.km);
  all.forEach(s => s.classList.toggle('done', W.state !== 'before' && +s.dataset.km < W.km - .01));
  const vis = W.state !== 'before' && W.state !== 'ended' && W.km >= km[0] - .001 && W.km <= km[km.length - 1] + .001; here.hidden = !vis; if (!vis) return;
  let i = 0; while (i < km.length - 2 && W.km > km[i + 1]) i++; const f = Math.max(0, Math.min(1, (W.km - km[i]) / (km[i + 1] - km[i] || 1))), Y = e => e.offsetTop + e.offsetHeight / 2;
  here.style.transform = `translateY(${Y(all[i]) + (Y(all[i + 1]) - Y(all[i])) * f}px)`;
}
export { describe, trainHref, tags, steps };
