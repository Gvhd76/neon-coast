import { col } from './MeshBuilder.js';
import { TILE, atlasRect } from './Textures.js';
import { TEHRAN_SHOPS } from './Signs.js';
import { cooler } from './StreetLife.js';
import { CURB, BLOCKS } from './CityLayout.js';
import { rectPoly } from './CityBuilder.js';
import { KERBS, townHouses } from './TownPlan.js';
import { styleOf } from './Quarters.js';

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

/** Every neighbourhood uses only a few of its family's colours. */
const tones = new Map();
function tone(r, quarter, S) {
  if (!tones.has(quarter)) {
    let h = 7;
    for (const c of quarter) h = (h * 31 + c.charCodeAt(0)) % 9973;
    const n = S.tints.length;
    tones.set(quarter, [...new Set([0, 1, 3].map((k) => S.tints[(h + k) % n]))]);
  }
  return r.pick(tones.get(quarter));
}

function drawHouse(city, h) {
  const r = city.rng;
  const quarter = BLOCKS[h.block].quarter;
  const S = styleOf(quarter, h.zone);
  const cx = Math.round(h.x);
  const cz = Math.round(h.z);
  const [x0, z0, x1, z1] = [cx - h.w / 2, cz - h.d / 2, cx + h.w / 2, cz + h.d / 2];
  // Edges as rectPoly winds them: 0 the front, 1 right, 2 back, 3 left.
  const front = h.kind === 'inner' ? (i) => i === 0 || i === 2 : (i) => i === 0 || (i === 1 && h.ends[1]) || (i === 3 && h.ends[0]);
  const b = { type: 'house', lot: { x0, x1, z0, z1 }, front };
  const opts = { shops: h.shops, tint: tone(r, quarter, S), S };
  const big = Math.min(h.w, h.d) > 11.5;
  city.framed({ cx, cz, x: h.x, z: h.z, h: h.h, c: Math.cos(h.h), s: Math.sin(h.h) }, () => {
    if (S.shed) warehouse(city, x0, z0, x1, z1, front);
    else if (S.towers === 'office' && h.floors > 8 && big) city.tower(b, x0, z0, x1, z1, 10 + h.floors * 3.4, r.int(0, 3));
    else if (h.floors > 8 && big) homesTower(city, b, x0, z0, x1, z1, h.floors, opts);
    else rectHouse(city, b, x0, z0, x1, z1, h.floors, opts);
    const left = h.alley < 0 ? x0 - h.gap : x1;
    if (h.alley && S.gate && gateFits(h, left - cx, z1 - cz - 0.7)) alleyGate(city, S.gate, left, z1, h.gap);
    if (S.garden && h.kind === 'street' && !h.shops && !h.ends[0] && !h.ends[1]) frontGarden(city, x0, x1, z1);
  });
}

const ROSE = ['#d8304e', '#fff4ec', '#f08aa8'];
const VINE = ['#b04ac0', '#e05a9a'];
const HEDGE = ['#4f7a3a', '#5d8a42', '#3f6b35'];

/** Do both posts of the gate (`left`, z: from the middle of the house) leave the pavement free? */
function gateFits(h, left, z) {
  return [left + 0.3, left + h.gap - 0.3].every((x) => KERBS[h.block].nearest(h.x + x * Math.cos(h.h) + z * Math.sin(h.h), h.z - x * Math.sin(h.h) + z * Math.cos(h.h)).d > 4);
}

/** What stands where an alley leaves the street: open, so that one can walk in. x = its left side. */
function alleyGate(city, kind, x, z, gap) {
  const r = city.rng;
  const D = city.chunk(x, z).details;
  const y = CURB;
  const zz = z - 0.7;
  const post = kind === 'steel' ? col('#d8d3c8') : kind === 'garden' ? col('#c9a77c') : col('#c08a5a');
  for (const px of [x + 0.3, x + gap - 0.3]) {
    D.box(px, y + 1.35, zz, 0.5, 2.7, 0.5, post);
    D.box(px, y + 2.76, zz, 0.62, 0.12, 0.62, col('#efe6d4'));
    city.collideRect(px - 0.25, zz - 0.25, px + 0.25, zz + 0.25, 2.8, CURB, 'wall');
  }
  if (kind === 'arch') {
    // A round brick arch from post to post.
    const n = 7;
    const m = x + gap / 2;
    const R = gap / 2 - 0.45;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * ((i + 0.5) / n);
      D.box(m - Math.cos(a) * R, y + 2.75 + Math.sin(a) * 1.0, zz, (R * Math.PI) / n * 0.78, 0.42, 0.44, post, { rotZ: 0 });
    }
    D.box(m, y + 4.05, zz, gap - 0.3, 0.3, 0.5, col('#efe6d4'));
    return;
  }
  // Two leaves of a gate, standing open.
  const leaf = col(r.pick(kind === 'garden' ? ['#1f6b3a', '#274d6b', '#5a2f1a'] : ['#6d747b', '#8a8f94', '#2f3338']));
  for (const s of [-1, 1]) {
    const px = s < 0 ? x + 0.62 : x + gap - 0.62;
    D.box(px, y + 1.15, zz - 0.95, 0.07, 2.1, 1.6, leaf);
    for (let k = 0; k < 3; k++) D.box(px - s * 0.05, y + 1.15, zz - 0.4 - k * 0.55, 0.04, 1.8, 0.08, col('#e0b84a'));
  }
  if (kind !== 'garden') return;
  // Vines over the top.
  for (let k = 0; k < 6; k++) {
    const u = x + 0.4 + (k / 5) * (gap - 0.8);
    D.box(u, y + 2.85 + (k % 2) * 0.14, zz, 0.6, 0.3 + (k % 3) * 0.1, 0.42, col(HEDGE[k % 3]), { rotY: k });
    city.props.add('hedge', u, zz, k, { y: y + 2.62 + (k % 2) * 0.14, noCollider: true, color: VINE[k % 2] });
  }
}

/** A low wall with a hedge and roses in front of a northern house, open in the middle. */
function frontGarden(city, x0, x1, z) {
  const D = city.chunk((x0 + x1) / 2, z).details;
  const m = (x0 + x1) / 2;
  for (const [a, b] of [[x0 + 0.4, m - 1.9], [m + 1.9, x1 - 0.4]]) {
    const w = b - a;
    if (w < 1.5) continue;
    const c = (a + b) / 2;
    D.box(c, CURB + 0.3, z + 0.42, w, 0.6, 0.55, col('#e6dcc8'));
    // (From afar only the core of the hedge is drawn; the leaves and roses come with the props.)
    D.box(c, CURB + 0.78, z + 0.42, w - 0.2, 0.4, 0.34, col(HEDGE[Math.abs(Math.round(a)) % 3]));
    const n = Math.max(1, Math.round((w - 0.1) / 1.15));
    for (let i = 0; i < n; i++) {
      const u = a + 0.05 + ((i + 0.5) * (w - 0.1)) / n;
      city.props.add('hedge', u, z + 0.42, i % 2 ? Math.PI : 0, { y: CURB + 0.57, noCollider: true, color: ROSE[Math.abs(Math.round(u * 3)) % 3] });
    }
    city.collideRect(a, z + 0.15, b, z + 0.7, 1.05, CURB, 'wall');
  }
}

/**
 * A tall block of flats: a lobby, floors of balconies, a frame over the roof. (Offices are towers of
 * CityBuilder.)
 */
function homesTower(city, b, x0, z0, x1, z1, floors, opts) {
  const r = city.rng;
  const { tint } = opts;
  const ground = 4.6;
  const top = CURB + ground + (floors - 1) * 3.15;
  const tile = r.pick(opts.S.walls);
  // Two wings of different height and a stair tower between them.
  const mid = (x0 + x1) / 2;
  const low = top - 3.15 * r.int(1, 3);
  const side = r.chance(0.5);
  let C = null;
  for (const [a, c, y, k] of [[x0, mid - 1.4, side ? top : low, 0], [mid + 1.4, x1, side ? low : top, 1]]) {
    const poly = rectPoly(a, z0, c, z1);
    C = city.facade(poly, CURB, y, { tint, groundH: ground, groundTile: TILE.LOBBY, upperTile: TILE[tile], sideTile: TILE.RES, sideGround: TILE.PILOT, floorH: 3.15, bayW: 4, front: (i) => i !== (k ? 3 : 1), roofTint: '#b9b2a4' });
    city.parapet(C, poly, y, tint, 1);
    city.edgeBox(C.details, poly[0], poly[1], CURB + ground - 0.2, 0.4, 0.9, 0.35, col('#efe6d4'));
    C.details.box((a + c) / 2, y + 0.7, (z0 + z1) / 2, 2.2, 1.4, 1.6, col('#c5ccd1'));
  }
  const accent = r.pick(['#a8553a', '#5a7a8c', '#8c8478', '#b58a4e']);
  const stair = rectPoly(mid - 1.4, z0 + 0.8, mid + 1.4, z1 + 0.5);
  city.facade(stair, CURB, top + 3.2, { tint: accent, upperTile: TILE.RIB, floorH: 3.15, bayW: 2.8, roofTint: '#8f8c88' });
  C.details.box(mid, CURB + 3.2, z1 + 1.6, 4.6, 0.22, 2.4, col('#e8e4da'));
  C.neon.box(mid, top + 3.4, z1, 0.35, 0.35, 0.35, col('#ff2a2a'));
  city.collideRect(x0, z0, x1, z1, top - CURB);
  if (opts.shops) shopFront(city, b, rectPoly(x0, z0, x1, z1), opts.S);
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

/** Evaporative coolers, a water tank, a dish and a stair house on a flat roof. */
function roofBits(city, D, x0, z0, x1, z1, top) {
  const r = city.rng;
  const n = Math.min(3, Math.max(1, Math.round(((x1 - x0) * (z1 - z0)) / 55)));
  for (let i = 0; i < n; i++) {
    const x = r.range(x0 + 1.5, x1 - 1.5);
    const z = r.range(z0 + 1.5, z1 - 1.5);
    cooler(city.chunk(x, z).goods, x, top, z, i);
  }
  if (x1 - x0 > 8.5) D.box((x0 + x1) / 2, top + 1.2, (z0 + z1) / 2, 2.8, 2.4, 3.2, col('#d8cbb4'));
  D.cylinder(x1 - 2, top, z0 + 2, 0.75, 0.75, 1.3, 10, col('#e4e8ea'));
}

const SHEET = ['#8f3b2e', '#3f6f8a', '#4a7a52', '#8a8f94', '#a5542f', '#5d6d78'];

/** A roof of painted sheet metal with four slopes over a rectangle. */
function hipRoof(city, C, x0, z0, x1, z1, y) {
  const r = city.rng;
  const over = 0.6;
  const [a, b, c, d] = [x0 - over, z0 - over, x1 + over, z1 + over];
  const w = c - a;
  const l = d - b;
  const half = Math.min(w, l) / 2;
  const H = half * 0.52;
  const [p, q] = w > l ? [[a + half, (b + d) / 2], [c - half, (b + d) / 2]] : [[(a + c) / 2, b + half], [(a + c) / 2, d - half]];
  const tint = col(r.pick(SHEET));
  const at = { atlas: atlasRect(TILE.ROOF), seed: 0.5 };
  const shade = [1.12, 0.94, 0.8, 1.0];
  const P = (k, h) => [k[0], y + h, k[1]];
  const quad = (k, l0, l1, u1, u0) => {
    const e = Math.hypot(l1[0] - l0[0], l1[1] - l0[1]);
    city.chunk((x0 + x1) / 2, (z0 + z1) / 2).buildings.quad(P(l0, 0), P(l1, 0), P(u1, H), P(u0, H), tint.clone().multiplyScalar(shade[k]), [[0, 0], [e / 4, 0], [e / 4, 1.2], [0, 1.2]], at);
  };
  const [sw, se, ne, nw] = [[a, d], [c, d], [c, b], [a, b]];
  if (w > l) {
    quad(0, sw, se, q, p);
    quad(1, se, ne, q, q);
    quad(2, ne, nw, p, q);
    quad(3, nw, sw, p, p);
  } else {
    quad(0, sw, se, q, q);
    quad(1, se, ne, p, q);
    quad(2, ne, nw, p, p);
    quad(3, nw, sw, q, p);
  }
  // The eaves from below, and a chimney.
  C.details.box((a + c) / 2, y - 0.09, (b + d) / 2, w, 0.16, l, col('#8a6a48'), { bottom: true });
  C.details.box((x0 + x1) / 2 + w * 0.2, y + H * 0.75, (z0 + z1) / 2, 0.6, 1.5, 0.6, col('#b98a5c'));
}

/**
 * A Tehran house on any four-cornered footprint (`poly` wound like rectPoly): shops or a car park and
 * a door below, flats above with balconies. `front(edge)` says which walls face a street.
 */
function house(city, poly, floors, front, opts) {
  const r = city.rng;
  const { tint, S } = opts;
  const ground = floors === 1 ? 3.7 : S.family === 'bazaar' ? 4.6 : 4.2;
  const top = CURB + ground + (floors - 1) * 3.2;
  const wall = r.pick(S.walls);
  const shops = opts.shops !== false;
  const base = shops ? (S.family === 'bazaar' || S.family === 'south' || S.family === 'centre' ? r.pick(['STORE', 'SHOP2', ...S.ground.filter((k) => k === 'BAZAAR' || k === 'SHOP2'), 'SHUTTER']) : r.pick(['STORE', 'STORE', 'SHUTTER'])) : floors === 1 ? wall : r.pick(S.ground.filter((k) => k !== 'SHOP2' && k !== 'BAZAAR').concat('LOBBY'));
  const plain = wall === 'SOUTH' || wall === 'OLDBRICK' ? 'SOUTH' : 'SIDE';
  const C = city.facade(poly, CURB, top, {
    tint,
    groundH: ground,
    groundTile: TILE[base],
    upperTile: TILE[wall],
    sideTile: TILE[plain],
    sideGround: TILE[plain],
    floorH: 3.2,
    bayW: 3.8,
    front,
    roofTint: '#b9b2a4',
  });
  const hip = S.roof === 'hip';
  if (!hip) city.parapet(C, poly, top, tint, 0.8);
  const D = C.details;
  const stone = col(S.family === 'south' ? '#dcc8a2' : '#efe6d4');
  for (const i of facing(front, poly)) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % poly.length];
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    // Stone band over the shops and a cornice.
    if (floors > 1) city.edgeBox(D, p0, p1, CURB + ground - 0.15, 0.35, 0.5, 0.2, stone);
    if (!hip) city.edgeBox(D, p0, p1, top - 0.35, wall === 'ROMAN' ? 0.7 : 0.35, wall === 'ROMAN' ? 0.95 : 0.6, 0.25, stone, 0.4);
    const ex = (p1[0] - p0[0]) / L;
    const ez = (p1[1] - p0[1]) / L;
    if (wall === 'ROMAN' && i === 0 && floors > 2) {
      // Four real columns on the ground floor carry a balcony, and a gable crowns the front.
      const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      const n = [-ez, ex];
      if (!shops) {
        for (const u of [-3, -1.6, 1.6, 3]) D.cylinder(mid[0] + ex * u + n[0] * 1.0, CURB, mid[1] + ez * u + n[1] * 1.0, 0.2, 0.25, ground - 0.1, 8, stone);
        city.edgeBox(D, [mid[0] - ex * 3.5, mid[1] - ez * 3.5], [mid[0] + ex * 3.5, mid[1] + ez * 3.5], CURB + ground - 0.1, 0.4, 1.5, 0.75, stone);
      }
      for (let k = 0; k < 4; k++) city.edgeBox(D, [mid[0] - ex * (3.6 - k * 0.95), mid[1] - ez * (3.6 - k * 0.95)], [mid[0] + ex * (3.6 - k * 0.95), mid[1] + ez * (3.6 - k * 0.95)], top + 0.35 + k * 0.42, 0.42, 0.5, 0.05, stone);
      continue;
    }
    if (L < 8 || floors < 2 || !r.chance(S.balcony * (floors > 2 ? 1.4 : 0.8))) continue;
    // Balconies up one bay.
    const u = r.pick([0.28, 0.5, 0.72]);
    const w = Math.min(3, L * 0.32);
    const a = [p0[0] + ex * (L * u - w / 2), p0[1] + ez * (L * u - w / 2)];
    const bb = [p0[0] + ex * (L * u + w / 2), p0[1] + ez * (L * u + w / 2)];
    const rail = col(wall === 'STONE' ? '#2a2622' : '#3a3f45');
    for (let f = 1; f < floors; f++) {
      const y = CURB + ground + (f - 1) * 3.2;
      city.edgeBox(D, a, bb, y + 0.05, 0.16, 1.1, 0.55, stone);
      city.edgeBox(D, a, bb, y + 1.02, 0.07, 0.07, 1.06, rail);
      city.edgeBox(D, a, bb, y + 0.55, 0.05, 0.05, 1.06, rail);
      for (const p of [a, bb]) city.edgeBox(D, [p[0] - ex * 0.03, p[1] - ez * 0.03], [p[0] + ex * 0.03, p[1] + ez * 0.03], y + 0.2, 0.9, 0.06, 1.06, rail);
    }
  }
  return { C, top };
}

/** A rectangular house in a block; its colliders, roof and shop signs. */
function rectHouse(city, b, x0, z0, x1, z1, floors, opts) {
  const poly = rectPoly(x0, z0, x1, z1);
  const { C, top } = house(city, poly, floors, city.frontFn(b), opts);
  city.collideRect(x0, z0, x1, z1, top - CURB);
  if (opts.S.roof === 'hip') hipRoof(city, C, x0, z0, x1, z1, top);
  else roofBits(city, C.details, x0, z0, x1, z1, top);
  if (opts.shops !== false) shopFront(city, b, poly, opts.S);
}

/** Shop fronts and their signs: in some neighbourhoods mostly of one trade. */
function shopFront(city, b, poly, S) {
  city.shopSigns = S.trades && city.rng.chance(0.6) ? S.trades : TEHRAN_SHOPS;
  city.storeFront(b, poly, CURB, null);
  city.shopSigns = null;
}
