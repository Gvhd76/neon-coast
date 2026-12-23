import test from 'node:test';
import assert from 'node:assert/strict';
import { Vehicle } from '../src/vehicles/Vehicle.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';
import { BIKE_DEFS } from '../src/vehicles/BikeModels.js';
import { MODEL_DEFS } from '../src/vehicles/VehicleModels.js';

// Gearbox state on a bare object, so no geometry has to be built.
function box(model) {
  const spec = VEHICLES[model];
  const n = spec.engine.gears;
  return {
    spec,
    gear: 1,
    engR: 0,
    shiftT: 0,
    shiftUp: false,
    gearTops: Array.from({ length: n }, (_, i) => spec.maxSpeed * Math.pow((i + 1) / n, 0.75)),
    gearbox: Vehicle.prototype.gearbox,
  };
}

test('full throttle climbs through every gear near the redline', () => {
  const b = box('arya');
  const seen = [];
  let maxR = 0;
  for (let v = 0; v < 54; v += 0.05) {
    const f = b.gearbox(v, 1, 1 / 60);
    assert.ok(f > 0 && f < 1.3, `drive factor ${f}`);
    if (seen[seen.length - 1] !== b.gear) seen.push(b.gear);
    if (b.shiftT === 0) maxR = Math.max(maxR, b.engR);
  }
  assert.deepEqual(seen, [1, 2, 3, 4, 5]);
  assert.ok(maxR > 0.9 && maxR <= 1.02, `revs reach the redline (${maxR})`);
});

test('light throttle changes up earlier than full throttle', () => {
  const shiftAt = (thr) => {
    const b = box('rakhsh');
    for (let v = 0; v < 30; v += 0.05) {
      b.gearbox(v, thr, 1 / 60);
      if (b.gear === 2) return v;
    }
    return Infinity;
  };
  assert.ok(shiftAt(0.3) < shiftAt(1) - 3);
});

test('flooring it at cruising speed kicks down a gear', () => {
  const b = box('arya');
  for (let v = 0; v < 30; v += 0.05) b.gearbox(v, 0.3, 1 / 60);
  const cruise = b.gear;
  for (let i = 0; i < 30; i++) b.gearbox(30, 1, 1 / 60);
  assert.ok(b.gear < cruise, `${cruise} -> ${b.gear}`);
});

test('reverse is selected when rolling backwards and the engine pulls away with slip', () => {
  const b = box('nasim');
  b.gearbox(-2, 0, 1 / 60);
  assert.equal(b.gear, -1);
  b.gearbox(0, 1, 1 / 60);
  assert.equal(b.gear, 1);
  assert.ok(b.engR > 0.5, 'converter slip lets the engine rev from rest');
});

test('the Iranian cars have five gears and every catalogued car has a body', () => {
  for (const id of ['arya', 'rakhsh', 'vanet', 'nasim', 'taxi']) assert.equal(VEHICLES[id].engine.gears, 5, id);
  for (const id of Object.keys(VEHICLES)) assert.ok(VEHICLES[id].bike ? BIKE_DEFS[id] : MODEL_DEFS[id], `body for ${id}`);
});
