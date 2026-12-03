// RailRadar trains-between → journey rows, against a real Andheri → Churchgate response
// RailRadar times are Mumbai local times; run these as a phone in India would.
process.env.TZ = 'Asia/Kolkata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compactBetween, betweenToJourneys, annotateWithBoard } from '../js/utils/dataUtils.js';

const raw   = JSON.parse(readFileSync(new URL('./fixtures/between-ADH-CCG.json', import.meta.url))).data;
const board = JSON.parse(readFileSync(new URL('./fixtures/board-ADH.json', import.meta.url))).data;
const list  = compactBetween(raw);

test('compact copy keeps every train and is much smaller', () => {
  assert.equal(list.length, raw.trains.length);
  assert.ok(JSON.stringify(list).length < JSON.stringify(raw).length / 2);
});

test('next trains after 08:30 are real locals, soonest first, with arrival and duration', () => {
  const r = betweenToJourneys(list, { now: new Date(2026, 11, 3, 8, 30), line: 'western' });
  assert.equal(r.length, 10);
  assert.equal(r[0].board.time >= '08:30', true);
  for (let i = 1; i < r.length; i++) assert.ok(r[i].minutesUntil >= r[i - 1].minutesUntil);
  assert.ok(r.every(j => j.alight.station === 'CCG' && j.durationMins > 0 && j.trainNo));
  assert.ok(r.some(j => j.type === 'Fast') && r.some(j => j.type === 'Slow'));
});

test('late at night the first trains of tomorrow follow', () => {
  const r = betweenToJourneys(list, { now: new Date(2026, 11, 3, 23, 55), limit: 30 });
  assert.ok(r.some(j => j.tomorrow));
  assert.ok(r.every(j => j.minutesUntil >= 0 && j.minutesUntil < 1440));
});

test('trains not running that day are left out', () => {
  const sundayOnly = [{ ...list[0], days: ['sun'], dep: '10:00', dday: 1 }];
  assert.equal(betweenToJourneys(sundayOnly, { now: new Date(2026, 11, 3, 9, 0) }).length, 0);   /* a Thursday */
  assert.equal(betweenToJourneys(sundayOnly, { now: new Date(2026, 11, 6, 9, 0) }).length, 1);   /* Sunday */
});

test('live board adds delay, expected time and platform by real train number', () => {
  const now = new Date(2026, 10, 29, 21, 6, 22);      /* when the board fixture was captured */
  const rows = betweenToJourneys(list, { now, limit: 40 });
  const live = annotateWithBoard(rows, board, { now });
  const matched = live.filter(j => j.live.type !== 'scheduled' || j.board.platform != null);
  assert.ok(matched.length > 0);
  const delayed = live.find(j => j.live.delayMinutes > 0);
  assert.ok(delayed?.expectedTime);
});

test('a train the board says has already left (e.g. ran early) is dropped', () => {
  const now = new Date(2026, 10, 29, 21, 6, 22);
  const rows = betweenToJourneys(list, { now, limit: 40 });
  const live = annotateWithBoard(rows, board, { now });
  const nowMs = now.getTime();
  for (const j of live) {
    if (!j.expectedTime || j.tomorrow) continue;
    const [h, m] = j.expectedTime.split(':').map(Number);
    const exp = new Date(now); exp.setHours(h, m, 0, 0);
    assert.ok(exp - nowMs >= -60_000, `${j.trainNo} expected ${j.expectedTime} is in the past`);
  }
  for (let i = 1; i < live.length; i++) assert.ok(live[i].minutesUntil >= live[i - 1].minutesUntil);
});
