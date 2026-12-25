import * as THREE from 'three';
import { LOOK } from '../config/tuning.js';

// Post-processing for the medium and high presets: the scene is rendered into a half-float
// (HDR, multisampled) target, bright light (neon, lamps, headlights, the sun) blooms through a
// dual-filter blur chain, then one composite pass applies filmic tone mapping, a cinematic colour
// grade (cool shadows, warm highlights, a touch more contrast), a vignette and fine grain.
// Without half-float render targets it stays off and the renderer draws straight to the screen.

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// Bright-pass: soft knee threshold, with a 4-tap downsample to half resolution.
const PREFILTER = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
varying vec2 vUv;
vec3 pick(vec2 uv) {
  vec3 c = min(texture2D(tSrc, uv).rgb, vec3(24.0));
  float br = max(c.r, max(c.g, c.b));
  if (!(br >= 0.0)) return vec3(0.0); // (a pixel gone wrong must not light up all around it)
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  float k = max(soft, br - uThreshold) / max(br, 1e-4);
  return c * k;
}
void main() {
  vec2 o = uTexel;
  vec3 c = pick(vUv + vec2(-o.x, -o.y)) + pick(vUv + vec2(o.x, -o.y)) + pick(vUv + vec2(-o.x, o.y)) + pick(vUv + vec2(o.x, o.y));
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;

const DOWN = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 o = uTexel;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += texture2D(tSrc, vUv - o).rgb;
  c += texture2D(tSrc, vUv + o).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb;
  c += texture2D(tSrc, vUv - vec2(o.x, -o.y)).rgb;
  gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const UP = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uScatter;
varying vec2 vUv;
void main() {
  vec2 o = uTexel * 0.5;
  vec3 c = texture2D(tSrc, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, o.y * 2.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  c += texture2D(tSrc, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  c += texture2D(tSrc, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  gl_FragColor = vec4(c / 12.0 * uScatter, 1.0);
}`;

// Rays of the sun: what is bright round it, smeared away from it, dimmer with each step.
const SHAFTS = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uSun;
varying vec2 vUv;
float sHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec2 st = (uSun - vUv) * 0.075;
  vec2 uv = vUv + st * sHash(gl_FragCoord.xy);
  vec3 c = vec3(0.0);
  float k = 1.0;
  for (int i = 0; i < 12; i++) {
    c += min(texture2D(tSrc, uv).rgb, vec3(3.0)) * k;
    k *= 0.9;
    uv += st;
  }
  gl_FragColor = vec4(c / 7.2, 1.0);
}`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tShafts;
uniform float uShafts;
uniform sampler2D tBloom;
uniform float uBloom;
uniform float uExposure;
uniform float uTime;
uniform float uVignette;
uniform float uSat;
uniform float uContrast;
uniform float uGamma;
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform float uAspect;
uniform vec2 uTexel;
uniform float uSharp;
varying vec2 vUv;
vec3 ncRRTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 ncAces(vec3 color) {
  const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  color *= uExposure / 0.6;
  color = ACESInputMat * color;
  color = ncRRTFit(color);
  color = ACESOutputMat * color;
  return clamp(color, 0.0, 1.0);
}
vec3 ncSRGB(vec3 v) {
  return mix(pow(v, vec3(0.41666)) * 1.055 - vec3(0.055), v * 12.92, vec3(lessThanEqual(v, vec3(0.0031308))));
}
float ncHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  // Sharper: away from the mean of the four neighbours, but never beyond the darkest and the
  // brightest of them (no halos). The screen shows the picture larger than it is drawn.
  vec3 mid = texture2D(tScene, vUv).rgb;
  vec3 nN = texture2D(tScene, vUv + vec2(0.0, uTexel.y)).rgb;
  vec3 nS = texture2D(tScene, vUv - vec2(0.0, uTexel.y)).rgb;
  vec3 nE = texture2D(tScene, vUv + vec2(uTexel.x, 0.0)).rgb;
  vec3 nW = texture2D(tScene, vUv - vec2(uTexel.x, 0.0)).rgb;
  vec3 lo = min(mid, min(min(nN, nS), min(nE, nW)));
  vec3 hi = max(mid, max(max(nN, nS), max(nE, nW)));
  vec3 hdr = clamp(mid + (mid - (nN + nS + nE + nW) * 0.25) * uSharp, lo, hi) + texture2D(tBloom, vUv).rgb * uBloom;
  if (uShafts > 0.0) hdr += texture2D(tShafts, vUv).rgb * uShafts;
  vec3 c = ncSRGB(ncAces(hdr));
  // Open up the shadows (the film curve above is hard on them).
  c = pow(c, vec3(uGamma));
  // Grade: split toning by luminance, saturation and an S-curve of contrast.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += uShadowTint * (1.0 - l) * (1.0 - l) + uHighTint * l * l;
  c = mix(vec3(l), c, uSat);
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
  // Vignette and fine grain (also hides banding in the dark sky).
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
  c *= 1.0 - uVignette * smoothstep(0.35, 1.05, length(q));
  c += (ncHash(gl_FragCoord.xy + fract(uTime) * 917.0) - 0.5) * 0.018;
  gl_FragColor = vec4(c, 1.0);
}`;

export class PostFX {
  constructor(renderer) {
    this.renderer = renderer;
    const ext = renderer.extensions;
    this.supported = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
    this.enabled = false;
    this.samples = 0;
    this.levels = 5;
    this.size = new THREE.Vector2();
    this.target = null;
    this.mips = [];
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    const mat = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra });
    this.prefilter = mat(PREFILTER, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uKnee: { value: 0.3 } });
    this.down = mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.up = mat(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uScatter: { value: 0.85 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.shafts = mat(SHAFTS, { tSrc: { value: null }, uSun: { value: new THREE.Vector2() } });
    this.sun = null; // { dir, k }: the sun, for its rays (see setSun)
    this.composite = mat(COMPOSITE, {
      tShafts: { value: null },
      uShafts: { value: 0 },
      tScene: { value: null },
      tBloom: { value: null },
      uBloom: { value: 0.5 },
      uExposure: { value: 1 },
      uTime: { value: 0 },
      uVignette: { value: 0.32 },
      uSat: { value: 1.0 },
      uContrast: { value: 0.12 },
      uGamma: { value: LOOK.gamma },
      uShadowTint: { value: new THREE.Vector3(-0.01, 0.012, 0.028) },
      uHighTint: { value: new THREE.Vector3(0.03, 0.012, -0.02) },
      uAspect: { value: 1 },
      uTexel: { value: new THREE.Vector2() },
      uSharp: { value: LOOK.sharp },
    });
    // Look, driven by the world (night, rain): see setLook.
    this.bloom = 0.5;
    this.threshold = 1;
  }

  /** Quality preset: post-processing on or off, MSAA samples and bloom depth. */
  setQuality(q) {
    this.enabled = this.supported && !!q.post;
    this.samples = q.msaa || 0;
    this.levels = q.bloomLevels || 5;
    this.disposeTargets();
  }

  /** Night (0..1) and rain (0..1): more bloom and glow at night and in the rain. */
  setLook(night, rain, time) {
    const U = this.composite.uniforms;
    U.uBloom.value = LOOK.bloom[0] + night * (LOOK.bloom[1] - LOOK.bloom[0]) + rain * 0.18;
    U.uTime.value = time;
    U.uSat.value = 1.02 - rain * 0.1 + night * 0.06;
    U.uContrast.value = 0.1 + night * 0.06;
    U.uVignette.value = 0.26 + night * 0.12;
    this.prefilter.uniforms.uThreshold.value = LOOK.bloomFrom[0] + night * (LOOK.bloomFrom[1] - LOOK.bloomFrom[0]) - rain * 0.1;
  }

  /** The sun's direction, and how strong its rays are (0 = none). */
  setSun(dir, k) {
    this.sun = { dir, k: k * LOOK.shafts };
  }

  disposeTargets() {
    this.shaftTarget?.dispose();
    this.shaftTarget = null;
    this.target?.dispose();
    for (const m of this.mips) m.dispose();
    this.target = null;
    this.mips = [];
    this.size.set(0, 0);
  }

  ensureTargets() {
    const r = this.renderer;
    const s = r.getDrawingBufferSize(_v);
    if (this.target && s.x === this.size.x && s.y === this.size.y) return;
    this.disposeTargets();
    this.size.copy(s);
    const opts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.target = new THREE.WebGLRenderTarget(s.x, s.y, { ...opts, depthBuffer: true, samples: this.samples });
    let w = s.x;
    let h = s.y;
    for (let i = 0; i < this.levels; i++) {
      w = Math.max(1, Math.round(w / 2));
      h = Math.max(1, Math.round(h / 2));
      this.mips.push(new THREE.WebGLRenderTarget(w, h, opts));
    }
  }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.cam);
  }

  /** Renders the scene through the effect chain (or straight to the screen when off). */
  render(scene, camera) {
    const r = this.renderer;
    if (!this.enabled) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      return;
    }
    this.ensureTargets();
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    const autoClear = r.autoClear;
    // Bright pass into the first mip, then down the chain.
    let src = this.target;
    this.prefilter.uniforms.tSrc.value = src.texture;
    this.prefilter.uniforms.uTexel.value.set(0.5 / src.width, 0.5 / src.height);
    this.pass(this.prefilter, this.mips[0]);
    for (let i = 1; i < this.mips.length; i++) {
      src = this.mips[i - 1];
      this.down.uniforms.tSrc.value = src.texture;
      this.down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.pass(this.down, this.mips[i]);
    }
    const rays = this.sunRays(camera);
    // Back up, adding each blurred level onto the one above it.
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) {
      src = this.mips[i];
      this.up.uniforms.tSrc.value = src.texture;
      this.up.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      this.pass(this.up, this.mips[i - 1]);
    }
    r.autoClear = autoClear;
    const U = this.composite.uniforms;
    U.tScene.value = this.target.texture;
    U.tBloom.value = this.mips[0].texture;
    U.uShafts.value = rays;
    U.tShafts.value = rays ? this.shaftTarget.texture : null;
    U.uExposure.value = r.toneMappingExposure;
    U.uAspect.value = this.size.x / Math.max(1, this.size.y);
    U.uTexel.value.set(1 / this.size.x, 1 / this.size.y);
    this.pass(this.composite, null);
  }

  /** Draws the rays of the sun, if it stands in the picture or near it; returns their strength. */
  sunRays(camera) {
    const S = this.sun;
    if (!S || S.k < 0.01 || this.mips.length < 3) return 0;
    const fwd = _p.set(0, 0, -1).transformDirection(camera.matrixWorld).dot(S.dir);
    if (fwd < 0.15) return 0;
    _p.copy(camera.position).setFromMatrixPosition(camera.matrixWorld).addScaledVector(S.dir, 100).project(camera);
    const out = Math.max(Math.abs(_p.x), Math.abs(_p.y));
    const k = S.k * Math.min(1, Math.max(0, (1.7 - out) / 0.7));
    if (k <= 0.01) return 0;
    const src = this.mips[1];
    this.shaftTarget ??= src.clone();
    this.shafts.uniforms.tSrc.value = src.texture;
    this.shafts.uniforms.uSun.value.set(_p.x * 0.5 + 0.5, _p.y * 0.5 + 0.5);
    this.pass(this.shafts, this.shaftTarget);
    return k;
  }

  /** The target the scene is drawn into (null when off): shaders compile for it. */
  get sceneTarget() {
    if (!this.enabled) return null;
    this.ensureTargets();
    return this.target;
  }
}

const _v = new THREE.Vector2();
const _p = new THREE.Vector3();
