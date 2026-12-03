/**
 * Journey Tracker Component
 *
 * Shows a train's halts with scheduled times and where the train should be
 * right now according to the timetable (refreshed every 60 s).
 */

import { escapeHTML, stationName } from '../utils/dataUtils.js';
import { minutesUntil, formatClock } from '../utils/timeUtils.js';

let currentTrackingInterval = null;

export function stopJourneyTracking() {
  if (currentTrackingInterval) { clearInterval(currentTrackingInterval); currentTrackingInterval = null; }
}

/* Halts with times when the timetable has them; otherwise the bare route */
function _stops(train) {
  const hasRoute = (train.route || train.stops || []).length > 0;
  if (Array.isArray(train.departures) && (train.departures.length > 1 || !hasRoute)) {
    return train.departures.map(d => ({ code: d.station, time: d.time || '', platform: d.platform }));
  }
  const route = train.route || train.stops || [];
  const dep0  = train.departures?.[0];
  return route.map((code, i) => ({
    code,
    time: i === 0 ? (dep0?.time || '') : '',
    platform: i === 0 ? dep0?.platform : undefined,
  }));
}

/**
 * Where the train is by the timetable. Times are measured from the first
 * departure (mod 24 h) so a run that crosses midnight still orders correctly.
 * Returns { state: 'before' | 'running' | 'arrived', idx, minsToStart }.
 * idx is the last stop the train has reached (-1 before departure).
 */
function _position(stops, now = new Date()) {
  const first = stops[0]?.time;
  if (!first) return { state: 'unknown', idx: -1, minsToStart: NaN };

  const [fh, fm] = first.split(':').map(Number);
  const firstMins = fh * 60 + fm;
  const minsToStart = minutesUntil(first, now);
  const elapsed = -minsToStart;  /* minutes since the first departure */
  if (elapsed < 0) return { state: 'before', idx: -1, minsToStart };

  let idx = 0;
  let lastTimed = 0;
  stops.forEach((s, i) => {
    if (!s.time) return;
    const [h, m] = s.time.split(':').map(Number);
    const offset = ((h * 60 + m) - firstMins + 1440) % 1440;
    lastTimed = i;
    if (offset <= elapsed) idx = i;
  });
  const lastTime = stops[lastTimed].time;
  const [lh, lm] = lastTime.split(':').map(Number);
  const runMins = ((lh * 60 + lm) - firstMins + 1440) % 1440;
  if (lastTimed === stops.length - 1 && elapsed >= runMins) {
    return { state: 'arrived', idx: stops.length - 1, minsToStart };
  }
  return { state: 'running', idx, minsToStart };
}

export function initJourneyTracker(train, backCallback) {
  const container = document.getElementById('journeyTracker');
  if (!container) return;

  const route   = train.route || train.stops || [];
  const stops   = _stops(train);
  /* Your trip within the train's run: where you board and get off. Trains
     opened from a From → To search carry both; otherwise the whole run. */
  const boardCode  = train.board?.station ?? train.stationDeparture?.station ?? stops[0]?.code;
  const alightCode = train.alight?.station ?? stops.at(-1)?.code ?? train.to;
  const terminus   = stationName(train.to || train.destination || route.at(-1));
  const fromStr = escapeHTML(stationName(boardCode) || 'Origin');
  const toStr   = escapeHTML(stationName(alightCode) || 'Destination');
  const typeStr = escapeHTML(train.type || 'Local');
  const typeClass = escapeHTML(train.type ? train.type.toLowerCase() : '');
  const arrival = train.alight?.time ?? stops.find(x => x.code === alightCode && x.time)?.time ?? stops.at(-1)?.time;

  container.innerHTML = `
    <div class="tracker-header">
      <button class="back-btn" id="btnBackToHome">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
        Back
      </button>
      <div class="tracker-title">
        <h2>${fromStr} to ${toStr}</h2>
        <span class="train-type-badge ${typeClass}">${typeStr}</span>
        <p class="tracker-subtitle">${escapeHTML(train.name || 'Local train')}${terminus && terminus !== stationName(alightCode) ? ` · towards ${escapeHTML(terminus)}` : ''}</p>
      </div>
    </div>

    <div class="eta-display" id="etaDisplay">
      <div class="eta-label">Arrives at ${toStr}</div>
      <div class="eta-time">${escapeHTML(arrival ? formatClock(arrival) : '--:--')}</div>
      <div class="tracker-status" id="trackerStatus" aria-live="polite"></div>
    </div>

    <div class="journey-timeline">
      <h3>Journey Stops</h3>
      <div class="timeline-stops" id="timelineStops">
        <!-- Rendered by renderJourneyTimeline -->
      </div>
    </div>

    <div class="safety-updates">
      <h3>Safety & Updates</h3>
      <button class="btn btn-secondary btn-notify">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 8px" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
        Notify Family
      </button>
      <button class="btn btn-secondary btn-sos">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 8px" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
        SOS Assistance
      </button>
    </div>
  `;

  document.getElementById('btnBackToHome').addEventListener('click', () => {
    if (backCallback) backCallback();
  });

  /* SOS — call RPF emergency line (182) */
  container.querySelector('.btn-sos')?.addEventListener('click', () => {
    window.location.href = 'tel:182';
  });

  /* Notify Family — pre-filled WhatsApp message with train info */
  container.querySelector('.btn-notify')?.addEventListener('click', () => {
    const dest = stationName(alightCode) || 'my destination';
    const name = train.name || 'a Local Train';
    const when = arrival ? `, due ${formatClock(arrival)}` : '';
    const msg  = encodeURIComponent(
      `I'm on ${name} heading to ${dest}${when}. Tracking my journey via TrainTrack. 🚆`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener');
  });

  renderJourneyTimeline(train);

  /* Refresh timeline every 60s so current-stop advances automatically */
  stopJourneyTracking();
  currentTrackingInterval = setInterval(() => renderJourneyTimeline(train), 60_000);
}

export function renderJourneyTimeline(train) {
  const container = document.getElementById('timelineStops');
  if (!container || !train) return;

  const stops = _stops(train);
  if (stops.length === 0) {
    container.innerHTML = '<p class="empty-hint">No route information available.</p>';
    return;
  }

  const pos = _position(stops);
  const boardAt  = train.board?.station ?? train.stationDeparture?.station ?? null;
  const alightAt = train.alight?.station ?? null;
  const boardIdx  = boardAt  ? stops.findIndex(x => x.code === boardAt) : -1;
  const alightIdx = alightAt ? stops.findIndex((x, i) => i > boardIdx && x.code === alightAt) : -1;

  const statusEl = document.getElementById('trackerStatus');
  if (statusEl) {
    let text = '';
    const boardTime = boardIdx > 0 ? stops[boardIdx].time : null;
    const notYetAtBoard = boardTime && (pos.state === 'before' || (pos.state === 'running' && pos.idx < boardIdx));
    if (notYetAtBoard) {
      const m = minutesUntil(boardTime);
      text = m > 0 ? `Reaches ${stationName(boardAt)} in ${m} min` : `Due at ${stationName(boardAt)} now`;
    } else if (alightIdx > 0 && (pos.state === 'arrived' || (pos.state === 'running' && pos.idx >= alightIdx))) {
      text = `You've reached ${stationName(alightAt)} (by timetable)`;
    } else if (pos.state === 'before') {
      text = `Departs ${stationName(stops[0].code)} in ${pos.minsToStart} min`;
    } else if (pos.state === 'arrived') {
      text = 'Arrived (by timetable)';
    } else if (pos.state === 'running') {
      const at = stops[pos.idx], next = stops[pos.idx + 1];
      text = next
        ? `Between ${stationName(at.code)} and ${stationName(next.code)} (by timetable)`
        : `At ${stationName(at.code)}`;
    }
    const d = train.live?.delayMinutes;
    if (train.isLive && d != null) {
      text += d > 0 ? ` · running ${d} min late` : d < 0 ? ` · running ${-d} min early` : ' · running on time';
    }
    if (train.isLive && stops.length < 2) text = text || 'Loading live route…';
    statusEl.textContent = text;
  }

  container.innerHTML = stops.map((s, idx) => {
    const isPast    = pos.state === 'arrived' ? idx < stops.length - 1 : idx < pos.idx;
    const isCurrent = pos.state !== 'before' && pos.state !== 'unknown' && idx === pos.idx;
    /* Stops outside your trip are dimmed */
    const outside = (boardIdx >= 0 && idx < boardIdx) || (alightIdx > 0 && idx > alightIdx);
    const cls = ['stop-item', isPast ? 'completed' : isCurrent ? 'active' : '', outside ? 'outside' : '',
      idx === boardIdx ? 'is-board' : '', idx === alightIdx ? 'is-alight' : ''].filter(Boolean).join(' ');
    const marker = isCurrent
      ? `<div class="in-transit-indicator">${pos.state === 'arrived' ? 'ARRIVED' : 'NOW'}</div>`
      : idx === boardIdx ? '<div class="in-transit-indicator board-indicator">GET ON</div>'
      : idx === alightIdx ? '<div class="in-transit-indicator board-indicator">GET OFF</div>' : '';
    return `
      <div class="${cls}">
        <div class="stop-dot"></div>
        <div class="stop-info">
          <span class="stop-name">${escapeHTML(stationName(s.code))}</span>
          ${s.time ? `<span class="stop-time">${escapeHTML(formatClock(s.time))}</span>` : ''}
        </div>
        ${s.platform != null && s.platform !== '' ? `<span class="stop-platform">Pf ${escapeHTML(String(s.platform))}</span>` : ''}
        ${marker}
      </div>`;
  }).join('');
}
