/* Takes the store pictures from the real app. Needs Playwright and python3 -m http.server 3737.
   Live answers are ones saved from the real server on 23 December 2026. */
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), fix = f => fs.readFileSync(path.join(__dirname, '../tests/fixtures', f));
const SIZES = [['play/phone', 360, 720, 3], ['play/tablet', 800, 1280, 1.5], ['apple/iphone', 440, 956, 3], ['apple/ipad', 1032, 1376, 2]];
const SHOTS = [['1-home', 'board', 'T08:20', '#/'], ['2-trains', 'board', 'T21:03', '#/go/BVI/CCG'], ['3-change', 'deco', 'T10:30', '#/go/PL/GNSL'], ['4-train', 'calm', 'T21:03', '#/go/BVI/CCG', 'a'], ['5-night', 'ink', 'T18:20', '#/'], ['6-styles', 'silk', 'T17:20', '#/settings'], ['7-clean', 'indigo', 'T21:03', '#/go/BVI/CCG'], ['8-map', 'calm', 'T10:30', '#/map']];
(async () => {
  const b = await chromium.launch(), jobs = process.env.CARDS ? [] : SIZES.flatMap(z => SHOTS.map(s => [z, s]));
  const work = async () => { while (jobs.length) {
    const [[dir, width, height, deviceScaleFactor], [name, world, t, hash, open]] = jobs.shift(), c = await b.newContext({ viewport: { width, height }, deviceScaleFactor, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage();
    await c.route('**workers.dev/**', r => { const u = r.request().url(), f = /BVI/.test(u) ? 'board-BVI.json' : /(90892|92219)/.test(u) ? `train-${RegExp.$1}.json` : null; return r.fulfill({ status: f ? 200 : 404, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: f ? fix(f) : '{}' }); });
    await p.addInitScript(w => { localStorage.traintrack2 = JSON.stringify({ world: w, met: true, size: 0, from: 'BVI', to: 'CCG', saved: [['BVI', 'CCG'], ['TNA', 'CSMT']], theme: w === 'ink' ? 'dark' : 'light' }); }, world);
    await p.goto(`http://localhost:3737/?at=2026-12-23${t}${hash}`); await p.waitForSelector('[data-ready] .view'); await p.waitForTimeout(1200); if (open) { await p.click('.cards.next > li:nth-child(2) a'); await p.waitForTimeout(1500); }
    fs.mkdirSync(path.join(__dirname, dir), { recursive: true }); await p.screenshot({ path: path.join(__dirname, dir, `${name}.jpg`), type: 'jpeg', quality: 80 }); await c.close();
  } };
  await Promise.all([work(), work(), work()]);
  for (const [file, W, H] of [['play/feature-1024x500.jpg', 1024, 500], ['og-1200x630.jpg', 1200, 630]]) { const p = await (await b.newContext({ viewport: { width: W, height: H }, isMobile: true, serviceWorkers: 'block' })).newPage(); await p.goto('http://localhost:3737/');
  await p.setContent(`<style>@font-face{font-family:W;src:url(http://localhost:3737/fonts/wordmark.woff2)}@font-face{font-family:A;src:url(http://localhost:3737/fonts/anek-latin.woff2);font-weight:400 800}*{margin:0}body{width:1024px;height:500px;zoom:${W / 1024};height:${H / W * 1024}px;overflow:hidden;color:#f4f5f8;background:radial-gradient(70% 100% at 22% 54%,#262b3d,#151824 50%,#0d0e13 82%);display:grid;grid-template-columns:420px 1fr;align-items:center}svg{display:block;height:310px;margin:0 auto;overflow:visible}b{display:block;font:600 104px/1 W;letter-spacing:-.012em}p{font:500 33px/1.3 A;color:#d4d6de;margin-top:22px}</style>${(await import('../js/mark.js')).markSvg(true)}<div><b>RailVega</b><p>Locals, metro and trains<br>across India</p></div>`); await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, file), type: 'jpeg', quality: 90 }); } await b.close();
})();
