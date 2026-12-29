/* What a journey costs. Every price is "about": where sources differ, a range is shown.
   One railway ticket covers the whole way by local, whatever the changes. */
import { dayOf } from './engine.js';
const step = (T, km) => (T.find(([to]) => km <= to) || T.at(-1))[1];
const II = [[10, 5], [30, 10], [55, 15], [81, 20], [97, 25], [118, 30], [999, 35]];
const AC = [[10, 35], [15, 50], [25.3, 70], [35, 95], [45, 100], [55, 105], [65, 115], [70, 120], [81, 125], [97, 140], [105, 145], [118, 160], [999, 165]];
const FIRST = [[10, [25, 25]], [15, [25, 60]], [25.3, [60, 60]], [35, [85, 85]], [45, [85, 100]], [55, [100, 100]], [999, null]];
const METRO = { M1: [[1.7, [10, 10]], [2, [10, 20]], [5.2, [20, 20]], [8.6, [30, 30]], [99, [40, 40]]], M3: [[2, [10, 10]], [5, [20, 20]], [7.3, [30, 30]], [12, [40, 40]], [18, [50, 50]], [24, [60, 60]], [99, [70, 70]]], NM1: [[4, [10, 10]], [8, [20, 20]], [99, [30, 30]]] };
const OTHER = [[3, [10, 10]], [12, [20, 30]], [18, [30, 40]], [99, [40, 50]]];
/* Stations across the creek, in Navi Mumbai: the ticket has a small extra charge there. */
const navi = s => s.lon > 72.985 && s.lat < 19.17;
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const kmOf = (net, l) => l.type === 'train' ? l.tr.pat.km[l.tr.pat.stopAt[l.b]] - l.tr.pat.km[l.tr.pat.stopAt[l.a]] : (d => Math.abs(d.km[l.b] - d.km[l.a]))(net.metro.flat().find(d => d.line === l.line && d.dir === l.dir));

/* `rides`: the legs you pay for. */
export function fare(net, rides) {
  const C = net.city, F = C?.fare && (C.rest && rides.length && net.sundayTimes(dayOf(rides[0].dep)) ? C.rest : C.fare); if (F) {       // another city: one ticket by distance, cheaper on Sundays and holidays in Delhi; some lines sell their own
    const L = r => net.lines[r.line], one = rides.filter(r => !L(r).own), km = one.reduce((s, r) => s + kmOf(net, r), 0), p = step(F, km), price = one.length ? [p, p] : null;
    return { rail: null, total: price, parts: [...(price ? [{ name: [...new Set(one.map(r => L(r).name.replace(/ to .*|, north.*/, '')))].join(', '), price }] : []), ...rides.filter(r => L(r).own).map(r => ({ name: L(r).name, price: null, max: L(r).max }))] };
  }
  let km = 0, extra = false; const parts = [];
  for (const l of rides) {
    if (l.type === 'train') { km += kmOf(net, l); extra ||= navi(net.stations[l.from]) || navi(net.stations[l.to]); continue; }
    const L = net.lines[l.line]; parts.push({ name: L.name, price: L.fare || step(METRO[L.id] || OTHER, kmOf(net, l)) });
  }
  let rail = null; if (km) { const more = v => extra ? [v, v + 5] : [v, v], f = step(FIRST, km); rail = { km, second: more(step(II, km)), first: f && [f[0], f[1] + (extra && f[1] ? 5 : 0)], ac: more(step(AC, km)) }; }
  const total = parts.reduce((s, p) => add(s, p.price), rail ? rail.second : [0, 0]); return { rail, parts, total };
}
export const rupees = p => !p ? 'Own ticket' : (([a, b]) => a === b ? `₹${a}` : `₹${a} to ₹${b}`)(p);
/* BEST, from 9 May 2025, by distance. */
export const busFare = km => `₹${step([[5, 10], [10, 15], [15, 20], [20, 30], [99, 60]], km)}`;
