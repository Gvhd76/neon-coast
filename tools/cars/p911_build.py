"""The Porsche 911 Carrera S of 2005-08 (997): one skin traced on six photographs of five cars (refs/p911.py): upright oval lamps
in the crowns of the wings, lamps and air inlets in one line along the bumper, wide hips, the vents of the engine in its lid.
The maker's signs are left out: a plain shield and plain rings stand in their place.
   python export.py p911 …"""
import numpy as np
import shapely
import p911
import wheels
from kit import *
from hyundai_build import handle_oval, mesh_lines
from p206_build import other
from renault5_build import plate
from surface import quiet

WHEELS = dict(front=(1.25, .325), rear=(-1.10, .325), r=.325, x=.735, w=.225, rear_x=.750, rear_w=.285)
INFO = dict(arch=.62, cowl=.97, L=4.427, W=1.808, H=1.30, front=2.226, rear=-2.201, hinge=[.805, .795], door=[-.52, .77, .262, .845])
# ---- places (z, y) on the side
F_ARCH = [(1.600, .16), (1.588, .335), (1.555, .47), (1.488, .570), (1.400, .628), (1.275, .656), (1.145, .636), (1.020, .562), (.935, .45), (.892, .325), (.878, .16)]
R_ARCH = [(-.690, .16), (-.722, .30), (-.746, .42), (-.800, .53), (-.905, .622), (-1.050, .672), (-1.190, .668), (-1.300, .624), (-1.378, .545), (-1.425, .437), (-1.447, .325), (-1.462, .23), (-1.478, .16)]
GAP_A = [(.742, .265), (.757, .40), (.763, .50), (.767, .60), (.757, .70), (.732, .755), (.690, .797), (.640, .8165)]
GAP_B = [(-.225, .270), (-.335, .330), (-.420, .45), (-.487, .58), (-.512, .65), (-.523, .73), (-.510, .80), (-.460, .8455)]
WINDOW = [(.602, .8185, 0), (.50, .8315), (.39, .8385), (.20, .8385), (0, .8385), (-.20, .842), (-.424, .8475, 0), (-.463, .994), (-.512, 1.150, 0), (-.40, 1.168), (-.25, 1.180), (-.10, 1.182), (.02, 1.174), (.11, 1.151), (.205, 1.107), (.305, 1.047), (.40, .978), (.455, .925), (.530, .868), (.602, .8185, 0)]
QUARTER = [(-.496, .8605, 0), (-.60, .8565), (-.75, .8590), (-.87, .866), (-1.0, .876), (-1.08, .884), (-1.14, .8945), (-1.170, .911), (-1.158, .938), (-1.10, .979), (-1.0, 1.022), (-.90, 1.056), (-.75, 1.096), (-.60, 1.131, 0), (-.538, .989), (-.496, .8605, 0)]
SCREEN = [(.0015, .8635, .985, 0), (.20, .8595, .965), (.35, .8505, .918), (.48, .8375, .868), (.575, .8265, .805), (.640, .8185, .730), (.667, .8265, .672), (.672, .845, .640), (.664, .885, .590), (.650, .945, .523), (.634, 1.00, .463), (.622, 1.05, .411), (.604, 1.10, .354), (.580, 1.135, .300), (.545, 1.156, .272), (.48, 1.166, .272), (.35, 1.181, .286), (.18, 1.189, .300), (.0015, 1.192, .305, 0)]
BACK = [(.0015, 1.178, -.898, 0), (.18, 1.174, -.893), (.34, 1.163, -.876), (.43, 1.149, -.866), (.473, 1.130, -.880), (.489, 1.095, -.965), (.501, 1.050, -1.120), (.503, 1.00, -1.275), (.492, .955, -1.400), (.478, .934, -1.462), (.455, .9335, -1.498), (.40, .9375, -1.520), (.28, .9415, -1.540), (.0015, .9435, -1.557, 0)]
LAMP = [(.505, .572, 1.857), (.482, .620, 1.785), (.508, .668, 1.708), (.545, .701, 1.643), (.590, .720, 1.603), (.645, .7215, 1.603), (.691, .688, 1.637), (.707, .630, 1.680), (.693, .572, 1.741), (.655, .527, 1.817), (.605, .516, 1.866), (.552, .530, 1.883), (.505, .572, 1.857)]
TAIL = [(.800, .695, -1.605, 0), (.802, .648, -1.682), (.793, .622, -1.735), (.745, .6185, -1.845), (.614, .6175, -1.982), (.492, .618, -2.040), (.456, .627, -2.044), (.449, .661, -2.009), (.468, .705, -1.948), (.475, .734, -1.905, 0), (.618, .733, -1.834), (.750, .7125, -1.712), (.800, .695, -1.605, 0)]
BLACKISH = hexa('#17181a')
UP, OUT = 1.045, 1.018  # from the photographs' measure to the published height over the hubs, and width


def wheel(lod):
    return wheels.carrera_alloy(lod)


def true(P):
    """From the measure of the photographs (whose scale came from the wheelbase alone) to the published length, width and height."""
    P = np.array(P, float)
    z = np.abs(P[..., 2])
    P[..., 0] *= OUT
    P[..., 1] += np.maximum(P[..., 1] - .327, 0) * (UP - 1)
    P[..., 2] += np.sign(P[..., 2]) * .026 * np.clip((z - 1.35) / .75, 0, 1.2) ** 1.5
    return P


ease = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))


def line3(B, pts, step=.02):
    return smooth([(*B.side.near(p[:3]), *p[3:]) for p in pts], step)


def across(B, pts, step=.02):
    """A field that reaches over the middle of the car: its line, then straight on past the edge."""
    L = line3(B, pts, step)
    e = -.05 if L[0][0] < B.side.s[-1] / 2 else B.side.s[-1] + .05
    return Polygon([(e, L[0][1]), *L, (e, L[-1][1])]).buffer(0)


def above(B, pts, step=.02):
    """The same for a field of the cabin (windscreen, rear window)."""
    L = line3(B, pts, step)
    t = B.side.t[-1] + .05
    return Polygon([(L[0][0], t), *L, (L[-1][0], t)]).buffer(0).intersection(B.W)


def tie(B, n):
    """The last n rows of points of a crease: their triangles' edges must run along them too."""
    side = B.side
    rows = [[tuple(p) for p in r] for r in side.creases[-n:]]
    side.tied += rows
    if B.q.small >= .035:  # (a coarse skin takes every other point of a row)
        side.creases[-n:] = [[p for p in r for _ in (0, 1)] for r in rows]


def shape(B):
    """Lips round the wheels, rows of points along the shoulder, over the hips and round the bumpers."""
    side, lod, zc = B.side, B.lod, B.side.side
    side.creases = getattr(side, 'creases', [])
    side.tied = []
    for k in (F_ARCH, R_ARCH):  # the wheel openings' edges swell a little
        d, _ = distance(side, [zc(*p) for p in smooth(k, .03) if p[1] > .25])
        side.push(.004 * np.exp(-((d - .012) / .020) ** 2) * np.clip((side.P[..., 1] - .25) / .14, 0, 1))
    P = side.P  # the seat of the number plate is flat
    side.push(-.034 * ease((.34 - P[..., 0]) / .20) * ease((P[..., 1] - .300) / .035) * ease((.500 - P[..., 1]) / .05) * (P[..., 2] > 1.9))
    side.push(-.017 * np.exp(-(side.P[..., 0] / .17) ** 2) * ease((side.P[..., 1] - .300) / .035) * ease((.500 - side.P[..., 1]) / .05) * (side.P[..., 2] > 1.9))
    if lod == 0:
        side.close = .0006
    if lod < 2:  # the edge of the skirt under the door
        B.crease([['s', (.86, .236), (.70, .230), (.40, .222), (.0, .220), (-.35, .224), (-.62, .232)]], .0085, .009, (.04, .04), beside=(-.022, -.036), step=.03, pitch=(.04, .10)[lod], near=True)
        tie(B, 7)
    if lod < 2:
        for k, z0 in ((F_ARCH, 1.25), (R_ARCH, -1.10)):
            R = np.array([p for p in smooth(k, .03) if p[1] > .25])
            o = norm(R - [z0, .30])
            for w in (.012, .030, .055, .090) if lod == 0 else (.030,):
                side.creases.append([q for q in map(lambda p: zc(*p), R + o * w) if not quiet(side, q) for _ in (0, 1)])
        w_ = (.03, .08)[lod]
        us = np.arange(np.ceil(side.u(4.6) / w_), side.u(23.6) / w_) * w_
        for v_ in ((5.45, 5.75, 6.0, 6.2, 6.4, 6.56, 6.70, 6.82, 6.93) if lod == 0 else (5.75, 6.25, 6.62, 6.88)):
            row = [(a_, float(side.v(v_))) for a_ in us if lod == 0 or a_ > side.u(9.7)]
            P_ = side.at(row)
            hoop = np.minimum(np.hypot(P_[:, 2] - 1.25, P_[:, 1] - .31), np.hypot(P_[:, 2] + 1.10, P_[:, 1] - .31))
            side.creases.append([r_ for r_, h_ in zip(row, hoop) if h_ > .46 for _ in range(lod + 1)])
            if lod == 1:
                on = hoop > .46
                for e in np.split(np.arange(len(row)), np.nonzero(np.diff(on.astype(int)))[0] + 1):
                    if on[e[0]] and len(e) > 1:
                        side.tied.append([row[i] for i in e])
        if lod == 1:  # (over the lamp the wing bends sharply: rows of its own)
            for v_ in (5.5, 5.9, 6.25, 6.55, 6.8):
                row = [(a_, float(side.v(v_))) for a_ in np.arange(np.ceil(side.u(4.4) / .07), side.u(9.6) / .07) * .07]
                side.creases.append([r_ for r_ in row for _ in (0, 1)])
                side.tied.append(row)
        band = lambda us, vs: [side.creases.append([(a_, float(side.v(v_))) for a_ in us for _ in range(lod + 1)]) for v_ in vs]
        w_ = (.035, .09)[lod]
        band(np.arange(side.u(13.5), side.u(18.95), w_), (7.35, 7.75, 8.25, 8.8, 9.3, 9.8, 10.3, 10.7) if lod == 0 else (7.6, 8.8, 10.0))
        band(np.arange(side.u(20.6), side.s[-1] - .004, w_), (3.2, 3.6, 3.95, 4.25, 4.5, 4.75, 4.98) if lod == 0 else (3.4, 4.0, 4.6))
        band(np.arange(.004, side.u(5.4), w_), (3.6, 4.0, 4.3, 4.6, 4.9, 5.2, 5.6, 6.0, 6.4, 6.75) if lod == 0 else (4.0, 4.6, 5.2, 6.0, 6.6))


def build(lod):
    B = Body(lod, p911.charts(), WHEELS, belt=p911.BELT, c0=p911.C0, c1=p911.C1)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .845, .44
    side, hood, boot, m, q, W, one = B.side, B.hood, B.boot, B.m, B.q, B.W, B.car.one['body']
    zc, top, u, v, low = side.side, B.top_t(), side.u, side.v, side.t[0]
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    B.arches(front=dict(swell=0, pts=F_ARCH), rear=dict(swell=0, pts=R_ARCH))
    shape(B)
    body = B.body
    # ---- outlines
    foot = [(-.225, .270), (.05, .262), (.40, .260), (.742, .265)]
    dlo = Polygon(zy(WINDOW)).buffer(0)
    up = [p for p in WINDOW[8:-2]]  # over the window the door ends at the seal
    door = Polygon(zy(GAP_A) + zy([(z + .006, y + .0065) for z, y, *_ in up[::-1]]) + zy(GAP_B[::-1]) + zy(foot)).buffer(0)
    door = max(polys(door), key=lambda g: g.area)
    quarter = Polygon(zy(QUARTER)).buffer(-.004).buffer(.004)
    sail = Polygon(zy([(.420, .78, 0), (.420, 1.05, 0), (.72, 1.05, 0), (.72, .78, 0), (.420, .78, 0)])).buffer(0)
    cabin = box(u(B.c0), top, u(B.c1), side.t[-1])
    screen, back = above(B, SCREEN), above(B, BACK)
    cowl = B.uv([(9.0, 9.3, 0), (9.06, 9.8, 0), (9.06, 14.3, 0), (9.0, 14.3, 0), (9.0, 9.3, 0)]).difference(unary_union([screen, door]))
    e0, e1, end = u(p911.C1), u(p911.CORNER), side.s[-1]
    nose_o = nose(B)
    lamp, rear_o = tail(B)
    fend = Polygon([(-1, low - 1), (zc(.70, .3)[0], low - 1), *zy(GAP_A), (u(B.c0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([door, box(u(B.c0), top, 99, 99)]))
    B.skin(front.difference(unary_union(nose_o)))
    pull = NONE
    if lod < 2:
        c = np.array(zc(-.367, .672))
        pull = Polygon([(c[0] + .112 * np.cos(a), c[1] + .041 * np.sin(a) * (1 + .15 * np.cos(a))) for a in np.linspace(0, 2 * np.pi, 36 if lod == 0 else 14, endpoint=False)])
    shell = body.difference(unary_union([front, door, screen, back, cowl, quarter, lamp, *rear_o]))
    B.skin(shell, open_at=lambda c: side.at(c)[:, 0] < 2e-4)
    if lod < 2:
        B.weld(side, box(u(B.c0) - .001, top - .012, u(B.c0 + .55), screen.bounds[1] - .003).difference(unary_union([screen, door, cowl])))
        # joint of the wing and the pillar: from the corner of the door to the bonnet
        j = LineString(line3(B, [(.700, .8165, .660), (.672, .813, .700), (.640, .806, .752)])).buffer(.0016, cap_style='flat')
        panel(m['body'], side, j.intersection(W).difference(unary_union([screen, door])), q, BLACK, 0, lift=.0006, lip=False)
    # ---- bonnet, the black strip before the screen
    hw = hood.whole()
    L = [hood.top(*p) for p in smooth([(.0012, 1.046), (.20, 1.026), (.36, .972), (.48, .912), (.560, .860), (.612, .806)], .05)]
    strip = Polygon([(-1, L[0][1]), *L[1:], (L[-1][0] + .05, L[-1][1] + .02), (L[-1][0] + .05, 9), (-1, 9)]).buffer(0)
    B.car.skin('body', hood, hw.difference(strip))
    panel(m['body'], hood, hw.intersection(strip), q, BLACK, 0, lift=-.004, lip=False)
    engine(B)
    panel(m['body'], side, cowl, q, BLACK, 0, lift=-.0005, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], v(13.5)))[0][2]), 3)]
    B.screen(screen, .022)
    B.screen(back, .030)
    B.screen(quarter, .014, style='rubber')
    # ---- doors: panes without a steel frame, a rubber all round
    B.door('front', door, dlo, [door.difference(sail)], sail, hole=pull if lod < 2 else None, pane_in=.012, slim=True)
    # (The pillar behind the door's window is black from belt to roof.)
    post = Polygon(zy([(-.426, .8475, 0), (-.464, .994), (-.514, 1.150, 0), (-.598, 1.131, 0), (-.538, .989), (-.494, .8605, 0), (-.426, .8475, 0)])).buffer(0)
    fine = Quality(.16, .05, .2, .002, 1)
    panel(m['door'] if lod < 2 else m['body'], side, post.intersection(door.buffer(-.003)).difference(dlo.buffer(-.003)), fine if lod < 2 else q, BLACK, K['gloss'], lift=.0026 if lod < 2 else .004, lip=False)
    panel(m['body'], side, post.difference(unary_union([door.buffer(.003), quarter])), fine if lod < 2 else q, BLACK, K['gloss'], lift=.0026 if lod < 2 else .004, lip=False)
    if lod < 2:
        handle_oval(B, pull, (-.367, .678), (.104, .0150, .0080), (-.446, .652))
        panel(m['door'], side, dlo.intersection(sail).intersection(door.buffer(-.005)), q, BLACK, 0, lift=.003, depth=.010)
        card = Polygon(zy([(-.500, .40, 0), (-.500, .835, 0), (-1.12, .855, 0), (-1.12, .70, 0), (-.80, .64, 0), (-.70, .40, 0), (-.500, .40, 0)]))
        panel(m['body'], side, card.intersection(W), Quality(.2, .07, .3, .004), hexa('#3a3936'), K['soft'], lift=-.050, lip=False, back=True)
        # ---- the oval filler flap on the right wing
        M = Mesh()
        c, fq = np.array(side.near((.765, .750, 1.062))), Quality(.12, .03, .14, .0008, 1) if lod == 0 else q
        oval_ = lambda d: Polygon([c + [(.100 + d) * np.cos(a), (.060 + d) * np.sin(a)] for a in np.linspace(0, 2 * np.pi, 34 if lod == 0 else 14, endpoint=False)])
        panel(M, side, oval_(.0014).difference(oval_(-.0014)), fq, hexa('#0d0e0f'), 0, lift=.0009, lip=False)
        other(B, M)
    B.shelf(-.92, -1.44, .80, .905)
    B.openings(door, deep=.045)
    B.linings([door, quarter], [screen, back], cabin, (.90, .45), skip=unary_union([box(u(17.2), top - .02, e0 + .02, v(11.5)), box(u(15.9), v(6.6), u(17.5), v(9.5))]))
    B.gaps([door])
    # ---- mirrors on their feet
    c = np.array([.832, .888, .362])
    B.mirror(c, (.108, .056, .062), turn=.34, color=PAINT, surf=1, n0=12, e=.72, back=.022)
    if lod < 2:
        k = dict(n=9, m=6) if lod == 0 else dict(n=4, m=3)
        superblob(m['door'], [.742, .840, .470], [(.80, .52, -.30), (-.50, .85, .1), (.31, .07, .95)], (.055, .026, .034), PAINT, 1, e=.6, **k)
        superblob(m['door'], [.722, .812, .505], [(.35, .93, -.1), (-.90, .36, .25), (.27, 0, .96)], (.040, .014, .042), BLACK, 0, e=.6, **k)
    B.under([(-2.04, .45, .245), (-1.94, .56, .215), (-1.70, .68, .19), (-1.50, .72, .175), (-1.48, .46, .16), (-.69, .46), (-.67, .72), (.86, .72), (.89, .44), (1.60, .44), (1.62, .68), (1.80, .58), (1.95, .44), (2.05, .20)], wall=.83, wall_y=.79, low=.150, deep=dict(rear=.03), ends=dict(front=(.155, .165), rear=(.170, .165)))
    if lod == 0:
        B.wipers(((.55, .05, (.42, .850, .945)), (-.02, -.50, (-.10, .858, 1.030))), (.87, 1.0), y0=.892, rise=.020)
        for s in (-1, 1):  # washer jets of the lamps
            p, _, _, n = frame(side, side.near((.579, .510, 1.897)))
            superblob(one, (p + n * .002) * [s, 1, 1], np.eye(3), (.009, .0045, .007), hexa('#b9bcc0'), 9, n=4, m=2, e=.8)
    finish(B)
    return B.car, side


def finish(B):
    """Everything on to the published measure."""
    for d in (B.car.m, B.car.one):
        for M in d.values():
            M.pos = [true(p) for p in M.pos]
    if 'mirror' in INFO:
        a, b = np.array(INFO['mirror']).T
        INFO['mirror'] = [[round(float(x), 3), round(float(y), 3)] for x, y in zip(true(a), true(b))]
    for p in INFO['plates']:
        _, y, z = true([0, p['y'], p['z']])
        p.update(y=round(float(y), 4), z=round(float(z), 4))


def slats(ch, r, z, x1, half, n=22):
    """A slot across the lid, pointed at its ends: x1 how far out it reaches, half its height along the lid."""
    xs = np.r_[0, np.linspace(0, 1, n)[1:] ** .8 * x1]
    zc = lambda x: z + r * (x / x1) ** 2
    w = lambda x: half * np.sqrt(np.clip(1 - (x / x1) ** 8, 0, 1)) * (1 - .25 * (x / x1) ** 2)
    a = [ch.top(max(x, .0012), zc(x) + w(x)) for x in xs]
    b = [ch.top(max(x, .0012), zc(x) - w(x)) for x in xs]
    a[0], b[0] = (-.05, a[0][1]), (-.05, b[0][1])
    return Polygon(a + b[::-1]).buffer(0).intersection(ch.whole())


def engine(B):
    """The lid over the engine: the third brake lamp in its slot, the vents with a fin over each, the joint of their panel, the name."""
    ch, m, lod, q = B.boot, B.m, B.lod, B.q
    n = 22 if lod == 0 else 8
    eye = slats(ch, .024, -1.652, .395, .0115, n)
    vents = [slats(ch, .026, z, x, .0098, n) for z, x in ((-1.7145, .364), (-1.7655, .358), (-1.8165, .349), (-1.8680, .338))]
    if lod == 2:
        B.car.skin('body', ch, ch.whole())
        for g in (eye, *vents):
            panel(m['body'], ch, g, q, hexa('#08090a'), 0, lift=.004, lip=False)
        return
    J = [ch.top(*p) for p in smooth([(.455, -1.668), (.438, -1.700), (.432, -1.790), (.418, -1.850), (.392, -1.880), (.33, -1.898), (.17, -1.921), (.0012, -1.930)], .03)]
    joint = LineString([*J, (-.05, J[-1][1])]).buffer(.0026, cap_style='flat').intersection(ch.whole())
    B.car.skin('body', ch, ch.whole().difference(unary_union([eye, joint, *vents])))
    dark = hexa('#070708')
    for g, deep, floor in ((eye, .016, dark), (joint, .010, BLACK), *[(g, .024, dark) for g in vents]):
        r = shrink(ch, g, 0)
        for e in polys(r):
            lips(m['body'], ch, ring(tidy(e, q)), 1, 0, deep, PAINT if g is not joint else BLACK, 1 if g is not joint else 0, 1)
        panel(m['body'], ch, r, B.rough, floor, 0, lift=-deep, lip=False)
    light = eye.intersection(box(-9, -99, ch.top(.215, -1.65)[0], 99)).buffer(-.002)
    panel(m['body'], ch, light, q, hexa('#5a1013'), K['red'], lift=-.004, lip=False)
    panel(m['brake'], ch, light.buffer(-.001), q, hexa('#ff1a14'), 0, lift=-.003, lip=False)
    # Behind every vent the lid rises to a rounded fin.
    for z, x in ((-1.7145, .364), (-1.7655, .358), (-1.8165, .349), (-1.8680, .338)):
        for s in (-1, 1):
            xs = np.linspace(0, x * .97, 12 if lod == 0 else 5)
            P = []
            for a in xs:
                st = ch.top(max(a, .0012), z + .026 * (a / x) ** 2 + .0125)
                P.append((ch.at(st)[0] + ch.normal(st)[0] * .0008) * [s if a > .0012 else 0, 1, 1])
            tube(B.car.one['body'], P, [.0042 * (1 - .6 * (a / x) ** 6) for a in xs], PAINT, 1, 6 if lod == 0 else 4)
    if lod == 0:
        look = lambda x, y: ch.top(x, float(np.interp(y, [.654, .743, .805], [-2.068, -1.95, -1.85])))
        letters(B.car, 'body', ch, '911', 0, .684, .034, look, wide=1.25, bold=.13, color=hexa('#c9ccd0'), rear=True)


def nose(B):
    """The upright lamps, the narrow lamps in the bumper, the inlets with their blades, the middle opening, side lamps and joints."""
    side, m, q, lod, one, W = B.side, B.m, B.q, B.lod, B.car.one['body'], B.W
    top, near = B.top_t(), side.near
    lamp = Polygon(line3(B, LAMP, .012)).buffer(0).intersection(box(-9, -99, 99, top - (.0045 if lod < 2 else 0)))
    lamp = max(polys(lamp), key=lambda g: g.area)
    low = Polygon(line3(B, [(.452, .380, 2.074), (.476, .430, 2.049), (.498, .443, 2.026), (.595, .4445, 1.943), (.696, .443, 1.824), (.709, .435, 1.810), (.699, .393, 1.827), (.676, .3715, 1.857), (.592, .371, 1.956), (.500, .3745, 2.042), (.452, .380, 2.074)], .012)).buffer(0)
    inlet = Polygon(line3(B, [(.369, .282, 2.104), (.392, .333, 2.097), (.450, .3415, 2.068), (.520, .339, 2.026), (.598, .331, 1.945), (.612, .298, 1.925), (.597, .236, 1.925), (.558, .2135, 1.955), (.430, .2255, 2.063), (.385, .243, 2.089), (.369, .282, 2.104)], .012)).buffer(0)
    mouth = B.poly(('f', (0, .336, 0), (.15, .336), (.215, .3335), (.290, .324), (.317, .305), (.314, .278), (.292, .247), (.257, .229), (.15, .224), (0, .223, 0)))
    if lod == 2:
        for g in (inlet, mouth):
            panel(m['body'], side, g, q, hexa('#0c0d0e'), 0, lip=False)
        panel(m['body'], side, low, q, hexa('#aeb5bb'), 9, lift=.004, lip=False)
        B.lampbox(lamp, .06, far=(hexa('#c9d0d6'), None))
    else:
        # The headlamp: a clear cover over a grey ring, a large bowl low on the inside, a lens in its own ring high on the outside.
        B.lampbox(lamp, .066, far=(hexa('#c9d0d6'), None), seal=BLACK, wall=hexa('#aab0b6'), floor=hexa('#8f969d'), wsurf=9, edge=.0040)
        inner = shrink(side, lamp, .0045)
        panel(m['body'], side, inner.difference(inner.buffer(-.0165)), q, hexa('#9aa1a7'), 9, lift=-.010, depth=.030)
        big, small = ((26, 5), (20, 3)) if lod == 0 else ((12, 2), (9, 2))

        def seat(p, back, lean):  # (behind the slanting cover, turned partly towards it)
            p, _, _, n = frame(side, near(p))
            return p - n * back, norm(n * lean + np.array([0, .10, 1 - lean]))
        c, ax = seat((.580, .590, 1.80), .034, .55)
        bowl(m['body'], c, ax, .060, .034, hexa('#e6eaed'), 9, segs=big[0], rings=big[1])
        revolve(m['body'], c, ax, [(.0665, -.030), (.0650, .001), (.0600, .002)], hexa('#b9bfc5'), 9, big[0])
        revolve(m['body'], c, ax, [(.022, -.018), (.020, .002), (.012, .006), (0, .007)], hexa('#c9cfd4'), 3, small[0])
        revolve(m['lights'], c - ax * .012, ax, [(.052, 0), (.030, -.010), (.024, -.012)], hexa('#fff6e2'), 8, small[0])
        revolve(m['glare'], c, ax, [(.052, .002), (.024, .009), (0, .011)], hexa('#fff4dc'), 0, 14)
        c, ax = seat((.622, .662, 1.675), .026, .55)
        revolve(m['body'], c, ax, [(.058, -.026), (.0555, .003), (.050, .005), (.045, -.003), (.040, -.010)], hexa('#c2c8cd'), 9, big[0])
        revolve(m['body'], c, ax, [(.0405, -.010), (.030, .003), (.016, .010), (0, .012)], hexa('#a9b9c6'), 3, big[0])
        revolve(m['lights'], c, ax, [(.034, .000), (.023, .0085), (.011, .0125), (0, .0135)], hexa('#d8e4ee'), 3, small[0])
        revolve(m['glare'], c, ax, [(.038, .003), (.018, .013), (0, .016)], hexa('#fff4dc'), 0, 14)
        # The lamp in the bumper: fog lamp inside, parking light, the indicator's amber bulb outside.
        B.lampbox(low, .036, seal=BLACK, wall=hexa('#aeb3b8'), floor=hexa('#c3c8cc'), wsurf=9, edge=.0045)
        r = shrink(side, low, .008)
        B.ribs(r.intersection(box(near((.560, .41, 1.98))[0], -99, near((.655, .41, 1.87))[0], 99)), 7, -.016, .0012, hexa('#e9ecee'), 9, across=False)
        p, _, _, n = frame(side, near((.516, .407, 2.022)))
        ax = norm(n * .5 + np.array([0, 0, .5]))
        bowl(m['body'], p - n * .010, ax, .0285, .018, hexa('#e6eaed'), 9, segs=small[0], rings=small[1])
        revolve(m['body'], p - n * .010, ax, [(.0320, -.014), (.0315, .001), (.0285, .001)], hexa('#9ba2a8'), 9, small[0])
        amber = r.intersection(box(near((.652, .41, 1.872))[0], -99, 99, 99))
        B.lit('blink', amber, hexa('#ff8a1a'), -.018, dim=hexa('#cfa184'))
        p, _, _, n = frame(side, near((.676, .411, 1.843)))
        bulb(m['body'], p - n * .012, n, .010, hexa('#d06a2a'), 8)
        # Openings in the bumper, a blade across each of the outer ones, coolers behind them.
        B.recess(inlet, .045, wall=PAINT, floor=hexa('#0a0b0c'), wsurf=1)
        rad = inlet.buffer(-.006).intersection(box(near((.485, .28, 2.043))[0], -99, 99, 99))
        panel(m['body'], side, rad, B.rough, hexa('#55595d'), 9, lift=-.040, lip=False)
        B.ribs(rad, 9 if lod == 0 else 2, -.038, .0012, hexa('#1c1e20'), 0)
        B.recess(mouth, .050, wall=BLACKISH, floor=hexa('#08090a'))
        mesh_lines(B, Polygon([(-1, .333), (.21, .331), (.286, .321), (.310, .303), (.308, .280), (.288, .251), (.255, .232), (.15, .227), (-1, .226)]), -.022, .022 if lod == 0 else .05, box_=(0, .33, .21, .34))
        L = [near(p) for p in ((.338, .284, 2.118), (.400, .2845, 2.090), (.480, .285, 2.047), (.545, .280, 1.995), (.606, .2715, 1.925))]
        rail(m['body'], side, smooth(L, .02), .002, .0075, PAINT, 1, flat=.8)
        L = [near(p) for p in ((.0015, .290, 2.18), (.10, .290, 2.17), (.20, .291, 2.155), (.316, .291, 2.125))]
        rail(m['body'], side, smooth(L, .03), -.010, .0050, BLACKISH, 0)
        # Joints: bonnet's corner to lamp, lamp to side lamp.
        for J in ([(.392, .570, 1.910), (.450, .570, 1.888), (.502, .570, 1.858)], [(.678, .5505, 1.772), (.700, .546, 1.752), (.733, .5435, 1.724), (.780, .5475, 1.658)]):
            panel(m['body'], side, LineString(line3(B, J)).buffer(.0016, cap_style='flat').intersection(W).difference(lamp), q, BLACK, 0, lift=.0009, lip=False)
        r = Polygon(line3(B, [(.780, .509, 1.672, 0), (.777, .546, 1.658, 0), (.800, .550, 1.590), (.819, .553, 1.512, 0), (.816, .518, 1.532, 0), (.800, .513, 1.605), (.780, .509, 1.672, 0)], .012)).buffer(0).difference(B.arch.buffer(.006))
        r = max(polys(r), key=lambda g: g.area)
        panel(m['body'], side, r.buffer(.0016), q, hexa('#1a1b1d'), 0, lift=.0008, lip=False)
        panel(m['body'], side, r, q, hexa('#cfd3d6'), 9, lift=.0045, depth=.006)
        panel(m['blink'], side, r.buffer(-.002), q, hexa('#ff8a1a'), 0, lift=.0053, lip=False)
        s = B.hood.top(.0012, 1.936)
        shield(one, B.hood.at(s)[0] * [0, 1, 1], norm(B.hood.normal(s)[0] * [0, 1, 1]), .034)
    z = float(side.at(side.front(.0012, .392))[0][2])
    if lod < 2:
        slab(one, (0, .392, z - .013), (.530, .116, .028), BLACKISH, 0)
    INFO['plates'] = [plate(B, .392, z - .001, 1, tilt=.0)]
    return [lamp, low, inlet, mouth]


def shield(out, c, n, h):
    """A small plain shield: no maker's sign."""
    up = norm(np.cross(n, [1, 0, 0]))
    up = up if up[1] > 0 else -up
    P = np.array([(-.72, .80), (-.35, .92), (0, .88), (.35, .92), (.72, .80), (.74, .25), (.62, -.30), (.33, -.75), (0, -1.0), (-.33, -.75), (-.62, -.30), (-.74, .25)])
    for k, d, col, sf in ((1, .0022, CHROME, 3), (.80, .0032, hexa('#8c6a2a'), 9)):
        V = [c + n * d] + [c + n * d + np.array([1, 0, 0]) * a * h * k + up * b * h * k for a, b in P]
        N = len(P)
        T = [(0, i + 1, (i + 1) % N + 1) for i in range(N)]
        A = np.cross(V[1] - V[0], V[2] - V[0])
        out.add(V, [n] * (N + 1), T if A @ n > 0 else [t[::-1] for t in T], col, sf)


def tail(B):
    """The slanting lamps, clear above and red below, the bumper with the plate's field, four pipes in two openings."""
    side, m, lod, W, q, one = B.side, B.m, B.lod, B.W, B.q, B.car.one['body']
    near, bk, top, end = side.near, side.back, B.top_t(), side.s[-1]
    lamp = Polygon(line3(B, TAIL, .012)).buffer(-.003).buffer(.003).intersection(box(-9, -99, 999, top - (.0035 if lod < 2 else 0)))
    lamp = max(polys(lamp), key=lambda g: g.area)
    cut = line3(B, [(.812, .688, -1.59), (.770, .677, -1.735), (.653, .677, -1.883), (.560, .678, -1.955), (.400, .679, -2.01)])
    white = Polygon([*cut, (cut[-1][0], cut[-1][1] + .3), (cut[0][0], cut[0][1] + .3)]).buffer(0).intersection(shrink(side, lamp, .0125 if lod < 2 else .008))
    white = max(polys(white), key=lambda g: g.area)
    B.lampbox(lamp, .040, (('red', None), ('clear', white)), far=(hexa('#8a1a1d'), lamp.difference(white)), wall=hexa('#4a0e10'), floor=hexa('#8a181c'), edge=.0038)
    # ---- the plate's field, the openings round the pipes and the black foot between them
    field = B.poly(('b', (0, .511, 0), (.20, .511), (.325, .508), (.356, .496), (.374, .462), (.388, .415), (.386, .378), (.366, .362, 0), (.20, .358), (0, .357, 0)))
    P = [(-1, .2485), (.150, .2485), (.345, .246), (.372, .250), (.386, .282), (.412, .313), (.455, .3245), (.530, .320), (.572, .300), (.588, .262), (.592, .15), (.592, .05), (-1, .05)]
    L = [bk(max(x, .0012), max(y, .206)) for x, y in P[1:-3]]
    diff = Polygon([(end + .05, L[0][1]), *smooth(L, .015), (L[-1][0] - .004, side.t[0] - 1), (end + .05, side.t[0] - 1)]).buffer(0).intersection(W)
    if lod == 2:
        panel(m['body'], side, white, q, hexa('#c9c6c4'), 9, lift=.005, lip=False)
        panel(m['body'], side, diff, q, hexa('#0f1011'), 0, lip=False)
    else:
        inner = shrink(side, lamp, .006)
        red = inner.difference(white.buffer(.002))
        panel(m['body'], side, red, B.rough, hexa('#e0262a'), 9, lift=-.024, lip=False)
        B.lit('brake', red, hexa('#ff1a14'), -.018)
        B.ribs(red.buffer(-.004), 7, -.011, .0009, hexa('#c42226'), 9)
        clear = white.buffer(-.001)
        panel(m['body'], side, clear, B.rough, hexa('#cdd1d4'), 9, lift=-.024, lip=False)
        mid = near((.600, .70, -1.88))[0]
        B.lit('blink', clear.intersection(box(-9, -99, mid - .002, 99)), hexa('#ff8a1a'), -.016, dim=hexa('#d9dcdf'))
        B.lit('reverse', clear.intersection(box(mid + .002, -99, 999, 99)), hexa('#f4f7ff'), -.016, dim=hexa('#dfe2e5'))
        B.ribs(clear, 16, -.009, .0010, hexa('#f3f5f6'), 9, across=False, k=4)
        # the joint of wing and bumper, from the wheel to the lamp
        seam = LineString(line3(B, [(.876, .631, -1.300), (.860, .645, -1.38), (.838, .662, -1.450), (.803, .694, -1.600)]))
        panel(m['body'], side, seam.buffer(.0018, cap_style='flat').intersection(W).difference(unary_union([lamp, B.arch])), q, BLACK, 0, lift=.0009, lip=False)
        # the edge round the foot of the bumper
        B.crease([['b', (.44, .349), (.565, .351), (.622, .341), (.683, .329)], ['s', (-1.80, .315), (-1.725, .306), (-1.60, .295), (-1.49, .287)]], -.0095, .008, (.05, .02), beside=(-.022, -.038, .024, .042), step=.05, pitch=(.03, .08)[lod], near=True)
        tie(B, 9)
        B.recess(field, .030, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1, floorq=q)
        B.recess(diff, .045, wall=PAINT, floor=hexa('#0a0b0c'), wsurf=1, floorq=q)
        s = 22 if lod == 0 else 10
        for x, z in ((.518, -2.075), (.424, -2.098)):
            c = np.array([x, .262, z])
            revolve(m['body'], c, (0, 0, -1), [(.0425, -.16), (.0425, .008), (.0415, .013), (.0390, .012), (.0380, -.06)], hexa('#a4a8ac'), 3, s)
            revolve(m['body'], c, (0, 0, -1), [(.0385, -.055), (0, -.055)], hexa('#0a0a0b'), 0, s)
        if lod == 0:  # parking sensors
            for x, y in ((.600, .520), (.250, .575)):
                p, _, _, n = frame(side, bk(x, y))
                revolve(m['body'], p, n, [(.0100, .0006), (.0088, .0010)], hexa('#1a1b1c'), 0, 14)
    z = float(side.at(bk(.0012, .432))[0][2]) + .030
    INFO['plates'].append(plate(B, .432, z if lod < 2 else z - .034, -1))
    return lamp, [field if lod < 2 else NONE, diff if lod < 2 else NONE]
