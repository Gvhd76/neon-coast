import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MeshBuilder, col } from '../world/MeshBuilder.js';
import { paintHome, artUV, Television } from './paint.js';
import { PLOT, F0, F1, TOP, IN, FLAT, STAIR, STEPS, SLABS, DOORS, WINDOWS, stepTop } from './plan.js';

// The hall, the stairs and the flat of the player: everything one sees behind the green door. A few
// meshes, one per material, which exist only while somebody is inside. The rooms light themselves:
// by day from the windows, at night from a lamp in each ceiling, darker in the corners.

const HALL_Z1 = 137.6;
const UNIT = { wood: 1.1, parquet: 1.7, stone: 0.8, tile: 0.4, cloth: 0.35, art: 1, plain: 1 }; // metres per picture

const V = new THREE.Vector3();
const N = new THREE.Vector3();
const M = new THREE.Matrix4();
const NM = new THREE.Matrix3();
const ROUND = new Map();

/** Collects the pieces of the flat, one builder per material. */
class Kit {
  constructor() {
    this.parts = {};
    this.lo = [-99, -99, -99];
    this.hi = [99, 99, 99];
  }

  of(mat) {
    return (this.parts[mat] ||= new MeshBuilder({ uv: true, extra: { aLo: 3, aHi: 3 } }));
  }

  /** What follows stands in this box: its corners are darker, its lamp hangs in the middle. */
  room(x0, x1, z0, z1, y0, y1) {
    this.lo = [x0, y0, z0];
    this.hi = [x1, y1, z1];
  }

  get extra() {
    return { aLo: this.lo, aHi: this.hi };
  }

  quad(mat, a, b, c, d, color, uvs) {
    this.of(mat).quad(a, b, c, d, col(color), uvs, this.extra);
  }

  /** A shape with soft edges; textures are laid on from the side each face looks to. */
  shape(mat, geo, m, color, along = 1) {
    const B = this.of(mat);
    const c = col(color);
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position;
    const Q = g.attributes.normal;
    const U = UNIT[mat];
    NM.getNormalMatrix(m);
    for (let i = 0; i < P.count; i++) {
      V.fromBufferAttribute(P, i).applyMatrix4(m);
      N.fromBufferAttribute(Q, i).applyMatrix3(NM).normalize();
      const p = [V.x, V.y, V.z];
      const n = [Math.abs(N.x), Math.abs(N.y), Math.abs(N.z)];
      const k = n[0] > n[1] && n[0] > n[2] ? 0 : n[1] > n[2] ? 1 : 2;
      const [a, b] = [0, 1, 2].filter((q) => q !== k);
      const v = a === along ? a : b;
      B._vert(p, [N.x, N.y, N.z], c, [p[v === a ? b : a] / U, p[v] / U], this.extra);
    }
  }

  /** A box with rounded edges: middle (x, z), its bottom at y. */
  box(mat, x, y, z, w, h, d, color, { r = 0.012, turn = 0, tilt = 0 } = {}) {
    r = Math.min(r, w * 0.49, h * 0.49, d * 0.49);
    const key = `${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${r.toFixed(3)}`;
    if (!ROUND.has(key)) ROUND.set(key, r < 0.0085 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, r > 0.04 ? 3 : 1, r));
    M.makeRotationFromEuler(new THREE.Euler(tilt, turn, 0, 'YXZ')).setPosition(x, y + h / 2, z);
    this.shape(mat, ROUND.get(key), M, color, w > h && w > d ? 0 : d > h ? 2 : 1);
  }

  /** Something turned on a lathe: profile [[radius, height], ...] from the bottom up. */
  turned(mat, x, y, z, profile, color, seg = 16) {
    const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg);
    this.shape(mat, g, M.makeTranslation(x, y, z), color);
    g.dispose();
  }

  tube(mat, x, y, z, r, h, color, seg = 12, r1 = r) {
    this.turned(mat, x, y, z, [[0.0001, 0], [r, 0], [r, 0.0005], [r1, h - 0.0005], [r1, h], [0.0001, h]], color, seg);
  }

  /** A straight bar from a to b. */
  bar(mat, a, b, w, h, color) {
    const A = new THREE.Vector3(...a);
    const D = new THREE.Vector3(...b).sub(A);
    const len = D.length();
    const g = new THREE.BoxGeometry(w, h, len);
    M.lookAt(D, V.set(0, 0, 0), THREE.Object3D.DEFAULT_UP).setPosition(A.addScaledVector(D, 0.5));
    this.shape(mat, g, M, color, 2);
    g.dispose();
  }

  /** Part of a wall. side: which way it lies ('x0' ... 'z1'); it looks into the room. */
  face(mat, side, at, a0, a1, y0, y1, color, uv = null) {
    if (a1 - a0 < 1e-3 || y1 - y0 < 1e-3) return;
    const flip = side === 'x0' || side === 'z1';
    const [l, r] = flip ? [a1, a0] : [a0, a1];
    const p = (a, y) => (side[0] === 'x' ? [at, y, a] : [a, y, at]);
    const U = UNIT[mat];
    const uvs = uv
      ? [[uv.u0, uv.v0], [uv.u1, uv.v0], [uv.u1, uv.v1], [uv.u0, uv.v1]]
      : [[l / U, y0 / U], [r / U, y0 / U], [r / U, y1 / U], [l / U, y1 / U]];
    this.quad(mat, p(l, y0), p(r, y0), p(r, y1), p(l, y1), color, uvs);
  }

  /** A wall with holes { a, b, y0, y1, deep } in it, in bands [mat, color, y0, y1]. */
  wall(side, at, a0, a1, bands, holes = [], frame = '#e9e5da') {
    const out = side[1] === '1' ? 1 : -1;
    for (const [mat, color, y0, y1] of bands) {
      let a = a0;
      for (const o of [...holes].sort((p, q) => p.a - q.a)) {
        this.face(mat, side, at, a, o.a, y0, y1, color);
        this.face(mat, side, at, o.a, o.b, y0, Math.min(y1, o.y0), color);
        this.face(mat, side, at, o.a, o.b, Math.max(y0, o.y1), y1, color);
        a = o.b;
      }
      this.face(mat, side, at, a, a1, y0, y1, color);
    }
    // The thickness of the wall in the holes.
    for (const o of holes) {
      const e = at + out * (o.deep || 0.15);
      const p = (a, y, d) => (side[0] === 'x' ? [d, y, a] : [a, y, d]);
      const q = (...c) => (this.quad('plain', c[0], c[1], c[2], c[3], frame), this.quad('plain', c[3], c[2], c[1], c[0], frame));
      q(p(o.a, o.y0, at), p(o.a, o.y0, e), p(o.a, o.y1, e), p(o.a, o.y1, at));
      q(p(o.b, o.y0, at), p(o.b, o.y0, e), p(o.b, o.y1, e), p(o.b, o.y1, at));
      q(p(o.a, o.y1, at), p(o.b, o.y1, at), p(o.b, o.y1, e), p(o.a, o.y1, e));
      if (o.sill !== false) q(p(o.a, o.y0, at), p(o.b, o.y0, at), p(o.b, o.y0, e), p(o.a, o.y0, e));
    }
  }

  floor(mat, x0, x1, z0, z1, y, color) {
    const U = UNIT[mat];
    this.quad(mat, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color, [[x0 / U, z1 / U], [x1 / U, z1 / U], [x1 / U, z0 / U], [x0 / U, z0 / U]]);
  }

  ceiling(x0, x1, z0, z1, y, color = '#f4f2ec') {
    this.quad('plain', [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color);
  }

  /** A picture lying on the floor; long: its long side runs along x. */
  rug(id, x, z, w, d, y, long) {
    const u = artUV(id);
    const q = [[u.u0, u.v0], [u.u1, u.v0], [u.u1, u.v1], [u.u0, u.v1]];
    if (long) q.unshift(q.pop());
    const [a, b, c, e] = [[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]];
    this.quad('art', a, b, c, e, '#ffffff', q);
  }

  /** A framed picture on a wall. */
  picture(id, side, at, a, y, w, h, frame = '#5a3a20') {
    const s = side[1] === '1' ? -1 : 1;
    const x = side[0] === 'x';
    if (frame) this.box('wood', x ? at + s * 0.015 : a, y - 0.035, x ? a : at + s * 0.015, x ? 0.03 : w + 0.07, h + 0.07, x ? w + 0.07 : 0.03, frame, { r: 0.008 });
    this.face('art', side, at + s * 0.034, a - w / 2, a + w / 2, y, y + h, '#ffffff', artUV(id));
  }
}

const LIME = '#efe9dc';
const SKIRT = '#c9c2b4';

/** The walls of a room upstairs: skirting and paint. */
const papered = (color, top = TOP) => [['plain', SKIRT, F1, F1 + 0.09], ['plain', color, F1 + 0.09, top]];

function stairwell(K) {
  const { x0, x1, z0 } = IN;
  const z1 = HALL_Z1;
  const D = DOORS;
  const W = WINDOWS.landing;
  const under = F1 - 0.2;
  // Ground floor: stone up to the elbow, paint above.
  K.room(x0, x1, z0, z1, F0, under);
  const low = [['stone', '#cfc6b6', F0, F0 + 1.15], ['plain', '#8a7a62', F0 + 1.15, F0 + 1.19], ['plain', LIME, F0 + 1.19, under]];
  K.wall('x0', x0, z0, z1, low);
  K.wall('z0', z0, x0, x1, low);
  K.wall('z1', z1, x0, x1, low);
  K.wall('x1', x1, z0, z1, low, [{ a: D.street.z0, b: D.street.z1, y0: F0, y1: F0 + D.street.h, deep: 0.06, sill: false }]);
  K.floor('stone', x0, x1, z0, z1, F0, '#ffffff');
  // The street door from inside: green iron with panes over it.
  const dm = (D.street.z0 + D.street.z1) / 2;
  for (const s of [-1, 1]) {
    K.box('plain', x1 + 0.05, F0, dm + s * 0.425, 0.05, D.street.h, 0.84, '#1f6b3a');
    K.box('plain', x1 + 0.02, F0 + 0.15, dm + s * 0.425, 0.03, 0.85, 0.6, '#2f8a50');
    K.face('glass', 'x1', x1 + 0.022, dm + s * 0.425 - 0.28, dm + s * 0.425 + 0.28, F0 + 1.15, F0 + 2.25, '#cfe4ea');
    for (let i = 0; i < 3; i++) K.box('plain', x1 + 0.012, F0 + 1.15, dm + s * 0.425 - 0.19 + i * 0.19, 0.014, 1.1, 0.014, '#1a5730', { r: 0.003 });
  }
  K.box('plain', x1 - 0.02, F0 + 1.02, dm + 0.06, 0.05, 0.04, 0.13, '#e0b84a');
  K.box('plain', x1 - 0.01, F0 + D.street.h, dm, 0.04, 0.08, 1.86, '#d9cfba');
  K.box('cloth', x1 - 0.6, F0, dm, 0.75, 0.018, 1.25, '#5b4636');
  // Letter boxes at the foot of the upper flight, and the house rules.
  K.box('plain', 8.09, F0 + 0.75, 132.25, 0.18, 0.85, 1.15, '#8d959c');
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    K.box('plain', 8.185, F0 + 0.79 + j * 0.27, 131.83 + i * 0.28, 0.02, 0.24, 0.25, '#b9c0c6', { r: 0.006 });
    K.box('plain', 8.198, F0 + 0.95 + j * 0.27, 131.83 + i * 0.28, 0.008, 0.015, 0.13, '#30353a', { r: 0.002 });
  }
  K.picture('notice', 'z0', z0, 10.2, F0 + 1.35, 0.42, 0.56, '#caa46a');
  // A tall plant in a pot.
  plant(K, 13.25, F0, 132, 1.5);
  // The lift nobody has ever seen working.
  K.box('plain', x0 + 0.03, F0, 136.15, 0.06, 2.2, 1.3, '#6d747b');
  for (const s of [-1, 1]) K.box('plain', x0 + 0.065, F0 + 0.03, 136.15 + s * 0.27, 0.03, 2.05, 0.52, '#a3abb2', { r: 0.004 });
  K.box('plain', x0 + 0.03, F0 + 1.05, 137.1, 0.03, 0.16, 0.09, '#d5dade');
  K.box('neon', x0 + 0.05, F0 + 1.12, 137.1, 0.01, 0.03, 0.03, '#ff5a3a', { r: 0.004 });
  K.face('art', 'x0', x0 + 0.09, 135.87, 136.43, F0 + 1.3, F0 + 1.67, '#ffffff', artUV('lift'));
  // The door to the store rooms.
  K.box('wood', 6.4, F0, z1 - 0.03, 0.98, 2.12, 0.05, '#6a4a30');
  K.box('wood', 6.4, F0, z1 - 0.06, 0.86, 2.05, 0.04, '#8a6242');
  K.box('plain', 6.74, F0 + 1, z1 - 0.1, 0.11, 0.03, 0.04, '#c9cdd2');
  lampDisc(K, 10.8, under, 134.6, 0.24);
  lampDisc(K, 5.4, under, 136.15, 0.16);

  // The floors over it.
  for (const s of SLABS.slice(0, 2)) {
    K.ceiling(s.x0, s.x1, s.z0, s.z1, s.y0);
  }
  // Steps: stone treads, a dark edge.
  K.room(x0, x1, z0, z1, F0, TOP);
  for (const s of STEPS) {
    const back = stepTop(s.k - 1);
    K.floor('stone', s.x0, s.x1, s.z0, s.z1, s.top, '#f2eee6');
    if (s.k < 12) {
      K.face('stone', 'x0', s.x1, s.z0, s.z1, back, s.top, '#d8d1c4');
      K.box('plain', s.x1 - 0.02, s.top - 0.004, (s.z0 + s.z1) / 2, 0.035, 0.008, s.z1 - s.z0 - 0.06, '#4a453e', { r: 0.002 });
      K.face('plain', 'z0', s.z1 + 0.08, s.x0, s.x1, F0, s.top, '#e4dccb');
      K.floor('stone', s.x0, s.x1, s.z1, s.z1 + 0.08, s.top, '#d8d1c4');
    } else if (s.k > 12) {
      K.face('stone', 'x1', s.x0, s.z0, s.z1, back, s.top, '#d8d1c4');
      K.box('plain', s.x0 + 0.02, s.top - 0.004, (s.z0 + s.z1) / 2, 0.035, 0.008, s.z1 - s.z0 - 0.06, '#4a453e', { r: 0.002 });
      K.face('plain', 'z0', s.z1, s.x0, s.x1, F0, s.top, '#e4dccb');
    } else {
      K.face('stone', 'x0', s.x1, STAIR.mid, s.z1, back, s.top, '#d8d1c4');
      K.face('plain', 'z0', s.z1 + 0.08, s.x0, s.x1, F0, s.top, '#e4dccb');
      K.floor('stone', s.x0, s.x1, s.z1, s.z1 + 0.08, s.top, '#d8d1c4');
    }
  }
  K.face('plain', 'x0', STAIR.x, z0, STAIR.mid, F0, F1, '#e4dccb');
  // Hand rails.
  const rail = (a, b, n) => {
    K.bar('wood', a, b, 0.055, 0.05, '#7a4a28');
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      K.tube('plain', a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - 0.92, a[2] + (b[2] - a[2]) * k, 0.011, 0.92, '#2c2f33', 6);
    }
  };
  const zo = STAIR.z1 + 0.04;
  rail([STAIR.x - 0.05, F0 + 1.05, zo], [STAIR.land, stepTop(12) + 0.92, zo], 11);
  rail([STAIR.land, stepTop(12) + 0.92, zo], [x0 + 0.05, stepTop(12) + 0.92, zo], 6);
  rail([STAIR.land + 0.1, stepTop(12) + 1.05, STAIR.mid - 0.02], [STAIR.x + 0.02, F1 + 0.95, STAIR.mid - 0.02], 11);
  rail([STAIR.x + 0.04, F1 + 0.95, STAIR.mid], [STAIR.x + 0.04, F1 + 0.95, STAIR.z1 + 0.06], 5);
  rail([STAIR.x + 0.04, F1 + 0.95, STAIR.z1 + 0.06], [x0 + 0.04, F1 + 0.95, STAIR.z1 + 0.06], 16);

  // The landing upstairs.
  K.room(x0, x1, z0, z1, F1, TOP);
  const high = [['stone', '#cfc6b6', F1, F1 + 1.15], ['plain', '#8a7a62', F1 + 1.15, F1 + 1.19], ['plain', LIME, F1 + 1.19, TOP]];
  K.wall('x0', x0, z0, z1, [['plain', LIME, under, F1], ...high]);
  K.wall('z0', z0, x0, x1, [['plain', LIME, under, F1], ...high]);
  K.wall('x1', x1, z0, z1, high, [{ a: W.z0, b: W.z1, y0: F1 + W.y0, y1: F1 + W.y1, deep: 0.2 }]);
  K.wall('z1', z1, x0, x1, high, [{ a: D.flat.x0, b: D.flat.x1, y0: F1, y1: F1 + D.flat.h, deep: 0.15, sill: false }], '#6a4a30');
  for (const s of SLABS.slice(0, 2)) K.floor('stone', s.x0, s.x1, s.z0, s.z1, F1, '#ffffff');
  K.face('plain', 'x1', STAIR.x, STAIR.mid, STAIR.z1 + 0.1, under, F1, '#d8d1c4');
  K.face('plain', 'z1', STAIR.z1 + 0.1, x0, STAIR.x, under, F1, '#d8d1c4');
  K.floor('stone', D.flat.x0, D.flat.x1, HALL_Z1, FLAT.z0, F1, '#d8d1c4');
  K.ceiling(x0, x1, z0, z1, TOP);
  windowFrame(K, W);
  frame(K, 'z', z1 - 0.012, D.flat, '#6a4a30');
  // The neighbours: a door, a mat, slippers.
  K.box('wood', x0 + 0.03, F1, 136, 0.05, 2.1, 1.0, '#5a3a22');
  K.box('wood', x0 + 0.06, F1, 136, 0.04, 2.03, 0.88, '#7a4a2a');
  K.box('plain', x0 + 0.1, F1 + 1, 135.65, 0.04, 0.03, 0.1, '#d8b45a');
  K.box('cloth', x0 + 0.5, F1, 136, 0.5, 0.015, 0.8, '#7c2a22');
  K.box('cloth', 9.4, F1, 137.2, 0.85, 0.018, 0.5, '#3f5a48');
  K.face('art', 'z1', z1 - 0.012, 10.25, 10.51, F1 + 1.5, F1 + 1.76, '#ffffff', artUV('one'));
  K.box('plain', 8.7, F1 + 1.25, z1 - 0.015, 0.05, 0.08, 0.02, '#f2f2ee');
  plant(K, 13.3, F1, 137.15, 1.1);
  lampDisc(K, 8.4, TOP, 134.6, 0.24);
}

function lampDisc(K, x, y, z, r) {
  K.turned('neon', x, y - 0.07, z, [[0.0001, 0], [r * 0.7, 0.004], [r * 0.95, 0.03], [r, 0.07]], '#fff0d0', 20);
}

/** Leaves of a rubber plant on a stem in a glazed pot. */
function plant(K, x, y, z, h) {
  K.turned('plain', x, y, z, [[0.0001, 0], [0.15, 0], [0.21, 0.3], [0.23, 0.32], [0.2, 0.33], [0.0001, 0.3]], '#2f6f86', 18);
  K.tube('plain', x, y + 0.3, z, 0.014, h - 0.45, '#5a4a30', 6);
  const g = new THREE.SphereGeometry(1, 8, 6);
  const n = Math.round(h * 13);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const k = i / n;
    const up = y + 0.38 + (h - 0.45) * k;
    const reach = 0.24 - k * 0.12;
    M.makeRotationFromEuler(new THREE.Euler(0, -a, 0.55 + k * 0.5, 'YXZ'));
    M.scale(V.set(0.17 - k * 0.05, 0.007, 0.075 - k * 0.02)).setPosition(x + Math.cos(a) * reach, up + 0.08, z + Math.sin(a) * reach);
    K.shape('plain', g, M, i % 3 ? '#2f6a35' : '#437f3d');
  }
  g.dispose();
}

/** The frame round a door in a wall along x ('z'). */
function frame(K, axis, at, d, color) {
  const y = F1;
  for (const x of [d.x0 - 0.035, d.x1 + 0.035]) K.box('wood', x, y, at, 0.07, d.h + 0.07, 0.03, color, { r: 0.006 });
  K.box('wood', (d.x0 + d.x1) / 2, y + d.h, at, d.x1 - d.x0 + 0.14, 0.07, 0.03, color, { r: 0.006 });
}

/** White frame, bars, glass and a sill of stone. */
function windowFrame(K, w) {
  const x = IN.x1 + 0.12;
  const zm = (w.z0 + w.z1) / 2;
  const y0 = F1 + w.y0;
  const y1 = F1 + w.y1;
  const c = '#f3f3ef';
  for (const z of [w.z0 + 0.03, w.z1 - 0.03]) K.box('plain', x, y0, z, 0.06, y1 - y0, 0.06, c, { r: 0.006 });
  K.box('plain', x, y0, zm, 0.05, y1 - y0, 0.05, c, { r: 0.006 });
  for (const y of [y0, y1 - 0.06, y0 + (y1 - y0) * 0.72]) K.box('plain', x, y, zm, 0.06, 0.055, w.z1 - w.z0, c, { r: 0.006 });
  K.box('stone', IN.x1 - 0.02, y0 - 0.035, zm, 0.2, 0.035, w.z1 - w.z0 + 0.16, '#ffffff', { r: 0.008 });
  K.face('glass', 'x1', x, w.z0, w.z1, y0, y1, '#bcd6de');
}

/** Curtains on a rail: cloth in folds at both sides, net across the middle. */
function curtains(K, w, color, wide = 0.55) {
  const x = IN.x1 - 0.13;
  const top = F1 + w.y1 + 0.2;
  const foot = F1 + 0.04;
  K.box('plain', x, top, (w.z0 + w.z1) / 2, 0.03, 0.03, w.z1 - w.z0 + 1.1, '#b08a4a');
  const cloth = (mat, a, b, folds, deep, y0, c) => {
    const n = folds * 6;
    const p = (i) => [x + Math.sin((i / 6) * Math.PI * 2) * deep, a + ((b - a) * i) / n];
    for (let i = 0; i < n; i++) {
      const [xa, za] = p(i);
      const [xb, zb] = p(i + 1);
      const s = 0.82 + 0.18 * Math.cos(((i + 0.5) / 6) * Math.PI * 2);
      const cc = new THREE.Color(c).multiplyScalar(s);
      const uv = [[za * 3, y0 * 3], [zb * 3, y0 * 3], [zb * 3, top * 3], [za * 3, top * 3]];
      twoSided(K, mat, [xa, y0, za], [xb, y0, zb], [xb, top, zb], [xa, top, za], cc, uv);
    }
  };
  cloth('cloth', w.z0 - 0.45, w.z0 - 0.45 + wide, 6, 0.035, foot, color);
  cloth('cloth', w.z1 + 0.45 - wide, w.z1 + 0.45, 6, 0.035, foot, color);
  cloth('net', w.z0 - 0.45 + wide, w.z1 + 0.45 - wide, 14, 0.02, F1 + w.y0 - 0.25, '#ffffff');
}
function twoSided(K, mat, a, b, c, d, color, uv) {
  K.of(mat).quad(a, b, c, d, color, uv, K.extra);
  K.of(mat).quad(b, a, d, c, color, uv && [uv[1], uv[0], uv[3], uv[2]], K.extra);
}

function radiator(K, z, w = 1.2) {
  for (let i = 0; i < w / 0.08; i++) K.box('plain', IN.x1 - 0.07, F1 + 0.12, z - w / 2 + 0.04 + i * 0.08, 0.09, 0.5, 0.066, '#f1efe9', { r: 0.02 });
}

function living(K) {
  const { x0, x1 } = IN;
  const { z0, mid } = FLAT;
  const D = DOORS;
  const W = WINDOWS.living;
  K.room(x0, x1, z0, mid, F1, TOP);
  const paint = papered('#eadfc8');
  K.wall('x1', x1, z0, mid, paint, [{ a: W.z0, b: W.z1, y0: F1 + W.y0, y1: F1 + W.y1, deep: 0.2 }]);
  K.wall('z0', z0, x0, x1, paint, [{ a: D.flat.x0, b: D.flat.x1, y0: F1, y1: F1 + D.flat.h, deep: 0.001, sill: false }]);
  K.wall('z1', mid, x0, x1, paint, [D.bath, D.bed].map((d) => ({ a: d.x0, b: d.x1, y0: F1, y1: F1 + d.h, deep: 0.15, sill: false })), '#f1ede4');
  K.wall('x0', x0, z0, mid, [['plain', SKIRT, F1, F1 + 0.09], ['tile', '#dfe9e6', F1 + 0.09, F1 + 2.1], ['plain', '#eadfc8', F1 + 2.1, TOP]]);
  K.floor('parquet', 6.55, x1, z0, mid, F1, '#d9ab78');
  K.floor('tile', x0, 6.55, z0, mid, F1, '#d9cfc0');
  K.box('wood', 6.55, F1 - 0.006, (z0 + mid) / 2, 0.04, 0.012, mid - z0, '#6a4a30', { r: 0.002 });
  for (const d of [D.bath, D.bed]) K.floor('stone', d.x0, d.x1, mid, FLAT.bed, F1, '#e4dccb');
  K.ceiling(x0, x1, z0, mid, TOP);
  // A cornice of plaster.
  for (const [y, d] of [[0.06, 0.11], [0.12, 0.05]]) {
    K.box('plain', (x0 + x1) / 2, TOP - y, z0 + d / 2, x1 - x0, 0.06, d, '#f7f4ec');
    K.box('plain', (x0 + x1) / 2, TOP - y, mid - d / 2, x1 - x0, 0.06, d, '#f7f4ec');
    K.box('plain', x1 - d / 2, TOP - y, (z0 + mid) / 2, d, 0.06, mid - z0, '#f7f4ec');
  }
  frame(K, 'z', z0 + 0.012, D.flat, '#6a4a30');
  frame(K, 'z', mid - 0.012, D.bath, '#f7f4ec');
  frame(K, 'z', mid - 0.012, D.bed, '#f7f4ec');
  windowFrame(K, W);
  curtains(K, W, '#7a2b30');
  radiator(K, 140.8, 1.6);

  // The carpet, and what stands on it.
  K.rug('carpet', 11.75, 140.75, 3.7, 2.5, F1 + 0.014, true);
  sofa(K, 11.775, 138.33, 2.5);
  K.box('wood', 11.8, F1 + 0.36, 140.8, 1.45, 0.045, 0.68, '#6b4226', { r: 0.015 });
  K.box('wood', 11.8, F1 + 0.12, 140.8, 1.25, 0.03, 0.5, '#6b4226');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box('wood', 11.8 + sx * 0.65, F1, 140.8 + sz * 0.27, 0.055, 0.37, 0.055, '#5a361e');
  teaSet(K, 11.75, F1 + 0.405, 140.8);
  // Fruit: pomegranates and oranges.
  K.turned('plain', 12.25, F1 + 0.405, 140.8, [[0.0001, 0], [0.06, 0], [0.13, 0.06], [0.15, 0.075], [0.12, 0.065], [0.0001, 0.02]], '#2f6f86', 18);
  for (const [dx, dz, c, r] of [[0.05, 0.02, '#a3222a', 0.044], [-0.05, 0.04, '#e58a1f', 0.04], [0, -0.05, '#a3222a', 0.044], [0.01, 0.01, '#e58a1f', 0.04]]) {
    const g = new THREE.SphereGeometry(r, 12, 9);
    K.shape('plain', g, M.makeTranslation(12.25 + dx, F1 + 0.47 + (dx === 0.01 ? 0.05 : 0), 140.8 + dz), c);
    g.dispose();
  }

  // Television on its cabinet, shelves beside it.
  K.box('wood', 11.7, F1 + 0.08, 143.36, 2.6, 0.4, 0.42, '#5d3a22');
  for (let i = 0; i < 4; i++) {
    K.box('wood', 10.73 + i * 0.647, F1 + 0.11, 143.14, 0.62, 0.34, 0.02, '#7a4e2e', { r: 0.006 });
    K.tube('plain', 10.73 + i * 0.647, F1 + 0.27, 143.12, 0.012, 0.02, '#d8b45a', 8);
  }
  for (const x of [10.5, 12.9]) K.box('wood', x, F1, 143.36, 0.06, 0.09, 0.36, '#3f2716');
  K.box('plain', 11.7, F1 + 0.6, 143.42, 1.52, 0.89, 0.05, '#101214', { r: 0.012 });
  K.box('plain', 11.7, F1 + 0.48, 143.4, 0.08, 0.14, 0.05, '#101214');
  K.box('plain', 11.7, F1 + 0.48, 143.36, 0.6, 0.015, 0.22, '#17191c');
  K.box('wood', 9.975, F1, 143.4, 0.43, 1.9, 0.38, '#5d3a22');
  K.box('plain', 9.975, F1 + 0.06, 143.205, 0.37, 1.78, 0.012, '#2c1a0f', { r: 0.002 });
  for (let j = 0; j < 5; j++) {
    const y = F1 + 0.06 + j * 0.36;
    K.box('wood', 9.975, y, 143.19, 0.39, 0.022, 0.05, '#7a4e2e', { r: 0.004 });
    let bx = 9.8;
    for (let i = 0; bx < 10.13; i++) {
      const w = 0.026 + ((i * 7 + j * 5) % 4) * 0.008;
      K.box('plain', bx + w / 2, y + 0.022, 143.185, w - 0.003, 0.2 + ((i * 5 + j * 3) % 5) * 0.018, 0.04, ['#8e1f22', '#1f3d5c', '#c79a4b', '#2f5a3c', '#e6dcc4', '#4a2c52'][(i * 3 + j) % 6], { r: 0.003 });
      bx += w;
    }
  }
  K.picture('damavand', 'z0', z0, 11.2, F1 + 1.5, 0.96, 0.6);
  K.picture('poem', 'z0', z0, 12.55, F1 + 1.5, 0.8, 0.5, '#a9813c');
  K.picture('clock', 'z1', mid, 7.35, F1 + 1.75, 0.34, 0.34, '#3f2716');
  plant(K, 13.35, F1, 143.2, 1.5);
  // Floor lamp.
  K.tube('plain', 10.22, F1, 138.0, 0.13, 0.02, '#8a6a34', 18);
  K.tube('plain', 10.22, F1, 138.0, 0.011, 1.4, '#b08a4a', 8);
  K.turned('neon', 10.22, F1 + 1.32, 138.0, [[0.19, 0], [0.12, 0.26]], '#e8b878', 20);
  // Shoes off at the door.
  K.box('wood', 7.65, F1 + 0.05, z0 + 0.17, 1.5, 0.04, 0.3, '#7a4e2e');
  K.box('wood', 7.65, F1 + 0.38, z0 + 0.17, 1.5, 0.04, 0.3, '#7a4e2e');
  K.box('wood', 7.65, F1 + 0.75, z0 + 0.17, 1.56, 0.035, 0.32, '#7a4e2e');
  for (const x of [6.9, 8.4]) K.box('wood', x, F1, z0 + 0.17, 0.035, 0.78, 0.32, '#6b4226');
  [['#1b1b1e', 7.1], ['#f0f0ec', 7.45], ['#4a2e1c', 7.85], ['#6b4a2e', 8.15]].forEach(([c, x], i) => {
    for (const s of [-1, 1]) {
      const y = F1 + (i % 2 ? 0.42 : 0.09);
      K.box('plain', x + s * 0.055, y, z0 + 0.18, 0.085, 0.05, 0.26, c, { r: 0.022 });
      K.box('plain', x + s * 0.055, y + 0.03, z0 + 0.11, 0.08, 0.06, 0.12, c, { r: 0.022 });
    }
  });
  K.box('plain', 7.2, F1 + 0.785, z0 + 0.17, 0.05, 0.012, 0.09, '#d8b45a');
  K.turned('plain', 8.1, F1 + 0.785, z0 + 0.17, [[0.0001, 0], [0.05, 0], [0.07, 0.1], [0.035, 0.18], [0.045, 0.24]], '#2f6f86', 14);
  K.rug('runner', 9.4, 138.45, 1.0, 1.1, F1 + 0.008, false);
  chandelier(K, 8.375, 140.7);
  for (const x of [11.3, 5]) lampDisc(K, x, TOP, 140.7, 0.13);
}

function sofa(K, x, z, w) {
  const c = '#5c6f63';
  const c2 = '#6a7e71';
  K.box('cloth', x, F1 + 0.08, z, w, 0.28, 0.98, c, { r: 0.05 });
  K.box('cloth', x, F1 + 0.3, z - 0.37, w, 0.5, 0.24, c, { r: 0.09 });
  for (const s of [-1, 1]) K.box('cloth', x + s * (w / 2 - 0.12), F1 + 0.1, z, 0.24, 0.52, 0.98, c, { r: 0.08 });
  const n = 3;
  const cw = (w - 0.5) / n;
  for (let i = 0; i < n; i++) {
    const cx = x - w / 2 + 0.25 + cw * (i + 0.5);
    K.box('cloth', cx, F1 + 0.3, z + 0.12, cw - 0.015, 0.16, 0.74, c2, { r: 0.055 });
    K.box('cloth', cx, F1 + 0.42, z - 0.2, cw - 0.02, 0.42, 0.18, c2, { r: 0.07, tilt: -0.16 });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.tube('wood', x + sx * (w / 2 - 0.14), F1, z + sz * 0.38, 0.02, 0.09, '#3f2716', 8);
  // Cushions of termeh.
  for (const s of [-1, 1]) {
    K.box('cloth', x + s * 0.86, F1 + 0.44, z - 0.06, 0.42, 0.4, 0.13, '#7a1d2a', { r: 0.06, tilt: -0.3, turn: s * -0.25 });
    const u = artUV('pillow');
    const [sn, cs] = [Math.sin(s * -0.25), Math.cos(s * -0.25)];
    const at = (a, b) => {
      // (On the front of the cushion, leaning back with it.)
      const zz = 0.069 * Math.cos(0.3) - b * Math.sin(0.3);
      const yy = 0.2 + 0.069 * Math.sin(0.3) + b * Math.cos(0.3);
      return [x + s * 0.86 + a * cs + zz * sn, F1 + 0.44 + yy, z - 0.06 - a * sn + zz * cs];
    };
    K.quad('art', at(-0.15, -0.14), at(0.15, -0.14), at(0.15, 0.14), at(-0.15, 0.14), '#ffffff', [[u.u0, u.v0], [u.u1, u.v0], [u.u1, u.v1], [u.u0, u.v1]]);
  }
}

/** A tray with a pot and waisted glasses of tea. */
function teaSet(K, x, y, z) {
  K.turned('plain', x - 0.25, y, z, [[0.0001, 0.004], [0.17, 0.004], [0.2, 0.018], [0.195, 0.02], [0.165, 0.008], [0.0001, 0.008]], '#c8ccd0', 24);
  for (const [dx, dz] of [[-0.09, 0.05], [0.05, 0.09], [0.06, -0.07]]) {
    K.turned('plain', x - 0.25 + dx, y + 0.01, z + dz, [[0.0001, 0], [0.045, 0.002], [0.05, 0.01]], '#f4f1ea', 14);
    K.turned('plain', x - 0.25 + dx, y + 0.014, z + dz, [[0.0001, 0], [0.02, 0], [0.024, 0.02], [0.017, 0.045], [0.026, 0.08], [0.0001, 0.07]], '#a8481a', 14);
  }
  K.turned('plain', x + 0.02, y, z - 0.18, [[0.0001, 0], [0.04, 0], [0.055, 0.05], [0.04, 0.07], [0.0001, 0.07]], '#f4f1ea', 14);
  for (let i = 0; i < 5; i++) K.box('plain', x + 0.02 + Math.cos(i * 1.3) * 0.02, y + 0.06, z - 0.18 + Math.sin(i * 1.3) * 0.02, 0.016, 0.014, 0.016, '#ffffff', { r: 0.003, turn: i });
}

function chandelier(K, x, z) {
  K.tube('plain', x, TOP - 0.03, z, 0.07, 0.03, '#b08a4a', 16);
  K.tube('plain', x, TOP - 0.42, z, 0.01, 0.4, '#b08a4a', 6);
  K.turned('plain', x, TOP - 0.52, z, [[0.0001, 0], [0.03, 0.02], [0.05, 0.06], [0.02, 0.12]], '#b08a4a', 14);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const ex = x + Math.cos(a) * 0.34;
    const ez = z + Math.sin(a) * 0.34;
    K.bar('plain', [x, TOP - 0.46, z], [ex, TOP - 0.42, ez], 0.014, 0.014, '#b08a4a');
    K.tube('plain', ex, TOP - 0.42, ez, 0.022, 0.05, '#efe9da', 8);
    K.turned('neon', ex, TOP - 0.37, ez, [[0.0001, 0], [0.028, 0.02], [0.022, 0.05], [0.0001, 0.085]], '#ffe2a8', 10);
  }
}

function kitchen(K) {
  const x = IN.x0;
  const cab = '#7f9a8c';
  // Fridge.
  K.box('plain', x + 0.34, F1 + 0.03, 138.16, 0.66, 1.84, 0.7, '#e9ebec', { r: 0.03 });
  K.box('plain', x + 0.675, F1 + 0.62, 138.16, 0.02, 0.012, 0.69, '#a8adb0', { r: 0.002 });
  for (const [y, h] of [[0.25, 0.3], [0.75, 0.7]]) K.box('plain', x + 0.7, F1 + y, 137.92, 0.03, h, 0.025, '#b5babd', { r: 0.01 });
  // Counter: stone top, doors under it, a sink and a gas cooker.
  const z0 = 138.55;
  const z1 = 143.45;
  K.box('plain', x + 0.27, F1, (z0 + z1) / 2, 0.54, 0.1, z1 - z0, '#3a3f3c');
  K.box('wood', x + 0.3, F1 + 0.1, (z0 + z1) / 2, 0.58, 0.76, z1 - z0, cab);
  K.box('stone', x + 0.32, F1 + 0.87, (z0 + z1) / 2, 0.64, 0.045, z1 - z0, '#cfcac0', { r: 0.012 });
  const n = 8;
  const w = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const z = z0 + w * (i + 0.5);
    if (i === 4) continue;
    K.box('wood', x + 0.6, F1 + 0.14, z, 0.022, 0.52, w - 0.02, '#8fab9c', { r: 0.008 });
    K.box('wood', x + 0.6, F1 + 0.68, z, 0.022, 0.16, w - 0.02, '#8fab9c', { r: 0.008 });
    for (const y of [0.6, 0.76]) K.box('plain', x + 0.625, F1 + y, z, 0.02, 0.012, 0.12, '#d8b45a', { r: 0.004 });
  }
  // Cooker.
  const cz = z0 + w * 4.5;
  K.box('plain', x + 0.31, F1 + 0.1, cz, 0.62, 0.78, w - 0.01, '#d9dcde');
  K.box('plain', x + 0.625, F1 + 0.2, cz, 0.015, 0.4, w - 0.1, '#23272a');
  K.box('plain', x + 0.645, F1 + 0.64, cz, 0.02, 0.02, w - 0.14, '#b5babd');
  for (let i = 0; i < 4; i++) K.tube('plain', x + 0.632, F1 + 0.74, cz - 0.2 + i * 0.13, 0.018, 0.035, '#2a2d30', 10);
  K.box('plain', x + 0.32, F1 + 0.912, cz, 0.56, 0.012, w - 0.04, '#2a2d30');
  for (const dx of [0.18, 0.46]) for (const dz of [-0.15, 0.15]) K.tube('plain', x + dx, F1 + 0.92, cz + dz, 0.065, 0.015, '#4a4f53', 14);
  // A pot of rice, the kettle.
  K.turned('plain', x + 0.46, F1 + 0.935, cz + 0.15, [[0.0001, 0], [0.11, 0], [0.12, 0.02], [0.12, 0.13], [0.125, 0.135], [0.06, 0.16], [0.0001, 0.165]], '#b5babd', 20);
  K.tube('plain', x + 0.46, F1 + 1.095, cz + 0.15, 0.014, 0.03, '#2a2d30', 8);
  // Sink under the shelf.
  const sz = z0 + w * 2.5;
  K.box('plain', x + 0.32, F1 + 0.905, sz, 0.42, 0.014, 0.52, '#aeb5b9');
  K.box('plain', x + 0.32, F1 + 0.916, sz, 0.35, 0.006, 0.45, '#6f777c', { r: 0.002 });
  K.tube('plain', x + 0.07, F1 + 0.91, sz, 0.014, 0.28, '#c9cdd0', 8);
  K.bar('plain', [x + 0.07, F1 + 1.18, sz], [x + 0.27, F1 + 1.16, sz], 0.022, 0.022, '#c9cdd0');
  // Cupboards on the wall and the hood.
  for (let i = 0; i < n; i++) {
    const z = z0 + w * (i + 0.5);
    if (i === 4) {
      K.box('plain', x + 0.2, F1 + 1.62, z, 0.4, 0.09, w - 0.02, '#c3c8cb');
      K.box('plain', x + 0.13, F1 + 1.7, z, 0.22, 0.7, 0.26, '#c3c8cb');
      continue;
    }
    K.box('wood', x + 0.165, F1 + 1.5, z, 0.33, 0.72, w, cab);
    K.box('wood', x + 0.34, F1 + 1.515, z, 0.02, 0.69, w - 0.02, '#8fab9c', { r: 0.008 });
    K.box('plain', x + 0.355, F1 + 1.55, z + (i % 2 ? 0.22 : -0.22), 0.02, 0.12, 0.012, '#d8b45a', { r: 0.004 });
  }
  samovar(K, x + 0.32, F1 + 0.915, 142.75);
  // Jars of spice: turmeric, saffron, dried mint, sumac.
  ['#d99a1c', '#b3261e', '#5a6a34', '#6a2030'].forEach((c, i) => {
    K.tube('plain', x + 0.14, F1 + 0.915, 140.05 + i * 0.12, 0.04, 0.1, c, 12);
    K.tube('plain', x + 0.14, F1 + 1.015, 140.05 + i * 0.12, 0.042, 0.02, '#3f2716', 12);
  });
  // The table with a checked cloth, bread and herbs.
  const [tx, tz] = [5.7, 140];
  K.box('wood', tx, F1 + 0.7, tz, 1.2, 0.04, 1, '#7a4e2e');
  for (const sx of [-1, 1]) for (const s of [-1, 1]) K.box('wood', tx + sx * 0.53, F1, tz + s * 0.43, 0.06, 0.71, 0.06, '#6b4226');
  K.box('plain', tx, F1 + 0.738, tz, 1.24, 0.008, 1.04, '#f4efe6', { r: 0.003 });
  K.rug('check', tx, tz, 1.22, 1.02, F1 + 0.749, false);
  for (const s of [-1, 1]) chair(K, tx, tz + s * 0.72, s < 0 ? 0 : Math.PI);
  K.box('cloth', tx - 0.18, F1 + 0.75, tz + 0.05, 0.56, 0.02, 0.26, '#d9a55e', { r: 0.01, turn: 0.3 });
  K.turned('plain', tx + 0.3, F1 + 0.75, tz - 0.12, [[0.0001, 0], [0.05, 0], [0.11, 0.05], [0.1, 0.05], [0.0001, 0.02]], '#2f6f86', 16);
  for (let i = 0; i < 9; i++) K.box('plain', tx + 0.3 + Math.cos(i * 2.4) * 0.05, F1 + 0.78, tz - 0.12 + Math.sin(i * 2.4) * 0.05, 0.05, 0.03, 0.02, i % 3 ? '#3f7a35' : '#d64550', { r: 0.008, turn: i });
}

function chair(K, x, z, h) {
  const s = Math.cos(h); // the back is on the far side from the table
  K.box('wood', x, F1 + 0.42, z, 0.44, 0.035, 0.42, '#7a4e2e', { r: 0.012 });
  K.box('cloth', x, F1 + 0.45, z, 0.4, 0.035, 0.38, '#a9542f', { r: 0.016 });
  for (const sx of [-1, 1]) {
    K.box('wood', x + sx * 0.19, F1, z - s * 0.18, 0.038, 0.92, 0.038, '#6b4226');
    K.box('wood', x + sx * 0.19, F1, z + s * 0.17, 0.038, 0.43, 0.038, '#6b4226');
  }
  for (const y of [0.62, 0.82]) K.box('wood', x, F1 + y, z - s * 0.18, 0.4, 0.07, 0.022, '#7a4e2e');
}

function samovar(K, x, y, z) {
  const c = '#d2a63c';
  K.box('plain', x, y, z, 0.24, 0.03, 0.24, c, { r: 0.01 });
  K.turned('plain', x, y + 0.03, z, [[0.06, 0], [0.05, 0.03], [0.08, 0.06], [0.125, 0.13], [0.135, 0.26], [0.11, 0.32], [0.12, 0.335], [0.05, 0.36], [0.06, 0.4], [0.0001, 0.4]], c, 24);
  // Its pot on top, the tap, the handles.
  K.turned('plain', x, y + 0.43, z, [[0.0001, 0], [0.05, 0], [0.075, 0.05], [0.055, 0.1], [0.02, 0.115], [0.012, 0.14], [0.0001, 0.14]], '#f1ebe0', 18);
  K.bar('plain', [x + 0.05, y + 0.48, z], [x + 0.13, y + 0.53, z], 0.018, 0.018, '#f1ebe0');
  K.bar('plain', [x + 0.12, y + 0.12, z], [x + 0.2, y + 0.11, z], 0.02, 0.02, c);
  K.box('plain', x + 0.185, y + 0.12, z, 0.012, 0.04, 0.03, c, { r: 0.004 });
  for (const s of [-1, 1]) K.bar('plain', [x, y + 0.25, z + s * 0.13], [x, y + 0.31, z + s * 0.17], 0.02, 0.02, '#3f2716');
}

function bedroom(K) {
  const { bedX: x0, bed: z0 } = FLAT;
  const { x1, z1 } = IN;
  const D = DOORS.bed;
  const W = WINDOWS.bed;
  K.room(x0, x1, z0, z1, F1, TOP);
  const paint = papered('#c9d3d1');
  K.wall('x0', x0, z0, z1, paint);
  K.wall('z1', z1, x0, x1, paint);
  K.wall('z0', z0, x0, x1, paint, [{ a: D.x0, b: D.x1, y0: F1, y1: F1 + D.h, deep: 0.001, sill: false }]);
  K.wall('x1', x1, z0, z1, paint, [{ a: W.z0, b: W.z1, y0: F1 + W.y0, y1: F1 + W.y1, deep: 0.2 }]);
  K.floor('parquet', x0, x1, z0, z1, F1, '#c99a68');
  K.ceiling(x0, x1, z0, z1, TOP);
  frame(K, 'z', z0 + 0.012, D, '#f7f4ec');
  windowFrame(K, W);
  curtains(K, W, '#4a5f7c', 0.45);
  radiator(K, 146.1, 1.2);
  // Bed.
  const bx = 11.68;
  K.box('wood', bx, F1, 148.19, 1.74, 1.05, 0.08, '#5d3a22', { r: 0.02 });
  K.box('wood', bx, F1 + 0.1, 147.15, 1.66, 0.2, 2.04, '#5d3a22', { r: 0.02 });
  for (const s of [-1, 1]) K.box('wood', bx + s * 0.75, F1, 146.25, 0.08, 0.12, 0.08, '#3f2716');
  K.box('cloth', bx, F1 + 0.28, 147.14, 1.58, 0.22, 1.98, '#efece4', { r: 0.07 });
  K.box('cloth', bx, F1 + 0.33, 146.78, 1.68, 0.2, 1.32, '#33506e', { r: 0.08 });
  {
    const u = artUV('spread');
    twoSided(K, 'art', [bx - 0.76, F1 + 0.533, 147.38], [bx + 0.76, F1 + 0.533, 147.38], [bx + 0.76, F1 + 0.533, 146.2], [bx - 0.76, F1 + 0.533, 146.2], col('#ffffff'), [[u.u0, u.v0], [u.u1, u.v0], [u.u1, u.v1], [u.u0, u.v1]]);
  }
  K.box('cloth', bx, F1 + 0.45, 147.38, 1.66, 0.1, 0.22, '#e6e2d8', { r: 0.045 });
  for (const s of [-1, 1]) K.box('cloth', bx + s * 0.39, F1 + 0.46, 147.82, 0.66, 0.16, 0.42, '#f6f3ec', { r: 0.075, tilt: -0.18 });
  K.box('wood', 12.85, F1, 147.98, 0.44, 0.5, 0.4, '#5d3a22', { r: 0.012 });
  for (const y of [0.06, 0.27]) K.box('wood', 12.85, F1 + y, 147.77, 0.4, 0.19, 0.016, '#7a4e2e', { r: 0.006 });
  K.turned('plain', 12.85, F1 + 0.5, 148, [[0.0001, 0], [0.07, 0], [0.075, 0.05], [0.03, 0.12], [0.012, 0.2]], '#2f6f86', 14);
  K.turned('neon', 12.85, F1 + 0.68, 148, [[0.12, 0], [0.075, 0.17]], '#e8b878', 18);
  // Wardrobe: three doors, the middle one a mirror.
  const wx = x0 + 0.31;
  K.box('wood', wx, F1, 146.7, 0.6, 2.2, 2.4, '#6b4226', { r: 0.012 });
  for (let i = -1; i <= 1; i++) {
    K.box('wood', wx + 0.305, F1 + 0.08, 146.7 + i * 0.79, 0.022, 2.04, 0.77, '#855632', { r: 0.008 });
    if (i) {
      for (const [y, h] of [[0.2, 0.7], [1.05, 0.95]]) K.box('wood', wx + 0.32, F1 + y, 146.7 + i * 0.79, 0.012, h, 0.56, '#94633b', { r: 0.005 });
      K.box('plain', wx + 0.335, F1 + 0.95, 146.7 + i * 0.44, 0.03, 0.18, 0.018, '#d8b45a', { r: 0.006 });
    } else K.face('art', 'x0', wx + 0.3175, 146.36, 147.04, F1 + 0.2, F1 + 2.0, '#ffffff', artUV('mirror'));
  }
  // Desk with a lamp and a computer.
  K.box('wood', 10.05, F1 + 0.72, 144.07, 1.1, 0.035, 0.56, '#855632');
  for (const s of [-1, 1]) K.box('wood', 10.05 + s * 0.51, F1, 144.07, 0.04, 0.72, 0.5, '#6b4226');
  K.box('plain', 10.05, F1 + 0.86, 143.92, 0.58, 0.35, 0.025, '#15171a');
  K.box('plain', 10.05, F1 + 0.755, 143.92, 0.06, 0.12, 0.03, '#15171a');
  K.box('plain', 10.05, F1 + 0.755, 144.14, 0.42, 0.015, 0.13, '#22262a');
  K.box('plain', 9.62, F1 + 0.755, 144.05, 0.16, 0.13, 0.2, '#8e1f22', { r: 0.004 });
  K.picture('poster', 'z0', z0, 11.6, F1 + 1.1, 0.72, 1.02, '#20242a');
  // Dumb-bells and a bench press's worth of iron in the corner.
  for (const [x, z, k] of [[13.3, 144.3, 1], [13.0, 144.15, 0.8], [12.7, 144.3, 0.7]]) {
    K.bar('plain', [x - 0.14, F1 + 0.1 * k, z], [x + 0.14, F1 + 0.1 * k, z], 0.028, 0.028, '#b5babd');
    for (const s of [-1, 1]) K.box('plain', x + s * 0.12, F1, z, 0.08, 0.2 * k, 0.19 * k, '#23272a', { r: 0.05 * k });
  }
  K.rug('runner', 10.2, 146.8, 0.85, 2.2, F1 + 0.012, false);
  lampDisc(K, 10.55, TOP, 146, 0.24);
}

function bathroom(K) {
  const { x0, z1 } = IN;
  const { wall: x1, bed: z0 } = FLAT;
  const D = DOORS.bath;
  K.room(x0, x1, z0, z1, F1, TOP);
  const T = [['tile', '#8fb8bd', F1, F1 + 0.8], ['tile', '#2f6f86', F1 + 0.8, F1 + 0.9], ['tile', '#f2f5f4', F1 + 0.9, F1 + 2.2], ['plain', '#f0f0ea', F1 + 2.2, TOP]];
  K.wall('x0', x0, z0, z1, T);
  K.wall('x1', x1, z0, z1, T);
  K.wall('z1', z1, x0, x1, T);
  K.wall('z0', z0, x0, x1, T, [{ a: D.x0, b: D.x1, y0: F1, y1: F1 + D.h, deep: 0.001, sill: false }]);
  K.floor('tile', x0, x1, z0, z1, F1, '#6f8f94');
  K.ceiling(x0, x1, z0, z1, TOP);
  frame(K, 'z', z0 + 0.012, D, '#f7f4ec');
  const W = '#fbfbf8';
  // Basin with a mirror over it.
  K.box('wood', 4.32, F1 + 0.1, 147.98, 0.76, 0.66, 0.48, '#e9ebe8');
  for (const s of [-1, 1]) K.box('wood', 4.32 + s * 0.19, F1 + 0.14, 147.73, 0.36, 0.58, 0.016, '#f4f5f2', { r: 0.006 });
  K.box('plain', 4.32, F1 + 0.76, 147.96, 0.86, 0.1, 0.56, W, { r: 0.03 });
  K.turned('plain', 4.32, F1 + 0.862, 147.94, [[0.17, 0.002], [0.0001, 0.001]].reverse(), '#c9d3d4', 24);
  K.tube('plain', 4.32, F1 + 0.86, 148.15, 0.014, 0.17, '#c9cdd0', 8);
  K.bar('plain', [4.32, F1 + 1.02, 148.15], [4.32, F1 + 1.0, 148.0], 0.02, 0.02, '#c9cdd0');
  K.picture('mirror', 'z1', z1, 4.32, F1 + 1.2, 0.62, 0.86, '#d8d2c4');
  K.box('neon', 4.32, F1 + 2.12, z1 - 0.05, 0.5, 0.05, 0.05, '#fff6e0', { r: 0.02 });
  // Toilet.
  K.turned('plain', 5.62, F1, 147.78, [[0.0001, 0], [0.12, 0], [0.11, 0.14], [0.17, 0.32], [0.205, 0.39], [0.2, 0.42], [0.0001, 0.42]], W, 22);
  K.box('plain', 5.62, F1 + 0.4, 147.84, 0.38, 0.035, 0.46, W, { r: 0.016 });
  K.box('plain', 5.62, F1 + 0.38, 148.13, 0.4, 0.4, 0.19, W, { r: 0.03 });
  K.tube('plain', 6.02, F1 + 0.5, 148.2, 0.02, 0.05, '#c9cdd0', 8);
  // Shower in the corner.
  K.box('plain', 3.55, F1, 144.3, 1.1, 0.1, 1.1, W, { r: 0.03 });
  K.box('plain', 3.55, F1 + 0.1, 144.3, 0.9, 0.004, 0.9, '#d5dcdc', { r: 0.001 });
  twoSided(K, 'glass', [4.1, F1 + 0.1, z0], [4.1, F1 + 0.1, 144.85], [4.1, F1 + 1.95, 144.85], [4.1, F1 + 1.95, z0], col('#cfe4e6'), null);
  K.box('plain', 4.1, F1 + 0.1, 144.85, 0.03, 1.87, 0.03, '#c9cdd0');
  K.bar('plain', [x0 + 0.05, F1 + 0.9, 144.3], [x0 + 0.05, F1 + 2.0, 144.3], 0.022, 0.022, '#c9cdd0');
  K.bar('plain', [x0 + 0.05, F1 + 2.0, 144.3], [x0 + 0.4, F1 + 2.03, 144.3], 0.022, 0.022, '#c9cdd0');
  K.tube('plain', x0 + 0.42, F1 + 1.97, 144.3, 0.1, 0.03, '#c9cdd0', 18, 0.03);
  // Towels, the washing machine.
  K.bar('plain', [x1 - 0.06, F1 + 1.3, 145.2], [x1 - 0.06, F1 + 1.3, 146.1], 0.02, 0.02, '#c9cdd0');
  K.box('cloth', x1 - 0.06, F1 + 0.72, 145.42, 0.035, 0.6, 0.36, '#c04a3a', { r: 0.012 });
  K.box('cloth', x1 - 0.06, F1 + 0.8, 145.85, 0.035, 0.52, 0.36, '#e8dcc0', { r: 0.012 });
  K.box('cloth', 4.75, F1, 147.2, 0.9, 0.02, 0.55, '#e8dcc0', { r: 0.01 });
  lampDisc(K, 5.1, TOP, 146, 0.2);
}

// ---- light ---------------------------------------------------------------------------------------

const light = {
  day: { value: new THREE.Color() }, // what comes in at the windows
  lamp: { value: new THREE.Color() }, // the lamps in the ceilings
  sun: { value: 1 }, // the sun itself falls in at the windows (only if there are shadows to stop it)
  toPlan: { value: new THREE.Matrix4() },
};

const HEAD = /* glsl */ `
varying vec3 vAt;
varying vec3 vLo;
varying vec3 vHi;`;

/** Rooms light themselves; the lights of the street (fx/LightField.js) stay outside. */
function roomLight(m) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uDay: light.day, uLamp: light.lamp, uSun: light.sun, uToPlan: light.toPlan });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>${HEAD}\nattribute vec3 aLo;\nattribute vec3 aHi;\nuniform mat4 uToPlan;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (uToPlan * modelMatrix * vec4(transformed, 1.0)).xyz;\nvLo = aLo;\nvHi = aHi;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${HEAD}\nuniform vec3 uDay;\nuniform vec3 uLamp;\nuniform float uSun;`)
      .replace(
        '#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\ndirectLight.color *= uSun;'),
      )
      .replace('#include <lights_fragment_end>', THREE.ShaderChunk.lights_fragment_end.replace(/if \(ncFieldAt[^\n]*\n?/, '').replace('ncBounce.w > 0.0', 'false'))
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        {
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          vec3 a = vAt - vLo;
          vec3 b = vHi - vAt;
          vec3 near = exp(-max(min(a, b), 0.0) * 3.2) * (1.0 - abs(wn));
          float ao = (1.0 - 0.34 * near.x) * (1.0 - 0.42 * near.y) * (1.0 - 0.34 * near.z);
          vec3 L = vec3((vLo.x + vHi.x) * 0.5, vHi.y - 0.35, (vLo.z + vHi.z) * 0.5) - vAt;
          float d2 = dot(L, L);
          float bulb = (0.42 + 0.58 * max(0.0, dot(wn, L) / sqrt(d2 + 0.01))) / (1.0 + d2 * 0.035);
          float pane = 0.24 + 0.76 * exp(-max(${IN.x1.toFixed(2)} - vAt.x, 0.0) * 0.24);
          reflectedLight.indirectDiffuse *= ao * 0.8;
          reflectedLight.directDiffuse += diffuseColor.rgb * ao * (uLamp * bulb + uDay * pane * (0.8 + 0.2 * wn.x));
        }
        #include <aomap_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'nc-home';
  return m;
}

export class Interior {
  constructor(scene) {
    const tex = paintHome();
    const std = (o) => roomLight(new THREE.MeshLambertMaterial({ vertexColors: true, ...o }));
    this.mats = {
      plain: std({}),
      wood: std({ map: tex.wood }),
      parquet: std({ map: tex.parquet }),
      stone: std({ map: tex.stone }),
      tile: std({ map: tex.tile }),
      cloth: std({ map: tex.cloth }),
      art: std({ map: tex.art }),
      net: std({ transparent: true, opacity: 0.42, depthWrite: false }),
      glass: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.1, depthWrite: false }),
      neon: new THREE.MeshBasicMaterial({ vertexColors: true }),
    };
    this.root = new THREE.Group();
    this.root.visible = false;
    this.root.position.set(PLOT.x, 0, PLOT.z);
    this.root.rotation.y = PLOT.h;
    this.plan = new THREE.Group(); // in the coordinates of the plan
    this.plan.position.set(-PLOT.cx, 0, -PLOT.cz);
    this.root.add(this.plan);
    scene.add(this.root);
    this.root.updateMatrixWorld(true);
    light.toPlan.value.copy(this.plan.matrixWorld).invert();

    const K = new Kit();
    stairwell(K);
    living(K);
    kitchen(K);
    bedroom(K);
    bathroom(K);
    this.addAll(K, this.plan);
    this.shell();
    this.doors = [
      this.door(DOORS.flat, HALL_Z1 + 0.1, '#7a4a2a'),
      this.door(DOORS.bath, FLAT.mid + 0.05, '#f1ede4'),
      this.door(DOORS.bed, FLAT.mid + 0.05, '#f1ede4'),
    ];
    this.tv = new Television();
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.82), new THREE.MeshBasicMaterial({ map: this.tv.texture, color: '#d8d8d8' }));
    this.screen.position.set(11.7, F1 + 1.045, 143.393);
    this.screen.rotation.y = Math.PI;
    this.plan.add(this.screen);
    // A soft shadow under the hero, who is lit from everywhere in here.
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const k = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    k.addColorStop(0, 'rgba(0,0,0,.55)');
    k.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = k;
    g.fillRect(0, 0, 64, 64);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    this.plan.add(this.shade);
  }

  addAll(K, to) {
    const out = [];
    for (const [k, b] of Object.entries(K.parts)) {
      const m = new THREE.Mesh(b.build(), this.mats[k]);
      m.receiveShadow = k !== 'glass' && k !== 'neon';
      m.castShadow = k === 'wood' || k === 'cloth'; // (the big pieces; the shell keeps the sun out)
      if (k === 'glass') m.renderOrder = 3;
      if (k === 'net') m.renderOrder = 2;
      to.add(m);
      out.push(m);
    }
    return out;
  }

  /** What keeps the sun out: the outer walls with their windows and the roof; nobody sees it. */
  shell() {
    const B = new MeshBuilder();
    const c = col('#000');
    const box = (x0, x1, y0, y1, z0, z1) => B.boxMinMax(x0, y0, z0, x1, y1, z1, c, { bottom: true });
    const { x0, x1, z0, z1 } = IN;
    box(x0 - 0.3, x1 + 0.2, TOP + 0.02, TOP + 0.4, z0 - 0.3, z1 + 0.3);
    box(x0 - 0.3, x0 - 0.05, 0, TOP + 0.1, z0 - 0.3, z1 + 0.3);
    box(x0 - 0.3, x1 + 0.2, 0, TOP + 0.1, z0 - 0.3, z0 - 0.05);
    box(x0 - 0.3, x1 + 0.2, 0, TOP + 0.1, z1 + 0.05, z1 + 0.3);
    let z = z0 - 0.3;
    for (const w of [WINDOWS.landing, WINDOWS.living, WINDOWS.bed]) {
      box(x1 + 0.13, x1 + 0.2, 0, TOP + 0.1, z, w.z0);
      box(x1 + 0.13, x1 + 0.2, 0, F1 + w.y0, w.z0, w.z1);
      box(x1 + 0.13, x1 + 0.2, F1 + w.y1, TOP + 0.1, w.z0, w.z1);
      z = w.z1;
    }
    box(x1 + 0.13, x1 + 0.2, 0, TOP + 0.1, z, z1 + 0.3);
    const m = new THREE.Mesh(B.build(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.FrontSide }));
    m.castShadow = true;
    m.renderOrder = -1;
    this.plan.add(m);
  }

  /** A door that swings into the room behind it. */
  door(d, z, color) {
    const K = new Kit();
    K.room(d.x0 - 2, d.x1 + 2, z - 3, z + 3, F1 - 1, F1 + 2.9);
    const w = d.x1 - d.x0 - 0.02;
    const h = d.h - 0.015;
    const dark = color === '#7a4a2a';
    const mat = dark ? 'wood' : 'plain'; // (the doors of the rooms are painted)
    K.box(mat, w / 2, 0.005, 0, w, h, 0.042, color, { r: 0.006 });
    for (const s of [-1, 1]) {
      for (const [y, ph] of [[0.16, h * 0.36], [h * 0.47, h * 0.45]]) K.box(mat, w / 2, y, s * 0.021, w - 0.24, ph, 0.014, dark ? '#8a5834' : '#fbf8f0', { r: 0.006 });
      K.box('plain', w - 0.09, 1.0, s * 0.045, 0.12, 0.02, 0.025, '#d8b45a', { r: 0.008 });
    }
    const g = new THREE.Group();
    g.position.set(d.x0 + 0.01, F1, z);
    this.addAll(K, g);
    this.plan.add(g);
    return { g, x: (d.x0 + d.x1) / 2, z, open: 0 };
  }

  /** The light of this hour (night 0..1). shadows: is there a shadow map to keep the sun out? */
  setLight(sky, night, shadows) {
    const day = 1 - night;
    light.day.value.copy(sky.hemi.color).lerp(WHITE, 0.55).multiplyScalar(0.95 * day);
    light.lamp.value.set('#ffd9a4').multiplyScalar(0.3 + 0.95 * night);
    light.sun.value = shadows ? 1 : 0;
    this.mats.neon.color.setScalar(0.75 + 0.9 * night);
  }
}

const WHITE = new THREE.Color('#ffffff');
