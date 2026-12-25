import { EDGE, inCity, polyDistance } from './CityLayout.js';
import { hills, landHeight } from './Wilds.js';

// The land outside the wall of the city, which one sees but cannot enter. Pure data, no Three.js.

/** Its height at (x, z). Inside the wall it dives under the streets. */
export function outskirts(x, z) {
  const d = polyDistance(EDGE, x, z);
  if (inCity(x, z)) return -0.4 - d * 0.9;
  return Math.max(hills(x, z, d), x > 505 ? landHeight(x, z) : 0);
}
