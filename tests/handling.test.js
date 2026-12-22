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
    gas: 0, brk: 0, spin: 0, lock: 0, beta: 0, course: 0, turn: 0, aLong: 0, aLat: 0, sys: { wetness: 0 },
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
  for (let i = 0; v.speed < kmh / 3.6; i++) {
    assert.ok(i < 3000 && Number.isFinite(v.speed), `reaches ${kmh} km/h`);
    run(v, DT, (c) => { c.throttle = 1; });
  }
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

const timeTo = (v, kmh) => {
  let t = 0;
  while (v.speed < kmh / 3.6 && t < 60) run(v, DT, (c) => { c.throttle = 1; }), (t += DT);
  return t;
};
const stopFrom = (v, kmh) => {
  v.vz = kmh / 3.6;
  v.brake = 1;
  for (let i = 0; i < 1500; i++) {
    v.update(DT);
    if (v.speed < 0.1) break;
  }
  return v.z;
};

test('cars differ clearly in pace and braking', () => {
  const quick = timeTo(car('vortex'), 80);
  const slow = timeTo(car('parcel'), 80);
  assert.ok(slow > quick * 2.5, `${quick.toFixed(1)} s against ${slow.toFixed(1)} s to 80 km/h`);
  assert.ok(stopFrom(car('parcel'), 80) > stopFrom(car('vortex'), 80) * 1.4);
});

test('wet roads lengthen the braking distance and widen corners', () => {
  const wet = car('sable');
  wet.sys = { wetness: 1 };
  assert.ok(stopFrom(wet, 100) > stopFrom(car('sable'), 100) * 1.2);
  const lat = (w) => {
    const v = car('sable');
    v.sys = { wetness: w };
    v.vz = 20;
    run(v, 1.5, (c) => { c.steer = 1; c.throttle = c.speed < 20 ? 1 : 0; });
    return Math.abs(v.turn * v.speed);
  };
  assert.ok(lat(1) < lat(0) * 0.85);
});

test('the steering sets the angle of a held drift, in either direction', () => {
  for (const side of [-1, 1]) {
    const v = car('sable');
    upTo(v, 70);
    run(v, 0.5, (c) => { c.throttle = 1; c.steer = side; c.handbrake = true; });
    const wide = run(v, 1.2, (c) => { c.handbrake = false; c.steer = side; }).at(-1);
    const mid = run(v, 1.0, (c) => { c.steer = 0; }).at(-1);
    assert.ok(wide > mid + 0.2, `full steering opens the angle (${wide.toFixed(2)} > ${mid.toFixed(2)} rad)`);
    assert.ok(mid > 0.2, 'letting go of the steering keeps a moderate drift');
    assert.ok(wide < 1, 'and never spins the car');
  }
});

test('the handbrake locks the rear wheels', () => {
  const v = car('sable');
  upTo(v, 60);
  run(v, 0.4, (c) => { c.handbrake = true; });
  assert.ok(v.lock > 0.95);
});

test('the drawn pose moves evenly between physics steps', () => {
  const v = car('sable');
  v.vz = 30;
  v.keepPose();
  v.update(DT);
  const z = [0.25, 0.5, 0.75, 1].map((a) => (v.blendPose(a), v.rz));
  for (let i = 1; i < 4; i++) assert.ok(Math.abs(z[i] - z[i - 1] - (z[3] - v.pz) / 4) < 1e-9);
  // A respawn is not smeared across the map.
  v.x += 50;
  v.blendPose(0.5);
  assert.equal(v.rx, v.x);
});
