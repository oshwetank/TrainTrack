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
const _warnedMalformed = new Set();   /* log each skipped train once */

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
        if (!_warnedMalformed.has(line + (t.number ?? t.trainNo))) {
          _warnedMalformed.add(line + (t.number ?? t.trainNo));
          console.info('[TrainTrack] Skipping malformed train', t.number ?? t.trainNo ?? '?', 'on', line);
        }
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

/* ── RailRadar live station board ───────────────────────────────────────────
   https://railradar.in/docs/station-live-board — GET /v1/stations/{code}/live */

/* The timetable gives some Harbour stations a "_H" code (ADH_H); RailRadar
   uses the real Indian Railways code (ADH). */
export function liveStationCode(code) {
  return String(code || '').replace(/_H$/, '');
}

function _hhmm(iso) {
  if (typeof iso !== 'string') return null;
  const m = iso.match(/T(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : null;
}

/* Add names RailRadar reports for codes the timetable doesn't know */
export function registerStationNames(pairs) {
  pairs.forEach(([code, name]) => {
    if (code && name && !_stationNames.has(code)) _stationNames.set(code, name);
  });
}

/**
 * Turn a live board into the train shape the home view renders.
 *  - lineStations: station codes of the active line, in line order (any
 *    "_H" suffix stripped). A train is on the line when both its source and
 *    destination are on it — this splits Western/Harbour trains at Andheri
 *    and drops long-distance trains, which start or end elsewhere.
 *  - to: optional destination code; kept when the train terminates there or
 *    `to` lies between the station and the train's destination on the line.
 *    A fast train may still run through `to` and the board can't tell, so
 *    such trains carry `unconfirmedStop: to` and the card says so.
 * Only locals that halt and depart within the next `windowMins` are kept.
 */
export function boardToTrains(board, { stationCode, lineStations, line, to = null, now = new Date(), windowMins = 120, limit = 5 }) {
  const order = new Map(lineStations.map((c, i) => [c, i]));
  const trains = [];

  (board?.trains ?? []).forEach(({ train, stop, live }) => {
    if (!train || !stop || !live) return;
    if (!/suburban|emu|local/i.test(train.type || '')) return;
    if (!stop.isHalt || !stop.departure) return;              /* terminates here / passes */
    if (live.type === 'departed') return;
    if (!order.has(train.source) || !order.has(train.destination)) return;

    if (to) {
      const iS = order.get(stationCode), iD = order.get(train.destination), iT = order.get(to);
      if (iS == null || iT == null) return;
      const between = (iS < iD && iT > iS && iT <= iD) || (iS > iD && iT < iS && iT >= iD);
      if (train.destination !== to && !between) return;
    }

    const delay = Number.isFinite(live.delayMinutes) ? live.delayMinutes : null;
    let expected = live.expectedDepartureTime ? new Date(live.expectedDepartureTime) : null;
    if (!expected || isNaN(expected)) {
      expected = new Date(now);
      const [h, m] = stop.departure.split(':').map(Number);
      expected.setHours(h, m + (delay ?? 0), 0, 0);
    }
    const mins = Math.floor((expected - now) / 60000);
    if (mins < 0 || mins > windowMins) return;

    const isAC = /\bAC\b/.test(train.type || '');
    trains.push({
      trainNo: String(train.number),
      name: train.name,
      type: isAC ? 'AC Local' : 'Local',
      line,
      from: train.source,
      to: train.destination,
      route: [],
      departures: [{ station: stationCode, time: stop.departure, platform: stop.platform }],
      stationDeparture: { station: stationCode, time: stop.departure, platform: stop.platform },
      expectedTime: `${String(expected.getHours()).padStart(2, '0')}:${String(expected.getMinutes()).padStart(2, '0')}`,
      minutesUntil: mins,
      isLive: true,
      live: { type: live.type, delayMinutes: live.type === 'scheduled' ? null : delay },
      /* `to` lies on the way but isn't the terminus: the board can't say
         whether this (possibly fast) train stops there */
      unconfirmedStop: to && train.destination !== to ? to : null,
    });
  });

  trains.sort((a, b) => a.minutesUntil - b.minutesUntil);
  return trains.slice(0, limit);
}

/**
 * Turn RailRadar's live running status (GET /v1/trains/{number}/live,
 * haltsOnly=true) into the timetable train shape the journey tracker uses.
 */
export function liveTrainToTrain(data, base = {}) {
  const halts = (data?.route ?? []).filter(r => r.isHalt !== false);
  if (!halts.length) return null;
  registerStationNames(halts.map(r => [r.stationCode, r.stationName]));
  const departures = halts.map(r => ({
    station: r.stationCode,
    time: _hhmm(r.scheduledDeparture) || _hhmm(r.scheduledArrival) || '',
    platform: r.platform ?? undefined,
  }));
  return {
    ...base,
    trainNo: String(data.trainNumber ?? base.trainNo),
    name: data.trainName ?? base.name,
    from: departures[0].station,
    to: departures.at(-1).station,
    route: departures.map(d => d.station),
    departures,
    live: { ...(base.live || {}), delayMinutes: data.delayMinutes ?? base.live?.delayMinutes ?? null },
  };
}
