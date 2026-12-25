import test from 'node:test';
import assert from 'node:assert/strict';
import { STORY_MISSIONS } from '../src/missions/data/index.js';
import { LEVELS, allLevels, atLevel } from '../src/missions/data/levels.js';
import { JOBS } from '../src/config/tuning.js';
import { inForest } from '../src/world/Wilds.js';
import { REMARKS } from '../src/missions/data/remarks.js';
import { CAST } from '../src/missions/data/people.js';
import { STEPS } from '../src/missions/steps.js';
import { StoryMission, starsFor, average, snapshotAt, validSnapshot, freshMemory, peopleOf } from '../src/missions/StoryMission.js';
import { kerbStop, routeLength } from '../src/missions/stops.js';
import { PLACES, QUARTERS, STREETS, SHOPS, PEOPLE } from '../src/config/names.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';
import { trackOf } from '../src/missions/action.js';
import { DECK, DECK_STALLS, deckAt } from '../src/world/ParkingLayout.js';
import { RoadNetwork } from '../src/world/RoadNetwork.js';
import { groundHeightAt, onRoad, plotOf, plotPoint, waterDepthAt } from '../src/world/CityLayout.js';

const roads = new RoadNetwork();
const LATIN = /[A-Za-z]/;
const text = (s) => {
  assert.ok(typeof s === 'string' && s.trim(), 'empty line');
  assert.ok(!LATIN.test(s) && !/[يك]/.test(s), s);
};

test('every mission file is complete and refers to things that exist', () => {
  const ids = new Set();
  for (const d of [...STORY_MISSIONS, ...allLevels().filter((k) => k.level)]) {
    const key = d.id + (d.level || '');
    assert.ok(!ids.has(key), key);
    ids.add(key);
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
        if (o.place) assert.ok(QUARTERS[o.place] || PLACES[o.place], o.place);
        if (o.street) assert.ok(STREETS[o.street], o.street);
        if (o.shop) assert.ok(SHOPS[o.shop], o.shop);
      }
      if (s.do === 'sign') {
        for (const o of s.stops) for (const [who, line] of [...o.say, ...(o.come || [])]) (text(line), assert.ok(PEOPLE[who], who));
        for (const o of s.stops) assert.ok(o.who && !o.thugs === !o.come);
      } else for (const o of s.stops || []) (text(o.say), assert.ok(o.keep > 60));
      for (const [who, line] of [...(s.raid || []), ...(s.hunters?.say || [])]) (text(line), assert.ok(PEOPLE[who], who));
      for (const c of [...(Array.isArray(s.cars) ? s.cars : []), ...(s.pests || []), ...(s.hunters?.cars || [])]) assert.ok(VEHICLES[c.model], c.model);
      for (const [who, line] of s.stops ? [] : s.say || []) (text(line), assert.ok(PEOPLE[who], who));
      for (const [who, line] of [...(s.words || []), ...(s.come || []), ...(s.gives || []), ...(s.flees || []), ...(s.cuffs || []), ...(s.help?.say || [])]) (text(line), assert.ok(PEOPLE[who], who));
      for (const [at, who, line] of s.ride || []) (text(line), assert.ok(at > 0 && PEOPLE[who], who));
    }
  }
  for (const lines of Object.values(REMARKS)) for (const l of lines) text(l);
});

test('missions start on the pavement and every stop is at a kerb', () => {
  for (const d of [...STORY_MISSIONS, ...allLevels()]) {
    assert.ok(groundHeightAt(...d.start) > 0.05, `${d.id} starts on the road`);
    const stops = d.stages.flatMap((s) => (s.stops ? s.stops.map((o) => o.at) : s.at ? [s.at] : []));
    for (const at of [d.ride.at, ...stops]) {
      const k = kerbStop(roads, ...at);
      assert.ok(Math.hypot(k.x - at[0], k.z - at[1]) < 14, `${d.id} ${d.level} ${at}: the kerb is far away (${Math.round(k.x)}, ${Math.round(k.z)})`);
      if (inForest(at[0])) continue; // (beside a track there is no kerb)
      assert.ok(groundHeightAt(k.x, k.z) < 0.05, `${d.id} ${at}: the car is not on the road`);
      assert.ok(groundHeightAt(k.sx, k.sz) > 0.05, `${d.id} ${at}: no pavement`);
    }
  }
});

test('missions are long enough for three minutes of driving', () => {
  for (const d of STORY_MISSIONS) {
    if (d.tracks && d.id !== 'defend') continue;
    let [x, z] = d.ride.at;
    let len = 0;
    for (const s of d.stages) {
      for (const at of s.stops ? s.stops.map((o) => o.at) : s.at ? [s.at] : []) {
        len += routeLength(roads, x, z, ...at);
        [x, z] = at;
      }
    }
    assert.ok(len > (d.id === 'defend' ? 800 : 1500) && len < 4500, `${d.id}: ${Math.round(len)} m`);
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
  for (const d of [...STORY_MISSIONS, ...allLevels()]) {
    for (let n = 1; n < d.stages.length; n++) {
      const s = JSON.parse(JSON.stringify(snapshotAt(roads, d, n)));
      assert.ok(validSnapshot(d, s), `${d.id} ${n}`);
    }
    const good = snapshotAt(roads, d, 1);
    for (const bad of [null, 'x', {}, { ...good, rev: 0 }, { ...good, stage: 99 }, { ...good, stage: 0 }, { ...good, ride: null }, { ...good, mem: null }, { ...good, mem: { ...good.mem, rider: 'nobody' } }]) assert.ok(!validSnapshot(d, bad));
    assert.equal(freshMemory(d).crates?.length, d.crates);
    const keeps = d.stages.findIndex((k) => STEPS[k.do].keeps);
    if (keeps > 0) assert.ok(!validSnapshot(d, { ...snapshotAt(roads, d, keeps), mem: freshMemory(d) }));
  }
  assert.ok(StoryMission);
});

test('the tracks of convoy, thief and race follow the streets', () => {
  for (const d of STORY_MISSIONS.filter((k) => k.tracks)) {
    const own = d.stages.filter((s) => s.from !== undefined);
    // (The shop's tracks are only the last stretch of the men who come for it.)
    assert.ok(own.length || d.stages.some((s) => s.cars?.every((c) => d.tracks[c.way])));
    own.forEach((s, i) => {
      const T = trackOf(d, s.way);
      assert.ok(s.from < T.length && (s.to ?? 0) <= T.length, `${d.id}: ${T.length}`);
      if (s.to && i) assert.equal(s.from, own[i - 1].to);
      for (const p of s.pests || []) assert.ok(p.at > s.from && p.at < s.to - 80 && p.gap < d.convoy.cars.length - 1);
    });
    let total = 0;
    d.tracks.forEach((_, n) => {
      const T = trackOf(d, n);
      total += T.length;
      let off = 0;
      for (let k = 0; k < T.length; k += 2.5) {
        const p = T.at(k, {});
        if (!onRoad(p.x, p.z)) off++;
        assert.ok(waterDepthAt(p.x, p.z) === 0, `${d.id} ${n} ${k}`);
      }
      assert.ok(off * 2.5 < ({ thief: 330, azadi: 40 }[d.id] || 1), `${d.id}: ${off * 2.5} m off the road`);
      if (own.length) assert.ok(Math.abs(T.find(T.at(100, {}).x, T.at(100, {}).z, 90) - 100) < 1);
    });
    // (Following somebody slowly takes its time, and goes on on foot.)
    if (own.length) assert.ok(total > ({ tail: 850, arrest: 1200, wedding: 1200, azadi: 1200 }[d.id] || 1300), `${d.id}: ${total}`);
  }
});

test('the fights: never too many at once, close to the shop or on the square', () => {
  const d = STORY_MISSIONS.find((k) => k.id === 'defend');
  const waves = d.stages.filter((s) => s.do === 'defend');
  assert.equal(waves.length, 3);
  let last = 0;
  for (const w of waves) {
    const men = w.cars.flatMap((c) => c.men);
    assert.ok(men.length > last - 1 && men.length <= 5);
    last = men.length;
    for (const c of w.cars) {
      const T = trackOf(d, c.way);
      const p = T.at(T.length, {});
      assert.ok(Math.hypot(p.x - d.shop.x, p.z - d.shop.z) < 26, 'they stop near the shop');
    }
  }
  const a = STORY_MISSIONS.find((k) => k.id === 'azadi');
  for (const s of a.stages.filter((k) => k.do === 'arena')) {
    const men = [...s.men, ...(s.help?.men || [])];
    assert.ok(men.length <= 5);
    for (const m of men) assert.ok(!onRoad(...m.at) && Math.hypot(m.at[0] - a.centre[0], m.at[1] - a.centre[1]) < a.stay, `${m.at}`);
  }
  assert.ok(a.stages.some((s) => s.men?.some((m) => m.boss && m.spare > 0)));
});

test('the case against Shapour: one mission after another, everybody signs, he runs into the road block', () => {
  const by = (id) => STORY_MISSIONS.find((k) => k.id === id);
  const p = by('petition');
  const a = by('arrest');
  assert.equal(p.after, 'azadi');
  assert.equal(a.after, 'petition');
  for (const d of STORY_MISSIONS) if (d.after) assert.ok(STORY_MISSIONS.indexOf(by(d.after)) < STORY_MISSIONS.indexOf(d));
  // Whoever signed is there to see it, and before the magistrate.
  const sign = p.stages.find((s) => s.do === 'sign');
  const crowd = p.stages.find((s) => s.do === 'crowd');
  for (const o of sign.stops) {
    assert.ok(crowd.people.includes(o.who), o.who);
    assert.ok(a.watchers.people.includes(o.who), o.who);
  }
  assert.equal(crowd.people[0], crowd.who);
  // Long enough to get round even without a single mistake, not for ever.
  assert.ok(100 / p.gauge.fade + (sign.stops.length * p.gauge.sign) / p.gauge.fade > 260);
  // The yard: off the street and within reach.
  const raid = a.stages.find((s) => s.do === 'raid');
  for (const m of [...raid.men, ...raid.help.men]) {
    assert.ok(!onRoad(...m.at) && Math.hypot(m.at[0] - a.centre[0], m.at[1] - a.centre[1]) < a.stay, `${m.at}`);
    assert.ok(m.spare > 12, 'they give up');
  }
  // The road block is across the end of his way, and he gets round it on foot.
  const T = trackOf(a);
  const end = T.at(T.length, {});
  for (const [x, z] of a.wall) assert.ok(onRoad(x, z) && Math.hypot(x - end.x, z - end.z) > 8 && Math.hypot(x - end.x, z - end.z) < 20);
  const path = a.stages.find((s) => s.do === 'nab').path;
  let [x, z] = path[0];
  let len = 0;
  for (const q of path.slice(1)) {
    len += Math.hypot(q[0] - x, q[1] - z);
    [x, z] = q;
  }
  assert.ok(len > 120 && len < 260, `${len}`);
});

test('the car park: two decks that a car can climb to, with a place for every car of the mission', () => {
  // Up both ramps and into the upper row without a step.
  const way = [[81, -81], [79, -81], [65, -81], [45, -80], [45, -75], [45, -63], [45, -59], [60, -59], [60, -67]];
  const height = (x, z) => groundHeightAt(...plotPoint(plotOf('parking'), x, z));
  let last = height(...way[0]);
  for (let i = 1; i < way.length; i++) {
    for (let k = 0; k <= 60; k++) {
      const h = height(way[i - 1][0] + ((way[i][0] - way[i - 1][0]) * k) / 60, way[i - 1][1] + ((way[i][1] - way[i - 1][1]) * k) / 60);
      assert.ok(Math.abs(h - last) < 0.12, `${way[i]} ${k}: ${last} to ${h}`);
      last = h;
    }
  }
  assert.ok(Math.abs(last - (DECK.base + 2 * DECK.storey)) < 1e-9);
  assert.equal(deckAt(72, -65), null);
  const { cars } = STORY_MISSIONS.find((d) => d.id === 'stolen').stages.find((s) => s.do === 'search');
  assert.ok(cars.length <= DECK_STALLS.upper.length);
  assert.equal(cars.filter((c) => c.right).length, 1);
});

test('the story is one chain: every chapter follows the one before it', () => {
  const story = STORY_MISSIONS.filter((d) => !d.job);
  assert.deepEqual(story.map((d) => d.id), ['wedding', 'thief', 'stolen', 'nightrace', 'tail', 'defend', 'azadi', 'petition', 'arrest']);
  assert.equal(story[0].after, undefined);
  for (let i = 1; i < story.length; i++) assert.equal(story[i].after, story[i - 1].id);
});

test('free jobs: five levels, each longer or faster, harder and better paid', () => {
  assert.equal(JOBS.pay.length, JOBS.levels);
  for (let i = 1; i < JOBS.levels; i++) assert.ok(JOBS.pay[i] > JOBS.pay[i - 1]);
  const steps = (list, up) => list.every((x, i) => !i || (up ? x >= list[i - 1] : x <= list[i - 1])) && list.at(-1) !== list[0] && list.length === JOBS.levels;
  assert.ok(steps(JOBS.race.pace, true) && steps(JOBS.race.limit, false) && steps(JOBS.delivery.drops, true) && steps(JOBS.delivery.time, false) && steps(JOBS.delivery.damage, true) && steps(JOBS.timed.time, false) && steps(JOBS.heat.stars, true));
  const jobs = STORY_MISSIONS.filter((d) => d.job);
  assert.deepEqual(jobs.map((d) => d.id), Object.keys(LEVELS));
  for (const d of jobs) {
    assert.equal(LEVELS[d.id].length, JOBS.levels);
    assert.equal(atLevel(d, 1), d);
    let pay = d.pay.base + d.pay.bonus;
    for (let n = 2; n <= JOBS.levels; n++) {
      const k = atLevel(d, n);
      assert.equal(k, atLevel(d, n)); // (made once)
      assert.ok(k.pay.base + k.pay.bonus > pay, `${d.id} ${n}`);
      pay = k.pay.base + k.pay.bonus;
      assert.ok(k.rev !== d.rev && k.level === n);
      if (d.crates) assert.equal(k.stages.reduce((a, s) => a + (s.do === 'load' ? s.count : 0), 0), d.crates);
      // A save point of one level is not taken for one of another.
      assert.ok(!validSnapshot(d, snapshotAt(roads, k, 1)));
      // Into the forest at night: that is where the beasts are.
      const wild = k.stages.some((s) => (s.stops || [s]).some((o) => o.at && inForest(o.at[0])));
      assert.ok(!k.wild || (wild && k.night), `${d.id} ${n}`);
      if (n === JOBS.levels) assert.ok(k.wild && k.night);
    }
  }
});

test('the orders of the courier can be delivered hot, but not by dawdling', () => {
  for (const d of allLevels().filter((k) => k.id === 'courier')) {
    let at = d.ride.at;
    let len = 0;
    for (const s of d.stages[1].stops) {
      // (In the order they are listed: the ones that cool first, first.)
      len += routeLength(roads, ...at, ...s.at);
      at = s.at;
      const warm = 1 - (len / 13 + 4) / s.keep;
      if (d.level) assert.ok(warm > 0.25 && warm < 0.86, `${d.level} ${s.dish}: ${Math.round(len)} m, ${warm.toFixed(2)} left`);
    }
  }
});

test('the stolen car waits on the upper deck of the car park, wherever that is on the map', async () => {
  const { STEPS } = await import('../src/missions/steps.js');
  const d = STORY_MISSIONS.find((k) => k.id === 'stolen');
  const p = STEPS.escape.spot(d, d.stages.find((s) => s.do === 'escape'));
  assert.ok(groundHeightAt(p.x, p.z) > 5, `${p.x}, ${p.z}`);
});
