"""The one picture all the people share: twelve photographed faces laid out round the head, skin of the body and
hands, clothes, shoes, hair, beards. Clothes, hair and shoes are stored without their colour (the game tints them)."""
import os
import sys
import numpy as np
import cv2
from PIL import Image
from mhfile import SYS
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'hero'))
from raster import raster, dilate

W, H = 2048, 2560
FACE = (448, 416)
PAD = 3
to_lin = lambda s: np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)
to_srgb = lambda l: np.where(l <= 0.0031308, l * 12.92, 1.055 * np.clip(l, 0, None) ** (1 / 2.4) - 0.055)


def load(rel, mode='RGB', most=9999):
    im = Image.open(os.path.join(SYS, rel)).convert(mode)
    if im.width > most:
        im = im.resize((most, most), Image.BOX)
    return np.asarray(im).astype(np.float32) / 255


SIZES = {**{'face_' + k: FACE for k in ('m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6')},
         'body_m': (512, 224), 'body_f': (512, 224), 'hand_m': (256, 128), 'hand_f': (256, 128),
         'jeans': (384, 288), 'trousers': (320, 224), 'tee': (384, 160), 'sweater': (384, 176), 'shirt': (416, 320), 'jacket': (416, 320),
         'tucked': (512, 416), 'suit': (416, 416), 'dungarees': (352, 320), 'tee_f': (352, 208), 'blouse': (416, 320), 'skirt': (192, 96),
         'shoes': (256, 256), 'dress_shoes': (224, 224), 'short01': (256, 256), 'short02': (256, 256), 'short03': (256, 224), 'short04': (256, 224),
         'afro01': (224, 224), 'long01': (224, 256), 'ponytail01': (256, 224), 'bob02': (256, 224), 'beard': (256, 224), 'mustache': (224, 192),
         'goatee': (224, 192), 'eye': (96, 96), 'fabric': (128, 128), 'smooth': (32, 32), 'fedora': (160, 160)}


def pack(sizes):
    """Rectangles into the picture: the largest first, each where it leaves the least over on its short side."""
    free, out = [(0, 0, W, H)], {}
    for n, (w, h) in sorted(sizes.items(), key=lambda t: (-t[1][1] * t[1][0], t[0])):
        fit = [(min(r[2] - w, r[3] - h), r[1], r[0], r) for r in free if r[2] >= w and r[3] >= h]
        assert fit, ('atlas full', n)
        x, y = min(fit)[3][:2]
        out[n] = (x, y, w, h)
        nf = []
        for r in free:
            if x >= r[0] + r[2] or x + w <= r[0] or y >= r[1] + r[3] or y + h <= r[1]:
                nf.append(r)
                continue
            for q in ((r[0], r[1], x - r[0], r[3]), (x + w, r[1], r[0] + r[2] - x - w, r[3]), (r[0], r[1], r[2], y - r[1]), (r[0], y + h, r[2], r[1] + r[3] - y - h)):
                if q[2] > 0 and q[3] > 0:
                    nf.append(q)
        free = [a for i, a in enumerate(nf) if not any(j != i and a[0] >= b[0] and a[1] >= b[1] and a[0] + a[2] <= b[0] + b[2] and a[1] + a[3] <= b[1] + b[3] and (a != b or j < i) for j, b in enumerate(nf))]
    return out


class Atlas:
    def __init__(self):
        self.rgb = np.full((H, W, 3), 0.735, np.float32)
        self.a = np.ones((H, W), np.float32)
        self.nx = np.zeros((H, W, 2), np.float32)  # tilt of the surface, right and up the picture
        self.cells = {}
        self.plan = pack(SIZES)

    def cell(self, name):
        self.cells[name] = self.plan[name]
        return self.cells[name]

    def put(self, name, rgb, a=None, tilt=None):
        x, y, w, h = self.cells[name]
        self.rgb[y:y + h, x:x + w] = rgb
        if a is not None:
            self.a[y:y + h, x:x + w] = a
        if tilt is not None:
            self.nx[y:y + h, x:x + w] = tilt

    def uv(self, name, s, t):
        """(s, t) in the cell, t down the picture -> uv of the atlas (v up the picture)."""
        x, y, w, h = self.cells[name]
        p = PAD
        return np.stack([(x + p + s * (w - 2 * p)) / W, 1 - (y + p + t * (h - 2 * p)) / H], -1)


def shrink(img, box, w, h):
    """The part box = (x0, y0, x1, y1 of the picture, 0..1) at w x h, with the padding of a cell round it."""
    n = img.shape[0]
    x0, y0, x1, y1 = [b * n for b in box]
    p = PAD
    M = np.array([[(x1 - x0) / (w - 2 * p), 0, x0 - p * (x1 - x0) / (w - 2 * p)], [0, (y1 - y0) / (h - 2 * p), y0 - p * (y1 - y0) / (h - 2 * p)]], np.float64)
    # Blurred first, to what the smaller picture can show.
    k = max(M[0, 0], M[1, 1])
    src = cv2.GaussianBlur(img, (0, 0), 0.42 * k) if k > 1.3 else img
    return cv2.warpAffine(src, M, (w, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)


def spread(rgb, mask, n=24):
    """Colour grown over the empty parts, so that nothing foreign bleeds in along the edges."""
    m = (mask > 0.5).astype(np.float32)
    out = rgb * m[..., None]
    acc, wt = out.copy(), m.copy()
    s = 1.5
    for _ in range(6):
        b, w = cv2.GaussianBlur(out, (0, 0), s), cv2.GaussianBlur(m, (0, 0), s)
        fill = (wt < 0.5) & (w > 1e-3)
        acc[fill] = b[fill] / w[fill][:, None]
        wt[fill] = 1
        s *= 2.2
    acc[wt < 0.5] = (out.sum((0, 1)) / max(m.sum(), 1))
    return acc


def grey(rgb, mask, mid=0.5, keep=1.0, top=0.98):
    """Lightness only, its middle (linear) at `mid`: what the tint of the look is laid on."""
    L = to_lin(rgb) @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    med = np.median(L[mask > 0.5]) if (mask > 0.5).any() else 0.5
    r = np.clip(L / max(med, 1e-3), 1e-3, None) ** keep
    return np.repeat(to_srgb(np.clip(r * mid, 0, top)).astype(np.float32)[..., None], 3, -1)


def tilt_from_normal(img):
    """A tangent-space normal map (green up) as slopes."""
    n = img * 2 - 1
    z = np.clip(n[..., 2], 0.25, 1)
    return np.clip(np.stack([n[..., 0] / z, n[..., 1] / z], -1), -1.5, 1.5)


def tilt_from_light(L, k, s=1.0):
    """Slopes out of the lightness of a photograph: dark lines are creases."""
    hp = cv2.GaussianBlur(L, (0, 0), s) - cv2.GaussianBlur(L, (0, 0), s * 7)
    gx = cv2.Sobel(hp, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(hp, cv2.CV_32F, 0, 1, ksize=3)
    return np.clip(np.stack([-gx * k, gy * k], -1), -0.9, 0.9)


def bake(dst, src, tris, w, h):
    """Where each texel of a cell is in the source picture. dst, src: uv of the corners (n, 2), 0..1, down the picture."""
    big = max(w, h)
    px = dst[tris] * np.array([w, h])
    m, mask, _ = raster(px, src[tris], big)
    return m[:h, :w], mask[:h, :w]


def sample(img, m):
    n = img.shape[0]
    return cv2.remap(img, (m[..., 0] * n - 0.5).astype(np.float32), (m[..., 1] * n - 0.5).astype(np.float32), cv2.INTER_AREA if False else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
