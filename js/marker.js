/* A small pin that says exactly where a train is on a list of stations: its tip touches the line at that spot,
   and the line behind it is spent. */
import { $ } from './ui.js';
const PAINT = { cream: ['#fbf4e2', '#6b3f94', '#8b5cb8', '#4a2570'], silver: ['#eef4fa', '#1f6fb8', '#4a97dc', '#124a80'], pink: ['#fdeaf3', '#b0206a', '#dc5596', '#7a1249'], blue: ['#e8f0fb', '#24518c', '#4c7fc0', '#143258'] };
export function pinHtml(kind) {
  const [face, body, hi, lo] = PAINT[kind], g = `pin-${kind}`;
  return `<span class="mover ${kind}" aria-hidden="true"><svg width="44" height="40" viewBox="0 0 44 40"><defs><radialGradient id="${g}" cx=".34" cy=".26" r=".85"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${body}"/><stop offset="1" stop-color="${lo}"/></radialGradient></defs>
    <path d="M42.500 20 31 32.600A17 17 0 1 1 31 7.400Z" fill="url(#${g})" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M8.500 11a14.500 14.500 0 0 1 17-5" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/>
    <path d="M12.500 13.500q0-3.500 3.500-3.500h7q3.500 0 3.500 3.500v11q0 3-3 3h-8q-3 0-3-3Z" fill="${face}"/><rect x="14.300" y="12.600" width="10.400" height="6.600" rx="1.400" fill="#1d2740"/><path d="M19.500 12.600v6.600" stroke="${face}" stroke-width="1"/><path d="M12.500 21.300h14" stroke="${body}" stroke-width="1.600"/><circle cx="15.700" cy="24.300" r="1.300" fill="#ffc531"/><circle cx="23.300" cy="24.300" r="1.300" fill="#ffc531"/><path d="m15.500 27.500-2.300 3.500m10.300-3.500 2.300 3.500m-11.300-1.700h9.900" stroke="${face}" stroke-width="1.500" stroke-linecap="round"/></svg></span><span class="gone" aria-hidden="true"></span>`;
}
const mid = e => e.offsetTop + e.offsetHeight / 2;
/* Between row `a` and row `b`, a share `f` of the way. */
export function movePin(box, first, a, b, f, show = true, jump) {
  const m = $('.mover', box), g = $('.gone', box), y = mid(a) + (mid(b) - mid(a)) * f, top = mid(first); m.hidden = g.hidden = !show; if (!show) return;
  if (jump) for (const e of [m, g]) { e.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transition = ''; })); }
  m.style.transform = `translateY(${y.toFixed(1)}px)`; g.style.top = `${top}px`; g.style.transform = `scaleY(${Math.max(0, y - top).toFixed(1)})`;
}
