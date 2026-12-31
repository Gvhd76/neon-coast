"""Honda XR 250 Tornado, the trail bike: after a black one from its right side and a yellow one from the front
(sources in VEHICLE_PROGRESS.md), measured through a camera fitted to its wheels.
xr250-police: the same one as a patrol of the game: white and green, a screen, crash bars, a case with lamps on it."""
from bikekit import *

ZF, ZR, RF, RR = .727, -.70, .348, .325
WHEELS = {'front': dict(z=ZF, r=RF, w=.092), 'rear': dict(z=ZR, r=RR, w=.120)}
RAKE = .43
HEAD = (1.0, .378)
SILVER = hexa('#c4c7ca')
WHITE = hexa('#f1f3f4')
GREY = hexa('#9aa1a8')
GREEN = hexa('#0f6b3c')
VARIANT = ''  # police (set by export_bike.py from the name)


def script(s, z, y, h, sd):
    """A Persian word on the side sd, its middle at (z, y)."""
    from lettering import word
    from shapely.affinity import scale, translate
    return translate(scale(word(s, h), -sd, 1, origin=(0, 0)), z, y)


def leg(y, off=0.0):
    return ZF - .055 - (y - RF) * np.tan(RAKE) + off


def wheel(lod, k):
    B, o = Bike(lod), Mesh()
    w, R = WHEELS[k]['w'], WHEELS[k]['r']
    rim = .272 if k == 'front' else .236
    tyre(B, o, R, w, rim, 'knob')
    rim_wire(B, o, rim, .027 if k == 'front' else .034, hexa('#d0d3d6'), 9)
    x = .034
    spokes(B, o, rim - .024, .036 if k == 'front' else .062, x, 36, .0019)
    n = B.q(26, 12, 6)
    if lod == 2:
        cyl(o, (-x, 0, 0), (x, 0, 0), .05, SILVER, 9, 6)
    elif k == 'front':
        lathe(o, [(-.046, 0), (-.046, .034), (-.036, .042), (-.030, .042), (-.026, .024), (.026, .024), (.030, .040), (.036, .040), (.044, .024), (.044, 0)], SILVER, 9, n)
        disc(B, o, -.056, .092, .128, 14, rows=2, carrier=(.045, SILVER))
    else:
        lathe(o, [(-.058, 0), (-.058, .052), (-.05, .078), (-.034, .080), (-.028, .066), (-.02, .034), (.02, .034), (.028, .062), (.038, .062), (.046, .03), (.046, 0)], SILVER, 9, n)
        sprocket(B, o, .058, .098)
    return o


def tank(B):
    o = B.body
    f = B.q(1, 1, 0)
    G = loft(.27, -.05, [(.27, .965), (.2, 1.0), (.1, 1.012), (.02, .985), (-.05, .93)], [(.27, .80), (.1, .76), (-.05, .76)], [(.27, .055), (.2, .085), (.08, .098), (-.05, .088)],
             n=B.q(20, 9, 4), k=B.q(28, 14, 8), nt=2.6, nb=4, r0=.03)
    sheet(o, G, PAINT, 1, closed=True, caps=True)
    if B.lod < 2:
        revolve(o, (0, 1.008, .10), (0, 1, .02), [(.036, 0), (.036, .008), (.03, .014), (0, .015)], BLACK, 0, B.q(20, 10))
    # Shrouds: over the tank's sides and far out in front of them.
    line = [(-.185, .757), (-.10, .812), (-.02, .885), (.022, .962), (.07, .992), (.125, .997), (.20, .980), (.33, .918), (.482, .846), (.455, .815), (.40, .772), (.345, .738),
            (.312, .665), (.286, .618), (.245, .608), (.226, .640), (.205, .702), (.13, .738), (-.05, .742)]
    H = field([(-.185, .757, .100), (-.1, .80, .108), (0, .90, .112), (.022, .962, .094), (.1, .995, .088), (.2, .98, .104), (.1, .87, .142), (.2, .88, .162), (.3, .87, .178), (.48, .846, .192),
               (.40, .775, .180), (.3, .75, .162), (.27, .62, .148), (.21, .70, .140), (.05, .76, .124), (.33, .918, .152)], 1e-5)
    silver = Polygon([(.0, .897), (.14, .893), (.185, .932), (.215, .972), (.33, .912), (.476, .846), (.452, .818), (.33, .826), (.20, .842), (.13, .862)]).buffer(-.002)
    for s in (1, -1):
        t = Mesh()
        skin(t, line, H, PAINT, 1, (.024, .055, .14), .009, .03, s)
        if B.lod < 2 or VARIANT:
            t = paint_on(t, silver, GREEN if VARIANT else GREY, 1, s)
        if B.lod == 0:
            t = paint_on(t, script('پلیس', .275, .872, .046, s), WHITE, 1, s) if VARIANT else paint_on(t, words('XR250', .295, .868, .030, 1.4, .11, flip=s > 0, slant=.25), hexa('#b01218'), 1, s)
            t = paint_on(t, stripe([(.205, .78), (.30, .795), (.42, .80)], .0035, False), hexa('#50555b'), 1, s)
            t = paint_on(t, stripe([(.16, .77), (.25, .785), (.36, .79)], .0025, False), hexa('#50555b'), 1, s)
        o.merge(t)
        if B.lod == 0:
            bolt(B, o, (s * .149, .685, .258), (s, 0, 0), .008)


def rear(B):
    o = B.body
    # Tail between and behind the side cowls.
    G = loft(-.70, -1.055, [(-.7, .918), (-.8, .930), (-.95, .948), (-1.055, .952)], [(-.7, .862), (-.85, .868), (-1.0, .888), (-1.055, .915)], [(-.7, .108), (-.85, .098), (-1.0, .064), (-1.055, .044)],
             n=B.q(16, 8, 3), k=B.q(24, 12, 6), nt=4, nb=3, r1=.012)
    t = Mesh()
    sheet(t, G, PAINT, 1, closed=True, caps=True)
    if B.lod < 2:
        lamp = Polygon([(-.985, .90), (-1.0, .925), (-1.044, .947), (-1.09, .947), (-1.09, .86), (-.97, .86)])
        for s in (1, -1):
            t = paint_on(t, lamp, RED, 2, s, most=-.5)
    o.merge(t)
    if B.lod < 2:
        G = loft(-1.03, -1.0605, .944, .912, [(-1.03, .050), (-1.0605, .040)], n=B.q(6, 3), k=B.q(20, 10), nt=5, nb=5, r1=.008)
        sheet(B.brake, G, hexa('#ff1a1a'), 8, closed=True, caps=True)
    # Side cowls.
    line = [(-.90, .925), (-.78, .922), (-.60, .845), (-.36, .752), (-.402, .728), (-.388, .665), (-.368, .602), (-.44, .592), (-.53, .588), (-.565, .625), (-.62, .685), (-.70, .752), (-.77, .825), (-.85, .872)]
    H = field([(-.9, .925, .090), (-.78, .92, .106), (-.6, .845, .130), (-.36, .75, .128), (-.37, .60, .124), (-.53, .59, .128), (-.62, .685, .140), (-.55, .75, .146), (-.77, .83, .130), (-.7, .85, .134), (-.85, .872, .102)], 1e-5)
    for s in (1, -1):
        t = Mesh()
        skin(t, line, H, PAINT, 1, (.024, .055, .14), .008, .025, s)
        if VARIANT:
            t = paint_on(t, Polygon([(-.88, .915), (-.80, .915), (-.62, .845), (-.42, .765), (-.40, .725), (-.60, .775), (-.74, .845)]), GREEN, 1, s)
        elif B.lod == 0:
            t = paint_on(t, stripe([(-.735, .848), (-.62, .80), (-.50, .748), (-.43, .708)], .004, False), GREY, 1, s)
            t = paint_on(t, stripe([(-.70, .80), (-.60, .762), (-.51, .725)], .003, False), GREY, 1, s)
        o.merge(t)
        # Matt panel between the cowl and the tank.
        t = Mesh()
        skin(t, [(-.398, .728), (-.36, .744), (-.17, .744), (-.085, .722), (-.12, .660), (-.172, .562), (-.30, .565), (-.362, .60), (-.384, .665)], field([(-.4, .73, .124), (-.17, .745, .112), (-.085, .72, .104), (-.17, .56, .108), (-.36, .6, .120), (-.27, .65, .126)], 1e-5), PLASTIC, 0, (.03, .07, .16), .006, .02, s)
        o.merge(t)
    # Under the tail: inner mudguard, plate and signals.
    P = way([(.845, -.70), (.875, -.86), (.880, -.965), (.80, -1.02), (.655, -1.095)], B.q(18, 9, 5))
    n = len(P)
    shell(o, arched(P, np.linspace(.085, .062, n), np.linspace(.03, .004, n), B.q(7, 5, 3)), .003, PLASTIC, 0)
    fender(o, RR, ZR, .385, -.12, 1.05, .070, .03, .003, PLASTIC, 0, B.q(12, 6, 3), B.q(7, 5, 3))
    plate_seat(B, o, .745, -1.057, .44)
    blinker(B, (.150, .868, -.965), (.055, .872, -.950), (.028, .022, .034), front=False)


def seat(B):
    t = Mesh()
    G = loft(.055, -.795, [(.055, 1.0), (0, .968), (-.08, .918), (-.18, .886), (-.28, .882), (-.42, .898), (-.6, .922), (-.74, .940), (-.795, .938)],
             [(.055, .955), (0, .90), (-.08, .815), (-.17, .758), (-.33, .752), (-.5, .812), (-.795, .902)], [(.055, .052), (-.05, .080), (-.2, .112), (-.36, .134), (-.6, .130), (-.795, .100)],
             n=B.q(36, 15, 7), k=B.q(34, 16, 8), nt=3.4, nb=8, at=.35, r0=.01, r1=.03)
    sheet(t, G, SEAT, 7, closed=True, caps=True)
    if B.lod == 0:
        for s in (1, -1):
            t = paint_on(t, words('HONDA', -.44, .846, .034, 1.25, .13, flip=s > 0), hexa('#d9dbdc'), 7, s)
            t = paint_on(t, stripe([(.03, .972), (-.06, .895), (-.16, .855), (-.3, .850), (-.5, .876), (-.78, .925)], .002), hexa('#050506'), 0, s)
    B.body.merge(t)


def engine(B):
    o = B.body
    c = hexa('#a4a19b')
    prism(o, shape([(.165, .46), (.175, .36), (.12, .315), (-.02, .30), (-.15, .325), (-.19, .40), (-.165, .49), (-.05, .52), (.12, .515)], .02), -.082, .082, c, 9, B.q(.01, .01, 0))
    fins(B, o, (0, .505, .095), [(.135, .15)] * 7, .017, .0055, c, tilt=.12)
    t = Mesh()
    slab(t, (0, .045, 0), (.145, .088, .165), c, 9, B.q(.012, .01, 0))
    if B.lod == 0:
        for s in (1, -1):
            for z in (-.045, .04):
                cyl(t, (s * .07, .058, z), (s * .078, .058, z), .019, c, 9, 16, .003)
            slab(t, (s * .068, .025, 0), (.014, .012, .15), c, 9, .003)
            for z in (-.062, .062):
                cyl(t, (s * .045, .088, z), (s * .045, .094, z), .007, STEEL, 9, 6)
    place(o, t, (0, .625, .108), (.12, 0, 0))
    q = B.q(8, 4, 2)
    for s, y, z, r in ((-1, .402, -.03, .078), (1, .392, -.02, .072)):
        prism(o, Point(z, y).buffer(r + .012, quad_segs=q).union(shape([(.13, .45), (.145, .37), (.0, .315), (-.15, .34), (-.15, .47)], .02)), s * .078, s * .102, c, 9, B.q(.008, .007, 0))
        cyl(o, (s * .10, y, z), (s * .114, y, z), r, c, 9, B.q(32, 14, 6), .006)
        if B.lod < 2:
            cyl(o, (s * .10, .415, .10), (s * .109, .415, .10), .030, c, 9, B.q(18, 8), .003)
        if B.lod == 0:
            for a in np.arange(8) / 8 * 2 * np.pi:
                bolt(B, o, (s * .101, y + (r + .006) * np.sin(a), z + (r + .006) * np.cos(a)), (s, 0, 0), .005)
    if B.lod < 2:
        cyl(o, (-.0, .66, .02), (0, .665, -.10), .026, IRON, 9, B.q(14, 7))
        cyl(o, (.0, .60, -.03), (0, .70, -.03), .028, ALU, 9, B.q(14, 7), .004)
        pipe(o, [(-.07, .66, .115), (-.11, .69, .12), (-.09, .76, .13), (0, .80, .13)], .0045, BLACK, 0, B.q(6, 3), B.q(12, 5))
    slab(o, (0, .66, -.24), (.15, .19, .22), hexa('#131416'), 0, B.q(.01, .01, 0))


def frame(B):
    o = B.body
    s8, s6 = B.q(10, 6, 3), B.q(8, 5, 3)
    cyl(o, (0, .88, .432), (0, 1.03, .362), .030, SILVER, 9, s8)
    pipe(o, [(0, .90, .41), (0, .70, .315), (0, .52, .225), (0, .44, .205)], .020, SILVER, 9, s8, B.q(10, 4, 3))
    for s in (1, -1):
        pipe(o, [(0, .455, .21), (s * .07, .385, .185), (s * .085, .31, .125), (s * .085, .268, .02), (s * .085, .262, -.125), (s * .088, .31, -.195), (s * .095, .37, -.205)], .0135, SILVER, 9, s6, B.q(16, 7, 5))
        pipe(o, [(s * .03, .93, .36), (s * .07, .82, .02), (s * .095, .71, -.082), (s * .098, .54, -.142), (s * .095, .37, -.205)], .016, SILVER, 9, s6, B.q(16, 7, 4))
        pipe(o, [(s * .095, .365, -.215), (s * .100, .47, -.29), (s * .105, .60, -.385), (s * .098, .75, -.48), (s * .09, .86, -.70)], .0115, SILVER, 9, s6, B.q(14, 5, 3))
        prism(o, shape([(-.165, .43), (-.165, .30), (-.245, .29), (-.262, .36), (-.225, .44)], .015), s * .082, s * .098, SILVER, 9, B.q(.004, 0, 0))
        if B.lod == 0:
            bolt(B, o, (s * .098, .362, -.225), (s, 0, 0), .013, .008)
        # Swinging arm of box section.
        prism(o, shape([(-.225, .385), (-.225, .338), (-.60, .292), (-.775, .290), (-.785, .346), (-.61, .350), (-.34, .392)], .006), s * .082, s * .112, SILVER, 9, B.q(.006, .005, 0))
        if B.lod < 2:
            cyl(o, (s * .10, RR, ZR), (s * .127, RR, ZR), .015, STEEL, 9, 6)
            slab(o, (s * .113, RR - .004, ZR - .01), (.004, .03, .06), STEEL, 9, .001)
        # Foot rests.
        slab(o, (s * .150, .322, -.085), (.105, .016, .042), IRON, 9, B.q(.004, 0, 0))
        if B.lod == 0:
            for i in range(5):
                for z in (-.102, -.068):
                    slab(o, (s * (.108 + i * .02), .333, z), (.004, .008, .008), IRON, 9, 0)
        if B.lod < 2:
            slab(o, (s * .165, .425, -.47), (.085, .014, .028), DARK, 4, .003)
            pipe(o, [(s * .10, .50, -.31), (s * .115, .46, -.40), (s * .125, .425, -.47)], .009, SILVER, 9, B.q(6, 4), 5)
    slab(o, (0, .352, -.30), (.165, .05, .05), SILVER, 9, B.q(.006, 0, 0))
    # The one spring behind the engine.
    a, b = np.array([0, .60, -.30]), np.array([0, .345, -.235])
    if B.lod < 2:
        cyl(o, a, b, .017, STEEL, 9, B.q(10, 5))
        spring(B, o, a, b, .031, .0055, 6, hexa('#d6a21a'))
    chain(B, o, .062, (ZR, RR), .098, (-.17, .395), .032)
    slab(o, (.062, .45, -.46), (.028, .012, .34), PLASTIC, 0, B.q(.003, 0, 0), (-.02, 0, 0))
    # Pedals, stand, engine guard.
    if B.lod < 2:
        pipe(o, [(-.105, .315, -.05), (-.125, .315, -.02), (-.125, .335, .08), (-.150, .34, .095)], .006, SILVER, 9, B.q(7, 4), B.q(10, 4))
        slab(o, (-.142, .345, .095), (.045, .008, .026), SILVER, 9, .002)
        pipe(o, [(.115, .37, -.06), (.135, .365, -.03), (.137, .36, .05), (.165, .36, .07)], .0055, SILVER, 9, B.q(7, 4), B.q(10, 4))
    pipe(B.stand, [(.09, .30, -.20), (.15, .17, -.23), (.215, .018, -.27)], .010, BLACK, 1, B.q(8, 5), 6)
    slab(B.stand, (.222, .010, -.27), (.05, .008, .035), BLACK, 1, .002)


def exhaust(B):
    o = B.body
    s = B.q(12, 7, 4)
    pipe(o, [(-.02, .655, .19), (-.03, .625, .255), (-.055, .50, .290), (-.095, .405, .262), (-.122, .43, .19), (-.130, .515, .10), (-.128, .535, -.05), (-.115, .53, -.22), (-.100, .58, -.40), (-.110, .665, -.55)], .0175, IRON, 9, s, B.q(40, 16, 8))
    if B.lod < 2:  # its shield
        t = Mesh()
        skin(t, shape([(.125, .562), (.10, .505), (-.08, .515), (-.16, .505), (-.16, .56), (-.02, .572)], .012), lambda u: np.full(len(u), .152), hexa('#232427'), 0, (.04, .08, 1), .008, .014, -1)
        if B.lod == 0:
            for z, y in ((-.115, .536), (-.04, .546), (.045, .543)):
                t = paint_on(t, shape([(z - .022, y - .012), (z + .018, y - .012), (z + .024, y + .010), (z - .012, y + .012)], .004), hexa('#050506'), 0, -1)
        o.merge(t)
    a, b = (-.122, .660, -.545), (-.150, .795, -.955)
    turned(o, a, b, [(0, .024), (.05, .040), (.18, .051), (.80, .054), (.805, .054, hexa('#c6c9cc'), 9), (.96, .045, hexa('#c6c9cc'), 9), (1, .034, hexa('#c6c9cc'), 9)], hexa('#1c1d20'), 0, B.q(24, 10, 5))
    if B.lod < 2:
        d = norm(np.array([np.subtract(b, a)]))[0]
        cyl(o, np.array(b) - d * .002, np.array(b) + d * .002, .021, BLACK, 0, B.q(16, 8))


def front(B):
    o = B.fork
    s = B.q(16, 8, 4)
    for sd in (1, -1):
        x = sd * .096
        P = lambda y: (x, y, leg(y))
        turned(o, P(.218), P(.545), [(0, .018), (.05, .0245), (.93, .026), (.94, .030), (1, .030)], SILVER, 9, s)
        if B.lod == 0:  # gaiter
            p = []
            for i in range(11):
                p += [((i + .1) / 11, .0265), ((i + .5) / 11, .0335), ((i + .9) / 11, .0265)]
            turned(o, P(.545), P(.80), p, BLACK, 4, 14)
        else:
            cyl(o, P(.545), P(.80), .031, BLACK, 4, s)
        cyl(o, P(.795), P(1.045), .0215, SILVER, 9, s)
        slab(o, (sd * .098, RF, ZF - .018), (.036, .05, .085), SILVER, 9, B.q(.008, .006, 0))
        cyl(o, (sd * .07, RF, ZF), (sd * .122, RF, ZF), .012, STEEL, 9, B.q(8, 6, 4))
    for y in (.835, 1.018):
        z = leg(y)
        h = HEAD[1] - (y - HEAD[0]) * np.tan(RAKE)
        prism(o, shape([(-.125, z - .03), (.125, z - .03), (.125, z + .028), (.04, h - .032), (-.04, h - .032), (-.125, z + .028)], .015), y - .014, y + .014, hexa('#2a2b2e'), 9, B.q(.004, 0, 0), 'y')
    if B.lod < 2:  # calliper, hose
        slab(o, (-.078, .43, .655), (.05, .085, .05), IRON, 9, .008, (.35, 0, 0))
        pipe(o, [(-.078, .47, .65), (-.13, .52, .58), (-.135, .66, .50), (-.13, .82, .46), (-.12, 1.0, .43), (-.2, 1.12, .30)], .004, BLACK, 0, B.q(5, 3), B.q(24, 10))
    # High mudguard.
    m = B.q(30, 13, 7)
    P = way([(.880, .375), (.916, .475), (.905, .60), (.855, .745), (.775, .880), (.682, .985)], m)
    t_ = np.linspace(0, 1, m)
    half = curve([(0, .050), (.2, .078), (.55, .094), (.85, .080), (.96, .058), (1, .038)])(t_)
    crown = curve([(0, .03), (.3, .050), (.6, .046), (1, .012)])(t_)
    G = arched(P, half, crown, B.q(13, 7, 3), 2.0)
    shell(o, G, .003, PAINT, 1, DARK)
    # The mask with the lamp in it: seen from the front, standing out in the middle.
    line = [(0, 1.212), (.075, 1.206), (.118, 1.176), (.124, 1.10), (.112, 1.035), (.092, .985), (.060, .938), (.028, .925), (0, .925)]
    line = line + [(-x, y) for x, y in line[-2:0:-1]]
    H = field([(0, 1.21, .372), (0, 1.12, .435), (0, 1.04, .497), (0, .98, .494), (0, .925, .455)] + [(q * x, y, z) for q in (1, -1) for x, y, z in ((.06, 1.21, .352), (.118, 1.176, .296), (.124, 1.10, .318), (.112, 1.035, .356), (.092, .985, .385), (.06, .938, .43), (.06, 1.05, .455), (.06, 1.12, .402))], 1e-5)
    hole = [(0, 1.034), (.040, 1.046), (.072, 1.052), (.080, 1.020), (.066, .975), (.034, .944), (0, .938)]
    hole = shape(hole + [(-x, y) for x, y in hole[-2:0:-1]], .008)
    whole = Polygon(line)
    skin(o, whole.difference(hole) if B.lod < 2 else whole, H, PAINT, 1, (.018, .045, .09), .007, .03, 1, 'z')
    ring_ = lambda k, d: (lambda q: np.concatenate([q, (H(q) - d)[:, None]], 1))(np.array(hole.centroid.coords)[0] + (np.array(hole.exterior.segmentize(.012 if B.lod == 0 else .03).coords)[:-1] - np.array(hole.centroid.coords)[0]) * k)
    if B.lod < 2:
        sheet(o, np.array([ring_(1.02, .002), ring_(1.0, .012), ring_(.93, .016)]), hexa('#0c0c0e'), 0, closed=True, N=np.tile([0, .1, 1.0], (3, len(ring_(1, 0)), 1)))
        sheet(B.lens, np.array([ring_(.95, .014), ring_(.85, .028), ring_(.6, .052), ring_(.3, .066), ring_(.04, .07)]), LAMP, 9, closed=True, inward=True)
        revolve(B.lens, (0, .992, .435), (0, 0, 1), [(.019, 0), (.017, .022), (0, .028)], BULB, 8, B.q(10, 6))
        sheet(B.forkglass, np.array([ring_(.98, .006), ring_(.7, .004), ring_(.35, .002), ring_(.03, .001)]), LAMP, 10, closed=True)
    else:
        q = ring_(.9, -.004)
        sheet(B.lens, np.array([q, q.mean(0) + (q - q.mean(0)) * .03]), LAMP, 10, closed=True)
    blinker(B, (.178, 1.075, .345), (.105, 1.055, .355), (.030, .024, .034), part='fork')
    slab(o, (0, 1.075, .315), (.14, .085, .05), PLASTIC, 0, B.q(.01, .008, 0), (-.5, 0, 0))
    d = norm(np.array([[0, .82, -.57]]))[0]
    if B.lod < 2:
        clock(B, o, np.array([0, 1.118, .292]) + d * .012, d, .042, .03)
    # Handlebar with its brace.
    H_ = [(.405, 1.108, .135), (.255, 1.142, .205), (.175, 1.135, .245), (.085, 1.055, .325), (0, 1.052, .328)]
    H_ = H_ + [(-a, b, c) for a, b, c in H_[-2::-1]]
    pipe(o, H_, .011, hexa('#1c1d20'), 1, B.q(10, 6, 4), B.q(6, 3, 1), corner=.045)
    if B.lod < 2:
        pipe(o, [(.152, 1.118, .264), (-.152, 1.118, .264)], .0065, hexa('#1c1d20'), 1, B.q(8, 4))
    f = norm(np.array([[-.40, 0, .915]]))[0]
    for sd in (1, -1):
        q = np.array([sd, 1, 1.0])
        a, b = np.array(H_[0]) * q, np.array(H_[1]) * q
        grip(B, o, a, a + (b - a) * .78)
        p = a + (b - a) * .92
        cyl(o, p - (b - a) * .1, p + (b - a) * .16, .02, BLACK, 0, B.q(12, 6, 4), .003)
        if B.lod == 2:
            continue
        lever(B, o, sd, a + (b - a) * .16, p, f * q)
        if B.lod == 0:
            pipe(o, [p + f * q * .035, p + f * q * .08 + [-sd * .05, .01, 0], (sd * .09, 1.10, .42), (sd * .05, .92, .40)], .0035, BLACK, 0, 5, 16)
        mirror(B, o, sd, (.238, 1.145, .215), [(.262, 1.20, .215)], (.335, 1.318, .185), (.056, .050, .013), 2.1, PLASTIC, (0, .12), .0055)


def patrol(B):
    """What the police bike has over the plain one."""
    if not VARIANT:
        return
    o = B.body
    # The case on the tail, on its rack.
    y0, y1, z = 1.005, 1.245, -.875
    t = Mesh()
    slab(t, (0, (y0 + y1) / 2, z), (.37, y1 - y0, .30), PAINT, 1, B.q(.028, .02, 0))
    t = paint_on(t, box(-1.1, 1.045, -.6, 1.155), GREEN, 1, 0)
    for s in (1, -1):
        t = paint_on(t, box(-.3, 1.045, .3, 1.155), GREEN, 1, s, 'z', most=.5)
    if B.lod < 2:
        t = paint_on(t, box(-1.1, 1.185, -.6, 1.190), hexa('#17181a'), 0, 0)
        if B.lod == 0:
            for s in (1, -1):
                t = paint_on(t, script('پلیس', z, 1.10, .085, s), WHITE, 1, s, most=.8)
            t = paint_on(t, script('پلیس', 0, 1.10, .085, 1), WHITE, 1, -1, 'z', most=.8)
    o.merge(t)
    if B.lod == 0:
        slab(o, (0, 1.188, z - .153), (.05, .032, .010), STEEL, 9, .003)
    slab(o, (0, .992, z), (.20, .014, .26), IRON, 9, B.q(.004, 0, 0))
    for s in (1, -1):
        pipe(o, [(s * .09, .985, -.76), (s * .10, .95, -.80), (s * .105, .87, -.78)], .009, IRON, 9, B.q(8, 5, 3), B.q(7, 4, 2))
        pipe(o, [(s * .09, .985, -.99), (s * .085, .95, -.97), (s * .085, .89, -.93)], .009, IRON, 9, B.q(8, 5, 3), B.q(7, 4, 2))
    # Red and blue on top of it, a bright middle.
    slab(o, (0, y1 + .010, z), (.27, .022, .10), hexa('#17181a'), 0, B.q(.005, 0, 0))
    slab(o, (0, y1 + .042, z), (.050, .044, .080), hexa('#d5d9de'), 3, B.q(.010, .006, 0))
    for s, k, c in ((1, 'barred', '#ff1a2a'), (-1, 'barblue', '#1a4dff')):
        dome = B.body if B.lod == 2 else getattr(B, k)
        slab(dome, (s * .082, y1 + .044, z), (.102, .050, .090), hexa(c), 2, B.q(.016, .012, 0))
    # Bars round the engine.
    for s in (1, -1):
        pipe(o, [(s * .03, .71, .325), (s * .15, .70, .33), (s * .225, .60, .30), (s * .225, .45, .24), (s * .15, .345, .18), (s * .085, .30, .125)], .0125, hexa('#1b1c1e'), 1, B.q(10, 6, 3), B.q(18, 8, 5), corner=.05)
    if B.lod == 2:
        return
    # A clear screen over the mask, turning with the bars.
    rows = []
    for y, w, z0 in ((1.165, .118, .385), (1.24, .165, .352), (1.33, .185, .315), (1.41, .165, .283), (1.455, .115, .266)):
        x = np.linspace(-1, 1, B.q(19, 9, 5))
        rows.append(np.stack([x * w, np.full(len(x), y) - .012 * x ** 2, z0 - .055 * x ** 2], 1))
    sheet(B.forkglass, np.array(rows), hexa('#1b242c'), 5)
    if B.lod == 0:
        for s in (1, -1):
            pipe(B.fork, [(s * .09, 1.20, .345), (s * .10, 1.17, .30), (s * .11, 1.10, .29)], .005, IRON, 9, 6, 7)


PIECES = (tank, seat, rear, engine, frame, exhaust, front, patrol)
