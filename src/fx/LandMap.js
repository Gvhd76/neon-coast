import * as THREE from 'three';
import { FOREST, forestHeight } from '../world/Wilds.js';
import { outskirts } from '../world/Outskirts.js';
import { EDGE, inCity, polyDistance } from '../world/CityLayout.js';

// A coarse map of the land round the city, for the mist that lies on the mountains (PostFX.js):
// red = its height, green = how far into the wild a place is (0 in town).

export const LAND = { x0: -1500, z0: -1600, size: 3400, n: 128, top: 700 };

let made = null;
export function landMap() {
  if (made) return made;
  const { x0, z0, size, n, top } = LAND;
  const px = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i + 0.5) / n) * size;
      const z = z0 + ((j + 0.5) / n) * size;
      const wood = x > FOREST.x0 && x < FOREST.x1 && z > FOREST.z0 && z < FOREST.z1;
      const h = Math.max(0, wood ? forestHeight(x, z) : outskirts(x, z));
      const d = inCity(x, z) ? 0 : polyDistance(EDGE, x, z);
      const k = (i + j * n) * 4;
      px[k] = Math.min(255, (h / top) * 255);
      px[k + 1] = 255 * Math.min(1, d / 170);
      px[k + 3] = 255;
    }
  }
  made = new THREE.DataTexture(px, n, n);
  made.magFilter = made.minFilter = THREE.LinearFilter;
  made.needsUpdate = true;
  return made;
}
