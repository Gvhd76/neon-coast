"""Stage 3: the hero's skin textures, painted in the body's UV layout from each texel's 3D position on
the rest-pose body: albedo (olive tan, colour zones, stubble base, brows, body hair, veins, moles),
a tangent-space normal map (muscle definition, veins, creases, pores) and roughness."""
import json
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from raster import raster, dilate
from rig import B
from sculpt import pec_edge

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
SIZE = 2048
rng = np.random.default_rng(7)
MUSCLE = 2.5  # how deep the muscles are cut


# ----------------------------------------------------------------------------------------- noise
def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 1274126177 + seed * 2654435761) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFF) / 65535.0


def vnoise(p, freq, seed=0):
    """Smooth 3D value noise in [-1, 1] at points p (..., 3), frequency in cycles per metre."""
    q = p * freq
    i = np.floor(q).astype(np.int64)
    f = q - i
    u = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2])
                out = out + w * _hash(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz, seed)
    return out * 2 - 1


def fbm(p, freq, oct=4, seed=0, gain=0.5):
    s, a, n = 0, 1, 0
    for o in range(oct):
        s = s + a * vnoise(p, freq * 2 ** o, seed + o * 17)
        n += a
        a *= gain
    return s / n


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def seg_dist(P, a, b):
    """Distance from points P (..., 3) to segment ab, and the parameter along it."""
    a = np.asarray(a, dtype=np.float64); b = np.asarray(b, dtype=np.float64)
    ab = b - a
    t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
    d = np.linalg.norm(P - (a + t[..., None] * ab), axis=-1)
    return d, t


def poly_dist(P, pts):
    best = np.full(P.shape[:-1], 1e9)
    along = np.zeros(P.shape[:-1])
    L = 0
    lens = [np.linalg.norm(np.subtract(pts[i + 1], pts[i])) for i in range(len(pts) - 1)]
    tot = sum(lens)
    for i in range(len(pts) - 1):
        d, t = seg_dist(P, pts[i], pts[i + 1])
        m = d < best
        best = np.where(m, d, best)
        along = np.where(m, (L + t * lens[i]) / tot, along)
        L += lens[i]
    return best, along


def groove(P, pts, width, depth):
    d, t = poly_dist(P, pts)
    return -depth * np.exp(-(d / width) ** 2), t


def flat_groove(P, pts, width, depth):
    """A groove drawn on the trunk as seen from in front or behind: it lies on the skin whatever its depth."""
    return groove(P * [1, 1, 0], np.asarray(pts, dtype=np.float64) * [1, 1, 0], width, depth)


def curve(pts, n=5):
    """The points joined by a smooth curve (Catmull-Rom), n steps from one to the next."""
    p = np.asarray(pts, dtype=np.float64)
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for k in range(1, len(q) - 2):
        for t in np.arange(n) / n:
            a, b, c, d = q[k - 1:k + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.array(out + [p[-1]])
    return out if out.shape[1] == 3 else np.concatenate([out, np.zeros((len(out), 1))], axis=1)


def swell(P, cx, cy, rx, ry, ang):
    """A soft elliptic form on the trunk, as seen from in front or behind; ang turns it (rad)."""
    dx, dy = P[..., 0] - cx, P[..., 1] - cy
    c, s = np.cos(ang), np.sin(ang)
    return np.exp(-(((dx * c + dy * s) / rx) ** 2 + ((dy * c - dx * s) / ry) ** 2) ** 1.25)


def mirror(pts):
    return [[-p[0], p[1], p[2]] for p in pts]


def groups_of(acc):
    """Bone groups per vertex: (names, weights)."""
    groups = {'head': ['head'], 'neck': ['neck'], 'torso': ['chest', 'spine3', 'spine2', 'spine', 'clavL', 'clavR'],
              'hips': ['hips'], 'uarm': ['upperArmL', 'upperArmR'], 'farm': ['lowerArmL', 'lowerArmR'],
              'hand': ['handL', 'handR', 'fingersL', 'fingersR', 'thumbL', 'thumbR',
                       'indexL', 'indexR', 'index2L', 'index2R', 'fingers2L', 'fingers2R', 'thumb2L', 'thumb2R'],
              'leg': ['upperLegL', 'upperLegR', 'lowerLegL', 'lowerLegR'], 'foot': ['footL', 'footR', 'toeL', 'toeR']}
    return list(groups), np.stack([acc[:, [B[n] for n in v]].sum(1) for v in groups.values()], axis=1)


# ------------------------------------------------------------------------------------- raster maps
def maps(ctx):
    cache = os.path.join(OUT, f'maps{SIZE}.npz')
    if os.path.exists(cache) and os.path.getmtime(cache) > os.path.getmtime(os.path.join(OUT, 'ctx.npz')):
        z = np.load(cache)
        return {k: z[k] for k in z.files}
    pos, nrm, tris, ttris, vt, acc = (ctx[k] for k in ('pos', 'nrm', 'tris', 'ttris', 'vt', 'acc'))
    px = np.stack([vt[ttris][..., 0] * SIZE, (1 - vt[ttris][..., 1]) * SIZE], axis=-1)
    groups, G = groups_of(acc)
    vals = np.concatenate([pos, nrm, G], axis=1)[tris]
    img, mask, tid = raster(px, vals, SIZE)
    # Per-triangle world size of one texel step along u (columns) and v (rows).
    p0, p1, p2 = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    q0, q1, q2 = px[:, 0], px[:, 1], px[:, 2]
    e1, e2 = p1 - p0, p2 - p0
    d1, d2 = q1 - q0, q2 - q0
    det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    det[np.abs(det) < 1e-12] = 1e-12
    Tu = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]  # dP per pixel along columns
    Tv = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]  # dP per pixel along rows
    t = np.clip(tid, 0, None)
    out = dict(P=img[..., :3], N=img[..., 3:6], G=img[..., 6:], mask=mask, tid=tid, Tu=Tu[t] * mask[..., None],
               Tv=Tv[t] * mask[..., None], names=np.array(list(groups)))
    np.savez_compressed(cache, **out)
    return out


# ---------------------------------------------------------------------------------------- the paint
class Painter:
    def __init__(self, ctx, M):
        self.ctx = ctx
        self.M = M
        self.lm = json.loads(str(ctx['lm']))
        self.P = M['P'].astype(np.float64)
        self.N = M['N'].astype(np.float64)
        n = np.linalg.norm(self.N, axis=-1, keepdims=True)
        n[n == 0] = 1
        self.N /= n
        self.mask = M['mask']
        self.g = {k: M['G'][..., i] for i, k in enumerate(M['names'])}
        self.JT = ctx['JT']
        L = lambda k: np.array(self.lm[k])
        self.eyeL, self.eyeR = L('eye.L____head'), L('eye.R____head')
        self.chin = L('jaw____tail')
        self.mouth = (L('oris01____head') + L('oris05____head')) / 2
        self.nose = (L('levator06.L____head') + L('levator06.R____head')) / 2
        self.brow = (L('oculi01.L____head') + L('oculi01.R____head')) / 2

    # -- masks -----------------------------------------------------------------------------------
    def head_local(self):
        """Face coordinates: x lateral, y up, z forward, relative to the point between the eyes."""
        c = (self.eyeL + self.eyeR) / 2
        return self.P - c

    def beard_mask(self, wide=False):
        """A full, groomed beard: from the sideburns along the jaw, moustache and chin. It ends at the
        jaw: the throat is bare."""
        P = self.P
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        th = np.degrees(np.arctan2(np.abs(x), z - 0.045))
        head = np.clip(self.g['head'] + self.g['neck'], 0, 1)
        top = np.interp(th, [0, 8, 14, 22, 32, 45, 58, 70, 78, 86, 95],
                        [1.6005, 1.601, 1.6, 1.5965, 1.594, 1.6, 1.612, 1.631, 1.652, 1.675, 1.69])
        top = top + 0.0025 * vnoise(P, 160, 5)
        # A soft, slightly irregular cheek line (beards thin out, they do not stop).
        upper = 1 - sstep(top - 0.01, top + (0.02 if wide else 0.006), y + 0.002 * vnoise(P, 420, 6))
        low = np.interp(th, [0, 25, 45, 60, 72, 82, 92], [1.5268, 1.529, 1.5405, 1.5525, 1.571, 1.591, 1.612])
        lower = sstep(low - (0.014 if wide else 0.003), low + 0.0075, y + 0.0015 * vnoise(P, 300, 8))
        side = 1 - sstep(np.interp(y, [1.585, 1.612], [82, 76]), np.interp(y, [1.585, 1.612], [93, 83]), th)
        m = upper * lower * side * head
        # Thinner beside the tuft under the lower lip.
        d = ((np.abs(x) - 0.015) / 0.008) ** 2 + ((y - 1.5585) / 0.006) ** 2
        m = m * (1 - 0.25 * np.exp(-d) * (z > 0.1))
        # (The throat behind the jaw lies in the same directions as the jaw itself.)
        m = m * sstep(0.25, 0.5, self.g['head'])
        return np.clip(m * (1 - self.lip_mask() * 1.2), 0, 1)

    def lip_mask(self):
        q = self.P - self.mouth
        x, y, z = q[..., 0], q[..., 1], q[..., 2]
        e = (x / 0.026) ** 2 + (y / 0.0115) ** 2
        return (1 - sstep(0.75, 1.0, e)) * sstep(-0.02, -0.005, z) * np.clip(self.g['head'], 0, 1)

    def ear_mask(self):
        x, y, z = self.P[..., 0], self.P[..., 1], self.P[..., 2]
        return sstep(0.0715, 0.0745, np.abs(x)) * sstep(1.596, 1.601, y) * (1 - sstep(1.657, 1.663, y)) * sstep(0.004, 0.012, z) * (1 - sstep(0.06, 0.066, z))

    def scalp_mask(self, wide=False):
        P = self.P
        ax, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
        # Hairline: nape, round the ears, sideburns, temples, forehead.
        line = np.interp(z, [-0.05, -0.02, 0.0, 0.014, 0.024, 0.05, 0.062, 0.076, 0.09, 0.11, 0.13, 0.15],
                         [1.55, 1.552, 1.562, 1.585, 1.64, 1.664, 1.648, 1.65, 1.684, 1.699, 1.709, 1.711])
        line = line + 0.0035 * vnoise(P, 90, 15)
        m = sstep(line - (0.014 if wide else 0.004), line + (0.006 if wide else 0.009), y)
        # At the nape and behind the ears the hair is cut to a fade, not to a line.
        fade = sstep(line - 0.022, line + 0.016, y + 0.003 * vnoise(P, 260, 16))
        m = np.where(z < 0.02, m + (np.minimum(fade, 1) - m) * (1 - sstep(0.0, 0.02, z)), m)
        return m * np.clip(self.g['head'] + 0.5 * self.g['neck'], 0, 1) * (1 - self.ear_mask())

    def brow_mask(self):
        out = 0
        q = self.head_local()
        for sg in (1, -1):
            x = q[..., 0] * sg
            y, z = q[..., 1], q[..., 2]
            # Brow arch over each eye: inner end low, thicker, tail thinner and lower.
            u = (x - 0.0105) / 0.05
            arch = 0.0165 + 0.0042 * np.sin(np.clip(u, 0, 1) * np.pi * 0.9) - 0.006 * np.clip(u - 0.75, 0, 1) * 4
            thick = 0.0041 - 0.0021 * np.clip(u, 0, 1) - 0.0008 * (1 - sstep(0.0, 0.2, u))
            d = np.abs(y - arch) / thick
            out = out + (1 - sstep(0.6, 1.1, d)) * sstep(-0.08, 0.26, u) * (1 - sstep(0.88, 1.08, u)) * sstep(0.0, 0.02, z + 0.01)
        return np.clip(out, 0, 1) * np.clip(self.g['head'], 0, 1)

    # -- albedo ----------------------------------------------------------------------------------
    def albedo(self, ao, hair=None, face=None):
        import photo
        P, N = self.P, self.N
        head = np.clip(self.g['head'], 0, 1)
        # Real skin, from photographs (photo.py). The face map has more texels than they do.
        lab = np.array(photo.sample(self.M['UV'], fine=0.7) if 'UV' in self.M else photo.skin(), dtype=np.float64)
        lip = self.lip_mask()
        # (The photographed lips are a pink mouth: browner, duller. And no shaved head under his hair.)
        lab[..., 1] = lab[..., 1] * (1 - 0.42 * lip) + 13.0 * 0.42 * lip
        lab[..., 2] = lab[..., 2] * (1 - 0.5 * lip) + 14.0 * 0.5 * lip
        # (The photographs' own shadow over the eyes would lie under the game's.)
        if head.any():
            for e in (self.eyeL, self.eyeR):
                m = np.exp(-(((P[..., 0] - e[0]) / 0.024) ** 2 + ((P[..., 1] - e[1] - 0.009) / 0.011) ** 2)) * (P[..., 2] > e[2]) * head
                hole = (1 - sstep(0.7, 1.0, ((P[..., 0] - e[0]) / 0.0185) ** 2 + ((P[..., 1] - e[1]) / 0.0075) ** 2)) * head
                lab += hole[..., None] * (np.array(photo.TONE) + [-3.0, 3.0, -2.0] - lab)  # (closed, the lids show this)
                lab += m[..., None] * ((np.array(photo.TONE) + [-1.0, 0.5, -3.0]) - lab) * 0.8
            # Where his head is shaved in the photographs (temples, behind the ears) the skin is dark and red.
            m = np.maximum(1 - sstep(0.0, 0.03, P[..., 2]), sstep(0.05, 0.062, np.abs(P[..., 0])) * sstep(1.635, 1.65, P[..., 1])) * head * (1 - self.ear_mask())
            lab += m[..., None] * (np.array(photo.TONE) + [-1.5, 0.5, 0.0] - lab) * 0.65
            m = self.ear_mask() * head
            lab[..., 1] += m * (15.0 - lab[..., 1]) * 0.5
        # Sun: face, neck, forearms and hands are browner than what a shirt covers.
        sun = np.clip(head + self.g['neck'] * 0.8 + self.g['farm'] * 0.8 + self.g['hand'] * 0.7, 0, 1)
        lab += sun[..., None] * [-1.2, -0.6, 1.2]
        # Large, slow shifts of tone, a mottling of a few millimetres (blood under the skin) and the pores.
        lab[..., 0] += 1.3 * fbm(P, 11, 3, 1) + 0.9 * fbm(P, 190, 2, 5)
        lab[..., 1] += 1.2 * fbm(P, 60, 3, 11) + 0.8 * vnoise(P, 260, 12)
        if face:
            q = self.head_local()
            oily = np.exp(-((np.abs(q[..., 0]) - 0.012) / 0.03) ** 2) * sstep(-0.07, -0.03, q[..., 1]) * (1 - sstep(0.03, 0.06, q[..., 1]))
            pore = sstep(0.3, 0.75, vnoise(P, 900, 61))
            lab[..., 0] -= (1.0 + 2.2 * oily) * pore * (1 - lip)
            lab[..., 0] += 0.7 * fbm(P, 520, 2, 62)
        # (The photographs' are large and red: a man's are small, flat and brown.)
        if not face:
            for c in self.nipples(lab):
                print('nipple', np.round(c, 3))
                d = np.linalg.norm(P - c, axis=-1)
                k = 1 - sstep(0.02, 0.032, d)
                lab += k[..., None] * (np.array(photo.TONE) + [0.5, 0.0, 0.0] - lab) * 0.94
                k = 1 - sstep(0.0065, 0.0105, d + 0.0012 * vnoise(P, 260, 31))
                lab += k[..., None] * [-8.5, 2.2, 0.5]
        col = photo.to_rgb(lab)
        # The lash line, and the fold of the lid over it.
        for e in (self.eyeL, self.eyeR):
            u = (P[..., 0] - e[0]) * np.sign(e[0])
            for dy, w, a in ((0.0052, 0.0011, 0.32), (0.0105, 0.0014, 0.1), (-0.0062, 0.0009, 0.18)):
                line = e[1] + dy * (1 - (np.clip(u + 0.001, -0.016, 0.018) / 0.0185) ** 2) - 0.0012
                m = np.exp(-((P[..., 1] - line) / w) ** 2) * (1 - sstep(0.012, 0.0175, np.abs(u + 0.001))) * (P[..., 2] > e[2]) * head
                col *= (1 - a * m)[..., None]
        # The line between the lips, and their fine cracks.
        qm = P - self.mouth
        m = np.exp(-((qm[..., 1] - 0.0004 - 6 * qm[..., 0] ** 2) / 0.0011) ** 2) * (1 - sstep(0.018, 0.027, np.abs(qm[..., 0]))) * sstep(-0.02, -0.005, qm[..., 2]) * head
        col *= (1 - 0.4 * m)[..., None]
        col *= (1 - 0.1 * lip * sstep(0.1, 0.6, vnoise(P * [1, 0.15, 1], 900, 21)))[..., None]
        # Under beard and hair the skin is only shaded a little: the hairs themselves are drawn on it,
        # one by one (in the face map), so the edges thin out like real ones and nothing looks painted.
        beard, scalp, brow = self.beard_mask(), self.scalp_mask(), self.brow_mask()
        dark = np.array([52, 36, 26]) / 255
        lay = lambda c, k, to: c * (1 - k[..., None]) + to * k[..., None]
        col = lay(col, np.clip(beard - 0.15, 0, 1) ** 1.5 * (0.45 if face else 0.7), dark * 1.25)
        col = lay(col, np.clip(self.beard_mask(wide=True), 0, 1) * 0.1, np.array([96, 74, 62]) / 255)
        col = lay(col, scalp ** 1.5 * 0.8, dark)
        col = lay(col, brow * (0.16 if face else 0.7), dark * 1.2)
        if face:
            col = lay(col, face['hairs'] * 0.75, dark)
            col = lay(col, face['beard'] * 0.8, dark * (1 + 0.35 * vnoise(P, 500, 45))[..., None])
            col = lay(col, face['brows'] * 0.95, dark * 0.7)
        # Moles.
        rng = np.random.default_rng(7)
        for k in range(26):
            vi = rng.integers(0, len(self.ctx['pos']))
            c = self.ctx['pos'][vi]
            if c[1] < 0.95:
                continue
            d = np.linalg.norm(P - c, axis=-1)
            r = rng.uniform(0.0012, 0.0024)
            m = (1 - sstep(r * 0.5, r, d)) * rng.uniform(0.25, 0.5)
            col = col * (1 - m[..., None]) + np.array([92, 58, 42]) / 255 * m[..., None]
        # Veins (subtle blue-green under the skin) on forearms, hands, biceps.
        vein = self.veins()[0]
        col = col * (1 - vein[..., None] * 0.1) + np.array([118, 122, 120]) / 255 * vein[..., None] * 0.1
        # Body hair: chest, happy trail, forearms, shins.
        if hair is not None:
            hc = np.array([38, 27, 20]) / 255
            col = col * (1 - hair[..., None] * 0.7) + hc * hair[..., None] * 0.7
        # The valleys between the muscles are a little darker and redder (their shape is in the normal map).
        if getattr(self, 'muscle', None) is not None:
            lo = sstep(0.0004, 0.005, -self.muscle)
            hi = np.clip(self.muscle / 0.004, 0, 1)
            col *= 1 - lo[..., None] * np.array([0.165, 0.2, 0.21]) + hi[..., None] * 0.04
        # Ambient occlusion in the folds.
        col *= (0.68 + 0.32 * ao)[..., None]
        return np.clip(col, 0, 1)

    def nipples(self, lab):
        """Where they are in the photographs: the middle of the red spot on either side of the chest."""
        P = self.P
        out = []
        for sg in (1, -1):
            m = self.mask & (np.abs(P[..., 0] - sg * 0.095) < 0.035) & (np.abs(P[..., 1] - 1.3) < 0.035) & (self.N[..., 2] > 0.3)
            w = np.clip(lab[..., 1][m] - np.median(lab[..., 1][m]) - 3.0, 0, None) ** 2
            out.append((P[m] * w[:, None]).sum(0) / w.sum())
        return out

    # -- relief ----------------------------------------------------------------------------------
    def veins(self):
        """A few branching superficial veins: forearm (cephalic/basilic), back of the hand, biceps."""
        P = self.P
        H = np.zeros(P.shape[:-1])
        for sg, side in ((1, 'L'), (-1, 'R')):
            el = self.JT[B['lowerArm' + side]]
            wr = self.JT[B['hand' + side]]
            sh = self.JT[B['upperArm' + side]]
            arm = np.clip(self.g['farm'] + self.g['hand'] + self.g['uarm'], 0, 1) * (np.sign(P[..., 0]) == sg)
            r = np.random.default_rng(3 if sg > 0 else 4)
            paths = []
            # Forearm, front and thumb side, wandering down to the wrist.
            for k in range(4):
                a0 = r.uniform(-0.6, 1.4)
                pts = []
                for i in range(7):
                    t = i / 6
                    ang = a0 + 0.5 * np.sin(t * 3 + k) + r.uniform(-0.12, 0.12)
                    rad = 0.036 - 0.012 * t
                    c = el + (wr - el) * (0.05 + 0.92 * t)
                    pts.append(c + np.array([sg * np.sin(ang) * rad * 0.7, 0, np.cos(ang) * rad]))
                paths.append(pts)
            # Back of the hand.
            for k in range(3):
                pts = []
                for i in range(5):
                    t = i / 4
                    c = wr + np.array([sg * 0.012, -0.075 * t, 0.006 + (k - 1) * 0.011 * (0.4 + t)])
                    pts.append(c + np.array([sg * 0.008, 0, 0]))
                paths.append(pts)
            # Biceps vein.
            pts = [sh + (el - sh) * t + np.array([sg * 0.012, 0, 0.042 - 0.008 * t]) for t in np.linspace(0.3, 1.0, 6)]
            paths.append(pts)
            for pts in paths:
                d, _ = poly_dist(P, pts)
                H += np.exp(-(d / 0.0024) ** 2) * arm
        H = np.clip(H, 0, 1)
        return H, H

    def relief(self):
        """Height field (metres) for the normal map."""
        P, N = self.P, self.N
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        ax = np.abs(x)
        torso = np.clip(self.g['torso'] + self.g['hips'], 0, 1)
        front = sstep(0.0, 0.35, N[..., 2])
        back = sstep(0.0, 0.35, -N[..., 2])
        H = np.zeros(x.shape)
        # Abs: soft rounded segments (staggered a little, as real ones are), lower belly, linea alba.
        abz = torso * front
        rows = [(1.247, 0.021, 0.031), (1.19, 0.023, 0.033), (1.134, 0.023, 0.034)]
        for i, (yc, hh, hw) in enumerate(rows):
            for sg in (1, -1):
                yy = yc + (0.005 if sg < 0 else 0) + 0.002 * np.sin(i * 2.1 + sg)
                xc = sg * (0.037 + 0.002 * i)
                e = (np.abs(x - xc) / hw) ** 2.6 + (np.abs(y - yy - 0.006 * ((x - xc) / hw) ** 2) / hh) ** 2.6
                H += 0.003 * np.exp(-1.6 * e) * abz
        e = (x / 0.075) ** 2 + ((y - 1.04) / 0.045) ** 2
        H += 0.0016 * np.exp(-1.4 * e) * abz
        H += -0.0016 * np.exp(-(x / 0.007) ** 2) * sstep(1.06, 1.1, y) * (1 - sstep(1.27, 1.3, y)) * abz
        # Outer edge of the six-pack (linea semilunaris) as a gentle valley into the obliques.
        semi = 0.083 + 0.01 * sstep(1.25, 1.06, y) - 0.015 * sstep(1.06, 0.97, y)
        H += -0.0014 * np.exp(-((ax - semi) / 0.011) ** 2) * abz * sstep(0.98, 1.04, y) * (1 - sstep(1.26, 1.3, y))
        # Pectoral lower edge and the sternum groove.
        pec = torso * front
        H += -0.0014 * np.exp(-(x / 0.007) ** 2) * sstep(1.27, 1.3, y) * (1 - sstep(1.40, 1.44, y)) * pec
        # (A straight, narrow line under a flat muscle, not a round shadow; faint towards the breastbone.)
        dy = y - pec_edge(ax)
        H += -0.0017 * np.exp(-(dy / np.where(dy > 0, 0.008, 0.015)) ** 2) * sstep(0.012, 0.05, ax) * (1 - sstep(0.125, 0.168, ax)) * pec
        # The upper head of the chest muscle parts from the lower one, from the breastbone out to the arm;
        # its fibres run out towards the shoulder.
        for sg in (1, -1):
            g, t = flat_groove(P, [[sg * 0.02, 1.375, 0.13], [sg * 0.08, 1.367, 0.14], [sg * 0.15, 1.378, 0.11]], 0.009, 0.0008)
            H += g * pec
        fib = np.sin(np.arctan2(y - 1.355, 0.225 - ax) * 75 + 1.5 * vnoise(P, 40, 23))
        H += 0.00004 * fib * pec * sstep(1.28, 1.3, y) * (1 - sstep(1.41, 1.44, y)) * sstep(0.02, 0.05, ax) * (1 - sstep(0.13, 0.16, ax))
        # Serratus: finger-shaped swells along the ribs under the armpits.
        for k in range(4):
            yy = 1.3 - k * 0.026
            for sg in (1, -1):
                c = np.array([sg * (0.142 - 0.004 * k), yy, 0.055])
                dd = (P - c)
                u = dd[..., 1] + 0.45 * (ax - 0.142)
                v = ax - (0.142 - 0.004 * k)
                e = (u / 0.009) ** 2 + (v / 0.022) ** 2
                H += 0.0013 * np.exp(-e) * torso * sstep(-0.3, 0.2, N[..., 2] + 0.1) * (np.sign(x) == sg)
        # Iliac furrows (V lines) from the hip bones towards the pubis.
        for sg in (1, -1):
            g, _ = groove(P, [[sg * 0.125, 1.03, 0.07], [sg * 0.085, 0.97, 0.1], [sg * 0.04, 0.9, 0.11]], 0.006, 0.0022)
            H += g * front
        # Clavicles.
        for sg in (1, -1):
            c0 = self.JT[B['clavL' if sg > 0 else 'clavR']]
            d, t = seg_dist(P, c0 + [sg * 0.018, 0.008, 0.035], c0 + [sg * 0.14, 0.02, 0.0])
            H += 0.0012 * np.exp(-(d / 0.007) ** 2) * front
            H += -0.0008 * np.exp(-((d - 0.012) / 0.005) ** 2) * front * (1 - sstep(c0[1] - 0.004, c0[1] + 0.022, y))
        # Deltoid separation from the chest and arm; biceps/triceps groove.
        for sg, side in ((1, 'L'), (-1, 'R')):
            sh = self.JT[B['upperArm' + side]]
            el = self.JT[B['lowerArm' + side]]
            onside = (np.sign(x) == sg)
            arm = np.clip(self.g['uarm'] + self.g['torso'] * 0.5, 0, 1) * onside
            g, _ = groove(P, [sh + [sg * 0.01, 0.03, 0.06], sh + [sg * 0.04, -0.08, 0.05], sh + [sg * 0.05, -0.13, 0.01]], 0.018, 0.0021)
            H += g * arm
            g, _ = groove(P, [sh + [sg * 0.02, 0.02, -0.06], sh + [sg * 0.045, -0.09, -0.05], sh + [sg * 0.055, -0.13, -0.01]], 0.018, 0.002)
            H += g * arm
            g, _ = groove(P, [sh + [sg * 0.058, -0.13, 0.0], el + [sg * 0.045, 0.03, 0.0]], 0.01, 0.0013)
            H += g * arm
            # Triceps horseshoe on the back of the arm.
            g, _ = groove(P, [sh + [sg * 0.02, -0.17, -0.048], sh + [sg * 0.035, -0.2, -0.05], sh + [sg * 0.05, -0.17, -0.045]], 0.006, 0.0012)
            H += g * arm
            # Forearm: brachioradialis groove.
            wr = self.JT[B['hand' + side]]
            fa = np.clip(self.g['farm'], 0, 1) * onside
            g, _ = groove(P, [el + [sg * 0.01, -0.02, 0.035], el + (wr - el) * 0.55 + [sg * 0.0, 0, 0.03]], 0.006, 0.0012)
            H += g * fa
        # Back: spine furrow between the erectors, scapula edges, lats.
        # The back: broad, soft forms (narrow lines there look like scars). The furrow of the spine between its
        # two cords, the muscles on and beside the shoulder blade, the long lats, and the diamond of the trapezius.
        bk = torso * back
        H += -0.0019 * np.exp(-(x / 0.015) ** 2) * sstep(0.98, 1.05, y) * (1 - sstep(1.42, 1.48, y)) * bk
        H += 0.0024 * np.exp(-((ax - 0.032) / 0.014) ** 2) * sstep(0.97, 1.03, y) * (1 - sstep(1.14, 1.26, y)) * bk
        for sg in (1, -1):
            on = sstep(-0.006, 0.01, x * sg) * bk
            H += 0.0026 * swell(P, sg * 0.118, 1.342, 0.052, 0.026, sg * 0.45) * on
            H += 0.0018 * swell(P, sg * 0.135, 1.296, 0.045, 0.02, sg * 0.5) * on
            H += 0.0016 * swell(P, sg * 0.047, 1.35, 0.024, 0.06, sg * 0.15) * on
            H += 0.002 * swell(P, sg * 0.1, 1.19, 0.034, 0.085, sg * -0.42) * on
            g, _ = flat_groove(P, curve([[sg * 0.15, 1.405], [sg * 0.095, 1.375], [sg * 0.055, 1.3], [sg * 0.03, 1.22], [sg * 0.01, 1.16]]), 0.02, 0.0013)
            H += g * on
            g, _ = flat_groove(P, curve([[sg * 0.15, 1.12], [sg * 0.11, 1.09], [sg * 0.07, 1.055], [sg * 0.05, 1.02]]), 0.018, 0.0011)
            H += g * on
            H += -0.0012 * swell(P, sg * 0.045, 1.005, 0.011, 0.011, 0) * on
        # Obliques: three slanting bands that slot into the ribs, and the edge of the rib cage.
        for sg in (1, -1):
            for k in range(3):
                a, b = [sg * 0.142, 1.165 - 0.036 * k, 0.03], [sg * 0.098, 1.12 - 0.036 * k, 0.09]
                g, _ = groove(P, [a, b], 0.006, 0.0011)
                H += g * torso * (np.sign(x) == sg)
            g, _ = groove(P, [[sg * 0.012, 1.268, 0.13], [sg * 0.06, 1.225, 0.12], [sg * 0.115, 1.175, 0.08]], 0.009, 0.0009)
            H += g * abz
        H *= MUSCLE
        self.muscle = H.copy()
        # Neck: sternocleidomastoid ridges and the Adam's apple.
        neck = np.clip(self.g['neck'] + self.g['head'] * 0.3, 0, 1)
        for sg in (1, -1):
            d, _ = seg_dist(P, [sg * 0.05, 1.6, 0.0], [sg * 0.018, 1.475, 0.07])
            H += 0.0016 * np.exp(-(d / 0.008) ** 2) * neck
        d = np.linalg.norm((P - [0, 1.535, 0.085]) * [1, 0.6, 1], axis=-1)
        H += 0.0015 * np.exp(-(d / 0.009) ** 2) * neck
        # Face: nasolabial folds, forehead lines, crow's feet, under-eye crease.
        head = np.clip(self.g['head'], 0, 1)
        for sg in (1, -1):
            g, _ = groove(P, [self.nose + [sg * 0.017, 0.002, -0.012], self.mouth + [sg * 0.03, 0.004, -0.012], self.mouth + [sg * 0.034, -0.014, -0.018]], 0.003, 0.0011)
            H += g * head
            e = self.eyeL if sg > 0 else self.eyeR
            for k in range(3):
                a = 0.3 * (k - 1)
                g, _ = groove(P, [e + [sg * 0.036, 0.004 + 0.008 * (k - 1), -0.01], e + [sg * (0.05), 0.006 + 0.012 * (k - 1) + a * 0.01, -0.022]], 0.0015, 0.00045)
                H += g * head
            g, _ = groove(P, [e + [-sg * 0.012, -0.016, 0.012], e + [sg * 0.006, -0.02, 0.013], e + [sg * 0.022, -0.016, 0.006]], 0.0018, 0.0006)
            H += g * head
        q = self.head_local()
        for k in range(3):
            yy = 0.042 + 0.011 * k
            fl = np.exp(-((q[..., 1] - yy - 0.004 * np.sin(q[..., 0] * 60 + k)) / 0.0018) ** 2) * (1 - sstep(0.03, 0.05, np.abs(q[..., 0])))
            H += -0.00035 * fl * head * sstep(0.05, 0.08, q[..., 2])
        # Knuckle creases and finger joint lines.
        hand = np.clip(self.g['hand'], 0, 1)
        H += -0.0001 * np.clip(np.abs(vnoise(P, 220, 51)) < 0.08, 0, 1) * hand
        # Veins raised.
        H += 0.0012 * self.veins()[0]
        # Pores and fine skin texture everywhere; finer, denser on the face.
        pore = vnoise(P, 1400, 61)
        H += -0.00012 * sstep(0.35, 0.8, pore) * (1 - 0.35 * head)
        H += 0.00006 * fbm(P, 600, 2, 71)
        # Lip vertical lines.
        lip = self.lip_mask()
        H += -0.00015 * (np.abs(np.sin(P[..., 0] * 900)) < 0.25) * lip
        return H


def body_hair(pt, M, scale=3):
    """Short dark body hairs drawn as strokes in UV space (supersampled), returned as coverage."""
    P, N, mask = pt.P, pt.N, M['mask']
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    ax = np.abs(x)
    torso = np.clip(pt.g['torso'] + pt.g['hips'], 0, 1)
    front = sstep(0.05, 0.4, N[..., 2])
    # Density per texel (hairs per texel-ish) and length (m).
    chest = np.exp(-((x / 0.06) ** 2 + ((y - 1.33) / 0.06) ** 2)) ** 1.3 * front * torso * (1 - sstep(1.4, 1.44, y))
    chest += 0.4 * np.exp(-((ax - 0.09) ** 2 / 0.025 ** 2 + ((y - 1.295) / 0.03) ** 2)) * front * torso
    trail = np.exp(-(x / (0.012 + 0.012 * sstep(1.0, 0.92, y))) ** 2) * sstep(0.9, 0.96, y) * (1 - sstep(1.24, 1.28, y)) * front * torso
    belly = 0.06 * front * torso * sstep(0.93, 1.0, y) * (1 - sstep(1.1, 1.2, y))
    lat = sstep(0.0, 0.5, N[..., 0] * np.sign(x))
    farm = np.clip(pt.g['farm'], 0, 1) * (0.2 + 0.8 * lat) * sstep(0.87, 0.9, y)
    hand = np.clip(pt.g['hand'], 0, 1) * lat * sstep(0.84, 0.88, y) * 0.5
    uarm = np.clip(pt.g['uarm'], 0, 1) * 0.0
    leg = np.clip(pt.g['leg'], 0, 1) * sstep(0.08, 0.15, y) * (1 - sstep(0.55, 0.62, y)) * 0.7
    dens = 1.4 * chest + 0.9 * trail + belly + 0.55 * farm + 0.3 * hand + uarm + 0.5 * leg
    dens = dens * mask * (0.6 + 0.4 * sstep(-0.3, 0.6, fbm(P, 25, 2, 91)))
    S = mask.shape[0]
    cand = np.argwhere(mask)
    r = np.random.default_rng(11)
    pick = cand[r.random(len(cand)) < np.clip(dens[mask] * 0.11, 0, 1)]
    img = Image.new('L', (S * scale, S * scale), 0)
    d = ImageDraw.Draw(img)
    Tu, Tv = M['Tu'], M['Tv']
    for (row, col) in pick:
        p = P[row, col]
        if pt.g['farm'][row, col] + pt.g['leg'][row, col] + pt.g['hand'][row, col] > 0.5:
            # (Long and fine, lying across the arm: short thick ones look like freckles.)
            f = np.array([0.0, -1.0, -0.55 if pt.g['farm'][row, col] > 0.5 else 0.0]); L = r.uniform(0.008, 0.015); thin = 0.55
        elif trail[row, col] > 0.3:
            f = np.array([-p[0] * 20, -1.0, 0.0]); L = r.uniform(0.006, 0.011); thin = 0.85
        else:
            f = np.array([np.sign(p[0]) * 0.55 + r.normal(0, 0.35), -1.0, 0.0]); L = r.uniform(0.006, 0.013); thin = 0.85
        f = f + r.normal(0, 0.18, 3)
        n = N[row, col]
        f = f - n * (f @ n)
        nf = np.linalg.norm(f)
        if nf < 1e-6:
            continue
        f = f / nf * L
        A = np.stack([Tu[row, col], Tv[row, col]], axis=1)
        duv, *_ = np.linalg.lstsq(A, f, rcond=None)
        if not np.all(np.isfinite(duv)) or np.hypot(*duv) > 40:
            continue
        x0, y0 = (col + 0.5) * scale, (row + 0.5) * scale
        bend = r.normal(0, 0.18)
        mx = x0 + duv[0] * scale * 0.5 - duv[1] * scale * bend
        my = y0 + duv[1] * scale * 0.5 + duv[0] * scale * bend
        x1, y1 = x0 + duv[0] * scale, y0 + duv[1] * scale
        v = int(r.uniform(90, 210) * thin)
        d.line([(x0, y0), (mx, my), (x1, y1)], fill=v, width=1)
    a = np.asarray(img.resize((S, S), Image.LANCZOS), dtype=np.float32) / 255
    return np.clip(a * 1.5, 0, 1)


def height_to_normal(H, M, strength=1.0):
    """Tangent-space normal map from a height field in metres, using each texel's world size."""
    dx = np.gradient(H, axis=1)
    dy = np.gradient(H, axis=0)
    lu = np.linalg.norm(M['Tu'], axis=-1)
    lv = np.linalg.norm(M['Tv'], axis=-1)
    lu[lu < 1e-6] = 1; lv[lv < 1e-6] = 1
    nx = -dx / lu * strength
    ny = -dy / lv * strength
    nz = np.ones_like(H)
    n = np.stack([nx, ny, nz], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n


def vertex_ao(pos, nrm, tris, rays=64, voxel=0.008, reach=0.22):
    """Ambient occlusion per vertex by marching rays through a voxelised copy of the body."""
    lo = pos.min(0) - 0.05
    dims = np.ceil((pos.max(0) + 0.05 - lo) / voxel).astype(int)
    occ = np.zeros(dims, dtype=bool)
    # Fill the surface by sampling each triangle.
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    for u, v in [(i / 6, j / 6) for i in range(7) for j in range(7 - i)]:
        p = a + (b - a) * u + (c - a) * v
        ix = ((p - lo) / voxel).astype(int)
        occ[ix[:, 0], ix[:, 1], ix[:, 2]] = True
    r = np.random.default_rng(1)
    d = r.normal(size=(rays, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    ao = np.zeros(len(pos))
    wsum = np.zeros(len(pos))
    steps = np.arange(2.5, reach / voxel)
    for k in range(rays):
        dd = d[k]
        cos = nrm @ dd
        dirv = np.where(cos[:, None] < 0, dd - 2 * cos[:, None] * nrm, dd)  # reflect into the hemisphere
        w = np.abs(cos)
        hit = np.zeros(len(pos), dtype=bool)
        for s in steps:
            p = pos + nrm * voxel * 1.5 + dirv * s * voxel
            ix = ((p - lo) / voxel).astype(int)
            ok = np.all((ix >= 0) & (ix < dims), axis=1)
            h = np.zeros(len(pos), dtype=bool)
            h[ok] = occ[ix[ok, 0], ix[ok, 1], ix[ok, 2]]
            hit |= h
        ao += w * hit
        wsum += w
    ao = 1 - ao / wsum
    return np.clip(ao, 0, 1)


def main():
    z = np.load(os.path.join(OUT, 'ctx.npz'))
    ctx = {k: z[k] for k in z.files}
    M = maps(ctx)
    pt = Painter(ctx, M)
    mask = M['mask']
    os.makedirs(os.path.join(OUT, 'tex'), exist_ok=True)
    # AO per vertex, interpolated into the texture.
    # (BODY=1: only the trunk and limbs again, with the last shadows and face map: for trying things out.)
    quick = bool(os.environ.get('BODY'))
    ao_v = np.load(os.path.join(OUT, 'ao_v.npy')) if quick else vertex_ao(ctx['pos'], ctx['nrm'], ctx['tris'])
    np.save(os.path.join(OUT, 'ao_v.npy'), ao_v)
    from face import paint
    from multiprocessing import Process
    face = Process(target=paint, args=(ctx, ao_v))  # (the face map has nothing to do with the body's)
    if not quick:
        face.start()
    vt, ttris, tris = ctx['vt'], ctx['ttris'], ctx['tris']
    px = np.stack([vt[ttris][..., 0] * SIZE, (1 - vt[ttris][..., 1]) * SIZE], axis=-1)
    ao, _, _ = raster(px, ao_v[tris][..., None], SIZE)
    ao = ao[..., 0]
    ao[~mask] = 1
    hair = body_hair(pt, M)
    Image.fromarray((hair * 255).astype(np.uint8)).save(os.path.join(OUT, 'tex', 'body_hair.png'))
    H = pt.relief()
    col = pt.albedo(ao, hair)
    col, _ = dilate(col.astype(np.float32), mask, 12)
    Image.fromarray((col * 255).astype(np.uint8)).save(os.path.join(OUT, 'tex', 'skin_albedo.png'))
    # (The relief goes on past the edge of each piece: dropping to nothing there drew the seams on the skin.)
    H[~mask] = 0
    H = dilate(H[..., None].astype(np.float32), mask, 3)[0][..., 0]
    n = height_to_normal(H, M)
    n[~mask] = [0, 0, 1]
    n, _ = dilate(n.astype(np.float32), mask, 12)
    Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(OUT, 'tex', 'skin_normal.png'))
    import micro
    micro.main()
    # Roughness: oilier T-zone and lips, drier palms and elbows.
    rough = 0.52 + 0.05 * fbm(pt.P, 40, 2, 81) + 0.05 * np.clip(-pt.muscle / 0.003, 0, 1)
    q = pt.head_local()
    tz = np.clip(pt.g['head'], 0, 1) * (np.exp(-(q[..., 0] / 0.02) ** 2) * sstep(-0.04, 0.0, q[..., 1]) + np.exp(-(np.linalg.norm(pt.P - pt.nose - [0, 0.015, 0.01], axis=-1) / 0.015) ** 2))
    rough -= 0.12 * np.clip(tz, 0, 1)
    rough -= 0.05 * pt.lip_mask()
    rough += 0.15 * pt.beard_mask() + 0.2 * pt.scalp_mask()
    rough = np.clip(rough, 0.3, 0.9)
    rough[~mask] = 0.6
    r3 = np.stack([ao, rough, np.zeros_like(rough)], axis=-1).astype(np.float32)
    r3, _ = dilate(r3, mask, 12)
    Image.fromarray((r3 * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, 'tex', 'skin_orm.png'))
    if not quick:
        face.join()
    if not quick and face.exitcode:
        raise SystemExit('the face map failed')
    print('textures written')


if __name__ == '__main__' and not os.environ.get('CLOTH'):
    main()


# ------------------------------------------------------------------------------------------ cloth
def cloth(size=1024):
    """Clothing detail in the body's UV layout (garments are shells of the body and share its UVs):
    cloth_detail.jpg  R: shading (denim fades on the legs x fold occlusion), G: trouser seams and
                      stitching, B: top seams; cloth_normal.jpg: folds, creases and weave."""
    global SIZE
    z = np.load(os.path.join(OUT, 'ctx.npz'))
    ctx = {k: z[k] for k in z.files}
    M = maps(ctx)
    pt = Painter(ctx, M)
    P, N = pt.P, pt.N
    x, y, zz = P[..., 0], P[..., 1], P[..., 2]
    ax = np.abs(x)
    sg = np.sign(x)
    g = pt.g
    leg = np.clip(g['leg'] + g['hips'] * 0.7, 0, 1)
    front = sstep(-0.1, 0.4, N[..., 2])
    backs = sstep(-0.1, 0.4, -N[..., 2])
    lat = sstep(0.1, 0.6, N[..., 0] * sg)
    med = sstep(0.1, 0.6, -N[..., 0] * sg)
    JT = pt.JT
    kneeY = JT[B['lowerLegL']][1]
    H = np.zeros(x.shape)
    # Ankle stacking: wavy rings bunched above the shoe.
    ph = np.arctan2(x - sg * 0.096, zz)
    for k in range(5):
        yy = 0.105 + k * 0.028 + 0.008 * np.sin(ph * 2 + k * 1.7)
        H += 0.0022 * np.exp(-((y - yy) / 0.0065) ** 2) * leg * (y < 0.27)
    # Knee: soft horizontal folds at the front, sharp creases behind.
    for k in range(4):
        yy = kneeY + (k - 1.5) * 0.035 + 0.01 * np.sin(ph * 3 + k)
        H += 0.0012 * np.exp(-((y - yy) / 0.009) ** 2) * leg * front
        H += -0.0016 * np.exp(-((y - yy - 0.01) / 0.005) ** 2) * leg * backs * (np.abs(y - kneeY) < 0.08)
    # Crotch whiskers: diagonal creases from the crotch out across the upper thighs.
    for k in range(5):
        for s2 in (1, -1):
            a = np.array([s2 * 0.02, 0.86 - k * 0.012, 0.1])
            b2 = np.array([s2 * (0.1 + 0.012 * k), 0.84 + 0.035 * (k - 2) * 0.4 + 0.03, 0.11])
            d, t = seg_dist(P, a, b2)
            H += -0.0012 * np.exp(-(d / 0.0035) ** 2) * leg * front * (1 - t * 0.6)
    # Seat and behind the knee: a few long diagonal folds.
    for k in range(3):
        for s2 in (1, -1):
            d, t = seg_dist(P, [s2 * 0.05, 0.84 - k * 0.04, -0.08], [s2 * 0.14, 0.7 - k * 0.05, -0.06])
            H += -0.0008 * np.exp(-(d / 0.005) ** 2) * leg * backs
    # Arms: elbow rings and wrist bunching (sleeves); armpit radiating folds; waist folds.
    arm = np.clip(g['uarm'] + g['farm'], 0, 1)
    for side in ('L', 'R'):
        el = JT[B['lowerArm' + side]]
        wr = JT[B['hand' + side]]
        on = (np.sign(x) == (1 if side == 'L' else -1))
        a2 = np.arctan2(x - el[0], zz - el[2])
        for k in range(4):
            yy = el[1] + (k - 1.5) * 0.028 + 0.008 * np.sin(a2 * 2 + k)
            H += 0.0012 * np.exp(-((y - yy) / 0.006) ** 2) * arm * on
        for k in range(4):
            yy = wr[1] + 0.03 + k * 0.022 + 0.006 * np.sin(a2 * 2 + k * 2)
            H += 0.0011 * np.exp(-((y - yy) / 0.006) ** 2) * arm * on * (y < wr[1] + 0.12)
        ap = JT[B['upperArm' + side]] + np.array([0, -0.07, 0])
        for k in range(5):
            ang = -0.9 + k * 0.45
            dirv = np.array([-np.sign(ap[0]) * np.cos(ang) * 0.12, -np.abs(np.sin(ang)) * 0.12 - 0.02, 0])
            d, t = seg_dist(P * [1, 1, 0.4], ap * [1, 1, 0.4], (ap + dirv) * [1, 1, 0.4])
            H += -0.0009 * np.exp(-(d / 0.004) ** 2) * (1 - t) * np.clip(g['torso'] + g['uarm'], 0, 1) * on
    torso = np.clip(g['torso'] + g['hips'] * 0.5, 0, 1)
    for k in range(4):
        yy = 1.0 + k * 0.03 + 0.008 * np.sin(x * 40 + k)
        H += 0.0009 * np.exp(-((y - yy) / 0.007) ** 2) * torso * (y < 1.12)
    # Fine weave everywhere.
    H += 0.00006 * vnoise(P, 2500, 3) + 0.00004 * fbm(P, 900, 2, 4)
    # Shading: fold occlusion from the height, denim fades on the thighs, knees and seat.
    Hs = np.clip(-H / 0.002, 0, 1)
    fade = 0.5 + 0.18 * leg * front * np.exp(-((y - 0.72) / 0.12) ** 2) * np.exp(-((ax - 0.1) / 0.06) ** 2)
    fade += 0.12 * leg * front * np.exp(-((y - kneeY) / 0.05) ** 2) + 0.1 * leg * backs * np.exp(-((y - 0.86) / 0.06) ** 2)
    fade += 0.05 * fbm(P, 30, 3, 5) * leg + 0.025 * fbm(P, 300, 2, 6)
    shade = np.clip(fade - 0.28 * Hs, 0, 1)
    # Trouser seams: outseam, inseam, front pockets, coin pocket, fly, yoke, back pockets, waistband.
    seams = np.zeros(x.shape)

    def stitch(pts, w=0.0012, dash=True, double=0.0):
        d, t = poly_dist(P, pts)
        L = sum(np.linalg.norm(np.subtract(pts[i + 1], pts[i])) for i in range(len(pts) - 1))
        line = np.exp(-(d / w) ** 2)
        if double:
            line = np.maximum(line, np.exp(-((d - double) / w) ** 2))
        if dash:
            line *= (np.sin(t * L / 0.003 * np.pi) > -0.2)
        return line

    for s2 in (1, -1):
        leg_s = leg * (np.sign(x) == s2)
        # Outseam along the side of the leg, inseam on the inside.
        hipx = 0.155
        seams = np.maximum(seams, np.exp(-((ph * s2 - 1.57) / 0.04) ** 2) * leg_s * lat * (y < 0.98) * 0.25)
        seams = np.maximum(seams, np.exp(-((ph * s2 + 1.57) / 0.05) ** 2) * leg_s * med * (y < 0.84) * 0.45)
        seams = np.maximum(seams, stitch([[s2 * 0.05, 0.985, 0.12], [s2 * 0.085, 0.93, 0.115], [s2 * 0.13, 0.91, 0.095]], double=0.003) * leg_s * front)
        seams = np.maximum(seams, stitch([[s2 * 0.075, 0.975, 0.12], [s2 * 0.08, 0.955, 0.12], [s2 * 0.105, 0.95, 0.11]]) * leg_s * front * 0.8)
        seams = np.maximum(seams, stitch([[s2 * 0.0, 0.9, -0.11], [s2 * 0.15, 0.94, -0.07]], double=0.003) * leg_s * backs)
        for (a, b2) in (([s2 * 0.03, 0.89, -0.12], [s2 * 0.03, 0.8, -0.12]), ([s2 * 0.13, 0.9, -0.09], [s2 * 0.12, 0.8, -0.1]),
                        ([s2 * 0.03, 0.8, -0.12], [s2 * 0.08, 0.78, -0.12]), ([s2 * 0.08, 0.78, -0.12], [s2 * 0.12, 0.8, -0.1])):
            seams = np.maximum(seams, stitch([a, b2], double=0.003) * leg_s * backs)
    seams = np.maximum(seams, stitch([[0.012, 0.985, 0.125], [0.014, 0.9, 0.12], [0.0, 0.875, 0.115]], double=0.003) * leg * front)
    # (The waistband's stitching follows the garment's own edge, drawn in the game's shader.)
    # Top seams: shoulder, side seams, armholes, sleeve hems, collar line, placket.
    tops = np.zeros(x.shape)
    for side, s2 in (('L', 1), ('R', -1)):
        sh = JT[B['upperArm' + side]]
        tops = np.maximum(tops, stitch([[s2 * 0.06, 1.505, 0.0], [sh[0] + s2 * 0.03, sh[1] + 0.06, 0.0]], dash=False) * 0.8)
        d = np.linalg.norm((P - (sh + [s2 * 0.0, -0.02, 0])) * [1.4, 1, 1], axis=-1)
        tops = np.maximum(tops, np.exp(-((d - 0.075) / 0.0015) ** 2) * 0.7 * (np.sign(x) == s2))
        tops = np.maximum(tops, np.exp(-((ph * s2 - 1.57) / 0.05) ** 2) * torso * lat * 0.6)
    tops = np.maximum(tops, stitch([[0, 1.43, 0.12], [0.0, 1.05, 0.13]], dash=False, double=0.016) * torso * front * 0.6)
    os.makedirs(os.path.join(OUT, 'tex'), exist_ok=True)
    mask = M['mask']
    det = np.stack([shade, np.clip(seams, 0, 1), np.clip(tops, 0, 1)], -1).astype(np.float32)
    det[~mask] = [0.5, 0, 0]
    det, _ = dilate(det, mask, 10)
    Image.fromarray((det * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(os.path.join(OUT, 'tex', 'cloth_detail.png'))
    H[~mask] = 0
    n = height_to_normal(H, M)
    n[~mask] = [0, 0, 1]
    n, _ = dilate(n.astype(np.float32), mask, 10)
    Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS).save(os.path.join(OUT, 'tex', 'cloth_normal.png'))
    print('cloth textures written')


if __name__ == '__main__' and os.environ.get('CLOTH'):
    cloth()
