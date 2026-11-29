/**
 * Time utilities for greetings, countdowns, and ETA calculations
 */

export function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Whole minutes from `now` until the next occurrence of an "HH:MM" time,
 * wrapping across midnight: the result is kept within ±12 hours, so at 23:30
 * a "00:20" train is 50 minutes away (not 23 hours ago), and at 06:00 a
 * "23:00" train has departed (-420).
 */
export function minutesUntil(timeStr, now = new Date()) {
  const dep = parseTimeString(timeStr, now);
  let diffMs = dep - now;
  const HALF_DAY = 12 * 60 * 60 * 1000;
  if (diffMs < -HALF_DAY) diffMs += 2 * HALF_DAY;
  else if (diffMs > HALF_DAY) diffMs -= 2 * HALF_DAY;
  return Math.floor(diffMs / 60000);
}

export function calculateCountdown(departureTime, now = new Date()) {
  // departureTime format: "HH:MM" or Date object
  const minutes = typeof departureTime === 'string'
    ? minutesUntil(departureTime, now)
    : Math.floor((departureTime - now) / 60000);

  if (minutes < 0) return 'Departed';
  if (minutes === 0) return 'Departing now';
  if (minutes === 1) return '1 minute';
  return `${minutes} minutes`;
}

export function parseTimeString(timeStr, base = new Date()) {
  const [hours, minutes] = timeStr.split(':').map(Number);
  const date = new Date(base.getTime());
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/**
 * Format an "HH:MM" timetable time for display, honouring the 24-hour clock
 * setting (localStorage tt_clock24, default on). 24 h → "08:05";
 * 12 h → "8:05 am".
 */
export function formatClock(hhmm) {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return hhmm || '--:--';
  let clock24 = true;
  try { clock24 = JSON.parse(localStorage.getItem('tt_clock24')) ?? true; } catch { /* default */ }
  if (clock24) return hhmm.padStart(5, '0');
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 && h < 24 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}
