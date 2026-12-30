/* The railway itself: which trains run, when, where they are now, and how to
   get from A to B. No screen code in here, so tests/engine.test.mjs can check it.

   Time is counted in "absolute minutes": India-time day number × 1440 + minutes
   after midnight. That makes trains that run past midnight ordinary numbers. */

const DAY = 1440;
export const MODE = { AC: 1, NOSUN: 2, NOHOL: 4, NOSAT: 8, LADIES: 16, CAR15: 32, WEEKEND_NONAC: 64, SUNGENERAL: 128 };

export const absNow = (ms = Date.now()) => (ms / 60000) + 330;            // UTC → India time
export const dayOf = abs => Math.floor(abs / DAY);
export const dowOf = day => (day + 4) % 7;                                 // 0 = Sunday
export const dateOf = day => new Date(day * 86400000);                     // read with UTC getters
export const clock = (abs, h24 = false) => {
  const m = ((Math.floor(abs + 1e-6) % DAY) + DAY) % DAY, h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
  return h24 ? `${String(h).padStart(2, '0')}:${mm}` : `${h % 12 || 12}:${mm}`;
};
export const ampm = abs => ((((abs % DAY) + DAY) % DAY) < 720 ? 'am' : 'pm');

const rad = Math.PI / 180;
export function kmBetween(a, b) {
  const x = Math.sin((b[0] - a[0]) * rad / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin((b[1] - a[1]) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
/* Distance covered (0-1) after a fraction x of a run: pull away, cruise, brake. */
function runCurve(x, r) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const v = 1 / (1 - r);
  if (x < r) return v * x * x / (2 * r);
  if (x > 1 - r) return 1 - v * (1 - x) ** 2 / (2 * r);
  return v * (x - r / 2);
}

/* Ferries come in their own small file: new stops, new lines and the way to the nearest station. */
function join(local, geo, { st, lines, link }) {
  const base = local.st.length, all = [...local.st, ...st], code = new Map(all.map((s, i) => [s[0], i]));
  geo = Object.assign(geo, { seg: { ...geo.seg } }); const L = lines.map(l => ({ ...l, br: [l.br.map(c => code.get(c))] }));
  for (const l of L) { const [a, b] = l.br[0], [x, y] = [a, b].sort((p, q) => p - q), A = all[x], B = all[y], e = v => Math.round(v * 1e4); geo.seg[`${x},${y}`] = [kmBetween([A[3], A[4]], [B[3], B[4]]), e(A[3]), e(A[4]), e(B[3]) - e(A[3]), e(B[4]) - e(A[4])]; }
  return { ...local, st: all, lines: [...local.lines, ...L], walk: [...local.walk, ...link.map(([a, b, m, road]) => [code.get(a), code.get(b), m, road])], base };
}

export class Net {
  constructor(local, geo, extra) {
    if (extra) local = join(local, geo, extra);
    this.version = local.v; this.notes = local.notes || {};
    this.stations = local.st.map(([code, name, mr, lat, lon], i) => ({ i, code, name, mr, lat, lon, lines: [], calls: [] }));
    this.lines = local.lines.map((l, i) => ({ ...l, i }));
    this.code = new Map(this.stations.map(s => [s.code, s]));
    this.lines.forEach(l => l.br.forEach(b => b.forEach(s => { const L = this.stations[s].lines; if (!L.includes(l.i)) L.push(l.i); })));
    this.walks = this.stations.map(() => []);
    local.walk.forEach(([a, b, m, road]) => { this.walks[a].push([b, m, road]); this.walks[b].push([a, m, road]); });
    this.seg = {};
    for (const k in geo.seg) this.seg[k] = this.#shape(geo.seg[k]);
    this.pats = local.pat.map(([line, raw]) => this.#pattern(line, raw));
    this.trains = local.tr.map(([no, p, start, f, fl], id) => {
      const t = [start]; for (const d of local.prof[f]) t.push(t[t.length - 1] + d);
      const pat = this.pats[p];
      pat.stops.forEach((s, k) => this.stations[s].calls.push([id, k]));
      return { id, no: String(no), line: pat.line, pat, t, fl };
    });
    this.metro = this.lines.filter(l => l.freq).map(l => this.#metro(l)); this.#share();
    this.slow = new Map(Object.entries(local.swap?.at || {}).map(([c, m]) => [this.code.get(c).i, m])); this.swap = local.swap?.usual || 3;   // minutes to change trains, by station
    this.holiday = () => false;                                            // set by the app
    this.dead = new Set();                                                 // trains reported cancelled: shown as such, never planned with
    this.delays = new Map();                                               // key(tr, day) → minutes late, filled by live.js
    this.holds = new Map(); this.t = 0;                                    // key → a point no report says it has passed yet; the time now. Both set by live.js
    this.manual = new Map();                                               // the same, from this phone's GPS or the rider; wins over live
    this.#places();
  }
  #points(f, at) { const o = [[f[at] / 1e4, f[at + 1] / 1e4]]; let a = f[at], b = f[at + 1]; for (let i = at + 2; i < f.length; i += 2) { a += f[i]; b += f[i + 1]; o.push([a / 1e4, b / 1e4]); } return o; }
  #shape(raw) {
    const pts = this.#points(raw, 1), at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + kmBetween(pts[i - 1], pts[i]));
    const L = at[at.length - 1] || 1;
    return { km: raw[0], pts, at: at.map(x => x / L) };
  }
  shape(a, b) {                                                            // track between neighbours, in travel order
    const s = this.seg[a < b ? `${a},${b}` : `${b},${a}`];
    if (a < b) return s;
    return s.rev ||= { km: s.km, pts: [...s.pts].reverse(), at: s.at.map(x => 1 - x).reverse() };
  }
  #pattern(line, raw) {
    const full = raw.map(x => x < 0 ? ~x : x), stopAt = [], stops = [];
    raw.forEach((x, i) => { if (x >= 0) { stopAt.push(i); stops.push(x); } });
    const km = [0]; for (let i = 1; i < full.length; i++) km.push(km[i - 1] + this.shape(full[i - 1], full[i]).km);
    return { line, full, stopAt, stops, km, ord: new Map(stops.map((s, k) => [s, k])), skips: full.length - stops.length };
  }
  #metro(l) {
    let st = l.br[0], run = l.freq.run; const n = st.length - 1; if (l.ring) { st = [...st, ...st.slice(1)]; run = [...run, ...run]; }      // a ring: twice round, so every ride is one stretch
    const cum = [0], km = [0]; run.forEach(r => cum.push(cum[cum.length - 1] + r)); for (let i = 1; i < st.length; i++) km.push(km[i - 1] + this.shape(st[i - 1], st[i]).km);
    const total = cum[cum.length - 1], F = l.freq, one = (dir, full, c, k) => ({ line: l.i, dir, full, cum: c, km: k, total, n: l.ring ? n : full.length - 1, ring: !!l.ring, first: F.first[dir], last: F.last[dir], sun: F.sun || 0, times: F.times?.[dir], memo: new Map(),
      runs: F.trips?.[dir].map(([a, b, ...t]) => { for (let i = 1; i < t.length; i++) t[i] += t[i - 1]; return { a, b, t: t.map(x => x - c[a]) }; }) });
    return [one(0, st, cum, km), one(1, [...st].reverse(), [...cum].reverse().map(c => total - c), [...km].reverse().map(k => km[km.length - 1] - k))];
  }
  /* Two services on one track, such as Blue to Noida and Blue to Vaishali: on the part they share, either will do. */
  #share() {
    const add = []; for (const pair of this.metro) for (const id of this.lines[pair[0].line].kin || []) { const other = this.metro.find(x => this.lines[x[0].line].id === id); pair.forEach((d, q) => { const o = other[q], at = o.full.map(s => d.full.indexOf(s)), x = at.findIndex(i => i >= 0); let y = x; while (at[y + 1] === at[y] + 1) y++; if (y > x) add.push([d, o.runs.map(r => ({ a: Math.max(r.a, x), b: Math.min(r.b, y), t: r.t })).filter(r => r.a < r.b).map(r => ({ a: r.a - x + at[x], b: r.b - x + at[x], t: r.t.map(t => t + o.cum[x] - d.cum[at[x]]) }))]); }); }
    for (const [d, L] of add) d.runs = [...d.runs, ...L];
  }
  /* Every train of the day that carries you from stop i to stop j, as minutes at the first stop of the line. */
  #serve(d, i, j) {
    let mask = 0; for (let k = 0; k < d.runs.length; k++) if (d.runs[k].a <= i && d.runs[k].b >= j) mask |= 1 << k; let m = d.memo.get(mask);
    if (!m) d.memo.set(mask, m = { t: d.runs.filter((_, k) => mask >> k & 1).flatMap(r => r.t).sort((a, b) => a - b), gap: new Map() }); return m;
  }
  #off(d, i) { return d.ring ? 0 : d.cum[i]; }
  /* About how many minutes between trains from stop i that go as far as j. The timetable is for working days: at a weekend, never better than its quiet hours. */
  gap(d, i, j, abs) {
    if (!d.runs) return this.headway(d.line, abs); const S = this.#serve(d, i, j); if (S.t.length < 2) return 30;
    const m = Math.floor((((abs - this.#off(d, i)) % DAY + DAY) % DAY) / 20) * 20 + 10, end = [0, 6].includes(dowOf(dayOf(abs))), near = at => { if (!S.gap.has(at)) { const x = S.t.filter(t => Math.abs(t - at) <= 40); S.gap.set(at, x.length > 2 ? Math.min(30, Math.ceil((x[x.length - 1] - x[0]) / (x.length - 1) * 2 - .2) / 2) : 20); } return S.gap.get(at); };
    const v = near(m < S.t[0] && m + DAY <= S.t[S.t.length - 1] ? m + DAY : m); return end ? Math.max(v, near(850)) : v;
  }
  /* A "place" is what a passenger calls one station: Dadar is one place although
     Western, Central and the metro each have their own station code there. */
  #places() {
    const root = this.stations.map(s => s.i), find = i => root[i] === i ? i : (root[i] = find(root[i]));
    this.stations.forEach(s => this.walks[s.i].forEach(([b]) => { if (this.stations[b].name === s.name) root[Math.max(find(b), find(s.i))] = Math.min(find(b), find(s.i)); }));
    this.places = [];
    this.stations.forEach(s => {
      const r = find(s.i);
      if (r === s.i) { s.place = { i: s.i, code: s.code, name: s.name, mr: s.mr, lat: s.lat, lon: s.lon, members: [] }; this.places.push(s.place); }
      else s.place = this.stations[r].place;
      s.place.members.push(s.i);
    });
    this.places.forEach(p => { p.lines = [...new Set(p.members.flatMap(m => this.stations[m].lines))]; p.rail = p.lines.some(l => !this.lines[l].freq); });
  }
  place(code) { return this.code.get(code)?.place; }

  // ── does it run, is it AC ────────────────────────────────────────────
  sundayTimes(day) { return dowOf(day) === 0 || this.holiday(day); }
  runs(tr, day) {
    const d = dowOf(day);
    if (d === 0) return !(tr.fl & MODE.NOSUN);
    if (d === 6 && tr.fl & MODE.NOSAT) return false;
    return !(tr.fl & MODE.NOHOL && this.holiday(day));
  }
  isAC(tr, day) { const d = dowOf(day); return !!(tr.fl & MODE.AC) && !(tr.fl & MODE.WEEKEND_NONAC && (d === 0 || d === 6 || (tr.line && this.holiday(day)))); }
  isLadies(tr, day) { return !!(tr.fl & MODE.LADIES) && !(tr.fl & MODE.SUNGENERAL && dowOf(day) === 0); }
  /* Fast, semi-fast or slow over the part of the run you care about. */
  pace(tr, a = 0, b = tr.pat.stops.length - 1) {
    const f = tr.pat.stopAt[a], g = tr.pat.stopAt[b], span = g - f + 1, skip = span - (b - a + 1);
    return skip === 0 ? 'Slow' : skip / span > .3 || (g - f > 3 && skip / span > .22) ? 'Fast' : 'Semi-fast';
  }
  /* Which way a train goes from its stop `k`: line number, then towards the start (u) or end (d) of the line. */
  side(tr, k) { const L = this.lines[tr.line], at = tr.pat.stopAt[k], a = tr.pat.full[at], b = tr.pat.full[at + 1]; for (const br of L.br) { const i = br.indexOf(a), j = br.indexOf(b); if (i >= 0 && j >= 0) return `${L.i}${j > i ? 'd' : 'u'}`; } return `${L.i}d`; }
  key(tr, day) { return `${tr.id}|${day}`; }
  going(l) { return !this.dead.has(this.key(l.tr, l.day)); }
  delay(tr, day) { const h = this.held(tr, day, this.t); return h ? h.late : this.#told(`${tr.id}|${day}`); }
  #told(k) { return this.manual.get(k) ?? this.delays.get(k) ?? 0; }
  /* By the clock the train should have passed a point, but the reports say it has not. Then it waits there, and
     gets later by the minute, instead of running on through stations it has not reached. */
  held(tr, day, abs) {
    const k = `${tr.id}|${day}`, h = this.holds.get(k); if (!h || this.manual.has(k)) return null;
    const x = abs - day * DAY - h.m, d = this.#told(k); return x > d && x - d <= h.most ? { ...h, told: d, late: Math.max(d, Math.ceil(abs - day * DAY - h.due - .01)) } : null;
  }
  /* When a leg really leaves and arrives: the timetable plus how late that train is running now. */
  leaves(l) { return l.type === 'train' ? l.dep + this.delay(l.tr, l.day) : l.dep; }
  reaches(l) { return l.type === 'train' ? l.arr + this.delay(l.tr, l.day) : l.arr; }

  // ── departures ───────────────────────────────────────────────────────
  /* Every train that leaves `st` in [from, to); optional `to` places restrict it to trains that go there. */
  departures(members, from, until, dest) {
    const out = [], want = dest && new Set(dest);
    for (const s of members) for (const [id, k] of this.stations[s].calls) {
      const tr = this.trains[id], last = tr.pat.stops.length - 1;
      if (k === last) continue;
      let to = last;
      if (want) { to = -1; for (const d of want) { const o = tr.pat.ord.get(d); if (o > k && (to < 0 || o < to)) to = o; } if (to < 0) continue; }
      for (let day = dayOf(from - tr.t[k]); day <= dayOf(until); day++) {
        const dep = day * DAY + tr.t[k];
        if (dep < from) continue; if (dep >= until) break;
        if (this.runs(tr, day)) out.push({ type: 'train', tr, day, a: k, b: to, from: s, to: tr.pat.stops[to], dep, arr: day * DAY + tr.t[to] });
      }
    }
    return out.sort((x, y) => x.dep - y.dep || x.arr - y.arr);
  }

  // ── where is it ──────────────────────────────────────────────────────
  arrive(tr, k) { const leg = k && tr.t[k] - tr.t[k - 1]; return k && k < tr.t.length - 1 ? tr.t[k] - Math.min(.5, leg * .25) : tr.t[k]; }
  where(tr, day, abs) {
    const h = this.held(tr, day, abs), m = h ? h.m : abs - day * DAY - this.#told(`${tr.id}|${day}`), T = tr.t, P = tr.pat, n = T.length - 1;
    if (m < T[0]) return { state: 'before', km: 0, next: 0, at: 0, starts: T[0] - m };
    if (m >= T[n]) return { state: 'ended', km: P.km[P.km.length - 1], next: n, at: n };
    let k = 0; while (m >= T[k + 1]) k++;
    const arr = this.arrive(tr, k + 1), a = P.km[P.stopAt[k]], b = P.km[P.stopAt[k + 1]];
    if (m >= arr) return { state: 'dwell', km: b, next: k + 1, at: k + 1 };
    const dur = arr - T[k], x = (m - T[k]) / dur;
    return { state: 'moving', km: a + (b - a) * runCurve(x, Math.min(.45, .6 / dur)), next: k + 1, at: k };
  }
  /* Timetable minute (after midnight of the service day) at which the train is `km` along its run. */
  timeAtKm(tr, km) {
    const P = tr.pat, n = tr.t.length - 1; let k = 0;
    while (k < n - 1 && km > P.km[P.stopAt[k + 1]]) k++;
    const a = P.km[P.stopAt[k]], b = P.km[P.stopAt[k + 1]], f = Math.max(0, Math.min(1, (km - a) / (b - a || 1)));
    const t0 = tr.t[k], dur = this.arrive(tr, k + 1) - t0, r = Math.min(.45, .6 / dur);
    let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const x = (lo + hi) / 2; runCurve(x, r) < f ? lo = x : hi = x; }
    return t0 + dur * (lo + hi) / 2;
  }
  pointAt(P, km) {                                                         // → [lat, lon, heading in degrees]
    let i = 0; const n = P.full.length - 2; while (i < n && km > P.km[i + 1]) i++;
    const s = this.shape(P.full[i], P.full[i + 1]), f = Math.max(0, Math.min(1, (km - P.km[i]) / (s.km || 1)));
    let j = 0; while (j < s.at.length - 2 && f > s.at[j + 1]) j++;
    const g = (f - s.at[j]) / ((s.at[j + 1] - s.at[j]) || 1), a = s.pts[j], b = s.pts[j + 1];
    return [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g, Math.atan2((b[1] - a[1]) * Math.cos(a[0] * rad), b[0] - a[0]) / rad];
  }
  /* Snap a GPS fix to a train's track. Returns km along the run and metres off the track. */
  snap(P, lat, lon) {
    const kx = Math.cos(lat * rad); let best = { off: Infinity, km: 0 };
    for (let i = 0; i < P.full.length - 1; i++) {
      const s = this.shape(P.full[i], P.full[i + 1]);
      for (let j = 0; j < s.pts.length - 1; j++) {
        const a = s.pts[j], b = s.pts[j + 1], dx = (b[1] - a[1]) * kx, dy = b[0] - a[0], ex = (lon - a[1]) * kx, ey = lat - a[0];
        const f = Math.max(0, Math.min(1, (dx * ex + dy * ey) / (dx * dx + dy * dy || 1))), off = Math.hypot(ex - f * dx, ey - f * dy) * 111195;
        if (off < best.off) best = { off, km: P.km[i] + (s.at[j] + (s.at[j + 1] - s.at[j]) * f) * s.km };
      }
    }
    return best;
  }

  // ── metro: a frequency, not a timetable ──────────────────────────────
  headway(line, abs) {
    const f = this.lines[line].freq; if (f.times) return null; const m = ((abs % DAY) + DAY) % DAY, weekday = ![0, 6].includes(dowOf(dayOf(abs)));
    return weekday && ((m >= 480 && m < 660) || (m >= 1020 && m < 1260)) ? f.peak : f.off;
  }
  #rests(line, day) { const F = this.lines[line].freq; return !!(F.offDays?.includes(dowOf(day)) || F.offMonths?.includes(dateOf(day).getUTCMonth() + 1)); }
  /* At station `s`, or where the line starts, for trains to the end of the line. The last train passes the later stations after midnight: that still
     belongs to the evening before. `short`: more trains, or later ones, that stop before the end of the line. */
  metroAt(line, dir, abs, s = -1) {
    const d = this.metro.find(x => x[0].line === line)[dir], i = Math.max(0, d.full.indexOf(s)), day = dayOf(abs), m = abs - day * DAY, end = d.full.length - 1; let j = d.ring ? i + 1 : end;
    if (d.runs && i < end) while (j > i + 1 && !this.#serve(d, i, j).t.length) j--;
    const [first, last] = this.#open(d, i, Math.min(j, end), day), off = this.#rests(line, day), yes = this.#open(d, i, Math.min(j, end), day - 1), night = m + DAY <= yes[1] && !this.#rests(line, day - 1);
    let short = null; if (d.runs && i < end) { const far = this.gap(d, i, j, abs); for (let k = j - 1; k > i; k--) { const g = this.gap(d, i, k, abs), z = this.#open(d, i, k, night ? day - 1 : day)[1]; if (g <= far * .7 || z > last + 8) { short = { to: d.full[k], every: g, last: z }; break; } } }
    const soft = !!d.runs && this.#off(d, i) > 12;                       // trains also start part way along, which the source leaves out
    return { soft, off: off && !night, open: night || (!off && m >= first && m <= last), first, last, every: d.runs && i < end ? this.gap(d, i, j, abs) : this.headway(line, abs), short };
  }
  /* First and last train from stop i that goes as far as j, in minutes of that day. */
  #open(d, i, j, day) { const c = this.#off(d, i), sun = dowOf(day) === 0 && d.sun || 0; if (!d.runs || j <= i) return [Math.max(d.first + c, sun), d.last + c]; const t = this.#serve(d, i, j).t; return t.length ? [Math.max(t[0] + c, sun), t[t.length - 1] + c] : [Infinity, -Infinity]; }

  /* The next departure of a metro or ferry from stop `i` that goes as far as `j`, no earlier than `r`. A ferry with a
     printed timetable gives its real time; the others give the latest you should have to wait. */
  sail(d, i, r, j = i + 1) {
    let day = dayOf(r); if (!d.times) { for (const q of [day - 1, day]) { const [a, b] = this.#open(d, i, j, q); if (b > a && r <= q * DAY + b && !this.#rests(d.line, q)) return Math.max(q * DAY + a, Math.min(r + this.gap(d, i, j, r), q * DAY + b)); } }
    if (!d.times) { const a = this.#open(d, i, j, day + 1)[0]; return a < Infinity && !this.#rests(d.line, day + 1) ? (day + 1) * DAY + a : Infinity; }
    if (this.#rests(d.line, day)) return Infinity;
    for (let n = 0; n < 2; n++, day++) { const t = d.times.find(x => day * DAY + x + d.cum[i] >= r); if (t !== undefined) return day * DAY + t + d.cum[i]; } return Infinity;
  }
  /* What the sign on the train says at stop `i`, for a ride to `j`: the end of the line, any other end that will do as well, or on a ring the next big station. */
  toward(line, dir, i, j = i + 1) {
    const d = this.metro.find(x => x[0].line === line)[dir], end = d.full.length - 1; if (d.ring) { let k = i % d.n + 4; while (k < end && this.stations[d.full[k]].lines.length < 2) k++; return [d.full[k]]; }
    const out = [d.full[end]]; for (const id of this.lines[line].kin || []) { const o = this.metro.find(x => this.lines[x[0].line].id === id)[dir], a = o.full.indexOf(d.full[i]), z = o.full[o.full.length - 1]; if (a >= 0 && o.full[a + j - i] === d.full[j] && !out.includes(z)) out.push(z); } return out;
  }
  /* When the last metro of that day leaves stop `i` for `j`. Its time is published, so it is never guessed past. */
  sailEnd(d, i, day, j = i + 1) { return day * DAY + this.#open(d, i, j, day)[1]; }
  /* The last metro of the same evening as the one at `dep`. 0 for boats with printed times. */
  lastSail(d, i, dep, j = i + 1) { if (d.times) return 0; const day = dayOf(dep), y = this.sailEnd(d, i, day - 1, j); return dep <= y + .01 ? y : this.sailEnd(d, i, day, j); }
  /* Minutes to get from one platform to another at a station. */
  change(s) { return this.slow.get(s) ?? this.swap; }
  // ── journeys with changes ────────────────────────────────────────────
  /* Round k finds the earliest arrival everywhere using at most k rides. */
  #rounds(src, t0, maxRides, avoid) {
    const N = this.stations.length, end = t0 + 300;
    const cand = []; const today = dayOf(t0);
    for (const tr of this.trains) for (const day of [today - 1, today, today + 1]) {
      const base = day * DAY + this.delay(tr, day);                        // a train that runs 10 minutes late is caught, or missed, 10 minutes later
      if (base + tr.t[tr.t.length - 1] <= t0 || base + tr.t[0] > end || !this.runs(tr, day) || this.dead.has(this.key(tr, day))) continue;
      cand.push([tr, base, day]);
    }
    const best = new Float64Array(N).fill(Infinity), rounds = [];
    let cur = new Float64Array(N).fill(Infinity), par = new Array(N);
    const walk = (at, p, touched) => { for (const s of touched) { if (p[s]?.type === 'walk') continue; for (const [b, m, road] of this.walks[s]) if (at[s] + m < at[b] && at[s] + m < best[b]) { at[b] = best[b] = at[s] + m; p[b] = { type: 'walk', from: s, to: b, dep: at[s], arr: at[b], road }; } } };
    src.forEach(s => { cur[s] = best[s] = t0; }); walk(cur, par, src); rounds.push({ at: cur, par });
    for (let k = 1; k <= maxRides; k++) {
      const prev = rounds[k - 1].at, at = new Float64Array(N).fill(Infinity), p = new Array(N), hit = new Set(), gap = s => k === 1 ? 0 : this.change(s);
      const ready = s => k > 1 && avoid?.has(s) ? Infinity : prev[s] + (rounds[k - 1].par[s]?.type === 'walk' ? 0 : gap(s));
      for (const [tr, base, day] of cand) {
        const S = tr.pat.stops; let on = -1;
        for (let i = 0; i < S.length; i++) {
          const s = S[i], t = base + tr.t[i];
          if (on >= 0 && t < best[s] && t < at[s]) { at[s] = t; p[s] = { type: 'train', tr, day, a: on, b: i, from: S[on], to: s, dep: day * DAY + tr.t[on], arr: day * DAY + tr.t[i] }; hit.add(s); }
          if (ready(s) <= t) on = i;                                       // always board as late as possible
        }
      }
      for (const pair of this.metro) for (const d of pair) for (let i = 0; i < (d.ring ? d.n : d.full.length - 1); i++) {
        const s = d.full[i], r = ready(s); if (r === Infinity) continue; let was = null, dep, last, h;
        for (let j = i + 1; j <= (d.ring ? i + d.n - 1 : d.full.length - 1); j++) {
          const key = d.runs ? this.#serve(d, i, j) : d; if (key !== was) { was = key; dep = this.sail(d, i, r, j); if (dep <= end) { last = this.lastSail(d, i, dep, j); h = d.times ? null : this.gap(d, i, j, r); } } if (dep > end) { if (d.runs) continue; break; }
          const t = dep + d.cum[j] - d.cum[i], z = d.full[j];
          if (t < best[z] && t < at[z]) { at[z] = t; p[z] = { type: 'metro', line: d.line, dir: d.dir, a: i, b: j, from: s, to: z, dep, arr: t, every: h, last, end: d.full[d.full.length - 1] }; hit.add(z); }
        }
      }
      for (const s of hit) best[s] = Math.min(best[s], at[s]);
      walk(at, p, [...hit]); rounds.push({ at, par: p });
      if (!hit.size) break;
    }
    return rounds;
  }
  #trace(rounds, k, s) {
    const legs = [];
    while (true) {
      const p = rounds[k].par[s]; if (!p) break;
      legs.unshift({ ...p }); s = p.from; if (p.type !== 'walk') k--;
    }
    return legs;
  }
  /* Don't leave home early just to wait on a platform: move early legs to the latest train that still connects. */
  #tighten(legs) {
    for (let i = legs.length - 2; i >= 0; i--) {
      const next = legs[i + 1], l = legs[i], limit = next.type === 'metro' ? next.dep - (next.every || 0) : this.leaves(next) - (l.type === 'walk' || next.type === 'walk' ? 0 : this.change(next.from));
      if (l.type === 'train') {
        const L = this.departures([l.from], l.dep, limit, [l.to]).filter(x => this.reaches(x) <= limit && this.going(x)), alt = L.filter(x => this.reaches(x) <= limit - 3).pop();   // leave late, but keep 3 minutes in hand
        if (alt && this.leaves(alt) > this.leaves(l)) legs[i] = alt;
      } else if (l.type !== 'metro' || l.every) { const d = Math.min(limit - l.arr, l.last ? l.last - l.dep : Infinity); if (d > 0) legs[i] = { ...l, dep: l.dep + d, arr: l.arr + d }; }
    }
    return legs;
  }
  #journey(legs) { const rides = legs.filter(l => l.type !== 'walk'); return { legs, rides, dep: this.leaves(legs[0]), arr: this.reaches(legs[legs.length - 1]), changes: rides.length - 1 }; }
  plan(srcPlace, dstPlace, t0, count = 4, avoid = null) {
    const src = srcPlace.members, dst = dstPlace.members, out = [], seen = new Set(); let t = t0;
    for (let n = 0; n < count + 3 && out.length < count; n++) {
      const rounds = this.#rounds(src, t, 4, avoid), found = []; let bar = Infinity;
      for (let k = 1; k < rounds.length; k++) {
        let s = -1; for (const d of dst) if (rounds[k].at[d] < (s < 0 ? Infinity : rounds[k].at[s])) s = d;
        if (s < 0 || rounds[k].at[s] > bar - 8) continue;                  // an extra change must save 8 minutes
        bar = rounds[k].at[s]; found.push(this.#journey(this.#tighten(this.#trace(rounds, k, s))));
      }
      if (!found.length) break;
      for (const j of found) {
        const key = j.legs.map(l => l.type === 'train' ? `${l.tr.id}.${l.a}.${l.b}` : `${l.type}${l.from}.${l.to}`).join('|');                                                      // metro-only trips are a frequency: one entry is enough
        if (!seen.has(key)) { seen.add(key); out.push(j); }
      }
      t = Math.max(t + 1, Math.min(...found.map(j => j.dep)) + 1);
      if (found.every(j => j.rides.every(r => r.type === 'metro'))) t = Math.max(t, found[0].dep + 5);
    }
    const ok = out.filter(j => !out.some(o => o !== j && o.dep >= j.dep && o.arr <= j.arr && o.changes <= j.changes && (o.dep > j.dep || o.arr < j.arr || o.changes < j.changes)));
    return ok.sort((a, b) => a.dep - b.dep || a.arr - b.arr);
  }
  /* Different ways to make one trip, each through different change stations. The best one first. */
  ways(src, dst, t0) {
    const name = j => j.rides.map(l => `${this.stations[l.from].place.code}>${this.stations[l.to].place.code}`).join(' '), out = new Map(), add = L => { for (const j of L) { const k = name(j), o = out.get(k); if (!o || j.arr < o.arr || (j.arr === o.arr && j.dep > o.dep)) out.set(k, j); } };
    const first = this.plan(src, dst, t0, 2); add(first); if (!first.length) return [];
    const best = first.reduce((a, b) => b.arr < a.arr ? b : a), hubs = [...new Set(best.rides.slice(1).map(l => this.stations[l.from].place))];
    for (const h of hubs) add(this.plan(src, dst, t0, 1, new Set(h.members)));
    const L = [...out.values()].filter(j => j.arr <= best.arr + 40 && j.changes <= best.changes + 2);
    return L.filter(j => !L.some(o => o !== j && o.arr <= j.arr && o.dep >= j.dep && o.changes < j.changes)).sort((a, b) => a.arr + a.changes * 4 - b.arr - b.changes * 4).slice(0, 4);
  }
  /* Two places joined by a walk or a short road trip: [minutes, by road?]. */
  onFoot(a, b) { let m = null; for (const s of a.members) for (const [z, w, road] of this.walks[s]) if (b.members.includes(z) && (!m || w < m[0])) m = [w, !!road]; return m; }
  /* The latest way that still gets there by `by`. */
  lastWay(src, dst, by, span = 300) {
    const first = t => this.plan(src, dst, t, 1).filter(j => j.arr <= by).sort((a, b) => b.dep - a.dep || a.arr - b.arr)[0] || null; let lo = by - span, hi = by, best = first(lo); if (!best) return null;
    for (let k = 0; k < 8 && hi - lo > 1.5; k++) { const m = (lo + hi) / 2, j = first(m); if (j) { lo = m; if (j.dep >= best.dep) best = j; } else hi = m; } return best;
  }
  /* The same trip with one change where direct trains exist: a slow train to Dadar, say, and a fast one from there.
     Only ways that get you there at least `gain` minutes before every direct train you could still catch. */
  relay(src, dst, t0, gain = 3) {
    const D = this.departures(src.members, t0 - 90, t0 + 240, dst.members).filter(l => this.leaves(l) >= t0 && this.going(l)), by = new Map(), out = [];
    for (const l of this.departures(src.members, t0 - 90, t0 + 50).filter(x => this.going(x))) {
      if (this.leaves(l) < t0) continue; const S = l.tr.pat.stops, late = this.delay(l.tr, l.day);
      for (let k = l.a + 1; k < S.length && !dst.members.includes(S[k]); k++) { if (src.members.includes(S[k])) break; const x = { ...l, b: k, to: S[k], arr: l.day * DAY + l.tr.t[k] }; if (!by.has(S[k])) by.set(S[k], []); by.get(S[k]).push([x, x.arr + late]); }
    }
    for (const [hub, L] of by) {
      const from = Math.min(...L.map(x => x[1])) + 3;
      for (const y of this.departures([hub], from - 90, from + 60, dst.members).filter(x => this.going(x))) {
        const go = this.leaves(y); let x = null; for (const [l, at] of L) if (at + 3 <= go && l.tr !== y.tr && (!x || this.leaves(l) > this.leaves(x[0]) || (this.leaves(l) === this.leaves(x[0]) && at < x[1]))) x = [l, at]; if (!x) continue;
        const j = this.#journey([x[0], y]), best = D.filter(l => this.leaves(l) >= j.dep).reduce((m, l) => Math.min(m, this.reaches(l)), Infinity); j.gain = best - j.arr; j.spare = go - x[1]; if (j.gain >= gain) out.push(j);
      }
    }
    // one way for each second train: leave as late as possible, then change with the most time in hand
    const one = new Map(); for (const j of out) { const k = this.key(j.rides[1].tr, j.rides[1].day), o = one.get(k); if (!o || j.dep > o.dep || (j.dep === o.dep && j.spare > o.spare)) one.set(k, j); }
    const L = [...one.values()]; return L.filter(j => !L.some(o => o !== j && o.dep >= j.dep && o.arr <= j.arr && (o.dep > j.dep || o.arr < j.arr))).sort((a, b) => a.arr - b.arr);
  }
  hasDirect(src, dst) { return src.members.some(s => this.stations[s].calls.some(([id, k]) => dst.members.some(d => this.trains[id].pat.ord.get(d) > k))); }
  nearest(lat, lon, n = 3, railOnly = false) {
    return this.places.filter(p => !railOnly || p.rail).map(p => ({ p, km: kmBetween([lat, lon], [p.lat, p.lon]) })).sort((a, b) => a.km - b.km).slice(0, n);
  }
}

// ── outstation trains ───────────────────────────────────────────────────
export class Outstation {
  /* `hubs`: which place of the chosen city stands for a station code. Without it, the file's own (Mumbai) is used. */
  constructor(raw, hubs) { this.version = raw.v; this.names = []; this.trains = []; this.byNo = new Map(); this.busy = new Map(); this.hubs = hubs; this.add(raw); }
  /* More trains, whose station numbers go on from the names already here. */
  add(raw) {
    const names = this.names.concat(this.hubs ? raw.names.map(([n, h, c]) => [n, this.hubs[c || h] || '', c || h]) : raw.names); this.names = names;
    const more = raw.tr.map(([no, name, days, start, f]) => {
      const stops = []; let t = start;
      for (let i = 0; i < f.length; i += 3) { t += f[i + 1]; const arr = t; t += f[i + 2]; stops.push({ n: names[f[i]][0], hub: names[f[i]][1], c: names[f[i]][2] || names[f[i]][1], arr, dep: t }); }
      return { no, name, days, stops, from: stops[0].n, to: stops[stops.length - 1].n };
    });
    this.trains = this.trains.concat(more); for (const t of more) { this.byNo.set(t.no, t); for (const s of t.stops) this.busy.set(s.n, (this.busy.get(s.n) || 0) + 1); } for (const n of names) if (!this.busy.has(n[0])) this.busy.set(n[0], 0); return this;
  }
  /* `days` counts from the first station; null when the source didn't say. */
  runsFrom(t, day) { return t.days ? !!(t.days >> dowOf(day) & 1) : null; }
  at(t, day, abs) {
    const m = abs - day * DAY, S = t.stops, n = S.length - 1;
    if (m < S[0].dep) return { state: 'before', i: 0, f: 0 };
    if (m >= S[n].arr) return { state: 'ended', i: n, f: 0 };
    let i = 0; while (m >= S[i + 1].arr) i++;
    return m < S[i].dep ? { state: 'dwell', i, f: 0 } : { state: 'moving', i, f: (m - S[i].dep) / (S[i + 1].arr - S[i].dep || 1) };
  }
  /* Trains from one set of stations to another, by name, leaving in [from, until). An empty set means "anywhere". */
  between(A, B, from, until) {
    const a = new Set(A), b = new Set(B), out = [];
    for (const t of this.trains) {
      let i = -1, j = -1; const S = t.stops;
      if (!a.size) { j = S.findIndex((s, k) => k && b.has(s.n)); if (j < 0) continue; i = 0; }
      else for (let k = 0; k < S.length; k++) { if (a.has(S[k].n)) { i = k; if (!b.size) break; } else if (i >= 0 && b.has(S[k].n)) { j = k; break; } }
      if (i < 0 || i === S.length - 1 || (b.size && j < 0)) continue; if (j < 0) j = S.length - 1;
      for (let day = dayOf(from - S[i].dep); day * DAY + S[i].dep < until; day++) { const dep = day * DAY + S[i].dep, runs = this.runsFrom(t, day); if (dep >= from && runs !== false) out.push({ t, i, j, day, dep, arr: day * DAY + S[j].arr, sure: runs === true }); }
    }
    return out.sort((x, y) => x.dep - y.dep || x.arr - y.arr);
  }
  /* Trains calling at one of our stations on the given India-time day. */
  calling(codes, day) {
    const out = [];
    for (const t of this.trains) t.stops.forEach((s, i) => {
      if (!codes.includes(s.hub)) return;
      const start = day - Math.floor(s.dep / DAY), runs = this.runsFrom(t, start);
      if (runs !== false) out.push({ t, i, day: start, dep: start * DAY + s.dep, arr: start * DAY + s.arr, sure: runs === true, ends: i === t.stops.length - 1 });
    });
    return out.sort((a, b) => a.dep - b.dep);
  }
}
