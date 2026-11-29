/** The bundled timetable uses Mumbai time, independent of device timezone. */
const MUMBAI_OFFSET = 330 * 60_000;
const DAY = 24 * 60 * 60_000;
const clocks = [true, false].map(hour12 => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12,
}));

export function minutesOfDay(time) {
  if (!/^\d{1,2}:\d{2}$/.test(time ?? '')) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

export function nextDepartureAt(time, now = new Date()) {
  const minutes = minutesOfDay(time);
  if (minutes === null) return null;
  const local = new Date(now.getTime() + MUMBAI_OFFSET);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - MUMBAI_OFFSET;
  const departure = midnight + minutes * 60_000;
  return departure < Math.floor(now.getTime() / 60_000) * 60_000 ? departure + DAY : departure;
}

export function formatTime(time, clock24 = true) {
  const date = typeof time === 'string'
    ? nextDepartureAt(time)
    : time instanceof Date ? time.getTime() : time;
  return Number.isFinite(date) ? clocks[Number(clock24)].format(date) : 'Unavailable';
}

export function minutesUntil(timestamp, now = Date.now()) {
  return Math.floor(timestamp / 60_000) - Math.floor(now / 60_000);
}

export function isFollowingDay(timestamp, now = Date.now()) {
  return Math.floor((timestamp + MUMBAI_OFFSET) / DAY) > Math.floor((now + MUMBAI_OFFSET) / DAY);
}

export function calculateCountdown(timestamp) {
  const minutes = minutesUntil(timestamp);
  if (minutes < 0) return 'Departed';
  if (minutes === 0) return 'Departing now';
  return `In ${minutes} min`;
}
