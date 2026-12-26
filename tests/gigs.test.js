import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG } from '../src/core/math.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';
import { DISHES, GIG_KINDS, GIG_RIDES, KITCHENS, MOODS, POINTS, RIDERS, makeOrder, payOf, ratingOf, stagesOf } from '../src/missions/orders.js';
import { STEPS } from '../src/missions/steps.js';
import { kerbStop } from '../src/missions/stops.js';
import { allLevels } from '../src/missions/data/levels.js';
import { CAST } from '../src/missions/data/people.js';
import { PLACES, QUARTERS, SHOPS, PEOPLE } from '../src/config/names.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';
import { GIGS } from '../src/config/tuning.js';
import { groundHeightAt } from '../src/world/CityLayout.js';

const roads = new RoadNetwork();
const rng = new RNG(5);
const some = (kind, n, more = {}) => Array.from({ length: n }, () => makeOrder(kind, { rng, roads, x: rng.range(-90, 480), z: rng.range(-320, 290), ...more }));

test('every place an order can begin or end at is a kerb with a pavement', () => {
  for (const [x, z, place] of [...POINTS, ...KITCHENS]) {
    assert.ok(QUARTERS[place] || PLACES[place] || SHOPS[place], place);
    const s = kerbStop(roads, x, z);
    assert.ok(Math.hypot(s.x - x, s.z - z) < 30, `${x},${z} is far from any street`);
    assert.ok(groundHeightAt(s.sx, s.sz) > 0.05, `nowhere to stand at ${x},${z}`);
  }
  for (const kind of GIG_KINDS) for (const m of GIG_RIDES[kind]) assert.ok(VEHICLES[m], m);
});

test('orders make sense: two different places, a fair way, a customer who exists, honest pay', () => {
  for (const kind of GIG_KINDS) {
    const list = some(kind, 60);
    const G = GIGS[kind];
    assert.ok(new Set(list.map((o) => o.who)).size >= 5, `${kind}: always the same people`);
    let odd = 0;
    for (const o of list) {
      assert.notEqual(`${o.from.x},${o.from.z}`, `${o.to.x},${o.to.z}`);
      assert.notEqual(o.from.place, o.to.place);
      if (o.way < G.way[0] || o.way > G.way[1]) odd++;
      assert.ok(CAST[o.who] && PEOPLE[o.who], o.who);
      assert.ok(o.pay >= G.base * 0.8 && Number.isInteger(o.pay));
      if (kind === 'courier') assert.ok(DISHES.includes(o.dish));
      if (kind === 'vanet') assert.ok(o.crates >= G.crates[0] && o.crates <= G.crates[1] && o.loader !== o.who);
      for (const s of stagesOf(o)) {
        assert.ok(STEPS[s.do], s.do);
        assert.ok(s.goal.fa && s.goal.en);
      }
    }
    assert.ok(odd <= 3, `${kind}: ${odd} of 60 too near or too far`);
  }
});

test('whoever is already waiting is not offered twice, and some come only at night', () => {
  for (let i = 0; i < 40; i++) assert.notEqual(some('taxi', 1, { not: ['nima', 'karimi'] })[0].who, 'nima');
  const late = RIDERS.filter((r) => r.night).map((r) => r.bye);
  assert.ok(!some('taxi', 80).some((o) => late.includes(o.bye)));
  assert.ok(some('taxi', 80, { night: true }).some((o) => late.includes(o.bye)));
});

test('better driving, a run of good orders and a car of one\'s own all pay more', () => {
  const [o] = some('taxi', 1);
  assert.equal(payOf(o, 1), o.pay);
  assert.equal(payOf(o, 0), Math.round(o.pay * (1 - GIGS.tip)));
  assert.ok(payOf(o, 1, 3) > payOf(o, 1, 1) && payOf(o, 1, 99) === payOf(o, 1, GIGS.streakMax) && payOf(o, 1, 0, true) > o.pay);
  assert.deepEqual([0, 0.2, 0.5, 0.8, 1].map(ratingOf), [1, 1, 3, 4, 5]);
  assert.ok(MOODS.care.tender > 1 && MOODS.rush.haste < 1);
});

test('everything the customers say has been recorded for the jobs of the story', () => {
  const said = new Set(allLevels().flatMap((d) => d.stages.flatMap((s) => [...(s.say || []), ...(s.stops || []).map((k) => [k.who, k.say])])).map(([who, text]) => `${who}|${text}`));
  for (const r of RIDERS) for (const text of [r.hello, r.bye]) if (text) assert.ok(said.has(`${r.who}|${text}`), text);
  for (const o of some('courier', 60)) assert.ok(said.has(`${o.who}|${o.bye}`), `${o.who}: ${o.bye}`);
});

test('an order never begins where they already stand', () => {
  for (const kind of GIG_KINDS)
    for (const [x, z] of [...KITCHENS, ...POINTS])
      for (let i = 0; i < 12; i++) {
        const o = makeOrder(kind, { rng, roads, x, z });
        assert.ok(Math.hypot(o.from.x - x, o.from.z - z) > 45, `${kind} at ${x},${z}`);
      }
});
