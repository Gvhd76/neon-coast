import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { packSkin, unpackSkin } from '../src/vehicles/FineData.js';
import { MODEL_DEFS, buildFine, getVehicleGeometry, paintSkin } from '../src/vehicles/VehicleModels.js';

// The two halves of a car are each other's mirror image, light included: a crease down the middle
// of the boot (seen from behind while driving) was the complaint.
test('the tail of every car is symmetrical, normals included', () => {
  for (const m of Object.keys(MODEL_DEFS)) {
    const D = MODEL_DEFS[m];
    const g = getVehicleGeometry(m, new THREE.Color('#ffffff')).body;
    const P = g.attributes.position.array;
    const N = g.attributes.normal.array;
    const S = g.attributes.aSurf.array;
    const rear = D.top[0][0];
    const key = (x, y, z) => `${Math.round(x * 500)},${Math.round(y * 500)},${Math.round(z * 500)}`;
    const seen = new Map();
    const pick = [];
    for (let i = 0; i < S.length; i++) {
      const o = i * 3;
      if (S[i] !== 1 || P[o + 2] > rear + 0.3) continue;
      const k = key(P[o], P[o + 1], P[o + 2]);
      if (!seen.has(k)) seen.set(k, []);
      seen.get(k).push([N[o], N[o + 1], N[o + 2]]);
      pick.push(o);
    }
    let bad = 0;
    for (const o of pick) {
      const mates = seen.get(key(-P[o], P[o + 1], P[o + 2])) || [];
      if (!mates.some((n) => Math.hypot(n[0] + N[o], n[1] - N[o + 1], n[2] - N[o + 2]) < 0.03)) bad++;
    }
    assert.ok(pick.length > 300, `${m}: ${pick.length} painted corners looked at`);
    // (Rounding to the grid of the look-up loses a few.)
    assert.ok(bad / pick.length < 0.02, `${m}: ${bad} of ${pick.length} corners have no mirror image`);
  }
});

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

test('a near car stays within its share of triangles', () => {
  for (const m of Object.keys(MODEL_DEFS)) {
    const G = getVehicleGeometry(m, new THREE.Color('#ffffff'));
    // (With the passenger's door, which is a part of it while shut.)
    assert.ok(tris(G.body) < 14500, `${m}: body ${tris(G.body)}`);
    assert.ok(tris(G.door) < 1500, `${m}: door ${tris(G.door)}`);
    assert.ok(tris(G.far) < 1700, `${m}: far ${tris(G.far)}`);
  }
});

// The finely modelled bodies, as the worker makes and sends them.
const FINE = Object.fromEntries(['kohan', 'arya', 'vanet', 'parcel', 'c206', 'c131'].map((m) => [m, unpackSkin(structuredClone(packSkin(buildFine(m))))]));

test('every kind of car has a finely modelled body, and it survives the way from the worker', () => {
  for (const [m, F] of Object.entries(FINE)) {
    assert.ok(tris(F.body) > 28000 && tris(F.body) < 52000, `${m}: fine body ${tris(F.body)}`);
    assert.ok(tris(F.door) > 2500 && tris(F.door) < 4600, `${m}: fine door ${tris(F.door)}`);
    assert.ok(tris(F.pane) > 20, `${m}: window of the passenger's door ${tris(F.pane)}`);
    for (const k of ['body', 'door', 'glass', 'pane', 'lights', 'brake']) {
      const g = F[k];
      const n = g.attributes.position.count;
      assert.ok(g.index.array.every((i) => i < n), `${m} ${k}: corners that exist`);
      assert.ok(g.attributes.position.array.every((x) => Math.abs(x) < 9), `${m} ${k}: no lost corners`);
      const N = g.attributes.normal;
      let off = 0;
      for (let i = 0; i < n; i += 7) if (Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) > 0.02) off++;
      assert.ok(off / n < 0.002, `${m} ${k}: ${off} normals of the wrong length`);
    }
  }
});

test('with the passenger\'s door open the body has a hole where it was, and the rest is the same', () => {
  for (const [m, F] of Object.entries(FINE)) {
    const set = paintSkin(F, new THREE.Color('#2f6fa8'));
    assert.equal(set.bodyOpen.attributes.position, set.body.attributes.position, `${m}: one set of corners for both`);
    const all = tris(set.body);
    const open = set.bodyOpen.drawRange.count / 3;
    assert.ok(all - open > tris(F.door) * 0.9 && all - open < tris(F.door) * 1.1, `${m}: ${all} shut, ${open} open, door ${tris(F.door)}`);
    // What is left out lies on the passenger's side (x < 0), beside the front seats.
    const P = set.body.attributes.position;
    const I = set.body.index.array;
    let far = 0;
    for (let i = set.bodyOpen.drawRange.count; i < I.length; i++) if (P.getX(I[i]) > -0.3) far++;
    assert.equal(far, 0, `${m}: only the door is left out`);
  }
});

test('the passenger\'s door is the driver\'s door seen in a mirror', () => {
  for (const [m, F] of Object.entries(FINE)) {
    const near = (g, flip, from, to) => {
      const set = new Set();
      const P = g.attributes.position;
      const I = g.index.array;
      for (let i = from; i < to; i++) set.add(`${Math.round(P.getX(I[i]) * flip * 50)},${Math.round(P.getY(I[i]) * 50)}`);
      return set;
    };
    const range = paintSkin(F, new THREE.Color('#fff')).bodyOpen.drawRange.count;
    const ys = (s) => [...s].map((k) => +k.split(',')[1]);
    const a = ys(near(F.body, -1, range, F.body.index.count));
    const b = ys(near(F.door, 1, 0, F.door.index.count));
    assert.ok(Math.abs(Math.max(...a) - Math.max(...b)) <= 1 && Math.abs(Math.min(...a) - Math.min(...b)) <= 1, m);
  }
});

test('the builder of the fine bodies is in the build, beside the game and inside the single file', () => {
  const b = readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  assert.match(b, /FineWorker\.js/);
  assert.match(b, /id=\\?"nc-fine/);
});

const spread = (g, pick) => {
  const P = g.attributes.position;
  const lo = [9, 9, 9];
  const hi = [-9, -9, -9];
  for (let i = 0; i < P.count; i++) {
    const p = [P.getX(i), P.getY(i), P.getZ(i)];
    if (!pick(p)) continue;
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  }
  return hi.map((v, k) => v - lo[k]);
};

test('every car has the size of the real one', () => {
  // length, width and height (m)
  const real = { c206: [3.84, 1.65, 1.43], c207: [3.87, 1.65, 1.44], arya: [4.41, 1.71, 1.41], rakhsh: [4.5, 1.72, 1.46], dena: [4.56, 1.72, 1.46], pars: [4.5, 1.7, 1.39], c131: [3.94, 1.61, 1.46], nasim: [3.57, 1.61, 1.46],
    kohan: [4.3, 1.61, 1.43], taxi: [4.5, 1.72], interceptor: [4.5, 1.72], cab: [4.3, 1.61], vanet: [4.7, 1.69], hauler: [5.1, 1.76], tidal: [4.69, 1.69], parcel: [5.25, 1.99],
    pico: [3.52, 1.53, 1.4], sable: [4.4, 1.76, 1.33], vortex: [4.43, 1.81, 1.31], brawler: [4.76, 1.82, 1.29] };
  for (const [m, [l, w, h]] of Object.entries(real)) {
    const D = MODEL_DEFS[m];
    const g = getVehicleGeometry(m, new THREE.Color('#ffffff')).far;
    // (Without its bumpers, mirrors and aerial.)
    assert.ok(Math.abs(D.top.at(-1)[0] - D.top[0][0] - l) < 0.09, `${m}: ${(D.top.at(-1)[0] - D.top[0][0]).toFixed(2)} m long`);
    assert.ok(Math.abs(D.W - w) < 0.045, `${m}: ${D.W} m wide`);
    if (!h) continue; // (a rack, a sign or a light bar on the roof)
    let tall = 0;
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < 0.5) tall = Math.max(tall, P.getY(i));
    assert.ok(Math.abs(tall - h) < 0.05, `${m}: ${tall.toFixed(2)} m tall`);
  }
});

test('lamps of any outline are lit on both sides, before and behind', () => {
  for (const m of Object.keys(MODEL_DEFS)) {
    const D = MODEL_DEFS[m];
    if (!D.lamp.shape) continue;
    const G = getVehicleGeometry(m, new THREE.Color('#ffffff'));
    for (const [g, front] of [[G.lights, true], [G.lights, false], [G.brake, false]])
      for (const sd of [1, -1]) {
        const s = spread(g, (p) => p[0] * sd > 0.35 && (front ? p[2] > 1 : p[2] < -1));
        assert.ok(s[0] > 0.05 && s[1] > 0.02, `${m} ${front ? 'front' : 'rear'} ${sd}: ${s.map((v) => v.toFixed(2))}`);
      }
  }
});

test('the front doors end before the wheel arch', () => {
  for (const [m, D] of Object.entries(MODEL_DEFS)) assert.ok(D.door[1] < D.axles[0] - D.wheelR - (D.archGap ?? 0.07) + 0.006, `${m}: ${D.door[1]}`);
});

test('no bumper hides the number plate behind the car', () => {
  for (const [m, D] of Object.entries(MODEL_DEFS)) {
    const b = D.barR;
    if (!b || b.plate || !D.plateR) continue;
    // (It hangs over the bumper, or under it as on the Mustang.)
    if (D.plateR + 0.055 <= b.y - b.h / 2 + 0.004) continue;
    assert.ok(D.plateR - 0.055 >= b.y + b.h / 2 - 0.004, `${m}: ${(b.y + b.h / 2 - D.plateR + 0.055).toFixed(3)} m of the plate is behind the bumper`);
  }
});
