// Journey planning: trains between two stations, across lines, by name
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeSchedules, findJourneys, findDepartures, linesServing, commonLines } from '../js/utils/dataUtils.js';

const data = normalizeSchedules(JSON.parse(readFileSync(new URL('../schedules.json', import.meta.url))));
const at = (h, m) => new Date(2026, 11, 3, h, m);

test('Andheri → Churchgate: only trains that stop at both, in order, soonest first', () => {
  const r = findJourneys(data, 'Andheri', 'Churchgate', { now: at(8, 30) });
  assert.ok(r.length > 0);
  for (const j of r) {
    const codes = j.departures.map(d => d.station);
    assert.ok(codes.indexOf(j.board.station) < codes.lastIndexOf(j.alight.station));
    assert.equal(j.board.station, 'ADH');
    assert.equal(j.alight.station, 'CCG');
    assert.ok(j.durationMins > 0 && j.durationMins < 120);
  }
  for (let i = 1; i < r.length; i++) assert.ok(r[i].minutesUntil >= r[i - 1].minutesUntil);
});

test('fast trains that skip a station are not offered for it', () => {
  /* Marine Lines is skipped by fast trains */
  const r = findJourneys(data, 'Marine Lines', 'Churchgate', { now: at(9, 0), limit: 50 });
  assert.ok(r.length > 0);
  assert.ok(r.every(j => j.departures.some(d => d.station === 'MEL')));
  assert.ok(r.every(j => j.type !== 'Fast'));
});

test('a station on several lines is found by name (Andheri → Ghatkopar uses Metro 1)', () => {
  assert.deepEqual(linesServing(data, 'Andheri').map(x => x.line).sort(), ['harbour', 'metro_aqua', 'western']);
  const r = findJourneys(data, 'Andheri', 'Ghatkopar', { now: at(9, 0) });
  assert.ok(r.length > 0);
  assert.ok(r.every(j => j.line === 'metro_aqua'));
});

test('late at night the next trains are still shown, marked as tomorrow', () => {
  const r = findJourneys(data, 'Andheri', 'Churchgate', { now: at(23, 50) });
  assert.ok(r.length > 0);
  assert.ok(r.some(j => j.tomorrow));
  assert.ok(r.every(j => j.minutesUntil >= 0 && j.minutesUntil < 1440));
});

test('no common line → no journeys; commonLines explains why', () => {
  assert.deepEqual(findJourneys(data, 'Churchgate', 'Thane'), []);
  assert.deepEqual(commonLines(data, 'Churchgate', 'Thane'), []);
  assert.deepEqual(commonLines(data, 'Dadar', 'Thane'), ['central']);
});

test('same station twice → nothing', () => {
  assert.deepEqual(findJourneys(data, 'Andheri', 'Andheri'), []);
});

test('departures from a station cover all its lines and skip trains ending there', () => {
  const r = findDepartures(data, 'Andheri', { now: at(9, 0), limit: 100 });
  const lines = new Set(r.map(j => j.line));
  assert.ok(lines.has('western') && lines.has('metro_aqua'));
  assert.ok(r.every(j => j.alight.station !== j.board.station));
});
