"""Stage 4: hair cards. Layered alpha-tested strand cards for the messy swept-back hair, the full
beard and moustache, the eyebrows and the lashes, grown along flow fields over the body surface,
plus the strand atlas they sample."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
AW = 512

# Atlas regions (pixels): name -> (x0, y0, w, h, count); strips laid side by side, root at the top.
REG = {
    'long': (0, 0, 512, 384, 8),
    'brow': (0, 384, 512, 64, 8),
    'lash': (0, 448, 512, 64, 1),
}
HAIR_RGB = np.array([64, 44, 30])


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
            base = HAIR_RGB * r.uniform(0.75, 1.1) * dark
            if r.random() < 0.18:
                base = base + np.array([55, 38, 22]) * r.uniform(0.4, 1.0)
            pts = []
            steps = 18
            for i in range(steps + 1):
                t = i / steps
                x = cx + amp * np.sin(ph + t * wav * 3.0) * t + drift * t * t
                y = 4 + t * (L - 6)
                pts.append((x0 * S + x * S, y0 * S + y * S))
            for i in range(steps):
                t = i / steps
                col = base * (0.7 + 0.5 * t)
                a = int(255 * (1 - 0.75 * max(0, t - 0.55) / 0.45))
                wd = max(1, int(round(width * S * (1 - 0.55 * t))))
                d.line([pts[i], pts[i + 1]], fill=(int(min(255, col[0])), int(min(255, col[1])), int(min(255, col[2])), a), width=wd)

    for name, (x0, y0, w, h, n) in REG.items():
        sw = w / n
        for k in range(n):
            xx = x0 + k * sw
            if name == 'long':
                strands(xx, y0, sw, h, 130, 0.12 + 0.05 * (k % 3), 0.9, 0.5, 0.1)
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
              'hand': ['handL', 'handR', 'fingersL', 'fingersR', 'thumbL', 'thumbR'],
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
        q = p - hc
        back = np.clip(-q[2] / 0.09, 0, 1)
        side = np.clip(abs(q[0]) / 0.07, 0, 1)
        f = np.array([0.0, 0.0, -1.0]) * (1 - 0.6 * back) + np.array([0, -1.0, 0]) * (0.25 + 1.2 * back * (1 - 0.3 * side))
        f += np.array([np.sign(q[0]) * 0.35 * side, 0, 0])
        # Front locks lift up first, then sweep back.
        if q[2] > 0.04 and q[1] > 0.02:
            f += np.array([0, 0.9 * (1 - t), 0])
        return f

    layers = [(240, 0.011, 0.019, (0.05, 0.09), 0.2), (90, 0.017, 0.027, (0.055, 0.095), 0.45)]
    roots_all = sample_region(pos, tris, scalp * (pt.g['head'] > 0.5), 2000, rnd)
    hl = roots_all - hc
    for li, (cnt, h0, h1, (lmin, lmax), wild) in enumerate(layers):
        idx = rnd.choice(len(roots_all), size=cnt, replace=False)
        for root in roots_all[idx]:
            q = root - hc
            back = q[2] < -0.04
            crown = q[1] > 0.075
            if hat and q[1] > -0.005:
                continue
            if q[1] < -0.03 and rnd.random() < 0.6:
                continue
            L = rnd.uniform(lmin, lmax) * (0.75 if back else 1.0) * (0.8 if abs(q[0]) > 0.06 else 1)
            vol = 1.0 + 0.6 * np.clip((q[1] - 0.03) / 0.06, 0, 1) * (1 - np.clip(-q[2] / 0.08, 0, 1))
            hh0, hh1 = h0 * hatk * vol, h1 * hatk * vol
            lift = lambda t, a=hh0, b=hh1: a + (b - a) * np.sin(min(1, t * 1.3) * np.pi / 2) - 0.4 * (b - a) * max(0, t - 0.7)
            pts, nrms = grow(surf, root, flow, L, 6, lift, rnd, wild=wild)
            sd = sides_for(pts, nrms, rnd.normal(0, 0.15 + 0.25 * li))
            w0 = rnd.uniform(0.008, 0.013)
            widths = w0 * (1 - 0.45 * np.linspace(0, 1, len(pts)) ** 1.5)
            _, _, vi = surf.near(root[None])
            hair.ribbon(pts, nrms, sd, widths, strip_uv('long', rnd.integers(0, 8)), vi[0], surf)
    # A few strands falling onto the forehead (as in the reference), not under a hat.
    if not hat:
        for k in range(5):
            root = hc + np.array([rnd.uniform(-0.03, 0.03), 0.07, 0.085])
            ff = lambda p, n, t, sx=rnd.uniform(-0.6, 0.6): np.array([sx, -1.0, 0.25])
            lift = lambda t: 0.006 + 0.01 * np.sin(t * np.pi)
            pts, nrms = grow(surf, root, ff, rnd.uniform(0.04, 0.06), 5, lift, rnd)
            sd = sides_for(pts, nrms, rnd.normal(0, 0.4))
            widths = 0.012 * (1 - 0.6 * np.linspace(0, 1, len(pts)))
            _, _, vi = surf.near(root[None])
            hair.ribbon(pts, nrms, sd, widths, strip_uv('long', rnd.integers(0, 8)), vi[0], surf)

    # ------------------------------------------------------------------ beard clumps
    # Short strand cards combed down over the beard shells: they give the full beard volume, a
    # broken silhouette and strand direction (shells alone read as a painted carpet up close).
    if not hat:
        beard = pt.beard_mask()
        mouth = pt.mouth
        roots = sample_region(pos, tris, np.clip(beard - 0.45, 0, 1) ** 1.5 * (pt.g['head'] + pt.g['neck'] > 0.3), 850, rnd)

        def bflow(p, n, t):
            q = p - mouth
            if abs(q[0]) < 0.032 and -0.004 < q[1] < 0.03 and q[2] > -0.03:
                return np.array([np.sign(q[0]) * 0.9, -1.0, 0.05])     # moustache sweeps outwards
            if q[1] < -0.035:
                return np.array([0, -0.7, 0.45 - 0.5 * t])           # chin hair falls forward then down
            return np.array([np.sign(q[0]) * 0.1, -1.0, 0.05])
        for root in roots:
            q = root - mouth
            chin = np.clip((-q[1] - 0.01) / 0.05, 0, 1) * np.clip(1 - abs(q[0]) / 0.07, 0, 1)
            mous = abs(q[0]) < 0.032 and -0.004 < q[1] < 0.03
            L = rnd.uniform(0.012, 0.02) + 0.018 * chin
            if mous:
                L = rnd.uniform(0.009, 0.014)
            h0 = 0.0015
            h1 = (0.004 + 0.008 * chin) * rnd.uniform(0.7, 1.1)
            lift = lambda t, a=h0, b=h1: a + (b - a) * np.sin(min(1, t * 1.6) * np.pi / 2)
            pts, nrms = grow(surf, root, bflow, L, 2, lift, rnd, wild=0.25)
            sd = sides_for(pts, nrms, rnd.normal(0, 0.2))
            w0 = rnd.uniform(0.004, 0.0065)
            widths = w0 * (1 - 0.5 * np.linspace(0, 1, len(pts)))
            _, _, vi = surf.near(root[None])
            face.ribbon(pts, nrms, sd, widths, strip_uv('long', rnd.integers(0, 8)), vi[0], surf)

    # ------------------------------------------------------------------ eyebrows
    brow = pt.brow_mask()
    for sg, eye in ((1, pt.eyeL), (-1, pt.eyeR)):
        bm = brow * (np.sign(pos[:, 0]) == sg)
        roots = sample_region(pos, tris, bm, 260, rnd)
        for root in roots:
            u = (abs(root[0]) - 0.012) / 0.05
            ff = lambda p, n, t, u=u, sg=sg: np.array([sg * (0.3 + 0.9 * np.clip(u, 0, 1)), 0.7 * (1 - np.clip(u, 0, 1)) - 0.25 * np.clip(u - 0.6, 0, 1), 0])
            lift = lambda t: 0.0008 + 0.0008 * t
            pts, nrms = grow(surf, root, ff, rnd.uniform(0.007, 0.011), 2, lift, rnd, wild=0.2)
            sd = sides_for(pts, nrms, rnd.normal(0, 0.15))
            widths = np.full(len(pts), 0.0024)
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


def shell_base(ctx, region, flow_fn, extra, cell=0.0075):
    """The region's triangles, simplified by vertex clustering (cells split by UV so seams stay
    apart), with shell-texture UVs, per-vertex flow and masks rasterised in shell-texture space."""
    from raster import raster
    pos, nrm, tris, ttris, vt = (ctx[k] for k in ('pos', 'nrm', 'tris', 'ttris', 'vt'))
    m = region[tris].max(axis=1) > 0.04
    T, TT = tris[m], ttris[m]
    uvs = vt[TT]
    lo, hi = uvs.reshape(-1, 2).min(0) - 0.004, uvs.reshape(-1, 2).max(0) + 0.004
    pairs = np.stack([T.reshape(-1), TT.reshape(-1)], 1)
    uniq, inv = np.unique(pairs, axis=0, return_inverse=True)
    vi, ti = uniq[:, 0], uniq[:, 1]
    cp, cu = pos[vi], vt[ti]
    key = np.concatenate([np.floor(cp / cell).astype(np.int64), np.floor(cu / 0.04).astype(np.int64)], 1)
    ukey, cid = np.unique(key, axis=0, return_inverse=True)
    cid = cid.reshape(-1)
    nc = len(ukey)
    cnt = np.bincount(cid, minlength=nc)[:, None]
    P0 = np.zeros((nc, 3)); np.add.at(P0, cid, cp); P0 /= cnt
    N0 = np.zeros((nc, 3)); np.add.at(N0, cid, nrm[vi]); N0 /= np.linalg.norm(N0, axis=1, keepdims=True)
    U0 = np.zeros((nc, 2)); np.add.at(U0, cid, cu); U0 /= cnt
    rep = np.zeros(nc, np.int64)
    d = np.linalg.norm(cp - P0[cid], axis=1)
    order = np.argsort(-d)
    rep[cid[order]] = vi[order]
    tri = cid[inv.reshape(-1, 3)]
    ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    tri = tri[ok]
    _, first = np.unique(np.sort(tri, 1), axis=0, return_index=True)
    tri = tri[np.sort(first)]
    uv0 = (U0 - lo) / (hi - lo)
    uv0[:, 1] = 1 - uv0[:, 1]
    flow = np.array([flow_fn(p, n) for p, n in zip(P0, N0)], dtype=np.float64)
    flow -= N0 * (flow * N0).sum(1, keepdims=True)
    flow /= np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-6)
    px = (uv0 * SHELL_TEX)[tri]
    vals = np.stack([extra[k][rep] for k in extra], 1)[tri].astype(np.float32)
    msk, _, _ = raster(px, vals, SHELL_TEX)
    # The flow's direction in shell-texture space, so strands can be drawn along it: per triangle,
    # write the 3D flow in the basis of its edges and map those to texture-space edges.
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    e1, e2 = P0[b] - P0[a], P0[c] - P0[a]
    d1, d2 = uv0[b] - uv0[a], uv0[c] - uv0[a]
    f = flow[a] + flow[b] + flow[c]
    g11, g12, g22 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1)
    r1, r2 = (f * e1).sum(1), (f * e2).sum(1)
    det = g11 * g22 - g12 * g12
    det[np.abs(det) < 1e-14] = 1e-14
    al, be = (r1 * g22 - r2 * g12) / det, (r2 * g11 - r1 * g12) / det
    duv = al[:, None] * d1 + be[:, None] * d2
    fv = np.zeros((len(P0), 2))
    for k in (a, b, c):
        np.add.at(fv, k, duv)
    fv /= np.maximum(np.linalg.norm(fv, axis=1, keepdims=True), 1e-9)
    fmap, _, _ = raster(px, fv[tri].astype(np.float32), SHELL_TEX)
    return dict(P=P0, N=N0, uv=uv0, vi=rep, tri=tri, flow=flow, rect=(lo, hi), tflow=fmap,
                vmask={k: extra[k][rep] for k in extra}, tmask={k: msk[..., i] for i, k in enumerate(extra)})


def shell_layers(sb, sel_tri, layers, hmax, comb, lift_curve=lambda s: s):
    """Layers over the selected triangles: positions pushed out along normals by hmax * s and
    combed along the flow (strands bend over as they grow)."""
    used = np.unique(sb['tri'][sel_tri])
    remap = -np.ones(len(sb['P']), np.int64); remap[used] = np.arange(len(used))
    tri = remap[sb['tri'][sel_tri]]
    P0, N0, F, H = sb['P'][used], sb['N'][used], sb['flow'][used], hmax[used]
    out = []
    for li in range(layers):
        s = (li + 1) / layers
        P = P0 + N0 * (H * lift_curve(s))[:, None] + F * (H * comb * s * s)[:, None]
        out.append((P, N0, sb['uv'][used], np.full(len(used), s, np.float32), sb['vi'][used], tri))
    return out


def shell_texture(masks, seed=9, tflow=None):
    """RGBA: colour of the strand, alpha = how far up the shells it reaches (0 = none).
    masks: (mask, density, (min, max length), colour, streak px). Strands thin out with the mask
    (beards and hairlines fade rather than stop); with a streak length they are drawn as short
    strokes along the flow (hair lying down), their tips reaching less high than their roots."""
    S = SHELL_TEX
    r = np.random.default_rng(seed)
    img = np.zeros((S, S, 4), np.float32)
    for msk, density, lens, col, streak in masks:
        n = int(density * (msk > 0.05).sum())
        ys, xs = np.nonzero(msk > 0.05)
        k = r.integers(0, len(ys), n)
        mv = msk[ys[k], xs[k]]
        keep = r.random(n) < np.clip(mv * 1.25, 0, 1) ** 1.5
        ys, xs, mv = ys[k][keep], xs[k][keep], mv[keep]
        n = len(ys)
        yy = ys + r.random(n); xx = xs + r.random(n)
        L = r.uniform(lens[0], lens[1], n) * np.clip(mv * 1.3, 0.25, 1)
        order = np.argsort(L)
        for i in order:
            c = np.array(col) * r.uniform(0.7, 1.15)
            if r.random() < 0.06:
                c = c + np.array([26, 17, 9]) * r.uniform(0.4, 1.0)
            rad = r.uniform(0.75, 1.25)
            if streak and tflow is not None:
                fx, fy = tflow[int(ys[i]), int(xs[i])]
                nf = np.hypot(fx, fy)
                if nf < 1e-6:
                    fx, fy, nf = 0.0, 1.0, 1.0
                fx, fy = fx / nf, fy / nf
                ln = streak * r.uniform(0.6, 1.3)
                ext = int(ln) + 3
                x0, x1 = int(xx[i] - ext), int(xx[i] + ext + 1)
                y0, y1 = int(yy[i] - ext), int(yy[i] + ext + 1)
                gx, gy = np.meshgrid(np.arange(max(0, x0), min(S, x1)) + 0.5, np.arange(max(0, y0), min(S, y1)) + 0.5)
                rx, ry = gx - xx[i], gy - yy[i]
                t = np.clip(rx * fx + ry * fy, 0, ln)
                d = np.hypot(rx - t * fx, ry - t * fy)
                w = d < rad * (1 - 0.4 * t / ln)
                a = L[i] * (1 - 0.55 * t / ln) * 255
                sub = img[max(0, y0):min(S, y1), max(0, x0):min(S, x1)]
                upd = w & (a > sub[..., 3])
                sub[upd, :3] = c * (0.85 + 0.3 * (t / ln))[upd, None]
                sub[upd, 3] = a[upd]
                continue
            x0, x1 = int(xx[i] - 2), int(xx[i] + 3)
            y0, y1 = int(yy[i] - 2), int(yy[i] + 3)
            gx, gy = np.meshgrid(np.arange(max(0, x0), min(S, x1)) + 0.5, np.arange(max(0, y0), min(S, y1)) + 0.5)
            d = np.hypot(gx - xx[i], gy - yy[i])
            w = d < rad
            sub = img[max(0, y0):min(S, y1), max(0, x0):min(S, x1)]
            sub[w, :3] = c
            sub[w, 3] = np.maximum(sub[w, 3], L[i] * 255)
    # Colour bleed under empty texels.
    rgb = img[..., :3]
    has = img[..., 3] > 0
    from raster import dilate
    rgb, _ = dilate(rgb, has, 6)
    rgb[~has & (rgb.sum(-1) == 0)] = HAIR_RGB
    return Image.fromarray(np.concatenate([np.clip(rgb, 0, 255), img[..., 3:]], -1).astype(np.uint8), 'RGBA')
