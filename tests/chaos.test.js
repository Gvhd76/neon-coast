import test from 'node:test';
import assert from 'node:assert/strict';
import { ChaosSystem } from '../src/ai/ChaosSystem.js';
import { CHAOS } from '../src/config/tuning.js';
import { VEHICLES, BIKES } from '../src/vehicles/VehicleCatalog.js';

const car = (x, z, h) => ({ x, z, h, speed: 0, halfWidth: 0.9, halfLength: 2.2 });
const inside = (v, x, z, m) => {
  const c = Math.cos(v.h);
  const s = Math.sin(v.h);
  const px = (x - v.x) * c - (z - v.z) * s;
  const pz = (x - v.x) * s + (z - v.z) * c;
  return Math.abs(px) < v.halfWidth + m && Math.abs(pz) < v.halfLength + m;
};
const on = (cars) => ({ game: { vehicles: { near: () => cars } } });
const round = (cars, ch, x, z) => ChaosSystem.prototype.roundCars.call(on(cars), ch, x, z);

test('nothing in the way: straight to the goal', () => {
  assert.deepEqual(round([car(10, 10, 0)], { x: 0, z: 0 }, 0, 8), { x: 0, z: 8 });
});

test('people walk round a parked car, whichever way it stands', () => {
  for (const h of [0, 0.4, 1.2, 2, Math.PI, -0.9]) {
    for (const off of [-0.8, -0.3, 0, 0.3, 0.8]) {
      const v = car(0, 0, h);
      const ch = { x: off, z: -6 };
      const goal = { x: 0.2, z: 6 };
      let k = 0;
      while (Math.hypot(goal.x - ch.x, goal.z - ch.z) > 0.3 && k++ < 600) {
        const w = round([v], ch, goal.x, goal.z);
        const d = Math.hypot(w.x - ch.x, w.z - ch.z) || 1;
        ch.x += ((w.x - ch.x) / d) * Math.min(0.08, d);
        ch.z += ((w.z - ch.z) / d) * Math.min(0.08, d);
        assert.ok(!inside(v, ch.x, ch.z, 0.1), `walked into the car (heading ${h}, from ${off})`);
      }
      assert.ok(k < 600, `never arrived (heading ${h}, from ${off})`);
    }
  }
});

test('intensity: busier levels come more often, never more than two events', () => {
  const { low, medium, high } = CHAOS.levels;
  assert.ok(low.gap[0] > medium.gap[1] && medium.gap[0] > high.gap[1]);
  for (const l of [low, medium, high]) assert.ok(l.max <= 2 && l.gap[0] < l.gap[1]);
});

test('helping the crooks pays more than helping the police', () => {
  for (const r of Object.values(CHAOS.rewards)) assert.ok(r.crook > r.cop && r.cop > 0);
});

test('getaway cars exist and the police motorcycle is not for sale', () => {
  for (const m of CHAOS.crookCars) assert.ok(VEHICLES[m] && !VEHICLES[m].police && !VEHICLES[m].bike, m);
  assert.ok(VEHICLES.gasht.bike && VEHICLES.gasht.police && !BIKES.includes('gasht'));
});
