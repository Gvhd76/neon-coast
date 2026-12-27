import test from 'node:test';
import assert from 'node:assert/strict';
import { Player } from '../src/entities/Player.js';
import { Actor } from '../src/missions/Actor.js';
import { ENTRY } from '../src/entities/CarEntry.js';

const car = (more = {}) => {
  const doorL = { open: 0, target: 0, held: null };
  const doorR = { open: 0, target: 0, held: null };
  return { x: 0, z: 0, h: 0, rh: 0, halfWidth: 0.85, halfLength: 2.2, bike: false, driver: null, beside: null, info: { doorFoot: [1.3, -0.2], seat: [0.37, 0.4, 0] }, doorL, doorR, doorOn: (s) => (s < 0 ? doorR : doorL), ...more };
};
const at = (x, z) => Object.assign(Object.create(Player.prototype), { ch: { x, z, animState: {} } });

test('which side of a car they stand on', () => {
  const v = car();
  assert.equal(at(1.6, 0).ownSide(v), 1);
  assert.equal(at(-1.6, 0).ownSide(v), -1);
  assert.equal(at(-0.2, 3.4).ownSide(v), 0); // in front of it
  assert.equal(at(-1.6, 0).ownSide(car({ h: Math.PI })), 1); // the car the other way round
});

test('the place to stand is beside the door of either side', () => {
  const v = car();
  const p = at(0, 0);
  p.side = 1;
  assert.deepEqual(p.sidePoint(v), [1.3, -0.2]);
  p.side = -1;
  assert.deepEqual(p.sidePoint(v), [-1.3, -0.2]);
});

test('letting go of the doors lets both fall shut', () => {
  const v = car();
  Object.assign(v.doorL, { held: 0.5, target: 1 });
  Object.assign(v.doorR, { held: 0.5, target: 1 });
  at(0, 0).letDoors(v);
  assert.deepEqual([v.doorL.held, v.doorL.target, v.doorR.held, v.doorR.target], [null, 0, null, 0]);
});

test('by the passenger\'s door they sit over there first, and at the wheel in the end', () => {
  const v = car();
  const p = at(0, 0);
  const seen = [];
  Object.assign(p, { vehicle: v, state: 'enter', ch: { animState: {}, syncSeat: (_, x) => seen.push(x) }, seatPose() {} });
  p.slideOver(v, 1);
  assert.ok(p.ch.animState.passenger);
  p.seatSync(); // (again after the cars have moved)
  p.slideOver(v, 0);
  assert.equal(p.ch.animState.passenger, false);
  p.over = 1;
  p.state = 'drive';
  p.seatSync();
  assert.deepEqual(seen, [-0.37, -0.37, 0.37, 0.37]);
});

test('a passenger called out of the car while the door is still opening just steps back', () => {
  let up = 0;
  const a = Object.assign(Object.create(Actor.prototype), { act: 'open', v: car(), standUp: () => up++ });
  a.alight(() => {});
  assert.equal(up, 1);
  a.act = 'sit';
  a.alight(() => {});
  assert.equal(a.act, 'unlatch');
  assert.ok(a.riding);
});

test('the times of the way in and out are short enough to play with', () => {
  assert.ok(ENTRY.open + ENTRY.in + ENTRY.shut + ENTRY.slide < 3);
  assert.ok(ENTRY.slide + ENTRY.unlatch + ENTRY.out < 2.2);
});
