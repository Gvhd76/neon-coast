import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync, readdirSync } from 'node:fs';
import { CAR_FILES, loadFineCar, packed, readCars, setCarPack } from '../src/vehicles/CarAssets.js';
import { PANES, glassWithout, shellCast } from '../src/vehicles/Shell.js';
import { LENS_SURF } from '../src/vehicles/CarDetails.js';
import { MODEL_DEFS, getVehicleGeometry, paintSkin, roomIn, wheelKinds } from '../src/vehicles/VehicleModels.js';

// The modelled cars, from the files the game loads.
globalThis.self ??= globalThis;
const dir = new URL('../public/assets/cars/', import.meta.url);
const file = (n) => {
  const b = readFileSync(new URL(n, dir));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => file(url.split('/').pop()) });
setCarPack(await readCars(file('cars.glb')));
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const paint = new THREE.Color('#123456');
const fine = {};
for (const m of Object.keys(CAR_FILES)) fine[m] = await loadFineCar(m, roomIn(m));

test('every modelled car has its files, and only game models are named', () => {
  const files = readdirSync(dir);
  for (const [m, n] of Object.entries(CAR_FILES)) {
    assert.ok(MODEL_DEFS[m], m);
    assert.ok(packed(m) && files.includes(`${n}.glb`), n);
  }
  assert.ok(file('cars.glb').byteLength < 200000 * Object.keys(CAR_FILES).length + 100000);
});

test('levels of detail stay within their budgets', () => {
  for (const [m, F] of Object.entries(fine)) {
    const G = getVehicleGeometry(m, paint);
    const sum = (S) => tris(S.body) + tris(S.door) + tris(S.glass) + tris(S.lights);
    // (Both with the room inside the car, and the passenger's door as a part of the body.)
    assert.ok(sum(F) > 25000 && sum(F) < 57000, `${m}: close by ${sum(F)}`);
    assert.ok(sum(G) > 8000 && sum(G) < 18500, `${m}: near ${sum(G)}`);
    assert.ok(tris(G.far) < 1700, `${m}: far ${tris(G.far)}`);
    const w = wheelKinds();
    assert.ok(tris(w[CAR_FILES[m]][0]) < 700 && tris(w[CAR_FILES[m]][1]) < 110 && tris(w[`${CAR_FILES[m]}!`][0]) < 3700, `${m}: wheels ${tris(w[CAR_FILES[m]][0])} ${tris(w[CAR_FILES[m]][1])} ${tris(w[`${CAR_FILES[m]}!`][0])}`);
  }
});

test('the parts are the size, and stand where, the game is told', () => {
  for (const [m, F] of Object.entries(fine)) {
    const { info, body } = getVehicleGeometry(m, paint);
    for (const g of [body, F.body]) {
      // (The left door, with its mirror, is a mesh of its own; the right one is a part of the body.)
      g.computeBoundingBox();
      const b = g.boundingBox;
      assert.ok(Math.abs(b.max.z - b.min.z - info.L) < 0.06, `${m}: ${b.max.z - b.min.z} long`);
      assert.ok(Math.abs(-b.min.x - F.door.attributes.position.array.reduce((a, v, i) => (i % 3 ? a : Math.max(a, v)), 0) - info.hinge[0]) < 0.02, `${m}: the doors' mirrors stand out differently`);
      assert.ok(b.min.y > 0.1, `${m}: ${b.min.y} over the road`);
    }
    assert.ok(Math.abs(info.W - info.halfW * 2) < 1e-6);
    // The door hangs on its hinge and is as long as the game thinks.
    F.door.computeBoundingBox();
    const d = F.door.boundingBox;
    assert.ok(Math.abs(d.min.z + info.doorLen) < 0.2 && d.max.z < 0.12, `${m}: door ${d.min.z}…${d.max.z}, ${info.doorLen}`);
    // The wheels fit in their arches: nothing of the painted body inside the tyre.
    const P = F.body.attributes.position;
    const S = F.body.attributes.aSurf;
    for (const w of info.wheels) {
      let inside = 0;
      for (let i = 0; i < P.count; i++) if (S.getX(i) === 1 && Math.abs(P.getX(i) - w.x) < info.wheelW / 2 && Math.hypot(P.getY(i) - info.wheelR, P.getZ(i) - w.z) < info.wheelR + 0.01) inside++;
      assert.equal(inside, 0, `${m}: ${inside} corners of the body in a wheel`);
    }
  }
});

test('paint, passenger door and lamps', () => {
  for (const [m, F] of Object.entries(fine)) {
    for (const skin of [paintSkin(F, paint), getVehicleGeometry(m, paint)]) {
      const c = skin.body.attributes.color.array;
      for (let i = 0; i < c.length; i += 3) assert.ok(c[i] >= 0, 'the mark of the paint is still there');
      assert.ok(skin.bodyOpen.drawRange.count < tris(skin.body) * 3, 'the shut door can be left out');
      assert.ok(tris(skin.glassOpen) < tris(skin.glass));
      for (const k of ['lights', 'brake', 'reverse', 'blink', 'glare']) assert.ok(tris(skin[k]) >= 4, `${m}: ${k}`);
      // Brake and reversing lamps at the back; signals on one side only (the other is its mirror image).
      for (const k of ['brake', 'reverse']) assert.ok(Array.from({ length: skin[k].attributes.position.count }, (_, i) => skin[k].attributes.position.getZ(i)).every((z) => z < 0), k);
      const x = Array.from({ length: skin.blink.attributes.position.count }, (_, i) => skin.blink.attributes.position.getX(i));
      assert.ok(x.every((v) => v > 0), 'blink');
    }
  }
});

test('the kinds of surface are ones the shader knows', () => {
  for (const F of Object.values(fine)) for (const k of ['body', 'door', 'glass']) for (const s of F[k].attributes.aSurf.array) assert.ok(Number.isInteger(s) && s >= 0 && s <= 12, `${k}: ${s}`);
});

test('a door stops a bullet, a window lets it through and breaks alone', () => {
  for (const [m, F] of Object.entries(fine)) {
    const { info, ...near } = getVehicleGeometry(m, paint);
    for (const geo of [near, F]) {
      const v = { x: 0, y: 0, z: 0, h: 0, geo, halfLength: info.L / 2, halfWidth: info.halfW, height: info.H };
      // Across the front seats: between the door's hinge and its other end.
      const z = info.hinge[1] - info.doorLen * 0.6;
      const at = (y) => shellCast(v, 5, y, z, -10, 0, 0);
      assert.ok(at(0.6).t < 1, `${m}: the door`);
      const P = geo.glass.attributes.position;
      const S = geo.glass.attributes.aSurf;
      const ys = [];
      for (let i = 0; i < P.count; i++) if (S.getX(i) < LENS_SURF && P.getX(i) < -0.4 && Math.abs(P.getZ(i) - z) < 0.6) ys.push(P.getY(i));
      const w = at((Math.min(...ys) + Math.max(...ys)) / 2);
      assert.ok(w.t === Infinity && w.panes.length === 2, `${m}: the window`);
      assert.ok(shellCast(v, 0, 0.6, 5, 0, 0, -10).t < 1, `${m}: the nose`);
      const g = glassWithout(geo.glass, PANES.all);
      assert.ok(g.index.count > 0 && Array.from(g.index.array).every((i) => S.getX(i) >= LENS_SURF), `${m}: only the lamps' covers are left`);
    }
  }
});
