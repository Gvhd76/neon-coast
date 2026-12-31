"""Pride hatchback: nose and doors are the saloon's (pride131.py), 25 mm further back because its rear wheels stand
50 mm further forward; everything behind the rear doors is read off the photographs of three hatchbacks (refs/nasim.py)."""
import numpy as np
from net import surface, join
from pride131 import FRONT, MID, W, flank, bonnet as saloon_bonnet

D = -.025
move = lambda col: [(x, y, z + D) for x, y, z in col]


def post(z, w, fold, shoulder, belt):
    """A column behind the wheel: the tail leans a little, furthest back between the lamps' lower half and the bumper."""
    lean = lambda y: float(np.interp(y, [.28, .42, .55, .66, .80, .88, .94], [.021, .007, 0, 0, .010, .021, .038])) * float(np.interp(z, [-1.60, -1.52], [1, .45]))
    ys = (.28, .335, .42, .55, .66, fold[1], shoulder[1])
    return [(x, y, z + lean(y)) for x, y in zip((*w, fold[0], shoulder[0]), ys)] + [belt]


# The foot of the rear window: here the cabin ends and the tail begins, on the same points.
RIM = [(.704, .950, -1.510), (.690, .9495, -1.528), (.668, .948, -1.545), (.628, .9465, -1.5615), (.50, .945, -1.574), (.34, .944, -1.581), (.17, .943, -1.585), (0, .943, -1.586)]
C = [move(c) for c in FRONT + MID] + [
 flank(-1.085, .25, (.771, .784, .789), (.781, .800), (.754, .884), (.713, .948, -1.085)) +
  [(.667,1.062,-1.085),(.606,1.212,-1.085),(.547,1.350,-1.085),(.481,1.392,-1.085),(.32,1.415,-1.09),(.16,1.425,-1.095),(0,1.428,-1.097)],
 flank(-1.25, .26, (.770, .783, .788), (.779, .806), (.752, .888), (.713, .951, -1.25)) +
  [(.680,1.035,-1.245),(.620,1.190,-1.225),(.556,1.316,-1.195),(.470,1.360,-1.205),(.32,1.377,-1.232),(.16,1.386,-1.246),(0,1.389,-1.250)],
 flank(-1.40, .27, (.768, .782, .787), (.777, .812), (.749, .891), (.712, .953, -1.40)) +
  [(.690,1.022,-1.397),(.655,1.106,-1.388),(.600,1.168,-1.361),(.530,1.176,-1.378),(.36,1.184,-1.412),(.18,1.189,-1.430),(0,1.191,-1.436)],
 post(-1.475, (.710, .735, .762, .777, .783), (.774, .808), (.742, .888), RIM[0]) + RIM[1:],
 post(-1.520, (.694, .718, .746, .760, .765), (.758, .804), (.731, .886), RIM[1]),
 post(-1.559, (.658, .680, .703, .716, .721), (.716, .800), (.699, .884), RIM[2]),
 post(-1.586, (.604, .620, .636, .645, .649), (.646, .798), (.640, .882), RIM[3]),
] + [post(-1.612 - d, (x,) * 5, (x, .796), (x, .880), r) for x, d, r in ((.50, -.007, RIM[4]), (.34, .005, RIM[5]), (.17, .012, RIM[6]), (0, .015, RIM[7]))]
BELT, C0, C1 = 7, 8, 16


def bonnet(side):
    return saloon_bonnet(side, D)


def charts():
    side = join(surface(C, BELT, C0, C1), C1, BELT)
    return side, bonnet(side), None
