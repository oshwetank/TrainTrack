import { minutesOfDay, nextDepartureAt } from './timeUtils.js';

export const LINE_NAMES = Object.freeze({
  western: 'Western line',
  central: 'Central line',
  harbour: 'Harbour line',
  trans_harbour: 'Trans-Harbour line',
  metro_aqua: 'Metro Line 1 (Aqua)',
  metro_red: 'Metro Line 2A (Red)',
  metro_yellow: 'Metro Line 7 (Yellow)',
});

/**
 * Data utilities for train filtering and route manipulation
 */

/* AbortSignal.timeout polyfill for Chrome <103, older Android WebViews */
export function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms);
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), ms);
  return ctrl.signal;
}

export function trainId(train) {
  return String(train.trainNo ?? train.number ?? train.train_id ?? '');
}

export function getJourney(train, origin, destination) {
  const stops = train.stops?.length ? train.stops : train.route ?? [];
  const fromIndex = stops.indexOf(origin);
  const toIndex = destination ? stops.indexOf(destination, fromIndex + 1) : stops.length - 1;
  if (fromIndex < 0 || toIndex <= fromIndex) return null;
  const departures = new Map(train.departures?.map(stop => [stop.station, stop]));
  const boarding = departures.get(origin);
  if (minutesOfDay(boarding?.time) === null) return null;

  return {
    id: trainId(train),
    train,
    from: origin,
    to: stops[toIndex],
    time: boarding.time,
    platform: boarding.platform,
    stops: stops.slice(fromIndex, toIndex + 1).map(code => ({ code, ...departures.get(code) })),
  };
}

export function getNextDepartures(trains, origin, destination, now = new Date()) {
  const departures = [];
  for (const train of trains) {
    const journey = getJourney(train, origin, destination);
    if (!journey) continue;
    departures.push({ ...journey, at: nextDepartureAt(journey.time, now) });
  }
  return departures.sort((a, b) => a.at - b.at);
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

export function icon(name, className = 'ui-icon') {
  return `<svg class="${className}" aria-hidden="true" focusable="false"><use href="#icon-${name}"/></svg>`;
}
