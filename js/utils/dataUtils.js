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

export function filterTrainsByRoute(trains, origin, destination) {
  if (!trains || !Array.isArray(trains)) return [];
  
  return trains.filter(t => {
    if (!origin && !destination) return true;
    
    // Fall back to stops if route is unavailable
    const routeArray = t.route || t.stops;
    
    if (origin && !destination) return routeArray.includes(origin);
    if (!origin && destination) return routeArray.includes(destination);
    
    const fromIndex = routeArray.indexOf(origin);
    const toIndex = routeArray.indexOf(destination);
    
    return fromIndex !== -1 && toIndex !== -1 && fromIndex < toIndex;
  });
}

export function sortTrainsByDeparture(trains) {
  return [...trains].sort((a, b) => {
    const timeA = a.departure?.time || a.departureTime || a.departures?.[0]?.time || "23:59";
    const timeB = b.departure?.time || b.departureTime || b.departures?.[0]?.time || "23:59";
    return timeA.localeCompare(timeB);
  });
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
 * within the next 2 hours, soonest first. Each result is a shallow copy of the
 * train with `stationDeparture` ({ station, time, platform }) and
 * `minutesUntil` added.
 */
export function getNextDepartures(trains, station, limit = 5, now = new Date()) {
  const WINDOW_MINS = 120;
  const upcoming = [];

  (trains || []).forEach(t => {
    const dep = getStationDeparture(t, station);
    if (!dep?.time) return;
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

export function calculateJourneyProgress(train, currentStation) {
  if (!train) return 0;

  const route = train.route || train.stops || [];
  if (!route.length) return 0;
  
  const totalStops = route.length;
  if (totalStops <= 1) return 0;
  
  const currentIndex = route.indexOf(currentStation);
  if (currentIndex === -1) return 0;
  
  return (currentIndex / (totalStops - 1)) * 100;
}
