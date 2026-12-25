/* Everything the app remembers. It stays on this phone. */
import { SEEN } from './platforms.js';
import { STYLE_KEYS } from './world/sky.js';
const KEY = 'traintrack2';
const base = { from: null, to: null, saved: [], recent: [], trips: [], walk: 0, h24: false, marathi: true, theme: 'auto', still: false, flip: true, holiday: null, liveData: true, ride: null, world: null, size: 0, here: false, sound: false, touch: true, met: false, farFrom: null, farTo: null, tickets: [], city: 'mumbai', ends: {}, india: false };
let s = { ...base };
try { const old = JSON.parse(localStorage.getItem(KEY) || '{}'); s = { ...base, ...old }; if (old.large === true) s.size = 1; if (old.world) s.met = true; } catch { /* private mode or damaged data: start fresh */ }
/* Saved data can be damaged or changed. Keep only what has the right shape, so no screen can break on it. */
const text = v => typeof v === 'string' && v.length < 24, pair = v => Array.isArray(v) && v.length === 2 && v.every(text), whole = v => Number.isInteger(v) && v >= 0;
for (const k in s) if (!(k in base)) delete s[k]; else if (typeof base[k] === 'boolean' && typeof s[k] !== 'boolean') s[k] = base[k];
for (const [k, ok, n] of [['saved', pair, 40], ['trips', pair, 5], ['recent', text, 6]]) s[k] = Array.isArray(s[k]) ? s[k].filter(ok).slice(0, n) : [];
for (const k of ['from', 'to']) if (!text(s[k])) s[k] = null;
if (!whole(s.walk) || s.walk > 45) s.walk = 0; if (!['auto', 'light', 'dark'].includes(s.theme)) s.theme = 'auto';
if (!whole(s.holiday?.day) || typeof s.holiday.on !== 'boolean') s.holiday = null;
{ const r = s.ride; if (r && !(whole(r.id) && text(r.no) && whole(r.day) && whole(r.a) && whole(r.b) && r.b > r.a && (r.off === null || Number.isFinite(r.off)))) s.ride = null; }
const word = (v, n = 60) => typeof v === 'string' && v.length <= n, spot = v => v && word(v.c, 8) && word(v.n);
if (!/^(mumbai|delhi|bengaluru)$/.test(s.city)) s.city = 'mumbai';
s.ends = s.ends && typeof s.ends === 'object' ? Object.fromEntries(Object.entries(s.ends).filter(([k, v]) => /^(mumbai|delhi|bengaluru)$/.test(k) && Array.isArray(v) && v.length === 2 && v.every(x => x === null || text(x)))) : {};
for (const k of ['farFrom', 'farTo']) if (!word(s[k])) s[k] = null;
s.tickets = (Array.isArray(s.tickets) ? s.tickets : []).filter(t => t && typeof t.id === 'string' && /^[\w-]{3,40}$/.test(t.id) && /^\d{5}$/.test(t.no) && /^(\d{10})?$/.test(t.pnr) && word(t.name, 90) && spot(t.from) && spot(t.to) && [t.day, t.dep, t.arr].every(whole) && t.arr > t.dep && Number.isFinite(t.seen) && word(t.cls, 20) && Array.isArray(t.seats) && t.seats.length <= 6 && t.seats.every(x => x && word(x.s) && word(x.c) && word(x.b) && word(x.t) && [-1, 0, 1].includes(x.ok))).slice(0, 20);
if (!STYLE_KEYS.includes(s.world)) s.world = null;   // a style from an older version: use the first one. The choice is shown only once, ever
if (![0, 1, 2].includes(s.size)) s.size = 0;
export const store = s; Object.defineProperty(s, 'pfv', { value: 0, writable: true, enumerable: false });   // goes up when platforms are learnt
export function save(change) { Object.assign(s, change); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked: keep working in memory */ } }
export function wipe() { try { localStorage.removeItem(KEY); localStorage.removeItem(PF); localStorage.removeItem('traintrack2-late'); } catch { /* nothing stored */ } }
export function remember(code) { save({ recent: [code, ...s.recent.filter(c => c !== code)].slice(0, 6) }); }
export function rememberTrip(a, b) { save({ from: a, to: b, trips: [[a, b], ...s.trips.filter(t => !(t[0] === a && t[1] === b))].slice(0, 5) }); }

/* Platforms seen on live boards, so the usual one still shows with no internet. */
const PF = 'traintrack2-platforms';
let pf = new Map(); try { pf = new Map(JSON.parse(localStorage.getItem(PF) || '[]').filter(pair)); } catch { pf = new Map(); }
const first = new Map(Object.entries(SEEN).flatMap(([c, m]) => Object.entries(m).flatMap(([p, nos]) => nos.split(' ').map(no => [`${c}|${no}`, p]))));
export const usualPlatform = k => pf.get(k) ?? first.get(k);
export function savePlatforms(list) { if (list.some(([k, v]) => pf.get(k) !== v)) store.pfv += 1; for (const [k, v] of list) { pf.delete(k); pf.set(k, v); } while (pf.size > 2500) pf.delete(pf.keys().next().value); try { localStorage.setItem(PF, JSON.stringify([...pf])); } catch { /* storage full: fine, it is only a memory aid */ } }
