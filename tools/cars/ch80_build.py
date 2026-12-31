"""Honda CH 80 (Elite), the scooter with folded panels: after a pink one from its right side, a grey one from the
front and a white one from behind (sources in VEHICLE_PROGRESS.md)."""
from bikekit import *

ZF, ZR, R = .5855, -.5855, .212
WHEELS = {'front': dict(z=ZF, r=R, w=.088), 'rear': dict(z=ZR, r=R, w=.092)}
RAKE = .36
HEAD = (.86, .345)
DULL, INNER, STRIP = hexa('#17181a'), hexa('#2c2e32'), hexa('#1b1c1f')


def wheel(lod, k):
    B, o = Bike(lod), Mesh()
    w = WHEELS[k]['w']
    rim = .136
    tyre(B, o, R, w, rim, 'scooter')
    silver = hexa('#c9ccd0')
    n = B.q(36, 20, 9)
    if lod == 2:
        lathe(o, [(-.028, rim), (-.012, .001), (.012, .001), (.028, rim)], silver, 9, n)
        return o
    lathe(o, [(-.031, rim - .004), (-.033, rim + .001), (-.028, rim + .002), (-.022, rim - .012), (-.012, rim - .02), (-.012, rim - .034)], silver, 9, n)
    lathe(o, [(.012, rim - .034), (.012, rim - .02), (.022, rim - .012), (.028, rim + .002), (.033, rim + .001), (.031, rim - .004)], silver, 9, n)
    ring_ = Point(0, 0).buffer(rim - .03, quad_segs=n // 4).difference(Point(0, 0).buffer(.03, quad_segs=4))
    H = []
    for i in range(8):
        a = i / 8 * 2 * np.pi
        t = np.linspace(-.24, .24, 5)
        H.append(LineString([(.083 * np.sin(a + x), .083 * np.cos(a + x)) for x in t]).buffer(.0125, quad_segs=B.q(4, 1)))
    prism(o, ring_.difference(unary_union(H)), -.012, .012, silver, 9, B.q(.003, 0))
    lathe(o, [(-.036, 0), (-.036, .024), (-.03, .034), (-.012, .056), (.012, .056), (.03, .034), (.036, .024), (.036, 0)] if k == 'front' else [(-.045, 0), (-.045, .05), (-.012, .058), (.012, .056), (.03, .04), (.04, .02), (.04, 0)], silver, 9, B.q(24, 10))
    if lod == 0:
        cyl(o, (-.044, 0, 0), (.044, 0, 0), .010, STEEL, 9, 6)
    return o


# Rear body: from the seat down to the black strip, z of a section and its corners (half).
TAIL = [
    (-.225, [(0, .565), (.098, .555), (.135, .44), (.163, .318)]),
    (-.34, [(0, .60), (.108, .585), (.152, .47), (.176, .342)]),
    (-.50, [(0, .628), (.108, .615), (.156, .50), (.181, .372)]),
    (-.66, [(0, .652), (.098, .64), (.150, .525), (.177, .402)]),
    (-.755, [(0, .652), (.086, .64), (.134, .53), (.162, .42)]),
    (-.835, [(0, .588), (.072, .574), (.110, .502), (.138, .435)]),
    (-.90, [(0, .498), (.058, .488), (.090, .468), (.108, .444)]),
    (-.925, [(0, .452), (.05, .4515), (.078, .4505), (.092, .449)])]


def body(B):
    t = Mesh()
    folded(t, [[(x, y, z) for x, y in p] for z, p in TAIL], PAINT, 1, .007, fine=B.q(3, 1, 0), look=(0, 1, 0))
    if B.lod < 2:
        amber = Polygon([(-.755, .455), (-.86, .50), (-.95, .47), (-.95, .43), (-.80, .428), (-.755, .418)])
        for s in (1, -1):
            t = paint_on(t, amber, AMBER, 2, s, most=.1)
        # The black panel between the lamps, and its vents.
        t = paint_on(t, shape([(-.058, .43), (.058, .43), (.062, .53), (.066, .625), (-.066, .625), (-.062, .53)], .004), DULL, 0, -1, 'z', .1)
        if B.lod == 0:
            for y in np.arange(.555, .615, .012):
                t = paint_on(t, box(-.05, y, .05, y + .005), hexa('#050506'), 0, -1, 'z', .1)
            # The vents before the lamps on each side.
            for s in (1, -1):
                for i in range(5):
                    z = -.735 + i * .013
                    t = paint_on(t, Polygon([(z, .425), (z + .006, .425), (z + .002, .462 - i * .005), (z - .004, .462 - i * .005)]), hexa('#101012'), 0, s)
    B.body.merge(t)
    if B.lod < 2:  # the reflector between the lamps
        slab(B.body, (0, .47, -.916), (.045, .022, .02), RED, 2, .003, (.6, 0, 0))
    # The black strip round the tail, and the painted skirt under it.
    way_ = [(.168, .300, -.19), (.182, .345, -.36), (.187, .380, -.55), (.180, .408, -.72), (.150, .428, -.855), (.095, .438, -.94), (0, .440, -.957)]
    way_ = way_ + [(-x, y, z) for x, y, z in way_[-2::-1]]
    P = smoothed(way_, B.q(40, 18, 9))
    swept(B.body, P, [(-.02, .021), (.004, .019), (.009, .012), (.009, -.010), (.004, -.018), (-.02, -.020)] if B.lod < 2 else [(-.02, .02), (.008, .0), (-.02, -.02)], STRIP, 0)
    swept(B.body, P * [.97, 1, .985], [(-.004, -.016), (-.004, -.075), (-.012, -.088), (-.02, -.088)] if B.lod < 2 else [(-.004, -.016), (-.012, -.088)], PAINT, 1)
    if B.lod == 0:
        swept(B.body, P, [(.0092, .004), (.0102, .002), (.0092, 0)], hexa('#8a8d92'), 9)
    # Under it, dark.
    z = np.array([-.20, -.4, -.6, -.78, -.88])
    sheet(B.body, np.array([[(x * .155, y, q) for x in (1, .3, -.3, -1)] for q, y in zip(z, (.25, .29, .325, .35, .365))]), DULL, 0, N=np.tile([0, -1.0, 0], (5, 4, 1)))


def smoothed(P, n):
    P = np.asarray(P, float)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    return PchipInterpolator(d, P, axis=0)(np.linspace(0, d[-1], n))


def middle(B):
    o = B.body
    # The dark panel under the front of the seat: folded, from its middle to where the painted tail begins.
    rows = [[(0, .205, .045), (.095, .205, .040), (.152, .205, -.020), (.158, .205, -.190)],
            [(0, .300, .022), (.090, .300, .017), (.152, .300, -.045), (.170, .300, -.205)],
            [(0, .450, -.020), (.084, .450, -.026), (.142, .450, -.090), (.158, .450, -.290)],
            [(0, .590, -.050), (.078, .590, -.056), (.124, .590, -.120), (.126, .590, -.345)],
            [(0, .650, -.055), (.074, .650, -.060), (.112, .650, -.125), (.112, .650, -.360)]]
    t = Mesh()
    folded(t, rows, INNER, 0, .012, fine=B.q(3, 1, 0), look=(0, 0, 1))
    if B.lod == 0:
        for y in np.arange(.36, .52, .016):
            t = paint_on(t, box(-.045, y, .045, y + .005), hexa('#121315'), 0, 1, 'z')
    o.merge(t)
    for s in (1, -1):
        # The painted sill along the floor.
        prism(o, shape([(-.262, .312), (-.215, .235), (-.13, .162), (.30, .162), (.585, .330), (.545, .362), (.30, .222), (-.10, .222), (-.175, .275), (-.20, .33)], .008), s * .09, s * .172, PAINT, 1, B.q(.012, .010, 0))
    slab(o, (0, .2095, .09), (.30, .034, .46), DULL, 4, B.q(.006, 0, 0))
    if B.lod == 0:
        for z in np.arange(-.05, .29, .022):
            for x in (-.085, 0, .085):
                slab(o, (x, .2278, z), (.066, .004, .012), hexa('#1f2022'), 4, .001)
    slab(o, (0, .172, .05), (.17, .03, .5), DULL, 0, B.q(.006, 0, 0))


SHIELD = [  # middle, edge of the flat front, edge, where the dark inside begins, its corner, its middle
    [(0, .868, .328), (.068, .867, .326), (.108, .858, .300), (.106, .842, .278), (.070, .838, .272), (0, .836, .270)],
    [(0, .800, .404), (.084, .799, .402), (.130, .782, .368), (.129, .766, .335), (.085, .742, .300), (0, .735, .302)],
    [(0, .650, .562), (.113, .648, .560), (.165, .620, .508), (.165, .596, .460), (.115, .560, .345), (0, .55, .350)],
    [(0, .528, .700), (.130, .526, .698), (.186, .480, .636), (.186, .440, .570), (.130, .380, .385), (0, .36, .388)],
    [(0, .482, .762), (.136, .480, .758), (.192, .432, .690), (.190, .360, .600), (.135, .222, .372), (0, .222, .372)]]


def shield(B):
    o = B.body
    f = B.q(4, 1, 0)
    t = Mesh()
    folded(t, [r[:4] for r in SHIELD], PAINT, 1, .009, fine=f, look=(0, .5, 1))
    if B.lod < 2:  # black bar with the name at its top
        t = paint_on(t, shape([(-.055, .823), (.055, .823), (.057, .843), (-.057, .843)], .003), hexa('#0c0d0f'), 1, 1, 'z')
        if B.lod == 0:
            t = paint_on(t, words('ELITE', 0, .833, .009, 1.6, .1), hexa('#c9cdd2'), 3, 1, 'z')
            # The seam of the lid in the front.
            t = paint_on(t, shape([(-.078, .806), (.078, .806), (.118, .53), (-.118, .53)], .012).boundary.buffer(.0011), hexa('#08080a'), 0, 1, 'z')
    o.merge(t)
    folded(o, [r[3:][::-1] for r in SHIELD], INNER, 0, .012, fine=f, look=(0, .2, -1))
    # Its closed top round the steering column.
    top = [SHIELD[0][i] for i in range(6)]
    P = np.array(top + [(-x, y, z) for x, y, z in top[-2:0:-1]])
    c = P.mean(0)
    k = len(P)
    m = np.arange(k)
    o.add(np.concatenate([P, c[None]]), np.tile([0, 1.0, 0], (k + 1, 1)), np.stack([m, (m + 1) % k, np.full(k, k)], 1), INNER, 0)
    # The nose: a black bumper round the front with a grille over it and signals at its ends.
    half = [(.190, .372, .555), (.203, .385, .62), (.206, .402, .72), (.186, .420, .815), (.120, .428, .856), (0, .430, .872)]
    N = smoothed(half + [(-x, y, z) for x, y, z in half[-2::-1]], B.q(44, 20, 9))
    t = Mesh()
    swept(t, N, [(-.05, .040), (-.018, .036), (0, .026), (.004, .012), (.004, -.026), (-.004, -.040), (-.05, -.044)] if B.lod < 2 else [(-.05, .04), (.003, .0), (-.05, -.034)], STRIP, 0)
    if B.lod < 2:
        for s in (1, -1):
            t = paint_on(t, Polygon([(.585, .362), (.69, .382), (.69, .414), (.585, .396)]), AMBER, 2, s)
            slab(B.blink, (.2075, .3885, .638), (.004, .03, .09), AMBER, 8, 0, (-.19, 0, 0)) if s > 0 else None
    o.merge(t)
    G = np.array([[(x * w, y, z - abs(x) ** 3 * .05) for x in np.linspace(1, -1, B.q(13, 7, 3))] for y, z, w in ((.485, .758, .135), (.462, .815, .150), (.455, .85, .152))])
    t = Mesh()
    sheet(t, G, hexa('#0f1012'), 0)
    if B.lod == 0:
        for z in np.arange(.768, .83, .012):
            t = paint_on(t, box(-.10, z, .10, z + .005), hexa('#34363a'), 0, 1, 'y')
    o.merge(t)
    # Round the wheel: a dark well, and the painted apron from the bumper down to the floor.
    fender(o, R, ZF, .236, -.95, .92, .092, .010, .004, DULL, 0, B.q(18, 8, 5), 3, DULL)


def seat(B):
    t = Mesh()
    G = loft(-.018, -.745, [(-.018, .722), (-.08, .762), (-.2, .771), (-.32, .770), (-.46, .797), (-.60, .823), (-.69, .815), (-.745, .775)],
             [(-.018, .650), (-.12, .615), (-.30, .590), (-.45, .610), (-.6, .635), (-.745, .665)],
             [(-.018, .080), (-.08, .112), (-.25, .138), (-.5, .140), (-.65, .124), (-.745, .088)],
             n=B.q(34, 14, 6), k=B.q(36, 18, 8), nt=2.9, nb=6, at=.38, r0=.035, r1=.05)
    sheet(t, G, SEAT, 7, closed=True, caps=True)
    if B.lod == 0:
        for z in np.arange(-.20, -.70, -.052):
            t = paint_on(t, box(-.125, z - .0012, .125, z + .0012), hexa('#060607'), 0, 1, 'y', .05)
        for s in (1, -1):
            t = paint_on(t, stripe([(-.05, .690), (-.2, .688), (-.4, .70), (-.6, .727), (-.72, .735)], .0022), hexa('#050506'), 0, s)
    B.body.merge(t)
    o = B.body
    # Rack, and the tail lamp under it.
    for s in (1, -1):
        pipe(o, [(s * .10, .672, -.63), (s * .104, .70, -.755), (s * .092, .765, -.80), (s * .07, .775, -.815), (0, .776, -.817)], .008, BLACK, 1, B.q(8, 5, 3), B.q(5, 2, 1), corner=.03)
        pipe(o, [(s * .10, .695, -.735), (s * .088, .705, -.86), (s * .078, .712, -.955), (0, .714, -.965)], .006, BLACK, 1, B.q(7, 4, 3), B.q(5, 2, 1), corner=.03)
        if B.lod < 2:
            pipe(o, [(s * .035, .776, -.817), (s * .034, .722, -.85), (s * .034, .713, -.97)], .0045, BLACK, 1, B.q(6, 4), B.q(4, 2), corner=.02)
    slab(o, (0, .672, -.79), (.10, .04, .06), DULL, 0, B.q(.005, 0, 0))
    G = loft(-.812, -.862, .694, .650, [(-.812, .064), (-.862, .058)], n=B.q(7, 4, 3), k=B.q(24, 12, 6), nt=7, nb=7, r1=.010)
    sheet(o, G, RED, 2, closed=True, caps=True)
    if B.lod < 2:
        sheet(B.brake, G * [1.012, 1, 1] + [0, 0, -.0012], hexa('#ff1a1a'), 8, closed=True, caps=True)


def under(B):
    o = B.body
    # Engine and drive in one piece with the rear wheel, on the left; the silencer on the right.
    prism(o, shape([(-.24, .315), (-.30, .345), (-.50, .325), (-.66, .268), (-.675, .20), (-.62, .152), (-.50, .155), (-.32, .185), (-.235, .22)], .025), .062, .118, CAST, 9, B.q(.012, .01, 0))
    if B.lod < 2:
        cyl(o, (.112, .258, -.33), (.126, .258, -.33), .045, CAST, 9, B.q(20, 10), .004)
        cyl(o, (.112, .212, ZR), (.128, .212, ZR), .034, CAST, 9, B.q(20, 10), .004)
        pipe(o, [(-.05, .24, -.24), (-.09, .20, -.30), (-.10, .205, -.42)], .013, IRON, 9, B.q(8, 5), 6)
        for s in (1, -1):
            a, b = np.array([s * .10, .46, -.50]), np.array([s * .125 if s > 0 else -.075, .24, -.60])
            cyl(o, a, b, .015, IRON, 9, B.q(10, 5))
            spring(B, o, a, b, .0215, .0036, 9, BLACK)
    if B.lod == 0:
        for i in range(7):
            bolt(B, o, (.118, .258 + .056 * np.sin(i * .9), -.33 + .056 * np.cos(i * .9)), (1, 0, 0), .005)
    slab(o, (0, .285, -.29), (.13, .12, .15), IRON, 9, B.q(.02, 0, 0))
    turned(o, (-.105, .205, -.38), (-.108, .235, -.74), [(0, .034), (.05, .044), (.93, .046), (1, .036)], hexa('#232427'), 9, B.q(20, 9, 5))
    if B.lod < 2:
        cyl(o, (-.108, .243, -.735), (-.108, .246, -.762), .011, STEEL, 9, B.q(10, 5))
    # Flap and plate.
    G = np.array([[(x * w, y, z) for x in (1, .33, -.33, -1)] for y, z, w in ((.43, -.905, .085), (.33, -.935, .085), (.235, -.955, .078))])
    thick(o, G, -.004, DULL, 0)
    plate_seat(B, o, .352, -.940, .24)
    pipe(B.stand, [(.10, .19, -.16), (.15, .10, -.18), (.19, .018, -.205)], .009, BLACK, 1, B.q(8, 5), 5)
    slab(B.stand, (.197, .010, -.205), (.045, .008, .032), BLACK, 1, .002)


def front(B):
    o = B.fork
    s = B.q(14, 7, 4)
    # Column, and the link and cover on each side of the wheel.
    cyl(o, (0, .82, .355), (0, .98, .315), .046, DULL, 0, s)
    pipe(o, [(0, .50, .478), (0, .455, .495)], .022, BLACK, 1, s)
    for sd in (1, -1):
        pipe(o, [(0, .455, .495), (sd * .062, .45, .497), (sd * .070, .40, .502), (sd * .070, .225, .492)], .013, BLACK, 1, B.q(10, 5, 3), B.q(5, 2, 1), corner=.03)
        t = Mesh()
        prism(t, shape([(.455, .262), (.56, .278), (.632, .240), (.64, .192), (.60, .168), (.47, .188)], .014), sd * .058, sd * .088, DULL, 0, B.q(.006, .005, 0))
        if B.lod == 0:
            for i in range(4):
                t = paint_on(t, stripe([(.475, .205 + i * .015), (.60, .198 + i * .015)], .004, False), hexa('#060607'), 0, sd)
        o.merge(t)
    # The cowl round the bars: painted, with the lamp in its face.
    z0, z1 = .455, .262
    K = dict(n=B.q(16, 8, 4), k=B.q(40, 20, 8), nt=[(z1, 5), (z0, 6)], nb=[(z1, 5), (z0, 6)], bend=lambda z, y: np.clip(.955 - y, -.09, .09) * .55 * np.clip((z - .30) / .12, 0, 1))
    G = loft(z0, z1, [(z0, 1.012), (.41, 1.036), (.33, 1.06), (z1, 1.062)], [(z0, .898), (.40, .876), (.32, .868), (z1, .885)], [(z0, .100), (.40, .122), (.32, .128), (z1, .118)], **K)
    t = Mesh()
    sheet(t, G, PAINT, 1, closed=True)
    if B.lod < 2:  # its back half is black
        for a in (1, -1):
            t = paint_on(t, Polygon([(.24, .84), (.24, 1.09), (.335, 1.09), (.30, .95), (.325, .84)]), DULL, 0, a, most=-2)
    o.merge(t)
    face_ = G[0]
    c = face_.mean(0)
    f = lambda k, d: c + (face_ - c) * k + np.array([0, .3, 1.0]) * d
    if B.lod < 2:
        sheet(o, np.array([f(1.0, 0), f(.955, .004), f(.93, -.004)]), DULL, 0, closed=True)
        sheet(B.lens, np.array([f(.94, -.003), f(.88, -.012), f(.66, -.032), f(.3, -.045), f(.02, -.047)]), LAMP, 9, closed=True, inward=True)
        revolve(B.lens, c + np.array([0, -.014, -.045]), (0, .2, 1), [(.017, 0), (.015, .018), (0, .023)], BULB, 8, B.q(10, 6))
        sheet(B.forkglass, np.array([f(.95, .001), f(.8, .010), f(.45, .016), f(.02, .017)]), LAMP, 10, closed=True)
    else:
        sheet(B.lens, np.array([f(.97, 0), f(.02, .01)]), LAMP, 10, closed=True)
    # Dark little screen over it, and the instruments behind.
    W = np.array([[(x * w, y - abs(x) ** 2.5 * .012, z - abs(x) ** 2 * .02) for x in np.linspace(1, -1, B.q(11, 7, 3))] for y, z, w in ((1.046, .405, .100), (1.085, .365, .094), (1.122, .318, .080), (1.128, .308, .074))])
    thick(o, W, .003, hexa('#0b0c0e'), 2)
    # The back of the cowl: the instrument panel.
    t = Mesh()
    slab(t, (0, 0, 0), (.225, .024, .115), DULL, 0, B.q(.008, .007, 0))
    place(o, t, (0, 1.018, .258), (-1.0, 0, 0))
    e = G[-1]
    m = np.arange(len(e))
    o.add(np.concatenate([e, e.mean(0)[None]]), np.tile([0, 0, -1.0], (len(e) + 1, 1)), np.stack([m, (m + 1) % len(e), np.full(len(e), len(e))], 1), DULL, 0)
    d = norm(np.array([[0, np.cos(1.0), -np.sin(1.0)]]))[0]
    if B.lod < 2:
        for x, r in ((0, .036), (.068, .022), (-.068, .022)):
            clock(B, o, np.array([x, 1.018, .258]) + d * .0135, d, r, .006)
    H = [(.375, .982, .165), (.24, 1.0, .225), (.13, .985, .285), (0, .975, .30)]
    H = H + [(-a, b, c) for a, b, c in H[-2::-1]]
    pipe(o, H, .012, BLACK, 1, B.q(10, 6, 4), B.q(5, 3, 1), corner=.04)
    fw = norm(np.array([[-.36, 0, .93]]))[0]
    for sd in (1, -1):
        m = np.array([sd, 1, 1.0])
        a, b = np.array(H[0]) * m, np.array(H[1]) * m
        grip(B, o, a, a + (b - a) * .88, .0165)
        p = a + (b - a) * 1.02
        cyl(o, p - (b - a) * .1, p + (b - a) * .22, .022, DULL, 0, B.q(12, 6, 4), .003)
        if B.lod < 2:
            lever(B, o, sd, a + (b - a) * .16, p, fw * m, BLACK)
        if B.lod == 0:
            slab(o, p + (b - a) * .06 + [0, .012, -.018], (.014, .008, .012), hexa('#c2571a'), 0, .002)
        mirror(B, o, sd, (.150, 1.02, .285), [(.185, 1.09, .285)], (.262, 1.205, .262), (.066, .046, .014), 4.2, DULL, (0, .12), .0065)


PIECES = (body, middle, shield, seat, under, front)
