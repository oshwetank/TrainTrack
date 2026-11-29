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

export function formatTime(date) {
  return date.toLocaleTimeString('en-IN', { 
    hour: '2-digit', 
    minute: '2-digit',
    hour12: true 
  });
}
