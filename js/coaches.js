/* Which coach is which, drawn on the train itself. Only what a source states is
   marked; the page says so where nothing official was found. Coaches are counted
   from the city end (Churchgate or CSMT), as the railway does. See docs/RESEARCH.md. */
import { esc } from './ui.js';
const KIND = { L: ['Ladies', 'ladies'], S: ['Senior citizen seats', 'senior'], D: ['Divyang seats', 'divyang'] };
export const livery = (net, tr, day) => net.isLadies(tr, day) ? 'pink' : net.isAC(tr, day) ? 'silver' : 'cream';
export function coachPlan(net, tr, day) {
  const line = net.lines[tr.line].id, ac = net.isAC(tr, day), n = tr.fl & 32 ? 15 : 12, west = line === 'W', at = {};
  if (net.isLadies(tr, day)) for (let i = 1; i <= n; i++) at[i] = 'L';
  else if (ac && n === 12) Object.assign(at, { 1: 'L', 12: 'L', 2: 'S', 11: 'S', 4: 'D', 7: 'D' });
  else if (west && n === 12) Object.assign(at, { 11: 'L', 3: 'S', 12: 'S' });
  const note = net.isLadies(tr, day) ? 'The whole train is for women.' : ac && n === 12 ? (west ? 'This is the railway’s own layout for Western AC trains.' : 'This is the layout of Western’s AC trains. Central’s may differ, so check the signs.')
    : west && n === 12 ? 'These come from news reports. There are also Divyang, first class and more ladies coaches, but no reliable list of their positions was found. Follow the signs on the platform.'
    : `${line === 'C' ? 'Some Central trains have a senior citizen compartment in coach 6. ' : ''}No reliable list of coach positions was found for this train. Follow the signs on the platform.`;
  return { n, at, note };
}
/* Is the train heading away from the city end of its line? Then the last-numbered coach leads. */
export function outbound(net, tr) { const f = tr.pat.full; for (const b of net.lines[tr.line].br) { const i = b.indexOf(f[0]), j = b.indexOf(f[1]); if (i >= 0 && j >= 0) return j > i; } return true; }
export function coachHtml(net, tr, day) {
  const { n, at, note } = coachPlan(net, tr, day), out = outbound(net, tr), order = Array.from({ length: n }, (_, i) => out ? n - i : i + 1), city = net.stations[net.lines[tr.line].br[0][0]].name;
  const by = {}; for (const [c, k] of Object.entries(at)) (by[k] ||= []).push(+c); const all = by.L?.length === n;
  return `<div class="coaches ${livery(net, tr, day)}${net.isAC(tr, day) ? ' joined' : ''}"><p class="ends"><span>← Front of train</span><span>Back</span></p>
    <div class="cars" role="img" aria-label="${n} coaches. ${Object.entries(by).map(([k, v]) => `${KIND[k][0]}: ${all ? 'all' : v.join(', ')}`).join('. ')}">${order.map(c => `<span class="car${at[c] ? ` ${KIND[at[c]][1]}` : ''}"><i></i><b>${c}</b></span>`).join('')}</div>
    <ul class="key">${Object.entries(by).map(([k, v]) => `<li><span class="sw ${KIND[k][1]}"></span>${KIND[k][0]}: <b>${all ? 'every coach' : v.sort((a, b) => a - b).join(', ')}</b></li>`).join('')}</ul>
    <p class="small muted">Coach 1 is at the ${esc(city)} end. ${note}</p></div>`;
}
/* The train on the track, seen from above, nose down. Shape and colour follow the type. */
export function trainMark(kind) {
  const c = { silver: ['#dfe8f1', '#1f6fb8', '#8fa6bd'], pink: ['#f6c3dc', '#a3195f', '#cf7aa6'], cream: ['#f4ecd8', '#6b3f94', '#b8a98a'] }[kind], ac = kind === 'silver';
  const car = (y, last) => `<path d="${last ? (ac ? `M3 ${y}h22v17q0 11-11 13q-11-2-11-13Z` : `M3 ${y}h22v22q0 5-5 5h-12q-5 0-5-5Z`) : `M3 ${y + 2}q0-2 2-2h18q2 0 2 2v21h-22Z`}" fill="${c[0]}" stroke="#141a2b" stroke-width="1.6"/><path d="M4.500 ${y + 3}v17M23.500 ${y + 3}v17" stroke="${c[1]}" stroke-width="3"/>` + (ac ? `<rect x="9" y="${y + 4}" width="10" height="6" rx="1.5" fill="${c[2]}"/><rect x="9" y="${y + 12}" width="10" height="5" rx="1.5" fill="${c[2]}"/>` : `<path d="M14 ${y + 4}v15" stroke="${c[2]}" stroke-width="2" stroke-dasharray="3 3"/>`);
  return `<svg width="28" height="82" viewBox="0 0 28 82" aria-hidden="true">${car(1)}${car(26)}${car(51, true)}<path d="M8 73h12" stroke="#141a2b" stroke-width="3.500" stroke-linecap="round"/></svg>`;
}
/* The same train from the side, small: on cards, buttons and the bottom rail. */
export function sideTrain(kind, n = 3) {
  const [a, b, g] = { silver: ['#e6eef5', '#1f6fb8', '#2b3a55'], pink: ['#fbd6e6', '#b0206a', '#4a2338'], cream: ['#f5ecd6', '#6b3f94', '#2f2a3d'] }[kind], W = n * 36;
  return `<svg viewBox="0 0 ${W} 18" aria-hidden="true">${Array.from({ length: n }, (_, i) => { const x = i * 36, last = i === n - 1; return `<path d="M${x + .8} 14V4.500q0-2 2-2h${last ? kind === 'silver' ? '23q5 0 7 6l1.200 5.500' : '29q2.400 0 2.400 2.600V14' : '30.400q2 0 2 2V14'}Z" fill="${a}" stroke="#17130a" stroke-width="1.200"/><path d="M${x + 1.500} 11.500h${last ? 32 : 33}" stroke="${b}" stroke-width="2"/><path d="M${x + 4} 6.700h${last ? 25 : 28}" stroke="${g}" stroke-width="3.400" ${kind === 'silver' ? '' : 'stroke-dasharray="4 2.200"'}/><circle cx="${x + 8}" cy="15.500" r="2" fill="#17130a"/><circle cx="${x + 27}" cy="15.500" r="2" fill="#17130a"/>`; }).join('')}<path d="M${W - 58} 2.500l4-2.200h6" stroke="#17130a" stroke-width="1.100" fill="none"/></svg>`;
}
