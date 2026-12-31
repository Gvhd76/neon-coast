"""Road wheels other than the Soren's: pressed steel with covers or small caps. Round the x axis, face towards +x."""
import numpy as np
from parts import *
from parts import wheel as alloy  # noqa: F401


def tyre(m, lod, r, w, rim, segs, white=None):
    T, tread = hexa('#222225'), hexa('#17171a')
    h, X = w / 2, (1, 0, 0)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, -h), (r, -h * .8), (r, h * .8), (rim, h)], T, 4, segs)
        return
    groove = []
    if lod == 0:
        for a in (-.36, 0, .36):
            groove += [(r, h * (a - .055)), (r - .006, h * (a - .045), tread), (r - .006, h * (a + .045), tread), (r, h * (a + .055), tread)]
    side = [(rim - .003, .74), (rim + .006, .86), (rim + (r - rim) * .32, .985), (rim + (r - rim) * .55, 1.0), (rim + (r - rim) * .8, .93), (r - .006, .82), (r - .0012, .72)]
    if lod == 1:
        side = [side[0], side[3], side[5]]
    P = [(a, -b * h) for a, b in side] + (groove if groove else [(r, 0)]) + [(a, b * h) for a, b in side[::-1]]
    revolve(m, (0, 0, 0), X, P, T, 4, segs)
    if white:
        a, b = white
        revolve(m, (0, 0, 0), X, [(b, h * .995), ((a + b) / 2, h * 1.02), (a, h * 1.0)], hexa('#d9d8d0'), 4, segs)
    if lod == 0:
        for k in range(36):
            a = 2 * np.pi * k / 36
            d, t = np.array([0, np.cos(a), np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
            for sd in (-1, 1):
                p = d * (r + .0004)
                V = [p + np.array([sd * h * .52, 0, 0]) - t * .002, p + np.array([sd * h * .52, 0, 0]) + t * .002, d * (r - .0045) + np.array([sd * h * .83, 0, 0]) + t * .008, d * (r - .0045) + np.array([sd * h * .83, 0, 0]) + t * .004]
                m.add(V, [d + np.array([sd * .4, 0, 0])] * 4, [(0, 1, 2), (0, 2, 3)], hexa('#08080a'), 4)


def slot(m, prof, a, r0, r1, w0, w1, color, lift=.0012, n=3):
    """A dark opening pressed into a disc: from radius r0 to r1, half widths w0, w1 there. prof: x at a radius."""
    d, t = np.array([0, np.cos(a), np.sin(a)]), np.array([0, -np.sin(a), np.cos(a)])
    V = []
    for k in np.linspace(0, 1, n + 1):
        q = r0 + (r1 - r0) * k
        w = w0 + (w1 - w0) * k
        V += [d * q + t * s * w + np.array([prof(q) + lift, 0, 0]) for s in (-1, 1)]
    e = prof(r1) + lift
    V += [d * (r1 + min(.004, w1 * .5)) + t * s * w1 * .6 + np.array([prof(r1 + .004) + lift, 0, 0]) for s in (-1, 1)]
    i = np.arange(len(V) // 2 - 1) * 2
    m.add(V, [(1, 0, 0)] * len(V), np.concatenate([np.stack([i, i + 1, i + 3], 1), np.stack([i, i + 3, i + 2], 1)]), color, 0)


def disc(lod, r, w, rim, prof, color, surf, slots=(), cap=None, white=None, lip=None):
    """prof: [(radius, x)] of the face from the rim to the middle; slots: (count, turn, r0, r1, w0, w1);
    cap: (radius, height, colour); lip: colour of the rim round it."""
    m = Mesh()
    segs = (40, 20, 10)[lod]
    X = (1, 0, 0)
    tyre(m, lod, r, w, rim, segs, white)
    P = np.array(prof, float)
    f = lambda q: float(np.interp(q, P[::-1, 0], P[::-1, 1]))
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (P[1][0], P[1][1]), (0, P[-1][1])], color, surf, segs)
        return m
    if lip is not None:
        h = w / 2 * .8
        revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h), (rim - .008, h - .002), (rim - .012, h - .012), (rim - .016, P[0][1])], lip, 9, segs)
    revolve(m, (0, 0, 0), X, [tuple(p) for p in (P if lod == 0 else P[[0, len(P) // 3, 2 * len(P) // 3, -1]])], color, surf, segs)
    for n, a0, r0, r1, w0, w1 in slots:
        if lod == 1 and max(w0, w1) < .004:
            continue
        for k in range(n):
            slot(m, f, a0 + 2 * np.pi * k / n, r0, r1, w0, w1, hexa('#0b0c0d'), n=3 if lod == 0 else 1)
    if cap:
        q, hgt, c = cap
        revolve(m, (0, 0, 0), X, [(q, f(q)), (q * .97, f(q) + hgt * .5), (q * .8, f(q) + hgt * .85), (0, f(q) + hgt)] if lod == 0 else [(q, f(q)), (0, f(q) + hgt)], c, 3, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .35), (.05, -w * .33)], DARK, 0, segs // 2)
    return m


def samand_cover(lod, r=.303, w=.19):
    """The full cover of the Samand LX: nine broad and nine narrow openings."""
    P = [(.213, .071), (.209, .077), (.200, .0775), (.186, .073), (.150, .0755), (.110, .079), (.070, .0815), (.042, .082), (.036, .0805), (.034, .0815), (0, .084)]
    c = hexa('#aeb3b8')
    return disc(lod, r, w, .206, P, c, 9, [(9, .0, .128, .186, .008, .015), (9, np.pi / 9, .085, .180, .0028, .0042)])


def paykan_steel(lod, r=.300, w=.165, white=None):
    """Pressed steel wheel of the Paykan with its small chrome cap."""
    P = [(.158, .040), (.146, .022), (.130, .014), (.114, .020), (.098, .040), (.086, .046), (.075, .045), (0, .045)]
    return disc(lod, r, w, .168, P, hexa('#8f9398'), 9, [(10, 0, .108, .128, .009, .010)], (.074, .030, CHROME), white, hexa('#a4a8ad'))


def paykan_cover(lod, r=.300, w=.165):
    """The ribbed full cover of the later Paykan."""
    P = [(.170, .058), (.166, .066), (.157, .068), (.150, .060), (.112, .070), (.078, .076), (.070, .082), (.052, .084), (.046, .079), (0, .081)]
    return disc(lod, r, w, .168, P, hexa('#a3a8ad'), 9, [(30, 0, .082, .149, .0022, .0042)])


def peugeot_cover(lod, r=.290, w=.185):
    """The cover of the Iranian 405 GLX: eight openings right at the rim and a plain, flat middle."""
    P = [(.194, .066), (.191, .075), (.184, .0775), (.176, .0745), (.152, .0755), (.131, .0785), (.126, .0815), (.085, .0835), (.030, .0845), (.026, .083), (0, .083)]
    m = disc(lod, r, w, .192, P, hexa('#b6babe'), 1, [(8, .0, .136, .177, .0135, .0185)])
    return m


def nissan_steel(lod, r=.385, w=.185):
    """The black pressed wheel of the Zamyad Z24: six studs round a hub that stands out, small openings in the disc."""
    black = hexa('#1d1e21')
    P = [(.207, .050), (.197, .022), (.183, .010), (.158, .004), (.142, .014), (.122, .032), (.106, .038), (.060, .038), (0, .038)]
    m = disc(lod, r, w, .213, P, black, 3, [(8, .2, .124, .146, .0125, .0135)], lip=black)
    if lod == 2:
        return m
    X, segs = (1, 0, 0), (24, 12)[lod]
    grey = hexa('#4a4c50')
    revolve(m, (0, 0, 0), X, [(.052, .036), (.050, .062), (.046, .068), (.036, .070), (.034, .088), (.030, .093), (0, .094)] if lod == 0 else [(.050, .036), (.040, .080), (0, .092)], grey, 3, segs)
    for k in range(6):
        a = 2 * np.pi * (k + .25) / 6
        c = np.array([.038, .080 * np.cos(a), .080 * np.sin(a)])
        revolve(m, c, X, [(.0115, -.002), (.0115, .017), (.0085, .021), (0, .0215)] if lod == 0 else [(.012, 0), (0, .020)], hexa('#6d7075'), 3, 6 if lod == 0 else 4)
    return m


def cut_disc(m, face, holes, r, center, color, surf, deep=.034, n=48):
    """A cast face (seen along the axis) with openings: `holes` are shapely polygons in its plane, face(q): x at a radius."""
    from shapely.geometry import Point
    from shapely.ops import unary_union
    from surface import fill
    g = Point(0, 0).buffer(r, quad_segs=n // 4).difference(unary_union(holes)).difference(Point(0, 0).buffer(center, quad_segs=4))
    pts = [(q * np.cos(a), q * np.sin(a)) for q in np.linspace(center, r, 6)[1:-1] for a in np.linspace(0, 2 * np.pi, n // 2, endpoint=False)]
    pts = [p for p in pts if g.buffer(-.006).contains(Point(p))]
    V, T = fill(g, pts)
    q = np.hypot(*V.T)
    X = np.array([face(k) for k in q])
    d = np.array([(face(k + 1e-3) - face(k - 1e-3)) / 2e-3 for k in q])
    N = np.stack([np.ones(len(V)), -d * V[:, 1] / np.maximum(q, 1e-6), -d * V[:, 0] / np.maximum(q, 1e-6)], 1)
    P = np.stack([X, V[:, 1], V[:, 0]], 1)
    e = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])[:, 0]
    T = np.where((e > 0)[:, None], T, T[:, ::-1])
    m.add(P, N / np.linalg.norm(N, axis=1, keepdims=True), T, color, surf)
    for h in holes:  # the walls of the openings
        c = np.array(h.exterior.coords)[:-1]
        if not h.exterior.is_ccw:
            c = c[::-1]
        x = np.array([face(k) for k in np.hypot(*c.T)])
        c2, x2 = np.roll(c, -1, 0), np.roll(x, -1)
        t = c2 - c
        nn = np.stack([-t[:, 1], t[:, 0]], 1)
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
        for a, b, xa, xb, k in zip(c, c2, x, x2, nn):
            m.add([(xa, a[1], a[0]), (xb, b[1], b[0]), (xb - deep, b[1], b[0]), (xa - deep, a[1], a[0])], [(0, k[1], k[0])] * 4, [(0, 1, 2), (0, 2, 3)] if True else [], color, surf)
    return m


def pride_alloy(lod, r=.272, w=.168):
    """The five-spoke wheel of the Pride 131 SE: broad flat spokes that widen towards the rim, four deep bolt holes, a small cap."""
    from shapely.geometry import Polygon, Point
    m, X = Mesh(), (1, 0, 0)
    segs = (40, 20, 10)[lod]
    rim, c = .172, hexa('#a9adb1')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.15, .070), (0, .066)], hexa('#85898e'), 9, segs)
        return m
    h = w / 2 * .8
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h), (rim - .007, h - .001), (rim - .010, h - .006)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .05, .09, .13, .150, .163], [.066, .066, .0655, .064, .0625, .0612]))
    holes = []
    for k in range(5):
        a = np.pi / 2 + 2 * np.pi * (k + .5) / 5
        P = [(.146, -.43), (.150, -.2), (.150, 0), (.150, .2), (.146, .43), (.115, .43), (.086, .40), (.0755, .20), (.073, 0), (.0755, -.20), (.086, -.40), (.115, -.43)]
        if lod:
            P = P[0::2]
        g = Polygon([(q * np.cos(a + t), q * np.sin(a + t)) for q, t in P])
        holes.append(g.buffer(-.004).buffer(.004, quad_segs=2) if lod == 0 else g)
    bolts = [Point(.050 * np.cos(t), .050 * np.sin(t)).buffer(.0105, quad_segs=3) for t in np.pi / 4 + np.arange(4) * np.pi / 2] if lod == 0 else []
    cut_disc(m, face, holes + bolts, .163, .027, c, 9, n=48 if lod == 0 else 20)
    revolve(m, (0, 0, 0), X, [(.031, .064), (.029, .068), (.026, .0685), (.024, .0665), (0, .0675)] if lod == 0 else [(.031, .066), (0, .068)], hexa('#c3c6c9'), 3, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .010, .058), (rim - .016, .020), (rim - .014, -w * .35)], hexa('#5d6166'), 9, segs)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(.115, .010), (.115, .020), (.06, .020), (.05, .034), (0, .034)], hexa('#5f6368'), 9, segs // 2)
    return m


def pride_cover(lod, r=.272, w=.165):
    """The flat cover of the Pride hatchback: seven pairs of openings close to the rim."""
    P = [(.170, .060), (.168, .067), (.162, .0695), (.154, .0670), (.120, .0690), (.112, .0725), (.080, .0735), (.040, .074), (.037, .0725), (0, .073)]
    a = np.pi / 7
    return disc(lod, r, w, .169, P, hexa('#b4b8bb'), 1, [(7, .3 + a * k, .124, .153, .0085, .0125) for k in (-.40, .40)])


def peugeot_207_alloy(lod, r=.292, w=.180):
    """The 14-inch alloy of the Peugeot 207i: five flat spokes that widen towards the rim, wide openings between them, four bolts, a small cap."""
    from shapely.geometry import Polygon, Point
    m, X = Mesh(), (1, 0, 0)
    segs = (40, 16, 10)[lod]
    rim, c = .187, hexa('#b2b5b8')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.160, .070), (0, .064)], hexa('#85898e'), 9, segs)
        return m
    h = w / 2 * .8
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .007, h + .001), (rim - .011, h - .008)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .045, .08, .12, .150, .174], [.0600, .0600, .0625, .0655, .0660, .0640]))
    holes = []
    for k in range(5):
        a = np.pi / 2 + 2 * np.pi * (k + .5) / 5
        # (between two spokes: a broad arc at the rim, narrowing to a round end by the hub)
        P = [(.156, -.40), (.162, -.32), (.1635, -.16), (.1635, 0), (.1635, .16), (.162, .32), (.156, .40), (.135, .385), (.110, .33), (.092, .22), (.086, 0), (.092, -.22), (.110, -.33), (.135, -.385)]
        if lod:
            P = [P[i] for i in (0, 3, 6, 8, 10, 12)]
        g = Polygon([(q * np.cos(a + t), q * np.sin(a + t)) for q, t in P])
        holes.append(g.buffer(-.005).buffer(.005, quad_segs=2) if lod == 0 else g)
    bolts = [Point(.054 * np.cos(t), .054 * np.sin(t)).buffer(.0115, quad_segs=2) for t in np.pi / 4 + np.arange(4) * np.pi / 2] if lod == 0 else []
    cut_disc(m, face, holes + bolts, .174, .026, c, 9, n=40 if lod == 0 else 12)
    for b in bolts:
        z, y = b.centroid.coords[0]
        revolve(m, (0, y, z), X, [(.0080, .036), (.0074, .050), (0, .052)], hexa('#6f7277'), 3, 6)
    revolve(m, (0, 0, 0), X, [(.028, .058), (.026, .0625), (.023, .0632), (.021, .0615), (0, .0622)] if lod == 0 else [(.028, .058), (0, .0625)], hexa('#b9bcbf'), 3, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .010, .056), (rim - .016, .018), (rim - .014, -w * .35)], hexa('#5d6166'), 9, segs)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(.122, .008), (.122, .018), (.06, .018), (.05, .034), (0, .034)], hexa('#5f6368'), 9, segs // 2)
    return m


def peugeot_206_cover(lod, r=.285, w=.172):
    """The cover of the Peugeot 206: a dished face with eight rounded openings close to the rim, four wheel bolts and a flat cap."""
    from shapely.geometry import Polygon, Point
    m, X = Mesh(), (1, 0, 0)
    segs = (40, 16, 10)[lod]
    rim, c = .182, hexa('#bfc2c5')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.155, .070), (0, .064)], hexa('#85898e'), 9, segs)
        return m
    h = w / 2 * .8
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .008, h + .001), (rim - .012, h - .004)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .035, .07, .10, .125, .150, .172], [.058, .058, .0615, .0665, .0690, .0685, .0650]))
    holes = []
    for k in range(8):
        a = 2 * np.pi * (k + .5) / 8
        # (wide towards the rim, narrower inside)
        g = []
        for b in np.linspace(0, 2 * np.pi, 14 if lod == 0 else 6, endpoint=False):
            u, v = np.sign(np.cos(b)) * abs(np.cos(b)) ** .8, np.sign(np.sin(b)) * abs(np.sin(b)) ** .8
            q, t = .1405 + .0255 * u, v * (.0325 + .004 * u) / .1405
            g.append((q * np.cos(a + t), q * np.sin(a + t)))
        holes.append(Polygon(g))
    bolts = [Point(.054 * np.cos(t), .054 * np.sin(t)).buffer(.0115, quad_segs=2) for t in np.pi / 4 + np.arange(4) * np.pi / 2] if lod == 0 else []
    cut_disc(m, face, holes + bolts, .172, .022, c, 1, n=40 if lod == 0 else 12)
    for b in bolts:
        z, y = b.centroid.coords[0]
        revolve(m, (0, y, z), X, [(.0075, .036), (.0070, .052), (0, .054)], hexa('#8d9094'), 3, 6)
    revolve(m, (0, 0, 0), X, [(.024, .056), (.022, .0605), (0, .0615)], hexa('#b3b6b9'), 9, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .010, .058), (rim - .016, .020), (rim - .014, -w * .35)], hexa('#4c4f54'), 9, segs)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(.120, .010), (.120, .022), (.06, .022), (.05, .036), (0, .036)], hexa('#55595e'), 9, segs // 2)
    return m


def pars_cover(lod, r=.290, w=.185):
    """The cover of the Peugeot Pars: seven wide openings under the rim, flat spokes between them and a ringed middle."""
    from shapely.geometry import Polygon
    m, X = Mesh(), (1, 0, 0)
    segs = (38, 16, 10)[lod]
    rim, c = .194, hexa('#c3c5c6')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.165, .075), (0, .070)], hexa('#8b8f93'), 9, segs)
        return m
    h = w / 2 * .8
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .009, h + .001), (rim - .013, h - .002)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .068, .072, .10, .135, .165, .184], [.069, .069, .0725, .0755, .0775, .0765, .0735]))
    holes = []
    for k in range(7):
        a = 2 * np.pi * (k + .25) / 7
        g = [(q * np.cos(a + u / q), q * np.sin(a + u / q)) for q, u in ((.105, -.022), (.111, -.030), (.146, -.043), (.1755, -.053), (.1795, -.048), (.180, 0), (.1795, .048), (.1755, .053), (.146, .043), (.111, .030), (.105, .022))]
        if lod:
            g = [g[k] for k in (0, 1, 3, 5, 7, 9, 10)]
        holes.append(Polygon(g).buffer(0))
    cut_disc(m, face, holes, .184, .020, c, 1, deep=.026, n=32 if lod == 0 else 14)
    revolve(m, (0, 0, 0), X, [(.070, .0735), (.0675, .0705), (.064, .0735), (.060, .0765), (.040, .0785), (.0385, .0772), (.036, .0790), (0, .0795)] if lod == 0 else [(.070, .073), (.060, .0765), (0, .079)], c, 1, segs)
    if lod == 0:
        revolve(m, (0, 0, 0), X, [(.0705, .0739), (.0685, .0716), (.0665, .0722)], hexa('#5a5d61'), 0, segs)
    revolve(m, (0, 0, 0), X, [(rim - .010, .062), (rim - .016, .020), (rim - .014, -w * .35)], hexa('#2a2c2f'), 9, segs)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(.125, .010), (.125, .022), (.06, .022), (.05, .036), (0, .036)], hexa('#2b2d30'), 9, segs // 2)
    return m


def dena_alloy(lod, r=.303, w=.19):
    """The 15-inch alloy of the Dena Plus: four single flat spokes and, on the diagonals, four pairs that meet at the wheel bolts."""
    from shapely.geometry import Polygon, Point
    from shapely.affinity import rotate
    from shapely.ops import unary_union
    m, X = Mesh(), (1, 0, 0)
    segs = (38, 16, 10)[lod]
    rim, c = .207, hexa('#c6c9cc')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.175, .070), (0, .064)], hexa('#85898e'), 9, segs)
        return m
    h = w / 2 * .8
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .007, h + .001), (rim - .011, h - .008)], hexa('#c8cacc'), 3, segs)
    face = lambda q: float(np.interp(q, [0, .045, .08, .12, .165, .194], [.0590, .0590, .0615, .0650, .0665, .0640]))
    spoke = lambda x0, w0, x1, w1: Polygon([(.05, x0 - w0 / 2), (.05, x0 + w0 / 2), (.215, x1 + w1 / 2), (.215, x1 - w1 / 2)])
    pair = unary_union([spoke(.0125, .024, .0315, .026), spoke(-.0125, .024, -.0315, .026), Point(.070, 0).buffer(.022, quad_segs=3)])
    arms = unary_union([rotate(spoke(0, .027, 0, .031), a, origin=(0, 0)) for a in (0, 90, 180, 270)] + [rotate(pair, a, origin=(0, 0)) for a in (45, 135, 225, 315)])
    ring = Point(0, 0).buffer(.1915, quad_segs=9 if lod == 0 else 4).difference(Point(0, 0).buffer(.083, quad_segs=5 if lod == 0 else 2)).difference(arms)
    holes = [g.buffer(-.004).buffer(.004, quad_segs=2).simplify(.0006) if lod == 0 else g.simplify(.004) for g in ring.geoms if g.area > 2e-4]
    bolts = [Point(.054 * np.cos(t), .054 * np.sin(t)).buffer(.0115, quad_segs=2) for t in np.pi / 4 + np.arange(4) * np.pi / 2] if lod == 0 else []
    cut_disc(m, face, holes + bolts, .197, .026, c, 9, n=36 if lod == 0 else 12)
    for b in bolts:
        z, y = b.centroid.coords[0]
        revolve(m, (0, y, z), X, [(.0080, .034), (.0074, .049), (0, .051)], hexa('#6f7277'), 3, 6)
    revolve(m, (0, 0, 0), X, [(.028, .057), (.026, .0615), (.023, .0622), (.021, .0605), (0, .0612)] if lod == 0 else [(.028, .057), (0, .0615)], hexa('#c3c6c8'), 3, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .010, .056), (rim - .016, .018), (rim - .014, -w * .35)], hexa('#3c3f43'), 9, segs)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(.130, .006), (.130, .016), (.06, .016), (.05, .032), (0, .032)], hexa('#45484c'), 9, segs // 2)
    return m


def renault_steel(lod, r=.272, w=.145):
    """The pressed 13-inch wheel of the Renault 5: eight oblong openings in a step of the disc, three studs round a dark cap."""
    from shapely.geometry import Polygon
    c, X = hexa('#b4b6b6'), (1, 0, 0)
    rim, segs = .180, (40, 16, 10)[lod]
    m = Mesh()
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.15, .035), (0, .055)], hexa('#8b8e90'), 9, segs)
        return m
    h = w / 2 * .8
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .007, h), (rim - .011, h - .008), (rim - .015, .032), (.156, .028)] if lod == 0 else [(rim + .001, h - .006), (rim - .007, h), (.156, .028)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .045, .070, .090, .108, .132, .146, .158], [.044, .044, .040, .030, .040, .045, .040, .028]))
    holes = []
    for k in range(8):
        a = 2 * np.pi * (k + .5) / 8
        P = [(.111, -.0235), (.111, .0235), (.138, .0265), (.138, -.0265)]
        g = Polygon([(q * np.cos(a) - t * np.sin(a), q * np.sin(a) + t * np.cos(a)) for q, t in P])
        holes.append(g.buffer(-.003).buffer(.003, quad_segs=2) if lod == 0 else g)
    cut_disc(m, face, holes, .158, .030, c, 9, deep=.014, n=56 if lod == 0 else 20)
    revolve(m, (0, 0, 0), X, [(.034, .042), (.033, .052), (.029, .055), (.024, .0545), (0, .0555)] if lod == 0 else [(.034, .042), (0, .055)], hexa('#1a1b1d'), 3, segs // 2)
    for k in range(3):
        a = 2 * np.pi * (k + .25) / 3
        revolve(m, np.array([.038, .058 * np.cos(a), .058 * np.sin(a)]), X, [(.0105, -.002), (.0105, .010), (.0075, .014), (0, .0145)] if lod == 0 else [(.011, 0), (0, .013)], hexa('#8d9194'), 3, 6 if lod == 0 else 4)
    revolve(m, (0, 0, 0), X, [(.158, .026), (.050, .010), (0, .010)], hexa('#0f1011'), 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    return m


def patrol_steel(lod, r=.372, w=.200, hub=True):
    """The white steel wheel of the Nissan Patrol 160: eight openings in the disc, six nuts round a hub that stands out."""
    from shapely.geometry import Polygon
    c, X = hexa('#c3c5c3'), (1, 0, 0)
    rim, segs = .212, (40, 16, 10)[lod]
    m = Mesh()
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.17, .030), (0, .055)], hexa('#8f9190'), 9, segs)
        return m
    h = w / 2 * .86
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .008, h), (rim - .013, h - .009), (rim - .017, .036), (.186, .024), (.176, .020)] if lod == 0 else [(rim + .001, h - .006), (rim - .008, h), (.176, .020)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .085, .100, .125, .150, .167, .182], [.036, .036, .040, .046, .044, .034, .018]))
    holes = []
    for k in range(8):
        a = 2 * np.pi * (k + .5) / 8
        P = [(.110, -.012), (.110, .012), (.160, .027), (.160, -.027)]
        g = Polygon([(q * np.cos(a) - t * np.sin(a), q * np.sin(a) + t * np.cos(a)) for q, t in P])
        holes.append(g.buffer(-.006).buffer(.006, quad_segs=2) if lod == 0 else g)
    cut_disc(m, face, holes, .180, .050, c, 9, deep=.016, n=56 if lod == 0 else 20)
    if hub:
        dark = hexa('#2b2d30')
        revolve(m, (0, 0, 0), X, [(.052, .030), (.052, .066), (.048, .070), (.040, .071), (.039, .092), (.034, .098), (0, .0985)] if lod == 0 else [(.052, .034), (.042, .085), (0, .098)], dark, 3, segs // 2)
    else:
        revolve(m, (0, 0, 0), X, [(.052, .034), (.050, .010), (0, .008)], hexa('#15161a'), 0, segs // 2)
    for k in range(6):
        a = 2 * np.pi * (k + .25) / 6
        revolve(m, np.array([.034, .073 * np.cos(a), .073 * np.sin(a)]), X, [(.0115, -.002), (.0115, .014), (.0085, .018), (0, .0185)] if lod == 0 else [(.012, 0), (0, .017)], hexa('#85888b'), 3, 6 if lod == 0 else 4)
    revolve(m, (0, 0, 0), X, [(.180, .012), (.050, .004), (0, .004)], hexa('#0f1011'), 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    return m


def hilux_steel(lod, r=.360, w=.205):
    """The silver steel wheel of the Toyota Hilux DX: six rounded openings between broad spokes, a black cap over the hub."""
    from shapely.geometry import Polygon
    c, X = hexa('#b4b7bb'), (1, 0, 0)
    rim, segs = .206, (40, 16, 10)[lod]
    m = Mesh()
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.17, .030), (0, .055)], hexa('#85888c'), 9, segs)
        return m
    h = w / 2 * .86
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .008, h), (rim - .012, h - .008), (rim - .015, .050), (.186, .036), (.178, .030)] if lod == 0 else [(rim + .001, h - .006), (rim - .008, h), (.178, .030)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .062, .080, .100, .130, .158, .180], [.034, .034, .050, .058, .056, .046, .028]))
    holes = []
    for k in range(6):
        a = 2 * np.pi * (k + .5) / 6
        P = [(.106, -.020), (.106, .020), (.158, .036), (.158, -.036)]
        g = Polygon([(q * np.cos(a) - t * np.sin(a), q * np.sin(a) + t * np.cos(a)) for q, t in P])
        holes.append(g.buffer(-.014).buffer(.014, quad_segs=3) if lod == 0 else g)
    cut_disc(m, face, holes, .182, .050, c, 9, deep=.018, n=60 if lod == 0 else 24)
    dark = hexa('#17181a')
    revolve(m, (0, 0, 0), X, [(.052, .028), (.052, .058), (.047, .063), (.036, .066), (.030, .072), (0, .074)] if lod == 0 else [(.052, .030), (.044, .062), (0, .074)], dark, 3, segs // 2)
    for k in range(6):
        a = 2 * np.pi * k / 6
        revolve(m, np.array([.036, .070 * np.cos(a), .070 * np.sin(a)]), X, [(.0115, -.002), (.0115, .016), (.0085, .020), (0, .0205)] if lod == 0 else [(.012, 0), (0, .019)], hexa('#8b8e92'), 3, 6 if lod == 0 else 4)
    revolve(m, (0, 0, 0), X, [(.182, .016), (.050, .006), (0, .006)], hexa('#0d0e0f'), 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    return m


def sprinter_steel(lod, r=.345, w=.215):
    """The silver steel wheel of the Mercedes Sprinter: a ring of sixteen round holes, a dark cap with six dents over the nuts."""
    from shapely.geometry import Point
    c, X = hexa('#b3b5b4'), (1, 0, 0)
    rim, segs = .216, (40, 16, 10)[lod]
    m = Mesh()
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.17, .030), (0, .055)], hexa('#7f8283'), 9, segs)
        return m
    h = w / 2 * .86
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .008, h), (rim - .012, h - .008), (rim - .016, .052), (.190, .044), (.184, .044)] if lod == 0 else [(rim + .001, h - .006), (rim - .008, h), (.184, .044)], c, 9, segs)
    face = lambda q: float(np.interp(q, [0, .100, .118, .134, .150, .168, .186], [.040, .040, .060, .066, .064, .056, .042]))
    n, d = (16, .0135) if lod == 0 else (8, .017)
    holes = [Point(.156 * np.cos(a), .156 * np.sin(a)).buffer(d, quad_segs=2 if lod == 0 else 1) for a in 2 * np.pi * (np.arange(n) + .5) / n]
    cut_disc(m, face, holes, .186, .100, c, 9, deep=.016, n=64 if lod == 0 else 24)
    dark = hexa('#55585b')
    revolve(m, (0, 0, 0), X, [(.106, .036), (.105, .052), (.050, .060), (.043, .069), (0, .072)] if lod == 0 else [(.106, .040), (.100, .054), (0, .070)], dark, 9, segs * 3 // 5)
    if lod == 0:
        for k in range(6):
            a = 2 * np.pi * k / 6
            revolve(m, np.array([.0545, .078 * np.cos(a), .078 * np.sin(a)]), X, [(.0125, .003), (.0095, .0045), (0, .001)], hexa('#2c2e30'), 4, 6)
    revolve(m, (0, 0, 0), X, [(.186, .026), (.050, .010), (0, .010)], hexa('#0d0e0f'), 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    return m


def hyundai_alloy(lod, r=.316, w=.205):
    """The 16-inch alloy of the Hyundai Coupe: five broad, slightly swept spokes, five nuts deep in their roots, a dark ringed cap."""
    from shapely.geometry import Polygon, Point
    from shapely.affinity import rotate
    from shapely.ops import unary_union
    m, X = Mesh(), (1, 0, 0)
    segs = (38, 16, 10)[lod]
    rim, c = .217, hexa('#c3c6c9')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.18, .066), (0, .058)], hexa('#7d8186'), 9, segs)
        return m
    h = w / 2 * .8
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .006), (rim - .002, h + .001), (rim - .008, h + .001), (rim - .012, h - .008)], hexa('#c8cacc'), 3, segs)
    face = lambda q: float(np.interp(q, [0, .035, .060, .095, .14, .18, .205], [.0500, .0500, .0540, .0610, .0680, .0700, .0680]))
    # One spoke, its middle line swinging a little: (radius, angle of the middle line, half width)
    S = [(.060, .00, .034), (.085, .02, .0285), (.115, .05, .0275), (.150, .09, .0310), (.180, .125, .0365), (.232, .19, .0450)]
    a = [(q * np.cos(t) - s * np.sin(t), q * np.sin(t) + s * np.cos(t)) for sg, L in ((1, S), (-1, S[::-1])) for q, t, s_ in L for s in [sg * s_]]
    arms = unary_union([rotate(Polygon(a).buffer(0), 90 + 72 * k, origin=(0, 0)) for k in range(5)])
    ring = Point(0, 0).buffer(.2015, quad_segs=9 if lod == 0 else 4).difference(Point(0, 0).buffer(.070, quad_segs=5 if lod == 0 else 2)).difference(arms)
    holes = [g.buffer(-.009).buffer(.009, quad_segs=3).simplify(.0006) if lod == 0 else g.simplify(.004) for g in ring.geoms if g.area > 2e-4]
    at = np.pi / 2 + np.arange(5) * 2 * np.pi / 5
    bolts = [Point(.0572 * np.cos(t), .0572 * np.sin(t)).buffer(.0125, quad_segs=2) for t in at] if lod == 0 else []
    cut_disc(m, face, holes + bolts, .207, .030, c, 9, n=40 if lod == 0 else 14)
    for b in bolts:
        z, y = b.centroid.coords[0]
        revolve(m, (0, y, z), X, [(.0085, .022), (.0078, .040), (0, .042)], hexa('#5c5f64'), 3, 6)
    revolve(m, (0, 0, 0), X, [(.033, .049), (.031, .0545), (.027, .0552), (.025, .0530), (0, .0540)] if lod == 0 else [(.033, .049), (0, .0540)], hexa('#54585d'), 9, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .011, .058), (rim - .016, .018), (rim - .014, -w * .35)], hexa('#3c3f43'), 9, segs)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(.138, .004), (.138, .014), (.07, .014), (.055, .030), (0, .030)], hexa('#45484c'), 9, segs // 2)
    return m


def magnum_steel(lod, r=.328, w=.205):
    """The styled steel wheel of the Mustangs of 1969-70: a deep chromed rim, five spokes that widen outwards, black between them."""
    from shapely.geometry import Polygon, Point
    from shapely.affinity import rotate
    from shapely.ops import unary_union
    m, X = Mesh(), (1, 0, 0)
    segs = (40, 16, 10)[lod]
    rim, c = .197, hexa('#c9cdd1')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.165, .035), (0, .050)], hexa('#74787d'), 9, segs)
        return m
    h = w / 2 * .88
    revolve(m, (0, 0, 0), X, [(rim + .002, h - .010), (rim + .001, h + .001), (rim - .006, h + .002), (rim - .011, h - .004), (rim - .014, h - .016), (rim - .021, .052), (rim - .024, .034), (rim - .034, .024)] if lod == 0 else [(rim + .001, h - .006), (rim - .006, h), (rim - .024, .034), (rim - .034, .024)], c, 3, segs)
    face = lambda q: float(np.interp(q, [0, .040, .062, .085, .110, .140, .165, .176], [.050, .050, .049, .046, .042, .034, .026, .023]))
    arm = Polygon([(.050, -.0165), (.090, -.0150), (.130, -.0175), (.156, -.0235), (.182, -.034), (.182, .034), (.156, .0235), (.130, .0175), (.090, .0150), (.050, .0165)])
    arms = unary_union([rotate(arm, 90 + 72 * k, origin=(0, 0)) for k in range(5)])
    ring = Point(0, 0).buffer(.161, quad_segs=9 if lod == 0 else 4).difference(Point(0, 0).buffer(.066, quad_segs=6 if lod == 0 else 2)).difference(arms)
    holes = [g.buffer(-.006).buffer(.006, quad_segs=3).simplify(.0006) if lod == 0 else g.simplify(.004) for g in ring.geoms if g.area > 2e-4]
    cut_disc(m, face, holes, .176, .036, c, 3, n=44 if lod == 0 else 16)
    at = np.pi / 2 + np.arange(5) * 2 * np.pi / 5
    if lod == 0:
        for t in at:  # the black field sunk in every spoke, and a nut in each corner between them
            d, s = np.array([0, np.sin(t), np.cos(t)]), np.array([0, np.cos(t), -np.sin(t)])
            q = np.linspace(.082, .154, 5)
            b = np.interp(q, [.082, .130, .154], [.0055, .0075, .0110])
            V = [d * a + s * k * e + [face(a) + .0007, 0, 0] for a, e in zip(q, b) for k in (-1, 1)]
            m.add(V, [X] * len(V), [f for i in range(4) for f in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], hexa('#101113'), 0)
            u = t + np.pi / 5
            revolve(m, np.array([0, .0545 * np.sin(u), .0545 * np.cos(u)]), X, [(.0088, .044), (.0088, .062), (.0060, .067), (0, .068)], CHROME, 3, 6)
    revolve(m, (0, 0, 0), X, [(.036, .044), (.035, .066), (.031, .071), (.026, .070), (.024, .068)] if lod == 0 else [(.036, .044), (.031, .070)], c, 3, segs // 2)
    revolve(m, (0, 0, 0), X, [(.0305, .0695), (0, .0705)], hexa('#17181b'), 3, segs // 2)
    revolve(m, (0, 0, 0), X, [(.170, .012), (.060, .012), (0, .020)], hexa('#0f1011'), 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(rim - .01, -w * .30), (.05, -w * .28)], DARK, 0, segs // 2)
    return m


def carrera_alloy(lod, r=.325, w=.235):
    """The 19-inch wheel of the Carrera S: five spokes, each forked where it meets the rim, a three-cornered hole in every root and
    a deep nut between them; the hub lies well behind the rim."""
    from shapely.geometry import Polygon, Point
    from shapely.affinity import rotate
    from shapely.ops import unary_union
    m, X = Mesh(), (1, 0, 0)
    segs = (38, 18, 10)[lod]
    rim, c = .2525, hexa('#d3d6d8')
    tyre(m, lod, r, w, rim, segs)
    if lod == 2:
        revolve(m, (0, 0, 0), X, [(rim, w / 2), (.215, .072), (0, .050)], hexa('#74787d'), 9, segs)
        return m
    h = w / 2 * .86
    revolve(m, (0, 0, 0), X, [(rim + .001, h - .008), (rim - .001, h + .001), (rim - .010, h - .001), (rim - .016, h - .020), (rim - .024, h - .036), (rim - .026, -w * .10)] if lod == 0 else [(rim + .001, h - .006), (rim - .008, h), (rim - .026, -w * .10)], hexa('#aeb1b5'), 9, segs)
    face = lambda q: float(np.interp(q, [0, .055, .080, .105, .140, .180, .215, .238], [.0560, .0560, .0585, .0660, .0790, .0895, .0955, .0975]))
    S = [(.066, .046), (.095, .0400), (.125, .0355), (.155, .0355), (.185, .0390), (.215, .0450), (.246, .0540)]
    arm = Polygon([(q, -s) for q, s in S] + [(q, s) for q, s in S[::-1]])
    fork = Polygon([(.190, -.0155), (.184, -.0100), (.184, .0100), (.190, .0155), (.215, .0205), (.260, .0270), (.260, -.0270), (.215, -.0205)])
    arm = arm.difference(fork)
    arms = unary_union([Point(0, 0).buffer(.083, quad_segs=6)] + [rotate(arm, 90 + 72 * k, origin=(0, 0)) for k in range(5)])
    if lod == 0:
        arms = arms.buffer(.007).buffer(-.007).buffer(-.002).buffer(.002)
    ring = Point(0, 0).buffer(.2385, quad_segs=12 if lod == 0 else 5).difference(arms)
    holes = [g.simplify(.0013 if lod == 0 else .0065) for g in getattr(ring, 'geoms', [ring]) if g.area > 1e-4]
    tri = Polygon([(.080, 0), (.086, -.0090), (.114, -.0195), (.123, -.0170), (.126, 0), (.123, .0170), (.114, .0195), (.086, .0090)])
    tri = tri.buffer(-.004).buffer(.004, quad_segs=1) if lod == 0 else Polygon([(.082, 0), (.114, -.0195), (.126, 0), (.114, .0195)])
    holes += [rotate(tri, 90 + 72 * k, origin=(0, 0)) for k in range(5)]
    at = np.pi / 2 + np.pi / 5 + np.arange(5) * 2 * np.pi / 5
    bolts = [Point(.064 * np.cos(t), .064 * np.sin(t)).buffer(.0135, quad_segs=2) for t in at] if lod == 0 else []
    cut_disc(m, face, holes + bolts, .2455, .026, c, 9, deep=.040, n=42 if lod == 0 else 15)
    for b in bolts:
        z, y = b.centroid.coords[0]
        revolve(m, (0, y, z), X, [(.0145, .020), (.0095, .021), (.0085, .040), (0, .042)], hexa('#8f9398'), 3, 6)
    revolve(m, (0, 0, 0), X, [(.030, .054), (.0285, .0590), (0, .0610)] if lod == 0 else [(.030, .055), (0, .0610)], hexa('#8d9196'), 9, segs // 2)
    if lod == 0:
        revolve(m, (0, 0, 0), X, [(.021, .0612), (0, .0626)], hexa('#8a8d92'), 9, 14)
    revolve(m, (0, 0, 0), X, [(rim - .02, -w * .12), (.165, -w * .12)], DARK, 0, segs // 2)
    revolve(m, (0, 0, 0), X, [(.168, .004), (.168, .016), (.088, .016), (.080, .030), (0, .030)], hexa('#5b5e62'), 9, segs // 2)  # the brake disc
    return m
