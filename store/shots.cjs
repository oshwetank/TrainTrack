/* Takes the store pictures from the real app. Needs Playwright and python3 -m http.server 3737.
   Live answers are ones saved from the real server on 23 December 2026. */
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), fix = f => fs.readFileSync(path.join(__dirname, '../tests/fixtures', f));
const SIZES = [['play/phone', 360, 720, 3], ['play/tablet', 800, 1280, 1.5], ['apple/iphone', 440, 956, 3], ['apple/ipad', 1032, 1376, 2]];
const SHOTS = [['1-home', 'comic', 'T10:30', '#/'], ['2-trains', 'comic', 'T21:03', '#/go/BVI/CCG'], ['3-change', 'pop', 'T10:30', '#/go/PL/GNSL'], ['4-train', 'truck', 'T21:03', '#/go/BVI/CCG', 'a'], ['5-night', 'ink', 'T18:20', '#/'], ['6-styles', 'glide', 'T17:20', '#/settings'], ['7-clean', 'calm', 'T21:03', '#/go/BVI/CCG'], ['8-map', 'calm', 'T10:30', '#/map']];
(async () => {
  const b = await chromium.launch(), jobs = SIZES.flatMap(z => SHOTS.map(s => [z, s]));
  const work = async () => { while (jobs.length) {
    const [[dir, width, height, deviceScaleFactor], [name, world, t, hash, open]] = jobs.shift(), c = await b.newContext({ viewport: { width, height }, deviceScaleFactor, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage();
    await c.route('**workers.dev/**', r => { const u = r.request().url(), f = /BVI/.test(u) ? 'board-BVI.json' : /(90892|92219)/.test(u) ? `train-${RegExp.$1}.json` : null; return r.fulfill({ status: f ? 200 : 404, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: f ? fix(f) : '{}' }); });
    await p.addInitScript(w => { localStorage.traintrack2 = JSON.stringify({ world: w, met: true, from: 'BVI', to: 'CCG', saved: [['BVI', 'CCG'], ['TNA', 'CSMT']], theme: w === 'ink' ? 'dark' : 'light' }); }, world);
    await p.goto(`http://localhost:3737/?at=2026-12-23${t}${hash}`); await p.waitForSelector('[data-ready] .view'); await p.waitForTimeout(1200); if (open) { await p.click('.cards.next > li:nth-child(2) a'); await p.waitForTimeout(1500); }
    fs.mkdirSync(path.join(__dirname, dir), { recursive: true }); await p.screenshot({ path: path.join(__dirname, dir, `${name}.jpg`), type: 'jpeg', quality: 80 }); await c.close();
  } };
  await Promise.all([work(), work(), work()]);
  const p = await (await b.newContext({ viewport: { width: 1024, height: 500 }, isMobile: true, serviceWorkers: 'block' })).newPage(); await p.goto('http://localhost:3737/');
  await p.evaluate(async () => { const { picture } = await import('./js/world/window.js'); document.head.insertAdjacentHTML('beforeend', '<style>body>*{display:none!important}body>.f{display:block!important;position:fixed;inset:0}.f canvas{width:1024px;height:500px;display:block}.f p{position:absolute;right:52px;top:44px;margin:0;background:#ffcf1f;color:#17130a;font:400 62px/1.1 Dhamaka;padding:14px 26px;box-shadow:0 0 0 4px #140c26,8px 8px 0 4px #140c26}</style>'); const f = document.createElement('div'); f.className = 'f'; f.innerHTML = '<canvas></canvas><p>TrainTrack</p>'; document.body.append(f); await document.fonts.load('40px Dhamaka'); picture(f.firstChild, { art: 'market', zone: 'town' }, 20810 * 1440 + 750, 'pop', { w: 1024, h: 500 }); });
  await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, 'play/feature-1024x500.jpg'), type: 'jpeg', quality: 90 }); await b.close();
})();
