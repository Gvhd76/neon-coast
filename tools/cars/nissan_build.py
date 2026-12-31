"""The blue Nissan (Zamyad Z24, two-door pickup) with the high steel sides and the tray over the cab that these cars carry in Iran."""
import json
import os
import nissan
import wheels
from kit import *

CAMS = json.load(open(os.path.join(HERE, 'refs/nissan_cams.json')))['cams']
WHEELS = dict(front=(1.595, .385), rear=(-1.272, .385), r=.385, x=.712, w=.185)
INFO = dict(arch=.80, cowl=1.13, L=4.76, W=1.66, H=1.652, front=2.35, rear=-2.43, hinge=[.79, 1.07], door=[-.02, 1.07, .425, 1.10], bed=.87)
SILVER = hexa('#9a978d')
FLOOR, IN = .87, .748  # the load floor and the inner faces of the bed's sides (not to be seen on any reference: estimated)


def wheel(lod):
    return wheels.nissan_steel(lod)


def cells(row):
    """The grille's frames: (x from, x to) of a half."""
    return [(.003 + .1485 * i, .003 + .1485 * i + .1455) for i in range(4)]


ROWS = [(.6290, .6955), (.6990, .7680), (.7715, .8430)]


def rect(B, x0, x1, y0, y1, r=.006):
    f = B.side.front
    n = 4
    P = [f(max(a, .0012), y0) for a in np.linspace(x0, x1, n)] + [f(max(a, .0012), y1) for a in np.linspace(x1, x0, n)]
    P = Polygon([(p[0] - .05 if x0 <= 0 and i in (0, 2 * n - 1) else p[0], p[1]) for i, p in enumerate(P)]).buffer(0)
    return P.buffer(-r).buffer(r, quad_segs=2) if B.lod == 0 else P


def rows(B, ts, s0, s1, step=.045):
    """Even rows of mesh points along the rounded shoulder, so that the light runs along it unbroken."""
    ch = B.side
    if B.lod == 2:
        return
    ch.creases = getattr(ch, 'creases', [])
    u = np.arange(s0, s1, step)
    for t in ts if B.lod == 0 else ts[1::2]:
        ch.creases.append([(a, t) for a in u])
    if B.lod == 0:
        d = .004
        ch.quiet = getattr(ch, 'quiet', []) + [(u, 0 * u + ts[0] - d, 0 * u + ts[-1] + d)]


def ring_at(B, x, y, r, n=28):
    f = B.side.front
    return Polygon([f(x + r * np.cos(a), y + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, n if B.lod == 0 else 14 if B.lod == 1 else 8, endpoint=False)])


def build(lod):
    B = Body(lod, nissan.charts(), WHEELS, belt=nissan.BELT, c0=nissan.C0, c1=nissan.C1)
    INFO.pop('mirror', None)
    if lod == 0:
        B.q = B.car.q = Quality(.18, .04, .18, .0013, 2, shine=.055)
    B.info, B.belt_y, B.sail_z = INFO, 1.10, 9
    side, hood, boot, m, q, W = B.side, B.hood, B.boot, B.m, B.q, B.W
    zc, low, top = side.side, side.t[0], B.top_t()
    zy = lambda pts, step=0.02: [zc(*p) for p in smooth(pts, step)]
    B.arches(front=dict(pts=[(2.150, .47), (2.128, .60), (2.05, .69), (1.96, .754), (1.85, .807), (1.725, .836), (1.58, .843), (1.44, .824), (1.34, .782), (1.264, .71), (1.222, .62), (1.198, .51), (1.194, .40)], swell=.007))
    # ---- the folds of the side: a sharp one low down, a soft one under the belt
    B.crease([['s', (1.17, .598), (1.02, .600), (.60, .606), (.10, .618), (-.05, .621)]], .0055, .015, (.04, .001), step=.04, beside=(-.060, -.036, .036))
    B.crease([['s', (1.95, .890), (1.60, .884), (1.26, .886), (.98, .890), (.56, .896), (.05, .904), (-.05, .906)]], .0032, .018, (.35, .001), beside=(-.045, .045))
    rows(B, [side.v(r) for r in (5.75, 6.0, 6.25, 6.5, 6.75, 7.0, 7.3, 7.6, 7.9)], side.u(4.7), side.u(19.6))
    if lod < 2:  # above them the rows close up to the foot of the door's window
        for f in ((.30, .58, .82) if lod == 0 else (.8,)):
            L = []
            for a in np.arange(side.u(4.7), side.u(19.6), .045):
                z_ = side.at((a, side.v(8.5)))[0][2]
                edge = zc(z_, np.interp(z_, [.176, .60, 1.02], [1.122, 1.116, 1.118]))[1] if .10 < z_ < 1.09 else side.v(8.85)
                L.append((a, side.v(7.9) + f * (edge - .002 - side.v(7.9))))
            side.creases.append(L)
        if lod == 0:
            u, t = np.array(L).T
            side.quiet.append((u, 0 * u + side.v(7.88), t + .006))
    # ---- bonnet: a fold down the middle, one on each side
    hood.creases = []
    x, z = hood.P[..., 0], hood.P[..., 2]
    fade = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
    out = np.interp(z, [1.2, 2.15], [.44, .40])
    hood.push(.006 * np.exp(-(x / .020) ** 2) * fade(-z, -2.18, -2.0) * fade(z, 1.16, 1.24) - .004 / (1 + np.exp((out - x) / .009)) * fade(-z, -2.16, -1.95) * fade(z, 1.20, 1.32))
    if lod < 2:
        for x_ in ((.0, .018, .036) if lod == 0 else (.0, .03)):
            hood.creases.append([hood.top(max(x_, .0012), z_) for z_ in np.linspace(1.20, 2.17, 24 if lod == 0 else 10)])
        for d in ((-.018, 0, .018) if lod == 0 else (0,)):
            hood.creases.append([hood.top(np.interp(z_, [1.2, 2.15], [.44, .40]) + d, z_) for z_ in np.linspace(1.22, 2.15, 22 if lod == 0 else 8)])
        for z_ in ((2.225, 2.214, 2.203, 2.190) if lod == 0 else (2.21,)):  # (where its front face turns over)
            hood.creases.append([hood.top(x_, z_ - .030 * min(x_ / .54, 1) ** 2) for x_ in np.linspace(.0012, .53, 14 if lod == 0 else 5)])
    # ---- door and windows
    body = B.body
    gap_a = [(1.036, .425), (1.031, .50), (1.014, .60), (.983, .70), (.973, .79), (1.000, .90), (1.040, 1.01), (1.066, 1.070)]
    gap_b = [(.066, .425), (.036, .47), (.018, .56), (-.002, .66), (-.022, .75), (-.018, .84), (.018, .945), (.076, 1.040), (.106, 1.090)]
    door = Polygon(zy(gap_a) + zy([(1.066, 1.070), (1.050, 1.108), (.975, 1.190), (.880, 1.335), (.800, 1.448), (.735, 1.530), (.700, 1.553), (.64, 1.561), (.40, 1.571), (.150, 1.574)])
                   + zy([(.150, 1.574), (.134, 1.32), (.106, 1.090)]) + zy(gap_b[::-1]) + zy([(.066, .425), (.5, .418), (1.036, .425)])).buffer(0)
    win = Polygon(zy([(1.006, 1.118, 0), (.60, 1.116), (.176, 1.122, 0), (.186, 1.32), (.196, 1.530, 0), (.42, 1.530), (.66, 1.520), (.700, 1.500), (.775, 1.408), (.850, 1.303), (.945, 1.172), (1.006, 1.118, 0)])).buffer(0)
    bar = LineString([zc(.850, 1.09), zc(.783, 1.30), zc(.700, 1.56)])
    cabin = box(side.u(nissan.C0), top, side.u(nissan.C1), side.t[-1])

    def edge_x(c, line, rows):
        P = side.P[int(round(c * side.cu)), rows[0] * side.cv:rows[1] * side.cv, :2]
        off = P[:, 0] - (line[0] + line[1] * (P[:, 1] - line[2]))
        return rows[0] + np.interp(0, -off, np.arange(len(off))) / side.cv
    sides = lambda c: edge_x(c, (.699, -.140, 1.131), (10, 15))
    back_s = lambda c: edge_x(c, (.600, -.130, 1.15), (10, 15))
    screen = B.uv([(10.04, 16.2), (10.04, 14.0), (10.05, 13.4), (10.12, sides(10.12) + .16), *[(c, sides(c)) for c in (10.25, 10.5, 10.8, 11.1, 11.4, 11.6)], (11.76, sides(11.76)), (11.88, 13.25), (11.91, 14.0), (11.92, 16.2)])
    back = B.uv([(15.62, 16.2), (15.62, 14.0), (15.64, 13.3), (15.75, back_s(15.75) + .05), *[(c, back_s(c)) for c in (15.95, 16.2, 16.5, 16.7)], (16.82, back_s(16.82) + .05), (16.90, 13.3), (16.91, 14.0), (16.91, 16.2)])
    # ---- nose: the silver panel with the lamps and the grille
    panel_ = B.poly(('f', (0, .9035, 0), (.30, .9030), (.538, .8990, 0), (.566, .930), (.602, .9655), (.630, .9705), (.738, .966), (.752, .955), (.762, .917), (.770, .84), (.766, .75), (.752, .655), (.742, .612), (.728, .604), (.60, .600), (.30, .597), (0, .596, 0)))
    fend = Polygon([(-1, low - 1), (zc(1.036, .42)[0], low - 1), *zy(gap_a), (side.u(nissan.C0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([door, cabin]))
    B.skin(front.difference(panel_))
    nose(B, panel_)
    shell = body.difference(unary_union([front, panel_, door, screen, back]))
    B.skin(shell)
    # ---- bonnet, the scuttle with its two vents, the panel under the rear window
    far = hood.t[-1] + 1
    cut = [hood.top(*p) for p in [(.0012, 1.196), (.20, 1.194), (.42, 1.184), (.56, 1.170), (.64, 1.155)]]
    s1 = hood.s[-1]
    cowl = Polygon([(-1, far), (-1, cut[0][1]), *cut, (s1 + .5, cut[-1][1] + .006), (s1 + .5, far)]).buffer(0).intersection(hood.whole())
    if lod == 0:  # (so large and so flat a sheet shows every facet)
        B.car.q = Quality(.085, .035, .10, .0012, 2, shine=.03)
    B.car.skin('body', hood, hood.whole().difference(cowl))
    B.car.q = B.q
    vent = Polygon([hood.top(*p) for p in [(.20, 1.170), (.40, 1.163), (.57, 1.147), (.57, 1.126), (.40, 1.140), (.20, 1.147)]]).buffer(0).buffer(-.004).buffer(.004)
    if lod < 2:
        B.car.skin('body', hood, cowl.difference(vent))
        panel(m['body'], hood, vent, B.rough, hexa('#08090a'), 0, lift=-.010, lip=False)
        for x_ in np.linspace(.212, .558, 24 if lod == 0 else 7):
            a, b = np.interp(x_, [.2, .4, .57], [1.171, 1.164, 1.148]), np.interp(x_, [.2, .4, .57], [1.146, 1.139, 1.125])
            rail(m['body'], hood, [hood.top(x_, a), hood.top(x_, b)], -.001, .0036 if lod == 0 else .010, BLACK, 0, flat=.6)
    else:
        B.car.skin('body', hood, cowl)
    B.car.skin('body', boot, boot.whole())
    u, t9 = side.u, top
    B.weld(side, box(u(9) + .06, t9 - .012, u(10) + .001, t9 + .01).union(box(u(10) - .001, t9 - .012, u(10) + .012, side.t[-1])).difference(unary_union([screen, door])))
    B.weld(side, box(u(17) - .012, t9 - .012, u(17) + .001, side.t[-1]).union(box(u(17) - .001, t9 - .012, side.s[-1], t9 + .01)).difference(back))
    B.weld(hood, cowl.difference(cowl.buffer(-.012)).difference(hood.whole().difference(cowl).buffer(.006)))
    B.weld(boot, boot.whole().difference(boot.whole().buffer(-.012)))
    # ---- glass and door
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(15.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(15.5)))[0][2]), 3)]
    B.screen(screen, .022, 'rubber')
    B.screen(back, .020, 'rubber')
    B.door('front', door, win, [win.difference(bar.buffer(.011, cap_style='flat'))], pane_in=.010)
    if lod < 2:
        g = zy([(1.040, 1.122), (.965, 1.203), (.870, 1.347), (.790, 1.460), (.725, 1.544), (.690, 1.566), (.40, 1.583), (.08, 1.584)], .07)
        rail(m['body'], side, g, .006, .0075, PAINT, 1, flat=.8)
    B.lever('door', zc(.215, 1.000), .125)
    if lod == 0:
        p, u_, v_, n = frame(side, zc(.088, .862))
        revolve(m['door'], p, n, [(.0115, 0), (.0110, .004), (.0075, .0045), (0, .003)], CHROME, 3, 14)
        badge_ = side.side(1.385, .938)
        p, u_, v_, n = frame(side, badge_)
        superblob(m['body'], p + n * .001, [u_, v_, n], (.082, .014, .0045), hexa('#c4c7ca'), 3, n=9, m=4, e=.5)
        superblob(m['body'], p + n * .0025, [u_, v_, n], (.076, .0095, .0042), hexa('#17181b'), 2, n=9, m=4, e=.5)
    B.openings(door)
    B.linings([door], [screen, back], cabin, (1.28, .62), roof_color='#6f7174', fine=.11)
    B.mirror((.900, 1.232, .800), (.086, .112, .044), .16, BLACK, 0, back=.018, e=.42, foot=((.818, 1.105, .845), (.036, .020, .030)), n0=9)
    if lod < 2:
        tube(m['door'], [(.812, 1.105, .845), (.862, 1.120, .835), (.888, 1.150, .815)], .008, BLACK, 0, 6)
    # ---- the bumper: folded steel in three pieces, a step along it, round-headed bolts
    path = [(0, 0, 2.326), (.30, 0, 2.316), (.60, 0, 2.288), (.715, 0, 2.270), (.768, 0, 2.252), (.795, 0, 2.215), (.803, 0, 2.16), (.805, 0, 2.085)]
    prof = [(-.035, .447, 0), (.004, .449), (.011, .456), (.012, .47, 0), (.012, .520, 0), (.018, .526, 0), (.018, .590), (.012, .606), (0, .614), (-.045, .617, 0)]
    steel = hexa('#8f9295')
    B.bumper(path, prof, steel, 1)
    if lod == 0:
        for x_ in (.350, .752):
            z_ = np.interp(x_, [p[0] for p in path], [p[2] for p in path])
            n = norm(np.array([.09 if x_ < .5 else .32, 0, 1]))
            revolve(m['body'], np.array([x_, .492, z_]) + n * .012, n, [(.014, 0), (.0125, .005), (.007, .009), (0, .010)], CHROME, 3, 12)
        x_ = .708
        tube(m['body'], [(x_, y_, np.interp(x_, [p[0] for p in path], [p[2] for p in path]) + o - .0005) for o, y_ in ((.012, .45), (.012, .52), (.018, .527), (.018, .592), (.006, .612))], .0022, hexa('#1b1c1e'), 0, 4)
    # ---- the load bed, on its own surface
    bed(B)
    B.under([(-.05, .64, .40), (1.18, .72, .40), (1.20, .42, .42), (2.13, .42, .50), (2.15, .66, .50), (2.22, .50, .48)], wall=1.10, low=.40, x0=.75, wall_y=1.10, ends=dict(front=(.50, .41)))
    B.wipers(((.62, .10, .36), (.02, -.50, -.24)) if lod == 0 else (), (1.142, 1.125), y0=1.165, rise=.035)
    chassis(B)
    INFO['plates'] = [plate_at(B, .498, 2.349, 1), plate_at(B, .622, -2.392, -1, .165)]
    return B.car, side


def plate_at(B, y, z, s, x=0.0):
    one = B.car.one['body']
    if B.lod == 2:
        slab(one, (x, y, z + s * .004), (.51, .11, .012), hexa('#dcdcdc'), 0)
    else:
        slab(one, (x, y, z + s * .004), (.535, .122, .012), hexa('#1d1f24'), 0)
        slab(one, (x, y, z + s * .009), (.51, .104, .012), hexa('#f2f2f2'), 0)
    return dict(y=y, z=round(float(z + s * .0185), 4), f=s, w=.51, h=.104, **(dict(x=x) if x else {}))


def nose(B, face):
    side, m, q, lod = B.side, B.m, B.q, B.lod
    lamps = [(.671, .876), (.671, .716)]
    if lod == 2:
        g = rect(B, 0, .592, .625, .850)
        rings = [ring_at(B, *c, .068) for c in lamps]
        amber = rect(B, .4485, .592, *ROWS[1])
        B.skin(face.difference(unary_union([g, *rings])), SILVER, 1)
        panel(m['body'], side, g.difference(amber), q, hexa('#4a4a48'), 0, lip=False)
        panel(m['body'], side, amber, q, hexa('#c8641a'), 0, lip=False)
        for r in rings:
            panel(m['lights'], side, r, q, hexa('#a9b2bc'), 10, lip=False)
        return
    g = rect(B, 0, .5945, .6250, .8560, .003)
    holes = [ring_at(B, *c, .0735) for c in lamps]
    B.skin(face.difference(unary_union([g, *holes])), SILVER, 1, depth=.018)
    if lod == 0:  # the polished edge of the panel that runs in under the bonnet
        B.strip([['f', (.0012, .888), (.30, .8875), (.538, .884)]], .026, .0035, hexa('#c9cac8'), 3)
    # The grille: twenty-four little frames before the dark radiator; the outer ones are closed, the middle one there is the indicator.
    B.recess(g, .045, wall=BLACK, floor=hexa('#0b0c0e'))
    if lod == 0:
        B.bars(g, [[('f', x_, y_) for y_ in (.63, .74, .85)] for x_ in np.linspace(.01, .44, 44)], -.040, .0016, hexa('#141517'), 0, edge=.001)
    fq = Quality(.2, .05, .16, .0012, 2) if lod == 0 else Quality(.4, .1, .3, .004, 1)
    for j, (y0, y1) in enumerate(ROWS):
        for i, (x0, x1) in enumerate(cells(j)):
            o, n = rect(B, x0, x1, y0, y1, .008), rect(B, x0 + .0068, x1 - .0068, y0 + .0068, y1 - .0068, .004)
            if i == 3 and j == 1:
                panel(m['body'], side, o.difference(n), fq, SILVER, 1, lift=.001, depth=.018)
                o = n
                B.lampbox(o, .024, (('amber', None),), far=(hexa('#c8641a'), None), wall=hexa('#7a3c10'), floor=hexa('#a4560f'), lens_lift=.002)
                B.lit('blink', o, hexa('#ff8a1a'), -.008)
                B.ribs(o, 9, -.004, .0016, hexa('#c06a1a'), 2, across=False)
                continue
            panel(m['body'], side, o.difference(n), fq, SILVER, 1, lift=.001, depth=.018)
            if i == 3:
                panel(m['body'], side, n.buffer(.002), B.rough, SILVER, 1, lift=-.012, lip=False)
    if lod == 0:  # the name on its dark plate, on the car's left only
        P = [side.at(side.front(x_, y_))[0] + [0, 0, .0045] for y_ in (.7085, .7595) for x_ in (.078, .165, .250, .338)]
        B.car.one['body'].add(P, [(0, 0, 1)] * 8, [t for i in range(3) for t in ((i, i + 1, i + 5), (i, i + 5, i + 4))], hexa('#1b1c1f'), 2)
        lift = lambda x_, y_: side.front(x_, y_)
        lift_ch = _Raised(side, .005)
        letters(B.car, 'body', lift_ch, 'ZAMYAD', .208, .718, .032, lift_ch.front, hexa('#e2e0d8'), 3, wide=1.12, bold=.12)
    # Lamps: two round ones, one over the other, in dark rings.
    for c, h in zip(lamps, holes):
        B.lampbox(h, .075, far=(hexa('#a9b2bc'), None), wall=hexa('#25272a'), floor=hexa('#1b1c1f'), wsurf=0, edge=.0075)
        B.bowl(*c, .0635, deep=.052, ring_=hexa('#8d9196'))
        if lod == 0:
            for x_ in np.linspace(-.048, .048, 9):
                y_ = np.sqrt(.0635 ** 2 - x_ ** 2) * .9
                rail(m['body'], side, [side.front(c[0] + x_, c[1] + t * y_) for t in np.linspace(-1, 1, 3)], -.0058, .0009, hexa('#cfd3d6'), 9)
    if lod == 0:
        for p in ((.632, .952), (.722, .952), (.636, .640), (.728, .648)):
            P_, n = side.at(side.front(*p))[0], side.normal(side.front(*p))[0]
            revolve(m['body'], P_, n, [(.0055, 0), (.0045, .002), (0, .0028)], hexa('#5b5d60'), 3, 8)


class _Raised:
    """The surface, a little higher (for letters that stand on a plate)."""
    def __init__(self, ch, h):
        self.ch, self.h, self.front, self.back = ch, h, ch.front, ch.back

    def at(self, st):
        return self.ch.at(st) + self.ch.normal(st) * self.h

    def normal(self, st):
        return self.ch.normal(st)


def bed(B0):
    """Outer skin with the lamp at its corner, tailgate, rail, inside, high sides, rack, rear bumper, mud flaps."""
    lod, m, one = B0.lod, B0.m, B0.car.one
    ch = nissan.bed(lod > 0)
    B = Body(lod, (ch, ch, ch), WHEELS, belt=1, c0=0, c1=1)
    B.car, B.m, B.q, B.info = B0.car, B0.m, B0.q, B0.info
    zc = ch.side
    B.arches(rear=dict(pts=[(-.812, .45), (-.808, .53), (-.814, .61), (-.845, .695), (-.915, .772), (-1.03, .822), (-1.17, .843), (-1.32, .843), (-1.46, .815), (-1.565, .752), (-1.65, .66), (-1.71, .585), (-1.745, .515)], swell=.007))
    h = lambda z, a, b: a + (b - a) * min(1, z / nissan.TAIL)
    end = lambda a: ch.s[-1] + a
    zs = np.linspace(-.03, -2.345, 40)
    for a, b, up, w, st, bs in ((.624, .680, .0055, .015, .04, (-.055, -.034, .036)), (.906, .944, .0030, .018, 0, (-.045,))):
        B.crease([['s', *[(z_, h(z_, a, b)) for z_ in zs]]], up, w, (.001, .02), step=st, beside=bs)
    B0_, k = np.array(nissan.BED), len(ch.t) - 1
    w = np.r_[0, np.cumsum(np.hypot(np.diff(B0_[:, 0]), np.diff(B0_[:, 1])))]
    tt = lambda i: float(np.interp(np.interp(i, np.arange(len(w)), w) / w[-1], np.linspace(0, 1, k + 1), ch.t))
    rows(B, [tt(i) for i in (6.95, 7.25, 7.55, 7.9, 8.2, 8.5, 8.8, 9.1, 9.4, 9.7, 10, 10.6)], ch.s[0] + .03, zc(-2.33, 1.03)[0])
    # The lamp: on the post, from the corner to the tailgate.
    f = lambda x, y: ch.back(x, y)
    lamp = Polygon([zc(-2.350, .996), f(.745, 1.000), f(.690, .998), f(.686, .874), f(.684, .752), f(.745, .746), zc(-2.350, .748), zc(-2.342, .874)]).buffer(-.008).buffer(.008, quad_segs=3)
    seam = LineString([zc(-2.338, y) for y in np.linspace(.50, 1.05, 12)]).buffer(.0022, cap_style='flat')
    skin = B.body.difference(lamp)
    B.skin(skin.difference(seam) if lod == 0 else skin)
    cut = lambda y0, y1: Polygon([(ch.s[0], ch.back(.72, y0)[1]), (end(1), ch.back(.72, y0)[1]), (end(1), ch.back(.72, y1)[1]), (ch.s[0], ch.back(.72, y1)[1])])
    amber, clear, red = (lamp.intersection(cut(*a)) for a in ((.913, 1.2), (.876, .913), (.5, .876)))
    B.lampbox(lamp, .035, (('red', red), ('amber', amber), ('clear', clear)), far=(hexa('#8a1214'), red), wall=hexa('#6a2a22'), floor=hexa('#8c8f94'), lens_lift=.005, edge=.007)
    if lod < 2:
        for g, c, on, k in ((red, '#5a1013', '#ff1a14', 'brake'), (amber, '#8a4513', '#ff8a1a', 'blink'), (clear, '#8c8f94', '#f4f7ff', 'reverse')):
            g = shrink(ch, lamp, .008).intersection(g)
            panel(m['body'], ch, g, B.rough, hexa(c), 9, lift=-.030, lip=False)
            B.lit(k, g, hexa(on), -.014)
            B.ribs(g, 7 if k == 'brake' else 4, -.006, .0014, hexa(dict(brake='#7c1518', blink='#a85a18', reverse='#b9bfc5')[k]), 2)
    if lod < 2:
        dark = B.body.difference(lamp)
        panel(m['body'], ch, dark, Quality(.4, .12, .4, .006), hexa('#08090a'), 0, lift=-.016 if lod == 0 else -.03, lip=False, back=False)
    B.under([(-2.34, .62, .60), (-1.76, .68, .56), (-1.74, .46, .60), (-.82, .46, .60), (-.80, .68, .50), (-.075, .64, .47)], wall=None, low=.47, x0=.75, ends=dict(rear=(.53, .47)), deep=dict(rear=.06))
    # Inside: floor with its ribs, walls, the front board, the back of the gate.
    body, o = m['body'], one['body']
    grey = paint(.62)
    zf, zb = -.092, -2.362
    yt = lambda z_: h(z_, 1.082, 1.128)
    quad = lambda M, V, N, c=grey, s=1: M.add(V, [N] * 4, [(0, 1, 2), (0, 2, 3)], c, s)
    quad(body, [(0, FLOOR, zf), (IN, FLOOR, zf), (IN, FLOOR, zb), (0, FLOOR, zb)], (0, 1, 0), paint(.42))
    quad(body, [(IN, FLOOR, zf), (IN, yt(zf), zf), (IN, yt(zb), zb), (IN, FLOOR, zb)], (-1, 0, 0))
    quad(body, [(0, FLOOR, zf), (0, yt(zf), zf), (IN, yt(zf), zf), (IN, FLOOR, zf)], (0, 0, -1))
    quad(body, [(0, FLOOR - .30, zf + .012), (0, yt(zf), zf + .012), (IN, yt(zf), zf + .012), (IN, FLOOR - .30, zf + .012)], (0, 0, 1), paint(.5))
    if lod == 0:
        for x_ in np.linspace(.07, .68, 7):
            slab(body, (x_, FLOOR + .003, (zf + zb) / 2), (.036, .008, zf - zb - .04), paint(.5), 1)
        for z_ in np.linspace(-.35, -2.10, 6):
            slab(body, (IN - .004, (FLOOR + yt(z_)) / 2, z_), (.012, yt(z_) - FLOOR - .02, .045), paint(.62), 1)
    gate(B, zb)
    # The rail along the top, on over the tailgate.
    def beam(M, a, b, w, t, color=PAINT, surf=1):
        """A square steel bar from a to b: w across, t high."""
        a, b = np.array(a, float), np.array(b, float)
        l = np.linalg.norm(b - a)
        d = (b - a) / l
        s = norm(np.cross([0, 1, 0] if abs(d[1]) < .9 else [0, 0, 1], d))
        slab(M, (a + b) / 2, (w, t, l), color, surf, np.stack([s, np.cross(d, s), d], 1))
    r0, r1 = 1.091, 1.136
    beam(body, (.784, r0, -.064), (.784, r1, -2.412), .058, .020)
    if lod < 2:
        beam(o, (-.752, r1, -2.392), (.752, r1, -2.392), .040, .020)
    # ---- the high sides of sheet steel with a frame, open over the gate; the board behind the cab; the tray over it
    X, zA, zB = .792, -.085, -2.330
    at = lambda z_, a, b: a + (b - a) * (z_ - zA) / (zB - zA)
    pb, pt = (lambda z_: at(z_, 1.103, 1.147)), (lambda z_: at(z_, 1.585, 1.630))
    fb, ft = (lambda z_: at(z_, 1.690, 1.712)), (lambda z_: at(z_, 1.776, 1.788))
    for x_, n in ((X + .008, 1), (X - .008, -1)):
        quad(body, [(x_, pb(zA), zA), (x_, pb(zB), zB), (x_, pt(zB), zB), (x_, pt(zA), zA)], (n, 0, 0), PAINT if n > 0 else paint(.8))
    beam(body, (X, pt(zA), zA), (X, pt(zB), zB), .024, .018)
    beam(body, (X, (fb(zA) + ft(zA)) / 2, zA + .02), (X, (fb(zB) + ft(zB)) / 2, zB - .02), .036, .086)
    for z_, y1 in ((zA, ft(zA)), (zB, ft(zB) + .006)):
        beam(body, (X, pb(z_), z_), (X, y1, z_), .040, .046)
    if lod < 2:
        for z_ in np.linspace(-.62, -1.86, 3):
            beam(body, (X, pt(z_), z_), (X, fb(z_ + .06), z_ + .06), .010, .034)
            beam(body, (X - .016, pb(z_), z_), (X - .016, pt(z_), z_), .018, .036)
        beam(body, (X, 1.50, zA + .015), (X, 1.668, .165), .030, .034)
    # The tray over the roof: boards round it, bars across.
    zF, y0, y1 = .780, 1.672, 1.832
    beam(body, (.812, (y0 + y1) / 2, zA + .04), (.812, (y0 + y1) / 2, zF), .026, y1 - y0)
    beam(o, (-.825, (y0 + y1) / 2, zF), (.825, (y0 + y1) / 2, zF), .026, y1 - y0)
    beam(o, (-.78, (fb(zA) + ft(zA)) / 2, zA), (.78, (fb(zA) + ft(zA)) / 2, zA), .036, .070)
    if lod < 2:
        for y_ in (y0 + .076,):  # (the joint between its two boards)
            beam(o, (-.826, y_, zF + .0135), (.826, y_, zF + .0135), .002, .004, BLACK, 0)
            beam(body, (.8255, y_, zA + .05), (.8255, y_, zF), .002, .004, BLACK, 0)
        for z_ in np.linspace(.07, .61, 4):
            beam(o, (-.805, y0 + .012, z_), (.805, y0 + .012, z_), .045, .022)
        for x_, z_ in ((.812, zF), (.785, zB)):
            beam(body, (x_, ft(z_) if z_ < 0 else y1, z_), (x_, (ft(z_) if z_ < 0 else y1) + .050, z_), .022, .022)
        # The board behind the cab: a frame with upright bars.
        beam(o, (-.78, 1.112, zA), (.78, 1.112, zA), .036, .036)
        for x_ in np.linspace(.10, .70, 4 if lod == 0 else 2):
            beam(body, (x_, 1.12, zA), (x_, 1.70, zA), .020, .020)
        beam(o, (-.78, 1.40, zA), (.78, 1.40, zA), .020, .024)
    if lod == 0:  # rope hooks under the rail, and in the frame over the sides
        for z_ in np.linspace(-.26, -2.12, 6):
            y_ = h(z_, 1.082, 1.128)
            tube(body, [(.800, y_, z_), (.814, y_ - .030, z_ + .008), (.813, y_ - .052, z_ + .016), (.804, y_ - .050, z_ + .022), (.800, y_ - .004, z_ + .014)], .0035, PAINT, 1, 5)
        for z_ in np.linspace(-.35, -2.05, 5):
            tube(body, [(X, fb(z_), z_), (X, fb(z_) - .035, z_), (X, fb(z_) - .052, z_ - .014), (X, fb(z_) - .040, z_ - .030)], .0045, hexa('#26282b'), 3, 5)
    # ---- rear bumper of channel steel, dropped in the middle for the plate; mud flaps
    dull = hexa('#7f7b74')
    zr = -2.405
    y0, y1 = .471, .546
    if lod < 2:
        slab(body, (.520, .508, zr), (.700, .075, .050), dull, 0)
        slab(o, (0, .437, zr), (.200, .075, .050), dull, 0)
        d = np.array([.080, .071])
        a = np.arctan2(d[1], d[0])
        slab(body, (.137, .4725, zr), (.128, .062, .0495), dull, 0, [[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
        slab(body, (.40, .53, -2.30), (.05, .06, .22), BLACK, 0)
        slab(o, (.165, .622, -2.380), (.30, .05, .02), BLACK, 0)
    else:
        slab(body, (.48, .508, zr), (.78, .075, .05), dull, 0)
        slab(o, (0, .44, zr), (.22, .075, .05), dull, 0)
    slab(body, (.690, .345, -1.800), (.235, .37, .008), hexa('#16171a'), 4)


def gate(B, zb):
    """The tailgate between the posts: pressed panel, the name raised in it, two latches."""
    lod, body, o = B.lod, B.m['body'], B.car.one['body']
    x1, y0, y1, z = nissan.POST - .005, .718, 1.126, nissan.BACK + .004
    n = (0, 0, -1)
    w = .008
    if lod < 2:
        V = [(-x1, y0 + w, z), (x1, y0 + w, z), (x1, y1, z), (-x1, y1, z), (-x1 + w, y0, z + w), (x1 - w, y0, z + w)]
        o.add(V[:4], [n] * 4, [(0, 1, 2), (0, 2, 3)], PAINT, 1)
        o.add([V[0], V[1], (x1, y0, z + .045), (-x1, y0, z + .045)], [(0, -.8, -.6)] * 2 + [(0, -1, 0)] * 2, [(0, 1, 2), (0, 2, 3)], PAINT, 1)
        for s in (-1, 1):
            o.add([(s * x1, y0, z), (s * x1, y1, z), (s * x1, y1, z + .05), (s * x1, y0, z + .05)], [(s, 0, 0)] * 4, [(0, 1, 2), (0, 2, 3)], paint(.5), 1)
    else:
        o.add([(-x1, y0, z), (x1, y0, z), (x1, y1, z), (-x1, y1, z)], [n] * 4, [(0, 1, 2), (0, 2, 3)], PAINT, 1)
    o.add([(-IN, FLOOR, zb), (IN, FLOOR, zb), (IN, y1, zb), (-IN, y1, zb)], [(0, 0, 1)] * 4, [(0, 1, 2), (0, 2, 3)], paint(.62), 1)
    if lod:
        return
    pipe = lambda P, r, closed=False: tube(o, [(x, y, z - .0005) for x, y in P], r, PAINT, 1, 6, closed=closed, up=(0, 0, 1), flat=.75)
    # Raised frames: round the name on the left, the mark, the name on the right; a plain round mark without a maker's sign.
    pipe([(.258, 1.018), (.645, 1.004), (.650, .848), (.640, .842), (.232, .850)], .0045, True)
    pipe([(-.066, .862), (-.078, 1.008), (-.500, 1.030), (-.488, .852)], .0045, True)
    pipe([(.180, .850), (.060, .850), (-.040, .866)], .0045)
    pipe([(.064 + .052 * np.cos(a), .934 + .064 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 22, endpoint=False)], .0045, True)
    L, wd = text('ZAMYAD')
    k = .118 / 7
    for l in L:
        pipe([(.455 - (a - wd / 2) * k * .56, .868 + b * k) for a, b in l], .0055)
    from lettering import word
    g = word('زامیاد', .100, 700)
    from shapely.affinity import scale as sc
    a, b, c, d = g.bounds
    g = sc(g, .34 / (c - a), 1, origin=(0, 0))
    for p in polys(g):
        for r in [p.exterior, *p.interiors]:
            c_ = np.array(Polygon(r).simplify(.0015).exterior.coords)[:-1]
            pipe([(-.285 - x, .936 + y) for x, y in c_], .0040, True)
    for s in (-1, 1):  # the latches at the upper corners
        superblob(o, (s * .640, 1.066, z - .012), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.085, .017, .016), PAINT, 1, n=8, m=5, e=.6)
        superblob(o, (s * .690, 1.066, z - .008), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.034, .026, .012), paint(.8), 1, n=8, m=5, e=.6)


def chassis(B):
    """What shows under the body: side members, axles, springs, exhaust."""
    lod = B.lod
    if lod == 2:
        return
    body, o, c = B.m['body'], B.car.one['body'], hexa('#141517')
    slab(body, (.40, .515, -.12), (.07, .11, 4.45), c, 4)
    n = 10 if lod == 0 else 6
    zr = WHEELS['rear'][0]
    # The underside of the load floor, what closes the room beside and behind the wheels, the brake drums.
    black = hexa('#0c0d0e')
    quad = lambda V, N: body.add(V, [N] * 4, [(0, 1, 2), (0, 2, 3)], black, 4)
    quad([(0, FLOOR - .025, -.10), (IN, FLOOR - .025, -.10), (IN, FLOOR - .025, -2.36), (0, FLOOR - .025, -2.36)], (0, -1, 0))
    for n in (-1, 1):
        quad([(.735, .590, -2.375), (.735, .590, -1.72), (.735, FLOOR, -1.72), (.735, FLOOR, -2.375)], (n, 0, 0))
        quad([(.60, .60, -2.352), (.775, .60, -2.352), (.775, .74, -2.352), (.60, .74, -2.352)], (0, 0, n))
    quad([(0, .50, -2.02), (IN, .56, -2.02), (IN, FLOOR, -2.02), (0, FLOOR, -2.02)], (0, 0, -1))
    for z in (zr, WHEELS['front'][0]):
        revolve(body, (.60, .385, z), (-1, 0, 0), [(.196, -.03), (.196, .045), (.185, .055), (0, .055)], black, 4, 18 if lod == 0 else 9)
    tube(o, [(-.62, .385, zr), (.62, .385, zr)], .045, c, 4, n)
    superblob(o, (.05, .385, zr), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.15, .13, .15), c, 4, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)
    tube(o, [(.05, .40, zr), (0, .46, .2)], .035, c, 4, n)
    tube(o, [(-.60, .37, WHEELS['front'][0]), (.60, .37, WHEELS['front'][0])], .040, c, 4, n)
    if lod == 0:
        tube(body, [(.52, .47, zr + .62), (.52, .41, zr + .30), (.52, .385, zr), (.52, .41, zr - .34), (.52, .47, zr - .66)], .022, c, 4, 4)
        tube(o, [(-.30, .44, .9), (-.30, .43, -.6), (-.24, .47, -1.25), (-.30, .43, -1.8), (-.30, .42, -2.36)], .024, hexa('#5f5a55'), 3, 9)
        # The spare wheel lies under the bed's tail.
        revolve(o, (0, .52, -1.93), (0, -1, 0), [(.33, -.08), (.383, -.04), (.383, .05), (.36, .085), (.20, .09)], hexa('#19191b'), 4, 20)
