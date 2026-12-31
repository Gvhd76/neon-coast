"""Puts a whole car together from its surface: panels with gaps, doors, glass, lamps, linings, floor.

Each car has a file with its measured net and lines (paykan.py …) and one that builds it with a Body
(paykan_build.py …). Places on the body are given as people read them off photographs:
('s', z, y) from the side, ('f', x, y) from the front, ('b', x, y) from behind, all in metres.
"""
import json
import os
import numpy as np
from shapely.geometry import Polygon, LineString, Point, box
from shapely.ops import unary_union
from parts import *
from parts import S as K
from surface import smooth, polys, tidy, fill, seams, slab
from soren_build import distance, crease, ring, clipped, rail, badge

HERE = os.path.dirname(os.path.abspath(__file__))
NONE = Polygon()


class Body:
    def __init__(self, lod, charts, wheels, belt=7, c0=8, c1=15):
        self.lod, self.wheels, self.belt, self.c0, self.c1 = lod, wheels, belt, c0, c1
        self.side, self.hood, self.boot = charts
        self.car = Car(lod)
        self.q, self.m = self.car.q, self.car.m
        self.rough = Quality(.3, .1, .3, .004)
        self.info = {}
        self.dark = []  # what the black sheet behind the gaps leaves open
        self.folds = []  # the rows of points along folds: (places along the car, the fold itself, its width)
        self.taken = []  # everything already cut out of the side
        self.W = self.side.whole()

    # ---- places and lines
    def p(self, a):
        k, u, v = a[:3]
        c = self.side
        return c.side(u, v) if k == 's' else c.front(max(u, 0.0012), v) if k == 'f' else c.back(max(u, 0.0012), v)

    def line(self, pts, step=0.03):
        """A smooth line: pts of one view, or pieces of several views one after another ([['f', (x, y), …], ['s', …]])."""
        out = []
        for k, *q in pts if isinstance(pts[0], list) else [pts]:
            out += [self.p((k, a, b)) for a, b in smooth(q, step)]
        return out

    def poly(self, *pieces, step=0.02):
        """A closed region; edges on the middle of the car run on past it."""
        L = self.line([list(p) for p in pieces], step)
        s0, s1 = self.side.s[0], self.side.s[-1]
        out = []
        for a, b in L:
            out.append((s0 - .05 if a < s0 + .003 else s1 + .05 if a > s1 - .003 else a, b))
        return Polygon(out).buffer(0).intersection(self.W)

    def uv(self, pts, step=0.05):
        """A region of the cabin given in columns and rows of the net."""
        c = self.side
        f = lambda a, n, g: float(np.interp(a * n, np.arange(len(g)), g))
        return Polygon([(f(a, c.cu, c.s), f(b, c.cv, c.t)) for a, b in smooth(pts, step)]).buffer(0).intersection(self.W)

    def top_t(self):
        return self.side.t[self.side.cv * self.belt]

    # ---- wheel arches
    def arches(self, **k):
        """front=(r, dz, dy, swell) or dict(pts, swell), rear=…: cut out, their edges swelling a little."""
        side = self.side
        self.rims = {}
        for n, v in k.items():
            if isinstance(v, dict):  # (an opening that is no circle: its outline from its front foot over the wheel)
                R, swell = [tuple(p) for p in smooth(v['pts'], .03)], v['swell']
            else:
                r, dz, dy, swell, *flat = v
                z0, y0 = self.wheels[n]
                f = flat[0] if flat else 0.985
                a = np.linspace(0, np.pi, 40)
                R = [(z0 + dz + r * np.cos(t), y0 + dy + r * np.sin(t) * f) for t in a]
            self.rims[n] = [(R[0][0], 0.1)] + R + [(R[-1][0], 0.1)]
            if swell:
                d, _ = distance(side, [side.side(z, max(y, 0.235)) for z, y in R])
                side.push(swell * np.exp(-((d - 0.016) / 0.03) ** 2))
        self.arch = unary_union([Polygon([side.side(z, y) if y > 0.2 else (side.side(z, 0.24)[0], side.t[0] - 0.05) for z, y in r]).buffer(0) for r in self.rims.values()])
        self.body = self.W.difference(self.arch)

    def crease(self, pts, h, w, fade=(0.1, 0.1), step=0, grid=0.03, beside=(), room=None, pitch=.03, near=False):
        """beside: distances over and under the fold where the mesh gets rows of points too (LOD0; for folds along the car);
        pitch: how far apart those points lie along the fold; room: (places, height left over the fold there): where a window comes close, the rows move together; near: at LOD1 as well."""
        line = self.line(pts, grid)
        if pts[0][0] in 'fb' and pts[0][1][0] < .01:  # (on past the middle of the car, so that both halves meet evenly)
            line = [(line[0][0] + (.06 if pts[0][0] == 'b' else -.06), line[0][1]), *line]
        crease(self.side, line, h, w, fade, step)
        if beside and (self.lod == 0 or near and self.lod == 1):  # every row has its points at the same places along the car, so the light runs smoothly
            L = np.array(self.line(pts, .02))
            L = L[np.argsort(L[:, 0])]
            u = np.arange(2 * np.ceil(L[0, 0] / pitch / 2), 2 * L[-1, 0] / pitch / 2) * pitch  # (a coarse quality takes every other one)
            v = np.interp(u, *L.T)
            k = 1.0 if room is None else np.clip((np.interp(u, *room) - .012) / max(beside), .05, 1)
            self.side.creases[-5:] = [list(zip(u, v + o * (k if o > 1.8 * w else 1))) for o in (-1.7 * w, -.8 * w, 0, .8 * w, 1.7 * w, *beside)]
            # (Where the fold crosses the middle of the car, a last column of points right beside it.)
            mid = [e - d * .0015 for e, d in ((self.side.s[0], -1), (self.side.s[-1], 1)) if np.abs(L[:, 0] - e).min() < .005]
            self.side.middle = getattr(self.side, 'middle', []) + [(e, np.interp(e, *L.T) + o) for e in mid for o in (-1.7 * w, -.8 * w, 0, .8 * w, 1.7 * w, *beside)]
            u = np.unique(np.r_[L[0, 0], u[(u > L[0, 0]) & (u < L[-1, 0])], L[-1, 0], mid])
            v = np.interp(u, *L.T)
            self.folds.append((u, v, w))
            self.side.quiet = getattr(self.side, 'quiet', []) + [(u, v + min(-1.7 * w, *beside), v + max(1.7 * w, *beside))]

    def pinstripe(self, fold, rows, regions, color, lift=.0012):
        """A dark line in a fold, on the very points the skin has there. rows: heights over the fold in widths of the fold;
        regions: [(part, region of the skin it crosses)]."""
        u, v, w = self.folds[fold]
        for part, region in regions:
            cut = LineString(np.c_[u, v + w * np.mean(rows)]).intersection(region)
            for g in getattr(cut, 'geoms', [cut]):
                if g.is_empty or g.length < .004:
                    continue
                a, b = g.bounds[0], g.bounds[2]
                e = self.side.s
                a, b = (e[0] if a < e[0] + .004 else a), (e[-1] if b > e[-1] - .004 else b)
                x = np.r_[a, u[(u > a + .002) & (u < b - .002)], b]
                k = len(rows)
                st = np.array([(p, np.interp(p, u, v) + o * w) for p in x for o in rows])
                N = self.side.normal(st)
                i = (np.arange(len(x) - 1)[:, None] * k + np.arange(k - 1)).ravel()
                P = self.side.at(st) + N * lift
                T = np.concatenate([np.stack([i, i + k, i + k + 1], 1), np.stack([i, i + k + 1, i + 1], 1)])
                if np.einsum('ij,ij->', np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), N[T[:, 0]]) < 0:
                    T = T[:, ::-1]
                self.m[part].add(P, N, T, color, 0)

    # ---- skins
    def skin(self, region, color=PAINT, surf=1, part='body', **k):
        self.car.skin(part, self.side, region, color, surf, **k)

    def strip(self, pts, h, up=.006, color=BLACK, surf=0, part='body', region=None):
        """A moulding along a line: h high, standing `up` off the skin, closed all round."""
        L = LineString(self.line(pts))
        r = L.buffer(h / 2, cap_style='flat', join_style=2).intersection(self.W if region is None else region)
        if self.lod == 2:
            panel(self.m[part], self.side, r, self.q, color, surf, lift=.004, lip=False)
        else:
            q = Quality(.2, .04, .16, .0015, 2) if self.lod == 0 else Quality(.4, .1, .3, .005, 1)
            panel(self.m[part], self.side, r, q, color, surf, lift=up, depth=up + .001)
        return r

    def recess(self, region, deep, wall=BLACK, floor=None, wsurf=0, fsurf=0, floorq=None):
        """A sunken field: its walls and its floor."""
        if self.lod == 2:
            panel(self.m['body'], self.side, region, self.q, wall if floor is None else floor, fsurf, lip=False)
            return region
        r = shrink(self.side, region, 0)
        for g in polys(r):
            lips(self.m['body'], self.side, ring(tidy(g, self.q)), 1, 0, deep, wall, wsurf, 1)
        panel(self.m['body'], self.side, r, floorq or self.rough, wall if floor is None else floor, fsurf, lift=-deep, lip=False)
        self.dark.append(region)
        return r

    def bars(self, region, lines, lift, r, color=CHROME, surf=3, flat=1.0, edge=0.004):
        """Grille bars: lines cut to the region (each a list of places as for p)."""
        if self.lod == 2:
            return
        g = seams(self.side, region).buffer(-edge).intersection(self.side.half)
        for l in lines:
            try:
                L = clipped(self.side, [self.p(a) for a in l], g)
            except (ValueError, NotImplementedError):
                continue
            rail(self.m['body'], self.side, L, lift, r, color, surf, flat=flat)

    def rim(self, region, w, color=CHROME, surf=3, lift=.003, depth=.012, inset=0.0):
        """A frame of width w just inside a region's outline."""
        if self.lod == 2:
            return
        g = shrink(self.side, region, inset).difference(shrink(self.side, region, inset + w))
        panel(self.m['body'], self.side, g, Quality(.2, .05, .16, .001, 2) if self.lod == 0 else self.q, color, surf, lift=lift, depth=depth)

    def weld(self, ch, region):
        """Closes the gap that two panels leave between them where the real car has none (across two charts too)."""
        if self.lod == 0:
            panel(self.m['body'], ch, region.intersection(ch.whole()), Quality(.12, .03, .14, .0012, 1, shine=.06), PAINT, 1, lift=-.0012, lip=False)

    # ---- lamps
    def lampbox(self, region, deep, lenses=(('clear', None),), far=(GLASS, None), seal=BLACK, wall=hexa('#9aa1a9'), floor=hexa('#7d848c'), wsurf=9, lens_lift=-0.002, edge=0.0045):
        """A lamp: seal, lens in one or more colours, housing with walls and floor. lenses: (kind, region or None for the rest)."""
        side, m = self.side, self.m
        self.dark.append(region)
        if self.lod == 2:
            panel(m['lights'], side, region, self.q, far[0], 10, lip=False)
            if far[1]:
                panel(m['brake'], side, region if far[1] is True else far[1], self.q, hexa('#ff1a14'), 0, lift=.004, lip=False)
            return None
        lens = shrink(side, region, edge)
        panel(m['body'], side, shrink(side, region, 0.0008).difference(lens), self.q, seal, 0, lift=-0.0005, depth=0.012)
        gq = Quality(.12, .035, .1, .001) if self.lod == 0 else self.q
        rest = lens
        for kind, r in lenses:
            if r is not None:
                rest = rest.difference(r)
        for kind, r in lenses:
            g = rest if r is None else lens.intersection(r)
            panel(m['glass'], side, g.buffer(-.0004), gq, GLASS, K[kind], lift=lens_lift, lip=False)
        for e in polys(lens):
            e = tidy(e, self.q)
            lips(m['body'], side, ring(e), 1, -0.003, deep, wall, wsurf, 1)
        panel(m['body'], side, lens, Quality(.1, .04, .2, .002), floor, wsurf, lift=-deep, lip=False)
        return lens

    def bowl(self, x, y, r, view='f', deep=.042, glow=True, back=.007, ring_=CHROME, squash=(1, 1), color=CHROME):
        """A reflector with its bulb behind the lens; shines as a headlamp."""
        if self.lod == 2:
            return None
        s, m = 1 if view == 'f' else -1, self.m
        segs, rings = (22, 4) if self.lod == 0 else (10, 2)
        c = np.array([x, y, deepest(self.side, (x, y), r, s, back)])
        ax = (0, 0, s)
        bowl(m['body'], c, ax, r, deep, color, segs=segs, rings=rings, squash=squash)
        if ring_ is not None:
            revolve(m['body'], c, ax, [(r + .005, -.012), (r + .004, .001), (r, .0)], ring_, 3, segs, squash)
        if glow:
            k = deep / .042
            bulb(m['lights'], c - [0, 0, s * .024 * k], ax, .0105, hexa('#fff6e2'), 8)
            revolve(m['glare'], c - [0, 0, s * .010 * k], ax, [(r * .93, 0), (r * .4, .004), (0, .005)], hexa('#fff4dc'), 0, segs, squash)
        return c

    def mirror_bowl(self, x0, x1, y0, y1, deep=.045, color=hexa('#eef1f4'), back=.006, view='f', lean=0.0):
        """The bright, pillow-shaped reflector of an oblong lamp, filling its frame. lean: how far its inner edge slants inwards at the foot."""
        if self.lod == 2:
            return
        n, k = ((14, 8), (6, 4))[self.lod]
        look, s = (self.side.front, 1) if view == 'f' else (self.side.back, -1)
        u, v = np.linspace(-1, 1, n), np.linspace(-1, 1, k)
        G = np.zeros((n, k, 3))
        for i, a in enumerate(u):
            for j, b in enumerate(v):
                x, y = (x0 + x1) / 2 + a * (x1 - x0) / 2 - lean * (1 - a) / 2 * (1 - b) / 2, (y0 + y1) / 2 + b * (y1 - y0) / 2
                G[i, j] = self.side.at(look(x, y))[0] - [0, 0, s * (back + deep * (1 - np.clip(.5 * (a * a + b * b) + .5 * max(abs(a), abs(b)) ** 4, 0, 1)))]
        N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
        N = N if N[n // 2, k // 2, 2] * s > 0 else -N
        q = (np.arange(n - 1)[:, None] * k + np.arange(k - 1)).ravel()
        T = np.concatenate([np.stack([q, q + 1, q + k + 1], 1), np.stack([q, q + k + 1, q + k], 1)])
        self.m['body'].add(G.reshape(-1, 3), norm(N).reshape(-1, 3), T, color, 9)
        c = G[n // 2, k // 2]
        r = min(y1 - y0, x1 - x0) / 2
        bulb(self.m['lights'], c + [0, 0, s * .022], (0, 0, s), .0105, hexa('#fff6e2'), 8)
        revolve(self.m['glare'], c + [0, 0, s * .036], (0, 0, s), [(r * .85, 0), (r * .4, .004), (0, .005)], hexa('#fff4dc'), 0, 14, ((x1 - x0) / 2 / r * .85, 1))

    def lit(self, part, region, color, lift=-.02, dim=None):
        """A field that lights up behind a lens (brake, blink, reverse); dim: what it looks like when it is off."""
        if self.lod == 2:
            return
        q = Quality(.1, .05, .2, .002)
        r = shrink(self.side, region, .004)
        panel(self.m[part], self.side, r, q, color, 0, lift=lift, lip=False)
        if dim is not None:
            panel(self.m['body'], self.side, r, q, dim, 9, lift=lift - .002, lip=False)

    def ribs(self, region, n, lift, r, color, surf=3, across=True, edge=.003, k=4):
        """Fine ribs behind a lens, along the car's skin (across) or up and down."""
        if self.lod == 2:
            return
        n = n if self.lod == 0 else max(1, n // 3)
        for g in polys(shrink(self.side, region, edge)):
            x0, y0, x1, y1 = g.bounds
            for t in (np.arange(n) + .5) / n:
                L = LineString([(x0 - 1, y0 + (y1 - y0) * t), (x1 + 1, y0 + (y1 - y0) * t)] if across else [(x0 + (x1 - x0) * t, y0 - 1), (x0 + (x1 - x0) * t, y1 + 1)]).intersection(g)
                for l in getattr(L, 'geoms', [L]):
                    if l.length > .012:
                        rail(self.m['body'], self.side, [l.interpolate(a, normalized=True).coords[0] for a in np.linspace(0, 1, k if self.lod == 0 else 4)], lift, r if self.lod == 0 else r * 2.4, color, surf)

    def gaps(self, doors, but=NONE, w=.0017):
        """The dark line of the gaps round the doors."""
        if self.lod < 2:
            g = unary_union([LineString(p.exterior.coords) for d in doors for p in polys(d)]).buffer(w, join_style=2)
            panel(self.m['body'], self.side, g.difference(but).intersection(self.body), self.q, hexa('#0a0b0c'), 0, lift=.0005, lip=False)

    # ---- glass
    def screen(self, region, frame=.018, style='black', bright=None, clear=None):
        """Windscreen or rear window. clear: the part the printed edge leaves free, where it isn't equally wide all round. style black: printed edge; rubber: a seal standing proud (bright: with a chrome bead)."""
        side, m, lod = self.side, self.m, self.lod
        if lod == 2:
            panel(m['body'], side, region, self.q, GLASS, 2, lip=False)
            return
        inner = seams(side, region).buffer(-(frame + .004)) if clear is None else seams(side, clear)
        flat = Quality(.2, .06, .2, .002)
        if style == 'black':
            self.skin(region.difference(inner), BLACK, K['gloss'], lift=-0.0025, depth=0.01)
        else:
            q = Quality(.2, .05, .16, .0014, 2) if lod == 0 else self.q
            panel(m['body'], side, region.difference(inner), q, BLACK, 4, lift=.0035, depth=.014)
            if bright is not None:
                a, b = (seams(side, region).buffer(-d) for d in (frame * .30, frame * .30 + .009))
                panel(m['body'], side, a.difference(b).intersection(self.W), q, bright, 3, lift=.0055, depth=.004)
        # (Its back, seen from the seats.)
        panel(m['body'], side, region.buffer(.012).intersection(self.W).difference(inner), flat, BLACK, 0, lift=-0.0075, lip=False, back=True)
        panel(m['glass'], side, shrink(side, region, frame) if clear is None else inner.buffer(.004).intersection(self.W), Quality(.16, .08, .12, .002) if lod == 0 else self.q, GLASS, 5, lift=-0.0035, lip=False)

    # ---- doors
    def door(self, which, region, dlo, panes, sail=None, frame=BLACK, fsurf=None, pane_in=.009, trim=None, hole=None, chrome=None, slim=False):
        """One door: skin with its window cut out, frame, panes, inner lining. panes: polygons in (s, t).
        slim: beside a thin pillar its lining would come out through the windscreen: a sheet close behind the skin instead."""
        lod, m, q, ch = self.lod, self.m, self.q, self.side
        part = 'door' if which == 'front' else 'body'
        win = region.buffer(-0.0042).intersection(dlo) if lod < 2 else region.intersection(dlo)
        win = max(polys(win), key=lambda p: p.area)
        steel = region.difference(win)
        if hole is not None:
            steel = steel.difference(hole)
        self.car.skin(part, ch, steel)
        panes = [p for g in panes for p in polys(g.intersection(win))]
        glassy = unary_union(panes)
        fs = K['gloss'] if fsurf is None else fsurf
        if lod == 2:
            panel(m[part], ch, glassy, q, GLASS, 2, lip=False)
            panel(m[part], ch, win.difference(glassy), q, frame, fs, lip=False)
            return
        g = unary_union([p.buffer(-pane_in) for p in panes])
        panel(m[part], ch, win.buffer(-0.0006).difference(g), q, frame, fs, lift=-0.0035, depth=0.012)
        if chrome:
            panel(m[part], ch, win.buffer(.004).difference(win.buffer(-chrome)), q, CHROME, 3, lift=.0025, depth=.006)
        panel(m['pane' if part == 'door' else 'glass'], ch, g.buffer(.003), Quality(.16, .08, .12, .002) if lod == 0 else q, GLASS, 5, lift=-0.0075, lip=False)
        # Inside: a card below, lining round the window.
        co = Quality(.16, .06, .3, .003) if lod == 0 else Quality(.35, .1, .4, .006)
        inside = region.buffer(-0.006)
        open_ = unary_union(panes).buffer(-.004)
        y1 = ch.at(dlo.centroid.coords[0])[0][1] - .12
        colors = trim or ('#57534e', '#4a4845', '#2b2a2a')
        c0, c1, c2 = (hexa(c) for c in colors)
        card = Mesh()
        panel(card, ch, inside.difference(open_), co, lambda V, P: np.where(P[:, 1:2] > y1, c0, np.where(P[:, 1:2] > y1 - .31, c1, c2)), K['soft'], lift=-0.058, lip=False, back=True)
        P, N, C, S, T = card.arrays()
        if which == 'front':  # (no room for it in the corner by the mirror: there the black sheet has a back of its own)
            z1 = ch.at(dlo.bounds[:2])[0][2]
            T = T[~((P[T][..., 1] > y1 - .01) & (P[T][..., 2] > self.sail_z)).any(1)]
            if sail is not None:
                panel(m[part], ch, win.intersection(sail), co, BLACK, 0, lift=-0.012, lip=False, back=True)
        rims = Mesh()
        lips(rims, ch, ring(tidy(inside, co)), 1, -0.008, .05, lambda V, P: np.where(P[:, 1:2] > y1, hexa('#26282a'), paint(.6)), lambda P: np.where(P[:, 1] > y1, 7, 1), 1)
        for w in polys(open_):
            lips(rims, ch, ring(tidy(w, co)), -1, -0.006, .052, BLACK, 0, 1)
        if slim:  # (in their place the frame gets a back of its own, close behind the skin)
            T = T[~(P[T][..., 1] > y1 - .01).any(1)]
            low = dlo.bounds[1] if ch.at(dlo.bounds[:2])[0][1] < ch.at((dlo.bounds[0], dlo.bounds[3]))[0][1] else dlo.bounds[3]
            panel(m[part], ch, inside.difference(open_).intersection(box(-99, low - .03, 99, 99)), co, hexa('#3a3936'), K['soft'], lift=-0.0125, lip=False, back=True)
        m[part].add(P, N, T, C, S)
        P, N, C, S, T = rims.arrays()
        if slim:
            T = T[~(P[T][..., 1] > y1 + .02).any(1)]
        m[part].add(P, N, T, C, S)

    def inside_rear(self, z_rest, z_pull, y_rest, y_pull):
        """Armrest and pull of the rear door (those of the front doors are fitted by the game)."""
        if self.lod == 2:
            return
        n5 = dict(n=5, m=3) if self.lod == 0 else dict(n=2, m=1)
        p, u, v, n = frame(self.side, self.side.side(z_rest, y_rest))
        superblob(self.m['body'], p - n * .085, [u, v, n], (.20, .022, .032), hexa('#2b2a2a'), 7, **n5)
        p, u, v, n = frame(self.side, self.side.side(z_pull, y_pull))
        superblob(self.m['body'], p - n * .062, [u, v, n], (.045, .012, .010), CHROME, 9, n=4 if self.lod == 0 else 2, m=2 if self.lod == 0 else 1)

    def openings(self, *doors, deep=.075):
        """The door openings seen when a door stands open, and past the gaps. deep: less where the windscreen's pillar is slim."""
        if self.lod == 2:
            return
        for d in doors:
            y1, M = self.belt_y, Mesh()
            lips(M, self.side, ring(tidy(d.buffer(-0.004), self.rough)), -1, -0.004, deep, lambda V, P: np.where(P[:, 1:2] > y1, hexa('#26282a'), paint(.45)), 0, 1)
            P, N, C, S, T = M.arrays()  # (at the foot of the windscreen's pillar they would come out through the glass)
            self.m['body'].add(P, N, self.hidden(P, T), C, S)

    def linings(self, doors, glass, cab, foot, roof_color='#6f6b64', bonnet=True, skip=NONE, fine=.25):
        """Something dark behind every gap, and the lining of the cabin. foot: (y, z) under and before which there is little room.
        skip: where the skin bends too sharply for a sheet behind it. fine: over .25 it is made with fewer triangles (a large cabin)."""
        if self.lod == 2:
            return
        m, side, lod = self.m, self.side, self.lod
        doors = unary_union(doors)
        dark = self.body.difference(unary_union([doors.buffer(-0.03), *glass, *self.dark, skip]))
        coarse = Quality(.4, .12, .4, .006)
        behind = Mesh()
        panel(behind, side, dark, coarse, hexa('#08090a'), 0, lift=-0.0145 if lod == 0 else -0.03, lip=False)
        P, N, C, S, T = behind.arrays()
        m['body'].add(P, N, self.hidden(P, T), C, S)
        roof = self.W.intersection(cab).difference(unary_union([doors, *[g.buffer(.004) for g in glass], skip]))
        for lift, close in ((-0.03, False), (-0.011, True)):
            inside = Mesh()
            panel(inside, side, roof, Quality(.4, .14, .4, .008) if lod and fine > .25 else Quality(.12, .04, .15, .002) if close else Quality(fine, .06, fine, .003), hexa(roof_color), K['soft'], lift=lift, lip=False, back=True)
            P, N, C, S, T = inside.arrays()
            y, z = P[T][..., 1], P[T][..., 2]
            yf, zf = foot
            T = T[((y < yf + .11) & (z > zf)).all(1) if close else ~((y < yf) & (z > zf)).any(1)]
            m['body'].add(P, N, self.hidden(P, T), C, S)
        for ch in filter(None, (self.hood, self.boot) if bonnet else ()):
            panel(m['body'], ch, ch.whole(), coarse, hexa('#08090a'), 0, lift=-0.0145 if lod == 0 else -0.03, lip=False)

    def hidden(self, P, T, room=.0015):
        """The triangles that really lie behind the skin: over a sharp bend a coarse sheet would come through it."""
        from mathutils import Vector
        side = self.side
        A = P[T]
        out = np.zeros(len(T), bool)
        for w in ((1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4), (1, 1, 0), (0, 1, 1), (1, 0, 1)):
            for i, p in enumerate((A * (np.array(w, float) / sum(w))[None, :, None]).sum(1)):
                if not out[i]:
                    q = side.tree.find_nearest(Vector(p))
                    if q[3] < .06:
                        n = side.normal(side._uv(q[0], q[2]))[0]
                        out[i] = (p - np.array(q[0])) @ n > -room
        return T[~out]

    # ---- small things
    def shelf(self, z0, z1, y0, y1, color='#26211d', gap=.07):
        """The shelf between the back seat (z0, y0) and the foot of the rear window (z1, y1), out to the sides."""
        if self.lod == 2:
            return
        zs = np.linspace(z0, z1, 5)
        ys = np.linspace(y0, y1, 5)
        w = [self.side.at(self.side.side(z, y))[0][0] - gap for z, y in zip(zs, ys)]
        V = [p for z, y, x in zip(zs, ys, w) for p in ((0, y, z), (x, y, z))]
        T = [t for i in range(4) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
        self.m['body'].add(V, [(0, 1, 0)] * len(V), T, hexa(color), 6)

    def under(self, zs, wall=1.03, low=.225, x0=.80, wall_y=.97, ends={}, deep={}):
        """Wheel housings, the floor and the wall before the cabin. zs: (z, half width[, height]) of the floor from the tail on.
        ends: how low the housings reach before and behind the wheel, where the body ends higher than `low`.
        deep: the room behind a wheel (.14: enough for one that steers)."""
        m, ch = self.m['body'], self.side
        c = hexa('#0b0c0d')
        n = (14, 8, 5)[self.lod]
        for k, r in self.rims.items():
            z0, y0 = self.wheels[k]
            R = max(np.hypot(p[0] - z0, p[1] - y0) for p in r if p[1] > y0) + .003
            a0, a1 = (max(np.arcsin(np.clip((e + .013 - y0) / R, -1, 1)), -.24) for e in ends.get(k, (low, low)))
            a = np.linspace(a0, np.pi - a1, n)
            x1 = self.wheels.get(f'{k}_x', self.wheels['x']) - self.wheels.get(f'{k}_w', self.wheels['w']) / 2 - deep.get(k, .14)
            V, N = [], []
            for t in a:
                d = np.array([0, np.sin(t), np.cos(t)])
                xe = ch.at(ch.side(z0 + R * d[2], max(low + .01, y0 + R * d[1])))[0][0] - (.004 if len(r) == 42 else .012)
                for x in (xe, x1):
                    V.append(np.array([x, y0, z0]) + d * R)
                    N.append(-d)
            m.add(V, N, [t for i in range(n - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))], c, 4)
            C = [np.array([x1, y0, z0])] + [np.array([x1, y0, z0]) + np.array([0, np.sin(t), np.cos(t)]) * R for t in a]
            m.add(C, [(1, 0, 0)] * len(C), [(0, i, i + 1) for i in range(1, n)], c, 4)
        zs = [(*e, low)[:3] for e in zs]
        V = [p for z, w, y in zs for p in ((0, y, z), (w - .03, y + .007, z))]
        T = [t for i in range(len(zs) - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
        m.add(V, [(0, -1, 0)] * len(V), T, c, 4)
        if self.lod < 2 and wall:
            z = wall
            ys = np.linspace(low + .015, wall_y, 9)
            w = [min(.72, ch.at(ch.side(z, min(y, wall_y - .07)))[0][0] - .05) for y in ys]
            V = [p for y, x in zip(ys, w) for p in ((0, y, z), (x, y, z - .05 * (x / .72) ** 2))]
            V = [(x, min(y, ch.at(ch.near((x, y, q)))[0][1] - .012) if y > wall_y - .07 else y, q) for x, y, q in V]
            T = [t for i in range(len(ys) - 1) for t in ((2 * i, 2 * i + 1, 2 * i + 3), (2 * i, 2 * i + 3, 2 * i + 2))]
            for s in (-1, 1):
                m.add(V, [(0, 0, s)] * len(V), T, hexa('#1b1c1e'), 7)
            V = [(0, low, -1.0), (.74, low, -1.0), (0, low, 1.0), (.74, low, 1.0)]
            m.add(V, [(0, 1, 0)] * 4, [(0, 1, 3), (0, 3, 2)], hexa('#1a1a1b'), 6)

    def mirror(self, c, size=(.102, .061, .06), turn=.20, color=PAINT, surf=1, back=.03, foot=None, e=.62, shell=BLACK, blink=False, n0=12):
        """A door mirror; c: its middle; foot: (place, half sizes) on the door."""
        lod = self.lod
        m = self.m['body'] if lod == 2 else self.m['door']
        k = [dict(n=n0, m=int(n0 * .75)), dict(n=5, m=4), dict(n=3, m=2)][lod]
        first = len(m.pos)
        c = np.array(c, float)
        out = norm(np.array([np.cos(turn), .02, -np.sin(turn)]))
        fwd = np.array([np.sin(turn), 0, np.cos(turn)])
        up = np.cross(fwd, out)
        up = up if up[1] > 0 else -up
        a, b, d = size
        superblob(m, c + fwd * .012, [out, up, fwd], (a, b, d), color, surf, e=e, half=True, **k)
        if lod < 2:
            superblob(m, c + fwd * .012, [out, up, -fwd], (a, b, back), shell, 0, e=e, half=True, **k)
            n = 20 if lod == 0 else 10
            f = lambda v: np.sign(v) * np.abs(v) ** e
            P = [c - fwd * (back - .0105) + out * f(np.cos(x)) * a * .84 + up * f(np.sin(x)) * b * .76 for x in np.linspace(0, 2 * np.pi, n, endpoint=False)]
            m.add([c - fwd * (back - .0105)] + P, [-fwd] * (n + 1), [(0, i + 1, (i + 1) % n + 1) for i in range(n)], hexa('#aab4bd'), 3)
            if foot:
                q, s = foot
                superblob(m, q, [(.93, .22, -.3), (-.2, .97, 0), (.3, 0, .95)], s, shell, 0, e=.7, n=6 if lod == 0 else 2, m=4 if lod == 0 else 1)
            P = np.concatenate(m.pos[first:])
            self.info['mirror'] = [[round(float(a) - .002, 3), round(float(b) + .002, 3)] for a, b in zip(P.min(0), P.max(0))]
        return out, up, fwd

    def signal(self, st, size=(.026, .0135, .006), color='#e07a16', part='body', e=.35):
        """A small turn signal on the wing."""
        if self.lod == 2:
            return
        p, u, v, n = frame(self.side, st)
        a, b, c = size
        superblob(self.m[part], p + n * .001, [u, v, n], (a, b, c), hexa(color), K['clear'], n=5 if self.lod == 0 else 2, m=2, e=e)
        superblob(self.m['blink'], p + n * .002, [u, v, n], (a * .92, b * .9, c * 1.08), hexa('#ff8a1a'), 0, n=3, m=1, e=e)

    def wrap(self, path, prof, color=PAINT, surf=1, arch=None, x0=0.0, part='body', deep=.03, n=None, rake=None):
        """One band of a bumper that runs round the corner and ends at the wheel arch, cut to its curve.
        path: (x, y, z) of the bumper's face from the middle outwards (y counts for nothing); prof: (outwards, y) of the band
        from its bottom to its top; arch: (z, y, r, flat) of the opening; x0: where the band starts; deep: its returned edges;
        rake: (heights, how far the bumper stands back there, along the car)."""
        P = np.array(path, float)
        C = smooth_path(P, 1200)
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
        d = norm(np.gradient(C, axis=0) * [1, 0, 1])
        d[0] = [1, 0, 0]
        o = np.cross(d, [0, 1.0, 0])
        o = o if o[0][2] * C[0][2] > 0 else -o
        q = smooth(prof, .02 if self.lod == 0 else .06) if self.lod < 2 else [prof[0][:2], prof[len(prof) // 2][:2], prof[-1][:2]]
        a = np.interp(x0, C[:, 0], t)
        back = lambda y: 0.0 if rake is None else float(np.interp(y, *rake)) * np.sign(C[0][2])
        # Columns where the path bends; the last ones close up to the arch, every row to its own end.
        b = np.r_[0, np.arccos(np.clip((d[1:] * d[:-1]).sum(1), -1, 1))]
        w = np.cumsum(b / .11 + np.gradient(t) / .22) if self.lod == 0 else np.cumsum(b / .22 + np.gradient(t) / .4)
        ends = []
        for u, y in q:
            e = t[-1]
            if arch is not None:
                z0, y0, r, f = arch
                p = C + o * u - [0, 0, back(y)]
                into = np.hypot(p[:, 2] - z0, (y - y0) / f) < r
                e = t[np.argmax(into)] if into.any() else e
            ends.append(e)
        k = 6 if self.lod == 2 else n or max(4, int(np.ceil(np.interp(max(ends), t, w) - np.interp(a, t, w))) + 1)
        G, O = np.zeros((k, len(q), 3)), np.zeros((k, len(q), 3))
        s0 = np.interp(np.linspace(np.interp(a, t, w), np.interp(max(ends), t, w), k), w, t)
        far = np.clip((s0 - (max(ends) - .30)) / .30, 0, 1)
        for j, (u, y) in enumerate(q):
            s = s0 - far * (max(ends) - ends[j])
            for i in range(3):
                G[:, j, i] = np.interp(s, t, C[:, i])
                O[:, j, i] = np.interp(s, t, o[:, i])
            G[:, j] += O[:, j] * u - [0, 0, back(y)]
            G[:, j, 1] = y
        N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
        N = N if (N * O).sum() > 0 else -N
        if x0 <= 0:
            N[0, :, 0] = 0
            G[0, :, 0] = 0
        m, r, w_ = self.m[part], k, len(q)
        i = (np.arange(r - 1)[:, None] * w_ + np.arange(w_ - 1)).ravel()
        m.add(G.reshape(-1, 3), norm(N).reshape(-1, 3), np.concatenate([np.stack([i, i + 1, i + w_ + 1], 1), np.stack([i, i + w_ + 1, i + w_], 1)]), color, surf)
        if self.lod < 2 and deep:  # the returned edges: at the arch, and at the start of a band that leaves the middle free
            for col, sg in ((-1, 1), (0, -1)) if x0 > 0 else ((-1, 1),):
                e, b_ = G[col], G[col] - O[col] * deep
                m.add(np.stack([e, b_], 1).reshape(-1, 3), np.repeat([d[-1] * sg if col else [-1, 0, 0]], 2 * w_, 0), [f for j in range(w_ - 1) for f in ((2 * j, 2 * j + 1, 2 * j + 3), (2 * j, 2 * j + 3, 2 * j + 2))], color, surf)
        return G, O

    def lever(self, part, st, length=.13, color=CHROME, button=True):
        """A chrome lever handle with its push button (cars of the sixties)."""
        if self.lod == 2:
            return
        p, u, v, n = frame(self.side, st)
        k = dict(n=5, m=4) if self.lod == 0 else dict(n=3, m=2)
        out, A = self.m[part], [u, v, n]
        superblob(out, p + n * .030, A, (length / 2, .0085, .006), color, 3, e=.45, **k)
        for s, w in ((-1, .020), (1, .016)):
            superblob(out, p + n * .014 + u * s * (length / 2 - .012), A, (w, .0125, .017), color, 3, e=.6, **k)
        if button:
            revolve(out, p + n * .02 - u * (length / 2 + .006), n, [(.0085, 0), (.0085, .010), (0, .011)], color, 3, 12 if self.lod == 0 else 6)

    def wipers(self, blades, base, y0=.972, rise=.025, color=BLACK):
        """blades: (x from, x to, x of the arm's foot); base: (y, z) of the feet."""
        out, ch = self.car.one['body'], self.side
        for x0, x1, xp in blades:
            P = []
            for t in np.linspace(0, 1, 9):
                x = x0 + (x1 - x0) * t
                s = ch.cast((abs(x), y0 + rise * np.sin(np.pi * t * .5), 4), (0, 0, -1))
                p, n = ch.at(s)[0], ch.normal(s)[0]
                f = np.array([np.sign(x) or 1, 1, 1])
                P.append(((p + n * .008) * f, n * f))
            tube(out, [p for p, _ in P], .0045, BLACK, 4, 5, up=np.array([n for _, n in P]))
            a = P[4][0]
            b = np.array([xp, *base] if np.isscalar(xp) else xp)
            tube(out, [b, (a + b) / 2 + [0, .02, .01], a + [0, .006, .004]], .005, color, 0 if color is BLACK else 3, 5)

    def bumper(self, path, prof, color=CHROME, surf=3, part='body'):
        """A separate bumper: a profile swept along a path from the middle of the car outwards.
        path: (x, y, z); prof: (outwards, up) closed on the outside only, from the bottom to the top."""
        P = np.array(path, float)
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
        k = {0: 20, 1: 9, 2: 6}[self.lod]
        C = smooth_path(P, k)
        d = norm(np.gradient(C, axis=0))
        d[0] = norm(np.array([d[0][0], 0, 0]))
        up = np.array([0, 1.0, 0])
        o = np.cross(d, up)
        if o[0][2] * np.sign(C[0][2]) < 0:
            o = -o
        o = norm(o)
        q = smooth(prof, .015 if self.lod == 0 else .05 if self.lod == 1 else .2)
        G = C[:, None] + o[:, None] * q[None, :, 0, None] + up * q[None, :, 1, None]
        N = np.cross(np.gradient(G, axis=0), np.gradient(G, axis=1))
        ref = o[:, None] + 0 * G
        mid = len(q) // 2
        if (N[:, mid] * ref[:, mid]).sum() < 0:
            N = -N
        N[0, :, 0] = 0
        w, r = G.shape[1], G.shape[0]
        i = (np.arange(r - 1)[:, None] * w + np.arange(w - 1)).ravel()
        T = np.concatenate([np.stack([i, i + 1, i + w + 1], 1), np.stack([i, i + w + 1, i + w], 1)])
        self.m[part].add(G.reshape(-1, 3), norm(N).reshape(-1, 3), T, color, surf)
        # Closed end, and a dark back.
        e = G[-1]
        self.m[part].add(np.r_[[e.mean(0)], e], [d[-1]] * (w + 1), [(0, j + 1, j + 2) for j in range(w - 1)], color, surf)
        if self.lod < 2:
            B = np.stack([G[:, 0], G[:, -1]], 1).reshape(-1, 3)
            j = np.arange(r - 1) * 2
            self.m[part].add(B, np.repeat(-o, 2, 0), np.concatenate([np.stack([j, j + 1, j + 3], 1), np.stack([j, j + 3, j + 2], 1)]), hexa('#0c0c0d'), 0)
        return C, o

    def far_done(self):
        return self.car, self.side


def smooth_path(P, n):
    """A smooth curve through 3D points, evenly divided."""
    P = np.asarray(P, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** .5)]
    Q = np.vstack([P[1] * [-1, 1, 1], P, 2 * P[-1] - P[-2]])
    s = np.r_[-s[1], s, 2 * s[-1] - s[-2]]
    out = []
    for i in range(1, len(P)):
        for t in np.linspace(s[i], s[i + 1], 12, endpoint=i == len(P) - 1):
            a = [Q[i - 1 + k] for k in range(4)]
            z = [s[i - 1 + k] for k in range(4)]
            A = [(z[k + 1] - t) / (z[k + 1] - z[k]) * a[k] + (t - z[k]) / (z[k + 1] - z[k]) * a[k + 1] for k in range(3)]
            B = [(z[k + 2] - t) / (z[k + 2] - z[k]) * A[k] + (t - z[k]) / (z[k + 2] - z[k]) * A[k + 1] for k in range(2)]
            out.append((z[2] - t) / (z[2] - z[1]) * B[0] + (t - z[1]) / (z[2] - z[1]) * B[1])
    out = np.array(out)
    # Points where it bends, few where it is straight.
    d = norm(np.gradient(out, axis=0))
    l = np.linalg.norm(np.diff(out, axis=0), axis=1)
    b = np.arccos(np.clip((d[1:] * d[:-1]).sum(1), -1, 1))
    w = np.r_[0, np.cumsum(b / .16 + l / .25)]
    k = np.linspace(0, w[-1], n)
    return np.stack([np.interp(k, w, out[:, j]) for j in range(3)], 1)
