#!/usr/bin/env python3
"""Builds RailVega's three data files from open datasets.

  data/local.json    stations, lines, every suburban train, metro frequencies
  data/geo.json      track shapes between neighbouring stations
  data/outstation.json  long-distance trains that serve the Mumbai region

Usage: python3 tools/build_data.py <mumbai-data-atlas checkout> <kaggle dir>
<kaggle dir> holds antareepdey/indian-railways (CC0), and - for running days -
rohan26x/indian-express-train-dataset (MIT) and bhavyarajdev/... (Apache 2.0),
each unzipped in a folder named after the dataset.
"""
import csv, json, re, sys, math, heapq, collections, os
csv.field_size_limit(10**9)
ATLAS, KG = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
rd = lambda p: list(csv.DictReader(open(p, encoding='utf-8')))
mins = lambda t: int(t.split(':')[0]) * 60 + int(t.split(':')[1])
def dump(name, obj):
    p = os.path.join(OUT, name)
    json.dump(obj, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(name, os.path.getsize(p) // 1024, 'KB')
def hav(a, b):
    p = math.pi / 180
    x = math.sin((b[0]-a[0])*p/2)**2 + math.cos(a[0]*p)*math.cos(b[0]*p)*math.sin((b[1]-a[1])*p/2)**2
    return 12742 * math.asin(math.sqrt(x))

# ── stations ─────────────────────────────────────────────────────────────
MR = {'SION':'शीव','KJMG':'कांजूर मार्ग','DKRD':'डॉकयार्ड रोड','RRD':'रे रोड','CTGN':'कॉटन ग्रीन','SVE':'शिवडी',
 'VDLR':'वडाळा रोड','GTBN':'गुरू तेग बहादूर नगर','CMBR':'चेंबूर','GV':'गोवंडी','MNKD':'मानखुर्द','VSH':'वाशी','SNCR':'सानपाडा',
 'JNJ':'जुईनगर','NEU':'नेरूळ','SWDK':'सीवूड्स दारावे','KHAG':'खारघर','MANR':'मानसरोवर','KNDS':'खांदेश्वर','AIRL':'ऐरोली',
 'RABE':'रबाळे','KPHN':'कोपरखैरणे','TUH':'तुर्भे','TRGR':'तरघर','BMDR':'बामणडोंगरी','KARP':'खारकोपर','GAVN':'गव्हाण',
 'SEMK':'शेमटीखार','NESA':'न्हावा शेवा','DRGI':'द्रोणागिरी','URAN':'उरण'}
RENAME = {'Chhatrapati Shivaji Maharaj Terminus':'CSMT','Dadar (Western)':'Dadar','Dadar (Central)':'Dadar',
 'Seawoods-Darave-Karave':'Seawoods','Kandivli':'Kandivali','Vadala Road':'Wadala Road'}
osm = json.load(open(f'{ATLAS}/mumbai_suburban/data/raw/osm/mmr_railway_stations_overpass.json'))['elements']
for e in osm:
    t = e.get('tags', {})
    if t.get('ref') and t.get('name:mr'): MR.setdefault(t['ref'], t['name:mr'].replace('\u200d', ''))
MR.update({'DDR':'दादर','DR':'दादर','CSMT':'छत्रपती शिवाजी महाराज टर्मिनस'})
info = {s['station_code']: s for s in rd(f'{ATLAS}/mumbai_suburban/data/processed/mumbai_suburban_stations.csv')}
stations, SI = [], {}
def add_station(code, name, mr, lat, lon):
    if code in SI: return SI[code]
    SI[code] = len(stations); stations.append([code, name, mr or '', round(float(lat), 5), round(float(lon), 5)])
    return SI[code]

branches = collections.OrderedDict()
for r in rd(f'{ATLAS}/mumbai_suburban/data/processed/mumbai_suburban_station_lines.csv'):
    if r['line'].startswith('Vasai'): continue            # MEMU corridor: no open timetable
    branches.setdefault((r['line'], r['corridor_branch']), []).append(r['station_code'])
    n = r['station_name']
    if r['station_code'] == 'DR': n = 'Dadar'
    n = re.sub(r' \((Western|Central)\)$', '', RENAME.get(n, n)).replace(' Junction', '')
    add_station(r['station_code'], n, MR.get(r['station_code']), r['latitude'], r['longitude'])
LINES = [
 dict(id='W', name='Western', mode='rail', color='#c24414'), dict(id='C', name='Central', mode='rail', color='#8f2f86'),
 dict(id='H', name='Harbour', mode='rail', color='#2459c4'), dict(id='T', name='Trans-Harbour', mode='rail', color='#17803f'),
 dict(id='P', name='Port', mode='rail', color='#7a5a2e')]
LID = {'Western':0,'Central':1,'Harbour':2,'Trans-Harbour':3,'Nerul-Uran':4}
for l in LINES: l['br'] = []
for (l, _), codes in branches.items(): LINES[LID[l]]['br'].append([SI[c] for c in codes])

# ── metro (no per-train times are published: first/last train + headway) ─
M = lambda s: [x.split('|') for x in s.strip().split('\n')]
METRO = [
 dict(id='M1', name='Metro 1', full='Blue Line', color='#1976b8', run=21, first=['05:30','05:30'], last=['23:25','23:50'], peak=3.5, off=7, src='Metro One schedule', st=M('''Versova|वर्सोवा|19.13025|72.82138
D N Nagar|डी.एन. नगर|19.12829|72.83019
Azad Nagar|आझाद नगर|19.12691|72.83765
Andheri|अंधेरी|19.12056|72.84884
Western Express Highway|पश्चिम द्रुतगती महामार्ग|19.11586|72.85642
Chakala (J B Nagar)|चकाला|19.11204|72.86762
Airport Road|विमानतळ मार्ग|19.11013|72.87417
Marol Naka|मरोळ नाका|19.10815|72.87949
Saki Naka|साकी नाका|19.10354|72.88796
Asalpha|असल्फा|19.09642|72.89488
Jagruti Nagar|जागृती नगर|19.09258|72.90191
Ghatkopar|घाटकोपर|19.0867|72.90807''')),
 dict(id='M2A', name='Metro 2A', full='Yellow Line', color='#d79a00', run=0, first=['05:50','05:50'], last=['22:35','22:35'], peak=6, off=9, src='MMRDA, April 2026', st=M('''Dahisar East|दहिसर (पूर्व)|19.25173|72.86733
Anand Nagar|आनंद नगर|19.25721|72.86635
Kandarpada|कांदरपाडा|19.25663|72.8505
Mandapeshwar|मंडपेश्वर|19.24959|72.8458
Eksar|एकसर|19.24038|72.84345
Borivali West|बोरिवली (पश्चिम)|19.23139|72.84086
Shimpoli|शिंपोली|19.22283|72.84094
Kandivali West|कांदिवली (पश्चिम)|19.214|72.83731
Dahanukarwadi|डहाणूकरवाडी|19.20623|72.83481
Valnai-Meeth Chowky|वळनई–मीठ चौकी|19.19683|72.83378
Malad West|मालाड (पश्चिम)|19.18529|72.83586
Lower Malad|लोअर मालाड|19.1731|72.83648
Bangur Nagar|बांगूर नगर|19.16247|72.83487
Goregaon West|गोरेगाव (पश्चिम)|19.15302|72.83567
Oshiwara|ओशिवरा|19.14604|72.83395
Lower Oshiwara|लोअर ओशिवरा|19.1407|72.83171
Andheri West|अंधेरी (पश्चिम)|19.12913|72.83143''')),
 dict(id='M7', name='Metro 7 + 9', full='Red Line', color='#d02f3f', run=0, first=['05:50','05:50'], last=['23:00','23:00'], peak=6, off=9, src='MMRDA, April 2026', st=M('''Kashigaon|काशिगाव|19.27767|72.88024
Miragaon|मिरागाव|19.27101|72.8807
Pandurang Wadi|पांडुरंग वाडी|19.25973|72.87249
Dahisar East|दहिसर (पूर्व)|19.25108|72.86745
Ovaripada|ओवरीपाडा|19.24315|72.86414
Rashtriya Udyan|राष्ट्रीय उद्यान|19.23461|72.86314
Devipada|देवीपाडा|19.22404|72.86433
Magathane|मागाठाणे|19.2168|72.8668
Poisar|पोईसर|19.20377|72.86332
Akurli|आकुर्ली|19.19816|72.86049
Kurar|कुरार|19.1873|72.85845
Dindoshi|दिंडोशी|19.17976|72.8583
Aarey|आरे|19.16932|72.85879
Goregaon East|गोरेगाव (पूर्व)|19.15245|72.8566
Jogeshwari East|जोगेश्वरी (पूर्व)|19.14295|72.85519
Mogra|मोगरा|19.12844|72.85546
Gundavali|गुंदवली|19.11451|72.85516''')),
 dict(id='M3', name='Metro 3', full='Aqua Line', color='#007f88', run=0, first=['05:55','05:55'], last=['22:30','22:30'], peak=4.5, off=8, src='Mumbai Metro Times, Nov 2026', st=M('''Aarey JVLR|आरे जेव्हीएलआर|19.13043|72.88435
SEEPZ|सीप्झ|19.126|72.87373
MIDC Andheri|एम.आय.डी.सी. अंधेरी|19.11735|72.8736
Marol Naka|मरोळ नाका|19.1085|72.87858
CSMIA T2|विमानतळ टी२|19.10233|72.87447
Sahar Road|सहार रोड|19.1022|72.86524
CSMIA T1|विमानतळ टी१|19.0939|72.85358
Santacruz|सांताक्रुझ|19.07929|72.84712
Vidyanagari (Bandra Colony)|विद्यानगरी|19.06996|72.84936
BKC|वांद्रे-कुर्ला संकुल|19.06066|72.85468
Dharavi|धारावी|19.04626|72.84974
Shitaladevi Mandir|शितलादेवी मंदिर|19.03846|72.84196
Dadar|दादर|19.02465|72.83993
Siddhivinayak|सिद्धिविनायक|19.01589|72.83092
Worli|वरळी|19.00861|72.81927
Acharya Atre Chowk|आचार्य अत्रे चौक|18.99782|72.81772
Science Centre|विज्ञान केंद्र|18.99089|72.82135
Mahalaxmi|महालक्ष्मी|18.97947|72.8254
Jagannath Shankar Sheth|जगन्नाथ शंकरशेठ|18.96999|72.82118
Grant Road|ग्रँट रोड|18.96322|72.81804
Girgaon|गिरगाव|18.9521|72.82221
Kalbadevi|काळबादेवी|18.94633|72.82719
CSMT|छत्रपती शिवाजी महाराज टर्मिनस|18.94083|72.83186
Hutatma Chowk|हुतात्मा चौक|18.93418|72.8325
Churchgate|चर्चगेट|18.93149|72.82694
Vidhan Bhavan|विधान भवन|18.92478|72.82549
Cuffe Parade|कफ परेड|18.91357|72.82072''')),
 dict(id='M2B', name='Metro 2B', full='Yellow Line', color='#b98500', run=0, first=['06:00','06:00'], last=['22:15','22:15'], peak=9.5, off=10, src='Mumbai Metro Times, Nov 2026', st=M('''Mandale|मंडाळे|19.04959|72.93866
Mankhurd|मानखुर्द|19.04922|72.93123
Deonar|देवनार|19.04483|72.9175
Shivaji Chowk (Chembur)|शिवाजी चौक|19.04794|72.90698
Diamond Garden|डायमंड गार्डन|19.05172|72.90184
Chembur|चेंबूर|19.05413|72.89281''')),
 dict(id='NM1', name='Navi Mumbai Metro', full='Line 1', color='#56771a', run=0, first=['06:00','06:00'], last=['22:00','22:00'], peak=10, off=15, src='Mumbai Metro Times, Nov 2026', st=M('''Belapur Terminal|बेलापूर|19.0206|73.04027
RBI Colony|आरबीआय कॉलनी|19.02298|73.04794
Belpada|बेलपाडा|19.02527|73.05494
Utsav Chowk|उत्सव चौक|19.03258|73.05906
Kendriya Vihar|केंद्रीय विहार|19.03767|73.06408
Kharghar Village|खारघर गाव|19.04311|73.0743
Central Park|सेंट्रल पार्क|19.05361|73.076
Pethpada|पेठपाडा|19.06382|73.07737
Sector 34|सेक्टर ३४|19.07365|73.08181
Panchanand|पंचानंद|19.07454|73.09077
Pendhar|पेंधर|19.07221|73.09784'''))]
for m in METRO:
    pts, idx = [], []
    for i, (n, mrn, la, lo) in enumerate(m['st']):
        idx.append(add_station(f"{m['id']}-{i+1}", n, mrn, la, lo)); pts.append((float(la), float(lo)))
    seg = [hav(a, b) * 1.08 for a, b in zip(pts, pts[1:])]
    # 60 km/h between stops + 45 s per stop, then scaled to the published run time when one exists
    t = [s / 60 * 60 + .75 for s in seg]
    if m['run']: k = m['run'] / sum(t); t = [x * k for x in t]
    LINES.append(dict(id=m['id'], name=m['name'], full=m['full'], mode='metro', color=m['color'], br=[idx], src=m['src'],
        freq=dict(first=[mins(x) for x in m['first']], last=[mins(x) for x in m['last']], peak=m['peak'], off=m['off'], run=[round(x, 2) for x in t])))
    print(m['id'], len(idx), 'stations', round(sum(seg), 1), 'km', round(sum(t)), 'min')

# ── suburban trains ──────────────────────────────────────────────────────
F = dict(AC=1, NOSUN=2, NOHOL=4, NOSAT=8, LADIES=16, CAR15=32, WEEKEND_NONAC=64, SUNGENERAL=128)
trains = []
for reg in ('wr', 'cr'):
    d = f'{ATLAS}/mumbai_suburban_timetable_{reg}/data/processed/'
    notes = collections.defaultdict(set); general = set()
    for n in rd(d + 'service_notes.csv'):
        notes[n['train_id']].add(n['note_type'])
        if 'On Sun General' in n['note_text']: general.add(n['train_id'])
    st = collections.defaultdict(list)
    for s in rd(d + 'stop_times.csv'): st[s['train_id']].append(s)
    for t in rd(d + 'trains.csv'):
        ss = sorted(st[t['train_id']], key=lambda s: int(s['stop_sequence']))
        stops = [[s['station_code'], mins(s['departure_time'] or s['arrival_time'])] for s in ss]
        fl, sd = 0, t['service_days']
        if t['coach_type'].startswith('AC'): fl |= F['AC']
        if 'SUN' in sd: fl |= F['NOSUN']
        if 'HOLIDAY' in sd: fl |= F['NOHOL']
        if 'SAT' in sd: fl |= F['NOSAT']
        if 'Ladies Special' in t['service_type']: fl |= F['LADIES'] | (F['SUNGENERAL'] if t['train_id'] in general else 0)
        if t['coach_count'] == '15' or 'coach_count_15car_crossref' in notes[t['train_id']]: fl |= F['CAR15']
        if 'weekend_coach_substitution' in notes[t['train_id']]: fl |= F['WEEKEND_NONAC']
        line = LID.get((t.get('corridor') or t['line']).replace('Central Main', 'Central').replace('Port Line', 'Nerul-Uran'))
        trains.append(dict(no=t['train_number'], line=line, stops=stops, fl=fl))
byno = collections.defaultdict(list)
for t in trains: byno[t['no']].append(t)
# Two single-cell glitches printed in WR's own PDF: use the midpoint of the neighbouring stops.
for s in byno['90280'][0]['stops']:
    if s[0] == 'MIRA': s[1] = 9 * 60 + 18
s = byno['90534'][0]['stops']; i = [x[0] for x in s].index('PL'); s.insert(i, ['PBHD', 15 * 60 + 7])
# WR changes of 1 Sep 2026 that were published precisely enough to apply.
def pick(o, d, t):
    r = [x for x in trains if x['stops'][0] == [o, mins(t)] and x['stops'][-1][0] == d and x['line'] == 0]
    assert len(r) == 1, (o, d, t, len(r)); return r[0]
for t in ('18:22', '19:05'):
    x = pick('CCG', 'VR', t); x['stops'] = [q for q in x['stops'] if q[0] != 'BVI']
pick('CCG', 'BVI', '17:28')['fl'] |= F['AC']
# "The 6.24 pm Borivali-Churchgate" also became AC, but two trains leave then: noted, not guessed.
# Timetable 79 (1 Sep 2026), from the published list of changes. Withdrawn: these six.
GONE = {'94138': ('BVI','CCG'), '90540': ('BVI','CCG'), '94137': ('CCG','BVI'), '90359': ('CCG','MMCT'), '90483': ('CCG','BVI'), '90911': ('CCG','MMCT')}
for no, ends in GONE.items():
    r = [x for x in trains if x['no'] == no]; assert len(r) == 1 and (r[0]['stops'][0][0], r[0]['stops'][-1][0]) == ends, no
    trains.remove(r[0])
def like(o, d, t, took, no, fl=0):
    """A new train of which only the start, the end and both times were published. The stops between follow the
    all-stations train on the same stretch whose running time is closest; the times are stretched to fit."""
    r = [x for x in trains if x['line'] == 0 and x['stops'][0][0] == o and x['stops'][-1][0] == d]
    n = max(len(x['stops']) for x in r); r = [x for x in r if len(x['stops']) == n]
    x = min(r, key=lambda x: (abs((x['stops'][-1][1] - x['stops'][0][1]) % 1440 - took), abs(x['stops'][0][1] - mins(t)))); a, z = x['stops'][0][1], (x['stops'][-1][1] - x['stops'][0][1]) % 1440
    assert abs(z - took) <= 5, (no, z, took); trains.append(dict(no=no, line=0, fl=fl, stops=[[c, (mins(t) + round((m - a) % 1440 * took / z)) % 1440] for c, m in x['stops']]))
# Numbers were published for two of the six (they are on the station boards); the others carry their start time.
like('BYR','VR','07:46',26,'W0746'); like('BA','CCG','11:58',32,'W1158'); like('BVI','BYR','22:14',16,'90929'); like('BVI','VR','22:51',42,'90943'); like('VR','BVI','23:51',35,'W2351'); like('BVI','BYR','00:28',18,'W0028')
# 90943 was a Churchgate to Borivali train until then; that train runs on under a number we do not know.
[x for x in trains if x['no'] == '90943' and x['stops'][0][0] == 'CCG'][0]['no'] = 'W2142'
# The 8:23 Virar to Dadar goes on to Churchgate (9:48). Trains that take 19 minutes from Dadar all make the same stops.
x = pick('VR', 'DDR', '08:23'); y = next(t for t in trains if t['stops'][-1][0] == 'CCG' and [m for c, m in t['stops'] if c == 'DDR'] and 540 < dict(t['stops'])['DDR'] < 600 and dict(t['stops'])['CCG'] - dict(t['stops'])['DDR'] == 19)
at = dict(y['stops'])['DDR']; end = x['stops'][-1][1]; x['stops'] += [[c, end + m - at] for c, m in y['stops'] if m > at]; assert x['stops'][-1] == ['CCG', mins('09:48')]
# The 10:24 Churchgate to Borivali slow AC now ends at Goregaon.
x = [t for t in trains if t['no'] == '94029'][0]; assert x['stops'][0] == ['CCG', mins('10:24')]
x['stops'] = x['stops'][:[c for c, _ in x['stops']].index('GMN') + 1]

adj = collections.defaultdict(set)
for l in LINES[:5]:
    for b in l['br']:
        for a, c in zip(b, b[1:]): adj[a].add(c); adj[c].add(a)
def path(a, b, line):
    """Stations passed between two stops: stay on one branch (own line first), else shortest hop count."""
    for l in [LINES[line]] + LINES[:5]:
        best = None
        for br in l['br']:
            if a in br and b in br:
                i, j = br.index(a), br.index(b); p = br[i:j+1] if i < j else br[j:i+1][::-1]
                if best is None or len(p) < len(best): best = p
        if best: return best
    q, prev = collections.deque([a]), {a: None}
    while q:
        u = q.popleft()
        if u == b: break
        for v in adj[u]:
            if v not in prev: prev[v] = u; q.append(v)
    p = [b]
    while p[-1] != a: p.append(prev[p[-1]])
    return p[::-1]
pats, PI, profs, FI, rows = [], {}, [], {}, []
warn = 0
for t in trains:
    seq = [SI[c] for c, _ in t['stops']]; full = [seq[0]]
    for a, b in zip(seq, seq[1:]):
        full += [~x for x in path(a, b, t['line'])[1:-1]] + [b]     # ~index = passes without stopping
    tm = [m for _, m in t['stops']]; dl = [(b - a) % 1440 for a, b in zip(tm, tm[1:])]
    if max(dl) > 45 or 0 in dl: warn += 1
    k = (t['line'], *full); p = PI.setdefault(k, len(pats))
    if p == len(pats): pats.append([t['line'], full])
    f = FI.setdefault(tuple(dl), len(profs))
    if f == len(profs): profs.append(dl)
    rows.append([int(t['no']) if t['no'].isdigit() else t['no'], p, tm[0], f, t['fl']])
rows.sort(key=lambda r: r[2])
print(len(rows), 'trains', len(pats), 'patterns', len(profs), 'profiles', 'odd gaps', warn)

# ── places to change ─────────────────────────────────────────────────────
WALK = [('DDR','DR',5),('PBHD','PR',6)]
# Direct subways / skywalks (mumbai_transit_interchanges); everything else is distance at a crowd's pace + 3 min.
KNOWN = {('CCG','M3-25'):5, ('CSMT','M3-23'):6, ('ADH','M1-4'):5, ('GC','M1-12'):4}
SKIP = {('CCG','M3-24'), ('GTR','M3-21'), ('MMCT','M3-20'), ('M2A-2','M7-3'), ('M2A-2','M7-4')}
for a in stations:
    for b in stations:
        if a[0] >= b[0] or ('-' not in a[0] and '-' not in b[0]) or a[0].split('-')[0] == b[0].split('-')[0]: continue
        km = hav(a[3:5], b[3:5])
        if (a[0], b[0]) in SKIP or (b[0], a[0]) in SKIP: continue
        if (a[0], b[0]) in KNOWN: WALK.append((a[0], b[0], KNOWN[a[0], b[0]])); continue
        if km < .75: WALK.append((a[0], b[0], max(4, round(km * 1000 * 1.25 / 75 + 3))))
print('changes', [(stations[SI[a]][1] + ' ' + a, b, w) for a, b, w in WALK])
dump('local.json', dict(v='2026-12', built='2026-12-25', flags=F, st=stations, lines=LINES, pat=pats, prof=profs, tr=rows,
     walk=[[SI[a], SI[b], w] for a, b, w in WALK], notes={'90758': 'Western Railway made one of the two 6:24 pm Borivali to Churchgate trains AC from 1 September 2026. The notice does not say which one.',
     '90760': 'Western Railway made one of the two 6:24 pm Borivali to Churchgate trains AC from 1 September 2026. The notice does not say which one.', **{no: 'New since 1 September 2026. Only its first and last times were published. The times between are worked out from similar trains.' for no in ('W0746','W1158','90929','90943','W2351','W0028')}, '92046': 'Since 1 September 2026 this train goes on from Dadar to Churchgate. Its stops after Dadar follow other fast trains.', '91491': 'The timetable lists no stops between Goregaon and Borivali for this train.'}))

# ── track shapes ─────────────────────────────────────────────────────────
g = json.load(open(f'{ATLAS}/mumbai_suburban/data/raw/osm/mmr_rail_and_coastline_geom.json'))['elements']
G = collections.defaultdict(dict)
rn = lambda p: (round(p['lat'], 5), round(p['lon'], 5))
for e in g:
    pts = [rn(p) for p in e['geometry']]
    if e['tags'].get('railway') == 'rail':
        for a, b in zip(pts, pts[1:]):
            w = hav(a, b); G[a][b] = w; G[b][a] = w
grid = collections.defaultdict(list)
for n in G: grid[(int(n[0]*50), int(n[1]*50))].append(n)
def near(p, r=.35):
    c = (int(p[0]*50), int(p[1]*50)); o = []
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for n in grid[(c[0]+i, c[1]+j)]:
                d = hav(p, n)
                if d < r: o.append((d, n))
    return sorted(o)[:40]
def route(a, b):
    A, B = near(a), {n: d for d, n in near(b)}
    lim = hav(a, b) * 1.6 + 1.5; h = []; best = {}
    for d, n in A: heapq.heappush(h, (d * 3, n, None))
    prev = {}
    while h:
        d, u, p = heapq.heappop(h)
        if u in prev: continue
        prev[u] = p
        if u in B:
            r = [u]
            while prev[r[-1]] is not None: r.append(prev[r[-1]])
            return r[::-1]
        if d > lim: return None
        for v, w in G[u].items():
            if v not in prev: heapq.heappush(h, (d + w, v, u))
def simplify(p, tol):
    if len(p) < 3: return p
    k = math.cos(p[0][0] * math.pi / 180); a, b = p[0], p[-1]; dx, dy = (b[1]-a[1])*k, b[0]-a[0]; L = math.hypot(dx, dy); mx, mi = 0, 0
    for i in range(1, len(p)-1):
        q = p[i]; ex, ey = (q[1]-a[1])*k, q[0]-a[0]
        d = abs(dx*ey - dy*ex)/L if L else math.hypot(ex, ey)
        if d > mx: mx, mi = d, i
    return simplify(p[:mi+1], tol)[:-1] + simplify(p[mi:], tol) if mx > tol else [a, b]
enc = lambda p: [x for q in [(round(a*1e4), round(b*1e4)) for a, b in p] for x in q]
def delta(p):
    f = enc(p); return f[:2] + [f[i] - f[i-2] for i in range(2, len(f))]
seg, miss = {}, []
for l in LINES:
    for b in l['br']:
        for a, c in zip(b, b[1:]):
            a, c = min(a, c), max(a, c); k = f'{a},{c}'
            if k in seg: continue
            pa, pc = tuple(stations[a][3:5]), tuple(stations[c][3:5])
            r = route(pa, pc) if l['mode'] == 'rail' else None
            if r is None and l['mode'] == 'rail': miss.append((stations[a][0], stations[c][0]))
            full = [pa] + (r[1:-1] if r else []) + [pc]
            km = sum(hav(x, y) for x, y in zip(full, full[1:])) if r else hav(pa, pc) * 1.06
            seg[k] = [round(km, 2)] + delta(simplify(full, .00025))
print('segments', len(seg), 'straight', miss)
dump('geo.json', dict(seg=seg))

# ── long-distance trains ─────────────────────────────────────────────────
A = rd(f'{KG}/indian-railways/IRCTC_cleaned.csv'); days = {}
for r in rd(f'{KG}/indian-railways-schedule-prices-availability-data/schedules.csv'):
    days[r['trainNumber']] = sum((r[f'trainRunsOn{d}'] == 'Y') << i for i, d in enumerate(('Sun','Mon','Tue','Wed','Thu','Fri','Sat')))
for f in ('SF', 'EXP', 'PASS'):
    for t in json.load(open(f'{KG}/indian-express-train-dataset/{f}-TRAINS.json')):
        days[t['trainNumber']] = sum(bool(t['runningDays'][d]) << i for i, d in enumerate(('SUN','MON','TUE','WED','THU','FRI','SAT')))
HUB = {'C Shivaji Maharaj T':'CSMT','Mumbai Cst':'CSMT','Dadar':'DR','Dadar Wr':'DDR','Lokmanyatilak':'LTT','Mumbai Central':'MMCT','Bandra Terminus':'BDTS',
 'Borivali':'BVI','Andheri':'ADH','Thane':'TNA','Kalyan Jn':'KYN','Panvel':'PNVL','Vasai Road':'BSR','Virar':'VR','Palghar':'PLG','Boisar':'BOR','Dahanu Road':'DRD',
 'Karjat':'KJT','Kasara':'KSRA','Diva Jn':'DIVA','Badlapur':'BUD','Dombivli':'DI'}
NICE = {'CSMT':'Mumbai CSMT','LTT':'Lokmanya Tilak Terminus','BDTS':'Bandra Terminus','MMCT':'Mumbai Central','DR':'Dadar (Central)','DDR':'Dadar (Western)'}
NAMES = {'Prayagrajcheoki':'Prayagraj Chheoki','Prayagrajrambag':'Prayagraj Rambag','Prayagrajsangam':'Prayagraj Sangam','Hanumangarhtown':'Hanumangarh Town','Krishnarajapurm':'Krishnarajapuram','Tiruchchirapalli Fort':'Tiruchchirappalli Fort','C Sahumaharaj T Kolhapur':'Kolhapur','Ksr Bengaluru':'Bengaluru','H Sahib Nanded':'Nanded','C Sambhajinagar':'Chhatrapati Sambhajinagar','Lonavla':'Lonavala','Nasik Road':'Nashik Road'}
clean = lambda n: (lambda x: NAMES.get(x, x))(re.sub(r'\s*\([^)]*$', '', re.sub(r'^(PQ|RL) ', '', n.strip())))
names, NI, ld, unk = [], {}, [], 0
def nid(n):
    code = HUB.get(n, ''); n = NICE.get(code, n)
    if n not in NI: NI[n] = len(names); names.append([n, code])
    return NI[n]
FIX = {'Vandebharat':'Vande Bharat','Vande Bharat Exp':'Vande Bharat','Exp':'Express','Sf':'SF','Spl':'Special'}
CITY = dict(NDLS='New Delhi', ADI='Ahmedabad', NZM='Nizamuddin', PNVL='Panvel', BKN='Bikaner', SNSI='Shirdi', NED='Nanded', MAS='Chennai',
 SGNR='Sri Ganganagar', TPJ='Tiruchchirappalli', HSR='Hisar', MHV='Mahuva', APDJ='Alipurduar', GWL='Gwalior', JHS='Jhansi', BME='Barmer', DHN='Dhanbad',
 BGKT='Jodhpur', CPR='Chhapra', MAO='Goa', BSB='Varanasi', JP='Jaipur', PUNE='Pune', BHUJ='Bhuj', NGP='Nagpur', BPL='Bhopal', INDB='Indore', HWH='Howrah',
 GKP='Gorakhpur', LTT='LTT', DDR='Dadar', DR='Dadar', BDTS='Bandra', MMCT='Mumbai', RANI='Rani', SUR='Solapur', LKO='Lucknow', PRYJ='Prayagraj', PNBE='Patna',
 BRC='Vadodara', ST='Surat', UDZ='Udaipur', SBC='Bengaluru', SMVB='Bengaluru', SMVT='Bengaluru', ERS='Ernakulam', TVC='Thiruvananthapuram', HW='Haridwar', CDG='Chandigarh', ASR='Amritsar', SVDK='Katra', KOP='Kolhapur', AMI='Amravati', JBP='Jabalpur', REWA='Rewa', NCJ='Nagercoil', MAQ='Mangaluru', MAJN='Mangaluru', VSG='Vasco', SC='Secunderabad', HYB='Hyderabad', KCG='Kacheguda', VSKP='Visakhapatnam', BBS='Bhubaneswar', PURI='Puri', RNC='Ranchi', JAT='Jammu', GIMB='Gandhidham', BVC='Bhavnagar', VRL='Veraval', JAM='Jamnagar', OKHA='Okha', HAPA='Hapa', AII='Ajmer', JU='Jodhpur', JSM='Jaisalmer', CBE='Coimbatore', MDU='Madurai', TEN='Tirunelveli')
SHORT = {'Mumbai CSMT':'CSMT','Lokmanya Tilak Terminus':'LTT','Bandra Terminus':'Bandra','Dadar (Central)':'Dadar','Dadar (Western)':'Dadar'}
WORDS = 'YUVA RATH GAYA MARU GODA LINK'.split()
def title(s):
    s = re.sub(r'\s+', ' ', re.sub(r'\bTrain$', '', s.strip())).strip()
    s = ' '.join(w if len(w) <= 4 and w.isupper() and w not in ('EXP','MAIL','RAJ','EX','GOA') else w.capitalize() for w in s.split(' '))
    s = re.sub(r'\b(Exp|Ex|Expres)\b', 'Express', s)
    s = re.sub(r'\bRaj\b', 'Rajdhani', re.sub(r'Vandebharath?', 'Vande Bharat', s)).replace('Sfast', 'SF Express')
    s = ' '.join(CITY.get(w, w) for w in s.split(' ')).replace('Amritbharat', 'Amrit Bharat').replace('-roha', '-Roha')
    s = ' '.join(w.capitalize() if w in WORDS else w for w in s.split(' ')).replace('Janshtabdi', 'Jan Shatabdi').replace('Golden Temple M','Golden Temple Mail').replace('Garibrath', 'Garib Rath').replace('Humsfar', 'Humsafar')
    return re.sub(r'\b(\w+) \1\b', r'\1', s)
for r in A:
    ss = []
    for x in r['intermediate_stops'].split('|'):
        m = re.match(r'\s*(.*?) \(arr=(.*?),dep=(.*?)\)', x)
        if m: ss.append((clean(m[1]), m[2], m[3]))
    if len(ss) < 2 or not any(n in HUB and HUB[n] not in ('KJT','KSRA','DIVA','PLG','BOR','DRD','VR') for n, _, _ in ss): continue
    if len({HUB.get(n, n) for n, _, _ in ss}) < 2 or all(n in HUB for n, _, _ in ss): continue
    out, prev, ok = [], None, True
    for n, a, d in ss:
        try: a = None if a == 'First' else mins(a); d = None if d == 'Last' else mins(d)
        except ValueError: ok = False; break
        a = d if a is None else a; d = a if d is None else d
        if a is None: ok = False; break
        if prev is None: base = a; prev = a; ga = 0
        else: ga = (a - prev) % 1440; prev = a
        h = (d - a) % 1440; prev = d
        out += [nid(n), ga, h if h < 240 else 0]
    if not ok: continue
    no = r['train_no'].zfill(5); dy = days.get(no, 0)
    if not dy: unk += 1
    nm = title(r['train_name']); ends = [names[out[0]][0], names[out[-3]][0]]; ends = [SHORT.get(e, e.replace(' Jn', '').replace(' Terminus', '')) for e in ends]
    if re.search(r'MEMU|PASS|DEMU', nm): nm = f'{ends[0]} to {ends[1]} ' + ('MEMU' if 'MEMU' in nm else 'passenger')
    elif any(w.isupper() and len(w) > 1 and w not in ('SF', 'LTT', 'CSMT', 'AC') for w in nm.split()) or '-' in nm: nm = f'{ends[0]} to {ends[1]} Express'
    ld.append([no, nm, dy, base, out])
# Station codes, as printed on tickets: the same train in the other two sources, matched by name or by departure time.
plain = lambda n: re.sub(r'[^a-z]', '', re.sub(r'\b(jn|junction|terminus|t|road|rd)\b', '', n.lower()))
other = collections.defaultdict(list)
for r in rd(f'{KG}/indian-railways-schedule-prices-availability-data/schedules.csv'):
    for x in re.finditer(r"'stationCode': '(\w+)', 'stationName': ['\"](.*?)['\"], 'arrivalTime': '(.*?)', 'departureTime': '(.*?)'", r['stationList']): other[r['trainNumber']].append((x[1], plain(x[2]), x[4] if ':' in x[4] else x[3]))
for f in ('SF', 'EXP', 'PASS'):
    for t in json.load(open(f'{KG}/indian-express-train-dataset/{f}-TRAINS.json')):
        for x in t['trainRoute']:
            n, _, c = x['stationName'].rpartition(' - '); other[t['trainNumber']].append((c.strip(), plain(n), x['departs'] if ':' in x['departs'] else x['arrives']))
votes = collections.defaultdict(collections.Counter)
for no, _, _, base, f in ld:
    t = base
    for i in range(0, len(f), 3):
        t += f[i+1] + f[i+2]; mine = plain(names[f[i]][0])
        for c, n, at in other[no]:
            same = len(mine) > 2 and (n.startswith(mine[:6]) or mine.startswith(n[:6] or '?'))
            if same: votes[f[i]][c] += 3
            elif ':' in at and mins(at[:5]) == t % 1440: votes[f[i]][c] += 1
used = set()
for i, v in sorted(votes.items(), key=lambda x: -x[1].most_common(1)[0][1]):
    c, n = v.most_common(1)[0]
    if n >= 3 and c not in used and not names[i][1]: names[i].append(c); used.add(c)
print('station codes', len(used), 'of', len(names), [names[i] for i in range(0, 60, 7)])
print('long-distance', len(ld), 'names', len(names), 'days unknown', unk)
dump('outstation.json', dict(v='2026-04', names=names, tr=ld))
