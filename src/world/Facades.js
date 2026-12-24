import { StaticGrid } from '../physics/PhysicsWorld.js';
import { TILE, windowAt } from './Textures.js';

// Where the walls of the city's buildings really are, and what is painted there. The collision
// boxes know neither; a bullet asks here whether it met a window, a steel shutter or plaster.

const METAL = new Set([TILE.ROLLUP, TILE.SHUTTER, TILE.WAREHOUSE]);
const LIST = [];
const HIT = { t: 0, nx: 0, nz: 0, mat: 'concrete' };

export class Facades {
  constructor() {
    this.grid = new StaticGrid(20);
  }

  /** The wall from p0 to p1 (seen from outside: left to right), as CityBuilder.wall draws it. */
  add(p0, p1, y0, y1, tile, bays, floors) {
    this.grid.add({
      x0: p0[0], z0: p0[1], x1: p1[0], z1: p1[1], y0, y1, tile, bays, floors,
      minX: Math.min(p0[0], p1[0]), maxX: Math.max(p0[0], p1[0]), minZ: Math.min(p0[1], p1[1]), maxZ: Math.max(p0[1], p1[1]), stamp: 0,
    });
  }

  /**
   * The wall that the line from o along the unit direction d crosses from outside, nearest to `t`
   * metres on and no more than `slack` from there: { t, nx, nz, mat }, or null.
   */
  hit(ox, oy, oz, dx, dy, dz, t, slack = 0.9) {
    const x = ox + dx * t;
    const z = oz + dz * t;
    this.grid.query(x - slack, z - slack, x + slack, z + slack, LIST);
    let best = slack;
    let out = null;
    for (const w of LIST) {
      const ex = w.x1 - w.x0;
      const ez = w.z1 - w.z0;
      const l = Math.hypot(ex, ez);
      const nx = -ez / l;
      const nz = ex / l;
      const going = dx * nx + dz * nz;
      if (going > -1e-4) continue;
      const at = ((w.x0 - ox) * nx + (w.z0 - oz) * nz) / going;
      if (Math.abs(at - t) >= best) continue;
      const u = ((ox + dx * at - w.x0) * ex + (oz + dz * at - w.z0) * ez) / (l * l);
      const v = (oy + dy * at - w.y0) / (w.y1 - w.y0);
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      best = Math.abs(at - t);
      out = HIT;
      out.t = at;
      out.nx = nx;
      out.nz = nz;
      const fu = u * w.bays;
      const fv = v * w.floors;
      out.mat = windowAt(w.tile, fu - Math.floor(fu), fv - Math.floor(fv)) ? 'glass' : METAL.has(w.tile) ? 'metal' : 'concrete';
    }
    return out;
  }
}
