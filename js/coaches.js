/* Which coach is which, drawn on the train itself. Only what a source states is
   marked; the page says so where nothing official was found. Coaches are counted
   from the city end (Churchgate or CSMT), as the railway does. */
import { esc, icon, $ } from './ui.js';
import { rows as platforms } from './plan.js';
import { platform } from './live.js';
const KIND = { L: ['Ladies', 'ladies'], S: ['Senior citizen seats', 'senior'], D: ['Divyang seats', 'divyang'] };
export const livery = (net, tr, day) => net.isLadies(tr, day) ? 'pink' : net.isAC(tr, day) ? 'silver' : 'cream';
export function coachPlan(net, tr, day) {
  const line = net.lines[tr.line].id, ac = net.isAC(tr, day), n = tr.fl & 32 ? 15 : 12, west = line === 'W', at = {};
  if (net.isLadies(tr, day)) for (let i = 1; i <= n; i++) at[i] = 'L';
  else if (ac && n === 12) Object.assign(at, { 1: 'L', 12: 'L', 2: 'S', 11: 'S', 4: 'D', 7: 'D' });
  else if (west && n === 12) Object.assign(at, { 10: 'L', 11: 'L', 3: 'S', 12: 'S' });
  const note = net.isLadies(tr, day) ? 'The whole train is for women.' : ac && n === 12 ? (west ? 'This is the railway’s own layout for Western AC trains.' : 'This is the layout of Western’s AC trains. Central’s may differ, so check the signs.')
    : west && n === 12 ? 'These come from news reports. There are also Divyang, first class and more ladies coaches, but no reliable list of their positions was found. Follow the signs on the platform.'
    : `${line === 'C' ? 'Some Central trains have a senior citizen compartment in coach 6. ' : ''}No reliable list of coach positions was found for this train. Follow the signs on the platform.`;
  return { n, at, note, sure: net.isLadies(tr, day) || (ac && n === 12 && west) };
}
/* Is the train heading away from the city end of its line? Then the last-numbered coach leads. */
export function outbound(net, tr) { const f = tr.pat.full; for (const b of net.lines[tr.line].br) { const i = b.indexOf(f[0]), j = b.indexOf(f[1]); if (i >= 0 && j >= 0) return j > i; } return true; }
/* The whole train from the side, as you see it from the platform: every coach with its doors, its number, and the
   striped panel by the ladies coaches. It slides, and it can be turned round to match the side you stand on. */
const CW = 190; let right = false;                                          // does the train leave to your right?
/* The train itself: pictures of a 3D model (tools/model), one per coach, standing at a platform. The ground in front of
   each coach carries its number and what it is for, the way it is painted at the station. */
function figure(kind, order, at) {
  const n = order.length, W = n * CW, x = i => (right ? n - 1 - i : i) * CW;
  return `<div class="bigtrain${right ? ' flip' : ''}" style="width:${W}px" aria-hidden="true"><div class="cons">${order.map((c, i) => `<img src="img/train/${kind}-${i === 0 ? 'lead' : i === n - 1 ? 'tail' : i % 3 === 1 ? 'mid2' : 'mid'}.webp" alt="" width="242" height="104" style="left:${i * CW - 26}px" decoding="async" draggable="false">`).join('')}</div><i class="edge"></i>
    ${order.map((c, i) => { const k = at[c]; return `<span class="bay${k ? ` ${KIND[k][1]}` : ''}" style="left:${x(i)}px"><b>${c}</b>${k ? `<em>${{ L: 'Ladies', S: 'Senior seats', D: 'Divyang' }[k]}</em>` : ''}</span>`; }).join('')}</div>`;
}
let shown = null;
export function coachHtml(net, tr, day, l) {
  const { n, at, note, sure } = coachPlan(net, tr, day), out = outbound(net, tr), order = Array.from({ length: n }, (_, i) => out ? n - i : i + 1), city = net.stations[net.lines[tr.line].br[0][0]].name, kind = livery(net, tr, day), end = net.stations[tr.pat.stops.at(-1)].name;
  const by = {}; for (const [c, k] of Object.entries(at)) (by[k] ||= []).push(+c); const all = by.L?.length === n; shown = { kind, order, at, end };
  return `<div class="coaches ${kind}${right ? ' flip' : ''}"><div class="turn2" role="group" aria-label="Facing the train, which way will it leave?"><span>It leaves to your</span><button class="chip" data-act="turn" data-k="0" aria-pressed="${!right}">${icon('back')}Left</button><button class="chip" data-act="turn" data-k="1" aria-pressed="${right}">Right${icon('go')}</button></div>
    <div data-fig>${body()}</div><p class="sr">${n} coaches. Coach 1 is at the ${esc(city)} end. ${note}</p><div data-exits></div>
    <ul class="key">${Object.entries(by).map(([k, v]) => `<li><span class="sw ${KIND[k][1]}"></span>${KIND[k][0]}: <b>${all ? 'every coach' : v.sort((a, b) => a - b).join(', ')}</b></li>`).join('')}${sure ? '' : `<li class="muted">${icon('info')}Check the platform signs</li>`}</ul></div>`;
}
function body() {
  const { kind, order, at, end } = shown, f = `Front, to ${esc(end)}`, L = right ? [...order].reverse() : order;
  return `<p class="ends"><span>${right ? 'Back' : `← ${f}`}</span><span>${right ? `${f} →` : 'Back'}</span></p><div class="strip" tabindex="0" role="region" aria-label="The train from the side. Slide to see every coach.">${figure(kind, order, at)}</div>
    <div class="cars" aria-hidden="true">${L.map(c => `<span class="car${at[c] ? ` ${KIND[at[c]][1]}` : ''}" data-c="${c}"><b>${c}</b></span>`).join('')}</div>`;
}
const slide = (el, n, smooth) => { const s = $('.strip', el), L = right ? [...shown.order].reverse() : shown.order, i = L.indexOf(n); if (s && i >= 0) s.scrollTo({ left: (right ? 8 : 26) + i * CW + CW / 2 - s.clientWidth / 2, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' }); };
export function turnCoaches(el, b) { right = b.dataset.k === '1'; el.querySelectorAll('[data-act=turn]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('.coaches', el).classList.toggle('flip', right); $('[data-fig]', el).innerHTML = body(); readyCoaches(el); }
/* Start at the front of the train. A tap on the small train below slides the big one there. */
export function readyCoaches(el) { const s = $('.strip', el), c = $('.cars', el); if (!s) return; if (right) s.scrollLeft = s.scrollWidth; c.onclick = e => { const x = e.target.closest('.car'); if (x) slide(el, +x.dataset.c, true); }; }
/* Bridges and stairs, as front, middle or back of this train. Only where the platform is mapped and is not much
   longer than the train: on a longer one we cannot know where the train stops. */
export function bridges(net, tr, day, k, plan) {
  const s = tr.pat.stops[k], pf = platform(net, tr, day, s), F = tr.pat.full, i = tr.pat.stopAt[k]; if (!plan || !pf) return null; const N = pf.n.split(','), R = platforms(plan).find(r => r.ref && r.ref.split(';').some(x => N.includes(x))), long = tr.fl & 32 ? 315 : 252; if (!R || R.b - R.a < 150 || R.b - R.a > long * 1.32) return null;
  const nm = j => net.stations[F[j]]?.name, sideOf = m => m ? plan.e.findIndex(e => e.includes(m)) : -1, nx = sideOf(nm(i + 1)), pv = sideOf(nm(i - 1)), front = nx >= 0 ? nx : pv >= 0 ? 1 - pv : -1; if (front < 0) return null;
  const at = new Set(); for (const f of plan.b) for (let j = 2; j < f.length; j += 2) { const x = (f[j] + f[j - 2]) / 2, a = Math.min(f[j + 1], f[j - 1]), b = Math.max(f[j + 1], f[j - 1]), dx = Math.abs(f[j] - f[j - 2]); if (b - a < 5 || dx > (b - a) * 1.4 || b < R.t - 1 || a > R.u + 1 || x < R.a - 15 || x > R.b + 15) continue; let q = (x - R.a) / (R.b - R.a); if (front === 1) q = 1 - q; at.add(q < 1 / 3 ? 0 : q < 2 / 3 ? 1 : 2); }
  return at.size ? [...at].sort() : null;
}
/* Under the row of coaches and as long as it is: the part of the train that stops near a bridge is lit. */
export function exitLines(net, tr, day, l, plans) {
  const say = k => { const st = net.stations[tr.pat.stops[k]], b = bridges(net, tr, day, k, plans[st.code]); return b && b.length < 3 ? `<li><span class="exn">${icon('walk')}Bridge at <b>${esc(st.name)}</b></span><span class="ex3" role="img" aria-label="Near the ${b.map(x => ['front', 'middle', 'back'][x]).join(' and the ')} of the train">${[0, 1, 2].map(x => `<i${b.includes(x) ? ' class="on"' : ''}></i>`).join('')}</span></li>` : ''; }, h = say(l.a) + say(l.b);
  return h ? `<ul class="exits">${h}</ul>` : '';
}
/* The same train from the side, small: on cards, buttons and the bottom rail. */
export function sideTrain(kind, n = 3) {
  const [a, b, g] = { silver: ['#e6eef5', '#1f6fb8', '#2b3a55'], pink: ['#fbd6e6', '#b0206a', '#4a2338'], cream: ['#f5ecd6', '#6b3f94', '#2f2a3d'] }[kind], W = n * 36;
  return `<svg viewBox="0 0 ${W} 18" aria-hidden="true">${Array.from({ length: n }, (_, i) => { const x = i * 36, last = i === n - 1; return `<path d="M${x + .8} 14V4.500q0-2 2-2h${last ? kind === 'silver' ? '23q5 0 7 6l1.200 5.500' : '29q2.400 0 2.400 2.600V14' : '30.400q2 0 2 2V14'}Z" fill="${a}" stroke="#17130a" stroke-width="1.200"/><path d="M${x + 1.500} 11.500h${last ? 32 : 33}" stroke="${b}" stroke-width="2"/><path d="M${x + 4} 6.700h${last ? 25 : 28}" stroke="${g}" stroke-width="3.400" ${kind === 'silver' ? '' : 'stroke-dasharray="4 2.200"'}/><circle cx="${x + 8}" cy="15.500" r="2" fill="#17130a"/><circle cx="${x + 27}" cy="15.500" r="2" fill="#17130a"/>`; }).join('')}<path d="M${W - 58} 2.500l4-2.200h6" stroke="#17130a" stroke-width="1.100" fill="none"/></svg>`;
}
