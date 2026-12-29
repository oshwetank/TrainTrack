#!/usr/bin/env python3
"""Metro networks of other cities, in the shape of data/local.json: data/city/<id>.json, loaded when that city is chosen.
Usage: python3 -I tools/build_cities.py <dmrc-open-data folder> <bengaluru folder> <OpenStreetMap stations of Delhi, json> [repo]"""
import collections, csv, difflib, json, math, os, re, statistics, sys
DM, BL, OSM = sys.argv[1:4]; ROOT = sys.argv[4] if len(sys.argv) > 4 else '.'
rd = lambda f: list(csv.DictReader(open(f, encoding='utf-8-sig')))
km = lambda a, b: 6371 * 2 * math.asin(math.sqrt(math.sin(math.radians(b[0] - a[0]) / 2) ** 2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2))
def write(cid, d, order):
    st, seg = d['st'], {}
    for l in d['lines']:
        for b in l['br']:
            for a, c in zip(b, b[1:]):
                x, y = sorted((a, c)); e = lambda v: round(v * 1e4); A, C = st[x], st[y]
                seg[f'{x},{y}'] = [round(km(A[3:5], C[3:5]) * 1.08, 2), e(A[3]), e(A[4]), e(C[3]) - e(A[3]), e(C[4]) - e(A[4])]
    d.update(pat=[], prof=[], tr=[], notes={}, seg=seg); f = f'{ROOT}/data/city/{cid}.json'
    json.dump(d, open(f, 'w'), ensure_ascii=False, separators=(',', ':')); print(cid, len(st), 'stations', len(d['lines']), 'lines', os.path.getsize(f), 'bytes')

# ── Delhi, Noida, Gurugram, Faridabad, Ghaziabad ──
S = {s['stop_id']: s for s in rd(f'{DM}/stops.csv')}; O = [e for e in json.load(open(OSM))['elements'] if 'name' in e['tags']]
FIX = {'Pitampura':'Madhuban Chowk','Phase-I':'DLF Phase 1','Mansrover park':'Mansarovar Park','Seelam Pur':'Seelampur','Netaji Subash Place':'Netaji Subhash Place','Huda City Centre':'Millennium City Centre Gurugram','Barakhamba':'Barakhamba Road','Subash Nagar':'Subhash Nagar','Janak Puri East':'Janakpuri East','Janak Puri West':'Janakpuri West','Jorbagh':'Jor Bagh','Badkal Mor':'Badkhal Mor','Tughlakabad Station':'Tughlakabad','Sector-28':'Sector 28','Phase 2':'DLF Phase 2','Phase 3':'DLF Phase 3','Depot Station':'Greater Noida Depot','Golf Course':'Noida Golf Course','Mayur Vihar Pocket 1':'Shree Ram Mandir Mayur Vihar','Trilokpuri Sanjay Lake':'Trilokpuri - Sanjay Lake','Major Mohit Sharma Rajender Nagar':'Major Mohit Sharma Rajendra Nagar','Terminal 1- IGI Airport':'Terminal 1 IGI Airport','Sadar Bazar Contonment':'Sadar Bazar Cantonment','Dabri Mor - Janakpuri South':'Dabri Mor - Janakpuri South','Mundka Industrial Area (M.I.A)':'Mundka Industrial Area','Ghevra Metro station':'Ghevra','IIT':'IIT Delhi','Mayur Vihar Ext':'Mayur Vihar Extension','Jawahar Lal Nehru Stadium':'Jawaharlal Nehru Stadium','Udyog Bhawan':'Seva Teerth','Haiderpur Badli Mor':'Haiderpur Badli Mor','Shaheed Sthal (New Bus Adda)':'Shaheed Sthal (New Bus Adda)','Noida Sec -18':'Noida Sector 18','Noida Sec -16':'Noida Sector 16','Noida Sec -15':'Noida Sector 15','Dwarka Sector - 21':'Dwarka Sector 21','Samaypur Badli':'Samaypur Badli'}
def nm(n):
    n = re.sub(r'\s*\(Rapid Metro\)', '', n).strip(); n = FIX.get(n, n); n = re.sub(r'\bSec-', 'Sector ', n); return re.sub(r'Sector - ', 'Sector ', n)
key = lambda n: re.sub(r'[^a-z0-9]', '', re.sub(r'\(.*?line\)|metro station', '', n.lower()))
ALSO = {'Major Mohit Sharma Rajendra Nagar':'Rajendra Nagar','DLF Phase 3':'Phase 3 Station','Shree Ram Mandir Mayur Vihar':'Mayur Vihar Pocket 1','Trilokpuri - Sanjay Lake':'Trilokpuri Sanjay Lake','Greater Noida Depot':'Depot Station','Guru Tegh Bahadur Nagar':'GTB Nagar','Major Mohit Sharma Rajender Nagar':'Rajendra Nagar','Shaheed Sthal (New Bus Adda)':'Shaheed Sthal','Dwarka':'Dwarka - Kakrola (Blue Line)','RK Ashram Marg':'Ramakrishna Ashram Marg','Golf Course':'Noida Golf Course','Maharaja Surajmal Stadium':'Surajmal Stadium','Phase 1':'DLF Phase 1','Phase 2':'DLF Phase 2','Phase 3':'Phase 3 Station','Moulsari Avenue':'Moulsari Avenue Station'}
def osm(n, at):
    best = (0, None); n = ALSO.get(n, n); num = re.findall(r'\d+', n)
    for e in O:
        d = km(at, (e['lat'], e['lon'])); r = difflib.SequenceMatcher(None, key(n), key(e['tags'].get('name:en') or e['tags']['name'])).ratio()
        if d < 5 and r > .82 and num == re.findall(r'\d+', e['tags']['name']) and r - d * .02 > best[0]: best = (r - d * .02, e)
    return best[1]
st, idx, moved = [], {}, []
def station(sid):
    if sid in idx: return idx[sid]
    s = S[sid]; n = nm(s['stop_name']); at = (float(s['stop_lat']), float(s['stop_lon'])); e = osm(n, at)
    if e:
        d = km(at, (e['lat'], e['lon'])); at = (e['lat'], e['lon'])
        if d > .5: moved.append((n, round(d, 1)))
    else: print('  not in OpenStreetMap:', n)
    idx[sid] = len(st); st.append([f'DL-{sid}', n, e['tags'].get('name:hi', '') if e else '', round(at[0], 5), round(at[1], 5)]); return idx[sid]
R = {r['route_id']: r['route_long_name'] for r in rd(f'{DM}/routes.csv')}; T = {t['trip_id']: t for t in rd(f'{DM}/trips.csv')}
sec = lambda x: sum(int(a) * b for a, b in zip(x.split(':'), (3600, 60, 1))); trips = collections.defaultdict(list)
for r in rd(f'{DM}/stop_times.csv'):
    if T[r['trip_id']]['service_id'] == 'weekday': trips[r['trip_id']].append((int(r['stop_sequence']), r['stop_id'], sec(r['arrival_time']), sec(r['departure_time'])))
runs = collections.defaultdict(list)
for t, L in trips.items(): L.sort(); runs[tuple(x[1] for x in L)].append(L)
def pattern(route):                                                        # the stops of a route, by its long name
    t = next(t for t in T if R[T[t]['route_id']].strip() == route and T[t]['service_id'] == 'weekday' and t in trips); return tuple(x[1] for x in trips[t])
def gap(L, a, b): D = sorted(x[0][3] / 60 for x in L if a <= x[0][3] / 60 <= b); return (D[-1] - D[0]) / (len(D) - 1) if len(D) > 2 else None
half = lambda v: math.ceil(v * 2 - .2) / 2
def line(i, name, color, routes, full='', **more):
    """`routes`: one or two routes, end to end, that make up the line."""
    P = [pattern(r) for r in routes]; stops = list(P[0])
    for p in P[1:]: assert p[0] == stops[-1], (name, p[0], stops[-1]); stops += p[1:]
    run = []
    for p in P:
        for k in range(len(p) - 1): run.append(round(statistics.median(L[k + 1][3] - L[k][3] for L in runs[p]) / 60, 2))
    run[-1] = round(run[-1] - .3, 2); rev = tuple(reversed(stops)); fw = runs[P[0]]; bw = runs.get(tuple(reversed(P[-1]))) or fw; D = lambda L: [x[0][3] / 60 for x in L]
    early = lambda q: min((x[0][3] / 60 for p, L in runs.items() if p[0] == q[0] and len(set(p) & set(q)) > 2 for x in L), default=min(D(fw)))      # short runs start from the same end, too
    peak = max(gap(runs[p], 510, 630) or 0 for p in P); off = max(gap(runs[p], 780, 960) or 0 for p in P)
    f = dict(first=[round(early(P[0])), round(early(rev))], last=[round(max(D(fw))), round(max(D(bw)))], peak=half(peak), off=half(off), run=run)
    return dict(id=i, name=name, full=full, mode='metro', color=color, br=[[station(s) for s in stops]], freq=f, **more)
def departures(l, routes, back):
    """Every train of the source's working day: [first stop, last stop, start time, minutes to the next start, ...] for each direction."""
    b = [st[i][0][3:] for i in l['br'][0]]; out = []
    for order, want in ((b, routes), (b[::-1], back)):
        P = collections.defaultdict(set)
        for q, L in runs.items():
            t = next((k for k in T if k in trips and tuple(x[1] for x in trips[k]) == q)); name = R[T[t]['route_id']].strip()
            if name not in want: continue
            i, j = order.index(q[0]), order.index(q[-1]); assert i < j, (name, q[0], q[-1])
            if want[name] is not None: i = order.index(want[name])                       # the source starts these too far down the line
            for x in L: P[i, j].add(round(x[0][3] / 60 - (0 if want[name] is None else sum((l['freq']['run'] if order is b else l['freq']['run'][::-1])[i:order.index(q[0])]))))
        D = []
        for (i, j), S in sorted(P.items()): S = sorted(S); D.append([i, j, S[0]] + [y - x for x, y in zip(S, S[1:])])
        out.append(D)
    whole = [next((d for d in D if d[:2] == [0, len(b) - 1]), None) for D in out]; many = [len(d or ()) for d in whole]
    for q in (0, 1):                                                       # the source has the trains one way all day but few of them coming back: they do come back
        if many[q] < many[1 - q] * .6: out[q] = [d for d in out[q] if d is not whole[q]] + [list(whole[1 - q])]
    l['freq']['trips'] = out; F = l['freq']; F['first'] = [min(d[2] for d in D) for D in out]; F['last'] = [max((sum(d[2:]) for d in D if d[1] == len(b) - 1), default=0) for D in out]
def by_distance(l, drop=()):                                               # the source's times for this line cannot be right
    b = l['br'][0] = [x for k, x in enumerate(l['br'][0]) if x not in drop]; l['freq']['run'] = [mins(x, y) for x, y in zip(b, b[1:])]
mins = lambda a, b: round(km(st[a][3:5], st[b][3:5]) * 1.08 / 42 * 60 + .75, 2)
AS_OF = 'Times are from an early 2024 timetable.'
L = [line('RD', 'Red Line', '#d6232c', ['RED_Rithala to Shaheed Sthal (New Bus Adda)']), line('YL', 'Yellow Line', '#8a6200', ['YELLOW_Samaypur Badli to Huda City Centre']),
 line('BN', 'Blue Line', '#1b62b5', ['BLUE_Dwarka Sector - 21 to Noida Electronic City'], full='Dwarka to Noida'), line('BV', 'Blue Line to Vaishali', '#1b62b5', ['BLUE_Dwarka Sector - 21 to Vaishali']),
 line('GI', 'Green Line', '#27783a', ['GREEN_Inderlok to Brigadier Hoshiyar Singh'], full='Inderlok to Bahadurgarh'), line('GK', 'Green Line to Kirti Nagar', '#27783a', ['GREEN_Kirti Nagar to Brigadier Hoshiyar Singh']),
 line('VT', 'Violet Line', '#6b4696', ['VIOLET_Kashmere Gate to Raja Nahar Singh']), line('PK', 'Pink Line', '#b03a76', ['PINK_Majlis Park to Shiv Vihar']), line('MG', 'Magenta Line', '#9c1f63', ['MAGENTA_Janak Puri West to Botanical Garden']),
 line('GY', 'Grey Line', '#6d747c', ['GRAY_Dwarka to Dhansa Bus Stand']), line('AX', 'Airport Express', '#b3460a', ['ORANGE/AIRPORT_New Delhi to Dwarka Sector - 21'], own=1),
 line('AQ', 'Aqua Line', '#0f7f8c', ['AQUA_Noida Sector 51 to Noida Sector 142', 'AQUA_Noida Sector 142 to Depot Station'], full='Noida to Greater Noida', own=1), line('RM', 'Rapid Metro', '#3b6f9e', ['RAPID_Sector 55-56 (Rapid Metro) to Phase 3 (Rapid Metro)'], full='Gurugram', own=1)]
for l in L: l['tip'] = AS_OF
rm = L[-1]; ys = L[1]['br'][0]; by_distance(rm, [x for x in rm['br'][0] if x in ys]); rm['tip'] += ' Running times are estimates.'
line_of = {l['id']: l for l in L}; code = lambda n: next(k for k, v in S.items() if nm(v['stop_name']) == n)
YES = lambda *n: {x: None for x in n}; both = lambda p, a, b: (YES(f'{p}_{a} to {b}'), YES(f'{p}_{b} to {a}'))
departures(line_of['RD'], YES('RED_Rithala to Shaheed Sthal (New Bus Adda)', 'RED_Rithala to Dilshad Garden'), {'RED_Dilshad Garden  to Rithala': code('Shaheed Sthal (New Bus Adda)')})
departures(line_of['YL'], YES('YELLOW_Samaypur Badli to Huda City Centre', 'YELLOW_Qutab Minar  to Huda City Centre', 'YELLOW_Vishwavidyalaya to Qutab Minar'), YES('YELLOW_Huda City Centre to Samaypur Badli', 'YELLOW_Huda City Centre to Qutab Minar', 'YELLOW_Qutab Minar to Vishwavidyalaya'))
for i, p, a, b in (('BN', 'BLUE', 'Dwarka Sector - 21', 'Noida Electronic City'), ('BV', 'BLUE', 'Dwarka Sector - 21', 'Vaishali'), ('GI', 'GREEN', 'Inderlok', 'Brigadier Hoshiyar Singh'), ('GK', 'GREEN', 'Kirti Nagar', 'Brigadier Hoshiyar Singh'), ('MG', 'MAGENTA', 'Janak Puri West', 'Botanical Garden'), ('GY', 'GRAY', 'Dwarka', 'Dhansa Bus Stand'), ('AX', 'ORANGE/AIRPORT', 'New Delhi', 'Dwarka Sector - 21')): departures(line_of[i], *both(p, a, b))
departures(line_of['VT'], YES('VIOLET_Kashmere Gate to Raja Nahar Singh', 'VIOLET_Kashmere Gate to Badarpur Border'), YES('VIOLET_Raja Nahar Singh to Kashmere Gate', 'VIOLET_Badarpur Border to Kashmere Gate'))
departures(line_of['AQ'], YES('AQUA_Noida Sector 51 to Noida Sector 142'), YES('AQUA_Noida Sector 142 to Noida Sector 51'))
aq = line_of['AQ']['freq']; aq['trips'] = [[[0, 20] + aq['trips'][0][0][2:]] for _ in 'ab']; aq['last'] = [sum(aq['trips'][0][0][2:])] * 2; aq['sun'] = 480      # the source cuts these trains in two at Sector 142
line_of['BN']['kin'] = ['BV']; line_of['BV']['kin'] = ['BN']; line_of['GI']['kin'] = ['GK']; line_of['GK']['kin'] = ['GI']
for i in ('PK', 'MG', 'GY'): line_of[i]['freq']['sun'] = 420                # these start an hour later on Sundays
# Sections opened after that timetable. Stations from OpenStreetMap; running times worked out from the distance, gaps as on the rest of the line.
at = {s[1]: i for i, s in enumerate(st)}
def new(n, look=None, add=()):
    if n in at: return at[n]
    e = next(({'tags': {}, 'lat': a[0], 'lon': a[1]} for a in [add] if a), None) or next(e for e in O if (e['tags'].get('name:en') or e['tags']['name']) == (look or n)); at[n] = len(st); st.append([f'DL-N{len(st)}', n, e['tags'].get('name:hi', ''), round(e['lat'], 5), round(e['lon'], 5)]); return at[n]
def section(i, name, of, names, tip, **more):
    b = [new(n) for n in names]; f = {k: v for k, v in line_of[of]['freq'].items() if k != 'trips'}; f.update(run=[mins(x, y) for x, y in zip(b, b[1:])], first=[360, 360], last=[1380, 1380])
    L.append(dict(id=i, name=name, full='', mode='metro', color=line_of[of]['color'], br=[b], freq=f, tip=tip, **more)); return L[-1]
new('Uttari Pitampura - Prashant Vihar', 'North Pitampura - Prashant Vihar')
# The Pink Line has been a ring since 8 March 2026. The three stations beyond Maujpur - Babarpur are a branch with its own trains.
pk = line_of['PK']; b = pk['br'][0]; k = b.index(at['Maujpur - Babarpur']); ring = ['Majlis Park', 'Burari', 'Jharoda Majra', 'Jagatpur - Wazirabad', 'Nanaksar - Sonia Vihar', 'Khajuri Khas', 'Bhajanpura', 'Yamuna Vihar', 'Maujpur - Babarpur']
RING = 'A ring since 8 March 2026. For Shiv Vihar, change at Maujpur - Babarpur. Gaps, first and last times are estimates.'
part = [new(n) for n in ring][::-1]; run = [mins(x, y) for x, y in zip(part, part[1:])]; F = pk['freq']; branch = dict(run=F['run'][k:], first=[360, 360], last=[1380, 1380], peak=F['peak'], off=F['off'], sun=420)
pk.update(br=[part + b[1:k + 1]], ring=1, tip=RING); F.update(run=run + F['run'][:k], first=[360, 360], last=[1380, 1380])
L.append(dict(id='PS', name='Pink Line to Shiv Vihar', full='', mode='metro', color=pk['color'], br=[b[k:]], freq=branch, tip='A branch of the ring. Change at Maujpur - Babarpur. Gaps, first and last times are estimates.'))
section('MN', 'Magenta Line, north', 'MG', ['Deepali Chowk', 'Madhuban Chowk', 'Uttari Pitampura - Prashant Vihar', 'Haiderpur Village', 'Haiderpur Badli Mor', 'Bhalaswa', 'Majlis Park'], 'Opened on 8 March 2026. It does not join the rest of the Magenta Line yet. First, last and running times are estimates.')
def longer(l, n, front):                                                   # one more station at an end: every train that ended there now goes on
    k = new(n); b = l['br'][0]; m = mins(k, b[0] if front else b[-1]); F = l['freq']; z = len(b) - 1
    for q, D in enumerate(F['trips']):
        starts = (q == 0) == front                                          # in this direction the new station is the first stop
        for d in D:
            if starts: d[2] -= round(m) if d[0] == 0 else 0; d[0], d[1] = (0 if d[0] == 0 else d[0] + 1), d[1] + 1
            elif d[1] == z: d[1] += 1
    if front: b.insert(0, k); F['run'].insert(0, m)
    else: b.append(k); F['run'].append(m)
longer(line_of['MG'], 'Krishna Park Extension', True); longer(line_of['AX'], 'Yashobhoomi Dwarka Sector 25', False)
line_of['MG']['tip'] += ' It has gone on to Krishna Park Extension since January 2025.'
line_of['AX']['max'] = 75
# Namo Bharat, the fast line to Meerut, and the Meerut Metro on the same track. Hours and gaps as announced; running times from the distance.
def fast(i, name, color, names, speed, extra, **more):
    b = [new(*n) if isinstance(n, tuple) else new(n) for n in names]; t = lambda x, y: round(km(st[x][3:5], st[y][3:5]) * 1.08 / speed * 60 + extra, 2)
    L.append(dict(id=i, name=name, mode='metro', br=[b], color=color, own=1, freq=dict(run=[t(x, y) for x, y in zip(b, b[1:])], **more.pop('freq')), **more))
fast('NB', 'Namo Bharat', '#6a3d9a', ['Sarai Kale Khan - Nizamuddin', 'New Ashok Nagar', 'Anand Vihar', ('Sahibabad', None, (28.66754, 77.36549)), 'Ghaziabad', 'Guldhar', 'Duhai', 'Murad Nagar', 'Modinagar South', 'Modinagar North', 'Meerut South', 'Shatabdi Nagar', 'Begumpul', 'Modipuram'], 120, 1.2, full='Delhi to Meerut', max=210,
  freq=dict(first=[360, 360], last=[1320, 1320], peak=10, off=10, sun=480), tip='Fast trains leave both ends at 8:00 and 8:30 am, 6:00 and 6:30 pm, and stop only at Anand Vihar, Ghaziabad and Begumpul. Times are estimates.')
fast('MM', 'Meerut Metro', '#2b7a78', ['Meerut South', 'Partapur', 'Rithani', 'Shatabdi Nagar', 'Brahmapuri', 'Meerut Central', ('Bhaisali', 'Bhainsali'), 'Begumpul', 'MES Colony', 'Daurli', 'Meerut North', 'Modipuram'], 60, .75, full='', max=60, freq=dict(first=[360, 360], last=[1320, 1320], peak=10, off=10, sun=480), tip='Gaps, first and last times are estimates.')
walk = [[at['Noida Sector 52'], at['Noida Sector 51'], 8], [at['Dhaula Kuan'], at['Durgabai Deshmukh South Campus'], 14], [at['Ghaziabad'], at['Shaheed Sthal (New Bus Adda)'], 8]]
sk = [i for i, s in enumerate(st) if s[1] == 'Sikanderpur']; assert len(sk) == 2; walk.append([*sk, 4])
print('moved by more than 500 m to OpenStreetMap’s place:', moved)
for l in L: print(' ', l['id'], l['name'], len(l['br'][0]), 'stops', l['freq']['first'], l['freq']['last'], l['freq']['peak'], l['freq']['off'], round(sum(l['freq']['run'])), 'min', [st[l['br'][0][k]][1] for k in (0, -1)])
C = lambda n: st[at[n]][0]
KEYS = {'connaught place':'Rajiv Chowk','cp':'Rajiv Chowk','huda city centre':'Millennium City Centre Gurugram','huda':'Millennium City Centre Gurugram','gurgaon':'Millennium City Centre Gurugram','pitampura':'Madhuban Chowk','pragati maidan':'Supreme Court','bharat mandapam':'Supreme Court','udyog bhawan':'Seva Teerth','race course':'Lok Kalyan Marg','ndls':'New Delhi','isbt':'Kashmere Gate','red fort':'Lal Quila','ina':'Dilli Haat - INA','iit':'IIT Delhi','airport':'IGI Airport','t3':'IGI Airport','terminal 3':'IGI Airport','t1':'Terminal 1 IGI Airport','aerocity':'Delhi Aerocity','south campus':'Durgabai Deshmukh South Campus','north campus':'Vishwavidyalaya','delhi university':'Vishwavidyalaya','mukundpur':'Majlis Park','iicc':'Yashobhoomi Dwarka Sector 25','nizamuddin':'Sarai Kale Khan - Nizamuddin','rajendra nagar':'Major Mohit Sharma Rajendra Nagar','noida sector 32':'Noida City Centre','india gate':'Central Secretariat','old delhi':'Chandni Chowk'}
write('delhi', dict(also={k: C(v) for k, v in KEYS.items()}, swap=dict(usual=4, at={C(n): m for n, m in (('Yamuna Bank', 2), ('Ashok Park Main', 2), ('Maujpur - Babarpur', 3), ('Hauz Khas', 7), ('New Delhi', 8), ('Kashmere Gate', 5), ('Dwarka Sector 21', 6), ('Botanical Garden', 5), ('Janakpuri West', 6), ('Lajpat Nagar', 5), ('Sarai Kale Khan - Nizamuddin', 7), ('Anand Vihar', 7), ('New Ashok Nagar', 7))}), rest=[[5, 11], [12, 21], [21, 32], [32, 43], [999, 54]], fareNote='Sundays and national holidays cost less. A smart card takes 10% off, and 10% more outside the rush hours.',
  v='2026-12', id='delhi', name='Delhi NCR', code='DL', far='*Delhi', short='By an early 2024 timetable. Not live', note='Metro times are from an early 2024 timetable, so check the last train. Sections opened since then are estimates.', st=st, lines=L, walk=walk,
  fare=[[2, 11], [5, 21], [12, 32], [21, 43], [32, 54], [999, 64]], pop=[C(n) for n in ('Rajiv Chowk', 'New Delhi', 'Kashmere Gate', 'Central Secretariat', 'Hauz Khas', 'Noida Sector 18', 'Millennium City Centre Gurugram', 'Dwarka Sector 21')],
  tries=[[C(a), C(b)] for a, b in (('Dwarka Sector 21', 'Rajiv Chowk'), ('Noida Electronic City', 'Rajiv Chowk'), ('Millennium City Centre Gurugram', 'Kashmere Gate'), ('Pari Chowk', 'Botanical Garden'))], tour=['New Delhi', 'Agra', 'Jaipur', 'Amritsar', 'Varanasi'],
  hubs={'NDLS': C('New Delhi'), 'NZM': C('Sarai Kale Khan - Nizamuddin'), 'DLI': C('Chandni Chowk'), 'ANVT': C('Anand Vihar')}), None)

# ── Bengaluru ──
# The name people say first, the full name after it.
SHORT = {'Nadaprabhu Kempegowda Station Majestic':'Majestic (Nadaprabhu Kempegowda)','Dr B R Ambedkar Station Vidhana Soudha':'Vidhana Soudha (Dr B R Ambedkar)','Sir M Visvesvaraya Central College':'Central College (Sir M Visvesvaraya)','Krantivira Sangolli Rayanna Railway Station':'City Railway Station (Krantivira Sangolli Rayanna)','Sri Balagangadharanatha Swamiji Hosahalli':'Hosahalli (Sri Balagangadharanatha Swamiji)','Infosys Foundation Konappana Agrahara':'Konappana Agrahara (Infosys Foundation)','Delta Electronics Bommasandra':'Bommasandra (Delta Electronics)','Biocon Hebbagodi':'Hebbagodi (Biocon)','Mantri Square Sampige Road':'Sampige Road (Mantri Square)','Krishna Rajendra Market':'K R Market (Krishna Rajendra)','Bilekahalli-I.I.M.B':'Bilekahalli (IIM-B)'}
N = rd(f'{BL}/bengaluru_metro_network.csv'); st, at, by = [], {}, collections.defaultdict(list)
for r in N:
    if r['station_code'] not in at: at[r['station_code']] = len(st); st.append([f"BL-{r['station_code']}", (lambda n: SHORT.get(n, n))(re.sub(r'\s*\(.*\)$', '', r['station_name'])), '', round(float(r['latitude']), 5), round(float(r['longitude']), 5)])
    by[r['line']].append(r)
SV = {'Purple Line': ('PU', '#7a2bbf', [300, 300], [1380, 1380], 8, 10, 'Gaps and first and last times are approximate.'), 'Green Line': ('GR', '#1a7f45', [300, 300], [1380, 1380], 8, 10, 'Gaps and first and last times are approximate.'),
      'Yellow Line': ('YE', '#7f6200', [390, 390], [1375, 1375], 13, 15, 'Gaps and the last train are approximate.'), 'Pink Line': ('PI', '#b03470', [360, 360], [1370, 1374], 8, 10, 'Opened on 14 November 2026.')}
L = []
for n, rows in by.items():
    rows.sort(key=lambda r: int(r['sequence'])); i, c, a, z, p, o, tip = SV[n]
    L.append(dict(id=i, name=n, full='', mode='metro', color=c, br=[[at[r['station_code']] for r in rows]], freq=dict(first=a, last=z, peak=p, off=o, run=[round(float(r['travel_time_to_next_min']), 2) for r in rows[:-1]]), tip=tip))
for l in L: print(' ', l['name'], len(l['br'][0]), round(sum(l['freq']['run'])), 'min', [st[l['br'][0][k]][:2] for k in (0, -1)])
C = lambda q: next((s[0] for s in st if s[1].startswith(q)), None) or next(s[0] for s in st if q in s[1])
print([s[1] for s in st])
write('bengaluru', dict(v='2026-12', id='bengaluru', name='Bengaluru', code='BL', far='*Bengaluru', short='Times are approximate. Not live', note='Gaps between trains and the first and last times are approximate. Check the last train.', st=st, lines=L, walk=[],
  fare=[[2, 10], [4, 20], [6, 30], [8, 40], [10, 50], [15, 60], [20, 70], [25, 80], [999, 90]], pop=[C(q) for q in ('Kempegowda', 'Mahatma Gandhi', 'Indiranagar', 'Whitefield', 'Jayanagar', 'Yeshwanthpur', 'Electronic', 'Rashtreeya')],
  tries=[[C(a), C(b)] for a, b in (('Whitefield', 'Kempegowda'), ('Electronic', 'Mahatma Gandhi'), ('Madavara', 'Jayanagar'))], tour=['Bengaluru', 'Hyderabad', 'Madurai', 'Kozhikkode'],
  hubs={'SBC': C('Kempegowda'), 'YPR': C('Yeshwanthpur'), 'SMVB': C('Baiyappanahalli'), 'KJM': C('Krishnarajapura'), 'WFD': C('Whitefield')}), None)
