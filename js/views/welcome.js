/* The first minute, once: where you travel, then how the app should look. Two short steps, each on one screen. */
import { $, esc, icon, toast } from '../ui.js';
import { store, save } from '../store.js';
import { dayOf } from '../engine.js';
import { look, tour, world, worldPicker, sizePicker, pickWorld, info, posters, START } from '../world/window.js';
import { CITIES, cityHere, goCity } from '../cities.js';
import { findMe } from '../where.js';
import { horn } from '../world/sound.js';
import { markSvg } from '../mark.js';
const MORE = ['Chennai', 'Kolkata', 'Hyderabad', 'Pune', 'Ahmedabad'];
const SAY = { mumbai: 'Locals, metro, ferries', delhi: 'Metro and Namo Bharat', bengaluru: 'Namma Metro' };
export function welcomeView(ctx) {
  let el, step = 1, pick = null; const isFar = () => pick === 'india' || pick?.[0] === '*';
  const bar = back => `<header class="fbar">${back ? `<button class="icon" data-act="one" aria-label="Back to the first step">${icon('back')}</button>` : `<span class="fmark">${markSvg()}</span><b>RailVega</b>`}<span class="fsteps" role="img" aria-label="Step ${step} of 2"><i class="on"></i><i${step === 2 ? ' class="on"' : ''}></i></span></header>`;
  const poster = (id, name, sub) => `<button class="place" data-act="place" data-k="${id}"${pick === id ? ' aria-current="true"' : ''}><canvas data-poster="${id}" aria-hidden="true"></canvas><span><b>${esc(name)}</b><small>${esc(sub)}</small></span></button>`;
  function one(way) {
    step = 1; el.classList.remove('two'); el.innerHTML = `<div class="fscreen where">${bar()}<div class="fbody"><div class="ftitle"><h1 tabindex="-1">Where do you travel?</h1></div>
      <div class="places">${Object.values(CITIES).map(c => poster(c.id, c.name, SAY[c.id])).join('')}${poster('india', 'Long distance', 'Express trains, all India')}</div>
      <div class="others"><span id="from">Long distance from</span><div class="chips" role="group" aria-labelledby="from">${MORE.map(n => `<button class="chip" data-act="place" data-k="*${n}" aria-pressed="${pick === `*${n}`}">${n}</button>`).join('')}</div></div></div>
      <div class="ffoot"><button class="flink" data-act="findcity">${icon('pin')}Find my city</button></div></div>`; requestAnimationFrame(() => { if (step === 1 && el.isConnected) posters(el, dayOf(ctx.now())); }); slide(way);
  }
  function two(way) {
    step = 2; save({ world: store.world || START, met: true }); ctx.theme(); el.classList.add('two'); const [a, b] = isFar() ? [pick === 'india' ? 'New Delhi' : pick.slice(1), pick === '*Kolkata' ? 'New Delhi' : 'Howrah'] : CITIES[pick || store.city].demo;
    el.innerHTML = `<div class="fscreen style"><div class="sky">${bar(true)}<div class="sign board demo" aria-hidden="true"><div class="route"><span class="rail"><i></i></span><span class="stn"><span class="en">${esc(a)}</span></span><span class="stn"><span class="en">${esc(b)}</span></span></div></div></div>
      <div class="page"><div class="fbody"><div class="ftitle"><h1 tabindex="-1">Choose your look</h1><p data-name aria-live="polite"></p></div>${worldPicker(true)}${sizePicker()}</div><div class="ffoot"><button class="btn main" data-act="enter">Start</button></div></div></div>`;
    name(); look(tour()); pickWorld(el, dayOf(ctx.now()), () => { ctx.theme(); name(); ctx.settle(); }); ctx.settle(); slide(way);
  }
  const name = () => { $('[data-name]', el).innerHTML = `<b>${esc(info(world()).name)}</b> ${esc(info(world()).from)}`; };
  const slide = way => { if (!way) return; ctx.slide($('.fbody', el), way); scrollTo(0, 0); $('h1', el).focus({ preventScroll: true }); };
  const choose = k => { pick = k; two(1); };
  return {
    title: 'Welcome', tab: 'route', bare: true, air: 'street', mount(e) {
      el = e; el.classList.add('intro'); one();
      el.addEventListener('change', x => { if (x.target.name === 'size') { save({ size: +x.target.value }); ctx.theme(); } });
    },
    act(a, b) {
      if (a === 'place') choose(b.dataset.k); if (a === 'one') one(-1);
      if (a === 'findcity') { b.disabled = true; findMe().then(([x, y]) => { const c = cityHere(x, y); if (!el.isConnected || step !== 1) return; choose(c?.id || 'india'); toast(c ? `You are in ${c.name}` : 'No city network here yet, so long distance is chosen'); }, () => {}).finally(() => { b.disabled = false; }); }
      if (a !== 'enter') return; horn(); const id = isFar() ? store.city : pick || store.city;
      if (isFar()) { save({ land: 'far', farFrom: pick === 'india' ? null : pick, farTo: null }); ctx.landed(); return; }
      if (id !== store.city) { b.disabled = true; goCity(id).finally(() => { b.disabled = false; }); } else ctx.landed();
    },
  };
}
