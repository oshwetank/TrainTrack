/* The light. Real sunrise and sunset, and how each art style paints the hours.
   Pure sums, no drawing, so it can be tested. Colours are [r, g, b]. */
const D = Math.PI / 180;
export const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
export const css = (c, a = 1) => a === 1 ? `rgb(${c.map(Math.round).join()})` : `rgba(${c.map(Math.round).join()},${a})`;
const lin = x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
export const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

/* Sunrise and sunset in minutes after midnight, India time. Good to a few minutes. */
export function sun(day, lat = 19.07, lon = 72.88) {
  const d = new Date(day * 864e5), n = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5), g = 2 * Math.PI / 365 * (n - 1);
  const eq = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const dec = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g);
  const ha = Math.acos(Math.cos(90.833 * D) / (Math.cos(lat * D) * Math.cos(dec)) - Math.tan(lat * D) * Math.tan(dec)) / D, noon = 720 - 4 * lon - eq + 330;
  return { rise: noon - 4 * ha, set: noon + 4 * ha, noon };
}
export const isDark = (abs, s = sun(Math.floor(abs / 1440))) => { const m = ((abs % 1440) + 1440) % 1440; return m < s.rise - 15 || m > s.set + 12; };
export const season = day => { const m = new Date(day * 864e5).getUTCMonth(); return m >= 5 && m <= 8 ? 'rain' : m >= 10 || m <= 1 ? 'winter' : 'summer'; };
/* Days when the station is dressed up. Moving festivals are listed by date, so nothing is guessed. */
const FEST = [['12-15', '01-01', 'star'], ['01-10', '01-15', 'kite'], ['01-24', '01-26', 'flag'], ['08-13', '08-15', 'flag'], ['2026-09-14', '2026-09-25', 'marigold'], ['2026-11-05', '2026-11-11', 'lantern'], ['2027-09-04', '2027-09-15', 'marigold'], ['2027-10-26', '2027-11-01', 'lantern']];
export function festival(day) { const s = new Date(day * 864e5).toISOString().slice(0, 10), md = s.slice(5); return FEST.find(([a, b]) => a.length > 5 ? s >= a && s <= b : a <= b ? md >= a && md <= b : md >= a || md <= b)?.[2] || ''; }

/* night, dawn, morning, noon, gold, dusk: [sky top, middle, horizon, light on things, how strongly, cloud, windows lit] */
const S = (...r) => r.map(([a, b, c, l, k, cl, w]) => ({ top: rgb(a), mid: rgb(b), low: rgb(c), amb: rgb(l), k, cloud: rgb(cl), lit: w }));
export const WORLDS = {
  poster: {
    name: 'Bombay Poster', line: 'Hand-painted, like the hoardings and the station boards', texture: 'grain',
    sky: S(['#0a2338', '#12405a', '#2f7078', '#0b2c48', .6, '#1f536b', 1], ['#255a72', '#d9836c', '#ffc56f', '#6b4560', .3, '#f0a184', .55], ['#2e8f98', '#8ccabb', '#ffe2a0', '#ffe9b0', .1, '#fff3d6', 0], ['#1c8ea1', '#7cc9c2', '#f3edbd', '#ffffff', 0, '#fff8e4', 0], ['#c9502c', '#f0893a', '#ffcf63', '#c2471f', .24, '#ffd58c', .15], ['#243c66', '#b9415c', '#ff9b4d', '#3f2f5c', .46, '#e0675a', .85]),
    role: { a: '#f2b233', b: '#d8452b', c: '#2f8f8a', d: '#efe0bd', e: '#e88a9c', f: '#3c5f8a', roof: '#8e2f26', stone: '#c9a878', leaf: '#2f6b45', leaf2: '#5c8f3a', trunk: '#5b3a2a', water: '#2b8a96', metal: '#5a6b75', sand: '#ecc987', dark: '#1a2b3a', glass: '#27485a', lit: '#ffd76a', ground: '#7a5a43', bed: '#a98a68', white: '#fbf1dc', sign: '#ffcf1f', signInk: '#17130a', skin: '#8a5338' },
  },
  anime: {
    name: 'Anime Sky', line: 'Towering clouds, clean lines, light you can feel', texture: 'none',
    sky: S(['#0a1444', '#1f347f', '#5a76c4', '#132468', .52, '#33509f', 1], ['#3d63b8', '#f09bab', '#ffe3b5', '#7a6fb8', .26, '#ffd0c8', .5], ['#2b7fe0', '#86c5fb', '#e6f6ff', '#dff1ff', .08, '#ffffff', 0], ['#1569d2', '#5cb0f7', '#d3efff', '#ffffff', 0, '#ffffff', 0], ['#2f63c4', '#f79a86', '#ffe7a8', '#e8835f', .2, '#ffe3c9', .15], ['#26286f', '#a24f9e', '#ffa587', '#4d3a86', .42, '#ea8fa8', .85]),
    role: { a: '#fff1d8', b: '#ff8f7a', c: '#8fd0c8', d: '#f7f4ee', e: '#ffc2cf', f: '#8db4e8', roof: '#c95f5f', stone: '#d9d2c5', leaf: '#3f9a5a', leaf2: '#7cc45c', trunk: '#7a5a4a', water: '#3f9be0', metal: '#8496ad', sand: '#ffe6b0', dark: '#2a3560', glass: '#7fa8d8', lit: '#fff0a0', ground: '#8f8a80', bed: '#b9b0a2', white: '#ffffff', sign: '#ffd21f', signInk: '#1c1a30', skin: '#c98a66' },
  },
  neon: {
    name: 'Neon Coast', line: 'Marine Drive after dark: palms, Deco curves, hot sunsets', texture: 'scan',
    sky: S(['#12082c', '#4a1470', '#d42a78', '#1c0a42', .66, '#6b1f7f', 1], ['#40206f', '#e0568c', '#ffb47c', '#5a2a78', .36, '#ff8f9c', .7], ['#0f7f9e', '#5cd0c9', '#ffd9b8', '#ffd3b0', .12, '#ffe9dc', 0], ['#0a86ab', '#4ed0cf', '#ffe0bd', '#ffffff', 0, '#fff0e4', 0], ['#a8246e', '#ff6a5c', '#ffcf6b', '#c22a66', .3, '#ff9a86', .3], ['#32106a', '#d8267c', '#ff9a52', '#4a1670', .55, '#f0568a', 1]),
    role: { a: '#ffd9c2', b: '#ff7f96', c: '#39c6bd', d: '#fff0e2', e: '#ffab7a', f: '#7f6fd8', roof: '#e0457f', stone: '#e8b8a0', leaf: '#157a6e', leaf2: '#2fae84', trunk: '#5a3050', water: '#1d9fb8', metal: '#6a5a92', sand: '#ffd29a', dark: '#1f0f3c', glass: '#3a4a8a', lit: '#ffe27a', ground: '#5a3a62', bed: '#8a6a86', white: '#fff6ee', sign: '#ffd21f', signInk: '#1a0b2e', skin: '#9a5a48' },
  },
  ticket: {
    name: 'Old Bombay', line: 'Ink and etching, from the days of cardboard tickets', texture: 'paper',
    sky: S(['#1d2620', '#27332b', '#36443a', '#26332b', 0, '#46564a', 1], ['#c3bf9c', '#d9caa0', '#e9d6a6', '#e0d2a6', 0, '#efe2bd', .4], ['#c8caa8', '#dad8b8', '#ebe6cb', '#e6e0c2', 0, '#f3efd9', 0], ['#cdd0b0', '#dcdcbf', '#ece9d2', '#e9e5cc', 0, '#f5f2e0', 0], ['#cdb98a', '#dfc692', '#efdcaa', '#e8d3a0', 0, '#f3e4bf', .2], ['#55564a', '#8c7f66', '#c7a878', '#a08f70', 0, '#a89878', .9]),
    role: { a: '#e3d9b4', b: '#a8483a', c: '#7f957c', d: '#ece5c8', e: '#cfa98a', f: '#8296a0', roof: '#97463a', stone: '#d3c79e', leaf: '#6f8560', leaf2: '#8e9d72', trunk: '#6f5f48', water: '#93a79c', metal: '#7d8278', sand: '#e6d8a8', dark: '#2c2f28', glass: '#59635a', lit: '#f0c860', ground: '#a3966f', bed: '#bdb083', white: '#f4efda', sign: '#e8c23a', signInk: '#1f1d14', skin: '#8f6b50' },
  },
};
export const ORDER = ['poster', 'anime', 'neon', 'ticket'];

/* The sky for a style at a minute of the day: always a smooth step between two paintings. */
export function light(world, abs, lat, lon) {
  const day = Math.floor(abs / 1440), m = abs - day * 1440, s = sun(day, lat, lon), P = WORLDS[world].sky;
  const K = [[0, 0], [s.rise - 62, 0], [s.rise - 8, 1], [s.rise + 65, 2], [s.noon, 3], [s.set - 130, 3], [s.set - 32, 4], [s.set + 14, 5], [s.set + 66, 0], [1440, 0]];
  let i = 0; while (i < K.length - 2 && m >= K[i + 1][0]) i++;
  const t = (m - K[i][0]) / (K[i + 1][0] - K[i][0]), a = P[K[i][1]], b = P[K[i + 1][1]], o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? mix(a[k], b[k], t) : a[k] + (b[k] - a[k]) * t;
  const up = (m - s.rise) / (s.set - s.rise), night = m < s.rise ? (m + 1440 - s.set) / (1440 - s.set + s.rise) : (m - s.set) / (1440 - s.set + s.rise);
  return { ...o, sun: up >= -.03 && up <= 1.04 ? up : null, moon: up < -.03 || up > 1.04 ? night : null, on: textOn(o), day };
}
/* Words sit on the upper sky: pick the ink that stays readable, and how much veil it needs. */
const INKS = [[[255, 255, 255], [8, 14, 30]], [[16, 22, 38], [255, 255, 255]]];
export function textOn(o) {
  const back = [o.top, mix(o.top, o.mid, .5), o.mid, o.cloud];
  const need = ([ink, veil]) => { let a = 0; while (a < .8 && Math.min(...back.map(b => contrast(ink, mix(b, veil, a)))) < 4.6) a += .02; return { ink, veil, a }; }, [w, d] = INKS.map(need);
  return w.a <= d.a + .06 ? w : d;
}
