import { PLACES } from '../src/config/names.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../src/world/CityLayout.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';

const O = L.ROUNDABOUTS[0];
const roads = new RoadNetwork();

test('Neon Canal: water between the quays, dry bridge decks over it', () => {
  // Open water between Palm Street and Central Avenue.
  assert.ok(L.inCanal(0, L.CANAL.z));
  assert.ok(L.waterDepthAt(0, L.CANAL.z) > 1.5, 'canal is deep');
  assert.equal(L.surfaceAt(0, L.CANAL.z), 'water');
  assert.ok(!L.onRoad(0, L.CANAL.z), 'canal is not a road');
  // Quays on either side are dry pavement.
  assert.equal(L.waterDepthAt(0, L.CANAL.z - L.CANAL.half - 1), 0);
  assert.equal(L.waterDepthAt(0, L.CANAL.z + L.CANAL.half + 1), 0);
  // Every north-south road crosses on a bridge that rises to its mid-span.
  assert.equal(L.BRIDGES.length, 5);
  for (const b of L.BRIDGES) {
    const x = b.road.x;
    assert.equal(L.waterDepthAt(x, L.CANAL.z), 0, `${b.road.name} bridge is dry`);
    assert.ok(L.onRoad(x, L.CANAL.z), `${b.road.name} bridge is drivable`);
    assert.ok(Math.abs(L.groundHeightAt(x, L.CANAL.z) - L.BRIDGE_RISE) < 1e-9, 'deck peaks mid-span');
    assert.ok(L.groundHeightAt(x, L.CANAL.z - L.CANAL.half + 0.01) < 0.01, 'deck meets the road at the quay');
    assert.ok(L.groundHeightAt(b.x1 - 0.5, L.CANAL.z) > L.groundHeightAt(x, L.CANAL.z), 'footpath is raised');
  }
  // The deck arch is smooth: no step larger than a few cm per metre.
  for (let z = L.CANAL.z - L.CANAL.half; z < L.CANAL.z + L.CANAL.half; z += 1) {
    assert.ok(Math.abs(L.bridgeArch(z + 1) - L.bridgeArch(z)) < 0.2);
  }
});

test('canal water pushes cars back to the nearest quay', () => {
  assert.deepEqual(L.waterExit(0, L.CANAL.z - 3), [0, -1]);
  assert.deepEqual(L.waterExit(0, L.CANAL.z + 3), [0, 1]);
  assert.deepEqual(L.waterExit(-170, 0), [1, 0]); // open sea: back to the beach
});

test('canal jetties stand above the water', () => {
  for (const j of L.JETTIES) {
    const x = (j.x0 + j.x1) / 2;
    const z = (j.z0 + j.z1) / 2;
    assert.ok(L.inJetty(x, z));
    assert.equal(L.waterDepthAt(x, z), 0);
    assert.equal(L.groundHeightAt(x, z), L.JETTY_TOP);
  }
});

test('Neon Circle: drivable ring around a raised island', () => {
  assert.ok(!L.onRoad(O.x, O.z), 'island is not a road');
  assert.equal(L.surfaceAt(O.x, O.z), 'grass');
  assert.equal(L.groundHeightAt(O.x + 2, O.z), L.ISLAND_TOP);
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
    const x = O.x + Math.cos(a) * O.lane;
    const z = O.z + Math.sin(a) * O.lane;
    assert.ok(L.onRoad(x, z), `ring lane at ${a.toFixed(2)} rad`);
    assert.equal(L.groundHeightAt(x, z), 0);
  }
  assert.equal(L.streetNameAt(O.x + O.lane, O.z), PLACES.circle);
  assert.equal(L.districtAt(O.x + O.lane, O.z), PLACES.circle);
  assert.equal(L.roadDistance(O.x + O.r + 3, O.z + O.r + 3), Math.max(0, Math.min(
    O.r + 3 - 10, // both roads are 20 m wide
    O.r + 3 - 10,
    Math.hypot(O.r + 3, O.r + 3) - O.r,
  )));
});

test('buildings are pulled back from the roundabout', () => {
  const R = O.r + L.SIDEWALK + 1.5;
  // A lot that hugs the circle's corner is shrunk to clear it.
  const fit = L.fitFootprint(O.x + 8, O.z + 8, O.x + 40, O.z + 40);
  assert.ok(fit, 'still big enough');
  const [x0, z0] = fit;
  assert.ok(Math.hypot(x0 - O.x, z0 - O.z) >= R - 1e-6);
  // A lot far away is untouched; one sitting on the circle is dropped.
  assert.deepEqual(L.fitFootprint(-80, -80, -60, -60), [-80, -80, -60, -60]);
  assert.equal(L.fitFootprint(O.x - 4, O.z - 4, O.x + 4, O.z + 4), null);
});

test('road network: bridges have no junction, the roundabout has no signals', () => {
  const pass = roads.nodes.filter((n) => n.pass);
  assert.equal(pass.length, 5);
  for (const n of pass) {
    assert.ok(!n.signal);
    assert.equal(n.out.E, undefined);
    assert.equal(n.out.W, undefined);
    for (const e of Object.values(n.inc).map((i) => roads.edges[i])) {
      const opts = roads.nextOptions(e);
      assert.deepEqual(opts.map((o) => o.turn), ['straight'], 'straight over the bridge');
    }
  }
  const round = roads.nodes.filter((n) => n.round);
  assert.equal(round.length, 1);
  assert.ok(!round[0].signal);
  // Every turn at the roundabout follows the ring without cutting across the island.
  for (const i of Object.values(round[0].inc)) {
    const ea = roads.edges[i];
    for (const opt of roads.nextOptions(ea)) {
      const pts = roads.turnPath(ea, 0, opt.edge, roads.laneFor(opt.edge, opt.turn, 0));
      for (const [x, z] of pts) {
        const d = Math.hypot(x - O.x, z - O.z);
        assert.ok(d > O.island + 1, `${ea.dir}->${opt.turn} point at ${d.toFixed(1)} m`);
        if (d < O.r) assert.ok(Math.abs(d - O.lane) < 0.01 || d > O.lane, 'circulates on the ring lane');
      }
    }
  }
  // Ordinary crossings keep their traffic lights.
  assert.ok(roads.nodes.filter((n) => n.signal).length >= 15);
});

test('road network: every street can be reached from every other', () => {
  const seen = new Set([0]);
  const stack = [0];
  while (stack.length) for (const e of Object.values(roads.nodes[stack.pop()].out)) if (!seen.has(roads.edges[e].to)) seen.add(roads.edges[e].to), stack.push(roads.edges[e].to);
  assert.equal(seen.size, roads.nodes.length);
});

test('every lane and every turn stays on the road', () => {
  const on = (x, z, what) => assert.ok(L.onRoad(x, z), `${what} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  for (const e of roads.edges) {
    for (const l of e.lanes) for (let t = 0; t <= 1; t += 0.1) {
      const p = roads.laneAt(l, t);
      on(p.x, p.z, `edge ${e.id} ${e.dir}`);
    }
    for (const o of roads.nextOptions(e)) {
      for (let k = 0; k < e.lanes.length; k++) for (const [x, z] of roads.turnPath(e, k, o.edge, roads.laneFor(o.edge, o.turn, k))) on(x, z, `turn ${e.dir}->${o.edge.dir} from edge ${e.id}`);
    }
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
    assert.deepEqual(roads.nextOptions(e).map((o) => o.turn), ['straight', 'right']);
  }
});

test('routes: along the ring, across town, and straight ahead on one street', () => {
  const len = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
  const r = roads.route(-4, 14, 352, -32); // from the plaza to the tower
  assert.ok(len(r) < 700, `${len(r).toFixed(0)} m`);
  for (const [x, z] of r.slice(1, -1)) assert.ok(L.onRoad(x, z), `route off the road at ${x.toFixed(0)}, ${z.toFixed(0)}`);
  const s = roads.route(25.5, 0, 25.5, 8, 0);
  assert.ok(len(s) < 20, 'no trip round the block for a point just ahead');
});
