import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LOOK } from '../src/config/tuning.js';
import { QUALITY, SHED_STEPS } from '../src/core/Settings.js';
import { boulder, rockRelief } from '../src/world/Relief.js';
import { LAND, landMap } from '../src/fx/LandMap.js';
import { HOUSES, MIRRORED, Mirror, show } from '../src/fx/Mirror.js';
import { TYPES } from '../src/fx/Particles.js';
import { entryBends, entryBody, entryFoot } from '../src/entities/CarEntry.js';
import { getVehicleGeometry } from '../src/vehicles/VehicleModels.js';
import { VEHICLES } from '../src/vehicles/VehicleCatalog.js';

test('the relief of the rock has cracks, slopes and repeats without a seam', () => {
  const N = 128;
  const d = rockRelief(N).image.data;
  const px = (x, y, c) => d[(((y + N) % N) * N + ((x + N) % N)) * 4 + c];
  let lo = 255;
  let hi = 0;
  let tilt = 0;
  let seam = 0;
  let inside = 0;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      lo = Math.min(lo, px(x, y, 3));
      hi = Math.max(hi, px(x, y, 3));
      tilt += Math.abs(px(x, y, 0) - 128);
      if (x === 0) seam += Math.abs(px(-1, y, 3) - px(0, y, 3));
      if (x === 40) inside += Math.abs(px(39, y, 3) - px(40, y, 3));
    }
  }
  assert.ok(hi - lo > 120, `height ${lo}..${hi}`);
  assert.ok(tilt / N / N > 6, 'it is not flat');
  assert.ok(seam / N < (inside / N) * 3 + 6, `seam ${seam / N}, elsewhere ${inside / N}`);
});

test('boulders are sound, and no two alike', () => {
  const make = (s) => boulder(s, new THREE.Color('#888'), 3);
  const a = make(1).attributes.position.array;
  const b = make(2).attributes.position.array;
  assert.ok(a.every(Number.isFinite));
  assert.ok(a.some((v, i) => Math.abs(v - b[i]) > 0.02));
});

test('the map of the land for the mist knows the mountains and the town', () => {
  const { data } = landMap().image;
  const at = (x, z, c) => data[(Math.floor(((x - LAND.x0) / LAND.size) * LAND.n) + Math.floor(((z - LAND.z0) / LAND.size) * LAND.n) * LAND.n) * 4 + c];
  assert.equal(at(0, 0, 1), 0, 'no mist in the middle of town');
  let top = 0;
  for (let x = -1400; x < 1700; x += 60) top = Math.max(top, at(x, -1450, 0));
  assert.ok((top / 255) * LAND.top > 150, 'the mountains in the north are there');
});

test('the mirror sees what is above the street where the street shows it', () => {
  const seen = {};
  const r = {
    extensions: { has: () => true },
    shadowMap: { autoUpdate: true },
    getDrawingBufferSize: (v) => v.set(1000, 500),
    getClearColor: (c) => c,
    getClearAlpha: () => 1,
    setClearColor() {},
    setRenderTarget() {},
    render: (_, c) => (seen.c = c),
  };
  const m = new Mirror(r, new THREE.Scene());
  m.at = { uMirror: { value: null }, uMirrorAt: { value: new THREE.Vector4() } };
  m.setQuality({ wet: true, mirror: 0.5, mirrorHouses: false });
  const cam = new THREE.PerspectiveCamera(60, 2, 0.1, 500);
  cam.position.set(3, 1.8, 7);
  cam.lookAt(0, 0.6, 0);
  cam.updateMatrixWorld();
  m.render(cam, 1, 0);
  assert.ok(m.on && m.at.uMirror.value && seen.c);
  assert.equal(r.shadowMap.autoUpdate, true, 'shadows go on afterwards');
  for (const [x, y, z] of [[0, 1, 0], [-1.5, 0.4, -4], [2, 3, -9]]) {
    const image = new THREE.Vector3(x, -y, z).project(cam); // where the mirror image is on the screen
    const drawn = new THREE.Vector3(x, y, z).applyMatrix4(seen.c.matrixWorldInverse).applyMatrix4(seen.c.projectionMatrix);
    assert.ok(Math.abs(image.x - drawn.x) < 1e-5 && Math.abs(image.y + drawn.y) < 1e-5, `${image.x},${image.y} and ${drawn.x},${drawn.y}`);
  }
  // Dry streets, places above the town and presets without it cost nothing.
  seen.c = null;
  m.render(cam, 0, 0);
  m.render(cam, 1, 30);
  m.setQuality({ wet: true, mirror: 0 });
  m.render(cam, 1, 0);
  assert.equal(seen.c, null);
  const o = show(new THREE.Object3D(), HOUSES);
  assert.ok(o.layers.isEnabled(HOUSES) && !o.layers.isEnabled(MIRRORED) && o.layers.isEnabled(0));
});

test('the new effects: none on low, fewer on medium, and given up step by step', () => {
  const { low, medium, high } = QUALITY;
  for (const k of ['ao', 'mist', 'motion', 'mirror', 'closeCar']) {
    assert.equal(low[k], 0, k);
    assert.ok(medium[k] > 0 && high[k] >= medium[k], k);
  }
  assert.equal(SHED_STEPS, 5);
  assert.ok(LOOK.startHour > 16.5 && LOOK.startHour < 18.2, 'a new game starts before sunset');
  assert.ok(LOOK.goldenHour.pace > 0 && LOOK.goldenHour.pace < 1);
  assert.ok(LOOK.sunLow > 0.08, 'shadows do not grow without end');
});

test('flames have their own shape, and the classic saloon is blue by default', () => {
  for (const k of ['fire', 'explosion']) assert.ok(TYPES[k].flame >= 4 && TYPES[k].alpha < 1, k);
  const c = new THREE.Color(VEHICLES.kohan.colors[0]);
  assert.ok(c.b > c.r * 2 && c.b > c.g);
});

test('getting into a car: the body and the feet move without a jump, and end in the seat', () => {
  const { info } = getVehicleGeometry('kohan', '#2a62a0');
  const side = 1;
  const [fx, fz] = info.doorFoot;
  const seat = [info.seat[0], 0.2, info.seat[2] + 0.75];
  const from = [fx - 0.1, 0, fz];
  let p = null;
  for (let i = 0; i <= 200; i++) {
    const k = i / 200;
    const b = entryBody(info, side, k, fx, fz, {});
    const e = entryBends(k, {});
    const f = [true, false].map((inner) => entryFoot(info, side, k, inner, from, seat, 0, [0, 0, 0]).slice(0, 3));
    const now = [b.x, b.z, b.down, b.turn, e.hips, e.back, e.side, ...f[0], ...f[1]];
    assert.ok(now.every(Number.isFinite));
    if (p) now.forEach((v, j) => assert.ok(Math.abs(v - p[j]) < 0.07, `k ${k}: value ${j} jumps ${v - p[j]}`));
    p = now;
  }
  assert.ok(Math.abs(p[0] - info.seat[0]) < 1e-6 && Math.abs(p[1] - info.seat[2]) < 1e-6 && p[2] === 1 && p[3] === 1);
  for (const j of [7, 10]) for (let m = 0; m < 3; m++) assert.ok(Math.abs(p[j + m] - seat[m]) < 1e-6);
});
