import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../proxy/worker.js';
import { escapeHTML } from '../js/utils/dataUtils.js';
import { nextDepartureAt } from '../js/utils/timeUtils.js';

const origin = 'https://traintrack.invalid';
const base = 'https://worker.example/proxy/v1';
const route = '/lookup/search/stations?q=Delhi';
function request(path = route, options = {}) {
  return new Request(base + path, { headers: { Origin: origin }, ...options });
}
test('worker accepts the Android origin and answers preflight without a secret', async () => {
  const result = await worker.fetch(request(route, { method: 'OPTIONS' }), {});
  assert.equal(result.status, 204);
  assert.equal(result.headers.get('access-control-allow-origin'), origin);
});
test('worker rejects unconfigured, unsupported and malformed requests', async () => {
  for (const [input, expected] of [
    [request(), 503], [request(route, {headers: { Origin: 'https://other.example' }}), 403],
    [request('/unknown'), 404], [request(route + '&q=Mumbai'), 400],
    [request('/journeys/plan', {method: 'POST', body: '{'}), 400],
    [request('/journeys/plan', {method: 'POST', body: 'x'.repeat(4097)}), 413],
    [request('/journeys/overlay', {method: 'POST', body: '{"pairs":[]}'}), 400],
  ]) assert.equal((await worker.fetch(input, {})).status, expected);
});
test('edge limiter returns actionable retry timing', async () => {
  const env = {RAILRADAR_API_KEY: 'fixture', RAILRADAR_LIMITER: {limit: async () => ({ success: false })}};
  const result = await worker.fetch(request(), env);
  assert.equal(result.status, 429);
  assert.equal(result.headers.get('retry-after'), '60');
});
test('planner forwards canonical inputs and the server credential only to the provider', async t => {
  const body = {stops: ['NDLS', 'MMCT'], maxTransfers: 1, maxItineraries: 8};
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.railradar.in/v1/journeys/plan');
    assert.equal(init.redirect, 'error');
    assert.deepEqual(JSON.parse(init.body), body);
    assert.equal(init.headers.Authorization, 'Bearer fixture');
    return Response.json({success: true, data: []});
  });
  const result = await worker.fetch(request('/journeys/plan', {method: 'POST', body: JSON.stringify(body)}), {RAILRADAR_API_KEY: 'fixture'});
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await result.json(), {success: true, data: []});
});
test('provider outage and timeout produce recoverable errors', async t => {
  for (const [name, expected] of [['TypeError',502], ['TimeoutError',504]]) {
    const mock = t.mock.method(globalThis, 'fetch', async () => { throw new DOMException('fixture', name); });
    assert.equal((await worker.fetch(request(), {RAILRADAR_API_KEY: 'fixture'})).status, expected);
    mock.mock.restore();
  }
});
test('rendered provider values are escaped after coercion', () => {
  assert.equal(escapeHTML(['<unknown>']), '&lt;unknown&gt;');
  assert.equal(escapeHTML(0), '0');
});
test('midnight Mumbai departures roll to the next local date', () => {
  const now = new Date('2026-11-29T18:29:00Z');
  assert.equal(nextDepartureAt('00:01',now), Date.parse('2026-11-29T18:31:00Z'));
});

test('client handles provider responses, caching and retry cooldown', async t => {
  // Use the real HTTP adapter with deterministic responses and no provider quota.
  const fake = t.mock.method(globalThis, 'fetch');
  Object.defineProperty(globalThis, 'document', {value:{documentElement:{dataset:{}}}, configurable:true});
  t.after(() => { delete globalThis.document; });
  Object.defineProperty(navigator, 'onLine', {value:true, configurable:true});
  t.after(() => { delete navigator.onLine; });
  const { railRequest } = await import('../js/railradar.js');
  for (const [code, expected] of [[400,/No data/], [401,/access/], [403,/access/],
    [404,/No data/], [405,/support/], [422,/No data/], [500,/temporarily/]]) {
    fake.mock.mockImplementation(async () => Response.json({error:{message:'No data'}}, {status:code}));
    await assert.rejects(railRequest('/fixture'), expected);
  }
  fake.mock.mockImplementation(async () => new Response('invalid JSON'));
  await assert.rejects(railRequest('/fixture'), /temporarily/);
  fake.mock.mockImplementation(async () => Response.json({success:true,data:['ok']}));
  const result = await railRequest('/fixture');
  fake.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.deepEqual(await railRequest('/fixture'), result);
  await assert.rejects(railRequest('/fixture', {refresh:true}), /connection/);
  fake.mock.mockImplementation(async () => Response.json({}, {status:429, headers:{'Retry-After':'10'}}));
  await assert.rejects(railRequest('/other'), /request limit/);
  const count = fake.mock.callCount();
  await assert.rejects(railRequest('/another'), /request limit/);
  assert.equal(fake.mock.callCount(), count);
});
