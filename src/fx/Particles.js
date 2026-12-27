import * as THREE from 'three';
import { FLAME_GLSL } from './flame.glsl.js';

// Particle presets. Sizes in metres, life in seconds.
export const TYPES = {
  smoke: { life: [1.6, 2.6], size: [1.0, 4.2], alpha: 0.5, color: [0.32, 0.32, 0.34], up: [0.8, 1.8], spread: 0.6, gravity: -0.3, drag: 0.6, add: false },
  grill: { life: [1.1, 1.9], size: [0.3, 1.5], alpha: 0.2, color: [0.78, 0.78, 0.78], up: [0.7, 1.2], spread: 0.15, gravity: -0.2, drag: 0.5, add: false },
  tire: { life: [0.7, 1.3], size: [0.6, 3.0], alpha: 0.26, color: [0.92, 0.92, 0.94], up: [0.2, 0.7], spread: 0.6, gravity: -0.2, drag: 1.4, add: false },
  dust: { life: [0.6, 1.0], size: [0.5, 2.2], alpha: 0.4, color: [0.78, 0.68, 0.52], up: [0.3, 0.9], spread: 1.2, gravity: 0, drag: 2, add: false },
  debris: { life: [0.8, 1.4], size: [0.13, 0.1], alpha: 1, color: [0.22, 0.22, 0.24], up: [2, 5], spread: 3, gravity: 16, drag: 0.3, add: false, hard: true },
  water: { life: [0.7, 1.1], size: [0.25, 0.7], alpha: 0.75, color: [0.82, 0.9, 1.0], up: [4, 7], spread: 0.8, gravity: 12, drag: 0.2, add: false },
  spray: { life: [0.45, 0.95], size: [0.3, 2.3], alpha: 0.085, color: [0.74, 0.79, 0.84], up: [0.3, 0.8], spread: 0.5, gravity: 0.9, drag: 2.4, add: false },
  // ...and the drops in it
  drops: { life: [0.25, 0.5], size: [0.035, 0.02], alpha: 0.6, color: [0.85, 0.9, 0.96], up: [0.8, 2], spread: 1, gravity: 9, drag: 0.6, add: false, hard: true },
  splash: { life: [0.5, 0.8], size: [0.4, 1.2], alpha: 0.7, color: [0.9, 0.95, 1.0], up: [1.5, 3.5], spread: 2, gravity: 9, drag: 0.6, add: false },
  sparks: { life: [0.2, 0.5], size: [0.04, 0.015], alpha: 1, color: [2.4, 0.85, 0.16], up: [1, 4], spread: 6, gravity: 14, drag: 0.5, add: true, hard: true },
  fire: { life: [0.45, 0.85], size: [1.35, 0.95], alpha: 0.95, color: [1, 1, 1], up: [1.1, 2.2], spread: 0.4, gravity: -1, drag: 0.8, add: true, flame: 4 },
  ember: { life: [0.8, 1.8], size: [0.035, 0.012], alpha: 1, color: [4.2, 1.1, 0.12], up: [1.5, 3.6], spread: 0.9, gravity: -0.6, drag: 0.7, add: true, hard: true },
  glass: { life: [0.5, 0.9], size: [0.055, 0.035], alpha: 1, color: [0.75, 0.92, 1.0], up: [1.5, 3.5], spread: 3, gravity: 14, drag: 0.3, add: true, hard: true },
  cash: { life: [0.7, 1.0], size: [0.3, 0.1], alpha: 1, color: [0.45, 1.0, 0.5], up: [2.5, 4.5], spread: 1.5, gravity: 9, drag: 0.4, add: true },
  // What bullets throw up (IMPACT in config/weapons.js names them and gives the colour).
  chips: { life: [0.35, 0.65], size: [0.032, 0.022], alpha: 1, color: [0.6, 0.6, 0.6], up: [0.4, 2.2], spread: 2.2, gravity: 13, drag: 0.4, add: false, hard: true },
  puff: { life: [0.45, 0.85], size: [0.16, 0.8], alpha: 0.4, color: [0.7, 0.7, 0.7], up: [0.1, 0.5], spread: 0.6, gravity: 0.2, drag: 3.2, add: false },
  splinters: { life: [0.4, 0.7], size: [0.034, 0.02], alpha: 1, color: [0.62, 0.44, 0.27], up: [0.6, 2.4], spread: 2, gravity: 11, drag: 0.7, add: false, hard: true },
  dirt: { life: [0.4, 0.75], size: [0.05, 0.035], alpha: 0.95, color: [0.36, 0.27, 0.18], up: [1.4, 3.4], spread: 1.3, gravity: 12, drag: 0.6, add: false, hard: true },
  gunsmoke: { life: [0.5, 0.95], size: [0.09, 0.62], alpha: 0.17, color: [0.82, 0.82, 0.84], up: [0.15, 0.45], spread: 0.25, gravity: -0.35, drag: 3, add: false },
  hit: { life: [0.25, 0.45], size: [0.16, 0.4], alpha: 0.85, color: [0.62, 0.06, 0.1], up: [0.4, 1.4], spread: 1.3, gravity: 6, drag: 1.5, add: false },
  explosion: { life: [0.5, 0.9], size: [2.2, 5.6], alpha: 0.95, color: [1, 1, 1], up: [1, 4], spread: 5, gravity: -1, drag: 2.5, add: true, flame: 6 },
};

const VERT = `
attribute float size;
attribute float alpha;
attribute vec3 tint;
uniform float uScale;
varying float vAlpha;
varying vec3 vTint;
varying float vFog;
varying vec2 vTurn;
uniform float uFogNear;
uniform float uFogFar;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * uScale / -mv.z, 1.0, 256.0);
  vAlpha = alpha;
  // (No two alike: each is turned by an angle of its own, taken from its slightly random colour.)
  float a = fract(tint.g * 917.3) * 6.2832;
  vTurn = vec2(cos(a), sin(a));
  vTint = tint;
  vFog = smoothstep(uFogNear, uFogFar, -mv.z);
}`;

const FRAG = `
uniform sampler2D uMap;
uniform float uLight;
uniform vec3 uFogColor;
uniform float uAdditive;
uniform float uTime;
varying float vAlpha;
varying vec3 vTint;
varying float vFog;
varying vec2 vTurn;
${FLAME_GLSL}
void main() {
  vec2 p = gl_PointCoord - 0.5;
  // (Alpha 4..5 a tongue of flame, 6..7 a ball of fire; the tint then holds its seed and its age.)
  if (vAlpha > 3.5) {
    float ball = step(5.5, vAlpha);
    vec4 f = ball > 0.5 ? fmBall(p * 2.0, vTint.r, uTime, vTint.b) : fmTongue(vec2(p.x * 2.2, 0.5 - p.y), vTint.r, uTime, vTint.b);
    f.a *= (vAlpha - 4.0 - 2.0 * ball) * (1.0 - vFog);
    if (f.a < 0.01) discard;
    gl_FragColor = vec4(f.rgb * f.a, f.a * (0.6 + 0.25 * ball));
    return;
  }
  p = vec2(p.x * vTurn.x - p.y * vTurn.y, p.x * vTurn.y + p.y * vTurn.x);
  // Soft like smoke, or (alpha above 2) a hard little bit with corners.
  float hard = step(1.5, vAlpha);
  float a = mix(texture2D(uMap, p + 0.5).a, 1.0 - smoothstep(0.3, 0.42, max(abs(p.x) * 1.35, abs(p.y) + abs(p.x) * 0.5)), hard) * (vAlpha - 2.0 * hard);
  if (a < 0.01) discard;
  // (Solid bits are as bright as what they broke off from.)
  vec3 col = vTint * mix(uLight * (1.0 - 0.6 * hard), 1.0, uAdditive);
  col = mix(col, uFogColor, vFog * (1.0 - uAdditive));
  a *= 1.0 - vFog * uAdditive;
  gl_FragColor = vec4(col * a, a * (1.0 - uAdditive));
}`;

class Pool {
  constructor(scene, cap, texture, additive) {
    this.cap = cap;
    this.n = 0;
    this.pos = new Float32Array(cap * 3);
    this.tint = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    // Simulation state.
    this.vel = new Float32Array(cap * 3);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.type = new Array(cap);
    this.s0 = new Float32Array(cap);
    this.s1 = new Float32Array(cap);
    this.a0 = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    this.attrs = {
      position: new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
      tint: new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage),
      size: new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage),
      alpha: new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage),
    };
    for (const k in this.attrs) g.setAttribute(k, this.attrs[k]);
    g.setDrawRange(0, 0);
    this.uniforms = {
      uMap: { value: texture },
      uScale: { value: 400 },
      uLight: { value: 1 },
      uFogColor: { value: new THREE.Color() },
      uFogNear: { value: 100 },
      uFogFar: { value: 300 },
      uAdditive: { value: additive ? 1 : 0 },
      uTime: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      // Light adds up, smoke covers, and flames do some of both: so many in one place do not all go white.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }

  spawn(T, x, y, z, vx, vy, vz, color = T.color) {
    let i = this.n;
    if (i >= this.cap) i = Math.floor(Math.random() * this.cap); // recycle a random one
    else this.n++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = T.life[0] + Math.random() * (T.life[1] - T.life[0]);
    this.type[i] = T;
    this.s0[i] = T.size[0] * (0.8 + Math.random() * 0.4);
    this.s1[i] = T.size[1] * (0.8 + Math.random() * 0.4);
    this.a0[i] = T.alpha;
    const v = 0.9 + Math.random() * 0.2;
    this.tint[i * 3] = color[0] * v;
    this.tint[i * 3 + 1] = color[1] * v;
    this.tint[i * 3 + 2] = color[2] * v;
    this.size[i] = this.s0[i];
    this.alpha[i] = (T.flame || (T.hard ? 2 : 0)) + this.a0[i];
    if (T.flame) this.tint.set([Math.random(), 1, 0], i * 3);
  }

  copy(from, to) {
    for (let k = 0; k < 3; k++) {
      this.pos[to * 3 + k] = this.pos[from * 3 + k];
      this.vel[to * 3 + k] = this.vel[from * 3 + k];
      this.tint[to * 3 + k] = this.tint[from * 3 + k];
    }
    this.age[to] = this.age[from];
    this.life[to] = this.life[from];
    this.type[to] = this.type[from];
    this.s0[to] = this.s0[from];
    this.s1[to] = this.s1[from];
    this.a0[to] = this.a0[from];
    this.size[to] = this.size[from];
    this.alpha[to] = this.alpha[from];
  }

  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.n--;
        if (i !== this.n) this.copy(this.n, i);
        continue;
      }
      const T = this.type[i];
      const k = this.age[i] / this.life[i];
      const drag = Math.max(0, 1 - T.drag * dt);
      const j = i * 3;
      this.vel[j] *= drag;
      this.vel[j + 2] *= drag;
      this.vel[j + 1] = this.vel[j + 1] * drag - T.gravity * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      if (T.gravity > 0 && this.pos[j + 1] < 0.05) {
        this.pos[j + 1] = 0.05;
        this.vel[j + 1] *= -0.3;
      }
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      if (T.flame) this.tint[j + 2] = k;
      this.alpha[i] = T.flame ? T.flame + this.a0[i] * Math.min(1, k / 0.12, (1 - k) / 0.35) : T.hard ? 2 + this.a0[i] * Math.min(1, (1 - k) * 3) : this.a0[i] * (k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9);
      i++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, this.n);
    if (this.n) for (const a in this.attrs) this.attrs[a].needsUpdate = true;
  }
}

/** Pooled particle effects (two draw calls total) plus continuous emitters. */
export class Particles {
  constructor(scene, textures, quality) {
    const cap = Math.round(700 * (quality.particles || 1));
    this.normal = new Pool(scene, cap, textures.smoke, false);
    this.additive = new Pool(scene, Math.round(cap * 0.5), textures.glow, true);
    this.emitters = [];
    this.scale = quality.particles || 1;
  }

  setQuality(q) {
    this.scale = q.particles || 1;
  }

  emit(type, x, y, z, vx = 0, vy = 0, vz = 0, color = undefined) {
    const T = TYPES[type];
    (T.add ? this.additive : this.normal).spawn(T, x, y, z, vx, vy, vz, color);
  }

  /**
   * n particles of a type with random spread. opts: vx, vy, vz a velocity they all share; spread;
   * jitter how far apart they start (m); color instead of their own; least how many there are at
   * least on low quality; far how far away it is (m): fewer and bigger ones beyond 25 m.
   */
  burst(type, x, y, z, n = 8, opts = {}) {
    const T = TYPES[type];
    if (!T) return;
    const thin = opts.far > 25 ? Math.max(0.4, 25 / opts.far) : 1;
    const count = Math.max(opts.least || 1, Math.round(n * this.scale * thin));
    const jit = opts.jitter ?? 0.3;
    const sp = (opts.spread ?? 1) * T.spread;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * sp;
      this.emit(type, x + (Math.random() - 0.5) * jit, y, z + (Math.random() - 0.5) * jit, Math.cos(a) * r + (opts.vx || 0), T.up[0] + Math.random() * (T.up[1] - T.up[0]) + (opts.vy || 0), Math.sin(a) * r + (opts.vz || 0), opts.color);
    }
  }

  /** Continuous source (hydrant spray, burning car). Returns a handle with stop(). */
  addEmitter(type, x, y, z, duration = 5, rate = 30, target = null) {
    const e = { type, x, y, z, t: duration, rate, acc: 0, target, stop() { this.t = 0; } };
    this.emitters.push(e);
    return e;
  }

  update(dt, camera, renderer, sky) {
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      e.t -= dt;
      if (e.t <= 0) {
        this.emitters.splice(i, 1);
        continue;
      }
      if (e.target) {
        e.x = e.target.x;
        e.z = e.target.z;
        e.y = (e.target.y || 0) + (e.yOff || 1);
      }
      e.acc += e.rate * this.scale * dt;
      while (e.acc >= 1) {
        e.acc -= 1;
        this.burst(e.type, e.x, e.y, e.z, 1 / this.scale, { spread: 0.6 });
      }
    }
    this.normal.update(dt);
    this.additive.update(dt);
    const h = renderer.domElement.height / renderer.getPixelRatio();
    const scale = (h * renderer.getPixelRatio() * 0.5) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const light = 0.35 + (1 - sky.night) * 0.75;
    for (const p of [this.normal, this.additive]) {
      const U = p.uniforms;
      U.uScale.value = scale;
      U.uLight.value = light;
      U.uTime.value = (U.uTime.value + dt) % 600;
      U.uFogColor.value.copy(sky.fogColor);
      U.uFogNear.value = sky.scene.fog.near;
      U.uFogFar.value = sky.scene.fog.far;
    }
  }

  clear() {
    this.normal.n = 0;
    this.additive.n = 0;
    this.emitters.length = 0;
  }
}
