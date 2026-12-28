"""The Samand LX: the body of the Soren (same shell and doors) with its own nose, tail, lamps and bumpers, measured on
two photographs of the car (refs/samand.py). Two liveries: the city's yellow cab and the patrol car.
   python export.py samand-taxi … , python export.py samand-police …"""
import json
import os
from shapely.affinity import scale as _scale
import soren
import wheels
from kit import *
from refs_cam import Photos
from lettering import word

CAMS = json.load(open(os.path.join(HERE, 'refs/samand_cams.json')))['cams']
WHEELS = dict(front=(1.331, 0.292), rear=(-1.340, 0.292), r=0.303, x=0.735, w=0.19)
INFO = dict(cowl=1.02, L=4.527, W=1.72, H=1.456, front=2.262, rear=-2.264, hinge=[.835, .922], door=[-.194, .922, .31, .955])
VARIANT = 'taxi'
GREEN, INK = hexa('#0d6a4b'), hexa('#141512')


def wheel(lod):
    return wheels.samand_cover(lod)


def on_side(B, g, zc, yc, left):
    """A flat shape laid on the side of the car so that it reads from there. left: the car's left side."""
    out = []
    for p in polys(g):
        ring_ = lambda c: [B.side.side(zc + (-x if left else x), yc + y) for x, y in np.array(c)[:-1]]
        out.append(Polygon(ring_(p.exterior.coords), [ring_(h.coords) for h in p.interiors]).buffer(0))
    return unary_union(out)


def decal(B, region, color, surf=1, chart=None):
    """Another colour of paint (or a film): the panels made after this carry it."""
    B.car.paints.setdefault(id(chart or B.side), []).append((region, color, surf))


def write(B, g, zc, yc, color, lift=.003):
    """A word on both sides of the body (on parts that stay with the body)."""
    if B.lod == 2:
        return
    q = Quality(.2, .2, .4, .0006 if B.lod == 0 else .003)
    for left in (True, False):
        r = on_side(B, g, zc, yc, left)
        M = Mesh()
        panel(M, B.side, r, q, color, 0, lift=lift, lip=False)
        B.car.one['body'].merge(M, flipped=not left)


def build(lod):
    B = Body(lod, soren.charts(), WHEELS)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .93, .62
    side, hood, boot, m, q, W = B.side, B.hood, B.boot, B.m, B.q, B.W
    ph = Photos(CAMS)
    a = lambda pts, step=8: ph.on(side, 'a', pts, step=step)
    b = lambda pts, step=8: ph.on(side, 'b', pts, step=step)
    zy = lambda pts, step=0.02: B.line(['s', *pts], step)
    zy = lambda pts, step=0.02: [side.side(*p) for p in smooth(pts, step)]
    B.arches(front=(0.362, -0.02, 0.0, .0085), rear=(0.372, 0.0, 0.002, .0085))
    end, low, top = side.s[-1], side.t[0], B.top_t()
    # ---- the nose stands a little further back than the Soren's above the bumper (both halves of the grille in photo a)
    up = lambda k, a_, b_: np.clip((k - a_) / (b_ - a_), 0, 1) ** 2 * (3 - 2 * np.clip((k - a_) / (b_ - a_), 0, 1))
    for ch in (side, hood):
        x, y, z = np.moveaxis(ch.P, -1, 0)
        ch.P = ch.P.copy()
        ch.P[..., 2] -= .034 * up(y, .50, .62) * (1 - up(np.abs(x), .34, .62)) * up(z, 1.70, 2.0)
        if ch is side:  # and its rear bumper ends higher over the road (photo b)
            ch.P[..., 1] += .095 * up(.46 - y, 0, .20) * up(-z, 1.64, 1.86)
        ch.refresh()
    # ---- creases: the bumpers' shoulders, the groove under them
    B.crease([['f', (0, .603), (.3, .600), (.55, .600)], ['s', (1.9, .596), (1.75, .592)]], .005, .016, (0, .12), step=.05)
    B.crease([['b', (0, .640), (.33, .636), (.5, .628)], ['s', (-2.0, .625), (-1.78, .622)]], .006, .018, (0, .2), step=.06)
    B.crease([['b', (0, .432), (.35, .428), (.55, .426)], ['s', (-2.0, .420), (-1.76, .400)]], -.003, .018, (0, .1), step=.06)
    B.crease([['f', (.30, .335), (.5, .332), (.64, .331)], ['s', (1.86, .326), (1.74, .322)]], -.003, .010, (.1, .05))
    if lod < 2:
        for k, y in enumerate((.925, .945, .965, .98) if lod else np.arange(.905, .99, .014)):
            side.creases.append([p for x in np.arange(.03 + .02 * (k % 2 if lod == 0 else 0), .62, (.045, .085)[lod]) for p in [side.back(x, y)] * (1 + lod)])
    x, z = hood.P[..., 0], hood.P[..., 2]
    e = np.interp(z, [1.0, 1.5, 2.18], [0.52, 0.45, 0.32])
    hood.push(0.006 / (1 + np.exp((x - e) / 0.022)) * np.clip((2.12 - z) / 0.3, 0, 1) * np.clip((z - 1.0) / 0.15, 0, 1))
    # ---- doors and windows (as on the Soren)
    body = B.body
    gap_a = zy([(.918, .19), (.916, .30), (.921, .46), (.922, .62), (.922, .786), (.924, .86), (.922, .925)])
    front_door = Polygon(gap_a[1:] + zy([(.922, .925), (.905, .955), (.86, .987), (.64, 1.165), (.40, 1.327), (.29, 1.374), (.18, 1.397), (0, 1.408), (-.18, 1.413), (-.34, 1.414)])
                         + zy([(-.34, 1.414), (-.27, 1.18), (-.207, .96), (-.192, .893), (-.185, .8), (-.182, .65), (-.187, .484), (-.194, .318)]) + zy([(-.194, .318), (.3, .312), (.916, .302)])).buffer(0)
    rear_door = Polygon(zy([(-.194, .318), (-.187, .484), (-.182, .65), (-.185, .8), (-.192, .893), (-.207, .96), (-.27, 1.18), (-.34, 1.414)])
                        + zy([(-.34, 1.414), (-.65, 1.412), (-.8, 1.408), (-.88, 1.402), (-.93, 1.387), (-.975, 1.358), (-1.031, 1.318), (-1.084, 1.276), (-1.135, 1.235), (-1.185, 1.192), (-1.221, 1.152), (-1.240, 1.106), (-1.244, 1.061), (-1.238, 1.0), (-1.222, .95), (-1.196, .896), (-1.168, .806), (-1.13, .714), (-1.067, .626), (-1.002, .536), (-.966, .435), (-.942, .328)])
                        + zy([(-.942, .328), (-.5, .322), (-.194, .318)])).buffer(0)
    dlo = Polygon(zy([(.862, .908), (.6, .92), (.296, .934), (-.169, .957), (-.5, .976), (-.88, .999), (-1.161, 1.016, 0)]) + zy([(-1.161, 1.016, 0), (-1.186, 1.055), (-1.192, 1.09), (-1.18, 1.128), (-1.143, 1.167), (-1.049, 1.247), (-.936, 1.318), (-.86, 1.355), (-.78, 1.372), (-.684, 1.379), (-.48, 1.381), (-.25, 1.379), (0, 1.366), (.18, 1.343), (.27, 1.318), (.35, 1.283), (.62, 1.118), (.80, .992), (.858, .945), (.868, .92), (.862, .908)])).buffer(0)
    zc = side.side
    sail = Polygon([zc(.655, .86), zc(.668, 1.12), zc(1.0, 1.0), zc(1.0, .85)]).buffer(0)
    pane_f = Polygon([zc(-.155, .90), zc(-.185, 1.15), zc(-.232, 1.40), zc(-.3, 1.45), (zc(1.2, 1.40)), zc(1.2, .85), zc(.3, .88)]).buffer(0).difference(sail)
    fwd = Polygon([zc(-.268, .90), zc(-.30, 1.15), zc(-.375, 1.42), zc(-1.4, 1.42), zc(-1.4, .90), zc(-.8, .90)]).buffer(0)
    pane_r = fwd.difference(LineString([zc(-.885, .95), zc(-.895, 1.2), zc(-.905, 1.42)]).buffer(.016, cap_style='flat'))
    doors = unary_union([front_door, rear_door])
    cab = box(side.u(soren.C0), top, side.u(soren.C1), side.t[-1])
    screen = B.uv([(8.06, 14.2), (8.08, 12.5), (8.1, 11.3), (8.2, 11.05), (8.5, 11.0), (9.2, 11.05), (9.75, 11.12), (9.88, 11.3), (9.9, 12.2), (9.92, 14.2)])
    back = B.uv([(13.03, 14.2), (13.04, 12.4), (13.06, 11.5), (13.18, 11.2), (13.6, 11.12), (14.3, 11.1), (14.8, 11.12), (14.93, 11.3), (14.94, 12.4), (14.95, 14.2)])
    # ---- nose: lamp, bumper, grille piece
    lamp = Polygon(a([(1383, 640), (1386, 633), (1394, 631, 0), (1500, 631), (1560, 624), (1581, 619, 0), (1594, 634), (1605, 655), (1613, 678, 0), (1560, 688), (1500, 695), (1440, 698), (1398, 696, 0), (1386, 688), (1382, 668), (1383, 640)], 6)).buffer(0)
    joint = a([(1160, 678), (1200, 679), (1280, 683), (1386, 688, 0), (1398, 696, 0), (1440, 698), (1500, 695), (1560, 688), (1613, 678, 0)], 14) + B.line([['f', (.400, .598), (.3, .590), (.15, .586), (0, .585)]], .03)
    nose = Polygon([(-1, low), (joint[0][0], low), *joint, (-1, joint[-1][1])]).buffer(0).intersection(body)
    face = Polygon([(-1, joint[-1][1])] + joint[::-1] + [(joint[0][0], top + .02), (-1, top + .02)]).buffer(0)
    corner = side.u(4)
    mask = Polygon([(-1, joint[-1][1])] + joint[::-1][:len(joint)] + a([(1386, 633), (1394, 631), (1500, 631), (1581, 619)], 14) + [(corner, top + .02), (-1, top + .02)]).buffer(0).difference(lamp).intersection(face).intersection(W)
    mask = max(polys(mask.intersection(box(-1, low, side.front(.45, .64)[0], top + 1))), key=lambda p: p.area)
    p0 = gap_a[-1]
    fend = Polygon([(nose.bounds[0], low), (gap_a[0][0], low), *gap_a, zc(.95, .945), (side.u(soren.C0), top + 0.01), (nose.bounds[0], top + 0.01)]).buffer(0)
    wing = body.intersection(fend).difference(unary_union([nose, lamp, mask, doors, cab]))
    # ---- tail
    tail_o = Polygon(b([(655, 461, 0), (700, 463), (745, 475), (785, 500), (815, 535), (839, 564, 0), (740, 567), (637, 567, 0), (647, 512), (655, 461, 0)], 6)).buffer(0)
    tail_i = Polygon(b([(524, 452, 0), (590, 456), (653, 460, 0), (645, 512), (636, 566, 0), (570, 562), (507, 557, 0), (516, 505), (524, 452, 0)], 6)).buffer(0)
    lid_side = b([(674, 366), (671, 385), (664, 420), (654, 461), (645, 512), (636, 567), (628, 607)], 12)
    lid_bot = [side.back(x_, y) for x_, y in ((.505, .690), (.4, .690), (.25, .690), (.1, .690), (0, .690))]
    lid = Polygon([(p[0], p[1]) for p in lid_side] + lid_bot + [(end + 1, lid_bot[-1][1]), (end + 1, top + 0.05), (lid_side[0][0], top + 0.05)]).buffer(0).intersection(W)
    joint_r = b([(1180, 590), (1097, 594), (1000, 602), (880, 609, 0), (843, 565, 0), (740, 567), (637, 567, 0), (628, 607, 0)], 12)
    tail = Polygon([(joint_r[0][0], low)] + joint_r + lid_bot + [(end + 1, lid_bot[-1][1]), (end + 1, low)]).buffer(0).intersection(body)
    flap = Polygon(Photos(json.load(open(os.path.join(HERE, 'refs/soren_cams.json')))['cams']).on(side, 'b', [(664, 409), (700, 408), (745, 409), (756, 418), (757, 450), (755, 480), (745, 488), (700, 488), (668, 487), (658, 476), (658, 445), (658, 418), (664, 409)], step=8)).buffer(0)
    shell = body.difference(unary_union([nose, lamp, mask, wing, doors, tail, lid, tail_o, screen, back, flap]))
    police = VARIANT == 'police'
    spots = dict(tail_o=tail_o, lamp=lamp)
    (green if police else print_)(B, spots)
    # ---- openings of the nose
    grille = B.poly(('f', (.288, .688, 0), (.2, .692), (.046, .694, 0), (.058, .650), (.079, .602, 0), (.15, .597), (.226, .603, 0), (.258, .640), (.288, .688, 0)))
    intake = B.poly(('f', (0, .423), (.2, .418), (.4, .408), (.565, .397, 0), (.572, .350), (.560, .322, 0), (.4, .306), (.2, .298), (0, .296)))
    fog = B.poly(('f', (.655, .386, 0), (.62, .392), (.583, .394, 0), (.588, .355), (.580, .318, 0), (.62, .322), (.650, .330), (.662, .355), (.655, .386, 0)))
    B.skin(nose.difference(unary_union([intake, fog, lamp])))
    B.skin(mask.difference(grille))
    B.skin(wing)
    B.skin(shell)
    recess = B.poly(('b', (0, .896), (.2, .895), (.285, .891), (.303, .878), (.300, .80), (.292, .742), (.278, .728), (.15, .727), (0, .727)))
    B.skin(lid.difference(unary_union([recess, tail_i])))
    B.skin(tail)
    if lod < 2:
        B.skin(flap)
    B.recess(recess, .013, wall=paint(.8), floor=PAINT, wsurf=1, fsurf=1, floorq=q)
    if lod < 2:  # the lip over the plate
        L = [side.back(x_, .915 - .014 * (x_ / .42) ** 3) for x_ in np.linspace(0, .41, 10)]
        rail(m['body'], side, L, .003, .0075, PAINT, 1, flat=.8)
    # ---- bonnet, boot lid
    hw, be = hood.whole(), hood.t[-1]
    bonnet = hw.intersection(Polygon([(-1, -1), (9, -1), (9, be - 0.028), (.55, be - 0.055), (-1, be - 0.075)]))
    B.car.skin('body', hood, bonnet)
    panel(m['body'], hood, hw.difference(bonnet), q, BLACK, 0, lift=-0.012, lip=False)
    B.car.skin('body', boot, boot.whole())
    # ---- grille: two dark openings with upright bars, the shield on the rib between them
    B.recess(grille, .035, wall=BLACK)
    B.bars(grille, [[('f', x_ * (1 - .16 * t) + .022 * t, .70 - .11 * t) for t in np.linspace(0, 1, 6)] for x_ in (np.linspace(.075, .262, 8) if lod == 0 else (.10, .17, .235))], -.007, .0042, hexa('#1c1d20'), 0)
    if lod < 2:
        badge(B.car, side.at(side.front(0, .648))[0], 1, .044)
    B.recess(intake, .05, wall=PLASTIC, floor=hexa('#050506'))
    B.bars(intake, [[('f', x_, y) for x_ in np.linspace(0, .58, 8)] for y in ((.333, .362, .391) if lod == 0 else (.36,))], -.02, .0055, PLASTIC, 0)
    B.recess(fog, .04, wall=PLASTIC, floor=hexa('#202226'))
    if lod < 2:
        c = np.array([.622, .355, deepest(side, (.622, .355), .026, 1, .012)])
        bowl(m['body'], c, (0, 0, 1), .030, .028, segs=16 if lod == 0 else 8, rings=3 if lod == 0 else 1)
        bulb(m['lights'], c - [0, 0, .015], (0, 0, 1), .009, hexa('#fff3d6'), 8)
        revolve(m['glare'], c - [0, 0, .006], (0, 0, 1), [(.026, 0), (0, .002)], hexa('#fff0cc'), 0, 8)
        revolve(m['glass'], c, (0, 0, 1), [(.030, 0), (.018, .004), (0, .0055)], GLASS, K['clear'], 14 if lod == 0 else 8)
    # ---- headlamps: two reflectors, the turn signal in the outer end
    lens = B.lampbox(lamp, .055, far=(hexa('#a9b2bc'), None))
    if lens is not None:
        B.bowl(.482, .650, .040)
        B.bowl(.592, .650, .037)
        p, u, v, n = frame(side, zc(1.925, .652))
        segs, rings = (18, 3) if lod == 0 else (9, 1)
        bowl(m['body'], p - n * .014, n, .032, .030, segs=segs, rings=rings)
        bulb(m['body'], p - n * .030, n, .010, hexa('#c25a10'), 8)
        bulb(m['blink'], p - n * .024, n, .021, hexa('#ff8a1a'), 8)
        bulb(m['lights'], np.array([.536, .628, deepest(side, (.536, .628), .012, 1, .02)]), (0, 0, 1), .007, hexa('#f3f6fa'), 8)
    # ---- tail lamps: red with a clear field above, the signal in the outer, the reversing lamp in the inner one
    clear_o = Polygon(b([(654, 481, 0), (700, 480), (738, 486), (760, 500), (771, 512, 0), (710, 514), (648, 516, 0), (654, 481, 0)], 6)).buffer(0)
    clear_i = Polygon(b([(533, 467, 0), (590, 472), (643, 477, 0), (637, 513, 0), (590, 509), (541, 505, 0), (533, 467, 0)], 6)).buffer(0)
    for g, cl in ((tail_o, clear_o), (tail_i, clear_i)):
        lens = B.lampbox(g, .036, (('red', None), ('clear', cl)), far=(hexa('#8a1214'), g.difference(cl)), seal=hexa('#1a0607'), wall=hexa('#4a0d10'), floor=hexa('#5a1013'), lens_lift=0)
        if lens is None:
            continue
        panel(m['body'], side, cl, Quality(.1, .05, .2, .002), hexa('#a9b0b8'), 9, lift=-.030, lip=False)
        B.ribs(cl, 6, -.012, .0026, CHROME, 3)
        red = lens.difference(cl.buffer(.006))
        under_ = red.intersection(box(-1, low, end + 1, cl.bounds[1] + .004))
        B.ribs(red, 9, -.010, .0016, hexa('#7c1518'), 2)
        B.lit('brake', under_, hexa('#ff1a14'), -.020)
        c = cl.centroid.coords[0]
        p, u, v, n = frame(side, c)
        if g is tail_o:
            bulb(m['body'], p - n * .026, n, .012, hexa('#c25a10'), 8)
            bulb(m['blink'], p - n * .020, n, .026, hexa('#ff8a1a'), 8)
        else:
            superblob(m['reverse'], p - n * .02, [u, v, n], (.075, .016, .008), hexa('#f4f7ff'), 8, n=5, m=2)
    # ---- black mouldings let into the bumpers and along the doors
    B.strip([['f', (.350, .528), (.45, .524), (.56, .522)], ['s', (1.98, .527), (1.85, .534), (1.738, .546)]], .050, .007)
    B.strip([['b', (0, .563), (.2, .562), (.338, .560), (.5, .562), (.62, .566)], ['s', (-2.03, .577), (-1.9, .576), (-1.72, .574)]], .048, .007)
    yy = lambda z_: np.interp(z_, [-1.0, -.17, .9, 1.0], [.543, .508, .491, .494])
    for part, z0, z1 in (('body', -.965, -.206), ('door', -.170, .900), ('body', .932, .992)):
        B.strip(['s', *[(z_, float(yy(z_))) for z_ in np.linspace(z0, z1, 8)]], .042, .008, part=part, region=None)
    # ---- glass and doors
    cowl = B.uv([(8.0, 10.9, 0), (8.35, 10.9, 0), (8.35, 14.3, 0), (8.0, 14.3, 0), (8.0, 10.9, 0)]).difference(screen.buffer(-0.002))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=0.0012, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    B.screen(screen)
    B.screen(back)
    hf = handle(B.car, 'door', side, zc(-.017, .799), color=BLACK, surf=0)
    hr = handle(B.car, 'body', side, zc(-1.036, .843), color=BLACK, surf=0)
    B.door('front', front_door, dlo, [pane_f], sail, hole=hf)
    B.door('rear', rear_door, dlo, polys(pane_r), hole=hr)
    B.inside_rear(-.72, -.45, .70, .80)
    if lod == 0:
        p, u, v, n = frame(side, zc(-.117, .728))
        revolve(m['door'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
    B.openings(front_door, rear_door)
    B.linings([front_door, rear_door], [screen, back], cab, (1.13, .45))
    B.signal(zc(1.026, .739))
    B.mirror((.862, 1.02, .625), color=PAINT if police else BLACK, surf=1 if police else 0, foot=((.772, .957, .70), (.055, .022, .045)))
    B.under([(-2.06, .50), (-1.95, .66), (-1.72, .72), (-1.70, .50), (-.98, .50), (-.96, .735), (.94, .75), (.96, .50), (1.69, .50), (1.71, .73), (1.95, .66), (2.13, .36)])
    INFO['plates'] = [plate(B.car, side, .490, 1), plate(B.car, side, .806, -1, .013)]
    if lod == 0:
        B.wipers(((.62, .08, .50), (.02, -.50, -.10)), (.925, 1.04))
        badge(B.car, side.at(side.back(0, .955))[0], -1, 0.034)
        letters(B.car, 'body', side, 'SAMAND', -.42, .705, .020, side.back)
        letters(B.car, 'body', side, 'LX', .46, .708, .024, side.back)
    one = B.car.one['body']
    if lod < 2:
        tube(one, [(-.47, .315, -1.9), (-.47, .305, -2.17)], .022, hexa('#6d7177'), 3, 10 if lod == 0 else 6)
        # Aerial: a whip on the left rear wing.
        p, n = side.at(side.cast((.668, 3, -1.745), (0, -1, 0)))[0], np.array([0, 1.0, 0])
        revolve(one, p, n, [(.017, -.004), (.013, .012), (.006, .034), (0, .036)], BLACK, 0, 10 if lod == 0 else 5)
        tube(one, [p + [0, .03, 0], p + [0, .22, -.010], p + [0, .42, -.022]], [.0035, .0026, .0018], hexa('#2a2b2e'), 3, 5)
    (patrol if police else cab_)(B)
    return B.car, side


def green(B, g):
    """The band along the sides of the patrol cars."""
    side = B.side
    zc = side.side
    rims = B.rims
    over = lambda k: [zc(z, y) for z, y in np.array(rims[k])[1:-1][:: 3 if B.lod == 0 else 5]]
    upper = [(1.875, .700), (1.80, .735), (1.65, .775), (1.45, .812), (1.2, .838), (.9, .850), (.4, .852), (-.2, .855), (-.9, .862), (-1.5, .868), (-1.9, .880)]
    band = Polygon([zc(*p) for p in smooth([(p[0], p[1]) for p in upper], .05)] + [side.back(.60, .905), side.back(.585, .885)] + [p for p in B.line([['b', (.60, .876)], ['s']][:1] + [['s', (-2.10, .860), (-2.05, .765), (-2.02, .725), (-1.93, .700), (-1.78, .690)]], .04)]
                   + [zc(-.98, .560), zc(-.2, .545), zc(.9, .530), zc(1.02, .530), zc(1.70, .655), zc(1.85, .655)]).buffer(0)
    away = unary_union([B.arch.buffer(.026), g['tail_o'].buffer(.016), g['lamp'].buffer(.014)])
    band = max(polys(band.difference(away)), key=lambda p: p.area).buffer(-.012).buffer(.012)
    decal(B, band, GREEN)


def patrol(B):
    """The words on the doors and the bar on the roof."""
    write(B, word('پلیس', .150), -.60, .715, hexa('#f2f4f4'))
    write(B, word('تهران', .085), -.60, .420, GREEN)
    write(B, word('۱۱۰', .120), .36, .700, hexa('#f2f4f4'))
    # The light bar: feet, base, three domes with a bright middle, lamps in its face.
    one = B.car.one
    y, z = INFO['H'] + .012, -.28
    n = dict(n=14, m=8) if B.lod == 0 else dict(n=6, m=4) if B.lod == 1 else dict(n=3, m=2)
    A = [(1, 0, 0), (0, 1, 0), (0, 0, 1)]
    slab(one['body'], (0, y + .038, z), (1.16, .034, .26), hexa('#17181b'), 2)
    superblob(one['body'], (0, y + .098, z), A, (.135, .058, .150), hexa('#d5d9de'), 3, e=.32, **n)
    if B.lod == 2:
        for s, c in ((1, '#c0101c'), (-1, '#1638b8')):
            superblob(one['lights'], (s * .355, y + .098, z), A, (.225, .060, .152), hexa(c), 2, e=.32, **n)
        return
    for s, k, c in ((1, 'barred', '#ff1a2a'), (-1, 'barblue', '#1a4dff')):
        superblob(one[k], (s * .355, y + .098, z), A, (.225, .060, .152), hexa(c), 2, e=.32, **n)
        superblob(one['body'], (s * .45, y + .0, z), A, (.035, .035, .10), BLACK, 0, n=4, m=2, e=.4)
        for f in (1, -1):
            superblob(one['body'], (s * .40, y + .060, z + f * .145), A, (.045, .022, .012), hexa('#e07a16'), 2, n=4, m=2, e=.4)


def print_(B, g):
    """The city's cabs: a line of small print along the waist, a ring on the door, blue over the boot, black under the bumper."""
    side = B.side
    zc = side.side
    if B.lod < 2:
        # The line along the waist: short dark dashes, as lettering looks from the street.
        yy = lambda z: np.interp(z, [-1.95, -1.2, -.2, .85, 1.1], [.902, .893, .876, .853, .845])
        rng = np.random.default_rng(3)
        z, text = 1.05, []
        while z > -1.9:
            l = float(rng.uniform(.012, .034)) * (1 if B.lod == 0 else 3.4)
            L = LineString([zc(z, yy(z)), zc(z - l, yy(z - l))]).buffer(.0085, cap_style='flat')
            if B.lod == 0 or rng.random() < .8:
                text.append(L)
            z -= l + (.010 if B.lod == 0 else .02)
        # The ring of the taxi organisation on the front doors, seen from both sides alike.
        c = zc(.43, .655)
        P = Point(*c)
        ring_ = P.buffer(.088, quad_segs=10 if B.lod == 0 else 5).difference(P.buffer(.076, quad_segs=10 if B.lod == 0 else 5))
        bars = unary_union([box(c[0] - .012, c[1] - .078, c[0] + .012, c[1] + .078), box(c[0] - .078, c[1] - .012, c[0] + .078, c[1] + .012)])
        decal(B, unary_union([ring_, bars, *text]), INK, 0)
        # Blue across the middle of the boot lid.
        decal(B, box(-1, .03, .135, B.boot.t[-1] - .02), hexa('#2f7fd0'), 1, B.boot)
        v = B.line([['b', (0, .428), (.35, .424), (.55, .422)], ['s', (-2.0, .416), (-1.78, .398)]], .04)
        decal(B, Polygon(v + [(v[-1][0], -1), (v[0][0] + 1, -1), (v[0][0] + 1, v[0][1])]).buffer(0), PLASTIC, 0)


def cab_(B):
    """The sign on the roof."""
    one = B.car.one
    y, z = INFO['H'], -.25
    A = [(1, 0, 0), (0, 1, 0), (0, 0, 1)]
    n = dict(n=12, m=7) if B.lod == 0 else dict(n=5, m=3) if B.lod == 1 else dict(n=2, m=2)
    slab(one['body'], (0, y + .014, z), (.46, .024, .13), BLACK, 0)
    superblob(one['lights'], (0, y + .092, z), A, (.225, .068, .072), hexa('#ffe79a'), 0, e=.30, **n)
    if B.lod == 2:
        return
    w = word('تاکسی', .082 if B.lod == 0 else .085, 900, 4 if B.lod == 0 else 1)
    for f in (1, -1):
        for p in polys(w):
            p = tidy(p, Quality(1, 1, 1, .0008 if B.lod == 0 else .003))
            V, T = fill(p, [])
            # (The face of the sign bulges a little.)
            k = np.clip(np.abs(V[:, 0]) / .225, 0, .98), np.clip(np.abs(V[:, 1]) / .068, 0, .98)
            out = .072 * (1 - k[0] ** (2 / .30)) ** (.30 / 2) * (1 - k[1] ** (2 / .30)) ** (.30 / 2)
            P = np.stack([f * V[:, 0], y + .092 + V[:, 1], z + f * (out + .0022)], 1)
            one['body'].add(P, [(0, 0, f)] * len(P), T, INK, 0)
