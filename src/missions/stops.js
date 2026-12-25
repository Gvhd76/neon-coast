import { groundHeightAt } from '../world/CityLayout.js';
import { FOREST, forestStop } from '../world/Wilds.js';

/**
 * The place to stop at the kerb nearest to a point: { x, z, h } for a parked car, `side` for someone
 * standing on the pavement beside it (sx, sz) and the lane itself (lx, lz).
 */
export function kerbStop(roads, x, z) {
  if (x > FOREST.x0 + 8) {
    // In the forest: on the road or a track, whoever waits stands among the trees beside it.
    const s = forestStop(x, z);
    const [fx, fz] = [Math.sin(s.h), Math.cos(s.h)];
    const d = s.half + 1.4;
    return { x: s.x, z: s.z, h: s.h, sx: s.x - fz * d, sz: s.z + fx * d, lx: s.x, lz: s.z, rx: -fz, rz: fx, fx, fz };
  }
  const l = roads.nearestLane(x, z);
  const h = Math.atan2(l.dx, l.dz);
  // To the right of the lane is the pavement.
  const rx = -l.dz;
  const rz = l.dx;
  let k = 1.5;
  while (k < 10 && groundHeightAt(l.x + rx * k, l.z + rz * k) < 0.05) k += 0.1;
  const at = (d) => [l.x + rx * d, l.z + rz * d];
  const [cx, cz] = at(Math.max(0, k - 1.35));
  const [sx, sz] = at(k + 1);
  return { x: cx, z: cz, h, sx, sz, lx: l.x, lz: l.z, rx, rz, fx: l.dx, fz: l.dz };
}

/** Free pavement near a stop: beside it, else a few steps up or down the street. */
export function standSpot(game, s) {
  const near = [];
  for (const d of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6]) {
    for (const out of [0, 0.7, 1.4]) {
      const x = s.sx + s.fx * d + s.rx * out;
      const z = s.sz + s.fz * d + s.rz * out;
      near.length = 0;
      game.physics.queryStatic(x - 0.45, z - 0.45, x + 0.45, z + 0.45, near);
      if (!near.some((c) => !c.noCharacter) && groundHeightAt(x, z) > 0.05) return { x, z };
    }
  }
  return { x: s.sx, z: s.sz };
}

export function routeLength(roads, x0, z0, x1, z1, h = null) {
  let px = x0;
  let pz = z0;
  let len = 0;
  for (const [x, z] of roads.route(x0, z0, x1, z1, h)) {
    len += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
  }
  return len;
}
