// ISM-08 — proxy quota guard helpers
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTtlCache, coalesce, matchRoute, KNOWN_STATIONS } from '../proxy/worker.js';

test('ttl cache expires entries', () => {
  const c = createTtlCache(10);
  c.set('a', 1, 1000, 0);
  assert.equal(c.get('a', 999), 1);
  assert.equal(c.get('a', 1000), null);
});

test('ttl cache is bounded, evicting the oldest entry', () => {
  const c = createTtlCache(3);
  for (const k of ['a', 'b', 'c', 'd']) c.set(k, k, 60_000, 0);
  assert.equal(c.size, 3);
  assert.equal(c.get('a', 1), null);
  assert.equal(c.get('d', 1), 'd');
});

test('concurrent callers share one upstream request', async () => {
  const inflight = new Map(); let calls = 0;
  const fn = async () => { calls++; await new Promise(r => setTimeout(r, 10)); return 'ok'; };
  const [a, b] = await Promise.all([coalesce(inflight, 'k', fn), coalesce(inflight, 'k', fn)]);
  assert.equal(calls, 1); assert.equal(a, 'ok'); assert.equal(b, 'ok');
  assert.equal(inflight.size, 0);
  await coalesce(inflight, 'k', fn);
  assert.equal(calls, 2);
});

test('a failed upstream call is not left in flight', async () => {
  const inflight = new Map();
  await assert.rejects(coalesce(inflight, 'k', async () => { throw new Error('x'); }));
  assert.equal(inflight.size, 0);
});

test('only known stations are forwarded; unknown endpoints rejected', () => {
  assert.ok(matchRoute('/stations/ADH/live'));
  assert.ok(matchRoute('/stations/adh/live'));
  assert.equal(matchRoute('/stations/ZZZZ/live'), null);      // made-up code
  assert.equal(matchRoute('/stations/M1_VSK/live'), null);    // metro: no live data
  assert.ok(matchRoute('/trains/90887/live'));
  assert.equal(matchRoute('/lookup/trains/local'), null);
  assert.ok(KNOWN_STATIONS.size > 100);
});

test('allowlist covers every suburban station the app can ask about (no drift)', async () => {
  const { readFileSync } = await import('node:fs');
  const { normalizeSchedules, liveStationCode } = await import('../js/utils/dataUtils.js');
  const data = normalizeSchedules(JSON.parse(readFileSync(new URL('../schedules.json', import.meta.url))));
  const missing = ['western', 'central', 'harbour', 'trans_harbour']
    .flatMap(l => data.stations[l].map(s => liveStationCode(s.code)))
    .filter(c => !KNOWN_STATIONS.has(c));
  assert.deepEqual(missing, []);
});
