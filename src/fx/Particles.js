import * as THREE from 'three';

// Particle presets. Sizes in metres, life in seconds.
const TYPES = {
  smoke: { life: [1.6, 2.6], size: [1.0, 4.2], alpha: 0.5, color: [0.32, 0.32, 0.34], up: [0.8, 1.8], spread: 0.6, gravity: -0.3, drag: 0.6, add: false },
  grill: { life: [1.1, 1.9], size: [0.3, 1.5], alpha: 0.2, color: [0.78, 0.78, 0.78], up: [0.7, 1.2], spread: 0.15, gravity: -0.2, drag: 0.5, add: false },
  tire: { life: [0.7, 1.3], size: [0.6, 3.0], alpha: 0.26, color: [0.92, 0.92, 0.94], up: [0.2, 0.7], spread: 0.6, gravity: -0.2, drag: 1.4, add: false },
  dust: { life: [0.6, 1.0], size: [0.5, 2.2], alpha: 0.4, color: [0.78, 0.68, 0.52], up: [0.3, 0.9], spread: 1.2, gravity: 0, drag: 2, add: false },
  debris: { life: [0.8, 1.4], size: [0.22, 0.18], alpha: 1, color: [0.22, 0.22, 0.24], up: [2, 5], spread: 3, gravity: 16, drag: 0.3, add: false },
  water: { life: [0.7, 1.1], size: [0.25, 0.7], alpha: 0.75, color: [0.82, 0.9, 1.0], up: [4, 7], spread: 0.8, gravity: 12, drag: 0.2, add: false },
  spray: { life: [0.5, 0.9], size: [0.5, 2.2], alpha: 0.32, color: [0.8, 0.84, 0.88], up: [0.3, 0.8], spread: 0.5, gravity: 1.5, drag: 2.2, add: false },
  splash: { life: [0.5, 0.8], size: [0.4, 1.2], alpha: 0.7, color: [0.9, 0.95, 1.0], up: [1.5, 3.5], spread: 2, gravity: 9, drag: 0.6, add: false },
  sparks: { life: [0.25, 0.5], size: [0.14, 0.05], alpha: 1, color: [1.0, 0.75, 0.3], up: [1, 4], spread: 6, gravity: 14, drag: 0.5, add: true },
  fire: { life: [0.4, 0.8], size: [1.3, 0.3], alpha: 0.9, color: [1.0, 0.45, 0.12], up: [1.5, 3], spread: 0.5, gravity: -1, drag: 0.8, add: true },
  glass: { life: [0.5, 0.9], size: [0.12, 0.08], alpha: 1, color: [0.75, 0.92, 1.0], up: [1.5, 3.5], spread: 3, gravity: 14, drag: 0.3, add: true },
  cash: { life: [0.7, 1.0], size: [0.3, 0.1], alpha: 1, color: [0.45, 1.0, 0.5], up: [2.5, 4.5], spread: 1.5, gravity: 9, drag: 0.4, add: true },
  flash: { life: [0.04, 0.07], size: [0.6, 0.25], alpha: 1, color: [1.0, 0.82, 0.42], up: [0, 0.2], spread: 0.25, gravity: 0, drag: 4, add: true },
  hit: { life: [0.25, 0.45], size: [0.16, 0.4], alpha: 0.85, color: [0.62, 0.06, 0.1], up: [0.4, 1.4], spread: 1.3, gravity: 6, drag: 1.5, add: false },
  shell: { life: [0.45, 0.7], size: [0.05, 0.04], alpha: 1, color: [0.95, 0.75, 0.3], up: [1.5, 2.6], spread: 1.4, gravity: 14, drag: 0.3, add: true },
  explosion: { life: [0.5, 0.9], size: [2.5, 6], alpha: 0.95, color: [1.0, 0.6, 0.2], up: [1, 4], spread: 5, gravity: -1, drag: 2.5, add: true },
};

const VERT = `
attribute float size;
attribute float alpha;
attribute vec3 tint;
uniform float uScale;
varying float vAlpha;
varying vec3 vTint;
varying float vFog;
uniform float uFogNear;
uniform float uFogFar;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * uScale / -mv.z, 1.0, 256.0);
  vAlpha = alpha;
  vTint = tint;
  vFog = smoothstep(uFogNear, uFogFar, -mv.z);
}`;

const FRAG = `
uniform sampler2D uMap;
uniform float uLight;
uniform vec3 uFogColor;
uniform float uAdditive;
varying float vAlpha;
varying vec3 vTint;
varying float vFog;
void main() {
  float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
  if (a < 0.01) discard;
  vec3 col = vTint * mix(uLight, 1.0, uAdditive);
  col = mix(col, uFogColor, vFog * (1.0 - uAdditive));
  gl_FragColor = vec4(col, a * (1.0 - vFog * uAdditive));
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
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }

  spawn(T, x, y, z, vx, vy, vz) {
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
    this.tint[i * 3] = T.color[0] * v;
    this.tint[i * 3 + 1] = T.color[1] * v;
    this.tint[i * 3 + 2] = T.color[2] * v;
    this.size[i] = this.s0[i];
    this.alpha[i] = this.a0[i];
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
      this.alpha[i] = this.a0[i] * (k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9);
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

  emit(type, x, y, z, vx = 0, vy = 0, vz = 0) {
    const T = TYPES[type];
    (T.add ? this.additive : this.normal).spawn(T, x, y, z, vx, vy, vz);
  }

  /** n particles of a type with random spread; opts.vx/vz add inherited velocity. */
  burst(type, x, y, z, n = 8, opts = {}) {
    const T = TYPES[type];
    if (!T) return;
    const count = Math.max(1, Math.round(n * this.scale));
    const sp = (opts.spread ?? 1) * T.spread;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * sp;
      this.emit(type, x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, Math.cos(a) * r + (opts.vx || 0), T.up[0] + Math.random() * (T.up[1] - T.up[0]), Math.sin(a) * r + (opts.vz || 0));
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
