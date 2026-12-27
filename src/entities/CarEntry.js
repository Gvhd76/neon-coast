// Getting in and out of a car, step by step. Everything is laid down in the car's own frame (x to
// the left, z ahead) for the driver's door; the other side is its mirror image. One number runs the
// whole thing, k: 0 standing beside the open door .. 1 in the seat. Getting out plays it backwards.
//
//   0.00 - 0.24  the outer foot steps up to the sill while the body turns to face ahead
//   0.18 - 0.44  the inner foot goes over the sill and on to the floor
//   0.34 - 0.76  the hips go across and down on the seat, the head under the edge of the roof
//   0.66 - 0.92  the outer foot follows
//   0.80 - 1.00  the back comes up against the seat

import * as THREE from 'three';
import { clamp, lerp, wrapAngle } from '../core/math.js';
import { groundHeightAt } from '../world/CityLayout.js';

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const span = (k, a, b) => smooth((k - a) / (b - a));
/** Up from a to b, held to c, gone again by d. */
const hump = (k, a, b, c, d) => span(k, a, b) * (1 - span(k, c, d));

/** Seconds: reaching for the handle and opening, getting in, pulling the door shut; and out again. */
export const ENTRY = {
  open: 0.6,
  in: 1.08,
  shut: 0.44,
  unlatch: 0.36,
  out: 0.98,
  /** Across from the passenger's seat to the wheel, or back. */
  slide: 0.55,
  /** How far the door has come in by the time the driver takes the pull (0 shut .. 1 wide open). */
  ajar: 0.52,
};

/** How far the door has swung, t of the way through opening it (the latch gives first). */
export const doorSwing = (t) => span(t, 0.3, 1);

/**
 * Where the body is at k: x, z in the car's frame, `down` (0 standing .. 1 at the height of the
 * seat) and `turn` (0 as they stood by the door .. 1 facing the way the car does).
 */
export function entryBody(info, side, k, fx, fz, out) {
  const [sx, , sz] = info.seat;
  const edge = side * (info.halfW + 0.19);
  const kx = span(k, 0, 0.34);
  const mx = span(k, 0.4, 0.8);
  out.x = lerp(lerp(fx, edge, kx), side * sx, mx);
  out.z = lerp(lerp(fz, sz - 0.05, span(k, 0, 0.36)), sz, mx);
  out.down = span(k, 0.12, 0.54);
  out.turn = span(k, 0.02, 0.42);
  return out;
}

/** Bends of the body at k (radians): forward at the hips and in the back, sideways into the car. */
export function entryBends(k, out) {
  out.hips = 0.12 * hump(k, 0.14, 0.4, 0.46, 0.74);
  out.back = 0.38 * hump(k, 0.1, 0.34, 0.46, 0.76);
  out.side = 0.7 * hump(k, 0.26, 0.48, 0.54, 0.78);
  return out;
}

const _c = [0, 0, 0];
/** A foot swings from a to b (car frame) over the sill: y is lifted so that it clears `over`. */
function swing(a, b, t, over, out) {
  const s = smooth(t);
  for (let i = 0; i < 3; i++) _c[i] = (a[i] + b[i]) / 2;
  _c[1] = Math.max(_c[1], 2 * over - (a[1] + b[1]) / 2);
  const u = 1 - s;
  for (let i = 0; i < 3; i++) out[i] = u * u * a[i] + 2 * u * s * _c[i] + s * s * b[i];
  return out;
}

const _f = [0, 0, 0];
/**
 * The ankles at k (car frame). from: where the foot stood; seat: where it rests when seated.
 * inner: the leg that goes in first. Returns out = [x, y, z] and out.lift (0..1, off the ground).
 */
export function entryFoot(info, side, k, inner, from, seat, ground, out) {
  const over = info.door[2] + 0.17;
  if (inner) {
    // On to the floor just inside the sill, then on to the pedals as the hips come down.
    _f[0] = side * Math.min(info.halfW - 0.26, info.seat[0] + 0.16);
    _f[1] = seat[1];
    _f[2] = Math.min(seat[2], info.seat[2] + 0.36);
    if (k < 0.44) swing(from, _f, clamp((k - 0.18) / 0.26, 0, 1), over, out);
    else for (let i = 0; i < 3; i++) out[i] = lerp(_f[i], seat[i], span(k, 0.5, 0.84));
    out.lift = Math.sin(Math.PI * clamp((k - 0.18) / 0.26, 0, 1));
    return out;
  }
  // A step up to the sill, and over it at the end.
  _f[0] = side * (info.halfW + 0.2);
  _f[1] = ground;
  _f[2] = info.seat[2] + 0.3;
  if (k < 0.66) swing(from, _f, clamp((k - 0.01) / 0.23, 0, 1), ground + 0.05, out);
  else swing(_f, seat, (k - 0.66) / 0.26, over, out);
  out.lift = k < 0.66 ? 0.4 * Math.sin(Math.PI * clamp((k - 0.01) / 0.23, 0, 1)) : Math.sin(Math.PI * clamp((k - 0.66) / 0.26, 0, 1));
  return out;
}

/** How firmly the hands hold on at k: the outer one the top of the door, the inner one the wheel. */
export function entryHands(k, out) {
  out.door = hump(k, 0, 0.1, 0.5, 0.64);
  out.wheel = span(k, 0.4, 0.58);
  out.pull = span(k, 0.8, 0.96);
  return out;
}

const _at = { x: 0, z: 0, down: 0, turn: 0 };
const _p = new THREE.Vector3();

/**
 * Puts a character at k on the way from (fx, fz) beside the car, facing `facing`, to the seat on
 * `side`, and tells the animator what it needs for the feet and hands. door: may hold on to it.
 */
export function moveToSeat(ch, v, side, k, fx, fz, facing, door) {
  const [sx, sy, sz] = v.info.seat;
  entryBody(v.info, side, k, fx, fz, _at);
  v.localToWorld(_at.x, 0, _at.z, _p);
  ch.x = _p.x;
  ch.z = _p.z;
  const ground = groundHeightAt(ch.x, ch.z);
  ch.y = ch.visY = lerp(ground, v.localToWorld(side * sx, sy, sz, _p).y, _at.down);
  ch.heading = facing + wrapAngle(v.rh - facing) * _at.turn;
  ch.vx = ch.vz = ch.vy = 0;
  const g = ch.group;
  g.position.set(ch.x, ch.y, ch.z);
  g.rotation.set(0, ch.heading, 0);
  const S = ch.animState;
  const E = (S.entry ||= { mat: new THREE.Matrix4(), door: new THREE.Vector3(), wheelL: new THREE.Vector3(), wheel: new THREE.Vector3() });
  E.k = k;
  E.side = side;
  E.info = v.info;
  E.down = _at.down;
  E.ground = ground - v.y;
  // From the car's frame to the character's.
  E.mat.compose(g.position, g.quaternion, g.scale).invert().multiply(v.root.matrixWorld);
  E.holdDoor = door;
  if (door) v.doorEdge(E.door, side);
  E.holdWheel = side > 0 && !!v.wheelGrips(E.wheelL, E.wheel);
  if (E.holdWheel) E.wheel.applyMatrix4(v.root.matrixWorld);
}
