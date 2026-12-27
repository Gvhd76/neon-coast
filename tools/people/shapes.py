"""The twelve bodies of the people of the town: six men and six women, thin to stout, young to old, each with a
face of its own. Made from MakeHuman's CC0 base mesh and targets, like the hero (tools/hero), and set
into the same rest pose on the same skeleton."""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'hero'))
from mh import Base
from rig import BONES, B, mh_joint, merged_weights
from body import DATA
from pose import Retarget

TOP = 1.755  # crown of the head at rest (m), before the height of the look
LIFT = 0.03  # they all stand on the soles of shoes
RACE = {'caucasian': 0.84, 'african': 0.06, 'asian': 0.10}


def both(name, w):
    a, b = name.split('*')
    return [(a + 'l-' + b, w), (a + 'r-' + b, w)]


BROW = lambda k: [('eyebrows/eyebrows-trans-down.target', k), ('eyebrows/eyebrows-trans-forward.target', k)]
NOSE = lambda hump, width, down=0: [('nose/nose-hump-incr.target', hump), ('nose/nose-width1-incr.target', width), ('nose/nose-point-down.target', down)]

# skin: photograph, brow: which of MakeHuman's brows
SHAPES = {
    'm1': dict(gender=1.0, age=0.5, muscle=0.55, weight=0.42, skin='young_lightskinned_male_diffuse', brow='001', lash=0.5, seed=1,
               more=BROW(0.2) + NOSE(0.3, 0.05) + both('cheek/*cheek-volume-decr.target', 0.4) + [('chin/chin-prominent-incr.target', 0.2), ('head/head-oval.target', 0.4)]),
    'm2': dict(gender=1.0, age=0.52, muscle=0.82, weight=0.5, skin='young_lightskinned_male_diffuse3', brow='004', lash=0.5, seed=2,
               more=BROW(0.3) + NOSE(0.1, 0.3) + [('chin/chin-width-incr.target', 0.5), ('chin/chin-bones-incr.target', 0.4), ('head/head-square.target', 0.5), ('neck/neck-scale-horiz-incr.target', 0.4)]),
    'm3': dict(gender=1.0, age=0.64, muscle=0.55, weight=0.58, skin='middleage_lightskinned_male_diffuse', brow='012', lash=0.4, seed=3,
               more=BROW(0.35) + NOSE(0.55, 0.2, 0.3) + both('eyes/*eye-bag-incr.target', 0.4) + [('head/head-rectangular.target', 0.4), ('mouth/mouth-laugh-lines-in.target', 0.4)]),
    'm4': dict(gender=1.0, age=0.66, muscle=0.5, weight=0.86, skin='middleage_lightskinned_male_diffuse2', brow='009', lash=0.4, seed=4,
               more=BROW(0.15) + NOSE(0.2, 0.55) + both('cheek/*cheek-volume-incr.target', 0.3) + [('head/head-round.target', 0.5), ('stomach/stomach-pregnant-incr.target', 0.35), ('neck/neck-double-incr.target', 0.5)]),
    'm5': dict(gender=1.0, age=0.86, muscle=0.42, weight=0.46, skin='old_lightskinned_male_diffuse', brow='011', lash=0.25, seed=5,
               more=BROW(0.35) + NOSE(0.5, 0.35, 0.5) + both('eyes/*eye-bag-incr.target', 0.6) + both('cheek/*cheek-volume-decr.target', 0.5) + both('eyes/*eye-eyefold-down.target', 0.4)),
    'm6': dict(gender=1.0, age=0.8, muscle=0.5, weight=0.7, skin='old_lightskinned_male_diffuse2', brow='009', lash=0.25, seed=6,
               more=BROW(0.45) + NOSE(0.35, 0.4, 0.3) + both('eyes/*eye-bag-incr.target', 0.5) + [('head/head-square.target', 0.35), ('chin/chin-prominent-incr.target', 0.3), ('eyebrows/eyebrows-angle-down.target', 0.35), ('mouth/mouth-angles-down.target', 0.3)]),
    'f1': dict(gender=0.0, age=0.5, muscle=0.5, weight=0.42, skin='young_lightskinned_female_diffuse', brow='006', lash=1, seed=7,
               more=NOSE(0.12, 0) + both('eyes/*eye-scale-incr.target', 0.25) + [('head/head-oval.target', 0.5), ('mouth/mouth-lowerlip-volume-incr.target', 0.2)]),
    'f2': dict(gender=0.0, age=0.52, muscle=0.5, weight=0.52, skin='young_lightskinned_female_diffuse3', brow='002', lash=1, seed=8,
               more=NOSE(0.3, 0.1) + both('eyes/*eye-scale-incr.target', 0.2) + both('cheek/*cheek-bones-incr.target', 0.4) + [('head/head-invertedtriangular.target', 0.35)]),
    'f3': dict(gender=0.0, age=0.64, muscle=0.5, weight=0.58, skin='middleage_lightskinned_female_diffuse', brow='005', lash=0.8, seed=9,
               more=NOSE(0.35, 0.2, 0.2) + both('eyes/*eye-bag-incr.target', 0.3) + [('head/head-round.target', 0.3), ('mouth/mouth-laugh-lines-in.target', 0.3)]),
    'f4': dict(gender=0.0, age=0.68, muscle=0.45, weight=0.84, skin='middleage_lightskinned_female_diffuse2', brow='003', lash=0.7, seed=10,
               more=NOSE(0.15, 0.45) + both('cheek/*cheek-volume-incr.target', 0.4) + [('head/head-round.target', 0.6), ('neck/neck-double-incr.target', 0.4)]),
    'f5': dict(gender=0.0, age=0.88, muscle=0.42, weight=0.56, skin='old_lightskinned_female_diffuse', brow='010', lash=0.35, seed=11,
               more=NOSE(0.35, 0.3, 0.4) + both('eyes/*eye-bag-incr.target', 0.5) + both('eyes/*eye-eyefold-down.target', 0.35)),
    'f6': dict(gender=0.0, age=0.5, muscle=0.68, weight=0.48, skin='young_lightskinned_female_diffuse2', brow='001', lash=0.9, seed=12,
               more=BROW(0.1) + NOSE(0.2, 0.15) + [('chin/chin-prominent-incr.target', 0.15), ('head/head-rectangular.target', 0.3)]),
}
MEN = [k for k in SHAPES if k[0] == 'm']
WOMEN = [k for k in SHAPES if k[0] == 'f']

# Nothing about these bodies is on show under the clothes: plain, modest proportions.
PLAIN_F = [('breast/female-young-averagemuscle-averageweight-mincup-averagefirmness.target', 0.6)]
SLIM = both('armslegs/*hand-fingers-distance-decr.target', 0.7) + both('armslegs/*upperleg-fat-decr.target', 0.25)


class Shape:
    def __init__(self, key, base=None):
        S = SHAPES[key]
        self.key, self.S = key, S
        self.fem = key[0] == 'f'
        base = base or Base(DATA)
        base.v = base.v0.copy()
        self.base = base
        rnd = np.random.default_rng(S['seed'])
        base.macro(gender=S['gender'], age=S['age'], muscle=S['muscle'], weight=S['weight'], height=0.52, proportions=0.62, race=RACE)
        miss = []
        for t, w in S['more'] + SLIM + (PLAIN_F if self.fem else []):
            if not os.path.exists(os.path.join(DATA, 'targets', t)):
                miss.append(t)
                continue
            base.target(t, w)
        # No face is the same on both sides.
        for t in ('asym/asym-brown-1', 'asym/asym-eye-2', 'asym/asym-jaw-1', 'asym/asym-mouth-1', 'asym/asym-nose-2', 'asym/asym-cheek-1'):
            base.target(t + ('-l' if rnd.random() < 0.5 else '-r') + '.target', 0.15 + 0.2 * rnd.random())
        if miss:
            print(key, 'missing', miss)
        self.v = base.v.copy()
        sk = base.skeleton()
        body = [i for i, g in enumerate(base.fgroup) if g == 'body']
        bv = np.unique([x for i in body for x in base.faces[i]])
        sole, top = self.v[bv, 1].min(), self.v[bv, 1].max()
        s = (TOP - LIFT) / ((top - sole) * 0.1)
        self.to_game = lambda p: (np.asarray(p, float) - np.array([0, sole, 0])) * 0.1 * s + np.array([0, LIFT, 0])
        J = np.array([[0, 0, 0] if n == 'root' else self.to_game(mh_joint(sk, n)) for n in BONES], float)
        self.acc = weights(base)
        self.rt = Retarget(dict(J=J, G=lambda n: self.to_game(sk[n]['head'])))
        self.J = self.rt.JT
        self.pos = self.rt.apply(self.to_game(self.v), self.acc)
        self.eyes = {s: self.to_game(sk['eye.' + s]['head']) for s in 'LR'}

    def wear(self, garment):
        """A garment in the rest pose: positions (n, 3) and bone weights (n, bones)."""
        w = garment.weights(self.acc)
        return self.rt.apply(self.to_game(garment.fit(self.v)), w), w


ACC = {}


def weights(base):
    if 'w' not in ACC:
        n = len(base.v0)
        w = merged_weights(base.weights(), n)
        s = w.sum(1, keepdims=True)
        lost = np.nonzero(s[:, 0] < 1e-6)[0]
        if len(lost):
            # (Helpers without weights follow the nearest vertex that has some.)
            from scipy.spatial import cKDTree
            have = np.nonzero(s[:, 0] >= 1e-6)[0]
            w[lost] = w[have[cKDTree(base.v0[have]).query(base.v0[lost])[1]]]
            print('helpers without weights', len(lost))
        ACC['w'] = w / w.sum(1, keepdims=True)
    return ACC['w']


if __name__ == '__main__':
    import time
    t = time.time()
    b = Base(DATA)
    for k in SHAPES:
        s = Shape(k, b)
        print(k, 'hips %.3f shoulder %.3f hand %.3f' % (s.J[B['hips']][1], s.J[B['upperArmL']][0], s.J[B['handL']][1] - s.J[B['lowerArmL']][1]), 'eye', s.eyes['L'].round(3), '%.1fs' % (time.time() - t))
