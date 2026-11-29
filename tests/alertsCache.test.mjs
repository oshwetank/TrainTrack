// ISM-06 — alerts resource: failure is a state, not "no disruptions" (fixes R5)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resourceInitial, resourceReducer, shouldFetch, usableData, PHASE } from '../js/utils/stateMachines.js';

const MIN = 60_000;
const policy = { ttlMs: 30 * MIN, maxAgeMs: 30 * MIN, autoref: true, visible: true };
const start = r => resourceReducer(r, { type: 'FETCH_START' });

test('failure is FAILED with no data — distinguishable from an empty list', () => {
  const r = resourceReducer(start(resourceInitial()), { type: 'FETCH_FAIL', status: 0, now: 0, backoffMs: 0 });
  assert.equal(r.phase, PHASE.FAILED);
  assert.equal(r.data, null);
  const empty = resourceReducer(start(resourceInitial()), { type: 'FETCH_OK', data: { disruptions: [] }, now: 0 });
  assert.equal(empty.phase, PHASE.READY);
  assert.notDeepEqual(r, empty);
});

test('failure is retried on the next open (no backoff)', () => {
  const r = resourceReducer(start(resourceInitial()), { type: 'FETCH_FAIL', status: 0, now: 0, backoffMs: 0 });
  assert.equal(shouldFetch(r, 0, policy), true);
});

test('failure then success recovers', () => {
  let r = resourceReducer(start(resourceInitial()), { type: 'FETCH_FAIL', status: 0, now: 0, backoffMs: 0 });
  r = resourceReducer(start(r), { type: 'FETCH_OK', data: { disruptions: [1] }, now: 1 });
  assert.equal(r.phase, PHASE.READY);
  assert.deepEqual(usableData(r, 2, policy.maxAgeMs), { disruptions: [1] });
});

test('ready data is reused for 30 minutes, then refetched', () => {
  const r = resourceReducer(start(resourceInitial()), { type: 'FETCH_OK', data: {}, now: 0 });
  assert.equal(shouldFetch(r, 29 * MIN, policy), false);
  assert.equal(shouldFetch(r, 30 * MIN, policy), true);
});
