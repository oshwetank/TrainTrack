/* The window. One canvas behind every screen. Everything is painted once into strips and
   slid at different speeds, so a frame is a handful of image copies, not a redraw. */
import { light, css, mix, season, festival } from './sky.js';
import { Pen, ART, ZONES, building, tree, palm, bush, person, coach, COACH, rnd } from './art.js';

const TILE = 512, F = { far: .08, mid: .3, green: .55, track: 1 }, KEEP = 26;
const EXTRA = { coast: ['backwater', 'church', 'viaduct', 'temple'], field: ['temple', 'orchard', 'hilltemple', 'lake'], village: ['temple', 'lake', 'orchard'], desert: ['dunes', 'hillfort', 'temple'], ghat: ['ghatline', 'viaduct', 'peaks'], hills: ['hillfort', 'peaks', 'temple'], forest: ['peaks', 'orchard', 'viaduct'], creek: ['creekbridge', 'mangrove'] };
const TOWN = ['city', 'fort', 'town', 'suburb', 'mill', 'deco', 'node'];
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
let grain; function noise() { if (grain) return grain; const c = canvas(160, 160), g = c.getContext('2d'), d = g.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { const v = rnd(i); d.data[i] = d.data[i + 1] = d.data[i + 2] = v > .5 ? 255 : 0; d.data[i + 3] = 30 * Math.abs(v - .5) * 2; } g.putImageData(d, 0, 0); return grain = c; }

export class Scene {
  constructor(el, clock) { this.el = el; this.g = el.getContext('2d', { alpha: false }); this.clock = clock; this.tiles = new Map(); this.o = null; this.t0 = performance.now(); this.world = 'poster'; this.still = false; this.shown = true; this.cost = 0; this.skip = 0; this.size(); this.loop = this.loop.bind(this); document.addEventListener('visibilitychange', () => this.wake()); }
  size() { const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || 400, d = Math.min(this.cap || 2, devicePixelRatio || 1); if (w === this.W && h === this.H && d === this.d) return; Object.assign(this, { W: w, H: h, d }); this.el.width = Math.round(w * d); this.el.height = Math.round(h * d); this.S = Math.min(1.12, Math.max(.86, h / 430)); this.base = h - 40; this.fresh(); }
  /* o: { key, places: [{x, name, mr, art, zone, stn}], kind, cars, pos(ms) → px, period?, rural?, trains?(ms), at? } */
  set(o) { if (this.o?.key === o.key) { Object.assign(this.o, o); return; } this.o = o; this.t0 = performance.now(); this.tiles.clear(); this.last = null; this.wake(); }
  look(world, still) { if (world !== this.world || still !== this.still) { this.world = world; this.still = still; this.fresh(); } this.wake(); }
  fresh() { this.tiles.clear(); this.sprite = {}; this.skyKey = ''; this.wake(); }
  show(v) { if (this.shown !== v) { this.shown = v; this.wake(); } }
  wake() { if (!this.raf && this.shown && !document.hidden && this.o && this.loop) this.raf = requestAnimationFrame(this.loop); }
  loop(ts) {
    this.raf = 0; if (!this.shown || document.hidden || !this.o) return;
    if (this.still) { this.frame(ts); clearTimeout(this.slow); this.slow = setTimeout(() => this.wake(), 15000); return; }
    if (!this.skip || (this.odd = !this.odd)) { const a = performance.now(); this.frame(ts); const c = performance.now() - a; this.cost += (Math.min(c, 40) - this.cost) * .04; this.skip = this.cost > 9 ? 1 : this.cost < 5 ? 0 : this.skip;
      // a slow phone gets a slightly softer picture instead of a jerky one
      this.gaps = (this.gaps || 0) + ((ts - (this.was || ts)) > 30 ? 1 : -1); this.gaps = Math.max(0, this.gaps); this.was = ts; if (this.gaps > 90 && !this.cap && this.d > 1.2) { this.cap = 1.2; this.skip = 0; this.cost = 0; this.size(); } }
    this.raf = requestAnimationFrame(this.loop);
  }
  // ── light ──
  relight(abs) { const at = this.o.at || {}, L = light(this.world, abs, at.lat, at.lon), k = `${this.world}|${Math.round(abs / 5)}|${Math.round(L.lit * 6)}`; if (k !== this.skyKey) { this.skyKey = k; this.L = L; this.fest = festival(L.day); this.season = season(L.day); this.tiles.clear(); this.sprite = {}; this.paintSky(L); this.onlight?.(L); } }
  paintSky(L) {
    const { W, H, d } = this, c = this.sky = canvas(Math.round(W * d), Math.round(H * d)), g = c.getContext('2d'); g.scale(d, d); const v = x => mix(x, L.on.veil, L.on.a), f = g.createLinearGradient(0, 0, 0, this.base), top = v(L.top), mid = v(L.mid);
    f.addColorStop(0, css(top)); f.addColorStop(.52, css(mid)); f.addColorStop(.98, css(L.low)); g.fillStyle = f; g.fillRect(0, 0, W, H);
    if (this.world === 'poster') { for (let i = 0; i < 7; i++) { g.fillStyle = css(mix(mid, L.low, i / 7), .3); g.fillRect(0, this.base * (.5 + i * .07), W, this.base * .07); } }
    if (L.lit > .6) for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,250,225,${(L.lit - .6) * 2 * (.3 + rnd(i) * .6)})`; const s = rnd(i + 900) > .86 ? 1.7 : .9; g.beginPath(); g.arc(rnd(i + 300) * W, rnd(i + 600) * this.base * .62, s, 0, 7); g.fill(); }
    const sx = W * (.64 + .27 * (L.sun ?? L.moon ?? .5)), sy = this.base * (L.sun != null ? .8 - Math.sin(Math.max(0, Math.min(1, L.sun)) * Math.PI) * .52 : .5 - Math.sin((L.moon || 0) * Math.PI) * .22);
    if (L.sun != null) {
      const low = L.sun < .16 || L.sun > .84, r = this.world === 'neon' ? (low ? 62 : 34) : low ? 44 : 25;
      const glow = g.createRadialGradient(sx, sy, r * .6, sx, sy, r * 4.4); glow.addColorStop(0, css([255, 236, 180], this.world === 'ticket' ? .1 : .42)); glow.addColorStop(1, css([255, 236, 180], 0)); g.fillStyle = glow; g.fillRect(0, 0, W, H);
      if (this.world === 'neon' && low) { const n = g.createLinearGradient(0, sy - r, 0, sy + r); n.addColorStop(0, '#ffe98a'); n.addColorStop(1, '#ff3f8e'); g.fillStyle = n; for (let i = 0; i < 11; i++) { g.save(); g.beginPath(); g.rect(sx - r, sy - r + i * r * .2, r * 2, r * .2 * (1 - Math.max(0, i - 3) * .085)); g.clip(); g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill(); g.restore(); } }
      else if (this.world === 'ticket') { g.strokeStyle = 'rgba(70,60,36,.55)'; g.lineWidth = 1; for (let i = 0; i < 36; i++) { const a = i * Math.PI / 18, q = r * (i % 2 ? 1.6 : 1.95); g.beginPath(); g.moveTo(sx + Math.cos(a) * r * 1.2, sy + Math.sin(a) * r * 1.2); g.lineTo(sx + Math.cos(a) * q, sy + Math.sin(a) * q); g.stroke(); } g.fillStyle = low ? '#c4583f' : '#e9c763'; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill(); g.stroke(); }
      else { if (this.world === 'poster') { g.fillStyle = low ? 'rgba(255,214,120,.32)' : 'rgba(255,244,205,.3)'; g.beginPath(); g.arc(sx, sy, r * 1.5, 0, 7); g.fill(); } g.fillStyle = low ? (this.world === 'poster' ? '#ffd35a' : '#fff1b0') : '#fffbe6'; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill(); }
    } else { g.fillStyle = 'rgba(255,250,230,.12)'; g.beginPath(); g.arc(sx, sy, 34, 0, 7); g.fill(); g.fillStyle = '#fbf3d6'; g.beginPath(); g.arc(sx, sy, 17, 0, 7); g.fill(); g.fillStyle = css(mix(top, mid, .4)); g.beginPath(); g.arc(sx + 8, sy - 5, 15, 0, 7); g.fill(); }
    this.texture(g, W, H);
    // clouds, one strip that drifts and repeats
    if (this.base > 300) { const q = g.createLinearGradient(0, 0, 0, this.base * .74); for (const [at, a] of [[0, 0], [.35, .34], [.72, .4], [1, 0]]) q.addColorStop(at, css(L.on.veil, a)); g.fillStyle = q; g.fillRect(0, 0, W, this.base * .74); }   // a soft shade so words stay clear over a low sun
    const cw = this.cw = Math.max(900, W), k = this.clouds = canvas(Math.round(cw * d), Math.round(H * d)), q = k.getContext('2d'); q.scale(d, d); const cc = mix(L.cloud, L.on.veil, L.on.a), n = this.world === 'anime' ? 5 : 7;
    for (let i = 0; i < n; i++) for (const off of [0, -cw, cw]) { const x = (i + .2 + rnd(i + 40) * .5) * cw / n + off, y = this.base * (this.world === 'anime' ? .62 - rnd(i) * .16 : .12 + rnd(i + 7) * .4), s = .7 + rnd(i + 70) * .7; if (x > -320 && x < cw + 320) this.cloud(q, x, y, s, cc, i, L); }
  }
  cloud(g, x, y, s, c, n, L) {
    if (this.world === 'poster') { for (let j = 0; j < 3; j++) { g.fillStyle = css(j ? mix(c, L.mid, j * .22) : c, .8); g.beginPath(); g.roundRect(x - 60 * s + j * 22 * s + rnd(n + j) * 14, y + j * 8 * s, (120 - j * 30) * s, 7.5 * s, 4 * s); g.fill(); } }
    else if (this.world === 'neon') { for (let j = 0; j < 4; j++) { g.fillStyle = css(mix(c, L.low, j * .2), .55); g.beginPath(); g.ellipse(x + (j % 2 ? 30 : -12) * s, y + j * 9 * s, (110 - j * 16) * s, 2.6 * s, 0, 0, 7); g.fill(); } }
    else if (this.world === 'ticket') { g.strokeStyle = this.L.top[0] < 90 ? 'rgba(214,210,180,.5)' : 'rgba(70,64,46,.5)'; g.lineWidth = .9; for (let j = 0; j < 6; j++) { const w = (30 + Math.sin(j / 5 * 3.1) * 44) * s; g.beginPath(); g.moveTo(x - w, y + j * 4.5); for (let k = -w; k < w; k += 9) g.quadraticCurveTo(x + k + 4.5, y + j * 4.5 - 2.4, x + k + 9, y + j * 4.5); g.stroke(); } }
    else { const lit = L.lit > .6 ? .75 : .97, base = mix(c, [70, 100, 180], .16), P = []; for (let j = 0; j < 15; j++) { const a = j / 14, h = Math.sin(a * Math.PI) ** .8; P.push([x + (a - .5) * 210 * s, y - h * 62 * s * (.6 + rnd(n * 20 + j) * .6), (17 + h * 24 * rnd(n * 9 + j + 3) + 6) * s]); } g.save(); g.beginPath(); g.rect(x - 400, 0, 800, y + 9 * s); g.clip(); for (const [f, dy, k] of [[css(base, lit), 0, 1], [css(mix(c, [255, 255, 255], L.lit > .5 ? 0 : .5), lit), -7 * s, .84]]) { g.fillStyle = f; g.beginPath(); for (const [a, b, r] of P) { g.moveTo(a + r, b); g.arc(a - 3 * (1 - k) * 10 * s, b + dy, r * k, 0, 7); } g.fill(); if (k === 1) { g.beginPath(); g.roundRect(x - 122 * s, y - 16 * s, 244 * s, 25 * s, 12 * s); g.fill(); } } g.restore(); }
  }
  texture(g, w, h) { if (this.world === 'poster' || this.world === 'ticket') { g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = this.world === 'poster' ? .5 : .62; g.fillStyle = g.createPattern(noise(), 'repeat'); g.fillRect(0, 0, w, h); g.restore(); } }
  // ── land ──
  near(x) { const o = this.o, P = o.period; if (P) x = ((x % P) + P) % P; let b = o.places[0], d = 1e12; for (const p of o.places) { let e = Math.abs(p.x - x); if (P) e = Math.min(e, P - e); if (e < d) { d = e; b = p; } } return [b, d]; }
  zone(x) { const [p, d] = this.near(x); return this.o.rural && d > 2600 && TOWN.includes(p.zone) ? 'field' : p.zone || 'town'; }
  spots(f, a, b, pad) { const o = this.o, P = o.period, out = []; for (const p of o.places) if (P) { const w = P * f; for (let k = Math.floor((a - pad - p.x * f) / w); k <= Math.ceil((b + pad - p.x * f) / w); k++) { const X = p.x * f + k * w; if (X > a - pad && X < b + pad) out.push([X, p]); } } else { const X = p.x * f; if (X > a - pad && X < b + pad) out.push([X, p]); } return out; }
  tile(name, i) {
    const key = name + i; let c = this.tiles.get(key); if (c) { this.tiles.delete(key); this.tiles.set(key, c); return c; }
    c = canvas(Math.round(TILE * this.d) + 2, Math.round(this.H * this.d)); const g = c.getContext('2d'); g.scale(this.d, this.d); g.translate(-i * TILE, this.base); const p = new Pen(g, this.world, this.L, { far: .6, mid: .1, green: .03, track: 0 }[name]), a = i * TILE, b = a + TILE + 2;
    this[name](p, a, b, g); g.setTransform(this.d, 0, 0, this.d, 0, 0); this.texture(g, TILE + 2, this.H);
    this.tiles.set(key, c); if (this.tiles.size > KEEP) this.tiles.delete(this.tiles.keys().next().value); return c;
  }
  far(p, a, b) {
    const f = F.far, S = this.S, step = 32; for (let x = Math.floor(a / 128) * 128 - 128; x < b + 128; x += 128) { const k = ZONES[this.zone(x / f)]?.far || 'city', n = x / 128; p.at(0, 34, 1, q => {
      if (k === 'hills' || k === 'ghat') { const h = k === 'ghat' ? 150 : 78; for (const [o, s, r] of [[0, 1, 'leaf'], [50, .7, 'leaf2']]) q.p([[x - 70 + o, -40], [x - 30 + o, h * S * s * (.4 + rnd(n) * .3)], [x + 34 + o, h * S * s * (.7 + rnd(n + 9) * .4)], [x + 96 + o, h * S * s * (.4 + rnd(n + 1) * .3)], [x + 200 + o, -40]], r, true); }
      else if (k === 'sea' || k === 'water') { q.r(x, -40, 129, 40 + (k === 'sea' ? 26 : 12), 'water', 0, true); for (let j = 0; j < 5; j++) q.l([[x + rnd(n + j) * 100, 4 + j * 4], [x + rnd(n + j) * 100 + 22, 4 + j * 4]], 'white', 1, .5); if (rnd(n + 3) > .5) q.p([[x + 50, 24], [x + 50, 44], [x + 62, 26]], 'white', true).p([[x + 40, 24], [x + 66, 24], [x + 60, 18], [x + 45, 18]], 'dark', true); }
      else if (k === 'dune') q.s(`M${x - 40} 40v-60q60 -${30 + rnd(n) * 34} 210 0v60Z`, 'sand', x - 40, 0, 210, 60, true);
      else if (k === 'plain') { q.p([[x - 30, -40], [x - 20, 10], [x + 60, 18 + rnd(n) * 14], [x + 160, 9], [x + 170, -40]], 'leaf2', true); if (rnd(n + 5) > .4) q.c(x + 40, 22, 9, 'leaf', true).c(x + 50, 20, 7, 'leaf', true); }
      else for (let j = 0; j < 128 / step + 1; j++) { const h = (34 + rnd(n * 7 + j) ** 2 * 118) * S; q.r(x + j * step + 2, -40, step - 6 + rnd(j + n) * 8, h + 40, 'f', 0, true); if (rnd(n + j * 3) > .7) q.l([[x + j * step + 14, h], [x + j * step + 14, h + 13]], 'f', 1.4); }
    }); }
  }
  ground(p, a, b, f, y) { for (let x = Math.floor(a / 64) * 64; x < b; x += 64) { const z = this.zone((x + 32) / f), k = ZONES[z]?.green; p.r(x, -60, 65, 60 + y, z === 'creek' || z === 'salt' ? 'water' : z === 'desert' ? 'sand' : TOWN.includes(z) && z !== 'suburb' ? 'ground' : 'leaf2', 0, true); if (z === 'salt') p.r(x + 5, y - 9, 52, 5, 'white', 0, true); if (k === 'field') for (let j = 0; j < 3; j++) p.l([[x, y - 3 - j * 4], [x + 64, y - 3 - j * 4]], 'leaf', 1.4, .6); if (z === 'creek') p.l([[x + 8, y - 6], [x + 30, y - 6]], 'white', 1.2, .6); } }
  mid(p, a, b) {
    const f = F.mid, S = this.S; this.ground(p, a, b, f, 31); const L = this.spots(f, a, b, 320).filter(([, q]) => ART[q.art]).map(([X, q]) => [X, q.art]);
    if (this.o.rural) for (let k = Math.floor((a - 300) / 1100); k <= (b + 300) / 1100; k++) { const X = k * 1100 + 550, z = this.zone(X / f), E = EXTRA[z]; if (E && this.near(X / f)[1] * f > 900) L.push([X, E[Math.floor(rnd(k + 11) * E.length)]]); }
    p.at(0, 30, 1, q => { for (let k = Math.floor((a - 180) / 92); k < b / 92; k++) { const X = k * 92 + rnd(k) * 14; if (L.some(([x, n]) => X + 86 > x - ART[n][0] * S / 2 && X < x + ART[n][0] * S / 2)) continue; const z = this.zone(X / f); q.g.save(); q.g.translate(X, 0); q.g.scale(S * .92, S * .92); if (!building(q, z, 0, k * 11 + 3)) { const G = ZONES[z]?.green; if (G === 'palm') palm(q, 34, 60 + rnd(k) * 34, rnd(k + 1) * 20 - 10, k); else if (G === 'tree') { tree(q, 20, 52 + rnd(k) * 30, k); tree(q, 58, 44 + rnd(k + 4) * 30, k + 2); } } q.g.restore(); } for (const [x, n] of L) q.at(x - ART[n][0] * S / 2, 0, S, r => ART[n][1](r)); });
  }
  green(p, a, b) {
    const f = F.green; p.at(0, 8, 1, () => { for (let k = Math.floor((a - 90) / 74); k < b / 74; k++) { const X = k * 74 + rnd(k + 60) * 50, z = this.zone(X / f), G = ZONES[z]?.green || 'tree', v = rnd(k + 8), n = this.near(X / f)[1] * f; if (n < 125 && v < .97) continue; if (G === 'palm' && v > .62) palm(p, X, 66 + v * 26, v * 30 - 20, k); else if (G === 'tree' && v > (z === 'forest' || z === 'ghat' ? .2 : .62)) tree(p, X, 40 + rnd(k + 2) * 34, k, this.season === 'summer' && v > .93); else if (G === 'mangrove') bush(p, X, 72, 20 + v * 14, k % 2 ? 'leaf' : 'leaf2'); else if (G === 'scrub' && v > .6) bush(p, X, 30, 9, 'leaf2'); else if (v > .5 && z !== 'salt') bush(p, X, 40 + v * 26, 9 + v * 9, k % 2 ? 'leaf' : 'leaf2'); } });
  }
  track(p, a, b, g) {
    p.r(a, -60, b - a, 63, 'bed', 0, true); for (let x = Math.floor(a / 7) * 7; x < b; x += 7) p.c(x + rnd(x) * 6, -2 - rnd(x + 1) * 12, .8 + rnd(x + 2), rnd(x) > .5 ? 'ground' : 'stone', true);
    for (let x = Math.floor(a / 15) * 15; x < b; x += 15) p.r(x, -4, 9, 3.4, 'trunk', 0, true); p.r(a, -1, b - a, 2, 'metal', 0, true); p.r(a, .2, b - a, .8, 'white', 0, true); p.r(a, -60, b - a, 44, 'ground', 0, true);
    const M = 268, V = { star: 'a', lantern: 'b', marigold: 'a', flag: 'white', kite: 'b' }; p.l([[a, 71], [b, 71]], 'dark', 1); for (let k = Math.floor(a / M) - 1; k <= b / M; k++) { const x = k * M; if (this.near(x)[1] > 30) p.r(x - 2, 0, 4, 94, 'metal', 0, true).l([[x, 84], [x + 26, 78], [x + 26, 71]], 'metal', 1.8); const W = []; for (let j = 0; j <= 10; j++) W.push([x + j * M / 10, 90 - Math.sin(j / 10 * Math.PI) * 11]); p.l(W, 'dark', 1);
      if (this.fest && V[this.fest] && this.fest !== 'kite') for (let j = 1; j < 10; j += this.fest === 'star' ? 2 : 1) { const [X, Y] = W[j]; p.l([[X, Y], [X, Y - 6]], 'dark', .8); if (this.fest === 'star') { const R = 7, s = []; for (let q = 0; q < 10; q++) { const t = q * Math.PI / 5 - Math.PI / 2, r = q % 2 ? R * .45 : R; s.push([X + Math.cos(t) * r, Y - 13 - Math.sin(t) * r]); } if (this.L.lit > .4) { g.globalAlpha = .3; p.c(X, Y - 13, 12, 'lit', true); g.globalAlpha = 1; } p.p(s, j % 4 === 1 ? '#ffcf3a' : '#ef4a3c', true); } else if (this.fest === 'flag') { p.r(X - 5, Y - 9, 11, 3, '#ff9933', 0, true).r(X - 5, Y - 12, 11, 3, '#ffffff', 0, true).r(X - 5, Y - 15, 11, 3, '#138808', 0, true); } else if (this.fest === 'marigold') { for (let q = 0; q < 3; q++) p.c(X, Y - 7 - q * 4, 2.6, q % 2 ? '#f26a1b' : '#ffb81f', true); } else { if (this.L.lit > .4) { g.globalAlpha = .3; p.c(X, Y - 13, 12, 'lit', true); g.globalAlpha = 1; } p.p([[X - 5, Y - 8], [X + 5, Y - 8], [X + 7, Y - 14], [X + 4, Y - 20], [X - 4, Y - 20], [X - 7, Y - 14]], j % 2 ? '#ff8a2b' : '#e63f6d', true); } } }
    for (const [X, s] of this.spots(1, a, b, 420)) if (s.stn) {
      p.r(X - 372, 0, 744, 9, 'stone', 0, true).r(X - 372, 8, 744, 3, s.stop === false ? 'metal' : 'sign', 0, true);
      for (const o of [-372, 168]) { p.r(X + o, 11, 4, 74, 'metal', 0, true).r(X + o + 100, 11, 4, 74, 'metal', 0, true).r(X + o + 200, 11, 4, 74, 'metal', 0, true); p.p([[X + o - 8, 88], [X + o + 212, 88], [X + o + 204, 96], [X + o, 96]], 'roof'); if (this.L.lit > .4) for (const j of [50, 150]) { g.globalAlpha = .22; p.p([[X + o + j - 5, 86], [X + o + j + 5, 86], [X + o + j + 44, 11], [X + o + j - 44, 11]], 'lit', true); g.globalAlpha = 1; p.r(X + o + j - 9, 84, 18, 3, 'lit', 1, true); } }
      const n = 9 + Math.round(rnd(X) * 7); for (let i = 0; i < n; i++) p.at(X - 350 + i * (700 / n) + rnd(X + i) * 26, 11, .98, q => person(q, i * 5 + Math.abs(Math.round(X))));
      const w = Math.min(150, Math.max(92, s.name.length * 8.4 + 22)); p.at(X - 128, 0, 1, q => { q.r(-w / 2 + 8, 11, 4, 52, 'dark', 0, true).r(w / 2 - 12, 11, 4, 52, 'dark', 0, true); const col = q.col; q.col = c => c === 'sign' ? mix([255, 207, 31], col.call(q, 'sign'), this.world === 'ticket' ? .5 : .18) : c === 'signInk' ? [24, 20, 12] : col.call(q, c); q.r(-w / 2, 56, w, 32, 'sign', 3); const fit = Math.min(12, (w - 14) / s.name.length * 1.75); if (s.mr) { q.g.font = '700 11px AnekDeva'; q.text(s.mr, 0, 78, Math.min(11, 11 * (w - 10) / q.g.measureText(s.mr).width), 'signInk', 'AnekDeva', 700); q.text(s.name.toUpperCase(), 0, 64.5, fit * .92, 'signInk', 'Anek', 800); } else q.text(s.name.toUpperCase(), 0, 71.5, fit, 'signInk', 'Anek', 800); q.col = col; });
    }
  }
  // ── train ──
  car(kind, front, back) { const k = kind + (front ? 1 : 0) + (back ? 1 : 0); if (this.sprite[k]) return this.sprite[k]; const w = COACH + (front ? 130 : 4), h = 78, c = canvas(Math.ceil(w * this.d), h * this.d), g = c.getContext('2d'); g.scale(this.d, this.d); g.translate(1, h - 4); const p = new Pen(g, this.world, this.L); if (front && this.L.lit > .35) { const f = g.createLinearGradient(COACH - 5, 0, COACH + 126, 0); f.addColorStop(0, 'rgba(255,240,180,.6)'); f.addColorStop(1, 'rgba(255,240,180,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(COACH - 5, -16); g.lineTo(COACH + 126, -36); g.lineTo(COACH + 126, 4); g.lineTo(COACH - 5, -12); g.fill(); } coach(p, kind, front, back); g.setTransform(this.d, 0, 0, this.d, 0, 0); this.texture(g, w, h); return this.sprite[k] = { c, w, h }; }
  train(g, kind, cars, nose, ts, moving) { for (let i = 0; i < cars; i++) { const x = nose - (i + 1) * COACH; if (x > this.W + 4 || x < -COACH - 4) continue; const s = this.car(kind, i === 0, i === cars - 1), y = this.base - s.h + 4 + (moving && !this.still ? Math.sin(ts / 170 + i * 1.3) * .5 : 0); g.drawImage(s.c, x, y, s.w, s.h); } }
  strip(name, cam) { const f = F[name], off = cam * f - this.W / 2; for (let i = Math.floor(off / TILE); i * TILE < off + this.W; i++) this.g.drawImage(this.tile(name, i), i * TILE - off, 0, TILE + 2, this.H); return Math.floor((off + this.W) / TILE) + 1; }
  frame(ts) {
    const o = this.o, ms = this.clock(), { g, W, H, d } = this; this.relight(ms / 60000 + 330); g.setTransform(d, 0, 0, d, 0, 0); g.drawImage(this.sky, 0, 0, W, H);
    const cam = o.pos ? o.pos(ms, Math.max(0, ts - this.t0)) : o.places[0].x, sec = ts / 1000, D = this.still ? 0 : (((sec * 3 + cam * .02) % this.cw) + this.cw) % this.cw; g.drawImage(this.clouds, -D, 0, this.cw, H); if (this.cw - D < W) g.drawImage(this.clouds, this.cw - D, 0, this.cw, H);
    const v = this.still || this.cam == null ? 0 : cam - this.cam; this.cam = cam; if (this.L.lit < .5) this.birds(g, sec, W); if (this.fest === 'kite' && this.L.lit < .6) this.kites(g, sec, W);
    const next = []; for (const n of ['far', 'mid', 'green', 'track']) next.push([n, this.strip(n, cam)]);
    if (o.trains) for (const t of o.trains(ms)) this.train(g, t.kind, t.cars || 5, W * .72 + t.dx, ts, Math.abs(t.dx) > 1); else if (o.kind) this.train(g, o.kind, o.cars || 12, W * .76, ts, Math.abs(v) > .05);
    if (this.season === 'rain' && !this.still) this.rain(g, sec, W, H);
    if (!this.still) for (const [n, i] of next) if (!this.tiles.has(n + i)) { this.tile(n, i); break; }
    const [p, dist] = this.near(cam), here = dist < (o.reach || 700) ? p : null; if (here !== this.last) { this.last = here; this.onplace?.(here, o); }
  }
  birds(g, s, W) { g.strokeStyle = css(mix(this.L.top, [20, 30, 50], .55), .7); g.lineWidth = 1.5; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { const x = (s * 14 + i * 26 + 60) % (W + 420) - 60, y = this.base * .44 + Math.sin(i * 2) * 12 + Math.sin(s * .7 + i) * 4, w = 5 + i % 2, u = this.still ? 2 : Math.sin(s * 7 + i) * 2.6; g.beginPath(); g.moveTo(x - w, y - u); g.quadraticCurveTo(x - w / 2, y - 2.5, x, y); g.quadraticCurveTo(x + w / 2, y - 2.5, x + w, y - u); g.stroke(); } }
  kites(g, s, W) { ['#e63f3f', '#ffc928', '#2f8f8a', '#8d4fc0'].forEach((c, i) => { const x = W * (.15 + i * .24) + Math.sin(s * .6 + i * 2) * 14, y = this.base * (.38 + i % 2 * .1) + Math.cos(s * .8 + i) * 8; g.fillStyle = c; g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 7, y); g.lineTo(x, y + 9); g.lineTo(x - 7, y); g.fill(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = .8; g.beginPath(); g.moveTo(x, y + 9); g.quadraticCurveTo(x + 8, y + 40, x - 20, y + 120); g.stroke(); }); }
  rain(g, s, W, H) { g.strokeStyle = this.world === 'ticket' ? 'rgba(60,56,42,.28)' : 'rgba(235,245,255,.4)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i < 46; i++) { const y = (rnd(i) * H + s * (420 + rnd(i + 9) * 160)) % (H + 20) - 10, x = (rnd(i + 50) * (W + 80) - y * .16 + W + 80) % (W + 80) - 20; g.moveTo(x, y); g.lineTo(x - 2.4, y + 14); } g.stroke(); }
}

/* How each screen turns into a journey for the window. */
export const ride = (key, places, kind, pos, o = {}) => ({ key, places, kind, pos, ...o });
export const GAP = 1500, STEP = 7600;
/* Home: a gentle look at the way ahead. Moves for 5 s, waits 2.6 s at each place. */
export function preview(key, places, kind) { const P = places.map((p, i) => ({ ...p, x: i * GAP })), period = P.length * GAP; return { key, places: P, period, kind, cars: 40, reach: 620, pos: (ms, t) => { const i = Math.floor(t / STEP), u = Math.max(0, (t % STEP - 2600) / (STEP - 2600)), e = u * u * u * (u * (u * 6 - 15) + 10); return (i + e) * GAP; } }; }
/* A platform: trains slide in and out when they are due. list: () → [{ at, dep, kind }] in minutes. */
export function platform(key, place, list, o = {}) { const K = 5.5, S = 17; return { key, places: [{ ...place, x: 0 }], reach: 1e9, pos: () => 0, trains: ms => { const m = ms / 60000 + 330, out = []; for (const t of list()) { const a = (t.at - m) * 60, b = (m - t.dep) * 60; if (a > S || b > S) continue; out.push({ kind: t.kind, dx: a > 0 ? -K * a * a : b > 0 ? K * b * b : 0 }); } return out.sort((a, b) => Math.abs(a.dx) - Math.abs(b.dx)).slice(0, 1); }, ...o }; }
