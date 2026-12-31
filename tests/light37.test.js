import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { readLight, bakeStamp, bakedUniforms, LIGHT_STEP } from '../src/world/BakedLight.js';
import { setShadowTaps } from '../src/fx/LightField.js';
import { WORLD } from '../src/world/CityLayout.js';
import { townHouses } from '../src/world/TownPlan.js';
import { packETC, packBC1, halve } from '../src/core/TexPack.js';
import { QUALITY, Settings } from '../src/core/Settings.js';

test('the baked light belongs to the town as it is now (else run tools/light/bake.mjs)', async () => {
  const f = readFileSync(new URL('../public/assets/light.bin', import.meta.url));
  const L = await readLight(f.buffer.slice(f.byteOffset, f.byteOffset + f.length));
  assert.equal(L.stamp, bakeStamp());
  assert.deepEqual([L.nx, L.nz], [(WORLD.x1 - WORLD.x0) / LIGHT_STEP, (WORLD.z1 - WORLD.z0) / LIGHT_STEP]);
  const at = (x, z) => [0, 1, 2, 3].map((c) => L.data[(Math.floor((x - WORLD.x0) / LIGHT_STEP) + Math.floor((z - WORLD.z0) / LIGHT_STEP) * L.nx) * 4 + c]);
  // Darker close to the fronts of the houses than in the middle of a wide street.
  let wall = 0;
  let n = 0;
  for (const h of townHouses().filter((k) => k.kind === 'street' && k.floors > 3)) {
    const p = at(h.x + Math.sin(h.h) * (h.d / 2 + 2), h.z + Math.cos(h.h) * (h.d / 2 + 2));
    wall += p[0];
    n++;
  }
  assert.ok(wall / n < 190, `by the houses ${wall / n}`);
  assert.ok(at(-407, 142)[0] > wall / n + 25, 'Valiasr street');
});

test('all lit materials share the one map; a softer edge of shadows on ultra', () => {
  const a = THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms);
  const b = THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms);
  assert.equal(a.ncSkyMap, b.ncSkyMap);
  assert.equal(a.ncBounce, bakedUniforms.ncBounce);
  setShadowTaps(16);
  assert.match(THREE.ShaderChunk.shadowmap_pars_fragment, /nk < 16/);
  setShadowTaps(8);
  assert.match(THREE.ShaderChunk.shadowmap_pars_fragment, /nk < 8/);
});

test('ultra: more of everything that is seen, but no busier a town; only by choice', () => {
  const { high, ultra } = QUALITY;
  for (const k of ['maxPixelRatio', 'shadowMapSize', 'shadowRange', 'drawDistance', 'propDistance', 'ao', 'mirror', 'lightField']) assert.ok(ultra[k] > high[k], k);
  for (const k of ['traffic', 'peds', 'policeCap']) assert.equal(ultra[k], high[k], k);
  const s = new Settings();
  for (let i = 0; i < 5; i++) {
    s.learn(1);
    s.autoLevel = s.values.autoLevel || s.autoLevel;
  }
  assert.equal(s.level, 'high');
  s.set('quality', 'ultra');
  assert.equal(s.preset, ultra);
});

test('packed textures: an eighth of the memory, colours close to the original', () => {
  const N = 16;
  const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px.set([40 + x * 8, 90 + y * 6, 120, 255], (x + y * N) * 4);
  assert.equal(packETC(px, N, N).length, (N * N) / 2);
  assert.equal(packBC1(px, N, N).length, (N * N) / 2);
  // BC1 decoded again.
  const d = packBC1(px, N, N);
  const rgb = (v) => [((v >> 11) & 31) * 8.226, ((v >> 5) & 63) * 4.048, (v & 31) * 8.226];
  let err = 0;
  for (let b = 0; b < d.length / 8; b++) {
    const w = (o) => d[b * 8 + o] | (d[b * 8 + o + 1] << 8);
    const [c0, c1] = [rgb(w(0)), rgb(w(2))];
    const mix = (k) => c0.map((v, i) => v * (1 - k) + c1[i] * k);
    const pal = [c0, c1, mix(1 / 3), mix(2 / 3)];
    for (let i = 0; i < 16; i++) {
      const c = pal[(d[b * 8 + 4 + (i >> 2)] >> ((i & 3) * 2)) & 3];
      const o = ((b % (N / 4)) * 4 + (i & 3) + (Math.floor(b / (N / 4)) * 4 + (i >> 2)) * N) * 4;
      for (let k = 0; k < 3; k++) err += Math.abs(c[k] - px[o + k]) / (N * N * 3);
    }
  }
  assert.ok(err < 6, `mean error ${err}`);
  const half = halve(px, N, N);
  assert.equal((half.data || half).length, N * N);
});
