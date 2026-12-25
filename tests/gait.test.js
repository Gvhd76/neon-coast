import test from 'node:test';
import assert from 'node:assert/strict';
import { createCharacterMesh, randomAppearance } from '../src/entities/CharacterModel.js';
import { CharacterAnimator } from '../src/entities/CharacterAnimator.js';
import { RNG } from '../src/core/math.js';

const state = (speed) => ({ mode: 'locomotion', speed, vy: 0, t: 0, moveX: 0, moveZ: 1, crouch: 0, tuck: 0, aim: 0, pitch: 0, turn: 0, reload: -1 });

test('starting, stopping dead and changing pace never spoils the pose', () => {
  const dice = new RNG(3);
  const rng = () => dice.next();
  // (Near people have their feet pinned to the ground, those far away do not.)
  for (const lite of [false, true]) {
    const mesh = createCharacterMesh(randomAppearance(rng), 0);
    const anim = new CharacterAnimator(mesh);
    anim.owner = { x: 0, z: 0, y: 0, heading: 0, animState: state(0) };
    anim.lite = lite;
    for (const v of [1.4, 0, 5, 0, 7.5, 0.01, 0, 3, 1e-9, 0]) {
      for (let i = 0; i < 25; i++) {
        anim.owner.z += v / 60;
        anim.update(1 / 60, state(v));
        assert.ok(Number.isFinite(anim.drop), `the pelvis at ${v} m/s, frame ${i}, lite ${lite}`);
        assert.ok(Array.from(anim.cur).every(Number.isFinite), `a joint at ${v} m/s, frame ${i}, lite ${lite}`);
      }
    }
  }
});
