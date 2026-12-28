"""Persian (and other) words as outlines, from the game's own font (Vazirmatn, OFL), for signs and liveries."""
import glob
import io
import os
import numpy as np
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
_fonts = {}


def font(weight):
    if weight not in _fonts:
        t = TTFont(glob.glob(os.path.join(ROOT, f'node_modules/@fontsource/vazirmatn/files/vazirmatn-arabic-{weight}-normal.woff2'))[0])
        t.flavor = None
        b = io.BytesIO()
        t.save(b)
        _fonts[weight] = hb.Font(hb.Face(b.getvalue()))
    return _fonts[weight]


def word(text, height, weight=900, steps=5):
    """Its outline, `height` high, its middle at (0, 0), x to the right as it is read."""
    f = font(weight)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    if text.isdigit():  # (numbers are read from the left in Persian too)
        buf.direction = 'ltr'
    hb.shape(f, buf)
    rings, x = [], 0
    for g, p in zip(buf.glyph_infos, buf.glyph_positions):
        cur = []
        o = np.array([x + p.x_offset, p.y_offset], float)

        def move(a, b, _): cur.append([o + (a, b)])
        def line(a, b, _): cur[-1].append(o + (a, b))

        def quad(a, b, c, d, _):
            s, m, e = cur[-1][-1], o + (a, b), o + (c, d)
            cur[-1].extend((1 - t) ** 2 * s + 2 * t * (1 - t) * m + t * t * e for t in np.linspace(0, 1, steps + 1)[1:])

        def cube(a, b, c, d, e, g_, _):
            s, m, n, z = cur[-1][-1], o + (a, b), o + (c, d), o + (e, g_)
            cur[-1].extend((1 - t) ** 3 * s + 3 * t * (1 - t) ** 2 * m + 3 * t * t * (1 - t) * n + t ** 3 * z for t in np.linspace(0, 1, steps + 1)[1:])
        fn = hb.DrawFuncs()
        fn.set_move_to_func(move); fn.set_line_to_func(line); fn.set_quadratic_to_func(quad); fn.set_cubic_to_func(cube); fn.set_close_path_func(lambda _: None)
        f.draw_glyph(g.codepoint, fn)
        rings += [np.array(c) for c in cur if len(c) > 2]
        x += p.x_advance
    area = lambda c: ((c[:-1, 0] * c[1:, 1] - c[1:, 0] * c[:-1, 1]).sum() + c[-1, 0] * c[0, 1] - c[0, 0] * c[-1, 1])
    out = max(rings, key=lambda c: abs(area(c)))
    sgn = np.sign(area(out))
    g = unary_union([Polygon(c).buffer(0) for c in rings if np.sign(area(c)) == sgn])
    holes = [Polygon(c).buffer(0) for c in rings if np.sign(area(c)) != sgn]
    if holes:
        g = g.difference(unary_union(holes))
    from shapely.affinity import translate, scale
    a, b, c, d = g.bounds
    k = height / (d - b)
    return scale(translate(g, -(a + c) / 2, -(b + d) / 2), k, k, origin=(0, 0))
