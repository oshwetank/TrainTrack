// ISM-03 — departure alert (fixes R8)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertInitial, alertStep, trainAlertKey } from '../js/utils/stateMachines.js';

const MIN = 60_000;
const BASE = Date.UTC(2026, 10, 30, 2, 50);   // any fixed epoch; minutes are relative
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/* trains at Andheri from the R8 reproduction, scheduled minutes after 00:00 */
const SCHEDULE = [[8 * 60 + 25, '90025'], [8 * 60 + 33, '90043'], [8 * 60 + 35, '90036'], [8 * 60 + 45, '90026'], [8 * 60 + 48, '90044']];
function upcomingAt(clockMin) {
  return SCHEDULE.filter(([m]) => m >= clockMin)
    .map(([m, no]) => ({ trainNo: no, stationDeparture: { time: hhmm(m) }, minutesUntil: m - clockMin }));
}
function simulate(fromMin, toMin, walkMins) {
  let state = alertInitial('ADH'); const fired = [];
  for (let c = fromMin; c <= toMin; c++) {
    const r = alertStep(state, { station: 'ADH', upcoming: upcomingAt(c), walkMins, now: BASE + (c - fromMin) * MIN });
    state = r.state;
    if (r.fire) fired.push({ at: hhmm(c), train: r.fire.trainNo, in: r.fire.minutesUntil });
  }
  return fired;
}

test('R8 timeline: only catchable trains, one active alert at a time', () => {
  const fired = simulate(8 * 60 + 20, 8 * 60 + 35, 10);
  assert.ok(fired.length >= 1 && fired.length <= 2, JSON.stringify(fired));
  for (const f of fired) assert.ok(f.in >= 10, `uncatchable alert ${JSON.stringify(f)}`);
});

test('no alert for a train you cannot reach in time', () => {
  const r = alertStep(alertInitial('ADH'), { station: 'ADH', walkMins: 10, now: BASE,
    upcoming: [{ trainNo: '1', stationDeparture: { time: '08:21' }, minutesUntil: 1 }] });
  assert.equal(r.fire, null);
});

test('a live delay change does not re-alert the same train', () => {
  const t = { trainNo: '90887', stationDeparture: { time: '21:06' }, minutesUntil: 12 };
  const a = alertStep(alertInitial('ADH'), { station: 'ADH', upcoming: [t], walkMins: 10, now: BASE });
  assert.ok(a.fire);
  // the train departed window passes, then it reappears delayed (same scheduled time)
  const later = BASE + 13 * MIN;
  const b = alertStep(a.state, { station: 'ADH', upcoming: [{ ...t, minutesUntil: 11, expectedTime: '21:19' }], walkMins: 10, now: later });
  assert.equal(b.fire, null);
  assert.equal(trainAlertKey(t), '90887@21:06');
});

test('changing station re-arms', () => {
  const t = { trainNo: '1', stationDeparture: { time: '09:00' }, minutesUntil: 12 };
  const a = alertStep(alertInitial('ADH'), { station: 'ADH', upcoming: [t], walkMins: 10, now: BASE });
  const b = alertStep(a.state, { station: 'BVI', upcoming: [{ ...t, trainNo: '2' }], walkMins: 10, now: BASE + MIN });
  assert.ok(b.fire);
});

test('cancelled trains are never targets; no station means no alert', () => {
  const t = { trainNo: '1', stationDeparture: { time: '09:00' }, minutesUntil: 12, live: { type: 'cancelled' } };
  assert.equal(alertStep(alertInitial('ADH'), { station: 'ADH', upcoming: [t], walkMins: 10, now: BASE }).fire, null);
  assert.equal(alertStep(alertInitial(null), { station: null, upcoming: [{ ...t, live: null }], walkMins: 10, now: BASE }).fire, null);
});
