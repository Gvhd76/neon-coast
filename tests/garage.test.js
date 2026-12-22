import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';
import { UPGRADE_KINDS, MAX_LEVEL, levelsOf, upgradedSpec, upgradePrice } from '../src/vehicles/Upgrades.js';

test('a car without upgrades keeps its catalogue numbers', () => {
  assert.equal(upgradedSpec('nasim', null), VEHICLES.nasim);
  assert.equal(upgradedSpec('nasim', { engine: 0 }), VEHICLES.nasim);
});

test('each upgrade improves its own numbers and never touches the catalogue', () => {
  const before = JSON.stringify(VEHICLES.sable);
  const base = VEHICLES.sable;
  let last = base;
  for (let n = 1; n <= MAX_LEVEL; n++) {
    const s = upgradedSpec('sable', { engine: n, brakes: n, tyres: n });
    for (const k of ['accel', 'maxSpeed', 'brake', 'grip', 'maxLat']) assert.ok(s[k] > last[k], `${k} at level ${n}`);
    last = s;
  }
  assert.ok(upgradedSpec('sable', { brakes: 3 }).maxSpeed === base.maxSpeed);
  assert.ok(upgradedSpec('sable', { engine: 3 }).maxLat === base.maxLat);
  assert.equal(JSON.stringify(VEHICLES.sable), before);
});

test('upgrade levels from a save are cleaned up', () => {
  assert.deepEqual(levelsOf(undefined), { engine: 0, brakes: 0, tyres: 0 });
  assert.deepEqual(levelsOf({ engine: 99, brakes: -4, tyres: 'x', rocket: 3 }), { engine: 3, brakes: 0, tyres: 0 });
});

test('upgrades cost more each step and end after the last level', () => {
  for (const id of Object.keys(VEHICLES))
    for (const k of UPGRADE_KINDS) {
      let last = 0;
      for (let n = 0; n < MAX_LEVEL; n++) {
        const c = upgradePrice(id, k, n);
        assert.ok(c > last && Number.isInteger(c));
        last = c;
      }
      assert.equal(upgradePrice(id, k, MAX_LEVEL), null);
    }
});
