"""Pieces motorcycles are made of. Unlike a car (one skin, half of it mirrored) a motorcycle is many small things:
lofts for tank and seat, bent tubes, castings with fins, shells over the wheels, spoked wheels.
Frame: origin on the ground between the axles, x to the rider's left, y up, z forwards; metres.

Parts of a bike: body, fork (turns with the bars), lens (lit area of the headlamp), glass (body) and forkglass,
brake (lit tail lamp), blink (left turn signals; the right ones are their mirror image), stand, barred, barblue."""
import numpy as np
import shapely
from scipy.interpolate import PchipInterpolator, CubicSpline
from shapely.geometry import LineString, Polygon, Point, box
from shapely.ops import unary_union
from surface import Mesh, tube, revolve, superblob, norm, rounded
from parts import PAINT, paint, hexa, BLACK, RUBBER, DARK, CHROME, PLASTIC, text

PARTS = ['body', 'fork', 'lens', 'glass', 'forkglass', 'brake', 'blink', 'stand', 'barred', 'barblue']
ALU, STEEL, SEAT = hexa('#cdd0d3'), hexa('#a3a7ac'), hexa('#1b1b1e')
CAST, IRON, AMBER, RED = hexa('#aeb1b4'), hexa('#3a3c40'), hexa('#ff8a14'), hexa('#8e0d10')
FRAME = hexa('#101113')
LAMP, BULB = hexa('#c3cad2'), hexa('#fff6dc')


LEVEL = 0  # the level of detail being built: outlines and bends are simpler from afar


class Bike:
    def __init__(self, lod):
        global LEVEL
        LEVEL = lod
        self.lod = lod
        self.m = {k: Mesh() for k in PARTS}

    def q(self, *v):
        """One value per level of detail."""
        return v[min(self.lod, len(v) - 1)]

    def __getattr__(self, k):
        if k in PARTS:
            return self.m[k]
        raise AttributeError(k)


def both(fn):
    for sd in (1, -1):
        fn(sd)


def curve(pts):
    """A smooth function through [(t, value)...] that does not overshoot."""
    p = np.array(sorted(pts), float)
    if len(p) == 1:
        return lambda t: np.full(np.shape(t), p[0, 1])
    if len(p) == 2:
        return lambda t: np.interp(t, p[:, 0], p[:, 1])
    f = PchipInterpolator(p[:, 0], p[:, 1], extrapolate=False)
    return lambda t: f(np.clip(t, p[0, 0], p[-1, 0]))


def fn(v):
    return v if callable(v) else (curve(v) if np.ndim(v) else (lambda t: np.full(np.shape(t), float(v))))


# ------------------------------------------------------------------ sheets and lofts

def sheet(out, G, color, surf, closed=False, caps=False, N=None, inward=False, cap_color=None, ends=(0, 1)):
    """A grid of points (n along, k round) as a smooth surface; closed: round (outwards from its middle)."""
    G = np.asarray(G, float)
    n, k = G.shape[:2]
    if closed:
        E = np.concatenate([G[:, -1:], G, G[:, :1]], 1)
        dv = (E[:, 2:] - E[:, :-2]) / 2
    else:
        dv = np.gradient(G, axis=1)
    du = np.gradient(G, axis=0)
    if N is None:
        N = np.cross(du, dv)
        l = np.linalg.norm(N, axis=2, keepdims=True)
        # (Where a ring shrinks to a point: the direction the tip looks in.)
        N = N / np.maximum(l, 1e-12)
        if closed:
            c = G.mean(1, keepdims=True)
            s = np.sign(np.einsum('ijk,ijk->', N, G - c))
        else:
            s = 1
        N = N * (s or 1) * (-1 if inward else 1)
        bad = l[..., 0] < 1e-9
        if bad.any():
            for i in np.unique(np.nonzero(bad)[0]):
                j = i + 1 if i < n / 2 else i - 1
                N[i][bad[i]] = norm((G[i].mean(0) - G[j].mean(0))[None])[0]
    I, J = np.meshgrid(np.arange(n - 1), np.arange(k if closed else k - 1), indexing='ij')
    a, b = (I * k + J).ravel(), (I * k + (J + 1) % k).ravel()
    T = np.concatenate([np.stack([a, b, b + k], 1), np.stack([a, b + k, a + k], 1)])
    V = G.reshape(-1, 3)
    area = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1)
    out.add(V, N.reshape(-1, 3), T[area > 1e-10], color, surf)
    if caps:
        for i, j in [((0, 1), (-1, -2))[e] for e in ends]:
            r = G[i]
            c = r.mean(0)
            if np.linalg.norm(r - c, axis=1).max() < 1e-4:
                continue
            d = norm((c - G[j].mean(0))[None])[0]
            P = np.concatenate([r, c[None]])
            m = np.arange(k)
            out.add(P, np.tile(d, (k + 1, 1)), np.stack([m, (m + 1) % k, np.full(k, k)], 1), color if cap_color is None else cap_color, surf)


def ring(w, up, dn, nt, nb, k, flat=0.5):
    """A closed outline: half width w, up above and dn below its widest line; nt, nb: how square (2 = round).
    Points lie closer where it turns."""
    t = np.linspace(0, 2 * np.pi, 400, endpoint=False) + 1e-4
    c, s = np.cos(t), np.sin(t)
    e = np.where(s > 0, 2 / nt, 2 / nb)
    x = w * np.sign(c) * np.abs(c) ** e
    y = np.where(s > 0, up, dn) * np.sign(s) * np.abs(s) ** e
    P = np.stack([x, y], 1)
    D = np.roll(P, -1, 0) - P
    l = np.linalg.norm(D, axis=1)
    a = np.unwrap(np.arctan2(D[:, 1], D[:, 0]))
    turn = np.abs(np.roll(a, -1) - a)
    turn = np.minimum(turn, np.abs(2 * np.pi - turn))
    f = flat * l / max(l.sum(), 1e-12) + (1 - flat) * turn / turn.sum()
    f = np.concatenate([[0], np.cumsum(f)])
    f /= f[-1]
    P = np.concatenate([P, P[:1]])
    u = np.arange(k) / k
    return np.stack([np.interp(u, f, P[:, 0]), np.interp(u, f, P[:, 1])], 1)


def stations(z0, z1, n, r0=0.0, r1=0.0):
    """Where a loft has its rings: evenly, and closer over its rounded ends."""
    s = np.sign(z1 - z0)
    L = abs(z1 - z0)
    m = max(3, int(round(n * 0.22))) if LEVEL < 2 else 1
    e = 1 - np.cos(np.linspace(0, np.pi / 2, m + 1))
    a = e * r0 if r0 else np.array([0.0])
    b = L - e[::-1] * r1 if r1 else np.array([L])
    mid = np.linspace(a[-1], b[0], max(5 if LEVEL == 2 else 2, n - (len(a) if r0 else 0) - (len(b) if r1 else 0)))
    return z0 + s * np.unique(np.concatenate([a, mid, b]).round(6))


def loft(z0, z1, top, bot, wide, n=16, k=20, nt=2.6, nb=2.6, at=0.5, x=0.0, r0=0.0, r1=0.0, flat=0.5, bend=None):
    """Rings along z between two outlines seen from the side and one seen from above; ends rounded over r0, r1.
    at: how high up the widest line lies (0 at the bottom, 1 at the top). bend(z) moves a ring in z by its height."""
    zz = stations(z0, z1, n, r0, r1)
    f = [fn(v) for v in (top, bot, wide, nt, nb, at, x)]
    G = []
    for z in zz:
        t, b, w, a, c, h, x0 = (float(g(z)) for g in f)
        m = b + (t - b) * h
        s = 1.0
        for e, r in ((z0, r0), (z1, r1)):
            if r and abs(z - e) < r:
                s = min(s, np.sqrt(max(0, 1 - (1 - abs(z - e) / r) ** 2)))
        P = ring(max(w * s, 1e-6), max((t - m) * s, 1e-6), max((m - b) * s, 1e-6), a, c, k, flat)
        y = P[:, 1] + m
        G.append(np.stack([P[:, 0] + x0, y, np.full(k, z) + (bend(z, y) if bend else 0)], 1))
    return np.array(G)


def thick(out, G, t, color, surf, inner=None, isurf=None, closed=False):
    """A sheet with a back at distance t behind it and its edges closed. The face looks along +normal of the grid."""
    G = np.asarray(G, float)
    dv, du = np.gradient(G, axis=1), np.gradient(G, axis=0)
    N = norm(np.cross(du, dv).reshape(-1, 3)).reshape(G.shape)
    B = G - N * t
    sheet(out, G, color, surf, N=N)
    sheet(out, B, color if inner is None else inner, surf if isurf is None else isurf, N=-N)
    for a, b, o in ((G[0], B[0], G[0] - G[1]), (G[-1], B[-1], G[-1] - G[-2]), (G[:, 0], B[:, 0], G[:, 0] - G[:, 1]), (G[:, -1], B[:, -1], G[:, -1] - G[:, -2])):
        o = norm(o)
        m = len(a)
        i = np.arange(m - 1)
        out.add(np.concatenate([a, b]), np.concatenate([o, o]), np.concatenate([np.stack([i, i + 1, i + m + 1], 1), np.stack([i, i + m + 1, i + m], 1)]), color, surf)


def fender(out, cy, cz, R, a0, a1, half, crown, t, color, surf, n=20, k=9, inner=DARK, round0=0.0, round1=0.0, lip=0.0, turn=None):
    """A shell over a wheel from angle a0 to a1 (radians, 0 straight up, + forwards). crown: how much lower its sides
    are than its middle; lip: turned down at the very edge. round: its ends narrow like the end of a spoon."""
    A = np.linspace(a0, a1, n)
    if round0 or round1:
        A = a0 + (a1 - a0) * (np.linspace(0, 1, n) + 0.0)
    hw = fn(half)
    rr = fn(R)
    cr = fn(crown)
    u = np.linspace(-1, 1, k)
    if lip:
        u = np.concatenate([[-1], np.linspace(-1, 1, k) * 0.985, [1]])
    G = []
    for a in A:
        w = float(hw(a))
        s = 1.0
        if round0 and a - a0 < round0:
            s = np.sqrt(max(0, 1 - (1 - (a - a0) / round0) ** 2)) * 0.75 + 0.25
        if round1 and a1 - a < round1:
            s = min(s, np.sqrt(max(0, 1 - (1 - (a1 - a) / round1) ** 2)) * 0.75 + 0.25)
        r = float(rr(a)) - float(cr(a)) * np.abs(u * s) ** 2.2
        if lip:
            r[0] -= lip
            r[-1] -= lip
        G.append(np.stack([u * w * s, cy + r * np.cos(a), cz + r * np.sin(a)], 1))
    thick(out, np.array(G), t, color, surf, inner, 0)


# ------------------------------------------------------------------ bars, turned and extruded things

def way(pts, n):
    """n points on a smooth line through the given ones."""
    P = np.asarray(pts, float)
    if len(P) == 2:
        return P[0] + (P[1] - P[0]) * np.linspace(0, 1, max(2, n if n > 2 and False else 2))[:, None]
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.6)])
    return CubicSpline(d, P, bc_type='natural')(np.linspace(0, d[-1], n))


def pipe(out, pts, r, color, surf, sides=8, n=14, caps=True, corner=None):
    """A bent tube; r: one radius or one per given point. corner: straight runs with bends of this radius."""
    P = np.asarray(pts, float)
    r = np.broadcast_to(np.asarray(r, float), len(P))
    if corner and len(P) > 2:
        Q, rr = [P[0]], [r[0]]
        for i in range(1, len(P) - 1):
            a, b = P[i - 1] - P[i], P[i + 1] - P[i]
            la, lb = np.linalg.norm(a), np.linalg.norm(b)
            c = min(corner, la * 0.49, lb * 0.49)
            s, e = P[i] + a / la * c, P[i] + b / lb * c
            m = max(2, n) if LEVEL < 2 else 1
            for t in np.linspace(0, 1, m + 1):
                Q.append((1 - t) ** 2 * s + 2 * t * (1 - t) * P[i] + t * t * e)
                rr.append(r[i])
        Q.append(P[-1])
        rr.append(r[-1])
        Q, rr = np.array(Q), np.array(rr)
    elif len(P) == 2:
        Q, rr = P, r
    else:
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.6)])
        t = np.linspace(0, d[-1], n)
        Q = CubicSpline(d, P, bc_type='natural')(t)
        rr = PchipInterpolator(d, r)(t) if len(set(r)) > 1 else np.full(n, r[0])
    # Rings carried along the path without twisting.
    D = norm(np.gradient(Q, axis=0))
    u = np.array([0.0, 1, 0]) if abs(D[0][1]) < 0.9 else np.array([0.0, 0, 1])
    A = np.linspace(0, 2 * np.pi, sides, endpoint=False) + np.pi / sides
    G, N = [], []
    for i in range(len(Q)):
        u = u - D[i] * (u @ D[i])
        u /= np.linalg.norm(u)
        v = np.cross(D[i], u)
        d = np.cos(A)[:, None] * u + np.sin(A)[:, None] * v
        G.append(Q[i] + d * rr[i])
        N.append(d)
    sheet(out, np.array(G), color, surf, closed=True, N=np.array(N))
    if caps:
        for i, s in ((0, -1), (-1, 1)):
            m = np.arange(1, sides - 1)
            out.add(G[i], np.tile(D[i] * s, (sides, 1)), np.stack([np.zeros_like(m), m, m + 1], 1), color, surf)
    return Q


def turned(out, a, b, profile, color, surf, segs=20):
    """Turned shape between two points: profile [(share of the way, radius[, colour, surf])], ends closed."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    L = np.linalg.norm(b - a)
    p = [(q[1], q[0] * L, *q[2:]) for q in profile]
    p = [(0, p[0][1])] + p + [(0, p[-1][1])]
    if LEVEL == 2:  # (its widest part, as a plain bar)
        w = max(p, key=lambda q: q[0])
        p, segs = [(w[0], 0, *w[2:]), (w[0], L, *w[2:])], min(segs, 4)
    revolve(out, a, (b - a) / L, p, color, surf, segs)


def cyl(out, a, b, r, color, surf, segs=20, bevel=0.0):
    L = np.linalg.norm(np.subtract(b, a))
    e = min(0.45, bevel / L) if bevel else 0
    turned(out, a, b, [(0, r - bevel), (e, r), (1 - e, r), (1, r - bevel)] if e else [(0, r), (1, r)], color, surf, segs)


def cut(poly, edge=0.0):
    """Triangles of a polygon with holes: points and faces."""
    if edge:
        poly = poly.segmentize(edge)
    V, T, at = [], [], {}
    for t in shapely.constrained_delaunay_triangles(poly).geoms:
        k = []
        for p in list(t.exterior.coords)[:3]:
            key = (round(p[0], 7), round(p[1], 7))
            if key not in at:
                at[key] = len(V)
                V.append(p[:2])
            k.append(at[key])
        T.append(k)
    return np.array(V, float).reshape(-1, 2), np.array(T, int).reshape(-1, 3)


def polys(g):
    if g.is_empty:
        return []
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-9]


def prism(out, outline, x0, x1, color, surf, bevel=0.0, axis='x', back=True, cap_color=None, cap_surf=None, at=(0, 0, 0)):
    """An outline (z, y) for axis x, (x, z) for y, (x, y) for z, extruded from x0 to x1 with turned edges."""
    P = outline if hasattr(outline, 'geom_type') else Polygon(outline)
    P = P.buffer(0)
    if LEVEL:
        P = P.simplify((.002, .013)[LEVEL - 1])
    bevel = bevel if LEVEL < 2 else 0
    put = dict(x=lambda u, d: np.stack([d, u[:, 1], u[:, 0]], 1), y=lambda u, d: np.stack([u[:, 0], d, u[:, 1]], 1), z=lambda u, d: np.stack([u[:, 0], u[:, 1], d], 1))[axis]
    at = np.asarray(at, float)
    s = 1 if x1 > x0 else -1
    b = min(bevel, abs(x1 - x0) * 0.45)
    for p in polys(P):
        faces = [(x1, s, p.buffer(-b) if b else p)] + ([(x0, -s, p.buffer(-b) if b else p)] if back else [])
        for d, sg, q in faces:
            for g in polys(q):
                V, T = cut(g)
                if len(T):
                    n = np.zeros((len(V), 3))
                    n[:, 'xyz'.index(axis)] = sg
                    out.add(put(V, np.full(len(V), d)) + at, n, T, color if cap_color is None else cap_color, surf if cap_surf is None else cap_surf)
        for hole, r in enumerate([p.exterior, *p.interiors]):
            R = np.array(r.coords)[:-1]
            R = R[np.linalg.norm(R - np.roll(R, 1, 0), axis=1) > 1e-6]
            if len(R) < 3:
                continue
            area = 0.5 * np.sum(R[:, 0] * np.roll(R[:, 1], -1) - np.roll(R[:, 0], -1) * R[:, 1])
            out_ = (1 if area > 0 else -1) * (-1 if hole else 1)
            E = np.roll(R, -1, 0) - R
            nn = norm(np.stack([E[:, 1], -E[:, 0]], 1)) * out_  # of each edge
            m = len(R)
            lev = [(x0 if back else x0, 0, 0.0)] if not b else [(x0, b, -s * 1.0), (x0 + s * b, 0, 0.0)]
            lev += [(x1, 0, 0.0)] if not b else [(x1 - s * b, 0, 0.0), (x1, b, s * 1.0)]
            for i in range(m):
                j = (i + 1) % m
                na = nn[i] + nn[i - 1] if nn[i] @ nn[i - 1] > 0.75 else nn[i]
                nb = nn[i] + nn[j] if nn[i] @ nn[j] > 0.75 else nn[i]
                na, nb = na / np.linalg.norm(na), nb / np.linalg.norm(nb)
                # (The inset of a corner lies on its bisector.)
                ca, cb = nn[i] + nn[i - 1], nn[i] + nn[j]
                ca, cb = ca / max(1e-6, ca @ ca / 2), cb / max(1e-6, cb @ cb / 2)
                V, N = [], []
                for d, inn, ax in lev:
                    for q, c, nr in ((R[i], ca, na), (R[j], cb, nb)):
                        V.append(put((q - c * inn)[None], np.array([d]))[0])
                        w = put((nr * (1.0 if not ax else 0.6))[None], np.array([ax * 0.8]))[0]
                        N.append(w)
                F = []
                for l in range(len(lev) - 1):
                    a = l * 2
                    F += [(a, a + 1, a + 3), (a, a + 3, a + 2)]
                out.add(np.array(V) + at, np.array(N), F, color, surf)


def slab(out, c, size, color, surf, bevel=0.003, turn=(0, 0, 0)):
    """A box with turned edges; turn: angles about x, y, z."""
    t = Mesh()
    w, h, l = size
    prism(t, box(-l / 2, -h / 2, l / 2, h / 2), -w / 2, w / 2, color, surf, bevel)
    place(out, t, c, turn)


def rot(turn):
    x, y, z = turn
    cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])


def place(out, mesh, c=(0, 0, 0), turn=(0, 0, 0), scale=1.0):
    if not mesh.n:
        return
    P, N, C, S, T = mesh.arrays()
    R = rot(turn) if np.ndim(turn) == 1 else np.asarray(turn)
    out.add(P * scale @ R.T + np.asarray(c, float), N @ R.T, T, C, S)


def bolt(B, out, c, axis, r=0.007, h=0.005, color=STEEL, surf=9):
    if B.lod == 0:
        c = np.asarray(c, float)
        cyl(out, c, c + np.asarray(axis, float) * h, r, color, surf, 6)


def spring(B, out, a, b, R, wire, turns, color, surf=1):
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = norm((b - a)[None])[0]
    if B.lod == 0:
        u = norm(np.cross(d, [1, 0, 0.01])[None])[0]
        v = np.cross(d, u)
        t = np.linspace(0, 1, int(turns * 9) + 1)
        A = t * turns * 2 * np.pi
        P = a + (b - a) * t[:, None] + R * (np.cos(A)[:, None] * u + np.sin(A)[:, None] * v)
        pipe_straight(out, P, wire, color, surf, 5)
    elif B.lod == 1:
        n = int(turns)
        p = []
        for i in range(n):
            p += [((i + .02) / n, R - wire * .7), ((i + .5) / n, R + wire)]
        turned(out, a, b, p + [(1, R - wire)], color, surf, 7)
    else:
        cyl(out, a, b, R, color, surf, 5)


def pipe_straight(out, P, r, color, surf, sides):
    tube(out, P, r, color, surf, sides)


# ------------------------------------------------------------------ painting on a finished surface

def paint_on(mesh, region, color=None, surf=None, side=1, axis='x', most=0.12, drop=False, shade=None, only=False):
    """Paints what lies within an outline seen from one side (axis x: (z, y); y: (x, z); z: (x, y)): the triangles
    under its edge are cut along it. drop: takes the piece out instead; only: gives nothing but the piece. Returns the new mesh."""
    P, N, C, S, T = mesh.arrays()
    if not len(T) or region.is_empty:
        return Mesh() if only else mesh
    ax = 'xyz'.index(axis)
    uv = P[:, dict(x=[2, 1], y=[0, 2], z=[0, 1])[axis]]
    faces = (N[T].sum(1)[:, ax] * side > most * 3) if side else np.ones(len(T), bool)
    x0, y0, x1, y1 = region.bounds
    q = uv[T]
    near = faces & (q[..., 0].max(1) > x0) & (q[..., 0].min(1) < x1) & (q[..., 1].max(1) > y0) & (q[..., 1].min(1) < y1)
    shapely.prepare(region)
    idx = np.nonzero(near)[0]
    out = Mesh()
    tri = shapely.polygons(q[idx]) if len(idx) else []
    inn = shapely.contains_properly(region, tri) if len(idx) else np.array([], bool)
    hit = shapely.intersects(region, tri) & ~inn if len(idx) else np.array([], bool)
    keep = np.ones(len(T), bool)
    keep[idx[inn | hit]] = False
    if only:
        keep[:] = False
    V, NN, CC, SS, TT = [], [], [], [], []

    def emit(p, n, c, s, inside):
        if inside if drop else only and not inside:
            return
        k = len(V)
        for i in range(3):
            V.append(p[i])
            NN.append(n[i])
            CC.append((shade(p[i]) if shade else color) if inside and (color is not None or shade) else c[i])
            SS.append(surf if inside and surf is not None else s[i])
        TT.append((k, k + 1, k + 2))
    for i, a in zip(idx, inn):
        if a:
            emit(P[T[i]], N[T[i]], C[T[i]], S[T[i]], True)
    for i, t in zip(idx[hit], np.asarray(tri, object)[hit] if len(idx) else []):
        a, b, c = uv[T[i]]
        M = np.array([b - a, c - a]).T
        det = np.linalg.det(M)
        if abs(det) < 1e-12:
            emit(P[T[i]], N[T[i]], C[T[i]], S[T[i]], False)
            continue
        for part, inside in ((shapely.intersection(t, region), True), (shapely.difference(t, region), False)):
            for g in polys(part) if part.geom_type != 'GeometryCollection' else [y for x in part.geoms for y in polys(x)]:
                W, F = cut(g)
                l = np.linalg.solve(M, (W - a).T).T
                l = np.concatenate([1 - l.sum(1, keepdims=True), l], 1)
                for f in F:
                    L = l[f]
                    emit(L @ P[T[i]], L @ N[T[i]], L @ C[T[i]], S[T[i]], inside)
    k = keep.nonzero()[0]
    if len(k):
        use, inv = np.unique(T[k], return_inverse=True)
        out.add(P[use], N[use], inv.reshape(-1, 3), C[use], S[use])
    if V:
        out.add(np.array(V), np.array(NN), np.array(TT), np.array(CC), np.array(SS, float))
    return out


def stripe(pts, w, smooth=True):
    """A line of a width, to paint."""
    P = np.asarray(pts, float)
    if smooth and len(P) > 2:
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.6)])
        P = CubicSpline(d, P, bc_type='natural')(np.linspace(0, d[-1], 8 * len(P)))
    return LineString(P).buffer(w / 2, cap_style='flat', join_style='round')


def shape(pts, r=0.0, smooth=False):
    """An outline to paint or extrude, corners rounded by r, or a smooth line round all points."""
    if smooth:
        P = np.asarray(list(pts) + [pts[0]], float)
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.5)])
        return Polygon(CubicSpline(d, P, bc_type='periodic')(np.linspace(0, d[-1], 7 * len(P)))[:-1]).buffer(0)
    p = Polygon(pts).buffer(0)
    if r:
        p = p.buffer(-r, quad_segs=4).buffer(2 * r, quad_segs=4).buffer(-r, quad_segs=4)
    return p


def words(s, x, y, h, wide=1.0, bold=0.1, flip=False, slant=0.0):
    """Plain letters as an outline, their middle at (x, y); flip: read from the other side of the bike."""
    L, w = text(s)
    k = h / 7
    g = []
    for l in L:
        P = np.array(l, float)
        P[:, 0] = (P[:, 0] - w / 2) * wide + (P[:, 1] - 3.5) * slant
        P = P * k
        P[:, 1] -= h / 2
        if flip:
            P[:, 0] *= -1
        g.append(LineString(P + [x, y]).buffer(h * bold, cap_style='square', join_style='mitre'))
    return unary_union(g)


# ------------------------------------------------------------------ wheels (round the axle, in metres)

def lathe(out, profile, color, surf, segs, x=0.0):
    """Turned about the axle: profile [(x, radius[, colour, surf])] from the right face outwards to the left."""
    revolve(out, (x, 0, 0), (1, 0, 0), [(q[1], q[0], *q[2:]) for q in profile], color, surf, segs)


def tyre(B, out, R, w, rim, tread='road', color=RUBBER):
    """rim: radius of the rim's edge."""
    h = R - rim
    n = B.q(40, 24, 10)
    if B.lod == 2:
        p = [(-w * .3, rim), (-w * .5, rim + h * .55), (0, R), (w * .5, rim + h * .55), (w * .3, rim)]
    else:
        round_ = dict(road=.62, sport=.8, knob=.42, scooter=.5)[tread]
        p = [(-w * .30, rim - .004), (-w * .36, rim + h * .1), (-w * .47, rim + h * .36), (-w * .5, rim + h * .58)]
        edge = R - h * round_ * .42
        for a in np.linspace(-1, 1, B.q(9, 5)):
            p.append((a * w * .46, edge + (R - edge) * np.sqrt(max(0, 1 - abs(a) ** 2.3)) * 1.0 if tread != 'knob' else R - .010 - (.014 if abs(a) == 1 else .004 * abs(a))))
        p += [(-x, r) for x, r in p[:4][::-1]]
    lathe(out, p, color, 4, n)
    if B.lod:
        return
    if tread == 'knob':
        for i in range(34):
            a = i / 34 * 2 * np.pi
            for x, da in ((-.36, 0), (-.12, .5), (.12, 0), (.36, .5)):
                b = a + da / 34 * 2 * np.pi
                t = Mesh()
                slab(t, (0, 0, 0), (w * .17, .018, .03), color, 4, 0)
                place(out, t, (x * w, (R - .009 - .012 * abs(x)) * np.cos(b), (R - .009 - .012 * abs(x)) * np.sin(b)), (b, 0, 0))
    elif tread in ('road', 'scooter'):
        # Grooves: two rings and short cuts towards the shoulders.
        for x in (-.16, .16):
            r = R - (R - (R - h * .3)) * (1 - np.sqrt(1 - abs(x / .46) ** 2.3)) + .0006
            lathe(out, [((x - .028) * w, r - .0012), ((x + .028) * w, r + .0002 if x < 0 else r - .0012)], hexa('#0b0b0c'), 4, n)


def rim_wire(B, out, R, w, color=CHROME, surf=3):
    """The steel rim of a spoked wheel; R: its edge."""
    d = .017
    p = [(-w, R - d * .15), (-w, R), (-w * .84, R + .001), (-w * .72, R - d * .55), (-w * .35, R - d), (0, R - d * 1.25), (w * .35, R - d), (w * .72, R - d * .55), (w * .84, R + .001), (w, R), (w, R - d * .15)]
    # Seen from inside the wheel: its floor.
    back = [(w, R - d * .15), (w * .7, R - d * 1.0), (w * .35, R - d * 1.35), (0, R - d * 1.7), (-w * .35, R - d * 1.35), (-w * .7, R - d * 1.0), (-w, R - d * .15)]
    n = B.q(40, 24, 10)
    if B.lod < 2:
        lathe(out, p, color, surf, n)
        lathe(out, back, color, surf, n)
    else:
        lathe(out, [(w, R), (0, R - .03), (-w, R)], color, surf, n)


def spokes(B, out, R, hub, x, n=36, r=.0021, color=STEEL, cross=.62):
    """Laced wire: n spokes from two flanges (radius hub, at ±x) to the rim's floor R."""
    if B.lod == 2:
        return  # (from afar the wheel is a ring with a hub)
    for i in range(n):
        s = 1 if i % 2 else -1
        a = i / n * 2 * np.pi
        t = a + (cross if i % 4 < 2 else -cross)
        p0 = (s * x, hub * np.cos(t), hub * np.sin(t))
        p1 = (s * .004, R * np.cos(a), R * np.sin(a))
        rr = r if B.lod == 0 else r * 1.25
        if B.lod == 0:
            pipe(out, [p0, p1], rr, color, 3, 4, caps=False)
        else:  # (a flat strip, seen from both sides)
            p0, p1 = np.array(p0), np.array(p1)
            d = norm(np.cross(p1 - p0, [1, 0, 0])[None])[0] * rr
            for sg in (1, -1):
                out.add([p0 - d, p0 + d, p1 + d, p1 - d], np.tile([sg, 0, 0], (4, 1)), [(0, 1, 2), (0, 2, 3)], color, 3)


def disc(B, out, x, r0, r1, holes=10, t=.004, color=hexa('#a3a7ac'), rows=2, carrier=None):
    """A brake disc with holes; carrier: (inner radius, colour) of what holds it."""
    n = B.q(48, 24, 10)
    ring_ = Point(0, 0).buffer(r1, quad_segs=n // 4).difference(Point(0, 0).buffer(r0, quad_segs=n // 4))
    if B.lod == 0:
        H = []
        for k in range(rows):
            for i in range(holes * 2):
                a = (i + k * .5) / (holes * 2) * 2 * np.pi
                q = r0 + (r1 - r0) * (.28 + .44 * k / max(1, rows - 1))
                H.append(Point(q * np.sin(a), q * np.cos(a)).buffer(min(.0042, (r1 - r0) * .12), quad_segs=2))
        ring_ = ring_.difference(unary_union(H))
    prism(out, ring_, x - t / 2, x + t / 2, color, 3)
    if carrier:
        r, c = carrier
        star = Point(0, 0).buffer(r + .012, quad_segs=6)
        for i in range(6):
            a = i / 6 * 2 * np.pi
            star = star.union(LineString([(0, 0), ((r0 + .006) * np.sin(a), (r0 + .006) * np.cos(a))]).buffer(.011, quad_segs=2))
        prism(out, star, x - t * .8, x + t * .8, c, 9)


def sprocket(B, out, x, r, color=STEEL):
    if B.lod == 2:
        return
    n = 40
    p = [((r + (.004 if i % 4 < 2 else -.003)) * np.sin(i / (n * 4) * 2 * np.pi), (r + (.004 if i % 4 < 2 else -.003)) * np.cos(i / (n * 4) * 2 * np.pi)) for i in range(n * 4)] if B.lod == 0 else list(Point(0, 0).buffer(r, quad_segs=5).exterior.coords)[:-1]
    g = Polygon(p).difference(Point(0, 0).buffer(r * .45))
    if B.lod == 0:
        g = g.difference(unary_union([Point(r * .7 * np.sin(a), r * .7 * np.cos(a)).buffer(r * .13, quad_segs=3) for a in np.arange(6) / 6 * 2 * np.pi]))
    prism(out, g, x - .003, x + .003, color, 9)


def chain(B, out, x, a, ra, b, rb, color=hexa('#4a4640')):
    """Both runs of a chain between two sprockets at (z, y) a (big) and b."""
    a, b = np.array(a, float), np.array(b, float)
    for s in (1, -1):
        p, q = a + [0, s * ra], b + [0, s * rb]
        g = LineString([p, q]).buffer(.0065, cap_style='flat')
        prism(out, g, x - .006, x + .006, color, 9)
        if B.lod == 0:
            L = np.linalg.norm(q - p)
            for i in range(int(L / .0127)):
                c = p + (q - p) * (i + .5) / int(L / .0127)
                cyl(out, (x - .008, c[1], c[0]), (x + .008, c[1], c[0]), .0042, hexa('#5d5850'), 9, 6)


# ------------------------------------------------------------------ lamps, levers, mirrors

def lamp_round(B, y, z, r, shell, shell_surf=1, tilt=0.0, deep=.8, rim=CHROME, x=0.0, out='fork'):
    """A round headlamp: shell, bright ring, silvered bowl (it is what lights up), bulb, clear glass."""
    o, g = B.m[out], B.m['forkglass' if out == 'fork' else 'glass']
    d = np.array([0, np.sin(tilt), np.cos(tilt)])
    c = np.array([x, y, z], float)
    n = B.q(28, 16, 8)
    revolve(o, c - d * r * deep, d, [(0, -r * .1), (r * .45, -r * .04), (r * .78, r * .18), (r * .95, r * .5), (r * 1.0, r * deep)], shell, shell_surf, n)
    revolve(o, c, d, [(r * 1.0, -.012), (r * 1.06, -.008), (r * 1.06, .004), (r * .97, .010), (r * .93, .004)], rim, 3, n)
    if B.lod < 2:
        revolve(B.lens, c, d, [(r * .94, 0), (r * .8, -r * .22), (r * .5, -r * .42), (r * .16, -r * .5)][::1], LAMP, 9, n)
        revolve(B.lens, c - d * r * .5, d, [(r * .17, 0), (r * .15, r * .22), (0, r * .28)], BULB, 8, B.q(10, 6))
        revolve(g, c, d, [(r * .94, 0), (r * .7, r * .13), (r * .35, r * .2), (0, r * .22)], LAMP, 10, n)
    else:
        revolve(B.lens, c, d, [(r * .94, 0), (0, r * .15)], LAMP, 10, n)


def lamp_shape(B, G, out_glass, lens_part='lens', depth=.05, back=None, normal=(0, 0, 1)):
    """A lamp of any outline: G is the grid of its cover (a sheet looking outwards); behind it a silvered bowl."""
    G = np.asarray(G, float)
    d = np.asarray(normal, float)
    c = G.mean((0, 1))
    sheet(out_glass, G, LAMP, 10)
    u, v = np.linspace(-1, 1, G.shape[0]), np.linspace(-1, 1, G.shape[1])
    U, V = np.meshgrid(u, v, indexing='ij')
    k = np.clip((1 - np.abs(U) ** 4) * (1 - np.abs(V) ** 4), 0, 1) ** .5
    sheet(B.m[lens_part], G - d * (.003 + depth * k)[..., None] if np.ndim(k) else G, LAMP, 9)
    return c


def blinker(B, c, stalk, size=(.03, .026, .034), front=True, part='body', body=PLASTIC, body_surf=0, square=.75):
    """Left and right turn signals on stalks; c, stalk: of the left one (stalk: where it is fixed)."""
    for s in (1, -1):
        o = B.m[part]
        if B.lod == 2:
            slab(o, np.array(c) * [s, 1, 1], np.array(size) * [2, 2, 1.6], AMBER, 2, 0)
            continue
        p, q = np.array(c, float) * [s, 1, 1], np.array(stalk, float) * [s, 1, 1]
        pipe(o, [q, p - [s * size[0] * .6, 0, 0]], .0085, body, body_surf, B.q(8, 5, 3))
        d = 1 if front else -1
        A = [(1, 0, 0), (0, 1, 0), (0, 0, d)]
        n, m = B.q(8, 4, 3), B.q(6, 3, 2)
        superblob(o, p - [0, 0, d * size[2] * .12], A, (size[0], size[1], size[2] * .62), body, body_surf, n, m, square)
        superblob(o, p + [0, 0, d * size[2] * .18], A, (size[0] * .92, size[1] * .92, size[2] * .62), AMBER, 2, n, m, square)
        if s > 0 and B.lod < 2:
            superblob(B.blink, p + [0, 0, d * size[2] * .19], A, (size[0] * .94, size[1] * .94, size[2] * .64), AMBER, 8, n, m, square)


def lever(B, out, sd, grip, inner, bar_dir, color=ALU):
    """Brake or clutch lever ahead of a grip: from its perch at `inner` along the grip to near its end."""
    if B.lod == 2:
        return
    g, i = np.array(grip, float), np.array(inner, float)
    f = np.array(bar_dir, float)
    a = i + f * .03
    e = g + (g - i) * .12 + f * .062
    m = a + (e - a) * .35 + f * .028
    pipe(out, [i + f * .012, a, m, a + (e - a) * .75 + f * .012, e + f * .006], [.006, .0062, .0052, .005, .0062], color, 9, B.q(6, 4), B.q(12, 5))
    superblob(out, e + f * .006, np.eye(3), (.008, .008, .008), color, 9, B.q(6, 3), B.q(4, 2), 1)


def grip(B, out, a, b, r=.0165, color=RUBBER):
    """A rubber grip from its end a inwards to b."""
    a, b = np.array(a, float), np.array(b, float)
    if B.lod == 0:
        p = [(0, r * .9), (.02, r * 1.15), (.06, r * 1.15), (.07, r)]
        for i in range(9):
            t = .12 + i * .085
            p += [(t, r), (t + .01, r * .93), (t + .025, r * .93), (t + .035, r)]
        p += [(.92, r), (.94, r * 1.25), (1, r * 1.25)]
        turned(out, a, b, p, color, 4, 12)
    else:
        cyl(out, a, b, r, color, 4, B.q(12, 7, 3))


def mirror(B, out, sd, root, bend, c, size, shape_n=2.0, color=PLASTIC, tilt=(0, 0), stalk=.0055, chrome=False):
    """A mirror on a stalk: head at c, size (half width, half height, half depth)."""
    s = np.array([sd, 1, 1.0])
    if B.lod == 2:
        pipe(out, [np.array(root) * s, np.array(c) * s], stalk * 1.3, FRAME, 1, 3, caps=False)
        t = Mesh()
        slab(t, (0, 0, 0), np.array(size) * [1.8, 1.8, 1.4], color, 0, 0)
        return place(out, t, np.array(c) * s, (tilt[0], tilt[1] * sd, 0))
    pipe(out, [np.array(root) * s, *[np.array(p) * s for p in bend], np.array(c) * s + [0, 0, .004]], stalk, CHROME if chrome else FRAME, 3 if chrome else 1, B.q(7, 4, 3), B.q(12, 5, 3))
    t = Mesh()
    k = B.q(20, 10)
    R0 = ring(size[0], size[1], size[1], shape_n, shape_n, k)
    lay = [(.0, 0), (.3, .035), (.58, .14), (.8, .3), (.94, .52), (1, .78), (1.0, 1)] if B.lod == 0 else [(0, 0), (.6, .15), (.92, .5), (1, 1)]
    G = np.array([np.stack([R0[:, 0] * w, R0[:, 1] * w, np.full(k, size[2] * (1 - 2 * d))], 1) for w, d in lay])
    sheet(t, G, color, 2 if color is not PLASTIC else 0, closed=True)
    # The glass faces the rider.
    z = -size[2]
    P = np.concatenate([np.stack([R0[:, 0] * .93, R0[:, 1] * .93, np.full(k, z - .0004)], 1), [[0, 0, z - .0004]]])
    m = np.arange(k)
    t.add(P, np.tile([0, 0, -1.0], (k + 1, 1)), np.stack([m, (m + 1) % k, np.full(k, k)], 1), hexa('#b9c4cf'), 3)
    P = np.concatenate([np.stack([R0[:, 0], R0[:, 1], np.full(k, z)], 1), np.stack([R0[:, 0] * .93, R0[:, 1] * .93, np.full(k, z)], 1)])
    t.add(P, np.tile([0, 0, -1.0], (2 * k, 1)), np.concatenate([np.stack([m, (m + 1) % k, (m + 1) % k + k], 1), np.stack([m, (m + 1) % k + k, m + k], 1)]), color, 0)
    place(out, t, np.array(c) * s, (tilt[0], tilt[1] * sd, 0))


def clock(B, out, c, d, r, h=.045, shell=PLASTIC, face=hexa('#141518')):
    """A round instrument: d: the way its face looks."""
    c, d = np.array(c, float), norm(np.array([d], float))[0]
    n = B.q(24, 12, 6)
    if B.lod == 2:
        return cyl(out, c - d * h, c, r, shell, 0, 5)
    revolve(out, c - d * h, d, [(0, -.004), (r * .7, 0), (r * .95, h * .3), (r, h)], shell, 0, n)
    revolve(out, c, d, [(r, 0), (r * 1.03, .003), (r * .92, .005), (r * .9, -.002)], shell if B.lod else CHROME, 3, n)
    if B.lod == 2:
        return
    revolve(out, c - d * .002, d, [(r * .92, 0), (0, 0)], face, 2, n)
    if B.lod == 0:
        u = norm(np.cross([1, 0, 0], d)[None])[0]
        if u[1] < 0:
            u = -u
        v = np.array([1.0, 0, 0])
        white = hexa('#dfe3e6')
        for i in range(11):
            a = np.radians(-130 + 26 * i)
            q = -np.sin(a) * v + np.cos(a) * u
            w = np.cross(d, q)
            p = c - d * .0012
            x0, x1 = r * (.62 if i % 2 == 0 else .7), r * .82
            out.add([p + q * x0 - w * r * .022, p + q * x0 + w * r * .022, p + q * x1 + w * r * .022, p + q * x1 - w * r * .022], np.tile(d, (4, 1)), [(0, 1, 2), (0, 2, 3)], white, 8)
        q = -np.sin(-1.9) * v + np.cos(-1.9) * u
        w = np.cross(d, q)
        p = c - d * .0008
        out.add([p - w * r * .04 - q * r * .1, p + w * r * .04 - q * r * .1, p + q * r * .72], np.tile(d, (3, 1)), [(0, 1, 2)], hexa('#d8321e'), 8)


def plate_seat(B, out, y, z, tilt, w=.2, h=.15):
    """The board a number plate is screwed to (the plate itself is drawn by Plates.js)."""
    slab(out, (0, y, z + .004), (w + .012, h + .012, .004), PLASTIC, 0, B.q(.001, 0), (tilt, 0, 0))


def fins(B, out, c, sizes, dy, t, color, surf=9, tilt=0.0, r=.02):
    """A pile of cooling fins: sizes [(width x, length z)] from below, dy apart, about c (its foot), leaning by tilt."""
    m = Mesh()
    if B.lod == 2:
        w, l = np.mean(sizes, axis=0)
        h = dy * len(sizes)
        slab(m, (0, h / 2, 0), (w, h, l), color, surf, 0)
    else:
        step = B.q(1, 2)
        for i in range(0, len(sizes), step):
            w, l = sizes[i]
            o = shape([(-w / 2, -l / 2), (w / 2, -l / 2), (w / 2, l / 2), (-w / 2, l / 2)], r)
            if B.lod:
                o = o.simplify(.004)
            prism(m, o, i * dy, i * dy + t * step ** .6, color, surf, 0, 'y')
        w, l = np.min(sizes, axis=0) * .8
        slab(m, (0, dy * len(sizes) / 2, 0), (w, dy * len(sizes), l), color, surf, 0)
    place(out, m, c, (tilt, 0, 0))


# ------------------------------------------------------------------ folded panels (a scooter's plastic, a fairing)

def folded(out, rows, color, surf, r=.006, mirror=True, fine=0, cap_ends=False, soft=(), look=None):
    """A panel of flat faces with softly turned folds between them. rows: along the panel, each a list of corners
    (x, y, z), of which every row has as many; mirror: the corners from the middle (x = 0) outwards, the other half is
    added. fine: rows added between two (smoothly). soft: corners (by index) without a fold. look: a direction the
    panel's outside looks in, more or less."""
    R = np.asarray(rows, float)
    if fine and len(R) > 2:
        d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=2).mean(1))])
        t = np.unique(np.concatenate([np.linspace(a, b, fine + 2) for a, b in zip(d, d[1:])]))
        R = PchipInterpolator(d, R, axis=0)(t)
    if mirror:
        R = np.concatenate([R[:, :0:-1] * [-1, 1, 1], R if abs(R[:, 0, 0]).max() < 1e-6 else np.concatenate([R[:, :1] * [-1, 1, 1], R], 1)], 1)
        k = len(rows[0])
        soft = {k - 1 - i for i in soft} | {k - 1 + i for i in soft} | ({k - 1} if abs(R[:, k - 1, 0]).max() < 1e-6 else set())
    n, k = R.shape[:2]
    D = np.diff(R, axis=1)  # along each face, across the panel
    U = np.gradient(R, axis=0)
    face = np.array([norm(np.cross(U[:, j] + U[:, j + 1], D[:, j])) for j in range(k - 1)])  # (k-1, n, 3)
    if look is not None:
        s = np.sign(np.einsum('ijk,k->', face, np.asarray(look, float)))
    else:
        c = R.mean((0, 1))
        s = np.sign(np.einsum('jik,jik->', face, np.stack([(R[:, j] + R[:, j + 1]) / 2 - c for j in range(k - 1)])))
    face = face * (s or 1)
    G, N = [], []
    for j in range(k):
        if j in (0, k - 1):
            G.append(R[:, j])
            N.append(face[0 if j == 0 else -1])
            continue
        m = norm(face[j - 1] + face[j])
        if j in soft or LEVEL == 2:
            G.append(R[:, j])
            N.append(m)
            continue
        la, lb = np.linalg.norm(D[:, j - 1], axis=1), np.linalg.norm(D[:, j], axis=1)
        q = np.minimum(r, np.minimum(la, lb) * .4)[:, None]
        a, b = R[:, j] - D[:, j - 1] / np.maximum(la, 1e-9)[:, None] * q, R[:, j] + D[:, j] / np.maximum(lb, 1e-9)[:, None] * q
        G += [a, b] if LEVEL else [a, a * .25 + R[:, j] * .5 + b * .25, b]
        N += [face[j - 1], face[j]] if LEVEL else [face[j - 1], m, face[j]]
    G, N = np.array(G).transpose(1, 0, 2), np.array(N).transpose(1, 0, 2)
    sheet(out, G, color, surf, N=N)
    return G


def swept(out, path, prof, color, surf, drop=None, up=(0, 1, 0), closed=False):
    """A strip along a path of points (x, y, z): prof [(outwards, upwards)]; the outside is on the path's right hand
    seen from above when it runs from the rider's left round the nose to the right."""
    P = np.asarray(path, float)
    d = norm(np.gradient(P, axis=0))
    o = norm(np.cross(np.asarray(up, float), d))
    c = P.mean(0)
    if np.einsum('ij,ij->', o, P - c) < 0:
        o = -o
    G = np.array([[p + e * a + np.asarray(up, float) * b for a, b in prof] for p, e in zip(P, o)])
    N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
    far = int(np.argmax([a for a, b in prof]))
    sheet(out, G, color, surf, closed=closed, inward=not closed and np.einsum('ij,ij->', N[:, far], o) < 0)
    return G


def standing(G):
    """A loft whose rings lie flat: made along z, turned so that its way is up (its height becomes depth)."""
    return np.asarray(G)[..., [0, 2, 1]]


# ------------------------------------------------------------------ moulded skins (shrouds, fairings, side covers)

def field(pts, smooth_=0.0):
    """A smooth height over a plane through scattered [(u, v, height)...]."""
    from scipy.interpolate import RBFInterpolator
    p = np.array(pts, float)
    f = RBFInterpolator(p[:, :2], p[:, 2], kernel='thin_plate_spline', smoothing=smooth_)
    return lambda q: f(np.asarray(q, float))


def skin(out, outline, height, color, surf, step=(.02, .05, .12), edge=.010, deep=.02, side=1, axis='x', inner=None, back=True):
    """A moulded panel: an outline (z, y) seen from the side (axis z: (x, y) from the front) whose surface stands out
    by height(points), turned over at its edge and closed towards the back. side: -1 for the right half (axis x)."""
    P = (outline if hasattr(outline, 'geom_type') else Polygon(outline)).buffer(0)
    g = step[LEVEL]
    e = 0 if LEVEL == 2 else edge
    if e:  # corners round enough for the turned edge to follow
        q = B_ROUND * e
        P = P.buffer(-q, quad_segs=6).buffer(2 * q, quad_segs=6).buffer(-q, quad_segs=6)
    P = P.simplify((.0004, .003, .012)[LEVEL])
    put = dict(x=lambda u, d: np.stack([d * side, u[:, 1], u[:, 0]], 1), z=lambda u, d: np.stack([u[:, 0], u[:, 1], d], 1))[axis]

    def slope(u):
        h = 1e-3
        return [(height(u + o) - height(u - o)) / (2 * h) for o in ([h, 0], [0, h])]
    for p in polys(P):
        inner_, fixed = [], []
        for hole, r in enumerate([p.exterior, *p.interiors]):
            r = np.array(r.segmentize(g * .6).coords)[:-1]
            r = r[np.linalg.norm(r - np.roll(r, 1, 0), axis=1) > 1e-5]
            E = np.roll(r, -1, 0) - r
            area = np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])
            nn = norm(np.stack([E[:, 1], -E[:, 0]], 1)) * (1 if area > 0 else -1) * (-1 if hole else 1)
            nv = nn + np.roll(nn, 1, 0)
            nv = nv / np.maximum(.35, (nv ** 2).sum(1) / 2)[:, None]  # (a corner's point lies on its bisector)
            un = norm(nv)
            k = len(r)
            # Rows: down the back edge, round the turned edge, to where the plain surface begins.
            rows, N = [], []
            if deep:
                rows.append(put(r, height(r) - e - deep))
                N.append(put(un, np.zeros(k)))
            for a in ((0, 30, 60, 90) if LEVEL == 0 else (0, 45, 90)) if e else (90,):
                a = np.radians(a)
                u = r - nv * e * (1 - np.cos(a))
                du, dv = slope(u)
                rows.append(put(u, height(u) - e * (1 - np.sin(a))))
                N.append(put(np.stack([-du, -dv], 1) * np.sin(a) + un * np.cos(a), np.full(k, np.sin(a))))
            if not e:
                rows.append(rows[-1])
                N = [N[0], N[0], N[1]] if deep else N * 2
            sheet(out, np.array(rows).transpose(1, 0, 2)[list(range(k)) + [0]], color, surf, N=norm(np.array(N)).transpose(1, 0, 2)[list(range(k)) + [0]])
            inner_.append(r - nv * e)
        q = Polygon(inner_[0], inner_[1:]).buffer(0)
        x0, y0, x1, y1 = p.bounds
        X, Y = np.meshgrid(np.arange(x0 + g / 2, x1, g), np.arange(y0 + g / 2, y1, g))
        X = X + (np.arange(len(X)) % 2)[:, None] * g / 2
        U = np.stack([X.ravel(), Y.ravel()], 1)
        m = q.buffer(-g * .45)
        U = U[shapely.contains_xy(m, U[:, 0], U[:, 1])] if not m.is_empty else U[:0]
        U = np.concatenate(inner_ + [U])
        from scipy.spatial import Delaunay
        T = Delaunay(U).simplices
        T = T[shapely.contains_xy(q.buffer(2e-5), *U[T].mean(1).T)]
        a, b = U[T[:, 1]] - U[T[:, 0]], U[T[:, 2]] - U[T[:, 0]]
        T = T[np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) > 1e-8]
        du, dv = slope(U)
        N = put(np.stack([-du, -dv], 1), np.ones(len(U)))
        out.add(put(U, height(U)), N, T, color, surf)
        if back and LEVEL < 2:
            out.add(put(U, height(U) - max(.004, e)), -N, T, DARK if inner is None else inner, 0)


B_ROUND = 1.15


def shell(out, rows, t, color, surf, inner=None):
    """A sheet given by rows of points, with a back at t behind it; its outside looks along the rows' cross product,
    turned upwards or outwards."""
    G = np.asarray(rows, float)
    N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
    if N[..., 1].sum() < 0:
        G = G[:, ::-1]
    thick(out, G, t, color, surf, inner, 0)


def arched(line, half, crown, k=9, p=2.2, lip=0.0):
    """Rows of a mudguard: its middle line [(y, z)], half widths and how far its sides hang down."""
    P = np.asarray(line, float)
    d = norm(np.gradient(P, axis=0))
    u = np.linspace(1, -1, k)
    rows = []
    for (y, z), (dy, dz), w, c in zip(P, d, half, crown):
        rows.append([(x * w, y - c * abs(x) ** p * dz, z + c * abs(x) ** p * dy) for x in u])
    return np.array(rows)
