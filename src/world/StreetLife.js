import * as THREE from 'three';
import { col } from './MeshBuilder.js';
import { makeOBB, makeCircle } from '../physics/Collision.js';
import { RNG } from '../core/math.js';
import { V_ROADS, H_ROADS, JUNCTIONS, CURB, TEHRAN_X, isStreet, roadHalf } from './CityLayout.js';
import { SHOP_KIND } from './Signs.js';

// What makes the streets Iranian: goods laid out in front of the shops, newspaper kiosks, street
// vendors, the water channel (jooy) along the kerb, coolers on the roofs, street name plates and
// overhead direction signs. All of it uses its own random numbers (seeded by position), so the rest
// of the city stays exactly where it was.

const C = {
  wood: col('#8a5a32'),
  woodDark: col('#5f3d22'),
  crate: col('#c08a4e'),
  metal: col('#8d949b'),
  steel: col('#c5ccd1'),
  dark: col('#24272c'),
  tyre: col('#1a1b1e'),
  white: col('#f2efe8'),
  bread: col('#c98d4b'),
  breadDark: col('#a56a30'),
  brass: col('#d6a640'),
};
const FRUIT = ['#d6342c', '#f0912a', '#f3c62f', '#7fae35', '#8c2450', '#e2672a', '#3f7d33', '#c21f3a'].map(col);
const BALL = new THREE.IcosahedronGeometry(1, 0);
const _m = new THREE.Matrix4();

const rngAt = (x, z) => new RNG(((Math.round(x * 13) * 73856093) ^ (Math.round(z * 13) * 19349663)) >>> 0);

/** A little coordinate system on a wall: u along it, v out of it, seen from the street. */
class Front {
  constructor(D, x, z, nx, nz) {
    Object.assign(this, { D, x, z, nx, nz, rot: Math.atan2(nx, nz) });
  }
  at(u, v) {
    return [this.x + this.nz * u + this.nx * v, this.z - this.nx * u + this.nz * v];
  }
  box(u, y, v, su, sy, sv, c, opts) {
    const [x, z] = this.at(u, v);
    this.D.box(x, CURB + y, z, su, sy, sv, c, { ...opts, rotY: this.rot });
  }
  cyl(u, y, v, r0, r1, h, n, c, opts) {
    const [x, z] = this.at(u, v);
    this.D.cylinder(x, CURB + y, z, r0, r1, h, n, c, opts);
  }
  ball(u, y, v, r, c, flat = 1) {
    const [x, z] = this.at(u, v);
    this.D.addGeometry(BALL, _m.makeScale(r, r * flat, r).setPosition(x, CURB + y, z), c);
  }
}

const DRESS = {
  /** Sangak bakery: the glowing oven mouth, a counter and long flat loaves, some on hooks. */
  bakery(F, W, r, city) {
    F.box(-0.2, 1.55, 0.06, 1.5, 1.0, 0.1, col('#4a2c1c'));
    const [gx, gz] = F.at(-0.2, 0.12);
    city.chunk(gx, gz).neon.box(gx, CURB + 1.5, gz, 1.15, 0.6, 0.05, col('#ff8a2a'), { rotY: F.rot });
    F.box(-0.2, 0.5, 0.42, 2.3, 1.0, 0.6, C.white, { topColor: C.steel });
    for (let i = 0; i < 5; i++) F.box(-0.95 + i * 0.36, 1.03 + (i % 2) * 0.02, 0.42, 0.3, 0.025, 0.56, i % 2 ? C.bread : C.breadDark);
    F.box(-0.2, 2.3, 0.35, 2.6, 0.04, 0.04, C.metal);
    for (let i = 0; i < 6; i++) F.box(-1.25 + i * 0.42, 1.98, 0.35, 0.26, 0.6, 0.02, i % 3 ? C.bread : C.breadDark);
    return [[-0.2, 0.42, 1.15, 0.3, 1.05]];
  },
  /** Supermarket: stacked drink crates, a freezer, water bottles. */
  market(F, W, r) {
    const side = Math.min(W / 2 - 1, 2.6);
    const cola = [col('#c22a2a'), col('#d9822b'), col('#2a7f4f')];
    for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) F.box(-side + i * 0.5, 0.17 + k * 0.31, 0.32, 0.46, 0.28, 0.36, cola[(i + k) % 3]);
    F.box(side - 0.3, 0.45, 0.4, 1.3, 0.9, 0.62, C.white, { topColor: col('#9fd0e6') });
    F.box(side - 0.3, 0.62, 0.715, 1.1, 0.26, 0.02, col('#2f7fc0'));
    for (let i = 0; i < 5; i++) F.cyl(-side + 1.15 + i * 0.16, 0, 0.3, 0.06, 0.07, 0.32, 6, col('#a9d9ec'));
    return [[-side + 0.25, 0.32, 0.5, 0.2, 0.95], [side - 0.3, 0.4, 0.65, 0.31, 0.9]];
  },
  /** Kebab house: a charcoal grill with skewers, a hood, two small tables. */
  kebab(F, W, r, city) {
    const u = Math.min(W / 2 - 1.1, 2.2);
    F.box(u, 0.72, 0.42, 1.5, 0.24, 0.46, C.dark, { topColor: col('#b8421c') });
    for (const du of [-0.65, 0.65]) F.box(u + du, 0.3, 0.42, 0.06, 0.6, 0.4, C.metal);
    for (let i = 0; i < 7; i++) {
      F.box(u - 0.6 + i * 0.2, 0.89, 0.42, 0.025, 0.02, 0.8, C.steel);
      F.box(u - 0.6 + i * 0.2, 0.9, 0.42, 0.075, 0.06, 0.42, i % 3 === 2 ? col('#c8372a') : col('#7a3f22'));
    }
    F.box(u, 2.35, 0.4, 1.7, 0.5, 0.7, C.steel);
    F.box(u, 3.0, 0.15, 0.35, 1.0, 0.3, C.steel);
    const [x, z] = F.at(u, 0.42);
    city.scene('grill', x, z, F.nx, F.nz);
    F.cyl(-u, 0, 0.5, 0.34, 0.34, 0.04, 8, C.dark);
    F.cyl(-u, 0.04, 0.5, 0.04, 0.04, 0.68, 6, C.metal);
    F.cyl(-u, 0.72, 0.5, 0.42, 0.42, 0.05, 10, col('#b3332c'));
    return [[u, 0.42, 0.75, 0.25, 0.95], [-u, 0.5, 0.36, 0.36, 0.78]];
  },
  /** Tea house: a wooden bed with a red rug and cushions, a brass samovar. */
  teahouse(F, W, r) {
    const u = -Math.min(W / 2 - 1.3, 2.3);
    F.box(u, 0.38, 0.52, 2.0, 0.1, 0.92, C.wood);
    for (const du of [-0.9, 0.9]) for (const dv of [0.14, 0.9]) F.box(u + du, 0.18, dv, 0.09, 0.36, 0.09, C.woodDark);
    F.box(u, 0.445, 0.52, 1.8, 0.03, 0.86, col('#9c1f2b'));
    F.box(u, 0.465, 0.52, 1.35, 0.015, 0.5, col('#1f3d63'));
    F.box(u, 0.475, 0.52, 0.7, 0.012, 0.24, col('#d9b25a'));
    F.box(u, 0.75, 0.1, 2.0, 0.5, 0.06, C.wood);
    for (const du of [-0.55, 0.55]) F.box(u + du, 0.62, 0.22, 0.62, 0.3, 0.16, col('#7a1631'));
    const s = -u;
    F.box(s, 0.42, 0.35, 0.8, 0.84, 0.5, C.woodDark, { topColor: C.steel });
    F.cyl(s, 0.84, 0.35, 0.17, 0.13, 0.34, 8, C.brass);
    F.cyl(s, 1.18, 0.35, 0.07, 0.15, 0.12, 8, C.brass);
    F.ball(s, 1.38, 0.35, 0.09, C.white, 0.8);
    return [[u, 0.52, 1.0, 0.46, 0.95], [s, 0.35, 0.4, 0.25, 1.2]];
  },
  /** Greengrocer: tilted crates of fruit in two rows, melons on the ground. */
  fruit(F, W, r) {
    const n = Math.max(2, Math.min(4, Math.floor((W / 2 - 0.8) / 0.72)));
    const cols = [];
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const u = s * (0.95 + 0.36 + i * 0.72);
        for (let k = 0; k < 2; k++) {
          const v = 0.72 - k * 0.42;
          const y = 0.3 + k * 0.34;
          F.box(u, y - 0.12, v, 0.66, 0.24, 0.4, C.crate);
          if (k) F.box(u, 0.2, v, 0.6, 0.4, 0.34, C.woodDark);
          const c = FRUIT[r.int(0, FRUIT.length - 1)];
          const c2 = c.clone().offsetHSL(0, 0, 0.05);
          for (let q = 0; q < 6; q++) F.ball(u - 0.2 + (q % 3) * 0.2, y + 0.04 + (q % 2) * 0.025, v - 0.09 + Math.floor(q / 3) * 0.19, 0.11, q % 2 ? c : c2);
        }
      }
      cols.push([s * (0.95 + n * 0.36), 0.5, n * 0.36, 0.42, 0.75]);
    }
    const w = W / 2 - 0.5;
    if (w > 0.95 + n * 0.72 + 0.3) for (let q = 0; q < 3; q++) F.ball(w - q * 0.1, 0.17 + (q === 2 ? 0.24 : 0), 0.35 + (q % 2) * 0.32, 0.18, col('#3a6b2c'), 1);
    return cols;
  },
  /** Repair shop: piles of tyres, one on the wall, a jack and a toolbox. */
  repair(F, W, r) {
    const u = Math.min(W / 2 - 0.7, 2.6);
    for (const [du, k] of [[0, 4], [-0.72, 2]]) {
      for (let i = 0; i < k; i++) {
        F.cyl(u + du, i * 0.21, 0.42, 0.33, 0.33, 0.19, 10, C.tyre);
        if (i === k - 1) F.cyl(u + du, i * 0.21 + 0.19, 0.42, 0.18, 0.18, 0.01, 8, col('#4a4d52'));
      }
    }
    const [x, z] = F.at(-u, 0.1);
    F.D.cylinder(x, CURB + 1.75, z, 0.34, 0.34, 0.14, 12, C.tyre, { rotX: Math.PI / 2, rotZ: -F.rot });
    F.box(-u, 0.22, 0.4, 0.6, 0.34, 0.32, col('#c8322b'));
    F.box(-u, 0.42, 0.4, 0.34, 0.05, 0.05, C.dark);
    F.box(-u + 0.75, 0.07, 0.45, 0.22, 0.12, 0.7, col('#2f6ab0'));
    return [[u - 0.3, 0.42, 0.7, 0.34, 0.8], [-u, 0.4, 0.32, 0.18, 0.42]];
  },
  flowers(F, W, r) {
    const n = 5;
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const u = s * (1.0 + (i % 3) * 0.42);
        const v = i < 3 ? 0.6 : 0.22;
        const y = i < 3 ? 0 : 0.3;
        F.cyl(u, y, v, 0.15, 0.11, 0.3, 7, C.steel);
        const c = [col('#e2355f'), col('#f6d23c'), col('#ffffff'), col('#a24bd0'), col('#f08a2a')][(i + (s > 0 ? 2 : 0)) % 5];
        for (let q = 0; q < 4; q++) F.ball(u + Math.cos(q * 1.6) * 0.1, y + 0.46 + (q % 2) * 0.07, v + Math.sin(q * 1.6) * 0.1, 0.09, q === 3 ? col('#4d8a3a') : c);
      }
    }
    return [[-1.42, 0.45, 0.6, 0.35, 0.5], [1.42, 0.45, 0.6, 0.35, 0.5]];
  },
  rugs(F, W, r) {
    const cs = ['#8c1d2c', '#1f3d63', '#7a4a1c', '#a8322a', '#2f5a48'].map(col);
    const u = Math.min(W / 2 - 1.1, 2.4);
    for (let i = 0; i < 4; i++) F.cyl(-u + i * 0.27, 0, 0.3, 0.12, 0.12, 1.5 + (i % 2) * 0.25, 7, cs[i]);
    // One on show against the wall.
    F.box(u, 1.35, 0.06, 1.5, 2.1, 0.04, cs[0]);
    F.box(u, 1.35, 0.085, 1.2, 1.75, 0.02, cs[1]);
    F.box(u, 1.35, 0.1, 0.62, 0.95, 0.02, col('#d9b25a'));
    F.box(u, 1.35, 0.115, 0.36, 0.6, 0.02, cs[3]);
    return [[-u + 0.4, 0.3, 0.55, 0.15, 1.5]];
  },
};

/** The goods of the shop with sign `id`, whose front (W wide) is centred on (x, z) and faces (nx, nz). */
export function dressShop(city, id, x, z, nx, nz, W) {
  const kind = SHOP_KIND[id];
  const r = rngAt(x, z);
  if (kind) {
    const F = new Front(city.chunk(x, z).goods, x, z, nx, nz);
    for (const [u, v, hu, hv, h] of DRESS[kind](F, W, r, city)) {
      const [px, pz] = F.at(u, v);
      const c = city.physics.addStatic(makeOBB(px, pz, hu, hv, F.rot, CURB, CURB + h, 'prop'));
      c.noRay = true;
      c.mat = 'wood';
      c.stops = h >= 0.7 && hv >= 0.2; // (crates and counters stop bullets)
    }
    if (kind === 'bakery' || kind === 'fruit' || kind === 'teahouse') city.scene(kind, x, z, nx, nz, W);
  } else if (W > 8.5 && r.chance(0.17)) vendor(city, ...new Front(null, x, z, nx, nz).at(W * 0.24, 0.75), nx, nz, r);
}

/** A street vendor's cloth with their goods on it. The vendor stands behind it, by the wall. */
export function vendor(city, x, z, nx, nz, r = rngAt(x, z)) {
  const F = new Front(city.chunk(x, z).goods, x, z, nx, nz);
  const cloth = col(r.pick(['#a8322a', '#1f5a78', '#6b2a5e', '#c9a227']));
  F.box(0, 0.015, 0, 2.3, 0.02, 1.1, cloth);
  F.box(0, 0.028, 0, 2.05, 0.01, 0.88, cloth.clone().offsetHSL(0, -0.1, 0.12));
  const kind = r.int(0, 2);
  for (let i = 0; i < 12; i++) {
    const u = -0.87 + (i % 6) * 0.35;
    const v = i < 6 ? -0.22 : 0.22;
    const c = FRUIT[(i * 5 + kind) % FRUIT.length];
    if (kind === 0) F.box(u, 0.06, v, 0.24, 0.05, 0.3, c, { topColor: i % 2 ? c : C.white }); // scarves and socks
    else if (kind === 1) {
      F.cyl(u, 0.03, v, 0.09, 0.07, 0.12, 7, i % 3 ? C.brass : C.steel); // copper bowls
    } else {
      F.box(u, 0.07, v, 0.2, 0.07, 0.26, c); // toys and books
      if (i % 3 === 0) F.ball(u, 0.17, v, 0.08, C.white);
    }
  }
  F.box(1.35, 0.2, -0.3, 0.4, 0.4, 0.4, C.crate);
  city.scene('vendor', x, z, nx, nz);
}

/** A newspaper kiosk: front with a counter, rows of magazines, papers on a string. Faces (nx, nz). */
export function kiosk(city, x, z, nx, nz) {
  const F = new Front(city.chunk(x, z).goods, x, z, nx, nz);
  const body = col('#2a7f9e');
  const pale = col('#e8eef0');
  F.box(0, 0.5, 0, 2.6, 1.0, 1.7, body);
  F.box(0, 1.65, -0.8, 2.6, 1.3, 0.1, body);
  for (const s of [-1, 1]) F.box(s * 1.25, 1.65, 0, 0.1, 1.3, 1.7, body);
  F.box(0, 1.65, -0.72, 2.4, 1.2, 0.04, col('#d9c9a0'));
  F.box(0, 1.02, 0.95, 2.6, 0.06, 0.42, pale);
  F.box(0, 2.42, 0.1, 3.0, 0.16, 2.3, pale, { bottom: true });
  F.box(0, 2.62, 0, 2.7, 0.24, 1.8, body);
  // Magazines on the counter and in the rack below it; newspapers pegged under the eaves.
  for (let i = 0; i < 9; i++) F.box(-1.08 + i * 0.27, 1.07, 0.95, 0.22, 0.03, 0.3, FRUIT[(i * 3) % FRUIT.length]);
  for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) F.box(-1.05 + i * 0.3, 0.34 + k * 0.38, 0.87, 0.24, 0.32, 0.03, i % 3 ? FRUIT[(i * 5 + k) % FRUIT.length] : C.white);
  for (let i = 0; i < 6; i++) F.box(-1.1 + i * 0.44, 2.08, 1.12, 0.36, 0.5, 0.02, i % 2 ? C.white : col('#dcd8cc'));
  const [sx, sz] = F.at(0, 1.18);
  city.sign(sx, CURB + 2.5, sz, nx, nz, 'dakke', 0.5, 2.8);
  city.physics.addStatic(makeOBB(x, z, 1.35, 1.0, F.rot, CURB, CURB + 2.7, 'building'));
}

/** An evaporative cooler on a roof: louvred box on legs, its duct turning down into the house. */
export function cooler(D, x, y, z, tone = 0) {
  const body = [col('#c9ced1'), col('#d8cda8'), col('#a9c3cf')][tone % 3];
  const slat = [col('#8d969b'), col('#a89c74'), col('#74909e')][tone % 3];
  D.box(x, y + 0.2, z, 0.8, 0.4, 0.8, slat, { top: false });
  D.box(x, y + 0.92, z, 1.1, 1.04, 1.1, body);
  for (let i = 0; i < 3; i++) D.box(x, y + 0.66 + i * 0.26, z, 1.14, 0.09, 1.14, slat, { top: false });
  D.box(x + 0.95, y + 0.9, z, 0.85, 0.5, 0.5, body);
  D.box(x + 1.15, y + 0.33, z, 0.45, 0.66, 0.48, body, { top: false });
}

/** Coolers over a roof rectangle, one per 60 square metres or so. */
export function coolers(city, D, x0, z0, x1, z1, top) {
  const r = rngAt(x0 + x1, z0 + z1);
  const n = Math.max(1, Math.min(4, Math.round(((x1 - x0) * (z1 - z0)) / 70)));
  for (let i = 0; i < n; i++) cooler(D, r.range(x0 + 1.4, x1 - 2.2), top, r.range(z0 + 1.4, z1 - 1.4), r.int(0, 2));
}

// ---- The water channel ---------------------------------------------------------------------------

const JOOY_ROADS = new Set(['palm', 'central', 'sunset', 'azadiE', 'marina', 'north', 'bahar', 'kajN', 'kajS', 'sarvN', 'sarvS', 'yasN', 'yasS']);
const NO_JOOY = new Set(['gas', 'garage', 'parking', 'police', 'hospital', 'industry', 'square']);
/** Width of the band of pavement that holds the channel, and the channel inside it. */
export const JOOY = { band: 1.42, v0: 0.97, v1: 1.42, water: 0.02 };

/** The road along a side ('x0', 'x1', 'z0', 'z1') of a block. */
export function roadAlong(b, side) {
  if (side[0] === 'x') return V_ROADS.find((r) => Math.abs(Math.abs(b[side] - r.x) - roadHalf(r)) < 0.05 && b.cz > r.s0 && b.cz < r.s1);
  return H_ROADS.find((r) => Math.abs(Math.abs(b[side] - r.z) - roadHalf(r)) < 0.05 && b.cx > r.s0 && b.cx < r.s1);
}

export function hasJooy(b, side) {
  if (NO_JOOY.has(b.type) || b.quay === side) return false;
  const r = roadAlong(b, side);
  return !!r && JOOY_ROADS.has(r.id);
}

/** Plane trees line the main streets and all of Tehran. */
export function hasPlanes(b, side) {
  if (b.cx > TEHRAN_X) return true;
  const r = roadAlong(b, side);
  return !!r && ['central', 'palm', 'sunset', 'marina'].includes(r.id);
}

/** A strip of a block's side: s along it, v inwards from the kerb. */
function strip(b, side, s0, s1, v0, v1) {
  if (side === 'z0') return [s0, b.z0 + v0, s1, b.z0 + v1];
  if (side === 'z1') return [s0, b.z1 - v1, s1, b.z1 - v0];
  if (side === 'x0') return [b.x0 + v0, s0, b.x0 + v1, s1];
  return [b.x1 - v1, s0, b.x1 - v0, s1];
}

/** The kerb band of a side from s0 to s1, with the channel sunk in it and covers to cross it. */
export function jooyBand(city, b, side, s0, s1, paving) {
  const P = city.paver;
  const G = city.ground;
  const flat = (B, a0, a1, v0, v1, y, c, uv) => {
    const [x0, z0, x1, z1] = strip(b, side, a0, a1, v0, v1);
    B.flat(x0, z0, x1, z1, y, c, uv);
  };
  const { v0, v1, water } = JOOY;
  const a0 = s0 + 5;
  const a1 = s1 - 5;
  if (a1 - a0 < 6) return flat(P, s0, s1, 0, v1, CURB, paving, 4);
  flat(P, s0, s1, 0, v0, CURB, paving, 4);
  flat(P, s0, a0, v0, v1, CURB, paving, 4);
  flat(P, a1, s1, v0, v1, CURB, paving, 4);
  // Bed and water, walls facing each other across it.
  flat(G, a0, a1, v0, v1, water, col('#6fa3a6'));
  flat(G, a0, a1, v0 + 0.13, v0 + 0.2, water + 0.004, col('#c4dedc'));
  const [x0, z0, x1, z1] = strip(b, side, a0, a1, v0, v1);
  const wall = col('#8f8a80');
  const y0 = water;
  if (side[0] === 'z') {
    G.quad([x0, y0, z0], [x1, y0, z0], [x1, CURB, z0], [x0, CURB, z0], wall);
    G.quad([x1, y0, z1], [x0, y0, z1], [x0, CURB, z1], [x1, CURB, z1], wall);
  } else {
    G.quad([x0, y0, z1], [x0, y0, z0], [x0, CURB, z0], [x0, CURB, z1], wall);
    G.quad([x1, y0, z0], [x1, y0, z1], [x1, CURB, z1], [x1, CURB, z0], wall);
  }
  // Covers: concrete slabs and iron grates by turns.
  const M = city.markings;
  let k = 0;
  for (let s = a0 + 4; s < a1 - 3; s += 9.5, k++) {
    if (k % 2) {
      flat(M, s, s + 1.1, v0 - 0.05, v1 + 0.05, CURB + 0.012, col('#2b2e32'));
      for (let i = 0; i < 5; i++) flat(M, s + 0.08 + i * 0.21, s + 0.18 + i * 0.21, v0 - 0.02, v1 + 0.02, CURB + 0.016, col('#7b8187'));
    } else flat(M, s, s + 2.4, v0 - 0.1, v1 + 0.1, CURB + 0.014, col('#b5aea2'));
  }
}

/** What is left of a band between s and the ring of a roundabout, `far` metres along at the kerb. */
export function bandEnd(city, b, side, s, o, paving) {
  const horiz = side[0] === 'z';
  const edge = b[side];
  const inward = side[1] === '0' ? 1 : -1;
  const c = horiz ? o.x : o.z;
  const from = Math.sign(s - c);
  const pts = [];
  const push = (a, e) => pts.push(horiz ? [a, e] : [e, a]);
  push(s, edge);
  for (let i = 0; i <= 3; i++) {
    const e = edge + (inward * JOOY.band * i) / 3;
    const d = e - (horiz ? o.z : o.x);
    push(c + from * Math.sqrt(Math.max(0, o.r * o.r - d * d)), e);
  }
  push(s, edge + inward * JOOY.band);
  city.paver.poly(pts, CURB, paving, 4);
}

// ---- Street name plates and direction signs --------------------------------------------------------

const PLATE_ID = { kajN: 'kaj', kajS: 'kaj', sarvN: 'sarv', sarvS: 'sarv', yasN: 'yas', yasS: 'yas', azadiE: 'azadi' };
const streetSign = (r, x) => `st_${r.id === 'sunset' && x > TEHRAN_X ? 'azadi' : PLATE_ID[r.id] || r.id}`;

/** Two plates (one per street) on the traffic light poles at opposite corners of each crossing. */
export function streetPlates(city) {
  for (const j of JUNCTIONS) {
    if (!isStreet(j.h) || !isStreet(j.v)) continue;
    const arms = (j.v.c0 < j.h.z) + (j.v.c1 > j.h.z) + (j.h.c0 < j.v.x) + (j.h.c1 > j.v.x);
    if (arms < 3) continue; // no traffic lights, no pole
    const { x } = j.v;
    const { z } = j.h;
    const ox = roadHalf(j.v) + 0.9;
    const oz = roadHalf(j.h) + 0.9;
    if (city.roundabout(x, z)) continue;
    const box = [x - ox - 1, z - oz - 1, x + ox + 1, z + oz + 1];
    city.geoJob(box, () => {
      for (const s of [-1, 1]) {
        const px = x + s * ox;
        const pz = z + s * oz;
        const D = city.chunk(px, pz).details;
        const y = CURB + 3.95;
        for (const [dx, dz, id, dy] of [[1, 0, streetSign(j.h, x), 0.52], [0, 1, streetSign(j.v, x), 0]]) {
          // Each plate runs along its street, pointing away from the crossing.
          const cx = px + dx * s * 0.86;
          const cz = pz + dz * s * 0.86;
          D.box(cx, y + dy + 0.21, cz, dx ? 1.56 : 0.05, 0.46, dz ? 1.56 : 0.05, C.metal);
          for (const f of [-1, 1]) city.sign(cx, y + dy, cz, dz * f, dx * f, id, 0.42, 1.5, false);
        }
      }
    });
  }
}

/** [sign, point the traffic is heading for, its direction, metres before that point]. */
const GUIDE_POSTS = [
  ['enqelabEast', -36, -32, 1, 0, 38],
  ['circleEast', 92, -32, 1, 0, 32],
  ['squareEast', 208, -32, 1, 0, 26],
  ['enqelabWest', 160, -32, -1, 0, 26],
  ['circleWest', 28, -32, -1, 0, 44],
  ['valiasrSouth', 28, -96, 0, 1, 32],
  ['valiasrNorth', 28, 32, 0, -1, 34],
  ['baharNorth', 208, -32, 0, -1, 40],
  ['baharSouth', 208, -32, 0, 1, 40],
  ['saheliSouth', -100, -96, 0, 1, 34],
  ['forestEast', 500, -32, 1, 0, 30],
  ['forestSouth', 500, 208, 1, 0, 26],
];

export function guideSigns(city) {
  for (const [id, tx, tz, dx, dz, back] of GUIDE_POSTS) {
    const road = dx ? H_ROADS.find((r) => r.z === tz && tx - dx * 5 > r.s0 && tx - dx * 5 < r.s1) : V_ROADS.find((r) => r.x === tx && tz - dz * 5 > r.s0 && tz - dz * 5 < r.s1);
    const half = roadHalf(road);
    // The post stands on the pavement to the right of the traffic, the board hangs over its lanes.
    const rx = -dz;
    const rz = dx;
    const px = tx - dx * back + rx * (half + 0.6);
    const pz = tz - dz * back + rz * (half + 0.6);
    const reach = Math.min(half + 0.4, 6.4);
    const H = 5.4;
    city.job([Math.min(px, px - rx * reach) - 1, Math.min(pz, pz - rz * reach) - 1, Math.max(px, px - rx * reach) + 1, Math.max(pz, pz - rz * reach) + 1], () => {
      const D = city.chunk(px, pz).details;
      const steel = col('#7f878e');
      D.cylinder(px, CURB, pz, 0.12, 0.17, H + 2.2, 8, steel);
      for (const y of [H + 0.5, H + 1.7]) D.box(px - (rx * reach) / 2, CURB + y, pz - (rz * reach) / 2, Math.abs(rx) * reach + 0.12, 0.12, Math.abs(rz) * reach + 0.12, steel);
      const w = 4.2;
      const mid = reach - w / 2;
      const bx = px - rx * mid;
      const bz = pz - rz * mid;
      const h = (w * 186) / 380;
      D.box(bx + dx * 0.02, CURB + H + h / 2, bz + dz * 0.02, Math.abs(rx) * w + Math.abs(dx) * 0.08, h, Math.abs(rz) * w + Math.abs(dz) * 0.08, col('#5a6167'));
      city.sign(bx - dx * 0.04, CURB + H, bz - dz * 0.04, -dx, -dz, `to_${id}`, h, w, false);
      const c = city.physics.addStatic(makeCircle(px, pz, 0.2, CURB, CURB + H, 'prop'));
      c.noRay = true;
    });
  }
}
