"""Honda CG 125, the commuter's and courier's motorcycle of Tehran: after a photograph of one in a Tehran street and
one from the right (sources in VEHICLE_PROGRESS.md), measured through cameras fitted to its wheels."""
from bikekit import *

ZF, ZR, R = .64, -.62, .295
WHEELS = {'front': dict(z=ZF, r=R, w=.076), 'rear': dict(z=ZR, r=R, w=.088)}
RAKE = .46
HEAD = (.90, .31)
GOLD = hexa('#c8a24a')


def leg(y, off=0.0):
    """z of the fork's legs at a height."""
    return ZF - (y - R) * np.tan(RAKE) + off


def wheel(lod, k):
    B, o = Bike(lod), Mesh()
    w = WHEELS[k]['w']
    rim = .236 if k == 'front' else .226
    tyre(B, o, R, w, rim)
    rim_wire(B, o, rim, .024 if k == 'front' else .028)
    x = .036 if k == 'front' else .044
    spokes(B, o, rim - .024, .058, x)
    n = B.q(28, 14, 6)
    if lod == 2:
        cyl(o, (-x, 0, 0), (x, 0, 0), .06, ALU, 9, 6)
    elif k == 'front':  # drum on the right, a small flange on the left
        lathe(o, [(-.052, 0), (-.052, .052), (-.046, .066), (-.028, .068), (-.022, .062), (-.018, .03), (.026, .026), (.03, .056), (.040, .058), (.044, .03), (.05, .02), (.05, 0)], ALU, 9, n)
    else:
        lathe(o, [(-.056, 0), (-.056, .058), (-.05, .074), (-.03, .076), (-.022, .07), (-.016, .034), (.03, .034), (.036, .058), (.046, .06), (.05, .03), (.05, 0)], ALU, 9, n)
        sprocket(B, o, .062, .085)
    if lod == 0:
        for i in range(12):
            a = i / 12 * 2 * np.pi
            cyl(o, (-.0535, .06 * np.sin(a), .06 * np.cos(a)), (-.05, .06 * np.sin(a), .06 * np.cos(a)), .0045, DARK, 0, 6)
    return o


def tank(B):
    t = Mesh()
    G = loft(.302, -.192, [(.302, .815), (.26, .862), (.18, .886), (.08, .878), (-.04, .848), (-.14, .806), (-.192, .778)],
             [(.302, .735), (.262, .690), (.20, .667), (.1, .660), (0, .662), (-.192, .674)],
             [(.302, .062), (.26, .084), (.16, .113), (.04, .124), (-.08, .118), (-.192, .092)],
             n=B.q(34, 14, 5), k=B.q(40, 20, 8), nt=2.5, nb=[(.3, 2.6), (.1, 5), (-.19, 5)], at=[(.3, .45), (.1, .34), (-.19, .36)], r0=.03, r1=.012)
    sheet(t, G, PAINT, 1, closed=True, caps=True)
    if B.lod < 2:
        low = shape([(.268, .79), (.225, .80), (.16, .772), (.02, .768), (-.22, .752), (-.22, .64), (.2, .64), (.262, .69)], .01)
        grey = shape([(.262, .775), (.225, .785), (.15, .69), (.13, .655), (.2, .65), (.262, .69)], .006)
        pale = shape([(.115, .735), (.06, .752), (-.22, .738), (-.22, .694), (.03, .678), (.09, .70)], .012)
        for s in (1, -1):
            t = paint_on(t, low, paint(.34), 1, s)
            if B.lod == 0:
                t = paint_on(t, low.boundary.buffer(.0022), GOLD, 1, s)
                t = paint_on(t, stripe([(.262, .805), (.2, .845), (.1, .848), (-.05, .820), (-.17, .776)], .0036), GOLD, 1, s)
            t = paint_on(t, grey, hexa('#55585d'), 1, s)
            t = paint_on(t, pale, hexa('#aab1b4'), 1, s)
            if B.lod == 0:
                t = paint_on(t, words('CG125', .155, .806, .026, 1.25, .11, flip=s > 0), hexa('#d9dcde'), 3, s)
    B.body.merge(t)
    if B.lod < 2:
        revolve(B.body, (0, .879, .13), (0, 1, -.1), [(.034, 0), (.034, .008), (.029, .013), (0, .014)], CHROME, 3, B.q(20, 10))


def seat(B):
    t = Mesh()
    G = loft(-.17, -.815, [(-.17, .782), (-.24, .788), (-.36, .789), (-.46, .803), (-.54, .834), (-.62, .853), (-.74, .860), (-.815, .846)],
             [(-.17, .690), (-.4, .688), (-.815, .705)], [(-.17, .092), (-.26, .116), (-.45, .128), (-.68, .122), (-.815, .098)],
             n=B.q(34, 14, 6), k=B.q(36, 18, 8), nt=[(-.17, 3.4), (-.4, 4.2)], nb=6, at=.45, r0=.02, r1=.045)
    sheet(t, G, SEAT, 7, closed=True, caps=True)
    if B.lod == 0:
        for z in np.arange(-.225, -.75, -.042):
            t = paint_on(t, box(-.098, z - .0016, .098, z + .0016), hexa('#b9bab6'), 6, 1, 'y')
    B.body.merge(t)
    if B.lod < 2:
        for s in (1, -1):
            pipe(B.body, [(s * .098, .694, -.175), (s * .121, .693, -.28), (s * .131, .693, -.45), (s * .126, .698, -.66), (s * .108, .706, -.79)], .0055, CHROME, 3, B.q(6, 4), B.q(14, 6))


def engine(B):
    o = B.body
    c = CAST
    prism(o, shape([(.125, .395), (.13, .29), (.09, .232), (-.03, .212), (-.19, .235), (-.225, .32), (-.2, .41), (-.07, .438), (.08, .435)], .02), -.088, .088, c, 9, B.q(.01, .01, 0))
    # Barrel, head and rocker cover, leaning forwards.
    fins(B, o, (0, .425, .03), [(.135, .125)] * 6, .0175, .0052, c, tilt=.2)
    fins(B, o, (0, .531, .052), [(.158, .15)] * 5, .0165, .006, c, tilt=.2)
    t = Mesh()
    slab(t, (0, .02, 0), (.115, .036, .115), c, 9, .01)
    if B.lod == 0:
        for x in (-.045, .045):
            for z in (-.045, .045):
                cyl(t, (x, .036, z), (x, .046, z), .009, STEEL, 9, 6)
    place(o, t, (0, .613, .068), (.2, 0, 0))
    if B.lod < 2:
        cyl(o, (.079, .59, .063), (.09, .592, .063), .021, c, 9, B.q(16, 8))
        cyl(o, (-.085, .50, .062), (-.105, .505, .085), .0085, hexa('#d9d9d2'), 0, B.q(8, 5))  # spark plug
        pipe(o, [(-.104, .505, .084), (-.11, .55, .12), (-.06, .64, .14), (0, .68, .16)], .0045, BLACK, 0, B.q(6, 3), B.q(12, 4))
        # Carburettor and its hose to the air box.
        cyl(o, (-.01, .535, .0), (-.01, .54, -.085), .023, ALU, 9, B.q(14, 7))
        cyl(o, (-.01, .50, -.045), (-.01, .585, -.045), .026, ALU, 9, B.q(14, 7), .004)
        cyl(o, (-.01, .54, -.08), (-.01, .55, -.18), .03, DARK, 0, B.q(14, 7))
    # Left: flywheel cover and the front of the chain case.
    n = B.q(32, 14, 7)
    prism(o, Point(-.012, .312).buffer(.079, quad_segs=B.q(8, 4, 2)).union(shape([(-.02, .385), (-.21, .392), (-.21, .238), (-.03, .235)], .02)), .085, .112, ALU, 9, B.q(.006, .006, 0))
    cyl(o, (.11, .312, -.012), (.126, .312, -.012), .062, ALU, 9, n, .006)
    prism(o, Point(ZR, R).buffer(.112, quad_segs=B.q(8, 4, 2)).union(Polygon([(-.205, .393), (-.60, .407), (-.60, .184), (-.205, .245)])), .078, .106, ALU, 9, B.q(.007, .006, 0))
    # Right: clutch cover.
    prism(o, Point(-.045, .335).buffer(.088, quad_segs=B.q(9, 4, 2)).union(shape([(.09, .37), (.1, .28), (.0, .235), (-.16, .245), (-.16, .37)], .02)), -.085, -.118, ALU, 9, B.q(.008, .007, 0))
    cyl(o, (-.116, .335, -.045), (-.127, .335, -.045), .062, ALU, 9, n, .005)
    if B.lod == 0:
        for a in np.arange(9) / 9 * 2 * np.pi:
            bolt(B, o, (-.117, .325 + .079 * np.sin(a), -.045 + .079 * np.cos(a)), (-1, 0, 0), .0055)
            if a < 5.5:
                bolt(B, o, (.112, .312 + .072 * np.sin(a + .4), -.012 + .072 * np.cos(a + .4)), (1, 0, 0), .0045)
        for z, y in ((-.27, .375), (-.42, .38), (-.62, .39), (-.3, .25), (-.45, .22)):
            bolt(B, o, (.106, y, z), (1, 0, 0), .006)


def frame(B):
    o = B.body
    s6, s8 = B.q(8, 5, 3), B.q(10, 6, 3)
    pipe(o, [(0, .87, .305), (0, .66, .262), (0, .42, .2), (0, .245, .125)], .017, FRAME, 1, s8, B.q(10, 4, 3))
    cyl(o, (0, .80, .345), (0, .95, .285), .026, FRAME, 1, s8)
    if B.lod < 2:
        pipe(o, [(0, .245, .125), (0, .222, .06), (0, .215, -.06)], .014, FRAME, 1, s6, 5)
    for s in (1, -1):
        pipe(o, [(s * .03, .80, .28), (s * .07, .69, .1), (s * .095, .672, -.2), (s * .098, .678, -.55), (s * .09, .70, -.84)], .0125, FRAME, 1, s6, B.q(14, 6, 3))
        pipe(o, [(s * .085, .672, -.17), (s * .088, .45, -.215), (s * .08, .27, -.2)], .0135, FRAME, 1, s6, B.q(8, 3, 2))
        if B.lod < 2:
            pipe(o, [(s * .085, .42, -.22), (s * .1, .56, -.42), (s * .105, .67, -.57)], .010, FRAME, 1, s6, B.q(8, 4))
        # Swinging arm and shock absorbers.
        pipe(o, [(s * .09, .30, -.205), (s * .118, .298, -.3), (s * .12, R, ZR - .035)], .0135, FRAME, 1, s6, B.q(8, 4, 3))
        a, b = np.array([s * .136, .672, -.572]), np.array([s * .136, .322, -.632])
        d = b - a
        cyl(o, a, a + d * .16, .021, CHROME, 3, B.q(14, 7, 4))
        cyl(o, a + d * .15, b, .0135, CHROME, 3, B.q(10, 5, 3))
        spring(B, o, a + d * .16, a + d * .66, .0205, .0036, 11, BLACK)
        cyl(o, a + d * .66, a + d * .70, .023, CHROME, 3, B.q(14, 7, 4))
        if B.lod < 2:
            cyl(o, a - [0, 0, 0] + [s * -.03, 0, 0], a + [s * .014, 0, 0], .012, CHROME, 3, B.q(10, 6))
            cyl(o, (s * .10, R, ZR), (s * .14, R, ZR), .014, CHROME, 3, 6)
        # Side cover, in the paint, with its badge and slots.
        t = Mesh()
        prism(t, shape([(-.158, .652), (-.445, .656), (-.405, .59), (-.335, .515), (-.30, .492), (-.185, .488), (-.165, .52)], .016), s * .07, s * .104, PAINT, 1, B.q(.011, .009, 0), back=False)
        if B.lod == 0:
            t = paint_on(t, shape([(-.265, .635), (-.375, .638), (-.36, .603), (-.262, .602)], .006), hexa('#17181a'), 1, s)
            t = paint_on(t, words('CG125', -.316, .619, .018, 1.2, .1, flip=s > 0), hexa('#d8c27a'), 3, s)
            for y in np.arange(.545, .64, .0125):
                t = paint_on(t, shape([(-.185, y), (-.245, y), (-.245, y + .006), (-.185, y + .006)]), hexa('#08080a'), 0, s)
        B.body.merge(t)
        # Grab rail round the back of the seat.
        pipe(o, [(s * .126, .690, -.53), (s * .124, .688, -.70), (s * .118, .69, -.835), (s * .11, .735, -.885), (s * .1, .845, -.925), (s * .07, .862, -.935), (0, .864, -.936)], .0085, CHROME, 3, s6, B.q(8, 3, 1), corner=.035)
        if B.lod < 2:
            pipe(o, [(s * .122, .69, -.745), (s * .112, .80, -.80), (s * .1, .855, -.86), (s * .09, .861, -.93)], .0075, CHROME, 3, s6, B.q(5, 2), corner=.03)
    if B.lod == 0:
        for x in (-.05, 0, .05):
            pipe(o, [(x, .862, -.935), (x, .865, -.80)], .006, CHROME, 3, 6)
        pipe(o, [(-.095, .862, -.81), (.095, .862, -.81)], .006, CHROME, 3, 6)
    slab(o, (0, .575, -.27), (.125, .155, .2), hexa('#131416'), 0, .01)
    pipe(o, [(-.09, .30, -.205), (.09, .30, -.205)], .02, FRAME, 1, s6)


def rear(B):
    o = B.body
    fender(o, R, ZR, .352, -1.75, .62, .062, .022, .0016, hexa('#16171a'), 1, B.q(22, 10, 5), B.q(9, 5, 3))
    # Tail: black tongue behind the wheel, the plate on it, lamp above.
    G = np.array([[(x * w, y, z - abs(x) ** 2 * .012) for x in np.linspace(1, -1, B.q(7, 5, 3))] for y, z, w in ((.735, -.842, .06), (.67, -.885, .068), (.58, -.93, .066), (.49, -.972, .055), (.435, -1.0, .045))])
    thick(o, G, -.004, PLASTIC, 0)
    plate_seat(B, o, .585, -.945, .43)
    prism(o, shape([(-.86, .80), (-.905, .795), (-.93, .775), (-.925, .72), (-.87, .715)], .008), -.062, .062, CHROME, 3, B.q(.006, .005, 0))
    G = loft(-.90, -.952, [(-.9, .806), (-.93, .800), (-.952, .782)], [(-.9, .715), (-.952, .724)], [(-.9, .066), (-.952, .058)], n=B.q(8, 4, 3), k=B.q(24, 12, 6), nt=6, nb=6, r1=.012)
    sheet(o, G, RED, 2, closed=True, caps=True)
    if B.lod < 2:
        sheet(B.brake, np.array([G[i] * [1.01, 1, 1] + [0, 0, -.0012] for i in range(len(G))]), hexa('#ff1a1a'), 8, closed=True, caps=True)
    blinker(B, (.158, .648, -.80), (.09, .672, -.795), (.027, .025, .036), front=False)


def exhaust(B):
    o = B.body
    s = B.q(12, 7, 4)
    pipe(o, [(-.015, .585, .135), (-.03, .575, .185), (-.066, .48, .238), (-.098, .345, .215), (-.116, .25, .12), (-.122, .222, 0), (-.128, .222, -.17)], .0185, CHROME, 3, s, B.q(26, 10, 5))
    if B.lod < 2:
        cyl(o, (-.013, .586, .125), (-.022, .582, .152), .028, ALU, 9, B.q(12, 6))
    turned(o, (-.128, .221, -.15), (-.158, .345, -.985), [(0, .02), (.06, .024), (.45, .040), (.8, .0505), (.95, .052), (1, .045)], CHROME, 3, B.q(24, 10, 5))
    if B.lod < 2:
        cyl(o, (-.1583, .3455, -.988), (-.1579, .3448, -.982), .031, BLACK, 0, B.q(16, 8))
        slab(o, (-.125, .27, -.40), (.008, .06, .03), FRAME, 1, .002)


def feet(B):
    o = B.body
    if B.lod == 2:
        return
    x, y, z = .2, .31, .02
    pipe(o, [(-x + .06, y - .035, z), (-.09, .222, z), (.09, .222, z), (x - .06, y - .035, z)], .0085, FRAME, 1, B.q(8, 4), 4, corner=.03)
    for s in (1, -1):
        cyl(o, (s * (x - .065), y - .03, z), (s * (x + .055), y - .024, z), .0165, RUBBER, 4, B.q(12, 6), .003)
        cyl(o, (s * .13, .372, -.44), (s * .235, .375, -.45), .0145, RUBBER, 4, B.q(12, 6), .003)
        pipe(o, [(s * .118, .30, -.36), (s * .13, .372, -.44)], .008, FRAME, 1, B.q(6, 4))
    # Gear pedal on the left, brake pedal and kick starter on the right.
    pipe(o, [(.115, .262, -.09), (.15, .258, -.04), (.155, .27, .10), (.19, .273, .125)], .0055, CHROME, 3, B.q(7, 4), B.q(10, 4))
    cyl(o, (.165, .273, .122), (.2, .274, .128), .0085, RUBBER, 4, B.q(8, 5))
    pipe(o, [(-.13, .245, -.04), (-.165, .245, .02), (-.17, .272, .12), (-.2, .275, .13)], .006, CHROME, 3, B.q(7, 4), B.q(10, 4))
    slab(o, (-.185, .28, .13), (.05, .006, .026), CHROME, 3, .002)
    pipe(o, [(-.118, .345, -.165), (-.142, .35, -.165), (-.148, .42, -.158), (-.152, .52, -.128)], .0075, CHROME, 3, B.q(8, 4), B.q(10, 4))
    cyl(o, (-.148, .521, -.13), (-.215, .523, -.122), .008, CHROME, 3, B.q(8, 5))
    # Side stand.
    pipe(B.stand, [(.09, .235, -.12), (.15, .13, -.155), (.205, .018, -.19)], .009, FRAME, 1, B.q(8, 5), 6)
    slab(B.stand, (.212, .01, -.19), (.05, .008, .035), FRAME, 1, .002)


def front(B):
    o = B.fork
    s = B.q(16, 8, 4)
    top = .935
    for sd in (1, -1):
        x = sd * .088
        P = lambda y, d=0: (x, y, leg(y, d))
        turned(o, P(.262), P(.545), [(0, .016), (.06, .021), (.9, .0225), (.93, .0255), (1, .0255)], ALU, 9, s)
        cyl(o, P(.54), P(top), .0155, CHROME, 3, s)
        if B.lod < 2:
            cyl(o, P(.543), P(.567), .0235, BLACK, 4, s, .004)
            cyl(o, P(top - .003), P(top + .008), .0135, CHROME, 3, 6)
            slab(o, (sd * .085, .43, leg(.43, .034)), (.012, .05, .03), ALU, 9, .003, (-RAKE, 0, 0))
        cyl(o, (sd * .058, R, ZF), (sd * .118, R, ZF), .0085, STEEL, 9, B.q(8, 6, 4))
        # Stays of the mudguard.
        if B.lod < 2:
            for a in (-1.28, .58):
                r = .349
                pipe(o, [(sd * .084, .425, leg(.425, .03)), (sd * .056, R + (r - .012) * np.cos(a), ZF + (r - .012) * np.sin(a))], .0036, CHROME, 3, B.q(6, 3))
    for y, h in ((.725, .03), (.918, .022)):
        z = leg(y)
        prism(o, shape([(-.115, z - .022), (.115, z - .022), (.115, z + .02), (.05, z - .002), (.03, HEAD[1] - (y - HEAD[0]) * np.tan(RAKE) - .035), (-.03, HEAD[1] - (y - HEAD[0]) * np.tan(RAKE) - .035), (-.05, z - .002), (-.115, z + .02)], .012), y - h / 2, y + h / 2, FRAME, 1, B.q(.003, 0, 0), 'y')
    fender(o, R, ZF, [(-1.62, .349), (0, .352), (.92, .349)], -1.62, .92, .052, [(-1.6, .012), (0, .02), (.9, .016)], .0014, CHROME, 3, B.q(30, 14, 7), B.q(11, 5, 3), CHROME, .22, .16)
    # Rectangular headlamp in a black bowl with a bright frame.
    y, z = .845, .468
    K = dict(nt=5.5, nb=5.5, k=B.q(40, 20, 8), n=B.q(8, 4, 3))
    G = loft(z, z - .115, [(z, y + .068), (z - .05, y + .063), (z - .115, y + .03)], [(z, y - .068), (z - .05, y - .063), (z - .115, y - .03)], [(z, .088), (z - .05, .082), (z - .115, .04)], **K)
    sheet(o, G, hexa('#121316'), 1, closed=True, caps=True, ends=(1,))
    A = ring(.088, .068, .068, 5.5, 5.5, K['k'])
    lay = [(.985, -.012), (1.035, -.008), (1.035, .008), (.985, .013), (.93, .006)] if B.lod < 2 else [(1.03, -.01), (1.03, .01)]
    sheet(o, np.array([np.stack([A[:, 0] * w, y + A[:, 1] * w, np.full(len(A), z + d)], 1) for w, d in lay]), CHROME, 3, closed=True)
    if B.lod < 2:
        bowl_ = [(.94, .004), (.9, -.006), (.75, -.026), (.45, -.042), (.1, -.046)]
        sheet(B.lens, np.array([np.stack([A[:, 0] * w, y + A[:, 1] * w, np.full(len(A), z + d)], 1) for w, d in bowl_]), LAMP, 9, closed=True, caps=False, inward=True)
        revolve(B.lens, (0, y, z - .046), (0, 0, 1), [(.018, 0), (.016, .02), (0, .026)], BULB, 8, B.q(10, 6))
        sheet(B.forkglass, np.array([np.stack([A[:, 0] * w, y + A[:, 1] * w, np.full(len(A), z + d)], 1) for w, d in ((.95, .006), (.75, .014), (.4, .019), (.02, .02))]), LAMP, 10, closed=True)
    else:
        sheet(B.lens, np.array([np.stack([A[:, 0] * w, y + A[:, 1] * w, np.full(len(A), z + d)], 1) for w, d in ((.95, .006), (.05, .016))]), LAMP, 10, closed=True)
    for sd in (1, -1):
        slab(o, (sd * .094, .845, .415), (.006, .03, .10), CHROME, 3, .002)
    blinker(B, (.158, .795, .43), (.09, .80, .40), (.027, .027, .036), part='fork')
    # Instruments: one black housing, two dials.
    d = np.array([0, .80, -.60])
    t = Mesh()
    slab(t, (0, 0, 0), (.205, .05, .10), PLASTIC, 0, B.q(.012, .01, 0))
    place(o, t, (0, .975, .392), (-.62, 0, 0))
    for sd in (1, -1):
        clock(B, o, np.array([sd * .052, .975, .392]) + d * .029, d, .044, .02)
    # Handlebar with grips, levers, switches, cables and mirrors.
    H = [(.385, 1.028, .232), (.245, 1.048, .283), (.15, 1.03, .322), (.082, .952, .33), (0, .948, .33)]
    H = H + [(-a, b, c) for a, b, c in H[-2::-1]]
    pipe(o, H, .011, CHROME, 3, B.q(10, 6, 4), B.q(6, 3, 1), corner=.045)
    f = norm(np.array([[-.33, 0, .94]]))[0]
    for sd in (1, -1):
        m = np.array([sd, 1, 1.0])
        a, b = np.array(H[0]) * m, np.array(H[1]) * m
        grip(B, o, a, a + (b - a) * .84)
        if B.lod == 2:
            continue
        p = a + (b - a) * .97
        cyl(o, p - (b - a) * .1, p + (b - a) * .16, .02, BLACK, 0, B.q(12, 6), .003)
        lever(B, o, sd, a + (b - a) * .18, p, f * m)
        if B.lod == 0:
            pipe(o, [p + f * m * .035, p + f * m * .07 + [-sd * .06, 0, 0], (sd * .09, .96, .43), (sd * .05, .80, .39)], .0035, BLACK, 0, 5, 16)
        mirror(B, o, sd, (.222, 1.05, .292), [(.238, 1.10, .285)], (.312, 1.205, .235), (.056, .05, .013), 2.4, PLASTIC, (0, .12), .005, True)
    if B.lod == 0:
        pipe(o, [(-.06, R + .02, ZF - .02), (-.12, .42, .56), (-.115, .62, .47), (-.1, .80, .37), (-.09, .95, .40)], .0035, BLACK, 0, 5, 20)
        pipe(o, [(.05, R + .01, ZF - .02), (.11, .40, .57), (.105, .62, .48), (.06, .82, .40)], .0035, BLACK, 0, 5, 18)


PIECES = (tank, seat, engine, frame, rear, exhaust, feet, front)
