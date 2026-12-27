"""Drawing on the car through the cameras of its photos: pixels (1900 wide) to places on a surface."""
import json
import numpy as np
from camfit import rot


class Photos:
    def __init__(self, cams):
        self.c = cams  # name -> camera vector (camfit.py)

    def ray(self, k, uv, side=1):
        c = self.c[k]
        f = np.exp(c[6])
        d = np.array([(uv[0] - c[7]) / f, (uv[1] - c[8]) / f, 1.0]) @ rot(np.array(c[:3]))
        o = np.array(c[3:6])
        # (Everything is built on the car's left; the photos show its right.)
        return (o * [-side, 1, 1], d / np.linalg.norm(d) * [-side, 1, 1])

    def on(self, ch, k, pts, side=1, step=None):
        """Places on the surface behind the pixels; with step, a smooth curve through them (in pixels)."""
        P = [p[:2] for p in pts] if step is None else smooth_px(pts, step)
        return [ch.cast(*self.ray(k, p, side)) for p in P]


def smooth_px(pts, step):
    from surface import smooth
    return smooth(pts, step)
