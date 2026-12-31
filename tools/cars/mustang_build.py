"""The Ford Mustang SportsRoof of 1969: one skin traced on six photographs of six cars (refs/mustang.py): a long pointed bonnet,
four round lamps (two of them deep in the grille's hollow), chrome blades for bumpers, scoops behind the doors, three bowed
lamps a side in a hollow tail. The maker's signs are left out: plain rings and shields stand in their place.
   python export.py mustang …"""
import numpy as np
import mustang
import wheels
from kit import *
from renault5_build import plate
from surface import quiet

WHEELS = dict(front=(1.440, .328), rear=(-1.303, .328), r=.328, x=.743, w=.205)
INFO = dict(arch=.70, cowl=[.80, .28], L=4.76, W=1.81, H=1.285, front=2.425, rear=-2.335, hinge=[.872, .720], door=[-.665, .655, .345, .915])
XS = 1.057  # (the photographs' scale comes from the wheelbase alone; across, the car is this much wider: 1811 mm)
# ---- places (z, y) on the side
F_ARCH = [(1.930, .20), (1.925, .40), (1.880, .515), (1.800, .605), (1.690, .666), (1.560, .694), (1.400, .696), (1.250, .660), (1.135, .575), (1.065, .465), (1.030, .36), (1.010, .20)]
R_ARCH = [(-.835, .20), (-.855, .36), (-.885, .470), (-.945, .570), (-1.045, .650), (-1.185, .698), (-1.340, .706), (-1.480, .684), (-1.590, .636), (-1.695, .560), (-1.775, .465), (-1.825, .37), (-1.850, .20)]
GAP_A = [(.615, .340), (.628, .42), (.641, .54), (.650, .66), (.652, .75), (.638, .82), (.606, .868), (.560, .901)]
GAP_B = [(-.655, .340), (-.648, .42), (-.638, .52), (-.630, .62), (-.628, .70), (-.633, .78), (-.645, .85), (-.662, .914)]
WINDOW = [(.480, .9065, 0), (.30, .908), (.04, .910), (-.25, .913), (-.45, .918), (-.640, .926, 0), (-.612, 1.02), (-.580, 1.10), (-.553, 1.186, 0), (-.40, 1.206), (-.25, 1.216), (-.05, 1.219), (.045, 1.213), (.100, 1.196), (.150, 1.163), (.245, 1.093), (.365, .995), (.450, .927), (.480, .9065, 0)]
QUARTER = [(-.655, .9285, 0), (-.700, .934), (-.752, .950), (-.785, .972), (-.793, .996), (-.782, 1.030), (-.752, 1.085), (-.718, 1.130), (-.690, 1.150), (-.640, 1.166), (-.572, 1.181, 0), (-.597, 1.10), (-.628, 1.02), (-.655, .9285, 0)]
FOLD = [(2.02, .721), (1.90, .734), (1.75, .741), (1.40, .744), (1.00, .741), (.65, .736), (.10, .735), (-.30, .736), (-.62, .741)]
SCOOP = [(-.652, .884, 0), (-.72, .887), (-.80, .892), (-.853, .892), (-.878, .880), (-.884, .855), (-.876, .800), (-.862, .762), (-.838, .744), (-.80, .740), (-.72, .743), (-.644, .748, 0), (-.640, .80), (-.652, .884, 0)]
# The grille's hollow, seen from the front: its outline from the middle of the bonnet's edge round the corner to the middle below.
HOLLOW = [(.0, .7455), (.27, .745), (.485, .7415), (.532, .737), (.566, .722), (.586, .695), (.594, .655), (.590, .600), (.576, .556), (.553, .528), (.520, .515), (.465, .511), (.270, .5165), (.0, .519)]


def wheel(lod):
    return wheels.magnum_steel(lod)


def true(P):
    P = np.array(P, float)
    P[..., 0] *= XS
    return P


ease = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
DEEP = .036  # (how far the tail's panel is hollowed out)
ROUND = (1 / XS, 1)  # (what is round on the car, before it is made wider)


def line3(B, pts, step=.02):
    return smooth([(*B.side.near(p[:3]), *p[3:]) for p in pts], step)


def shape(B):
    """The fold from the lamp to the scoop, the lips of the wheel openings, the bonnet's raised middle, the spoiler's edge."""
    side, hood, lod, zc = B.side, B.hood, B.lod, B.side.side
    side.creases = getattr(side, 'creases', [])
    side.tied = []
    X, Y = np.meshgrid(side.s, side.t, indexing='ij')
    L = np.array([zc(*p) for p in smooth(FOLD, .02)])
    L = L[np.argsort(L[:, 0])]
    d, _ = distance(side, L)
    along = ease((X - L[0, 0]) / .05) * ease((L[-1, 0] + .03 - X) / .10)
    side.push(-.0060 * along * np.where(Y < np.interp(X, *L.T), ease(d / .030) * np.exp(-np.maximum(d - .030, 0) / .12), 0))
    for k in (F_ARCH, R_ARCH):  # a rolled lip that stands out round the wheel
        d, _ = distance(side, [zc(*p) for p in smooth(k, .03) if p[1] > .30])
        side.push(.0085 * np.exp(-((d - .012) / .030) ** 2) * np.clip((side.P[..., 1] - .30) / .14, 0, 1))
    if lod == 0:
        side.close = .0006
        B.crease([['s', *FOLD[::-1]]], 0, .004, beside=(-.018, -.036, -.064, -.100, .024, .060), pitch=.04)
    elif lod == 1:
        u = np.arange(np.ceil(L[0, 0] / .06), L[-1, 0] / .06) * .06
        v = np.interp(u, *L.T)
        side.creases += [[p for p in zip(u, v + o) for _ in (0, 1)] for o in (0, -.034)]
        side.tied += [list(zip(u, v + o)) for o in (0, -.034)]
    if lod < 2:
        for k, z0 in ((F_ARCH, 1.44), (R_ARCH, -1.303)):
            R = np.array([p for p in smooth(k, .03) if p[1] > .30])
            o = norm(R - [z0, .30])
            for w in (.010, .028, .055, .095) if lod == 0 else (.026,):
                side.creases.append([q for q in map(lambda p: zc(*p), R + o * w) if not quiet(side, q) for _ in (0, 1)])
        band = lambda us, vs: [side.creases.append([(a_, float(side.v(v_))) for a_ in us for _ in range(lod + 1)]) for v_ in vs] + [side.tied.append([(a_, float(side.v(v_))) for a_ in us]) for v_ in vs if lod]
        w_ = (.045, .09)[lod]
        hi = (6.0, 6.35, 6.7, 7.05, 7.35, 7.6, 7.78, 7.92) if lod == 0 else (5.18, 5.7, 6.35, 7.0, 7.65)
        band(np.arange(side.u(6.4), side.u(17.8), w_), hi)
        band(np.arange(side.u(14.3), side.u(16.02), w_), (8.3, 8.8, 9.3, 9.8, 10.3, 10.9) if lod == 0 else (8.5, 9.4, 10.4))
        band(np.arange(side.u(18.1), side.s[-1] - .004, w_), (5.2, 5.7, 6.2, 6.6, 7.0, 7.3, 7.6) if lod == 0 else (5.6, 6.4, 7.2))
    # the tail's hollow: deepest halfway up, its ends turning out again before the corners
    Q = side.P
    t = np.clip((Q[..., 1] - .560) / (.798 - .560), 0, 1)  # (its lower edge lies behind the bumper)
    side.push(-DEEP * (1 - np.abs(2 * t - 1) ** 2.6) * ease((1 - t) / .22) * ease(t / .15) * ease((.775 - Q[..., 0]) / .050) * (Q[..., 2] < -2.0))
    if lod < 2:
        xs = np.r_[np.linspace(.02, .70, 12 if lod == 0 else 8), .725, .745, .760, .775, .790]
        for y in (.572, .590, .612, .645, .690, .730, .757, .776, .792) if lod == 0 else (.572, .600, .645, .700, .752, .790):
            side.creases.append([p for x in xs for p in [side.back(x, y)] * (lod + 1)])
    # the raised middle of the bonnet: a wedge that starts at the tip and widens towards the scoop
    x, z = hood.P[..., 0], hood.P[..., 2]
    zz, xx = [1.05, 1.42, 1.80, 2.10, 2.30], [.250, .205, .120, .055, .020]
    hood.push(.011 / (1 + np.exp((x - np.interp(z, zz, xx)) / .014)) * ease((2.33 - z) / .30) * ease((z - 1.02) / .10))
    hood.creases = []
    if lod < 2:
        rz = np.linspace(2.22, 1.10, 33 if lod == 0 else 12)
        rx = np.interp(rz, zz, xx)
        hood.creases = [[p for a, b in zip(rx + o, rz) if a + o > .004 for p in [hood.top(a, b)] * (lod + 1)] for o in ((-.045, -.026, -.012, 0, .012, .026, .045) if lod == 0 else (-.016, .016))]


def build(lod):
    B = Body(lod, mustang.charts(), WHEELS, belt=mustang.BELT, c0=mustang.C0, c1=mustang.C1)
    INFO.pop('mirror', None)
    B.info, B.belt_y, B.sail_z = INFO, .905, .33
    if lod == 0:
        B.q = B.car.q = Quality(.17, .038, .17, .0012, 2, shine=.040)
    side, hood, boot, m, q, W, one = B.side, B.hood, B.boot, B.m, B.q, B.W, B.car.one['body']
    zc, top, u, v, low = side.side, B.top_t(), side.u, side.v, side.t[0]
    zy = lambda pts, step=.02: [zc(*p) for p in smooth(pts, step)]
    B.arches(front=dict(swell=0, pts=F_ARCH), rear=dict(swell=0, pts=R_ARCH))
    shape(B)
    body = B.body
    # ---- outlines
    dlo = Polygon(zy(WINDOW)).buffer(0)
    up = WINDOW[8:-2]  # over the window the door ends at the seal
    door = Polygon(zy(GAP_A) + zy([(.560, .901, 0), (.500, .9120, 0), *[(z + .006, y + .0065) for z, y, *_ in up[::-1]]]) + zy([(-.553, 1.1925, 0), (-.572, 1.12), (-.606, 1.02), (-.636, .930, 0)]) + zy(GAP_B[::-1]) + zy([(-.655, .340), (0, .338), (.615, .340)])).buffer(0)
    door = max(polys(door), key=lambda g: g.area)
    quarter = Polygon(zy(QUARTER, .012)).buffer(0)
    sail = Polygon(zy([(.330, .86, 0), (.330, 1.10, 0), (.62, 1.10, 0), (.62, .86, 0), (.330, .86, 0)])).buffer(0)
    cabin = box(u(B.c0), top, u(B.c1), side.t[-1])
    screen = B.uv([(9.03, 16), (9.03, 13.0), (9.04, 12.35), (9.12, 12.10), (9.4, 12.05), (10.2, 12.04), (10.75, 12.06), (10.93, 12.25), (10.97, 13.2), (10.98, 16)])
    back = B.uv([(14.20, 16), (14.19, 13.6), (14.19, 12.6), (14.28, 12.12), (14.6, 12.02), (15.3, 12.01), (15.86, 12.03), (15.965, 12.18), (15.985, 12.9), (15.985, 16)])
    cowl = B.uv([(9.0, 11.55, 0), (9.05, 11.9, 0), (9.05, 16, 0), (9.0, 16, 0), (9.0, 11.55, 0)]).difference(unary_union([screen, door]))
    e0, e1, end = u(mustang.C1), u(mustang.CORNER), side.s[-1]
    scoop = Polygon(zy(SCOOP, .010)).buffer(0).difference(door.buffer(.004 if lod < 2 else 0))
    scoop = max(polys(scoop), key=lambda g: g.area)
    nose_o = nose(B)
    tail_o, lid = tail(B)
    fend = Polygon([(-1, low - 1), (zc(.60, .3)[0], low - 1), *zy(GAP_A), (u(B.c0), top + .01), (-1, top + .01)]).buffer(0)
    front = body.intersection(fend).difference(unary_union([door, box(u(B.c0), top, 99, 99)]))
    B.skin(front.difference(unary_union(nose_o)))
    shell = body.difference(unary_union([front, door, screen, back, cowl, quarter, scoop, lid, *tail_o]))
    B.skin(shell, open_at=lambda c: side.at(c)[:, 0] < 2e-4)
    # ---- bonnet, the panel before the screen with its louvres, boot lid
    hw = hood.whole()
    L = [hood.top(*p) for p in smooth([(.0012, 1.030), (.20, 1.020), (.40, .985), (.55, .930), (.635, .872), (.680, .835)], .05)]
    scuttle = Polygon([(-1, L[0][1]), *L[1:], (L[-1][0] + .06, L[-1][1] + .02), (L[-1][0] + .06, 9), (-1, 9)]).buffer(0).intersection(hw)
    B.car.skin('body', hood, hw.difference(scuttle))
    vent = NONE
    if lod < 2:
        vent = Polygon([(-1, hood.top(.0012, .985)[1]), *[hood.top(*p) for p in smooth([(.0012, .985), (.20, .974), (.350, .952, 0), (.344, .905, 0), (.20, .925), (.0012, .935)], .04)][1:], (-1, hood.top(.0012, .935)[1])]).buffer(0).intersection(hw)
        panel(m['body'], hood, vent, B.rough, hexa('#08090a'), 0, lift=-.012, lip=False)
        for x_ in np.linspace(.010, .336, 26 if lod == 0 else 9):
            a, b = np.interp(x_, [0, .2, .35], [.986, .975, .953]), np.interp(x_, [0, .2, .35], [.934, .924, .904])
            rail(m['body'], hood, [hood.top(x_, a), hood.top(x_, b)], -.001, .0030 if lod == 0 else .008, PAINT, 1, flat=.6)
    B.car.skin('body', hood, scuttle.difference(vent))
    panel(m['body'], side, cowl, q, BLACK, 0, lift=-.0005, lip=False)
    bw = boot.whole()
    E = [boot.top(*p) for p in smooth([(.0012, -1.785), (.30, -1.785), (.495, -1.789), (.522, -1.806), (.5265, -1.87), (.5265, -2.00), (.5270, -2.215)], .03)]
    deck = Polygon([(-1, E[0][1]), *E[1:], (E[-1][0], E[-1][1] - 9 * np.sign(E[0][1] - E[-1][1])), (-1, E[0][1] - 9 * np.sign(E[0][1] - E[-1][1]))]).buffer(0).intersection(bw)
    B.car.skin('body', boot, deck)
    B.car.skin('body', boot, bw.difference(deck))
    B.skin(lid)
    if lod == 0:  # welded, not a joint: the edge of the spoiler, the foot of the rear window, the wing's corner at the scuttle
        B.weld(side, box(e0 - .002, top - .012, 99, top + .01).intersection(W).difference(unary_union([back, door])))
        B.weld(boot, bw.difference(bw.buffer(-.012)).difference(LineString(E).buffer(.004)))
        B.weld(side, box(e0 - .012, top - .012, e0 + .001, side.t[-1]).difference(back))
        B.weld(hood, scuttle.difference(scuttle.buffer(-.012)).difference(hw.difference(scuttle).buffer(.004)))
        B.weld(side, box(u(B.c0) - .15, top - .014, u(B.c0 + .5), v(11.8)).difference(unary_union([screen, door, cowl])))
        B.weld(side, box(0, top - .014, .05, top + .01).difference(unary_union(nose_o)))
    if lod == 1:  # (the corner of the spoiler, where three sheets meet)
        panel(m['body'], side, box(e0 - .06, top - .035, e0 + .06, top + .004).intersection(W), Quality(.2, .05, .2, .002, 1), PAINT, 1, lift=-.003, lip=False)
    scoop_(B, scoop)
    INFO['roof'] = [round(float(side.at((back.bounds[0], v(14.5)))[0][2]), 3), round(float(side.at((screen.bounds[2], v(14.5)))[0][2]), 3)]
    B.screen(screen, .016, 'rubber', CHROME)
    B.screen(back, .015, 'rubber', CHROME)
    B.screen(quarter, .013, 'rubber', CHROME)
    # ---- doors: panes without a steel frame; a chrome bar where the small rear pane begins; chrome over them
    B.door('front', door, dlo, [door.difference(sail)], sail, pane_in=.012, slim=True)
    if lod < 2:
        panel(m['door'], side, dlo.intersection(sail).intersection(door.buffer(-.005)), q, BLACK, 0, lift=.003, depth=.010)
        bar = LineString(zy([(-.6475, .927), (-.6195, 1.02), (-.5885, 1.10), (-.5625, 1.184)])).buffer(.0075, cap_style='flat')
        panel(m['body'], side, bar.difference(unary_union([door, quarter])).intersection(W), q, CHROME, 3, lift=.002, depth=.010)
        g = zy([(.500, .921), (.375, 1.004), (.256, 1.102), (.160, 1.174), (.106, 1.2085), (.045, 1.2265), (-.05, 1.2325), (-.25, 1.2295), (-.40, 1.2195), (-.56, 1.2005), (-.655, 1.1795), (-.712, 1.157), (-.750, 1.112), (-.795, 1.040), (-.808, .996), (-.800, .962)], .05 if lod == 0 else .13)
        rail(m['body'], side, g, .004, .0052, CHROME, 3, flat=.8)
        card = Polygon(zy([(-.660, .42, 0), (-.660, .905, 0), (-1.30, .905, 0), (-1.30, .73, 0), (-1.00, .66, 0), (-.93, .42, 0), (-.660, .42, 0)]))
        panel(m['body'], side, card.intersection(W), Quality(.2, .07, .3, .004), hexa('#3a3936'), K['soft'], lift=-.055, lip=False, back=True)
        B.strip(['s', (1.000, .322), (.70, .322), (0, .321), (-.60, .323), (-.820, .326)], .024, up=.005, color=CHROME, surf=3, region=W.difference(B.arch))
    handle_(B)
    if lod < 2:
        # Markers of the wings, the plain medal on the roof's pillar.
        for pts, col, glow in (([(2.040, .443, 0), (1.985, .4525, 0), (1.982, .418, 0), (2.037, .409, 0), (2.040, .443, 0)], '#e07a16', '#ff8a1a'), ([(-2.072, .589, 0), (-2.152, .591, 0), (-2.154, .546, 0), (-2.075, .544, 0), (-2.072, .589, 0)], '#b51a1e', None)):
            r = Polygon(zy(pts))
            panel(m['body'], side, r.buffer(.004).intersection(W), q, CHROME, 3, lift=.004, depth=.006)
            panel(m['body'], side, r.buffer(-.003), q, hexa(col), 9, lift=.0052, lip=False)
            if glow:
                panel(m['blink'], side, r.buffer(-.004), q, hexa(glow), 0, lift=.006, lip=False)
        p, _, _, n = frame(side, zc(-.885, 1.070))
        emblem(m['body'], p, n, .043, lod, True)
    B.shelf(-1.10, -1.62, .885, .965)
    B.openings(door, deep=.045)
    B.linings([door, quarter], [screen, back], cabin, (.92, .50), skip=unary_union([box(u(15.4), top - .02, e0 + .02, v(12.4)), scoop.buffer(.03), hollow_skip(B)]), fine=.25 if lod == 0 else .4)
    B.gaps([door])
    # ---- mirror on its foot
    c = np.array([.842, .990, .405])
    B.mirror(c, (.070, .050, .070), turn=.25, color=PAINT, surf=1, n0=12, e=.62, back=.026)
    if lod < 2:
        superblob(m['door'], [.803, .912, .425], [(.80, .55, -.2), (-.58, .81, 0), (.15, .10, .98)], (.050, .022, .034), PAINT, 1, n=8 if lod == 0 else 4, m=5 if lod == 0 else 3, e=.6)
    B.under([(-2.10, .46, .375), (-1.95, .62, .345), (-1.87, .72, .31), (-1.85, .46, .29), (-.83, .46), (-.81, .70), (1.00, .70), (1.02, .46), (1.93, .46, .29), (1.94, .70, .32), (2.02, .55, .335), (2.10, .35, .34)], wall=.88, wall_y=.885, low=.248, deep=dict(rear=.05), ends=dict(front=(.29, .25), rear=(.25, .28)))
    if lod == 0:
        B.wipers(((.56, .06, .13), (-.02, -.52, -.45)), (.968, .860), y0=.976, rise=.020, color=CHROME)
    if lod < 2:
        bonnet_scoop(B)
        # Aerial on the right wing.
        p = side.at(side.cast((.735, 3, .90), (0, -1, 0)))[0] * [-1, 1, 1]
        revolve(one, p, (0, 1, 0), [(.017, -.004), (.015, .006), (.007, .016), (0, .018)], CHROME, 3, 10 if lod == 0 else 5)
        tube(one, [p + [0, .012, 0], p + [0, .33, -.02], p + [0, .74, -.05]], [.0030, .0022, .0015], CHROME, 3, 5)
    for d in (B.car.m, B.car.one):
        for M in d.values():
            M.pos = [true(p) for p in M.pos]
    if 'mirror' in INFO:
        INFO['mirror'][0] = [round(v_ * XS, 3) for v_ in INFO['mirror'][0]]
    return B.car, side


def hollow_skip(B):
    return Polygon([B.side.front(max(x, .0012), y) for x, y in smooth(HOLLOW, .02)] + [(-1, B.side.front(.0012, .519)[1]), (-1, 9)]).buffer(0).buffer(.02)


def loft(M, rows, color, surf, ref):
    """A skin through rows of points; ref: a direction its outside roughly looks."""
    G = np.array(rows, float)
    n, k = G.shape[:2]
    N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
    N = N if (N * ref).sum() > 0 else -N
    q = (np.arange(n - 1)[:, None] * k + np.arange(k - 1)).ravel()
    M.add(G.reshape(-1, 3), norm(N).reshape(-1, 3), np.concatenate([np.stack([q, q + 1, q + k + 1], 1), np.stack([q, q + k + 1, q + k], 1)]), color, surf)


def scoop_(B, region):
    """The opening behind the door: its floor sinks from the door back to a black mouth under the rear lip."""
    side, m, lod, zc = B.side, B.m, B.lod, B.side.side
    if lod == 2:
        panel(m['body'], side, region, B.q, paint(.75), 0, lip=False)
        return
    lips(m['body'], side, ring(tidy(region, B.q)), 1, 0, .050, PAINT, 1, 1)
    n, k = (9, 7) if lod == 0 else (5, 5)
    y0, y1 = .742, .8915
    A, C = [], []
    for y in np.linspace(y0, y1, n):
        L = LineString([zc(-.60, y), zc(-.92, y)]).intersection(region.buffer(.0015))
        a, b = L.bounds[0::2]
        z = [side.at((t, zc(-.76, y)[1]))[0][2] for t in (a, b)]
        a, b = (a, b) if z[0] > z[1] else (b, a)
        ts = np.linspace(0, 1, k)
        st = [(a + (b - a) * t, zc(-.76, y)[1]) for t in ts]
        P, N = side.at(st), side.normal(st)
        A.append(P - N * (.0015 + .040 * ts ** 1.15)[:, None])
        C.append(ts)
    G, ts = np.array(A), C[0]
    i = int(np.argmax(ts > .62))
    loft(m['body'], G[:, :i + 1], PAINT, 1, [1, 0, .3])
    loft(m['body'], G[:, i:], hexa('#060607'), 0, [1, 0, .3])
    # (its rolled edge)
    L = [p for p in smooth(SCOOP[1:11], .012 if lod == 0 else .045)]
    rail(m['body'], side, [zc(*p) for p in L], .0005, .0040, PAINT, 1, flat=.9)


def handle_(B):
    side, lod, zc = B.side, B.lod, B.side.side
    if lod == 2:
        return
    out = B.m['door']
    k = dict(n=6, m=4) if lod == 0 else dict(n=3, m=2)
    p, u, v, n = frame(side, zc(-.500, .836))
    superblob(out, p + n * .030 - u * .012, [u, v, n], (.066, .0070, .0060), CHROME, 3, e=.45, **k)  # the bar
    p, u, v, n = frame(side, zc(-.560, .836))
    superblob(out, p + n * .012, [u, v, n], (.024, .015, .020), CHROME, 3, e=.6, **k)
    revolve(out, p + n * .030, n, [(.0085, 0), (.0085, .007), (0, .008)], CHROME, 3, 12 if lod == 0 else 6)
    p, u, v, n = frame(side, zc(-.440, .836))
    superblob(out, p + n * .014, [u, v, n], (.010, .008, .017), CHROME, 3, e=.6, **k)
    if lod == 0:
        p, u, v, n = frame(side, zc(-.560, .795))
        revolve(out, p, n, [(.0115, 0), (.0110, .004), (.0075, .0045), (0, .003)], CHROME, 3, 14)


def bonnet_scoop(B):
    """The flat box on the bonnet with its mouth towards the front."""
    hood, lod = B.hood, B.lod
    on = lambda x, z: hood.at(hood.top(max(x, .0012), z))[0][1]
    n, k = (10, 11) if lod == 0 else (5, 6)
    zs = np.linspace(1.405, 1.075, n)
    half = np.interp(zs, [1.075, 1.20, 1.405], [.140, .156, .160])
    high = np.interp(zs, [1.075, 1.12, 1.20, 1.30, 1.405], [.002, .012, .034, .050, .056])
    prof = np.array(smooth([(0, 1.03, 0), (.55, 1.02), (.78, .99), (.88, .88), (.95, .55), (1.06, -.06, 0)], .05))
    t = np.linspace(0, 1, k)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(prof, axis=0).T))]
    prof = np.stack([np.interp(t * s[-1], s, prof[:, j]) for j in (0, 1)], 1)
    rows = []
    for z, w, h in zip(zs, half, high):
        r = [(a * w, max(on(a * w, z) + b * h, on(a * w, z) - .004), z + .035 * (1 - b) * (z - 1.075) / .33) for a, b in prof]
        r[0] = (0, *r[0][1:])
        rows.append(r)
    M = B.m['body']
    loft(M, rows, PAINT, 1, [0, 1, .1])
    G = np.array(rows[0])
    inner = G.copy()  # the mouth: a rim turned in, black depth behind it, bars across
    inner[:, 0] *= .93
    inner[:, 1] = np.where(G[:, 1] > G[:, 1].min() + .02, G[:, 1] - .0045, G[:, 1])
    loft(M, [G, inner + [0, 0, .001]], PAINT, 1, [0, 0, 1])
    deep = inner - [0, 0, .06]
    loft(M, [inner, deep], hexa('#0b0c0d'), 0, [0, -1, 0])
    foot = deep.copy()
    foot[:, 1] = [on(x, 1.36) - .002 for x in foot[:, 0]]
    loft(M, [deep, foot], hexa('#060607'), 0, [0, 0, 1])
    if lod == 0:
        for f in (.25, .5, .75):
            y = on(0, 1.405) + .056 * f
            tube(M, [(.0, y, 1.395), (.075, y - .001, 1.397), (.150, y - .003, 1.405)], .0016, hexa('#7b7f84'), 9, 5)
        for x in (.0, .05, .10):
            tube(M, [(x, on(x, 1.41) + .001, 1.408), (x, on(x, 1.405) + .054, 1.386)], .0014, hexa('#7b7f84'), 9, 4)


def nose(B):
    """The grille's hollow with its two lamps, the lamps in the wings, bumper, valance and chin."""
    side, m, q, lod, one, W = B.side, B.m, B.q, B.lod, B.car.one['body'], B.W
    top, f, low = B.top_t(), side.front, side.t[0]
    H = smooth(HOLLOW, .018 if lod == 0 else .05)
    st = [f(max(x, .0012), y) for x, y in H]
    far = side.s[0] - .05
    hollow = Polygon([(far, st[0][1]), *st[1:-1], (far, st[-1][1])]).buffer(0).intersection(W)
    ring_ = lambda x, y, r, n=30: Polygon([f(x + r / XS * np.cos(a), y + r * np.sin(a)) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]).buffer(0)
    lamp = ring_(.716, .629, .078, 36 if lod == 0 else 16)
    if lod == 2:
        panel(m['body'], side, hollow, q, hexa('#141517'), 0, lip=False)
        for x, r in ((.455, .064), (.716, .070)):
            z = float(side.at(f(x, .636))[0][2])
            for part, col, g in (('body', CHROME, .004), ('lights', hexa('#c8d2da'), .010)):
                revolve(m[part], (x, .634, z + g), (.1, 0, 1), [(r, 0), (0, .004)], col, 0 if part == 'lights' else 3, 8)
    else:
        # ---- the hollow: chrome edge, a grey sill rising to the mesh, black walls
        O = np.array([side.at(p)[0] for p in st])
        O[0, 0] = O[-1, 0] = 0
        B.dark.append(hollow)
        n = len(O)
        xi, yi = np.array([p[0] for p in H]), np.array([p[1] for p in H])
        back = lambda x: 2.262 - .20 * np.minimum(x, .60)
        I = np.stack([np.minimum(xi * .93, .540), np.clip(yi, .568, .730), 0 * xi], 1)
        I[:, 2] = back(I[:, 0])
        edge = O + [0, 0, .003]
        c = np.stack([xi * 0 + .30, yi * 0 + .63], 1)
        d = norm(np.stack([c[:, 0] - xi, (c[:, 1] - yi) * 2.2, 0 * xi], 1))
        d[:, 0] = np.where((xi < .47), 0, d[:, 0])
        d = norm(d)
        e1, e2 = O + d * .003 + [0, 0, .0055], O + d * .013 + [0, 0, .0015]
        for r in (e1, e2):
            r[0, 0] = r[-1, 0] = 0
        loft(m['body'], [O - d * .002, O + [0, 0, .004], e1, e2 + [0, 0, .001], e2 - [0, 0, .008]], CHROME, 3, [0, 0, 1])
        i = int(np.argmin(np.abs(xi - .575) + 9 * (yi > .60)))
        w0 = e2 - [0, 0, .006]
        loft(m['body'], [w0[:i + 1], I[:i + 1]], hexa('#0f1011'), 0, [-1, -1, .5])
        loft(m['body'], [w0[i:], w0[i:] * .5 + I[i:] * .5 - [0, .004, 0], I[i:]], hexa('#66696d'), 9, [-.5, 1, .5])
        rail3 = [p + [0, .002, .003] for p in I[i:]]
        tube(m['body'], rail3[2:], .0022 if lod == 0 else .003, CHROME, 3, 4 if lod == 0 else 3)
        # the back, with the mesh before it
        k = len(I) // 2
        loft(m['body'], [[(x, .566, back(x) - .012) for x in np.linspace(0, .545, 7)], [(x, .732, back(x) - .012) for x in np.linspace(0, .545, 7)]], hexa('#070708'), 0, [0, 0, 1])
        for y in np.linspace(.578, .724, 11 if lod == 0 else 5):
            tube(m['body'], [(x, y, back(x) - .002) for x in (0, .27, .535)], .0015 if lod == 0 else .003, hexa('#5a5e63'), 9, 4 if lod == 0 else 3)
        for x in np.arange(.018, .53, .036) if lod == 0 else ():
            tube(m['body'], [(x, .569, back(x) - .002), (x, .731, back(x) - .002)], .0012, hexa('#4a4d52'), 9, 3)
        # ---- the inner lamps in their black cans, the outer ones in the wings
        s = 28 if lod == 0 else 12
        c, ax = np.array([.455, .641, 2.222]), np.array([0, 0, 1.0])
        revolve(m['body'], c, ax, [(.086, -.085), (.084, .022), (.080, .026), (.076, .020), (.071, .002)] if lod == 0 else [(.086, -.08), (.082, .024), (.071, .002)], hexa('#17181a'), 0, s, ROUND)
        lens(B, c, ax, .064, s)
        # a plain shield on the mesh, on the driver's side as in the photographs
        emblem(one, np.array([.225, .650, back(.225) + .006]), np.array([.19, 0, 1.0]) / np.hypot(.19, 1), .030, lod)
        B.dark.append(lamp)
        lips(m['body'], side, ring(tidy(lamp, q)), 1, 0, .016, PAINT, 1, 1)
        z = min(side.at(p)[0][2] for p in lamp.exterior.coords)
        c = np.array([.716, .629, z + .002])
        ax = norm(np.array([.06, 0, 1.0]))
        revolve(m['body'], c, ax, [(.082, -.020), (.076, -.006), (.071, .000)], hexa('#141517'), 0, s, ROUND)
        lens(B, c + ax * .010, ax, .064, s)
        # ---- joints: of the wing's front piece, and the turn signals under the bumper
        seam = LineString(line3(B, [(.530, .800, 2.170), (.600, .806, 2.135), (.690, .800, 2.080), (.770, .782, 2.000), (.822, .742, 1.968), (.845, .66, 1.957), (.846, .55, 1.955), (.838, .46, 1.957)]))
        panel(m['body'], side, seam.buffer(.0016, cap_style='flat').intersection(B.body), q, hexa('#0a0b0c'), 0, lift=.0008, lip=False)
        t = B.poly(('f', (.440, .402, 0), (.572, .396, 0), (.566, .366), (.548, .360), (.462, .366), (.446, .374), (.440, .402, 0)))
        panel(m['body'], side, t.buffer(.004), q, hexa('#26282b'), 0, lift=.001, lip=False)
        panel(m['body'], side, t, q, hexa('#d9a05a'), 9, lift=.008, depth=.010)
        panel(m['blink'], side, t.buffer(-.003), q, hexa('#ff8a1a'), 0, lift=.0088, lip=False)
        # the black chin
        k = 9 if lod == 0 else 5
        xs = np.linspace(0, .625, k)
        zt = [float(side.at(f(max(x, .0012), .300))[0][2]) + .004 for x in xs]
        Z = np.array(zt)
        rows = [[(x, y, z_ + dz) for x, z_ in zip(xs, Z)] for y, dz in ((.318, -.004), (.290, .012), (.250, .024), (.232, .034), (.226, .032))]
        loft(m['body'], rows, hexa('#1b1c1e'), 0, [0, .1, 1])
        loft(m['body'], [rows[-1], [(x, .240, z_ + .010) for x, z_ in zip(xs, Z)], [(x, .30, z_ - .02) for x, z_ in zip(xs, Z)]], hexa('#101112'), 0, [0, -.2, -1])
        loft(m['body'], [[np.array(r[-1]) for r in rows], [np.array(r[-1]) + [.004, .0, -.05 * (r[-1][1] < .29)] for r in rows]], hexa('#1b1c1e'), 0, [1, 0, 0])
    # ---- the bumper: a blade leaning back, pointed in the middle, its ends round the corners
    path = [(0, .480, 2.424), (.012, .480, 2.4215), (.28, .480, 2.364), (.52, .481, 2.300), (.66, .486, 2.222), (.76, .493, 2.130), (.832, .500, 2.040), (.868, .503, 1.965)]
    prof = [(-.050, -.020, 0), (-.012, -.019), (-.003, -.015), (.001, -.007, 0), (-.001, .004), (-.006, .016, 0), (-.012, .021), (-.055, .032)]
    B.bumper(path, prof)
    if lod == 0:
        for x_ in (.42,):
            revolve(m['body'], np.array([x_, .481, 2.3295]), norm(np.array([.25, .1, 1])), [(.012, 0), (.0105, .004), (.006, .0065), (0, .007)], CHROME, 3, 12)
    # (a stay from the bumper to the skin, so that it doesn't float)
    if lod < 2:
        slab(m['body'], (.40, .486, 2.26), (.05, .03, .12), hexa('#1a1b1d'), 0)
    INFO['plates'] = [plate(B, .400, 2.345, 1)]
    if lod < 2:
        slab(one, (0, .405, 2.27), (.30, .05, .14), hexa('#121314'), 0)
    return [hollow, lamp] if lod < 2 else [hollow]


def lens(B, c, ax, r, s):
    """A round sealed lamp: chrome ring, reflector, ribbed glass."""
    m, lod = B.m, B.lod
    revolve(m['body'], c, ax, [(r + .009, -.010), (r + .008, .003), (r + .003, .006), (r, .002)], CHROME, 3, s, ROUND)
    bowl(m['body'], c, ax, r, .040, hexa('#dfe3e7'), 9, segs=s, rings=4 if lod == 0 else 2, squash=ROUND)
    bulb(m['lights'], c - ax * .020, ax, .0105, hexa('#fff6e2'), 8)
    revolve(m['glare'], c - ax * .006, ax, [(r * .93, 0), (r * .4, .004), (0, .005)], hexa('#fff4dc'), 0, s, ROUND)
    revolve(m['glass'], c, ax, [(r, .001), (r * .75, .007), (r * .4, .011), (0, .0125)] if lod == 0 else [(r, .001), (0, .0125)], GLASS, K['clear'], s, ROUND)
    if lod == 0:
        for x in np.linspace(-.8, .8, 9):
            h = r * np.sqrt(1 - x * x) * .93
            tube(m['body'], [c + ax * (.0125 * (1 - x * x - (t * h / r) ** 2) - .003) + [x * r / XS, t * h, 0] for t in (-1, 0, 1)], .0011, hexa('#d5dade'), 9, 3)


def emblem(out, c, n, r, lod, ring_=False):
    up = norm(np.cross(n, [1, 0, 0]) if abs(n[0]) < .8 else np.array([0, 1.0, 0]) - n * n[1])
    up = up if up[1] > 0 else -up
    a = np.cross(up, n)
    s = 24 if lod == 0 else 10
    if ring_:
        revolve(out, c, n, [(r, -.002), (r * .97, .004), (r * .80, .0055), (r * .72, .004)], CHROME, 3, s)
        revolve(out, c, n, [(r * .73, .004), (0, .0045)], hexa('#17181b'), 9, s)
        r *= .8
    P = np.array([(-.42, .60), (.42, .60), (.42, .0), (0, -.66), (-.42, .0)]) * r  # a plain shield
    V = [c + n * .0060 + a * x + up * y for x, y in P]
    for g, col, o in ((1, CHROME, 0), (.72, hexa('#2b3036'), .0006)):
        V = [c + n * (.0060 + o) + a * x * g + up * y * g for x, y in P]
        out.add(V, [n] * 5, [(0, 1, 2), (0, 2, 4), (2, 3, 4)] if np.cross(a, up) @ n < 0 else [(0, 2, 1), (0, 4, 2), (2, 4, 3)], col, 3 if g == 1 else 9)


def tail_lamp(B, x0, x1, y0, y1, k):
    """One of the three upright lamps: a flat red face in a chrome frame, its sides reaching back into the hollow."""
    side, m, lod = B.side, B.m, B.lod
    n = (8, 4, 3)[lod]
    ys, r = np.linspace(y0, y1, n), .010 if lod == 0 else 0
    deep = lambda x, y: float(side.at(side.back(x, y))[0][2])
    plane = {x: np.interp(ys, [y0, y1], [deep(x, .597) - .010, deep(x, .789) - .010]) for x in (x0, x1)}
    red = hexa('#8d1014')
    if lod == 2:
        for M, dz, col in ((m['body'], 0, red), (m['brake'], .004, hexa('#ff1a14'))):
            loft(M, [[(x, y, z - dz) for y, z in zip(ys, plane[x])] for x in (x0, x1)], col, 0, [0, 0, -1])
        return
    w = lambda y: r * (1 - np.sqrt(max(0, 1 - max(0, 1 - min(y - y0, y1 - y) / r) ** 2))) if r else 0  # (rounded corners)
    ys = np.unique(np.r_[y0, y0 + r * .3, y0 + r, ys[1:-1], y1 - r, y1 - r * .3, y1]) if r else ys
    z_ = {x: np.interp(ys, [y0, y1], plane[x][[0, -1]]) for x in plane}
    F = [np.array([(x + sg * w(y), y, z) for y, z in zip(ys, z_[x])]) for x, sg in ((x0, 1), (x1, -1))]
    foot = [np.array([(x + sg * w(y) - sg * .003, y, deep(x, y) + .004) for y in ys]) for x, sg in ((x0, 1), (x1, -1))]
    loft(m['body'], [F[0], foot[0]], red, 9, [-1, 0, 0])
    loft(m['body'], [F[1], foot[1]], red, 9, [1, 0, 0])
    for j in (0, -1):
        loft(m['body'], [[F[0][j], F[1][j]], [foot[0][j], foot[1][j]]], CHROME, 3, [0, 1 if j else -1, 0])
    loft(m['body'], np.array(F) + [0, 0, .006], hexa('#b81f24'), 9, [0, 0, -1])
    mid = np.array(F)[:, 2:-2] if lod == 0 else np.array(F)
    loft(m['brake'], mid + [0, 0, .003], hexa('#ff1a14'), 0, [0, 0, -1])
    if k == 0:
        loft(m['blink'], mid + [0, 0, .002], hexa('#ff5a1a'), 0, [0, 0, -1])
    loft(m['glass'], F, GLASS, K['red'], [0, 0, -1])
    q, s = (.0036, 4) if lod == 0 else (.0044, 3)
    tube(m['body'], [p - [0, 0, .001] for p in np.concatenate([F[0], F[1][::-1], F[0][:1]])], q, CHROME, 3, s)
    if lod == 0:  # a second bead at its foot, fine ribs behind the glass
        tube(m['body'], [p - [0, 0, .006] for p in np.concatenate([foot[0], foot[1][::-1], foot[0][:1]])], .0032, CHROME, 3, 3)
        for f in np.linspace(.12, .88, 9):
            y = y0 + (y1 - y0) * f
            tube(m['body'], [(x + o, y, float(np.interp(y, ys, z_[x])) + .0045) for x, o in ((x0, .004), (x1, -.004))], .0008, hexa('#7d0d11'), 9, 3)


def tail(B):
    """The hollow panel with its lamps and filler, the upright part of the boot lid, bumper, reversing lamps, plate, pipes."""
    side, m, lod, W, q, one = B.side, B.m, B.lod, B.W, B.q, B.car.one['body']
    bk, top, end = side.back, B.top_t(), side.s[-1]
    e = [bk(*p) for p in [(.527, y) for y in np.linspace(.800, .905, 6)]]
    lid = Polygon([*e, (e[-1][0], 9), (end + .05, 9), (end + .05, bk(.0012, .8005)[1]), *[bk(x, .8003) for x in np.linspace(.0012, .50, 9)][1:]]).buffer(0).intersection(W).intersection(box(-99, -99, 99, top))
    for i, x in enumerate((.664, .564, .464)):
        tail_lamp(B, x - .029, x + .029, .606, .776, i)
    cut = []
    if lod < 2:
        s = 26 if lod == 0 else 12
        c = np.array([0, .690, float(side.at(bk(.0012, .690))[0][2]) + .004])
        revolve(one, c, (0, 0, -1), [(.086, -.004), (.079, .012), (.064, .022)] if lod == 0 else [(.086, -.004), (.064, .022)], PAINT, 1, s, ROUND)
        revolve(one, c, (0, 0, -1), [(.064, .018), (.0635, .038), (.060, .044), (.053, .046), (.050, .042)] if lod == 0 else [(.064, .018), (.060, .044), (.050, .043)], CHROME, 3, s, ROUND)
        revolve(one, c, (0, 0, -1), [(.0505, .0425), (.030, .046), (0, .047)], hexa('#141517'), 3, s, ROUND)
        emblem(one, c + [0, 0, -.0420], np.array([0, 0, -1.0]), .026, lod)
        c = np.array([0, .771, float(side.at(bk(.0012, .771))[0][2]) - .009])
        revolve(one, c, (0, 0, -1), [(.0155, 0), (.0145, .006), (.010, .007), (.009, .004), (0, .004)], CHROME, 3, 14 if lod == 0 else 7, ROUND)
        # joint of the wing's end piece
        seam = LineString(line3(B, [(.799, .890, -2.170), (.809, .84, -2.164), (.810, .76, -2.158), (.804, .68, -2.158), (.795, .60, -2.160), (.782, .52, -2.165)]))
        panel(m['body'], side, seam.buffer(.0016, cap_style='flat').intersection(W), q, hexa('#0a0b0c'), 0, lift=.0008, lip=False)
        # ---- under the bumper: reversing lamps and pipes
        s = 18 if lod == 0 else 9
        z = float(side.at(bk(.588, .400))[0][2])
        c = np.array([.588, .398, z - .030])
        revolve(m['body'], c, (0, 0, -1), [(.034, -.05), (.041, .012), (.0405, .018), (.036, .018)], CHROME, 3, s, ROUND)
        revolve(m['body'], c, (0, 0, -1), [(.037, .012), (.030, .017), (0, .019)], hexa('#dfe4e8'), 9, s, ROUND)
        revolve(m['reverse'], c, (0, 0, -1), [(.035, .0145), (.028, .0195), (0, .0215)], hexa('#f4f7ff'), 0, s, ROUND)
        for x in (.425, .505):
            revolve(m['body'], (x, .325, -2.245), (0, 0, -1), [(.029, -.30), (.029, .010), (.0275, .013), (.025, .011), (.024, -.06)], hexa('#b9bdc1'), 3, s, ROUND)
            revolve(m['body'], (x, .325, -2.245), (0, 0, -1), [(.0245, -.055), (0, -.055)], hexa('#0a0a0b'), 0, s, ROUND)
    path = [(0, .502, -2.332), (.30, .502, -2.324), (.55, .503, -2.302), (.67, .505, -2.274), (.750, .509, -2.230), (.800, .513, -2.170), (.822, .515, -2.105)]
    prof = [(-.050, -.066, 0), (-.026, -.064), (-.010, -.054), (-.002, -.036), (.0005, -.010), (0, .002, 0), (-.012, .017), (-.034, .043), (-.066, .072)]
    B.bumper(path, prof)
    if lod == 0:
        for x_ in (.525,):
            revolve(m['body'], np.array([x_, .528, -2.285]), norm(np.array([.10, .8, -1])), [(.013, 0), (.0115, .005), (.006, .0085), (0, .0095)], CHROME, 3, 12)
    INFO['plates'].append(plate(B, .385, -2.322, -1))
    if lod < 2:
        slab(one, (0, .385, -2.26), (.30, .05, .12), hexa('#121314'), 0)
    if lod == 0:
        for i, ch in enumerate('MUSTANG'):
            letters(B.car, 'body', side, ch, .351 - i * .117, .850, .019, side.back, wide=1.25 / XS, bold=.13, color=CHROME)
    return cut, lid
