"""The Peugeot 405 GLX: one shell measured on three photographs of early cars (refs/p405.py), with the lamps, the plain
boot lid, the mouldings and the covers of the Iranian GLX (seen on four photographs of such cars).
   python export.py p405 …"""
import json
import os
import p405
import wheels
from kit import *
from refs_cam import Photos

CAMS = json.load(open(os.path.join(HERE, 'refs/p405_cams.json')))['cams']
WHEELS = dict(front=(1.334, 0.290), rear=(-1.335, 0.290), r=0.298, x=0.722, w=0.185)
INFO = dict(arch=.60, cowl=.97, L=4.41, W=1.70, H=1.387, front=2.165, rear=-2.243, hinge=[.822, .816], door=[-.193, .816, .336, .905])
SEAL = hexa('#121315')
BAND = hexa('#1b1d20')


def wheel(lod):
    return wheels.peugeot_cover(lod)


# Crop pixels of the enlarged photographs -> picture pixels (f: front, r: rear, s: side; capitals: the right-hand crops).
px = dict(f=lambda x, y: (x / 1.6, y / 1.6 + 100), F=lambda x, y: (x / 1.6 + 900, y / 1.6 + 100), r=lambda x, y: (x / 1.6, y / 1.6 + 100),
          R=lambda x, y: (x / 1.6 + 900, y / 1.6 + 150), s=lambda x, y: (x / 1.7, y / 1.7), T=lambda x, y: (x / 1.7 + 940, y / 1.7))


def build(lod):
    B = Body(lod, p405.charts(), WHEELS)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .915, .44
    side, hood, boot, m, q, W = B.side, B.hood, B.boot, B.m, B.q, B.W
    zc = side.side
    ph = Photos(CAMS)
    zy = lambda pts, step=0.02: [zc(*p) for p in smooth(pts, step)]

    def on(k, pts, step=5):
        """The line on the skin behind crop pixels; a third number 0 marks a sharp corner."""
        return ph.on(side, k[0].lower() if k != 'T' else 's', [(*px[k[0]](*p[:2]), *p[2:]) for p in pts], step=step)
    B.arches(front=(.372, .0, .0, .008, 1.03), rear=(.347, .004, .0, .008, 1.015))
    end, low, top = side.s[-1], side.t[0], B.top_t()
    # ---- the fold along the side: the upper half stands back behind a fine groove
    line = [(1.85, .728), (1.45, .754), (1.10, .778), (.79, .799), (.48, .817), (.15, .827), (-.15, .834), (-.60, .841), (-1.0, .846), (-1.35, .852), (-1.7, .856), (-2.02, .858)]
    if lod == 0:
        B.crease([['s', *line]], -.0045, .0065, (.03, .03), beside=(-.045, -.026, .024, .042, .060, .080))
        B.crease([['b', (0, .860), (.33, .860), (.60, .860)]], -.0028, .0065, (0, .02), beside=(-.045, -.026, .026, .042, .057, .071))
        B.crease([['b', (0, .728), (.20, .728), (.345, .728)]], .0030, .009, (0, .03), beside=(-.034, .030, .058))
    else:  # (broader folds, which the coarser mesh can carry)
        B.crease([['s', *line]], -.0020, .024, (.03, .03))
    if lod == 1:
        for y in (.88, .90, .92):
            side.creases.append([p for x in np.arange(.03, .60, .1) for p in [side.back(x, y)] * 2])
    # ---- bonnet: flat in the middle, a soft fold towards each side
    hood.creases = []
    x, z = hood.P[..., 0], hood.P[..., 2]
    up = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
    e = np.interp(z, [.95, 1.5, 2.0], [.56, .50, .44])
    hood.push(.0045 / (1 + np.exp((x - e) / .020)) * up(-z, -1.98, -1.75) * up(z, .98, 1.10))
    # ---- doors and windows, traced on the photographs from the side and from behind
    body = B.body
    gap_a = [(.822, .335), (.818, .45), (.816, .566), (.812, .70), (.804, .800), (.794, .87), (.783, .928)]
    gap_b = [(-.193, .337), (-.188, .45), (-.187, .573), (-.197, .70), (-.206, .834), (-.217, .897), (-.240, .985), (-.270, 1.12), (-.300, 1.26), (-.318, 1.349)]
    roof_f = [(.783, .928), (.752, .946), (.652, .972), (.529, 1.060), (.376, 1.178), (.225, 1.288), (.165, 1.320), (.08, 1.337), (-.05, 1.346), (-.318, 1.349, 0)]
    front_door = Polygon(zy(gap_a) + zy(roof_f) + zy(gap_b[::-1]) + zy([(-.193, .337), (.4, .334), (.822, .335)])).buffer(0)
    rear_line = [(-.318, 1.349), (-.55, 1.347), (-.70, 1.343), (-.775, 1.333), (-.85, 1.302), (-.94, 1.246), (-1.05, 1.165), (-1.15, 1.085), (-1.215, 1.020), (-1.242, .960), (-1.240, .905), (-1.229, .846), (-1.207, .745), (-1.188, .688), (-1.125, .645), (-1.045, .575), (-.985, .485), (-.950, .400), (-.935, .339, 0)]
    rear_door = Polygon(zy(gap_b) + zy(rear_line) + zy([(-.935, .339), (-.5, .338), (-.193, .337)])).buffer(0)
    dlo = Polygon(on('s', [(752, 340), (1000, 345), (1480, 358)], 8) + on('T', [(0, 365), (300, 376), (480, 385), (560, 385), (597, 372), (608, 352), (588, 328), (450, 228), (290, 108), (245, 82), (165, 62), (0, 50)], 8)
                  + on('s', [(1560, 46), (1420, 45), (1120, 55), (1075, 65), (1015, 98), (855, 208), (738, 296), (722, 318), (730, 334), (752, 340)], 8)).buffer(0)
    pillar = Polygon(on('s', [(1524, 380, 0), (1440, 30, 0)], 40) + on('s', [(1374, 30, 0), (1420, 380, 0)], 40)).buffer(0)
    bar = LineString(on('s', [(942, 360, 0), (952, 60, 0)], 30)).buffer(.015, cap_style='flat')
    sail = Polygon(on('T', [(438, 395, 0), (470, 330), (462, 270), (440, 215, 0), (660, 215, 0), (660, 400, 0), (438, 395, 0)], 10)).buffer(0)
    doors = unary_union([front_door, rear_door])
    cabin = box(side.u(p405.C0), top, side.u(p405.C1), side.t[-1])
    screen = B.uv([(8.03, 14.2), (8.04, 12.5), (8.06, 11.45), (8.16, 11.12), (8.5, 11.0), (9.2, 11.0), (9.75, 11.05), (9.90, 11.25), (9.94, 12.2), (9.95, 14.2)])
    back = B.uv([(13.05, 14.2), (13.05, 12.4), (13.07, 11.5), (13.18, 11.1), (13.6, 11.02), (14.3, 11.0), (14.8, 11.05), (14.93, 11.35), (14.95, 12.4), (14.96, 14.2)])
    # ---- nose: lamps, slots and the panel round them come out of one skin from arch to arch
    fend = Polygon([(-1, low - 1), (zc(.84, .3)[0], low - 1), *zy(gap_a), zc(.775, .935), (side.u(p405.C0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([doors, cabin]))
    lamps = Polygon(on('F', [(603, 1000), (603, 965), (611, 950), (640, 943), (735, 940), (850, 942), (945, 943), (972, 952), (1000, 985), (1062, 1062, 0), (1052, 1073), (900, 1086), (780, 1093), (620, 1090, 0), (609, 1055), (603, 1000)], 5)).buffer(0)
    seam = LineString(on('F', [(727, 925), (735, 950), (757, 1020), (786, 1110)], 5))
    slot = lambda y0, y1, x0, k=.60: B.poly(('f', (x0, y0, 0), (.20, y0), ((.337 + k * (y0 - .588)), y0, 0), (.337 + k * (y1 - .588), y1, 0), (.20, y1), (x0 + .22 * (y1 - y0), y1, 0), (x0, y0, 0)))
    slots = [slot(.679, .690, 0, .75), slot(.6445, .6635, .084), slot(.6105, .6295, .077)]
    lip = LineString(on('F', [(690, 900), (700, 915), (709, 930), (712, 945)], 5))
    gaps = [lip.buffer(.0022, cap_style='flat')] if lod < 2 else []
    # (What the bumpers hide.)
    cut = lambda *L: (lambda l: Polygon([*l, (l[-1][0], low - 1), (l[0][0], low - 1)]).buffer(0))([(l_ + (-1 if i == 0 and l_ < .1 else 1 if i == 0 else 0), t_) for i, (l_, t_) in enumerate(B.line(list(L)))])
    hidden = unary_union([cut(['f', (0, .545), (.35, .545), (.60, .545)], ['s', (1.85, .552), (1.50, .560)]), cut(['b', (0, .562), (.33, .562), (.60, .564)], ['s', (-2.02, .574), (-1.50, .586)])])
    B.dark.append(hidden)
    B.skin(front.difference(unary_union([lamps.buffer(.0006), *slots, *gaps, hidden])))
    # ---- tail and shell
    tail_o, dark_, lid_bits = tail(B, on)
    shell = body.difference(unary_union([front, *gaps, doors, screen, back, tail_o, *lid_bits, hidden]))
    B.skin(shell)
    # ---- bonnet, black strip before the screen, boot lid
    hw, he = hood.whole(), hood.t[-1]
    line_ = [hood.top(*p) for p in smooth([(.0012, .985), (.25, .972), (.46, .925), (.60, .866), (.655, .835)], .05)]
    strip = Polygon([(-1, line_[0][1]), *line_, (line_[-1][0], 9), (-1, 9)]).buffer(0)
    bonnet = hw.difference(strip)
    B.car.skin('body', hood, bonnet)
    panel(m['body'], hood, hw.difference(bonnet), q, BLACK, 0, lift=-.004, lip=False)
    B.car.skin('body', boot, boot.whole())
    u, t7 = side.u, top
    B.weld(side, box(u(15) - .012, t7 - .012, u(15) + .003, side.t[-1]).union(box(u(15) - .012, t7 - .008, u(15) + .010, t7 + .012)).difference(back))
    B.weld(side, box(u(7) + .01, t7 - .012, u(8) + .001, t7 + .01).union(box(u(8) - .001, t7 - .012, u(8.6), screen.bounds[1] - .004)).difference(unary_union([screen, front_door])))
    if lod == 0:  # (where the lid, the wing and the foot of the rear window meet)
        p, u_, v_, n = frame(side, (u(15), side.v(10)))
        superblob(m['body'], p + np.array([-.001, -.0052, -.001]), [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.012, .0045, .013), PAINT, 1, e=.7, n=8, m=4)
    # ---- lamps
    whole = B.W
    ind = max(polys(lamps.difference(seam.buffer(1e-5))), key=lambda p: p.centroid.x)
    head = lamps.difference(ind.buffer(2e-5))
    head, ind = (max(polys(g.difference(seam.buffer(.0012))), key=lambda p: p.area) for g in (head, ind))
    B.lampbox(head, .060, far=(hexa('#a9b2bc'), None), wall=hexa('#c3c8cd'), floor=hexa('#c9ced3'), edge=.0055)
    B.mirror_bowl(.392, .605, .592, .682, deep=.044, back=.009, lean=.045)
    B.lampbox(ind, .036, far=(hexa('#b9a08a'), None), wall=hexa('#8d8f92'), floor=hexa('#9c8f84'), edge=.0055)
    if lod < 2:
        g = shrink(side, ind, .010)
        a0, b0, a1, b1 = g.bounds
        core = g.intersection(box(a0 + (a1 - a0) * .34, b0, a1 - (a1 - a0) * .16, b1))
        B.lit('blink', core, hexa('#ff8a1a'), -.016, dim=hexa('#cf8450'))
        B.ribs(ind, 9, -.008, .0013, hexa('#d6d2cc'), 9)
    if lod == 0:  # ribs in the headlamp's glass
        for x_ in np.linspace(.405, .600, 9):
            rail(m['body'], side, [side.front(x_, y) for y in np.linspace(.603, .674, 4)], -.0062, .0008, hexa('#dfe3e7'), 9)
    for g in slots:
        B.recess(g, .030, wall=paint(.55), floor=hexa('#060607'), wsurf=1)
    shield(B)
    # ---- glass and doors
    cowl = B.uv([(8.0, 10.9, 0), (8.35, 10.9, 0), (8.35, 14.3, 0), (8.0, 14.3, 0), (8.0, 10.9, 0)]).difference(screen.buffer(-.002))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=.0012, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    B.screen(screen, .018)
    B.screen(back, .018)
    hf, hr = flap(B, 'door', -.057, .757), flap(B, 'body', -1.062, .776)
    B.door('front', front_door, dlo, [front_door.difference(pillar).difference(sail)], sail, hole=hf)
    B.door('rear', rear_door, dlo, polys(rear_door.difference(pillar).difference(bar).buffer(-.0001)), hole=hr)
    B.inside_rear(-.66, -.40, .66, .76)
    if lod == 0:
        p, u, v, n = frame(side, zc(-.110, .657))
        revolve(m['door'], p, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
    B.shelf(-.86, -1.42, .905, .945)
    B.openings(front_door, rear_door)
    B.linings([front_door, rear_door], [screen, back], cabin, (1.08, .40), skip=box(side.u(14.4), top - .02, side.u(15) + .02, side.v(9.6)))
    # ---- mouldings along the doors, sills
    yy = lambda z_: np.interp(z_, [-1.05, -.2, 1.1], [.556, .549, .541])
    for part, z0, z1 in (('body', -.985, -.204), ('door', -.172, .802), ('body', .832, .962)):
        B.strip(['s', *[(z_, float(yy(z_))) for z_ in np.linspace(z0, z1, 8)]], .052, .009, part=part, color=BAND)
    bumpers(B)
    B.signal(zc(.905, .690), (.027, .0145, .006))
    if lod < 2:  # the round black filler cap on the left rear wing
        p, u, v, n = frame(side, zc(-1.715, .775))
        revolve(B.car.one['body'], p, n, [(.050, -.002), (.050, .006), (.046, .009), (.040, .0085), (.037, .006), (0, .007)], BLACK, 0, 24 if lod == 0 else 10)
    B.mirror((.925, .945, .600), (.096, .056, .058), color=BLACK, surf=0, foot=((.795, .915, .640), (.055, .022, .050)), n0=10)
    B.under([(-2.06, .50), (-1.95, .64), (-1.70, .70), (-1.68, .48), (-1.00, .48), (-.98, .72), (.95, .73), (.97, .48), (1.70, .48), (1.72, .70), (1.86, .62), (1.98, .36)], wall=.955, wall_y=.935, low=.205, deep=dict(rear=.06), ends=dict(front=(.215, .215), rear=(.225, .215)))
    if lod == 0:
        B.wipers(((.60, .08, .46), (-.02, -.54, -.10)), (.935, .945), y0=.985, rise=.02)
        plaque(B, .335, .545, .8785, .9115)
        letters(B.car, 'body', side, 'PEUGEOT', .44, .8865, .017, side.back)
        plaque(B, -.330, -.435, .8765, .9135)
        letters(B.car, 'body', side, '405', -.3825, .8855, .019, side.back)
        plaque(B, -.445, -.545, .8785, .9115)
        letters(B.car, 'body', side, 'GLX', -.495, .8865, .017, side.back)
    one = B.car.one['body']
    if lod < 2:
        tube(one, [(-.45, .250, -1.86), (-.45, .245, -2.16)], .021, hexa('#6d7177'), 3, 10 if lod == 0 else 6)
        # Aerial on the front edge of the roof.
        p = side.at(side.cast((.12, 3, .30), (0, -1, 0)))[0] * [0, 1, 1]
        revolve(one, p, (0, 1, 0), [(.017, -.004), (.014, .010), (.007, .026), (0, .028)], BLACK, 0, 10 if lod == 0 else 5)
        tube(one, [p + [0, .022, 0], p + [0, .16, -.20], p + [0, .30, -.40]], [.0032, .0024, .0016], hexa('#2a2b2e'), 3, 5)
    return B.car, side


def flap(B, part, z, y):
    """A door handle: a black flap flush with the door over a pocket for the fingers. Returns what is cut out."""
    side, m = B.side, B.m
    if B.lod == 2:
        return None
    box_ = lambda a, b, c, d, r: Polygon([side.side(z + a, y + c), side.side(z + b, y + c), side.side(z + b, y + d), side.side(z + a, y + d)]).buffer(-r).buffer(r, quad_segs=3)
    lid, pocket = box_(-.056, .056, -.012, .021, .005), box_(-.053, .053, -.042, -.004, .013)
    hole = unary_union([lid, pocket]).buffer(.0004)
    f = lambda V, P: np.where(P[:, 1:2] > y - .018, paint(.35), paint(.75))
    lips(m[part], side, ring(tidy(hole, B.q)), 1, -.0005, .013, paint(.8), 1, 1)
    panel(m[part], side, hole, Quality(.05, .02, .2, .001) if B.lod == 0 else B.q, f, 1, lift=-.013, lip=False)
    panel(m[part], side, lid, B.q, BLACK, 0, lift=.0025, depth=.007)
    return hole


def plaque(B, x0, x1, y0, y1):
    """The black ground of a word on the boot lid; x as seen on the car (left is +)."""
    if B.lod:
        return
    side = B.side
    g = Polygon([side.back(abs(x), y) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]).buffer(0)
    M = Mesh()
    panel(M, side, g, B.q, BLACK, 2, lift=.0012, depth=.003)
    B.car.one['body'].merge(M, flipped=x0 < 0)


def shield(B):
    """The plain shield (no maker's emblem) on its raised, body-coloured field between the slots."""
    side = B.side
    if B.lod == 2:
        return
    g = B.poly(('f', (0, .682, 0), (.058, .682), (.0705, .677), (.070, .660), (.056, .606), (.046, .596), (0, .594, 0)))
    panel(B.m['body'], side, g, B.q, PAINT, 1, lift=.007, depth=.012)
    c = side.at(side.front(.0012, .640))[0] * [0, 1, 1] + [0, 0, .0055]
    badge(B.car, c, 1, .039)


def tail(B, on):
    """Tail lamps: red over a smoked field that holds the indicator and the reversing lamp; the seams of the lid."""
    side, m, lod = B.side, B.m, B.lod
    lamp = Polygon(on('r', [(655, 928, 0), (720, 940), (850, 957), (960, 968), (988, 976), (998, 1000), (1006, 1080), (1007, 1128), (990, 1140), (900, 1131), (760, 1100), (613, 1070, 0), (655, 928, 0)], 5)).buffer(0)
    dark = Polygon(on('r', [(700, 1130, 0), (716, 1060), (738, 1036, 0), (800, 1042), (900, 1056), (1040, 1070, 0), (1040, 1170, 0), (700, 1130, 0)], 6)).buffer(0).intersection(lamp)
    red = lamp.difference(dark)
    B.lampbox(lamp, .038, (('red', red), ('clear', dark)), far=(hexa('#3a1a1c'), red), wall=hexa('#4a0d10'), floor=hexa('#33363a'), edge=.006)
    if lod < 2:
        inner = shrink(side, lamp, .006)
        r_, d_ = inner.intersection(red), inner.intersection(dark)
        panel(m['body'], side, r_, B.rough, hexa('#6a1216'), 9, lift=-.030, lip=False)
        panel(m['body'], side, d_, B.rough, hexa('#24262a'), 9, lift=-.012, lip=False)
        B.lit('brake', r_, hexa('#ff1a14'), -.018)
        a0, b0, a1, b1 = d_.bounds
        mid = a0 + (a1 - a0) * .42
        B.lit('blink', d_.intersection(box(-9, -9, mid - .004, 9)), hexa('#ff8a1a'), -.009)
        B.lit('reverse', d_.intersection(box(mid + .004, -9, 99, 9)), hexa('#f4f7ff'), -.009)
        B.ribs(r_, 13, -.008, .0011, hexa('#8c1a1e'), 2)
        B.ribs(d_, 5, -.006, .0009, hexa('#4a4d52'), 2)
    if lod == 2:
        return lamp, dark, []
    # The lid: its lower edge between the lamps, its side edges from the lamps up to the wings.
    lamp_in = side.back(.318, .647)
    line = LineString([(side.s[-1] + .05, side.back(.0012, .647)[1]), side.back(.15, .647), lamp_in, ])
    up = LineString(on('r', [(868, 990), (866, 930), (864, 880), (868, 830), (884, 806, 0)], 8) + [(side.u(17), B.top_t() + .01)])
    # The lock on the panel under the lid.
    s = 1
    superblob(B.car.one['body'], side.at(side.back(.0012, .610))[0] * [0, 1, 1] + [0, 0, -.004], [(1, 0, 0), (0, 1, 0), (0, 0, -1)], (.030, .016, .006), hexa('#8f9499'), 3, e=.18, n=10 if lod == 0 else 2, m=5 if lod == 0 else 1)
    B.recess(line.buffer(.0032, cap_style='flat').intersection(B.W), .012)
    return lamp, dark, [line.buffer(.0032, cap_style='flat'), up.buffer(.0008, cap_style='flat')]


F_PATH = [(0, 0, 2.148), (.20, 0, 2.143), (.40, 0, 2.120), (.55, 0, 2.090), (.655, 0, 2.050), (.725, 0, 1.995), (.772, 0, 1.915), (.800, 0, 1.80), (.815, 0, 1.68), (.822, 0, 1.55)]
R_PATH = [(0, 0, -2.232), (.30, 0, -2.228), (.50, 0, -2.212), (.63, 0, -2.185), (.715, 0, -2.135), (.770, 0, -2.055), (.798, 0, -1.93), (.815, 0, -1.78), (.826, 0, -1.62), (.832, 0, -1.45)]


def bumpers(B):
    """Black band with its bright line, painted middle, black apron; both run to the wheel arches."""
    lod, one = B.lod, B.car.one['body']
    fa, ra = (1.334, .290, .366, 1.03), (-1.331, .290, .341, 1.015)
    for path, arch, y in ((F_PATH, fa, (.570, .553, .462, .337, .235)), (R_PATH, ra, (.592, .578, .478, .360, .255))):
        t, l, b, p, a = y
        B.wrap(path, [(-.0005, b, 0), (.003, b + .004), (.004, b + .05), (.002, l - .004), (-.004, l + .004, 0), (-.030, t), (-.085, t + .004)], BAND, 0, arch)
        B.wrap(path, [(-.020, p, 0), (-.010, p + .035), (-.004, b - .02), (-.0035, b, 0)], PAINT, 1, arch, x0=.345 if path is F_PATH else .300)
        B.wrap(path, [(-.105, a - .010), (-.062, a), (-.040, a + .02), (-.027, p - .015), (-.0245, p, 0)], BAND, 0, arch)
        if lod < 2:
            B.wrap(path, [(.0015, l - .0035, 0), (.0055, l - .001), (.0055, l + .003), (-.001, l + .0055, 0)], CHROME, 3, arch, deep=0)
        # The middle: dark, ribbed in front, behind the plate.
        x1 = .345 if path is F_PATH else .300
        cut = [q for q in path if q[0] < x1] + [tuple(np.array(path[k]) + (np.array(path[k + 1]) - path[k]) * ((x1 - path[k][0]) / (path[k + 1][0] - path[k][0]))) for k in range(len(path) - 1) if path[k][0] < x1 <= path[k + 1][0]]
        B.wrap(cut, [(-.030, p, 0), (-.030, b, 0)], hexa('#0b0c0d'), 0, deep=0)
        if lod == 0:
            for y_ in np.linspace(p + .012, b - .012, 6):
                B.wrap(cut, [(-.028, y_ - .004, 0), (-.012, y_, 0), (-.028, y_ + .004, 0)], BAND, 0, deep=0)
    INFO['plates'] = []
    for y, z, s in ((.442, 2.150, 1), (.430, -2.234, -1)):
        if lod == 2:
            slab(one, (0, y, z + s * .004), (.51, .11, .012), hexa('#dcdcdc'), 0)
        else:
            slab(one, (0, y, z + s * .004), (.535, .122, .012), hexa('#1d1f24'), 0)
            slab(one, (0, y, z + s * .009), (.51, .104, .012), hexa('#f2f2f2'), 0)
        INFO['plates'].append(dict(y=y, z=round(float(z + s * .0185), 4), f=s, w=.51, h=.104))
    # The black sills under the doors.
    side = B.side
    zs = np.linspace(-.99, .97, 12)
    top, bot = [side.side(z, .3345) for z in zs], [side.side(z, .186) for z in zs]
    g = Polygon([*top, *bot[::-1]]).buffer(0).difference(B.arch.buffer(.002))
    panel(B.m['body'], side, g, B.q if lod else Quality(.2, .04, .16, .0015, 2), BAND, 0, lift=.007, depth=.010, lip=lod < 2)
