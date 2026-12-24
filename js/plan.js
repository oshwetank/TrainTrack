/* A plan of a station: platforms, footbridges, lifts and ticket offices as mapped on the ground.
   Drawn wider than life across the tracks, so that a thumb can hit a platform. */
import { esc } from './ui.js';
const W = 360, SIGN = { wc: ['WC', 'Toilets'], water: ['W', 'Drinking water'], lift: ['L', 'Lift'], ticket: ['T', 'Ticket office'], esc: ['E', 'Escalator'] };
/* Two platforms on one island are written "2;3". */
const names = ref => ref ? ref.split(';') : [];
export const has = (plan, n) => !!plan?.p.some(([r]) => names(r).includes(n));
export function planSvg(net, place, plan, on) {
  const [w, h] = plan.s, rows = plan.p.length, H = Math.round(Math.max(150, Math.min(390, rows * 32 + 70))), X = x => +(x / w * (W - 16) + 8).toFixed(1), Y = y => +(y / h * (H - 52) + 26).toFixed(1);
  const pts = f => { let s = ''; for (let i = 0; i < f.length; i += 2) s += `${X(f[i])},${Y(f[i + 1])} `; return s; }, used = [];
  const body = plan.p.map(([ref, f]) => {
    const xs = f.filter((_, i) => !(i % 2)).map(X), ys = f.filter((_, i) => i % 2).map(Y), a = Math.min(...xs), b = Math.max(...xs), N = names(ref), me = on && N.includes(on), lw = N.length * 24;
    let y0 = Math.min(...ys), y1 = Math.max(...ys); if (y1 - y0 < 9) { const m = (y0 + y1) / 2; y0 = m - 4.5; y1 = m + 4.5; }
    // where the platform bends its middle is not the middle of the box: measure it at the label
    const mid = x => { const near = f.reduce((o, _, i) => i % 2 ? o : (o.push([Math.abs(X(f[i]) - x), Y(f[i + 1])]), o), []).sort((p, q) => p[0] - q[0]).slice(0, 4).map(p => p[1]); return (Math.min(...near) + Math.max(...near)) / 2; };
    const free = (x, y, w2) => !used.some(([p, q, r]) => Math.abs(p - x) < (r + w2) / 2 + 2 && Math.abs(q - y) < 22); let spot = null;
    for (let k = 0; k < 41 && !spot; k++) { const t = .5 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .024, x = Math.max(Math.min(a + lw / 2, (a + b) / 2), Math.min(Math.max(b - lw / 2, (a + b) / 2), a + (b - a) * t)), y = mid(x); if (free(x, y, lw)) spot = [x, y, x, y]; }
    // no room on the platform itself: put the number beside it, with a line back to it
    if (!spot) { const x0 = (a + b) / 2, y0 = mid(x0); for (let r = 24; r < 170 && !spot; r += 8) for (let g = 0; g < 16 && !spot; g++) { const x = x0 + Math.cos(g * Math.PI / 8) * r, y = y0 + Math.sin(g * Math.PI / 8) * r; if (x > lw / 2 + 2 && x < W - lw / 2 - 2 && y > 32 && y < H - 30 && free(x, y, lw)) spot = [x, y, x0, y0]; } }
    spot ||= [(a + b) / 2, mid((a + b) / 2), 0, 0]; if (N.length) used.push([spot[0], spot[1], lw]);
    return { shape: `<polygon class="plat${me ? ' on' : ''}" points="${pts(f)}"/>`, lead: N.length && spot[2] && (spot[0] !== spot[2] || spot[1] !== spot[3]) ? `<path class="lead" d="M${spot.map(v => v.toFixed(1)).join(' ')}"/>` : '', label: N.map((n, i) => { const x = spot[0] + (i - (N.length - 1) / 2) * 24; return `<a class="pn${n === on ? ' on' : ''}" href="#/p/${place.code}/${encodeURIComponent(n)}" data-pn="${esc(n)}" aria-label="Platform ${esc(n)}"${n === on ? ' aria-current="true"' : ''}><rect class="hit" x="${x - 14}" y="${spot[1] - 14}" width="28" height="28"/><rect x="${x - 11}" y="${spot[1] - 10}" width="22" height="20" rx="3"/><text x="${x}" y="${spot[1] + 4.500}"${n.length > 2 ? ' style="font-size:9.5px"' : ''}>${esc(n)}</text></a>`; }).join('') };
  });
  const rail = place.members.some(m => net.stations[m].lines.some(l => ['W', 'C'].includes(net.lines[l].id))), sides = (plan.n > 45 && plan.n < 135) || (rail && plan.n > 10 && plan.n < 135), kinds = [...new Set(plan.i.map(i => i[0]))];
  const signs = []; for (const [k, px, py] of plan.i) { let x = X(px), y = Y(py); for (let n = 0; n < 26; n++) { const dx = n ? Math.cos(n * 2.4) * n * 2.2 : 0, dy = n ? Math.sin(n * 2.4) * n * 2.2 : 0, u = X(px) + dx, v = Y(py) + dy; if (u > 7 && u < W - 7 && v > 20 && v < H - 20 && !used.some(([p, q, r]) => Math.abs(p - u) < r / 2 + 7 && Math.abs(q - v) < 17.5) && !signs.some(o => Math.hypot(o[1] - u, o[2] - v) < (k === 'wc' || o[0] === 'wc' ? 15 : 13.5))) { x = u; y = v; signs.push([k, x, y]); break; } } }
  const known = plan.p.some(p => p[0]);
  return `<figure class="splan"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Plan of ${esc(place.name)} station">${sides ? `<text class="side" x="${W / 2}" y="13">West side</text><text class="side" x="${W / 2}" y="${H - 5}">East side</text>` : ''}
    ${body.map(b => b.shape).join('')}${plan.b.map(b => `<polyline class="fob" points="${pts(b)}"/><polyline class="fob in" points="${pts(b)}"/>`).join('')}${signs.map(([k, x, y]) => `<g class="pi"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6.500"/><text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}">${SIGN[k][0]}</text></g>`).join('')}${body.map(b => b.lead).join('')}${body.map(b => b.label).join('')}</svg>
    <figcaption><span class="ends"><span>${plan.e[0].length ? `← ${esc(plan.e[0].join(', '))}` : ''}</span><span>${plan.e[1].length ? `${esc(plan.e[1].join(', '))} →` : ''}</span></span>
    <span class="pkey">${plan.b.length ? '<span><i class="fobk"></i>Bridge or subway</span>' : ''}${kinds.map(k => `<span><i>${SIGN[k][0]}</i>${SIGN[k][1]}</span>`).join('')}</span><span class="small muted">${known ? 'Tap a number to see its trains. ' : 'Platform numbers are not mapped here yet. '}Not to scale. Map: OpenStreetMap contributors.</span></figcaption></figure>`;
}
