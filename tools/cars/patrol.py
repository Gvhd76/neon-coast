"""Nissan Patrol of the 160 series, long body: the numbers are read off photographs of five cars (refs/patrol.py)."""
import numpy as np
from net import surface, lid, join
from surface import Chart

# Rows: lower edge, sill, under the fold, over it, widest, line along the side, shoulder, belt (on the nose: the bonnet's edge);
# for the cabin seven more: window low and high, gutter, edge of the roof (of the screen), three over the roof.
SIDE = [(.795, .425), (.820, .47), (.830, .62), (.842, .70), (.848, .86), (.848, .965), (.830, 1.065), (.798, 1.143)]


def side(z, *more, **k):
    return [k.get(f'r{i}', (*p, z)) for i, p in enumerate(SIDE)] + list(more)


def nose(x, d=0.0):
    return [(x, .600, 2.030 - d), (x, .655, 2.042 - d), (x, .72, 2.050 - d), (x, .79, 2.060 - d), (x, .88, 2.068 - d), (x, .96, 2.070 - d), (x, 1.015, 2.064 - d), (x, 1.060, 2.046 - d)]


def post(x, d=0.0):
    return [(x, .44, -2.355 - d), (x, .50, -2.366 - d), (x, .62, -2.374 - d), (x, .70, -2.376 - d), (x, .86, -2.376 - d), (x, .965, -2.372 - d), (x, 1.07, -2.356 - d)]


def roof(z, c=1.800, g=1.652):
    return [(.7735, 1.232, z), (.696, 1.610, z), (.678, g, z), (.628, c - .080, z), (.43, c - .019, z), (.215, c - .005, z), (0, c, z)]


# The foot of the rear window: here the cabin ends and the tail begins, on the same points.
RIM = [(.792, 1.165, -2.270), (.778, 1.165, -2.302), (.735, 1.165, -2.324), (.66, 1.165, -2.334), (.50, 1.165, -2.338), (.33, 1.165, -2.340), (.165, 1.165, -2.341), (0, 1.165, -2.341)]
C = [
 nose(0), nose(.19), nose(.38, .002), nose(.56, .008),
 [(.690, .610, 2.005), (.700, .660, 2.020), (.705, .72, 2.030), (.710, .79, 2.038), (.712, .88, 2.045), (.710, .96, 2.047), (.700, 1.012, 2.038), (.668, 1.050, 2.018)],
 [(.765, .610, 1.930), (.785, .660, 1.945), (.795, .72, 1.950), (.800, .79, 1.955), (.802, .88, 1.960), (.798, .965, 1.960), (.775, 1.035, 1.955), (.680, 1.066, 1.945)],
 [(.790, .55, 1.75), (.815, .60, 1.75), (.826, .67, 1.75), (.833, .75, 1.75), (.838, .86, 1.75), (.836, .965, 1.75), (.800, 1.058, 1.75), (.687, 1.088, 1.75)],
 [(.792, .46, 1.35), (.820, .52, 1.35), (.830, .63, 1.35), (.841, .72, 1.35), (.846, .86, 1.35), (.844, .966, 1.35), (.812, 1.072, 1.35), (.692, 1.110, 1.35)],
 side(.89, (.752, 1.160, .872), (.740, 1.174, .862), (.725, 1.188, .851), (.706, 1.200, .840), (.47, 1.225, .880), (.235, 1.235, .895), (0, 1.238, .900), r6=(.826, 1.085, .89), r7=(.763, 1.148, .885)),
 side(.50, (.773, 1.230, .50), (.722, 1.440, .50), (.690, 1.545, .50), (.645, 1.610, .500), (.44, 1.632, .515), (.22, 1.641, .523), (0, 1.643, .526)),
 side(.28, (.773, 1.232, .28), (.694, 1.598, .28), (.670, 1.650, .28), (.612, 1.703, .285), (.42, 1.739, .29), (.21, 1.752, .29), (0, 1.756, .29)),
 side(-.13, *roof(-.13, 1.795)), side(-.60, *roof(-.60)), side(-1.12, *roof(-1.12)), side(-1.55, *roof(-1.55)), side(-1.94, *roof(-1.94, 1.797)),
 side(-2.10, (.7735, 1.230, -2.111), (.703, 1.590, -2.118), (.683, 1.650, -2.128), (.630, 1.703, -2.165), (.43, 1.743, -2.190), (.215, 1.755, -2.198), (0, 1.759, -2.200)),
 side(-2.20, (.7755, 1.245, -2.214), (.752, 1.360, -2.220), (.729, 1.420, -2.231), (.672, 1.430, -2.262), (.45, 1.430, -2.278), (.225, 1.430, -2.284), (0, 1.430, -2.286)),
 [(.793, .44, -2.245), (.817, .50, -2.255), (.827, .62, -2.268), (.834, .70, -2.272), (.837, .86, -2.273), (.834, .965, -2.272), (.818, 1.07, -2.268)] + RIM,
 [(.780, .44, -2.315), (.800, .50, -2.325), (.806, .62, -2.333), (.811, .70, -2.335), (.812, .86, -2.335), (.809, .965, -2.333), (.796, 1.07, -2.318), RIM[1]],
 [(.735, .44, -2.345), (.750, .50, -2.355), (.755, .62, -2.363), (.757, .70, -2.365), (.758, .86, -2.365), (.756, .965, -2.362), (.747, 1.07, -2.346), RIM[2]],
] + [post(r[0], d) + [r] for d, r in zip((0, .002, .004, .005, .005), RIM[3:])]
BELT, C0, C1 = 7, 8, 18
CROWN = [(2.046, 1.060), (2.025, 1.076), (1.99, 1.089), (1.90, 1.102), (1.74, 1.124), (1.436, 1.165), (1.17, 1.206), (.900, 1.238)]  # the bonnet's middle line: (z, y)
step = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))


def flank(z):
    """Where the raised middle ends: along the grille's sides, further out towards the windscreen's corners."""
    return .587 + .033 * step((1.45 - np.asarray(z)) / .50)


def bonnet(side):
    """Flat wings and a broad raised middle with steep flanks."""
    from scipy.interpolate import PchipInterpolator
    cu, cv, P = side.cu, side.cv, side.P
    b = BELT * cv
    top = P[:, b]
    zs = np.r_[np.linspace(CROWN[0][0], 1.97, 16), np.linspace(1.96, CROWN[-1][0], 48)]
    z, y = np.array(CROWN)[::-1].T
    crown = PchipInterpolator(z, y)
    h = lid(top[:4 * cu + 1], top[4 * cu:C0 * cu + 1], P[C0 * cu, b:][::-1], np.stack([0 * zs, crown(zs), zs], 1), n=110, m=170)
    H = h.P.copy()
    a = 84  # (near the corner by the windscreen the sheet would lie over itself: from here to the edge it runs straight)
    k = np.linspace(0, 1, len(H) - a)[:, None, None]
    H[a:] = H[a] * (1 - k) + H[-1] * k
    for j, w in ((0, 1 - np.arange(H.shape[1]) / 14), (-1, 1 - np.arange(H.shape[1])[::-1] / 14)):  # (its front and rear edges stay)
        H[a:] += (h.P[a:, j] - H[a:, j])[:, None] * step(w)[None, :, None]
    x, y, z = H[..., 0], H[..., 1], H[..., 2]
    e = top[4 * cu:C0 * cu + 1]
    edge = np.interp(-z, -e[:, 2], e[:, 1])
    m = crown(np.clip(z, .9, 2.046))
    y2 = edge + (m - edge) * (1 - step((x - flank(z) + .034) / .068)) * (1 - .10 * np.clip(x / .553, 0, 1) ** 2)
    w = step((z - .905) / .16) * (1 - step((z - 1.965) / .06))
    H[..., 1] = y * (1 - w) + y2 * w
    return Chart(H)


def charts():
    S = surface(C, BELT, C0, C1, cu=40, fold=True)
    P, i, j0, j1 = S.P, np.arange(int(9.3 * S.cu), 16 * S.cu), int(9.35 * S.cv), int(10.25 * S.cv)
    w = (step((i / S.cu - 9.3) / .5) * step((16 - i / S.cu) / .6))[:, None, None]
    k = np.linspace(0, 1, j1 - j0 + 1)[None, :, None]  # (over the gutter the net would turn back on itself)
    P[i, j0:j1 + 1] = P[i, j0:j1 + 1] * (1 - w) + (P[i, j0][:, None] * (1 - k) + P[i, j1][:, None] * k) * w
    side = join(S, C1, BELT)
    return side, bonnet(side), None
