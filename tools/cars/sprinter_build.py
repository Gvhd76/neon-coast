"""The Mercedes-Benz Sprinter of 2006, short panel van with the low roof: skin, lamps, doors and bumpers after photographs of
two vans (refs/sprinter.py); unpainted dark grey bumpers and rubbing strips, broad flares, black glass in the tail doors.
   python export.py sprinter …"""
import numpy as np
import shapely
import sprinter
import wheels
from kit import *
from renault5_build import flush, marry, plate, other
from surface import quiet

WHEELS = dict(front=(1.62, .345), rear=(-1.63, .345), r=.345, x=.845, w=.215)
INFO = dict(arch=.80, cowl=1.58, L=5.25, W=1.99, H=2.30, front=2.605, rear=-2.645, hinge=[.955, 1.48], door=[.26, 1.38, .36, 1.30])
FINE = Quality(.18, .042, .18, .0014, 2, shine=.055)
PLASTIC = hexa('#303336')  # bumpers and strips, never painted
TRIM = hexa('#111214')
# ---- places (z, y) on the side
SAIL = [(1.600, 1.245), (1.353, 1.540)]
GAP_A = [(1.068, .355), (1.098, .428), (1.138, .515), (1.190, .605), (1.226, .690), (1.262, .772), (1.310, .824), (1.362, .864), (1.386, .905), (1.389, 1.00), (1.389, 1.15), (1.387, 1.284, 0)]
PILLAR = [(1.345, 1.560), (1.325, 1.622), (1.280, 1.690), (1.185, 1.792), (1.060, 1.928), (.955, 2.030), (.865, 2.078), (.660, 2.112), (.450, 2.128), (.262, 2.136, 0)]
GAP_B = [(.262, 2.136, 0), (.264, 1.98), (.272, 1.80), (.288, 1.44), (.303, 1.075), (.330, .925), (.355, .77), (.362, .56), (.405, .355, 0)]
SLIDE_F = [(.248, 2.150), (.243, 1.92), (.240, 1.63), (.232, 1.34), (.219, 1.08), (.205, .90), (.221, .765), (.203, .565), (.221, .350)]
SLIDE_R = [(-1.052, 2.200), (-1.056, 2.10), (-1.075, 1.76), (-1.083, 1.366), (-1.094, 1.15), (-1.102, .792), (-1.122, .593), (-1.090, .350)]
WINDOW = [(1.387, 1.287, 0), (1.227, 1.322), (1.060, 1.352), (.898, 1.384), (.780, 1.412), (.640, 1.446), (.560, 1.470), (.475, 1.520), (.420, 1.600), (.390, 1.750), (.374, 1.910), (.364, 2.020), (.378, 2.062), (.440, 2.078), (.620, 2.072), (.781, 2.047), (.930, 2.004), (1.045, 1.905), (1.215, 1.726), (1.332, 1.585, 0)]
F_ARCH = [(2.100, .28), (2.074, .40), (2.030, .51), (1.965, .61), (1.905, .700), (1.850, .768), (1.765, .802), (1.625, .813), (1.500, .801), (1.412, .764), (1.332, .705), (1.275, .625), (1.236, .53), (1.210, .42), (1.195, .28)]
R_ARCH = [(-1.158, .28), (-1.178, .377), (-1.226, .480), (-1.284, .591), (-1.378, .709), (-1.497, .793), (-1.640, .821), (-1.800, .803), (-1.935, .735), (-2.030, .635), (-2.098, .525), (-2.145, .42), (-2.165, .28)]
F_FLARE = [(2.060, .729), (2.040, .733), (1.977, .806), (1.872, .895), (1.745, .937), (1.624, .946), (1.508, .932), (1.394, .881), (1.300, .812), (1.232, .737)]
R_FLARE = [(-1.255, .745), (-1.300, .797), (-1.380, .862), (-1.476, .908), (-1.590, .936), (-1.710, .942), (-1.820, .927), (-1.915, .897), (-2.000, .840), (-2.040, .800)]
RECESS = [(.100, 2.030), (.088, 2.070), (.040, 2.092), (-.60, 2.101), (-1.42, 2.111), (-2.05, 2.116), (-2.140, 2.100), (-2.185, 2.050), (-2.210, 1.90), (-2.255, 1.60), (-2.275, 1.440), (-2.262, 1.400), (-2.22, 1.388), (-1.12, 1.358), (-.12, 1.328), (-.045, 1.350), (.012, 1.405), (.055, 1.500), (.084, 1.75), (.100, 2.030)]
TOP_EDGE = [(.18, 2.088), (.040, 2.092), (-.60, 2.101), (-1.42, 2.111), (-2.05, 2.116), (-2.30, 2.117)]
FOOT_EDGE = [(.05, 1.323), (-.12, 1.328), (-1.12, 1.358), (-2.22, 1.388), (-2.30, 1.390)]
R_PATH = [(0, 0, -2.590), (.35, 0, -2.586), (.62, 0, -2.572), (.72, 0, -2.552)]


def wheel(lod):
    return wheels.sprinter_steel(lod)


def depth_in(side, region):
    """How deep every point of the skin lies inside a region (metres; negative outside)."""
    P = [p for g in polys(region) for p in g.exterior.coords]
    d, _ = distance(side, P)
    G = np.meshgrid(side.s, side.t, indexing='ij')
    ins = shapely.contains_xy(region, G[0], G[1])
    return np.where(ins, d, -d)


def rows(B, pts, offsets, pitch):
    """Even rows of mesh points along a line, at distances from it (to the left of its direction)."""
    side = B.side
    L = LineString([side.side(*p) for p in pts])
    n = max(3, int(L.length / pitch))
    k = np.linspace(.002, .998, n)
    p, a, b = (np.array([L.interpolate(np.clip(i + d, 0, 1), normalized=True).coords[0] for i in k]) for d in (0, -.004, .004))
    t = (b - a) / np.linalg.norm(b - a, axis=1, keepdims=True)
    out = np.stack([-t[:, 1], t[:, 0]], 1)
    band = Polygon([*map(tuple, p + out * min(offsets)), *map(tuple, (p + out * max(offsets))[::-1])]).buffer(.003)
    for w in offsets:
        side.tied.append(list(map(tuple, p + out * w)))
        side.creases.append([q for q in map(tuple, p + out * w) if not quiet(side, q) for _ in (0, 1)])
    side.still = getattr(side, 'still', []) + [shapely.prepared.prep(band)]


def flare(B, R, F, foot):
    """The wing stands out round the wheel: a step, then a broad band that rises on to the opening's edge."""
    side, lod = B.side, B.lod
    F = [p for p in smooth(F, .01)]
    e = 1 if F[0][0] > F[-1][0] else -1
    region = Polygon([side.side(z, max(y, .24)) for z, y in [*F, (F[-1][0], .24), (F[0][0], .24)]]).buffer(0)
    P = [side.side(*p) for p in F]
    d, _ = distance(side, P)
    G = np.meshgrid(side.s, side.t, indexing='ij')
    ins = shapely.contains_xy(region, *G)
    up = np.clip((side.P[..., 1] - foot) / .06, 0, 1)
    k = np.clip(d / .018, 0, 1)
    side_ = np.clip(depth_in(side, region) / .11, 0, 1)  # (under its two ends the band grows out of the bumper and the strip without a step)
    side_ = side_ * side_ * (3 - 2 * side_)
    side_ += (1 - side_) * np.clip((side.P[..., 1] - F[0][1]) / .03, 0, 1)
    side.push(np.where(ins, .011 * k * k * (3 - 2 * k) + .015 * np.clip(d / .11, 0, 1), 0) * up * side_)
    if lod < 2:
        sg = 1 if P[0][1] < P[len(P) // 2][1] else -1
        L = LineString(P)
        inside = -1 if region.contains(Point(L.parallel_offset(.02, 'right').interpolate(.5, normalized=True))) else 1
        rows(B, F, [inside * w for w in ((-.005, .003, .010, .018, .035, .060, .085) if lod == 0 else (0, .014, .06))], .030 if lod == 0 else .10)


def dent(B, pts, deep, w):
    """A field pressed into the skin, its edges rounded over w."""
    side = B.side
    R = [side.side(*p) for p in smooth(pts, .02)]
    d = depth_in(side, Polygon(R).buffer(0))
    k = np.clip(d / w, 0, 1)
    side.push(-deep * k * k * (3 - 2 * k))
    if B.lod < 2:
        q = np.array(R)
        for z0, z1 in ((.02, .2), (-9, -2.15)):  # (the upright edges; for the long ones see even())
            for o in ((0, .3, .6, 1.0) if B.lod == 0 else (0, 1)):
                e = Polygon(R).buffer(0).buffer(-max(o * w, 1e-4)).exterior
                c = [e.interpolate(a).coords[0] for a in np.arange(0, e.length, .07 if B.lod == 0 else .2)]
                side.creases.append([a for a, h in zip(c, side.at(np.array(c))) if z0 < h[2] < z1 and 1.45 < h[1] < 2.05 for _ in (0, 1)])


def even(B, u, *lines):
    """Rows along the car with their points at the same places u: lines of heights in the chart, from below upwards."""
    side = B.side
    side.creases += [[p for p in zip(u, v) for _ in (0, 1)] for v in lines]
    side.tied += [list(zip(u, v)) for v in lines]
    side.quiet = getattr(side, 'quiet', []) + [(u, lines[0] - .004, lines[-1] + .004)]


def ring_at(B, x, y, r):
    f = B.side.front
    return Polygon([f(max(x + r * np.cos(a), .0012), y + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, (32, 16, 9)[B.lod], endpoint=False)]).buffer(0)


def nose(B, door):
    side, hood, m, q, W, lod, one = B.side, B.hood, B.m, B.q, B.W, B.lod, B.car.one['body']
    zc, low, top, f, near = side.side, side.t[0], B.top_t(), side.front, side.near
    mid = lambda pts, step=.02: Polygon([(-.06, f(.0012, y)[1]) if x <= .001 else f(x, y) for x, y in smooth(pts, step)]).buffer(0).intersection(W)
    # ---- the outlines
    grille = mid([(0, .983), (.15, .983), (.35, .977), (.470, .966), (.508, .957), (.513, .930), (.497, .880), (.466, .815), (.437, .779), (.395, .756), (.345, .741), (.21, .732), (.08, .729), (0, .729)])
    P = [(.5265, .776, 2.477), (.545, .815, 2.472), (.573, .884, 2.452), (.608, .960, 2.404), (.672, 1.014, 2.353), (.752, 1.056, 2.302), (.822, 1.0985, 2.231), (.862, 1.101, 2.156), (.890, 1.089, 2.108), (.901, 1.066, 2.100), (.905, 1.015, 2.132), (.898, .960, 2.172), (.884, .900, 2.222), (.860, .845, 2.272), (.826, .812, 2.319), (.764, .797, 2.371), (.655, .785, 2.427), (.560, .776, 2.466)]
    lamp = Polygon([near(p) for p in P]).buffer(0)
    if lod == 0:
        lamp = lamp.buffer(-.012).buffer(.012, quad_segs=4)
    # The bumper is a part of the same skin, unpainted: up to this line.
    line = [f(x, y) if x > .001 else (-.06, f(.0012, y)[1]) for x, y in ((0, .6795), (.10, .680), (.25, .686), (.36, .692), (.42, .703), (.52, .706), (.65, .7095), (.77, .716))] + [near(p) for p in ((.871, .721, 2.264), (.920, .726, 2.150), (.941, .730, 2.047), (.955, .724, 1.96), (.964, .7105, 1.880), (.966, .700, 1.84))]
    bumper = Polygon([(-1, low - 1), *smooth(line, .02), (line[-1][0], low - 1)]).buffer(0)
    mouth = mid([(0, .626), (.21, .629), (.40, .633), (.487, .637, 0), (.474, .590), (.458, .556), (.435, .543), (.21, .537), (0, .535)])
    skirt = Polygon([*[zc(*p) for p in smooth(GAP_A[:5], .02)], (zc(1.236, .735)), *[zc(*p) for p in ((1.29, .7285), (1.345, .7255), (1.40, .70), (1.40, .30))], (zc(1.068, .3)[0], low - 1)]).buffer(0)
    fend = Polygon([(-1, low - 1), (zc(1.068, .355)[0], low - 1), *[zc(*p) for p in smooth(GAP_A, .02)], *[zc(*p) for p in SAIL], *[zc(*p) for p in smooth(PILLAR[:5], .02)], (side.u(9), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([door, box(side.u(9), top, 99, 99)]))
    paint_ = front.difference(unary_union([bumper, skirt]))
    lines = []
    if lod < 2:  # the bonnet's edge from the grille's corner to the lamp; the front panel's joint under the lamp
        lines = [LineString([near((.503, .9610, 2.452)), near((.560, .9610, 2.431)), near((.612, .958, 2.409))]).buffer(.0024, cap_style='flat'), LineString([near((.856, .840, 2.276)), near((.865, .790, 2.268)), near((.872, .722, 2.262))]).buffer(.0016, cap_style='flat')]
    skin = paint_.difference(unary_union([grille, lamp.buffer(.0006), *lines]))
    P9 = side.P[:, B.belt * side.cv]
    i3, i9 = 3 * side.cu, 9 * side.cu
    e = i3 + int(np.argmin(np.abs(P9[i3:i9 + 1, 2] - 2.245)))
    edge = lambda a, b: [(side.s[i], top) for i in range(a, b + 1)]
    flush(B, side, skin, edge(0, e))
    all_ = hood.whole()
    vent = NONE
    if lod < 2:
        vent = Polygon([hood.top(x, z) for x, z in ((.264, 1.977), (.341, 1.890), (.733, 1.758), (.689, 1.909))]).buffer(-.006).buffer(.006, quad_segs=2)
    if lod == 0:  # (so large and so flat a sheet shows every facet)
        B.q = B.car.q = Quality(.12, .045, .12, .0014, 2, shine=.045)
    flush(B, hood, all_.difference(vent), [(a, 0) for a in hood.s])
    if lod == 0:
        B.q = B.car.q = FINE
    if lod < 2:
        shut = Polygon([(side.s[e], top + .02), *[(side.s[i], top - .0042) for i in range(e, i9 + 1)], (side.s[i9], top + .02)])
        panel(m['body'], side, shut.intersection(W).difference(lamp), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.006, lip=False)
        for g in lines:
            B.recess(g.intersection(W).difference(lamp), .008)
        w = .0045
        B.weld(side, Polygon([*[(side.s[i], top + .001) for i in range(0, e + 1)], *[(side.s[i], top - w) for i in range(e, -1, -1)]]))
        B.weld(hood, box(-1, -1, 99, w).difference(box(hood.s[-1] - .004, -1, 99, 99)))
        z = hood.t[int(np.argmin(np.abs(hood.P[-1, :, 2] - 2.245)))]
        B.weld(hood, box(hood.s[-1] - w, -1, 99, z))
        # the grids for the cabin's air
        panel(m['body'], hood, vent, q, hexa('#0a0a0b'), 0, lift=-.007, lip=False)
        lips(m['body'], hood, ring(tidy(vent, q)), 1, 0, .008, PAINT, 1, 1)
        c = [np.array(hood.top(x, z)) for x, z in ((.264, 1.977), (.341, 1.890), (.733, 1.758), (.689, 1.909))]
        for t in np.linspace(.07, .93, 11 if lod == 0 else 3):
            a, b = c[0] + (c[1] - c[0]) * t, c[3] + (c[2] - c[3]) * t
            rail(m['body'], hood, [a + (b - a) * k for k in (.02, .35, .67, .98)], -.0010, .0036 if lod == 0 else .007, hexa('#26282b'), 0, flat=.6)
        for t in np.linspace(.12, .88, 6) if lod == 0 else ():
            a, b = c[0] + (c[3] - c[0]) * t, c[1] + (c[2] - c[1]) * t
            rail(m['body'], hood, [a, (a + b) / 2, b], -.0035, .0028, hexa('#1c1e20'), 0, flat=.6)
    # ---- the bumper with its opening, blanks for the fog lamps, tow plugs
    blank = Polygon([f(x, y) for x, y in smooth([(.692, .632, 0), (.75, .635), (.782, .625), (.788, .598), (.780, .565), (.758, .551), (.715, .550), (.694, .558), (.689, .595), (.692, .632, 0)], .01)]).buffer(0)
    seam = []
    if lod < 2:
        seam = [LineString([zc(*p) for p in ((2.052, .568), (2.13, .566), (2.21, .562))]).buffer(.0014, cap_style='flat')]
        if lod == 0:
            seam += [LineString(blank.exterior.coords).buffer(.0014), LineString([f(x, y) for x, y in ((.47, .505), (.62, .507), (.74, .518), (.80, .533), (.835, .556))]).buffer(.0013, cap_style='flat')]
    B.skin(B.body.intersection(bumper).difference(unary_union([mouth, *seam])).difference(door), PLASTIC, 0)
    for g in seam:
        B.recess(g.intersection(W), .005)
    B.skin(B.body.intersection(skirt).difference(door), PLASTIC, 0)
    B.recess(mouth, .060, wall=PLASTIC, floor=hexa('#060607'))
    if lod < 2:
        for y in ((.556, .572, .588, .604) if lod == 0 else (.57, .60)):
            rail(m['body'], side, [f(x, y) for x in np.linspace(.0012, .462, 6)], -.038, .0035, hexa('#1b1d1f'), 0, flat=.6)
        for x in np.linspace(.04, .44, 9) if lod == 0 else ():
            rail(m['body'], side, [f(x, .543), f(x, .626)], -.040, .0028, hexa('#1b1d1f'), 0, flat=.6)
    # ---- grille
    if lod == 2:
        panel(m['body'], side, grille, q, hexa('#0c0d0e'), 0, lip=False)
        for y in (.918, .826):
            g = LineString([(-.05, f(.0012, y)[1]), f(.25, y), f(.47, y)]).buffer(.014, cap_style='flat').intersection(grille)
            panel(m['body'], side, g, q, hexa('#33363a'), 0, lift=.004, lip=False)
    else:
        B.recess(grille, .052, wall=hexa('#1b1d1f'), floor=hexa('#050506'))
        cells = Quality(.10, .03, .14, .0014, 2) if lod == 0 else q
        inner = shrink(side, grille, .003)
        panel(m['body'], side, inner.difference(shrink(side, grille, .017)), cells, hexa('#232528'), 0, lift=-.004, depth=.016)
        for y in (.918, .826):
            g = LineString([(-.05, f(.0012, y)[1]), *[f(x, y) for x in np.linspace(.0012, .51, 10)]]).buffer(.0145, cap_style='flat').intersection(inner)
            panel(m['body'], side, g, cells, hexa('#303338'), 0, lift=-.008, depth=.030)
        net_ = shrink(side, grille, .012)
        for x0 in np.arange(-.30, .56, .042) if lod == 0 else ():
            for s in (-1, 1):
                x = x0 + (0 if s > 0 else .28) + s * np.linspace(0, 1, 12) * .28
                P = [(a, y) for a, y in zip(x, np.linspace(.725, .990, 12)) if .001 < a < .52 and y < np.interp(a, [0, .20, .38, .53], [.984, .983, .976, .958])]
                if len(P) < 2:
                    continue
                L = LineString([f(*p) for p in P])
                g = L.intersection(net_)
                for l in getattr(g, 'geoms', [g]):
                    if l.length > .02:
                        rail(m['body'], side, [l.interpolate(a, normalized=True).coords[0] for a in np.linspace(0, 1, 4)], -.030, .0021, hexa('#2b2d30'), 0, flat=.7)
        # (No maker's sign: a plain ring on a dark plate.)
        n = side.normal(f(.0012, .862))[0] * [0, 1, 1]
        c = side.at(f(.0012, .862))[0] * [0, 1, 1] + n * .010
        up = norm(np.cross(n, [1, 0, 0]))
        up = up if up[1] > 0 else -up
        t = np.linspace(0, 2 * np.pi, 32 if lod == 0 else 14, endpoint=False)
        ring_ = [c + np.array([1, 0, 0]) * .096 * np.cos(a) + up * .096 * np.sin(a) for a in t]
        tube(one, ring_, .0075, CHROME, 3, 7 if lod == 0 else 4, closed=True)
        revolve(one, c - n * .030, n, [(.094, 0), (.092, .012), (.040, .020), (0, .021)], hexa('#1d1f22'), 0, 24 if lod == 0 else 10)
        # The badge on the bonnet, a small plain disc.
        s = hood.top(.0012, 2.415)
        n = hood.normal(s)[0] * [0, 1, 1]
        revolve(one, hood.at(s)[0] * [0, 1, 1], n, [(.024, -.002), (.023, .0025), (.018, .0038), (0, .004)], hexa('#8f979e'), 3, 14 if lod == 0 else 6)
    # ---- lamps
    B.lampbox(lamp, .070, far=(hexa('#a9b2bc'), None), wall=hexa('#a7abb0'), floor=hexa('#9298a0'), edge=.0050, wsurf=9)
    if lod < 2:
        L = shrink(side, lamp, .008)
        band = [near(p) for p in ((.56, .925, 2.43), (.624, .955, 2.403), (.712, .968, 2.354), (.819, .995, 2.273), (.863, 1.015, 2.215), (.905, 1.085, 2.08))]
        upper = Polygon([*band, (band[-1][0] + .05, top + .1), (band[0][0] - .05, top + .1)]).buffer(0).intersection(L)
        panel(m['body'], side, upper, B.rough, hexa('#d9dcdf'), 9, lift=-.026, lip=False)
        rail(m['body'], side, [near(p) for p in ((.600, .940, 2.415), (.712, .968, 2.354), (.819, .995, 2.273), (.863, 1.015, 2.215), (.892, 1.065, 2.12))], -.024, .0035, CHROME, 3)
        B.ribs(upper, 6, -.012, .0010, hexa('#c9cdd1'), 9, across=True, edge=.006, k=6)
        B.lit('blink', upper.intersection(box(near((.75, 1.05, 2.30))[0], -9, 99, 99)), hexa('#ff8a1a'), -.018)
        B.bowl(.752, .884, .080, deep=.052, back=.020, ring_=CHROME)
        B.bowl(.646, .846, .040, deep=.034, back=.020, ring_=CHROME, glow=False)
        p, u, v, n = frame(side, near((.845, .983, 2.250)))
        revolve(m['body'], p - n * .016, n, [(.026, 0), (.022, -.008), (.010, -.022), (0, -.024)], CHROME, 9, 12 if lod == 0 else 6)
        superblob(m['body'], p - n * .024, [u, v, n], (.010, .010, .010), hexa('#d2701c'), 9, n=4, m=3)
    B.info['plates'] = [plate(B, .440, float(side.at(f(.0012, .440))[0][2]) + .024, 1)]
    if lod < 2:
        slab(one, (0, .440, float(side.at(f(.0012, .440))[0][2]) + .004), (.60, .118, .026), hexa('#26282b'), 0)
        for x, y in ((.60, .470), (.36, .478)) if lod == 0 else ():  # plugs
            p, u, v, n = frame(side, f(x, y))
            revolve(m['body'], p, n, [(.017, -.001), (.016, .003), (.011, .0035), (.010, .001), (0, .001)], hexa('#26282b'), 0, 10)


def tail(B):
    side, m, lod, q, W, one = B.side, B.m, B.lod, B.q, B.W, B.car.one['body']
    near, bk = side.near, side.back
    s1 = side.s[-1]
    mid = lambda pts, step=.02: Polygon([(s1 + .05, bk(.0012, y)[1]) if x <= .001 else bk(x, y) for x, y in smooth(pts, step)]).buffer(0)
    lamp = Polygon([near(p) for p in smooth3([(.899, 1.391, -2.338), (.880, 1.391, -2.420), (.845, 1.383, -2.480), (.812, 1.360, -2.524), (.798, 1.325, -2.538), (.799, 1.08, -2.549), (.800, .826, -2.547), (.870, .826, -2.470), (.905, .826, -2.342), (.906, 1.06, -2.336)])]).buffer(-.004).buffer(.004, quad_segs=3)

    def between(y0, y1):
        a, b, c, d = near((.905, y0, -2.340)), near((.799, y0, -2.546)), near((.799, y1, -2.546)), near((.903, y1, -2.340))
        x = lambda p, q_: (2 * p[0] - q_[0], 2 * p[1] - q_[1])
        return Polygon([x(a, b), x(b, a), x(c, d), x(d, c)]).buffer(0)
    clear = unary_union([between(1.110, 1.228), between(.965, .995), between(.904, .938)]).intersection(lamp)
    red = lamp.difference(clear)
    B.lampbox(lamp, .040, (('red', red), ('clear', clear)), far=(hexa('#8d1a18'), red), wall=hexa('#6a2a1a'), floor=hexa('#6b4a40'), wsurf=0, edge=.006)
    if lod == 2:
        panel(m['body'], side, between(1.110, 1.228).intersection(lamp), q, hexa('#b9b4b0'), 9, lift=.004, lip=False)
    else:
        inner = shrink(side, lamp, .008)
        blink, rev = between(1.112, 1.226).intersection(inner), unary_union([between(.967, .993), between(.906, .936)]).intersection(inner)
        for g, c, on, k in ((inner.intersection(red), '#b01b1a', '#ff1a14', 'brake'), (blink, '#b9b0a6', '#ff8a1a', 'blink'), (rev, '#c5c9cd', '#f4f7ff', 'reverse')):
            panel(m['body'], side, g, B.rough, hexa(c), 9, lift=-.028, lip=False)
            B.lit(k, g.buffer(-.002), hexa(on), -.018)
        B.ribs(blink, 7, -.010, .0011, hexa('#e4e6e8'), 9, across=False)
        B.ribs(inner.intersection(between(1.23, 1.39)), 4, -.010, .0011, hexa('#7a1512'), 0, k=6)
        B.ribs(inner.intersection(between(.996, 1.109)), 3, -.010, .0011, hexa('#7a1512'), 0, k=6)
        for y in (1.228, 1.110, .995, .965, .938, .904):
            L = LineString([near((.93, y, -2.30)), near((.905, y, -2.34)), near((.86, y, -2.47)), near((.799, y, -2.546)), near((.77, y, -2.555))])
            panel(m['body'], side, L.buffer(.0016).intersection(shrink(side, lamp, .006)), q, hexa('#3a0a0d'), 0, lift=-.0012, lip=False)
    # ---- the two doors: their gap, black glass
    G = [(0, 2.240), (.36, 2.240), (.620, 2.233), (.690, 2.216), (.724, 2.170), (.748, 1.990), (.784, 1.650), (.7905, 1.382), (.7905, 1.10), (.7915, .823), (.788, .731), (.772, .665), (.722, .607), (.640, .592), (.517, .590), (0, .588)]
    door = max(polys(mid(G).intersection(W)), key=lambda g: g.area)
    glass = mid([(0, 2.152), (.364, 2.148), (.610, 2.141), (.664, 2.128), (.692, 2.095), (.718, 1.95), (.746, 1.70), (.757, 1.560), (.752, 1.503), (.712, 1.458), (.55, 1.417), (.390, 1.372), (.310, 1.357), (.20, 1.352), (0, 1.350)]).intersection(W)
    plastic = Polygon([*[near(p) for p in ((.907, .826, -2.268), (.905, .826, -2.342), (.872, .826, -2.468), (.799, .826, -2.547))], bk(.70, .826), (s1 + .05, bk(.0012, .826)[1]), (s1 + .05, -9), (near((.89, .457, -2.274))[0], -9), near((.89, .457, -2.274)), near((.908, .66, -2.266))]).buffer(0).intersection(W).difference(unary_union([door, lamp]))
    if lod == 2:
        panel(m['body'], side, glass, q, hexa('#13171a'), 2, lip=False)
        B.skin(B.body.intersection(plastic), PLASTIC, 0)
        return lamp, [], glass, plastic, NONE
    ring_ = LineString(door.exterior.coords).difference(box(s1 - .001, -9, 99, 99)).buffer(.0026, cap_style='flat').intersection(W)
    half = box(s1 - .0022, bk(.0012, .588)[1], s1 + 1, bk(.0012, 2.240)[1]).intersection(W)
    gaps = [ring_.difference(lamp), half]
    cells = Quality(.16, .05, .16, .0012, 2) if lod == 0 else q
    panel(m['body'], side, glass.difference(half), cells, hexa('#13171a'), 2, lift=-.0008, depth=.010)
    B.skin(B.body.intersection(plastic).difference(unary_union(gaps)), PLASTIC, 0)
    for g in gaps:
        B.recess(g, .012)
    # ---- lock with its handle on one door, hinges, plate under a black bar, plain lettering
    M = Mesh()
    at = lambda x, y: side.at(bk(abs(x), y))[0] * [1 if x > 0 else -1, 1, 1]
    n5 = dict(n=6, m=4) if lod == 0 else dict(n=3, m=2)
    A = [(1, 0, 0), (0, 1, 0), (0, 0, 1)]
    k = hexa('#17181a')
    revolve(M, at(-.135, 1.122) + [0, 0, -.001], (0, 0, -1), [(.047, -.001), (.046, .0010), (.040, .0014), (0, -.001)], PAINT, 1, 18 if lod == 0 else 8)
    superblob(M, at(-.135, 1.122) + [0, 0, -.030], A, (.092, .0135, .013), k, 0, **n5)
    for x in (-.205, -.075):
        superblob(M, at(x, 1.122) + [0, 0, -.012], A, (.022, .015, .020), k, 0, **n5)
    c = at(.405, .7965)
    superblob(M, c + [0, 0, -.012], A, (.325, .026, .020), k, 0, n=8 if lod == 0 else 4, m=4 if lod == 0 else 2, e=.3)
    z = float(at(.40, .690)[2]) - .006
    slab(M, (.40, .692, z), (.540, .126, .012), hexa('#1d1f24'), 0)
    slab(M, (.40, .692, z - .005), (.51, .104, .012), hexa('#f2f2f2'), 0)
    B.info['plates'].append(dict(x=.40, y=.692, z=round(z - .0145, 4), f=-1, w=.51, h=.104))
    other(B, M)
    for y0, y1 in ((1.750, 1.815), (.755, .815)):
        y = (y0 + y1) / 2
        for x in ((.748, .792) if y0 > 1 else (.772, .826)):
                p, u, v, n = frame(side, bk(x, y))
                slab(m['body'], p + n * .006, (.044, y1 - y0, .012), PAINT, 1, M=np.stack([u, v, n], 1))
    letters(B.car, 'body', side, 'SPRINTER', .635, 1.132, .036, side.back, color=hexa('#2b2d30'), surf=3, wide=1.30, bold=.13)
    letters(B.car, 'body', side, '313', -.555, 1.132, .034, side.back, color=hexa('#2b2d30'), surf=3, wide=1.2, bold=.13)
    letters(B.car, 'body', side, 'CDI', -.665, 1.132, .034, side.back, color=hexa('#8f1f1d'), surf=3, wide=1.2, bold=.13)
    t = np.linspace(0, 2 * np.pi, 24 if lod == 0 else 10, endpoint=False)
    c, n = at(.0012, 1.470) * [0, 1, 1], side.normal(bk(.0012, 1.470))[0] * [0, 1, 1]
    up = norm(np.cross([1, 0, 0], n))
    tube(one, [c + n * .007 + np.array([1, 0, 0]) * .056 * np.cos(a) + up * .056 * np.sin(a) for a in t], .0048, CHROME, 3, 6 if lod == 0 else 4, closed=True)
    # ---- red reflectors, the lamp over the doors
    r = Polygon([near(p) for p in ((.829, .553, -2.523), (.668, .554, -2.575), (.672, .492, -2.574), (.818, .497, -2.533))]).buffer(-.004).buffer(.004)
    panel(m['body'], side, r, q, hexa('#a5201d'), 9, lift=.005, depth=.006)
    top = side.at((side.s[-1] - .0002, B.top_t() - .001))[0] * [0, 1, 1]
    superblob(one, top + [0, .004, -.006], A, (.165, .014, .022), hexa('#8d1a18'), 9, n=10 if lod == 0 else 4, m=4 if lod == 0 else 2, e=.4)
    superblob(B.car.one['brake'], top + [0, .004, -.007], A, (.160, .0125, .0225), hexa('#ff1a14'), 0, n=6 if lod == 0 else 3, m=3 if lod == 0 else 2, e=.4)
    return lamp, gaps, glass, plastic, NONE


def smooth3(P, k=3):
    """A closed outline in space, its long pieces divided so that it follows the skin."""
    P = np.array(P, float)
    out = []
    for a, b in zip(P, np.roll(P, -1, 0)):
        n = max(1, int(np.linalg.norm(b - a) / .05))
        out += [tuple(a + (b - a) * i / n) for i in range(n)]
    return out


def strips(B, door):
    """The rubbing strips: boards of dark plastic along the flanks, cut at the doors."""
    side, lod, m = B.side, B.lod, B.m
    zc = side.side
    up = lambda z: float(np.interp(z, [-2.33, -2.0, -1.28, -1.1, -.44, .36, .8, 1.24], [.824, .818, .793, .786, .778, .763, .758, .750]))
    lo = lambda z: float(np.interp(z, [-2.27, -2.0, -1.28, -1.1, -.45, .35, .8, 1.24], [.634, .620, .591, .584, .574, .561, .557, .551]))

    def board(a, b):
        z = np.linspace(a, b, max(3, int(abs(a - b) / .06)))
        return Polygon([zc(t, up(t)) for t in z] + [zc(t, lo(t)) for t in z[::-1]]).buffer(0)
    cut = lambda L: Polygon([zc(*p) for p in L]).buffer(0)
    F = Polygon([*[zc(*p) for p in smooth(GAP_A[:7], .02)], zc(.8, .95), zc(.8, .30)]).buffer(0)
    out = []
    q = Quality(.2, .05, .16, .0014, 2) if lod == 0 else Quality(.4, .1, .3, .005, 1)
    foot = Polygon([zc(z, y) for z, y in smooth(R_FLARE, .02)] + [zc(-2.05, .3), zc(-1.2, .3)]).buffer(0)
    seam = lambda pts: LineString([zc(*p) for p in smooth(pts, .02)]).buffer(.0022)
    for part, r in (('door', board(1.25, .30).intersection(door.buffer(-.003)).intersection(F.buffer(-.004).union(cut([(.8, .95), (.2, .95), (.2, .3), (.8, .3)])))),
                    ('body', board(.39, .20).difference(door.buffer(.002)).difference(seam(SLIDE_F))),
                    ('body', board(.20, -1.45).difference(unary_union([seam(SLIDE_F), seam(SLIDE_R), B.arch.buffer(.006), foot.buffer(.003)]))),
                    ('body', board(-1.95, -2.262).difference(unary_union([B.arch.buffer(.006), foot.buffer(.003)])))):
        for g in polys(r.intersection(B.W)):
            if g.area < .0004:
                continue
            if lod == 0:
                g = g.buffer(-.004).buffer(.004, quad_segs=2)
            out.append(g)
            if lod == 2:
                panel(m[part], side, g, B.q, PLASTIC, 0, lift=.006, lip=False)
            else:
                panel(m[part], side, g, q, PLASTIC, 0, lift=.014, depth=.015)
    if lod < 2:
        for z, y in ((.289, .640), (-1.02, .668), (-2.165, .725)):
            p, u, v, n = frame(side, zc(z, y))
            superblob(m['body'], p + n * .014, [u, v, n], (.030, .017, .009), hexa('#d2651a'), 9, e=.45, n=6 if lod == 0 else 2, m=3 if lod == 0 else 2)
    return out


def build(lod):
    B = Body(lod, sprinter.charts(), WHEELS, belt=sprinter.BELT, c0=sprinter.C0, c1=sprinter.C1)
    INFO.pop('mirror', None)
    if lod == 0:
        B.q = B.car.q = FINE
    B.info, B.belt_y, B.sail_z = INFO, 1.40, 9
    side, hood, m, q, W, one = B.side, B.hood, B.m, B.q, B.W, B.car.one['body']
    zc, top, u, v = side.side, B.top_t(), side.u, side.v
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    marry(side, hood, 3, 1.62, belt=sprinter.BELT, c0=sprinter.C0)
    side.creases = getattr(side, 'creases', [])
    if lod < 2:
        side.close = .0006
    B.arches(front=dict(swell=0, pts=F_ARCH), rear=dict(swell=0, pts=R_ARCH))
    side.tied = []
    # ---- the shape: the fold that rises from the front door to the tail, the field over it, gutter, flares
    B.crease([['s', *[(z, sprinter.fold_y(z)) for z in (1.16, .9, .5, .1, -.4, -.9, -1.4, -1.9, -2.30)]]], .0075, .014, (.40, .03), step=0, beside=(-.030, -.055, .040), near=True, pitch=.03 if lod == 0 else .06)
    if lod < 2:
        side.tied += [list(dict.fromkeys(l[::2])) for l in side.creases]
    B.crease([['b', (.780, 1.222), (.650, 1.212), (.524, 1.199), (.430, 1.175), (.358, 1.143)]], .005, .012, (.02, .12), step=0, beside=(-.030, .030) if lod == 0 else ())
    B.crease([['b', (.0012, .851), (.25, .849), (.52, .844), (.780, .842)]], .0035, .010, (.02, .02), step=0, beside=(-.025, .025) if lod == 0 else ())
    dent(B, RECESS, .011, .042)
    if lod < 2:
        # Rows of points: the gutter with the pressed field's upper edge under it, and that field's foot.
        z = np.arange(.18, -2.24, -.06 if lod == 0 else -.15)
        at = lambda y: np.array([zc(a, float(np.interp(-a, [-b for b, _ in y], [c for _, c in y]))) for a in z])
        E, F = at(TOP_EDGE), at(FOOT_EDGE)
        cab_ = np.arange(.23, .86, .05 if lod == 0 else .10)
        g = side.t[sprinter.BELT * side.cv + np.array([-4, 6, 13, 19, 23, 27, 31, 37, 46, 56, 66] if lod == 0 else [-2, 16, 24, 32, 48, 66])]
        even(B, E[:, 0], *[E[:, 1] - d for d in ((.050, .036, .024, .012, 0, -.010) if lod == 0 else (.050, .024, -.002))], *[0 * z + a for a in g])
        w = np.array([zc(a, 1.9)[0] for a in cab_])[::-1]
        even(B, w, *[0 * w + a for a in g[1 if lod else 2:]])
        k = z < .0
        even(B, F[k, 0], *[F[k, 1] + d for d in ((-.010, 0, .012, .024, .036, .050) if lod == 0 else (-.002, .024, .050))])
    flare(B, F_ARCH, F_FLARE, .40)
    flare(B, R_ARCH, R_FLARE, .40)
    body = B.body
    door = Polygon(zy(GAP_A) + [zc(*p) for p in SAIL] + zy(PILLAR) + zy(GAP_B) + zy([(.405, .355, 0), (.74, .355), (1.068, .355, 0)])).buffer(0).intersection(body)
    cabin = box(u(9), top, u(sprinter.C1), side.t[-1])
    screen = B.uv([(9.04, 15.4), (9.04, 13.6), (9.04, 12.2), (9.05, 11.35), (9.09, 11.06), (9.22, 11.0), (9.6, 11.0), (10.2, 11.0), (10.7, 11.0), (10.90, 11.03), (10.955, 11.13), (10.955, 11.6), (10.93, 12.5), (10.92, 13.6), (10.92, 15.4)])
    win = Polygon([zc(*p) for p in SAIL[:1]] + zy(WINDOW) + [zc(*SAIL[1])]).buffer(0).intersection(door.buffer(-.0045))
    nose(B, door)
    lamp, bits, back, plastic, _ = tail(B)
    seams_ = []
    if lod < 2:
        seams_ = [LineString([zc(*p) for p in smooth(L, .03)]).buffer(.0021, cap_style='flat') for L in (SLIDE_F, SLIDE_R)]
        seams_.append(LineString([zc(*p) for p in ((.248, 2.150), (.262, 2.1405))]).buffer(.0018))
    track = Polygon([zc(*p) for p in ((-1.098, 1.434), (-1.7, 1.447), (-2.232, 1.458), (-2.240, 1.412), (-1.7, 1.400), (-1.098, 1.388))]).buffer(0) if lod < 2 else NONE
    fuel = NONE
    fend = Polygon([(-1, side.t[0] - 1), (zc(1.068, .355)[0], side.t[0] - 1), *zy(GAP_A), *[zc(*p) for p in SAIL], *zy(PILLAR[:5]), (u(9), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([door, cabin]))
    shell = body.difference(unary_union([front, door, screen, lamp, back, plastic, track, *bits, *seams_]))
    e, b = u(sprinter.C1), side.t[sprinter.BELT * side.cv]
    keep = lambda c: (side.at(c)[:, 0] < 2e-4) | ((c[:, 0] > e - .012) & (np.abs(c[:, 1] - b) < .005)) | ((np.abs(c[:, 0] - e) < .005) & (c[:, 1] > b - .012))
    if lod == 0:  # (so large and so flat a sheet shows every facet)
        B.car.q = Quality(.20, .055, .16, .0016, 2, shine=.055)
    B.skin(shell, open_at=keep)
    B.car.q = B.q
    for g in seams_:
        B.recess(g.intersection(body).difference(track), .010)
    if lod < 2:
        B.weld(side, box(u(9) - .001, top - .012, u(9.9), screen.bounds[1] - .003).difference(unary_union([screen, door])))
        B.recess(track, .016, wall=hexa('#17181a'), floor=hexa('#3b3e41'), fsurf=9)
        rail(m['body'], side, [zc(z, 1.4245 + (-1.1 - z) * .0095) for z in np.linspace(-1.12, -2.215, 6)], -.010, .008, hexa('#8d9194'), 9, flat=.5)
        p, a, b_, n = frame(side, zc(-2.222, 1.434))
        superblob(m['body'], p, [a, b_, n], (.018, .024, .010), hexa('#17181a'), 0, e=.3, n=5 if lod == 0 else 2, m=3 if lod == 0 else 2)
    INFO['roof'] = [-2.40, .92]
    B.screen(screen, .030)
    # ---- the front door, its black corner with the mirror, the bar of its quarter light
    bar = LineString([zc(.905, 1.36), zc(.928, 2.03)]).buffer(.011, cap_style='flat')
    corner = Polygon([zc(*p) for p in ((1.62, 1.20), (1.40, 1.57), (1.345, 1.575), (1.170, 1.540), (1.135, 1.44), (1.110, 1.30))]).buffer(0)
    B.door('front', door, win, [win.difference(unary_union([bar, corner]))], pane_in=.011, slim=True)
    B.openings(door, deep=.045)
    boards = strips(B, door)
    foot_ = Polygon([zc(*p) for p in F_FLARE] + [zc(1.2, .3), zc(2.1, .3)]).buffer(.03)  # (the flare bends too sharply for a sheet behind it; behind the cab every gap has a floor of its own)
    B.linings([door], [screen], box(u(9), top, u(13.7), 99), (1.50, 1.28), roof_color='#7c7e80', bonnet=False, fine=.4, skip=unary_union([box(u(13.55), -9, 99, 99), box(u(9.5), top - .035, 99, v(10.2)), box(u(8.2), top - .05, u(9.4), v(11.2)), foot_]))
    if lod < 2:
        panel(m['body'], hood, hood.whole().buffer(-.03), Quality(.4, .12, .4, .006), hexa('#08090a'), 0, lift=-.050, lip=False)
    B.gaps([door])
    # ---- handles over cups in the skin
    for part, z, y in (('door', .488, 1.222), ('body', .040, 1.243)) if lod < 2 else ():
        p, a, b_, n = frame(side, zc(z, y))
        k = dict(n=6, m=4) if lod == 0 else dict(n=3, m=2)
        revolve(m[part], p, n, [(.046, -.0008), (.045, .0012), (.041, .0012), (.030, .0004), (0, .0003)], PAINT, 1, 20 if lod == 0 else 8)
        superblob(m[part], p + n * .034, [a, b_, n], (.078, .0125, .011), hexa('#17181a'), 0, e=.5, **k)
        for s, w in ((-1, .018), (1, .024)):
            superblob(m[part], p + n * .015 + a * s * .058, [a, b_, n], (w, .0135, .021), hexa('#17181a'), 0, e=.6, **k)
    # ---- mirrors: tall housings on an arm, a turn signal in the outer corner
    c = np.array([1.052, 1.500, 1.115])
    out, up, fwd = B.mirror(c, (.092, .165, .060), turn=.22, color=hexa('#1d1f22'), surf=0, back=.032, e=.40, n0=12, shell=hexa('#17181a'))
    if lod < 2:
        for y in (1.415, 1.545) if lod == 0 else (1.48,):
            tube(m['door'], [(.915, y - .005, 1.300), (.955, y, 1.235), (1.000, y + .003, 1.150)], .020 if lod == 0 else .035, hexa('#17181a'), 0, 7 if lod == 0 else 4)
        p = c + out * .066 - up * .098 + fwd * .012
        superblob(m['door'], p, [out, up, fwd], (.034, .052, .050), hexa('#d9cfc4'), K['clear'], e=.5, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2)
        superblob(m['blink'], p, [out, up, fwd], (.033, .050, .051), hexa('#ff8a1a'), 0, e=.5, n=4 if lod == 0 else 2, m=3 if lod == 0 else 2)
    if lod == 0:
        B.wipers(((.70, .06, (.52, 1.402, 1.790)), (.02, -.66, (-.10, 1.404, 1.860))), (1.40, 1.86), y0=1.425, rise=.030)
    if lod < 2:  # the aerial's foot over the windscreen
        s = side.cast((.0005, 3, .80), (0, -1, 0))
        superblob(one, side.at(s)[0] * [0, 1, 1] + [0, .010, 0], [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.020, .020, .040), hexa('#17181a'), 0, e=.8, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2)
        if lod == 0:
            tube(one, [(0, 2.225, .795), (0, 2.42, .70), (0, 2.60, .61)], .0025, hexa('#17181a'), 0, 4)
    # ---- the step under the tail doors
    B.wrap(R_PATH, [(.000, .392, 0), (.040, .386), (.052, .394), (.054, .420), (.050, .446), (.040, .454, 0), (.000, .462, 0)], PLASTIC if lod == 2 else hexa('#26282b'), 0, None, deep=.05)
    B.under([(-2.52, .74, .44), (-2.20, .80, .40), (-2.17, .52, .44), (-1.15, .52, .44), (-1.13, .88, .37), (1.06, .88, .37), (1.18, .58, .44), (2.10, .58, .42), (2.13, .80, .36), (2.40, .62, .36), (2.48, .50, .355)], wall=1.52, wall_y=1.30, low=.36, deep=dict(rear=.04), ends=dict(front=(.36, .36), rear=(.38, .36)))
    chassis(B)
    return B.car, side


def chassis(B):
    lod = B.lod
    if lod == 2:
        return
    body, o, c = B.m['body'], B.car.one['body'], hexa('#141517')
    n = 10 if lod == 0 else 6
    slab(body, (.42, .400, -.55), (.08, .10, 3.6), c, 4)
    tube(o, [(-.70, .345, -1.63), (.70, .345, -1.63)], .042, c, 4, n)
    superblob(o, (0, .345, -1.63), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.13, .125, .15), c, 4, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)
    tube(o, [(0, .36, -1.5), (0, .40, .6)], .036, c, 4, n)
    for z in (1.62, -1.63):
        revolve(body, (.725, .345, z), (-1, 0, 0), [(.17, -.03), (.17, .045), (.16, .055), (0, .055)], hexa('#0c0d0e'), 4, 18 if lod == 0 else 9)
    if lod == 0:
        tube(o, [(.30, .32, 1.0), (.30, .31, -.7), (.26, .36, -1.35), (.36, .34, -2.0), (.46, .32, -2.50)], .030, hexa('#5f5a55'), 3, 9)
    for x, z, y0, y1 in ((.845, -2.185, .150, .46), (.845, 1.170, .160, .44)):  # mud flaps
        slab(body, (x, (y0 + y1) / 2, z), (.24, y1 - y0, .010), hexa('#0d0e0f'), 0)
