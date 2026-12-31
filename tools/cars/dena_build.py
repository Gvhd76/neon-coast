"""The IKCO Dena Plus: one skin from bumper to bumper, traced on four photographs of two Dena Plus and two Denas (refs/dena.py).
The horse of the maker is left out: plain shields stand in its place.
   python export.py dena …"""
import json
import os
import dena
import wheels
from kit import *
from p206_build import other
from surface import interior

CAMS = json.load(open(os.path.join(HERE, 'refs/dena_cams.json')))['cams']
WHEELS = dict(front=(1.335, .303), rear=(-1.336, .303), r=.303, x=.735, w=.19)
INFO = dict(arch=.62, cowl=1.0, L=4.559, W=1.72, H=1.46, front=2.262, rear=-2.296, hinge=[.822, .912], door=[-.195, .912, .33, .985])
ARCH = dict(front=(.366, .008, .018, .006, 1.0), rear=(.357, -.012, -.004, .006, 1.0))
FOLD = [(1.03, .656), (.971, .662), (.698, .701), (.425, .738), (.151, .769), (-.124, .796), (-.40, .818), (-.677, .837), (-.953, .857), (-1.23, .878), (-1.506, .900), (-1.62, .908)]
GAP_A = [(.880, .320), (.896, .43), (.906, .53), (.912, .64), (.916, .74), (.914, .83), (.904, .91), (.899, .955), (.905, .993)]
GAP_B = [(-.194, .318), (-.186, .415), (-.180, .51), (-.182, .61), (-.187, .704), (-.192, .795), (-.200, .879), (-.212, .95), (-.221, 1.018), (-.245, 1.14), (-.262, 1.22), (-.277, 1.305), (-.290, 1.392), (-.293, 1.411)]
ROOF_F = [(.905, .993, 0), (.857, .985), (.800, 1.012), (.738, 1.052), (.660, 1.118), (.568, 1.192), (.414, 1.284), (.290, 1.346), (.134, 1.386), (-.012, 1.399), (-.15, 1.406), (-.293, 1.411, 0)]
ROOF_R = [(-.293, 1.411), (-.55, 1.414), (-.70, 1.411), (-.82, 1.402), (-.92, 1.386), (-1.0, 1.357), (-1.083, 1.306), (-1.165, 1.230), (-1.222, 1.160), (-1.245, 1.100), (-1.242, 1.017), (-1.223, .924), (-1.194, .834), (-1.140, .705), (-1.100, .640), (-1.040, .565), (-.985, .480), (-.950, .400), (-.934, .318, 0)]
WINDOW = [(.857, .950, 0), (.608, .972), (.388, .984), (.168, .997), (-.052, 1.009), (-.273, 1.020), (-.493, 1.030), (-.714, 1.040), (-.90, 1.050), (-.955, 1.062), (-1.000, 1.098), (-1.050, 1.158), (-1.092, 1.212), (-1.096, 1.238), (-1.040, 1.283), (-.970, 1.325), (-.88, 1.358), (-.754, 1.383), (-.576, 1.399), (-.395, 1.402), (-.217, 1.399), (-.044, 1.390), (.12, 1.374), (.276, 1.334), (.41, 1.267), (.555, 1.170), (.664, 1.080), (.738, 1.030), (.857, .950, 0)]
BAND = hexa('#1b1c1e')


def wheel(lod):
    return wheels.dena_alloy(lod)


def build(lod):
    B = Body(lod, dena.charts(), WHEELS)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .99, .56
    side, hood, boot, m, q, W = B.side, B.hood, B.boot, B.m, B.q, B.W
    zc, u = side.side, side.u
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    B.xyz = lambda pts, step=.02: smooth([(*side.near(p[:3]), *p[3:]) for p in pts], step)
    B.arches(**ARCH)
    end, low, top = side.s[-1], side.t[0], B.top_t()
    # ---- the fold rising along the side: under it the skin draws in, so it lies in its own shadow
    line = [['s', *FOLD[::-1]]]
    L = np.array(B.line(line, .02))
    L = L[np.argsort(L[:, 0])]
    d, _ = distance(side, L)
    X, Y = np.meshgrid(side.s, side.t, indexing='ij')
    under = Y < np.interp(X, *L.T)
    e = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
    along = e((X - L[0, 0]) / .16) * e((L[-1, 0] - X) / .55)
    side.push(-.0085 * along * np.where(under, e(d / .036) * np.exp(-np.maximum(d - .036, 0) / .10), 0))
    # ---- the soft blisters round the wheels, ending in an edge a hand's breadth outside the opening
    for k, wide_ in (('front', .098), ('rear', .092)):
        z0, y0 = WHEELS[k]
        r_, dz, dy = ARCH[k][:3]
        P = side.P.reshape(-1, 3)
        far = np.hypot(P[:, 2] - z0 - dz, P[:, 1] - y0 - dy).reshape(X.shape) - r_
        low_ = e((side.P[..., 1] - .30) / .14)
        side.push(.0060 * e((wide_ + .016 - far) / .050) * low_ * (side.P[..., 0] > .5))
        if lod < 2:
            for o in ((-.080, -.062, -.046, -.032, -.020, -.009, .002, .014, .028, .044, .062) if lod == 0 else (-.060, -.030, -.004, .024)):
                ring_ = [zc(z0 + dz + (r_ + wide_ + o) * np.cos(t), y0 + dy + (r_ + wide_ + o) * np.sin(t)) for t in np.linspace(.16, np.pi - .16, 40 if lod == 0 else 14)]
                side.creases = getattr(side, 'creases', []) + [[p for p in ring_ if side.at(p)[0][1] < np.interp(side.at(p)[0][2], [-1.62, -.971, -.95, .9, .971, 1.03, 1.05], [.89, .84, .66, .66, .645, .64, 9]) for _ in range(1 if lod == 0 else 2)]]
    if lod < 2:  # rows along the shoulder, where the sides turn in under the windows
        w_ = (.03, .10)[lod]
        us = np.arange(np.ceil(u(3.6) / w_), u(16.6) / w_) * w_
        for v_ in ((5.30, 5.62, 5.90, 6.12, 6.32, 6.50, 6.66, 6.80, 6.92) if lod == 0 else (5.6, 6.2, 6.6, 6.88)):
            row = [(a_, float(side.v(v_))) for a_ in us]
            P_ = side.at(row)
            keep = P_[:, 1] > np.interp(-P_[:, 2], [-1.03, -.971, 1.62], [.0, .70, .95]) + .02
            hoop = np.minimum(*[np.hypot(P_[:, 2] - WHEELS[k][0], P_[:, 1] - WHEELS[k][1]) - ARCH[k][0] for k in ('front', 'rear')])
            side.creases = getattr(side, 'creases', []) + [[r_ for r_, k_, h_ in zip(row, keep, hoop) if k_ and h_ > .172 for _ in range(lod + 1)]]
    if lod < 2:  # the line low on the rear bumper
        B.crease([['b', (.50, .398), (.60, .398)], ['s', (-2.02, .396), (-1.88, .388), (-1.70, .374)]], .0035, .006, (.05, .04), step=.05)
    if lod == 0:
        side.close = .0006
        B.crease(line, 0, .004, beside=(-.018, -.028, -.040, -.060, -.085, -.115, .020, .045, .075, .105))
    else:
        side.creases = getattr(side, 'creases', []) + [[p for a, b in L[::3] for p in [(a, b + o)] * 2] for o in (0, -.036)] if lod == 1 else []
    if lod < 2:  # rows of points where nose and tail bend: under the bonnet's edge, along the chin and on the tail's shoulder
        n = 1 if lod == 0 else 2
        rows = [[side.front(x, y) for x in np.linspace(.03, .66, 22)] for y in ((.30, .327, .345, .37) if lod == 0 else (.30, .327, .36))]
        rows += [[side.back(x, y) for x in np.linspace(.03, .64, 24)] for y in ((.585, .605, .62, .634, .65) if lod == 0 else (.585, .61, .635, .66))]
        side.creases += [[p for p in r for _ in range(n)] for r in rows]
    hood.creases = []
    x, z = hood.P[..., 0], hood.P[..., 2]
    ed = np.interp(z, [1.0, 1.5, 2.0], [.56, .50, .42])  # the bonnet's soft ridges, running together towards the nose
    hood.push(.0045 / (1 + np.exp((x - ed) / .026)) * e((2.10 - z) / .28) * e((z - 1.02) / .12))
    if lod < 2:
        lip_ = side.at([(a, top - 1e-4) for a in np.linspace(0, u(4) - .01, 34 if lod == 0 else 14)])
        hood.creases = [[p for x_, _, z_ in lip_ for p in [hood.top(min(x_ + .0012, .675), z_ - d_)] * n] for d_ in ((.006, .016, .029, .046, .070, .105) if lod == 0 else (.012, .04))]
        rz = np.linspace(1.92, 1.02, 31 if lod == 0 else 11)  # and along its ridges and its edges over the wings
        rx, lim = np.interp(rz, [1.0, 1.5, 2.0], [.56, .50, .42]), np.interp(-rz, -side.P[:, side.cv * 7, 2][:8 * side.cu], side.P[:, side.cv * 7, 0][:8 * side.cu])
        hood.creases += [[p for a, b in zip(rx + o, rz) for p in [hood.top(a, b)] * n] for o in ((-.055, -.030, -.012, .006, .024, .046) if lod == 0 else (-.02, .02))]
        hood.creases += [[p for a, b, c in zip(rx, rz, lim) for p in [hood.top(a + .046 + (c - a - .046) * f, b)] * n] for f in ((.25, .5, .72, .90) if lod == 0 else (.5,))]
    # ---- doors and windows
    body = B.body
    front_door = Polygon(zy(GAP_A) + zy(ROOF_F) + zy(GAP_B[::-1]) + zy([(-.194, .318), (.35, .319), (.880, .320)])).buffer(0)
    rear_door = Polygon(zy(GAP_B) + zy(ROOF_R) + zy([(-.934, .318), (-.5, .318), (-.194, .318)])).buffer(0)
    dlo = Polygon(zy(WINDOW)).buffer(0)
    pillar = Polygon([zc(*p) for p in ((-.095, .96), (-.140, 1.16), (-.205, 1.42), (-.356, 1.42), (-.318, 1.16), (-.284, .96))]).buffer(0)
    bar = LineString([zc(-.925, 1.02), zc(-.928, 1.20), zc(-.925, 1.40)]).buffer(.013, cap_style='flat')
    sail = Polygon([zc(*p) for p in ((.592, .93), (.592, 1.17), (.95, 1.05), (.95, .93))]).buffer(0)
    doors = unary_union([front_door, rear_door])
    cabin = box(u(dena.C0), top, u(dena.C1), side.t[-1])
    screen = B.uv([(8.03, 14.2), (8.04, 12.5), (8.07, 11.45), (8.18, 11.12), (8.5, 11.0), (9.2, 11.0), (9.8, 11.05), (9.94, 11.25), (9.97, 12.2), (9.98, 14.2)])
    back = B.uv([(13.05, 14.2), (13.06, 12.4), (13.10, 11.35), (13.28, 11.05), (13.7, 11.0), (14.4, 11.0), (14.84, 11.05), (14.95, 11.3), (14.97, 12.4), (14.97, 14.2)])
    cowl = B.uv([(8.0, 10.6, 0), (8.35, 10.9, 0), (8.35, 14.3, 0), (8.0, 14.3, 0), (8.0, 10.6, 0)]).difference(front_door)
    # ---- nose
    fend = Polygon([(-1, low - 1), (zc(.88, .3)[0], low - 1), *zy(GAP_A), (u(dena.C0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([doors, cabin]))
    lamps = Polygon([(side.near((.332, .772, 2.144))[0], top + .02), *B.xyz([(.334, .765, 2.142, 0), (.362, .724, 2.150), (.396, .673, 2.150), (.430, .622, 2.147, 0), (.520, .634, 2.098), (.620, .646, 2.025), (.690, .653, 1.965), (.722, .663, 1.938), (.729, .723, 1.90), (.738, .771, 1.834), (.738, .800, 1.795, 0)]), (side.near((.72, .818, 1.788))[0], top + .02)]).buffer(0).intersection(box(-9, -99, 99, top - (.0040 if lod < 2 else 0)))
    mouth = B.poly(('f', (0, .731, 0), (.15, .7305), (.292, .728), (.306, .720, 0), (.345, .622), (.388, .526), (.437, .412, 0), (.428, .398), (.398, .357), (.376, .334), (.360, .328), (.18, .330), (0, .332, 0)))
    fog = Polygon(B.xyz([(.452, .409, 2.165, 0), (.58, .409, 2.13), (.700, .409, 2.03), (.712, .401, 2.01), (.705, .352, 2.01), (.690, .335, 2.03), (.64, .331, 2.075), (.52, .328, 2.14), (.398, .327, 2.195), (.393, .332, 2.195), (.420, .370, 2.185), (.452, .409, 2.165, 0)])).buffer(0)
    end_u = side.near((.757, .905, 1.075))[0]
    sh = np.r_[-1, np.linspace(.002, end_u, 60)]  # the line between the bonnet and the nose, on along the wing
    wide = [.0054 * .004 / np.linalg.norm(side.at((max(a, 0), top))[0] - side.at((max(a, 0), top - .004))[0]) for a in sh]
    shut = Polygon([(sh[0], top + .02), *zip(sh, top - np.array(wide)), (sh[-1], top + .02)]) if lod < 2 else Polygon()
    B.skin(front.difference(unary_union([lamps.buffer(.0006), mouth, fog, shut])))
    if lod < 2:
        panel(m['body'], side, shut.difference(lamps).intersection(W), Quality(.12, .03, .14, .0012, 1), BLACK, 0, lift=-.005, lip=False)
    lamp, foot, plate, diff = tail(B)
    B.skin(body.difference(unary_union([front, doors, screen, cowl, back, lamp, foot, plate, diff])))
    # ---- bonnet with the black strip before the screen, boot lid
    hw = hood.whole()
    line_ = [hood.top(*p) for p in smooth([(.0012, 1.146), (.25, 1.130), (.46, 1.082), (.60, 1.008), (.660, .964), (.70, .950), (.757, .945)], .05)]
    strip = Polygon([(-1, line_[0][1]), *line_, (line_[-1][0], 9), (-1, 9)]).buffer(0)
    bonnet = hw.difference(strip)
    B.car.skin('body', hood, bonnet)
    panel(m['body'], hood, hw.difference(bonnet), q, BLACK, 0, lift=-.004, lip=False)
    B.car.skin('body', boot, boot.whole())
    if lod < 2:
        turn = LineString([hood.top(*p) for p in smooth([(.757, 1.075), (.748, 1.052), (.728, 1.020), (.706, .980), (.692, .945)], .01)]).buffer(.0022, cap_style='flat')
        panel(m['body'], hood, turn.intersection(bonnet), q, BLACK, 0, lift=.0008, lip=False)
    B.weld(side, box(end_u - .002, top - .012, u(8) + .001, top + .01).union(box(u(8) - .001, top - .012, u(8.6), screen.bounds[1] - .004)).difference(unary_union([screen, cowl, front_door])))
    B.weld(side, box(u(15) - .004, top - .012, 99, top + .01).intersection(W).difference(unary_union([back, lamp])))
    headlamps(B, lamps)
    grille(B, mouth)
    foglamps(B, fog)
    # ---- glass and doors
    panel(m['body'], side, cowl.difference(screen.buffer(-.002)), q, BLACK, 0, lift=-.0005, lip=False)
    INFO['roof'] = [round(float(side.at((back.bounds[0], side.v(13.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], side.v(13.5)))[0][2]), 3)]
    B.screen(screen, .020)
    B.screen(back, .022)
    hf = handle(B.car, 'door', side, zc(-.052, .856), .215, CHROME, 3)
    hr = handle(B.car, 'body', side, zc(-1.010, .921), .215, CHROME, 3)
    B.door('front', front_door, dlo, [front_door.difference(pillar).difference(sail)], sail, hole=hf)
    B.door('rear', rear_door, dlo, polys(rear_door.difference(pillar).difference(bar).buffer(-.0001)), hole=hr)
    if lod < 2:  # one bright frame round both windows
        frame_ = dlo.buffer(.0065).difference(dlo.buffer(-.0085))
        over = Polygon([zc(*p) for p in ((.62, .93), (.62, 1.115), (.52, 1.6), (-2, 1.6), (-2, .93))]).buffer(0)
        for part, d_ in (('door', front_door), ('body', rear_door)):
            panel(m[part], side, frame_.intersection(d_.buffer(-.0028)).intersection(over if part == 'door' else W), Quality(.16, .04, .12, .0012, 1) if lod == 0 else q, CHROME, 3, lift=.0035, depth=.006)
    B.inside_rear(-.66, -.40, .74, .86)
    if lod == 0:
        p, _, _, n_ = frame(side, zc(-.155, .862))
        revolve(m['door'], p, n_, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
    B.shelf(-.92, -1.55, .99, 1.035)
    B.openings(front_door, rear_door)
    B.linings([front_door, rear_door], [screen, back], cabin, (1.16, .52), skip=box(u(14.1), top - .02, u(15) + .02, side.v(11.3)))
    seams_(B)
    B.gaps([front_door, rear_door])
    if lod < 2:  # the flap of the tank, on the right rear wing
        flap = Polygon(B.xyz([(.80, .826, -1.665), (.80, .836, -1.70), (.80, .834, -1.785), (.80, .815, -1.805), (.80, .720, -1.79), (.80, .702, -1.765), (.80, .704, -1.69), (.80, .720, -1.665), (.80, .826, -1.665)], .01)).buffer(0)
        M = Mesh()
        panel(M, side, flap.buffer(.0008).difference(flap.buffer(-.0022)), q, paint(.18), 0, lift=.0006, lip=False)
        other(B, M)
    out, up, fwd = B.mirror((.915, 1.062, .600), (.098, .064, .066), color=PAINT, surf=1, foot=((.790, .990, .665), (.070, .028, .058)), n0=12, e=.58)
    if lod < 2:
        c = np.array([.915, 1.062, .600])
        superblob(m['blink'], c + out * .060 + fwd * .052 - up * .012, [out, up, fwd], (.034, .0045, .024), hexa('#ff8a1a'), 0, n=4, m=2, e=.6)
        superblob(m['door'], c - up * .046 + fwd * .010, [out, up, fwd], (.088, .024, .056), BLACK, 0, n=6 if lod == 0 else 3, m=4 if lod == 0 else 2, e=.7)
    B.under([(-2.10, .44), (-1.95, .62), (-1.72, .70), (-1.70, .48), (-.97, .48), (-.95, .72), (.95, .73), (.97, .48), (1.71, .48), (1.73, .68), (1.95, .58), (2.10, .38), (2.16, .20)], wall=.985, wall_y=.965, low=.225, deep=dict(rear=.06), ends=dict(front=(.225, .240), rear=(.250, .225)))
    one = B.car.one['body']
    if lod < 2:  # the black tray between the dashboard and the foot of the windscreen
        xs = np.linspace(0, .66, 7)
        zs = np.interp(xs, [0, .215, .43, .56, .66], [1.110, 1.094, 1.042, .995, .945])
        V = [p for a, b in zip(xs, zs) for p in ((a, .972, min(.955, b - .02)), (a, .9745, b - .004))]
        m['body'].add(V, [(0, 1, 0)] * len(V), [t for i in range(6) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], hexa('#121315'), 0)
    if lod == 0:
        B.wipers(((.60, .06, .45), (-.03, -.56, -.12)), (1.0, 1.075), y0=1.018, rise=.018)
        for x_ in (-.189, .189):
            superblob(one, side.at(side.near((abs(x_), .973, 1.305)))[0] * [np.sign(x_), 1, 1], np.eye(3), (.012, .006, .009), BLACK, 0, n=4, m=2, e=.7)
        letters(B.car, 'body', side, 'IKCO', .438, .985, .017, side.back, wide=1.2, bold=.11, color=CHROME)
        letters(B.car, 'body', side, 'DENA+', -.432, .985, .017, side.back, wide=1.2, bold=.11, color=CHROME)
    if lod < 2:
        # The fin of the aerial.
        p = side.at(side.cast((.002, 3, -1.10), (0, -1, 0)))[0] * [0, 1, 1]
        F = [(.085, -.006, .0), (.055, .018, .010), (.010, .044, .012), (-.045, .070, .010), (-.062, .070, .008), (-.066, .040, .013), (-.070, -.010, .0)]
        fin(one, p, F, lod)
    return B.car, side


def fin(out, p, F, lod):
    """A shark's fin: outline (z, y, half width) from its front over its tip to its back."""
    F = F if lod == 0 else F[::2]
    top = np.array([[0, y, z] for z, y, w in F])
    for s in (1, -1):
        foot = np.array([[s * (w + .012), -.008, z] for z, y, w in F])
        for i in range(len(F) - 1):
            q = np.array([top[i], foot[i], foot[i + 1], top[i + 1]])
            n = np.cross(q[2] - q[0], q[1] - q[3])
            n = norm(n if n[0] * s > 0 else -n)
            for t in ((0, 1, 2), (0, 2, 3)):
                a, b, c = q[list(t)]
                k = np.cross(b - a, c - a)
                if np.linalg.norm(k) > 1e-9:
                    out.add(q[list(t)] + p, [n] * 3, [(0, 1, 2) if k @ n > 0 else (0, 2, 1)], BLACK, 0)


def seams_(B):
    """The thin lines where bumpers and wings meet."""
    if B.lod == 2:
        return
    a = B.xyz([(.739, .800, 1.800), (.770, .765, 1.780), (.800, .735, 1.733), (.812, .710, 1.655), (.818, .690, 1.580), (.826, .660, 1.485)])
    b = B.xyz([(.727, .786, -2.036), (.757, .737, -1.992), (.785, .676, -1.925), (.795, .656, -1.885), (.81, .641, -1.70), (.82, .628, -1.46)])
    for l in (a, b):
        panel(B.m['body'], B.side, LineString(l).buffer(.0019, cap_style='flat').intersection(B.W).difference(B.arch), B.q, BLACK, 0, lift=.0009, lip=False)


def headlamps(B, lamps):
    """A projector in a square bezel over a bright strip of diodes, a small reflector inside, a dark row of diodes along the foot."""
    side, m, lod = B.side, B.m, B.lod
    B.lampbox(lamps, .062, far=(hexa('#7f868d'), None), wall=hexa('#5d6268'), floor=hexa('#3a3d42'), wsurf=9, edge=.0050)
    if lod == 2:
        return
    B.mirror_bowl(.462, .530, .668, .736, deep=.036, back=.016)
    B.mirror_bowl(.575, .650, .690, .758, deep=.030, back=.018, color=hexa('#dfe3e6'))
    c = np.array([.612, .724, deepest(side, (.612, .724), .030, 1, .014)])
    ax = norm(np.array([.28, 0, .96]))
    revolve(m['body'], c, ax, [(.034, -.016), (.034, .0), (.029, .003), (.027, -.002)], CHROME, 3, 20 if lod == 0 else 10)
    revolve(m['lights'], c, ax, [(.027, -.002), (.020, .008), (.010, .0125), (0, .014)], hexa('#cfdbe6'), 3, 18 if lod == 0 else 8)
    # The strip: from the inner reflector down under the projector and up to the outer corner.
    U = B.xyz([(.543, .752, 2.040), (.546, .705, 2.055), (.556, .678, 2.055), (.575, .670, 2.045), (.62, .676, 2.005), (.652, .683, 1.978), (.672, .705, 1.950), (.690, .748, 1.905), (.703, .785, 1.868)], .012)
    U = U if lod == 0 else U[::3]
    rail(m['body'], side, U, -.0125, .0062, hexa('#eef1f4'), 9)
    rail(m['lights'], side, U, -.0085, .0040, hexa('#f3f6fa'), 0)
    rail(m['glare'], side, U, -.0070, .0052, hexa('#fff4dc'), 0)
    # The pale inner frame along the top and down the side towards the grille.
    I = B.xyz([(.540, .772, 2.030), (.44, .760, 2.095), (.374, .748, 2.134, 0), (.400, .700, 2.140), (.436, .642, 2.137)], .02)
    rail(m['body'], side, I if lod == 0 else I[::2], -.014, .0058, hexa('#c3c8cd'), 9)
    # The row along the foot.
    xs = np.linspace(.455, .690, 9 if lod == 0 else 4)
    for x_ in xs:
        y_ = float(np.interp(x_, [.43, .52, .62, .69], [.634, .647, .660, .668]))
        p, a, v, n = frame(side, side.front(x_, y_))
        superblob(m['body'], p - n * .016, [a, v, n], (.0095 if lod == 0 else .018, .0055, .004), hexa('#8b9199'), 9, n=2, m=1, e=.4)
    # The turn signal, in the outer corner.
    corner = Polygon(B.xyz([(.722, .660, 1.95, 0), (.728, .72, 1.90), (.737, .775, 1.835, 0), (.722, .790, 1.845, 0), (.712, .735, 1.905), (.700, .672, 1.955, 0), (.722, .660, 1.95, 0)])).buffer(0)
    B.lit('blink', corner.intersection(shrink(side, lamps, .007)), hexa('#ff8a1a'), -.014, dim=hexa('#c9a27a'))


def comb(B, region, w, h, lift, thick, color=hexa('#7f8388'), surf=9, box_=(0, .5, .3, .8)):
    """A mesh of six-sided openings, w wide and h high, on the nose; region: polygon in (x, y) as seen from the front."""
    side, m = B.side, B.m['body']
    x0, x1, y0, y1 = box_
    c, k = h * .26, h * .48  # half the height of the zigzag, the upright links
    pts, seg = {}, []
    at = lambda i, j: (i * w / 2, y0 + j * h + (c / 1 if (i + j) % 2 else -c / 1) / 1 * .5)
    for j in range(int((y1 - y0) / h) + 2):
        for i in range(int(2 * (x1 - x0) / w) + 2):
            seg.append((at(i, j), at(i + 1, j)))
            if (i + j) % 2:
                seg.append((at(i, j), at(i, j + 1)))
    V, N, T = [], [], []
    for a, b in seg:
        g = LineString([a, b]).intersection(region)
        if g.is_empty or g.length < .002:
            continue
        a, b = (np.array(p) for p in (g.coords[0], g.coords[-1]))
        d = (b - a) / np.linalg.norm(b - a)
        o = np.array([-d[1], d[0]]) * thick / 2
        i = len(V)
        for p in (a - o, b - o, b + o, a + o):
            st = side.front(max(p[0], .0005), p[1])
            P, n = side.at(st)[0], side.normal(st)[0]
            V.append((P + n * lift) * [p[0] > .0005, 1, 1])
            N.append(n + [0, .35, 0])
        T += [(i, i + 1, i + 2), (i, i + 2, i + 3)]
    if V:
        V, T = np.array(V), np.array(T)
        f = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])[:, 2]
        T = np.where((f > 0)[:, None], T, T[:, ::-1])
        m.add(V, norm(np.array(N)), T, color, surf)


def grille(B, mouth):
    """The six-sided grille: mesh above, a plain black band that carries the number plate, mesh below, a bright line all round."""
    side, m, lod = B.side, B.m, B.lod
    one = B.car.one['body']
    if lod == 2:
        B.recess(mouth, .0, floor=hexa('#121315'))
    else:
        B.recess(mouth, .034, wall=hexa('#0c0d0e'), floor=hexa('#050506'))
        big = Polygon([(-1, .7305), (.292, .728), (.306, .720), (.345, .622), (.388, .526), (.437, .412), (.398, .357), (.376, .334), (-1, .330)])
        f = 1 if lod == 0 else 2
        comb(B, big.intersection(box(0, .592, 1, 1)), .027 * f, .0155 * f, -.012, .0034 * f, box_=(0, .36, .592, .74))
        comb(B, big.intersection(box(0, 0, 1, .452)).difference(box(-1, .425, .262, 1)), .027 * f, .0155 * f, -.012, .0034 * f, box_=(0, .45, .328, .46))
        band = B.poly(('f', (0, .592, 0), (.20, .5915), (.3555, .590, 0), (.388, .526), (.4235, .444, 0), (.30, .448), (.262, .450, 0), (.262, .425, 0), (0, .425, 0))).intersection(mouth)
        panel(m['body'], side, band, B.q, BAND, 2, lift=-.002, depth=.012)
        edge = B.poly(('f', (0, .597, 0), (.20, .5965), (.3535, .595, 0), (.357, .588, 0), (.20, .5895), (0, .590, 0))).intersection(mouth)
        panel(m['body'], side, edge, B.q, CHROME, 3, lift=.0015, depth=.006)
        B.rim(mouth, .0065, lift=.0035, depth=.014, inset=-.002)
        badge(B.car, side.at(side.front(.0012, .663))[0] * [0, 1, 1] + [0, 0, -.006], 1, .036, wide=1.1)
    INFO['plates'] = []
    for y, z, s in ((.484, float(side.at(side.front(.0012, .484))[0][2]) + .004, 1), (.826, -2.2035, -1)):
        if lod == 2:
            slab(one, (0, y, z + s * .004), (.51, .11, .012), hexa('#dcdcdc'), 0)
        else:
            slab(one, (0, y, z + s * .004), (.535, .122, .012), hexa('#1d1f24'), 0)
            slab(one, (0, y, z + s * .009), (.51, .104, .012), hexa('#f2f2f2'), 0)
        INFO['plates'].append(dict(y=y, z=round(float(z + s * .0185), 4), f=s, w=.51, h=.104))


def foglamps(B, fog):
    """The black slots in the corners: a wide lamp in the outer half, a slim bright bar towards the grille."""
    side, m, lod = B.side, B.m, B.lod
    if lod == 2:
        panel(m['body'], side, fog, B.q, hexa('#2c2e31'), 0, lift=.001, lip=False)
        return
    B.recess(fog, .020, wall=BLACK, floor=hexa('#101113'))
    g = Polygon(B.xyz([(.578, .3995, 2.13, 0), (.690, .3985, 2.045), (.700, .392, 2.035), (.692, .350, 2.035), (.676, .343, 2.055), (.590, .3405, 2.12), (.572, .352, 2.135), (.578, .3995, 2.13, 0)])).buffer(0)
    rim_ = g.buffer(.003).difference(g.buffer(-.004))
    panel(m['body'], side, g, B.rough, hexa('#8f959b'), 9, lift=-.017, lip=False)
    panel(m['body'], side, rim_, B.q, hexa('#9da2a7'), 3, lift=-.004, depth=.014)
    panel(m['glass'], side, g.buffer(-.002), B.q, GLASS, K['clear'], lift=-.005, lip=False)
    for x_ in (.612, .660):
        st = side.front(x_, .370)
        p, a, v, n = frame(side, st)
        bowl(m['body'], p - n * .007, n, .019, .010, segs=16 if lod == 0 else 8, rings=3 if lod == 0 else 2)
        bulb(m['body'], p - n * .015, n, .006, hexa('#fff6e2'), 6)
    rail(m['body'], side, [side.front(x_, y_) for x_, y_ in ((.468, .352), (.50, .354), (.54, .358), (.575, .362))], -.006, .0050, hexa('#b9bdc1'), 3)


def tail(B):
    """Tail lamps, the seams of the boot lid, the plate's field under its bright bar, the bumper's black foot."""
    side, m, lod, W = B.side, B.m, B.lod, B.W
    top = B.top_t()
    lamp = Polygon(B.xyz([(.733, .957, -1.786, 0), (.718, .9585, -1.876), (.694, .9585, -1.960), (.651, .9585, -2.036), (.595, .961, -2.103), (.545, .964, -2.155), (.522, .952, -2.172), (.505, .915, -2.182), (.478, .853, -2.198), (.450, .798, -2.207), (.420, .748, -2.212), (.396, .716, -2.216, 0), (.480, .7235, -2.200), (.566, .732, -2.170), (.636, .747, -2.130), (.686, .773, -2.070), (.716, .808, -2.005), (.735, .850, -1.930), (.740, .899, -1.856), (.733, .957, -1.786, 0)])).buffer(0)
    clear = B.poly(('b', (.503, .905, 0), (.560, .905), (.630, .9025, 0), (.622, .846, 0), (.550, .843), (.478, .843, 0), (.503, .905, 0))).intersection(lamp.buffer(-.008))
    B.lampbox(lamp, .040, (('red', None), ('clear', clear)), far=(hexa('#5a1216'), lamp), wall=hexa('#3a0a0c'), floor=hexa('#3d0c0f'), edge=.0050)
    if lod < 2:
        inner = shrink(side, lamp, .010)
        cut = lambda *p: Polygon([side.back(*a) for a in p]).buffer(0)
        foot_ = Polygon(B.xyz([(.36, .700, -2.23, 0), (.40, .776, -2.21, 0), (.520, .789, -2.18), (.620, .797, -2.11), (.700, .815, -2.01, 0), (.700, .73, -2.06, 0), (.56, .70, -2.18), (.36, .700, -2.23, 0)])).buffer(0)
        wedge = Polygon(B.xyz([(.735, .99, -1.76, 0), (.716, .975, -1.90, 0), (.735, .905, -1.90, 0), (.722, .850, -1.97, 0), (.690, .805, -2.035, 0), (.71, .76, -2.02, 0), (.75, .84, -1.88, 0), (.75, .93, -1.77, 0), (.735, .99, -1.76, 0)])).buffer(0)
        dark = inner.intersection(foot_.union(wedge))
        lit = inner.difference(unary_union([dark.buffer(.002), clear.buffer(.004)]))
        panel(m['body'], side, lit, B.rough, hexa('#c4262a'), 9, lift=-.024, lip=False)
        panel(m['body'], side, dark, B.rough, hexa('#3b0c0f'), 9, lift=-.018, lip=False)
        B.lit('brake', lit, hexa('#ff1a14'), -.018)
        a0, b0, a1, b1 = clear.bounds
        # (s grows towards the middle of the tail: the lamp for reversing lies inside, the turn signal outside.)
        mid = a0 + (a1 - a0) * .5
        panel(m['body'], side, clear, B.rough, hexa('#c9ced3'), 9, lift=-.022, lip=False)
        B.lit('blink', clear.intersection(box(-9, -9, mid - .003, 9)), hexa('#ff8a1a'), -.013, dim=hexa('#e6e6e2'))
        B.lit('reverse', clear.intersection(box(mid + .003, -9, 99, 9)), hexa('#f4f7ff'), -.013, dim=hexa('#eef1f3'))
        B.ribs(clear, 6, -.009, .0010, hexa('#f0f2f4'), 9, k=4)
        rail(m['body'], side, B.xyz([(.500, .840, -2.198), (.560, .839, -2.168), (.632, .842, -2.108), (.642, .872, -2.092), (.644, .912, -2.070)], .02), -.006, .0026, hexa('#e0444a'), 9)
        rail(m['body'], side, B.xyz([(.42, .742, -2.217), (.50, .746, -2.196), (.58, .754, -2.155), (.645, .770, -2.10)], .02), -.007, .0042, hexa('#d32f34'), 9)
        rail(m['brake'], side, B.xyz([(.42, .742, -2.217), (.50, .746, -2.196), (.58, .754, -2.155), (.645, .770, -2.10)], .02), -.0055, .0046, hexa('#ff1a14'), 0)
        for t_ in np.linspace(0, 1, 6 if lod == 0 else 3):  # blocks of diodes over it
            p, a, v, n = frame(side, side.near((.47 + .19 * t_, .775 + .014 * t_, -2.205 + .11 * t_)))
            superblob(m['body'], p - n * .012, [a, v, n], (.012, .006, .003), hexa('#b32a2f'), 9, n=2, m=1, e=.4)
    # The gap under the boot lid and up along the lamp; the lid's sides, from the rear window to the lamp's tip.
    foot = Polygon()
    if lod < 2:
        L1 = LineString([(side.s[-1] + .05, side.back(.0012, .676)[1]), *[side.back(*p) for p in smooth([(.0012, .676), (.15, .676), (.27, .676), (.325, .679), (.362, .691), (.398, .716)], .02)]])
        foot = L1.buffer(.0042, cap_style='flat').intersection(W).difference(lamp)
        B.recess(foot, .016)
        L2 = LineString(B.xyz([(.690, 1.000, -1.708), (.705, .984, -1.737), (.720, .970, -1.762), (.734, .954, -1.790)]))
        L3 = LineString(B.xyz([(.640, 1.065, -1.622), (.662, 1.035, -1.655), (.680, 1.012, -1.688), (.690, 1.000, -1.708)]))
        for l in (L2, L3):
            panel(m['body'], side, l.buffer(.0021, cap_style='flat').intersection(W), B.q, BLACK, 0, lift=.0009, lip=False)
    # The plate's field.
    plate = B.poly(('b', (0, .930, 0), (.20, .930), (.362, .928, 0), (.335, .880), (.306, .828), (.286, .776), (.266, .740), (.236, .722), (.200, .718), (.10, .717), (0, .717, 0)))
    B.recess(plate, .014, wall=PAINT, floor=PAINT, wsurf=1, fsurf=1, floorq=B.q)
    bar = B.poly(('b', (0, .964, 0), (.20, .9635), (.335, .961), (.366, .950), (.379, .936), (.374, .926, 0), (.20, .926), (0, .926, 0)))
    panel(m['body'], side, bar, Quality(.14, .03, .10, .001, 3) if lod == 0 else B.q, CHROME, 3, lift=.012, depth=.022, lip=lod < 2)
    # The bumper's foot, black, with the fog lamp in its middle.
    e_ = [side.back(*p) for p in smooth([(.0012, .425), (.23, .424), (.40, .414), (.452, .394), (.490, .345), (.522, .303), (.560, .286), (.600, .278)], .02)]
    diff = Polygon([(side.s[-1] + .05, e_[0][1]), *e_, (e_[-1][0], side.t[0] - 1), (side.s[-1] + .05, side.t[0] - 1)]).buffer(0).intersection(W)
    if lod == 2:
        panel(m['body'], side, diff, B.q, BAND, 0, lip=False)
    else:
        panel(m['body'], side, diff, B.q, BAND, 0, lift=-.006, depth=.010)
        g = B.poly(('b', (0, .392, 0), (.078, .391), (.083, .386), (.076, .338), (.070, .334), (0, .334, 0)))
        panel(m['body'], side, g, B.q, hexa('#7a1518'), K['red'], lift=.002, depth=.008)
        for x_, y_ in ((.190, .560), (.563, .572)):  # the sensors for parking
            p, a, v, n = frame(side, side.back(x_, y_))
            revolve(m['body'], p, n, [(.0125, -.001), (.0120, .0015), (.0100, .0018)], paint(.55), 1, 16 if lod == 0 else 8)
            revolve(m['body'], p, n, [(.0100, .0018), (.0092, .0004), (0, .0008)], BLACK, 0, 16 if lod == 0 else 8)
        badge(B.car, side.at(side.back(.0012, 1.008))[0] * [0, 1, 1] + [0, 0, .001], -1, .030, wide=1.1)
        lock = side.back(.262, .752)
        if lod == 0:
            M = Mesh()
            p, _, _, n = frame(side, lock)
            revolve(M, p - n * .013, n, [(.0125, 0), (.0118, .003), (.008, .0035), (0, .002)], CHROME, 3, 14)
            other(B, M)
    return lamp, foot, plate, diff
