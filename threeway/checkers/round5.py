# Blender -b orrery.blend -P round5.py -- OUT.json : measures the machine against the brief
import bpy, sys, json, math, re
from mathutils import Vector
from mathutils.bvhtree import BVHTree
out = sys.argv[sys.argv.index('--') + 1]; T = []; S = bpy.context.scene; O = bpy.data.objects
def t(n, ok, info=''): T.append(dict(name=n, ok=bool(ok), info=str(info)[:220]))
def guard(n):
    def d(f):
        try: f()
        except Exception as e: t(n, False, 'error: %s' % e)
    return d
P = ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn']; TRUE = dict(Mercury=.2408, Venus=.6152, Earth=1, Mars=1.8808, Jupiter=11.862, Saturn=29.457)
gears = [o for o in O if o.name.startswith('Gear_') and o.type == 'MESH' and o.name in S.objects]; names = {g.name for g in gears}
t('480 frames at 24 a second', S.frame_start == 1 and S.frame_end == 480 and S.render.fps == 24, (S.frame_start, S.frame_end, S.render.fps)); miss = [n for n in ['Sun', 'Moon', 'Crank'] + ['Planet_' + p for p in P] if n not in S.objects]; t('Sun, Moon, Crank and six planets are there', not miss, miss); t('at least 12 gears', len(gears) >= 12, len(gears))
def js(k):
    try: return json.loads(S.get(k, '[]'))
    except Exception: return []
pairs, shafts = js('gear_pairs'), js('shafts'); t('gear_pairs and shafts are listed', pairs and shafts and all(len(p) == 2 and set(p) <= names for p in pairs), f'{len(pairs)} pairs, {len(shafts)} shafts')
track = [n for n in S.objects.keys() if n in names or n in ['Moon', 'Crank'] + ['Planet_' + p for p in P]]; pos = {n: [] for n in track}; ang = {n: [] for n in track}
for f in range(1, 482):
    S.frame_set(f)
    for n in track:
        m = O[n].evaluated_get(bpy.context.evaluated_depsgraph_get()).matrix_world; pos[n].append(m.translation.copy()); x = m.to_3x3() @ Vector((1, 0, 0)); y = m.to_3x3() @ Vector((0, 1, 0)); ang[n].append(math.atan2(x.y - y.x, x.x + y.y))
def unwrap(a):
    o = [a[0]]
    for v in a[1:]: d = (v - o[-1] + math.pi) % (2 * math.pi) - math.pi; o.append(o[-1] + d)
    return o
turn = {n: unwrap(a) for n, a in ang.items()}; tot = {n: (a[479] - a[0]) / (2 * math.pi) for n, a in turn.items()}
orb = {n: unwrap([math.atan2(v.y, v.x) for v in pos[n]]) for n in track}
@guard('planets')
def _():
    for p in P:
        a = orb['Planet_' + p]; y = (a[479] - a[0]) / (2 * math.pi) / (479 / 240); want = 1 / TRUE[p]; t(f'{p} goes round at the right speed', abs(y / want - 1) < (.002 if p == 'Earth' else .01), f'{y:.4f} turns a year, true {want:.4f}'); d = [a[i + 1] - a[i] for i in range(479)]; r = [v.xy.length for v in pos['Planet_' + p]]
        if max(d) - min(d) > .03 * abs(sum(d) / 479) + 1e-4 or max(r) - min(r) > .01 * max(r): t(f'{p} moves steadily on a circle', False, f'step {min(d):.4f} to {max(d):.4f}')
    R = [pos['Planet_' + p][0].xy.length for p in P]; t('planets in the right order', all(R[i] < R[i + 1] for i in range(5)), [round(x, 2) for x in R]); m = unwrap([math.atan2(a.y - b.y, a.x - b.x) for a, b in zip(pos['Moon'], pos['Planet_Earth'])]); q = abs(m[479] - m[0]) / (2 * math.pi) / (479 / 240); t('Moon goes round Earth 13.37 times a year', abs(q / 13.37 - 1) < .02 or abs((q + 1) / 13.37 - 1) < .003, f'{q:.2f}')
def mesh(o, dg):
    e = o.evaluated_get(dg); m = e.to_mesh(); M = e.matrix_world.copy(); v = [M @ x.co for x in m.vertices]; f = [tuple(p.vertices) for p in m.polygons]; e.to_mesh_clear(); return v, f
info = {}
@guard('teeth')
def _():
    S.frame_set(1); dg = bpy.context.evaluated_depsgraph_get(); bad = []
    for g in gears:
        n, mod = int(g.get('teeth', 0)), float(g.get('module', 0)); v, f = mesh(g, dg); c = pos[g.name][0]; b = BVHTree.FromPolygons(v, f); z = [x.z for x in v]; info[g.name] = (n, mod, min(z), max(z)); r = mod * n / 2; k = max(n, 8) * 24
        hit = [any(b.ray_cast(Vector((c.x + r * math.cos(2 * math.pi * i / k + .001), c.y + r * math.sin(2 * math.pi * i / k + .001), max(z) + 1)), Vector((0, 0, -1)))[:1]) for i in range(k)]; runs = sum(1 for i in range(k) if hit[i] and not hit[i - 1])
        if runs != n or not 8 <= n <= 200: bad.append(f'{g.name} says {n}, mesh has {runs}')
    t('every gear really has its teeth', gears and not bad, '; '.join(bad[:5]))
@guard('engaged pairs')
def _():
    d, h, q = [], [], []
    for a, b in pairs:
        A, B = info[a], info[b]; e = (pos[a][0].xy - pos[b][0].xy).length; w = A[1] * (A[0] + B[0]) / 2
        if abs(A[1] / B[1] - 1) > .005 or abs(e / w - 1) > .01: d.append(f'{a}/{b} {e:.3f}, should be {w:.3f}')
        if min(A[3], B[3]) - max(A[2], B[2]) <= 0: h.append(f'{a}/{b}')
        if abs(tot[a] * A[0] + tot[b] * B[0]) > .003 * abs(tot[a] * A[0]) + .02 or abs(tot[a]) < 1e-3: q.append(f'{a}/{b} {tot[a]:.3f} and {tot[b]:.3f} turns')
    t('engaged gears are the right distance apart', pairs and not d, '; '.join(d[:4])); t('engaged gears are at the same height', pairs and not h, h[:4]); t('engaged gears turn at the ratio of their teeth', pairs and not q, '; '.join(q[:4]))
@guard('shafts and drive')
def _():
    bad = []; adj = {}
    for s in shafts:
        w = [((orb[n][479] - orb[n][0]) / (2 * math.pi) if n.startswith('Planet_') else tot[n], n) for n in s if n in track]
        if w and max(w)[0] - min(w)[0] > .01: bad.append(f'{min(w)} {max(w)}')
        g = [n for n in s if n in names]
        if g and max((pos[a][0].xy - pos[g[0]][0].xy).length for a in g) > .01 * max(info[a][1] * info[a][0] for a in g): bad.append('not on one line: ' + ','.join(g))
        for a in s: adj.setdefault(a, set()).update(s)
    for a, b in pairs: adj.setdefault(a, set()).add(b); adj.setdefault(b, set()).add(a)
    seen, q = {'Crank'}, ['Crank']
    while q:
        for n in adj.get(q.pop(), ()):
            if n not in seen: seen.add(n); q.append(n)
    t('everything on a shaft turns together', shafts and not bad, '; '.join(bad[:4])); lost = [p for p in P if 'Planet_' + p not in seen]; t('the crank drives all six planets', not lost, 'not reached: ' + ','.join(lost)); t('the crank turns', abs(tot.get('Crank', 0)) > .5, tot.get('Crank'))
@guard('gears cutting into each other')
def _():
    bad = {}; moved = 0
    for f in (1, 7, 60, 101, 238, 355, 480):
        S.frame_set(f); dg = bpy.context.evaluated_depsgraph_get(); L = []
        for g in gears: v, p = mesh(g, dg); L.append((g.name, BVHTree.FromPolygons(v, p), [min(x[i] for x in v) for i in range(3)], [max(x[i] for x in v) for i in range(3)]))
        for i in range(len(L)):
            for j in range(i + 1, len(L)):
                a, b = L[i], L[j]
                if all(a[2][k] <= b[3][k] and b[2][k] <= a[3][k] for k in range(3)):
                    n = len(a[1].overlap(b[1]))
                    if n: bad.setdefault(a[0] + '/' + b[0], []).append(f)
    t('no gear cuts into another', gears and not bad, '; '.join(f'{k} on frames {v}' for k, v in list(bad.items())[:4]))
ok = sum(x['ok'] for x in T); json.dump(dict(**{'pass': ok}, of=len(T), gears=len(gears), objects=len(S.objects), polygons=sum(len(o.data.polygons) for o in S.objects if o.type == 'MESH'), materials=len(bpy.data.materials), T=T), open(out, 'w'), indent=1); print(f'MARK passed {ok}/{len(T)}'); [print('MARK   FAIL', x['name'], '|', x['info']) for x in T if not x['ok']]
