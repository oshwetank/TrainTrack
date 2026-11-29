// ISM-01 — live board resource record (fixes R1, R2, R4)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resourceInitial, resourceReducer, shouldFetch, usableData, liveState, PHASE } from '../js/utils/stateMachines.js';

const MIN = 60_000;
const policy = { ttlMs: 5 * MIN, maxAgeMs: 15 * MIN, autoref: true, visible: true };
const T0 = 1_000_000;
const ready = (at, data = { trains: [] }) =>
  resourceReducer(resourceReducer(resourceInitial(), { type: 'FETCH_START' }), { type: 'FETCH_OK', data, now: at });

test('idle record may fetch; loading record may not (no duplicate in-flight fetch — R1/R2)', () => {
  const idle = resourceInitial();
  assert.equal(shouldFetch(idle, T0, policy), true);
  const loading = resourceReducer(idle, { type: 'FETCH_START' });
  assert.equal(loading.phase, PHASE.LOADING);
  assert.equal(shouldFetch(loading, T0, policy), false);
});

test('FETCH_START while loading is an illegal transition (record unchanged)', () => {
  const loading = resourceReducer(resourceInitial(), { type: 'FETCH_START' });
  assert.equal(resourceReducer(loading, { type: 'FETCH_START' }), loading);
});

test('late OK/FAIL outside loading is ignored', () => {
  const r = ready(T0);
  assert.equal(resourceReducer(r, { type: 'FETCH_OK', data: 'late', now: T0 + 1 }), r);
  assert.equal(resourceReducer(r, { type: 'FETCH_FAIL', status: 500, now: T0 + 1 }), r);
});

test('fresh data is not refetched; stale data is refetched only with auto-refresh on', () => {
  const r = ready(T0);
  assert.equal(shouldFetch(r, T0 + 1 * MIN, policy), false);
  assert.equal(shouldFetch(r, T0 + 6 * MIN, policy), true);
  assert.equal(shouldFetch(r, T0 + 6 * MIN, { ...policy, autoref: false }), false);
});

test('expired data is refetched even with auto-refresh off (no stuck state — R4)', () => {
  const r = ready(T0);
  assert.equal(shouldFetch(r, T0 + 16 * MIN, { ...policy, autoref: false }), true);
});

test('never fetch while hidden', () => {
  assert.equal(shouldFetch(resourceInitial(), T0, { ...policy, visible: false }), false);
});

test('failure keeps last data and backs off until Retry-After', () => {
  const r = ready(T0, 'board');
  const loading = resourceReducer(r, { type: 'FETCH_START' });
  const failed = resourceReducer(loading, { type: 'FETCH_FAIL', status: 429, now: T0 + 6 * MIN, retryAfterMs: 10 * MIN, backoffMs: 5 * MIN });
  assert.equal(failed.phase, PHASE.FAILED);
  assert.equal(failed.data, 'board');
  assert.equal(failed.retryAt, T0 + 16 * MIN);
  assert.equal(shouldFetch(failed, T0 + 10 * MIN, policy), false);
  assert.equal(shouldFetch(failed, T0 + 16 * MIN, policy), true);
  assert.equal(usableData(failed, T0 + 10 * MIN, policy.maxAgeMs), 'board');   // still shown
  assert.equal(usableData(failed, T0 + 15 * MIN, policy.maxAgeMs), null);      // too old
});

test('failure without Retry-After uses the default backoff', () => {
  const loading = resourceReducer(resourceInitial(), { type: 'FETCH_START' });
  const failed = resourceReducer(loading, { type: 'FETCH_FAIL', status: 502, now: T0, retryAfterMs: 0, backoffMs: 5 * MIN });
  assert.equal(failed.retryAt, T0 + 5 * MIN);
});

test('liveState is defined for every record state (no blank note — R4)', () => {
  const max = policy.maxAgeMs;
  assert.equal(liveState(resourceInitial(), T0, max), 'timetable');
  assert.equal(liveState(resourceReducer(resourceInitial(), { type: 'FETCH_START' }), T0, max), 'loading');
  assert.equal(liveState(ready(T0), T0 + MIN, max), 'live');
  assert.equal(liveState(ready(T0), T0 + 20 * MIN, max), 'timetable');
  const fail = (status) => resourceReducer(resourceReducer(resourceInitial(), { type: 'FETCH_START' }), { type: 'FETCH_FAIL', status, now: T0 });
  assert.equal(liveState(fail(429), T0, max), 'quota');
  assert.equal(liveState(fail(502), T0, max), 'error');
});

test('liveState says "stale" for shown-but-old data (e.g. replayed offline)', () => {
  const r = ready(T0);
  assert.equal(liveState(r, T0 + 1 * MIN, policy.maxAgeMs, policy.ttlMs), 'live');
  assert.equal(liveState(r, T0 + 6 * MIN, policy.maxAgeMs, policy.ttlMs), 'stale');
  assert.equal(liveState(r, T0 + 16 * MIN, policy.maxAgeMs, policy.ttlMs), 'timetable');
});

test('an old answer (offline replay / fast device clock) never causes a fetch loop', () => {
  /* received now, but produced 20 min ago: not showable … */
  const r = resourceReducer(resourceReducer(resourceInitial(), { type: 'FETCH_START' }),
    { type: 'FETCH_OK', data: 'old', now: T0, dataAt: T0 - 20 * MIN });
  assert.equal(usableData(r, T0, policy.maxAgeMs), null);
  /* … and not re-asked until ttl has passed since we received it */
  assert.equal(shouldFetch(r, T0, policy), false);
  assert.equal(shouldFetch(r, T0 + 4 * MIN, policy), false);
  assert.equal(shouldFetch(r, T0 + 5 * MIN, policy), true);
  assert.equal(liveState(r, T0, policy.maxAgeMs, policy.ttlMs), 'timetable');
});

test('age shown is the source age, not the arrival time', () => {
  const r = resourceReducer(resourceReducer(resourceInitial(), { type: 'FETCH_START' }),
    { type: 'FETCH_OK', data: 'x', now: T0, dataAt: T0 - 7 * MIN });
  assert.equal(liveState(r, T0, policy.maxAgeMs, policy.ttlMs), 'stale');
  assert.equal(usableData(r, T0, policy.maxAgeMs), 'x');
});
