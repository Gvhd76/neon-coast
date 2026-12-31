"""The blue Nissan (Zamyad Z24): cab, wings and nose; the load bed is a surface of its own.
Read off four photographs whose cameras refs/nissan.py finds; wheelbase and length as published (2.865 m, 4.69 m).
The empty truck stands a little nose down, and so do these numbers."""
import numpy as np
from net import surface, lid
from surface import Chart

BELT, C0, C1 = 9, 10, 17
# The profile of the cab's side: (half width, height at z = 0). The body rises by 2 cm a metre towards the tail.
SIDE = [(.735, .400), (.772, .425), (.795, .50), (.803, .612), (.797, .745), (.800, .895), (.807, 1.040), (.803, 1.080), (.796, 1.103), (.783, 1.122)]
RISE = .017


def side(z, x=0.0, back=None, top=None, **k):
    """A column of the side: x: added to the half width; back: places (height -> z) if the column is not upright."""
    out = []
    for i, (w, y) in enumerate(SIDE):
        y1 = k.get('y', {}).get(i, y - RISE * z)
        w1 = k.get('w', {}).get(i, w + x)
        out.append((w1, y1, z if back is None else back(y1, z)))
    return out


def corner(y, z):
    """The rear edge of the cab, a bow seen from the side."""
    return z + float(np.interp(y, [.40, .50, .62, .77, .90, 1.05, 1.122], [.055, .015, -.018, -.040, -.034, -.010, .002]))


def nose(x, d=0.0, top=None):
    c = [(x, .445, 2.185 - d), (x, .475, 2.212 - d), (x, .54, 2.230 - d), (x, .60, 2.238 - d), (x, .66, 2.242 - d), (x, .735, 2.248 - d), (x, .81, 2.254 - d), (x, .862, 2.259 - d), (x, .885, 2.262 - d), (x, .907, 2.264 - d)]
    return c


C = [
 nose(0, -.034), nose(.19, -.030), nose(.38, -.016), nose(.540, .006),
 [(.655, .450, 2.165), (.660, .478, 2.190), (.665, .54, 2.206), (.668, .60, 2.213), (.670, .66, 2.219), (.670, .745, 2.227), (.668, .84, 2.236), (.660, .925, 2.244), (.640, .974, 2.238), (.560, .938, 2.205)],
 [(.725, .462, 2.110), (.750, .490, 2.135), (.764, .545, 2.155), (.774, .61, 2.166), (.784, .69, 2.176), (.787, .785, 2.190), (.780, .880, 2.208), (.760, .958, 2.222), (.715, .980, 2.205), (.572, .961, 2.150)],
 [(.732, .470, 2.02), (.762, .497, 2.02), (.778, .55, 2.02), (.788, .625, 2.02), (.793, .73, 2.02), (.794, .83, 2.02), (.789, .93, 2.02), (.771, .990, 2.02), (.725, 1.004, 2.02), (.590, .982, 2.02)],
 [(.735, .43, 1.82), (.768, .46, 1.82), (.788, .525, 1.82), (.797, .615, 1.82), (.799, .735, 1.82), (.800, .85, 1.82), (.796, .965, 1.82), (.779, 1.017, 1.82), (.735, 1.028, 1.82), (.612, 1.006, 1.82)],
 [(.735, .38, 1.55), (.770, .405, 1.55), (.793, .48, 1.55), (.802, .588, 1.55), (.802, .72, 1.55), (.802, .865, 1.55), (.801, .995, 1.55), (.787, 1.040, 1.55), (.748, 1.050, 1.55), (.636, 1.040, 1.55)],
 [(.735, .377, 1.28), (.771, .402, 1.28), (.794, .478, 1.28), (.803, .590, 1.28), (.800, .723, 1.28), (.801, .873, 1.28), (.804, 1.012, 1.28), (.794, 1.058, 1.28), (.762, 1.071, 1.28), (.655, 1.073, 1.28)],
 side(1.06, y={7: 1.062, 8: 1.083, 9: 1.107}, w={8: .790, 9: .752}) + [(.738, 1.120, 1.078), (.724, 1.127, 1.066), (.712, 1.131, 1.062), (.692, 1.134, 1.066), (.46, 1.140, 1.095), (.23, 1.143, 1.110), (0, 1.144, 1.114)],
 side(.86) + [(.770, 1.185, .858), (.748, 1.278, .858), (.722, 1.343, .862), (.668, 1.383, .868), (.45, 1.391, .902), (.23, 1.395, .920), (0, 1.396, .925)],
 side(.62) + [(.757, 1.245, .615), (.722, 1.395, .612), (.691, 1.522, .615), (.638, 1.588, .665), (.43, 1.603, .705), (.215, 1.609, .722), (0, 1.611, .728)],
 side(.40) + [(.757, 1.248, .40), (.720, 1.405, .40), (.687, 1.545, .40), (.628, 1.611, .41), (.42, 1.637, .425), (.21, 1.646, .435), (0, 1.649, .438)],
 side(.18, back=lambda y, z: z + .4 * corner(y, 0)) + [(.757, 1.250, .18), (.719, 1.408, .18), (.686, 1.550, .18), (.627, 1.616, .18), (.42, 1.641, .18), (.21, 1.650, .18), (0, 1.652, .18)],
 side(.055, back=corner) + [(.755, 1.250, .055), (.718, 1.402, .058), (.684, 1.535, .066), (.626, 1.594, .068), (.42, 1.616, .066), (.21, 1.624, .064), (0, 1.626, .063)],
 side(.022, x=-.006, back=corner) + [(.742, 1.230, .020), (.708, 1.325, .020), (.678, 1.380, .012), (.622, 1.395, -.002), (.42, 1.400, -.010), (.21, 1.402, -.013), (0, 1.402, -.014)],
 side(-.006, x=-.034, back=corner) + [(.728, 1.128, -.014), (.700, 1.133, -.020), (.660, 1.136, -.024), (.600, 1.137, -.026), (.40, 1.138, -.030), (.20, 1.138, -.031), (0, 1.138, -.032)],
 [(.60, y, corner(y, -.014)) for _, y in SIDE], [(.30, y, corner(y, -.018)) for _, y in SIDE], [(0, y, corner(y, -.019)) for _, y in SIDE],
]


def charts():
    ch = surface(C, BELT, C0, C1)
    cu, cv = ch.cu, ch.cv
    P = ch.P
    b = BELT * cv
    top = P[:, b]
    n = 3 * cu
    front, fend = top[:n + 1], top[n:C0 * cu + 1]
    cowl = P[C0 * cu, b:][::-1]
    zs = np.r_[2.298, 2.296, 2.292, np.linspace(2.284, 1.114, 60)]
    mid = np.stack([0 * zs, np.interp(-zs, [-2.298, -2.264, -2.234, -2.209, -2.184, -2.13, -1.80, -1.50, -1.25, -1.114], [.907, .930, .9495, .9625, .9680, .9745, 1.0215, 1.066, 1.105, 1.144]), zs], 1)
    hood = lid(front, fend, cowl, mid, m=190, power=4)
    # Between the rear window's foot and the lower part of the rear wall.
    deck0, edge, rear = P[C1 * cu, b:][::-1], top[C1 * cu:18 * cu + 1], top[18 * cu:][::-1]
    mid = np.stack([np.zeros(6), np.linspace(1.138, 1.122, 6), np.linspace(-.032, -.030, 6)], 1)
    return ch, hood, lid(deck0, edge, rear, mid, m=8)


# The outer skin of the load bed: (half width, height at its front end, height at its tail), up to the rail along its top.
BED = [(.768, .462, .555), (.790, .470, .565), (.802, .505, .600), (.809, .624, .680), (.804, .70, .752), (.804, .84, .885), (.810, .906, .944), (.807, .955, .996), (.804, .996, 1.040), (.797, 1.008, 1.052), (.787, 1.012, 1.056), (.785, 1.030, 1.075), (.785, 1.082, 1.128)]
TAIL, POST, BACK, ROUND = -2.352, .664, -2.404, .040  # where the side ends, the post beside the tailgate, how it is rounded between them


def bed(plain=False):
    """Along the side and round the corner to the edge of the tailgate."""
    B = np.array(BED)
    if plain:  # (seen from afar: without the lower edge that turns in, which a coarse mesh smears up the side)
        B[:3, 0] = .799, .802, .806
    m = 150
    k = np.r_[0, np.cumsum(np.hypot(np.diff(B[:, 0]), np.diff(B[:, 1])))]
    from scipy.interpolate import PchipInterpolator
    X, Y0, Y1 = (PchipInterpolator(k, B[:, i])(np.linspace(0, k[-1], m)) for i in range(3))
    x0 = .803
    # The path seen from above, its middle on the widest line: (x, z), and which way it looks.
    a = np.linspace(0, np.pi / 2 - .10, 26)
    c = np.array([x0 - .008 - ROUND, BACK + ROUND])
    arc = c + ROUND * np.stack([np.cos(a), -np.sin(a)], 1)
    e = arc[-1] + np.linspace(0, 1, 16)[1:, None] * (np.array([POST, BACK - .006]) - arc[-1])
    zs = np.linspace(0, 1, 230)[:-1]
    first = np.stack([x0 - .008 * zs, -zs * -arc[0][1] * 1.0], 1)
    path = np.vstack([first, arc, e])
    d = np.gradient(path, axis=0)
    n = np.stack([-d[:, 1], d[:, 0]], 1) / np.hypot(*d.T)[:, None]
    n *= np.sign(n[0, 0])
    P = np.zeros((len(path), m, 3))
    for i, (x, z) in enumerate(path):
        t = min(1.0, z / arc[0][1])
        y = Y0 * (1 - t) + Y1 * t
        P[i, :, 0] = x + (X - x0) * n[i, 0]
        P[i, :, 1] = y
        z1 = z + (X - x0) * n[i, 1]
        z0 = np.array([corner(v, -.014) - .012 for v in y])  # (its front end follows the bow of the cab)
        P[i, :, 2] = z1 + z0 * max(0, 1 - t * 4)
    return Chart(P)
