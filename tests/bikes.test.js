import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Motorcycle } from '../src/vehicles/Motorcycle.js';
import { VEHICLES, BIKES, TRAFFIC_POOL } from '../src/vehicles/VehicleCatalog.js';
import { BIKE_DEFS, bikeInfo } from '../src/vehicles/BikeModels.js';
import { FOR_SALE } from '../src/systems/DealerSystem.js';
import { rideFeet } from '../src/entities/RidePose.js';

// A bare motorcycle (no meshes) with a rider.
function bike(model) {
  const spec = VEHICLES[model];
  const n = spec.engine.gears;
  const v = Object.create(Motorcycle.prototype);
  Object.assign(v, {
    bike: true, spec, mass: spec.mass, gear: 1, engR: 0, shiftT: 0, shiftUp: false, wake: 1e9, driver: 'player',
    throttle: 0, brake: 0, handbrake: false, vx: 0, vz: 0, w: 0, h: 0, x: 0, z: 0, speed: 0, forward: 0, fuel: 1,
    wrecked: false, surface: 'asphalt', steer: 0, steerCur: 0, spinTimer: 0, assist: true, drift: 0,
    gas: 0, brk: 0, spin: 0, lock: 0, beta: 0, course: 0, turn: 0, aLong: 0, aLat: 0, sys: { wetness: 0 },
    wheelie: 0, wheelieV: 0, wheelieT: 0, fallen: false, holding: false, pitchV: 0,
    gearTops: Array.from({ length: n }, (_, i) => spec.maxSpeed * Math.pow((i + 1) / n, 0.75)),
  });
  v.syncBox = () => {};
  return v;
}
const DT = 1 / 60;
const run = (v, s, set) => {
  for (let i = 0; i < s / DT; i++) {
    Object.assign(v, set);
    v.update(DT);
  }
  return v;
};

test('four motorcycles, all in the traffic and for sale, each with its own numbers', () => {
  assert.equal(BIKES.length, 4);
  for (const id of BIKES) {
    assert.ok(BIKE_DEFS[id] && FOR_SALE.includes(id) && TRAFFIC_POOL.some(([m]) => m === id), id);
  }
  for (const k of ['mass', 'accel', 'maxSpeed', 'turnRate', 'wheelie']) {
    assert.equal(new Set(BIKES.map((id) => VEHICLES[id][k])).size, 4, `${k} differs`);
  }
});

test('gas and the handbrake button lift the front wheel, letting go brings it down', () => {
  for (const id of BIKES) {
    const v = run(bike(id), 2, { throttle: 1 });
    run(v, 1.4, { throttle: 1, handbrake: true });
    const max = VEHICLES[id].wheelie;
    assert.ok(v.wheelie > max * 0.7 && v.wheelie < max * 1.25, `${id} ${v.wheelie}`);
    run(v, 1.6, { throttle: 0.4, handbrake: false });
    assert.equal(v.wheelie, 0, id);
  }
});

test('without gas the same button only brakes', () => {
  const v = run(bike('peyk'), 3, { throttle: 1 });
  const s = v.speed;
  run(v, 0.8, { throttle: 0, handbrake: true });
  assert.ok(v.wheelie === 0 && v.speed < s - 1.5, `${s} -> ${v.speed}`);
});

test('a bike left without its rider at speed falls, slides to a stop and rests', () => {
  const v = run(bike('tondbad'), 2.5, { throttle: 1 });
  v.driver = null;
  v.wake = 0;
  run(v, 6, { throttle: 0, handbrake: false });
  assert.ok(v.fallen && v.speed === 0 && v.sleeping);
});

test('the feet rest on the pegs when riding and one is on the ground when stopped', () => {
  const l = new THREE.Vector3();
  const r = new THREE.Vector3();
  for (const id of BIKES) {
    const info = bikeInfo(id);
    rideFeet(info, 1, 1, 0, l, r);
    assert.ok(Math.abs(l.x - info.ride.peg[0]) < 1e-6 && Math.abs(r.x + info.ride.peg[0]) < 1e-6);
    assert.ok(Math.abs(l.y - r.y) < 1e-6 && l.y > info.ride.peg[1]);
    rideFeet(info, 1, 1, 1, l, r);
    assert.ok(l.y < 0.1 && r.y > info.ride.peg[1], id);
  }
});
