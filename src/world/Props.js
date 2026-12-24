import * as THREE from 'three';
import { MeshBuilder, col } from './MeshBuilder.js';
import { beamGeometry } from './Materials.js';
import { makeOBB, makeCircle } from '../physics/Collision.js';
import { RNG } from '../core/math.js';
import { groundHeightAt, roundaboutAt, squareAt, inCanal, bridgeAt } from './CityLayout.js';

// ---- Prop geometry ------------------------------------------------------------------------------

function lampGeo() {
  const b = new MeshBuilder();
  const metal = col('#3a4048');
  b.cylinder(0, 0, 0, 0.16, 0.2, 0.5, 8, col('#2d3238'));
  b.cylinder(0, 0.5, 0, 0.08, 0.11, 6.6, 7, metal);
  b.box(0, 7.0, 1.05, 0.12, 0.12, 2.2, metal);
  b.box(0, 6.92, 2.1, 0.38, 0.16, 0.7, col('#2a2f36'));
  return b.build();
}
function lampBulbGeo() {
  const b = new MeshBuilder();
  b.box(0, 6.82, 2.1, 0.3, 0.05, 0.6, col('#ffe2a8'));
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

function palmGeo(detail = true) {
  const b = new MeshBuilder();
  const segs = detail ? 7 : 3;
  const h = 8;
  const n = detail ? 8 : 5;
  let x = 0;
  let y = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const nx = Math.sin((t + 1 / segs) * 1.4) * 0.9;
    const segH = h / segs;
    const c = i % 2 ? col('#7a6a58') : col('#8b7963');
    const geo = new THREE.CylinderGeometry(0.19 - t * 0.06, 0.25 - t * 0.06, segH, detail ? 6 : 4, 1);
    const m = new THREE.Matrix4().makeTranslation(x + (nx - x) / 2, y + segH / 2, 0);
    m.multiply(new THREE.Matrix4().makeRotationZ(-(nx - x) / segH));
    b.addGeometry(geo, m, c);
    x = nx;
    y += segH;
  }
  const top = [x, y, 0];
  // Crown shaft where the fronds start.
  b.addGeometry(new THREE.CylinderGeometry(0.14, 0.2, 0.5, detail ? 7 : 4, 1), new THREE.Matrix4().makeTranslation(top[0], top[1] + 0.1, 0), col('#5f6b3a'));
  const stem = col('#8c9a52');
  const leafA = col('#3d7a34');
  const leafB = col('#2a5a27');
  const leafTip = col('#56873c');
  const K = detail ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3 + vhash(i, 4, 4) * 0.3;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const young = detail && i % 4 === 1;
    const L = young ? 2.3 : 3.3 + vhash(i, 2, 2) * 0.6;
    const lift = young ? 1.2 : 0.55;
    const droop = young ? 0.4 : 1.9 + vhash(i, 7, 1) * 0.6;
    const sx = -dz;
    const sz = dx;
    // Spine: rises then arches down.
    const spine = [];
    for (let k = 0; k <= K; k++) {
      const s = k / K;
      spine.push([top[0] + dx * L * s, top[1] + 0.25 + lift * Math.sin(s * Math.PI * 0.6) - droop * s * s, top[2] + dz * L * s]);
    }
    for (let k = 0; k < K; k++) {
      const p0 = spine[k];
      const p1 = spine[k + 1];
      const s = (k + 0.5) / K;
      const w = (detail ? 0.78 : 0.6) * Math.sin(Math.min(1, s * 1.15) * Math.PI) + 0.1;
      const hang = 0.22 + s * 0.25;
      const g = k === K - 1 ? leafTip : k % 2 ? leafA : leafB;
      // Close up every stretch of the spine carries a few slender leaflets with air between them.
      const M = detail ? 3 : 1;
      for (const sd of [1, -1]) {
        for (let q = 0; q < M; q++) {
          const on = (t) => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t];
          const a0 = on(q / M);
          const a1 = on(detail ? (q + 0.62) / M : 1);
          const mid = on(detail ? (q + 1.5) / M : 0.5);
          const ww = w * (detail ? 0.9 + 0.2 * vhash(i, k * 3 + q, sd) : 1);
          const tip = [mid[0] + sx * sd * ww + dx * 0.12, mid[1] - hang * ww, mid[2] + sz * sd * ww + dz * 0.12];
          // Leaflet, both faces.
          b.tri(a0, tip, a1, g);
          b.tri(a0, a1, tip, g);
        }
      }
      if (detail) {
        // Thin stem along the spine.
        const o = [sx * 0.03, 0, sz * 0.03];
        b.quad([p0[0] - o[0], p0[1], p0[2] - o[2]], [p0[0] + o[0], p0[1], p0[2] + o[2]], [p1[0] + o[0], p1[1], p1[2] + o[2]], [p1[0] - o[0], p1[1], p1[2] - o[2]], stem);
      }
    }
  }
  if (detail) {
    const coco = new THREE.IcosahedronGeometry(0.15, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      b.addGeometry(coco, new THREE.Matrix4().makeTranslation(top[0] + Math.cos(a) * 0.22, top[1] - 0.2, Math.sin(a) * 0.22), col('#4f3a24'));
    }
  }
  return b.build();
}

function treeGeo(detail = true) {
  const b = new MeshBuilder();
  const bark = col('#4e3d30');
  b.cylinder(0, 0, 0, 0.13, 0.22, 2.7, detail ? 7 : 4, bark);
  const c = [0, 4.15, 0];
  if (!detail) {
    foliage(b, crownLumps(c, 2.0, 1.55, 5, 0.85, 1.2, 3), c, 2.0, 1.6, LEAF, 3, true);
    return b.build();
  }
  // A few limbs into the crown.
  for (const [a, tilt, len] of [[0.4, 0.6, 1.3], [2.5, 0.7, 1.2], [4.4, 0.55, 1.1]]) {
    const m = new THREE.Matrix4().makeTranslation(0, 2.5, 0);
    m.multiply(new THREE.Matrix4().makeRotationY(a));
    m.multiply(new THREE.Matrix4().makeRotationZ(tilt));
    m.multiply(new THREE.Matrix4().makeTranslation(0, len / 2, 0));
    b.addGeometry(new THREE.CylinderGeometry(0.05, 0.09, len, 5, 1), m, bark);
  }
  foliage(b, crownLumps(c, 2.0, 1.55, 8, 0.78, 1.15, 3), c, 2.0, 1.6, LEAF, 3);
  return b.build();
}

/** A plane tree (chenar): a tall trunk with pale flaking bark and a high, wide crown. */
function chenarGeo(detail = true) {
  const b = new MeshBuilder();
  const bark = col('#a59a84');
  const patch = [col('#cfc7b0'), col('#7f7763'), col('#b8ae96')];
  const segs = detail ? 5 : 1;
  const H = 4.4;
  for (let i = 0; i < segs; i++) {
    const r = (t) => 0.27 - t * 0.12;
    b.cylinder(0, (i * H) / segs, 0, r((i + 1) / segs), r(i / segs), H / segs, detail ? 8 : 5, bark, detail ? { open: true, rotY: i * 0.7, colorFn: (p0) => (vhash(p0[0] * 9 + i, p0[1] * 3, p0[2] * 9) > 0.55 ? patch[Math.floor(vhash(i, p0[2] * 7, p0[0] * 5) * 3) % 3] : bark) } : {});
  }
  const c = [0, 6.3, 0];
  const pal = ['#2f5522', '#4f7f34', '#86ab4e'];
  if (!detail) {
    foliage(b, crownLumps(c, 2.5, 2.1, 5, 1.05, 1.5, 11), c, 2.5, 2.1, pal, 11, true);
    return b.build();
  }
  for (const [a, tilt, len] of [[0.2, 0.55, 2.0], [2.2, 0.65, 1.9], [4.1, 0.5, 2.1]]) {
    const m = new THREE.Matrix4().makeTranslation(0, H - 0.3, 0);
    m.multiply(new THREE.Matrix4().makeRotationY(a));
    m.multiply(new THREE.Matrix4().makeRotationZ(tilt));
    m.multiply(new THREE.Matrix4().makeTranslation(0, len / 2, 0));
    b.addGeometry(new THREE.CylinderGeometry(0.06, 0.12, len, 5, 1), m, patch[0]);
  }
  foliage(b, crownLumps(c, 2.5, 2.1, 8, 0.95, 1.4, 11), c, 2.5, 2.1, pal, 11);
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

function rockGeo() {
  const b = new MeshBuilder();
  b.addGeometry(new THREE.DodecahedronGeometry(1, 0), new THREE.Matrix4().compose(new THREE.Vector3(0, 0.3, 0), new THREE.Quaternion(), new THREE.Vector3(1.2, 0.8, 1)), col('#8b8578'));
  return b.build();
}

/**
 * Type table: parts (geometry + material key), LOD distance factor, collider and breakability.
 * Colliders are created per instance and registered with the physics world.
 */
function makeTypes(mats) {
  return {
    lamp: { parts: [{ geo: lampGeo(), mat: mats.props, shadow: true }, { geo: lampBulbGeo(), mat: mats.lamps }, { geo: poolGeo(), mat: mats.lightPool, nightOnly: true }, { geo: beamGeometry([{ x: 0, y: 6.8, z: 2.1, r0: 0.16, r1: 2.7, len: 6.6, color: [1, 0.74, 0.44] }], true), mat: mats.beams, nightOnly: true, beam: true }], lod: 1.0, collider: { circle: 0.16, h: 7 }, breakSpeed: 13, glow: [0, 6.75, 2.1] },
    palm: { parts: [{ geo: palmGeo(true), mat: mats.leaves, shadow: true }], far: [{ geo: palmGeo(false), mat: mats.leaves }], lod: 0.45, farLod: 2.2, collider: { circle: 0.28, h: 8 } },
    tree: { parts: [{ geo: treeGeo(true), mat: mats.leaves, shadow: true }], far: [{ geo: treeGeo(false), mat: mats.leaves }], lod: 0.55, farLod: 1.6, collider: { circle: 0.3, h: 6 } },
    chenar: { parts: [{ geo: chenarGeo(true), mat: mats.leaves, shadow: true }], far: [{ geo: chenarGeo(false), mat: mats.leaves }], lod: 0.55, farLod: 1.8, collider: { circle: 0.34, h: 8 } },
    cypress: { parts: [{ geo: cypressGeo(true), mat: mats.leaves, shadow: true }], far: [{ geo: cypressGeo(false), mat: mats.leaves }], lod: 0.55, farLod: 1.8, collider: { circle: 0.45, h: 7 } },
    bush: { parts: [{ geo: bushGeo(), mat: mats.leaves }], lod: 0.6 },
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
    rock: { parts: [{ geo: rockGeo(), mat: mats.props }], lod: 0.9, collider: { circle: 1.0, h: 0.9, stops: true } },
  };
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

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
    // Street furniture never lands on a roundabout's ring or in the canal.
    if (!opts.force && (roundaboutAt(x, z, 0.8) || squareAt(x, z, 0.4) === 'ring' || (inCanal(x, z) && !bridgeAt(x, z)))) return null;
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
    for (const type in this.meshes) {
      const T = this.types[type];
      const M = this.meshes[type];
      const recs = this.items[type];
      const nearD = quality.propDistance * T.lod;
      const farD = T.far ? quality.propDistance * (T.farLod || 2) : 0;
      const n2 = nearD * nearD;
      const f2 = Math.min(farD, quality.drawDistance) ** 2;
      let cn = 0;
      let cf = 0;
      for (let i = 0; i < recs.length; i++) {
        const r = recs[i];
        if (r.broken) continue;
        const d2 = (r.x - cx) * (r.x - cx) + (r.z - cz) * (r.z - cz);
        if (d2 < n2) {
          for (const m of M.near) {
            m.instanceMatrix.array.set(r.matrix, cn * 16);
            if (m.userData.tint && r.color) m.instanceColor.setXYZ(cn, r.color.r, r.color.g, r.color.b);
          }
          cn++;
        } else if (d2 < f2) {
          for (const m of M.far) m.instanceMatrix.array.set(r.matrix, cf * 16);
          cf++;
        }
      }
      const send = (attr, n) => {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, Math.max(1, n) * attr.itemSize);
      };
      for (const m of M.near) {
        send(m.instanceMatrix, cn);
        if (m.instanceColor) send(m.instanceColor, cn);
        m.count = cn;
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.visible = cn > 0 && (!m.userData.nightOnly || night > 0.12) && (!m.userData.beam || (quality.beams && night > 0.3));
      }
      for (const m of M.far) {
        send(m.instanceMatrix, cf);
        m.count = cf;
        m.instanceMatrix.needsUpdate = true;
        m.visible = cf > 0;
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
