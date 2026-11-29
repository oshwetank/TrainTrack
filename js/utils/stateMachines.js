/**
 * Explicit state models for TrainTrack.
 *
 * Every function here is pure (or takes its side-effecting dependencies as
 * arguments) and touches no DOM, so the transitions can be unit-tested with
 * `node --test tests/`. The app modules own *when* events happen; these
 * models own *what is allowed* to happen.
 */

/* ══ ISM-01 · Remote resource record (live boards, live trains, alerts) ══════
   phase:  'idle' → 'loading' → 'ready' | 'failed' → 'loading' → …
   `data` survives a failure so a recent result can still be shown.        */

export const PHASE = Object.freeze({ IDLE: 'idle', LOADING: 'loading', READY: 'ready', FAILED: 'failed' });

export function resourceInitial() {
  return { phase: PHASE.IDLE, data: null, fetchedAt: 0, errorStatus: null, retryAt: 0 };
}

/**
 * events: { type: 'FETCH_START' }
 *         { type: 'FETCH_OK',   data, now }
 *         { type: 'FETCH_FAIL', status, now, retryAfterMs, backoffMs }
 * Illegal transitions return the record unchanged (same object), e.g. a
 * second FETCH_START while loading, or a late OK/FAIL after a reset.
 */
export function resourceReducer(rec, ev) {
  switch (ev.type) {
    case 'FETCH_START':
      if (rec.phase === PHASE.LOADING) return rec;
      return { ...rec, phase: PHASE.LOADING };
    case 'FETCH_OK':
      if (rec.phase !== PHASE.LOADING) return rec;
      return { phase: PHASE.READY, data: ev.data, fetchedAt: ev.now, errorStatus: null, retryAt: 0 };
    case 'FETCH_FAIL':
      if (rec.phase !== PHASE.LOADING) return rec;
      return {
        ...rec,
        phase: PHASE.FAILED,
        errorStatus: ev.status ?? null,
        retryAt: ev.now + (ev.retryAfterMs > 0 ? ev.retryAfterMs : (ev.backoffMs ?? 0)),
      };
    case 'RESET':
      return resourceInitial();
    default:
      return rec;
  }
}

/** Data young enough to show, or null */
export function usableData(rec, now, maxAgeMs) {
  return rec.data != null && now - rec.fetchedAt < maxAgeMs ? rec.data : null;
}

/**
 * Whether a fetch may start now.
 *  - never while hidden, already loading, or backing off after a failure;
 *  - always when there is nothing usable (no data, or older than maxAge) —
 *    this holds even with auto-refresh off, so the view can't get stuck;
 *  - when auto-refresh is on, also once the data is older than ttl.
 */
export function shouldFetch(rec, now, { ttlMs, maxAgeMs, autoref, visible }) {
  if (!visible) return false;
  if (rec.phase === PHASE.LOADING) return false;
  if (rec.phase === PHASE.FAILED && now < rec.retryAt) return false;
  if (usableData(rec, now, maxAgeMs) == null) return true;
  return !!autoref && now - rec.fetchedAt >= ttlMs;
}

/**
 * What the station bar says about live data. Total over every record state:
 * 'live' | 'loading' | 'quota' | 'error' | 'timetable'.
 */
export function liveState(rec, now, maxAgeMs) {
  if (usableData(rec, now, maxAgeMs) != null) return 'live';
  if (rec.phase === PHASE.LOADING) return 'loading';
  if (rec.phase === PHASE.FAILED) return rec.errorStatus === 429 ? 'quota' : 'error';
  return 'timetable';
}

/* ══ ISM-02 · Polling scheduler ════════════════════════════════════════════
   'stopped' → start → 'running' | 'paused' (if hidden at start)
   'running' ⇄ 'paused' via pause/resume; every call is idempotent, so a
   repeated "visible" event can never stack a second set of intervals.     */

export function createScheduler({ tasks, setIntervalFn, clearIntervalFn, isHidden }) {
  let state = 'stopped';
  let ids = [];

  const runAll = () => tasks.forEach(t => t.fn());
  const arm    = () => { ids = tasks.map(t => setIntervalFn(t.fn, t.ms)); };
  const disarm = () => { ids.forEach(id => clearIntervalFn(id)); ids = []; };

  return {
    get state() { return state; },
    get timerCount() { return ids.length; },
    start() {
      if (state !== 'stopped') return;
      if (isHidden()) { state = 'paused'; return; }
      runAll(); arm(); state = 'running';
    },
    pause() {
      if (state !== 'running') return;
      disarm(); state = 'paused';
    },
    resume() {
      if (state !== 'paused') return;
      runAll(); arm(); state = 'running';
    },
    stop() { disarm(); state = 'stopped'; },
  };
}

/* ══ ISM-03 · Departure ("time to leave") alert ═══════════════════════════
   state: { station, active: { key, departsAt } | null, fired: string[] }
   - Only a *catchable* train is a target: minutesUntil ≥ walkMins.
   - Fire when it is within walkMins + bufferMins.
   - Key = train number @ scheduled time at the station, so a live delay
     change never makes the same train look new.
   - One active alert at a time: after firing, stay quiet until that train
     has departed (now ≥ departsAt). Changing station re-arms.            */

export function alertInitial(station = null) {
  return { station, active: null, fired: [] };
}

export function trainAlertKey(t) {
  return `${t.trainNo || t.number}@${t.stationDeparture?.time ?? ''}`;
}

/**
 * Pure step. Returns { state, fire } where fire is the train to notify about
 * (or null). `upcoming` must be sorted soonest-first with `minutesUntil`.
 */
export function alertStep(state, { station, upcoming, walkMins, now, bufferMins = 5 }) {
  let s = state.station === station ? state : alertInitial(station);
  if (s.active && now >= s.active.departsAt) s = { ...s, active: null };
  if (!station || s.active) return { state: s, fire: null };

  const target = upcoming.find(t => t.minutesUntil >= walkMins && t.live?.type !== 'cancelled');
  if (!target || target.minutesUntil > walkMins + bufferMins) return { state: s, fire: null };

  const key = trainAlertKey(target);
  if (s.fired.includes(key)) return { state: s, fire: null };

  return {
    state: {
      station,
      active: { key, departsAt: now + target.minutesUntil * 60_000 },
      fired: [...s.fired, key].slice(-50),
    },
    fire: target,
  };
}

/* ══ ISM-04 · Saved journeys (storage is the only source of truth) ════════ */

export function journeyKey(j) {
  return `${j.from}|${j.to}|${j.line}`;
}

export function isFavourite(list, j) {
  const k = journeyKey(j);
  return list.some(f => journeyKey(f) === k);
}

/** Flip a journey in the favourites list. Returns { list, saved }. */
export function toggleFavourite(list, j, now = Date.now()) {
  if (isFavourite(list, j)) {
    const k = journeyKey(j);
    return { list: list.filter(f => journeyKey(f) !== k), saved: false };
  }
  return { list: [...list, { from: j.from, to: j.to, line: j.line, addedAt: now }], saved: true };
}

/* ══ ISM-05 · Session token for async work tied to an open view ══════════
   open() issues a fresh id; close() invalidates it. Async results apply
   only while isCurrent(id) — identity is the session, not a train number. */

export function createSession() {
  let seq = 0;
  let current = null;
  return {
    open() { current = ++seq; return current; },
    close() { current = null; },
    isCurrent(id) { return id != null && id === current; },
    get current() { return current; },
  };
}

/* ══ ISM-07 · View router transition ══════════════════════════════════════
   Exactly one view is visible. Returns the transition to apply, or null
   for a no-op (same view, or unknown target).                             */

export const VIEWS = Object.freeze(['home', 'tracker', 'search', 'alerts', 'settings']);

/* Bottom-nav item highlighted for each view */
export const NAV_FOR_VIEW = Object.freeze({
  home: 'home', tracker: 'home', search: 'home', alerts: 'alerts', settings: 'settings',
});

export function routeTransition(current, target) {
  if (!VIEWS.includes(target) || target === current) return null;
  return { hide: current, show: target, nav: NAV_FOR_VIEW[target] };
}
