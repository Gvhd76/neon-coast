import * as THREE from 'three';
import { groundHeightAt } from '../world/CityLayout.js';

// Weather: showers that come and go (more often at night), with falling rain streaks around the
// camera, splashes on the street, wet ground that darkens and turns glossy with puddles, and
// reflections of street lamps, neon and car lights stretched across the wet asphalt toward the
// viewer. Everything is drawn by a few shaders; the CPU only moves a handful of uniforms and the
// car lights each frame.

const RAIN_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uCam;
uniform float uBox;
uniform float uHeight;
uniform float uSpeed;
uniform float uLen;
uniform float uAmount;
uniform vec2 uWind;
attribute vec4 aSeed;
attribute vec2 aCorner;
varying float vA;
varying float vY;
void main() {
  vec3 p;
  p.x = uCam.x + (fract(aSeed.x - uCam.x / uBox) - 0.5) * uBox;
  p.z = uCam.z + (fract(aSeed.y - uCam.z / uBox) - 0.5) * uBox;
  float h = fract(aSeed.z - uTime * uSpeed / uHeight);
  p.y = uCam.y - uHeight * 0.4 + h * uHeight;
  vec3 vel = normalize(vec3(uWind.x, -uSpeed, uWind.y));
  p -= vel * aCorner.y * uLen * (0.7 + aSeed.w * 0.6);
  vec3 toCam = uCam - p;
  float d = length(toCam);
  vec3 side = normalize(cross(vel, toCam / max(d, 0.001)));
  p += side * aCorner.x * (0.006 + d * 0.0017);
  // Fewer drops in a lighter shower; drops right at the lens fade out.
  float on = step(aSeed.w, uAmount);
  vA = on * (0.45 + 0.55 * fract(aSeed.w * 7.13)) * smoothstep(0.8, 2.5, d) * (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, d));
  vY = aCorner.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const RAIN_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying float vA;
varying float vY;
void main() {
  float a = vA * uAlpha * (1.0 - vY * 0.7);
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;

const SPLASH_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uCam;
uniform float uBox;
uniform float uGround;
uniform float uAmount;
attribute vec4 aSeed;
attribute vec2 aCorner;
varying vec2 vUv;
varying float vPh;
varying float vA;
void main() {
  float cyc = uTime * (1.6 + aSeed.w) + aSeed.z * 7.0;
  float ph = fract(cyc);
  float n = floor(cyc);
  // A new spot every cycle.
  vec2 jit = fract(vec2(sin(n * 12.9898 + aSeed.x * 78.2), sin(n * 39.34 + aSeed.y * 11.7)) * 43758.5453) - 0.5;
  vec3 p;
  p.x = uCam.x + (fract(aSeed.x + jit.x * 0.13 - uCam.x / uBox) - 0.5) * uBox;
  p.z = uCam.z + (fract(aSeed.y + jit.y * 0.13 - uCam.z / uBox) - 0.5) * uBox;
  p.y = uGround + 0.018;
  float r = 0.03 + ph * 0.1;
  p.xz += aCorner * r;
  vUv = aCorner;
  vPh = ph;
  vA = step(aSeed.w, uAmount);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const SPLASH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
varying vec2 vUv;
varying float vPh;
varying float vA;
void main() {
  float r = length(vUv);
  float ring = smoothstep(0.5, 0.8, r) * (1.0 - smoothstep(0.8, 1.0, r));
  float dot0 = (1.0 - smoothstep(0.0, 0.35, r)) * (1.0 - smoothstep(0.0, 0.25, vPh));
  float a = (ring * (1.0 - vPh) + dot0) * uAlpha * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}`;

// Light reflections on wet asphalt: each light makes a streak on the ground where its mirror
// image would be seen, stretched toward the camera.
const STREAK_VERT = /* glsl */ `
uniform vec3 uCam;
attribute vec4 aLight;
attribute vec3 aColor;
attribute float aGround;
varying vec3 vCol;
varying vec2 vUv;
varying vec2 vW;
varying float vDist;
void main() {
  vec3 L = aLight.xyz;
  float h = max(L.y - aGround, 0.25);
  float ch = max(uCam.y - aGround, 0.4);
  vec2 d2 = L.xz - uCam.xz;
  float t = ch / (ch + h);
  vec2 R = uCam.xz + d2 * t;
  vec2 toCam = uCam.xz - R;
  float dc = length(toCam);
  vec2 dir = toCam / max(dc, 0.001);
  vec2 side = vec2(-dir.y, dir.x);
  float far = 0.25 + h * 0.12;
  float near = min(dc * 0.8, 1.6 + h * 0.75 + dc * 0.3);
  float w = (0.24 + aLight.w * 0.16) * (1.0 + dc * 0.02);
  vec2 p = R + side * position.x * w + dir * mix(-far, near, position.y);
  vCol = aColor;
  vUv = vec2(position.x, position.y);
  vW = p;
  vDist = dc;
  gl_Position = projectionMatrix * viewMatrix * vec4(p.x, aGround + 0.014, p.y, 1.0);
}`;

const STREAK_FRAG = /* glsl */ `
uniform float uTime;
varying vec3 vCol;
varying vec2 vUv;
varying vec2 vW;
varying float vDist;
float hash(vec2 p) { return fract(sin(dot(mod(p, 289.0), vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  // Broken up by the grain of the asphalt and small moving ripples, and wandering a little from
  // side to side, as light on a rough wet street is.
  float n = noise(vW * vec2(3.1, 3.1) + vec2(0.0, uTime * 0.35));
  float fine = noise(vW * 13.0 - uTime * 0.6);
  float x = abs(vUv.x + (n - 0.5) * 0.5);
  float across = exp(-x * x * 5.5) * smoothstep(1.0, 0.7, abs(vUv.x));
  float along = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.6);
  float rip = mix(0.45 + 0.8 * n * (0.55 + 0.9 * fine), 0.8, smoothstep(12.0, 40.0, vDist));
  vec3 c = vCol * across * along * rip;
  if (max(c.r, max(c.g, c.b)) < 0.002) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

function quadMesh(count, seedFn, cornerRows, material) {
  const corners = cornerRows; // [x, y] per vertex of one quad (two triangles)
  const n = count * corners.length;
  const seed = new Float32Array(n * 4);
  const corner = new Float32Array(n * 2);
  const pos = new Float32Array(n * 3);
  const s = [0, 0, 0, 0];
  for (let i = 0; i < count; i++) {
    seedFn(i, s);
    for (let k = 0; k < corners.length; k++) {
      const j = i * corners.length + k;
      seed.set(s, j * 4);
      corner.set(corners[k], j * 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  const m = new THREE.Mesh(g, material);
  m.frustumCulled = false;
  return m;
}

function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_STREAKS = 320;
const STREAK_RANGE = 75;

export class Weather {
  constructor(scene, mats) {
    this.scene = scene;
    this.mats = mats;
    this.rain = 0; // current shower strength 0..1
    this.target = 0;
    this.wet = 0; // ground wetness 0..1 (wets quickly, dries slowly)
    this.timer = 30;
    this.forced = null;
    this.time = 0;
    this.rng = rand(1234);
    // Lightning in heavy showers: flash 0..1 this frame; onThunder(delay, loudness) for the audio.
    this.flash = 0;
    this.boltT = 6;
    this.pulses = [];
    this.onThunder = null;
    this.quality = null;
    this.roof = false; // the camera is indoors: no drops round it
    this.rainMesh = null;
    this.splashMesh = null;
    this.streaks = null;
    this.staticLights = [];
    this.rainU = {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uBox: { value: 36 },
      uHeight: { value: 22 },
      uSpeed: { value: 15 },
      uLen: { value: 0.9 },
      uAmount: { value: 0 },
      uWind: { value: new THREE.Vector2(1.6, 0.8) },
      uColor: { value: new THREE.Color(0.7, 0.76, 0.84) },
      uAlpha: { value: 0.3 },
    };
    this.splashU = {
      uTime: this.rainU.uTime,
      uCam: this.rainU.uCam,
      uBox: { value: 26 },
      uGround: { value: 0 },
      uAmount: { value: 0 },
      uColor: { value: new THREE.Color(0.8, 0.85, 0.9) },
      uAlpha: { value: 0.35 },
    };
    this.streakU = { uCam: this.rainU.uCam, uTime: this.rainU.uTime };
    this.lampGain = 0;
    this.carGain = 0;
  }

  setQuality(q) {
    this.quality = q;
    const want = q.rainDrops || 0;
    if (this.rainMesh && this.rainMesh.userData.count !== want) {
      this.scene.remove(this.rainMesh);
      this.rainMesh.geometry.dispose();
      this.rainMesh = null;
    }
    if (!this.rainMesh && want > 0) this.rainMesh = this.makeRain(want);
    const splashes = q.wet ? Math.round(want * 0.16) : 0;
    if (this.splashMesh && this.splashMesh.userData.count !== splashes) {
      this.scene.remove(this.splashMesh);
      this.splashMesh.geometry.dispose();
      this.splashMesh = null;
    }
    if (!this.splashMesh && splashes > 0) this.splashMesh = this.makeSplashes(splashes);
    if (q.wet && !this.streaks) this.streaks = this.streakMesh(MAX_STREAKS, this.streakU);
    if (this.streaks) this.streaks.visible = false;
  }

  makeRain(count) {
    const r = rand(99);
    const mat = new THREE.ShaderMaterial({ vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, uniforms: this.rainU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const C = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]];
    const m = quadMesh(count, (i, s) => ((s[0] = r()), (s[1] = r()), (s[2] = r()), (s[3] = r())), C, mat);
    m.renderOrder = 5;
    m.userData.count = count;
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  makeSplashes(count) {
    const r = rand(77);
    const mat = new THREE.ShaderMaterial({ vertexShader: SPLASH_VERT, fragmentShader: SPLASH_FRAG, uniforms: this.splashU, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const C = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    const m = quadMesh(count, (i, s) => ((s[0] = r()), (s[1] = r()), (s[2] = r()), (s[3] = r())), C, mat);
    m.userData.count = count;
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  streakMesh(max, uniforms) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    const dyn = (n, k) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aLight', dyn(max, 4));
    g.setAttribute('aColor', dyn(max, 3));
    g.setAttribute('aGround', dyn(max, 1));
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({ vertexShader: STREAK_VERT, fragmentShader: STREAK_FRAG, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.renderOrder = 2;
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  /** Static lights (street lamps, signs, neon near the street): [x, y, z, size, r, g, b]. */
  setStaticLights(list) {
    this.staticLights = list;
  }

  /**
   * Fills the reflection streaks for this frame: car lights first (they move and matter most),
   * then the static lights in range. Each streak sits on the ground under its reflection.
   */
  updateStreaks(cam, carLights) {
    const m = this.streaks;
    if (!m) return;
    const on = this.lampGain > 0.003 || (this.carGain > 0.003 && carLights.length);
    m.visible = !!on;
    if (!on) return;
    const g = m.geometry;
    const A = g.getAttribute('aLight');
    const C = g.getAttribute('aColor');
    const G = g.getAttribute('aGround');
    let n = 0;
    const add = (l, gain) => {
      const dx = l[0] - cam.x;
      const dz = l[2] - cam.z;
      const d = Math.hypot(dx, dz);
      if (d > STREAK_RANGE) return;
      const k = gain * (1 - Math.max(0, (d - STREAK_RANGE * 0.55) / (STREAK_RANGE * 0.45)));
      if (k <= 0.002) return;
      // Ground under the reflection (refined from the ground under the light).
      let gy = groundHeightAt(l[0], l[2]);
      for (let it = 0; it < 2; it++) {
        const h = Math.max(l[1] - gy, 0.25);
        const ch = Math.max(cam.y - gy, 0.4);
        const t = ch / (ch + h);
        gy = groundHeightAt(cam.x + dx * t, cam.z + dz * t);
      }
      if (gy < -0.5) return; // over water
      A.setXYZW(n, l[0], l[1], l[2], l[3]);
      C.setXYZ(n, l[4] * k, l[5] * k, l[6] * k);
      G.setX(n, gy);
      n++;
    };
    if (this.carGain > 0.003) for (const l of carLights) if (n < MAX_STREAKS) add(l, this.carGain);
    if (this.lampGain > 0.003) {
      // Only the lamps and neon around the camera, picked again when it has moved a few metres.
      const N = this.nearLights || (this.nearLights = { list: [], x: 1e9, z: 0, of: null });
      if (N.of !== this.staticLights || Math.abs(N.x - cam.x) + Math.abs(N.z - cam.z) > 8) {
        N.of = this.staticLights;
        N.x = cam.x;
        N.z = cam.z;
        const r2 = (STREAK_RANGE + 9) ** 2;
        N.list = this.staticLights.filter((l) => (l[0] - cam.x) ** 2 + (l[2] - cam.z) ** 2 < r2);
        // When there are more than fit, the closest win.
        if (N.list.length > MAX_STREAKS - 60) N.list.sort((a, b) => (a[0] - cam.x) ** 2 + (a[2] - cam.z) ** 2 - (b[0] - cam.x) ** 2 - (b[2] - cam.z) ** 2);
      }
      for (const l of N.list) if (n < MAX_STREAKS) add(l, this.lampGain);
    }
    g.instanceCount = n;
    A.needsUpdate = C.needsUpdate = G.needsUpdate = true;
    if (!n) m.visible = false;
  }

  /** Forces a shower (1), clear skies (0) or returns to the natural cycle (null). */
  force(k) {
    this.forced = k;
    if (k !== null) this.target = k;
  }

  /** Starts in a given state at once (no fade). A dry start waits a few minutes for any rain. */
  setNow(k) {
    this.rain = this.target = k;
    this.wet = k > 0 ? 1 : 0;
    this.timer = k > 0 ? 70 + this.rng() * 60 : 180 + this.rng() * 240;
  }

  /** Settings: 'auto' (showers now and then), 'clear' or 'rain'. */
  setMode(mode) {
    this.force(mode === 'clear' ? 0 : mode === 'rain' ? 1 : null);
    if (mode === 'auto' && this.rain < 0.01) this.timer = Math.max(this.timer, 120);
  }

  update(dt, night, camera) {
    this.time += dt;
    // Natural cycle: mostly dry, with an occasional shower of a minute or two (a little likelier
    // at night). After a shower the sky stays clear for several minutes.
    if (this.forced === null) {
      this.timer -= dt;
      if (this.timer <= 0) {
        const wasRaining = this.target > 0;
        const p = wasRaining ? 0 : 0.3 + night * 0.15;
        this.target = this.rng() < p ? 0.45 + this.rng() * 0.55 : 0;
        this.timer = this.target > 0 ? 60 + this.rng() * 90 : 200 + this.rng() * 260;
      }
    } else this.target = this.forced;
    const rate = this.target > this.rain ? 0.08 : 0.06;
    this.rain += Math.sign(this.target - this.rain) * Math.min(Math.abs(this.target - this.rain), rate * dt);
    // The ground soaks quickly and dries slowly.
    this.updateLightning(dt);
    const wetTarget = Math.min(1, this.rain * 1.6);
    this.wet += (wetTarget - this.wet) * Math.min(1, dt * (wetTarget > this.wet ? 0.25 : 0.02));

    const cam = camera.position;
    const U = this.rainU;
    U.uTime.value = this.time;
    U.uCam.value.copy(cam);
    U.uAmount.value = this.rain;
    // Rain catches the light: brighter at night under the lamps' glow, pale grey by day.
    U.uColor.value.setRGB(0.62 + night * 0.08, 0.68 + night * 0.06, 0.78 + night * 0.06);
    U.uAlpha.value = 0.17 + night * 0.09;
    if (this.rainMesh) this.rainMesh.visible = this.rain > 0.01 && !this.roof;
    this.splashU.uAmount.value = this.rain;
    if (this.rain > 0.01) this.splashU.uGround.value = Math.max(0, groundHeightAt(cam.x, cam.z));
    this.splashU.uAlpha.value = 0.14 + night * 0.08;
    if (this.splashMesh) this.splashMesh.visible = this.rain > 0.01 && !this.roof;
    const k = this.wet * (this.quality?.wet ? 1 : 0);
    this.lampGain = k * Math.max(0, night - 0.15) * 1.15;
    this.carGain = k * (0.35 + night * 0.85);
    // Ground materials.
    const W = this.mats.wet;
    if (W) {
      W.uWet.value = k;
      W.uRain.value = this.rain;
      W.uTime.value = this.time;
    }
  }

  /**
   * Heavy rain brings the odd lightning strike: two or three quick pulses of cold light over the
   * city, then thunder that arrives later the further away the strike was.
   */
  updateLightning(dt) {
    if (this.rain > 0.72) {
      this.boltT -= dt;
      if (this.boltT <= 0) {
        this.boltT = 9 + this.rng() * 22;
        this.strike();
      }
    } else this.boltT = Math.max(this.boltT, 4 + this.rng() * 6);
    let f = 0;
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.t -= dt;
      if (p.t > 0) continue;
      const age = -p.t;
      if (age > 0.6) {
        this.pulses.splice(i, 1);
        continue;
      }
      f = Math.max(f, p.k * Math.exp(-age * 11));
    }
    this.flash = f;
  }

  strike(power = 0.6 + this.rng() * 0.4) {
    const n = 2 + Math.floor(this.rng() * 2);
    let t = 0;
    for (let i = 0; i < n; i++) {
      this.pulses.push({ t, k: power * (i === 0 ? 0.7 : 0.45 + this.rng() * 0.55) });
      t += 0.07 + this.rng() * 0.16;
    }
    // Distance 0.4..4 km: sound takes about 3 s per km and fades with distance.
    const km = 0.4 + this.rng() * 3.6;
    this.onThunder?.(km * 2.9, Math.max(0.25, 1.15 - km * 0.22) * power, km < 1);
  }
}
