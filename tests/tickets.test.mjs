import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Outstation } from '../js/engine.js';
import { readRun } from '../js/live.js';
import { readSms, build, plan } from '../js/views/tickets.js';
import { places } from '../js/views/out.js';
const out = new Outstation(JSON.parse(fs.readFileSync(new URL('../data/outstation.json', import.meta.url)))), D = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;

test('the ticket message is read in its usual forms', () => {
  const a = readSms('PNR:2438941616,TRAIN:12138,DOJ:25-08-2012,TIME:05:15,SL,NDLS TO FDB,NAME,RLWL 103,FARE:195,SC:22.47'); assert.deepEqual([a.pnr, a.no, a.date, a.from, a.to, a.cls, a.seats[0].s], ['2438941616', '12138', D(2012, 8, 25), 'NDLS', 'FDB', 'SL', 'RLWL 103']);
  const b = readSms('PNR-8213456789 Trn:12951 Dt:24-12-26 Frm MMCT to NDLS Cls:3A P1-B2,34 P2-B2,35 Chart Not Prepared'); assert.deepEqual([b.pnr, b.no, b.date, b.from, b.to, b.seats.length], ['8213456789', '12951', D(2026, 12, 24), 'MMCT', 'NDLS', 2]);
  for (const s of ['', 'hello', 'x'.repeat(50000), 'DOJ:99-99-9999 TRAIN:1', '<img src=x>', null]) { const r = readSms(s); assert.equal(r.no, ''); assert.equal(r.date, null); }
});
test('a ticket knows its times, also when you get on the day after the train starts', () => {
  const t = build(out, { no: '12951', from: 'BVI', to: 'NDLS', date: D(2026, 12, 24) }); assert.equal(t.timed, true); assert.equal(t.day, D(2026, 12, 24)); assert.ok(t.arr > t.dep);
  const far = out.trains.find(x => x.stops.some((s, i) => i && s.c && s.dep > 1440 && i < x.stops.length - 1)), i = far.stops.findIndex((s, k) => k && s.c && s.dep > 1440), u = build(out, { no: far.no, a: i, b: far.stops.length - 1, date: D(2026, 12, 24) }); assert.equal(Math.floor(u.dep / 1440), D(2026, 12, 24)); assert.ok(u.day < D(2026, 12, 24));
  const x = build(out, { no: '99999', from: 'AAA', to: 'BBB', date: D(2026, 12, 24) }); assert.equal(x.timed, false); assert.ok(x.arr > x.dep); assert.equal(plan(t).length, 3); assert.ok(plan(t).every(([m]) => Number.isFinite(m)));
});
test('outstation: any two stations, both ways, whole cities', () => {
  const at = D(2026, 12, 23) * 1440 + 600, M = places(out, '*Mumbai'), P = places(out, '*Pune'); assert.ok(M.length > 8 && P.length === 1); for (const [A, B] of [[M, P], [P, M]]) { const L = out.between(A, B, at, at + 1440); assert.ok(L.length > 10); for (const c of L) { assert.ok(c.j > c.i && c.arr > c.dep && c.dep >= at && c.dep < at + 1440); assert.ok(A.includes(c.t.stops[c.i].n) && B.includes(c.t.stops[c.j].n)); } }
  for (const k of ['*Delhi', '*Bengaluru', '*Chennai', '*Kolkata', '*Hyderabad', '*Ahmedabad', '*Goa', '*Varanasi', '*Patna', '*Lucknow', '*Vadodara', '*Nashik']) assert.ok(places(out, k).length, k); assert.deepEqual(places(out, '<x>'), []);
});
test('a live answer that makes no sense is not used', () => {
  const stop = (n, t, o = {}) => ({ isHalt: true, stationName: n, stationCode: n.slice(0, 3), scheduledArrival: t, scheduledDeparture: t, distance: 0, ...o });
  for (const j of [null, {}, { data: {} }, { data: { startDate: 'x', route: [stop('AAA', '2026-12-24T10:00:00+05:30'), stop('BBB', '2026-12-24T11:00:00+05:30')] } }, { data: { startDate: '2026-12-24', route: [stop('AAA', '2026-12-24T11:00:00+05:30'), stop('BBB', '2026-12-24T10:00:00+05:30')] } }]) assert.equal(readRun(j, 0), null);
  const r = readRun({ data: { startDate: '2026-12-24', status: 'running', delayMinutes: 9, currentLocation: { distanceFromOriginKm: 50 }, route: [stop('AAA', '2026-12-24T10:00:00+05:30'), stop('BBB', '2026-12-24T11:00:00+05:30', { distance: 100 })] } }, 5); assert.deepEqual([r.i, r.f, r.late, r.stops[1].arr], [0, .5, 9, 660]);
});
