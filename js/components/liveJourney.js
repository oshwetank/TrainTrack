import { icon, escapeHTML as e } from '../utils/dataUtils.js';
import { formatTime } from '../utils/timeUtils.js';
import { positionHeader, routeDiagram } from './journeyTracker.js';

const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });
const nameOf = stop => stop?.stationName || stop?.station?.name || stop?.name || stop?.stationCode || stop?.station?.code || stop?.code || '';
const codeOf = stop => stop?.stationCode || stop?.station?.code || stop?.code || '';
const normalized = value => String(value ?? '').toLowerCase().replace(/[ _]+/g, '-');
const stopKey = stop => JSON.stringify([codeOf(stop) || nameOf(stop), stop.sequence ?? null]);
const skipped = stop => ['cancelled','diverted'].includes(normalized(stop?.status));
const localKey = number => `tt_follow_stop:${number}`;

export function getFollowedStop(number) {
  try { return localStorage.getItem(localKey(number)); } catch { return null; }
}
export function saveFollowedStop(number, value) {
  try { localStorage.setItem(localKey(number), value); } catch { /* Storage is optional. */ }
}

function matchingStop(stops, target) {
  if (!target) return null;
  if (target.sequence != null) return stops.find(stop => stop.sequence === target.sequence) ?? null;
  const matches = stops.filter(stop => (codeOf(target) && codeOf(target) === codeOf(stop)) ||
    (nameOf(target) && nameOf(target) === nameOf(stop)));
  return matches.length === 1 ? matches[0] : null;
}

function stopDetail(stop, isPast, clock24) {
  if (!stop) return '';
  const event = isPast ? 'Departure' : 'Arrival';
  const expected = stop[`expected${event}`] || stop[`estimated${event}`];
  const actual = stop[`actual${event}`];
  const value = expected || actual || stop[`scheduled${event}`] || stop[event.toLowerCase()];
  const observed = isPast && !expected && actual && stop.provenance === 'observed';
  const prefix = observed ? 'Departed' : expected || actual ? 'Estimated' : 'Scheduled';
  const stamp = typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value) ? value : Date.parse(value);
  return [value && (typeof stamp === 'string' || Number.isFinite(stamp)) && `${prefix} ${formatTime(stamp, clock24)}`,
    stop.platform && `Platform ${stop.platform}`].filter(Boolean).join(' · ');
}

export function livePosition(data, clock24, { selected, suggested, previousReport, now = Date.now() } = {}) {
  const stops = (Array.isArray(data.route) ? data.route : [])
    .filter(stop => stop && stop.isHalt !== false && nameOf(stop))
    .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  const location = data.currentLocation || {};
  const last = matchingStop(stops, data.previousHalt) || data.previousHalt;
  const next = matchingStop(stops, data.nextHalt) || data.nextHalt;
  const here = matchingStop(stops, location);
  const state = normalized(data.status);
  const cancelled = ['cancelled','canceled'].includes(state) || data.exceptions?.some(item => normalized(item.type) === 'cancelled');
  const ended = ['completed','arrived','terminated'].includes(state);
  const waiting = ['not-started','yet-to-start','scheduled','upcoming'].includes(state);
  const operating = !cancelled && !ended && !waiting;
  const mode = normalized(data.trackingMode);
  const reported = data.isLive === true && (!mode || mode === 'real-time');
  const timestamp = Date.parse(data.lastUpdatedAt);
  const fresh = reported && Number.isFinite(timestamp) && Math.abs(now - timestamp) <= 15 * 60_000;
  const stamp = Number.isFinite(timestamp) ? `${dateLabel.format(timestamp)} · ${formatTime(timestamp, clock24)} IST` : '';
  const stationary = normalized(location.status) === 'at-station';
  const place = nameOf(location);
  const hasLocation = mode !== 'none' && Boolean(place || (nameOf(last) && nameOf(next)));
  const delay = data.delayMinutes ?? location.delayMinutes;
  const delayKnown = Number.isFinite(delay);
  const delayLabel = !operating ? '' : !delayKnown ? 'Delay unknown' : delay === 0 ? 'On time' :
    `${Math.abs(delay)} min ${delay > 0 ? 'late' : 'early'}`;
  let headline;
  if (cancelled) headline = 'Service cancelled';
  else if (ended) headline = 'Journey ended';
  else if (waiting) headline = 'Awaiting departure';
  else if (hasLocation && place) {
    const relation = stationary ? 'At' : normalized(location.status) === 'departed' ? 'Past' : 'Near';
    headline = `${relation} ${place}`;
  }
  else if (hasLocation) headline = `Between ${nameOf(last)} and ${nameOf(next)}`;
  else headline = 'Position unavailable';

  const rows = [];
  // previousHalt/nextHalt describe the stopping pattern and may exclude the current non-halting station.
  if (!cancelled && !waiting && last && !(stationary && here && last === here)) {
    rows.push({ kind: 'past', caption: reported ? 'Previous stop' : 'Previous estimated stop',
      name: nameOf(last), platform: last.platform, detail: stopDetail(last, true, clock24) });
  }
  const locationKey = codeOf(location) || place;
  const observation = reported && operating && place && Number.isFinite(timestamp)
    ? { key: locationKey, name: place, at: timestamp, run: data.startDate } : null;
  if (observation && previousReport && previousReport.run === observation.run &&
      previousReport.at < observation.at && previousReport.key !== observation.key) {
    const seen = { kind: 'past', caption: 'Last seen', name: previousReport.name,
      detail: `Reported ${formatTime(previousReport.at, clock24)} IST` };
    if (rows.length) rows[0] = seen;
    else rows.push(seen);
  }
  if (operating && hasLocation) {
    rows.push({ kind: reported ? 'current' : 'estimate', caption: !reported ? 'Estimated position' : fresh ? 'Reported position' : 'Last known position',
      name: place || 'Between stops', platform: stationary && here?.platform, detail: [stationary ? (location.isHalt === false ? 'Passing point' : 'At station') : '',
        Number.isFinite(location.speedKmh) && location.speedKmh > 0 ? `${location.speedKmh} km/h` : '',
        stationary && here?.platform && `Platform ${here.platform}`].filter(Boolean).join(' · ') });
  }
  if (operating && next && !skipped(next) && !(stationary && here && next === here)) {
    rows.push({ kind: 'next', caption: !reported ? 'Next scheduled stop' : fresh ? 'Next stop' : 'Next at last report', name: nameOf(next), platform: next.platform, detail: stopDetail(next, false, clock24) });
  }
  if (waiting && stops.length) rows.push({ kind: 'next', caption: 'Scheduled origin', name: nameOf(stops[0]), detail: stopDetail(stops[0], true, clock24) });
  if (ended && place) rows.push({ kind: 'destination', caption: 'Last reported location', name: place });

  const selectedStop = selected == null ? matchingStop(stops, {stationCode:suggested, stationName:suggested}) :
    stops.find(stop => stopKey(stop) === selected);
  const selectedIndex = stops.indexOf(selectedStop);
  const nextIndex = stops.indexOf(next);
  const source = cancelled || ended || waiting ? 'Service status' : mode === 'none' ? 'No position report' : !reported ? 'Timetable estimate' : fresh ? 'Live report' : 'Last report';
  const motionKey = fresh && operating && hasLocation && last && reported
    ? JSON.stringify([data.startDate, location.sequence, place, normalized(location.status), codeOf(last), codeOf(next)]) : '';
  const report = stamp ? `${reported ? 'Reported' : 'Updated'} ${stamp}` : 'Report time unavailable';
  const header = positionHeader({ source, delay: delayLabel, headline, detail: report, late: delayKnown && delay > 0, refresh: true });
  let stopSummary = '';
  if (selectedStop && !cancelled) {
    const nextIsSelected = nextIndex >= 0 && selectedIndex === nextIndex;
    let cue = '';
    if (skipped(selectedStop)) cue = 'This train skips your stop';
    else if (stationary && here === selectedStop) cue = 'At your stop';
    else if (normalized(selectedStop.status) === 'departed') cue = 'Already passed';
    else if (operating && nextIsSelected) cue = 'Your stop is next';
    else if (operating && nextIndex >= 0 && selectedIndex > nextIndex) {
      const count = stops.slice(nextIndex, selectedIndex + 1).filter(stop => !skipped(stop)).length;
      cue = count === 1 ? 'Your stop is next' : `${count} stops to go`;
    }
    if (cue && (!fresh || !operating)) cue += ' · at last update';
    const timing = skipped(selectedStop) || nextIsSelected || (stationary && here === selectedStop) ? '' :
      stopDetail(selectedStop, normalized(selectedStop.status) === 'departed', clock24);
    stopSummary = [cue, timing].filter(Boolean).join(' · ');
  }
  const picker = stops.length && !cancelled ? `<div class="follow-stop">
    ${icon('target')}<div><label for="followStation">Your stop</label>
      <select id="followStation" aria-describedby="followSummary"><option value="">Choose a station</option>${stops.map(stop =>
        `<option value="${e(stopKey(stop))}"${stop === selectedStop ? ' selected' : ''}>${e(nameOf(stop))}</option>`).join('')}</select>
      <p id="followSummary" aria-live="polite">${e(stopSummary)}</p></div></div>` : '';
  return { html: `<section class="position-card" aria-label="Train position">${header}${rows.length ? routeDiagram(rows) : ''}${picker}</section>`,
    motionKey, stopSummary, observation, freshUntil: fresh ? timestamp + 15 * 60_000 : null };
}

// The carriage settles on the last reported position. It never extrapolates towards the next station.
export function animateReport(card) {
  if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const train = card.querySelector('.strip-train');
  const start = card.querySelector('.strip-past .strip-marker');
  if (!train?.animate || !start) return;
  const bounds = train.getBoundingClientRect();
  const previous = start.getBoundingClientRect();
  const distance = previous.top + previous.height / 2 - bounds.top - bounds.height / 2;
  if (distance >= 0) return;
  train.animate([{ transform: `translateY(${distance}px)` }, { transform: 'translateY(0)' }],
    { duration: 850, easing: 'cubic-bezier(.24,.72,.24,1)', iterations: 1 });
}
