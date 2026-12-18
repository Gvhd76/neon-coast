import test from 'node:test';
import assert from 'node:assert/strict';
import { Vehicle } from '../src/vehicles/Vehicle.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';

// Handling on a bare vehicle (no geometry): the player's car with the driving assist on.
function car(model) {
  const spec = VEHICLES[model];
  const n = spec.engine.gears;
  const v = Object.create(Vehicle.prototype);
  Object.assign(v, {
    spec, mass: spec.mass, gear: 1, engR: 0, shiftT: 0, shiftUp: false, wake: 1e9, driver: 'player',
    throttle: 0, brake: 0, handbrake: false, vx: 0, vz: 0, w: 0, h: 0, x: 0, z: 0, speed: 0, fuel: 1,
    wrecked: false, surface: 'asphalt', steer: 0, steerCur: 0, spinTimer: 0, assist: true, drift: 0,
    gearTops: Array.from({ length: n }, (_, i) => spec.maxSpeed * Math.pow((i + 1) / n, 0.75)),
  });
  v.syncBox = () => {};
  return v;
}
const DT = 1 / 60;
function run(v, seconds, set) {
  const out = [];
  for (let i = 0; i < seconds / DT; i++) {
    set?.(v);
    v.update(DT);
    out.push(v.slip);
  }
  return out;
}
function upTo(v, kmh) {
  while (v.speed < kmh / 3.6) run(v, DT, (c) => { c.throttle = 1; });
}

test('a handbrake flick turns into a drift that holds on the gas', () => {
  const v = car('arya');
  upTo(v, 70);
  run(v, 0.45, (c) => { c.throttle = 1; c.steer = -0.8; c.handbrake = true; });
  const held = run(v, 1.0, (c) => { c.handbrake = false; c.throttle = 1; c.steer = -0.25; });
  const deg = held.map((r) => (r * 180) / Math.PI);
  assert.ok(Math.min(...deg) > 12, `still sideways a second after the handbrake (${Math.min(...deg).toFixed(1)} deg)`);
  assert.ok(Math.max(...deg) < 55, 'no spin');
  assert.ok(v.speed > 15, 'the gas keeps the speed up');
});

test('lifting off or counter-steering ends the drift', () => {
  for (const exit of [(c) => { c.throttle = 0; c.steer = 0; }, (c) => { c.throttle = 1; c.steer = 0.35; }]) {
    const v = car('rakhsh');
    upTo(v, 70);
    run(v, 0.45, (c) => { c.throttle = 1; c.steer = -0.8; c.handbrake = true; });
    run(v, 0.2, (c) => { c.handbrake = false; c.throttle = 1; c.steer = -0.3; });
    const after = run(v, 1.2, (c) => { c.handbrake = false; exit(c); });
    assert.ok(after[after.length - 1] < 0.06, `grip is back (${after[after.length - 1].toFixed(3)} rad)`);
  }
});

test('an ordinary corner without the handbrake stays tidy', () => {
  const v = car('arya');
  upTo(v, 60);
  const slips = run(v, 2, (c) => { c.throttle = 0.5; c.steer = -0.6; });
  assert.ok(Math.max(...slips) < 0.12, `cornering slip ${Math.max(...slips).toFixed(3)} rad`);
  assert.equal(v.drift, 0);
});
