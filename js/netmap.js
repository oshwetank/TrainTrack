/* The railway map: every local and metro line, drawn as a line diagram. Not to scale, as on a station wall.
   LAY gives each branch as corner points [x, y, station?]; the stations between two named points are spread evenly. */
import { esc, icon, badge, reduced } from './ui.js';

const W = 1400, H = 1300, OUT = [130, 1230];
const west = o => [[300 + o, 890, 11], [300 + o, 855, 12], [300 + o, 760, 15], [300 + o, 620, 18]];
const LAY = {
  W: [[[300, 1245, 0], [300, 1000, 8], [300, 890, 11], [300, 760, 15], [300, 620, 18], [300, 440, 22], [300, 272, 28], [300, 76, 36]]],
  C: [[[520, 1195, 37], [520, 1000, 44], [520, 938, 46], [520, 915], [679, 756], [679, 750, 49], [679, 580, 54], [679, 566], [712, 533, 55], [936, 309, 62], [1167, 78, 73]],
    [[520, 1195, 37], [520, 1000, 44], [520, 938, 46], [520, 915], [679, 756], [679, 750, 49], [679, 580, 54], [679, 566], [712, 533, 55], [936, 309, 62], [1300, 673, 87]]],
};
/* Harbour, Trans-Harbour and Port share track with others: a side step of 9 keeps every line visible. */
LAY.H = [
  [[529, 1195, 37], [529, 1140, 39], [529, 1132], [612, 1049], [612, 1030, 89], [612, 962, 92], [612, 920], [572, 880, 47], [760, 880, 98], [858, 880, 99], [912, 880, 100], [1190, 1158, 108]],
  [[529, 1195, 37], [529, 1140, 39], [529, 1132], [612, 1049], [612, 1030, 89], [612, 962, 92], [612, 951], [591, 930], [563, 930, 109], [318, 930], [309, 926, 10], ...west(9)],
];
LAY.T = [
  [[712, 533, 55], [860, 681], [860, 694], [860, 812, 115], [860, 819], [912, 871, 100], [858, 871, 99]],
  [[712, 533, 55], [860, 681], [860, 694], [860, 812, 115], [860, 816], [952.7, 908.7, 101], [1196, 1152, 108]],
];
LAY.P = [
  [[981.5, 949.5, 102], [1016, 984, 103], [1016, 1082, 116], [1016, 1250, 123]],
  [[1051, 1019, 104], [1016, 1054], [1016, 1082, 116], [1016, 1250, 123]],
];
LAY.M1 = [[[110, 760, 124], [170, 760, 125], [235, 760, 126], [300, 760, 127], [420, 760, 128], [679, 760, 135]]];
LAY.M2A = [[[420, 432, 136], [186, 432], [170, 448], [170, 462, 137], [170, 748, 152]]];
LAY.M7 = [[[420, 340, 153], [420, 440, 156], [420, 748, 169]]];
LAY.M3 = [[[531, 600, 170], [531, 690, 172], [531, 760, 173], [531, 822, 175], [531, 834], [455, 910], [455, 916, 179], [455, 930], [439, 946], [420, 946, 180], [215, 946], [200, 961], [200, 976, 181], [200, 1168, 189], [200, 1184], [215, 1199], [240, 1199, 190], [420, 1199, 191], [494, 1199], [507, 1212, 192], [507, 1240], [493, 1254], [400, 1254, 193], [300, 1254, 194], [245, 1254, 195], [160, 1254, 196]]];
LAY.M2B = [[[766, 914, 197], [690, 914, 202]]];
LAY.NM1 = [[[1070, 1000, 203], [1300, 770, 213]]];

/* Where a name sits: r right, l left, u slanting up, d slanting down, b below. */
const SIDE = {}, side = (s, a, b = a) => { for (let i = a; i <= b; i++) SIDE[i] = s; };
side('r', 0, 213); side('l', 10); side('n', 15); side('l', 40, 47); side('l', 61, 62); side('u', 95, 98); side('b', 99); side('c', 100); side('l', 103); side('b', 109); side('l', 116, 123); side('d', 124, 130); side('e', 131); side('v', 132, 134); side('l', 137, 152); side('l', 177, 179); side('b', 180); side('l', 181, 189); side('b', 190, 191); side('b', 193); side('b', 195, 196); side('w', 197, 202); side('w', 128, 130);
/* Shown at every size. The rest appear as you come closer. */
const BIG = new Set([0, 8, 11, 15, 21, 26, 28, 32, 36, 37, 47, 49, 55, 60, 62, 73, 82, 87, 92, 99, 102, 108, 123]);
/* One place, two stations: the second name is not written again. */
const TWIN = new Set([127, 135, 136, 173, 192, 194, 198, 202]);
/* The sea, the harbour and Thane creek: one coast, drawn at the same angles as the lines. */
const SEA = 'M-2500 -1500H170V110L130 150V380L44 466V720L64 740V1190L84 1210V1276L124 1316H520L604 1232V1176L706 1074V1046L806 946V618L822 602L838 618V952L968 1082V1310L1000 1342V2900H-2500Z';

/* Another city: the stations stand where they really are, with the crowded middle opened up, and each name takes the side with most room. */
function auto(net) {
  const U = net.stations.filter(s => s.lines.length), mid = k => U.map(s => s[k]).sort((a, b) => a - b)[U.length >> 1], la = mid('lat'), lo = mid('lon'), c = Math.cos(la * Math.PI / 180);
  const P = new Map(U.map(s => { const x = (s.lon - lo) * c, y = la - s.lat, r = Math.hypot(x, y) || 1e-9, f = r ** .74 / r; return [s.i, [x * f, y * f]]; })), gaps = net.lines.flatMap(l => l.br[0].slice(1).map((s, i) => { const a = P.get(s), b = P.get(l.br[0][i]); return Math.hypot(a[0] - b[0], a[1] - b[1]); })).sort((a, b) => a - b);
  const V = [...P.values()], k = 44 / gaps[gaps.length >> 1], x0 = Math.min(...V.map(p => p[0])), y0 = Math.min(...V.map(p => p[1])), at = i => { const p = P.get(i); return [(p[0] - x0) * k + 150, (p[1] - y0) * k + 110]; };
  const W = (Math.max(...V.map(p => p[0])) - x0) * k + 330, H = (Math.max(...V.map(p => p[1])) - y0) * k + 220, B = net.lines.flatMap(l => l.br.map((ids, q) => ({ line: l, k: q, pts: ids.map(s => { const [x, y] = at(s); return { s, x, y }; }) })));
  const big = new Set(), side = {}, room = new Map(), put = (x, y, w) => { const q = `${Math.round(x / 11)},${Math.round(y / 11)}`; room.set(q, (room.get(q) || 0) + w); }, twin = new Set();
  B.forEach(b => { big.add(b.pts[0].s); big.add(b.pts.at(-1).s); b.pts.forEach((p, i) => { put(p.x, p.y, 3); const o = b.pts[i - 1]; if (o) for (let t = .1; t < 1; t += .1) put(o.x + (p.x - o.x) * t, o.y + (p.y - o.y) * t, 1); }); });
  net.city.pop.forEach(q => big.add(net.place(q).i)); net.places.forEach(p => p.members.slice(1).forEach(m => { twin.add(m); if (big.has(m)) big.add(p.i); }));
  const way = { r: [1, 0], l: [-1, 0], u: [.77, -.64], d: [.77, .64], v: [.39, -.92], w: [.41, .91] }, order = [...U].sort((a, b) => big.has(b.i) - big.has(a.i));
  for (const s of order) { const [x, y] = at(s.i), n = s.name.replace(/ \(.*\)/, '').length * (big.has(s.i) ? 8.4 : 6.4); let best = null; for (const d in way) { const [a, b] = way[d], q = []; for (let t = 14; t < 16 + n; t += 8) q.push([x + a * t, y + b * t]); const v = q.reduce((m, [i, j]) => m + (room.get(`${Math.round(i / 11)},${Math.round(j / 11)}`) || 0), 'rl'.includes(d) ? 0 : 2.5); if (!best || v < best.v) best = { v, d, q }; } side[s.i] = best.d; if (!twin.has(s.i)) best.q.forEach(([i, j]) => { put(i, j, 3); put(i, j - 7, 2); put(i, j + 7, 2); }); }
  return { B, W, H, OUT: [90, W - 90], side, big, twin };
}
/* The stations a first look should show. */
export const area = (net, small) => net.city?.code ? net.city.pop.slice(0, small ? 5 : 8).map(c => net.place(c).i) : small ? [0, 21, 49, 99] : [0, 28, 137, 60, 108];
/* Every branch as a list of points, some of them stations. */
function lay(net) {
  return net.lines.filter(l => LAY[l.id]).flatMap(l => l.br.map((ids, k) => {
    const P = LAY[l.id][k], out = []; let from = null, run = [];
    const spread = (a, b, pts) => {   // stations strictly between a and b, along the corners in pts
      const i = ids.indexOf(a), j = ids.indexOf(b), n = Math.abs(j - i), L = [0]; for (let q = 1; q < pts.length; q++) L.push(L[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]));
      const all = pts.slice(1, -1).map((p, q) => ({ x: p[0], y: p[1], at: L[q + 1] }));
      for (let m = 1; m < n; m++) { const at = L.at(-1) * m / n; let q = 1; while (q < L.length - 1 && L[q] < at) q++; const f = (at - L[q - 1]) / (L[q] - L[q - 1]); all.push({ s: ids[i + m * Math.sign(j - i)], x: pts[q - 1][0] + (pts[q][0] - pts[q - 1][0]) * f, y: pts[q - 1][1] + (pts[q][1] - pts[q - 1][1]) * f, at }); }
      return all.sort((x, y) => x.at - y.at);
    };
    for (const p of P) { run.push(p); if (p[2] === undefined) continue; if (from !== null) out.push(...spread(from, p[2], run)); out.push({ s: p[2], x: p[0], y: p[1] }); from = p[2]; run = [p]; }
    return { line: l, k, pts: out };
  }));
}
/* A line through the points, with its corners rounded. */
function draw(P, r = 14) {
  let d = `M${P[0].x} ${P[0].y}`; for (let i = 1; i < P.length; i++) {
    const p = P[i], n = P[i + 1], o = P[i - 1]; if (!n || p.s !== undefined) { d += `L${p.x.toFixed(1)} ${p.y.toFixed(1)}`; continue; }
    const a = Math.hypot(p.x - o.x, p.y - o.y) || 1, b = Math.hypot(n.x - p.x, n.y - p.y) || 1, c = Math.min(r, a / 2, b / 2); d += `L${(p.x - (p.x - o.x) / a * c).toFixed(1)} ${(p.y - (p.y - o.y) / a * c).toFixed(1)}Q${p.x} ${p.y} ${(p.x + (n.x - p.x) / b * c).toFixed(1)} ${(p.y + (n.y - p.y) / b * c).toFixed(1)}`;
  } return d;
}
/* The part of a line between two stations. */
function part(B, line, a, b) { for (const q of B) { if (q.line.i !== line) continue; const i = q.pts.findIndex(p => p.s === a), j = q.pts.findIndex(p => p.s === b); if (i >= 0 && j >= 0) return q.pts.slice(Math.min(i, j), Math.max(i, j) + 1); } return null; }

let made; export function shape(net) {
  if (made) return made; const own = net.city?.code ? auto(net) : { B: lay(net), W, H, OUT, side: SIDE, big: BIG, twin: TWIN, sea: SEA }, { B } = own, at = new Map();
  B.forEach(b => b.pts.forEach(p => { if (p.s === undefined) return; const o = at.get(p.s) || at.set(p.s, []).get(p.s); if (!o.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 2)) o.push({ x: p.x, y: p.y }); }));
  const S = [...at].map(([s, P]) => { const xs = P.map(p => p.x), ys = P.map(p => p.y), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2; let far = [P[0], P[0]], d = 0; P.forEach(p => P.forEach(q => { const h = Math.hypot(p.x - q.x, p.y - q.y); if (h > d) { d = h; far = [p, q]; } })); return { s, x, y, far, wide: Math.max(...xs) - x, st: net.stations[s] }; });
  return made = { ...own, S, by: new Map(S.map(o => [o.s, o])) };
}
export function mapSvg(net) {
  const { B, S, by, side: SIDE, big: BIG, twin: TWIN, sea } = shape(net), rail = l => l.mode === 'rail';
  const label = o => {
    if (TWIN.has(o.s)) return ''; const g = 11 + o.wide + (o.far[0].y !== o.far[1].y ? 4 : 0), big = BIG.has(o.s), n = o.st.name.replace(/ \(.*\)/, '').replace('Western Express Highway', 'W. E. Highway').replace('Guru Tegh Bahadur Nagar', 'GTB Nagar').replace('Jagannath Shankar Sheth', 'J. Shankar Sheth');
    const [x, y, a, t] = { r: [o.x + g, o.y, 'start', 0], l: [o.x - g, o.y, 'end', 0], u: [o.x + 5, o.y - 10, 'start', -40], d: [o.x + 4, o.y + 11, 'start', 40], b: [o.x, o.y + 21, 'middle', 0], n: [o.x + g, o.y - 13, 'start', 0], e: [o.x + 11, o.y + 15, 'start', 0], v: [o.x + 4, o.y - 10, 'start', -67], c: [o.x - 9, o.y + 24, 'middle', 0], w: [o.x + 3, o.y + 11, 'start', 66] }[SIDE[o.s]];
    const sd = SIDE[o.s] === 'l' ? ' l' : 'bc'.includes(SIDE[o.s]) ? ' b' : ''; return `<g class="ml${sd}${big ? ' big' : ''}${o.st.lines.some(l => rail(net.lines[l])) ? '' : ' met'}" data-s="${o.s}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})${t ? ` rotate(${t})` : ''}"><text text-anchor="${a}" dy=".34em">${esc(n)}</text></g>`;
  };
  const walks = net.stations.flatMap((st, a) => (net.walks[a] || []).filter(([b, m]) => a < b && m <= 8 && by.has(a) && by.has(b)).map(([b]) => [by.get(a), by.get(b)])).filter(([p, q]) => Math.hypot(p.x - q.x, p.y - q.y) > 4);
  return `<svg class="nsvg" role="img" aria-label="Map of the lines of ${esc(net.city?.name || 'Mumbai')}. The same stations are listed under Stations."><g class="world">${sea ? `<path class="water" d="${sea}"/><text class="wname" transform="translate(18 600) rotate(-90)">Arabian Sea</text><text class="wname" x="800" y="1190">Harbour</text>` : ''}
    <g class="walks">${walks.map(([p, q]) => `<path d="M${p.x} ${p.y}L${q.x} ${q.y}"/>`).join('')}</g>
    <g class="lines">${[...B].sort((a, b) => rail(b.line) - rail(a.line)).map(b => `<path class="ln ${b.line.mode}" data-l="${b.line.i}" style="--c:${b.line.color}" d="${draw(b.pts)}"/>`).join('')}</g><g class="over"></g>
    <g class="dots">${S.map(o => { const n = new Set(o.st.lines.map(l => sea ? l : net.lines[l].color)).size, met = !o.st.lines.some(l => rail(net.lines[l])); return `<g class="ms${n > 1 || BIG.has(o.s) ? ' x' : ''}${met ? ' met' : ''}" data-s="${o.s}" style="--c:${net.lines[o.st.lines[0]].color}"><path class="o" d="M${o.far[0].x.toFixed(1)} ${o.far[0].y.toFixed(1)}L${(o.far[1].x + .01).toFixed(2)} ${o.far[1].y.toFixed(1)}"/><path class="n" d="M${o.far[0].x.toFixed(1)} ${o.far[0].y.toFixed(1)}L${(o.far[1].x + .01).toFixed(2)} ${o.far[1].y.toFixed(1)}"/></g>`; }).join('')}</g><g class="pins"></g><g class="names">${S.map(label).join('')}</g></g></svg>`;
}

/* Puts the map in a box and lets a finger or a mouse move it. `pick(place)` is called when a station is chosen.
   `page`: the map is the whole screen, so the wheel always zooms. */
export function railMap(box, net, { pick, page = false, legend = true } = {}) {
  box.classList.add('nmap'); const own = net.city?.code, lines = net.lines.filter(l => own ? l.mode !== 'ferry' : LAY[l.id]);
  box.innerHTML = `${legend ? `<div class="mkey" role="group" aria-label="Show one line">${lines.map(l => `<button data-l="${l.i}" aria-pressed="false" style="--c:${l.color}"><i${l.mode === 'metro' ? ' class="thin"' : ''}></i>${esc(own ? l.name : l.name.replace(' Metro', ''))}</button>`).join('')}</div>` : ''}<div class="mview">${mapSvg(net)}<div class="mzoom"><button data-z="1" aria-label="Zoom in">+</button><button data-z="-1" aria-label="Zoom out">−</button><button data-z="0" aria-label="Show the whole map">${icon('fit')}</button></div><div class="mcard" hidden></div></div>`; const view = box.querySelector('.mview');
  const svg = box.querySelector('svg'), G = svg.querySelector('.world'), over = svg.querySelector('.over'), pins = svg.querySelector('.pins'), card = box.querySelector('.mcard'), { B, S, by, W, H, OUT } = shape(net); let k = 1, x = 0, y = 0, w = 0, h = 0, raf = 0, ease = 0, live = page, goal = null, only = null, was = 0;
  const lo = () => Math.min(w / W, h / H) * .92, hi = 2.6;
  const put = () => { raf = 0; G.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${k.toFixed(4)})`); if (Math.abs(was - k) > .001) { was = k; svg.style.setProperty('--k', (1 / k).toFixed(4)); svg.classList.toggle('near', k >= .72); svg.classList.toggle('far', k < .5); } };
  const keep = () => { k = Math.max(lo(), Math.min(hi, k)); const mx = w * .4, my = h * .4; x = Math.min(w - mx, Math.max(mx - W * k, x)); y = Math.min(h - my, Math.max(my - H * k, y)); raf ||= requestAnimationFrame(put); };
  const zoom = (f, px = w / 2, py = h / 2) => { const n = Math.max(lo(), Math.min(hi, k * f)); x = px - (px - x) * n / k; y = py - (py - y) * n / k; k = n; keep(); };
  function fly(nk, nx, ny) { cancelAnimationFrame(ease); if (reduced() || !was) { k = nk; x = nx; y = ny; keep(); return; } const a = [k, x, y], t0 = performance.now(); const go = t => { const p = Math.min(1, (t - t0) / 420), e = 1 - (1 - p) ** 3; k = a[0] + (nk - a[0]) * e; x = a[1] + (nx - a[1]) * e; y = a[2] + (ny - a[2]) * e; put(); if (p < 1) ease = requestAnimationFrame(go); }; ease = requestAnimationFrame(go); }
  /* Bring these stations into view, with room for their names. */
  function show(ids, most = 1.25) { goal = [ids, most]; if (!w) return; const P = ids ? ids.map(i => by.get(i)).filter(Boolean) : null; const a = P?.length ? [Math.min(...P.map(p => p.x)) - 60, Math.min(...P.map(p => p.y)) - 50, Math.max(...P.map(p => p.x)) + 130, Math.max(...P.map(p => p.y)) + 50] : [OUT[0] - 60, 30, W - 10, H - 10], n = Math.min(most, w / (a[2] - a[0]), h / (a[3] - a[1])); fly(n, w / 2 - (a[0] + a[2]) / 2 * n, h / 2 - (a[1] + a[3]) / 2 * n); }
  const fresh = new ResizeObserver(() => { const f = !w; w = view.clientWidth; h = view.clientHeight; if (f || goal) { was = f ? 0 : was; show(...(goal || [null])); } else keep(); }); fresh.observe(view);
  const spot = e => { const r = svg.getBoundingClientRect(), z = r.width / (w || 1); return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; };
  const held = new Map(); let moved = 0;
  svg.addEventListener('pointerdown', e => { if (e.button) return; held.set(e.pointerId, spot(e)); if (held.size === 1) moved = 0; live = true; cancelAnimationFrame(ease); });
  svg.addEventListener('pointermove', e => {
    const o = held.get(e.pointerId); if (!o) return; const p = spot(e), d = Math.hypot(p[0] - o[0], p[1] - o[1]); if (held.size === 1) { moved += d; if (moved > 5) { if (!svg.hasPointerCapture(e.pointerId)) svg.setPointerCapture(e.pointerId); goal = null; svg.classList.add('drag'); x += p[0] - o[0]; y += p[1] - o[1]; keep(); held.set(e.pointerId, p); } return; }
    const q = [...held].find(([i]) => i !== e.pointerId)[1], was2 = Math.hypot(o[0] - q[0], o[1] - q[1]), is = Math.hypot(p[0] - q[0], p[1] - q[1]); moved = 99; goal = null; if (was2 > 1) { x += (p[0] - o[0]) / 2; y += (p[1] - o[1]) / 2; zoom(is / was2, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } held.set(e.pointerId, p);
  });
  const up = e => { held.delete(e.pointerId); if (!held.size) svg.classList.remove('drag'); }; svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up); if (!page) box.addEventListener('pointerleave', () => { live = false; });
  svg.addEventListener('wheel', e => { if (!live && !e.ctrlKey) return; e.preventDefault(); goal = null; cancelAnimationFrame(ease); zoom(Math.exp(-Math.max(-80, Math.min(80, e.deltaY)) * .0028), ...spot(e)); }, { passive: false });
  svg.addEventListener('click', e => {
    if (moved > 5) return; let s = e.target.closest?.('.ml')?.dataset.s; if (s === undefined) { const [px, py] = spot(e), n = S.map(o => [Math.hypot(o.x * k + x - px, o.y * k + y - py), o.s]).sort((a, b) => a[0] - b[0])[0]; if (n[0] < 26) s = n[1]; } if (s === undefined) { close(); return; } open(+s);
  });
  box.querySelector('.mzoom').onclick = e => { const z = e.target.closest('button')?.dataset.z; if (z === undefined) return; if (z === '0') { line(null); show(null); return; } goal = null; const n = Math.max(lo(), Math.min(hi, k * (z > 0 ? 1.5 : 1 / 1.5))); fly(n, w / 2 - (w / 2 - x) * n / k, h / 2 - (h / 2 - y) * n / k); };
  box.querySelector('.mkey')?.addEventListener('click', e => { const b = e.target.closest('button'); if (b) line(only === +b.dataset.l ? null : +b.dataset.l); });
  function close() { card.hidden = true; pins.querySelector('.me')?.remove(); }
  function open(s) {
    const st = net.stations[s], p = st.place, o = by.get(s); close(); pins.insertAdjacentHTML('beforeend', `<circle class="me" cx="${o.x}" cy="${o.y}" r="1"/>`);
    card.innerHTML = `<div class="mhead"><span><b>${esc(p.name)}</b>${p.mr ? `<span class="mr" lang="mr">${esc(p.mr)}</span>` : ''}</span><button class="icon" data-x aria-label="Close">${icon('x')}</button></div><span class="badges">${p.lines.map(l => badge(net.lines[l])).join('')}</span><div class="macts"><button class="btn" data-as="from">From here</button><button class="btn" data-as="to">To here</button><a class="btn main" href="#/s/${p.code}">Trains</a></div>`; card.hidden = false;
    card.onclick = e => { if (e.target.closest('[data-x]')) close(); const b = e.target.closest('[data-as]'); if (b) { close(); pick?.(p, b.dataset.as); } };
  }
  function state() { svg.classList.toggle('dim', !!over.childNodes.length); box.querySelectorAll('.mkey button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.l === only))); }
  const lit = ids => svg.querySelectorAll('.ms, .ml').forEach(n => n.classList.toggle('lit', ids.has(+n.dataset.s)));
  /* Show one line alone, or all of them again. */
  function line(i, move = true) { only = i; close(); pins.replaceChildren(); svg.querySelectorAll('.ml.end').forEach(n => n.classList.remove('end')); const L = B.filter(b => b.line.i === i), ids = new Set(L.flatMap(b => b.pts.map(p => p.s)).filter(s => s !== undefined)); over.innerHTML = L.map(b => `<path class="ln ${b.line.mode}" style="--c:${b.line.color}" d="${draw(b.pts)}"/>`).join(''); lit(ids); state(); if (move) show(i === null ? null : [...ids]); }
  /* Show a trip: [{ line, from, to }]. */
  function trip(R, move = true) {
    only = null; close(); const parts = (R || []).map(r => [r, part(B, r.line, r.from, r.to)]).filter(q => q[1]), ids = new Set(parts.flatMap(q => q[1].map(p => p.s)).filter(s => s !== undefined)); over.innerHTML = parts.map(([r, P]) => `<path class="ln ${net.lines[r.line].mode}" style="--c:${net.lines[r.line].color}" d="${draw(P)}"/>`).join(''); lit(ids);
    svg.querySelectorAll('.ml').forEach(n => n.classList.toggle('end', !!parts.length && [R[0].from, R.at(-1).to].includes(+n.dataset.s))); const a = parts.length && by.get(R[0].from), z = parts.length && by.get(R.at(-1).to); pins.innerHTML = a && z ? [[a, 'a'], [z, 'z']].map(([o, c]) => `<circle class="end ${c}" cx="${o.x}" cy="${o.y}" r="1"/>`).join('') : ''; state(); if (move) show(ids.size ? [...ids] : null, 1.1);
  }
  return { line, trip, show, open, stop: () => fresh.disconnect() };
}
/* The rides of the next journey between two places, as the map wants them. */
export function ridesOf(net, f, t, now) { const l = net.departures(f.members, now, now + 1440, t.members)[0]; if (l) return [{ line: l.tr.line, from: l.from, to: l.to }]; const j = net.plan(f, t, now, 1)[0]; return j ? j.rides.map(r => ({ line: r.line ?? r.tr?.line, from: r.from, to: r.to })) : []; }
