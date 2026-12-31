"""The Pride 131 SE of 2013: body, lamps, bumpers and wheels after photographs of one silver car from before and behind
and a white one from the side (refs/pride131.py). Its front half also serves the hatchback (nasim_build.py).
   python export.py pride131 …"""
import json
import os
import pride131
import wheels
from kit import *
from refs_cam import Photos

CAMS = json.load(open(os.path.join(HERE, 'refs/pride131_cams.json')))['cams']
WHEELS = dict(front=(1.1725, 0.272), rear=(-1.1725, 0.272), r=0.272, x=0.695, w=0.168)
INFO = dict(arch=.60, cowl=.965, L=3.935, W=1.605, H=1.453, front=1.90, rear=-2.035, hinge=[.735, .766], door=[-.255, .766, .305, .92])
SEAL = hexa('#121315')
GREY = hexa('#34373b')  # the plastic of bumpers and door strips
RAKE = dict(F=([.22, .32, .44, .56], [.045, .012, .0, .0]), R=([.28, .36, .46, .60], [.040, .014, .0, .0]))


def wheel(lod):
    return wheels.pride_alloy(lod)


# Crop pixels of the enlarged photographs -> picture pixels (f1, f2: from before; r1, r2: from behind; w: from the side).
px = dict(f1=lambda x, y: (x / 4.5, 200 + y / 4.5), f2=lambda x, y: (380 + x / 3.3, 70 + y / 3.3), r1=lambda x, y: (x / 3.7, 50 + y / 3.7),
          r2=lambda x, y: (450 + x / 3.6, 50 + y / 3.6), w=lambda x, y: (960 - x / 2.05, 60 + y / 2.05))


def tracer(side, cams):
    ph = Photos(cams)

    def on(k, pts, step=2):
        """The line on the skin behind crop pixels; a third number 0 marks a sharp corner."""
        return ph.on(side, {'f': 'f', 'r': 'r', 'w': 's'}[k[0]], [(*px[k](*p[:2]), *p[2:]) for p in pts], side=-1, step=step)
    return on


FOLD = [(1.46, .729), (1.20, .737), (.92, .745), (.735, .753), (.45, .761), (.12, .771), (-.26, .781), (-.70, .791), (-1.06, .802), (-1.30, .808), (-1.55, .814), (-1.80, .818)]


class Front:
    """Everything from the nose to the middle of the front door: the same on the saloon and the hatchback."""

    def __init__(self, B, gap_b, low, d=0):
        """d: how far everything stands from its place on the saloon (the hatchback's front wheels)."""
        self.B, self.d = B, d
        at = lambda pts: [(z + d, *q) for z, *q in pts]
        side = B.side
        zc = side.side
        self.zy = zy = lambda pts, step=0.02: [zc(*p) for p in smooth(pts, step)]
        self.gap_a = at([(.735, .305), (.758, .40), (.768, .50), (.768, .59), (.766, .73), (.758, .80), (.744, .85), (.724, .89), (.705, .915)])
        self.gutter = at([(.705, .915), (.692, .945), (.60, 1.030), (.52, 1.095), (.42, 1.175), (.30, 1.265), (.205, 1.330), (.150, 1.355), (.08, 1.367), (-.05, 1.371)])
        self.door = Polygon(zy(self.gap_a) + zy(self.gutter) + zy(gap_b[::-1]) + zy([gap_b[0], *at([(.25, .304), (.735, .305)])])).buffer(0)
        self.low = low
        trim = lambda pts: Polygon(zy(at(pts))).buffer(0)
        self.sail = trim([(.74, .88, 0), (.74, 1.10, 0), (.530, 1.10, 0), (.512, .90, 0), (.74, .88, 0)])
        self.pillar = trim([(-.229, .90, 0), (-.229, .935), (-.254, 1.15), (-.290, 1.36), (-.303, 1.40, 0), (-.353, 1.40, 0), (-.335, 1.15), (-.313, .932), (-.313, .90, 0), (-.229, .90, 0)]).intersection(box(-9, zc(-.27 + d, .934)[1], 99, 99))
        self.corner = trim([(.695, .921, 0), (.62, .995), (.548, 1.058), (.522, 1.052), (.505, 1.00), (.500, .930, 0), (.695, .921, 0)]).intersection(self.door.buffer(-.003))
        self.window = trim([(-.206, .9345, 0), (-.262, 1.3425, 0), (-.08, 1.336), (.06, 1.322), (.115, 1.308), (.16, 1.286), (.25, 1.218), (.38, 1.100), (.45, 1.030), (.545, .925, 0), (-.206, .9345, 0)]).intersection(self.door.buffer(-.012))

    def windscreen(self):
        return self.B.uv([(8.03, 14.2), (8.035, 12.5), (8.045, 11.25), (8.08, 11.06), (8.25, 11.0), (9.2, 11.0), (9.86, 11.0), (9.93, 11.07), (9.95, 12.2), (9.96, 14.2)])


def nose(B, F, doors, cabin):
    """Bonnet, wings, lamps, grille and front bumper."""
    side, hood, m, q, W, lod = B.side, B.hood, B.m, B.q, B.W, B.lod
    zc, low, top = side.side, side.t[0], B.top_t()
    fend = Polygon([(-1, low - 1), (zc(.75, .3)[0], low - 1), *F.zy(F.gap_a), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([doors, cabin]))
    on = F.on
    # The lamp with its clear corner; the raised frame of the grille and its opening.
    lamp = Polygon(on('f1', [(1065, 519, 0), (1010, 548), (950, 610), (917, 665), (918, 696), (945, 715), (1100, 728), (1300, 742), (1470, 745), (1508, 725), (1512, 690), (1495, 640), (1465, 580), (1430, 550), (1390, 535), (1250, 528), (1065, 519, 0)], 1.2)).buffer(0)
    seam = LineString(on('f1', [(1278, 500), (1262, 600), (1262, 780)], 2))
    fr = lambda x: 1 - .0  # noqa
    grille = B.poly(('f', (0, .702, 0), (.24, .702), (.318, .6985), (.329, .690), (.322, .660), (.300, .625), (.285, .6135), (.24, .608), (0, .606, 0)))
    hole = B.poly(('f', (0, .6945, 0), (.20, .6940), (.306, .6915), (.312, .684), (.302, .655), (.281, .621), (.266, .6155), (.18, .6135), (0, .6135, 0)))
    # Seams: the panel's upper edge under the bonnet, and the piece under the lamp.
    lines = []
    if lod < 2:
        lines.append(LineString([side.front(x, y) for x, y in ((.0005, .7135), (.15, .7130), (.29, .7110), (.375, .7060), (.402, .7200), (.418, .7300))]).buffer(.0014, cap_style='flat'))
        lines.append(LineString(on('f1', [(944, 715, 0), (942, 770, 0)], 3)).buffer(.0014, cap_style='flat'))
        lines.append(LineString(on('f1', [(1488, 742, 0), (1486, 800, 0)], 3)).buffer(.0014, cap_style='flat'))
    # The line between the bonnet and the wing.
    a0 = side.at(side.front(.633, .748))[0]
    s0 = float(np.interp(.633, side.P[:8 * side.cu, side.cv * 7, 0], side.s[:8 * side.cu]))
    sh = np.linspace(s0, side.u(8) - .004, 40)
    wide = [.0042 * .004 / np.linalg.norm(side.at((a, top))[0] - side.at((a, top - .004))[0]) for a in sh]
    shut = Polygon([(sh[0], top + .02), *zip(sh, top - np.array(wide)), (sh[-1], top + .02)]) if lod < 2 else Polygon()
    hidden = cut(B, ['f', (0, .545), (.35, .545), (.55, .543), (.66, .536)], ['s', (1.60, .528), (1.46, .526), (1.40, .25)])
    B.dark.append(hidden)
    B.skin(front.difference(unary_union([lamp.buffer(.0006), hole, *lines, hidden, shut])))
    if lod < 2:
        panel(m['body'], side, shut.intersection(W), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.005, lip=False)
        for g in lines:
            B.recess(g.intersection(W), .006)
        # The frame of the grille stands out, its edge caught by the light.
        panel(m['body'], side, grille.difference(hole), Quality(.05, .02, .12, .001, 2) if lod == 0 else q, PAINT, 1, lift=.007, depth=.010)
    bonnet = hood.whole()
    line_ = [hood.top(*p) for p in smooth([(.0012, 1.030), (.22, 1.012), (.44, .958), (.60, .840), (.655, .775)], .05)]
    strip = Polygon([(-1, line_[0][1]), *line_, (line_[-1][0], 9), (-1, 9)]).buffer(0)
    B.car.skin('body', hood, bonnet.difference(strip))
    panel(m['body'], hood, bonnet.intersection(strip), q, PAINT, 1, lift=-.0035, lip=False)
    # ---- lamps
    ind = max(polys(lamp.difference(seam.buffer(1e-5))), key=lambda p: p.centroid.x)
    head = lamp.difference(ind.buffer(2e-5))
    B.lampbox(lamp, .055, far=(hexa('#a9b2bc'), None), wall=hexa('#b5bac0'), floor=hexa('#bfc4c9'), edge=.0045)
    if lod < 2:
        B.mirror_bowl(.345, .570, .600, .716, deep=.044, back=.008, lean=.0)
        wall = LineString(on('f1', [(1278, 527), (1262, 600), (1262, 737)], 2)).buffer(.0022, cap_style='flat')
        panel(m['body'], side, wall.intersection(shrink(side, lamp, .006)), q, hexa('#6f747a'), 0, lift=-.006, lip=False)
        g = shrink(side, ind.difference(wall), .010)
        panel(m['body'], side, g, B.rough, hexa('#d3d7db'), 9, lift=-.030, lip=False)
        a, b, c, d = g.bounds
        for k in (.30, .68):  # its two amber bulbs behind clear glass
            p, u, v, n = frame(side, (a + (c - a) * k, b + (d - b) * .45))
            superblob(m['body'], p - n * .024, [u, v, n], (.011, .011, .012), hexa('#c4552a'), 9, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=1)
        B.lit('blink', g, hexa('#ff8a1a'), -.016)
    # ---- grille: a bar across with a plain oval, upright ribs behind it
    B.recess(hole, .034, wall=paint(.6), floor=hexa('#060607'), wsurf=1)
    if lod < 2:
        bar = B.poly(('f', (0, .6610, 0), (.22, .6605), (.312, .6590, 0), (.304, .6475, 0), (.22, .6475), (0, .6475, 0)))
        panel(m['body'], side, bar, q, PAINT, 1, lift=.004, depth=.012)
        if lod == 0:
            for x in np.arange(.036, .30, .052):
                rail(m['body'], side, [side.front(x, y) for y in np.linspace(.622, .688, 4)], -.016, .0030, hexa('#1b1d20'), 0)
        c = side.at(side.front(.0012, .6555))[0] * [0, 1, 1] + [0, 0, .008]
        oval(B, c, 1, (.040, .025))
    # ---- bumper
    A = (.900, .240, .592, 1.0)
    k = dict(rake=RAKE['F'])
    B.wrap(F_PATH, [(-.002, .372, 0), (.0, .41), (.0, .455), (.0, .500), (-.003, .525), (-.012, .545), (-.030, .556), (-.060, .561), (-.100, .564), (-.140, .565)], GREY, 0, A, **k)
    mouth = .455
    B.wrap(F_PATH, [(-.090, .228), (-.050, .233), (-.020, .250), (-.007, .280), (-.004, .322, 0)], GREY, 0, A, **k)
    B.wrap(F_PATH, [(-.004, .322, 0), (-.002, .372, 0)], GREY, 0, A, x0=mouth, **k)
    inner = part_of(F_PATH, mouth + .03)
    B.wrap(inner, [(-.004, .322, 0), (-.085, .327), (-.095, .345), (-.085, .367), (-.002, .372, 0)], hexa('#0c0d0e'), 0, deep=0, **k)
    if lod == 0:
        pocket(B, F_PATH, .335, .705, .458, .492, A)
    INFO_ = B.info
    INFO_['plates'] = [plate_at(B, .438, F_PATH[0][2] + .004, 1)]
    if lod < 2:
        slab(B.car.one['body'], (0, .438, F_PATH[0][2] - .006), (.55, .125, .012), GREY, 0)
    # ---- the washer's nozzle, the marker on the wing
    B.signal(zc(.944, .657), (.032, .0165, .007))
    if lod < 2:
        for x in (.095,):
            p = hood.at(hood.top(x, 1.17))[0]
            superblob(m['body'], p, [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.011, .007, .010), BLACK, 0, n=6 if lod == 0 else 2, m=4 if lod == 0 else 1)
    # The skin's joint along the screen and the wing.
    return bonnet, sh


def cut(B, *L):
    low = B.side.t[0]
    l = [(a + (-1 if i == 0 and a < .1 else 1 if i == 0 else 0), b) for i, (a, b) in enumerate(B.line(list(L)))]
    return Polygon([*l, (l[-1][0], low - 1), (l[0][0], low - 1)]).buffer(0)


def part_of(path, x1):
    """The piece of a bumper's path between the middle and x1."""
    k = next(i for i in range(len(path) - 1) if path[i][0] < x1 <= path[i + 1][0])
    a, b = np.array(path[k]), np.array(path[k + 1])
    return [p for p in path if p[0] < x1] + [tuple(a + (b - a) * ((x1 - a[0]) / (b[0] - a[0])))]


def pocket(B, path, x0, x1, y0, y1, arch):
    """The long shallow pocket pressed into a bumper's face: a dark line round it and a floor a little darker."""
    C = smooth_path(np.array(path, float), 240)
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    s = np.interp((x0, x1), C[:, 0], t)
    d = norm(np.gradient(C, axis=0) * [1, 0, 1])
    o = np.cross(d, [0, 1.0, 0])
    o = o if o[5][2] * C[0][2] > 0 else -o
    at = lambda u, y, h: np.array([np.interp(u, t, C[:, i]) + np.interp(u, t, o[:, i]) * h for i in (0, 1, 2)]) * [1, 0, 1] + [0, y, 0]
    us = np.linspace(*s, 14)
    N = [np.array([np.interp(u, t, o[:, i]) for i in range(3)]) for u in us]
    V = np.array([p for u in us for p in (at(u, y0, .0012), at(u, y1, .0012))])
    i = np.arange(len(us) - 1) * 2
    T = np.concatenate([np.stack([i, i + 1, i + 3], 1), np.stack([i, i + 3, i + 2], 1)])
    n = np.cross(V[T[0][1]] - V[T[0][0]], V[T[0][2]] - V[T[0][0]])
    T = T if n @ N[0] > 0 else T[:, ::-1]
    B.m['body'].add(V, np.repeat(N, 2, 0), T, hexa('#393c41'), 0)
    loop = [at(u, y1, .001) for u in us] + [at(u, y0, .001) for u in us[::-1]]
    tube(B.m['body'], loop, .0016, hexa('#1e2023'), 0, 4, closed=True)


def oval(B, c, s, size):
    """A plain oval emblem (no maker's sign): a bright rim round a red field."""
    out, lod = B.car.one['body'], B.lod
    a, b = size
    k = 24 if lod == 0 else 10
    revolve(out, c, (0, 0, s), [(1.0 * b, -.004), (1.0 * b, .002), (.94 * b, .0042), (.86 * b, .0036)], CHROME, 3, k, (a / b, 1))
    revolve(out, c, (0, 0, s), [(.86 * b, .0034), (.45 * b, .0050), (0, .0056)], hexa('#a3252b'), 1, k, (a / b, 1))


def plate_at(B, y, z, s, x=0.0):
    one = B.car.one['body']
    if B.lod == 2:
        slab(one, (x, y, z + s * .004), (.51, .11, .012), hexa('#dcdcdc'), 0)
    else:
        slab(one, (x, y, z + s * .004), (.530, .122, .012), hexa('#1d1f24'), 0)
        slab(one, (x, y, z + s * .009), (.51, .104, .012), hexa('#f2f2f2'), 0)
    return dict(y=y, z=round(float(z + s * .0185), 4), f=s, w=.51, h=.104)


def flap(B, part, z, y):
    """The door handle: a black flap over a pocket for the fingers, pressed into the door. Returns what is cut out."""
    side, m = B.side, B.m
    if B.lod == 2:
        return None
    box_ = lambda a, b, c, d, r: Polygon([side.side(z + a, y + c), side.side(z + b, y + c), side.side(z + b, y + d), side.side(z + a, y + d)]).buffer(-r).buffer(r, quad_segs=3)
    lid, pocket_ = box_(-.074, .074, -.018, .023, .008), box_(-.066, .066, -.040, -.010, .014)
    hole = unary_union([lid, pocket_]).buffer(.0004)
    f = lambda V, P: np.where(P[:, 1:2] > y - .026, paint(.35), paint(.80))
    lips(m[part], side, ring(tidy(hole, B.q)), 1, -.0005, .013, paint(.85), 1, 1)
    panel(m[part], side, hole, Quality(.05, .02, .2, .001) if B.lod == 0 else B.q, f, 1, lift=-.012, lip=False)
    panel(m[part], side, lid, B.q, BLACK, 0, lift=.004, depth=.012)
    return hole


F_PATH = [(0, 0, 1.884), (.20, 0, 1.880), (.38, 0, 1.862), (.52, 0, 1.828), (.63, 0, 1.778), (.716, 0, 1.715), (.770, 0, 1.640), (.794, 0, 1.555), (.801, 0, 1.47), (.802, 0, 1.38)]
R_PATH = [(0, 0, -2.030), (.25, 0, -2.028), (.45, 0, -2.018), (.60, 0, -2.006), (.70, 0, -1.987), (.757, 0, -1.950), (.784, 0, -1.89), (.794, 0, -1.78), (.797, 0, -1.60), (.797, 0, -1.40)]


ARCH = dict(front=dict(swell=.007, pts=[(.846, .20), (.843, .30), (.850, .42), (.880, .505), (.920, .548), (.98, .578), (1.07, .597), (1.18, .604), (1.28, .600), (1.36, .583), (1.41, .555), (1.440, .505), (1.466, .42), (1.486, .336), (1.496, .25), (1.499, .20)]),
            rear=dict(swell=.007, pts=[(-.831, .20), (-.830, .30), (-.845, .41), (-.892, .503), (-.950, .550), (-1.02, .580), (-1.10, .599), (-1.18, .607), (-1.27, .602), (-1.345, .581), (-1.430, .525), (-1.495, .43), (-1.510, .30), (-1.515, .20)]))


def build(lod):
    B = Body(lod, pride131.charts(), WHEELS)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .92, .52
    side, boot, m, q, W = B.side, B.boot, B.m, B.q, B.W
    zc = side.side
    on = tracer(side, CAMS)
    B.arches(**ARCH)
    top = B.top_t()
    # ---- the fold along the side: under it the door stands upright, over it it leans in
    if lod == 0:
        side.close = .0006
        B.crease([['s', *FOLD]], .0016, .007, (.25, .12), beside=(-.075, -.050, -.030, -.018, .018, .034, .050, .068))
    else:
        B.crease([['s', *FOLD]], .0016, .016, (.25, .12))
    line = B.line([['s', *FOLD]], .03)
    d, _ = distance(side, line)
    X = np.meshgrid(side.s, side.t, indexing='ij')[0]
    along = np.interp(X, [line[0][0] - .02, line[0][0] + .55, line[-1][0] - .10, line[-1][0] + .01] if line[0][0] < line[-1][0] else [line[-1][0] - .02, line[-1][0] + .55, line[0][0] - .10, line[0][0] + .01], [0, 1, 1, .3])
    side.push(along * .0095 * (np.exp(-np.hypot(d, .004) / .060) - .32))
    if lod == 0:  # rings of points round the wheel arches
        for z0 in (1.1725, -1.1725):
            for d in (.020, .042, .066, .092):
                ring_ = [zc(z0 + (.334 + d) * np.cos(t), .272 + (.334 + d) * np.sin(t)) for t in np.linspace(.12, np.pi - .12, 21)]
                side.creases.append([p for p in ring_ if side.at(p)[0][1] < np.interp(-side.at(p)[0][2], [-z for z, _ in FOLD], [y for _, y in FOLD]) - .080 for _ in (0, 1)])
    body = B.body
    # ---- doors
    gap_b = [(-.258, .305), (-.258, .40), (-.257, .55), (-.256, .70), (-.255, .80), (-.256, .87), (-.262, .935), (-.280, 1.05), (-.300, 1.20), (-.318, 1.371)]
    F = Front(B, gap_b, .305)
    F.on = on
    front_door = F.door
    rear_line = [(-.318, 1.371), (-.60, 1.371), (-.86, 1.367, 0), (-.925, 1.265), (-1.00, 1.140), (-1.085, 1.010), (-1.130, .950), (-1.168, .905), (-1.180, .860), (-1.181, .80), (-1.181, .70), (-1.178, .632, 0), (-1.10, .627), (-1.02, .606), (-.945, .570), (-.885, .513), (-.850, .440), (-.828, .370), (-.812, .306, 0)]
    rear_door = Polygon(F.zy(gap_b) + F.zy(rear_line) + F.zy([(-.812, .306), (-.5, .305), (-.258, .305)])).buffer(0)
    doors = unary_union([front_door, rear_door])
    cabin = box(side.u(8), top, side.u(15), side.t[-1])
    screen = F.windscreen()
    back = B.uv([(13.04, 14.2), (13.05, 12.5), (13.07, 11.10), (13.13, 11.0), (13.5, 11.0), (14.3, 11.0), (14.86, 11.0), (14.94, 11.10), (14.955, 12.5), (14.955, 14.2)])
    quarter = Polygon(F.zy([(-.905, 1.366, 0), (-.96, 1.370), (-1.015, 1.366), (-1.055, 1.345), (-1.22, 1.174), (-1.362, 1.000), (-1.370, .980), (-1.352, .964), (-1.30, .957), (-1.160, .951, 0), (-1.02, 1.176), (-.905, 1.366, 0)])).buffer(0).difference(rear_door.buffer(.003))
    # (The panes: averaged between the photographs from before, from behind and from the side, for they lie deeper than the skin.)
    win_f = F.window
    win_r = Polygon(F.zy([(-.325, .932, 0), (-.372, 1.3425, 0), (-.60, 1.3415), (-.882, 1.338, 0), (-1.00, 1.150), (-1.128, .951, 0), (-.325, .932, 0)])).buffer(0).intersection(rear_door.buffer(-.012))
    sail, pillar_ = F.sail, F.pillar.intersection(doors)
    bar = LineString(F.zy([(-.742, .93), (-.800, 1.12), (-.862, 1.36)])).buffer(.0085, cap_style='flat')
    hood_, sh = nose(B, F, doors, cabin)
    tail_o, lid_bits, hidden = tail(B, on)
    fend = Polygon([(-1, side.t[0] - 1), (zc(.75, .3)[0], side.t[0] - 1), *F.zy(F.gap_a), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([doors, cabin]))
    # The black line of the seal over the doors, from the foot of the screen to the last pillar.
    shell = body.difference(unary_union([front, doors, screen, back, quarter, *tail_o, *lid_bits, hidden]))
    B.skin(shell)
    if lod < 2:
        drip = LineString(F.zy(F.gutter[1:]) + F.zy(rear_line[:3])).buffer(.0075, cap_style='flat').difference(doors.buffer(.0005)).intersection(shell)
        panel(m['body'], side, drip, q, BLACK, 0, lift=.0014, lip=False)
    # ---- boot lid, weld along the screen
    B.car.skin('body', boot, boot.whole())
    u = side.u
    B.weld(side, box(sh[-1], top - .012, u(8) + .001, top + .01).difference(unary_union([screen, front_door])))
    B.weld(side, box(u(8) - .001, top - .012, u(8.6), screen.bounds[1] - .004).difference(unary_union([screen, front_door])))
    # ---- glass and doors
    cowl = B.uv([(8.0, 11.12, 0), (8.12, 11.12, 0), (8.12, 14.3, 0), (8.0, 14.3, 0), (8.0, 11.12, 0)]).difference(screen.buffer(-.002))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=.0012, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    B.screen(screen, .018)
    B.screen(back, .017, style='rubber')
    B.screen(quarter, .017, style='rubber')
    hf, hr = flap(B, 'door', -.062, .846), flap(B, 'body', -.978, .866)
    B.door('front', front_door, win_f, [front_door.difference(sail)], sail, hole=hf)
    B.door('rear', rear_door, win_r, polys(rear_door.difference(bar).buffer(-.0001)), hole=hr)
    if lod < 2:
        for part, d in (('door', front_door), ('body', rear_door)):
            g = pillar_.intersection(d.buffer(-.004)).difference(unary_union([win_f, win_r]).buffer(.004))
            panel(m[part], side, g, q, hexa('#0b0c0d'), 0, lift=.0014, lip=False)
        # The black corner by the mirror, over the window frame.
        g = F.corner
        panel(m['door'], side, g, q, BLACK, 0, lift=.005, depth=.012)
    B.inside_rear(-.66, -.40, .66, .78)
    if lod == 0:
        p, _, _, n = frame(side, zc(-.175, .852))
        revolve(m['door'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
    B.shelf(-.98, -1.48, .955, 1.00)
    B.openings(front_door, rear_door.difference(Polygon([zc(-1.1725 + .390 * np.cos(t), .272 + .390 * np.sin(t)) for t in np.linspace(-.2, np.pi, 30)]).buffer(0)))  # (not into the wheel's housing)
    B.linings([front_door, rear_door, quarter], [screen, back], cabin, (.97, .42), skip=box(side.u(14.2), top - .02, side.u(15) + .02, side.v(11.3)))
    # ---- strips along the doors, sills
    strips(B, -.838, F)
    rear_bumper(B)
    if lod < 2:  # filler flap on the left rear wing, with its lock
        fl = Polygon([side.side(z, y) for z, y in ((-1.355, .648), (-1.508, .650), (-1.508, .765), (-1.355, .768))]).buffer(-.014).buffer(.014, quad_segs=3)
        M = Mesh()
        panel(M, side, fl.buffer(.0022).difference(fl), q, hexa('#26282b'), 0, lift=.0009, lip=False)
        B.car.one['body'].merge(M)
        p, _, _, n = frame(side, zc(-1.482, .706))
        revolve(B.car.one['body'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14 if lod == 0 else 6)
    door_mirror(B)
    B.under([(-1.92, .50), (-1.80, .62), (-1.62, .70), (-1.51, .48), (-.84, .48), (-.82, .74), (.80, .74), (.82, .48), (1.51, .48), (1.53, .66), (1.66, .55), (1.72, .28)], wall=.93, wall_y=.90, low=.235, deep=dict(rear=.05), ends=dict(front=(.20, .20), rear=(.225, .215)))
    extras(B)
    if lod < 2:
        tube(B.car.one['body'], [(-.40, .275, -1.60), (-.40, .272, -1.915)], .019, hexa('#6d7177'), 3, 10 if lod == 0 else 6)
    return B.car, side


def strips(B, z0, F):
    """The grey strip along wing and doors; the sill under the doors."""
    side, lod = B.side, B.lod
    y = lambda z: np.interp(z, [-1.0, -.26, .93], [.541, .536, .523])
    for part, a, b in (('body', z0, -.262), ('door', -.252, .758), ('body', .772, .862)):
        B.strip(['s', *[(z, float(y(z))) for z in np.linspace(a, b, 8)]], .042, .009, part=part, color=GREY)
        if lod == 0 and b - a > .2:
            B.strip(['s', *[(z, float(y(z)) + .006) for z in np.linspace(a + .012, b - .012, 8)]], .018, .012, part=part, color=GREY)
    zs = np.linspace(z0 + .02, .835, 12)
    g = Polygon([side.side(z, .3025) for z in zs] + [side.side(z, .246) for z in zs[::-1]]).buffer(0).difference(B.arch.buffer(.002))
    panel(B.m['body'], side, g, B.q if lod else Quality(.2, .04, .16, .0015, 2), PAINT, 1, lift=.004, depth=.010, lip=lod < 2)


def door_mirror(B, d=0):
    B.mirror((.815, .977, .560 + d), (.092, .050, .052), turn=.16, color=BLACK, surf=0, foot=((.705, .945, .575 + d), (.040, .026, .045)), n0=12, e=.38)


def extras(B, d=0, flaps=(.858, -1.500)):
    """Wipers, aerial, flaps behind the wheels."""
    side, lod, one = B.side, B.lod, B.car.one['body']
    if lod == 0:
        B.wipers(((.52, .02, (.595, .958, .885 + d)), (-.08, -.56, (.0, .985, 1.060 + d))), (.957, 1.005 + d), y0=.992, rise=.020)
    if lod < 2:
        p = side.at(side.cast((.001, 3, .16 + d), (0, -1, 0)))[0]
        revolve(one, p, (0, 1, 0), [(.016, -.004), (.013, .010), (.006, .024), (0, .026)], BLACK, 0, 10 if lod == 0 else 5)
        tube(one, [p + [0, .020, -.004], p + [0, .055, -.075], p + [0, .115, -.200]], [.0030, .0024, .0016], hexa('#2a2b2e'), 3, 5)
        for z in flaps:
            slab(B.m['body'], (.683, .235 if z > 0 else .262, z), (.150, .175 if z > 0 else .13, .006), hexa('#17181a'), 0)


def tail(B, on):
    """Tail lamps, the lid's face with the number plate's recess, the grip over it, the lock and the name."""
    side, m, lod, q = B.side, B.m, B.lod, B.q
    lamp = Polygon(on('r2', [(612, 885, 0), (610, 800), (615, 745), (635, 700), (665, 675), (700, 666), (800, 664), (900, 666), (940, 680), (962, 715), (972, 780), (978, 880, 0), (850, 884), (612, 885, 0)], 1.5)).buffer(0)
    clear = Polygon(on('r2', [(658, 868, 0), (662, 800, 0), (760, 797), (884, 797, 0), (886, 862, 0), (770, 869), (658, 868, 0)], 2)).buffer(0).intersection(lamp)
    red = lamp.difference(clear)
    B.lampbox(lamp, .036, (('red', red), ('clear', clear)), far=(hexa('#7d1417'), red), wall=hexa('#5e1013'), floor=hexa('#4a2022'), wsurf=0, edge=.007)
    if lod < 2:
        r_ = shrink(side, lamp, .008).intersection(red)
        panel(m['body'], side, r_, B.rough, hexa('#e0302a'), 9, lift=-.028, lip=False)
        panel(m['body'], side, clear, B.rough, hexa('#d9dcdf'), 9, lift=-.022, lip=False)
        a0, b0, a1, b1 = red.bounds
        up = r_.intersection(box(a0, side.back(.6, .745)[1], a1, 99))
        B.lit('brake', up, hexa('#ff1a14'), -.018)
        c0, d0, c1, d1 = clear.bounds
        mid = c0 + (c1 - c0) * .55
        B.lit('reverse', clear.intersection(box(-9, -9, mid - .003, 9)), hexa('#f4f7ff'), -.012)
        B.lit('blink', clear.intersection(box(mid + .003, -9, 99, 9)), hexa('#ff8a1a'), -.012)
        p, u, v, n = frame(side, (c0 + (c1 - c0) * .80, (d0 + d1) / 2))
        superblob(m['body'], p - n * .016, [u, v, n], (.010, .010, .009), hexa('#c96a1e'), 9, n=5, m=3, e=1)
        B.ribs(up, 10, -.010, .0012, hexa('#7a1216'), 0, k=8)
        B.ribs(clear, 11, -.008, .0011, hexa('#c4c8cc'), 9, across=False)
        g = LineString([*clear.exterior.coords]).buffer(.0022).intersection(shrink(side, lamp, .006))
        panel(m['body'], side, g, q, hexa('#3a0a0d'), 0, lift=-.0012, lip=False)
    hidden = unary_union([cut(B, ['b', (0, .604), (.33, .604), (.60, .600), (.70, .588)], ['s', (-1.86, .572), (-1.50, .560), (-1.42, .53), (-1.36, .25)])])
    B.dark.append(hidden)
    if lod == 2:
        INFO['plates'].append(plate_at(B, .760, -1.990, -1))
        return [lamp], [], hidden
    # The lid's edges: down beside the lamps, up from them to the wings; the piece under the lamp.
    inner = LineString([side.back(x, y) for x, y in ((.4440, .676), (.4440, .640), (.4440, .560))])
    up = LineString(on('r2', [(803, 664), (800, 620), (788, 560), (775, 525), (757, 508)], 3) + [(side.u(pride131.CORNER), B.top_t() + .01)])
    under = LineString(on('r2', [(612, 889, 0), (850, 888), (978, 884, 0)], 3))
    # The recess for the plate and the black grip over it.
    rec = B.poly(('b', (0, .8800, 0), (.318, .8800), (.332, .870), (.332, .700), (.322, .668), (.300, .656), (0, .655, 0)))
    grip = B.poly(('b', (0, .9080, 0), (.290, .9070), (.318, .900), (.334, .878), (.338, .862, 0), (0, .862, 0)))
    rec = rec.difference(grip)
    B.recess(rec, .014, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1)
    panel(m['body'], side, grip, q, BLACK, 0, lift=.010, depth=.022)
    INFO['plates'].append(plate_at(B, .760, -1.984, -1))
    p = side.at(side.back(.0012, .930))[0] * [0, 1, 1]
    revolve(B.car.one['body'], p, (0, 0, -1), [(.0155, -.001), (.0150, .004), (.011, .005), (.008, .001), (0, .001)], CHROME, 3, 14 if lod == 0 else 6)
    letters(B.car, 'body', side, 'SAIPA', .571, .893, .022, side.back, color=hexa('#4b4e53'), surf=3, wide=1.45, bold=.10)
    bits = [g.buffer(w, cap_style='flat') for g, w in ((inner, .0024), (up, .0020), (under, .0012))]
    for g in bits:
        B.recess(g.difference(lamp).difference(hidden).intersection(B.W), .008)
    return [lamp, rec, grip.buffer(-.004)], bits, hidden


def rear_bumper(B):
    lod = B.lod
    A = (-1.1725, .272, .352, 1.0)
    k = dict(rake=RAKE['R'])
    B.wrap(R_PATH, [(-.100, .296), (-.055, .300), (-.024, .318), (-.012, .352), (-.004, .42), (-.001, .510), (-.001, .5235, 0)], GREY, 0, A, **k)
    B.wrap(R_PATH, [(-.001, .5235, 0), (-.0050, .5250, 0), (-.0050, .5545, 0), (-.0005, .5560, 0)], GREY, 0, A, deep=0, **k)
    B.wrap(R_PATH, [(-.0005, .5560, 0), (-.0015, .572), (-.009, .593), (-.026, .609), (-.055, .617), (-.115, .620)], GREY, 0, A, **k)
