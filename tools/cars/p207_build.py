"""The Peugeot 207i as Iran Khodro builds it: the Peugeot 206's middle (p206_build.py) with its own nose, lamps, bumpers, tail
lamps and alloy wheels, drawn after photographs of six cars (refs/p207.py).
   python export.py p207 …"""
import json
import os
import p207
import p206_build as base
from p206_build import *
from parts import deepest

CAMS = {**base.CAMS, **json.load(open(os.path.join(HERE, 'refs/p207_cams.json')))['cams']}
WHEELS = dict(front=(1.221, .292), rear=(-1.221, .292), r=.292, x=.704, w=.180)
INFO = dict(arch=.66, cowl=.985, L=3.872, W=1.655, H=1.446, front=2.012, rear=-1.838, hinge=[.79, .785], door=[-.24, .785, .35, .94])
FLAP, POCKET, PILLARS = (PAINT, 1), (PAINT, 1), False
RIDGE = [(1.0, .600), (1.3, .560), (1.6, .470), (1.85, .40)]
ARCH, UNDER = base.ARCH, base.UNDER
charts = p207.charts
AERIAL = .20  # (cars with a steel roof carry it in front)
MATT = hexa('#1b1c1f')
# Lines of the nose, measured on three photographs at once (curvefit.py).
MOUTH = [(.0, .574), (.072, .575), (.147, .583), (.218, .597), (.293, .613), (.372, .620), (.452, .617), (.522, .610), (.591, .599), (.624, .582), (.634, .560),
         (.632, .533), (.612, .492), (.557, .433), (.486, .384), (.394, .347), (.300, .324), (.150, .312), (0, .310)]
BAR_TOP = [(0, .522), (.073, .524), (.142, .533), (.223, .546), (.316, .555), (.419, .559), (.53, .565), (.600, .570), (.626, .566)]
BAR_LOW = [(0, .452), (.079, .454), (.159, .459), (.241, .465), (.326, .469), (.41, .469), (.495, .470), (.590, .486), (.626, .530)]


LIPS = base.LIPS


def wheel(lod):
    return wheels.peugeot_207_alloy(lod)


def lips_of(B):
    lod = B.lod
    if lod < 2:
        w = .006 if lod == 0 else .014
        B.crease([['f', (.06, .292), (.25, .293), (.34, .299), (.44, .310), (.53, .320), (.61, .326)], ['s', (1.78, .334), (1.67, .339), (1.588, .340)]], .0085, w, (.10, .04), step=.040, beside=(-.044, -.030, -.019, .018, .032, .050), pitch=.015)
        B.crease([['b', (.20, .410), (.33, .398), (.46, .388), (.58, .378)], ['s', (-1.72, .372), (-1.64, .368), (-1.545, .366)]], .0100, w, (.16, 0), step=.045, beside=(-.048, -.032, -.019, .018, .032, .050), pitch=.015)


def grid(M, G, color, surf, out, middle=False):
    """A sheet of points as a smooth surface, its light side towards `out`."""
    n, k = G.shape[:2]
    N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
    N = N * np.sign((N * out).sum(-1).mean())
    if middle:  # (it begins at the middle of the car)
        N[0, :, 0] = 0
    q = (np.arange(n - 1)[:, None] * k + np.arange(k - 1)).ravel()
    T = np.concatenate([np.stack([q, q + 1, q + k + 1], 1), np.stack([q, q + k + 1, q + k], 1)])
    P = G.reshape(-1, 3)
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    T = np.where((f @ np.array(out, float) > 0)[:, None], T, T[:, ::-1])
    M.add(P, norm(N).reshape(-1, 3), T, color, surf)


def headlamp(B, on):
    side, m, lod, q = B.side, B.m, B.lod, B.q
    top = B.top_t()
    low = on(side, 'd', [(238.3, 410.7, 0), (273, 415.3), (320, 417.5), (360, 415), (393, 408.3), (426.7, 395), (456.7, 380), (486.7, 358.3), (510, 336.7), (521.7, 318.3), (526, 304), (521, 296.5), (503, 295, 0)])
    up = on(side, 'd', [(354.3, 348.8, 0), (330, 359.5), (306.7, 372), (285, 385.5), (266.7, 397), (238.3, 410.7, 0)])
    lamp = Polygon([*low, (low[-1][0], top + .02), (up[0][0], top + .02), *up]).buffer(0).intersection(box(-9, -99, 99, top - .0045 if lod < 2 else top))
    lamp = max(polys(lamp), key=lambda g: g.area)
    B.lampbox(lamp, .058, far=(hexa('#a9b2bc'), None), wall=hexa('#4a4f55'), floor=hexa('#33373c'), edge=.0030, seal=hexa('#26282b'))
    if lod < 2:
        inner = shrink(side, lamp, .008)
        # The bright blade along the upper edge; under it the round projector in its frame, behind it a second reflector with the amber turn lamp.
        band = Polygon([*on(side, 'g', [(346, 508), (380, 494), (420, 476), (450, 463), (490, 447), (530, 432), (570, 421), (600, 420), (616, 412)]), (low[-3][0] + .02, top + .05), (up[0][0] - .02, top + .05), *up]).buffer(0)
        panel(m['body'], side, band.intersection(shrink(side, lamp, .0035)), q, hexa('#cdd3d9'), 3, lift=-.012, depth=.018)
        at = lambda u, v: side.at(on.ph.on(side, 'd', [(u, v)], side=-1)[0])[0]
        a, b = at(387, 380), at(449, 358)
        B.bowl(b[0], b[1], .036, deep=.030, back=.018, glow=False, color=hexa('#aab1b8'), squash=(1.0, 1.1), ring_=None)
        B.bowl(a[0], a[1], .036, deep=.022, back=.016, color=hexa('#8d949b'), ring_=None)
        n = 14 if lod == 0 else 6
        c = np.array([a[0], a[1], deepest(side, (a[0], a[1]), .036, 1, .016) - .010])
        revolve(m['body'], c, (0, 0, 1), [(.0245, 0), (.0225, .010), (.017, .017), (.009, .021), (0, .022)], hexa('#4b5661'), K['gloss'], n)
        revolve(m['body'], c, (0, 0, 1), [(.030, .0), (.0295, .006), (.0265, .007), (.0245, .001)], CHROME, 3, n)
        tip = on.disc(side, 'd', (466, 345), 7, 13, turn=.45).intersection(shrink(side, lamp, .010)).difference(band)
        B.lit('blink', tip, hexa('#ff8a1a'), -.016, dim=hexa('#a8643a'))
        px = lambda P: [(220 + u / 3.03, 280 + v / 3.03) for u, v in P]
        bezel = LineString(on(side, 'd', px([(352, 300), (368, 325), (390, 350), (422, 366), (470, 370), (525, 362), (572, 338), (597, 300), (606, 255), (600, 217)])))
        ring2 = LineString(on(side, 'd', px([(655, 318), (672, 290), (685, 250), (684, 205), (672, 180)])))
        for l, w in ((bezel, .0030), (ring2, .0022)):
            panel(m['body'], side, l.buffer(w, cap_style='round').intersection(inner).difference(band), q, CHROME, 3, lift=-.013, depth=.012)
        mark = Polygon(on(side, 'd', px([(228, 372), (250, 352), (330, 318), (352, 335), (365, 356), (330, 368), (240, 380)]))).buffer(0)
        panel(m['body'], side, mark.intersection(inner), q, hexa('#9aa3ac'), 9, lift=-.026, lip=False)
    return lamp


def mouth(B, front):
    """The wide opening: matt black insert with a bulging bar across it, a narrow slot over the bar, the grille under it."""
    side, m, q, W, lod = B.side, B.m, B.q, B.W, B.lod
    f = lambda pts, step=.02: [side.front(max(x, .0012), y) for x, y in smooth(pts, step)]
    hole = Polygon([(-.05, side.front(.0012, MOUTH[0][1])[1]), *f(MOUTH), (-.05, side.front(.0012, MOUTH[-1][1])[1])]).buffer(0)
    inside = hole.buffer(-.004)  # (measured before it is cut at the middle of the car)
    hole = hole.intersection(W)
    top, low = [p[:2] for p in BAR_TOP], [p[:2] for p in BAR_LOW]
    if lod == 2:
        panel(m['body'], side, hole, q, hexa('#131416'), 0, lip=False)
        return hole
    slot = Polygon([(-.05, side.front(.0012, .60)[1]), *f([(0, .65), (.30, .65), (.462, .65, 0), (.448, .590), (.470, .555, 0)]), *f(top[:6])[::-1], (-.05, side.front(.0012, .522)[1])]).buffer(0).intersection(inside).intersection(W)
    grille = Polygon([(-.05, side.front(.0012, .452)[1]), *f(low[:6]), *f([(.428, .468, 0), (.385, .395), (.345, .335, 0), (.30, .30), (0, .30)]), (-.05, side.front(.0012, .30)[1])]).buffer(0).intersection(inside).intersection(W)
    B.recess(slot, .045, wall=hexa('#131416'), floor=hexa('#060607'))
    B.recess(grille, .055, wall=hexa('#131416'), floor=hexa('#060607'))
    panel(m['body'], side, hole.difference(unary_union([slot, grille])), Quality(.10, .02, .14, .001, 2) if lod == 0 else q, MATT, 0, lift=-.007, depth=.014)
    lips(m['body'], side, ring(tidy(hole, q)), 1, .0, .012, hexa('#101113'), 0, 1)
    # The bar.
    n, k = (22, 9) if lod == 0 else (9, 5)
    x = np.r_[np.linspace(.0012, .56, n - 5), .58, .598, .611, .620, .626] if lod == 0 else np.r_[np.linspace(.0012, .55, n - 2), .60, .626]
    G = np.zeros((n, k, 3))
    A, C_ = np.array(smooth(BAR_TOP, .02)), np.array(smooth(BAR_LOW, .02))
    for i, u in enumerate(x):
        a, b = np.interp(u, A[:, 0], A[:, 1]), np.interp(u, C_[:, 0], C_[:, 1])
        end = np.clip((.626 - u) / .10, 0, 1) ** .6
        for j, t in enumerate(np.linspace(0, 1, k)):
            y = a + (b - a) * t
            st = side.front(u, y)
            G[i, j] = side.at(st)[0] + side.normal(st)[0] * (-.009 - .005 * end + (.005 + .009 * end + .021 * end) * np.sin(np.pi * np.clip(.10 + .90 * t, 0, 1)) ** .55)
    G[0, :, 0] = 0
    grid(m['body'], G, MATT, 0, (0, 0, 1), middle=True)
    if lod == 0:
        B.bars(grille, [[('f', u, y + .015 * (u / .35) ** 2) for u in (0, .1, .2, .3, .4, .46)] for y in (.328, .348, .368, .388, .408, .428, .447)], -.020, .0038, hexa('#1d1e21'), 0)
        B.bars(slot, [[('f', u, np.interp(u, *zip(*top)) + np.interp(u, [0, .15, .3, .46], [.026, .028, .034, .030])) for u in (0, .08, .16, .24, .32, .40, .47)]], -.016, .0034, hexa('#1d1e21'), 0)
    return hole


def badge_(B):
    """The shield in the nose: black field, chrome frame open at the top, a plain blade in it."""
    side, one, lod = B.side, B.car.one['body'], B.lod
    def on_nose(x, y, h):
        st = side.front(max(abs(x), .0012), y)
        s = np.array([np.sign(x) or 1, 1, 1])
        return side.at(st)[0] * s * ([0, 1, 1] if x == 0 else [1, 1, 1]) + side.normal(st)[0] * s * ([0, 1, 1] if x == 0 else [1, 1, 1]) * h
    half = [(0, .787), (.066, .786), (.126, .781), (.136, .773), (.135, .760), (.125, .724), (.110, .691), (.092, .669), (.067, .657), (.034, .653), (0, .652)]
    P = [*half, *[(-x, y) for x, y in half[-2:0:-1]]]
    n = len(P)
    V = [on_nose(x, y, .003) for x, y in P]
    rows = [np.array(V)] + [np.array([on_nose(x * k, .720 + (y - .720) * k, .005) for x, y in P]) for k in ((.66, .33) if lod == 0 else (.5,))] + [np.array([on_nose(0, .720, .005)])]
    pts = np.concatenate(rows)
    N = norm(np.stack([pts[:, 0] * .8, 0 * pts[:, 1] + .62, 0 * pts[:, 0] + .78], 1))
    T = []
    for r in range(len(rows) - 2):
        for i in range(n):
            a, b = r * n + i, r * n + (i + 1) % n
            T += [(a, b, b + n), (a, b + n, a + n)]
    last = (len(rows) - 2) * n
    T += [(last + i, last + (i + 1) % n, len(pts) - 1) for i in range(n)]
    T = np.array(T)
    f = np.cross(pts[T[:, 1]] - pts[T[:, 0]], pts[T[:, 2]] - pts[T[:, 0]])
    T = np.where((f @ np.array([0, .6, .8]) > 0)[:, None], T, T[:, ::-1])
    one.add(pts, N, T, hexa('#0b0c0e'), K['gloss'])
    if lod == 2:
        return
    u = [(.121, .773), (.119, .757), (.110, .727), (.097, .697), (.081, .677), (.061, .668), (.032, .665)]
    tube(one, [on_nose(x, y, .006) for x, y in [*u, (0, .664), *[(-x, y) for x, y in u[::-1]]]], .0066, CHROME, 3, 6 if lod == 0 else 4, up=(0, .6, .8), flat=.7)
    c = np.array([0, .728])
    for B_, w in (([(-.35, -.9), (-.05, -.2), (.10, .35), (.42, .95)], (.10, .20, .20, .06)), ([(-.50, .30), (-.10, .10), (.45, -.15)], (.06, .15, .08))):
        tube(one, [on_nose(x * .054, c[1] + y * .043, .009) for x, y in B_], [k * .054 for k in w], CHROME, 3, 6 if lod == 0 else 4, up=(0, .6, .8))


def nose(B, on, doors, cabin):
    side, hood, m, q, W, lod = B.side, B.hood, B.m, B.q, B.W, B.lod
    zc, low, top, one = side.side, side.t[0], B.top_t(), B.car.one['body']
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    fend = Polygon([(-1, low - 1), (zc(.70, .3)[0], low - 1), *zy(GAP_A), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([doors, cabin]))
    lamp = headlamp(B, on)
    hole = mouth(B, front)
    fog = on.disc(side, 'd', (351, 528), 32, 13.5, turn=.07)
    lines = []
    if lod < 2:
        lines.append(LineString(on(side, 'd', [(455.5, 381.5), (483.3, 403.3), (503.3, 420), (516, 435)])).buffer(.0014, cap_style='flat'))
        lines.append(LineString([zc(.760, .418), zc(.80, .422), zc(.875, .428), zc(.90, .43)]).buffer(.0011, cap_style='flat'))
    B.skin(front.difference(unary_union([lamp.buffer(.0006), hole, fog, *lines])))
    for g in lines:
        B.recess(g.difference(unary_union([lamp, B.arch])).intersection(W), .006)
    if lod < 2:
        c = np.array([-.300, .352, 1.955])  # the towing eye, on the right only
        tube(one, [c + [.024 * np.cos(t), .010 * np.sin(t), 0] for t in np.linspace(0, 2 * np.pi, 12, endpoint=False)], .0042, hexa('#3a3c40'), 3, 5, closed=True)
    # Bonnet and its gap: across the nose, then from the lamp to the windscreen; its vents, washers.
    B.car.skin('body', hood, hood.whole())
    if lod < 2:
        flat_ = [p[0] for p in lamp.exterior.coords if p[1] > top - .006]
        s0, s1, s2 = min(flat_), max(flat_), side.near(hood.rim[0])[0]
        for a, b in ((side.s[0], s0 + .003), (s1 - .004, s2)):
            sh = np.linspace(a, b, 40)
            wide = [.0052 * .004 / np.linalg.norm(side.at((k, top))[0] - side.at((k, top - .004))[0]) for k in sh]
            shut = Polygon([(sh[0], top + .02), *zip(sh, top - np.array(wide)), (sh[-1], top + .02)])
            panel(m['body'], side, shut.intersection(W).difference(lamp), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=.0009, lip=False)
        M = Mesh()
        for P in ([(401, 258, 0), (420, 249), (440, 239), (458, 233), (478, 232, 0), (491, 236), (478, 243), (455, 252), (437, 259), (420, 261), (401, 258, 0)],
                  [(439, 263, 0), (460, 253), (480, 243), (500, 236), (520, 234.5, 0), (533, 239), (520, 246), (497, 256), (478, 264), (462, 266.5), (439, 263, 0)]):
            g = Polygon(on(hood, 'd', P, 2)).buffer(0)
            panel(M, hood, g.buffer(.0035).difference(g.buffer(-.001)), q, hexa('#26282c'), 0, lift=.0022, depth=.004)
            panel(M, hood, g, q, hexa('#08090a'), 0, lift=.0009, lip=False)
            if lod == 0:
                P = np.array([p[:2] for p in P])
                for t in (.2, .4, .6, .8):
                    a, b = P[0] + (P[4] - P[0]) * t, P[9] + (P[5] - P[9]) * t
                    rail(M, hood, on.ph.on(hood, 'd', [a, (a + b) / 2, b], side=-1), .0022, .0016, hexa('#33363a'), 0)
        other(B, M)
        p = hood.at(on.ph.on(hood, 'd', [(369, 229)], side=-1)[0])[0]
        superblob(m['body'], p, [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.010, .007, .010), BLACK, 0, n=6 if lod == 0 else 2, m=4 if lod == 0 else 1)
    # ---- fog lamps: a deep oval with a painted edge, the lamp at its outer end
    if lod == 2:
        panel(m['body'], side, fog, q, hexa('#4a4f55'), 9, lip=False)
    else:
        B.recess(fog, .045, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1)
        panel(m['body'], side, fog.buffer(.011).difference(fog), Quality(.05, .012, .14, .001, 3) if lod == 0 else q, PAINT, 1, lift=.0045, depth=.006)
        p = side.at(on.ph.on(side, 'd', [(366, 529)], side=-1)[0])[0]
        c = np.array([p[0], p[1], side.at(side.front(p[0], p[1]))[0][2] - .040])
        ax = norm(np.array([.25, 0, 1.0]))
        n = 14 if lod == 0 else 6
        revolve(m['body'], c, ax, [(.031, -.004), (.030, .006), (.027, .007), (.026, .004)], hexa('#1b1c1f'), 0, n, (1, .92))
        revolve(m['body'], c, ax, [(.026, .003), (.018, .008), (0, .010)], hexa('#8b949c'), K['gloss'], n, (1, .92))
    badge_(B)
    B.info['plates'] = [plate_at(B, .311, 2.026, 1)]
    if lod < 2:
        slab(one, (0, .311, 2.012), (.50, .10, .022), hexa('#15161a'), 0)
    B.signal(zc(.910, .662), (.0170, .0150, .005), color='#d9dcdf', e=.9)
    return lamp


def tail(B, on):
    side, m, lod, q, W = B.side, B.m, B.lod, B.q, B.W
    end = side.s[-1] + .05
    L = [(491, 281.7), (492, 277.5), (495, 276.7), (503.3, 274), (520, 273.3), (540, 275), (566.7, 278.3), (596.7, 281.7), (625, 287.7), (646.7, 295), (661.7, 303.3), (670, 315), (676.7, 330), (680, 346.7), (680.5, 354), (677, 359), (670, 361.5), (653.3, 363.5), (626.7, 364), (606.7, 360.7), (580, 353.3), (553.3, 340), (526.7, 321.7), (506.7, 305), (495, 290), (491, 281.7)]
    lamp = Polygon(on(side, 'u', L, 2)).buffer(0)
    clear = Polygon(on(side, 'u', [(608, 321, 0), (620, 319), (645, 319.5), (668, 323, 0), (672, 332), (671, 340, 0), (645, 338), (624, 335), (608, 321, 0)], 2)).buffer(0)
    turn = clear.intersection(Polygon(on(side, 'u', [(600, 310), (637, 310), (642, 345), (600, 345)])).buffer(0))
    back_ = clear.difference(turn)
    B.lampbox(lamp, .040, (('red', None), ('clear', clear)), far=(hexa('#7d1417'), on.disc(side, 'u', (640, 330), 34, 26)), wall=hexa('#5e1013'), floor=hexa('#4a1518'), wsurf=0, edge=.005)
    if lod < 2:
        inner = shrink(side, lamp, .008)
        # Round the clear field a dark arch, open towards the tailgate; the stop lamp lies outside of it.
        arch = Polygon(on(side, 'u', [(672, 316, 0), (650, 309), (620, 307), (595, 309, 0), (583, 315), (587, 325), (600, 337), (625, 344), (650, 346), (675, 345, 0), (675, 338), (640, 340), (612, 333), (600, 320, 0), (615, 316), (640, 316), (672, 320, 0), (672, 316, 0)], 2)).buffer(0).difference(clear)
        rest = inner.difference(unary_union([clear, arch]))
        panel(m['body'], side, rest, B.rough, hexa('#d42a26'), 9, lift=-.028, lip=False)
        panel(m['body'], side, arch.intersection(inner), q, hexa('#4a0d11'), 0, lift=-.012, depth=.010)
        panel(m['body'], side, clear, B.rough, hexa('#d9dcdf'), 9, lift=-.024, lip=False)
        B.lit('brake', on.disc(side, 'u', (625, 326), 54, 46).intersection(rest).buffer(-.002), hexa('#ff1a14'), -.018)
        B.lit('blink', turn, hexa('#ff8a1a'), -.014, dim=hexa('#c8b09a'))
        B.lit('reverse', back_, hexa('#f4f7ff'), -.014)
        B.ribs(rest, 9, -.010, .0011, hexa('#8a1518'), 0, k=8)
        panel(m['body'], side, clear.buffer(.0018).difference(clear.buffer(-.0012)).intersection(inner), q, hexa('#5a0d10'), 0, lift=-.0010, lip=False)
    yb = lambda y: side.back(.0012, y)[1]
    # The black strip, and the red lamp in its outer end.
    field = Polygon([*on(side, 'u', [(598.5, 470, 0), (598, 463), (602, 457.5), (612, 455), (633, 453), (673, 446), (713, 436), (757, 423)]), (end, yb(.5815)), (end, yb(.4400)), *on(side, 'u', [(757, 470), (713, 485), (686, 490.5), (660, 496), (633, 498.8), (620, 498), (610, 492), (603, 481), (598.5, 470, 0)])]).buffer(0).intersection(W)
    red = Polygon(on(side, 'u', [(600, 478.5, 0), (640, 477), (665, 474), (681.5, 471, 0), (684, 480), (686, 490.5, 0), (660, 496), (633, 498.8), (620, 498), (610, 492), (600, 478.5, 0)], 2)).buffer(0).intersection(field.buffer(-.002 if lod < 2 else 0))
    strip = field.difference(red)
    glass, edge = window(B)
    if lod == 2:
        B.info['plates'].append(plate_at(B, .755, -1.788, -1))
        panel(m['body'], side, strip, q, MATT, 0, lip=False)
        panel(m['body'], side, red, q, hexa('#7d1417'), 0, lip=False)
        return [lamp, field], [], NONE, glass
    B.lampbox(red, .020, (('red', None),), wall=hexa('#5e1013'), floor=hexa('#a3201f'), wsurf=9, edge=.003)
    high, roof = spoiler(B, edge)
    up = LineString(on(side, 'u', [(588, 242.7), (605, 262), (627, 289)]))
    down = LineString([*on(side, 'u', [(649, 362, 0), (652, 380), (657.5, 401), (663.3, 408.5), (673.3, 412), (700, 408.5), (746.7, 398.3), (790, 384)], 3), (end, yb(.657))])
    seam = LineString(on(side, 'u', [(658, 405.2, 0), (640, 407), (620, 410), (580, 411.7), (546.7, 414), (536, 418), (531.7, 426, 0), (520, 422.5), (506.7, 420), (494, 426), (488, 432)]))
    bits = [roof.buffer(.0021, cap_style='flat'), up.buffer(.0021, cap_style='flat'), down.buffer(.0023, cap_style='flat'), seam.buffer(.0015, cap_style='flat')]
    rec = B.poly(('b', (0, .815, 0), (.325, .815), (.345, .809), (.350, .792), (.338, .728), (.322, .701), (.295, .693), (0, .692, 0)))
    grip = B.poly(('b', (0, .8660, 0), (.20, .8640), (.31, .855), (.352, .842), (.361, .829), (.352, .8145), (.20, .8130), (0, .8140, 0)))
    rec = rec.difference(grip)
    B.recess(rec, .017, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1)
    panel(m['body'], side, grip, Quality(.05, .01, .14, .001, 3) if lod == 0 else q, PAINT, 1, lift=.022, depth=.040)
    panel(m['body'], side, strip, Quality(.10, .02, .14, .001, 2) if lod == 0 else q, MATT, 0, lift=-.002, depth=.012)
    B.info['plates'].append(plate_at(B, .755, -1.784, -1))
    B.dark.append(high)
    B.recess(high, .010, wall=hexa('#3a0a0d'), floor=hexa('#8e1418'), fsurf=1)
    B.lit('brake', high, hexa('#ff1a14'), -.007)
    emblem(B, side.at(side.back(.0012, .935))[0] * [0, 1, 1] + [0, 0, -.004], -1, .046)
    letters(B.car, 'body', side, 'PEUGEOT', .485, .722, .021, side.back, color=hexa('#9da1a6'), surf=3, wide=1.35, bold=.14)
    letters(B.car, 'body', side, '207', -.470, .720, .026, side.back, color=hexa('#9da1a6'), surf=3, wide=1.45, bold=.15)
    letters(B.car, 'body', side, 'I', -.527, .720, .017, side.back, color=hexa('#9da1a6'), surf=3, wide=1.4, bold=.18)
    M = Mesh()  # the towing eye's lid, on the right only
    eye = oval(side, side.back, .515, .425, .026, .020, 16, 4)
    panel(M, side, eye.buffer(.0018).difference(eye), q, hexa('#17181a'), 0, lift=.0012, lip=False)
    other(B, M)
    for g in bits:
        B.recess(g.difference(unary_union([lamp, field, B.arch, glass])).intersection(W), .009)
    return [lamp, field, rec, grip.buffer(-.004), high], bits, NONE, glass


def strips(B):
    """The painted strips along the doors, broader than the 206's."""
    side, lod = B.side, B.lod
    y = lambda z: np.interp(z, [-.86, -.55, -.18, .30, .76], [.597, .587, .570, .543, .518])
    for part, a, b in (('body', -.852, -.176), ('door', -.164, .748)):
        z = np.linspace(a + (.026 if part == 'body' else 0), b - (.026 if part == 'door' else 0), 9)
        g = LineString([side.side(k, float(y(k))) for k in z]).buffer(.0265, quad_segs=5)
        g = g.intersection(box(side.side(b, .57)[0], -99, 99, 99) if part == 'body' else box(-99, -99, side.side(a, .57)[0], 99))
        panel(B.m[part], side, g, (Quality(.14, .02, .16, .0015, 3) if lod == 0 else B.q), PAINT, 1, lift=.012 if lod < 2 else .004, depth=.014, lip=lod < 2)


def extras(B, on):
    """The 206's, with larger mirrors in two colours."""
    base.extras(B, on, mirror=False, aerial=AERIAL)
    lod = B.lod
    c, size, turn = np.array([.868, .985, .520]), (.118, .076, .068), .16
    B.mirror(c, size if lod == 0 else (.112, .062, .058), turn=turn, color=BLACK, surf=0, foot=((.762, .940, .600), (.056, .026, .050)), n0=12, e=.78)
    out = norm(np.array([np.cos(turn), .02, -np.sin(turn)]))
    fwd = np.array([np.sin(turn), 0, np.cos(turn)])
    up = np.cross(fwd, out)
    up = up if up[1] > 0 else -up
    m = B.m['body'] if lod == 2 else B.m['door']
    # (the painted cap: over the upper two thirds of the shell)
    k = [dict(n=12, m=8), dict(n=5, m=3), dict(n=3, m=1)][lod]
    superblob(m, c + up * .014 + fwd * .041, [out, fwd, up], (size[0] * 1.02, size[2] * .62, size[1] * .86), PAINT, 1, e=.72, half=True, **k)


def build(lod):
    import sys as _s
    return base.build(lod, _s.modules[__name__])
