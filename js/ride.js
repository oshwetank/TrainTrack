/* The train you chose to take: remembered, watched from every screen, and corrected
   by your phone's GPS or by you ("it's not here yet"). */
import { toast } from './ui.js';
import { findMe, allowed, switchedOn } from './where.js';
import { store, save } from './store.js';
import { refreshTrain, live, mark, tell } from './live.js';

let watch = null, lock = null, gps = null, bell = null, last = null, seen = 0, why = '', asked = 0;                 // seen: when the phone last said where it is
/* Why it is not following, in words for the screen. */
const WHY = { off: 'Location is off on this phone, so GPS cannot follow the train.', blocked: 'This app is not allowed to use your location.', weak: 'Your phone could not find where it is.', none: 'This device cannot tell where it is.', busy: 'Looking for you' };
export const gpsState = () => ({ why: WHY[why] || '', busy: why === 'busy', on: watch !== null, fix: gps, lost: watch !== null && Date.now() - seen > 45000 });
export function startRide(ctx, l) {
  endRide(ctx.net); save({ ride: { id: l.tr.id, no: l.tr.no, day: l.day, a: l.a, b: l.b, off: null, wait: false, alert: true, rang: false } });
  try { bell = new (window.AudioContext || window.webkitAudioContext)(); } catch { bell = null; }
  wake();
}
export async function wake() { try { if (store.ride && !document.hidden && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch { lock = null; } }
export function endRide(net) { stopGps(); lock?.release?.().catch(() => {}); lock = null; bell?.close?.().catch(() => {}); bell = null; net.manual.clear(); if (store.ride) save({ ride: null }); }
function stopGps() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; gps = null; why = ''; }
/* The chosen train with its times, or null once the trip is over. */
export function rideOf(net, now) {
  const r = store.ride; if (!r) return null; const tr = net.trains[r.id];
  if (!tr || tr.no !== r.no || !(r.b < tr.t.length) || now > r.day * 1440 + tr.t[r.b] + Math.max(net.delay(tr, r.day), 0) + 30) return null;
  const base = r.day * 1440; return { ...r, tr, type: 'train', from: tr.pat.stops[r.a], to: tr.pat.stops[r.b], dep: base + tr.t[r.a], arr: base + tr.t[r.b] };
}
export const isRide = (tr, day) => !!store.ride && store.ride.id === tr.id && store.ride.day === day;
const put = change => save({ ride: { ...store.ride, ...change } });
/* Turn a GPS fix into "how many minutes behind the timetable". */
export function gpsDelay(net, tr, day, abs, lat, lon) { const s = net.snap(tr.pat, lat, lon); return s.off > 350 ? null : { late: Math.round(abs - day * 1440 - net.timeAtKm(tr, s.km)), km: s.km }; }

/* Runs every second whichever screen is open. */
export function rideWatch(ctx) {
  const { net, now } = ctx; if (!store.ride) return; const n = now(), r = rideOf(net, n); if (!r) { endRide(net); return; }
  if (gpsState().lost && Date.now() - seen > 150000 && r.off !== null) { put({ off: null }); gps = null; r.off = null; }                 // no signal for a while: an old position is worse than the timetable
  if (watch !== null && Date.now() - seen > 8000 && Date.now() - asked > 8000) { asked = Date.now(); switchedOn().then(on => { if (on === false && watch !== null && why !== 'off') { why = 'off'; toast('Location was switched off.', 'Turn on', () => follow(ctx)); } else if (on && why === 'off') why = ''; }); }
  const k = net.key(r.tr, r.day), heard = live.trains.get(k);
  // a position or a tap is right at that moment. It does not outlive newer facts: GPS for 3 minutes, a tap until the train is reported further on
  if (r.off !== null && (r.by === 'tap' ? heard?.delay != null && heard.at > r.at && heard.seen?.at > r.at : !(n - r.at < 3))) { if (r.by === 'gps') tell(net, r.tr, r.day, r.off, r.at); put({ off: null }); r.off = null; }
  if (r.wait) net.manual.set(k, Math.max(net.delays.get(k) ?? 0, Math.ceil(n - r.dep + .5))); else if (r.off !== null) net.manual.set(k, r.off); else net.manual.delete(k);
  const W = net.where(r.tr, r.day, n), left = r.arr + net.delay(r.tr, r.day) - n, stops = r.b - (W.state === 'dwell' ? W.at : W.next - 1), aboard = n >= r.dep + net.delay(r.tr, r.day);
  // keep its delay fresh on every screen, so the alert does not fall back to the timetable
  if (n > r.dep - 30 && W.state !== 'ended') refreshTrain(net, r.tr, r.day, n, Math.abs(r.dep + net.delay(r.tr, r.day) - n) < 15 ? 2 : 4);
  if (r.alert && !r.rang && aboard && W.state !== 'before' && left > -2 && (stops <= 1 || left < 2)) { put({ rang: true }); ring(net.stations[r.to].name); }
}
function ring(name) {
  navigator.vibrate?.([400, 150, 400, 150, 700]); toast(`${name} is next. Get ready to get off.`);
  try { bell?.resume(); [0, .28, .56].forEach((t, i) => { const o = bell.createOscillator(), g = bell.createGain(); o.frequency.value = [660, 660, 880][i]; o.connect(g).connect(bell.destination); g.gain.setValueAtTime(.0001, bell.currentTime + t); g.gain.exponentialRampToValueAtTime(.35, bell.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, bell.currentTime + t + .24); o.start(bell.currentTime + t); o.stop(bell.currentTime + t + .26); }); } catch { /* no sound available: vibration and the message still show */ }
}
export function rideAct(ctx, act, box) {
  const r = rideOf(ctx.net, ctx.now()); if (!r) return;
  if (act === 'ride-alert') put({ alert: box.checked, rang: false });
  if (act === 'ride-notyet') { stopGps(); put({ wait: true }); }
  if (act === 'ride-here') { put({ wait: false, off: Math.round(ctx.now() - r.dep), by: 'tap', at: ctx.now() }); mark(ctx.net.key(r.tr, r.day), ctx.net.stations[r.from].place.code, ctx.now()); }
  if (act === 'ride-gps') {
    if (!box.checked) { stopGps(); put({ off: null, gps: false }); return; }
    follow(ctx);
  }
  if (act === 'ride-check') follow(ctx);
  rideWatch(ctx);
}
/* Check the location switch first, offer to turn it on, wait for a real position, and only then follow.
   When it does not work out, the reason stays on the screen with a button to try again. */
function follow(ctx) {
  if (why === 'busy') return; why = 'busy'; let end = '';
  findMe(0).then(() => { if (rideOf(ctx.net, ctx.now())) { stopGps(); put({ gps: true }); startGps(ctx); } }, e => { stopGps(); put({ off: null, gps: false }); end = e?.why || 'weak'; }).finally(() => { why = end; });
}
function startGps(ctx) {
  if (watch !== null || !navigator.geolocation) return; seen = Date.now();
  watch = navigator.geolocation.watchPosition(p => {
    const q = rideOf(ctx.net, ctx.now()); if (!q) return stopGps(); seen = Date.now(); if (why === 'off') why = ''; if (p.coords.accuracy > 400) return;
    const g = gpsDelay(ctx.net, q.tr, q.day, ctx.now(), p.coords.latitude, p.coords.longitude); gps = g && Math.abs(g.late) < 90 ? g : { late: null }; if (gps.late === null) { put({ off: null, wait: false }); return; }
    // stations it goes past while you watch: that time is known, and stays
    const t = ctx.now(), P = q.tr.pat, code = i => ctx.net.stations[P.stops[i]].place.code, K = ctx.net.key(q.tr, q.day); for (let i = q.a; i < P.stops.length; i++) { const s = P.km[P.stopAt[i]]; if (Math.abs(gps.km - s) < .25 || (last?.k === K && t - last.t < 2 && last.km < s && gps.km >= s)) mark(K, code(i), t); }
    last = { k: K, km: gps.km, t }; put({ off: gps.late, wait: false, by: 'gps', at: t });
  }, e => { if (e.code !== 1) return; stopGps(); put({ off: null, gps: false }); why = 'blocked'; toast('Location is no longer allowed, so GPS following stopped.', 'Fix', () => follow(ctx)); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });   // a tunnel is no reason to stop
}
/* The app was closed on the way: go on following, if the person had it on and still allows it. */
export async function resumeGps(ctx) { if (store.ride?.gps && rideOf(ctx.net, ctx.now()) && await allowed()) startGps(ctx); }
