import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOBB, makeCircle, obbVsObb, circleVsObb, segmentVsObb, pointInOBB } from '../src/physics/Collision.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';

test('OBB local axes follow the three.js rotation.y convention', () => {
  const o = makeOBB(0, 0, 1, 3, Math.PI / 2); // long axis (local z) now points to +x
  assert.ok(pointInOBB(o, 2.9, 0));
  assert.ok(!pointInOBB(o, 0, 2.9));
});

test('SAT separates overlapping boxes along the axis of least penetration', () => {
  const a = makeOBB(0, 0, 1, 1);
  const b = makeOBB(1.5, 0, 1, 1);
  const out = {};
  assert.ok(obbVsObb(a, b, out));
  assert.ok(Math.abs(out.depth - 0.5) < 1e-9);
  assert.ok(out.nx < -0.99, 'A is pushed away from B (towards -x)');
  assert.ok(!obbVsObb(a, makeOBB(2.1, 0, 1, 1), out));
});

test('rotated boxes: corner contact is detected', () => {
  const a = makeOBB(0, 0, 1, 1, Math.PI / 4);
  const out = {};
  assert.ok(obbVsObb(a, makeOBB(2.3, 0, 1, 1), out));
  assert.ok(!obbVsObb(a, makeOBB(2.5, 0, 1, 1), out));
});

test('circle vs OBB pushes outward, including from inside', () => {
  const b = makeOBB(0, 0, 2, 1);
  const out = {};
  assert.ok(circleVsObb(0, 1.2, 0.5, b, out));
  assert.ok(out.nz > 0.99 && Math.abs(out.depth - 0.3) < 1e-9);
  assert.ok(circleVsObb(0.1, 0.2, 0.3, b, out));
  assert.ok(out.nz > 0.99);
});

test('segment cast hits the near face', () => {
  const b = makeOBB(5, 0, 1, 1);
  const t = segmentVsObb(0, 0, 10, 0, b);
  assert.ok(Math.abs(t - 0.4) < 1e-9);
  assert.equal(segmentVsObb(0, 3, 10, 0, b), Infinity);
});

function fakeVehicle(x, z, vx, vz) {
  const v = { x, z, y: 0, h: 0, vx, vz, w: 0, mass: 1200, inertia: 1200 * (2 * 2 + 4.5 * 4.5) / 12, height: 1.4, halfLength: 2.25, speed: Math.hypot(vx, vz), active: true };
  v.box = makeOBB(x, z, 1, 2.25, 0, 0, 1.4);
  v.syncBox = () => {
    v.box.x = v.x;
    v.box.z = v.z;
    const ex = 1, ez = 2.25;
    Object.assign(v.box, { minX: v.x - ex, maxX: v.x + ex, minZ: v.z - ez, maxZ: v.z + ez });
  };
  return v;
}

test('vehicle bounces off a wall and loses speed', () => {
  const world = new PhysicsWorld();
  world.addStatic(makeOBB(30, 3, 1, 10, 0, 0, 20));
  const v = fakeVehicle(28.2, 0, 0, 0);
  v.vx = 15;
  v.h = Math.PI / 2;
  v.box = makeOBB(v.x, v.z, 1, 2.25, Math.PI / 2, 0, 1.4);
  v.syncBox = () => {
    const nb = makeOBB(v.x, v.z, 1, 2.25, v.h, 0, 1.4);
    Object.assign(v.box, nb);
  };
  let impact = 0;
  world.onVehicleImpact = (_v, _o, s) => (impact = s);
  world.resolveVehicleStatic(v);
  assert.ok(v.vx < 0, 'velocity reflected');
  assert.ok(Math.abs(v.vx) < 15 * 0.5, 'restitution < 0.5');
  assert.ok(v.x < 28.2, 'pushed out');
  assert.ok(impact > 10);
});

test('two cars exchange momentum on impact', () => {
  const world = new PhysicsWorld();
  const a = fakeVehicle(0, 0, 0, 10);
  const b = fakeVehicle(0, 4.2, 0, 0);
  world.vehicles.push(a, b);
  world.collideVehicles();
  assert.ok(a.vz < 10 && b.vz > 0, 'momentum transferred');
  const p0 = 1200 * 10;
  const p1 = a.mass * a.vz + b.mass * b.vz;
  assert.ok(Math.abs(p0 - p1) < 1e-6, 'momentum conserved');
});

test('character steps onto a bench but is blocked by a wall, and falls with gravity', () => {
  const world = new PhysicsWorld();
  world.addStatic(makeOBB(10, 0, 1, 1, 0, 0, 6)); // wall-like
  world.addStatic(makeCircle(0, 5, 0.6, 0, 0.45)); // low obstacle
  const ch = { x: 8.5, y: 0.15, z: 0, vx: 3, vz: 0, vy: 0, radius: 0.35, height: 1.8, grounded: true };
  for (let i = 0; i < 30; i++) world.moveCharacter(ch, 1 / 60);
  assert.ok(ch.x < 9 - 0.34, 'wall stops the character');
  const ch2 = { x: 0, y: 0.15, z: 4.9, vx: 0, vz: 0, vy: 0, radius: 0.35, height: 1.8, grounded: true };
  world.moveCharacter(ch2, 1 / 60);
  assert.ok(Math.abs(ch2.y - 0.45) < 1e-6, 'stepped up onto the low obstacle');
  const ch3 = { x: 50, y: 5, z: 50, vx: 0, vz: 0, vy: 0, radius: 0.35, height: 1.8, grounded: false };
  for (let i = 0; i < 120; i++) world.moveCharacter(ch3, 1 / 60);
  assert.ok(ch3.grounded && ch3.y < 0.2);
});

test('a car cannot press someone into a wall', () => {
  const world = new PhysicsWorld();
  world.addStatic(makeOBB(0, 3, 6, 2, 0, 0, 20)); // wall from z = 1 on
  const v = { active: true, x: 0, z: -1.2, y: 0, height: 1.4, vx: 0, vz: 6, w: 0, box: makeOBB(0, -1.2, 0.9, 2.2, 0) };
  world.vehicles.push(v);
  const ch = { x: 0, z: 0.68, y: 0, height: 1.8, radius: 0.32, vx: 0, vz: 0, vy: 0, grounded: true };
  for (let i = 0; i < 120; i++) {
    world.moveCharacter(ch, 1 / 60);
    world.collideCharacterVehicles(ch);
    assert.ok(ch.z < 1.01, `in the wall at z ${ch.z}`);
  }
});
