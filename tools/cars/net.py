"""The net of measured points over half a car, and the smooth surface through it.

Columns run round the car from the middle of the nose (0) to the middle of the tail (last); rows from
under the sills up to the belt line (BELT) and, for the columns of the cabin (C0..C1), on over the side
windows and the roof to the middle of the car.
"""
import numpy as np
from surface import Chart, spline_rows

CELLS_U, CELLS_V = 22, 36


def complete(net, known, fold=None):
    """Ghost points round the known ones, so that the surface ends on them.

    fold: (column, row) behind and over which the surface goes on as the columns before it do, not as the rows under it."""
    nc, nr = known.shape
    G = np.full((nc + 2, nr + 2, 3), np.nan)
    G[1:-1, 1:-1][known] = net[known]
    # The other half of the car.
    G[0] = G[2] * [-1, 1, 1]
    G[-1] = G[-3] * [-1, 1, 1]
    top = [i for i in range(nc) if known[i, nr - 1]]
    for i in top:
        G[i + 1, -1] = G[i + 1, -3] * [-1, 1, 1]
    for _ in range(3):
        for i in range(nc + 2):
            for j in range(nr + 2):
                if not np.isnan(G[i, j, 0]):
                    continue
                on = fold and i > fold[0] + 1 and j > fold[1] + 1
                for a, b in ((-1, 0), (0, -1), (0, 1), (1, 0)) if on else ((0, -1), (0, 1), (1, 0), (-1, 0)):
                    p, q = (i + a, j + b), (i + 2 * a, j + 2 * b)
                    if all(0 <= x[0] < nc + 2 and 0 <= x[1] < nr + 2 for x in (p, q)) and not np.isnan(G[p][0]) and not np.isnan(G[q][0]):
                        G[i, j] = 2 * G[p] - G[q]
                        break
    for i in {i + d for i in top for d in (0, 1, 2)}:  # (their neighbours too)
        G[i, -2, 0] = 0
        G[i, -1] = G[i, -3] * [-1, 1, 1]
    return np.nan_to_num(G)


def limit(G):
    w = np.array([1, 4, 1]) / 6
    H = sum(w[k] * G[k:G.shape[0] - 2 + k] for k in range(3))
    return sum(w[k] * H[:, k:H.shape[1] - 2 + k] for k in range(3))


def surface(cols, belt, c0, c1, rounds=6, damp=0.9, cu=CELLS_U, cv=CELLS_V, fold=False):
    """cols: for every column a list of (x, y, z) from the bottom row up. fold: the cabin ends in a sharp bend on the tail
    (a rear window in a tailgate): it is laid through the points on its own, so that it doesn't swing over before the bend."""
    nr = max(len(c) for c in cols)
    nc = len(cols)
    want = np.zeros((nc, nr, 3))
    known = np.zeros((nc, nr), bool)
    for i, c in enumerate(cols):
        want[i, :len(c)] = c
        known[i, :len(c)] = True
    us = np.linspace(0, nc - 1, (nc - 1) * cu + 1)
    vs = np.linspace(0, nr - 1, (nr - 1) * cv + 1)

    def through(at):
        net = want.copy()
        for _ in range(rounds):
            net[known] += damp * (want - limit(complete(net, known, at)))[known]
        G = complete(net, known, at)
        return np.swapaxes(spline_rows(np.swapaxes(spline_rows(G, us), 0, 1), vs), 0, 1), G
    P, G = through(None)
    if fold:
        b = belt * cv
        A = through((c1, belt))[0]
        k = np.clip(1 - np.arange(A.shape[1] - b) / cv, 0, 1)[None, :, None]
        P[:, b:] = A[:, b:] + (P[:, b] - A[:, b])[:, None] * k * k * (3 - 2 * k)
    dom = np.zeros((P.shape[0] - 1, P.shape[1] - 1), bool)
    dom[:, :belt * cv] = True
    dom[c0 * cu:c1 * cu, belt * cv:] = True
    ch = Chart(P, dom)
    ch.u = lambda c: float(ch.s[int(round(c * cu))])
    ch.v = lambda r: float(ch.t[int(round(r * cv))])
    ch.cu, ch.cv = cu, cv
    ch.miss = np.linalg.norm((want - limit(G)), axis=2) * known
    return ch


def join(ch, c, r):
    """Where the cabin ends on the very points on which the tail begins (column c over row r = row r behind column c, as on
    a hatchback under its rear window), both edges are brought onto one line."""
    cu, cv, P = ch.cu, ch.cv, ch.P.copy()
    n = min(P.shape[1] - 1 - r * cv, (P.shape[0] - 1 - c * cu) * cv // cu)
    v = np.arange(n + 1)
    A = P[c * cu:, r * cv]
    B = P[c * cu, r * cv:r * cv + n + 1]
    a = np.arange(len(A)) / cu
    B_at = np.stack([np.interp(a, v / cv, B[:, k]) for k in range(3)], 1)
    A_at = np.stack([np.interp(v / cv, a, A[:, k]) for k in range(3)], 1)
    w = lambda m: (lambda x: x * x * (3 - 2 * x))(np.arange(m + 1) / m)[:, None]
    P[c * cu:, (r - 1) * cv:r * cv + 1] += (w(cv)[None] * ((B_at - A) / 2)[:, None])
    P[(c - 1) * cu:c * cu + 1, r * cv:r * cv + n + 1] += w(cu)[:, None] * ((A_at - B) / 2)[None]
    P[-1, :, 0] = P[:, -1, 0] = 0  # (the middle of the car)
    out = Chart(P, ch.dom)
    out.u, out.v, out.cu, out.cv, out.miss = lambda x: float(out.s[int(round(x * cu))]), lambda x: float(out.t[int(round(x * cv))]), cu, cv, ch.miss
    out.joint = c * cu, r * cv, n, cu, cv
    out.refresh()
    return out


def lid(front, side, back, mid, n=60, m=90, power=3.0, fade=1.0, rise=1.0, even=0, level=0):
    """Bonnet or boot lid between three edges and its middle line.

    front, back: points from the middle outwards; side: from front to back; mid: the middle line.
    fade: how soon the shape of the front edge gives way to the plain lid (1: evenly, to the very end);
    rise: how late that of the back edge comes in; even: the points of front and back stand evenly across the car rather than
    along the edge (an edge that turns back along the car near its end would otherwise fold the lid over itself);
    level: over what part of the width the lid runs out level in the middle of the car (0: as the edges have it)."""
    def res(p, k, even=0):
        p = np.asarray(p, float)
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        if even:
            s = (1 - even) * s / s[-1] + even * np.maximum.accumulate(p[:, 0]) / p[:, 0].max()
        t = np.linspace(0, s[-1], k)
        return np.stack([np.interp(t, s, p[:, i]) for i in range(3)], 1)
    F, B, S, M = res(front, n, even), res(back, n, even), res(side, m), res(mid, m)
    a = np.linspace(0, 1, n)[:, None, None]
    b = np.linspace(0, 1, m)[None, :, None]
    ru = (1 - a) * M[None] + a * S[None]
    f, g = (1 - b) ** fade, b ** rise
    rv = f * F[:, None] + g * B[:, None]
    rr = (1 - a) * f * M[0] + a * f * S[0] + (1 - a) * g * M[-1] + a * g * S[-1]
    P = ru + rv - rr
    # Across the car it stays flat in the middle and falls towards the edge.
    k = a[..., 0]
    P[..., 1] += (M[None, :, 1] - S[None, :, 1]) * (k - k ** power) * np.sin(np.pi * np.clip(b[..., 0], 0, 1)) ** 0.5
    if level:
        P[..., 1] -= (P[1, :, 1] - P[0, :, 1])[None] / k[1, 0] * k * np.clip(1 - k / level, 0, 1) ** 2
    return Chart(P)
