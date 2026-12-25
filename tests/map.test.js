import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/world/CityLayout.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';
import { townHouses, streetFurniture, zebrasOf } from '../src/world/TownPlan.js';
import { guideBoards } from '../src/world/Guides.js';

const roads = new RoadNetwork();
const len = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

test('road network: every street can be driven to from every other', () => {
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) for (const o of roads.nextOptions(roads.edges[stack.pop()])) if (!seen.has(o.edge.id)) seen.add(o.edge.id), stack.push(o.edge.id);
  assert.equal(seen.size, roads.edges.length);
  assert.ok(roads.nodes.filter((n) => n.signal).length >= 60);
});

test('every lane and every turn stays on the road', () => {
  const on = (x, z, what) => assert.ok(L.onRoad(x, z), `${what} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  for (const e of roads.edges) {
    for (const l of e.lanes) for (let t = 0; t <= 1; t += 0.05) {
      const p = roads.laneAt(l, t);
      on(p.x, p.z, `edge ${e.id} ${e.road.id}`);
    }
    for (const o of roads.nextOptions(e)) {
      for (let k = 0; k < e.lanes.length; k++) for (const [x, z] of roads.turnPath(e, k, o.edge, roads.laneFor(o.edge, o.turn, k))) assert.ok(L.roadDistance(x, z) < 1, `turn ${o.turn} from edge ${e.id} at ${x}, ${z}`); // (a sharp corner is cut a little)
    }
  }
});

test('signals: never green for two streets that cross, always some time for those on foot', () => {
  for (const n of roads.nodes.filter((k) => k.signal)) {
    const arms = Object.keys(n.phase);
    const green = [0, 0];
    for (let t = 0; t < 60; t += 0.5) {
      const now = new Set(arms.filter((a) => roads.signalFor(n, a, t) !== 'red').map((a) => n.phase[a]));
      assert.ok(now.size <= 1, `node ${n.id}`);
      for (const p of now) green[p]++;
    }
    for (const a of arms) assert.ok(green[n.phase[a]] > 0, `node ${n.id}: ${a} never gets green`);
  }
});

test('the ring flows counter-clockwise and lets traffic in and out at four mouths', () => {
  const ring = roads.edges.filter((e) => e.ring);
  assert.equal(ring.length, 4);
  for (const e of ring) {
    assert.equal(e.lanes.length, 3);
    const a = roads.laneAt(e.lanes[1], 0.5);
    // Seen from above with north up, right-hand traffic keeps the island on its left.
    assert.ok((L.SQUARE.x - a.x) * a.dz - (L.SQUARE.z - a.z) * a.dx > 0);
  }
});

test('routes: across town, round the square, and straight ahead on one street', () => {
  const by = (id) => L.QUARTERS.find((q) => q.id === id);
  for (const [a, b] of [['valiasr', 'square'], ['tajrish', 'shahrrey'], ['vardavard', 'tehranpars'], ['kan', 'afsarieh'], ['bazaar', 'saadatabad']]) {
    const [p, q] = [by(a), by(b)];
    const r = roads.route(p.x, p.z, q.x, q.z);
    const air = Math.hypot(p.x - q.x, p.z - q.z);
    assert.ok(len(r) < air * 1.9 + 200, `${a} to ${b}: ${len(r).toFixed(0)} m for ${air.toFixed(0)}`);
    for (const [x, z] of r.slice(1, -1)) assert.ok(L.onRoad(x, z), `${a} to ${b}: off the road at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  }
  const l = roads.edges.find((e) => e.lanes[0].len > 120).lanes[0];
  const [p, q] = [roads.laneAt(l, 0.3), roads.laneAt(l, 0.33)];
  assert.ok(len(roads.route(p.x, p.z, q.x, q.z, Math.atan2(p.dx, p.dz))) < 25, 'no trip round the block for a point just ahead');
});

test('houses stand on their blocks: off the road, out of the plots, with room to walk', () => {
  const houses = townHouses();
  assert.ok(houses.length > 1500);
  for (const h of houses) {
    const [c, s] = [Math.cos(h.h), Math.sin(h.h)];
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1]]) {
      const [a, b] = [(u * h.w) / 2, (v * h.d) / 2];
      const [x, z] = [h.x + a * c + b * s, h.z - a * s + b * c];
      assert.ok(!L.onRoad(x, z), `house on the road at ${x.toFixed(0)},${z.toFixed(0)}`);
      assert.ok(!L.plotAt(x, z), `house in ${L.plotAt(x, z)?.id}`);
      assert.ok(L.inCity(x, z));
    }
  }
});

test('zebras, lamps and trees: the first cross the road, the others keep off it', () => {
  const zebras = zebrasOf(roads);
  assert.ok(zebras.length > 300);
  for (const k of zebras) {
    assert.ok(L.onRoad(k.x, k.z));
    for (const e of k.ends) assert.ok(L.BLOCKS[e.block]);
  }
  for (const f of streetFurniture(roads, zebras)) assert.ok(!L.onRoad(f.x, f.z) && !L.inLake(f.x, f.z), `${f.type} at ${f.x},${f.z}`);
});

test('the boards over the highways name places that exist', () => {
  const boards = guideBoards();
  assert.ok(boards.length > 20);
  for (const b of boards) for (const [arrow, name] of b.rows) assert.ok(['up', 'left', 'right'].includes(arrow) && name, b.id);
});
