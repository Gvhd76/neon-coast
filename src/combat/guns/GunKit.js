import * as THREE from 'three';

// The workshop the guns are made in. Pieces are given in millimetres in the "gun frame": origin
// in the middle of the grip (where the right hand closes), +z along the barrel, +y up, +x the
// gun's left. Outlines get rounded corners and bevelled rims whose normals run from one face
// into the next, so that every edge catches a line of light; the bevels also carry the `wear`
// that shows bare metal on the edges.

/**
 * Surfaces: colour, metalness, roughness, wear of the edges (0..1) and the kind of pattern:
 * 0 plain, 1 wood grain, 2 grained polymer, 3 brushed metal, 4 glowing, 5 cut in a chequered
 * pattern (6: the same in wood).
 */
export const MAT = {
  steel: { c: '#5c564d', m: 0.92, r: 0.36, w: 0.72, k: 3 }, // blued
  steelDark: { c: '#423d37', m: 0.88, r: 0.44, w: 0.8, k: 3 },
  parker: { c: '#524d46', m: 0.7, r: 0.6, w: 0.7, k: 0 }, // matt, phosphated
  alu: { c: '#48433c', m: 0.75, r: 0.5, w: 0.75, k: 0 }, // anodised
  bright: { c: '#bdb8b0', m: 0.96, r: 0.24, w: 0, k: 3 },
  poly: { c: '#2a2927', m: 0, r: 0.7, w: 0.28, k: 2 },
  polySmooth: { c: '#232221', m: 0, r: 0.55, w: 0.25, k: 0 },
  sand: { c: '#7f6c4e', m: 0, r: 0.74, w: 0.3, k: 2 },
  sandDark: { c: '#64553e', m: 0, r: 0.76, w: 0.2, k: 2 },
  olive: { c: '#4a4c36', m: 0, r: 0.74, w: 0.3, k: 2 },
  wood: { c: '#6b4530', m: 0, r: 0.42, w: 0.1, k: 1 },
  woodDark: { c: '#5c3620', m: 0, r: 0.48, w: 0.1, k: 1 },
  woodCut: { c: '#5e3822', m: 0, r: 0.6, w: 0, k: 6 },
  gripCut: { c: '#1b1d20', m: 0, r: 0.82, w: 0, k: 5 },
  rubber: { c: '#151618', m: 0, r: 0.93, w: 0, k: 2 },
  hole: { c: '#050506', m: 0, r: 1, w: 0, k: 0 },
  glass: { c: '#1a2c4a', m: 0.5, r: 0.05, w: 0, k: 0 },
  brass: { c: '#d2a650', m: 0.95, r: 0.26, w: 0, k: 0 },
  copper: { c: '#b9704a', m: 0.95, r: 0.3, w: 0, k: 0 },
  hull: { c: '#8f1d22', m: 0, r: 0.45, w: 0, k: 0 },
  white: { c: '#e9ece8', m: 0, r: 0.6, w: 0, k: 0 },
  red: { c: '#d3352c', m: 0, r: 0.5, w: 0, k: 0 },
  glow: { c: '#ff3d5a', m: 0, r: 0.5, w: 0, k: 4 },
  tape: { c: '#241a13', m: 0, r: 0.85, w: 0, k: 2 },
  ash: { c: '#c08a50', m: 0, r: 0.45, w: 0.1, k: 1 },
};

const norm2 = (x, y) => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

/**
 * A closed outline with rounded corners: points [a, b, radius?]. `ring(d)` gives it moved
 * inwards by d (always the same number of points), `n` the outward normals along it.
 */
export function outline(points, r0 = 0.6, segs = 3) {
  let area = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    area += p[0] * q[1] - q[0] * p[1];
  });
  const pts = area < 0 ? [...points].reverse() : points;
  const N = pts.length;
  const out = []; // { n: [x, y], at: (d) => [x, y] }
  for (let i = 0; i < N; i++) {
    const P = pts[(i + N - 1) % N];
    const V = pts[i];
    const Q = pts[(i + 1) % N];
    const l1 = Math.hypot(V[0] - P[0], V[1] - P[1]);
    const l2 = Math.hypot(Q[0] - V[0], Q[1] - V[1]);
    const d1 = norm2(V[0] - P[0], V[1] - P[1]);
    const d2 = norm2(Q[0] - V[0], Q[1] - V[1]);
    const cr = d1[0] * d2[1] - d1[1] * d2[0];
    const dt = d1[0] * d2[0] + d1[1] * d2[1];
    const th = Math.atan2(cr, dt);
    const n1 = [d1[1], -d1[0]];
    const n2 = [d2[1], -d2[0]];
    if (Math.abs(th) < 0.02) {
      out.push({ n: n1, at: (d) => [V[0] - n1[0] * d, V[1] - n1[1] * d] });
      continue;
    }
    const tan = Math.tan(Math.abs(th) / 2);
    const want = V[2] ?? r0;
    const t = Math.min(want * tan, l1 * 0.48, l2 * 0.48);
    const r = t / tan;
    const sg = th > 0 ? 1 : -1;
    const C = [V[0] - d1[0] * t - n1[0] * r * sg, V[1] - d1[1] * t - n1[1] * r * sg];
    const k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    const miter = (d) => [V[0] - ((n1[0] + n2[0]) / k) * d, V[1] - ((n1[1] + n2[1]) / k) * d];
    const steps = Math.max(1, Math.round((Math.abs(th) / (Math.PI / 2)) * (want > 1.5 ? segs : 1)));
    const a0 = Math.atan2(n1[1], n1[0]);
    for (let s = 0; s <= steps; s++) {
      const a = a0 + (th * s) / steps;
      const n = [Math.cos(a), Math.sin(a)];
      out.push({ n, at: (d) => (sg > 0 ? (d <= r ? [C[0] + n[0] * (r - d), C[1] + n[1] * (r - d)] : miter(d)) : [C[0] - n[0] * (r + d), C[1] - n[1] * (r + d)]) });
    }
  }
  return { count: out.length, n: out.map((o) => o.n), ring: (d) => out.map((o) => o.at(d)) };
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const _e = new THREE.Euler();

class Part {
  constructor(name, pivot, parent) {
    this.name = name;
    this.pivot = pivot;
    this.parent = parent;
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.mat = [];
  }
}

export class GunKit {
  /** lite: plain edges and no small fittings, for people further away. */
  constructor(lite = false) {
    this.lite = lite;
    this.parts = {};
    this.xf = null;
    this.to('body');
  }

  /**
   * The next pieces belong to the moving part `name`, which turns about `pivot` (mm) and may hang
   * off another part.
   */
  to(name, pivot = [0, 0, 0], parent = 'body') {
    this.part = this.parts[name] ||= new Part(name, pivot, name === 'body' ? null : parent);
    return this;
  }

  /** Small fittings that only the detailed model has. */
  fine(fn) {
    if (!this.lite) fn();
    return this;
  }

  /** Everything built in `fn` is turned by (rx, ry, rz) and then moved to (x, y, z). */
  at(x, y, z, rx, ry, rz, fn) {
    const old = this.xf;
    const m = new THREE.Matrix4().makeRotationFromEuler(_e.set(rx, ry, rz)).setPosition(x, y, z);
    this.xf = old ? old.clone().multiply(m) : m;
    fn();
    this.xf = old;
    return this;
  }

  tri(mat, verts, wear) {
    const P = this.part;
    if (this.xf) _nm.getNormalMatrix(this.xf);
    const c = (mat.col ||= new THREE.Color(mat.c));
    for (let i = 0; i < 3; i++) {
      const v = verts[i];
      _v.set(v[0], v[1], v[2]);
      _n.set(v[3], v[4], v[5]);
      if (this.xf) {
        _v.applyMatrix4(this.xf);
        _n.applyMatrix3(_nm).normalize();
      }
      P.pos.push((_v.x - P.pivot[0]) / 1000, (_v.y - P.pivot[1]) / 1000, (_v.z - P.pivot[2]) / 1000);
      P.nrm.push(_n.x, _n.y, _n.z);
      P.col.push(c.r, c.g, c.b);
      P.mat.push(mat.m, mat.r, wear ? mat.w * (typeof wear === 'number' ? wear : 1) : 0, mat.k);
    }
  }

  quad(mat, a, b, c, d, wear = 0) {
    this.tri(mat, [a, b, c], wear);
    this.tri(mat, [a, c, d], wear);
  }

  /**
   * An outline drawn out along an axis: 'x' (side view, points [z, y]), 'z' (seen from behind,
   * points [x, y]) or 'y' (from above, points [z, x]), from w0 to w1. `bevel` rounds the rims,
   * `segs` of them (none on the ends named in `flat`, 'w0' or 'w1', where another piece joins);
   * `warp(p)` may bend or taper the finished points [x, y, z].
   */
  prism(axis, points, w0, w1, mat, { bevel = 0.8, segs = 1, r = 0.8, warp = null, curve = 4, worn = 1, flat = '' } = {}) {
    const M = typeof mat === 'string' ? MAT[mat] : mat;
    const O = outline(points, this.lite ? 0 : r, this.lite ? 1 : curve);
    const n = this.lite ? 0 : segs;
    const Bmax = n ? Math.min(bevel, (w1 - w0) / 2 - 0.01) : 0;
    const Bof = (sg) => (flat.includes(sg > 0 ? 'w1' : 'w0') ? 0 : Bmax);
    // (Axis x looks at the outline from the other side.)
    const flip = axis === 'x';
    const put = axis === 'x' ? (a, b, w) => [w, b, a] : axis === 'z' ? (a, b, w) => [a, b, w] : (a, b, w) => [b, w, a];
    const vert = (p, nn, w, s, sw) => {
      const q = put(p[0], p[1], w);
      const m = put(nn[0] * s, nn[1] * s, sw);
      if (warp) warp(q);
      return [q[0], q[1], q[2], m[0], m[1], m[2]];
    };
    const Q = (a, b, c, d, wear) => (flip ? this.quad(M, a, d, c, b, wear) : this.quad(M, a, b, c, d, wear));
    const side = (sg) => {
      // Rings from the wall over the rim to the cap.
      const out = [];
      const B = Bof(sg);
      for (let k = 0; k <= n; k++) {
        const a = n ? ((k / n) * Math.PI) / 2 : 0;
        const w = sg > 0 ? w1 - B + B * Math.sin(a) : w0 + B - B * Math.sin(a);
        const pts = O.ring(B * (1 - Math.cos(a)));
        out.push(pts.map((p, i) => vert(p, O.n[i], w, Math.cos(a), sg * Math.sin(a))));
      }
      return out;
    };
    const F = side(1);
    const K = side(-1);
    const N = O.count;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      Q(K[0][i], K[0][j], F[0][j], F[0][i], 0);
      for (let k = 0; k < n; k++) {
        if (Bof(1)) Q(F[k][i], F[k][j], F[k + 1][j], F[k + 1][i], worn);
        if (Bof(-1)) Q(K[k + 1][i], K[k + 1][j], K[k][j], K[k][i], worn);
      }
    }
    for (const sg of [1, -1]) {
      const cap = O.ring(Bof(sg));
      for (const f of THREE.ShapeUtils.triangulateShape(cap.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
        const [A, C, D] = f.map((i) => vert(cap[i], [0, 0], sg > 0 ? w1 : w0, 0, sg));
        this.tri(M, flip === sg > 0 ? [A, D, C] : [A, C, D], 0);
      }
    }
    return this;
  }

  /** Side view [z, y] points, `w` wide across x (centred on `x`). */
  side(points, w, mat, opt = {}) {
    const x = opt.x || 0;
    return this.prism('x', points, x - w / 2, x + w / 2, mat, opt);
  }

  /** Cross-section [x, y] points from z0 to z1. */
  bar(points, z0, z1, mat, opt) {
    return this.prism('z', points, z0, z1, mat, opt);
  }

  /** A box with rounded edges, centred at (x, y, z), turned by (rx, ry, rz). */
  box(w, h, d, x, y, z, mat, { bevel = 0.7, rx = 0, ry = 0, rz = 0 } = {}) {
    const b = Math.min(bevel, w * 0.4, h * 0.4, d * 0.4);
    const go = () => this.bar([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], -d / 2, d / 2, mat, { bevel: b, r: b });
    return this.at(x, y, z, rx, ry, rz, go);
  }

  /** A flat, thin patch (a slot, a painted line): a box without bevels. */
  chip(w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
    const go = () => this.bar([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], -d / 2, d / 2, mat, { segs: 0, r: 0 });
    return this.at(x, y, z, rx, ry, rz, go);
  }

  /**
   * Turned on the lathe: a profile of [z, radius] points going forwards on the outside (and back
   * again inside, for a bore), around the line (x, y). Creases sharper than 32 degrees stay sharp;
   * short slopes between them are chamfers and wear.
   */
  lathe(profile, x, y, mat, { segs = 18, turn = 0 } = {}) {
    const M = typeof mat === 'string' ? MAT[mat] : mat;
    const S = this.lite ? Math.max(6, Math.round(segs * 0.45)) : segs;
    const seg = [];
    for (let i = 0; i + 1 < profile.length; i++) {
      const [z0, r0] = profile[i];
      const [z1, r1] = profile[i + 1];
      const [nz, nr] = norm2(-(r1 - r0), z1 - z0);
      seg.push({ z0, r0, z1, r1, nz, nr, len: Math.hypot(z1 - z0, r1 - r0), mat: profile[i][2] ? MAT[profile[i][2]] : M });
    }
    const blend = (a, b) => (a && b && a.nz * b.nz + a.nr * b.nr > 0.85 ? norm2(a.nz + b.nz, a.nr + b.nr) : null);
    seg.forEach((s, i) => {
      const s0 = blend(s, seg[i - 1]) || [s.nz, s.nr];
      const s1 = blend(s, seg[i + 1]) || [s.nz, s.nr];
      const slope = Math.abs(s.nz) > 0.3 && Math.abs(s.nr) > 0.3 && s.len < 4 && s.nr > 0;
      const p = (z, r, nn, a) => [x + Math.cos(a) * r, y + Math.sin(a) * r, z, Math.cos(a) * nn[1], Math.sin(a) * nn[1], nn[0]];
      for (let k = 0; k < S; k++) {
        const a = turn + (k / S) * Math.PI * 2;
        const b = turn + ((k + 1) / S) * Math.PI * 2;
        const A = p(s.z0, s.r0, s0, a);
        const Bq = p(s.z0, s.r0, s0, b);
        const Cq = p(s.z1, s.r1, s1, b);
        const D = p(s.z1, s.r1, s1, a);
        if (s.r0 > 1e-4) this.tri(s.mat, [A, Bq, Cq], slope ? 1 : 0);
        if (s.r1 > 1e-4) this.tri(s.mat, [A, Cq, D], slope ? 1 : 0);
      }
    });
    return this;
  }

  /** A solid rod along z with chamfered ends. */
  rod(r, z0, z1, x, y, mat, { segs = 14, ch = 0.6 } = {}) {
    const c = Math.min(ch, r * 0.4, (z1 - z0) * 0.3);
    return this.lathe(this.lite ? [[z0, 0], [z0, r], [z1, r], [z1, 0]] : [[z0, 0], [z0, r - c], [z0 + c, r], [z1 - c, r], [z1, r - c], [z1, 0]], x, y, mat, { segs });
  }

  /** A pin across the gun (along x), or upright (axis 'y'). */
  pin(r, len, x, y, z, mat, axis = 'x', segs = 12) {
    return this.at(x, y, z, axis === 'y' ? -Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 0, () => this.rod(r, -len / 2, len / 2, 0, 0, mat, { segs }));
  }

  /** A barrel or tube with an open, dark bore: outside profile, then back in. */
  tube(profile, bore, x, y, mat, { segs = 18, depth = 18 } = {}) {
    const end = profile[profile.length - 1];
    if (this.lite) return this.lathe([...profile, [end[0], bore, 'hole'], [end[0] - 2, 0]], x, y, mat, { segs });
    return this.lathe([[profile[0][0], 0], ...profile, [end[0] - 0.8, bore + 0.4], [end[0] - 1.6, bore, 'hole'], [end[0] - depth, bore, 'hole'], [end[0] - depth, 0]], x, y, mat, { segs });
  }

  ball(r, x, y, z, mat, segs = 12) {
    const p = [];
    const n = this.lite ? 3 : 7;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI;
      p.push([z - Math.cos(a) * r, Math.max(0, Math.sin(a) * r)]);
    }
    return this.lathe(p, x, y, mat, { segs });
  }

  /** An accessory rail along z: the bed and its cross slots. */
  rail(z0, z1, y, mat, w = 21) {
    const h = w / 2;
    this.bar([[-h + 3, y - 1], [h - 3, y - 1], [h - 2, y + 2], [h, y + 4], [h - 2.4, y + 6.4], [-h + 2.4, y + 6.4], [-h, y + 4], [-h + 2, y + 2]], z0, z1, mat, { bevel: 0.5, r: 0 });
    return this.fine(() => {
      const n = Math.round((z1 - z0) / 10);
      const s = (z1 - z0) / n;
      for (let i = 0; i < n; i++) this.chip(w + 0.3, 3, 4.6, 0, y + 5.1, z0 + (i + 0.5) * s, 'hole');
    });
  }

  /** A loop for the sling. */
  swivel(x, y, z) {
    return this.fine(() => {
      const pts = [];
      for (let i = 0; i < 10; i++) pts.push([z + Math.cos((i / 10) * Math.PI * 2) * 9, y + Math.sin((i / 10) * Math.PI * 2) * 8]);
      const g = new THREE.TorusGeometry(8, 1.6, 5, 12);
      const p = g.attributes.position;
      const q = g.attributes.normal;
      const ix = g.index;
      this.at(x, y, z, 0, Math.PI / 2, 0, () => {
        for (let i = 0; i < ix.count; i += 3) this.tri(MAT.steel, [0, 1, 2].map((k) => { const v = ix.getX(i + k); return [p.getX(v), p.getY(v), p.getZ(v), q.getX(v), q.getY(v), q.getZ(v)]; }), 0);
      });
      g.dispose();
    });
  }

  /** { name: { geo, pivot (m), parent } }, body first. */
  build() {
    // Nobody sees a bystander's trigger move: the small parts go into what they sit on.
    if (this.lite) {
      for (const name of ['trigger', 'hammer', 'handle', 'bolt']) {
        const P = this.parts[name];
        if (!P) continue;
        const to = this.parts[P.parent];
        for (let i = 0; i < P.pos.length; i++) to.pos.push(P.pos[i] + (P.pivot[i % 3] - to.pivot[i % 3]) / 1000);
        for (const k of ['nrm', 'col', 'mat']) for (const v of P[k]) to[k].push(v);
        delete this.parts[name];
      }
    }
    const out = {};
    for (const [name, P] of Object.entries(this.parts)) {
      if (!P.pos.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(P.nrm, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(P.col, 3));
      geo.setAttribute('aMat', new THREE.Float32BufferAttribute(P.mat, 4));
      geo.computeBoundingSphere();
      out[name] = { geo, pivot: P.pivot.map((v) => v / 1000), parent: P.parent };
    }
    return out;
  }
}

let material = null;

/**
 * Everything a gun is made of in one material: metalness, roughness and pattern come per vertex.
 * Bevels are worn to bare metal in patches, wood has grain and pores, polymer a fine texture.
 */
export function gunMaterial() {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.5, envMapIntensity: 1.25 });
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMat;\nvarying vec4 vMat;\nvarying vec3 vGun;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;\nvGun = position * 1000.0;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vMat;
varying vec3 vGun;
float gnHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gnNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gnHash(i), gnHash(i + vec3(1, 0, 0)), f.x), mix(gnHash(i + vec3(0, 1, 0)), gnHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(gnHash(i + vec3(0, 0, 1)), gnHash(i + vec3(1, 0, 1)), f.x), mix(gnHash(i + vec3(0, 1, 1)), gnHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float gnRough = vMat.y;
float gnMetal = vMat.x;
int gnKind = int(vMat.w + 0.5);
// How many millimetres one pixel covers: the fine patterns fade out before they flicker.
float gnPx = length(fwidth(vGun));
float gnFine = 1.0 - smoothstep(0.35, 1.1, gnPx);
if (gnKind == 1) {
  // Wood: long, slightly wavy figure along the stock, with pores.
  float w = gnNoise(vGun * vec3(0.05, 0.06, 0.012)) * 9.0;
  float ring = 0.5 + 0.5 * sin(vGun.y * 0.42 + vGun.x * 0.3 + w * 2.2 + vGun.z * 0.015);
  float fig = gnNoise(vGun * vec3(0.55, 0.55, 0.03));
  float pore = gnNoise(vGun * vec3(2.2, 2.2, 0.09)) * gnFine;
  float k = clamp(0.5 * ring + 0.62 * fig, 0.0, 1.0);
  diffuseColor.rgb *= mix(0.5, 1.22, k) * (1.0 - 0.35 * smoothstep(0.62, 0.85, pore));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 0.95, 0.82), ring);
  gnRough += 0.16 * (1.0 - k) + 0.2 * smoothstep(0.62, 0.85, pore);
} else if (gnKind == 2) {
  float g = gnNoise(vGun * 1.9) * gnFine;
  diffuseColor.rgb *= 0.88 + 0.26 * g;
  gnRough = clamp(gnRough + (g - 0.4) * 0.22, 0.0, 1.0);
} else if (gnKind >= 5) {
  // Fine diamonds between two sets of cuts, on the flanks and round the back alike.
  float along = vGun.z + abs(vGun.x) * 0.35;
  vec2 q = vec2(vGun.y * 0.55 + along, vGun.y * 0.55 - along) / 2.1;
  vec2 d = abs(fract(q) - 0.5);
  float cut = smoothstep(0.30, 0.47, max(d.x, d.y));
  float fade = 1.0 - smoothstep(0.5, 1.4, gnPx);
  diffuseColor.rgb *= mix(0.72, mix(1.15, 0.3, cut), fade);
  if (gnKind == 6) diffuseColor.rgb *= 0.75 + 0.5 * gnNoise(vGun * vec3(0.55, 0.55, 0.03));
  gnRough = clamp(gnRough + cut * 0.15 * fade, 0.0, 1.0);
} else if (gnKind == 3) {
  gnRough += (gnNoise(vGun * vec3(1.6, 1.6, 0.08)) - 0.5) * 0.16 * gnFine + (gnNoise(vGun * 0.06) - 0.5) * 0.14;
}
// Handling: broad, faint smudges everywhere, and bare metal on the edges in patches.
gnRough = clamp(gnRough + (gnNoise(vGun * 0.045 + 7.0) - 0.5) * 0.12, 0.04, 1.0);
if (vMat.z > 0.01) {
  float rub = smoothstep(0.48, 0.78, gnNoise(vGun * vec3(0.16, 0.16, 0.07)) * 0.62 + vMat.z * 0.38 + (gnNoise(vGun * 1.1) - 0.5) * 0.3 * gnFine);
  if (gnMetal > 0.3) {
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.51, 0.53), rub * 0.8);
    gnRough = mix(gnRough, 0.3, rub);
    gnMetal = mix(gnMetal, 1.0, rub);
  } else diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.7 + 0.012, rub * 0.7);
}`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
metalnessFactor = gnMetal;
roughnessFactor = gnRough;
#ifndef USE_ENVMAP
metalnessFactor *= 0.35;
roughnessFactor = max(roughnessFactor, 0.35);
diffuseColor.rgb *= 1.0 - 0.45 * gnMetal;
#endif`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (gnKind == 4) totalEmissiveRadiance += diffuseColor.rgb * 2.5;');
  };
  material.customProgramCacheKey = () => 'nc-gun2';
  return material;
}

/** The scene's reflection map for gun metal. */
export function setGunEnvMap(tex) {
  const m = gunMaterial();
  const first = !m.envMap;
  m.envMap = tex;
  if (first) m.needsUpdate = true;
}
