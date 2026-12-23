import { PLACES, STREETS } from '../src/config/names.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/world/CityLayout.js';

test('the map is about three times the old 400 x 400 m, with the original 20 blocks in place', () => {
  const area = (L.WORLD.x1 - L.WORLD.x0) * (L.WORLD.z1 - L.WORLD.z0);
  assert.ok(area / 160000 > 2.9 && area / 160000 < 3.4, `${(area / 160000).toFixed(2)}x`);
  assert.equal(L.CITY_BLOCKS.length, 20);
  // Corners of the old city, as they were before the map grew.
  const at = (c, r) => [L.getBlock(c, r).x0, L.getBlock(c, r).x1, L.getBlock(c, r).z0, L.getBlock(c, r).z1];
  assert.deepEqual(at(0, 0), [-90, -43.5, -152.5, -103.5]);
  assert.deepEqual(at(1, 2), [-28.5, 18, -22, 24.5]);
  assert.deepEqual(at(3, 4), [99.5, 152.5, 105, 152.5]);
  for (const b of L.CITY_BLOCKS) assert.ok(b.x1 - b.x0 >= 45 && b.z1 - b.z0 >= 45, `block ${b.id} is big enough`);
});

test('blocks lie inside the map, apart from each other, off the roads', () => {
  for (const b of L.BLOCKS) {
    assert.ok(L.inWorld(b.x0, b.z0) && L.inWorld(b.x1, b.z1), `${b.id} inside the map`);
    assert.ok(b.lot.x1 - b.lot.x0 > 20 && b.lot.z1 - b.lot.z0 > 20, `${b.id} has a usable lot`);
    if (!b.square) assert.ok(!L.onRoad(b.cx, b.cz), `${b.id} centre is not on a road`);
    for (const o of L.BLOCKS) if (o !== b) assert.ok(b.x1 <= o.x0 || o.x1 <= b.x0 || b.z1 <= o.z0 || o.z1 <= b.z0, `${b.id} overlaps ${o.id}`);
  }
});

test('required districts exist', () => {
  const types = new Set(L.BLOCKS.map((b) => b.type));
  for (const t of ['plaza', 'park', 'gas', 'garage', 'shops', 'parking', 'hospital', 'police', 'tehran', 'bazaar', 'square']) assert.ok(types.has(t), t);
});

test('ground heights: roads, sidewalks, beach, ocean, pier', () => {
  assert.equal(L.groundHeightAt(28, 0), 0); // Central Avenue
  assert.equal(L.groundHeightAt(-5, 5), L.CURB); // plaza
  assert.ok(L.groundHeightAt(-130, 0) < L.CURB && L.groundHeightAt(-130, 0) > L.WATER_LEVEL); // dry sand
  assert.ok(L.waterDepthAt(-170, 0) > 0.3); // ocean
  assert.ok(Math.abs(L.groundHeightAt(-150, -60) - L.PIER.deck) < 1e-9); // pier deck
  assert.equal(L.waterDepthAt(-150, -60), 0);
});

test('POIs are on walkable ground', () => {
  for (const [k, p] of Object.entries(L.POI)) {
    assert.ok(L.waterDepthAt(p.x, p.z) === 0, `${k} not in water`);
    assert.ok(L.inWorld(p.x, p.z), `${k} inside map`);
  }
  for (const [k, p] of Object.entries(L.MISSION_STARTS)) assert.ok(!L.onRoad(p.x, p.z), `${k} start is off-road`);
});

test('street and district names resolve', () => {
  assert.equal(L.streetNameAt(-100, 50), STREETS.ocean);
  assert.equal(L.streetNameAt(0, -32), STREETS.sunset);
  assert.equal(L.streetNameAt(230, -32), STREETS.azadi);
  assert.equal(L.districtAt(352, -32), PLACES.square);
  assert.equal(L.districtAt(240, -240), PLACES.tehran);
  assert.equal(L.districtAt(-10, 0), PLACES.plaza);
});

test('the Azadi square: three-lane ring round an island', () => {
  const S = L.SQUARE;
  assert.equal(L.surfaceAt(S.x, S.z), 'concrete'); // under the tower
  assert.equal(L.groundHeightAt(S.x, S.z), L.CURB);
  for (const inset of S.lanes) {
    for (let t = 0; t < Math.PI * 2; t += 0.2) {
      const x = S.x + (S.a - inset) * Math.cos(t);
      const z = S.z + (S.b - inset) * Math.sin(t);
      assert.ok(L.onRoad(x, z) && L.groundHeightAt(x, z) === 0, `ring at ${t.toFixed(1)}`);
      assert.equal(L.roadDistance(x, z), 0);
    }
  }
  assert.ok(L.roadDistance(S.x, S.z) > 50);
});
