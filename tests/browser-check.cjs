const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN || undefined});
  try {
    const context = await browser.newContext({ viewport: {width: 390, height: 844} });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => console.error('CSP', event.violatedDirective));
    });
    page.on('console', msg => { if (msg.text().startsWith('CSP ')) errors.push(msg.text()); });
    const base = process.env.APP_URL || 'http://localhost:3000';
    await page.goto(base);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload();
    await page.locator('#btnChooseOrigin').click();
    await page.getByRole('searchbox').fill('Andheri');
    await page.getByRole('button', {name:/Andheri Western line/}).click();
    await page.getByRole('button', {name:'View journey'}).click();
    assert(await page.getByRole('dialog').isVisible());
    await page.goBack();
    await page.getByRole('button', {name:'Plan journey'}).click();
    const form = page.locator('[data-form=plan]');
    await form.getByLabel('From station').fill('NDLS');
    await form.getByLabel('To station').fill('MMCT');
    await form.getByRole('button', {name:'Find journeys'}).click();
    await page.getByText(/You’re offline/).waitFor();
    await context.setOffline(false);
    await context.route('**/proxy/v1/**', route => route.fulfill({
      json: {success:true, data:{trains:[]}}
    }));
    await page.getByRole('button', {name:'Try again'}).click();
    await page.getByText('RailRadar has no results for this selection.').waitFor();
    await page.getByRole('button', {name:'Settings', exact:true}).click();
    await page.getByRole('link', {name:'Privacy policy'}).click();
    await page.getByRole('heading', {name:'TrainTrack privacy policy'}).waitFor();
    await page.goBack();
    await page.getByRole('heading', {name:'Settings'}).waitFor();
    assert.deepEqual(errors, []);
    console.log('Offline relaunch, timetable, sheet Back, reconnection, planner retry, privacy and CSP checks passed.');
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
