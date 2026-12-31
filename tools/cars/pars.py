"""Peugeot Pars (Persia): the doors, windows and roof of the 405 (p405.py) between a nose, a boot lid and bumpers of its own, read
off four photographs of three cars (refs/pars.py)."""
import numpy as np
import p405
from net import surface, lid
from p405 import flank


# Rows as in p405.py. On the nose the top row is the bonnet's front edge, which is the upper edge of the lamps too.
def nose(x, body, lamp, face, lip, y7):
    """z behind the bumper, at the foot of the lamps, half way up and at the bonnet's edge."""
    return [(x, .30, body - .07), (x, .42, body - .03), (x, .53, body), (x, .580, lamp), (x, .622, face), (x, .652, (face * 2 + lip) / 3 - .003), (x, y7 - .010, lip + .006), (x, y7, lip)]


C = [
 nose(0, 2.236, 2.232, 2.210, 2.166, .678),
 nose(.18, 2.230, 2.226, 2.205, 2.164, .678),
 nose(.36, 2.196, 2.192, 2.170, 2.134, .681),
 nose(.53, 2.132, 2.126, 2.112, 2.087, .699),
 [(.690,.30,1.98),(.706,.42,2.005),(.716,.53,2.016),(.716,.585,2.008),(.713,.632,1.994),(.708,.668,1.983),(.698,.697,1.972),(.683,.713,1.963)],
 [(.760,.30,1.76),(.790,.42,1.76),(.803,.53,1.765),(.801,.60,1.77),(.791,.672,1.775),(.772,.743,1.78),(.738,.780,1.775),(.699,.797,1.760)],
 flank(1.45, (.765,.22,.33), (.812,.822,.830,.824), (.796,.768), (.768,.814), (.717,.845)),
 flank(1.10, (.765,.20,.33), (.818,.832,.841,.839), (.820,.787), (.791,.848), (.721,.897)),
] + p405.C[8:15] + [
 flank(-1.55, (.762,.25,.345), (.812,.824,.834,.836), (.820,.853), (.780,.922), (.682,.984,-1.523)) + p405.C[15][8:],
 [(.745,.28,-1.85),(.785,.36,-1.85),(.800,.44,-1.85),(.806,.55,-1.85),(.806,.69,-1.85),(.794,.851,-1.85),(.746,.914,-1.85),(.632,.942,-1.84)],
 [(.735,.30,-1.98),(.760,.44,-1.985),(.772,.56,-1.990),(.774,.65,-1.992),(.768,.775,-1.990),(.752,.856,-1.984),(.712,.910,-1.978),(.624,.931,-1.985)],
 [(.712,.30,-2.03),(.737,.44,-2.053),(.747,.56,-2.066),(.747,.65,-2.067),(.739,.775,-2.062),(.720,.858,-2.050),(.686,.910,-2.040),(.627,.927,-2.040)],
 [(.664,.30,-2.06),(.688,.44,-2.085),(.697,.56,-2.100),(.697,.65,-2.102),(.689,.775,-2.095),(.672,.860,-2.082),(.652,.912,-2.068),(.622,.927,-2.064)],
] + [[(x, .30, e + .05), (x, .44, e + .025), (x, .56, e), (x, .65, e - .001), (x, .775, e), (x, .860, e + .003), (x, y - .030, e + .010), (x2, y, e + .026)]
     for x, x2, e, y in ((.50, .485, -2.122, .944), (.33, .33, -2.130, .954), (.16, .16, -2.133, .957), (0, 0, -2.134, .958))]
BELT, C0, C1, CORNER = 7, 8, 15, 19


def charts():
    side = surface(C, BELT, C0, C1)
    cu, cv, P = side.cu, side.cv, side.P
    b = BELT * cv
    top = P[:, b]
    front, fend = top[:4 * cu + 1], top[4 * cu:C0 * cu + 1]
    cowl = P[C0 * cu, b:][::-1]
    zs = np.r_[2.166, 2.160, 2.151, 2.139, np.linspace(2.12, .932, 48)]
    mid = np.stack([0 * zs, np.interp(-zs, [-2.166, -2.150, -2.120, -2.070, -2.0, -1.9, -1.75, -1.50, -1.30, -1.10, -.985, -.932], [.678, .699, .722, .748, .773, .799, .829, .864, .886, .907, .922, .956]), zs], 1)
    hood = lid(front, fend, cowl, mid, m=170)
    deck0 = P[C1 * cu, b:][::-1]
    edge = top[C1 * cu:CORNER * cu + 1]
    rear = top[CORNER * cu:][::-1]
    zs = np.linspace(-1.490, -2.108, 30)
    mid = np.stack([0 * zs, np.interp(-zs, [1.49, 1.54, 1.62, 1.85, 2.0, 2.108], [.993, .989, .987, .979, .969, .958]), zs], 1)
    return side, hood, lid(deck0, edge, rear, mid, fade=4)


# The bumpers are painted shells of their own: (x, z) of the edge over the black band, from the middle outwards, and the section:
# (how far it stands out from there, y) from its foot to the edge under the lamps.
FRONT = [(0, 2.258), (.136, 2.256), (.269, 2.243), (.396, 2.218), (.517, 2.178), (.627, 2.118), (.720, 2.035), (.782, 1.945), (.811, 1.85), (.827, 1.76), (.838, 1.64), (.844, 1.54)]
FRONT_SEC = [(-.100, .232), (-.058, .237), (-.022, .256), (-.010, .283), (-.014, .305), (-.016, .34), (-.010, .40), (-.006, .452), (-.004, .500), (-.003, .535), (-.007, .548), (-.024, .561), (-.044, .567)]
REAR = [(0, -2.236), (.138, -2.234), (.274, -2.228), (.407, -2.218), (.533, -2.203), (.640, -2.178), (.722, -2.122), (.776, -2.02), (.803, -1.90), (.819, -1.78), (.832, -1.60), (.838, -1.44)]
REAR_SEC = [(-.130, .294), (-.092, .296), (-.056, .304), (-.040, .318), (-.041, .336), (-.046, .356), (-.040, .39), (-.024, .44), (-.010, .478), (-.004, .520), (-.003, .567), (-.010, .584), (-.036, .603), (-.070, .617), (-.108, .624)]


def shell(path, sec, n=130, k=90):
    """The chart of a bumper: columns along the car like the side's own (the front one from the middle, the rear one to it)."""
    from kit import smooth_path
    from surface import Chart, smooth
    s = 1 if path[0][1] > 0 else -1
    c = smooth_path([(x, 0, z) for x, z in path], n)
    d = np.gradient(c, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    d[0] = (1, 0, 0)
    o = np.stack([-d[:, 2] * s, 0 * d[:, 0], d[:, 0] * s], 1)
    q = np.array(smooth(sec, .003))
    q = q[np.linspace(0, len(q) - 1, k).round().astype(int)]
    # (Its foot turns in under the car only as far as the corner.)
    P = c[:, None] + o[:, None] * q[None, :, 0, None] + np.array([0, 1.0, 0]) * q[None, :, 1, None]
    P[0, :, 0] = 0
    return Chart(P if s > 0 else P[::-1])
