import * as THREE from 'three';
import { B } from '../entities/HeroRig.js';

/**
 * What bullets can hit of a person: capsules fixed to the bones, each belonging to a part of the
 * body (head, chest, belly, arm, leg). They follow every pose, crouching, lying and sitting ones
 * too; bullets never look at the mesh.
 *
 * [zone, bone, end a, end b, radius, side], the ends in the rest pose of the body (metres, feet at
 * 0, facing +z, their left at +x). Measured on the models (radii reach the clothes, not the hair).
 */
const pair = (zone, bone, [ax, ay, az], [bx, by, bz], r) => [
  [zone, B[`${bone}L`], [ax, ay, az], [bx, by, bz], r, 1],
  [zone, B[`${bone}R`], [-ax, ay, az], [-bx, by, bz], r, -1],
];
const PEOPLE = [
  ['head', B.head, [0, 1.635, 0.008], [0, 1.69, 0.008], 0.122, 0],
  ['chest', B.neck, [0, 1.48, 0], [0, 1.53, 0], 0.075, 0],
  ['chest', B.chest, [-0.095, 1.355, 0], [0.095, 1.355, 0], 0.115, 0],
  ['chest', B.chest, [-0.078, 1.235, 0], [0.078, 1.235, 0], 0.11, 0],
  ['belly', B.spine2, [-0.064, 1.095, 0], [0.064, 1.095, 0], 0.107, 0],
  ['belly', B.hips, [-0.055, 0.95, 0], [0.055, 0.95, 0], 0.107, 0],
  ...pair('arm', 'upperArm', [0.232, 1.405, 0], [0.24, 1.14, 0], 0.062),
  ...pair('arm', 'lowerArm', [0.24, 1.14, 0], [0.241, 0.885, 0], 0.05),
  ...pair('arm', 'hand', [0.241, 0.86, 0.006], [0.232, 0.78, 0.01], 0.043),
  ...pair('leg', 'upperLeg', [0.1, 0.87, 0], [0.1, 0.5, 0], 0.086),
  ...pair('leg', 'lowerLeg', [0.1, 0.5, 0], [0.1, 0.12, 0], 0.065),
  ...pair('leg', 'foot', [0.097, 0.052, -0.04], [0.097, 0.052, 0.12], 0.055),
];
const HERO = [
  ['head', B.head, [0, 1.64, 0.05], [0, 1.69, 0.045], 0.11, 0],
  ['chest', B.neck, [0, 1.49, 0.015], [0, 1.545, 0.03], 0.072, 0],
  ['chest', B.chest, [-0.1, 1.36, 0.022], [0.1, 1.36, 0.022], 0.118, 0],
  ['chest', B.chest, [-0.072, 1.24, 0.03], [0.072, 1.24, 0.03], 0.118, 0],
  ['belly', B.spine2, [-0.05, 1.105, 0.03], [0.05, 1.105, 0.03], 0.102, 0],
  ['belly', B.hips, [-0.055, 0.97, 0.02], [0.055, 0.97, 0.02], 0.108, 0],
  ...pair('arm', 'upperArm', [0.225, 1.385, 0.018], [0.231, 1.125, 0.019], 0.06),
  ...pair('arm', 'lowerArm', [0.231, 1.125, 0.019], [0.231, 0.87, 0.019], 0.05),
  ...pair('arm', 'hand', [0.23, 0.85, 0.018], [0.218, 0.735, 0.018], 0.04),
  ...pair('leg', 'upperLeg', [0.098, 0.87, 0.026], [0.095, 0.528, 0.024], 0.086),
  ...pair('leg', 'lowerLeg', [0.097, 0.528, 0.012], [0.1, 0.12, 0], 0.068),
  ...pair('leg', 'foot', [0.102, 0.05, 0], [0.102, 0.05, 0.16], 0.05),
];

const M = new THREE.Matrix4();
const P = new THREE.Vector3();
const sets = new WeakMap(); // skeleton -> its capsules

/** The capsules of a character: { zone, side, bone, r, a, b (bone space), wa, wb, wr (world) }. */
export function hitboxes(ch) {
  const { skeleton } = ch.mesh;
  let set = sets.get(skeleton);
  const build = ch.look?.build || 1;
  // (The same skeleton serves one passer-by after another.)
  const real = ch.mesh.userData.real || null;
  if (!set || set.build !== build || set.real !== real) {
    const more = build - 1;
    const wide = 1 + more * (more > 0 ? 0.6 : 0.2);
    const hero = !!ch.mesh.userData.hero || !!real;
    set = (hero ? HERO : PEOPLE).map(([zone, bone, a, b, r, side]) => {
      const inv = skeleton.boneInverses[bone];
      const k = hero ? 1 : wide;
      return { zone, side, bone, r: r * k, a: P.fromArray(a).applyMatrix4(inv).toArray(), b: P.fromArray(b).applyMatrix4(inv).toArray(), wa: new Float64Array(3), wb: new Float64Array(3), wr: r };
    });
    set.at = -1;
    set.build = build;
    set.real = real;
    sets.set(skeleton, set);
  }
  return set;
}

/** Brings the capsules to where the bones are now (once for each `stamp`). */
export function placeHitboxes(ch, stamp = NaN) {
  const set = hitboxes(ch);
  if (set.at === stamp) return set;
  set.at = stamp;
  ch.group.updateWorldMatrix(true, true);
  const { bones } = ch.mesh.skeleton;
  for (const c of set) {
    const m = M.copy(bones[c.bone].matrixWorld);
    P.fromArray(c.a).applyMatrix4(m).toArray(c.wa);
    P.fromArray(c.b).applyMatrix4(m).toArray(c.wb);
    c.wr = c.r * m.getMaxScaleOnAxis();
  }
  return set;
}

/** The middle of a part of the body now, in the world. */
export function zoneCentre(ch, zone, side = 0, out = {}, stamp = NaN) {
  let n = 0;
  out.x = out.y = out.z = 0;
  for (const c of placeHitboxes(ch, stamp)) {
    // (The chest is aimed at below the neck.)
    if (c.zone !== zone || side * c.side < 0 || c.bone === B.neck) continue;
    out.x += (c.wa[0] + c.wb[0]) / 2;
    out.y += (c.wa[1] + c.wb[1]) / 2;
    out.z += (c.wa[2] + c.wb[2]) / 2;
    n++;
  }
  out.x /= n;
  out.y /= n;
  out.z /= n;
  return out;
}

/** Where a ray (unit direction) enters a capsule: metres, or Infinity. */
export function rayCapsule(ox, oy, oz, dx, dy, dz, a, b, r) {
  const bax = b[0] - a[0];
  const bay = b[1] - a[1];
  const baz = b[2] - a[2];
  const oax = ox - a[0];
  const oay = oy - a[1];
  const oaz = oz - a[2];
  const baba = bax * bax + bay * bay + baz * baz;
  const bard = bax * dx + bay * dy + baz * dz;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = dx * oax + dy * oay + dz * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const A = baba - bard * bard;
  let y = -1;
  if (A > 1e-9) {
    const h = (baba * rdoa - baoa * bard) ** 2 - A * (baba * oaoa - baoa * baoa - r * r * baba);
    if (h < 0) return Infinity;
    const t = (-(baba * rdoa - baoa * bard) - Math.sqrt(h)) / A;
    y = baoa + t * bard;
    if (y > 0 && y < baba) return t >= 0 ? t : inside(oaoa, baoa, baba, r);
  } else y = bard > 0 ? -1 : baba + 1;
  // One of the round ends.
  const ex = y <= 0 ? oax : ox - b[0];
  const ey = y <= 0 ? oay : oy - b[1];
  const ez = y <= 0 ? oaz : oz - b[2];
  const e = ex * dx + ey * dy + ez * dz;
  const h = e * e - (ex * ex + ey * ey + ez * ez - r * r);
  if (h < 0) return Infinity;
  const t = -e - Math.sqrt(h);
  return t >= 0 ? t : inside(oaoa, baoa, baba, r);
}

/** 0 when the ray starts within the capsule, Infinity when the capsule lies behind it. */
function inside(oaoa, baoa, baba, r) {
  const k = Math.min(1, Math.max(0, baba > 0 ? baoa / baba : 0));
  return oaoa - 2 * k * baoa + k * k * baba <= r * r ? 0 : Infinity;
}

const HIT = { t: 0, zone: 'chest', side: 0 };
const THROUGH = 0.75; // metres behind an arm in which a bullet still finds the body

/**
 * The first part of the body on the way of a bullet, no further than `far` metres: { t, zone, side }
 * or null. An arm held in front of the head or the body does not stop a bullet: it goes on into
 * what is behind.
 */
export function rayBody(ch, ox, oy, oz, dx, dy, dz, far, stamp) {
  let t = far;
  let hit = null;
  let armT = far;
  let arm = null;
  for (const c of placeHitboxes(ch, stamp)) {
    const k = rayCapsule(ox, oy, oz, dx, dy, dz, c.wa, c.wb, c.wr);
    if (c.zone === 'arm') {
      if (k < armT) (armT = k), (arm = c);
    } else if (k < t) (t = k), (hit = c);
  }
  if (arm && !(hit && hit.zone !== 'leg' && t < armT + THROUGH) && armT < t) (t = armT), (hit = arm);
  if (!hit) return null;
  HIT.t = t;
  HIT.zone = hit.zone;
  HIT.side = hit.side;
  return HIT;
}
