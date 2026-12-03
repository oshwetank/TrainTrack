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

/* ── Journey planning (From → To) ─────────────────────────────────────────
   Stations are matched by NAME across lines, so "Andheri" covers the
   Western, Harbour and Metro 1 stations and the user never has to pick a
   line. Times come from schedules.json (per-stop times). */

/** [{ line, code }] for every line that has a station called `name` */
export function linesServing(data, name) {
  if (!name) return [];
  const n = String(name).toLowerCase();
  const out = [];
  Object.entries(data?.stations ?? {}).forEach(([line, list]) => {
    const s = (list ?? []).find(st => st.name.toLowerCase() === n);
    if (s) out.push({ line, code: s.code });
  });
  return out;
}

function _mins(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}

/* Minutes from now until the next daily occurrence of HH:MM (0–1439): a
   train that left a minute ago next runs tomorrow. */
function _ahead(depMin, now) {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return (depMin - nowMin + 1440) % 1440;
}

function _result(t, line, boardIdx, alightIdx, now) {
  const deps = t.departures;
  const b = deps[boardIdx], a = deps[alightIdx];
  const depMin = _mins(b.time), arrMin = _mins(a.time);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const ahead = _ahead(depMin, now);
  const board = { station: b.station, time: b.time, platform: b.platform };
  return {
    ...t,
    line: t.line || line,
    board,
    alight: { station: a.station, time: a.time },
    stationDeparture: board,
    minutesUntil: ahead,
    durationMins: arrMin == null ? null : (arrMin - depMin + 1440) % 1440,
    tomorrow: depMin < nowMin,
    stopsBetween: alightIdx - boardIdx,
  };
}

/**
 * Trains from station `fromName` to station `toName`, on every line that
 * serves both, soonest first. Only trains that actually stop at both (in
 * that order) are returned — fast trains that skip either are excluded.
 * Always returns the next trains, even at night (they may be tomorrow's).
 */
export function findJourneys(data, fromName, toName, { now = new Date(), limit = 10 } = {}) {
  const fromLines = linesServing(data, fromName);
  const toLines   = linesServing(data, toName);
  const out = [];
  fromLines.forEach(({ line, code: fc }) => {
    const tc = toLines.find(t => t.line === line)?.code;
    if (!tc || tc === fc) return;
    (data.trains?.[line] ?? []).forEach(t => {
      const deps = t.departures ?? [];
      const i = deps.findIndex(d => d.station === fc && d.time);
      if (i === -1) return;
      const j = deps.findIndex((d, k) => k > i && d.station === tc && d.time);
      if (j === -1) return;
      out.push(_result(t, line, i, j, now));
    });
  });
  out.sort((a, b) => a.minutesUntil - b.minutesUntil || (a.durationMins ?? 0) - (b.durationMins ?? 0));
  return out.slice(0, limit);
}

/** Departures from `fromName` on every line, soonest first (to the terminus) */
export function findDepartures(data, fromName, { now = new Date(), limit = 8 } = {}) {
  const out = [];
  linesServing(data, fromName).forEach(({ line, code }) => {
    (data.trains?.[line] ?? []).forEach(t => {
      const deps = t.departures ?? [];
      const i = deps.findIndex(d => d.station === code && d.time);
      if (i === -1 || i === deps.length - 1) return;           /* terminates here */
      out.push(_result(t, line, i, deps.length - 1, now));
    });
  });
  out.sort((a, b) => a.minutesUntil - b.minutesUntil);
  return out.slice(0, limit);
}

/** Lines connecting two stations directly (for "no direct train" help) */
export function commonLines(data, fromName, toName) {
  const to = new Set(linesServing(data, toName).map(x => x.line));
  return linesServing(data, fromName).filter(x => to.has(x.line)).map(x => x.line);
}

/* ── RailRadar "trains between stations" (real timetable) ─────────────────
   GET /v1/trains/between/{from}/{to}?type=local — static, so the app keeps
   a compact copy for a day (see API.fetchBetween in app.js). */

const _DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Keep only what the journey list needs (≈ 4× smaller than the response) */
export function compactBetween(data) {
  return (data?.trains ?? []).map(t => ({
    n: String(t.train?.number ?? ''),
    name: t.train?.name ?? '',
    ac: /\bAC\b/.test(t.train?.type ?? ''),
    days: t.train?.runDays ?? _DAYS,
    from: t.from?.code, dep: t.from?.departure, dday: t.from?.day ?? 1,
    to: t.to?.code, arr: t.to?.arrival,
    dur: t.duration ?? null,
    halts: t.totalHaltsBetween ?? null,
  })).filter(t => t.n && t.dep && t.arr);
}

/**
 * Compact between-list → journey rows (same shape as findJourneys()), next
 * departures first. A train counts as running on a date if its run day (the
 * day it leaves its origin, `dday` days earlier) is in `days`.
 * Fast/slow is read from the number of halts: a train stopping at ≤ 60 % of
 * the most stops on this pair is "Fast".
 */
export function betweenToJourneys(list, { now = new Date(), line = null, limit = 10 } = {}) {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const maxHalts = Math.max(0, ...list.map(t => t.halts ?? 0));
  const runsOn = (t, date) => {
    const origin = new Date(date);
    origin.setDate(origin.getDate() - ((t.dday ?? 1) - 1));
    return (t.days ?? _DAYS).includes(_DAYS[origin.getDay()]);
  };
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);

  const out = [];
  list.forEach(t => {
    const depMin = _mins(t.dep);
    if (depMin == null) return;
    const isTomorrow = depMin < nowMin;
    if (!runsOn(t, isTomorrow ? tomorrow : now)) return;
    const board = { station: t.from, time: t.dep, platform: undefined };
    const fast = maxHalts > 0 && t.halts != null && t.halts <= maxHalts * 0.6;
    out.push({
      trainNo: t.n,
      name: t.name,
      type: t.ac ? 'AC' : fast ? 'Fast' : 'Slow',
      line,
      from: t.from,
      to: t.to,
      /* Your two stops, until the tracker loads the train's full run */
      route: [t.from, t.to],
      departures: [{ station: t.from, time: t.dep }, { station: t.to, time: t.arr }],
      board,
      alight: { station: t.to, time: t.arr },
      stationDeparture: board,
      minutesUntil: (depMin - nowMin + 1440) % 1440,
      durationMins: t.dur,
      tomorrow: isTomorrow,
      stopsBetween: t.halts != null ? t.halts + 1 : null,
      isLive: true,                       /* a real train: the tracker can fetch its run */
      live: { type: 'scheduled', delayMinutes: null },
      source: 'railradar',
    });
  });
  out.sort((a, b) => a.minutesUntil - b.minutesUntil);
  return out.slice(0, limit);
}

/**
 * Add live status from the From station's live board to journey rows, by
 * real train number: delay, expected departure, platform, cancelled.
 * Trains the board says have already left (early, or simply gone) are
 * dropped, and the rest re-sorted by expected departure.
 */
export function annotateWithBoard(journeys, board, { now = new Date() } = {}) {
  const byNo = new Map((board?.trains ?? []).map(b => [String(b.train?.number), b]));
  return journeys.map(j => {
    const b = byNo.get(String(j.trainNo));
    if (!b?.live) return j;
    const delay = b.live.type === 'scheduled' ? null : (Number.isFinite(b.live.delayMinutes) ? b.live.delayMinutes : null);
    const exp = b.live.expectedDepartureTime ? new Date(b.live.expectedDepartureTime) : null;
    const expectedTime = exp && !isNaN(exp)
      ? `${String(exp.getHours()).padStart(2, '0')}:${String(exp.getMinutes()).padStart(2, '0')}` : undefined;
    const platform = b.stop?.platform ?? j.board.platform;
    const board2 = { ...j.board, platform };
    const gone = b.live.type === 'departed' || (exp && !isNaN(exp) && exp - now < -30_000 && !j.tomorrow);
    return {
      ...j,
      board: board2,
      stationDeparture: board2,
      expectedTime,
      minutesUntil: exp && !isNaN(exp) && !j.tomorrow ? Math.max(0, Math.floor((exp - now) / 60000)) : j.minutesUntil,
      live: { type: b.live.type, delayMinutes: delay },
      gone,
    };
  }).filter(j => !j.gone).sort((a, b) => a.minutesUntil - b.minutesUntil);
}
