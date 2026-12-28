"""Writes a built car for pack.mjs (raw arrays) and as an editable Blender file.
   python export.py soren out_dir [blend_file]"""
import sys, os, json, importlib
import numpy as np
from parts import PARTS
from surface import Mesh
import look

name, out = sys.argv[1], sys.argv[2]
mod, _, variant = name.partition('-')  # (samand-taxi: the taxi among the Samands)
B = importlib.import_module(mod + '_build')
if variant:
    B.VARIANT = variant
os.makedirs(out, exist_ok=True)
index, blob, at = {}, [], 0


def put(key, mesh):
    global at
    P, N, C, S, T = mesh.arrays()
    if not len(T):
        return
    rec = {'verts': len(P), 'tris': len(T), 'at': at}
    for a in (P.astype('<f4'), N.astype('<f4'), C.astype('<f4'), S.astype('<f4'), T.astype('<u4')):
        b = a.tobytes()
        blob.append(b)
        at += len(b)
    index[key] = rec


def flat(car, k):
    """Both sides of a part that does not move."""
    return look.whole(car, k)


for lod in range(3):
    car, side = B.build(lod)
    if lod == 2:
        a = Mesh()
        for k in ('body', 'door', 'glass', 'pane', 'lights'):
            a.merge(flat(car, k))
        put('2/far', a)
    else:
        for k in PARTS:  # (door, pane and turn signals: the left one, the other is its mirror image)
            put(f'{lod}/{k}', car.m[k] if k in ('door', 'pane', 'blink') else flat(car, k))
    w, r = B.WHEELS['w'], B.WHEELS['r']
    m = B.wheel(lod)
    P, N, C, S, T = m.arrays()
    u = Mesh()
    n = N * [w, r, r]
    u.add(P / [w, r, r], n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), T, C, S)
    put(f'{lod}/wheel', u)
json.dump({'name': name, 'wheels': B.WHEELS, 'info': getattr(B, 'INFO', {}), 'parts': index}, open(f'{out}/{name}.json', 'w'))
open(f'{out}/{name}.bin', 'wb').write(b''.join(blob))
print(name, {k: v['tris'] for k, v in index.items()}, f'{at / 1e6:.1f} MB raw')
if len(sys.argv) > 3:
    import bpy, scene
    scene.reset(1280, 720)
    car, side = B.build(0)
    W = B.WHEELS
    look.stand(car, B.wheel(0), [(sx * W['x'], W['r'], W[k][0]) for k in ('front', 'rear') for sx in (1, -1)])
    for k in ('brake', 'reverse', 'blink', 'glare'):
        scene.put(k, look.whole(car, k))
    scene.camera(np.array([5, 2.2, 6.5]), at=[0, .65, 0], fov=32)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(sys.argv[3]), compress=True)
