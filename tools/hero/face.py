"""The hero's face map and hair projections. The body's UV layout gives the face only a few hundred
texels, so the face gets a texture of its own, laid out by direction from the middle of the head
(longitude, latitude). The skin shader finds its place in it from the rest-pose position, so the mesh
needs no second UV set. The beard and scalp shells use the same kind of layout."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from raster import raster, dilate
from rig import B

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
# Keep in step with FACE_GLSL in src/entities/HeroModel.js.
C = np.array([0.0, 1.60, 0.045])
TH = 125.0           # degrees either side of the nose
PH = (-80.0, 60.0)   # degrees below and above the horizon
W, H = 2048, 1024
C2 = np.array([0.0, 1.60, 0.06])
POLAR = 145.0        # the scalp's layout: degrees from the crown to the edge


def face_uv(p):
    q = p - C
    th = np.degrees(np.arctan2(q[..., 0], q[..., 2]))
    ph = np.degrees(np.arctan2(q[..., 1], np.hypot(q[..., 0], q[..., 2])))
    return np.stack([(th / TH + 1) / 2, (PH[1] - ph) / (PH[1] - PH[0])], -1)


def scalp_uv(p):
    q = p - C2
    r = np.linalg.norm(q, axis=-1)
    a = np.degrees(np.arccos(np.clip(q[..., 1] / r, -1, 1))) / POLAR
    h = np.maximum(np.hypot(q[..., 0], q[..., 2]), 1e-9)
    return np.stack([0.5 + 0.5 * a * q[..., 0] / h, 0.5 + 0.5 * a * q[..., 2] / h], -1)


def outer(ctx, slack=0.01):
    """Vertices on the outside of the head (not the mouth cavity, nostrils or eye sockets)."""
    pos = ctx['pos']
    # (Measured on the head alone: seen from its middle, the neck and shoulders lie behind the jaw.)
    own = pos[:, 1] > 1.5
    if 'acc' in ctx:
        own &= ctx['acc'][:, B['head']] > 0.5
    r = np.linalg.norm(pos - C, axis=1)
    uv = face_uv(pos)
    k = (np.clip(uv, 0, 0.999) * [64, 32]).astype(int)
    far = np.zeros((66, 34))
    np.maximum.at(far, (k[:, 0], k[:, 1]), np.where(own, r, 0))
    out = r > far[k[:, 0], k[:, 1]] - slack
    # (At the corner of the jaw the ear lobe lies further out: there the way the skin faces tells.)
    return out | ((np.abs(pos[:, 0]) > 0.045) & (((pos - C) * ctx['nrm']).sum(1) > 0.0)) if 'nrm' in ctx else out


def face_maps(ctx, groups_of):
    """Position, normal and bone groups per texel of the face map, and the size of a texel step."""
    pos, nrm, tris = ctx['pos'], ctx['nrm'], ctx['tris']
    # (Only the head's own piece of the body's layout: the rest lies further out and would cover the neck.
    # The skin shader draws the line at the same place, FACE_GLSL.)
    at = ctx['vt'][ctx['ttris']].mean(1)
    up = (pos[tris][:, :, 1].min(1) > 1.44) & (at[:, 0] > 0.63) & ((at[:, 0] > 0.765) | (at[:, 1] < 0.75))
    t, tt = tris[up], ctx['ttris'][up]
    uv = face_uv(pos)
    span = np.ptp(uv[t][:, :, 0], axis=1)
    t, tt = t[span < 0.4], tt[span < 0.4]
    o = np.argsort(np.linalg.norm(pos[t].mean(1) - C, axis=1))
    t, tt = t[o], tt[o]  # (the outermost is drawn last)
    px = uv[t] * [W, H]
    names, G = groups_of(ctx['acc'])
    img, mask, tid = raster(px, np.concatenate([np.concatenate([pos, nrm, G], 1)[t], ctx['vt'][tt]], 2), W)
    img, mask, tid = img[:H], mask[:H], tid[:H]
    p0, p1, p2 = (pos[t[:, i]] for i in range(3))
    e1, e2 = p1 - p0, p2 - p0
    d1, d2 = px[:, 1] - px[:, 0], px[:, 2] - px[:, 0]
    det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    det[np.abs(det) < 1e-12] = 1e-12
    Tu = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]
    Tv = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]
    k = np.clip(tid, 0, None)
    return dict(P=img[..., :3], N=img[..., 3:6], G=img[..., 6:-2], UV=img[..., -2:], mask=mask, tid=tid, tris=t,
                Tu=Tu[k] * mask[..., None], Tv=Tv[k] * mask[..., None], names=np.array(names), px=px)


def strokes(M, per_cm2, flow, length, r, width=1, scale=2, tone=(150, 255)):
    """Hairs drawn one by one: per_cm2 = density per texel in hairs a square centimetre, flow(p, n)
    their direction, length(p) in metres. Returns how much hair covers each texel."""
    area = np.linalg.norm(np.cross(M['Tu'], M['Tv']), axis=-1) * 1e4
    rows, cols = np.nonzero(M['mask'] & (r.random(M['mask'].shape) < per_cm2 * area))
    img = Image.new('L', (W * scale, H * scale), 0)
    d = ImageDraw.Draw(img)
    for y, x in zip(rows, cols):
        p, n = M['P'][y, x], M['N'][y, x]
        f = flow(p, n) + r.normal(0, 0.22, 3)
        f = f - n * (f @ n)
        f = f / max(np.linalg.norm(f), 1e-6) * length(p) * r.uniform(0.6, 1.2)
        A = np.stack([M['Tu'][y, x], M['Tv'][y, x]], 1)
        a = A.T @ A
        det = a[0, 0] * a[1, 1] - a[0, 1] ** 2
        if det < 1e-20:
            continue
        b = A.T @ f
        du = (b[0] * a[1, 1] - b[1] * a[0, 1]) / det
        dv = (b[1] * a[0, 0] - b[0] * a[0, 1]) / det
        if np.hypot(du, dv) > 90:
            continue
        bend = r.normal(0, 0.16)
        X, Y = (x + r.random()) * scale, (y + r.random()) * scale
        du, dv = du * scale, dv * scale
        v = int(r.uniform(*tone))
        m = (X + du * 0.5 - dv * bend, Y + dv * 0.5 + du * bend)
        d.line([(X, Y), m], fill=v, width=width + 1)
        d.line([m, (X + du, Y + dv)], fill=int(v * 0.8), width=width)
    return np.asarray(img.resize((W, H), Image.LANCZOS), np.float32) / 255


def beard_flow(mouth):
    def flow(p, n):
        q = p - mouth
        if abs(q[0]) < 0.034 and q[1] > 0.004:
            return np.array([np.sign(q[0]) * (0.45 + abs(q[0]) * 25), -1.0, 0.0])
        if q[1] < -0.04:
            return np.array([-np.sign(q[0]) * 0.15, -0.5, 0.75])
        return np.array([-np.sign(q[0]) * 0.12, -1.0, 0.25])
    return flow


def paint(ctx, ao_v):
    from textures import Painter, groups_of, sstep, fbm, vnoise
    M = face_maps(ctx, groups_of)
    pt = Painter(ctx, M)
    ao, _, _ = raster(M['px'], ao_v[M['tris']][..., None], W)
    ao = ao[:H, :, 0]
    ao[~M['mask']] = 1
    r = np.random.default_rng(21)
    beard, scalp, brow = pt.beard_mask(), pt.scalp_mask(), pt.brow_mask()
    fl = beard_flow(pt.mouth)
    edge = np.clip(pt.beard_mask(wide=True), 0, 1)
    full = strokes(M, 260 * np.clip(beard * 1.15, 0, 1) ** 1.4, fl, lambda p: 0.0052, r)
    fine = strokes(M, 85 * edge * (1 - beard * 0.6), fl, lambda p: 0.0026, r, tone=(90, 190))

    def bflow(p, n):
        u = np.clip((abs(p[0]) - 0.013) / 0.045, 0, 1)
        return np.array([np.sign(p[0]) * (0.35 + 0.9 * u), 0.85 * (1 - u) - 0.45 * u, 0])
    brows = strokes(M, 330 * brow ** 1.4, bflow, lambda p: 0.0064, r, tone=(140, 255))

    def sflow(p, n):
        return np.array([np.sign(p[0]) * 0.15, 0.25 if p[2] > 0.1 else -0.7, -0.8])
    hairs = strokes(M, 150 * np.clip(pt.scalp_mask(wide=True), 0, 1) ** 1.5, sflow, lambda p: 0.006, r)
    col = pt.albedo(ao, None, face=dict(beard=np.clip(full + fine * 0.75, 0, 1) * (1 - pt.lip_mask()), brows=brows, hairs=hairs))
    col, _ = dilate(col.astype(np.float32), M['mask'], 10)
    im = Image.fromarray((col * 255).astype(np.uint8))
    im.save(os.path.join(OUT, 'tex', 'face_albedo.png'))
    return im


if __name__ == '__main__':
    z = np.load(os.path.join(OUT, 'ctx.npz'))
    paint({k: z[k] for k in z.files}, np.load(os.path.join(OUT, 'ao_v.npy')))
