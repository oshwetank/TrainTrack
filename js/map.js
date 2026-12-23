/* The city map: coastline, every track, every train. Drawn on canvas from our own
   14 KB of shapes, so it needs no map service, no key and no connection. */
import { store } from './store.js';
import { reduced, onColor } from './ui.js';
const KX = Math.cos(19.1 * Math.PI / 180);
const px = (lat, lon) => [(lon - 72.9) * KX * 1000, (19.1 - lat) * 1000];

export class CityMap {
  constructor(canvas, net, now, opt = {}) {
    Object.assign(this, { c: canvas, g: canvas.getContext('2d'), net, now, opt, lines: null, picked: null, route: opt.route || null, last: 0, seen: true });
    this.sea = this.#sea(); this.base = document.createElement('canvas'); this.names = document.createElement('canvas'); this.size();
    this.ro = new ResizeObserver(() => { this.size(); if (!this.moved) this.fit(this.bounds, true); this.dirty = true; this.draw(); }); this.ro.observe(canvas);
    this.io = new IntersectionObserver(e => { this.seen = e[0].isIntersecting; }); this.io.observe(canvas);
    if (opt.interactive) this.#input();
    const loop = t => { this.raf = requestAnimationFrame(loop); if (this.glide) this.#step(); if (!this.seen || document.hidden || (!this.fast && !this.glide && !this.dirty && t - this.last < (reduced() ? 1000 : 90))) return; this.last = t; this.draw(); };
    this.raf = requestAnimationFrame(loop); document.fonts?.ready.then(() => { this.dirty = true; });
  }
  stop() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); }
  size() { const r = this.c.getBoundingClientRect(); this.w = r.width || 360; this.h = r.height || 270; this.d = Math.min(2.5, devicePixelRatio || 1); for (const c of [this.c, this.base, this.names]) { c.width = this.w * this.d; c.height = this.h * this.d; } this.dirty = true; }
  #sea() { const c = this.net.coast, main = [...c[0], ...c[1]].map(p => px(...p)); return { main: [...main, [-900, 1000], [-900, -1400]], isles: c.slice(2).map(i => i.map(p => px(...p))) }; }
  color(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
  /* Fit to stations; null means the busy part of the network. */
  fit(ids, now) {
    this.bounds = ids; const st = (ids || this.net.stations.filter(s => s.lat < 19.47 && s.lat > 18.93 && s.lon < 73.15).map(s => s.i)).map(i => px(this.net.stations[i].lat, this.net.stations[i].lon));
    const x = st.map(p => p[0]), y = st.map(p => p[1]), a = Math.min(...x), b = Math.max(...x), t = Math.min(...y), m = Math.max(...y), pad = this.opt.pad || [40, 40, 40, 40];
    const z = Math.min(6, (this.w - pad[1] - pad[3]) / (b - a || 1), (this.h - pad[0] - pad[2]) / (m - t || 1));
    this.#to({ z, x: (a + b) / 2 - (pad[3] - pad[1]) / 2 / z, y: (t + m) / 2 - (pad[0] - pad[2]) / 2 / z }, now);
  }
  #to(v, now) { if (now || reduced() || !this.v) { this.v = v; this.glide = null; } else this.glide = { a: { ...this.v }, b: v, t: performance.now() }; this.dirty = true; }
  #step() { const k = Math.min(1, (performance.now() - this.glide.t) / 380), e = 1 - (1 - k) ** 4, { a, b } = this.glide; this.v = { z: a.z * (b.z / a.z) ** e, x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e }; this.dirty = true; if (k === 1) this.glide = null; }
  zoom(f, cx = this.w / 2, cy = this.h / 2, now) { const v = this.v, z = Math.max(.5, Math.min(26, v.z * f)), wx = v.x + (cx - this.w / 2) / v.z, wy = v.y + (cy - this.h / 2) / v.z; this.moved = true; this.#to({ z, x: wx - (cx - this.w / 2) / z, y: wy - (cy - this.h / 2) / z }, now); }
  centre(lat, lon, z) { const [x, y] = px(lat, lon); this.moved = true; this.#to({ x, y, z: z || this.v.z }); }
  S(p) { return [(p[0] - this.v.x) * this.v.z + this.w / 2, (p[1] - this.v.y) * this.v.z + this.h / 2]; }
  at(lat, lon) { return this.S(px(lat, lon)); }
  on(l) { return !this.lines || this.lines.includes(l); }
  #paint() {
    let g = this.base.getContext('2d'); const { net, w, h } = this, C = { land: this.color('--land'), sea: this.color('--sea'), ink: this.color('--ink'), surf: this.color('--surface'), rail: this.color('--map-rail'), board: '#ffd21f' };
    g.setTransform(this.d, 0, 0, this.d, 0, 0); g.fillStyle = C.land; g.fillRect(0, 0, w, h);
    const poly = p => { g.beginPath(); p.forEach((q, i) => { const s = this.S(q); i ? g.lineTo(...s) : g.moveTo(...s); }); };
    g.fillStyle = C.sea; poly(this.sea.main); g.closePath(); g.fill(); g.fillStyle = C.land; this.sea.isles.forEach(i => { poly(i); g.fill(); });
    g.lineJoin = g.lineCap = 'round'; const z = this.v.z, thick = Math.max(2, Math.min(7, 2.2 + z * .5));
    const stroke = (ids, col, lw, dash = []) => { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash); g.beginPath(); for (let i = 0; i < ids.length - 1; i++) net.shape(ids[i], ids[i + 1]).pts.forEach((p, j) => { const s = this.at(...p); i || j ? g.lineTo(...s) : g.moveTo(...s); }); g.stroke(); g.setLineDash([]); };
    for (const l of net.lines) { const on = this.on(l.i) && !this.route; for (const b of l.br) stroke(b, on ? l.color : C.rail, l.freq ? thick * .62 : l.id === 'H' ? thick * .8 : thick, l.freq ? [thick * 1.6, thick * .9] : []); }
    if (this.route) for (const r of this.route) { stroke(r.ids, C.surf, thick + 6); stroke(r.ids, r.color, thick + 2); }
    // stations, then names where there is room (big and route stations first)
    const boxes = [], mine = new Set(this.route?.flatMap(r => r.ends)), onRoute = new Set(this.route?.flatMap(r => r.ids));
    const rank = p => (p.members.some(m => mine.has(m)) ? 100 : p.members.some(m => onRoute.has(m)) ? 40 : 0) + p.lines.length * 4 + (BIG.has(p.code) ? 12 : 0) + (p.rail ? 3 : 0);
    const list = net.places.filter(p => p.lines.some(l => this.on(l))).map(p => ({ p, s: this.at(p.lat, p.lon), r: rank(p) })).filter(o => o.s[0] > -40 && o.s[0] < w + 40 && o.s[1] > -20 && o.s[1] < h + 20).sort((a, b) => b.r - a.r);
    for (const { p, s, r } of list) { if (z < 1.1 && r < 12) continue; const R = r >= 100 ? 6.5 : r >= 40 ? 3.5 : Math.min(4.5, 1.6 + z * .5); g.fillStyle = r >= 100 ? C.board : C.surf; g.strokeStyle = C.ink; g.lineWidth = r >= 100 ? 2.5 : 1.3; g.beginPath(); g.arc(...s, R, 0, 7); g.fill(); g.stroke(); }
    // names go on their own layer, drawn above the trains
    g = this.names.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.names.width, this.names.height); g.setTransform(this.d, 0, 0, this.d, 0, 0); g.lineJoin = 'round'; g.textBaseline = 'middle';
    for (const { p, s, r } of list) {
      if (r < 40 && z < 2.4 && !BIG.has(p.code)) continue; if (this.route && r < 40 && z < 5) continue;
      const big = r >= 100; g.font = `${big ? 700 : 600} ${big ? 15 : 13}px Anek, sans-serif`; const tw = g.measureText(p.name).width;
      for (const side of [1, -1]) { const x = side > 0 ? s[0] + 10 : s[0] - 10 - tw, b = [x - 4, s[1] - 10, x + tw + 4, s[1] + 10]; if (b[0] < 2 || b[2] > w - 2 || boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue; boxes.push(b);
        if (big) { g.fillStyle = C.board; g.beginPath(); g.roundRect(b[0], b[1] - 1, b[2] - b[0], 22, 4); g.fill(); g.fillStyle = '#17130a'; } else { g.lineWidth = 3.5; g.strokeStyle = C.land; g.strokeText(p.name, x, s[1] + 1); g.fillStyle = C.ink; } g.fillText(p.name, x, s[1] + 1); break; }
    }
    this.C = C; this.dirty = false;
  }
  draw() {
    if (!this.v) this.fit(this.bounds || null, true);
    if (this.dirty) this.#paint();
    const { g, net } = this, abs = this.now(), z = this.v.z; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.base, 0, 0); g.setTransform(this.d, 0, 0, this.d, 0, 0);
    const k = Math.max(.6, Math.min(1.5, .5 + z * .11)) * (this.route ? 1.1 : 1); this.spots = [];
    if (!this.route) for (const m of net.metroMarkers(abs)) { if (!this.on(m.line)) continue; const [x, y] = this.at(m.p[0], m.p[1]); if (x < -9 || y < -9 || x > this.w + 9 || y > this.h + 9) continue; g.fillStyle = this.C.surf; g.strokeStyle = net.lines[m.line].color; g.lineWidth = 1.8; g.beginPath(); g.arc(x, y, 3.2 * k, 0, 7); g.fill(); g.stroke(); }
    for (const r of net.running(abs, this.lines)) {
      const q = net.pointAt(r.tr.pat, r.km), [x, y] = this.at(q[0], q[1]); if (x < -12 || y < -12 || x > this.w + 12 || y > this.h + 12) continue;
      if (this.route && !this.opt.keep?.(r)) continue;
      const a = q[2] * Math.PI / 180, side = 3.2 * k, sx = x + Math.cos(a) * side, sy = y + Math.sin(a) * side, hot = this.picked && this.picked.tr === r.tr && this.picked.day === r.day; // keep left, as trains do on opposite tracks
      const l = net.lines[r.tr.line]; this.spots.push({ x: sx, y: sy, r });
      g.save(); g.translate(sx, sy); g.rotate(a); const L = 13 * k, B = 6.5 * k;
      if (hot) { g.fillStyle = '#ffd21f'; g.strokeStyle = '#17130a'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 14 * k, 0, 7); g.fill(); g.stroke(); }
      g.fillStyle = l.color; g.strokeStyle = this.C.surf; g.lineWidth = 1.5; g.beginPath(); g.roundRect(-B / 2, -L / 2, B, L, [B / 2, B / 2, 1.5, 1.5]); g.fill(); g.stroke();
      if (net.isAC(r.tr, r.day)) { g.fillStyle = '#8fd0ff'; g.fillRect(-B / 4, -L / 5, B / 2, L / 2.5); } g.restore();
    }
    g.drawImage(this.names, 0, 0, this.w, this.h);
    if (this.me) { const [x, y] = this.at(...this.me); g.fillStyle = '#1b6ef3'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.stroke(); }
  }
  #input() {
    const P = new Map(); let start, dist, travelled = 0; const c = this.c;
    const pos = e => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, pos(e)); start = pos(e); travelled = 0; this.glide = null; dist = 0; });
    c.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId)) return; const old = P.get(e.pointerId), p = pos(e); P.set(e.pointerId, p);
      if (P.size === 1) { travelled += Math.hypot(p[0] - old[0], p[1] - old[1]); if (travelled > 5) { this.v.x -= (p[0] - old[0]) / this.v.z; this.v.y -= (p[1] - old[1]) / this.v.z; this.moved = this.dirty = true; } }
      else { travelled = 99; const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (dist) this.zoom(d / dist, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, true); dist = d; }
    });
    const up = e => { if (P.delete(e.pointerId) && e.type === 'pointerup' && travelled < 8 && !P.size) this.#tap(start); dist = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * .0016), ...pos(e), true); }, { passive: false });
    c.addEventListener('keydown', e => { const m = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key]; if (m) { e.preventDefault(); this.v.x += m[0] / this.v.z; this.v.y += m[1] / this.v.z; this.moved = this.dirty = true; } if (e.key === '+' || e.key === '=') this.zoom(1.5); if (e.key === '-') this.zoom(.66); });
  }
  #tap([x, y]) {
    let hit = null, d = 24; for (const s of this.spots) { const q = Math.hypot(s.x - x, s.y - y); if (q < d) { d = q; hit = s.r; } }
    let st = null, e = 20; for (const p of this.net.places) { const s = this.at(p.lat, p.lon), q = Math.hypot(s[0] - x, s[1] - y); if (q < e) { e = q; st = p; } }
    if (st && e + 3 < d) hit = null; this.opt.onPick?.(hit ? { train: hit } : st ? { place: st } : null);
  }
}
const BIG = new Set(['CCG', 'CSMT', 'DDR', 'ADH', 'BVI', 'VR', 'BSR', 'BA', 'KYN', 'TNA', 'CLA', 'PNVL', 'VSH', 'GC', 'DRD', 'KSRA', 'KJT', 'KHPI', 'URAN', 'NEU', 'PLG', 'VDLR', 'GMN', 'DIVA', 'BUD', 'BEPR']);
