"""Pieces every car has, laid on or cut into its surface: lamps, handles, mouldings, grilles, mirrors, plates."""
import numpy as np
from shapely.geometry import LineString, Polygon, Point
from shapely.ops import unary_union
from surface import Mesh, Quality, panel, shrink, tube, superblob, revolve, lips, slab, norm, smooth, polys, interior, fill, tidy

PAINT = (-1.0, -1.0, -1.0)


def paint(f):
    return (-f, -f, -f)


def hexa(h):
    """sRGB hex to linear colour (what the game's vertex colours are)."""
    v = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return tuple(np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4))


BLACK, RUBBER, DARK, CHROME = hexa('#0e0f11'), hexa('#1a1a1c'), hexa('#17181b'), hexa('#c9cdd3')
PLASTIC, GLASS = hexa('#232529'), hexa('#1b2937')
# Kinds of surface, as in the car shader (VehicleModels.js).
S = dict(plain=0, paint=1, gloss=2, metal=3, rubber=4, cloth=6, soft=7, glow=8, trim=9, clear=10, red=11, amber=12)

# (barred, barblue: the two halves of a patrol car's light bar)
PARTS = ['body', 'door', 'glass', 'pane', 'lights', 'brake', 'reverse', 'blink', 'glare', 'barred', 'barblue']


class Car:
    """Half a car while it is being built; every part a mesh."""

    def __init__(self, lod):
        self.lod = lod
        self.q = [Quality(0.16, 0.035, 0.16, 0.0011, 2, shine=0.03), Quality(0.24, 0.05, 0.2, 0.003, 1), Quality(0.5, 0.25, 0.5, 0.014, 0)][lod]
        self.q.coarse = lod == 2
        self.m = {k: Mesh() for k in PARTS}
        self.one = {k: Mesh() for k in PARTS}  # what is not mirrored
        self.gap = 0.0025
        self.paints = {}  # id of a chart -> [(region, colour, surf)]: painted in another colour

    def fit(self, ch, region):
        return shrink(ch, region, self.gap) if self.lod < 2 else region

    def skin(self, part, ch, region, color=PAINT, surf=1, depth=0.014, **k):
        """A panel of bodywork, with its share of the gaps round it."""
        k.setdefault('paints', self.paints.get(id(ch), ()))
        lip = k.pop('lip', True) and self.lod < 2
        panel(self.m[part], ch, self.fit(ch, region), self.q, color, surf, depth=depth, lip=lip, **k)


def frame(ch, st):
    """Place and axes on the surface: (point, towards the tail, up, outwards)."""
    p, n = ch.at(st)[0], ch.normal(st)[0]
    u = ch.at([st[0] + 0.01, st[1]])[0] - ch.at([st[0] - 0.01, st[1]])[0]
    u = norm(u - n * (u @ n))
    v = np.cross(u, n)
    if v[1] < 0:
        v = -v
    return p, u, v, n


def capsule(ch, st, w, h, r, turn=0.0):
    """Rounded rectangle on the surface round a place."""
    c, s = np.cos(turn), np.sin(turn)
    P = Polygon([(st[0] + x * c - y * s, st[1] + x * s + y * c) for x, y in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))])
    return P.buffer(-r).buffer(r, quad_segs=4)


def bead(car, part, ch, line, width, height, color=PAINT, surf=1, ends=True):
    """A raised strip along a line on the surface: flat on top, rounded to the sides, closed at its ends."""
    if car.lod == 2:
        return
    L = LineString(line)
    n = max(2, int(L.length / (0.05 if car.lod == 0 else 0.25)))
    t = np.linspace(0, L.length, n + 1)
    e = min(0.006, L.length / 9)
    t = np.r_[0, 0.25 * e, e, t[1:-1], L.length - e, L.length - 0.25 * e, L.length]
    k = np.interp(t, [0, 0.25 * e, e, L.length - e, L.length - 0.25 * e, L.length], [0, 0.7, 1, 1, 0.7, 0])
    C = np.array([L.interpolate(a).coords[0] for a in t])
    d = norm(np.gradient(C, axis=0))
    side = np.stack([-d[:, 1], d[:, 0]], 1)
    prof = [(-1, 0), (-0.97, 0.45), (-0.88, 0.8), (-0.65, 0.97), (0, 1.0), (0.65, 0.97), (0.88, 0.8), (0.97, 0.45), (1, 0)] if car.lod == 0 else [(-1, 0), (-0.8, 0.9), (0.8, 0.9), (1, 0)]
    G = []
    for a, h in prof:
        st = C + side * a * width / 2
        G.append(ch.at(st) + ch.normal(st) * (h * height * k + 0.0003)[:, None])
    G = np.array(G)
    N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
    O = ch.normal(C)
    N[np.einsum('ijk,jk->ij', N, O) < 0] *= -1
    w, r = G.shape[1], G.shape[0]
    q = (np.arange(r - 1)[:, None] * w + np.arange(w - 1)).ravel()
    T = np.concatenate([np.stack([q, q + 1, q + w + 1], 1), np.stack([q, q + w + 1, q + w], 1)])
    car.m[part].add(G.reshape(-1, 3), N.reshape(-1, 3), T, color, surf)


def handle(car, part, ch, st, length=0.165, color=PAINT, surf=1):
    """Pull handle over a dark hollow. Returns the hollow (to be cut out of the door)."""
    p, u, v, n = frame(ch, st)
    if car.lod == 2:
        return None
    A = [u, v, n]
    k = dict(n=8, m=5) if car.lod == 0 else dict(n=4, m=2)
    superblob(car.m[part], p + n * 0.016 + v * 0.004, A, (length / 2, 0.0135, 0.0075), color, surf, e=0.45, **k)
    for s in (-1, 1):
        superblob(car.m[part], p + n * 0.005 + u * s * (length / 2 - 0.014), A, (0.014, 0.0125, 0.013), color, surf, e=0.5, **(dict(n=5, m=3) if car.lod == 0 else dict(n=3, m=1)))
    hole = capsule(ch, st, length * 0.62, 0.044, 0.019)
    if car.lod == 0:
        out = car.m[part]
        V, T = fill(tidy(hole, car.q), interior(ch, hole, 0.02, 0.01, 0.1))
        d = np.array([hole.exterior.distance(Point(q)) for q in V])
        h = -0.013 * np.sqrt(np.clip(d / 0.02, 0, 1))
        N = ch.normal(V)
        c = p
        P = ch.at(V) + N * h[:, None]
        out.add(P, norm(N * 0.7 - norm(P - c + 1e-9) * np.clip(1 - d / 0.02, 0, 1)[:, None]), T, paint(0.55), 1)
        return hole
    return None


def bowl(out, c, axis, r, depth, color=CHROME, surf=9, segs=20, rings=4, squash=(1, 1)):
    """A lamp's reflector, open towards `axis`; c is the middle of its mouth."""
    pr = [(r * k, -depth * (1 - k * k)) for k in np.linspace(0, 1, rings + 1)[::-1]]
    revolve(out, c, axis, pr, color, surf, segs, squash)


def bulb(out, c, axis, r, color, segs=10):
    revolve(out, c, axis, [(r, -r), (r, 0), (r * 0.72, r * 0.7), (0, r)], color, 8, segs)


def inset(ch, region, d):
    return region.buffer(-d, quad_segs=3)


def deepest(ch, c, r, sgn, back=0.008):
    """How far back a lamp's mouth must lie to stay behind the lens. c: (x, y)."""
    look = ch.front if sgn > 0 else ch.back
    z = [ch.at(look(c[0] + r * np.cos(a), c[1] + r * np.sin(a)))[0][2] for a in np.linspace(0, 2 * np.pi, 10)]
    return (min(z) - back) if sgn > 0 else (max(z) + back)


def text(s):
    """Letters as lines on a 5 x 7 grid (for the names on the boot lid)."""
    F = {'S': [[(4, 6), (3, 7), (1, 7), (0, 6), (0, 4.6), (1, 3.7), (3, 3.3), (4, 2.4), (4, 1), (3, 0), (1, 0), (0, 1)]], 'O': [[(1, 0), (0, 1), (0, 6), (1, 7), (3, 7), (4, 6), (4, 1), (3, 0), (1, 0)]], 'R': [[(0, 0), (0, 7), (3, 7), (4, 6), (4, 4.5), (3, 3.5), (0, 3.5)], [(2, 3.5), (4, 0)]],
         'E': [[(4, 7), (0, 7), (0, 0), (4, 0)], [(0, 3.6), (3.4, 3.6)]], 'N': [[(0, 0), (0, 7), (4, 0), (4, 7)]], 'A': [[(0, 0), (2, 7), (4, 0)], [(0.8, 2.4), (3.2, 2.4)]], 'M': [[(0, 0), (0, 7), (2.2, 2.5), (4.4, 7), (4.4, 0)]], 'D': [[(0, 0), (0, 7), (2.6, 7), (4, 5.6), (4, 1.4), (2.6, 0), (0, 0)]],
         'P': [[(0, 0), (0, 7), (3, 7), (4, 6), (4, 4.5), (3, 3.5), (0, 3.5)]], 'U': [[(0, 7), (0, 1), (1, 0), (3, 0), (4, 1), (4, 7)]], 'G': [[(4, 6), (3, 7), (1, 7), (0, 6), (0, 1), (1, 0), (3, 0), (4, 1), (4, 3.3), (2.4, 3.3)]], 'T': [[(0, 7), (4.4, 7)], [(2.2, 7), (2.2, 0)]], 'L': [[(0, 7), (0, 0), (3.8, 0)]], 'X': [[(0, 0), (4, 7)], [(0, 7), (4, 0)]], 'I': [[(0, 0), (0, 7)]], 'H': [[(0, 0), (0, 7)], [(4, 0), (4, 7)], [(0, 3.5), (4, 3.5)]], '4': [[(3.1, 0), (3.1, 7), (0, 2.2), (4.2, 2.2)]], '0': [[(1, 0), (0, 1), (0, 6), (1, 7), (3, 7), (4, 6), (4, 1), (3, 0), (1, 0)]], '5': [[(3.8, 7), (.3, 7), (0, 4), (3, 4.2), (4, 3.2), (4, 1), (3, 0), (0, .3)]],
         '2': [[(0, 6), (1, 7), (3, 7), (4, 6), (4, 4.4), (0, 0), (4, 0)]], '6': [[(3.6, 7), (1.6, 5.2), (0, 2.6), (0, 1), (1, 0), (3, 0), (4, 1), (4, 2.9), (3, 3.9), (1, 3.9), (.2, 3.1)]], '7': [[(0, 7), (4, 7), (1.3, 0)]],
         'Y': [[(0, 7), (2.2, 3.5), (4.4, 7)], [(2.2, 3.5), (2.2, 0)]], 'Z': [[(0, 7), (4.2, 7), (0, 0), (4.2, 0)]], 'K': [[(0, 0), (0, 7)], [(4, 7), (0, 3), (4, 0)]],
         '3': [[(0, 6), (1, 7), (3, 7), (4, 6), (4, 4.6), (3, 3.7), (1.4, 3.7)], [(3, 3.7), (4, 2.6), (4, 1), (3, 0), (1, 0), (0, 1)]], '9': [[(.4, 0), (2.4, 1.8), (4, 4.4), (4, 6), (3, 7), (1, 7), (0, 6), (0, 4.1), (1, 3.1), (3, 3.1), (3.8, 3.9)]], '1': [[(0, 5.2), (1.6, 7), (1.6, 0)]],
         'C': [[(4, 6), (3, 7), (1, 7), (0, 6), (0, 1), (1, 0), (3, 0), (4, 1)]], '+': [[(0, 3.5), (3.4, 3.5)], [(1.7, 1.8), (1.7, 5.2)]]}
    x, out = 0, []
    for c in s:
        g = F.get(c)
        if g:
            out += [[(a + x, b) for a, b in l] for l in g]
            x += max(a for l in g for a, _ in l) + 1.7
        else:
            x += 3
    return out, x - 1.7


def letters(car, part, ch, s, x, y, h, look, color=CHROME, surf=3, wide=1.15, bold=0.075, rear=False):
    """Raised letters; x: middle (car's own axes), read from outside. look: ch.front or ch.back."""
    if car.lod:
        return
    L, w = text(s)
    k = h / 7
    sg = -1 if rear or look == ch.back else 1  # from behind, the car's left is on the left
    for l in L:
        P = []
        for a, b in l:
            X, Y = x + sg * (a - w / 2) * k * wide, y + b * k
            st = look(abs(X), Y)
            p, n = ch.at(st)[0], ch.normal(st)[0]
            if X < 0:
                p, n = p * [-1, 1, 1], n * [-1, 1, 1]
            P.append((p + n * 0.0015, n))
        tube(car.one[part], [p for p, _ in P], h * bold, color, surf, sides=5, up=P[0][1], flat=0.8)


def wheel(lod, r=0.303, w=0.19, rim=0.206, spokes=11, bolts=4, face=0.062, silver='#b9bdc2', bore=0.032, hub=0.066, taper=(0.021, 0.0085), disc=0.128):
    """A road wheel round the x axis, its face towards +x, in metres."""
    m = Mesh()
    segs = (36, 18, 10)[lod]
    tyre, tread, metal = hexa('#222225'), hexa('#17171a'), hexa(silver)
    h = w / 2
    X = (1, 0, 0)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, -h), (r, -h * .8), (r, h * .8), (rim, h)], tyre, 4, segs)
        revolve(m, (0, 0, 0), X, [(rim, h), (rim * .9, h * .8), (0, h * .6)], hexa('#7b7f84'), 9, segs)
        return m
    s = 1
    groove = []
    if lod == 0:
        for a in (-.36, 0, .36):
            groove += [(r, h * (a - .055)), (r - .006, h * (a - .045), tread), (r - .006, h * (a + .045), tread), (r, h * (a + .055), tread)]
    side = [(rim - .003, .74), (rim + .006, .86), (rim + (r - rim) * .32, .985), (rim + (r - rim) * .55, 1.0), (rim + (r - rim) * .8, .93), (r - .006, .82), (r - .0012, .72)]
    if lod == 1:
        side = [side[0], side[3], side[5]]
    P = [(a, -b * h) for a, b in side] + (groove if groove else [(r, 0)]) + [(a, b * h) for a, b in side[::-1]]
    revolve(m, (0, 0, 0), X, P, tyre, 4, segs)
    if lod == 0:  # tread blocks: dark cuts across the shoulders
        for k in range(36):
            a = 2 * np.pi * k / 36
            d, t = np.array([0, np.cos(a), np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
            for sd in (-1, 1):
                p = d * (r + .0004)
                V = [p + np.array([sd * h * .52, 0, 0]) - t * .002, p + np.array([sd * h * .52, 0, 0]) + t * .002, d * (r - .0045) + np.array([sd * h * .83, 0, 0]) + t * .002 + t * .006, d * (r - .0045) + np.array([sd * h * .83, 0, 0]) - t * .002 + t * .006]
                m.add(V, [d + np.array([sd * .4, 0, 0])] * 4, [(0, 1, 2), (0, 2, 3)], hexa('#08080a'), 4)
    # The rim: flange, lip, barrel.
    f = h * .80
    revolve(m, (0, 0, 0), X, ([(rim - .010, -h * .7), (rim - .022, -h * .2), (rim - .020, face - .012), (rim - .012, f - .012), (rim - .008, f - .002), (rim - .002, f), (rim + .001, f - .006)] if lod == 0 else [(rim - .02, -h * .5), (rim - .016, face - .01), (rim, f)])[::-1], metal, 9, segs)
    revolve(m, (0, 0, 0), X, [(rim - .01, -h * .7), (.05, -h * .66)], DARK, 0, segs // 2)
    # Brake disc and caliper.
    revolve(m, (0, 0, 0), X, [(disc, .006), (disc, .016), (.07, .016), (.066, .03), (0, .03)], hexa('#75797e'), 9, segs // 2)
    if lod == 0:
        superblob(m, (.012, .03, -disc + .01), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.032, .06, .034), hexa('#33363a'), 0, n=5, m=3, e=.4)
    # Hub with bolt holes and cap.
    revolve(m, (0, 0, 0), X, [(hub + .004, face - .026), (hub, face - .006), (hub - .008, face), (bore, face + .001), (bore - .001, face - .004), (bore - .003, face - .003), (bore * .55, face + .003), (0, face + .005)], metal, 9, segs // 2 if lod == 0 else 10)
    for k in range(bolts if lod == 0 else 0):
        a = 2 * np.pi * (k + .5) / bolts
        c = np.array([face + .0008, np.cos(a) * .049, np.sin(a) * .049])
        revolve(m, c, X, [(.0092, 0), (0, 0)], hexa('#0c0c0d'), 0, 10)
        revolve(m, c - [.004, 0, 0], X, [(.0062, 0), (.0062, .005), (0, .0055)], CHROME, 3, 6)
    # Spokes: a ridge, broad at the hub.
    R0, R1 = hub - .012, rim - .013
    n = 4 if lod == 0 else 1
    for k in range(spokes):
        a = 2 * np.pi * k / spokes
        d, t = np.array([0, np.cos(a), np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
        rows = []
        for i in range(n + 1):
            u = i / n
            q = R0 + (R1 - R0) * u
            b = taper[0] * (1 - u) ** 1.4 + taper[1] * (1 - (1 - u) ** 1.4)
            x = face - .001 - .010 * u * u
            rows.append([d * q - t * b + np.array([x - .034, 0, 0]), d * q - t * b + np.array([x - .005, 0, 0]), d * q - t * b * .55 + np.array([x, 0, 0]), d * q + t * b * .55 + np.array([x, 0, 0]), d * q + t * b + np.array([x - .005, 0, 0]), d * q + t * b + np.array([x - .034, 0, 0])])
        G = np.array(rows)
        for j, nn in ((0, -t), (1, np.array([.7, 0, 0]) - t * .7), (2, np.array([1.0, 0, 0])), (3, np.array([.7, 0, 0]) + t * .7), (4, t)):
            if lod == 1 and j in (1, 3):
                pass
            V = np.concatenate([G[:, j], G[:, j + 1]])
            q = np.arange(n)
            m.add(V, [nn] * len(V), np.concatenate([np.stack([q, q + 1, q + n + 2], 1), np.stack([q, q + n + 2, q + n + 1], 1)]), metal, 9)
    return m


def plate(car, ch, y, sgn, sunk=0.0):
    """The number plate in its frame (what is written on it is drawn by the game). Returns its place."""
    look = ch.front if sgn > 0 else ch.back
    z = [ch.at(look(x, y + d))[0][2] * sgn for x in (0.002, .1, .2) for d in (-.05, 0, .05)]
    z = (max(z) - sunk) * sgn
    if car.lod == 2:
        slab(car.one['body'], (0, y, z + sgn * .004), (.51, .11, .012), hexa('#dcdcdc'), 0)
    else:
        slab(car.one['body'], (0, y, z + sgn * .004), (.535, .122, .012), hexa('#1d1f24'), 0)
        slab(car.one['body'], (0, y, z + sgn * .009), (.51, .104, .012), hexa('#f2f2f2'), 0)
    return dict(y=y, z=round(float(z + sgn * .0185), 4), f=sgn, w=.51, h=.104)
