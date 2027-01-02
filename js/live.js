/* Live running, asked through our own server. Two questions are asked, only while the screen is on:
     the station board   every train at your station: platform and minutes late
     one train           the train you opened: where it was last seen, platform at every stop
   Answers older than 8 minutes no longer count as live. The lateness in them is kept a while, and marked as old.
   Locals do run a few minutes early between big stations. But the feed also has gaps: some trains are missing from
   it, and some are called early while they still stand at their first station. Neither may make a train disappear
   while people still wait for it: only a report that it has left does that before its printed time. */
import { LIVE_URL } from './config.js';
import { store, savePlatforms, usualPlatform } from './store.js';

const GAP = 3, FRESH = 8;                                                  // minutes
const EARLY = -5, PROVEN = -20;                                            // reported earlier than this: not believed, or only if it was seen on the way
const str = v => (typeof v === 'string' && v) || typeof v === 'number' ? String(v).slice(0, 48) : null;   // whatever the feed sends, screens get short text or nothing
const lateness = (v, most = EARLY) => Number.isFinite(v) && Math.abs(v) < 180 ? { delay: v < most ? null : v, odd: v < most } : { delay: null, odd: false };
const ALIAS = { EPR: 'PBHD', BCL: 'MMCT', SIN: 'SION', MTG: 'MTN', CRY: 'CRD', WDL: 'VDLR', GTB: 'GTBN', SWDV: 'SWDK', KJRD: 'KJMG' };
export const ASK = { SION: 'SIN', SWDK: 'SWDV', KJMG: 'KJRD' };                // stations the live source knows by another code
const rowsOf = json => Array.isArray(json?.data?.trains) ? json.data.trains.slice(0, 400) : [];
const minute = iso => { const t = Date.parse(str(iso)) / 60000 + 330; return Number.isFinite(t) ? t : null; };          // to India-time absolute minutes
const hhmm = s => { const m = /(?:^|T)(\d{1,2}):(\d{2})/.exec(str(s) || ''); return m ? m[1] * 60 + +m[2] : null; };
const apart = (a, b) => { const d = Math.abs(((a % 1440) + 1440) % 1440 - b); return Math.min(d, 1440 - d); };
const dayNo = d => Math.floor(Date.parse(`${str(d)}T00:00:00Z`) / 86400000);
const at = (net, code) => typeof code === 'string' ? net.place(ALIAS[code] || code) || net.place(code) : undefined;

export const live = { state: 'off', board: null, info: new Map(), trains: new Map(), next: 0, busy: false, bad: new Set(), wait: new Map(), numbers: new Map(), alias: new Map(), v: 0, extra: [], far: [], usual: new Map(), gone: new Map(), known: new Map(), dead: new Map(), old: new Set(), only: '', times: new Map() };
/* What was last heard about each train: key → { late, at, gone }. The board forgets a train minutes after it leaves,
   and the phone can lose its signal. So the app remembers: to say how late a train left, and to go on counting with
   the last lateness for a while. It is always shown as "seen 12 min ago", never as live. */
const QUIET = 10;                                                          // without live times a local train stays in the list this long after its printed time: most run a little late. At the station it starts from, 3 minutes: there they mostly leave on time
const OUT = 720, HOLD = 45, KEEP = 240, MEMORY = 'traintrack2-late';
function hear(k, late, at, gone) { const o = live.known.get(k); if (o && o.at > at) return; live.known.delete(k); live.known.set(k, { late, at, gone: gone || o?.gone || '' }); }
/* When a train really was at a station. Its lateness now says nothing about where it has been: once a time is known it
   stays, and a station with none shows only its printed time. */
export function mark(k, code, at) { if (!Number.isFinite(at)) return; let m = live.times.get(k); if (!m) { if (live.times.size > 400) live.times.delete(live.times.keys().next().value); live.times.set(k, m = new Map()); } m.set(code, at); }
export const wentAt = (net, tr, day, stop) => live.times.get(net.key(tr, day))?.get(net.stations[tr.pat.stops[stop]].place.code) ?? null;
/* The same for a train that left your station: the time seen, else the lateness it was last heard with there, else null. */
export function leftAt(net, l) { const t = wentAt(net, l.tr, l.day, l.a), o = live.known.get(net.key(l.tr, l.day)); return t ?? (o?.gone && net.place(o.gone)?.members.includes(l.from) ? l.dep + o.late : null); }
/* What this phone knew itself, by GPS, when that ends. */
export function tell(net, tr, day, late, at) { hear(net.key(tr, day), late, at, ''); }
/* A cancelled train drops off the board soon after. It stays cancelled here until a report says that it runs after all. */
function word(k, status, now) { if (/cancel/i.test(status || '')) live.dead.set(k, now); else if (/departed|upcoming|at-station|running/.test(status || '')) live.dead.delete(k); }
function memorise(net, now) {
  for (const [k, v] of live.known) if (now - v.at > KEEP || live.known.size > 500) live.known.delete(k);
  try { localStorage.setItem(MEMORY, JSON.stringify({ v: net.version, m: [...live.known].map(([k, v]) => [k, v.late, Math.round(v.at), v.gone]), d: [...live.dead].map(([k, at]) => [k, Math.round(at)]), n: [...live.alias].slice(-400) })); } catch { /* storage full or blocked */ }
}
/* The app was opened again: what it heard earlier today still helps, also with no internet. */
export function recall(net, now) {
  if (!store.liveData) return; try { const j = JSON.parse(localStorage.getItem(MEMORY) || 'null'); if (j?.v !== net.version || !Array.isArray(j.m)) return; if (Array.isArray(j.n)) for (const x of j.n.slice(0, 400)) if (Array.isArray(x) && x.length === 2 && x.every(v => /^\d{5}$/.test(v))) live.alias.set(x[0], x[1]); for (const [k, late, at, gone] of j.m.slice(0, 500)) if (/^\d+\|\d+$/.test(k) && net.trains[+k.split('|')[0]] && Number.isInteger(late) && Math.abs(late) < 180 && at <= now && now - at < KEEP) live.known.set(k, { late, at, gone: typeof gone === 'string' ? gone.slice(0, 8) : '' }); if (Array.isArray(j.d)) for (const [k, at] of j.d.slice(0, 200)) if (/^\d+\|\d+$/.test(k) && at <= now && now - at < OUT) live.dead.set(k, at); } catch { return; }
  compose(net, now);
}
/* The last thing heard about a train that has no fresh report. */
export const lastKnown = (net, tr, day) => { const k = net.key(tr, day); return net.delays.has(k) && !live.old.has(k) ? null : live.known.get(k) || null; };

// ── station board ───────────────────────────────────────────────────────
export function readBoard(json) {
  const out = [];
  for (const t of rowsOf(json)) {
    const L = t?.live, no = str(t?.train?.number) || ''; if (!L || !/^9\d{4}$/.test(no)) continue;
    const day = dayNo(L.startDate), sched = hhmm(t.stop?.departure || t.stop?.arrival); if (!Number.isFinite(day) || sched === null) continue;
    out.push({ no, day, sched, src: t.train.source, dst: t.train.destination, ...lateness(L.delayMinutes), type: str(L.type) || '', went: L.type === 'departed' ? minute(L.departedAt) : null, platform: str(t.stop?.platform) });
  }
  return out;
}
/* A long-distance train may come early, but it waits for its printed time before it leaves. */
const farLate = (v, arrives) => Number.isFinite(v) && Math.abs(v) < 2880 ? { delay: Math.max(0, v), early: v < -1 && v >= -90 && arrives ? -v : 0 } : { delay: null, early: 0 };
/* The outstation trains on the same board. They share the platforms, so riders need them too. */
export function readFar(json) {
  const out = [];
  for (const t of rowsOf(json)) {
    const L = t?.live, no = str(t?.train?.number) || ''; if (!L || !/^\d{5}$/.test(no) || /^9/.test(no)) continue;
    const day = dayNo(L.startDate), sched = hhmm(t.stop?.departure || t.stop?.arrival); if (!Number.isFinite(day) || sched === null) continue;
    out.push({ no, day, sched, name: str(t.train.name) || `Train ${no}`, src: t.train.source, dst: t.train.destination, ...farLate(L.delayMinutes, t.stop?.arrival), type: str(L.type) || '', platform: str(t.stop?.platform) });
  }
  return out;
}
/* Which of our trains is each row? The feed sometimes uses one number for a different
   train, or a new number for the same train. So a row counts only if number, time
   and destination agree, or if start, end and time all agree and only one train fits. */
export function matching(net, rows, code) {
  const here = net.place(code)?.members || [], calls = here.flatMap(s => net.stations[s].calls.map(([id, k]) => [net.trains[id], k])), out = new Map(), used = new Set();
  const take = (r, tr) => { out.set(r, tr); used.add(net.key(tr, r.day)); };
  const byNo = new Map(); for (const c of calls) { if (!byNo.has(c[0].no)) byNo.set(c[0].no, []); byNo.get(c[0].no).push(c); }
  for (const r of rows) { const b = at(net, r.dst), c = byNo.get(r.no)?.find(([t, k]) => apart(t.t[k], r.sched) <= 3 && (!b || b.members.includes(t.pat.stops[t.pat.stops.length - 1]))); if (c) take(r, c[0]); }
  for (const r of rows) {
    if (out.has(r)) continue; const a = at(net, r.src), b = at(net, r.dst); if (!a || !b) continue;
    const c = calls.filter(([t, k]) => apart(t.t[k], r.sched) <= 2 && a.members.includes(t.pat.stops[0]) && b.members.includes(t.pat.stops[t.pat.stops.length - 1]) && net.runs(t, r.day) && !used.has(net.key(t, r.day))).map(([t, k]) => [apart(t.t[k], r.sched), t]).sort((x, y) => x[0] - y[0]);
    if (c.length && !(c[1] && c[1][0] === c[0][0])) take(r, c[0][1]);
  }
  return out;
}
/* The railway renumbers trains, so the live service may know ours by another number. A board shows which. Kept for the
   next days too: what comes back is checked against the train (start, end and time), so an old number does no harm. */
function learn(k, ours, theirs) { if (!/^\d{5}$/.test(theirs)) return; if (live.numbers.get(k) !== theirs && theirs !== ours && !live.trains.has(k) && live.wait.get(k) !== 'asking') live.wait.delete(k); live.numbers.set(k, theirs); if (theirs === ours) live.alias.delete(ours); else if (/^\d{5}$/.test(ours)) live.alias.set(ours, theirs); }
export function applyBoard(net, rows, now, code, far = []) {
  const M = matching(net, rows, code), place = net.place(code), seen = []; for (const [r, tr] of M) if (r.delay < 0 && place.members.includes(tr.pat.stops[0])) r.delay = 0;      // no train leaves its first station early
  for (const [k, v] of live.info) if (v.code === code || now - v.at > FRESH) live.info.delete(k);   // boards of your other stations stay until they are old
  for (const [r, tr] of M) { live.info.set(net.key(tr, r.day), { ...r, at: now, place, code }); learn(net.key(tr, r.day), tr.no, r.no); if (r.went) mark(net.key(tr, r.day), place.code, r.went); word(net.key(tr, r.day), r.type, now); if (r.delay !== null) hear(net.key(tr, r.day), r.delay, now, r.type === 'departed' ? place.code : ''); if (r.platform) seen.push([`${place.code}|${tr.no}`, r.platform]); }
  if (seen.length) savePlatforms(seen); live.board = { at: now, place };
  // rows with a clock time only: put them on the day nearest to now
  const when = r => { const d = now - ((now % 1440) - r.sched), t = d - now > 720 ? d - 1440 : now - d > 720 ? d + 1440 : r.type === 'departed' && d > now + 5 ? d - 1440 : d; return { ...r, dep: t, exp: t + (r.delay || 0), place }; };
  live.extra = rows.filter(r => !M.has(r) && !(at(net, r.dst)?.members.some(m => place.members.includes(m)))).map(r => ({ ...when(r), from: at(net, r.src)?.name || str(r.src), to: at(net, r.dst)?.name || str(r.dst), goal: at(net, r.dst) })).filter(r => r.from && r.to); live.far = far.map(when);
  // how late trains are running here just now, each way
  const S = new Map(); live.usual = new Map();
  for (const [r, tr] of M) {
    const k = tr.pat.stops.findIndex(s => place.members.includes(s)), exp = r.day * 1440 + tr.t[k] + (r.delay || 0); if (k < 0) continue;
    if (r.type === 'departed') live.gone.set(net.key(tr, r.day), place);
    if (k < tr.pat.stops.length - 1 && r.delay !== null && /departed|upcoming|at-station/.test(r.type) && Math.abs(exp - now) < 30) { const w = net.side(tr, k); if (!S.has(w)) S.set(w, []); S.get(w).push(r.delay); }
  }
  for (const [w, v] of S) if (v.length >= 3) live.usual.set(w, v.sort((a, b) => a - b)[v.length >> 1]);
  if (live.gone.size > 600) live.gone.clear(); memorise(net, now); compose(net, now); return M.size;
}
/* A train the live board says nothing about, past its time at your station. The feed misses
   real trains, so it stays in the list for as long as others here are late, and a little more.
   `usual` is how late the others are; null when too few were reported. */
export function unseen(net, l, now) {
  const k = net.key(l.tr, l.day), b = live.board; if (net.manual.has(k) || (net.delays.has(k) && !live.old.has(k)) || now - l.dep > 60 || l.dep - now > 30) return null; const old = live.old.has(k) ? net.delays.get(k) + 4 : 0;
  if (!b?.place.members.includes(l.from)) return live.only || net.lines[l.tr.line].mode !== 'rail' ? null : { usual: null, until: l.dep + Math.max(l.a ? QUIET : 3, old), quiet: true };    // nobody has told us anything about this station
  if (live.gone.get(k) === b.place) return null; const usual = live.usual.get(net.side(l.tr, l.a)) ?? null; return { usual, until: l.dep + Math.max(Math.min(25, (usual ?? 4) + 6), old) };
}

// ── one train ───────────────────────────────────────────────────────────
export function readTrain(net, tr, day, json, now) {
  const d = json?.data, R = d?.route; if (!Array.isArray(R) || !R.length || dayNo(d.startDate) !== day) return null;
  const first = at(net, R[0]?.stationCode), last = at(net, R[R.length - 1]?.stationCode), S = tr.pat.stops;
  if (!first?.members.includes(S[0]) || !last?.members.includes(S[S.length - 1]) || apart(tr.t[0], hhmm(R[0].scheduledDeparture)) > 3) return null;
  let seen = null, sure = 0, along = [], upto = -1, gone = true; const platforms = new Map(), times = new Map(), passed = new Set(), began = minute(R[0].actualDeparture), due = minute(R[0].scheduledDeparture);
  for (const r of R) {
    const p = at(net, r?.stationCode), pf = str(r?.platform); if (!p) continue; along.push(p.code); if (pf && r.isHalt !== false) platforms.set(p.code, pf);
    if (r.provenance && r.provenance !== 'observed') continue;
    const out = minute(r.actualDeparture), got = minute(r.actualArrival); if (out !== null || got !== null) { sure++; times.set(p.code, out ?? got); for (const c of along) if (c !== p.code || out !== null) passed.add(c); const j = S.findIndex(s => p.members.includes(s)); gone = j < 0 || out !== null; if (j >= 0) upto = j; else for (let i = upto + 1; i < S.length && along.includes(net.stations[S[i]].place.code); i++) upto = i; } if (out !== null) seen = { name: p.name, at: out, left: true }; else if (got !== null) seen = { name: p.name, at: got, left: false };
  }
  const L = lateness(Number.isFinite(d.delayMinutes) ? d.delayMinutes : d.currentLocation?.delayMinutes, began !== null && began >= due - 1 && (!R[0].provenance || R[0].provenance === 'observed') && sure >= 3 ? PROVEN : -2); if (L.odd) { seen = null; passed.clear(); times.clear(); }
  const over = /complete|cancel|terminat/i.test(d.status || ''), next = L.odd || L.delay === null || over ? null : upto >= 0 ? { j: gone ? upto + 1 : upto, out: !gone } : /not.?started/i.test(d.status || '') ? { j: 0, out: true } : null;
  return { at: now, ...L, status: str(d.status) || '', live: d.isLive !== false && d.status === 'running', seen, next, upto: L.odd ? -1 : upto, platforms, passed, times, cancelled: /cancel/i.test(d.status || '') };
}
export function applyTrain(net, tr, day, got, now) {
  live.trains.set(net.key(tr, day), got); for (const [c, t] of got.times) mark(net.key(tr, day), c, t); word(net.key(tr, day), got.cancelled ? 'cancelled' : got.status, now); if (got.delay !== null) { hear(net.key(tr, day), got.delay, now, ''); memorise(net, now); } if (got.platforms.size) savePlatforms([...got.platforms].map(([c, p]) => [`${c}|${tr.no}`, p])); compose(net, now);
}

/* A long-distance train: where it is between its stops, how late, and the platform at each. The same answer also gives
   the stops of a train this app does not carry. Times are minutes from midnight of the day it starts. */
export function readRun(json, now) {
  const d = json?.data, R = Array.isArray(d?.route) ? d.route.filter(r => r?.isHalt !== false && str(r?.stationName)).slice(0, 200) : [], day = dayNo(d?.startDate); if (R.length < 2 || !Number.isFinite(day)) return null;
  const m = v => { const t = minute(v); return t === null ? null : t - day * 1440; }, km = r => Number.isFinite(r.distance) ? r.distance : null, stops = []; let last = 0, bad = 0;
  for (const r of R) { const a = m(r.scheduledArrival) ?? m(r.scheduledDeparture), z = m(r.scheduledDeparture) ?? a; if (a === null || a < last || a > 9000 || z < a) { bad++; continue; } last = z; const ok = !r.provenance || r.provenance === 'observed'; stops.push({ n: str(r.stationName), c: str(r.stationCode), arr: a, dep: z, km: km(r), pf: str(r.platform), got: ok ? m(r.actualArrival) : null, left: ok ? m(r.actualDeparture) : null, off: r.status === 'departed' }); }
  if (stops.length < 2 || bad > R.length / 5) return null;                  // one stop with a wrong time is left out; a list full of them is not believed
  const c = d.currentLocation, at = Number.isFinite(c?.distanceFromOriginKm) ? c.distanceFromOriginKm : null, late = Number.isFinite(d.delayMinutes) && Math.abs(d.delayMinutes) < 2880 ? d.delayMinutes : null;
  let i = -1, f = 0; if (at !== null && stops.every(s => s.km !== null)) { i = 0; while (i < stops.length - 1 && at >= stops[i + 1].km - .3) i++; const n = stops[i + 1]; f = n ? Math.max(0, Math.min(1, (at - stops[i].km) / (n.km - stops[i].km || 1))) : 0; if (f < .02) f = 0; }
  return { at: now, day, name: str(d.trainName) || '', stops, late, i, f, near: str(c?.stationName), running: d.status === 'running' && d.isLive !== false, status: str(d.status) || '', cancelled: /cancel/i.test(d.status || '') };
}
/* Ask about a long-distance train. An answer is kept for 5 minutes, and the one we have stays if a new one fails. */
export const runs = new Map();
export async function refreshRun(no, now, day) {
  if (!store.liveData || document.hidden || !/^\d{5}$/.test(no)) return false; const o = runs.get(no) || {}; if (o.busy || now < (o.next || 0) || (live.state === 'limit' && now < live.next)) return false;
  o.busy = true; runs.set(no, o); if (runs.size > 20) runs.delete(runs.keys().next().value);
  try { o.run = readRun(await ask(`/trains/${no}/live`), now) || o.run; o.err = o.run ? null : 'none'; o.next = now + (day !== undefined && o.run?.day !== day ? 15 : 5); }
  catch (e) { o.err = e.status === 429 ? 'limit' : e.status === 404 || e.status === 400 ? 'none' : 'fail'; o.next = now + (o.err === 'fail' ? 1 : 15); }
  o.busy = false; return true;
}
/* A PNR, asked only when the rider presses the button. Never kept by our server, never written to a log here. */
export async function askPnr(pnr) {
  let j; try { j = await ask(`/pnr/${pnr}`); } catch (e) { throw new Error(e.status === 404 && /unknown/i.test(e.body || '') ? 'off' : e.status === 429 ? 'limit' : e.status === 400 || e.status === 404 ? 'none' : 'fail'); }
  const d = j?.data, t = d?.train, P = Array.isArray(d?.passengers) ? d.passengers.slice(0, 6) : []; if (!/^\d{5}$/.test(str(t?.number) || '')) throw new Error('none');
  const side = p => p && typeof p === 'object' ? { c: str(p.code) || '', n: str(p.name) || str(p.code) || '' } : null;
  return { no: str(t.number), name: str(t.name) || '', from: side(t.boardingPoint) || side(t.source), to: side(t.reservationUpto) || side(t.destination), date: (/^\d{4}-\d\d-\d\d/.exec(str(d.journey?.date) || '') || [null])[0], cls: str(d.journey?.class) || '', chart: d.charting?.isPrepared === true,
    seats: P.map(p => ({ s: str(p?.currentStatus) || str(p?.bookingStatus) || '', c: str(p?.coach) || '', b: str(p?.berthNumber) || '', t: str(p?.berthCode) || '', ok: p?.isConfirmed === true ? 1 : p?.isCancelled === true ? -1 : 0 })) };
}

/* What each report says has not happened yet: the train has not reached stop `j`, or not left it (`out`). Lateness alone
   does not know that a train has slowed down since, so without this it would run on by the clock and "leave" stations
   it is still on its way to. A board only knows one station and misses trains, so it holds a train for less long. */
function hold(net, k, now) {
  const [id, day] = k.split('|').map(Number), tr = net.trains[id], run = live.trains.get(k), b = live.info.get(k); if (!tr) return null; let next = null, at = 0, most = 0;
  const j = b ? tr.pat.stops.findIndex(s => b.place.members.includes(s)) : -1, fresh = run && now - run.at <= FRESH;
  if (fresh && !(b?.type === 'departed' && j > run.upto)) { next = run.next; at = run.at; most = 45; }
  if (!fresh && j >= 0 && b.delay !== null) { at = b.at; most = 12; next = b.type === 'not-started' ? { j: 0, out: true } : b.type === 'at-station' ? { j, out: true } : b.type === 'upcoming' ? { j, out: j === 0 } : null; }
  if (!next || next.j >= tr.t.length || (next.out && next.j === tr.t.length - 1)) return null;
  const T = net.arrive(tr, next.j), m = next.out ? tr.t[next.j] - .02 : T - Math.max(.3, Math.min(1, (T - tr.t[next.j - 1]) * .2)); return { ...next, m, due: next.out ? tr.t[next.j] : T, most, proof: at - day * 1440 - (next.out ? tr.t[next.j] : T) };
}
/* Called every second: lateness that grows while a train is held, and reports that get too old, count on every screen. */
export function settle(net, now) { net.t = now; if (Math.abs(now - (live.settled || 0)) * 60 >= 5) compose(net, now); }
/* Newest answer wins. */
function compose(net, now) {
  live.settled = net.t = now; const was = live.sum || ''; net.holds.clear(); net.delays.clear(); live.old.clear(); const dead = [...net.dead].join(); for (const [k, at] of live.dead) if (now - at > OUT) live.dead.delete(k); net.dead = new Set(live.dead.keys());
  if (live.board && now - live.board.at > FRESH) { live.board = null; live.extra = []; live.far = []; if (live.state === 'on') live.state = 'stale'; }
  for (const [k, v] of live.info) if (now - v.at > FRESH) live.info.delete(k); else if (v.delay !== null) net.delays.set(k, v.delay);
  for (const [k, v] of live.trains) { if (now - v.at > FRESH) { live.trains.delete(k); continue; } if (v.delay !== null && !(live.info.get(k)?.at > v.at + 1)) net.delays.set(k, v.delay); }
  // nothing fresh: the last lateness is still a better guess than none. A train that has gone keeps the one it left with
  for (const [k, v] of live.known) if (!net.delays.has(k) && now - v.at <= (v.gone ? KEEP : HOLD)) { net.delays.set(k, v.late); live.old.add(k); }
  for (const k of net.delays.keys()) {
    if (live.old.has(k)) continue; const h = hold(net, k, now); if (!h) continue; net.holds.set(k, h);
    const d = net.delays.get(k), p = Math.floor(h.proof), o = live.known.get(k); if (p > d && p - d <= h.most) { net.delays.set(k, p); if (o && !o.gone && o.late < p) o.late = p; }   // it was that late already when it was last checked
  }
  live.sum = JSON.stringify([...net.delays.keys()].map(k => { const [id, day] = k.split('|'); return [k, net.delay(net.trains[id], +day)]; })); if (live.sum !== was || [...net.dead].join() !== dead) live.v += 1;                 // someone's lateness changed: plans must be made again
}
/* A real answer is under 200 KB; stop reading anything absurd instead of choking the phone. */
export async function readJson(r, most = 3e6) {
  const from = r.body.getReader(), parts = []; let size = 0; for (;;) { const { done, value } = await from.read(); if (done) break; size += value.length; if (size > most) { from.cancel(); throw new Error('too big'); } parts.push(value); }
  return JSON.parse(await new Blob(parts).text());
}
async function ask(path) {
  const r = await fetch(`${LIVE_URL}${path}`, { signal: AbortSignal.timeout?.(9000) }); if (!r.ok) { const e = new Error(r.status); e.status = r.status; e.body = await r.text().then(t => t.slice(0, 200), () => ''); throw e; }
  return readJson(r);
}
const fail = (e, now) => { live.state = e.status === 429 ? 'limit' : 'fail'; live.next = now + (e.status === 429 ? 30 : 2); };
export function off(net) { live.info = new Map(); live.extra = []; live.far = []; live.usual = new Map(); live.gone.clear(); live.known.clear(); live.numbers.clear(); live.alias.clear(); live.dead.clear(); net.dead.clear(); live.old.clear(); live.trains.clear(); live.board = null; live.state = 'off'; live.times.clear(); net.holds.clear(); live.sum = ''; try { localStorage.removeItem(MEMORY); } catch { /* nothing stored */ } net.delays.clear(); }

/* `codes`: your station first, then others on the way in case the server does not cover yours. Resolves true when something changed. */
export async function refreshBoard(net, codes, now) {
  if (!net.trains.length) return false;                                    // a city without local trains has no live board
  if (!store.liveData) { if (live.state !== 'off') { off(net); return true; } return false; }
  const had = live.board; compose(net, now); const dropped = had && !live.board, code = codes.find(c => c && !live.bad.has(c)); if (document.hidden || live.busy) return dropped;
  if (!code) { if (live.state !== 'off') return dropped; live.state = 'empty'; return true; }   // every station has been asked and none has a live board: say so
  const same = live.want === code; if (same ? now < live.next : live.state === 'limit' && now < live.next) return dropped;
  live.want = code; live.next = now + GAP; live.busy = true;
  try { const j = await ask(`/stations/${encodeURIComponent(ASK[code] || code)}/live?hours=2`); live.state = applyBoard(net, readBoard(j), now, code, readFar(j)) ? 'on' : 'empty'; }
  catch (e) { if (e.status === 400 || e.status === 404) { live.bad.add(code); live.next = 0; } else fail(e, now); }
  finally { live.busy = false; }
  return true;
}
export async function refreshTrain(net, tr, day, now, gap = 2) {
  const k = net.key(tr, day), no = live.numbers.get(k) || live.alias.get(tr.no) || tr.no; if (!store.liveData || document.hidden || !/^\d{5}$/.test(no)) return false; const w = live.wait.get(k); if (w === 'asking' || now < (w || 0) || (live.state === 'limit' && now < live.next)) return false;
  live.wait.set(k, 'asking'); let next = now + gap;
  try {
    const got = readTrain(net, tr, day, await ask(`/trains/${encodeURIComponent(no)}/live`), now);
    if (got) { applyTrain(net, tr, day, got, now); if (live.state !== 'on') live.state = 'on'; } else { next = now + 6; if (!live.numbers.has(k) && live.alias.delete(tr.no)) next = now + gap; }
  } catch (e) { if (e.status === 400 || e.status === 404) next = now + 10; else if (e.status === 429 || !live.board) { fail(e, now); next = live.next; } }
  live.wait.set(k, next); return true;
}

// ── what the screens ask ────────────────────────────────────────────────
export const report = (net, tr, day) => live.trains.get(net.key(tr, day)) || live.info.get(net.key(tr, day)) || null;
/* Is there a fresh live report with a delay for this train? */
export const cancelled = (net, l) => !net.going(l);
export const isLive = (net, tr, day) => { const k = net.key(tr, day); return net.delays.has(k) && !live.old.has(k); };
export function platform(net, tr, day, station) {
  const p = net.stations[station].place, k = net.key(tr, day), a = live.trains.get(k)?.platforms.get(p.code), b = live.info.get(k); if (a) return { n: a, now: true };
  if (b?.platform && b.place === p) return { n: b.platform, now: true }; const u = usualPlatform(`${p.code}|${tr.no}`); if (u) return { n: u, now: false }; const g = likely(net, tr, p); return g ? { n: g, now: false, guess: true } : null;
}
/* Not seen yet for this train: then what trains like it use here, from the closest likeness to the widest.
   First those that share its track at a neighbouring station, then the same stops, the same stops nearby, slow or fast, and last just the direction.
   Two that agree are enough where trains only pass through, four where they start or end. Slow and fast trains keep to their own tracks, so there three in four are enough. When two platforms share nearly all of them, both are named.
   Checked by hiding each train's own sighting and guessing it: see the test. */
const tally = new Map(), LIKE = [i => i.pat, i => [i.skip, i.from, i.to], i => i.near, i => i.sides, i => i.skip, () => ''];
function facts(net, tr, p) {
  const S = tr.pat.stops, k = S.findIndex(s => p.members.includes(s)); if (k < 0) return null; const F = tr.pat.full, at = F.indexOf(S[k]), on = new Set(S), a = F.slice(Math.max(0, at - 6), at).map(s => +on.has(s)).join(''), b = F.slice(at + 1, at + 7).map(s => +on.has(s)).join(''), n = S.length - 1;
  return { k, edge: !k || k === n, way: `${k < n ? net.side(tr, k) : `e${net.side(tr, k - 1)}`}|${!k}|${tr.line}`, pat: S.join(), skip: F.length > S.length, from: S[0], to: S[n], near: `${a}|${b}`, sides: `${a.includes('0')}|${b.includes('0')}` };
}
const count = (m, k, n) => { if (!m.has(k)) m.set(k, new Map()); const c = m.get(k); c.set(n, (c.get(n) || 0) + 1); };
function seenAt(net, p) {
  let t = tally.get(p.code); if (t && t.v === store.pfv && t.net === net) return t; t = { v: store.pfv, net, list: [], like: new Map(), twin: new Map(), said: new Map() }; tally.set(p.code, t); const ids = new Set(p.members.flatMap(s => net.stations[s].calls.map(c => c[0])));
  for (const id of ids) { const tr = net.trains[id], n = usualPlatform(`${p.code}|${tr.no}`), i = n && facts(net, tr, p); if (!i) continue; t.list.push({ tr, n, i }); LIKE.forEach((f, j) => count(t.like, `${j}|${i.way}|${f(i)}`, n)); }
  return t;
}
const sum = (c, own) => { const r = [...c || []].map(([n, x]) => [n, n === own ? x - 1 : x]).filter(x => x[1]).sort((a, b) => b[1] - a[1]); return { r, all: r.reduce((a, x) => a + x[1], 0) }; };
/* `blind` leaves out what was seen of this very train, to test the guess. */
export function likely(net, tr, p, blind) {
  const t = seenAt(net, p); if (!blind && t.said.has(tr.no)) return t.said.get(tr.no); const i = facts(net, tr, p); let got = null, two = null; if (!i) return null; const own = blind ? usualPlatform(`${p.code}|${tr.no}`) : null, sure = ({ r, all }, few) => all && ((all >= few && r[0][1] === all) || (all >= 6 && r[0][1] / all >= .9));
  for (let d = 1, asked = 0; d <= 8 && asked < 2 && !got; d++) for (const j of [i.k - d, i.k + d]) {
    const s = tr.pat.stops[j], q = s === undefined ? null : net.stations[s].place, there = q && usualPlatform(`${q.code}|${tr.no}`); if (!there || got) continue; asked++; const key = `${q.code}|${there}|${i.way}`;
    if (!t.twin.has(key)) { const c = new Map(); for (const o of t.list) if (o.i.way === i.way && usualPlatform(`${q.code}|${o.tr.no}`) === there) c.set(o.n, (c.get(o.n) || 0) + 1); t.twin.set(key, c); }
    const x = sum(t.twin.get(key), own); if (sure(x, 2)) got = x.r[0][0];
  }
  for (let j = 0; j < LIKE.length && !got; j++) { const x = sum(t.like.get(`${j}|${i.way}|${LIKE[j](i)}`), own); if (sure(x, i.edge ? 4 : 2)) got = x.r[0][0]; else if (j === 4 && !two && !i.edge && x.all >= 4 && x.r[0][1] / x.all >= .75) got = x.r[0][0]; else if (!two && x.all >= 5 && x.r.length > 1 && (x.r[0][1] + x.r[1][1]) / x.all >= .9) two = [x.r[0][0], x.r[1][0]]; }
  const say = got || (two && !two.some(n => n.includes(',')) ? two.sort((a, b) => parseInt(a) - parseInt(b)).join() : null); if (!blind) t.said.set(tr.no, say); return say;
}
/* Past its time and nobody has reported it: kept in the list, but never called the next, the fastest or due now. */
export const perhaps = (net, l, now) => now - l.dep - net.delay(l.tr, l.day) > 1 && !isLive(net, l.tr, l.day) && !!unseen(net, l, now);
/* ahead: still to come · due: should be here, not reported gone · left */
export function progress(net, l, now) {
  const k = net.key(l.tr, l.day), exp = l.dep + net.delay(l.tr, l.day), r = live.info.get(k); if (net.place(live.known.get(k)?.gone)?.members.includes(l.from) || (r?.type === 'departed' && r.place.members.includes(l.from))) return 'left';
  const run = net.manual.has(k) ? null : live.trains.get(k); if (run?.passed?.has(net.stations[l.from].place.code)) return 'left'; if (l.tr.t.some((_, i) => i > l.a && wentAt(net, l.tr, l.day, i) !== null)) return 'left'; const h = net.held(l.tr, l.day, now); if (h?.j === l.a && now >= l.dep + h.told) return 'due';                 // overdue here, and no report says it came
  if (exp - now >= 0) return 'ahead';
  if (now < l.dep && net.delay(l.tr, l.day) < 0 && !net.manual.has(k)) return 'due';                             // early by forecast only: it may still be here
  if (r && r.delay !== null && r.place.members.includes(l.from) && /upcoming|not-started|at-station/.test(r.type) && exp <= r.at + .5) return 'due';
  const u = unseen(net, l, now); return exp - now > -1 || (u && now < u.until) ? 'due' : 'left';
}
export const ago = (t, now) => now - t < 1 ? 'just now' : `${Math.floor(now - t)} min ago`;
export function liveText(now) {
  if (live.only) return live.only;                                          // a city without live times says what its times are
  if (!store.liveData) return 'Live times are off';
  if (navigator.onLine === false) return live.known.size ? 'Offline, last reports kept' : 'Offline, by timetable';
  if (live.state === 'on' && live.board) return `Live, checked ${ago(live.board.at, now)}`;
  return { off: 'Checking live times', limit: 'By timetable, live is resting', fail: 'By timetable, live did not load', stale: 'By timetable, live is out of date', empty: 'By timetable, no live report here' }[live.state] || 'By timetable';
}
