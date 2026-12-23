import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PedGraph } from '../src/ai/PedGraph.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';
import { onRoad, waterDepthAt } from '../src/world/CityLayout.js';

const g = new PedGraph();
const roads = new RoadNetwork();

test('pedestrian graph is fully connected', () => {
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) {
    const n = g.nodes[stack.pop()];
    for (const l of n.links) if (!seen.has(l.to)) seen.add(l.to), stack.push(l.to);
  }
  assert.equal(seen.size, g.nodes.length);
});

test('walkways stay off the roads and out of the sea; crossings span one road', () => {
  for (const e of g.edges) {
    const A = g.nodes[e.a];
    const B = g.nodes[e.b];
    assert.ok(!onRoad(A.x, A.z) && !onRoad(B.x, B.z), `node on road ${A.x},${A.z}`);
    let roadSamples = 0;
    for (let i = 1; i < 20; i++) {
      const t = i / 20;
      const x = A.x + (B.x - A.x) * t;
      const z = A.z + (B.z - A.z) * t;
      if (onRoad(x, z)) roadSamples++;
      assert.ok(waterDepthAt(x, z) < 0.6, `edge goes into deep water at ${x},${z}`);
    }
    if (e.cross) {
      assert.ok(roadSamples > 0, 'crossing should cross a road');
      const rn = roads.nodes[e.cross.node];
      if (e.cross.ring) continue; // the zebras over the Azadi ring
      // The crossing is next to its intersection, across the road of the given axis.
      if (e.cross.axis === 0) assert.ok(Math.abs((A.x + B.x) / 2 - rn.x) < 1.5 && Math.abs(A.z - B.z) < 0.01);
      else assert.ok(Math.abs((A.z + B.z) / 2 - rn.z) < 1.5 && Math.abs(A.x - B.x) < 0.01);
      assert.ok(Math.abs(A.x - rn.x) < 30 && Math.abs(A.z - rn.z) < 30);
    } else assert.equal(roadSamples, 0, `walkway crosses a road between ${A.x},${A.z} and ${B.x},${B.z}`);
  }
});

test('walk signal only while cross traffic is stopped', () => {
  const n = roads.nodes.find((k) => k.signal);
  for (let t = 0; t < 60; t += 0.25) {
    for (const axis of [0, 1]) {
      const w = roads.pedWindow(n, axis, t);
      const dirs = axis === 0 ? ['N', 'S'] : ['E', 'W'];
      if (w > 0) for (const d of dirs) assert.equal(roads.signalFor(n, d, t), 'red');
    }
  }
});

test('random spawn points lie on walkways', () => {
  let r = 1;
  const rng = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 200; i++) {
    const p = g.randomPoint(rng);
    assert.ok(!p.edge.cross);
    assert.ok(!onRoad(p.x, p.z));
  }
});
