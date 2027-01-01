/* Sound. Off until you ask for it, and nothing is fetched before that. The recordings are real:
   a local train from inside, a Mumbai platform, the street and the sea. */
import { store } from '../store.js';
let ac, out, want = '', now = null; const got = new Map(), ctx = () => { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.connect(ac.destination); } return ac; };
const load = n => { if (!got.has(n)) got.set(n, fetch(`sounds/${n}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(n))).then(b => ctx().decodeAudioData(b)).catch(() => { got.delete(n); return null; })); return got.get(n); };
const safe = fn => { if (!store.sound) return; try { if (ctx().state !== 'running') ac.resume?.(); fn(); } catch { /* no sound on this device */ } };
const once = (n, vol, len) => safe(() => load(n).then(b => { if (!b || !store.sound) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = vol; s.connect(g).connect(out); s.start(0, 0, len || b.duration); }));
export const horn = () => once('horn', .5), joint = () => once('clack', .5), chime = horn;
/* A tick for the dial, a softer one for buttons. */
function tick(f, vol, len) { safe(() => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + .005; o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .55, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + .02); }); }
export const tap = () => { if (store.touch && navigator.userActivation?.hasBeenActive !== false) try { navigator.vibrate?.(8); } catch { /* not allowed yet */ } tick(620, .05, .04); };
export const notch = () => { if (store.touch && navigator.userActivation?.hasBeenActive !== false) try { navigator.vibrate?.(5); } catch { /* not allowed yet */ } tick(1500, .07, .028); };

/* The air of a place: one recording, laid over itself so that the join is not heard. */
const LEVEL = { ride: .5, platform: .42, street: .3, sea: .42, start: .5 }, FADE = 3;
function run(name, then) {
  const g = ac.createGain(); let dead = false, timer; g.gain.value = 0; g.connect(out); g.gain.linearRampToValueAtTime(LEVEL[name], ac.currentTime + 1.6);
  const lap = (n, next) => load(n).then(b => { if (!b || dead) return; const s = ac.createBufferSource(), f = ac.createGain(), t = ac.currentTime + .03, d = b.duration; s.buffer = b; f.gain.setValueAtTime(0, t); f.gain.linearRampToValueAtTime(1, t + FADE * .8); f.gain.setValueAtTime(1, t + d - FADE); f.gain.linearRampToValueAtTime(0, t + d - .02); s.connect(f).connect(g); s.start(t); timer = setTimeout(() => lap(next, next), (d - FADE) * 1000); }); lap(name, then || name);
  return { name, end() { if (dead) return; dead = true; clearTimeout(timer); g.gain.cancelScheduledValues(ac.currentTime); g.gain.setValueAtTime(g.gain.value, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + 1.2); setTimeout(() => g.disconnect(), 1400); } };
}
/* Which air belongs to this screen. Called often; does something only when it changes. */
export function air(name = want) {
  want = name; if (!store.sound || document.hidden || !want) { now?.end(); now = null; return; }
  try { const c = ctx(); if (c.state !== 'running') { c.resume?.().then(() => air(), () => {}); return; } if (now?.name === want) return; now?.end(); now = run(want, want === 'start' ? 'ride' : undefined); } catch { /* no sound on this device */ }
}
/* The phone allows sound only after a touch. */
export const kick = () => { if (store.sound && !now && want) air(); };
globalThis.document?.addEventListener('visibilitychange', () => air());
export const playing = () => now?.name || '';
