// Sign-in and usage: the server part. Uses the real SQL engine that ships with Node, in memory.
import test from 'node:test'; import assert from 'node:assert/strict'; import { DatabaseSync } from 'node:sqlite'; import vm from 'node:vm';
import worker from '../proxy/worker.js'; import * as M from '../proxy/people.js'; import { ownerPage } from '../proxy/owner.js';
const T0 = Date.UTC(2026, 11, 25, 6), OWN = 'https://oshwetank.github.io';
const sql = () => { const db = new DatabaseSync(':memory:'); return { db, exec(q, ...a) { const s = db.prepare(q), rows = /^\s*(SELECT)/i.test(q) ? s.all(...a) : (s.run(...a), []); return { toArray: () => rows }; } }; };
const setup = (o = {}) => { const s = sql(), box = [], texts = []; let t = T0; const p = M.createPeople({ sql: s, mail: async (to, code) => { box.push({ to, code }); return true; }, sms: async (to, code) => { texts.push({ to, code }); return true; }, now: () => t, ...o }); return { s, box, texts, p, later: ms => { t += ms; }, all: q => s.exec(q).toArray() }; };
const who = 'a'.repeat(32), form = { email: 'Rider@Example.com ', phone: '+91 98765 43210', news: true, adult: true, city: 'mumbai' };
const join = async (x, f = form) => { assert.equal((await x.p.start(f, '1')).status, 200); return (await x.p.check({ email: f.email, code: x.box.at(-1).code }, '1')).token; };

test('signs in with the code from the email, and keeps only what is needed', async () => {
  const x = setup(), token = await join(x); assert.match(token, /^[0-9a-f]{64}$/); assert.equal(x.box[0].to, 'rider@example.com'); assert.match(x.box[0].code, /^\d{6}$/);
  const { people, total } = x.p.list(); assert.equal(total, 1); assert.deepEqual({ ...people[0] }, { email: 'rider@example.com', phone: '9876543210', phone_ok: 0, news: 1, city: 'mumbai', made: T0 });
  assert.ok(!JSON.stringify([x.all('SELECT * FROM token'), x.all('SELECT * FROM code')]).includes(token), 'the token is stored only as a hash'); assert.ok(!JSON.stringify(x.all('SELECT * FROM code')).includes(x.box[0].code), 'so is the code');
});
test('nobody is stored before the code is right, and a code works once', async () => {
  const x = setup(); await x.p.start(form, '1'); assert.equal(x.p.list().total, 0); const code = x.box[0].code;
  assert.equal((await x.p.check({ email: 'other@example.com', code }, '1')).status, 410); assert.equal((await x.p.check({ email: form.email, code }, '1')).status, 200); assert.equal((await x.p.check({ email: form.email, code }, '1')).status, 410);
});
test('guessing: five tries, also when sent at the same moment, and ten minutes', async () => {
  let x = setup(); await x.p.start(form, '1'); const good = x.box[0].code, bad = good === '000000' ? '000001' : '000000';
  const r = await Promise.all(Array.from({ length: 40 }, () => x.p.check({ email: form.email, code: bad }, '1'))); assert.equal(r.filter(y => y.status === 400).length, 5); assert.equal((await x.p.check({ email: form.email, code: good }, '1')).status, 410);
  x = setup(); await x.p.start(form, '1'); x.later(600_001); assert.equal((await x.p.check({ email: form.email, code: x.box[0].code }, '1')).status, 410);
  x = setup(); await x.p.start(form, '1'); const same = await Promise.all([1, 2, 3].map(() => x.p.check({ email: form.email, code: x.box[0].code }, '1'))); assert.equal(same.filter(y => y.status === 200).length, 1, 'one code, one sign-in');
});
test('cannot be used to flood somebody or to empty the daily allowance', async () => {
  const x = setup({ mailLimit: 8 }); assert.equal((await x.p.start(form, '1')).status, 200); assert.equal((await x.p.start(form, '2')).error, 'wait');
  for (let i = 0; i < 4; i++) { x.later(61_000); assert.equal((await x.p.start(form, '1')).status, 200); } x.later(61_000); assert.equal((await x.p.start(form, '1')).error, 'many'); assert.equal(x.box.length, 5);
  for (let i = 0; i < 6; i++) await x.p.start({ ...form, email: `a${i}@example.com` }, '3'); assert.equal(x.box.length, 8); assert.equal((await x.p.start({ ...form, email: 'z@example.com' }, '3')).error, 'full');
  const y = setup(); for (let i = 0; i < 30; i++) await y.p.start({ ...form, email: `a${i}@example.com` }, '9'); assert.equal(y.box.length, 20, 'one address cannot send more');
});
test('refuses strange input', async () => {
  const x = setup(); for (const email of ['', 'a', 'a@b', 'a@b.c d', 'a\n@example.com', 'a@example.com\nBcc: b@example.com', 'а@example.com', '"a"@example.com', 'a'.repeat(200) + '@example.com', null, {}, ['a@example.com'], '<b>@example.com', "a'--@example.com"]) assert.equal((await x.p.start({ ...form, email }, '1')).status, 400, String(email));
  for (const phone of ['123', '+1 202 555 0100', '1234567890', '98765432101', '９８７６５４３２１０', {}, 5]) assert.equal((await x.p.start({ ...form, phone }, '1')).status, 400, String(phone));
  for (const adult of [undefined, false, 'true', 1]) assert.equal((await x.p.start({ ...form, adult }, '1')).error, 'adult'); assert.equal(x.box.length, 0);
  for (const token of [undefined, null, {}, 'x', "' OR 1=1 --", 'f'.repeat(64)]) { assert.equal((await x.p.phoneStart({ token }, '1')).status, 404); assert.equal((await x.p.leave({ token })).status, 200); }
  await x.p.start(form, '1'); for (const code of [null, {}, [x.box[0].code], ' ', '12345']) assert.equal((await x.p.check({ email: form.email, code }, '1')).status >= 400, true);
});
test('the answer does not tell whether an email is already known', async () => { const x = setup(); await join(x); x.later(61_000); assert.deepEqual(await x.p.start(form, '1'), await x.p.start({ ...form, email: 'new@example.com' }, '1')); });
test('a second phone signs in to the same person; a new number is not confirmed', async () => {
  const x = setup(), a = await join(x); assert.equal((await x.p.phoneStart({ token: a }, '1')).status, 200); assert.equal((await x.p.phoneCheck({ token: a, code: x.texts[0].code }, '1')).status, 200); assert.equal(x.p.list().people[0].phone_ok, 1);
  x.later(61_000); await join(x, { ...form, phone: '' }); assert.equal(x.p.list().people[0].phone_ok, 1); x.later(61_000); await join(x, { ...form, phone: '9000000001', news: false }); const p = x.p.list().people[0]; assert.equal(x.p.list().total, 1); assert.equal(p.phone_ok, 0); assert.equal(p.news, 0);
});
test('leaving deletes everything about the person, on every phone', async () => { const x = setup(), a = await join(x); x.later(61_000); await join(x); await x.p.leave({ token: a }); for (const t of ['person', 'token', 'code']) assert.equal(x.all(`SELECT * FROM ${t}`).length, 0, t); });
test('when the email cannot be sent, the person can try again at once', async () => { let ok = false; const x = setup({ mail: async () => { if (!ok) throw new Error('down'); return true; } }); assert.equal((await x.p.start(form, '1')).error, 'send'); ok = true; assert.equal((await x.p.start(form, '1')).status, 200); });

const day = M.today(T0), look = { day, hour: 9, city: 'mumbai', kind: 'trip', a: 'BVI', b: 'CCG', near: 'BVI', here: 1, area: 'mumbai', app: 'web' }, open = { city: 'mumbai', app: 'web', v: '6.4.0', fresh: true, often: 0 };
const use = o => { const s = sql(); let t = T0; const u = M.createUsage({ sql: s, now: () => t, ...o }); return { s, u, later: ms => { t += ms; } }; };
test('counts people, new people and routes', () => {
  const x = use(); x.u.add({ open }); x.u.add({ open: { ...open, fresh: false, often: 2 } }); x.u.add({ who, looks: [look, look, { ...look, near: 'ADH', here: 0 }] }); x.u.add({ who: 'b'.repeat(32), looks: [{ ...look, here: null, near: '' }, { ...look, kind: 'station', b: '' }] });
  const r = x.u.report(28, ''); assert.deepEqual({ ...r.daily[0] }, { day, opens: 2, fresh: 1 }); assert.deepEqual({ ...r.routes[0] }, { city: 'mumbai', kind: 'trip', a: 'BVI', b: 'CCG', n: 4, people: 2, visits: 2, here: 2, known: 3 }); assert.equal(r.looked[0].a, 'BVI'); assert.equal(r.stations[0].near, 'BVI'); assert.equal(r.hours[0].n, 5); assert.equal(x.u.report(28, 'delhi').routes.length, 0);
});
test('stores no exact place and nothing that is not on the list', () => {
  const x = use(); x.u.add({ who, email: 'a@example.com', looks: [{ ...look, lat: 19.2, email: 'a@example.com' }, { ...look, a: '<img src=x>' }, { ...look, a: '19.2288,72.8541' }, { ...look, day: day + 1 }, { ...look, day: day - 60 }, { ...look, hour: 24 }, { ...look, near: 7 }, null, 'x', { ...look, here: 2 }] }); const rows = x.s.exec('SELECT * FROM look').toArray(); assert.equal(rows.length, 1); assert.deepEqual(Object.keys(rows[0]), ['day', 'hour', 'who', 'city', 'kind', 'a', 'b', 'near', 'here', 'area', 'app']);
  for (const w of ['x', null, {}, `${who}'`]) x.u.add({ who: w, looks: [look] }); for (const o of [null, 5, {}, { ...open, v: 'x' }, { ...open, often: 9 }]) x.u.add({ open: o }); assert.equal(x.s.exec('SELECT * FROM look').toArray().length, 1); assert.equal(x.s.exec('SELECT * FROM opened').toArray().length, 0);
});
test('stays far below the free daily writes, and keeps 90 days', () => {
  const x = use({ dayLimit: 200, countLimit: 5, rowLimit: 250 }); for (let i = 0; i < 20; i++) x.u.add({ open, who: i.toString(16).padStart(32, '0'), looks: Array(50).fill(look) }); assert.equal(x.s.exec('SELECT COUNT(*) AS n FROM look').toArray()[0].n, 200); assert.equal(x.s.exec('SELECT n FROM opened').toArray()[0].n, 5);
  const y = use(); for (let i = 0; i < 10; i++) y.u.add({ who, looks: Array(50).fill(look) }); assert.equal(y.s.exec('SELECT COUNT(*) AS n FROM look').toArray()[0].n, 150, 'one phone cannot fill it');
  x.later(91 * 864e5); x.u.add({ open }); assert.equal(x.s.exec('SELECT COUNT(*) AS n FROM look').toArray()[0].n, 0);
});
test('forget deletes one number only', () => { const x = use(); x.u.add({ who, looks: [look] }); x.u.add({ who: 'b'.repeat(32), looks: [look] }); x.u.forget({ who }); assert.equal(x.s.exec('SELECT * FROM look').toArray().length, 1); x.u.forget({ who: '%' }); assert.equal(x.s.exec('SELECT * FROM look').toArray().length, 1); });
test('the two stores share no column that could join them', () => { const a = setup(), b = use(), cols = (s, t) => s.db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name); const P = ['person', 'token', 'code'].flatMap(t => cols(a.s, t)), U = ['look', 'opened'].flatMap(t => cols(b.s, t)); assert.deepEqual(U.filter(c => ['email', 'phone', 'token', 'person', 'hash', 'id', 'ip'].includes(c)), []); assert.ok(!P.includes('who')); });

const space = it => ({ idFromName: n => n, get: () => ({ fetch: async (u, o) => { const { act, args } = JSON.parse(o.body); return Response.json(await it[act](...args)); } }) });
const full = () => { const x = setup(), y = use(); return { x, y, env: { PEOPLE: space(x.p), USAGE: space(y.u), OWNER_KEY: 'a long password of mine', BREVO_API_KEY: 'k', MAIL_FROM: 'm@example.com' } }; };
let n = 0; const call = (env, path, body, o = {}) => worker.fetch(new Request(`https://p.example${path}`, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body), headers: { Origin: OWN, 'CF-Connecting-IP': `10.1.0.${++n % 250}`, ...o } }), env, {});
test('the doors: only the app, only when switched on, only small', async () => {
  const { env, x } = full(); assert.deepEqual(await (await call(env, '/proxy/join')).json(), { status: 200, join: true, sms: false, use: true }); assert.deepEqual(await (await call({}, '/proxy/join')).json(), { status: 200, join: false, sms: false, use: false });
  assert.equal((await call(env, '/proxy/join/start', form, { Origin: 'https://evil.example' })).status, 403); assert.equal((await call({}, '/proxy/join/start', form)).status, 404); assert.equal((await call({}, '/proxy/use', {})).status, 404); assert.equal((await call(env, '/proxy/join/start')).status, 404);
  assert.equal((await call(env, '/proxy/use', 'x'.repeat(30_000))).status, 413); for (const b of ['', '{', '[]', '5', 'null']) assert.equal((await call(env, '/proxy/use', b)).status, 400); assert.equal((await call(env, '/proxy/join/list', {})).status, 404); assert.equal((await call(env, '/proxy/stations/BVI/live', {})).status, 405);
  const r = await call(env, '/proxy/join/start', form); assert.equal(r.status, 200); assert.equal(r.headers.get('Cache-Control'), 'no-store'); const t = await (await call(env, '/proxy/join/check', { email: form.email, code: x.box[0].code })).json(); assert.match(t.token, /^[0-9a-f]{64}$/); assert.equal((await call({ PEOPLE: env.PEOPLE }, '/proxy/join/leave', t)).status, 200); assert.equal(x.p.list().total, 0);
});
test('the owner page: password only, ten tries, nothing readable without it', async () => {
  const { env } = full(), ask = (e, path, key, ip = '7.7.7.7') => ownerPage(new Request(`https://p.example${path}`, { method: 'POST', headers: { 'CF-Connecting-IP': ip, ...(key ? { Authorization: `Bearer ${key}` } : {}) } }), e, new URL(`https://p.example${path}`));
  assert.equal((await ask(env, '/owner/people', env.OWNER_KEY)).status, 200); assert.equal((await ask(env, '/owner/use?days=7', env.OWNER_KEY)).status, 200); assert.equal((await ask({ ...env, OWNER_KEY: 'short' }, '/owner/people', 'short')).status, 404); assert.equal((await ask({ ...env, OWNER_KEY: undefined }, '/owner/people', 'undefined')).status, 404);
  for (let i = 0; i < 10; i++) assert.equal((await ask(env, '/owner/people', i ? 'wrong' : '', '8.8.8.8')).status, 401); assert.equal((await ask(env, '/owner/people', env.OWNER_KEY, '8.8.8.8')).status, 429); assert.equal((await ask(env, '/owner/people', env.OWNER_KEY, '9.9.9.9')).status, 200);
  const page = await call(env, '/owner'), html = await page.text(), code = /<script nonce="([0-9a-f]{32})">([\s\S]*)<\/script>/.exec(html); assert.ok(page.headers.get('Content-Security-Policy').includes(code[1])); new vm.Script(code[2]); assert.ok(!html.includes('NONCE') && !html.includes(env.OWNER_KEY) && !/innerHTML/.test(html)); assert.equal(page.headers.get('Access-Control-Allow-Origin'), null);
});
test('the email and the SMS are sent the way the services ask', async () => {
  let got; const f = async (url, o) => { got = { url, ...o, body: JSON.parse(o.body) }; return Response.json({ type: 'success' }, { status: 201 }); };
  assert.equal(await M.mailer(f, 'KEY', 'from@example.com')('to@example.com', '012345'), true); assert.equal(got.headers['api-key'], 'KEY'); assert.deepEqual(got.body.to, [{ email: 'to@example.com' }]); assert.match(got.body.textContent, /012345/);
  assert.equal(await M.texter(f, 'KEY', 'TPL')('9876543210', '012345'), true); assert.deepEqual(got.body.recipients, [{ mobiles: '919876543210', OTP: '012345' }]); assert.equal(await M.mailer(async () => new Response('', { status: 401 }), 'K', 'a')('b', '1'), false);
});
