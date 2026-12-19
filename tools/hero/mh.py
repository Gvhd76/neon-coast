"""MakeHuman data access: base mesh, targets, skeleton joints and weights (all CC0)."""
import json, os
import numpy as np

class Base:
    def __init__(self, data):
        self.data = data
        V, VT, F, FT, G = [], [], [], [], []
        group = None
        with open(os.path.join(data, '3dobjs/base.obj')) as fh:
            for line in fh:
                if line.startswith('v '):
                    V.append([float(x) for x in line.split()[1:4]])
                elif line.startswith('vt '):
                    VT.append([float(x) for x in line.split()[1:3]])
                elif line.startswith('g '):
                    group = line.split()[1]
                elif line.startswith('f '):
                    vs, ts = [], []
                    for tok in line.split()[1:]:
                        p = tok.split('/')
                        vs.append(int(p[0]) - 1)
                        ts.append(int(p[1]) - 1 if len(p) > 1 and p[1] else -1)
                    F.append(vs); FT.append(ts); G.append(group)
        self.v0 = np.array(V, dtype=np.float64)
        self.vt = np.array(VT, dtype=np.float64)
        self.faces = F
        self.ftex = FT
        self.fgroup = G
        self.v = self.v0.copy()

    def target(self, rel, w):
        if abs(w) < 1e-6:
            return
        path = os.path.join(self.data, 'targets', rel)
        idx, d = [], []
        with open(path) as fh:
            for line in fh:
                if not line.strip() or line.startswith('#'):
                    continue
                p = line.split()
                idx.append(int(p[0])); d.append([float(p[1]), float(p[2]), float(p[3])])
        if idx:
            self.v[np.array(idx, dtype=np.int64)] += w * np.array(d)

    def macro(self, gender=1.0, age=0.5, muscle=0.5, weight=0.5, height=0.5, proportions=0.5, race=None):
        race = race or {'caucasian': 1.0}
        g = {'male': gender, 'female': 1 - gender}
        if age < 0.5:
            young = max(0.0, (age - 0.1875) * 3.2)
            a = {'old': 0.0, 'baby': max(0.0, 1 - age * 5.333), 'young': young, 'child': max(0.0, min(1.0, 5.333 * age) - young)}
        else:
            old = max(0.0, age * 2 - 1)
            a = {'old': old, 'young': 1 - old, 'baby': 0.0, 'child': 0.0}
        def tri(x, lo, av, hi):
            mx = max(0.0, x * 2 - 1); mn = max(0.0, 1 - x * 2)
            return {hi: mx, lo: mn, av: 1 - (mx + mn)}
        m = tri(muscle, 'minmuscle', 'averagemuscle', 'maxmuscle')
        wt = tri(weight, 'minweight', 'averageweight', 'maxweight')
        h = {'maxheight': max(0.0, height * 2 - 1), 'minheight': max(0.0, 1 - height * 2)}
        pr = {'idealproportions': max(0.0, proportions * 2 - 1), 'uncommonproportions': max(0.0, 1 - proportions * 2)}
        for gk, gv in g.items():
            for ak, av in a.items():
                if gv * av == 0:
                    continue
                for rk, rv in race.items():
                    self.target(f'macrodetails/{rk}-{gk}-{ak}.target', rv * gv * av)
                for mk, mv in m.items():
                    for wk, wv in wt.items():
                        base = gv * av * mv * wv
                        if base == 0:
                            continue
                        self.target(f'macrodetails/universal-{gk}-{ak}-{mk}-{wk}.target', base)
                        for hk, hv in h.items():
                            self.target(f'macrodetails/height/{gk}-{ak}-{mk}-{wk}-{hk}.target', base * hv)
                        for pk, pv in pr.items():
                            self.target(f'macrodetails/proportions/{gk}-{ak}-{mk}-{wk}-{pk}.target', base * pv)

    def skeleton(self):
        s = json.load(open(os.path.join(self.data, 'rigs/default.mhskel')))
        joints = {k: self.v[np.array(ix)].mean(axis=0) for k, ix in s['joints'].items()}
        bones = {}
        for name, b in s['bones'].items():
            bones[name] = {'head': joints[b['head']], 'tail': joints[b['tail']], 'parent': b['parent']}
        return bones

    def joints(self):
        s = json.load(open(os.path.join(self.data, 'rigs/default.mhskel')))
        return {k: self.v[np.array(ix)].mean(axis=0) for k, ix in s['joints'].items()}

    def group_faces(self, name):
        return [i for i, g in enumerate(self.fgroup) if g == name]

    def weights(self):
        w = json.load(open(os.path.join(self.data, 'rigs/default_weights.mhw')))['weights']
        return w
