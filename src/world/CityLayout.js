// Pure data description of the map (720 x 700 m). No Three.js here so it can be unit tested.
// Coordinates: X west(-) -> east(+), Z north(-) -> south(+). Ocean on the west, sunset over the water.
// Neon Coast itself is the original 400 x 400 m in the west; round it lie the new northern and
// southern quarters, and in the east the district «تهران» with the Azadi square.

import { deckAt } from './ParkingLayout.js';
import { SQUARE, SQUARE_ARMS, squareAt, sqDistance } from './SquareLayout.js';
import { FOREST, LIMITS, inForest, inGate, forestHeight, forestSurface, atLookout, forestRoadDistance, ROAD_HALF } from './Wilds.js';
import { PLACES, STREETS } from '../config/names.js';

export { SQUARE, SQUARE_ARMS, squareAt };

export const WORLD = { x0: -200, x1: 520, z0: -350, z1: 350 };
export const WORLD_CENTER = { x: (WORLD.x0 + WORLD.x1) / 2, z: (WORLD.z0 + WORLD.z1) / 2 };
/** Is (x, z) at least `pad` metres inside the map? */
export const inWorld = (x, z, pad = 0) => x > WORLD.x0 + pad && x < WORLD.x1 - pad && z > WORLD.z0 + pad && z < WORLD.z1 - pad;
/** Everything one can reach: the city and, east of its wall, the forest. */
export const REACH = { x0: WORLD.x0, x1: LIMITS.x1, z0: WORLD.z0, z1: WORLD.z1 };
export const inReach = (x, z) => x > REACH.x0 && x < REACH.x1 && z > REACH.z0 && z < REACH.z1;
export { FOREST };
/** East of this line is the district «تهران». */
export const TEHRAN_X = 215;
export const SIDEWALK = 4;
export const CURB = 0.15;
export const WATER_LEVEL = -0.3;
export const PROMENADE = { x0: -116, x1: -108 };

export const ROAD_TYPES = {
  main: { width: 20, lanes: [2.5, 6.5], speed: 14.5 },
  minor: { width: 15, lanes: [3.7], speed: 12 },
  // Not a road: the Neon Canal takes the place of an east-west street, crossed by bridges.
  canal: { width: 18, lanes: [], speed: 0, water: true },
};

// Every road runs along one grid line between two others (`from`/`to`: the lines, or 'square', where
// it begins and ends). `east` is its name on the Tehran side, where that differs.
const N0 = -336;
const S1 = 336;

/** North-south roads (constant x). */
export const V_ROADS = [
  { id: 'ocean', name: STREETS.ocean, x: -100, type: 'main', from: N0, to: S1 },
  { id: 'palm', name: STREETS.palm, x: -36, type: 'minor', from: N0, to: S1 },
  { id: 'central', name: STREETS.central, x: 28, type: 'main', from: N0, to: S1 },
  { id: 'harbor', name: STREETS.harbor, x: 92, type: 'minor', from: N0, to: S1 },
  { id: 'eastline', name: STREETS.eastline, x: 160, type: 'minor', from: N0, to: S1 },
  { id: 'bahar', name: STREETS.bahar, x: 208, type: 'minor', from: N0, to: S1 },
  { id: 'kajN', name: STREETS.kaj, x: 280, type: 'minor', from: N0, to: -160 },
  { id: 'kajS', name: STREETS.kaj, x: 280, type: 'minor', from: 104, to: S1 },
  { id: 'sarvN', name: STREETS.sarv, x: 352, type: 'main', from: N0, to: 'square' },
  { id: 'sarvS', name: STREETS.sarv, x: 352, type: 'main', from: 'square', to: S1 },
  { id: 'yasN', name: STREETS.yas, x: 424, type: 'minor', from: N0, to: -160 },
  { id: 'yasS', name: STREETS.yas, x: 424, type: 'minor', from: 104, to: S1 },
  { id: 'alborz', name: STREETS.alborz, x: 500, type: 'minor', from: N0, to: S1 },
];

/** East-west roads (constant z). */
export const H_ROADS = [
  { id: 'ridge', name: STREETS.ridge, z: N0, type: 'minor', from: -100, to: 500 },
  { id: 'laurel', name: STREETS.laurel, z: -272, type: 'minor', from: -100, to: 500 },
  { id: 'foundry', name: STREETS.foundry, z: -208, type: 'minor', from: -100, to: 500 },
  { id: 'north', name: STREETS.north, z: -160, type: 'minor', from: -100, to: 500 },
  { id: 'coral', name: STREETS.coral, z: -96, type: 'minor', from: -100, to: 208 },
  { id: 'sunset', name: STREETS.sunset, east: STREETS.azadi, z: -32, type: 'main', from: -100, to: 'square' },
  { id: 'azadiE', name: STREETS.azadi, z: -32, type: 'main', from: 'square', to: 500 },
  { id: 'marina', name: STREETS.marina, z: 32, type: 'minor', from: -100, to: 208 },
  { id: 'canal', name: PLACES.canal, z: 96, type: 'canal', from: -100, to: 160 },
  { id: 'narges', name: STREETS.narges, z: 104, type: 'minor', from: 208, to: 500 },
  { id: 'south', name: STREETS.south, z: 160, type: 'minor', from: -100, to: 500 },
  { id: 'dock', name: STREETS.dock, z: 208, type: 'minor', from: -100, to: 500 },
  { id: 'bay', name: STREETS.bay, z: 272, type: 'minor', from: -100, to: 500 },
  { id: 'cape', name: STREETS.cape, z: S1, type: 'minor', from: -100, to: 500 },
];

export const roadHalf = (r) => ROAD_TYPES[r.type].width / 2;
/** True for real streets (the canal sits in the street grid but carries no traffic). */
export const isStreet = (r) => r.type !== 'canal';

// Where each road's surface begins and ends (`s0`, `s1`), and its centre line (`c0`, `c1`).
for (const r of V_ROADS) {
  const half = (z) => roadHalf(H_ROADS.find((h) => h.z === z));
  r.c0 = r.from === 'square' ? SQUARE.z + SQUARE.b : r.from;
  r.c1 = r.to === 'square' ? SQUARE.z - SQUARE.b : r.to;
  r.s0 = r.from === 'square' ? r.c0 - 3 : r.c0 - half(r.from);
  r.s1 = r.to === 'square' ? r.c1 + 3 : r.c1 + half(r.to);
}
for (const r of H_ROADS) {
  const half = (x) => roadHalf(V_ROADS.find((v) => v.x === x));
  r.c0 = r.from === 'square' ? SQUARE.x + SQUARE.a : r.from;
  r.c1 = r.to === 'square' ? SQUARE.x - SQUARE.a : r.to;
  r.s0 = r.from === 'square' ? r.c0 - 3 : r.c0 - half(r.from);
  r.s1 = r.to === 'square' ? r.c1 + 3 : r.c1 + half(r.to);
}

/** Every crossing of two roads (and of a road with the canal): { id, v, h }. */
export const JUNCTIONS = [];
V_ROADS.forEach((v) =>
  H_ROADS.forEach((h) => {
    if (h.z >= v.c0 && h.z <= v.c1 && v.x >= h.c0 && v.x <= h.c1) JUNCTIONS.push({ id: JUNCTIONS.length, v, h });
  }),
);
/** The four places where a road meets the Azadi ring get ids after the ordinary crossings. */
export const SQUARE_JUNCTIONS = SQUARE_ARMS.map((arm, i) => ({
  id: JUNCTIONS.length + i,
  arm,
  road: (arm.dir === 'E' || arm.dir === 'W' ? H_ROADS : V_ROADS).find((r) => (arm.dir === 'E' || arm.dir === 'S' ? r.from : r.to) === 'square'),
}));
export const junctionAt = (x, z) => JUNCTIONS.find((j) => j.v.x === x && j.h.z === z) || null;

/** The Neon Canal: from the sea, under the promenade and Ocean Drive, through the city. */
export const CANAL = { z: 96, half: 9, x0: -158, x1: 192, bed: -2.4 };
/** Stone jetties guarding the canal mouth on the beach. */
export const JETTIES = [
  { x0: -158, x1: -116, z0: CANAL.z - CANAL.half - 2.4, z1: CANAL.z - CANAL.half },
  { x0: -158, x1: -116, z0: CANAL.z + CANAL.half, z1: CANAL.z + CANAL.half + 2.4 },
];
export const JETTY_TOP = 0.2;
/** Arched bridges carry every north-south road over the canal (road plus a footpath each side). */
export const BRIDGE_RISE = 0.7;

/** Roundabouts replace the plain crossing at some intersections. */
export const ROUNDABOUTS = [{ id: 'circle', name: PLACES.circle, x: 28, z: -32, r: 20, island: 10, lane: 15 }];

/** Extents of the street grid (road surfaces). */
export const V_EXTENT = { z0: Math.min(...V_ROADS.map((r) => r.s0)), z1: Math.max(...V_ROADS.map((r) => r.s1)) };
export const H_EXTENT = { x0: Math.min(...H_ROADS.map((r) => r.s0)), x1: Math.max(...H_ROADS.map((r) => r.s1)) };

const vHalf = (x) => roadHalf(V_ROADS.find((r) => r.x === x));
const hHalf = (z) => roadHalf(H_ROADS.find((r) => r.z === z));

/** The original city: 4 columns x 5 rows of blocks. col 0 is the beachfront along Ocean Drive. */
const CITY_X = [-100, -36, 28, 92, 160];
const CITY_Z = [-160, -96, -32, 32, 96, 160];
const TYPES = [
  ['hotels', 'gas', 'hotels', 'hotels', 'hotels'],
  ['downtown', 'downtown', 'plaza', 'shops', 'apartments'],
  ['downtown', 'parking', 'towers', 'park', 'apartments'],
  ['police', 'apartments', 'garage', 'shops', 'hospital'],
];

export const BLOCKS = [];
/** The block between the road lines x = vx0, vx1 and z = hz0, hz1. */
function addBlock(id, vx0, vx1, hz0, hz1, type, extra = {}) {
  const x0 = vx0 + vHalf(vx0);
  const x1 = vx1 - vHalf(vx1);
  const z0 = hz0 + hHalf(hz0);
  const z1 = hz1 - hHalf(hz1);
  BLOCKS.push({
    id,
    col: -1,
    row: -1,
    type,
    x0,
    x1,
    z0,
    z1,
    cx: (x0 + x1) / 2,
    cz: (z0 + z1) / 2,
    lot: { x0: x0 + SIDEWALK, x1: x1 - SIDEWALK, z0: z0 + SIDEWALK, z1: z1 - SIDEWALK },
    // Roundabouts that bite a corner off this block.
    cuts: ROUNDABOUTS.filter((o) => Math.hypot(Math.max(x0 - o.x, 0, o.x - x1), Math.max(z0 - o.z, 0, o.z - z1)) < o.r + SIDEWALK),
    // The side on the canal is a quay: its wall is built with the canal.
    quay: hz1 === CANAL.z ? 'z1' : hz0 === CANAL.z ? 'z0' : null,
    square: false, // has a corner on the Azadi ring
    ...extra,
  });
}
for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) addBlock(`b${i}${j}`, CITY_X[i], CITY_X[i + 1], CITY_Z[j], CITY_Z[j + 1], TYPES[i][j], { col: i, row: j });
export const CITY_BLOCKS = BLOCKS.slice();

// The new quarters. Each row lists the block types from west to east.
const rows = (prefix, xs, district, list) => {
  for (const [z0, z1, types] of list) types.forEach((t, i) => addBlock(`${prefix}${z0}_${i}`, xs[i], xs[i + 1], z0, z1, t, { district }));
};
const WEST_X = [...CITY_X, 208];
rows('n', WEST_X, 'north', [
  [-336, -272, ['hotels', 'apartments', 'market', 'apartments', 'row']],
  [-272, -208, ['hotels', 'garden', 'downtown', 'pitch', 'row']],
]);
rows('i', WEST_X, 'industry', [[-208, -160, ['industry', 'industry', 'industry', 'industry', 'industry']]]);
rows('e', [160, 208], 'yards', [
  [-160, -96, ['industry']],
  [-96, -32, ['industry']],
  [-32, 32, ['industry']],
  [32, 96, ['industry']],
  [96, 160, ['industry']],
]);
rows('j', WEST_X, 'dockside', [[160, 208, ['industry', 'industry', 'industry', 'industry', 'industry']]]);
rows('s', WEST_X, 'south', [
  [208, 272, ['hotels', 'downtown', 'pitch', 'apartments', 'row']],
  [272, 336, ['hotels', 'apartments', 'market', 'garden', 'row']],
]);
const EAST_X = [208, 280, 352, 424, 500];
rows('t', EAST_X, 'tehran', [
  [-336, -272, ['tehran', 'tehran', 'tgarden', 'tehran']],
  [-272, -208, ['bazaar', 'tehran', 'bazaar', 'tehran']],
  [-208, -160, ['bazaar', 'bazaar', 'bazaar', 'bazaar']],
  [104, 160, ['bazaar', 'tehran', 'bazaar', 'tehran']],
  [160, 208, ['bazaar', 'bazaar', 'bazaar', 'bazaar']],
  [208, 272, ['tehran', 'tgarden', 'tehran', 'bazaar']],
  [272, 336, ['tehran', 'tehran', 'bazaar', 'tehran']],
]);
rows('q', [208, 352, 500], 'square', [
  [-160, -32, ['square', 'square']],
  [-32, 104, ['square', 'square']],
]);
for (const b of BLOCKS) if (b.type === 'square') b.square = true;

/** Paved verges between the outermost roads and the edge of the map. `side` = edge on the road. */
export const STRIPS = [
  { id: 'north', x0: H_EXTENT.x0, x1: WORLD.x1, z0: WORLD.z0, z1: V_EXTENT.z0, side: 'z1' },
  { id: 'south', x0: H_EXTENT.x0, x1: WORLD.x1, z0: V_EXTENT.z1, z1: WORLD.z1, side: 'z0' },
  { id: 'east', x0: H_EXTENT.x1, x1: WORLD.x1, z0: V_EXTENT.z0, z1: V_EXTENT.z1, side: 'x0' },
  // Beyond the end of the canal, up to Bahar Street.
  { id: 'basin', x0: CANAL.x1, x1: 208 - 7.5, z0: CANAL.z - CANAL.half, z1: CANAL.z + CANAL.half, side: 'x1' },
];

export const PIER = {
  walk: { x0: -168, x1: -116, z0: -64, z1: -56 },
  platform: { x0: -198, x1: -168, z0: -78, z1: -42 },
  deck: 0.9,
};

const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export function blockAt(x, z) {
  for (const b of BLOCKS) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.square && squareAt(x, z) ? null : b;
  return null;
}

/** A block of the original city by column and row. */
export const getBlock = (col, row) => CITY_BLOCKS[col * 5 + row];

/** The roundabout whose ring or island contains (x, z), with the distance to its centre. */
export function roundaboutAt(x, z, pad = 0) {
  for (const o of ROUNDABOUTS) {
    const d = Math.hypot(x - o.x, z - o.z);
    if (d <= o.r + pad) return { o, d };
  }
  return null;
}

/** In the canal's band (water or bridge), from the beach mouth to its east end. */
export function inCanal(x, z) {
  return Math.abs(z - CANAL.z) < CANAL.half && x >= CANAL.x0 && x <= CANAL.x1;
}

/** The bridge deck under (x, z): { road, x0, x1, roadX0, roadX1 } or null. */
export function bridgeAt(x, z) {
  if (Math.abs(z - CANAL.z) > CANAL.half) return null;
  for (const b of BRIDGES) if (x >= b.x0 && x <= b.x1) return b;
  return null;
}

export const BRIDGES = V_ROADS.filter((r) => r.x <= 160).map((r) => ({
  road: r,
  roadX0: r.x - roadHalf(r),
  roadX1: r.x + roadHalf(r),
  // Ocean Drive's bridge also carries the promenade.
  x0: r.id === 'ocean' ? PROMENADE.x0 : r.x - roadHalf(r) - SIDEWALK,
  x1: r.x + roadHalf(r) + SIDEWALK,
}));

/** Arch of a bridge deck above its ends (0 at the quays, BRIDGE_RISE mid-span). */
export function bridgeArch(z) {
  const u = Math.min(1, Math.abs(z - CANAL.z) / CANAL.half);
  const c = Math.cos((u * Math.PI) / 2);
  return BRIDGE_RISE * c * c;
}

export function inJetty(x, z) {
  for (const j of JETTIES) if (x >= j.x0 && x <= j.x1 && z >= j.z0 && z <= j.z1) return true;
  return false;
}

export function onRoad(x, z) {
  const rb = roundaboutAt(x, z);
  if (rb) return rb.d > rb.o.island;
  const sq = squareAt(x, z);
  if (sq) return sq === 'ring';
  for (const r of V_ROADS) if (Math.abs(x - r.x) <= roadHalf(r) && z >= r.s0 && z <= r.s1) return true;
  for (const r of H_ROADS) if (isStreet(r) && Math.abs(z - r.z) <= roadHalf(r) && x >= r.s0 && x <= r.s1) return true;
  return false;
}

/** Metres from (x, z) to the nearest drivable road surface. */
export function roadDistance(x, z) {
  if (inForest(x)) return Math.max(0, forestRoadDistance(x, z) - ROAD_HALF);
  let best = 1e9;
  for (const r of V_ROADS) if (z >= r.s0 && z <= r.s1) best = Math.min(best, Math.abs(x - r.x) - roadHalf(r));
  for (const r of H_ROADS) if (isStreet(r) && x >= r.s0 && x <= r.s1) best = Math.min(best, Math.abs(z - r.z) - roadHalf(r));
  for (const o of ROUNDABOUTS) best = Math.min(best, Math.hypot(x - o.x, z - o.z) - o.r);
  best = Math.min(best, squareAt(x, z) === 'island' ? -sqDistance(x, z, SQUARE.w) : sqDistance(x, z));
  return Math.max(0, best);
}

export function inPier(x, z) {
  return inRect(PIER.walk, x, z) || inRect(PIER.platform, x, z);
}

export function pierDeckHeight(x) {
  // Ramp up from the promenade, then flat.
  const t = Math.min(1, Math.max(0, (PROMENADE.x0 - x) / 8));
  return CURB + (PIER.deck - CURB) * t;
}

export function beachHeight(x, z) {
  const d = PROMENADE.x0 - x; // metres west of the promenade (>0)
  let h = CURB - d * 0.013;
  const w = Math.min(1, d / 20);
  h += 0.06 * Math.sin(z * 0.045) * w + 0.03 * Math.sin(z * 0.13 + 1.3) * w;
  if (x < -165) h -= (-165 - x) * 0.05;
  // The canal's channel through the sand, fading into the sea floor past the jetties.
  if (Math.abs(z - CANAL.z) < CANAL.half) {
    const cut = CANAL.bed + (h - CANAL.bed) * Math.min(1, Math.max(0, (CANAL.x0 - x) / 12));
    h = Math.min(h, cut);
  }
  return h;
}

/** Height of a bridge deck at (x, z) (road part or raised footpath). */
export function deckHeight(b, x, z) {
  const foot = x < b.roadX0 || x > b.roadX1;
  return (foot ? CURB : 0) + bridgeArch(z);
}

/** Island of a roundabout: a raised, planted disc. */
export const ISLAND_TOP = CURB + 0.12;

/** Height of the walkable/drivable surface. */
export function groundHeightAt(x, z) {
  if (inForest(x)) return forestHeight(x, z);
  if (x > H_EXTENT.x1 && inGate(z)) return 0; // the road through the wall
  if (Math.abs(z - CANAL.z) < CANAL.half && x <= CANAL.x1) {
    const b = bridgeAt(x, z);
    if (b) return deckHeight(b, x, z);
    if (x >= PROMENADE.x0) return CANAL.bed;
  }
  if (x < PROMENADE.x0) {
    if (inPier(x, z)) return pierDeckHeight(x);
    if (inJetty(x, z)) return JETTY_TOP;
    return beachHeight(x, z);
  }
  if (x < PROMENADE.x1) return CURB;
  const rb = roundaboutAt(x, z);
  if (rb) return rb.d <= rb.o.island ? ISLAND_TOP : 0;
  const sq = squareAt(x, z);
  if (sq) return sq === 'island' ? CURB : 0;
  if (onRoad(x, z)) return 0;
  return deckAt(x, z) ?? CURB;
}

export function waterDepthAt(x, z) {
  if (inForest(x)) return 0;
  if (inCanal(x, z) && x >= PROMENADE.x0) return bridgeAt(x, z) ? 0 : WATER_LEVEL - CANAL.bed;
  if (x >= PROMENADE.x0 || inPier(x, z) || inJetty(x, z)) return 0;
  return Math.max(0, WATER_LEVEL - beachHeight(x, z));
}

/** Direction that pushes a vehicle out of the water (towards the nearest bank). */
export function waterExit(x, z) {
  if (inCanal(x, z) && x > CANAL.x0 + 4) return [0, z < CANAL.z ? -1 : 1];
  return [1, 0];
}

export function surfaceAt(x, z) {
  if (inForest(x)) return forestSurface(x, z);
  if (x > H_EXTENT.x1 && inGate(z)) return 'asphalt';
  if (inCanal(x, z) && x >= PROMENADE.x0) return bridgeAt(x, z) ? (onRoad(x, z) ? 'asphalt' : 'concrete') : 'water';
  if (x < PROMENADE.x0) return inPier(x, z) ? 'wood' : inJetty(x, z) ? 'concrete' : waterDepthAt(x, z) > 0.05 ? 'water' : 'sand';
  const rb = roundaboutAt(x, z);
  if (rb && rb.d <= rb.o.island) return 'grass';
  if (onRoad(x, z)) return 'asphalt';
  if (squareAt(x, z)) return squareLawn(x, z) ? 'grass' : 'concrete';
  const b = blockAt(x, z);
  if (b && LAWNS.has(b.type) && inRect(b.lot, x, z)) return 'grass';
  return 'concrete';
}

const LAWNS = new Set(['park', 'garden', 'tgarden', 'pitch']);

/** Lawn or path on the island of the Azadi square? (Matches what Azadi.js draws.) */
export function squareLawn(x, z) {
  const dx = x - SQUARE.x;
  const dz = z - SQUARE.z;
  const d = -sqDistance(x, z, SQUARE.w); // metres in from the island's kerb
  if (d < SQUARE_PATHS.rim || Math.hypot(dx, dz) < SQUARE_PATHS.plaza) return false;
  if (Math.abs(d - SQUARE_PATHS.loop) < SQUARE_PATHS.loopHalf) return false;
  if (Math.abs(dx) < SQUARE_PATHS.axisHalf || Math.abs(dz) < SQUARE_PATHS.axisHalf) return false;
  const k = SQUARE.b / SQUARE.a;
  const u = Math.abs(Math.abs(dx) * k - Math.abs(dz)) / Math.hypot(k, 1);
  return u > SQUARE_PATHS.diagHalf;
}
/** Paths on the island: rim walk, plaza round the tower, oval loop, the axes and the diagonals. */
export const SQUARE_PATHS = { rim: 3.5, plaza: 41, loop: 17, loopHalf: 2, axisHalf: 7, diagHalf: 1.8 };

const nameOf = (r, x) => (r.east && x > TEHRAN_X ? r.east : r.name);

/** Name of the nearest road, for the HUD location label. */
export function streetNameAt(x, z) {
  if (inForest(x)) return STREETS.forest;
  const rb = roundaboutAt(x, z, 6);
  if (rb) return rb.o.name;
  if (squareAt(x, z, 6)) return SQUARE.name;
  let best = null;
  let bd = 1e9;
  for (const r of V_ROADS) {
    const d = Math.abs(x - r.x);
    if (d < bd && z >= r.s0 - 10 && z <= r.s1 + 10) (bd = d), (best = r.name);
  }
  for (const r of H_ROADS) {
    const d = Math.abs(z - r.z);
    if (d < bd && x >= r.s0 - 10 && x <= r.s1 + 10) (bd = d), (best = nameOf(r, x));
  }
  if (x < PROMENADE.x0) return inPier(x, z) ? PLACES.pier : inJetty(x, z) || Math.abs(z - CANAL.z) < CANAL.half + 3 ? PLACES.jetty : PLACES.beach;
  return best;
}

/** The key in PLACES of the quarter at (x, z). */
export function districtIdAt(x, z) {
  if (inForest(x)) return atLookout(x, z) ? 'lookout' : 'forest';
  if (x < PROMENADE.x0) return inPier(x, z) ? 'pier' : 'beach';
  if (roundaboutAt(x, z, 4)) return 'circle';
  if (squareAt(x, z, 8)) return 'square';
  if (inCanal(x, z)) return 'canal';
  // On a road or at an intersection: use the closest block.
  let b = blockAt(x, z);
  if (!b) {
    let bd = 24 * 24;
    for (const k of BLOCKS) {
      const dx = Math.max(k.x0 - x, 0, x - k.x1);
      const dz = Math.max(k.z0 - z, 0, z - k.z1);
      const d = dx * dx + dz * dz;
      if (d < bd) (bd = d), (b = k);
    }
  }
  if (!b) return 'outskirts';
  if (b.district) return b.district;
  return b.type === 'towers' ? 'downtown' : b.type;
}

/** The quarter's name, as shown to the player. */
export const districtAt = (x, z) => PLACES[districtIdAt(x, z)] || PLACES.outskirts;

/**
 * Shrinks a building footprint so it keeps `pad` metres from every roundabout's outer
 * sidewalk; returns null when too little is left.
 */
export function fitFootprint(x0, z0, x1, z1, pad = 1.5, min = 8) {
  for (const o of ROUNDABOUTS) {
    const R = o.r + SIDEWALK + pad;
    for (let k = 0; k < 40; k++) {
      const nx = Math.max(x0, Math.min(o.x, x1));
      const nz = Math.max(z0, Math.min(o.z, z1));
      if (Math.hypot(nx - o.x, nz - o.z) >= R) break;
      // Pull the corner nearest the circle away from it, along both axes.
      let moved = false;
      if (o.x <= x0) (x0 += 0.5), (moved = true);
      else if (o.x >= x1) (x1 -= 0.5), (moved = true);
      if (o.z <= z0) (z0 += 0.5), (moved = true);
      else if (o.z >= z1) (z1 -= 0.5), (moved = true);
      if (!moved) return null; // the lot covers the circle's centre
      if (x1 - x0 < min || z1 - z0 < min) return null;
    }
  }
  return [x0, z0, x1, z1];
}

// ---- Points of interest -----------------------------------------------------------------------
const B = (c, r) => getBlock(c, r);

export const POI = {
  spawn: { x: -4, z: 14, heading: Math.PI },
  starterCar: { x: 8, z: 19, heading: Math.PI / 2 },
  hospital: { x: B(3, 4).x0 + 2, z: B(3, 4).cz, heading: -Math.PI / 2 },
  police: { x: B(3, 0).x0 + 2, z: B(3, 0).cz + 6, heading: -Math.PI / 2 },
  gas: { x: B(0, 1).cx, z: B(0, 1).cz + 2 },
  garage: { x: B(3, 2).x0 + 16, z: B(3, 2).cz },
  store: { x: B(1, 3).x0 + 13, z: B(1, 3).z0 + 2 },
  parking: { x: B(2, 1).cx, z: B(2, 1).cz },
  plaza: { x: B(1, 2).cx, z: B(1, 2).cz },
  pier: { x: -182, z: -60 },
  arms: { x: B(3, 3).x0 + 13, z: B(3, 3).z1 - 2 },
  // The player's flat: a green door on the Valiasr side of the apartment block south of the canal,
  // between two plane trees.
  home: { x: B(1, 4).lot.x1 + 1.2, z: B(1, 4).z0 + 29.8 },
  // Clothes boutique on the east side of the market block (shop front faces +x).
  clothes: { x: B(1, 3).x1 - 2, z: (B(1, 3).lot.z0 + 16 + B(1, 3).lot.z1) / 2 },
  // Car dealer: a forecourt at the east end of Central Parking with a turntable pad.
  dealer: { x: B(2, 1).lot.x1 - 7.5, z: B(2, 1).cz },
};

/** Service zones (interaction triggers). */
export const SERVICES = [
  { id: 'gas', kind: 'fuel', x: POI.gas.x, z: POI.gas.z, r: 9, vehicle: true },
  { id: 'garage', kind: 'repair', x: B(3, 2).x0 + 20, z: B(3, 2).cz, r: 5.5, vehicle: true },
  { id: 'food', kind: 'shop', x: POI.store.x, z: POI.store.z, r: 2.2, vehicle: false },
  { id: 'hospital', kind: 'heal', x: POI.hospital.x, z: POI.hospital.z - 8, r: 2.2, vehicle: false },
  { id: 'arms', kind: 'arms', x: POI.arms.x, z: POI.arms.z, r: 2.4, vehicle: false },
  { id: 'clothes', kind: 'clothes', x: POI.clothes.x, z: POI.clothes.z, r: 2.6, vehicle: false, face: [1, 0] },
  { id: 'home', kind: 'home', x: POI.home.x, z: POI.home.z, r: 2.4, vehicle: false },
  { id: 'dealer', kind: 'dealer', x: POI.dealer.x - 1.2, z: POI.dealer.z + 7.2, r: 2.4, vehicle: false },
];

/** Where the Violet Kings hang out (each spot is nudged to free ground at start-up). */
export const GANG_TURFS = [
  { x: B(3, 1).x0 + 3, z: B(3, 1).z1 - 6 },
  { x: B(2, 4).x1 - 3, z: B(2, 4).z1 - 10 },
];

/** Weapons lying around the city (respawn a while after being taken). */
/** Bulletproof vests lying about: behind the police station, at the petrol station, in Tehran, by the forest road. */
export const VEST_SPOTS = [
  { x: B(3, 0).x1 - 5, z: B(3, 0).z1 - 5 },
  { x: B(0, 1).x0 + 6, z: B(0, 1).z1 - 6 },
  { x: 300, z: 98 },
];

export const WEAPON_SPOTS = [
  { x: B(2, 3).cx + 6, z: B(2, 3).cz + 4, weapon: 'bat' },
  { x: B(1, 1).x1 - 6, z: B(1, 1).z1 - 6, weapon: 'pistol' },
  { x: -192, z: -60, weapon: 'smg' },
  { x: B(3, 2).x1 - 6, z: B(3, 2).z1 - 4, weapon: 'shotgun' },
  { x: -150, z: 106.2, weapon: 'rifle' }, // end of the south canal jetty
];

export const MISSION_STARTS = {
  race: { x: B(2, 1).cx - 8, z: B(2, 1).z0 + 2 },
  delivery: { x: B(1, 3).x0 + 26, z: B(1, 3).z0 + 2 },
  timed: { x: B(0, 1).x1 - 2, z: B(0, 1).z0 + 6 },
  heat: { x: B(3, 0).x0 + 2, z: B(3, 0).cz - 8 },
};
