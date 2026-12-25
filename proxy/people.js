/* Two separate stores, on purpose. People holds an email and a phone number for those who sign in. Usage holds which
   routes are looked up, under a random number. Nothing in one points to the other, so nobody, the owner included, can
   read from them where a named person travels. Never add a field that joins them.
   Both live in Cloudflare's own storage on the free plan. If the free plan's daily writes run out, the live trains stop
   too, so every kind of write here has a limit far below it. */
const DAY = 86_400_000, INDIA = 330 * 60_000, CODE_MS = 600_000, TRIES = 5;
export const today = ms => Math.floor((ms + INDIA) / DAY);
const enc = new TextEncoder(), hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
/* Six digits, every one equally likely. */
const digits = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= 4_294_000_000); return String(a[0] % 1_000_000).padStart(6, '0'); };
/* Compares without telling, by its speed, how much was right. */
export async function same(a, b) { const [x, y] = await Promise.all([sha(String(a)), sha(String(b))]); let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i); return d === 0; }

export const cleanEmail = v => { const e = typeof v === 'string' ? v.trim().toLowerCase() : ''; return e.length <= 120 && /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9-]{1,63}\.)+[a-z]{2,24}$/.test(e) && !e.includes('..') ? e : null; };
/* Indian mobile numbers only: it also stops anyone from making us send costly messages abroad. */
export const cleanPhone = v => { const p = (typeof v === 'string' ? v : '').replace(/[\s()-]/g, '').replace(/^(?:\+?91|0)(?=\d{10}$)/, ''); return /^[6-9]\d{9}$/.test(p) ? p : null; };
const is = (re, v) => typeof v === 'string' && re.test(v);
const CITY = /^(mumbai|delhi|bengaluru)$/;

export function createPeople({ sql, mail, sms = null, now = () => Date.now(), mailLimit = 250, smsLimit = 50 }) {
  sql.exec('CREATE TABLE IF NOT EXISTS person (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, phone TEXT, phone_ok INTEGER NOT NULL DEFAULT 0, news INTEGER NOT NULL DEFAULT 0, city TEXT, made INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS token (hash TEXT PRIMARY KEY, person INTEGER NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS code (key TEXT PRIMARY KEY, hash TEXT, salt TEXT, made INTEGER, tries INTEGER, day INTEGER, sent INTEGER, extra TEXT)');
  sql.exec('CREATE TABLE IF NOT EXISTS sent (kind TEXT PRIMARY KEY, day INTEGER, n INTEGER)');
  const one = (q, ...a) => sql.exec(q, ...a).toArray()[0], addresses = new Map();
  /* Who is asking too often. In memory only, never stored. Many Indian phones share one address, so it is not strict. */
  function busy(ip, most) { const t = now(), e = addresses.get(ip); if (addresses.size > 5000) addresses.clear(); if (!e || e.until < t) { addresses.set(ip, { n: 1, until: t + CODE_MS }); return false; } return ++e.n > most; }
  function under(kind, most) { const day = today(now()), r = one('SELECT day, n FROM sent WHERE kind = ?', kind), n = r?.day === day ? r.n : 0; if (n >= most) return false; sql.exec('INSERT OR REPLACE INTO sent VALUES (?, ?, ?)', kind, day, n + 1); return true; }
  async function send(key, extra, most, kind, post) {
    const t = now(), day = today(t), old = one('SELECT * FROM code WHERE key = ?', key), sent = old?.day === day ? old.sent : 0;
    if (old && t - old.made < 60_000) return { status: 429, error: 'wait' };
    if (sent >= 5) return { status: 429, error: 'many' };
    if (!under(kind, most)) return { status: 503, error: 'full' };
    const code = digits(), salt = random(16);
    sql.exec('DELETE FROM code WHERE day < ?', day - 1);
    sql.exec('INSERT OR REPLACE INTO code VALUES (?, ?, ?, ?, 0, ?, ?, ?)', key, await sha(salt + code), salt, t, day, sent + 1, JSON.stringify(extra));
    if (await post(code).catch(() => false)) return { status: 200 };
    sql.exec('UPDATE code SET made = 0, hash = NULL WHERE key = ?', key); return { status: 502, error: 'send' };
  }
  async function right(key, code) {
    const r = one('SELECT * FROM code WHERE key = ?', key); if (!r?.hash || now() - r.made > CODE_MS || r.tries >= TRIES) return { status: 410, error: 'old' };
    sql.exec('UPDATE code SET tries = tries + 1 WHERE key = ?', key);       // counted before it is looked at, so that many at once do not help
    if (!is(/^\d{6}$/, code) || !await same(await sha(r.salt + code), r.hash)) return { status: 400, error: 'wrong' };
    if (!one('SELECT hash FROM code WHERE key = ?', key)?.hash) return { status: 410, error: 'old' };
    sql.exec('UPDATE code SET hash = NULL WHERE key = ?', key); return { status: 200, extra: JSON.parse(r.extra) };
  }
  const owner = async token => is(/^[0-9a-f]{64}$/, token) ? one('SELECT p.* FROM token t JOIN person p ON p.id = t.person WHERE t.hash = ?', await sha(token)) : null;
  return {
    async start({ email, phone, news, adult, city }, ip) {
      const e = cleanEmail(email), p = phone ? cleanPhone(phone) : ''; if (!e) return { status: 400, error: 'email' }; if (p === null) return { status: 400, error: 'phone' }; if (adult !== true) return { status: 400, error: 'adult' };
      if (busy(ip, 20)) return { status: 429, error: 'many' };
      return send(`e:${e}`, { phone: p, news: news === true, city: is(CITY, city) ? city : '' }, mailLimit, 'mail', code => mail(e, code));
    },
    async check({ email, code }, ip) {
      const e = cleanEmail(email); if (!e) return { status: 400, error: 'email' }; if (busy(ip, 60)) return { status: 429, error: 'many' };
      const r = await right(`e:${e}`, code); if (r.status !== 200) return r; const x = r.extra, old = one('SELECT * FROM person WHERE email = ?', e);
      if (!old) sql.exec('INSERT INTO person (email, phone, news, city, made) VALUES (?, ?, ?, ?, ?)', e, x.phone || null, +x.news, x.city, now());
      else sql.exec('UPDATE person SET phone = ?, phone_ok = ?, news = ? WHERE id = ?', x.phone || old.phone, !x.phone || x.phone === old.phone ? old.phone_ok : 0, +x.news, old.id);
      const id = old?.id ?? one('SELECT id FROM person WHERE email = ?', e).id, token = random(32); sql.exec('INSERT INTO token VALUES (?, ?)', await sha(token), id);
      return { status: 200, token };
    },
    async phoneStart({ token }, ip) { const p = sms && await owner(token); if (!p?.phone) return { status: 404, error: 'off' }; if (busy(ip, 20)) return { status: 429, error: 'many' }; return send(`p:${p.id}`, { phone: p.phone }, smsLimit, 'sms', code => sms(p.phone, code)); },
    async phoneCheck({ token, code }, ip) { const p = await owner(token); if (!p) return { status: 404, error: 'off' }; if (busy(ip, 60)) return { status: 429, error: 'many' }; const r = await right(`p:${p.id}`, code); if (r.status !== 200) return r; sql.exec('UPDATE person SET phone_ok = 1 WHERE id = ? AND phone = ?', p.id, r.extra.phone); return { status: 200 }; },
    /* Gone at once and for good: the person, every signed-in phone and any waiting code. */
    async leave({ token }) { const p = await owner(token); if (p) { sql.exec('DELETE FROM token WHERE person = ?', p.id); sql.exec('DELETE FROM code WHERE key IN (?, ?)', `e:${p.email}`, `p:${p.id}`); sql.exec('DELETE FROM person WHERE id = ?', p.id); } return { status: 200 }; },
    /* For the owner's page only. */
    list() { return { status: 200, people: sql.exec('SELECT email, phone, phone_ok, news, city, made FROM person ORDER BY made DESC LIMIT 5000').toArray(), total: one('SELECT COUNT(*) AS n FROM person').n }; },
  };
}

/* ── Which routes, how often, and from where ─────────────────────────────── */
const PLACE = /^[\w@*][\w .()'&/-]{0,39}$/, WHO = /^[0-9a-f]{32}$/, KINDS = ['trip', 'station', 'far', 'ride'], APPS = ['web', 'home', 'android', 'ios'], AREA = /^(mumbai|delhi|bengaluru|other)$/, KEEP_DAYS = 90;
export const OFTEN = ['1 day', '2 to 4 days', '5 to 11 days', '12 or more'];   // days with the app open, of the last 28
const whole = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
export function createUsage({ sql, now = () => Date.now(), dayLimit = 10_000, countLimit = 20_000, rowLimit = 60_000 }) {
  sql.exec('CREATE TABLE IF NOT EXISTS look (day INTEGER, hour INTEGER, who TEXT, city TEXT, kind TEXT, a TEXT, b TEXT, near TEXT, here INTEGER, area TEXT, app TEXT)');
  sql.exec('CREATE TABLE IF NOT EXISTS opened (day INTEGER, city TEXT, app TEXT, v TEXT, fresh INTEGER, often INTEGER, n INTEGER, PRIMARY KEY (day, city, app, v, fresh, often)) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS tally (day INTEGER PRIMARY KEY, looks INTEGER, opens INTEGER)');
  const one = (q, ...a) => sql.exec(q, ...a).toArray()[0], all = (q, ...a) => sql.exec(q, ...a).toArray(); let saved = null, perWho = new Map(), whoDay = 0;
  function add({ open, who, looks }) {
    const day = today(now()), t = one('SELECT looks, opens FROM tally WHERE day = ?', day) || { looks: 0, opens: 0 }; let n = 0, o = 0;
    if (!t.looks && !t.opens) { sql.exec('DELETE FROM look WHERE day < ?', day - KEEP_DAYS); const c = one('SELECT COUNT(*) AS n FROM look').n; if (c > rowLimit) sql.exec('DELETE FROM look WHERE rowid IN (SELECT rowid FROM look ORDER BY rowid LIMIT ?)', c - rowLimit); }
    if (open && t.opens < countLimit && is(CITY, open.city) && APPS.includes(open.app) && is(/^\d{1,2}\.\d{1,2}\.\d{1,2}$/, open.v) && whole(open.often, 0, 3)) { o = 1; sql.exec('INSERT INTO opened VALUES (?, ?, ?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1', day, open.city, open.app, open.v, open.fresh === true ? 1 : 0, open.often); }
    if (is(WHO, who) && Array.isArray(looks)) {
      if (whoDay !== day) { perWho = new Map(); whoDay = day; } let mine = perWho.get(who) || 0;
      for (const x of looks.slice(0, 50)) {
        if (t.looks + n >= dayLimit || mine >= 150) break;
        if (!x || !whole(x.day, day - 14, day) || !whole(x.hour, 0, 23) || !is(CITY, x.city) || !KINDS.includes(x.kind) || !is(PLACE, x.a) || !(x.b === '' || is(PLACE, x.b)) || !(x.near === '' || is(PLACE, x.near)) || !(x.area === '' || is(AREA, x.area)) || ![1, 0, null].includes(x.here) || !APPS.includes(x.app)) continue;
        sql.exec('INSERT INTO look VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', x.day, x.hour, who, x.city, x.kind, x.a, x.b, x.near, x.here, x.area, x.app); n++; mine++;
      }
      if (perWho.size < 20_000) perWho.set(who, mine);
    }
    if (n || o) sql.exec('INSERT INTO tally VALUES (?, ?, ?) ON CONFLICT (day) DO UPDATE SET looks = looks + ?, opens = opens + ?', day, n, o, n, o);
    return { status: 200 };
  }
  return {
    add,
    forget({ who }) { if (is(WHO, who)) sql.exec('DELETE FROM look WHERE who = ?', who); saved = null; return { status: 200 }; },
    /* Every question reads the whole table, so an answer is kept for 5 minutes. */
    report(days, city) {
      days = [7, 28, 90].includes(days) ? days : 28; city = is(CITY, city) ? city : ''; const key = `${days}|${city}`, t = now(); if (saved?.key === key && t - saved.at < 300_000) return saved.answer;
      const from = today(t) - days + 1, W = 'day >= ? AND (? = \'\' OR city = ?)', A = [from, city, city];
      const answer = { status: 200, at: t, from, days, city,
        daily: all(`SELECT day, SUM(n) AS opens, SUM(CASE WHEN fresh = 1 THEN n ELSE 0 END) AS fresh FROM opened WHERE ${W} GROUP BY day ORDER BY day`, ...A),
        often: all(`SELECT often, SUM(n) AS n FROM opened WHERE day = COALESCE((SELECT MAX(day) FROM opened WHERE day < ?), ?) AND (? = '' OR city = ?) GROUP BY often`, today(t), today(t), city, city),
        cities: all(`SELECT city, SUM(n) AS n FROM opened WHERE ${W} GROUP BY city ORDER BY n DESC`, ...A), apps: all(`SELECT app, SUM(n) AS n FROM opened WHERE ${W} GROUP BY app ORDER BY n DESC`, ...A), versions: all(`SELECT v, SUM(n) AS n FROM opened WHERE ${W} GROUP BY v ORDER BY MAX(day) DESC, n DESC LIMIT 6`, ...A),
        routes: all(`SELECT city, kind, a, b, COUNT(*) AS n, COUNT(DISTINCT who) AS people, COUNT(DISTINCT who || day) AS visits, SUM(here = 1) AS here, SUM(here IS NOT NULL) AS known FROM look WHERE ${W} AND b <> '' GROUP BY city, kind, a, b ORDER BY people DESC, n DESC LIMIT 100`, ...A),
        stations: all(`SELECT city, near, COUNT(*) AS n, COUNT(DISTINCT who) AS people FROM look WHERE ${W} AND near <> '' GROUP BY city, near ORDER BY people DESC, n DESC LIMIT 50`, ...A),
        looked: all(`SELECT city, a, COUNT(*) AS n, COUNT(DISTINCT who) AS people FROM look WHERE ${W} AND b = '' GROUP BY city, a ORDER BY people DESC, n DESC LIMIT 15`, ...A),
        areas: all(`SELECT area, COUNT(DISTINCT who) AS people FROM look WHERE ${W} AND area <> '' GROUP BY area ORDER BY people DESC`, ...A), hours: all(`SELECT hour, COUNT(*) AS n FROM look WHERE ${W} GROUP BY hour`, ...A),
        sharing: one(`SELECT COUNT(DISTINCT who) AS people, COUNT(*) AS looks, SUM(here = 1) AS here, SUM(here IS NOT NULL) AS known FROM look WHERE ${W}`, ...A) };
      saved = { key, at: t, answer }; return answer;
    },
  };
}

/* ── Sending ─────────────────────────────────────────────────────────────── */
export const mailer = (fetchImpl, key, from) => async (to, code) => {
  const say = `Your TrainTrack code is ${code}. It works for 10 minutes. If you did not ask for it, ignore this email.`;
  const r = await fetchImpl('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ sender: { name: 'TrainTrack', email: from }, to: [{ email: to }], subject: `${code} is your TrainTrack code`, textContent: say, htmlContent: `<p style="font:18px sans-serif">Your TrainTrack code is</p><p style="font:bold 32px sans-serif;letter-spacing:4px">${code}</p><p style="font:15px sans-serif">It works for 10 minutes. If you did not ask for it, ignore this email.</p>` }) });
  return r.ok;
};
export const texter = (fetchImpl, key, template) => async (phone, code) => {
  const r = await fetchImpl('https://control.msg91.com/api/v5/flow', { method: 'POST', headers: { authkey: key, 'Content-Type': 'application/json', Accept: 'application/json' }, signal: AbortSignal.timeout(8000), body: JSON.stringify({ template_id: template, short_url: '0', recipients: [{ mobiles: `91${phone}`, OTP: code }] }) });
  return r.ok && (await r.json().catch(() => ({}))).type === 'success';
};

/* ── The two objects, and the doors to them ──────────────────────────────── */
const door = make => class {
  constructor(ctx, env) { this.it = make(ctx.storage.sql, env); }
  async fetch(request) { const { act, args } = await request.json(); return Response.json(await this.it[act](...args)); }
};
export const People = door((sql, env) => createPeople({ sql, mail: mailer((u, o) => fetch(u, o), env.BREVO_API_KEY, env.MAIL_FROM), sms: env.MSG91_KEY && env.MSG91_TEMPLATE ? texter((u, o) => fetch(u, o), env.MSG91_KEY, env.MSG91_TEMPLATE) : null, mailLimit: Number(env.MAIL_DAILY_LIMIT) || 250, smsLimit: Number(env.SMS_DAILY_LIMIT) || 50 }));
export const Usage = door(sql => createUsage({ sql }));
export async function tell(space, act, ...args) { const r = await space.get(space.idFromName('all')).fetch('https://people.invalid/', { method: 'POST', body: JSON.stringify({ act, args }) }); return r.json(); }
/* What is switched on. Nothing is collected before the owner has set the keys. */
export const switches = env => ({ join: !!(env.PEOPLE && env.BREVO_API_KEY && env.MAIL_FROM), sms: !!(env.MSG91_KEY && env.MSG91_TEMPLATE), use: !!(env.USAGE && env.OWNER_KEY) });
const JOIN = { '/join/start': 'start', '/join/check': 'check', '/join/phone': 'phoneStart', '/join/phone/check': 'phoneCheck', '/join/leave': 'leave' };
/** Answers the app's sign-in and usage questions: { status, ... }, or null when the path is not one of these. */
export async function people(request, env, path, ip) {
  const on = switches(env); if (path === '/join' && request.method === 'GET') return { status: 200, ...on };
  if (request.method !== 'POST' || !(JOIN[path] || path === '/use' || path === '/use/forget')) return null;
  if (Number(request.headers.get('Content-Length')) > 20_000) return { status: 413 }; const text = await request.text(); if (text.length > 20_000) return { status: 413 };
  let b; try { b = JSON.parse(text); } catch { return { status: 400 }; } if (!b || typeof b !== 'object' || Array.isArray(b)) return { status: 400 };
  if (path.startsWith('/use')) { if (!on.use) return { status: 404 }; return { ...await tell(env.USAGE, path === '/use' ? 'add' : 'forget', b), ...on }; }
  // leaving always works, even when joining has been switched off
  if (!env.PEOPLE || (!on.join && path !== '/join/leave')) return { status: 404 };
  return tell(env.PEOPLE, JOIN[path], b, ip);
}
