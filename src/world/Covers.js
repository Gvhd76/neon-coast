import { CURB, POI, groundHeightAt, plotOf } from './CityLayout.js';
import { CLEARINGS, LOOKOUT, forestTrees, inForest } from './Wilds.js';
import { SQUARE } from './SquareLayout.js';
import { HELI } from '../config/tuning.js';

// Where one cannot be seen from the air: under a roof that stands on posts, inside the arches of the
// tower, under the trees of the forest. (Houses block the view by themselves.) Pure data, no Three.js.

/** Roofs one can stand under: { x, z, hx, hz } half sizes, turned by h. */
export const ROOFS = [
  { x: POI.gas.x, z: POI.gas.z, hx: 10, hz: 6.5, h: plotOf('gas').h }, // petrol station
  { x: SQUARE.x, z: SQUARE.z, hx: 9, hz: 9 }, // Azadi tower
  ...[[LOOKOUT.x + 7, LOOKOUT.z - 6], [CLEARINGS[0].x - 4, CLEARINGS[0].z - 5], [CLEARINGS[1].x - 3, CLEARINGS[1].z + 5]].map(([x, z]) => ({ x, z, hx: 2.2, hz: 2.2 })),
];

const CELL = 8;
let GRID = null;
const key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

function trees() {
  GRID = new Map();
  for (const t of forestTrees()) {
    if (!t.solid) continue;
    const k = key(t.x, t.z);
    if (!GRID.has(k)) GRID.set(k, []);
    GRID.get(k).push(t);
  }
}

const under = ({ hx, hz, h = 0 }, dx, dz) => Math.abs(dx * Math.cos(h) - dz * Math.sin(h)) < hx && Math.abs(dx * Math.sin(h) + dz * Math.cos(h)) < hz;

/** What hides somebody at (x, z) from above: 'roof', 'tree' or null. */
export function coverAt(x, z, y = null) {
  for (const r of ROOFS) if (under(r, x - r.x, z - r.z)) return y !== null && y > groundHeightAt(x, z) + 2.5 + CURB ? null : 'roof';
  if (!inForest(x)) return null;
  if (!GRID) trees();
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const t of GRID.get(key(x + i * CELL, z + j * CELL)) || []) if (Math.hypot(t.x - x, t.z - z) < HELI.treeCover * t.s) return 'tree';
  return null;
}
