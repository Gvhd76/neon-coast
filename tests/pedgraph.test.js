import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PedGraph } from '../src/ai/PedGraph.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';
import { inCity, onRoad, waterDepthAt } from '../src/world/CityLayout.js';

const g = new PedGraph();
const roads = new RoadNetwork();

test('one can walk to nearly every pavement of the city; what is cut off is a walk of its own', () => {
  const seen = new Set();
  const parts = [];
  for (const start of g.nodes) {
    if (seen.has(start.id)) continue;
    const stack = [start.id];
    seen.add(start.id);
    let n = 0;
    while (stack.length) {
      const k = g.nodes[stack.pop()];
      n++;
      for (const l of k.links) if (!seen.has(l.to)) seen.add(l.to), stack.push(l.to);
    }
    parts.push(n);
  }
  assert.ok(Math.max(...parts) > g.nodes.length * 0.94, `${Math.max(...parts)} of ${g.nodes.length}`);
  assert.ok(parts.every((n) => n > 1), 'a spot nobody can leave');
});

test('walkways stay off the roads and out of the lake; crossings span one road', () => {
  let cut = 0;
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
      assert.ok(Math.hypot((A.x + B.x) / 2 - rn.x, (A.z + B.z) / 2 - rn.z) < 45, 'next to its crossing');
      assert.ok(e.len < 40, `${e.len}`);
    } else {
      if (roadSamples) cut++;
      for (let i = 0; i <= 20; i++) {
        const x = A.x + ((B.x - A.x) * i) / 20;
        const z = A.z + ((B.z - A.z) * i) / 20;
        assert.ok(inCity(x, z) && !g.inHouse(x, z, 0), `through a wall at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
  }
  assert.equal(cut, 0);
});

test('walk signal only while cross traffic is stopped', () => {
  const n = roads.nodes.find((k) => k.signal);
  for (let t = 0; t < 60; t += 0.25) {
    for (const axis of [0, 1]) {
      const w = roads.pedWindow(n, axis, t);
      if (w > 0) for (const d of Object.keys(n.phase).filter((k) => n.phase[k] === axis)) assert.equal(roads.signalFor(n, d, t), 'red');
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
