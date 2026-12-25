import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Player } from '../src/entities/Player.js';
import { PedMind } from '../src/ai/PedMind.js';

const get = (o, k) => Object.getOwnPropertyDescriptor(Player.prototype, k).get.call(o);
/** The player with only what these getters read. */
const player = (state, vehicle, more = {}) => {
  const p = { state, vehicle, alive: true, x: 0, z: 0, ...more };
  p.inVehicle = get(p, 'inVehicle');
  p.ride = get(p, 'ride');
  return p;
};

test('walking up to a car, there is no vehicle to read yet', () => {
  const v = { speed: 9 };
  assert.equal(player('enter', null).inVehicle, true);
  assert.equal(player('enter', null).ride, null);
  assert.equal(player('enter', v).ride, v);
  assert.equal(player('drive', v).ride, v);
  assert.equal(player('foot', v).ride, null);
});

test('somebody having words with a player who walks off to a car does not stop the game', () => {
  const confront = (pl) => {
    const p = { ch: { x: 1, z: 0, animState: {} }, look: {}, act: { kind: 'confront', who: 'player', x: 0, z: 0, t: 0, end: 9, said: 0, n: 1 } };
    const mind = Object.assign(Object.create(PedMind.prototype), { game: { player: pl }, peds: { clock: 0 }, say() {}, done() {}, go: () => [0, 0] });
    mind.steer(p, 1 / 60);
    return p.act;
  };
  assert.ok(confront(player('enter', null)).t < 1); // goes on talking
  assert.equal(confront(player('drive', { speed: 9 })).t, 9); // gone: that is that
});

test('nothing outside the player reads the vehicle on the strength of inVehicle', () => {
  const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js') && !f.endsWith('Player.js'));
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /inVehicle (\?|&&) (\w+\.)*vehicle\b/, f);
});
