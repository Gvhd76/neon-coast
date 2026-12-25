"""A small repeating tile of skin seen close: the net of fine furrows between its cells, a few longer
creases and pores. Red and green are the slopes, blue is how deep a texel lies (1 = on top). The skin
shader lays it over the normal map, so that a highlight breaks up instead of lying on the skin like on wax."""
import os
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
N = 512


def cells(count, seed, squash=1.0):
    """Distance to the border between cells of a wrapped Voronoi pattern, 0 on it, about 1 in the middle."""
    r = np.random.default_rng(seed)
    k = int(np.sqrt(count))
    g = np.stack(np.meshgrid(np.arange(k), np.arange(k)), -1).reshape(-1, 2) + r.uniform(0.0, 0.95, (k * k, 2))
    p = g / k
    q = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]) * [1, squash]
    y, x = np.mgrid[0:N, 0:N] / N
    d, _ = cKDTree(q).query(np.stack([x, y * squash], -1).reshape(-1, 2), k=2)
    return ((d[:, 1] - d[:, 0]) * k).reshape(N, N)


def main():
    fine = 1 - np.exp(-(cells(44 ** 2, 3, 0.7) / 0.22) ** 2)
    big = 1 - np.exp(-(cells(15 ** 2, 5, 1.5) / 0.1) ** 2)
    r = np.random.default_rng(8)
    pores = np.zeros((N, N))
    pores[r.integers(0, N, 260), r.integers(0, N, 260)] = 1
    pores = gaussian_filter(pores, 2.2, mode='wrap')
    pores /= pores.max()
    lumps = gaussian_filter(r.normal(size=(N, N)), 9, mode='wrap')
    lumps /= np.abs(lumps).max()
    h = 1.0 * fine + 1.1 * big + 1.6 * lumps - 1.8 * pores
    h = gaussian_filter(h, 0.8, mode='wrap')
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    k = 0.24 / np.sqrt((dx ** 2 + dy ** 2).mean())  # (mean slope)
    c = np.clip((h - np.percentile(h, 2)) / (np.percentile(h, 70) - np.percentile(h, 2)), 0, 1)
    im = np.stack([0.5 - 0.5 * np.clip(dx * k, -1, 1), 0.5 - 0.5 * np.clip(dy * k, -1, 1), c], -1)
    Image.fromarray((im * 255).round().astype(np.uint8)).save(os.path.join(HERE, 'out', 'tex', 'skin_micro.png'))


if __name__ == '__main__':
    main()
