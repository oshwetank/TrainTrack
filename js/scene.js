/* The moving train. The camera rides alongside it: stations, bridges, hills and
   towers slide past at the speed the timetable implies, and stop when it stops. */
import { reduced, esc } from './ui.js';

const PPK = 128;                                                            // pixels per kilometre
const SKY = { day: ['#b9d3ea', '#93aecb', '#7f9cbd', '#66809f'], dusk: ['#eaa777', '#b4727a', '#8d5a76', '#5c4668'], night: ['#1c2542', '#2b3659', '#36436b', '#121a30'] };
const phase = abs => { const h = ((abs % 1440) + 1440) % 1440 / 60; return h < 6 || h >= 19 ? 'night' : h < 7 || h >= 17.75 ? 'dusk' : 'day'; };
const rnd = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const WATER = new Set(['NIG,BYR', 'MNKD,VSH', 'MM,BA', 'KOPR,DIVA', 'DIVA,KOPR'].flatMap(k => [k, k.split(',').reverse().join(',')]));

export class Scene {
  constructor(canvas, net, now) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.net = net; this.now = now; this.tr = null; this.last = 0;
    this.ro = new ResizeObserver(() => { this.size(); this.draw(); }); this.ro.observe(canvas);
    this.io = new IntersectionObserver(e => { this.seen = e[0].isIntersecting; }); this.io.observe(canvas); this.seen = true;
    const loop = t => { this.raf = requestAnimationFrame(loop); if (!this.seen || document.hidden || t - this.last < (reduced() ? 1000 : 33)) return; this.last = t; this.draw(); };
    this.raf = requestAnimationFrame(loop); this.size();
    document.fonts?.ready.then(() => this.draw());
  }
  stop() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); }
  size() { const r = this.c.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); this.w = r.width || 360; this.h = r.height || 168; this.c.width = this.w * d; this.c.height = this.h * d; this.g.setTransform(d, 0, 0, d, 0, 0); }
  show(tr, day, a, b) {
    if (this.tr !== tr) { this.zones = tr.pat.full.map((s, i) => { const st = this.net.stations[s], nx = tr.pat.full[i + 1]; return { water: nx !== undefined && WATER.has(`${st.code},${this.net.stations[nx].code}`), kind: st.lat < 19.025 && st.lon < 72.86 ? 'tower' : (st.lat > 19.205 && st.lon < 72.875 && st.lat < 19.3) || st.lon > 73.17 || (st.lon > 73.03 && st.lat < 19.06) ? 'hill' : st.lat > 19.44 || st.lat < 18.95 && st.lon > 72.95 ? 'field' : 'town' }; }); }
    Object.assign(this, { tr, day, a, b }); this.draw();
  }
  zone(km) { const K = this.tr.pat.km; let i = 0; while (i < K.length - 2 && km > K[i + 1]) i++; const z = this.zones[i], f = (km - K[i]) / (K[i + 1] - K[i]); return { ...z, water: z.water && f > .22 && f < .78 }; }
  draw() {
    if (!this.tr) return;
    const { g, w, h, net, tr } = this, abs = this.now(), W = net.where(tr, this.day, abs), P = tr.pat, ph = phase(abs), [sky, far, near, ground] = SKY[ph];
    const front = w * .62, y = h - 26, X = km => front + (km - W.km) * PPK, K = x => W.km + (x - front) / PPK, end = P.km[P.km.length - 1];
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    if (ph === 'dusk') { g.fillStyle = '#f6cf8a'; g.beginPath(); g.arc(w * .8, y - 46, 17, 0, 7); g.fill(); }
    if (ph === 'night') { g.fillStyle = '#e9edf8'; g.beginPath(); g.arc(w * .86, 26, 8, 0, 7); g.fill(); g.fillStyle = sky; g.beginPath(); g.arc(w * .86 - 4, 24, 7, 0, 7); g.fill(); }
    // two layers of scenery, the far one moving slower
    for (const [k, step, col] of [[.28, 46, far], [.6, 34, near]]) {
      const off = W.km * PPK * k, a = Math.floor((off - front) / step) - 2, b = Math.ceil((off + w - front) / step) + 1; g.fillStyle = col;
      for (let i = a; i <= b; i++) {
        const x = front + i * step - off, km = Math.max(0, Math.min(end, W.km + (x - front) / PPK)), z = this.zone(km), r = rnd(i + k * 100), r2 = rnd(i * 3.3 + k);
        if (z.water) continue;
        if (z.kind === 'hill' && k < .5) { g.beginPath(); g.ellipse(x + 23, y, 62, 34 + r * 34, 0, Math.PI, 0); g.fill(); continue; }
        if (z.kind === 'field' || (z.kind === 'hill' && k > .5 && r > .4)) { if (r2 > .35) { const t = 20 + r * 20; g.fillRect(x + 8, y - t, 2.5, t); g.beginPath(); for (let q = 0; q < 5; q++) { const an = Math.PI + q * Math.PI / 4; g.moveTo(x + 9, y - t); g.quadraticCurveTo(x + 9 + Math.cos(an) * 8, y - t - 9, x + 9 + Math.cos(an) * 14, y - t + 2 + Math.sin(an) * 4); g.lineTo(x + 9, y - t + 3); } g.fill(); } continue; }
        const bh = z.kind === 'tower' ? 36 + r * (k < .5 ? 66 : 44) : 18 + r * 30, bw = z.kind === 'tower' ? step * (.42 + r2 * .3) : step * (.7 + r2 * .22);
        g.fillRect(x, y - bh, bw, bh);
        if (z.kind === 'tower' && r2 > .7) g.fillRect(x + bw / 2 - 1, y - bh - 9, 2, 9);
        if (k > .5) { g.fillStyle = ph === 'night' ? '#f3cf7a' : ph === 'dusk' ? '#f0b98a' : 'rgb(255 255 255 / .28)'; for (let wy = 6; wy < bh - 5; wy += 8) for (let wx = 4; wx < bw - 4; wx += 7) if (rnd(i * 31 + wy * 7 + wx) > .52) g.fillRect(x + wx, y - bh + wy, 2.5, 3.5); g.fillStyle = col; }
      }
    }
    g.fillStyle = ground; g.fillRect(0, y, w, h - y);
    // creeks: water below, bridge piers under the track
    P.full.forEach((s, i) => { if (i === P.full.length - 1 || !this.zones[i].water) return; const L = P.km[i + 1] - P.km[i], x0 = X(P.km[i] + L * .22), x1 = X(P.km[i] + L * .78); if (x1 < 0 || x0 > w) return; g.fillStyle = ph === 'night' ? '#18304f' : '#4f86ab'; g.fillRect(x0, y - 2, x1 - x0, h); g.fillStyle = ph === 'night' ? '#3a4563' : '#5c6a83'; for (let x = x0; x < x1; x += 42) g.fillRect(x, y + 6, 6, 20); });
    // track
    g.fillStyle = ph === 'night' ? '#0c1222' : '#4a4038'; const s0 = -((W.km * PPK) % 11); for (let x = s0 + front % 11 - 11; x < w + 11; x += 11) g.fillRect(x, y + 5, 6, 3); g.fillStyle = '#c7cedb'; g.fillRect(0, y + 3, w, 2);
    // stations: yellow boards where it stops, plain posts where it runs through
    g.textAlign = 'center'; g.textBaseline = 'middle';
    P.full.forEach((s, i) => {
      const x = X(P.km[i]); if (x < -170 || x > w + 120) return;
      const st = net.stations[s], k = P.stopAt.indexOf(i), stops = k >= 0, mine = k === this.a || k === this.b;
      g.font = `${mine ? 700 : 600} ${mine ? 15 : 13}px Anek, sans-serif`; const tw = g.measureText(st.name).width + 14, by = y - 74, cx = x - 52;
      if (stops) {
        g.fillStyle = ph === 'night' ? '#55607c' : '#d9dfe9'; g.fillRect(cx - 74, y - 3, 148, 6);
        g.fillStyle = '#8b6d1a'; g.fillRect(cx - tw / 2 + 7, by + 10, 2.5, 62); g.fillRect(cx + tw / 2 - 9, by + 10, 2.5, 62);
        g.fillStyle = '#ffd21f'; g.beginPath(); g.roundRect(cx - tw / 2, by - (mine ? 13 : 11), tw, mine ? 26 : 22, 3); g.fill();
        if (mine) { g.strokeStyle = '#17130a'; g.lineWidth = 2; g.stroke(); }
        g.fillStyle = '#17130a'; g.fillText(st.name, cx, by + 1);
      } else { g.fillStyle = ph === 'night' ? '#7f8aa8' : '#5d6880'; g.fillRect(cx - 1, by + 12, 2, 60); g.globalAlpha = .92; g.fillStyle = ph === 'night' ? '#38456a' : '#eef2f8'; g.beginPath(); g.roundRect(cx - tw / 2, by - 10, tw, 20, 3); g.fill(); g.globalAlpha = 1; g.fillStyle = ph === 'night' ? '#dbe2f2' : '#3d475e'; g.fillText(st.name, cx, by + 1); }
    });
    this.train(front, y + 2, W, ph, abs);
  }
  /* A Mumbai EMU: cream with a violet band, or silver and blue when it is an AC rake. */
  train(x, y, W, ph, abs) {
    const { g } = this, ac = this.net.isAC(this.tr, this.day), H = 40, L = 96, band = ac ? '#2a6fb5' : this.net.isLadies(this.tr, this.day) ? '#c04a86' : '#6b3f94', body = ac ? '#dbe4ee' : '#f1ead9', win = ph === 'night' ? '#ffe39a' : '#33405e';
    const doors = W.state === 'dwell' || (W.state === 'before' && W.starts < 3) ? 1 : 0; this.door = reduced() ? doors : (this.door ?? doors) + (doors - (this.door ?? doors)) * .18;
    if (ph === 'night') { g.fillStyle = 'rgb(255 236 170 / .22)'; g.beginPath(); g.moveTo(x - 2, y - 14); g.lineTo(x + 96, y - 24); g.lineTo(x + 96, y + 2); g.closePath(); g.fill(); }
    for (let c = 0; c < 5; c++) {
      const r = x - c * (L + 4), l = r - L; if (r < -4) break;
      g.fillStyle = '#20273a'; g.fillRect(l + 12, y - 5, 18, 5); g.fillRect(r - 32, y - 5, 18, 5); if (c) g.fillRect(r, y - 16, 5, 7);
      g.fillStyle = body; g.beginPath(); g.roundRect(l, y - H, L, H - 4, c ? 3 : [3, 13, 4, 3]); g.fill();
      g.fillStyle = band; g.fillRect(l, y - 15, L, 6); g.fillRect(l + 2, y - H, L - (c ? 4 : 14), 3);
      for (let i = 0; i < 3; i++) {
        const dx = l + 13 + i * 30, open = 5 * this.door; g.fillStyle = win; g.fillRect(dx, y - H + 8, 11, 24);
        g.fillStyle = ac ? '#a9bdd2' : '#cfc3a6'; g.fillRect(dx - open, y - H + 8, 5.5, 24); g.fillRect(dx + 5.5 + open, y - H + 8, 5.5, 24);
        g.fillStyle = win; g.fillRect(dx + 15, y - H + 10, 9, 9);
      }
      if (!c) { g.fillStyle = '#27324d'; g.beginPath(); g.roundRect(r - 8, y - H + 8, 7, 12, [1, 5, 2, 1]); g.fill(); g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(r - 3, y - 12, 2.4, 0, 7); g.fill(); }
      if (c === 1) { g.strokeStyle = '#20273a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(l + 40, y - H); g.lineTo(l + 48, y - H - 9); g.lineTo(l + 56, y - H); g.stroke(); }
    }
  }
}
/* One plain sentence for what the picture shows. */
export function describe(net, tr, day, abs) {
  const W = net.where(tr, day, abs), P = tr.pat, S = i => esc(net.stations[P.stops[i]].name);
  if (W.state === 'before') return W.starts < 1 ? `About to start from ${S(0)}` : W.starts < 60 ? `Starts from ${S(0)} in ${Math.floor(W.starts)} min` : `Starts from ${S(0)} later`;
  if (W.state === 'ended') return `Reached ${S(P.stops.length - 1)}`;
  if (W.state === 'dwell') return `At ${S(W.at)} now`;
  let i = 0; while (i < P.km.length - 2 && W.km > P.km[i + 1]) i++;
  return `Between ${esc(net.stations[P.full[i]].name)} and ${esc(net.stations[P.full[i + 1]].name)}`;
}
