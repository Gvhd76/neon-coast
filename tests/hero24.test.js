// The hero of v2.4: feelings, what he looks at, his own clothes, breath, the fight and his weight in a car.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOODS, MOVES } from '../src/entities/HeroFace.js';
import { HeroMood } from '../src/entities/HeroMood.js';
import { WardrobeSystem, CLOTHES } from '../src/systems/WardrobeSystem.js';
import { STRIKES } from '../src/entities/Motion.js';
import { MELEE, SWAY } from '../src/config/tuning.js';
import { PhysicsWorld } from '../src/physics/PhysicsWorld.js';
import { makeOBB } from '../src/physics/Collision.js';
import { CharacterAnimator } from '../src/entities/CharacterAnimator.js';

const bus = () => {
  const L = {};
  return { on: (n, f) => (L[n] ||= []).push(f), emit: (n, e) => (L[n] || []).forEach((f) => f(e)) };
};

test('eight states of the face, each made of moves the face has', () => {
  for (const n of ['neutral', 'smile', 'anger', 'pain', 'fear', 'surprise', 'fatigue', 'focus']) {
    assert.ok(MOODS[n], n);
    for (const m of Object.keys(MOODS[n])) assert.ok(m === 'lid' || MOVES.includes(m), `${n}: ${m}`);
  }
});

test('what happens to him shows on his face, the stronger feeling first, and passes', () => {
  const g = { bus: bus(), peds: { list: [] } };
  const s = { mode: 'locomotion' };
  g.player = { x: 0, z: 0, health: 100, alive: true, state: 'car', driving: null, ride: null, ch: { animState: s, weaponId: 'fist' } };
  const m = new HeroMood(g);
  m.update(0.01);
  assert.equal(s.mood, null);
  g.bus.emit('explosion', { x: 5, z: 5 });
  g.bus.emit('mission-pass', {});
  m.update(0.01);
  assert.equal(s.mood, 'surprise');
  assert.deepEqual([s.lookAt.x, s.lookAt.z], [5, 5]);
  m.update(0.7);
  m.update(0.01);
  assert.equal(s.mood, 'fear');
  for (let i = 0; i < 40; i++) m.update(0.1);
  assert.equal(s.mood, null);
  assert.equal(s.lookAt, null);
  g.player.health = 5;
  m.update(0.01);
  assert.equal(s.mood, 'pain');
});

test('a save in the first clothes gets the new ones once; clothes somebody chose stay', () => {
  const W = () => {
    const w = new WardrobeSystem({});
    w.apply = () => {};
    return w;
  };
  const fresh = W();
  assert.equal(fresh.worn.top, 'tankBlack');
  assert.ok(CLOTHES.some((c) => c.id === 'tankBlack'));
  const first = { ...fresh.worn, top: 'bare', bottom: 'jeans', shoes: 'boots' };
  const owned = ['bare', 'jeans', 'boots'];
  const old = W();
  old.load({ wardrobe: { owned, worn: first } });
  assert.equal(old.worn.top, 'tankBlack');
  const again = W();
  again.load({ wardrobe: { owned, worn: first, v: 2 } });
  assert.equal(again.worn.top, 'bare');
  assert.equal(again.serialize().wardrobe.v, 2);
  const none = W();
  none.load({});
  assert.equal(none.worn.top, 'tankBlack');
});

test('uppercut, guard and slip have sound numbers', () => {
  const m = MELEE.moves.upper;
  assert.ok(MELEE.finish.hook.includes('upper') && STRIKES.upper && m.hit < m.next && m.next <= m.dur);
  assert.ok(MELEE.block.share > 0 && MELEE.block.share < 1);
  const [a, b] = MELEE.dodge.safe;
  assert.ok(a > 0 && a < b && b < MELEE.dodge.dur);
});

test('in the seat he goes forward with the brake, back with the throttle, and comes to rest', () => {
  const swing = CharacterAnimator.prototype.swing;
  const o = { sway: { x: 0, vx: 0, z: 0, vz: 0, gas: 0, brake: 0, clutch: 0 } };
  const v = { driver: 'player', aLong: -8, aLat: 0, throttle: 0, brake: 1, shiftT: 0 };
  const run = (n) => {
    for (let i = 0; i < n; i++) swing.call(o, v, 1 / 60);
  };
  run(120);
  assert.ok(o.sway.x > 6 && o.sway.x <= SWAY.max && o.sway.brake > 0.95);
  Object.assign(v, { aLong: 5, brake: 0, throttle: 1 });
  run(120);
  assert.ok(o.sway.x < -3 && o.sway.gas > 0.95);
  Object.assign(v, { aLong: 0, aLat: 9, throttle: 0 });
  run(120);
  assert.ok(o.sway.z > 6);
  v.aLong = 1e6;
  run(400);
  assert.ok(Math.abs(o.sway.x) < SWAY.max * 1.6 && Number.isFinite(o.sway.x));
  for (let i = 0; i < 400; i++) swing.call(o, null, 1 / 60);
  assert.ok(Math.abs(o.sway.x) < 0.01 && Math.abs(o.sway.z) < 0.01);
});

test('feet find the steps one can walk up, not walls, and do not reach down beyond an edge', () => {
  const w = new PhysicsWorld();
  w.addStatic(makeOBB(1, 0, 0.3, 2, 0, 0, 0.3));
  w.addStatic(makeOBB(2, 0, 0.3, 2, 0, 0, 3));
  assert.equal(w.footing(0, 0, 0, 0), 0);
  assert.equal(w.footing(1, 0, 0, 0), 0.3);
  assert.equal(w.footing(2, 0, 0, 0), 0);
  assert.ok(w.footing(5, 0, 4, 0) > 3.5);
});
