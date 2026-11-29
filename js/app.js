import { createTrainCard } from './components/trainCard.js';
import { initJourneyTracker, stopJourneyTracking } from './components/journeyTracker.js';
import { initBottomNav } from './components/bottomNav.js';
import { initSearch } from './components/searchUI.js';
import { initAlertsView } from './components/alertsView.js';
import { initSettingsView } from './components/settingsView.js';
import { calculateCountdown, formatTime, isFollowingDay, minutesUntil } from './utils/timeUtils.js';
import { getJourney, getNextDepartures, icon, LINE_NAMES, trainId, escapeHTML, timeoutSignal } from './utils/dataUtils.js';

/**
 * TrainTrack - app.js
 * Mumbai Local Train Tracker · Phase 3: Bloom (PWA Resilience)
 *
 * Architecture: Single TrainTrack namespace, Vanilla JS (zero framework)
 * Strategy:    Stale-While-Revalidate - render schedules.json instantly,
 *              look up RailRadar reports separately on demand.
 *              Background Sync API for schedule refresh on reconnect.
 * Performance: All DOM mutations via requestAnimationFrame
 *              60-second live polling (paused on Page Visibility hidden)
 *              timeoutSignal(8000) on all outbound fetches
 *
 * Modules:
 *   TrainTrack.Config    - constants, API endpoints, cache keys
 *   TrainTrack.Store     - localStorage prefs/favs + IndexedDB schedule cache
 *   TrainTrack.API       - bundled timetable loader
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
    VERSION: '1.10.0',

    /* Static dataset - served from same origin, always available */
    SCHEDULES_URL:    './schedules.json',
    DISRUPTIONS_URL:  './disruptions.json',

    /* Polling interval for live hydration */
    POLL_INTERVAL_MS: 60_000,

    /* localStorage keys */
    LS_LINE:       'tt_line',
    LS_FROM:       'tt_from',
    LS_TO:         'tt_to',
    LS_FAVS:       'tt_favs',
    LS_CLOCK24:    'tt_clock24',
    LS_REFRESH:    'tt_autorefresh',
    LS_THEME:      '__theme',
    WALK_TIME_KEY: 'traintrack_walk_time',
    DEFAULT_WALK_TIME: 10,

    /* IndexedDB */
    IDB_NAME:    'traintrack-db',
    IDB_VERSION: 2,
    IDB_STORE:   'schedule-cache',

    /* All lines (suburban + metro) — used for station indexing */
    LINES: ['western', 'central', 'harbour', 'trans_harbour', 'metro_aqua', 'metro_red', 'metro_yellow'],
    /* Metro Lines (operational 2026) */
    METRO_LINES: [
      { id: 'metro_aqua',   name: 'Metro Line 1 (Blue)',   color: '#17629a' },
      { id: 'metro_red',    name: 'Metro Line 2A (Yellow)',   color: '#f4c450' },
      { id: 'metro_yellow', name: 'Metro Line 7 (Red)', color: '#b12e39' },
    ],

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
        theme:    ls_get(Config.LS_THEME, null),
      };
    }
    function savePrefs(patch) {
      if ('line'    in patch) ls_set(Config.LS_LINE,    patch.line);
      if ('from'    in patch) ls_set(Config.LS_FROM,    patch.from);
      if ('to'      in patch) ls_set(Config.LS_TO,      patch.to);
      if ('clock24' in patch) ls_set(Config.LS_CLOCK24, patch.clock24);
      if ('autoref' in patch) ls_set(Config.LS_REFRESH, patch.autoref);
      if ('walkTime' in patch) ls_set(Config.WALK_TIME_KEY, patch.walkTime);
      if ('theme' in patch) ls_set(Config.LS_THEME, patch.theme);
    }

    /* -- 2c. Favourites -- */
    function getFavourites() {
      const saved = ls_get(Config.LS_FAVS, []);
      return Array.isArray(saved) ? saved.filter(item => item?.from && item.to && item.line) : [];
    }
    function addFavourite(from, to, line) {
      const favs = getFavourites();
      const key = `${from}|${to}|${line}`;
      if (favs.some(f => `${f.from}|${f.to}|${f.line}` === key)) return false;
      favs.push({ from, to, line, addedAt: Date.now() });
      ls_set(Config.LS_FAVS, favs);
      return true;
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

    return { getPrefs, savePrefs, getFavourites, addFavourite, removeFavourite, cacheSchedules, getCachedSchedules };
  })();

  const API = {
    async loadSchedules() {
      const response = await fetch(Config.SCHEDULES_URL, { signal: timeoutSignal(8000) });
      if (!response.ok) throw new Error(`Timetable HTTP ${response.status}`);
      return { data: await response.json() };
    },
  };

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

    return { index, query, getByCode, getStations: () => _stations };
  })();

  const App = (() => {
    const home = document.getElementById('homeView');
    const list = document.getElementById('trainList');
    const hero = document.getElementById('nextTrainCard');
    const originButton = document.getElementById('btnChooseOrigin');
    const destinationButton = document.getElementById('btnChooseDestination');
    const swapRoute = document.getElementById('btnSwapRoute');
    const lines = [...document.querySelectorAll('.line-tab')];
    const stationBoard = document.getElementById('btnRailStation');
    let navigation;
    let renderSearch;
    let scheduleData;
    let loadError = false;
    let loading = false;
    let view = 'home';
    let renderedCards = [];
    let visibleDepartures = [];
    let currentJourney = null;
    let railView;
    let railOverview;
    let renderRailRadar;
    let railModule;
    let updateScene;
    let lastAlerted;
    let poll;

    function prefs() {
      const saved = Store.getPrefs();
      const line = Config.LINES.includes(saved.line) ? saved.line : 'western';
      const from = Search.getByCode(saved.from, line)?.code ?? null;
      const to = saved.to !== from ? Search.getByCode(saved.to, line)?.code ?? null : null;
      return { ...saved, line, from, to };
    }

    function stationName(code, line) {
      return Search.getByCode(code, line)?.name ?? code;
    }

    function writeRoute(line, from, to) {
      Store.savePrefs({ line, from, to: from === to ? null : to });
      renderHome();
      scheduleDepartureAlert();
    }

    function setLine(line) {
      const current = prefs();
      if (line === current.line) return;
      const from = Search.getByCode(current.from, line)?.code ?? null;
      const to = from ? Search.getByCode(current.to, line)?.code ?? null : null;
      writeRoute(line, from, to);
    }

    function openSearch(mode, trigger) {
      navigation.go(mode, { trigger });
    }

    function applyShortcut() {
      const url = new URL(location.href);
      const line = url.searchParams.get('line');
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      if (!Config.LINES.includes(line) || !Search.getByCode(from, line)) return;
      Store.savePrefs({ line, from, to: to !== from && Search.getByCode(to, line) ? to : null });
      ['line', 'from', 'to'].forEach(key => url.searchParams.delete(key));
      history.replaceState(history.state, '', url);
    }

    async function loadSchedules() {
      if (loading) return;
      loading = true;
      loadError = false;
      if (!scheduleData) renderHome();
      try {
        const fresh = API.loadSchedules().catch(error => ({ error }));
        const cached = await Store.getCachedSchedules().catch(() => null);
        if (cached && !scheduleData) {
          scheduleData = cached;
          Search.index(cached);
          applyShortcut();
          refreshScheduleViews();
        }
        const { data, error } = await fresh;
        if (error) throw error;
        scheduleData = data;
        Search.index(data);
        applyShortcut();
        Store.cacheSchedules(data).catch(error => console.warn('[Store] IDB write failed:', error));
      } catch (error) {
        loadError = !scheduleData;
        if (loadError) console.warn('[TrainTrack] Schedule data unavailable:', error);
      } finally {
        loading = false;
        refreshScheduleViews();
        scheduleDepartureAlert();
      }
    }

    function refreshScheduleViews() {
      renderHome();
      if (view === 'search-to' && scheduleData && !prefs().from) {
        navigation.go('search-from', { replace: true });
      } else if (view.startsWith('search-')) renderSearch(view, prefs(), false);
      if (view === 'journey' && !currentJourney) renderJourney(history.state?.train)?.focus();
    }

    function showView(nextView, train, parts) {
      railView = undefined;
      if (view === 'journey') {
        stopJourneyTracking();
        currentJourney = null;
      }
      view = nextView;
      updateScene?.();
      if (view === 'home') {
        if (needsDeparturesRefresh()) renderHome();
        return home.querySelector('h1');
      }
      if (view === 'search-from' || view === 'search-to') {
        if (view === 'search-to' && scheduleData && !prefs().from) {
          navigation.go('search-from', { replace: true });
          return;
        }
        return renderSearch(view, prefs());
      }
      if (view === 'journey') return renderJourney(train);
      if (view === 'rail' || view === 'rail-train') return showRail(view === 'rail-train', parts);
      if (view === 'alerts') return initAlertsView(document.getElementById('alertsView'), {
        stationName, clock24: prefs().clock24,
        openRailChanges: () => navigation.go('rail', { parts: ['changes'] }),
      });
      return initSettingsView(document.getElementById('settingsView'), {
        prefs: prefs(),
        version: Config.VERSION,
        onChange: patch => {
          Store.savePrefs(patch);
          if ('clock24' in patch) renderHome();
          if ('walkTime' in patch) scheduleDepartureAlert();
        },
        onRemindersEnabled: scheduleDepartureAlert,
      });
    }

    function showRail(isTrain, parts) {
      const container = document.getElementById(isTrain ? 'railTrainView' : 'railView');
      if (!renderRailRadar) {
        const label = isTrain ? 'Train details' : 'RailRadar';
        container.innerHTML = `
          <header class="view-header">
            <h1 tabindex="-1">${label}</h1>
            ${isTrain ? `<button type="button" class="sheet-close" aria-label="Close train details">${icon('close')}</button>` : ''}
          </header>
          <p class="rail-status" role="status">Loading RailRadar tools…</p>`;
        container.querySelector('.sheet-close')?.addEventListener('click', () => navigation.backTo('rail'));
        const heading = container.querySelector('h1');
        const current = () => heading.isConnected && !container.hidden && (!isTrain || container.open);
        railModule ??= import('./components/railRadarView.js')
          .then(module => { renderRailRadar = module.initRailRadarView; })
          .catch(error => { railModule = undefined; throw error; });
        railModule.then(() => {
          if (!current()) return;
          const restoreFocus = document.activeElement === heading;
          const nextHeading = showRail(isTrain, parts);
          if (restoreFocus) nextHeading.focus({ preventScroll: true });
        }, () => {
          if (!current()) return;
          container.querySelector('.rail-status').textContent = 'RailRadar tools could not load.';
          const retry = document.createElement('button');
          retry.className = 'btn btn-secondary';
          retry.type = 'button';
          retry.textContent = 'Try again';
          retry.addEventListener('click', () => showRail(isTrain, parts).focus());
          container.append(retry);
        });
        return heading;
      }

      const clock24 = prefs().clock24;
      const key = JSON.stringify([parts, clock24]);
      if (isTrain && !railOverview) {
        railOverview = {
          key: JSON.stringify([[], clock24]),
          instance: renderRailRadar(document.getElementById('railView'), { navigation, parts: [], clock24 }),
        };
      }
      if (!isTrain && railOverview?.key === key) railView = railOverview.instance;
      else {
        railView = renderRailRadar(container, { navigation, parts, isTrain, clock24, homeDestination: prefs().to });
        if (!isTrain) railOverview = { key, instance: railView };
      }
      return railView.heading;
    }

    function matchingDepartures(route = prefs()) {
      if (!route.from) return [];
      return getNextDepartures(scheduleData?.trains?.[route.line] ?? [], route.from, route.to);
    }

    function setEmpty(title, hint, label, onClick, busy = false) {
      hero.hidden = true;
      list.innerHTML = `
        <div class="empty-state" role="status">
          ${busy ? '<div class="spinner" aria-hidden="true"></div>' : ''}
          <strong>${title}</strong>
          <p class="empty-hint">${hint}</p>
        </div>`;
      if (!label) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-secondary';
      button.textContent = label;
      button.addEventListener('click', () => onClick(button));
      list.firstElementChild.append(button);
    }

    function renderHome() {
      const route = prefs();
      const { line, from, to, clock24 } = route;
      document.getElementById('scheduleSource').textContent = String(line).startsWith('metro_')
        ? 'Sample Metro timetable. Confirm departures with the operator.'
        : 'Indicative offline timetable. Use Live board for reported times.';
      const available = Boolean(scheduleData);
      lines.forEach(button => {
        const active = button.dataset.line === line;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
        button.disabled = !available;
      });
      originButton.disabled = !available;
      document.getElementById('btnHeaderSearch').disabled = !available;
      destinationButton.disabled = !from;
      swapRoute.disabled = !from || !to;
      document.getElementById('originName').textContent = from ? stationName(from, line) : 'Choose station';
      document.getElementById('destinationName').textContent = to ? stationName(to, line) : 'Any destination';
      renderSavedJourneys();

      renderedCards = [];
      visibleDepartures = [];
      if (!available) {
        if (loadError) setEmpty('Train data unavailable', 'Reconnect to load the timetable.', 'Try again', loadSchedules);
        else setEmpty('Loading timetable…', '', null, null, true);
        return;
      }
      if (!from) {
        setEmpty('Choose a departure station', `Select where you’ll board on ${escapeHTML(LINE_NAMES[line])}, or search across all lines.`, 'Choose station', () => openSearch('search-from', originButton));
        return;
      }

      const departures = matchingDepartures(route);
      if (!departures.length) {
        if (to) setEmpty('No scheduled trains for this route', 'Choose another destination or see all departures from your station.', 'Show all destinations', () => {
          writeRoute(line, from, null);
          destinationButton.focus();
        });
        else setEmpty('No scheduled departures here', 'Choose another station to check the timetable.', 'Change departure station', () => openSearch('search-from', originButton));
        return;
      }

      const soon = departures.filter(departure => minutesUntil(departure.at) <= 120);
      visibleDepartures = (soon.length ? soon : departures).slice(0, 5);
      list.replaceChildren();
      const saved = Store.getFavourites();
      for (const journey of visibleDepartures) {
        const card = createTrainCard(journey, {
          clock24,
          stationName: code => stationName(code, line),
          isSaved: saved.some(item => item.from === journey.from && item.to === journey.to && item.line === line),
          onSave: () => toggleSaved(journey.from, journey.to, line),
          onOpen: trigger => openJourney(journey, line, trigger),
        });
        renderedCards.push({ card, journey });
        list.append(card);
      }
      renderHero(visibleDepartures[0], line, clock24);
    }

    function renderHero(journey, line, clock24) {
      const from = escapeHTML(stationName(journey.from, line));
      const to = escapeHTML(stationName(journey.to, line));
      const time = formatTime(journey.at, clock24);
      const tomorrow = isFollowingDay(journey.at);
      hero.hidden = false;
      hero.innerHTML = `
        <p class="hero-label">${icon('shuttle')} ${String(line).startsWith('metro_') ? 'Sample Metro departure' : 'Next scheduled train'}</p>
        <div class="hero-body">
          <div class="hero-route-info">
            <h2>${from} → ${to}</h2>
            <p class="hero-platform">${tomorrow ? 'Tomorrow · ' : ''}${time}${journey.platform ? ` · Platform ${escapeHTML(journey.platform)}` : ''}</p>
          </div>
          <div class="hero-ring-wrapper" id="hero-ring-label" role="img">
            <div class="hero-ring" aria-hidden="true">
              <span class="hero-countdown" id="hero-countdown"></span>
              <span class="hero-unit">min</span>
            </div>
          </div>
        </div>
        <button class="cta-button hero-cta" type="button" id="btnHeroJourney" aria-haspopup="dialog">View journey${icon('right')}</button>`;
      const button = document.getElementById('btnHeroJourney');
      button.addEventListener('click', () => openJourney(journey, line, button));
      updateCountdowns();
    }

    function openJourney(journey, line, trigger) {
      const { id, from, to, at } = journey;
      navigation.go('journey', { train: { id, line, from, to, at }, trigger });
    }

    function renderJourney(selection) {
      const container = document.getElementById('journeyTracker');
      const train = selection && scheduleData?.trains?.[selection.line]?.find(t => trainId(t) === selection.id);
      const journey = train && getJourney(train, selection.from, selection.to);
      if (!journey) {
        container.innerHTML = `
          <div class="view-header"><h1 tabindex="-1">Journey details</h1></div>
          <div class="empty-state" role="status">
            <p>${loading && selection ? 'Loading journey…' : 'Choose a departure from Home to see its journey.'}</p>
            <button class="btn btn-secondary" type="button">Back to departures</button>
          </div>`;
        container.querySelector('button').addEventListener('click', navigation.backHome);
        return container.querySelector('h1');
      }
      journey.at = selection.at;
      currentJourney = journey;
      const tracker = initJourneyTracker(container, journey, {
        back: navigation.backHome,
        clock24: prefs().clock24,
        stationName: code => stationName(code, selection.line),
        openStationBoard: () => openRailStation(journey.from, selection.line),
      });
      return tracker.heading;
    }

    function toggleSaved(from, to, line) {
      const saved = Store.getFavourites().some(item => item.from === from && item.to === to && item.line === line);
      if (saved) Store.removeFavourite(from, to, line);
      else Store.addFavourite(from, to, line);
      renderSavedJourneys();
      updateSavedButtons();
    }

    function updateSavedButtons() {
      const saved = Store.getFavourites();
      const line = prefs().line;
      renderedCards.forEach(({ card, journey }) => {
        card.setSaved(saved.some(item => item.from === journey.from && item.to === journey.to && item.line === line));
      });
    }

    function renderSavedJourneys() {
      const container = document.querySelector('.journey-list');
      container.replaceChildren();
      for (const { from, to, line } of Store.getFavourites()) {
        if (!Search.getByCode(from, line) || !Search.getByCode(to, line)) continue;
        const names = `${stationName(from, line)} → ${stationName(to, line)}`;
        const item = document.createElement('div');
        item.className = 'journey-badge';
        item.innerHTML = `
          <button class="journey-select" type="button">${escapeHTML(names)}</button>
          <button class="journey-swap" type="button" aria-label="Use reverse route" title="Use reverse route">${icon('swap')}</button>
          <button class="journey-remove" type="button" aria-label="Remove saved journey" title="Remove saved journey">${icon('close')}</button>`;
        item.querySelector('.journey-select').addEventListener('click', () => {
          writeRoute(line, from, to);
          originButton.focus();
        });
        item.querySelector('.journey-swap').addEventListener('click', () => {
          writeRoute(line, to, from);
          originButton.focus();
        });
        item.querySelector('.journey-remove').addEventListener('click', () => {
          Store.removeFavourite(from, to, line);
          renderSavedJourneys();
          updateSavedButtons();
          (container.querySelector('.journey-select') ?? originButton).focus();
        });
        container.append(item);
      }
      container.closest('section').hidden = !container.childElementCount;
    }

    function openRailStation(code, line) {
      navigation.go('rail', { parts: ['station', '', stationName(code, line)] });
    }

    function refreshLive() {
      if (!document.hidden) railView?.refresh(prefs().autoref);
    }

    function updateCountdowns() {
      const next = visibleDepartures[0];
      if (!next) return;
      const remaining = minutesUntil(next.at);
      const display = document.getElementById('hero-countdown');
      hero.style.setProperty('--progress', `${Math.max(0, Math.min(100, (120 - remaining) / 1.2))}%`);
      display.textContent = remaining > 120 ? '—' : String(Math.max(0, remaining));
      hero.querySelector('.hero-unit').hidden = remaining > 120;
      hero.querySelector('#hero-ring-label').setAttribute('aria-label', calculateCountdown(next.at));
      renderedCards.forEach(({ card, journey }) => card.updateCountdown(journey.at));
    }

    function needsDeparturesRefresh() {
      return visibleDepartures.length > 0 && minutesUntil(visibleDepartures[0].at) < 0;
    }

    async function scheduleDepartureAlert() {
      if (!scheduleData || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const route = prefs();
      const next = matchingDepartures(route)[0];
      if (!next) return;
      const walk = Number(route.walkTime) || Config.DEFAULT_WALK_TIME;
      const away = minutesUntil(next.at);
      const key = `${next.id}:${next.from}:${next.at}`;
      if (away <= 0 || away > walk + 10 || lastAlerted === key) return;
      lastAlerted = key;
      const title = 'TrainTrack · Time to leave';
      const options = {
        body: `${next.train.name || 'Your train'} departs in ${away} min. Walk time: ${walk} min.`,
        icon: './icons/icon-192.png',
        tag: 'departure-alert',
        data: new URL('./#home', location.href).href,
      };
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration?.active) await registration.showNotification(title, options);
        else new Notification(title, options);
      } catch {
        if (lastAlerted === key) lastAlerted = null;
      }
    }

    function tick() {
      if (view === 'home' && needsDeparturesRefresh()) renderHome();
      else {
        updateCountdowns();
        refreshLive();
      }
      scheduleDepartureAlert();
    }

    function initTrainScene() {
      const motion = matchMedia('(prefers-reduced-motion: no-preference)');
      const scene = document.getElementById('railScene');
      const replay = document.getElementById('replayTrain');
      let played = false;
      const play = () => {
        if (!motion.matches || document.hidden) return;
        played = true;
        const animations = scene.getAnimations({ subtree: true });
        if (!animations.length) scene.classList.add('scene-started', 'is-playing');
        else animations.forEach(animation => { animation.currentTime = 0; animation.play(); });
      };
      function updateMotion() {
        replay.hidden = !motion.matches;
        if (!motion.matches || home.hidden || document.hidden) scene.classList.remove('is-playing');
        else if (!played) play();
      }
      replay.addEventListener('click', play);
      scene.querySelector('.rail-vehicle').addEventListener('animationend', () => scene.classList.remove('is-playing'));
      motion.addEventListener('change', updateMotion);
      document.addEventListener('visibilitychange', updateMotion);
      return updateMotion;
    }

    async function boot() {
      navigation = initBottomNav(showView);
      renderSearch = initSearch({
        search: Search,
        onBack: navigation.backHome,
        onAnyDestination: () => {
          const { line, from } = prefs();
          writeRoute(line, from, null);
          navigation.backHome();
        },
        onSelect: (station, mode) => {
          const current = prefs();
          if (mode === 'search-to') writeRoute(current.line, current.from, station.code);
          else writeRoute(station.line, station.code, station.line === current.line ? current.to : null);
          navigation.backHome();
        },
      });

      const headerSearch = document.getElementById('btnHeaderSearch');
      headerSearch.addEventListener('click', () => openSearch('search-from', headerSearch));
      originButton.addEventListener('click', () => openSearch('search-from', originButton));
      stationBoard.addEventListener('click', () => {
        const { from, line } = prefs();
        if (from && !line.startsWith('metro_')) openRailStation(from, line);
        else navigation.go('rail', { parts: ['station'] });
      });
      document.querySelectorAll('[data-rail-tool]').forEach(button => {
        button.addEventListener('click', () => {
          const route = prefs();
          const prefill = button.dataset.railTool === 'plan' && !route.line.startsWith('metro_')
            ? [route.from ?? '', route.to ?? ''] : [];
          navigation.go('rail', { parts: [button.dataset.railTool, ...prefill] });
        });
      });
      destinationButton.addEventListener('click', () => openSearch('search-to', destinationButton));
      swapRoute.addEventListener('click', () => {
        const { line, from, to } = prefs();
        if (from && to) writeRoute(line, to, from);
      });
      lines.forEach(button => button.addEventListener('click', () => setLine(button.dataset.line)));
      const initialLoad = loadSchedules();
      navigation.render();
      await initialLoad;
      updateScene = initTrainScene();
      requestAnimationFrame(updateScene);
      if (!document.hidden) poll = setInterval(tick, Config.POLL_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        clearInterval(poll);
        if (document.hidden) return;
        tick();
        poll = setInterval(tick, Config.POLL_INTERVAL_MS);
      });
      window.addEventListener('online', () => {
        if (!scheduleData) loadSchedules();
        else refreshLive();
      });
    }

    return { boot, getScheduleData: () => scheduleData };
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
