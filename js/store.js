/* Everything the app remembers. It stays on this phone. */
const KEY = 'traintrack2';
const base = { from: null, to: null, saved: [], recent: [], walk: 0, h24: false, marathi: true, theme: 'auto', still: false, flip: true, holiday: null, live: false, ride: null, lines: null };
let s = { ...base };
try { s = { ...base, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* private mode or damaged data: start fresh */ }
export const store = s;
export function save(change) { Object.assign(s, change); try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked: keep working in memory */ } }
export function wipe() { try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } }
export function remember(code) { save({ recent: [code, ...s.recent.filter(c => c !== code)].slice(0, 6) }); }
