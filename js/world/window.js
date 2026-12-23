/* Joins the screens to the window: what each screen looks out on, and the words about it. */
import { Scene, preview, platform, ride } from './scene.js';
import { WORLDS, ORDER, light, css, isDark, sun } from './sky.js';
import { Pen, ART, ZONES } from './art.js';
import { LOCAL, localPlace, alongLocal, alongFar, farPlace, nearestFar, story } from './places.js';
import { livery } from '../coaches.js';
import { dayOf } from '../engine.js';
import { store } from '../store.js';
import { esc, icon, sheet, reduced, $ } from '../ui.js';

let scene, box, ro, heard = null; export const world = () => WORLDS[store.world] ? store.world : 'poster';
export function open(now) {
  box = $('#scene'); scene = new Scene($('canvas', box), () => (now() - 330) * 60000); const R = document.documentElement;
  scene.onlight = L => { R.style.setProperty('--sky-ink', css(L.on.ink)); box.style.background = css(L.top); document.querySelector('meta[name=theme-color]').content = `#${L.top.map(x => Math.round(x).toString(16).padStart(2, '0')).join('')}`; };
  scene.onplace = p => heard?.(p); ro = new ResizeObserver(fit); addEventListener('resize', () => { scene.size(); fit(); }); addEventListener('scroll', seen, { passive: true });
  const g = document.createElement('canvas'), c = g.getContext('2d'); g.width = g.height = 120; const d = c.createImageData(120, 120); for (let i = 0, s = 7; i < d.data.length; i += 4) { s = s * 16807 % 2147483647; d.data[i] = d.data[i + 1] = d.data[i + 2] = s & 1 ? 255 : 30; d.data[i + 3] = s % 15; } c.putImageData(d, 0, 0); R.style.setProperty('--grain', `url(${g.toDataURL()})`);
}
const sky = () => $('main .sky'), seen = () => { const s = sky(); if (s) scene.show(scrollY < s.offsetHeight * (store.large ? 1.12 : 1)); };
function fit() { const s = sky(); if (!s) return; box.style.transform = `translateY(${Math.round(s.getBoundingClientRect().height + 24 - scene.H)}px)`; seen(); }
/* Called after a screen is drawn: line the window up with its sky. */
export function settle(el) { ro.disconnect(); const s = sky(); if (s) { ro.observe(s); fit(); } if (!scene.o) look(tour()); if (!reduced() && el) { const a = $('.sky', el), b = $('.page', el), o = { duration: 380, easing: 'cubic-bezier(.23,1,.32,1)' }; a?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); b?.animate([{ transform: 'translateY(46px)' }, { transform: 'none' }], o); } }
export const paint = () => scene.look(world(), reduced());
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
  const W = c.clientWidth || o.w || 300, H = c.clientHeight || o.h || 190, d = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d'); c.width = W * d; c.height = H * d; g.scale(d, d); const L = light(w, abs, p.lat, p.lon), f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, css(L.top)); f.addColorStop(.6, css(L.mid)); f.addColorStop(1, css(L.low)); g.fillStyle = f; g.fillRect(0, 0, W, H);
  const A = ART[p.art], name = A ? p.art : { deco: 'necklace', fort: 'csmt', creek: 'creekbridge', salt: 'creekbridge', coast: 'viaduct', village: 'temple', field: 'orchard', forest: 'peaks', hills: 'peaks', ghat: 'ghatline', desert: 'dunes', node: 'cbd', mill: 'mill2' }[p.zone] || 'market', [aw, draw] = ART[name], k = Math.min(W / (aw + 26), H / 186), pen = new Pen(g, w, L), s = L.sun;
  if (H > 90) { g.fillStyle = s === null ? '#fbf3d6' : w === 'neon' ? '#ffd36b' : '#fff1b8'; g.beginPath(); g.arc(W * .8, H * .24, H * .09, 0, 7); g.fill(); }
  const gy = H * .1; g.translate(0, H - gy); pen.r(0, -gy, W, gy + 1, ZONES[p.zone]?.green && !['city', 'fort', 'town', 'mill'].includes(p.zone) ? 'leaf2' : 'ground', 0, true); pen.at((W - aw * k) / 2, 0, k, q => draw(q));
}
export const windowHtml = (lead = '') => `<button class="window" data-act="postcard" data-window data-lead="${lead}"><span class="stamp"><canvas></canvas></span><span data-words></span></button>`;
const KIND = { deco: 'By the sea', mill: 'Old mill country', creek: 'The creek', salt: 'Salt pans', forest: 'Forest', hills: 'Hills', ghat: 'The ghats', field: 'Farms and fields', coast: 'Coconut palms and coast', desert: 'Desert', village: 'Villages', node: 'New city' };
let shown = null;
/* Keep the "out of the window" line in step with the scene. */
export function follow(el, abs, start) { const f = p => { const b = $('[data-window]', el); if (!b || !p || !el.isConnected) return; shown = p; const t = story(p, world()) || KIND[p.zone] || 'Watch the city go by', w = $('[data-words]', b); w.innerHTML = `<span class="swapin" style="display:block;color:inherit;font-size:inherit"><b>${b.dataset.lead ? `${esc(b.dataset.lead)} ` : ''}${esc(p.name)}</b><span>${esc(t)}</span></span>`; picture($('canvas', b), p, bestLight(dayOf(abs()), world()), world(), { w: 38, h: 46 }); }; heard = f; f(start || scene.last || scene.o?.places[0]); }
export function postcard(abs) {
  const p = shown; if (!p) return; const same = p.then === p.now, T = (h, t) => t ? `<div class="tale"><b>${h}</b><span>${esc(t)}</span></div>` : '', a = T(same ? 'Known for' : 'For those who remember', p.then), b = same ? '' : T('These days', p.now);
  const d = sheet(p.name, `<div class="postcard"><canvas></canvas><p>${esc(p.name)}${p.mr ? ` <span class="mr" lang="mr">${esc(p.mr)}</span>` : ''}</p></div>${world() === 'ticket' ? a + b : b + a}${p.code && p.stn !== false && LOCAL[p.code] ? `<a class="btn" href="#/s/${p.code}" data-close>Trains at ${esc(p.name)}</a>` : ''}`, true); picture($('canvas', d), p, abs);
}
export const worldPicker = () => `<div class="worlds" role="radiogroup" aria-label="Style">${ORDER.map(k => `<label><input type="radio" name="world" value="${k}" ${world() === k ? 'checked' : ''}><span><canvas data-w="${k}"></canvas><b>${WORLDS[k].name}</b><small>${WORLDS[k].line}</small></span></label>`).join('')}</div>`;
/* Small pictures are always painted in each style's best light, so they can be made out at night too. */
const bestLight = (day, w) => { const s = sun(day); return day * 1440 + { poster: s.noon, anime: s.rise + 100, neon: s.set + 4, ticket: s.rise + 120 }[w]; };
export function paintPicker(el, day) { el.querySelectorAll('canvas[data-w]').forEach(c => { const k = c.dataset.w; picture(c, LOCAL_ART[k], bestLight(day, k), k); }); }
const LOCAL_ART = { poster: { art: 'csmt', zone: 'fort' }, anime: { art: 'sealink', zone: 'creek' }, neon: { art: 'necklace', zone: 'deco' }, ticket: { art: 'byculla', zone: 'town' } };
