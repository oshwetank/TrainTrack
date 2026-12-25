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
  const data = JSON.parse(readFileSync(new URL('../data/local.json', import.meta.url)));
  const missing = data.st.map(s => s[0]).filter(c => !c.includes('-') && !KNOWN_STATIONS.has(c));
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

/* ── The whole server, attacked the way a stranger would ──────────────── */
import worker, { RailRadarGate, ROUTES } from '../proxy/worker.js';

function server({ limit } = {}) {
  const asked = [], kept = new Map(), real = globalThis.fetch;
  globalThis.fetch = async (url, o) => { asked.push([url, o.headers.Authorization]); return new Response('{"data":{}}', { headers: { 'X-RateLimit-Remaining-Month': '400' } }); };
  const env = { RAILRADAR_API_KEY: 'test-key', DAILY_LIMIT: limit }, storage = { get: async k => kept.get(k), put: async (k, v) => { kept.set(k, structuredClone(v)); } };
  let gate = new RailRadarGate({ storage }, env); env.GATE = { idFromName: n => n, get: () => ({ fetch: (u, o) => gate.fetch(new Request(u, o)) }) };
  const call = (path, { origin = 'https://oshwetank.github.io', ip = '1.1.1.1', method = 'GET' } = {}) => worker.fetch(new Request(`https://w.dev/proxy${path}`, { method, headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': ip } }), env);
  return { asked, call, restart() { gate = new RailRadarGate({ storage }, env); }, end() { globalThis.fetch = real; } };
}
test('changing the address cannot get past the cache or reach other data', async () => {
  const s = server();
  try {
    for (const q of ['', '?hours=2', '?hours=1', '?hours=99999', '?x=1', '?hours=2&hours=3', '?apiKey=1']) assert.equal((await s.call(`/stations/BVI/live${q}`, { ip: '2.2.2.2' })).status, 200);
    assert.deepEqual(s.asked, [['https://api.railradar.in/v1/stations/BVI/live?hours=2', 'Bearer test-key']]);
    for (const p of ['/trains/1/live', '/trains/abcde/live', '/trains/900010/live', '/trains/90001/live/x', '/trains/90001%2F..%2Fme/live', '/trains/..%2F..%2Fkeys/live', '/stations/BVI%3Fa/live', '/../v1/account', '//evil.example/live', '/']) assert.equal((await s.call(p, { ip: '2.2.2.3' })).status, 404, p);
    assert.equal(s.asked.length, 1);
  } finally { s.end(); }
});
test('strangers are refused and no address or key is echoed', async () => {
  const s = server();
  try {
    for (const origin of ['https://evil.example', 'https://oshwetank.github.io.evil.example', 'null', 'http://oshwetank.github.io', '']) { const r = await s.call('/stations/BVI/live', { origin, ip: '3.3.3.3' }); assert.equal(r.status, 403); assert.equal(r.headers.get('Access-Control-Allow-Origin'), null); }
    assert.equal((await s.call('/stations/BVI/live', { method: 'POST', ip: '3.3.3.3' })).status, 405); assert.equal(s.asked.length, 0);
    const r = await s.call('/stations/ADH/live', { ip: '3.3.3.4' }); assert.ok(!JSON.stringify([...r.headers]).includes('test-key') && !(await r.text()).includes('test-key'));
  } finally { s.end(); }
});
test('a flood of different trains from many addresses stops at the daily limit, even after a restart', async () => {
  const s = server({ limit: 40 });
  try {
    const all = await Promise.all(Array.from({ length: 5000 }, (_, i) => s.call(`/trains/${10000 + i}/live`, { ip: `10.${i >> 8 & 255}.${i & 255}.1` }))), n = c => all.filter(r => r.status === c).length;
    assert.equal(s.asked.length, 40); assert.equal(n(200), 40); assert.equal(n(429), 4960); s.restart();
    const late = await s.call('/trains/99999/live', { ip: '9.9.9.9' }); assert.equal(late.status, 429); assert.ok(+late.headers.get('Retry-After') > 0); assert.equal(s.asked.length, 40);
  } finally { s.end(); }
});
test('one address is slowed down after 60 requests a minute', async () => {
  const s = server();
  try { const r = []; for (let i = 0; i < 70; i++) r.push((await s.call('/stations/DDR/live', { ip: '7.7.7.7' })).status); assert.equal(r.filter(x => x === 200).length, 60); assert.equal(r.filter(x => x === 429).length, 10); assert.equal(s.asked.length, 1); } finally { s.end(); }
});

test('ticket checks: ten digits only, own daily limit, never stored, never cached by browsers', async () => {
  assert.equal(ROUTES.length, 3); for (const p of ['/pnr/123456789', '/pnr/12345678901', '/pnr/12345abcde', '/pnr/1234567890/x']) assert.equal(matchRoute(p), null);
  assert.ok(matchRoute('/pnr/1234567890')); let calls = 0; const saved = [], storage = { get: async () => null, put: async (k, v) => { saved.push(JSON.stringify([k, v])); } };
  const g = createGate({ apiKey: 'k', storage, now: () => 1e12, fetchImpl: async () => { calls++; return new Response('{"data":{"pnrNumber":"secret"}}', { status: 200 }); } });
  for (let i = 0; i < 60; i++) await g.get(`https://x/pnr/${1000000000 + i}`, `/pnr/${1000000000 + i}`);
  assert.equal(calls, 30); assert.equal((await g.get('https://x/trains/12951/live', '/trains/12951/live')).status, 200); assert.ok(!saved.join().includes('secret') && !saved.join().includes('1000000000'));
});
test('one address cannot try many ticket numbers', async () => {
  const old = globalThis.fetch; globalThis.fetch = async () => new Response('{}', { status: 200 });
  try { const ask = i => worker.fetch(new Request(`https://p/proxy/pnr/${2000000000 + i}`, { headers: { Origin: 'http://localhost:3737', 'CF-Connecting-IP': '9.9.9.9' } }), { RAILRADAR_API_KEY: 'k' }); const r = []; for (let i = 0; i < 8; i++) r.push(await ask(i));
    assert.equal(r[0].headers.get('Cache-Control'), 'no-store'); assert.deepEqual(r.map(x => x.status), [200, 200, 200, 200, 200, 429, 429, 429]); } finally { globalThis.fetch = old; }
});

/* ── The second source ─────────────────────────────────────────────────── */
import { readBoard, readFar, readRun, askPnr } from '../js/live.js';
const T = t => `2026-12-23T${t}:00+05:30`, OTHER = {
  '/stations/BVI/live': { station_code: 'BVI', trains: [
    { train_number: '90892', train_name: 'VR CCG LOCAL', source_station_code: 'VR', destination_station_code: 'CCG', scheduled_departure: T('20:40'), estimated_departure: T('20:52'), departure_delay_minutes: 12, timing_basis: 'live', platform_number: '5', start_date: '2026-12-23', status: 'ON_ROUTE' },
    { train_number: '12951', train_name: 'MMCT NDLS RAJ', source_station_code: 'MMCT', destination_station_code: 'NDLS', scheduled_departure: T('17:22'), estimated_departure: T('17:22'), departure_delay_minutes: 0, timing_basis: 'scheduled', start_date: '2026-12-23', status: 'NOT_STARTED' }] },
  '/trains/12951/live': { train_number: '12951', train_name: 'Mumbai Rajdhani', journey_date: '2026-12-23', status: 'RUNNING', delay_minutes: 7, last_reported_at: T('17:40'), current_station_code: 'BVI', current_station_name: 'Borivali', distance_covered_km: 30, stations: [
    { sequence: 1, station_code: 'MMCT', station_name: 'Mumbai Central', stop_type: 'ORIGIN', scheduled_departure: T('17:00'), actual_departure: T('17:05'), has_departed: true, distance_km: 0, platform_number: '1' },
    { sequence: 2, station_code: 'DDR', station_name: 'Dadar', stop_type: 'PASSING', is_stopping: false, scheduled_arrival: T('17:09'), distance_km: 6 },
    { sequence: 3, station_code: 'BVI', station_name: 'Borivali', stop_type: 'HALT', scheduled_arrival: T('17:22'), scheduled_departure: T('17:24'), actual_departure: T('17:31'), has_departed: true, distance_km: 30 },
    { sequence: 4, station_code: 'NDLS', station_name: 'New Delhi', stop_type: 'DESTINATION', scheduled_arrival: '2026-12-24T08:32:00+05:30', distance_km: 1384 }] },
  '/pnr/1234567890': { train_number: '12951', train_name: 'Mumbai Rajdhani', journey_date: '2026-12-23', class_code: '3A', chart_prepared: true, from_station: { station_code: 'BVI', station_name: 'Borivali' }, to_station: { station_code: 'NDLS', station_name: 'New Delhi' }, passengers: [{ booking_status: 'WL/4', current_status: 'CNF', state: 'CONFIRMED', coach: 'B2', berth_number: 21, berth_type: 'LB' }] },
};
function two(first, more = {}) {
  const calls = [], put = new Map(); let t = more.t || 0;
  const fetchImpl = async (u, o) => { const b = u.startsWith('https://ir.railcore.tech/v1'); calls.push([b ? 'second' : 'first', o.headers]); if (!b) { const r = first(); if (r === 'dead') throw new TypeError('network'); return new Response(r === 200 ? '{"data":{"from":1}}' : null, { status: r }); } if (more.second) return new Response(null, { status: more.second }); const d = OTHER[new URL(u).pathname.replace('/v1', '')]; return new Response(d ? JSON.stringify({ success: true, data: d }) : null, { status: d ? 200 : 404 }); };
  const storage = { get: async k => put.get(k), put: async (k, v) => { put.set(k, structuredClone(v)); } };
  return { calls, who: () => calls.map(c => c[0]).join(), at: x => { t = x; }, gate: createGate({ fetchImpl, apiKey: 'one', backupKey: more.key ?? 'two', backupLimit: more.limit ?? 90, now: () => t, storage }) };
}
test('second source: silent while the first works, and for "not found"', async () => {
  for (const s of [200, 404]) { const w = two(() => s); assert.equal((await w.gate.get('u', '/stations/BVI/live')).status, s); assert.equal(w.who(), 'first'); }
});
test('second source: steps in when the first is down, blocked or refusing, and each key goes only to its owner', async () => {
  for (const s of [429, 500, 503, 401, 403, 'dead']) {
    const w = two(() => s), a = await w.gate.get('u', '/stations/BVI/live'); assert.equal(a.status, 200, s); assert.equal(w.who(), 'first,second'); assert.equal(w.calls[0][1].Authorization, 'Bearer one'); assert.equal(JSON.stringify(w.calls[1][1]).includes('one'), false); assert.equal(w.calls[1][1]['X-RailCore-Key'], 'two');
    assert.equal((await w.gate.get('u', '/stations/BVI/live')).cache, 'HIT'); await w.gate.get('u', '/trains/12951/live'); assert.equal(w.who(), 'first,second,second', 'does not knock on a closed door');
  }
});
test('second source: when the first recovers it is used again; when both fail the first’s answer is given', async () => {
  let s = 503; const w = two(() => s); await w.gate.get('u', '/stations/BVI/live'); s = 200; w.at(301_000); assert.match((await w.gate.get('u', '/trains/12951/live')).body, /from/); assert.equal(w.who(), 'first,second,first');
  const x = two(() => 429, { second: 402 }), a = await x.gate.get('u', '/stations/BVI/live'); assert.equal(a.status, 429); assert.ok(a.retryAfter > 0); await x.gate.get('u', '/trains/12951/live'); assert.equal(x.who(), 'first,second', 'an empty second source is left alone');
  const n = two(() => 503, { key: '' }); assert.equal((await n.gate.get('u', '/stations/BVI/live')).status, 503); assert.equal(n.who(), 'first'); const l = two(() => 429, { limit: 1 }); await l.gate.get('u', '/stations/BVI/live'); assert.equal((await l.gate.get('u', '/trains/12951/live')).status, 429);
});
test('second source: the app reads its board, train and ticket like the first one’s', async () => {
  const w = two(() => 503), get = async k => JSON.parse((await w.gate.get('u', k)).body), b = await get('/stations/BVI/live'), L = readBoard(b), F = readFar(b);
  assert.deepEqual([L[0].no, L[0].src, L[0].dst, L[0].sched, L[0].delay, L[0].platform], ['90892', 'VR', 'CCG', 1240, 12, '5']); assert.equal(F[0].no, '12951'); assert.equal(F[0].delay, null, 'a timetable time is never called on time');
  const r = readRun(await get('/trains/12951/live'), 0); assert.deepEqual(r.stops.map(s => s.c), ['MMCT', 'BVI', 'NDLS']); assert.equal(r.late, 7); assert.equal(r.i, 1); assert.equal(r.running, true); assert.equal(r.stops[1].left, 1051); assert.equal(r.stops[2].arr, 1440 + 512);
  const real = globalThis.fetch, p = await get('/pnr/1234567890'); globalThis.fetch = async () => new Response(JSON.stringify(p)); try { assert.deepEqual(await askPnr('1234567890'), { no: '12951', name: 'Mumbai Rajdhani', from: { c: 'BVI', n: 'Borivali' }, to: { c: 'NDLS', n: 'New Delhi' }, date: '2026-12-23', cls: '3A', chart: true, seats: [{ s: 'CNF', c: 'B2', b: '21', t: 'LB', ok: 1 }] }); } finally { globalThis.fetch = real; }
});
