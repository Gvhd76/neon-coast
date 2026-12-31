"""The Pride hatchback in its Iranian finish: grey bumpers and door strips with a thin red line, amber lamps in the front
bumper, seven-pair wheel covers. Nose and front doors are the saloon's (pride131_build.py); lamps, grille, bumpers, rear
doors, quarter windows and tailgate after photographs of three hatchbacks (refs/nasim.py).
   python export.py nasim …"""
import json
import os
import nasim
import wheels
from kit import *
import pride131_build as saloon
from pride131_build import Front, cut, part_of, pocket, plate_at, flap, GREY, RAKE
from refs_cam import Photos

CAMS = json.load(open(os.path.join(HERE, 'refs/nasim_cams.json')))['cams']
D = nasim.D
WHEELS = dict(front=(1.1475, .272), rear=(-1.1475, .272), r=.272, x=.690, w=.165)
INFO = dict(arch=.60, cowl=.965 + D, L=3.565, W=1.605, H=1.450, front=1.875, rear=-1.69, hinge=[.735, .766 + D], door=[-.255 + D, .766 + D, .305, .92])
RED = hexa('#c23a2c')


def wheel(lod):
    return wheels.pride_cover(lod)


# Crop pixels of the enlarged photographs -> picture pixels.
px = dict(f1=lambda x, y: (60 + x / 3.92, 140 + y / 3.92), f2=lambda x, y: (500 + x / 4, 130 + y / 4), g1=lambda x, y: (x / 2.7, 40 + y / 2.7),
          r1=lambda x, y: (x / 3.967, 150 + y / 3.967), r2=lambda x, y: (440 + x / 3.967, 150 + y / 3.967), n2=lambda x, y: (440 + x / 3.4, 80 + y / 3.4))


def tracer(side, cams):
    ph = Photos(cams)

    def on(*pieces, step=2):
        """The line on the skin behind crop pixels, pieces of several crops of one photo one after another; a third number 0: a corner."""
        return ph.on(side, pieces[0][0][0], [(*px[k](*p[:2]), *p[2:]) for k, *pts in ((q[0], *q[1:]) for q in pieces) for p in pts], side=-1, step=step)
    return on


F_PATH = [(x, y, z + D) for x, y, z in saloon.F_PATH]
R_PATH = [(0, 0, -1.690), (.25, 0, -1.688), (.45, 0, -1.678), (.58, 0, -1.664), (.675, 0, -1.640), (.735, 0, -1.598), (.772, 0, -1.535), (.791, 0, -1.45), (.798, 0, -1.35), (.799, 0, -1.20)]
FOLD = [(z + D, y) for z, y in saloon.FOLD[:9]] + [(-1.25, .806), (-1.40, .812), (-1.50, .807)]
ARCH = dict(front=dict(swell=.007, pts=[(z + D, y) for z, y in saloon.ARCH['front']['pts']]),
            rear=dict(swell=.007, pts=[(-.806, .20), (-.808, .30), (-.836, .39), (-.880, .483), (-.930, .540), (-1.00, .578), (-1.08, .598), (-1.17, .604), (-1.26, .594), (-1.335, .568), (-1.41, .515), (-1.465, .43), (-1.485, .30), (-1.49, .20)]))
GAP = [(-1.140, 1.384), (-1.195, 1.330), (-1.249, 1.271), (-1.352, 1.150), (-1.433, 1.040), (-1.466, .985), (-1.488, .935), (-1.505, .890), (-1.517, .845), (-1.520, .806)]  # the tailgate's edge


def bumper_lamp(B, path, x0, x1, y0, y1, u=.001):
    """An amber turn signal let into the front bumper."""
    if B.lod == 2:
        return
    C = smooth_path(np.array(path, float), 240)
    p = np.array([np.interp((x0 + x1) / 2, C[:, 0], C[:, i]) for i in range(3)])
    a, b = (np.array([x, 0, np.interp(x, C[:, 0], C[:, 2])]) for x in (x0, x1))
    d = norm(b - a)
    n = np.cross(d, [0, 1.0, 0])
    n = n if n[2] > 0 else -n
    c = p * [1, 0, 1] + [0, (y0 + y1) / 2, 0] + n * u
    A, S = [d, [0, 1, 0], n], (np.linalg.norm(b - a) / 2, (y1 - y0) / 2)
    k = dict(n=5, m=3) if B.lod == 0 else dict(n=3, m=1)
    superblob(B.m['body'], c - n * .002, A, (S[0] + .005, S[1] + .005, .005), hexa('#1a1b1d'), 0, e=.22, **k)
    superblob(B.m['body'], c, A, (*S, .0075), hexa('#c4551a'), 9, e=.22, **k)
    superblob(B.m['blink'], c, A, (S[0] * .95, S[1] * .92, .0085), hexa('#ff8a1a'), 0, e=.25, n=3, m=2)


def nose(B, F, doors, cabin):
    """Bonnet, wings, lamps, the painted panel with the grille, front bumper."""
    side, hood, m, q, W, lod, on = B.side, B.hood, B.m, B.q, B.W, B.lod, F.on
    zc, low, top = side.side, side.t[0], B.top_t()
    fend = Polygon([(-1, low - 1), (zc(.75 + D, .3)[0], low - 1), *F.zy(F.gap_a), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = B.body.intersection(fend).difference(unary_union([doors, cabin]))
    # The lamp with its clear corner.
    lamp = Polygon(on(('f1', (1740, 862, 0), (1600, 866), (1550, 874), (1500, 906), (1475, 960), (1463, 1012), (1466, 1048), (1482, 1072), (1510, 1082), (1700, 1084), (1880, 1086)),
                      ('f2', (250, 1137), (340, 1132), (386, 1127), (399, 1112), (396, 1085), (375, 1035), (348, 982), (322, 942), (290, 916), (250, 906), (190, 904)), ('f1', (1740, 862, 0)), step=1.2)).buffer(0)
    seam = LineString(on(('f2', (193, 880), (186, 940), (181, 1010), (178, 1060), (177, 1160)), step=2))
    hole = B.poly(('f', (0, .7150, 0), (.176, .7150), (.296, .7120), (.318, .7055), (.321, .694), (.313, .672), (.290, .630), (.272, .6135), (.244, .6085), (.127, .6085), (0, .6085, 0)))
    lines = []
    if lod < 2:  # the panel's joints: along the bonnet, and from the lamp down to the bumper
        lines.append(LineString([side.front(x, y) for x, y in ((.0005, .7325), (.15, .7325), (.29, .7325), (.375, .7315), (.43, .7345))]).buffer(.0013, cap_style='flat'))
        lines.append(LineString([side.front(x, y) for x, y in ((.392, .600), (.388, .560))]).buffer(.0013, cap_style='flat'))
    s0 = float(np.interp(.633, side.P[:8 * side.cu, side.cv * 7, 0], side.s[:8 * side.cu]))
    sh = np.linspace(s0, side.u(8) - .004, 40)
    wide = [.0058 * .004 / np.linalg.norm(side.at((a, top))[0] - side.at((a, top - .004))[0]) for a in sh]
    shut = Polygon([(sh[0], top + .02), *zip(sh, top - np.array(wide)), (sh[-1], top + .02)]) if lod < 2 else Polygon()
    hidden = cut(B, ['f', (0, .572), (.35, .570), (.55, .560), (.66, .550)], ['s', (1.60 + D, .540), (1.46 + D, .536), (1.40 + D, .25)])
    B.dark.append(hidden)
    B.skin(front.difference(unary_union([lamp.buffer(.0006), hole, *lines, hidden, shut])))
    if lod < 2:
        panel(m['body'], side, shut.intersection(W), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.005, lip=False)
        for g in lines:
            B.recess(g.intersection(W).difference(lamp), .006)
    bonnet = hood.whole()
    line_ = [hood.top(x, z + D) for x, z in smooth([(.0012, 1.030), (.22, 1.012), (.44, .958), (.60, .840), (.655, .775)], .05)]
    strip = Polygon([(-1, line_[0][1]), *line_, (line_[-1][0], 9), (-1, 9)]).buffer(0)
    B.car.skin('body', hood, bonnet.difference(strip))
    panel(m['body'], hood, bonnet.intersection(strip), q, PAINT, 1, lift=-.0035, lip=False)
    # ---- lamps
    ind = max(polys(lamp.difference(seam.buffer(1e-5))), key=lambda p: p.centroid.x)
    B.lampbox(lamp, .055, far=(hexa('#a9b2bc'), None), wall=hexa('#b5bac0'), floor=hexa('#bfc4c9'), edge=.0045)
    if lod < 2:
        B.mirror_bowl(.385, .612, .606, .726, deep=.044, back=.008, lean=.0)
        wall = seam.buffer(.0024, cap_style='flat')
        panel(m['body'], side, wall.intersection(shrink(side, lamp, .006)), q, hexa('#6f747a'), 0, lift=-.006, lip=False)
        g = shrink(side, ind.difference(wall), .010)
        panel(m['body'], side, g, B.rough, hexa('#d3d7db'), 9, lift=-.030, lip=False)
        B.ribs(g, 9, -.012, .0011, hexa('#c7ccd1'), 9, across=False)
    # ---- grille: the painted bar with a plain oval over dark slats
    B.recess(hole, .036, wall=paint(.55), floor=hexa('#060607'), wsurf=1)
    if lod < 2:
        bar = B.poly(('f', (0, .6760, 0), (.20, .6750), (.330, .6720, 0), (.322, .6575, 0), (.20, .6600), (0, .6605, 0))).intersection(hole)
        panel(m['body'], side, bar, q, PAINT, 1, lift=-.006, depth=.014)
        if lod == 0:
            for y in (.630, .646, .690, .703):
                x1 = np.interp(y, [.61, .70], [.262, .312])
                rail(m['body'], side, [side.front(x, y) for x in np.linspace(.0012, x1, 7)], -.018, .0032, hexa('#1b1d20'), 0)
        c = side.at(side.front(.0012, .6660))[0] * [0, 1, 1] + [0, 0, .001]
        saloon.oval(B, c, 1, (.050, .030))
    # ---- bumper: a rounded top, a long face with the turn signals, a shallow slit low down
    A = (.900 + D, .240, .592, 1.0)
    k = dict(rake=RAKE['F'])
    B.wrap(F_PATH, [(-.004, .3885, 0), (.0, .43), (.0005, .500), (-.0005, .5385, 0)], GREY, 0, A, **k)
    B.wrap(F_PATH, [(-.0005, .5385, 0), (-.0045, .5400, 0), (-.0045, .5435, 0), (.0015, .5455, 0)], GREY, 0, A, deep=0, **k)
    B.wrap(F_PATH, [(.0015, .5455, 0), (.0030, .553), (-.0005, .567), (-.012, .580), (-.035, .587), (-.070, .588), (-.110, .586), (-.150, .584)], GREY, 0, A, **k)
    B.wrap(F_PATH, [(-.090, .232), (-.050, .237), (-.020, .254), (-.008, .284), (-.004, .325), (-.004, .3665, 0)], GREY, 0, A, **k)
    slit = .455
    B.wrap(F_PATH, [(-.004, .3665, 0), (-.004, .3885, 0)], GREY, 0, A, x0=slit, **k)
    B.wrap(part_of(F_PATH, slit + .01), [(-.004, .3665, 0), (-.030, .3680, 0), (-.030, .3870, 0), (-.004, .3885, 0)], hexa('#17181a'), 0, deep=0, **k)
    bumper_lamp(B, F_PATH, .468, .612, .441, .491)
    B.info['plates'] = [plate_at(B, .455, F_PATH[0][2] + .004, 1)]
    if lod < 2:
        slab(B.car.one['body'], (0, .455, F_PATH[0][2] - .006), (.55, .125, .012), GREY, 0)
        p = hood.at(hood.top(.095, 1.17 + D))[0]
        superblob(m['body'], p, [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.011, .007, .010), BLACK, 0, n=6 if lod == 0 else 2, m=4 if lod == 0 else 1)
    B.signal(zc(.944 + D, .657), (.032, .0165, .007))
    return bonnet, sh


def tail(B, on):
    """Tailgate: lamps beside it, number plate's recess with the grip over it, lock, wiper, name. Returns the gaps too."""
    side, m, lod, q = B.side, B.m, B.lod, B.q
    top = B.top_t()
    lamp = Polygon(on(('n2', (137, 1095, 0), (270, 1094), (405, 1094), (428, 1102), (436, 1128), (432, 1250), (426, 1392), (412, 1406), (250, 1427), (117, 1414, 0), (124, 1300), (137, 1095, 0)), step=1.2)).buffer(0)
    a0, b0, a1, b1 = lamp.bounds
    mid = side.back(.65, .674)[1]
    split = side.back(.6415, .62)[0]
    red = lamp.intersection(box(-99, mid, 99, 99))
    amber = lamp.intersection(box(-99, -99, split, mid))
    clear = lamp.intersection(box(split, -99, 99, mid))
    B.lampbox(lamp, .036, (('red', red), ('amber', amber), ('clear', clear)), far=(hexa('#7d1417'), red), wall=hexa('#5e1013'), floor=hexa('#4a2022'), wsurf=0, edge=.006)
    if lod < 2:
        inner = shrink(side, lamp, .008)
        for g, c in ((red, '#e0302a'), (amber, '#e8892a'), (clear, '#d9dcdf')):
            panel(m['body'], side, inner.intersection(g), B.rough, hexa(c), 9, lift=-.026, lip=False)
        B.lit('brake', inner.intersection(red), hexa('#ff1a14'), -.018)
        B.lit('blink', inner.intersection(amber).buffer(-.003), hexa('#ff8a1a'), -.014)
        B.lit('reverse', inner.intersection(clear).buffer(-.003), hexa('#f4f7ff'), -.014)
        B.ribs(inner.intersection(red), 11, -.010, .0012, hexa('#7a1216'), 0, k=8)
        for y in (.756, .728, .701):  # clear lines across the red
            rail(m['body'], side, [side.back(x, y) for x in np.linspace(.586, .700, 5)] + [side.side(z, y) for z in (-1.545, -1.526)], .0004, .0012, hexa('#d98a86'), 0)
        for g in (LineString([(a0 - 1, mid), (a1 + 1, mid)]), LineString([(split, mid), (split, b0 - 1)])):
            panel(m['body'], side, g.buffer(.0016).intersection(shrink(side, lamp, .005)), q, hexa('#3a0a0d'), 0, lift=-.0012, lip=False)
    hidden = cut(B, ['b', (0, .548), (.33, .548), (.55, .548), (.66, .548)], ['s', (-1.50, .548), (-1.40, .548), (-1.345, .53), (-1.30, .25)])
    B.dark.append(hidden)
    glass = B.uv([(14.21, 14.2), (14.205, 13.0), (14.175, 12.4), (14.13, 11.94), (14.11, 11.60), (14.13, 11.37), (14.24, 11.16), (14.50, 11.06), (14.85, 10.95), (15.11, 10.81), (15.36, 10.59), (15.62, 10.32), (15.79, 10.17), (15.90, 10.17), (15.945, 10.34), (15.95, 11.0), (15.945, 12.7), (15.94, 14.2)])
    if lod == 2:
        B.info['plates'].append(plate_at(B, .718, -1.640, -1))
        return [lamp], [], hidden, glass
    # The gap round the tailgate: over the roof, down the pillar to the lamp, on from the lamp's inner lower corner.
    roof = [(side.u(c), side.v(r)) for c, r in ((12.98, 14.0), (12.96, 13.0), (12.96, 12.2), (13.03, 11.4), (13.10, 11.05))]
    gate = LineString([(roof[0][0], 99), *roof] + [side.side(*p) for p in smooth(GAP, .008)[1:]])
    foot = LineString([side.back(.5665, y) for y in (.580, .560, .53)])
    rec = B.poly(('b', (0, .7995, 0), (.300, .7985), (.318, .792), (.325, .775), (.322, .640), (.312, .612), (.292, .6015), (0, .6005, 0)))
    grip = B.poly(('b', (0, .8330, 0), (.290, .8330), (.326, .8300), (.334, .820), (.334, .7985, 0), (.18, .7985), (0, .7985, 0)))
    rec = rec.difference(grip)
    B.recess(rec, .015, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1)
    panel(m['body'], side, grip, q, BLACK, 0, lift=.012, depth=.024)
    B.info['plates'].append(plate_at(B, .718, -1.6215, -1))
    one = B.car.one['body']
    p, _, _, n = frame(side, side.back(.292, .650))
    revolve(one, (p - n * .013) * [-1, 1, 1], n * [-1, 1, 1], [(.0165, -.001), (.0160, .005), (.011, .006), (.008, .001), (0, .001)], CHROME, 3, 14 if lod == 0 else 6)
    letters(B.car, 'body', side, 'PRIDE', .560, .845, .022, side.back, color=hexa('#4b4e53'), surf=3, wide=1.45, bold=.10)
    bits = [g.buffer(w, cap_style='flat') for g, w in ((gate, .0024), (foot, .0022))]
    for g in bits:
        B.recess(g.difference(lamp).difference(hidden).intersection(B.W), .009)
    return [lamp, rec, grip.buffer(-.004)], bits, hidden, glass


def rear_wiper(B):
    """The wiper of the rear window with its foot under the glass, the washer's nozzle at the roof's end."""
    side, one, lod = B.side, B.car.one['body'], B.lod
    if lod == 2:
        return
    at = lambda x, y, h: (lambda s: side.at(s)[0] + side.normal(s)[0] * h)(side.cast((x, y, -4), (0, 0, 1)))
    foot, elbow = at(.135, .900, .012), at(.150, .985, .020)
    superblob(one, foot, [(1, 0, 0), (0, .97, .24), (0, -.24, .97)], (.020, .030, .017), BLACK, 0, n=7 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)
    mid = at(.262, 1.165, .014)
    tube(one, [foot + [0, .012, 0], elbow, mid], .0048, BLACK, 0, 6 if lod == 0 else 4)
    blade = [at(x, y, .007) for x, y in ((.215, 1.000), (.240, 1.085), (.262, 1.165), (.288, 1.245), (.318, 1.325))]
    tube(one, blade, .0055, BLACK, 4, 5)
    s = side.cast((.002, 4, -1.205), (0, -1, 0))
    p = side.at(s)[0]
    superblob(one, p + [0, .004, -.002], [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.010, .009, .014), BLACK, 0, n=6 if lod == 0 else 2, m=3 if lod == 0 else 1)


def rear_bumper(B):
    A = (-1.1475, .272, .352, 1.0)
    k = dict(rake=RAKE['R'])
    B.wrap(R_PATH, [(-.100, .312), (-.055, .315), (-.026, .328), (-.013, .355), (-.005, .400), (-.001, .4525, 0)], GREY, 0, A, **k)
    B.wrap(R_PATH, [(-.001, .4525, 0), (-.0045, .4540, 0), (-.0045, .4570, 0), (.0005, .4585, 0), (.0010, .4885, 0)], GREY, 0, A, deep=0, **k)
    B.wrap(R_PATH, [(.0010, .4885, 0), (.0022, .4898), (.0022, .4962), (.0010, .4975, 0)], RED, 0, (A[0], A[1], .400, 1), deep=0, **k)
    B.wrap(R_PATH, [(.0010, .4885, 0), (.0010, .5120, 0), (-.0030, .5150, 0), (-.0030, .5180, 0)], GREY, 0, A, deep=0, **k)
    for path, x0, end in ((part_of(R_PATH, .565), 0, ((-.050, .5815), (-.070, .5890))), (R_PATH, .565, ((-.044, .5765),))):  # (under the lamps its top reaches less far in)
        B.wrap(path, [(-.0030, .5180, 0), (-.0015, .5215), (-.008, .5330), (-.026, .5580), *end], GREY, 0, A, x0=x0, **k)


def strips(B, z0):
    """Black strips along the doors, each with a red line; the sill under the doors."""
    side, lod = B.side, B.lod
    y = lambda z: np.interp(z, [-1.0, -.28, .93], [.538, .523, .512])
    for part, a, b in (('body', z0, -.288), ('door', -.276, .728)):
        B.strip(['s', *[(z, float(y(z))) for z in np.linspace(a, b, 8)]], .036, .009, part=part, color=hexa('#1e2023'))
        if lod < 2:
            B.strip(['s', *[(z, float(y(z)) + .004) for z in np.linspace(a + .012, b - .012, 8)]], .0065, .0100, part=part, color=RED)
    zs = np.linspace(z0 + .02, .835 + D, 12)
    g = Polygon([side.side(z, .3025) for z in zs] + [side.side(z, .246) for z in zs[::-1]]).buffer(0).difference(B.arch.buffer(.002))
    panel(B.m['body'], side, g, B.q if lod else Quality(.2, .04, .16, .0015, 2), PAINT, 1, lift=.004, depth=.010, lip=lod < 2)


def build(lod):
    B = Body(lod, nasim.charts(), WHEELS, c1=16)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .92, .52 + D
    side, m, q, W = B.side, B.m, B.q, B.W
    zc = side.side
    B.arches(**ARCH)
    top = B.top_t()
    # ---- the fold along the side
    if lod == 0:
        side.close = .0006
        B.crease([['s', *FOLD]], .0016, .007, (.25, .06), beside=(-.075, -.050, -.030, -.018, .018, .034, .050, .068))
    else:
        B.crease([['s', *FOLD]], .0016, .016, (.25, .06))
    line = B.line([['s', *FOLD]], .03)
    d, _ = distance(side, line)
    X = np.meshgrid(side.s, side.t, indexing='ij')[0]
    a, b = sorted((line[0][0], line[-1][0]))
    side.push(np.interp(X, [a - .02, a + .55, b - .10, b + .01], [0, 1, 1, .1]) * .0095 * (np.exp(-np.hypot(d, .004) / .060) - .32))
    if lod == 0:  # rings of points round the wheel arches
        for z0 in (1.1475, -1.1475):
            for d in (.020, .042, .066, .092):
                ring_ = [zc(z0 + (.334 + d) * np.cos(t), .272 + (.334 + d) * np.sin(t)) for t in np.linspace(.12, np.pi - .12, 21)]
                side.creases.append([p for p in ring_ if side.at(p)[0][1] < np.interp(-side.at(p)[0][2], [-z for z, _ in FOLD], [y for _, y in FOLD]) - .080 for _ in (0, 1)])
    body = B.body
    # ---- doors
    gap_b = [(z + D, y) for z, y in [(-.258, .305), (-.258, .40), (-.257, .55), (-.256, .70), (-.255, .80), (-.256, .87), (-.262, .935), (-.280, 1.05), (-.300, 1.20), (-.318, 1.371)]]
    F = Front(B, gap_b, .305, D)
    F.on = tracer(side, CAMS)
    front_door = F.door
    rear_line = [(-.318 + D, 1.371), (-.60, 1.371), (-.86, 1.369), (-.955, 1.366, 0), (-1.02, 1.250), (-1.085, 1.120), (-1.140, 1.005), (-1.172, .935), (-1.192, .890), (-1.200, .862), (-1.188, .825), (-1.172, .785), (-1.163, .70), (-1.155, .627, 0), (-1.08, .620), (-1.00, .600), (-.930, .559), (-.878, .492), (-.848, .410), (-.820, .340), (-.804, .306, 0)]
    rear_door = Polygon(F.zy(gap_b) + F.zy(rear_line) + F.zy([(-.804, .306), (-.5, .305), (gap_b[0])])).buffer(0)
    doors = unary_union([front_door, rear_door])
    cabin = box(side.u(8), top, side.u(16), side.t[-1])
    screen = F.windscreen()
    quarter = Polygon(F.zy([(-.962, 1.357, 0), (-1.02, 1.360), (-1.068, 1.352), (-1.098, 1.330), (-1.225, 1.172), (-1.350, 1.010), (-1.384, .955), (-1.378, .943), (-1.350, .939), (-1.27, .939), (-1.188, .939, 0), (-1.150, 1.010), (-1.085, 1.145), (-1.02, 1.268), (-.962, 1.357, 0)])).buffer(0).difference(rear_door.buffer(.003))
    win_f = F.window
    win_r = Polygon(F.zy([(-.348, .932, 0), (-.396, 1.3375, 0), (-.62, 1.337), (-.930, 1.332, 0), (-1.02, 1.162), (-1.142, .941, 0), (-.348, .932, 0)])).buffer(0).intersection(rear_door.buffer(-.012))
    sail, pillar_ = F.sail, F.pillar.intersection(doors)
    bar = LineString(F.zy([(-.855, .93), (-.868, 1.00), (-.905, 1.18), (-.945, 1.36)])).buffer(.0085, cap_style='flat')
    hood_, sh = nose(B, F, doors, cabin)
    tail_o, bits, hidden, back = tail(B, F.on)
    fend = Polygon([(-1, side.t[0] - 1), (zc(.75 + D, .3)[0], side.t[0] - 1), *F.zy(F.gap_a), (side.u(8), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([doors, cabin]))
    shell = body.difference(unary_union([front, doors, screen, back, quarter, *tail_o, *bits, hidden]))
    e, b = side.u(16), side.t[7 * side.cv]  # (under the rear window the skin goes on over the edge without a joint)
    B.skin(shell, open_at=lambda c: (side.at(c)[:, 0] < 2e-4) | ((c[:, 0] > e - .012) & (np.abs(c[:, 1] - b) < .005)) | ((np.abs(c[:, 0] - e) < .005) & (c[:, 1] > b - .012)))
    if lod < 2:  # the black seal over the doors
        drip = LineString(F.zy(F.gutter[1:]) + F.zy(rear_line[:4])).buffer(.0075, cap_style='flat').difference(doors.buffer(.0005)).intersection(shell)
        panel(m['body'], side, drip, q, BLACK, 0, lift=.0014, lip=False)
    u = side.u
    B.weld(side, box(sh[-1], top - .012, u(8) + .001, top + .01).difference(unary_union([screen, front_door])))
    B.weld(side, box(u(8) - .001, top - .012, u(8.6), screen.bounds[1] - .004).difference(unary_union([screen, front_door])))
    # ---- glass and doors
    cowl = B.uv([(8.0, 11.12, 0), (8.12, 11.12, 0), (8.12, 14.3, 0), (8.0, 14.3, 0), (8.0, 11.12, 0)]).difference(screen.buffer(-.002))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=.0012, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    B.screen(screen, .018)
    B.screen(back, .020, style='rubber')
    B.screen(quarter, .017, style='rubber')
    hf, hr = flap(B, 'door', -.062 + D, .846), flap(B, 'body', -.985, .850)
    B.door('front', front_door, win_f, [front_door.difference(sail)], sail, hole=hf)
    B.door('rear', rear_door, win_r, polys(rear_door.difference(bar).buffer(-.0001)), hole=hr)
    if lod < 2:
        for part, d in (('door', front_door), ('body', rear_door)):
            g = pillar_.intersection(d.buffer(-.004)).difference(unary_union([win_f, win_r]).buffer(.004))
            panel(m[part], side, g, q, hexa('#0b0c0d'), 0, lift=.0014, lip=False)
        panel(m['door'], side, F.corner, q, BLACK, 0, lift=.005, depth=.012)
    B.inside_rear(-.68, -.42, .66, .78)
    if lod == 0:
        p, _, _, n = frame(side, zc(-.175 + D, .852))
        revolve(m['door'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
    B.shelf(-.96, -1.50, .905, .915)
    B.openings(front_door, rear_door.difference(Polygon([zc(-1.1475 + .390 * np.cos(t), .272 + .390 * np.sin(t)) for t in np.linspace(-.2, np.pi, 30)]).buffer(0)))  # (not into the wheel's housing)
    B.linings([front_door, rear_door, quarter], [screen, back], cabin, (.97, .42), skip=box(side.u(15.4), top - .02, side.u(16) + .02, side.v(11.3)))
    strips(B, -.852)
    rear_bumper(B)
    rear_wiper(B)
    if lod < 2:  # filler flap on the left rear wing, with its lock (its place is the saloon's: no photograph shows this side)
        fl = Polygon([zc(z, y) for z, y in ((-1.285, .652), (-1.430, .654), (-1.430, .764), (-1.285, .766))]).buffer(-.014).buffer(.014, quad_segs=3)
        M = Mesh()
        panel(M, side, fl.buffer(.0022).difference(fl), q, hexa('#26282b'), 0, lift=.0009, lip=False)
        B.car.one['body'].merge(M)
        p, _, _, n = frame(side, zc(-1.405, .708))
        revolve(B.car.one['body'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14 if lod == 0 else 6)
        path = [(-.350, .285, -1.40), (-.350, .284, -1.63)]  # exhaust: a flat, wide mouth
        tube(B.car.one['body'], path, .017, hexa('#5e6166'), 3, 8 if lod == 0 else 5)
        slab(B.car.one['body'], (-.350, .284, -1.628), (.076, .032, .060), hexa('#5a5d62'), 3)
        slab(B.car.one['body'], (-.350, .284, -1.6585), (.066, .022, .002), hexa('#0a0a0b'), 0)
    saloon.door_mirror(B, D)
    B.under([(-1.60, .50), (-1.52, .60), (-1.49, .48), (-.82, .48), (-.80, .74), (.78, .74), (.80, .48), (1.485, .48), (1.505, .66), (1.635, .55), (1.695, .28)], wall=.93 + D, wall_y=.90, low=.235, deep=dict(rear=.05), ends=dict(front=(.20, .20), rear=(.225, .262)))
    saloon.extras(B, D, (.858 + D, -1.478))
    return B.car, side
