/* Signing in, after the style has been chosen. Every step can be skipped, and the app works the same without it. */
import { esc, icon, $, toast } from '../ui.js';
import { look, tour } from '../world/window.js';
import { prompt } from '../where.js';
import * as P from '../people.js';
import { privacy } from './pages.js';
const WHY = { email: 'Check the email address', phone: 'Enter a 10-digit Indian mobile number, or leave it empty', adult: 'Tick the box if you are 18 or older. Otherwise tap Skip', wait: 'Wait a minute before asking for another code', many: 'Too many tries. Wait a while, or tap Skip', full: 'Sign-in is full for today. Try again tomorrow from Settings', send: 'The code could not be sent. Check the address and try again', wrong: 'That code is not right', old: 'That code no longer works. Ask for a new one', off: 'Sign-in is closed right now', net: 'No answer. Check your internet and try again' };
export function joinView(ctx, [from] = []) {
  let el, step, again = 0; const later = from === 'set', leave = () => { P.asked(); ctx.replace(later ? '#/settings' : '#/'); };
  const next = () => { if (!later && P.me.on?.use && P.me.share === null) show('share'); else leave(); };
  const err = t => { const e = $('[data-err]', el); if (e) e.textContent = t; };
  const page = (h, p, body) => `<header class="sky"><div class="hello"><h1 tabindex="-1">${h}</h1><p>${p}</p></div></header><div class="page"><div class="pad narrow"><form class="stack joinf" novalidate>${body}</form></div></div>`;
  function show(s) {
    step = s; const w = P.waiting(), phone = s === 'text';
    el.innerHTML = s === 'email' ? page('Tell us who you are', 'So we know who we are building this for. The app works the same without it.', `<label class="field"><span>Email</span><input class="input" type="email" name="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="120"></label>
        <label class="field"><span>Mobile number (you can leave this empty)</span><input class="input" type="tel" name="phone" autocomplete="tel-national" inputmode="tel" maxlength="16"></label>
        <label class="tick"><input type="checkbox" name="adult"><span>I am 18 or older</span></label><label class="tick"><input type="checkbox" name="news"><span>Write to me when something new is ready</span></label>
        <p class="bad" role="alert" data-err></p><div class="acts"><button class="btn main" data-go>Send me a code</button><button type="button" class="btn quiet" data-act="skip">Skip</button></div>
        <p class="small muted">We keep these to count who uses the app and, if you say yes, to write to you. We never sell them. Delete them at any time in Settings. <button type="button" class="link" data-act="privacy">Privacy</button></p>`)
      : s === 'code' || phone ? page('Enter the code', phone ? `We sent 6 digits to ${esc(P.me.me.phone)}.` : `We sent 6 digits to ${esc(w)}. Look in spam too.`, `<label class="field"><span>Code</span><input class="input codebox" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
        <p class="bad" role="alert" data-err></p><div class="acts"><button class="btn main" data-go>Confirm</button><button type="button" class="btn quiet" data-act="again">Send again</button></div><div class="acts">${phone ? '' : '<button type="button" class="link" data-act="other">Use another email</button>'}<button type="button" class="link" data-act="skip">Skip</button></div>`)
      : page('Help us fix the right trains', 'Share which routes you look up, and we work on those first.', `<ul class="plain"><li>${icon('route')}<span>We get the route or station, the hour, your city and the station nearest to you.</span></li><li>${icon('pin')}<span>Your exact position never leaves this phone.</span></li><li>${icon('check')}<span>It is kept under a random number, apart from any email or mobile number.</span></li></ul>
        <div class="acts"><button type="button" class="btn" data-act="yes">Yes, I am 18 or older</button><button type="button" class="btn" data-act="no">No thanks</button></div><p class="small muted">Your phone may ask for your location next. You can refuse that and still share routes. Switch it off at any time in Settings, and what you shared is deleted. <button type="button" class="link" data-act="privacy">Privacy</button></p>`);
    look(tour()); const f = $('form', el); f.onsubmit = e => { e.preventDefault(); go(f); }; const c = $('.codebox', el); if (c) { c.oninput = () => { c.value = c.value.replace(/\D/g, ''); if (c.value.length === 6) go(f); }; c.focus({ preventScroll: true }); } else if (again++) $('h1', el).focus({ preventScroll: true }); ctx.settle();
  }
  async function run(fn, after) { const b = $('[data-go]', el), was = b.textContent, here = step; if (b.disabled) return; b.disabled = true; b.textContent = 'One moment'; err(''); try { await fn(); if (el.isConnected && step === here) after(); } catch (e) { if (el.isConnected && step === here) err(WHY[e.message] || WHY.net); } if (b.isConnected) { b.disabled = false; b.textContent = was; } }
  function go(f) {
    const v = n => f.elements[n]; if (step === 'email') {
      const bad = !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('email').value.trim()) ? 'email' : v('phone').value.trim() && !/^(\+?91|0)?[6-9]\d{9}$/.test(v('phone').value.replace(/[\s()-]/g, '')) ? 'phone' : !v('adult').checked ? 'adult' : ''; if (bad) { err(WHY[bad]); v(bad).focus(); return; }
      sent = { email: v('email').value.trim(), phone: v('phone').value.trim(), adult: true, news: v('news').checked }; run(() => P.start(sent), () => show('code'));
    } else { const c = v('code').value; if (!/^\d{6}$/.test(c)) { err('The code has 6 digits'); return; } run(() => step === 'text' ? P.phoneCheck(c) : P.check(c), () => { toast(step === 'text' ? 'Number confirmed' : 'You are signed in'); if (step === 'code' && P.me.on?.sms && P.me.me.phone) run2(); else next(); }); }
  }
  /* The number is checked too, where the owner has switched that on. */
  const run2 = () => P.phoneStart().then(() => { if (el.isConnected) show('text'); }, () => { if (el.isConnected) next(); });
  let sent = null;
  return {
    title: 'Sign in', tab: 'route', up: later ? '#/settings' : '#/', bare: true, air: 'street',
    mount(e) { el = e; el.classList.add('intro', 'join'); const o = P.me.on; if (later && from === 'set' && P.me.me && o?.sms && P.me.me.phone && !P.me.me.ok) { show('email'); run2(); return; } if (o?.join && !P.me.me) show(P.waiting() ? 'code' : 'email'); else if (o?.use && P.me.share === null && !later) show('share'); else { leave(); return; } P.asked(); },
    act(a) {
      if (a === 'skip') { P.drop(); next(); } if (a === 'other') { P.drop(); show('email'); }
      if (a === 'again') { if (step === 'text') run(P.phoneStart, () => toast('A new code is on its way')); else if (sent) run(() => P.start(sent), () => toast('A new code is on its way')); else { P.drop(); show('email'); } }
      if (a === 'yes') { P.share(true); prompt(); leave(); } if (a === 'no') { P.share(false); leave(); }
      if (a === 'privacy') privacy();
    },
  };
}
