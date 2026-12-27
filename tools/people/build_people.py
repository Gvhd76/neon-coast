"""Builds public/assets/people.bin: the bodies, faces, clothes, hair and hats of the people of the town, to be put
together in the game (src/entities/People.js). Run: python3 build_people.py  (about a minute)"""
import io
import json
import os
import sys
import time
import zlib
import numpy as np
import cv2
from PIL import Image
import meshoptimizer as mo
from scipy.spatial import cKDTree
from shapes import SHAPES, MEN, WOMEN, Shape, Base, DATA, B, BONES
from rig import top4
from mhfile import Garment, SYS
from atlas import Atlas, load, shrink, spread, grey, tilt_from_normal, tilt_from_light, bake, sample, dilate, to_lin, to_srgb, FACE, W, H
import wraps

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
say = lambda *a: print('%5.1fs' % (time.time() - T0), *a, flush=True)

# What the game tints each vertex with, and how the light treats it.
SLOT = {n: i for i, n in enumerate(['skin', 'top', 'bottom', 'accent', 'shoe', 'hair', 'plain', 'hat', 'leather', 'eye', 'trim', 'glass', 'frame'])}
STUFF = {'cloth': 0, 'eye': 70, 'hair': 128, 'skin': 255}

base = Base(DATA)
PEOPLE = {k: Shape(k, base) for k in SHAPES}
REF = np.mean([PEOPLE[k].pos for k in SHAPES], axis=0)
ACC = PEOPLE['m1'].acc
AT = Atlas()
PARTS = {}
say('bodies')


def tri_of(quads):
    q = np.asarray(quads)
    if q.shape[1] == 3:
        return q
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]], 1).reshape(-1, 3)
    return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]


def normals(pos, tris):
    n = np.zeros_like(pos)
    f = np.cross(pos[tris[:, 1]] - pos[tris[:, 0]], pos[tris[:, 2]] - pos[tris[:, 0]])
    for k in range(3):
        np.add.at(n, tris[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


import ctypes
_f = mo.simplifier.lib.meshopt_simplifyWithAttributes  # (the binding leaves its types out)
_u, _fl, _n = ctypes.POINTER(ctypes.c_uint), ctypes.POINTER(ctypes.c_float), ctypes.c_size_t
_f.argtypes = [_u, _u, _n, _fl, _n, _n, _fl, _n, _fl, _n, ctypes.POINTER(ctypes.c_ubyte), _n, ctypes.c_float, ctypes.c_uint, _fl]
_f.restype = _n


def simplify(idx, P, attr, wts, target, err=0.2, lock=None, opt=0):
    idx = np.ascontiguousarray(idx.reshape(-1), np.uint32)
    out = np.zeros_like(idx)
    n = mo.simplify_with_attributes(out, idx, np.ascontiguousarray(P, np.float32), np.ascontiguousarray(attr, np.float32), np.asarray(wts, np.float32),
                                    target_index_count=int(target) * 3, target_error=err, vertex_lock=np.zeros(len(P), np.uint8) if lock is None else lock, options=opt)
    return out[:n].reshape(-1, 3).astype(int)


def part(name, who, pos_of, tris, corner_uv, acc, slot, stuff, lods, warp=None, weld_n=None, tag=None, wts=(0.6, 0.6, 0.6, 0.8, 0.8), err=0.25):
    """Registers a piece: pos_of[shape] (n, 3), triangles, uv of each corner (m, 3, 2), bone weights, slot per
    vertex or name, and how many triangles each level of detail may have."""
    uvk = np.round(corner_uv.reshape(-1, 2) * 8192).astype(np.int64)
    key = np.concatenate([tris.reshape(-1, 1), uvk], 1)
    uq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    v = uq[:, 0]
    uv = corner_uv.reshape(-1, 2)[first]
    idx = inv.reshape(-1, 3)
    ref = np.mean([pos_of[k] for k in who], 0)
    N = normals(ref, tris)
    P = warp(ref) if warp else ref
    levels = []
    cur = idx
    # (A cuff stays a cuff: colours do not run into each other as the corners get fewer.)
    kind = np.zeros(len(v)) if isinstance(slot, str) else np.asarray(slot)[v] / len(SLOT)
    attr = np.concatenate([N[v], uv * np.array([W, H]) / 400, kind[:, None]], 1)
    for t in lods:
        if len(cur) > t:
            cur = simplify(cur, P[v], attr, (*wts, 6), t, err)
        levels.append(cur)
    used = np.unique(np.concatenate([l.reshape(-1) for l in levels]))
    back = np.full(len(v), -1)
    back[used] = np.arange(len(used))
    v, uv = v[used], uv[used]
    levels = [back[l] for l in levels]
    si, sw = top4(acc[v])
    PARTS[name] = dict(
        v=v, uv=uv, si=si, sw=sw, lod=levels, who=who,
        slot=np.full(len(v), SLOT[slot]) if isinstance(slot, str) else np.asarray(slot)[v],
        stuff=np.full(len(v), STUFF[stuff]) if isinstance(stuff, str) else np.asarray(stuff)[v],
        pos={k: pos_of[k][v] for k in who}, nrm={k: normals(pos_of[k], tris)[v] for k in who}, tag=None if tag is None else np.asarray(tag)[v])
    say(name, len(v), [len(l) for l in levels])
    return PARTS[name]


# ------------------------------------------------------------------------------------------------ the face map
faces = [i for i, g in enumerate(base.fgroup) if g == 'body']
Q = np.array([base.faces[i] for i in faces])
QT = np.array([base.ftex[i] for i in faces])
VT = base.vt.copy()
VT[:, 1] = 1 - VT[:, 1]
on_head = (VT[QT][:, :, 0].min(1) > 0.632) & (VT[QT][:, :, 1].min(1) > 0.12) & (VT[QT][:, :, 1].max(1) < 0.86)
on_head &= REF[Q][:, :, 1].min(1) > 1.3
headv = np.unique(Q[on_head])
EYE = np.mean([PEOPLE[k].eyes['L'] for k in SHAPES], 0)
CROWN = REF[headv, 1].max()
CHIN = EYE[1] - 0.108
AXIS = (REF[headv, 2].max() + REF[headv, 2].min()) / 2 - 0.02
say('eye', EYE.round(3), 'crown', CROWN.round(3), 'head verts', len(headv), 'neck to', REF[headv, 1].min().round(3))


def face_st(p):
    """Where a point of the head is in its picture: round the head and down it, most of the room given to the face."""
    th = np.arctan2(p[:, 0], p[:, 2] - AXIS)
    u = np.abs(th) / np.pi
    s = 0.5 - 0.5 * np.sign(th) * (0.84 * np.tanh(2.2 * u) / np.tanh(2.2) + 0.16 * u)
    y = p[:, 1]
    low = REF[headv, 1].min()
    # (Over the crown the way to the top is measured along the skull, not in height.)
    t = np.interp(y, [low - 0.002, EYE[1] - 0.1, EYE[1] + 0.045, CROWN], [1.0, 0.90, 0.21, 0.0])
    return np.stack([s, t], 1)


ST = face_st(REF)
FT, FTT = tri_of(Q[on_head]), tri_of(QT[on_head])
st = ST[FT]
wrap = np.ptp(st[..., 0], axis=1) > 0.5
st[wrap] = np.where((st[wrap][..., :1] < 0.5) & (np.arange(2) == 0), 1.0, st[wrap])
# Eyelid rims: edges of the skin round the openings of the eyes.
ex = np.minimum(np.linalg.norm(REF - EYE, axis=1), np.linalg.norm(REF - EYE * [-1, 1, 1], axis=1))


def overlay(img, folder, name, tint, k, w, h, soft=0):
    """Brows and lashes, laid on the face as they lie in front of it."""
    g = Garment(folder, name)
    P = np.mean([PEOPLE[s].wear(g)[0] for s in SHAPES], 0)
    q, t = tri_of(g.faces), tri_of(g.fuv)
    d = face_st(P)[q]
    src = g.vt[t].copy()
    src[..., 1] = 1 - src[..., 1]
    m, mask = bake(d.reshape(-1, 2), src.reshape(-1, 2), np.arange(len(q) * 3).reshape(-1, 3), w, h)
    tex = load(f'{folder}/{name}.png', 'RGBA')
    n = tex.shape[0]
    a = cv2.GaussianBlur(tex[..., 3], (0, 0), n / 900)
    al = sample(np.repeat(a[..., None], 3, -1), m)[..., 0] * mask * k
    if soft:
        al = np.clip(cv2.GaussianBlur(al, (0, 0), soft) * 1.4, 0, 1)
    return img * (1 - al[..., None]) + np.array(tint, np.float32) * al[..., None]


fw, fh = FACE
SS = 2
# The photographs are toned to the skin of the body they sit on.
bodyref = {}
for sex, f in (('m', 'young_lightskinned_male_diffuse'), ('f', 'young_lightskinned_female_diffuse')):
    bodyref[sex] = cv2.GaussianBlur(load(f'skins/textures/{f}.png'), (0, 0), 1.6)
edge = [(a, b) for a, b in zip(FT.reshape(-1), FTT.reshape(-1)) if REF[a, 1] < REF[headv, 1].min() + 0.03]
nb_u = VT[[b for _, b in edge]]
m_face, mask_face = bake(st.reshape(-1, 2), VT[FTT].reshape(-1, 2), np.arange(len(FT) * 3).reshape(-1, 3), fw * SS, fh * SS)
bodyv = {}
for q, t in zip(Q[~on_head], QT[~on_head]):
    for a, b in zip(q, t):
        bodyv[a] = b
seam = [(VT[b], VT[bodyv[a]]) for a, b in {(a, b) for a, b in zip(FT.reshape(-1), FTT.reshape(-1))} if a in bodyv]
seam_h, seam_b = np.array([s[0] for s in seam]), np.array([s[1] for s in seam])
say('seam', len(seam))
SKIN_MEAN = {}
for k, S in SHAPES.items():
    img = load(f'skins/textures/{S["skin"]}.png')
    at = lambda im, uv: sample(im, uv[None].astype(np.float32))[0]
    soft = cv2.GaussianBlur(img, (0, 0), 6)
    gain = to_lin(at(bodyref[k[0]], seam_b)).mean(0) / to_lin(at(soft, seam_h)).mean(0)
    c = sample(cv2.GaussianBlur(img, (0, 0), 0.8), m_face)
    c = to_srgb(np.clip(to_lin(c) * gain, 0, 1)).astype(np.float32)
    L0 = c.mean(-1)
    old = S['age'] > 0.75
    c = overlay(c, f'eyebrows/eyebrow{S["brow"]}', f'eyebrow{S["brow"]}', (0.42, 0.38, 0.34) if old else (0.13, 0.09, 0.07), 0.8, fw * SS, fh * SS)
    c = overlay(c, 'eyelashes/eyelashes0' + ('1' if k[0] == 'f' else '3'), 'eyelashes0' + ('1' if k[0] == 'f' else '3'), (0.10, 0.07, 0.06), S['lash'] * (0.75 if k[0] == 'f' else 0.35), fw * SS, fh * SS, 0.6)
    c, _ = dilate(c, mask_face, 6)
    tilt = tilt_from_light(cv2.GaussianBlur(L0, (0, 0), 1.0), 1.1 if old else 0.8, 1.6)
    AT.cell('face_' + k)
    AT.put('face_' + k, cv2.resize(c, (fw, fh), interpolation=cv2.INTER_AREA), None, cv2.resize(tilt * mask_face[..., None], (fw, fh), interpolation=cv2.INTER_AREA))
    cheek = c[int(fh * SS * 0.5):int(fh * SS * 0.62), int(fw * SS * 0.3):int(fw * SS * 0.7)]
    SKIN_MEAN[k] = to_lin(cheek).mean((0, 1))
say('faces')
# ------------------------------------------------------------------------------------------------ other pictures
BODY_BOX = (0.0, 0.015, 0.76, 0.335)
HAND_BOX = (0.375, 0.795, 0.775, 0.995)
for s in 'mf':
    AT.cell('body_' + s)
    AT.put('body_' + s, shrink(bodyref[s], BODY_BOX, 512, 224), None, tilt_from_light(shrink(bodyref[s], BODY_BOX, 512, 224).mean(-1), 0.6))
for s in 'mf':
    AT.cell('hand_' + s)
    AT.put('hand_' + s, shrink(bodyref[s], HAND_BOX, 256, 128), None, tilt_from_light(shrink(bodyref[s], HAND_BOX, 256, 128).mean(-1), 1.2, 0.8))

CLOTH = {}


def cloth_cell(name, folder, tex, box, colour=None, normal=None, ao=None, erase=(), keep=1.0, mid=0.5, own=()):
    """A garment's picture without its colour. erase: boxes painted over from their surroundings (emblems); own: boxes that keep their colours."""
    img = load(f'{folder}/{tex}.png', 'RGBA', 1024)
    n = img.shape[0]
    rgb = img[..., :3].copy()
    for (x0, y0, x1, y1, thr) in erase:
        a = (slice(int(y0 * n), int(y1 * n)), slice(int(x0 * n), int(x1 * n)))
        sub = rgb[a]
        bg = np.median(sub.reshape(-1, 3), 0)
        bad = (np.abs(sub - bg).max(-1) > thr).astype(np.uint8)
        bad = cv2.dilate(bad, np.ones((5, 5), np.uint8))
        small = cv2.inpaint((sub * 255).astype(np.uint8), bad, 5, cv2.INPAINT_TELEA)
        rgb[a] = small.astype(np.float32) / 255
    uvm = CLOTH[name]['mask'](n)
    g = grey(rgb, uvm, mid, keep)
    for b in own:
        a = (slice(int(b[1] * n), int(b[3] * n)), slice(int(b[0] * n), int(b[2] * n)))
        g[a] = to_srgb(to_lin(rgb[a]) * (b[4] if len(b) > 4 else 1.0))
    if ao:
        g = g * (0.35 + 0.65 * load(f'{folder}/{ao}.png', most=1024)[..., :1])
    g = spread(g, uvm)
    w, h = AT.cell(name)[2:]
    tilt = None
    if normal:
        tilt = shrink(np.concatenate([load(f'{folder}/{normal}.png', most=1024)], -1), box, w, h)
        tilt = tilt_from_normal(tilt)
    else:
        tilt = tilt_from_light(shrink(g, box, w, h).mean(-1), 1.4)
    AT.put(name, shrink(g, box, w, h), None, tilt)


def uv_mask(g, fs):
    t = tri_of(g.fuv[fs])

    def f(n):
        m = np.zeros((n, n), np.uint8)
        p = g.vt[t].copy()
        p[..., 1] = 1 - p[..., 1]
        for q in (p * n * 16).round().astype(np.int32):
            cv2.fillConvexPoly(m, q, 1, shift=4)
        return cv2.dilate(m, np.ones((3, 3), np.uint8)).astype(np.float32)
    return f


def cell_uv(g, fs, cell, box):
    t = g.vt[tri_of(g.fuv[fs])].copy()
    t[..., 1] = 1 - t[..., 1]
    s = (t[..., 0] - box[0]) / (box[2] - box[0])
    r = (t[..., 1] - box[1]) / (box[3] - box[1])
    return AT.uv(cell, s, r), t


def bounds(g, fs, m=0.006):
    t = g.vt[np.unique(g.fuv[fs])]
    return (max(0, t[:, 0].min() - m), max(0, 1 - t[:, 1].max() - m), min(1, t[:, 0].max() + m), min(1, 1 - t[:, 1].min() + m))


WORN, WEAR, TRUNK, ONLY = {}, {}, {}, {}


def garment(name, folder, who, pick, cell, lods, slot='top', stuff='cloth', file=None, tweak=None, cover=True, slots=None, share=None, inner=None, trunk=False, **kw):
    """A piece of clothing from MakeHuman's wardrobe, fitted to everyone in `who`."""
    file = file or os.path.basename(folder)
    g = Garment(folder, file)
    P = g.parts()
    fs = np.concatenate([P[i] for i in pick]) if pick is not None else np.arange(len(g.faces))
    pos, acc = {}, None
    for k in who:
        pos[k], acc = PEOPLE[k].wear(g)
        if trunk:
            # Nothing of it hangs on the arms, however near the hands are.
            acc = acc.copy()
            arms = [i for b, i in B.items() if any(x in b for x in ('Arm', 'hand', 'finger', 'index', 'thumb', 'clav'))]
            acc[:, B['hips']] += acc[:, arms].sum(1)
            acc[:, arms] = 0
        if tweak:
            arm = acc[:, [B[b + s] for b in ('lowerArm', 'hand') for s in 'LR']].sum(1) + acc[:, [B['upperArmL'], B['upperArmR']]].sum(1) * (pos[k][:, 1] < 1.25)
            pos[k] = pos[k] + (tweak(pos[k], k) - pos[k]) * np.clip(1 - arm, 0, 1)[:, None]
    if share:
        box = CLOTH[share]['box']
        cell = share
    else:
        box = bounds(g, fs)
        CLOTH[cell] = dict(mask=uv_mask(g, fs), box=box)
        cloth_cell(cell, folder, kw.pop('tex', file + '_diffuse'), box, **kw)
    uv, raw = cell_uv(g, fs, cell, box)
    tris = tri_of(g.faces[fs])
    sl = slot
    if slots:
        sl = np.full(g.n, SLOT[slot])
        c = raw.reshape(-1, 2)
        for b, s in slots:
            hit = (c[:, 0] > b[0]) & (c[:, 0] < b[2]) & (c[:, 1] > b[1]) & (c[:, 1] < b[3])
            sl[tris.reshape(-1)[hit]] = SLOT[s]
    if inner:
        sl = np.full(g.n, SLOT[slot])
        for i in inner:
            sl[np.unique(g.faces[P[i]])] = SLOT[inner[i]]
    p = part(name, who, pos, tris, uv, acc, sl, stuff, lods)
    WEAR[name] = pos
    TRUNK[name] = acc[:, [B[b + s] for b in ('upperArm', 'lowerArm', 'hand') for s in 'LR']].sum(1) < 0.05
    if cover:
        WORN[name] = set(g.hide)
    return g, pos


C = 'clothes/'


def over(under, gap, low=0.0, high=9):
    """Moves a garment out of the one it is worn over, wherever the two come closer than `gap`."""
    def f(P, k):
        U, T = under
        u = U[k]
        n = normals(u, T)
        tree = cKDTree(u)
        P = P.copy()
        for _ in range(3):
            d, i = tree.query(P, k=4)
            w = 1 / (d + 1e-4)
            w /= w.sum(1, keepdims=True)
            nn = (n[i] * w[..., None]).sum(1)
            nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6)
            h = ((P - (u[i] * w[..., None]).sum(1)) * nn).sum(1)
            on = (P[:, 1] > low) & (P[:, 1] < high) & (d[:, 0] < 0.06)
            P += nn * (np.where(on, np.clip(gap - h, 0, 0.03), 0))[:, None]
        return P
    return f


def straight(P, k):
    """The blouse of the costume, less drawn in at the waist."""
    P = over(JF, 0.012)(P, k)
    t = np.clip((1.24 - P[:, 1]) / 0.2, 0, 1) * np.clip(1 - np.abs(P[:, 0]) / 0.2, 0, 1) ** 0.3
    c = P[P[:, 1] < 1.1, 2].mean()
    P[:, 0] *= 1 + 0.10 * t
    P[:, 2] = c + (P[:, 2] - c) * (1 + 0.12 * t)
    return P


def girth(E, A):
    """How far the outline round the points E is from the middle, along each of the directions A."""
    h = (E @ np.stack([np.sin(A), np.cos(A)])).max(0)
    h = (h + h[::-1]) / 2  # (the same on both sides)
    c = np.cos(A[:, None] - A[None])
    return np.where(c > 0.15, h[None] / np.maximum(c, 0.15), 9).min(1)


def coat(P, k):
    """The skirt of the costume as the lower half of a manteau: wider and down to the knee."""
    P = straight(P, k)
    if 'skirt' not in ONLY:
        g = Garment(C + 'female_elegantsuit01', 'female_elegantsuit01')
        ONLY['skirt'] = np.unique(g.faces[g.parts()[1]])
    y = P[ONLY['skirt'], 1]  # (the blouse is in the same file)
    top, hem = y.max(), y.min()
    t = np.clip((top - P[:, 1]) / (top - hem), 0, 1)
    P[:, 1] -= t * 0.075
    # From the hips it falls straight down: as wide as the hips are in every direction, and a little more at the hem.
    U = JF[0][k]
    U = U[(U[:, 1] > hem + 0.05) & (U[:, 1] < top)]
    c = np.array([0, (U[:, 2].max() + U[:, 2].min()) / 2])
    e = U[:, [0, 2]] - c
    A = np.linspace(-np.pi, np.pi, 49)
    reach = girth(e, A)
    d = P[:, [0, 2]] - c
    r, a = np.linalg.norm(d, axis=1), np.arctan2(d[:, 0], d[:, 1])
    R = np.interp(a, A, reach) + 0.01 + 0.03 * t
    # (At the waist it begins just inside the hem of the blouse.)
    V = WEAR['blouse'][k][TRUNK['blouse']]  # (without the cuffs, which hang at the same height)
    V = V[(np.abs(V[:, 0]) < 0.19) & (V[:, 1] < V[np.abs(V[:, 0]) < 0.12, 1].min() + 0.05)][:, [0, 2]] - c
    r0 = np.interp(a, A, girth(V, A)) - 0.006
    w = np.clip(t / 0.5, 0, 1)
    w = w * w * (3 - 2 * w)
    P[:, [0, 2]] = c + d * ((r0 * (1 - w) + np.maximum(R, r0 + 0.01) * w) / r)[:, None]
    return P


def sock(P, k):
    """The sock of a shoe stays inside the trouser leg."""
    P = P.copy()
    for s_, sd in (('L', 1), ('R', -1)):
        c = PEOPLE[k].J[B['foot' + s_]]
        m = (P[:, 0] * sd > 0) & (P[:, 1] > 0.085)
        f = 1 - 0.28 * np.clip((P[m, 1] - 0.085) / 0.03, 0, 1)
        P[m, 0] = c[0] + (P[m, 0] - c[0]) * f
        P[m, 2] = c[2] - 0.012 + (P[m, 2] - c[2] + 0.012) * f
    return P


JEAN = (1100, 420, 150)
gm, J_M = garment('jeans', C + 'male_casualsuit04', MEN, [0], 'jeans', JEAN, 'bottom', normal='male_casualsuit04_normal', ao='male_casualsuit04_ao', keep=0.8)
gf, J_F = garment('jeans_f', C + 'female_casualsuit01', WOMEN, [1], 'jeans_f', JEAN, 'bottom', share='jeans')
JM = (J_M, tri_of(gm.faces[gm.parts()[0]]))
JF = (J_F, tri_of(gf.faces[gf.parts()[1]]))
gt, J_T = garment('trousers', C + 'male_elegantsuit01', MEN, [1], 'trousers', JEAN, 'bottom', normal=None, keep=0.7)
JT = (J_T, tri_of(gt.faces[gt.parts()[1]]))
garment('tee', C + 'male_casualsuit04', MEN, [1], 'tee', (1100, 420, 200), tweak=over(JM, 0.007), normal='male_casualsuit04_normal', ao='male_casualsuit04_ao', erase=[(0, 0, 1, 0.42, 0.16)])
garment('sweater', C + 'male_casualsuit02', MEN, [0], 'sweater', (1300, 480, 230), tweak=over(JM, 0.007), normal='male_casualsuit02_normal', ao='male_casualsuit02_ao', erase=[(0, 0, 1, 0.42, 0.16)])
garment('shirt', C + 'male_casualsuit03', MEN, [0], 'shirt', (1600, 620, 280), tweak=over(JM, 0.007), normal='male_casualsuit03_normal', ao='male_casualsuit03_ao', keep=0.45)
garment('jacket', C + 'male_casualsuit05', MEN, [0, 2, 3], 'jacket', (2100, 1050, 360), tweak=over(JM, 0.007), normal='male_casualsuit05_normal', ao='male_casualsuit05_ao', keep=0.7, inner={2: 'accent', 3: 'accent'})
garment('tucked', C + 'male_casualsuit01', MEN, [0], 'tucked', (2600, 960, 400), normal='male_casualsuit01_normal', ao='male_casualsuit01_ao', keep=0.75,
        slots=[((0.355, 0, 0.71, 1), 'bottom')])
garment('suit', C + 'male_elegantsuit01', MEN, [0], 'suit', (2300, 1200, 400), tweak=over(JT, 0.006), normal=None, keep=0.6, own=[(0.325, 0.0, 0.5, 0.1, 0.5), (0.325, 0.09, 0.389, 0.47, 0.5)],
        slots=[((0.325, 0.0, 0.5, 0.1), 'plain'), ((0.325, 0.09, 0.389, 0.47), 'plain'), ((0.12, 0.0, 0.325, 0.1), 'trim')])
garment('dungarees', C + 'male_worksuit01', MEN, None, 'dungarees', (2300, 820, 270), 'bottom', normal='male_worksuit01_normal', ao='male_worksuit01_ao', keep=0.7, mid=0.45,
        slots=[((0.33, 0.05, 0.68, 0.34), 'top')])
garment('tee_f', C + 'female_casualsuit01', WOMEN, [0], 'tee_f', (1100, 420, 200), tweak=over(JF, 0.007), normal='female_casualsuit01_normal', ao='female_casualsuit01_ao', erase=[(0, 0, 1, 0.43, 0.16)])
garment('blouse', C + 'female_elegantsuit01', WOMEN, [0], 'blouse', (1500, 560, 250), tweak=straight, normal='female_elegantsuit01_normal', ao='female_elegantsuit01_ao', keep=0.35)
garment('skirt', C + 'female_elegantsuit01', WOMEN, [1], 'skirt', (420, 200, 90), tweak=coat, normal='female_elegantsuit01_normal', keep=0.6, cover=False, trunk=True)
garment('shoes', C + 'shoes01', MEN + WOMEN, None, 'shoes', (560, 220, 90), 'shoe', tweak=sock, normal='shoes01_normal', keep=0.8, cover=False,
        slots=[((0.8, 0, 1, 0.28), 'trim')])
garment('dress_shoes', C + 'shoes03', MEN + WOMEN, None, 'dress_shoes', (560, 220, 90), 'shoe', tweak=sock, normal=None, keep=0.55, cover=False, slots=[((0.2, 0, 0.9, 0.21), 'trim')])


# ------------------------------------------------------------------------------------------------ hair
def hair(name, who, lods, pick=None, keep=0.85):
    folder = 'hair/' + name
    g = Garment(folder, name)
    fs = np.arange(len(g.faces)) if pick is None else np.concatenate([g.parts()[i] for i in pick])
    img = load(f'{folder}/{name if name != "afro01" else "afro"}_diffuse.png', 'RGBA', 1024)
    box = bounds(g, fs)
    m = uv_mask(g, fs)(img.shape[0]) * (img[..., 3] > 0.35)
    L = spread(grey(img[..., :3], m, 0.42, keep, 0.95), m)
    size = AT.cell(name)[2:]
    a = shrink(np.repeat(img[..., 3:], 3, -1), box, *size)[..., 0]
    AT.put(name, shrink(L, box, *size), np.clip((a - 0.5) * 1.25 + 0.56, 0, 1), tilt_from_light(shrink(L, box, *size).mean(-1), 0.7, 0.8))
    uv, _ = cell_uv(g, fs, name, box)
    pos, acc = {}, None
    for k in who:
        pos[k], acc = PEOPLE[k].wear(g)
    part(name, who, pos, tri_of(g.faces[fs]), uv, acc, 'hair', 'hair', lods, wts=(0.2, 0.2, 0.2, 0.5, 0.5), err=0.6)


hair('short01', MEN, (1500, 620, 220))
hair('short02', MEN, (1100, 460, 180))
hair('short03', MEN + WOMEN, (900, 400, 160))
hair('short04', MEN, (900, 420, 200))
hair('afro01', MEN + WOMEN, (1000, 460, 200))
hair('long01', WOMEN, (1500, 620, 240))
hair('ponytail01', WOMEN, (1500, 620, 240))
hair('bob02', WOMEN, (1500, 640, 240))
say('wardrobe')

# ------------------------------------------------------------------------------------------------ skin
kinds = {n: h for n, h in WORN.items() if n not in ('jeans', 'jeans_f', 'trousers')}
seen_by_none = set.intersection(*kinds.values())
low = ACC[:, [B[b] for b in ('hips', 'spine', 'upperLegL', 'upperLegR', 'lowerLegL', 'lowerLegR', 'footL', 'footR', 'toeL', 'toeR')]].sum(1) > 0.5
show = ~np.array([all(v in seen_by_none or low[v] for v in q) for q in Q])
inside = np.zeros(len(VT), bool)  # (the mouth's inside, the eye sockets' lining)
is_tongue = (VT[:, 0] > 0.2) & (VT[:, 0] < 0.45) & (VT[:, 1] > 0.63) & (VT[:, 1] < 0.84)
show &= ~is_tongue[QT].any(1)
redpatch = ((VT[:, 0] > 0.0) & (VT[:, 0] < 0.16) & (VT[:, 1] > 0.355) & (VT[:, 1] < 0.465)) | ((VT[:, 0] > 0.75) & (VT[:, 0] < 0.935) & (VT[:, 1] > 0.855))
show &= ~redpatch[QT].all(1)
qs, qt, hd = Q[show], QT[show], on_head[show]
tris = tri_of(qs)
cuv = np.zeros((len(tris), 3, 2))
thd = np.repeat(hd, 2)
tt = VT[tri_of(qt)]
s = ST[tris]
wr = np.ptp(s[..., 0], axis=1) > 0.5
s[wr] = np.where((s[wr][..., :1] < 0.5) & (np.arange(2) == 0), 1.0, s[wr])
cuv[thd] = s[thd]
is_hand = tt[..., 1].min(1) > 0.78
box = lambda t, b: np.stack([(t[..., 0] - b[0]) / (b[2] - b[0]), (t[..., 1] - b[1]) / (b[3] - b[1])], -1)
arm = ~thd & ~is_hand
# Three pictures: the face (chosen by the shape), body and hands (by man or woman): kept apart by adding 2 or 4 to u.
cuv[arm] = np.clip(box(tt[arm], BODY_BOX), 0, 1) + [2, 0]
cuv[is_hand] = np.clip(box(tt[is_hand], HAND_BOX), 0, 1) + [4, 0]


def warp(p):
    """The face counts for more than its size, and so do the hands."""
    q = p.copy()
    h = ACC[:, B['head']][:, None]
    f = np.exp(-(np.linalg.norm((p - np.array([0, EYE[1] - 0.035, EYE[2]])) / [0.06, 0.075, 0.05], axis=1) / 1.35) ** 4)[:, None]
    q += h * (p - [0, EYE[1], AXIS]) * (0.7 + 1.3 * f)
    for s in 'LR':
        w = ACC[:, [B[b + s] for b in ('hand', 'fingers', 'fingers2', 'index', 'index2', 'thumb', 'thumb2')]].sum(1)[:, None]
        q += w * (p - PEOPLE['m1'].J[B['hand' + s]]) * 0.7
    return q


def skin_part(name, sel, lods):
    t = tris[sel]
    uvk = cuv[sel]
    old = AT.uv
    return part(name, MEN + WOMEN, {k: PEOPLE[k].pos for k in SHAPES}, t, uvk * 0.12, ACC, 'skin', 'skin', lods, warp, wts=(0.5, 0.5, 0.5, 0.25, 0.25), err=0.5)


sk = skin_part('skin', np.ones(len(tris), bool), (4300, 1500, 520))
sk['uv'] = sk['uv'] / 0.12
zone = np.where(sk['uv'][:, 0] > 3.5, 2, np.where(sk['uv'][:, 0] > 1.5, 1, 0))
sk['uv'][:, 0] -= zone * 2
sk['zone'] = zone
# Which triangles are left when a garment is worn: for each garment and level.
COVER = {}
# How far each point of the skin is drawn in under a garment (0 to 1): sleeves with few corners cut across a round arm.
UNDER = {}


def beneath(P, N, V, T, reach=0.045):
    """Which of the points P are inside the cloth (V, T): the way out of the body goes through it, from its inner side."""
    A, E1, E2 = V[T[:, 0]], V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]
    NT = np.cross(E1, E2)
    out = np.zeros(len(P), bool)
    for i in range(0, len(P), 200):
        o, d = P[i:i + 200, None] - N[i:i + 200, None] * 0.012, N[i:i + 200, None]
        det = -(d * NT[None]).sum(-1)
        det = np.where(np.abs(det) < 1e-12, 1e-12, det)
        ao = o - A[None]
        dao = np.cross(ao, np.broadcast_to(d, ao.shape))
        u, v = (E2[None] * dao).sum(-1) / det, -(E1[None] * dao).sum(-1) / det
        t = (ao * NT[None]).sum(-1) / det
        hit = (u > -0.01) & (v > -0.01) & (u + v < 1.01) & (t > 0) & (t < reach + 0.012)
        t = np.where(hit, t, 9)
        j = t.argmin(1)
        r = np.arange(len(j))
        out[i:i + 200] = (t[r, j] < 9) & (det[r, j] < 0)
    return out


def edge_points(V, T):
    """Points along the openings of a garment: the neck, the cuffs, the hem."""
    _, w = np.unique(np.round(V * 1e4).astype(int), axis=0, return_inverse=True)
    w = w.reshape(-1)
    e = np.sort(np.concatenate([w[T[:, [0, 1]]], w[T[:, [1, 2]]], w[T[:, [2, 0]]]]), 1)
    q, c = np.unique(e, axis=0, return_counts=True)
    at = np.zeros((w.max() + 1, 3))
    at[w] = V
    q = q[c == 1]
    return np.concatenate([at[q[:, 0]] * (1 - f) + at[q[:, 1]] * f for f in (0, 0.33, 0.67)])


for n, h in kinds.items():
    g = PARTS[n]
    who = g['who']
    G = np.mean([g['pos'][k] for k in who], 0)
    P = np.mean([sk['pos'][k] for k in who], 0)
    N = np.mean([sk['nrm'][k] for k in who], 0)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    hv = np.array([v in h or bool(low[v]) for v in sk['v']])
    rim = cKDTree(edge_points(G, g['lod'][0]))
    ins = beneath(P, N, G, g['lod'][0])
    body = sk['zone'] != 0
    UNDER[n] = np.where((ins | np.array([v in h for v in sk['v']])) & body, np.clip((rim.query(P)[0] - 0.004) / 0.03, 0, 1), 0)
    COVER[n] = []
    for l in sk['lod']:
        c = P[l].mean(1)
        cn = N[l].mean(1)
        cn /= np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-9)
        deep = (ins & (rim.query(P)[0] > 0.05))[l].all(1) & beneath(c, cn, G, g['lod'][0]) & body[l].all(1)
        COVER[n].append(np.nonzero(~(hv[l].all(1) | deep))[0])
    say(n, 'covers', int(ins.sum()), 'of', len(P), 'by the list', int(hv.sum()))
sp, jp = PARTS['skirt'], PARTS['jeans_f']
hem = np.mean([sp['pos'][k][:, 1].min() for k in WOMEN]) + 0.07
COVER['skirt'] = [np.nonzero(~(np.mean([jp['pos'][k] for k in WOMEN], 0)[l][:, :, 1] > hem).all(1))[0] for l in jp['lod']]
say('skin left', {n: [len(x) for x in c] for n, c in COVER.items()})

# Beards: the skin of the jaw and the lip, a little further out, three layers.
st_v = ST[sk['v']]
eyeball = {}


_th = np.linspace(0, 180, 181)
_x = 0.84 * np.tanh(2.2 * _th / 180) / np.tanh(2.2) + 0.16 * _th / 180


def beard_mask(s, t, kind):
    """How dense a beard grows at (s, t) of the face picture."""
    th = np.interp(np.abs(s - 0.5) * 2, _x, _th)  # degrees from the middle of the face
    lip = LIP
    ramp = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1)
    cheek = np.interp(th, [0, 14, 26, 42, 58, 70, 80], [lip + 0.03, lip + 0.02, lip - 0.03, lip - 0.13, lip - 0.25, lip - 0.38, lip - 0.42])
    full = ramp(cheek - 0.01, cheek + 0.05, t) * ramp(1.03, 0.97, t) * ramp(82, 76, th)
    mouth = np.hypot(th / 17.5, (t - lip - 0.004) / 0.034)
    out = ramp(0.8, 1.15, mouth)
    mid = lip - 0.052 + 0.055 * (th / 22) ** 2
    mou = np.clip(1.7 - np.hypot(th / 21, (t - mid) / 0.028) * 1.35, 0, 1) * out
    goat = ramp(24, 17, th) * ramp(lip + 0.03, lip + 0.06, t) * ramp(1.0, 0.95, t)
    goat = np.maximum(goat, np.maximum(mou, ramp(23, 20, th) * ramp(14, 18, th) * ramp(lip - 0.05, lip - 0.02, t) * ramp(1.0, 0.95, t))) * out
    return {'beard': np.maximum(full * out, mou), 'mustache': mou, 'goatee': goat}[kind]


oris = np.mean([PEOPLE[k].to_game(PEOPLE[k].base.v0[:1])[0] * 0 for k in SHAPES], 0)
import mh
lipv = []
for k in SHAPES:
    PEOPLE[k].base.v = PEOPLE[k].v
    s_ = base.skeleton()
    lipv.append((PEOPLE[k].to_game(s_['oris01']['head']) + PEOPLE[k].to_game(s_['oris05']['head'])) / 2)
lipv = np.array(lipv)
LIP = float(face_st(lipv.mean(0)[None])[0, 1])
say('lip at', round(LIP, 3))
rng = np.random.default_rng(3)
# (The picture of a beard covers the lower face only: s 0.2 to 0.8, t 0.26 to 1.)
bw, bh = 1024, 896
gs, gt = np.meshgrid(0.2 + 0.6 * (np.arange(bw) + 0.5) / bw, 0.26 + 0.74 * (np.arange(bh) + 0.5) / bh)
strand, light = np.zeros((bh, bw), np.float32), np.zeros((bh, bw), np.float32)
for _ in range(42000):
    x, y = rng.random() * bw, rng.random() * bh
    sx = (x / bw - 0.5) * 2
    up = y < bh * (LIP - 0.26) / 0.74  # above the mouth: out to the sides
    an = np.pi / 2 - sx * 0.75 - (np.sign(sx) * 0.55 if up and abs(sx) < 0.45 else 0) + rng.normal() * 0.28
    n_ = 14 + 20 * rng.random()
    v_ = 0.35 + 0.65 * rng.random()
    p2 = (int((x + np.cos(an) * n_) * 8), int((y + np.sin(an) * n_) * 8))
    cv2.line(strand, (int(x * 8), int(y * 8)), p2, 1.0, 1, cv2.LINE_AA, 3)
    cv2.line(light, (int(x * 8), int(y * 8)), p2, v_, 2, cv2.LINE_AA, 3)
strand = cv2.GaussianBlur(strand, (0, 0), 0.8)
for kind in ('beard', 'mustache', 'goatee'):
    cw, ch = AT.cell(kind)[2:]
    d = beard_mask(gs, gt, kind)
    al = np.clip(d * 1.15 + (strand - 0.55) * 0.85 * (1 - 0.55 * d), 0, 1) * (d > 0.03)
    c = np.repeat(np.clip(0.42 + 0.5 * cv2.GaussianBlur(light, (0, 0), 1.0), 0, 1)[..., None], 3, -1)
    AT.put(kind, cv2.resize(c, (cw, ch), interpolation=cv2.INTER_AREA), cv2.resize(al.astype(np.float32), (cw, ch), interpolation=cv2.INTER_AREA), tilt_from_light(cv2.resize(c[..., 0], (cw, ch), interpolation=cv2.INTER_AREA), 0.9, 0.7))
half = FT[(ST[FT][..., 1].min(1) > 0.262) & (np.abs(ST[FT][..., 0] - 0.5).max(1) < 0.42) & (ST[FT][..., 1].max(1) < 1.01)]
dens = np.maximum(beard_mask(ST[:, 0], ST[:, 1], 'beard'), beard_mask(ST[:, 0], ST[:, 1], 'mustache'))
half = half[dens[half].max(1) > 0.02]
bp = {}
for k in MEN:
    N = normals(PEOPLE[k].pos, tri_of(Q))
    out = []
    for lay in (0.0010, 0.0032, 0.0058):
        out.append(PEOPLE[k].pos + N * (lay * np.clip(dens, 0.12, 1))[:, None] - np.array([0, lay * 0.5, 0]) * np.clip(dens, 0, 1)[:, None])
    bp[k] = np.concatenate(out)
nv = len(REF)
for kind, n in (('beard', 1),):
    tr = np.concatenate([half + nv * i for i in range(3)])
    st3 = np.concatenate([(ST - [0.2, 0.26]) / [0.6, 0.74]] * 3).clip(0, 1)
    part('beard', MEN, bp, tr, st3[tr] * 0.12, np.concatenate([ACC] * 3), 'hair', 'hair', (1100, 420, 150), wts=(0.2, 0.2, 0.2, 0.4, 0.4), err=0.5)
    PARTS['beard']['uv'] /= 0.12

# ------------------------------------------------------------------------------------------------ eyes
eye_img = np.asarray(Image.open(os.path.join(DATA, 'eyes/materials/brown_eye.png')).convert('RGB')).astype(np.float32) / 255
AT.cell('eye')
c0, r0 = (0.29, 0.29), 0.285
c0 = (0.29, 1 - 0.29)
e = shrink(eye_img, (c0[0] - r0 * 0.8, c0[1] - r0 * 0.8, c0[0] + r0 * 0.8, c0[1] + r0 * 0.8), 96, 96)
yy, xx = np.mgrid[0:96, 0:96] / 95 - 0.5
iris = (np.hypot(xx, yy) < 0.165)[..., None]
lum = e.mean(-1, keepdims=True)
e = np.where(iris, np.clip(lum * np.array([1.36, 1.0, 0.72]) * 1.8 + 0.035, 0, 1), np.clip(e * np.array([0.98, 0.95, 0.92]) + 0.06, 0, 0.92))
hl = np.exp(-(((xx + 0.07) ** 2 + (yy + 0.08) ** 2) / 0.0016))[..., None]
# (The rim of the iris is brown, not red.)
e = np.clip(e + hl * 0.75, 0, 1).astype(np.float32)
AT.put('eye', e)
ev = [v for i in base.group_faces('helper-l-eye') for v in base.faces[i]]
ev = np.unique(ev)
rings, seg = 5, 12
dirs, est = [np.array([0, 0, 1.0])], [np.array([0.5, 0.5])]
for j in range(1, rings + 1):
    f = np.radians(72) * j / rings
    for i in range(seg):
        a = i / seg * 2 * np.pi
        dirs.append([np.sin(f) * np.cos(a), np.sin(f) * np.sin(a), np.cos(f)])
        rr = np.sin(f) / np.sin(np.radians(72)) * 0.5
        est.append([0.5 + rr * np.cos(a), 0.5 - rr * np.sin(a)])
dirs, est = np.array(dirs), np.array(est)
et = [[0, 1 + i, 1 + (i + 1) % seg] for i in range(seg)]
for j in range(rings - 1):
    for i in range(seg):
        a, b_ = 1 + j * seg + i, 1 + j * seg + (i + 1) % seg
        et += [[a, a + seg, b_ + seg], [a, b_ + seg, b_]]
et = np.array(et)
epos = {}
for k in SHAPES:
    p = PEOPLE[k].pos[ev]
    c = np.array([(p[:, 0].max() + p[:, 0].min()) / 2, (p[:, 1].max() + p[:, 1].min()) / 2, (p[:, 2].max() + p[:, 2].min()) / 2])
    r = (p[:, 0].max() - p[:, 0].min()) / 2
    PEOPLE[k].eye = (c, r)
    epos[k] = np.concatenate([c + dirs * r * 0.995, c * [-1, 1, 1] + dirs * r * 0.995])
ea = np.zeros((len(dirs) * 2, len(BONES)))
ea[:, B['head']] = 1
et2 = np.concatenate([et, et + len(dirs)])
est2 = np.concatenate([est, est])
part('eyes', MEN + WOMEN, epos, et2, AT.uv('eye', est2[et2][..., 0], est2[et2][..., 1]), ea, 'eye', 'eye', (216, 72, 24), wts=(0.1, 0.1, 0.1, 1, 1), err=1)
say('eye radius', round(PEOPLE['m1'].eye[1], 4))

# ------------------------------------------------------------------------------------------------ headscarves and hats
yy, xx = np.mgrid[0:128, 0:128]
weave = 0.5 + 0.05 * np.sin(xx * np.pi / 2) * np.sin(yy * np.pi / 2) + 0.02 * rng.normal(size=(128, 128))
fold = 0.06 * np.sin(yy / 128 * 2 * np.pi * 3 + 1.2 * np.sin(xx / 128 * 2 * np.pi))
AT.cell('fabric')
AT.put('fabric', np.repeat(to_srgb(np.clip(weave + fold, 0, 1)).astype(np.float32)[..., None], 3, -1), None, tilt_from_light((weave + fold).astype(np.float32), 0.5))
AT.cell('smooth')
AT.put('smooth', np.full((32, 32, 3), 0.735, np.float32))
heads = {k: wraps.Head(PEOPLE[k].pos, headv[PEOPLE[k].pos[headv, 1] > PEOPLE[k].eyes['L'][1] - 0.135]) for k in SHAPES}
one = np.zeros((1, len(BONES)))
one[0, B['head']] = 1
spos, sinfo = {}, None
G_ = Garment(C + 'female_elegantsuit01', 'female_elegantsuit01')
for k in WOMEN:
    on = np.concatenate([PEOPLE[k].pos[np.unique(Q[~on_head])], PEOPLE[k].pos[headv], PEOPLE[k].wear(G_)[0]])
    on = on[(np.abs(on[:, 0]) < 0.21) & (on[:, 1] > 1.2)]
    spos[k], q_, st_, n_ = wraps.scarf(heads[k], on, PEOPLE[k].J[B['neck']][1])
hoodn = n_[0]
q_ = np.concatenate([wraps.out_of(spos['f1'], q_[q_[:, 0] < hoodn], heads['f1'].c), q_[q_[:, 0] >= hoodn]])
wq = q_[q_[:, 0] >= hoodn]
wq = wraps.out_of(spos['f1'], wq, np.array([0, spos['f1'][wq][:, :, 1].mean(), heads['f1'].c[2] - 0.02]))
q_ = np.concatenate([q_[q_[:, 0] < hoodn], wq])
tr = tri_of(q_)
su = st_[tr].copy()
wr = np.ptp(su[..., 0], axis=1) > 0.5
su[wr] = np.where((su[wr][..., :1] < 0.5) & (np.arange(2) == 0), su[wr] + [1, 0], su[wr])
# The hood goes with the head; the wrap with the neck, and its hem with the chest and the shoulders.
ref = np.mean([spos[k] for k in WOMEN], 0)
sa = np.zeros((len(ref), len(BONES)))
sa[:hoodn, B['head']] = 1
ny = PEOPLE['f2'].J[B['neck']][1]
bk = np.clip((ny + 0.075 - ref[:hoodn, 1]) / 0.06, 0, 1) * 0.6
sa[:hoodn, B['head']] -= bk
sa[:hoodn, B['neck']] += bk
near = cKDTree(REF[np.unique(Q)])
wv = ACC[np.unique(Q)[near.query(ref[hoodn:], k=6)[1]]].mean(1)
hd_ = wv[:, B['head']].copy()
wv[:, B['head']] = 0
wv[:, B['neck']] += hd_
for b_ in ('upperArmL', 'upperArmR'):
    wv[:, B['chest']] += wv[:, B[b_]] * 0.7
    wv[:, B[b_]] *= 0.3
sa[hoodn:] = wv / wv.sum(1, keepdims=True)
part('scarf', WOMEN, spos, tr, AT.uv('fabric', su[..., 0] / 1.35, su[..., 1]), sa, 'hat', 'cloth', (1300, 560, 220), wts=(0.4, 0.4, 0.4, 0.1, 0.1))

for kind, lods in (('cap', (560, 260, 110)), ('beanie', (420, 180, 80)), ('hardhat', (560, 260, 110)), ('police', (560, 280, 120)), ('sunhat', (420, 200, 90)), ('helmet', (900, 420, 180)), ('band', (110, 60, 40))):
    hp = {}
    for k in SHAPES:
        hp[k], hq, tag = wraps.hat(heads[k], kind)
    tr = tri_of(hq)
    c = heads['m1'].c
    r_ = np.mean(list(hp.values()), 0)
    a_ = np.arctan2(r_[:, 0], r_[:, 2] - c[2]) / (2 * np.pi) + 0.5
    s_ = np.stack([a_, np.clip((r_[:, 1] - c[1]) / 0.2 * 0.8 + 0.1, 0, 1)], -1)
    su = s_[tr]
    wr = np.ptp(su[..., 0], axis=1) > 0.5
    su[wr] = np.where((su[wr][..., :1] < 0.5) & (np.arange(2) == 0), su[wr] + [1, 0], su[wr])
    cell = 'smooth' if kind in ('hardhat', 'helmet') else 'fabric'
    sl = np.where(tag > 0.5, SLOT['glass' if kind == 'helmet' else 'trim'], SLOT['hat'])
    stf = np.where((tag > 0.5) & (kind in ('helmet', 'police')), STUFF['eye'], STUFF['eye'] if kind in ('helmet', 'hardhat') else 0)
    part('hat_' + kind, MEN + WOMEN, hp, tr, AT.uv(cell, su[..., 0] / 1.5, 1 - su[..., 1]), np.repeat(one, len(tag), 0), sl, stf, lods, wts=(0.5, 0.5, 0.5, 0.02, 0.02))
g = Garment(C + 'fedora01', 'fedora')
img = load(C + 'fedora01/materials/fedora_texture_grey.png')
CLOTH['fedora'] = dict(mask=uv_mask(g, np.arange(len(g.faces))), box=(0, 0, 1, 1))
cloth_cell('fedora', C + 'fedora01/materials', 'fedora_texture_grey', (0, 0, 1, 1), normal='fedora_normal', keep=0.6)
uv, _ = cell_uv(g, np.arange(len(g.faces)), 'fedora', (0, 0, 1, 1))
hp = {k: PEOPLE[k].wear(g)[0] for k in SHAPES}
part('hat_fedora', MEN + WOMEN, hp, tri_of(g.faces), uv, np.repeat(one, g.n, 0), 'hat', 'cloth', (620, 280, 120))
for kind in ('glasses', 'sunglasses'):
    hp = {}
    for k in SHAPES:
        S_ = PEOPLE[k]
        hv = S_.pos[headv]
        c, r = S_.eye
        front = hv[(np.abs(hv[:, 0]) < 0.012) & (np.abs(hv[:, 1] - c[1] - 0.004) < 0.012), 2].max()
        side = hv[(np.abs(hv[:, 1] - c[1]) < 0.02) & (np.abs(hv[:, 2] - heads[k].c[2]) < 0.03)]
        front = max(front, c[2] + r + 0.004)
        hp[k], hq, tag = wraps.glasses(c, c * [-1, 1, 1], front, (np.abs(side[:, 0]).max() * 0.93, c[1] + 0.012, heads[k].c[2] - 0.004), kind == 'sunglasses')
    tr = tri_of(hq)
    part(kind, MEN + WOMEN, hp, tr, np.repeat(AT.uv('smooth', np.array([[0.5]]), np.array([[0.5]])), len(tr), 0).repeat(3, 1) if False else np.broadcast_to(AT.uv('smooth', np.array(0.5), np.array(0.5)), (len(tr), 3, 2)).copy(),
         np.repeat(one, len(tag), 0), np.where(tag > 0.5, SLOT['glass'], SLOT['frame']), 'eye', (420, 170, 40), wts=(0.1, 0.1, 0.1, 0, 0), err=1)

for kind, who in (('backpack', MEN + WOMEN), ('bag', WOMEN), ('briefcase', MEN)):
    hp = {}
    for k in who:
        worn = WEAR['blouse' if k[0] == 'f' else 'jacket'][k]
        hp[k], hq, tag, wt = wraps.bag(kind, np.concatenate([worn, PEOPLE[k].pos[np.unique(Q[~on_head])][:, :]]), PEOPLE[k].J, BONES)
    tr = tri_of(hq)
    r_ = np.mean(list(hp.values()), 0)
    su = np.stack([(r_[:, 0] + r_[:, 2]) * 2.2 + 0.6, r_[:, 1] * 1.7 - 1.2], -1)
    part('acc_' + kind, who, hp, tr, AT.uv('fabric', np.clip(su[tr][..., 0], 0, 1), np.clip(su[tr][..., 1], 0, 1)), wt, np.where(tag > 0.5, SLOT['trim'], SLOT['leather']), 'cloth', (520, 220, 90), wts=(0.4, 0.4, 0.4, 0, 0), err=0.6)

# ------------------------------------------------------------------------------------------------ writing
blob = bytearray()


def put(a):
    while len(blob) % 4:
        blob.append(0)
    o = len(blob)
    blob.extend(a.tobytes())
    return o


def planes(a):
    """16-bit numbers as differences, low bytes first and then the high ones: they pack better."""
    a = np.asarray(a, np.int16)
    u = a.reshape(-1).view(np.uint16)
    return np.concatenate([(u & 255).astype(np.uint8), (u >> 8).astype(np.uint8)])


meta = dict(slots=list(SLOT), atlas=[W, H], cells=AT.cells, pad=3, joints={k: PEOPLE[k].J.round(4).reshape(-1).tolist() for k in SHAPES},
            skin={k: SKIN_MEAN[k].round(4).tolist() for k in SHAPES}, eye={k: [round(float(x), 4) for x in PEOPLE[k].eye[0]] for k in SHAPES}, parts={}, cover={})
for n, p in PARTS.items():
    m = dict(n=len(p['v']))
    skinny = n in ('skin', 'beard')
    m['uv'] = put(np.clip(np.round(p['uv'] * 65535), 0, 65535).astype(np.uint16))
    m['si'] = put(p['si'].astype(np.uint8))
    w = np.round(p['sw'] * 255).astype(int)
    w[:, 0] += 255 - w.sum(1)
    m['sw'] = put(w.astype(np.uint8))
    m['slot'] = put(p['slot'].astype(np.uint8))
    m['stuff'] = put(p['stuff'].astype(np.uint8))
    if 'zone' in p:
        m['zone'] = put(p['zone'].astype(np.uint8))
    m['idx'] = [[put(l.astype(np.uint16)), int(l.size)] for l in p['lod']]
    m['pos'], m['nrm'] = {}, {}
    first = None
    for k in p['who']:
        q = np.round(p['pos'][k] * 10000).astype(np.int32)  # tenths of a millimetre
        d = q if first is None else q - first
        first = q if first is None else first
        m['pos'][k] = put(planes(d.T))
        m['nrm'][k] = put(np.round(p['nrm'][k] * 127).astype(np.int8).T.copy())
    meta['parts'][n] = m
for n, c in COVER.items():
    meta['cover'][n] = [[put(x.astype(np.uint16)), len(x)] for x in c]
meta['under'] = {n: put(np.round(u * 255).astype(np.uint8)) for n, u in UNDER.items()}
rgb = np.clip(AT.rgb, 0, 1)
a = np.clip(AT.a, 0, 1)
pic = Image.fromarray((np.concatenate([rgb, a[..., None]], -1) * 255 + 0.5).astype(np.uint8), 'RGBA')
pic.save(os.path.join(OUT, 'atlas.png'))
nx = cv2.resize(np.clip(AT.nx, -1, 1), (W // 2, H // 2), interpolation=cv2.INTER_AREA)
nim = Image.fromarray((np.concatenate([nx * 0.5 + 0.5, np.ones_like(nx[..., :1])], -1) * 255 + 0.5).astype(np.uint8), 'RGB')
nim.save(os.path.join(OUT, 'tilt.png'))


def webp(im, q, **k):
    b = io.BytesIO()
    im.save(b, 'WEBP', quality=q, method=6, **k)
    return b.getvalue()


pics = [webp(pic, 80, alpha_quality=70, exact=True), webp(nim, 62)]
geo = zlib.compress(bytes(blob), 9)
head = json.dumps(meta, separators=(',', ':')).encode()
import struct
with open(os.path.join(OUT, 'people.bin'), 'wb') as f:
    f.write(b'NCP1' + struct.pack('<4I', len(head), len(geo), len(pics[0]), len(pics[1])))
    for x in (head, geo, *pics):
        f.write(x)
say('people.bin %.2f MB: head %d, shapes %d (%d raw), pictures %d + %d' % (os.path.getsize(os.path.join(OUT, 'people.bin')) / 1e6, len(head), len(geo), len(blob), len(pics[0]), len(pics[1])))
