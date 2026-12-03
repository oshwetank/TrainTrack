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

/**
 * One train in a From → To journey list (or a departure from From).
 * Shows when it leaves your station and when it reaches your destination.
 * @param {object} j  result of findJourneys()/findDepartures(): board, alight,
 *                    minutesUntil, durationMins, tomorrow, stopsBetween, line…
 * @param {{ lineName?: string, first?: boolean, toTerminus?: boolean }} opts
 */
export function createJourneyRow(j, opts = {}) {
  const { lineName = '', first = false, toTerminus = false } = opts;
  const row = document.createElement('div');
  const lineCls = j.line ? ` line-${String(j.line).replace(/_/g, '-')}` : '';
  row.className = `train-card journey-row${lineCls}${first ? ' is-next' : ''}`;
  row.dataset.trainId = escapeHTML(String(j.trainNo || j.number || ''));

  const dep = j.board?.time ?? '';
  const arr = j.alight?.time ?? '';
  const mins = j.minutesUntil;
  /* Count down to the expected (delay-adjusted) time when live data has it.
     Live countdown only within 2 h; further out show the time/day instead. */
  const cdTime = j.expectedTime || dep;
  const cdRaw = calculateCountdown(cdTime);
  const cdNum = parseInt(cdRaw, 10);
  const countdown = mins <= 120
    ? `<span class="train-card-countdown" data-departure="${escapeHTML(cdTime)}">${escapeHTML(isNaN(cdNum) ? cdRaw : `in ${cdNum} min`)}</span>`
    : `<span class="train-card-countdown is-later">${j.tomorrow ? 'Tomorrow' : `in ${Math.floor(mins / 60)} h ${mins % 60} min`}</span>`;
  const duration = j.durationMins != null ? `${j.durationMins} min` : '';
  const stops = j.stopsBetween > 0 ? `${j.stopsBetween} stop${j.stopsBetween === 1 ? '' : 's'}` : '';
  const platform = j.board?.platform != null && j.board.platform !== '' ? `Platform ${escapeHTML(String(j.board.platform))}` : '';
  const terminus = stationName(j.to || j.departures?.at(-1)?.station);
  const type = j.type ? `<span class="train-type-badge ${escapeHTML(String(j.type).toLowerCase())}">${escapeHTML(j.type)}</span>` : '';

  row.innerHTML = `
    ${first ? '<span class="jr-next-label">Next train</span>' : ''}
    <div class="jr-top">
      <div class="jr-times" aria-label="Leaves ${escapeHTML(formatClock(dep))}${arr ? `, arrives ${escapeHTML(formatClock(arr))}` : ''}">
        <span class="jr-dep">${escapeHTML(formatClock(dep))}</span>
        <span class="jr-arrow" aria-hidden="true">→</span>
        <span class="jr-arr">${escapeHTML(formatClock(arr))}</span>
      </div>
      ${countdown}
    </div>
    <div class="jr-meta">
      ${[duration, stops, platform].filter(Boolean).map(x => `<span>${x}</span>`).join('<span aria-hidden="true">·</span>')}
    </div>
    <div class="jr-train">
      ${lineName ? `<span class="line-chip${lineCls}">${escapeHTML(lineName)}</span>` : ''}
      ${type}
      <span class="jr-name">${escapeHTML(toTerminus ? `to ${terminus}`
        : terminus && terminus !== stationName(j.alight?.station) ? `towards ${terminus}` : (j.name || ''))}</span>
      <span class="status-container"></span>
    </div>`;

  /* Live status for real trains: only when RailRadar knows something
     (a delay, or a cancellation) — no "Scheduled" noise on every row */
  row.updateStatus = (live) => {
    const sc = row.querySelector('.status-container');
    if (!sc) return;
    const d = live?.delayMinutes;
    sc.innerHTML = live?.type === 'cancelled' ? '<span class="delay-badge">Cancelled</span>'
      : d == null ? ''
      : d > 0 ? `<span class="delay-badge">${escapeHTML(String(d))} min late</span>`
      : d < 0 ? `<span class="on-time-badge">${escapeHTML(String(-d))} min early</span>`
      : '<span class="on-time-badge">On time</span>';
  };
  return row;
}
