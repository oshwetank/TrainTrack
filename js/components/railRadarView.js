import { animateReport, getFollowedStop, livePosition, saveFollowedStop } from './liveJourney.js';
import { railRequest } from '../railradar.js';
import { escapeHTML as e, icon } from '../utils/dataUtils.js';
import { formatTime } from '../utils/timeUtils.js';

const TOOLS = {
  station: 'Station board', trains: 'Find train', plan: 'Journey planner', changes: 'Service changes',
};
const TRAIN_MAIN = { live: 'Live', schedule: 'Schedule' };
const TRAIN_MORE = {
  route: 'Route map', delay: 'Delay history',
  coaches: 'Coaches', platform: 'Platform position',
};
const TAB_ICONS = { station: 'board', trains: 'search', plan: 'plan', live: 'shuttle', schedule: 'board' };
const TYPES = {
  all: 'All changes', cancelled: 'Cancelled', diverted: 'Diverted', rescheduled: 'Rescheduled',
  partially_cancelled: 'Partially cancelled', partial_source: 'Short origin', partial_destination: 'Short destination',
};
const stationPattern = /^[A-Z0-9_-]{1,15}$/;
const trainPattern = /^[a-z0-9 _/-]{1,20}$/i;
const array = value => Array.isArray(value) ? value : [];
const join = (...parts) => parts.filter(part => part !== undefined && part !== null && part !== '').map(e).join(' · ');
const units = (value, label) => value != null ? `${value} ${label}` : '';
const label = value => typeof value === 'object' && value ? value.name ?? value.code : value;
const nice = value => typeof value === 'string' ? value.replaceAll(/[-_]/g, ' ') : '';
const routePath = (number, suffix = '') => `/trains/${encodeURIComponent(number)}${suffix}`;
const query = (path, params) => `${path}?${new URLSearchParams(params)}`;

function time(value, clock24) {
  if (!value) return '';
  const timeValue = typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value) ? value : Date.parse(value);
  if (typeof timeValue === 'number' && !Number.isFinite(timeValue)) return '';
  return formatTime(timeValue, clock24);
}

function action(caption, key, value = '', destination = '') {
  return `<button type="button" class="btn btn-secondary rail-button" data-action="${key}"${destination ? ` data-destination="${e(destination)}"` : ''} data-value="${e(value)}">${caption}${key === 'train' || key === 'station' ? icon('right') : ''}</button>`;
}

function metrics(values) {
  const items = values.filter(([,value]) => value !== undefined && value !== null && value !== '');
  return items.length ? `<dl class="rail-metrics">${items.map(([title, value]) => `<div><dt>${title}</dt><dd>${e(String(value))}</dd></div>`).join('')}</dl>` : '';
}

function card(title, detail = '', body = '') {
  return `<article class="rail-card"><h3>${e(title)}</h3>${detail ? `<p class="rail-meta">${detail}</p>` : ''}${body}</article>`;
}

function options(items, selected) {
  return Object.entries(items).map(([id, name]) =>
    `<option value="${id}"${id === selected ? ' selected' : ''}>${name}</option>`).join('');
}

function tabs(items, selected, name) {
  return `<div class="rail-tabs" role="group" aria-label="${name}">${Object.entries(items).map(([id, title]) =>
    `<button class="line-tab" type="button" data-action="tab" data-value="${id}" aria-pressed="${selected === id}">${TAB_ICONS[id] ? icon(TAB_ICONS[id], 'ui-icon rail-tab-icon') : ''}${title}</button>`).join('')}</div>`;
}

function trainCard(train, details = '', extra = '', destination = '') {
  const number = train.number ?? train.train_number ?? train.trainNumber;
  const name = train.name ?? train.train_name ?? train.trainName ?? number;
  return card(name, join(number, train.type ?? train.train_type ?? train.trainType) + (details ? `<br>${details}` : ''), extra +
    (trainPattern.test(number ?? '') ? action('View train', 'train', number, destination) : ''));
}

function listOrEmpty(items, message = 'RailRadar has no results for this selection.') {
  return items.length ? items.join('') : `<div class="empty-state" role="status">${e(message)}</div>`;
}

function identity(train) {
  const from = label(train.source) ?? train.sourceName;
  const to = label(train.destination) ?? train.destName;
  return from && to ? `${e(from)} → ${e(to)}` : '';
}

function serviceRoute(train) {
  const ends = [[train.source, train.sourceName, 'Origin'], [train.destination, train.destName, 'Final stop']];
  if (!ends.some(([station, name]) => label(station) || name)) return '';
  return `<dl class="service-endpoints" aria-label="Full train route">${ends.map(([station, fallback, role]) => {
    const name = station?.name || fallback || label(station);
    const code = station?.code;
    return `<div><dt>${role}</dt><dd>${e(name || 'Unavailable')}${code && code !== name ? ` <small>${e(code)}</small>` : ''}</dd></div>`;
  }).join('')}</dl>`;
}

function runDays(train) {
  const days = array(train?.runDays);
  return days.length ? days.join(', ') : '';
}

function stopCard(stop, clock24, live = false) {
  const arrival = time(stop.actualArrival ?? stop.expectedArrival ?? stop.estimatedArrival ?? stop.scheduledArrival ?? stop.arrival, clock24);
  const departure = time(stop.actualDeparture ?? stop.expectedDeparture ?? stop.estimatedDeparture ?? stop.scheduledDeparture ?? stop.departure, clock24);
  return card(stop.stationName ?? stop.station?.name ?? stop.name ?? stop.stationCode ?? stop.code,
    join(stop.stationCode ?? stop.station?.code ?? stop.code, live ? nice(stop.status) : '',
      arrival && `Arr ${arrival}`, departure && `Dep ${departure}`, stop.platform && `Platform ${stop.platform}`,
      (stop.departureDay ?? stop.arrivalDay ?? stop.day) > 1 ? `Day ${stop.departureDay ?? stop.arrivalDay ?? stop.day}` : '',
      units(stop.distance, 'km'), live && stop.provenance ? nice(stop.provenance) : '',
      stop.isReversal ? 'Train reverses here' : '',
      stop.lat != null && stop.lng != null ? `${stop.lat}°, ${stop.lng}°` : ''));
}

function trainDetails(panel, data, clock24, position = '') {
  const train = data.train ?? {};
  if (panel === 'live' || panel === 'schedule') {
    const location = data.currentLocation ?? {};
    const exceptions = array(data.exceptions);
    const scheduled = metrics([['Service type', train.type], ['Runs', runDays(train)], ['Distance', units(train.distance, 'km')],
      ['Duration', units(train.duration, 'min')], ['Halts', train.totalHalts],
      ['Classes', array(train.availableClasses ?? train.classes).join(', ')],
      ['Return service', train.returnTrain], ['Reversal stations', array(train.reversalStations).join(', ')]]);
    const returnLink = trainPattern.test(train.returnTrain ?? '') && train.returnTrain !== train.number
      ? action('View return service', 'train', train.returnTrain) : '';
    const telemetry = metrics([
      ['Tracking', nice(data.trackingMode) || (data.isLive === true ? 'Live' : 'Schedule estimate')],
      ['Last update', time(data.lastUpdatedAt, clock24)], ['Previous halt', data.previousHalt?.stationName],
      ['Speed', units(location.speedKmh, 'km/h')], ['Distance from origin', units(location.distanceFromOriginKm, 'km')],
      ['Bearing', units(location.bearingDegrees, '°')],
      ['Segment progress', location.segmentProgress != null ? `${Math.round(location.segmentProgress * 100)}%` : ''],
    ]);
    const liveDetails = `<details class="rail-disclosure rail-telemetry">
      <summary>${icon('chevron')}Tracking details</summary>${telemetry}</details>`;
    return (panel === 'live' ? position : card(data.trainName ?? train.name ?? 'Train information', identity(train), scheduled + returnLink)) +
      exceptions.map(item => card(nice(item.type) || 'Service change', join(item.message))).join('') +
      (panel === 'live'
        ? (array(data.route).length ? `<details class="rail-stops"><summary>${icon('chevron')}Stops and timing</summary><div></div></details>` : '') + liveDetails
        : listOrEmpty(array(data.route).map(stop => stopCard(stop, clock24)), 'Stop information is unavailable.'));
  }
  if (panel === 'route') {
    return `<canvas class="rail-canvas" width="620" height="240" aria-label="Train route geometry" role="img"></canvas>` +
      listOrEmpty(array(data.stops).map(stop => stopCard(stop, clock24)), 'Station coordinates are unavailable.');
  }
  if (panel === 'delay') {
    const summary = data.summary ?? {};
    return card('Historical performance', '', metrics([
      ['Average arrival delay', units(summary.averageArrivalDelayMinutes, 'min')],
      ['Average departure delay', units(summary.averageDepartureDelayMinutes, 'min')],
      ['Punctuality', summary.punctualityPercentage != null ? `${summary.punctualityPercentage}%` : ''],
      ['Largest delay', summary.maxDelayStation?.stationName],
    ])) + listOrEmpty(array(data.route).map(stop => card(stop.stationName ?? stop.stationCode,
      join('Average arrival delay', units(stop.arrivalDelayMinutes ?? stop.delayArrival, 'min'),
        'Average departure delay', units(stop.departureDelayMinutes ?? stop.delayDeparture, 'min')))), 'No historical station data.');
  }
  return card(panel === 'platform' ? data.station?.name ?? 'Station coach position' : 'Coach formation',
    join(units(data.totalCoaches, 'coaches'), data.station?.platform && `Platform ${data.station.platform}`, data.reversal && 'Formation reverses'), '') +
    listOrEmpty(array(data.rake).map(coach => card(coach.code ?? 'Coach',
      join(units(coach.position, 'in formation'), coach.className ?? coach.classType, units(coach.totalBerths, 'berths')))),
    'Coach formation is unavailable for this train.');
}

function drawRoute(canvas, geometry) {
  const coordinates = geometry?.geometry?.coordinates;
  const lines = (geometry?.geometry?.type === 'MultiLineString' ? array(coordinates) : [coordinates])
    .map(line => array(line).filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1])))
    .filter(line => line.length > 1);
  if (!lines.length) { canvas.replaceWith(Object.assign(document.createElement('p'), { textContent: 'Route geometry is unavailable.' })); return; }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const line of lines) for (const [x,y] of line) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const ctx = canvas.getContext('2d');
  const scale = Math.min(572 / Math.max(maxX - minX, 0.001), 196 / Math.max(maxY - minY, 0.001));
  ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--primary');
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  for (const line of lines) {
    ctx.beginPath();
    line.forEach(([x,y], i) => ctx[i ? 'lineTo' : 'moveTo'](310 + (x - (minX+maxX)/2)*scale, 120 - (y - (minY+maxY)/2)*scale));
    ctx.stroke();
  }
}

function journeyResults(data, clock24, pairs) {
  return listOrEmpty(array(data.segments).map(segment => {
    const plan = segment.plan ?? {};
    const legs = array(plan.direct);
    const options = array(plan.itineraries);
    function showLeg(leg) {
      if (leg.train?.number && leg.from?.code) pairs.push({ train: leg.train.number, station: leg.from.code });
      return trainCard(leg.train ?? {}, join(
        leg.from?.name ?? leg.from?.code, time(leg.from?.departure, clock24),
        '→', leg.to?.name ?? leg.to?.code, time(leg.to?.arrival, clock24),
        units(leg.durationMinutes, 'min'), leg.delayKnown ? units(leg.expectedDelayMinutes, 'min typical delay') : '',
      ), '', leg.to?.code);
    }
    return `<h2>${e(plan.from?.name ?? segment.from)} → ${e(plan.to?.name ?? segment.to)}</h2>` +
      listOrEmpty([...legs.slice(0, 20).map(showLeg), ...options.map(itinerary =>
        card(itinerary.recommended ? 'Recommended connection' : 'Connecting itinerary',
          join(units(itinerary.totalDurationMinutes, 'min'), nice(itinerary.overallRisk)),
          array(itinerary.legs).map(showLeg).join('') + array(itinerary.transfers).map(transfer =>
            `<p class="rail-meta">${join(label(transfer.station), units(transfer.waitMinutes, 'min interchange'),
              transfer.connectionProbability != null && `${transfer.connectionProbability}% connection probability`,
              transfer.backup?.trainName && `Backup ${transfer.backup.trainName}`)}</p>`).join('')))],
      'No direct services or connections were found for this segment.');
  }));
}

export function initRailRadarView(container, { navigation, parts, isTrain, clock24, homeDestination }) {
  const [first = '', second = '', third = ''] = parts;
  const mode = Object.hasOwn(TOOLS, first) ? first : 'station';
  const detailedTab = Object.hasOwn(TRAIN_MORE, second);
  const panel = detailedTab || Object.hasOwn(TRAIN_MAIN, second) ? second : 'live';
  const number = isTrain && trainPattern.test(first) ? first : '';
  const title = isTrain ? (number ? `Train ${number}` : 'Train details') : 'RailRadar';
  const demo = document.documentElement.dataset.railradarDemo === 'true';
  const station = (value = '') => stationPattern.test(value) ? e(value) : '';
  const primary = caption => `<button class="btn btn-secondary rail-button" type="submit">${caption}</button>`;
  const stationField = (name, title, value = '', required = true) => `<label>${title}<input name="${name}" autocomplete="off" maxlength="15" placeholder="e.g. CSMT" value="${station(value)}"${required ? ' required' : ''}></label>`;
  const field = (name, title, placeholder, value = '') => `<label>${title}<input name="${name}" autocomplete="off" maxlength="60" placeholder="${placeholder}" value="${e(value)}" required></label>`;
  const select = (name, title, entries, selected) => `<label>${title}<select name="${name}">${options(entries, selected)}</select></label>`;

  let controls = '';
  if (!isTrain && mode === 'station') {
    controls = `<form class="rail-form" data-form="board">${field('q', 'Station name or code', 'e.g. Mumbai Central or MMCT', second || third)}
      ${select('board', 'Show', { live: 'Live arrivals & departures', trains: 'Station timetable' })}${primary('Open board')}</form>`;
  }
  if (!isTrain && mode === 'trains') {
    controls = `<form class="rail-form" data-form="train-search">${field('q', 'Train name or number', 'e.g. 12952')}${primary('Search')}</form>
      <div class="rail-actions">${action('Mumbai local trains', 'locals')}${action('Suburban coverage', 'cities')}${action('Train categories', 'categories')}${action('Train types', 'types')}</div>`;
  }
  if (!isTrain && mode === 'plan') {
    controls = `<form class="rail-form" data-form="plan">${field('from', 'From station', 'Name or code, e.g. New Delhi', second)}${field('to', 'To station', 'Name or code, e.g. Mumbai Central', third)}
      ${select('transfers', 'Journey type', { direct: 'Direct trains', 1: 'Up to one transfer', 2: 'Up to two transfers' }, 'direct')}
      ${primary('Find journeys')}
      <details class="rail-disclosure rail-plan-options"><summary>${icon('chevron')}Date and via stations</summary>
        <label>Departure date (IST)<input type="date" name="date"></label>
        <label>Via stations <span class="rail-meta">Optional · up to four codes</span><input name="via" maxlength="64" placeholder="BRC, KOTA"></label>
      </details></form>`;
  }
  if (!isTrain && mode === 'changes') {
    controls = `<form class="rail-form" data-form="changes">${select('type', 'Filter by service change', TYPES)}${primary('Show changes')}${action('Show summary', 'summary')}</form>`;
  }
  if (number && panel === 'platform') {
    controls = `<form class="rail-form" data-form="platform">${stationField('code', 'Station code', third)}${primary('Find coach position')}</form>`;
  }
  const liveSheet = Boolean(number && panel === 'live');
  const navigationTabs = isTrain ? (number ? `${tabs(TRAIN_MAIN, panel, 'Train information')}
    <details class="rail-disclosure"${detailedTab ? ' open' : ''}><summary>${icon('chevron')}More train information</summary>
    ${tabs(TRAIN_MORE, panel, 'Additional train information')}</details>` : '') : tabs(TOOLS, mode, 'RailRadar tools');
  container.classList.toggle('live-sheet', liveSheet);
  container.innerHTML = `
    <header class="view-header">${isTrain ? `<button type="button" class="sheet-close" data-action="back" aria-label="Close train details">${icon('close')}</button>` : ''}
      ${liveSheet ? `<div class="trip-heading"><p>${demo ? 'Sample service · ' : ''}Train ${e(number)}</p>
        <h1 tabindex="-1">Train tracker</h1><span data-service-type></span></div><div data-service-route></div>` :
        `<h1 tabindex="-1">${e(title)}</h1>`}
      ${!isTrain ? '<p class="view-subtitle">Indian Railways services, stations and connections</p>' : ''}
      ${demo && !liveSheet ? '<p class="rail-demo">Preview · sample RailRadar data</p>' : ''}
    </header>
    ${liveSheet ? '' : navigationTabs}
    ${controls}
    <p class="rail-status" role="status"></p>
    <section class="rail-result" aria-label="RailRadar results"></section>
    ${liveSheet ? navigationTabs : ''}
    ${isTrain ? `<div class="thumb-actions">${liveSheet ? `<button class="thumb-refresh" data-action="refresh" type="button">${icon('replay')}Refresh</button>` : ''}<button type="button" data-sheet-done>Done</button></div>` : ''}`;

  const status = container.querySelector('.rail-status');
  const result = container.querySelector('.rail-result');
  let token = 0;
  let lastAction;
  let refreshAction;
  let plannerPairs = [];
  let selectedStation;
  let selectedStop = number ? getFollowedStop(number) : null;
  let lastMotionKey = '';
  let showingReport;
  let previousReport;
  let makePosition;
  const openTrain = (id, trigger) => {
    const destination = trigger.dataset.destination;
    navigation.go('rail-train', { parts: destination ? [id, 'live', destination] : [id], trigger, replace: isTrain });
  };
  const inactive = () => container.hidden || (isTrain && !container.open);

  function markReportOld() {
    const focus = document.activeElement;
    showingReport = makePosition(true);
    result.querySelector('.position-card').outerHTML = showingReport.html;
    if (focus.id === 'followStation') result.querySelector('#followStation')?.focus({preventScroll:true});
    if (focus.dataset.action === 'refresh') result.querySelector('[data-action="refresh"]')?.focus({preventScroll:true});
    lastMotionKey = '';
  }

  async function load(path, render, { body, live = false, refresh = false, overlay = false, onError } = {}) {
    const current = ++token;
    if (!overlay) {
      lastAction = () => load(path, render, { body, live, refresh: true, onError });
      refreshAction = undefined;
      if (!refresh) result.replaceChildren();
    }
    status.classList.toggle('report-status-quiet', Boolean(liveSheet && showingReport));
    status.textContent = 'Loading RailRadar data…';
    try {
      const { data, meta } = await railRequest(path, { body, refresh });
      if (current !== token || !result.isConnected || inactive()) return;
      if (overlay) {
        const currentOverlay = result.querySelector('[data-overlay]');
        currentOverlay?.remove();
        result.insertAdjacentHTML('beforeend', `<div data-overlay class="rail-result">${render(data)}</div>`);
        result.querySelector('[data-overlay]')?.scrollIntoView({ block: 'nearest' });
      } else {
        const focus = document.activeElement;
        const opened = Array.from(result.querySelectorAll('details'), item => item.open);
        const html = render(data, meta);
        if (current !== token) return;
        result.innerHTML = html + (live && !liveSheet ? action('Refresh', 'refresh') : '');
        if (liveSheet) {
          if (refresh) result.querySelectorAll('details').forEach((item, i) => { item.open = Boolean(opened[i]); });
          if (focus.id === 'followStation') result.querySelector('#followStation')?.focus({ preventScroll:true });
          if (focus.dataset.action === 'refresh') result.querySelector('[data-action="refresh"]')?.focus({ preventScroll:true });
          if (focus.tagName === 'SUMMARY') Array.from(result.querySelectorAll('summary')).find(el => el.textContent === focus.textContent)?.focus({ preventScroll:true });
          if (showingReport.motionKey && lastMotionKey !== showingReport.motionKey) animateReport(result);
          lastMotionKey = showingReport.motionKey;
        }
        const stops = result.querySelector('.rail-stops');
        stops?.addEventListener('toggle', () => {
          if (!stops.open) return;
          const list = stops.querySelector('div');
          if (!list.childElementCount) list.innerHTML = array(data.route).map(stop => stopCard(stop, clock24, true)).join('');
        });
        const canvas = result.querySelector('canvas');
        if (canvas) drawRoute(canvas, data.geojson);
      }
      status.classList.toggle('report-status-quiet', liveSheet);
      const fetchedAt = time(meta.timestamp, clock24);
      status.textContent = fetchedAt ? `RailRadar response · ${fetchedAt} IST` : 'RailRadar results';
      if (live) refreshAction = lastAction;
    } catch (error) {
      if (current !== token || !result.isConnected || inactive()) return;
      if (onError?.(error)) return;
      status.classList.remove('report-status-quiet');
      status.textContent = error instanceof TypeError ? 'Could not display the RailRadar response.' : error.message;
      const button = action('Try again', overlay ? 'overlay' : 'refresh');
      if (liveSheet && showingReport && refresh) {
        markReportOld();
        status.textContent += ' Showing the last available report.';
        refreshAction = lastAction;
      } else if (!overlay) result.innerHTML = button;
      else result.querySelector('[data-action="overlay"]')?.focus();
    }
  }

  function board(code, kind, onError) {
    if (!stationPattern.test(code)) { status.textContent = 'Enter a station code or search by station name.'; return; }
    selectedStation = code;
    load(`/stations/${code}/${kind}`, data => {
      const name = data.station?.name ?? code;
      return `<h2>${e(name)}</h2><p class="rail-meta">${join(data.station?.code ?? code, data.station?.city,
        data.station?.stationType, data.window && `${time(data.window.from, clock24)}–${time(data.window.to, clock24)} IST`)}</p>` +
        listOrEmpty(array(data.trains).map(({ train, stop, live }) => trainCard(train ?? {}, join(
          stop?.arrival && `Scheduled arr ${time(stop.arrival, clock24)}`,
          stop?.departure && `Scheduled dep ${time(stop.departure, clock24)}`,
          (live?.platform ?? stop?.platform) && `Platform ${live?.platform ?? stop.platform}`,
          live?.expectedArrivalTime && `Expected arr ${time(live.expectedArrivalTime, clock24)}`,
          live?.expectedDepartureTime && `Expected dep ${time(live.expectedDepartureTime, clock24)}`,
          units(live?.delayMinutes, 'min delay'), nice(live?.type),
          runDays(train), stop?.stopType && nice(stop.stopType),
        ))), 'No trains found on this station board.');
    }, { live: kind === 'live', onError });
  }

  function trainPanel(code = '') {
    const paths = {
      live: '/live?haltsOnly=true', schedule: '?haltsOnly=true', route: '/route?format=geojson&stops=true',
      delay: '/delay', coaches: '/coaches', platform: `/coaches/${code}`,
    };
    load(routePath(number, paths[panel]), (data, meta) => {
      if (liveSheet) {
        const train = data.train ?? {};
        const name = data.trainName || train.name || `Train ${number}`;
        container.querySelector('h1').textContent = name;
        const type = typeof train.type === 'string' && !name.toLowerCase().includes(train.type.toLowerCase()) ? e(train.type) : '';
        container.querySelector('[data-service-type]').innerHTML = type;
        container.querySelector('[data-service-route]').innerHTML = serviceRoute(train);
        const lastObservation = showingReport?.observation;
        const location = data.currentLocation;
        const key = location?.stationCode || location?.stationName;
        if (lastObservation && lastObservation.key !== key) previousReport = lastObservation;
        const reportClock = demo ? Date.parse(meta.timestamp) : undefined;
        let lastKnown = false;
        makePosition = (failed = lastKnown) => {
          lastKnown = failed;
          return livePosition(data, clock24, { selected: selectedStop, suggested: third || homeDestination, previousReport,
            now: lastKnown ? Infinity : reportClock });
        };
        showingReport = makePosition();
      }
      return trainDetails(panel, data, clock24, showingReport?.html);
    }, { live: liveSheet });
  }

  function changes(data) {
    const summary = data.summary ?? data;
    return card('Service changes', '', metrics([
      ['Cancelled', summary.cancelled], ['Partially cancelled', summary.partiallyCancelled],
      ['Diverted', summary.diverted], ['Rescheduled', summary.rescheduled],
      ['Feed update', time(summary.updatedAt, clock24)],
    ])) + (Array.isArray(data.trains) ? listOrEmpty(data.trains.map(train => trainCard(train,
      join(nice(train.status), train.startDate, train.message))), 'No trains match this filter.') : '');
  }

  function trainCatalog(filter, value) {
    load(query('/lookup/trains/filter', { [filter]: value }), data => listOrEmpty(array(data).slice(0, 50).map(train =>
      trainCard(train, join(train.source_station_name, '→', train.destination_station_name, units(train.distance_km, 'km'))))));
  }

  // Preserve the entered station name while using the provider's canonical code for routing.
  const planForm = container.querySelector('[data-form="plan"]');
  const resolved = new Map();
  if (planForm) planForm.addEventListener('input', event => {
    ++token;
    resolved.delete(event.target.name);
    lastAction = undefined;
    result.replaceChildren();
    status.textContent = '';
  });

  function resolveEndpoint(name, term) {
    const choose = item => {
      resolved.set(name, item.code);
      planForm.elements[name].value = item.name || item.code;
      planForm.requestSubmit();
    };
    load(query('/lookup/search/stations', { q: term, limit: '15' }), data => {
      const matches = array(data).filter(item => stationPattern.test(item.code));
      const exact = matches.filter(item => [item.name, item.code].some(text =>
        text?.toLowerCase() === term.toLowerCase()));
      if (exact.length === 1) {
        choose(exact[0]);
        return '';
      }
      const role = name === 'from' ? 'departure' : 'arrival';
      return matches.length ? `<h2>Choose the ${role} station</h2>` + matches.map(item =>
        card(item.name, join(item.code, item.city), action('Use station', 'plan-' + name, item.code))).join('') :
        listOrEmpty([], `No ${role} station matches “${term}”. Try another name or a station code.`);
    });
  }

  container.onclick = event => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action: key, value } = button.dataset;
    if (key === 'tab') navigation.go(isTrain ? 'rail-train' : 'rail', { parts: isTrain ? [number, value] : [value], replace: isTrain });
    if (key === 'back') navigation.backTo('rail');
    if (key === 'train') openTrain(value, button);
    if (key === 'plan-from' || key === 'plan-to') {
      const name = key.slice(5);
      resolved.set(name, value);
      planForm.elements[name].value = button.closest('article').querySelector('h3').textContent;
      planForm.requestSubmit();
    }
    if (key === 'station') {
      const form = container.querySelector('[data-form="board"]');
      form.elements.q.value = value;
      board(value, form.elements.board.value);
    }
    if (key === 'refresh') lastAction?.();
    if (key === 'locals') load('/lookup/trains/local?city=Mumbai', data => {
      const entries = data && typeof data === 'object' ? Object.entries(data) : [];
      return card(`${entries.length} Mumbai local trains`, 'Search by name or train number to narrow the results.') +
        listOrEmpty(entries.slice(0, 50).map(([number, name]) => trainCard({ number, name })));
    });
    if (key === 'cities') load('/lookup/trains/local/cities', data => listOrEmpty(array(data).map(item =>
      card(item.city, join(units(item.count, 'local trains'))))));
    if (key === 'categories' || key === 'types') {
      const filter = key === 'categories' ? 'category' : 'type';
      load(`/lookup/trains/${key}`, data => listOrEmpty(array(data).map(item =>
        card(item[filter], join(units(item.count, 'services')), action('Show trains', filter, item[filter])))));
    }
    if (key === 'category' || key === 'type') trainCatalog(key, value);
    if (key === 'summary') load('/trains/exceptions/summary', changes);
    if (key === 'overlay') {
      const pairs = [...new Map(plannerPairs.map(pair => [`${pair.train}/${pair.station}`, pair])).values()].slice(0, 20);
      button.disabled = true;
      load('/journeys/overlay', data => {
        const delays = array(data.delays).map(item => card(`${item.train} · ${item.station}`, join(
          units(item.arrivalDelayMinutes, 'min historical arrival delay'),
          units(item.departureDelayMinutes, 'min historical departure delay'), units(item.samples, 'samples'),
        )));
        const reliability = array(data.reliability).map(item => card(`Reliability · ${item.train}`, join(
          item.cancelRate != null && `${item.cancelRate}% cancellation rate`,
          item.divertRate != null && `${item.divertRate}% diversion rate`, units(item.samples, 'samples'),
        )));
        const exceptions = array(data.exceptions).map(item => card(nice(item.type) || 'Service change',
          join(item.trainNumber ?? item.train, item.message)));
        return '<h2>Delay overlay</h2>' + listOrEmpty([...delays, ...reliability, ...exceptions],
          'No delay history is available for these services.');
      }, { body: { pairs }, overlay: true }).finally(() => { button.disabled = false; });
    }
  };

  container.onchange = event => {
    if (event.target.id !== 'followStation' || !makePosition) return;
    selectedStop = event.target.value;
    saveFollowedStop(number, selectedStop);
    showingReport = makePosition();
    result.querySelector('#followSummary').textContent = showingReport.stopSummary;
  };

  container.onsubmit = event => {
    const kind = event.target.dataset.form;
    if (!kind) return;
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));
    const code = values.code?.trim().toUpperCase();
    if (kind === 'train-search') {
      const term = values.q.trim();
      if (!term) { status.textContent = 'Enter a name or number to search.'; return; }
      load(query('/lookup/search/trains', { q: term, limit: '15' }), data => listOrEmpty(array(data).map(item =>
        trainCard(item, join(item.sourceName ?? item.source, '→', item.destName ?? item.dest)))));
    }
    if (kind === 'board') findStation(values.q.trim(), values.board);
    if (kind === 'platform') {
      if (!stationPattern.test(code)) { status.textContent = 'Enter a valid station code.'; return; }
      trainPanel(code);
    }
    if (kind === 'changes') load(query('/trains/exceptions', { type: values.type }), changes);
    if (kind === 'plan') {
      ++token;
      result.replaceChildren();
      for (const name of ['from', 'to']) {
        const term = values[name].trim();
        if (!term) { status.textContent = 'Enter both a departure and an arrival station.'; return; }
        if (!resolved.has(name) && !/^[A-Z0-9_-]{1,5}$/.test(term)) {
          resolveEndpoint(name, term);
          return;
        }
      }
      const via = values.via.toUpperCase().split(/[ ,]+/).filter(Boolean);
      const stops = [resolved.get('from') || values.from.trim().toUpperCase(), ...via, resolved.get('to') || values.to.trim().toUpperCase()];
      if (stops.length > 6 || stops.some(item => !stationPattern.test(item)) || new Set(stops).size !== stops.length) {
        status.textContent = 'Enter two to six distinct railway station codes.'; return;
      }
      plannerPairs = [];
      if (values.transfers === 'direct' && stops.length === 2) {
        const path = `/trains/between/${stops[0]}/${stops[1]}`;
        load(values.date ? query(path, { date: values.date }) : path, data => {
          plannerPairs = [];
          return listOrEmpty(array(data.trains).map(item => {
            if (item.train?.number && item.from?.code) plannerPairs.push({ train: item.train.number, station: item.from.code });
            return trainCard(item.train ?? {}, join(label(item.from), time(item.from?.departure, clock24), '→',
              label(item.to), time(item.to?.arrival, clock24), units(item.duration, 'min'), units(item.distance, 'km')), '', item.to?.code);
          })) + (plannerPairs.length ? action('Load delay overlay', 'overlay') : '');
        });
      } else {
        load('/journeys/plan', data => {
          plannerPairs = [];
          const html = journeyResults(data, clock24, plannerPairs);
          return html + (plannerPairs.length ? action('Load delay overlay', 'overlay') : '');
        }, { body: { stops, ...(values.date ? { date: values.date } : {}),
          maxTransfers: values.transfers === 'direct' ? 0 : Number(values.transfers), maxItineraries: 8 } });
      }
    }
  };

  function findStation(term, kind, tryCode = true) {
    if (!term) { status.textContent = 'Enter a station name or code.'; return; }
    selectedStation = undefined;
    if (tryCode && /^[A-Z0-9_-]{2,6}$/.test(term)) {
      board(term, kind, error => {
        if (error.status !== 404) return false;
        findStation(term, kind, false);
        return true;
      });
      return;
    }
    load(query('/lookup/search/stations', { q: term, limit: '15' }), data => {
      const matches = array(data);
      const exact = matches.filter(item => stationPattern.test(item.code) &&
        (item.code.toLowerCase() === term.toLowerCase() || item.name?.toLowerCase() === term.toLowerCase()));
      if (exact.length === 1) {
        board(exact[0].code, kind);
        return '';
      }
      return listOrEmpty(matches.map(item => card(item.name, join(item.code, item.city, units(item.haltCount, 'halts')),
        action('Select station', 'station', item.code))), 'No stations match that search.');
    });
  }

  if (!isTrain && mode === 'station') {
    const form = container.querySelector('[data-form="board"]');
    form.elements.q.addEventListener('input', () => { selectedStation = undefined; });
    form.elements.board.addEventListener('change', () => {
      if (selectedStation) board(selectedStation, form.elements.board.value);
    });
    if (stationPattern.test(second)) board(second, 'live');
    else if (third) findStation(third.slice(0, 60), 'live');
  }
  if (number && panel !== 'platform') trainPanel();
  if (number && panel === 'platform' && stationPattern.test(third)) trainPanel(third);
  return { heading: container.querySelector('h1'), refresh: (fetchUpdate = true) => {
    if (inactive()) return;
    const picker = container.querySelector('#followStation');
    if (picker && CSS.supports('selector(select:open)') && picker.matches(':open')) return;
    if (!demo && showingReport?.freshUntil && Date.now() > showingReport.freshUntil) markReportOld();
    if (fetchUpdate) refreshAction?.();
  } };
}
