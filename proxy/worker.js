/**
 * TrainTrack — Cloudflare Worker CORS Proxy
 * Forwards browser requests to the RailRadar API (https://railradar.in/docs),
 * adding CORS headers and the API key.
 *
 * Environment variables (set via Cloudflare dashboard, never in code):
 *   RAILRADAR_API_KEY  — your RailRadar API key
 *
 * Quota protection — the key's plan has a small monthly quota that every
 * TrainTrack user shares, so the proxy:
 *   - only forwards the two endpoints the app uses (ROUTES below);
 *   - caches each successful answer for CACHE_TTL_S, so all users asking
 *     about the same station or train share one upstream request;
 *   - remembers a 429 from RailRadar and stops calling upstream until
 *     Retry-After (or QUOTA_BACKOFF_S) has passed;
 *   - rate limits each IP to RATE_LIMIT_REQUESTS per minute.
 *
 * Security:
 *   - Only allows requests from ALLOWED_ORIGINS
 *   - API key never exposed to client
 */

const ALLOWED_ORIGINS = [
  'https://oshwetank.github.io',
  'http://localhost:3000',   // local dev
  'http://localhost:3737',   // local dev (CONTEXT.md: npx serve . --listen 3737)
  'http://127.0.0.1:5500',  // Live Server dev
];

const RAILRADAR_BASE = 'https://api.railradar.in/v1';

/* Endpoints the app may call, as paths after /proxy. Anything else is 404. */
const ROUTES = [
  /* Live station board: /v1/stations/{code}/live?hours=2 */
  { re: /^\/stations\/([A-Za-z0-9_]{1,10})\/live$/, params: ['hours'],
    build: m => `/stations/${m[1].toUpperCase()}/live` },
  /* Live running status for one train: /v1/trains/{number}/live */
  { re: /^\/trains\/([0-9A-Za-z_-]{1,20})\/live$/, params: ['haltsOnly'],
    build: m => `/trains/${encodeURIComponent(m[1])}/live` },
];

const CACHE_TTL_S     = 120;   /* share one upstream answer for 2 minutes */
const QUOTA_BACKOFF_S = 1800;  /* after a 429 with no Retry-After */

const RATE_LIMIT_REQUESTS = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

// In-memory stores (per Worker isolate; reset when the isolate restarts)
const rateLimitMap = new Map();
const memCache     = new Map();   /* cacheKey → { body, expires } */
let   upstreamBlockedUntil = 0;   /* epoch ms; set when RailRadar returns 429 */
let   lastQuota = null;           /* last X-RateLimit-Remaining-Month seen */

function isRateLimited(ip) {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateLimitMap.set(ip, { count: 1, windowStart: now });
    return false;
  }

  entry.count++;
  if (entry.count > RATE_LIMIT_REQUESTS) return true;
  return false;
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Expose-Headers': 'X-TrainTrack-Cache, X-RateLimit-Remaining-Month, Retry-After',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function errorResponse(status, message, origin, extra = {}) {
  return new Response(
    JSON.stringify({ error: message, status }),
    {
      status,
      headers: {
        'Content-Type': 'application/json',
        ...corsHeaders(origin),
        ...extra,
      },
    }
  );
}

function jsonResponse(body, origin, cacheState) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': `public, max-age=${CACHE_TTL_S}`,
    'X-TrainTrack-Cache': cacheState,
    ...corsHeaders(origin),
  };
  if (lastQuota != null) headers['X-RateLimit-Remaining-Month'] = String(lastQuota);
  return new Response(body, { status: 200, headers });
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const url = new URL(request.url);

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      if (!ALLOWED_ORIGINS.includes(origin)) {
        return new Response('Forbidden', { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    // Only allow GET
    if (request.method !== 'GET') {
      return errorResponse(405, 'Method not allowed', origin);
    }

    // Validate origin
    if (!ALLOWED_ORIGINS.includes(origin)) {
      return errorResponse(403, 'Origin not allowed', origin);
    }

    // Only the endpoints the app uses, with only their known parameters
    const path  = url.pathname.replace(/^\/proxy/, '');
    let match = null;
    const route = ROUTES.find(r => (match = path.match(r.re)));
    if (!route) {
      return errorResponse(404, 'Unknown endpoint', origin);
    }
    const search = new URLSearchParams();
    route.params.forEach(p => { if (url.searchParams.has(p)) search.set(p, url.searchParams.get(p)); });
    const qs = search.toString();
    const upstreamPath = route.build(match);
    const upstreamUrl = `${RAILRADAR_BASE}${upstreamPath}${qs ? '?' + qs : ''}`;

    // Shared cache: memory first, then the Cloudflare cache
    const cacheKey = new Request(`https://traintrack-cache.invalid${upstreamPath}?${qs}`);
    const mem = memCache.get(cacheKey.url);
    if (mem && mem.expires > Date.now()) return jsonResponse(mem.body, origin, 'HIT');
    const edge = caches?.default ? await caches.default.match(cacheKey).catch(() => null) : null;
    if (edge) {
      const body = await edge.text();
      memCache.set(cacheKey.url, { body, expires: Date.now() + CACHE_TTL_S * 1000 });
      return jsonResponse(body, origin, 'HIT');
    }

    // Quota exhausted recently — don't spend more requests
    if (Date.now() < upstreamBlockedUntil) {
      const wait = Math.ceil((upstreamBlockedUntil - Date.now()) / 1000);
      return errorResponse(429, 'Live data quota exhausted', origin, { 'Retry-After': String(wait) });
    }

    // Rate limiting by IP (cache hits above are free)
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (isRateLimited(ip)) {
      return errorResponse(429, 'Rate limit exceeded. Max 60 requests per minute.', origin, { 'Retry-After': '60' });
    }

    // Forward to RailRadar with API key
    let upstreamResponse;
    try {
      upstreamResponse = await fetch(upstreamUrl, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${env.RAILRADAR_API_KEY}`,
          'Accept': 'application/json',
          'User-Agent': 'TrainTrack-PWA/1.6',
        },
        signal: AbortSignal.timeout(8000),
      });
    } catch (err) {
      if (err.name === 'TimeoutError') {
        return errorResponse(504, 'RailRadar API timed out', origin);
      }
      return errorResponse(502, 'RailRadar API unreachable', origin);
    }

    const remaining = upstreamResponse.headers.get('X-RateLimit-Remaining-Month');
    if (remaining != null) lastQuota = Number(remaining);

    if (upstreamResponse.status === 429) {
      const retry = Number(upstreamResponse.headers.get('Retry-After')) || QUOTA_BACKOFF_S;
      upstreamBlockedUntil = Date.now() + retry * 1000;
      return errorResponse(429, 'Live data quota exhausted', origin, { 'Retry-After': String(retry) });
    }

    // Pass through other non-200 responses as structured errors
    if (!upstreamResponse.ok) {
      return errorResponse(
        upstreamResponse.status,
        `RailRadar returned ${upstreamResponse.status}`,
        origin
      );
    }

    const body = await upstreamResponse.text();
    memCache.set(cacheKey.url, { body, expires: Date.now() + CACHE_TTL_S * 1000 });
    if (caches?.default) {
      const toCache = new Response(body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_TTL_S}` },
      });
      ctx?.waitUntil?.(caches.default.put(cacheKey, toCache).catch(() => {}));
    }
    return jsonResponse(body, origin, 'MISS');
  },
};
