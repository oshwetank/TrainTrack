/* A plan of a station, as the platforms lie on the ground: one bar for each platform, in order across the tracks,
   at its true place along them. Bridges cross the bars; lifts, stairs and counters sit where they are mapped. */
import { esc } from './ui.js';
const ROW = 46, GUT = 58, SIGN = {
  wc: ['Toilets', '<text y="3.600">WC</text>'], water: ['Drinking water', '<path d="M0-5C2.500-1.800 3.600-.2 3.600 1.500a3.600 3.600 0 0 1-7.200 0C-3.600-.2-2.500-1.800 0-5Z"/>'],
  lift: ['Lift', '<path d="M-4-5h8V5h-8ZM-1.700-.800 0-2.800 1.700-.800M-1.700 1.200 0 3.200 1.700 1.200"/>'], ticket: ['Ticket office', '<path d="M-5-3h10v2a1 1 0 0 0 0 2v2H-5V1a1 1 0 0 0 0-2ZM1.500-3v6"/>'], esc: ['Escalator', '<path d="M-5 4h2.500L2.500-4H5M-3.500-1.500v-3m0 0-1.300 1.300M-3.500-4.500l1.300 1.300"/>'] };
const glyph = (k, x = 0, y = 0) => `<g class="pi" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><rect x="-9" y="-9" width="18" height="18" rx="4.500"/>${SIGN[k][1]}</g>`;
/* Two platforms on one island are written "2;3". */
const names = ref => ref ? ref.split(';') : [];
export const has = (plan, n) => !!plan?.p.some(([r]) => names(r).includes(n));

/* The bars from top to bottom. Pieces of one platform are joined; short ones that lie end to end share a row. */
export function rows(plan) {
  const by = new Map(); plan.p.forEach(([ref, f], i) => { const X = f.filter((_, j) => !(j % 2)), Y = f.filter((_, j) => j % 2), b = { ref, a: Math.min(...X), b: Math.max(...X), t: Math.min(...Y), u: Math.max(...Y) }, o = ref && by.get(ref); if (o) { o.a = Math.min(o.a, b.a); o.b = Math.max(o.b, b.b); o.t = Math.min(o.t, b.t); o.u = Math.max(o.u, b.u); } else by.set(ref || `?${i}`, b); });
  return [...by.values()].map(b => ({ ...b, y: (b.t + b.u) / 2 })).sort((p, q) => p.y - q.y);
}
export function planSvg(net, place, plan, on) {
  const R = rows(plan), known = R.some(r => r.ref), g = known ? GUT : 12, W = 400, w = plan.s[0], top = 40, H = top + R.length * ROW + 30, lo = Math.min(...R.map(r => r.a)), hi = Math.max(...R.map(r => r.b)), X = x => g + 4 + Math.max(0, Math.min(1, (x - lo) / (hi - lo || w))) * (W - g - 16), mid = i => top + ROW * (i + .5);
  /* A height on the ground to a height on the plan: from bar to bar. */
  const Y = y => { if (y <= R[0].y) return mid(0) - Math.min(1, (R[0].y - y) / 14) * ROW * .78; for (let i = 1; i < R.length; i++) if (y <= R[i].y) return mid(i - 1) + (y - R[i - 1].y) / (R[i].y - R[i - 1].y || 1) * ROW; return mid(R.length - 1) + Math.min(1, (y - R.at(-1).y) / 14) * ROW * .78; };
  /* Bridges: the parts that run across the tracks, each drawn once. */
  const B = []; for (const f of plan.b) for (let i = 2; i < f.length; i += 2) { const dx = Math.abs(f[i] - f[i - 2]), dy = Math.abs(f[i + 1] - f[i - 1]); if (dy < 5 || dx > dy * 1.4) continue; const x = X((f[i] + f[i - 2]) / 2), a = Y(Math.min(f[i + 1], f[i - 1])), b = Y(Math.max(f[i + 1], f[i - 1])), o = B.find(q => Math.abs(q.x - x) < 17 && a < q.b + 26 && b > q.a - 26); if (o) { o.a = Math.min(o.a, a); o.b = Math.max(o.b, b); } else B.push({ x, a, b }); }
  const over = B.filter(b => b.b - b.a > ROW * .9);
  /* Each sign goes to the bar it stands on, or to the street side above or below them all. */
  const lane = R.map(() => []), side = [[], []], kinds = [...new Set(plan.i.map(i => i[0]))];
  for (const [k, px, py] of plan.i) { let i = 0; R.forEach((r, j) => { if (Math.abs(r.y - py) < Math.abs(R[i].y - py)) i = j; }); const out = py < R[0].t - 6 ? 0 : py > R.at(-1).u + 6 ? 1 : -1, L = out < 0 ? lane[i] : side[out]; if (!L.some(o => o.k === k && Math.abs(o.x - X(px)) < 24)) L.push({ k, x: X(px) }); }
  const place1 = (L, y, a, b) => { L.sort((p, q) => p.x - q.x); L.forEach((o, i) => { o.x = Math.max(o.x, i ? L[i - 1].x + 21 : a + 11); }); for (let i = L.length - 1; i >= 0; i--) L[i].x = Math.min(L[i].x, i === L.length - 1 ? b - 11 : L[i + 1].x - 21); return L.filter(o => o.x > a).map(o => glyph(o.k, o.x, y)).join(''); };
  const bars = R.map((r, i) => {
    const N = names(r.ref), me = on && N.includes(on), a = X(r.a), b = Math.max(a + 30, X(r.b)), y = mid(i), size = N.length > 1 ? 25 : 34;
    return { bar: `<rect class="plat${me ? ' on' : ''}" x="${a.toFixed(1)}" y="${y - 13}" width="${(b - a).toFixed(1)}" height="26" rx="4"/>`, signs: place1(lane[i], y, a, b),
      tag: N.map((n, j) => { const x = 4 + j * 26, h = (GUT - 4) / N.length; return `<a class="pn${n === on ? ' on' : ''}" href="#/p/${place.code}/${encodeURIComponent(n)}" data-pn="${esc(n)}" aria-label="Platform ${esc(n)}"${n === on ? ' aria-current="true"' : ''}><rect class="hit" x="${(j * h).toFixed(1)}" y="${y - ROW / 2}" width="${h.toFixed(1)}" height="${ROW}"/><rect x="${N.length > 1 ? x : 13}" y="${y - 13}" width="${size}" height="26" rx="4"/><text x="${(N.length > 1 ? x : 13) + size / 2}" y="${y + 5.500}"${n.length > 2 ? ' style="font-size:11px"' : ''}>${esc(n)}</text></a>`; }).join('') };
  });
  const rail = place.members.some(m => net.stations[m].lines.some(l => ['W', 'C'].includes(net.lines[l].id))), sides = (plan.n > 45 && plan.n < 135) || (rail && plan.n > 10 && plan.n < 135);
  const tracks = R.slice(1).map((_, i) => { const y = mid(i) + ROW / 2; return `<path class="rails" d="M${g + 4} ${y - 2.500}H${W - 12}M${g + 4} ${y + 2.500}H${W - 12}"/>`; }).join('');
  return `<figure class="splan"><div class="ends"><span>${plan.e[0].length ? `← ${esc(plan.e[0].join(', '))}` : ''}</span><span>${plan.e[1].length ? `${esc(plan.e[1].join(', '))} →` : ''}</span></div><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Plan of ${esc(place.name)} station">
    <rect class="yard" x="${g - 4}" y="${top - 2}" width="${W - g - 0}" height="${R.length * ROW + 4}" rx="6"/>${sides ? `<text class="side" x="${g}" y="22">West side</text><text class="side" x="${g}" y="${H - 6}">East side</text>` : ''}${tracks}${bars.map(b => b.bar).join('')}
    ${over.map(b => { const a = Math.max(28, b.a), z = Math.min(H - 20, b.b); return `<rect class="fob" x="${(b.x - 6).toFixed(1)}" y="${a.toFixed(1)}" width="12" height="${(z - a).toFixed(1)}" rx="2"/>`; }).join('')}${bars.map(b => b.signs).join('')}${place1(side[0], 17, sides ? g + 66 : g, W - 8)}${place1(side[1], H - 11, sides ? g + 66 : g, W - 8)}${bars.map(b => b.tag).join('')}</svg>
    <figcaption><span class="pkey">${over.length ? '<span><i class="fobk"></i>Bridge or subway</span>' : ''}${kinds.map(k => `<span><svg viewBox="-9 -9 18 18" aria-hidden="true">${glyph(k)}</svg>${SIGN[k][0]}</span>`).join('')}</span><span class="small muted">${known ? 'Tap a number to see its trains. ' : 'Platform numbers are not mapped here yet. '}Not to scale. Map: OpenStreetMap contributors.</span></figcaption></figure>`;
}
