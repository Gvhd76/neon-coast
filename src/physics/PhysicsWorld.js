import {
  nextStamp,
  obbVsObb,
  circleVsObb,
  circleVsCircle,
  pointInCollider,
  segmentVsObb,
  segmentVsCircle,
  segmentVsSolid,
} from './Collision.js';
import { groundHeightAt, waterDepthAt, waterExit, WORLD, REACH, FOREST } from '../world/CityLayout.js';

const GRAVITY = 19;
const STEP_UP = 0.36;

/** Uniform spatial hash for static colliders. */
export class StaticGrid {
  constructor(cell = 10, box = { x0: WORLD.x0 - 40, x1: REACH.x1 + 60, z0: WORLD.z0 - 40, z1: WORLD.z1 + 40 }) {
    this.cell = cell;
    this.box = box;
    this.n = Math.ceil((box.x1 - box.x0) / cell); // columns
    this.m = Math.ceil((box.z1 - box.z0) / cell); // rows
    this.cells = new Array(this.n * this.m);
    for (let i = 0; i < this.cells.length; i++) this.cells[i] = [];
    this.all = [];
  }
  ix(x) {
    return Math.max(0, Math.min(this.n - 1, Math.floor((x - this.box.x0) / this.cell)));
  }
  iz(z) {
    return Math.max(0, Math.min(this.m - 1, Math.floor((z - this.box.z0) / this.cell)));
  }
  add(c) {
    this.all.push(c);
    const x0 = this.ix(c.minX);
    const x1 = this.ix(c.maxX);
    const z0 = this.iz(c.minZ);
    const z1 = this.iz(c.maxZ);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) this.cells[i + j * this.n].push(c);
    return c;
  }
  /** Calls fn(collider) once for every collider whose cell overlaps the box. */
  query(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    const stamp = nextStamp();
    const x0 = this.ix(minX);
    const x1 = this.ix(maxX);
    const z0 = this.iz(minZ);
    const z1 = this.iz(maxZ);
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const list = this.cells[i + j * this.n];
        for (let k = 0; k < list.length; k++) {
          const c = list[k];
          if (c.stamp === stamp || c.disabled) continue;
          c.stamp = stamp;
          if (c.maxX < minX || c.minX > maxX || c.maxZ < minZ || c.minZ > maxZ) continue;
          out.push(c);
        }
      }
    }
    return out;
  }
}

const HIT = { nx: 0, nz: 0, depth: 0, px: 0, pz: 0 };
const LIST = [];

export class PhysicsWorld {
  constructor() {
    this.grid = new StaticGrid();
    this.vehicles = [];
    this.onVehicleImpact = null; // (vehicle, other, speed, px, pz, kind)
    this.onCharacterHit = null; // (character, vehicle, speed, nx, nz)
  }

  addStatic(c) {
    return this.grid.add(c);
  }

  queryStatic(minX, minZ, maxX, maxZ, out = []) {
    return this.grid.query(minX, minZ, maxX, maxZ, out);
  }

  /**
   * Segment cast against static geometry. Returns the fraction [0..1] of the first hit, 1 when clear.
   * `minTop` ignores low obstacles (benches, hydrants) for camera and line of sight.
   */
  raycast(x0, y0, z0, x1, y1, z1, minTop = 1.2) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const list = this.grid.query(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), LIST);
    let best = 1;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.yMax < minTop || c.noRay) continue;
      const t = c.kind === 0 ? segmentVsObb(x0, z0, dx, dz, c) : segmentVsCircle(x0, z0, dx, dz, c.x, c.z, c.r);
      if (t < best) {
        const y = y0 + (y1 - y0) * t;
        if (y >= c.yMin - 0.1 && y <= c.yMax + 0.1) best = t;
      }
    }
    return best;
  }

  /**
   * The way of a bullet: like `raycast`, but the solids have tops as well, so nothing comes down
   * through the top of a low wall. Kerbs and the like (lower than `minTop`) do not count, and
   * rails and posts let it through; solid things that only the camera ignores (`stops`) do not.
   */
  bulletCast(x0, y0, z0, x1, y1, z1, minTop = 0.3) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const list = this.grid.query(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), LIST);
    let best = 1;
    this.struck = null; // what stopped it
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.yMax < minTop || (c.noRay && !c.stops)) continue;
      const t = segmentVsSolid(x0, y0, z0, dx, dy, dz, c);
      if (t < best) {
        best = t;
        this.struck = c;
      }
    }
    return best;
  }

  /** Share of the way from one point to another before a hill of the forest is in between. */
  hillBetween(x0, y0, z0, x1, y1, z1) {
    if (x0 < FOREST.x0 && x1 < FOREST.x0) return 1;
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (!this.underHill(x0, y0, z0, x1, y1, z1, t)) continue;
      // Now where exactly, between here and the last look.
      let a = (i - 1) / n;
      let b = t;
      for (let k = 0; k < 7; k++) {
        const m = (a + b) / 2;
        if (this.underHill(x0, y0, z0, x1, y1, z1, m)) b = m;
        else a = m;
      }
      return b;
    }
    return 1;
  }

  underHill(x0, y0, z0, x1, y1, z1, t) {
    const x = x0 + (x1 - x0) * t;
    return x > FOREST.x0 && y0 + (y1 - y0) * t < groundHeightAt(x, z0 + (z1 - z0) * t) - 0.05;
  }

  lineOfSight(x0, y0, z0, x1, y1, z1) {
    if (this.hillBetween(x0, y0, z0, x1, y1, z1) < 1) return false;
    return this.raycast(x0, y0, z0, x1, y1, z1, 2.5) >= 0.999;
  }

  // ---- Vehicles ----------------------------------------------------------------------------

  applyImpulse(v, jx, jz, px, pz) {
    const rx = px - v.x;
    const rz = pz - v.z;
    v.vx += jx / v.mass;
    v.vz += jz / v.mass;
    v.w += (rz * jx - rx * jz) / v.inertia;
  }

  resolveVehicleStatic(v) {
    const box = v.box;
    const list = this.grid.query(box.minX - 0.2, box.minZ - 0.2, box.maxX + 0.2, box.maxZ + 0.2, LIST);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (v.y + 0.25 > c.yMax || v.y + v.height < c.yMin) continue;
      let hit = false;
      if (c.kind === 0) {
        hit = obbVsObb(box, c, HIT);
      } else if (circleVsObb(c.x, c.z, c.r, box, HIT)) {
        HIT.nx = -HIT.nx;
        HIT.nz = -HIT.nz;
        hit = true;
      }
      if (!hit) continue;
      if (c.breakable && v.speed > (c.breakSpeed || 6)) {
        c.breakable(v);
        continue;
      }
      this.staticContact(v, HIT.nx, HIT.nz, HIT.depth, HIT.px, HIT.pz, c);
    }
    // Shoreline and world limits behave as walls.
    this.vehicleBounds(v);
  }

  vehicleBounds(v) {
    const x0 = WORLD.x0 + 3;
    const x1 = REACH.x1;
    const wild = v.x > FOREST.x0; // (in the forest the slopes begin earlier)
    const z0 = wild ? FOREST.z0 + 7 : WORLD.z0 + 3;
    const z1 = wild ? FOREST.z1 - 7 : WORLD.z1 - 3;
    if (v.x > x1) this.staticContact(v, -1, 0, v.x - x1, v.x + 1, v.z, null);
    if (v.z > z1) this.staticContact(v, 0, -1, v.z - z1, v.x, v.z + 1, null);
    if (v.z < z0) this.staticContact(v, 0, 1, z0 - v.z, v.x, v.z - 1, null);
    if (v.x < x0) this.staticContact(v, 1, 0, x0 - v.x, v.x - 1, v.z, null);
    // Water: push back to the nearest shore.
    const fx = v.x + Math.sin(v.h) * v.halfLength * 0.8;
    const fz = v.z + Math.cos(v.h) * v.halfLength * 0.8;
    const d1 = waterDepthAt(fx, fz);
    const d0 = waterDepthAt(v.x, v.z);
    if (d1 > 0.32 || d0 > 0.32) {
      const px = d1 > d0 ? fx : v.x;
      const pz = d1 > d0 ? fz : v.z;
      const [nx, nz] = waterExit(px, pz);
      this.staticContact(v, nx, nz, 0.08, px, pz, null);
    }
  }

  staticContact(v, nx, nz, depth, px, pz, collider) {
    v.x += nx * depth;
    v.z += nz * depth;
    const rx = px - v.x;
    const rz = pz - v.z;
    const pvx = v.vx + v.w * rz;
    const pvz = v.vz - v.w * rx;
    const vn = pvx * nx + pvz * nz;
    if (vn >= 0) return;
    const rn = rz * nx - rx * nz;
    const e = 0.22;
    const j = (-(1 + e) * vn) / (1 / v.mass + (rn * rn) / v.inertia);
    this.applyImpulse(v, j * nx, j * nz, px, pz);
    // Tangential friction (scrape).
    const tx = -nz;
    const tz = nx;
    const vt = pvx * tx + pvz * tz;
    const rt = rz * tx - rx * tz;
    let jt = -vt / (1 / v.mass + (rt * rt) / v.inertia);
    const maxF = 0.35 * j;
    jt = Math.max(-maxF, Math.min(maxF, jt));
    this.applyImpulse(v, jt * tx, jt * tz, px, pz);
    v.spinTimer = Math.max(v.spinTimer || 0, Math.min(0.6, -vn * 0.05));
    v.syncBox();
    if (-vn > 1.5 && this.onVehicleImpact) this.onVehicleImpact(v, collider, -vn, px, pz, 'static');
  }

  resolveVehicleVehicle(a, b) {
    if (a.box.maxX < b.box.minX || a.box.minX > b.box.maxX || a.box.maxZ < b.box.minZ || a.box.minZ > b.box.maxZ) return;
    if (!obbVsObb(a.box, b.box, HIT)) return;
    const { nx, nz, depth, px, pz } = HIT;
    // Contact wakes sleeping (parked) cars so they also resolve against walls.
    a.wake = b.wake = 0.5;
    a.sleeping = b.sleeping = false;
    const ma = a.mass;
    const mb = b.mass;
    const sum = ma + mb;
    a.x += nx * depth * (mb / sum);
    a.z += nz * depth * (mb / sum);
    b.x -= nx * depth * (ma / sum);
    b.z -= nz * depth * (ma / sum);
    const rax = px - a.x;
    const raz = pz - a.z;
    const rbx = px - b.x;
    const rbz = pz - b.z;
    const uax = a.vx + a.w * raz;
    const uaz = a.vz - a.w * rax;
    const ubx = b.vx + b.w * rbz;
    const ubz = b.vz - b.w * rbx;
    const vn = (uax - ubx) * nx + (uaz - ubz) * nz;
    a.syncBox();
    b.syncBox();
    if (vn >= 0) return;
    const rna = raz * nx - rax * nz;
    const rnb = rbz * nx - rbx * nz;
    const e = 0.25;
    const j = (-(1 + e) * vn) / (1 / ma + 1 / mb + (rna * rna) / a.inertia + (rnb * rnb) / b.inertia);
    this.applyImpulse(a, j * nx, j * nz, px, pz);
    this.applyImpulse(b, -j * nx, -j * nz, px, pz);
    a.spinTimer = Math.max(a.spinTimer || 0, Math.min(0.7, -vn * 0.06));
    b.spinTimer = Math.max(b.spinTimer || 0, Math.min(0.7, -vn * 0.06));
    if (-vn > 1.2 && this.onVehicleImpact) {
      this.onVehicleImpact(a, b, -vn, px, pz, 'vehicle');
      this.onVehicleImpact(b, a, -vn, px, pz, 'vehicle');
    }
  }

  /** Resolve every vehicle against statics and against each other. */
  collideVehicles() {
    const vs = this.vehicles;
    for (let i = 0; i < vs.length; i++) if (vs[i].active && !vs[i].sleeping) this.resolveVehicleStatic(vs[i]);
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i];
      if (!a.active) continue;
      for (let j = i + 1; j < vs.length; j++) {
        const b = vs[j];
        if (!b.active || (a.sleeping && b.sleeping)) continue;
        if (Math.abs(a.x - b.x) > 8 || Math.abs(a.z - b.z) > 8) continue;
        this.resolveVehicleVehicle(a, b);
      }
    }
  }

  // ---- Characters ----------------------------------------------------------------------------

  /** Moves a character with collision, stepping and gravity. */
  moveCharacter(ch, dt) {
    const r = ch.radius;
    let nx = ch.x + ch.vx * dt;
    let nz = ch.z + ch.vz * dt;
    const [z0, z1] = nx > FOREST.x0 ? [FOREST.z0 + 6, FOREST.z1 - 6] : [WORLD.z0 + 2, WORLD.z1 - 2];
    // Deep water and the world edge block movement; test axes separately so we slide.
    if (waterDepthAt(nx, ch.z) > 1.05 || nx < WORLD.x0 + 2 || nx > REACH.x1) {
      nx = ch.x;
      ch.vx = 0;
    }
    if (waterDepthAt(nx, nz) > 1.05 || nz < z0 || nz > z1) {
      nz = ch.z;
      ch.vz = 0;
    }
    ch.x = nx;
    ch.z = nz;

    let floor = groundHeightAt(ch.x, ch.z);
    const list = this.grid.query(ch.x - r - 0.5, ch.z - r - 0.5, ch.x + r + 0.5, ch.z + r + 0.5, LIST);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (c.noCharacter) continue;
        const top = c.yMax;
        if (ch.y >= top - STEP_UP && top < ch.y + 1) {
          if (top > floor && pointInCollider(c, ch.x, ch.z, r * 0.4)) floor = top;
          continue;
        }
        if (ch.y + ch.height <= c.yMin || ch.y >= top) continue;
        const hit = c.kind === 0 ? circleVsObb(ch.x, ch.z, r, c, HIT) : circleVsCircle(ch.x, ch.z, r, c.x, c.z, c.r, HIT);
        if (hit) {
          ch.x += HIT.nx * HIT.depth;
          ch.z += HIT.nz * HIT.depth;
          const vn = ch.vx * HIT.nx + ch.vz * HIT.nz;
          if (vn < 0) {
            ch.vx -= vn * HIT.nx;
            ch.vz -= vn * HIT.nz;
          }
          ch.blocked = true;
        }
      }
    }

    ch.vy -= GRAVITY * dt;
    ch.y += ch.vy * dt;
    if (ch.y <= floor) {
      ch.y = floor;
      ch.vy = 0;
      ch.grounded = true;
    } else if (ch.grounded && ch.vy <= 0 && ch.y - floor < 0.4) {
      ch.y = floor;
      ch.vy = 0;
    } else {
      ch.grounded = false;
    }
    ch.floor = floor;
  }

  /**
   * What a foot at (x, z) finds under it, for somebody who stands at height y: the ground, or the
   * steps, terraces and platforms one can walk up. (Beyond an edge the foot does not reach down.)
   */
  footing(x, z, y, ground) {
    let h = ground;
    const list = this.grid.query(x - 0.05, z - 0.05, x + 0.05, z + 0.05, LIST);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.noCharacter && c.yMax > h && c.yMax <= y + STEP_UP && pointInCollider(c, x, z, 0)) h = c.yMax;
    }
    return ground < y - 0.6 ? Math.max(h, y - STEP_UP) : h;
  }

  /** Pushes a character out of vehicles. Reports hits by moving vehicles. */
  collideCharacterVehicles(ch) {
    const vs = this.vehicles;
    const x0 = ch.x;
    const z0 = ch.z;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (!v.active || v === ch.ignoreVehicle) continue;
      if (Math.abs(v.x - ch.x) > 6 || Math.abs(v.z - ch.z) > 6) continue;
      if (ch.y > v.y + v.height || ch.y + ch.height < v.y) continue;
      if (!circleVsObb(ch.x, ch.z, ch.radius, v.box, HIT)) continue;
      const rx = HIT.px - v.x;
      const rz = HIT.pz - v.z;
      const pvx = v.vx + v.w * rz;
      const pvz = v.vz - v.w * rx;
      // Speed at which the car surface moves into the character (normal points box -> character).
      const closing = (pvx - ch.vx) * HIT.nx + (pvz - ch.vz) * HIT.nz;
      ch.x += HIT.nx * HIT.depth;
      ch.z += HIT.nz * HIT.depth;
      const vn = ch.vx * HIT.nx + ch.vz * HIT.nz;
      if (vn < 0) {
        ch.vx -= vn * HIT.nx;
        ch.vz -= vn * HIT.nz;
      }
      const speed = Math.hypot(pvx, pvz);
      if (speed > 3.2 && closing > 2.5 && this.onCharacterHit) {
        this.onCharacterHit(ch, v, speed, HIT.nx, HIT.nz);
        // A person absorbs a little momentum.
        v.vx *= 0.94;
        v.vz *= 0.94;
      }
    }
    // A car must not press anyone into a wall: then they stay where they were.
    if ((ch.x !== x0 || ch.z !== z0) && this.insideWall(ch)) {
      ch.x = x0;
      ch.z = z0;
    }
  }

  /** Is the middle of a character inside something solid? */
  insideWall(ch) {
    for (const c of this.grid.query(ch.x - 0.1, ch.z - 0.1, ch.x + 0.1, ch.z + 0.1, LIST)) {
      if (c.noCharacter || ch.y + ch.height <= c.yMin || ch.y >= c.yMax - STEP_UP) continue;
      if (pointInCollider(c, ch.x, ch.z, 0)) return true;
    }
    return false;
  }
}
