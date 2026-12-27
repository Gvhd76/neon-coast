"""Looks at an exported car from all sides and names the parts it sees from behind (the game draws front faces only).
   python inside_out.py out_dir name"""
import sys, json
import numpy as np
import bpy  # noqa: F401 (mathutils comes with it)
from mathutils import Vector
from mathutils.bvhtree import BVHTree

d, name = sys.argv[1], sys.argv[2]
meta = json.load(open(f'{d}/{name}.json'))
raw = open(f'{d}/{name}.bin', 'rb').read()


def part(k):
    r = meta['parts'][k]
    n, o = r['verts'], r['at']
    P = np.frombuffer(raw, '<f4', n * 3, o).reshape(-1, 3)
    C = np.frombuffer(raw, '<f4', n * 3, o + n * 24).reshape(-1, 3)
    T = np.frombuffer(raw, '<u4', r['tris'] * 3, o + n * 40).reshape(-1, 3)
    return P, C, T


bad_all = 0
for lod in ('0', '1', '2'):
    for group in ([k for k in meta['parts'] if k.startswith(lod) and k.split('/')[1] in ('body', 'door', 'lights', 'far', 'glass', 'pane')], [f'{lod}/wheel']):
        P, T, C, off = [], [], [], 0
        for k in group:
            p, c, t = part(k)
            if k.endswith(('glass', 'pane')):
                c = c * 0 + 99  # (what is behind the windows is the game's own room)
            if k.endswith(('door', 'pane')):  # (the left one: its mirror image closes the other side)
                P.append(p * [-1, 1, 1]); C.append(c); T.append(t[:, ::-1] + off); off += len(p)
            P.append(p); C.append(c); T.append(t + off); off += len(p)
        P, C, T = map(np.concatenate, (P, C, T))
        tree = BVHTree.FromPolygons(P.tolist(), T.tolist())
        size = np.abs(P).max() * 1.1
        rng = np.random.default_rng(1)
        seen, bad = 0, {}
        for _ in range(24000):
            v = rng.normal(size=3)
            v[1] = abs(v[1]) * .7  # (nobody looks from below)
            if group[0].endswith('wheel'):
                v[0] = abs(v[0]) + .6
            v /= np.linalg.norm(v)
            a = np.cross(v, [0, 1, .01]); a /= np.linalg.norm(a)
            b = np.cross(v, a)
            at = [0, 0 if group[0].endswith('wheel') else .7, 0]
            o = at + v * size * 2 + (a * rng.uniform(-1, 1) + b * rng.uniform(-1, 1)) * size
            hit, n, i, _ = tree.ray_cast(Vector(o), Vector(-v))
            if hit is None or C[T[i][0]][0] == 99:
                continue
            seen += 1
            if n.dot(Vector(v)) < -.02:
                key = (tuple(np.round(C[T[i][0]], 3).tolist()), tuple(np.round(np.array(hit) / .15).astype(int).tolist()))
                bad[key] = bad.get(key, 0) + 1
        s = sum(bad.values())
        bad_all += s
        print(f'{"+".join(group)}: {seen} looks, {s} from behind ({s / seen:.2%})')
        for (c, q), n in sorted(bad.items(), key=lambda e: -e[1])[:5]:
            print('   ', n, 'colour', c, 'near', [round(x * .15, 2) for x in q])
