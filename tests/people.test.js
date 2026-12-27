import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RNG } from '../src/core/math.js';
import { composePerson, dress, peopleReady, usePeople } from '../src/entities/People.js';
import { policeAppearance, randomAppearance } from '../src/entities/CharacterModel.js';
import { castLook } from '../src/missions/Actor.js';
import { PEOPLE } from '../src/config/tuning.js';

// The people of the town (assets/people.bin): everybody the game can invent has to come out of it whole.
const buf = readFileSync(new URL('../public/assets/people.bin', import.meta.url));
await usePeople(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));

const rng = new RNG(77);
const rand = () => rng.next();
const crowd = [...Array.from({ length: 60 }, () => randomAppearance(rand)), ...Array.from({ length: 12 }, () => policeAppearance(rand))];

test('the file with the people is there and not heavier than a phone can fetch', () => {
  assert.ok(peopleReady());
  assert.ok(buf.length < 2.3e6, `${buf.length} bytes`);
});

test('anybody from the street is one whole body in three levels of detail', () => {
  for (const look of [...crowd, castLook('shapour')]) {
    const G = composePerson(look);
    assert.equal(G.length, 3);
    const n = G[0].attributes.position.count;
    assert.ok(n < 65536);
    const t = G.map((g) => g.index.count / 3);
    assert.ok(t[0] < 13000 && t[1] < t[0] * 0.6 && t[2] < t[1] * 0.6, `triangles ${t}`);
    for (const g of G) assert.ok(g.index.array.every((i) => i < n));
    const P = G[0].attributes.position;
    let top = 0;
    let low = 9;
    for (const i of G[0].index.array) {
      const y = P.getY(i);
      top = Math.max(top, y);
      low = Math.min(low, y);
    }
    assert.ok(top > 1.45 && top < 2.1 && low > -0.05 && low < 0.05, `from ${low} to ${top}`);
    const W = G[0].attributes.skinWeight;
    for (let i = 0; i < n; i += 13) assert.ok(Math.abs(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i) - 1) < 0.02, 'weights of the joints add up');
  }
});

test('nobody walks about undressed, and officers wear the uniform', () => {
  for (const look of crowd) {
    const D = dress(look);
    assert.ok(D.parts.some((p) => ['tee', 'tee_f', 'blouse', 'shirt', 'tucked', 'suit', 'jacket', 'polo', 'hoodie', 'sweater'].includes(p)), `${D.parts}`);
    assert.ok(D.parts.some((p) => ['jeans', 'jeans_f', 'trousers', 'shorts', 'tucked'].includes(p)), `${D.parts}`);
    assert.ok(D.parts.some((p) => /shoes/.test(p)), `${D.parts}`);
  }
  for (const look of crowd.slice(60)) assert.ok(look.police && dress(look).parts.includes('tucked') !== !!look.fem);
});

test('the same look is the same person every time', () => {
  const look = crowd[3];
  assert.deepEqual(dress(look), dress({ ...look }));
});

test('under the clothes the skin is drawn in, and only there', () => {
  const look = crowd.find((l) => dress(l).parts.includes('blouse'));
  const deep = PEOPLE.tuck;
  const on = composePerson(look)[0].attributes.position;
  PEOPLE.tuck = 0;
  const off = composePerson(look)[0].attributes.position;
  PEOPLE.tuck = deep;
  let moved = 0;
  for (let i = 0; i < on.count; i++) {
    const d = Math.hypot(on.getX(i) - off.getX(i), on.getY(i) - off.getY(i), on.getZ(i) - off.getZ(i));
    assert.ok(d <= deep * 1.05, `${d}`);
    if (d > 0.002) moved++;
    if (on.getY(i) > 1.5) assert.ok(d === 0, 'the face stays as it is');
  }
  assert.ok(moved > 150, `${moved} points`);
});
