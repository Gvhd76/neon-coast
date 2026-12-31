import * as THREE from 'three';
import { LIGHTS, LOOK } from '../config/tuning.js';

// The lamps, neon signs, shop windows, headlights and fires of the night, and their light on
// everything: people, cars, walls and streets. A light of three's own for each would be far too much
// for a phone. Instead all of them are drawn from above into one small picture round the player (one
// draw call): its colours are the light that arrives at each place, its alpha how high up the light
// hangs. Every lit material looks into it once. A wall or a back looks a step in the direction it
// faces, so the side towards a lamp is bright and the other one dark.

const at = { x: 0, y: 0, z: 0, w: 0 }; // centre, 1 / size, strength (0 = off: costs one comparison)
const field = { value: null };

const C = THREE.ShaderChunk;
C.lights_pars_begin += /* glsl */ `
uniform sampler2D ncField;
uniform highp vec4 ncFieldAt;
vec3 ncFieldLight(vec3 viewPos, vec3 viewN) {
  highp vec3 p = (vec4(viewPos, 0.0) * viewMatrix).xyz + cameraPosition;
  vec3 n = inverseTransformDirection(viewN, viewMatrix);
  highp vec2 uv = (p.xz + n.xz * ${LIGHTS.lean.toFixed(2)} - ncFieldAt.xy) * ncFieldAt.z + 0.5;
  vec2 e = abs(uv - 0.5) * 2.0;
  float inside = 1.0 - smoothstep(0.8, 0.98, max(e.x, e.y));
  if (inside <= 0.0) return vec3(0.0);
  vec4 L = textureLod(ncField, uv, 0.0);
  float up = L.a / max(L.r + L.g + L.b, 1e-3) - p.y; // how far above this spot the lights hang
  L.rgb /= 1.0 + dot(L.rgb, vec3(0.333)) * ${LIGHTS.soft.toFixed(2)};
  float far = up > 0.0 ? 1.0 / (1.0 + up * up * 0.012) : 1.0 / (1.0 + up * up * 0.11);
  float facing = 0.66 + 0.34 * n.y * clamp(up * 0.5, -1.0, 1.0);
  return L.rgb * (far * facing * inside * ncFieldAt.w);
}`;
C.lights_fragment_end += /* glsl */ `
if (ncFieldAt.w > 0.0) reflectedLight.directDiffuse += material.diffuseColor * ncFieldLight(geometryPosition, geometryNormal);`;

// (three copies the uniforms of each material; these two stay one and the same for all of them.)
const LIT = ['lambert', 'phong', 'standard', 'physical', 'toon'];
const own = { ncField: field, ncFieldAt: { value: at } };
for (const k of LIT) THREE.ShaderLib[k].uniforms.ncFieldAt = own.ncFieldAt;
// The haze in the distance takes the colour of the low sun when one looks towards it, as the sky does.
const sunHaze = { dir: { x: 0, y: 1, z: 0 }, color: { x: 0, y: 0, z: 0 } };
const hazeOwn = { ncSunDir: { value: sunHaze.dir }, ncSunHaze: { value: sunHaze.color } };
C.fog_pars_vertex += '\n#ifdef USE_FOG\nvarying vec3 vNcEye;\n#endif';
C.fog_vertex += '\n#ifdef USE_FOG\nvNcEye = mvPosition.xyz;\n#endif';
C.fog_pars_fragment += /* glsl */ `
#ifdef USE_FOG
varying vec3 vNcEye;
uniform vec3 ncSunDir;
uniform vec3 ncSunHaze;
vec3 ncFogColor() {
  float s = max(0.0, dot(normalize(vNcEye), (viewMatrix * vec4(ncSunDir, 0.0)).xyz));
  float s2 = s * s;
  float s6 = s2 * s2 * s2;
  return fogColor + ncSunHaze * (s6 * 0.28 + s6 * s6 * s6 * s6 * 0.3);
}
#endif`;
C.fog_fragment = C.fog_fragment.replace('fogColor, fogFactor', 'fogFactor > 0.0 ? ncFogColor() : fogColor, fogFactor');
Object.assign(THREE.UniformsLib.fog, hazeOwn);

/** The sun for that haze: its direction and colour, k = how much of it. */
export function setSunHaze(dir, color, k) {
  Object.assign(sunHaze.dir, { x: dir.x, y: dir.y, z: dir.z });
  k *= LOOK.haze;
  Object.assign(sunHaze.color, { x: color.r * k, y: color.g * k, z: color.b * k });
}

// The soft edge of shadows: more looks spread over a disc instead of three's five, so that it stays
// smooth when it is wide. (`n` is settled before the first material is compiled.)
const SHADOWS = C.shadowmap_pars_fragment;
export function setShadowTaps(n) {
  C.shadowmap_pars_fragment = SHADOWS.replace(/shadow = \(\s*(texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( \d, 5, phi \) \* radius, shadowCoord\.z \) \)\s*\+?\s*)+\) \* 0\.2;/, `shadow = 0.0;
				for ( int nk = 0; nk < ${n}; nk ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( nk, ${n}, phi ) * radius, shadowCoord.z ) );
				shadow *= ${(1 / n).toFixed(5)};`);
}
setShadowTaps(8);

const clone = THREE.UniformsUtils.clone;
THREE.UniformsUtils.clone = (src) => {
  const out = clone(src);
  if (src.ncFieldAt) Object.assign(out, own);
  if (src.fogColor) Object.assign(out, hazeOwn);
  return out;
};

const VERT = /* glsl */ `
attribute vec4 aAt;    // x, z, reach (round) or length (cone), height
attribute vec4 aColor; // r, g, b, kind (0 round, 1 cone)
attribute vec2 aDir;
uniform vec3 uView;    // centre, 2 / size
varying vec2 vP;
varying vec4 vC;
varying float vH;
void main() {
  vec2 p = position.xy;
  vec2 w;
  if (aColor.w > 0.5) {
    vP = vec2(p.x, p.y * 0.5 + 0.5);
    w = aAt.xy + aDir * (vP.y * aAt.z) + vec2(aDir.y, -aDir.x) * (p.x * aAt.z * 0.5);
  } else {
    vP = p;
    w = aAt.xy + p * aAt.z;
  }
  vC = aColor;
  vH = aAt.w;
  gl_Position = vec4((w - uView.xy) * uView.z, 0.0, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec2 vP;
varying vec4 vC;
varying float vH;
void main() {
  float k;
  if (vC.w > 0.5) {
    // A headlight: a fan that opens ahead, soft at its sides, paler with the distance.
    float u = vP.y;
    float side = vP.x / (0.12 + 0.62 * u);
    k = smoothstep(0.0, 0.08, u) * (1.0 - u) * (1.0 - u) * exp(-side * side * 2.4) * (1.0 - smoothstep(0.7, 1.0, abs(vP.x)));
  } else {
    float r2 = dot(vP, vP);
    float f = max(0.0, 1.0 - r2);
    k = f * f / (0.35 + 2.6 * r2) * 0.35;
  }
  vec3 c = vC.rgb * k;
  gl_FragColor = vec4(c, (c.r + c.g + c.b) * vH);
}`;

const FLOATS = 10;

export class LightField {
  constructor(renderer) {
    this.renderer = renderer;
    const ext = renderer.extensions;
    this.supported = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
    this.on = false;
    this.strength = 0;
    this.fixed = []; // every lamp, sign and shop of the town: { x, z, r, h, c: [r, g, b], prop }
    this.cells = new Map();
    this.near = [];
    this.nearAt = null;
    this.max = LIGHTS.max;
    this.n = 0;
    this.data = new Float32Array(this.max * FLOATS);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', new THREE.InterleavedBufferAttribute(this.buffer, 4, 0));
    g.setAttribute('aColor', new THREE.InterleavedBufferAttribute(this.buffer, 4, 4));
    g.setAttribute('aDir', new THREE.InterleavedBufferAttribute(this.buffer, 2, 8));
    g.instanceCount = 0;
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uView: { value: new THREE.Vector3() } },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(g, this.mat);
    mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(mesh);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.clear = new THREE.Color();
  }

  /** Half the width of the lit area: further off the flat pools under the lamps have to do. */
  get range() {
    return this.on ? this.size / 2 : 0;
  }

  setQuality(q) {
    const N = this.supported ? q.lightField || 0 : 0;
    this.on = N > 0;
    this.size = N * LIGHTS.texel;
    if (!N || (this.target && this.target.width === N)) return;
    this.target?.dispose();
    this.target = new THREE.WebGLRenderTarget(N, N, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    field.value = this.target.texture;
  }

  setFixed(list) {
    this.fixed = list;
    this.cells.clear();
    for (const l of list) {
      const k = `${Math.floor(l.x / 32)},${Math.floor(l.z / 32)}`;
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push(l);
    }
    this.nearAt = null;
  }

  gather(x, z) {
    const A = this.nearAt;
    if (A && Math.abs(A.x - x) < 8 && Math.abs(A.z - z) < 8) return;
    this.nearAt = { x, z };
    this.near.length = 0;
    const R = this.size / 2 + 8 + LIGHTS.lamp.reach;
    for (let i = Math.floor((x - R) / 32); i <= Math.floor((x + R) / 32); i++)
      for (let j = Math.floor((z - R) / 32); j <= Math.floor((z + R) / 32); j++) {
        const c = this.cells.get(`${i},${j}`);
        if (c) for (const l of c) if (Math.abs(l.x - x) < R && Math.abs(l.z - z) < R) this.near.push(l);
      }
    // The nearest ones, should there be too many.
    if (this.near.length > this.max - LIGHTS.moving) {
      this.near.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2);
      this.near.length = this.max - LIGHTS.moving;
    }
  }

  /** A round light. */
  round(x, z, h, reach, r, g, b) {
    this.put(x, z, reach, h, r, g, b, 0, 0, 0);
  }

  /** A headlight from (x, z) in the direction (dx, dz), len metres long. */
  cone(x, z, h, dx, dz, len, r, g, b) {
    this.put(x, z, len, h, r, g, b, 1, dx, dz);
  }

  put(x, z, reach, h, r, g, b, kind, dx, dz) {
    if (this.n >= this.max || Math.abs(x - at.x) > this.size / 2 + reach || Math.abs(z - at.y) > this.size / 2 + reach) return;
    const D = this.data;
    let o = this.n++ * FLOATS;
    D[o++] = x;
    D[o++] = z;
    D[o++] = reach;
    D[o++] = h;
    D[o++] = r;
    D[o++] = g;
    D[o++] = b;
    D[o++] = kind;
    D[o++] = dx;
    D[o] = dz;
  }

  /** A new picture for lights round (x, z), but for those `skip` says no to. Returns false if there is none (by day). */
  begin(x, z, night, skip = null) {
    this.strength = this.on ? Math.min(1, Math.max(0, (night - LIGHTS.from) / (1 - LIGHTS.from))) : 0;
    at.w = 0;
    if (!this.strength) return false;
    // (In whole texels, or the light would shimmer as one walks.)
    const t = LIGHTS.texel;
    at.x = Math.round(x / t) * t;
    at.y = Math.round(z / t) * t;
    at.z = 1 / this.size;
    this.n = 0;
    this.gather(at.x, at.y);
    for (const l of this.near) if (!l.prop?.broken && !skip?.(l)) this.round(l.x, l.z, l.h, l.r, l.c[0], l.c[1], l.c[2]);
    return true;
  }

  end() {
    const r = this.renderer;
    this.geo.instanceCount = this.n;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, Math.max(1, this.n) * FLOATS);
    this.buffer.needsUpdate = true;
    this.mat.uniforms.uView.value.set(at.x, at.y, 2 / this.size);
    const old = r.getRenderTarget();
    const alpha = r.getClearAlpha();
    r.getClearColor(this.clear);
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.target);
    r.clear(true, false, false);
    const auto = r.autoClear;
    r.autoClear = false;
    r.render(this.scene, this.cam);
    r.autoClear = auto;
    r.setRenderTarget(old);
    r.setClearColor(this.clear, alpha);
    at.w = this.strength * LIGHTS.power;
  }

  /** Lights off while something else than the town is shown (the gun shop's close-up). */
  mute(v) {
    if (v) at.w = 0;
  }
}
