/* Tries hard to break the app. Never touches the real live server: every answer here is made up.
   Needs Playwright and a server: python3 -m http.server 3737, then node tests/stress.cjs [name filter]
   SECS=20 is how long each random tapper runs, SEED=1 the first one's number (same seed, same taps). */
const { chromium } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const http = 'http://localhost:3737/', SECS = +process.env.SECS || 20, SEED = +process.env.SEED || 1, cors = { 'access-control-allow-origin': '*' };
const fix = f => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', f))), board = fix('board-BVI.json'), train = fix('train-90892.json');
const STYLES = ['comic', 'mewar', 'patta', 'truck', 'print', 'pop', 'ink', 'glide', 'grid', 'calm', 'ops'];
const lucky = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const EVIL = ['<img src=x onerror="window.hacked=1">', '"><svg onload="window.hacked=1">', "'-(window.hacked=1)-'", '</script><script>window.hacked=1</script>', 'javascript:window.hacked=1', '{{7*7}}', '\u202e\u0000\ud800', 'अ'.repeat(5000)];
const JUNK = [null, undefined, 0, -1, 1e308, NaN, '', ' ', [], {}, [[]], true, false, '9'.repeat(400), { toString: 1 }, ...EVIL];
/* The same answer with some values swapped for junk. */
const spoil = (v, r, p) => r() < p ? JUNK[Math.floor(r() * JUNK.length)] : Array.isArray(v) ? v.map(x => spoil(x, r, p)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, r, p)])) : v;
const poison = v => typeof v === 'string' && !/^\d{4,5}$|^\d{4}-\d\d-\d\d|^\d\d:\d\d/.test(v) ? EVIL[v.length % 4] : Array.isArray(v) ? v.map(poison) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, poison(x)])) : v;
const live = (c, make) => c.route('**workers.dev/**', async x => { const u = x.request().url(), a = await make(/stations/.test(u) ? board : train, u); if (a === null) return; if (a === 'cut') return x.abort(); return x.fulfill({ headers: cors, contentType: 'application/json', ...(a.status ? a : { body: JSON.stringify(a) }) }).catch(() => {}); });
const keep = (p, o) => p.addInitScript(o => { if (location.protocol === 'about:') return; if (!sessionStorage.kept) { sessionStorage.kept = 1; localStorage.traintrack2 = typeof o === 'string' ? o : JSON.stringify(o); } }, o);
const open = async (p, at, hash = '') => { await p.goto(`${http}?at=${at}${hash}`); await p.waitForSelector('[data-ready] .view', { state: 'attached' }); };
const sound = async (p, note) => { const s = await p.evaluate(() => ({ hacked: window.hacked, dead: /Something went wrong/.test(document.body.innerText), blank: document.querySelector('#main').innerText.trim().length < 5, wide: document.documentElement.scrollWidth - innerWidth, nan: /\bNaN\b|undefined|\[object|Infinity|Invalid Date/.exec(document.querySelector('#main').innerText)?.[0] })); assert.ok(!s.hacked, `${note}: injected code ran`); assert.ok(!s.dead, `${note}: screen broke`); assert.ok(!s.blank, `${note}: blank screen`); assert.ok(s.wide <= 1, `${note}: ${s.wide}px too wide`); assert.ok(!s.nan, `${note}: shows ${s.nan}`); };

async function tapper(p, c, seed) {
  const r = lucky(seed), log = [], bad = lucky(seed + 99), n = a => a[Math.floor(r() * a.length)]; c.setDefaultTimeout(4000);
  await live(c, async a => { const k = r(); if (k < .1) return 'cut'; if (k < .2) return { status: [429, 500, 503, 404][Math.floor(r() * 4)], body: 'no' }; if (k < .3) await new Promise(f => setTimeout(f, 3000)); return k < .6 ? spoil(a, bad, .06) : a; });
  await keep(p, { world: n(STYLES), from: 'BVI', to: 'CCG', still: r() < .2, sound: r() < .3, large: r() < .3 }); await p.setViewportSize(n([{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1024, height: 768 }]));
  await open(p, `2026-12-23T${n(['00:05', '03:10', '08:20', '13:59', '18:30', '21:03', '23:58'])}`); const end = Date.now() + SECS * 1000; let taps = 0;
  while (Date.now() < end) {
    const k = r(); let did = '';
    try {
      if (k < .74) did = await p.evaluate(q => { const top = document.querySelector('dialog[open]') || document, all = [...top.querySelectorAll('a[href^="#"],button,input,select')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && !e.disabled; }), e = all[Math.floor(q * all.length)]; if (!e) return 'nothing'; const s = `${e.tagName} ${e.dataset.act || e.getAttribute('href') || e.value || e.textContent.trim().slice(0, 20)}`; if (e.matches('[type=search],[type=text]')) { e.value = ['bor', 'zzz', '<b>', '9', 'चर्च', '()[\\', 'churchgate'][Math.floor(q * 997) % 7]; e.dispatchEvent(new Event('input', { bubbles: true })); } else if (e.matches('[type=time]')) { e.value = ['', '00:00', '23:59', '12:30'][Math.floor(q * 997) % 4]; e.dispatchEvent(new Event('change', { bubbles: true })); } else if (e.matches('select')) { e.selectedIndex = Math.floor(q * 997) % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); } else e.click(); return s; }, r());
      else if (k < .84) { did = 'back'; await p.evaluate(() => history.back()); } else if (k < .87) { did = 'forward'; await p.evaluate(() => history.forward()); }
      else if (k < .92) { did = 'scroll'; await p.evaluate(y => scrollTo(0, y), r() * 4000); } else if (k < .94) { did = 'reload'; await p.reload(); } else if (k < .97) { did = 'turn'; const v = p.viewportSize(); await p.setViewportSize({ width: v.height < 320 ? 390 : v.height, height: v.width }); }
      else { did = 'jump'; await p.evaluate(h => { location.hash = h; }, n(['#/go/BVI/CCG', '#/go/TNA/PNVL', '#/s/DDR', '#/out', '#/o/12951', '#/search/an', '#/settings', '#/l/WR', '#/t/5/20810'])); }
    } catch (e) { if (!/context was destroyed|navigat/i.test(e.message)) throw e; }
    log.push(did); taps++; if (r() < .3) await p.waitForTimeout(r() * 250);
    if (!p.url().startsWith(http)) { await p.goBack().catch(() => {}); if (!p.url().startsWith(http)) await open(p, '2026-12-23T08:20'); }
    if (taps % 12 === 0) try { await p.waitForTimeout(150); if (!p.url().startsWith(http)) await open(p, '2026-12-23T08:20'); await p.waitForSelector('[data-ready] .view', { state: 'attached' }); await sound(p, 'tapping'); } catch (e) { e.message += `\n  seed ${seed}, last: ${log.slice(-10).join(' | ')}`; throw e; }
  }
  return `${taps} taps`;
}
const checks = {
  ...Object.fromEntries([0, 1, 2, 3].map(i => [`random taps, person ${i + 1}`, (p, c) => tapper(p, c, SEED + i)])),
  async 'live answers full of attacks'(p, c) {
    await live(c, a => poison(a)); await keep(p, { world: 'pop', from: 'BVI', to: 'CCG' });
    for (const h of ['#/go/BVI/CCG', '#/s/BVI', '#/']) { await open(p, '2026-12-23T21:03', h); await p.waitForTimeout(900); await p.evaluate(() => document.querySelectorAll('[data-act=more],[data-act=all]').forEach(b => b.click())); await sound(p, h); }
    // the same words where they really can appear: a platform, a train's name
    await c.unrouteAll(); await live(c, a => { const b = structuredClone(a); b.data.trains?.forEach((t, i) => { if (t.stop) t.stop.platform = EVIL[i % 4]; if (t.train && !/^9/.test(t.train.number)) t.train.name = EVIL[i % 4]; }); b.data.route?.forEach((x, i) => { x.platform = EVIL[i % 4]; }); return b; });
    for (const h of ['#/go/BVI/CCG', '#/s/BVI']) { await open(p, '2026-12-23T21:03', h); await p.reload(); await p.waitForTimeout(1200); assert.ok(await p.evaluate(() => /hacked|onload|onerror/.test(document.body.innerText)), 'the attack text should show as plain text'); assert.equal(await p.locator('main img, main script').count(), 0); await sound(p, h); }
  },
  async 'live answers with 400 kinds of damage'(p, c) {
    await open(p, '2026-12-23T21:03'); const r = lucky(7), list = Array.from({ length: 400 }, (_, i) => JSON.stringify([spoil(board, r, [.002, .02, .1, .5][i % 4]), spoil(train, r, [.002, .02, .1, .5][i % 4])])); list.push('[null,null]', '[[],[]]', '[{"data":{"trains":{}}},{"data":{"route":{}}}]', '["x",5]');
    const got = await p.evaluate(async list => {
      const [L, { Net }, U] = await Promise.all([import('./js/live.js'), import('./js/engine.js'), import('./js/ui.js')]), g = async f => (await fetch(f)).json(), net = new Net(await g('data/local.json'), await g('data/geo.json')), now = 20810 * 1440 + 1263, bad = [], box = document.createElement('div'); document.body.append(box); U.useNet(net);
      const mine = net.departures(net.place('BVI').members, now - 60, now + 120, net.place('CCG').members), tr = net.trains.find(t => t.no === '90892');
      for (const [i, s] of list.entries()) try { const [b, t] = JSON.parse(s); L.applyBoard(net, L.readBoard(b), now, 'BVI', L.readFar(b)); const x = L.readTrain(net, tr, 20810, t, now); if (x) L.applyTrain(net, tr, 20810, x, now); box.innerHTML = [...mine.map(l => U.trainCard(l, now, { state: L.progress(net, l, now) }).html), ...L.live.extra.map(e => U.boardCard(e, now).html), ...L.live.far.map(e => U.boardCard(e, now, { far: true }).html)].join(''); if (box.querySelector('img,script,[onload],[onerror]')) bad.push(`${i} injected`); const m = /\bNaN\b|undefined|\[object|Infinity/.exec(box.innerText); if (m) bad.push(`${i} shows ${m[0]}`); } catch (e) { bad.push(`${i} ${e.stack.split('\n').slice(0, 2).join('')}`); }
      box.remove(); return bad;
    }, list); assert.deepEqual(got.slice(0, 5), []); await sound(p, 'after'); return `${list.length} answers`;
  },
  async 'damaged or hostile saved data'(p, c, b) {
    const J = JSON.stringify, x = EVIL[0], all = ['', '{', 'null', '[]', '5', '"x"', J({ saved: [null, 5, 'ab', [1, 2], [x, x], ['BVI']], trips: [null], recent: [null, {}, x], world: 'pop' }), J({ from: x, to: { a: 1 }, world: x }), J({ from: 'BVI', to: 'BVI', world: 'ink' }), J({ world: '__proto__' }), J({ world: 'constructor' }), '{"__proto__":{"world":"pop"},"world":"glide"}', J({ world: 'glide', walk: 'x', theme: x, h24: 'yes', holiday: { day: 'x' } }), J({ world: 'comic', walk: -1e9, holiday: 1 }),
      ...[{}, 1, { id: 1e9, no: 'x', day: 1, a: 0, b: 1 }, { id: 1, no: '9', day: 20810, a: 9, b: 1, off: x }, { id: 1.5, day: null }].map(ride => J({ world: 'truck', ride })), J({ world: 'mewar', saved: Array(20000).fill(['BVI', 'CCG']) })];
    for (const s of all) for (const h of ['', '#/settings', '#/search']) { const c2 = await b.newContext({ serviceWorkers: 'block' }), q = await c2.newPage(), er = []; q.on('pageerror', e => er.push(e.message)); await live(c2, () => ({ status: 503, body: '' })); await keep(q, s); await q.addInitScript(() => { localStorage['traintrack2-platforms'] = '[[1],null,{"a":1},["BVI|90001","<img src=x onerror=hacked=1>"]]'; }); await open(q, '2026-12-23T08:20', h); await sound(q, s.slice(0, 60)); assert.deepEqual(er, [], s.slice(0, 60)); await c2.close(); }
    return `${all.length * 3} starts`;
  },
  async 'strange addresses'(p, c) {
    await live(c, a => a); await keep(p, { world: 'print' }); const all = ['#/go/%3Cimg%20src=x%20onerror=hacked=1%3E/CCG', '#/go/BVI/BVI', '#/go/__proto__/constructor', '#/go/BVI/', '#/%', '#/%E0%A4%A', '#/t/999999999/20810', '#/t/1/99999999999', '#/t/1/0', '#/t/1/20810/9/2', '#/t/1/20810/0/999', '#/s/<svg onload=hacked=1>', '#/s/toString', '#/l/x', '#/l/WR/99', '#/o/00000', '#/o/12951/99999', `#/search/${encodeURIComponent(EVIL[0])}`, `#/search/${'a'.repeat(20000)}`, '#/search/%', '#/search/(((', '#javascript:hacked=1', '#/settings/x', '#/../../etc', `#/${'x/'.repeat(3000)}`];
    for (const h of all) { await open(p, '2026-12-23T08:20', h); await p.waitForTimeout(120); await sound(p, h.slice(0, 50)); }
    for (const q of ['?from=<img src=x onerror=hacked=1>&to=CCG', '?from=BVI&to=CCG&line=x', '?at=9999-99-99T99:99', '?at=<b>']) { await p.goto(http + q); await p.waitForSelector('[data-ready] .view'); await sound(p, q); } return `${all.length + 4} addresses`;
  },
  async 'every hour, midnight, new year, leap day, far years'(p, c) {
    await live(c, () => ({ status: 503, body: '' })); await keep(p, { world: 'ink', from: 'BVI', to: 'CCG' }); let n = 0;
    for (const t of ['2026-12-23T00:00', '2026-12-23T01:30', '2026-12-23T03:59', '2026-12-23T23:59', '2026-12-31T23:59', '2027-01-01T00:00', '2027-01-26T08:00', '2028-02-29T12:00', '2028-03-01T00:01', '2026-06-21T19:15', '2099-12-31T23:59', '1999-01-01T00:00']) for (const h of ['', '#/go/BVI/CCG', '#/go/TNA/CCG', '#/s/DDR', '#/out']) { await open(p, t, h); await p.waitForTimeout(60); await sound(p, `${t} ${h}`); n++; }
    const bad = await p.evaluate(async () => { const { Net } = await import('./js/engine.js'), g = async f => (await fetch(f)).json(), net = new Net(await g('data/local.json'), await g('data/geo.json')), bad = []; for (const tr of net.trains) for (const d of [-30, 0, 200]) { net.delays.set(net.key(tr, 20810), d); for (const m of [-9999, tr.t[0] - 1, tr.t[0], (tr.t[0] + tr.t.at(-1)) / 2, tr.t.at(-1), 9999]) { const w = net.where(tr, 20810, 20810 * 1440 + m); if (!w?.state || (w.km !== undefined && !Number.isFinite(w.km))) bad.push(`${tr.no} ${d} ${m}`); } } return [bad.length, bad[0], net.trains.length]; }); assert.equal(bad[0], 0, bad[1]); return `${n} screens, ${bad[2]} trains`;
  },
  async 'live server hangs, sends rubbish, or sends 300 MB'(p, c) {
    await keep(p, { world: 'mewar', from: 'BVI', to: 'CCG' }); let read = 0; await p.exposeFunction('sent', n => { read = n; });
    for (const [n, f] of [['hang', () => null], ['rubbish', () => ({ status: 200, body: '<html>' })], ['empty', () => ({ status: 200, body: '' })], ['cut', () => 'cut'], ['huge', () => null]]) { await c.unrouteAll(); await live(c, f); if (n === 'huge') await p.addInitScript(one => { const real = window.fetch; let big, n = 0; window.fetch = (u, o) => { if (!String(u).includes('workers.dev')) return real(u, o); big ||= new TextEncoder().encode(`{"data":{"trains":[${Array(2000).fill(one).join()}`); return Promise.resolve(new Response(new ReadableStream({ pull(k) { if ((n += big.length) > 3e8) k.close(); else { k.enqueue(big); window.sent(n); } } }))); }; }, JSON.stringify(board.data.trains[0])); await open(p, '2026-12-23T21:03', '#/go/BVI/CCG'); await p.reload(); await p.waitForSelector('.cards.next > li'); await p.waitForTimeout(n === 'huge' ? 2500 : 500); const t = Date.now(); await p.click('.cards.next > li a'); await p.waitForSelector('[data-track]'); assert.ok(Date.now() - t < 2500, `${n}: ${Date.now() - t} ms`); await sound(p, n); }
    assert.ok(read > 3e6 && read < 2e7, `read ${read}`); return `stopped a 300 MB answer after ${(read / 1e6).toFixed(0)} MB`;
  },
  async 'an hour of use does not fill the memory'(p, c) {
    await live(c, a => a); await keep(p, { world: 'pop', from: 'BVI', to: 'CCG' }); await open(p, '2026-12-23T21:03'); const d = await c.newCDPSession(p), size = async () => { await p.waitForTimeout(400); await d.send('HeapProfiler.collectGarbage'); await d.send('HeapProfiler.collectGarbage'); const m = await d.send('Memory.getDOMCounters'), h = await d.send('Runtime.getHeapUsage'); return { mb: h.usedSize / 1e6, nodes: m.nodes, ears: m.jsEventListeners }; };
    const round = n => p.evaluate(async n => { const w = ms => new Promise(f => setTimeout(f, ms)); for (let i = 0; i < n; i++) for (const h of ['#/go/BVI/CCG', '#/t/40/20810', '#/s/DDR', '#/out', '#/o/12951', '#/settings', '#/search/an', '#/']) { location.hash = h; await w(35); } }, n);
    await round(8); const a = await size(); await round(60); const b = await size(); assert.ok(b.mb < a.mb + 12, `memory ${a.mb.toFixed(1)} to ${b.mb.toFixed(1)} MB`); assert.ok(b.nodes < a.nodes * 1.6 + 800, `page parts ${a.nodes} to ${b.nodes}`); assert.ok(b.ears < a.ears * 1.6 + 60, `listeners ${a.ears} to ${b.ears}`); await sound(p, 'after'); return `480 screens, ${a.mb.toFixed(1)} to ${b.mb.toFixed(1)} MB, parts ${a.nodes} to ${b.nodes}`;
  },
  async 'changing style 80 times on a phone six times slower'(p, c) {
    await live(c, a => a); await keep(p, { world: 'comic', from: 'BVI', to: 'CCG' }); await open(p, '2026-12-23T18:30', '#/settings'); await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 6 }); await p.evaluate(async n => { for (let i = 0; i < n; i++) { const all = document.querySelectorAll('[name=world]'); all[i % all.length].click(); await new Promise(f => setTimeout(f, 60)); } }, 80);
    const t = Date.now(); await p.click('[data-act=back]'); await p.waitForSelector('.board'); await p.click('a.go'); await p.waitForSelector('.cards.next > li'); const ms = Date.now() - t; assert.ok(ms < 9000, `${ms} ms`); await sound(p, 'after'); return `then home and list in ${ms} ms`;
  },
  ...Object.fromEntries([0, 1].map(half => [`every screen in every style, small to wide, large text, half ${half + 1}`, async (p, c) => {
    await live(c, a => a); let n = 0; await open(p, '2026-12-23T18:30');
    for (const [w, h, large] of [[280, 653, false], [320, 568, true], [360, 780, true], [844, 390, false], [820, 1180, true], [1920, 1080, false]].filter((_, i) => i % 2 === half)) { await p.setViewportSize({ width: w, height: h }); for (const world of STYLES) { await p.evaluate(o => { localStorage.traintrack2 = JSON.stringify(o); }, { world, large, from: 'BVI', to: 'CCG', theme: n % 2 ? 'dark' : 'light' }); await p.reload(); await p.waitForSelector('[data-ready] .view', { state: 'attached' }); for (const s of ['#/', '#/go/BVI/CCG', '#/t/40/20810', '#/s/CSMT', '#/out', '#/settings']) { await p.evaluate(s => { location.hash = s; }, s); await p.waitForTimeout(40); await sound(p, `${w}px ${world} ${s}`); n++; } } }
    return `${n} screens`;
  }])),
};
(async () => {
  const b = await chromium.launch(), list = Object.entries(checks).filter(([n]) => !process.argv[2] || n.includes(process.argv[2])).filter((_, i) => !process.env.PART || i % +process.env.PART.split('/')[1] === +process.env.PART.split('/')[0]); let failed = 0;
  const work = async () => { while (list.length) { const [n, fn] = list.shift(), c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage(), er = []; c.setDefaultTimeout(15000); p.on('pageerror', e => er.push(e.stack.split('\n').slice(0, 3).join(' '))); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|CORS/.test(m.text())) er.push(m.text().slice(0, 300)); }); p.on('dialog', d => { er.push('a dialog opened'); d.dismiss(); }); const t = Date.now(); try { const say = await fn(p, c, b); assert.deepEqual([...new Set(er)].slice(0, 4), []); console.log(`ok   ${n}${say ? `: ${say}` : ''} (${((Date.now() - t) / 1000).toFixed(0)} s)`); } catch (e) { failed++; console.log(`FAIL ${n}\n  ${e.message.slice(0, 900)}\n  ${er.slice(0, 3).join('\n  ')}`); } await c.close(); } };
  await Promise.all(Array.from({ length: +process.env.JOBS || 6 }, work)); await b.close(); console.log(failed ? `${failed} failed` : 'all held up'); process.exit(failed ? 1 : 0);
})();
