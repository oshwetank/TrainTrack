/* The first minute, once: choose how the app looks and how big the words are. Everything fits
   on the first screen, and the choice is kept from the moment the dial stops. */
import { $, soundBtn } from '../ui.js';
import { save } from '../store.js';
import { dayOf } from '../engine.js';
import { clean, look, tour, world, worldPicker, sizePicker, turnDial } from '../world/window.js';
import { sideTrain } from '../coaches.js';
import { horn } from '../world/sound.js';
export function welcomeView(ctx) {
  let el; const hello = () => { const [h, p] = clean() ? ['Find your next train', 'Platforms, delays and changes, in plain view.'] : ['Every train has a window seat', 'Find your train, then watch the city go by with it.']; $('.hello h1', el).textContent = h; $('.hello p', el).textContent = p; };
  return {
    title: 'Welcome', tab: 'route', bare: true, air: 'street', mount(e) {
      el = e; el.classList.add('intro'); el.innerHTML = `<header class="sky"><div class="corner">${soundBtn()}</div><div class="hello"><h1></h1><p></p></div></header>
      <div class="page"><div class="pad"><h2>Turn the dial to choose your look</h2>${worldPicker()}<div class="firstrow">${sizePicker()}<button class="btn main go" data-act="enter">Let’s go${sideTrain('cream', 2)}</button></div></div></div>`;
      save({ world: world(), met: true }); hello(); look(tour()); turnDial(el, dayOf(ctx.now()), () => { ctx.theme(); hello(); ctx.settle(); });
      el.addEventListener('change', x => { if (x.target.name === 'size') { save({ size: +x.target.value }); ctx.theme(); } });
    },
    act(a) { if (a === 'enter') { horn(); ctx.replace('#/'); } },
  };
}
