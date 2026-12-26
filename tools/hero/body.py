"""Stage 1: the hero's body. Morphs the MakeHuman base mesh into the hero, then re-poses it from the
MakeHuman A-pose into the game's rest pose (arms hanging, palms in, legs straight) on the game skeleton."""
import os
import numpy as np
from mh import Base
from rig import BONES, PARENT, B, mh_joint, merged_weights, top4

DATA = '/home/user/makehumancommunity/makehuman/makehuman/data'

# Final standing height of the skin at the top of the head (game units, before the 1.03 look scale),
# and the boot sole the body stands on.
TOP = 1.755
LIFT = 0.012

MACRO = dict(gender=1.0, age=0.56, muscle=1.0, weight=0.5, height=0.55, proportions=1.0,
             race={'caucasian': 0.82, 'african': 0.06, 'asian': 0.12})

DETAILS = [
    # (A man's trunk: broad and straight. Too much V and a drawn-in waist over the hips make an
    # hourglass, and MakeHuman's pectoral slider makes round breasts: the chest is made in sculpt.py.)
    ('torso/torso-vshape-incr.target', 0.3),
    ('torso/torso-muscle-dorsi-incr.target', 0.3),
    ('torso/torso-muscle-pectoral-decr.target', 0.6),
    ('measure/measure-waist-circ-incr.target', 0.22),
    ('stomach/stomach-pregnant-decr.target', 0.35),
    ('stomach/stomach-tone-incr.target', 0.8),
    ('hip/hip-scale-horiz-decr.target', 0.4),
    ('buttocks/buttocks-volume-decr.target', 0.45),
    ('armslegs/l-upperleg-fat-decr.target', 0.35),
    ('armslegs/r-upperleg-fat-decr.target', 0.35),
    ('armslegs/l-hand-fingers-distance-decr.target', 0.7),
    ('armslegs/r-hand-fingers-distance-decr.target', 0.7),
    ('neck/neck-scale-horiz-incr.target', 0.5),
    ('neck/neck-scale-depth-incr.target', 0.2),
    ('chin/chin-width-incr.target', 0.4),
    ('chin/chin-prominent-incr.target', 0.25),
    ('chin/chin-bones-incr.target', 0.3),
    ('head/head-square.target', 0.3),
    ('cheek/l-cheek-bones-incr.target', 0.3),
    ('cheek/r-cheek-bones-incr.target', 0.28),
    ('cheek/l-cheek-volume-decr.target', 0.25),
    ('cheek/r-cheek-volume-decr.target', 0.25),
    ('eyebrows/eyebrows-trans-forward.target', 0.2),
    ('eyebrows/eyebrows-angle-down.target', 0.2),
    ('eyebrows/eyebrows-trans-down.target', 0.2),
    ('forehead/forehead-trans-forward.target', 0.15),
    ('eyes/l-eye-push1-in.target', 0.08),
    ('eyes/r-eye-push1-in.target', 0.08),
    ('eyes/l-eye-height2-decr.target', 0.2),
    ('eyes/r-eye-height2-decr.target', 0.2),
    # Hooded, deep-set eyes (less white above the iris: a calmer, serious look).
    ('eyes/l-eye-height1-decr.target', 0.12),
    ('eyes/r-eye-height1-decr.target', 0.12),
    ('eyes/l-eye-eyefold-down.target', 0.4),
    ('eyes/r-eye-eyefold-down.target', 0.35),
    # A lived-in face: folds beside the mouth, a little under the eyes, hollower cheeks and temples.
    ('mouth/mouth-laugh-lines-in.target', 0.35),
    ('eyes/l-eye-bag-incr.target', 0.3),
    ('eyes/r-eye-bag-incr.target', 0.35),
    ('head/head-fat-decr.target', 0.25),
    ('forehead/forehead-temple-decr.target', 0.2),
    ('nose/nose-hump-incr.target', 0.3),
    ('nose/nose-width1-incr.target', 0.15),
    ('mouth/mouth-angles-down.target', 0.12),
    ('mouth/mouth-lowerlip-volume-decr.target', 0.55),
    ('mouth/mouth-lowerlip-height-decr.target', 0.3),
    ('mouth/mouth-upperlip-volume-decr.target', 0.25),
    ('armslegs/l-upperarm-muscle-incr.target', 0.35),
    ('armslegs/r-upperarm-muscle-incr.target', 0.35),
    ('armslegs/l-lowerarm-muscle-incr.target', 0.3),
    ('armslegs/r-lowerarm-muscle-incr.target', 0.3),
    ('armslegs/l-upperarm-shoulder-muscle-incr.target', 0.22),
    ('armslegs/r-upperarm-shoulder-muscle-incr.target', 0.22),
    ('armslegs/l-upperleg-muscle-incr.target', 0.25),
    ('armslegs/r-upperleg-muscle-incr.target', 0.25),
    ('armslegs/l-lowerleg-muscle-incr.target', 0.2),
    ('armslegs/r-lowerleg-muscle-incr.target', 0.2),
    # A little asymmetry, as in a real face.
    ('asym/asym-brown-1-l.target', 0.25),
    ('asym/asym-eye-2-r.target', 0.2),
    ('asym/asym-jaw-1-l.target', 0.2),
    ('asym/asym-mouth-1-r.target', 0.2),
    ('asym/asym-nose-2-l.target', 0.25),
    ('asym/asym-cheek-1-r.target', 0.2),
]


def unit(v):
    v = np.asarray(v, dtype=np.float64)
    return v / np.linalg.norm(v)


def frame(d, h):
    """Orthonormal frame with first axis d and second axis as close to h as possible."""
    d = unit(d)
    h = unit(np.asarray(h) - d * np.dot(h, d))
    return np.stack([d, h, np.cross(d, h)], axis=1)


def rot_axis(axis, ang):
    a = unit(axis)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(ang) * K + (1 - np.cos(ang)) * K @ K


def load_proxy(base, rel):
    """A MakeHuman proxy (.mhclo) fitted to the morphed base: positions, uvs, faces (by uv)."""
    path = os.path.join(DATA, rel)
    folder = os.path.dirname(path)
    scales, refs, obj = {}, [], None
    mode = None
    for line in open(path):
        p = line.split()
        if not p or p[0].startswith('#'):
            continue
        if p[0] in ('x_scale', 'y_scale', 'z_scale'):
            scales[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
        elif p[0] == 'obj_file':
            obj = p[1]
        elif p[0] == 'verts':
            mode = 'verts'
        elif mode == 'verts' and len(p) in (1, 9) and p[0].lstrip('-').isdigit():
            refs.append([float(x) for x in p])
        elif mode == 'verts':
            mode = None
    v = base.v
    sc = np.ones(3)
    for i, k in enumerate('xyz'):
        if k in scales:
            a, b2, den = scales[k]
            sc[i] = abs(v[a][i] - v[b2][i]) / den
    P = []
    for r in refs:
        if len(r) == 1:
            P.append(v[int(r[0])])
        else:
            i3 = [int(x) for x in r[:3]]
            w = r[3:6]
            off = np.array(r[6:9]) * sc
            P.append(w[0] * v[i3[0]] + w[1] * v[i3[1]] + w[2] * v[i3[2]] + off)
    V, VT, F, FT = [], [], [], []
    for line in open(os.path.join(folder, obj)):
        if line.startswith('vt '):
            VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('f '):
            vs, ts = [], []
            for tok in line.split()[1:]:
                q = tok.split('/')
                vs.append(int(q[0]) - 1)
                ts.append(int(q[1]) - 1)
            F.append(vs); FT.append(ts)
    return np.array(P), np.array(VT), F, FT, refs


def build():
    base = Base(DATA)
    base.macro(**MACRO)
    for t, w in DETAILS:
        base.target(t, w)
    sk = base.skeleton()
    body_faces = [i for i, g in enumerate(base.fgroup) if g == 'body']
    bv = sorted({x for i in body_faces for x in base.faces[i]})
    nb = max(bv) + 1
    vb = base.v[:nb]
    sole = vb[:, 1].min()
    top = vb[:, 1].max()
    S = (TOP - LIFT) / ((top - sole) * 0.1)

    def to_game(p):
        p = np.asarray(p, dtype=np.float64)
        return (p - np.array([0, sole, 0])) * 0.1 * S + np.array([0, LIFT, 0])

    # Joints of the A-pose in game units.
    J = np.zeros((len(BONES), 3))
    for i, n in enumerate(BONES):
        J[i] = 0 if n == 'root' else to_game(mh_joint(sk, n))
    J[B['root']] = [0, 0, 0]
    G = lambda n: to_game(sk[n]['head'])
    pos = to_game(vb)

    acc = merged_weights(base.weights(), nb)
    return dict(base=base, sk=sk, S=S, J=J, G=G, pos=pos, acc=acc, nb=nb, body_faces=body_faces,
                to_game=to_game)


if __name__ == '__main__':
    r = build()
    J, G = r['J'], r['G']
    print('scale', r['S'])
    for i, n in enumerate(BONES):
        print(f'{n:10s} {J[i][0]:+.3f} {J[i][1]:.3f} {J[i][2]:+.3f}')
    for n in ('upperarm01.L', 'lowerarm01.L', 'wrist.L', 'finger1-1.L', 'finger2-1.L', 'finger3-1.L', 'finger5-1.L',
              'upperleg02.L', 'lowerleg01.L', 'foot.L', 'toe3-1.L'):
        print(n, np.round(G(n), 3))
    pos = r['pos']
    print('bbox', pos.min(0).round(3), pos.max(0).round(3))
