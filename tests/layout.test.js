import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/world/CityLayout.js';

test('map is 400 x 400 m with 20 city blocks', () => {
  assert.equal(L.WORLD_HALF * 2, 400);
  assert.equal(L.BLOCKS.length, 20);
  for (const b of L.BLOCKS) {
    assert.ok(b.x1 - b.x0 >= 45 && b.z1 - b.z0 >= 45, `block ${b.id} is big enough`);
    assert.ok(!L.onRoad(b.cx, b.cz), 'block centre is not on a road');
  }
});

test('required districts exist', () => {
  const types = new Set(L.BLOCKS.map((b) => b.type));
  for (const t of ['plaza', 'park', 'gas', 'garage', 'shops', 'parking', 'hospital', 'police']) assert.ok(types.has(t), t);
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
    assert.ok(Math.abs(p.x) < 200 && Math.abs(p.z) < 200, `${k} inside map`);
  }
  for (const [k, p] of Object.entries(L.MISSION_STARTS)) assert.ok(!L.onRoad(p.x, p.z), `${k} start is off-road`);
});

test('street names resolve', () => {
  assert.equal(L.streetNameAt(-100, 50), 'Ocean Drive');
  assert.equal(L.streetNameAt(0, -32), 'Sunset Boulevard');
});
