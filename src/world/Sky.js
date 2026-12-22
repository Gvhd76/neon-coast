import * as THREE from 'three';
import { lerp, smoothstep } from '../core/math.js';
import { MeshBuilder, col } from './MeshBuilder.js';
import { RNG } from '../core/math.js';

// Lighting keyframes over a 24h day. Sun rises over the hills (east) and sets over the ocean (west).
const KEYS = [
  // Nights are moonlit and readable: a bright blue moon light and a strong ambient fill.
  { t: 0, top: '#0a1430', hor: '#33306e', gnd: '#10142a', sun: '#a8bcf4', sunI: 0.95, hs: '#6c84bc', hg: '#4a3c3a', hI: 1.05, fog: '#2b2c62', night: 1 },
  { t: 5.3, top: '#0e1a3c', hor: '#323866', gnd: '#141830', sun: '#b0c0f0', sunI: 0.9, hs: '#6e86ba', hg: '#4a3c3a', hI: 1.0, fog: '#2a3260', night: 1 },
  { t: 6.4, top: '#3a5a9e', hor: '#f4a07c', gnd: '#5a4a4a', sun: '#ffb07a', sunI: 1.3, hs: '#a7b8e0', hg: '#6b5040', hI: 0.8, fog: '#d9a08c', night: 0.45 },
  { t: 8, top: '#3f86de', hor: '#bfe0f2', gnd: '#7a8a8a', sun: '#fff0d8', sunI: 2.6, hs: '#b9d6f2', hg: '#7a6a55', hI: 1.05, fog: '#b6d6ea', night: 0 },
  { t: 12, top: '#2a78e4', hor: '#a8d6f4', gnd: '#7a8a8a', sun: '#ffffff', sunI: 3.0, hs: '#bfdcf7', hg: '#7d6e58', hI: 1.15, fog: '#acd2ec', night: 0 },
  { t: 16.3, top: '#3579d2', hor: '#cfe1ea', gnd: '#7a8080', sun: '#fff1d2', sunI: 2.7, hs: '#bcd5ea', hg: '#806a52', hI: 1.05, fog: '#c4dae6', night: 0 },
  { t: 18.2, top: '#4a62ad', hor: '#ffa25e', gnd: '#6a5048', sun: '#ffa055', sunI: 2.2, hs: '#c494a6', hg: '#6a4a3a', hI: 1.35, fog: '#eaa077', night: 0.1 },
  { t: 19.1, top: '#2b2c6e', hor: '#ff5c6c', gnd: '#3a2840', sun: '#ff6a4a', sunI: 1.25, hs: '#a884bc', hg: '#5a4454', hI: 2.3, fog: '#a15a78', night: 0.55 },
  { t: 20.1, top: '#141a4a', hor: '#4a3c84', gnd: '#1a1830', sun: '#9aaaf2', sunI: 0.8, hs: '#6a6aac', hg: '#36304a', hI: 0.95, fog: '#323066', night: 0.95 },
  { t: 21.5, top: '#0a1430', hor: '#33306e', gnd: '#10142a', sun: '#a8bcf4', sunI: 0.95, hs: '#6c84bc', hg: '#4a3c3a', hI: 1.05, fog: '#2b2c62', night: 1 },
];
const COLOR_KEYS = ['top', 'hor', 'gnd', 'sun', 'hs', 'hg', 'fog'];
const _grey = new THREE.Color();
const _grey2 = new THREE.Color();
const _cloud = new THREE.Color();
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
    this.dome.renderOrder = -10;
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

    this.clouds = this.makeClouds();
    scene.add(this.clouds);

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
    // At night the city's lights ring the horizon, so paint, glass and wet streets reflect them.
    const cityTex = cityGlowTexture();
    if (cityTex) {
      const city = new THREE.Mesh(
        new THREE.CylinderGeometry(300, 300, 110, 32, 1, true),
        new THREE.MeshBasicMaterial({ map: cityTex, side: THREE.BackSide, color: 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      city.position.y = 30;
      this.envCity = city;
      this.envScene.add(city);
    }
    this.onEnvChange = null;
  }

  makeClouds() {
    const b = new MeshBuilder();
    const r = new RNG(5);
    const ico = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 22; i++) {
      const a = r.range(0, Math.PI * 2);
      const d = r.range(260, 420);
      const cx = Math.cos(a) * d;
      const cz = Math.sin(a) * d;
      const cy = r.range(90, 150);
      const n = r.int(3, 6);
      for (let k = 0; k < n; k++) {
        const s = r.range(10, 22);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(cx + r.range(-25, 25), cy + r.range(-3, 5), cz + r.range(-12, 12)),
          new THREE.Quaternion(),
          new THREE.Vector3(s * 1.6, s * 0.55, s),
        );
        b.addGeometry(ico, m, col('#ffffff'), (p0, p1, p2) => ((p0[1] + p1[1] + p2[1]) / 3 > cy ? col('#ffffff') : col('#d9dde6')));
      }
    }
    this.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92, depthWrite: false });
    const m = new THREE.Mesh(b.build(), this.cloudMat);
    m.renderOrder = -9;
    m.frustumCulled = false;
    return m;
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
    }
    this.clouds.visible = q.clouds;
    this.fogNear = q.drawDistance * 0.35;
    this.fogFar = q.drawDistance;
    this.scene.fog.near = this.fogNear;
    this.scene.fog.far = this.fogFar;
    this.envHours = -99;
  }

  update(dt, hours, focus, time) {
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
    this.lightDir.y = Math.max(this.lightDir.y, 0.22);
    this.lightDir.normalize();
    this.sun.color.copy(a.sun).lerp(b.sun, f);
    this.sun.intensity = lerp(a.sunI, b.sunI, f);
    this.hemi.color.copy(a.hs).lerp(b.hs, f);
    this.hemi.groundColor.copy(a.hg).lerp(b.hg, f);
    this.hemi.intensity = lerp(a.hI, b.hI, f);
    this.fogColor.copy(a.fog).lerp(b.fog, f);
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
      this.scene.fog.near = this.fogNear * (1 - 0.5 * oc);
      this.scene.fog.far = this.fogFar * (1 - 0.3 * oc);
    }

    // Shadow camera follows the focus point, snapped to texels to avoid shimmering.
    const q = this.quality;
    const range = q ? q.shadowRange : 40;
    const texel = (range * 2) / (q ? q.shadowMapSize : 1024);
    const fx = Math.round(focus.x / texel) * texel;
    const fz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(fx, 0, fz);
    this.sun.position.set(fx + this.lightDir.x * 150, this.lightDir.y * 150, fz + this.lightDir.z * 150);
    this.sun.target.updateMatrixWorld();

    this.dome.position.copy(focus);
    this.clouds.position.set(focus.x * 0.5, 0, focus.z * 0.5);
    this.clouds.rotation.y += dt * 0.004;
    const cloudTint = _cloud.setRGB(1, 1, 1).lerp(U.uSunColor.value, 0.35).lerp(U.uHorizon.value, this.night * 0.6);
    this.cloudMat.color.copy(cloudTint).multiplyScalar((1 - this.night * 0.75) * (1 - this.overcast * 0.45));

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
    return 1.0 + this.night * 0.32;
  }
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
