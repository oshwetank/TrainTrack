/**
 * TrainTrack — Cloudflare Worker CORS Proxy
 * Forwards browser requests to the live train data supplier,
 * adding CORS headers and the API key.
 *
 * Environment variables (set via Cloudflare dashboard, never in code):
 *   RAILRADAR_API_KEY  — your live data key
 *   RAILCORE_API_KEY   — optional: a second supplier, asked only when the first
 *                        cannot answer (see backup.js). BACKUP_DAILY_LIMIT changes
 *                        its daily limit
 *
 * Quota protection — the key's plan has a small monthly quota that every
 * TrainTrack user shares, so the proxy:
 *   - only forwards the three endpoints the app uses (ROUTES below), and only
 *     for station codes the app knows (KNOWN_STATIONS);
 *   - sends every upstream call through ONE gate — a single, global Durable
 *     Object (RailRadarGate, binding GATE) — so that, across all Worker
 *     instances and data centres:
 *       · concurrent callers share one upstream request (coalesce);
 *       · answers are cached — 200s for CACHE_TTL_S, 400/404s for
 *         NEGATIVE_TTL_S — so repeated questions don't reach the live source;
 *       · after a 429 nothing calls upstream until Retry-After (or
 *         QUOTA_BACKOFF_S); this state survives the object being evicted;
 *   - asks the live source at most DAILY_LIMIT times a day (or the DAILY_LIMIT
 *     variable), whoever is asking, so nobody can use up the month at once;
 *   - gives ticket (PNR) checks their own, much smaller daily and per-person
 *     limits, so they can never use up the live trains; their answers are kept in
 *     memory only, for a few minutes, and are never written to storage;
 *   - ignores every query parameter: the question is fixed per route, so
 *     changing the address cannot get past the cache;
 *   - rate limits each IP to RATE_LIMIT_REQUESTS per minute.
 * All in-memory maps are bounded (MAX_ENTRIES, oldest evicted first).
 *
 * Security:
 *   - Only allows requests from ALLOWED_ORIGINS. That stops other websites, not
 *     programs, which can send any Origin: the limits above are the real guard
 *   - API key never exposed to client
 */

import { askBackup } from './backup.js';
import { people } from './people.js';
import { ownerPage } from './owner.js';
export { People, Usage } from './people.js';

const ALLOWED_ORIGINS = [
  'https://oshwetank.github.io',
  'capacitor://localhost', // the iPhone app
  'http://localhost:3737',   // local dev (CONTEXT.md: npx serve . --listen 3737)
];

const RAILRADAR_BASE = 'https://api.railradar.in/v1';

/* Station codes the app can ask about: every suburban station in data/local.json,
   plus a few older spellings. tests/proxy.test.mjs fails if one is missing. */
export const KNOWN_STATIONS = new Set([
  'ABH', 'ABY', 'ADH', 'AIRL', 'ASO', 'ATG', 'BA', 'BCL', 'BEPR', 'BIV', 'BMDR', 'BND', 'BOR', 'BSR', 'BUD',
  'BVI', 'BVS', 'BY', 'BYR', 'CCG', 'CHBTI', 'CHF', 'CHG', 'CLA', 'CMBR', 'CRD', 'CRY', 'CSMT', 'CTGN', 'CYR',
  'DDR', 'DI', 'DIC', 'DIGH', 'DIVA', 'DKRD', 'DLV', 'DR', 'DRD', 'DRGI', 'DTVL', 'DVA', 'GAVN', 'GC', 'GMN',
  'GNSL', 'GTB', 'GTBN', 'GTR', 'GV', 'GVHN', 'JNJ', 'JOS', 'KARP', 'KC', 'KCE', 'KDV', 'KE', 'KHAG', 'KHAP',
  'KHAR', 'KHPI', 'KILE', 'KJMG', 'KJRD', 'KJT', 'KLV', 'KLVA', 'KLY', 'KNDS', 'KOPR', 'KPHN', 'KPKK', 'KSRA', 'KYN', 'LWJ',
  'MANR', 'MBQ', 'MDD', 'MEL', 'MIRA', 'MLND', 'MM', 'MMCT', 'MNKD', 'MNSV', 'MRU', 'MSD', 'MTG', 'MTN', 'MX',
  'NESA', 'NEU', 'NHU', 'NIG', 'NIIJ', 'NRL', 'NSP', 'OMB', 'PBHD', 'PDI', 'PL', 'PLG', 'PNVL', 'PR', 'RABE',
  'RMAR', 'RRD', 'SAH', 'SEMK', 'SHAD', 'SHLU', 'SIN', 'SION', 'SNCR', 'SNPD', 'SNRD', 'STC', 'SVE', 'SWDK', 'SWDV',
  'THK', 'THS', 'TKNG', 'TLA', 'TLNG', 'TNA', 'TRBE', 'TRGR', 'TUH', 'ULNR', 'UOI', 'URAN', 'VDLR', 'VGI', 'VGN',
  'VK', 'VLDI', 'VLP', 'VR', 'VSD', 'VSH', 'VTN', 'VVH', 'WDL',
]);

/* Endpoints the app may call, as paths after /proxy. Anything else is 404. */
export const ROUTES = [
  /* Live station board: /v1/stations/{code}/live?hours=2 */
  { re: /^\/stations\/([A-Za-z0-9_]{1,10})\/live$/, query: '?hours=2',
    allow: m => KNOWN_STATIONS.has(m[1].toUpperCase()),
    build: m => `/stations/${m[1].toUpperCase()}/live` },
  /* Live running status for one train: /v1/trains/{number}/live */
  { re: /^\/trains\/(\d{5})\/live$/, query: '',
    allow: () => true,
    build: m => `/trains/${m[1]}/live` },
  /* One ticket, only when its owner asks: /v1/pnr/{10 digits} */
  { re: /^\/pnr\/(\d{10})$/, query: '', ticket: true,
    allow: () => true,
    build: m => `/pnr/${m[1]}` },
];

const CACHE_TTL_S     = 120;   /* share one upstream answer for 2 minutes */
const NEGATIVE_TTL_S  = 600;   /* remember 400/404 answers for 10 minutes */
const QUOTA_BACKOFF_S = 1800;  /* after a 429 with no Retry-After */
const DAILY_LIMIT     = 150;   /* questions to the live source per day, UTC */
const PNR_DAILY_LIMIT = 30;    /* of those, at most this many about tickets */
const BACKUP_DAILY = 90;       /* questions to the second source per day */
const DOWN_S = 300;            /* after a failure of the first, go straight to the second for 5 minutes */
const PNR_TTL_S       = 600;   /* a ticket's answer, in memory only */
const PNR_PER_PERSON  = 5;     /* ticket checks per address per 10 minutes: no guessing of numbers */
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
 * The single path to the live source. Holds the answer cache, in-flight requests
 * and quota backoff. Pure apart from the injected fetchImpl, clock and
 * (optional, persistent) storage, so it is unit-testable; RailRadarGate
 * runs exactly one instance of it for the whole deployment.
 * get() resolves to { status, body?, retryAfter?, cache, quota }.
 */
export function createGate({ fetchImpl, apiKey, now = () => Date.now(), storage = null, dailyLimit = DAILY_LIMIT, backupKey = '', backupLimit = BACKUP_DAILY }) {
  const answers  = createTtlCache(MAX_ENTRIES);
  const inflight = new Map();
  let blockedUntil = 0;
  let quota = null;
  let spent = { day: 0, n: 0, tickets: 0 };
  let loading = null;
  let spare = { day: 0, n: 0 }, spareUntil = 0, downUntil = 0;   /* the second source's own limits */

  /* Everyone waits for the same load, so nobody slips past a saved backoff. */
  const load = () => loading ??= storage ? restore() : Promise.resolve();
  async function restore() {
    spent = (await storage.get('spent')) ?? spent;
    blockedUntil = (await storage.get('blockedUntil')) ?? 0;
    spare = (await storage.get('spare')) ?? spare;
    spareUntil = (await storage.get('spareUntil')) ?? 0;
    quota = (await storage.get('quota')) ?? null;
  }

  async function upstream(url, key) {
    const day = Math.floor(now() / 86_400_000);
    const ticket = key.startsWith('/pnr/');
    if (spent.day !== day) spent = { day, n: 0, tickets: 0 };
    if (spent.n >= dailyLimit || (ticket && (spent.tickets || 0) >= PNR_DAILY_LIMIT)) return { status: 429, retryAfter: Math.ceil(((day + 1) * 86_400_000 - now()) / 1000) };
    spent.n++;
    if (ticket) spent.tickets = (spent.tickets || 0) + 1;
    await storage?.put('spent', spent);
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Accept': 'application/json',
          'User-Agent': 'TrainTrack-PWA/1.9',
        },
        signal: AbortSignal.timeout(backupKey ? 4500 : 8000)   /* the app waits 9 seconds in all */,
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
      const asked = Number(res.headers.get('Retry-After')), retry = asked > 0 ? Math.min(asked, 86_400) : QUOTA_BACKOFF_S;
      blockedUntil = now() + retry * 1000;
      await storage?.put('blockedUntil', blockedUntil);
      return { status: 429, retryAfter: retry };
    }

    const answer = res.ok ? { status: 200, body: await res.text() } : { status: res.status };
    if (answer.status === 200) answers.set(key, answer, (ticket ? PNR_TTL_S : CACHE_TTL_S) * 1000, now());
    else if (answer.status === 400 || answer.status === 404) answers.set(key, answer, NEGATIVE_TTL_S * 1000, now());
    return answer;
  }

  /* The second source, within its own limits. Null when it is off or cannot help. */
  async function second(key) {
    const day = Math.floor(now() / 86_400_000), ticket = key.startsWith('/pnr/');
    if (!backupKey || now() < spareUntil) return null;
    if (spare.day !== day) spare = { day, n: 0 };
    if (spare.n >= backupLimit) return null;
    spare.n++;
    await storage?.put('spare', spare);
    const a = await askBackup(fetchImpl, backupKey, key);
    if ([401, 402, 429].includes(a.status)) { spareUntil = now() + (a.status === 429 && a.retryAfter ? Math.min(a.retryAfter, 86_400) : QUOTA_BACKOFF_S) * 1000; await storage?.put('spareUntil', spareUntil); }
    if (a.status !== 200) return null;
    answers.set(key, a, (ticket ? PNR_TTL_S : CACHE_TTL_S) * 1000, now());
    return a;
  }
  /* First source, then the second if the first is blocked, down or refusing. "Not found" is an answer, not a failure. */
  async function either(url, key) {
    const blocked = now() < blockedUntil && { status: 429, retryAfter: Math.ceil((blockedUntil - now()) / 1000), cache: 'BLOCKED' };
    if (blocked || now() < downUntil) { const b = await second(key); if (b) return b; if (blocked) return blocked; }
    const a = await upstream(url, key);
    if ([200, 400, 404].includes(a.status)) { downUntil = 0; return a; }
    if (a.status !== 429) downUntil = now() + DOWN_S * 1000;
    return await second(key) || a;
  }

  return {
    async get(url, key) {
      await load();
      const hit = answers.get(key, now());
      if (hit) return { ...hit, cache: 'HIT', quota };
      const answer = await coalesce(inflight, key, () => either(url, key));
      return { cache: 'MISS', ...answer, quota };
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
      dailyLimit: Number(env.DAILY_LIMIT) || DAILY_LIMIT,
      backupKey: env.RAILCORE_API_KEY,
      backupLimit: Number(env.BACKUP_DAILY_LIMIT) || BACKUP_DAILY,
    });
  }

  async fetch(request) {
    const { url, key } = await request.json();
    return Response.json(await this.gate.get(url, key));
  }
}

/* Fallback when the GATE binding is missing (e.g. a local run without
   Durable Objects): one gate per isolate. */
let _localGate = null;
async function askGate(env, url, key) {
  if (env.GATE) {
    const stub = env.GATE.get(env.GATE.idFromName('railradar'));
    const res = await stub.fetch('https://gate.invalid/', { method: 'POST', body: JSON.stringify({ url, key }) });
    return res.json();
  }
  _localGate ??= createGate({ fetchImpl: (u, o) => fetch(u, o), apiKey: env.RAILRADAR_API_KEY, backupKey: env.RAILCORE_API_KEY });
  return _localGate.get(url, key);
}

// Per-isolate rate limits (approximate by design; quota protection is global)
const rateLimits = createTtlCache(MAX_ENTRIES);   /* ip → { count } per window */

const ticketLimits = createTtlCache(MAX_ENTRIES);
function tooManyTickets(ip) {
  const entry = ticketLimits.get(ip);
  if (!entry) { ticketLimits.set(ip, { count: 1 }, 600_000); return false; }
  return ++entry.count > PNR_PER_PERSON;
}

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
  if (!ALLOWED_ORIGINS.includes(origin)) return { 'Vary': 'Origin' };   /* never echo a stranger's address */
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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
        'X-Content-Type-Options': 'nosniff',
        ...corsHeaders(origin),
        ...extra,
      },
    }
  );
}

/* Turn a gate answer into the response the app sees */
function gateResponse(answer, origin, ticket) {
  const extra = { 'X-TrainTrack-Cache': answer.cache };
  if (answer.quota != null) extra['X-RateLimit-Remaining-Month'] = String(answer.quota);
  switch (answer.status) {
    case 200:
      return new Response(answer.body, {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': ticket ? 'no-store' : `public, max-age=${CACHE_TTL_S}`,
          ...corsHeaders(origin),
          ...extra,
        },
      });
    case 429:
      return errorResponse(429, 'Live data quota exhausted', origin, { ...extra, 'Retry-After': String(answer.retryAfter) });
    case 502:
      return errorResponse(502, 'Live source unreachable', origin, extra);
    case 504:
      return errorResponse(504, 'Live source timed out', origin, extra);
    default:
      return errorResponse(answer.status, `Live source returned ${answer.status}`, origin, extra);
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

    // The owner's own page: a password, not an app address, opens it
    if (url.pathname === '/owner' || url.pathname.startsWith('/owner/')) return ownerPage(request, env, url);

    if (request.method !== 'GET' && request.method !== 'POST') {
      return errorResponse(405, 'Method not allowed', origin);
    }

    // Validate origin
    if (!ALLOWED_ORIGINS.includes(origin)) {
      return errorResponse(403, 'Origin not allowed', origin);
    }

    // Only the endpoints the app uses and known stations; parameters are ours
    const path = url.pathname.replace(/^\/proxy/, '');
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (/^\/(join|use)(\/|$)/.test(path)) {
      if (isRateLimited(ip)) return errorResponse(429, 'Too many requests', origin, { 'Retry-After': '60' });
      try {
        const a = await people(request, env, path, ip); if (!a) return errorResponse(404, 'Unknown endpoint', origin);
        return new Response(JSON.stringify(a), { status: a.status, headers: { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...corsHeaders(origin) } });
      } catch { return errorResponse(502, 'Not available now', origin); }
    }
    if (request.method !== 'GET') return errorResponse(405, 'Method not allowed', origin);
    const found = matchRoute(path);
    if (!found) {
      return errorResponse(404, 'Unknown endpoint', origin);
    }
    const { route, match } = found;
    const upstreamPath = route.build(match);
    const upstreamUrl = `${RAILRADAR_BASE}${upstreamPath}${route.query}`;

    // Rate limiting by IP
    if (isRateLimited(ip)) {
      return errorResponse(429, 'Rate limit exceeded. Max 60 requests per minute.', origin, { 'Retry-After': '60' });
    }

    if (route.ticket && tooManyTickets(ip)) {
      return errorResponse(429, 'Too many ticket checks. Try again in 10 minutes.', origin, { 'Retry-After': '600' });
    }

    // Everything else — cache, shared requests, quota backoff — is global
    try {
      return gateResponse(await askGate(env, upstreamUrl, upstreamPath), origin, route.ticket);
    } catch {
      return errorResponse(502, 'Live data gate unavailable', origin);
    }
  },
};
