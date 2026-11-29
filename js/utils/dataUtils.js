/**
 * Data utilities for train filtering and route manipulation
 */

import { minutesUntil } from './timeUtils.js';

/* AbortSignal.timeout polyfill for Chrome <103, older Android WebViews */
export function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms);
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), ms);
  return ctrl.signal;
}

/* ── Station names ──────────────────────────────────────────────────────────
   Codes are what the timetable uses; names are what people read. The app
   calls setStationNames() once schedules load; stationName() falls back to
   the code for anything unknown. */
let _stationNames = new Map();

export function setStationNames(scheduleData) {
  _stationNames = new Map();
  Object.values(scheduleData?.stations ?? {}).forEach(list =>
    (list ?? []).forEach(s => { if (!_stationNames.has(s.code)) _stationNames.set(s.code, s.name); }));
}

export function stationName(code) {
  if (code == null || code === '') return '';
  return _stationNames.get(code) ?? String(code);
}

/* "Andheri (H)" and "Andheri (Harbour)" are the same place as "Andheri" */
function _baseName(name) {
  return String(name).replace(/\s*\((h|harbour)\)\s*$/i, '').trim().toLowerCase();
}

/**
 * Clean up known inconsistencies in schedules.json at load time (the file
 * itself is read-only — see CONTEXT.md). Returns a new object:
 *  - Legacy entries ({ number, departure }) get trainNo/from/to and a
 *    one-element `departures` from their origin time. Intermediate times are
 *    unknown, so these trains are only listed at their origin.
 *  - Duplicate stations within a line (e.g. Saphale SAH/SAP, Goregaon
 *    GMN_H/GRD) collapse onto the code the timetable actually uses, and
 *    legacy routes are remapped onto it.
 *  - Legacy trains whose route still has codes unknown on their line are
 *    dropped (96001 "Panvel - Goregaon" routes through Central/Western codes).
 */
export function normalizeSchedules(data) {
  if (!data?.trains || !data?.stations) return data;
  const stations = {};
  const trains = {};

  Object.keys(data.trains).forEach(line => {
    const list    = data.trains[line] ?? [];
    const lineStn = data.stations[line] ?? [];

    /* Codes used by well-formed trains are canonical */
    const used = new Set();
    list.forEach(t => (t.departures ?? []).forEach(d => used.add(d.station)));

    const groups = new Map();  /* base name -> [station] */
    lineStn.forEach(s => {
      const k = _baseName(s.name);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    });
    const alias = new Map();   /* code -> canonical code */
    const keep  = [];
    groups.forEach(group => {
      const canon = group.find(s => used.has(s.code)) ?? group[0];
      group.forEach(s => alias.set(s.code, canon.code));
      keep.push({ ...canon, name: canon.name.replace(/\s*\((H|Harbour)\)\s*$/, '') });
    });
    const keepOrder = lineStn.filter(s => keep.some(k => k.code === s.code))
      .map(s => keep.find(k => k.code === s.code));
    stations[line] = keepOrder;
    const known = new Set(keepOrder.map(s => s.code));

    trains[line] = [];
    list.forEach(t => {
      if (Array.isArray(t.departures) && t.departures.length) { trains[line].push(t); return; }
      const route = (t.route || t.stops || []).map(c => alias.get(c) ?? c);
      const time  = t.departure?.time || t.departureTime;
      if (!route.length || !time || route.some(c => !known.has(c))) {
        console.warn('[TrainTrack] Skipping malformed train', t.number ?? t.trainNo ?? '?', 'on', line);
        return;
      }
      trains[line].push({
        ...t,
        trainNo: t.trainNo ?? `${line}-${t.number}`,
        line: t.line ?? line,
        from: route[0],
        to: route[route.length - 1],
        route,
        stops: route,
        halts: route,
        departures: [{ station: route[0], time, platform: t.departure?.platform }],
      });
    });
  });

  /* Lines that have stations but no trains */
  Object.keys(data.stations).forEach(line => { if (!stations[line]) stations[line] = data.stations[line]; });
  return { ...data, stations, trains };
}

/**
 * The departure of `train` from `station` — { station, time, platform } — or
 * null if the train does not halt there (fast trains list skipped stations in
 * `route` but only real halts in `departures`), terminates there, or has no
 * known time there. With no station, returns the departure from the origin.
 */
export function getStationDeparture(train, station = null) {
  const deps = train.departures;
  if (Array.isArray(deps) && deps.length) {
    if (!station) return deps[0];
    if (deps[deps.length - 1].station === station) return null; // terminates here
    return deps.find(d => d.station === station && d.time) ?? null;
  }

  /* Legacy entries: a single origin `departure` and no per-station times */
  const route  = train.route || train.stops || [];
  const origin = route[0];
  const time   = train.departure?.time || train.departureTime;
  if (!time || !origin) return null;
  if (station && station !== origin) return null;
  return { station: origin, time, platform: train.departure?.platform ?? train.platform };
}

/**
 * Trains departing `station` (or their origin, when no station is given)
 * within the next 2 hours, soonest first. With `to`, only trains that stop at
 * `to` after `station` are kept. Each result is a shallow copy of the
 * train with `stationDeparture` ({ station, time, platform }) and
 * `minutesUntil` added.
 */
export function getNextDepartures(trains, station, limit = 5, now = new Date(), to = null) {
  const WINDOW_MINS = 120;
  const upcoming = [];

  (trains || []).forEach(t => {
    const dep = getStationDeparture(t, station);
    if (!dep?.time) return;
    if (to) {
      const halts = (t.departures ?? []).map(d => d.station);
      const iTo   = halts.lastIndexOf(to);
      if (iTo === -1 || iTo <= halts.indexOf(dep.station)) return;
    }
    const mins = minutesUntil(dep.time, now);
    if (isNaN(mins) || mins < 0 || mins > WINDOW_MINS) return;
    upcoming.push({ ...t, stationDeparture: dep, minutesUntil: mins });
  });

  upcoming.sort((a, b) => a.minutesUntil - b.minutesUntil);
  return upcoming.slice(0, limit);
}

/**
 * Escapes potentially unsafe characters to prevent DOM-based XSS when injecting strings into innerHTML.
 */
export function escapeHTML(str) {
  if (typeof str !== 'string') return String(str || '');
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
