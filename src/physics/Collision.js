// 2.5D collision primitives on the XZ plane with a vertical [yMin, yMax] range.
// Oriented boxes follow the Three.js Y-rotation convention:
//   local +X axis in world = (cos a, -sin a), local +Z axis = (sin a, cos a).

let QUERY_STAMP = 1;
export const nextStamp = () => ++QUERY_STAMP;

export function makeOBB(x, z, hx, hz, angle = 0, yMin = 0, yMax = 10, tag = 'static') {
  const o = { kind: 0, x, z, hx, hz, angle, c: 1, s: 0, yMin, yMax, tag, minX: 0, maxX: 0, minZ: 0, maxZ: 0, stamp: 0, data: null };
  setOBB(o, x, z, angle);
  return o;
}

export function setOBB(o, x, z, angle) {
  o.x = x;
  o.z = z;
  o.angle = angle;
  o.c = Math.cos(angle);
  o.s = Math.sin(angle);
  const ex = Math.abs(o.c) * o.hx + Math.abs(o.s) * o.hz;
  const ez = Math.abs(o.s) * o.hx + Math.abs(o.c) * o.hz;
  o.minX = x - ex;
  o.maxX = x + ex;
  o.minZ = z - ez;
  o.maxZ = z + ez;
  return o;
}

export function makeCircle(x, z, r, yMin = 0, yMax = 10, tag = 'static') {
  return { kind: 1, x, z, r, yMin, yMax, tag, minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, stamp: 0, data: null };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function pointInOBB(o, px, pz, margin = 0) {
  const dx = px - o.x;
  const dz = pz - o.z;
  const lx = dx * o.c - dz * o.s;
  const lz = dx * o.s + dz * o.c;
  return Math.abs(lx) <= o.hx + margin && Math.abs(lz) <= o.hz + margin;
}

export function pointInCollider(c, px, pz, margin = 0) {
  if (c.kind === 1) {
    const dx = px - c.x;
    const dz = pz - c.z;
    return dx * dx + dz * dz <= (c.r + margin) * (c.r + margin);
  }
  return pointInOBB(c, px, pz, margin);
}

/** Writes the 4 world corners of an OBB into arr (8 numbers). */
export function obbCorners(o, arr) {
  const ax = o.c * o.hx;
  const az = -o.s * o.hx;
  const bx = o.s * o.hz;
  const bz = o.c * o.hz;
  arr[0] = o.x + ax + bx;
  arr[1] = o.z + az + bz;
  arr[2] = o.x - ax + bx;
  arr[3] = o.z - az + bz;
  arr[4] = o.x - ax - bx;
  arr[5] = o.z - az - bz;
  arr[6] = o.x + ax - bx;
  arr[7] = o.z + az - bz;
  return arr;
}

const AXES = new Float64Array(8);
const CA = new Float64Array(8);
const CB = new Float64Array(8);

/**
 * SAT test between two OBBs. On overlap fills `out` with the push direction for A
 * (nx, nz, pointing from B to A), penetration depth and an estimated contact point.
 */
export function obbVsObb(A, B, out) {
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  AXES[0] = A.c; AXES[1] = -A.s; AXES[2] = A.s; AXES[3] = A.c;
  AXES[4] = B.c; AXES[5] = -B.s; AXES[6] = B.s; AXES[7] = B.c;
  let minDepth = Infinity;
  let nx = 0;
  let nz = 0;
  for (let i = 0; i < 8; i += 2) {
    const ax = AXES[i];
    const az = AXES[i + 1];
    const rA = A.hx * Math.abs(A.c * ax - A.s * az) + A.hz * Math.abs(A.s * ax + A.c * az);
    const rB = B.hx * Math.abs(B.c * ax - B.s * az) + B.hz * Math.abs(B.s * ax + B.c * az);
    const d = dx * ax + dz * az;
    const depth = rA + rB - Math.abs(d);
    if (depth <= 0) return false;
    if (depth < minDepth) {
      minDepth = depth;
      const sg = d > 0 ? -1 : 1;
      nx = ax * sg;
      nz = az * sg;
    }
  }
  out.nx = nx;
  out.nz = nz;
  out.depth = minDepth;
  // Contact point: corners of A inside B, else corners of B inside A, else midpoint.
  obbCorners(A, CA);
  obbCorners(B, CB);
  let sx = 0;
  let sz = 0;
  let n = 0;
  for (let i = 0; i < 8; i += 2) {
    if (pointInOBB(B, CA[i], CA[i + 1], 0.02)) {
      sx += CA[i];
      sz += CA[i + 1];
      n++;
    }
  }
  if (n === 0) {
    for (let i = 0; i < 8; i += 2) {
      if (pointInOBB(A, CB[i], CB[i + 1], 0.02)) {
        sx += CB[i];
        sz += CB[i + 1];
        n++;
      }
    }
  }
  if (n > 0) {
    out.px = sx / n;
    out.pz = sz / n;
  } else {
    out.px = (A.x + B.x) / 2;
    out.pz = (A.z + B.z) / 2;
  }
  return true;
}

/** Circle (cx,cz,r) against OBB. Normal points from the box towards the circle. */
export function circleVsObb(cx, cz, r, B, out) {
  const dx = cx - B.x;
  const dz = cz - B.z;
  const lx = dx * B.c - dz * B.s;
  const lz = dx * B.s + dz * B.c;
  const qx = clamp(lx, -B.hx, B.hx);
  const qz = clamp(lz, -B.hz, B.hz);
  const ex = lx - qx;
  const ez = lz - qz;
  const d2 = ex * ex + ez * ez;
  if (d2 > r * r) return false;
  let nlx;
  let nlz;
  let depth;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    nlx = ex / d;
    nlz = ez / d;
    depth = r - d;
  } else {
    const px = B.hx - Math.abs(lx);
    const pz = B.hz - Math.abs(lz);
    if (px < pz) {
      nlx = lx >= 0 ? 1 : -1;
      nlz = 0;
      depth = px + r;
    } else {
      nlx = 0;
      nlz = lz >= 0 ? 1 : -1;
      depth = pz + r;
    }
  }
  out.nx = nlx * B.c + nlz * B.s;
  out.nz = -nlx * B.s + nlz * B.c;
  out.depth = depth;
  out.px = B.x + qx * B.c + qz * B.s;
  out.pz = B.z - qx * B.s + qz * B.c;
  return true;
}

/** Circle against circle. Normal points from B towards A. */
export function circleVsCircle(ax, az, ar, bx, bz, br, out) {
  const dx = ax - bx;
  const dz = az - bz;
  const rr = ar + br;
  const d2 = dx * dx + dz * dz;
  if (d2 >= rr * rr) return false;
  const d = Math.sqrt(d2) || 1e-6;
  out.nx = d2 > 1e-12 ? dx / d : 1;
  out.nz = d2 > 1e-12 ? dz / d : 0;
  out.depth = rr - d;
  out.px = bx + out.nx * br;
  out.pz = bz + out.nz * br;
  return true;
}

/** Segment (origin + t*dir, t in [0,1]) against an OBB. Returns entry t or Infinity. */
export function segmentVsObb(ox, oz, dx, dz, B, pad = 0) {
  const rx = ox - B.x;
  const rz = oz - B.z;
  const lox = rx * B.c - rz * B.s;
  const loz = rx * B.s + rz * B.c;
  const ldx = dx * B.c - dz * B.s;
  const ldz = dx * B.s + dz * B.c;
  let tmin = 0;
  let tmax = 1;
  const hx = B.hx + pad;
  const hz = B.hz + pad;
  if (Math.abs(ldx) < 1e-9) {
    if (Math.abs(lox) > hx) return Infinity;
  } else {
    let t1 = (-hx - lox) / ldx;
    let t2 = (hx - lox) / ldx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(ldz) < 1e-9) {
    if (Math.abs(loz) > hz) return Infinity;
  } else {
    let t1 = (-hz - loz) / ldz;
    let t2 = (hz - loz) / ldz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

export function segmentVsCircle(ox, oz, dx, dz, cx, cz, r) {
  const fx = ox - cx;
  const fz = oz - cz;
  const a = dx * dx + dz * dz;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0;
  const disc = b * b - 4 * a * c;
  if (disc < 0 || a < 1e-12) return Infinity;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : Infinity;
}

/**
 * Segment (ox, oy, oz) + t (dx, dy, dz) against an upright box or cylinder between the heights y0
 * and y1, top and bottom included. Returns t (0 when it starts inside) or Infinity.
 */
export function segmentVsSolid(ox, oy, oz, dx, dy, dz, c, y0 = c.yMin, y1 = c.yMax) {
  let t0 = 0;
  let t1 = 1;
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
    const a = (lo - o) / d;
    const b = (hi - o) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
    return t0 <= t1;
  };
  if (!slab(oy, dy, y0, y1)) return Infinity;
  const rx = ox - c.x;
  const rz = oz - c.z;
  if (c.kind === 1) {
    const a = dx * dx + dz * dz;
    const b = rx * dx + rz * dz;
    const k = rx * rx + rz * rz - c.r * c.r;
    if (a < 1e-12) return k <= 0 ? t0 : Infinity;
    const h = b * b - a * k;
    if (h < 0) return Infinity;
    const q = Math.sqrt(h);
    t0 = Math.max(t0, (-b - q) / a);
    t1 = Math.min(t1, (-b + q) / a);
    return t0 <= t1 ? t0 : Infinity;
  }
  if (!slab(rx * c.c - rz * c.s, dx * c.c - dz * c.s, -c.hx, c.hx)) return Infinity;
  if (!slab(rx * c.s + rz * c.c, dx * c.s + dz * c.c, -c.hz, c.hz)) return Infinity;
  return t0;
}
