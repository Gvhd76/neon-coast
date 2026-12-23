import test from 'node:test';
import assert from 'node:assert/strict';
import { SYMBOLS, layers, spread, symbolSVG } from '../src/ui/Symbols.js';
import { MAP_PLACES, placeAbout, placeCost } from '../src/ui/MapPlaces.js';
import { setLanguage, t } from '../src/core/i18n.js';
import { inWorld, onRoad } from '../src/world/CityLayout.js';

test('no two symbols share a picture, and plates differ by kind', () => {
  const art = Object.values(SYMBOLS).map((s) => JSON.stringify(s.art));
  assert.equal(new Set(art).size, art.length);
  const plates = {};
  for (const id in SYMBOLS) (plates[SYMBOLS[id].kind] ||= new Set()).add(layers(id)[0].d);
  for (const k in plates) assert.equal(plates[k].size, 1, k);
  assert.equal(new Set(Object.values(plates).map((s) => [...s][0])).size, 4);
});

test('the state of a mission shows in shape, not only in colour', () => {
  const ready = layers('race').length;
  assert.ok(layers('race', 'done').length > ready);
  assert.ok(layers('race', 'locked').length > ready);
  assert.notEqual(layers('race', 'locked')[0].fill, layers('race')[0].fill);
  assert.match(symbolSVG('race', 'locked'), /^<svg/);
});

test('every place on the map has a symbol, a name, a line of text and a reachable spot', () => {
  setLanguage('fa');
  assert.deepEqual(new Set(MAP_PLACES.map((p) => p.id)), new Set(['garage', 'gas', 'police', 'hospital', 'home', 'clothes', 'food', 'arms', 'dealer']));
  for (const p of MAP_PLACES) {
    assert.ok(SYMBOLS[p.symbol] && p.name && !/[A-Za-z]/.test(p.name + placeAbout(p.id) + placeCost(p.id)), p.id);
    assert.notEqual(placeAbout(p.id), `p_${p.id}`);
    assert.ok(inWorld(p.x, p.z) && !onRoad(p.x, p.z), p.id);
  }
  assert.equal(t('navigate'), 'مسیریابی');
});

test('symbols close together are moved apart, lone ones stay put', () => {
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 2 }, { x: 8, y: 0 }, { x: 300, y: 300 }];
  const out = spread(pts, 20);
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.ok(Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y) > 19.5, `${i},${j}`);
  assert.deepEqual(out[4], pts[4]);
  assert.deepEqual(spread(pts, 20), out);
  for (const p of out.slice(0, 4)) assert.ok(Math.hypot(p.x - 3, p.y) < 40);
});

test('the way on foot never makes a needless loop', async () => {
  const { RoadNetwork } = await import('../src/world/RoadNetwork.js');
  const roads = new RoadNetwork();
  const length = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
  for (const a of MAP_PLACES) {
    for (const b of MAP_PLACES) {
      if (a === b || Math.hypot(a.x - b.x, a.z - b.z) < 25) continue;
      const w = roads.walk(a.x, a.z, b.x, b.z);
      assert.deepEqual(w[w.length - 1], [b.x, b.z]);
      assert.ok(length(w) <= length(roads.route(a.x, a.z, b.x, b.z)) + 1);
      assert.ok(length(w) < (Math.abs(a.x - b.x) + Math.abs(a.z - b.z)) * 1.3 + 130, `${a.id} to ${b.id}: ${length(w)}`);
    }
  }
});
