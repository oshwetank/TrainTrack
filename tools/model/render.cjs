/* Makes img/train/*.webp from train.js. Needs: npm i three esbuild (anywhere, given as argument 1), Playwright and Chromium.
   node tools/model/render.cjs <folder with node_modules> */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), nm = path.resolve(process.argv[2], 'node_modules'), out = path.join(__dirname, '../../img/train');
const js = require(path.join(nm, 'esbuild')).buildSync({ entryPoints: [path.join(__dirname, 'train.js')], bundle: true, write: false, format: 'iife', nodePaths: [nm] }).outputFiles[0].text;
(async () => {
  fs.mkdirSync(out, { recursive: true }); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage(); p.on('pageerror', e => console.log(e.message)); await p.setContent('<body>'); await p.addScriptTag({ content: js });
  for (const k of ['cream', 'silver', 'pink']) for (const t of ['lead', 'mid', 'mid2', 'tail']) {
    const u = await p.evaluate(async ([k, t]) => { const im = new Image(); im.src = shoot(k, t, 8); await im.decode(); let c = document.createElement('canvas'); c.width = im.width / 2.6666; c.height = im.height / 2.6666; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL('image/webp', .84); }, [k, t]);
    const d = Buffer.from(u.split(',')[1], 'base64'); fs.writeFileSync(path.join(out, `${k}-${t}.webp`), d); console.log(k, t, d.length);
  } await b.close();
})();
