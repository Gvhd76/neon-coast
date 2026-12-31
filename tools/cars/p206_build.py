"""The Peugeot 206 with five doors as Iran Khodro built it: skin, lamps, strips and windows after photographs of five cars
(refs/p206.py); black handles, door strips and pillars and the plain filler cap are the Iranian car's.
   python export.py p206 …"""
import json
import os
import sys
import p206
import wheels
from kit import *
from pride131_build import cut, plate_at
from refs_cam import Photos
from surface import quiet

CAMS = json.load(open(os.path.join(HERE, 'refs/p206_cams.json')))['cams']
WHEELS = dict(front=(1.221, .285), rear=(-1.221, .285), r=.285, x=.702, w=.172)
INFO = dict(arch=.66, cowl=.985, L=3.835, W=1.652, H=1.433, front=1.965, rear=-1.830, hinge=[.79, .785], door=[-.24, .785, .35, .94])
RUBBER = hexa('#1d1f22')
FLAP, POCKET = (BLACK, 0), (hexa('#0e0f11'), 0)  # the door handles' colours
PILLARS = True  # (black ones between the side windows)
RIDGE = [(1.0, .585), (1.3, .520), (1.6, .430), (1.85, .345)]  # the bonnet's soft ridges: (z, x)
UNDER = dict(zs=[(-1.70, .50), (-1.60, .62), (-1.55, .48), (-.875, .48), (-.855, .74), (.855, .74), (.875, .48), (1.575, .48), (1.60, .66), (1.72, .58), (1.80, .28)], wall=.97, wall_y=.93, low=.235, deep=dict(rear=.05), ends=dict(front=(.235, .245), rear=(.245, .255)))
charts = p206.charts
GAP_A = [(.690, .354), (.732, .372), (.755, .400), (.766, .450), (.776, .52), (.788, .60), (.798, .68), (.804, .76), (.798, .86), (.784, .92), (.770, .985)]
GUTTER = [(.770, .985), (.724, 1.028), (.688, 1.058), (.636, 1.097), (.519, 1.172), (.373, 1.248), (.280, 1.288), (.184, 1.321), (.058, 1.352), (-.10, 1.376), (-.353, 1.388)]
GAP_B = [(-.205, .352), (-.172, .43), (-.156, .54), (-.170, .65), (-.192, .755), (-.203, .817), (-.218, .87), (-.236, .915), (-.247, .943), (-.275, 1.05), (-.305, 1.18), (-.335, 1.30), (-.353, 1.388)]
REAR_EDGE = [(-.353, 1.388), (-.55, 1.385), (-.73, 1.369), (-.90, 1.345), (-.985, 1.325), (-1.030, 1.298), (-1.055, 1.255), (-1.070, 1.19), (-1.085, 1.12), (-1.091, 1.05), (-1.088, .985), (-1.075, .935), (-1.058, .895), (-1.040, .845), (-1.015, .795), (-.990, .745), (-.960, .697), (-.925, .640), (-.866, .56), (-.800, .465), (-.755, .415), (-.705, .383), (-.645, .371)]
ARCH = dict(front=dict(swell=0, pts=[(.864, .20), (.872, .31), (.888, .41), (.935, .525), (1.02, .612), (1.12, .664), (1.235, .688), (1.36, .672), (1.465, .605), (1.53, .52), (1.567, .41), (1.583, .30), (1.587, .20)]),
            rear=dict(swell=0, pts=[(-.862, .20), (-.868, .30), (-.888, .40), (-.935, .50), (-1.01, .575), (-1.11, .625), (-1.22, .640), (-1.33, .622), (-1.425, .565), (-1.49, .48), (-1.53, .39), (-1.553, .30), (-1.556, .20)]))


def wheel(lod):
    return wheels.peugeot_206_cover(lod)


def other(B, M, part='body'):
    """What only the car's right side has: built on the left like everything else, then turned over."""
    if not M.pos:
        return
    P, N, C, S, T = M.arrays()
    B.car.one[part].add(P * [-1, 1, 1], N * [-1, 1, 1], T[:, ::-1], C, S)


class Tracer:
    """Lines on a chart behind the pixels of the photographs."""

    def __init__(self, cams=None):
        self.ph = Photos(cams or CAMS)

    def __call__(self, ch, k, pts, step=3):
        return self.ph.on(ch, k, pts, side=-1, step=step)

    def disc(self, ch, k, c, a, b=None, n=20, turn=0):
        """An oval as the photograph shows it."""
        b = b or a
        t = np.linspace(0, 2 * np.pi, n, endpoint=False)
        x, y = a * np.cos(t), b * np.sin(t)
        q = [(c[0] + u * np.cos(turn) - v * np.sin(turn), c[1] + u * np.sin(turn) + v * np.cos(turn)) for u, v in zip(x, y)]
        return Polygon(self.ph.on(ch, k, q, side=-1)).buffer(0)


def oval(side, look, x, y, a, b, n=24, p=2.0):
    f = lambda v: np.sign(v) * abs(v) ** (2 / p)
    return Polygon([look(x + a * f(np.cos(t)), y + b * f(np.sin(t))) for t in np.linspace(0, 2 * np.pi, n, endpoint=False)]).buffer(0)


def emblem(B, c, s, h):
    """A plain rising blade with a bar across it: no maker's sign."""
    if B.lod == 2:
        return
    out = B.car.one['body']
    c = np.array(c, float)
    for P, w in (([(-.35, -.9), (-.05, -.2), (.10, .35), (.42, .95)], (.10, .20, .20, .06)), ([(-.50, .30), (-.10, .10), (.45, -.15)], (.06, .15, .08))):
        tube(out, [c + [x * h, y * h, 0] for x, y in P], [q * h for q in w], CHROME, 3, 6 if B.lod == 0 else 4, up=(0, 0, s))


def headlamp(B, on):
    side, m, lod, q = B.side, B.m, B.lod, B.q
    top = B.top_t()
    low = on(side, 'f', [(278, 456, 0), (266, 466), (259, 475), (266, 479), (300, 485), (330, 488), (370, 490), (400, 485), (418, 479), (440, 470), (460, 455), (475, 438), (487, 420), (492, 408), (489, 399), (481, 396, 0)])
    lamp = Polygon([*low, (low[-1][0] - .01, top + .02), (low[0][0], top + .02)]).buffer(0).intersection(box(-9, -99, 99, top - .0045 if lod < 2 else top))
    B.lampbox(lamp, .060, far=(hexa('#a9b2bc'), None), wall=hexa('#868d94'), floor=hexa('#969da4'), edge=.0045)
    if lod < 2:
        at = lambda u, v: side.at(on.ph.on(side, 'f', [(u, v)], side=-1)[0])[0]
        a, b = at(384, 452), at(313, 463)
        B.bowl(a[0], a[1], .050, deep=.040, back=.018, squash=(1.12, 1))
        B.bowl(b[0], b[1], .025, deep=.022, back=.016, glow=False)
        tip = on.disc(side, 'f', (469, 420), 13, 15).intersection(shrink(side, lamp, .012))
        B.lit('blink', tip, hexa('#ff8a1a'), -.016, dim=hexa('#d6a878'))
        wall = LineString(on(side, 'f', [(438, 402), (441, 430), (434, 452), (420, 480)])).buffer(.0022, cap_style='flat')
        panel(m['body'], side, wall.intersection(shrink(side, lamp, .006)), q, hexa('#7a8086'), 0, lift=-.010, lip=False)
    return lamp


def nose(B, on, doors, cabin):
    """Bonnet, wings, lamps, the slot under the bonnet, rubber strip, intake, fog lamps."""
    side, hood, m, q, W, lod = B.side, B.hood, B.m, B.q, B.W, B.lod
    zc, low, top, one = side.side, side.t[0], B.top_t(), B.car.one['body']
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    mid = (-.05, side.front(.0012, .50)[1])
    fend = Polygon([(-1, low - 1), (zc(.70, .3)[0], low - 1), *zy(GAP_A), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([doors, cabin]))
    lamp = headlamp(B, on)
    # The dark slot between the bonnet and the painted bar.
    s = on(side, 'b', [(425, 440), (445, 440), (462, 436), (482, 432), (500, 427)])
    slot = Polygon([(-.05, s[0][1]), *s, (s[-1][0] + .004, top - .0035), (-.05, top - .0035)]).buffer(0).difference(lamp.buffer(.003)).intersection(W)
    # The rubber strip and, under it, the wide intake.
    strip = Polygon([(-.05, side.front(.0012, .572)[1])] + on(side, 'f', [(222, 476), (260, 486), (302, 494), (355, 504), (409, 508), (450, 507), (485, 505), (499, 509), (504, 516), (497, 526), (480, 539), (460, 547), (440, 552), (400, 557), (362, 556)])
                    + [side.front(x, y) for x, y in ((.50, .466), (.40, .468), (.20, .470), (.0012, .470))] + [(-.05, side.front(.0012, .470)[1])]).buffer(0).intersection(W)
    lowin = on(side, 'b', [(572, 515), (555, 526), (537, 533), (518, 539), (498, 543), (480, 546), (455, 548), (425, 548)])
    intake = Polygon([(-.05, strip.centroid.y), *[side.front(x, .52) for x in np.linspace(.0012, .515, 6)], *lowin, (-.05, lowin[-1][1])]).buffer(0).difference(strip).intersection(W)
    intake = max(polys(intake), key=lambda g: g.area)
    fog = on.disc(side, 'f', (414.5, 574), 28, 12.5, turn=.03)
    lines = []
    if lod < 2:
        lines.append(LineString(on(side, 'f', [(419, 480), (409, 508)])).buffer(.0013, cap_style='flat'))
        lines.append(LineString(on(side, 'f', [(500, 511), (512, 508), (530, 503)])).buffer(.0013, cap_style='flat'))
        lines.append(LineString([zc(.760, .418), zc(.80, .422), zc(.875, .428), zc(.90, .43)]).buffer(.0011, cap_style='flat'))
    B.skin(front.difference(unary_union([lamp.buffer(.0006), slot, strip, intake, fog, *lines])))
    for g in lines:
        B.recess(g.difference(unary_union([lamp, strip, B.arch])).intersection(W), .006)
    B.recess(slot, .030, wall=hexa('#101113'), floor=hexa('#070708'))
    B.recess(intake, .055, wall=hexa('#131416'), floor=hexa('#060607'))
    rq = Quality(.10, .02, .14, .001, 2) if lod == 0 else q
    panel(m['body'], side, strip, rq, RUBBER, 0, lift=.004, depth=.014)
    if lod == 0:
        for y in (.355, .378, .401, .424, .447):
            x1 = np.interp(y, [.34, .37, .44], [.18, .36, .50])
            rail(m['body'], side, [side.front(x, y) for x in np.linspace(.0012, x1, 9)], -.026, .0045, hexa('#1b1c1f'), 0)
    if lod < 2:
        c = np.array([-.372, .398, 1.878])  # the towing eye, on the right only
        tube(one, [c + [.024 * np.cos(t), .010 * np.sin(t), 0] for t in np.linspace(0, 2 * np.pi, 12, endpoint=False)], .0042, hexa('#9a9da1'), 3, 5, closed=True)
    # Bonnet, its vents, washers.
    B.car.skin('body', hood, hood.whole())
    if lod < 2:
        s0 = max(p[0] for p in lamp.exterior.coords)
        sh = np.linspace(s0 - .004, side.near(hood.rim[0])[0], 40)
        wide = [.0050 * .004 / np.linalg.norm(side.at((a, top))[0] - side.at((a, top - .004))[0]) for a in sh]
        shut = Polygon([(sh[0], top + .02), *zip(sh, top - np.array(wide)), (sh[-1], top + .02)])
        panel(m['body'], side, shut.intersection(W).difference(lamp), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=.0009, lip=False)
        M = Mesh()
        for P in ([(549, 291, 0), (567, 279), (583, 268, 0), (597, 265), (611, 266, 0), (601, 278), (585, 291, 0), (567, 293), (549, 291, 0)],
                  [(587, 291, 0), (605, 279), (621, 268, 0), (635, 265), (650, 266, 0), (640, 278), (624, 291, 0), (606, 293), (587, 291, 0)]):
            g = Polygon(on(hood, 'b', P, 2)).buffer(0)
            panel(M, hood, g.buffer(.0035).difference(g.buffer(-.001)), q, hexa('#26282c'), 0, lift=.0022, depth=.004)
            panel(M, hood, g, q, hexa('#08090a'), 0, lift=.0009, lip=False)
            if lod == 0:
                P = np.array([p[:2] for p in P])
                for t in (.2, .4, .6, .8):
                    a, b = P[0] + (P[6] - P[0]) * t, P[2] + (P[4] - P[2]) * t
                    rail(M, hood, on.ph.on(hood, 'b', [a, (a + b) / 2, b], side=-1), .0022, .0016, hexa('#33363a'), 0)
        other(B, M)
        p = hood.at(on.ph.on(hood, 'b', [(497, 278)], side=-1)[0])[0]
        superblob(m['body'], p, [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.010, .007, .010), BLACK, 0, n=6 if lod == 0 else 2, m=4 if lod == 0 else 1)
    # ---- fog lamps
    B.lampbox(fog, .030, far=(hexa('#8d959d'), None), wall=hexa('#8f959b'), floor=hexa('#b9bfc4'), edge=.004)
    p = side.at(on.ph.on(side, 'f', [(414.5, 574)], side=-1)[0])[0]
    if lod < 2:
        B.bowl(p[0], p[1], .021, deep=.020, back=.010, glow=False, squash=(1.3, 1))
    # ---- the shield on slot, bar and strip
    P = [(-.074, .700), (0, .7025), (.074, .700), (.0815, .690), (.074, .635), (.062, .588), (.052, .570), (.030, .562), (0, .560), (-.030, .562), (-.052, .570), (-.062, .588), (-.074, .635), (-.0815, .690)]
    zf = lambda y: float(np.interp(y, [.55, .70], [1.968, 1.945]))
    V = [np.array([x, y, zf(y)]) for x, y in P]
    c = np.array([0, .635, zf(.635)])
    n = norm(np.array([0, .15, 1.0]))
    one.add([c, *V], [n] * 15, [(0, i, i % 14 + 1) for i in range(1, 15)], hexa('#0b0c0e'), K['gloss'])
    if lod < 2:
        for i in range(14):
            a, b = V[i], V[(i + 1) % 14]
            e = norm(np.cross(b - a, n))
            e = e if e @ (a - c) > 0 else -e
            one.add([a, b, b - [0, 0, .030], a - [0, 0, .030]], [e] * 4, [(0, 1, 2), (0, 2, 3)], hexa('#0b0c0e'), K['gloss'])
        u = [V[i] * [1.02, 1, 1] + [0, 0, .001] for i in (3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13)]
        tube(one, u, .0042, CHROME, 3, 6 if lod == 0 else 4, up=(0, 0, 1))
    emblem(B, c + [0, .004, .004], 1, .040)
    B.info['plates'] = [plate_at(B, .318, 1.951, 1)]
    if lod < 2:
        slab(one, (0, .318, 1.940), (.50, .10, .020), hexa('#15161a'), 0)
    B.signal(zc(.910, .662), (.0235, .0185, .006), color='#d9dcdf', e=.9)
    return lamp


def window(B):
    """The rear window: under the edge of the roof, along the pillar, down to the edge of the gate."""
    side, W = B.side, B.W
    P = [(.561, 1.290, -1.192), (.580, 1.255, -1.220), (.598, 1.212, -1.268), (.615, 1.165, -1.326), (.628, 1.113, -1.392), (.637, 1.070, -1.453), (.638, 1.038, -1.497), (.631, 1.021, -1.520), (.6225, 1.012, -1.537)]
    edge = [side.near(p) for p in P]
    u, v = side.u, side.v
    foot = u(17)
    G = [(u(15.04), 99), (u(15.04), v(12.0)), (u(15.03), v(11.45)), *smooth([(*edge[0], 0), *edge[1:-1], (*edge[-1], 0)], .01), (foot - .012, v(9.15)), (foot, v(9.6)), (foot, 99)]
    glass = Polygon(G).buffer(0).intersection(W)
    return glass, edge


def spoiler(B, edge):
    """The high brake lamp's field and the gap before the spoiler, round its corner to the window."""
    side, W = B.side, B.W
    high = Polygon([(a, b if x > .002 else side.t[-1] + .05) for x, y in [(.0012, 1.3395), (.125, 1.3395), (.138, 1.344), (.140, 1.352), (.138, 1.360), (.125, 1.3645), (.0012, 1.3645)] for a, b in [side.back(x, y)]]).buffer(0).intersection(W)
    top = lambda x, z: side.cast((x, 4, z), (0, -1, 0))
    roof = LineString([(top(.002, -1.155)[0], 99), *[top(x, z) for x, z in smooth([(.002, -1.155), (.20, -1.150), (.36, -1.135), (.462, -1.110), (.510, -1.110)], .03)], side.near((.548, 1.325, -1.135)), side.near((.558, 1.300, -1.180)), edge[0]])
    return high, roof


def tail(B, on):
    """Lamps, tailgate with its gap, the grip over the plate, rubber strip, fog lamp. Returns what is cut out of the skin."""
    side, m, lod, q, W = B.side, B.m, B.lod, B.q, B.W
    zc, one, end = side.side, B.car.one['body'], side.s[-1] + .05
    lamp = Polygon(on(side, 'r', [(445, 338), (446, 328), (453, 324), (470, 323), (500, 325), (540, 331), (565, 334), (585, 341), (600, 352), (610, 368), (617, 388), (620, 401), (617, 407), (605, 409), (580, 409.5), (550, 405), (520, 396), (490, 380), (470, 366), (452, 350), (445, 338)], 2)).buffer(0)
    amber = on.disc(side, 'r', (526, 352), 16, 14)
    clear = on.disc(side, 'r', (564, 387), 15.5, 14)
    B.lampbox(lamp, .040, (('red', None), ('amber', amber), ('clear', clear)), far=(hexa('#7d1417'), on.disc(side, 'r', (590, 365), 22, 24)), wall=hexa('#5e1013'), floor=hexa('#4a1518'), wsurf=0, edge=.005)
    if lod < 2:
        inner = shrink(side, lamp, .008)
        rest = inner.difference(unary_union([amber, clear]))
        panel(m['body'], side, rest, B.rough, hexa('#d42a26'), 9, lift=-.028, lip=False)
        for g, c in ((amber, '#e8a052'), (clear, '#d9dcdf')):
            panel(m['body'], side, g, B.rough, hexa(c), 9, lift=-.024, lip=False)
        B.lit('brake', on.disc(side, 'r', (570, 366), 44, 34).intersection(rest).buffer(-.002), hexa('#ff1a14'), -.018)
        B.lit('blink', amber, hexa('#ff8a1a'), -.014)
        B.lit('reverse', clear, hexa('#f4f7ff'), -.014)
        B.ribs(rest, 12, -.010, .0012, hexa('#8a1518'), 0, k=8)
        for g in (amber, clear):
            panel(m['body'], side, g.buffer(.0018).difference(g.buffer(-.0012)).intersection(inner), q, hexa('#5a0d10'), 0, lift=-.0010, lip=False)
    yb = lambda y: side.back(.0012, y)[1]
    ST = [(479, 468), (480, 461), (490, 456.5), (520, 453.5), (560, 450.5), (590, 448.5), (605, 453), (625, 453.5), (660, 448), (700, 439.5), (730, 433)]
    SL = [(715, 484), (680, 490.5), (640, 497), (600, 502.5), (580, 504), (540, 502), (510, 496), (488, 485), (479, 468)]
    strip = Polygon([*on(side, 'r', ST), (end, yb(.662)), (end, yb(.558)), *on(side, 'r', SL)]).buffer(0).intersection(W)
    glass, edge = window(B)
    if lod == 2:
        B.info['plates'].append(plate_at(B, .768, -1.788, -1))
        panel(m['body'], side, strip, q, RUBBER, 0, lip=False)
        return [lamp, strip], [], NONE, glass
    half = lambda y, a, b, p=2.0: B.poly(('b', *[(max(a * abs(np.cos(t)) ** (2 / p), 0), y + b * np.sign(np.sin(t)) * abs(np.sin(t)) ** (2 / p)) for t in np.linspace(-np.pi / 2, np.pi / 2, 15)]), step=.01)
    fogl = half(.452, .056, .027)
    high, roof = spoiler(B, edge)
    # The gate's gap: across the roof before the spoiler, round its corner to the window; from the window to the lamp; under the lamp.
    up = LineString(on(side, 'r', [(541, 302.5), (552, 317), (567, 337)]))
    down = LineString(on(side, 'r', [(586, 406), (590, 425), (597, 449)]))
    bits = [g.buffer(.0021, cap_style='flat') for g in (roof, up, down)]
    seam = LineString(on(side, 'r', [(480, 467), (470, 464), (456, 463), (444, 468), (438, 472)])).buffer(.0013, cap_style='flat')
    bits.append(seam)
    shadow = strip.buffer(.0022).difference(strip)
    rec = B.poly(('b', (0, .828, 0), (.325, .828), (.345, .822), (.350, .805), (.338, .735), (.322, .706), (.295, .698), (0, .697, 0)))
    grip = B.poly(('b', (0, .8680, 0), (.20, .8655), (.31, .855), (.352, .842), (.361, .832), (.352, .8245), (.20, .8265), (0, .8280, 0)))
    rec = rec.difference(grip)
    B.recess(rec, .017, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1)
    panel(m['body'], side, grip, Quality(.05, .01, .14, .001, 3) if lod == 0 else q, PAINT, 1, lift=.022, depth=.040)
    panel(m['body'], side, strip, Quality(.10, .02, .14, .001, 2) if lod == 0 else q, RUBBER, 0, lift=.004, depth=.014)
    B.info['plates'].append(plate_at(B, .766, -1.782, -1))
    B.recess(fogl, .012, wall=PAINT, floor=hexa('#a3151a'), wsurf=1, fsurf=1)
    B.dark.append(high)
    B.recess(high, .010, wall=hexa('#3a0a0d'), floor=hexa('#8e1418'), fsurf=1)
    B.lit('brake', high, hexa('#ff1a14'), -.007)
    emblem(B, side.at(side.back(.0012, .935))[0] * [0, 1, 1] + [0, 0, -.004], -1, .046)
    letters(B.car, 'body', side, 'PEUGEOT', .520, .722, .021, side.back, color=hexa('#7b7f84'), surf=3, wide=1.35, bold=.10)
    letters(B.car, 'body', side, '206', -.492, .722, .026, side.back, color=hexa('#7b7f84'), surf=3, wide=1.45, bold=.12)
    M = Mesh()  # the towing eye's opening, on the right only
    eye = oval(side, side.back, .537, .437, .044, .016)
    panel(M, side, eye.buffer(.006), q, PAINT, 1, lift=.0016, depth=.003)
    panel(M, side, eye, q, hexa('#0a0a0b'), 0, lift=.0022, lip=False)
    other(B, M)
    for g in bits:
        B.recess(g.difference(unary_union([lamp, strip, B.arch, glass])).intersection(W), .009)
    return [lamp, strip, rec, grip.buffer(-.004), fogl, high], bits, NONE, glass


def handle(B, part, z, y, flap=FLAP, pocket=POCKET):
    """A round pocket in the door, its upper half covered by the black flap. Returns what is cut out."""
    side, m, q = B.side, B.m, B.q
    if B.lod == 2:
        panel(m['body'], side, oval(side, side.side, z, y, .058, .046, 10), q, *flap, lift=.002, lip=False)
        return None
    hole = oval(side, side.side, z, y, .0600, .0470)
    split = side.side(z, y - .004)[1]
    lid = hole.buffer(-.0010).intersection(box(-99, split, 99, 99))
    lips(m[part], side, ring(tidy(hole, q)), 1, -.0005, .014, *(flap if flap[1] else (BLACK, 0)), 1)
    panel(m[part], side, hole, Quality(.05, .02, .2, .001) if B.lod == 0 else q, *pocket, lift=-.013, lip=False)
    panel(m[part], side, lid, q, *flap, lift=.0035, depth=.012)
    return hole


def strips(B):
    """The black strips along the doors, round at their ends; the sill."""
    side, lod = B.side, B.lod
    y = lambda z: np.interp(z, [-.86, -.55, -.18, .30, .76], [.597, .587, .570, .543, .518])
    for part, a, b in (('body', -.852, -.176), ('door', -.164, .748)):
        z = np.linspace(a + (.022 if part == 'body' else 0), b - (.022 if part == 'door' else 0), 9)
        L = LineString([side.side(k, float(y(k))) for k in z])
        g = L.buffer(.0225, quad_segs=5)
        g = g.intersection(box(side.side(b, .57)[0], -99, 99, 99) if part == 'body' else box(-99, -99, side.side(a, .57)[0], 99))
        panel(B.m[part], side, g, (Quality(.14, .02, .16, .0015, 2) if lod == 0 else B.q), RUBBER, 0, lift=.010 if lod < 2 else .004, depth=.012, lip=lod < 2)


def LIPS(side):
    """Where the mesh is close because of the bumpers' lips."""
    a, b = side.side(1.50, .33), side.side(-1.50, .37)
    return unary_union([box(side.s[0] - .1, side.t[0] - .1, a[0], a[1] + .07), box(b[0], side.t[0] - .1, side.s[-1] + .1, b[1] + .09)])


def lips_of(B):
    """The lips of the two bumpers: a ledge, over it the skin stands back."""
    lod = B.lod
    if lod < 2:
        w = .006 if lod == 0 else .014
        B.crease([['f', (.06, .322), (.30, .324), (.50, .326), (.62, .326)], ['s', (1.73, .326), (1.66, .326), (1.585, .326)]], .0085, w, (.10, 0), step=.040, beside=(-.044, -.030, -.019, .018, .032, .050), pitch=.015)
        B.crease([['b', (.20, .428), (.33, .402), (.46, .382), (.58, .372)], ['s', (-1.72, .369), (-1.64, .367), (-1.545, .366)]], .0100, w, (.16, 0), step=.045, beside=(-.048, -.032, -.019, .018, .032, .050), pitch=.015)


def build(lod, V=None):
    """V: the module whose nose, tail, colours and sizes are used (the 207 is built on this car's middle)."""
    V = V or sys.modules[__name__]
    INFO, ARCH = V.INFO, V.ARCH
    B = Body(lod, V.charts(), V.WHEELS, c1=17)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .94, .56
    side, hood, m, q, W = B.side, B.hood, B.m, B.q, B.W
    zc, top, u, v = side.side, B.top_t(), side.u, side.v
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    on = Tracer(V.CAMS)
    B.arches(**ARCH)
    X, Y = np.meshgrid(side.s, side.t, indexing='ij')
    for k in ('front', 'rear'):  # the wheel openings' edges swell a little, less towards their feet
        R = [p for p in smooth(ARCH[k]['pts'], .03) if p[1] > .30]
        line = [zc(*p) for p in R]
        d, _ = distance(side, line)
        side.push(.006 * np.exp(-((d - .016) / .03) ** 2) * np.clip((side.P[..., 1] - .30) / .18, 0, 1))
    V.lips_of(B)
    # ---- the two soft ridges of the bonnet
    x, z = hood.P[..., 0], hood.P[..., 2]
    e = np.interp(z, *zip(*V.RIDGE))
    t = np.clip((1.88 - z) / .30, 0, 1) * np.clip((z - .98) / .12, 0, 1)
    hood.push(.0055 * t * (np.exp(-np.clip(e - x, 0, 9) / .085) * (x <= e) + np.exp(-((x - e) / .016) ** 2) * (x > e)))
    side.creases = getattr(side, 'creases', [])
    if lod < 2:  # (the edges beside the lips and the sills get points as close as the rows of the mesh there)
        side.dense = [(LineString([zc(-.86, .30), zc(.86, .30)]).buffer(.085), .032 if lod == 0 else .055), (V.LIPS(side), .03 if lod == 0 else .10)]
    if lod == 0:
        side.close = .0006
        for y in (.254, .278, .302, .324):  # (over the sill the light runs in straight bands)
            side.creases.append([p for z in np.arange(-.80, .81, .032) for p in [side.side(z, y)]])
        for z0, r, dy in ((1.221, .362, 1.11), (-1.221, .345, 1.03)):
            for d in (.022, .046, .072, .10):
                R = [zc(z0 + (r + d) * np.cos(a), .285 + (r + d) * dy * np.sin(a)) for a in np.linspace(.12, np.pi - .12, 21)]
                side.creases.append([p for p in R if not quiet(side, p) for _ in (0, 1)])
    if lod == 1:  # (the coarser mesh too has its points along the sill and the foot of the rear window)
        for y in (.262, .300, .378):
            side.creases.append([p for z in np.arange(-.80, .84, .055) for p in [side.side(z, y)] * 2])
        for d in (.012, .040, .085, .14):
            side.creases.append([p for c in np.arange(18.6, 24, .5) for p in [(side.u(c), side.t[7 * side.cv] - d)] * 2])
    body = B.body
    # ---- doors
    foot = [(-.205, .352), (.10, .346), (.45, .347), (.690, .354)]
    front_door = Polygon(zy(GAP_A) + zy(GUTTER) + zy(GAP_B[::-1]) + zy(foot)).buffer(0)
    rear_door = Polygon(zy(GAP_B) + zy(REAR_EDGE) + zy([(-.645, .371), (-.42, .359), (-.205, .352)])).buffer(0)
    doors = unary_union([front_door, rear_door])
    cabin = box(u(8), top, u(17), side.t[-1])
    screen = B.uv([(8.03, 14.2), (8.03, 12.5), (8.035, 11.25), (8.08, 10.98), (8.3, 10.96), (9.2, 10.97), (9.75, 10.99), (9.93, 11.10), (9.955, 12.2), (9.965, 14.2)])
    win_f = Polygon(zy([(.560, .943, 0), (.20, .944), (-.165, .946, 0), (-.196, 1.05), (-.222, 1.16), (-.246, 1.30), (-.240, 1.338), (-.198, 1.352), (-.086, 1.346), (.097, 1.313), (.25, 1.260), (.37, 1.203), (.545, 1.098), (.62, 1.045), (.690, .985), (.700, .960), (.690, .930), (.665, .905), (.640, .905), (.560, .943, 0)])).buffer(0).intersection(front_door.buffer(-.012))
    win_r = Polygon(zy([(-.335, .950, 0), (-.60, .966), (-.80, .985), (-.90, 1.005), (-.965, 1.040), (-.998, 1.10), (-1.008, 1.18), (-1.000, 1.24), (-.968, 1.290), (-.91, 1.320), (-.76, 1.344), (-.56, 1.352), (-.450, 1.352, 0), (-.405, 1.22), (-.366, 1.08), (-.335, .950, 0)])).buffer(0).intersection(rear_door.buffer(-.012))
    sail = Polygon(zy([(.560, .86, 0), (.545, .95), (.530, 1.20, 0), (.80, 1.20, 0), (.80, .86, 0), (.560, .86, 0)])).buffer(0)
    pillar = Polygon(zy([(-.150, .948, 0), (-.196, 1.10), (-.250, 1.350, 0), (-.450, 1.356, 0), (-.390, 1.15), (-.345, .953, 0), (-.150, .948, 0)])).buffer(0)
    V.nose(B, on, doors, cabin)
    tail_o, bits, hidden, back = V.tail(B, on)
    fend = Polygon([(-1, side.t[0] - 1), (zc(.70, .3)[0], side.t[0] - 1), *zy(GAP_A), (u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([doors, cabin]))
    # ---- the black strips along the roof, on from the edge of the windscreen
    P = [(.700, .984, .930), (.672, 1.026, .843), (.634, 1.131, .659), (.590, 1.247, .447), (.548, 1.329, .267), (.520, 1.363, .161), (.500, 1.383, .03), (.478, 1.398, -.20), (.462, 1.402, -.45), (.450, 1.396, -.72), (.450, 1.385, -.95), (.458, 1.374, -1.085)]
    drip = LineString(smooth([side.near(p) for p in P], .03)).buffer(.0105, cap_style='flat').intersection(body).difference(unary_union([screen, doors]))
    shell = body.difference(unary_union([front, doors, screen, back, drip, *tail_o, *bits]))
    e, b = u(17), side.t[7 * side.cv]
    B.skin(shell, open_at=lambda c: (side.at(c)[:, 0] < 2e-4) | ((c[:, 0] > e - .012) & (np.abs(c[:, 1] - b) < .005)) | ((np.abs(c[:, 0] - e) < .005) & (c[:, 1] > b - .012)))
    panel(m['body'], side, drip, q, RUBBER, 0, lift=-.002, depth=.008, lip=lod < 2)
    # What lies between the bonnet, the wing's edge and the pillar's foot belongs to the wing.
    lo, nl, hi, nh = hood.foot
    g = slice(None, None, 1 if lod == 0 else 3 if lod == 1 else 8)
    lo, nl, hi, nh = lo[g], nl[g], hi[g], nh[g]
    n = len(lo)
    over = np.array([side.near(p) for p in lo]) - [0, .0055]  # (its lower edge lies on the wing's)
    rows, light = [side.at(over) + side.normal(over) * .0003, lo + nl * .0003, hi], [side.normal(over), nl, nh]
    m['body'].add(np.concatenate(rows), norm(np.concatenate(light)), [t for k in (0, n) for i in range(k, k + n - 1) for t in ((i, i + 1, n + i + 1), (i, n + i + 1, n + i))], PAINT, 1)
    if lod < 2:
        B.weld(side, box(side.near(hood.rim[0])[0] - .01, top - .012, u(8) + .001, top + .01).difference(front_door))
        B.weld(side, box(u(8) - .001, top - .012, u(8.6), screen.bounds[1] - .004).difference(unary_union([screen, front_door, drip])))
        tube(m['body'], list(hood.rim[::4 if lod == 0 else 8]), .0021, BLACK, 0, 5)
    cowl = B.uv([(8.0, 10.6, 0), (8.12, 10.6, 0), (8.12, 14.3, 0), (8.0, 14.3, 0), (8.0, 10.6, 0)]).difference(screen.buffer(-.002))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=.0012, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], v(13.5)))[0][2]), 3)]
    B.screen(screen, .022)
    # (The printed edge of the rear window is broad beside and narrow under it.)
    c = on(side, 't', [(480, 101), (400, 104), (325, 107), (308, 113), (302, 130), (300, 180), (300, 220), (303, 237), (312, 251), (325, 257), (360, 261), (420, 265), (480, 266)])
    B.screen(back, .034, clear=Polygon([(c[0][0], side.t[-1] + .05), *c, (c[-1][0], side.t[-1] + .05)]).buffer(0).intersection(back))
    # ---- doors
    hf, hr = handle(B, 'door', -.062, .789, V.FLAP, V.POCKET), handle(B, 'body', -.890, .832, V.FLAP, V.POCKET)
    B.door('front', front_door, win_f, [front_door.difference(sail)], sail, hole=hf)
    B.door('rear', rear_door, win_r, [rear_door], hole=hr)
    if lod < 2:
        for part, d in (('door', front_door), ('body', rear_door)) if V.PILLARS else ():
            g = pillar.intersection(d.buffer(-.004)).difference(unary_union([win_f, win_r]).buffer(-.0005))
            panel(m[part], side, g, q, hexa('#17181b'), 0, lift=.0014, lip=False)
        corner = win_f.intersection(sail)
        panel(m['door'], side, corner, q, RUBBER, 0, lift=.004, depth=.012)
    B.inside_rear(-.62, -.38, .66, .80)
    if lod == 0:
        p, _, _, n = frame(side, zc(-.100, .722))
        revolve(m['door'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
    B.shelf(-.98, -1.635, .935, .974)
    B.openings(front_door, rear_door.difference(Polygon([zc(-1.221 + .400 * np.cos(t), .285 + .400 * np.sin(t)) for t in np.linspace(-.2, np.pi, 30)]).buffer(0)))
    B.linings([front_door, rear_door], [screen, back], cabin, (.99, .46), skip=box(u(14.0), v(11.0), u(17) + .02, 99).union(box(u(16.4), top - .02, u(17) + .02, 99)).union(box(u(7.3), top - .05, u(8.2), v(11.0))))
    V.strips(B)
    B.gaps([front_door, rear_door])
    if lod == 0:  # the seal along the foot of the rear window
        R = side.P[17 * side.cu, int(9.05 * side.cv)::9]
        N = side.N[17 * side.cu, int(9.05 * side.cv)::9]
        L = np.r_[R, R[-2::-1] * [-1, 1, 1]] + np.r_[N, N[-2::-1] * [-1, 1, 1]] * .0005
        tube(B.car.one['body'], list(L), .0042, BLACK, 4, 5)
    V.extras(B, on)
    B.under(**V.UNDER)
    return B.car, side


def extras(B, on, mirror=True, aerial=-1.03):
    """Filler cap, exhaust, wipers, aerial, mirrors, flaps."""
    side, lod, one, m, q = B.side, B.lod, B.car.one['body'], B.m, B.q
    zc = side.side
    if mirror:
        B.mirror((.853, .970, .535), (.100, .064, .060), turn=.18, color=BLACK, surf=0, foot=((.762, .935, .600), (.050, .024, .045)), n0=12, e=.72)
    if lod == 2:
        return
    M = Mesh()
    cap = oval(side, side.side, -1.176, .915, .046, .050)
    panel(M, side, cap.buffer(.0022).difference(cap), q, hexa('#26282b'), 0, lift=.0009, lip=False)
    p, _, _, n = frame(side, zc(-1.176, .915))
    revolve(M, p, n, [(.0085, 0), (.008, .003), (.005, .0035), (0, .002)], hexa('#1b1c1f'), 0, 10 if lod == 0 else 6)
    other(B, M)
    tube(one, [(.485, .300, -1.45), (.485, .298, -1.735)], .020, hexa('#6d7177'), 3, 10 if lod == 0 else 6)
    tube(one, [(.485, .298, -1.733), (.485, .298, -1.7365)], .0165, hexa('#09090a'), 0, 10 if lod == 0 else 6)
    if lod == 0:
        B.wipers(((.50, -.06, (.585, .992, 1.055)), (-.10, -.58, (.02, 1.003, 1.150))), (.99, 1.10), y0=1.030, rise=.020)
    at = lambda x, y, h: (lambda s: side.at(s)[0] * [np.sign(x) or 1, 1, 1] + side.normal(s)[0] * [np.sign(x) or 1, 1, 1] * h)(side.cast((abs(x), y, -4), (0, 0, 1)))
    foot, mid = at(-.002, 1.018, .012), at(-.17, 1.042, .018)
    superblob(one, foot, [(1, 0, 0), (0, .8, .6), (0, -.6, .8)], (.030, .026, .018), BLACK, 0, n=7 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)
    tube(one, [foot, at(-.08, 1.034, .020), mid, at(-.30, 1.050, .014)], [.010, .008, .006, .005], BLACK, 0, 6 if lod == 0 else 4)
    tube(one, [at(x, y, .006) for x, y in ((-.10, 1.030), (-.20, 1.040), (-.30, 1.050), (-.40, 1.062), (-.47, 1.074))], .0055, BLACK, 4, 5)
    p = side.at(side.cast((.001, 4, aerial), (0, -1, 0)))[0]
    superblob(one, p + [0, .004, .012], [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.016, .016, .040), BLACK, 0, n=7 if lod == 0 else 3, m=4 if lod == 0 else 2)
    tube(one, [p + [0, .015, .0], p + [0, .10, -.055], p + [0, .24, -.150]], [.0032, .0026, .0018], hexa('#2a2b2e'), 3, 5)
