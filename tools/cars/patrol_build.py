"""The Nissan Patrol of the 160 series, the long one with four doors: skin, lamps, windows and bumpers after five photographs
of five cars (refs/patrol.py); round lamps in a black grille, white roof, the spare wheel on the tail door.
   python export.py patrol …"""
import json
import os
import patrol
import wheels
from kit import *
from pride131_build import part_of
from renault5_build import flush, marry, side_lamp, plate, other
from surface import quiet

WHEELS = dict(front=(1.530, .372), rear=(-1.440, .372), r=.372, x=.698, w=.200)
INFO = dict(arch=.80, cowl=.80, L=4.86, W=1.70, H=1.80, front=2.215, rear=-2.645, hinge=[.83, .90], door=[-.17, .90, .46, 1.14])
WHITE = hexa('#e9e7df')  # the roof
FINE = Quality(.19, .042, .18, .0014, 2, shine=.058)
TRIM = hexa('#111214')
PLASTIC = hexa('#17181b')
GAP_A = [(.860, .464), (.867, .52), (.873, .64), (.891, .84), (.900, .975), (.890, 1.08), (.853, 1.145)]
GUTTER = [(.853, 1.145), (.775, 1.225), (.620, 1.405), (.475, 1.572), (.435, 1.607), (.385, 1.624), (.30, 1.630), (-.112, 1.630)]
GAP_B = [(-.172, .464), (-.180, .64), (-.178, .855), (-.173, 1.02), (-.168, 1.142), (-.160, 1.20), (-.142, 1.396), (-.112, 1.630)]
GAP_C = [(-.112, 1.630), (-.60, 1.632), (-1.045, 1.632), (-1.049, 1.352), (-1.064, 1.185), (-1.098, 1.148), (-1.124, 1.110), (-1.129, 1.04), (-1.129, .92), (-1.123, .875), (-1.085, .852), (-1.036, .836), (-.985, .795), (-.950, .715), (-.921, .635), (-.890, .545), (-.862, .490), (-.828, .464)]
F_ARCH = [(1.940, .30), (1.932, .52), (1.905, .64), (1.880, .755), (1.846, .826), (1.80, .858), (1.74, .868), (1.58, .870), (1.425, .867), (1.36, .848), (1.298, .79), (1.238, .70), (1.186, .59), (1.138, .487), (1.108, .40), (1.09, .30)]
R_ARCH = [(-.905, .30), (-.918, .43), (-.955, .58), (-1.005, .70), (-1.050, .765), (-1.10, .790), (-1.19, .797), (-1.37, .796), (-1.535, .789), (-1.610, .766), (-1.685, .70), (-1.758, .61), (-1.814, .52), (-1.848, .44), (-1.86, .30)]
F_PATH = [(0, 0, 2.215), (.35, 0, 2.213), (.60, 0, 2.206), (.735, 0, 2.193), (.80, 0, 2.158), (.842, 0, 2.090), (.856, 0, 2.02), (.857, 0, 1.955)]
R_PATH = [(0, 0, -2.482), (.35, 0, -2.480), (.60, 0, -2.474), (.735, 0, -2.462), (.80, 0, -2.428), (.842, 0, -2.372), (.856, 0, -2.31), (.857, 0, -2.235)]
GUT = [(.445, 1.634), (.25, 1.6445), (-.30, 1.6485), (-1.10, 1.6495), (-2.06, 1.6485), (-2.118, 1.645)]  # the rain gutter


def wheel(lod):
    return wheels.patrol_steel(lod)


def flare(B, R, foot):
    """The wheel opening's edge stands out from the side as a band 4 cm wide with a sharp outer edge."""
    side, lod = B.side, B.lod
    P = [p for p in smooth(R, .004) if p[1] > foot]
    d, _ = distance(side, [side.side(*p) for p in P])
    up = np.clip((side.P[..., 1] - foot) / .05, 0, 1)
    side.push(.0125 * up / (1 + np.exp(np.clip((d - .040) / .0045, -40, 40))))
    if lod < 2:
        # (Every row has its points at the same places along the arch, so that no triangle leaps over a row.)
        L = LineString([side.side(*p) for p in P])
        n = int(L.length / (.022 if lod == 0 else .10))
        k = np.linspace(.002, .998, n)
        p, a, b = (np.array([L.interpolate(np.clip(i + d, 0, 1), normalized=True).coords[0] for i in k]) for d in (0, -.012, .012))
        t = (b - a) / np.linalg.norm(b - a, axis=1, keepdims=True)
        out = np.stack([-t[:, 1], t[:, 0]], 1)
        out *= np.sign((out * (p - p.mean(0))).sum())
        for w in ((.018, .029, .036, .043, .050, .060) if lod == 0 else (.034, .046)):
            side.creases.append([q for q in map(tuple, p + out * w) if not quiet(side, q) for _ in (0, 1)])


def ring_at(B, x, y, r):
    f = B.side.front
    return Polygon([f(x + r * np.cos(a), y + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, (32, 16, 9)[B.lod], endpoint=False)])


def rect(B, x0, x1, y0, y1, r=.012, lean=0.0):
    """A rounded field on the nose; from the middle of the car on if x0 is 0."""
    f, n = B.side.front, 6
    P = [(x, y0) for x in np.linspace(x0, x1, n)] + [(x + lean, y1) for x in np.linspace(x1, x0, n)]
    P = Polygon([(-.06, f(.0012, y)[1]) if x <= .001 else f(x, y) for x, y in P]).buffer(0)
    return (P.buffer(-r).buffer(r, quad_segs=3) if B.lod == 0 else P).intersection(B.W)


def nose(B, door):
    side, hood, m, q, W, lod, one = B.side, B.hood, B.m, B.q, B.W, B.lod, B.car.one['body']
    zc, low, top = side.side, side.t[0], B.top_t()
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    fend = Polygon([(-1, low - 1), (zc(.86, .464)[0], low - 1), *zy(GAP_A), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([door, box(side.u(8), top, 99, 99)]))
    # The black panel from corner to corner, its ends ribbed.
    face = B.poly(['f', (0, 1.021, 0), (.26, 1.017), (.52, 1.012), (.66, 1.008), (.705, 1.004)], ['s', (2.016, 1.003), (2.000, .990), (1.994, .965), (1.993, .82), (1.995, .785), (2.004, .771)], ['f', (.705, .770), (.60, .771), (.30, .774), (0, .776, 0)])
    shine = face.buffer(.0016)
    # The bonnet's edge comes down between grille and wing.
    lines = []
    if lod < 2:
        a = side.P[4 * side.cu, 7 * side.cv]
        lines.append(LineString([side.near(a), side.front(.672, 1.030), side.front(.6735, 1.006)]).buffer(.0022, cap_style='flat'))
        lines.append(LineString([side.front(max(x, .0012), y) if x else (-.05, side.front(.0012, y)[1]) for x, y in ((0, 1.0235), (.26, 1.0195), (.52, 1.0145), (.674, 1.0105))]).buffer(.0034, cap_style='flat'))
    slots = [rect(B, 0, .130, .7085, .7415), rect(B, .158, .436, .7075, .7405), rect(B, 0, .130, .6605, .6925), rect(B, .162, .442, .6595, .6915)]
    ind = rect(B, .498, .709, .6735, .7305, .006)
    amber = ind.intersection(rect(B, .40, .6385, .60, .80, 0))
    marker = Polygon([zc(*p) for p in ((2.000, .998), (1.936, 1.010), (1.940, .976), (1.998, .961))]).buffer(-.004).buffer(.004)
    skin = front.difference(unary_union([shine, *slots, ind, marker, *lines]))
    P = side.P[:, 7 * side.cv]
    i4, i8 = 4 * side.cu, 8 * side.cu
    REAR = [(.0012, .962), (.25, .957), (.48, .940), (.62, .915), (.72, .890)]
    e = i4 + int(np.argmin(np.abs(P[i4:i8 + 1, 2] - .895)))
    edge = lambda a, b: [(side.s[i], top) for i in range(a, b + 1)]
    flush(B, side, skin, edge(0, i4))
    L = [hood.top(*p) for p in smooth(REAR, .04)]
    L = [(-1, L[0][1]), *L, (L[-1][0] + 1, L[-1][1])]
    all_ = hood.whole()
    before = Polygon([*L, (99, -1), (-1, -1)]).buffer(0)
    behind = all_.difference(before)
    vent = NONE
    if lod < 2:  # the slotted strip before the windscreen
        vent = Polygon([hood.top(max(x, .0012), z) if x else (-.05, hood.top(.0012, z)[1]) for x, z in ((0, .944), (.25, .938), (.44, .924), (.44, .912), (.25, .926), (0, .932))]).buffer(0).intersection(all_)
    if lod == 0:  # (so large and so flat a sheet shows every facet)
        B.q = B.car.q = Quality(.13, .046, .13, .0015, 2, shine=.050)
    flush(B, hood, all_.intersection(before), [(a, 0) for a in hood.s])
    flush(B, hood, behind.difference(vent), [(hood.s[-1], b) for b in hood.t])
    if lod == 0:
        B.q = B.car.q = FINE
    if lod < 2:
        shut = Polygon([(side.s[i4], top + .02), *[(side.s[i], top - .0042) for i in range(i4, e + 1)], (side.s[e], top + .02)])
        panel(m['body'], side, shut.intersection(W), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.006, lip=False)
        for g in lines:
            B.recess(g.intersection(W).difference(shine), .010)
        w = .0045
        B.weld(side, Polygon([*[(side.s[i], top + .001) for i in range(0, i4 + 1)], *[(side.s[i], top - w) for i in range(i4, -1, -1)]]))
        B.weld(hood, box(-1, -1, 99, w).difference(box(hood.s[-1] - .004, -1, 99, 99)))
        panel(m['body'], hood, vent, q, hexa('#0a0a0b'), 0, lift=-.004, lip=False)
        if lod == 0:
            for x in np.linspace(.012, .43, 30):
                z = np.interp(x, [0, .25, .44], [.938, .932, .918])
                rail(m['body'], hood, [hood.top(x, z - .007), hood.top(x, z + .007)], -.001, .0025, PAINT, 1)
    # ---- the black panel with its grille and the round lamps
    lamp = (.6165, .8805)
    if lod == 2:
        r = ring_at(B, *lamp, .088)
        B.skin(face.difference(r), PLASTIC, 0)
        panel(m['lights'], side, r, q, hexa('#a9b2bc'), 10, lip=False)
        for g in slots:
            panel(m['body'], side, g, q, hexa('#0a0a0b'), 0, lift=.004, lip=False)
        panel(m['body'], side, ind, q, hexa('#c8641a'), 0, lift=.004, lip=False)
    else:
        hole = ring_at(B, *lamp, .0985)
        field = Polygon([(-.06, side.front(.0012, .962)[1]), *[side.front(x, y) for x, y in ((.02, .962), (.26, .962), (.513, .959), (.500, .915), (.496, .870), (.503, .840), (.519, .815), (.34, .812), (.02, .806))], (-.06, side.front(.0012, .806)[1])]).buffer(0).intersection(W)
        B.skin(face.difference(unary_union([hole, field])), PLASTIC, 0, depth=.016)
        B.recess(field, .050, wall=PLASTIC, floor=hexa('#050506'))
        cells = Quality(.10, .03, .14, .0014, 2) if lod == 0 else q
        f = side.front
        for k, y in enumerate((.9255, .8915, .8570, .8225)):  # slats, uprights
            g = LineString([(-.05, f(.0012, y)[1]), *[f(x, y) for x in np.linspace(.0012, .53, 12)]]).buffer(.0052, cap_style='flat').intersection(field)
            panel(m['body'], side, g, cells, PLASTIC, 0, lift=-.014, depth=.014)
        for x in (0, .157, .344):
            g = LineString([f(max(x, .0012), .79), f(max(x, .0012), .98)]).buffer(.0055, cap_style='flat').intersection(field)
            panel(m['body'], side, g, cells, PLASTIC, 0, lift=-.006, depth=.022)
        if lod == 0:
            for y in (.945, .909, .875, .841):
                g = LineString([f(x, y) for x in np.linspace(.0012, .505, 6)])
                rail(m['body'], side, list(g.coords), -.040, .004, hexa('#26282b'), 0, flat=.5)
        B.lampbox(hole, .080, far=(hexa('#a9b2bc'), None), wall=hexa('#111214'), floor=hexa('#141517'), wsurf=0, edge=.0095)
        B.bowl(*lamp, .0855, deep=.060, back=.016, ring_=CHROME)
        if lod == 0:
            for x in np.linspace(-.066, .066, 9):
                y = np.sqrt(.0855 ** 2 - x ** 2) * .95
                rail(m['body'], side, [side.front(lamp[0] + x, lamp[1] + t * y) for t in np.linspace(-1, 1, 5)], -.0068, .0009, hexa('#cfd3d6'), 9)
        for y in ((.80, .840, .880, .920, .960) if lod == 0 else (.82, .88, .94)):  # the ribs of its ends
            rail(m['body'], side, [side.front(.715, y), side.front(.735, y), zc(2.012, y), zc(1.999, y)], .0008, .0042, hexa('#0d0e10'), 0, flat=.7)
        # The name in plain letters.
        letters(B.car, 'body', Raised(side, -.006), 'NISSAN', 0, .8745, .064, side.front, hexa('#d4d6d8'), 3, wide=1.62, bold=.17)
        for g in slots:
            B.recess(g, .030, wall=PAINT, floor=hexa('#070708'), wsurf=1)
        B.lampbox(ind, .022, (('amber', amber), ('clear', None)), far=(hexa('#c8641a'), None), wall=hexa('#8c8f94'), floor=hexa('#9aa0a6'), edge=.004, lens_lift=.002)
        panel(m['body'], side, amber.buffer(-.005), B.rough, hexa('#d2701c'), 9, lift=-.016, lip=False)
        B.lit('blink', amber.buffer(-.005), hexa('#ff8a1a'), -.010)
        B.ribs(ind.buffer(-.004), 13, -.004, .0011, hexa('#d8b48a'), 2, across=False)
        c, u_, v_, n = frame(side, marker.centroid.coords[0])
        superblob(m['body'], c, [u_, v_, n], (.034, .021, .009), TRIM, 0, e=.3, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2)
        superblob(m['body'], c + n * .003, [u_, v_, n], (.028, .015, .0105), hexa('#d9691c'), 9, e=.3, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2)
        superblob(m['blink'], c + n * .003, [u_, v_, n], (.027, .014, .0112), hexa('#ff8a1a'), 0, e=.3, n=3, m=2)
        B.dark.append(marker)
    front_bumper(B)


class Raised:
    """The surface, a little higher or lower (for letters that stand on bars)."""
    def __init__(self, ch, h):
        self.ch, self.h, self.front, self.back = ch, h, ch.front, ch.back

    def at(self, st):
        return self.ch.at(st) + self.ch.normal(st) * self.h

    def normal(self, st):
        return self.ch.normal(st)


def steel_bumper(B, path, y0, y1, arch):
    """Bright pressed steel in the middle, black ends that reach round to the wheel."""
    lod, m = B.lod, B.m
    s = np.sign(path[0][2])
    if lod == 2:
        B.wrap(path, [(-.05, y0 - .004), (0, y0 + .02), (0, y1 - .01), (-.07, y1)], hexa('#8f9295'), 3, arch)
        return
    P = part_of(path, .735)
    prof = [(-.060, y0 + .002, 0), (-.014, y0 - .003), (-.002, y0 + .004), (0, y0 + .016), (-.004, y0 + .034), (-.0045, y1 - .040), (0, y1 - .020), (-.003, y1 - .006), (-.016, y1), (-.120, y1 + .001, 0)]
    B.wrap(P, prof, CHROME, 3, deep=0)
    rubber = [(-.060, y0 - .003, 0), (-.012, y0 - .008), (.004, y0 + .002), (.009, y0 + .02), (.009, y1 - .02), (.004, y1), (-.010, y1 + .007), (-.110, y1 + .007, 0)]
    B.wrap(path, rubber, PLASTIC, 0, arch, x0=.728, deep=.012)
    C = smooth_path(np.array(path, float), 200)
    z = lambda x: float(np.interp(x, C[:, 0], C[:, 2]))
    if lod == 0:
        for x in (.30, .52, .69):
            for y in (y0 + .042, y1 - .048):
                revolve(m['body'], (x, y, z(x) - s * .0045), (0, 0, s), [(.0105, -.001), (.0095, .004), (.005, .0065), (0, .007)], CHROME, 3, 7)
    # What closes its ends towards the wheel.
    ze = path[-1][2] + s * .004
    V = [(.42, y0, ze), (.850, y0, ze), (.862, y0 + .02, ze), (.862, y1 - .01, ze), (.845, y1 + .004, ze), (.42, y1 + .004, ze)]
    for n in (-1, 1):
        m['body'].add(V, [(0, 0, n)] * 6, [(0, i, i + 1) for i in range(1, 5)], hexa('#0b0c0d'), 0)
    # Brackets.
    slab(m['body'], (.42, (y0 + y1) / 2, path[0][2] - s * .13), (.07, .09, .20), hexa('#121315'), 4)


def front_bumper(B):
    steel_bumper(B, F_PATH, .515, .675, None)
    B.info['plates'] = [plate(B, .600, 2.2155, 1)]


def tail(B):
    side, m, lod, q, W, one = B.side, B.m, B.lod, B.q, B.W, B.car.one['body']
    at = lambda *P: [side.near(p) for p in P]
    lamp = Polygon(at((.822, .961, -2.316), (.752, .963, -2.350), (.681, .963, -2.371), (.672, .815, -2.377), (.667, .667, -2.377), (.742, .666, -2.360), (.818, .666, -2.330), (.823, .815, -2.322))).buffer(-.004).buffer(.004, quad_segs=3)

    def between(y0, y1):
        a, b = side.near((.67, y0, -2.377)), side.near((.82, y0, -2.325))
        c, d = side.near((.67, y1, -2.377)), side.near((.82, y1, -2.325))
        x = lambda p, q_: (2 * p[0] - q_[0], 2 * p[1] - q_[1])
        return Polygon([x(a, b), x(b, a), x(d, c), x(c, d)]).buffer(0)
    amber, red, clear = (lamp.intersection(between(*a)) for a in ((.851, 1.02), (.7345, .851), (.60, .7345)))
    B.lampbox(lamp, .034, (('red', red), ('amber', amber), ('clear', clear)), far=(hexa('#8d1a18'), red), wall=hexa('#6a2a1a'), floor=hexa('#6b4a40'), wsurf=0, edge=.007)
    if lod < 2:
        inner = shrink(side, lamp, .009)
        for g, c, on, k in ((red, '#c01e1c', '#ff1a14', 'brake'), (amber, '#d2701c', '#ff8a1a', 'blink'), (clear, '#9ba0a6', '#f4f7ff', 'reverse')):
            g = inner.intersection(g)
            panel(m['body'], side, g, B.rough, hexa(c), 9, lift=-.026, lip=False)
            B.lit(k, g.buffer(-.002), hexa(on), -.016)
        B.ribs(inner, 10, -.008, .0011, hexa('#8a2418'), 0, k=6)
        for y in (.851, .7345):
            g = LineString([side.near((x, y, z)) for x, z in ((.66, -2.38), (.74, -2.362), (.83, -2.32))]).buffer(.0016).intersection(shrink(side, lamp, .006))
            panel(m['body'], side, g, q, hexa('#3a0a0d'), 0, lift=-.0012, lip=False)
    # ---- the window in the tail door, a broad black seal
    P = [(.0012, 1.622, -2.244), (.30, 1.620, -2.240), (.560, 1.614, -2.222), (.625, 1.602, -2.215), (.650, 1.575, -2.215), (.668, 1.42, -2.262), (.684, 1.26, -2.314), (.684, 1.215, -2.327), (.662, 1.196, -2.332), (.60, 1.192, -2.334), (.30, 1.190, -2.338), (.0012, 1.189, -2.339)]
    e = at(*P)
    glass = Polygon([(p[0], side.t[-1] + .05) if i in (0, len(e) - 1) else p for i, p in enumerate(smooth(e, .015))]).buffer(0).intersection(W)
    if lod == 2:
        B.info['plates'].append(dict(plate(B, .742, -2.379, -1), x=-.33))
        return [lamp], [], glass
    # The door's gap, from the window's corner down; a step across it over the plate.
    D = at((.740, 1.142, -2.334), (.722, 1.08, -2.350), (.700, .990, -2.367), (.6625, .960, -2.374), (.6585, .83, -2.378), (.654, .66, -2.377), (.650, .612, -2.375), (.630, .598, -2.376)) + [side.back(x, .597) for x in (.45, .25, .0012)]
    D[-1] = (side.s[-1] + .05, D[-1][1])
    gate = LineString(smooth(D, .012)).buffer(.0028, cap_style='flat')
    # Handle, number plate (on the car's right) with its lamp.
    M = Mesh()
    slab(M, (.33, .742, -2.383), (.535, .122, .012), hexa('#1d1f24'), 0)
    slab(M, (.33, .742, -2.388), (.51, .104, .012), hexa('#f2f2f2'), 0)
    B.info['plates'].append(dict(x=-.33, y=.742, z=-2.3975, f=-1, w=.51, h=.104))
    superblob(M, (.33, .822, -2.392), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.075, .012, .016), PLASTIC, 0, e=.4, n=6 if lod == 0 else 3, m=3 if lod == 0 else 2)
    superblob(M, (.30, .888, -2.385), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.088, .024, .016), PLASTIC, 0, e=.45, n=8 if lod == 0 else 3, m=4 if lod == 0 else 2)
    superblob(M, (.325, .888, -2.398), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.050, .012, .010), hexa('#2b2d30'), 3, e=.45, n=5 if lod == 0 else 2, m=3 if lod == 0 else 2)
    other(B, M)
    letters(B.car, 'body', side, 'PATROL', .50, 1.045, .030, side.back, color=hexa('#d9dcdf'), surf=3, wide=1.25, bold=.15)
    B.recess(gate.difference(lamp).intersection(W), .012)
    return [lamp], [gate], glass


def spare(B):
    """The spare wheel on its carrier, on the car's left of the tail."""
    lod, one = B.lod, B.car.one['body']
    c = np.array([.272, 1.000, -2.545])
    w = wheels.patrol_steel(min(lod + 1, 2) if lod else 1, w=.190, hub=False)
    P, N, C, S, T = w.arrays()
    turn = lambda V: np.stack([-V[:, 2], V[:, 1], -V[:, 0]], 1) * [-1, 1, 1]
    P, N = turn(P) + c, turn(N)
    e = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    T = np.where((np.einsum('ij,ij->i', e, N[T].sum(1)) < 0)[:, None], T[:, ::-1], T)
    one.add(P, N, T, C, S)
    revolve(one, c + [0, 0, .06], (0, 0, 1), [(.36, 0), (.20, .020), (0, .020)], hexa('#101113'), 4, (18, 10, 6)[lod])
    if lod == 2:
        return
    k = hexa('#1a1b1e')
    tube(one, [(.660, 1.09, -2.385), (.50, 1.06, -2.425), (.272, 1.03, -2.440)], .017, k, 4, 8 if lod == 0 else 5)
    tube(one, [(.660, .80, -2.400), (.50, .90, -2.425), (.272, .97, -2.440)], .017, k, 4, 8 if lod == 0 else 5)
    for y, z in ((1.09, -2.362), (.80, -2.390)):
        slab(one, (.672, y, z), (.055, .070, .030), k, 4)
    revolve(one, c + [0, 0, -.022], (0, 0, -1), [(.048, -.03), (.046, .018), (.030, .022), (0, .022)], k, 3, 14 if lod == 0 else 7)
    revolve(one, c + [0, 0, -.040], (0, 0, -1), [(.014, 0), (.013, .026), (0, .027)], hexa('#8d9194'), 3, 6)


def chassis(B):
    lod = B.lod
    if lod == 2:
        return
    body, o, c = B.m['body'], B.car.one['body'], hexa('#141517')
    slab(body, (.40, .500, -.12), (.07, .11, 4.40), c, 4)
    n = 10 if lod == 0 else 6
    for z, x in ((WHEELS['rear'][0], -.05), (WHEELS['front'][0], .22)):
        tube(o, [(-.60, .372, z), (.60, .372, z)], .045, c, 4, n)
        superblob(o, (x, .372, z), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.14, .125, .15), c, 4, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)
        revolve(body, (.585, .372, z), (-1, 0, 0), [(.18, -.03), (.18, .045), (.17, .055), (0, .055)], hexa('#0c0d0e'), 4, 18 if lod == 0 else 9)
        if lod == 0:
            tube(body, [(.50, .46, z + .60), (.50, .395, z + .30), (.50, .372, z), (.50, .395, z - .32), (.50, .46, z - .62)], .022, c, 4, 4)
    tube(o, [(-.05, .385, WHEELS['rear'][0]), (0, .44, .2)], .034, c, 4, n)
    if lod == 0:
        tube(o, [(.30, .42, .9), (.30, .41, -.7), (.26, .47, -1.30), (.42, .43, -1.9), (.46, .41, -2.44)], .024, hexa('#5f5a55'), 3, 9)
    for x, z, y0, y1 in ((.70, -1.905, .23, .50), (.70, 1.075, .23, .47)):  # mud flaps
        slab(body, (x, (y0 + y1) / 2, z), (.25, y1 - y0, .010), hexa('#0d0e0f'), 0)


def build(lod):
    B = Body(lod, patrol.charts(), WHEELS, c1=patrol.C1)
    INFO.pop('mirror', None)
    if lod == 0:
        B.q = B.car.q = FINE
    B.info, B.belt_y, B.sail_z = INFO, 1.150, 9
    side, hood, m, q, W, one = B.side, B.hood, B.m, B.q, B.W, B.car.one['body']
    zc, top, u, v = side.side, B.top_t(), side.u, side.v
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    marry(side, hood, 4, .90)
    side.creases = getattr(side, 'creases', [])
    if lod == 0:
        side.close = .0006
    B.arches(front=dict(swell=0, pts=F_ARCH), rear=dict(swell=0, pts=R_ARCH))
    # ---- the line along the side, the step under it
    line = [['s', (1.90, .974), (1.40, .977), (.90, .979), (0, .979), (-1.1, .979), (-1.9, .978), (-2.22, .976)]]
    B.crease(line, .0055, .011, (.05, .05), step=0, beside=(-.022, -.040, .045))
    for a, b in ((1.13, -.93), (-1.90, -2.24)) if lod != 1 else ():
        B.crease([['s', (a, .655), ((a + b) / 2, .652), (b, .655)]], .0045, .013, (.03, .03), step=.05, beside=(-.045, .045))
    flare(B, F_ARCH, .50)
    flare(B, R_ARCH, .43)
    if lod < 2:  # even rows of points under the windows and along the bonnet's flanks, so that the light runs on unbroken
        for r in ((6.35, 6.6, 6.8, 6.95) if lod == 0 else (6.6, 6.95)):
            side.creases.append([(a, v(r)) for a in np.arange(u(4.3), u(18), .045 if lod == 0 else .13)])
        hood.creases = getattr(hood, 'creases', [])
        for x in ((-.092, -.062, -.040, -.022, 0, .022, .040, .062) if lod == 0 else (-.032, 0, .034)):
            hood.creases.append([hood.top(patrol.flank(z) + x, z) for z in np.linspace(1.00, 1.985, 26 if lod == 0 else 7)])
        for z in ((2.020, 2.000, 1.980, 1.955) if lod == 0 else (2.00,)):
            hood.creases.append([hood.top(x, z) for x in np.linspace(.0012, .53, 14 if lod == 0 else 5)])
    body = B.body
    foot_f = [(-.172, .464), (.35, .462), (.860, .464)]
    foot_r = [(-.828, .464), (-.50, .463), (-.172, .464)]
    front_door = Polygon(zy(GAP_A) + zy(GUTTER) + zy(GAP_B[::-1]) + zy(foot_f)).buffer(0)
    rear_door = Polygon(zy(GAP_B) + zy(GAP_C) + zy(foot_r)).buffer(0)
    doors = unary_union([front_door, rear_door])
    cabin = box(u(8), top, u(patrol.C1), side.t[-1])
    screen = B.uv([(8.03, 14.2), (8.03, 12.6), (8.03, 11.35), (8.06, 11.06), (8.16, 10.96), (8.40, 10.94), (8.7, 10.95), (8.90, 11.0), (8.98, 11.08), (9.01, 11.25), (9.01, 12.4), (9.01, 14.2)])
    win_f = Polygon(zy([(.783, 1.160, 0), (.70, 1.258), (.440, 1.557), (.408, 1.588), (.365, 1.603), (.30, 1.607), (-.066, 1.606, 0), (-.052, 1.162, 0), (.40, 1.160), (.783, 1.160, 0)])).buffer(0).intersection(front_door.buffer(-.012))
    win_r = Polygon(zy([(-.206, 1.163, 0), (-.219, 1.607, 0), (-.60, 1.610), (-1.010, 1.609), (-1.026, 1.595), (-1.034, 1.42), (-1.046, 1.26), (-1.058, 1.180), (-1.050, 1.166), (-1.02, 1.163), (-.60, 1.162), (-.206, 1.163, 0)])).buffer(0).intersection(rear_door.buffer(-.012))
    quarter = Polygon(zy([(-1.164, 1.590), (-1.176, 1.614), (-1.21, 1.623), (-1.30, 1.625), (-1.90, 1.624), (-1.955, 1.617), (-1.988, 1.592), (-2.030, 1.42), (-2.072, 1.25), (-2.078, 1.195), (-2.060, 1.170), (-2.02, 1.160), (-1.95, 1.158), (-1.28, 1.158), (-1.225, 1.163), (-1.206, 1.188), (-1.185, 1.40), (-1.164, 1.590)])).buffer(0)
    vent = Polygon(zy([(-2.112, 1.250, 0), (-2.216, 1.250, 0), (-2.236, 1.165, 0), (-2.118, 1.165, 0), (-2.112, 1.250, 0)])).buffer(-.005).buffer(.005, quad_segs=2)
    nose(B, front_door)
    tail_o, bits, back = tail(B)
    fend = Polygon([(-1, side.t[0] - 1), (zc(.86, .464)[0], side.t[0] - 1), *zy(GAP_A), (u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([front_door, cabin]))
    fuel = Polygon([zc(*p) for p in ((-1.705, .884), (-1.856, .884), (-1.856, .766), (-1.705, .766))]).buffer(-.008).buffer(.008, quad_segs=3)
    shell = body.difference(unary_union([front, doors, screen, back, quarter, vent, *tail_o, *bits]))
    # The roof is white from the gutter up.
    G = [zc(*p) for p in smooth([(.62, 1.50), (.52, 1.60), *GUT], (.05, .12, .2)[lod])] + [side.near((.655, 1.640, -2.150)), side.near((.640, 1.632, -2.185)), side.near((.50, 1.62, -2.225))]
    white = Polygon([(-5, 99), (-5, G[0][1]), *G, (99, G[-1][1]), (99, 99)]).buffer(0).intersection(cabin).intersection(box(u(8.8), 0, u(17.2), 99))
    e, b = u(patrol.C1), side.t[7 * side.cv]
    keep = lambda c: (side.at(c)[:, 0] < 2e-4) | ((c[:, 0] > e - .012) & (np.abs(c[:, 1] - b) < .005)) | ((np.abs(c[:, 0] - e) < .005) & (c[:, 1] > b - .012))
    if lod == 0:  # (so large and so flat a sheet shows every facet)
        B.car.q = Quality(.10, .04, .12, .0013, 2, shine=.036)
    B.skin(shell.intersection(white), WHITE, 1, open_at=keep)
    B.car.q = B.q
    B.skin(shell.difference(white), open_at=keep)
    if lod < 2:
        B.weld(side, box(u(8) - .001, top - .012, u(8.7), screen.bounds[1] - .003).difference(unary_union([screen, front_door])))
        E = [p for i, p in enumerate(smooth(GUT, .05)) if p[0] > .1 or p[0] < -1.95 or i % (4 if lod == 0 else 9) == 0]
        L = [tuple(p) for p in smooth([zc(*p) for p in ((.72, 1.309), (.60, 1.451), (.505, 1.565), (.460, 1.622))], .06)] + [zc(*p) for p in E]
        n = len(L) - len(E)
        rail(m['body'], side, L[:n + 1], .005, .0070, PAINT, 1, flat=.8)
        rail(m['body'], side, L[n:], .005, .0070, WHITE, 1, flat=.8)
        if lod == 0:
            rail(m['body'], side, [(a, b_ - .0085) for a, b_ in L[n:]], .0025, .0034, hexa('#0b0c0d'), 0, flat=.4)
    INFO['roof'] = [round(float(side.at((back.bounds[0], v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], v(13.5)))[0][2]), 3)]
    B.screen(screen, .022, style='rubber')
    B.screen(back, .024, style='rubber')
    B.screen(quarter, .020, style='rubber')
    B.recess(vent, .012, wall=TRIM, floor=hexa('#060607'))
    if lod == 0:
        for y in np.linspace(1.176, 1.240, 5):
            rail(m['body'], side, [zc(z, y) for z in (-2.122, -2.17, -2.222 + (1.24 - y) * -.1)], -.003, .0032, hexa('#1e2023'), 0, flat=.6)
    # ---- doors
    bar = LineString([zc(.452, 1.14), zc(.440, 1.58)]).buffer(.010, cap_style='flat')
    bar_r = LineString([zc(-.828, 1.14), zc(-.836, 1.63)]).buffer(.008, cap_style='flat')
    B.door('front', front_door, win_f, [win_f.difference(bar)], pane_in=.010, slim=True)
    B.door('rear', rear_door, win_r, [win_r.difference(bar_r)], pane_in=.010)
    B.lever('door', zc(.018, 1.024), .135)
    B.lever('body', zc(-.935, 1.026), .135)
    B.openings(front_door, rear_door, deep=.045)
    B.dark.append(white.buffer(-.012).simplify(.012))  # (no gap there)
    B.linings([front_door, rear_door, quarter], [screen, back], cabin, (1.27, .58), roof_color='#77736a', bonnet=False, fine=.4, skip=box(u(16.2), v(10.2), u(18) + .02, 99).union(box(u(17.3), top - .02, u(18) + .02, 99)).union(box(u(7.3), top - .05, u(8.3), v(11.0))))
    if lod < 2:  # (deep enough to stay under the bonnet's steep flanks)
        panel(m['body'], hood, hood.whole().buffer(-.03), Quality(.4, .12, .4, .006), hexa('#08090a'), 0, lift=-.060, lip=False)
    B.gaps([front_door, rear_door])
    if lod < 2:
        card = Polygon(zy([(-1.14, .86, 0), (-1.14, 1.150, 0), (-2.10, 1.150, 0), (-2.10, .86, 0), (-1.14, .86, 0)]))
        panel(m['body'], side, card.intersection(W), Quality(.2, .07, .3, .004) if lod == 0 else Quality(.5, .2, .5, .01), hexa('#57534a'), K['soft'], lift=-.050, lip=False, back=True)
        p, _, _, n = frame(side, zc(-.037, .951))
        revolve(m['door'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14 if lod == 0 else 6)
        M = Mesh()  # the filler flap, on the car's right only
        g = LineString(list(fuel.exterior.coords)).buffer(.0018)
        panel(M, side, g, q, hexa('#08080a'), 0, lift=.0009, lip=False)
        other(B, M)
    B.shelf(-1.90, -2.27, 1.02, 1.02)
    steel_bumper(B, R_PATH, .458, .605, None)
    spare(B)
    # ---- mirrors on bright arms
    c = (1.005, 1.255, .560)
    B.mirror(c, (.092, .112, .022), turn=.16, color=CHROME, surf=3, back=.020, e=.36, n0=9)
    if lod < 2:
        k = 7 if lod == 0 else 4
        tube(m['door'], [(.842, 1.060, .640), (.900, 1.066, .600), (.975, 1.060, .560), (1.000, 1.020, .555), (.965, .990, .580), (.900, .968, .625), (.846, .958, .655)], .0072, CHROME, 3, k)
        tube(m['door'], [(.995, 1.050, .556), (1.003, 1.14, .552), (1.004, 1.25, .553)], .0066, CHROME, 3, k)
        for y in (1.060, .958):
            p, u_, v_, n = frame(side, zc(.645, y))
            superblob(m['door'], p + n * .006, [u_, v_, n], (.030, .015, .012), BLACK, 0, n=5 if lod == 0 else 3, m=3 if lod == 0 else 2)
    if lod == 0:
        B.wipers(((.56, .06, (.40, 1.262, .860)), (-.02, -.52, (0, 1.268, .880))), (1.225, .93), y0=1.275, rise=.020)
    for x in (.66,) if lod < 2 else ():  # a step along the sills
        tube(m['body'], [(.800, .405, 1.07), (.800, .405, 0), (.800, .405, -.86)], .020, hexa('#8f9295'), 3, 8 if lod == 0 else 5)
    B.under([(-2.35, .64, .50), (-1.90, .72, .46), (-1.86, .46, .50), (-.92, .46, .50), (-.89, .77, .44), (1.09, .77, .44), (1.13, .42, .50), (1.92, .42, .60), (1.95, .68, .615), (2.03, .64, .615)], wall=.98, wall_y=1.07, low=.44, deep=dict(rear=.06), ends=dict(front=(.60, .42), rear=(.42, .44)))
    chassis(B)
    return B.car, side
