/* The first minute: pick how your Mumbai looks. Never in the way: one tap leaves it. */
import { $ } from '../ui.js';
import { store, save } from '../store.js';
import { dayOf } from '../engine.js';
import { ORDER } from '../world/sky.js';
import { clean, look, tour, worldPicker, paintPicker } from '../world/window.js';
import { sideTrain } from '../coaches.js';
import { chime } from '../world/sound.js';
export function welcomeView(ctx) {
  let el; const hello = () => { const [h, p] = clean() ? ['Find your next train', 'Platforms, delays and where each train is. No pictures and nothing moving.'] : ['Every train has a window seat', 'Find your train, then watch the city go by with it.']; $('.hello h1', el).textContent = h; $('.hello p', el).textContent = p; };
  return {
    title: 'Welcome', tab: 'route', bare: true, mount(e) {
      el = e; el.innerHTML = `<header class="sky" style="--gap:196px"><div class="hello"><h1>Every train has a window seat</h1><p>Find your train, then watch the city go by with it.</p></div></header>
      <div class="page"><div class="pad narrow stack"><div><h2>How should your Mumbai look?</h2><button class="link" data-act="clean">Prefer it plain? See the clean styles</button></div>${worldPicker()}<p class="small muted">You can change this any time in settings.</p><div class="last"><button class="btn main go" data-act="enter">Let’s go${sideTrain('cream', 2)}</button></div></div></div>`;
      look(tour()); paintPicker(el, dayOf(ctx.now())); el.addEventListener('change', x => { store.world = x.target.value; ctx.theme(); hello(); });
    },
    unmount() { if (!store.world) store.world = ORDER[0]; save({ world: store.world }); },
    act(a) { if (a === 'clean') $('#clean', el).scrollIntoView({ block: 'start' }); if (a === 'enter') { save({ world: store.world || ORDER[0] }); chime(); ctx.replace('#/'); } },
  };
}
