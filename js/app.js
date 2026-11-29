import { createTrainCard } from './components/trainCard.js';
import { initJourneyTracker, stopJourneyTracking } from './components/journeyTracker.js';
import { initBottomNav, showView, registerViewHooks } from './components/bottomNav.js';
import { initSearch } from './components/searchUI.js';
import { getGreeting, calculateCountdown, formatClock } from './utils/timeUtils.js';
import {
  getNextDepartures, escapeHTML, timeoutSignal,
  normalizeSchedules, setStationNames, stationName,
  boardToTrains, liveStationCode, liveTrainToTrain,
} from './utils/dataUtils.js';
import {
  resourceInitial, resourceReducer, usableData, shouldFetch, liveState as liveStateOf,
  createScheduler, alertInitial, alertStep, isFavourite, toggleFavourite, journeyKey,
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
    VERSION: '1.9.2',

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

    function _fetchLive(key, path) {
      if (_inflight.has(key)) return _inflight.get(key);
      const rec = record(key);
      const now = Date.now();
      const fresh = usableData(rec, now, Config.LIVE_TTL_MS);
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

    return { loadSchedules, fetchStationBoard, fetchTrainLive, boardRecord };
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

    return { index, query, getByCode, getAnyByCode, getByName };
  })();

  /* =========================================================================
     5. UI - DOM binding, RAF render queue
     ========================================================================= */

  // Initialize Amber Dawn UI
  const App = (() => {
    let _scheduleData = null;
    let _renderedKey = null;   /* identity of the train list currently on screen */
    let _scheduler = null;     /* ISM-02: owns the 60 s timers */

    /* -- 5a. Show loading skeleton in the train list -- */
    function _setLoading(loading) {
      const list = document.getElementById('trainList');
      if (!list) return;
      if (loading) {
        list.innerHTML = `
          <div class="loading-state" aria-live="polite" aria-label="Loading trains">
            <div class="spinner" aria-hidden="true"></div>
            <p>Loading trains…</p>
          </div>`;
      }
    }

    /* Normalise raw schedules.json and make it the active dataset */
    function _useData(raw) {
      _scheduleData = normalizeSchedules(raw);
      setStationNames(_scheduleData);
      Search.index(_scheduleData);
    }

    /* Highlight the tab for `line` (also used after a search changes the line) */
    function _syncLineTabs(line) {
      document.querySelectorAll('.line-tab').forEach(tab => {
        const isActive = tab.dataset.line === line;
        tab.classList.toggle('active', isActive);
        if (isActive) tab.setAttribute('aria-current', 'page');
        else           tab.removeAttribute('aria-current');
      });
    }

    function _initLineTabs() {
      _syncLineTabs(Store.getPrefs().line || 'western');

      document.querySelectorAll('.line-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          const selectedLine = tab.dataset.line;
          _syncLineTabs(selectedLine);
          /* The chosen station is kept; _resolveStation() maps it onto the
             new line (or falls back to all departures) at render time. */
          Store.savePrefs({ line: selectedLine });
          if (_scheduleData) _renderHome();
        });
      });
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

    /* Station bar: change / clear station, clear destination, enable reminders */
    function _initStationBar() {
      const bar = document.getElementById('stationBar');
      if (!bar) return;
      bar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.dataset.action;
        if (action === 'change') {
          document.getElementById('btnHeaderSearch')?.click();
        } else if (action === 'clear') {
          Store.savePrefs({ from: null, to: null });
          _renderHome();
        } else if (action === 'clear-to') {
          Store.savePrefs({ to: null });
          _renderHome();
        } else if (action === 'notify') {
          if (typeof Notification === 'undefined') return;
          _requestPermission().then(() => {
            _renderHome();
            _scheduleDepartureAlert();
          });
        }
      });
    }

    /* App shortcuts (manifest.json) and shared links open the app with
       ?from=CODE&to=CODE&line=LINE. Apply them as the chosen journey, then
       drop them from the address bar so a reload doesn't re-apply them.
       Unknown stations are handled at render time like any saved station. */
    function _applyLaunchParams() {
      const params = new URLSearchParams(location.search);
      if (![...params.keys()].length) return;
      const code = v => (/^[A-Z0-9_]{1,10}$/.test(v ?? '') ? v : null);
      const line = params.get('line');
      const from = code(params.get('from'));
      if (from && Config.LINES.includes(line)) {
        Store.savePrefs({ line, from, to: code(params.get('to')) });
      }
      history.replaceState(null, '', location.pathname + location.hash);
    }

    async function boot() {
      console.log(`[TrainTrack] Booting v${Config.VERSION} (Amber Dawn)…`);

      _applyLaunchParams();
      initBottomNav();
      _initLineTabs();
      _initStationBar();
      initSearch(App, Store, Search);

      const greetingEl = document.getElementById('greeting');
      if (greetingEl) greetingEl.textContent = getGreeting() + ', Traveler';

      /* Show skeleton immediately */
      _setLoading(true);

      try {
        const cached = await Store.getCachedSchedules();
        if (cached) {
          _useData(cached);
          _renderHome();
          _renderSavedJourneys();
        }

        const { data: freshData } = await API.loadSchedules();
        await Store.cacheSchedules(freshData);
        _useData(freshData);
        if (!cached) {
          _renderHome();
          _renderSavedJourneys();
        }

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

      window.addEventListener('traintrack:station-changed', () => {
        _syncLineTabs(Store.getPrefs().line || 'western');
        _renderHome();
        _renderSavedJourneys();
      });

      /* Settings changed (e.g. 24-hour clock) — redraw times */
      window.addEventListener('traintrack:prefs-changed', () => {
        if (!_scheduleData) return;
        _renderHome();
        _renderSavedJourneys();
      });
    }

    const _LINE_NAMES = {
      western: 'Western line',
      central: 'Central line',
      harbour: 'Harbour line',
      trans_harbour: 'Trans-Harbour line',
      metro_aqua: 'Metro Line 1 (Aqua)',
      metro_red: 'Metro Line 2A (Red)',
      metro_yellow: 'Metro Line 7 (Yellow)',
    };

    /**
     * Map a saved station code onto `line`. Interchanges are matched by name
     * (Dadar is DDR on Western but DR on Central). Returns
     * { code, name, offLine } — offLine is true when a station is saved but
     * does not exist on this line, in which case code is null.
     */
    function _resolveStation(from, line) {
      if (!from) return { code: null, name: null, offLine: false };
      const direct = Search.getByCode(from, line);
      if (direct) return { code: direct.code, name: direct.name, offLine: false };
      const known = Search.getAnyByCode(from);
      const twin  = known && Search.getByName(known.name, line);
      if (twin) return { code: twin.code, name: twin.name, offLine: false };
      return { code: null, name: known?.name ?? from, offLine: true };
    }

    /* Live boards exist for suburban stations only (RailRadar has no Metro) */
    function _liveCode(line, station) {
      if (!station.code || line.startsWith('metro_')) return null;
      return liveStationCode(station.code);
    }

    /* Everything the home view shows, derived from prefs + the current time.
       Uses RailRadar's live board for the chosen station when a recent one is
       cached, otherwise the built-in timetable. */
    function _computeHome() {
      const prefs   = Store.getPrefs();
      const line    = prefs.line || 'western';
      const station = _resolveStation(prefs.from, line);
      /* A destination only applies together with a boarding station */
      const dest    = station.code ? _resolveStation(prefs.to, line) : { code: null };
      const now     = new Date();

      const liveCode = _liveCode(line, station);
      const rec      = liveCode ? API.boardRecord(liveCode) : null;
      const board    = rec ? usableData(rec, now, Config.LIVE_MAX_AGE_MS) : null;
      let upcoming, source;
      if (board) {
        const lineStations = (_scheduleData?.stations?.[line] ?? []).map(s => liveStationCode(s.code));
        upcoming = boardToTrains(board, {
          stationCode: liveCode, lineStations, line, to: dest.code ? liveStationCode(dest.code) : null, now,
        });
        source = 'live';
      } else {
        upcoming = getNextDepartures(_scheduleData?.trains?.[line] || [], station.code, 5, now, dest.code);
        source = 'timetable';
      }
      const liveState = rec ? liveStateOf(rec, now, Config.LIVE_MAX_AGE_MS, Config.LIVE_TTL_MS) : 'n/a';
      const liveAsOf  = rec?.dataAt ? new Date(rec.dataAt) : null;

      const key = [line, station.code ?? '', dest.code ?? '', station.offLine, source, liveState,
        ...upcoming.map(t => `${t.trainNo || t.number}@${t.expectedTime || t.stationDeparture.time}:${t.live?.type ?? ''}`)].join('|');
      return { prefs, line, station, dest, upcoming, key, source, liveState, liveCode, liveAsOf };
    }

    /* Fetch the live board when shouldFetch() allows it (ISM-01): never while
       hidden, loading or backing off; refresh stale data only with
       "Auto-refresh live data" on; always replace data too old to show. */
    function _ensureBoard() {
      if (!_scheduleData || document.hidden) return;
      const prefs = Store.getPrefs();
      const line  = prefs.line || 'western';
      const code  = _liveCode(line, _resolveStation(prefs.from, line));
      if (!code) return;
      const allowed = shouldFetch(API.boardRecord(code), Date.now(), {
        ttlMs: Config.LIVE_TTL_MS, maxAgeMs: Config.LIVE_MAX_AGE_MS,
        autoref: prefs.autoref, visible: !document.hidden,
      });
      if (!allowed) return;
      API.fetchStationBoard(code)
        .catch(() => { /* fall back to the timetable; the board record holds the failure */ })
        .finally(() => { if (_computeHome().key !== _renderedKey) _renderHome(); });
    }

    const _LIVE_NOTE = {
      live:  '<span class="live-note live-on"><span class="live-dot" aria-hidden="true"></span>Live</span>',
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

    function _renderStationBar(line, station, dest, liveState, liveAsOf) {
      const bar = document.getElementById('stationBar');
      if (!bar) return;
      const lineName = escapeHTML(_LINE_NAMES[line] || line);
      if (station.code) {
        const canAsk = typeof Notification !== 'undefined' && Notification.permission === 'default';
        bar.innerHTML = `
          <span class="station-bar-label">From</span>
          <button class="station-chip" type="button" data-action="change" aria-label="Change station, currently ${escapeHTML(station.name)}">${escapeHTML(station.name)}</button>
          <button class="station-clear" type="button" data-action="clear" aria-label="Clear station">×</button>
          ${dest.code ? `
            <span class="station-bar-label">to</span>
            <span class="station-chip station-chip-static">${escapeHTML(dest.name)}</span>
            <button class="station-clear" type="button" data-action="clear-to" aria-label="Show trains to any destination">×</button>` : ''}
          ${_liveNote(liveState, liveAsOf)}
          ${canAsk ? `<button class="station-link" type="button" data-action="notify">Remind me when to leave</button>` : ''}`;
      } else if (station.offLine) {
        bar.innerHTML = `
          <span class="station-bar-hint">${escapeHTML(station.name)} isn’t on the ${lineName} — showing all departures</span>
          <button class="station-link" type="button" data-action="change">Change</button>`;
      } else {
        bar.innerHTML = `
          <button class="station-chip station-chip-empty" type="button" data-action="change">Choose your station</button>
          <span class="station-bar-hint">Showing all departures on the ${lineName}</span>`;
      }
    }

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
            if (full && _trackerSession.isCurrent(session)) initJourneyTracker(full, back);
          })
          .catch(() => { /* keep the board-only view */ });
      }
    }

    /* A saved journey is "my station → where this train goes". With no
       station chosen, the train's origin stands in for it. */
    function _journeyFor(t, line) {
      const route = t.route || t.stops || [];
      return {
        from: t.stationDeparture?.station || t.from || route[0] || '',
        to:   t.to || route.at(-1) || '',
        line: t.line || line,
      };
    }

    function _renderHome() {
      const list = document.getElementById('trainList');
      if (!list) return;
      _ensureBoard();   /* first, so the view below can show "Checking live data…" */
      const { line, station, dest, upcoming, key, liveState, liveAsOf } = _computeHome();
      _renderedKey = key;

      _renderStationBar(line, station, dest, liveState, liveAsOf);
      list.innerHTML = '';

      /* Empty state */
      if (upcoming.length === 0) {
        const lineName = escapeHTML(_LINE_NAMES[line] || line);
        const where = station.code
          ? `from <strong>${escapeHTML(station.name)}</strong>${dest.code ? ` to <strong>${escapeHTML(dest.name)}</strong>` : ''} on the ${lineName}`
          : `on the <strong>${lineName}</strong>`;
        list.innerHTML = `
          <div class="empty-state" role="status">
            <span class="empty-icon" aria-hidden="true">🚉</span>
            <p>No trains ${where} in the next 2 hours.</p>
            <p class="empty-hint">Try a different line or check back soon.</p>
          </div>`;
        const hero = document.getElementById('nextTrainCard');
        if (hero) {
          hero.style.setProperty('--progress', '0%');
          hero.innerHTML = `
            <div class="empty-hero">
              <span class="empty-hero-icon" aria-hidden="true">🕰️</span>
              <p>No trains in the next 2 hours.</p>
            </div>`;
        }
        return;
      }

      /* Render train cards */
      upcoming.forEach(t => {
        const journey = _journeyFor(t, line);
        const card = createTrainCard(t, {
          isSaved: Store.isFavouriteJourney(journey),
          journeyKey: journeyKey(journey),
          /* Storage decides; every card for the same journey follows (ISM-04) */
          onSave: () => {
            const saved = Store.toggleFavouriteJourney(journey);
            const k = journeyKey(journey);
            list.querySelectorAll('.train-card').forEach(c => { if (c.dataset.journey === k) c.setSaved(saved); });
            _renderSavedJourneys();
            return saved;
          },
        });

        card.addEventListener('click', () => _openTracker(t));
        if (t.isLive) card.updateStatus(t.live);
        list.appendChild(card);
      });

      /* Hero "next train" card — times and platform at the user's station */
      const hero = document.getElementById('nextTrainCard');
      if (hero) {
        const next  = upcoming[0];
        const route = next.route || next.stops || [];
        const fromLabel = escapeHTML(stationName(next.from || route[0]));
        const toLabel   = escapeHTML(stationName(next.to || route.at(-1)));
        const typeStr   = escapeHTML(next.type || 'Local');

        const depTimeRaw   = next.expectedTime || next.stationDeparture.time;
        const countdownRaw = calculateCountdown(depTimeRaw);
        const countdownNum = parseInt(countdownRaw, 10);
        const isStatusText = isNaN(countdownNum);
        /* The ring fits a number or one short word */
        const ringWord     = { 'Departing now': 'Now', 'Departed': 'Gone' }[countdownRaw] ?? countdownRaw;
        const displayStr   = isStatusText ? escapeHTML(ringWord) : String(countdownNum);
        const pct          = isStatusText ? 0 : Math.max(0, Math.min(100, ((120 - countdownNum) / 120) * 100));
        const platformRaw  = next.stationDeparture.platform;
        const platformHtml = platformRaw != null && platformRaw !== ''
          ? `<span class="hero-platform">Platform ${escapeHTML(String(platformRaw))}</span>` : '';
        const delay        = next.live?.delayMinutes;
        const delayStr     = delay > 0 ? ` · ${delay} min late` : delay < 0 ? ` · ${-delay} min early` : delay === 0 ? ' · on time' : '';
        const departsHtml  = `<span class="hero-platform">Departs ${station.code ? escapeHTML(station.name) + ' ' : ''}${escapeHTML(formatClock(next.stationDeparture.time))}${escapeHTML(delayStr)}</span>`;

        hero.style.setProperty('--progress', `${pct}%`);
        hero.innerHTML = `
          <div class="hero-body">
            <div class="hero-route-info">
              <h2>${fromLabel} → ${toLabel}</h2>
              <span class="hero-train-type">${typeStr}</span>
              ${departsHtml}
              ${platformHtml}
            </div>
            <div class="hero-ring-wrapper" aria-label="${displayStr}${isStatusText ? '' : ' minutes until departure'}">
              <div class="hero-ring">
                <span class="hero-countdown" id="hero-countdown" data-departure="${escapeHTML(depTimeRaw)}">${displayStr}</span>
                ${isStatusText ? '' : '<span class="hero-unit">min</span>'}
              </div>
            </div>
          </div>
          <button class="cta-button" id="btnHeroLeavNow">Leave Now</button>`;

        document.getElementById('btnHeroLeavNow')?.addEventListener('click', () => _openTracker(next));
      }
    }

    /* Every minute: rebuild the list if the set of upcoming trains changed
       (one departed, a new one entered the 2-hour window, live data arrived),
       otherwise just update countdowns; then refresh the live board if due. */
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

      const { prefs, station, upcoming } = _computeHome();
      const walkMins = Number(prefs.walkTime) || Config.DEFAULT_WALK_TIME;
      const { state, fire } = alertStep(_alertState, {
        station: station.code, upcoming, walkMins, now: Date.now(),
      });
      _alertState = state;
      if (!fire) return;

      const depTime = fire.expectedTime || fire.stationDeparture.time;
      /* Notification bodies are plain text — no HTML escaping */
      new Notification('TrainTrack — Time to leave!', {
        body: `${fire.name || 'Your train'} departs ${station.name} at ${formatClock(depTime)} (in ${fire.minutesUntil} min). Walk time: ${walkMins} min.`,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag: 'departure-alert',
      });
    }

    const _LINE_VAR = {
      western: '--western', central: '--central', harbour: '--harbour',
      trans_harbour: '--trans-harbour', metro_aqua: '--metro-aqua',
      metro_red: '--metro-red', metro_yellow: '--metro-yellow',
    };

    function _renderSavedJourneys() {
      const container = document.querySelector('.journey-list');
      if (!container) return;

      const favs = Store.getFavourites();
      container.innerHTML = '';

      if (favs.length === 0) {
        container.innerHTML = '<p class="no-saved-hint">Tap the bookmark on a train to save a journey.</p>';
        return;
      }

      const prefs = Store.getPrefs();
      favs.forEach(({ from, to, line }) => {
        const lineVar  = _LINE_VAR[line] || '--primary';
        const fromName = stationName(from);
        const toName   = stationName(to);
        const selected = prefs.from === from && prefs.to === to && prefs.line === line;
        const select = (f, t) => {
          Store.savePrefs({ from: f, to: t, line });
          _syncLineTabs(line);
          _renderHome();
          _renderSavedJourneys();
        };

        const badge = document.createElement('div');
        badge.className = `journey-badge${selected ? ' selected' : ''}`;
        badge.tabIndex = 0;
        badge.setAttribute('role', 'button');
        badge.setAttribute('aria-pressed', String(selected));
        badge.setAttribute('aria-label', `Show trains from ${fromName} to ${toName}`);
        badge.innerHTML = `
          <span class="journey-dot" style="background:var(${lineVar})" aria-hidden="true"></span>
          <span class="journey-route">${escapeHTML(fromName)} → ${escapeHTML(toName)}</span>
          <button class="journey-swap" aria-label="Swap direction" title="Swap">⇄</button>
          <button class="journey-remove" aria-label="Remove saved journey" title="Remove">×</button>
        `;

        badge.addEventListener('click', (e) => {
          if (e.target.closest('.journey-remove') || e.target.closest('.journey-swap')) return;
          select(from, to);
        });

        badge.addEventListener('keydown', (e) => {
          if (e.target !== badge) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            select(from, to);
          }
        });

        badge.querySelector('.journey-swap').addEventListener('click', (e) => {
          e.stopPropagation();
          select(to, from);
        });

        badge.querySelector('.journey-remove').addEventListener('click', (e) => {
          e.stopPropagation();
          Store.removeFavourite(from, to, line);
          _renderSavedJourneys();
          _renderHome();
        });

        container.appendChild(badge);
      });
    }

    function _updateCountdowns() {
      /* Update hero countdown */
      const heroEl = document.getElementById('hero-countdown');
      if (heroEl?.dataset.departure) {
        const raw = calculateCountdown(heroEl.dataset.departure);
        const num = parseInt(raw, 10);
        heroEl.textContent = isNaN(num) ? ({ 'Departing now': 'Now', 'Departed': 'Gone' }[raw] ?? raw) : String(num);
        const hero = document.getElementById('nextTrainCard');
        if (hero && !isNaN(num)) {
          const pct = Math.max(0, Math.min(100, ((120 - num) / 120) * 100));
          hero.style.setProperty('--progress', `${pct}%`);
        }
      }

      /* Update all train card countdown pills */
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
