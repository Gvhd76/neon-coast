"""The bare net of a car over its photos: python inspect/netover.py paykan out_ c=photo.jpg b=photo.jpg …  (add :flop to a mirrored one)
cyan rows, magenta columns, yellow: edges of bonnet and boot lid. Shows at once where a measured point is off."""
import importlib, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageOps
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from camfit import rot
name, out = sys.argv[1:3]
side, hood, boot = importlib.import_module(name).charts()
bed = sys.modules[name].bed() if hasattr(sys.modules[name], 'bed') else None  # (a pickup's load bed)
WIDTH = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'../refs/{name}.json'))).get('width', 1900)
cams = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'../refs/{name}_cams.json')))['cams']


def project(c, P):
    q = (P - np.array(c[3:6])) @ rot(np.array(c[:3])).T
    f = np.exp(c[6])
    return np.stack([q[..., 0] / q[..., 2] * f + c[7], q[..., 1] / q[..., 2] * f + c[8]], -1) * 1900 / WIDTH, q[..., 2]


for a in sys.argv[3:]:
    k, p = a.split('=')
    p, _, fl = p.partition(':')
    im = Image.open(p).convert('RGB')
    im = ImageOps.mirror(im) if fl else im
    im = im.resize((1900, round(im.height * 1900 / im.width)), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    c = cams[k]
    eye = np.array(c[3:6])
    for sx in ((-1, 1) if not os.environ.get("LEFT") else (1,)):
        for ch, col in ((side, None), (hood, (255, 230, 0)), (boot, (255, 230, 0)), (bed, (255, 140, 0))):
            if ch is None:
                continue
            P = ch.P * [sx, 1, 1]
            N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
            see = np.einsum('ijk,ijk->ij', N, eye - P)
            r = ch.P[ch.P.shape[0] // 2, ch.P.shape[1] // 3] * [sx, 1, 1]
            n = N[ch.P.shape[0] // 2, ch.P.shape[1] // 3]
            out_ = n @ (r - np.array([0, .6, r[2] * .7])) > 0
            ok = (see > 0) == out_
            px, z = project(c, P)
            ok &= z > .3
            if col is None:
                known = np.zeros(P.shape[:2], bool)
                known[:, :getattr(sys.modules[name], 'BELT', 7) * side.cv + 1] = True
                known[getattr(sys.modules[name], 'C0', 8) * side.cu:getattr(sys.modules[name], "C1", 15) * side.cu + 1] = True
                ok &= known
                L = [(px[i], ok[i], (255, 60, 255)) for i in range(0, P.shape[0], side.cu)] + [(px[:, j], ok[:, j], (0, 235, 255)) for j in range(0, P.shape[1], side.cv)]
            else:
                m, n = (P.shape[0] // 14, P.shape[1] // 14) if ch is bed else (P.shape[0] - 1, P.shape[1] - 1)
                L = [(px[i], ok[i], col) for i in range(0, P.shape[0], m)] + [(px[:, j], ok[:, j], col) for j in range(0, P.shape[1], n)]
            for q, v, co in L:
                for i in range(len(q) - 1):
                    if v[i] and v[i + 1]:
                        d.line([tuple(q[i]), tuple(q[i + 1])], fill=co, width=2)
    im.save(f'{out}{k}.jpg', quality=88)
