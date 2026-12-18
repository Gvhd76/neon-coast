import { clamp, wrapAngle } from '../core/math.js';

/**
 * Low-level driving skills shared by traffic, police and racers: follow a polyline with
 * pure pursuit, hold a target speed, and keep distance from whatever is ahead.
 */
export class PathFollower {
  constructor() {
    this.pts = []; // [{x, z, ...meta}]
    this.i = 0;
  }

  set(points) {
    this.pts = points;
    this.i = 0;
  }

  push(p) {
    this.pts.push(p);
  }

  /** Drop points already passed; returns the remaining count. */
  advance(v, reach = 2.5) {
    const P = this.pts;
    while (this.i < P.length) {
      const p = P[this.i];
      const dx = p.x - v.x;
      const dz = p.z - v.z;
      const d2 = dx * dx + dz * dz;
      // Passed when close or when the point is behind us and the next one is ahead.
      const behind = dx * Math.sin(v.h) + dz * Math.cos(v.h) < 0;
      // Stop lines only count once the car has actually crossed them.
      const passed = p.stop ? behind && d2 < 100 : d2 < reach * reach || (behind && d2 < 64);
      if (passed) this.i++;
      else break;
    }
    if (this.i > 24) {
      this.pts.splice(0, this.i);
      this.i = 0;
    }
    return P.length - this.i;
  }

  /** Point `dist` metres ahead along the remaining path (from the car's position). */
  lookahead(v, dist, out) {
    const P = this.pts;
    let px = v.x;
    let pz = v.z;
    let left = dist;
    for (let k = this.i; k < P.length; k++) {
      const dx = P[k].x - px;
      const dz = P[k].z - pz;
      const l = Math.hypot(dx, dz);
      if (l >= left) {
        out.x = px + (dx / l) * left;
        out.z = pz + (dz / l) * left;
        return out;
      }
      left -= l;
      px = P[k].x;
      pz = P[k].z;
    }
    out.x = px;
    out.z = pz;
    return out;
  }

  get next() {
    return this.pts[this.i];
  }

  remaining() {
    return this.pts.length - this.i;
  }
}

/** Steering towards a world point. Returns steer in [-1, 1] (positive = right). */
export function steerTo(v, tx, tz, gain = 2.4) {
  const want = Math.atan2(tx - v.x, tz - v.z);
  let a = wrapAngle(want - v.h);
  if (v.forward < -0.5) a = -a;
  return clamp(-a * gain, -1, 1);
}

/** Converts a speed target into throttle and brake. */
export function speedControl(v, target, aggressive = 1) {
  const err = target - v.forward;
  if (target < 0.3 && Math.abs(v.forward) < 0.6) {
    v.throttle = 0;
    v.brake = 0;
    v.handbrake = true;
    return;
  }
  v.handbrake = false;
  if (err > 0) {
    v.throttle = clamp(err * 0.4 * aggressive, 0, 1);
    v.brake = 0;
  } else {
    v.throttle = 0;
    v.brake = clamp(-err * 0.28, 0, 1);
  }
}

/**
 * Distance to the closest obstacle in the car's path (vehicles, and characters passed in
 * `people`). Returns { gap, other } or null.
 */
export function obstacleAhead(v, vehicles, people, range = 28, width = 1.9) {
  const fx = Math.sin(v.h);
  const fz = Math.cos(v.h);
  let best = null;
  let bg = range;
  for (const o of vehicles) {
    if (o === v || !o.active) continue;
    const rx = o.x - v.x;
    const rz = o.z - v.z;
    if (Math.abs(rx) > range + 4 || Math.abs(rz) > range + 4) continue;
    const along = rx * fx + rz * fz;
    if (along <= 0) continue;
    const lat = Math.abs(rx * fz - rz * fx);
    const ow = o.halfWidth + 0.15 + Math.abs(Math.sin(o.h - v.h)) * (o.halfLength - o.halfWidth);
    if (lat > width * 0.5 + ow) continue;
    const gap = along - v.halfLength - Math.abs(Math.cos(o.h - v.h)) * o.halfLength - Math.abs(Math.sin(o.h - v.h)) * o.halfWidth;
    if (gap < bg) {
      bg = gap;
      best = o;
    }
  }
  if (people) {
    for (const c of people) {
      const rx = c.x - v.x;
      const rz = c.z - v.z;
      if (Math.abs(rx) > range || Math.abs(rz) > range) continue;
      const along = rx * fx + rz * fz;
      if (along <= 0) continue;
      const lat = Math.abs(rx * fz - rz * fx);
      if (lat > width * 0.5 + 0.6) continue;
      const gap = along - v.halfLength - 0.4;
      if (gap < bg) {
        bg = gap;
        best = c;
      }
    }
  }
  return best ? { gap: bg, other: best } : null;
}
