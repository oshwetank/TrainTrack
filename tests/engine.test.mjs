/* The engine against the real data files. Run: node --test tests/*.test.mjs */
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { Net, Outstation, MODE, clock, dowOf, dayOf } from '../js/engine.js';
import { readBoard, readFar, readTrain, applyBoard, applyTrain, platform, progress, unseen, isLive, live, off } from '../js/live.js';
import { useNet, stopsLine, route, trainCard } from '../js/ui.js';
import { split } from '../js/views/trains.js';
import { coachPlan, outbound } from '../js/coaches.js';
const J = f => JSON.parse(fs.readFileSync(new URL(`../${f}`, import.meta.url)));
const fresh = () => new Net(J('data/local.json'), J('data/geo.json')), net = fresh();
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
test('live: reads a real RailRadar board and matches the right trains', () => {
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
  assert.equal(g.seen.name, 'Virar'); assert.equal(g.seen.left, true); assert.equal(clock(g.seen.at), '8:15'); assert.equal(g.platforms.get('BVI'), '5'); applyTrain(n, t, WED, g, now); assert.equal(n.delay(t, WED), g.delay);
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
test('metro: closed at night, opens in the morning', () => { const l = net.lines.findIndex(x => x.id === 'M3'); assert.equal(net.metroAt(l, 0, at(WED, 3)).open, false); assert.equal(net.metroAt(l, 0, at(WED, 9)).open, true); const j = net.plan(P('M3-1'), P('M3-10'), at(WED, 3))[0]; assert.ok(j.dep >= at(WED, 5, 55)); });
test('station names used by several lines are one place', () => { assert.deepEqual(P('DR'), P('DDR')); assert.equal(P('DDR').lines.length, 3); });
test('outstation: overnight trains, running days, positions', () => { const o = new Outstation(J('data/outstation.json')), t = o.byNo.get('12951'); assert.equal(t.from, 'Mumbai Central'); assert.ok(t.stops.at(-1).arr > 1440); assert.equal(o.at(t, WED, WED * 1440 + t.stops[0].dep + 60).state, 'moving'); for (const x of o.trains) for (let i = 1; i < x.stops.length; i++) assert.ok(x.stops[i].arr >= x.stops[i - 1].dep, x.no); assert.ok(o.calling(['MMCT'], WED).some(c => c.t.no === '12951')); });
test('weekday arithmetic', () => { assert.equal(dowOf(WED), 3); assert.equal(dowOf(SUN), 0); });
