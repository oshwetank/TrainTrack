/* Small sounds and taps. Sound is off until you ask for it. Nothing is downloaded: it is all made here. */
import { store } from '../store.js';
let ac; const ctx = () => (ac ||= new (window.AudioContext || window.webkitAudioContext)());
function tone(f, at, len, vol, type = 'sine') { const c = ctx(), o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .02); g.gain.exponentialRampToValueAtTime(.0001, at + len); o.connect(g).connect(c.destination); o.start(at); o.stop(at + len + .05); }
const play = fn => { if (!store.sound) return; try { ctx().resume?.(); fn(ctx().currentTime + .01); } catch { /* no sound on this device */ } };
export const chime = () => play(t => [659, 784, 988].forEach((f, i) => tone(f, t + i * .16, .7, .09)));
export const horn = () => play(t => { for (const f of [311, 370, 466]) tone(f, t, .8, .05, 'triangle'); });
/* te-tak, te-tak: wheels over a rail joint */
export const joint = () => play(t => [0, .11, .42, .53].forEach((d, i) => tone(i % 2 ? 92 : 120, t + d, .07, .16, 'square')));
export const tap = () => { if (store.touch) try { navigator.vibrate?.(8); } catch { /* not allowed yet */ } };
