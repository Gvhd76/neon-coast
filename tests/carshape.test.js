import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MODEL_DEFS, getVehicleGeometry } from '../src/vehicles/VehicleModels.js';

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

test('a near car stays within its share of triangles', () => {
  for (const m of Object.keys(MODEL_DEFS)) {
    const G = getVehicleGeometry(m, new THREE.Color('#ffffff'));
    const n = (g) => g.attributes.position.count / 3;
    // (Finely modelled cars: that much only from close by, see VehicleManager.postUpdate.)
    const fine = !!MODEL_DEFS[m].fine;
    assert.equal(!!G.mid, fine, m);
    assert.ok(n(G.mid || G.body) < 12500, `${m}: body ${n(G.mid || G.body)}`);
    if (fine) assert.ok(n(G.body) > 35000 && n(G.body) < 50000, `${m}: fine body ${n(G.body)}`);
    assert.ok(n(G.far) < 1700, `${m}: far ${n(G.far)}`);
  }
});
