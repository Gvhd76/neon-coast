import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FLASH, GUNS, IMPACT, MARKS, TRACER } from '../src/config/weapons.js';
import { rayGeometry, solidNormal } from '../src/combat/Impacts.js';
import { makeOBB, makeCircle } from '../src/physics/Collision.js';
import { Facades } from '../src/world/Facades.js';
import { TILE, windowAt } from '../src/world/Textures.js';
import { Tracers } from '../src/fx/Tracers.js';
import { FlashLight } from '../src/fx/FlashLight.js';
import { TYPES } from '../src/fx/Particles.js';
import { remove, writeJSON } from '../src/core/storage.js';
import { pickLevel, QUALITY, Settings } from '../src/core/Settings.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('every material a bullet can meet has its own effect', () => {
  const kinds = ['metal', 'concrete', 'glass', 'wood', 'soil', 'asphalt', 'sand', 'water'];
  for (const k of kinds) {
    const M = IMPACT[k];
    assert.ok(M?.bits.length && M.color.length === 3, k);
    for (const [bit, n] of M.bits) assert.ok(TYPES[bit] && n > 0, `${k}: ${bit}`);
    if (M.mark) assert.ok(M.size > 0.03 && M.size < 0.6, k);
  }
  // Metal, concrete, glass, wood and earth look different, the bits and the mark.
  const five = kinds.slice(0, 5).map((k) => IMPACT[k]);
  assert.equal(new Set(five.map((M) => M.mark)).size, 5);
  assert.equal(new Set(five.map((M) => M.bits[0][0])).size, 5);
  for (const id of Object.keys(GUNS)) if (GUNS[id].clip) assert.ok(FLASH[id]?.light > 0, id);
  assert.ok(MARKS.count.low < MARKS.count.medium && MARKS.count.medium < MARKS.count.high);
});

test('a bullet finds the exact triangle it meets, with the normal towards the gun', () => {
  const g = new THREE.BoxGeometry(2, 2, 2);
  const o = new THREE.Vector3(0.3, 0.2, 5);
  const d = new THREE.Vector3(0, 0, -1);
  const h = rayGeometry(g, o, d, 0, 20);
  near(h.t, 4);
  near(h.z, 1);
  // From inside: the wall on the far side, its normal still towards the gun.
  const i = rayGeometry(g, new THREE.Vector3(0.3, 0.2, 0), d, 0, 20);
  near(i.t, 1);
  near(i.z, 1);
  assert.equal(rayGeometry(g, o, d, 0, 3.5), null, 'too far');
  assert.equal(rayGeometry(g, new THREE.Vector3(1.5, 0, 5), d, 0, 20), null, 'past it');
  assert.ok(rayGeometry(g.toNonIndexed(), o, d, 0, 20), 'without an index');
});

test('the way out of boxes and posts', () => {
  const n = new THREE.Vector3();
  const box = makeOBB(10, 5, 2, 1, 0, 0, 3);
  solidNormal(box, 12, 1, 5.2, n);
  near(Math.abs(n.x), 1);
  assert.ok(n.x > 0);
  solidNormal(box, 10.3, 3, 5, n);
  near(n.y, 1);
  const turned = makeOBB(0, 0, 2, 1, 0.6, 0, 3);
  for (const [u, v] of [[2, 0.2], [-2, 0.2], [0.4, 1], [0.4, -1]]) {
    // A point on the side, back in the world.
    const x = u * turned.c + v * turned.s;
    const z = -u * turned.s + v * turned.c;
    solidNormal(turned, x, 1, z, n);
    near(n.length(), 1);
    assert.ok(n.x * x + n.z * z > 0, 'out of it');
  }
  const post = makeCircle(3, 3, 0.5, 0, 4);
  solidNormal(post, 3, 1, 3.5, n);
  near(n.z, 1);
});

test('walls know their windows', () => {
  assert.ok(windowAt(TILE.GLASS2, 0.5, 0.5));
  assert.ok(!windowAt(TILE.BRICK, 0.05, 0.5));
  const F = new Facades();
  // A wall along x at z = 0, seen from +z (left to right: from -x to +x).
  F.add([-5, 0], [5, 0], 0, 4, TILE.BRICK, 2, 1);
  const w = F.hit(-2.5, 2, 3, 0, 0, -1, 3.1);
  assert.equal(w.mat, 'glass');
  near(w.t, 3);
  near(w.nz, 1);
  assert.equal(F.hit(-4.9, 2, 3, 0, 0, -1, 3).mat, 'concrete');
  assert.equal(F.hit(-2.5, 2, -3, 0, 0, 1, 3), null, 'from behind');
  assert.equal(F.hit(-2.5, 6, 3, 0, 0, -1, 3), null, 'above it');
  F.add([-5, 20], [5, 20], 0, 4, TILE.ROLLUP, 2, 1);
  assert.equal(F.hit(0, 1, 23, 0, 0, -1, 3).mat, 'metal');
});

test('tracers come from a fixed pool', () => {
  const scene = new THREE.Scene();
  const cam = new THREE.Vector3(0, 2, 5);
  const T = new Tracers(scene);
  const all = [...T.items];
  const n = scene.children.length;
  for (let i = 0; i < 400; i++) {
    T.add(0, 1, 0, 30, 1, i % 7);
    if (i % 20 === 0) T.update(1 / 60, cam);
  }
  assert.equal(T.items.length, TRACER.max);
  assert.ok(T.items.every((it, i) => it === all[i]), 'the same objects all along');
  assert.equal(scene.children.length, n);
  for (let i = 0; i < 60; i++) T.update(1 / 60, cam);
  assert.ok(T.items.every((it) => !it.on), 'all gone after a second');
});

test('the light of a shot lasts a moment', () => {
  const L = new FlashLight();
  L.flash(0, 1, 0, 8, 3, [1, 0.7, 0.4], FLASH.time);
  L.apply(new THREE.PerspectiveCamera());
  L.update(FLASH.time / 2);
  L.update(FLASH.time);
  L.update(0.01);
  L.apply(new THREE.PerspectiveCamera());
  L.clear();
  assert.ok(FLASH.time > 0.02 && FLASH.time < 0.12);
});

test('the automatic level suits the device', () => {
  const phone = { mobile: true, cores: 8, mem: 6 };
  assert.equal(pickLevel({ mobile: false }), 'high');
  assert.equal(pickLevel({ ...phone, gpu: 'ANGLE (Qualcomm, Adreno (TM) 619, OpenGL ES 3.2)' }), 'medium');
  assert.equal(pickLevel({ ...phone, gpu: 'Adreno (TM) 740' }), 'high');
  assert.equal(pickLevel({ ...phone, gpu: 'Adreno (TM) 506' }), 'low');
  assert.equal(pickLevel({ ...phone, gpu: 'Mali-G57 MC2' }), 'medium');
  assert.equal(pickLevel({ ...phone, gpu: 'Mali-G510' }), 'medium');
  assert.equal(pickLevel({ ...phone, gpu: 'Mali-G52' }), 'low');
  assert.equal(pickLevel({ ...phone, gpu: 'Mali-G715' }), 'high');
  assert.equal(pickLevel({ ...phone, mem: 3, gpu: 'Mali-G715' }), 'low');
  assert.equal(pickLevel(phone), 'medium');
});

test('settings: automatic for new players, choices kept, one level at a time', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Android', hardwareConcurrency: 8, deviceMemory: 8 } });
  const key = 'neoncoast.settings.v1';
  try {
    const fresh = new Settings();
    assert.deepEqual([fresh.get('quality'), fresh.level], ['auto', 'medium']);
    assert.equal(fresh.preset, QUALITY.medium);
    // It learns for the next start, not for now; what was too much is not tried again.
    fresh.learn(1);
    assert.equal(fresh.level, 'medium');
    const second = new Settings();
    assert.equal(second.level, 'high');
    second.learn(-1);
    const third = new Settings();
    assert.equal(third.level, 'medium');
    third.learn(1);
    assert.equal(new Settings().level, 'medium');
    // From before v1.29: the old guess (medium here) becomes automatic, any other level was chosen.
    writeJSON(key, { quality: 'medium', musicVolume: 0.2 });
    const old = new Settings();
    assert.deepEqual([old.get('quality'), old.level, old.get('musicVolume')], ['auto', 'medium', 0.2]);
    writeJSON(key, { quality: 'low' });
    const chosen = new Settings();
    chosen.learn(1);
    assert.deepEqual([chosen.get('quality'), chosen.level], ['low', 'low']);
    // Chosen by hand after that: nothing touches it.
    chosen.set('quality', 'medium');
    assert.deepEqual([new Settings().get('quality'), new Settings().level], ['medium', 'medium']);
    writeJSON(key, { quality: 'nonsense' });
    assert.equal(new Settings().level, 'medium');
  } finally {
remove(key);
    if (had) Object.defineProperty(globalThis, 'navigator', had);
    else delete globalThis.navigator;
  }
});
