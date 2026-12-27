"""Finds the cameras of two photos of the same car, and the true place of points seen in them.

  python camfit.py refs/soren.json out.json

The car: x to its left, y up, z forward, metres, ground at y = 0. Scale comes from the published
wheelbase. Points seen in both photos are triangulated; points on the middle of the car (x = 0) and
mirrored pairs need only one photo.
"""
import json, sys
import numpy as np
from scipy.optimize import least_squares


def rot(r):
    a = np.linalg.norm(r)
    if a < 1e-12:
        return np.eye(3)
    k = r / a
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def look(eye, at):
    f = np.asarray(at, float) - eye
    f /= np.linalg.norm(f)
    s = np.cross(f, [0, 1, 0]); s /= np.linalg.norm(s)
    u = np.cross(s, f)
    return np.array([s, -u, f])  # image x right, y down, depth


def rvec(R):
    from scipy.spatial.transform import Rotation
    return Rotation.from_matrix(R).as_rotvec()


def project(c, P):
    """c: rotation vector, eye, log focal (px), principal point."""
    q = (np.atleast_2d(P) - c[3:6]) @ rot(c[:3]).T
    f = np.exp(c[6])
    return np.stack([c[7] + f * q[:, 0] / q[:, 2], c[8] + f * q[:, 1] / q[:, 2]], 1)


def fit(J):
    cams = list(J['cams'])
    names = list(J['points'])
    c0 = []
    for k in cams:
        C = J['cams'][k]
        c0 += [*rvec(look(np.array(C['eye'], float), C['at'])), *C['eye'], np.log(C['f']), *C['pp']]
    p0 = np.array([J['points'][n]['at'] for n in names], float)
    nc = 9 * len(cams)
    seen = [(cams.index(k), i, np.array(J['points'][n][k], float), J['points'][n].get('w', 1)) for i, n in enumerate(names) for k in cams if k in J['points'][n]]
    pairs = [(names.index(a), names.index(b)) for a, b in J.get('mirror', [])]
    level = [(names.index(a), names.index(b), ax) for a, b, ax in J.get('same', [])]
    dist = [(names.index(a), names.index(b), ax, d) for a, b, ax, d in J.get('apart', [])]

    def res(v):
        C = v[:nc].reshape(-1, 9)
        P = v[nc:].reshape(-1, 3)
        r = []
        for k, i, uv, w in seen:
            r += list((project(C[k], P[i])[0] - uv) * w / 3)
        for i, n in enumerate(names):
            for ax, sd in enumerate(J['points'][n].get('sd', [0.05, 1, 1])):
                r.append((P[i, ax] - p0[i, ax]) / sd)
        for a, b in pairs:
            r += [(P[a, 0] + P[b, 0]) / 0.004, (P[a, 1] - P[b, 1]) / 0.004, (P[a, 2] - P[b, 2]) / 0.004]
        for a, b, ax in level:
            r.append((P[a, ax] - P[b, ax]) / 0.004)
        for a, b, ax, d in dist:
            r.append((P[a, ax] - P[b, ax] - d) / 0.003)
        for k, name in enumerate(cams):
            pp = J['cams'][name]['pp']
            r += [(C[k, 7] - pp[0]) / J.get('ppsd', 60), (C[k, 8] - pp[1]) / J.get('ppsd', 60) / J['cams'][name].get('ppy', 1), (C[k, 6] - np.log(J['cams'][name]['f'])) / 0.5]
        return np.array(r)

    s = least_squares(res, np.concatenate([c0, p0.ravel()]), loss='soft_l1', max_nfev=4000, x_scale='jac')
    C = s.x[:nc].reshape(-1, 9)
    P = s.x[nc:].reshape(-1, 3)
    err = {}
    for k, i, uv, w in seen:
        err.setdefault(names[i], []).append(round(float(np.linalg.norm(project(C[k], P[i])[0] - uv)), 1))
    return {k: C[i].tolist() for i, k in enumerate(cams)}, {n: P[i].round(4).tolist() for i, n in enumerate(names)}, err


if __name__ == '__main__':
    J = json.load(open(sys.argv[1]))
    C, P, err = fit(J)
    json.dump({'cams': C, 'points': P}, open(sys.argv[2], 'w'), indent=1)
    for k, c in C.items():
        print(k, 'eye', np.round(c[3:6], 2), 'f', round(float(np.exp(c[6]))), 'pp', np.round(c[7:9]))
    for n, p in P.items():
        print(f'{n:16s} x {p[0]:7.3f}  y {p[1]:6.3f}  z {p[2]:7.3f}   err {err.get(n)}')
