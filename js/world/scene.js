/* The window. One canvas behind every screen. Everything is painted once into strips and
   slid at different speeds, so a frame is a handful of image copies, not a redraw. */
import { light, css, mix, season, festival } from './sky.js';
import { Pen, ART, ZONES, building, tree, palm, bush, coach, COACH, rnd } from './art.js';
import { STYLES, trim, rim } from './styles.js';

const TILE = 512, F = { far: .08, mid: .3, green: .55, track: 1 }, KEEP = 26;
const EXTRA = { coast: ['backwater', 'church', 'viaduct', 'temple'], field: ['temple', 'orchard', 'hilltemple', 'lake'], village: ['temple', 'lake', 'orchard'], desert: ['dunes', 'hillfort', 'temple'], ghat: ['ghatline', 'viaduct', 'peaks'], hills: ['hillfort', 'peaks', 'temple'], forest: ['peaks', 'orchard', 'viaduct'], creek: ['creekbridge', 'mangrove'] };
const TOWN = ['city', 'fort', 'town', 'suburb', 'mill', 'deco', 'node'];
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let grain; function noise() { if (grain) return grain; const c = canvas(160, 160), g = c.getContext('2d'), d = g.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { const v = rnd(i); d.data[i] = d.data[i + 1] = d.data[i + 2] = v > .5 ? 255 : 0; d.data[i + 3] = 30 * Math.abs(v - .5) * 2; } g.putImageData(d, 0, 0); return grain = c; }

export class Scene {
  constructor(el, clock) { this.el = el; this.g = el.getContext('2d', { alpha: false }); this.clock = clock; this.tiles = new Map(); this.o = null; this.t0 = performance.now(); this.world = 'comic'; this.top = 0; this.still = false; this.shown = true; this.cost = 0; this.skip = 0; this.size(); this.loop = this.loop.bind(this); document.addEventListener('visibilitychange', () => this.wake()); }
  size() { const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || 400, d = Math.min(this.cap || 2, devicePixelRatio || 1); if (w === this.W && h === this.H && d === this.d) return; Object.assign(this, { W: w, H: h, d }); this.el.width = Math.round(w * d); this.el.height = Math.round(h * d); this.S = Math.min(1.12, Math.max(.86, h / 430)); this.base = h - 40; this.fresh(); }
  /* o: { key, places: [{x, name, mr, art, zone, stn}], kind, cars, pos(ms) → px, period?, rural?, trains?(ms), at? } */
  set(o) { if (this.o?.key === o.key) { Object.assign(this.o, o); return; } this.o = o; this.t0 = performance.now(); this.tiles.clear(); this.last = null; this.wake(); }
  look(world, still) { if (world !== this.world || still !== this.still) { this.world = world; this.still = still; this.fresh(); } this.wake(); }
  fresh() { this.tiles.clear(); this.sprite = {}; this.skyKey = ''; this.wake(); }
  /* How much of the canvas is hidden above the screen, so each style can paint its top edge where you see it. */
  crop(y) { y = Math.max(0, Math.min(this.base - 90, Math.round(y / 4) * 4)); if (y !== this.top) { this.top = y; this.wake(); } }
  show(v) { if (this.shown !== v) { this.shown = v; this.wake(); } }
  wake() { if (!this.raf && this.shown && !document.hidden && this.o && this.loop) this.raf = requestAnimationFrame(this.loop); }
  loop(ts) {
    this.raf = 0; if (!this.shown || document.hidden || !this.o) return;
    if (this.still) { this.frame(ts); if (this.more) return this.wake(); clearTimeout(this.slow); this.slow = setTimeout(() => this.wake(), 15000); return; }
    if (!this.skip || (this.odd = !this.odd)) { const a = performance.now(); this.frame(ts); const c = performance.now() - a; this.cost += (Math.min(c, 40) - this.cost) * .04; this.skip = this.cost > 9 ? 1 : this.cost < 5 ? 0 : this.skip;
      // a slow phone gets a slightly softer picture instead of a jerky one
      this.gaps = (this.gaps || 0) + ((ts - (this.was || ts)) > 30 ? 1 : -1); this.gaps = Math.max(0, this.gaps); this.was = ts; if (this.gaps > 90 && !this.cap && this.d > 1.2) { this.cap = 1.2; this.skip = 0; this.cost = 0; this.size(); } }
    this.raf = requestAnimationFrame(this.loop);
  }
  // ── light ──
  relight(abs) { const at = this.o.at || {}, L = light(this.world, abs, at.lat, at.lon), k = `${this.world}|${Math.round(abs / 5)}|${Math.round(L.lit * 6)}`; if (k !== this.skyKey) { this.skyKey = k; this.L = L; this.fest = festival(L.day); this.season = season(L.day); this.tiles.clear(); this.sprite = {}; this.painted = -1; this.onlight?.(L); } if (this.painted !== this.top) { this.painted = this.top; this.paintSky(this.L); } }
  paintSky(L) {
    const { W, H, d, base, top } = this, S = STYLES[this.world], make = w => { const c = canvas(Math.round(w * d), Math.round(H * d)), g = c.getContext('2d'); g.scale(d, d); return [c, g]; }, tall = base - top;
    const sx = W * (.62 + .24 * (L.sun ?? L.moon ?? .5)), sy = top + tall * (L.sun != null ? .72 - Math.sin(Math.max(0, Math.min(1, L.sun)) * Math.PI) * .2 : .54 - Math.sin((L.moon || 0) * Math.PI) * .1);
    let g; [this.sky, g] = make(W); S.sky(g, W, base, L, L, sx, sy, top); this.texture(g, W, H);
    const cw = this.cw = Math.max(900, W); [this.clouds, g] = make(cw); for (let i = 0; i < 7; i++) for (const off of [0, -cw, cw]) { const x = (i + .2 + rnd(i + 40) * .5) * cw / 7 + off; if (x > -320 && x < cw + 320) S.cloud(g, x, top + tall * (.3 + rnd(i + 7) * .3), .7 + rnd(i + 70) * .5, L.cloud, i, cw, L); }
    [this.rim, g] = make(W); rim(g, W, H, this.world, top);
  }
  texture(g, w, h) { if (this.world === 'mewar' || this.world === 'print') { g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = .42; g.fillStyle = g.createPattern(noise(), 'repeat'); g.fillRect(0, 0, w, h); g.restore(); } }
  // ── land ──
  near(x) { const o = this.o, P = o.period; if (P) x = ((x % P) + P) % P; let b = o.places[0], d = 1e12; for (const p of o.places) { let e = Math.abs(p.x - x); if (P) e = Math.min(e, P - e); if (e < d) { d = e; b = p; } } return [b, d]; }
  zone(x) { const [p, d] = this.near(x); return this.o.rural && d > 2600 && TOWN.includes(p.zone) ? 'field' : p.zone || 'town'; }
  spots(f, a, b, pad) { const o = this.o, P = o.period, out = []; for (const p of o.places) if (P) { const w = P * f; for (let k = Math.floor((a - pad - p.x * f) / w); k <= Math.ceil((b + pad - p.x * f) / w); k++) { const X = p.x * f + k * w; if (X > a - pad && X < b + pad) out.push([X, p]); } } else { const X = p.x * f; if (X > a - pad && X < b + pad) out.push([X, p]); } return out; }
  tile(name, i) {
    const key = name + i; let c = this.tiles.get(key); if (c) { this.tiles.delete(key); this.tiles.set(key, c); return c; }
    if (this.full()) return null; c = canvas(Math.round(TILE * this.d) + 2, Math.round(this.H * this.d)); const g = c.getContext('2d'); g.scale(this.d, this.d); g.translate(-i * TILE, this.base); const p = new Pen(g, this.world, this.L, { far: STYLES[this.world].back, mid: STYLES[this.world].mid }[name] || 0), a = i * TILE, b = a + TILE + 2;
    this[name](p, a, b, g); g.setTransform(this.d, 0, 0, this.d, 0, 0); this.texture(g, TILE + 2, this.H);
    this.tiles.set(key, c); if (this.tiles.size > KEEP) this.tiles.delete(this.tiles.keys().next().value); return c;
  }
  far(p, a, b) { for (let x = Math.floor(a / 128) * 128 - 128; x < b + 128; x += 128) p.at(0, 34, 1, q => q.S.far(q, x, x / 128, ZONES[this.zone(x / F.far)]?.far || 'city', this.S)); }
  ground(p, a, b, f, y) { for (let x = Math.floor(a / 64) * 64; x < b; x += 64) { const z = this.zone((x + 32) / f), k = ZONES[z]?.green; p.r(x, -60, 65, 60 + y, z === 'creek' || z === 'salt' ? 'water' : z === 'desert' ? 'sand' : TOWN.includes(z) && z !== 'suburb' ? 'ground' : 'leaf2', 0, true); if (z === 'salt') p.r(x + 5, y - 9, 52, 5, 'white', 0, true); if (k === 'field') for (let j = 0; j < 3; j++) p.l([[x, y - 3 - j * 4], [x + 64, y - 3 - j * 4]], 'leaf', 1.4, .6); if (z === 'creek') p.S.water(p, x, 65, y - 30, 30); else if (z !== 'salt' && z !== 'desert') this.floor(p, x, y, z); } }
  /* The ground is part of the style too: a road, a lawn of tufts, a border of petals. */
  floor(p, x, y, z) { const W = p.world, town = TOWN.includes(z); if (W === 'comic') p.l([[x, y], [x + 65, y]], 'dark', 1.2); else if (W === 'mewar') { const g = p.g; p.r(x, -60, 65, 60 + y, 'ground', 0, true); g.strokeStyle = css(p.col('leaf'), .6); g.lineWidth = .9; g.beginPath(); for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { const X = x + i * 11 + j % 2 * 5, Y = -y + 7 + j * 8; for (const k of [-2.4, 0, 2.4]) { g.moveTo(X, Y); g.lineTo(X + k, Y - 4.6 + Math.abs(k) * .5); } } g.stroke(); } else if (W === 'patta') { p.r(x, -60, 65, 60 + y, town ? 'stone' : 'ground', 0, true); trim(p, x, y, 65, 12); } else if (W === 'truck') { p.l([[x, y - 1], [x + 65, y - 1]], 'a', 2.4).l([[x, y - 5], [x + 65, y - 5]], 'white', 1.2); } }
  mid(p, a, b) {
    const f = F.mid, S = this.S; this.ground(p, a, b, f, 31); const L = this.spots(f, a, b, 320).filter(([, q]) => ART[q.art]).map(([X, q]) => [X, q.art]);
    if (this.o.rural) for (let k = Math.floor((a - 300) / 1100); k <= (b + 300) / 1100; k++) { const X = k * 1100 + 550, z = this.zone(X / f), E = EXTRA[z]; if (E && this.near(X / f)[1] * f > 900) L.push([X, E[Math.floor(rnd(k + 11) * E.length)]]); }
    p.at(0, 30, 1, q => { for (let k = Math.floor((a - 180) / 92); k < b / 92; k++) { const X = k * 92 + rnd(k) * 14; if (L.some(([x, n]) => X + 86 > x - ART[n][0] * S / 2 && X < x + ART[n][0] * S / 2)) continue; const z = this.zone(X / f); q.g.save(); q.g.translate(X, 0); q.g.scale(S * .92, S * .92); if (!building(q, z, 0, k * 11 + 3)) { const G = ZONES[z]?.green; if (G === 'palm') palm(q, 34, 60 + rnd(k) * 34, rnd(k + 1) * 20 - 10, k); else if (G === 'tree') { tree(q, 20, 52 + rnd(k) * 30, k); tree(q, 58, 44 + rnd(k + 4) * 30, k + 2); } } q.g.restore(); } for (const [x, n] of L) q.at(x - ART[n][0] * S / 2, 0, S, r => ART[n][1](r)); });
  }
  green(p, a, b) {
    const f = F.green; p.at(0, 8, 1, () => { if (p.S.hero) { const [gap, y, s, draw] = p.S.hero; const at = this.spots(f, a, b, 400).map(([X]) => X + 104); for (let k = Math.floor((a - 260) / gap); k * gap < b + 260; k++) if (this.near(k * gap / f)[1] * f > 460) at.push(k * gap); for (const X of at) p.at(X, y, s, draw); }
      const [sw, go] = p.S.street, late = []; for (let k = Math.floor((a - 190) / 74); k < b / 74; k++) { const X = k * 74 + rnd(k + 60) * 50, z = this.zone(X / f), G = ZONES[z]?.green || 'tree', v = rnd(k + 8), n = this.near(X / f)[1] * f; if (rnd(k + 77) > .8 && z !== 'creek' && z !== 'salt') { late.push([X, Math.abs(k)]); k += Math.ceil(sw / 74) - 1; continue; } if (n < 125 && v < .97) continue; if (G === 'palm' && v > .62) palm(p, X, 66 + v * 26, v * 30 - 20, k); else if (G === 'tree' && v > (z === 'forest' || z === 'ghat' ? .2 : .62)) tree(p, X, 40 + rnd(k + 2) * 34, k, this.season === 'summer' && v > .93); else if (G === 'mangrove') bush(p, X, 72, 20 + v * 14, k % 2 ? 'leaf' : 'leaf2'); else if (G === 'scrub' && v > .6) bush(p, X, 30, 9, 'leaf2'); else if (v > .5 && z !== 'salt') bush(p, X, 40 + v * 26, 9 + v * 9, k % 2 ? 'leaf' : 'leaf2'); } for (const [X, k] of late) p.at(X, 0, 1, q => go(q, k)); });
  }
  track(p, a, b, g) {
    const W = this.world; p.r(a, -60, b - a, 63, W === 'mewar' ? 'ground' : W === 'patta' ? 'dark' : 'bed', 0, true);
    if (W === 'comic') { for (let x = Math.floor(a / 11) * 11; x < b; x += 11) p.z(`M${x + rnd(x) * 6} ${4 + rnd(x + 1) * 10}q2 -3 5 0`, 'stone', .8); p.l([[a, 3], [b, 3]], 'dark', 1.2); }
    if (W === 'print') { const f = g.createLinearGradient(0, -3, 0, 20); f.addColorStop(0, css(p.col('bed'))); f.addColorStop(1, css(p.col('dark'))); g.fillStyle = f; g.fillRect(a, -3, b - a, 63); }
    for (let x = Math.floor(a / 15) * 15; x < b; x += 15) p.r(x, -4, 9, 3.4, 'trunk', 0, true); p.r(a, -1, b - a, 2, 'metal', 0, true); p.r(a, .2, b - a, .8, 'white', 0, true);
    if (!p.S.plain) { p.r(a, -60, b - a, 55, 'dark', 0, true); trim(p, a, -5, b - a, 14); }
    const M = 268, V = { star: 'a', lantern: 'b', marigold: 'a', flag: 'white', kite: 'b' }; p.l([[a, 71], [b, 71]], 'dark', 1); for (let k = Math.floor(a / M) - 1; k <= b / M; k++) { const x = k * M; if (this.near(x)[1] > 30) p.r(x - 2, 0, 4, 94, 'metal', 0, true).l([[x, 84], [x + 26, 78], [x + 26, 71]], 'metal', 1.8); const W = []; for (let j = 0; j <= 10; j++) W.push([x + j * M / 10, 90 - Math.sin(j / 10 * Math.PI) * 11]); p.l(W, 'dark', 1);
      if (this.fest && V[this.fest] && this.fest !== 'kite') for (let j = 1; j < 10; j += this.fest === 'star' ? 2 : 1) { const [X, Y] = W[j]; p.l([[X, Y], [X, Y - 6]], 'dark', .8); if (this.fest === 'star') { const R = 7, s = []; for (let q = 0; q < 10; q++) { const t = q * Math.PI / 5 - Math.PI / 2, r = q % 2 ? R * .45 : R; s.push([X + Math.cos(t) * r, Y - 13 - Math.sin(t) * r]); } if (this.L.lit > .4) { g.globalAlpha = .3; p.c(X, Y - 13, 12, 'lit', true); g.globalAlpha = 1; } p.p(s, j % 4 === 1 ? '#ffcf3a' : '#ef4a3c', true); } else if (this.fest === 'flag') { p.r(X - 5, Y - 9, 11, 3, '#ff9933', 0, true).r(X - 5, Y - 12, 11, 3, '#ffffff', 0, true).r(X - 5, Y - 15, 11, 3, '#138808', 0, true); } else if (this.fest === 'marigold') { for (let q = 0; q < 3; q++) p.c(X, Y - 7 - q * 4, 2.6, q % 2 ? '#f26a1b' : '#ffb81f', true); } else { if (this.L.lit > .4) { g.globalAlpha = .3; p.c(X, Y - 13, 12, 'lit', true); g.globalAlpha = 1; } p.p([[X - 5, Y - 8], [X + 5, Y - 8], [X + 7, Y - 14], [X + 4, Y - 20], [X - 4, Y - 20], [X - 7, Y - 14]], j % 2 ? '#ff8a2b' : '#e63f6d', true); } } }
    for (const [X, s] of this.spots(1, a, b, 420)) if (s.stn) {
      p.r(X - 372, 0, 744, 9, 'stone', 0, true).r(X - 372, 8, 744, 3, s.stop === false ? 'metal' : 'sign', 0, true); if (!p.S.plain) trim(p, X - 372, 8, 744, 8); else p.l([[X - 372, 11], [X + 372, 11]], 'dark', 1);
      for (const o of [-372, 168]) { p.r(X + o, 11, 4, 74, 'metal', 0, true).r(X + o + 100, 11, 4, 74, 'metal', 0, true).r(X + o + 200, 11, 4, 74, 'metal', 0, true); p.p([[X + o - 8, 88], [X + o + 212, 88], [X + o + 204, 96], [X + o, 96]], 'roof'); if (this.L.lit > .4) for (const j of [50, 150]) { g.globalAlpha = .22; p.p([[X + o + j - 5, 86], [X + o + j + 5, 86], [X + o + j + 44, 11], [X + o + j - 44, 11]], 'lit', true); g.globalAlpha = 1; p.r(X + o + j - 9, 84, 18, 3, 'lit', 1, true); } }
      const n = 9 + Math.round(rnd(X) * 7); for (let i = 0; i < n; i++) p.at(X - 350 + i * (700 / n) + rnd(X + i) * 26, 11, 1.12, q => q.S.man(q, i * 5 + Math.abs(Math.round(X))));
      const w = Math.min(150, Math.max(92, s.name.length * 8.4 + 22)); p.at(X - 128, 0, 1, q => { q.r(-w / 2 + 8, 11, 4, 52, 'dark', 0, true).r(w / 2 - 12, 11, 4, 52, 'dark', 0, true); const col = q.col; q.col = c => c === 'sign' ? mix([255, 207, 31], col.call(q, 'sign'), this.world === 'print' ? .3 : .12) : c === 'signInk' ? [24, 20, 12] : col.call(q, c); q.r(-w / 2, 56, w, 32, 'sign', 3, 1); const fit = Math.min(12, (w - 14) / s.name.length * 1.75); if (s.mr) { q.g.font = '700 11px AnekDeva'; q.text(s.mr, 0, 78, Math.min(11, 11 * (w - 10) / q.g.measureText(s.mr).width), 'signInk', 'AnekDeva', 700); q.text(s.name.toUpperCase(), 0, 64.5, fit * .92, 'signInk', 'Anek', 800); } else q.text(s.name.toUpperCase(), 0, 71.5, fit, 'signInk', 'Anek', 800); q.col = col; });
    }
  }
  // ── train ──
  car(kind, front, back) { const k = kind + (front ? 1 : 0) + (back ? 1 : 0); if (this.sprite[k]) return this.sprite[k]; const w = COACH + (front ? 130 : 4), h = 78, c = canvas(Math.ceil(w * this.d), h * this.d), g = c.getContext('2d'); g.scale(this.d, this.d); g.translate(1, h - 4); const p = new Pen(g, this.world, this.L); if (front && this.L.lit > .35) { const f = g.createLinearGradient(COACH - 5, 0, COACH + 126, 0); f.addColorStop(0, 'rgba(255,240,180,.6)'); f.addColorStop(1, 'rgba(255,240,180,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(COACH - 5, -16); g.lineTo(COACH + 126, -36); g.lineTo(COACH + 126, 4); g.lineTo(COACH - 5, -12); g.fill(); } coach(p, kind, front, back); g.setTransform(this.d, 0, 0, this.d, 0, 0); this.texture(g, w, h); return this.sprite[k] = { c, w, h }; }
  train(g, kind, cars, nose, ts, moving) { for (let i = 0; i < cars; i++) { const x = nose - (i + 1) * COACH; if (x > this.W + 4 || x < -COACH - 4) continue; const s = this.car(kind, i === 0, i === cars - 1), y = this.base - s.h + 4 + (moving && !this.still ? Math.sin(ts / 170 + i * 1.3) * .5 : 0); g.drawImage(s.c, x, y, s.w, s.h); } }
  /* New pictures are painted over a few frames, so a tap is never held up by the art.
     Every frame paints at least one piece, so a slow phone still gets there. */
  full() { if (this.made && performance.now() - this.began > 6) return this.more = true; this.made = true; return false; }
  strip(name, cam) { const f = F[name], off = cam * f - this.W / 2; for (let i = Math.floor(off / TILE); i * TILE < off + this.W; i++) { const c = this.tile(name, i); if (c) this.g.drawImage(c, i * TILE - off, 0, TILE + 2, this.H); } return Math.floor((off + this.W) / TILE) + 1; }
  frame(ts) {
    this.began = performance.now(); this.more = this.made = false; const o = this.o, ms = this.clock(), { g, W, H, d } = this; this.relight(ms / 60000 + 330); g.setTransform(d, 0, 0, d, 0, 0); g.drawImage(this.sky, 0, 0, W, H);
    const cam = o.pos ? o.pos(ms, Math.max(0, ts - this.t0)) : o.places[0].x, sec = ts / 1000, D = this.still ? 0 : (((sec * 3 + cam * .02) % this.cw) + this.cw) % this.cw; g.drawImage(this.clouds, -D, 0, this.cw, H); if (this.cw - D < W) g.drawImage(this.clouds, this.cw - D, 0, this.cw, H);
    const v = this.still || this.cam == null ? 0 : cam - this.cam; this.cam = cam; if (this.L.lit < .5) this.birds(g, sec, W); if (this.fest === 'kite' && this.L.lit < .6) this.kites(g, sec, W);
    const next = []; for (const n of ['far', 'mid', 'green', 'track']) next.push([n, this.strip(n, cam)]);
    if (o.trains) for (const t of o.trains(ms)) this.train(g, t.kind, t.cars || 5, W * .72 + t.dx, ts, Math.abs(t.dx) > 1); else if (o.kind) this.train(g, o.kind, o.cars || 12, W * .76, ts, Math.abs(v) > .05);
    if (this.world === 'print' || this.season === 'rain' && !this.still) this.rain(g, this.still ? 0 : sec, W, H); g.drawImage(this.rim, 0, 0, W, H);
    if (!this.still && !this.more) for (const [n, i] of next) if (!this.tiles.has(n + i)) { this.tile(n, i); break; }
    const [p, dist] = this.near(cam), here = dist < (o.reach || 700) ? p : null, leap = Math.abs(v) > 4000; if (here !== this.last || leap) { this.last = here; this.onplace?.(here || (leap ? p : null), o); }   // a leap: a report has just moved the train, so the place named beside it moves too
  }
  birds(g, s, W) { g.strokeStyle = css(mix(this.L.top, [20, 20, 40], .7), .7); g.lineWidth = 1.5; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { const x = (s * 14 + i * 26 + 60) % (W + 420) - 60, y = this.base * .44 + Math.sin(i * 2) * 12 + Math.sin(s * .7 + i) * 4, w = 5 + i % 2, u = this.still ? 2 : Math.sin(s * 7 + i) * 2.6; g.beginPath(); g.moveTo(x - w, y - u); g.quadraticCurveTo(x - w / 2, y - 2.5, x, y); g.quadraticCurveTo(x + w / 2, y - 2.5, x + w, y - u); g.stroke(); } }
  kites(g, s, W) { ['#e63f3f', '#ffc928', '#2f8f8a', '#8d4fc0'].forEach((c, i) => { const x = W * (.15 + i * .24) + Math.sin(s * .6 + i * 2) * 14, y = this.base * (.38 + i % 2 * .1) + Math.cos(s * .8 + i) * 8; g.fillStyle = c; g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 7, y); g.lineTo(x, y + 9); g.lineTo(x - 7, y); g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = .8; g.beginPath(); g.moveTo(x, y + 9); g.quadraticCurveTo(x + 8, y + 40, x - 20, y + 120); g.stroke(); }); }
  /* Long, thin, almost straight lines, some dark and some light: the way printmakers cut rain. */
  rain(g, s, W, H) { const P = this.world === 'print', n = P ? 190 : 46; for (let k = 0; k < 2; k++) { g.strokeStyle = k ? 'rgba(236,240,232,.34)' : P ? 'rgba(20,30,50,.46)' : 'rgba(30,40,70,.3)'; g.lineWidth = P ? .8 : 1; g.beginPath(); for (let i = k; i < n; i += 2) { const len = P ? 54 + rnd(i + 4) * 90 : 14, y = (rnd(i) * (H + len) + s * (P ? 330 : 420 + rnd(i + 9) * 160)) % (H + len) - len, x = (rnd(i + 50) * (W + 80) - y * .13 + W + 80) % (W + 80) - 20; g.moveTo(x, y); g.lineTo(x - len * .13, y + len); } g.stroke(); } }
}

/* How each screen turns into a journey for the window. */
export const ride = (key, places, kind, pos, o = {}) => ({ key, places, kind, pos, ...o });
export const GAP = 1500, STEP = 7600;
/* Home: a gentle look at the way ahead. Moves for 5 s, waits 2.6 s at each place. */
export function preview(key, places, kind) { const P = places.map((p, i) => ({ ...p, x: i * GAP })), period = P.length * GAP; return { key, places: P, period, kind, cars: 40, reach: 620, pos: (ms, t) => { const i = Math.floor(t / STEP), u = Math.max(0, (t % STEP - 2600) / (STEP - 2600)), e = u * u * u * (u * (u * 6 - 15) + 10); return (i + e) * GAP; } }; }
/* A platform: trains slide in and out when they are due. list: () → [{ at, dep, kind }] in minutes. */
export function platform(key, place, list, o = {}) { const K = 5.5, S = 17; return { key, places: [{ ...place, x: 0 }], reach: 1e9, pos: () => 0, trains: ms => { const m = ms / 60000 + 330, out = []; for (const t of list()) { const a = (t.at - m) * 60, b = (m - t.dep) * 60; if (a > S || b > S) continue; out.push({ kind: t.kind, dx: a > 0 ? -K * a * a : b > 0 ? K * b * b : 0 }); } return out.sort((a, b) => Math.abs(a.dx) - Math.abs(b.dx)).slice(0, 1); }, ...o }; }
