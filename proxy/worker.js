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
 *   - sends every upstream call through ONE gate — a single, global Durable
 *     Object (RailRadarGate, binding GATE) — so that, across all Worker
 *     instances and data centres:
 *       · concurrent callers share one upstream request (coalesce);
 *       · answers are cached — 200s for CACHE_TTL_S, 400/404s for
 *         NEGATIVE_TTL_S — so repeated questions don't reach RailRadar;
 *       · after a 429 nothing calls upstream until Retry-After (or
 *         QUOTA_BACKOFF_S); this state survives the object being evicted;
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
  /* Timetable of trains between two stations (static, so cached for a day —
     every user shares one request per station pair per date):
     /v1/trains/between/{from}/{to}?type=local&date=YYYY-MM-DD */
  { re: /^\/trains\/between\/([A-Za-z0-9_]{1,10})\/([A-Za-z0-9_]{1,10})$/, params: ['type', 'date'],
    allow: m => KNOWN_STATIONS.has(m[1].toUpperCase()) && KNOWN_STATIONS.has(m[2].toUpperCase())
             && m[1].toUpperCase() !== m[2].toUpperCase(),
    build: m => `/trains/between/${m[1].toUpperCase()}/${m[2].toUpperCase()}`,
    ttlS: 24 * 60 * 60 },
];

const CACHE_TTL_S     = 120;   /* default: share one upstream answer for 2 minutes */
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

/**
 * The single path to RailRadar. Holds the answer cache, in-flight requests
 * and quota backoff. Pure apart from the injected fetchImpl, clock and
 * (optional, persistent) storage, so it is unit-testable; RailRadarGate
 * runs exactly one instance of it for the whole deployment.
 * get() resolves to { status, body?, retryAfter?, cache, quota }.
 */
export function createGate({ fetchImpl, apiKey, now = () => Date.now(), storage = null }) {
  const answers  = createTtlCache(MAX_ENTRIES);
  const inflight = new Map();
  let blockedUntil = 0;
  let quota = null;
  let loaded = !storage;

  async function load() {
    if (loaded) return;
    loaded = true;
    blockedUntil = (await storage.get('blockedUntil')) ?? 0;
    quota = (await storage.get('quota')) ?? null;
  }

  async function upstream(url, key, ttlS = CACHE_TTL_S) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Accept': 'application/json',
          'User-Agent': 'TrainTrack-PWA/1.9',
        },
        signal: AbortSignal.timeout(8000),
      });
    } catch (err) {
      return { status: err?.name === 'TimeoutError' ? 504 : 502 };
    }

    const remaining = res.headers.get('X-RateLimit-Remaining-Month');
    if (remaining != null) {
      quota = Number(remaining);
      await storage?.put('quota', quota);
    }

    if (res.status === 429) {
      const retry = Number(res.headers.get('Retry-After')) || QUOTA_BACKOFF_S;
      blockedUntil = now() + retry * 1000;
      await storage?.put('blockedUntil', blockedUntil);
      return { status: 429, retryAfter: retry };
    }

    const answer = res.ok ? { status: 200, body: await res.text() } : { status: res.status };
    if (answer.status === 200) answers.set(key, answer, ttlS * 1000, now());
    else if (answer.status === 400 || answer.status === 404) answers.set(key, answer, NEGATIVE_TTL_S * 1000, now());
    return answer;
  }

  return {
    async get(url, key, ttlS = CACHE_TTL_S) {
      await load();
      const hit = answers.get(key, now());
      if (hit) return { ...hit, cache: 'HIT', quota };
      if (now() < blockedUntil) {
        return { status: 429, retryAfter: Math.ceil((blockedUntil - now()) / 1000), cache: 'BLOCKED', quota };
      }
      const answer = await coalesce(inflight, key, () => upstream(url, key, ttlS));
      return { ...answer, cache: 'MISS', quota };
    },
  };
}

/** Durable Object hosting the one global gate (see wrangler.toml) */
export class RailRadarGate {
  constructor(ctx, env) {
    this.gate = createGate({
      fetchImpl: (url, opts) => fetch(url, opts),
      apiKey: env.RAILRADAR_API_KEY,
      storage: ctx.storage,
    });
  }

  async fetch(request) {
    const { url, key, ttlS } = await request.json();
    return Response.json(await this.gate.get(url, key, ttlS));
  }
}

/* Fallback when the GATE binding is missing (e.g. a local run without
   Durable Objects): one gate per isolate. */
let _localGate = null;
async function askGate(env, url, key, ttlS) {
  if (env.GATE) {
    const stub = env.GATE.get(env.GATE.idFromName('railradar'));
    const res = await stub.fetch('https://gate.invalid/', { method: 'POST', body: JSON.stringify({ url, key, ttlS }) });
    return res.json();
  }
  _localGate ??= createGate({ fetchImpl: (u, o) => fetch(u, o), apiKey: env.RAILRADAR_API_KEY });
  return _localGate.get(url, key, ttlS);
}

// Per-isolate rate limits (approximate by design; quota protection is global)
const rateLimits = createTtlCache(MAX_ENTRIES);   /* ip → { count } per window */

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

/* Turn a gate answer into the response the app sees */
function gateResponse(answer, origin) {
  const extra = { 'X-TrainTrack-Cache': answer.cache };
  if (answer.quota != null) extra['X-RateLimit-Remaining-Month'] = String(answer.quota);
  switch (answer.status) {
    case 200:
      return new Response(answer.body, {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${CACHE_TTL_S}`,
          ...corsHeaders(origin),
          ...extra,
        },
      });
    case 429:
      return errorResponse(429, 'Live data quota exhausted', origin, { ...extra, 'Retry-After': String(answer.retryAfter) });
    case 502:
      return errorResponse(502, 'RailRadar API unreachable', origin, extra);
    case 504:
      return errorResponse(504, 'RailRadar API timed out', origin, extra);
    default:
      return errorResponse(answer.status, `RailRadar returned ${answer.status}`, origin, extra);
  }
}

export default {
  async fetch(request, env) {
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

    // Rate limiting by IP
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (isRateLimited(ip)) {
      return errorResponse(429, 'Rate limit exceeded. Max 60 requests per minute.', origin, { 'Retry-After': '60' });
    }

    // Everything else — cache, shared requests, quota backoff — is global
    try {
      return gateResponse(await askGate(env, upstreamUrl, `${upstreamPath}?${qs}`, route.ttlS), origin);
    } catch {
      return errorResponse(502, 'Live data gate unavailable', origin);
    }
  },
};
