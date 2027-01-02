/* A picture to send: the place, the trip, where the train is, and where to get the app. Drawn here, on the phone.
   It never holds a ticket number or a seat. */
import { esc, icon, sheet, toast, $, T, TT, mins, dateShort } from './ui.js';
import { picture, clean, world, shareSpot } from './world/window.js';
import { dayOf, dateOf } from './engine.js';
const HOME = 'https://oshwetank.github.io/TrainTrack/';
export const farLink = (no, day, a, b) => `${HOME}#/o/${no}/${day}${a && b ? `/${a}/${b}` : ''}`;
/* By station and minute, not by our own list number, which changes with every timetable. */
export const localLink = (a, b, dep) => `${HOME}#/w/${a}/${b}/${Math.round(dep)}`;
/* Where a train is, told by the stations it stops at. A station it only runs through is never named: it means nothing to somebody waiting.
   `S`: every stop with `n`, `arr`, `dep` in minutes, `real` (when it truly left) and `pf`. `W`: where it is now. `b`: the stop the trip ends at. */
export function halts(S, W, late, now, b = S.length - 1) {
  const i = W.i, N = S[i + 1], L = S[i]; if (!N || (W.state !== 'moving' && W.state !== 'dwell')) return {};
  const here = W.state === 'dwell', at = Math.max(now, N.arr + late), left = L.real ?? L.dep + late;
  return { pos: here ? `At ${L.n} now` : `Between ${L.n} and ${N.n}`, pill: here ? `At ${L.n}` : `Next stop in ${mins(at - now)}`,
    last: { n: L.n, t: here ? Math.max(now, L.dep + late) : left, here, sure: !here && L.real != null, ago: Math.max(0, now - left) }, next: { n: N.n, t: at, in: at - now, stay: i + 1 < S.length - 1 ? Math.max(0, N.dep - N.arr) : 0, pf: N.pf || '', end: i + 1 === b } };
}
const LINE = { cream: '#6b3f94', silver: '#1f6fb8', pink: '#b0206a', blue: '#24518c' };
const logo = globalThis.Image ? new Image() : {}, ready = () => { logo.src ||= 'icons/icon-192.png'; return logo.decode?.().catch(() => {}); };   // fetched only when somebody shares
function fit(g, text, w, size, font, weight = 700) { do { g.font = `${weight} ${size}px ${font}`; if (g.measureText(text).width <= w) return size; size -= 2; } while (size > 22); return size; }
const cut = (g, t, w) => { if (g.measureText(t).width <= w) return t; while (t.length > 2 && g.measureText(`${t}…`).width > w) t = t.slice(0, -1); return `${t.trim()}…`; };
function front(g, x, y, s, c) {                                            // the train, head-on, in a round badge
  g.save(); g.translate(x, y); g.scale(s, s); const R = (a, b, w, h, r, f) => { g.fillStyle = f; g.beginPath(); g.roundRect(a, b, w, h, r); g.fill(); }, k = g.createRadialGradient(-6, -8, 2, 0, 0, 22); k.addColorStop(0, '#ffffff66'); k.addColorStop(1, '#00000030');
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fill(); g.fillStyle = k; g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fill();
  R(-8, -11, 16, 20, 4, '#fbf4e2'); R(-6, -8, 12, 8, 1.6, '#1d2740'); R(-8, 2, 16, 2, 0, c); for (const q of [-4.4, 4.4]) { g.fillStyle = '#ffc531'; g.beginPath(); g.arc(q, 6, 1.6, 0, 7); g.fill(); } g.strokeStyle = '#fbf4e2'; g.lineWidth = 1.8; g.lineCap = 'round'; g.beginPath(); g.moveTo(-5, 10); g.lineTo(-8, 14); g.moveTo(5, 10); g.lineTo(8, 14); g.stroke(); g.restore();
}
export function card(c, s, abs) {
  const W = 1080, H = 1350, g = c.getContext('2d'), mid = [s.last && s.last.n !== s.from && [s.last.n, s.last.t, s.last.here ? 'Here now, leaves' : 'Last stop, left'], s.next && !s.next.end && [s.next.n, s.next.t, `Next stop, in ${mins(s.next.in)}`]].filter(Boolean), top = 610 - mid.length * 92, C = LINE[s.kind], ink = '#151d33', soft = '#5a6278', paper = '#fffaf0', css = getComputedStyle(document.documentElement), body = css.getPropertyValue('--sans').trim() || getComputedStyle(document.body).fontFamily, head = $('main h1') ? getComputedStyle($('main h1')).fontFamily : body; c.width = W; c.height = H;
  if (clean()) { const k = g.createLinearGradient(0, 0, W, top); k.addColorStop(0, '#0f2742'); k.addColorStop(1, C); g.fillStyle = k; g.fillRect(0, 0, W, top); g.strokeStyle = '#ffffff30'; g.lineWidth = 10; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, 120 + i * 92); g.lineTo(560 - i * 60, 120 + i * 92); g.lineTo(760 - i * 60, i * 92 - 80); g.stroke(); } front(g, W / 2, 285, 8.4, C); }
  else { const p = document.createElement('canvas'); picture(p, shareSpot(s), abs, world(), { w: 540, h: 290, d: 2 }); g.drawImage(p, 0, 0, W, 580); }
  // the ticket
  g.fillStyle = paper; g.beginPath(); g.roundRect(0, top - 40, W, H, [48, 48, 0, 0]); g.fill();
  g.fillStyle = C; g.font = `700 36px ${body}`; const pill = cut(g, s.pill || s.pos, 640), pw = g.measureText(pill).width + 118; g.beginPath(); g.roundRect(56, top - 88, pw, 92, 46); g.fill(); front(g, 104, top - 42, 1.75, C); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(pill, 152, top - 40);
  g.textBaseline = 'alphabetic'; const side = (n, y, t, w) => { g.fillStyle = soft; g.font = `600 30px ${body}`; g.fillText(w, 170, y - 62); g.fillStyle = ink; const z = fit(g, n, 600, 66, head); g.font = `700 ${z}px ${head}`; g.fillText(n, 170, y); g.textAlign = 'right'; g.font = `700 60px ${body}`; g.fillText(t, W - 64, y); g.textAlign = 'left'; };
  const gap = mid.length > 1 ? 144 : mid.length ? 164 : 200, y1 = top + 150, y2 = y1 + gap * (mid.length + 1), X = 100, a = y1 - 22, b = y2 - 22; side(s.from, y1, TT(s.dep), 'From'); side(s.to, y2, TT(s.arr), s.next?.end ? `To, in ${mins(s.next.in)}` : 'To'); mid.forEach(([n, t, w], j) => side(n, y1 + gap * (j + 1), TT(t), w));
  /* the train stands between its last stop and its next, as far along as it really is */
  const k0 = s.last && s.last.n !== s.from ? 1 : 0, leg = s.last?.here ? 0 : s.leg ?? 0, at = s.next ? a + gap * (k0 + leg) : a + (b - a) * s.f;
  g.lineWidth = 14; g.lineCap = 'round'; g.strokeStyle = '#c9ccd6'; g.beginPath(); g.moveTo(X, a); g.lineTo(X, b); g.stroke(); g.strokeStyle = C; g.beginPath(); g.moveTo(X, at); g.lineTo(X, b); g.stroke();
  for (const y of [a, ...mid.map((_, j) => a + gap * (j + 1)), b]) { g.fillStyle = paper; g.beginPath(); g.arc(X, y, y === a || y === b ? 19 : 14, 0, 7); g.fill(); g.strokeStyle = ink; g.lineWidth = 9; g.stroke(); } if (s.going) front(g, X, at, 1.9, C);
  g.strokeStyle = '#cfc7b4'; g.lineWidth = 3; g.setLineDash([12, 12]); g.beginPath(); const low = y2 + 54; g.moveTo(56, low); g.lineTo(W - 56, low); g.stroke(); g.setLineDash([]);
  g.fillStyle = ink; g.font = `600 36px ${body}`; g.fillText(cut(g, `${s.title}. ${s.note}`, W - 120), 60, low + 62); g.fillStyle = soft; g.font = `500 30px ${body}`; const d = dateOf(dayOf(abs)); g.fillText(`Sent ${TT(abs)}, ${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}`, 60, low + 108);
  g.fillStyle = ink; g.fillRect(0, H - 160, W, 160); if (logo.complete && logo.naturalWidth) g.drawImage(logo, 56, H - 128, 96, 96); g.fillStyle = '#fff'; g.font = `800 46px ${body}`; g.fillText('RailVega', 178, H - 82); g.fillStyle = '#d5dbea'; g.font = `500 29px ${body}`; g.fillText('India’s trains in one free app', 178, H - 40); g.textAlign = 'right'; g.fillStyle = '#ffd34d'; g.font = `700 29px ${body}`; g.fillText('oshwetank.github.io/TrainTrack', W - 56, H - 62); g.textAlign = 'left';
}
export function words(s) {
  const { last: a, next: b } = s, L = [`${s.title}${s.sub ? ` (${s.sub})` : ''}`, `${s.from} ${TT(s.dep)} → ${s.to} ${TT(s.arr)}${dayOf(s.arr) > dayOf(s.dep) ? `, ${dateShort(dayOf(s.arr))}` : ''}`, `${s.pos}. ${s.note}.`];
  if (a && b) L.push('', a.here ? `Leaves ${a.n}: about ${TT(a.t)}` : `Last stop: ${a.n}, left ${a.sure ? 'at' : 'about'} ${TT(a.t)}${a.ago >= 1 ? ` (${mins(a.ago)} ago)` : ''}`,
    `Next stop: ${b.n}, about ${TT(b.t)} (in ${mins(b.in)})${b.pf ? `, platform ${b.pf}` : ''}${b.stay ? `, stops ${mins(b.stay)}` : ''}`, ...(b.end ? [] : [`Reaches ${s.to}: about ${TT(s.arr)} (in ${mins(s.arr - s.now)})`]), '');
  return L.concat(`Follow it here: ${s.link}`).join('\n');
}
export async function share(s, abs) {
  s.now = abs; const text = words(s), P = window.Capacitor?.Plugins?.Phone, d = sheet('Share this trip', `<div class="sharecard"><canvas role="img" aria-label="A picture of your trip: ${esc(s.from)} to ${esc(s.to)}, ${esc(s.pos)}"></canvas></div><button class="btn main" data-send disabled>${icon('send')}Send picture</button><button class="btn" data-copy>Copy message and link</button><p class="small muted">It shows this moment. The link opens the train itself, so they can follow it.</p>`, true), c = $('canvas', d), b = $('[data-send]', d);
  await Promise.race([Promise.all([document.fonts?.ready, ready()]), new Promise(r => setTimeout(r, 900))]); if (!d.isConnected) return; card(c, s, abs);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); if (!blob) return; const file = new File([blob], 'my-train.jpg', { type: 'image/jpeg' }), can = P?.share || navigator.canShare?.({ files: [file] }); b.disabled = false; if (!can) b.innerHTML = `${icon('down')}Save picture`;
  b.onclick = async () => {
    try {
      if (P?.share) await P.share({ text, image: await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(blob); }) });
      else if (can) await navigator.share({ files: [file], text }); else { download(blob, 'my-train.jpg'); navigator.clipboard?.writeText(text).catch(() => {}); toast('Picture saved. The message is copied too.'); }
      d.close();
    } catch (e) { if (e.name !== 'AbortError') toast('Could not share from here. Copy the message instead.'); }
  };
  $('[data-copy]', d).onclick = async () => { try { await navigator.clipboard.writeText(text); d.close(); toast('Copied. Paste it in any chat.'); } catch { try { await navigator.share({ text }); } catch { /* not now */ } } };
}
export function download(blob, name) { const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
