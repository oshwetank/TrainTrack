/* The first minute: pick how your Mumbai looks. Never in the way: one tap leaves it. */
import { $ } from '../ui.js';
import { store, save } from '../store.js';
import { dayOf } from '../engine.js';
import { ORDER } from '../world/sky.js';
import { look, tour, worldPicker, paintPicker } from '../world/window.js';
import { sideTrain } from '../coaches.js';
import { chime } from '../world/sound.js';
export function welcomeView(ctx) {
  let el; return {
    title: 'Welcome', tab: 'route', bare: true, mount(e) {
      el = e; el.innerHTML = `<header class="sky" style="--gap:196px"><div class="hello"><h1>Every train has a window seat</h1><p>Find your train, then watch the city go by with it.</p></div></header>
      <div class="page"><div class="pad narrow stack"><h2>How should your Mumbai look?</h2>${worldPicker()}<p class="small muted">You can change this any time in settings.</p><div class="last"><button class="btn main go" data-act="enter">Let’s go${sideTrain('cream', 2)}</button></div></div></div>`;
      look(tour()); paintPicker(el, dayOf(ctx.now())); el.addEventListener('change', x => { store.world = x.target.value; ctx.theme(); });
    },
    unmount() { if (!store.world) store.world = ORDER[0]; save({ world: store.world }); },
    act(a) { if (a === 'enter') { save({ world: store.world || ORDER[0] }); chime(); ctx.replace('#/'); } },
  };
}
