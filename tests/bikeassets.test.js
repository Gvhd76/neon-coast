import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync, readdirSync } from 'node:fs';
import { BIKE_FILES, loadFineBike, packed, readCars, setCarPack } from '../src/vehicles/CarAssets.js';
import { BIKE_DEFS, bikeInfo, getBikeGeometry, paintBike } from '../src/vehicles/BikeModels.js';
import { wheelKinds } from '../src/vehicles/VehicleModels.js';

// The modelled motorcycles, from the files the game loads.
globalThis.self ??= globalThis;
const dir = new URL('../public/assets/cars/', import.meta.url);
const file = (n) => {
  const b = readFileSync(new URL(n, dir));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => file(url.split('/').pop()) });
setCarPack(await readCars(file('bikes.glb')));
const tris = (g) => (g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0);
const paint = new THREE.Color('#123456');
const PARTS = ['body', 'fork', 'lens', 'glass', 'forkglass', 'brake', 'blink', 'stand', 'barred', 'barblue'];
const sum = (S) => PARTS.reduce((a, k) => a + tris(S[k]), 0);
const fine = {};
for (const m of Object.keys(BIKE_FILES)) fine[m] = await loadFineBike(m);
const points = (g) => Array.from({ length: g.attributes.position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));

/** How far a point is from the surface. */
function away(g, p) {
  const P = g.attributes.position;
  const [t, q] = [new THREE.Triangle(), new THREE.Vector3()];
  let d = Infinity;
  for (let i = 0; i < g.index.count; i += 3) {
    t.setFromAttributeAndIndices(P, g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2));
    d = Math.min(d, t.closestPointToPoint(p, q).distanceTo(p));
  }
  return d;
}

test('every motorcycle of the game has a model and its files', () => {
  assert.deepEqual(Object.keys(BIKE_FILES).sort(), Object.keys(BIKE_DEFS).sort());
  const files = readdirSync(dir);
  for (const [m, n] of Object.entries(BIKE_FILES)) assert.ok(packed(m) && files.includes(`${n}.glb`), n);
  assert.ok(file('bikes.glb').byteLength < 1.3e6);
});

test('levels of detail stay within their budgets', () => {
  const w = wheelKinds();
  for (const [m, F] of Object.entries(fine)) {
    const G = getBikeGeometry(m, paint);
    const n = BIKE_FILES[m];
    assert.ok(sum(F) > 20000 && sum(F) < 58000, `${m}: close by ${sum(F)}`);
    assert.ok(sum(G) > 5000 && sum(G) < 16000, `${m}: near ${sum(G)}`);
    assert.ok(tris(G.far) < 2400, `${m}: far ${tris(G.far)}`);
    for (const k of [n, `${n}~r`]) assert.ok(tris(w[k][0]) < 2300 && tris(w[k][1]) < 500 && tris(w[`${k}!`][0]) < 12000, `${k}: wheels ${tris(w[k][0])} ${tris(w[k][1])} ${tris(w[`${k}!`][0])}`);
  }
});

test('wheels stand on the road under a real wheelbase, nothing else touches it', () => {
  const base = { peyk: [1.2, 1.3], parvaneh: [1.15, 1.2], sahra: [1.4, 1.45], gasht: [1.4, 1.45], tondbad: [1.36, 1.4] };
  for (const [m, F] of Object.entries(fine)) {
    const { info, body } = getBikeGeometry(m, paint);
    const [f, r] = info.wheels;
    assert.ok(f.z - r.z >= base[m][0] && f.z - r.z <= base[m][1], `${m}: ${f.z - r.z}`);
    for (const g of [body, F.body]) assert.ok(Math.min(...points(g).map((p) => p.y)) > 0.08, m);
    assert.ok(Math.abs(Math.min(...points(F.stand).map((p) => p.y))) < 0.05, `${m}: the side stand`);
  }
});

test('hands find the grips, feet the rests, and the seat is under the rider', () => {
  for (const m of Object.keys(fine)) {
    const { info, body } = getBikeGeometry(m, paint);
    const { grip, peg, seatTop } = info.ride;
    // What turns with the bars is stored relative to the steering head.
    const g = new THREE.Vector3(grip[0], grip[1] - info.head[0], grip[2] - info.head[1]);
    assert.ok(away(getBikeGeometry(m, paint).fork, g) < 0.03, `${m}: grips`);
    const f = new THREE.Vector3(...peg);
    const P = points(body);
    assert.ok(away(body, f) < 0.06, `${m}: foot rests ${away(body, f)}`);
    const top = Math.max(...P.filter((p) => Math.abs(p.x) < 0.06 && Math.abs(p.z - info.seat[2]) < 0.1).map((p) => p.y));
    assert.ok(Math.abs(top - seatTop) < 0.06, `${m}: seat ${top} ${seatTop}`);
  }
});

test('lamps, plate and paint; only the patrol has a light bar', () => {
  for (const [m, F] of Object.entries(fine)) {
    for (const s of [paintBike(F, paint), getBikeGeometry(m, paint)]) {
      for (const k of ['body', 'fork']) for (const c of s[k].attributes.color.array) assert.ok(c >= 0, 'the mark of the paint is still there');
      for (const k of ['lens', 'brake', 'stand']) assert.ok(tris(s[k]) > 4, `${m}: ${k}`);
      assert.ok(points(s.brake).every((p) => p.z < -0.6), m);
      assert.equal(!!s.barred && !!s.barblue, m === 'gasht', m);
    }
    assert.equal(bikeInfo(m).plates.length, 1);
  }
});

test('the kinds of surface are ones the shader knows', () => {
  for (const F of Object.values(fine)) for (const k of PARTS) if (F[k]?.attributes.aSurf) for (const s of F[k].attributes.aSurf.array) assert.ok(Number.isInteger(s) && s >= 0 && s <= 12, `${k}: ${s}`);
});
