import * as THREE from 'three';
import { WORLD } from './CityLayout.js';
import { townHouses } from './TownPlan.js';
import { LOOK } from '../config/tuning.js';

// The indirect light of the day, worked out beforehand for the whole town (tools/light/bake.mjs):
// between high houses less of the sky is seen, so it is darker there than on an open square, and the
// upper floors are brighter than the lower ones. What the sky does not give, the sunlit walls and the
// asphalt across the street do: warm light, strongest on the sides that lie in the shade. All
// lit materials look into this one small map (one texture fetch).

export const LIGHT_STEP = 2; // metres between two points

const off = { value: null };
const at = { x: WORLD.x0, y: WORLD.z0, z: 1 / (WORLD.x1 - WORLD.x0), w: 1 / (WORLD.z1 - WORLD.z0) };
const back = { x: 0, y: 0, z: 0, w: 0 }; // light thrown back by sunlit walls; w: strength of it all (0 = off)
const sunny = { x: 0, y: 1, z: 0 };
export const bakedUniforms = { ncSkyMap: off, ncSkyAt: { value: at }, ncBounce: { value: back }, ncBounceDir: { value: sunny } };

const C = THREE.ShaderChunk;
C.lights_pars_begin += /* glsl */ `
uniform sampler2D ncSkyMap;
uniform highp vec4 ncSkyAt;
uniform vec4 ncBounce;
uniform vec3 ncBounceDir;
/** (how much of the sky is seen from here, how much light sunlit walls throw here) */
vec2 ncSkySeen(vec3 viewPos, vec3 viewN) {
  highp vec3 p = (vec4(viewPos, 0.0) * viewMatrix).xyz + cameraPosition;
  vec3 n = inverseTransformDirection(viewN, viewMatrix);
  highp vec2 uv = (p.xz + n.xz * 2.2 - ncSkyAt.xy) * ncSkyAt.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(1.0, 0.0);
  vec4 s = textureLod(ncSkyMap, uv, 0.0);
  float up = 1.0 - clamp(p.y / max(s.a * 63.75, 1.0), 0.0, 1.0);
  float shut = (1.0 - s.r) * up * up;
  float seen = (1.0 - shut) * (1.0 + dot(n.xz, s.gb * 2.0 - 1.0) * 0.7 * up);
  // Sunlit walls throw the light back the way it came: on to the sides that look away from the sun.
  return vec2(clamp(seen, 0.0, 1.0), shut * (0.6 - 0.4 * dot(n, ncBounceDir)) * (0.8 - 0.35 * n.y));
}`;
C.lights_fragment_end = /* glsl */ `
#if defined( RE_IndirectDiffuse )
if (ncBounce.w > 0.0) {
  vec2 ncS = ncSkySeen(geometryPosition, geometryNormal);
  float ncK = mix(1.0, ncS.x * ${LOOK.bakedOpen.toFixed(2)}, ncBounce.w);
  irradiance = irradiance * ncK + ncBounce.rgb * ncS.y;
  iblIrradiance *= ncK;
  #if defined( RE_IndirectSpecular )
    radiance *= mix(1.0, ncK, 0.45);
  #endif
}
#endif
${C.lights_fragment_end}`;

for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) Object.assign(THREE.ShaderLib[k].uniforms, bakedUniforms);
const clone = THREE.UniformsUtils.clone;
THREE.UniformsUtils.clone = (src) => {
  const out = clone(src);
  if (src.ncSkyAt) Object.assign(out, bakedUniforms);
  return out;
};

/** A number that changes when the houses do: then the map has to be baked again (tests check it). */
export function bakeStamp() {
  let h = 2166136261;
  for (const b of townHouses()) for (const v of [b.x, b.z, b.w, b.d, b.h * 50, b.floors * 9]) h = Math.imul(h ^ Math.round(v * 4), 16777619);
  return h >>> 0;
}

/** The file's bytes -> { nx, nz, stamp, data (RGBA) }. */
export async function readLight(buf) {
  const v = new DataView(buf);
  if (v.getUint32(0, false) !== 0x4e434c31) throw new Error('light.bin: not the expected file');
  const [nx, nz, stamp] = [4, 8, 12].map((o) => v.getUint32(o, true));
  const flat = new Uint8Array(await new Response(new Blob([new Uint8Array(buf, 16)]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const data = new Uint8Array(nx * nz * 4);
  for (let c = 0, o = 0; c < 4; c++)
    for (let j = 0; j < nz; j++) {
      let s = 0;
      for (let i = 0; i < nx; i++) data[(i + j * nx) * 4 + c] = s = (s + flat[o++]) & 255;
    }
  return { nx, nz, stamp, data };
}

let ready = false;

/** Fetches the map. Without it (an old browser, no network) the light is even everywhere, as it used to be. */
export async function loadBakedLight(url = 'assets/light.bin') {
  try {
    const g = globalThis;
    let buf;
    if (g.__NC_LIGHT) {
      buf = Uint8Array.from(atob(g.__NC_LIGHT), (c) => c.charCodeAt(0)).buffer;
      g.__NC_LIGHT = null;
    } else {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`light.bin ${res.status}`);
      buf = await res.arrayBuffer();
    }
    const { nx, nz, data } = await readLight(buf);
    const t = new THREE.DataTexture(data, nx, nz);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    off.value = t;
    ready = true;
  } catch (e) {
    console.info('No baked light:', e.message);
  }
  return ready;
}

/** Each frame: the light the sun gives (colour, strength 0..), where it stands, night 0..1. */
export function setBakedLight(color, power, dir, night) {
  back.w = ready ? 1 - night * LOOK.bakedNight : 0;
  const k = power * LOOK.bounce * (1 - night * 0.8) * Math.min(1, Math.max(0, dir.y * 2.5));
  // (Brick, stone and plaster: warmer than the light that falls on them.)
  Object.assign(back, { x: color.r * k, y: color.g * k * 0.9, z: color.b * k * 0.76 });
  Object.assign(sunny, { x: dir.x, y: 0, z: dir.z });
}
