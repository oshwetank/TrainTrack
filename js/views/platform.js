/* One platform: where it is, and what comes to it next. Without a number: the whole station plan. */
import { esc, $, set, header, trainCard, boardCard, patch } from '../ui.js';
import { live, liveText, refreshBoard, platform } from '../live.js';
import { split, boards } from './trains.js';
import { allTrains } from './all.js';
import { planSvg, has } from '../plan.js';
import { missing } from './pages.js';
import { look, atPlatform, follow } from '../world/window.js';

export function platformView(ctx, [code, raw]) {
  const { net, now } = ctx, p = net.place(code); if (!p) return missing('That station is not in this app'); let pf = ''; try { pf = decodeURIComponent(raw || ''); } catch { /* a bad link: show the station */ } if (!/^[\w]{1,4}$/.test(pf)) pf = '';
  let el, feed = [], minute = -1; const on = x => (x || '').split(',').includes(pf), mine = l => on(platform(net, l.tr, l.day, l.from)?.n);
  function fill() {
    const n = now(); if (Math.floor(n) !== minute) { minute = Math.floor(n); feed = net.departures(p.members, n - 60, n + 240); } if (!pf) return;
    const { left, ahead } = split(net, feed, n), here = live.board?.place === p ? [...live.far.map(r => [r, { far: true }]), ...live.extra.map(r => [r, {}])].filter(([r]) => on(r.platform) && r.type !== 'departed' && r.exp > n - 3) : [];
    const next = [...ahead.filter(x => mine(x.l)).map(x => [x.exp, () => trainCard(x.l, n, { state: x.state })]), ...here.map(([r, o]) => [r.exp, () => boardCard(r, n, o)])].sort((a, b) => a[0] - b[0]);
    set(el, '[data-src]', esc(liveText(n))); patch($('.next', el), next.slice(0, 8).map(x => x[1]())); const gone = left.filter(x => mine(x.l)).slice(0, 2).reverse(); $('[data-left]', el).hidden = !gone.length; patch($('.past', el), gone.map(x => trainCard(x.l, n, { state: 'left' })));
    set(el, '[data-none]', next.length ? '' : `<div class="empty"><h3>No train is known for platform ${esc(pf)} in the next 4 hours</h3><p>The railway does not publish platforms. The app learns them from live reports, so this list grows as you use it.</p><a class="btn main" href="#/s/${p.code}">All trains at ${esc(p.name)}</a></div>`); $('[data-act=all]', el).hidden = !next.length;
  }
  return {
    title: pf ? `Platform ${pf}, ${p.name}` : `Platforms at ${p.name}`, tab: 'search', air: 'platform', up: `#/s/${p.code}`,
    mount(e) {
      el = e; el.innerHTML = `<div class="sky">${header(pf ? `Platform ${esc(pf)}` : 'Platforms', esc(p.name), '', 'boardy')}</div><div class="page"><div class="pad split"><section class="side-a"><div data-plan><p class="muted">Loading the station plan</p></div>${pf ? '' : `<a class="btn wide" href="#/s/${p.code}">Next trains at ${esc(p.name)}</a>`}</section>
        ${pf ? `<section class="side-b"><div data-left hidden><div class="bar"><h2>Already left</h2></div><ul class="cards past"></ul></div><div class="bar"><h2>Next on platform ${esc(pf)}</h2><span class="small muted" data-src></span></div><ul class="cards next"></ul><div data-none></div><button class="btn wide" data-act="all" hidden>See all trains on this platform</button></section>` : ''}</div></div>`;
      look(atPlatform(p, now)); follow(el, now); fill();
      ctx.loadPlans().then(P => { if (!el.isConnected) return; const k = p.members.map(m => net.stations[m].code).find(c => P[c]); set(el, '[data-plan]', k ? planSvg(net, p, P[k], pf) + (pf && !has(P[k], pf) ? `<p class="note">Platform ${esc(pf)} is not marked on this map. Follow the signs at the station.</p>` : '') : '<p class="note">The platforms of this station are not mapped yet.</p>'); }, () => { if (el.isConnected) set(el, '[data-plan]', '<p class="note warn">The station plan did not load. Go online once and open this page again.</p>'); });
    },
    tick() { fill(); if (p.rail) refreshBoard(net, boards(net, feed.filter(l => l.dep > now() - 20), p.members), now()).then(c => { if (c && el.isConnected) fill(); }); },
    act(a) { if (a === 'all') allTrains(ctx, `Platform ${pf}, ${p.name}`, { from: p.members, keep: mine, empty: 'No trains are known for this platform.' }); },
  };
}
