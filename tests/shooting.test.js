import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GUNS, ZONES, HEAD, WOUND, SPREAD, NPC_FIRE, HEALTH, falloff, speedSpread } from '../src/config/weapons.js';
import { hitboxes, placeHitboxes, rayBody, rayCapsule, zoneCentre } from '../src/combat/Hitboxes.js';
import { segmentVsSolid, makeOBB, makeCircle } from '../src/physics/Collision.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { makeFall, poseFall } from '../src/entities/Falls.js';
import { JOINT } from '../src/entities/CharacterModel.js';
import { B, PARENT } from '../src/entities/HeroRig.js';

/** Somebody made of bones only, at (x, z), facing +z. */
function person(x = 0, z = 0) {
  const bones = JOINT.map(() => new THREE.Bone());
  JOINT.forEach((j, i) => {
    const p = PARENT[i];
    bones[i].position.set(...(p < 0 ? j : j.map((v, k) => v - JOINT[p][k])));
    if (p >= 0) bones[p].add(bones[i]);
  });
  const group = new THREE.Group();
  const mesh = new THREE.Object3D();
  mesh.add(bones[0]);
  group.add(mesh);
  group.updateMatrixWorld(true);
  mesh.skeleton = new THREE.Skeleton(bones);
  group.position.set(x, 0, z);
  return { group, mesh, bones, look: { build: 1 } };
}
const shoot = (ch, x, y) => rayBody(ch, x, y, 5, 0, 0, -1, 20)?.zone ?? null;

test('the numbers of the spec: parts of the body, falloff, health', () => {
  assert.deepEqual(ZONES, { chest: 1, belly: 0.85, leg: 0.6, arm: 0.55 });
  assert.equal(HEALTH.enemy, 100);
  const spec = { pistol: [28, 3.5, 12, 25], revolver: [55, 1.5, 6, 30], smg: [20, 13, 30, 18], rifle: [30, 8, 30, 50], shotgun: [14, 1, 6, 10], sniper: [110, 0.7, 5, 120], ak: [36, 7, 30, 45] };
  for (const [id, [dmg, rate, clip, eff]] of Object.entries(spec)) {
    const G = GUNS[id];
    assert.deepEqual([G.dmg, G.perSecond, G.clip, G.eff], [dmg, rate, clip, eff], id);
    assert.equal(falloff(G, eff), 1);
    assert.ok(Math.abs(falloff(G, eff * 1.5) - 0.75) < 1e-9);
    assert.ok(Math.abs(falloff(G, eff * 2) - 0.5) < 1e-9);
    assert.equal(falloff(G, eff * 5), 0.5);
    // A shot to the player's head hurts, but one never kills.
    for (const k of ['gang', 'cop', 'crook']) assert.ok(Math.min(HEAD.mostToPlayer, G.dmg * NPC_FIRE[k].dmg * HEAD.toPlayer) < 100);
  }
  assert.equal(GUNS.shotgun.pellets, 8);
  assert.ok(HEAD.mostToPlayer < 100 && HEAD.mostToPlayer > 40);
});

test('the cone: wider on the move, narrower crouching and aiming', () => {
  assert.equal(speedSpread(0), 1);
  assert.ok(speedSpread(1.5) > 1.2 && speedSpread(5) > speedSpread(1.5) && speedSpread(9) === speedSpread(6));
  assert.ok(SPREAD.crouch < 1 && WOUND.spread > 1 && WOUND.aim < 1 && WOUND.pace < 1);
  for (const G of Object.values(GUNS)) assert.ok(G.hip > 1);
});

test('capsules: a ray enters at the right distance, from outside, inside, end on and past it', () => {
  const a = [0, 0, 0];
  const b = [0, 1, 0];
  assert.ok(Math.abs(rayCapsule(0, 0.5, 5, 0, 0, -1, a, b, 0.2) - 4.8) < 1e-9);
  assert.ok(Math.abs(rayCapsule(0, 3, 0, 0, -1, 0, a, b, 0.2) - 1.8) < 1e-9);
  assert.equal(rayCapsule(0, 0.5, 0, 0, 0, -1, a, b, 0.2), 0);
  assert.equal(rayCapsule(0, 0.5, 5, 0, 0, 1, a, b, 0.2), Infinity);
  assert.equal(rayCapsule(0.21, 0.5, 5, 0, 0, -1, a, b, 0.2), Infinity);
  assert.equal(rayCapsule(0, 1.21, 5, 0, 0, -1, a, b, 0.2), Infinity);
  assert.ok(rayCapsule(0, 1.19, 5, 0, 0, -1, a, b, 0.2) < 5);
});

test('each part of the body is where it should be, and moves with its bone', () => {
  const ch = person();
  assert.equal(shoot(ch, 0, 1.68), 'head');
  assert.equal(shoot(ch, 0, 1.33), 'chest');
  assert.equal(shoot(ch, 0, 1.05), 'belly');
  assert.equal(shoot(ch, 0.24, 1.2), 'arm');
  assert.equal(shoot(ch, -0.1, 0.4), 'leg');
  assert.equal(shoot(ch, 0, 1.9), null);
  assert.equal(shoot(ch, 0, 0.4), null, 'between the legs');
  assert.equal(rayBody(ch, 0.24, 1.2, 5, 0, 0, -1, 20).side, 1);
  assert.equal(rayBody(ch, 0, 1.33, 5, 0, 0, -1, 4), null, 'out of reach');
  // Bent forward at the waist, the head is no longer where it was.
  ch.bones[B.spine].rotation.x = 1.4;
  assert.equal(shoot(ch, 0, 1.68), null);
  const h = zoneCentre(ch, 'head');
  assert.ok(h.y < 1.3 && h.z > 0.4);
  assert.equal(shoot(ch, h.x, h.y), 'head');
  // Lifted, the arm leaves its place at the side.
  ch.bones[B.spine].rotation.x = 0;
  ch.bones[B.upperArmL].rotation.z = Math.PI / 2;
  assert.equal(shoot(ch, 0.24, 1), null);
  assert.equal(shoot(ch, 0.6, 1.42), 'arm');
});

test('an arm in front of the head or chest does not stop the bullet', () => {
  const ch = person();
  ch.bones[B.upperArmL].rotation.set(-Math.PI / 2, 0, -0.45);
  ch.bones[B.lowerArmL].rotation.y = -0.5;
  const arm = placeHitboxes(ch).filter((c) => c.zone === 'arm' && c.side === 1);
  const front = arm.find((c) => Math.abs(c.wb[0]) < 0.12) || arm[1];
  const [x, y] = front.wb;
  assert.equal(shoot(ch, x, y), 'chest');
  assert.equal(hitboxes(ch).length, 18);
});

test('bullets and covers: the top of a low wall stops what comes down on it, and the air above does not', () => {
  const w = makeOBB(0, 0, 1, 0.25, 0.3, -0.2, 1);
  assert.ok(segmentVsSolid(0, 0.5, 5, 0, 0, -10, w) < 0.5);
  assert.equal(segmentVsSolid(0, 1.2, 5, 0, 0, -10, w), Infinity);
  // Down onto the top: enters the footprint above the wall, then meets it.
  assert.ok(segmentVsSolid(0, 1.6, 1, 0, -1.5, -2, w) < 1);
  // Over it, to the ground beyond.
  assert.equal(segmentVsSolid(0, 2, 1, 0, -1, -4, w), Infinity);
  const post = makeCircle(3, 0, 0.3, 0, 2);
  assert.ok(Math.abs(segmentVsSolid(3, 1, 5, 0, 0, -10, post) - 0.47) < 1e-9);
  assert.ok(segmentVsSolid(3, 5, 0, 0, -10, 0, post) === 0.3);
  assert.equal(segmentVsSolid(3.4, 1, 5, 0, 0, -10, post), Infinity);
  const P = new PhysicsWorld();
  P.addStatic(w);
  assert.ok(P.bulletCast(0, 1.6, 1, 0, 0.1, -1) < 1);
  assert.equal(P.bulletCast(0, 1.3, 4, 0, 1.2, -4), 1);
});

test('falls: they fit where the bullet hit, differ, and end lying down', () => {
  const kinds = {};
  for (const zone of ['head', 'chest', 'belly', 'arm', 'leg']) {
    const seen = (kinds[zone] = new Set());
    const ends = new Set();
    for (let i = 0; i < 60; i++) {
      const F = makeFall(zone, i % 2 ? 1 : -1, 0, i % 3 ? -1 : 1);
      seen.add(F.kind);
      F.t = 0;
      let sum = 0;
      const start = poseFall(F, (b, k, v) => (sum += Math.abs(v)));
      assert.ok(sum < 1e-9 && Math.abs(start.tilt) < 1e-9 && Math.abs(start.hip) < 1e-9, 'starts from standing');
      F.t = 5;
      const pose = [];
      const end = poseFall(F, (b, k, v) => pose.push(v.toFixed(2)));
      assert.ok(Math.abs(Math.abs(end.tilt) - Math.PI / 2) < 1e-6);
      assert.ok(F.dur + F.hold < 1.6);
      ends.add(pose.join());
    }
    assert.ok(seen.size >= 2, `${zone}: ${[...seen]}`);
    assert.ok(ends.size > 55, 'no two alike');
  }
  assert.ok(kinds.belly.has('fold') && kinds.arm.has('spin') && kinds.leg.has('kneel') && kinds.chest.has('back'));
});
