/* Draws every icon from js/mark.js. Needs Playwright: NODE_PATH=$(npm root -g) node tools/icons.cjs */
const { chromium } = require('playwright'), path = require('node:path'), root = path.join(__dirname, '..');
(async () => {
  const { markBody } = await import('../js/mark.js'), b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 1400 } }), RES = 'native/android/app/src/main/res/';
  /* at: how large the mark is on its tile · shape: round corners, circle, full square or no tile */
  async function icon(file, px, { at = 1, shape = 'square', full = true, dark = false, solid = false } = {}) {
    const r = shape === 'round' ? 230 : shape === 'circle' ? 512 : 0, tile = shape === 'none' ? '' : `<rect width="1024" height="1024" rx="${r}" fill="${dark ? '#0d0e13' : 'url(#sky)'}"/>`;
    await p.setContent(`<style>*{margin:0}svg{display:block}</style><svg id="i" width="${px}" height="${px}" viewBox="0 0 1024 1024" style="color:${dark ? '#f4f6fb' : '#10162a'}"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#eef2f9"/></linearGradient></defs>${tile}<g transform="translate(512 512) scale(${at}) translate(-530 -491)">${markBody(full, dark ? '#5d6a8c' : '#a9b3c9')}</g></svg>`);
    await p.locator('#i').screenshot({ path: path.join(root, file), omitBackground: !solid });
  }
  /* One drawing that is sharp at any size: the opening, the menu and the browser tab. */
  require('node:fs').writeFileSync(path.join(root, 'icons/icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" color="#10162a"><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#eef2f9"/></linearGradient><rect width="1024" height="1024" rx="230" fill="url(#sky)"/><g transform="translate(-18 21)">${markBody(true, '#a9b3c9')}</g></svg>\n`);
  await icon('icons/icon-180.png', 180, { solid: true });   // iPhone rounds the corners itself
  for (const n of [192, 512]) { await icon(`icons/icon-${n}.png`, n, { shape: 'round' }); await icon(`icons/icon-maskable-${n}.png`, n, { at: .84 }); }
  await icon('icons/icon-32.png', 32, { shape: 'round', full: false, at: 1.08 });
  await icon('store/play/icon-512.png', 512, { solid: true });
  for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    await icon(`${RES}mipmap-${d}/ic_launcher.png`, 48 * k, { shape: 'round', full: k > 1 }); await icon(`${RES}mipmap-${d}/ic_launcher_round.png`, 48 * k, { shape: 'circle', at: .84, full: k > 1 });
    await icon(`${RES}mipmap-${d}/ic_launcher_foreground.png`, 108 * k, { shape: 'none', at: .66 }); await icon(`${RES}mipmap-${d}/ic_opening.png`, 108 * k, { shape: 'none', at: .6, dark: true });
  }
  const X = 'native/ios/App/App/Assets.xcassets/'; await icon(`${X}AppIcon.appiconset/AppIcon-512@2x.png`, 1024, { solid: true }); await icon(`${X}Splash.imageset/splash.png`, 1366, { at: .4, dark: true, solid: true });
  await b.close();
})();
