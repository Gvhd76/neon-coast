"""Game skeleton (the 36 bones of src/entities/HeroRig.js) and the MakeHuman bone mapping."""
import numpy as np

BONES = ['root', 'hips', 'spine', 'chest', 'neck', 'head', 'upperArmL', 'lowerArmL', 'upperArmR', 'lowerArmR',
         'upperLegL', 'lowerLegL', 'upperLegR', 'lowerLegR', 'spine2', 'spine3', 'clavL', 'clavR', 'handL', 'handR',
         'fingersL', 'fingersR', 'thumbL', 'thumbR', 'footL', 'footR', 'toeL', 'toeR',
         'indexL', 'indexR', 'index2L', 'index2R', 'fingers2L', 'fingers2R', 'thumb2L', 'thumb2R']
PARENT = [-1, 0, 1, 15, 3, 4, 16, 6, 17, 8, 1, 10, 1, 12, 2, 14, 3, 3, 7, 9, 18, 19, 18, 19, 11, 13, 24, 25,
          18, 19, 28, 29, 20, 21, 22, 23]
B = {n: i for i, n in enumerate(BONES)}


def game_bone(mh):
    """The game bone a MakeHuman bone's weights go to."""
    side = 'L' if mh.endswith('.L') else 'R' if mh.endswith('.R') else ''
    n = mh[:-2] if side else mh
    if n in ('root', 'pelvis'):
        return 'hips'
    if n == 'spine05':
        return 'spine'
    if n == 'spine04':
        return 'spine2'
    if n == 'spine03':
        return 'spine3'
    if n in ('spine02', 'spine01', 'breast'):
        return 'chest'
    if n.startswith('neck'):
        return 'neck'
    if n in ('clavicle', 'shoulder01'):
        return 'clav' + side
    if n.startswith('upperarm'):
        return 'upperArm' + side
    if n.startswith('lowerarm'):
        return 'lowerArm' + side
    if n == 'wrist' or n.startswith('metacarpal'):
        return 'hand' + side
    if n.startswith('finger'):
        # Thumb, index and the other three together, each with a knuckle and a bend further along.
        base = {'1': 'thumb', '2': 'index'}.get(n[6], 'fingers')
        return base + ('' if n.endswith('-1') else '2') + side
    if n.startswith('upperleg'):
        return 'upperLeg' + side
    if n.startswith('lowerleg'):
        return 'lowerLeg' + side
    if n == 'foot':
        return 'foot' + side
    if n.startswith('toe'):
        return 'toe' + side
    return 'head'  # head, jaw, eyes, tongue and the face rig


def mh_joint(sk, name):
    """Where each game bone pivots, from the MakeHuman skeleton (MakeHuman units)."""
    side = name[-1] if name[-1] in 'LR' else ''
    base = name[:-1] if side else name
    s = '.' + side if side else ''
    H = lambda b: sk[b]['head']
    if name == 'hips':
        return H('root')
    if name == 'spine':
        return H('spine05')
    if name == 'spine2':
        return H('spine04')
    if name == 'spine3':
        return H('spine03')
    if name == 'chest':
        return H('spine02')
    if name == 'neck':
        return H('neck01')
    if name == 'head':
        return H('head')
    if base == 'clav':
        return H('clavicle' + s)
    if base == 'upperArm':
        return H('upperarm01' + s)
    if base == 'lowerArm':
        return H('lowerarm01' + s)
    if base == 'hand':
        return H('wrist' + s)
    if base == 'fingers':
        return np.mean([H(f'finger{i}-1' + s) for i in (3, 4, 5)], axis=0)
    if base == 'fingers2':
        return np.mean([H(f'finger{i}-2' + s) for i in (3, 4)], axis=0)
    if base == 'index':
        return H('finger2-1' + s)
    if base == 'index2':
        return H('finger2-2' + s)
    if base == 'thumb':
        return H('finger1-1' + s)
    if base == 'thumb2':
        return H('finger1-2' + s)
    if base == 'upperLeg':
        return H('upperleg02' + s)
    if base == 'lowerLeg':
        return H('lowerleg01' + s)
    if base == 'foot':
        return H('foot' + s)
    if base == 'toe':
        return np.mean([H(f'toe{i}-1' + s) for i in (1, 2, 3, 4, 5)], axis=0)
    raise KeyError(name)


def merged_weights(mhw, nverts):
    """MakeHuman weights summed per game bone: (nverts, 4) indices and weights."""
    acc = np.zeros((nverts, len(BONES)), dtype=np.float64)
    for mb, pairs in mhw.items():
        gb = B[game_bone(mb)]
        if not pairs:
            continue
        a = np.array(pairs, dtype=np.float64)
        idx = a[:, 0].astype(np.int64)
        ok = idx < nverts
        np.add.at(acc[:, gb], idx[ok], a[ok, 1])
    return acc


def top4(acc):
    order = np.argsort(-acc, axis=1)[:, :4]
    w = np.take_along_axis(acc, order, axis=1)
    w[w < 0.01] = 0
    s = w.sum(axis=1, keepdims=True)
    s[s == 0] = 1
    w = w / s
    order[w == 0] = 0
    return order.astype(np.uint16), w.astype(np.float32)
