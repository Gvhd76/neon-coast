import * as THREE from 'three';
import { lerp, smoothstep } from '../core/math.js';
import { LOOK } from '../config/tuning.js';
import { setSunHaze } from '../fx/LightField.js';
import { setBakedLight } from './BakedLight.js';

// Lighting keyframes over a 24h day. Sun rises over the hills (east) and sets over the ocean (west).
const KEYS = [
  // Nights are moonlit and readable: a bright blue moon light and a strong ambient fill.
  { t: 0, top: '#0a1430', hor: '#28305f', gnd: '#10142a', sun: '#a8bcf4', sunI: 0.95, hs: '#6c84bc', hg: '#4a3c3a', hI: 1.05, fog: '#252c55', night: 1 },
  { t: 5.3, top: '#0e1a3c', hor: '#2c3661', gnd: '#141830', sun: '#b0c0f0', sunI: 0.9, hs: '#6e86ba', hg: '#4a3c3a', hI: 1.0, fog: '#273058', night: 1 },
  { t: 6.4, top: '#3a5a9e', hor: '#f4a07c', gnd: '#5a4a4a', sun: '#ffb07a', sunI: 1.3, hs: '#a7b8e0', hg: '#6b5040', hI: 0.8, fog: '#d9a08c', night: 0.45 },
  { t: 8, top: '#3f86de', hor: '#a9d3ef', gnd: '#7a8a8a', sun: '#fff0d8', sunI: 2.6, hs: '#b9d6f2', hg: '#7a6a55', hI: 1.05, fog: '#a8cde8', night: 0 },
  { t: 12, top: '#1f6ade', hor: '#8fc6f2', gnd: '#7a8a8a', sun: '#fff6e6', sunI: 3.0, hs: '#bfdcf7', hg: '#7d6e58', hI: 1.15, fog: '#9cc8ec', night: 0 },
  { t: 16.3, top: '#3579d2', hor: '#cfe1ea', gnd: '#7a8080', sun: '#fff1d2', sunI: 2.7, hs: '#bcd5ea', hg: '#806a52', hI: 1.05, fog: '#c4dae6', night: 0 },
  { t: 18.2, top: '#4a62ad', hor: '#ffa25e', gnd: '#6a5048', sun: '#ff9a4c', sunI: 3.1, hs: '#9fa6d4', hg: '#6a4a3a', hI: 1.2, fog: '#eaa077', night: 0.1 },
  { t: 19.1, top: '#2b2c6e', hor: '#ff5c6c', gnd: '#3a2840', sun: '#ff6a4a', sunI: 1.4, hs: '#8a88c8', hg: '#5a4454', hI: 1.9, fog: '#a15a78', night: 0.55 },
  { t: 20.1, top: '#141a4a', hor: '#403c7a', gnd: '#1a1830', sun: '#9aaaf2', sunI: 0.8, hs: '#6a6aac', hg: '#36304a', hI: 0.95, fog: '#2e305f', night: 0.95 },
  { t: 21.5, top: '#0a1430', hor: '#28305f', gnd: '#10142a', sun: '#a8bcf4', sunI: 0.95, hs: '#6c84bc', hg: '#4a3c3a', hI: 1.05, fog: '#252c55', night: 1 },
];
const COLOR_KEYS = ['top', 'hor', 'gnd', 'sun', 'hs', 'hg', 'fog'];
const _grey = new THREE.Color();
const _grey2 = new THREE.Color();
const _at = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
for (const k of KEYS) for (const c of COLOR_KEYS) k[c] = new THREE.Color(k[c]);

function sampleKeys(hours) {
  const h = ((hours % 24) + 24) % 24;
  let a = KEYS[KEYS.length - 1];
  let b = KEYS[0];
  let ta = a.t - 24;
  let tb = b.t;
  for (let i = 0; i < KEYS.length; i++) {
    const k0 = KEYS[i];
    const k1 = KEYS[(i + 1) % KEYS.length];
    const t1 = i + 1 < KEYS.length ? k1.t : k1.t + 24;
    if (h >= k0.t && h < t1) {
      a = k0;
      b = k1;
      ta = k0.t;
      tb = t1;
      break;
    }
  }
  if (h < KEYS[0].t) {
    a = KEYS[KEYS.length - 1];
    b = KEYS[0];
    ta = a.t - 24;
    tb = b.t;
  }
  const f = smoothstep(0, 1, (h - ta) / (tb - ta));
  return { a, b, f };
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uMoonDir;
uniform float uNight;
uniform float uTime;
uniform float uCloud;
uniform float uCover;
uniform sampler2D uClouds;
varying vec3 vDir;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.5));
  col = mix(col, uGround, smoothstep(0.0, -0.2, h));
  float sd = max(dot(d, uSunDir), 0.0);
  float day = 1.0 - uNight * 0.85;
  col += uSunColor * (pow(sd, 6.0) * 0.28 + pow(sd, 48.0) * 0.5) * day;
  col += uSunColor * smoothstep(0.99935, 0.99965, sd) * 5.0 * step(-0.02, uSunDir.y) * (1.0 - uCloud);
  col += uSunColor * 0.35 * pow(1.0 - abs(h), 8.0) * pow(sd, 1.5) * day;
  float md = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.92, 0.95, 1.0) * smoothstep(0.9991, 0.9994, md) * uNight * 2.0 * (1.0 - uCloud * 0.9);
  col += vec3(0.25, 0.3, 0.5) * pow(md, 24.0) * uNight * 0.35;
  if (uNight > 0.01 && h > 0.0) {
    vec3 cell = floor(d * 260.0);
    float s = hash(cell);
    float star = step(0.9982, s) * uNight * smoothstep(0.02, 0.35, h) * (1.0 - uCloud);
    star *= 0.55 + 0.45 * sin(uTime * 2.5 + s * 90.0);
    col += vec3(star);
  }
  // Clouds: two layers of one noise texture on a dome that drifts by, lit from the side of the sun.
  if (h > 0.015) {
    vec2 q = d.xz / (h + 0.22);
    vec2 drift = vec2(uTime * 0.0011, uTime * 0.0004);
    vec2 toSun = uSunDir.xz * 0.02;
    float detail = texture2D(uClouds, q * 0.31 - drift * 1.7).g;
    float n0 = texture2D(uClouds, q * 0.085 + drift).r * 0.72 + detail * 0.28;
    float n1 = texture2D(uClouds, q * 0.085 + drift + toSun).r * 0.72 + detail * 0.28;
    float edge = mix(0.72, 0.36, max(uCover, uCloud));
    float dens = smoothstep(edge, edge + 0.16, n0) * smoothstep(0.015, 0.16, h);
    float thick = smoothstep(edge, edge + 0.42, n1);
    vec3 bright = mix(vec3(1.0), uSunColor, 0.45) * 1.08 + uSunColor * pow(sd, 8.0) * 0.5;
    vec3 shade = mix(uTop, uHorizon, 0.65) * 0.8 + 0.12;
    vec3 cl = mix(bright, shade, thick * 0.8);
    cl = mix(cl, mix(uTop, uHorizon, 0.75) * mix(1.5, 1.05, thick) + vec3(0.012), uNight);
    cl = mix(cl, mix(uTop, uHorizon, 0.5) * (1.12 - thick * 0.3), uCloud * 0.85);
    // Those far off fade into the haze.
    cl = mix(uHorizon, cl, smoothstep(0.0, 0.3, h));
    col = mix(col, cl, dens * mix(0.92, 0.7, uNight));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.hours = 17.6;
    this.uniforms = {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
      uNight: { value: 0 },
      uTime: { value: 0 },
      uCloud: { value: 0 },
      uCover: { value: LOOK.clouds },
      uClouds: { value: cloudTexture() },
    };
    // Rain clouds (0..1), set by the weather: greyer, darker sky, hidden stars, closer fog.
    this.overcast = 0;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), this.material);
    // Drawn after everything solid: the GPU then only paints the sky where it can be seen.
    this.dome.renderOrder = 20;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfdcf7, 0x7d6e58, 1.1);
    scene.add(this.hemi);
    scene.fog = new THREE.Fog(0xaaccee, 80, 300);
    this.fogColor = scene.fog.color;

    this.sunDir = new THREE.Vector3();
    this.lightDir = new THREE.Vector3();
    this.night = 0;
    this.envTimer = 0;
    this.envHours = -99;
    this.envTarget = null;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(this.dome.geometry, this.material);
    this.envScene.add(envDome);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3c40 }));
    ground.position.y = -8;
    this.envGround = ground;
    this.envScene.add(ground);
    // By day the houses stand dark against the sky all around: without them paint and glass would
    // mirror an empty desert.
    const houses = skylineTexture();
    if (houses) {
      this.envHouses = new THREE.Mesh(
        new THREE.CylinderGeometry(310, 310, 120, 32, 1, true),
        new THREE.MeshBasicMaterial({ map: houses, side: THREE.BackSide, transparent: true, depthWrite: false }),
      );
      this.envHouses.position.y = 44;
      this.envHouses.renderOrder = 21; // (after the sky)
      this.envScene.add(this.envHouses);
    }
    // At night the city's lights ring the horizon, so paint, glass and wet streets reflect them.
    const cityTex = cityGlowTexture();
    if (cityTex) {
      const city = new THREE.Mesh(
        new THREE.CylinderGeometry(300, 300, 110, 32, 1, true),
        new THREE.MeshBasicMaterial({ map: cityTex, side: THREE.BackSide, color: 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      city.position.y = 30;
      city.renderOrder = 22;
      this.envCity = city;
      this.envScene.add(city);
    }
    this.onEnvChange = null;
  }

  setQuality(q) {
    this.quality = q;
    this.sun.castShadow = q.shadows;
    if (q.shadows) {
      if (this.sun.shadow.mapSize.x !== q.shadowMapSize) {
        this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
        this.sun.shadow.map?.dispose();
        this.sun.shadow.map = null;
      }
      const cam = this.sun.shadow.camera;
      const r = q.shadowRange;
      cam.left = -r;
      cam.right = r;
      cam.top = r;
      cam.bottom = -r;
      cam.near = 1;
      cam.far = 400;
      cam.updateProjectionMatrix();
      this.softness = Math.min(q.shadowTaps > 8 ? 5 : 3, Math.max(1, LOOK.shadowSoft / ((r * 2) / q.shadowMapSize)));
    }
    this.fogNear = q.drawDistance * LOOK.hazeFrom;
    this.fogFar = q.drawDistance;
    this.scene.fog.near = this.fogNear;
    this.scene.fog.far = this.fogFar;
    this.envHours = -99;
  }

  /** view: the camera, if the shadows should lie ahead of it. */
  update(dt, hours, focus, time, view = null) {
    this.hours = hours;
    const { a, b, f } = sampleKeys(hours);
    const U = this.uniforms;
    U.uTop.value.copy(a.top).lerp(b.top, f);
    U.uHorizon.value.copy(a.hor).lerp(b.hor, f);
    U.uGround.value.copy(a.gnd).lerp(b.gnd, f);
    U.uSunColor.value.copy(a.sun).lerp(b.sun, f);
    U.uTime.value = time;
    this.night = lerp(a.night, b.night, f);
    U.uNight.value = this.night;

    const theta = ((hours - 6.5) / 12.5) * Math.PI;
    this.sunDir.set(Math.cos(theta), Math.sin(theta) * 0.9, 0.32).normalize();
    U.uSunDir.value.copy(this.sunDir);
    U.uMoonDir.value.set(-this.sunDir.x, -this.sunDir.y, 0.32).normalize();

    // Light direction: low sun/moon clamped to a minimum elevation so shadows stay sane.
    const src = this.sunDir.y > -0.12 ? this.sunDir : U.uMoonDir.value;
    this.lightDir.copy(src);
    this.lightDir.y = Math.max(this.lightDir.y, src === this.sunDir ? LOOK.sunLow : 0.22);
    this.lightDir.normalize();
    // The lower the sun, the softer the shadows: its light then comes through much more air.
    if (this.softness) this.sun.shadow.radius = this.softness * lerp(LOOK.shadowLow, 1, smoothstep(0.12, 0.5, this.lightDir.y));
    this.sun.color.copy(a.sun).lerp(b.sun, f);
    this.sun.intensity = lerp(a.sunI, b.sunI, f) * lerp(LOOK.sunlight, 1, this.night);
    this.sun.shadow.intensity = lerp(1, LOOK.moonShadow, this.night);
    this.hemi.color.copy(a.hs).lerp(b.hs, f);
    this.hemi.groundColor.copy(a.hg).lerp(b.hg, f);
    this.hemi.intensity = lerp(a.hI, b.hI, f) * lerp(LOOK.fill, LOOK.fillNight, this.night) * (this.quality?.post ? 1 : LOOK.fillPlain);
    this.fogColor.copy(a.fog).lerp(b.fog, f);
    // (The eye gets the brighter streets; the sky keeps its colour.)
    const deep = lerp(LOOK.sky, 1, this.night);
    U.uTop.value.multiplyScalar(deep * lerp(0.92, 1, this.night));
    U.uHorizon.value.multiplyScalar(deep);
    this.fogColor.multiplyScalar(deep);
    this.hemi.groundColor.multiplyScalar(lerp(1.35, 1.1, this.night));
    const oc = this.overcast;
    U.uCloud.value = oc;
    if (oc > 0.001) {
      const n = this.night;
      // Rain clouds: grey by day; at night they glow violet with the city's neon.
      _grey.setRGB(0.42 - n * 0.36, 0.46 - n * 0.41, 0.52 - n * 0.39);
      U.uTop.value.lerp(_grey, oc * 0.75);
      _grey2.setRGB(0.6 - n * 0.4, 0.64 - n * 0.52, 0.7 - n * 0.41);
      U.uHorizon.value.lerp(_grey2, oc * 0.6);
      this.fogColor.lerp(_grey2, oc * 0.55);
      this.sun.intensity *= 1 - 0.6 * oc;
      this.hemi.intensity *= 1 - 0.12 * oc;
    }
    // Lightning: the clouds light up, and a cold flash fills the streets.
    const fl = this.flash || 0;
    if (fl > 0.002) {
      _grey.setRGB(0.72, 0.76, 0.92);
      U.uTop.value.lerp(_grey, fl * 0.75);
      U.uHorizon.value.lerp(_grey, fl * 0.6);
      this.fogColor.lerp(_grey, fl * 0.35);
      this.hemi.intensity += fl * 2.6;
      this.hemi.color.lerp(_grey.setRGB(0.78, 0.84, 1), fl);
    }
    if (this.fogFar) {
      // (`wild`: mist between the trees of the forest at night.)
      const mist = (this.wild || 0) * this.night;
      this.scene.fog.near = this.fogNear * (1 - 0.5 * oc) * (1 - mist);
      this.scene.fog.far = this.fogFar * (1 - 0.3 * oc) * (1 - mist);
    }

    setSunHaze(this.sunDir, U.uSunColor.value, (1 - this.night * 0.85) * (1 - oc * 0.8) * smoothstep(-0.25, -0.02, this.sunDir.y));

    setBakedLight(this.sun.color, this.sun.intensity, this.lightDir, this.night);

    // The shadows' area lies around the player, a little ahead of where the camera looks. It moves in
    // whole texels as the sun sees them, so the edges of the shadows do not crawl.
    const q = this.quality;
    const range = q ? q.shadowRange : 40;
    const texel = (range * 2) / (q ? q.shadowMapSize : 1024);
    const L = this.lightDir;
    _at.set(focus.x, 0, focus.z);
    if (view) _at.addScaledVector(view.getWorldDirection(_right).setY(0).normalize(), range * LOOK.shadowAhead);
    _right.set(L.z, 0, -L.x).normalize();
    _up.crossVectors(L, _right);
    const a0 = _at.dot(_right);
    const b0 = _at.dot(_up);
    _at.addScaledVector(_right, Math.round(a0 / texel) * texel - a0).addScaledVector(_up, Math.round(b0 / texel) * texel - b0);
    this.sun.target.position.copy(_at);
    this.sun.position.copy(_at).addScaledVector(L, 150);
    this.sun.target.updateMatrixWorld();

    this.dome.position.copy(focus);
    // Re-render the reflection environment when the light has changed noticeably.
    this.envTimer -= dt;
    if (q && q.reflections && (Math.abs(hours - this.envHours) > 0.35 || this.envHours < 0) && this.envTimer <= 0) {
      this.updateEnv();
    }
  }

  updateEnv() {
    this.envTimer = 1.5;
    this.envHours = this.hours;
    this.envGround.material.color.copy(this.uniforms.uGround.value).multiplyScalar(0.6);
    if (this.envHouses) {
      // Walls lit by the sky and, in part, by the sun.
      const U = this.uniforms;
      const c = this.envHouses.material.color.copy(U.uHorizon.value).multiplyScalar(0.42);
      _grey.copy(U.uSunColor.value).multiplyScalar(0.2 * (1 - this.night) * (1 - this.overcast * 0.7));
      c.add(_grey);
    }
    if (this.envCity) {
      this.envCity.material.color.setScalar(this.night * 1.35 * (1 + this.overcast * 0.35));
      this.envCity.visible = this.night > 0.04;
    }
    const rt = this.pmrem.fromScene(this.envScene, 0, 1, 1000);
    const old = this.envTarget;
    this.envTarget = rt;
    this.onEnvChange?.(rt.texture);
    old?.dispose();
  }

  get envMap() {
    return this.envTarget ? this.envTarget.texture : null;
  }

  /** Exposure tweak so nights are readable on phones. */
  exposure() {
    return LOOK.exposure + this.night * LOOK.nightExposure;
  }
}

/** Tiling cloud noise: r = the big shapes, g = the frayed edges. */
function cloudTexture() {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  let seed = 77;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const layers = [4, 8, 16, 32, 64].map((n) => ({ n, v: Float32Array.from({ length: n * n }, rnd) }));
  const at = ({ n, v }, x, y) => {
    const X = (x / N) * n;
    const Y = (y / N) * n;
    const i = Math.floor(X);
    const j = Math.floor(Y);
    const f = smoothstep(0, 1, X - i);
    const g = smoothstep(0, 1, Y - j);
    const p = (a, b) => v[(a % n) + (b % n) * n];
    return lerp(lerp(p(i, j), p(i + 1, j), f), lerp(p(i, j + 1), p(i + 1, j + 1), f), g);
  };
  const [a, b, c, d, e] = layers;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (x + y * N) * 4;
      const big = at(a, x, y) * 0.42 + at(b, x, y) * 0.3 + at(c, x, y) * 0.17 + at(d, x, y) * 0.11;
      const fine = at(b, x, y) * 0.3 + at(c, x, y) * 0.3 + at(d, x, y) * 0.24 + at(e, x, y) * 0.16;
      data[k] = 255 * Math.min(1, Math.max(0, (big - 0.5) * 1.7 + 0.5));
      data[k + 1] = 255 * Math.min(1, Math.max(0, (fine - 0.5) * 1.7 + 0.5));
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Horizon band of houses for the reflections by day: grey shapes with rows of windows. */
function skylineTexture() {
  if (typeof document === 'undefined') return null;
  const W = 1024;
  const H = 128;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [least, most, tone, a] of [[0.3, 0.95, 205, 0.55], [0.18, 0.55, 150, 1]]) {
    let x = -10;
    while (x < W) {
      const bw = 16 + rnd() * 44;
      const bh = H * (least + rnd() ** 2 * (most - least));
      const v = Math.round(tone * (0.72 + rnd() * 0.5));
      g.fillStyle = `rgba(${v},${v},${Math.min(255, v + 8)},${a})`;
      g.fillRect(x, H - bh, bw, bh);
      g.fillStyle = `rgba(20,26,34,${a * 0.5})`;
      for (let y = H - bh + 6; y < H - 5; y += 8) g.fillRect(x + 3, y, bw - 6, 3);
      x += bw + (rnd() < 0.3 ? rnd() * 26 : 0);
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Horizon band of lit windows, sodium glow and neon for the night reflection environment. */
function cityGlowTexture() {
  if (typeof document === 'undefined') return null;
  const W = 1024;
  const H = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Warm haze low on the horizon (street lighting under the clouds).
  const haze = g.createLinearGradient(0, H, 0, H * 0.35);
  haze.addColorStop(0, 'rgba(255,150,70,0.55)');
  haze.addColorStop(0.5, 'rgba(160,90,70,0.18)');
  haze.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = haze;
  g.fillRect(0, 0, W, H);
  // Towers of lit windows.
  let x = 0;
  while (x < W) {
    const bw = 18 + rnd() * 46;
    const bh = H * (0.25 + rnd() * 0.55);
    for (let wy = H - 6; wy > H - bh; wy -= 7) {
      for (let wx = x + 3; wx < x + bw - 3; wx += 6) {
        if (rnd() < 0.45) continue;
        const cool = rnd() < 0.3;
        g.fillStyle = cool ? 'rgba(170,205,255,0.8)' : 'rgba(255,196,120,0.85)';
        g.fillRect(wx, wy, 3, 3);
      }
    }
    x += bw + 4 + rnd() * 14;
  }
  // Neon signs and street-lamp clusters.
  const neon = ['#ff2d95', '#22e0ff', '#a24bff', '#ffb02e', '#ff4f4f', '#3dff9e'];
  for (let i = 0; i < 46; i++) {
    const cx = rnd() * W;
    const cy = H * (0.55 + rnd() * 0.4);
    const r = 6 + rnd() * 16;
    const c = i % 3 === 0 ? '#ffb262' : neon[Math.floor(rnd() * neon.length)];
    const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, c);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
