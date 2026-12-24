/* Puts the new Android app on top of version 1.9.2, as on a real phone, and checks that the
   NEW screens open at the first start and saved routes stay. Needs git history and Playwright. */
const { chromium } = require('playwright'), http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict'), { execFileSync } = require('node:child_process');
const repo = path.join(__dirname, '..'), old = fs.mkdtempSync(path.join(os.tmpdir(), 'tt192-')); execFileSync('tar', ['-x', '-C', old], { input: execFileSync('git', ['-C', repo, 'archive', '4cfa8e4'], { maxBuffer: 1e8 }) });
const type = { js: 'text/javascript', css: 'text/css', html: 'text/html', json: 'application/json', png: 'image/png', woff2: 'font/woff2' };
(async () => {
  const b = await chromium.launch();
  for (const swThere of [true, false]) {
    let now = old; const s = http.createServer((q, r) => { let p = decodeURI(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const root = path.resolve(now === repo && p.startsWith('/start/') ? path.join(repo, 'native') : now), f = path.resolve(root, `.${p}`); if (!f.startsWith(root + path.sep)) { r.writeHead(403); return r.end(); } if (!fs.existsSync(f) || (now === repo && p === '/sw.js' && !swThere)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': type[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f)); }); await new Promise(r => s.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${s.address().port}`, c = await b.newContext(), text = async u => { const p = await c.newPage(); await p.goto(url + u); await p.waitForTimeout(2500); const t = await p.innerText('body'); await p.close(); return t; };
    await text('/'); assert.match(await text('/'), /Traveler/); const p = await c.newPage(); await p.goto(url); await p.evaluate(() => localStorage.setItem('traintrack2', JSON.stringify({ saved: [['BVI', 'CCG']] }))); await p.close();
    now = repo; const w = await text('/start/index.html'); assert.match(w, /window seat/); const q = await c.newPage(); await q.goto(url); await q.click('[data-act=enter]'); await q.waitForTimeout(800); const t = await q.innerText('body'); await q.close(); assert.match(t, /Your routes/); assert.match(t, /Borivali/); assert.doesNotMatch(t, /Traveler/); console.log('ok   update over 1.9.2 opens the new app', swThere); await c.close(); s.close();
  }
  await b.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
