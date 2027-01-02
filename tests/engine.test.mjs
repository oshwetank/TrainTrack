/* The engine against the real data files. Run: node --test tests/*.test.mjs */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { Net, Outstation, MODE, clock, dowOf, dayOf } from '../js/engine.js';
import { SEEN } from '../js/platforms.js'; import { halts } from '../js/share.js'; import { likely, readBoard, readFar, readTrain, applyBoard, applyTrain, platform, progress, unseen, isLive, live, off, recall, lastKnown, ASK, refreshBoard, readRun, settle, leftAt, wentAt } from '../js/live.js'; import { store } from '../js/store.js';
import { doors, EARLY, HALT } from '../js/views/door.js';
import { useNet, stopsLine, route, trainCard, describe } from '../js/ui.js';
import { split } from '../js/views/trains.js';
import { coachPlan, outbound } from '../js/coaches.js';
import { fare } from '../js/fares.js'; import { planSvg } from '../js/plan.js';
import { shape, area } from '../js/netmap.js';
const J = f => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url)));
const P2 = (n, c) => n.place(c); const fresh = () => new Net(J('data/local.json'), J('data/geo.json')), net = fresh();
const DAY = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 864e5), WED = DAY(2026, 12, 23), SAT = WED + 3, SUN = WED + 4;
const at = (day, h, m = 0) => day * 1440 + h * 60 + m, train = no => net.trains.find(t => t.no === no), P = c => net.place(c);
/* A slow, obviously correct search over (station, time) to check the planner against. */
function brute(from, to, t0) {
  const best = new Map(from.map(s => [s, t0])); let changed = true; const day = dayOf(t0);
  const T = net.trains.filter(t => net.runs(t, day)).map(t => [t, day * 1440]);
  const walk = () => { for (const [s, t] of [...best]) for (const [b, m] of net.walks[s]) if (t + m < (best.get(b) ?? Infinity)) { best.set(b, t + m); changed = true; } };
  while (changed) { changed = false; walk(); for (const [t, base] of T) { let on = false; t.pat.stops.forEach((s, i) => { const x = base + t.t[i]; if (on && x < (best.get(s) ?? Infinity)) { best.set(s, x); changed = true; } if ((best.get(s) ?? Infinity) <= x) on = true; }); } }
  return Math.min(...to.map(s => best.get(s) ?? Infinity));
}

test('data: every train is complete and moves forward in time', () => {
  assert.equal(net.trains.length, 3120);
  for (const t of net.trains) { assert.equal(t.t.length, t.pat.stops.length, t.no); for (let i = 1; i < t.t.length; i++) assert.ok(t.t[i] > t.t[i - 1] && t.t[i] - t.t[i - 1] <= 45, `${t.no} stop ${i}`); }
});
test('data: no train is timed faster than a Mumbai local can go', () => {
  const odd = []; for (const t of net.trains) for (let i = 1; i < t.t.length; i++) { const km = t.pat.km[t.pat.stopAt[i]] - t.pat.km[t.pat.stopAt[i - 1]], v = km / (t.t[i] - t.t[i - 1]) * 60; if (v > 125) odd.push(`${t.no} ${net.stations[t.pat.stops[i]].code} ${v.toFixed(0)}`); }
  assert.ok(odd.length < 25, `${odd.length}: ${odd.slice(0, 8)}`);
});
test('data: stations have a position, a name and a Marathi name', () => { for (const s of net.stations) { assert.ok(s.lat > 18.6 && s.lat < 20.1 && s.lon > 72.6 && s.lon < 73.6, s.code); assert.ok(s.name && s.mr, s.code); } });
test('Sunday, Saturday and holiday rules', () => {
  const n = d => net.trains.filter(t => net.runs(t, d)).length; assert.equal(n(WED), 3120); assert.ok(n(SUN) < n(SAT) && n(SAT) <= n(WED));
  const h = fresh(); h.holiday = d => d === WED; const t = h.trains.find(x => x.fl & MODE.NOHOL), s = h.trains.find(x => x.fl & MODE.NOSUN && !(x.fl & MODE.NOHOL));
  assert.equal(h.runs(t, WED), false); assert.equal(h.runs(t, WED + 1), true); assert.equal(h.runs(s, WED), true); assert.equal(h.runs(s, SUN), false);
});
test('AC trains that lose their AC coaches at weekends', () => { const t = net.trains.find(x => x.fl & MODE.WEEKEND_NONAC && x.fl & MODE.AC); assert.equal(net.isAC(t, WED), true); assert.equal(net.isAC(t, SAT), false); });
test('Western Railway changes of 1 September 2026', () => { const c = P('CCG'), d = net.departures(c.members, at(WED, 18, 22), at(WED, 18, 23)).find(l => net.stations[l.tr.pat.stops.at(-1)].code === 'VR'); assert.ok(d && !d.tr.pat.ord.has(P('BVI').i) && d.tr.pat.ord.has(P('DIC').i)); });
test('departures are sorted, in range, and go to the destination', () => { const L = net.departures(P('BVI').members, at(WED, 8), at(WED, 9), P('CCG').members); assert.ok(L.length > 20); L.forEach((l, i) => { assert.ok(l.arr > l.dep && l.dep >= at(WED, 8) && l.dep < at(WED, 9)); if (i) assert.ok(l.dep >= L[i - 1].dep); assert.equal(l.to, P('CCG').i); }); });
test('trains that run past midnight belong to the evening before', () => { const L = net.departures(P('BVI').members, at(WED + 1, 0), at(WED + 1, 1, 30)); assert.ok(L.some(l => l.day === WED) && L.some(l => l.day === WED + 1)); });
test('position: starts at 0, never goes back, ends at the end, matches the clock at stops', () => {
  for (const t of net.trains.filter((_, i) => i % 97 === 0)) { let last = -1; const b = WED * 1440; for (let m = t.t[0]; m < t.t.at(-1); m += .5) { const w = net.where(t, WED, b + m); assert.ok(w.km >= last - 1e-9, t.no); last = w.km; }
    t.t.forEach((m, k) => { if (k && k < t.t.length - 1) assert.equal(net.where(t, WED, b + m - .1).at, k); }); assert.equal(net.where(t, WED, b + t.t.at(-1)).state, 'ended'); assert.equal(net.where(t, WED, b + t.t[0] - 1).state, 'before'); }
});
test('GPS: a point on the track gives back the right place and time', () => { const t = train('94016'); for (const m of [20, 41, 60, 85]) { const w = net.where(t, WED, WED * 1440 + t.t[0] + m), [a, b] = net.pointAt(t.pat, w.km), s = net.snap(t.pat, a, b); assert.ok(s.off < 5 && Math.abs(s.km - w.km) < .15, `${s.off} ${s.km} ${w.km}`); if (w.state === 'moving') assert.ok(Math.abs(net.timeAtKm(t, s.km) - t.t[0] - m) < 1); } });
test('a live delay moves the train and its countdown', () => { const n = fresh(), t = n.trains.find(x => x.no === '94016'), T = WED * 1440 + t.t[0] + 40, a = n.where(t, WED, T).km; n.delays.set(n.key(t, WED), 6); assert.equal(n.where(t, WED, T + 6).km, a); });
test('live: reads a real live board and matches the right trains', () => {
  const n = fresh(), rows = readBoard(J('tests/fixtures/board-ADH.json')), D = DAY(2026, 11, 29); off(n); assert.ok(rows.length > 50); assert.ok(applyBoard(n, rows, 0, 'ADH') >= 105);
  const t = n.trains.find(x => x.no === '90867'); assert.equal(n.delays.get(n.key(t, D)), 6); assert.deepEqual(readBoard({}), []); assert.deepEqual(readBoard(null), []);
});
test('live: Borivali board of 23 December, matched by number or by start, end and time', () => {
  const n = fresh(), now = at(WED, 21, 3), rows = readBoard(J('tests/fixtures/board-BVI.json')); off(n); const m = applyBoard(n, rows, now, 'BVI'); assert.ok(rows.length >= 120 && m >= rows.length - 6, `${m} of ${rows.length}`);
  for (const [k, r] of live.info) { const [id] = k.split('|'), t = n.trains[id], i = t.pat.stops.findIndex(s => P('BVI').members.includes(s)), d = Math.abs(t.t[i] % 1440 - r.sched); assert.ok(Math.min(d, 1440 - d) <= 3, r.no); assert.ok(P(r.src === 'EPR' ? 'PBHD' : r.src).members.includes(t.pat.stops[0]), r.no); }
  assert.equal(new Set([...live.info.keys()]).size, m, 'no train is matched twice');
  const t = n.trains.find(x => x.no === '90892'), k = t.pat.ord.get(P('BVI').i); assert.deepEqual(platform(n, t, WED, P('BVI').i), { n: '5', now: true }); assert.ok(n.delay(t, WED) >= 42);
  // a train 42 minutes late is still to come, not gone
  const { left, ahead } = split(n, n.departures(P('BVI').members, now - 180, now + 60, P('CCG').members), now); assert.ok(ahead.some(x => x.l.tr === t) && !left.some(x => x.l.tr === t)); assert.ok(left.length); for (let i = 1; i < ahead.length; i++) assert.ok(ahead[i].exp >= ahead[i - 1].exp); assert.ok(k >= 0);
  // reported "upcoming" when checked, so it cannot have left before that
  for (const x of ahead) if (progress(n, x.l, now) === 'due') assert.ok(x.exp <= now);
});
/* 24 December 2026, 10:52 at Borivali. The 10:36 fast to Churchgate was still boarding on platform 4.
   The board left it out, and its own report said "10 minutes early". The app hid it. */
test('live: a train the board leaves out stays in the list while others are late', () => {
  const n = fresh(), THU = DAY(2026, 12, 24), now = at(THU, 10, 52), j = J('tests/fixtures/board-BVI-gaps.json'), rows = readBoard(j), t = n.trains.find(x => x.no === '90358'), B = P('BVI').members; off(n); useNet(n);
  assert.ok(!rows.some(r => r.no === '90358')); applyBoard(n, rows, now, 'BVI', readFar(j));
  const l = n.departures(n.place('BVI').members, now - 60, now + 60, n.place('CCG').members).find(x => x.tr === t), u = unseen(n, l, now); assert.equal(clock(l.dep), '10:36'); assert.ok(u.usual >= 11 && u.usual <= 17, `others are ${u.usual} late`);
  const { ahead, left } = split(n, n.departures(n.place('BVI').members, now - 180, now + 60, n.place('CCG').members), now); assert.ok(ahead.some(x => x.l === ahead.find(y => y.l.tr === t)?.l && x.l.tr === t)); assert.ok(!left.some(x => x.l.tr === t));
  const h = trainCard(l, now, { state: progress(n, l, now) }).html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); assert.match(h, /Borivali → to Churchgate/); assert.match(h, /not seen yet/); assert.match(h, /may still be coming/); assert.ok(!/90358/.test(h)); assert.ok(!isLive(n, t, THU), 'never shown as live');
  assert.equal(progress(n, l, at(THU, 11, 5)), 'left', 'but not for ever');
  // reported gone here: gone, even after the board stops listing it
  const g = [...live.gone.keys()].map(k => k.split('|')).find(([id]) => n.trains[id].no === '90362'); assert.ok(g); applyBoard(n, rows.filter(r => r.no !== '90362'), now, 'BVI'); const x = n.departures(n.place('BVI').members, now - 60, now, n.place('CCG').members).find(y => y.tr.no === '90362'); assert.equal(progress(n, x, now), 'left'); assert.ok(B.length); off(n);
});
test('live: a local reported 10 minutes early is not believed', () => {
  const n = fresh(), THU = DAY(2026, 12, 24), now = at(THU, 10, 52), t = n.trains.find(x => x.no === '90358'), g = readTrain(n, t, THU, J('tests/fixtures/train-90358-early.json'), now); off(n);
  assert.equal(g.delay, null); assert.equal(g.odd, true); assert.equal(g.seen, null); assert.equal(g.platforms.get('BVI'), '4'); applyTrain(n, t, THU, g, now); assert.equal(n.delay(t, THU), 0); assert.ok(!isLive(n, t, THU)); assert.deepEqual(platform(n, t, THU, P('BVI').i), { n: '4', now: true }); off(n);
});
/* 28 December 2026: the 14:45 Churchgate to Virar came to Mumbai Central, platform 3, at 14:42 and left. The app said it was still coming. */
test('live: a train that really runs early is shown early, and gone as soon as it has left', () => {
  const n = fresh(), D = DAY(2026, 12, 28), t = n.trains.find(x => x.no === '90541' && n.runs(x, D)), json = J('tests/fixtures/train-90541-early.json'), l = n.departures(P('MMCT').members, at(D, 14), at(D, 15), P('VR').members).find(x => x.tr === t); off(n); useNet(n); assert.equal(l.dep, at(D, 14, 45));
  // before it came: the report of 14:40, from the station before
  const before = structuredClone(json), R = before.data.route, m = R.findIndex(r => r.stationCode === 'MMCT'); R.slice(m).forEach(r => { r.provenance = 'predicted'; r.status = 'upcoming'; });
  const g = readTrain(n, t, D, before, at(D, 14, 40)); assert.equal(g.delay, -3); assert.ok(!g.passed.has('MMCT') && g.passed.has('GTR')); applyTrain(n, t, D, g, at(D, 14, 40)); assert.equal(l.dep + n.delay(t, D), at(D, 14, 42)); assert.equal(progress(n, l, at(D, 14, 41)), 'ahead'); assert.equal(progress(n, l, at(D, 14, 44)), 'due', 'a forecast alone does not take it away before its time'); assert.match(trainCard(l, at(D, 14, 41), { state: 'ahead' }).html, /3 min early/);
  const h = readTrain(n, t, D, json, at(D, 14, 43)); assert.equal(h.seen.name, 'Mumbai Central'); applyTrain(n, t, D, h, at(D, 14, 43)); assert.equal(progress(n, l, at(D, 14, 43)), 'left'); assert.match(trainCard(l, at(D, 14, 44), { state: 'left' }).html.replace(/<[^>]+>/g, ''), /Left 3 min early/); assert.equal(platform(n, t, D, l.from).n, '3');
  assert.equal(progress(n, n.departures(P('DDR').members, at(D, 14), at(D, 15, 5), P('VR').members).find(x => x.tr === t), at(D, 14, 43)), 'ahead', 'still to come at Dadar'); off(n);
});
test('live: boards may say a few minutes early, but not at a train\'s first station', () => {
  const n = fresh(), D = DAY(2026, 12, 24), now = at(D, 10, 52), rows = v => readBoard(J('tests/fixtures/board-BVI-gaps.json')).map(r => ({ ...r })).map(r => ({ ...r, delay: v })); off(n); applyBoard(n, rows(-3), now, 'BVI'); let first = 0, on = 0;
  for (const [k, r] of live.info) { const tr = n.trains[+k.split('|')[0]], start = P('BVI').members.includes(tr.pat.stops[0]); start ? first++ : on++; assert.equal(r.delay, start ? 0 : -3); } assert.ok(first > 5 && on > 5); off(n);
});
/* 28 December 2026: at Mumbai Central every card said "Platform ?" because its live board did not load. */
test('platforms: known without a live board at nearly every station, and from the fast or slow side', () => {
  const n = fresh(), D = DAY(2026, 12, 28); off(n); let all = 0, got = 0; const none = [], at0 = (c, side, skips) => { const s = P(c).members.map(m => n.stations[m]).find(x => x.calls.length), S = new Map(); for (const [id, k] of s.calls) { const t = n.trains[id]; if (k && k < t.pat.stops.length - 1 && n.side(t, k) === side && (t.pat.full.length > t.pat.stops.length) === skips) { const v = platform(n, t, D, t.pat.stops[k])?.n; S.set(v, (S.get(v) || 0) + 1); } } const [v, m] = [...S].sort((x, y) => y[1] - x[1])[0]; assert.ok(m > .95 * [...S.values()].reduce((x, y) => x + y), 'nearly all on one platform'); return v; };
  for (const s of n.stations) { let a = 0, g = 0; for (const [id, k] of s.calls) { const t = n.trains[id]; if (k && k < t.pat.stops.length - 1) { a++; const p = platform(n, t, D, t.pat.stops[k]); if (p) { g++; assert.equal(p.now, false, 'never as live'); } } } all += a; got += g; if (a > 20 && !g) none.push(s.code); }
  assert.ok(got / all > .88, `${got} of ${all}`); assert.ok(none.length < 9, none.join());
  assert.deepEqual(['0d', '0u'].flatMap(w => [false, true].map(f => at0('MMCT', w, f))), ['1', '3', '2', '4']);
});
/* Each train's own sightings are hidden and the guess is asked: it must be right nearly always, or not be made. */
test('platforms: a likely platform is right at least 95 times in 100, and says two when it is not sure', () => {
  const n = fresh(), by = new Map(n.trains.map(t => [t.no, t])); off(n); let all = 0, one = 0, ok = 0, two = 0, ok2 = 0;
  for (const [c, m] of Object.entries(SEEN)) for (const [pf, l] of Object.entries(m)) for (const no of l.split(' ')) { const t = by.get(no), q = n.place(c); if (!t || !q || !t.pat.stops.some(s => q.members.includes(s))) continue; all++; const x = likely(n, t, q, true); if (!x) continue; const hit = x.split(',').some(v => pf.split(',').includes(v)); if (x.includes(',') && !pf.includes(',')) { two++; ok2 += hit; } else { one++; ok += hit; } }
  assert.ok(all > 3500 && one / all > .7, `${one} of ${all}`); assert.ok(ok / one > .95, `right ${ok} of ${one}`); assert.ok(ok2 / two > .88, `one of two ${ok2} of ${two}`);
});
test('share: where a train is, by the stations it stops at', () => {
  const S = [{ n: 'A', arr: 0, dep: 5 }, { n: 'B', arr: 60, dep: 65, real: 74 }, { n: 'C', arr: 100, dep: 102, pf: '3' }, { n: 'D', arr: 200, dep: 200 }], h = halts(S, { state: 'moving', i: 1 }, 10, 90);
  assert.deepEqual([h.pos, h.last.t, h.last.ago, h.next.t, h.next.in, h.next.stay, h.next.end], ['Between B and C', 74, 16, 110, 20, 2, false]); const k = halts(S, { state: 'dwell', i: 2 }, 10, 111); assert.deepEqual([k.pos, k.last.t, k.next.n, k.next.end], ['At C now', 112, 'D', true]); assert.deepEqual(halts(S, { state: 'ended', i: 3 }, 0, 300), {}); assert.equal(halts(S, { state: 'moving', i: 1 }, 10, 130).next.in, 0, 'overdue is due now, never in the past');
});
test('live: stations the live source calls something else are still found', async () => {
  const w = fs.readFileSync(new URL('../proxy/worker.js', import.meta.url), 'utf8'), n = fresh(), asked = []; off(n);
  for (const [ours, theirs] of Object.entries(ASK)) { assert.ok(P(ours), ours); assert.match(w, new RegExp(`'${theirs}'`)); }
  for (const s of n.stations) if (s.calls.length && n.lines[s.line ?? 0] && /^[A-Z]{2,5}$/.test(s.code)) assert.match(w, new RegExp(`'${ASK[s.code] || s.code}'`), s.code);
  const f = globalThis.fetch, d = globalThis.document; globalThis.document = { hidden: false }; globalThis.fetch = async u => { asked.push(String(u)); return new Response('{"data":{"trains":[]}}'); };
  try { store.liveData = true; live.next = 0; live.want = ''; await refreshBoard(n, ['SION'], at(DAY(2026, 12, 28), 15)); } finally { globalThis.fetch = f; globalThis.document = d; off(n); }
  assert.match(asked[0], /stations\/SIN\/live/);
});
test('live: outstation trains and unknown locals on the board are kept, with platform and delay', () => {
  const n = fresh(), now = at(DAY(2026, 12, 24), 10, 52), j = J('tests/fixtures/board-BVI-gaps.json'), far = readFar(j); off(n); applyBoard(n, readBoard(j), now, 'BVI', far); assert.equal(far.length, 12);
  const pf = new Set(live.far.map(r => r.platform)); for (const p of ['7', '8', '9', '10']) assert.ok(pf.has(p), `platform ${p}`);
  const s = live.far.find(r => r.no === '12479'); assert.equal(clock(s.dep), '10:45'); assert.equal(clock(s.exp), '11:54'); const e = live.extra.find(r => r.no === '90412'); assert.deepEqual([e.from, e.to, clock(e.dep)], ['Borivali', 'Churchgate', '11:47']); assert.deepEqual(readFar({}), []); off(n); assert.equal(live.far.length + live.extra.length, 0);
});
test('stops are said the way people say them', () => {
  useNet(net); const t = train('90358'), say = stopsLine(t); assert.match(say, /^All stops to Andheri, then Bandra, Dadar, then every stop from Mumbai Central\. Skips Ram Mandir$/); assert.match(route(t), /^Borivali .*Churchgate$/);
  for (const x of net.trains) for (const [a, b] of [[0, x.t.length - 1], [x.t.length >> 1, x.t.length - 1], [0, 1]]) if (b > a) { const w = stopsLine(x, a, b); assert.ok(w && !/undefined|, then $|^, /.test(w), `${x.no}: ${w}`); }
});
test('live: one train says where it was last seen, and a different train with its number is refused', () => {
  const n = fresh(), now = at(WED, 21, 3), t = n.trains.find(x => x.no === '90892'), j = J('tests/fixtures/train-90892.json'), g = readTrain(n, t, WED, j, now); off(n);
  assert.equal(g.seen.name, 'Virar'); assert.equal(g.seen.left, true); assert.equal(clock(g.seen.at), '8:15'); assert.equal(g.platforms.get('BVI'), '5'); applyTrain(n, t, WED, g, now); assert.ok(n.delay(t, WED) - g.delay <= 1 && n.delay(t, WED) >= g.delay, 'at least as late as reported');
  assert.equal(readTrain(n, n.trains.find(x => x.no === '94016'), WED, j, now), null); assert.equal(readTrain(n, t, WED + 1, j, now), null); assert.equal(readTrain(n, t, WED, null, now), null);
  n.manual.set(n.key(t, WED), 9); assert.equal(n.delay(t, WED), 9, 'GPS or the rider wins'); off(n);
});
test('coaches: AC layout as published, first coach at the city end, front of the train is right', () => {
  const ac = net.trains.find(t => net.lines[t.line].id === 'W' && net.isAC(t, WED) && !net.isLadies(t, WED) && !(t.fl & 32)), k = coachPlan(net, ac, WED); assert.equal(k.n, 12); assert.deepEqual(k.at, { 1: 'L', 2: 'S', 4: 'D', 7: 'D', 11: 'S', 12: 'L' });
  assert.equal(outbound(net, train('90892')), false); assert.equal(outbound(net, net.departures(P('CCG').members, at(WED, 9), at(WED, 10))[0].tr), true);
  for (const t of net.trains) { const p = coachPlan(net, t, WED); assert.ok(p.note && Object.keys(p.at).every(c => c >= 1 && c <= p.n)); }
});
test('planner: legs join up and never leave too little time', () => {
  for (const [a, b, h] of [['KYN', 'ADH', 9], ['VSH', 'M3-10', 9], ['URAN', 'BVI', 10], ['VR', 'PNVL', 8], ['TNA', 'CCG', 18], ['M1-1', 'NM1-11', 11], ['KHPI', 'DRD', 6]]) {
    const L = net.plan(P(a), P(b), at(WED, h)); assert.ok(L.length, `${a}-${b}`);
    for (const j of L) { assert.ok(P(a).members.includes(j.legs[0].from) && P(b).members.includes(j.legs.at(-1).to)); assert.ok(j.dep >= at(WED, h)); j.legs.forEach((l, i) => { const p = j.legs[i - 1]; assert.ok(l.arr > l.dep); if (p) { assert.equal(l.from, p.to); assert.ok(l.dep - p.arr >= (l.type === 'walk' || p.type === 'walk' ? 0 : 3) - 1e-6, `${a}-${b} gap ${l.dep - p.arr}`); } }); }
  }
});
test('planner: close to the best possible arrival', () => {
  for (const [a, b, h] of [['TNA', 'CCG', 8], ['VR', 'KYN', 17], ['MIRA', 'NEU', 19], ['CSMT', 'BVI', 12], ['PNVL', 'BVI', 7]]) { const ideal = brute(P(a).members, P(b).members, at(WED, h)), got = Math.min(...net.plan(P(a), P(b), at(WED, h)).map(j => j.arr)); assert.ok(got - ideal <= 25, `${a}-${b}: ${clock(got)} against ${clock(ideal)}`); }
});
test('planner: answers for every kind of pair, quickly', () => { let worst = 0, none = []; const Q = net.places.filter((_, i) => i % 9 === 0); for (const a of Q) for (const b of Q) if (a !== b) { const t = performance.now(), r = net.plan(a, b, at(WED, 10)); worst = Math.max(worst, performance.now() - t); if (!r.length) none.push(`${a.code}-${b.code}`); } assert.ok(none.length < Q.length, `no way: ${none.slice(0, 12)} (${none.length})`); assert.ok(worst < 400, `${worst} ms`); });
test('metro: the last train of the night is offered, never one after it, also past midnight', () => {
  const G = P('GC'), B = P('BVI'), A = net.metro.flat().find(d => net.lines[d.line].id === 'M1' && d.dir === 1), first = m => net.plan(G, B, at(WED, 23, m), 4).filter(j => j.rides[0].type === 'metro');
  for (const m of [36, 40, 44, 47, 49]) { const j = first(m)[0]; assert.ok(j, `23:${m}`); assert.ok(j.dep >= at(WED, 23, m) && j.dep <= at(WED, 23, 50), `23:${m} leaves ${j.dep - at(WED, 23)}`); assert.equal(net.stations[j.rides[1].from].name, 'Andheri'); } assert.equal(first(49)[0].dep, at(WED, 23, 50)); assert.equal(first(49)[0].rides[0].last, at(WED, 23, 50)); assert.equal(first(51).filter(j => j.dep < at(WED + 1, 5)).length, 0);
  const i = A.full.findIndex(s => net.stations[s].name === 'Andheri'), pass = at(WED, 23, 50) + A.cum[i]; assert.ok(pass > (WED + 1) * 1440); assert.equal(net.sail(A, i, pass - 2), pass); assert.ok(net.sail(A, i, pass + 1) >= at(WED + 1, 5, 30)); assert.equal(net.metroAt(A.line, 1, pass - 2, A.full[i]).open, true); assert.equal(net.metroAt(A.line, 1, pass + 1, A.full[i]).open, false);
  for (const d of net.metro.flat()) if (!d.times) for (let r = at(WED, 0); r < at(WED + 1, 3); r += 3) for (const k of [0, d.full.length - 2]) { const x = net.sail(d, k, r); if (x < Infinity) { const m = ((x - d.cum[k]) % 1440 + 1440) % 1440; assert.ok(x >= r && m >= d.first - .01 && m <= d.last + .01, `${net.lines[d.line].id} ${r - WED * 1440} ${m}`); } }
});
test('metro: closed at night, opens in the morning', () => { const l = net.lines.findIndex(x => x.id === 'M3'); assert.equal(net.metroAt(l, 0, at(WED, 3)).open, false); assert.equal(net.metroAt(l, 0, at(WED, 9)).open, true); const j = net.plan(P('M3-1'), P('M3-10'), at(WED, 3))[0]; assert.ok(j.dep >= at(WED, 5, 55)); });
test('station names used by several lines are one place', () => { assert.deepEqual(P('DR'), P('DDR')); assert.equal(P('DDR').lines.length, 3); });
test('outstation: overnight trains, running days, positions', () => { const o = new Outstation(J('data/outstation.json')), t = o.byNo.get('12951'); assert.equal(t.from, 'Mumbai Central'); assert.ok(t.stops.at(-1).arr > 1440); assert.equal(o.at(t, WED, WED * 1440 + t.stops[0].dep + 60).state, 'moving'); for (const x of o.trains) for (let i = 1; i < x.stops.length; i++) assert.ok(x.stops[i].arr >= x.stops[i - 1].dep, x.no); assert.ok(o.calling(['MMCT'], WED).some(c => c.t.no === '12951')); });
test('weekday arithmetic', () => { assert.equal(dowOf(WED), 3); assert.equal(dowOf(SUN), 0); });
/* 6.0.0: changes, lateness, boats, fares, plans */
const full = () => { const a = J('data/local.json'); return new Net(a, J('data/geo.json'), J('data/ferry.json')); };
test('ways: Lower Parel to Ghansoli offers different change stations, soonest at the top or near it', () => { const n = full(), W = n.ways(n.place('PL'), n.place('GNSL'), at(WED, 21, 3)); assert.ok(W.length >= 2); const via = W.map(j => j.rides.slice(1).map(l => l.from).join()); assert.equal(new Set(via).size, via.length); for (const j of W) for (let i = 1; i < j.rides.length; i++) assert.ok(j.rides[i].dep >= j.rides[i - 1].arr); });
test('ways follow real delays, not only the timetable', () => { const n = full(), a = n.place('PL'), b = n.place('GNSL'), t = at(WED, 21, 3), j = n.ways(a, b, t)[0], l = j.rides[1]; assert.equal(l.type, 'train'); const first = j.rides[0]; n.delays.set(n.key(first.tr, first.day), 40); const k = n.ways(a, b, t)[0]; for (let i = 1; i < k.rides.length; i++) assert.ok(n.leaves(k.rides[i]) >= n.reaches(k.rides[i - 1]), 'boards a train that has gone'); assert.ok(k.rides[0].tr !== first.tr || n.reaches(k.rides[0]) >= first.arr + 40); });
test('boats: real sailings, none in the night, links to the railway', () => { const n = full(), j = n.plan(n.place('CCG'), n.place('F-MDW'), at(WED, 9))[0]; assert.ok(j.rides.some(l => l.type !== 'train' && n.lines[l.line].mode === 'ferry')); const k = n.plan(n.place('CCG'), n.place('F-MDW'), at(WED, 23))[0]; assert.ok(!k || dayOf(k.dep) > WED || dayOf(k.arr) > WED); for (const l of n.lines.filter(l => l.mode === 'ferry')) assert.ok(l.fare && l.freq, l.id); });
test('fares: the published amounts', () => { const n = full(), f = (a, b) => fare(n, [n.departures(n.place(a).members, at(WED, 8), at(WED, 12), n.place(b).members)[0]]).rail; assert.deepEqual(f('BVI', 'CCG').second, [15, 15]); assert.ok(f('PNVL', 'CSMT').second[0] <= 20 && f('PNVL', 'CSMT').second[1] >= 20); assert.ok(f('PNVL', 'VSH').second[1] >= 15); });
test('plans and buses point only at real stations', () => { const n = full(), codes = new Set(n.stations.map(s => s.code)), pl = J('data/plans.json').st; assert.ok(Object.keys(pl).length > 115); for (const [c, p] of Object.entries(pl)) { assert.ok(codes.has(c), c); assert.ok(p.p.length, c); const svg = planSvg(n, n.place(c), p, ''); assert.doesNotMatch(svg, /NaN|undefined|Infinity/, c); } const B = J('data/buses.json').r; assert.ok(B.length > 400); for (const r of B) for (const c of r[4].split(' ')) assert.ok(codes.has(c), c); });
test('platform numbers do not cover each other on any plan', () => { const n = full(), bad = []; for (const [c, p] of Object.entries(J('data/plans.json').st)) { const at = [...planSvg(n, n.place(c), p, '').matchAll(/class="hit" x="([\d.-]+)" y="([\d.-]+)"/g)].map(m => [+m[1], +m[2]]); if (at.some((a, i) => at.some((b, j) => j > i && Math.abs(a[0] - b[0]) < 21 && Math.abs(a[1] - b[1]) < 19))) bad.push(c); } assert.deepEqual(bad, []); });

test('a faster way with a change: Prabhadevi to Borivali by a fast train from Dadar', () => {
  const day = Date.UTC(2026, 11, 23) / 864e5; let some = 0;
  for (const m of [500, 640, 800, 1000, 1100]) { const at = day * 1440 + m, L = net.relay(net.place('PBHD'), net.place('BVI'), at); some += L.length;
    for (const j of L) { assert.equal(j.rides.length, 2); const [x, y] = j.rides; assert.equal(x.to, y.from); assert.ok(net.reaches(x) + 3 <= net.leaves(y)); assert.ok(net.leaves(x) >= at); const direct = net.departures(net.place('PBHD').members, j.dep, j.dep + 240, net.place('BVI').members).map(l => net.reaches(l)); assert.ok(direct.every(t => t >= j.arr + 3)); } } assert.ok(some > 10);
});
test('trains new since 1 September 2026 have no made-up number', () => {
  const L = net.trains.filter(t => !/^\d/.test(t.no) && t.no.startsWith('W')); assert.equal(L.length, 5); for (const t of L) assert.ok(net.notes[t.no] !== undefined || t.no === 'W2142');
});
/* 6.3.0: lateness that is remembered, and the whole trip */
test('late: what was heard is remembered, said as old, and never called live', () => {
  const kept = {}; globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: k => { delete kept[k]; } };
  try {
    const n = full(), now = at(WED, 21, 3), t = n.trains.find(x => x.no === '90892'); off(n); useNet(n); applyBoard(n, readBoard(J('tests/fixtures/board-BVI.json')), now, 'BVI'); assert.ok(isLive(n, t, WED)); assert.equal(lastKnown(n, t, WED), null); const mins = n.delay(t, WED);
    const m = full(); live.info.clear(); live.known.clear(); live.old.clear(); live.board = null; recall(m, now + 20); const t2 = m.trains[t.id]; assert.equal(m.delay(t2, WED), mins, 'the app counts on with the last lateness'); assert.ok(!isLive(m, t2, WED)); assert.equal(lastKnown(m, t2, WED).at, now);
    live.known.clear(); live.old.clear(); m.delays.clear(); recall(m, at(WED + 1, 9)); assert.equal(m.delay(t2, WED), 0, 'yesterday’s lateness is not used');
    kept['traintrack2-late'] = '{"v":"x","m":[["zz",1,2]]}'; assert.doesNotThrow(() => recall(m, now)); kept['traintrack2-late'] = '{bad'; assert.doesNotThrow(() => recall(m, now)); off(m);
  } finally { delete globalThis.localStorage; }
});
test('whole trip: Mumbai station to an outstation train, always with time in hand', () => {
  const n = full(), o = new Outstation(J('data/outstation.json')), from = at(WED, 16, 10), a = n.place('BVI'), L = doors(n, o, { a, b: null, A: [], B: ['New Delhi', 'Hazrat Nizamuddin'], from, until: from + 1440 }); assert.ok(L.length > 5);
  for (const c of L.slice(0, 12)) { assert.ok(c.leave >= from && c.arr > c.dep); if (c.hub === a) continue; const w = n.lastWay(a, c.hub, c.dep - (c.i ? HALT : EARLY)); if (w) { assert.ok(w.arr <= c.dep - (c.i ? HALT : EARLY), c.t.no); assert.ok(w.dep >= from - 240); } }
  const k = n.lastWay(n.place('BVI'), n.place('LTT'), at(WED, 21)); assert.equal(k.legs.at(-1).type, 'walk', 'Lokmanya Tilak Terminus is reached on foot or by auto'); assert.ok(n.lastWay(n.place('CCG'), n.place('CSMT'), at(WED, 8)).arr <= at(WED, 8));
  const back = doors(n, o, { a: null, b: a, A: ['Pune Jn'], B: [], from, until: from + 1440 }); assert.ok(back.length); for (const c of back) assert.ok(c.reach > c.arr);
});

test('other cities: every station is on a line and reachable, and trips, fares and the map hold together', () => {
  for (const id of ['delhi', 'bengaluru']) {
    const p = J(`data/city/${id}.json`), n = new Net(p, p); n.city = p; assert.equal(new Set(p.st.map(s => s[0])).size, p.st.length); assert.ok(p.st.every(s => s[0].startsWith(`${p.code}-`)));
    for (const l of n.lines) { const b = l.br[0], q = l.freq; assert.equal(q.run.length, b.length - 1, l.name); assert.ok(q.run.every(m => m > .5 && m < 9), l.name); assert.ok(q.peak <= q.off && q.off <= 15 && [...q.first, ...q.last].every(t => t > 240 && t < 1440), l.name); assert.ok(l.tip, l.name); }
    assert.ok(n.stations.every(s => s.lines.length)); const seen = new Set([0]), go = [0]; while (go.length) { const s = go.pop(); for (const x of [...n.walks[s].map(w => w[0]), ...n.stations[s].lines.flatMap(l => n.lines[l].br[0])]) if (!seen.has(x)) { seen.add(x); go.push(x); } } assert.equal(seen.size, n.stations.length, 'all joined up');
    for (const c of [...p.pop, ...p.tries.flat(), ...Object.values(p.hubs)]) assert.ok(n.place(c), c);
    for (const [a, b] of p.tries) { const j = n.plan(n.place(a), n.place(b), at(WED, 9), 3); assert.ok(j.length, `${a} ${b}`); assert.ok(j[0].arr - j[0].dep < 110); const f = fare(n, j[0].rides); assert.ok(f.total === null || (f.total[0] >= 10 && f.total[0] <= 90)); }
  }
  const p = J('data/city/delhi.json'), n = new Net(p, p), f = x => n.places.find(q => q.name === x); n.city = p; const j = n.plan(f('Pari Chowk'), f('Rajiv Chowk'), at(WED, 9), 1)[0], c = fare(n, j.rides); assert.deepEqual(c.parts.map(x => [x.name, x.price]), [['Blue Line', [43, 43]], ['Aqua Line', null]]);
  // the order of the new Magenta stations, the last stop of the Airport line, and the Pink ring
  const names = id => n.lines.find(l => l.id === id).br[0].map(s => n.stations[s].name), G = (a, b, t, k = 2) => n.plan(f(a), f(b), t, k); assert.deepEqual(names('MN').slice(2, 7), ['Uttari Pitampura - Prashant Vihar', 'Haiderpur Village', 'Haiderpur Badli Mor', 'Bhalaswa', 'Majlis Park']); assert.equal(names('AX').at(-1), 'Yashobhoomi Dwarka Sector 25');
  const R = n.metro.flat().filter(d => d.ring); assert.equal(R.length, 2); assert.equal(new Set(names('PK')).size, 42); for (const [a, b] of [['Burari', 'Azadpur'], ['Yamuna Vihar', 'Anand Vihar'], ['Majlis Park', 'Maujpur - Babarpur']]) { const j = G(a, b, at(WED, 9))[0]; assert.equal(j.rides.length, 1, a); assert.ok(j.arr - j.dep < 40, a); } assert.equal(G('Khajuri Khas', 'Shiv Vihar', at(WED, 9))[0].rides.length, 2);
  // two services on one track come twice as often as either; short runs count for the middle of a line only
  const every = (a, b, t) => G(a, b, t, 1)[0].rides[0].every; assert.ok(every('Rajiv Chowk', 'Yamuna Bank', at(WED, 14)) <= 3.5); assert.ok(every('Rajiv Chowk', 'Vaishali', at(WED, 14)) >= 5.5); assert.ok(every('Rajiv Chowk', 'Hauz Khas', at(WED, 14)) <= 3); assert.ok(every('Rajiv Chowk', 'Sikanderpur', at(WED, 14)) >= 5); assert.equal(n.toward(n.lines.findIndex(l => l.id === 'BN'), 0, 25, 27).length, 2);
  // Sundays: the newer lines open later, and tickets cost less
  const sun = WED + 4; assert.equal(new Date(sun * 864e5).getUTCDay(), 0); const pk = n.lines.findIndex(l => l.id === 'PK'); assert.equal(n.metroAt(pk, 0, at(WED, 6, 30)).open, true); assert.equal(n.metroAt(pk, 0, at(sun, 6, 30)).open, false); assert.equal(n.metroAt(pk, 0, at(sun, 7, 5)).open, true);
  const pay = t => fare(n, G('Rajiv Chowk', 'Hauz Khas', t, 1)[0].rides).total[0]; assert.equal(pay(at(WED, 12)), 32); assert.equal(pay(at(sun, 12)), 21); for (const c of Object.values(p.also)) assert.ok(n.place(c), c);
  // never a ride to a stop its train does not reach, and never before the first or after the last
  for (const d of n.metro.flat().filter(x => x.runs)) for (const r of d.runs) { assert.ok(r.a < r.b && r.b < d.full.length); for (let i = 1; i < r.t.length; i++) assert.ok(r.t[i] >= r.t[i - 1]); }
  const M = shape(n); assert.equal(M.S.length, n.stations.length); assert.ok(M.S.every(o => o.x > 0 && o.x < M.W && o.y > 0 && o.y < M.H && M.side[o.s])); assert.ok(area(n).every(Number.isInteger));
});
test('all of India joins the trains already here, and a city’s own stations stand for the big ones', () => {
  const o = new Outstation(J('data/outstation.json')), before = o.trains.length, x = o.byNo.get('12951'), names = x.stops.map(s => s.n); o.add(J('data/india.json')); assert.ok(o.trains.length > before + 8000); assert.deepEqual(o.byNo.get('12951').stops.map(s => s.n), names); assert.equal(o.byNo.size, o.trains.length); assert.equal(new Set(o.names.map(k => k[0])).size, o.names.length);
  for (const t of o.trains) { assert.ok(t.stops.length > 1 && t.stops.every((s, i) => s.n && s.dep >= s.arr && (!i || s.arr >= t.stops[i - 1].dep)), t.no); }
  for (const [a, b] of [['Patna Jn', 'Gaya Jn'], ['Howrah Jn', 'Barddhaman'], ['Lucknow', 'Kanpur Central']]) assert.ok(o.between([a], [b], at(WED, 0), at(WED + 1, 0)).length > 9, `${a} ${b}`);
  const p = J('data/city/delhi.json'), n = new Net(p, p), d = new Outstation(J('data/outstation.json'), p.hubs); n.city = p; d.add(J('data/india.json')); assert.equal(d.byNo.get('12951').stops.at(-1).hub, p.hubs.NDLS); assert.equal(d.byNo.get('12951').stops[0].hub, ''); const f = n.places.find(q => q.name === 'Hauz Khas'), D = doors(n, d, { a: f, b: null, A: [], B: ['Agra Cantt'], from: at(WED, 9), until: at(WED, 21) }); assert.ok(D.length > 3); assert.ok(D.every(q => q.leave < q.dep && q.hub));
});
test('live: a cancelled train stays cancelled, and no trip is planned with it', () => {
  const n = fresh(), day = DAY(2026, 12, 23), now = at(day, 8, 50), t = n.trains.find(x => x.no === '90358'); off(n); const l = n.departures(P2(n, 'BVI').members, now - 30, now + 300, P2(n, 'CCG').members).find(x => n.reaches(x) && n.going(x)), k = n.key(l.tr, l.day), T = l.dep - 5;
  const row = type => [{ no: l.tr.no, day: l.day, sched: ((l.dep % 1440) + 1440) % 1440, src: 'BVI', dst: n.stations[l.tr.pat.stops.at(-1)].code, delay: null, type, platform: null }];
  assert.ok(t); applyBoard(n, row('cancelled'), T, 'BVI'); assert.equal(n.going(l), false); applyBoard(n, [], T + 20, 'BVI'); assert.equal(n.going(l), false, 'still cancelled when the board forgets it');
  for (const j of n.ways(P2(n, 'BVI'), P2(n, 'CCG'), T)) for (const r of j.rides) if (r.type === 'train') assert.notEqual(n.key(r.tr, r.day), k);
  applyBoard(n, row('upcoming'), T + 21, 'BVI'); assert.equal(n.going(l), true, 'runs after all'); off(n); assert.equal(n.dead.size, 0);
});
test('live: one wrong stop does not throw away the whole report; early long-distance trains are said to be early', () => {
  const day = DAY(2026, 12, 23), iso = m => new Date((day * 1440 + m - 330) * 60000).toISOString(), R = [600, 660, 720, 700, 780, 840, 900].map((m, i) => ({ stationName: `S${i}`, stationCode: `S${i}`, scheduledArrival: iso(m), scheduledDeparture: iso(m + 2) }));
  const r = readRun({ data: { startDate: '2026-12-23', status: 'running', delayMinutes: 4, route: R } }, day * 1440 + 700); assert.equal(r.stops.length, 6); assert.equal(r.late, 4);
  assert.equal(readRun({ data: { startDate: '2026-12-23', route: R.map((x, i) => ({ ...x, scheduledArrival: iso(900 - i * 60), scheduledDeparture: iso(900 - i * 60) })) } }, 0), null);
  const row = v => readFar({ data: { trains: [{ train: { number: '12951', name: 'Rajdhani' }, stop: { arrival: '10:20', departure: '10:25' }, live: { startDate: '2026-12-23', delayMinutes: v, type: 'upcoming' } }] } })[0]; assert.deepEqual([row(-8).delay, row(-8).early], [0, 8]); assert.deepEqual([row(12).delay, row(12).early], [12, 0]);
});
/* 30 December 2026: the 10:26 fast from Borivali left Bandra 8 minutes late, then crawled and reached Dadar at 11:12.
   The app counted on with "8 late", called it gone from Dadar at 11:04, and gave every station it had already left a new time. */
const trip = (upto, late, status = 'running') => { const real = { BYR: '10:15', MIRA: '10:21', DIC: '10:26', BVI: '10:30', ADH: '10:45', BA: '10:58', DDR: '11:12', MMCT: '11:19', GTR: '11:22', CYR: '11:25', MEL: '11:27', CCG: '11:32' }, D = DAY(2026, 12, 30), t = train('90346'), iso = m => `2026-12-30T${clock(m, true)}:00+05:30`; let on = true;
  return { data: { startDate: '2026-12-30', status, isLive: true, delayMinutes: late, route: t.pat.stops.map((s, i) => { const c = net.stations[s].code, r = { stationCode: c, isHalt: true, provenance: on ? 'observed' : 'predicted', scheduledArrival: i ? iso(D * 1440 + t.t[i]) : null, scheduledDeparture: iso(D * 1440 + t.t[i]) }; const w = `2026-12-30T${real[c]}:00+05:30`; if (on) { r.actualArrival = w; r.actualDeparture = w; } else { r.actualArrival = iso(D * 1440 + t.t[i] + late); } if (c === upto) on = false; return r; }) } }; };
test('live: a train that slows down is not said to be at stations it has not reached', () => {
  const n = fresh(), D = DAY(2026, 12, 30), t = n.trains.find(x => x.no === '90346'), at2 = (h, m) => at(D, h, m), leg = (a, b) => n.departures(P(a).members, at2(10, 0), at2(11, 10), P(b).members).find(x => x.tr === t), ride = leg('BVI', 'DDR'), next = leg('DDR', 'CCG'), hear = (c, late, now) => { const g = readTrain(n, t, D, trip(c, late), now); assert.ok(g); applyTrain(n, t, D, g, now); }; off(n); useNet(n);
  assert.equal(clock(ride.dep), '10:26'); assert.equal(clock(ride.arr), '10:55'); hear('BA', 8, at2(10, 59));
  assert.equal(n.where(t, D, at2(11, 0)).state, 'moving'); assert.equal(n.delay(t, D), 8);
  for (const m of [3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    if (m % 3 === 0) hear('BA', 8, at2(11, m)); settle(n, at2(11, m)); const W = n.where(t, D, at2(11, m)); assert.equal(n.stations[t.pat.stops[W.next]].code, 'DDR', `11:${m}`); assert.equal(W.state, 'moving');
    assert.notEqual(progress(n, next, at2(11, m)), 'left', `11:${m} still to come at Dadar`); assert.ok(ride.arr + n.delay(t, D) >= at2(11, m), 'expected time is not in the past'); assert.doesNotMatch(describe(t, D, at2(11, m)), /At Dadar|Prabhadevi|Reached/);
  }
  assert.match(describe(t, D, at2(11, 11)), /Between Bandra and Dadar/); hear('DDR', 17, at2(11, 13)); settle(n, at2(11, 13)); assert.equal(progress(n, next, at2(11, 13)), 'left'); assert.equal(n.delay(t, D), 17);
  // no answer for a long time: it is not held for ever, and it is no longer called live
  settle(n, at2(11, 40)); assert.ok(!isLive(n, t, D)); assert.equal(n.held(t, D, at2(11, 40)), null); off(n);
});
test('live: the time a train left a station never changes again', () => {
  const n = fresh(), D = DAY(2026, 12, 30), t = n.trains.find(x => x.no === '90346'), l = n.departures(P('BVI').members, at(D, 10, 20), at(D, 10, 30), P('DDR').members).find(x => x.tr === t); off(n); useNet(n);
  for (const [c, late, m] of [['BVI', 4, 632], ['BA', 8, 659], ['DDR', 17, 673], ['CCG', 17, 693]]) { applyTrain(n, t, D, readTrain(n, t, D, trip(c, late), D * 1440 + m), D * 1440 + m); assert.equal(clock(leftAt(n, l)), '10:30'); assert.match(trainCard(l, D * 1440 + m, { state: 'left' }).html, /10:30/); }
  assert.equal(clock(wentAt(n, t, D, 5)), '10:58'); off(n); assert.equal(leftAt(n, l), null);
});

/* 30 December 2026, Prabhadevi: the 10:55 pm slow left at 10:58, and the app had already dropped it. */
test('no live report: a train is not dropped the minute its printed time passes', () => {
  const n = fresh(), D = DAY(2026, 12, 30), P2 = c => n.place(c), leg = n.departures(P2('PBHD').members, at(D, 22, 50), at(D, 23, 0), P2('BVI').members).find(l => clock(l.dep, true) === '22:55'); off(n); useNet(n);
  assert.ok(leg); assert.equal(progress(n, leg, at(D, 23, 0)), 'due'); assert.equal(progress(n, leg, at(D, 23, 6)), 'left');
  const words = trainCard(leg, at(D, 23, 0), { state: 'due' }).html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); assert.match(words, /10:55/); assert.match(words, /not seen yet/); assert.match(words, /No live report, may be late/); assert.ok(!isLive(n, leg.tr, D));
  live.only = 'By timetable'; assert.equal(progress(n, leg, at(D, 23, 0)), 'left', 'a city that never has live times keeps to its timetable'); live.only = '';
});
test('a train the live service knows by a new number is asked for by that number, the next day too', () => {
  const n = fresh(), D = DAY(2026, 12, 30), now = at(D, 22, 57), row = { train: { number: '90989', source: 'CCG', destination: 'BYR' }, stop: { arrival: '22:56', departure: '22:56', platform: '1' }, live: { type: 'upcoming', startDate: '2026-12-30', delayMinutes: 2 } }; off(n);
  const rows = readBoard({ data: { trains: [row] } }); assert.equal(rows.length, 1); assert.equal(applyBoard(n, rows, now, 'PBHD'), 1); const t = n.trains.find(x => x.no === '90991'); assert.equal(n.delay(t, D), 3, 'due 10:55, so 10:58, when it really left'); assert.equal(live.numbers.get(n.key(t, D)), '90989'); assert.equal(live.alias.get('90991'), '90989'); off(n); assert.equal(live.alias.size, 0);
});
test('a faster way with a change must beat every train that can still be caught', () => {
  const n = fresh(), D = DAY(2026, 12, 30); for (let m = 300; m < 1430; m += 7) { const t = D * 1440 + m, best = Math.min(...n.departures(n.place('PBHD').members, t, t + 240, n.place('BVI').members).map(l => n.reaches(l))); for (const j of n.relay(n.place('PBHD'), n.place('BVI'), t)) assert.ok(j.arr + 3 <= best && Math.abs(j.gain - (best - j.arr)) < .01, `${m}`); }
});
