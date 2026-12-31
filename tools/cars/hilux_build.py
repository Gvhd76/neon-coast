"""The Toyota Hilux of 2004-2011 with a single cab and the long load bed: skin, lamps, windows and bumpers after five photographs
of five trucks (refs/hilux.py); black bumper and grille, as the plain work trucks had them. The maker's mark is left out: a plain ring
stands in its place.
   python export.py hilux …"""
import json
import os
import hilux
import wheels
from kit import *
from renault5_build import marry, other
from patrol_build import Raised
from nissan_build import plate_at

WHEELS = dict(front=(1.660, .360), rear=(-1.425, .360), r=.360, x=.755, w=.205)
INFO = dict(arch=.80, cowl=1.18, L=5.08, W=1.72, H=1.742, front=2.545, rear=-2.528, hinge=[.80, 1.19], door=[.04, 1.19, .51, 1.17], bed=.80)
FINE = Quality(.18, .042, .18, .0013, 2, shine=.055)
PLASTIC = hexa('#26272a')
GRILLE = hexa('#1b1c1f')
FLOOR, IN = .800, .742  # the load floor and the inner faces of the bed's sides (not to be seen on any reference: estimated)
GAP_A = [(1.120, .506), (1.142, .56), (1.166, .635), (1.194, .74), (1.204, .84), (1.204, .94), (1.198, 1.04), (1.184, 1.155)]
GUTTER = [(1.184, 1.155), (1.166, 1.235), (1.112, 1.338), (.975, 1.462), (.860, 1.540), (.744, 1.598), (.620, 1.641), (.500, 1.666), (.36, 1.681), (.23, 1.687), (.08, 1.689), (.032, 1.678), (.020, 1.655)]
GAP_B = [(.020, 1.655), (.030, 1.55), (.034, 1.44), (.028, 1.25), (.022, 1.14), (.028, .98), (.040, .80), (.045, .72), (.054, .64), (.076, .567), (.110, .532), (.150, .526)]
F_ARCH = [(2.108, .40), (2.100, .50), (2.088, .605), (2.043, .705), (1.968, .793), (1.888, .837), (1.760, .858), (1.610, .858), (1.500, .838), (1.415, .787), (1.345, .718), (1.290, .625), (1.245, .54), (1.205, .46), (1.190, .40)]
R_ARCH = [(-.880, .42), (-.893, .52), (-.930, .640), (-1.012, .757), (-1.115, .857), (-1.255, .917), (-1.445, .928), (-1.603, .902), (-1.732, .826), (-1.805, .722), (-1.843, .62), (-1.856, .52), (-1.858, .42)]
LAMP = [(.493, 1.044, 2.354), (.665, 1.064, 2.183), (.719, 1.060, 2.098), (.749, 1.045, 2.063), (.7605, 1.027, 2.061), (.7645, .969, 2.122), (.746, .901, 2.231), (.683, .874, 2.336), (.572, .8645, 2.416), (.398, .857, 2.450), (.460, .961, 2.416)]


def wheel(lod):
    return wheels.hilux_steel(lod)


def rect(B, x0, x1, y0, y1, r=.012):
    """A rounded field on the nose; from the middle of the car on if x0 is 0."""
    f, n = B.side.front, 6
    P = [(x, y0) for x in np.linspace(x0, x1, n)] + [(x, y1) for x in np.linspace(x1, x0, n)]
    return field(B, P, r)


def field(B, P, r=.0):
    f = B.side.front
    P = Polygon([(-.06, f(.0012, y)[1]) if x <= .001 else f(x, y) for x, y in P]).buffer(0)
    return (P.buffer(-r).buffer(r, quad_segs=3) if r and B.lod == 0 else P).intersection(B.W)


def dent(ch, region, h, w):
    """Raises (or sinks) a field of the skin, its edge a slope of the width w."""
    X, Y = np.meshgrid(ch.s, ch.t, indexing='ij')
    x0, y0, x1, y1 = region.buffer(w).bounds
    near = (X > x0) & (X < x1) & (Y > y0) & (Y < y1)
    e = region.exterior
    d = np.array([e.distance(Point(a, b)) * (1 if region.contains(Point(a, b)) else -1) for a, b in zip(X[near], Y[near])])
    k = np.zeros(X.shape)
    f = np.clip(d / w + .5, 0, 1)
    k[near] = f * f * (3 - 2 * f)
    ch.push(h * k if np.isscalar(h) else h(ch.P) * k)


def collar(ch, region, offs, step):
    """Rings of mesh points round a field, each point beside its neighbours, so that the light runs evenly over the slope of its edge."""
    r = region.exterior
    k = np.linspace(0, r.length, max(8, int(r.length / step)), endpoint=False)
    p, a, b = (np.array([r.interpolate((i + d) % r.length).coords[0] for i in k]) for d in (0, -.006, .006))
    t = (b - a) / np.linalg.norm(b - a, axis=1, keepdims=True)[:, :1]
    n = np.stack([t[:, 1], -t[:, 0]], 1) * (1 if r.is_ccw else -1)
    for o in offs:
        q = p + n * o
        d = np.array([r.distance(Point(e)) for e in q])
        ch.creases.append([tuple(e) for e, f in zip(q, d) if f > abs(o) * .92])


def nose(B, door, cabin):
    side, hood, m, q, W, lod, one = B.side, B.hood, B.m, B.q, B.W, B.lod, B.car.one['body']
    zc, low, top, u, f = side.side, side.t[0], B.top_t(), side.u, side.front
    near = lambda P: [side.near(p) for p in P]
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    fend = Polygon([(-1, low - 1), (zc(1.120, .506)[0], low - 1), *zy(GAP_A), *zy(GUTTER[:2]), (u(hilux.C0), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([door, cabin]))
    L = smooth([*near(LAMP), near(LAMP[:1])[0]], .012)
    lamp = Polygon([(a, b if b < top - .012 or a > u(4) + .01 else top + .02) for a, b in L]).buffer(0)
    lamp = lamp.intersection(box(-9, -99, 99, top - (.0040 if lod < 2 else 0)))
    lamp = max(polys(lamp), key=lambda p: p.area)
    # Grille and bumper: what lies before the lamps and under the seam that runs from the lamp to the wheel.
    foot = [(0, .823), (.10, .8225), (.20, .8215), (.27, .8215), (.345, .835), (.398, .856)]
    F = [(-.06, f(.0012, .823)[1])] + [f(max(x, .0012), y) for x, y in smooth(foot, .02)]
    under = near([(.398, .857, 2.450), (.572, .8645, 2.416), (.683, .874, 2.336), (.746, .901, 2.231)])
    seam = [zc(*p) for p in smooth([(2.225, .899), (2.112, .850), (1.95, .792)], .03)]
    face = Polygon([(-1, F[0][1]), *F, *near([LAMP[-1], LAMP[0]]), (near(LAMP[:1])[0][0], top + .02), (-1, top + .02)]).buffer(0).intersection(front).difference(lamp)
    bump = Polygon([(-1, low - 1), (-1, F[0][1]), *F, *under[1:], *seam, (seam[-1][0] + .1, low - 1)]).buffer(0).intersection(front).difference(unary_union([lamp, face]))
    fender = front.difference(unary_union([lamp, face, bump]))
    # ---- bonnet, its gap, the corner of the scuttle that belongs to the wing
    end_u = side.near((.700, 1.228, 1.282))[0]
    sh = np.r_[-1, np.linspace(.002, end_u, 60)]
    wide = [.0052 * .004 / np.linalg.norm(side.at((max(a, 0), top))[0] - side.at((max(a, 0), top - .004))[0]) for a in sh]
    shut = Polygon([(sh[0], top + .02), *zip(sh, top - np.array(wide)), (sh[-1], top + .02)]) if lod < 2 else NONE
    B.skin(fender.difference(shut))
    if lod < 2:
        panel(m['body'], side, shut.difference(lamp).intersection(W), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.005, lip=False)
    hw = hood.whole()
    a, b = hood.top(.655, 1.281), hood.near((.702, 1.229, 1.281))
    corner = Polygon([(a[0], b[1]), (99, b[1]), (99, 99), (a[0], 99)]).intersection(hw).difference(Polygon([hood.top(x, z) for x, z in ((.60, 1.40), (.60, 1.20), (.6735, 1.262), (.673, 1.285))]).buffer(0))
    corner = max(polys(corner), key=lambda p: p.area)
    if lod == 0:  # (so large and so flat a sheet shows every facet)
        B.car.q = Quality(.085, .036, .10, .0013, 2, shine=.036)
    B.car.skin('body', hood, hw.difference(corner))
    B.car.q = B.q
    B.car.skin('body', hood, corner)
    B.weld(side, box(end_u + .002, top - .012, u(hilux.C0) + .001, top + .01).difference(door))
    B.weld(hood, corner.difference(corner.buffer(-.012)).difference(box(-1, -1, 99, b[1] + .004)))
    # ---- lamp: a large reflector, a small one low inside, amber glass at the outer corner
    amber = Polygon(smooth([*near([(.686, 1.037, 2.196), (.738, 1.040, 2.106), (.748, 1.014, 2.120), (.747, .965, 2.165), (.728, .934, 2.236), (.712, .948, 2.247), (.699, 1.005, 2.218), (.686, 1.037, 2.196)])], .01)).buffer(0)
    B.lampbox(lamp, .055, (('clear', None),), far=(hexa('#a9b2bc'), None), wall=hexa('#7b8086'), floor=hexa('#5f646a'), edge=.0065, wsurf=9)
    if lod == 2:
        panel(m['body'], side, amber, q, hexa('#c8641a'), 0, lift=.003, lip=False)
    else:
        B.bowl(.590, .957, .078, deep=.052, back=.020)
        B.bowl(.470, .892, .027, deep=.022, back=.012, glow=False)
        # The bright arc between the lamp and the indicator.
        arc = [side.near(p) for p in smooth3([(.640, 1.045, 2.225), (.676, .995, 2.253), (.688, .940, 2.285), (.684, .890, 2.325)])]
        rail(m['body'], side, arc, -.016, .0060, CHROME, 3)
        panel(m['body'], side, amber, B.rough, hexa('#d2701c'), 9, lift=-.020, lip=False)
        panel(m['glass'], side, amber, q, GLASS, K['amber'], lift=-.010, lip=False)
        B.lit('blink', amber, hexa('#ff8a1a'), -.013)
        B.ribs(amber, 7, -.0115, .0011, hexa('#e08a35'), 2, across=False)
    # ---- grille: a frame, a broad bar across with the round mark, the wedge under it, mesh behind
    beak = field(B, [(0, 1.004), (.060, 1.004), (.100, .990), (.098, .955), (.088, .912), (.066, .848), (0, .846)], .008)
    slots = [field(B, [(.093, 1.050), (.22, 1.049), (.33, 1.046), (.444, 1.036), (.448, 1.020), (.428, .992), (.404, .978), (.28, .983), (.112, .988)], .008),
             field(B, [(.108, .913), (.25, .921), (.402, .927), (.408, .919), (.380, .884), (.346, .855), (.22, .851), (.084, .850)], .008)]
    B.skin(face.difference(unary_union(slots)), PLASTIC, 0, depth=.016)
    for g in slots:
        B.recess(g, .036, wall=GRILLE, floor=hexa('#060607'))
        if lod == 0:
            x0, x1 = .06, .47
            for s in (-1, 1):
                L = [[('f', x + s * (y - .95) * 1.9, y) for y in np.linspace(.84, 1.06, 7)] for x in np.arange(x0 - .22, x1 + .22, .0265)]
                B.bars(g, [[p for p in l if p[1] > .002] for l in L if sum(p[1] > .002 for p in l) > 2], -.016, .0016, hexa('#3a3c40'), 0, edge=.0)
        elif lod == 1:
            for y in (.875, .902, 1.003, 1.027):
                l = LineString([f(x, y) for x in np.linspace(.09, .44, 6)]).intersection(g)
                if l.length > .05:
                    rail(m['body'], side, [l.interpolate(t, normalized=True).coords[0] for t in (0, .5, 1)], -.016, .003, hexa('#2b2d30'), 0)
    c = np.array([0, .964, side.at(f(.0012, .964))[0][2] + .004])
    ax = norm(np.array([0, .10, 1]))
    if lod < 2:
        n = 28 if lod == 0 else 12
        revolve(one, c, ax, [(.074, -.010), (.0745, .003), (.070, .0075), (.0655, .004), (.064, -.002)], hexa('#c9cdd1'), 3, n, (1, .77))
        revolve(one, c, ax, [(.0655, -.001), (0, .001)], hexa('#101113'), 2, n, (1, .77))
        superblob(one, c + ax * .001, [(1, 0, 0), np.cross(ax, (1, 0, 0)), ax], (.052, .036, .0075), hexa('#c9cdd1'), 3, n=6 if lod == 0 else 3, m=3 if lod == 0 else 2, e=1.0)
    else:
        revolve(one, c, ax, [(.074, 0), (0, .004)], hexa('#9b9ea2'), 3, 8, (1, .77))
    # ---- bumper: unpainted, with the opening, the low panel and the hollows of the fog lamps
    mouth = field(B, [(0, .699), (.22, .698), (.36, .694), (.430, .689), (.4475, .667), (.4585, .604), (.446, .597), (.30, .597), (0, .597)], .006)
    hole = Polygon([f(.703 + .0355 * np.cos(t), .606 + .0565 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, (28, 14, 8)[lod], endpoint=False)])
    B.skin(bump.difference(unary_union([mouth, hole])), PLASTIC, 0, depth=.016)
    B.recess(mouth, .055, wall=GRILLE, floor=hexa('#050506'))
    B.recess(hole, .040, wall=GRILLE, floor=hexa('#08090a'))
    if lod < 2:
        for x in (.0012, .140, .280, .408):
            P = [side.at(f(x, y))[0] - [0, 0, .030] for y in (.592, .65, .704)]
            tube(m['body'], [p * [1 if x > .01 else 0, 1, 1] for p in P], .0075, PLASTIC, 0, 5, up=(0, 0, 1))
        for l in ([f(x, y) for x, y in smooth([(.4585, .600), (.4625, .55), (.4635, .49), (.4620, .425)], .02)],):  # the joint beside the low panel
            panel(m['body'], side, LineString(l).buffer(.0022, cap_style='flat').intersection(bump), q, hexa('#0a0a0b'), 0, lift=.0006, lip=False)
        if lod == 0:  # the covers of the towing eyes
            l = LineString([f(x, y) for x, y in smooth([(.310, .500), (.322, .512), (.385, .514), (.400, .500), (.408, .470)], .01)])
            rail(m['body'], side, list(l.coords), .0004, .0032, hexa('#3a3b3e'), 0, flat=.5)
    return lamp


def smooth3(P, n=9):
    from scipy.interpolate import CubicSpline
    P = np.array(P, float)
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    return CubicSpline(t, P)(np.linspace(0, t[-1], n))


def build(lod):
    B = Body(lod, hilux.charts(), WHEELS, belt=hilux.BELT, c0=hilux.C0, c1=hilux.C1)
    INFO.pop('mirror', None)
    if lod == 0:
        B.q = B.car.q = FINE
    B.info, B.belt_y, B.sail_z = INFO, 1.18, 9
    side, hood, boot, m, q, W, one = B.side, B.hood, B.boot, B.m, B.q, B.W, B.car.one['body']
    zc, top, u, v, f = side.side, B.top_t(), side.u, side.v, side.front
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    marry(side, hood, 4, 1.30, hilux.BELT, hilux.C0)
    side.creases = getattr(side, 'creases', [])
    if lod == 0:
        side.close = .0006
    B.arches(front=dict(pts=F_ARCH, swell=.004))
    # ---- the band pressed into the side low down: over its lower edge the skin turns in, over the upper one out again
    for pts, h, w in (([(1.13, .650), (.90, .655), (.45, .672), (0, .684), (-.03, .685)], .0050, .014), ([(1.05, .705), (.60, .728), (.05, .750), (-.03, .753)], -.0032, .016)):
        B.crease([['s', *pts]], h, w, (.12, .001), beside=(-.034, .036), near=True, pitch=.03 if lod == 0 else .06)
    # ---- the hollow of the fog lamp, deeper towards the outside
    fog = Polygon([f(x, y) for x, y in smooth([(.505, .655), (.60, .664), (.690, .670), (.735, .648), (.752, .606), (.738, .560), (.700, .538), (.60, .530), (.512, .520), (.505, .655)], .02)]).buffer(0)
    dent(side, fog, lambda P: -.020 * np.clip((P[..., 0] - .50) / .16, 0, 1), .034)
    if lod < 2:
        collar(side, fog, (-.026, -.018, -.010, -.003, .004, .011, .019, .028) if lod == 0 else (-.014, .014), .012 if lod == 0 else .06)
    dent(side, field(B, [(0, 1.012), (.066, 1.012), (.108, .985), (.45, .974), (.45, .932), (.102, .918), (.070, .840), (0, .838)]).union(box(-.05, f(.0012, .838)[1], .002, f(.0012, 1.012)[1])).buffer(.001), .006, .014)
    if lod == 0:
        collar(side, field(B, [(0, 1.012), (.066, 1.012), (.108, .985), (.45, .974), (.45, .932), (.102, .918), (.070, .840), (0, .838)]), (-.007, 0, .007), .014)
    if lod < 2:
        n = 1 if lod == 0 else 2
        put = lambda L: side.creases.append([p for p in L for _ in range(n)])
        for y in ((.712, .74, .768, .785, .800, .813) if lod == 0 else (.73, .775, .805)):  # the bumper's rounded upper edge
            put([f(x, y) for x in np.linspace(.01, .70, 30 if lod == 0 else 12)])
        for o in ((.012, .028, .05) if lod == 0 else (.02,)):  # along the bonnet's gap over the wings
            put([(a, top - o) for a in np.linspace(u(4.6), u(9.6), 44 if lod == 0 else 14)])
        for r in ((7.4, 7.7, 8.0, 8.3, 8.6, 8.8) if lod == 0 else (7.8, 8.6)):  # the shoulder
            put([(a, v(r)) for a in np.arange(u(5.4), u(15.4), .045 if lod == 0 else .13)])
    body = B.body
    door = Polygon(zy(GAP_A) + zy(GUTTER) + zy(GAP_B) + zy([(.150, .526), (.5, .518), (1.120, .506)])).buffer(0)
    cabin = box(u(hilux.C0), top, u(hilux.C1), side.t[-1])
    win = Polygon(zy([(1.128, 1.189, 0), (.72, 1.208), (.40, 1.226), (.146, 1.243, 0), (.128, 1.39), (.100, 1.54), (.094, 1.62), (.120, 1.644), (.24, 1.643), (.43, 1.629), (.64, 1.592), (.860, 1.498), (1.010, 1.372), (1.075, 1.280), (1.128, 1.189, 0)])).buffer(0).intersection(door.buffer(-.010))
    sail = Polygon([zc(*p) for p in ((1.30, 1.15), (.930, 1.17), (.930, 1.22), (.985, 1.42), (1.30, 1.42))]).buffer(0)

    def edge_x(c, X, Z=None):
        """The row of the net at which the column c reaches the half width X."""
        P = side.P[int(round(c * side.cu)), hilux.BELT * side.cv:, 0]
        return hilux.BELT + np.interp(-X, -P, np.arange(len(P))) / side.cv
    cs = np.linspace(10.25, 11.72, 7)
    sx = [np.interp(side.P[int(round(c * side.cu)), 13 * side.cv, 1], [1.241, 1.35, 1.45, 1.55, 1.61, 1.64], [.690, .664, .642, .604, .570, .530]) for c in cs]
    screen = B.uv([(10.02, 16.3), (10.02, 14.2), (10.02, 13.1), (10.05, edge_x(10.05, .688)), *[(c, edge_x(c, x)) for c, x in zip(cs, sx)], (11.88, edge_x(11.88, .528)), (11.965, 13.3), (11.97, 14.2), (11.97, 16.3)])
    bs = np.linspace(15.62, 16.69, 6)
    back = B.uv([(15.46, 16.3), (15.46, 14.2), (15.47, 13.6), (15.52, edge_x(15.52, .500)), *[(c, edge_x(c, np.interp(c, [15.6, 16.9], [.525, .560]))) for c in bs], (16.79, edge_x(16.79, .535)), (16.84, 13.6), (16.84, 14.2), (16.84, 16.3)])
    lamp = nose(B, door, cabin)
    fend = Polygon([(-1, side.t[0] - 1), (zc(1.120, .506)[0], side.t[0] - 1), *zy(GAP_A), *zy(GUTTER[:2]), (u(hilux.C0), top + .01), (-1, top + .01)]).buffer(0)
    shell = body.difference(unary_union([body.intersection(fend).difference(unary_union([door, cabin])), door, screen, back]))
    if lod == 0:
        B.car.q = Quality(.11, .040, .12, .0013, 2, shine=.040)
    foot = box(u(16.5), v(10.2), side.s[-1] + 1, side.t[-1] + 1)  # (the narrow strip under the rear window: edges turned in there would cross each other)
    B.skin(shell.difference(foot))
    B.car.q = B.q
    if lod == 1:
        B.car.q = Quality(.14, .04, .12, .002, 1)
    B.skin(shell.intersection(foot), lip=False)
    B.car.skin('body', boot, boot.whole(), lip=False)
    B.car.q = B.q
    if lod == 0:
        B.weld(side, box(u(16.5) - .012, v(10.2), u(16.5) + .012, side.t[-1]).difference(back))
    if lod == 0:
        B.weld(side, box(u(10) - .001, top - .012, u(10) + .012, screen.bounds[1] - .003).difference(unary_union([screen, door])))
        B.weld(side, box(u(17) - .012, top - .012, u(17) + .001, side.t[-1]).union(box(u(17) - .001, top - .012, side.s[-1], top + .01)).difference(back))
        B.weld(boot, boot.whole().difference(boot.whole().buffer(-.012)))
    # ---- glass and door
    INFO['roof'] = [round(float(side.at((back.bounds[0], v(15.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], v(15.5)))[0][2]), 3)]
    B.screen(screen, .022)
    B.screen(back, .018, 'rubber')
    B.door('front', door, win, [win.difference(sail)], sail, pane_in=.010, slim=True)
    silver = hexa('#b9bcc0')
    p, u_, v_, n = frame(side, zc(.212, 1.101))
    if lod < 2:
        k = dict(n=8, m=5) if lod == 0 else dict(n=4, m=2)
        cup = Polygon([zc(.212 + .062 * np.cos(t), 1.101 + .040 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 24 if lod == 0 else 8, endpoint=False)])
        if lod == 0:
            panel(m['door'], side, cup, Quality(.04, .02, .06, .0008, 1), paint(.55), 1, lift=.0014, lip=False)
        superblob(m['door'], p + n * .022, [u_, v_, n], (.106, .0145, .0085), silver, 3, e=.55, **k)
        for s in (-1, 1):
            superblob(m['door'], p + n * .010 + u_ * s * .086, [u_, v_, n], (.020, .0145, .016), silver, 3, e=.6, **k)
    B.openings(door, deep=.045)
    B.linings([door], [screen, back], cabin, (1.40, .72), roof_color='#77736a', fine=.4, bonnet=False, skip=box(u(16.35), v(9.9), side.s[-1], side.t[-1]))
    if lod < 2:
        panel(m['body'], hood, hood.whole().buffer(-.03), Quality(.4, .12, .4, .006), hexa('#08090a'), 0, lift=-.045, lip=False)
    B.gaps([door])
    B.mirror((.930, 1.288, 1.050), (.098, .086, .072), .14, BLACK, 0, back=.034, e=.62, foot=((.768, 1.222, 1.075), (.050, .036, .062)), n0=11)
    if lod < 2:  # its arm, one piece with the housing
        superblob(m['door'], (.842, 1.243, 1.062), [norm(np.array([1, .30, -.05])), norm(np.array([-.30, 1, 0])), np.array([0, 0, 1.0])], (.085, .030, .046), BLACK, 0, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.7)
    B.signal(zc(1.270, 1.047), (.0295, .0225, .006), '#d9dcdf', e=.9)
    # ---- the load bed, on its own surface
    bed(B)
    B.under([(-.05, .60, .45), (1.17, .72, .45), (1.19, .46, .46), (2.10, .46, .52), (2.12, .70, .47), (2.30, .62, .45), (2.44, .30, .44)], wall=1.17, low=.44, x0=.78, wall_y=1.20, ends=dict(front=(.47, .46)))
    if lod == 0:
        B.wipers(((.60, .06, (.42, 1.262, 1.372)), (-.04, -.56, (-.10, 1.268, 1.402))), (1.262, 1.39), y0=1.292, rise=.020)
        for x in (-.252, .252):
            p = hood.at(hood.top(abs(x), 1.514))[0] * [np.sign(x), 1, 1]
            superblob(one, p, np.eye(3), (.013, .007, .010), BLACK, 0, n=4, m=2, e=.7)
    chassis(B)
    INFO['plates'] = [plate_at(B, .552, 2.505, 1), plate_at(B, .722, -2.526, -1)]
    return B.car, side


def bed(B0):
    """Outer skin with the lamp at its corner, tailgate, rail with rope hooks, inside, rear bumper, mud flaps."""
    lod, m, one = B0.lod, B0.m, B0.car.one
    ch = hilux.bed(lod > 1)
    B = Body(lod, (ch, ch, ch), WHEELS, belt=1, c0=0, c1=1)
    B.car, B.m, B.q, B.info = B0.car, B0.m, B0.q, B0.info
    zc, q = ch.side, B.q
    near = lambda P: [ch.near(p) for p in P]
    if lod == 0:
        ch.close = .0006
    B.arches(rear=dict(pts=R_ARCH, swell=.004))
    for pts, h, w in (([(-.055, .686), (-.45, .694), (-.86, .702)], .0050, .014), ([(-.055, .754), (-.45, .764), (-.86, .775)], -.0032, .016)):
        B.crease([['s', *pts]], h, w, (.001, .14), beside=(-.034, .036), near=True, pitch=.03 if lod == 0 else .06)
    ch.creases = getattr(ch, 'creases', [])
    if lod < 2:
        n = 1 if lod == 0 else 2
        w = np.array(hilux.W)
        k = np.r_[0, np.cumsum(np.hypot(np.diff(w), np.diff(hilux.H[1])))]
        tt = lambda i: float(np.interp(np.interp(i, np.arange(len(k)), k) / k[-1], np.linspace(0, 1, len(ch.t)), ch.t))
        for i in ((6.6, 7, 7.35, 7.7, 8, 8.3, 8.6, 8.85, 9.1, 9.4, 9.7, 10, 10.35, 10.7, 11.0, 11.3) if lod == 0 else (6.7, 7.35, 8, 8.6, 9.2, 10, 11, 11.3)):  # the shoulder and the strip under the rail
            t = tt(i)
            ch.creases.append([(a, t) for a in np.arange(ch.s[0] + .02, zc(-2.40, 1.0)[0], .045 if lod == 0 else .13) for _ in range(n)])
        if lod < 2:
            us = np.arange(ch.s[0], zc(-2.40, 1.0)[0], .045)
            ch.quiet = getattr(ch, 'quiet', []) + [(us, 0 * us + tt(6.5), 0 * us + tt(11.32))]
        for a in np.linspace(zc(-2.40, 1.0)[0], ch.back(.78, 1.0)[0], 5 if lod == 0 else 3):  # the rounded corner
            ch.creases.append([(a, t) for t in np.linspace(ch.t[0] + .01, ch.t[-1] - .01, 24 if lod == 0 else 9) for _ in range(n)])
    lamp = Polygon(smooth([(*p, 0) if i in (0, 6, 7, 8, 9) else p for i, p in enumerate(near([(.669, 1.170, -2.49), (.727, 1.169, -2.488), (.792, 1.145, -2.475), (.830, 1.074, -2.445), (.838, .985, -2.420), (.836, .900, -2.390), (.833, .826, -2.372), (.753, .820, -2.488), (.669, .818, -2.49), (.669, 1.170, -2.49)]))], .015)).buffer(0)
    skin = B.body.difference(lamp)
    B.skin(skin)

    def cut(y0, y1, x1=9):
        a, b = ch.back(min(x1, .80), y0), ch.back(min(x1, .80), y1)
        s0 = a[0] if x1 < 9 else ch.s[0]
        return Polygon([(s0, a[1]), (ch.s[-1] + 1, a[1]), (ch.s[-1] + 1, b[1]), (s0, b[1])]).buffer(0)
    amber = lamp.intersection(cut(.957, 1.030, .772)).buffer(-.004).buffer(.004, quad_segs=2)
    clear = lamp.intersection(cut(.868, .943, .782)).buffer(-.006).buffer(.006, quad_segs=2)
    red = lamp.difference(unary_union([amber, clear]))
    B.lampbox(lamp, .035, (('amber', amber), ('clear', clear), ('red', None)), far=(hexa('#8a1214'), red), wall=hexa('#7a1c1e'), floor=hexa('#8a2224'), edge=.0055)
    if lod < 2:
        inner = shrink(ch, lamp, .008)
        for g, c, on, k in ((cut(1.036, 1.3), '#7c1518', '#ff1a14', 'brake'), (amber, '#c4641c', '#ff8a1a', 'blink'), (clear, '#aab0b6', '#f4f7ff', 'reverse')):
            g = inner.intersection(g)
            panel(m['body'], ch, g, B.rough, hexa(c), 9, lift=-.028, lip=False)
            B.lit(k, g.buffer(-.002), hexa(on), -.015)
            B.ribs(g, 6 if k == 'brake' else 4, -.006, .0011, hexa(dict(brake='#a02a2c', blink='#e08a35', reverse='#dfe3e7')[k]), 2)
        for g in (amber, clear):
            panel(m['body'], ch, g.buffer(.0028).difference(g.buffer(-.0010)).intersection(inner), q, hexa('#4a0d10'), 0, lift=-.0012, lip=False)
        S = Mesh()
        panel(S, ch, skin.buffer(-.004), Quality(.4, .06, .2, .004) if lod == 0 else Quality(.4, .12, .4, .006), hexa('#08090a'), 0, lift=-.016 if lod == 0 else -.03, lip=False)
        P_, N_, C_, S_, T_ = S.arrays()
        m['body'].add(P_, N_, B.hidden(P_, T_), C_, S_)
        M = Mesh()  # the filler flap, on the car's left only
        P = [zc(*p) for p in ((-.948, 1.118), (-1.150, 1.124), (-1.163, .975), (-.962, .968))]
        g = Polygon(P).buffer(-.022).buffer(.022, quad_segs=4)
        panel(M, ch, g.buffer(.0009).difference(g.buffer(-.0024)), q, paint(.18), 0, lift=.0014, lip=False)
        P_, N_, C_, S_, T_ = M.arrays()
        one['body'].add(P_, N_, T_, C_, S_)
    B.under([(-2.40, .62, .64), (-1.88, .68, .60), (-1.86, .48, .62), (-.89, .48, .62), (-.87, .68, .52), (-.075, .64, .50)], wall=None, low=.50, x0=.78, ends=dict(rear=(.56, .50)), deep=dict(rear=.06))
    inside(B, ch)
    gate(B)
    # Mud flaps behind the wheels, and before the doors.
    for z, y0, y1 in ((-1.875, .25, .60), (1.170, .26, .48)):
        slab(m['body'], (.735, (y0 + y1) / 2, z), (.225, y1 - y0, .009), hexa('#101113'), 4)


def inside(B, ch):
    """The rail round the top, the inner walls, floor with its ribs, housings of the wheels, the board behind the cab."""
    lod, m, o = B.lod, B.m, B.car.one['body']
    body = m['body']
    idx = np.unique(np.linspace(0, ch.P.shape[0] - 1, (26, 14, 7)[lod]).astype(int))
    k0, k1 = int(np.argmin(np.abs(ch.P[:, -1, 2] + 2.36))), int(np.argmin(np.abs(ch.P[:, -1, 0] - .73) + (ch.P[:, -1, 2] > -2.45)))
    idx = np.unique(np.r_[idx, np.linspace(k0, k1, (12, 5, 3)[lod]).astype(int), ch.P.shape[0] - 1])
    E, N = ch.P[idx, -1], ch.N[idx, 95] * [1, 0, 1]
    N = norm(N)
    grey = paint(.70)
    prof = [(0, 0), (-.0025, .0055), (-.010, .0085), (-.026, .0085), (-.0335, .0055), (-.036, -.002), (-.036, -.030)] if lod == 0 else [(0, 0), (-.008, .008), (-.030, .008), (-.036, -.004), (-.036, -.030)] if lod == 1 else [(0, .004), (-.036, .004)]
    G = np.stack([E + N * a + [0, b, 0] for a, b in prof], 1)
    G[:, :, 0] = np.maximum(G[:, :, 0], hilux.POST - .02)
    V = norm(np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))) if len(prof) > 2 else np.tile([0, 1.0, 0], (*G.shape[:2], 1))
    if (V[:, len(prof) // 2, 1]).mean() < 0:
        V = -V
    w = len(prof)
    i = (np.arange(len(idx) - 1)[:, None] * w + np.arange(w - 1)).ravel()
    body.add(G.reshape(-1, 3), V.reshape(-1, 3), np.concatenate([np.stack([i, i + 1, i + w + 1], 1), np.stack([i, i + w + 1, i + w], 1)]), PAINT, 1)
    zf, zb = -.228, -2.425  # (the cab's back reaches in between the bed's sides)
    yt = lambda z: float(np.interp(-z, -ch.P[::1, -1, 2][:len(ch.P) // 2 * 1], ch.P[:len(ch.P) // 2, -1, 1])) - .012
    quad = lambda M, V, N, c=grey, s=1: M.add(V, [N] * 4, [(0, 1, 2), (0, 2, 3)], c, s)
    # (The housings of the wheels reach into the bed: floor and walls go round them.)
    R, H, x0 = .46, .235, .545
    zr = WHEELS['rear'][0]
    for a, b, x in ((zf, zr + R, IN), (zr + R, zr - R, x0), (zr - R, zb, IN)):
        quad(body, [(0, FLOOR, a), (x, FLOOR, a), (x, FLOOR, b), (0, FLOOR, b)], (0, 1, 0), paint(.50))
    arc = np.linspace(0, np.pi, 11 if lod == 0 else 6 if lod == 1 else 4)
    over = [(zr + R * np.cos(t), FLOOR + H * np.sin(t) ** .6) for t in arc]
    foot = [(zf, FLOOR), (-.55, FLOOR), *over, (zb, FLOOR)]
    for (a, ya), (b, yb) in zip(foot, foot[1:]):
        quad(body, [(IN, ya, a), (IN + .008, yt(a), a), (IN + .008, yt(b), b), (IN, yb, b)], (-1, 0, 0), paint(.62))
    y = yt(zf)
    quad(body, [(0, FLOOR, zf), (0, y, zf), (IN + .03, y, zf), (IN + .03, FLOOR, zf)], (0, 0, -1), paint(.62))
    quad(body, [(0, .55, zf + .022), (0, y, zf + .022), (IN + .03, y, zf + .022), (IN + .03, .55, zf + .022)], (0, 0, 1), paint(.45))
    quad(body, [(0, y, zf), (0, y, zf + .022), (IN + .03, y, zf + .022), (IN + .03, y, zf)], (0, 1, 0), PAINT)
    quad(body, [(hilux.POST - .02, FLOOR, zb), (hilux.POST - .02, yt(-2.4), zb), (IN + .01, yt(-2.4), zb), (IN + .01, FLOOR, zb)], (0, 0, 1), paint(.55))
    a = arc
    A = np.stack([0 * a, FLOOR + H * np.sin(a) ** .6, WHEELS['rear'][0] + R * np.cos(a)], 1)
    nn = norm(np.stack([0 * a, np.sin(a) + .02, np.cos(a) * .6], 1))
    k = len(a)
    body.add(np.r_[A + [x0, 0, 0], A + [IN + .004, 0, 0]], np.r_[nn, nn], [t for j in range(k - 1) for t in ((j, j + k, j + k + 1), (j, j + k + 1, j + 1))], paint(.55), 1)
    c = np.array([[x0, FLOOR, WHEELS['rear'][0]]])
    body.add(np.r_[c, A + [x0, 0, 0]], [(-1, 0, 0)] * (k + 1), [(0, j, j + 1) for j in range(1, k)], paint(.55), 1)
    if lod == 0:
        for x in np.linspace(.055, .49, 5):
            slab(body, (x, FLOOR + .004, (zf + zb) / 2), (.042, .008, zf - zb - .06), paint(.56), 1)
        for z in (-.33, -.74, -1.16, -1.60, -2.04):  # rope hooks under the rail
            p = ch.at(ch.side(z, yt(z) - .038))[0]
            tube(body, [p + [-.002, .034, .004], p + [.014, .022, .004], p + [.020, .002, 0], p + [.014, -.016, -.004], p + [-.002, -.022, -.004]], .0052, PAINT, 1, 6)


def gate(B):
    """The tailgate with its fold and handle, the lettering, and the painted bumper between the corner posts."""
    lod, body, o = B.lod, B.m['body'], B.car.one['body']
    x1, z = hilux.POST - .004, hilux.BACK + .001
    # Its face: (height, how far it stands back)
    prof = [(.800, .012), (.804, .002), (.815, 0), (1.115, -.002), (1.150, .0005), (1.172, .010), (1.196, .0125), (1.255, .0135), (1.279, .0165), (1.2905, .024), (1.292, .034), (1.292, .054)]
    if lod == 1:
        prof = [(.800, .010), (.812, 0), (1.140, 0), (1.175, .011), (1.262, .0135), (1.290, .026), (1.292, .054)]
    if lod == 2:
        prof = [(.800, 0), (1.150, 0), (1.290, .014), (1.292, .054)]
    xs = np.linspace(-x1, x1, (9, 5, 2)[lod])
    G = np.array([[(x, y, z + d) for y, d in prof] for x in xs])
    d = np.gradient(np.array(prof), axis=0)
    N = norm(np.stack([0 * d[:, 0], d[:, 1], -d[:, 0]], 1))
    N = np.where(N[:, 2:3] > .3, -N, N)
    w, k = len(prof), len(xs)
    i = (np.arange(k - 1)[:, None] * w + np.arange(w - 1)).ravel()
    T = np.concatenate([np.stack([i, i + 1, i + w + 1], 1), np.stack([i, i + w + 1, i + w], 1)])
    V = G.reshape(-1, 3)
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if (n @ np.array([0, 0, -1.0])).sum() < 0:
        T = T[:, ::-1]
    o.add(V, np.tile(N, (k, 1)), T, PAINT, 1)
    quad = lambda M, V, N, c, s=1: M.add(V, [N] * 4, [(0, 1, 2), (0, 2, 3)], c, s)
    quad(o, [(-x1, FLOOR, z + .054), (x1, FLOOR, z + .054), (x1, 1.292, z + .054), (-x1, 1.292, z + .054)], (0, 0, 1), paint(.62))
    dull = PAINT
    y0, y1, zb = .660, .782, hilux.BACK - .040
    if lod == 2:
        slab(o, (0, .72, zb + .045), (1.30, .12, .09), PAINT, 1)
        return
    for s in (-1, 1):
        quad(o, [(s * x1, .80, z + .012), (s * x1, 1.29, z + .03), (s * x1, 1.29, z + .054), (s * x1, .80, z + .054)], (s, 0, 0), paint(.4))
    # The bumper: a pressed step with a hollow in the middle for the number plate.
    face = [(y1 + .004, .075), (y1 + .004, .010), (y1, .002), (y1 - .008, 0), (y0 + .030, .004), (y0 + .010, .012), (y0, .026), (y0, .080)]
    d = np.gradient(np.array(face), axis=0)
    N = norm(np.stack([0 * d[:, 0], -d[:, 1], d[:, 0]], 1))
    N = np.where((N[:, 2:3] > .02) | ((np.abs(N[:, 2:3]) < .02) & (np.sign(N[:, 1:2]) != np.sign(np.array([[y - .72] for y, _ in face])))), -N, N)
    for a, b, dz in ((-.652, .652, 0),):
        xs = np.linspace(a, b, 7 if lod == 0 else 3)
        V = np.array([[(x, y, zb + e + dz * (1 if y < y1 else 0)) for y, e in face] for x in xs]).reshape(-1, 3)
        w, k = len(face), len(xs)
        i = (np.arange(k - 1)[:, None] * w + np.arange(w - 1)).ravel()
        T = np.concatenate([np.stack([i, i + 1, i + w + 1], 1), np.stack([i, i + w + 1, i + w], 1)])
        n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
        c = V.mean(0) + [0, 0, .04]
        T = np.where(np.einsum('ij,ij->i', n, V[T].mean(1) - c)[:, None] < 0, T[:, ::-1], T)
        (o if a < 0 else body).add(V, np.tile(N, (k, 1)), T, PAINT, 1)
    quad(body, [(.652, y0, zb + .02), (.652, y1, zb), (.652, y1, zb + .08), (.652, y0, zb + .08)], (1, 0, 0), paint(.6))
    quad(o, [(-.655, .60, zb + .08), (.655, .60, zb + .08), (.655, .82, zb + .08), (-.655, .82, zb + .08)], (0, 0, -1), hexa('#0b0c0d'), 0)
    # The handle in its hollow; two names in plain letters.
    c = np.array([0, 1.070, z])
    k = dict(n=7, m=4) if lod == 0 else dict(n=4, m=2)
    superblob(o, c + [0, 0, .004], np.eye(3), (.088, .046, .0085), paint(.8), 1, e=.35, **k)
    superblob(o, c + [0, 0, .001], np.eye(3), (.076, .036, .0100), hexa('#101113'), 0, e=.35, **k)
    superblob(o, c + [0, .012, -.003], np.eye(3), (.070, .017, .0120), hexa('#232427'), 0, e=.4, **k)
    if lod == 0:
        for s, x, wd in (('TOYOTA', .515, .165), ('HILUX', -.525, .150)):
            L, w = text(s)
            for l in L:
                tube(o, [(x - (a - w / 2) * wd / w, 1.205 + b * .030 / 7, z + .0118) for a, b in l], .0030, CHROME, 3, 5, up=(0, 0, 1), flat=.8)


def chassis(B):
    """What shows under the body: side members, axles, springs, exhaust, the spare wheel under the bed."""
    lod = B.lod
    if lod == 2:
        return
    body, o, c = B.m['body'], B.car.one['body'], hexa('#141517')
    slab(body, (.40, .505, .06), (.07, .11, 4.36), c, 4)
    n = 10 if lod == 0 else 6
    zr, zf = WHEELS['rear'][0], WHEELS['front'][0]
    black = hexa('#0c0d0e')
    quad = lambda V, N: body.add(V, [N] * 4, [(0, 1, 2), (0, 2, 3)], black, 4)
    quad([(0, FLOOR - .03, -.07), (IN, FLOOR - .03, -.07), (IN, FLOOR - .03, -2.42), (0, FLOOR - .03, -2.42)], (0, -1, 0))
    for s in (-1, 1):
        quad([(.745, .62, -2.42), (.745, .62, -1.84), (.745, FLOOR, -1.84), (.745, FLOOR, -2.42)], (s, 0, 0))
    for z in (zr, zf):
        revolve(body, (.64, .360, z), (-1, 0, 0), [(.180, -.03), (.180, .045), (.17, .055), (0, .055)], black, 4, 18 if lod == 0 else 9)
        tube(o, [(-.66, .360, z), (.66, .360, z)], .042, c, 4, n)
    superblob(o, (.05, .360, zr), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.15, .13, .15), c, 4, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)
    tube(o, [(.05, .38, zr), (0, .44, .2)], .035, c, 4, n)
    if lod == 0:
        tube(body, [(.54, .47, zr + .66), (.54, .40, zr + .32), (.54, .365, zr), (.54, .40, zr - .36), (.54, .47, zr - .70)], .022, c, 4, 4)
        tube(o, [(-.30, .43, 1.0), (-.30, .42, -.7), (-.24, .47, -1.35), (-.32, .47, -1.8), (-.52, .46, -2.30)], .026, hexa('#5f5a55'), 3, 9)
        revolve(o, (0, .54, -2.03), (0, -1, 0), [(.31, -.08), (.355, -.04), (.355, .05), (.33, .085), (.20, .09)], hexa('#19191b'), 4, 20)
