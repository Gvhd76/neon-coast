"""Things made round the head of each body: headscarves, caps, helmets, glasses. Each is a grid of the same size for every body."""
import numpy as np
import cv2

TAU = 2 * np.pi


def grid_quads(r, c, wrap):
    q = []
    for j in range(r - 1):
        for i in range(c if wrap else c - 1):
            k = (i + 1) % c
            q.append([j * c + i, j * c + k, (j + 1) * c + k, (j + 1) * c + i])
    return np.array(q)


class Head:
    """How far the head reaches in every direction from its middle."""

    def __init__(self, pos, head):
        P = pos[head]
        self.top = P[:, 1].max()
        self.c = np.array([0, self.top - 0.115, (P[:, 2].max() + P[:, 2].min()) / 2 - 0.012])
        self.P = P
        d = P - self.c
        self.r = np.linalg.norm(d, axis=1)
        self.d = d / self.r[:, None]

    def reach(self, D, spread=0.985):
        """Distance to the skin along unit directions D (n, 3), a little smoothed."""
        out = np.zeros(len(D))
        for i in range(0, len(D), 256):
            c = D[i:i + 256] @ self.d.T
            w = np.where(c > spread, (c - spread) ** 2, 0)
            s = w.sum(1)
            near = np.argmax(c, 1)
            out[i:i + 256] = np.where(s > 1e-12, (w * self.r).sum(1) / np.maximum(s, 1e-12), self.r[near])
        return out


def smooth(P, r, c, wrap, n):
    G = P.reshape(r, c, 3).copy()
    for _ in range(n):
        a = np.roll(G, 1, 1), np.roll(G, -1, 1)
        S = (a[0] + a[1]) / 2
        if not wrap:
            S[:, 0], S[:, -1] = G[:, 0], G[:, -1]
        V = G.copy()
        V[1:-1] = (G[:-2] + G[2:]) / 2
        N = G * 0.5 + S * 0.25 + V * 0.25
        N[0] = G[0]
        G = N
    return G.reshape(-1, 3)


def scarf(H, body, neck_y):
    """A headscarf: a hood round the face and a loose wrap round the neck. body: points of whatever it lies on."""
    A, R = 40, 13
    P = []
    a = np.arange(A) / A * TAU  # 0 = up over the forehead, round by the left side of the head
    up = np.cos(a)
    open_ = np.radians(np.where(up > 0, 46 + 8 * (1 - up), 54 + 19 * -up))
    for j in range(R):
        t = j / (R - 1)
        psi = open_ + (np.radians(176) - open_) * t ** 0.9
        D = np.stack([np.sin(psi) * np.sin(a), np.sin(psi) * np.cos(a), np.cos(psi)], -1)
        r = np.maximum(H.reach(D, 0.965), H.reach(D, 0.9985) - 0.001)  # (the ears too)
        # Lower down the cloth hangs from the back of the head to the shoulders.
        fall = np.clip(-D[:, 1] - 0.35, 0, 1) * np.clip((psi - 1.6) / 0.6, 0, 1)
        lift = 0.009 + 0.011 * np.sin(min(1, t * 1.4) * np.pi / 2) + 0.014 * np.exp(-((t - 0.55) / 0.2) ** 2) * np.clip(D[:, 1] + 0.4, 0, 1)
        fold = 0.0035 * np.sin(7 * a + 5 * t) * min(1, 3 * t) + 0.002 * np.sin(13 * a - 9 * t) * min(1, 3 * t)
        P.append(H.c + D * (r + lift + fold + fall * 0.01)[:, None])
    hood = smooth(np.concatenate(P), R, A, True, 2)
    q = [grid_quads(R, A, True)]
    uv = [np.stack([np.tile(a / TAU, R), np.repeat(np.arange(R) / (R - 1), A) * 0.55], -1)]
    # The wrap: rings from under the jaw down over the collar.
    C = 36
    b = np.arange(C) / C * TAU  # 0 = front
    N = 8
    ring = []
    for j in range(N):
        t = j / (N - 1)
        y = neck_y + 0.038 - 0.15 * t
        yy = y - 0.055 * t * np.clip(np.cos(b), 0, 1) ** 2  # (deeper in front)
        rr = np.zeros(C)
        dirs = np.stack([np.sin(b), np.cos(b)], -1)
        c = np.array([0, H.c[2] - 0.022 - 0.012 * t])
        q2 = body[:, [0, 2]] - c
        L = np.linalg.norm(q2, axis=1)
        for i in range(C):
            m = (np.abs(body[:, 1] - yy[i]) < 0.017) & ((q2 @ dirs[i]) > 0.93 * L)
            rr[i] = L[m].max() if m.any() else 0.07
        rr = np.minimum(rr, 0.142)
        k = np.array([0.25, 0.5, 0.25])
        for _ in range(3):
            rr = np.convolve(np.r_[rr[-1], rr, rr[0]], k, 'valid')
        puff = 0.006 + 0.026 * np.sin(np.pi * min(1, t * 1.1)) + 0.004 * t + 0.006 * np.sin(3 * b + 9 * t) + 0.004 * np.sin(8 * b - 13 * t)
        rr = np.maximum(rr, 0.058) + puff
        ring.append(np.stack([c[0] + rr * np.sin(b), yy + 0.004 * np.sin(5 * b + 2), c[1] + rr * np.cos(b)], -1))
    wrap = smooth(np.concatenate(ring), N, C, True, 2)
    q.append(grid_quads(N, C, True)[:, ::-1] + len(hood))
    uv.append(np.stack([np.tile(b / TAU, N), 0.55 + 0.45 * np.repeat(np.arange(N) / (N - 1), C)], -1))
    return np.concatenate([hood, wrap]), np.concatenate(q), np.concatenate(uv), (R * A, N * C)


def dome(H, rows, cols, low, ease, spread=0.96):
    """A cap over the crown down to the height low(a) (a = 0 front) above the middle of the head: rings from the edge up to the top."""
    a = np.arange(cols) / cols * TAU
    P = []
    y0 = low(a)
    for j in range(rows):
        t = j / (rows - 1)
        e0 = np.arcsin(np.clip(y0 / 0.105, -0.9, 0.9))
        el = e0 + (np.radians(89.5) - e0) * t
        D = np.stack([np.cos(el) * np.sin(a), np.sin(el), np.cos(el) * np.cos(a)], -1)
        P.append(H.c + D * (np.maximum(H.reach(D, spread), H.reach(D, 0.9985) - 0.006) + ease(t, a))[:, None])
    return np.concatenate(P), grid_quads(rows, cols, True), a


def visor(edge, a, span, out, drop, rows=4, th=0.004):
    """The peak of a cap: from the front of its edge (cols, 3), both faces."""
    m = np.abs((a + np.pi) % TAU - np.pi) < span
    idx = np.nonzero(m)[0]
    ang = (a[idx] + np.pi) % TAU - np.pi
    o = np.argsort(ang)
    idx, ang = idx[o], ang[o]
    E = edge[idx]
    P = []
    for s in (1, -1):
        for j in range(rows):
            t = j / (rows - 1)
            k = np.sqrt(np.clip(1 - (ang / span) ** 2, 0, 1))
            p = E.copy()
            p[:, 2] += out * k * t
            p[:, 0] *= 1 - 0.02 * t
            p[:, 1] += -drop * t * k - 0.006 * t * (ang / span) ** 2 * 3 + (0 if s > 0 else -th)
            P.append(p)
    n = len(idx)
    q1 = grid_quads(rows, n, False)[:, ::-1]
    q2 = grid_quads(rows, n, False) + rows * n
    rim = np.array([[(rows - 1) * n + i, (rows - 1) * n + i + 1, (2 * rows - 1) * n + i + 1, (2 * rows - 1) * n + i] for i in range(n - 1)])[:, ::-1]
    return np.concatenate(P), np.concatenate([q1, q2, rim]), n


def out_of(P, q, c):
    """Quads turned so that they face away from c."""
    a, b, d = P[q[:, 0]], P[q[:, 1]], P[q[:, 3]]
    n = np.cross(b - a, d - a)
    f = (n * (P[q].mean(1) - c)).sum(1) < 0
    q = q.copy()
    q[f] = q[f][:, ::-1]
    return q


def hat(H, kind):
    """Positions, quads, part of each vertex (0 cloth, 1 trim) and uv of a hat."""
    c = H.c
    if kind == 'cap':
        P, q, a = dome(H, 7, 28, lambda a: 0.026 + 0.031 * np.cos(a), lambda t, a: 0.014 + 0.011 * np.sin(np.pi * min(1, t * 1.3)))
        V, q2, _ = visor(P[:28], a, 1.12, 0.07, 0.008)
        return np.concatenate([P, V]), np.concatenate([out_of(P, q, c), q2 + len(P)]), np.zeros(len(P) + len(V))
    if kind == 'beanie':
        P, q, a = dome(H, 8, 26, lambda a: 0.028 - 0.03 * (1 - np.cos(a)) / 2, lambda t, a: 0.012 - 0.004 * (t > 0.2) + 0.010 * np.sin(np.pi * t) + 0.012 * (t > 0.95))
        return P, out_of(P, q, c), np.zeros(len(P))
    if kind == 'hardhat':
        P, q, a = dome(H, 7, 28, lambda a: 0.046 + 0 * a, lambda t, a: 0.026 + 0.008 * np.sin(np.pi * t) + 0.004 * np.exp(-(np.sin(a) / 0.18) ** 2) * (t > 0.1))
        e = P[:28]
        d = e - c
        d[:, 1] = 0
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        rim = e + d * (0.018 + 0.03 * np.clip(np.cos(a), 0, 1) ** 2)[:, None] + np.array([0, -0.008, 0])
        low = rim + np.array([0, -0.004, 0])
        inn = e + np.array([0, -0.006, 0]) - d * 0.004
        n = len(P)
        ring = lambda i, j: np.array([[i + k, i + (k + 1) % 28, j + (k + 1) % 28, j + k] for k in range(28)])
        Q = np.concatenate([out_of(P, q, c), ring(0, n)[:, ::-1], ring(n, n + 28)[:, ::-1], ring(n + 28, n + 56)[:, ::-1]])
        return np.concatenate([P, rim, low, inn]), Q, np.zeros(n + 84)
    if kind == 'police':
        # A band round the head, a crown that flares over it, a black peak.
        cols = 28
        base, _, a = dome(H, 2, cols, lambda a: 0.034 + 0.018 * np.cos(a), lambda t, a: 0.013 + 0 * a)
        e = base[:cols]
        mid = e.mean(0)
        R = []
        for (k, dy, f) in ((1.0, 0.0, 0), (1.02, 0.034, 0), (1.21, 0.062, 1), (1.27, 0.073, 1), (1.20, 0.081, 1), (0.8, 0.088, 1), (0.05, 0.09, 1)):
            p = mid + (e - mid) * np.array([k, 1, k])
            p[:, 1] += dy + f * (0.018 * np.clip(np.cos(a), 0, 1) - 0.004)
            R.append(p)
        P = np.concatenate(R)
        q = out_of(P, grid_quads(len(R), cols, True), c)
        V, q2, _ = visor(e, a, 1.0, 0.05, 0.026)
        part = np.r_[np.ones(2 * cols), np.zeros(5 * cols), np.ones(len(V))]
        return np.concatenate([P, V]), np.concatenate([q, q2 + len(P)]), part
    if kind == 'sunhat':
        cols = 28
        P, q, a = dome(H, 6, cols, lambda a: 0.042 + 0 * a, lambda t, a: 0.014 + 0.014 * t)
        e = P[:cols]
        d = e - c
        d[:, 1] = 0
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        r1 = e + d * 0.045 + np.array([0, -0.004, 0])
        r2 = e + d * 0.085 + np.stack([0 * a, -0.016 + 0.008 * np.cos(2 * a), 0 * a], -1)
        n = len(P)
        ring = lambda i, j: np.array([[i + k, i + (k + 1) % cols, j + (k + 1) % cols, j + k] for k in range(cols)])
        return np.concatenate([P, r1, r2]), np.concatenate([out_of(P, q, c), ring(0, n)[:, ::-1], ring(n, n + cols)[:, ::-1]]), np.r_[np.ones(cols * 2), np.zeros(n)]
    if kind == 'helmet':
        # A motorcyclist's: a shell down to the jaw, open at the face, with a tinted visor over the opening.
        A, R = 36, 11
        a = np.arange(A) / A * TAU
        up = np.cos(a)
        open_ = np.radians(np.where(up > 0, 40 + 24 * (1 - up), 64 - 8 * -up))
        G = []
        for j in range(R):
            t = j / (R - 1)
            psi = open_ + (np.radians(178) - open_) * t
            D = np.stack([np.sin(psi) * np.sin(a), np.sin(psi) * np.cos(a), np.cos(psi)], -1)
            D[:, 1] = np.maximum(D[:, 1], -0.82)
            D /= np.linalg.norm(D, axis=1, keepdims=True)
            r = np.maximum(H.reach(D, 0.94), 0.105) + 0.024 + 0.01 * np.clip(D[:, 2], 0, 1)
            G.append(c + D * np.minimum(r, 0.158)[:, None])
        shell = smooth(np.concatenate(G), R, A, True, 2)
        q = out_of(shell, grid_quads(R, A, True), c)
        rows = 4
        V = []
        for j in range(rows):
            t = j / (rows - 1)
            psi = open_ * (1.03 - t * 0.97)
            D = np.stack([np.sin(psi) * np.sin(a), np.sin(psi) * np.cos(a), np.cos(psi)], -1)
            V.append(c + D * 0.137)
        V = np.concatenate(V)
        V[:A] = c + (shell[:A] - c) * 0.985
        return np.concatenate([shell, V]), np.concatenate([q, out_of(V, grid_quads(rows, A, True), c) + len(shell)]), np.r_[np.zeros(len(shell)), np.ones(len(V))]
    if kind == 'band':
        P, _, a = dome(H, 2, 26, lambda a: 0.04 + 0.006 * np.cos(a), lambda t, a: 0.006 + 0 * a)
        e = P[:26]
        d = e - c
        d[:, 1] = 0
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        top = e + np.array([0, 0.03, 0]) - d * 0.006
        Q = np.concatenate([e, e + d * 0.003 + [0, 0.012, 0], top])
        return Q, out_of(Q, grid_quads(3, 26, True), c), np.zeros(78)
    raise KeyError(kind)


def glasses(eyeL, eyeR, front, ear, dark):
    """A thin frame, two arms and (when dark) tinted panes. front: z of the brow, ear: (x, y, z) of the left ear's top."""
    P, Q, part = [], [], []

    def tube(path, r, closed):
        path = np.asarray(path)
        n, k = len(path), 4
        t = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        up = np.array([0, 1, 0.01])
        s = np.cross(t, np.where(np.abs(t @ up)[:, None] > 0.9, [[0, 0, 1.0]], [up]))
        s /= np.linalg.norm(s, axis=1, keepdims=True)
        u = np.cross(s, t)
        i0 = sum(map(len, P))
        G = np.concatenate([path + r * (np.cos(b) * s + np.sin(b) * u) for b in np.arange(k) / k * TAU + 0.785])
        P.append(G)
        part.append(np.zeros(len(G)))
        for b in range(k):
            c = (b + 1) % k
            for i in range(n if closed else n - 1):
                j = (i + 1) % n
                Q.append([i0 + b * n + i, i0 + b * n + j, i0 + c * n + j, i0 + c * n + i])
        return i0

    z = front + 0.012
    for e, sd in ((eyeL, 1), (eyeR, -1)):
        b = np.arange(14) / 14 * TAU
        cx, cy = e[0] * 1.06, e[1] - 0.004
        sq = 1 / np.maximum(np.abs(np.cos(b)) ** 3 + np.abs(np.sin(b)) ** 3, 1e-3) ** (1 / 3)
        rx, ry = 0.0235, 0.0185
        loop = np.stack([cx + rx * sq * np.cos(b), cy + ry * sq * np.sin(b), z - 0.10 * np.abs(rx * sq * np.cos(b) * sd + 0.0235) * 0.6], -1)
        tube(loop, 0.0013 if not dark else 0.0018, True)
        if dark:
            i0 = sum(map(len, P))
            G = np.concatenate([loop, [loop.mean(0) + [0, 0, 0.002]]])
            P.append(G)
            part.append(np.ones(15))
            for i in range(0, 14, 2):
                Q.append([i0 + 14, i0 + i, i0 + i + 1, i0 + (i + 2) % 14])
        hinge = np.array([cx + sd * rx, cy + 0.007, z - 0.004])
        tip = np.array([sd * ear[0], ear[1], ear[2]])
        tube([hinge, hinge * 0.5 + tip * 0.5 + [sd * 0.002, 0, 0], tip, tip + [0, -0.02, -0.018]], 0.0014, False)
    x = eyeL[0] * 1.06 - 0.0225
    tube([[x, eyeL[1] + 0.001, z], [0, eyeL[1] + 0.004, z + 0.003], [-x, eyeL[1] + 0.001, z]], 0.0014, False)
    P = np.concatenate(P)
    Q = np.array(Q)
    return P, Q, np.concatenate(part)


def box(c, h, e=0.35, nu=16, nv=8):
    """A box with round edges."""
    pw = lambda x: np.sign(x) * np.abs(x) ** e
    v = np.linspace(-np.pi / 2, np.pi / 2, nv)
    u = np.arange(nu) / nu * TAU
    P = np.array([[c[0] + h[0] * pw(np.cos(a)) * pw(np.cos(b)), c[1] + h[1] * pw(np.sin(a)), c[2] + h[2] * pw(np.cos(a)) * pw(np.sin(b))] for a in v for b in u])
    return P, out_of(P, grid_quads(nv, nu, True), np.asarray(c))


def ribbon(path, out, half, th=0.004, closed=False):
    """A strap along a path: out = away from the body, half = half its width."""
    path, out = np.asarray(path), np.asarray(out)
    t = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    s = np.cross(t, out)
    s /= np.linalg.norm(s, axis=1, keepdims=True)
    o = np.cross(s, t)
    P = np.concatenate([path + s * half + o * th, path - s * half + o * th, path - s * half - o * th * 0, path + s * half - o * th * 0])
    n = len(path)
    q = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for a, b in ((0, 1), (1, 2), (3, 0)):
            q.append([a * n + i, b * n + i, b * n + j, a * n + j])
    q = np.array(q)
    # (Seen from outside.)
    a, b, d = P[q[:, 0]], P[q[:, 1]], P[q[:, 3]]
    m = path[q[:, 0] % n]
    f = (np.cross(b - a, d - a) * (P[q].mean(1) - m + out[q[:, 0] % n] * 1e-4)).sum(1) < 0
    q[f] = q[f][:, ::-1]
    return P, q


def lay(worn, c, u, w, angles, gap):
    """How a strap in the plane (u, w) through c lies on what is worn."""
    n = np.cross(u, w)
    d = worn - c
    near = d[np.abs(d @ n) < 0.022]
    path, out = [], []
    for a in angles:
        k = np.cos(a) * u + np.sin(a) * w
        r = near @ k
        side = np.linalg.norm(near - r[:, None] * k, axis=1)
        m = (side < 0.03) & (r > 0)
        path.append((r[m].max() if m.any() else 0.1) + gap)
        out.append(k)
    r = np.array(path)
    for _ in range(3):
        r[1:-1] = np.maximum(r[1:-1], (r[:-2] + r[2:]) / 2 * 0.5 + r[1:-1] * 0.5)
    out = np.array(out)
    return c + out * r[:, None], out


def bag(kind, worn, J, B):
    """Things people carry: positions, quads, part (0 cloth, 1 strap), bone weights."""
    P, Q, part, W = [], [], [], []
    n = 0

    def add(pq, pt, wt):
        nonlocal n
        p, q = pq
        P.append(p)
        Q.append(q + n)
        part.append(np.full(len(p), pt))
        W.append(wt(p) if callable(wt) else np.repeat(wt[None], len(p), 0))
        n += len(p)
    nb = len(J)
    one = lambda **k: np.array([k.get(b, 0) for b in B])
    back = one(spine3=0.6, chest=0.4)

    def soft(p):
        t = np.clip((p[:, 1] - 1.05) / 0.3, 0, 1)[:, None]
        return t * one(chest=1.0) + (1 - t) * one(spine2=0.6, spine=0.4)
    core = worn[(np.abs(worn[:, 0]) < 0.19)]
    if kind == 'backpack':
        z = core[(core[:, 1] > 1.12) & (core[:, 1] < 1.38), 2].min()
        add(box((0, 1.235, z - 0.062), (0.145, 0.205, 0.068), 0.36, 18, 9), 0, back)
        add(box((0, 1.16, z - 0.135), (0.105, 0.095, 0.028), 0.4, 14, 6), 0, back)
        for s in (1, -1):
            c = np.array([s * 0.088, 1.29, (core[:, 2].min() + core[:, 2].max()) / 2])
            path, out = lay(core, c, np.array([0, 1.0, 0]), np.array([0, 0, 1.0]), np.radians(np.linspace(-75, 104, 16)), 0.004)
            # (Outwards on the way down the chest.)
            path[:, 0] += s * 0.05 * np.clip((1.36 - path[:, 1]) / 0.2, 0, 1) * (path[:, 2] > c[2])
            end = np.array([[s * 0.125, 1.08, z - 0.01]])
            path, out = np.concatenate([path, [[s * 0.152, 1.14, c[2] + 0.03]], end]), np.concatenate([out, [[s * 1.0, 0, 0.2]], [[s * 0.7, 0, -0.7]]])
            add(ribbon(path, out, 0.017), 1, soft)
    elif kind == 'bag':
        c = np.array([0, 1.17, (core[:, 2].min() + core[:, 2].max()) / 2])
        u = np.array([0.42, 0.9, 0.0])
        u /= np.linalg.norm(u)
        path, out = lay(core, c, u, np.array([0, 0, 1.0]), np.arange(26) / 26 * TAU, 0.007)
        add(ribbon(path, out, 0.009, 0.003, True), 1, soft)
        low = path[np.argmin(path[:, 1])]
        add(box((low[0] - 0.035, low[1] - 0.075, low[2] - 0.06), (0.045, 0.095, 0.125), 0.32, 16, 7), 0, one(hips=1.0))
    elif kind == 'briefcase':
        h = J[list(B).index('fingersL')]
        at = (h[0] + 0.0, h[1] - 0.225, h[2] + 0.02)
        hand = one(handL=1.0)
        add(box(at, (0.045, 0.145, 0.2), 0.22, 16, 6), 0, hand)
        a = np.linspace(0, np.pi, 9)
        path = np.stack([np.full(9, at[0]), at[1] + 0.14 + 0.05 * np.sin(a) ** 0.6, at[2] + 0.055 * np.cos(a)], -1)
        out = np.stack([np.zeros(9), np.sin(a) + 0.05, np.cos(a)], -1)
        add(ribbon(path, out, 0.009, 0.012), 1, hand)
    return np.concatenate(P), np.concatenate(Q), np.concatenate(part), np.concatenate(W)
