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
export const india = () => preview('india', [...(NET.city?.tour ? [] : [at('CSMT')]), ...INDIA.map(n => ({ ...farPlace(n), stn: true }))], 'blue');
export const lineTour = line => preview(`l${line.id}`, line.br[0].map(i => ({ ...localPlace(NET, i), stn: true })), line.freq ? 'metro' : 'cream');
const TOUR = ['CCG', 'MEL', 'GTR', 'MX', 'DDR', 'BA', 'VLP', 'BVI', 'BSR', 'CSMT', 'BY', 'MTN', 'TNA', 'NRL', 'SWDK'];
const at = c => { const i = NET.stations.find(s => s.code === c)?.i; return { ...localPlace(NET, i), stn: true }; };
export const tour = () => preview('tour', NET.city?.tour ? NET.city.tour.map(n => ({ ...farPlace(n), stn: true })) : TOUR.map(at), 'cream');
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
  let W = c.clientWidth || o.w || 300, H = c.clientHeight || o.h || 190, d = o.d || Math.min(2, devicePixelRatio || 1); const g = c.getContext('2d'), S = STYLES[w], big = H > 90; c.width = W * d; c.height = H * d; if (!big) { d *= .4; W /= .4; H /= .4; } g.scale(d, d); const L = light(w, abs, p.lat, p.lon), gy = big ? H * .2 : H * .1;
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
/* The place for a shared picture: what the window shows now, or the city it goes to. */
export const shareSpot = s => shown || farPlace(s.to) || india().places?.[0] || { art: 'csmt', zone: 'fort', name: s.to, lat: 19, lon: 72.8 };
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
/* `done(style)` is called when the dial comes to rest on a new style. The dial has no end: the same styles stand
   again before the first and after the last, and once it rests it moves, unseen, back to the middle set. */
export function turnDial(el, day, done) {
  const dial = $('.dial', el), plate = $('.plate i', el), real = [...dial.children], N = real.length; paintPicker(el, day);
  const copy = h => { const c = document.createElement('div'), s = document.createElement('span'), k = document.createElement('canvas'), o = h.querySelector('canvas'); c.className = 'hole copy'; c.setAttribute('aria-hidden', 'true'); k.width = o.width; k.height = o.height; k.getContext('2d').drawImage(o, 0, 0); s.append(k); c.append(s); return c; };
  dial.prepend(...real.map(copy)); dial.append(...real.map(copy)); const H = [...dial.children], hub = H.map(h => h.querySelector('span')); let R = 620, at = -1, timer, rest, raf = 0, ready = false, aim = '', due = '';
  const step = () => H[1].offsetLeft - H[0].offsetLeft, where = i => H[i].offsetLeft + H[i].offsetWidth / 2 - dial.clientWidth / 2, to = (i, smooth) => { if (smooth) aim = DIAL[i % N]; dial.scrollTo({ left: where(i), behavior: smooth && !reduced() ? 'smooth' : 'auto' }); };
  const name = k => { const n = $('.dialname', el), i = DIAL.indexOf(k); n.firstChild.textContent = info(k).name; n.lastChild.textContent = i < 4 ? `Our pick. ${kindOf(k)}` : kindOf(k); };
  const home = () => { if (dial.classList.contains('drag') || at < 0) return; const i = N + at % N; if (i !== at) { dial.style.scrollSnapType = 'none'; dial.scrollLeft += where(i) - where(at); at = i; lay(); requestAnimationFrame(() => { dial.style.scrollSnapType = ''; }); } };
  /* Taken off the screen, the dial has no width and its middle means nothing: never choose a style from it.
     A style that was tapped but still on its way to the middle is kept. */
  function lay() {
    raf = 0; if (!dial.isConnected) { eye.disconnect(); clearTimeout(timer); const k = aim || due; if (ready && k && k !== store.world) { save({ world: k }); dispatchEvent(new Event('style')); } return; } if (!dial.clientWidth) return; R = plate.parentNode.offsetWidth / 2; const mid = dial.scrollLeft + dial.clientWidth / 2; let best = 0, near = 1e9;
    H.forEach((h, i) => { const x = h.offsetLeft + h.offsetWidth / 2 - mid, c = Math.max(-R * .9, Math.min(R * .9, x)), a = Math.asin(c / R), d = Math.abs(x); if (d < near) { near = d; best = i; } if (d < dial.clientWidth) hub[i].style.transform = `translateY(${(R - Math.sqrt(R * R - c * c)).toFixed(1)}px) rotate(${a.toFixed(3)}rad) scale(${(1.16 - Math.min(1, d / step()) * .28).toFixed(3)})`; });
    plate.style.transform = `rotate(${(-dial.scrollLeft / R).toFixed(4)}rad)`; if (best === at) return;
    const first = at < 0, old = DIAL[at % N]; at = best; H.forEach((h, i) => h.classList.toggle('on', i === at)); const k = DIAL[at % N]; name(k); if (first || !ready || k === old) return; notch(); real[at % N].firstChild.checked = true; due = k; clearTimeout(timer); timer = setTimeout(() => { if (k !== store.world) change(k, done); due = ''; if (k === aim) aim = ''; }, 110);
  }
  dial.addEventListener('pointerdown', () => { aim = ''; }, { capture: true });      // a hand on the dial decides from here
  dial.addEventListener('scroll', () => { raf ||= requestAnimationFrame(lay); clearTimeout(rest); rest = setTimeout(home, 260); }, { passive: true });
  dial.addEventListener('change', x => { x.stopPropagation(); to(N + DIAL.indexOf(x.target.value), true); });
  dial.addEventListener('click', e => { const c = e.target.closest('.copy'); if (c) to(H.indexOf(c), true); });
  const turn = d => to(Math.max(0, Math.min(H.length - 1, at + d)), true);
  el.querySelectorAll('[data-turn]').forEach(b => { b.onclick = () => turn(+b.dataset.turn); });
  dial.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); if (!dial.held) { dial.held = true; setTimeout(() => { dial.held = false; }, 170); turn(Math.sign(e.deltaY)); } } }, { passive: false });
  // a mouse can take hold of the dial and turn it, as a finger does
  dial.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button) return; const x0 = e.clientX, s0 = dial.scrollLeft; let moved = false; const move = m => { if (Math.abs(m.clientX - x0) > 4 && !moved) { moved = true; dial.classList.add('drag'); } if (moved) dial.scrollLeft = s0 - (m.clientX - x0); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (moved) { dial.classList.remove('drag'); to(at, true); const stop = c => { c.preventDefault(); c.stopPropagation(); }; dial.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => dial.removeEventListener('click', stop, { capture: true }), 60); } }; addEventListener('pointermove', move); addEventListener('pointerup', up); });
  const eye = new ResizeObserver(() => { if (at >= 0 && dial.clientWidth) to(at); lay(); }); eye.observe(dial); to(N + DIAL.indexOf(world())); lay(); ready = true;
}
/* The old picture stays for a moment and opens like a shutter onto the new one. */
function change(k, done) {
  let old = null; if (!reduced() && !clean()) { const c = scene.el, o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); old = document.createElement('div'); old.className = 'oldscene'; old.style.cssText = `transform:${box.style.transform};left:${box.offsetLeft}px`; old.append(o); box.after(old); }
  save({ world: k }); done(k); if (old) old.animate([{ opacity: 1, clipPath: 'circle(120% at 50% 100%)' }, { opacity: 1, clipPath: 'circle(0% at 50% 100%)' }], { duration: 520, easing: 'cubic-bezier(.77,0,.175,1)' }).finished.finally(() => old.remove());
}
/* Small pictures are always painted in each style's best light, so they can be made out at night too. */
const bestLight = (day, w) => { const s = sun(day); return day * 1440 + { comic: s.noon, mewar: s.noon, patta: s.noon, truck: s.set - 40, print: s.rise + 100, pop: s.noon, ink: s.set + 120, glide: s.set - 30 }[w]; };
export function paintPicker(el, day) { el.querySelectorAll('canvas[data-w]').forEach(c => { const k = c.dataset.w; if (CLEAN[k]) sample(c, CLEAN[k].c, k); else picture(c, LOCAL_ART[k], bestLight(day, k), k); }); }
const LOCAL_ART = { comic: { art: 'cinema', zone: 'fort' }, mewar: { art: 'csmt', zone: 'town' }, patta: { art: 'gateway', zone: 'town' }, truck: { art: 'sealink', zone: 'creek' }, print: { art: 'howrah', zone: 'creek' }, pop: { art: 'market', zone: 'town' }, ink: { art: 'csmt', zone: 'fort' }, glide: { art: 'necklace', zone: 'deco' } };
/* The clean styles have an emblem each, drawn to sit in the middle of a round hole: a train head-on,
   a page of the timetable, and a signal diagram. */
function sample(c, [head, on, page, card, ink, quiet, act], k) {
  const W = c.clientWidth || 96, d = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d'), box = (x, y, w, h, f, q = 0) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, q); g.fill(); }, dot = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  c.width = c.height = W * d; g.scale(d * W / 100, d * W / 100);
  if (k === 'calm') {
    box(0, 0, 100, 100, act); box(30, 22, 40, 48, '#fff', 11); box(35, 31, 30, 17, act, 4); g.fillStyle = '#fff'; g.fillRect(49, 31, 2, 17); box(43, 25.500, 14, 2.500, act, 1.200); dot(38.500, 58.500, 3.200, act); dot(61.500, 58.500, 3.200, act);
    g.strokeStyle = '#fff'; g.lineWidth = 3.600; g.lineCap = 'round'; g.beginPath(); g.moveTo(39, 74); g.lineTo(33, 82); g.moveTo(61, 74); g.lineTo(67, 82); g.moveTo(37.500, 78); g.lineTo(62.500, 78); g.stroke();
  } else if (k === 'grid') {
    box(0, 0, 100, 100, page); box(0, 0, 100, 34, act); g.fillStyle = '#fff'; g.font = '800 19px Anek, sans-serif'; g.textAlign = 'center'; g.fillText('10:36', 50, 28);
    for (let i = 0; i < 4; i++) { const y = 43 + i * 13; box(20, y, 17, 5.500, ink); box(43, y, [30, 24, 34, 18][i], 5.500, quiet); box(0, y + 8.800, 100, 1, ink); }
  } else {
    box(0, 0, 100, 100, '#0f181d'); g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; const way = (s, P) => { g.strokeStyle = s; g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
    way('#5f7680', [[-4, 36], [104, 36]]); way('#5f7680', [[-4, 64], [104, 64]]); way('#ffb52e', [[-4, 64], [32, 64], [60, 36], [104, 36]]); for (const [x, y, f] of [[22, 36, '#5f7680'], [22, 64, '#ffb52e'], [78, 36, '#ffb52e'], [78, 64, '#5f7680']]) { dot(x, y, 7, f); dot(x, y, 3.400, '#0f181d'); }
  }
}
