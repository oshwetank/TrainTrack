import { escapeHTML as e, icon } from '../utils/dataUtils.js';
import { formatTime, minutesOfDay } from '../utils/timeUtils.js';

let trackingInterval;

export function stopJourneyTracking() {
  clearInterval(trackingInterval);
}

// A separate column owns the rail, markers and carriage, even when station names wrap.
export function routeDiagram(rows) {
  return `<ol class="route-strip" aria-label="Station to station">${rows.map(row => `
    <li class="strip-stop strip-${row.kind}">
      <span class="strip-lane" aria-hidden="true">${row.kind === 'current'
        ? icon('track-train', 'strip-train') : '<i class="strip-marker"></i>'}${row.platform ? '<i class="strip-platform"></i>' : ''}</span>
      <div class="strip-copy"><small>${e(row.caption)}</small><strong>${e(row.name)}</strong>
        ${row.detail ? `<span>${e(row.detail)}</span>` : ''}</div>
    </li>`).join('')}</ol>`;
}

export function positionHeader({ source, delay, headline, detail, late, refresh }) {
  return `<div class="position-header">
    <div class="position-tags"><span class="position-source">${e(source)}</span>
      ${delay ? `<span class="position-delay${late ? ' is-late' : ''}">${icon('clock')}${e(delay)}</span>` : ''}</div>
    <div class="position-lead"><h2>${e(headline)}</h2>${icon('track-switch', 'track-switch')}</div>
    <div class="position-foot"><p>${e(detail)}</p>${refresh ? `<button type="button" data-action="refresh" class="report-refresh">${icon('replay')}Refresh</button>` : ''}</div></div>`;
}

export function initJourneyTracker(container, journey, { back, clock24, stationName, openStationBoard }) {
  const from = stationName(journey.from);
  const to = stationName(journey.to);
  const metro = journey.train.line?.startsWith('metro_');
  const reference = minutesOfDay(journey.time);
  const stops = journey.stops.map(stop => {
    const minutes = minutesOfDay(stop.time);
    const at = minutes === null ? null : journey.at + ((minutes - reference + 1440) % 1440) * 60_000;
    return { ...stop, at, name: stationName(stop.code) };
  });
  const message = encodeURIComponent(`My TrainTrack journey is ${from} to ${to} on ${journey.train.name || 'a local train'}, scheduled to depart at ${formatTime(journey.at, clock24)} IST.`);
  const timing = stop => [stop.at !== null && `${formatTime(stop.at, clock24)} IST`,
    stop.platform && `Platform ${stop.platform}`].filter(Boolean).join(' · ');

  container.innerHTML = `
    <header class="tracker-header"><button class="sheet-close" type="button" id="btnBackToHome" aria-label="Close journey details">${icon('close')}</button>
      <div class="trip-heading"><p>${e(journey.train.type || 'Local')} · Journey details</p><h1 tabindex="-1">${e(from)} → ${e(to)}</h1></div>
    </header>
    <section class="position-card" id="localProgress" aria-label="Scheduled journey"></section>
    <details class="rail-stops local-stops"><summary>${icon('chevron')}All ${stops.length} journey stops</summary><div></div></details>
    ${metro ? '' : '<button type="button" class="btn btn-secondary" id="trackerStationBoard">Find live station board</button>'}
    <section class="safety-updates" aria-labelledby="safetyTitle"><h2 id="safetyTitle">Safety &amp; updates</h2>
      <a class="btn btn-secondary btn-notify" href="https://wa.me/?text=${e(message)}" target="_blank" rel="noopener">Share via WhatsApp</a>
      <a class="btn btn-secondary btn-sos" href="tel:182">Railway assistance · 182</a>
    </section><div class="thumb-actions"><button type="button" data-sheet-done>Done</button></div>`;
  container.querySelector('#btnBackToHome').addEventListener('click', back);
  container.querySelector('#trackerStationBoard')?.addEventListener('click', openStationBoard);
  const full = container.querySelector('.local-stops');
  full.addEventListener('toggle', () => {
    if (full.open && !full.querySelector('ol')) full.querySelector('div').innerHTML = routeDiagram(stops.map((stop, index) =>
      ({ kind: 'next', caption: index === 0 ? 'Board' : index === stops.length - 1 ? 'Get off' : 'Scheduled stop', name: stop.name, platform: stop.platform, detail: timing(stop) })));
  });

  const progress = container.querySelector('#localProgress');
  function renderTimeline() {
    if (document.hidden || container.hidden) return;
    const now = Math.floor(Date.now() / 60_000) * 60_000;
    const next = stops.findIndex(stop => stop.at !== null && stop.at >= now);
    const destination = stops.at(-1);
    const finished = destination.at !== null && now > destination.at;
    const boarding = now <= journey.at;
    const rows = [{ kind: 'past', caption: 'Board here', name: from, platform: stops[0].platform, detail: timing(stops[0]) }];
    if (!boarding && next > 0 && next < stops.length - 1) rows.push({ kind: 'next', caption: 'Next scheduled stop', name: stops[next].name, detail: timing(stops[next]) });
    rows.push({ kind: 'destination', caption: 'Your stop', name: to, platform: destination.platform, detail: timing(destination) });
    const headline = boarding ? `Board at ${from}` : finished ? 'Scheduled journey ended' : next >= 0 ? `Due at ${stops[next].name}` : `Towards ${to}`;
    const detail = boarding ? `Scheduled departure · ${formatTime(journey.at, clock24)} IST` : 'Position and delay are unavailable on this timetable.';
    progress.innerHTML = positionHeader({ source: metro ? 'Metro timetable' : 'Local timetable', headline, detail }) + routeDiagram(rows);
  }
  renderTimeline();
  stopJourneyTracking();
  trackingInterval = setInterval(renderTimeline, 60_000);
  return { heading: container.querySelector('h1') };
}
