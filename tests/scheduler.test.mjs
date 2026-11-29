// ISM-02 — polling scheduler (fixes R3) and ISM-07 router transitions
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScheduler, routeTransition, NAV_FOR_VIEW } from '../js/utils/stateMachines.js';

function fakeTimers() {
  let next = 1; const live = new Set();
  return {
    live,
    setIntervalFn: () => { const id = next++; live.add(id); return id; },
    clearIntervalFn: id => live.delete(id),
  };
}
function make(hidden) {
  const t = fakeTimers(); const runs = { tick: 0, alert: 0 };
  const s = createScheduler({
    tasks: [{ fn: () => runs.tick++, ms: 60_000 }, { fn: () => runs.alert++, ms: 60_000 }],
    setIntervalFn: t.setIntervalFn, clearIntervalFn: t.clearIntervalFn, isHidden: () => hidden.value,
  });
  return { s, t, runs };
}

test('start while visible runs tasks once and arms one timer per task', () => {
  const { s, t, runs } = make({ value: false });
  s.start();
  assert.equal(s.state, 'running'); assert.equal(t.live.size, 2); assert.deepEqual(runs, { tick: 1, alert: 1 });
});

test('booted hidden → paused with no timers; becoming visible arms exactly once (R3)', () => {
  const hidden = { value: true };
  const { s, t } = make(hidden);
  s.start();
  assert.equal(s.state, 'paused'); assert.equal(t.live.size, 0);
  hidden.value = false; s.resume();
  assert.equal(s.state, 'running'); assert.equal(t.live.size, 2);
});

test('repeated resume / start are no-ops (no stacked intervals)', () => {
  const { s, t, runs } = make({ value: false });
  s.start(); s.start(); s.resume(); s.resume();
  assert.equal(t.live.size, 2); assert.equal(runs.tick, 1);
});

test('pause clears timers; pause twice is a no-op; resume re-arms', () => {
  const { s, t, runs } = make({ value: false });
  s.start(); s.pause(); s.pause();
  assert.equal(s.state, 'paused'); assert.equal(t.live.size, 0);
  s.resume();
  assert.equal(t.live.size, 2); assert.equal(runs.tick, 2);
});

test('stop from any state clears timers', () => {
  const { s, t } = make({ value: false });
  s.start(); s.stop();
  assert.equal(s.state, 'stopped'); assert.equal(t.live.size, 0);
});

test('router: same view or unknown view is a no-op', () => {
  assert.equal(routeTransition('home', 'home'), null);
  assert.equal(routeTransition('home', 'nowhere'), null);
});

test('router: tracker → home is allowed and highlights Home', () => {
  assert.deepEqual(routeTransition('tracker', 'home'), { hide: 'tracker', show: 'home', nav: 'home' });
});

test('router: every view maps to a nav item', () => {
  for (const v of ['home', 'tracker', 'search', 'alerts', 'settings']) assert.ok(NAV_FOR_VIEW[v]);
});
