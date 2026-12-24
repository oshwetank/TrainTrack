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

/* night, dawn, morning, noon, gold, dusk: [sky top, middle, horizon, light on things, how strongly, cloud, windows lit].
   How each style draws its lines, patterns, trees and people is in styles.js. */
const S = (...r) => r.map(([a, b, c, l, k, cl, w]) => ({ top: rgb(a), mid: rgb(b), low: rgb(c), amb: rgb(l), k, cloud: rgb(cl), lit: w }));
export const WORLDS = {
  comic: {
    name: 'Clear Line', line: 'European comic strip: one even black line, flat clean colour',
    sky: S(['#1f3566', '#27427a', '#3d5c94', '#1c3166', .42, '#33508a', 1], ['#7fa6cc', '#a9bfd4', '#f0c9a8', '#a08aa8', .16, '#f3d3c4', .5], ['#8ec1e2', '#9ccbe6', '#dcebee', '#ffffff', 0, '#f6eee4', 0], ['#7fb8dd', '#8fc3e3', '#d3e8ef', '#ffffff', 0, '#fbf5ea', 0], ['#e9b56c', '#efc27e', '#f8dfa8', '#e08a4a', .13, '#fbe6c2', .15], ['#5b5f96', '#9a7196', '#e59a72', '#4a4478', .3, '#c98a96', .9]),
    role: { a: '#f0a22e', b: '#d32f27', c: '#4f8fa8', d: '#efe6da', e: '#e2b9a6', f: '#8fa3bd', roof: '#a8452f', stone: '#d8cdb8', leaf: '#4c8a4a', leaf2: '#7aa84e', trunk: '#8a5a38', water: '#5fa3c9', metal: '#8c97a3', sand: '#ecd29a', dark: '#1d1f28', glass: '#33424f', lit: '#ffd95c', ground: '#b9b2a6', bed: '#a89f92', white: '#fdf9f0', sign: '#ffcf1f', signInk: '#17130a', skin: '#c98a62' },
  },
  mewar: {
    name: 'Mewar Court', line: 'Rajasthani miniature: flat fields of colour, gold, leaf-by-leaf trees',
    sky: S(['#18233f', '#1d2b4b', '#26375a', '#1c2a4c', .3, '#33456c', 1], ['#8d4a4f', '#a85c54', '#d08a62', '#8a4a50', .1, '#d9a893', .5], ['#e0a93a', '#e5b244', '#eec468', '#ffffff', 0, '#f6e8c4', 0], ['#e2a932', '#e7b23a', '#efc45c', '#ffffff', 0, '#f4e3b4', 0], ['#b93a26', '#c1432a', '#d2603a', '#c04a2a', .05, '#e8b08a', .15], ['#5c2238', '#6d2a3e', '#9a4446', '#54233c', .2, '#a8626c', .9]),
    role: { a: '#e8a92c', b: '#b8281e', c: '#3f7f78', d: '#f6ead0', e: '#e59a9a', f: '#6f86ab', roof: '#a8342a', stone: '#eadfcb', leaf: '#2f5a38', leaf2: '#7d9a4a', trunk: '#6a4128', water: '#8fa3a6', metal: '#8f7a56', sand: '#e6c67c', dark: '#3a1a18', glass: '#5a2a24', lit: '#ffdc7a', ground: '#8f9f4c', bed: '#c9a25c', white: '#fcf5e4', sign: '#ffcf1f', signInk: '#17130a', skin: '#b57a4c' },
  },
  patta: {
    name: 'Pattachitra', line: 'Odisha scroll painting: bold outlines, every surface filled with pattern',
    sky: S(['#2a1a46', '#341f52', '#452a63', '#24163f', .26, '#5a3d7c', 1], ['#6d3266', '#7f3a68', '#a54f63', '#5c2c60', .1, '#b06f92', .5], ['#a8402c', '#b2472f', '#c25a38', '#ffffff', 0, '#cf7a5c', 0], ['#a63626', '#b03f2a', '#bf5030', '#ffffff', 0, '#cf7358', 0], ['#8c2a2e', '#9c332f', '#b84a34', '#8c2a2e', .06, '#c2685a', .15], ['#4d2258', '#64285f', '#8f3a5c', '#451f52', .18, '#94588c', .9]),
    role: { a: '#f4bb2e', b: '#c92c2a', c: '#2f8f86', d: '#fbeccb', e: '#ee9fb0', f: '#4f86c4', roof: '#7a3d8f', stone: '#c9a2d0', leaf: '#2f7a3c', leaf2: '#9cb63a', trunk: '#e8b48a', water: '#1e2f63', metal: '#7a6a9a', sand: '#f0c56a', dark: '#1f1020', glass: '#3a1838', lit: '#ffe27a', ground: '#a9b83c', bed: '#d9952e', white: '#fff8e6', sign: '#ffcf1f', signInk: '#17130a', skin: '#f2b83a' },
  },
  truck: {
    name: 'Horn OK Please', line: 'Indian truck art: glossy enamel, sun rays, lotuses and loud lettering',
    sky: S(['#14205c', '#1c2f7c', '#2c4aa4', '#121c58', .34, '#33499a', 1], ['#c2447e', '#e8705c', '#ffc04a', '#b0447a', .1, '#ffc9b0', .5], ['#0f7fa8', '#1a97b8', '#8fd6c4', '#ffffff', 0, '#e8f6f0', 0], ['#0d74b4', '#1a8cc8', '#8fd4e0', '#ffffff', 0, '#f2f8f4', 0], ['#cf3d1a', '#ea6a1c', '#ffc23a', '#d0481c', .08, '#ffd99a', .2], ['#52196e', '#a3226c', '#f0683a', '#4a1766', .24, '#d25a92', 1]),
    role: { a: '#ffc21a', b: '#e0261c', c: '#0f8f52', d: '#fff1cc', e: '#ff7fa8', f: '#1f5fc4', roof: '#d8341c', stone: '#ff9a1f', leaf: '#0f7a3c', leaf2: '#5fb52e', trunk: '#8a4418', water: '#1690cf', metal: '#5f7fb0', sand: '#ffd670', dark: '#1a1440', glass: '#1c3f7c', lit: '#fff07a', ground: '#0f8a4a', bed: '#d8531c', white: '#fffdf2', sign: '#ffcf1f', signInk: '#17130a', skin: '#c47a44' },
  },
  print: {
    name: 'Monsoon Print', line: 'Japanese woodblock: soft indigo, mist and slanting rain, all year',
    sky: S(['#1c2c48', '#2a4263', '#4c6a82', '#1f3152', .5, '#3f5a76', 1], ['#7a7f95', '#b9a3a3', '#e9c7a6', '#7a7088', .22, '#d8c2b8', .5], ['#4d7088', '#7e9ea8', '#d2d8ca', '#c9d6d4', .1, '#8aa5ae', 0], ['#517589', '#82a2ab', '#d6dbcd', '#d3dcd8', .08, '#8ca8b0', 0], ['#5d6f88', '#b08c86', '#eebf8c', '#b07a66', .18, '#ecd0b2', .2], ['#38486a', '#83708a', '#d08f78', '#46466a', .36, '#a08a9a', .9]),
    role: { a: '#d9b36a', b: '#b8513c', c: '#5f8a8c', d: '#e6dcc2', e: '#cf9c86', f: '#6f86a0', roof: '#56687c', stone: '#bdb8a6', leaf: '#3d5f56', leaf2: '#76906c', trunk: '#6d5a4a', water: '#34618a', metal: '#74828c', sand: '#dcc79a', dark: '#27303e', glass: '#4a5a6a', lit: '#f6d98a', ground: '#8a917f', bed: '#a39c88', white: '#f3eedd', sign: '#ffcf1f', signInk: '#17130a', skin: '#c79674' },
  },
  pop: {
    name: 'Pop Dhamaka', hero: 'Dabba Dash', line: 'Action comic: big printed dots, thick lines, and Dabba Dash racing over the rooftops',
    sky: S(['#33209a', '#4a2cb4', '#8a3cc4', '#2a1a86', .3, '#5a44c0', 1], ['#c03a9a', '#ee6a8a', '#ffc24a', '#a03a90', .1, '#ffc6d6', .5], ['#16b4c4', '#48c8cc', '#fff08a', '#ffffff', 0, '#ffffff', 0], ['#12a6d0', '#40c0dc', '#ffee7a', '#ffffff', 0, '#ffffff', 0], ['#f0447a', '#ff7a5a', '#ffd84a', '#e84a6a', .06, '#ffe2c0', .2], ['#6a22a8', '#b22c9c', '#ff7a5a', '#5a1f9a', .22, '#e27ac0', 1]),
    role: { a: '#ffd91f', b: '#e8237f', c: '#12a89c', d: '#ffe9b8', e: '#ff8fb8', f: '#6a50d8', roof: '#f26a1f', stone: '#cfc4f0', leaf: '#1fa04a', leaf2: '#96cc2a', trunk: '#8a4a2a', water: '#1c8fdc', metal: '#9aa6c8', sand: '#ffdf8a', dark: '#1c1236', glass: '#3a4c9c', lit: '#fff27a', ground: '#b7a6e6', bed: '#e09ab8', white: '#fffdf6', sign: '#ffcf1f', signInk: '#17130a', skin: '#b9723f' },
  },
  ink: {
    name: 'Midnight Ink', hero: 'Signal Didi', line: 'Noir comic: black ink, white paper, one red, and Signal Didi above the tracks',
    sky: S(['#1c1d24', '#24252d', '#3a3b45', '#1c1d24', .24, '#3c3d47', 1], ['#8d8a88', '#aaa5a0', '#dcd4ca', '#8d8a88', .08, '#c4beb6', .5], ['#d5d1c8', '#dedad1', '#f1eee6', '#ffffff', 0, '#bab5ab', 0], ['#dad6cd', '#e2ded5', '#f4f1ea', '#ffffff', 0, '#bfbab0', 0], ['#b9aea4', '#ccc0b4', '#ecdccb', '#b9aea4', .04, '#9d938a', .15], ['#4c484c', '#6d6566', '#b39a8e', '#4c484c', .16, '#857a78', 1]),
    role: { a: '#efeadf', b: '#d8322a', c: '#c9c5bb', d: '#f1eee6', e: '#dcd7cc', f: '#a8a59d', roof: '#77756f', stone: '#d3cfc5', leaf: '#3c3c40', leaf2: '#5a5a5c', trunk: '#4a4848', water: '#16171c', metal: '#8a8982', sand: '#dad4c5', dark: '#101014', glass: '#24242a', lit: '#fff8e2', ground: '#b5b1a7', bed: '#8f8c84', white: '#f8f5ee', sign: '#ffcf1f', signInk: '#17130a', skin: '#dccdb8' },
  },
  glide: {
    name: 'Sky Deco', hero: 'Patang', line: '1930s poster: airbrushed towers, search beams, and Patang riding a giant kite',
    sky: S(['#0a2a3a', '#10404e', '#2a6a72', '#0c2e40', .4, '#4c8088', 1], ['#5a7f94', '#c99a92', '#f6cda0', '#7a7890', .14, '#f4d8c4', .5], ['#3f9aa6', '#8cc4bc', '#f4e8c8', '#ffffff', 0, '#fff8e8', 0], ['#2f8c9e', '#82c0bc', '#f2e8ca', '#ffffff', 0, '#fff8e8', 0], ['#3a7482', '#d99a72', '#fbd49a', '#d08a62', .12, '#ffe6c2', .2], ['#1c3c56', '#7a5a7c', '#ea9a74', '#2c3c5c', .3, '#c49a9c', 1]),
    role: { a: '#e8b27a', b: '#c4553f', c: '#2f8a8c', d: '#f2e2c2', e: '#e9b8a0', f: '#4f8794', roof: '#a8543f', stone: '#dccdb0', leaf: '#2c7466', leaf2: '#6fa57e', trunk: '#5c4638', water: '#1d7488', metal: '#8aa0a4', sand: '#eccf98', dark: '#0f2f38', glass: '#255460', lit: '#ffe6a0', ground: '#b9c4a8', bed: '#a8a08c', white: '#fdf6e6', sign: '#ffcf1f', signInk: '#17130a', skin: '#b97c54' },
  },
};
export const ORDER = Object.keys(WORLDS);
/* Clean styles: no picture, no trains, nothing that moves. The drawing engine stays off.
   Their look is in css/app.css; the colours here are only for the small preview:
   header, words on it, page, card, ink, quiet ink, button, corner. */
export const CLEAN = {
  grid: { name: 'Timetable', line: 'Railway signage: black, white, one red, ruled lines and big times', c: ['#111112', '#ffffff', '#ffffff', '#ffffff', '#111112', '#8d8e92', '#c4001f', 0] },
  calm: { name: 'Executive', line: 'Quiet and roomy: soft cards, navy, plenty of space', c: ['#ffffff', '#16202e', '#f2f4f7', '#ffffff', '#16202e', '#9aa5b4', '#1f3a68', 7] },
  ops: { name: 'Control Room', line: 'Compact: the most trains on one screen, times lined up', c: ['#0b0f12', '#ffb52e', '#0b0f12', '#151c21', '#e4eaed', '#70808a', '#ffb52e', 2] },
};
export const STYLE_KEYS = [...ORDER, ...Object.keys(CLEAN)];

/* The sky for a style at a minute of the day: always a smooth step between two paintings. */
export function light(world, abs, lat, lon) {
  const day = Math.floor(abs / 1440), m = abs - day * 1440, s = sun(day, lat, lon), P = WORLDS[world].sky;
  const K = [[0, 0], [s.rise - 62, 0], [s.rise - 8, 1], [s.rise + 65, 2], [s.noon, 3], [s.set - 130, 3], [s.set - 32, 4], [s.set + 14, 5], [s.set + 66, 0], [1440, 0]];
  let i = 0; while (i < K.length - 2 && m >= K[i + 1][0]) i++;
  const t = (m - K[i][0]) / (K[i + 1][0] - K[i][0]), a = P[K[i][1]], b = P[K[i + 1][1]], o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? mix(a[k], b[k], t) : a[k] + (b[k] - a[k]) * t;
  const up = (m - s.rise) / (s.set - s.rise), night = m < s.rise ? (m + 1440 - s.set) / (1440 - s.set + s.rise) : (m - s.set) / (1440 - s.set + s.rise);
  return { ...o, sun: up >= -.03 && up <= 1.04 ? up : null, moon: up < -.03 || up > 1.04 ? night : null, day };
}
