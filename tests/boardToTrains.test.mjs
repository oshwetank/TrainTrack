// Live board → trains mapping, against a real RailRadar board for Andheri
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boardToTrains, normalizeSchedules, liveStationCode } from '../js/utils/dataUtils.js';

const board = JSON.parse(readFileSync(new URL('./fixtures/board-ADH.json', import.meta.url))).data;
const data  = normalizeSchedules(JSON.parse(readFileSync(new URL('../schedules.json', import.meta.url))));
const now   = new Date('2026-11-29T21:06:22+05:30');
const lineStations = line => data.stations[line].map(s => liveStationCode(s.code));
const run = (line, extra = {}) => boardToTrains(board, { stationCode: 'ADH', lineStations: lineStations(line), line, now, ...extra });

test('Western and Harbour trains at Andheri land on their own tabs', () => {
  const w = run('western'), h = run('harbour');
  assert.ok(w.length > 0 && h.length > 0);
  assert.ok(w.every(t => lineStations('western').includes(t.from) && lineStations('western').includes(t.to)));
  assert.ok(h.every(t => /Panvel|CSMT|Goregaon/.test(t.name)));
  assert.equal(run('central').length, 0);
});

test('only locals that depart within the window; sorted soonest first', () => {
  const w = run('western', { limit: 50 });
  assert.ok(w.every(t => /Local/.test(t.type) && t.minutesUntil >= 0 && t.minutesUntil <= 120));
  for (let i = 1; i < w.length; i++) assert.ok(w[i].minutesUntil >= w[i - 1].minutesUntil);
});

test('destination filter: terminating trains are confirmed, through trains are flagged', () => {
  const toCCG = run('western', { to: 'CCG', limit: 50 });
  assert.ok(toCCG.length > 0);
  assert.ok(toCCG.every(t => t.to === 'CCG' && t.unconfirmedStop === null));
  const toBA = run('western', { to: 'BA', limit: 50 });   /* Bandra: on the way to Churchgate */
  assert.ok(toBA.length > 0);
  assert.ok(toBA.every(t => (t.to === 'BA') === (t.unconfirmedStop === null)));
  assert.ok(toBA.some(t => t.unconfirmedStop === 'BA'));
});

test('no destination: nothing is flagged', () => {
  assert.ok(run('western', { limit: 50 }).every(t => t.unconfirmedStop === null));
});
