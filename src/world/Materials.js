import * as THREE from 'three';
import { LIGHTS, LOOK } from '../config/tuning.js';
import { GROUND_COMMON, GROUND_COLOR, GROUND_ROUGH, GROUND_BUMP, GROUND_MIRROR } from './ground.glsl.js';
import { asphaltRelief, rockRelief, rockMaterial } from './Relief.js';
import {
  createFacadeAtlas,
  createSignAtlas,
  createDetailTexture,
  createLeafTexture,
  createRoadTexture,
  createPaverTexture,
  createMarbleTexture,
  createGlowTexture,
  createSmokeTexture,
} from './Textures.js';

/**
 * Shared materials for the whole game. A single uniform `uNight` (0 = day, 1 = night)
 * drives window lights, neon, street lamps and signs so the day/night cycle costs nothing.
 */
export function createMaterials(displayFont = 'sans-serif', quality = null) {
  const night = { value: 0 };
  // Wet ground (rain): shared uniforms, driven by the weather.
  let wet = null;
  if (quality?.wet) {
    const road = createRoadTexture();
    wet = {
      uWet: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 }, uPool: { value: LOOK.pools },
      uRoadTex: { value: road }, uRelief: { value: asphaltRelief(road) }, uRoad: { value: new THREE.Color(LOOK.asphalt) },
      uMirror: { value: null }, uMirrorAt: { value: new THREE.Vector4() },
    };
  }
  const rock = rockRelief();
  // The sky, for its mirror image in the windows (World hands over the sky's own colours).
  const sky = { uTop: { value: null }, uHorizon: { value: null }, uSunColor: { value: null }, uSunDir: { value: null } };
  const atlas = createFacadeAtlas();
  const tex = {
    facade: atlas.map,
    facadeMask: atlas.emissive,
    signs: createSignAtlas(),
    detail: createDetailTexture(),
    paver: createPaverTexture(),
    marble: createMarbleTexture(),
    glow: createGlowTexture(),
    smoke: createSmokeTexture(),
  };

  // Buildings: atlas sampled with per-vertex tile rects so all facades share one material.
  const buildings = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: tex.facade,
    emissiveMap: tex.facadeMask,
    emissive: 0xffffff,
  });
  buildings.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sky, { uNight: night });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 atlas;
attribute float seed;
varying vec4 vAtlas;
varying vec2 vTile;
varying float vSeed;
varying float vUpY;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vAtlas = atlas;
vTile = uv;
vSeed = seed;
vUpY = position.y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uNight;
varying vec4 vAtlas;
varying vec2 vTile;
varying float vSeed;
varying float vUpY;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
// Sin-free hash (stable at any precision) so every window gets one constant value.
float nhash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec2 tUv = vAtlas.xy + fract(vTile) * vAtlas.zw;
vec2 gdx = dFdx(vTile) * vAtlas.zw;
vec2 gdy = dFdy(vTile) * vAtlas.zw;
vec4 texelColor = textureGrad(map, tUv, gdx, gdy);
diffuseColor *= texelColor;
// Walls get darker towards the pavement, where less of the sky reaches them.
diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(0.0, 5.0, vUpY));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `float wmask = textureGrad(emissiveMap, tUv, gdx, gdy).r;
// The seed is interpolated: quantise it so it is identical for every pixel of a facade.
float qSeed = floor(vSeed * 97.0 + 0.5);
vec2 cell = floor(vTile) + vec2(qSeed * 17.0, qSeed * 31.0);
float r1 = nhash(cell);
float r2 = nhash(cell + 7.31);
float lit = step(0.45, r1) * uNight;
// Every room has its own lamp: warm, white, now and then the blue of a television, bright or dim,
// brighter towards the ceiling, some with the curtains half drawn.
float r3 = nhash(cell + 13.7);
vec2 pane = fract(vTile);
vec3 wcol = r2 < 0.62 ? vec3(1.0, 0.66, 0.32) : r2 < 0.9 ? vec3(1.0, 0.88, 0.7) : vec3(0.42, 0.62, 1.0);
float room = (0.3 + 0.95 * r3 * r3) * mix(0.55, 1.2, pane.y);
float drawn = step(0.55, nhash(cell + 21.3));
room *= mix(1.0, mix(0.4, 1.0, smoothstep(0.02, 0.05, abs(pane.x - 0.5) - 0.12 * r3)), drawn * 0.6);
totalEmissiveRadiance = wcol * wmask * lit * room * 1.7;
// The panes mirror the sky, each hung a little differently; the sun flashes in some of them.
vec3 toEye = normalize(vViewPosition);
vec3 mir = inverseTransformDirection(reflect(-toEye, normal), viewMatrix);
mir = normalize(mir + (vec3(r1, r2, nhash(cell + 3.7)) - 0.5) * 0.09);
float fres = 0.22 + 0.78 * pow(1.0 - abs(dot(toEye, normal)), 3.0);
vec3 seen = mix(uHorizon * 0.55, mix(uHorizon, uTop, sqrt(max(mir.y, 0.0))), smoothstep(-0.12, 0.06, mir.y));
seen += uSunColor * pow(max(dot(mir, uSunDir), 0.0), 220.0) * 4.0 * (1.0 - uNight);
totalEmissiveRadiance += seen * wmask * fres * (1.0 - lit * 0.8) * ${LOOK.glass.toFixed(2)};`,
      );
  };
  buildings.customProgramCacheKey = () => 'nc-buildings';

  // White stone of the Azadi tower: `glow` says how much floodlight each corner gets at night.
  const marble = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex.marble });
  marble.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * vGlow * uNight * 0.95;');
  };
  marble.customProgramCacheKey = () => 'nc-marble';
  // The same for what is so tall that one sees it from all over town: in the haze, but never gone.
  const tall = new THREE.MeshLambertMaterial({ vertexColors: true });
  tall.onBeforeCompile = (shader) => {
    marble.onBeforeCompile(shader);
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, min(0.86, 1.0 - exp(-vFogDepth * 0.0014)));');
  };
  tall.customProgramCacheKey = () => 'nc-tall';

  // Streets and pavements: physically based when they can get wet (glossy asphalt, puddles with
  // rain ripples reflecting the sky), plain diffuse on the low preset.
  const groundMat = (params, key) => {
    if (!wet) return new THREE.MeshLambertMaterial(params);
    const m = new THREE.MeshStandardMaterial({ ...params, roughness: 0.92, metalness: 0, envMapIntensity: 0.9 });
    addWetness(m, wet, key);
    return m;
  };
  const ground = groundMat(wet ? { vertexColors: true } : { vertexColors: true, map: tex.detail }, 'ground');
  const paver = groundMat({ vertexColors: true, map: tex.paver }, 'paver');
  const markings = groundMat(
    {
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    },
    'markings',
  );
  const props = new THREE.MeshLambertMaterial({ vertexColors: true });
  const rocks = rockMaterial(rock, { one: !wet, wet });
  const leaves = new THREE.MeshLambertMaterial({ vertexColors: true });
  addLeaves(leaves, createLeafTexture(), !!wet);
  const neon = new THREE.MeshBasicMaterial({ vertexColors: true });
  const lamps = new THREE.MeshBasicMaterial({ vertexColors: true });
  const signs = new THREE.MeshLambertMaterial({
    map: tex.signs,
    emissiveMap: tex.signs,
    emissive: 0xffffff,
    emissiveIntensity: 0.3,
  });
  const glowPoints = new THREE.PointsMaterial({
    map: tex.glow,
    size: 3,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    sizeAttenuation: true,
    opacity: 0,
  });
  const lightPool = new THREE.MeshBasicMaterial({
    map: tex.glow,
    color: 0xffc27a,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -8,
  });
  // Round the player the light map of the night takes their place (fx/LightField.js).
  const poolFrom = { value: 0 };
  hideNear(lightPool, poolFrom);
  const beams = beamMaterial();

  function setNight(f) {
    night.value = f;
    neon.color.setScalar(0.7 + f * 1.6);
    lamps.color.setScalar(0.55 + f * 1.8);
    signs.emissiveIntensity = 0.25 + f * 1.45;
    glowPoints.opacity = Math.max(0, f - 0.1) * 0.9;
    lightPool.opacity = Math.max(0, f - 0.15) * LOOK.lampPool * (lightPool.userData.wetBoost || 1);
    beams.uniforms.uPower.value = Math.max(0, f - 0.3) * LIGHTS.beam * (beams.userData.mist || 1);
  }
  setNight(0);

  /** Rain makes lamp glows bigger (mist) and their light pools on the wet street brighter. */
  function setRainLook(rain, wetK) {
    glowPoints.size = 3 * (1 + rain * 0.9);
    lightPool.userData.wetBoost = 1 + wetK * 0.8;
    beams.userData.mist = 1 + rain * 1.6;
    // Dry stone reflects little of the sky; wet asphalt mirrors it.
    if (wet) {
      ground.envMapIntensity = 0.22 + wetK * 0.75;
      paver.envMapIntensity = 0.2 + wetK * 0.7;
      markings.envMapIntensity = 0.22 + wetK * 0.75;
    }
  }

  /** The sky's reflection environment (for wet ground). */
  function setEnvMap(t) {
    if (!wet) return;
    for (const m of [ground, paver, markings]) {
      m.envMap = t;
      if (!m.userData.hadEnv) m.needsUpdate = true;
      m.userData.hadEnv = true;
    }
  }

  return { tex, night, wet, sky, buildings, marble, tall, ground, paver, markings, props, rock, rocks, leaves, neon, lamps, signs, glowPoints, lightPool, beams, poolFrom, setNight, setRainLook, setEnvMap };
}

/** A flat pool of light that is not drawn nearer than `from` metres. */
export function hideNear(m, from) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFrom = from;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFrom;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{\n  vec4 mid = vec4(0.0, 0.0, 0.0, 1.0);\n  #ifdef USE_INSTANCING\n  mid = instanceMatrix * mid;\n  #endif\n  if (distance((modelMatrix * mid).xz, cameraPosition.xz) < uFrom) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);\n}');
  };
  m.customProgramCacheKey = () => 'nc-pool';
}

/** Haze that shows in the light of lamps and headlights: cones that are densest along their middle. */
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uPower: { value: 0 } },
    vertexShader: /* glsl */ `
attribute float fade;
attribute vec3 color;
varying float vFade;
varying vec3 vN;
varying vec3 vV;
varying vec3 vC;
void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  float d = distance(w.xyz, cameraPosition);
  vFade = fade * smoothstep(1.5, 7.0, d) * (1.0 - smoothstep(45.0, 75.0, d));
  vN = mat3(m) * normal;
  vV = cameraPosition - w.xyz;
  vC = color;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform float uPower;
varying float vFade;
varying vec3 vN;
varying vec3 vV;
varying vec3 vC;
void main() {
  float mid = abs(dot(normalize(vN), normalize(vV)));
  gl_FragColor = vec4(vC * (vFade * vFade * mid * mid * uPower), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/** Cones for it: each { x, y, z, r0, r1, len, color }, opening along -y (`down`) or +z. */
export function beamGeometry(cones, down) {
  const pos = [];
  const nor = [];
  const fade = [];
  const rgb = [];
  const idx = [];
  const N = 14;
  for (const c of cones) {
    const base = pos.length / 3;
    const slope = (c.r1 - c.r0) / c.len;
    for (let ring = 0; ring < 2; ring++)
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const [s, k] = [Math.sin(a), Math.cos(a)];
        const r = ring ? c.r1 : c.r0;
        const l = ring ? c.len : 0;
        if (down) {
          pos.push(c.x + s * r, c.y - l, c.z + k * r);
          nor.push(s, slope, k);
        } else {
          pos.push(c.x + s * r, c.y + k * r, c.z + l);
          nor.push(s, k, -slope);
        }
        fade.push(ring ? 0 : 1);
        rgb.push(...c.color);
      }
    for (let i = 0; i < N; i++) {
      const p = base + i;
      const q = p + N + 1;
      idx.push(p, q, p + 1, p + 1, q, q + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('fade', new THREE.Float32BufferAttribute(fade, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setIndex(idx);
  return g;
}

/**
 * Trees and bushes: whatever is green in the mesh is covered in leaves, and (`ragged`) crowns end
 * in single leaves and gaps where they turn away from the eye. Trunks and pots stay as they are.
 */
function addLeaves(m, map, ragged) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLeafTex = { value: map };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLeafTex;\nvarying vec3 vLeaf;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float green = smoothstep(1.3, 1.7, vColor.g / max(vColor.r, 1e-3));
  // (Laid on from the side that a face looks to.)
  vec3 fn = abs(cross(dFdx(vLeaf), dFdy(vLeaf)));
  vec2 luv = fn.x > max(fn.y, fn.z) ? vLeaf.zy : fn.y > fn.z ? vLeaf.xz : vLeaf.xy;
  vec2 lf = texture2D(uLeafTex, luv * 0.62).rg;
${ragged ? `  vec3 eye = normalize(vViewPosition);
  float turned = min(abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), eye)), abs(dot(normalize(vNormal), eye)) + 0.12);
  if (lf.g < green * 0.8 * (1.0 - smoothstep(0.12, 0.62, turned))) discard;` : ''}
  diffuseColor.rgb *= mix(1.0, 0.3 + 1.35 * lf.r, green);
}`,
      );
  };
  m.customProgramCacheKey = () => `nc-leaves-${ragged ? 1 : 0}`;
}

const WET_COMMON = /* glsl */ `
uniform float uWet;
uniform float uRain;
uniform float uTime;
varying vec3 vWetPos;
varying float vWetNY;
float wetHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float wetNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), f.x), mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Expanding rings where raindrops hit a puddle: a slope vector (world xz).
vec2 wetRipple(vec2 p, float t) {
  vec2 cell = floor(p);
  vec2 f = fract(p) - 0.5;
  float h = wetHash(cell);
  vec2 c = (vec2(wetHash(cell + 3.1), wetHash(cell + 7.7)) - 0.5) * 0.6;
  float ph = fract(t * 0.9 + h);
  vec2 d = f - c;
  float r = length(d);
  float R = ph * 0.45;
  float ring = sin((r - R) * 46.0) * (1.0 - ph) * (1.0 - smoothstep(0.0, 0.12, abs(r - R)));
  return d / max(r, 0.001) * ring;
}`;

/**
 * Wet look on a ground material: darker and glossier when wet, with puddles (from a world-space
 * noise) that turn almost mirror-like and ripple in the rain. Only faces that point up get wet.
 */
function addWetness(m, U, key) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWetPos;\nvarying float vWetNY;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
vWetPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vWetNY = normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz).y;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${WET_COMMON}\n${GROUND_COMMON}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
${GROUND_COLOR(key)}
float wetK = 0.0;
float puddle = 0.0;
float pool = uPool * ncIsRoad;
if (max(uWet, pool) > 0.002) {
  float up = smoothstep(0.6, 0.9, vWetNY);
  wetK = uWet * up;
  // Water stands where the street is low: first in the hollows between the stones along its edge.
  float low = wetNoise(vWetPos.xz * 0.13) * 0.62 + wetNoise(vWetPos.xz * 0.41 + 17.0) * 0.38 + (0.5 - ncRelief.a) * 0.05;
  float shore = mix(${LOOK.poolFrom.toFixed(2)}, 0.56, uWet);
  puddle = smoothstep(shore, shore + 0.045, low) * max(uWet, pool) * up;
  // Round it the ground is damp: darker, a little smoother.
  wetK = max(wetK, smoothstep(shore - 0.07, shore, low) * pool * up * 0.8);
}
diffuseColor.rgb *= (1.0 - 0.5 * wetK) * (1.0 - 0.5 * puddle);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
${GROUND_ROUGH}
roughnessFactor = mix(roughnessFactor, mix(0.14, 0.34, ncRelief.b), wetK);
roughnessFactor = mix(roughnessFactor, 0.035, puddle);`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        // The sky and city lights should show as reflections, not as extra fill light: the
        // hemisphere light already provides the ambient.
        `#include <lights_fragment_maps>
iblIrradiance *= 0.3;
${GROUND_MIRROR}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
${GROUND_BUMP(key)}
float rippleK = 0.11 * puddle * uRain * smoothstep(26.0, 7.0, length(vViewPosition));
if (rippleK > 0.002) {
  vec2 rip = wetRipple(vWetPos.xz * 2.3, uTime) + wetRipple(vWetPos.xz * 3.1 + 5.0, uTime * 1.13 + 0.4);
  normal = normalize(normal + mat3(viewMatrix) * vec3(rip.x, 0.0, rip.y) * rippleK);
}`,
      );
  };
  m.customProgramCacheKey = () => `nc-wet-${key}`;
}
