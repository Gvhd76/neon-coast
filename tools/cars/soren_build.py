"""Cuts the Soren's surface into its panels and puts in lamps, grilles, glass and the rest."""
import json
import os
import numpy as np
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union
from parts import *
from parts import S as K
from surface import smooth, polys, tidy, fill, seams
from refs_cam import Photos
import soren

HERE = os.path.dirname(os.path.abspath(__file__))
CAMS = json.load(open(os.path.join(HERE, 'refs/soren_cams.json')))['cams']
WHEELS = dict(front=(1.331, 0.292), rear=(-1.340, 0.292), r=0.303, x=0.735, w=0.19)


# What the game needs to know (metres; doors: from z, to z, from y, to y).
INFO = dict(cowl=1.02, L=4.527, W=1.72, H=1.456, front=2.262, rear=-2.264, hinge=[.835, .922], door=[-.194, .922, .31, .955])


def wheel(lod):
    import parts
    return parts.wheel(lod, WHEELS['r'], WHEELS['w'])


def seg(ch, line):
    return np.hypot(*np.diff(np.array(line), axis=0).T).sum()


def distance(ch, line):
    """Grid of distances (metres along the skin) from a line on the chart, with its side (+ left of it)."""
    L = LineString(line)
    c = np.array(L.coords)
    X, Y = np.meshgrid(ch.s, ch.t, indexing='ij')
    q = np.stack([X.ravel(), Y.ravel()], 1)
    best = np.full(len(q), 1e9)
    sg = np.ones(len(q))
    for a, b in zip(c[:-1], c[1:]):
        d = b - a
        l = d @ d
        if l < 1e-12:
            continue
        t = np.clip((q - a) @ d / l, 0, 1)
        e = q - (a + t[:, None] * d)
        r = np.hypot(*e.T)
        w = r < best
        best[w] = r[w]
        sg[w] = np.sign(d[0] * e[w, 1] - d[1] * e[w, 0])
    return best.reshape(X.shape), sg.reshape(X.shape)


def crease(ch, line, h, w, fade=(0.1, 0.1), step=0):
    """Raises (or sinks) the skin along a line, dying away over `fade` metres at its ends."""
    d, sg = distance(ch, line)
    L = LineString(line)
    X, Y = np.meshgrid(ch.s, ch.t, indexing='ij')
    near = d < max(4 * w, 4 * step)
    k = np.zeros(X.shape)
    t = np.array([L.project(Point(a, b)) for a, b in zip(X[near], Y[near])])
    f = np.ones(len(t))
    for e, q in ((fade[0], t), (fade[1], L.length - t)):
        if e:
            f *= np.clip(q / e, 0, 1) ** 2 * (3 - 2 * np.clip(q / e, 0, 1))
    k[near] = f
    f = np.exp(-(d / w) ** 2)
    if step:  # a shoulder: below the line the skin stands out and falls back slowly
        # (which side is below: the one with the smaller t)
        c = np.array(line)
        below = np.where(Y < np.interp(X, *(c[np.argsort(c[:, 0])].T)), 1, 0)
        f = np.where(below, np.exp(-d / step), f)
    f = f * k
    for _ in range(3):  # (no sharper than the grid can carry)
        g = np.pad(f, 1, mode='edge')
        g = (g[:-2] + 2 * g[1:-1] + g[2:]) / 4
        f = (g[:, :-2] + 2 * g[:, 1:-1] + g[:, 2:]) / 4
    ch.push(h * f)
    ch.creases = getattr(ch, 'creases', [])
    for o in (-1.7 * w, -.8 * w, 0, .8 * w, 1.7 * w):
        g = L.parallel_offset(abs(o), 'left' if o > 0 else 'right') if o else L
        g = max(getattr(g, 'geoms', [g]), key=lambda x: x.length)
        ch.creases.append([g.interpolate(t).coords[0] for t in np.arange(0.01, g.length, 0.035)])


def build(lod):
    side, hood, boot = soren.charts()
    ph = Photos(CAMS)
    car = Car(lod)
    q = car.q
    m = car.m
    zy = lambda pts, step=0.02: [side.side(*p) for p in smooth(pts, step)]
    # ---- the lines of the body, as places on the surface
    arches = {}
    for k, r, dz, dy in (('front', 0.362, -0.02, 0.0), ('rear', 0.372, 0.0, 0.002)):
        z0, y0 = WHEELS[k]
        a = np.linspace(0, np.pi, 40)
        rim_ = [(z0 + dz + r * np.cos(t), y0 + dy + r * np.sin(t) * 0.985) for t in a]
        rim_ = [(rim_[0][0], 0.1)] + rim_ + [(rim_[-1][0], 0.1)]
        arches[k] = rim_
    # Wings swell a little over the wheels.
    for k, rim_ in arches.items():
        line = [side.side(z, max(y, 0.23)) for z, y in rim_[1:-1]]
        d, _ = distance(side, line)
        side.push(0.0085 * np.exp(-((d - 0.016) / 0.03) ** 2))
    # The bumpers' creases: a small step along the line, dying out towards the wheel.
    crease(side, ph.on(side, 'a', [(1318, 492), (1450, 503), (1560, 506), (1640, 506)], step=20), 0.0045, 0.016, (0.2, 0.1), step=0.05)
    crease(side, smooth([side.back(max(x, .0012), y) for x, y in smooth([(0, .645), (.33, .642), (.5, .63)], 0.03)] + ph.on(side, 'b', [(640, 551), (768, 540)], step=60), 0.02), 0.007, 0.018, (0, 0.25), step=0.06)
    crease(side, [side.back(max(x, .0012), y) for x, y in smooth([(0, .50), (.33, .497), (.55, .485), (.66, .47)], 0.03)], -0.005, 0.020, (0, 0.15))
    # Lines for the triangles to follow where the boot lid's back turns over into its top.
    if lod < 2:
        for k, y in enumerate((.925, .945, .965, .98) if lod else np.arange(.905, .99, .014)):
            side.creases.append([p for x in np.arange(.03 + .02 * (k % 2 if lod == 0 else 0), .62, (.045, .085)[lod]) for p in [side.back(x, y)] * (1 + lod)])
    # Bonnet: a soft raised middle, its edges running from the pillars to the grille.
    x = hood.P[..., 0]
    z = hood.P[..., 2]
    e = np.interp(z, [1.0, 1.5, 2.18], [0.52, 0.45, 0.30])
    hood.push(0.007 / (1 + np.exp((x - e) / 0.022)) * np.clip((2.12 - z) / 0.3, 0, 1) * np.clip((z - 1.0) / 0.15, 0, 1))

    W = side.whole()
    arch = {k: Polygon([side.side(z, y) if y > 0.2 else (side.side(z, 0.24)[0], side.t[0] - 0.05) for z, y in r]).buffer(0) for k, r in arches.items()}
    body = W.difference(unary_union(list(arch.values())))
    gap_a = zy([(.918, .19), (.916, .30), (.921, .46), (.922, .62), (.922, .786), (.924, .86), (.922, .925)])
    front_door = Polygon(gap_a[1:] + zy([(.922, .925), (.905, .955), (.86, .987), (.64, 1.165), (.40, 1.327), (.29, 1.374), (.18, 1.397), (0, 1.408), (-.18, 1.413), (-.34, 1.414)])
                         + zy([(-.34, 1.414), (-.27, 1.18), (-.207, .96), (-.192, .893), (-.185, .8), (-.182, .65), (-.187, .484), (-.194, .318)]) + zy([(-.194, .318), (.3, .312), (.916, .302)])).buffer(0)
    rear_door = Polygon(zy([(-.194, .318), (-.187, .484), (-.182, .65), (-.185, .8), (-.192, .893), (-.207, .96), (-.27, 1.18), (-.34, 1.414)])
                        + zy([(-.34, 1.414), (-.65, 1.412), (-.8, 1.408), (-.88, 1.402), (-.93, 1.387), (-.975, 1.358), (-1.031, 1.318), (-1.084, 1.276), (-1.135, 1.235), (-1.185, 1.192), (-1.221, 1.152), (-1.240, 1.106), (-1.244, 1.061), (-1.238, 1.0), (-1.222, .95), (-1.196, .896), (-1.168, .806), (-1.13, .714), (-1.067, .626), (-1.002, .536), (-.966, .435), (-.942, .328)])
                        + zy([(-.942, .328), (-.5, .322), (-.194, .318)])).buffer(0)
    dlo = Polygon(zy([(.862, .908), (.6, .92), (.296, .934), (-.169, .957), (-.5, .976), (-.88, .999), (-1.161, 1.016, 0)]) + zy([(-1.161, 1.016, 0), (-1.186, 1.055), (-1.192, 1.09), (-1.18, 1.128), (-1.143, 1.167), (-1.049, 1.247), (-.936, 1.318), (-.86, 1.355), (-.78, 1.372), (-.684, 1.379), (-.48, 1.381), (-.25, 1.379), (0, 1.366), (.18, 1.343), (.27, 1.318), (.35, 1.283), (.62, 1.118), (.80, .992), (.858, .945), (.868, .92), (.862, .908)])).buffer(0)
    # Lamps, straight from the photos.
    lamp = Polygon(ph.on(side, 'a', [(1405, 407), (1407, 401), (1414, 398, 0), (1493, 400), (1589, 401, 0), (1606, 436), (1623, 470, 0), (1600, 469), (1557, 460), (1503, 446), (1463, 441), (1404, 441, 0), (1405, 407)], step=6)).buffer(0)
    lamp = unary_union([lamp, lamp]).buffer(0.0)
    tail_o = Polygon(ph.on(side, 'b', [(400, 390, 0), (425, 393), (460, 404), (494, 429), (525, 459), (562, 490, 0), (470, 491), (386, 489, 0), (392, 440), (400, 390, 0)], step=6)).buffer(0)
    tail_i = Polygon(ph.on(side, 'b', [(317, 385, 0), (396, 391, 0), (389, 440), (383, 487, 0), (366, 478), (349, 453), (333, 435), (309, 428, 0), (317, 385, 0)], step=6)).buffer(0)
    # Front bumper with the surround of the grille: all that lies before this line.
    top = side.t[side.cv * soren.BELT]
    low = side.t[0]
    joint = ph.on(side, 'a', [(1200, 431), (1250, 433), (1330, 437), (1404, 441), (1480, 442)], step=20)
    inner = ph.on(side, 'a', [(1540, 440), (1589, 401)], step=20)
    corner = side.u(4)
    nose = Polygon([(-1, low), (joint[0][0], low), *joint, *inner, (corner, top + 0.02), (-1, top + 0.02)]).buffer(0).intersection(body)
    # The boot lid's back and the rear bumper.
    lid_side = ph.on(side, 'b', [(412, 300), (411, 318), (406, 350), (400, 390), (393, 440), (386, 489), (378, 512)], step=12)
    end = side.s[-1]
    lid_bot = [side.back(x, y) for x, y in ((.50, .700), (.4, .699), (.25, .699), (.1, .699), (0, .699))]
    lid = Polygon([(p[0], p[1]) for p in lid_side] + lid_bot + [(end + 1, lid_bot[-1][1]), (end + 1, top + 0.05), (lid_side[0][0], top + 0.05)]).buffer(0).intersection(W)
    joint_r = ph.on(side, 'b', [(860, 512), (826, 514), (700, 520), (620, 523), (597, 521), (580, 507), (562, 490, 0), (470, 491), (386, 489, 0), (378, 512, 0)], step=12)
    lid_up = [(p[0], p[1]) for p in lid_bot]
    tail = Polygon([(joint_r[0][0], low)] + joint_r + lid_up + [(end + 1, lid_bot[-1][1]), (end + 1, low)]).buffer(0).intersection(body)
    # Glass.
    U, V = side.u, side.v
    uv = lambda pts, step=0.05: [(np.interp(a, np.arange(len(side.s)) / side.cu, side.s), np.interp(b, np.arange(len(side.t)) / side.cv, side.t)) for a, b in smooth(pts, step)]
    screen = Polygon(uv([(8.06, 14.2), (8.08, 12.5), (8.1, 11.3), (8.2, 11.05), (8.5, 11.0), (9.2, 11.05), (9.75, 11.12), (9.88, 11.3), (9.9, 12.2), (9.92, 14.2)])).intersection(W)
    back = Polygon(uv([(13.03, 14.2), (13.04, 12.4), (13.06, 11.5), (13.18, 11.2), (13.6, 11.12), (14.3, 11.1), (14.8, 11.12), (14.93, 11.3), (14.94, 12.4), (14.95, 14.2)])).intersection(W)
    doors = unary_union([front_door, rear_door])
    cab = box(side.u(soren.C0), top, side.u(soren.C1), side.t[-1])
    # Front wing: from the bumper to the door; the line to the pillar runs up from the door's corner.
    p0 = gap_a[-1]
    fend = Polygon([(nose.bounds[0], low), (gap_a[0][0], low), *gap_a, side.side(.95, .945), (U(soren.C0), top + 0.01), (nose.bounds[0], top + 0.01)]).buffer(0)
    wing = body.intersection(fend).difference(unary_union([nose, lamp, doors, cab]))
    sill_line = zy([(1.2, .303), (.916, .302), (.3, .312), (-.194, .318), (-.5, .322), (-.942, .328), (-1.2, .335)])
    flap = Polygon(ph.on(side, 'b', [(664, 409), (700, 408), (745, 409), (756, 418), (757, 450), (755, 480), (745, 488), (700, 488), (668, 487), (658, 476), (658, 445), (658, 418), (664, 409)], step=8)).buffer(0)
    shell = body.difference(unary_union([nose, lamp, wing, doors, tail, lid, tail_o, screen, back, flap]))
    # ---- the front: grille, plate, intake, fog lamps
    fx = lambda pts, step=0.02: [side.front(max(x, -0.0), y) for x, y in smooth(pts, step)]
    grille = Polygon([(-0.2, side.front(0, .679)[1])] + fx([(0, .679), (.15, .678), (.297, .675, 0), (.26, .575), (.232, .497), (.215, .482), (.18, .478), (0, .477)]) + [(-0.2, side.front(0, .477)[1])]).buffer(0)
    intake = Polygon([(-0.2, side.front(0, .347)[1])] + fx([(0, .347), (.25, .349), (.440, .353), (.452, .345), (.43, .305), (.38, .268), (.30, .256), (0, .254)]) + [(-0.2, side.front(0, .254)[1])]).buffer(0)
    fog = Polygon(ph.on(side, 'a', [(1491, 566), (1498, 560), (1530, 560), (1556, 562), (1561, 575), (1566, 594), (1545, 594), (1510, 591), (1495, 583), (1491, 566)], step=6)).buffer(0)
    P1 = PAINT
    deep = 0.05 if lod < 2 else 0.0
    holes_f = unary_union([grille, intake, fog])
    car.skin('body', side, nose.difference(unary_union([holes_f, lamp])))
    car.skin('body', side, wing)
    car.skin('body', side, shell)
    # Boot lid: a sunken field for the plate, a lip over it.
    recess = Polygon(ph.on(side, 'b', [(215, 366), (306, 379), (309, 383), (306, 430), (299, 480), (293, 484), (215, 468)], step=8) + [(end + 1, side.back(0, .742)[1]), (end + 1, side.back(0, .908)[1])]).buffer(0).intersection(W)
    recess = Polygon([(end + 1, side.back(0, .906)[1])] + [side.back(x, y) for x, y in smooth([(0, .906), (.2, .905), (.318, .903), (.334, .894), (.330, .82), (.318, .742), (.300, .731), (.15, .730), (0, .730)], 0.02)] + [(end + 1, side.back(0, .730)[1])]).buffer(0)
    car.skin('body', side, lid.difference(unary_union([recess, tail_i])))
    refl = Polygon(ph.on(side, 'b', [(361, 637), (400, 639), (450, 643), (470, 655), (478, 662), (430, 661), (380, 658), (361, 637)], step=8)).buffer(0)
    car.skin('body', side, tail.difference(refl))
    if lod < 2:
        panel(m['body'], side, refl.buffer(-0.001), q, hexa('#5c0a0c'), K['clear'], lift=-0.002, depth=0.01)
        car.skin('body', side, flap)
    # Plate field.
    if lod < 2:
        r = shrink(side, recess, 0)
        d0 = 0.016
        lips(m['body'], side, ring(tidy(r, q)), 1, 0, d0, paint(0.8), 1, 1)
        panel(m['body'], side, r, q, P1, 1, lift=-d0, lip=False)
    else:
        panel(m['body'], side, recess, q, P1, 1, lip=False)
    if lod < 2:
        # The grip over the plate.
        L = [side.back(x, .915 - .012 * (x / .33) ** 4) for x in np.linspace(0, .335, 9)]
        rail(m['body'], side, L, .003, .0085, P1, 1, flat=.8)
    # ---- bonnet and boot lid
    hw = hood.whole()
    cowl_z = hood.near((0, .95, 1.0))[1]
    back_edge = hood.t[-1]
    bonnet = hw.intersection(Polygon([(-1, -1), (9, -1), (9, back_edge - 0.028), (.55, back_edge - 0.055), (-1, back_edge - 0.075)]))
    car.skin('body', hood, bonnet)
    panel(m['body'], hood, hw.difference(bonnet), q, BLACK, 0, lift=-0.012, lip=False)
    car.skin('body', boot, boot.whole())
    # ---- grille
    if lod < 2:
        lips(m['body'], side, ring(tidy(shrink(side, grille, 0), q)), 1, 0, 0.045, BLACK, 0, 1)
        panel(m['body'], side, shrink(side, grille, 0), Quality(.3, .1, .3, .004), hexa('#050506'), 0, lift=-0.045, lip=False)
        rim = shrink(side, grille, 0.001).difference(shrink(side, grille, 0.014))
        panel(m['body'], side, rim, q, DARK, 2, lift=0.002, depth=0.012)
        bars = (np.linspace(.505, .655, 8), np.linspace(.0225, .275, 7)) if lod == 0 else (np.linspace(.52, .65, 4), np.linspace(.05, .27, 3))
        gr = grille.buffer(-0.008)
        for y in bars[0]:
            L = clipped(side, [side.front(x, y) for x in np.linspace(0, .30, 7)], gr)
            rail(m['body'], side, L, -0.009, 0.0032, CHROME, 3)
        for x in bars[1]:
            L = clipped(side, [side.front(x, y) for y in np.linspace(.48, .678, 5)], gr)
            rail(m['body'], side, L, -0.010, 0.0032, CHROME, 3)
        badge(car, side.at(side.front(0, .582))[0] + [0, 0, .0], 1, 0.045)
    else:
        panel(m['body'], side, grille, q, hexa('#3b3e43'), 0, lip=False)
    # Lower intake with its body-coloured bar, and the fog lamps.
    hole = intake if lod == 2 else shrink(side, intake, 0)
    panel(m['body'], side, hole, Quality(.3, .1, .3, .004) if lod < 2 else q, hexa('#050506'), 0, lift=-deep, lip=False)
    panel(m['body'], side, fog, Quality(.3, .1, .3, .003) if lod < 2 else q, hexa('#2b2d31') if lod < 2 else hexa('#6b7078'), 0, lift=-deep * .9, lip=False)
    if lod < 2:
        lips(m['body'], side, ring(tidy(hole, q)), 1, 0, deep, paint(.45), 1, 1)
        lips(m['body'], side, ring(tidy(fog, q)), 1, 0, deep * .9, paint(.6), 1, 1)
        bar = [side.front(x, .303 + .008 * (x / .4) ** 2) for x in np.linspace(0, .41, 7)]
        rail(m['body'], side, bar, -0.012, 0.0075, P1, 1, flat=.75)
        for x in ((.06, .17, .28) if lod == 0 else (.17,)):
            rail(m['body'], side, [side.front(x, y) for y in (.258, .30, .345)], -0.02, 0.005, PLASTIC, 0)
        c = side.at((fog.centroid.x + (fog.bounds[0] - fog.centroid.x) * .0, fog.centroid.y))[0]
        c = np.array([c[0] + .005, c[1], deepest(side, (c[0], c[1]), .034, 1, .012)])
        bowl(m['body'], c, (0, 0, 1), .034, .03, segs=16 if lod == 0 else 8, rings=3 if lod == 0 else 1)
        bulb(m['lights'], c - [0, 0, .016], (0, 0, 1), .009, hexa('#fff3d6'), 8)
        revolve(m['glare'], c - [0, 0, .006], (0, 0, 1), [(.029, 0), (0, .002)], hexa('#fff0cc'), 0, 8)
        revolve(m['glass'], c, (0, 0, 1), [(.034, 0), (.02, .004), (0, .0055)], GLASS, K['clear'], 14 if lod == 0 else 8)
        revolve(m['body'], c, (0, 0, 1), [(.043, -.002), (.041, .004), (.034, .002)], DARK, 0, 16 if lod == 0 else 8)
    # ---- headlamps
    headlamp(car, side, lamp)
    tail_lamps(car, side, tail_o, tail_i)
    cowl = Polygon(uv([(8.0, 10.9, 0), (8.35, 10.9, 0), (8.35, 14.3, 0), (8.0, 14.3, 0), (8.0, 10.9, 0)])).buffer(0).difference(screen.buffer(-0.002)).intersection(W)
    panel(m['body'], side, cowl, q, BLACK, 0, lift=0.0012, lip=False)
    # ---- glass
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    for g in (screen, back):
        if lod < 2:
            car.skin('body', side, g.difference(seams(side, g).buffer(-0.022)), BLACK, K['gloss'], lift=-0.0025, depth=0.01)
            # (Its back, seen from the seats.)
            panel(m['body'], side, g.buffer(.012).intersection(W).difference(seams(side, g).buffer(-0.022)), Quality(.2, .06, .2, .002), BLACK, 0, lift=-0.0075, lip=False, back=True)
        panel(m['glass'] if lod < 2 else m['body'], side, shrink(side, g, 0.018) if lod < 2 else g, Quality(.16, .08, .12, .002) if lod == 0 else q, GLASS, 5 if lod < 2 else 2, lift=-0.0035 if lod < 2 else 0, lip=False)
    # ---- doors
    door(car, side, 'door', front_door, dlo, 'front', ph)
    door(car, side, 'body', rear_door, dlo, 'rear', ph)
    if lod < 2:
        # The openings behind the doors.
        for d in (front_door, rear_door):
            e = tidy(d.buffer(-0.004), Quality(.3, .1, .3, .004))
            lips(m['body'], side, ring(e), -1, -0.004, 0.075, lambda V, P: np.where(P[:, 1:2] > .93, hexa('#26282a'), paint(.45)), 0, 1)
        # Something dark behind every gap, and the lining of the cabin.
        dark = body.difference(unary_union([doors.buffer(-0.03), screen, back, holes_f, lamp, tail_o, tail_i, recess]))
        coarse = Quality(.4, .12, .4, .006)
        panel(m['body'], side, dark, coarse, hexa('#08090a'), 0, lift=-0.0145 if lod == 0 else -0.03, lip=False)
        roof = W.intersection(cab).difference(unary_union([doors, screen.buffer(.004), back.buffer(.004)]))
        # (Close under the skin at the feet of the front pillars, where there is little room for it.)
        for lift, foot in ((-0.03, False), (-0.011, True)):
            inside = Mesh()
            panel(inside, side, roof, Quality(.12, .04, .15, .002) if foot else Quality(.25, .06, .25, .003), hexa('#6f6b64'), K['soft'], lift=lift, lip=False, back=True)
            P, N, C, S, T = inside.arrays()
            y, z = P[T][..., 1], P[T][..., 2]
            T = T[((y < 1.24) & (z > .45)).all(1) if foot else ~((y < 1.13) & (z > .45)).any(1)]
            m['body'].add(P, N, T, C, S)
        for ch in (hood, boot):
            panel(m['body'], ch, ch.whole(), coarse, hexa('#08090a'), 0, lift=-0.0145 if lod == 0 else -0.03, lip=False)
    marker(car, side, ph)
    mirror(car, side)
    under(car, arches, side)
    INFO['plates'] = [plate(car, side, .398, 1), plate(car, side, .826, -1, .016)]
    if lod == 0:
        wipers(car, side, hood)
        badge(car, side.at(side.back(0, .968))[0], -1, 0.04)
        letters(car, 'body', side, 'SAMAND', .47, .945, .026, side.back)
        letters(car, 'body', side, 'SOREN', -.47, .945, .026, side.back)
        for x in (.30, .62):  # parking sensors
            p, u, v, n = frame(side, side.back(x, .565))
            revolve(m['body'], p, n, [(.0115, 0), (.011, .002), (0, .0028)], paint(.9), 1, 12)
    if lod < 2:
        # Aerial on the roof, exhaust.
        a = side.at(uv([(10.35, 14), (10.35, 14)])[0])[0]
        tube(car.one['body'], [a, a + [0, .02, -.004], a + [0, .10, -.075]], [.009, .005, .0022], BLACK, 0, 6)
        tube(car.one['body'], [(-.47, .235, -1.9), (-.47, .235, -2.16)], .024, hexa('#8d9198'), 3, 10 if lod == 0 else 6)
    return car, side


def ring(p):
    c = np.array(polys(p)[0].exterior.coords)[:-1]
    return c


def clipped(ch, line, region):
    g = LineString(line).intersection(region)
    g = max(getattr(g, 'geoms', [g]), key=lambda x: x.length)
    return list(g.coords)


def rail(out, ch, line, lift, r, color, surf, flat=1.0):
    if len(line) < 2:
        return
    st = np.array(line)
    N = ch.normal(st)
    P = ch.at(st) + N * lift
    if P[0][0] < 1e-3:
        P[0][0] = 0
    tube(out, P, r, color, surf, sides=4 if r < .005 else 6, up=N, flat=flat)


def headlamp(car, ch, lamp):
    lod, m, q = car.lod, car.m, car.q
    if lod == 2:
        panel(m['lights'], ch, lamp, q, hexa('#a9b2bc'), 10, lip=False)
        return
    rubber = lamp.buffer(-0.0008)
    lens = lamp.buffer(-0.0055)
    panel(m['body'], ch, rubber.difference(lens), q, BLACK, 0, lift=-0.0015, depth=0.012)
    panel(m['glass'], ch, lens, Quality(.12, .03, .1, .001) if lod == 0 else q, GLASS, K['clear'], lift=-0.002, lip=False)
    deep = 0.05
    e = tidy(lens, q)
    # The housing: bright walls, stepped floor.
    lips(m['body'], ch, ring(e), 1, -0.004, deep, hexa('#9aa1a9'), 9, 1)
    panel(m['body'], ch, e, Quality(.1, .04, .2, .002), hexa('#7d848c'), 9, lift=-deep, lip=False)
    segs, rings = (20, 4) if lod == 0 else (10, 2)
    for x, y, r in ((.555, .585, .044), (.452, .583, .041)):
        c = np.array([x, y, deepest(ch, (x, y), r, 1, .007)])
        bowl(m['body'], c, (0, 0, 1), r, .042, segs=segs, rings=rings)
        revolve(m['body'], c, (0, 0, 1), [(r + .005, -.012), (r + .004, .001), (r, .0)], CHROME, 3, segs)
        bulb(m['lights'], c - [0, 0, .024], (0, 0, 1), .0105, hexa('#fff6e2'), 8)
        revolve(m['glare'], c - [0, 0, .010], (0, 0, 1), [(r * .93, 0), (r * .4, .004), (0, .005)], hexa('#fff4dc'), 0, segs)
        if lod == 0:
            revolve(m['body'], c - [0, 0, .012], (0, 0, 1), [(.012, -.012), (.012, 0), (.009, .003), (0, .004)], CHROME, 3, 10)
    # The strip along the top (side light) and the turn signal in the outer corner.
    A = lamp.bounds
    pts = [(.70 - .045 * k, .640) for k in range(8)]
    line = [ch.front(x, y) for x, y in ((.69, .648), (.62, .655), (.54, .660), (.46, .664), (.40, .667))]
    for k, dy in enumerate((0, .009, .018) if lod == 0 else (.009,)):
        L = clipped(ch, [(a, b - dy) for a, b in line], lens.buffer(-.004))
        rail(m['body'], ch, L, -0.016 - .002 * k, .0032 if lod == 0 else .008, CHROME, 3)
    L = clipped(ch, [(a, b - .009) for a, b in line], lens.buffer(-.004))
    rail(m['lights'], ch, L, -0.022, .004, hexa('#f3f6fa'), 0)
    rail(m['glare'], ch, L, -0.0125, .005, hexa('#fff4dc'), 0)
    st = ch.side(1.80, .615)
    p, u, v, n = frame(ch, st)
    bowl(m['body'], p - n * .012, n, .024, .024, segs=segs, rings=rings, squash=(1, 1))
    bulb(m['body'], p - n * .026, n, .010, hexa('#c25a10'), 8)
    bulb(m['blink'], p - n * .022, n, .018, hexa('#ff8a1a'), 8)


def tail_lamps(car, ch, outer, inner):
    lod, m, q = car.lod, car.m, car.q
    ph = Photos(CAMS)
    # Clear above, red below; the dark line between them.
    cut = ph.on(ch, 'b', [(290, 424), (340, 430), (400, 435), (450, 436), (520, 437), (580, 438)], step=15)
    hi = max(p[1] for p in cut) + .3
    above = Polygon(cut + [(cut[-1][0], hi), (cut[0][0], hi)]).buffer(0)
    clear_o = Polygon(ph.on(ch, 'b', [(405, 397), (440, 402), (475, 419), (500, 436), (402, 435), (405, 397)])).buffer(0)
    for g in (outer, inner):
        up = g.intersection(above)
        lo = g.difference(above)
        if lod == 2:
            panel(m['lights'], ch, lo, q, hexa('#7a0f12'), 10, lip=False)
            panel(m['lights'], ch, up, q, hexa('#9c8f8f'), 10, lip=False)
            panel(m['brake'], ch, lo, q, hexa('#ff1a14'), 0, lift=.004, lip=False)
            continue
        lens = g.buffer(-0.004)
        panel(m['body'], ch, g.buffer(-0.0008).difference(lens), q, hexa('#160506'), 2, lift=-0.0005, depth=0.012)
        e = tidy(lens, q)
        gq = Quality(.12, .04, .12, .001) if lod == 0 else q
        clear = up.intersection(clear_o if g is outer else lens.buffer(-.004)).buffer(-0.002)
        panel(m['glass'], ch, lens.difference(clear), gq, GLASS, K['red'], lift=0.0, lip=False)
        panel(m['glass'], ch, clear, gq, GLASS, K['clear'], lift=0.0, lip=False)
        d = 0.034
        lips(m['body'], ch, ring(e), 1, -0.001, d, hexa('#4a0d10'), 9, 1)
        panel(m['body'], ch, e.intersection(above), Quality(.1, .05, .2, .002), hexa('#a9b0b8'), 9, lift=-d, lip=False)
        panel(m['body'], ch, e.difference(above), Quality(.1, .05, .2, .002), hexa('#5a1013'), 9, lift=-d, lip=False)
        # Bright ribs behind the clear part.
        x0, y0, x1, y1 = clear.bounds
        for y in np.linspace(y0 + .005, y1 - .004, 6 if lod == 0 else 2):
            g2 = LineString([(x0 - 1, y), (x1 + 1, y)]).intersection(clear.buffer(-.002))
            if g2.length > .02:
                L = [g2.interpolate(t, normalized=True).coords[0] for t in np.linspace(0, 1, 4)] if g2.geom_type == 'LineString' else None
                if L:
                    rail(m['body'], ch, L, -0.012, .0028 if lod == 0 else .007, CHROME, 3)
        cx, cy = clear.centroid.coords[0]
        p, u, v, n = frame(ch, (cx, cy))
        if g is outer:
            bulb(m['body'], p - n * .022, n, .012, hexa('#c25a10'), 8)
            bulb(m['blink'], p - n * .016, n, .024, hexa('#ff8a1a'), 8)
        else:
            superblob(m['reverse'], p - n * .02, [u, v, n], ((x1 - x0) * .42, (y1 - y0) * .40, .008), hexa('#f4f7ff'), 8, n=5, m=2)
        # The brake light: rows of diodes.
        red = lo.buffer(-0.007)
        if red.is_empty:
            continue
        x0, y0, x1, y1 = red.bounds
        nx, ny = max(2, int((x1 - x0) / .0165)), max(2, int((y1 - y0) / .0165))
        for i in range(nx if g is inner else int(nx * .62)):
            for j in range(ny):
                s = (x1 - (i + .5) * (x1 - x0) / nx, y0 + (j + .5) * (y1 - y0) / ny) if g is inner else (x1 - (i + .5) * (x1 - x0) / nx, y0 + (j + .5) * (y1 - y0) / ny)
                if not red.contains(Point(s)) or (lod == 1 and (i + j) % 2):
                    continue
                p, n = ch.at(s)[0], ch.normal(s)[0]
                if lod == 0:
                    revolve(m['body'], p - n * .014, n, [(.0055, 0), (.0042, .003), (0, .0045)], hexa('#8e1216'), 2, 6)
                revolve(m['brake'], p - n * .0135, n, [(.0062, 0), (.0046, .004), (0, .0055)] if lod == 0 else [(.012, 0), (0, .005)], hexa('#ff1a14'), 0, 6 if lod == 0 else 4)
        glow = red
        panel(m['brake'], ch, glow, Quality(.1, .05, .2, .002), hexa('#a50c0a'), 0, lift=-.028, lip=False)


def door(car, ch, part, region, dlo, which, ph):
    lod, m, q = car.lod, car.m, car.q
    win = region.buffer(-0.0042).intersection(dlo) if lod < 2 else region.intersection(dlo)
    win = max(polys(win), key=lambda p: p.area)
    h = handle(car, part, ch, ch.side(*((-.063, .799) if which == 'front' else (-1.029, .843))))
    steel = region.difference(win)
    if h is not None:
        steel = steel.difference(h)
    car.skin(part, ch, steel)
    # Black frame of the window (wide at the B pillar), then the glass a little further in.
    zc = lambda z, y: ch.side(z, y)
    if which == 'front':
        pane = win.intersection(Polygon([zc(-.155, .90), zc(-.185, 1.15), zc(-.232, 1.40), zc(-.3, 1.45), (zc(1.2, 1.40)), zc(1.2, .85), zc(.3, .88)]).buffer(0))
        sail = Polygon([zc(.655, .86), zc(.668, 1.12), zc(1.0, 1.0), zc(1.0, .85)]).buffer(0)
        panes = [pane.difference(sail)]
    else:
        fwd = Polygon([zc(-.268, .90), zc(-.30, 1.15), zc(-.375, 1.42), zc(-1.4, 1.42), zc(-1.4, .90), zc(-.8, .90)]).buffer(0)
        bar = LineString([zc(-.885, .95), zc(-.895, 1.2), zc(-.905, 1.42)]).buffer(.016, cap_style='flat')
        panes = polys(win.intersection(fwd).difference(bar))
    if lod == 2:
        g = unary_union(panes)
        panel(m[part], ch, g, q, GLASS, 2, lip=False)
        panel(m[part], ch, win.difference(g), q, BLACK, 0, lip=False)
    else:
        g = unary_union([p.buffer(-0.009) for p in panes])
        panel(m[part], ch, win.buffer(-0.0006).difference(g), q, BLACK, K['gloss'] if which else 0, lift=-0.0035, depth=0.012)
        panel(m['pane' if part == 'door' else 'glass'], ch, g.buffer(.003), Quality(.16, .08, .12, .002) if lod == 0 else q, GLASS, 5, lift=-0.0075, lip=False)
        # Inside of the door: card below, lining round the window.
        co = Quality(.16, .06, .3, .003) if lod == 0 else Quality(.35, .1, .4, .006)
        below = Polygon([(-9, -9), (99, -9), (99, dlo.bounds[1] + .0), (-9, dlo.bounds[1] + .0)])
        inside = region.buffer(-0.006)
        glassy = unary_union(panes).buffer(-.004)
        trim = lambda V, P: np.where(P[:, 1:2] > .93, hexa('#26282a'), paint(.6))
        card = Mesh()
        panel(card, ch, inside.difference(glassy), co, lambda V, P: np.where(P[:, 1:2] > .93, hexa('#57534e'), np.where(P[:, 1:2] > .62, hexa('#4a4845'), hexa('#2b2a2a'))), K['soft'], lift=-0.058, lip=False, back=True)
        P, N, C, S, T = card.arrays()
        if which == 'front':  # (no room for it in the corner by the mirror: there the black sheet has a back of its own)
            T = T[~((P[T][..., 1] > .92) & (P[T][..., 2] > .62)).any(1)]
            panel(m[part], ch, win.intersection(sail), co, BLACK, 0, lift=-0.012, lip=False, back=True)
        m[part].add(P, N, T, C, S)
        lips(m[part], ch, ring(tidy(inside, co)), 1, -0.008, .05, trim, lambda P: np.where(P[:, 1] > .93, 7, 1), 1)
        for w in polys(glassy):
            lips(m[part], ch, ring(tidy(w, co)), -1, -0.006, .052, BLACK, 0, 1)
        # Armrest, pull and inside handle (those of the front doors are fitted by the game).
        p, u, v, n = frame(ch, zc(.18 if which == 'front' else -.72, .70))
        if which == 'rear':
            superblob(m[part], p - n * .085, [u, v, n], (.20, .022, .032), hexa('#2b2a2a'), 7, n=5 if lod == 0 else 2, m=3 if lod == 0 else 1)
        p, u, v, n = frame(ch, zc(.42 if which == 'front' else -.45, .80))
        if which == 'rear':
            superblob(m[part], p - n * .062, [u, v, n], (.045, .012, .010), CHROME, 9, n=4 if lod == 0 else 2, m=2 if lod == 0 else 1)
    # Moulding along the doors, in the colour of the body.
    if lod < 2:
        top = lambda z: .5225 + (.562 - .489) / (-.981 - .911) * (z - .911) * 0 + 0
        a, b = (.895, -.165) if which == 'front' else (-.21, -.965)
        yy = lambda z: np.interp(z, [-.981, -.2, .911], [.535, .520, .497])
        bead(car, part, ch, [zc(z, yy(z)) for z in np.linspace(a, b, 12)], .058, .0085, ends=False)
    if which == 'front' and lod == 0:
        p, u, v, n = frame(ch, zc(-.117, .729))
        revolve(m[part], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)


def marker(car, ch, ph):
    """The small turn signal on the wing."""
    if car.lod == 2:
        return
    p, u, v, n = frame(ch, ch.side(1.040, .731))
    superblob(car.m['body'], p + n * .001, [u, v, n], (.026, .0135, .006), hexa('#c9ccd0'), K['clear'], n=5 if car.lod == 0 else 2, m=2, e=.35)
    superblob(car.m['blink'], p + n * .002, [u, v, n], (.024, .012, .0065), hexa('#ff8a1a'), 0, n=3, m=1, e=.35)


def mirror(car, ch):
    m = car.m['body'] if car.lod == 2 else car.m['door']
    k = [dict(n=12, m=9), dict(n=5, m=4), dict(n=3, m=2)][car.lod]
    first = len(m.pos)
    c = np.array([.862, 1.02, .625])
    t = .20
    out = np.array([np.cos(t), .02, np.sin(t) * -1.0])
    out /= np.linalg.norm(out)
    fwd = np.array([np.sin(t), 0, np.cos(t)])
    up = np.cross(fwd, out)
    up = up if up[1] > 0 else -up
    superblob(m, c + fwd * .012, [out, up, fwd], (.102, .061, .06), PAINT, 1, e=.62, half=True, **k)
    if car.lod < 2:
        superblob(m, c + fwd * .012, [out, up, -fwd], (.102, .061, .03), BLACK, 0, e=.62, half=True, **k)
        # The glass, in its frame.
        n = 20 if car.lod == 0 else 10
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        f = lambda v: np.sign(v) * np.abs(v) ** .62
        P = [c - fwd * .0195 + out * f(np.cos(x)) * .085 + up * f(np.sin(x)) * .046 for x in a]
        m.add([c - fwd * .0195] + P, [-fwd] * (n + 1), [(0, i + 1, (i + 1) % n + 1) for i in range(n)], hexa('#aab4bd'), 3)
        # Foot, on the black triangle at the corner of the window.
        superblob(m, (.772, .957, .70), [(.93, .22, -.3), (-.2, .97, 0), (.3, 0, .95)], (.055, .022, .045), BLACK, 0, e=.7, n=6 if car.lod == 0 else 2, m=4 if car.lod == 0 else 1)
        superblob(car.m['blink'], c + out * .077 + fwd * .045 + up * .005, [fwd, up, out], (.028, .009, .024), hexa('#ff8a1a'), 0, n=3, m=2, e=.6)
        P = np.concatenate(m.pos[first:])
        INFO['mirror'] = [[round(float(a) - .002, 3), round(float(b) + .002, 3)] for a, b in zip(P.min(0), P.max(0))]


def badge(car, p, sgn, h, wide=1.0):
    """A plain shield (no maker's emblem)."""
    out = car.one['body']
    z = np.array([0, 0, sgn], float)
    for k, d, c, s in ((1, .004, CHROME, 3), (.80, .0055, DARK, 2)):
        P = [(-.62, .95), (0, 1.0), (.62, .95), (.70, .45), (.52, -.35), (0, -1.0), (-.52, -.35), (-.70, .45)]
        V = [np.array(p) + z * (d + .003) + np.array([x * h * k * wide, y * h * k, 0]) for x, y in P]
        T = [(0, i, i + 1) for i in range(1, 7)]
        out.add(V, [z] * 8, T, c, s)
        for i in range(8):
            a, b = V[i], V[(i + 1) % 8]
            n = norm(np.cross(b - a, z))
            n = n if n @ (a - np.array(p)) > 0 else -n
            out.add([a, b, b - z * .012, a - z * .012], [n] * 4, [(0, 1, 2), (0, 2, 3)], c, s)
    o = np.array(p) + z * .011
    tube(out, [o + [-.006, -.022, 0], o + [.004, -.006, 0], o + [-.004, .008, 0], o + [.008, .024, 0]], .0035, CHROME, 3, 5, up=(0, 0, 1))


def wipers(car, ch, hood):
    out = car.one['body']
    for x0, x1, xp in ((.62, .08, .50), (.02, -.50, -.10)):
        P = []
        for t in np.linspace(0, 1, 9):
            x = x0 + (x1 - x0) * t
            y = .972 + .025 * np.sin(np.pi * t * .5)
            s = ch.cast((abs(x), y, 4), (0, 0, -1))
            p, n = ch.at(s)[0], ch.normal(s)[0]
            f = np.array([np.sign(x) or 1, 1, 1])
            P.append(((p + n * .008) * f, n * f))
        tube(out, [p for p, _ in P], .0045, BLACK, 4, 5, up=np.array([n for _, n in P]))
        a = P[4][0]
        b = np.array([xp, .925, 1.04])
        tube(out, [b, (a + b) / 2 + [0, .02, .01], a + [0, .006, .004]], .005, BLACK, 0, 5)


def under(car, arches, ch):
    """Wheel housings and the floor."""
    m = car.m['body']
    c = hexa('#0b0c0d')
    n = 14 if car.lod == 0 else 8 if car.lod == 1 else 5
    for k, r in arches.items():
        z0, y0 = WHEELS[k]
        R = max(np.hypot(p[0] - z0, p[1] - y0) for p in r if p[1] > y0) + .003
        a0 = max(np.arcsin((.238 - y0) / R), -.24)  # (down to the sill, not below it)
        a = np.linspace(a0, np.pi - a0, n)
        for x0, x1 in ((.80, .50),):
            V, N = [], []
            for t in a:
                d = np.array([0, np.sin(t), np.cos(t)])
                xe = ch.at(ch.side(z0 + R * d[2], max(.235, y0 + R * d[1])))[0][0] - .004
                for x in (xe, x1):
                    V.append(np.array([x, y0, z0]) + d * R)
                    N.append(-d)
            T = [t for i in range(n - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
            m.add(V, N, T, c, 4)
            C = [np.array([x1, y0, z0])] + [np.array([x1, y0, z0]) + np.array([0, np.sin(t), np.cos(t)]) * R for t in a]
            m.add(C, [(1, 0, 0)] * len(C), [(0, i, i + 1) for i in range(1, n)], c, 4)
    zs = [(-2.06, .46), (-1.95, .66), (-1.72, .72), (-1.70, .50), (-.98, .50), (-.96, .735), (.94, .75), (.96, .50), (1.69, .50), (1.71, .73), (1.95, .66), (2.13, .36)]
    V = [p for z, w in zs for p in ((0, .225, z), (w - .03, .232, z))]
    T = [t for i in range(len(zs) - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
    m.add(V, [(0, -1, 0)] * len(V), T, c, 4)
    if car.lod < 2:
        # The bulkhead between the engine and the cabin, up to the foot of the windscreen.
        z = 1.03
        ys = np.linspace(.24, .97, 9)
        w = [min(.72, ch.at(ch.side(z, min(y, .90)))[0][0] - .05) for y in ys]
        V = [p for y, x in zip(ys, w) for p in ((0, y, z), (x, y, z - .05 * (x / .72) ** 2))]
        V = [(x, min(y, ch.at(ch.near((x, y, q)))[0][1] - .012) if y > .9 else y, q) for x, y, q in V]
        T = [t for i in range(len(ys) - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
        for s in (-1, 1):
            m.add(V, [(0, 0, s)] * len(V), T, hexa('#1b1c1e'), 7)
        V = [(0, .225, -1.0), (.74, .225, -1.0), (0, .225, 1.0), (.74, .225, 1.0)]
        m.add(V, [(0, 1, 0)] * 4, [(0, 1, 3), (0, 3, 2)], hexa('#1a1a1b'), 6)
