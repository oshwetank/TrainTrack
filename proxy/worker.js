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
 *   - only forwards the two endpoints the app uses (ROUTES below), and only
 *     for station codes the app knows (KNOWN_STATIONS);
 *   - shares one upstream request between concurrent callers (coalesce);
 *   - caches each answer — 200s for CACHE_TTL_S, 400/404s for NEGATIVE_TTL_S —
 *     so repeated questions don't reach RailRadar;
 *   - remembers a 429 from RailRadar and stops calling upstream until
 *     Retry-After (or QUOTA_BACKOFF_S) has passed;
 *   - rate limits each IP to RATE_LIMIT_REQUESTS per minute.
 * All in-memory maps are bounded (MAX_ENTRIES, oldest evicted first).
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

/* Suburban station codes the app can ask about: every station in
   schedules.json on the Western, Central, Harbour and Trans-Harbour lines,
   with Harbour "_H" codes mapped to real codes (liveStationCode() in
   js/utils/dataUtils.js). Regenerate if those station lists change. */
export const KNOWN_STATIONS = new Set([
  'ADH', 'AIRL', 'BA', 'BCL', 'BEPR', 'BIV', 'BND', 'BOR', 'BSR', 'BVI', 'BY', 'BYR', 'CCG', 'CHBTI',
  'CHG', 'CLA', 'CMBR', 'CRY', 'CSMT', 'CTGN', 'CYR', 'DDR', 'DI', 'DIC', 'DIVA', 'DKRD', 'DR', 'DRD',
  'DTVL', 'DVA', 'GC', 'GMN', 'GNSL', 'GTB', 'GTR', 'GV', 'GVHN', 'JNJ', 'JOS', 'KC', 'KHAG', 'KHAP',
  'KHAR', 'KHPI', 'KILE', 'KJMG', 'KJT', 'KLV', 'KLVA', 'KNDS', 'KOPR', 'KPKK', 'KSRA', 'KYN', 'MBQ',
  'MDD', 'MEL', 'MIRA', 'MLND', 'MM', 'MNKD', 'MNSV', 'MRU', 'MSD', 'MTG', 'MX', 'NEU', 'NHU', 'NIG',
  'NIIJ', 'NRL', 'NSP', 'PBHD', 'PL', 'PLG', 'PNVL', 'PR', 'RABE', 'RMAR', 'RRD', 'SAH', 'SHLU', 'SIN',
  'SNPD', 'SNRD', 'STC', 'SVE', 'SWDV', 'THK', 'TLNG', 'TNA', 'TRBE', 'TRGR', 'UOI', 'VGI', 'VGN', 'VK',
  'VLP', 'VR', 'VSH', 'VTN', 'VVH', 'WDL',
]);

/* Endpoints the app may call, as paths after /proxy. Anything else is 404. */
export const ROUTES = [
  /* Live station board: /v1/stations/{code}/live?hours=2 */
  { re: /^\/stations\/([A-Za-z0-9_]{1,10})\/live$/, params: ['hours'],
    allow: m => KNOWN_STATIONS.has(m[1].toUpperCase()),
    build: m => `/stations/${m[1].toUpperCase()}/live` },
  /* Live running status for one train: /v1/trains/{number}/live */
  { re: /^\/trains\/([0-9A-Za-z_-]{1,20})\/live$/, params: ['haltsOnly'],
    allow: () => true,
    build: m => `/trains/${encodeURIComponent(m[1])}/live` },
];

const CACHE_TTL_S     = 120;   /* share one upstream answer for 2 minutes */
const NEGATIVE_TTL_S  = 600;   /* remember 400/404 answers for 10 minutes */
const QUOTA_BACKOFF_S = 1800;  /* after a 429 with no Retry-After */
const MAX_ENTRIES     = 500;   /* bound for every in-memory map */

const RATE_LIMIT_REQUESTS = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;

/* ── Pure helpers (exported for tests) ──────────────────────────────────── */

/** Map with per-entry expiry and a size bound (oldest inserted evicted first) */
export function createTtlCache(max = MAX_ENTRIES) {
  const map = new Map();
  return {
    get(key, now = Date.now()) {
      const e = map.get(key);
      if (!e) return null;
      if (e.expires <= now) { map.delete(key); return null; }
      return e.value;
    },
    set(key, value, ttlMs, now = Date.now()) {
      map.delete(key);                       /* re-insert to refresh its age */
      map.set(key, { value, expires: now + ttlMs });
      while (map.size > max) map.delete(map.keys().next().value);
    },
    get size() { return map.size; },
  };
}

/** Run fn once per key at a time; concurrent callers share its promise */
export function coalesce(inflight, key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const p = Promise.resolve().then(fn).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Find the route for a proxied path; null when unknown or not allowed */
export function matchRoute(path) {
  for (const route of ROUTES) {
    const m = path.match(route.re);
    if (m) return route.allow(m) ? { route, match: m } : null;
  }
  return null;
}

// In-memory stores (per Worker isolate; reset when the isolate restarts)
const rateLimits = createTtlCache(MAX_ENTRIES);   /* ip → { count } per window */
const answers    = createTtlCache(MAX_ENTRIES);   /* cacheKey → { status, body } */
const inflight   = new Map();                     /* cacheKey → Promise<answer> */
let   upstreamBlockedUntil = 0;   /* epoch ms; set when RailRadar returns 429 */
let   lastQuota = null;           /* last X-RateLimit-Remaining-Month seen */

function isRateLimited(ip) {
  const entry = rateLimits.get(ip);
  if (!entry) {
    rateLimits.set(ip, { count: 1 }, RATE_LIMIT_WINDOW_MS);
    return false;
  }
  entry.count++;
  return entry.count > RATE_LIMIT_REQUESTS;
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

function answerResponse(answer, origin, cacheState) {
  if (answer.status !== 200) {
    return errorResponse(answer.status, `RailRadar returned ${answer.status}`, origin, { 'X-TrainTrack-Cache': cacheState });
  }
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': `public, max-age=${CACHE_TTL_S}`,
    'X-TrainTrack-Cache': cacheState,
    ...corsHeaders(origin),
  };
  if (lastQuota != null) headers['X-RateLimit-Remaining-Month'] = String(lastQuota);
  return new Response(answer.body, { status: 200, headers });
}

/* One upstream request → { status, body } or a thrown error carrying the
   response to send. 200/400/404 answers are cached. */
async function fetchUpstream(upstreamUrl, cacheKey, env, ctx) {
  let res;
  try {
    res = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${env.RAILRADAR_API_KEY}`,
        'Accept': 'application/json',
        'User-Agent': 'TrainTrack-PWA/1.8',
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    return { status: err.name === 'TimeoutError' ? 504 : 502, body: null };
  }

  const remaining = res.headers.get('X-RateLimit-Remaining-Month');
  if (remaining != null) lastQuota = Number(remaining);

  if (res.status === 429) {
    const retry = Number(res.headers.get('Retry-After')) || QUOTA_BACKOFF_S;
    upstreamBlockedUntil = Date.now() + retry * 1000;
    return { status: 429, body: null, retryAfter: retry };
  }

  const body = res.ok ? await res.text() : null;
  const answer = { status: res.ok ? 200 : res.status, body };

  if (answer.status === 200) {
    answers.set(cacheKey.url, answer, CACHE_TTL_S * 1000);
    if (globalThis.caches?.default) {
      const toCache = new Response(body, {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${CACHE_TTL_S}` },
      });
      ctx?.waitUntil?.(caches.default.put(cacheKey, toCache).catch(() => {}));
    }
  } else if (answer.status === 400 || answer.status === 404) {
    answers.set(cacheKey.url, answer, NEGATIVE_TTL_S * 1000);
  }
  return answer;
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

    // Only the endpoints the app uses, known stations, known parameters
    const path = url.pathname.replace(/^\/proxy/, '');
    const found = matchRoute(path);
    if (!found) {
      return errorResponse(404, 'Unknown endpoint', origin);
    }
    const { route, match } = found;
    const search = new URLSearchParams();
    route.params.forEach(p => { if (url.searchParams.has(p)) search.set(p, url.searchParams.get(p)); });
    const qs = search.toString();
    const upstreamPath = route.build(match);
    const upstreamUrl = `${RAILRADAR_BASE}${upstreamPath}${qs ? '?' + qs : ''}`;

    // Shared cache: memory first, then the Cloudflare cache
    const cacheKey = new Request(`https://traintrack-cache.invalid${upstreamPath}?${qs}`);
    const mem = answers.get(cacheKey.url);
    if (mem) return answerResponse(mem, origin, 'HIT');
    const edge = globalThis.caches?.default ? await caches.default.match(cacheKey).catch(() => null) : null;
    if (edge) {
      const answer = { status: 200, body: await edge.text() };
      answers.set(cacheKey.url, answer, CACHE_TTL_S * 1000);
      return answerResponse(answer, origin, 'HIT');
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

    // One upstream request per key at a time; concurrent callers share it
    const answer = await coalesce(inflight, cacheKey.url, () => fetchUpstream(upstreamUrl, cacheKey, env, ctx));
    if (answer.status === 429) {
      return errorResponse(429, 'Live data quota exhausted', origin, { 'Retry-After': String(answer.retryAfter) });
    }
    if (answer.status === 502 || answer.status === 504) {
      return errorResponse(answer.status, answer.status === 504 ? 'RailRadar API timed out' : 'RailRadar API unreachable', origin);
    }
    return answerResponse(answer, origin, 'MISS');
  },
};
