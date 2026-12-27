import * as THREE from 'three';
import { LOOK } from '../config/tuning.js';
import { LAND, landMap } from '../fx/LandMap.js';

// Post-processing for the medium and high presets: the scene is rendered into a half-float
// (HDR, multisampled) target, bright light (neon, lamps, headlights, the sun) blooms through a
// dual-filter blur chain, then one composite pass applies filmic tone mapping, a cinematic colour
// grade (cool shadows, warm highlights, a touch more contrast), a vignette and fine grain.
// From the depth of the picture come three more: corners and what lies close together get less light
// (AO), mist hangs round the mountains with the sun's rays in it (MIST), and what the camera moves
// past is blurred, all but the player's own car (in the composite pass, see uKeep).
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

// How much of the sky's light reaches each spot (r), whether it is part of the player's car (g) and
// how far away it is (b). Half size, softened by AO_BLUR.
const AO = /* glsl */ `
uniform highp sampler2D tDepth;
uniform mat4 uInvProj;
uniform mat4 uCam;      // from the camera's space to the world
uniform mat4 uKeep;     // from the world to a box of -1..1 round what stays sharp
uniform vec2 uTexel;    // of the full picture
uniform float uRadius;  // m
uniform float uScale;   // height of the picture for 1 m at 1 m, in uv
uniform float uAspect;
varying vec2 vUv;
vec3 at(vec2 uv) {
  vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  // (In the middle of a point of the full picture, not on the border between two.)
  vec2 uv = (floor(gl_FragCoord.xy) * 2.0 + 0.5) * uTexel;
  vec3 p = at(uv);
  float far = -p.z;
  vec3 b = abs((uKeep * (uCam * vec4(p, 1.0))).xyz);
  float keep = 1.0 - smoothstep(0.97, 1.03, max(b.x, max(b.y, b.z)));
  float open = 1.0;
#if SAMPLES > 0
  if (far < 70.0) {
    // The surface's normal, from the nearer neighbour on either side (so that edges stay clean).
    vec3 r = at(uv + vec2(uTexel.x, 0.0)) - p;
    vec3 l = p - at(uv - vec2(uTexel.x, 0.0));
    vec3 u = at(uv + vec2(0.0, uTexel.y)) - p;
    vec3 d = p - at(uv - vec2(0.0, uTexel.y));
    vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832;
    float size = min(uRadius * uScale / far, 0.22);
    float sum = 0.0;
    for (int i = 0; i < SAMPLES; i++) {
      float k = (float(i) + 0.5) / float(SAMPLES);
      float a = spin + float(i) * 2.39996;
      vec3 v = at(uv + vec2(cos(a) / uAspect, sin(a)) * size * sqrt(k)) - p;
      float vv = dot(v, v);
      float f = max(0.0, 1.0 - vv / (uRadius * uRadius));
      sum += f * f * max(0.0, (dot(v, n) - 0.012 - far * 0.0016) / (vv + 0.02));
    }
    open = mix(max(0.0, 1.0 - sum * 2.6 / float(SAMPLES)), 1.0, smoothstep(35.0, 70.0, far));
  }
#endif
  gl_FragColor = vec4(open, keep, far, 1.0);
}`;

const AO_BLUR = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tSrc, vUv);
  float sum = c.r * 2.0;
  float all = 2.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec4 s = texture2D(tSrc, vUv + vec2(float(x), float(y)) * uTexel * 1.5);
      float w = max(0.0, 1.0 - abs(s.b - c.b) / (0.12 + c.b * 0.03));
      sum += s.r * w;
      all += w;
    }
  }
  gl_FragColor = vec4(sum / all, c.gba);
}`;

// Mist on the slopes: a walk along the line of sight that gathers what light the mist sends to the
// eye. It is lit by the sun where neither a ridge nor a cloud stands in between: hence the rays.
const MIST = /* glsl */ `
uniform highp sampler2D tDepth;
uniform sampler2D tLand;
uniform sampler2D tNoise;
uniform mat4 uInvProj;
uniform mat4 uCam;
uniform vec2 uTexel;
uniform vec3 uSunDir;
uniform vec3 uSunLight;
uniform vec3 uSkyLight;
uniform float uDense;
uniform float uTime;
varying vec2 vUv;
vec2 land(vec2 q) {
  vec2 t = texture2D(tLand, (q - vec2(${LAND.x0.toFixed(1)}, ${LAND.z0.toFixed(1)})) / ${LAND.size.toFixed(1)}).rg;
  return vec2(t.r * ${LAND.top.toFixed(1)}, t.g);
}
void main() {
  // (The farthest of four spots, so that no bright rim is left round what stands before it.)
  float z = max(max(texture2D(tDepth, vUv + uTexel * vec2(1.5, 1.5)).x, texture2D(tDepth, vUv + uTexel * vec2(-1.5, 1.5)).x),
                max(texture2D(tDepth, vUv + uTexel * vec2(1.5, -1.5)).x, texture2D(tDepth, vUv + uTexel * vec2(-1.5, -1.5)).x));
  vec4 v = uInvProj * vec4(vUv * 2.0 - 1.0, min(z, 0.99999) * 2.0 - 1.0, 1.0);
  vec3 to = v.xyz / v.w;
  float len = min(length(to), 1700.0);
  vec3 dir = mat3(uCam) * normalize(to);
  vec3 eye = uCam[3].xyz;
  float sd = dot(dir, uSunDir);
  // Mist scatters light mostly onwards: it glows when one looks towards the sun.
  float phase = 0.42 + 1.5 * pow(max(0.0, sd), 5.0) + 0.16 * sd * sd;
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 light = vec3(0.0);
  float clear = 1.0;
  float last = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float t = len * pow((float(i) + dither) / float(STEPS), 1.5);
    float next = len * pow((float(i) + 1.0) / float(STEPS), 1.5);
    vec3 p = eye + dir * t;
    vec2 g = land(p.xz);
    if (g.y > 0.004) {
      float over = p.y - g.x * 0.55;
      float n = texture2D(tNoise, p.xz * 0.00115 + p.y * 0.0011 + vec2(uTime * 0.0016, uTime * 0.0007)).r;
      float bank = exp(-max(over - 14.0, 0.0) / 62.0) * smoothstep(0.4, 0.68, n);
      float dense = g.y * (bank + 0.035 * exp(-max(over, 0.0) / 170.0)) * uDense;
      if (dense > 1e-6) {
        float sun = 1.0;
        for (int k = 0; k < 3; k++) {
          vec3 q = p + uSunDir * (k == 0 ? 90.0 : k == 1 ? 260.0 : 620.0);
          sun *= smoothstep(-30.0, 22.0, q.y - land(q.xz).x);
        }
        float gap = texture2D(tNoise, (p.xz + uSunDir.xz / max(uSunDir.y, 0.09) * (620.0 - p.y)) * 0.0031).r;
        sun *= mix(0.07, 1.6, smoothstep(0.46, 0.62, gap));
        float through = exp(-dense * (next - last));
        light += clear * (1.0 - through) * (uSunLight * sun * phase + uSkyLight);
        clear *= through;
      }
    }
    last = next;
  }
  gl_FragColor = vec4(light, clear);
}`;

const COMPOSITE = /* glsl */ `
uniform sampler2D tAO;
uniform float uAO;
uniform sampler2D tMist;
uniform float uMist;
uniform highp sampler2D tDepth;
uniform mat4 uPrev;     // from this picture's place on the screen (and depth) to the last one's
uniform float uMotion;  // how much of the way moved since then is blurred (0 = off)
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
  vec3 hdr = clamp(mid + (mid - (nN + nS + nE + nW) * 0.25) * uSharp, lo, hi);
#if TAPS > 0
  vec4 near = texture2D(tAO, vUv);
  float z = uMotion > 0.0 || uMist > 0.0 ? texture2D(tDepth, vUv).x : 1.0;
  if (uMotion > 0.0 && near.g < 0.99) {
    vec4 was = uPrev * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
    vec2 way = (vUv - (was.xy / was.w * 0.5 + 0.5)) * uMotion;
    float l = length(way * vec2(uAspect, 1.0));
    way *= min(1.0, ${LOOK.motionMost.toFixed(3)} / max(l, 1e-5));
    float px = min(l, ${LOOK.motionMost.toFixed(3)}) / uTexel.y;
    if (px > 1.2) {
      float jit = ncHash(gl_FragCoord.xy) - 0.5;
      vec3 sum = hdr;
      float all = 1.0;
      for (int i = 0; i < TAPS; i++) {
        vec2 uv = vUv + way * ((float(i) + 0.5 + jit) / float(TAPS) - 0.5);
        // (The car's own colours are not smeared over the road.)
        float w = 1.0 - texture2D(tAO, uv).g;
        sum += min(texture2D(tScene, uv).rgb, vec3(12.0)) * w;
        all += w;
      }
      hdr = mix(hdr, sum / all, smoothstep(1.2, 3.0, px) * (1.0 - near.g));
    }
  }
  // Corners keep back the light of the sky; lamps and what the sun shines on hardly notice.
  hdr *= mix(1.0, near.r, uAO * (1.0 - 0.65 * smoothstep(0.35, 1.6, max(hdr.r, max(hdr.g, hdr.b)))));
  if (uMist > 0.0) {
    // (Four looks, a point of the small picture apart, take the grain out of it.)
    vec2 mo = uTexel * 2.6;
    vec4 mist = (texture2D(tMist, vUv + vec2(mo.x, mo.y * 0.4)) + texture2D(tMist, vUv + vec2(-mo.x * 0.4, mo.y)) + texture2D(tMist, vUv + vec2(-mo.x, -mo.y * 0.4)) + texture2D(tMist, vUv + vec2(mo.x * 0.4, -mo.y))) * 0.25;
    float k = uMist * smoothstep(25.0, 130.0, near.b);
    hdr = hdr * mix(1.0, mist.a, k) + mist.rgb * k;
  }
#endif
  hdr += texture2D(tBloom, vUv).rgb * uBloom;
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
    this.ao = mat(AO, { tDepth: { value: null }, uInvProj: { value: null }, uCam: { value: null }, uKeep: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: LOOK.aoRadius }, uScale: { value: 1 }, uAspect: { value: 1 } }, { defines: { SAMPLES: 8 } });
    this.aoBlur = mat(AO_BLUR, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.mist = mat(MIST, { tDepth: { value: null }, tLand: { value: null }, tNoise: { value: null }, uInvProj: { value: null }, uCam: { value: null }, uTexel: { value: new THREE.Vector2() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunLight: { value: new THREE.Color() }, uSkyLight: { value: new THREE.Color() }, uDense: { value: 0 }, uTime: { value: 0 } }, { defines: { STEPS: 10 } });
    this.keep = null; // { matrix (world), half [x, y, z], y0 }: what motion does not blur (see setKeep)
    this.motion = 0; // how strong that blur is
    this.frameTime = 0; // s between two pictures; 0 = by the clock
    this.lastAt = 0;
    this.prevVP = null; // the last picture's camera
    this.prevPos = new THREE.Vector3();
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
      tAO: { value: null },
      uAO: { value: 0 },
      tMist: { value: null },
      uMist: { value: 0 },
      tDepth: { value: null },
      uPrev: { value: new THREE.Matrix4() },
      uMotion: { value: 0 },
    }, { defines: { TAPS: 0 } });
    // Look, driven by the world (night, rain): see setLook.
    this.bloom = 0.5;
    this.threshold = 1;
  }

  /** Quality preset: post-processing on or off, MSAA samples and bloom depth. */
  setQuality(q) {
    this.enabled = this.supported && !!q.post;
    this.samples = q.msaa || 0;
    this.levels = q.bloomLevels || 5;
    const define = (m, key, v) => {
      if (m.defines[key] === v) return;
      m.defines[key] = v;
      m.needsUpdate = true;
    };
    this.useAO = q.ao || 0;
    this.useMist = q.mist || 0;
    this.useMotion = q.motion || 0;
    this.deep = this.enabled && !!(this.useAO || this.useMist || this.useMotion);
    define(this.ao, 'SAMPLES', this.useAO);
    define(this.mist, 'STEPS', this.useMist || 1);
    define(this.composite, 'TAPS', this.deep ? Math.max(1, this.useMotion) : 0);
    this.disposeTargets();
  }

  /** What the camera's movement does not blur: `matrix` its place, a box `half` wide, high, long. */
  setKeep(matrix, x, y, z, y0 = 0) {
    const K = this.ao.uniforms.uKeep.value;
    // (Its floor is a little above the ground, which does blur.)
    K.makeScale(x, y / 2, z).setPosition(0, y0 + y / 2, 0).premultiply(matrix).invert();
  }

  /** The mist round the mountains (Sky.js): sunDir, colours, density, noise texture, clock. */
  setMist(sunDir, sun, sky, dense, noise, time) {
    const U = this.mist.uniforms;
    U.uSunDir.value.copy(sunDir);
    U.uSunLight.value.copy(sun);
    U.uSkyLight.value.copy(sky);
    U.uDense.value = dense;
    U.tNoise.value = noise;
    U.uTime.value = time;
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
    for (const k of ['aoTarget', 'aoSoft', 'mistTarget']) {
      this[k]?.dispose();
      this[k] = null;
    }
    this.target?.depthTexture?.dispose();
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
    if (this.deep) {
      this.target.depthTexture = new THREE.DepthTexture(s.x, s.y, THREE.UnsignedIntType);
      const half = (k) => [Math.max(1, Math.round(s.x / k)), Math.max(1, Math.round(s.y / k))];
      this.aoTarget = new THREE.WebGLRenderTarget(...half(2), opts);
      if (this.useAO) this.aoSoft = new THREE.WebGLRenderTarget(...half(2), opts);
      if (this.useMist) this.mistTarget = new THREE.WebGLRenderTarget(...half(4), opts);
    }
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
  render(scene, camera, plain = false) {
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
    if (this.deep) this.renderDeep(camera, plain);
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

  /** The passes that need the depth of the picture. plain: a picture of its own (a gun close up). */
  renderDeep(camera, plain) {
    const C = this.composite.uniforms;
    const depth = this.target.depthTexture;
    const { x: w, y: h } = this.size;
    const A = this.ao.uniforms;
    A.tDepth.value = depth;
    A.uInvProj.value = camera.projectionMatrixInverse;
    A.uCam.value = camera.matrixWorld;
    A.uTexel.value.set(1 / w, 1 / h);
    A.uAspect.value = w / h;
    A.uScale.value = camera.projectionMatrix.elements[5] / 2;
    this.pass(this.ao, this.aoTarget);
    let near = this.aoTarget;
    if (this.useAO) {
      this.aoBlur.uniforms.tSrc.value = near.texture;
      this.aoBlur.uniforms.uTexel.value.set(1 / near.width, 1 / near.height);
      this.pass(this.aoBlur, this.aoSoft);
      near = this.aoSoft;
    }
    C.tAO.value = near.texture;
    C.uAO.value = this.useAO ? LOOK.ao : 0;
    C.tDepth.value = depth;
    const M = this.mist.uniforms;
    C.uMist.value = 0;
    if (this.useMist && !plain && M.uDense.value > 1e-6) {
      M.tLand.value ??= landMap();
      M.tDepth.value = depth;
      M.uInvProj.value = camera.projectionMatrixInverse;
      M.uCam.value = camera.matrixWorld;
      M.uTexel.value.set(1 / w, 1 / h);
      this.pass(this.mist, this.mistTarget);
      C.tMist.value = this.mistTarget.texture;
      C.uMist.value = 1;
    }
    // Where each spot was in the last picture. (Not after a cut: the camera then jumps.)
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const now = performance.now();
    const dt = this.frameTime || Math.min(0.1, Math.max(0.004, (now - this.lastAt) / 1000));
    this.lastAt = now;
    _p.setFromMatrixPosition(camera.matrixWorld);
    C.uMotion.value = 0;
    if (this.useMotion && !plain && this.motion > 0 && this.prevVP && this.prevCam === camera && _p.distanceTo(this.prevPos) < 6) {
      C.uMotion.value = this.motion * Math.min(1.5, LOOK.motionTime / dt);
      C.uPrev.value.copy(_vp).invert().premultiply(this.prevVP);
    }
    this.prevVP = (this.prevVP || new THREE.Matrix4()).copy(_vp);
    this.prevCam = plain ? null : camera;
    this.prevPos.copy(_p);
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
const _vp = new THREE.Matrix4();
