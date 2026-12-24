#!/usr/bin/env python3
"""Station plans and bus routes from OpenStreetMap downloads.
Usage: python3 tools/build_places.py <folder with plat.json ex0-3.json busg.json>"""
import json, math, re, sys, collections
SRC = sys.argv[1].rstrip('/') + '/'
D = json.load(open('data/local.json')); ST = D['st']
load = lambda f: json.load(open(SRC + f))['elements']
rail = set(i for l in D['lines'] if l['mode'] == 'rail' for b in l['br'] for i in b)
root = {}                                        # stations with one name are one place, as in the app
for i in sorted(rail): root[i] = next((j for j in sorted(rail) if ST[j][1] == ST[i][1]), i)
places = collections.defaultdict(list)
for i, r in root.items(): places[r].append(i)
def geoms(e):
    if e['type'] == 'node': return [[(e['lat'], e['lon'])]]
    if 'geometry' in e: return [[(p['lat'], p['lon']) for p in e['geometry'] if p]]
    return [[(p['lat'], p['lon']) for p in m['geometry'] if p] for m in e.get('members', []) if m.get('geometry') and m.get('role') != 'inner']
def simple(pts, tol):
    if len(pts) < 3: return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]; n = math.hypot(x2 - x1, y2 - y1); best = (0, 0)
    for i, (x, y) in enumerate(pts[1:-1], 1):
        d = abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / n if n else math.hypot(x - x1, y - y1)
        best = max(best, (d, i))
    return [pts[0], pts[-1]] if best[0] < tol else simple(pts[:best[1] + 1], tol)[:-1] + simple(pts[best[1]:], tol)
plat = [(e, g) for e in load('plat.json') if e['type'] != 'node' for g in geoms(e) if len(g) > 2]
extra = {(e['type'], e['id']): e for k in range(4) for e in load(f'ex{k}.json')}.values()
def plan(r, members):
    la0 = sum(ST[i][3] for i in members) / len(members); lo0 = sum(ST[i][4] for i in members) / len(members); c = math.cos(math.radians(la0))
    xy = lambda p: ((p[1] - lo0) * 111320 * c, (p[0] - la0) * 111320)
    mine = []
    for e, g in plat:
        a = sum(p[0] for p in g) / len(g); o = sum(p[1] for p in g) / len(g)
        near = min(rail, key=lambda i: math.hypot(a - ST[i][3], (o - ST[i][4]) * c))
        if root[near] == r and math.hypot(*xy((a, o))) < 480 and e['tags'].get('subway') != 'yes' and 'metro' not in (e['tags'].get('operator', '') + e['tags'].get('name', '')).lower(): mine.append((e['tags'], [xy(p) for p in g]))
    if not mine: return None
    # the track direction: the long way of the longest platform
    long = max(mine, key=lambda m: max(math.dist(p, q) for p in m[1] for q in m[1]))[1]
    p, q = max(((p, q) for p in long for q in long), key=lambda t: math.dist(*t)); th = math.atan2(q[1] - p[1], q[0] - p[0])
    if math.sin(th) < 0: th += math.pi                                     # right is the more northerly end
    rot = lambda p: (p[0] * math.cos(th) + p[1] * math.sin(th), p[0] * math.sin(th) - p[1] * math.cos(th))   # y grows to the east side
    P = []
    for t, g in mine:
        g = [rot(p) for p in g]; L = max(x for x, _ in g) - min(x for x, _ in g)
        if L < 60: continue
        ref = t.get('ref') or t.get('local_ref') or ''; ref = ref.replace(' ', '').replace('/', ';').replace('-', ';')
        ref = ref if re.fullmatch(r'(\d{1,2}[A-Z]?\d?)(;\d{1,2}[A-Z]?)*', ref) else ''
        P.append([ref, g])
    if not P: return None
    # the same platform drawn twice: keep the one with a number
    out = []
    mid = lambda g: (sum(p[0] for p in g) / len(g), (min(p[1] for p in g) + max(p[1] for p in g)) / 2)
    for ref, g in sorted(P, key=lambda z: (not z[0], -len(z[1]))):
        m = mid(g)
        if any(abs(mid(h)[1] - m[1]) < 4 and min(max(x for x, _ in h), max(x for x, _ in g)) - max(min(x for x, _ in h), min(x for x, _ in g)) > 40 for _, h in out): continue
        out.append([ref, g])
    X = [x for _, g in out for x, _ in g]; Y = [y for _, g in out for _, y in g]; x0, x1, y0, y1 = min(X) - 25, max(X) + 25, min(Y) - 38, max(Y) + 38
    inside = lambda p: x0 <= p[0] <= x1 and y0 <= p[1] <= y1
    bridges, icons = [], []
    for e in extra:
        t = e.get('tags', {}); g = [[rot(xy(p)) for p in h] for h in geoms(e)]
        if not g or not g[0]: continue
        kind = 'wc' if t.get('amenity') == 'toilets' else 'water' if t.get('amenity') == 'drinking_water' else 'lift' if t.get('highway') == 'elevator' else 'ticket' if t.get('shop') == 'ticket' else 'esc' if t.get('conveying') not in (None, 'no') and t.get('highway') == 'steps' else None
        if kind:
            m = (sum(p[0] for p in g[0]) / len(g[0]), sum(p[1] for p in g[0]) / len(g[0]))
            if inside(m) and not any(k == kind and math.dist(m, (a, b)) < 14 for k, a, b in icons): icons.append((kind, *m))
        if e['type'] == 'way' and t.get('highway') in ('footway', 'steps', 'pedestrian', 'corridor') and (t.get('bridge') or t.get('tunnel')) and 'metro' not in t.get('name', '').lower():
            run = []
            for p in g[0] + [None]:
                if p and inside(p): run.append(p); continue
                if len(run) > 1 and sum(math.dist(a, b) for a, b in zip(run, run[1:])) > 9: bridges.append(run)
                run = []
    I = lambda p: [round(p[0] - x0), round(p[1] - y0)]; flat = lambda g: [v for p in g for v in I(p)]
    ends = [set(), set()]
    for l in D['lines']:
        if l['mode'] != 'rail': continue
        for b in l['br']:
            for i in members:
                if i not in b: continue
                k = b.index(i)
                for j in (k - 1, k + 1):
                    if 0 <= j < len(b) and root[b[j]] != r: ends[rot(xy(ST[b[j]][3:5]))[0] > 0].add(ST[b[j]][1])
    out.sort(key=lambda z: mid(z[1])[1])
    return {'s': [round(x1 - x0), round(y1 - y0)], 'p': [[ref, flat(simple(g, 1.2))] for ref, g in out], 'b': [flat(simple(b, 2)) for b in bridges], 'i': [[k, *I((a, b))] for k, a, b in icons], 'e': [sorted(s) for s in ends], 'n': round(math.degrees(th)) }
plans = {}
for r, m in sorted(places.items()):
    p = plan(r, m)
    if p: plans[ST[r][0]] = p
json.dump({'src': 'OpenStreetMap contributors, December 2026', 'st': plans}, open('data/plans.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(plans), 'plans', sum(any(p[0] for p in v['p']) for v in plans.values()), 'with numbers', sum(bool(v['b']) for v in plans.values()), 'with bridges', len(json.dumps(plans)))

# ── buses: number, both ends, and the stations each route passes. No times are published.
root = {}                                        # now with metro stations too
for i in range(len(ST)): root[i] = next((j for j in range(i) if ST[j][1] == ST[i][1] and math.hypot(ST[j][3] - ST[i][3], ST[j][4] - ST[i][4]) < .012), i)
clean = lambda s: re.sub(r'\s+', ' ', re.sub(r'\b(Bus Station|Bus Stn|Railway Station)\b', 'Station', s)).strip(' ,')
OPS = {'TMT': 'thane', 'NMMT': 'nmmt', 'MBMT': 'mira'}
grid = collections.defaultdict(list)
for i, s in enumerate(ST): grid[(round(s[3] * 100), round(s[4] * 100))].append(i)
def passes(pts):
    hit, last = {}, None
    for la, lo in pts:
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for i in grid.get((round(la * 100) + dy, round(lo * 100) + dx), ()):
                    d = math.hypot(la - ST[i][3], (lo - ST[i][4]) * .945) * 111320
                    if d < 230: hit[root[i]] = min(d, hit.get(root[i], 1e9))
    return set(hit)
R = {}
for e in load('busg.json'):
    t = e['tags']; ref = (t.get('ref') or '').strip(); a, b = t.get('from'), t.get('to')
    if not (a and b):
        m = re.match(r'(?:Bus [^:]+: )?(.+?)\s*(?:=>|→)\s*(.+)', t.get('name', '')); a, b = m.groups() if m else (None, None)
    if not ref or not a or not b or len(ref) > 9: continue
    op = next((k for k, v in OPS.items() if v in (t.get('operator') or t.get('network') or '').lower()), 'BEST')
    pts = []
    for m in e['members']:
        g = [(p['lat'], p['lon']) for p in m.get('geometry', []) if p] or ([(m['lat'], m['lon'])] if 'lat' in m else [])
        for p, q in zip(g, g[1:]):                # long straight roads have few points: fill them in
            n = int(math.hypot(p[0] - q[0], p[1] - q[1]) / .0012); pts += [(p[0] + (q[0] - p[0]) * k / (n + 1), p[1] + (q[1] - p[1]) * k / (n + 1)) for k in range(n + 1)]
        pts += g[-1:]
    hit = passes(pts); k = (op, ref)
    if k in R: R[k][2] |= hit
    else: R[k] = [clean(a), clean(b), hit]
order = lambda r: (r[0], int(re.search(r'\d+', r[1])[0]) if re.search(r'\d+', r[1]) else 9999, r[1])
rows = sorted(([op, ref, a, b, sorted(h)] for (op, ref), (a, b, h) in R.items() if h), key=order)
for r in rows: r[4] = ' '.join(ST[i][0] for i in r[4])
json.dump({'src': 'OpenStreetMap contributors, December 2026', 'r': rows}, open('data/buses.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(R), 'routes', len(rows), 'pass a station', len(json.dumps(rows))); per = collections.Counter(c for r in rows for c in r[4].split()); print(len(per), per.most_common(14), per['CCG'], per['CSMT']); print(rows[::40])
