// Pure data description of the Neon Coast map (400 x 400 m). No Three.js here so it can be unit tested.
// Coordinates: X west(-) -> east(+), Z north(-) -> south(+). Ocean on the west, sunset over the water.

export const WORLD_HALF = 200;
export const SIDEWALK = 4;
export const CURB = 0.15;
export const WATER_LEVEL = -0.3;
export const PROMENADE = { x0: -116, x1: -108 };

export const ROAD_TYPES = {
  main: { width: 16, lanes: [2.0, 5.6], speed: 14 },
  minor: { width: 12, lanes: [3.0], speed: 11.5 },
  // Not a road: the Neon Canal takes the place of an east-west street, crossed by bridges.
  canal: { width: 18, lanes: [], speed: 0, water: true },
};

/** North-south roads (constant x). */
export const V_ROADS = [
  { id: 'ocean', name: 'Ocean Drive', x: -100, type: 'main' },
  { id: 'palm', name: 'Palm Street', x: -36, type: 'minor' },
  { id: 'central', name: 'Central Avenue', x: 28, type: 'main' },
  { id: 'harbor', name: 'Harbor Street', x: 92, type: 'minor' },
  { id: 'eastline', name: 'Eastline Road', x: 160, type: 'minor' },
];

/** East-west roads (constant z). */
export const H_ROADS = [
  { id: 'north', name: 'North Shore Road', z: -160, type: 'minor' },
  { id: 'coral', name: 'Coral Street', z: -96, type: 'minor' },
  { id: 'sunset', name: 'Sunset Boulevard', z: -32, type: 'main' },
  { id: 'marina', name: 'Marina Street', z: 32, type: 'minor' },
  { id: 'canal', name: 'Neon Canal', z: 96, type: 'canal' },
  { id: 'south', name: 'South Shore Road', z: 160, type: 'minor' },
];

export const roadHalf = (r) => ROAD_TYPES[r.type].width / 2;
/** True for real streets (the canal sits in the street grid but carries no traffic). */
export const isStreet = (r) => r.type !== 'canal';

/** The Neon Canal: from the sea, under the promenade and Ocean Drive, through the city. */
export const CANAL = { z: 96, half: 9, x0: -158, x1: 192, bed: -2.4, row: 4 };
/** Stone jetties guarding the canal mouth on the beach. */
export const JETTIES = [
  { x0: -158, x1: -116, z0: CANAL.z - CANAL.half - 2.4, z1: CANAL.z - CANAL.half },
  { x0: -158, x1: -116, z0: CANAL.z + CANAL.half, z1: CANAL.z + CANAL.half + 2.4 },
];
export const JETTY_TOP = 0.2;
/** Arched bridges carry every north-south road over the canal (road plus a footpath each side). */
export const BRIDGE_RISE = 0.7;

/** Roundabouts replace the plain crossing at some intersections. */
export const ROUNDABOUTS = [{ id: 'circle', name: 'Neon Circle', x: 28, z: -32, r: 17, island: 8.5, lane: 12.8 }];

/** Extents of the road surfaces. */
export const V_EXTENT = {
  z0: H_ROADS[0].z - roadHalf(H_ROADS[0]),
  z1: H_ROADS[H_ROADS.length - 1].z + roadHalf(H_ROADS[H_ROADS.length - 1]),
};
export const H_EXTENT = {
  x0: V_ROADS[0].x - roadHalf(V_ROADS[0]),
  x1: V_ROADS[V_ROADS.length - 1].x + roadHalf(V_ROADS[V_ROADS.length - 1]),
};

export const COLS = [];
for (let i = 0; i < V_ROADS.length - 1; i++) {
  COLS.push({ x0: V_ROADS[i].x + roadHalf(V_ROADS[i]), x1: V_ROADS[i + 1].x - roadHalf(V_ROADS[i + 1]) });
}
export const ROWS = [];
for (let j = 0; j < H_ROADS.length - 1; j++) {
  ROWS.push({ z0: H_ROADS[j].z + roadHalf(H_ROADS[j]), z1: H_ROADS[j + 1].z - roadHalf(H_ROADS[j + 1]) });
}

// Block usage, indexed [col][row]. col 0 is the beachfront along Ocean Drive.
const TYPES = [
  ['hotels', 'gas', 'hotels', 'hotels', 'hotels'],
  ['downtown', 'downtown', 'plaza', 'shops', 'apartments'],
  ['downtown', 'parking', 'towers', 'park', 'apartments'],
  ['police', 'apartments', 'garage', 'shops', 'hospital'],
];

export const BLOCKS = [];
COLS.forEach((c, i) => {
  ROWS.forEach((r, j) => {
    BLOCKS.push({
      id: `b${i}${j}`,
      col: i,
      row: j,
      type: TYPES[i][j],
      x0: c.x0,
      x1: c.x1,
      z0: r.z0,
      z1: r.z1,
      cx: (c.x0 + c.x1) / 2,
      cz: (r.z0 + r.z1) / 2,
      lot: { x0: c.x0 + SIDEWALK, x1: c.x1 - SIDEWALK, z0: r.z0 + SIDEWALK, z1: r.z1 - SIDEWALK },
      // Roundabouts that bite a corner off this block.
      cuts: ROUNDABOUTS.filter((o) => Math.hypot(Math.max(c.x0 - o.x, 0, o.x - c.x1), Math.max(r.z0 - o.z, 0, o.z - r.z1)) < o.r + SIDEWALK),
    });
  });
});

/** Outer strips beyond the perimeter roads. `side` = which edge faces the road. */
export const STRIPS = [
  { id: 'north', x0: H_EXTENT.x0, x1: WORLD_HALF, z0: -WORLD_HALF, z1: V_EXTENT.z0, side: 'z1' },
  { id: 'south', x0: H_EXTENT.x0, x1: WORLD_HALF, z0: V_EXTENT.z1, z1: WORLD_HALF, side: 'z0' },
  { id: 'east', x0: H_EXTENT.x1, x1: WORLD_HALF, z0: V_EXTENT.z0, z1: CANAL.z - CANAL.half, side: 'x0' },
  { id: 'east2', x0: H_EXTENT.x1, x1: WORLD_HALF, z0: CANAL.z + CANAL.half, z1: V_EXTENT.z1, side: 'x0' },
  // Beyond the end of the canal.
  { id: 'basin', x0: CANAL.x1, x1: WORLD_HALF, z0: CANAL.z - CANAL.half, z1: CANAL.z + CANAL.half, side: 'none' },
];

export const PIER = {
  walk: { x0: -168, x1: -116, z0: -64, z1: -56 },
  platform: { x0: -198, x1: -168, z0: -78, z1: -42 },
  deck: 0.9,
};

const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export function blockAt(x, z) {
  let ci = -1;
  for (let i = 0; i < COLS.length; i++) if (x >= COLS[i].x0 && x <= COLS[i].x1) ci = i;
  if (ci < 0) return null;
  for (let j = 0; j < ROWS.length; j++) if (z >= ROWS[j].z0 && z <= ROWS[j].z1) return BLOCKS[ci * ROWS.length + j];
  return null;
}

export const getBlock = (col, row) => BLOCKS[col * ROWS.length + row];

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

export const BRIDGES = V_ROADS.map((r) => ({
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
  for (const r of V_ROADS) if (Math.abs(x - r.x) <= roadHalf(r) && z >= V_EXTENT.z0 && z <= V_EXTENT.z1) return true;
  for (const r of H_ROADS) if (isStreet(r) && Math.abs(z - r.z) <= roadHalf(r) && x >= H_EXTENT.x0 && x <= H_EXTENT.x1) return true;
  return false;
}

/** Metres from (x, z) to the nearest drivable road surface. */
export function roadDistance(x, z) {
  let best = 1e9;
  if (z >= V_EXTENT.z0 && z <= V_EXTENT.z1) for (const r of V_ROADS) best = Math.min(best, Math.abs(x - r.x) - roadHalf(r));
  if (x >= H_EXTENT.x0 && x <= H_EXTENT.x1) for (const r of H_ROADS) if (isStreet(r)) best = Math.min(best, Math.abs(z - r.z) - roadHalf(r));
  for (const o of ROUNDABOUTS) best = Math.min(best, Math.hypot(x - o.x, z - o.z) - o.r);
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
  if (onRoad(x, z)) return 0;
  return CURB;
}

export function waterDepthAt(x, z) {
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
  if (inCanal(x, z) && x >= PROMENADE.x0) return bridgeAt(x, z) ? (onRoad(x, z) ? 'asphalt' : 'concrete') : 'water';
  if (x < PROMENADE.x0) return inPier(x, z) ? 'wood' : inJetty(x, z) ? 'concrete' : waterDepthAt(x, z) > 0.05 ? 'water' : 'sand';
  const rb = roundaboutAt(x, z);
  if (rb && rb.d <= rb.o.island) return 'grass';
  if (onRoad(x, z)) return 'asphalt';
  const b = blockAt(x, z);
  if (b && b.type === 'park' && inRect(b.lot, x, z)) return 'grass';
  return 'concrete';
}

/** Name of the nearest road, for the HUD location label. */
export function streetNameAt(x, z) {
  const rb = roundaboutAt(x, z, 6);
  if (rb) return rb.o.name;
  let best = null;
  let bd = 1e9;
  for (const r of V_ROADS) {
    const d = Math.abs(x - r.x);
    if (d < bd && z >= V_EXTENT.z0 - 10 && z <= V_EXTENT.z1 + 10) (bd = d), (best = r.name);
  }
  for (const r of H_ROADS) {
    const d = Math.abs(z - r.z);
    if (d < bd && x >= H_EXTENT.x0 - 10 && x <= H_EXTENT.x1 + 10) (bd = d), (best = r.name);
  }
  if (x < PROMENADE.x0) return inPier(x, z) ? 'Sunset Pier' : inJetty(x, z) || Math.abs(z - CANAL.z) < CANAL.half + 3 ? 'Canal Jetty' : 'Neon Beach';
  return best;
}

export function districtAt(x, z) {
  if (x < PROMENADE.x0) return inPier(x, z) ? 'Sunset Pier' : 'Neon Beach';
  if (roundaboutAt(x, z, 4)) return 'Neon Circle';
  if (inCanal(x, z)) return 'Neon Canal';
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
  if (!b) return 'Outskirts';
  const names = {
    hotels: 'Deco Strip',
    gas: 'Coast Fuel',
    downtown: 'Downtown',
    towers: 'Downtown',
    plaza: 'Neon Plaza',
    shops: 'Marina Shops',
    apartments: 'Palm Heights',
    parking: 'Central Parking',
    park: 'Palm Park',
    police: 'Police HQ',
    garage: 'Coast Customs',
    hospital: 'Mercy General',
  };
  return names[b.type] || 'Neon Coast';
}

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
  // Clothes boutique on the east side of the market block (shop front faces +x).
  clothes: { x: B(1, 3).x1 - 2, z: (B(1, 3).lot.z0 + 16 + B(1, 3).lot.z1) / 2 },
  // Car dealer: a forecourt at the east end of Central Parking with a turntable pad.
  dealer: { x: B(2, 1).lot.x1 - 7.5, z: B(2, 1).cz },
};

/** Service zones (interaction triggers). */
export const SERVICES = [
  { id: 'gas', kind: 'fuel', x: POI.gas.x, z: POI.gas.z, r: 9, vehicle: true },
  { id: 'garage', kind: 'repair', x: B(3, 2).x0 + 20, z: B(3, 2).cz, r: 5.5, vehicle: true },
  { id: 'store', kind: 'shop', x: POI.store.x, z: POI.store.z, r: 2.2, vehicle: false },
  { id: 'hospital', kind: 'heal', x: POI.hospital.x, z: POI.hospital.z - 8, r: 2.2, vehicle: false },
  { id: 'arms', kind: 'arms', x: POI.arms.x, z: POI.arms.z, r: 2.4, vehicle: false },
  { id: 'clothes', kind: 'clothes', x: POI.clothes.x, z: POI.clothes.z, r: 2.6, vehicle: false, face: [1, 0] },
  { id: 'dealer', kind: 'dealer', x: POI.dealer.x - 1.2, z: POI.dealer.z + 7.2, r: 2.4, vehicle: false },
];

/** Where the Violet Kings hang out (each spot is nudged to free ground at start-up). */
export const GANG_TURFS = [
  { x: B(3, 1).x0 + 3, z: B(3, 1).z1 - 6 },
  { x: B(2, 4).x1 - 3, z: B(2, 4).z1 - 10 },
];

/** Weapons lying around the city (respawn a while after being taken). */
export const WEAPON_SPOTS = [
  { x: B(2, 3).cx + 6, z: B(2, 3).cz + 4, weapon: 'bat' },
  { x: B(1, 1).x1 - 6, z: B(1, 1).z1 - 6, weapon: 'pistol' },
  { x: -192, z: -60, weapon: 'smg' },
  { x: B(3, 2).x1 - 6, z: B(3, 2).z1 - 4, weapon: 'shotgun' },
  { x: -150, z: 106.2, weapon: 'm4' }, // end of the south canal jetty
];

export const MISSION_STARTS = {
  race: { x: B(2, 1).cx - 8, z: B(2, 1).z0 + 8 },
  delivery: { x: B(1, 3).x0 + 26, z: B(1, 3).z0 + 2 },
  timed: { x: B(0, 1).x1 - 2, z: B(0, 1).z0 + 6 },
  heat: { x: B(3, 0).x0 + 2, z: B(3, 0).cz - 8 },
};
