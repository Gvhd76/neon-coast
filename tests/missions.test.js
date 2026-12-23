import test from 'node:test';
import assert from 'node:assert/strict';
import { STORY_MISSIONS } from '../src/missions/data/index.js';
import { REMARKS } from '../src/missions/data/remarks.js';
import { CAST } from '../src/missions/data/people.js';
import { STEPS } from '../src/missions/steps.js';
import { StoryMission, starsFor, average, snapshotAt, validSnapshot, freshMemory, peopleOf } from '../src/missions/StoryMission.js';
import { kerbStop, routeLength } from '../src/missions/stops.js';
import { PLACES, STREETS, SHOPS, PEOPLE } from '../src/config/names.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';
import { groundHeightAt } from '../src/world/CityLayout.js';

const roads = new RoadNetwork();
const LATIN = /[A-Za-z]/;
const text = (s) => {
  assert.ok(typeof s === 'string' && s.trim(), 'empty line');
  assert.ok(!LATIN.test(s) && !/[يك]/.test(s), s);
};

test('every mission file is complete and refers to things that exist', () => {
  const ids = new Set();
  for (const d of STORY_MISSIONS) {
    assert.ok(!ids.has(d.id), d.id);
    ids.add(d.id);
    for (const k of ['name', 'line', 'about', 'starText']) {
      text(d[k].fa);
      assert.ok(d[k].en, `${d.id}.${k}.en`);
    }
    assert.ok(VEHICLES[d.ride.model], d.ride.model);
    assert.ok(CAST[d.giver] && PEOPLE[d.giver]);
    assert.equal(d.stages[0].do, 'board');
    assert.ok(d.stages[1].save, 'a retry needs a first save point');
    assert.ok(d.stars[0] < d.stars[1] && d.stars[1] < 1);
    for (const who of peopleOf(d)) assert.ok(CAST[who] && PEOPLE[who], who);
    for (const [who, line] of [...d.brief, ...d.end]) (text(line), assert.ok(PEOPLE[who], who));
    for (const s of d.stages) {
      assert.ok(STEPS[s.do], s.do);
      text(s.goal.fa.replace(/\{\w+\}/g, 'ا'));
      for (const o of [s, ...(s.stops || [])]) {
        if (o.place) assert.ok(PLACES[o.place], o.place);
        if (o.street) assert.ok(STREETS[o.street], o.street);
        if (o.shop) assert.ok(SHOPS[o.shop], o.shop);
      }
      for (const o of s.stops || []) (text(o.say), assert.ok(o.keep > 60));
      for (const [who, line] of s.stops ? [] : s.say || []) (text(line), assert.ok(PEOPLE[who], who));
      for (const [at, who, line] of s.ride || []) (text(line), assert.ok(at > 0 && PEOPLE[who], who));
    }
  }
  for (const lines of Object.values(REMARKS)) for (const l of lines) text(l);
});

test('missions start on the pavement and every stop is at a kerb', () => {
  for (const d of STORY_MISSIONS) {
    assert.ok(groundHeightAt(...d.start) > 0.05, `${d.id} starts on the road`);
    const stops = d.stages.flatMap((s) => (s.stops ? s.stops.map((o) => o.at) : s.at ? [s.at] : []));
    for (const at of [d.ride.at, ...stops]) {
      const k = kerbStop(roads, ...at);
      assert.ok(groundHeightAt(k.x, k.z) < 0.05, `${d.id} ${at}: the car is not on the road`);
      assert.ok(groundHeightAt(k.sx, k.sz) > 0.05, `${d.id} ${at}: no pavement`);
    }
  }
});

test('missions are long enough for three minutes of driving', () => {
  for (const d of STORY_MISSIONS) {
    let [x, z] = d.ride.at;
    let len = 0;
    for (const s of d.stages) {
      for (const at of s.stops ? s.stops.map((o) => o.at) : s.at ? [s.at] : []) {
        len += routeLength(roads, x, z, ...at);
        [x, z] = at;
      }
    }
    assert.ok(len > 1500 && len < 4500, `${d.id}: ${Math.round(len)} m`);
  }
});

test('stars follow the average result', () => {
  const d = { stars: [0.6, 0.85] };
  assert.equal(starsFor(d, 0), 1);
  assert.equal(starsFor(d, 0.6), 2);
  assert.equal(starsFor(d, 0.84), 2);
  assert.equal(starsFor(d, 0.85), 3);
  assert.equal(average([]), 0);
  assert.equal(average([1, 0.5]), 0.75);
});

test('a save point can be made for every stage and only good ones are taken back', () => {
  for (const d of STORY_MISSIONS) {
    for (let n = 1; n < d.stages.length; n++) {
      const s = JSON.parse(JSON.stringify(snapshotAt(roads, d, n)));
      assert.ok(validSnapshot(d, s), `${d.id} ${n}`);
    }
    const good = snapshotAt(roads, d, 1);
    for (const bad of [null, 'x', {}, { ...good, rev: 0 }, { ...good, stage: 99 }, { ...good, stage: 0 }, { ...good, ride: null }, { ...good, mem: null }, { ...good, mem: { ...good.mem, rider: 'nobody' } }]) assert.ok(!validSnapshot(d, bad));
    assert.equal(freshMemory(d).crates?.length, d.crates);
  }
  assert.ok(StoryMission);
});
