"""The hero's face moves: a table of how far each vertex of the head goes for a handful of expressions,
taken from MakeHuman's expression units (CC0). Skin, beard, brows and lashes look their vertex up in it
(attribute _fid, 0 = does not move); src/entities/HeroFace.js mixes the expressions in the shader."""
import os
import numpy as np
from body import DATA

UNITS = 'expression/units/caucasian/'
# Channel -> [(unit, share)]. Keep the order in step with MOVES in src/entities/HeroFace.js.
CHANNELS = [
    ('blink', [('eye-left-closure', 1.12), ('eye-right-closure', 1.12)]),
    ('squint', [('eye-left-slit', 0.45), ('eye-right-slit', 0.45), ('eyebrows-left-down', 1.0), ('eyebrows-right-down', 1.0)]),
    ('brows', [('eyebrows-left-inner-up', 0.8), ('eyebrows-right-inner-up', 0.8), ('eyebrows-left-extern-up', 0.55), ('eyebrows-right-extern-up', 0.75),
               ('eye-left-opened-up', 0.5), ('eye-right-opened-up', 0.5)]),
    ('open', [('mouth-open', 0.62)]),
    ('smile', [('mouth-corner-puller', 0.8), ('eye-left-slit', 0.2), ('eye-right-slit', 0.2)]),
    ('pain', [('mouth-upward-retraction', 0.9), ('mouth-part-later', 0.4), ('nose-left-elevation', 0.9), ('nose-right-elevation', 0.9),
              ('eye-left-slit', 0.55), ('eye-right-slit', 0.55), ('eyebrows-left-down', 0.95), ('eyebrows-right-down', 0.95)]),
    ('round', [('mouth-pursing', 0.55), ('mouth-protusion', 0.25)]),
    # What moods are made of: brows drawn down (eyes open), lips pressed together, brows up in the middle with
    # the corners of the mouth down, eyes torn open.
    ('frown', [('eyebrows-left-down', 1.0), ('eyebrows-right-down', 1.0), ('nose-left-dilatation', 0.6), ('nose-right-dilatation', 0.6)]),
    ('press', [('mouth-compression', 0.8), ('mouth-depression', 0.35)]),
    ('worry', [('eyebrows-left-inner-up', 1.0), ('eyebrows-right-inner-up', 1.0), ('mouth-depression-retraction', 0.45)]),
    ('wide', [('eye-left-opened-up', 1.0), ('eye-right-opened-up', 1.0)]),
]


def read(name, nb):
    d = np.zeros((nb, 3))
    for line in open(os.path.join(DATA, 'targets', UNITS + name + '.target')):
        p = line.split()
        if p and not p[0].startswith('#') and int(p[0]) < nb:
            d[int(p[0])] = [float(x) for x in p[1:4]]
    return d


def rows(r, head_R, verts):
    """Rows for vertices outside the skin (the lower teeth): the same moves for the helper mesh."""
    n = max(verts) + 1
    D = np.stack([sum(read(u, n)[verts] * w for u, w in units) for _, units in CHANNELS], 1) * 0.1 * r['S']
    return D @ head_R.T


def table(r, head_R):
    """(fid per base vertex, deltas (count + 1, channels, 3) in metres)."""
    nb = r['nb']
    D = np.stack([sum(read(u, nb) * w for u, w in units) for _, units in CHANNELS], 1) * 0.1 * r['S']
    D = D @ head_R.T
    move = np.nonzero((np.abs(D).max((1, 2)) > 4e-5) & (r['acc'][:, 5] + r['acc'][:, 4] > 0.02))[0]
    fid = np.zeros(nb, np.int64)
    fid[move] = np.arange(1, len(move) + 1)
    return fid, np.concatenate([np.zeros((1,) + D.shape[1:]), D[move]])
