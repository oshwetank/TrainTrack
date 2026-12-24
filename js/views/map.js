/* The railway map on its own screen. */
import { esc, $, icon, header, soundBtn, toast } from '../ui.js';
import { store, save, remember } from '../store.js';
import { railMap, ridesOf } from '../netmap.js';
import { look, tour } from '../world/window.js';
export function mapView(ctx, [id]) {
  const { net, now } = ctx; let el, map; const P = k => store[k] && net.place(store[k]);
  /* The two stations of the trip, chosen on the map itself. */
  function bar() { const f = P('from'), t = P('to'); $('.mtrip', el).innerHTML = `<span><small>From</small><b>${f ? esc(f.name) : 'Tap a station'}</b></span><span><small>To</small><b>${t ? esc(t.name) : 'Tap a station'}</b></span>${f && t ? `<a class="btn main" href="#/go/${f.code}/${t.code}">Show trains</a>` : ''}`; }
  const pick = (p, k) => { const o = k === 'from' ? 'to' : 'from'; save({ [k]: p.code, ...(store[o] === p.code ? { [o]: null } : {}) }); remember(p.code); bar(); const f = P('from'), t = P('to'); if (f && t) map.trip(ridesOf(net, f, t, now())); else toast(k === 'from' ? `From ${p.name}. Now choose where to` : `To ${p.name}. Now choose where from`); };
  return {
    title: 'Railway map', tab: 'map', air: 'street', mount(e) {
      el = e; el.classList.add('mapview'); el.innerHTML = `<div class="mwrap"><header class="mtop"><h1>Railway map</h1><div class="mtrip"></div></header><div data-map></div></div>`; look(tour()); bar(); map = railMap($('[data-map]', el), net, { pick, page: true });
      const l = net.lines.find(x => x.id === id); if (l) map.line(l.i); else map.show(innerWidth < 700 ? [0, 21, 49, 99] : [0, 28, 137, 60, 108], 1);
    }, unmount() { map?.stop(); },
  };
}
