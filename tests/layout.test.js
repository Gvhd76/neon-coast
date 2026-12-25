import { PLACES, QUARTERS, STREETS } from '../src/config/names.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/world/CityLayout.js';
import { FOREST, GATES } from '../src/world/Wilds.js';

const corners = (p) => [[p.x0, p.z0], [p.x1, p.z0], [p.x1, p.z1], [p.x0, p.z1]].map(([x, z]) => L.plotPoint(p, x, z));

test('the city is a town of its own: streets, blocks and named neighbourhoods', () => {
  assert.ok(L.ROADS.length >= 70 && L.BLOCKS.length >= 150);
  assert.ok(L.QUARTERS.length >= 80);
  for (const q of L.QUARTERS) {
    assert.ok(q.name && q.name === QUARTERS[q.id], q.id);
    assert.ok(q.id === 'sorkheh' || L.inCity(q.x, q.z), `${q.id} is outside the city`);
  }
  assert.equal(new Set(L.QUARTERS.map((q) => q.name)).size, L.QUARTERS.length, 'two of the same name');
});

test('blocks lie inside the city, off the roads, and every one belongs to a neighbourhood', () => {
  for (const b of L.BLOCKS) {
    assert.ok(QUARTERS[b.quarter], `${b.id} ${b.quarter}`);
    assert.ok(b.area > 100, `${b.id} is a sliver`);
    for (const [x, z] of b.pts) assert.ok(L.inPoly(L.EDGE, x, z) || L.polyDistance(L.EDGE, x, z) < 0.5, `${b.id} sticks out at ${x},${z}`);
  }
});

test('the places of the game stand inside their blocks, clear of the streets', () => {
  const types = new Set(L.PLOTS.map((p) => p.type));
  for (const t of ['plaza', 'park', 'gas', 'garage', 'shops', 'parking', 'hospital', 'police']) assert.ok(types.has(t), t);
  for (const p of L.PLOTS) for (const [x, z] of [...corners(p), [p.x, p.z]]) {
    assert.ok(!L.onRoad(x, z), `${p.id} is on the road at ${x.toFixed(0)},${z.toFixed(0)}`);
    assert.equal(L.blockAt(x, z)?.id, p.block, p.id);
  }
  for (const p of L.PLOTS) {
    const [x, z] = L.plotLocal(p, ...L.plotPoint(p, p.x0, p.z1));
    assert.ok(Math.abs(x - p.x0) < 1e-6 && Math.abs(z - p.z1) < 1e-6);
  }
});

test('ground heights: roads, pavements and the lake', () => {
  const s = L.streetAt(L.POI.spawn.x, L.POI.spawn.z);
  assert.equal(L.groundHeightAt(s.x, s.z), 0);
  assert.equal(L.groundHeightAt(L.POI.spawn.x, L.POI.spawn.z), L.CURB);
  const [cx, cz] = [(L.LAKE_BOX.x0 + L.LAKE_BOX.x1) / 2, (L.LAKE_BOX.z0 + L.LAKE_BOX.z1) / 2];
  assert.ok(L.waterDepthAt(cx, cz) > 0.6);
  assert.equal(L.surfaceAt(cx, cz), 'water');
  assert.equal(L.waterDepthAt(L.LAKE_BOX.x0, cz), 0);
  const [dx, dz] = L.waterExit(cx, cz + 25);
  assert.ok(Math.abs(Math.hypot(dx, dz) - 1) < 1e-6);
});

test('POIs are on walkable ground', () => {
  for (const [k, p] of Object.entries(L.POI)) {
    assert.ok(L.waterDepthAt(p.x, p.z) === 0, `${k} not in water`);
    assert.ok(L.inReach(p.x, p.z), `${k} inside map`);
  }
  for (const [k, p] of Object.entries(L.MISSION_STARTS)) assert.ok(!L.onRoad(p.x, p.z), `${k} start is off-road`);
});

test('street and district names resolve', () => {
  for (const r of L.ROADS) assert.ok(r.name && r.name !== r.id, r.id);
  assert.equal(L.districtAt(L.SQUARE.x, L.SQUARE.z), PLACES.square);
  let same = 0;
  for (const q of L.QUARTERS) if (L.districtIdAt(q.x, q.z) === q.id) same++;
  assert.ok(same > L.QUARTERS.length * 0.7, `${same} of ${L.QUARTERS.length} are where the map writes them`);
  assert.ok(STREETS.valiasr && STREETS.azadi && STREETS.enghelab);
});

test('the way into the forest is open, the rest of the border is not', () => {
  for (const g of GATES) assert.ok(L.onRoad(FOREST.x0 - 4, g.z) && L.inReach(FOREST.x0 + 4, g.z), `${g.z}`);
  assert.ok(!L.inReach(L.WORLD.x0 - 5, 0) && !L.inReach(FOREST.x0 + 5, L.WORLD.z1 + 5));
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
