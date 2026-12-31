"""The Renault 5 TL with three doors as Pars Khodro built it: skin, lamps, windows and bumpers after five photographs of four
cars (refs/renault5.py).
   python export.py renault5 …"""
import json
import os
import renault5
import wheels
from kit import *
from p206_build import Tracer, other, oval
from pride131_build import cut, part_of
from surface import quiet

CAMS = json.load(open(os.path.join(HERE, 'refs/renault5_cams.json')))['cams']
WHEELS = dict(front=(1.2095, .270), rear=(-1.2095, .270), r=.270, x=.628, w=.145)
INFO = dict(arch=.60, cowl=.80, L=3.521, W=1.525, H=1.40, front=1.715, rear=-1.802, hinge=[.74, .735], door=[-.47, .735, .375, .915])
GREY = hexa('#4a4b4b')  # the plastic of the bumpers
TRIM = hexa('#111214')
GAP_A = [(.690, .372), (.715, .400), (.730, .485), (.735, .60), (.732, .70), (.720, .765), (.692, .820), (.655, .862), (.600, .900)]
GUTTER = [(.600, .900), (.556, .928), (.470, 1.005), (.360, 1.116), (.250, 1.226), (.195, 1.274), (.13, 1.306), (.06, 1.319), (0, 1.324), (-.345, 1.342)]
GAP_B = [(-.500, .372), (-.480, .385), (-.452, .420), (-.440, .470), (-.440, .540), (-.458, .632), (-.478, .770), (-.482, .860), (-.480, .930), (-.462, 1.000), (-.420, 1.140), (-.375, 1.290), (-.345, 1.342)]
F_ARCH = [(.916, .20), (.922, .30), (.938, .40), (.975, .49), (1.030, .562), (1.095, .614), (1.170, .640), (1.265, .647), (1.36, .634), (1.43, .604), (1.475, .570), (1.53, .50), (1.57, .42), (1.60, .30), (1.61, .20)]
R_ARCH = [(-.900, .20), (-.898, .30), (-.900, .40), (-.912, .475), (-.945, .520), (-1.01, .545), (-1.12, .558), (-1.25, .562), (-1.36, .556), (-1.42, .540), (-1.48, .47), (-1.52, .38), (-1.54, .28), (-1.545, .20)]
F_PATH = [(0, 0, 1.715), (.20, 0, 1.713), (.40, 0, 1.699), (.54, 0, 1.679), (.63, 0, 1.655), (.70, 0, 1.621), (.744, 0, 1.578), (.7625, 0, 1.515), (.7625, 0, 1.42), (.7625, 0, 1.20)]
R_PATH = [(0, 0, -1.802), (.25, 0, -1.800), (.43, 0, -1.791), (.56, 0, -1.778), (.66, 0, -1.756), (.725, 0, -1.712), (.754, 0, -1.645), (.7625, 0, -1.55), (.7625, 0, -1.45), (.7625, 0, -1.20)]


def wheel(lod):
    return wheels.renault_steel(lod)


def flush(B, ch, region, openly, color=PAINT, surf=1, d=.0025):
    """A panel with its gaps, but none along the edge `openly`, where it goes on in another chart."""
    if B.lod == 2:
        return B.car.skin('body', ch, region, color, surf)
    strip = LineString(openly).buffer(.004, cap_style='flat')
    inner = shrink(ch, region, d)
    g = unary_union([inner, inner.buffer(d * 1.6, join_style=2).intersection(strip)]).intersection(region).buffer(1e-5).buffer(-1e-5)
    L = LineString(openly)
    import shapely
    panel(B.m['body'], ch, g, B.q, color, surf, depth=.014, open_at=lambda c: (ch.at(c)[:, 0] < 2e-4) | (shapely.distance(shapely.points(c), L) < .0022))


def marry(side, hood, n, back, belt=7, c0=8):
    """The bonnet's light runs on from the front panel's and, behind its gap, from the wing's: no crease where the charts meet."""
    P = side.P[:, belt * side.cv]
    N = side.N[:, belt * side.cv]
    e = n * side.cu
    ix = lambda q, a, b: np.array([a + np.argmin(np.linalg.norm(P[a:b] - p, axis=1)) for p in q])
    F = N[ix(hood.P[:, 0], 0, e + 1)]
    S = N[ix(hood.P[-1], e, c0 * side.cu + 1)]
    t = hood.t
    k = np.clip(1 - t / .10, 0, 1)
    k = (k * k * (3 - 2 * k))[None, :, None]
    hood.N = norm(hood.N * (1 - k) + F[:, None] * k)
    x = hood.s[-1] - hood.s
    k = np.clip(1 - x / .06, 0, 1)
    k = (k * k * (3 - 2 * k))[:, None] * (np.clip((back - hood.P[-1, :, 2]) / .03, 0, 1))[None]
    hood.N = norm(hood.N * (1 - k[..., None]) + S[None] * k[..., None])


def ribbed(y0, y1, n, u0=0, deep=.0035):
    """The profile of a bumper's face with n grooves."""
    p = (y1 - y0) / n
    out = []
    for k in range(n):
        y = y0 + k * p
        out += [(u0, y, 0), (u0 - deep, y + p * .16, 0), (u0 - deep, y + p * .34, 0), (u0, y + p * .50, 0)]
    return out + [(u0, y1, 0)]


def nose(B, on, door):
    side, hood, m, q, W, lod, one = B.side, B.hood, B.m, B.q, B.W, B.lod, B.car.one['body']
    zc, low, top = side.side, side.t[0], B.top_t()
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    fend = Polygon([(-1, low - 1), (zc(.70, .3)[0], low - 1), *zy(GAP_A), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([door, box(side.u(8), top, 99, 99)]))
    fx = lambda *P: B.poly(('f', *P))
    lamp = fx((.379, .766, 0), (.500, .767), (.601, .764, 0), (.613, .632, 0), (.50, .6305), (.375, .631, 0), (.379, .766, 0)).buffer(-.018).buffer(.018, quad_segs=5)
    grille = Polygon([side.front(max(x, .0012), y) if x > 0 else (-.05, side.front(.0012, y)[1]) for x, y in ((0, .6865), (.15, .6865), (.30, .6865), (.3725, .6865), (.3685, .6255), (.45, .6255), (.55, .6260), (.6195, .6265), (.612, .555), (.50, .5535), (.30, .5525), (.15, .5520), (0, .5520))]).buffer(0).intersection(W)
    hidden = cut(B, ['f', (0, .547), (.35, .547), (.55, .5475), (.66, .549)], ['s', (1.55, .553), (1.475, .553), (1.44, .25)])
    B.dark.append(hidden)
    lines = []
    if lod < 2:  # the bonnet's edge comes down between lamp and wing and runs over the lamp
        a = side.P[4 * side.cu, 7 * side.cv]
        lines.append(LineString([side.near(a), side.front(.590, .770), side.front(.596, .762)]).buffer(.0016, cap_style='flat'))
    skin = front.difference(unary_union([lamp.buffer(.0006), grille, hidden, *lines]))
    # The gap along the wing, as far as the bonnet reaches; behind it the wing goes on into the panel under the windscreen.
    P = side.P[:, 7 * side.cv]
    i4, i8 = 4 * side.cu, 8 * side.cu
    e = i4 + int(np.argmin(np.abs(P[i4:i8 + 1, 2] - .742)))
    edge = lambda a, b: [(side.s[i], top) for i in range(a, b + 1)]
    flush(B, side, skin, edge(0, i4))
    REAR = [(.0012, .846), (.20, .838), (.38, .812), (.50, .776), (.60, .741)]
    L = [hood.top(*p) for p in smooth(REAR, .04)]
    L = [(-1, L[0][1]), *L, (L[-1][0] + 1, L[-1][1])]
    all_ = hood.whole()
    before = Polygon([*L, (99, -1), (-1, -1)]).buffer(0)
    vent = NONE
    if lod < 2:  # the grating for the heater's air, on the car's left only
        vent = Polygon(on(hood, 'f', [(420.5, 285.5), (450, 275), (517.3, 285.5), (495.5, 299)])).buffer(-.004).buffer(.004)
    flush(B, hood, all_.intersection(before), [(a, 0) for a in hood.s])
    flush(B, hood, all_.difference(before), [(hood.s[-1], b) for b in hood.t])
    if lod < 2:
        shut = Polygon([(side.s[i4], top + .02), *[(side.s[i], top - .0042) for i in range(i4, e + 1)], (side.s[e], top + .02)])
        panel(m['body'], side, shut.intersection(W).difference(lamp), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.006, lip=False)
        for g in lines:
            B.recess(g.intersection(W).difference(lamp), .006)
        w = .0045
        for a, b in ((0, i4), (e, i8)):
            B.weld(side, Polygon([*[(side.s[i], top + .001) for i in range(a, b + 1)], *[(side.s[i], top - w) for i in range(b, a - 1, -1)]]))
        B.weld(hood, box(-1, -1, 99, w).difference(box(hood.s[-1] - .004, -1, 99, 99)))
        z = hood.t[int(np.argmin(np.abs(hood.P[-1, :, 2] - .742)))]
        B.weld(hood, box(hood.s[-1] - w, z, 99, 99))
        M = Mesh()
        panel(M, hood, vent, q, hexa('#0a0a0b'), 0, lift=.0008, lip=False)
        if lod == 0:
            c = np.array(vent.minimum_rotated_rectangle.exterior.coords)[:4]
            for t in np.linspace(.06, .94, 9):
                a, b = c[0] + (c[3] - c[0]) * t, c[1] + (c[2] - c[1]) * t
                rail(M, hood, [a, a + (b - a) * .33, a + (b - a) * .67, b], .0012, .0028, PAINT, 1)
            a, b = (c[0] + c[1]) / 2, (c[2] + c[3]) / 2
            rail(M, hood, [a, (a + b) / 2, b], .0016, .0030, PAINT, 1)
        other(B, Mesh())
        one.merge(M)
    # ---- lamps
    B.lampbox(lamp, .060, far=(hexa('#a9b2bc'), None), wall=hexa('#b9bdc1'), floor=hexa('#c4c8cc'), edge=.0045, wsurf=9)
    if lod < 2:
        B.mirror_bowl(.392, .596, .646, .752, deep=.046, back=.012)
        B.ribs(lamp, 11, -.0060, .0010, hexa('#d6dade'), 9, across=False, edge=.012)
    # ---- grille: dark, fine slats; one bright strip under the lamps, one over the bumper
    B.recess(grille, .040, wall=hexa('#101113'), floor=hexa('#050506'))
    if lod < 2:
        for y0, y1, x1 in ((.6035, .6185, .6165), (.5550, .5660, .6120)):
            bar = B.poly(('f', (0, y1, 0), (.30, y1), (x1, y1, 0), (x1, y0, 0), (.30, y0), (0, y0, 0)))
            panel(m['body'], side, bar, Quality(.08, .02, .12, .001, 2) if lod == 0 else q, CHROME, 3, lift=.006, depth=.016)
        for y in ((.6300, .6410, .6520, .6630, .6740) if lod == 0 else (.640, .662)):
            rail(m['body'], side, [side.front(x, y) for x in np.linspace(.0012, .366, 7)], -.012, .0034, hexa('#26282b'), 0, flat=.6)
        for y in (.578, .591) if lod == 0 else ():
            rail(m['body'], side, [side.front(x, y) for x in np.linspace(.0012, .604, 9)], -.012, .0030, hexa('#26282b'), 0, flat=.6)
        c = side.at(side.front(.0012, .726))[0] * [0, 1, 1] + [0, 0, .003]
        n = side.normal(side.front(.0012, .726))[0] * [0, 1, 1]
        up = norm(np.cross([1, 0, 0], n))
        up = up if up[1] > 0 else -up
        # (No maker's sign: a plain upright oval.)
        t = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        tube(one, [c + np.array([1, 0, 0]) * .0125 * np.cos(a) + up * .021 * np.sin(a) for a in t], .0030, CHROME, 3, 5, closed=True)
        one.add([c, *[c + np.array([1, 0, 0]) * .0125 * np.cos(a) + up * .021 * np.sin(a) for a in t]], [n] * 17, [(0, i, i % 16 + 1) for i in range(1, 17)], hexa('#23252a'), 3)
    front_bumper(B)
    return shut_end(side, e)


def shut_end(side, e):
    return side.s[e]


def front_bumper(B):
    lod, m = B.lod, B.m
    A = (1.2095, .350, .388, 1.0)
    grooved = .262
    B.wrap(F_PATH, [(-.125, .286), (-.085, .288), (-.060, .300), (-.045, .325), (-.022, .380), (-.006, .430, 0)], GREY, 0, A)
    if lod == 2:
        B.wrap(F_PATH, [(-.006, .430), (0, .50), (-.012, .556)], GREY, 0, A)
    else:
        P = part_of(F_PATH, grooved)
        B.wrap(P, [(-.006, .430, 0), (0, .436, 0), (0, .478), (0, .523, 0)], GREY, 0, deep=0)
        B.wrap(F_PATH, [(-.006, .430, 0), (0, .436, 0), *(ribbed(.440, .520, 6) if lod == 0 else [(0, .48)]), (0, .523, 0)], GREY, 0, A, x0=grooved, deep=.012)
        B.wrap(F_PATH, [(0, .523, 0), (-.0015, .536), (-.0075, .548), (-.022, .556), (-.050, .560), (-.110, .562)], GREY, 0, A)
    B.info['plates'] = [plate(B, .357, F_PATH[0][2] - .024, 1)]
    if lod == 2:
        return
    behind_bumper(B)
    slab(B.car.one['body'], (0, .357, 1.684), (.52, .115, .020), GREY, 0)
    side_lamp(B, F_PATH, .428, .478, .449, .514, '#e9ebec', None)
    side_lamp(B, F_PATH, .482, .582, .449, .514, '#e8892a', 'blink')
    for x0, x1 in ((.013, .116), (.144, .247)):  # the openings over the plate
        C = smooth_path(np.array(F_PATH, float), 240)
        z = lambda x: float(np.interp(x, C[:, 0], C[:, 2]))
        V = [(x, y, z(x) + .0012) for y in (.456, .494) for x in (x0, (x0 + x1) / 2, x1)]
        m['body'].add(V, [(0, 0, 1)] * 6, [(0, 1, 4), (0, 4, 3), (1, 2, 5), (1, 5, 4)], hexa('#08080a'), 0)
        tube(m['body'], [np.array([x, y, z(x) + .001]) for x, y in ((x0, .456), (x1, .456), (x1, .494), (x0, .494))], .0022, hexa('#3a3b3c'), 0, 4, closed=True)


def behind_bumper(B):
    """What closes the bumper's ends, seen from the wheel."""
    V = [(x, y, 1.602) for x, y in ((.30, .30), (.645, .305), (.682, .36), (.708, .43), (.716, .53), (.69, .55), (.30, .556))]
    B.m['body'].add(V, [(0, 0, -1)] * 7, [(0, i, i + 1) for i in range(1, 6)], hexa('#0b0c0d'), 0)


def side_lamp(B, path, x0, x1, y0, y1, color, light, u=.0015, e=.16):
    """A flat lamp let into a bumper."""
    C = smooth_path(np.array(path, float), 240)
    s = np.sign(C[0][2])
    p = lambda x: np.array([x, (y0 + y1) / 2, np.interp(x, C[:, 0], C[:, 2])])
    a, b = p(x0), p(x1)
    d = norm(b - a)
    n = np.cross(d, [0, 1.0, 0])
    n = n if n[2] * s > 0 else -n
    c = (a + b) / 2 + n * u
    S = (np.linalg.norm(b - a) / 2, (y1 - y0) / 2)
    k = dict(n=5, m=3) if B.lod == 0 else dict(n=3, m=1)
    superblob(B.m['body'], c - n * .002, [d, [0, 1, 0], n], (S[0] + .004, S[1] + .004, .0055), hexa('#1a1b1d'), 0, e=.16, **k)
    superblob(B.m['body'], c, [d, [0, 1, 0], n], (*S, .0070), hexa(color), 9, e=e, **k)
    if light:
        superblob(B.m[light], c, [d, [0, 1, 0], n], (S[0] * .95, S[1] * .92, .0080), hexa('#ff8a1a'), 0, e=.18, n=3, m=2)


def plate(B, y, z, s, tilt=0.0, w=.51, h=.104):
    """A number plate and its frame. tilt: how far its upper edge leans forward (radians)."""
    one = B.car.one['body']
    c, n, up = np.array([0, y, z]), np.array([0, np.sin(tilt), s * np.cos(tilt)]), np.array([0, np.cos(tilt), -s * np.sin(tilt)])
    R = np.stack([[1, 0, 0], up, n])
    for o, size, col in (((.004, (w + .02, h + .018, .012), hexa('#1d1f24')), (.009, (w, h, .012), hexa('#f2f2f2'))) if B.lod < 2 else ((.004, (w, h + .006, .012), hexa('#dcdcdc')),)):
        slab(one, c + n * o, size, col, 0, R.T)
    p = c + n * .0185
    return dict(y=round(float(p[1]), 4), z=round(float(p[2]), 4), f=s, w=w, h=h, **({'tilt': round(float(-tilt * s if s > 0 else tilt), 4)} if tilt else {}))


def tail(B, on):
    side, m, lod, q, W, one = B.side, B.m, B.lod, B.q, B.W, B.car.one['body']
    at = lambda *P: [side.near(p) for p in P]
    lamp = Polygon(at((.694, .950, -1.522), (.655, .953, -1.558), (.614, .954, -1.583), (.618, .845, -1.667), (.622, .737, -1.740), (.670, .734, -1.722), (.716, .732, -1.686), (.708, .845, -1.608))).buffer(-.004).buffer(.004, quad_segs=3)
    a, b = at((.709, .854, -1.603), (.618, .857, -1.659))
    d = np.array(b) - a
    over = Polygon([a - d, b + d, b + d + [0, .5], a - d + [0, .5]])
    amber, red = lamp.intersection(over), lamp.difference(over)
    B.lampbox(lamp, .034, (('red', red), ('amber', amber)), far=(hexa('#8d1a18'), red), wall=hexa('#6a1512'), floor=hexa('#4a2022'), wsurf=0, edge=.005)
    if lod < 2:
        inner = shrink(side, lamp, .008)
        for g, c in ((red, '#e0302a'), (amber, '#e8892a')):
            panel(m['body'], side, inner.intersection(g), B.rough, hexa(c), 9, lift=-.026, lip=False)
        B.lit('brake', inner.intersection(red).buffer(-.002), hexa('#ff1a14'), -.018)
        B.lit('blink', inner.intersection(amber).buffer(-.002), hexa('#ff8a1a'), -.014)
        B.ribs(inner, 13, -.010, .0011, hexa('#8a2418'), 0, k=6)
        g = LineString([a - d, b + d]).buffer(.0018).intersection(shrink(side, lamp, .005))
        panel(m['body'], side, g, q, hexa('#3a0a0d'), 0, lift=-.0012, lip=False)
    hidden = cut(B, ['b', (0, .575), (.33, .575), (.55, .575), (.66, .572)], ['s', (-1.60, .566), (-1.43, .556), (-1.36, .25)])
    B.dark.append(hidden)
    # The rear window: a broad rubber seal with a bright bead.
    P = [(.0012, 1.340, -1.263), (.23, 1.337, -1.258), (.440, 1.331, -1.232), (.484, 1.319, -1.238), (.506, 1.288, -1.264), (.514, 1.185, -1.366), (.518, 1.030, -1.512), (.510, .998, -1.543), (.488, .982, -1.560), (.440, .978, -1.567), (.23, .976, -1.576), (.0012, .975, -1.578)]
    G = at(*P)
    e = [(max(x, side.u(14.02)), y) for x, y in G]
    glass = Polygon([(p[0], side.t[-1] + .05) if i in (0, len(e) - 1) else p for i, p in enumerate(smooth(e, .015))]).buffer(0).intersection(W)
    if lod == 2:
        B.info['plates'].append(plate(B, .838, -1.688, -1, TILT))
        return [lamp], [], hidden, glass
    # The tailgate's gap: along the end of the roof, down beside the window and the lamps.
    R = at((.0012, 1.3765, -1.205), (.20, 1.373, -1.201), (.38, 1.366, -1.192), (.470, 1.359, -1.185), (.515, 1.349, -1.182))
    D = at((.535, 1.325, -1.212), (.548, 1.285, -1.250), (.572, 1.130, -1.405))
    c1, cv = 16 * side.cu, 7 * side.cv
    D.append((side.s[c1] + 1e-4, 1.004))
    j = c1 + int(np.argmin(np.linalg.norm(side.P[c1:, cv] - side.at(D[-1])[0], axis=1)))  # (the same place on the other side of the bend)
    E = [(side.s[j], side.t[cv])] + at((.604, .872, -1.650), (.612, .755, -1.735), (.616, .700, -1.757), (.620, .640, -1.760), (.620, .56, -1.757))
    gate = unary_union([LineString([(R[0][0], 99), *smooth(R + D, .01)[1:]]).buffer(.0024, cap_style='flat'), LineString(smooth(E, .01)).buffer(.0024, cap_style='flat')])
    pocket = Polygon(at((.300, .902, -1.638), (.0012, .908, -1.630)) + [(side.s[-1] + .05, side.back(.0012, .905)[1]), (side.s[-1] + .05, side.back(.0012, .768)[1])] + at((.0012, .768, -1.735), (.278, .765, -1.735), (.302, .778, -1.727))).buffer(0).buffer(-.008).buffer(.008).intersection(W)
    B.recess(pocket, .012, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1)
    B.info['plates'].append(plate(B, .836, -1.6865, -1, TILT))
    # The two lamps beside the plate: black housings with the reversing light at the outer end.
    for g, col, k in (([(.330, .868, -1.668), (.330, .800, -1.714)], TRIM, .046), ([(.420, .862, -1.670), (.420, .797, -1.716)], hexa('#d9dcdf'), .040)):
        p0, p1 = np.array(g[0]), np.array(g[1])
        c = (p0 + p1) / 2
        n = side.normal(side.near(c))[0]
        up = norm(p0 - p1)
        superblob(m['body'], c + n * .012, [np.cross(up, n), up, n], (k, .037, .026), col, 0 if col is TRIM else 9, e=.28, n=7 if lod == 0 else 3, m=4 if lod == 0 else 2)
        if col is not TRIM:
            superblob(m['reverse'], c + n * .013, [np.cross(up, n), up, n], (k * .94, .034, .027), hexa('#f4f7ff'), 0, e=.3, n=3, m=2)
    p, _, _, n = frame(side, side.back(.0012, .703))
    revolve(one, p * [0, 1, 1], n * [0, 1, 1], [(.0175, -.001), (.0165, .010), (.0125, .014), (.009, .010), (0, .010)], CHROME, 3, 14 if lod == 0 else 6)
    M = Mesh()
    g = B.poly(('b', (.346, .7665, 0), (.576, .7655, 0), (.578, .7365, 0), (.348, .7375, 0), (.346, .7665, 0)))
    panel(M, side, g, q, hexa('#101113'), 0, lift=.0006, lip=False)
    one.merge(M)
    letters(B.car, 'body', side, 'RENAULT 5', .462, .7430, .017, side.back, color=hexa('#d9dcdf'), surf=3, wide=1.75, bold=.10)
    bits = [gate]
    for g in bits:
        B.recess(g.difference(lamp).difference(hidden).intersection(W), .010)
    return [lamp, pocket], bits, hidden, glass


TILT = .62  # (the plate leans with the tailgate)


def rear_bumper(B):
    lod = B.lod
    A = (-1.2095, .180, .437, 1.0)
    if lod == 2:
        B.wrap(R_PATH, [(-.060, .395), (0, .47), (0, .565), (-.050, .606)], GREY, 0, A)
        return
    B.wrap(R_PATH, [(-.130, .398), (-.090, .394), (-.060, .398), (-.040, .410), (-.022, .428), (-.012, .446, 0)], GREY, 0, A)
    B.wrap(R_PATH, [(-.012, .446, 0), *(ribbed(.450, .562, 8, -.003) if lod == 0 else [(-.003, .47), (-.003, .55)]), (-.003, .565, 0)], GREY, 0, A)
    B.wrap(R_PATH, [(-.003, .565, 0), (0, .568, 0), (0, .578), (-.004, .588), (-.016, .598), (-.036, .603), (-.080, .606), (-.120, .608)], GREY, 0, A)
    side_lamp(B, R_PATH, .418, .540, .484, .536, '#a81a1c', None)


def rear_wiper(B):
    side, one, lod = B.side, B.car.one['body'], B.lod
    if lod == 2:
        return
    def at(x, y, h):
        s = side.cast((abs(x) + 1e-3, y, -4), (0, 0, 1))
        return (side.at(s)[0] + side.normal(s)[0] * h) * [np.sign(x) or 1, 1, 1]
    foot = at(.071, .928, .012)
    n = side.normal(side.near(foot))[0]
    revolve(one, foot - n * .012, n, [(.017, 0), (.016, .014), (.010, .022), (0, .023)], BLACK, 0, 12 if lod == 0 else 6)
    tube(one, [foot + n * .008, at(.02, .985, .020), at(-.120, 1.030, .016)], .0050, BLACK, 0, 6 if lod == 0 else 4)
    tube(one, [at(x, y, .008) for x, y in ((.070, 1.022), (-.03, 1.029), (-.13, 1.033), (-.24, 1.034), (-.340, 1.030))], .0055, BLACK, 4, 5)


def build(lod):
    B = Body(lod, renault5.charts(), WHEELS, c1=16)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .905, .46
    side, hood, m, q, W, one = B.side, B.hood, B.m, B.q, B.W, B.car.one['body']
    zc, top, u, v = side.side, B.top_t(), side.u, side.v
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    on = Tracer(CAMS)
    marry(side, hood, 4, .742)
    B.arches(front=dict(swell=0, pts=F_ARCH), rear=dict(swell=0, pts=R_ARCH))
    for k in (F_ARCH, R_ARCH):  # the wheel openings' edges swell a little over the wheel
        R = [p for p in smooth(k, .03) if p[1] > .34]
        d, _ = distance(side, [zc(*p) for p in R])
        side.push(.0065 * np.exp(-((d - .014) / .022) ** 2) * np.clip((side.P[..., 1] - .36) / .12, 0, 1))
    side.creases = getattr(side, 'creases', [])
    if lod == 0:
        side.close = .0006
        for z0, r, dy in ((1.2095, .355, 1.03), (-1.2095, .315, .98)):
            for d in (.018, .040, .066, .096):
                R = [zc(z0 + (r + d) * np.cos(a), .27 + (r + d) * dy * np.sin(a)) for a in np.linspace(.12, np.pi - .12, 23)]
                side.creases.append([p for p in R if not quiet(side, p) for _ in (0, 1)])
    body = B.body
    foot = [(-.500, .372), (-.10, .368), (.30, .366), (.690, .372)]
    door = Polygon(zy(GAP_A) + zy(GUTTER) + zy(GAP_B[::-1]) + zy(foot)).buffer(0)
    cabin = box(u(8), top, u(16), side.t[-1])
    screen = B.uv([(8.03, 14.2), (8.03, 12.6), (8.03, 11.35), (8.06, 11.05), (8.16, 10.96), (8.40, 10.95), (9.0, 10.96), (9.45, 11.0), (9.66, 11.06), (9.72, 11.25), (9.70, 12.4), (9.69, 14.2)])
    win = Polygon(zy([(.508, .922, 0), (.10, .926), (-.435, .944, 0), (-.420, .985), (-.378, 1.125), (-.335, 1.270), (-.318, 1.296), (-.285, 1.306), (.02, 1.294), (.110, 1.284), (.175, 1.258), (.225, 1.215), (.350, 1.092), (.450, .990), (.508, .922, 0)])).buffer(0).intersection(door.buffer(-.012))
    sail = Polygon(zy([(.430, .86, 0), (.400, .95), (.395, 1.10, 0), (.80, 1.10, 0), (.80, .86, 0), (.430, .86, 0)])).buffer(0)
    quarter = Polygon(zy([(-.530, .953, 0), (-.518, .968), (-.505, 1.020), (-.432, 1.300), (-.435, 1.322), (-.465, 1.332), (-.72, 1.338), (-.880, 1.333), (-.935, 1.318), (-.968, 1.290), (-1.010, 1.245), (-1.225, 1.012), (-1.246, .982), (-1.236, .966), (-1.200, .960), (-.90, .955), (-.530, .953, 0)])).buffer(0)
    c1 = 16 * side.cu  # (its foot ends just over the bend to the tail)
    pv = [side.near((.578, 1.304, -1.130)), side.near((.557, 1.313, -1.202)), (side.s[c1] - .012, .962), (side.s[c1] - .012, float(side.t[8 * side.cv]) + .004)]
    vent = Polygon(pv).buffer(-.004).buffer(.004, quad_segs=3)
    sh = nose(B, on, door)
    tail_o, bits, hidden, back = tail(B, on)
    fend = Polygon([(-1, side.t[0] - 1), (zc(.70, .3)[0], side.t[0] - 1), *zy(GAP_A), (u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([door, cabin]))
    pull = NONE
    if lod < 2:  # the pocket for the fingers behind the door's edge
        pull = Polygon([zc(z, y) for z, y in ((-.480, .900), (-.512, .894), (-.520, .860), (-.514, .815), (-.480, .806))]).buffer(-.003).buffer(.003, quad_segs=3)
    shell = body.difference(unary_union([front, door, screen, back, quarter, vent, pull, *tail_o, *bits, hidden]))
    e, b = u(16), side.t[7 * side.cv]
    B.skin(shell, open_at=lambda c: (side.at(c)[:, 0] < 2e-4) | ((c[:, 0] > e - .012) & (np.abs(c[:, 1] - b) < .005)) | ((np.abs(c[:, 0] - e) < .005) & (c[:, 1] > b - .012)))
    if lod < 2:
        B.weld(side, box(u(8) - .001, top - .012, u(8.6), screen.bounds[1] - .003).difference(unary_union([screen, door])))
        B.recess(pull, .022, wall=TRIM, floor=hexa('#08080a'))
        # The drip rail over the doors, down along the screen's pillar.
        G = LineString([zc(*p) for p in GUTTER[1:-1]])
        a, b = G.offset_curve(.009), G.offset_curve(-.009)
        G = max((a, b), key=lambda g: Point(g.interpolate(.5, normalized=True)).distance(door))
        G = list(G.coords) if G.coords[0][0] < G.coords[-1][0] else list(G.coords)[::-1]
        L = smooth(G + [zc(z, y) for z, y in ((-.345, 1.349), (-.70, 1.349), (-1.00, 1.343), (-1.150, 1.330))], .03)
        rail(m['body'], side, L, .003, .0060, PAINT, 1, flat=.8)
        rail(m['body'], side, [(a, b - .008) for a, b in L[2:]], .0006, .0032, hexa('#0b0c0d'), 0, flat=.4)
    INFO['roof'] = [round(float(side.at((back.bounds[0], v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], v(13.5)))[0][2]), 3)]
    B.screen(screen, .020, style='rubber', bright=CHROME)
    B.screen(back, .020, style='rubber', bright=CHROME)
    B.screen(quarter, .019, style='rubber')
    B.recess(vent, .010, wall=TRIM, floor=hexa('#060607'))
    if lod == 0:
        p = np.array(pv)
        for t in np.linspace(.04, .96, 24):
            a, b_ = p[0] + (p[3] - p[0]) * t, p[1] + (p[2] - p[1]) * t
            L = LineString([a, b_]).intersection(vent.buffer(-.004))
            if L.length > .01:
                rail(m['body'], side, [L.interpolate(k, normalized=True).coords[0] for k in (0, .5, 1)], -.004, .0022, hexa('#2b2d30'), 0)
        for t in (.33, .67):
            rail(m['body'], side, [p[0] + (p[1] - p[0]) * t + ((p[3] + (p[2] - p[3]) * t) - (p[0] + (p[1] - p[0]) * t)) * k for k in np.linspace(.02, .98, 6)], -.004, .0022, hexa('#2b2d30'), 0)
    B.door('front', door, win, [door.difference(sail)], sail, slim=True)
    if lod < 2:
        panel(m['door'], side, win.intersection(sail), q, BLACK, 0, lift=.004, depth=.012)
        # A card under the fixed window, seen from the seats.
        card = Polygon(zy([(-.500, .52, 0), (-.500, .955, 0), (-1.24, .955, 0), (-1.24, .60, 0), (-.93, .60, 0), (-.88, .52, 0), (-.500, .52, 0)]))
        panel(m['body'], side, card.intersection(W), Quality(.2, .07, .3, .004), hexa('#4a4845'), K['soft'], lift=-.050, lip=False, back=True)
        for z, y, r in ((-.415, .840, .0135), (-.400, .772, .0110)):
            p, _, _, n = frame(side, zc(z, y))
            revolve(m['door'], p, n, [(r, 0), (r * .95, .004), (r * .6, .0045), (0, .003)], CHROME, 3, 14 if lod == 0 else 6)
        M = Mesh()  # the filler cap, on the right only
        f = Polygon([side.near((.738, .686 + .046 * np.sin(a), -1.556 + .046 * np.cos(a))) for a in np.linspace(0, 2 * np.pi, 20, endpoint=False)])
        panel(M, side, f.buffer(.002), q, hexa('#0b0c0d'), 0, lift=.0012, lip=False)
        p, _, _, n = frame(side, side.near((.738, .686, -1.556)))
        revolve(M, p, n, [(.034, .001), (.032, .012), (.024, .015), (0, .016)], hexa('#17181a'), 0, 18 if lod == 0 else 8)
        revolve(M, p + n * .015, n, [(.008, 0), (.007, .003), (0, .003)], CHROME, 3, 8)
        other(B, M)
    B.shelf(-.98, -1.56, .925, .955)
    B.openings(door, deep=.030)
    B.linings([door, quarter], [screen, back], cabin, (.96, .42), skip=box(u(14.0), v(11.0), u(16) + .02, 99).union(box(u(15.4), top - .02, u(16) + .02, 99)).union(box(u(7.3), top - .05, u(8.2), v(11.0))))
    B.gaps([door])
    rear_bumper(B)
    rear_wiper(B)
    B.mirror((.772, .960, .485), (.082, .056, .046), turn=.16, color=BLACK, surf=0, foot=((.684, .895, .500), (.030, .030, .040)), n0=12, e=.36)
    if lod == 0:
        B.wipers(((.50, .06, (.368, .940, .800)), (-.02, -.46, (0, .940, .858))), (.94, .80), y0=.968, rise=.020)
        p = side.at(side.cast((.001, 3, -.02), (0, -1, 0)))[0]
        revolve(one, p, (0, 1, 0), [(.014, -.004), (.011, .010), (.006, .022), (0, .024)], BLACK, 0, 8)
        tube(one, [p + [0, .018, -.004], p + [0, .10, -.10], p + [0, .22, -.26]], [.0026, .0020, .0014], hexa('#2a2b2e'), 3, 5)
    if lod < 2:
        tube(one, [(-.36, .285, -1.40), (-.36, .282, -1.79)], .017, hexa('#5e6166'), 3, 8 if lod == 0 else 5)
    B.under([(-1.76, .55), (-1.64, .62), (-1.56, .46), (-.90, .46), (-.88, .74), (.915, .74), (.935, .46), (1.56, .46), (1.60, .58), (1.66, .50), (1.69, .28)], wall=.80, wall_y=.86, low=.225, deep=dict(rear=.05), ends=dict(front=(.31, .24), rear=(.24, .42)))
    return B.car, side
