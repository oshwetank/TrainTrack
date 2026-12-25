/* The owner's page: how many people use the app, which routes, and who signed in. Opened with the OWNER_KEY password,
   at https://<the worker>/owner. The two halves come from two stores that cannot be joined (see people.js). */
import { tell, same } from './people.js';
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'X-Frame-Options': 'DENY' };
const say = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...SAFE, 'Content-Type': 'application/json' } });
const wrong = new Map();
export async function ownerPage(request, env, url) {
  if (!env.OWNER_KEY || env.OWNER_KEY.length < 16) return say({ error: 'The owner page is off. Set OWNER_KEY, 16 letters or more.' }, 404);
  if (url.pathname === '/owner' && request.method === 'GET') {
    const n = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
    return new Response(PAGE.replaceAll('NONCE', n), { headers: { ...SAFE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${n}'; style-src 'nonce-${n}'; connect-src 'self' https://oshwetank.github.io; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` } });
  }
  if (request.method !== 'POST' || !/^\/owner\/(use|people)$/.test(url.pathname)) return say({ error: 'Not found' }, 404);
  const ip = request.headers.get('CF-Connecting-IP') || '', t = Date.now(), w = wrong.get(ip); if (w && w.until > t && w.n >= 10) return say({ error: 'Too many wrong passwords. Wait 10 minutes.' }, 429);
  const key = /^Bearer (.{1,200})$/.exec(request.headers.get('Authorization') || '')?.[1] || '';
  if (!await same(key, env.OWNER_KEY)) { if (wrong.size > 2000) wrong.clear(); wrong.set(ip, w && w.until > t ? { n: w.n + 1, until: w.until } : { n: 1, until: t + 600_000 }); return say({ error: 'Wrong password' }, 401); }
  try {
    if (url.pathname === '/owner/people') return say(env.PEOPLE ? await tell(env.PEOPLE, 'list') : { status: 200, people: [], total: 0 });
    return say(env.USAGE ? await tell(env.USAGE, 'report', Number(url.searchParams.get('days')), url.searchParams.get('city') || '') : { status: 404 });
  } catch { return say({ error: 'The store did not answer. Try again in a minute.' }, 502); }
}

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TrainTrack riders</title>
<style nonce="NONCE">
:root{color-scheme:light;--ground:#f4f5f7;--card:#fff;--ink:#191919;--soft:#5d5d5d;--line:#dfe1e5;--mark:#257de0;--track:#e9ecf1;--act:#1d5fae;--on:#fff}
@media(prefers-color-scheme:dark){:root{color-scheme:dark;--ground:#101113;--card:#191919;--ink:#efefef;--soft:#a5a5a5;--line:#303236;--mark:#338ced;--track:#2a2c30;--act:#8dbdf6;--on:#101113}}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--ground);color:var(--ink);font:16px/1.5 system-ui,sans-serif}main{max-width:1120px;margin:auto;padding:24px 16px 64px;display:grid;grid-template-columns:minmax(0,1fr);gap:20px}
h1{font-size:26px;line-height:1.2;margin:0}h2{font-size:18px;margin:0 0 4px}p{margin:0}.soft{color:var(--soft);font-size:14px}
button,select,input{font:inherit;color:inherit;min-height:44px;border-radius:8px;border:1px solid var(--line);background:var(--card);padding:0 14px}button{font-weight:600;cursor:pointer}button.main{background:var(--act);color:var(--on);border-color:var(--act)}:focus-visible{outline:3px solid var(--mark);outline-offset:2px}
#gate{max-width:380px;margin:12vh auto 0;display:grid;gap:12px}.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.bar label{display:flex;align-items:center;gap:8px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;min-width:0}.tiles b{display:block;font-size:32px;line-height:1.15;font-weight:650}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:12px}
.cols{display:flex;align-items:flex-end;gap:2px;height:150px;margin-top:14px;border-bottom:1px solid var(--line)}.cols>button{flex:1 1 0;min-width:0;min-height:0;height:100%;padding:0;border:0;border-radius:0;background:none;display:flex;align-items:flex-end;justify-content:center}.cols i{display:block;width:100%;max-width:24px;background:var(--mark);border-radius:4px 4px 0 0}.cols>button:hover i,.cols>button:focus-visible i{filter:brightness(1.18)}.ends{display:flex;justify-content:space-between}
.read{min-height:22px;font-size:14px;margin-top:6px}.read b{font-size:15px}
.rows{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:10px}.rows li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;font-size:15px}.rows i{grid-column:1/-1;height:8px;background:var(--track);border-radius:0 4px 4px 0;overflow:hidden}.rows i>span{display:block;height:100%;background:var(--mark);border-radius:0 4px 4px 0}
.wide{overflow-x:auto;margin-top:10px}table{border-collapse:collapse;width:100%;font-size:15px}th,td{text-align:left;padding:9px 12px 9px 0;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:13px;color:var(--soft);font-weight:600}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.busy{opacity:.5}#use{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}#who button{margin-top:14px}#who td{white-space:nowrap}
</style><main>
<form id="gate"><h1>TrainTrack riders</h1><label for="key">Password</label><input id="key" type="password" autocomplete="current-password" required><button class="main">Open</button><p id="no" role="alert"></p></form>
<div id="in" hidden><header class="bar"><h1>TrainTrack riders</h1></header></div>
<section id="use" hidden></section><section id="who" hidden></section></main>
<script nonce="NONCE">
const $=q=>document.querySelector(q),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e},put=(p,...k)=>{p.append(...k.filter(Boolean));return p};
const CITY={mumbai:'Mumbai',delhi:'Delhi NCR',bengaluru:'Bengaluru',other:'Somewhere else'},APP={web:'Website',home:'Home screen app',android:'Android app',ios:'iPhone app'},OFTEN=['1 day','2 to 4 days','5 to 11 days','12 or more days'],KIND={trip:'Route',far:'Outstation',ride:'On board'};
let key='',days=28,city='',names={},turn=0;const num=n=>(n||0).toLocaleString('en-IN'),date=d=>new Date(d*864e5).toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'}),pc=(a,b)=>b?Math.round(a/b*100)+'%':'–';
const ask=async p=>{const r=await fetch('/owner/'+p,{method:'POST',headers:{Authorization:'Bearer '+key}}),j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'It did not load. Try again.');return j};
const place=c=>names[c]||String(c).replace(/^[*@]/,'');
async function learn(){const S='https://oshwetank.github.io/TrainTrack/data/';await Promise.all(['local.json','city/delhi.json','city/bengaluru.json'].map(f=>fetch(S+f).then(r=>r.json()).then(d=>d.st.forEach(s=>{names[s[0]]=s[1];names['@'+s[0]]=s[1]})).catch(()=>{})))}
const card=(t,note)=>put(el('div','card'),el('h2','',t),note&&el('p','soft',note));
const tile=(t,v,note)=>put(el('div','card'),el('span','soft',t),el('b','',v),note&&el('span','soft',note));
function bars(t,note,list){const c=card(t,note),top=Math.max(1,...list.map(x=>x[1])),u=el('ul','rows');list.forEach(([n,v,x])=>{const b=el('i'),s=el('span');s.style.width=v/top*100+'%';put(u,put(el('li'),el('span','',n),el('span','',x||num(v)),put(b,s)))});return put(c,list.length?u:el('p','soft','Nothing yet'))}
function columns(t,note,list,a,z){const c=card(t,note),top=Math.max(1,...list.map(x=>x[1])),g=el('div','cols'),r=el('p','read');const best=list.reduce((m,x)=>x[1]>m[1]?x:m,list[0]||['',0]);const show=x=>{r.replaceChildren(el('b','',num(x[1])),' '+x[0]+(x[2]?', '+x[2]:''))};list.forEach(x=>{const b=el('button'),i=el('i');b.type='button';b.setAttribute('aria-label',x[0]+': '+num(x[1])+(x[2]?', '+x[2]:''));i.style.height=(x[1]?Math.max(2,x[1]/top*100):0)+'%';b.onpointerenter=b.onfocus=b.onclick=()=>show(x);put(g,put(b,i))});if(best&&best[1])show(best);return put(c,g,put(el('div','ends soft'),el('span','',a),el('span','',z)),r)}
function table(t,note,head,rows){const c=card(t,note);if(!rows.length)return put(c,el('p','soft','Nothing yet'));const T=el('table'),h=el('tr');head.forEach(([x,n])=>{const e=el('th',n?'n':'',x);e.scope='col';h.append(e)});const B=el('tbody');rows.forEach(r=>{const k=el('tr');r.forEach((v,i)=>k.append(el('td',head[i][1]?'n':'',v)));B.append(k)});return put(c,put(el('div','wide'),put(T,put(el('thead'),h),B)))}
function pick(label,list,now,go){const l=el('label','',label+' '),s=el('select');list.forEach(([v,n])=>{const o=el('option','',n);o.value=v;o.selected=String(v)===String(now);s.append(o)});s.onchange=()=>go(s.value);l.append(s);return l}
async function draw(){
 const box=$('#use'),my=++turn;box.classList.add('busy');let u;try{u=await ask('use?days='+days+'&city='+city)}catch(e){box.classList.remove('busy');box.replaceChildren(el('p','',e.message));return}if(my!==turn)return;
 box.classList.remove('busy');const by=new Map(u.daily.map(d=>[d.day,d])),all=[];for(let d=u.from;d<u.from+u.days;d++){const x=by.get(d)||{};all.push([date(d),x.opens||0,num(x.fresh)+' new'])}
 const sum=k=>u.daily.reduce((a,d)=>a+(d[k]||0),0),act=u.daily.length?Math.round(sum('opens')/u.daily.length):0,hrs=Array.from({length:24},(_,h)=>[(h%12||12)+(h<12?' am':' pm')+' to '+((h+1)%12||12)+((h+1)%24<12?' am':' pm'),(u.hours.find(x=>x.hour===h)||{}).n||0]),of=OFTEN.map((n,i)=>[n,(u.often.find(x=>x.often===i)||{}).n||0]),s=u.sharing||{};
 box.replaceChildren(
  put(el('div','bar'),pick('Time',[[7,'Last 7 days'],[28,'Last 28 days'],[90,'Last 90 days']],days,v=>{days=+v;draw()}),pick('City',[['','All cities'],['mumbai','Mumbai'],['delhi','Delhi NCR'],['bengaluru','Bengaluru']],city,v=>{city=v;draw()})),
  put(el('div','tiles'),tile('New people',num(sum('fresh')),'first time the app was opened'),tile('People a day',num(act),'on the days it was used'),tile('Share their routes',num(s.people),num(s.looks)+' look-ups'),tile('At the station they asked about',pc(s.here,s.known),'of '+num(s.known)+' look-ups with a location')),
  columns('People each day','Everybody who has not switched counting off',all,date(u.from),date(u.from+u.days-1)),
  table('Routes','Only from people who agreed to share. Most people first',[['Route'],['Kind'],['City'],['People',1],['Look-ups',1],['Days a person',1],['Was at the start',1]],u.routes.map(r=>[place(r.a)+' to '+place(r.b),KIND[r.kind]||r.kind,CITY[r.city],num(r.people),num(r.n),(r.visits/r.people).toFixed(1),pc(r.here,r.known)])),
  put(el('div','two'),bars('How often people come','Days in the last 28, for the people of the latest full day',of),columns('Hours','When routes are looked up',hrs,'12 am','12 am')),
  put(el('div','two'),bars('Nearest station','Where people are when they look',u.stations.slice(0,15).map(x=>[place(x.near),x.people])),bars('Stations opened','People who looked at the trains of one station',u.looked.map(x=>[place(x.a),x.people]))),put(el('div','two'),bars('City chosen','Openings',u.cities.map(x=>[CITY[x.city],x.n])),bars('City they are in','People who share',u.areas.map(x=>[CITY[x.area],x.people])),bars('Opened in','Openings',u.apps.map(x=>[APP[x.app],x.n])),bars('Version','Openings',u.versions.map(x=>[x.v,x.n]))));
}
const cell=v=>{v=String(v??'');if(/^[=+\\-@\\t\\r]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'};
async function people(){const box=$('#who');try{const p=await ask('people'),rows=p.people.map(x=>[x.email,x.phone?x.phone+(x.phone_ok?'':' (not checked)'):'',x.news?'Yes':'No',CITY[x.city]||'',new Date(x.made).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})]);const c=table('Signed in: '+num(p.total),'Write only to people who said yes to news. Their routes are kept apart and cannot be matched to them',[['Email'],['Phone'],['News'],['City'],['Since']],rows);
 if(rows.length){const b=el('button','','Download the list');b.onclick=()=>{const a=el('a');a.href=URL.createObjectURL(new Blob([[['Email','Phone','News','City','Since'],...rows].map(r=>r.map(cell).join(',')).join('\\r\\n')],{type:'text/csv'}));a.download='traintrack-people.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};c.append(b)}box.replaceChildren(c)}catch(e){box.replaceChildren(el('p','',e.message))}}
$('#gate').onsubmit=async e=>{e.preventDefault();key=$('#key').value;$('#no').textContent='';try{await ask('people');$('#gate').hidden=true;$('#key').value='';for(const q of ['#in','#use','#who'])$(q).hidden=false;await learn();draw();people()}catch(x){$('#no').textContent=x.message}};
</script></html>`;
