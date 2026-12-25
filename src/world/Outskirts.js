import { EDGE, inCity, polyDistance } from './CityLayout.js';
import { GRID, hills, landHeight, smooth } from './Wilds.js';

// The land outside the wall of the city, which one sees but cannot enter. Pure data, no Three.js.

/** Its height at (x, z). Inside the wall it dives under the streets. */
export function outskirts(x, z) {
  const d = polyDistance(EDGE, x, z);
  if (inCity(x, z)) return -0.4 - d * 0.9;
  // Next to the forest it is as low as the forest's own ground, with which it has to meet.
  const x1 = GRID.x0 + GRID.nx * GRID.cell;
  const off = Math.hypot(Math.max(GRID.x0 - x, 0, x - x1), Math.max(GRID.z0 - z, 0, z + GRID.z0));
  // (Elsewhere the land rises gently from the wall, instead of standing behind it like a cliff.)
  const wild = landHeight(x, z) * (1 - smooth(8, 120, off) * (1 - smooth(4, 130, d)));
  return wild + Math.max(0, hills(x, z, d) - wild) * smooth(8, 260, off);
}
