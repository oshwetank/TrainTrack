import { timeoutSignal } from './utils/dataUtils.js';

const BASE = 'https://traintrack-proxy.oshwetank.workers.dev/proxy/v1';
const cache = new Map();
const MAX_CACHE_ENTRIES = 100;
let retryAt = 0;

const network = async (path, body) => fetch(BASE + path, {
  method: body ? 'POST' : 'GET',
  headers: body ? { 'Content-Type': 'application/json' } : undefined,
  body: body ? JSON.stringify(body) : undefined,
  cache: 'no-store',
  signal: timeoutSignal(10_000),
});

export async function railRequest(path, { body, refresh = false } = {}) {
  if (!navigator.onLine && document.documentElement.dataset.railradarDemo !== 'true') throw new Error('You’re offline. Home still has the bundled timetable.');
  const key = path + (body ? JSON.stringify(body) : '');
  const entry = cache.get(key);
  if (!refresh && entry && entry.expires > Date.now()) return entry.value;
  if (Date.now() < retryAt) throw new Error('RailRadar’s request limit was reached. Try again later.');

  let response;
  try { response = await network(path, body); }
  catch { throw new Error('Couldn’t reach RailRadar. Check your connection and try again.'); }

  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success !== true || !('data' in payload)) {
    if (response.status === 429) {
      const header = response.headers.get('Retry-After');
      const seconds = header && Number(header);
      retryAt = Number.isFinite(seconds) && seconds > 0 ? Date.now() + seconds * 1000
        : Date.parse(header) || Date.now() + 60_000;
      throw new Error('RailRadar’s request limit was reached. Try again later.');
    }
    if (response.status === 401 || response.status === 403) throw new Error('RailRadar access is unavailable for this request.');
    if (response.status === 405) throw new Error('The online RailRadar connection does not support this action yet.');
    if (response.status === 422) throw new Error(payload?.error?.message || 'No service runs for the selected date.');
    if (response.status === 400 || response.status === 404) {
      const error = new Error(payload?.error?.message || 'RailRadar has no data for that selection.');
      error.status = response.status;
      throw error;
    }
    throw new Error('RailRadar data is temporarily unavailable. Try again.');
  }

  const value = { data: payload.data, meta: payload.meta ?? {} };
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  const lifetime = /\/(?:live|exceptions)(?:[/?]|$)/.test(path) ? 60_000 : 300_000;
  cache.set(key, { value, expires: Date.now() + lifetime });
  return value;
}
