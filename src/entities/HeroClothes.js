import * as THREE from 'three';
import { B, NB } from './HeroRig.js';

// Clothes for the hero model, fitted to his body when he dresses.
//
// Fabric garments are shells of the body itself: the body triangles a garment covers, pushed out
// along the surface normals by the cloth's ease (more at loose hems, less where it is snug),
// reshaped where cloth hangs instead of clinging (trouser legs fall straight from the knee, a
// T-shirt bridges the abdomen under the chest), smoothed, and given a folded hem with real
// thickness. Every shell vertex keeps the skin weights of the body vertex it came from, so the
// clothes bend exactly like the body under them and cannot clip through it; the body triangles
// hidden under opaque cloth are dropped. Shells share the body's UVs, so the baked fold, seam
// and wear textures (tools/hero) line up with the anatomy.
//
// Hard goods (belt buckle, cap visor, hat brims, glasses, watch, chain, tie) are small modelled
// meshes placed from the body's measurements.
//
// Units: the hero's rest pose in body units (feet at y = 0, facing +z, his left at +x).

export const MAT = { skin: 0, eye: 1, shell: 2, hair: 3, cloth: 4, glass: 5 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const _c = new THREE.Color();
/** Linear RGB of a CSS colour (vertex colours are in the linear working space). */
export function rgb(hex) {
  _c.set(hex || '#808080');
  return [_c.r, _c.g, _c.b];
}
const scale3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ------------------------------------------------------------------ chunks
/** A run of vertices with every attribute the hero's merged geometry carries. */
export function makeChunk(nv, ni, mat) {
  return {
    n: nv,
    pos: new Float32Array(3 * nv),
    nrm: new Float32Array(3 * nv),
    uv: new Float32Array(2 * nv),
    si: new Uint8Array(4 * nv),
    sw: new Float32Array(4 * nv),
    col: new Float32Array(3 * nv).fill(1),
    gar: new Float32Array(4 * nv),
    pat: new Float32Array(4 * nv),
    edge: new Float32Array(nv).fill(1),
    shell: null,
    idx: new Uint32Array(ni),
    ni: 0,
    mat,
  };
}

/** Accumulates a small modelled mesh (accessories), then packs it as a chunk. */
class MeshBuilder {
  constructor(mat = MAT.cloth) {
    this.mat = mat;
    this.p = [];
    this.n = [];
    this.c = [];
    this.g = [];
    this.s = [];
    this.w = [];
    this.i = [];
  }

  /** Adds a vertex: position, normal, colour, gar (roughness, metalness, fold, shade), skin. */
  v(p, n, col, gar, skin) {
    this.p.push(p[0], p[1], p[2]);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.n.push(n[0] / l, n[1] / l, n[2] / l);
    this.c.push(col[0], col[1], col[2]);
    this.g.push(gar[0], gar[1], gar[2] || 0, gar[3] || 0);
    this.s.push(skin.si[0], skin.si[1], skin.si[2], skin.si[3]);
    this.w.push(skin.sw[0], skin.sw[1], skin.sw[2], skin.sw[3]);
    return this.p.length / 3 - 1;
  }

  tri(a, b, c) {
    this.i.push(a, b, c);
  }

  /** Quad a-b-c-d, wound so that its front faces along `out` when given. */
  quad(a, b, c, d, out) {
    if (out) {
      const P = this.p;
      const ux = P[3 * b] - P[3 * a];
      const uy = P[3 * b + 1] - P[3 * a + 1];
      const uz = P[3 * b + 2] - P[3 * a + 2];
      const vx = P[3 * d] - P[3 * a];
      const vy = P[3 * d + 1] - P[3 * a + 1];
      const vz = P[3 * d + 2] - P[3 * a + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      if (nx * out[0] + ny * out[1] + nz * out[2] < 0) {
        this.i.push(a, d, c, a, c, b);
        return;
      }
    }
    this.i.push(a, b, c, a, c, d);
  }

  chunk() {
    const nv = this.p.length / 3;
    if (!nv) return null;
    const ch = makeChunk(nv, this.i.length, this.mat);
    ch.pos.set(this.p);
    ch.nrm.set(this.n);
    ch.col.set(this.c);
    ch.gar.set(this.g);
    ch.si.set(this.s);
    ch.sw.set(this.w);
    ch.idx.set(this.i);
    ch.ni = this.i.length;
    // Any non-degenerate UVs (the cloth normal map is switched off on hard goods, but its
    // tangent frame still needs UV gradients).
    for (let k = 0; k < nv; k++) {
      ch.uv[2 * k] = this.p[3 * k] * 7 + this.p[3 * k + 2] * 3;
      ch.uv[2 * k + 1] = this.p[3 * k + 1] * 7 - this.p[3 * k + 2] * 2;
    }
    return ch;
  }
}

/**
 * Lofts a 2D profile along a path. profile: [[a, b, na, nb]] in the frame (N, T x N), where N
 * comes from hint(i) (a direction roughly perpendicular to the path) or parallel transport.
 */
function loft(mb, path, closed, profile, col, gar, skinAt, hint = null, scaleAt = null) {
  const n = path.length;
  const rings = [];
  let prevN = null;
  for (let i = 0; i < n; i++) {
    const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const T = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    let N = hint ? hint(i) : prevN;
    if (!N) N = Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const d = N[0] * T[0] + N[1] * T[1] + N[2] * T[2];
    N = norm3([N[0] - T[0] * d, N[1] - T[1] * d, N[2] - T[2] * d]);
    prevN = N;
    const Bn = cross3(T, N);
    const s = scaleAt ? scaleAt(i) : 1;
    const skin = skinAt(i);
    const ring = [];
    for (const [pa, pb, na, nb] of profile) {
      const p = path[i];
      ring.push(
        mb.v(
          [p[0] + (N[0] * pa + Bn[0] * pb) * s, p[1] + (N[1] * pa + Bn[1] * pb) * s, p[2] + (N[2] * pa + Bn[2] * pb) * s],
          [N[0] * na + Bn[0] * nb, N[1] * na + Bn[1] * nb, N[2] * na + Bn[2] * nb],
          col,
          gar,
          skin,
        ),
      );
    }
    rings.push(ring);
  }
  const m = profile.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const r0 = rings[i];
    const r1 = rings[(i + 1) % n];
    for (let j = 0; j < m; j++) {
      const j1 = (j + 1) % m;
      mb.tri(r0[j], r1[j], r1[j1]);
      mb.tri(r0[j], r1[j1], r0[j1]);
    }
  }
  return rings;
}

const circle = (r, k = 6) =>
  Array.from({ length: k }, (_, i) => {
    const a = (i / k) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, Math.cos(a), Math.sin(a)];
  });
/** Rounded rectangle profile: half sizes (a along N, b across). */
const rectProfile = (ha, hb) => [
  [ha, -hb, 0.7, -0.7],
  [ha, hb, 0.7, 0.7],
  [-ha, hb, -0.7, 0.7],
  [-ha, -hb, -0.7, -0.7],
];

/** A two-sided sheet over a grid: pos(s, t) -> point, thickness th (front along the face normal). */
function sheet(mb, cols, rows, pos, th, colAt, gar, skinAt, out) {
  const P = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) P.push(pos(c / cols, r / rows));
  const at = (c, r) => P[r * (cols + 1) + c];
  const nrm = (c, r) => {
    const a = at(Math.min(cols, c + 1), r);
    const b = at(Math.max(0, c - 1), r);
    const u = at(c, Math.min(rows, r + 1));
    const d = at(c, Math.max(0, r - 1));
    let n = norm3(cross3([a[0] - b[0], a[1] - b[1], a[2] - b[2]], [u[0] - d[0], u[1] - d[1], u[2] - d[2]]));
    if (out && n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
    return n;
  };
  const top = [];
  const bot = [];
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      const p = at(c, r);
      const n = nrm(c, r);
      const h = th / 2;
      const col = colAt(c / cols, r / rows);
      const skin = skinAt(c / cols, r / rows);
      top.push(mb.v([p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h], n, col, gar, skin));
      bot.push(mb.v([p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h], [-n[0], -n[1], -n[2]], scale3(col, 0.8), gar, skin));
    }
  const id = (c, r) => r * (cols + 1) + c;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const a = id(c, r);
      const b = id(c + 1, r);
      const cc = id(c + 1, r + 1);
      const d = id(c, r + 1);
      const n = nrm(c, r);
      mb.quad(top[a], top[b], top[cc], top[d], n);
      mb.quad(bot[a], bot[b], bot[cc], bot[d], [-n[0], -n[1], -n[2]]);
    }
  // Rim along the edges, so the sheet has a visible thickness.
  const edgeLoop = [];
  for (let c = 0; c <= cols; c++) edgeLoop.push(id(c, 0));
  for (let r = 1; r <= rows; r++) edgeLoop.push(id(cols, r));
  for (let c = cols - 1; c >= 0; c--) edgeLoop.push(id(c, rows));
  for (let r = rows - 1; r > 0; r--) edgeLoop.push(id(0, r));
  for (let k = 0; k < edgeLoop.length; k++) {
    const a = edgeLoop[k];
    const b = edgeLoop[(k + 1) % edgeLoop.length];
    const pa = mb.p.slice(3 * top[a], 3 * top[a] + 3);
    const pb = mb.p.slice(3 * top[b], 3 * top[b] + 3);
    const na = mb.n.slice(3 * top[a], 3 * top[a] + 3);
    const e = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]];
    const o = norm3(cross3(e, na));
    const skin = { si: mb.s.slice(4 * top[a], 4 * top[a] + 4), sw: mb.w.slice(4 * top[a], 4 * top[a] + 4) };
    const colr = mb.c.slice(3 * top[a], 3 * top[a] + 3);
    const q = [
      mb.v(pa, o, colr, gar, skin),
      mb.v(pb, o, colr, gar, skin),
      mb.v(mb.p.slice(3 * bot[b], 3 * bot[b] + 3), o, colr, gar, skin),
      mb.v(mb.p.slice(3 * bot[a], 3 * bot[a] + 3), o, colr, gar, skin),
    ];
    mb.quad(q[0], q[1], q[2], q[3], o);
  }
}

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// ------------------------------------------------------------------ body topology
function attrArray(a) {
  if (!a.isInterleavedBufferAttribute && a.array.length === a.count * a.itemSize) return a.array;
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return out;
}

/**
 * Body data for fitting clothes: the GPU vertices (UV seams split them) and their welded
 * surface (one vertex per position) with its neighbours, normals and bone weights.
 */
export function prepareBody(geo, joints) {
  const P = attrArray(geo.attributes.position);
  const N = attrArray(geo.attributes.normal);
  const U = attrArray(geo.attributes.uv);
  const SI = attrArray(geo.attributes.skinIndex);
  const SW = attrArray(geo.attributes.skinWeight);
  const idx = geo.index.array;
  const n = P.length / 3;
  const map = new Map();
  const wid = new Int32Array(n);
  const rep = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[3 * i] * 1e5)},${Math.round(P[3 * i + 1] * 1e5)},${Math.round(P[3 * i + 2] * 1e5)}`;
    let w = map.get(k);
    if (w === undefined) {
      w = rep.length;
      map.set(k, w);
      rep.push(i);
    }
    wid[i] = w;
  }
  const nw = rep.length;
  const wp = new Float32Array(3 * nw);
  const wn = new Float32Array(3 * nw);
  for (let i = 0; i < n; i++) {
    const w = wid[i];
    wn[3 * w] += N[3 * i];
    wn[3 * w + 1] += N[3 * i + 1];
    wn[3 * w + 2] += N[3 * i + 2];
  }
  for (let w = 0; w < nw; w++) {
    const i = rep[w];
    wp[3 * w] = P[3 * i];
    wp[3 * w + 1] = P[3 * i + 1];
    wp[3 * w + 2] = P[3 * i + 2];
    const l = Math.hypot(wn[3 * w], wn[3 * w + 1], wn[3 * w + 2]) || 1;
    wn[3 * w] /= l;
    wn[3 * w + 1] /= l;
    wn[3 * w + 2] /= l;
  }
  const seen = new Set();
  const deg = new Int32Array(nw);
  const pairs = [];
  for (let t = 0; t < idx.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = wid[idx[t + e]];
      const b = wid[idx[t + ((e + 1) % 3)]];
      if (a === b) continue;
      const k = a < b ? a * nw + b : b * nw + a;
      if (seen.has(k)) continue;
      seen.add(k);
      pairs.push(a, b);
      deg[a]++;
      deg[b]++;
    }
  const adjS = new Int32Array(nw + 1);
  for (let w = 0; w < nw; w++) adjS[w + 1] = adjS[w] + deg[w];
  const fill = adjS.slice(0, nw);
  const adj = new Int32Array(adjS[nw]);
  for (let k = 0; k < pairs.length; k += 2) {
    const a = pairs[k];
    const b = pairs[k + 1];
    adj[fill[a]++] = b;
    adj[fill[b]++] = a;
  }
  const W = new Float32Array(nw * NB);
  for (let w = 0; w < nw; w++) {
    const i = rep[w];
    for (let k = 0; k < 4; k++) W[w * NB + SI[4 * i + k]] += SW[4 * i + k];
  }
  return { n, P, N, U, SI, SW, idx, nw, wid, rep, wp, wn, adjS, adj, W, J: joints };
}

/** Bone-weight regions of the welded body. */
function regions(body) {
  const W = body.W;
  const w = (v, b) => W[v * NB + b];
  const side = (v, l, r) => w(v, l) + w(v, r);
  return {
    w,
    arm: (v) =>
      side(v, B.upperArmL, B.upperArmR) + side(v, B.lowerArmL, B.lowerArmR) + side(v, B.handL, B.handR) + side(v, B.fingersL, B.fingersR) + side(v, B.thumbL, B.thumbR),
    hand: (v) => side(v, B.handL, B.handR) + side(v, B.fingersL, B.fingersR) + side(v, B.thumbL, B.thumbR),
    leg: (v) => side(v, B.upperLegL, B.upperLegR) + side(v, B.lowerLegL, B.lowerLegR),
    foot: (v) => side(v, B.footL, B.footR) + side(v, B.toeL, B.toeR),
    toe: (v) => side(v, B.toeL, B.toeR),
    head: (v) => w(v, B.head),
    neck: (v) => w(v, B.neck),
  };
}

/** Skin (4 strongest bones) of a welded body vertex. */
function skinOf(body, v) {
  const i = body.rep[v];
  return { si: Array.from(body.SI.slice(4 * i, 4 * i + 4)), sw: Array.from(body.SW.slice(4 * i, 4 * i + 4)) };
}
const rigid = (bone) => ({ si: [bone, 0, 0, 0], sw: [1, 0, 0, 0] });

/** Blends vertex k's skin weights towards the pelvis by t (keeps the 4 largest, normalised). */
export function firmSkin(ch, k, t) {
  const m = new Map();
  for (let j = 0; j < 4; j++) {
    const b = ch.si[4 * k + j];
    const w = ch.sw[4 * k + j] * (1 - t);
    if (w > 0) m.set(b, (m.get(b) || 0) + w);
  }
  m.set(B.hips, (m.get(B.hips) || 0) + t);
  const top = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((a, e) => a + e[1], 0) || 1;
  for (let j = 0; j < 4; j++) {
    ch.si[4 * k + j] = top[j] ? top[j][0] : 0;
    ch.sw[4 * k + j] = top[j] ? top[j][1] / sum : 0;
  }
}

/** Nearest welded body vertex to p among those passing the filter. */
function nearest(body, p, filter) {
  const { wp, nw } = body;
  let best = -1;
  let bd = Infinity;
  for (let v = 0; v < nw; v++) {
    if (filter && !filter(v)) continue;
    const d = (wp[3 * v] - p[0]) ** 2 + (wp[3 * v + 1] - p[1]) ** 2 + (wp[3 * v + 2] - p[2]) ** 2;
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}

/** Pattern coordinates (metres around the torso, arm or leg; height). */
function patUV(body, rg, v) {
  const { wp, J } = body;
  const x = wp[3 * v];
  const y = wp[3 * v + 1];
  const z = wp[3 * v + 2];
  const s = x > 0 ? 1 : -1;
  if (rg.arm(v) > 0.5) {
    const S = J[s > 0 ? B.upperArmL : B.upperArmR];
    return [10 * s + Math.atan2(z - S[2], s * (x - S[0])) * 0.045, y];
  }
  if (rg.leg(v) + rg.foot(v) > 0.6 && y < 0.84) {
    const K = J[s > 0 ? B.lowerLegL : B.lowerLegR];
    return [20 * s + Math.atan2(x - K[0], z - K[2]) * 0.07, y];
  }
  return [Math.atan2(x, z + 0.01) * 0.15, y];
}

/** Packs the shader's garment flags: seam mode, placket kind, ribbed hems, lapels. */
const flags = (seam = 0, placket = 0, rib = 0, lapel = 0) => seam + 4 * placket + 16 * rib + 32 * lapel;

// ------------------------------------------------------------------ distance along the surface
class Heap {
  constructor() {
    this.k = [];
    this.v = [];
  }
  get size() {
    return this.k.length;
  }
  push(key, val) {
    const k = this.k;
    const v = this.v;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p];
      v[i] = v[p];
      i = p;
    }
    k[i] = key;
    v[i] = val;
  }
  pop() {
    const k = this.k;
    const v = this.v;
    const topK = k[0];
    const topV = v[0];
    const lk = k.pop();
    const lv = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c];
        v[i] = v[c];
        i = c;
      }
      k[i] = lk;
      v[i] = lv;
    }
    this.lastKey = topK;
    return topV;
  }
}

/** Geodesic-ish distance (metres, along mesh edges) from the piece's boundary, capped at 1. */
function surfaceDistance(body, wl, loc, isB) {
  const { wp, adjS, adj } = body;
  const m = wl.length;
  const d = new Float32Array(m).fill(1);
  const h = new Heap();
  for (let i = 0; i < m; i++)
    if (isB[i]) {
      d[i] = 0;
      h.push(0, i);
    }
  while (h.size) {
    const i = h.pop();
    const di = h.lastKey;
    if (di > d[i]) continue;
    const w = wl[i];
    for (let k = adjS[w]; k < adjS[w + 1]; k++) {
      const u = adj[k];
      const j = loc[u];
      if (j < 0) continue;
      const nd = di + Math.hypot(wp[3 * u] - wp[3 * w], wp[3 * u + 1] - wp[3 * w + 1], wp[3 * u + 2] - wp[3 * w + 2]);
      if (nd < d[j]) {
        d[j] = nd;
        h.push(nd, j);
      }
    }
  }
  return d;
}

// ------------------------------------------------------------------ fabric shells
/** Where finished garment chunks go while an outfit is being built. */
let SINK = null;
/**
 * A garment shell over the welded body vertices marked in `inc`.
 * o: off(v, x, y, z, edge) ease along the normal; morph(v, q, k, edge) reshapes q[k..k+2];
 * smooth / smoothW(v, edge) / minOff; color(v); gar [rough, metal, fold, shade] or fn(v);
 * pat(v) -> [u, v, pattern, flags]; wall hem thickness (0 for none); cover (body mask to fill)
 * and hide (edge distance beyond which the body under it is hidden).
 */
function shellPiece(body, inc, o) {
  const { idx, wid, wp, wn, nw, adjS, adj } = body;
  const tris = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t];
    const b = idx[t + 1];
    const c = idx[t + 2];
    if (inc[wid[a]] && inc[wid[b]] && inc[wid[c]]) tris.push(a, b, c);
  }
  if (!tris.length) return null;
  const loc = new Int32Array(nw).fill(-1);
  const wl = [];
  for (let i = 0; i < tris.length; i++) {
    const w = wid[tris[i]];
    if (loc[w] < 0) {
      loc[w] = wl.length;
      wl.push(w);
    }
  }
  const m = wl.length;
  // Boundary (hem) edges: welded edges used by one triangle of the piece.
  const ec = new Map();
  const key = (a, b) => (a < b ? a * nw + b : b * nw + a);
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const k = key(wid[tris[t + e]], wid[tris[t + ((e + 1) % 3)]]);
      ec.set(k, (ec.get(k) || 0) + 1);
    }
  const bEdges = [];
  const isB = new Uint8Array(m);
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e];
      const b = tris[t + ((e + 1) % 3)];
      if (ec.get(key(wid[a], wid[b])) === 1) {
        bEdges.push(a, b);
        isB[loc[wid[a]]] = 1;
        isB[loc[wid[b]]] = 1;
      }
    }
  const dist = surfaceDistance(body, wl, loc, isB);
  // Ease, reshaping and smoothing on the welded surface (seam twins stay together).
  const q = new Float32Array(3 * m);
  for (let i = 0; i < m; i++) {
    const w = wl[i];
    const x = wp[3 * w];
    const y = wp[3 * w + 1];
    const z = wp[3 * w + 2];
    const off = o.off(w, x, y, z, dist[i]);
    q[3 * i] = x + wn[3 * w] * off;
    q[3 * i + 1] = y + wn[3 * w + 1] * off;
    q[3 * i + 2] = z + wn[3 * w + 2] * off;
    if (o.morph) o.morph(w, q, 3 * i, dist[i]);
  }
  // Straight hems: boundary vertices move (vertically) onto the garment's hem line.
  if (o.hem)
    for (let i = 0; i < m; i++) {
      if (!isB[i]) continue;
      const w = wl[i];
      const hy = o.hem(w, wp[3 * w + 1]);
      if (hy !== null && hy !== undefined) q[3 * i + 1] += hy - wp[3 * w + 1];
    }
  // Straight openings (a shirt's V, a jacket's front): boundary vertices move onto the line.
  const snap = () => {
    if (o.snap) for (let i = 0; i < m; i++) if (isB[i]) o.snap(wl[i], q, 3 * i);
  };
  snap();
  if (o.smooth) {
    const tmp = new Float32Array(3 * m);
    const sw = new Float32Array(m);
    for (let i = 0; i < m; i++) sw[i] = o.smoothW ? o.smoothW(wl[i], dist[i]) : 1;
    for (let it = 0; it < o.smooth; it++)
      for (const f of [0.5, -0.53]) {
        for (let i = 0; i < m; i++) {
          const w = wl[i];
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let c = 0;
          for (let k = adjS[w]; k < adjS[w + 1]; k++) {
            const j = loc[adj[k]];
            if (j < 0) continue;
            sx += q[3 * j];
            sy += q[3 * j + 1];
            sz += q[3 * j + 2];
            c++;
          }
          const f2 = c ? f * sw[i] : 0;
          tmp[3 * i] = q[3 * i] + f2 * (sx / (c || 1) - q[3 * i]);
          tmp[3 * i + 1] = q[3 * i + 1] + f2 * (sy / (c || 1) - q[3 * i + 1]);
          tmp[3 * i + 2] = q[3 * i + 2] + f2 * (sz / (c || 1) - q[3 * i + 2]);
        }
        q.set(tmp);
      }
    // Relaxation: smooth where a shape was imposed (a toe box), re-imposing it each round, so
    // the vertices spread evenly over it instead of folding.
    if (o.relax) {
      const rw = new Float32Array(m);
      for (let i = 0; i < m; i++) rw[i] = o.relax.w(wl[i]);
      for (let r = 0; r < o.relax.rounds; r++) {
        for (let it = 0; it < o.relax.iters; it++) {
          for (let i = 0; i < m; i++) {
            const w = wl[i];
            let sx = 0;
            let sy = 0;
            let sz = 0;
            let c = 0;
            for (let k = adjS[w]; k < adjS[w + 1]; k++) {
              const j = loc[adj[k]];
              if (j < 0) continue;
              sx += q[3 * j];
              sy += q[3 * j + 1];
              sz += q[3 * j + 2];
              c++;
            }
            const f = c ? 0.7 * rw[i] : 0;
            tmp[3 * i] = q[3 * i] + f * (sx / (c || 1) - q[3 * i]);
            tmp[3 * i + 1] = q[3 * i + 1] + f * (sy / (c || 1) - q[3 * i + 1]);
            tmp[3 * i + 2] = q[3 * i + 2] + f * (sz / (c || 1) - q[3 * i + 2]);
          }
          q.set(tmp);
        }
        for (let i = 0; i < m; i++) if (rw[i] > 0) o.relax.fn(wl[i], q, 3 * i);
      }
    }
    snap();
    const mo = o.minOff ?? 0.003;
    for (let i = 0; i < m; i++) {
      const w = wl[i];
      if (o.relax && o.relax.w(w) > 0.05) continue;
      const d = (q[3 * i] - wp[3 * w]) * wn[3 * w] + (q[3 * i + 1] - wp[3 * w + 1]) * wn[3 * w + 1] + (q[3 * i + 2] - wp[3 * w + 2]) * wn[3 * w + 2];
      if (d < mo) {
        q[3 * i] += wn[3 * w] * (mo - d);
        q[3 * i + 1] += wn[3 * w + 1] * (mo - d);
        q[3 * i + 2] += wn[3 * w + 2] * (mo - d);
      }
    }
  }
  // Normals of the shell itself.
  const nq = new Float32Array(3 * m);
  for (let t = 0; t < tris.length; t += 3) {
    const a = loc[wid[tris[t]]];
    const b = loc[wid[tris[t + 1]]];
    const c = loc[wid[tris[t + 2]]];
    const ux = q[3 * b] - q[3 * a];
    const uy = q[3 * b + 1] - q[3 * a + 1];
    const uz = q[3 * b + 2] - q[3 * a + 2];
    const vx = q[3 * c] - q[3 * a];
    const vy = q[3 * c + 1] - q[3 * a + 1];
    const vz = q[3 * c + 2] - q[3 * a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      nq[3 * i] += nx;
      nq[3 * i + 1] += ny;
      nq[3 * i + 2] += nz;
    }
  }
  for (let i = 0; i < m; i++) {
    const l = Math.hypot(nq[3 * i], nq[3 * i + 1], nq[3 * i + 2]) || 1;
    nq[3 * i] /= l;
    nq[3 * i + 1] /= l;
    nq[3 * i + 2] /= l;
  }
  // GPU vertices: the body's own (with their UVs), plus four per hem edge for the folded hem.
  const out = new Map();
  const vlist = [];
  for (const v of tris)
    if (!out.has(v)) {
      out.set(v, vlist.length);
      vlist.push(v);
    }
  const wall = o.wall ?? 0.003;
  const nwall = wall > 0 ? bEdges.length / 2 : 0;
  const ch = makeChunk(vlist.length + 4 * nwall, tris.length + 6 * nwall, o.mat ?? MAT.cloth);
  const garOf = typeof o.gar === 'function' ? o.gar : () => o.gar;
  const put = (k, v, px, py, pz, nx, ny, nz, e) => {
    const w = wid[v];
    ch.pos[3 * k] = px;
    ch.pos[3 * k + 1] = py;
    ch.pos[3 * k + 2] = pz;
    ch.nrm[3 * k] = nx;
    ch.nrm[3 * k + 1] = ny;
    ch.nrm[3 * k + 2] = nz;
    ch.uv[2 * k] = body.U[2 * v];
    ch.uv[2 * k + 1] = body.U[2 * v + 1];
    for (let j = 0; j < 4; j++) {
      ch.si[4 * k + j] = body.SI[4 * v + j];
      ch.sw[4 * k + j] = body.SW[4 * v + j];
    }
    // Firm parts (a waistband, a belt) follow the pelvis instead of the skin under them.
    const ft = o.firm ? o.firm(w) : 0;
    if (ft > 0) firmSkin(ch, k, ft);
    const c = o.color(w, py);
    ch.col[3 * k] = c[0];
    ch.col[3 * k + 1] = c[1];
    ch.col[3 * k + 2] = c[2];
    const g = garOf(w, py);
    ch.gar.set(g, 4 * k);
    const p = o.pat(w);
    ch.pat[4 * k] = p[0];
    ch.pat[4 * k + 1] = p[1];
    ch.pat[4 * k + 2] = p[2] || 0;
    ch.pat[4 * k + 3] = p[3] || 0;
    ch.edge[k] = e;
  };
  for (let k = 0; k < vlist.length; k++) {
    const v = vlist[k];
    const i = loc[wid[v]];
    put(k, v, q[3 * i], q[3 * i + 1], q[3 * i + 2], nq[3 * i], nq[3 * i + 1], nq[3 * i + 2], o.edgeOf ? o.edgeOf(wid[v], dist[i]) : dist[i]);
  }
  for (let t = 0; t < tris.length; t++) ch.idx[t] = out.get(tris[t]);
  ch.ni = tris.length;
  // Folded hems: a strip from each hem edge inwards, facing out of the garment.
  let k = vlist.length;
  for (let e = 0; e < nwall; e++) {
    const a = bEdges[2 * e];
    const b = bEdges[2 * e + 1];
    const ia = loc[wid[a]];
    const ib = loc[wid[b]];
    const ex = q[3 * ib] - q[3 * ia];
    const ey = q[3 * ib + 1] - q[3 * ia + 1];
    const ez = q[3 * ib + 2] - q[3 * ia + 2];
    const mx = nq[3 * ia] + nq[3 * ib];
    const my = nq[3 * ia + 1] + nq[3 * ib + 1];
    const mz = nq[3 * ia + 2] + nq[3 * ib + 2];
    const ow = norm3([ey * mz - ez * my, ez * mx - ex * mz, ex * my - ey * mx]);
    const k0 = k;
    for (const [v, i, inward] of [
      [a, ia, 0],
      [b, ib, 0],
      [b, ib, 1],
      [a, ia, 1],
    ]) {
      const s = inward ? wall : 0;
      put(k++, v, q[3 * i] - nq[3 * i] * s, q[3 * i + 1] - nq[3 * i + 1] * s, q[3 * i + 2] - nq[3 * i + 2] * s, ow[0], ow[1], ow[2], 0);
    }
    // Wind the quad to face out of the garment.
    const P = ch.pos;
    const ux = P[3 * (k0 + 1)] - P[3 * k0];
    const uy = P[3 * (k0 + 1) + 1] - P[3 * k0 + 1];
    const uz = P[3 * (k0 + 1) + 2] - P[3 * k0 + 2];
    const vx = P[3 * (k0 + 3)] - P[3 * k0];
    const vy = P[3 * (k0 + 3) + 1] - P[3 * k0 + 1];
    const vz = P[3 * (k0 + 3) + 2] - P[3 * k0 + 2];
    const fx = uy * vz - uz * vy;
    const fy = uz * vx - ux * vz;
    const fz = ux * vy - uy * vx;
    const quad = fx * ow[0] + fy * ow[1] + fz * ow[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const j of quad) ch.idx[ch.ni++] = k0 + j;
  }
  SINK?.(ch);
  if (o.cover) {
    const hd = o.hide ?? 0.012;
    for (let i = 0; i < m; i++) if (dist[i] > hd) o.cover[wl[i]] = 1;
  }
  return { chunk: ch, wl, loc, q, nq, isB, dist };
}

// ------------------------------------------------------------------ garments
const BOTTOMS = {
  jeans: { off: 0.0055, rough: 0.88, fold: 1.0, shade: 1.0, pat: 4, seam: 1, tube: 0.06 },
  chinos: { off: 0.0065, rough: 0.8, fold: 0.85, shade: 0.55, pat: 0, seam: 1, tube: 0.062 },
  pants: { off: 0.0075, rough: 0.58, fold: 0.5, shade: 0.35, pat: 0, seam: 0, tube: 0.064 },
  shorts: { off: 0.009, rough: 0.85, fold: 0.8, shade: 0.5, pat: 0, seam: 1, tube: 0 },
};
const WAIST = 0.993;

function trousers(C) {
  const { body, rg, look } = C;
  const F = BOTTOMS[look.bottom];
  if (!F) return;
  const { wp, nw, J } = body;
  const short = look.bottom === 'shorts';
  const knee = J[B.lowerLegL][1];
  const hem = short ? knee + 0.075 : 0.068;
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    const x = wp[3 * v];
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    if (y >= WAIST || rg.arm(v) > 0.3 || rg.foot(v) > 0.5) continue;
    let h = hem;
    // The hem breaks lower at the back, over the heel.
    if (!short) h -= 0.02 * clamp((J[x > 0 ? B.footL : B.footR][2] - 0.01 - z) / 0.05, 0, 1);
    if (y > h) inc[v] = 1;
  }
  const col = rgb(look.bottomColor);
  const fl = flags(F.seam);
  shellPiece(body, inc, {
    firm: (v) => {
      const t = sstep(0.885, 0.95, wp[3 * v + 1]);
      // The skin under the waistband moves with it (no skin poking through when the legs swing).
      C.firm[v] = Math.max(C.firm[v], t);
      return t;
    },
    off: (v, x, y, z) =>
      F.off +
      // Room over the seat.
      0.003 * sstep(-0.04, -0.09, z) * sstep(0.76, 0.86, y) * sstep(0.99, 0.92, y) +
      // Shorts flare at the hem.
      (short ? 0.02 * sstep(hem + 0.16, hem, y) * (rg.leg(v) > 0.5 ? 1 : 0) + 0.008 * sstep(0.03, 0.06, Math.abs(x) - 0.05) * sstep(hem + 0.03, hem + 0.07, y) * sstep(hem + 0.2, hem + 0.15, y) : 0),
    // Long legs fall straight from the knee instead of clinging to the shin.
    morph: short
      ? null
      : (v, q, k) => {
          const y = wp[3 * v + 1];
          if (y > knee + 0.04) return;
          const L = wp[3 * v] > 0;
          const K = J[L ? B.lowerLegL : B.lowerLegR];
          const A = J[L ? B.footL : B.footR];
          const t0 = clamp((K[1] - y) / (K[1] - A[1]), 0, 1);
          const cx = lerp(K[0], A[0], t0);
          const cz = lerp(K[2], A[2], t0) - 0.012;
          const dx = q[k] - cx;
          const dz = q[k + 2] - cz;
          const r = Math.hypot(dx, dz) || 1e-6;
          const t = sstep(knee + 0.03, knee - 0.2, y);
          if (r < F.tube) {
            const rn = lerp(r, F.tube, t);
            q[k] = cx + (dx / r) * rn;
            q[k + 2] = cz + (dz / r) * rn;
          }
        },
    smooth: 6,
    smoothW: (v) => {
      const x = wp[3 * v];
      const y = wp[3 * v + 1];
      return 0.2 + 0.7 * sstep(0.07, 0.02, Math.abs(x)) * sstep(0.74, 0.82, y) * sstep(0.95, 0.9, y);
    },
    minOff: F.off * 0.6,
    edgeOf: (v, d) => {
      const y = wp[3 * v + 1];
      if (rg.leg(v) > 0.5 && y < hem + 0.06) return Math.max(0, y - hem);
      if (y > WAIST - 0.06) return Math.min(d, WAIST - y);
      return d;
    },
    hem: (v, y) => {
      if (y > WAIST - 0.02) return WAIST;
      if (rg.leg(v) < 0.5) return null;
      if (short) return hem;
      const z = wp[3 * v + 2];
      return hem - 0.02 * clamp((J[wp[3 * v] > 0 ? B.footL : B.footR][2] - 0.01 - z) / 0.05, 0, 1);
    },
    color: () => col,
    gar: [F.rough, 0, F.fold, F.shade],
    pat: (v) => {
      const p = patUV(body, rg, v);
      return [p[0], p[1], F.pat, fl];
    },
    wall: 0.0028,
    cover: C.cover,
  });
}

function belt(C) {
  const { body, rg, look } = C;
  if (!look.belt || !BOTTOMS[look.bottom]) return;
  const { wp, nw } = body;
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    const y = wp[3 * v + 1];
    if (y > 0.958 && y < 0.991 && rg.arm(v) < 0.3) inc[v] = 1;
  }
  const col = rgb(look.belt);
  shellPiece(body, inc, {
    firm: () => 1,
    off: () => 0.0115,
    smooth: 3,
    minOff: 0.0095,
    color: () => col,
    gar: [0.46, 0, 0.25, 0],
    pat: (v) => {
      const p = patUV(body, rg, v);
      return [p[0], p[1], 0, flags(3)];
    },
    wall: 0.0035,
  });
  // Buckle: a brushed metal frame with a prong, at the front.
  let zf = 0;
  for (let v = 0; v < nw; v++) {
    const x = wp[3 * v];
    const y = wp[3 * v + 1];
    if (Math.abs(x) < 0.012 && Math.abs(y - 0.975) < 0.01) zf = Math.max(zf, wp[3 * v + 2]);
  }
  const c = [0, 0.975, zf + 0.0175];
  const skin = rigid(B.hips);
  const mb = new MeshBuilder();
  const metal = rgb(look.buckle || '#c2c7cc');
  const g = [0.32, 1, 0, 0];
  const hw = 0.026;
  const hh = 0.02;
  const r = 0.006;
  const path = [];
  for (let k = 0; k < 4; k++) {
    const cx = k === 0 || k === 3 ? hw - r : -hw + r;
    const cy = k < 2 ? hh - r : -hh + r;
    for (let j = 0; j <= 4; j++) {
      const a = (k * Math.PI) / 2 + (j / 4) * (Math.PI / 2);
      path.push([c[0] + cx + Math.cos(a) * r, c[1] + cy + Math.sin(a) * r, c[2]]);
    }
  }
  loft(mb, path, true, rectProfile(0.0025, 0.0035), metal, g, () => skin, () => [0, 0, 1]);
  loft(mb, [[c[0] - hw + 0.004, c[1], c[2] + 0.002], [c[0] + 0.004, c[1], c[2] + 0.0035]], false, circle(0.0016, 5), metal, g, () => skin);
  C.add(mb.chunk());
}

const SHOES = {
  boots: { top: 0.185, off: 0.0085, sole: 0.024, soleCol: '#1e1712', rough: 0.5, fold: 0.6, welt: 0.005, laces: true },
  sneakers: { top: 0.105, off: 0.009, sole: 0.03, soleCol: null, rough: 0.72, fold: 0.45, welt: 0.006, laces: true },
  dress: { top: 0.082, off: 0.0055, sole: 0.015, soleCol: '#141210', rough: 0.2, fold: 0.25, welt: 0.003, laces: false },
};

/**
 * The forefoot's cross-sections (per side, 1 cm slices along z): centre, half width, top and the
 * toes' reach, so a shoe can wrap the toes in one rounded toe box instead of following each toe.
 */
function forefoot(body, rg, side) {
  const { wp, nw } = body;
  const z0 = 0.04;
  const n = 20;
  const lo = new Float32Array(n).fill(9);
  const hi = new Float32Array(n).fill(-9);
  const top = new Float32Array(n);
  let tip = 0;
  for (let v = 0; v < nw; v++) {
    const x = wp[3 * v];
    if (Math.sign(x) !== side || rg.foot(v) < 0.3) continue;
    const z = wp[3 * v + 2];
    tip = Math.max(tip, z);
    const k = Math.floor((z - z0) / 0.01);
    if (k < 0 || k >= n) continue;
    lo[k] = Math.min(lo[k], x);
    hi[k] = Math.max(hi[k], x);
    top[k] = Math.max(top[k], wp[3 * v + 1]);
  }
  // Fill gaps and smooth; the toe box is no narrower than the ball of the foot until the tip.
  for (let k = 1; k < n; k++)
    if (lo[k] > 8) {
      lo[k] = lo[k - 1];
      hi[k] = hi[k - 1];
      top[k] = top[k - 1];
    }
  const at = (z) => {
    const f = clamp((z - z0) / 0.01 - 0.5, 0, n - 1.001);
    const k = Math.floor(f);
    const u = f - k;
    const L = (a) => lerp(a[k], a[k + 1], u);
    return { xc: (L(lo) + L(hi)) / 2, hw: (L(hi) - L(lo)) / 2, top: L(top) };
  };
  return { at, tip };
}

function shoes(C) {
  const { body, rg, look } = C;
  if (look.shoes === 'sandals') return sandals(C);
  const S = SHOES[look.shoes];
  if (!S) return;
  const { wp, wn, nw, J } = body;
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    const y = wp[3 * v + 1];
    if (y < S.top && rg.arm(v) < 0.3 && (rg.foot(v) > 0.05 || rg.toe(v) > 0.05 || rg.leg(v) > 0.5)) inc[v] = 1;
  }
  // A closed shoe hides the whole foot, whatever the shell's distance from its opening says
  // (coarser levels of detail have few vertices between the toes and the ankle).
  for (let v = 0; v < nw; v++) if (wp[3 * v + 1] < S.top - 0.03 && rg.foot(v) + rg.toe(v) > 0.3) C.cover[v] = 1;
  const FF = { 1: forefoot(body, rg, 1), '-1': forefoot(body, rg, -1) };
  const dress = look.shoes === 'dress';
  const upper = rgb(look.shoeColor);
  const lum = upper[0] * 0.3 + upper[1] * 0.6 + upper[2] * 0.1;
  const soleCol = S.soleCol ? rgb(S.soleCol) : rgb(lum > 0.5 ? '#d9d8d2' : '#efeee9');
  // Toe box: a last shape around the forefoot (a super-ellipse in section, flat under the
  // sole, rounding off to the tip), so the shoe covers the toes in one smooth cap.
  const toeT = (v) => sstep(0.075, 0.12, wp[3 * v + 2]) * clamp(rg.foot(v) * 1.5, 0, 1);
  const toeBox = (v, q, k) => {
    const t = toeT(v);
    if (t <= 0) return;
    const ff = FF[wp[3 * v] > 0 ? 1 : -1];
    const z = wp[3 * v + 2];
    const ball = ff.at(0.13);
    const c = ff.at(Math.min(z, 0.13));
    const hw = Math.max(c.hw, ball.hw * 0.92) + S.off + 0.002;
    const tp = Math.max(c.top, 0.05) + S.off;
    const bot = -0.002;
    const yc = (tp + bot) / 2;
    const hh = (tp - bot) / 2;
    const Rz = dress ? 0.11 : 0.085;
    const zc = ff.tip + S.off + (dress ? 0.016 : 0.004) - Rz;
    const dx = q[k] - c.xc;
    const dy = q[k + 1] - yc;
    const dz = Math.max(0, q[k + 2] - zc);
    const ey = dy < 0 ? 7 : 2.4;
    const rho = (Math.abs(dx / hw) ** 2.4 + Math.abs(dy / hh) ** ey + (dz / Rz) ** 2.4) ** (1 / 2.4);
    if (rho > 1e-4) {
      q[k] = lerp(q[k], c.xc + dx / rho, t);
      q[k + 1] = lerp(q[k + 1], yc + dy / rho, t);
      if (dz > 0) q[k + 2] = lerp(q[k + 2], zc + dz / rho, t);
    }
  };
  shellPiece(body, inc, {
    off: (v, x, y) => S.off + (look.shoes === 'boots' ? 0.006 * sstep(0.09, 0.17, y) : 0),
    morph: (v, q, k) => {
      const x = wp[3 * v];
      const y = wp[3 * v + 1];
      const z = wp[3 * v + 2];
      const nx = wn[3 * v];
      const ny = wn[3 * v + 1];
      const nz = wn[3 * v + 2];
      const side = x > 0 ? 1 : -1;
      const ff = FF[side];
      toeBox(v, q, k);
      // Welt: the sole sticks out a little around the foot; flat underneath.
      if (y < S.sole + 0.004) {
        const h = Math.hypot(nx, nz) || 1;
        const tw = sstep(S.sole + 0.004, S.sole - 0.004, y);
        q[k] += (nx / h) * S.welt * tw;
        q[k + 2] += (nz / h) * S.welt * tw;
      }
      if (ny < -0.55) q[k + 1] = Math.min(q[k + 1], -0.002);
    },
    smooth: 6,
    smoothW: () => 0.35,
    relax: { rounds: 5, iters: 6, w: (v) => clamp(toeT(v) * 1.2, 0, 1), fn: toeBox },
    minOff: 0.004,
    color: (v, y) => (y < S.sole - 0.003 ? soleCol : upper),
    gar: (v, y) => (y < S.sole - 0.003 ? [0.9, 0, 0.1, 0] : [S.rough, 0, S.fold, 0]),
    pat: (v) => {
      const x = wp[3 * v];
      const y = wp[3 * v + 1];
      const z = wp[3 * v + 2];
      const L = x > 0;
      const F = J[L ? B.footL : B.footR];
      const T = J[L ? B.toeL : B.toeR];
      // Laces down the instep.
      const lace = S.laces && wn[3 * v + 1] > 0.3 && z > F[2] + 0.02 && z < T[2] - 0.045 && y > S.sole + 0.012 && y < S.top - 0.012;
      return [x - lerp(F[0], T[0], clamp((z - F[2]) / (T[2] - F[2]), 0, 1)) + 0.006 * (L ? 1 : -1), z + y * 0.6, lace ? 5 : 0, 0];
    },
    wall: 0.003,
    cover: C.cover,
    hide: 0.008,
  });
}

function sandals(C) {
  const { body, rg, look } = C;
  const { wp, wn, nw, J } = body;
  const col = rgb(look.shoeColor);
  const sole = new Uint8Array(nw);
  const strap = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    if (rg.foot(v) < 0.3 && rg.leg(v) < 0.5) continue;
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    const T = J[wp[3 * v] > 0 ? B.toeL : B.toeR];
    if (rg.foot(v) > 0.3 && wn[3 * v + 1] < -0.3) sole[v] = 1;
    const fore = rg.foot(v) + rg.toe(v) > 0.4 && wn[3 * v + 1] > 0.15 && z > T[2] - 0.045 && z < T[2] - 0.018;
    const ankle = y > 0.068 && y < 0.092;
    if (fore || ankle) strap[v] = 1;
  }
  shellPiece(body, sole, {
    off: () => 0.011,
    morph: (v, q, k) => {
      q[k + 1] = Math.min(q[k + 1], -0.002);
    },
    color: () => scale3(col, 0.7),
    gar: [0.85, 0, 0.2, 0],
    pat: () => [0, 0, 0, 0],
    wall: 0.012,
  });
  shellPiece(body, strap, {
    off: () => 0.0035,
    color: () => col,
    gar: [0.55, 0, 0.3, 0],
    pat: (v) => [wp[3 * v], wp[3 * v + 1], 0, flags(3)],
    wall: 0.0028,
  });
}

// Tops: hem height, sleeve kind, neckline, ease (torso at the chest -> hem; sleeves), fabric.
const TOPS = {
  tee: { hem: 0.935, sleeve: 'short', neck: 'crew', ease: [0.0065, 0.02], sl: [0.012, 0.02], rough: 0.9, fold: 0.8, pat: 0, seam: 2 },
  tank: { hem: 0.94, sleeve: 'none', neck: 'scoop', ease: [0.005, 0.016], sl: [0, 0], rough: 0.9, fold: 0.6, pat: 3, seam: 2 },
  polo: { hem: 0.93, sleeve: 'short', neck: 'polo', ease: [0.007, 0.02], sl: [0.01, 0.014], rough: 0.85, fold: 0.7, pat: 3, seam: 2, placket: 1, collar: 'polo' },
  hawaiian: { hem: 0.93, sleeve: 'short', neck: 'open', ease: [0.009, 0.024], sl: [0.014, 0.026], rough: 0.72, fold: 0.8, pat: 2, seam: 2, placket: 2, collar: 'camp' },
  flannel: { hem: 0.92, sleeve: 'long', neck: 'shirt', ease: [0.009, 0.022], sl: [0.012, 0.009], rough: 0.92, fold: 1.0, pat: 1, seam: 2, placket: 2, collar: 'shirt' },
  hoodie: { hem: 0.925, sleeve: 'long', neck: 'high', ease: [0.015, 0.024], sl: [0.017, 0.01], rough: 0.95, fold: 1.1, pat: 3, seam: 2, rib: 1, hood: true },
  shirt: { hem: 0.925, sleeve: 'long', neck: 'shirt', ease: [0.007, 0.018], sl: [0.011, 0.008], rough: 0.7, fold: 0.85, pat: 0, seam: 2, placket: 2, collar: 'shirt' },
};
// Jackets by colour (the shop sells them by colour); a suit is a jacket over a white shirt and tie.
const JACKETS = {
  '#1d1d1f': { kind: 'leather', hem: 0.935, rough: 0.36, fold: 1.25, pat: 0, seam: 2, placket: 3, collar: 'band' },
  '#5a3a22': { kind: 'suede', hem: 0.925, rough: 1.0, fold: 0.7, pat: 3, seam: 2, placket: 3, collar: 'shirtBig' },
  '#2b4c7e': { kind: 'denim', hem: 0.95, rough: 0.9, fold: 1.0, pat: 4, seam: 1, placket: 2, collar: 'shirtBig' },
  '#4b5320': { kind: 'bomber', hem: 0.95, rough: 0.55, fold: 1.15, pat: 0, seam: 2, placket: 3, rib: 1, collar: 'rib' },
  suit: { kind: 'suit', hem: 0.9, rough: 0.55, fold: 0.5, pat: 0, seam: 0, placket: 0, lapel: 1, collar: 'suit' },
};

/** Torso / sleeve membership for a top. Returns 0 (out), 1 (torso) or 2 (sleeve). */
function topRegion(body, rg, v, T) {
  const { wp, J } = body;
  const x = wp[3 * v];
  const y = wp[3 * v + 1];
  const z = wp[3 * v + 2];
  if (y < T.hem || rg.head(v) > 0.05) return 0;
  const nz = J[B.neck][2];
  const arm = rg.arm(v);
  if (arm >= 0.5) {
    if (T.sleeve === 'none') return 0;
    if (rg.hand(v) > 0.4) return 0;
    const sh = J[B.upperArmL][1];
    const len = T.sleeve === 'short' ? (T.shortLen ?? 0.165) : sh - J[B.handL][1] - 0.012;
    return sh - y < len ? 2 : 0;
  }
  // Neckline.
  const neck = rg.neck(v) + rg.head(v);
  const front = z > nz + 0.02;
  if (T.neck === 'high') {
    if (neck > 0.42) return 0;
  } else if (neck > 0.16 || (front && y > 1.447 && Math.abs(x) < 0.065)) return 0;
  if (T.neck === 'scoop') {
    const ax = Math.abs(x);
    if (arm > 0.07) return 0;
    if (ax > 0.118 && y > 1.29) return 0;
    if (ax < 0.062 && y > (front ? 1.355 : 1.43)) return 0;
  }
  // V openings at the front.
  const vy = { polo: 1.395, open: 1.33, shirt: 1.405, suitShirt: 1.405 }[T.neck];
  if (vy && front && y > vy && Math.abs(x) < (y - vy) * (T.neck === 'open' ? 0.75 : 0.42) + 0.004) return 0;
  return 1;
}

function topEase(body, rg, v, T, E, SL) {
  const { wp, J } = body;
  const y = wp[3 * v + 1];
  if (rg.arm(v) >= 0.5) {
    const sh = J[B.upperArmL][1];
    const t = clamp((sh - y) / (T.sleeve === 'short' ? 0.165 : sh - J[B.handL][1]), 0, 1);
    return lerp(SL[0], SL[1], t);
  }
  return lerp(E[0], E[1], sstep(1.2, T.hem + 0.01, y));
}

function topShell(C, T, opts) {
  const { body, rg } = C;
  const { wp, nw } = body;
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    const r = topRegion(body, rg, v, T);
    if (r && (!opts.filter || opts.filter(v, r))) inc[v] = 1;
  }
  const E = opts.ease || T.ease;
  const SL = opts.sl || T.sl;
  const col = opts.color;
  const fl = flags(T.seam, T.placket || 0, T.rib || 0, T.lapel || 0);
  // Half-width of the front opening at height y (null where it is closed).
  const vy = { polo: 1.395, open: 1.33, shirt: 1.405, suitShirt: 1.405 }[T.neck];
  const edgeX = opts.edgeX || (vy ? (y) => (y > vy ? (y - vy) * (T.neck === 'open' ? 0.75 : 0.42) + 0.004 : null) : null);
  const nzj = body.J[B.neck][2];
  return shellPiece(body, inc, {
    snap: edgeX
      ? (v, q, k) => {
          const x = wp[3 * v];
          const y = wp[3 * v + 1];
          if (wp[3 * v + 2] < nzj + 0.02 || rg.arm(v) > 0.2 || rg.neck(v) + rg.head(v) > 0.1) return;
          const e = edgeX(y);
          if (e === null || Math.abs(x) > e + 0.03) return;
          const sx = x === 0 ? 1 : Math.sign(x);
          q[k] = sx * e;
        }
      : null,
    off: (v, x, y, z, d) => topEase(body, rg, v, T, E, SL) + (T.lapel && z > 0.02 && y > 1.16 && d < 0.05 ? 0.004 : 0),
    smooth: 8,
    smoothW: (v) => {
      const y = wp[3 * v + 1];
      const a = rg.arm(v);
      // Bridge the abdomen under the chest and the armpits; keep the shoulders crisp.
      return 0.22 + 0.55 * sstep(1.27, 1.12, y) + 0.45 * (a > 0.15 && a < 0.85 && y < 1.36 ? 1 : 0);
    },
    minOff: Math.min(E[0], SL[0] || E[0]) * 0.7,
    edgeOf: (v, d) => {
      const y = wp[3 * v + 1];
      if (y < T.hem + 0.05 && rg.arm(v) < 0.3) return Math.min(d, y - T.hem);
      return d;
    },
    hem: (v, y) => {
      if (y < T.hem + 0.03 && rg.arm(v) < 0.3) return T.hem;
      if (rg.arm(v) > 0.7 && T.sleeve === 'short') return body.J[B.upperArmL][1] - (T.shortLen ?? 0.165);
      if (rg.arm(v) > 0.7 && T.sleeve === 'long' && y < body.J[B.handL][1] + 0.05) return body.J[B.handL][1] + 0.012;
      return null;
    },
    color: opts.colorFn || (() => col),
    gar: [T.rough, 0, T.fold, 0.55],
    pat: (v) => {
      const p = patUV(body, rg, v);
      return [p[0], p[1], T.pat, fl];
    },
    wall: opts.wall ?? 0.0028,
    cover: C.cover,
    hide: 0.012,
  });
}

/** Folded collar from the neckline of a top shell. kind: polo, shirt, shirtBig, camp, band, rib, suit. */
function collar(C, piece, kind, col, gar, patId = 0) {
  if (!piece || !kind) return;
  const { body } = C;
  const { wp, J } = body;
  const nz = J[B.neck][2];
  const pts = [];
  for (let i = 0; i < piece.wl.length; i++) {
    if (!piece.isB[i]) continue;
    const w = piece.wl[i];
    const x = wp[3 * w];
    const y = wp[3 * w + 1];
    const z = wp[3 * w + 2];
    if (y < 1.385 || Math.hypot(x, z - nz) > 0.14) continue;
    pts.push({ w, a: Math.atan2(x, z - nz), q: [piece.q[3 * i], piece.q[3 * i + 1], piece.q[3 * i + 2]] });
  }
  if (pts.length < 8) return;
  const open = { polo: 0.2, shirt: 0.24, shirtBig: 0.36, camp: 0.5, band: 0.42, rib: 0.4, suit: 1.25 }[kind] ?? 0.2;
  const P = {
    polo: { h: 0.024, flap: 0.034, out: 0.012, point: 0.008 },
    shirt: { h: 0.03, flap: 0.042, out: 0.013, point: 0.026 },
    shirtBig: { h: 0.032, flap: 0.055, out: 0.02, point: 0.03 },
    camp: { h: 0.012, flap: 0.05, out: 0.03, point: 0.03 },
    band: { h: 0.034, flap: 0, out: 0, point: 0 },
    rib: { h: 0.036, flap: 0, out: 0, point: 0 },
    suit: { h: 0.026, flap: 0.04, out: 0.016, point: 0 },
  }[kind];
  // Smoothed neckline samples by angle around the neck.
  const K = 44;
  const samples = [];
  for (let k = 0; k <= K; k++) {
    const a = -Math.PI + (k / K) * 2 * Math.PI;
    if (Math.abs(a) < open) {
      samples.push(null);
      continue;
    }
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let c = 0;
    let best = null;
    let bd = 9;
    for (const p of pts) {
      let da = Math.abs(p.a - a);
      if (da > Math.PI) da = 2 * Math.PI - da;
      if (da < 0.16) {
        sx += p.q[0];
        sy += p.q[1];
        sz += p.q[2];
        c++;
      }
      if (da < bd) {
        bd = da;
        best = p;
      }
    }
    samples.push(c ? { p: [sx / c, sy / c, sz / c], a, w: best.w } : null);
  }
  // Runs of consecutive samples (the collar may be split by the front opening).
  const runs = [];
  let cur = [];
  for (const s of samples) {
    if (s) cur.push(s);
    else if (cur.length) {
      runs.push(cur);
      cur = [];
    }
  }
  if (cur.length) runs.push(cur);
  // Join the run that wraps around the back (it is split at a = +-pi).
  if (runs.length > 1 && samples[0] && samples[K]) {
    const last = runs.pop();
    runs[0] = last.concat(runs[0].slice(1));
  }
  const mb = new MeshBuilder();
  for (const run of runs) {
    if (run.length < 2) continue;
    const n = run.length - 1;
    const skinAt = (s) => skinOf(body, run[Math.round(s * n)].w);
    const at = (s) => {
      const f = s * n;
      const i = Math.min(n - 1, Math.floor(f));
      const t = f - i;
      const p0 = run[i].p;
      const p1 = run[i + 1].p;
      return [lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t), lerp(p0[2], p1[2], t)];
    };
    const dirAt = (s) => {
      const a = run[Math.round(s * n)].a;
      return [Math.sin(a), 0, Math.cos(a)];
    };
    // Front ends (near the opening) get the collar points.
    const tip = (s) => {
      const a = Math.abs(run[Math.round(s * n)].a);
      return sstep(open + 0.5, open, a);
    };
    // Stand: up from the neckline, leaning in to hug the neck.
    sheet(
      mb,
      n,
      2,
      (s, t) => {
        const b = at(s);
        const r = dirAt(s);
        return [b[0] - r[0] * 0.004 * t, b[1] + P.h * t, b[2] - r[2] * 0.004 * t];
      },
      0.0025,
      () => col,
      gar,
      skinAt,
      null,
    );
    if (P.flap > 0) {
      // Fall: folds over the top of the stand and lies down over the shoulders.
      sheet(
        mb,
        n,
        3,
        (s, t) => {
          const b = at(s);
          const r = dirAt(s);
          const fl = P.flap + P.point * tip(s);
          const top = [b[0] - r[0] * 0.002, b[1] + P.h + 0.003, b[2] - r[2] * 0.002];
          const end = [b[0] + r[0] * (P.out + 0.012 * tip(s)), b[1] + P.h - fl, b[2] + r[2] * (P.out + 0.012 * tip(s))];
          const bulge = Math.sin(t * Math.PI) * 0.006;
          return [lerp(top[0], end[0], t) + r[0] * bulge, lerp(top[1], end[1], t), lerp(top[2], end[2], t) + r[2] * bulge];
        },
        0.0025,
        () => col,
        gar,
        skinAt,
        null,
      );
    }
  }
  const ch = mb.chunk();
  if (ch) {
    for (let k = 0; k < ch.n; k++) ch.pat[4 * k + 2] = patId;
    C.add(ch);
  }
}

function hood(C, col, T) {
  const { body, rg } = C;
  const { wp, nw, J } = body;
  const nz = J[B.neck][2];
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    const x = wp[3 * v];
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    if (y > 1.37 && y < 1.53 && z < nz - 0.005 && Math.abs(x) < 0.15 && rg.arm(v) < 0.2 && rg.head(v) < 0.2) inc[v] = 1;
  }
  shellPiece(body, inc, {
    off: (v, x, y) => 0.024 + 0.03 * Math.exp(-((x / 0.085) ** 2)) * sstep(1.37, 1.45, y),
    morph: (v, q, k) => {
      const y = wp[3 * v + 1];
      q[k + 2] -= 0.012 * sstep(1.4, 1.5, y);
    },
    smooth: 10,
    minOff: 0.02,
    color: () => col,
    gar: [T.rough, 0, 1.0, 0.4],
    pat: (v) => {
      const p = patUV(body, rg, v);
      return [p[0], p[1], 3, flags(2)];
    },
    wall: 0.006,
  });
  // Kangaroo pocket.
  const pk = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) {
    const x = wp[3 * v];
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    if (z > 0.03 && Math.abs(x) < 0.115 - (y - 0.95) * 0.25 && y > 0.952 && y < 1.085 && rg.arm(v) < 0.2) pk[v] = 1;
  }
  shellPiece(body, pk, {
    off: (v, x, y) => topEase(body, rg, v, T, T.ease, T.sl) + 0.005,
    smooth: 8,
    smoothW: () => 0.9,
    minOff: 0.02,
    color: () => col,
    gar: [T.rough, 0, 0.6, 0.3],
    pat: (v) => {
      const p = patUV(body, rg, v);
      return [p[0], p[1], 3, flags(3)];
    },
    wall: 0.004,
  });
}

/** Tie down the shirt front (suit). */
function tie(C, shirtOff) {
  const { body } = C;
  const { wp, nw } = body;
  const prof = [];
  for (let y = 1.445; y >= 1.1; y -= 0.012) {
    let z = -1;
    let best = -1;
    let zc = -1;
    for (let v = 0; v < nw; v++) {
      if (Math.abs(wp[3 * v + 1] - y) >= 0.008) continue;
      const ax = Math.abs(wp[3 * v]);
      // The shirt bridges the valley between the pectorals: hang the tie over the chest's front.
      if (ax < 0.05 && wp[3 * v + 2] > z) z = wp[3 * v + 2];
      if (ax < 0.016 && wp[3 * v + 2] > zc) {
        zc = wp[3 * v + 2];
        best = v;
      }
    }
    if (best >= 0) prof.push({ y, z: Math.max(zc, z - 0.006), v: best });
  }
  if (prof.length < 4) return;
  // Hanging cloth: smooth, and never tucked in under a convex chest.
  for (let it = 0; it < 3; it++)
    for (let i = 1; i < prof.length - 1; i++) prof[i].z = Math.max(prof[i].z, (prof[i - 1].z + prof[i + 1].z) / 2);
  const mb = new MeshBuilder();
  const col = rgb('#1c2438');
  const g = [0.4, 0, 0, 0];
  const n = prof.length - 1;
  const at = (t) => {
    const f = t * n;
    const i = Math.min(n - 1, Math.floor(f));
    const u = f - i;
    return { y: lerp(prof[i].y, prof[i + 1].y, u), z: lerp(prof[i].z, prof[i + 1].z, u) };
  };
  const width = (t) => (t < 0.08 ? lerp(0.017, 0.011, t / 0.08) : lerp(0.011, 0.036, (t - 0.08) / 0.92));
  sheet(
    mb,
    4,
    24,
    (s, t) => {
      const p = at(t);
      const w = width(t);
      const x = (s * 2 - 1) * w;
      // The blade ends in a point.
      const yTip = t > 0.97 ? -Math.abs(s * 2 - 1) * 0 : 0;
      const pointy = t === 1 ? (1 - Math.abs(s * 2 - 1)) * 0.02 : 0;
      return [x, p.y + yTip - pointy, p.z + shirtOff + 0.004 + 0.004 * (1 - Math.abs(s * 2 - 1))];
    },
    0.003,
    () => col,
    g,
    (s, t) => skinOf(body, prof[Math.round(t * n)].v),
    [0, 0, 1],
  );
  // Knot.
  const k0 = prof[0];
  sheet(
    mb,
    4,
    4,
    (s, t) => {
      const w = lerp(0.02, 0.013, t);
      return [(s * 2 - 1) * w, k0.y - 0.002 - t * 0.022, k0.z + shirtOff + 0.012 - 0.004 * Math.abs(s * 2 - 1)];
    },
    0.008,
    () => col,
    g,
    () => skinOf(body, k0.v),
    [0, 0, 1],
  );
  C.add(mb.chunk());
}

function tops(C) {
  const { look, body } = C;
  const jacket = look.top === 'suit' ? JACKETS.suit : look.jacket ? JACKETS[String(look.jacket).toLowerCase()] || JACKETS['#1d1d1f'] : null;
  const jcol = look.top === 'suit' ? rgb(look.topColor || '#1b1c20') : look.jacket ? rgb(look.jacket) : null;
  const { wp } = body;
  // The shirt or tee (under a jacket only its front shows: skip the sleeves and back).
  const underFilter = jacket ? (v, r) => r === 1 && wp[3 * v + 2] > -0.01 && Math.abs(wp[3 * v]) < 0.17 : null;
  let inner = 0.0065;
  if (look.top === 'suit') {
    const T = { ...TOPS.shirt, neck: 'suitShirt', placket: 2 };
    const p = topShell(C, T, { color: rgb('#eef1f4'), filter: underFilter });
    collar(C, p, 'shirt', rgb('#eef1f4'), [0.7, 0, 0, 0]);
    tie(C, T.ease[0]);
    inner = T.ease[0];
  } else if (look.top && look.top !== 'bare' && TOPS[look.top]) {
    const base = TOPS[look.top];
    const T = { ...base, sleeve: base.sleeve === 'none' ? 'none' : look.sleeves === 'long' ? 'long' : base.sleeve };
    const col = rgb(look.topColor);
    const p = topShell(C, T, { color: col, filter: underFilter });
    if (T.collar) collar(C, p, T.collar, scale3(col, T.collar === 'polo' ? 0.97 : 1), [T.rough, 0, 0, 0], T.collar === 'polo' ? 3 : T.pat);
    if (T.hood && !jacket) hood(C, col, T);
    inner = T.ease[0];
  }
  if (!jacket) return;
  // The jacket: long sleeves, open at the front (zip or buttons), over everything else.
  const J = { hem: jacket.hem, sleeve: 'long', neck: jacket.kind === 'suit' ? 'suit' : 'jacket', rough: jacket.rough, fold: jacket.fold, pat: jacket.pat, seam: jacket.seam, placket: jacket.placket, rib: jacket.rib || 0, lapel: jacket.lapel || 0 };
  const nz = body.J[B.neck][2];
  // Front opening: a straight gap (zip) or the suit's lapel V closing at the button.
  const edgeX = jacket.kind === 'suit' ? (y) => (y > 1.15 ? (y - 1.15) * 0.52 + 0.004 : null) : (y) => 0.032 + (y > 1.38 ? (y - 1.38) * 0.8 : 0);
  const p = topShell(C, J, {
    color: jcol,
    ease: [Math.max(0.018, inner + 0.012), 0.032],
    sl: [0.021, 0.016],
    wall: 0.0045,
    filter: (v, r) => {
      if (r !== 1) return true;
      const x = wp[3 * v];
      const y = wp[3 * v + 1];
      const z = wp[3 * v + 2];
      if (z < nz + 0.02) return true;
      // Open front: a straight gap (zip) or the suit's lapel V closing at the button.
      const e = edgeX(y);
      return e === null || Math.abs(x) > e;
    },
    edgeX,
  });
  collar(C, p, jacket.collar, scale3(jcol, jacket.kind === 'suit' ? 0.92 : 1), [jacket.rough, 0, 0, 0], jacket.collar === 'rib' ? 3 : jacket.pat);
}

// ------------------------------------------------------------------ hats
/** Head cross-section at height y: radius per angle bin around (0, cz). */
function section(body, rg, y, cz, bins = 36, band = 0.008) {
  const { wp, nw } = body;
  const r = new Float32Array(bins);
  for (let v = 0; v < nw; v++) {
    if (rg.head(v) < 0.5 || Math.abs(wp[3 * v + 1] - y) > band) continue;
    const dx = wp[3 * v];
    const dz = wp[3 * v + 2] - cz;
    const a = Math.atan2(dx, dz);
    const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * bins) % bins;
    r[k] = Math.max(r[k], Math.hypot(dx, dz));
  }
  // Fill empty bins and smooth.
  for (let it = 0; it < 3; it++) {
    const t = r.slice();
    for (let k = 0; k < bins; k++) {
      const a = t[(k + bins - 1) % bins];
      const b = t[(k + 1) % bins];
      r[k] = t[k] ? (t[k] * 2 + (a || t[k]) + (b || t[k])) / 4 : (a + b) / 2;
    }
  }
  return (ang) => {
    const f = (((ang + Math.PI) / (2 * Math.PI)) * bins) % bins;
    const k = Math.floor(f);
    const u = f - k;
    return lerp(r[k], r[(k + 1) % bins], u);
  };
}

function hats(C) {
  const { body, rg, look, lm } = C;
  if (!look.hat) return;
  const { wp, nw } = body;
  const hz = (lm.headMin[2] + lm.headMax[2]) / 2 - 0.02;
  const col = rgb(look.hatColor || '#202020');
  const kind = look.hat;
  const cut = { cap: [1.668, 1.71], beanie: [1.632, 1.698], fedora: [1.674, 1.706] }[kind];
  if (!cut) return;
  const zB = lm.headMin[2];
  const zF = lm.headMax[2] - 0.035;
  const yCut = (z) => lerp(cut[0], cut[1], clamp((z - zB) / (zF - zB), 0, 1));
  const inc = new Uint8Array(nw);
  for (let v = 0; v < nw; v++) if (rg.head(v) > 0.6 && wp[3 * v + 1] > yCut(wp[3 * v + 2])) inc[v] = 1;
  const top = lm.top;
  const off = { cap: 0.012, beanie: 0.015, fedora: 0.013 }[kind];
  const piece = shellPiece(body, inc, {
    off: (v, x, y, z, d) => {
      let o = off;
      if (kind === 'cap') o += 0.01 * sstep(top - 0.05, top, y);
      if (kind === 'beanie') o += 0.012 * sstep(top - 0.04, top, y) * sstep(0.06, -0.02, z) + (d < 0.034 ? 0.004 : 0);
      return o;
    },
    morph:
      kind === 'fedora'
        ? (v, q, k) => {
            const y = wp[3 * v + 1];
            const x = wp[3 * v];
            const up = 0.04 * sstep(top - 0.05, top - 0.01, y);
            q[k + 1] += up - 0.012 * Math.exp(-((x / 0.022) ** 2)) * sstep(top - 0.02, top, y);
          }
        : null,
    smooth: 10,
    minOff: off * 0.8,
    color: (v) => (kind === 'fedora' && wp[3 * v + 1] < yCut(wp[3 * v + 2]) + 0.022 ? rgb('#17130f') : col),
    gar: [kind === 'fedora' ? 0.75 : 0.88, 0, 0.25, 0],
    pat: (v) => [Math.atan2(wp[3 * v], wp[3 * v + 2] - hz) * 0.09, wp[3 * v + 1], kind === 'beanie' ? 3 : 0, flags(kind === 'beanie' ? 0 : 3, 0, kind === 'beanie' ? 1 : 0)],
    wall: 0.003,
    cover: C.cover,
    hide: 0.006,
  });
  if (!piece) return;
  const head = rigid(B.head);
  const mb = new MeshBuilder();
  const g = [kind === 'fedora' ? 0.75 : 0.85, 0, 0, 0];
  if (kind === 'cap') {
    // Visor: curved, a little down at the sides.
    const yb = cut[1] - 0.004;
    const R = section(body, rg, yb, hz, 36, 0.01);
    const span = 1.15;
    sheet(
      mb,
      16,
      5,
      (s, t) => {
        const a = (s * 2 - 1) * span;
        const r0 = R(a) + off + 0.002;
        const len = 0.072 * Math.cos(a * 0.85) ** 0.7;
        const r = r0 + len * t;
        const dip = 0.016 * t * t * Math.cos(a) ** 2 + 0.01 * (Math.abs(a) / span) ** 2 * t;
        return [Math.sin(a) * r, yb - dip - 0.006 * t, hz + Math.cos(a) * r];
      },
      0.004,
      () => col,
      g,
      () => head,
      [0, 1, 0],
    );
    // Button on top.
    const tp = [0, top + off + 0.012, (lm.headMin[2] + lm.headMax[2]) / 2 - 0.012];
    sheet(
      mb,
      8,
      3,
      (s, t) => {
        const a = s * Math.PI * 2;
        const r = 0.0065 * Math.cos((t * Math.PI) / 2);
        return [tp[0] + Math.sin(a) * r, tp[1] + 0.004 * Math.sin((t * Math.PI) / 2), tp[2] + Math.cos(a) * r];
      },
      0.001,
      () => col,
      g,
      () => head,
      null,
    );
  }
  if (kind === 'fedora') {
    const yb = cut[1] - 0.008;
    const R = section(body, rg, yb, hz, 36, 0.012);
    sheet(
      mb,
      40,
      4,
      (s, t) => {
        const a = -Math.PI + s * 2 * Math.PI;
        const r0 = R(a) + off + 0.003;
        const w = 0.05 + 0.01 * Math.cos(a) ** 2;
        const r = r0 + w * t;
        // Brim snapped down at the front, curled up at the sides.
        const curl = 0.014 * Math.sin(a) ** 2 * t * t - 0.008 * Math.max(0, Math.cos(a)) * t * t;
        return [Math.sin(a) * r, yb + curl + (yCut(hz + Math.cos(a) * r0) - cut[1]) * 0.6, hz + Math.cos(a) * r];
      },
      0.004,
      () => col,
      g,
      () => head,
      [0, 1, 0],
    );
  }
  C.add(mb.chunk());
}

// ------------------------------------------------------------------ glasses, watch, chain
function glasses(C) {
  const { look, lm } = C;
  if (!look.glasses) return;
  const head = rigid(B.head);
  const sun = look.glasses === 'sun';
  const mb = new MeshBuilder();
  const glass = new MeshBuilder(MAT.glass);
  const frameCol = rgb(sun ? '#121212' : '#8a6a3a');
  const g = sun ? [0.35, 0, 0, 0] : [0.3, 1, 0, 0];
  const outline = (cx, cy, cz, sg) => {
    const pts = [];
    const K = 28;
    for (let k = 0; k < K; k++) {
      const a = (k / K) * Math.PI * 2;
      let x;
      let y;
      if (sun) {
        // Soft trapezoid (wider at the top), like classic sunglasses.
        const c = Math.cos(a);
        const s = Math.sin(a);
        const px = Math.sign(c) * Math.abs(c) ** 0.55;
        const py = Math.sign(s) * Math.abs(s) ** 0.6;
        x = px * (0.026 + (py > 0 ? 0.002 : -0.001) * Math.abs(py));
        y = py * 0.0195;
      } else {
        x = Math.cos(a) * 0.0215;
        y = Math.sin(a) * 0.0215;
      }
      pts.push([cx + x * sg, cy + y, cz - (x * x) * 3]);
    }
    return pts;
  };
  const lenses = [];
  for (const [eye, cornea, sg] of [
    [lm.eyeL, lm.corneaL, 1],
    [lm.eyeR, lm.corneaR, -1],
  ]) {
    const c = [eye[0] * 1.08, eye[1] - 0.001, cornea[2] + 0.012];
    const o = outline(c[0], c[1], c[2], sg);
    loft(mb, o, true, sun ? rectProfile(0.0025, 0.0022) : circle(0.0014, 6), frameCol, g, () => head, () => [0, 0, 1]);
    // Lens: a fan.
    const tint = rgb(sun ? '#0c0f12' : '#5d666e');
    const ci = glass.v(c, [0, 0, 1], tint, [0.05, 0, 0, 0], head);
    const ring = o.map((p) => glass.v(p, [0, 0, 1], tint, [0.05, 0, 0, 0], head));
    // Fan triangles facing forward (the right lens's outline runs the other way round).
    for (let k = 0; k < ring.length; k++) {
      const p0 = o[k];
      const p1 = o[(k + 1) % o.length];
      const fz = (p0[0] - c[0]) * (p1[1] - c[1]) - (p0[1] - c[1]) * (p1[0] - c[0]);
      if (fz >= 0) glass.tri(ci, ring[k], ring[(k + 1) % ring.length]);
      else glass.tri(ci, ring[(k + 1) % ring.length], ring[k]);
    }
    lenses.push({ c, o, sg });
  }
  // Bridge and temples.
  const L = lenses[0];
  const R = lenses[1];
  const inner = (ln) => ln.o.reduce((m, p) => (Math.abs(p[0]) < Math.abs(m[0]) && p[1] > ln.c[1] - 0.004 ? p : m), ln.o[0]);
  const a = inner(L);
  const b = inner(R);
  const mid = [0, (a[1] + b[1]) / 2 + 0.004, (a[2] + b[2]) / 2 + 0.002];
  loft(mb, [a, mid, b], false, circle(sun ? 0.0018 : 0.0012, 5), frameCol, g, () => head);
  for (const ln of lenses) {
    const outer = ln.o.reduce((m, p) => (Math.abs(p[0]) > Math.abs(m[0]) ? p : m), ln.o[0]);
    const ex = ln.sg * (lm.headMax[0] - 0.006);
    const p0 = [outer[0], outer[1] + 0.004, outer[2] - 0.002];
    const p1 = [ex, ln.c[1] + 0.006, ln.c[2] - 0.045];
    const p2 = [ex - ln.sg * 0.002, ln.c[1] + 0.003, ln.c[2] - 0.1];
    const p3 = [ex - ln.sg * 0.006, ln.c[1] - 0.012, ln.c[2] - 0.118];
    loft(mb, [p0, p1, p2, p3], false, sun ? rectProfile(0.0035, 0.0012) : circle(0.0011, 5), frameCol, g, () => head, () => [0, 1, 0]);
  }
  C.add(mb.chunk());
  C.add(glass.chunk());
}

function watch(C) {
  const { body, rg } = C;
  const { wp, nw, J } = body;
  const y0 = J[B.handL][1] + 0.03;
  const cand = [];
  for (let v = 0; v < nw; v++) {
    if (wp[3 * v] < 0.12 || Math.abs(wp[3 * v + 1] - y0) > 0.006) continue;
    if (rg.w(v, B.lowerArmL) + rg.w(v, B.handL) < 0.6) continue;
    cand.push(v);
  }
  if (cand.length < 6) return;
  let cx = 0;
  let cz = 0;
  for (const v of cand) {
    cx += wp[3 * v];
    cz += wp[3 * v + 2];
  }
  cx /= cand.length;
  cz /= cand.length;
  const K = 24;
  const rad = new Float32Array(K);
  const own = new Int32Array(K).fill(cand[0]);
  for (const v of cand) {
    const a = Math.atan2(wp[3 * v] - cx, wp[3 * v + 2] - cz);
    const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * K) % K;
    const r = Math.hypot(wp[3 * v] - cx, wp[3 * v + 2] - cz);
    if (r > rad[k]) {
      rad[k] = r;
      own[k] = v;
    }
  }
  for (let k = 0; k < K; k++) if (!rad[k]) rad[k] = (rad[(k + K - 1) % K] + rad[(k + 1) % K]) / 2 || 0.03;
  const mb = new MeshBuilder();
  const band = rgb('#2a2522');
  const steel = rgb('#c2c7cc');
  const path = [];
  const hints = [];
  for (let k = 0; k < K; k++) {
    const a = -Math.PI + ((k + 0.5) / K) * 2 * Math.PI;
    const r = rad[k] + 0.0035;
    path.push([cx + Math.sin(a) * r, y0, cz + Math.cos(a) * r]);
    hints.push([Math.sin(a), 0, Math.cos(a)]);
  }
  loft(mb, path, true, rectProfile(0.0016, 0.009), band, [0.6, 0, 0, 0], (i) => skinOf(body, own[i]), (i) => hints[i]);
  // Case on the back of the wrist (his left arm hangs palm in: the back of the hand faces out).
  const ka = Math.floor(((Math.PI / 2 + Math.PI) / (2 * Math.PI)) * K) % K;
  const skin = skinOf(body, own[ka]);
  const rc = rad[ka] + 0.008;
  const cc = [cx + rc, y0, cz];
  const ring = [];
  for (let k = 0; k < 20; k++) {
    const a = (k / 20) * Math.PI * 2;
    ring.push([cc[0], cc[1] + Math.cos(a) * 0.016, cc[2] + Math.sin(a) * 0.016]);
  }
  loft(mb, ring, true, rectProfile(0.004, 0.003), steel, [0.25, 1, 0, 0], () => skin, () => [1, 0, 0]);
  const dial = rgb('#1b2230');
  const c0 = mb.v([cc[0] + 0.003, cc[1], cc[2]], [1, 0, 0], dial, [0.25, 0, 0, 0], skin);
  const rim = ring.map((p) => mb.v([p[0] + 0.003, p[1] * 0.9 + cc[1] * 0.1, p[2] * 0.9 + cc[2] * 0.1], [1, 0, 0], dial, [0.25, 0, 0, 0], skin));
  for (let k = 0; k < rim.length; k++) mb.quad(c0, rim[k], rim[(k + 1) % rim.length], c0, [1, 0, 0]);
  C.add(mb.chunk());
}

function chain(C) {
  const { body, rg } = C;
  const { wp, nw, J } = body;
  const nz = J[B.neck][2];
  const K = 40;
  const rad = new Float32Array(K);
  const own = new Int32Array(K).fill(-1);
  const yAt = (a) => 1.418 + 0.07 * (1 - Math.cos(a)) * 0.5;
  for (let v = 0; v < nw; v++) {
    if (rg.arm(v) > 0.3 || rg.head(v) > 0.3) continue;
    const x = wp[3 * v];
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    if (y < 1.38 || y > 1.52) continue;
    const a = Math.atan2(x, z - nz);
    if (Math.abs(y - yAt(a)) > 0.007) continue;
    const k = Math.floor(((a + Math.PI) / (2 * Math.PI)) * K) % K;
    const r = Math.hypot(x, z - nz);
    if (r > rad[k]) {
      rad[k] = r;
      own[k] = v;
    }
  }
  for (let k = 0; k < K; k++) if (own[k] < 0) return;
  const path = [];
  for (let k = 0; k < K; k++) {
    const a = -Math.PI + ((k + 0.5) / K) * 2 * Math.PI;
    const r = rad[k] + 0.0042;
    path.push([Math.sin(a) * r, yAt(a), nz + Math.cos(a) * r]);
  }
  const mb = new MeshBuilder();
  loft(mb, path, true, circle(0.0026, 6), rgb('#d4af37'), [0.28, 1, 0, 0], (i) => skinOf(body, own[i]));
  C.add(mb.chunk());
}

/**
 * Everything the hero wears with this look, fitted to the body. Returns the garment chunks and
 * the mask of welded body vertices hidden under cloth.
 */
export function buildOutfit(body, look, lm) {
  const C = { body, rg: regions(body), look, lm, cover: new Uint8Array(body.nw), firm: new Float32Array(body.nw), chunks: [] };
  C.add = (ch) => ch && C.chunks.push(ch);
  SINK = C.add;
  try {
    trousers(C);
    belt(C);
    shoes(C);
    tops(C);
    hats(C);
    glasses(C);
    const acc = look.acc || [];
    if (acc.includes('watch')) watch(C);
    if (acc.includes('chain')) chain(C);
  } finally {
    SINK = null;
  }
  return { chunks: C.chunks, cover: C.cover, firm: C.firm };
}
