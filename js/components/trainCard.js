import { escapeHTML, stationName } from '../utils/dataUtils.js';
import { calculateCountdown, formatClock } from '../utils/timeUtils.js';

const BOOKMARK_OUTLINE = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`;
const BOOKMARK_FILLED  = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`;

/**
 * @param {object} train
 * @param {{ onSave?: () => boolean, isSaved?: boolean, journeyKey?: string }} opts
 *   onSave toggles the journey in storage and returns whether it is now
 *   saved; the button only ever reflects that answer (ISM-04).
 */
export function createTrainCard(train, opts = {}) {
  const { onSave, isSaved = false, journeyKey = '' } = opts;

  const tpl = document.createElement('div');
  tpl.className = 'train-card';
  const trainNo = train.trainNo || train.number || train.train_id || '';
  tpl.dataset.trainNumber = escapeHTML(trainNo);
  tpl.dataset.trainId = escapeHTML(trainNo);
  if (journeyKey) tpl.dataset.journey = journeyKey;

  const tName    = escapeHTML(train.name || 'Local Train');
  const tTypeRaw = train.type || 'Local';
  const tType    = escapeHTML(tTypeRaw);
  const route    = train.route || train.stops || [];
  const rawFrom  = train.from || train.origin || route[0] || '';
  const rawTo    = train.to || train.destination || (route.length ? route[route.length - 1] : '') || '';
  const rawLine  = train.line || '';
  if (rawLine) tpl.classList.add(`line-${rawLine.replace(/_/g, '-')}`);
  const tOrigin  = escapeHTML(stationName(rawFrom));
  const tDest    = escapeHTML(stationName(rawTo));
  /* stationDeparture (set by getNextDepartures) is the departure from the
     user's station; fall back to the origin departure */
  const dep        = train.stationDeparture || train.departures?.[0] || train.departure || {};
  const depTimeRaw = dep.time || train.departureTime || '';
  const tTime    = escapeHTML(formatClock(depTimeRaw));
  const tPlatform = escapeHTML(String(dep.platform ?? train.platform ?? '-'));
  /* Halts, not every station passed (fast trains skip most of `route`) */
  const stopCount = (train.departures?.length > 1 ? train.departures : route).length;
  /* Live trains count down to their expected (delay-adjusted) time */
  const countdownTime = train.expectedTime || depTimeRaw;
  const initialCountdown = (() => {
    if (!countdownTime) return '';
    const raw = calculateCountdown(countdownTime);
    const num = parseInt(raw, 10);
    return isNaN(num) ? raw : `in ${num} min`;
  })();

  tpl.innerHTML = `
    <div class="train-header">
      <span class="train-name">${tName}</span>
      <span class="train-type-badge ${escapeHTML(tTypeRaw.toLowerCase())}">${tType}</span>
      <span class="status-container"></span>
      ${onSave ? `<button class="save-btn${isSaved ? ' saved' : ''}" aria-label="${isSaved ? 'Remove saved journey' : 'Save journey'}" title="${isSaved ? 'Saved' : 'Save journey'}">${isSaved ? BOOKMARK_FILLED : BOOKMARK_OUTLINE}</button>` : ''}
    </div>
    <div class="train-route">
      <span class="origin">${tOrigin}</span>
      <span class="arrow">→</span>
      <span class="destination">${tDest}</span>
    </div>
    ${train.unconfirmedStop ? `<p class="stop-hint">Check it stops at ${escapeHTML(stationName(train.unconfirmedStop))} — tap for stops</p>` : ''}
    <div class="train-details">
      <span class="departure-time"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> ${tTime}</span>
      <span class="platform">Plat ${tPlatform}</span>
      ${stopCount > 1 ? `<span class="stops">${stopCount} stops</span>` : ''}
      ${countdownTime ? `<span class="train-card-countdown" data-departure="${escapeHTML(countdownTime)}">${escapeHTML(initialCountdown)}</span>` : ''}
    </div>
  `;

  /* Reflect a saved state decided by storage */
  tpl.setSaved = (saved) => {
    const btn = tpl.querySelector('.save-btn');
    if (!btn) return;
    btn.classList.toggle('saved', saved);
    btn.innerHTML = saved ? BOOKMARK_FILLED : BOOKMARK_OUTLINE;
    btn.setAttribute('aria-label', saved ? 'Remove saved journey' : 'Save journey');
    btn.title = saved ? 'Saved' : 'Save journey';
  };

  if (onSave) {
    tpl.querySelector('.save-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      tpl.setSaved(onSave());
    });
  }

  /* Live status from RailRadar: { type, delayMinutes } — delayMinutes is
     null when RailRadar has no live data for this run (times from its
     timetable). */
  tpl.updateStatus = (live) => {
    const sc = tpl.querySelector('.status-container');
    if (!sc) return;
    const d = live?.delayMinutes;
    let html = '';
    if (live?.type === 'cancelled') html = '<span class="delay-badge">Cancelled</span>';
    else if (d == null) html = '<span class="offline-badge" title="No live position for this train yet">Scheduled</span>';
    else if (d > 0) html = `<span class="delay-badge">${escapeHTML(String(d))} min late</span>`;
    else if (d < 0) html = `<span class="on-time-badge">${escapeHTML(String(-d))} min early</span>`;
    else html = '<span class="on-time-badge">On time</span>';
    sc.innerHTML = html;
  };

  return tpl;
}
