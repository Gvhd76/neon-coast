import { col } from './MeshBuilder.js';
import { TILE } from './Textures.js';
import { TEHRAN_SHOPS } from './Signs.js';
import { cooler } from './StreetLife.js';
import { CURB, BLOCKS } from './CityLayout.js';
import { rectPoly } from './CityBuilder.js';
import { townHouses } from './TownPlan.js';

// The houses of the city, on the footprints TownPlan.js has laid out. Each is drawn straight, in a
// frame of its own, with its front towards +z.

const GROUP = 5; // houses drawn in one go

export function buildHouses(city) {
  const all = townHouses();
  for (let i = 0; i < all.length; ) {
    const list = [];
    while (i < all.length && list.length < GROUP && (!list.length || all[i].block === list[0].block)) list.push(all[i++]);
    const r = (h) => Math.hypot(h.w, h.d) / 2;
    const box = [Math.min(...list.map((h) => h.x - r(h))), Math.min(...list.map((h) => h.z - r(h))), Math.max(...list.map((h) => h.x + r(h))), Math.max(...list.map((h) => h.z + r(h)))];
    city.job(box, () => list.forEach((h) => drawHouse(city, h)), 20011 + i * 7);
  }
}

/** Every neighbourhood has its own few colours of stone and brick. */
const BRICK = ['#e6c79a', '#dcb88a', '#efdcbc', '#d9a77c', '#f3ead8', '#cfd3d2', '#e2d6c4', '#c9a07a', '#ddd9cf', '#ead2ae'];
const tones = new Map();
function tone(r, quarter) {
  if (!tones.has(quarter)) {
    let h = 7;
    for (const c of quarter) h = (h * 31 + c.charCodeAt(0)) % 9973;
    tones.set(quarter, [0, 3, 7].map((k) => BRICK[(h + k) % BRICK.length]));
  }
  return r.pick(tones.get(quarter));
}

function drawHouse(city, h) {
  const r = city.rng;
  const cx = Math.round(h.x);
  const cz = Math.round(h.z);
  const [x0, z0, x1, z1] = [cx - h.w / 2, cz - h.d / 2, cx + h.w / 2, cz + h.d / 2];
  // Edges as rectPoly winds them: 0 the front, 1 right, 2 back, 3 left.
  const front = h.kind === 'inner' ? (i) => i === 0 || i === 2 : (i) => i === 0 || (i === 1 && h.ends[1]) || (i === 3 && h.ends[0]);
  const b = { type: 'house', lot: { x0, x1, z0, z1 }, front };
  const tint = tone(r, BLOCKS[h.block].quarter);
  city.framed({ cx, cz, x: h.x, z: h.z, h: h.h, c: Math.cos(h.h), s: Math.sin(h.h) }, () => {
    if (h.zone === 'industry' || h.zone === 'airport') warehouse(city, x0, z0, x1, z1, front);
    else if (h.zone === 'tall' && h.floors > 8 && Math.min(h.w, h.d) > 11.5) city.tower(b, x0, z0, x1, z1, 10 + h.floors * 3.4, r.int(0, 2));
    else rectHouse(city, b, x0, z0, x1, z1, h.floors, { shops: h.shops, tint });
  });
}

function warehouse(city, x0, z0, x1, z1, front) {
  const r = city.rng;
  const tint = r.pick(['#d9d4cc', '#cfd8dc', '#e3d5c2', '#c9d6c4']);
  const poly = rectPoly(x0, z0, x1, z1);
  const h = r.range(7, 11);
  const C = city.facade(poly, CURB, CURB + h, { tint, groundH: 5, groundTile: TILE.ROLLUP, upperTile: TILE.WAREHOUSE, sideTile: TILE.WAREHOUSE, sideGround: TILE.WAREHOUSE, floorH: 3, bayW: 6, front });
  city.collideRect(x0, z0, x1, z1, h);
  city.parapet(C, poly, CURB + h, tint, 0.5);
  // Skylights.
  for (let x = x0 + 4; x < x1 - 4; x += 7) C.details.box(x, CURB + h + 0.4, (z0 + z1) / 2, 3, 0.8, (z1 - z0) * 0.5, col('#9fc2cc'));
}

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
