// The map: Tehran, about one twentieth of its real size, with the forest of Sorkheh-Hesar in the
// east. Pure data and geometry (no Three.js), so it can be unit tested.
// Coordinates: X west(-) -> east(+), Z north(-) -> south(+), metres.
//
// The streets, the blocks between them and the neighbourhoods come from tehranMap.js, which is made
// by `npm run map` from the plan in scripts/map/plan.mjs. This file answers questions about them:
// what is at (x, z), how high is the ground, which street and which neighbourhood is it.

import { deckAt } from './ParkingLayout.js';
import { SQUARE, SQUARE_ARMS, squareAt, sqDistance } from './SquareLayout.js';
import { FOREST, LIMITS, inForest, inGate, forestHeight, forestSurface, atLookout, forestRoadDistance, ROAD_HALF, GATES } from './Wilds.js';
import { ROAD_TYPES } from './roadTypes.js';
import { PLOT_TYPES, PLOT_WALK } from './plotTypes.js';
import { MAP_WORLD, MAP_ROADS, MAP_NODES, MAP_EDGES, MAP_BLOCKS, MAP_EDGE, MAP_LAKE, MAP_PLOTS, MAP_QUARTERS } from './tehranMap.js';
import { PLACES, QUARTERS as NAMES, STREETS, SIDE_STREETS } from '../config/names.js';

export { SQUARE, SQUARE_ARMS, squareAt, ROAD_TYPES, FOREST };

const pairs = (flat) => {
  const out = [];
  for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]);
  return out;
};

/** Which map this is: positions in saved games are only good on the map they were saved on. */
export const MAP_ID = 'tehran';
export const WORLD = MAP_WORLD;
export const WORLD_CENTER = { x: (WORLD.x0 + WORLD.x1) / 2, z: (WORLD.z0 + WORLD.z1) / 2 };
/** Everything one can reach: the city and, east of its wall, the forest. */
export const REACH = { x0: WORLD.x0, x1: LIMITS.x1, z0: WORLD.z0, z1: WORLD.z1 };
export const SIDEWALK = 4;
export const CURB = 0.15;
export const WATER_LEVEL = -0.3;

// ---- Streets --------------------------------------------------------------------------------------

/** The name of a street. The small ones between the neighbourhoods (s0, s1 ...) get theirs in turn. */
function streetName(id) {
  if (STREETS[id]) return STREETS[id];
  const n = Number(id.slice(1));
  return `${n < SIDE_STREETS.length ? 'خیابان' : 'کوی'} ${SIDE_STREETS[n % SIDE_STREETS.length]}`;
}

/** [{ id, name, type, half }] */
export const ROADS = MAP_ROADS.map(({ id, type }) => ({ id, type, name: streetName(id), half: ROAD_TYPES[type].width / 2 }));
export const roadHalf = (r) => r.half;

/** Crossings: { id, x, z, arm } (arm = index of the mouth of the Azadi square, or -1). */
export const CROSSINGS = MAP_NODES.map(([x, z, arm = -1], id) => ({ id, x, z, arm }));

/** Pieces of street between two crossings: { id, road, from, to, pts: [[x, z], ...], len }. */
export const STREET_PIECES = MAP_EDGES.map(([r, from, to, flat], id) => {
  const pts = pairs(flat);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { id, road: ROADS[r], from, to, pts, len };
});

/** Straight bits of the middle lines, filed by squares of the map. */
const SEG = 40;
const segs = new Map();
for (const p of STREET_PIECES) {
  for (let i = 1; i < p.pts.length; i++) {
    const [a, b] = [p.pts[i - 1], p.pts[i]];
    const s = { p, i, ax: a[0], az: a[1], vx: b[0] - a[0], vz: b[1] - a[1] };
    s.l2 = s.vx * s.vx + s.vz * s.vz || 1e-9;
    const n = Math.ceil(Math.sqrt(s.l2) / 10);
    const seen = new Set();
    for (let k = 0; k <= n; k++) {
      const key = Math.floor((s.ax + (s.vx * k) / n) / SEG) * 1000 + Math.floor((s.az + (s.vz * k) / n) / SEG);
      if (seen.has(key)) continue;
      seen.add(key);
      if (!segs.has(key)) segs.set(key, []);
      segs.get(key).push(s);
    }
  }
}

/**
 * The street nearest to (x, z): { piece, d (metres to its middle), x, z, dx, dz (the way it runs) },
 * or null when there is none within `far`. With `kerb` the nearest surface counts, not the middle.
 */
export function streetAt(x, z, far = 400, kerb = false) {
  const ci = Math.floor(x / SEG);
  const cj = Math.floor(z / SEG);
  let best = null;
  let bd = far;
  const look = (i, j) => {
    const list = segs.get(i * 1000 + j);
    if (!list) return;
    for (const s of list) {
      const t = Math.max(0, Math.min(1, ((x - s.ax) * s.vx + (z - s.az) * s.vz) / s.l2));
      const px = s.ax + s.vx * t;
      const pz = s.az + s.vz * t;
      const d = Math.hypot(px - x, pz - z) - (kerb ? s.p.road.half : 0);
      if (d < bd) (bd = d), (best = { s, x: px, z: pz });
    }
  };
  // Rings of squares outwards, until nothing further out can be nearer. (A bit of street may lie up
  // to 10 m into a square it is not filed under.)
  for (let r = 0; r * SEG <= far + SEG; r++) {
    if (best && (r - 1) * SEG - 10 - (kerb ? 12 : 0) > bd) break;
    if (!r) look(ci, cj);
    else {
      for (let k = -r; k <= r; k++) {
        look(ci + k, cj - r);
        look(ci + k, cj + r);
      }
      for (let k = -r + 1; k < r; k++) {
        look(ci - r, cj + k);
        look(ci + r, cj + k);
      }
    }
  }
  if (!best) return null;
  const { s } = best;
  const l = Math.sqrt(s.l2);
  return { piece: s.p, d: kerb ? bd + s.p.road.half : bd, x: best.x, z: best.z, dx: s.vx / l, dz: s.vz / l };
}

// ---- Blocks ---------------------------------------------------------------------------------------

/** What lies between the streets: { id, quarter, zone, area, cx, cz, pts, rim, lots, x0, x1, z0, z1 }. */
export const BLOCKS = MAP_BLOCKS.map((b, id) => {
  const pts = pairs(b.pts);
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return { ...b, id, pts, lots: b.lot.map(pairs), x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
});
/** The border of the city. */
export const EDGE = pairs(MAP_EDGE[0]);
/** The shore of the lake of Chitgar. */
export const LAKE = pairs(MAP_LAKE);

export function inPoly(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i];
    const b = p[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** Distance from (x, z) to an outline. */
export function polyDistance(p, x, z) {
  let bd = Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [ax, az] = p[j];
    const vx = p[i][0] - ax;
    const vz = p[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1e-9)));
    bd = Math.min(bd, (ax + vx * t - x) ** 2 + (az + vz * t - z) ** 2);
  }
  return Math.sqrt(bd);
}

// The map in squares of 8 m. A square is all inside one block (its number), all outside every block
// (NONE), or on the edge of some: then MIXED holds which, and their outlines decide.
const CELL = 8;
const NX = Math.ceil((WORLD.x1 - WORLD.x0) / CELL);
const NZ = Math.ceil((WORLD.z1 - WORLD.z0) / CELL);
const NONE = -1;
const EDGY = -2;
function raster(polys) {
  const full = new Int16Array(NX * NZ).fill(NONE);
  const mixed = new Map();
  const cell = (x, z) => {
    const i = Math.floor((x - WORLD.x0) / CELL);
    const j = Math.floor((z - WORLD.z0) / CELL);
    return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : i + j * NX;
  };
  polys.forEach((p, id) => {
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5) || 1;
      for (let k = 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n;
        const z = a[1] + ((b[1] - a[1]) * k) / n;
        for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
          const c = cell(x + dx, z + dz);
          if (c < 0) continue;
          full[c] = EDGY;
          const l = mixed.get(c);
          if (!l) mixed.set(c, [id]);
          else if (!l.includes(id)) l.push(id);
        }
      }
    }
  });
  polys.forEach((p, id) => {
    // Row by row; whether a square is inside only changes at one on the edge.
    const xs = p.map((q) => q[0]);
    const zs = p.map((q) => q[1]);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - WORLD.x0) / CELL));
    const i1 = Math.min(NX - 1, Math.floor((Math.max(...xs) - WORLD.x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - WORLD.z0) / CELL));
    const j1 = Math.min(NZ - 1, Math.floor((Math.max(...zs) - WORLD.z0) / CELL));
    for (let j = j0; j <= j1; j++) {
      let known = null;
      for (let i = i0; i <= i1; i++) {
        const c = i + j * NX;
        if (full[c] === EDGY) {
          known = null;
          // (On another block's edge, but perhaps wholly inside this one.)
          if (!mixed.get(c).includes(id) && inPoly(p, WORLD.x0 + (i + 0.5) * CELL, WORLD.z0 + (j + 0.5) * CELL)) mixed.get(c).push(id);
          continue;
        }
        if (known === null) known = inPoly(p, WORLD.x0 + (i + 0.5) * CELL, WORLD.z0 + (j + 0.5) * CELL);
        if (known) full[c] = id;
      }
    }
  });
  /** The number of the outline (x, z) is in, or -1. */
  return (x, z) => {
    const c = cell(x, z);
    if (c < 0) return NONE;
    const f = full[c];
    if (f !== EDGY) return f;
    for (const id of mixed.get(c)) if (inPoly(polys[id], x, z)) return id;
    return NONE;
  };
}
const blockIndex = raster(BLOCKS.map((b) => b.pts));
const lotList = BLOCKS.flatMap((b) => b.lots);
const lotIndex = raster(lotList);
const cityIndex = raster([EDGE]);

export function blockAt(x, z) {
  const i = blockIndex(x, z);
  return i < 0 ? null : BLOCKS[i];
}
/** Inside the pavement of a block? */
export const inLot = (x, z) => lotIndex(x, z) >= 0;
/** Inside the border of the city? */
export const inCity = (x, z) => cityIndex(x, z) >= 0;
/** Is (x, z) at least `pad` metres inside the city? */
export const inWorld = (x, z, pad = 0) => inCity(x, z) && (!pad || (inCity(x - pad, z) && inCity(x + pad, z) && inCity(x, z - pad) && inCity(x, z + pad)));
export const inReach = (x, z) => inCity(x, z) || (inForest(x) && x < REACH.x1 && z > FOREST.z0 && z < FOREST.z1);

export function onRoad(x, z) {
  const sq = squareAt(x, z);
  if (sq) return sq === 'ring';
  return blockIndex(x, z) < 0 && inCity(x, z);
}

/** Metres from (x, z) to the nearest drivable road surface. */
export function roadDistance(x, z) {
  if (inForest(x)) return Math.max(0, forestRoadDistance(x, z) - ROAD_HALF);
  if (onRoad(x, z)) return 0;
  const s = streetAt(x, z, 400, true);
  const ring = squareAt(x, z) === 'island' ? -sqDistance(x, z, SQUARE.w) : sqDistance(x, z);
  return Math.max(0, Math.min(s ? s.d - s.piece.road.half : 400, ring));
}

// ---- The places of the game --------------------------------------------------------------------------

/**
 * Pieces of ground with their own coordinates (see plotTypes.js):
 * { id, type, x0, x1, z0, z1, lot, cx, cz, block, x, z, h }; (cx, cz) in its own coordinates is
 * (x, z) on the map, and it is turned by h there.
 */
export const PLOTS = MAP_PLOTS.map(({ id, block, x, z, h }) => {
  const t = PLOT_TYPES.find((k) => k.id === id);
  const { x0, x1, z0, z1 } = t;
  const W = PLOT_WALK;
  return { ...t, plot: true, cuts: [], cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, lot: { x0: x0 + W, x1: x1 - W, z0: z0 + W, z1: z1 - W }, block, x, z, h, c: Math.cos(h), s: Math.sin(h), r: Math.hypot(x1 - x0, z1 - z0) / 2 };
});
export const plotOf = (id) => PLOTS.find((p) => p.id === id);
/** From a plot's own coordinates to the map. */
export const plotPoint = (p, x, z) => [p.x + (x - p.cx) * p.c + (z - p.cz) * p.s, p.z - (x - p.cx) * p.s + (z - p.cz) * p.c];
/** From the map to a plot's own coordinates. */
export const plotLocal = (p, x, z) => [p.cx + (x - p.x) * p.c - (z - p.z) * p.s, p.cz + (x - p.x) * p.s + (z - p.z) * p.c];
/** The plot at (x, z), grown by `pad` metres. */
export function plotAt(x, z, pad = 0) {
  for (const p of PLOTS) {
    if (Math.abs(x - p.x) > p.r + pad || Math.abs(z - p.z) > p.r + pad) continue;
    const [u, v] = plotLocal(p, x, z);
    if (u > p.x0 - pad && u < p.x1 + pad && v > p.z0 - pad && v < p.z1 + pad) return p;
  }
  return null;
}

// ---- The lake -----------------------------------------------------------------------------------------

const lakeBox = { x0: Math.min(...LAKE.map((p) => p[0])), x1: Math.max(...LAKE.map((p) => p[0])), z0: Math.min(...LAKE.map((p) => p[1])), z1: Math.max(...LAKE.map((p) => p[1])) };
/** The shore, smooth: what the lake's corners in the plan stand for. */
export const SHORE = LAKE.flatMap((p1, i) => {
  const p0 = LAKE.at(i - 1);
  const p2 = LAKE[(i + 1) % LAKE.length];
  const p3 = LAKE[(i + 2) % LAKE.length];
  return Array.from({ length: 6 }, (_, k) => {
    const t = k / 6;
    return [0, 1].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t));
  });
});
export const LAKE_BOX = { x0: lakeBox.x0 - 8, x1: lakeBox.x1 + 8, z0: lakeBox.z0 - 8, z1: lakeBox.z1 + 8 };
const LAKE_BED = -2.4;
export function inLake(x, z) {
  return x > LAKE_BOX.x0 && x < LAKE_BOX.x1 && z > LAKE_BOX.z0 && z < LAKE_BOX.z1 && inPoly(SHORE, x, z);
}
/** The bed of the lake: a beach that slopes down from the shore. */
export const lakeHeight = (x, z) => Math.max(LAKE_BED, CURB - polyDistance(SHORE, x, z) * 0.13);

// ---- Questions about a place ---------------------------------------------------------------------------

/** Height of the walkable/drivable surface. */
export function groundHeightAt(x, z) {
  if (inForest(x)) return forestHeight(x, z);
  const sq = squareAt(x, z);
  if (sq) return sq === 'island' ? CURB : 0;
  const i = blockIndex(x, z);
  if (i < 0) return x < 499 || inGate(z) || inCity(x, z) ? 0 : CURB;
  const b = BLOCKS[i];
  if (b.zone === 'lake' && inLake(x, z)) return lakeHeight(x, z);
  const p = PARKING;
  if (Math.abs(x - p.x) < p.r && Math.abs(z - p.z) < p.r) return deckAt(...plotLocal(p, x, z)) ?? CURB;
  return CURB;
}
const PARKING = plotOf('parking');

export function waterDepthAt(x, z) {
  return inLake(x, z) ? Math.max(0, WATER_LEVEL - lakeHeight(x, z)) : 0;
}

/** Direction that pushes a vehicle out of the water (towards the nearest bank). */
export function waterExit(x, z) {
  let best = [1, 0];
  let bd = Infinity;
  for (const [px, pz] of SHORE) {
    const d = Math.hypot(px - x, pz - z);
    if (d < bd && d > 0.01) (bd = d), (best = [(px - x) / d, (pz - z) / d]);
  }
  return best;
}

const GREEN = new Set(['park', 'lake']);
/** Lawn (and not the paved part) of a park block, a park plot or the island of the square? */
function lawnAt(x, z, b) {
  if (GREEN.has(b.zone)) return inLot(x, z);
  const p = plotAt(x, z);
  if (!p || p.type !== 'park') return false;
  const [u, v] = plotLocal(p, x, z);
  return u > p.lot.x0 && u < p.lot.x1 && v > p.lot.z0 && v < p.lot.z1;
}

export function surfaceAt(x, z) {
  if (inForest(x)) return forestSurface(x, z);
  const sq = squareAt(x, z);
  if (sq) return sq === 'ring' ? 'asphalt' : squareLawn(x, z) ? 'grass' : 'concrete';
  const i = blockIndex(x, z);
  if (i < 0) return x < 499 || inGate(z) || inCity(x, z) ? 'asphalt' : 'concrete';
  const b = BLOCKS[i];
  if (b.zone === 'lake' && inLake(x, z)) return lakeHeight(x, z) < WATER_LEVEL - 0.05 ? 'water' : 'sand';
  return lawnAt(x, z, b) ? 'grass' : 'concrete';
}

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

/** Name of the nearest road, for the HUD location label. */
export function streetNameAt(x, z) {
  if (inForest(x)) return STREETS.forest;
  if (squareAt(x, z, 6)) return SQUARE.name;
  if (inLake(x, z)) return PLACES.lake;
  return streetAt(x, z)?.piece.road.name ?? null;
}

/** The neighbourhoods: { id, name, x, z, rank } (rank 1: always on the map, 3: only close up). */
export const QUARTERS = MAP_QUARTERS.map((q) => ({ ...q, name: NAMES[q.id] }));
/** Blocks that belong to one neighbourhood as a whole, however near another one's middle is. */
const WHOLE = new Set(['airport', 'park', 'lake', 'industry']);

/** The key of the neighbourhood (QUARTERS in names.js) or place (PLACES) at (x, z). */
export function districtIdAt(x, z) {
  if (inForest(x)) return atLookout(x, z) ? 'lookout' : 'forest';
  if (squareAt(x, z, 8)) return 'square';
  const b = blockAt(x, z);
  if (b && WHOLE.has(b.zone)) return b.quarter;
  let best = null;
  let bd = Infinity;
  for (const q of QUARTERS) {
    const d = (q.x - x) ** 2 + (q.z - z) ** 2;
    if (d < bd) (bd = d), (best = q);
  }
  return best.id;
}

/** The name of a neighbourhood or place by its key. */
export const placeName = (id) => NAMES[id] || PLACES[id] || PLACES.outskirts;
/** The neighbourhood's name, as shown to the player. */
export const districtAt = (x, z) => placeName(districtIdAt(x, z));
/** What the houses are like at (x, z): 'city', 'tall', 'bazaar', 'industry', 'airport', 'park', 'lake'. */
export const zoneAt = (x, z) => blockAt(x, z)?.zone ?? 'city';

export { GATES };

// ---- Points of interest -----------------------------------------------------------------------

/** A point given in the coordinates of a plot. */
function on(id, x, z, extra = {}) {
  const p = plotOf(id);
  const [px, pz] = plotPoint(p, x, z);
  const out = { x: px, z: pz, ...extra };
  if (extra.heading !== undefined) out.heading = extra.heading + p.h;
  if (extra.face) out.face = [extra.face[0] * p.c + extra.face[1] * p.s, -extra.face[0] * p.s + extra.face[1] * p.c];
  return out;
}
const P = (id) => plotOf(id);

export const POI = {
  spawn: on('plaza', -4, 14, { heading: Math.PI }),
  starterCar: on('plaza', 8, 19, { heading: Math.PI / 2 }),
  hospital: on('hospital', P('hospital').x0 + 2, P('hospital').cz, { heading: -Math.PI / 2 }),
  police: on('police', P('police').x0 + 2, P('police').cz + 6, { heading: -Math.PI / 2 }),
  gas: on('gas', P('gas').cx, P('gas').cz + 2),
  garage: on('garage', P('garage').x0 + 16, P('garage').cz),
  store: on('market', P('market').x0 + 13, P('market').z0 + 2),
  parking: on('parking', P('parking').cx, P('parking').cz),
  plaza: on('plaza', P('plaza').cx, P('plaza').cz),
  arms: on('arms', P('arms').x0 + 13, P('arms').z1 - 2),
  // The player's flat: a green door in the apartment block, between two plane trees.
  home: on('home', P('home').lot.x1 + 1.2, P('home').z0 + 29.8),
  // Clothes boutique on the side of the market block (shop front faces its +x).
  clothes: on('market', P('market').x1 - 2, (P('market').lot.z0 + 16 + P('market').lot.z1) / 2),
  // Car dealer: a forecourt at one end of the car park, with a turntable pad.
  dealer: on('parking', P('parking').lot.x1 - 7.5, P('parking').cz),
};

/** The same points in the coordinates of their plots, for the builders. */
export const LOCAL = {
  gas: { x: P('gas').cx, z: P('gas').cz + 2 },
  plaza: { x: P('plaza').cx, z: P('plaza').cz },
  home: { x: P('home').lot.x1 + 1.2, z: P('home').z0 + 29.8 },
  dealer: { x: P('parking').lot.x1 - 7.5, z: P('parking').cz },
};

/** Service zones (interaction triggers). */
export const SERVICES = [
  { id: 'gas', kind: 'fuel', ...POI.gas, r: 9, vehicle: true },
  { id: 'garage', kind: 'repair', ...on('garage', P('garage').x0 + 20, P('garage').cz), r: 5.5, vehicle: true },
  { id: 'food', kind: 'shop', ...POI.store, r: 2.2, vehicle: false },
  { id: 'hospital', kind: 'heal', ...on('hospital', P('hospital').x0 + 2, P('hospital').cz - 8), r: 2.2, vehicle: false },
  { id: 'arms', kind: 'arms', ...POI.arms, r: 2.4, vehicle: false },
  { id: 'clothes', kind: 'clothes', ...on('market', P('market').x1 - 2, (P('market').lot.z0 + 16 + P('market').lot.z1) / 2, { face: [1, 0] }), r: 2.6, vehicle: false },
  { id: 'home', kind: 'home', ...POI.home, r: 2.4, vehicle: false },
  { id: 'dealer', kind: 'dealer', ...on('parking', LOCAL.dealer.x - 1.2, LOCAL.dealer.z + 7.2), r: 2.4, vehicle: false },
];

/** Where the Violet Kings hang out (each spot is nudged to free ground at start-up). */
export const GANG_TURFS = [
  on('garage', P('garage').x1 - 3, P('garage').z1 - 6),
  on('park', P('park').x1 - 3, P('park').z1 - 10),
];

/** Bulletproof vests lying about: behind the police station, at the petrol station, by the hospital. */
export const VEST_SPOTS = [
  on('police', P('police').x1 - 5, P('police').z1 - 5),
  on('gas', P('gas').x0 + 6, P('gas').z1 - 6),
  on('hospital', P('hospital').x0 + 4, P('hospital').z0 + 6),
];

/** Weapons lying around the city (respawn a while after being taken). */
export const WEAPON_SPOTS = [
  { ...on('park', P('park').cx + 6, P('park').cz + 4), weapon: 'bat' },
  { ...on('home', P('home').x0 + 6, P('home').z1 - 2), weapon: 'pistol' },
  { x: SQUARE.x + 30, z: SQUARE.z - 34, weapon: 'smg' },
  { ...on('garage', P('garage').x1 - 2, P('garage').z1 - 4), weapon: 'shotgun' },
  { x: (LAKE_BOX.x0 + LAKE_BOX.x1) / 2, z: LAKE_BOX.z1 + 4, weapon: 'rifle' }, // on the lake's southern shore
];

export const MISSION_STARTS = {
  race: on('parking', P('parking').x1 - 2, P('parking').z0 + 10),
  delivery: on('market', P('market').x0 + 26, P('market').z0 + 2),
  timed: on('gas', P('gas').x0 + 2, P('gas').z0 + 6),
  heat: on('police', P('police').x0 + 2, P('police').cz - 8),
};
