import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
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

/** Walks a character along; `turn(t)` = which way they head. Returns what each frame looked like from behind. */
function stroll(v, turn, secs = 4) {
  const dice = new RNG(5);
  const mesh = createCharacterMesh(randomAppearance(() => dice.next()), 0);
  const anim = new CharacterAnimator(mesh);
  const o = (anim.owner = { x: 0, z: 0, y: 0, heading: 0, animState: state(v) });
  const group = mesh.parent || mesh;
  const bone = (n) => anim.bones.find((b) => b.name.toLowerCase() === n.toLowerCase());
  const P = [['upperLegL', 'lowerLegL', 'footL'], ['upperLegR', 'lowerLegR', 'footR']].map((l) => l.map(bone));
  const neck = bone('neck');
  const hips = bone('hips');
  const p = new Vector3();
  const frames = [];
  for (let i = 0; i < secs * 60; i++) {
    const was = o.heading;
    o.heading = turn(i / 60);
    o.x += (Math.sin(o.heading) * v) / 60;
    o.z += (Math.cos(o.heading) * v) / 60;
    anim.update(1 / 60, { ...state(v), turn: (o.heading - was) * 60 });
    group.position.set(o.x, 0, o.z);
    group.rotation.y = o.heading;
    group.updateMatrixWorld(true);
    const side = (b) => (b.getWorldPosition(p), (p.x - o.x) * Math.cos(o.heading) - (p.z - o.z) * Math.sin(o.heading));
    const up = (b) => (b.getWorldPosition(p), p.y);
    if (i < 60) continue;
    const legs = P.map(([h, k, f], j) => {
      const s = j ? -1 : 1;
      const u = (up(h) - up(k)) / Math.max(0.05, up(h) - up(f));
      return { foot: side(f) * s, low: up(f) < 0.12, knee: (side(k) - (side(h) + (side(f) - side(h)) * Math.min(1, u))) * s };
    });
    frames.push({ legs, lean: Math.atan2(side(neck) - side(hips), up(neck) - up(hips)) });
  }
  return frames;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

test('they walk and run with the feet close together and the knees pointing ahead', () => {
  for (const v of [1.3, 1.8, 4.4, 7.2]) {
    const F = stroll(v, () => 0).flatMap((f) => f.legs);
    const w = mean(F.filter((l) => l.low).map((l) => l.foot));
    assert.ok(w > 0.02 && w < 0.075, `each foot ${(w * 100).toFixed(1)} cm from the middle at ${v} m/s`);
    const out = Math.max(...F.map((l) => l.knee));
    assert.ok(out < 0.02, `a knee ${(out * 100).toFixed(1)} cm outwards at ${v} m/s`);
  }
});

test('changing direction does not tip them over', () => {
  const ease = (a, b, r) => (t) => a + (b - a) * (t < 2 ? 0 : 1 - Math.exp(-r * (t - 2)));
  for (const [v, r] of [[1.8, 11], [4.4, 8], [7.2, 6]])
    for (const to of [Math.PI / 2, -Math.PI / 2, 3]) {
      const lean = Math.max(...stroll(v, ease(0, to, r)).map((f) => Math.abs(f.lean))) * (180 / Math.PI);
      assert.ok(lean < 6, `${lean.toFixed(1)} degrees at ${v} m/s, turning ${to.toFixed(1)} rad`);
    }
});
