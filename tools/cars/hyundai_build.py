"""The Hyundai Coupe (Tiburon) of 2005-07: one skin traced on six photographs of five cars (refs/hyundai.py): slanting dark
lamps, a slim grille in a sunken beak, gills behind the front wheels, a fold along the flank, a large glass hatch.
The maker's signs are left out: plain rings stand in their place.
   python export.py hyundai …"""
import numpy as np
import shapely
import hyundai
import wheels
from kit import *
from dena_build import comb
from renault5_build import plate
from surface import quiet

WHEELS = dict(front=(1.265, .316), rear=(-1.265, .316), r=.316, x=.752, w=.205)
INFO = dict(arch=.62, cowl=.98, L=4.395, W=1.76, H=1.33, front=2.23, rear=-2.165, hinge=[.835, .825], door=[-.55, .815, .275, .925])
# ---- places (z, y) on the side
F_ARCH = [(1.655, .20), (1.628, .34), (1.590, .45), (1.525, .565), (1.435, .640), (1.315, .668), (1.187, .645), (1.045, .562), (.945, .430), (.885, .30), (.866, .20)]
R_ARCH = [(-.903, .20), (-.925, .33), (-.955, .455), (-1.062, .582), (-1.225, .651), (-1.345, .657), (-1.49, .598), (-1.595, .497), (-1.655, .345), (-1.668, .20)]
GAP_A = [(.745, .230), (.762, .32), (.775, .43), (.787, .54), (.797, .66), (.798, .72), (.790, .775), (.765, .825), (.722, .865), (.672, .8935)]
GAP_B = [(-.455, .280), (-.492, .330), (-.506, .41), (-.519, .60), (-.534, .70), (-.545, .79), (-.541, .85), (-.516, .90), (-.476, .934)]
WINDOW = [(.690, .8985, 0), (.60, .894), (.40, .902), (.20, .908), (0, .914), (-.20, .922), (-.40, .931), (-.466, .934, 0), (-.468, 1.05), (-.472, 1.208, 0), (-.40, 1.212), (-.30, 1.216), (-.15, 1.218), (0, 1.211), (.10, 1.197), (.20, 1.168), (.30, 1.127), (.40, 1.073), (.50, 1.011), (.60, .955), (.665, .915), (.690, .8985, 0)]
QUARTER = [(-.500, .9365, 0), (-.60, .942), (-.70, .952), (-.79, .966), (-.87, .994), (-.925, 1.032), (-.938, 1.056), (-.925, 1.078), (-.87, 1.110), (-.80, 1.138), (-.70, 1.165), (-.60, 1.185), (-.504, 1.203, 0), (-.500, .9365, 0)]
FOLD = [(.90, .640), (.87, .668), (.82, .689), (.75, .705), (.70, .714), (.50, .733), (.30, .749), (.10, .766), (-.10, .782), (-.25, .791), (-.45, .800), (-.60, .809), (-.80, .822), (-1.0, .835), (-1.2, .848), (-1.36, .858)]
GROOVE = [(.517, 1.227, .262), (.490, 1.250, .17), (.474, 1.262, .05), (.467, 1.270, -.12), (.463, 1.270, -.30), (.466, 1.262, -.47), (.475, 1.250, -.60), (.489, 1.226, -.735), (.500, 1.210, -.800)]
LAMP = [(.361, .625, 2.121, 0), (.425, .706, 2.041), (.491, .7705, 1.964, 0), (.581, .772, 1.905), (.663, .760, 1.836), (.713, .743, 1.801), (.759, .722, 1.768), (.7745, .700, 1.775), (.774, .665, 1.800), (.769, .634, 1.826), (.725, .615, 1.896), (.618, .613, 1.996), (.480, .6155, 2.084), (.361, .625, 2.121, 0)]
TAIL = [(.744, .803, -1.746), (.715, .826, -1.765), (.680, .850, -1.797), (.607, .8775, -1.870), (.572, .882, -1.911), (.553, .870, -1.927), (.504, .794, -1.966), (.440, .677, -2.004, 0), (.560, .677, -1.984), (.640, .677, -1.947), (.675, .682, -1.925), (.712, .704, -1.868), (.737, .742, -1.808), (.749, .780, -1.758), (.744, .803, -1.746)]
BLACKISH = hexa('#1c1e21')


def wheel(lod):
    return wheels.hyundai_alloy(lod)


def true(P):
    """From the measure of the photographs (whose scale came from the wheelbase alone) to the published length, width and height."""
    P = np.array(P, float)
    z = np.abs(P[..., 2])
    P[..., 0] *= 1.024
    P[..., 1] *= 1.016
    P[..., 2] += np.sign(P[..., 2]) * .033 * np.clip((z - 1.35) / .75, 0, 1.2) ** 1.5
    return P


ease = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))


def line3(B, pts, step=.02):
    return smooth([(*B.side.near(p[:3]), *p[3:]) for p in pts], step)


def shape(B):
    """Fold along the flank, lips round the wheels, the step down to the skirts, soft folds of the bonnet."""
    side, hood, lod, zc = B.side, B.hood, B.lod, B.side.side
    side.creases = getattr(side, 'creases', [])
    side.tied = []
    X, Y = np.meshgrid(side.s, side.t, indexing='ij')
    L = np.array([zc(*p) for p in smooth(FOLD, .02)])
    L = L[np.argsort(L[:, 0])]
    d, _ = distance(side, L)
    under = Y < np.interp(X, *L.T)
    along = ease((X - L[0, 0]) / .10) * ease((L[-1, 0] - X) / .55)
    side.push(-.0085 * along * np.where(under, ease(d / .034) * np.exp(-np.maximum(d - .034, 0) / .10), 0))
    for k in (F_ARCH, R_ARCH):  # the wheel openings' edges swell a little
        d, _ = distance(side, [zc(*p) for p in smooth(k, .03) if p[1] > .30])
        side.push(.0045 * np.exp(-((d - .014) / .024) ** 2) * np.clip((side.P[..., 1] - .32) / .14, 0, 1))
    if lod == 0:
        side.close = .0006
        B.crease([['s', *FOLD[::-1]]], 0, .004, beside=(-.018, -.030, -.044, -.066, -.095, .020, .045, .075))
    elif lod == 1:
        u = np.arange(np.ceil(L[0, 0] / .06), L[-1, 0] / .06) * .06
        v = np.interp(u, *L.T)
        side.creases += [[p for p in zip(u, v + o) for _ in (0, 1)] for o in (0, -.036)]
        side.tied += [list(zip(u, v + o)) for o in (0, -.036)]
    if lod < 2:
        for k, z0 in ((F_ARCH, 1.265), (R_ARCH, -1.265)):
            R = np.array([p for p in smooth(k, .03) if p[1] > .30])
            o = norm(R - [z0, .30])
            for w in (.014, .034, .060, .095) if lod == 0 else (.030,):
                side.creases.append([q for q in map(lambda p: zc(*p), R + o * w) if not quiet(side, q) for _ in (0, 1)])
    if lod < 2:  # rows along the shoulder, where the sides turn in under the windows
        w_ = (.03, .08)[lod]
        us = np.arange(np.ceil(side.u(6.3) / w_), side.u(17.6) / w_) * w_
        for v_ in ((5.45, 5.75, 6.0, 6.2, 6.4, 6.56, 6.70, 6.82, 6.93) if lod == 0 else (5.75, 6.25, 6.62, 6.88)):
            row = [(a_, float(side.v(v_))) for a_ in us]
            P_ = side.at(row)
            keep = P_[:, 1] > np.interp(-P_[:, 2], [-1.0, -.90, 1.36, 1.6], [.0, .67, .87, .0]) + .022
            hoop = np.minimum(np.hypot(P_[:, 2] - 1.265, P_[:, 1] - .31), np.hypot(P_[:, 2] + 1.265, P_[:, 1] - .31))
            ok = [r_ for r_, k_, h_ in zip(row, keep, hoop) if k_ and h_ > .47]
            side.creases.append([r_ for r_ in ok for _ in range(lod + 1)])
        # … up the pillar beside the rear window, and along the ledge of the rear bumper
        band = lambda us, vs: [side.creases.append([(a_, float(side.v(v_))) for a_ in us for _ in range(lod + 1)]) for v_ in vs]
        w_ = (.035, .09)[lod]
        band(np.arange(side.u(14.55), side.u(16.02), w_), (7.0, 7.3, 7.6, 7.95, 8.35, 8.8, 9.3, 9.8, 10.3, 10.7) if lod == 0 else (7.2, 8.0, 9.0, 10.2))
        band(np.arange(side.u(17.75), side.s[-1] - .004, w_), (3.55, 3.8, 4.02, 4.2, 4.4, 4.6, 4.8, 4.95) if lod == 0 else (3.8, 4.3, 4.8))
    # the soft folds of the bonnet, running together towards the nose
    x, z = hood.P[..., 0], hood.P[..., 2]
    ed = np.interp(z, [1.10, 1.40, 1.60, 1.85, 2.05], [.600, .515, .450, .385, .340])
    hood.push(.0050 / (1 + np.exp((x - ed) / .020)) * ease((2.10 - z) / .25) * ease((z - .98) / .14))
    n = 1 if lod == 0 else 2
    hood.creases = []
    if lod < 2:
        rz = np.linspace(2.05, 1.06, 33 if lod == 0 else 12)
        rx = np.interp(rz, [1.10, 1.40, 1.60, 1.85, 2.05], [.600, .515, .450, .385, .340])
        hood.creases = [[p for a, b in zip(rx + o, rz) for p in [hood.top(a, b)] * n] for o in ((-.060, -.035, -.016, 0, .016, .036) if lod == 0 else (-.02, .02))]


def build(lod):
    B = Body(lod, hyundai.charts(), WHEELS, c0=hyundai.C0, c1=hyundai.C1)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .905, .52
    side, hood, boot, m, q, W, one = B.side, B.hood, B.boot, B.m, B.q, B.W, B.car.one['body']
    zc, top, u, v, low = side.side, B.top_t(), side.u, side.v, side.t[0]
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    B.arches(front=dict(swell=0, pts=F_ARCH), rear=dict(swell=0, pts=R_ARCH))
    shape(B)
    body = B.body
    # ---- outlines
    foot = [(-.455, .280), (-.125, .264), (.40, .249), (.745, .230)]
    dlo = Polygon(zy(WINDOW)).buffer(0)
    up = [p for p in WINDOW[9:-2]]  # over the window the door ends at the seal
    door = Polygon(zy(GAP_A) + zy([(.700, .905), *[(z + .006, y + .0065) for z, y, *_ in up[::-1]]]) + zy(GAP_B[::-1]) + zy(foot)).buffer(0)
    door = max(polys(door), key=lambda g: g.area)
    quarter = Polygon(zy(QUARTER)).buffer(-.004).buffer(.004)
    sail = Polygon(zy([(.500, .86, 0), (.500, 1.10, 0), (.80, 1.10, 0), (.80, .86, 0), (.500, .86, 0)])).buffer(0)
    cabin = box(u(B.c0), top, u(B.c1), side.t[-1])
    screen = B.uv([(9.03, 14.2), (9.03, 12.5), (9.05, 11.45), (9.15, 11.12), (9.5, 11.02), (10.2, 11.0), (10.75, 11.03), (10.93, 11.22), (10.97, 12.2), (10.98, 14.2)])
    back = B.uv([(14.02, 14.2), (14.02, 12.4), (14.05, 11.35), (14.18, 11.05), (14.6, 10.96), (15.3, 10.95), (15.80, 10.98), (15.95, 11.12), (15.995, 11.6), (15.995, 14.2)])
    cowl = B.uv([(9.0, 10.55, 0), (9.05, 10.9, 0), (9.05, 14.3, 0), (9.0, 14.3, 0), (9.0, 10.55, 0)]).difference(unary_union([screen, door]))
    e0, e1, end = u(hyundai.C1), u(hyundai.CORNER), side.s[-1]
    # ---- the groove along the roof and the joint of the hatch before the rear window
    grooves = NONE
    if lod < 2:
        g = LineString(line3(B, GROOVE)).buffer(.0048, cap_style='flat')
        j = LineString(line3(B, [(.489, 1.226, -.735), (.40, 1.243, -.752), (.20, 1.259, -.760), (.0015, 1.264, -.762)]) + [(side.t[-1] * 0 + zc(-.762, 1.2)[0], side.t[-1] + .02)]).buffer(.0030, cap_style='flat')
        grooves = unary_union([g, j]).intersection(body).difference(unary_union([screen, back, door, quarter]))
    vent = NONE
    if lod < 2:
        vent = Polygon(zy([(.800, .664), (.838, .660), (.866, .646), (.880, .615), (.882, .56), (.872, .505), (.855, .448), (.836, .410), (.812, .396), (.772, .392, 0), (.779, .47), (.789, .56), (.799, .661, 0)], .012)).buffer(0).difference(door.buffer(.001)).buffer(-.001).buffer(.001)
        vent = max(polys(vent), key=lambda g: g.area)
    nose_o = nose(B)
    lamp, lines, diff, rear_o = tail(B)
    fend = Polygon([(-1, low - 1), (zc(.70, .3)[0], low - 1), *zy(GAP_A), (u(B.c0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([door, box(u(B.c0), top, 99, 99)]))
    # (Between door, screen and wing: the short joint at the foot of the pillar.)
    joint = LineString(line3(B, [(.692, .893, .672), (.682, .899, .74), (.670, .906, .812)])).buffer(.0016, cap_style='flat') if lod < 2 else NONE
    skin = front.difference(unary_union([*nose_o, vent]))
    B.skin(skin)
    pull = NONE
    if lod < 2:
        pull = Polygon([(zc(-.341, .790)[0] + .108 * np.cos(a), zc(-.341, .791)[1] + .053 * np.sin(a) * (1 + .15 * np.cos(a))) for a in np.linspace(0, 2 * np.pi, 36 if lod == 0 else 14, endpoint=False)])
    shell = body.difference(unary_union([front, door, screen, back, cowl, quarter, grooves, lamp, *lines, diff, *rear_o]))
    B.skin(shell, open_at=lambda c: side.at(c)[:, 0] < 2e-4)
    if lod < 2:
        panel(m['body'], side, joint.intersection(W), q, BLACK, 0, lift=.0006, lip=False)
        B.recess(grooves, .006, wall=BLACK, floor=BLACK)
        gills(B, vent, door)
        B.weld(side, box(u(B.c0) - .001, top - .012, u(B.c0 + .55), screen.bounds[1] - .003).difference(unary_union([screen, door, cowl])))
        B.weld(side, box(e1 - .004, top - .012, 99, top + .01).intersection(W).difference(lamp))
    # ---- bonnet, the black strip before the screen, hatch
    hw = hood.whole()
    L = [hood.top(*p) for p in smooth([(.0012, 1.128), (.229, 1.064), (.40, 1.000), (.52, .945), (.605, .885), (.650, .838)], .05)]
    strip = Polygon([(-1, L[0][1]), *L[1:], (L[-1][0] + .05, L[-1][1] + .02), (L[-1][0] + .05, 9), (-1, 9)]).buffer(0)
    B.car.skin('body', hood, hw.difference(strip))
    panel(m['body'], hood, hw.intersection(strip), q, BLACK, 0, lift=-.004, lip=False)
    B.car.skin('body', boot, boot.whole())
    if lod == 0:  # (behind the corners at the foot of the pillars, where three panels meet)
        for ch, at in ((hood, (.640, .885)), (boot, (.625, -1.52))):
            B.weld(ch, Point(ch.top(*at)).buffer(.055).intersection(hw.difference(strip) if ch is hood else ch.whole()))
        B.weld(side, box(u(B.c0) - .10, top - .03, u(B.c0) + .001, top + .01).difference(door))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=-.0005, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], v(13.5)))[0][2]), 3)]
    B.screen(screen, .024)
    B.screen(back, .044)
    B.screen(quarter, .016, style='rubber')
    # ---- doors: panes without a steel frame, a rubber all round
    B.door('front', door, dlo, [door.difference(sail)], sail, hole=pull if lod < 2 else None, pane_in=.014, slim=True)
    handle_(B, pull)
    if lod < 2:
        panel(m['door'], side, dlo.intersection(sail).intersection(door.buffer(-.005)), q, BLACK, 0, lift=.003, depth=.010)
        card = Polygon(zy([(-.500, .42, 0), (-.500, .915, 0), (-1.20, .915, 0), (-1.20, .66, 0), (-.93, .60, 0), (-.88, .42, 0), (-.500, .42, 0)]))
        panel(m['body'], side, card.intersection(W), Quality(.2, .07, .3, .004), hexa('#3a3936'), K['soft'], lift=-.050, lip=False, back=True)
    # ---- the round filler flap with its eight screws and the foot of the aerial: on the left only
    if lod < 2:
        c = np.array(side.near((.766, .837, -1.513)))
        ring_ = lambda r: Polygon([c + r * np.array([np.cos(a), np.sin(a)]) for a in np.linspace(0, 2 * np.pi, 30 if lod == 0 else 12, endpoint=False)])
        fq = Quality(.12, .03, .14, .0008, 1) if lod == 0 else q
        panel(one, side, ring_(.0695).difference(ring_(.0668)), fq, hexa('#0d0e0f'), 0, lift=.0007, lip=False)
        panel(one, side, ring_(.0665), fq, PAINT, 1, lift=.0020, depth=.003)
        panel(one, side, ring_(.0440).difference(ring_(.0418)), fq, paint(.25), 0, lift=.0026, lip=False)
        for a in np.arange(8) * np.pi / 4 + .39 if lod == 0 else ():
            p, _, _, n = frame(side, c + .0552 * np.array([np.cos(a), np.sin(a)]))
            revolve(one, p + n * .002, n, [(.0048, 0), (.0042, .0022), (0, .0024)], hexa('#8b8f94'), 3, 6)
        p, _, _, n = frame(side, side.near((.677, .877, -1.725)))
        revolve(one, p, n, [(.019, -.002), (.017, .006), (.011, .010), (.009, .020), (0, .021)], BLACK, 0, 14 if lod == 0 else 7)
        revolve(one, p + n * .020, n, [(.0058, 0), (.0052, .006), (0, .0065)], CHROME, 3, 8)
    B.shelf(-.96, -1.52, .905, .945)
    B.openings(door, deep=.045)
    B.linings([door, quarter], [screen, back], cabin, (.96, .50), skip=unary_union([box(u(15.6), top - .02, e0 + .02, v(11.5)), box(u(14.9), v(7.4), u(15.7), v(11.2)), vent.buffer(.02)]))
    B.gaps([door])
    # ---- mirrors on their feet
    c = np.array([.838, .964, .392])
    out, up_, fwd = B.mirror(c, (.092, .052, .070), turn=.30, color=PAINT, surf=1, n0=12, e=.52, back=.026)
    if lod < 2:
        ax_ = [(.72, .66, -.2), (-.68, .73, 0), (.15, .14, .98)]  # the foot rises from the door's shoulder into the housing
        superblob(m['door'], [.788, .886, .436], ax_, (.052, .030, .046), PAINT, 1, n=9 if lod == 0 else 4, m=6 if lod == 0 else 3, e=.55)
    B.under([(-2.02, .46, .290), (-1.92, .60, .270), (-1.70, .72, .225), (-1.68, .46, .215), (-.90, .46), (-.88, .70), (.85, .70), (.87, .46), (1.655, .46), (1.67, .68), (1.86, .60), (1.99, .44), (2.07, .20)], wall=.90, wall_y=.865, low=.212, deep=dict(rear=.05), ends=dict(front=(.205, .215), rear=(.235, .215)))
    if lod == 0:
        B.wipers(((.50, .02, (.40, .925, 1.010)), (-.06, -.56, (-.12, .932, 1.085))), (.93, 1.05), y0=.955, rise=.020)
        for s in (-1, 1):  # washer jets
            superblob(one, hood.at(hood.top(.223, 1.172))[0] * [s, 1, 1], np.eye(3), (.010, .006, .009), BLACK, 0, n=4, m=2, e=.7)
    if lod < 2:
        glass_wiper(B)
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


def gills(B, vent, door):
    """The opening behind the front wheel: a black slot under its front edge, the floor rising from there back to the door, two fins."""
    side, m, lod, zc = B.side, B.m, B.lod, B.side.side
    n, k = (16, 7) if lod == 0 else (6, 4)
    B.dark.append(vent)
    lips(m['body'], side, ring(tidy(vent, B.q)), 1, 0, .020, PAINT, 1, 1)
    ys = np.linspace(.3935, .6635, n)
    fr = [(.398, .815), (.410, .836), (.448, .855), (.505, .872), (.56, .882), (.615, .880), (.646, .866), (.660, .838), (.664, .805)]
    F = lambda y: float(np.interp(y, *zip(*fr)))
    R = lambda y: float(np.interp(y, [p[1] for p in GAP_A[:6]], [p[0] for p in GAP_A[:6]])) - .003
    G = np.zeros((n, k, 3))
    slot = np.zeros((n, k))
    for i, y in enumerate(ys):
        a, b = np.array(zc(F(y) + .002, y)), np.array(zc(R(y), y))
        t = np.r_[0, .34, .36, np.linspace(.5, 1, k - 3)]
        for j, f in enumerate(t):
            st = a + (b - a) * f
            G[i, j] = side.at(st)[0] - side.normal(st)[0] * (np.interp(f, [0, .35, 1], [.020, .015, .0015]))
            slot[i, j] = f < .35
    N = norm(np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1)))
    N = N if N[n // 2, k // 2, 0] > 0 else -N
    q = (np.arange(n - 1)[:, None] * k + np.arange(k - 1)).ravel()
    T = np.concatenate([np.stack([q, q + 1, q + k + 1], 1), np.stack([q, q + k + 1, q + k], 1)])
    black = slot.ravel()[T].any(1)
    m['body'].add(G.reshape(-1, 3), N.reshape(-1, 3), T[black], hexa('#050506'), 0)
    m['body'].add(G.reshape(-1, 3), N.reshape(-1, 3), T[~black], PAINT, 1)
    for y in (.485, .580):
        z = (F(y) + R(y)) / 2 + .004
        p, u, v, n_ = frame(side, zc(z, y))
        w = (F(y) - R(y)) / 2
        superblob(m['body'], p - n_ * .008, [u, v, n_], (w * .96, .0068, .0085), PAINT, 1, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)


def handle_(B, hole):
    handle_oval(B, hole, (-.341, .793), (.107, .0165, .0085), (-.420, .755))


def handle_oval(B, hole, at, size, key):
    """An oval dish with the grip across it, all in the car's colour. at, key: where (z, y) the grip and the lock are."""
    side, lod = B.side, B.lod
    if lod == 2:
        return
    out = B.m['door']
    c = np.array(hole.centroid.coords[0])
    n, k = (28, 5) if lod == 0 else (12, 3)
    V = [c]
    E = np.array([hole.exterior.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, n, endpoint=False)])
    deep = [0]
    for f in np.linspace(0, 1, k + 1)[1:]:
        V += list(c + (E - c) * f)
        deep += [f] * n
    V, f = np.array(V), np.array(deep)
    P = side.at(V) - side.normal(V) * (.022 * (1 - f ** 2.4))[:, None]
    N = side.normal(V)
    i = np.arange(n)
    T = [(0, a + 1, (a + 1) % n + 1) for a in i] + [t for r in range(k - 1) for a in i for o, b in [(1 + r * n, (a + 1) % n)] for t in ((o + a, o + n + a, o + n + b), (o + a, o + n + b, o + b))]
    A = P[np.array(T)]
    g = np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0])
    g *= np.sign((g * N[0]).sum(1))[:, None]
    S = np.zeros_like(P)
    for j in range(3):
        np.add.at(S, np.array(T)[:, j], g)
    S[-n:] = S[-n:] * .5 + norm(N[-n:]) * np.linalg.norm(S[-n:], axis=1, keepdims=True)
    out.add(P, norm(S), T, PAINT, 1)
    p, u, v, nn = frame(side, side.side(*at))
    superblob(out, p + nn * .006, [u, v, nn], size, PAINT, 1, n=10 if lod == 0 else 5, m=6 if lod == 0 else 2, e=.6)
    if lod == 0:
        q, _, _, nn = frame(side, side.side(*key))
        revolve(out, q - nn * .008, nn, [(.0105, -.004), (.0100, .001), (.007, .0015), (0, .0005)], hexa('#a4a8ac'), 3, 12)


def mesh_lines(B, region, lift, pitch, color=hexa('#2a2c2f'), box_=None):
    comb(B, region, pitch, pitch * .56, lift, pitch * .13, color=color, surf=0, box_=box_)


def nose(B):
    """Lamps, the slot under the bonnet's edge, the low grille, the corner openings with their fog lamps, the lines of the bumper."""
    side, m, q, lod, one, W = B.side, B.m, B.q, B.lod, B.car.one['body'], B.W
    top, f, near, zc = B.top_t(), side.front, side.near, side.side
    # (Along the bonnet the lamp reaches right up to its edge.)
    R = line3(B, LAMP[4:], .012)
    lamp = Polygon([(R[0][0], top + .02), *R, (R[-1][0] - .012, top + .02)]).buffer(0).intersection(box(-9, -99, 99, top - (.0045 if lod < 2 else 0)))
    lamp = max(polys(lamp), key=lambda g: g.area)
    R = line3(B, [(.0012, .598, 2.18), (.10, .5975, 2.18), (.17, .599, 2.175), (.225, .608, 2.16), (.262, .620, 2.15), (.285, .630, 2.138)])
    slot = Polygon([(-.05, R[0][1]), *R, (R[-1][0], top + .01), (-.05, top + .01)]).buffer(0).intersection(box(-9, -99, 99, top - (.0035 if lod < 2 else 0)))
    mouth = B.poly(('f', (0, .417, 0), (.15, .4165), (.235, .412), (.285, .399), (.335, .369), (.391, .3245, 0), (.30, .3225), (.15, .3235), (0, .3245, 0)))
    fog = Polygon(line3(B, [(.492, .404, 2.092, 0), (.555, .4055, 2.062), (.625, .409, 2.018), (.692, .413, 1.960, 0), (.686, .372, 1.957), (.672, .346, 1.965), (.650, .327, 1.977), (.60, .3215, 2.013), (.54, .3205, 2.055), (.520, .331, 2.069), (.504, .362, 2.081), (.492, .404, 2.092, 0)], .012)).buffer(0)
    if lod < 2:
        # the crease along the corner of the bumper, the edge over the chin and the skirt
        B.crease([['f', (.655, .488), (.70, .494)], ['s', (1.88, .507), (1.74, .521), (1.62, .518)]], .0035, .010, (.10, .06), step=.05)
        B.crease([['f', (.44, .262), (.52, .272), (.62, .278), (.70, .285)], ['s', (1.78, .291), (1.66, .286)]], -.0050, .010, (.07, .02), step=.05)
        B.crease([['f', (.05, .2985), (.20, .296), (.32, .289), (.41, .272)]], .0045, .008, (.0, .06), step=.05)
        if lod == 0:
            rows = [[f(x, y) for x in np.linspace(.02, .74, 26)] for y in (.553, .570, .584)]
            side.creases += rows
    end = near((.6735, .787, 1.742))[0]  # from the grille's corner round the lamp and along the wing: the bonnet's joint
    B.lampbox(lamp, .044, far=(hexa('#33373c'), None), seal=BLACK, wall=hexa('#26292d'), floor=hexa('#2a2d32'), wsurf=9, edge=.0050)
    if lod < 2:
        inner = shrink(side, lamp, .008)
        # Dark hood with three round openings: indicator light inside, lens in the middle, main beam outside.
        def seat(x, y, back, lean):  # a round thing behind the slanting lens, turned halfway towards it
            p, _, _, n = frame(side, near((x, y, 1.9)))
            return p - n * back, norm(n * lean + np.array([0, 0, 1 - lean]))
        big, small = (24, 4) if lod == 0 else (10, 2), (18, 3) if lod == 0 else (8, 2)
        c, ax = seat(.532, .692, .016, .75)
        bowl(m['body'], c, ax, .042, .024, hexa('#e3e7ea'), 9, segs=big[0], rings=big[1])
        revolve(m['body'], c, ax, [(.049, -.024), (.048, .001), (.043, .002)], hexa('#30343a'), 9, big[0])
        bulb(m['body'], c - ax * .014, ax, .009, hexa('#fff6e2'), 8)
        c, ax = seat(.723, .680, .013, .70)
        bowl(m['body'], c, ax, .031, .018, hexa('#e3e7ea'), 9, segs=small[0], rings=small[1])
        revolve(m['body'], c, ax, [(.036, -.020), (.0355, .001), (.031, .002)], hexa('#30343a'), 9, small[0])
        bulb(m['lights'], c - ax * .010, ax, .009, hexa('#fff6e2'), 8)
        revolve(m['glare'], c - ax * .003, ax, [(.028, 0), (.012, .003), (0, .004)], hexa('#fff4dc'), 0, 12)
        c, ax = seat(.632, .694, .020, .60)
        revolve(m['body'], c, ax, [(.053, -.020), (.050, .003), (.045, .005), (.041, -.003), (.036, -.008)], hexa('#3a3e44'), 9, big[0])
        revolve(m['body'], c, ax, [(.037, -.008), (.027, .003), (.014, .009), (0, .011)], hexa('#9fb0bd'), 3, big[0])
        revolve(m['lights'], c, ax, [(.031, .000), (.021, .008), (.010, .0115), (0, .0125)], hexa('#d8e4ee'), 3, small[0])
        revolve(m['glare'], c, ax, [(.034, .003), (.016, .012), (0, .014)], hexa('#fff4dc'), 0, 14)
        amber = Polygon([near(p) for p in ((.738, .738, 1.780), (.790, .72, 1.745), (.790, .62, 1.81), (.735, .60, 1.89), (.752, .640, 1.855), (.758, .69, 1.805))]).buffer(0)
        B.lit('blink', amber.intersection(inner), hexa('#ff8a1a'), -.012, dim=hexa('#a8552c'))
    if lod == 2:
        for g in (slot, mouth, fog):
            panel(m['body'], side, g, q, hexa('#0e0f10'), 0, lip=False)
    else:
        B.recess(slot, .030, wall=BLACKISH, floor=hexa('#050506'))
        mesh_lines(B, Polygon([(-1, .601), (.16, .601), (.225, .611), (.275, .632), (.17, .644), (-1, .651)]), -.012, .024 if lod == 0 else .05, box_=(0, .30, .598, .66))
        B.recess(mouth, .040, wall=BLACKISH, floor=hexa('#050506'))
        mesh_lines(B, Polygon([(-1, .415), (.15, .415), (.235, .410), (.285, .397), (.333, .368), (.386, .3265), (-1, .3265)]), -.014, .025 if lod == 0 else .05, box_=(0, .40, .32, .42))
        B.recess(fog, .034, wall=BLACKISH, floor=hexa('#121315'))
        c = np.array([.612, .368, deepest(side, (.612, .368), .030, 1, .006)])
        ax = norm(np.array([.12, 0, 1]))
        revolve(m['body'], c, ax, [(.036, -.020), (.034, .001), (.031, .002), (.029, -.003)], hexa('#1e2023'), 0, 18 if lod == 0 else 9)
        bowl(m['body'], c - ax * .002, ax, .0295, .018, segs=16 if lod == 0 else 8, rings=3 if lod == 0 else 2)
        revolve(m['glass'], c, ax, [(.0295, .000), (.018, .004), (0, .0055)], GLASS, K['clear'], 16 if lod == 0 else 8)
        # joint of bumper and wing, from the lamp to the wheel
        seam = LineString(line3(B, [(.768, .636, 1.826), (.784, .645, 1.780), (.803, .6525, 1.725), (.822, .655, 1.625), (.834, .642, 1.525), (.840, .625, 1.455)]))
        panel(m['body'], side, seam.buffer(.0018, cap_style='flat').intersection(W).difference(unary_union([lamp, B.arch])), q, BLACK, 0, lift=.0009, lip=False)
        # A repeater on the wing.
        r = Polygon(line3(B, [(.824, .719, 1.050, 0), (.822, .721, 1.00), (.820, .716, .965, 0), (.822, .698, .957, 0), (.824, .685, .975, 0), (.826, .685, 1.02), (.828, .690, 1.052, 0), (.827, .705, 1.058), (.824, .719, 1.050, 0)], .01)).buffer(0)
        panel(m['body'], side, r.buffer(.0016), q, hexa('#1a1b1d'), 0, lift=.0008, lip=False)
        panel(m['body'], side, r, q, hexa('#dfe1e0'), 9, lift=.006, depth=.007)
        panel(m['blink'], side, r.buffer(-.002), q, hexa('#ff8a1a'), 0, lift=.0068, lip=False)
    # ---- a plain ring on the bonnet's tip, the number plate on its plinth
    if lod < 2:
        s = B.hood.top(.0012, 2.085)
        emblem(one, B.hood.at(s)[0] * [0, 1, 1], norm(B.hood.normal(s)[0] * [0, 1, 1]), .034, lod)
    z = float(side.at(f(.0012, .470))[0][2])
    if lod < 2:
        slab(one, (0, .470, z - .004), (.545, .118, .030), PAINT, 1)
    INFO['plates'] = [plate(B, .470, z + .004, 1, tilt=.0)]
    return [lamp, slot, mouth, fog]


def emblem(out, c, n, r, lod):
    up = norm(np.cross(n, [1, 0, 0]))
    up = up if up[1] > 0 else -up
    revolve(out, c, n, [(r, -.002), (r * .97, .003), (r * .80, .0045), (r * .72, .003)], CHROME, 3, 24 if lod == 0 else 10)
    revolve(out, c, n, [(r * .73, .003), (0, .0035)], hexa('#2a2d31'), 9, 24 if lod == 0 else 10)
    P = np.array([(-.40, .42), (.40, .42), (.40, .05), (0, -.50), (-.40, .05)]) * r  # a plain shield
    V = [c + n * .0048 + np.array([1, 0, 0]) * a + up * b for a, b in P]
    out.add(V, [n] * 5, [(0, 1, 2), (0, 2, 4), (2, 3, 4)], CHROME, 3)


def tail(B):
    """Lamps with a round bowl over a clear foot, the hatch's joints, the bumper with its fog lamps, plate and exhausts."""
    side, m, lod, W, q, one = B.side, B.m, B.lod, B.W, B.q, B.car.one['body']
    near, bk, top, end = side.near, side.back, B.top_t(), side.s[-1]
    lamp = Polygon(line3(B, TAIL, .012)).buffer(0).intersection(box(-9, -99, 999, top - (.003 if lod < 2 else 0)))
    lamp = max(polys(lamp), key=lambda g: g.area)
    a, b = bk(.467, .7295), bk(.728, .7295)
    foot = Polygon([a, b, (b[0] - .05, b[1]), (b[0] - .05, b[1] - .3), (a[0] + .1, a[1] - .3), (a[0] + .1, a[1])]).buffer(0).intersection(lamp)
    B.lampbox(lamp, .046, (('red', None), ('clear', foot)), far=(hexa('#6d1518'), lamp.difference(foot)), wall=hexa('#4a0e10'), floor=hexa('#8a181c'), edge=.0050)
    if lod == 2:
        panel(m['body'], side, foot, q, hexa('#b4b2b0'), 9, lift=.005, lip=False)
    else:
        inner = shrink(side, lamp, .008)
        red = inner.difference(foot.buffer(.003))
        panel(m['body'], side, red, B.rough, hexa('#e0262a'), 9, lift=-.026, lip=False)
        B.lit('brake', red, hexa('#ff1a14'), -.020)
        B.ribs(red, 9, -.012, .0009, hexa('#c42226'), 9)
        c = np.array([.622, .806, deepest(side, (.622, .806), .050, -1, .010)])
        ax = norm(np.array([.42, .06, -1.0]))
        bowl(m['body'], c, ax, .052, .026, hexa('#ff5a58'), 9, segs=26 if lod == 0 else 12, rings=4 if lod == 0 else 2)
        revolve(m['body'], c, ax, [(.057, -.006), (.056, .003), (.052, .003), (.051, -.002)], hexa('#ff8d8a'), 9, 26 if lod == 0 else 12)
        bulb(m['body'], c - ax * .018, ax, .010, hexa('#ff9a94'), 8)
        clear = foot.intersection(inner)
        panel(m['body'], side, clear, B.rough, hexa('#c4c7ca'), 9, lift=-.024, lip=False)
        mid = clear.bounds[0] + (clear.bounds[2] - clear.bounds[0]) * .55
        B.lit('blink', clear.intersection(box(-9, -99, mid - .003, 99)), hexa('#ff8a1a'), -.016, dim=hexa('#d8d2cb'))
        B.lit('reverse', clear.intersection(box(mid + .003, -99, 999, 99)), hexa('#f4f7ff'), -.016, dim=hexa('#dfe2e5'))
        B.ribs(clear, 7, -.008, .0011, hexa('#eef0f2'), 9, k=4)
    # ---- the hatch's joint: beside the lamp, then right across over the bumper's ledge
    lines = []
    if lod < 2:
        A = LineString(line3(B, [(.585, .895, -1.892), (.5585, .8765, -1.924), (.510, .798, -1.964), (.4445, .678, -2.003), (.432, .664, -2.009), (.410, .659, -2.014)])).buffer(.0030, cap_style='flat')
        L = [bk(*p) for p in smooth([(.425, .6595), (.30, .6585), (.15, .658), (.0012, .658)], .03)]
        C = LineString([*L, (end + .05, L[-1][1])]).buffer(.0036, cap_style='flat')
        lines = [g for g in polys(unary_union([A, C]).intersection(W).difference(lamp.buffer(-.0004)))]
        for g in lines:
            B.recess(g, .014)
        B.crease([['b', (.63, .372), (.70, .364)], ['s', (-1.86, .358), (-1.76, .350), (-1.68, .343)]], -.0050, .010, (.05, .02), step=.05)
        seam = LineString(line3(B, [(.741, .738, -1.809), (.760, .696, -1.797), (.777, .657, -1.783), (.788, .649, -1.762), (.803, .641, -1.722), (.835, .631, -1.594), (.853, .623, -1.452)]))
        panel(m['body'], side, seam.buffer(.0018, cap_style='flat').intersection(W).difference(unary_union([lamp, B.arch])), q, BLACK, 0, lift=.0009, lip=False)
    # ---- fog lamps in the bumper
    fog = Polygon(line3(B, [(.636, .564, -2.016), (.622, .591, -2.018), (.585, .600, -2.034), (.548, .602, -2.047), (.500, .599, -2.061), (.468, .588, -2.070), (.462, .566, -2.083), (.478, .543, -2.088), (.515, .535, -2.082), (.578, .531, -2.062), (.620, .536, -2.038), (.636, .564, -2.016)], .012)).buffer(0)
    if lod < 2:
        panel(m['body'], side, fog.buffer(.003), q, hexa('#1a0a0b'), 0, lift=.0009, lip=False)
        panel(m['body'], side, fog, q, hexa('#c91f24'), K['red'], lift=.0045, depth=.006)
    else:
        panel(m['body'], side, fog, q, hexa('#8c1518'), 0, lift=.004, lip=False)
    # ---- the plate's field and the black foot of the bumper
    field = B.poly(('b', (0, .517, 0), (.15, .517), (.300, .5165), (.316, .508), (.314, .490), (.296, .466), (.291, .440), (.290, .397), (.284, .391, 0), (0, .391, 0)))
    e_ = [bk(*p) for p in smooth([(.0012, .3895), (.20, .389), (.46, .388), (.525, .384), (.556, .374), (.577, .352), (.590, .318), (.597, .285)], .02)]
    diff = Polygon([(end + .05, e_[0][1]), *e_, (e_[-1][0], side.t[0] - 1), (end + .05, side.t[0] - 1)]).buffer(0).intersection(W)
    if lod == 2:
        panel(m['body'], side, diff, q, hexa('#141517'), 0, lip=False)
    else:
        B.recess(field, .022, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1, floorq=q)
        B.recess(diff, .030, wall=PAINT, floor=hexa('#0b0c0d'), wsurf=1, floorq=q)
        A = [(1, 0, 0), (0, 1, 0), (0, 0, 1)]
        z = float(side.at(bk(.0012, .33))[0][2])
        P = [(0, z + .012), (.22, z + .016), (.36, z + .030), (.455, z + .055)]
        for y, h, d in ((.306, .024, .014), (.345, .008, .008)):  # the insert's blade and a rib over it
            for (x0, z0), (x1, z1) in zip(P, P[1:]):
                a_, b_ = np.array([x0, y, z0]), np.array([x1, y, z1])
                e = norm(b_ - a_)
                slab(m['body'], (a_ + b_) / 2, (np.linalg.norm(b_ - a_) + .004, h * 2, d), hexa('#2b2d30'), 0, M=np.stack([e, [0, 1, 0], np.cross(e, [0, 1, 0])], 1))
        s = 22 if lod == 0 else 10
        c = np.array([.510, .315, -2.066])
        revolve(m['body'], c, (0, 0, -1), [(.043, -.16), (.043, .010), (.0415, .014), (.039, .012), (.038, -.06)], hexa('#a9adb1'), 3, s)
        revolve(m['body'], c, (0, 0, -1), [(.0385, -.055), (0, -.055)], hexa('#0a0a0b'), 0, s)
    z = float(side.at(bk(.0012, .452))[0][2]) + .022
    INFO['plates'].append(plate(B, .452, z if lod < 2 else z - .024, -1))
    if lod < 2:
        s = bk(.0012, .8455)
        emblem(one, side.at(s)[0] * [0, 1, 1], norm(side.normal(s)[0] * [0, 1, 1]), .034, lod)
        p, n = side.at(bk(.0012, .765))[0] * [0, 1, 1], norm(side.normal(bk(.0012, .765))[0] * [0, 1, 1])
        revolve(one, p, n, [(.0125, 0), (.0115, .0025), (.008, .003), (0, .0015)], CHROME, 3, 14 if lod == 0 else 6)
    if lod == 0:
        letters(B.car, 'body', side, 'COUPE', .405, .779, .020, side.back, wide=1.2, bold=.11, color=CHROME)
        letters(B.car, 'body', side, '2.0', .392, .744, .018, side.back, wide=1.2, bold=.11, color=CHROME)
    return lamp, lines, diff, [fog.buffer(-.004) if lod < 2 else NONE, field if lod < 2 else NONE]


def glass_wiper(B):
    """The wiper of the rear window, its foot under the glass."""
    side, one, lod = B.side, B.car.one['body'], B.lod
    at = lambda x, y, h: (lambda s: side.at(s)[0] * [np.sign(x) or 1, 1, 1] + side.normal(s)[0] * [np.sign(x) or 1, 1, 1] * h)(side.cast((abs(x), 3, y), (0, -1, 0)))
    foot = at(.015, -1.590, .012)
    superblob(one, foot, [(1, 0, 0), (0, .9, -.4), (0, .4, .9)], (.028, .016, .030), BLACK, 0, n=7 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.8)
    tube(one, [foot, at(.10, -1.50, .022), at(.225, -1.33, .020), at(.30, -1.21, .012)], [.010, .008, .006, .005], BLACK, 0, 6 if lod == 0 else 4)
    tube(one, [at(x, z, .007) for x, z in ((.13, -1.44), (.20, -1.35), (.28, -1.24), (.36, -1.11), (.42, -1.01))], .0055, BLACK, 4, 5)
