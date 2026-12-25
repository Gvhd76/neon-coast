import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FaceMotion, HERO_FACE, MOVES, faceTable } from '../src/entities/HeroFace.js';

const AT = Object.fromEntries(MOVES.map((n, i) => [n, i]));
const calm = { mode: 'locomotion', speed: 0 };
const body = { hitT: 9, landT: 9, landK: 0, turnSm: 0 };
const seeded = (n = 7) => () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646;
/** Runs the face for some seconds; returns the largest and the last value of every move. */
function run(face, s, a, sec) {
  const top = new Float32Array(MOVES.length);
  let blinks = 0;
  let shut = false;
  for (let t = 0; t < sec; t += 1 / 60) {
    face.update(1 / 60, s, a);
    const m = HERO_FACE.moves.value;
    for (let i = 0; i < m.length; i++) {
      assert.ok(Number.isFinite(m[i]) && m[i] >= 0 && m[i] <= 1.2, `${MOVES[i]} = ${m[i]}`);
      top[i] = Math.max(top[i], m[i]);
    }
    const now = m[AT.blink] > 0.8;
    if (now && !shut) blinks++;
    shut = now;
  }
  return { top, last: Float32Array.from(HERO_FACE.moves.value), blinks };
}

test('he blinks a natural number of times in a minute', () => {
  const r = run(new FaceMotion(seeded()), calm, body, 60);
  assert.ok(r.blinks >= 8 && r.blinks <= 35, `${r.blinks} blinks`);
  assert.ok(r.top[AT.blink] > 0.95, 'the lids close all the way');
});

test('the eyes narrow over a gun, and the look stays on the target', () => {
  const f = new FaceMotion(seeded(3));
  const r = run(f, { ...calm, aim: true }, body, 6);
  assert.ok(r.last[AT.squint] > 0.5);
  assert.ok(Math.abs(HERO_FACE.gaze.value.x) < 0.05);
});

test('a blow shows in the face and passes', () => {
  const f = new FaceMotion(seeded(5));
  run(f, calm, body, 1);
  const a = { ...body, hitT: 0, hitK: 1 };
  let worst = 0;
  for (let t = 0; t < 2.5; t += 1 / 60) {
    a.hitT = t;
    f.update(1 / 60, calm, a);
    worst = Math.max(worst, HERO_FACE.moves.value[AT.pain]);
  }
  assert.ok(worst > 0.7, `pain ${worst}`);
  assert.ok(HERO_FACE.moves.value[AT.pain] < 0.05);
});

test('a long sprint leaves him panting, a rest cures it', () => {
  const f = new FaceMotion(seeded(9));
  assert.ok(run(f, { mode: 'locomotion', speed: 7 }, body, 8).top[AT.open] > 0.25);
  run(f, calm, body, 14);
  assert.ok(f.breath < 0.05);
});

test('dead: the eyes close and stay closed', () => {
  const f = new FaceMotion(seeded(2));
  const r = run(f, { mode: 'dead' }, body, 4);
  assert.ok(r.last[AT.blink] > 0.95);
});

test('the table in hero.glb fits the shader: its moves in the same order, vertices within it', () => {
  const b = readFileSync(new URL('../public/assets/hero.glb', import.meta.url));
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const bin = 20 + b.readUInt32LE(12) + 8;
  const mv = j.meshes[0].extras.moves;
  assert.deepEqual(mv.channels, MOVES);
  assert.equal(j.accessors[mv.accessor].count, mv.count * MOVES.length);
  const read = (i, T) => {
    const a = j.accessors[i];
    const off = bin + (j.bufferViews[a.bufferView].byteOffset || 0);
    return new T(b.buffer.slice(b.byteOffset + off, b.byteOffset + off + j.bufferViews[a.bufferView].byteLength));
  };
  let moving = 0;
  j.meshes[0].extras.parts.forEach((n, i) => {
    const p = j.meshes[0].primitives[i];
    if (!['body', 'body1', 'body2', 'beard', 'face'].includes(n)) return;
    const fid = read(p.attributes._FID, Float32Array);
    const pos = read(p.attributes.POSITION, Float32Array);
    fid.forEach((f, v) => {
      const at = Math.floor(Math.abs(f) + 0.5); // (below zero: inside the mouth)
      assert.ok(at < mv.count);
      if (at > 0) {
        moving++;
        assert.ok(pos[3 * v + 1] > 1.4, `${n}: a moving vertex at y ${pos[3 * v + 1]}`);
      }
    });
  });
  assert.ok(moving > 2000, `${moving} moving vertices`);
  const d = read(mv.accessor, Int16Array);
  let most = 0;
  for (const x of d) most = Math.max(most, Math.abs(x));
  assert.ok(most > 300 && most < 4000, `largest move ${most / 100} mm`);
  // The first vertex of the table is the one that does not move.
  for (let i = 0; i < 3 * MOVES.length; i++) assert.equal(d[i], 0);
  faceTable(d, mv.count);
  const t = HERO_FACE.table.value;
  const k = 3 * (5 * MOVES.length + AT.open);
  assert.ok(Math.abs(t.image.data[4 * (k / 3) + 1] - d[k + 1] * 1e-5) < 1e-9);
  assert.ok(t.image.width * t.image.height >= mv.count * MOVES.length);
});
