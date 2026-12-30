"""The Paykan: one shell measured on three photographs of a museum car (refs/paykan.py), with two real faces:
   python export.py paykan …        the later Iranian face: wide black grille, oblong lamps, amber corners (refs/paykan2.py)
   python export.py paykan-taxi …   the face of the museum car (1980): two framed grilles, lamps in a dark panel; as a cab"""
import json
import os
import paykan
import wheels
from kit import *
from lettering import word

CAMS = json.load(open(os.path.join(HERE, 'refs/paykan_cams.json')))['cams']
CAMS.update(json.load(open(os.path.join(HERE, 'refs/paykan2_cams.json')))['cams'])
WHEELS = dict(front=(1.428, 0.296), rear=(-1.074, 0.296), r=0.300, x=0.700, w=0.165)
INFO = dict(arch=.565, cowl=1.00, L=4.30, W=1.61, H=1.436, front=2.19, rear=-2.10, hinge=[.79, .905], door=[-.072, .905, .38, .97])
VARIANT = ''
SILVER = hexa('#6f7378')


def wheel(lod):
    return wheels.paykan_steel(lod, white=(.228, .262)) if VARIANT == 'taxi' else wheels.paykan_cover(lod)


def build(lod):
    B = Body(lod, paykan.charts(), WHEELS)
    INFO.pop('mirror', None)
    if lod == 0:  # (big plain panels: the folds alone need fine cells)
        B.q = B.car.q = Quality(.18, .04, .18, .0013, 2, shine=.055)
    cab = VARIANT == 'taxi'
    B.info, B.belt_y, B.sail_z = INFO, .955, .70
    side, hood, boot, m, q, W = B.side, B.hood, B.boot, B.m, B.q, B.W
    zc = side.side
    zy = lambda pts, step=0.02: [zc(*p) for p in smooth(pts, step)]
    B.arches(front=(.383, .014, 0, .008, 1.0), rear=(.350, -.036, 0, .008, 1.035))
    end, low, top = side.s[-1], side.t[0], B.top_t()
    # ---- the two folds along the side: the lower one sharp, the upper one soft; the wing ends stand up a little
    B.crease([['s', (2.02, .753), (1.92, .762), (1.74, .775), (1.34, .784), (.90, .803), (0, .814), (-.60, .814), (-1.21, .800), (-1.60, .803), (-1.90, .800)]], .0055, .016, (.10, .05), step=.035, beside=(-.115, -.078, -.049, .043))
    B.crease([['s', (1.98, .826), (1.81, .866), (1.46, .888), (1.10, .908), (.90, .912), (0, .912), (-.95, .906), (-1.55, .892), (-1.82, .888), (-1.92, .876)]], .004, .020, (.2, .05), beside=(-.05, .055))
    if lod < 2:
        for y in ((.86, .885, .905, .925) if lod else np.arange(.835, .935, .014)):
            side.creases.append([p for x in np.arange(.03, .60, .1) for p in [side.back(x, min(y, .87))] * (1 + lod)])
    # ---- bonnet: a rib down the middle, a fold on each side dying away to the front
    hood.creases = []
    x, z = hood.P[..., 0], hood.P[..., 2]
    fade = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1))
    hood.push(.0075 * np.exp(-(x / .017) ** 2) * fade(-z, -2.03, -1.93) * fade(z, 1.10, 1.16)
              + .0045 / (1 + np.exp((x - np.interp(z, [1.0, 1.6], [.375, .425])) / .010)) * fade(-z, -1.75, -1.35) * fade(z, 1.02, 1.10))
    if lod < 2:
        for x_ in ((.0, .017, .034) if lod == 0 else (.0, .03)):
            hood.creases.append([hood.top(max(x_, .0012), z_) for z_ in np.linspace(1.10, 2.02, 24 if lod == 0 else 10)])
        for d in ((-.018, 0, .018) if lod == 0 else ()):
            hood.creases.append([hood.top(np.interp(z_, [1.0, 1.6], [.375, .425]) + d, z_) for z_ in np.linspace(1.10, 1.68, 12)])
    # ---- doors and windows
    body = B.body
    gap_a = [(.890, .378), (.899, .45), (.909, .60), (.911, .76), (.899, .885), (.880, .957)]
    gap_b = [(-.073, .382), (-.071, .55), (-.069, .73), (-.080, .88), (-.089, .969)]
    front_door = Polygon(zy(gap_a) + zy([(.880, .957), (.825, .969), (.802, .982), (.644, 1.146), (.490, 1.310), (.452, 1.347), (.405, 1.362), (0, 1.374), (-.128, 1.373)])
                         + zy([(-.128, 1.373), (-.105, 1.15), (-.089, .969)]) + zy(gap_b[::-1]) + zy([(-.073, .382), (.40, .379), (.890, .378)])).buffer(0)
    rear_door = Polygon(zy(gap_b) + zy([(-.089, .969), (-.105, 1.15), (-.128, 1.373)]) + zy([(-.128, 1.373), (-.62, 1.357), (-.695, 1.340), (-.740, 1.305), (-.80, 1.235), (-.92, 1.080), (-1.018, .962)])
                        + zy([(-1.018, .962), (-1.024, .905), (-.990, .838), (-.907, .723), (-.815, .600), (-.674, .400)]) + zy([(-.674, .400), (-.4, .390), (-.073, .382)])).buffer(0)
    win_f = Polygon(zy([(.775, .977, 0), (.4, .982), (-.098, .982, 0), (-.118, 1.16), (-.132, 1.338, 0), (.1, 1.336), (.385, 1.327), (.430, 1.314), (.468, 1.285), (.62, 1.130), (.742, 1.006), (.775, .977, 0)])).buffer(0)
    win_r = Polygon(zy([(-.150, .979, 0), (-.6, .975), (-.980, .968, 0), (-.90, 1.070), (-.765, 1.243), (-.722, 1.290), (-.680, 1.312), (-.640, 1.319), (-.172, 1.336, 0), (-.160, 1.16), (-.150, .979, 0)])).buffer(0)
    dlo = unary_union([win_f, win_r])
    bar_f = LineString([zc(.437, .93), zc(.440, 1.15), zc(.442, 1.36)])
    bar_r = LineString([zc(-.645, .93), zc(-.648, 1.15), zc(-.653, 1.36)])
    doors = unary_union([front_door, rear_door])
    cabin = box(side.u(paykan.C0), top, side.u(paykan.C1), side.t[-1])
    # (The windscreen's sides are straight lines seen from the front, as on the photographs.)
    def sides(c):
        P = side.P[int(round(c * side.cu)), 10 * side.cv:13 * side.cv, :2]
        off = P[:, 0] - (.664 - .222 * (P[:, 1] - .99))
        return 10 + np.interp(0, -off, np.arange(len(off))) / side.cv
    screen = B.uv([(8.03, 14.2), (8.03, 12.6), (8.035, 12.0), (8.06, 11.55), (8.14, sides(8.14) + .16), *[(c, sides(c)) for c in (8.3, 8.5, 8.75, 9, 9.25, 9.5)], (9.76, sides(9.76)), (9.92, 11.12), (9.96, 12.3), (9.97, 14.2)])
    back = B.uv([(13.03, 14.2), (13.03, 12.3), (13.05, 11.5), (13.15, 11.12), (13.45, 11.0), (14.5, 11.0), (14.86, 11.10), (14.94, 11.45), (14.95, 12.4), (14.95, 14.2)])
    # ---- nose: what the front panel holds is cut out of one skin that runs from arch to arch
    fend = Polygon([(-1, low - 1), (side.front(.60, .5)[0], low - 1), (zc(.90, .3)[0], low - 1), *zy(gap_a), zc(.862, .966), (side.u(paykan.C0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([doors, cabin]))
    face = (old_face if cab else late_face)(B)
    slots = B.poly(('f', (.030, .512), (.05, .520), (.27, .520), (.298, .508), (.306, .47, 0), (.022, .47, 0), (.030, .512)))
    B.skin(front.difference(unary_union([face, slots])))
    B.recess(slots, .05, wall=paint(.5), floor=hexa('#050506'))
    # ---- shell, tail
    lamp_t, seam = tail(B)
    slit = Polygon([zc(*p) for p in ((-.828, 1.262), (-.838, 1.270), (-.998, 1.042), (-.990, 1.030))]).buffer(0)
    slit = slit.difference(unary_union([LineString([zc(a - .05, b - .035), zc(a + .05, b + .035)]).buffer(.006) for a, b in ((-.868, 1.206), (-.913, 1.142), (-.955, 1.083))])) if lod == 0 else slit
    shell = body.difference(unary_union([front, face, doors, screen, back, lamp_t, *seam, slit]))
    B.skin(shell)
    B.recess(slit, .014)
    # ---- bonnet, the panel before the screen with its vent, boot lid
    edge = lambda ch, pts: [ch.top(*p) for p in pts]
    far = hood.t[-1] + 1
    cut = edge(hood, [(.0012, 1.118), (.20, 1.114), (.38, 1.098), (.47, 1.075), (.56, 1.045)])
    s1 = hood.s[-1]
    cut += [(s1 + .5, cut[-1][1] + .012)]
    cowl = Polygon([(-1, far), (-1, cut[0][1]), *cut, (s1 + .5, far)]).buffer(0).intersection(hood.whole())
    bonnet = hood.whole().difference(cowl)
    B.car.skin('body', hood, bonnet)
    vent = Polygon([hood.top(*p) for p in [(.0012, 1.092), (.20, 1.088), (.372, 1.072), (.372, .990), (.20, 1.010), (.0012, 1.016)]]).buffer(0)
    vent = unary_union([vent, box(-1, vent.bounds[1], .004, vent.bounds[3])]).intersection(hood.whole())
    if lod < 2:
        B.car.skin('body', hood, cowl.difference(vent))
        panel(m['body'], hood, vent, B.rough, hexa('#08090a'), 0, lift=-.012, lip=False)
        for x_ in np.linspace(.008, .364, 28 if lod == 0 else 9):
            a, b = np.interp(x_, [0, .2, .372], [1.094, 1.090, 1.074]), np.interp(x_, [0, .2, .372], [1.014, 1.008, .988])
            rail(m['body'], hood, [hood.top(x_, a), hood.top(x_, b)], -.001, .0034 if lod == 0 else .009, PAINT, 1, flat=.6)
    else:
        B.car.skin('body', hood, cowl)
    cut = edge(boot, [(.0012, -1.348), (.20, -1.348), (.40, -1.352), (.575, -1.362)])
    cut += [(boot.s[-1] + .5, cut[-1][1] + .004)]
    sill = Polygon([(-1, -1), (-1, cut[0][1]), *cut, (boot.s[-1] + .5, -1)]).buffer(0).intersection(boot.whole())
    B.car.skin('body', boot, sill)
    B.car.skin('body', boot, boot.whole().difference(sill))
    # (No gap where the scuttle and the panel under the rear window are welded in.)
    u, t7 = side.u, top
    B.weld(side, box(u(7) + .01, t7 - .012, u(8) + .001, t7 + .01).union(box(u(8) - .001, t7 - .012, u(8) + .012, side.t[-1])).union(box(u(8) - .001, t7 - .012, u(8.6), screen.bounds[1] - .004)).difference(unary_union([screen, front_door])))
    B.weld(side, box(u(15) - .012, t7 - .012, u(15) + .001, side.t[-1]).union(box(u(15) - .001, t7 - .012, boot_u(B, cut[-1][1]), t7 + .01)).difference(back))
    B.weld(hood, cowl.difference(cowl.buffer(-.012)).difference(bonnet.buffer(.006)).difference(vent.buffer(.01)))
    B.weld(boot, sill.difference(sill.buffer(-.012)).difference(boot.whole().difference(sill).buffer(.006)))
    # ---- glass and doors
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    B.screen(screen, .020, 'rubber', CHROME)
    B.screen(back, .018, 'rubber', CHROME)
    B.door('front', front_door, dlo, [win_f.difference(bar_f.buffer(.008, cap_style='flat'))], chrome=.011, pane_in=.007)
    B.door('rear', rear_door, dlo, [win_r.difference(bar_r.buffer(.008, cap_style='flat'))], chrome=.011, pane_in=.007)
    for part, b_, w_, r_ in (('door', bar_f, win_f, front_door), ('body', bar_r, win_r, rear_door)):
        panel(m[part], side, b_.buffer(.0075, cap_style='flat').intersection(w_), q, CHROME, 3, lift=.001, depth=.010, lip=lod < 2)
    if lod < 2:
        # The rain gutter from the foot of the windscreen over the doors to the rear window's foot.
        g = zy([(.788, 1.008), (.650, 1.152), (.496, 1.317), (.456, 1.355), (.405, 1.371), (0, 1.384), (-.40, 1.379), (-.63, 1.368), (-.710, 1.347), (-.757, 1.306), (-.82, 1.225)], .07)
        rail(m['body'], side, g, .006, .0075, PAINT, 1, flat=.8)
    for part, p in (('door', (.030, .872)), ('body', (-.838, .866))):
        B.lever(part, zc(*p), .135)
        if lod == 0:
            c, u, v, n = frame(side, zc(p[0] - .055, p[1] - .028))
            superblob(m[part], c + n * .008, [u, v, n], (.014, .010, .012), CHROME, 3, n=6, m=4, e=.6)
    if lod == 0:
        p, u, v, n = frame(side, zc(-.029, .770))
        revolve(m['door'], p, n, [(.0115, 0), (.0110, .004), (.0075, .0045), (0, .003)], CHROME, 3, 14)
    B.shelf(-.80, -1.275, .925, .945)
    B.inside_rear(-.62, -.36, .70, .80)
    B.openings(front_door, rear_door)
    (old_trim if cab else late_trim)(B)
    B.linings([front_door, rear_door], [screen, back], cabin, (1.10, .45), skip=box(side.u(14.35), side.v(7.4), side.u(15) + .1, side.v(11.5)))
    # ---- chrome bumpers: a broad face, a shelf on top, the ends round the corners
    prof = [(-.030, -.052, 0), (.004, -.050), (.010, -.044), (.013, -.034, 0), (.015, .018), (.0145, .026), (.010, .032, 0), (-.022, .047), (-.050, .050)]
    path = [(0, .505, 2.168), (.35, .505, 2.163), (.60, .505, 2.143), (.688, .505, 2.128), (.716, .505, 2.108), (.768, .505, 2.03), (.794, .505, 1.965), (.803, .505, 1.888)]
    B.bumper(path, prof)
    rear = [(0, .545, -2.062), (.35, .545, -2.060), (.58, .545, -2.048), (.70, .545, -2.014), (.765, .545, -1.952), (.792, .545, -1.885), (.800, .545, -1.815)]
    B.bumper(rear, prof)
    if lod == 0:
        for P, s in ((path, 1), (rear, -1)):
            y0 = P[0][1] - .006
            for x_ in (.26, .655):
                z_ = np.interp(x_, [p[0] for p in P], [p[2] for p in P])
                n = norm(np.array([0, 0, s]) if x_ < .5 else np.array([.55, 0, s]))
                revolve(m['body'], np.array([x_, y0, z_]) + n * .0125, n, [(.013, 0), (.0115, .005), (.006, .0085), (0, .0095)], CHROME, 3, 12)
    B.under([(-1.90, .50, .455), (-1.80, .66, .425), (-1.50, .70, .375), (-1.47, .46, .36), (-.74, .46, .30), (-.72, .72, .28), (1.02, .73, .28), (1.04, .46, .30), (1.82, .46, .40), (1.84, .70, .41), (1.93, .66, .40), (2.03, .36, .365)], low=.28, x0=.75, wall_y=.985, ends=dict(front=(.41, .28), rear=(.29, .375)), deep=dict(rear=.035))
    B.wipers(((.58, .06, .33), (-.02, -.54, -.27)) if lod == 0 else (), (1.010, 1.00), y0=1.035, rise=.03, color=CHROME if cab else BLACK)
    one = B.car.one['body']
    if lod < 2:
        tube(one, [(-.43, .365, -1.40), (-.43, .372, -1.72), (-.43, .345, -2.03)], .019, hexa('#6d7177'), 3, 10 if lod == 0 else 6)
        # Aerial on the right wing, folded down on this museum car; here it stands.
        p = side.at(side.cast((.655, 3, 1.16), (0, -1, 0)))[0] * [-1, 1, 1]
        revolve(one, p, (0, 1, 0), [(.015, -.004), (.013, .010), (.006, .030), (0, .032)], BLACK, 0, 10 if lod == 0 else 5)
        tube(one, [p + [0, .028, 0], p + [0, .30, -.03], p + [0, .62, -.07]], [.0032, .0024, .0016], CHROME, 3, 5)
    if cab:
        sign(B)
    return B.car, side


def boot_u(B, t):
    """Where on the side's chart the boot lid's front edge ends (t: its place on the lid's chart)."""
    p = B.boot.at((B.boot.s[-1], t))[0]
    return B.side.near(p)[0]


def oblong(x0, x1, y0, y1, r=.012, w=.0):
    """A rounded oblong seen from the front, as (x, y) pairs all round; w: how much its outer end leans."""
    P = Polygon([(x0, y0), (x1 - w, y0), (x1, y1), (x0, y1)]).buffer(-r).buffer(r, quad_segs=3)
    return np.array(P.exterior.coords)


def on_front(B, pts):
    return Polygon([B.side.front(max(x, .0012), y) for x, y in pts]).buffer(0)


def lamp_unit(B, g, x, y, w, h):
    """An oblong headlamp: a wide reflector, its bulb, ribs in the glass."""
    B.lampbox(g, .070, far=(hexa('#a9b2bc'), None), wall=hexa('#8d949b'), floor=hexa('#8a9198'))
    if B.lod == 2:
        return
    B.mirror_bowl(x - w / 2 + .003, x + w / 2 - .003, y - h / 2 + .003, y + h / 2 - .003)
    if B.lod == 0:
        for k in np.linspace(-.44, .44, 13):
            rail(B.m['body'], B.side, [B.side.front(x + k * w, y + t * h * .44) for t in np.linspace(-1, 1, 3)], -.0062, .0009, hexa('#dfe3e7'), 9)


def late_face(B):
    """What the later front panel takes out of the skin: grille, lamps and amber corners in one chrome frame."""
    s = B.side
    B.f_out = B.poly(('f', (0, .7775, 0), (.35, .7770), (.55, .7762), (.700, .7745), (.727, .7705), (.7385, .762), (.7435, .748), (.7455, .72), (.7475, .68), (.7445, .615), (.736, .592), (.715, .583), (.66, .582), (.45, .584), (0, .586, 0)))
    B.f_in = B.poly(('f', (0, .765, 0), (.35, .7645), (.55, .7637), (.700, .7620), (.720, .7590), (.7290, .752), (.7335, .738), (.7355, .715), (.7375, .68), (.7345, .620), (.727, .602), (.708, .5965), (.66, .596), (.45, .598), (0, .600, 0)))
    return B.f_out


def late_trim(B):
    side, m, q, lod = B.side, B.m, B.q, B.lod
    f = lambda x, y: side.front(max(x, .0012), y)
    up = [f(0, .56)[1] - .05, f(0, .78)[1] + .05]

    def cutx(x0, x1):
        L = [[(-1, up[0]), (-1, up[1])]] if x0 <= 0 else [[f(x0, y) for y in np.linspace(.578, .775, 9)]]
        L.append([(99, up[0]), (99, up[1])] if x1 > 9 else [f(x1, y) for y in np.linspace(.578, .775, 9)])
        (p, r) = L
        return Polygon([(p[0][0], up[0]), *p, (p[-1][0], up[1]), (r[-1][0], up[1]), *r[::-1], (r[0][0], up[0])]).buffer(0)
    chrome = B.f_out.difference(B.f_in)
    B.dark.append(B.f_out)
    if lod == 2:
        B.skin(chrome, CHROME, 3)
    else:
        panel(m['body'], side, shrink(side, chrome, .0006), Quality(.2, .04, .16, .001, 2) if lod == 0 else q, CHROME, 3, lift=.007, depth=.016)
    grille, lamp, amber = B.f_in.intersection(cutx(0, .352)), B.f_in.intersection(cutx(.356, .6385)), B.f_in.intersection(cutx(.6425, 99))
    B.recess(grille, .030, wall=BLACK, floor=hexa('#060607'))
    B.bars(grille, [[('f', x_, y) for x_ in np.linspace(0, .352, 6)] for y in (np.linspace(.612, .758, 9) if lod == 0 else (.63, .685, .74))], -.006, .0055 if lod == 0 else .012, hexa('#26272a'), 2, flat=.8, edge=.001)
    lamp_unit(B, lamp, .497, .684, .262, .145)
    B.lampbox(amber, .034, (('amber', None),), far=(hexa('#c8641a'), None), wall=hexa('#7a3c10'), floor=hexa('#8a4513'))
    if lod < 2:
        B.lit('blink', amber, hexa('#ff8a1a'), -.016)
        B.ribs(amber, 8, -.008, .0018, hexa('#a85a18'), 2)
    if lod == 0:  # the name in the grille, in plain letters
        letters(B.car, 'body', side, 'PAYKAN', .24, .640, .024, side.front)
    # Rubber blocks on the bumper.
    if lod < 2:
        n = dict(n=7, m=5) if lod == 0 else dict(n=4, m=2)
        for z_, s_ in ((2.158, 1), (-2.058, -1)):
            superblob(m['body'], (.395, .485 if s_ > 0 else .525, z_ + s_ * .006), [(1, 0, 0), (0, 1, 0), (0, 0, s_)], (.041, .076, .036), RUBBER, 4, e=.38, **n)
    B.mirror((.862, 1.040, .640), (.098, .062, .055), .22, BLACK, 0, foot=((.775, .990, .690), (.050, .018, .035)), n0=9)
    INFO['plates'] = [plate_at(B, .398, 2.100, 1), plate_at(B, .420, -2.045, -1)]


def old_face(B):
    """The dark panel between the lamps of the museum car."""
    B.f_out = B.poly(('f', (0, .773, 0), (.35, .7728), (.55, .7722), (.690, .7700), (.708, .765), (.7155, .748), (.7125, .66), (.706, .620), (.688, .606), (.55, .604), (.35, .604), (0, .604, 0)))
    return B.f_out


def old_trim(B):
    side, m, q, lod = B.side, B.m, B.q, B.lod
    g = B.f_out
    B.dark.append(g)
    if lod == 2:
        lamp = on_front(B, oblong(.505, .690, .614, .722))
        B.skin(g.difference(lamp), hexa('#3a3d41'), 2)
        panel(m['lights'], side, lamp, q, hexa('#a9b2bc'), 10, lip=False)
    else:
        lamp, seat = on_front(B, oblong(.505, .690, .614, .722)), on_front(B, oblong(.497, .698, .609, .730, .014))
        gr = on_front(B, oblong(.0205, .430, .6325, .748, .010))
        B.rim(g, .0055, CHROME, 3, lift=.004, depth=.012, inset=.0004)
        B.skin(shrink(side, g, .006).difference(unary_union([seat, gr])), SILVER, 9, lift=-.004, depth=.02)
        B.rim(gr, .012, CHROME, 3, lift=.004, depth=.026)
        hole = shrink(side, gr, .012)
        B.recess(hole, .040, wall=BLACK, floor=hexa('#08090a'))
        # Fine bars, bent back in the middle.
        ys = np.linspace(.652, .729, 9 if lod == 0 else 3)
        B.bars(hole, [[('f', x_, y) for x_ in (.030, .10, .175, .195, .225, .245, .32, .42)] for y in ys], -.010, .0030 if lod == 0 else .008, hexa('#8d9196'), 9, flat=.7, edge=.001)
        for r_ in (.445, .460, .475) if lod == 0 else ():
            rail(m['body'], side, [side.front(r_, y) for y in np.linspace(.622, .752, 5)], -.004, .0032, hexa('#54585d'), 9)
        B.rim(seat, .0075, CHROME, 3, lift=-.001, depth=.02)
        lamp_unit(B, lamp, .597, .668, .182, .104)
    # Indicators under the bumper: amber outside, clear inside.
    k = dict(n=8, m=5) if lod == 0 else dict(n=3, m=2) if lod == 1 else dict(n=2, m=1)
    A = [(1, 0, 0), (0, 1, 0), (0, 0, 1)]
    superblob(m['body'], (.605, .399, 2.072), A, (.080, .027, .022), CHROME if lod < 2 else hexa('#c8641a'), 3, e=.3, **k)
    if lod < 2:
        superblob(m['body'], (.632, .399, 2.090), A, (.048, .021, .010), hexa('#d8741a'), K['clear'], e=.3, **k)
        superblob(m['blink'], (.632, .399, 2.0915), A, (.047, .020, .010), hexa('#ff8a1a'), 0, e=.3, n=4, m=2)
        superblob(m['body'], (.556, .399, 2.090), A, (.027, .021, .010), hexa('#d9dde0'), K['clear'], e=.3, **k)
    B.signal(side.side(1.893, .712), (.034, .0125, .007))
    # Round-headed chrome mirrors on the doors (as on the cab of the reference).
    B.mirror((.853, 1.030, .690), (.066, .046, .026), .15, CHROME, 3, back=.012, e=.72, shell=CHROME, foot=((.780, .968, .700), (.034, .034, .016)), n0=9)
    INFO['plates'] = [plate_at(B, .400, 2.100, 1), plate_at(B, .420, -2.045, -1)]


def tail(B):
    """Tail lamps in a chrome frame across the rear panel, the seam of the boot lid's lower edge."""
    side, m, lod = B.side, B.m, B.lod
    lamp = B.poly(('b', (.345, .755, 0), (.50, .756), (.700, .757, 0), (.7135, .72), (.710, .655, 0), (.50, .653), (.345, .653, 0), (.343, .70), (.345, .755, 0)))
    cut = lambda x0, x1: B.poly(('b', (x0, .80, 0), (x1, .80, 0), (x1, .60, 0), (x0, .60, 0), (x0, .80, 0)))
    red, amb, clr = lamp.intersection(cut(.462, .628)), lamp.difference(cut(.10, .630)), lamp.intersection(cut(.10, .460))
    inner = shrink(side, lamp, .008)
    if lod < 2:
        B.rim(lamp, .009, CHROME, 3, lift=.006, depth=.018, inset=.0006)
    else:
        inner = lamp
    B.lampbox(inner, .034, (('red', red), ('amber', amb), ('clear', clr)), far=(hexa('#8a1214'), red), wall=hexa('#6a2a22'), floor=hexa('#8c8f94'))
    if lod < 2:
        r_, a_, c_ = (inner.intersection(g) for g in (red, amb, clr))
        panel(m['body'], side, r_, B.rough, hexa('#5a1013'), 9, lift=-.030, lip=False)
        panel(m['body'], side, a_, B.rough, hexa('#8a4513'), 9, lift=-.030, lip=False)
        B.lit('brake', r_, hexa('#ff1a14'), -.018)
        B.lit('blink', a_, hexa('#ff8a1a'), -.018)
        B.lit('reverse', c_, hexa('#f4f7ff'), -.018)
        for g, c in ((r_, '#7c1518'), (a_, '#a85a18'), (c_, '#b9bfc5')):
            B.ribs(g, 7, -.010, .0016, hexa(c), 2)
    # The lid's lower edge.
    line = LineString(B.line([['b', (.0012, .788), (.4, .788), (.640, .790)]]))
    up = LineString([side.back(.640, .790), *[tuple(np.array(side.back(.640, .790)) * (1 - k) + np.array((side.u(17), B.top_t() + .01)) * k) for k in (.33, .66)], (side.u(17), B.top_t() + .01)])
    line = LineString([(side.s[-1] + .05, line.coords[0][1]), *line.coords])
    return lamp, [g.buffer(.0024, cap_style='flat') for g in (line, up)] if lod < 2 else []


def plate_at(B, y, z, s):
    """The number plate hanging under the bumper."""
    one = B.car.one['body']
    if B.lod == 2:
        slab(one, (0, y, z + s * .004), (.51, .11, .012), hexa('#dcdcdc'), 0)
    else:
        slab(one, (0, y, z + s * .004), (.535, .122, .012), hexa('#1d1f24'), 0)
        slab(one, (0, y, z + s * .009), (.51, .104, .012), hexa('#f2f2f2'), 0)
    return dict(y=y, z=round(float(z + s * .0185), 4), f=s, w=.51, h=.104)


def sign(B):
    from samand_build import cab_
    import samand_build
    samand_build.INFO = dict(samand_build.INFO, H=INFO['H'] - .002)
    cab_(B)
