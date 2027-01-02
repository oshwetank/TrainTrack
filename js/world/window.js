/* Joins the screens to the window: what each screen looks out on, and the words about it. */
import { Scene, preview, platform, ride } from './scene.js';
import { WORLDS, ORDER, CLEAN, CLOTH, STYLE_KEYS, light, css, isDark, sun } from './sky.js';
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
export const clean = () => !WORLDS[world()]; export const cloth = () => CLOTH[world()];
export function open(now) {
  box = $('#scene'); scene = new Scene($('canvas', box), () => (now() - 330) * 60000); const R = document.documentElement;
  scene.onlight = L => { box.style.background = css(L.top); document.querySelector('meta[name=theme-color]').content = `#${L.top.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`; };
  scene.onplace = p => heard?.(p); ro = new ResizeObserver(fit); addEventListener('resize', () => { scene.size(); fit(); }); addEventListener('scroll', seen, { passive: true });
  const g = document.createElement('canvas'), c = g.getContext('2d'); g.width = g.height = 120; const d = c.createImageData(120, 120); for (let i = 0, s = 7; i < d.data.length; i += 4) { s = s * 16807 % 2147483647; d.data[i] = d.data[i + 1] = d.data[i + 2] = s & 1 ? 255 : 30; d.data[i + 3] = s % 15; } c.putImageData(d, 0, 0); R.style.setProperty('--grain', `url(${g.toDataURL()})`);
}
const sky = () => $('main .sky'), seen = () => { const s = sky(); if (clean()) scene.show(false); else if (s) scene.show(scrollY < s.offsetHeight * ZOOM[store.size]); };
function fit() { const s = sky(); if (!s) return; if (clean()) { seen(); return; } box.style.transform = `translateY(${Math.round(s.getBoundingClientRect().height + 24 - scene.H)}px)`; scene.crop(scene.H - 24 - s.getBoundingClientRect().height); seen(); }
/* Called after a screen is drawn: line the window up with its sky. */
/* `way`: 1 when going deeper, -1 when coming back, 0 between the tabs. The page moves the way you did. */
export function settle(el, way = 0) {
  ro.disconnect(); const s = sky(); if (s) { ro.observe(s); fit(); } else scene.show(false);   /* no window on this screen: paint nothing behind it */
  if (!scene.o) look(tour()); if (reduced() || !el) return;
  const a = $('.sky', el), b = $('.page', el), out = 'cubic-bezier(.22,1,.36,1)'; a?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
  b?.animate([{ opacity: .2, transform: way ? `translateX(${way * 34}px)` : 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: way ? 300 : 240, easing: out });
}
let banded; export const paint = () => { const w = world(); if (clean()) { banded = w; const b = cloth(), R = document.documentElement.style; if (b) { R.setProperty('--weave', `url("${b.band}")`); R.setProperty('--weft', `url("${b.page}")`); R.setProperty('--wh', `${b.h}px`); } scene.show(false); document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--board').trim(); return; } if (banded !== w) { if (CLEAN[banded]) { scene.fresh(); fit(); } banded = w; const c = document.createElement('canvas'); c.width = 96; c.height = BAND * 2; const g = c.getContext('2d'); g.scale(2, 2); band[w](g); document.documentElement.style.setProperty('--band', `url(${c.toDataURL()})`); } scene.look(w, reduced()); const f = { pop: 'Dhamaka', truck: 'Horn', comic: 'Righteous' }[w]; if (f && !document.fonts.check(`20px ${f}`)) document.fonts.load(`20px ${f}`).then(() => scene.fresh(), () => {}); };   // the page wears the same border as the picture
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
/* Pictures painted once are kept in ordinary memory: a screen of them must not each hold a part of the phone's graphics chip. */
const STILL = { willReadFrequently: true };
export function picture(c, p, abs, w = world(), o = {}) {
  let W = c.clientWidth || o.w || 300, H = c.clientHeight || o.h || 190, d = o.d || Math.min(2, devicePixelRatio || 1); const g = c.getContext('2d', STILL), S = STYLES[w], big = H > 90; c.width = W * d; c.height = H * d; if (!big) { d *= .4; W /= .4; H /= .4; } g.scale(d, d); const L = light(w, abs, p.lat, p.lon), gy = big ? H * .2 : H * .1;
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
/* The wall of posters on the very first screen: one place each, one style each. */
const POSTER = { mumbai: ['glide', 'CSMT'], delhi: ['mewar', 'New Delhi'], bengaluru: ['comic', 'Bengaluru'], india: ['truck', 'Lonavala'] };
export function posters(el, day) { el.querySelectorAll('canvas[data-poster]').forEach(c => { const [w, n] = POSTER[c.dataset.poster], p = farPlace(n) || { art: 'csmt', zone: 'fort', name: n, lat: 18.94, lon: 72.83 }; picture(c, p, w === 'glide' ? bestLight(day, w) : w === 'truck' ? bestLight(day, w) : bestLight(day, 'mewar'), w, { d: Math.min(3, devicePixelRatio || 1) }); c.classList.add('on'); }); }
/* Small pictures of where a route goes. The clean and woven styles borrow a painter for these. */
export function thumbs(el, abs, place) { el.querySelectorAll('canvas[data-pic]').forEach((c, i) => { const w = clean() ? ['glide', 'mewar', 'truck', 'comic'][i % 4] : world(), p = place(c.dataset.pic); if (p) picture(c, placeOf(p), bestLight(dayOf(abs), w), w, { w: 52, h: 52, d: Math.min(3, devicePixelRatio || 1) }); }); }
/* Choosing a style: small pictures of the app itself, each as it would really look. */
export const GROUPS = [['Woven', ['indigo', 'silk', 'deco', 'chikan']], ['Painted', ['glide', 'mewar', 'truck', 'comic', 'print', 'patta', 'pop', 'ink']], ['Clean', ['board', 'calm', 'grid', 'ops']]];
/* On the first screen they come mixed, the richest first, so that none is tucked away behind a tab. */
export const START = 'indigo', PICKS = ['indigo', 'mewar', 'silk', 'glide', 'board', 'deco', 'truck', 'chikan', 'comic', 'calm', 'print', 'patta', 'grid', 'pop', 'ops', 'ink'];
const kind = k => GROUPS.find(g => g[1].includes(k))[0];
export const info = k => WORLDS[k] || CLEAN[k];
const tile = (k, rail) => `<label class="tile"><input type="radio" name="world" value="${k}" ${world() === k ? 'checked' : ''}><span class="shot"><canvas data-w="${k}"></canvas>${icon('check')}</span><b>${info(k).name}</b>${rail ? `<small>${kind(k)}</small>` : ''}</label>`;
/* `rail`: one row that slides sideways, for the first screen. Otherwise everything at once, by kind. */
export const worldPicker = rail => rail ? `<div class="tiles slide" role="radiogroup" aria-label="Style">${PICKS.map(k => tile(k, true)).join('')}</div>` : `<div role="radiogroup" aria-label="Style" class="allkinds">${GROUPS.map(([n, L]) => `<h3>${n}</h3><div class="tiles">${L.map(k => tile(k)).join('')}</div>`).join('')}</div><p class="small muted" data-about aria-live="polite">${about(world())}</p>`;
export const about = k => `<b>${info(k).name}.</b> ${info(k).line}. From: ${info(k).from}.`;
export const sizePicker = () => `<div class="sizes" role="radiogroup" aria-label="Text size">${['Normal', 'Large', 'Largest'].map((n, i) => `<label><input type="radio" name="size" value="${i}" ${store.size === i ? 'checked' : ''}><span><i aria-hidden="true">Aa</i>${n}</span></label>`).join('')}</div>`;
/* `done(style)` is called when another style is chosen. */
export function pickWorld(el, day, done) {
  const box = $('.tiles', el), row = box.classList.contains('slide') ? box : null; let xy = null; paintPicker(el, day);
  el.addEventListener('pointerdown', e => { if (e.target.closest('.tile')) xy = [e.clientX, e.clientY]; }, { passive: true });
  el.addEventListener('change', e => { if (e.target.name !== 'world') return; e.stopImmediatePropagation(); const k = e.target.value; if (k === store.world) return; notch(); change(k, done, xy); xy = null; const a = $('[data-about]', el); if (a) a.innerHTML = about(k); if (row) middle(e.target.parentNode, true); });
  if (!row) return; const to = (x, smooth) => row.scrollTo({ left: x, behavior: smooth && !reduced() ? 'smooth' : 'auto' }), middle = (t, smooth) => to(t.offsetLeft - (row.clientWidth - t.offsetWidth) / 2, smooth);
  row.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && row.scrollWidth > row.clientWidth) { e.preventDefault(); row.scrollLeft += e.deltaY; } }, { passive: false });
  row.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button) return; const x0 = e.clientX, s0 = row.scrollLeft; let moved = false; const move = m => { if (Math.abs(m.clientX - x0) > 5) moved = true; if (moved) row.scrollLeft = s0 - (m.clientX - x0); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (moved) { const stop = c => { c.preventDefault(); c.stopPropagation(); }; row.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => row.removeEventListener('click', stop, { capture: true }), 60); } }; addEventListener('pointermove', move); addEventListener('pointerup', up); });
  middle($('input:checked', row).parentNode);
}
/* The new look opens out from the place that was touched. A browser that cannot do this just changes at once. */
let shift = null, shiftAt = -1e4;
function change(k, done, xy) {
  save({ world: k }); const go = () => done(store.world), fast = performance.now() - shiftAt < 700; shiftAt = performance.now();   // tapping quickly through styles: each one at once, without the opening circle
  if (fast || reduced() || !document.startViewTransition || document.hidden) { shift?.skipTransition(); go(); return; }
  const R = document.documentElement, [x, y] = xy || [innerWidth / 2, innerHeight / 2], r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), t = shift = document.startViewTransition(go), off = () => {}; R.dataset.shift = '1';
  t.updateCallbackDone.catch(off); t.ready.then(() => R.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 440, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' }), off); t.finished.catch(off).finally(() => { if (shift === t) { shift = null; delete R.dataset.shift; } });
}
/* Small pictures are always painted in each style's best light, so they can be made out at night too. */
const bestLight = (day, w) => { const s = sun(day); return day * 1440 + { comic: s.noon, mewar: s.noon, patta: s.noon, truck: s.set - 40, print: s.rise + 100, pop: s.noon, ink: s.set + 120, glide: s.set - 30 }[w]; };
export function paintPicker(el, day) { el.querySelectorAll('canvas[data-w]').forEach(c => mini(c, c.dataset.w, day)); }
const PAGE = { comic: ['#d3e5f0', '#fffdf6', '#17171c', '#c62820'], mewar: ['#f1dfb4', '#fdf5df', '#3a1510', '#ad2a1d'], patta: ['#ead6ea', '#fff8e6', '#231325', '#62297a'], truck: ['#ffd257', '#fffbee', '#1a1440', '#c01c18'], print: ['#d5dfdc', '#f6f1e2', '#1c2a3d', '#a83526'], pop: ['#ffd3e4', '#fffdf4', '#1c1236', '#c0146a'], ink: ['#dedbd2', '#fbf9f4', '#0c0c10', '#b8231c'], glide: ['#cfe4de', '#fff9ea', '#0c3038', '#0c5a66'] };
const LOCAL_ART = { comic: { art: 'cinema', zone: 'fort' }, mewar: { art: 'csmt', zone: 'town' }, patta: { art: 'gateway', zone: 'town' }, truck: { art: 'sealink', zone: 'creek' }, print: { art: 'howrah', zone: 'creek' }, pop: { art: 'market', zone: 'town' }, ink: { art: 'csmt', zone: 'fort' }, glide: { art: 'necklace', zone: 'deco' } };
/* The home screen in small: header or picture, the sign with two stations, the button, two trains. */
function mini(c, k, day) {
  const W = 104, H = 140, d = Math.min(4, Math.max(2, (devicePixelRatio || 1) * (c.clientWidth || W) / W)), g = c.getContext('2d', STILL), C = CLEAN[k], box = (x, y, w, h, f, q = 0) => { g.fillStyle = f; g.beginPath(); g.roundRect(x, y, w, h, q); g.fill(); };
  c.width = W * d; c.height = H * d; g.scale(d, d); const [head, on, page, card, ink, quiet, act, q] = C ? C.c : ['#ffcf1f', '#17130a', ...PAGE[k].slice(0, 3), '', PAGE[k][3], 3]; box(0, 0, W, H, page);
  if (!C) { const o = document.createElement('canvas'); picture(o, LOCAL_ART[k], bestLight(day, k), k, { w: W, h: 62, d }); g.drawImage(o, 0, 0, W, 62); }
  const sign = (x, y, w) => { for (const [i, n] of [[0, 44], [1, 32]]) { g.fillStyle = on; g.beginPath(); g.arc(x + 7, y + 8 + i * 13, 2.600, 0, 7); g.fill(); box(x + 15, y + 5.500 + i * 13, Math.min(n, w - 26), 5, on, 1.500); } g.globalAlpha = .5; box(x + 6.300, y + 10, 1.400, 9, on); g.globalAlpha = 1; };
  let y; if (!C) { box(6, 40, W - 12, 30, head, 4); g.strokeStyle = on; g.lineWidth = 1; g.beginPath(); g.roundRect(7.500, 41.500, W - 15, 27, 3); g.stroke(); sign(9, 41.500, W - 18); y = 76; }
  else { box(0, 0, W, 46, k === 'calm' ? '#bcd2f5' : head); box(8, 7, 30, 4, k === 'calm' ? ink : on, 2); if (k === 'calm') { box(6, 16, W - 12, 32, '#fff', 7); } sign(8, 17, W - 14); y = k === 'calm' ? 54 : 52; const B = CLOTH[k]; if (B) { const m = new Image(); m.onload = () => { const h = 9, w = m.width * h / m.height; for (let x = 0; x < W; x += w) g.drawImage(m, x, 44, w, h); }; m.src = B.band; y = 59; } }
  box(6, y, W - 12, 13, act, Math.min(q, 6)); box(W / 2 - 14, y + 4.500, 28, 4, k === 'board' ? on : '#fff', 2); y += 19;
  const row = k === 'ops' ? 15 : 22, flat = k === 'grid'; for (; y < H; y += row + (flat ? 0 : 4)) { if (flat) box(0, y, W, 1.200, ink); else box(6, y, W - 12, row, card, Math.min(q, 5)); const t = y + row / 2 - 3.500; if (k === 'board') box(9, t - 2, 21, 11, head, 2); box(11, t, 17, 6.500, k === 'board' ? on : ink, 1); box(35, t - 1, 30, 3.500, ink, 1.500); g.globalAlpha = .45; box(35, t + 5, 22, 3, ink, 1.500); g.globalAlpha = 1; box(W - 22, t - 1.500, 11, 10, C ? quiet : head, 2); }
}
