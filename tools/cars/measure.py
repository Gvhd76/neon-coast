"""Where the traced lines run on the real car (python measure.py cam.json refs/soren_lines.py)."""
import json, sys, runpy
import numpy as np
from camfit import rot, project
C = json.load(open(sys.argv[1]))['cams']; L = runpy.run_path(sys.argv[2]); A, B = L['A'], L['B']
def ray(k, uv):
    c = C[k]; f = np.exp(c[6]); d = np.array([(uv[0]-c[7])/f, (uv[1]-c[8])/f, 1.0]) @ rot(np.array(c[:3])); return np.array(c[3:6]), d/np.linalg.norm(d)
def dense(p, n=60):
    p = np.array(p, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, s[-1], n); return np.stack([np.interp(t, s, p[:, i]) for i in (0, 1)], 1)
def tri(uv, line):
    o, d = ray('b', uv); best = None
    for q in dense(line, 300):
        O, e = ray('a', q); n = np.cross(d, e); g = abs((O-o) @ n)/np.linalg.norm(n)
        if best is None or g < best[0]:
            M = np.stack([d, -e], 1); t = np.linalg.lstsq(M, O-o, rcond=None)[0]; best = (g, (o+d*t[0]+O+e*t[1])/2)
    return best
pts = []
print('both photos'); 
for k in B:
    if k in A:
        for uv in dense(B[k], 9):
            g, p = tri(uv, A[k]); ok = g < .004 and -.9 < p[0] < -.4
            if ok and k not in ('dloBot', 'sill', 'sillBot'): pts.append(p)
            print(f'{k:8s} {np.round(p,3)} gap {g*1000:.1f}mm' + ('' if ok else ' --'))
pts = np.array(pts)
# x of the side: polynomial in y, bowed along z
F = lambda y, z: np.stack([np.ones_like(y), y, y**2, y**3, y**4, z, z*z, z**3, z**4], -1)
w = np.ones(len(pts))
for _ in range(20):
    s = np.linalg.lstsq(F(pts[:, 1], pts[:, 2])*w[:, None], pts[:, 0]*w, rcond=None)[0]; r = pts[:, 0]-F(pts[:, 1], pts[:, 2])@s; w = 1/np.sqrt(1+(r/.012)**2)
print('side fit rms', np.sqrt(np.mean((r*w)**2)))
for y in (.3, .5, .65, .8, .95, 1.1, 1.25, 1.36): print(y, [round(float(-(F(np.array(y), np.array(z))@s)), 3) for z in (-1.8, -1.3, -.8, -.2, .4, .9, 1.3)])
def onside(k, uv):
    o, d = ray(k, uv); t = 6.0 if k == 'b' else 19.
    for _ in range(40):
        p = o+d*t; x = float(F(p[1], p[2])@s); x = min(-.4, max(-.88, x)); t += (x-p[0])/d[0]
    return o+d*t
print('on the side')
for k, D in (('a', A), ('b', B)):
    for n in D:
        if n in ('wsL','wsBot','wsTop','hoodFront','hoodFar','lampL','grille','intake','fog','bumpBotF','blBot','blL','blTop','lidEdge','lidBot','tailIn','bumpBotR'): continue
        print(k, n, ' '.join('(%.3f,%.3f)' % (p[2], p[1]) for p in (onside(k, uv) for uv in D[n])))
np.save('/tmp/claude-0/s/223471821753/scratchpad/v29/cam/side.npy', s)
