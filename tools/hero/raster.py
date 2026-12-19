"""UV-space rasterizer: per-texel 3D position, normal and triangle id for the body's UV layout."""
import numpy as np


def rasterize(uv, tris_uv, attrs, size):
    """uv: (m,2) in [0,1] (v up = image row 0 at top after flip), tris_uv: (n,3) indices into uv,
    attrs: list of (m', C) arrays indexed by tris_attr (same shape as tris_uv) -> list of (size,size,C) maps.
    Returns maps, mask, triangle id."""
    raise NotImplementedError


def raster(tri_px, tri_vals, size):
    """tri_px: (n,3,2) pixel coords; tri_vals: (n,3,C) values. Returns (size,size,C) map, mask, tid."""
    C = tri_vals.shape[2]
    out = np.zeros((size, size, C), dtype=np.float32)
    mask = np.zeros((size, size), dtype=bool)
    tid = np.full((size, size), -1, dtype=np.int32)
    for k in range(tri_px.shape[0]):
        p = tri_px[k]
        x0 = int(np.floor(p[:, 0].min())); x1 = int(np.ceil(p[:, 0].max()))
        y0 = int(np.floor(p[:, 1].min())); y1 = int(np.ceil(p[:, 1].max()))
        x0 = max(x0, 0); y0 = max(y0, 0); x1 = min(x1, size - 1); y1 = min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        a, b, c = p
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        l0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / d
        l1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
        l2 = 1 - l0 - l1
        e = -0.02
        inside = (l0 >= e) & (l1 >= e) & (l2 >= e)
        if not inside.any():
            continue
        v = tri_vals[k]
        val = l0[..., None] * v[0] + l1[..., None] * v[1] + l2[..., None] * v[2]
        yy, xx = np.nonzero(inside)
        out[y0 + yy, x0 + xx] = val[yy, xx]
        mask[y0 + yy, x0 + xx] = True
        tid[y0 + yy, x0 + xx] = k
    return out, mask, tid


def dilate(img, mask, n=8):
    """Grow the filled texels outwards n times (to hide seams under mip-mapping)."""
    img = img.copy(); m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(img); cnt = np.zeros(m.shape, dtype=np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            sm = np.roll(np.roll(m, dy, 0), dx, 1)
            si = np.roll(np.roll(img, dy, 0), dx, 1)
            acc += si * sm[..., None]
            cnt += sm
        grow = (~m) & (cnt > 0)
        img[grow] = acc[grow] / cnt[grow][:, None]
        m = m | grow
    return img, m
