"""Stage 4: hair cards. Layered alpha-tested strand cards for the messy swept-back hair, the full
beard and moustache, the eyebrows and the lashes, grown along flow fields over the body surface,
plus the strand atlas they sample."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
AW = 1024

# Atlas regions (pixels): name -> (x0, y0, w, h, count); strips laid side by side, root at the top.
REG = {
    'long': (0, 0, 1024, 832, 10),
    'brow': (0, 832, 1024, 96, 8),
    'lash': (0, 928, 1024, 96, 1),
}
LOOSE = 0   # strands hanging over the forehead
HAIR_RGB = np.array([50, 36, 27])


def strip_uv(name, k):
    x0, y0, w, h, n = REG[name]
    sw = w / n
    k = k % n
    return (x0 + k * sw) / AW, y0 / AW, (x0 + (k + 1) * sw) / AW, (y0 + h) / AW


def atlas(seed=3):
    """RGBA strand atlas: clumps of tapered strands, darker at the roots, warm lighter strands."""
    S = 2
    img = Image.new('RGBA', (AW * S, AW * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = np.random.default_rng(seed)

    def strands(x0, y0, w, h, n, curl, width, lmin, spread_tip, dark=1.0):
        for _ in range(n):
            cx = np.clip(r.normal(0.5, 0.24), 0.04, 0.96) * w
            L = h * r.uniform(lmin, 1.0) * (1 - 0.5 * abs(cx / w - 0.5))
            ph = r.uniform(0, 6.28)
            amp = curl * w * r.uniform(0.3, 1.0)
            wav = r.uniform(0.6, 1.6)
            drift = r.normal(0, spread_tip) * w
            base = HAIR_RGB * r.uniform(0.6, 1.25) * dark
            if r.random() < 0.18:
                base = base + np.array([36, 25, 14]) * r.uniform(0.4, 1.0)
            pts = []
            steps = 18
            for i in range(steps + 1):
                t = i / steps
                x = cx + amp * np.sin(ph + t * wav * 3.0) * t + drift * t * t
                y = 4 + t * (L - 6)
                pts.append((x0 * S + x * S, y0 * S + y * S))
            for i in range(steps):
                t = i / steps
                col = base * (0.62 + 0.62 * t)
                a = int(255 * (1 - 0.75 * max(0, t - 0.55) / 0.45))
                wd = max(1, int(round(width * S * (1 - 0.55 * t))))
                d.line([pts[i], pts[i + 1]], fill=(int(min(255, col[0])), int(min(255, col[1])), int(min(255, col[2])), a), width=wd)

    def lock(x0, y0, w, h, n, curl):
        """A tuft: loose dark hairs underneath, and over them a few locks, each of its own shade, whose
        hairs draw together towards the tip. (Even hairs side by side blur into a flat shard.)"""
        strands(x0, y0, w, h * 0.8, 34, curl, 0.9, 0.3, 0.2, dark=0.5)
        order = r.permutation(n)
        for j in order:
            at = (j + 0.5 + r.normal(0, 0.25)) / n * w
            size = 0.62 * w / n
            tone = r.uniform(0.66, 1.12)
            warm = np.array([14, 8, 4]) * r.uniform(0, 1)
            L0 = h * r.uniform(0.6, 1.0) * (1 - 0.35 * abs(at / w - 0.5))
            ph, wav, amp, drift = r.uniform(0, 6.28), r.uniform(0.6, 1.5), curl * w * r.uniform(0.4, 1.0), r.normal(0, 0.13) * w
            for _ in range(17):
                off = r.normal(0, 0.55) * size
                L = L0 * r.uniform(0.72, 1.0)
                up = r.uniform(0, 0.09) * h  # (they do not all start at one line)
                base = np.clip(HAIR_RGB * tone * r.uniform(0.8, 1.22) + warm, 0, 255)
                close = r.uniform(0.3, 0.75)
                pts = []
                for i in range(19):
                    t = i / 18
                    x = at + off * (1 - close * t ** 1.3) + amp * np.sin(ph + t * wav * 3.0) * t + drift * t * t
                    pts.append(((x0 + np.clip(x, 1, w - 1)) * S, (y0 + 4 + up + t * max(L - up - 6, 4)) * S))
                for i in range(18):
                    t = i / 18
                    c = np.clip(base * (0.62 + 0.5 * t), 0, 255)
                    d.line([pts[i], pts[i + 1]], fill=(int(c[0]), int(c[1]), int(c[2]), int(255 * (1 - 0.5 * max(0, t - 0.7) / 0.3))),
                           width=max(1, int(round(1.05 * S * (1 - 0.5 * t)))))

    for name, (x0, y0, w, h, n) in REG.items():
        sw = w / n
        for k in range(n):
            xx = x0 + k * sw
            if name == 'long':
                lock(xx, y0, sw, h, 5 + k % 3, 0.1 + 0.05 * (k % 3))
            elif name == 'brow':
                strands(xx, y0, sw, h, 38, 0.1, 0.9, 0.55, 0.2, dark=0.85)
            else:
                # Lashes: curved, dark, root at the top of the strip.
                for _ in range(160):
                    cx = r.uniform(0.02, 0.98) * w
                    L = h * r.uniform(0.55, 0.95)
                    bend = r.uniform(0.08, 0.2) * h
                    pts = [(cx * S + bend * S * (t * t), (y0 + 2 + t * L) * S) for t in np.linspace(0, 1, 8)]
                    d.line(pts, fill=(22, 16, 13, 235), width=2 * S // 2 + 1)
    img = img.resize((AW, AW), Image.LANCZOS)
    a = np.array(img).astype(np.float32)
    # Fill colour under transparent texels so mip-maps don't fringe dark/black.
    rgb = a[..., :3]
    al = a[..., 3:] / 255
    blur = np.array(Image.fromarray(np.clip(rgb * al, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(np.float32)
    wb = np.array(Image.fromarray((al[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(np.float32)[..., None] / 255
    fill = np.where(wb > 1e-3, blur / np.maximum(wb, 1e-3), HAIR_RGB)
    # Pillow resizes RGBA with premultiplied alpha internally and returns straight colour, so the
    # strand colour is used as is (dividing by alpha again brightened the soft edges into light fringes).
    rgb = np.where(al > 0.02, rgb, fill)
    out = np.concatenate([np.clip(rgb, 0, 255), a[..., 3:]], axis=-1).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


class Surf:
    def __init__(self, pos, nrm, acc):
        self.pos, self.nrm, self.acc = pos, nrm, acc
        self.tree = cKDTree(pos)

    def near(self, p, k=6):
        d, i = self.tree.query(p, k=k)
        w = 1 / (d + 1e-4)
        w /= w.sum(axis=-1, keepdims=True)
        sp = (self.pos[i] * w[..., None]).sum(-2)
        sn = (self.nrm[i] * w[..., None]).sum(-2)
        sn /= np.linalg.norm(sn, axis=-1, keepdims=True)
        return sp, sn, i[..., 0]


class Cards:
    def __init__(self):
        self.P, self.N, self.UV, self.W, self.I = [], [], [], [], []
        self.T = []
        self.n = 0

    def ribbon(self, centers, normals, sides, widths, uvrect, vidx, surf):
        """A card strip along centers (k,3): normals for shading, sides = unit width direction."""
        k = len(centers)
        u0, v0, u1, v1 = uvrect
        base = self.n
        for i in range(k):
            t = i / (k - 1)
            for s in (-1, 1):
                self.P.append(centers[i] + sides[i] * widths[i] * 0.5 * s)
                self.N.append(normals[i])
                self.UV.append([u0 if s < 0 else u1, v0 + (v1 - v0) * t])
                self.I.append(vidx)
                self.n += 1
        for i in range(k - 1):
            a = base + i * 2
            self.T += [[a, a + 1, a + 3], [a, a + 3, a + 2]]

    def arrays(self, acc):
        P = np.array(self.P); N = np.array(self.N); UV = np.array(self.UV)
        T = np.array(self.T)
        I = np.array(self.I)
        return P, N, UV, T, acc[I]


def grow(surf, root, flow_fn, length, nseg, lift_fn, rnd, wild=0.0):
    """Walk from a root along the flow field over the surface; returns centres and surface normals."""
    sp, sn, _ = surf.near(root[None])
    p = sp[0]
    n = sn[0]
    pts, nrms = [], []
    step = length / nseg
    cur = p.copy()
    jitter = rnd.normal(0, 1, 3)
    for i in range(nseg + 1):
        t = i / nseg
        sp, sn, _ = surf.near(cur[None])
        s0, n0 = sp[0], sn[0]
        pts.append(s0 + n0 * lift_fn(t))
        nrms.append(n0)
        f = flow_fn(s0, n0, t) + wild * (jitter * np.sin(t * 3 + jitter[0]) * 0.6)
        f = f - n0 * (f @ n0)
        nf = np.linalg.norm(f)
        if nf < 1e-6:
            f = np.cross(n0, [1, 0, 0]); nf = np.linalg.norm(f)
        cur = s0 + f / nf * step + n0 * 0.004
    return np.array(pts), np.array(nrms)


def sides_for(pts, nrms, twist):
    d = np.gradient(pts, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    s = np.cross(nrms, d)
    s /= np.linalg.norm(s, axis=1, keepdims=True)
    out = []
    for i in range(len(pts)):
        a = twist * i / max(1, len(pts) - 1)
        out.append(s[i] * np.cos(a) + nrms[i] * np.sin(a))
    return np.array(out)


def sample_region(pos, tris, weight, count, rnd):
    """Random points on the triangles, density by per-vertex weight."""
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) * 0.5
    w = weight[tris].mean(axis=1) * area
    if w.sum() <= 0:
        return np.zeros((0, 3))
    k = rnd.choice(len(tris), size=count, p=w / w.sum())
    u, v = rnd.random(count), rnd.random(count)
    m = u + v > 1
    u[m], v[m] = 1 - u[m], 1 - v[m]
    return a[k] + (b[k] - a[k]) * u[:, None] + (c[k] - a[k]) * v[:, None]


def build_cards(ctx, painter_cls, hat=False, seed=5):
    pos, nrm, tris, acc = ctx['pos'], ctx['nrm'], ctx['tris'], ctx['acc']
    from rig import B
    names = ['head', 'neck', 'torso', 'hips', 'uarm', 'farm', 'hand', 'leg', 'foot']
    groups = {'head': ['head'], 'neck': ['neck'], 'torso': ['chest', 'spine3', 'spine2', 'spine', 'clavL', 'clavR'],
              'hips': ['hips'], 'uarm': ['upperArmL', 'upperArmR'], 'farm': ['lowerArmL', 'lowerArmR'],
              'hand': ['handL', 'handR', 'fingersL', 'fingersR', 'thumbL', 'thumbR',
                       'indexL', 'indexR', 'index2L', 'index2R', 'fingers2L', 'fingers2R', 'thumb2L', 'thumb2R'],
              'leg': ['upperLegL', 'upperLegR', 'lowerLegL', 'lowerLegR'], 'foot': ['footL', 'footR', 'toeL', 'toeR']}
    G = np.stack([acc[:, [B[n] for n in groups[k]]].sum(1) for k in names], axis=1)
    pt = painter_cls(ctx, {'P': pos, 'N': nrm, 'G': G, 'mask': np.ones(len(pos), bool), 'names': np.array(names)})
    surf = Surf(pos, nrm, acc)
    rnd = np.random.default_rng(seed)
    hair, face = Cards(), Cards()
    hc = np.array([0.0, (pt.eyeL[1] + pt.eyeR[1]) / 2 + 0.01, 0.025])

    # ------------------------------------------------------------------ scalp hair
    scalp = pt.scalp_mask()
    hatk = 0.35 if hat else 1.0

    def flow(p, n, t):
        """Swept back and a little to one side on top, down behind the ears and at the nape."""
        q = p - hc
        back = np.clip(-q[2] / 0.09, 0, 1)
        side = np.clip((abs(q[0]) - 0.03) / 0.04, 0, 1)
        f = np.array([0.35 * (1 - side), 0.0, -1.0]) * (1 - 0.65 * back) + np.array([0, -1.0, 0]) * (0.1 + 1.3 * back + 0.75 * side)
        if q[2] > 0.04 and q[1] > 0.02:
            f += np.array([0.3, 0.3 * (1 - t), 0])   # (the front rises before it falls back)
        return f

    def on_ear(p):
        return abs(p[0]) > 0.06 and p[1] < 1.657 and 0.004 < p[2] < 0.07

    # An under layer lying close, a full layer, and loose locks that break the outline.
    layers = [(560, 0.007, 0.012, (0.05, 0.08), 0.12), (470, 0.010, 0.019, (0.06, 0.095), 0.22), (130, 0.012, 0.024, (0.05, 0.08), 0.42)]
    temple = np.clip((np.abs(pos[:, 0]) - 0.03) / 0.01, 0, 1) * np.clip((pos[:, 2] - hc[2] - 0.03) / 0.01, 0, 1)
    roots_all = sample_region(pos, tris, np.clip(scalp - 0.35 - 0.6 * temple, 0, 1) * (pt.g['head'] > 0.5), 3000, rnd)
    for li, (cnt, h0, h1, (lmin, lmax), wild) in enumerate(layers):
        for root in roots_all[rnd.choice(len(roots_all), size=cnt, replace=False)]:
            q = root - hc
            high = np.clip((q[1] - 0.025) / 0.055, 0, 1)      # 0 at the sides and nape, 1 on top
            if hat and q[1] > -0.005:
                continue
            if li == 2 and high < 0.35:
                continue
            # (At the temples a lock would lie across the skin.)
            if q[2] > 0.035 and abs(q[0]) > 0.036:
                L_ = 0.55
            else:
                L_ = 1.0
            L = L_ * rnd.uniform(lmin, lmax) * (0.38 + 0.62 * high)
            vol = (0.3 + 0.7 * high) * (1 + 0.45 * np.clip(q[2] / 0.09, 0, 1) * high)
            hh0, hh1 = h0 * hatk * vol, h1 * hatk * vol
            lift = lambda t, a=hh0, b=hh1: 0.002 + (a + (b - a) * np.sin(min(1, t * 1.3) * np.pi / 2)) * min(1, 0.25 + t * 3) - 1.1 * (b - a) * max(0, t - 0.55)
            pts, nrms = grow(surf, root, flow, L, 6, lift, rnd, wild=wild)
            if any(on_ear(p) for p in pts):
                continue
            # (Nothing lies loose on the forehead, below the hairline.)
            if any(p[2] > 0.09 and p[1] < np.interp(p[2], [0.09, 0.11, 0.13, 0.15], [1.684, 1.7, 1.71, 1.712]) for p in pts):
                continue
            sd = sides_for(pts, nrms, rnd.normal(0, 0.2 + 0.25 * li))
            w0 = rnd.uniform(0.008, 0.0125) * (0.7 + 0.3 * high)
            widths = w0 * (1 - 0.5 * np.linspace(0, 1, len(pts)) ** 1.5)
            _, _, vi = surf.near(root[None])
            hair.ribbon(pts, nrms, sd, widths, strip_uv('long', rnd.integers(0, 10)), vi[0], surf)
    # A few loose strands over the forehead (as in the reference), not under a hat.
    if not hat:
        for k in range(LOOSE):
            x0 = rnd.uniform(-0.04, 0.015)
            root = np.array([x0, 1.73, 0.105])
            ff = lambda p, n, t, sx=rnd.uniform(0.3, 1.2): np.array([sx, -0.9 + 0.5 * t, 0.3])
            lift = lambda t: 0.006 + 0.004 * np.sin(t * np.pi * 0.8) - 0.0065 * t
            pts, nrms = grow(surf, root, ff, rnd.uniform(0.028, 0.042), 5, lift, rnd)
            sd = sides_for(pts, nrms, rnd.normal(0, 0.4))
            widths = rnd.uniform(0.007, 0.011) * (1 - 0.6 * np.linspace(0, 1, len(pts)))
            _, _, vi = surf.near(root[None])
            hair.ribbon(pts, nrms, sd, widths, strip_uv('long', rnd.integers(0, 10)), vi[0], surf)

    # ------------------------------------------------------------------ beard
    # Fine short strands combed over the beard shells: they break its outline. None near the edges,
    # where the hairs drawn on the skin thin out by themselves.
    if not hat:
        from face import beard_flow, outer
        beard = pt.beard_mask() * outer(ctx)
        mouth = pt.mouth
        bflow = beard_flow(mouth)
        for root in sample_region(pos, tris, np.clip(beard - 0.78, 0, 1), 850, rnd):
            q = root - mouth
            chin = np.clip((-q[1] - 0.015) / 0.03, 0, 1) * np.clip(1 - abs(q[0]) / 0.06, 0, 1)
            mous = abs(q[0]) < 0.034 and q[1] > 0.004
            L = rnd.uniform(0.007, 0.0095) if mous else rnd.uniform(0.008, 0.012) + 0.007 * chin
            h1 = (0.0025 + 0.0045 * chin) * rnd.uniform(0.7, 1.15)
            lift = lambda t, b=h1: 0.0008 + b * np.sin(min(1, t * 1.5) * np.pi / 2)
            pts, nrms = grow(surf, root, lambda p, n, t: bflow(p, n), L, 2, lift, rnd, wild=0.3)
            if any(((p - mouth)[0] / 0.025) ** 2 + ((p - mouth)[1] / 0.0095) ** 2 < 1 and (p - mouth)[2] > -0.02 for p in pts) or min(p[1] for p in pts) < 1.526:
                continue
            sd = sides_for(pts, nrms, rnd.normal(0, 0.2))
            widths = rnd.uniform(0.004, 0.006) * (1 - 0.45 * np.linspace(0, 1, len(pts)))
            _, _, vi = surf.near(root[None])
            u0, v0, u1, v1 = strip_uv('long', rnd.integers(0, 10))
            face.ribbon(pts, nrms, sd, widths, (u0, v0 + (v1 - v0) * 0.55, u0 + (u1 - u0) * 0.6, v1 * 0.97), vi[0], surf)

    # ------------------------------------------------------------------ eyebrows
    brow = pt.brow_mask()
    for sg, eye in ((1, pt.eyeL), (-1, pt.eyeR)):
        bm = brow * (np.sign(pos[:, 0]) == sg)
        roots = sample_region(pos, tris, np.clip(bm - 0.6, 0, 1), 16, rnd)
        for root in roots:
            u = (abs(root[0]) - 0.012) / 0.05
            ff = lambda p, n, t, u=u, sg=sg: np.array([sg * (0.35 + 0.9 * np.clip(u, 0, 1)), 0.85 * (1 - np.clip(u, 0, 1)) - 0.45 * np.clip(u, 0, 1), 0])
            lift = lambda t: 0.0008 + 0.0008 * t
            pts, nrms = grow(surf, root, ff, rnd.uniform(0.007, 0.011), 2, lift, rnd, wild=0.2)
            sd = sides_for(pts, nrms, rnd.normal(0, 0.15))
            widths = np.full(len(pts), 0.0018)
            _, _, vi = surf.near(root[None])
            face.ribbon(pts, nrms, sd, widths, strip_uv('brow', rnd.integers(0, 8)), vi[0], surf)
    return hair, face


def lashes(base, r, rt, face, surf):
    """Eyelash cards on the MakeHuman eyelash helper strips."""
    from rig import B
    # Upper lashes only: the short lower lashes read as dashes at this card resolution.
    for gname, lo in (('helper-l-eyelashes-2', 0), ('helper-r-eyelashes-2', 0)):
        fi = base.group_faces(gname)
        vs = sorted({v for i in fi for v in base.faces[i]})
        P = r['to_game'](base.v[vs])
        # Root line: order the helper points along x and fit a smooth lid curve.
        order = np.argsort(P[:, 0])
        P = P[order]
        bins = np.array_split(np.arange(len(P)), 9)
        line = np.array([P[b].mean(0) for b in bins])
        c = line.mean(0)
        up = np.array([0, 1.0, 0]) if lo == 0 else np.array([0, -1.0, 0])
        L = 0.0085 if lo == 0 else 0.0032
        cen0, cen1, cen2 = [], [], []
        for p in line:
            out = np.array([0, 0, 1.0]) * 0.75 + up * 0.55 + np.array([np.sign(p[0]) * 0.2 * (abs(p[0] - c[0]) / 0.012), 0, 0])
            out /= np.linalg.norm(out)
            cen0.append(p)
            cen1.append(p + out * L * 0.55 + up * 0.0005)
            cen2.append(p + out * L * 0.85 + up * L * 0.35)
        rows = [np.array(cen0), np.array(cen1), np.array(cen2)]
        _, _, vi = surf.near(line[len(line) // 2][None])
        u0, v0, u1, v1 = strip_uv('lash', 0)
        base_i = face.n
        k = len(line)
        for j, row in enumerate(rows):
            for i in range(k):
                face.P.append(row[i])
                nn = np.array([0, 0.3, 1.0]); nn /= np.linalg.norm(nn)
                face.N.append(nn)
                face.UV.append([u0 + (u1 - u0) * i / (k - 1), v0 + (v1 - v0) * (j / 2) * (0.9 if lo == 0 else 0.55)])
                face.I.append(vi[0])
                face.n += 1
        for j in range(2):
            for i in range(k - 1):
                a = base_i + j * k + i
                face.T += [[a, a + 1, a + k + 1], [a, a + k + 1, a + k]]


# ---------------------------------------------------------------------------------------- shells
SHELL_TEX = 1024


def shell_base(ctx, region, flow_fn, uv_fn, half, cell=0.0075, skull=False):
    """The region's triangles on the outside of the head, simplified by vertex clustering, laid out
    by direction (uv_fn) in the left (0) or right (1) half of the shell texture, with the flow of
    the strands and the mask rasterised in that layout."""
    from raster import raster
    from face import outer
    pos, nrm = ctx['pos'], ctx['nrm']
    # (Nothing lies under the scalp; and beside the ears the test would take the skull for an inside.)
    ok = np.ones(len(pos), bool) if skull else outer(ctx)
    tris = ctx['tris']
    T = tris[(region[tris].max(axis=1) > 0.04) & ok[tris].all(1)]
    vi, inv = np.unique(T.reshape(-1), return_inverse=True)
    cp = pos[vi]
    ukey, cid = np.unique(np.floor(cp / cell).astype(np.int64), axis=0, return_inverse=True)
    cid = cid.reshape(-1)
    nc = len(ukey)
    cnt = np.bincount(cid, minlength=nc)[:, None]
    P0 = np.zeros((nc, 3)); np.add.at(P0, cid, cp); P0 /= cnt
    N0 = np.zeros((nc, 3)); np.add.at(N0, cid, nrm[vi]); N0 /= np.linalg.norm(N0, axis=1, keepdims=True)
    M0 = np.bincount(cid, region[vi], nc) / cnt[:, 0]
    rep = np.zeros(nc, np.int64)
    d = np.linalg.norm(cp - P0[cid], axis=1)
    order = np.argsort(-d)
    rep[cid[order]] = vi[order]
    tri = cid[inv.reshape(-1, 3)]
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    _, first = np.unique(np.sort(tri, 1), axis=0, return_index=True)
    tri = tri[np.sort(first)]
    uv0 = uv_fn(P0)
    flow = np.array([flow_fn(p, n) for p, n in zip(P0, N0)], dtype=np.float64)
    flow -= N0 * (flow * N0).sum(1, keepdims=True)
    flow /= np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-6)
    # The flow's direction in the texture: where a small step along it lands.
    fv = (uv_fn(P0 + flow * 0.002) - uv0)
    fv /= np.maximum(np.linalg.norm(fv, axis=1, keepdims=True), 1e-9)
    S = SHELL_TEX
    img, _, _ = raster((uv0 * S)[tri], np.concatenate([M0[:, None], fv], 1)[tri].astype(np.float32), S)
    return dict(P=P0, N=N0, uv=uv0 * [0.5, 1] + [0.5 * half, 0], vi=rep, tri=tri, flow=flow, half=half,
                vmask=M0, tmask=img[..., 0], tflow=img[..., 1:3])


def shell_layers(sb, layers, hmax, comb, lift_curve=lambda s: s):
    """Layers over the selected triangles: positions pushed out along normals by hmax * s and
    combed along the flow (strands bend over as they grow)."""
    used = np.unique(sb['tri'])
    remap = -np.ones(len(sb['P']), np.int64); remap[used] = np.arange(len(used))
    tri = remap[sb['tri']]
    P0, N0, F, H = sb['P'][used], sb['N'][used], sb['flow'][used], hmax[used]
    # Towards the edge of the region the strands get shorter by what the vertex itself says: the texture is laid
    # out by direction, and round the corner of the jaw it would grow the beard on the neck as well.
    thin = 0.75 * np.clip(1 - sb['vmask'][used] / 0.4, 0, 1)
    out = []
    for li in range(layers):
        s = (li + 1) / layers
        P = P0 + N0 * (H * lift_curve(s))[:, None] + F * (H * comb * s * s)[:, None]
        out.append((P, N0, sb['uv'][used], (s + thin).astype(np.float32), sb['vi'][used], tri))
    return out


def shell_texture(layouts, seed=9):
    """RGBA, one square per layout side by side: colour of the strand, alpha = how far up the shells it
    reaches (0 = none). layouts: (shell_base, strands per texel, (min, max reach), colour, length px).
    Strands thin out with the mask, are drawn as short strokes along the flow, darker at the root and
    lighter at the tip, and their tips reach less high than their roots."""
    from raster import dilate
    S = SHELL_TEX
    r = np.random.default_rng(seed)
    out = []
    for sb, density, lens, colr, streak, tufts in layouts:
        img = np.zeros((S, S, 4), np.float32)
        msk, tflow = sb['tmask'], sb['tflow']
        ys, xs = np.nonzero(msk > 0.05)
        n = int(density * len(ys))
        k = r.integers(0, len(ys), n)
        mv = msk[ys[k], xs[k]]
        keep = r.random(n) < np.clip(mv * 1.05, 0, 1) ** (2.4 if tufts > 0.3 else 3.4)
        ys, xs, mv = ys[k][keep], xs[k][keep], mv[keep]
        n = len(ys)
        yy, xx = ys + r.random(n), xs + r.random(n)
        # Short hair lies in tufts of its own shade: neighbours share it, or it all blurs to one colour.
        tuft = np.zeros((S, S), np.float32)
        for cell, amp in ((9, 0.6), (26, 0.5)):
            g = r.random((S // cell + 2, S // cell + 2)).astype(np.float32)
            tuft += amp * (np.asarray(Image.fromarray(g).resize((S, S), Image.BICUBIC)) - 0.5)
        shade = 1 + tufts * tuft[ys, xs]
        L = r.uniform(lens[0], lens[1], n) * np.clip(mv * 1.05, 0.1, 1) ** 1.6
        for i in np.argsort(L):
            c = np.array(colr) * r.uniform(0.6, 1.3) * shade[i]
            if r.random() < 0.05:
                c = c + np.array([34, 23, 13]) * r.uniform(0.3, 1.0)
            fx, fy = tflow[int(ys[i]), int(xs[i])] + r.normal(0, 0.2, 2)
            nf = np.hypot(fx, fy)
            fx, fy = (fx / nf, fy / nf) if nf > 1e-6 else (0.0, 1.0)
            ln = streak * r.uniform(0.6, 1.3)
            rad = r.uniform(0.6, 0.95)
            ext = int(ln) + 3
            x0, x1 = max(0, int(xx[i] - ext)), min(S, int(xx[i] + ext + 1))
            y0, y1 = max(0, int(yy[i] - ext)), min(S, int(yy[i] + ext + 1))
            gx, gy = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            rx, ry = gx - xx[i], gy - yy[i]
            t = np.clip(rx * fx + ry * fy, 0, ln)
            d = np.hypot(rx - t * fx, ry - t * fy)
            a = L[i] * (1 - 0.6 * t / ln) * 255
            sub = img[y0:y1, x0:x1]
            upd = (d < rad * (1 - 0.35 * t / ln)) & (a > sub[..., 3])
            sub[upd, :3] = c * (0.72 + 0.5 * (t / ln))[upd, None]
            sub[upd, 3] = a[upd]
        rgb, has = img[..., :3], img[..., 3] > 0
        rgb, _ = dilate(rgb, has, 6)
        rgb[~has & (rgb.sum(-1) == 0)] = HAIR_RGB
        out.append(np.concatenate([np.clip(rgb, 0, 255), img[..., 3:]], -1))
    return Image.fromarray(np.concatenate(out, 1).astype(np.uint8), 'RGBA')
