import { clamp, wrapAngle } from '../core/math.js';

const STRAIGHT = 14; // m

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
      // (The one just passed stays: the lane runs from it to the next.)
      this.pts.splice(0, this.i - 1);
      this.i = 1;
    }
    return P.length - this.i;
  }

  /** Point `dist` metres ahead along the remaining path (from the car's position, on a straight from beside it). */
  lookahead(v, dist, out) {
    const P = this.pts;
    let px = v.x;
    let pz = v.z;
    const a = P[this.i - 1];
    const b = P[this.i];
    if (a && b) {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz);
      const k = l > STRAIGHT ? ((px - a.x) * dx + (pz - a.z) * dz) / (l * l) : -1;
      // Without this the car would only aim at the far end, and one that keeps to a side would drift off the road.
      if (k > 0 && k < 1) {
        const x = a.x + dx * k;
        const z = a.z + dz * k;
        if (Math.hypot(x - px, z - pz) < 6) (px = x), (pz = z);
      }
    }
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

/** Steering while backing up so that the nose comes round towards a point (moving yet or not). */
export function steerBack(v, tx, tz, gain = 2.4) {
  return clamp(wrapAngle(Math.atan2(tx - v.x, tz - v.z) - v.h) * gain, -1, 1);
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

/**
 * Is the strip `lat` metres to the left (+) or right (-) of the car clear, for passing something?
 * `front` metres ahead for cars going our way, twice that and more for oncoming ones, `back` metres
 * behind for faster cars coming up. `skip` is left out (the thing being passed is not in it anyway).
 */
export function sideFree(v, lat, vehicles, front, back, skip = null) {
  const fx = Math.sin(v.h);
  const fz = Math.cos(v.h);
  for (const o of vehicles) {
    if (o === v || o === skip || !o.active) continue;
    const rx = o.x - v.x;
    const rz = o.z - v.z;
    if (Math.abs(rx) > 90 || Math.abs(rz) > 90) continue;
    const along = rx * fx + rz * fz;
    const left = rx * fz - rz * fx;
    const same = Math.cos(o.h - v.h);
    const wide = o.halfWidth + Math.abs(Math.sin(o.h - v.h)) * (o.halfLength - o.halfWidth);
    if (Math.abs(left - lat) > v.halfWidth + wide + 0.45) continue;
    const vAlong = (o.vx || 0) * fx + (o.vz || 0) * fz;
    if (along >= 0) {
      // Oncoming traffic closes in quickly; a car going our way only matters when it is slower.
      if (along < (same < -0.3 && vAlong < -0.5 ? front * 1.4 + (v.speed - vAlong) * 1.8 : front)) return false;
    } else if (-along < v.halfLength + o.halfLength + 1.5 || -along < back + Math.max(0, vAlong - v.speed) * 2) return false;
  }
  return true;
}

/**
 * Something cutting across: the vehicle or person whose path meets ours within `horizon` seconds.
 * Returns { gap, other, t } or null.
 */
export function crossingAhead(v, others, horizon = 1.7) {
  const fx = Math.sin(v.h);
  const fz = Math.cos(v.h);
  let best = null;
  for (const o of others) {
    if (o === v || o.active === false) continue;
    const rx = o.x - v.x;
    const rz = o.z - v.z;
    if (rx * rx + rz * rz > 26 * 26) continue;
    const along = rx * fx + rz * fz;
    if (along < v.halfLength * 0.5) continue;
    const left = rx * fz - rz * fx;
    const vl = (o.vx || 0) * fz - (o.vz || 0) * fx;
    if (Math.abs(vl) < 1.2 || left * vl > 0) continue; // not coming into our way
    const r = o.halfWidth ? o.halfWidth + 0.3 + Math.abs(Math.sin(o.h - v.h)) * (o.halfLength - o.halfWidth) : 0.45;
    const need = Math.abs(left) - v.halfWidth - r;
    if (need <= 0) continue; // already in it: obstacleAhead's business
    const t = need / Math.abs(vl);
    if (t > horizon) continue;
    const va = (o.vx || 0) * fx + (o.vz || 0) * fz;
    const gap = along + va * t - v.speed * t - v.halfLength - r;
    if (gap > 5 || gap < -v.halfLength * 2 - 2) continue; // through before or well after
    if (!best || t < best.t) best = { gap: along - v.halfLength - r, other: o, t };
  }
  return best;
}
