"""The hero's skin starts from photographs of real skin (data/README.md): the blotches, the redness of
elbows, knuckles, ears and nose, the fine lines and the pores are real. Here they are mixed into one
person and brought to the hero's olive tone; textures.py and face.py put the beard, the hair and the light
shading of the muscles on top."""
import os
import numpy as np
from PIL import Image, ImageFilter

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
# The hero's average skin (CIE L*, a*, b*), and how much of the photographs' contrast is kept.
TONE = (57.5, 13.5, 22.5)
KEEP = (1.05, 0.9, 0.75)
MIX = 0.5   # share of the older, more weathered of the two
_cache = {}


def to_lab(rgb):
    c = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    xyz = c @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / [0.9505, 1, 1.089]
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def to_rgb(lab):
    y = (lab[..., 0] + 16) / 116
    f = np.stack([y + lab[..., 1] / 500, y, y - lab[..., 2] / 200], -1)
    xyz = np.where(f > 0.206893, f ** 3, (f - 16 / 116) / 7.787) * [0.9505, 1, 1.089]
    c = np.clip(xyz @ np.array([[3.2406, -0.9689, 0.0557], [-1.5372, 1.8758, -0.2040], [-0.4986, 0.0415, 1.0570]]), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def skin():
    """The hero's skin in the body's UV layout, as CIE Lab (2048 square)."""
    if 'lab' in _cache:
        return _cache['lab']
    a, b = (to_lab(np.asarray(Image.open(os.path.join(DATA, n)).convert('RGB'), np.float64) / 255)
            for n in ('skin_a.jpg', 'skin_b.jpg'))
    # (Both measured on the trunk, the face and the arms, which should come out alike.)
    part = lambda im: np.concatenate([im[330:1000:3, 420:1130:3].reshape(-1, 3), im[900:1200:3, 1650:1780:3].reshape(-1, 3)])
    ma, mb = np.median(part(a), 0), np.median(part(b), 0)
    lab = (a - ma) * (1 - MIX) + (b - mb) * MIX * 0.9
    lab = lab * KEEP + TONE
    _cache['lab'] = lab.astype(np.float32)
    return _cache['lab']


def sample(uv, fine=0.0):
    """Lab at uv (v up); bicubic, so that the face map, which has more texels than the photograph, stays
    smooth. fine sharpens the photograph's own finest detail."""
    from scipy.ndimage import map_coordinates, gaussian_filter
    lab = skin()
    if fine:
        lab = lab + fine * (lab - gaussian_filter(lab, (1.6, 1.6, 0)))
    xy = [(1 - uv[..., 1]) * 2048 - 0.5, uv[..., 0] * 2048 - 0.5]
    return np.stack([map_coordinates(lab[..., k], xy, order=3, mode='nearest') for k in range(3)], -1)
