/* Everything the app remembers. It stays on this phone. */
import { SEEN } from './platforms.js';
import { ORDER } from './world/sky.js';
const KEY = 'traintrack2';
const base = { from: null, to: null, saved: [], recent: [], trips: [], walk: 0, h24: false, marathi: true, theme: 'auto', still: false, flip: true, holiday: null, liveData: true, ride: null, world: null, large: false, here: false, sound: false, touch: true };
let s = { ...base };
try { s = { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* private mode or damaged data: start fresh */ }
for (const k of ['saved', 'recent', 'trips']) if (!Array.isArray(s[k])) s[k] = [];
if (!ORDER.includes(s.world)) s.world = null;   // a style from an older version: show the choice once more
export const store = s;
export function save(change) { Object.assign(s, change); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked: keep working in memory */ } }
export function wipe() { try { localStorage.removeItem(KEY); localStorage.removeItem(PF); } catch { /* nothing stored */ } }
export function remember(code) { save({ recent: [code, ...s.recent.filter(c => c !== code)].slice(0, 6) }); }
export function rememberTrip(a, b) { save({ from: a, to: b, trips: [[a, b], ...s.trips.filter(t => !(t[0] === a && t[1] === b))].slice(0, 5) }); }

/* Platforms seen on live boards, so the usual one still shows with no internet. */
const PF = 'traintrack2-platforms';
let pf = new Map(); try { pf = new Map(JSON.parse(localStorage.getItem(PF) || '[]')); } catch { pf = new Map(); }
const first = new Map(Object.entries(SEEN).flatMap(([c, m]) => Object.entries(m).flatMap(([p, nos]) => nos.split(' ').map(no => [`${c}|${no}`, p]))));
export const usualPlatform = k => pf.get(k) ?? first.get(k);
export function savePlatforms(list) { for (const [k, v] of list) { pf.delete(k); pf.set(k, v); } while (pf.size > 2500) pf.delete(pf.keys().next().value); try { localStorage.setItem(PF, JSON.stringify([...pf])); } catch { /* storage full: fine, it is only a memory aid */ } }
