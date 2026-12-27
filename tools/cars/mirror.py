"""True place of mirrored pairs seen in one photo (its reflection serves as the second one)."""
import json, sys, numpy as np
from camfit import rot
C = json.load(open(sys.argv[1]))['cams']
def ray(k, uv):
    c = C[k]; f = np.exp(c[6]); d = np.array([(uv[0]-c[7])/f, (uv[1]-c[8])/f, 1.0]) @ rot(np.array(c[:3])); return np.array(c[3:6]), d/np.linalg.norm(d)
def pair(k, r, l):
    o, d = ray(k, r); O, e = ray(k, l); O = O*[-1, 1, 1]; e = e*[-1, 1, 1]
    n = np.cross(d, e); t = np.linalg.lstsq(np.stack([d, -e], 1), O-o, rcond=None)[0]
    return (o+d*t[0]+O+e*t[1])/2, abs((O-o)@n)/np.linalg.norm(n)*1000
def mid(k, uv):
    o, d = ray(k, uv); return o - d*o[0]/d[0]
if __name__ == '__main__':
    for n, (k, *p) in json.load(open(sys.argv[2])).items():
        if len(p) == 1: print(f'{n:12s} mid ', np.round(mid(k, p[0]), 3))
        else: q, g = pair(k, *p); print(f'{n:12s} pair', np.round(q, 3), f'gap {g:.1f}mm')
