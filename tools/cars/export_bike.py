"""Writes a built motorcycle for pack.mjs (raw arrays) and as an editable Blender file.
   python export_bike.py cg125 out_dir [blend_file]"""
import sys, os, json, importlib
os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')
os.environ.setdefault('OMP_NUM_THREADS', '1')
import numpy as np
from bikekit import PARTS, Bike, Mesh

name, out = sys.argv[1], sys.argv[2]
mod, _, variant = name.partition('-')
M = importlib.import_module(mod + '_build')
if variant:
    M.VARIANT = variant
FIXED = getattr(M, 'FIXED', False)  # the headlamp is on the body, not on what turns
os.makedirs(out, exist_ok=True)


def build(lod):
    B = Bike(lod)
    for piece in M.PIECES:
        piece(B)
    return B


def raw(key, mesh):
    P, N, C, S, T = mesh.arrays()
    return [(key, len(P), len(T), b''.join(a.tobytes() for a in (P.astype('<f4'), N.astype('<f4'), C.astype('<f4'), S.astype('<f4'), T.astype('<u4'))))] if len(T) else []


def level(lod):
    B, got = build(lod), []
    turn = np.array([0, *M.HEAD])
    if lod == 2:
        a = Mesh()
        for k in ('body', 'fork', 'lens', 'glass', 'forkglass', 'barred', 'barblue'):
            a.merge(B.m[k])
        got += raw('2/far', a)
    else:
        for k in PARTS:
            a = Mesh()  # (What turns with the bars is kept from the steering head on.)
            a.merge(B.m[k], move=-turn if k in ('fork', 'forkglass') or k == 'lens' and not FIXED else (0, 0, 0))
            got += raw(f'{lod}/{k}', a)
    for k, key in (('front', 'wheel'), ('rear', 'wheelr')):
        P, N, C, S, T = M.wheel(lod, k).arrays()
        w = np.array([M.WHEELS[k]['w'], M.WHEELS[k]['r'], M.WHEELS[k]['r']])
        u, n = Mesh(), N * w
        u.add(P / w, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), T, C, S)
        got += raw(f'{lod}/{key}', u)
    return got


if __name__ == '__main__':
    from multiprocessing import get_context
    with get_context('fork').Pool(3) as pool:
        levels = pool.map(level, range(3))
    index, blob, at = {}, [], 0
    for got in levels:
        for key, v, t, b in got:
            index[key] = {'verts': v, 'tris': t, 'at': at}
            blob.append(b)
            at += len(b)
    json.dump({'name': name, 'bike': True, 'wheels': M.WHEELS, 'info': {'head': M.HEAD, 'rake': M.RAKE, 'fixed': FIXED}, 'parts': index}, open(f'{out}/{name}.json', 'w'))
    open(f'{out}/{name}.bin', 'wb').write(b''.join(blob))
    print(name, {k: v['tris'] for k, v in index.items()}, f'{at / 1e6:.1f} MB raw')
    if len(sys.argv) > 3:
        import bpy, scene
        scene.reset(1280, 720)
        B = build(0)
        for k in PARTS:
            scene.put(k, B.m[k], (.36, .02, .03), glass=k in ('glass', 'forkglass'))
        for k in ('front', 'rear'):
            a = Mesh()
            a.merge(M.wheel(0, k), move=(0, M.WHEELS[k]['r'], M.WHEELS[k]['z']))
            scene.put(f'wheel {k}', a)
        scene.camera(np.array([2.6, 1.2, 3.0]), at=[0, .55, 0], fov=32)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(sys.argv[3]), compress=True)
