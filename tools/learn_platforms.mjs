/* Adds platforms seen on saved live reports to js/platforms.js.
   node tools/learn_platforms.mjs <folder of saved reports> "<day, as in 2 January 2027>"
   A report is a station board (CODE.json) or one train's run (12345.json). The newest sighting of a train at a station wins. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { SEEN } from '../js/platforms.js';
const [dir, day] = process.argv.slice(2), file = new URL('../js/platforms.js', import.meta.url), net = JSON.parse(readFileSync(new URL('../data/local.json', import.meta.url)));
const SAME = { DR: 'DDR', SIN: 'SION', SWDV: 'SWDK', KJRD: 'KJMG' }, known = new Set(net.st.map(s => s[0]).concat('DDR')), now = {};
const put = (c, no, p) => { c = SAME[c] || c; p = String(p ?? '').replace(/\s/g, ''); if (known.has(c) && /^9\d{4}$/.test(no) && /^\d{1,2}A?(,\d{1,2}A?)*$/.test(p)) (now[c] ??= {})[no] = p; };
for (const [c, m] of Object.entries(SEEN)) for (const [p, l] of Object.entries(m)) for (const no of l.split(' ')) put(c, no, p);
for (const f of readdirSync(dir)) {
  let d; try { d = JSON.parse(readFileSync(`${dir}/${f}`)); d = d.data || d; } catch { continue; }
  for (const x of d.trains || []) if (/Suburban/.test(x.train.type)) put(f.slice(0, -5), x.train.number, x.stop.platform);
  for (const s of d.route || []) put((s.station || s).code || s.stationCode, d.trainNumber, s.platform);
}
const out = Object.keys(now).sort().map(c => { const by = {}; for (const no of Object.keys(now[c]).sort()) (by[now[c][no]] ??= []).push(no); return `  ${c}: { ${Object.keys(by).sort().map(p => `"${p}": '${by[p].join(' ')}'`).join(', ')} },`; }), head = readFileSync(file, 'utf8').split('export')[0];
writeFileSync(file, `${day && !head.includes(day) ? head.replace(/ and (\d+ \w+ \d{4}|\d+ December 2026)\)/, `, $1 and ${day})`) : head}export const SEEN = {\n${out.join('\n')}\n};\n`);
console.log(Object.keys(now).length, 'stations', Object.values(now).reduce((n, m) => n + Object.keys(m).length, 0), 'sightings');
