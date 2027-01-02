#!/usr/bin/env python3
"""Every other train of India: express, passenger, MEMU and DEMU trains that do not touch Mumbai.
Adds to data/outstation.json, in the same shape, and is loaded only when somebody looks for a place outside its reach.
Usage: python3 -I tools/build_india.py <folder with the Kaggle downloads> [repo folder]"""
import collections, csv, json, os, re, sys
KG = sys.argv[1]; ROOT = sys.argv[2] if len(sys.argv) > 2 else '.'
base = json.load(open(f'{ROOT}/data/outstation.json')); names = [list(n) for n in base['names']]; NI = {n[0]: i for i, n in enumerate(names)}; have = {t[0] for t in base['tr']}; first = len(names)
rd = lambda f: csv.DictReader(open(f, encoding='utf-8-sig'))
mins = lambda x: (lambda a: int(a[0]) * 60 + int(a[1]))(x.strip().split(':')[:2])
HUB = {'C Shivaji Maharaj T':'Mumbai CSMT','Mumbai Cst':'Mumbai CSMT','Dadar':'Dadar (Central)','Dadar Wr':'Dadar (Western)','Lokmanyatilak':'Lokmanya Tilak Terminus'}
NAMES = {'Prayagrajcheoki':'Prayagraj Chheoki','Prayagrajrambag':'Prayagraj Rambag','Prayagrajsangam':'Prayagraj Sangam','Hanumangarhtown':'Hanumangarh Town','Krishnarajapurm':'Krishnarajapuram','Tiruchchirapalli Fort':'Tiruchchirappalli Fort','C Sahumaharaj T Kolhapur':'Kolhapur','Ksr Bengaluru':'Bengaluru','H Sahib Nanded':'Nanded','C Sambhajinagar':'Chhatrapati Sambhajinagar','Lonavla':'Lonavala','Nasik Road':'Nashik Road'}
def clean(n):
    x = re.sub(r'\s*\([^)]*$', '', re.sub(r'^(PQ|RL) ', '', n.strip())); return HUB.get(x) or NAMES.get(x, x)
plain = lambda n: re.sub(r'[^a-z]', '', re.sub(r'\b(jn|junction|terminus|t|road|rd|halt|h)\b', '', n.lower()))
D = 'SUN MON TUE WED THU FRI SAT'.split()
# ── the older source: codes and days for every train, and the trains only it has
old = {}
for f in ('SF', 'EXP', 'PASS'):
    for t in json.load(open(f'{KG}/indian-express-train-dataset/{f}-TRAINS.json')):
        S = []
        for x in t['trainRoute']:
            n, _, c = x['stationName'].rpartition(' - '); a, d = x['arrives'], x['departs']; a = a if ':' in a else d; d = d if ':' in d else a
            if ':' in a: S.append((c.strip(), n.strip(), mins(a), mins(d)))
        old[t['trainNumber']] = (sum(bool(t['runningDays'][k]) << i for i, k in enumerate(D)), S, t['trainName'])
rows = {}
for r in rd(f'{KG}/indian-railways/IRCTC_cleaned.csv'):
    no = r['train_no'].zfill(5); S = []
    for x in r['intermediate_stops'].split('|'):
        m = re.match(r'\s*(.*?) \(arr=(.*?),dep=(.*?)\)', x)
        if not m: continue
        try: a = None if m[2] == 'First' else mins(m[2]); d = None if m[3] == 'Last' else mins(m[3])
        except ValueError: S = []; break
        a = d if a is None else a; d = a if d is None else d
        if a is None: S = []; break
        S.append((clean(m[1]), a, d))
    if len(S) > 1: rows[no] = (r['train_name'], S, r['days_of_week'])
# ── a code for every station name: the same train in the other source, by name and by time
votes = collections.defaultdict(collections.Counter)
for no, (_, S, _) in rows.items():
    for n, a, d in S:
        p = plain(n)
        for c, m, a2, d2 in old.get(no, (0, [], ''))[1]:
            q = plain(m)
            if len(p) > 2 and p == q: votes[n][c] += 5
            elif len(p) > 2 and (q.startswith(p[:6]) or p.startswith(q[:6] or '?')): votes[n][c] += 3
            elif d2 == d: votes[n][c] += 1
code, taken = {}, {n[2] if len(n) > 2 else n[1] for n in names if (n[2] if len(n) > 2 else n[1])}
for n, v in sorted(votes.items(), key=lambda x: -x[1].most_common(1)[0][1]):
    c, k = v.most_common(1)[0]
    if n not in NI and k >= 3 and c not in taken: code[n] = c; taken.add(c)
by = {c: n for n, c in code.items()}; by.update({(n[2] if len(n) > 2 else n[1]): n[0] for n in names if (n[2] if len(n) > 2 else n[1])})
def nid(n, c=''):
    if n not in NI: NI[n] = len(names); names.append([n, '', c or code.get(n, '')])
    return NI[n]
def nice(n): return ' '.join(w if w in ('JN',) and 0 else w.capitalize() for w in re.sub(r'\s+', ' ', n).split(' '))
KIND = [('MEMU', r'\bM?EMU|MEMU'), ('DEMU', r'DEMU|DMU'), ('EMU', r'\bEMU|\bLOCAL'), ('passenger', r'PASS|\bPSG|\bPGR')]
FIXES = [(r'\bTrain$', ''), (r'\bSf\b', 'SF'), (r'\b(Exp|Expres|Ex)\b', 'Express'), (r'\bSpl\b', 'Special'), (r'\bIntercit(y)?\b', 'Intercity'), (r'Vandebharath?|Vande ?Bharat( Exp(ress)?)?', 'Vande Bharat'), (r'\bRaj\b', 'Rajdhani'), (r'Janshtabdi', 'Jan Shatabdi'), (r'Garibrath', 'Garib Rath'), (r'Humsfar', 'Humsafar'), (r'Amritbharat', 'Amrit Bharat')]
short = lambda n: re.sub(r' (Jn|Junction|Terminus|T)$', '', n)
def title(raw, a, b):
    u = raw.upper()
    for k, rx in KIND:
        if re.search(rx, u): return f'{short(a)} to {short(b)} {k}'
    s = ' '.join(w.capitalize() for w in re.sub(r'\s+', ' ', raw).strip().split(' '))
    for rx, to in FIXES: s = re.sub(rx, to, s).strip()
    # railway short names such as "Bju Mau Exp" say nothing to a passenger
    known = ('SF', 'Mail', 'Express', 'Special', 'Link', 'Fast'); words = [w for w in s.split(' ') if w not in known]
    if '-' in s or any(len(w) < 4 and w not in ('Ac', 'Jan', 'Raj', 'And', 'Of', 'Ganga', 'Tea', 'Taj') for w in words) or not words:
        return f'{short(a)} to {short(b)} ' + ('Special' if 'Special' in s else 'Vande Bharat' if 'Vande' in s else 'Express')
    return s.replace(' Ac ', ' AC ')
def pack(S):
    out, prev, start = [], None, S[0][2]
    for k, (i, a, d) in enumerate(S):
        if k == 0: out += [i, 0, 0]; prev = d; continue
        g = (a - prev) % 1440; h = 0 if k == len(S) - 1 else (d - a) % 1440; out += [i, g, h if h < 240 else 0]; prev = a + (h if h < 240 else 0)
    return start, out
tr, src = [], collections.Counter()
def add(no, raw, S, days):
    S = [s for k, s in enumerate(S) if not k or s[0] != S[k - 1][0]]
    if no in have or len(S) < 2 or not re.fullmatch(r'\d{5}', no): return False
    st, f = pack(S); total = sum(f[1::3]) + sum(f[2::3])
    if not 0 < total < 6000: return False
    tr.append([no, title(raw, names[f[0]][0], names[f[-3]][0]), days, st, f]); have.add(no); return True
for no, (nm, S, dw) in sorted(rows.items()):
    days = old.get(no, (0,))[0]
    if not days and dw.strip(): days = sum((k in dw.upper()) << i for i, k in enumerate(D))
    src['2026-04'] += add(no, nm, [(nid(n), a, d) for n, a, d in S], days)
for no, (days, S, nm) in sorted(old.items()):
    if no in have or no[0] == '0' or no[0] == '9': continue                 # specials of last year, and Mumbai locals
    src['2025-09'] += add(no, nm, [(nid(by.get(c) or nice(n), c), a, d) for c, n, a, d in S], days)
used = {i for t in tr for i in t[4][::3]}; extra = names[first:]
json.dump(dict(v='2026-04', base=first, names=extra, tr=tr), open(f'{ROOT}/data/india.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('trains', len(tr), dict(src), 'days unknown', sum(not t[2] for t in tr), 'stations', len(extra), 'no code', sum(not n[2] for n in extra), 'bytes', os.path.getsize(f'{ROOT}/data/india.json'))
print(collections.Counter(re.split(' ', t[1])[-1] for t in tr).most_common(12))
import random; random.seed(3)
for t in random.sample(tr, 14): print(t[0], t[1], bin(t[2]), len(t[4]) // 3)
