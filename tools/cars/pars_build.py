"""The Peugeot Pars as Iran Khodro built it: the 405's cabin with the nose, lamps, boot and painted bumpers of the Pars, traced on
four photographs of three cars (refs/pars.py). The emblems are plain shields.
   python export.py pars …"""
import copy
import json
import os
import p405_build as base
import pars
import wheels
from kit import *
from p206_build import other
from refs_cam import Photos

CAMS = json.load(open(os.path.join(HERE, 'refs/pars_cams.json')))['cams']
WHEELS = dict(front=(1.334, 0.290), rear=(-1.335, 0.290), r=0.290, x=0.722, w=0.185)
INFO = dict(arch=.60, cowl=.97, L=4.50, W=1.70, H=1.387, front=2.263, rear=-2.240, hinge=[.822, .816], door=[-.193, .816, .336, .905])
BAND = hexa('#26282b')
ARCH = dict(front=(.372, .0, .0, .008, 1.03), rear=(.347, .004, .0, .008, 1.015))
# Enlarged crops -> picture pixels: name: (photograph, x, y, zoom).
CROPS = dict(c1=('f', 0, 230, 3.6), c2=('f', 440, 50, 3.2), c3=('r', 300, 190, 2.9), c5=('r', 0, 30, 3.2), c6=('n', 440, 0, 3.2), b1=('b', 580, 170, 4.4), b3=('b', 330, 60, 3.2))


def wheel(lod):
    return wheels.pars_cover(lod)


class Tracer:
    def __init__(self):
        self.ph = Photos(CAMS)

    def __call__(self, ch, crop, pts, step=1.6):
        k, x, y, z = CROPS[crop]
        return self.ph.on(ch, k, [(p[0] / z + x, p[1] / z + y, *p[2:]) for p in pts], side=-1, step=step)


def build(lod):
    B = Body(lod, pars.charts(), WHEELS)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .915, .44
    side, hood, boot, m, q, W = B.side, B.hood, B.boot, B.m, B.q, B.W
    zc, on, old = side.side, Tracer(), Photos(base.CAMS)
    zy = lambda pts, step=0.02: [zc(*p) for p in smooth(pts, step)]

    def cab(k, pts, step=5):
        """Lines of the cabin on the photographs of the 405."""
        return old.on(side, k[0].lower() if k != 'T' else 's', [(*base.px[k[0]](*p[:2]), *p[2:]) for p in pts], step=step)
    B.arches(**ARCH)
    end, low, top = side.s[-1], side.t[0], B.top_t()
    # ---- the fold along the side and round the tail
    line = [(1.90, .746), (1.717, .752), (1.487, .768), (1.258, .781), (1.029, .793), (.79, .802), (.48, .818), (.15, .827), (-.15, .834), (-.60, .841), (-1.0, .846), (-1.35, .852), (-1.7, .856), (-1.975, .858)]
    round_ = [['b', (0, .858), (.33, .858), (.55, .858), (.672, .858)], ['s', *line[::-1]]]
    if lod == 0:
        side.close = .0006
        foot_ = np.array(cab('s', [(752, 340), (1000, 345), (1480, 358)], 8) + cab('T', [(0, 365), (300, 376), (480, 385), (560, 385), (597, 372), (608, 352)], 8))
        foot_ = foot_[np.argsort(foot_[:, 0])]
        fold_ = np.array(sorted(B.line([['s', *line]], .02)))
        room = np.r_[foot_[0, 0] - .10, foot_[:, 0], foot_[-1, 0] + .10], np.r_[.2, foot_[:, 1] - np.interp(foot_[:, 0], *fold_.T), .2]
        B.crease(round_, .0046, .0042, (0, .10), step=.085, beside=(-.050, -.024, -.014, .020, .038, .055, .070, .085, .102, .120), room=room)
    else:
        B.crease(round_, .0030, .020, (0, .06))
    if lod == 1:
        for y in (.88, .90, .92):
            side.creases.append([p for x in np.arange(.03, .60, .1) for p in [side.back(x, y)] * 2])
    if lod == 0:
        for z0, r, f in ((1.334, .372, 1.03), (-1.335, .347, 1.015)):
            for d in (.022, .046, .074, .105, .140):
                ring_ = [zc(z0 + (r + d) * np.cos(t), .290 + (r + d) * f * np.sin(t)) for t in np.linspace(.12, np.pi - .12, 23)]
                side.creases.append([p for p in ring_ if side.at(p)[0][1] < np.interp(-side.at(p)[0][2], [-z for z, _ in line], [y for _, y in line]) - .062 for _ in (0, 1)])
    hood.creases = []
    x, z = hood.P[..., 0], hood.P[..., 2]
    up = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
    e = np.interp(z, [.95, 1.5, 2.0], [.57, .52, .46])
    hood.push(.0040 / (1 + np.exp((x - e) / .024)) * up(-z, -2.05, -1.80) * up(z, .98, 1.10))
    if lod < 2:  # the bonnet bends down to its front edge: rows of points along that
        lip_ = side.at([(a, top - 1e-4) for a in np.linspace(0, side.u(4) - .01, 34 if lod == 0 else 14)])
        hood.creases = [[p for x_, _, z_ in lip_ for p in [hood.top(min(x_ + .0012, .675), z_ - d)] * (1 if lod == 0 else 2)] for d in ((.006, .016, .029, .046, .070, .105) if lod == 0 else (.012, .04))]
    # ---- doors and windows: the 405's
    body = B.body
    gap_a = [(.822, .335), (.818, .45), (.816, .566), (.812, .70), (.804, .800), (.794, .87), (.783, .928)]
    gap_b = [(-.193, .337), (-.188, .45), (-.187, .573), (-.197, .70), (-.206, .834), (-.217, .897), (-.240, .985), (-.270, 1.12), (-.300, 1.26), (-.318, 1.349)]
    roof_f = [(.783, .928), (.752, .946), (.652, .972), (.529, 1.060), (.376, 1.178), (.225, 1.288), (.165, 1.320), (.08, 1.337), (-.05, 1.346), (-.318, 1.349, 0)]
    front_door = Polygon(zy(gap_a) + zy(roof_f) + zy(gap_b[::-1]) + zy([(-.193, .337), (.4, .334), (.822, .335)])).buffer(0)
    rear_line = [(-.318, 1.349), (-.55, 1.347), (-.70, 1.343), (-.775, 1.333), (-.85, 1.302), (-.94, 1.246), (-1.05, 1.165), (-1.15, 1.085), (-1.215, 1.020), (-1.242, .960), (-1.240, .905), (-1.229, .846), (-1.207, .745), (-1.188, .688), (-1.125, .645), (-1.045, .575), (-.985, .485), (-.950, .400), (-.935, .339, 0)]
    rear_door = Polygon(zy(gap_b) + zy(rear_line) + zy([(-.935, .339), (-.5, .338), (-.193, .337)])).buffer(0)
    dlo = Polygon(cab('s', [(752, 340), (1000, 345), (1480, 358)], 8) + cab('T', [(0, 365), (300, 376), (480, 385), (560, 385), (597, 372), (608, 352), (588, 328), (450, 228), (290, 108), (245, 82), (165, 62), (0, 50)], 8)
                  + cab('s', [(1560, 46), (1420, 45), (1120, 55), (1075, 65), (1015, 98), (855, 208), (738, 296), (722, 318), (730, 334), (752, 340)], 8)).buffer(0)
    pillar = Polygon(cab('s', [(1524, 380, 0), (1440, 30, 0)], 40) + cab('s', [(1374, 30, 0), (1420, 380, 0)], 40)).buffer(0)
    bar = LineString(cab('s', [(942, 360, 0), (952, 60, 0)], 30)).buffer(.010, cap_style='flat')
    sail = Polygon(cab('T', [(438, 395, 0), (470, 330), (462, 270), (440, 215, 0), (660, 215, 0), (660, 400, 0), (438, 395, 0)], 10)).buffer(0)
    doors = unary_union([front_door, rear_door])
    cabin = box(side.u(pars.C0), top, side.u(pars.C1), side.t[-1])
    screen = B.uv([(8.03, 14.2), (8.04, 12.5), (8.06, 11.45), (8.16, 11.12), (8.5, 11.0), (9.2, 11.0), (9.75, 11.05), (9.90, 11.25), (9.94, 12.2), (9.95, 14.2)])
    glass_edge = old.on(side, 'r', [(800, 315, 0), (900, 325), (960, 332), (1003, 339, 0), (985, 372), (960, 413), (920, 478), (895, 515), (880, 531), (868, 539, 0)], step=12)
    end_t, foot = side.t[-1] + .05, side.u(15) - .0035
    edge_ = smooth([(*glass_edge[-1], 0), (foot - .012, glass_edge[-1][1] + .006), (foot, glass_edge[-1][1] + .030, 0)], .008)
    back = Polygon([(glass_edge[0][0], end_t), *glass_edge, *edge_, (foot, end_t)]).buffer(0).intersection(W)
    # ---- nose: one skin from wheel arch to wheel arch, with the lamps under the bonnet's edge and the slots between them
    fend = Polygon([(-1, low - 1), (zc(.84, .3)[0], low - 1), *zy(gap_a), zc(.775, .935), (side.u(pars.C0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([doors, cabin]))
    under_ = on(side, 'c1', [(1102, 530, 0), (1190, 537), (1230, 541), (1250, 552), (1257, 585), (1256, 640), (1249, 692), (1238, 712), (1205, 727), (1120, 744), (1000, 746), (900, 735), (800, 715), (700, 694), (600, 670), (527, 647), (524, 641, 0), (560, 602), (650, 522, 0)])
    lamps = Polygon([(under_[0][0], top + .02), *under_, (under_[-1][0], top + .02)]).buffer(0).intersection(box(-9, -99, 99, top - (.0040 if lod < 2 else 0)))
    slot = lambda *pts: Polygon([(-1 if a < .012 else a, b) for a, b in pts]).buffer(0)
    mouth = on(side, 'c6', [(735, 1052, 0), (690, 1064), (640, 1082), (600, 1090), (450, 1097), (253, 1102, 0)])
    upper = Polygon([(mouth[0][0], top + .02), *mouth, (mouth[-1][0], top + .02)]).buffer(0).intersection(box(0, 0, 99, top - .0015))
    lower = Polygon(on(side, 'c6', [(212, 1222, 0), (226, 1190, 0), (400, 1186), (560, 1177), (632, 1173, 0), (605, 1194), (520, 1208), (400, 1215), (212, 1222, 0)])).buffer(0).intersection(W)
    slots = [upper, lower]
    sh = np.linspace(side.u(4) + .001, zc(.835, .92)[0], 44)  # the line between the bonnet and the wing
    wide = [.0056 * .004 / np.linalg.norm(side.at((a, top))[0] - side.at((a, top - .004))[0]) for a in sh]
    shut = Polygon([(sh[0], top + .02), *zip(sh, top - np.array(wide)), (sh[-1], top + .02)]) if lod < 2 else Polygon()
    cut = lambda *L: (lambda l: Polygon([*l, (l[-1][0], low - 1), (l[0][0], low - 1)]).buffer(0))([(l_ + (-1 if i == 0 and l_ < .1 else 1 if i == 0 else 0), t_) for i, (l_, t_) in enumerate(B.line(list(L)))])
    hidden = unary_union([cut(['f', (0, .545), (.35, .545), (.60, .545)], ['s', (1.85, .548), (1.50, .550)]), cut(['b', (0, .572), (.33, .572), (.60, .574)], ['s', (-2.02, .574), (-1.45, .574)])])
    B.dark.append(hidden)
    B.skin(front.difference(unary_union([lamps.buffer(.0006), *slots, hidden, shut])))
    if lod < 2:
        panel(m['body'], side, shut.intersection(W), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.005, lip=False)
    tail_o, lid_bits, holes = tail(B, on)
    B.skin(body.difference(unary_union([front, doors, screen, back, tail_o, *lid_bits, *holes, hidden])))
    # ---- bonnet, black strip before the screen, boot lid
    hw = hood.whole()
    line_ = [hood.top(*p) for p in smooth([(.0012, .985), (.25, .972), (.46, .925), (.60, .866), (.655, .835)], .05)]
    strip = Polygon([(-1, line_[0][1]), *line_, (line_[-1][0], 9), (-1, 9)]).buffer(0)
    bonnet = hw.difference(strip)
    B.car.skin('body', hood, bonnet)
    panel(m['body'], hood, hw.difference(bonnet), q, BLACK, 0, lift=-.004, lip=False)
    B.car.skin('body', boot, boot.whole())
    u = side.u
    if lod < 2:
        for P_ in m['body'].pos:
            up = (abs(P_[:, 0] - .683) < .012) & (abs(P_[:, 2] + 1.522) < .003) & (P_[:, 1] > .9885)
            P_[up, 1] = .974
        t_ = np.array([(a, top) for a in np.linspace(side.u(15) + .012, side.u(pars.CORNER) - .001, 40)])
        edge = [(a, top - .0050 * .004 / np.linalg.norm(side.at((a, top))[0] - side.at((a, top - .004))[0])) for a, _ in t_]
        panel(m['body'], side, unary_union([Polygon([*t_, *edge[::-1]]).buffer(0), lid_bits[1].buffer(.0006)]).intersection(W), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=.0007, lip=False)
    B.weld(side, box(sh[-1], top - .012, u(8) + .001, top + .01).union(box(u(8) - .001, top - .012, u(8.6), screen.bounds[1] - .004)).difference(unary_union([screen, front_door, shut.buffer(.0004)])))
    headlamps(B, lamps, on)
    for g in slots:
        B.recess(g, .030, wall=paint(.55), floor=hexa('#060607'), wsurf=1)
    shield(B, on)
    # ---- glass and doors
    cowl = B.uv([(8.0, 10.9, 0), (8.35, 10.9, 0), (8.35, 14.3, 0), (8.0, 14.3, 0), (8.0, 10.9, 0)]).difference(screen.buffer(-.002))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=.0012, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    B.screen(screen, .018)
    B.screen(back, .019, style='rubber')
    hf, hr = base.flap(B, 'door', -.057, .757, PAINT, 1), base.flap(B, 'body', -1.062, .776, PAINT, 1)
    B.door('front', front_door, dlo, [front_door.difference(pillar).difference(sail)], sail, hole=hf)
    B.door('rear', rear_door, dlo, polys(rear_door.difference(pillar).difference(bar).buffer(-.0001)), hole=hr)
    B.inside_rear(-.66, -.40, .66, .76)
    if lod == 0:
        p, u, v, n = frame(side, zc(-.110, .657))
        revolve(m['door'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
    B.shelf(-.86, -1.42, .905, .945)
    B.openings(front_door, rear_door)
    B.linings([front_door, rear_door], [screen, back], cabin, (1.08, .40), skip=box(side.u(14.1), top - .02, side.u(15) + .02, side.v(11.3)))
    # ---- mouldings along the doors, each with its bright bead
    yy = lambda z_: np.interp(z_, [-1.05, -.2, 1.1], [.556, .549, .541])
    for part, z0, z1, a, b in (('body', -.940, -.204, .05, .03), ('door', -.172, .802, .03, .07), ('body', .832, .972, .015, .035)):
        B.strip(['s', *[(z_, float(yy(z_))) for z_ in np.linspace(z0, z1, 8)]], .056, .009, part=part, color=BAND)
        if lod < 2:
            B.strip(['s', *[(z_, float(yy(z_)) + .018) for z_ in np.linspace(z0 + a, z1 - b, 8)]], .009, .0118, part=part, color=CHROME, surf=3)
    skins = [('door', front_door.buffer(-.0025)), ('body', rear_door.buffer(-.0025)), ('body', body.difference(unary_union([doors.buffer(.0025), tail_o])))]
    if lod == 0:
        B.pinstripe(0, (0, .7, 1.3), skins, paint(.30))
    elif lod == 1:
        g = LineString([(a, b_ + .0026) for a, b_ in B.line(round_, .03)]).buffer(.0030, cap_style='flat')
        for part, where in skins:
            panel(m[part], side, g.intersection(where), q, paint(.30), 0, lift=.0030, lip=False)
    bumpers(B, on)
    B.signal(zc(.905, .690), (.027, .0145, .006))
    if lod < 2:  # the flap of the tank, on the right rear wing
        flap = Polygon(on(side, 'c5', [(757, 885, 0), (775, 890), (835, 918), (847, 935), (838, 1030), (822, 1112), (806, 1126), (780, 1108), (728, 1068), (718, 1045), (726, 975), (742, 895), (757, 885, 0)])).buffer(-.006).buffer(.006)
        M = Mesh()
        panel(M, side, flap.buffer(.0008).difference(flap.buffer(-.0024)), q, paint(.18), 0, lift=.0006, lip=False)
        other(B, M)
    B.mirror((.912, .946, .604), (.084, .060, .056), color=PAINT, surf=1, foot=((.800, .918, .640), (.062, .030, .056)), n0=12, e=.52)
    B.under([(-2.06, .50), (-1.95, .64), (-1.70, .70), (-1.68, .48), (-1.00, .48), (-.98, .72), (.95, .73), (.97, .48), (1.70, .48), (1.72, .68), (1.90, .60), (2.02, .40), (2.08, .20)], wall=.955, wall_y=.935, low=.215, deep=dict(rear=.06), ends=dict(front=(.215, .235), rear=(.265, .215)))
    if lod == 0:
        B.wipers(((.60, .08, .46), (-.02, -.54, -.10)), (.935, .945), y0=.985, rise=.02)
        letters(B.car, 'body', side, 'PEUGEOT', .505, .868, .021, side.back, wide=1.35, bold=.10, color=hexa('#8c9298'))
        letters(B.car, 'body', side, 'PARS', -.510, .868, .021, side.back, wide=1.35, bold=.10, color=hexa('#8c9298'))
    one = B.car.one['body']
    if lod < 2:
        tube(one, [(-.45, .262, -1.86), (-.45, .262, -2.13)], .021, hexa('#6d7177'), 3, 10 if lod == 0 else 6)
        p = side.at(side.cast((.12, 3, .30), (0, -1, 0)))[0] * [0, 1, 1]
        revolve(one, p, (0, 1, 0), [(.017, -.004), (.014, .010), (.007, .026), (0, .028)], BLACK, 0, 10 if lod == 0 else 5)
        tube(one, [p + [0, .022, 0], p + [0, .09, -.10], p + [0, .16, -.20]], [.0032, .0024, .0016], hexa('#2a2b2e'), 3, 5)
    return B.car, side


def headlamps(B, lamps, on):
    """One clear glass over two oblong reflectors and, behind a bright rib, the turn signal in the corner."""
    side, m, lod = B.side, B.m, B.lod
    B.lampbox(lamps, .058, far=(hexa('#a9b2bc'), None), wall=hexa('#8d949b'), floor=hexa('#6a7178'), edge=.0046)
    if lod == 2:
        return
    B.mirror_bowl(.412, .528, .598, .664, deep=.046, back=.010, lean=.040)
    B.mirror_bowl(.542, .664, .598, .682, deep=.044, back=.012)
    seam = on(side, 'c1', [(985, 735), (990, 690), (1010, 630), (1045, 575), (1085, 530)])
    corner = Polygon([*seam, (9, seam[-1][1]), (9, seam[0][1])]).buffer(0)
    ind = shrink(side, lamps, .009).intersection(corner.buffer(-.006))
    B.lit('blink', ind, hexa('#ff8a1a'), -.026, dim=hexa('#b9c0c7'))
    p_ = side.at((ind.centroid.x + .01, ind.centroid.y))[0]
    n_ = side.normal((ind.centroid.x + .01, ind.centroid.y))[0]
    superblob(m['body'], p_ - n_ * .020, [np.cross([0, 1.0, 0], n_), np.array([0, 1.0, 0]), n_], (.013, .019, .007), hexa('#c96f22'), 9, n=5 if lod == 0 else 2, m=3 if lod == 0 else 1)
    if lod == 0:
        B.ribs(ind, 4, -.010, .0012, hexa('#dfe2e5'), 9, across=False)
        for x_ in np.linspace(.43, .65, 9):  # fine ribs in the reflectors
            rail(m['body'], side, [side.front(x_, y) for y in np.linspace(.602, .655 if x_ < .5 else .672, 4)], -.0075, .0007, hexa('#dfe3e7'), 9)
    rail(m['body'], side, [p for p in seam[::3]], -.014, .0045, hexa('#d5d9dd'), 9)


def shield(B, on):
    """The plain shield in its raised, painted frame, from the bonnet's edge down to the bumper."""
    side = B.side
    if B.lod == 2:
        return
    g = Polygon([(-1, B.top_t() - .001), *[(max(a, 0), b) for a, b in on(side, 'c6', [(222, 1066, 0), (246, 1078), (255, 1100), (232, 1165), (203, 1235), (182, 1258), (150, 1264), (92, 1265, 0)])], (-1, on(side, 'c6', [(92, 1265), (95, 1265)])[0][1])]).buffer(0)
    g = g.intersection(box(0, 0, 9, B.top_t() - .001))
    panel(B.m['body'], side, g, B.q, PAINT, 1, lift=.012, depth=.020)
    field = shrink(side, g, .010)
    panel(B.m['body'], side, field, B.q, hexa('#101113'), 2, lift=.0136, depth=.003)
    panel(B.m['body'], side, field.buffer(.0012).difference(shrink(side, g, .0125)), B.q, CHROME, 3, lift=.0150, depth=.004)
    badge(B.car, side.at(side.front(.0012, .626))[0] * [0, 1, 1] + [0, 0, .012], 1, .036, wide=1.25)


def tail(B, on):
    """Tail lamps, the seams of the boot lid, the grip over the number plate and the plate's field."""
    side, m, lod = B.side, B.m, B.lod
    lamp = Polygon(on(side, 'b1', [(226, 805), (242, 789), (300, 792), (380, 791), (465, 776), (600, 752), (700, 742), (752, 745), (775, 763), (792, 805), (803, 880), (808, 953, 0), (700, 990), (560, 1031), (440, 1067), (350, 1084), (270, 1079), (215, 1056), (194, 1015), (199, 950), (211, 875), (226, 805)])).buffer(0)
    dark = Polygon(on(side, 'b1', [(398, 700, 0), (408, 928, 0), (600, 915), (806, 885, 0), (840, 700, 0), (398, 700, 0)], 6)).buffer(0).intersection(lamp)
    B.lampbox(lamp, .036, (('red', None),), far=(hexa('#3a1a1c'), lamp), wall=hexa('#4a0d10'), floor=hexa('#4a1013'), wsurf=0, edge=.0075)
    if lod < 2:
        inner = shrink(side, lamp, .011)
        lit, smoke = inner.difference(dark.buffer(.002)), inner.intersection(dark)
        panel(m['body'], side, lit, B.rough, hexa('#c22a2c'), 9, lift=-.022, lip=False)
        panel(m['body'], side, smoke, B.rough, hexa('#7d2f31'), 9, lift=-.018, lip=False)
        B.lit('brake', lit, hexa('#ff1a14'), -.016)
        a0, b0, a1, b1 = smoke.bounds
        mid = a0 + (a1 - a0) * .55
        B.lit('blink', smoke.intersection(box(-9, -9, mid - .004, 9)), hexa('#ff8a1a'), -.012)
        B.lit('reverse', smoke.intersection(box(mid + .004, -9, 99, 9)), hexa('#f4f7ff'), -.012)
        B.ribs(lit, 10, -.010, .0011, hexa('#5a0c10'), 0, k=8)
        rail(m['body'], side, on(side, 'b1', [(380, 930), (560, 922), (700, 905), (795, 885)], 10), -.006, .0022, hexa('#c8323a'), 9)
    if lod == 2:
        return lamp, [], []
    line = LineString([(side.s[-1] + .05, side.back(.0012, .640)[1]), side.back(.15, .640), side.back(.300, .640), *on(side, 'b1', [(870, 926), (806, 951)], 6)])
    up = LineString([*on(side, 'b1', [(466, 790), (466, 700), (466, 600), (464, 530), (456, 500)], 6), (side.u(pars.CORNER), B.top_t() + .01)])
    bits = [line.buffer(.0032, cap_style='flat'), up.buffer(.0016, cap_style='flat')]
    B.recess(bits[0].intersection(B.W), .012)
    bolt = side.at(side.back(.0012, .608))[0] * [0, 1, 1]
    revolve(B.car.one['body'], bolt, (0, 0, -1), [(.0145, -.002), (.0140, .003), (.0115, .0042), (.010, .0030), (0, .0030)], CHROME, 3, 18 if lod == 0 else 8)
    # The plate's field lies deeper at its top, under the grip.
    field = B.poly(('b', (0, .806, 0), (.150, .806), (.296, .804, 0), (.292, .74), (.284, .686), (.272, .670), (.245, .665), (.12, .664), (0, .664, 0))).intersection(B.W)
    B.recess(field, .016, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1, floorq=B.q)
    grip = B.poly(('b', (0, .846, 0), (.17, .844), (.262, .838), (.292, .826), (.304, .808), (.304, .803, 0), (.150, .803), (0, .803, 0))).intersection(B.W)
    panel(m['body'], side, grip, B.q, PAINT, 1, lift=.014, depth=.018)
    badge(B.car, side.at(side.back(.0012, .892))[0] * [0, 1, 1] + [0, 0, .001], -1, .036, wide=1.1)
    return lamp, bits, [field]


def bumpers(B, on):
    """Painted shells with a black band and its bright bead; the front one with its mouth and the fog lamps."""
    lod, one = B.lod, B.car.one['body']
    for s, path, sec, key in ((1, pars.FRONT, pars.FRONT_SEC, 'front'), (-1, pars.REAR, pars.REAR_SEC, 'rear')):
        ch = pars.shell(path, sec)
        k_ = len(ch.s) - 1
        ch.creases = [] if lod == 2 else [[(a, t_) for a in np.interp(np.linspace(0, k_, 80 if lod == 0 else 52), np.arange(k_ + 1), ch.s)] for y_ in ((.005, .014, .028, .046, .07, .10, -.003, -.009, -.017, -.027) if lod == 0 else (.012, .042, .08, -.012)) for t_ in [(ch.front if s > 0 else ch.back)(.10, sec[0 if y_ > 0 else -1][1] + y_)[1]]]
        A = copy.copy(B)
        A.side, A.W, A.dark, A.folds = ch, ch.whole(), [], []
        z0, y0 = WHEELS[key]
        r, dz, _, _, f = ARCH[key]
        far = 9 * s
        ys = np.linspace(.20, .625, 24)
        edge = [ch.side(z0 + dz + s * (r - .003) * np.sqrt(max(0, 1 - ((y - y0) / ((r - .003) * f)) ** 2)), min(max(y, sec[0][1] + .001), sec[-1][1] - .001)) for y in ys]
        t0, t1 = ch.t[0], ch.t[-1]
        W = A.W.difference(Polygon([(edge[0][0], t0 - 1), *edge, (edge[-1][0], t1 + 1), (far, t1 + 1), (far, t0 - 1)]).buffer(0))
        t_at = lambda y: (ch.front if s > 0 else ch.back)(.10, y)[1]
        lo, hi = (.4525, .5335) if s > 0 else (.480, .565)
        # The band ends before the wheel with a slanted edge.
        tip = [ch.side(*p) for p in (((1.702, hi), (1.735, lo + .012), (1.750, lo)) if s > 0 else ((-1.655, hi), (-1.685, lo + .012), (-1.705, lo)))]
        band = Polygon([(-far, t_at(hi)), (tip[0][0], t_at(hi)), (tip[1][0], t_at(lo + .012)), (tip[2][0], t_at(lo)), (-far, t_at(lo))]).buffer(0).intersection(W)
        holes, black = [], [band.buffer(-.0015)]
        if s > 0:
            edge_ = on(ch, 'c6', [(868, 1450, 0), (832, 1480), (780, 1525), (720, 1573), (650, 1611), (560, 1640), (450, 1652), (250, 1665), (100, 1668)])
            mouth = Polygon([(edge_[0][0], t_at(lo + .004)), *edge_, (-1, edge_[-1][1]), (-1, t_at(lo + .004))]).buffer(0).intersection(W).difference(band)
            fog = Polygon(on(ch, 'c6', [(872, 1608), (890, 1613), (1050, 1581), (1128, 1560), (1155, 1525), (1178, 1482), (1176, 1462), (1160, 1459), (1090, 1462), (1010, 1476), (950, 1510), (900, 1556), (872, 1608)])).buffer(0)
            holes = [mouth, fog]
        panel(B.m['body'], ch, W.difference(unary_union([*holes, *black])), (Quality(.2, .026, .12, .0010, 2), Quality(.3, .05, .20, .0025, 1), B.q)[lod], PAINT, 1, depth=.014, lip=lod < 2)
        panel(B.m['body'], ch, band, B.q if lod else Quality(.2, .04, .16, .0012, 2), BAND, 0, lift=.0085, depth=.012, lip=lod < 2)
        if lod < 2:
            y_ = t_at(hi) + .0045
            bead = box(*sorted((-far, tip[0][0] - s * .045))[:1], y_ - .0045, max(-far, tip[0][0] - s * .045), y_ + .0045).intersection(W)
            panel(B.m['body'], ch, bead, B.q, CHROME, 3, lift=.0070, depth=.010)
            # (Its back, seen past the wheel.)
            panel(B.m['body'], ch, W.difference(unary_union(holes)) if holes else W, B.rough, hexa('#0b0c0d'), 0, lift=-.012, lip=False, back=True)
        if s > 0:
            A.recess(mouth, .060, wall=hexa('#0c0d0e'), floor=hexa('#060607'))
            if lod < 2:
                for y in ((.436, .416, .396, .376, .356) if lod == 0 else (.42, .385)):
                    A.bars(mouth, [[('f', x, y) for x in np.linspace(.0012, .46, 9)]], -.022, .0042, BAND, 0, flat=.6)
                A.lampbox(fog, .034, wall=hexa('#7b8086'), floor=hexa('#8f959b'), edge=.004)
                c = ch.at((fog.centroid.x, fog.centroid.y))[0]
                A.bowl(c[0] - .016, c[1] + .002, .024, deep=.018, back=.012, squash=(1.5, .75))
            else:
                panel(B.m['body'], ch, fog, B.q, hexa('#7b8086'), 0, lift=.001, lip=False)
    INFO['plates'] = []
    for y, z, s in ((.466, 2.2665, 1), (.740, -2.1235, -1)):
        if lod == 2:
            slab(one, (0, y, z + s * .004), (.51, .11, .012), hexa('#dcdcdc'), 0)
        else:
            slab(one, (0, y, z + s * .004), (.535, .122, .012), hexa('#1d1f24'), 0)
            slab(one, (0, y, z + s * .009), (.51, .104, .012), hexa('#f2f2f2'), 0)
        INFO['plates'].append(dict(y=y, z=round(float(z + s * .0185), 4), f=s, w=.51, h=.104))
    if lod < 2:  # the seams between the bumpers and the body
        a = B.line([['f', (0, .5635), (.35, .5665), (.58, .5665)], ['s', (2.00, .5615), (1.72, .574)]])
        b = B.line([['b', (0, .6265), (.33, .625), (.60, .620)], ['s', (-2.02, .609), (-1.70, .612)]])
        for l in (a, b):
            panel(B.m['body'], B.side, LineString(l).buffer(.0030, cap_style='flat').intersection(B.W).difference(B.arch), B.q, BLACK, 0, lift=.0012, lip=False)
    # The sills under the doors.
    side = B.side
    zs = np.linspace(-.99, .97, 12)
    top, bot = [side.side(z, .3345) for z in zs], [side.side(z, .186) for z in zs]
    g = Polygon([*top, *bot[::-1]]).buffer(0).difference(B.arch.buffer(.002))
    panel(B.m['body'], side, g, B.q if lod else Quality(.2, .04, .16, .0015, 2), PAINT, 1, lift=.009, depth=.012, lip=lod < 2)
