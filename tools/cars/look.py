"""Pictures of a built car: over the reference photos, and from nine sides."""
import sys, json, time, importlib
import numpy as np
from surface import Mesh
import scene
from camfit import rot
from parts import PARTS


def whole(car, name):
    a = Mesh(); a.merge(car.m[name]); a.merge(car.m[name], True); a.merge(car.one[name]); return a


def stand(car, wheel=None, spots=None, paint=(.42, .44, .47)):
    for p in PARTS:
        if p in ('brake', 'reverse', 'blink', 'glare'):
            continue
        a = whole(car, p)
        scene.put(p, a, paint, glass=p in ('glass', 'pane'))
    if wheel:
        for x, y, z in spots:
            a = Mesh(); P, N, C, S, T = wheel.arrays()
            if x < 0: P, N = P * [-1, 1, -1], N * [-1, 1, -1]
            a.add(P + [x, y, z], N, T, C, S); scene.put('wheel', a, paint)


if __name__ == '__main__':
    name, lod, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    views = sys.argv[4].split() if len(sys.argv) > 4 else ['a', 'b']
    t = time.time(); B = importlib.import_module(name + '_build'); car, side = B.build(lod)
    print('built', round(time.time() - t, 1), 's; triangles', {p: whole(car, p).tris for p in PARTS}, 'total', sum(whole(car, p).tris for p in PARTS))
    s = scene.reset(950, 455, 10); W = B.WHEELS
    wh = B.wheel(lod) if hasattr(B, 'wheel') else None
    stand(car, wh, [(sx * W['x'], W['r'], W[k][0]) for k in ('front', 'rear') for sx in (1, -1)])
    cams = B.CAMS
    for v in views:
        if v in cams:
            c = cams[v]; h = dict(a=380, b=455).get(v, 540); s.render.resolution_x, s.render.resolution_y = 950, h
            scene.camera(c[3:6], R=rot(np.array(c[:3])), f=np.exp(c[6]), pp=c[7:9], w=1900)
        else:
            az, el, d, fov, *at = [float(x) for x in v.split(',')]; at = at or [0, .65, 0]
            s.render.resolution_x, s.render.resolution_y = 950, 560
            a, e = np.radians(az), np.radians(el); scene.camera(np.array(at) + d * np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)]), at=at, fov=fov)
        scene.shoot(f'{out}_{v}.png')
    print(round(time.time() - t, 1), 's')
