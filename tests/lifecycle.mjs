/**
 * Lifecycle / race-condition tests in a real browser (Playwright + Chromium).
 *
 *   node tests/lifecycle.mjs
 *
 * Needs Playwright with Chromium installed (not a project dependency). The
 * app is served from this checkout through request interception — no server
 * — and the RailRadar proxy is mocked with tests/fixtures/board-ADH.json,
 * a real response for Andheri. Time is driven with Playwright's fake clock.
 * Each case reproduces a race from the state audit (R1–R8) or a router
 * invariant (R9–R10) or a compatibility case (R11) and asserts the fixed
 * behaviour. Exit code 1 on failure.
 */
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT  = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* The app dates live data by meta.timestamp; these tests fast-forward the
   clock, so drop it and let the page clock date each mocked answer as fresh
   (as a real proxy answer would be). */
const BOARD = (() => {
  const j = JSON.parse(readFileSync(path.join(ROOT, 'tests/fixtures/board-ADH.json'), 'utf8'));
  delete j.meta.timestamp;
  return JSON.stringify(j);
})();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const PROXY = 'traintrack-proxy.oshwetank.workers.dev';
const BETWEEN = readFileSync(path.join(ROOT, 'tests/fixtures/between-ADH-CCG.json'), 'utf8');
const BOARD_NOW = '2026-11-29T21:06:22+05:30';      /* when the fixture was captured */

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'ok    ' : 'FAIL  '} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
}

async function session({ prefs = {}, at = BOARD_NOW, failDisruptions = false, proxyDelayMs = 300, init } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  const hits = [];
  const proxy = { delayMs: proxyDelayMs, hold: null };
  await ctx.route('**/*', async route => {
    const u = new URL(route.request().url());
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (u.hostname === PROXY) {
      hits.push(u.pathname);
      if (proxy.hold) await proxy.hold;
      await new Promise(r => setTimeout(r, proxy.delayMs));
      if (u.pathname === '/proxy/stations/ADH/live') {
        return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: BOARD });
      }
      if (u.pathname === '/proxy/trains/between/ADH/CCG') {
        return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: BETWEEN });
      }
      return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{}' });
    }
    if (u.hostname !== 'traintrack.test') return route.abort();
    if (failDisruptions && u.pathname === '/disruptions.json') return route.abort();
    const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
    return route.fulfill({ status: existsSync(f) ? 200 : 404, contentType: TYPES[path.extname(f)] || 'text/plain', body: existsSync(f) ? readFileSync(f) : '' });
  });
  await ctx.addInitScript(p => {
    for (const [k, v] of Object.entries(p)) localStorage.setItem(k, JSON.stringify(v));
  }, prefs);
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(at) });
  /* After the fake clock, so wrappers around timers see its setInterval */
  if (init) await page.addInitScript(init);
  const boardHits = () => hits.filter(h => h.startsWith('/proxy/stations/')).length;
  return { browser, page, hits, boardHits, proxy };
}

const setHidden = (page, hidden) => page.evaluate(h => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
const text = (page, sel) => page.$eval(sel, e => e.innerText.replace(/\s+/g, ' ').trim());
const ADH = { tt_line: 'western', tt_from: 'ADH' };

/* R1 · one board request per start, cold and warm (IDB-cached) */
{
  const { browser, page, boardHits, hits } = await session({ prefs: ADH });
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1500);
  check('R1 cold start fetches the board once', boardHits() === 1, `${boardHits()} requests`);
  hits.length = 0;
  await page.reload(); await page.waitForTimeout(1500);
  check('R1 warm start fetches the board once', boardHits() === 1, `${boardHits()} requests`);

  /* R2 · returning to the foreground after the board went stale */
  await setHidden(page, true);
  await page.clock.runFor(6 * 60_000);
  hits.length = 0;
  await setHidden(page, false); await page.waitForTimeout(1500);
  check('R2 foreground return fetches the board once', boardHits() === 1, `${boardHits()} requests`);
  await browser.close();
}

/* R3 · booted in a background tab, then shown: exactly one set of timers */
{
  const { browser, page } = await session({
    prefs: ADH,
    init: () => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      const si = window.setInterval, ci = window.clearInterval;
      window.__timers = new Set();
      window.setInterval = (f, ms, ...a) => { const id = si(f, ms, ...a); if (ms === 60000) window.__timers.add(id); return id; };
      window.clearInterval = id => { window.__timers.delete(id); return ci(id); };
    },
  });
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1200);
  const hidden = await page.evaluate(() => window.__timers.size);
  await setHidden(page, false); await page.waitForTimeout(300);
  await setHidden(page, false); await page.waitForTimeout(300);   /* duplicate event */
  const visible = await page.evaluate(() => window.__timers.size);
  check('R3 no timers while booted hidden; two once visible (even after a repeated event)', hidden === 0 && visible === 2, `hidden=${hidden} visible=${visible}`);
  await browser.close();
}

/* R4 · auto-refresh off: an expired board is replaced, not stuck */
{
  const { browser, page, boardHits, hits } = await session({ prefs: { ...ADH, tt_autorefresh: false } });
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1500);
  /* Let the board expire while hidden (a request started mid fast-forward
     would hit its 8 s timeout instantly), then come back. */
  await setHidden(page, true);
  await page.clock.runFor(20 * 60_000);
  hits.length = 0;
  await setHidden(page, false); await page.waitForTimeout(1500);
  const bar = await text(page, '#resultsHeader');
  check('R4 auto-refresh off: expired board refetched and shown live', boardHits() >= 1 && /Live/.test(bar), `requests=${boardHits()} bar="${bar}"`);
  await browser.close();
}

/* R5 · alerts load failure is shown as a failure, then recovers */
{
  const { browser, page } = await session({ failDisruptions: true });
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(800);
  await page.click('.bottom-nav [data-view=alerts]'); await page.waitForTimeout(800);
  const t = await text(page, '#alertsList');
  check('R5 failed alerts load says so (not "running normally")', /Couldn.t load/.test(t) && !/running normally/.test(t), `"${t}"`);
  await browser.close();
}

/* R6 · the save-journey button always matches what is stored */
{
  const { browser, page } = await session({ prefs: { ...ADH, tt_to: 'CCG' } });
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1500);
  const state = () => page.evaluate(() => ({
    pressed: document.querySelector('[data-action=save]')?.getAttribute('aria-pressed'),
    stored: JSON.parse(localStorage.getItem('tt_favs') || '[]').length,
    chips: document.querySelectorAll('#savedJourneys:not([hidden]) .journey-badge').length,
  }));
  await page.click('[data-action=save]'); await page.waitForTimeout(150);
  const saved = await state();
  await page.click('[data-action=save]'); await page.waitForTimeout(150);
  const unsaved = await state();
  check('R6 save-journey button, saved chips and storage always agree',
    saved.pressed === 'true' && saved.stored === 1 && saved.chips === 1 &&
    unsaved.pressed === 'false' && unsaved.stored === 0 && unsaved.chips === 0,
    JSON.stringify({ saved, unsaved }));
  await browser.close();
}

/* R8 · departure alerts: catchable trains only, one at a time */
{
  const { browser, page } = await session({
    prefs: { ...ADH, traintrack_walk_time: 10 },
    at: '2026-11-30T08:20:00+05:30',
    init: () => {
      window.__notes = [];
      window.Notification = class {
        static permission = 'granted';
        static requestPermission() { return Promise.resolve('granted'); }
        constructor(title, o) { window.__notes.push(o.body); }
      };
    },
  });
  await page.route(`**://${PROXY}/**`, r => r.abort());      /* timetable mode */
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1000);
  await page.clock.runFor(15 * 60_000); await page.waitForTimeout(300);
  const notes = await page.evaluate(() => window.__notes);
  const mins = notes.map(n => Number(/\(in (\d+) min\)/.exec(n)?.[1]));
  check('R8 at most 2 alerts in 15 min, all for catchable trains (≥ walk time)',
    notes.length >= 1 && notes.length <= 2 && mins.every(m => m >= 10), JSON.stringify(notes));
  await browser.close();
}

/* R9 · leaving the tracker by the bottom nav ends its session: a late live
       response must not redraw it */
{
  const { browser, page, proxy } = await session({ prefs: ADH });
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1500);
  let release; proxy.hold = new Promise(r => { release = r; });
  await page.click('.train-card >> nth=0'); await page.waitForTimeout(200);
  await page.click('.bottom-nav [data-view=alerts]'); await page.waitForTimeout(200);
  const before = await page.$eval('#journeyTracker', e => e.innerHTML.length);
  release(); proxy.hold = null; await page.waitForTimeout(1000);
  const after = await page.$eval('#journeyTracker', e => e.innerHTML.length);
  const visible = await page.isVisible('#journeyTracker');
  const view = await page.$eval('.nav-item.active', e => e.dataset.view);
  check('R9 late tracker response after leaving is ignored', before === after && !visible && view === 'alerts', `before=${before} after=${after} visible=${visible} nav=${view}`);
  await browser.close();
}

/* R10 · router: exactly one view visible; a fast Alerts→Settings switch
        leaves no stale fade class on Alerts */
{
  const { browser, page } = await session({});
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(800);
  await page.evaluate(() => {
    document.querySelector('.bottom-nav [data-view=alerts]').click();
    document.querySelector('.bottom-nav [data-view=settings]').click();
  });
  await page.waitForTimeout(400);
  const state = await page.evaluate(() => ({
    alertsActive: document.getElementById('alertsView').classList.contains('view-active'),
    visible: ['.home-container', '#journeyTracker', '#searchContainer', '#alertsView', '#settingsView']
      .filter(s => getComputedStyle(document.querySelector(s)).display !== 'none'),
  }));
  await page.click('.bottom-nav [data-view=home]'); await page.click('[data-action=pick-from]'); await page.waitForTimeout(200);
  const searchOnly = await page.evaluate(() => ['.home-container', '#searchContainer']
    .map(s => getComputedStyle(document.querySelector(s)).display));
  check('R10 one view at a time; no stale fade class',
    !state.alertsActive && state.visible.length === 1 && state.visible[0] === '#settingsView' && searchOnly[0] === 'none' && searchOnly[1] === 'flex',
    JSON.stringify({ ...state, searchOnly }));
  await browser.close();
}

/* R11 · old Safari: requestPermission takes a callback and returns undefined */
{
  const { browser, page } = await session({
    prefs: ADH,
    init: () => {
      window.__errors = [];
      window.addEventListener('error', e => window.__errors.push(e.message));
      window.addEventListener('unhandledrejection', e => window.__errors.push(String(e.reason)));
      let perm = 'default';
      window.Notification = class {
        static get permission() { return perm; }
        static requestPermission(cb) { perm = 'granted'; setTimeout(() => cb?.('granted'), 0); return undefined; }
        constructor() {}
      };
    },
  });
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1200);
  await page.click('[data-action=notify]'); await page.waitForTimeout(400);
  const errors = await page.evaluate(() => window.__errors);
  const stillOffered = await page.$('[data-action=notify]');
  check('R11 callback-style requestPermission works (no error, prompt cleared)', errors.length === 0 && !stillOffered, JSON.stringify(errors));
  await browser.close();
}

/* R12 · app shortcut / shared link: ?from=&to=&line= becomes the journey,
        and the address bar is cleaned so a reload doesn't re-apply it */
{
  const { browser, page } = await session({ at: '2026-11-30T09:00:00+05:30' });
  await page.goto('http://traintrack.test/?from=CSMT&to=TNA&line=central'); await page.waitForTimeout(1200);
  const bar = await text(page, '#journeyCard');
  const search = await page.evaluate(() => location.search);
  await page.goto('http://traintrack.test/?from=<script>&line=nope'); await page.waitForTimeout(800);
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('tt_from')));
  check('R12 launch params set the journey, clean the URL, and reject bad values',
    /CSMT/.test(bar) && /Thane/.test(bar) && search === '' && after === 'CSMT',
    `card="${bar}" search="${search}" fromAfterBadLink=${after}`);
  await browser.close();
}

/* R13 · the core flow: choose From, then To (opens by itself), see the real
        trains between them, tap one, and the tracker shows your trip */
{
  const { browser, page, hits } = await session({});
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1000);
  await page.click('[data-action=pick-from]');
  await page.fill('#searchInput', 'andh'); await page.click('.search-result-item >> nth=0'); await page.waitForTimeout(300);
  const toOpened = await page.isVisible('#searchContainer') && /going/.test(await text(page, '#searchTitle'));
  await page.fill('#searchInput', 'church'); await page.click('.search-result-item >> nth=0'); await page.waitForTimeout(1500);
  const card = await text(page, '#journeyCard');
  const rows = await page.$$eval('.journey-row', els => els.map(e => e.innerText.replace(/\s+/g, ' ')));
  const realTimetable = hits.some(h => h === '/proxy/trains/between/ADH/CCG');
  await page.click('.journey-row >> nth=0'); await page.waitForTimeout(500);
  const tracker = await page.isVisible('#journeyTracker') ? await text(page, '#etaDisplay') : '(tracker not shown)';
  check('R13 From → To → list of real trains → tap one → tracker shows arrival at To',
    toOpened && /Andheri/.test(card) && /Churchgate/.test(card) && rows.length >= 5 && realTimetable &&
    rows.every(r => /\d{2}:\d{2} → \d{2}:\d{2}/.test(r)) && /Arrives at Churchgate/i.test(tracker),
    `toOpened=${toOpened} rows=${rows.length} real=${realTimetable} first="${rows[0]?.slice(0, 60)}" tracker="${tracker.slice(0, 60)}"`);
  await browser.close();
}

/* R14 · first open: no wall of unrelated trains — just From/To and guidance */
{
  const { browser, page } = await session({});
  await page.goto('http://traintrack.test/'); await page.waitForTimeout(1000);
  const s = await page.evaluate(() => ({
    rows: document.querySelectorAll('.train-card').length,
    guide: !!document.querySelector('.onboarding'),
    fromBtn: !!document.querySelector('[data-action=pick-from]') && !!document.querySelector('[data-action=pick-to]'),
    fits: document.documentElement.scrollHeight <= innerHeight + 120,
  }));
  check('R14 first open shows From/To and guidance, no unrelated trains', s.rows === 0 && s.guide && s.fromBtn && s.fits, JSON.stringify(s));
  await browser.close();
}

console.log(failures ? `\n${failures} lifecycle check(s) failed` : '\nall lifecycle checks passed');
process.exit(failures ? 1 : 0);
