// The forest and the mountains east of the city.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FOREST, FOREST_ROAD, GATES, LOOKOUT, ROAD_HALF, forestHeight, forestLane, forestRoadDistance, forestSurface, forestTrees, inForest, inGate } from '../src/world/Wilds.js';
import { groundHeightAt, surfaceAt, districtIdAt, inReach, WORLD } from '../src/world/CityLayout.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';

const roads = new RoadNetwork();

test('the forest lies opposite the sea and joins the city without a step', () => {
  assert.ok(FOREST.x0 >= WORLD.x1 - 1, 'east of the city');
  assert.equal(districtIdAt((FOREST.x0 + FOREST.x1) / 2, 0), 'forest');
  for (const { z } of GATES) {
    assert.ok(inGate(z));
    assert.ok(Math.abs(forestHeight(FOREST.x0 + 0.5, z) - groundHeightAt(FOREST.x0 - 0.5, z)) < 0.2, `gate at ${z}`);
  }
  assert.ok(inReach(LOOKOUT.x, LOOKOUT.z));
  assert.ok(forestHeight(LOOKOUT.x, LOOKOUT.z) > 20, 'the lookout is high up');
});

test('the forest road can be driven: gentle, paved and free of trees', () => {
  let climb = 0;
  for (let i = 1; i < FOREST_ROAD.length; i++) {
    const [ax, az] = FOREST_ROAD[i - 1];
    const [bx, bz] = FOREST_ROAD[i];
    const d = Math.hypot(bx - ax, bz - az);
    if (d > 0.5 && inForest(ax) && inForest(bx)) climb = Math.max(climb, Math.abs(forestHeight(bx, bz) - forestHeight(ax, az)) / d);
    if (inForest(bx)) assert.equal(forestSurface(bx, bz), 'asphalt');
  }
  assert.ok(climb < 0.22, `steepest: ${climb.toFixed(3)}`);
  const trees = forestTrees();
  assert.ok(trees.length > 1500, `${trees.length} trees`);
  for (const t of trees) assert.ok(forestRoadDistance(t.x, t.z) > ROAD_HALF + 0.8, 'a tree on the road');
  assert.notEqual(surfaceAt(700, 200), undefined);
});

test('the way leads into the forest, about in it and out again, always through a gate', () => {
  const step = (pts) => pts.slice(1).reduce((m, p, i) => Math.max(m, Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), 0);
  const through = (pts) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i];
      if (inForest(ax) === inForest(bx)) continue;
      return inGate(az + ((bz - az) * (FOREST.x0 - ax)) / (bx - ax));
    }
    return false;
  };
  const inn = roads.route(100, 0, LOOKOUT.x, LOOKOUT.z);
  const out = roads.route(LOOKOUT.x, LOOKOUT.z, 100, 0);
  assert.ok(through(inn) && through(out));
  assert.deepEqual(inn[inn.length - 1], [LOOKOUT.x, LOOKOUT.z]);
  const about = roads.route(560, -30, 560, 208);
  assert.ok(about.every(([x]) => inForest(x)) && step(about) < 40);
  assert.ok(through(roads.walk(560, 0, 400, 0)));
});

test('police can turn up on the forest road, near whoever they are after', () => {
  let n = 0;
  for (let i = 0; i < 40; i++) {
    const p = forestLane(() => i / 40, { x: 700, z: 30, r: 150 });
    if (!p) continue;
    n++;
    assert.ok(forestRoadDistance(p.x, p.z) < ROAD_HALF && Math.hypot(p.x - 700, p.z - 30) < 154);
  }
  assert.ok(n > 30);
});
