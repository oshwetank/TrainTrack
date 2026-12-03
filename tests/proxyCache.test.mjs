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

/* ── Global gate (runs inside one Durable Object in production) ─────────── */
import { createGate } from '../proxy/worker.js';

function fakeUpstream(responses) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    await new Promise(r => setTimeout(r, 5));
    const r = responses.shift() ?? { status: 200, body: '{"ok":1}' };
    return new Response(r.body ?? null, { status: r.status, headers: r.headers ?? {} });
  };
  return { calls, fetchImpl };
}

test('gate: concurrent requests for one key make one upstream call', async () => {
  const up = fakeUpstream([]);
  const gate = createGate({ fetchImpl: up.fetchImpl, apiKey: 'k' });
  const answers = await Promise.all([1, 2, 3].map(() => gate.get('https://x/a', 'a')));
  assert.equal(up.calls.length, 1);
  assert.ok(answers.every(a => a.status === 200 && a.body === '{"ok":1}'));
});

test('gate: cached answer is served without an upstream call', async () => {
  let t = 0;
  const up = fakeUpstream([]);
  const gate = createGate({ fetchImpl: up.fetchImpl, apiKey: 'k', now: () => t });
  await gate.get('https://x/a', 'a');
  t = 60_000;
  assert.equal((await gate.get('https://x/a', 'a')).cache, 'HIT');
  t = 121_000;
  assert.equal((await gate.get('https://x/a', 'a')).cache, 'MISS');
  assert.equal(up.calls.length, 2);
});

test('gate: 404 is cached; 502 is not', async () => {
  const up = fakeUpstream([{ status: 404 }, { status: 502 }, { status: 200, body: '{}' }]);
  const gate = createGate({ fetchImpl: up.fetchImpl, apiKey: 'k' });
  assert.equal((await gate.get('u1', 'nf')).status, 404);
  assert.equal((await gate.get('u1', 'nf')).cache, 'HIT');
  assert.equal((await gate.get('u2', 'flaky')).status, 502);
  assert.equal((await gate.get('u2', 'flaky')).status, 200);
});

test('gate: 429 blocks every key until Retry-After, and the block persists', async () => {
  let t = 0;
  const store = new Map();
  const storage = { get: async k => store.get(k), put: async (k, v) => { store.set(k, v); } };
  const up = fakeUpstream([{ status: 429, headers: { 'Retry-After': '600', 'X-RateLimit-Remaining-Month': '0' } }]);
  const gate = createGate({ fetchImpl: up.fetchImpl, apiKey: 'k', now: () => t, storage });
  assert.equal((await gate.get('u', 'a')).status, 429);
  const blocked = await gate.get('u', 'b');
  assert.equal(blocked.cache, 'BLOCKED'); assert.equal(blocked.quota, 0);
  assert.equal(up.calls.length, 1);
  /* a fresh gate (object evicted and recreated) still honours the block */
  const gate2 = createGate({ fetchImpl: up.fetchImpl, apiKey: 'k', now: () => t + 1000, storage });
  assert.equal((await gate2.get('u', 'c')).cache, 'BLOCKED');
  t = 600_001;
  const gate3 = createGate({ fetchImpl: up.fetchImpl, apiKey: 'k', now: () => t, storage });
  assert.equal((await gate3.get('u', 'd')).status, 200);
});

test('gate: network failure is a 502 answer, not a thrown error', async () => {
  const gate = createGate({ fetchImpl: async () => { throw new TypeError('network'); }, apiKey: 'k' });
  assert.equal((await gate.get('u', 'a')).status, 502);
});

test('trains-between: known station pairs only, cached for a day', async () => {
  assert.ok(matchRoute('/trains/between/ADH/CCG'));
  assert.equal(matchRoute('/trains/between/ADH/ADH'), null);
  assert.equal(matchRoute('/trains/between/ADH/ZZZZ'), null);
  assert.equal(matchRoute('/trains/between/NDLS/CCG'), null);    // not a Mumbai suburban station
  assert.equal(matchRoute('/trains/between/ADH/CCG').route.ttlS, 86400);
  let t = 0;
  const calls = [];
  const gate = createGate({ fetchImpl: async u => { calls.push(u); return new Response('{"ok":1}', { status: 200 }); }, apiKey: 'k', now: () => t });
  await gate.get('u', 'between', 86400);
  t = 23 * 3600 * 1000;
  assert.equal((await gate.get('u', 'between', 86400)).cache, 'HIT');
  assert.equal(calls.length, 1);
});
