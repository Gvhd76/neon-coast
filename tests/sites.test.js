import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, CURB, QUARTERS, WORLD, inLake, inPoly, onRoad, plotAt } from '../src/world/CityLayout.js';
import { SITES, LANDMARKS, ROPE, landmarkAt, ropeDistance, siteAt, siteOf, sitePoint } from '../src/world/Sites.js';
import { corners, townHouses, jooys, streetFurniture, parkGreen, zebrasOf } from '../src/world/TownPlan.js';
import { FAMILIES, styleOf } from '../src/world/Quarters.js';
import { TILE } from '../src/world/Textures.js';
import { theRoads } from '../src/world/RoadNetwork.js';
import { SHOPS } from '../src/config/names.js';
import { flight, FLIGHT } from '../src/world/Airport.js';

test('the well-known buildings stand in their blocks, off the streets and the places of the game', () => {
  for (const s of SITES) {
    for (const [x, z] of s.over ? [] : corners(s)) {
      assert.ok(BLOCKS[s.block].lots.some((l) => inPoly(l, x, z)), `${s.id} leaves block ${s.block}`);
      assert.ok(!onRoad(x, z), `${s.id} on the road`);
      assert.ok(!plotAt(x, z), `${s.id} on a plot`);
    }
    for (const o of SITES) if (o !== s) assert.notEqual(siteAt(o.x, o.z), s, `${o.id} lies in ${s.id}`);
    assert.equal(siteAt(s.x, s.z), s);
  }
});

test('no house, tree or lamp stands on them, nor under the rope of the cable car', () => {
  for (const h of townHouses()) {
    for (const [x, z] of [[h.x, h.z], ...corners(h)]) assert.ok(!siteAt(x, z, -0.1), `house ${h.x | 0},${h.z | 0} on ${siteAt(x, z, -0.1)?.id}`);
    assert.ok(ropeDistance(h.x, h.z) > 5);
  }
  const roads = theRoads();
  for (const p of [...streetFurniture(roads, zebrasOf(roads)), ...parkGreen()]) assert.ok(!siteAt(p.x, p.z), `${p.type} on ${siteAt(p.x, p.z)?.id}`);
  assert.ok(ROPE.every(([, z]) => z < WORLD.z0));
});

test('their names are written and shown to whoever stands there', () => {
  for (const l of LANDMARKS) {
    assert.ok(SHOPS[l.name], l.name);
    assert.equal(landmarkAt(l.x, l.z), l.name);
  }
  assert.equal(landmarkAt(400, 700), null);
});

test('every neighbourhood has a style made of tiles that exist', () => {
  const used = new Set();
  for (const q of QUARTERS) {
    const S = styleOf(q.id);
    used.add(S.family);
    for (const k of [...S.walls, ...S.ground]) assert.ok(Number.isInteger(TILE[k]), `${q.id}: ${k}`);
    assert.ok(S.floors[0] >= 1 && S.floors[1] >= S.floors[0] && S.floors[1] <= 18);
    for (const id of S.trades || []) assert.ok(SHOPS[id], `${q.id}: ${id}`);
  }
  assert.ok(used.size >= Object.keys(FAMILIES).length - 1, [...used].join());
  // North, business and the towers in the west rise higher than the south.
  const mean = (f) => {
    const l = townHouses().filter((h) => styleOf(BLOCKS[h.block].quarter, h.zone).family === f);
    return l.reduce((a, h) => a + h.floors, 0) / l.length;
  };
  assert.ok(mean('business') > mean('north') && mean('north') > mean('south') && mean('towers') > mean('centre'));
});

test('the channels run on the pavement, not through zebras or drives', () => {
  const roads = theRoads();
  const zebras = zebrasOf(roads);
  const list = jooys(roads, zebras);
  assert.ok(list.length > 150);
  for (const line of list) for (const [x, z] of line) {
    assert.ok(!onRoad(x, z));
    for (const k of zebras) for (const e of k.ends) assert.ok(Math.hypot(e.x - x, e.z - z) > 3);
  }
});

test('the airliner stays on its runway until it flies and comes back to where it began', () => {
  const s = siteOf('runway');
  let last = flight(0);
  for (let t = 0; t <= FLIGHT; t += 0.05) {
    const p = flight(t);
    if (p.y < 0.01 && p.seen) assert.ok(Math.abs(p.x) < s.w / 2, `off the strip at ${t.toFixed(1)}: ${p.x}`);
    if (p.seen && last.seen) assert.ok(Math.abs(p.x - last.x) < 5.5, `jumps at ${t.toFixed(1)}: ${last.x} -> ${p.x}`);
    last = p;
  }
  assert.ok(Math.abs(flight(FLIGHT - 0.01).x - flight(0).x) < 1);
});

test('the jetty by the lake reaches the water', () => {
  const s = siteOf('lakeside');
  assert.ok(inLake(...sitePoint(s, 13, 43)) && !inLake(...sitePoint(s, 13, 25)));
  assert.ok(CURB > 0);
});
