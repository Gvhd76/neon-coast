"""Smooth car surfaces: one net of points over the whole side of the car, and trimmed panels cut out of it.

A Chart is a surface x(s, t) held as a dense grid (s, t are metres along the skin). Outlines are
drawn on it from the side, from the front, or straight from a photo, and become shapely polygons
in (s, t). `panel` fills such a polygon with triangles that follow the surface, and turns its edges in,
so that real gaps with real depth stand between the parts of the body.
"""
import numpy as np
import bpy  # noqa: F401  (brings mathutils along)
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
from shapely.geometry import Polygon, MultiPolygon, Point, LineString, box
from shapely.ops import unary_union
from shapely.affinity import scale
from shapely import prepared


def norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def basis(t):
    return np.stack([(1 - t) ** 3, 3 * t ** 3 - 6 * t ** 2 + 4, -3 * t ** 3 + 3 * t ** 2 + 3 * t + 1, t ** 3], -1) / 6


def spline_rows(net, us):
    """Uniform cubic B-spline along axis 0; net has one ghost before and one after."""
    n = net.shape[0] - 2
    i = np.clip(np.floor(us).astype(int), 0, n - 2)
    B = basis(us - i)
    return sum(B[:, k].reshape(-1, *[1] * (net.ndim - 1)) * net[i + k] for k in range(4))


def flip(p):
    return p * np.array([-1.0, 1, 1])


class Chart:
    def __init__(self, P, dom=None):
        """P: dense grid (nu, nv, 3); dom: mask of the cells that exist."""
        self.P = P
        self.dom = np.ones((P.shape[0] - 1, P.shape[1] - 1), bool) if dom is None else dom
        ok = np.zeros(P.shape[:2], bool)
        for a in (0, 1):
            for b in (0, 1):
                ok[a:a + self.dom.shape[0], b:b + self.dom.shape[1]] |= self.dom
        self.ok = ok
        du = np.linalg.norm(np.diff(P, axis=0), axis=2)
        dv = np.linalg.norm(np.diff(P, axis=1), axis=2)
        mu = [du[i][ok[i] & ok[i + 1]].mean() for i in range(du.shape[0])]
        mv = [dv[:, j][ok[:, j] & ok[:, j + 1]].mean() for j in range(dv.shape[1])]
        self.s = np.r_[0, np.cumsum(mu)]
        self.t = np.r_[0, np.cumsum(mv)]
        # Edges on the middle of the car: (axis, where).
        self.seam = [(0, e) for e, i in ((self.s[0], 0), (self.s[-1], -1)) if np.abs(P[i][ok[i]][:, 0]).max() < 1e-4]
        if np.abs(P[:, -1][ok[:, -1]][:, 0]).max() < 1e-4:
            self.seam.append((1, self.t[-1]))
        self.half = box(self.s[0], self.t[0], self.s[-1], self.t[-1])
        self.refresh()

    def refresh(self):
        P = self.P
        gu = np.gradient(P, axis=0)
        gv = np.gradient(P, axis=1)
        N = np.cross(gu, gv)
        for ax, at in getattr(self, 'seam', []):  # square to the middle plane of the car there
            i = 0 if at == (self.s if ax == 0 else self.t)[0] else -1
            (N[i] if ax == 0 else N[:, i])[..., 0] = 0
        self.N = norm(N)
        if hasattr(self, 'joint'):
            self.rims()
            self.blend(*self.joint)
        self._tree = None

    def rims(self):
        """Where the grid goes on without cells, the light comes from the cells that exist, not from what lies beyond."""
        P, dom = self.P, self.dom
        n = norm(np.cross(P[1:, 1:] - P[:-1, :-1], P[:-1, 1:] - P[1:, :-1])) * dom[..., None]
        sum_, cnt = np.zeros(P.shape), np.zeros(P.shape[:2], int)
        for a in (0, 1):
            for b in (0, 1):
                sum_[a:a + dom.shape[0], b:b + dom.shape[1]] += n
                cnt[a:a + dom.shape[0], b:b + dom.shape[1]] += dom
        full = np.full(cnt.shape, 4)
        full[[0, -1]] //= 2
        full[:, [0, -1]] //= 2
        at = (cnt > 0) & (cnt < full)
        sum_[np.abs(P[..., 0]) < 1e-4, 0] = 0  # (square to the middle plane of the car)
        self.N[at] = norm(sum_[at])

    def blend(self, i, j, n, cu, cv, deep=.45):
        """One light over the line where the cabin ends on the tail (net.join): both sides turn to the mean of their normals."""
        N, a, v = self.N, np.arange(self.N.shape[0] - i) / cu, np.arange(n + 1) / cv
        A, B = N[i:, j].copy(), N[i, j:j + n + 1].copy()
        put = lambda x, xp, F: np.stack([np.interp(x, xp, F[:, k]) for k in range(3)], 1)
        dA, dB = (put(a, v, B) - A) / 2, (put(v, a, A) - B) / 2
        f = lambda m: (lambda x: x * x * (3 - 2 * x))(1 - np.arange(m + 1) / m)[:, None]
        ka, kb = int(cv * deep), int(cu * deep)
        N[i:, j - ka:j + 1] += f(ka)[::-1][None] * dA[:, None]
        N[i - kb:i + 1, j:j + n + 1] += f(kb)[::-1][:, None] * dB[None]
        self.N = norm(N)

    @property
    def tree(self):
        if self._tree is None:
            nu, nv = self.P.shape[:2]
            V = [Vector(p) for p in self.P.reshape(-1, 3)]
            I, J = np.nonzero(self.dom)
            q = np.stack([I * nv + J, (I + 1) * nv + J, (I + 1) * nv + J + 1, I * nv + J + 1], 1)
            self._quads = np.stack([I, J], 1)
            self._tree = BVHTree.FromPolygons(V, q.tolist())
        return self._tree

    def _uv(self, p, face):
        i, j = self._quads[face]
        a, b, c, d = self.P[i, j], self.P[i + 1, j], self.P[i + 1, j + 1], self.P[i, j + 1]
        u = v = 0.5
        p = np.asarray(p)
        for _ in range(8):
            q = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * u * v + d * (1 - u) * v
            U = (b - a) * (1 - v) + (c - d) * v
            V = (d - a) * (1 - u) + (c - b) * u
            M = np.stack([U, V], 1)
            e = np.linalg.lstsq(M, p - q, rcond=None)[0]
            u, v = np.clip(u + e[0], -0.2, 1.2), np.clip(v + e[1], -0.2, 1.2)
        return self.s[i] + (self.s[i + 1] - self.s[i]) * u, self.t[j] + (self.t[j + 1] - self.t[j]) * v

    def cast(self, o, d):
        """(s, t) where the ray meets the surface; where it misses, the nearest place beside it."""
        d = np.asarray(d, float) / np.linalg.norm(d)
        hit = self.tree.ray_cast(Vector(o), Vector(d))
        if hit[0] is None:
            best = None
            o = np.asarray(o, float)
            T = np.linspace(0, 40, 400) if np.linalg.norm(o) > 8 else np.linspace(0, 12, 400)
            for t in T:
                q = self.tree.find_nearest(Vector(o + d * t))
                if best is None or q[3] < best[3]:
                    best = q
            hit = best
        return self._uv(hit[0], hit[2])

    def near(self, p):
        q = self.tree.find_nearest(Vector(p))
        return self._uv(q[0], q[2])

    def side(self, z, y):
        return self.cast((3, y, z), (-1, 0, 0))

    def front(self, x, y):
        return self.cast((x, y, 5), (0, 0, -1))

    def back(self, x, y):
        return self.cast((x, y, -5), (0, 0, 1))

    def top(self, x, z):
        return self.cast((x, 4, z), (0, -1, 0))

    def at(self, st, G=None):
        """Bilinear lookup of the grid (or of another one of its shape) at (s, t)."""
        G = self.P if G is None else G
        st = np.atleast_2d(st)
        fi = np.interp(st[:, 0], self.s, np.arange(len(self.s)))
        fj = np.interp(st[:, 1], self.t, np.arange(len(self.t)))
        i = np.clip(fi.astype(int), 0, len(self.s) - 2)
        j = np.clip(fj.astype(int), 0, len(self.t) - 2)
        a, b = (fi - i)[:, None], (fj - j)[:, None]
        return G[i, j] * (1 - a) * (1 - b) + G[i + 1, j] * a * (1 - b) + G[i + 1, j + 1] * a * b + G[i, j + 1] * (1 - a) * b

    def normal(self, st):
        return norm(self.at(st, self.N))

    def whole(self):
        """The existing part of the surface as a polygon."""
        boxes = []
        nu, nv = self.dom.shape
        for j in range(nv):  # runs of cells, row by row, merged where equal
            I = np.nonzero(self.dom[:, j])[0]
            if len(I):
                boxes.append((I[0], I[-1] + 1, j))
        out = []
        k = 0
        while k < len(boxes):
            m = k
            while m + 1 < len(boxes) and boxes[m + 1][:2] == boxes[k][:2]:
                m += 1
            out.append(box(self.s[boxes[k][0]], self.t[boxes[k][2]], self.s[boxes[k][1]], self.t[boxes[m][2] + 1]))
            k = m + 1
        return unary_union([b.buffer(1e-6, join_style=2) for b in out]).buffer(-1e-6, join_style=2)

    def push(self, d):
        """Raises the surface along its normal by the grid d (metres)."""
        self.P = self.P + self.N * d[..., None]
        self.refresh()


def smooth(pts, step=0.02, closed=False):
    """Curve through points; a point given as (a, b, 0) is a sharp corner."""
    n = len(pts)
    Q = [np.array(p[:2], float) for p in pts]
    sharp = [len(p) > 2 for p in pts]
    out = []
    for i in range(n if closed else n - 1):
        p1, p2 = Q[i], Q[(i + 1) % n]
        p0 = Q[i - 1] if (i > 0 or closed) and not sharp[i] else p1 - (p2 - p1)
        p3 = Q[(i + 2) % n] if (i + 2 < n or closed) and not sharp[(i + 1) % n] else p2 + (p2 - p1)
        l = np.linalg.norm(p2 - p1)
        if l < 1e-9:
            continue
        # Tangents scaled to the chord (centripetal enough for hand-read points).
        m1 = (p2 - p0) / max(np.linalg.norm(p2 - p0), 1e-9) * l
        m2 = (p3 - p1) / max(np.linalg.norm(p3 - p1), 1e-9) * l
        for t in np.arange(0, 1, min(1, step / l)):
            out.append((2 * t ** 3 - 3 * t ** 2 + 1) * p1 + (t ** 3 - 2 * t ** 2 + t) * m1 + (-2 * t ** 3 + 3 * t ** 2) * p2 + (t ** 3 - t ** 2) * m2)
    if not closed:
        out.append(Q[-1])
    return np.array(out)


def rounded(poly, r):
    """Corners of a polygon rounded, both ways."""
    return poly.buffer(-r).buffer(2 * r).buffer(-r)


def polys(g):
    if g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [p for p in g.geoms if isinstance(p, Polygon) and p.area > 1e-5]


class Mesh:
    """Triangles with their own normals, colours and kind of surface (see VehicleModels.js: surfClass)."""

    def __init__(self):
        self.pos, self.nor, self.col, self.surf, self.tri, self.n = [], [], [], [], [], 0

    def add(self, P, N, T, color, surf):
        P, N, T = np.asarray(P, float), np.asarray(N, float), np.asarray(T, int)
        if not len(T):
            return
        # Wind the triangles the way their normals look.
        g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        turn = np.einsum('ij,ij->i', g, N[T].sum(1)) < 0
        T = T.copy()
        T[turn] = T[turn][:, [0, 2, 1]]
        self.pos.append(P)
        self.nor.append(norm(N))
        c = np.asarray(color, float)
        self.col.append(np.broadcast_to(c, (len(P), 3)).copy() if c.ndim == 1 else c)
        self.surf.append(np.full(len(P), float(surf)) if np.isscalar(surf) else np.asarray(surf, float))
        self.tri.append(T + self.n)
        self.n += len(P)

    def merge(self, o, flipped=False, move=(0, 0, 0)):
        if not o.n:
            return
        P, N, C, S, T = o.arrays()
        if flipped:
            P, N, T = flip(P), flip(N), T[:, [0, 2, 1]]
        self.pos.append(P + np.array(move)); self.nor.append(N); self.col.append(C); self.surf.append(S); self.tri.append(T + self.n)
        self.n += len(P)

    def arrays(self):
        if not self.n:
            return np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3)), np.zeros(0), np.zeros((0, 3), int)
        P, N, C, S, T = (np.concatenate(a) for a in (self.pos, self.nor, self.col, self.surf, self.tri))
        none = np.linalg.norm(N, axis=1) < .5
        if none.any():  # (Points that were given no direction take that of the triangles they belong to.)
            t = T[none[T].any(1)]
            f, sum_ = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]), np.zeros_like(P)
            for k in range(3):
                np.add.at(sum_, t[:, k], f)
            d = np.linalg.norm(sum_, axis=1)
            N = np.where((none & (d > 0))[:, None], sum_ / np.maximum(d, 1e-30)[:, None], N)
        return P, N, C, S, T

    @property
    def tris(self):
        return sum(len(t) for t in self.tri)


def interior(chart, poly, big, small, bend, lines=True):
    """Points inside: close together where the surface turns, far apart where it is flat."""
    x0, y0, x1, y1 = poly.bounds
    P = prepared.prep(poly.buffer(-small * 0.35))
    # One set of rows and one of columns for the whole panel, so that reflections run on unbroken.
    n = 48
    S, T = np.linspace(x0, x1, n), np.linspace(y0, y1, n)
    G = np.stack(np.meshgrid(S, T, indexing='ij'), -1).reshape(-1, 2)
    N = chart.normal(G).reshape(n, n, 3)
    I = np.array([P.contains(Point(p)) for p in G]).reshape(n, n)

    def lines_at(N, I, X):
        turn = np.arccos(np.clip((N[1:] * N[:-1]).sum(-1), -1, 1)) * (I[1:] & I[:-1])
        some = [np.percentile(r[r > 0], 85) if (r > 0).any() else 0.0 for r in turn]
        d = np.diff(X)
        w = np.r_[0, np.cumsum(np.clip(np.array(some) / bend, d / big, d / (small * 0.6)))]
        k = max(1, int(np.ceil(w[-1])))
        return np.interp(np.arange(k + 1) * w[-1] / k, w, X)

    out = [(a, b) for a in lines_at(N, I, S) for b in lines_at(N.transpose(1, 0, 2), I.T, T)]
    if lines and small < 0.1:  # along creases the triangles follow the crease
        G = [np.array(l[:: 1 if small < 0.035 else 2]) for l in getattr(chart, 'creases', [])]
        if G:
            F = np.concatenate(G)
            out = [p for p in out if np.hypot(*(F - p).T).min() > small * 0.55 and not quiet(chart, p)]
            out += [tuple(p) for p in F]
            if getattr(chart, 'close', 0):  # (the rows of a fold run up to the very edge of the panel)
                at_edge = prepared.prep(poly.buffer(-chart.close).difference(poly.buffer(-small * 0.34)))
                rim = [tuple(p) for p in F if at_edge.contains(Point(p))]
                return [p for p in out if P.contains(Point(p))] + rim + ([p for p in getattr(chart, 'middle', []) if prepared.prep(poly.buffer(-.001)).contains(Point(p))])
    near = prepared.prep(poly.buffer(-.001))  # (points right beside the middle of the car)
    return [p for p in out if P.contains(Point(p))] + ([p for p in getattr(chart, 'middle', []) if near.contains(Point(p))] if lines and small < .1 else [])


def quiet(chart, p):
    """Bands along folds that have their own even rows of points: a point more there would only make a dent in the light."""
    return any(u[0] < p[0] < u[-1] and np.interp(p[0], u, a) < p[1] < np.interp(p[0], u, b) for u, a, b in getattr(chart, 'quiet', [])) or any(g.contains(Point(p)) for g in getattr(chart, 'still', []))


def fill(poly, inner, rows=()):
    """Triangulates a polygon with holes and extra points: (points, triangles). rows: lines of those points whose neighbours
    stay joined (points far apart in rows close together: a point beside them would otherwise reach across the row)."""
    V, E = [], []
    for ring in [poly.exterior, *poly.interiors]:
        c = np.array(ring.coords)[:-1]
        k = len(V)
        V += [tuple(p) for p in c]
        E += [(k + i, k + (i + 1) % len(c)) for i in range(len(c))]
    if len(rows):
        at = {(round(p[0], 6), round(p[1], 6)): len(V) + i for i, p in enumerate(inner)}
        room = prepared.prep(poly)
        for r in rows:
            for a, b in zip(r[:-1], r[1:]):
                i, j = (at.get((round(p[0], 6), round(p[1], 6))) for p in (a, b))
                if i is not None and j is not None and i != j and room.contains(LineString([a, b])):
                    E.append((i, j))
    V += inner
    vs, _, fs, *_ = delaunay_2d_cdt([Vector(v) for v in V], E, [], 0, 1e-6)
    vs = np.array([tuple(v) for v in vs])
    P = prepared.prep(poly)
    T = [f for f in fs if P.contains(Point(vs[list(f)].mean(0)))]
    return vs, np.array(T, int).reshape(-1, 3)


def filled(chart, poly, q):
    """A region filled so that light runs over it as over the surface itself: wherever the normal half-way along
    an edge is not the one between its ends, there is another point."""
    inner = interior(chart, poly, q.big, q.small, q.bend)
    rows = getattr(chart, 'tied', ())
    V, T = fill(poly, inner, rows)
    for _ in range(4 if q.shine else 0):
        if not len(T):
            break
        E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), axis=1)
        E, k = np.unique(E, axis=0, return_counts=True)
        E = E[k == 2]
        A, B = V[E[:, 0]], V[E[:, 1]]
        M = (A + B) / 2
        N = norm(chart.normal(A) + chart.normal(B))
        off = np.arccos(np.clip((N * chart.normal(M)).sum(1), -1, 1))
        l = np.linalg.norm(A - B, axis=1)
        bad = np.nonzero((off > q.shine) & (l > 0.016))[0]
        bad = np.array([i for i in bad if not quiet(chart, M[i])], int)
        if not len(bad):
            break
        new = []
        for i in bad[np.argsort(-off[bad])]:  # the worst first, and none beside another
            if not new or np.hypot(*(np.array(new) - M[i]).T).min() > max(0.008, l[i] * 0.4):
                new.append(M[i])
        inner = inner + [tuple(p) for p in new]
        V, T = fill(poly, inner, rows)
    return V, T


class Quality:
    def __init__(self, big, small, bend, tol, lips=2, gap=0.0022, shine=0):
        self.big, self.small, self.bend, self.tol, self.lips, self.gap, self.shine = big, small, bend, tol, lips, gap, shine


def resample(ring, tol, most):
    """A closed outline with no more points than its shape needs."""
    c = np.array(Polygon(ring).simplify(tol).exterior.coords)
    out = [c[0]]
    for a, b in zip(c[:-1], c[1:]):
        k = int(np.ceil(np.linalg.norm(b - a) / most))
        out += [a + (b - a) * i / k for i in range(1, k + 1)]
    return np.array(out)


def seams(chart, region):
    """The region together with its reflections in the middle of the car, so that shrinking leaves that edge alone."""
    out = [region]
    for ax, at in chart.seam:
        g = unary_union(out)
        out.append(scale(g, xfact=-1 if ax == 0 else 1, yfact=1 if ax == 0 else -1, origin=(at, at)))
    return unary_union([g.buffer(1e-4) for g in out]).buffer(-1e-4, join_style=2)


def shrink(chart, region, d):
    """Pulls the outline in by d, except along the middle of the car."""
    region = seams(chart, region)
    if not hasattr(chart, 'joint'):
        return region.buffer(-d, join_style=1, quad_segs=3).intersection(chart.half)
    # (Where the cabin ends on the tail the skin goes on round the bend: no gap there either.)
    i, j = chart.joint[:2]
    e, b, o = chart.s[i], chart.t[j], 1.5 * d
    wide = [region]
    for line, dx, dy in ((LineString([(e, b), (e, 99)]), o, 0), (LineString([(e, b), (99, b)]), 0, o)):
        for g in getattr(region.buffer(2e-4).intersection(line), 'geoms', [region.buffer(2e-4).intersection(line)]):
            if g.length > 1e-3:
                x0, y0, x1, y1 = g.bounds
                wide.append(box(x0 - (1e-3 if dx else 0), y0 - (1e-3 if dy else 0), x1 + dx, y1 + dy))
    return unary_union(wide).buffer(-d, join_style=1, quad_segs=3).intersection(chart.half).intersection(region.buffer(1e-6))


def follow(chart, c, q):
    """More points on an outline where the surface bends under it."""
    c = np.asarray(c)
    for _ in range(4):
        a, b = c[:-1], c[1:]
        m = (a + b) / 2
        A, B, M = chart.at(a), chart.at(b), chart.at(m)
        l = np.linalg.norm(b - a, axis=1)
        off = np.linalg.norm(M - (A + B) / 2, axis=1)
        turn = np.arccos(np.clip(np.einsum('ij,ij->i', chart.normal(a), chart.normal(b)), -1, 1))
        cut = ((off > q.tol) | (turn > q.bend * 1.6)) & (l > q.small * 0.8)
        if q.shine:
            mid = np.arccos(np.clip((norm(chart.normal(a) + chart.normal(b)) * chart.normal(m)).sum(1), -1, 1))
            cut |= (mid > q.shine) & (l > 0.02)
        if not cut.any():
            break
        out = []
        for i in range(len(a)):
            out.append(a[i])
            if cut[i]:
                out.append(m[i])
        c = np.array(out + [c[-1]])
    return c


def dense(chart, c):
    """Beside folds an outline has its points as close as the rows of the fold: (region, distance) in chart.dense."""
    for region, d in getattr(chart, 'dense', []):
        g, out = prepared.prep(region), [c[0]]
        for a, b in zip(c[:-1], c[1:]):
            k = int(np.ceil(np.linalg.norm(b - a) / d)) if g.contains(Point((a + b) / 2)) else 1
            out += [a + (b - a) * i / k for i in range(1, k + 1)]
        c = np.array(out)
    return c


def tidy(p, q, chart=None):
    f = (lambda c: dense(chart, follow(chart, c, q))) if chart else (lambda c: c)
    e = f(resample(p.exterior.coords, q.tol, q.big))
    h = [f(resample(r.coords, q.tol, q.big)) for r in p.interiors if Polygon(r).area > 2e-5]
    out = Polygon(e, h).buffer(0)
    if hasattr(chart, 'joint'):
        out = unary_union([Polygon(meet(chart, g.exterior.coords), [r.coords for r in g.interiors]) for g in polys(out)])
    return out


def meet(ch, c, step=4):
    """Along the bend where the cabin ends on the tail (net.join) both sides get their points at the very same places."""
    i, j, _, cu, cv = ch.joint
    e, b = ch.s[i], ch.t[j]
    c = np.array(c)[:-1]
    A = (np.abs(c[:, 0] - e) < .0012) & (c[:, 1] > b - .0012)
    B = (np.abs(c[:, 1] - b) < .0012) & (c[:, 0] > e - .0012)
    kA = np.interp(c[:, 1], ch.t[j:], np.arange(len(ch.t) - j) / cv) * step
    kB = np.interp(c[:, 0], ch.s[i:], np.arange(len(ch.s) - i) / cu) * step
    at = {'A': lambda k: (e, np.interp(k / step * cv, np.arange(len(ch.t) - j), ch.t[j:])), 'B': lambda k: (np.interp(k / step * cu, np.arange(len(ch.s) - i), ch.s[i:]), b)}
    n, out = len(c), []
    for a in range(n):
        z = (a + 1) % n
        for on, k, w in ((A, kA, 'A'), (B, kB, 'B')):
            if on[a] and on[z] and abs(k[a] - k[z]) > 1e-6:
                lo, hi = sorted((k[a], k[z]))
                ks = [x for x in np.arange(np.ceil(lo), np.floor(hi) + 1) if lo + .02 < x < hi - .02]
                ks = ks if k[a] < k[z] else ks[::-1]
                inner = on[a - 1] and abs(k[a] - round(k[a])) > .02
                out += ([] if inner else [tuple(c[a])]) + [at[w](x) for x in ks]
                break
        else:
            on, k = (A, kA) if A[a] else (B, kB)
            if not (on[a] and on[a - 1] and on[z] and abs(k[a] - round(k[a])) > .02):
                out.append(tuple(c[a]))
    return out


def mixed(base, region, color):
    """A colour that is another one inside a region (for the turned-in edges of a painted panel)."""
    P = prepared.prep(region.buffer(1e-4))

    def f(V, at):
        C = np.array(np.broadcast_to(base(V, at) if callable(base) else np.asarray(base, float), (len(V), 3)))
        C[[P.contains(Point(v)) for v in V]] = color
        return C
    return f


def panel(out, chart, region, q, color, surf=1, lift=0.0, depth=0.012, lip=True, open_at=None, edge=None, back=False, field=None, paints=()):
    """Fills a region of the chart. lift: height over the surface; lip: turn its edges in by `depth`.

    open_at(points) -> mask of outline points whose edge stays as it is (where the panel goes on
    elsewhere, as on the middle of the car). edge: colour of the turned-in part. paints: [(region, colour, surf)]
    of the same panel in another paint."""
    for p in polys(region):
        p = tidy(p, q, chart)
        for p in polys(p):
            pieces, rest, hue = [], p, color
            for r, c2, s2 in paints:
                r = unary_union([tidy(g, q, chart) for g in polys(r)]) if r.intersects(p) else r
                over = rest.intersection(r)
                if over.is_empty or over.area < 1e-6:
                    continue
                pieces += [(g, c2, s2) for g in polys(over)]
                rest = rest.difference(r)
                hue = mixed(hue, r, c2)
            pieces += [(g, color, surf) for g in polys(rest)] if pieces else [(p, color, surf)]
            for g, c1, s1 in pieces:
                V, T = filled(chart, g, q)
                if not len(T):
                    continue
                N = chart.normal(V)
                h = lift if field is None else lift + field(V)[:, None]
                P = chart.at(V) + N * h
                if getattr(q, 'coarse', False):  # so few points: where one falls into a sharp bend, its light would run over the whole panel
                    N = steady(P, N, T)
                out.add(P, -N if back else N, T, c1(V, P) if callable(c1) else c1, s1)
            if not lip:
                continue
            for k, ring in enumerate([p.exterior, *p.interiors]):
                c = np.array(ring.coords)[:-1]
                a = Polygon(c)
                if not a.exterior.is_ccw:
                    c = c[::-1]
                sign = 1 if k == 0 else -1
                lips(out, chart, c, sign, lift, depth, hue if edge is None else edge, surf, q.lips, open_at)


def steady(P, N, T, most=.94):
    """The normals of a coarse panel: those of its own triangles wherever the surface's differ too much from them."""
    g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    g *= np.where(np.einsum('ij,ij->i', g, N[T].sum(1)) < 0, -1, 1)[:, None]
    M = np.zeros_like(P)
    for k in range(3):
        np.add.at(M, T[:, k], g)
    M[np.abs(P[:, 0]) < 1e-4, 0] = 0
    M = norm(M)
    return np.where((np.einsum('ij,ij->i', M, norm(N)) < most)[:, None], M, N)


def lips(out, chart, c, sign, lift, depth, color, surf, rings, open_at=None, gloom=0.12):
    P = chart.at(c)
    N = chart.normal(c)
    P = P + N * lift
    d = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    O = norm(np.cross(d, N)) * sign
    # (Points away from the filled side.)
    probe = chart.at(c + 0.002 * sign * np.stack([(np.roll(c, -1, 0) - np.roll(c, 1, 0))[:, 1], -(np.roll(c, -1, 0) - np.roll(c, 1, 0))[:, 0]], 1) / np.maximum(np.linalg.norm(np.roll(c, -1, 0) - np.roll(c, 1, 0), axis=1, keepdims=True), 1e-9)) + N * lift
    if np.einsum('ij,ij->i', probe - P, O).sum() < 0:
        O = -O
    e = min(0.0016, depth / 3) if depth > 0 else 0.0016
    R = [(P, N)]
    if rings > 1:
        R.append((P + O * e - N * e, norm(N + O)))
    R.append((P + O * e - N * depth, O))
    n = len(c)
    skip = open_at(c) if open_at else chart.at(c)[:, 0] < 2e-4
    I = np.arange(n)
    J = (I + 1) % n
    keep = ~(skip[I] & skip[J])
    I, J = I[keep], J[keep]
    for a in range(len(R) - 1):
        (P0, N0), (P1, N1) = R[a], R[a + 1]
        if a == len(R) - 2 and rings > 1:
            N0 = norm(N0 * 0.4 + O)
        T = np.concatenate([np.stack([I, J, J + n], 1), np.stack([I, J + n, I + n], 1)])
        C = np.asarray(color if not callable(color) else color(np.concatenate([c, c]), np.concatenate([P0, P1])), float)
        C = np.broadcast_to(C, (2 * n, 3)).copy()
        if a == len(R) - 2:  # it is dark down in a gap
            C[n:] *= gloom
        out.add(np.concatenate([P0, P1]), np.concatenate([N0, N1]), T, C, surf(np.concatenate([P0, P1])) if callable(surf) else surf)


def tube(out, path, r, color, surf, sides=6, closed=False, flat=1.0, up=None):
    """A round bar along a path of 3D points."""
    P = np.asarray(path, float)
    n = len(P)
    d = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else norm(np.gradient(P, axis=0))
    u = np.tile(np.array([0, 1.0, 0]) if up is None else np.asarray(up, float), (n, 1)) if up is None or np.ndim(up) == 1 else np.asarray(up)
    a = norm(np.cross(d, u))
    b = norm(np.cross(a, d))
    A = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    r = np.broadcast_to(r, n)
    V = (P[:, None] + (a[:, None] * np.cos(A)[None, :, None] + b[:, None] * np.sin(A)[None, :, None] * flat) * r[:, None, None]).reshape(-1, 3)
    N = norm(a[:, None] * np.cos(A)[None, :, None] * flat + b[:, None] * np.sin(A)[None, :, None]).reshape(-1, 3)
    T = []
    for i in range(n if closed else n - 1):
        k = (i + 1) % n
        for j in range(sides):
            m = (j + 1) % sides
            T += [(i * sides + j, k * sides + j, k * sides + m), (i * sides + j, k * sides + m, i * sides + m)]
    out.add(V, N, T, color, surf)


def slab(out, c, size, color, surf, M=None):
    """A box with softly turned edges."""
    c, h = np.asarray(c, float), np.asarray(size, float) / 2
    for ax in range(3):
        for sd in (1, -1):
            u, v = [(1, 2), (2, 0), (0, 1)][ax]
            P = np.zeros((4, 3))
            P[:, ax] = sd * h[ax]
            P[:, u] = np.array([-1, 1, 1, -1]) * h[u]
            P[:, v] = np.array([-1, -1, 1, 1]) * h[v]
            N = np.zeros((4, 3))
            N[:, ax] = sd
            if M is not None:
                P, N = P @ np.asarray(M).T, N @ np.asarray(M).T
            out.add(P + c, N, [(0, 1, 2), (0, 2, 3)], color, surf)


def superblob(out, c, axes, size, color, surf, n=10, m=6, e=0.5, half=False):
    """A softly squared solid: axes = three unit vectors, size = half lengths along them."""
    A = np.asarray(axes, float)
    a = np.linspace(-np.pi, np.pi, 2 * n + 1)
    b = np.linspace(0 if half else -np.pi / 2, np.pi / 2, m + 1)
    f = lambda v, k: np.sign(v) * np.abs(v) ** k
    ca, sa, cb, sb = f(np.cos(a), e), f(np.sin(a), e), f(np.cos(b), e), f(np.sin(b), e)
    L = np.stack([np.outer(cb, ca), np.outer(cb, sa), np.repeat(sb[:, None], len(a), 1)], -1)
    G = L * np.asarray(size, float)
    P = G @ A + np.asarray(c, float)
    ch = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    R = (G / np.asarray(size, float) ** 2) @ A
    N = np.where(np.linalg.norm(ch, axis=2, keepdims=True) > 1e-10, ch, R)
    N[np.einsum('ijk,ijk->ij', N, R) < 0] *= -1
    N = norm(N)
    N[:, -1] = N[:, 0] = norm(N[:, 0] + N[:, -1])
    w = len(a)
    I, J = np.meshgrid(np.arange(len(b) - 1), np.arange(w - 1), indexing='ij')
    q = (I * w + J).ravel()
    T = np.concatenate([np.stack([q, q + 1, q + w + 1], 1), np.stack([q, q + w + 1, q + w], 1)])
    V = P.reshape(-1, 3)
    T = T[np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1) > 1e-10]
    out.add(V, N.reshape(-1, 3), T, color, surf)


def revolve(out, c, axis, profile, color, surf, segs=20, squash=(1, 1)):
    """Turned shape: profile of (radius, height along the axis[, colour, surf]); smooth between points.
    A profile that runs along the axis from below to above faces outwards; run the other way, it is a bowl."""
    d = norm(np.asarray(axis, float))
    u = norm(np.cross([0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0], d))
    v = np.cross(d, u)
    p = np.array([q[:2] for q in profile], float)
    A = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    dirs = np.cos(A)[:, None] * u * squash[0] + np.sin(A)[:, None] * v * squash[1]
    for i in range(len(p) - 1):
        a, b = p[i], p[i + 1]
        t = (b - a) / max(np.linalg.norm(b - a), 1e-9)
        n = np.array([t[1], -t[0]])
        P0 = np.asarray(c) + dirs * a[0] + d * a[1]
        P1 = np.asarray(c) + dirs * b[0] + d * b[1]

        def nn(k):  # the normal at a point of the profile: shared with its neighbour where the bend is soft
            w = n.copy()
            for q0, q1 in ((k - 1, k), (k, k + 1)):
                if 0 <= q0 and q1 < len(p) and (q0, q1) != (i, i + 1):
                    t2 = (p[q1] - p[q0]) / max(np.linalg.norm(p[q1] - p[q0]), 1e-9)
                    m = np.array([t2[1], -t2[0]])
                    if m @ n > 0.6:
                        w = w + m
            return w
        N0, N1 = nn(i), nn(i + 1)
        N = np.concatenate([dirs * N0[0] + d * N0[1], dirs * N1[0] + d * N1[1]])
        N[np.linalg.norm(N, axis=1) < 1e-9] = d
        k = np.arange(segs)
        j = (k + 1) % segs
        T = []
        if b[0] > 1e-6:
            T.append(np.stack([k, k + segs, j + segs], 1))
        if a[0] > 1e-6:
            T.append(np.stack([k, j + segs, j], 1))
        q = profile[i + 1]
        out.add(np.concatenate([P0, P1]), N, np.concatenate(T), q[2] if len(q) > 2 else color, q[3] if len(q) > 3 else surf)
