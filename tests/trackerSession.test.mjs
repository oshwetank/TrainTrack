// ISM-05 — tracker session token
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../js/utils/stateMachines.js';

test('a result from a closed session is ignored', () => {
  const s = createSession();
  const x = s.open();
  s.close();
  assert.equal(s.isCurrent(x), false);
});

test('reopening (even the same train number) invalidates the old session', () => {
  const s = createSession();
  const first = s.open();
  const second = s.open();
  assert.equal(s.isCurrent(first), false);
  assert.equal(s.isCurrent(second), true);
});

test('null is never current', () => {
  const s = createSession();
  assert.equal(s.isCurrent(null), false);
  assert.equal(s.isCurrent(s.current), false);
});
