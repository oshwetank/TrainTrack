/* The next train, coming to you: the last few stops as points on a line, and a small light that moves along it
   exactly as the train does. Drawn once and then only moved, so it costs nothing to watch. */
import { esc, icon, T, set, $, reduced } from './ui.js';
import { isLive, lastKnown, unseen } from './live.js';
export function approach(box, net, l, now) {
  if (!box) return; const gone = !l || !net.going(l) || l.a < 1; const P = l?.tr.pat, late = l ? net.delay(l.tr, l.day) : 0, left = l ? l.dep + late - now : 99, W = gone ? null : net.where(l.tr, l.day, now);
  if (gone || W.state !== 'moving' && W.state !== 'dwell' || left > 45 || W.next > l.a) { if (box._k) { box.innerHTML = ''; box._k = ''; } box.hidden = true; return; }
  const k = `${l.tr.id}|${l.day}|${l.a}`, live = isLive(net, l.tr, l.day), old = !live && lastKnown(net, l.tr, l.day), away = l.a - (W.state === 'dwell' ? W.at : W.next - 1), name = i => net.stations[P.stops[i]].name;
  if (box._k !== k) { box._k = k; box._n = Math.min(l.a, Math.max(3, Math.min(5, away))); box.innerHTML = `<div class="ap"><p class="apsay" data-say></p><div class="aptrack" aria-hidden="true"><i class="aprail"></i>${Array.from({ length: box._n + 1 }, (_, j) => `<i class="apdot${j === box._n ? ' you' : ''}" style="--at:${(j / box._n).toFixed(4)}"></i>`).join('')}<span class="aplight"><i></i></span></div><p class="apends"><span data-from></span><span>${esc(name(l.a))}</span></p></div>`; }
  box.hidden = false; const n = box._n, s = l.a - n, km = i => P.km[P.stopAt[i]]; let i = W.state === 'dwell' ? W.at : W.next - 1, f = W.state === 'dwell' ? 0 : (W.km - km(i)) / (km(i + 1) - km(i) || 1); const x = Math.max(0, Math.min(1, (i + f - s) / n)), here = i >= l.a, out = i < s, miss = !live && !old && unseen(net, l, now);
  const e = $('.ap', box); e.style.setProperty('--x', x.toFixed(4)); e.classList.toggle('here', here); e.classList.toggle('plan', !live); if (reduced()) e.classList.add('stop');
  box.querySelectorAll('.apdot').forEach((d, j) => d.classList.toggle('past', j / n <= x + .001)); set(box, '[data-from]', esc(out ? `${away - n} more before ${name(s)}` : name(s)));
  set(box, '[data-say]', `${live ? '<i class="pulse"></i>' : icon('clock')}<span><b>The ${T(l.dep)}</b> ${here ? 'is at your platform' : away === 1 && W.state === 'moving' ? 'comes to you next' : W.state === 'dwell' ? `is at ${esc(name(i))}, ${away} stop${away === 1 ? '' : 's'} away` : `has left ${esc(name(i))}, ${away} stops away`}${here ? left >= 0 ? `, leaves ${T(l.dep + late)}` : '' : late ? `, comes ${T(l.dep + late)}` : ''}${live ? '' : miss ? '. By timetable, no live report' : ' by timetable'}</span>`);
}
