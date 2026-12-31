import * as THREE from 'three';
import { boulder } from './Relief.js';
import { HOUSES, show } from '../fx/Mirror.js';
import { MeshBuilder, col } from './MeshBuilder.js';
import { beamGeometry } from './Materials.js';
import { makeOBB, makeCircle } from '../physics/Collision.js';
import { RNG } from '../core/math.js';
import { groundHeightAt, squareAt } from './CityLayout.js';

// ---- Prop geometry ------------------------------------------------------------------------------

/** A street lamp: a flanged foot, a tapering pole, an arm that swings out and a flat LED head. */
function lampGeo(detail = true) {
  const b = new MeshBuilder();
  const metal = col('#4b525a');
  const dark = col('#33393f');
  if (!detail) {
    b.cylinder(0, 0, 0, 0.16, 0.19, 0.5, 6, dark);
    b.cylinder(0, 0.5, 0, 0.075, 0.12, 6.3, 5, metal);
    b.box(0, 7.0, 1.05, 0.09, 0.09, 2.2, metal);
    b.box(0, 6.92, 2.1, 0.3, 0.1, 0.72, dark);
    return b.build();
  }
  b.box(0, 0.025, 0, 0.46, 0.05, 0.46, dark);
  for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) b.cylinder(x, 0.05, z, 0.022, 0.03, 0.05, 6, col('#8d9297'));
  b.tube([[0, 0.05, 0, 0.17], [0, 0.12, 0, 0.165], [0, 0.95, 0, 0.145], [0, 1.02, 0, 0.115]], 12, dark);
  b.box(0, 0.6, 0.15, 0.13, 0.42, 0.025, col('#5b626a')); // the little door to its wires
  b.tube([[0, 1.0, 0, 0.112], [0, 3.4, 0, 0.092], [0, 6.1, 0, 0.068]], 12, metal);
  b.tube([[0, 1.42, 0, 0.119], [0, 1.5, 0, 0.119]], 12, col('#c9a23a'));
  const arm = [];
  for (let i = 0; i <= 7; i++) {
    const a = (i / 7) * Math.PI * 0.46;
    arm.push([0, 6.1 + Math.sin(a) * 0.9, (1 - Math.cos(a)) * 1.02, 0.066 - i * 0.0022]);
  }
  arm.push([0, 7.03, 1.85, 0.042]);
  b.tube(arm, 9, metal);
  // The head: cooling ribs above, glass below.
  b.tube([[0, 7.03, 1.66, 0.055], [0, 7.03, 1.86, 0.06]], 9, dark);
  b.box(0, 6.98, 2.14, 0.27, 0.085, 0.66, dark, { bottom: true });
  for (let i = 0; i < 5; i++) b.box(-0.1 + i * 0.05, 7.035, 2.1, 0.014, 0.04, 0.42, metal);
  return b.build();
}
function lampBulbGeo() {
  const b = new MeshBuilder();
  b.box(0, 6.93, 2.16, 0.21, 0.02, 0.5, col('#ffe2a8'), { bottom: true });
  return b.build();
}
function poolGeo(r = 5.5, z = 2.1) {
  const g = new THREE.PlaneGeometry(r * 2, r * 2);
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.03, z);
  return g;
}

// ---- Vegetation ------------------------------------------------------------------------------
// Canopies are clusters of lumpy, subdivided spheres. Normals lean away from the canopy centre so
// the crown shades like one soft mass; colour darkens underneath and in the crevices between
// leaf clumps. Palm fronds are arched spines with feather-like leaflets.

function vhash(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}
function vnoise(x, y, z) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const h = (i, j, k) => vhash(xi + i, yi + j, zi + k);
  return L(L(L(h(0, 0, 0), h(1, 0, 0), u), L(h(0, 1, 0), h(1, 1, 0), u), v), L(L(h(0, 0, 1), h(1, 0, 1), u), L(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

const LUMP = new THREE.IcosahedronGeometry(1, 1);
const LUMP_LO = new THREE.IcosahedronGeometry(1, 0);
const _fc = new THREE.Color();

/**
 * Foliage mass: lumps [[x, y, z, r], ...] around centre c (canopy radii rx, ry for shading).
 * pal: [dark, mid, light] colours.
 */
export function foliage(b, lumps, c, rx, ry, pal, seed = 1, lo = false) {
  const base = lo ? LUMP_LO : LUMP;
  const P = base.attributes.position;
  const [dark, mid, light] = pal.map((h) => col(h));
  const y0 = c[1] - ry;
  const y1 = c[1] + ry;
  lumps.forEach(([lx, ly, lz, r], li) => {
    const tone = vhash(li * 3.1, seed, 1.7);
    const pts = [];
    const nrm = [];
    const cols = [];
    for (let i = 0; i < P.count; i++) {
      const ux = P.getX(i);
      const uy = P.getY(i);
      const uz = P.getZ(i);
      const nz = vnoise(ux * 2.2 + li * 7 + seed, uy * 2.2, uz * 2.2 + seed * 3);
      const k = r * (0.84 + 0.32 * nz);
      const x = lx + ux * k;
      const y = ly + uy * k * 0.92;
      const z = lz + uz * k;
      pts.push([x, y, z]);
      // Soft normal: half the lump's own, half pointing out of the whole crown.
      let ox = (x - c[0]) / rx;
      let oy = (y - c[1]) / ry;
      let oz = (z - c[2]) / rx;
      const ol = Math.hypot(ox, oy, oz) || 1;
      ox /= ol;
      oy /= ol;
      oz /= ol;
      const nx = ux * 0.45 + ox * 0.55;
      const ny = uy * 0.45 + oy * 0.55;
      const nz2 = uz * 0.45 + oz * 0.55;
      const nl = Math.hypot(nx, ny, nz2) || 1;
      nrm.push([nx / nl, ny / nl, nz2 / nl]);
      // Darker low in the crown and in the hollows, lighter on top; each lump varies a little.
      const t = Math.min(1, Math.max(0, (y - y0) / (y1 - y0)));
      const cv = Math.min(1, Math.max(0, t * 0.8 + (nz - 0.5) * 0.5 + (tone - 0.5) * 0.25 + 0.1));
      if (cv < 0.5) _fc.copy(dark).lerp(mid, cv * 2);
      else _fc.copy(mid).lerp(light, (cv - 0.5) * 2);
      cols.push(_fc.clone());
    }
    for (let i = 0; i < pts.length; i += 3) b.triN(pts[i], pts[i + 1], pts[i + 2], nrm[i], nrm[i + 1], nrm[i + 2], cols[i], cols[i + 1], cols[i + 2]);
  });
}

/**
 * Twigs with leaves on the outside of a crown: small squares that stand off its lumps, cut to the
 * shape of leaves by the shader (it tells them by `card`: where on the square, -1..1).
 */
function twigs(b, lumps, c, rx, ry, pal, seed, each) {
  const [dark, mid, light] = pal.map((h) => col(h));
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const o = new THREE.Vector3();
  const cc = new THREE.Color();
  const g = Math.PI * (3 - Math.sqrt(5));
  lumps.forEach(([lx, ly, lz, r], li) => {
    for (let i = 0; i < each; i++) {
      const y = 1 - (2 * (i + 0.5)) / each;
      const w = Math.sqrt(1 - y * y);
      const a = i * g + li * 1.7;
      n.set(Math.cos(a) * w, y, Math.sin(a) * w);
      const p = [lx + n.x * r * 0.97, ly + n.y * r * 0.9, lz + n.z * r * 0.97];
      // (Not where the next lump covers it anyway.)
      if (lumps.some((k, j) => j !== li && Math.hypot(p[0] - k[0], p[1] - k[1], p[2] - k[2]) < k[3] * 0.8)) continue;
      const h = (k) => vhash(i * 1.31 + li * 7.7, seed + k, k * 2.3) - 0.5;
      const out = i % 3 === 0; // these stand out from the crown and break up its edge
      u.set(h(1), h(2) + (out ? 0 : 0.2), h(3)).cross(n).normalize();
      v.crossVectors(n, u);
      if (out) v.copy(n).addScaledVector(u, 0).normalize();
      else v.addScaledVector(n, 0.45).normalize();
      const s = r * (0.36 + 0.2 * (h(4) + 0.5));
      o.set((p[0] - c[0]) / rx, (p[1] - c[1]) / ry, (p[2] - c[2]) / rx).normalize().multiplyScalar(0.6).addScaledVector(n, 0.4).normalize();
      const t = Math.min(1, Math.max(0, ((p[1] - c[1]) / ry) * 0.42 + 0.52 + h(5) * 0.45));
      if (t < 0.5) cc.copy(dark).lerp(mid, t * 2);
      else cc.copy(mid).lerp(light, t * 2 - 1);
      const at = (k, l) => [p[0] + u.x * s * k + v.x * s * (l + (out ? 0.35 : 0)), p[1] + u.y * s * k + v.y * s * (l + (out ? 0.35 : 0)), p[2] + u.z * s * k + v.z * s * (l + (out ? 0.35 : 0))];
      const N = [o.x, o.y, o.z];
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const put = (...ids) => ids.forEach((k) => b._vert(at(...q[k]), N, cc, null, { card: q[k] }));
      put(0, 1, 2, 0, 2, 3);
      if (out) put(0, 2, 1, 0, 3, 2);
    }
  });
}

/** Crown lumps scattered over an ellipsoid shell around c. */
export function crownLumps(c, rx, ry, n, rMin, rMax, seed) {
  const out = [[c[0], c[1], c[2], (rMin + rMax) * 0.62]];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + vhash(i, seed, 2) * 0.8;
    const el = (vhash(i, seed, 5) - 0.35) * 1.4;
    const ce = Math.cos(el);
    const rr = rMin + (rMax - rMin) * vhash(i, seed, 9);
    out.push([c[0] + Math.cos(a) * ce * (rx - rr * 0.55), c[1] + Math.sin(el) * (ry - rr * 0.5), c[2] + Math.sin(a) * ce * (rx - rr * 0.55), rr]);
  }
  return out;
}

const LEAF = ['#24481f', '#3a6a2e', '#6b9a48'];

/** A mesh whose leaves stand on squares (see twigs); `far`: seen from afar, without them. */
const leafy = () => new MeshBuilder({ extra: { card: 2 } });

/** A limb that bends from the trunk into the crown. */
function limb(b, from, a, out, up, r0, r1, color) {
  const path = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const bend = Math.pow(t, 0.75);
    path.push([Math.cos(a) * out * bend, from + up * t, Math.sin(a) * out * bend, r0 + (r1 - r0) * t]);
  }
  b.tube(path, 6, color);
}

function treeGeo(detail = true) {
  const b = leafy();
  const bark = col('#4e3d30');
  const c = [0, 4.15, 0];
  if (!detail) {
    b.cylinder(0, 0, 0, 0.13, 0.22, 2.7, 4, bark);
    foliage(b, crownLumps(c, 2.0, 1.55, 5, 0.85, 1.2, 3), c, 2.0, 1.6, LEAF, 3, true);
    return b.build();
  }
  const tone = [col('#59483a'), col('#43342a'), col('#4e3d30')];
  b.tube([[0, -0.05, 0, 0.32], [0.01, 0.12, 0, 0.23], [0.03, 0.6, 0.01, 0.18], [0.0, 1.5, 0.03, 0.155], [0.02, 2.6, 0, 0.13], [0, 3.6, 0, 0.07]], 9, (t, k) => tone[(k + Math.floor(t * 9)) % 3]);
  for (const [a, out, from] of [[0.4, 0.9, 2.1], [2.5, 1.0, 2.4], [4.4, 0.8, 2.25], [5.6, 0.7, 2.8]]) limb(b, from, a, out, 1.5, 0.085, 0.03, bark);
  const lumps = crownLumps(c, 2.0, 1.55, 8, 0.78, 1.15, 3);
  foliage(b, lumps.map(([x, y, z, r]) => [x, y, z, r * 0.86]), c, 2.0, 1.6, ['#1b3818', '#2f5826', '#53793a'], 3, true);
  twigs(b, lumps, c, 2.0, 1.6, LEAF, 3, 42);
  return b.build();
}

/** A plane tree (chenar): a tall trunk with pale flaking bark and a high, wide crown. */
function chenarGeo(detail = true) {
  const b = leafy();
  const bark = col('#a59a84');
  const patch = [col('#cfc7b0'), col('#7f7763'), col('#b8ae96')];
  const H = 4.4;
  const c = [0, 6.3, 0];
  const pal = ['#2f5522', '#4f7f34', '#86ab4e'];
  if (!detail) {
    b.cylinder(0, 0, 0, 0.15, 0.27, H, 5, bark);
    foliage(b, crownLumps(c, 2.5, 2.1, 5, 1.05, 1.5, 11), c, 2.5, 2.1, pal, 11, true);
    return b.build();
  }
  // It leans and swells a little, and stands on roots.
  const trunk = [[0, -0.05, 0, 0.46], [0, 0.1, 0, 0.34], [0.01, 0.35, 0, 0.29]];
  for (let i = 1; i <= 9; i++) trunk.push([Math.sin(i * 0.9) * 0.045, 0.35 + i * 0.5, Math.cos(i * 1.2) * 0.04, 0.29 - i * 0.0165 + (i % 3 === 1 ? 0.012 : 0)]);
  b.tube(trunk, 12, (t, k) => {
    const h = vhash(Math.floor(k / 2) * 1.7, Math.floor(t * 13), 3.1);
    return h > 0.5 ? patch[Math.floor(h * 97) % 3] : bark;
  });
  for (const [a, out, from, r] of [[0.2, 1.5, 3.6, 0.13], [2.2, 1.4, 3.9, 0.12], [4.1, 1.6, 3.75, 0.13], [5.3, 1.0, 4.3, 0.09], [1.2, 0.9, 4.5, 0.08]]) limb(b, from, a, out, 2.3, r, 0.035, patch[0]);
  const lumps = crownLumps(c, 2.5, 2.1, 8, 0.95, 1.4, 11);
  foliage(b, lumps.map(([x, y, z, r]) => [x, y, z, r * 0.86]), c, 2.5, 2.1, ['#23421b', '#3b6429', '#5f8038'], 11, true);
  twigs(b, lumps, c, 2.5, 2.1, pal, 11, 52);
  return b.build();
}

/** A slim cypress, the tree of Persian gardens. */
function cypressGeo(detail = true) {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.12, 0.16, 0.7, 6, col('#4e3d30'));
  const pal = ['#1d3d22', '#2a5230', '#3a6a3a'];
  const n = detail ? 13 : 4;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const r = 0.95 * Math.sin(Math.PI * (0.16 + u * 0.8)) * (1 - u * 0.35) + 0.05;
    const y = 0.9 + u * 6.1;
    const lumps = detail ? [[Math.cos(i * 2.4) * r * 0.16, y, Math.sin(i * 2.4) * r * 0.16, r]] : [[0, y, 0, r * 1.25]];
    for (const [x, yy, z, rr] of lumps) {
      const m = new THREE.Matrix4().makeTranslation(x, yy, z).multiply(new THREE.Matrix4().makeScale(rr, detail ? 0.95 : 1.6, rr));
      b.addGeometry(new THREE.IcosahedronGeometry(1, detail ? 1 : 0), m, null, (p0, p1, p2) => {
        const h = (p0[1] + p1[1] + p2[1]) / 3 - yy;
        return col(pal[h > 0.25 ? 2 : h > -0.3 ? 1 : 0]);
      });
    }
  }
  return b.build();
}

function bushGeo() {
  const b = new MeshBuilder();
  const c = [0, 0.5, 0];
  foliage(b, crownLumps(c, 0.95, 0.5, 5, 0.38, 0.55, 8), c, 0.95, 0.55, ['#244a22', '#3b6c30', '#5f8f45'], 8, true);
  return b.build();
}

/** A clipped hedge, 1.2 m of it, with soft edges; it stands on y = 0. */
function hedgeGeo() {
  const b = new MeshBuilder();
  const [X, Y, Z] = [0.6, 0.27, 0.25];
  const g = new THREE.BoxGeometry(2, 2, 2, 7, 3, 3).toNonIndexed();
  const P = g.attributes.position;
  const [dark, mid, light] = ['#1f4220', '#3c6a30', '#6c9446'].map((h) => col(h));
  const pts = [];
  const nrm = [];
  const cols = [];
  for (let i = 0; i < P.count; i++) {
    const u = [P.getX(i), P.getY(i), P.getZ(i)];
    // The corners of its section are rounded, the ends stay flat: the next piece goes on from there.
    const r = Math.hypot(u[1], u[2]) || 1;
    const k = 1 - 0.3 * Math.max(0, r - 1);
    const n = vnoise(u[0] * 3.1 + 5, u[1] * 2.3 + 9, u[2] * 2.3 + 3);
    const y = u[1] * k;
    const q = 0.9 + 0.2 * n;
    pts.push([u[0] * X, Y + y * Y * (y > 0 ? q : 1), u[2] * k * Z * q]);
    const l = Math.hypot(u[1] + 0.35, u[2]) || 1;
    nrm.push([u[0] > 0.99 ? 0.3 : u[0] < -0.99 ? -0.3 : 0, (u[1] + 0.35) / l, u[2] / l]);
    const t = Math.min(1, Math.max(0, (y + 1) * 0.42 + (n - 0.5) * 0.7));
    cols.push((t < 0.5 ? dark.clone().lerp(mid, t * 2) : mid.clone().lerp(light, t * 2 - 1)).clone());
  }
  for (let i = 0; i < P.count; i += 3) b.triN(pts[i], pts[i + 1], pts[i + 2], nrm[i], nrm[i + 1], nrm[i + 2], cols[i], cols[i + 1], cols[i + 2]);
  return b.build();
}

/** Blossoms (white: every plant gives them its own colour): `at` = [[x, y, z, size], ...]. */
function bloomGeo(at) {
  const b = new MeshBuilder();
  at.forEach(([x, y, z, r], k) => {
    // Two rings of petals round a yellow middle.
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + k;
      const c = (i + 0.5) / 5 * Math.PI * 2 + k;
      const e = ((i + 1) / 5) * Math.PI * 2 + k;
      const up = [Math.cos(c) * 0.5, 0.86, Math.sin(c) * 0.5];
      const shade = col('#ffffff').clone().multiplyScalar(0.72 + 0.28 * vhash(i, k, 3));
      const tip = [x + Math.cos(c) * r * 1.25, y + r * 0.35, z + Math.sin(c) * r * 1.25];
      b.triN([x, y, z], [x + Math.cos(e) * r * 0.8, y + r * 0.42, z + Math.sin(e) * r * 0.8], tip, up, up, up, shade, shade, shade);
      b.triN([x, y, z], tip, [x + Math.cos(a) * r * 0.8, y + r * 0.42, z + Math.sin(a) * r * 0.8], up, up, up, shade, shade, shade);
    }
    b.box(x, y + r * 0.22, z, r * 0.5, r * 0.3, r * 0.5, col('#ffe9a0'));
  });
  return b.build();
}
const ROSES = [[-0.47, 0.5, 0.17], [-0.2, 0.54, 0.05], [0.05, 0.49, 0.2], [0.3, 0.53, 0.1], [0.5, 0.48, 0.21], [-0.33, 0.36, 0.25], [0.18, 0.33, 0.26]].map((p) => [...p, 0.055]);

/** A tuft of bedding plants. */
function tuftGeo() {
  const b = new MeshBuilder();
  const c = [0, 0.1, 0];
  foliage(b, crownLumps(c, 0.26, 0.12, 3, 0.13, 0.18, 4), c, 0.28, 0.2, ['#1f4a24', '#3a7034', '#6f9c4c'], 4, true);
  return b.build();
}
const BEDDING = Array.from({ length: 9 }, (_, i) => [Math.cos(i * 2.4) * 0.09 * Math.sqrt(i), 0.27 - 0.011 * i, Math.sin(i * 2.4) * 0.09 * Math.sqrt(i), 0.05]);

function benchGeo() {
  const b = new MeshBuilder();
  const wood = col('#a7703f');
  const metal = col('#2f343a');
  for (let i = 0; i < 3; i++) b.box(0, 0.46, -0.18 + i * 0.16, 1.8, 0.05, 0.12, wood);
  b.box(0, 0.8, -0.3, 1.8, 0.28, 0.05, wood);
  for (const x of [-0.75, 0.75]) {
    b.box(x, 0.22, 0, 0.06, 0.44, 0.5, metal);
    b.box(x, 0.62, -0.3, 0.06, 0.4, 0.05, metal);
  }
  return b.build();
}

function binGeo() {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.28, 0.25, 0.95, 8, col('#2f6b4c'));
  b.cylinder(0, 0.95, 0, 0.18, 0.31, 0.12, 8, col('#244f39'));
  return b.build();
}

function hydrantGeo() {
  const b = new MeshBuilder();
  const red = col('#d9322e');
  b.cylinder(0, 0, 0, 0.13, 0.16, 0.55, 7, red);
  b.cylinder(0, 0.55, 0, 0.05, 0.14, 0.15, 7, col('#e8e8e8'));
  b.box(0, 0.38, 0, 0.42, 0.09, 0.09, red);
  return b.build();
}

function busStopGeo() {
  const b = new MeshBuilder();
  const frame = col('#30363d');
  b.box(0, 2.5, 0, 3.6, 0.1, 1.6, col('#e9e6df'));
  for (const x of [-1.7, 1.7]) b.box(x, 1.25, -0.65, 0.08, 2.5, 0.08, frame);
  b.box(0, 1.35, -0.72, 3.4, 1.9, 0.04, col('#8fc6d6'));
  b.box(0, 0.45, -0.45, 2.8, 0.06, 0.4, col('#a7703f'));
  b.box(2.1, 1.4, 0.6, 0.08, 2.8, 0.08, frame);
  b.box(2.1, 2.6, 0.6, 0.5, 0.5, 0.04, col('#1f62c9'));
  return b.build();
}

function newsGeo() {
  const b = new MeshBuilder();
  b.box(0, 0.55, 0, 0.5, 0.8, 0.45, col('#2a68c8'));
  b.box(0, 1.0, 0, 0.52, 0.08, 0.47, col('#1d4c94'));
  b.box(0, 0.08, 0, 0.1, 0.16, 0.1, col('#333'));
  return b.build();
}

function planterGeo() {
  const b = new MeshBuilder();
  b.box(0, 0.3, 0, 1.4, 0.6, 1.4, col('#cfc6b8'));
  const c = [0, 0.95, 0];
  foliage(b, crownLumps(c, 0.62, 0.38, 5, 0.26, 0.38, 5), c, 0.62, 0.42, ['#264d23', '#3d7032', '#62924a'], 5, true);
  // Flowers among the leaves.
  const fl = new THREE.IcosahedronGeometry(0.07, 0);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    b.addGeometry(fl, new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.45, 1.05 + vhash(i, 1, 1) * 0.25, Math.sin(a) * 0.45), col(i % 2 ? '#ff5d8f' : '#ffd1e0'));
  }
  return b.build();
}

function dumpsterGeo() {
  const b = new MeshBuilder();
  b.box(0, 0.65, 0, 1.9, 1.1, 1.1, col('#2c6146'));
  b.box(0, 1.25, -0.1, 1.95, 0.12, 1.25, col('#244f39'));
  return b.build();
}

function umbrellaPoleGeo() {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.04, 0.04, 2.3, 5, col('#f2f2f2'));
  return b.build();
}
function umbrellaTopGeo() {
  const b = new MeshBuilder();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const c = i % 2 ? col('#ffffff') : col('#dddddd');
    b.tri([0, 2.45, 0], [Math.cos(a1) * 1.5, 1.95, Math.sin(a1) * 1.5], [Math.cos(a0) * 1.5, 1.95, Math.sin(a0) * 1.5], c);
    b.tri([0, 2.44, 0], [Math.cos(a0) * 1.5, 1.94, Math.sin(a0) * 1.5], [Math.cos(a1) * 1.5, 1.94, Math.sin(a1) * 1.5], c);
  }
  return b.build();
}

function loungerGeo() {
  const b = new MeshBuilder();
  b.box(0, 0.25, 0, 0.7, 0.08, 1.8, col('#f4f1ea'));
  b.box(0, 0.45, -0.75, 0.7, 0.08, 0.5, col('#f4f1ea'), { rotY: 0 });
  b.box(0, 0.3, 0.1, 0.62, 0.05, 1.5, col('#35b3c4'));
  return b.build();
}

function lifeguardGeo() {
  const b = new MeshBuilder();
  const wood = col('#e9e2d2');
  for (const x of [-1.1, 1.1]) for (const z of [-1.1, 1.1]) b.box(x, 1.2, z, 0.15, 2.4, 0.15, wood);
  b.box(0, 2.45, 0, 2.8, 0.15, 2.8, wood);
  b.box(0, 3.35, 0, 2.4, 1.7, 2.2, col('#ff8fab'), { frontColor: col('#ff6f91') });
  b.box(0, 3.7, 1.12, 1.8, 0.7, 0.05, col('#2a4a5a'));
  b.box(0, 4.35, 0, 3.0, 0.2, 2.9, col('#4ecdc4'));
  b.box(0, 1.3, 2.2, 1.0, 0.1, 2.6, wood);
  return b.build();
}

function bollardGeo() {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.12, 0.14, 0.9, 6, col('#d8d4cc'));
  b.cylinder(0, 0.7, 0, 0.125, 0.125, 0.08, 6, col('#ffb703'));
  return b.build();
}

function coneGeo() {
  const b = new MeshBuilder();
  b.box(0, 0.03, 0, 0.45, 0.06, 0.45, col('#ff6b1a'));
  b.cylinder(0, 0.06, 0, 0.03, 0.18, 0.66, 8, col('#ff6b1a'), {
    colorFn: (a) => (a[1] > 0.3 && a[1] < 0.45 ? col('#ffffff') : col('#ff6b1a')),
  });
  return b.build();
}

/** A boulder with broken faces (its cracks are in the material, world/Relief.js). */
function rockGeo(fine) {
  return boulder(5, '#8b8578', fine ? 5 : 2);
}

/**
 * Type table: parts (geometry + material key), LOD distance factor, collider and breakability.
 * Colliders are created per instance and registered with the physics world.
 */
function makeTypes(mats) {
  // The shadow of a crown needs no single leaves: the plain shape for afar throws it, and is not drawn itself.
  const caster = (geo) => ({ geo, mat: mats.leaves, shadow: true, unseen: true });
  const lampLight = [{ geo: lampBulbGeo(), mat: mats.lamps }, { geo: poolGeo(), mat: mats.lightPool, nightOnly: true }, { geo: beamGeometry([{ x: 0, y: 6.9, z: 2.16, r0: 0.16, r1: 2.7, len: 6.7, color: [1, 0.74, 0.44] }], true), mat: mats.beams, nightOnly: true, beam: true }];
  return {
    lamp: { parts: [{ geo: lampGeo(), mat: mats.props, shadow: true }, ...lampLight], far: [{ geo: lampGeo(false), mat: mats.props }, ...lampLight], lod: 0.3, farLod: 1.0, collider: { circle: 0.16, h: 7 }, breakSpeed: 13, glow: [0, 6.87, 2.16] },
    tree: { crown: true, parts: [{ geo: treeGeo(true), mat: mats.leaves }, caster(treeGeo(false))], far: [{ geo: treeGeo(false), mat: mats.leaves }], lod: 0.4, farLod: 1.6, collider: { circle: 0.3, h: 6 } },
    chenar: { crown: true, parts: [{ geo: chenarGeo(true), mat: mats.leaves }, caster(chenarGeo(false))], far: [{ geo: chenarGeo(false), mat: mats.leaves }], lod: 0.4, farLod: 1.8, collider: { circle: 0.34, h: 8 } },
    cypress: { parts: [{ geo: cypressGeo(true), mat: mats.leaves }, caster(cypressGeo(false))], far: [{ geo: cypressGeo(false), mat: mats.leaves }], lod: 0.4, farLod: 1.8, collider: { circle: 0.45, h: 7 } },
    bush: { parts: [{ geo: bushGeo(), mat: mats.leaves }], lod: 0.6 },
    hedge: { parts: [{ geo: hedgeGeo(), mat: mats.leaves }, { geo: bloomGeo(ROSES), mat: mats.props, tint: true }], lod: 0.45 },
    flowers: { parts: [{ geo: tuftGeo(), mat: mats.leaves }, { geo: bloomGeo(BEDDING), mat: mats.props, tint: true }], lod: 0.45 },
    bench: { parts: [{ geo: benchGeo(), mat: mats.props }], lod: 0.55, collider: { box: [0.95, 0.35], h: 0.5 }, breakSpeed: 9 },
    bin: { parts: [{ geo: binGeo(), mat: mats.props }], lod: 0.5, collider: { circle: 0.3, h: 1.05 }, breakSpeed: 4 },
    hydrant: { parts: [{ geo: hydrantGeo(), mat: mats.props }], lod: 0.45, collider: { circle: 0.2, h: 0.7 }, breakSpeed: 4, spray: true },
    busstop: { parts: [{ geo: busStopGeo(), mat: mats.props, shadow: true }], lod: 0.8, collider: { box: [1.85, 0.8], h: 2.6 } },
    news: { parts: [{ geo: newsGeo(), mat: mats.props }], lod: 0.45, collider: { box: [0.28, 0.25], h: 1.05, stops: true }, breakSpeed: 4 },
    planter: { parts: [{ geo: planterGeo(), mat: mats.leaves }], lod: 0.6, collider: { box: [0.7, 0.7], h: 0.6, stops: true } },
    dumpster: { parts: [{ geo: dumpsterGeo(), mat: mats.props }], lod: 0.5, collider: { box: [0.95, 0.6], h: 1.3, stops: true } },
    umbrella: { parts: [{ geo: umbrellaPoleGeo(), mat: mats.props }, { geo: umbrellaTopGeo(), mat: mats.props, tint: true }], lod: 0.9, collider: { circle: 0.1, h: 2.4 }, breakSpeed: 3 },
    lounger: { parts: [{ geo: loungerGeo(), mat: mats.props }], lod: 0.5, collider: { box: [0.38, 0.9], h: 0.45 }, breakSpeed: 3 },
    lifeguard: { parts: [{ geo: lifeguardGeo(), mat: mats.props, shadow: true }], lod: 1.6, collider: { box: [1.5, 1.5], h: 4.4 } },
    bollard: { parts: [{ geo: bollardGeo(), mat: mats.props }], lod: 0.45, collider: { circle: 0.15, h: 0.9 } },
    cone: { parts: [{ geo: coneGeo(), mat: mats.props }], lod: 0.4, collider: { circle: 0.2, h: 0.7 }, breakSpeed: 1 },
    rock: { parts: [{ geo: rockGeo(true), mat: mats.rocks, shadow: true }], far: [{ geo: rockGeo(false), mat: mats.rocks }], lod: 0.9, collider: { circle: 1.0, h: 0.9, stops: true } },
  };
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _near = [];

export class Props {
  constructor(materials, physics) {
    this.mats = materials;
    this.physics = physics;
    this.types = makeTypes(materials);
    this.items = {}; // type -> instance records
    for (const k in this.types) this.items[k] = [];
    this.meshes = {}; // type -> { near: [InstancedMesh], far: [InstancedMesh] }
    this.group = new THREE.Group();
    this.timer = 0;
    this.debris = [];
    this.fx = null; // particles, set by the game
    this.onBreak = null;
    this.rng = new RNG(1234);
  }

  /** Register a prop. y defaults to the ground height. */
  add(type, x, z, rot = 0, opts = {}) {
    const T = this.types[type];
    if (!T) throw new Error(`unknown prop ${type}`);
    // Street furniture never lands on the ring of the square.
    if (!opts.force && squareAt(x, z, 0.4) === 'ring') return null;
    const y = opts.y ?? groundHeightAt(x, z);
    const scale = opts.scale ?? 1;
    const rec = { type, x, y, z, rot, scale, broken: false, brokenAt: 0, matrix: new Float32Array(16), color: opts.color ? new THREE.Color(opts.color) : null, collider: null };
    _p.set(x, y, z);
    _q.setFromEuler(_e.set(0, rot, 0));
    _s.set(scale, scale, scale);
    _m.compose(_p, _q, _s).toArray(rec.matrix);
    if (T.collider && !opts.noCollider) {
      const C = T.collider;
      const c = C.circle
        ? makeCircle(x, z, C.circle * scale, y, y + C.h * scale, 'prop')
        : makeOBB(x, z, C.box[0] * scale, C.box[1] * scale, rot, y, y + C.h * scale, 'prop');
      if (T.breakSpeed) {
        c.breakSpeed = T.breakSpeed;
        c.breakable = (vehicle) => this.breakProp(rec, vehicle);
      }
      c.noRay = C.h < 2;
      c.stops = !!C.stops; // (bullets, and people can hide behind it)
      c.prop = rec;
      rec.collider = this.physics.addStatic(c);
    }
    this.items[type].push(rec);
    return rec;
  }

  build(scene, quality) {
    for (const type in this.types) {
      const T = this.types[type];
      const n = this.items[type].length;
      if (!n) continue;
      const mk = (parts) =>
        parts.map((p) => {
          const m = new THREE.InstancedMesh(p.geo, p.mat, n);
          m.count = 0;
          m.frustumCulled = false;
          m.castShadow = !!p.shadow && quality.shadows;
          m.receiveShadow = false;
          m.userData.nightOnly = !!p.nightOnly;
          m.userData.beam = !!p.beam;
          if (p.tint) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
          m.userData.tint = !!p.tint;
          if (p.unseen) {
            m.onBeforeShadow = () => (m.count = m.userData.n);
            m.onBeforeRender = () => (m.count = 0);
          }
          if ((type === 'lamp' || type.startsWith('light')) && !p.nightOnly) show(m, HOUSES);
          this.group.add(m);
          return m;
        });
      this.meshes[type] = { near: mk(T.parts), far: T.far ? mk(T.far) : [] };
    }
    // Static glow sprites for lamp bulbs (one draw call).
    const lamps = this.items.lamp;
    if (lamps.length) {
      const pos = new Float32Array(lamps.length * 3);
      const colr = new Float32Array(lamps.length * 3);
      const off = this.types.lamp.glow;
      lamps.forEach((r, i) => {
        _p.set(off[0], off[1], off[2]).applyMatrix4(_m.fromArray(r.matrix));
        pos.set([_p.x, _p.y, _p.z], i * 3);
        colr.set([1, 0.78, 0.5], i * 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
      this.glow = new THREE.Points(g, this.mats.glowPoints);
      this.glow.frustumCulled = false;
      this.group.add(this.glow);
    }
    scene.add(this.group);
    this.refresh(0, 0, quality, true);
  }

  /** Street lamp bulbs as lights for wet-street reflections: [x, y, z, size, r, g, b]. */
  lampLights() {
    const off = this.types.lamp.glow;
    return (this.items.lamp || []).map((r) => {
      _p.set(off[0], off[1], off[2]).applyMatrix4(_m.fromArray(r.matrix));
      return [_p.x, _p.y, _p.z, 1.2, 1.5, 1.08, 0.66];
    });
  }

    setShadows(on) {
    for (const type in this.meshes) {
      const T = this.types[type];
      this.meshes[type].near.forEach((m, i) => (m.castShadow = on && !!T.parts[i].shadow));
    }
  }

  /** Rebuild visible instance lists around the camera (distance LOD). */
  refresh(cx, cz, quality, force = false) {
    const night = this.mats.night.value;
    const wanted = (m) => (!m.userData.nightOnly || night > 0.12) && (!m.userData.beam || (quality.beams && night > 0.3));
    for (const type in this.meshes) {
      const T = this.types[type];
      const M = this.meshes[type];
      const recs = this.items[type];
      const nearD = quality.propDistance * T.lod * (T.crown ? quality.crowns ?? 1 : 1);
      const farD = T.far ? quality.propDistance * (T.farLod || 2) : 0;
      const n2 = nearD * nearD;
      const f2 = Math.min(farD, quality.drawDistance) ** 2;
      let cn = 0;
      let cf = 0;
      _near.length = 0;
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i];
        if (r.broken) continue;
        const d2 = (r.x - cx) * (r.x - cx) + (r.z - cz) * (r.z - cz);
        if (d2 < n2) {
          r.d2 = d2;
          _near.push(r);
        } else if (d2 < f2) {
          for (const m of M.far) m.instanceMatrix.array.set(r.matrix, cf * 16);
          cf++;
        }
      }
      // The nearest crowns first: they hide much of those behind them.
      if (T.crown) _near.sort((a, b) => a.d2 - b.d2);
      for (const r of _near) {
        for (const m of M.near) {
          m.instanceMatrix.array.set(r.matrix, cn * 16);
          if (m.userData.tint && r.color) m.instanceColor.setXYZ(cn, r.color.r, r.color.g, r.color.b);
        }
        cn++;
      }
      const send = (attr, n) => {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, Math.max(1, n) * attr.itemSize);
      };
      for (const m of M.near) {
        send(m.instanceMatrix, cn);
        if (m.instanceColor) send(m.instanceColor, cn);
        m.count = m.userData.n = cn;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.visible = cn > 0 && wanted(m);
      }
      for (const m of M.far) {
        send(m.instanceMatrix, cf);
        m.count = cf;
        m.instanceMatrix.needsUpdate = true;
        m.visible = cf > 0 && wanted(m);
      }
    }
    if (this.glow) this.glow.visible = night > 0.12;
  }

  breakProp(rec, vehicle) {
    if (rec.broken) return;
    rec.broken = true;
    rec.brokenAt = performance.now();
    if (rec.collider) rec.collider.disabled = true;
    this.dirty = true;
    vehicle.vx *= 0.9;
    vehicle.vz *= 0.9;
    const T = this.types[rec.type];
    // Debris: a non-instanced copy of the prop that tumbles away.
    const mesh = new THREE.Mesh(T.parts[0].geo, T.parts[0].mat);
    mesh.matrixAutoUpdate = true;
    _m.fromArray(rec.matrix).decompose(mesh.position, mesh.quaternion, mesh.scale);
    this.group.add(mesh);
    const sp = Math.min(vehicle.speed, 25);
    const dirx = vehicle.vx / (vehicle.speed || 1);
    const dirz = vehicle.vz / (vehicle.speed || 1);
    const tall = rec.type === 'lamp';
    this.debris.push({
      mesh,
      vx: dirx * sp * (tall ? 0.15 : 0.8) + (Math.random() - 0.5) * 2,
      vy: tall ? 0.5 : 2 + sp * 0.25,
      vz: dirz * sp * (tall ? 0.15 : 0.8) + (Math.random() - 0.5) * 2,
      ax: tall ? dirz * 1.2 : (Math.random() - 0.5) * 8,
      az: tall ? -dirx * 1.2 : (Math.random() - 0.5) * 8,
      life: 7,
      tall,
      ground: rec.y,
    });
    if (this.debris.length > 10) {
      const d = this.debris.shift();
      this.group.remove(d.mesh);
    }
    if (T.spray && this.fx) this.fx.addEmitter('water', rec.x, rec.y + 0.5, rec.z, 9, 26);
    this.fx?.burst('debris', rec.x, rec.y + 0.5, rec.z, 8);
    this.onBreak?.(rec, vehicle);
  }

  update(dt, cx, cz, quality) {
    this.timer -= dt;
    if (this.timer <= 0 || this.dirty) {
      this.timer = 0.35;
      this.dirty = false;
      this.refresh(cx, cz, quality);
      // Respawn broken props that are out of sight.
      const now = performance.now();
      for (const type in this.items) {
        for (const r of this.items[type]) {
          if (r.broken && now - r.brokenAt > 45000 && (r.x - cx) ** 2 + (r.z - cz) ** 2 > 60 * 60) {
            r.broken = false;
            if (r.collider) r.collider.disabled = false;
          }
        }
      }
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      const m = d.mesh;
      if (d.tall) {
        // Lamp posts tip over around their base.
        _e.setFromQuaternion(m.quaternion);
        const tip = Math.min(Math.PI / 2 - 0.05, Math.abs(d.tipAngle || 0));
        d.tipAngle = (d.tipAngle || 0) + dt * (0.6 + tip * 2.5);
        if (d.tipAngle < Math.PI / 2 - 0.05) {
          m.rotateOnWorldAxis(_p.set(d.ax, 0, d.az).normalize(), dt * (0.6 + tip * 2.5));
        }
      } else {
        d.vy -= 18 * dt;
        m.position.x += d.vx * dt;
        m.position.y += d.vy * dt;
        m.position.z += d.vz * dt;
        if (m.position.y < d.ground) {
          m.position.y = d.ground;
          d.vy = Math.abs(d.vy) * 0.3;
          d.vx *= 0.6;
          d.vz *= 0.6;
          d.ax *= 0.6;
          d.az *= 0.6;
        }
        m.rotation.x += d.ax * dt;
        m.rotation.z += d.az * dt;
      }
      if (d.life <= 0) {
        this.group.remove(m);
        this.debris.splice(i, 1);
      }
    }
  }

  /** Allows colouring props after placement (umbrellas). */
  static tint(color) {
    return _c.set(color);
  }
}
