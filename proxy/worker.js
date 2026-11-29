/** RailRadar requests are made with a Worker secret, never a browser credential. */
const ALLOWED_ORIGINS = new Set([
  'https://oshwetank.github.io',
  'https://traintrack.invalid',
  'http://localhost:3000',
  'http://127.0.0.1:5500',
]);

const TRAIN = '(?:[a-zA-Z0-9_-]|%20|%2[fF]){1,20}';
const STATION = '[a-zA-Z0-9_-]{1,15}';
const GET_ROUTES = [
  [new RegExp(`^/trains/between/${STATION}/${STATION}$`), ['date', 'category']],
  [/^\/trains\/exceptions(?:\/summary)?$/, ['type', 'date']],
  [new RegExp(`^/trains/${TRAIN}(?:/(?:live|delay|route|coaches)(?:/${STATION})?)?$`),
    ['haltsOnly', 'format', 'stops', 'date', 'includeCoordinates']],
  [new RegExp(`^/stations/${STATION}/(?:live|trains)$`), ['hours']],
  [/^\/lookup\/search\/(?:stations|trains)$/, ['q', 'limit']],
  [/^\/lookup\/trains\/local(?:\/cities)?$/, ['city']],
  [/^\/lookup\/trains\/(?:types|categories|filter)$/, ['category', 'type']],
];
const POST_ROUTES = new Set(['/journeys/plan', '/journeys/overlay']);
const requests = new Map();
const WINDOW_MS = 60_000;
const MAX_IPS = 1024;

function response(message, status, headers) {
  return Response.json({ success: false, error: { message } }, { status, headers });
}

function rateLimited(ip, limit) {
  const now = Date.now();
  let entry = requests.get(ip);
  if (!entry || entry.until <= now) {
    if (requests.size >= MAX_IPS) requests.delete(requests.keys().next().value);
    entry = { count: 0, until: now + WINDOW_MS };
    requests.set(ip, entry);
  }
  return ++entry.count > limit;
}

function validBody(path, body) {
  if (path === '/journeys/plan') {
    return Array.isArray(body?.stops) && body.stops.length >= 2 && body.stops.length <= 6 &&
      body.stops.every(stop => typeof stop === 'string' && /^[a-z0-9_-]{1,15}$/i.test(stop)) &&
      [0, 1, 2].includes(body.maxTransfers) && body.maxItineraries === 8 &&
      (!body.date || /^\d{4}-\d{2}-\d{2}$/.test(body.date)) &&
      Object.keys(body).every(key => ['stops', 'date', 'maxTransfers', 'maxItineraries'].includes(key));
  }
  return Array.isArray(body?.pairs) && body.pairs.length <= 20 && body.pairs.length > 0 &&
    body.pairs.every(pair => typeof pair?.train === 'string' && /^[a-z0-9 _/-]{1,20}$/i.test(pair.train) &&
      typeof pair.station === 'string' && /^[a-z0-9_-]{1,15}$/i.test(pair.station));
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') ?? '';
    if (!ALLOWED_ORIGINS.has(origin)) return response('Origin not allowed', 403);
    const headers = new Headers({
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Expose-Headers': 'Retry-After',
      'Access-Control-Max-Age': '86400',
      'Cache-Control': 'no-store',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const url = new URL(request.url);
    const path = url.pathname.startsWith('/proxy/v1/') ? url.pathname.slice('/proxy/v1'.length) : '';
    if (/%(?!2f|20)/i.test(path) || path.includes('..')) return response('Unknown RailRadar route', 404, headers);

    let upstreamBody;
    if (request.method === 'GET') {
      const match = GET_ROUTES.find(([route]) => route.test(path));
      if (!match) return response('Unknown RailRadar route', 404, headers);
      for (const [key, value] of url.searchParams) {
        if (!match[1].includes(key) || value.length > 60 || url.searchParams.getAll(key).length > 1) {
          return response('Unsupported query', 400, headers);
        }
      }
    } else if (request.method === 'POST' && POST_ROUTES.has(path) && !url.search) {
      const reader = request.body?.getReader();
      if (!reader) return response('Expected JSON body', 400, headers);
      let size = 0, json = '';
      const decoder = new TextDecoder();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 4096) {
            await reader.cancel();
            return response('Request too large', 413, headers);
          }
          json += decoder.decode(value, { stream: true });
        }
        const body = JSON.parse(json + decoder.decode());
        if (!validBody(path, body)) return response('Invalid planner input', 400, headers);
        upstreamBody = JSON.stringify(path === '/journeys/plan' ? body : {
          pairs: body.pairs.map(({ train, station }) => ({ train, station })),
        });
      } catch { return response('Expected JSON body', 400, headers); }
    } else {
      return response('Unknown RailRadar route', 404, headers);
    }

    if (!env.RAILRADAR_API_KEY) return response('RailRadar is not configured', 503, headers);
    const configuredLimit = Number(env.RAILRADAR_REQUESTS_PER_MINUTE);
    const limit = Number.isInteger(configuredLimit) && configuredLimit > 0 ? configuredLimit : 10;
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const limited = env.RAILRADAR_LIMITER
      ? !(await env.RAILRADAR_LIMITER.limit({ key: ip })).success
      : rateLimited(ip, limit);
    if (limited) {
      headers.set('Retry-After', '60');
      return response('RailRadar request limit reached', 429, headers);
    }
    try {
      const upstream = await fetch('https://api.railradar.in/v1' + path + url.search, {
        method: request.method,
        headers: {
          Authorization: `Bearer ${env.RAILRADAR_API_KEY}`,
          Accept: 'application/json',
          ...(upstreamBody ? { 'Content-Type': 'application/json' } : {}),
        },
        body: upstreamBody,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      headers.set('Content-Type', 'application/json');
      const retryAfter = upstream.headers.get('Retry-After');
      if (retryAfter) headers.set('Retry-After', retryAfter);
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch (error) {
      return response('RailRadar could not be reached', error.name === 'TimeoutError' ? 504 : 502, headers);
    }
  },
};
