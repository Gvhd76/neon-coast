"""Builds public/assets/hero.glb: the hero's body (MakeHuman CC0 base mesh, morphed and re-posed onto
the game skeleton), eyes, hair and beard cards, with PBR textures. Run: python3 tools/hero/build_hero.py"""
import io
import json
import os
import sys
import numpy as np
from PIL import Image
from body import build, load_proxy
from pose import Retarget
from rig import BONES, PARENT, B, top4
from glb import GLB, FLOAT, SHORT, UBYTE, USHORT

HAIR_RGB_B = (52, 37, 28)
BEARD_RGB = (58, 41, 31)
HEADJ = {'eye.L', 'eye.R', 'jaw', 'head', 'oris01', 'oris05', 'oris03.L', 'oris03.R', 'levator06.L',
         'levator06.R', 'oculi01.L', 'oculi01.R', 'neck01', 'neck03'}
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')


def triangulate(faces, ftex, pos):
    """Quads to triangles along the shorter diagonal; returns (tris (n,3), tex (n,3))."""
    T, TT = [], []
    for f, t in zip(faces, ftex):
        if len(f) == 3:
            T.append(f); TT.append(t)
        else:
            a, b, c, d = f
            if np.linalg.norm(pos[a] - pos[c]) <= np.linalg.norm(pos[b] - pos[d]):
                T += [[a, b, c], [a, c, d]]; TT += [[t[0], t[1], t[2]], [t[0], t[2], t[3]]]
            else:
                T += [[a, b, d], [b, c, d]]; TT += [[t[0], t[1], t[3]], [t[1], t[2], t[3]]]
    return np.array(T), np.array(TT)


def vertex_normals(pos, tris):
    n = np.zeros_like(pos)
    fn = np.cross(pos[tris[:, 1]] - pos[tris[:, 0]], pos[tris[:, 2]] - pos[tris[:, 0]])
    for k in range(3):
        np.add.at(n, tris[:, k], fn)
    l = np.linalg.norm(n, axis=1, keepdims=True)
    l[l == 0] = 1
    return n / l


def split(tris, ttris):
    """Unique (position, uv) pairs: returns (pos index per new vertex, uv index, new triangles)."""
    pairs = np.stack([tris.reshape(-1), ttris.reshape(-1)], axis=1)
    uniq, inv = np.unique(pairs, axis=0, return_inverse=True)
    return uniq[:, 0], uniq[:, 1], inv.reshape(-1, 3)


def encode(path, fmt, q=88, size=None, flipg=False):
    from PIL import Image
    im = Image.open(path).convert('RGB')
    if flipg:
        # Baked with the bitangent down the rows; glTF wants green pointing up the image.
        a = np.array(im); a[..., 1] = 255 - a[..., 1]; im = Image.fromarray(a)
    if size:
        im = im.resize((size, size), Image.LANCZOS)
    b = io.BytesIO()
    if fmt == 'jpeg':
        im.save(b, 'JPEG', quality=q, subsampling=0 if q >= 90 else 2, optimize=True)
    else:
        im.save(b, 'PNG', optimize=True)
    return b.getvalue()


def eye_material(g):
    from PIL import Image
    im = np.array(Image.open('/home/user/makehumancommunity/makehuman/makehuman/data/eyes/materials/brown_eye.png').convert('RGB')).astype(np.float32)
    lum = im.mean(-1, keepdims=True)
    iris = ((im[..., 0] > im[..., 1] * 1.35) & (lum[..., 0] < 170)).astype(np.float32)[..., None]
    tint = np.array([1.28, 0.88, 0.56])  # (a warm dark brown: the sky mirrored in it takes the red out)
    im = im * (1 - iris) + np.clip(lum * tint * 1.7 + 8, 0, 255) * iris
    im = np.clip(im * np.where(iris > 0, 1.0, np.array([0.88, 0.85, 0.82])), 0, 255).astype(np.uint8)
    b = io.BytesIO()
    Image.fromarray(im).resize((512, 512), Image.LANCZOS).save(b, 'JPEG', quality=88)
    t = g.image(b.getvalue(), 'image/jpeg', 'eye')
    return g.material({'name': 'eye', 'pbrMetallicRoughness': {'baseColorTexture': {'index': t}, 'metallicFactor': 0,
                                                              'roughnessFactor': 0.12}})


def skin_material(g):
    tex = os.path.join(OUT, 'tex')
    if not os.path.exists(os.path.join(tex, 'skin_albedo.png')):
        return g.material({'name': 'skin', 'pbrMetallicRoughness': {'baseColorFactor': [0.78, 0.6, 0.5, 1],
                                                                   'metallicFactor': 0, 'roughnessFactor': 0.6}})
    a = g.image(encode(os.path.join(tex, 'skin_albedo.png'), 'jpeg', 86), 'image/jpeg', 'skin_albedo')
    n = g.image(encode(os.path.join(tex, 'skin_normal.png'), 'jpeg', 92, flipg=True), 'image/jpeg', 'skin_normal')
    r = g.image(encode(os.path.join(tex, 'skin_orm.png'), 'jpeg', 88), 'image/jpeg', 'skin_orm')
    # (The tile of fine skin rides along as the occlusion texture; the game's skin shader takes it from there.)
    m = g.image(encode(os.path.join(tex, 'skin_micro.png'), 'jpeg', 88, size=384), 'image/jpeg', 'skin_micro')
    return g.material({'name': 'skin', 'occlusionTexture': {'index': m}, 'pbrMetallicRoughness': {'baseColorTexture': {'index': a}, 'metallicFactor': 0,
                                                               'roughnessFactor': 1, 'metallicRoughnessTexture': {'index': r}},
                       'normalTexture': {'index': n, 'scale': 1}})


def cluster_mesh(pos, nrm, vt, tris, ttris, cell):
    """A coarser mesh: the vertices in a cell that hang together become one. Where the texture has a seam
    the vertex is there once for each side, in the same place, so that no gap opens along the seam."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    box = np.floor(pos / cell).astype(np.int64)
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    e = e[(box[e[:, 0]] == box[e[:, 1]]).all(1)]
    _, pc = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(pos),) * 2), directed=False)
    used = np.unique(tris)
    npc = pc.max() + 1
    Pp = np.zeros((npc, 3)); np.add.at(Pp, pc[used], pos[used]); Pp /= np.maximum(np.bincount(pc[used], minlength=npc), 1)[:, None]
    d = np.full(len(pos), np.inf); d[used] = np.linalg.norm(pos[used] - Pp[pc[used]], axis=1)
    rp = np.zeros(npc, np.int64)
    order = used[np.argsort(-d[used])]
    rp[pc[order]] = order
    # Islands of the texture: what is joined by triangles in it.
    te = np.concatenate([ttris[:, [0, 1]], ttris[:, [1, 2]]])
    _, isl = connected_components(coo_matrix((np.ones(len(te)), (te[:, 0], te[:, 1])), shape=(len(vt),) * 2), directed=False)
    pairs = np.stack([tris.reshape(-1), ttris.reshape(-1)], 1)
    uniq, inv = np.unique(pairs, axis=0, return_inverse=True)
    vi, ti = uniq[:, 0], uniq[:, 1]
    # (An island can meet itself along a seam: far apart in the texture is apart.)
    key = np.stack([pc[vi], isl[ti], np.zeros(len(vi), np.int64)], 1)
    _, c0 = np.unique(key, axis=0, return_inverse=True)
    c0 = c0.reshape(-1)
    U0 = vt[ti]
    lo = np.full((c0.max() + 1, 2), np.inf); np.minimum.at(lo, c0, U0)
    hi = np.full((c0.max() + 1, 2), -np.inf); np.maximum.at(hi, c0, U0)
    wide = (hi - lo).max(1)[c0] > 0.06
    ax = np.argmax(hi - lo, 1)[c0]
    mid = ((hi + lo) / 2)[c0, ax]
    key[:, 2] = wide & (U0[np.arange(len(vi)), ax] > mid)
    ukey, cid = np.unique(key, axis=0, return_inverse=True)
    cid = cid.reshape(-1)
    nc = len(ukey)
    U = np.zeros((nc, 2)); np.add.at(U, cid, U0); U /= np.bincount(cid, minlength=nc)[:, None]
    P, rep = Pp[ukey[:, 0]], rp[ukey[:, 0]]
    tri = cid[inv.reshape(-1, 3)]
    at = ukey[:, 0][tri]
    tri = tri[(at[:, 0] != at[:, 1]) & (at[:, 1] != at[:, 2]) & (at[:, 0] != at[:, 2])]
    _, first = np.unique(np.sort(ukey[:, 0][tri], 1), axis=0, return_index=True)
    tri = tri[np.sort(first)]
    # Normals by place, not by side of the seam.
    N = vertex_normals(Pp, ukey[:, 0][tri])[ukey[:, 0]]
    U[:, 1] = 1 - U[:, 1]
    return P, N, U, tri, rep


def hero_landmarks(ctx, rt):
    lm = json.loads(str(ctx['lm']))
    pos = ctx['pos']
    f = lambda k: [round(float(x), 5) for x in lm[k]]
    eyeL, eyeR = np.array(lm['eye.L____head']), np.array(lm['eye.R____head'])
    head = pos[ctx['acc'][:, B['head']] > 0.5]
    return {'eyeL': f('eye.L____head'), 'eyeR': f('eye.R____head'), 'corneaL': f('eye.L____tail'), 'corneaR': f('eye.R____tail'),
            'mouth': [round(float(x), 5) for x in (np.array(lm['oris01____head']) + np.array(lm['oris05____head'])) / 2],
            'chin': f('jaw____tail'), 'top': round(float(head[:, 1].max()), 5),
            'headMin': [round(float(x), 5) for x in head.min(0)], 'headMax': [round(float(x), 5) for x in head.max(0)],
            'handY': -0.34}


def mouth_parts(base, r, mouth):
    """Positions, triangles, kind (0 hollow, 1 upper teeth, 2 lower teeth) and base vertex of each vertex."""
    P, T, F, U = [], [], [], []
    for kind, name in ((1, 'helper-upper-teeth'), (2, 'helper-lower-teeth')):
        fi = base.group_faces(name)
        vs = sorted({v for i in fi for v in base.faces[i]})
        at = {v: len(P) + k for k, v in enumerate(vs)}
        # (A little further back than there, the lower row lower: behind lips that lie loosely on each other.)
        P += list(r['to_game'](base.v[vs]) + np.array([0, -0.0065 if kind == 2 else -0.001, -0.0045]))
        F += [kind] * len(vs)
        U += vs
        for i in fi:
            f = [at[v] for v in base.faces[i]]
            T += [[f[0], f[k], f[k + 1]] for k in range(1, len(f) - 1)]
    # The hollow: the inside of half an egg behind the teeth, its opening to the front.
    n0, nu, nv = len(P), 14, 6
    teeth = np.array(P)
    c = np.array([0, mouth[1] - 0.006, teeth[:, 2].max() - 0.012])
    for j in range(nv + 1):
        for i in range(nu):
            a, b = 2 * np.pi * i / nu, 0.5 * np.pi * j / nv
            P.append(c + np.array([0.029 * np.cos(a) * np.cos(b), 0.021 * np.sin(a) * np.cos(b), -0.045 * np.sin(b)]))
            F.append(0)
            U.append(-1)
    for j in range(nv):
        for i in range(nu):
            a, b = n0 + j * nu + i, n0 + j * nu + (i + 1) % nu
            T += [[a, a + nu, b], [b, a + nu, b + nu]]
    P, T = np.array(P), np.array(T)
    # (Seen from the front: every face of the hollow turns to its axis.)
    k = np.array(F)[T[:, 0]] == 0
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    inward = (n * (c - np.array([0, 0, 0.02]) - P[T].mean(1))).sum(1)
    flip = k & (inward < 0)
    T[flip] = T[flip][:, ::-1]
    print('mouth', teeth.min(0).round(4), teeth.max(0).round(4), 'at', mouth.round(4))
    return P, T, np.array(F), U


def main():
    os.makedirs(OUT, exist_ok=True)
    r = build()
    rt = Retarget(r)
    base = r['base']
    pos = r['pos']
    acc = r['acc']
    posed = rt.apply(pos, acc)
    faces = [base.faces[i] for i in r['body_faces']]
    ftex = [base.ftex[i] for i in r['body_faces']]
    tris, ttris = triangulate(faces, ftex, posed)
    from sculpt import sculpt
    posed = sculpt(posed, vertex_normals(posed, tris), tris, acc, rt.JT)
    nrm = vertex_normals(posed, tris)
    vi, ti, tri = split(tris, ttris)
    ji, jw = top4(acc)
    uv = base.vt[ti].copy()
    uv[:, 1] = 1 - uv[:, 1]
    g = GLB()
    nodes = []
    for i, n in enumerate(BONES):
        p = PARENT[i]
        t = rt.JT[i] - (rt.JT[p] if p >= 0 else 0)
        nodes.append(g.node({'name': n, 'translation': [float(x) for x in t]}))
    for i, p in enumerate(PARENT):
        if p >= 0:
            g.j['nodes'][nodes[p]].setdefault('children', []).append(nodes[i])
    ibm = np.zeros((len(BONES), 16), dtype=np.float32)
    for i in range(len(BONES)):
        m = np.eye(4)
        m[:3, 3] = -rt.JT[i]
        ibm[i] = m.T.reshape(-1)
    skin = {'joints': nodes, 'inverseBindMatrices': g.accessor(ibm, FLOAT, 16), 'skeleton': nodes[0]}
    g.j['skins'].append(skin)
    mat = skin_material(g)
    from expr import table, rows, CHANNELS
    fid, moves = table(r, rt.R[B['head']])
    # (Below zero: inside the mouth, where the shader makes it dark.)
    from face import outer, C as HC
    lm_ = json.loads(str(np.load(os.path.join(OUT, 'ctx.npz'))['lm']))
    q = posed - (np.array(lm_['oris01____head']) + np.array(lm_['oris05____head'])) / 2
    inside = ~outer({'pos': posed}) & (np.abs(q[:, 0]) < 0.034) & (q[:, 1] > -0.042) & (q[:, 1] < 0.02) & (q[:, 2] > -0.125)
    # (And the back of the throat: nothing on the outside comes that close to the middle of the head.)
    inside |= (np.linalg.norm(posed - HC, axis=1) < 0.06) & (np.abs(q[:, 0]) < 0.04) & (np.abs(q[:, 1] + 0.01) < 0.04)
    print('inside the mouth', inside.sum())
    code = np.where(inside, -fid - 0.25, fid)
    face_id = lambda i: {'_FID': (code[i].astype(np.float32), FLOAT, 1, False)}
    # What an open mouth shows: a dark hollow, and two rows of teeth (MakeHuman's helper mesh), of which the
    # lower one goes down with the jaw. (_FID ends in .25: a tooth; -.25: the hollow.)
    mP, mT, mF, mU = mouth_parts(base, r, (np.array(lm_['oris01____head']) + np.array(lm_['oris05____head'])) / 2)
    lower = [v for u, v in zip(mF, mU) if u == 2]
    extra_rows = rows(r, rt.R[B['head']], lower)
    mFid = np.where(mF == 0, -0.25, 0.25).astype(np.float32)
    mFid[mF == 2] = len(moves) + np.arange(len(lower)) + 0.25
    moves = np.concatenate([moves, extra_rows])
    mN = vertex_normals(mP, mT)
    nv0 = len(vi)
    mj = np.zeros((len(mP), 4), np.uint16); mj[:, 0] = B['head']
    mw = np.zeros((len(mP), 4), np.float32); mw[:, 0] = 1
    at_uv = uv[np.nonzero(inside[vi])[0][0]]
    prims = [g.primitive(np.concatenate([posed[vi], mP]), np.concatenate([nrm[vi], mN]), np.concatenate([uv, np.tile(at_uv, (len(mP), 1))]),
                         np.concatenate([tri, mT + nv0]), np.concatenate([ji[vi], mj]), np.concatenate([jw[vi], mw]), mat,
                         extra={'_FID': (np.concatenate([code[vi], mFid]).astype(np.float32), FLOAT, 1, False)})]
    names = ['body']
    # Eyes (MakeHuman CC0 high-poly eye proxy, cornea shell dropped: the eyeball itself is glossy).
    eP, eVT, eF, eFT, _ = load_proxy(base, 'eyes/high-poly/high-poly.mhclo')
    eP = r['to_game'](eP)
    eFT = [ft for ft in eFT]
    keep = [i for i, ft in enumerate(eFT) if not (eVT[ft].mean(0)[0] > 0.8 and eVT[ft].mean(0)[1] < 0.2)]
    et, ett = triangulate([eF[i] for i in keep], [eFT[i] for i in keep], eP)
    en = vertex_normals(eP, et)
    evi, eti, etri = split(et, ett)
    euv = eVT[eti].copy(); euv[:, 1] = 1 - euv[:, 1]
    hj = np.zeros((len(evi), 4), np.uint16); hj[:, 0] = B['head']
    hw = np.zeros((len(evi), 4), np.float32); hw[:, 0] = 1
    prims.append(g.primitive(eP[evi], en[evi], euv, etri, hj, hw, eye_material(g)))
    names.append('eyes')
    # Hair, beard, brows and lashes as strand cards.
    from cards import build_cards, lashes, atlas, Surf
    from textures import Painter
    z = np.load(os.path.join(OUT, 'ctx.npz'))
    ctx = {k: z[k] for k in z.files}
    at = atlas()
    at.save(os.path.join(OUT, 'tex', 'hair_atlas.png'))
    hb = io.BytesIO(); at.save(hb, 'WEBP', quality=88, alpha_quality=92, exact=True, method=6)
    hm = g.material({'name': 'hair', 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(hb.getvalue(), 'image/webp', 'hair')},
                     'metallicFactor': 0, 'roughnessFactor': 0.5}, 'alphaMode': 'MASK', 'alphaCutoff': 0.4, 'doubleSided': True})
    # Fur shells: the groomed beard and the short dense hair over the scalp.
    from cards import shell_base, shell_layers, shell_texture
    from face import beard_flow, face_uv, scalp_uv
    from textures import groups_of, vnoise as _vn
    names_g, Gv = groups_of(ctx['acc'])
    pv = Painter(ctx, {'P': ctx['pos'], 'N': ctx['nrm'], 'G': Gv, 'mask': np.ones(len(ctx['pos']), bool), 'names': np.array(names_g)})
    mouth = pv.mouth
    hc = np.array([0.0, (pv.eyeL[1] + pv.eyeR[1]) / 2 + 0.01, 0.025])

    def sflow(p, n):
        q = p - hc
        back = np.clip(-q[2] / 0.08, 0, 1)
        side = np.clip(abs(q[0]) / 0.07, 0, 1)
        return np.array([np.sign(q[0]) * 0.2 * side + 0.3 * (1 - side), -0.1 - 1.1 * back - 0.55 * side, -1.0 + 0.6 * back])

    bb_ = shell_base(ctx, np.clip(pv.beard_mask() * 1.15 - 0.15, 0, 1), beard_flow(mouth), face_uv, 0, 0.006)
    sb = shell_base(ctx, pv.scalp_mask() * (pv.g['head'] > 0.3), sflow, scalp_uv, 1, skull=True)
    q = bb_['P'] - mouth
    chin = np.clip((-q[:, 1] - 0.012) / 0.035, 0, 1) * np.clip(1 - np.abs(q[:, 0]) / 0.065, 0, 1)
    hb = (0.0026 + 0.0045 * chin) * np.clip((bb_['vmask'] - 0.35) * 1.6, 0.06, 1) * (0.85 + 0.3 * (0.5 + 0.5 * _vn(bb_['P'], 70, 78)))
    qh = sb['P'] - hc
    top = np.clip((qh[:, 1] - 0.0) / 0.075, 0, 1)
    hs = (0.005 + 0.007 * top) * np.clip((sb['vmask'] - 0.1) * 1.4, 0.12, 1) * (0.72 + 0.56 * (0.5 + 0.5 * _vn(sb['P'], 45, 77)))
    stex = shell_texture([(bb_, 0.3, (0.3, 1.0), BEARD_RGB, 20.0, 0.18), (sb, 0.3, (0.45, 1.0), HAIR_RGB_B, 26.0, 0.5)])
    stex.save(os.path.join(OUT, 'tex', 'shell.png'))
    bb = io.BytesIO(); stex.save(bb, 'WEBP', quality=84, alpha_quality=88, exact=True, method=6)
    # (The face map rides along as this material's emissive texture; the game gives it to the skin.)
    ft = g.image(encode(os.path.join(OUT, 'tex', 'face_albedo.png'), 'jpeg', 88), 'image/jpeg', 'face_albedo')
    sm = g.material({'name': 'shell', 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(bb.getvalue(), 'image/webp', 'shell')},
                     'metallicFactor': 0, 'roughnessFactor': 0.6}, 'emissiveTexture': {'index': ft}, 'alphaMode': 'MASK', 'alphaCutoff': 0.5,
                     'extras': {'shell': True}})

    def shell_prim(lay, name):
        SP, SN, SUV, SS, SI, ST = [], [], [], [], [], []
        off = 0
        for (P, Nn, uvl, s, vi_, tri_) in lay:
            SP.append(P); SN.append(Nn); SUV.append(uvl); SS.append(s); SI.append(vi_); ST.append(tri_ + off); off += len(P)
        SP, SN, SUV, SS, SI, ST = map(np.concatenate, (SP, SN, SUV, SS, SI, ST))
        sj, sw = top4(ctx['acc'][SI])
        prims.append(g.primitive(SP, SN, SUV, ST, sj, sw, sm, extra={'_SHELL': (SS, FLOAT, 1, False), **face_id(SI)}))
        names.append(name)
        print(name, 'shell tris', len(ST))

    shell_prim(shell_layers(bb_, 4, hb, 0.9), 'beard')
    shell_prim(shell_layers(sb, 6, hs, 1.3), 'scalp')
    shell_prim(shell_layers(sb, 4, hs * 0.45, 1.0), 'scalpHat')
    for hat in (False, True):
        hair, face = build_cards(ctx, Painter, hat=hat)
        if not hat:
            lashes(base, r, rt, face, Surf(ctx['pos'], ctx['nrm'], ctx['acc']))
        for nm, cd in ((('hairHat' if hat else 'hair'), hair),) + ((('face', face),) if not hat else ()):
            P, Nn, UVc, T, A = cd.arrays(ctx['acc'])
            cj, cw = top4(A)
            prims.append(g.primitive(P, Nn, UVc, T, cj, cw, hm, extra=face_id(np.array(cd.I)) if nm == 'face' else None))
            names.append(nm)
            print(nm, 'cards tris', len(T))
    # Lower levels of detail of the body (vertex clustering, UV seams kept apart).
    for lname, cell in (('body1', 0.0125), ('body2', 0.028)):
        lp, ln, luv, ltri, lrep = cluster_mesh(posed, nrm, base.vt, tris, ttris, cell)
        lj, lw = top4(acc[lrep])
        prims.append(g.primitive(lp, ln, luv, ltri, lj, lw, mat, extra=face_id(lrep)))
        names.append(lname)
        print(lname, 'tris', len(ltri))
    # Cloth detail textures (garments are shells of the body and use its UVs).
    ct = {}
    for k, q in (('cloth_detail', 88), ('cloth_normal', 90)):
        ct[k] = g.image(encode(os.path.join(OUT, 'tex', k + '.png'), 'jpeg', q, flipg=k == 'cloth_normal'), 'image/jpeg', k)
    cm = g.material({'name': 'cloth', 'pbrMetallicRoughness': {'baseColorTexture': {'index': ct['cloth_detail']}, 'metallicFactor': 0,
                     'roughnessFactor': 0.85}, 'normalTexture': {'index': ct['cloth_normal']}})
    # A tiny placeholder primitive carries the cloth material so the loader decodes its textures.
    prims.append(g.primitive(np.zeros((3, 3)), np.tile([0, 0, 1.0], (3, 1)), np.zeros((3, 2)), np.array([[0, 1, 2]]),
                             np.zeros((3, 4), np.uint16), np.tile([1.0, 0, 0, 0], (3, 1)), cm))
    names.append('cloth')
    lmk = json.loads(open(os.path.join(OUT, 'lm.json')).read()) if os.path.exists(os.path.join(OUT, 'lm.json')) else {}
    meta = {'parts': names, 'landmarks': hero_landmarks(ctx, rt), 'version': 1,
            'joints': [[round(float(x), 5) for x in j] for j in rt.JT],
            # The expressions: count x channels x 3 numbers in units of 1/100 mm.
            'moves': {'accessor': g.accessor(np.round(moves.reshape(-1, 3) * 1e5), SHORT, 3), 'count': len(moves),
                      'channels': [n for n, _ in CHANNELS]}}
    print('moving face vertices', len(moves) - 1)
    g.j['meshes'].append({'name': 'hero', 'primitives': prims, 'extras': meta})
    mn = g.node({'name': 'hero', 'mesh': 0, 'skin': 0})
    g.j['scenes'][0]['nodes'] = [nodes[0], mn]
    size = g.save(os.path.join(OUT, 'hero.glb'))
    print('verts', len(vi), 'tris', len(tri), 'bytes', size)
    np.save(os.path.join(OUT, 'joints.npy'), rt.JT)
    lm = {k: [float(x) for x in rt.JT[B['head']] - rt.J[B['head']] + r['to_game'](v)]
          for k, v in base.joints().items() if k.split('____')[0] in HEADJ}
    np.savez_compressed(os.path.join(OUT, 'ctx.npz'), pos=posed, nrm=nrm, tris=tris, ttris=ttris, vt=base.vt,
                        acc=acc.astype(np.float32), JT=rt.JT, lm=json.dumps(lm))
    for i, n in enumerate(BONES):
        print(f'{n:10s} {rt.JT[i][0]:+.3f} {rt.JT[i][1]:.3f} {rt.JT[i][2]:+.3f}')
    print('bbox', posed.min(0).round(3), posed.max(0).round(3))


if __name__ == '__main__':
    main()
