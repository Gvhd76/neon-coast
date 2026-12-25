import { plotOf, plotPoint, plotLocal, LOCAL, CURB } from '../world/CityLayout.js';

// The inside of the player's block of flats, in the coordinates of its plot (x towards the street,
// z along it; see world/plotTypes.js): the hall behind the green door, two flights of stairs, the
// landing on the first floor, and the flat. Pure data, metres.

export const PLOT = plotOf('home');

/** Floors: the hall, the flat, and the ceiling over it. */
export const F0 = CURB + 0.03;
export const F1 = CURB + 4;
export const TOP = F1 + 2.9;
const SLAB = 0.2;

const DOOR_Z = LOCAL.home.z;
export const IN = { x0: 3, x1: 13.75, z0: 131.5, z1: 148.25 }; // inside the outer walls
export const FLAT = { z0: 137.75, mid: 143.6, bed: 143.75, wall: 7.2, bedX: 7.35 };
const HALL_Z1 = 137.6;

// ---- the stairs: up away from the street, a landing, and back
export const STAIR = { x: 8, land: 5.03, z0: 131.5, mid: 133.05, z1: 134.55, steps: 24 };
const RISE = (F1 - F0) / STAIR.steps;
const TREAD = (STAIR.x - STAIR.land) / 11;
export const stepTop = (k) => F0 + RISE * k;

/** Every step: { k, x0, x1, z0, z1, top }. */
export const STEPS = [];
for (let k = 1; k <= 11; k++) STEPS.push({ k, x0: STAIR.x - k * TREAD, x1: STAIR.x - (k - 1) * TREAD, z0: STAIR.mid, z1: STAIR.z1, top: stepTop(k) });
STEPS.push({ k: 12, x0: IN.x0, x1: STAIR.land, z0: STAIR.z0, z1: STAIR.z1, top: stepTop(12) });
for (let k = 13; k <= 23; k++) STEPS.push({ k, x0: STAIR.land + (k - 13) * TREAD, x1: STAIR.land + (k - 12) * TREAD, z0: STAIR.z0, z1: STAIR.mid, top: stepTop(k) });

/** The floors upstairs. */
export const SLABS = [
  { x0: STAIR.x, x1: IN.x1, z0: IN.z0, z1: HALL_Z1 },
  { x0: IN.x0, x1: STAIR.x, z0: STAIR.z1 + 0.1, z1: HALL_Z1 },
  { x0: IN.x0, x1: IN.x1, z0: HALL_Z1, z1: IN.z1 }, // the flat
].map((s) => ({ ...s, y0: F1 - SLAB, y1: F1 }));

/** Height of the floor under a point, for somebody at height y. */
export function floorAt(x, z, y) {
  if (z < STAIR.z1 && x < STAIR.x) {
    if (x <= STAIR.land) return stepTop(12);
    if (z < STAIR.mid) return stepTop(12 + Math.ceil((x - STAIR.land) / TREAD));
    return stepTop(Math.ceil((STAIR.x - x) / TREAD));
  }
  return y > F0 + 2 ? F1 : F0;
}

// ---- openings: doors are [from, to, height], windows [from, to, sill, head] above their floor
export const DOORS = {
  street: { x: IN.x1, z0: DOOR_Z - 0.85, z1: DOOR_Z + 0.85, h: 2.45 },
  flat: { z: HALL_Z1, x0: 8.9, x1: 9.9, h: 2.1 },
  bath: { z: FLAT.mid, x0: 5.6, x1: 6.45, h: 2.05 },
  bed: { z: FLAT.mid, x0: 8.2, x1: 9.1, h: 2.05 },
};
export const WINDOWS = {
  landing: { z0: 133.6, z1: 135.8, y0: 0.95, y1: 2.35 },
  living: { z0: 139, z1: 142.6, y0: 0.75, y1: 2.45 },
  bed: { z0: 145, z1: 147.3, y0: 0.85, y1: 2.35 },
};

// ---- where the rooms are, for the camera and the light: [x0, x1, z0, z1, floor, ceiling]
export const ROOMS = [
  { id: 'hall', x0: 3, x1: 13.75, z0: 131.5, z1: HALL_Z1, y0: F0, y1: F1 - SLAB },
  { id: 'landing', x0: 3, x1: 13.75, z0: 131.5, z1: HALL_Z1, y0: F1, y1: TOP },
  { id: 'living', x0: 3, x1: 13.75, z0: FLAT.z0, z1: FLAT.mid, y0: F1, y1: TOP },
  { id: 'bed', x0: FLAT.bedX, x1: 13.75, z0: FLAT.bed, z1: IN.z1, y0: F1, y1: TOP },
  { id: 'bath', x0: 3, x1: FLAT.wall, z0: FLAT.bed, z1: IN.z1, y0: F1, y1: TOP },
];
export function roomAt(x, z, y) {
  const up = y > F0 + 2.6;
  for (const r of ROOMS) if (r.y0 > F0 === up && x >= r.x0 - 0.1 && x <= r.x1 + 0.1 && z >= r.z0 - 0.1 && z <= r.z1 + 0.1) return r;
  return ROOMS[up ? 1 : 0];
}

// ---- furniture that is in the way: [x0, x1, z0, z1, height, floor]
export const SOLIDS = [
  // Hall: letter boxes, plant, the lift that does not work.
  [8, 8.3, 131.6, 132.9, 1.7, F0],
  [12.9, 13.6, 131.65, 132.35, 1.1, F0],
  // Living room.
  [10.5, 13.05, 137.8, 138.85, 0.75, F1], // sofa
  [11.05, 12.55, 140.45, 141.15, 0.42, F1], // low table
  [10.4, 13.0, 143.1, 143.6, 0.5, F1], // under the television
  [9.75, 10.2, 143.15, 143.6, 1.9, F1], // shelves
  [13.2, 13.75, 142.85, 143.5, 1.3, F1], // plant
  [10.05, 10.42, 137.78, 138.2, 1.6, F1], // floor lamp
  [6.9, 8.4, 137.75, 138.1, 0.8, F1], // shoes
  // Kitchen.
  [3, 3.64, 138.55, 143.45, 0.92, F1],
  [3, 3.72, 137.8, 138.52, 1.9, F1],
  [5.1, 6.3, 139.5, 140.5, 0.76, F1], // table
  [5.45, 5.95, 138.95, 139.42, 0.9, F1],
  [5.45, 5.95, 140.58, 141.05, 0.9, F1],
  // Bedroom.
  [10.85, 12.5, 146.1, 148.25, 0.6, F1],
  [12.6, 13.1, 147.7, 148.2, 0.55, F1],
  [FLAT.bedX, FLAT.bedX + 0.62, 145.5, 147.9, 2.2, F1], // wardrobe
  [9.5, 10.6, 143.78, 144.35, 0.76, F1], // desk
  // Bathroom.
  [3.9, 4.75, 147.7, 148.25, 0.85, F1],
  [5.4, 5.85, 147.5, 148.25, 0.45, F1],
  [3, 4.1, 143.75, 144.85, 0.15, F1],
];

/** Walls people cannot pass: [x0, x1, z0, z1, y0, y1]. */
export function walls() {
  const { x0, x1, z0, z1 } = IN;
  const D = DOORS;
  const T = 0.25;
  const out = [
    [x1, x1 + T, z0 - T, z1 + T, CURB, TOP], // to the street, the door shut
    [x0 - T, x0, z0 - T, z1 + T, CURB, TOP],
    [x0 - T, x1 + T, z0 - T, z0, CURB, TOP],
    [x0 - T, x1 + T, z1, z1 + T, CURB, TOP],
    [x0, x1, HALL_Z1, FLAT.z0, CURB, F1 - 0.01],
    [x0, D.flat.x0, HALL_Z1, FLAT.z0, F1 - 0.01, TOP],
    [D.flat.x1, x1, HALL_Z1, FLAT.z0, F1 - 0.01, TOP],
    [x0, D.bath.x0, FLAT.mid, FLAT.bed, F1, TOP],
    [D.bath.x1, D.bed.x0, FLAT.mid, FLAT.bed, F1, TOP],
    [D.bed.x1, x1, FLAT.mid, FLAT.bed, F1, TOP],
    [FLAT.wall, FLAT.bedX, FLAT.bed, z1, F1, TOP],
  ];
  return out;
}

/** Rails one does not fall over: along both flights and round the well. */
export function rails() {
  const out = [];
  for (const s of STEPS) {
    if (s.k < 12) out.push([s.x0, s.x1, STAIR.z1, STAIR.z1 + 0.08, CURB, s.top + 0.95]);
    if (s.k > 12) out.push([s.x0, s.x1, STAIR.mid - 0.05, STAIR.mid + 0.03, CURB, s.top + 0.95]);
  }
  out.push([IN.x0, STAIR.land, STAIR.z1, STAIR.z1 + 0.08, CURB, stepTop(12) + 0.95]);
  out.push([STAIR.x, STAIR.x + 0.08, STAIR.mid, STAIR.z1 + 0.1, F1, F1 + 1]);
  out.push([IN.x0, STAIR.x + 0.08, STAIR.z1 + 0.02, STAIR.z1 + 0.1, F1, F1 + 1]);
  return out;
}

// ---- places where something can be done: where one stands, how near, on which floor
export const SPOTS = {
  exit: { x: 12.9, z: DOOR_Z, r: 1.25, y: F0 },
  bed: { x: 10.4, z: 147, r: 1.2, y: F1 },
  closet: { x: 8.6, z: 146.7, r: 1.15, y: F1 },
  sofa: { x: 11.8, z: 139.35, r: 1.1, y: F1 },
  tv: { x: 11.7, z: 142.5, r: 1.1, y: F1 },
  tea: { x: 4.2, z: 142.6, r: 1.1, y: F1 },
};
/** Where one arrives, looking in; the seat on the sofa; where the hero is dressed. */
export const ARRIVE = { x: 12.6, z: DOOR_Z, heading: -Math.PI / 2 };
export const SEAT = { x: 11.75, z: 138.62, heading: 0, y: 0.03 };
export const DRESS = { x: 8.75, z: 146.7, heading: Math.PI / 2 };

export const toMap = (x, z) => plotPoint(PLOT, x, z);
export const toPlan = (x, z) => plotLocal(PLOT, x, z);
export const inside = (x, z, pad = 0) => x > IN.x0 - pad && x < IN.x1 + pad && z > IN.z0 - pad && z < IN.z1 + pad;
