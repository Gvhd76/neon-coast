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

    ck, pi = np.array([k for k, *_ in seen]), np.array([i for _, i, *_ in seen])
    uv, wt = np.array([u for *_, u, _ in seen]), np.array([w for *_, w in seen]) / 3
    at = [np.nonzero(ck == k)[0] for k in range(len(cams))]

    def shots(v):
        """What the pictures say: how far each point is seen from its place."""
        C, P = v[:nc].reshape(-1, 9), v[nc:].reshape(-1, 3)
        r = np.zeros((len(seen), 2))
        for k, j in enumerate(at):
            r[j] = project(C[k], P[pi[j]]) - uv[j]
        return (r * wt[:, None]).ravel()

    # Everything else is a straight line in the unknowns: rows (weight, unknown)…, wanted.
    A, b = [], []

    def row(terms, want):
        z = np.zeros(nc + p0.size)
        for i, f in terms:
            z[i] += f
        A.append(z); b.append(want)
    at_p = lambda i, ax: nc + 3 * i + ax
    for i, n in enumerate(names):
        for ax, sd in enumerate(J['points'][n].get('sd', [0.05, 1, 1])):
            row([(at_p(i, ax), 1 / sd)], p0[i, ax] / sd)
    for i, j in pairs:
        for ax, s in ((0, 1), (1, -1), (2, -1)):
            row([(at_p(i, ax), 250), (at_p(j, ax), 250 * s)], 0)
    for i, j, ax in level:
        row([(at_p(i, ax), 250), (at_p(j, ax), -250)], 0)
    for i, j, ax, d in dist:
        row([(at_p(i, ax), 1 / .003), (at_p(j, ax), -1 / .003)], d / .003)
    for k, name in enumerate(cams):
        c, sd = J['cams'][name], J.get('ppsd', 60)
        row([(9 * k + 7, 1 / sd)], c['pp'][0] / sd)
        row([(9 * k + 8, 1 / sd / c.get('ppy', 1))], c['pp'][1] / sd / c.get('ppy', 1))
        row([(9 * k + 6, 2)], 2 * np.log(c['f']))
    A, b = np.array(A), np.array(b)

    def res(v):
        return np.r_[shots(v), A @ v - b]

    def jac(v):
        D = np.zeros((2 * len(seen), len(v)))
        rows = np.arange(2 * len(seen)).reshape(-1, 2)
        for q in range(12):
            d = np.zeros(len(v))
            if q < 9:
                h = 1e-6 * max(1, 100 * (q > 6))
                d[q:nc:9] = h
                col = 9 * ck + q
            else:
                h = 1e-6
                d[nc + q - 9::3] = h
                col = nc + 3 * pi + q - 9
            g = ((shots(v + d) - shots(v - d)) / (2 * h)).reshape(-1, 2)
            for e in (0, 1):
                D[rows[:, e], col] = g[:, e]
        return np.vstack([D, A])

    s = least_squares(res, np.concatenate([c0, p0.ravel()]), jac=jac, loss='soft_l1', max_nfev=4000, x_scale='jac')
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
