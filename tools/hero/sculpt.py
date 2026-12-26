"""Stage 2b: the muscles. MakeHuman's own muscle sliders give a strong but smooth body; these forms are
laid over it in the rest pose, in metres along the surface normal: flat chest plates, shoulder caps, lats, a lean
belly, upper arms and forearms. The finer relief (abs, serratus, separations, veins) is in textures.py."""
import numpy as np
from rig import B

# How far the forms stand out (1 = as written below).
AMOUNT = 1.05
PEC = 0.0103  # thickness of the chest plates (m, before AMOUNT)


def pec_edge(ax):
    """Height of the lower edge of the chest: nearly straight, turning up into the armpit."""
    return np.interp(ax, [0.0, 0.02, 0.045, 0.08, 0.105, 0.13, 0.155, 0.175], [1.284, 1.272, 1.265, 1.266, 1.273, 1.287, 1.308, 1.33])


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bump(P, c, r, p=1.0):
    """A swell round c with half widths r; p above 1 makes it flatter on top with steeper sides."""
    q = (((P - np.asarray(c)) / np.asarray(r)) ** 2).sum(-1)
    return np.exp(-q ** p)


def groups(acc):
    s = lambda *n: np.clip(sum(acc[:, B[k]] for k in n), 0, 1)
    return dict(torso=s('chest', 'spine3', 'spine2', 'spine', 'hips', 'clavL', 'clavR', 'neck'),
                arm={'L': s('upperArmL', 'lowerArmL'), 'R': s('upperArmR', 'lowerArmR')},
                trunk=s('chest', 'spine3', 'spine2', 'spine', 'hips', 'clavL', 'clavR'))


def forms(P, N, acc, JT):
    g = groups(acc)
    x, y, z = P.T
    ax = np.abs(x)
    front, back = sstep(-0.1, 0.45, N[:, 2]), sstep(-0.1, 0.45, -N[:, 2])
    H = np.zeros(len(P))
    trunk = g['trunk']
    # Lean belly: flatter in front.
    H -= 0.008 * np.exp(-(ax / 0.1) ** 4) * sstep(0.97, 1.05, y) * (1 - sstep(1.2, 1.27, y)) * front * trunk
    # The groove down the breastbone and the furrow of the spine.
    H -= 0.002 * np.exp(-(x / 0.012) ** 2) * sstep(1.26, 1.3, y) * (1 - sstep(1.39, 1.44, y)) * front * trunk
    H -= 0.007 * np.exp(-(x / 0.018) ** 2) * sstep(0.99, 1.06, y) * (1 - sstep(1.4, 1.47, y)) * back * trunk
    for sd, sg in (('L', 1), ('R', -1)):
        on = sstep(-0.004, 0.012, x * sg)
        arm = g['arm'][sd]
        body = trunk * on
        sh, el, wr = JT[B['upperArm' + sd]], JT[B['lowerArm' + sd]], JT[B['hand' + sd]]
        at = lambda c: [c[0] * sg, c[1], c[2]]
        # Chest: a man's: a flat, square plate from the breastbone to the armpit, as thick under the collar
        # bone as below, that ends in a low straight edge. (No fullness that hangs over the ribs.)
        low = pec_edge(ax)
        plate = sstep(0.005, 0.024, x * sg) * (1 - sstep(0.135, 0.178, ax)) * sstep(low - 0.006, low + 0.022, y) * (1 - sstep(1.395, 1.452, y))
        H += PEC * (0.66 + 0.34 * sstep(1.27, 1.355, y)) * plate * front * np.clip(body + 0.5 * arm * on, 0, 1)
        # The hollow between the chest and the shoulder, under the outer end of the collar bone.
        H -= 0.003 * bump(P, at([0.15, 1.405, 0.07]), [0.014, 0.03, 0.04]) * front * body
        # The ribs under it and the flank stand out, so that the chest is no shelf over a hollow.
        H += 0.011 * bump(P, at([0.075, 1.232, 0.1]), [0.075, 0.04, 0.06]) * front * body
        H += 0.012 * bump(P, at([0.135, 1.13, 0.0]), [0.04, 0.075, 0.11], 1.3) * body
        # Lats: the V from the armpit to the waist.
        H += 0.011 * bump(P, at([0.16, 1.215, -0.03]), [0.05, 0.11, 0.065], 1.2) * body
        # Trapezius up to the neck, and the shoulder blades.
        H += 0.012 * bump(P, at([0.07, 1.475, -0.02]), [0.05, 0.035, 0.05]) * np.clip(body + 0.4 * acc[:, B['neck']], 0, 1)
        H += 0.008 * bump(P, at([0.09, 1.35, -0.09]), [0.05, 0.065, 0.05], 1.4) * back * body
        # The two cords beside the small of the back.
        H += 0.006 * bump(P, at([0.036, 1.07, -0.055]), [0.02, 0.085, 0.05]) * back * body
        # Shoulder cap: side, front and rear heads.
        cap = np.clip(arm + acc[:, B['clav' + sd]] * 0.8, 0, 1)
        H += 0.011 * bump(P, sh + [sg * 0.055, -0.035, 0.0], [0.04, 0.062, 0.05], 1.3) * cap
        H += 0.006 * bump(P, sh + [sg * 0.02, -0.03, 0.06], [0.03, 0.05, 0.03]) * cap
        H += 0.007 * bump(P, sh + [sg * 0.025, -0.035, -0.055], [0.035, 0.05, 0.03]) * cap
        # A waist between the cap and the biceps, then biceps and triceps.
        u = (el - sh)
        H -= 0.003 * np.exp(-((y - (sh[1] - 0.115)) / 0.014) ** 2) * sstep(-0.01, 0.03, (x - sh[0]) * sg) * arm
        H += 0.012 * bump(P, sh + u * 0.6 + [0.0, 0, 0.052], [0.036, 0.058, 0.04], 1.2) * arm
        H += 0.011 * bump(P, sh + u * 0.47 + [sg * 0.012, 0, -0.04], [0.042, 0.065, 0.035], 1.2) * arm
        # Forearm: the thumb-side muscle over the elbow, the flexors on the inside, a fine wrist.
        f = (wr - el)
        H += 0.007 * bump(P, el + f * 0.16 + [sg * 0.03, 0, 0.015], [0.03, 0.06, 0.035], 1.2) * arm
        H += 0.006 * bump(P, el + f * 0.22 + [-sg * 0.03, 0, 0.01], [0.03, 0.065, 0.035], 1.2) * arm
        H -= 0.002 * np.exp(-((y - (wr[1] + 0.035)) / 0.03) ** 2) * arm
    return H * AMOUNT


def smooth_field(H, tris, n, it=2):
    """A light blur over the mesh, so that a form never turns on a single vertex."""
    a = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    a = np.unique(np.sort(a, 1), axis=0)
    deg = np.bincount(a.reshape(-1), minlength=n)
    for _ in range(it):
        s = np.bincount(a[:, 0], H[a[:, 1]], n) + np.bincount(a[:, 1], H[a[:, 0]], n)
        H = 0.6 * H + 0.4 * s / np.maximum(deg, 1)
    return H


def sculpt(pos, nrm, tris, acc, JT):
    H = smooth_field(forms(pos, nrm, acc, JT), tris, len(pos))
    return pos + nrm * H[:, None]
