import { createTrainCard, createJourneyRow } from './components/trainCard.js';
import { initJourneyTracker, stopJourneyTracking } from './components/journeyTracker.js';
import { initBottomNav, showView, registerViewHooks } from './components/bottomNav.js';
import { initSearch, openStationSearch } from './components/searchUI.js';
import { getGreeting, calculateCountdown, formatClock } from './utils/timeUtils.js';
import {
  escapeHTML, timeoutSignal,
  normalizeSchedules, setStationNames, stationName,
  boardToTrains, liveStationCode, liveTrainToTrain,
  findJourneys, findDepartures, linesServing,
  compactBetween, betweenToJourneys, annotateWithBoard,
} from './utils/dataUtils.js';
import {
  resourceInitial, resourceReducer, usableData, shouldFetch, liveState as liveStateOf,
  createScheduler, alertInitial, alertStep, isFavourite, toggleFavourite,
  createSession,
} from './utils/stateMachines.js';

/**
 * TrainTrack - app.js
 * Mumbai Local Train Tracker · Phase 3: Bloom (PWA Resilience)
 *
 * Architecture: Single TrainTrack namespace, Vanilla JS (zero framework)
 * Strategy:    Stale-While-Revalidate - render schedules.json instantly,
 *              hydrate with RailRadar live data in background.
 *              Background Sync API for schedule refresh on reconnect.
 * Performance: All DOM mutations via requestAnimationFrame
 *              60-second live polling (paused on Page Visibility hidden)
 *              timeoutSignal(8000) on all outbound fetches
 *
 * Modules:
 *   TrainTrack.Config    - constants, API endpoints, cache keys
 *   TrainTrack.Store     - localStorage prefs/favs + IndexedDB schedule cache
 *   TrainTrack.API       - fetch wrapper with in-memory SWR cache
 *   TrainTrack.Search    - O(n) station prefix-match autocomplete
 *   TrainTrack.App       - bootstrap & event orchestration
 */

/* -------------------------------------------------------------------------- */
/* 0. NAMESPACE GUARD */
/* -------------------------------------------------------------------------- */
if (window.TrainTrack) {
  console.warn('[TrainTrack] app.js loaded more than once - skipping re-init.');
}

const TrainTrack = (() => {
  'use strict';

  /* =========================================================================
     1. CONFIG
     ========================================================================= */
  const Config = Object.freeze({
    VERSION: '2.0.0',

    /* Static dataset - served from same origin, always available */
    SCHEDULES_URL:    './schedules.json',
    DISRUPTIONS_URL:  './disruptions.json',

    /* Cloudflare Worker CORS proxy — forwards to railradar.in with API key */
    RAILRADAR_BASE: 'https://traintrack-proxy.oshwetank.workers.dev/proxy',

    /* How long (ms) before a live API response is considered stale.
       Long on purpose: the RailRadar plan's monthly quota is small. */
    CACHE_TTL_MS: 60_000,
    LIVE_TTL_MS: 5 * 60_000,
    LIVE_FAIL_BACKOFF_MS: 5 * 60_000,
    /* Use a cached board for up to this long when a refresh is not possible */
    LIVE_MAX_AGE_MS: 15 * 60_000,

    /* Polling interval for live hydration */
    POLL_INTERVAL_MS: 60_000,

    /* localStorage keys */
    LS_LINE:       'tt_line',
    LS_FROM:       'tt_from',
    LS_TO:         'tt_to',
    LS_FAVS:       'tt_favs',
    LS_CLOCK24:    'tt_clock24',
    LS_REFRESH:    'tt_autorefresh',
    LS_DISMISSED:  'tt_dismissed_disruptions',
    WALK_TIME_KEY: 'traintrack_walk_time',
    DEFAULT_WALK_TIME: 10,

    /* IndexedDB */
    IDB_NAME:    'traintrack-db',
    IDB_VERSION: 2,
    IDB_STORE:   'schedule-cache',

    /* All lines (suburban + metro) — used for station indexing */
    LINES: ['western', 'central', 'harbour', 'trans_harbour', 'metro_aqua', 'metro_red', 'metro_yellow'],

    /* Peak hour windows - 24-hour format */
    PEAK_HOURS: Object.freeze({
      morning: { start: 7,  end: 11 },
      evening: { start: 17, end: 22 },
    }),

    /* Mumbai emergency helpline numbers */
    EMERGENCY_NUMBERS: Object.freeze({
      railway_helpline: '18001111392',
      railway_security: '9004494949',
      rpf_emergency:    '182',
      police:           '100',
      ambulance:        '108',
      women_helpline:   '1091',
    }),
  });

  /* =========================================================================
     2. STORE - localStorage & IndexedDB
     ========================================================================= */
  const Store = (() => {
    /* -- 2a. localStorage helpers -- */
    function ls_get(key, fallback = null) {
      try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
      catch { return fallback; }
    }
    function ls_set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); }
      catch (e) { console.warn('[Store] localStorage write failed:', e); }
    }

    /* -- 2b. Preferences -- */
    function getPrefs() {
      return {
        line:     ls_get(Config.LS_LINE,    'western'),
        from:     ls_get(Config.LS_FROM,    null),
        to:       ls_get(Config.LS_TO,      null),
        clock24:  ls_get(Config.LS_CLOCK24, true),
        autoref:  ls_get(Config.LS_REFRESH, true),
        walkTime: ls_get(Config.WALK_TIME_KEY, Config.DEFAULT_WALK_TIME),
      };
    }
    function savePrefs(patch) {
      if ('line'    in patch) ls_set(Config.LS_LINE,    patch.line);
      if ('from'    in patch) ls_set(Config.LS_FROM,    patch.from);
      if ('to'      in patch) ls_set(Config.LS_TO,      patch.to);
      if ('clock24' in patch) ls_set(Config.LS_CLOCK24, patch.clock24);
      if ('autoref' in patch) ls_set(Config.LS_REFRESH, patch.autoref);
    }

    /* -- 2c. Favourites -- */
    /* localStorage is the only source of truth for saved journeys (ISM-04) */
    function getFavourites() { return ls_get(Config.LS_FAVS, []); }
    function isFavouriteJourney(journey) { return isFavourite(getFavourites(), journey); }
    /* Flip a journey; returns whether it is now saved */
    function toggleFavouriteJourney(journey) {
      const { list, saved } = toggleFavourite(getFavourites(), journey);
      ls_set(Config.LS_FAVS, list);
      return saved;
    }
    function removeFavourite(from, to, line) {
      const favs = getFavourites().filter(
        f => !(f.from === from && f.to === to && f.line === line)
      );
      ls_set(Config.LS_FAVS, favs);
    }

    /* -- 2d. IndexedDB - schedule cache -- */
    let _db = null;

    async function openDB() {
      if (_db) return _db;
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(Config.IDB_NAME, Config.IDB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(Config.IDB_STORE)) {
            db.createObjectStore(Config.IDB_STORE, { keyPath: 'key' });
          }
        };
        req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
        req.onerror   = (e) => { reject(e.target.error); };
      });
    }

    async function idb_put(key, data) {
      try {
        const db = await openDB();
        const tx = db.transaction(Config.IDB_STORE, 'readwrite');
        tx.objectStore(Config.IDB_STORE).put({ key, data, ts: Date.now() });
        return new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
      } catch (e) { console.warn('[Store] IDB write failed:', e); }
    }

    async function idb_get(key) {
      try {
        const db = await openDB();
        const tx = db.transaction(Config.IDB_STORE, 'readonly');
        return new Promise((res, rej) => {
          const req = tx.objectStore(Config.IDB_STORE).get(key);
          req.onsuccess = () => res(req.result ?? null);
          req.onerror   = () => rej(req.error);
        });
      } catch (e) { console.warn('[Store] IDB read failed:', e); return null; }
    }

    async function cacheSchedules(data) { await idb_put('schedules', data); }
    async function getCachedSchedules() {
      const row = await idb_get('schedules');
      return row ? row.data : null;
    }

    return { getPrefs, savePrefs, getFavourites, isFavouriteJourney, toggleFavouriteJourney, removeFavourite, cacheSchedules, getCachedSchedules };
  })();

  /* =========================================================================
     3. API - Fetch with Stale-While-Revalidate
     ========================================================================= */
  const API = (() => {
    /* In-memory response cache: key → { data, ts } */
    const _cache = new Map();

    /* -- 3a. Core fetch wrapper - JSON only -- */
    async function _fetch(url, opts = {}) {
      const res = await fetch(url, {
        signal: opts.signal ?? timeoutSignal(8000),
        headers: { 'Accept': 'application/json', ...(opts.headers ?? {}) },
        ...opts,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
      return res.json();
    }

    /* -- 3b. Stale-While-Revalidate wrapper -- */
    async function fetchSWR(key, fetchFn, opts = {}) {
      const cached = _cache.get(key);
      const now = Date.now();
      const fresh = cached && (now - cached.ts < (opts.ttl ?? Config.CACHE_TTL_MS));

      if (fresh) return { data: cached.data, fromCache: true };

      /* If we have stale data, return it immediately and refresh in background */
      if (cached) {
        fetchFn().then(data => {
          _cache.set(key, { data, ts: Date.now() });
          opts.onRevalidate?.(data);
        }).catch(e => console.warn('[API] Background revalidation failed:', e));
        return { data: cached.data, fromCache: true, revalidating: true };
      }

      /* No cache at all - must await */
      const data = await fetchFn();
      _cache.set(key, { data, ts: Date.now() });
      return { data, fromCache: false };
    }

    /* -- 3c. Load static schedules.json (always succeeds - local file) -- */
    async function loadSchedules() {
      const key = 'local:schedules';
      return fetchSWR(key, () => _fetch(Config.SCHEDULES_URL), { ttl: Infinity });
    }

    /* -- 3d. RailRadar live data (via the Cloudflare proxy) --------------
       Docs: https://railradar.in/docs. Responses are { success, data, meta }.
       The API key's plan has a small monthly quota shared by every user, so
       each result is cached here for LIVE_TTL_MS and failures back off:
       LIVE_FAIL_BACKOFF_MS normally, or the server's Retry-After on 429. */
    /* One explicit record per resource (ISM-01, see stateMachines.js) plus
       the pending promise, so concurrent callers share a single request. */
    const _records  = new Map();   /* key → resource record */
    const _inflight = new Map();   /* key → Promise<data> */

    const record = key => _records.get(key) ?? resourceInitial();
    const dispatch = (key, ev) => { _records.set(key, resourceReducer(record(key), ev)); };

    function _fetchLive(key, path, ttlMs = Config.LIVE_TTL_MS) {
      if (_inflight.has(key)) return _inflight.get(key);
      const rec = record(key);
      const now = Date.now();
      const fresh = usableData(rec, now, ttlMs);
      if (fresh != null) return Promise.resolve(fresh);
      if (rec.phase === 'failed' && now < rec.retryAt) {
        const err = new Error('Live data backing off');
        err.status = rec.errorStatus;
        return Promise.reject(err);
      }

      dispatch(key, { type: 'FETCH_START' });
      const p = (async () => {
        try {
          const res = await fetch(`${Config.RAILRADAR_BASE}${path}`, {
            signal: timeoutSignal(8000),
            headers: { 'Accept': 'application/json' },
          });
          if (!res.ok) {
            const err = new Error(`HTTP ${res.status}`);
            err.status = res.status;
            err.retryAfterMs = (Number(res.headers.get('Retry-After')) || 0) * 1000;
            throw err;
          }
          const body = await res.json();
          if (!body?.success) throw new Error('RailRadar error');
          /* Date the data by when RailRadar produced it, not when it arrived:
             the service worker can replay a cached copy while offline. */
          const now = Date.now();
          const produced = Date.parse(body.meta?.timestamp);
          dispatch(key, {
            type: 'FETCH_OK', data: body.data, now,
            dataAt: Number.isFinite(produced) ? Math.min(produced, now) : now,
          });
          return body.data;
        } catch (e) {
          dispatch(key, {
            type: 'FETCH_FAIL', status: e.status ?? null, now: Date.now(),
            retryAfterMs: e.retryAfterMs ?? 0, backoffMs: Config.LIVE_FAIL_BACKOFF_MS,
          });
          throw e;
        } finally {
          _inflight.delete(key);
        }
      })();
      _inflight.set(key, p);
      return p;
    }

    /* GET /v1/stations/{code}/live?hours=2 — live arrivals/departures board */
    function fetchStationBoard(code) {
      return _fetchLive(`board:${code}`, `/stations/${encodeURIComponent(code)}/live?hours=2`);
    }

    /* GET /v1/trains/{number}/live?haltsOnly=true — one train's live run */
    function fetchTrainLive(trainNo) {
      return _fetchLive(`train:${trainNo}`, `/trains/${encodeURIComponent(trainNo)}/live?haltsOnly=true`);
    }

    /* Current record for a station's board (read-only snapshot) */
    function boardRecord(code) {
      return record(`board:${code}`);
    }

    /* ── Real timetable between two stations (RailRadar, static) ─────────
       GET /v1/trains/between/{from}/{to}?type=local. Kept for a day, in
       memory and (compacted) on the phone, so a journey costs one request
       per station pair per day across all users (the proxy caches too). */
    const BETWEEN_TTL_MS = 24 * 60 * 60 * 1000;
    const LS_BETWEEN = 'tt_between';
    const _compact = new Map();   /* key → compact list for the record's data */

    function _betweenStore() {
      try { return JSON.parse(localStorage.getItem(LS_BETWEEN)) ?? {}; } catch { return {}; }
    }

    function fetchBetween(from, to) {
      const key = `between:${from}:${to}`;
      return _fetchLive(key, `/trains/between/${encodeURIComponent(from)}/${encodeURIComponent(to)}?type=local`, BETWEEN_TTL_MS)
        .then(data => {
          const list = compactBetween(data);
          _compact.set(key, list);
          try {
            const store = _betweenStore();
            store[key] = { at: Date.now(), list };
            const keep = Object.entries(store).sort((a, b) => b[1].at - a[1].at).slice(0, 6);
            localStorage.setItem(LS_BETWEEN, JSON.stringify(Object.fromEntries(keep)));
          } catch { /* storage full or blocked: the in-memory copy still works */ }
          return list;
        });
    }

    function betweenRecord(from, to) {
      return record(`between:${from}:${to}`);
    }

    /* Usable compact list for a pair (memory, else the phone's copy), or null */
    function betweenList(from, to) {
      const key = `between:${from}:${to}`;
      const rec = record(key);
      if (usableData(rec, Date.now(), BETWEEN_TTL_MS) != null) {
        if (!_compact.has(key)) _compact.set(key, compactBetween(rec.data));
        return _compact.get(key);
      }
      const saved = _betweenStore()[key];
      return saved && Date.now() - saved.at < BETWEEN_TTL_MS ? saved.list : null;
    }

    return { loadSchedules, fetchStationBoard, fetchTrainLive, boardRecord, fetchBetween, betweenRecord, betweenList, BETWEEN_TTL_MS };
  })();

  /* =========================================================================
     4. SEARCH - station prefix-match autocomplete
     ========================================================================= */
  const Search = (() => {
    /* Flat array of { code, name, line } populated from schedules */
    let _stations = [];

    function index(scheduleData) {
      _stations = [];
      const seen = new Set();
      Config.LINES.forEach(line => {
        (scheduleData.stations?.[line] ?? []).forEach(s => {
          const key = `${s.code}:${line}`;
          if (!seen.has(key)) {
            _stations.push({ code: s.code, name: s.name, line });
            seen.add(key);
          }
        });
      });
    }

    /* Simple linear scan - fast enough for ~80 stations */
    function query(text, line = null) {
      if (!text || text.length < 1) return [];
      const q = text.toLowerCase();
      return _stations
        .filter(s => (line ? s.line === line : true) &&
                     (s.name.toLowerCase().startsWith(q) ||
                      s.code.toLowerCase().startsWith(q)))
        .slice(0, 8);
    }

    function getByCode(code, line) {
      return _stations.find(s => s.code === code && s.line === line) ?? null;
    }

    /* Same code on any line — prefs.from does not record its line */
    function getAnyByCode(code) {
      return _stations.find(s => s.code === code) ?? null;
    }

    function getByName(name, line) {
      const n = String(name).toLowerCase();
      return _stations.find(s => s.line === line && s.name.toLowerCase() === n) ?? null;
    }

    /* Stations by name (one result per name, with every line it is on),
       matching the start of any word: "parle" finds Vile Parle. */
    function queryNames(text, limit = 12) {
      if (!text) return [];
      const q = text.trim().toLowerCase();
      if (!q) return [];
      const groups = new Map();
      _stations.forEach(s => {
        const name = s.name.toLowerCase();
        const hit = name.startsWith(q) || name.split(/[\s.\-]+/).some(w => w.startsWith(q)) || s.code.toLowerCase() === q;
        if (!hit) return;
        if (!groups.has(s.name)) groups.set(s.name, { name: s.name, code: s.code, line: s.line, lines: [] });
        const g = groups.get(s.name);
        if (!g.lines.includes(s.line)) g.lines.push(s.line);
      });
      return [...groups.values()]
        .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name))
        .slice(0, limit);
    }

    /* Name for a saved station code (codes are unique enough across lines) */
    function nameOf(code) {
      return code ? (getAnyByCode(code)?.name ?? null) : null;
    }

    return { index, query, queryNames, nameOf, getByCode, getAnyByCode, getByName };
  })();

  /* =========================================================================
     5. UI - DOM binding, RAF render queue
     ========================================================================= */

  // Initialize Amber Dawn UI
  const App = (() => {
    let _scheduleData = null;
    let _renderedKey = null;   /* identity of the train list currently on screen */
    let _scheduler = null;     /* ISM-02: owns the 60 s timers */
    let _view = 'trains';      /* with From and To set: 'trains' (to To) | 'live' (board at From) */

    /* -- 5a. Show loading state in the results list -- */
    function _setLoading(loading) {
      const list = document.getElementById('trainList');
      if (!list) return;
      if (loading) {
        list.innerHTML = `
          <div class="loading-state" aria-live="polite" aria-label="Loading trains">
            <div class="spinner" aria-hidden="true"></div>
            <p>Loading timetable…</p>
          </div>`;
      }
    }

    /* Normalise raw schedules.json and make it the active dataset */
    function _useData(raw) {
      _scheduleData = normalizeSchedules(raw);
      setStationNames(_scheduleData);
      Search.index(_scheduleData);
    }

    /* Notification.requestPermission() returns a promise in current browsers,
       but older Safari only accepts a callback and returns undefined. */
    function _requestPermission() {
      return new Promise(resolve => {
        try {
          const ret = Notification.requestPermission(resolve);
          if (ret && typeof ret.then === 'function') ret.then(resolve, () => resolve('default'));
        } catch {
          resolve('default');
        }
      });
    }

    /* ── Journey card: From / To / swap / save ───────────────────────────── */
    function _initJourneyCard() {
      const card = document.getElementById('journeyCard');
      if (!card) return;
      card.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const prefs = Store.getPrefs();
        switch (btn.dataset.action) {
          case 'pick-from': openStationSearch('from'); break;
          case 'pick-to':   openStationSearch('to'); break;
          case 'swap':
            if (prefs.from || prefs.to) {
              Store.savePrefs({ from: prefs.to, to: prefs.from });
              _refresh();
            }
            break;
          case 'save':
            if (prefs.from && prefs.to) {
              _toggleSavedJourney(prefs.from, prefs.to);
              _refresh();
            }
            break;
        }
      });
    }

    /* A From → To pair is saved whatever line older versions stored with it */
    function _isSavedJourney(from, to) {
      return Store.getFavourites().some(f => f.from === from && f.to === to);
    }
    function _toggleSavedJourney(from, to) {
      const matches = Store.getFavourites().filter(f => f.from === from && f.to === to);
      if (matches.length) matches.forEach(f => Store.removeFavourite(f.from, f.to, f.line));
      else Store.toggleFavouriteJourney({ from, to, line: '' });
    }

    function _renderJourneyCard(fromName, toName, saved) {
      const card = document.getElementById('journeyCard');
      if (!card) return;
      const field = (kind, label, name, placeholder) => `
        <button class="journey-field${name ? '' : ' is-empty'}" type="button" data-action="pick-${kind}"
                aria-label="${label}: ${escapeHTML(name ?? 'not chosen')}. Tap to choose.">
          <span class="jf-dot jf-dot-${kind}" aria-hidden="true"></span>
          <span class="jf-text">
            <span class="jf-label">${label}</span>
            <span class="jf-value">${escapeHTML(name ?? placeholder)}</span>
          </span>
        </button>`;
      card.innerHTML = `
        <div class="jf-fields">
          ${field('from', 'From', fromName, 'Choose your station')}
          ${field('to', 'To', toName, 'Where are you going?')}
        </div>
        <div class="jf-side">
          <button class="jf-icon-btn" type="button" data-action="swap" aria-label="Swap From and To" ${fromName || toName ? '' : 'disabled'}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M7 4l-3 3M7 4l3 3M17 20V4M17 20l-3-3M17 20l3-3"/></svg>
          </button>
          ${fromName && toName ? `
          <button class="jf-icon-btn${saved ? ' is-saved' : ''}" type="button" data-action="save"
                  aria-pressed="${saved}" aria-label="${saved ? 'Remove saved journey' : 'Save this journey'}">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="${saved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
          </button>` : ''}
        </div>`;
    }

    /* ── Results header: title, live/timetable note, view tabs, reminders ── */
    function _initResultsHeader() {
      const header = document.getElementById('resultsHeader');
      if (!header) return;
      header.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        if (btn.dataset.action === 'view') {
          _view = btn.dataset.view;
          _refresh();
        } else if (btn.dataset.action === 'notify') {
          if (typeof Notification === 'undefined') return;
          _requestPermission().then(() => {
            _renderHome();
            _scheduleDepartureAlert();
          });
        }
      });
    }

    const _LIVE_NOTE = {
      live:      '<span class="live-note live-on"><span class="live-dot" aria-hidden="true"></span>Live</span>',
      loading:   '<span class="live-note">Checking live data…</span>',
      quota:     '<span class="live-note">Timetable · live data limit reached</span>',
      error:     '<span class="live-note">Timetable · live data unavailable</span>',
      timetable: '<span class="live-note">Timetable</span>',
    };

    function _liveNote(liveState, asOf) {
      if (liveState === 'stale' && asOf) {
        const hhmm = `${String(asOf.getHours()).padStart(2, '0')}:${String(asOf.getMinutes()).padStart(2, '0')}`;
        return `<span class="live-note">Live · as of ${escapeHTML(formatClock(hhmm))}</span>`;
      }
      return _LIVE_NOTE[liveState] ?? '';
    }

    function _renderResultsHeader(h) {
      const header = document.getElementById('resultsHeader');
      if (!header) return;
      if (h.mode === 'empty') { header.innerHTML = ''; return; }
      const canAsk = typeof Notification !== 'undefined' && Notification.permission === 'default'
        && (h.mode === 'journey' || h.mode === 'departures');
      const tabs = h.canLive && h.toName ? `
        <div class="view-tabs" role="tablist" aria-label="What to show">
          <button class="view-tab${h.view === 'trains' ? ' active' : ''}" type="button" role="tab" aria-selected="${h.view === 'trains'}" data-action="view" data-view="trains">Trains to ${escapeHTML(h.toName)}</button>
          <button class="view-tab${h.view === 'live' ? ' active' : ''}" type="button" role="tab" aria-selected="${h.view === 'live'}" data-action="view" data-view="live">Live at ${escapeHTML(h.fromName)}</button>
        </div>` : '';
      let title = '';
      let note = '';
      if (h.mode === 'journey' || h.mode === 'loading') {
        title = `Trains from ${escapeHTML(h.fromName)} to ${escapeHTML(h.toName)}`;
        if (h.source === 'railradar') {
          note = h.liveState === 'live'
            ? '<span class="live-note live-on"><span class="live-dot" aria-hidden="true"></span>Live delays</span><span class="live-note">Tap a train to follow it</span>'
            : '<span class="live-note">Real timetable · tap a train to follow it</span>';
        } else if (h.source === 'sample') {
          note = '<span class="live-note">Offline sample timetable — may be incomplete</span>';
        } else if (h.mode === 'journey') {
          note = '<span class="live-note">Approximate times (sample timetable) · tap a train to follow it</span>';
        }
      } else if (h.mode === 'departures') {
        title = `Departures from ${escapeHTML(h.fromName)}`;
        note = h.source === 'live' || h.liveState !== 'n/a' ? _liveNote(h.liveState, h.liveAsOf) : '<span class="live-note">Timetable</span>';
      } else {
        title = h.toName ? `${escapeHTML(h.fromName)} → ${escapeHTML(h.toName)}` : escapeHTML(h.fromName ?? '');
      }
      header.innerHTML = `
        ${tabs}
        <h3 class="results-title">${title}</h3>
        <div class="results-meta">
          ${note}
          ${canAsk ? '<button class="station-link" type="button" data-action="notify">Remind me when to leave</button>' : ''}
        </div>`;
    }

    /* App shortcuts (manifest.json) and shared links open the app with
       ?from=CODE&to=CODE. Apply them as the chosen journey, then drop them
       from the address bar so a reload doesn't re-apply them. Unknown codes
       simply resolve to no station. */
    function _applyLaunchParams() {
      const params = new URLSearchParams(location.search);
      if (![...params.keys()].length) return;
      const code = v => (/^[A-Z0-9_]{1,10}$/.test(v ?? '') ? v : null);
      const from = code(params.get('from'));
      if (from) Store.savePrefs({ from, to: code(params.get('to')) });
      history.replaceState(null, '', location.pathname + location.hash);
    }

    async function boot() {
      console.log(`[TrainTrack] Booting v${Config.VERSION} (Amber Dawn)…`);

      _applyLaunchParams();
      initBottomNav();
      _initJourneyCard();
      _initResultsHeader();
      initSearch(App, Store, Search);

      const greetingEl = document.getElementById('greeting');
      if (greetingEl) greetingEl.textContent = getGreeting();

      _setLoading(true);

      try {
        const cached = await Store.getCachedSchedules();
        if (cached) {
          _useData(cached);
          _refresh();
        }

        const { data: freshData } = await API.loadSchedules();
        await Store.cacheSchedules(freshData);
        _useData(freshData);
        if (!cached) _refresh();

      } catch (e) {
        console.error('[TrainTrack] Failed to load schedule data:', e);
        const list = document.getElementById('trainList');
        if (list && !_scheduleData) {
          list.innerHTML = `
            <div class="empty-state" role="alert">
              <span class="empty-icon" aria-hidden="true">⚠️</span>
              <p>Could not load train data.</p>
              <p class="empty-hint">Check your connection and refresh.</p>
            </div>`;
        }
      }

      /* One scheduler, one visibility listener (ISM-02). start() respects
         a page booted in a background tab; pause/resume are idempotent. */
      _scheduler = createScheduler({
        tasks: [
          { fn: _tick, ms: 60_000 },
          { fn: _scheduleDepartureAlert, ms: 60_000 },
        ],
        setIntervalFn: (fn, ms) => setInterval(fn, ms),
        clearIntervalFn: id => clearInterval(id),
        isHidden: () => document.hidden,
      });
      _scheduler.start();
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) _scheduler.pause();
        else _scheduler.resume();
      });

      window.addEventListener('online', () => {
        console.log('[TrainTrack] Back online — refreshing…');
        _renderHome();
      });

      /* Search picked a station (From or To) */
      window.addEventListener('traintrack:station-changed', () => {
        _view = 'trains';
        _refresh();
      });

      /* Settings changed (e.g. 24-hour clock) — redraw times */
      window.addEventListener('traintrack:prefs-changed', () => {
        if (_scheduleData) _refresh();
      });
    }

    function _refresh() {
      _renderHome();
      _renderSavedJourneys();
    }

    const _SUBURBAN = new Set(['western', 'central', 'harbour', 'trans_harbour']);

    /* Live boards for a station: one per distinct real station code on the
       suburban lines that serve it (Dadar = DDR on Western, DR on Central). */
    function _liveTargets(fromName) {
      return linesServing(_scheduleData, fromName)
        .filter(x => _SUBURBAN.has(x.line))
        .map(x => ({ ...x, liveCode: liveStationCode(x.code) }));
    }

    /* Everything the home view shows, derived from prefs + the current time */
    function _computeHome() {
      const prefs    = Store.getPrefs();
      const now      = new Date();
      const fromName = Search.nameOf(prefs.from);
      const toName   = Search.nameOf(prefs.to);
      const targets  = fromName ? _liveTargets(fromName) : [];
      const canLive  = targets.length > 0;
      const view     = toName && canLive ? _view : (toName ? 'trains' : 'live');

      let mode, upcoming = [], source = 'timetable', liveState = 'n/a', liveAsOf = null, interchange = null;
      let pairs = [];

      if (!fromName) {
        mode = 'empty';
      } else if (toName && fromName === toName) {
        mode = 'same';
      } else if (toName && view === 'trains') {
        /* Real timetable from RailRadar for suburban pairs; live delays from
           the From station's board where it knows the train. */
        pairs = _railPairs(fromName, toName);
        const lists = pairs.map(p => ({ p, list: API.betweenList(p.from, p.to) }));
        if (lists.some(x => x.list)) {
          const seen = new Set();
          upcoming = lists.flatMap(({ p, list }) => list
            ? betweenToJourneys(list, { now, line: p.lines.length === 1 ? p.lines[0] : null, limit: 12 })
            : [])
            .filter(j => !seen.has(j.trainNo) && seen.add(j.trainNo))
            .sort((a, b) => a.minutesUntil - b.minutesUntil)
            .slice(0, 10);
          const boardRec = API.boardRecord(pairs[0].from);
          const board = usableData(boardRec, now, Config.LIVE_MAX_AGE_MS);
          if (board) upcoming = annotateWithBoard(upcoming, board, { now });
          liveState = liveStateOf(boardRec, now, Config.LIVE_MAX_AGE_MS, Config.LIVE_TTL_MS);
          liveAsOf  = boardRec.dataAt ? new Date(boardRec.dataAt) : null;
          source = 'railradar';
        }
        const fetching = pairs.some(p => API.betweenRecord(p.from, p.to).phase === 'loading');
        if (source === 'railradar' && upcoming.length) {
          mode = 'journey';
        } else if (fetching && source !== 'railradar') {
          mode = 'loading';
        } else {
          upcoming = findJourneys(_scheduleData, fromName, toName, { now, limit: 10 });
          source = pairs.length ? 'sample' : 'timetable';
          if (upcoming.length) {
            mode = 'journey';
          } else {
            mode = 'noroute';
            interchange = _suggestInterchange(fromName, toName);
          }
        }
      } else {
        mode = 'departures';
        /* Live board(s) for suburban stations when fresh enough; else timetable */
        if (canLive) {
          const recs = targets.map(t => ({ t, rec: API.boardRecord(t.liveCode) }));
          const boards = recs.filter(({ rec }) => usableData(rec, now, Config.LIVE_MAX_AGE_MS) != null);
          if (boards.length) {
            upcoming = boards.flatMap(({ t, rec }) => boardToTrains(usableData(rec, now, Config.LIVE_MAX_AGE_MS), {
              stationCode: t.liveCode, line: t.line, now, limit: 8,
              lineStations: (_scheduleData.stations[t.line] ?? []).map(s => liveStationCode(s.code)),
            })).sort((a, b) => a.minutesUntil - b.minutesUntil).slice(0, 10);
            source = 'live';
          }
          const first = recs[0].rec;
          liveState = liveStateOf(first, now, Config.LIVE_MAX_AGE_MS, Config.LIVE_TTL_MS);
          liveAsOf  = first.dataAt ? new Date(first.dataAt) : null;
        }
        if (source !== 'live') upcoming = findDepartures(_scheduleData, fromName, { now, limit: 10 });
      }

      const saved = !!(prefs.from && prefs.to) && _isSavedJourney(prefs.from, prefs.to);
      const key = [mode, prefs.from ?? '', prefs.to ?? '', view, source, liveState, saved,
        ...upcoming.map(t => `${t.trainNo || t.number}@${t.expectedTime || t.stationDeparture?.time}:${t.live?.type ?? ''}`)].join('|');
      return { prefs, fromName, toName, mode, view, canLive, targets, pairs, upcoming, source, liveState, liveAsOf, interchange, saved, key };
    }

    /* Station pairs RailRadar can answer for: one per distinct pair of real
       codes on the suburban lines serving both stations (Andheri → Goregaon
       is ADH → GMN on both Western and Harbour: one pair, two lines). */
    function _railPairs(fromName, toName) {
      const to = new Map(linesServing(_scheduleData, toName).filter(x => _SUBURBAN.has(x.line)).map(x => [x.line, x.code]));
      const pairs = new Map();
      linesServing(_scheduleData, fromName).filter(x => _SUBURBAN.has(x.line) && to.has(x.line)).forEach(x => {
        const from = liveStationCode(x.code), dest = liveStationCode(to.get(x.line));
        if (from === dest) return;
        const k = `${from}>${dest}`;
        if (!pairs.has(k)) pairs.set(k, { from, to: dest, lines: [] });
        pairs.get(k).lines.push(x.line);
      });
      return [...pairs.values()];
    }

    /* Fetch the real timetable for the chosen pair when it isn't on the
       phone yet (one request per pair per day, shared via the proxy). */
    function _ensureBetween() {
      if (!_scheduleData || document.hidden) return;
      const prefs = Store.getPrefs();
      const fromName = Search.nameOf(prefs.from), toName = Search.nameOf(prefs.to);
      if (!fromName || !toName || fromName === toName || _view !== 'trains') return;
      _railPairs(fromName, toName).forEach(p => {
        if (API.betweenList(p.from, p.to)) return;
        const allowed = shouldFetch(API.betweenRecord(p.from, p.to), Date.now(), {
          ttlMs: API.BETWEEN_TTL_MS, maxAgeMs: API.BETWEEN_TTL_MS, autoref: false, visible: !document.hidden,
        });
        if (!allowed) return;
        API.fetchBetween(p.from, p.to)
          .catch(() => { /* fall back to the sample timetable; the record holds the failure */ })
          .finally(() => { if (_computeHome().key !== _renderedKey) _renderHome(); });
      });
    }

    /* A station both lines share, for "no direct train — change at …" */
    function _suggestInterchange(fromName, toName) {
      const fromLines = linesServing(_scheduleData, fromName).map(x => x.line);
      const toLines   = linesServing(_scheduleData, toName).map(x => x.line);
      for (const a of fromLines) {
        for (const b of toLines) {
          const names = new Set((_scheduleData.stations[b] ?? []).map(s => s.name));
          const hit = (_scheduleData.stations[a] ?? []).find(s => names.has(s.name) && s.name !== fromName && s.name !== toName);
          if (hit) return { name: hit.name, fromLine: a, toLine: b };
        }
      }
      return null;
    }

    /* Fetch live boards only while they are on screen (From set, departures
       or live view), and only when shouldFetch() allows (ISM-01). */
    function _ensureBoard() {
      if (!_scheduleData || document.hidden) return;
      const prefs    = Store.getPrefs();
      const fromName = Search.nameOf(prefs.from);
      if (!fromName) return;
      const codes = [...new Set(_liveTargets(fromName).map(t => t.liveCode))];
      codes.forEach(code => {
        const allowed = shouldFetch(API.boardRecord(code), Date.now(), {
          ttlMs: Config.LIVE_TTL_MS, maxAgeMs: Config.LIVE_MAX_AGE_MS,
          autoref: prefs.autoref, visible: !document.hidden,
        });
        if (!allowed) return;
        API.fetchStationBoard(code)
          .catch(() => { /* fall back to the timetable; the board record holds the failure */ })
          .finally(() => { if (_computeHome().key !== _renderedKey) _renderHome(); });
      });
    }

    const _LINE_NAMES = {
      western: 'Western', central: 'Central', harbour: 'Harbour', trans_harbour: 'Trans-Harbour',
      metro_aqua: 'Metro 1', metro_red: 'Metro 2A', metro_yellow: 'Metro 7',
    };

    /* ISM-05: each tracker opening is a session. Async results apply only
       to the session that requested them; however the tracker is left (Back,
       bottom nav), the router's onHide closes the session and its timer. */
    const _trackerSession = createSession();
    registerViewHooks('tracker', {
      onHide: () => {
        _trackerSession.close();
        stopJourneyTracking();
      },
    });

    function _openTracker(train) {
      const session = _trackerSession.open();
      const back = () => showView('home');
      initJourneyTracker(train, back);
      showView('tracker');

      /* Live trains come from the station board, which has no stop list:
         fetch the train's own run and redraw if this session is still open. */
      if (train.isLive) {
        API.fetchTrainLive(train.trainNo)
          .then(data => {
            const full = liveTrainToTrain(data, train);
            /* Only if that run really calls at your stops, in order */
            const codes = full?.departures?.map(d => d.station) ?? [];
            const b = train.board ? codes.indexOf(train.board.station) : 0;
            const a = train.alight ? codes.lastIndexOf(train.alight.station) : codes.length - 1;
            if (full && b !== -1 && a > b && _trackerSession.isCurrent(session)) initJourneyTracker(full, back);
          })
          .catch(() => { /* keep the board-only view */ });
      }
    }

    function _renderEmpty(list, h) {
      if (h.mode === 'loading') {
        list.innerHTML = `
          <div class="loading-state" role="status">
            <div class="spinner" aria-hidden="true"></div>
            <p>Finding trains from ${escapeHTML(h.fromName)} to ${escapeHTML(h.toName)}…</p>
          </div>`;
      } else if (h.mode === 'empty') {
        list.innerHTML = `
          <div class="onboarding" role="status">
            <p class="onboarding-title">Where are you travelling today?</p>
            <p class="onboarding-text">Tap <strong>From</strong> and choose your station, then <strong>To</strong> for where you're going. You'll see every train between them — tap one to follow it stop by stop.</p>
            <p class="onboarding-text">Choose only <strong>From</strong> to see all departures (live where available).</p>
          </div>`;
      } else if (h.mode === 'same') {
        list.innerHTML = `
          <div class="empty-state" role="status">
            <span class="empty-icon" aria-hidden="true">↔️</span>
            <p>From and To are the same station.</p>
            <p class="empty-hint">Change one of them to see trains.</p>
          </div>`;
      } else if (h.mode === 'noroute') {
        const via = h.interchange
          ? `<p class="empty-hint">Try changing at <strong>${escapeHTML(h.interchange.name)}</strong>: ${escapeHTML(_LINE_NAMES[h.interchange.fromLine] ?? '')} train to ${escapeHTML(h.interchange.name)}, then ${escapeHTML(_LINE_NAMES[h.interchange.toLine] ?? '')} to ${escapeHTML(h.toName)}.</p>
             <button class="station-link" type="button" data-plan-via="${escapeHTML(h.interchange.name)}">Plan the first leg to ${escapeHTML(h.interchange.name)}</button>`
          : '<p class="empty-hint">TrainTrack plans direct trains only for now.</p>';
        list.innerHTML = `
          <div class="empty-state" role="status">
            <span class="empty-icon" aria-hidden="true">🔀</span>
            <p>No direct train from <strong>${escapeHTML(h.fromName)}</strong> to <strong>${escapeHTML(h.toName)}</strong>.</p>
            ${via}
          </div>`;
        list.querySelector('[data-plan-via]')?.addEventListener('click', (e) => {
          const name = e.currentTarget.dataset.planVia;
          const code = linesServing(_scheduleData, name).find(x => x.line === h.interchange.fromLine)?.code;
          if (code) { Store.savePrefs({ to: code }); _refresh(); }
        });
      } else {
        list.innerHTML = `
          <div class="empty-state" role="status">
            <span class="empty-icon" aria-hidden="true">🚉</span>
            <p>No trains found from <strong>${escapeHTML(h.fromName)}</strong>.</p>
          </div>`;
      }
    }

    function _renderHome() {
      const list = document.getElementById('trainList');
      if (!list || !_scheduleData) return;
      _ensureBetween(); /* first, so the view below can show "Finding trains…" */
      _ensureBoard();
      const h = _computeHome();
      _renderedKey = h.key;

      _renderJourneyCard(h.fromName, h.toName, h.saved);
      _renderResultsHeader(h);
      document.querySelector('.home-container')?.classList.toggle('is-empty', h.mode === 'empty');
      list.innerHTML = '';

      if (!h.upcoming.length) { _renderEmpty(list, h); return; }

      h.upcoming.forEach((t, i) => {
        const card = h.source === 'live'
          ? createTrainCard(t, {})
          : createJourneyRow(t, { lineName: _LINE_NAMES[t.line] ?? t.line, first: i === 0, toTerminus: h.mode === 'departures' });
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.addEventListener('click', () => _openTracker(t));
        card.addEventListener('keydown', (e) => {
          if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); _openTracker(t); }
        });
        if (t.isLive) card.updateStatus(t.live);
        list.appendChild(card);
      });
    }

    /* Every minute: rebuild the list if the set of upcoming trains changed
       (one departed, a new one came into view, live data arrived),
       otherwise just update countdowns; then refresh live data if due. */
    function _tick() {
      if (!_scheduleData) return;
      if (_computeHome().key !== _renderedKey) _renderHome();   /* also ensures the board */
      else _ensureBoard();
      _updateCountdowns();
    }

    /* Departure alert (ISM-03, alertStep in stateMachines.js): only for the
       first train you can still catch, once per train (keyed by scheduled
       time), and quiet until that train has left. */
    let _alertState = alertInitial();
    function _scheduleDepartureAlert() {
      if (!_scheduleData) return;
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

      const { prefs, fromName, upcoming } = _computeHome();
      if (!fromName) return;
      const walkMins = Number(prefs.walkTime) || Config.DEFAULT_WALK_TIME;
      const { state, fire } = alertStep(_alertState, {
        station: prefs.from, upcoming, walkMins, now: Date.now(),
      });
      _alertState = state;
      if (!fire) return;

      const depTime = fire.expectedTime || fire.stationDeparture.time;
      const dest = fire.alight ? ` to ${stationName(fire.alight.station)}` : '';
      /* Notification bodies are plain text — no HTML escaping */
      new Notification('TrainTrack — Time to leave!', {
        body: `${fire.name || 'Your train'}${dest} leaves ${fromName} at ${formatClock(depTime)} (in ${fire.minutesUntil} min). Walk time: ${walkMins} min.`,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag: 'departure-alert',
      });
    }

    function _renderSavedJourneys() {
      const section = document.getElementById('savedJourneys');
      const container = section?.querySelector('.journey-list');
      if (!container) return;

      const favs = Store.getFavourites();
      section.hidden = favs.length === 0;
      container.innerHTML = '';
      if (!favs.length) return;

      const prefs = Store.getPrefs();
      favs.forEach(({ from, to, line }) => {
        const fromName = Search.nameOf(from) ?? stationName(from);
        const toName   = Search.nameOf(to) ?? stationName(to);
        const selected = prefs.from === from && prefs.to === to;
        const select = (f, t) => {
          Store.savePrefs({ from: f, to: t });
          _view = 'trains';
          _refresh();
        };

        const badge = document.createElement('div');
        badge.className = `journey-badge${selected ? ' selected' : ''}`;
        badge.tabIndex = 0;
        badge.setAttribute('role', 'button');
        badge.setAttribute('aria-pressed', String(selected));
        badge.setAttribute('aria-label', `Show trains from ${fromName} to ${toName}`);
        badge.innerHTML = `
          <span class="journey-route">${escapeHTML(fromName)} → ${escapeHTML(toName)}</span>
          <button class="journey-remove" aria-label="Remove saved journey ${escapeHTML(fromName)} to ${escapeHTML(toName)}" title="Remove">×</button>
        `;

        badge.addEventListener('click', (e) => {
          if (e.target.closest('.journey-remove')) return;
          select(from, to);
        });
        badge.addEventListener('keydown', (e) => {
          if (e.target !== badge) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(from, to); }
        });
        badge.querySelector('.journey-remove').addEventListener('click', (e) => {
          e.stopPropagation();
          Store.removeFavourite(from, to, line);
          _refresh();
        });

        container.appendChild(badge);
      });
    }

    function _updateCountdowns() {
      document.querySelectorAll('.train-card-countdown[data-departure]').forEach(el => {
        const raw = calculateCountdown(el.dataset.departure);
        const num = parseInt(raw, 10);
        el.textContent = isNaN(num) ? raw : `in ${num} min`;
      });
    }

    return { boot, getScheduleData: () => _scheduleData };
  })();

  return { Config, Store, API, Search, App };
})();

window.TrainTrack = TrainTrack;

/* Boot */
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => window.TrainTrack.App.boot());
} else {
  window.TrainTrack.App.boot();
}

export const { Config, Store, API, Search, App } = TrainTrack;
