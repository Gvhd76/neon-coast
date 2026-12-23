import { LOOK } from '../config/tuning.js';
import * as THREE from 'three';
import { col } from './MeshBuilder.js';
import { TILE } from './Textures.js';
import { TEHRAN_SHOPS } from './Signs.js';
import { cooler, dressShop } from './StreetLife.js';
import { makeOBB, makeCircle } from '../physics/Collision.js';
import { CURB, WORLD, V_EXTENT, H_EXTENT } from './CityLayout.js';
import { GATES, GATE_HALF } from './Wilds.js';
import { squareAt, sqPoint, sqNormal } from './SquareLayout.js';
import { rectPoly } from './CityBuilder.js';

// The blocks of the new quarters: homes, shops, yards and gardens round the original city, and the
// brick houses, bazaars and gardens of the district «تهران». Each function adds to the
// CityBuilder's meshes, colliders and props, like the ones for the old blocks.

export function buildQuarterBlock(city, b) {
  switch (b.type) {
    case 'industry':
      return industry(city, b);
    case 'row':
      return narrowRow(city, b);
    case 'market':
      return market(city, b);
    case 'garden':
      return city.buildPark(b);
    case 'pitch':
      return pitch(city, b);
    case 'tehran':
      return tehran(city, b);
    case 'bazaar':
      return bazaar(city, b);
    case 'tgarden':
      return persianGarden(city, b);
    case 'square':
      return squareCorner(city, b);
    default:
      throw new Error(`unknown block type ${b.type}`);
  }
}

// ------------------------------------------------------------------ west side

const CONTAINERS = ['#b5432f', '#2f6db5', '#3d8f5a', '#d08a2a', '#7a7f86', '#6b3f7a'];

/** Warehouses with a yard of shipping containers. */
function industry(city, b) {
  const r = city.rng;
  const L = b.lot;
  const wide = L.x1 - L.x0 > L.z1 - L.z0;
  if (wide) {
    const w = Math.min(L.x1 - L.x0 - 15, r.range(22, 30));
    city.warehouse(L.x0 + 1, L.z0 + 1, L.x0 + 1 + w, L.z1 - 1, r.chance(0.5) ? 0 : 2);
    yard(city, L.x0 + w + 4, L.z0 + 2, L.x1 - 1, L.z1 - 2);
  } else {
    const d = Math.min(L.z1 - L.z0 - 14, r.range(18, 26));
    city.warehouse(L.x0 + 1, L.z0 + 1, L.x1 - 1, L.z0 + 1 + d, r.chance(0.5) ? 1 : 3);
    yard(city, L.x0 + 2, L.z0 + d + 4, L.x1 - 2, L.z1 - 1);
  }
  city.streetProps(b, { tree: 'palm', noTrees: b.quay !== null, skip: b.quay ? [b.quay] : [] });
}

function yard(city, x0, z0, x1, z1) {
  const r = city.rng;
  const D = city.chunk((x0 + x1) / 2, (z0 + z1) / 2).details;
  const alongX = x1 - x0 > z1 - z0;
  const len = 6.1;
  const wid = 2.5;
  for (let u = 0; u < 3; u++) {
    const x = alongX ? x0 + len / 2 + u * (len + 0.8) : (x0 + x1) / 2 + (u - 1) * (wid + 1.6);
    const z = alongX ? (z0 + z1) / 2 + (u - 1) * 3.4 : z0 + len / 2 + (u % 2) * 1.5;
    if (x + len / 2 > x1 || z + (alongX ? wid : len) / 2 > z1) continue;
    const high = r.chance(0.45) ? 2 : 1;
    const sx = alongX ? len : wid;
    const sz = alongX ? wid : len;
    for (let k = 0; k < high; k++) {
      const c = col(r.pick(CONTAINERS));
      const y = CURB + 1.3 + k * 2.62;
      D.box(x, y, z, sx, 2.6, sz, c);
      // Ribs and doors.
      for (let q = -2; q <= 2; q++) {
        const o = (q / 2.5) * (len / 2);
        const dark = c.clone().multiplyScalar(0.72);
        if (alongX) D.box(x + o, y, z, 0.1, 2.4, sz + 0.06, dark, { top: false });
        else D.box(x, y, z + o, sx + 0.06, 2.4, 0.1, dark, { top: false });
      }
    }
    city.physics.addStatic(makeOBB(x, z, sx / 2, sz / 2, 0, CURB, CURB + high * 2.62, 'building'));
  }
  if (r.chance(0.6)) city.props.add('dumpster', (x0 + x1) / 2, z1 - 1, 0);
}

/** A narrow block: small shops and flats, back to back with nothing behind. */
function narrowRow(city, b) {
  const r = city.rng;
  const L = b.lot;
  let z = L.z0;
  while (L.z1 - z > 9) {
    const w = L.z1 - z < 24 ? L.z1 - z : r.range(11, 15);
    if (r.chance(0.55)) city.apartment(b, L.x0, z, L.x1, z + w, r.int(2, 5), { shops: true });
    else city.shopRow(b, L.x0, z, L.x1, z + w, null, r.int(1, 2));
    z += w + 2;
  }
  city.streetProps(b, { tree: r.chance(0.5) ? 'tree' : 'palm' });
}

/** Shops all round a court with a few trees. */
function market(city, b) {
  const L = b.lot;
  const r = city.rng;
  const d = 12;
  const mid = (L.x0 + L.x1) / 2;
  city.shopRow(b, L.x0, L.z0, mid - 2.5, L.z0 + d, null, r.int(1, 2));
  city.shopRow(b, mid + 2.5, L.z0, L.x1, L.z0 + d, null, r.int(1, 3));
  city.shopRow(b, L.x0, L.z1 - d, mid - 2.5, L.z1, null, r.int(1, 3));
  city.shopRow(b, mid + 2.5, L.z1 - d, L.x1, L.z1, null, r.int(1, 2));
  city.apartment(b, L.x0, L.z0 + d + 3, L.x0 + d, L.z1 - d - 3, r.int(3, 5), { shops: true });
  for (let i = 0; i < 4; i++) city.props.add('tree', L.x1 - 6 - (i % 2) * 9, b.cz - 4 + Math.floor(i / 2) * 8, i);
  city.props.add('bench', L.x1 - 10, b.cz, Math.PI / 2);
  city.streetProps(b, { tree: 'palm', busStop: 'z1' });
}

/** Five-a-side pitch: lines, goals, a low fence and floodlights. */
function pitch(city, b) {
  const L = b.lot;
  const C = city.chunk(b.cx, b.cz);
  const D = C.details;
  const M = city.markings;
  const white = col('#f4f6f0');
  const x0 = L.x0 + 4;
  const x1 = L.x1 - 4;
  const z0 = L.z0 + 5;
  const z1 = L.z1 - 5;
  const y = CURB + 0.006;
  // Mown stripes.
  const n = 8;
  for (let i = 0; i < n; i += 2) M.flat(x0 + ((x1 - x0) * i) / n, z0, x0 + ((x1 - x0) * (i + 1)) / n, z1, CURB + 0.003, col('#63b552'));
  const line = (ax, az, bx, bz) => M.flat(Math.min(ax, bx) - 0.06, Math.min(az, bz) - 0.06, Math.max(ax, bx) + 0.06, Math.max(az, bz) + 0.06, y, white);
  line(x0, z0, x1, z0);
  line(x0, z1, x1, z1);
  line(x0, z0, x0, z1);
  line(x1, z0, x1, z1);
  line(b.cx, z0, b.cx, z1);
  M.ring(b.cx, b.cz, 4.4, 4.52, y, white, 32);
  for (const [gx, s] of [[x0, 1], [x1, -1]]) {
    line(gx, b.cz - 6, gx + s * 6, b.cz - 6);
    line(gx, b.cz + 6, gx + s * 6, b.cz + 6);
    line(gx + s * 6, b.cz - 6, gx + s * 6, b.cz + 6);
    for (const dz of [-1.8, 1.8]) {
      D.box(gx, CURB + 1.05, b.cz + dz, 0.1, 2.1, 0.1, white);
      D.box(gx - s * 0.5, CURB + 1.05, b.cz + dz, 1.0, 0.05, 0.05, white);
      city.physics.addStatic(makeCircle(gx, b.cz + dz, 0.1, CURB, CURB + 2.1, 'prop'));
    }
    D.box(gx, CURB + 2.1, b.cz, 0.1, 0.1, 3.7, white);
    D.box(gx - s * 1.0, CURB + 1.0, b.cz, 0.04, 2.0, 3.6, col('#c9ced2'));
  }
  // Fence with openings in the middle of every side.
  const fence = (ax, az, bx, bz) => {
    const alongX = az === bz;
    const len = alongX ? bx - ax : bz - az;
    for (const [u0, u1] of [[0, len / 2 - 2.5], [len / 2 + 2.5, len]]) {
      const m = (u0 + u1) / 2;
      const x = alongX ? ax + m : ax;
      const z = alongX ? az : az + m;
      D.box(x, CURB + 1.0, z, alongX ? u1 - u0 : 0.05, 0.06, alongX ? 0.05 : u1 - u0, col('#3d6f57'));
      D.box(x, CURB + 0.5, z, alongX ? u1 - u0 : 0.05, 0.06, alongX ? 0.05 : u1 - u0, col('#3d6f57'));
      for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 6) D.box(alongX ? ax + u : ax, CURB + 0.55, alongX ? az : az + u, 0.08, 1.1, 0.08, col('#2f5a46'));
      city.physics.addStatic(makeOBB(x, z, alongX ? (u1 - u0) / 2 : 0.08, alongX ? 0.08 : (u1 - u0) / 2, 0, CURB, CURB + 1.1, 'rail')).noRay = true;
    }
  };
  fence(L.x0 + 1.5, L.z0 + 2, L.x1 - 1.5, L.z0 + 2);
  fence(L.x0 + 1.5, L.z1 - 2, L.x1 - 1.5, L.z1 - 2);
  fence(L.x0 + 1.5, L.z0 + 2, L.x0 + 1.5, L.z1 - 2);
  fence(L.x1 - 1.5, L.z0 + 2, L.x1 - 1.5, L.z1 - 2);
  // Floodlights.
  for (const [x, z] of [[L.x0 + 2.6, L.z0 + 3], [L.x1 - 2.6, L.z0 + 3], [L.x0 + 2.6, L.z1 - 3], [L.x1 - 2.6, L.z1 - 3]]) {
    D.cylinder(x, CURB, z, 0.12, 0.2, 11, 8, col('#7c848c'));
    const a = Math.atan2(b.cx - x, b.cz - z);
    D.box(x, CURB + 11.2, z, 2.4, 1.0, 0.3, col('#2c3138'), { rotY: a });
    C.neon.box(x + Math.sin(a) * 0.18, CURB + 11.2, z + Math.cos(a) * 0.18, 2.1, 0.75, 0.06, col('#eaf4ff'), { rotY: a });
    city.lightSpots.push([x, CURB + 11, z, 1.5, 1.6, 1.7, 1.8]);
    city.physics.addStatic(makeCircle(x, z, 0.2, CURB, CURB + 11, 'prop'));
  }
  city.streetProps(b, { tree: 'tree' });
}

// ------------------------------------------------------------------ Tehran

const BRICK = ['#e6c79a', '#dcb88a', '#efdcbc', '#d9a77c', '#f3ead8', '#cfd3d2'];

const facing = (front, poly) => poly.map((_, i) => i).filter((i) => front(i, poly[i], poly[(i + 1) % poly.length]));

/** Evaporative coolers, a water tank and a stair house on a flat roof. */
function roofBits(city, D, x0, z0, x1, z1, top) {
  const r = city.rng;
  const n = r.int(2, 4);
  for (let i = 0; i < n; i++) {
    const x = r.range(x0 + 1.5, x1 - 1.5);
    const z = r.range(z0 + 1.5, z1 - 1.5);
    cooler(city.chunk(x, z).goods, x, top, z, i);
  }
  D.box((x0 + x1) / 2, top + 1.2, (z0 + z1) / 2, 2.8, 2.4, 3.2, col('#d8cbb4'));
  D.cylinder(x1 - 2, top, z0 + 2, 0.75, 0.75, 1.3, 10, col('#e4e8ea'));
}

/**
 * A Tehran house on any four-cornered footprint (`poly` wound like rectPoly): shops below, brick or
 * stone flats above with balconies. `front(edge)` says which walls face a street.
 */
function house(city, poly, floors, front, opts = {}) {
  const r = city.rng;
  const tint = opts.tint || r.pick(BRICK);
  const ground = 4.2;
  const top = CURB + ground + (floors - 1) * 3.2;
  const brick = r.chance(0.35);
  const C = city.facade(poly, CURB, top, {
    tint,
    groundH: ground,
    groundTile: opts.shops === false ? TILE.LOBBY : r.pick([TILE.STORE, TILE.STORE, TILE.SHUTTER]),
    upperTile: brick ? TILE.BRICK : TILE.APART,
    sideTile: TILE.SIDE,
    sideGround: TILE.SIDE,
    floorH: 3.2,
    bayW: 3.8,
    front,
    roofTint: '#b9b2a4',
  });
  city.parapet(C, poly, top, tint, 0.8);
  const D = C.details;
  const stone = col('#efe6d4');
  for (const i of facing(front, poly)) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % poly.length];
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    // Stone band over the shops and a cornice.
    city.edgeBox(D, p0, p1, CURB + ground - 0.15, 0.35, 0.5, 0.2, stone);
    city.edgeBox(D, p0, p1, top - 0.35, 0.35, 0.6, 0.25, stone, 0.4);
    if (L < 9 || floors < 3) continue;
    // Balconies up one bay, some with a rail and an awning.
    const u = r.pick([0.28, 0.5, 0.72]);
    const w = 3.0;
    const ex = (p1[0] - p0[0]) / L;
    const ez = (p1[1] - p0[1]) / L;
    const a = [p0[0] + ex * (L * u - w / 2), p0[1] + ez * (L * u - w / 2)];
    const bb = [p0[0] + ex * (L * u + w / 2), p0[1] + ez * (L * u + w / 2)];
    for (let f = 1; f < floors; f++) {
      const y = CURB + ground + (f - 1) * 3.2;
      city.edgeBox(D, a, bb, y + 0.05, 0.16, 1.1, 0.55, stone);
      city.edgeBox(D, a, bb, y + 1.02, 0.07, 0.07, 1.06, col('#3a3f45'));
      city.edgeBox(D, a, bb, y + 0.55, 0.05, 0.05, 1.06, col('#3a3f45'));
      for (const p of [a, bb]) city.edgeBox(D, [p[0] - ex * 0.03, p[1] - ez * 0.03], [p[0] + ex * 0.03, p[1] + ez * 0.03], y + 0.2, 0.9, 0.06, 1.06, col('#3a3f45'));
    }
  }
  return { C, top };
}

/** A rectangular house in a block; its colliders, roof and shop signs. */
function rectHouse(city, b, x0, z0, x1, z1, floors, opts = {}) {
  const poly = rectPoly(x0, z0, x1, z1);
  const { C, top } = house(city, poly, floors, city.frontFn(b), opts);
  city.collideRect(x0, z0, x1, z1, top - CURB);
  roofBits(city, C.details, x0, z0, x1, z1, top);
  if (opts.shops !== false) persianShops(city, () => city.storeFront(b, poly, CURB, null));
  return top;
}

function persianShops(city, fn) {
  city.shopSigns = TEHRAN_SHOPS;
  fn();
  city.shopSigns = null;
}

/** Two rows of brick houses with a lane between them. */
function tehran(city, b) {
  const r = city.rng;
  const L = b.lot;
  const deep = L.z1 - L.z0;
  const mz = (L.z0 + L.z1) / 2;
  const lane = deep > 38 ? 3 : 2;
  for (const [z0, z1] of [[L.z0, mz - lane], [mz + lane, L.z1]]) {
    let x = L.x0;
    while (L.x1 - x > 8) {
      const w = L.x1 - x < 26 ? L.x1 - x : r.range(12, 17);
      rectHouse(city, b, x, z0, x + w, z1, r.int(3, 7), { shops: r.chance(0.65) });
      x += w + (r.chance(0.3) ? 2.4 : 0);
    }
  }
  city.props.add('dumpster', L.x0 + 6, mz, Math.PI / 2);
  if (deep > 38) for (let x = L.x0 + 14; x < L.x1 - 4; x += 12) city.props.add('tree', x, mz, x);
  city.streetProps(b, { tree: 'tree', busStop: r.chance(0.35) ? r.pick(['z0', 'z1']) : null });
}

/** Rows of small shops with awnings; bigger blocks have a court with a pool between them. */
function bazaar(city, b) {
  const r = city.rng;
  const L = b.lot;
  const deep = L.z1 - L.z0;
  const d = deep > 34 ? 12 : (deep - 4) / 2;
  for (const [z0, z1] of [[L.z0, L.z0 + d], [L.z1 - d, L.z1]]) {
    let x = L.x0;
    while (L.x1 - x > 7) {
      const w = L.x1 - x < 21 ? L.x1 - x : r.range(9, 13);
      rectHouse(city, b, x, z0, x + w, z1, r.chance(0.7) ? r.int(1, 2) : 3);
      x += w;
    }
  }
  if (deep > 34) {
    const D = city.chunk(b.cx, b.cz).details;
    D.box(b.cx, CURB + 0.2, b.cz, 12, 0.4, 4, col('#d8d2c4'));
    D.box(b.cx, CURB + 0.405, b.cz, 11.2, 0.02, 3.2, col('#2f9fb6'));
    city.physics.addStatic(makeOBB(b.cx, b.cz, 6, 2, 0, CURB, CURB + 0.45, 'fountain'));
    for (const dx of [-14, -9.5, 9.5, 14]) city.props.add('tree', b.cx + dx, b.cz, dx);
    for (const dz of [-3.4, 3.4]) city.props.add('bench', b.cx, b.cz + dz, dz < 0 ? 0 : Math.PI);
  } else city.props.add('dumpster', b.cx, b.cz, Math.PI / 2);
  city.streetProps(b, { tree: 'tree', busStop: r.chance(0.3) ? 'z0' : null });
}

/** Chahar-bagh: crossing paths, a long pool on the axis, rows of cypresses, a small pavilion. */
function persianGarden(city, b) {
  const L = b.lot;
  const C = city.chunk(b.cx, b.cz);
  const D = C.details;
  const M = city.markings;
  const path = col('#e6d9bf');
  M.flat(L.x0, b.cz - 5, L.x1, b.cz + 5, CURB + 0.004, path);
  M.flat(b.cx - 2, L.z0, b.cx + 2, L.z1, CURB + 0.004, path);
  for (const s of [-1, 1]) {
    const x = b.cx + s * ((L.x1 - L.x0) / 4 + 1);
    const w = (L.x1 - L.x0) / 2 - 12;
    D.box(x, CURB + 0.2, b.cz, w, 0.4, 3, col('#d8d2c4'));
    D.box(x, CURB + 0.405, b.cz, w - 0.7, 0.02, 2.3, col('#2f9fb6'));
    for (let u = -2; u <= 2; u++) D.cylinder(x + (u * w) / 5.5, CURB + 0.4, b.cz, 0.05, 0.12, 0.8, 6, col('#cfeef2'));
    city.physics.addStatic(makeOBB(x, b.cz, w / 2, 1.5, 0, CURB, CURB + 0.45, 'fountain'));
  }
  // Pavilion where the paths meet: eight posts and a blue roof, open underneath.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const x = b.cx + Math.cos(a) * 3.1;
    const z = b.cz + Math.sin(a) * 3.1;
    D.cylinder(x, CURB, z, 0.14, 0.16, 3.1, 8, col('#f1ead9'));
    city.physics.addStatic(makeCircle(x, z, 0.18, CURB, CURB + 3.1, 'prop'));
  }
  D.cylinder(b.cx, CURB + 3.1, b.cz, 3.7, 3.7, 0.35, 8, col('#f1ead9'), { rotY: Math.PI / 8 });
  D.cylinder(b.cx, CURB + 3.45, b.cz, 0.4, 3.3, 1.7, 8, col('#2a8f9c'), { rotY: Math.PI / 8 });
  for (let x = L.x0 + 3; x < L.x1 - 1; x += 5) {
    if (Math.abs(x - b.cx) < 5) continue;
    for (const s of [-1, 1]) city.props.add('cypress', x, b.cz + s * 6.6, x, { scale: 0.9 + ((x * 7) % 3) * 0.06 });
  }
  const r = city.rng;
  for (let i = 0; i < 22; i++) {
    const x = r.range(L.x0 + 2, L.x1 - 2);
    const z = r.range(L.z0 + 2, L.z1 - 2);
    if (Math.abs(x - b.cx) < 4 || Math.abs(z - b.cz) < 9) continue;
    city.props.add(r.chance(0.6) ? 'tree' : 'bush', x, z, r.range(0, 6), { scale: r.range(0.8, 1.15) });
  }
  for (const [dx, dz, a] of [[-10, -4.2, 0], [10, -4.2, 0], [-10, 4.2, Math.PI], [10, 4.2, Math.PI]]) city.props.add('bench', b.cx + dx, b.cz + dz, a);
  city.streetProps(b, { tree: 'tree' });
}

/**
 * One of the four blocks round the Azadi square: a curved terrace of houses and shops looking at
 * the tower, and bigger buildings (or the bus and taxi terminal) in the corner behind it.
 */
function squareCorner(city, b) {
  const r = city.rng;
  const L = b.lot;
  const west = b.cx < 352;
  const north = b.cz < -32;
  const inLot = ([x, z]) => x >= L.x0 && x <= L.x1 && z >= L.z0 && z <= L.z1;
  // The terrace: houses with their fronts along the oval.
  const quarter = north ? (west ? 1 : 0) : west ? 2 : 3;
  const tA = quarter * (Math.PI / 2);
  const back = [];
  const G = 8.5; // front walls, metres outside the ring's kerb
  let t = tA + 0.13;
  let k = 0;
  while (t < tA + Math.PI / 2 - 0.13) {
    const w = r.range(13, 17);
    const [ax, az] = sqPoint(t, -G);
    const rate = Math.hypot((112 + G) * Math.sin(t), (84 + G) * Math.cos(t));
    const t1 = t + w / rate;
    const [bx, bz] = sqPoint(t1, -G);
    t = t1 + (k % 3 === 2 ? 0.05 : 0.012);
    k++;
    const l = Math.hypot(bx - ax, bz - az);
    const ex = (bx - ax) / l;
    const ez = (bz - az) / l;
    const [nx, nz] = sqNormal((t1 + t) / 2, 0);
    let ox = ez;
    let oz = -ex;
    if (ox * nx + oz * nz < 0) (ox = -ox), (oz = -oz);
    let deep = 14;
    const corner = (p, d) => [p[0] + ox * d, p[1] + oz * d];
    while (deep > 6 && !(inLot(corner([ax, az], deep)) && inLot(corner([bx, bz], deep)))) deep -= 1;
    if (deep <= 6 || !inLot([ax, az]) || !inLot([bx, bz])) continue;
    // Corners wound like rectPoly: the walls face outwards.
    let poly = [[ax, az], [bx, bz], corner([bx, bz], deep), corner([ax, az], deep)];
    const area = poly.reduce((s, p, i) => s + p[0] * poly[(i + 1) % 4][1] - poly[(i + 1) % 4][0] * p[1], 0);
    if (area > 0) poly = [poly[1], poly[0], poly[3], poly[2]];
    const front = (i, p0, p1) => {
      const mx = (p0[0] + p1[0]) / 2 - (ax + bx) / 2;
      const mz = (p0[1] + p1[1]) / 2 - (az + bz) / 2;
      return Math.hypot(mx, mz) < 1;
    };
    const special = k === 3 ? (west && north ? 'fa_hotel' : !west && north ? 'fa_cinema' : west ? 'fa_bank' : null) : null;
    const floors = special === 'fa_hotel' ? 9 : special ? 5 : r.int(3, 6);
    const { C, top } = house(city, poly, floors, front, { tint: special ? '#f3ead8' : undefined });
    const cx = (poly[0][0] + poly[2][0]) / 2;
    const cz = (poly[0][1] + poly[2][1]) / 2;
    const box = makeOBB(cx, cz, l / 2, deep / 2, Math.atan2(-ez, ex), CURB, top, 'building');
    city.physics.addStatic(box);
    back.push(box);
    C.details.box(cx, top + 0.7, cz, 2.6, 1.4, 2.6, col('#d8cbb4'));
    // Shop signs along the front, over a striped awning.
    const shops = l > 14 ? 2 : 1;
    for (let q = 0; q < shops; q++) {
      const u = (q + 0.5) / shops;
      const sx = ax + (bx - ax) * u - ox * 0.45;
      const sz = az + (bz - az) * u - oz * 0.45;
      const id = special && q === 0 ? special : r.pick(TEHRAN_SHOPS);
      city.sign(sx, CURB + 3.35, sz, -ox, -oz, id, 0.95, l / shops - 1);
      dressShop(city, id, sx, sz, -ox, -oz, l / shops);
      awning(city, C.details, [ax + (bx - ax) * (u - 0.42 / shops), az + (bz - az) * (u - 0.42 / shops)], [ax + (bx - ax) * (u + 0.42 / shops), az + (bz - az) * (u + 0.42 / shops)], -ox, -oz, r.pick(['#b3332c', '#1f7a5c', '#d08a1f', '#27508f']));
    }
    if (special) {
      city.sign((ax + bx) / 2 - ox * 0.3, top - 2.6, (az + bz) / 2 - oz * 0.3, -ox, -oz, special, 1.9, l - 2);
      const outline = [[ax - ox * 0.1, az - oz * 0.1], [bx - ox * 0.1, bz - oz * 0.1]];
      city.neonOutline(C, outline, top + 0.85, special === 'fa_cinema' ? '#ff3c8e' : '#25f4ee', [0]);
    }
  }
  // Behind the terrace, in the outer corner of the block.
  const free = (x0, z0, x1, z1) => {
    const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [(x0 + x1) / 2, z0], [(x0 + x1) / 2, z1], [x0, (z0 + z1) / 2], [x1, (z0 + z1) / 2]];
    return pts.every((p) => inLot(p) && back.every((c) => {
      const dx = p[0] - c.x;
      const dz = p[1] - c.z;
      return Math.abs(dx * c.c - dz * c.s) > c.hx + 2 || Math.abs(dx * c.s + dz * c.c) > c.hz + 2;
    }));
  };
  const X = (d) => (west ? L.x0 + d : L.x1 - d);
  const Z = (d) => (north ? L.z0 + d : L.z1 - d);
  if (!west && !north) terminal(city, b);
  else {
    const put = (dx0, dz0, dx1, dz1, floors) => {
      const x0 = Math.min(X(dx0), X(dx1));
      const x1 = Math.max(X(dx0), X(dx1));
      const z0 = Math.min(Z(dz0), Z(dz1));
      const z1 = Math.max(Z(dz0), Z(dz1));
      if (free(x0, z0, x1, z1)) rectHouse(city, b, x0, z0, x1, z1, floors);
    };
    put(0, 0, 20, 20, r.int(8, 11));
    put(23, 0, 41, 15, r.int(5, 7));
    put(0, 23, 15, 41, r.int(5, 7));
    put(44, 0, 60, 12, 4);
    put(0, 44, 12, 60, 4);
  }
  squareFurniture(city, b, tA);
}

function awning(city, D, p0, p1, nx, nz, color) {
  const n = Math.max(2, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 1.1));
  const y = CURB + 3.2;
  for (let k = 0; k < n; k++) {
    const at = (u) => [p0[0] + (p1[0] - p0[0]) * u, p0[1] + (p1[1] - p0[1]) * u];
    const [ax, az] = at(k / n);
    const [bx, bz] = at((k + 1) / n);
    const c = k % 2 ? col('#ffffff') : col(color);
    const a = [ax, y, az];
    const b = [bx, y, bz];
    const d = [ax + nx * 1.6, y - 0.55, az + nz * 1.6];
    const e = [bx + nx * 1.6, y - 0.55, bz + nz * 1.6];
    D.quad(a, b, e, d, c);
    D.quad(d, e, b, a, c);
  }
}

/** Trees, lamps and benches along the oval pavement and the straight sides of a corner block. */
function squareFurniture(city, b, tA) {
  for (let i = 0; i < 9; i++) {
    const t = tA + 0.14 + ((Math.PI / 2 - 0.28) * i) / 8;
    if (i % 2 === 0) {
      const [x, z] = sqPoint(t, -0.8);
      const [nx, nz] = sqNormal(t);
      city.props.add('lamp', x, z, Math.atan2(-nx, -nz));
    } else if (i !== 4 && i !== 3 && i !== 5) {
      const [x, z] = sqPoint(t, -1.7);
      city.props.add('chenar', x, z, i);
    } else if (i !== 4) {
      const [x, z] = sqPoint(t, -5.4);
      const [nx, nz] = sqNormal(t);
      city.props.add('bench', x, z, Math.atan2(-nx, -nz));
    }
  }
  const outX = b.cx < 352 ? b.x0 + 0.7 : b.x1 - 0.7;
  const outZ = b.cz < -32 ? b.z0 + 0.7 : b.z1 - 0.7;
  for (let z = b.z0 + 12; z < b.z1 - 8; z += 28) {
    if (squareAt(outX, z, 6)) continue;
    city.props.add('lamp', outX, z, b.cx < 352 ? -Math.PI / 2 : Math.PI / 2);
    city.props.add('chenar', outX + (b.cx < 352 ? 1 : -1), z + 14, z);
  }
  for (let x = b.x0 + 12; x < b.x1 - 8; x += 28) {
    city.props.add('lamp', x, outZ, b.cz < -32 ? Math.PI : 0);
    if (x + 14 < b.x1 - 6) city.props.add('chenar', x + 14, outZ + (b.cz < -32 ? 1 : -1), x);
  }
}

/** Bus bays and a taxi rank behind the south-east terrace. */
function terminal(city, b) {
  const L = b.lot;
  const C = city.chunk(L.x1 - 20, L.z1 - 20);
  const D = C.details;
  const x1 = L.x1 - 1;
  const z1 = L.z1 - 1;
  const x0 = x1 - 40;
  const z0 = z1 - 25;
  city.markings.flat(x0, z0, x1, z1, CURB + 0.008, col('#55595f'));
  const yellow = col('#f5c33b');
  const white = col('#f2f2ee');
  // Three bus bays with a shelter each.
  for (let i = 0; i < 3; i++) {
    const x = x0 + 5 + i * 8;
    for (const dx of [-2, 2]) city.markings.flat(x + dx - 0.07, z0 + 1, x + dx + 0.07, z0 + 14, CURB + 0.012, white);
    if (i !== 1) bus(city, D, x, z0 + 7.6, i === 0 ? '#c8322b' : '#2e7fc2');
  }
  for (let x = x0 + 4; x < x0 + 24; x += 9) {
    city.props.add('busstop', x + 1, z0 - 1.6, 0);
  }
  D.box(x0 + 13, CURB + 4.2, z0 - 2.2, 0.2, 8.4, 0.2, col('#4b5058'));
  city.sign(x0 + 13, CURB + 6.9, z0 - 2.0, 0, 1, 'fa_bus', 1.3, 8);
  city.sign(x0 + 13, CURB + 6.9, z0 - 2.4, 0, -1, 'fa_bus', 1.3, 8);
  city.physics.addStatic(makeCircle(x0 + 13, z0 - 2.2, 0.2, CURB, CURB + 8, 'prop'));
  // The taxi rank.
  for (let i = 0; i < 4; i++) {
    const x = x1 - 2.2 - i * 3.2;
    city.markings.flat(x - 1.6, z1 - 7, x - 1.48, z1 - 1, CURB + 0.012, yellow);
    if (i % 2 === 0) city.taxiSpots.push({ x, z: z1 - 4, heading: Math.PI });
  }
  D.box(x1 - 6.5, CURB + 3.2, z0 + 11, 0.2, 6.4, 0.2, col('#4b5058'));
  city.sign(x1 - 6.5, CURB + 5.4, z0 + 11.15, 0, 1, 'fa_taxi', 1.0, 6);
  city.sign(x1 - 6.5, CURB + 5.4, z0 + 10.85, 0, -1, 'fa_taxi', 1.0, 6);
  city.physics.addStatic(makeCircle(x1 - 6.5, z0 + 11, 0.2, CURB, CURB + 6, 'prop'));
}

/** A city bus waiting at its bay (its nose towards +z). */
function bus(city, D, x, z, color) {
  const c = col(color);
  const glass = col('#27343d');
  const y = CURB;
  D.box(x, y + 1.05, z, 2.5, 1.3, 11.4, c, { bottom: true });
  D.box(x, y + 2.25, z, 2.46, 1.15, 11.3, glass);
  D.box(x, y + 2.98, z, 2.5, 0.34, 11.4, col('#f1f1ec'));
  D.box(x, y + 3.25, z - 1.5, 1.6, 0.24, 3.4, col('#d4d7d6'));
  for (let i = -4; i <= 4; i++) D.box(x, y + 2.25, z + i * 1.28, 2.5, 1.15, 0.1, c, { top: false });
  for (const s of [-1, 1]) for (const dz of [-3.4, 3.6]) D.addGeometry(WHEEL, new THREE.Matrix4().makeTranslation(x + s * 1.14, y + 0.48, z + dz), col('#17191c'));
  D.box(x, y + 0.72, z + 5.72, 2.3, 0.3, 0.06, col('#2a2d31'));
  for (const s of [-0.85, 0.85]) {
    D.box(x + s, y + 0.95, z + 5.73, 0.4, 0.22, 0.05, col('#fff6da'));
    D.box(x + s, y + 1.1, z - 5.73, 0.3, 0.4, 0.05, col('#a31919'));
  }
  city.sign(x, y + 2.86, z + 5.72, 0, 1, 'fa_azadi', 0.36, 2.2);
  city.physics.addStatic(makeOBB(x, z, 1.25, 5.7, 0, CURB, CURB + 3.3, 'static'));
}
const WHEEL = new THREE.CylinderGeometry(0.48, 0.48, 0.3, 14).rotateZ(Math.PI / 2);

// ------------------------------------------------------------------ the edge of the map

const MURAL = ['#ff6f91', '#ffc75f', '#00c9a7', '#845ec2', '#4d8076', '#ff9671'];
const TILES = ['#1f8f9c', '#e7dcc4', '#2f6fae', '#e7dcc4'];

/** Pavement, trees, lamps and the boundary wall beyond the outermost roads. */
export function buildVerges(city) {
  const x0 = H_EXTENT.x0;
  const step = 60;
  const side = (box, sides, wall, seed) =>
    city.job(
      box,
      () => {
        const [a, b, c, d] = box;
        city.slab(a, b, c, d, sides, { type: 'strip', lot: city.innerLot(a, b, c, d, sides) });
        const D = city.chunk((a + c) / 2, (b + d) / 2).details;
        const alongX = wall[1] === wall[3];
        const len = alongX ? wall[2] - wall[0] : wall[3] - wall[1];
        const n = Math.max(1, Math.round(len / 10));
        for (let i = 0; i < n; i++) {
          const u = ((i + 0.5) * len) / n;
          const x = alongX ? wall[0] + u : wall[0];
          const z = alongX ? wall[1] : wall[1] + u;
          const pal = x > 215 ? TILES : MURAL;
          D.box(x, CURB + 1.75, z, alongX ? len / n + 0.02 : 0.6, 3.5, alongX ? 0.6 : len / n + 0.02, col(pal[Math.abs(Math.round((x + z) / 10)) % pal.length]), { topColor: col('#d9d3c7') });
        }
        const inx = alongX ? 0 : -1;
        const inz = alongX ? (wall[1] < 0 ? 1 : -1) : 0;
        const kerb = 6.0; // from the wall to the lamps
        for (let u = 14; u < len; u += 30) {
          const x = (alongX ? wall[0] + u : wall[0]) + inx * kerb;
          const z = (alongX ? wall[1] : wall[1] + u) + inz * kerb;
          city.props.add('lamp', x, z, Math.atan2(inx, inz));
          city.props.add(x > 215 ? 'cypress' : 'palm', x - inx * 4 + (alongX ? 15 : 0), z - inz * 4 + (alongX ? 0 : 15), u);
        }
      },
      seed,
    );
  for (let x = x0; x < WORLD.x1; x += step) {
    const e = Math.min(WORLD.x1, x + step);
    if (e - x < 2) continue;
    side([x, WORLD.z0, e, V_EXTENT.z0], { x0: false, x1: false, z0: false, z1: true }, [x, WORLD.z0 + 0.7, e, WORLD.z0 + 0.7], 501 + x);
    side([x, V_EXTENT.z1, e, WORLD.z1], { x0: false, x1: false, z0: true, z1: false }, [x, WORLD.z1 - 0.7, e, WORLD.z1 - 0.7], 901 + x);
  }
  for (let z = V_EXTENT.z0; z < V_EXTENT.z1; z += step) {
    const e = Math.min(V_EXTENT.z1, z + step);
    // Where the forest road goes through, the pavement stops on both sides of it.
    const gate = GATES.find((g) => g.z > z && g.z < e);
    const x = H_EXTENT.x1;
    const piece = (a, b, sides, seed) => side([x, a, WORLD.x1, b], { x0: true, x1: false, z0: false, z1: false, ...sides }, [WORLD.x1 - 0.7, a, WORLD.x1 - 0.7, b], seed);
    if (!gate) {
      piece(z, e, {}, 1301 + z);
      continue;
    }
    const a = gate.z - GATE_HALF;
    const b = gate.z + GATE_HALF;
    if (a - z > 1) piece(z, a, { z1: true }, 1301 + z);
    if (e - b > 1) piece(b, e, { z0: true }, 1701 + z);
    city.geoJob([x, a, WORLD.x1, b], () => {
      city.ground.flat(x, a, WORLD.x1 + 0.3, b, 0, col(LOOK.asphalt), 9);
      for (const s of [-1, 1]) city.stripe(x + 1, gate.z + s * 0.14, WORLD.x1, gate.z + s * 0.14, 0, 0.1, col('#d9a92c'));
    });
  }
  // One long collider per side.
  const wall = (ax, az, bx, bz) => city.physics.addStatic(makeOBB((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) / 2 + 0.4, Math.abs(bz - az) / 2 + 0.4, 0, -2, 5, 'wall'));
  wall(x0 - 8, WORLD.z0 + 0.7, WORLD.x1, WORLD.z0 + 0.7);
  wall(x0 - 8, WORLD.z1 - 0.7, WORLD.x1, WORLD.z1 - 0.7);
  let from = WORLD.z0;
  for (const g of [...GATES].sort((p, q) => p.z - q.z)) {
    wall(WORLD.x1 - 0.7, from, WORLD.x1 - 0.7, g.z - GATE_HALF - 0.4);
    from = g.z + GATE_HALF + 0.4;
  }
  wall(WORLD.x1 - 0.7, from, WORLD.x1 - 0.7, WORLD.z1);
}
