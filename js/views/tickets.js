/* Your long-distance tickets. Add one by its PNR, by pasting the ticket message, or by hand; then the app watches the
   trip: status, reminders, where the train is, and a picture for the family. Everything stays on this phone. */
import { esc, icon, $, T, TT, until, mins, plural, dateLine, dateShort, dayName, header, sheet, toast, set } from '../ui.js';
import { store, save } from '../store.js';
import { dayOf, dateOf } from '../engine.js';
import { askPnr, runs, refreshRun, ago } from '../live.js';
import { share, farLink, download, halts } from '../share.js';
import { missing } from './pages.js';
import { toStation, reachable } from './door.js';
import { look, india, postcard, windowHtml, follow } from '../world/window.js';

export const ticketOf = (no, day) => store.tickets.find(t => t.no === no && t.day === day);
const sorted = now => [...store.tickets].sort((a, b) => (a.arr < now) - (b.arr < now) || a.dep - b.dep);
const put = t => save({ tickets: [t, ...store.tickets.filter(x => x.id !== t.id)].slice(0, 20) });
const seat = s => [s.c, s.b, s.t].filter(Boolean).join(' ') || s.s;
const state = t => { const L = t.seats; if (!L.length) return ''; if (L.every(s => s.ok < 0)) return ['bad', 'Cancelled']; const yes = L.filter(s => s.ok > 0).length; return yes === L.length ? ['ok', 'Confirmed'] : yes ? ['mid', `${yes} of ${L.length} confirmed`] : ['mid', /rac/i.test(L[0].s) ? 'RAC' : 'Waiting list']; };
const brief = (t, now) => t.timed ? t.arr < now ? `Reached ${dateLine(dayOf(t.arr))}` : t.dep < now ? 'On the way' : `${dateShort(dayOf(t.dep))}, ${TT(t.dep)}` : dateLine(dayOf(t.dep));
export const ticketRow = (t, now) => { const s = state(t); return `<li><a class="pick tickrow" href="#/ticket/${esc(t.id)}"><span><b>${esc(t.from.n)} to ${esc(t.to.n)}</b><span class="small muted" style="display:block">${esc(t.name || `Train ${t.no}`)}. ${brief(t, now)}</span>${s && t.arr > now ? `<span class="stat ${s[0]}">${s[1]}</span>` : ''}</span>${icon('go')}</a></li>`; };
/* Trips to show on the first screen: from four days before until you are there. */
export const soonTickets = now => sorted(now).filter(t => t.arr + 60 > now && t.dep - now < 4 * 1440).slice(0, 2);
export function ticketList(ctx) {
  const n = ctx.now(), L = sorted(n), add = `<button class="btn main" data-act="addpnr">${icon('plus')}Add a ticket</button>`;
  return L.length ? `${add}<ul class="rows">${L.map(t => ticketRow(t, n)).join('')}</ul>` : `<div class="empty"><h2>Keep your train ticket here</h2><p>Add your PNR. You get the status, reminders, the live train and a picture to send your family.</p>${add}</div>`;
}

/* The message the railway sends with a ticket. Its wording varies, so each part is looked for by itself. */
export function readSms(text) {
  const s = ` ${String(text).toUpperCase().replace(/\s+/g, ' ').slice(0, 1200)} `, g = (re, i = 1) => re.exec(s)?.[i] || '', d = /(?:DOJ|DATE|DT|JOURNEY)[^0-9]{0,14}(\d{1,2})[-/. ](\d{1,2}|[A-Z]{3})[-/. ](\d{4}|\d{2})/.exec(s) || /\b(\d{1,2})[-/](\d{1,2}|[A-Z]{3})[-/](\d{4}|\d{2})\b/.exec(s); let date = null;
  if (d) { const M = /\d/.test(d[2]) ? +d[2] : 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.indexOf(d[2]) / 3 + 1, y = +d[3] < 100 ? 2000 + +d[3] : +d[3], v = Date.UTC(y, M - 1, +d[1]); if (Number.isInteger(M) && M > 0 && M < 13 && new Date(v).getUTCDate() === +d[1]) date = v / 864e5; }
  const leg = /\b(?:FROM|FRM)[: ]+([A-Z]{2,5})\b.{0,12}?\bTO[: ]+([A-Z]{2,5})\b/.exec(s) || /[ ,:]([A-Z]{2,5})(?: TO |-)([A-Z]{2,5})[ ,.]/.exec(s), cls = g(/[ ,:](1A|2A|3A|3E|SL|CC|EC|2S|FC|EA)[ ,.:/]/), seats = [];
  for (const m of s.matchAll(/\b(H?[A-Z]{1,2}\d{1,2})[ ,/\-]+(\d{1,2})(?:[ ,/\-]*(LB|MB|UB|SL|SU|WS|AS|MS))?\b/g)) if (/^(H?A|B|S|M|D|C|E|G|HA|HB|AB|BE|GS)\d/.test(m[1]) && +m[2] <= 81 && seats.length < 6) seats.push({ s: 'CNF', c: m[1], b: m[2], t: m[3] || '', ok: 1 });
  if (!seats.length) { const w = /\b((?:RL|GN|PQ|TQ|RS|RQ)?WL|RAC)[ /-]*(\d{1,3})/.exec(s); if (w) seats.push({ s: `${w[1]} ${w[2]}`, c: '', b: '', t: '', ok: 0 }); }
  return { pnr: g(/PNR[^0-9]{0,8}(\d{10})\b/) || g(/\b(\d{10})\b/), no: g(/(?:TRAIN|TRN)[^0-9]{0,8}(\d{5})\b/) || g(/[^0-9](\d{5})[^0-9]/), date, from: leg?.[1] || '', to: leg?.[2] || '', cls, seats };
}
/* Works out the times from the timetable: `date` is the day you get on, which can be a day after the train starts. */
export function build(out, k) {
  const t = out?.byNo.get(k.no), S = t?.stops, find = (x, from = 0) => { if (!S || !x) return -1; const q = typeof x === 'string' ? { c: x, n: '' } : x, c = (q.c || '').toUpperCase(), n = (q.n || '').toLowerCase(); let i = S.findIndex((s, j) => j >= from && c && s.c === c); if (i < 0 && n) i = S.findIndex((s, j) => j >= from && s.n.toLowerCase().startsWith(n.slice(0, 6))); return i; };
  const i = Number.isInteger(k.a) && k.a >= 0 ? k.a : find(k.from), j = Number.isInteger(k.b) && k.b > 0 ? k.b : find(k.to, Math.max(0, i + 1)), timed = i >= 0 && j > i, side = (n, x) => S && n >= 0 ? { c: S[n].c || '', n: S[n].n } : typeof x === 'string' ? { c: x, n: x || '?' } : x || { c: '', n: '?' }, day = timed ? k.date - dayOf(S[i].dep) : k.date;
  return { id: `${k.no}-${k.date}-${(side(i, k.from).c || 'x').toLowerCase()}`, pnr: k.pnr || '', no: k.no, name: t?.name || k.name || '', day, from: side(i, k.from), to: side(j, k.to), dep: timed ? day * 1440 + S[i].dep : k.date * 1440, arr: timed ? day * 1440 + S[j].arr : k.date * 1440 + 2880, timed, cls: k.cls || '', seats: k.seats || [], chart: !!k.chart, seen: k.seen || 0, remind: false };
}
const FAULT = { off: 'Checking by PNR is not switched on yet. Paste the ticket message instead, or type in the details.', limit: 'Too many checks for now. Paste the ticket message instead, or try later.', none: 'The railway does not know that PNR. Check the 10 digits.', fail: 'Could not check it. See if you have internet, or paste the ticket message.' };
export function addTicket(ctx, pre) {
  const { now } = ctx, today = dateOf(dayOf(now())).toISOString().slice(0, 10), out = () => ctx.out;
  const d = sheet('Add a ticket', `<label class="field"><span>PNR number</span><input class="input" data-pnr inputmode="numeric" autocomplete="off" maxlength="12" placeholder="10 digits, top left of the ticket"></label><p class="note warn" role="alert" data-err hidden></p><button class="btn main" data-ask>Get my ticket</button>
    <details class="more"${pre ? '' : ' open'}><summary>Or paste the ticket message</summary><label class="field"><span class="sr">Ticket message</span><textarea class="input" data-sms rows="4" placeholder="PNR:…, TRAIN:…, DOJ:… from the railway’s SMS or email"></textarea></label><button class="btn" data-read>Read it</button></details>
    <details class="more" data-hand${pre ? ' open' : ''}><summary>Or type in the details</summary><div class="stack"><label class="field"><span>Train number</span><input class="input" data-no inputmode="numeric" maxlength="5" value="${esc(pre?.no || '')}"></label><label class="field"><span>Day you get on</span><input class="input" type="date" data-date value="${today}"></label><label class="field"><span>From</span><select class="input" data-from></select></label><label class="field"><span>To</span><select class="input" data-to></select></label><label class="field"><span>Coach and seat, if you know them</span><input class="input" data-seat autocomplete="off" maxlength="12" placeholder="B2 34"></label><button class="btn" data-save>Save ticket</button></div></details>
    <p class="small muted">Your PNR and seats stay on this phone. A PNR is sent to our server only to check it, and is not kept there.</p>`), q = s => $(s, d), err = m => { const e = q('[data-err]'); e.hidden = !m; e.textContent = m || ''; if (m) e.scrollIntoView({ block: 'nearest' }); };
  const done = k => { const t = build(out(), k), old = store.tickets.find(x => x.id === t.id || (t.pnr && x.pnr === t.pnr)); if (old) { t.remind = old.remind; if (!t.seats.length) t.seats = old.seats; t.pnr ||= old.pnr; save({ tickets: store.tickets.filter(x => x !== old) }); } put(t); d.close(); location.hash = `#/ticket/${t.id}`; };
  /* The stops of the chosen train, so that nobody has to spell a station. */
  function stops(p) { const t = out()?.byNo.get(q('[data-no]').value.trim()), o = (i, v) => t ? t.stops.map((s, n) => `<option value="${n}"${n === v ? ' selected' : ''}>${esc(s.n)}</option>`).slice(i ? 1 : 0, i ? undefined : -1).join('') : '<option value="">Type the train number first</option>'; q('[data-from]').innerHTML = o(0, p?.a >= 0 ? p.a : 0); q('[data-to]').innerHTML = o(1, p?.b > 0 ? p.b : t ? t.stops.length - 1 : 0); }
  const ready = () => { if (d.isConnected) { stops(pre); if (pre?.day !== undefined && out()?.byNo.get(pre.no)) { const S = out().byNo.get(pre.no).stops; q('[data-date]').value = dateOf(pre.day + dayOf(S[Math.max(0, pre.a)].dep)).toISOString().slice(0, 10); } } }; ready(); if (!out()) ctx.loadOut().then(ready, () => {});
  q('[data-no]').oninput = () => stops(); if (!pre) q('[data-pnr]').focus();
  q('[data-ask]').onclick = async e => {
    const p = q('[data-pnr]').value.replace(/\D/g, ''); if (p.length !== 10) { err('A PNR has 10 digits.'); q('[data-pnr]').focus(); return; } if (!store.liveData) { err('Live times are off in Settings, so the app cannot check a PNR.'); return; }
    err(''); e.target.disabled = true; e.target.textContent = 'Checking'; try { await ctx.loadOut().catch(() => {}); const r = await askPnr(p); if (d.isConnected) { const date = r.date ? Date.parse(`${r.date}T00:00:00Z`) / 864e5 : dayOf(now()); done({ ...r, pnr: p, date, seen: Math.floor(now()) }); } } catch (x) { if (d.isConnected) { err(FAULT[x.message] || FAULT.fail); e.target.disabled = false; e.target.textContent = 'Get my ticket'; } }
  };
  q('[data-read]').onclick = async () => { const r = readSms(q('[data-sms]').value); await ctx.loadOut().catch(() => {}); if (!d.isConnected) return; if (!r.no || r.date === null) { err('Could not find the train number and the date in that message. Type in the details below.'); q('[data-hand]').open = true; return; } done(r); };
  q('[data-save]').onclick = () => {
    const no = q('[data-no]').value.trim(), date = Date.parse(`${q('[data-date]').value}T00:00:00Z`) / 864e5, t = out()?.byNo.get(no); if (!/^\d{5}$/.test(no)) { err('A train number has 5 digits.'); q('[data-no]').focus(); return; } if (!Number.isFinite(date)) { err('Choose the day you get on.'); return; }
    const a = +q('[data-from]').value, b = +q('[data-to]').value, s = /^\s*([a-z]{1,3}\d{0,2})[\s,/-]+(\d{1,3})\s*$/i.exec(q('[data-seat]').value); if (t && b <= a) { err('“To” must come after “From”.'); return; }
    done({ no, date, a: t ? a : undefined, b: t ? b : undefined, pnr: q('[data-pnr]').value.replace(/\D/g, '').slice(0, 10).replace(/^\d{1,9}$/, ''), seats: s ? [{ s: 'CNF', c: s[1].toUpperCase(), b: s[2], t: '', ok: 1 }] : [] });
  };
}

// ── reminders ───────────────────────────────────────────────────────────
const bell = () => window.Capacitor?.Plugins?.LocalNotifications, stamp = m => new Date((m - 330) * 60000), num = t => { let h = 7; for (const c of t.id) h = (h * 31 + c.charCodeAt(0)) % 100000000; return h * 10; };
export function plan(t) {
  const x = `${t.no} ${t.from.n} to ${t.to.n}`, eve = (dayOf(t.dep) - 1) * 1440 + 1200;
  return [[eve, `Tomorrow: ${x}`, `Leaves ${t.from.n} at ${TT(t.dep)}. Check your seat once the chart is ready.`], [t.dep - 180, `${t.from.n} in 3 hours`, `${x} leaves at ${TT(t.dep)}. See where it is before you leave home.`], [t.arr - 40, `${t.to.n} is near`, `${x} is due at ${TT(t.arr)}. Check the live time and get your bags ready.`]];
}
async function remind(t, now) {
  const L = plan(t).map((r, i) => [...r, i]).filter(r => r[0] > now + 1), N = bell(); if (!L.length) { toast('This trip has no reminders left.'); return false; }
  if (!N) {
    const z = m => stamp(m).toISOString().replace(/[-:]|\.\d+/g, ''), c = s => s.replace(/[\\;,]/g, '\\$&'), ev = `BEGIN:VEVENT\r\nUID:${t.id}@traintrack\r\nDTSTAMP:${z(now)}\r\nDTSTART:${z(t.dep)}\r\nDTEND:${z(t.arr)}\r\nSUMMARY:${c(`Train ${t.no}: ${t.from.n} to ${t.to.n}`)}\r\nLOCATION:${c(`${t.from.n} station`)}\r\nDESCRIPTION:${c(`Follow it: ${farLink(t.no, t.day, t.from.c, t.to.c)}`)}\r\n${L.map(([m, h]) => `BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:${c(h)}\r\nTRIGGER;VALUE=DATE-TIME:${z(m)}\r\nEND:VALARM\r\n`).join('')}END:VEVENT\r\n`;
    download(new Blob([`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//RailVega//EN\r\n${ev}END:VCALENDAR\r\n`], { type: 'text/calendar' }), `train-${t.no}.ics`); toast('Open the file to put the trip and its reminders in your calendar.'); return false;
  }
  const p = await N.requestPermissions(); if (p.display !== 'granted') { toast('Allow notifications for this app in your phone’s settings first.'); return false; }
  await N.schedule({ notifications: L.map(([m, title, body, i]) => ({ id: num(t) + i, title, body, schedule: { at: stamp(m), allowWhileIdle: true }, extra: { open: `#/ticket/${t.id}` } })) }); return true;
}
const forget = t => bell()?.cancel({ notifications: [0, 1, 2].map(i => ({ id: num(t) + i })) }).catch(() => {});
/* A tap on a reminder opens the ticket. */
export const listen = () => bell()?.addListener?.('localNotificationActionPerformed', a => { const h = a?.notification?.extra?.open; if (/^#\/ticket\/[\w-]+$/.test(h || '')) location.hash = h; });

// ── one ticket ──────────────────────────────────────────────────────────
export function ticketView(ctx, [id]) {
  const { now } = ctx, get = () => store.tickets.find(t => t.id === id); if (!get()) return missing('That ticket is not on this phone'); let el, busy = false, asked = false;
  const change = c => { put({ ...get(), ...c }); };
  /* The live answer has today's times. Put them on the ticket when they differ from the older timetable. */
  function times() { const t = get(), r = runs.get(t.no)?.run; if (!r) return; const i = r.stops.findIndex(s => s.c && s.c === t.from.c), j = r.stops.findIndex((s, k) => k > i && s.c && s.c === t.to.c); if (i < 0 || j < 0) return; const date = dayOf(t.dep), day = date - dayOf(r.stops[i].dep), dep = day * 1440 + r.stops[i].dep, arr = day * 1440 + r.stops[j].arr; if (dep !== t.dep || arr !== t.arr || !t.timed) { change({ day, dep, arr, timed: true, name: t.name || r.name }); if (get().remind) remind(get(), now()).catch(() => {}); } }
  /* The stops of this ticket in the app's own timetable, when one end is in Mumbai. */
  function ends(t) { const S = ctx.out?.byNo.get(t.no)?.stops; if (!S) return null; const i = S.findIndex(s => s.c && s.c === t.from.c), j = S.findIndex(s => s.c && s.c === t.to.c); return j > i && i >= 0 && reachable(ctx.net, ctx.out, t.no, i, j) ? { i, j, out: !!S[i].hub } : null; }
  function draw() {
    const t = get(), n = now(), s = state(t), over = t.arr < n, r = runs.get(t.no)?.run, live = r && r.day === t.day && !over ? r : null, native = !!bell();
    set(el, '[data-main]', `<article class="ticket"><div class="tkh"><span><b>${esc(t.name || 'Train')}</b><small>Train ${esc(t.no)}${t.cls ? `, class ${esc(t.cls)}` : ''}</small></span>${s ? `<span class="stat ${s[0]}">${s[1]}</span>` : ''}</div>
      <div class="tkr"><span><small>${dateShort(dayOf(t.dep))}</small><b>${t.timed ? T(t.dep) : '?'}</b><span>${esc(t.from.n)}</span></span><i aria-hidden="true">${t.timed ? mins(t.arr - t.dep) : ''}</i><span class="r"><small>${t.timed ? dateShort(dayOf(t.arr)) : ''}</small><b>${t.timed ? T(t.arr) : '?'}</b><span>${esc(t.to.n)}</span></span></div>
      <div class="tks">${t.seats.length ? t.seats.map((x, i) => `<span><small>${t.seats.length > 1 ? `Passenger ${i + 1}` : 'Seat'}</small><b>${esc(seat(x))}</b></span>`).join('') : '<span><small>Seat</small><b>Not added</b></span>'}${t.pnr ? `<button data-act="copypnr" aria-label="Copy PNR ${esc(t.pnr)}"><small>PNR, tap to copy</small><b>${esc(t.pnr)}</b></button>` : ''}</div></article>
      <p class="say">${over ? 'This trip is over.' : t.dep > n ? `Leaves in ${until(t.dep, n)}.` : live ? 'On the way.' : 'On the way, by timetable.'}${live && live.late !== null ? live.late > 0 ? ` <b class="late">${mins(live.late)} late</b>` : ' <b class="ok">On time</b>' : ''}</p>${t.pnr && !over ? `<p class="src">${t.seen ? `Status checked ${ago(t.seen, n)}. ${t.chart ? 'The chart is ready.' : 'The chart is not ready yet.'}` : 'Status not checked yet.'}</p>` : ''}
      ${over ? '' : `<div class="acts"><a class="btn main" href="#/o/${esc(t.no)}/${t.day}${t.from.c && t.to.c ? `/${esc(t.from.c)}/${esc(t.to.c)}` : ''}">${icon('far')}Where is my train</a>${t.timed ? `<button class="btn" data-act="family">${icon('send')}Tell my family</button>` : ''}${ends(t) ? `<button class="btn" data-act="door">${icon('route')}${ends(t).out ? `How to get to ${esc(t.from.n)}` : `Onward from ${esc(t.to.n)}`}</button>` : ''}</div>`}
      <div class="rows opts">${over || !t.timed ? '' : native ? `<label class="set"><span><b>Remind me</b><p>${plan(t).filter(x => x[0] > n).map(x => `${dayName(dayOf(x[0]))} ${TT(x[0])}`).join(', ')}</p></span><input class="switch" type="checkbox" data-act="remind" ${t.remind ? 'checked' : ''}></label>` : `<button class="pick" data-act="remind"><span><b>Put it in my calendar</b><span class="small muted" style="display:block">With reminders the evening before, 3 hours before, and before you arrive</span></span>${icon('cal')}</button>`}
      ${t.pnr && !over ? `<button class="pick" data-act="check" ${busy ? 'disabled' : ''}><span><b>${busy ? 'Checking' : 'Check status again'}</b><span class="small muted" style="display:block">Seat, coach and chart</span></span>${icon('ticket')}</button>` : ''}
      <button class="pick" data-act="remove"><span><b>Remove this ticket</b></span>${icon('x')}</button></div>
      <p class="note">${icon('info')}<span>${t.pnr ? `The railway’s own answer: send <b>PNR ${esc(t.pnr)}</b> by SMS to 139. ` : ''}This is not a ticket to travel with. Carry the railway’s ticket and your ID.</span></p>`);
  }
  async function check(quiet) {
    const t = get(); if (busy || !t?.pnr) return; busy = true; draw(); try { const r = await askPnr(t.pnr); if (get()) change({ seats: r.seats.length ? r.seats : t.seats, chart: r.chart, cls: r.cls || t.cls, seen: Math.floor(now()) }); if (!quiet) toast('Status is up to date'); } catch (e) { if (!quiet) toast(e.message === 'off' ? 'Checking by PNR is not switched on yet.' : e.message === 'limit' ? 'Too many checks for now. Try later.' : e.message === 'none' ? 'The railway did not find this PNR.' : 'Could not check. See if you have internet.'); } busy = false; if (el.isConnected && get()) draw();
  }
  return {
    title: 'My ticket', tab: 'out', up: '#/out',
    mount(e) {
      el = e; const t = get(); el.innerHTML = `<div class="sky">${header('My ticket', `${esc(t.from.n)} to ${esc(t.to.n)}`)}</div><div class="page"><div class="pad narrow"><div class="stack" data-main></div>${windowHtml()}</div></div>`; look(india()); follow(el, now); draw(); ctx.settle?.(); if (!ctx.out) ctx.loadOut().then(() => { if (el.isConnected && get()) draw(); }, () => {});
      if (t.pnr && store.liveData && t.arr > now() && t.dep - now() < 2880 && now() - t.seen > 180 && !t.chart) check(true);
    },
    tick() { const t = get(); if (!t) return; if (!asked && t.arr > now() && t.dep - now() < 720) { asked = true; refreshRun(t.no, now(), t.day).then(() => { if (el.isConnected && get()) { times(); draw(); } }); } if (Math.floor(now()) !== this.m) { this.m = Math.floor(now()); draw(); } },
    act(a, b) {
      const t = get(); if (!t) return; if (a === 'postcard') postcard(now()); if (a === 'check') check(); if (a === 'door') { const e = ends(t); if (e) toStation(ctx, { no: t.no, day: t.day, ...e }); }
      if (a === 'copypnr') navigator.clipboard?.writeText(t.pnr).then(() => toast('PNR copied'), () => {});
      if (a === 'remind') { if (!bell()) { remind(t, now()); return; } if (!b.checked) { forget(t); change({ remind: false }); } else remind(t, now()).then(ok => { change({ remind: ok }); b.checked = ok; if (ok) toast('Reminders are on'); }, () => { b.checked = false; toast('Could not set the reminders.'); }); }
      if (a === 'family') { const n = now(), r = runs.get(t.no)?.run, live = r && r.day === t.day ? r : null, going = n >= t.dep && n < t.arr, late = live?.late || 0, far = live?.stops || ctx.out?.byNo.get(t.no)?.stops, W = going && far ? whereRun({ stops: far }, t.day, n, live) : null, x = t.day * 1440, H = W ? halts(far.map((s, i) => ({ n: s.n, arr: x + s.arr, dep: x + s.dep, pf: s.pf, real: live?.stops[i]?.left != null ? x + live.stops[i].left : null })), W, late, n, far.findIndex(s => s.c === t.to.c)) : {}; share({ kind: 'blue', title: t.name || `Train ${t.no}`, sub: `Train ${t.no}`, from: t.from.n, to: t.to.n, dep: t.dep, arr: t.arr + late, going, f: going ? Math.max(0, Math.min(1, (n - late - t.dep) / (t.arr - t.dep || 1))) : 0, leg: W?.f || 0, ...H, pos: going ? H.pos || 'On my way' : `Leaving ${dateLine(dayOf(t.dep))}`, note: live ? late > 0 ? `${mins(late)} late` : 'On time' : 'By timetable', link: farLink(t.no, t.day, t.from.c, t.to.c) }, n); }
      if (a === 'remove') { const old = store.tickets; forget(t); save({ tickets: old.filter(x => x.id !== t.id) }); ctx.replace('#/out'); toast('Ticket removed', 'Undo', () => { save({ tickets: old }); ctx.replace(`#/ticket/${id}`); }); }
    },
  };
}
