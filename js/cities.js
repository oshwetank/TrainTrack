/* The cities this app knows. Mumbai is built in; the others are one small file each, loaded when chosen and then kept
   for use without internet. A station code starts with its city's letters (DL-, BL-); Mumbai's codes have none. */
import { store, save } from './store.js';
import { esc, icon, sheet, toast } from './ui.js';
export const CITIES = {
  mumbai: { id: 'mumbai', name: 'Mumbai', code: '', sub: 'Locals, metro, ferries and buses', lat: 19.07, lon: 72.88, far: '*Mumbai', demo: ['Borivali', 'Churchgate'], pop: ['CCG', 'CSMT', 'DDR', 'ADH', 'BVI', 'TNA', 'KYN', 'VSH', 'PNVL', 'VR'], tries: [['BVI', 'CCG'], ['TNA', 'CSMT'], ['PNVL', 'CSMT'], ['KYN', 'ADH']], note: 'The monorail has been closed since September 2025, so it is not shown.' },
  delhi: { id: 'delhi', name: 'Delhi NCR', code: 'DL', sub: 'Delhi Metro, Noida Aqua Line, Gurugram Rapid Metro', demo: ['Rajiv Chowk', 'Noida City Centre'], lat: 28.61, lon: 77.22 },
  bengaluru: { id: 'bengaluru', name: 'Bengaluru', code: 'BL', sub: 'Namma Metro', demo: ['Majestic', 'Whitefield'], lat: 12.97, lon: 77.59 },
};
export const cityFile = id => `data/city/${id}.json`;
/* The city a link is about, from its first station code. Null when the link names no station. */
export function cityOf(hash) {
  const h = hash.replace(/^#\/?/, ''), c = /^(?:go|s|w|p)\/([^/]+)/.exec(h)?.[1] ?? /^door\/\d+\/\d+\/\d+\/\d+\/(?:-\/)?([^/]+)/.exec(h)?.[1]; if (!c) return /^t\/\d/.test(h) ? 'mumbai' : null;
  return Object.values(CITIES).find(x => x.code && c.startsWith(`${x.code}-`))?.id || 'mumbai';
}
/* Remember the trip of the city you leave, and bring back the one of the city you come to. */
export function keepCity(id) { if (id === store.city) return; const [from = null, to = null] = store.ends[id] || []; save({ ends: { ...store.ends, [store.city]: [store.from, store.to] }, city: id, from, to, farFrom: null, farTo: null }); }
export async function goCity(id, hash = '#/') {
  if (id === store.city) return; try { if (id !== 'mumbai') { const r = await fetch(cityFile(id)); if (!r.ok) throw 0; await r.json(); } } catch { toast(`${CITIES[id].name} did not load. It needs internet the first time.`); return; }
  keepCity(id); history.replaceState(history.state, '', hash); location.reload();
}
export function cityHere(lat, lon) { return Object.values(CITIES).find(c => Math.hypot((c.lat - lat) * 111, (c.lon - lon) * 105) < 70); }
export function chooseCity() {
  const d = sheet('Your city', `<ul class="rows">${Object.values(CITIES).map(c => `<li><button class="pick" data-city="${c.id}"${c.id === store.city ? ' aria-current="true"' : ''}><span><b>${esc(c.name)}</b><span class="small muted" style="display:block">${esc(c.sub)}</span></span>${icon(c.id === store.city ? 'check' : 'go')}</button></li>`).join('')}</ul>
    <h2>Anywhere else in India</h2><ul class="rows"><li><button class="pick" data-far><span><b>Trains between two stations</b><span class="small muted" style="display:block">Express, passenger, MEMU and DEMU trains in every state</span></span>${icon('go')}</button></li></ul>
    <p class="small muted">Kolkata and Chennai suburban trains are not here yet. Their full timetables are not published in a form this app can use.</p>`);
  d.addEventListener('click', e => { const b = e.target.closest('[data-city]'); if (b) { if (b.dataset.city === store.city) d.close(); else { b.disabled = true; goCity(b.dataset.city).finally(() => { b.disabled = false; }); } } if (e.target.closest('[data-far]')) { d.close(); location.hash = '#/out'; } });
}
