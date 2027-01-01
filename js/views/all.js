/* An endless list of trains: scroll down for later today, tomorrow and on; scroll up for the ones
   that have gone. "Now" always brings you back. Used for whole trips, one leg, or one platform. */
import { times, $, esc, icon, T, TT, dateShort, paceTag, lineAccent, trainHref, kindCls, kindTag, sheet, reduced, startOf, endOf } from '../ui.js';
import { dayOf } from '../engine.js';
import { platform, isLive, lastKnown, leftAt, progress } from '../live.js';

const DAY = 1440, HOURS = 180;
export function row(net, l, now, { note } = {}) {
  const went = progress(net, l, now) === 'left' ? leftAt(net, l) : null, late = went !== null ? Math.floor(went) - l.dep : net.delay(l.tr, l.day), t = l.dep + late, left = t - now, gone = went !== null || left < -.99, off = !net.going(l), p = platform(net, l.tr, l.day, l.from), known = went !== null || isLive(net, l.tr, l.day) || !!lastKnown(net, l.tr, l.day);
  const when = off ? 'Cancelled' : gone ? left > -60 ? `${Math.max(1, Math.floor(-left))} min ago` : 'gone' : left < 1 ? 'now' : left < 60 ? `in ${Math.floor(left)} min` : '';
  return `<span class="t">${times(l.dep, t, gone)}<small>${when || (t % DAY < 720 ? 'am' : 'pm')}</small></span><span class="mid"><span class="to">To ${esc(endOf(l.tr).name)}</span><span class="n">${paceTag(net.pace(l.tr, l.a, l.b))}${kindTag(l.tr, l.day)}${known ? late ? `<span class="late">${Math.abs(late)} min ${late < 0 ? 'early' : 'late'}</span>` : '<span class="ok">On time</span>' : ''}</span><span class="d">${note || (l.goal ? `Reaches ${esc(net.stations[l.to].name)} ${T(l.arr + late)}` : `From ${esc(startOf(l.tr).name)}`)}</span></span><span class="pn${p ? '' : ' none'}">${p ? `<small>Platform</small><b>${esc(p.n.replace(',', ' or '))}</b>` : ''}</span>`;
}
/* Fill `box` (it scrolls) with trains from `from` to `to`. `keep` filters, `pick` makes rows choices instead of links. */
export function endless(ctx, box, { from, to, keep, pick, chosen, at, empty }) {
  const { net, now } = ctx, ul = document.createElement('ul'), up = document.createElement('div'), down = document.createElement('div'); let lo, hi, L = [], dead = false, going = false;
  ul.className = 'lrows'; up.className = down.className = 'edge'; const pill = document.createElement('button'); pill.type = 'button'; pill.className = 'nowbtn'; pill.hidden = true; box.append(up, ul, down, pill);
  const get = (a, b) => net.departures(from, a, b, to).filter(l => !keep || keep(l)).map(l => ({ ...l, goal: !!to }));
  const id = l => `${l.tr.id}.${l.day}.${l.a}`;
  /* Day headings and the "now" line sit between the trains. */
  function parts() { const out = [], n = now(); let day = null, passed = false; for (const l of L) { const t = net.leaves(l), d = dayOf(t); if (!passed && t >= n - .99) { passed = true; if (d !== day && day === null) { out.push({ k: `d${d}`, cls: 'lday', html: head(d) }); day = d; } out.push({ k: 'now', cls: 'nowline', html: `<b>Now</b> ${TT(n)}` }); } if (d !== day) { day = d; out.push({ k: `d${d}`, cls: 'lday', html: head(d) }); } out.push({ k: id(l), l }); } if (!passed) out.push({ k: 'now', cls: 'nowline', html: `<b>Now</b> ${TT(n)}` }); return out; }
  const head = d => { const k = d - dayOf(now()); return `${k === 0 ? 'Today' : k === 1 ? 'Tomorrow' : k === -1 ? 'Yesterday' : ''}${Math.abs(k) < 2 ? ', ' : ''}${dateShort(d)}`; };
  function draw() {
    const have = new Map([...ul.children].map(li => [li.dataset.k, li])), n = now(); let prev = null;
    for (const p of parts()) {
      let li = have.get(p.k); if (!li) { li = document.createElement('li'); li.dataset.k = p.k; if (p.l) { const a = document.createElement(pick ? 'button' : 'a'); if (pick) { a.type = 'button'; a.onclick = () => pick(p.l); } else a.href = trainHref(p.l); li.append(a); } } have.delete(p.k);
      if (p.l) { const a = li.firstChild, cls = `lrow${net.leaves(p.l) < n - .99 ? ' gone' : ''}${chosen === id(p.l) ? ' on' : ''}${kindCls(p.l.tr, p.l.day)}`, h = row(net, p.l, n); if (a.className !== cls) a.className = cls; if (a._h !== h) { a.innerHTML = h; a._h = h; a.style.cssText = lineAccent(net.lines[p.l.tr.line]); } } else { li.className = p.cls; if (li._h !== p.html) { li.innerHTML = p.html; li._h = p.html; } }
      const want = prev ? prev.nextSibling : ul.firstChild; if (li !== want) ul.insertBefore(li, want); prev = li;
    }
    have.forEach(li => li.remove()); mark();
  }
  const sort = () => L.sort((a, b) => net.leaves(a) - net.leaves(b));
  function later() { let k = 0, got = 0; while (k++ < 14 && got < 8) { const x = get(hi, hi + HOURS); hi += HOURS; got += x.length; L.push(...x); } sort(); return got; }
  function earlier() { let k = 0, got = 0; while (k++ < 14 && got < 8) { const x = get(lo - HOURS, lo); lo -= HOURS; got += x.length; L.unshift(...x); } sort(); return got; }
  const line = () => $('[data-k=now]', ul);
  function mark() { const n = line(); if (!n) return; const y = n.getBoundingClientRect(), b = box.getBoundingClientRect(), above = y.bottom < b.top + 8, below = y.top > b.bottom - 8; pill.hidden = !(above || below); if (pill.hidden) going = false; const h = `${icon(above ? 'up' : 'down')}Now`; if (pill._h !== h) { pill.innerHTML = h; pill._h = h; } }
  function toNow(smooth) { const n = now(); if (!line() || n < lo || n > hi) { dead = false; start(n); see.observe(up); see.observe(down); return; } const at = line(); if (!at) return; const y = at.offsetTop - 74; const far = Math.abs(box.scrollTop - y) > box.clientHeight * 3; going = smooth; box.scrollTo({ top: y, behavior: smooth && !far && !reduced() ? 'smooth' : 'auto' }); }
  function start(t) { lo = hi = t; L = []; ul.replaceChildren(); later(); earlier(); draw(); if (!L.length) { ul.innerHTML = `<li class="empty">${empty || 'No trains found.'}</li>`; dead = true; return; } const n = now(), aim = Math.abs(t - n) < 2 ? line() : [...ul.children].find(li => li.firstChild?.href || li.firstChild?.onclick ? L.find(l => id(l) === li.dataset.k && net.leaves(l) >= t) : false); box.scrollTop = Math.max(0, (aim || ul).offsetTop - 74); }
  /* Watch an edge again after filling it: one that is still in view would not report by itself. No trains found: stop. */
  const see = new IntersectionObserver(es => { if (dead) return; for (const e of es) if (e.isIntersecting) { let got; if (e.target === down) { got = later(); if (got) draw(); } else { const h = box.scrollHeight, y = box.scrollTop; got = earlier(); if (got) { draw(); box.scrollTop = y + box.scrollHeight - h; if (going) toNow(false); /* older trains that load on the way would stop the scroll short */ } } see.unobserve(e.target); if (got) see.observe(e.target); } }, { root: box, rootMargin: '300px' });
  pill.onclick = () => toNow(true); box.addEventListener('scroll', mark, { passive: true }); for (const e of ['wheel', 'touchmove', 'keydown']) box.addEventListener(e, () => { going = false; }, { passive: true }); start(at ?? now()); see.observe(up); see.observe(down);
  const timer = setInterval(() => { if (!box.isConnected) { clearInterval(timer); see.disconnect(); return; } if (!dead) { sort(); draw(); } }, 4000);
  return { jump: t => { dead = false; start(t); see.observe(up); see.observe(down); }, now: () => toNow(true), reset() { dead = false; start(now()); } };
}
/* The whole list in a sheet. */
export function allTrains(ctx, title, o) {
  const d = sheet(title, '<div class="chips jump" role="group" aria-label="Go to a day"></div><div class="ebox" tabindex="-1"></div>'), today = dayOf(ctx.now()), box = $('.ebox', d); d.classList.add('tall');
  const E = endless(ctx, box, { ...o, pick: o.pick && (l => { d.close(); o.pick(l); }) });
  $('.jump', d).innerHTML = ['Now', 'Tomorrow', dateShort(today + 2), dateShort(today + 3)].map((n, i) => `<button class="chip" data-d="${i}">${n}</button>`).join('');
  $('.jump', d).onclick = e => { const b = e.target.closest('[data-d]'); if (b) +b.dataset.d ? E.jump((today + +b.dataset.d) * DAY + 240) : E.now(); }; return d;
}
