// The oval square round the Azadi tower: a one-way, three-lane ring road (counter-clockwise seen
// from above, right-hand traffic) round a green island. Pure data and maths, no Three.js.
//
// Angles `t` are ellipse parameters: 0 = east, π/2 = north (-z), growing the way the traffic flows.
// `inset` is measured inwards from the outer kerb of the ring.

import { PLACES } from '../config/names.js';

export const SQUARE = {
  id: 'azadi',
  name: PLACES.square,
  x: -689,
  z: 106,
  a: 112, // outer kerb, half-width east-west
  b: 84, // outer kerb, half-width north-south
  w: 15.5, // width of the ring road
  lanes: [11.8, 7.4, 3.0], // inset of each lane's centre: 0 = inner ... 2 = outer
  speed: 11.5,
};

export const sqPoint = (t, inset = 0) => [SQUARE.x + (SQUARE.a - inset) * Math.cos(t), SQUARE.z - (SQUARE.b - inset) * Math.sin(t)];

/** Unit direction of travel at angle t. */
export function sqTangent(t, inset = 0) {
  const dx = -(SQUARE.a - inset) * Math.sin(t);
  const dz = -(SQUARE.b - inset) * Math.cos(t);
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/** Unit outward normal at angle t. */
export function sqNormal(t, inset = 0) {
  const [dx, dz] = sqTangent(t, inset);
  return [-dz, dx];
}

/** Metres travelled per radian at angle t. */
export const sqRate = (t, inset = 0) => Math.hypot((SQUARE.a - inset) * Math.sin(t), (SQUARE.b - inset) * Math.cos(t));

export const sqAngle = (x, z, inset = 0) => Math.atan2(-(z - SQUARE.z) / (SQUARE.b - inset), (x - SQUARE.x) / (SQUARE.a - inset));

/** 1 on the ellipse at `inset`, less inside, more outside. */
export const sqQ = (x, z, inset = 0) => Math.hypot((x - SQUARE.x) / (SQUARE.a - inset), (z - SQUARE.z) / (SQUARE.b - inset));

/** Rough signed distance (metres) from the ellipse at `inset`: negative inside. */
export function sqDistance(x, z, inset = 0) {
  const q = sqQ(x, z, inset);
  if (q < 1e-6) return -(SQUARE.b - inset);
  return Math.hypot(x - SQUARE.x, z - SQUARE.z) * (1 - 1 / q);
}

/** 'ring' on the road, 'island' inside it, null elsewhere. `pad` widens the outer edge. */
export function squareAt(x, z, pad = 0) {
  if (Math.abs(x - SQUARE.x) > SQUARE.a + pad || Math.abs(z - SQUARE.z) > SQUARE.b + pad) return null;
  if (sqQ(x, z, -pad) > 1) return null;
  return sqQ(x, z, SQUARE.w) <= 1 ? 'island' : 'ring';
}

/** The four mouths of the square, in the order the traffic meets them. */
export const SQUARE_ARMS = [
  { dir: 'E', t: 0 },
  { dir: 'N', t: Math.PI / 2 },
  { dir: 'W', t: Math.PI },
  { dir: 'S', t: (Math.PI * 3) / 2 },
];

/** Zebra crossings over the ring (angles), away from the mouths. */
export const SQUARE_ZEBRAS = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];

/** Parts of an axis-aligned segment outside the ellipse grown by `grow`. */
export function clipOutsideSquare(x0, z0, x1, z1, grow = 0) {
  const A = SQUARE.a + grow;
  const B = SQUARE.b + grow;
  const horiz = z0 === z1;
  const k = horiz ? (z0 - SQUARE.z) / B : (x0 - SQUARE.x) / A;
  if (Math.abs(k) >= 1) return [[x0, z0, x1, z1]];
  const h = Math.sqrt(1 - k * k) * (horiz ? A : B);
  const c = horiz ? SQUARE.x : SQUARE.z;
  const a = horiz ? Math.min(x0, x1) : Math.min(z0, z1);
  const b = horiz ? Math.max(x0, x1) : Math.max(z0, z1);
  const out = [];
  if (c - h > a) out.push([a, Math.min(b, c - h)]);
  if (c + h < b) out.push([Math.max(a, c + h), b]);
  return out.filter(([p, q]) => q - p > 0.05).map(([p, q]) => (horiz ? [p, z0, q, z0] : [x0, p, x0, q]));
}

/**
 * A rectangle with the corner nearest the square bitten off along the ellipse grown by `grow`:
 * { poly: [[x, z], ...], arc: [[x, z], ...], t0, t1 } (arc = the curved part, t0 -> t1).
 */
export function rectMinusSquare(x0, z0, x1, z1, grow = 0, steps = 20) {
  const A = SQUARE.a + grow;
  const B = SQUARE.b + grow;
  const cx = Math.abs(x0 - SQUARE.x) < Math.abs(x1 - SQUARE.x) ? x0 : x1; // the bitten corner
  const cz = Math.abs(z0 - SQUARE.z) < Math.abs(z1 - SQUARE.z) ? z0 : z1;
  const ox = cx === x0 ? x1 : x0;
  const oz = cz === z0 ? z1 : z0;
  const sx = Math.sign(cx - SQUARE.x);
  const sz = Math.sign(cz - SQUARE.z);
  const onV = [cx, SQUARE.z + sz * B * Math.sqrt(Math.max(0, 1 - ((cx - SQUARE.x) / A) ** 2))];
  const onH = [SQUARE.x + sx * A * Math.sqrt(Math.max(0, 1 - ((cz - SQUARE.z) / B) ** 2)), cz];
  const t0 = sqAngle(onH[0], onH[1], -grow);
  let t1 = sqAngle(onV[0], onV[1], -grow);
  while (t1 - t0 > Math.PI) t1 -= Math.PI * 2;
  while (t0 - t1 > Math.PI) t1 += Math.PI * 2;
  const arc = [];
  for (let i = 0; i <= steps; i++) arc.push(sqPoint(t0 + ((t1 - t0) * i) / steps, -grow));
  return { poly: [[ox, cz], ...arc, [cx, oz], [ox, oz]], arc, t0, t1 };
}

/** Where the line from the centre through sqPoint(t) meets the ellipse at `inset`. */
export function sqRay(t, inset = 0) {
  const dx = SQUARE.a * Math.cos(t);
  const dz = -SQUARE.b * Math.sin(t);
  const k = 1 / Math.hypot(dx / (SQUARE.a - inset), dz / (SQUARE.b - inset));
  return [SQUARE.x + dx * k, SQUARE.z + dz * k];
}
