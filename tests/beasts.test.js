// The dirt tracks and what lurks beside them at night.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLEARINGS, FOREST_TRACKS, GATES, HAUNTS, LOOKOUT, ROAD_HALF, TRACK_HALF, forestHeight, forestNet, forestRoadDistance, forestStop, forestTrees, forestWay, inForest, trackDistance } from '../src/world/Wilds.js';
import { FIRES, POSTS, roadside } from '../src/world/ForestPlaces.js';
import { KINDS } from '../src/entities/BeastModel.js';
import { BEASTS } from '../src/config/tuning.js';
import { BEAST_NAMES, PLACES } from '../src/config/names.js';

const length = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

test('many dirt tracks, all joined to each other and to the road', () => {
  assert.ok(FOREST_TRACKS.length >= 12, `${FOREST_TRACKS.length} tracks`);
  assert.ok(FOREST_TRACKS.reduce((s, t) => s + length(t), 0) > 2200);
  const { nodes } = forestNet();
  const seen = new Set([0]);
  const todo = [0];
  while (todo.length) for (const [k] of nodes[todo.pop()].to) if (!seen.has(k)) seen.add(k), todo.push(k);
  assert.equal(seen.size, nodes.length);
});

test('the tracks can be driven: gentle enough, no tree and no signpost on them', () => {
  for (const [n, t] of FOREST_TRACKS.entries()) {
    for (let i = 4; i < t.length; i += 4) {
      const [ax, az] = t[i - 4];
      const [bx, bz] = t[i];
      const d = Math.hypot(bx - ax, bz - az);
      const climb = Math.abs(forestHeight(bx, bz) - forestHeight(ax, az)) / d;
      assert.ok(climb < 0.42, `track ${n} at ${Math.round(bx)}, ${Math.round(bz)}: ${climb.toFixed(2)}`);
    }
  }
  for (const t of forestTrees()) assert.ok(trackDistance(t.x, t.z) > TRACK_HALF + 0.3, `a tree at ${t.x}, ${t.z}`);
  for (const [x, z] of POSTS) {
    const p = roadside(x, z);
    assert.ok(forestRoadDistance(...p) > ROAD_HALF + 1 && trackDistance(...p) > TRACK_HALF + 1 && Math.hypot(p[0] - x, p[1] - z) < 12, `signpost at ${x}, ${z}`);
  }
});

test('there is a way to every lonely place, and room to stop there', () => {
  for (const c of [...HAUNTS, ...CLEARINGS, LOOKOUT]) {
    if (c.id) assert.ok(PLACES[c.id], c.id);
    const s = forestStop(c.x, c.z);
    assert.ok(inForest(s.x) && Math.hypot(s.x - c.x, s.z - c.z) < 14);
    const way = forestWay(525, GATES[0].z, s.x, s.z);
    assert.ok(way.length > 5);
    for (let i = 1; i < way.length; i++) assert.ok(Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]) < 40);
  }
  for (const f of FIRES) assert.ok(CLEARINGS.some((c) => Math.hypot(c.x - f.x, c.z - f.z) < 4));
});

test('every beast has a model, a name and numbers that make sense', () => {
  for (const id of Object.keys(KINDS)) {
    const k = BEASTS[id];
    assert.ok(k?.health > 0 && k.speed[1] > k.speed[0], id);
    assert.ok(/^[آ-ی‌ ]+$/.test(BEAST_NAMES[id]), id);
    // (Nobody on foot is caught in one bite.)
    if (k.bite) assert.ok(k.bite[0] < 50 && k.bite[2] >= 1);
  }
  for (const id of Object.keys(BEASTS.odds)) assert.ok(KINDS[id] && BEASTS[id].bite, id);
  assert.ok(BEASTS.pack[1] < BEASTS.max);
});
