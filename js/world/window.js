/* Joins the screens to the window: what each screen looks out on, and the words about it. */
import { Scene, preview, platform, ride } from './scene.js';
import { WORLDS, ORDER, CLEAN, STYLE_KEYS, light, css, isDark, sun } from './sky.js';
import { Pen, ART, ZONES, coach, COACH } from './art.js';
import { STYLES, BAND, band, trim, rnd } from './styles.js';
import { LOCAL, localPlace, alongLocal, alongFar, farPlace, nearestFar, story } from './places.js';
import { livery } from '../coaches.js';
import { dayOf } from '../engine.js';
import { store, save } from '../store.js';
import { notch } from './sound.js';
import { esc, icon, sheet, reduced, $ } from '../ui.js';

export const ZOOM = [1, 1.12, 1.25];
let scene, box, ro, heard = null; export const world = () => STYLE_KEYS.includes(store.world) ? store.world : ORDER[0];
/* A clean style has no window at all. */
export const clean = () => !WORLDS[world()];
export function open(now) {
  box = $('#scene'); scene = new Scene($('canvas', box), () => (now() - 330) * 60000); const R = document.documentElement;
  scene.onlight = L => { box.style.background = css(L.top); document.querySelector('meta[name=theme-color]').content = `#${L.top.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`; };
  scene.onplace = p => heard?.(p); ro = new ResizeObserver(fit); addEventListener('resize', () => { scene.size(); fit(); }); addEventListener('scroll', seen, { passive: true });
  const g = document.createElement('canvas'), c = g.getContext('2d'); g.width = g.height = 120; const d = c.createImageData(120, 120); for (let i = 0, s = 7; i < d.data.length; i += 4) { s = s * 16807 % 2147483647; d.data[i] = d.data[i + 1] = d.data[i + 2] = s & 1 ? 255 : 30; d.data[i + 3] = s % 15; } c.putImageData(d, 0, 0); R.style.setProperty('--grain', `url(${g.toDataURL()})`);
}
const sky = () => $('main .sky'), seen = () => { const s = sky(); if (clean()) scene.show(false); else if (s) scene.show(scrollY < s.offsetHeight * ZOOM[store.size]); };
function fit() { const s = sky(); if (!s) return; if (clean()) { seen(); return; } box.style.transform = `translateY(${Math.round(s.getBoundingClientRect().height + 24 - scene.H)}px)`; scene.crop(scene.H - 24 - s.getBoundingClientRect().height); seen(); }
/* Called after a screen is drawn: line the window up with its sky. */
export function settle(el) { ro.disconnect(); const s = sky(); if (s) { ro.observe(s); fit(); } if (!scene.o) look(tour()); if (!reduced() && el && !clean()) { const a = $('.sky', el), b = $('.page', el), o = { duration: 380, easing: 'cubic-bezier(.23,1,.32,1)' }; a?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); b?.animate([{ transform: 'translateY(46px)' }, { transform: 'none' }], o); } }
let banded; export const paint = () => { const w = world(); if (clean()) { banded = w; scene.show(false); document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--board').trim(); return; } if (banded !== w) { if (CLEAN[banded]) { scene.fresh(); fit(); } banded = w; const c = document.createElement('canvas'); c.width = 96; c.height = BAND * 2; const g = c.getContext('2d'); g.scale(2, 2); band[w](g); document.documentElement.style.setProperty('--band', `url(${c.toDataURL()})`); } scene.look(w, reduced()); const f = { pop: 'Dhamaka', truck: 'Horn', comic: 'Righteous' }[w]; if (f && !document.fonts.check(`20px ${f}`)) document.fonts.load(`20px ${f}`).then(() => scene.fresh(), () => {}); };   // the page wears the same border as the picture
export const look = o => { heard = null; if (o) scene.set(o); };
export const dark = now => isDark(now);

// ── what to look out on ──
let NET; export const useWorld = n => { NET = n; };
const INDIA = ['Pune', 'Lonavala', 'Ratnagiri', 'Madgaon', 'Udupi', 'Kozhikkode', 'Madurai', 'Bengaluru', 'Hyderabad', 'Varanasi', 'Agra', 'New Delhi', 'Amritsar', 'Jaipur', 'Jaisalmer', 'Vadodara', 'Surat'];
export const india = () => preview('india', [at('CSMT'), ...INDIA.map(n => ({ ...farPlace(n), stn: true }))], 'blue');
export const lineTour = line => preview(`l${line.id}`, line.br[0].map(i => ({ ...localPlace(NET, i), stn: true })), line.freq ? 'metro' : 'cream');
const TOUR = ['CCG', 'MEL', 'GTR', 'MX', 'DDR', 'BA', 'VLP', 'BVI', 'BSR', 'CSMT', 'BY', 'MTN', 'TNA', 'NRL', 'SWDK'];
const at = c => { const i = NET.stations.find(s => s.code === c)?.i; return { ...localPlace(NET, i), stn: true }; };
export const tour = () => preview('tour', TOUR.map(at), 'cream');
/* The way from A to B, as it goes past. */
export function way(a, b, now) {
  const l = NET.departures(a.members, now, now + 1440, b.members)[0]; let P;
  if (l) { const all = alongLocal(NET, l.tr.pat), x = l.tr.pat.km[l.tr.pat.stopAt[l.a]], y = l.tr.pat.km[l.tr.pat.stopAt[l.b]]; P = all.filter(p => p.km >= x && p.km <= y); } else P = [a, b].map(p => ({ ...localPlace(NET, p.members[0]), stn: true }));
  return preview(`way${a.code}${b.code}`, P, l ? livery(NET, l.tr, l.day) : 'cream');
}
export const here = p => ({ ...platform(`here${p.name}`, { ...p, stn: true }, () => []), at: p.lat ? { lat: p.lat, lon: p.lon } : null });
export const placeOf = p => localPlace(NET, p.members[0]);
/* Trains at a platform, at the minutes they are expected. */
/* Every train at the station counts, whichever way it goes. */
export function atPlatform(p, now) { let L = [], when = -9; return platform(`pf${p.code}`, { ...placeOf(p), name: p.name, stn: true }, () => { const t = now(); if (Math.abs(t - when) > .3) { when = t; L = NET.departures(p.members, t - 40, t + 40).map(due).filter(x => x.dep > t - 1 && x.at < t + 1).sort((a, b) => a.at - b.at); } return L; }); }
const due = l => { const t = l.dep + NET.delay(l.tr, l.day); return { at: l.a ? t - .4 : t - 2, dep: t, kind: livery(NET, l.tr, l.day) }; };
/* The real thing: the window moves exactly as the train does. */
const PX = 5400;
export function aboard(tr, day, now) { const places = alongLocal(NET, tr.pat).map(p => ({ ...p, x: p.km * PX })); return ride(`t${tr.id}|${day}`, places, livery(NET, tr, day), ms => NET.where(tr, day, ms / 60000 + 330).km * PX, { cars: tr.fl & 32 ? 15 : 12, reach: 1900 }); }
export function aboardFar(out, t, day) { const L = alongFar(t, NET), S = t.stops, X = [0]; for (let i = 1; i < S.length; i++) X.push(X[i - 1] + Math.max(1, S[i].arr - S[i - 1].dep) * 3300); return ride(`o${t.no}|${day}`, L.map((p, i) => ({ ...p, x: X[i] })), 'blue', ms => { const W = out.at(t, day, ms / 60000 + 330), i = Math.min(S.length - 1, W.i); return X[i] + ((X[i + 1] ?? X[i]) - X[i]) * (W.f || 0); }, { cars: 20, rural: true, reach: 1e9 }); }
export async function whereAmI(net, [a, o]) { const n = net.nearest(a, o, 1)[0]; if (n.km <= 6) return { ...placeOf(n.p), p: n.p, km: n.km, home: true }; const f = nearestFar(a, o); return f.km < n.km ? f : { ...placeOf(n.p), p: n.p, km: n.km, home: n.km < 60 }; }

// ── words and pictures ──
/* One small painting of a place, in the current style. Used for stamps, postcards and the style picker. */
export function picture(c, p, abs, w = world(), o = {}) {
  let W = c.clientWidth || o.w || 300, H = c.clientHeight || o.h || 190, d = Math.min(2, devicePixelRatio || 1); const g = c.getContext('2d'), S = STYLES[w], big = H > 90; c.width = W * d; c.height = H * d; if (!big) { d *= .4; W /= .4; H /= .4; } g.scale(d, d); const L = light(w, abs, p.lat, p.lon), gy = big ? H * .2 : H * .1;
  S.sky(g, W, H - gy, L, L, W * .84, H * .27, 0);
  const A = ART[p.art], name = A ? p.art : { deco: 'necklace', fort: 'csmt', creek: 'creekbridge', salt: 'creekbridge', coast: 'viaduct', village: 'temple', field: 'orchard', forest: 'peaks', hills: 'peaks', ghat: 'ghatline', desert: 'dunes', node: 'cbd', mill: 'mill2' }[p.zone] || 'market', [aw, draw] = ART[name], k = Math.min((W - 8) / (aw + (big ? 70 : 26)), H / (big ? 200 : 186)), pen = new Pen(g, w, L), T = big ? .62 : 0;
  g.save(); g.translate(0, H - gy); pen.haze = pen.haze0 = S.back; if (big) pen.at(0, 0, .8, q => { for (let x = -128; x < W / .8 + 128; x += 128) S.far(q, x, x / 128 + 3, ZONES[p.zone]?.far || 'city', .8); }); pen.haze = pen.haze0 = 0;
  pen.r(0, -gy, W, gy + 1, ZONES[p.zone]?.green && !['city', 'fort', 'town', 'mill'].includes(p.zone) ? 'leaf2' : 'ground', 0, true); pen.at((W - aw * k) / 2, 0, k, q => { draw(q); if (big) { S.tree(q, -22, 74, 4); S.tree(q, aw + 22, 82, 7); } });
  if (big) { pen.at(0, -gy + 5, T, q => { const X = W / T * .8 - COACH; for (let i = 0; i < 4; i++) q.at(X - i * COACH, 0, 1, r => coach(r, 'cream', !i, false)); S.man(q, 0); }); for (const [x, n] of [[.87, 3], [.94, 2]]) pen.at(W * x, -gy + 6, .82, q => S.man(q, n)); trim(pen, 0, -gy + 7, W, 7); if (S.hero) pen.at(W * .22, H * { pop: .305, ink: .34, glide: .52 }[w], H / 300, S.hero[3]); }
  g.restore(); if (w === 'print') { g.strokeStyle = 'rgba(28,40,62,.4)'; g.lineWidth = .7; g.beginPath(); for (let i = 0; i < W * H / 420; i++) { const x = rnd(i) * (W + 20), y = rnd(i + 99) * H - 20, l = H * .3; g.moveTo(x, y); g.lineTo(x - l * .13, y + l); } g.stroke(); }
}
export const windowHtml = (lead = '') => clean() ? '' : `<button class="window" data-act="postcard" data-window data-lead="${lead}"><span class="stamp"><canvas></canvas></span><span data-words></span></button>`;
const KIND = { deco: 'By the sea', mill: 'Old mill country', creek: 'The creek', salt: 'Salt pans', forest: 'Forest', hills: 'Hills', ghat: 'The ghats', field: 'Farms and fields', coast: 'Coconut palms and coast', desert: 'Desert', village: 'Villages', node: 'New city' };
let shown = null;
/* Keep the "out of the window" line in step with the scene. */
export function follow(el, abs, start) { const f = p => { const b = $('[data-window]', el); if (!b || !p || !el.isConnected) return; shown = p; const t = story(p, world()) || KIND[p.zone] || 'Watch the city go by', w = $('[data-words]', b); w.innerHTML = `<span class="swapin" style="display:block;color:inherit;font-size:inherit"><b>${b.dataset.lead ? `${esc(b.dataset.lead)} ` : ''}${esc(p.name)}</b><span>${esc(t)}</span></span>`; picture($('canvas', b), p, bestLight(dayOf(abs()), world()), world(), { w: 38, h: 46 }); }; heard = f; f(start || scene.last || scene.o?.places[0]); }
export function postcard(abs) {
  const p = shown; if (!p) return; const same = p.then === p.now, T = (h, t) => t ? `<div class="tale"><b>${h}</b><span>${esc(t)}</span></div>` : '', a = T(same ? 'Known for' : 'For those who remember', p.then), b = same ? '' : T('These days', p.now);
  const d = sheet(p.name, `<div class="postcard"><canvas></canvas><p>${esc(p.name)}${p.mr ? ` <span class="mr" lang="mr">${esc(p.mr)}</span>` : ''}</p></div>${world() === 'mewar' ? a + b : b + a}${p.code && p.stn !== false && LOCAL[p.code] ? `<a class="btn" href="#/s/${p.code}" data-close>Trains at ${esc(p.name)}</a>` : ''}`, true); picture($('canvas', d), p, abs);
}
/* The styles sit in the finger holes of an old telephone dial. Turn it, and the whole app changes with it.
   First our four picks: the comic strip, truck art, a clean one, a hero. Then the rest. */
export const DIAL = ['comic', 'truck', 'calm', 'pop', 'mewar', 'patta', 'print', 'grid', 'ops', 'ink', 'glide'];
const info = k => WORLDS[k] || CLEAN[k], kindOf = k => CLEAN[k] ? 'Clean and professional' : WORLDS[k].hero ? `With ${WORLDS[k].hero}, our own hero` : 'Drawn by the app';
export const worldPicker = () => `<div class="dialbox"><div class="plate" aria-hidden="true"><i></i></div><div class="dial" role="radiogroup" aria-label="Style">${DIAL.map(k => `<label class="hole"><input type="radio" name="world" value="${k}" ${world() === k ? 'checked' : ''}><span><canvas data-w="${k}"></canvas></span><b class="sr">${info(k).name}. ${kindOf(k)}</b></label>`).join('')}</div><button class="icon turn" data-turn="-1" aria-label="Previous style">${icon('back')}</button><button class="icon turn on" data-turn="1" aria-label="Next style">${icon('go')}</button></div><div class="dialname" aria-live="polite"><b></b><span></span></div>`;
export const sizePicker = () => `<div class="sizes" role="radiogroup" aria-label="Text size">${['Normal', 'Large', 'Largest'].map((n, i) => `<label><input type="radio" name="size" value="${i}" ${store.size === i ? 'checked' : ''}><span><i aria-hidden="true">Aa</i>${n}</span></label>`).join('')}</div>`;
/* `done(style)` is called when the dial comes to rest on a new style. */
export function turnDial(el, day, done) {
  const dial = $('.dial', el), plate = $('.plate i', el), H = [...dial.children], blanks = [-3, -2, -1, 1, 2, 3].map(n => { const b = document.createElement('i'); b.className = 'blank'; b.n = n; dial.append(b); return b; }); let R = 620, at = -1, timer, raf = 0, ready = false;
  paintPicker(el, day); const step = () => H[1].offsetLeft - H[0].offsetLeft, to = (i, smooth) => dial.scrollTo({ left: H[i].offsetLeft + H[i].offsetWidth / 2 - dial.clientWidth / 2, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
  const name = k => { const n = $('.dialname', el), i = DIAL.indexOf(k); n.firstChild.textContent = info(k).name; n.lastChild.textContent = i < 4 ? `Our pick. ${kindOf(k)}` : kindOf(k); };
  function lay() {
    raf = 0; R = plate.parentNode.offsetWidth / 2; const mid = dial.scrollLeft + dial.clientWidth / 2; let best = 0, near = 1e9;
    H.forEach((h, i) => { const x = h.offsetLeft + h.offsetWidth / 2 - mid, c = Math.max(-R * .9, Math.min(R * .9, x)), a = Math.asin(c / R), d = Math.abs(x); if (d < near) { near = d; best = i; } h.children[1].style.transform = `translateY(${(R - Math.sqrt(R * R - c * c)).toFixed(1)}px) rotate(${a.toFixed(3)}rad) scale(${(1.16 - Math.min(1, d / step()) * .28).toFixed(3)})`; });
    blanks.forEach(b => { const home = b.n < 0 ? H[0] : H.at(-1), at0 = home.offsetLeft + home.offsetWidth / 2 + b.n * step(), x = at0 - mid; b.hidden = Math.abs(x) > dial.clientWidth || at0 < 0 || at0 + 40 > dial.scrollWidth + 80; if (b.hidden) return; const c = Math.max(-R * .9, Math.min(R * .9, x)); b.style.left = `${at0}px`; b.style.transform = `translateY(${(R - Math.sqrt(R * R - c * c)).toFixed(1)}px)`; });
    plate.style.transform = `rotate(${(-dial.scrollLeft / R).toFixed(4)}rad)`; if (best === at) return;
    const first = at < 0; at = best; H.forEach((h, i) => h.classList.toggle('on', i === at)); const k = DIAL[at]; name(k); if (first || !ready) return; notch(); H[at].firstChild.checked = true; clearTimeout(timer); timer = setTimeout(() => { if (k !== store.world) change(k, done); }, 110);
  }
  dial.addEventListener('scroll', () => { raf ||= requestAnimationFrame(lay); }, { passive: true });
  dial.addEventListener('change', x => { x.stopPropagation(); to(DIAL.indexOf(x.target.value), true); });
  el.querySelectorAll('[data-turn]').forEach(b => { b.onclick = () => to(Math.max(0, Math.min(H.length - 1, at + +b.dataset.turn)), true); });
  dial.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); clearTimeout(dial.w); dial.w = setTimeout(() => {}, 90); if (!dial.held) { dial.held = true; setTimeout(() => { dial.held = false; }, 170); to(Math.max(0, Math.min(H.length - 1, at + Math.sign(e.deltaY))), true); } } }, { passive: false });
  // a mouse can take hold of the dial and turn it, as a finger does
  dial.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button) return; const x0 = e.clientX, s0 = dial.scrollLeft; let moved = false; const move = m => { if (Math.abs(m.clientX - x0) > 4 && !moved) { moved = true; dial.classList.add('drag'); } if (moved) dial.scrollLeft = s0 - (m.clientX - x0); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (moved) { dial.classList.remove('drag'); to(at, true); dial.addEventListener('click', c => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true }); setTimeout(() => dial.dispatchEvent(new Event('settled')), 0); } }; addEventListener('pointermove', move); addEventListener('pointerup', up); });
  new ResizeObserver(() => { if (at >= 0) to(at); lay(); }).observe(dial); to(DIAL.indexOf(world())); lay(); ready = true;
}
/* The old picture stays for a moment and opens like a shutter onto the new one. */
function change(k, done) {
  let old = null; if (!reduced() && !clean()) { const c = scene.el, o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); old = document.createElement('div'); old.className = 'oldscene'; old.style.cssText = `transform:${box.style.transform};left:${box.offsetLeft}px`; old.append(o); box.after(old); }
  save({ world: k }); done(k); if (old) old.animate([{ opacity: 1, clipPath: 'circle(120% at 50% 100%)' }, { opacity: 1, clipPath: 'circle(0% at 50% 100%)' }], { duration: 520, easing: 'cubic-bezier(.77,0,.175,1)' }).finished.finally(() => old.remove());
}
/* Small pictures are always painted in each style's best light, so they can be made out at night too. */
const bestLight = (day, w) => { const s = sun(day); return day * 1440 + { comic: s.noon, mewar: s.noon, patta: s.noon, truck: s.set - 40, print: s.rise + 100, pop: s.noon, ink: s.set + 120, glide: s.set - 30 }[w]; };
export function paintPicker(el, day) { el.querySelectorAll('canvas[data-w]').forEach(c => { const k = c.dataset.w; if (CLEAN[k]) sample(c, CLEAN[k].c); else picture(c, LOCAL_ART[k], bestLight(day, k), k); }); }
const LOCAL_ART = { comic: { art: 'cinema', zone: 'fort' }, mewar: { art: 'csmt', zone: 'town' }, patta: { art: 'gateway', zone: 'town' }, truck: { art: 'sealink', zone: 'creek' }, print: { art: 'howrah', zone: 'creek' }, pop: { art: 'market', zone: 'town' }, ink: { art: 'csmt', zone: 'fort' }, glide: { art: 'necklace', zone: 'deco' } };
/* A clean style previews itself: a small screen with a header, times and platforms. */
function sample(c, [head, on, page, card, ink, quiet, act, r]) {
  const W = c.clientWidth || 96, H = c.clientHeight || 96, d = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d'), wide = W > 240, box = (x, y, w, h, f, q = 0) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, q); g.fill(); }, say = (t, x, y, px, f, w = 700) => { g.fillStyle = f; g.font = `${w} ${px}px Anek, sans-serif`; g.fillText(t, x, y); };
  c.width = W * d; c.height = H * d; g.scale(d, d); box(0, 0, W, H, page); const top = Math.round(H * .24), rh = (H - top - 8) / 3, m = wide ? 14 : 8; box(0, 0, W, top, head); say('Borivali → Churchgate', m, top * .66, wide ? 17 : 11.5, on);
  [['10:33', 'Fast', '4'], ['10:36', 'Slow', '1'], ['10:41', 'Fast', '5']].forEach(([t, k, p], i) => { const y = top + 5 + i * rh, x = r ? m : 0, h = rh - (r ? 4 : 0); box(x, y, W - 2 * x, h, card, r); if (!r) box(m, y + rh - 1, W - 2 * m, 1, quiet + '66'); const b = y + h / 2 + (wide ? 6 : 4.500); say(t, m + (r ? 7 : 0), b, wide ? 18 : 13, ink); say(k, m + (wide ? 72 : 48), b - .5, wide ? 14 : 10.500, quiet, 600); const z = Math.min(h - 5, wide ? 26 : 17), px = W - m - z - (r ? 5 : 0); box(px, y + (h - z) / 2, z, z, i ? quiet + '40' : act, r * .5); g.textAlign = 'center'; say(p, px + z / 2, b - .5, wide ? 15 : 11, i ? ink : head === '#0b0f12' ? '#17120a' : '#ffffff'); g.textAlign = 'left'; });
}
