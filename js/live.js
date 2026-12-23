/* Live delays, ready for the RailRadar key. The key lives in the Cloudflare
   Worker; this file only asks the Worker for one station's board and hands the
   delays to the engine, which then shifts every countdown and moving train.
   Free plan = 500 requests a month, so: only while the screen is on, only for
   the station in use, at most once every 3 minutes. */
import { LIVE_URL } from './config.js';
import { store } from './store.js';
import { dayOf, absNow } from './engine.js';

const GAP = 3, FRESH = 8;                                                  // minutes
export const live = { state: 'off', at: 0, station: null, next: 0 };

export function readBoard(json) {
  const out = [];
  for (const t of json?.data?.trains || []) {
    const L = t.live, no = t.train?.number; if (!L || !no) continue;
    const hm = /^(\d{1,2}):(\d{2})/.exec(t.stop?.departure || t.stop?.arrival || '');
    const day = Math.floor(Date.parse(`${L.startDate}T00:00:00Z`) / 86400000);
    if (Number.isFinite(day)) out.push({ no: String(no), day, sched: hm ? hm[1] * 60 + +hm[2] : null, delay: Number.isFinite(L.delayMinutes) ? L.delayMinutes : null, cancelled: L.type === 'cancelled', platform: t.stop?.platform || null });
  }
  return out;
}
/* RailRadar and the printed timetable sometimes use one number for two different
   trains (24 of 129 on a saved Andheri board). So a delay counts only when the
   scheduled time at this station agrees too; otherwise the train stays on the
   timetable instead of borrowing another train's delay. */
export function matching(net, rows, code) {
  const here = net.place(code)?.members || [], byNo = new Map(rows.map(r => [r.no, []]));
  for (const t of net.trains) byNo.get(t.no)?.push(t);
  return rows.filter(r => r.sched !== null && byNo.get(r.no).some(t => t.pat.stops.some((s, k) => { const d = Math.abs(t.t[k] % 1440 - r.sched); return here.includes(s) && Math.min(d, 1440 - d) <= 3; })));
}
export function apply(net, all, now, code) { const rows = matching(net, all, code); for (const r of rows) if (r.delay !== null && Math.abs(r.delay) < 180) net.delays.set(`${r.no}|${r.day}`, r.delay); live.at = now; live.info = new Map(rows.map(r => [`${r.no}|${r.day}`, r])); return rows.length; }
/* Old delays are worse than none: drop them when they are no longer fresh. */
export function expire(net, now) { if (live.at && now - live.at > FRESH) { net.delays.clear(); live.info = null; live.at = 0; if (live.state === 'on') live.state = 'stale'; return true; } return false; }
export async function refresh(net, code, now = absNow()) {
  if (!store.live) { if (live.state !== 'off') { net.delays.clear(); live.info = null; live.at = 0; live.state = 'off'; return true; } return false; }
  const dropped = expire(net, now);
  if (!code || document.hidden || (live.station === code && now < live.next)) return dropped;
  live.station = code; live.next = now + GAP;
  try {
    const r = await fetch(`${LIVE_URL}/stations/${encodeURIComponent(code)}/live?hours=2`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) { live.state = r.status === 429 ? 'limit' : 'fail'; live.next = now + (r.status === 429 ? 60 : 10); return true; }
    const rows = readBoard(await r.json()); if (live.station !== code) return false;
    net.delays.clear(); live.state = apply(net, rows, now, code) ? 'on' : 'empty';
  } catch { live.state = 'fail'; live.next = now + 5; }
  return true;
}
export function liveText(now) {
  if (live.state === 'on') return `Live delays, checked ${now - live.at < 1 ? 'just now' : `${Math.floor(now - live.at)} min ago`}`;
  return { limit: 'Timetable. Live limit reached for now', fail: 'Timetable. Live delays did not load', stale: 'Timetable. Live delays are out of date', empty: 'Timetable. No live trains reported here' }[live.state] || 'By timetable';
}
export const dayNow = () => dayOf(absNow());
