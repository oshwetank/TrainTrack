/* Signing in, and telling the owner how the app is used. Two things that are kept apart on purpose:
   - counting: once a day the app says "opened", with the city and the version. No name, no number, nothing to follow.
   - sharing: the routes looked up and the nearest station, under a random number, only after a clear yes.
   The email and phone number go only to the sign-in, and never travel together with a route. */
import { LIVE_URL, VERSION } from './config.js';
import { store } from './store.js';
import { readJson } from './live.js';
import { cityHere } from './cities.js';
import { quietly } from './where.js';
const KEY = 'traintrack2-me', DAY = 1440;
const base = { on: null, asked: false, count: true, share: null, who: null, days: [], born: false, told: -1, wait: null, me: null, queue: [] };
const hex32 = v => typeof v === 'string' && /^[0-9a-f]{32}$/.test(v), email = v => typeof v === 'string' && v.length <= 120 && v.includes('@');
let s = { ...base }, first = !store.met, busy = false;
try {
  const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') {
    first = false; s.asked = o.asked === true; s.count = o.count !== false; s.share = typeof o.share === 'boolean' ? o.share : null; s.who = hex32(o.who) ? o.who : null; s.born = o.born === true; s.told = Number.isInteger(o.told) ? o.told : -1;
    s.on = o.on && typeof o.on === 'object' ? { join: o.on.join === true, sms: o.on.sms === true, use: o.on.use === true } : null; s.days = Array.isArray(o.days) ? o.days.filter(Number.isInteger).slice(-28) : [];
    s.wait = o.wait && email(o.wait.email) && Number.isFinite(o.wait.at) ? { email: o.wait.email, at: o.wait.at } : null; s.queue = Array.isArray(o.queue) ? o.queue.filter(x => x && typeof x === 'object').slice(-100) : [];
    s.me = o.me && email(o.me.email) && /^[0-9a-f]{64}$/.test(o.me.token) ? { email: o.me.email, token: o.me.token, phone: /^[6-9]\d{9}$/.test(o.me.phone) ? o.me.phone : '', ok: o.me.ok === true } : null;
  }
} catch { /* private mode or damaged data: start fresh */ }
if (first) s.born = true;
const keep = change => { Object.assign(s, change); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked: keep working in memory */ } };
export const me = s;
const post = async (path, body, soon) => {
  // plain text, so that the browser does not ask the server for leave first: half the requests
  let r; try { r = await fetch(`${LIVE_URL}${path}`, { method: 'POST', body: JSON.stringify(body), keepalive: !!soon, signal: AbortSignal.timeout?.(10000) }); } catch { throw new Error('net'); }
  const j = await readJson(r, 1e4).catch(() => null) || {}; if (!r.ok) throw new Error(typeof j.error === 'string' ? j.error : r.status === 404 ? 'off' : 'net'); return j;
};
const kind = () => { const C = window.Capacitor; return C?.getPlatform?.() === 'ios' ? 'ios' : C ? 'android' : matchMedia('(display-mode: standalone)').matches || navigator.standalone === true ? 'home' : 'web'; };
const learnt = j => { if (typeof j.join === 'boolean') keep({ on: { join: j.join, sms: j.sms === true, use: j.use === true } }); };

/* Once when the app opens, and when it is put away: today's opening and whatever is waiting. Quiet when it fails. */
export async function report(now, away) {
  if (busy || navigator.onLine === false) return; const day = Math.floor(now / DAY); busy = true;
  try {
    const open = s.count && s.told !== day, looks = s.share && s.who ? s.queue.slice(0, 50) : [];
    if (!s.on || (!s.on.use && !away)) { const r = await fetch(`${LIVE_URL}/join`, { signal: AbortSignal.timeout?.(6000) }); if (r.ok) learnt(await readJson(r, 1e4) || {}); else if (s.on) keep({ on: null }); }
    if (!s.on?.use || (!open && !looks.length)) return;
    const days = open ? [...s.days.filter(d => d > day - 28 && d < day), day] : s.days, n = days.length;
    const j = await post('/use', { ...(open ? { open: { city: store.city, app: kind(), v: VERSION, fresh: s.born, often: n < 2 ? 0 : n < 5 ? 1 : n < 12 ? 2 : 3 } } : {}), ...(looks.length ? { who: s.who, looks } : {}) }, away);
    learnt(j); keep({ ...(open ? { told: day, days, born: false } : {}), queue: s.queue.filter(x => !looks.includes(x)) });
  } catch { /* next time */ } finally { busy = false; }
}
/* A route or a station was looked up. Kept on the phone until the next report. */
let last = '', lastAt = 0;
export async function saw(ctx, what, a, b = '') {
  if (!s.share || !s.on?.use || !a) return; const now = ctx.now(), k = `${what}|${a}|${b}`; if (k === last && now - lastAt < 10) return; last = k; lastAt = now;
  const x = { day: Math.floor(now / DAY), hour: Math.floor(now % DAY / 60), city: store.city, kind: what, a, b, near: '', here: null, area: '', app: kind() }, at = await quietly();
  if (at && s.share) { // the exact place stops here: only the name of the nearest station goes on
    x.area = cityHere(...at)?.id || 'other'; const n = x.area === store.city ? ctx.net.nearest(...at, 1)[0] : null; if (n && n.km < 3) x.near = n.p.code;
    const p = ctx.net.place(String(a).replace(/^@/, '')); if (p) x.here = x.near === p.code || ctx.net.nearest(...at, 5).some(q => q.p === p && q.km < 1) ? 1 : 0;
  }
  if (s.share) keep({ queue: [...s.queue, x].slice(-100) });
}

/* Show the sign-in once, to new people and to those who had the app before. Again only to finish a code just sent. */
export const waiting = () => s.wait && Date.now() - s.wait.at < 600_000 ? s.wait.email : null;
export const due = () => !!s.on && navigator.onLine !== false && ((s.on.join && !s.me && !s.asked) || (s.on.use && s.share === null && !s.asked) || !!(s.on.join && !s.me && waiting()));
export const asked = () => { if (!s.asked) keep({ asked: true }); };
export const drop = () => keep({ wait: null });
export async function start(f) { await post('/join/start', { ...f, city: store.city }); keep({ wait: { email: f.email.trim().toLowerCase(), at: Date.now() } }); s.phone = f.phone; }
export async function check(code) { const j = await post('/join/check', { email: s.wait.email, code }); keep({ me: { email: s.wait.email, token: j.token, phone: (s.phone || '').replace(/\D/g, '').slice(-10), ok: false }, wait: null }); }
export const phoneStart = () => post('/join/phone', { token: s.me.token });
export async function phoneCheck(code) { await post('/join/phone/check', { token: s.me.token, code }); keep({ me: { ...s.me, ok: true } }); }
export async function leave() { if (s.me) await post('/join/leave', { token: s.me.token }); keep({ me: null, wait: null }); }
/* A new random number for every yes, so an old one cannot be picked up again. */
export function share(yes) { if (yes) keep({ share: true, who: [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('') }); else keep({ share: false, queue: [] }); }
/* Switching sharing off also deletes what was shared. The number is thrown away only when the server has done it. */
export async function unshare() { share(false); if (s.who) { await post('/use/forget', { who: s.who }); keep({ who: null }); } }
export const count = on => keep({ count: on });
export async function eraseAll() { await leave(); await unshare(); try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } }
