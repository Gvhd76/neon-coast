"""Reads MakeHuman's own clothes and hair (the bundled assets of MakeHuman 1.1.1, CC0) and fits them to a body."""
import os
import numpy as np

SYS = os.environ.get('MH_SYSTEM', '/tmp/claude-0/s/223471821753/scratchpad/mhfull/usr/share/makehuman/data')


class Garment:
    """One .mhclo: which three body vertices each of its vertices hangs from, how far off, its faces and its uvs."""

    def __init__(self, folder, name=None):
        path = os.path.join(SYS, folder)
        name = name or os.path.basename(folder)
        z = np.load(os.path.join(path, name + '.npz'))
        self.faces, self.fuv, self.vt = z['fvert'].astype(int), z['fuvs'].astype(int), z['texco'].astype(float)
        self.n = len(z['coord'])
        refs, self.scale, hide, mode = [], {}, [], None
        for line in open(os.path.join(path, name + '.mhclo')):
            p = line.split()
            if not p or p[0].startswith('#'):
                continue
            if p[0] in ('x_scale', 'y_scale', 'z_scale'):
                self.scale[p[0][0]] = (int(p[1]), int(p[2]), float(p[3]))
            elif p[0] == 'verts':
                mode = 'verts'
            elif p[0] == 'delete_verts':
                mode = 'hide'
            elif mode == 'verts' and p[0].lstrip('-').isdigit():
                refs.append([float(x) for x in p])
            elif mode == 'hide':
                hide.append(p)
            elif refs or hide:
                mode = None
        self.i = np.array([[int(r[0])] * 3 if len(r) == 1 else [int(x) for x in r[:3]] for r in refs])
        self.w = np.array([[1, 0, 0] if len(r) == 1 else r[3:6] for r in refs])
        self.off = np.array([[0, 0, 0] if len(r) == 1 else r[6:9] for r in refs])
        assert len(self.i) == self.n, (name, len(self.i), self.n)
        self.hide = set()
        for p in hide:
            k = 0
            while k < len(p):
                if k + 2 < len(p) and p[k + 1] == '-':
                    self.hide.update(range(int(p[k]), int(p[k + 2]) + 1))
                    k += 3
                else:
                    self.hide.add(int(p[k]))
                    k += 1

    def fit(self, v):
        """Positions on a body v (MakeHuman units, A-pose)."""
        sc = np.ones(3)
        for k, ax in enumerate('xyz'):
            if ax in self.scale:
                a, b, d = self.scale[ax]
                sc[k] = abs(v[a][k] - v[b][k]) / d
        return (v[self.i] * self.w[:, :, None]).sum(1) + self.off * sc

    def weights(self, acc):
        """The bone weights of the body vertices it hangs from."""
        w = np.clip(self.w, 0, None)
        w = w / np.maximum(w.sum(1, keepdims=True), 1e-9)
        return (acc[self.i] * w[:, :, None]).sum(1)

    def parts(self):
        """Pieces that hang together: a list of face index arrays, the biggest first."""
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        f = self.faces
        e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]]])
        _, c = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(self.n,) * 2), directed=False)
        fc = c[f[:, 0]]
        ids, cnt = np.unique(fc, return_counts=True)
        return [np.nonzero(fc == i)[0] for i in ids[np.argsort(-cnt)]]
