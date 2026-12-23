import * as THREE from 'three';
import { B, NB } from './HeroRig.js';

// Shared building blocks for the hero's clothes: mesh chunks, small modelled parts (sheets,
// lofts), and the body data garments are fitted to.
//
// Units: the hero's rest pose in body units (feet at y = 0, facing +z, his left at +x).

export const MAT = { skin: 0, eye: 1, shell: 2, hair: 3, cloth: 4, glass: 5 };

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, t) => a + (b - a) * t;
const _c = new THREE.Color();
/** Linear RGB of a CSS colour (vertex colours are in the linear working space). */
export function rgb(hex) {
  _c.set(hex || '#808080');
  return [_c.r, _c.g, _c.b];
}
export const scale3 = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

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
export class MeshBuilder {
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
export function loft(mb, path, closed, profile, col, gar, skinAt, hint = null, scaleAt = null) {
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

export const circle = (r, k = 6) =>
  Array.from({ length: k }, (_, i) => {
    const a = (i / k) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r, Math.cos(a), Math.sin(a)];
  });
/** Rounded rectangle profile: half sizes (a along N, b across). */
export const rectProfile = (ha, hb) => [
  [ha, -hb, 0.7, -0.7],
  [ha, hb, 0.7, 0.7],
  [-ha, hb, -0.7, 0.7],
  [-ha, -hb, -0.7, -0.7],
];

/** A two-sided sheet over a grid: pos(s, t) -> point, thickness th (front along the face normal). */
export function sheet(mb, cols, rows, pos, th, colAt, gar, skinAt, out) {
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

export function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
export function cross3(a, b) {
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
export function regions(body) {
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
export function skinOf(body, v) {
  const i = body.rep[v];
  return { si: Array.from(body.SI.slice(4 * i, 4 * i + 4)), sw: Array.from(body.SW.slice(4 * i, 4 * i + 4)) };
}
export const rigid = (bone) => ({ si: [bone, 0, 0, 0], sw: [1, 0, 0, 0] });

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
export function nearest(body, p, filter) {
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
export function patUV(body, rg, v) {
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
export const flags = (seam = 0, placket = 0, rib = 0, lapel = 0) => seam + 4 * placket + 16 * rib + 32 * lapel;

