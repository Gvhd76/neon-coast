"""Lines of a car seen on several photographs, put in space: for every line the smoothest curve whose pictures lie on the drawn pixels.
   cams, _ = json…; L = Lines(cams); P = L.fit(start, {'g': [pixels…], 'd-': [pixels of the other side's twin]}, middle=True)
middle: the curve starts on the car's middle line and its mirror image belongs to it."""
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.optimize import least_squares
from camfit import project


def even(P, n):
    P = np.array(P, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    return np.stack([np.interp(np.linspace(0, d[-1], n), d, P[:, i]) for i in range(P.shape[1])], 1)


def away(q, L):
    """Distances of the pixels q from the line L."""
    a, b = L[:-1], L[1:]
    d = b - a
    t = np.clip(np.einsum('nki,ki->nk', q[:, None] - a, d) / (np.einsum('ki,ki->k', d, d) + 1e-9), 0, 1)
    v = q[:, None] - a - t[..., None] * d
    i = np.argmin((v ** 2).sum(-1), 1)
    r = v[np.arange(len(q)), i]
    n = d[i] / (np.linalg.norm(d[i], axis=1)[:, None] + 1e-9)
    e = np.where((t[np.arange(len(q)), i] % 1) == 0, 1, 0)  # past an end: the whole distance counts
    return np.where(e, np.linalg.norm(r, axis=1), r[:, 0] * -n[:, 1] + r[:, 1] * n[:, 0])


class Lines:
    def __init__(self, cams):
        self.c = {k: np.array(v) for k, v in cams.items()}

    def fit(self, start, seen, middle=False, n=8, stiff=60, ends=True, weight={}, show=''):
        P0 = even(start, n)
        u, w = np.arange(n), np.linspace(0, n - 1, 60)
        data = [(k.strip('-'), k.endswith('-'), even(q, max(12, len(q) * 2)), np.array([q[0], q[-1]], float), weight.get(k, 1)) for k, q in seen.items()]

        def curve(x):
            P = x.reshape(n, 3).copy()
            if middle:
                P[0, 0] = 0
            return P, CubicSpline(u, P)(w)

        def res(x):
            P, Q = curve(x)
            r = [stiff * np.diff(P, 2, axis=0).ravel(), 1.5 * (P - P0).ravel()]
            if middle:
                Q = np.r_[Q[:0:-1] * [-1, 1, 1], Q]
                r.append(stiff * 2 * (P[1] - P[0])[1:])  # level at the middle
            for k, m, q, e, g in data:
                L = project(self.c[k], Q * [-1, 1, 1] if m else Q)
                r.append(away(q, L) * g)
                if ends and not middle:
                    r.append((e - L[[0, -1]]).ravel() * .5 * g)
            return np.concatenate(r)
        s = least_squares(res, P0.ravel(), loss='soft_l1', f_scale=2, max_nfev=40)
        P, Q = curve(s.x)
        if show:
            Qm = np.r_[Q[:0:-1] * [-1, 1, 1], Q] if middle else Q
            print(show, {k + '-' * m: round(float(np.sqrt(np.mean(away(q, project(self.c[k], Qm * [-1, 1, 1] if m else Qm)) ** 2))), 1) for k, m, q, _, _ in data})
            print('  ', [tuple(np.round(p, 3).tolist()) for p in P])
        return Q
