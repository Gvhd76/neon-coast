import * as THREE from 'three';
import { WATER_LEVEL, PROMENADE, CANAL } from './CityLayout.js';

const VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorld;
varying float vFade;
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  float shore = clamp((${PROMENADE.x0.toFixed(1)} - p.x) / 60.0, 0.15, 1.0);
  float far = 1.0 - clamp((-p.x - 600.0) / 600.0, 0.0, 1.0);
  float a = shore * far;
  float w = sin(p.x * 0.11 + uTime * 1.3) * 0.22
          + sin(p.z * 0.09 + p.x * 0.04 - uTime * 1.05) * 0.18
          + sin((p.x + p.z) * 0.23 + uTime * 2.1) * 0.07;
  p.y += w * a;
  vFade = a;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uNight;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vWorld;
varying float vFade;
#include <fog_pars_fragment>
float beachH(vec2 p) {
  float d = ${PROMENADE.x0.toFixed(1)} - p.x;
  float h = 0.15 - d * 0.013;
  float w = min(1.0, d / 20.0);
  h += 0.06 * sin(p.y * 0.045) * w + 0.03 * sin(p.y * 0.13 + 1.3) * w;
  if (p.x < -165.0) h -= (-165.0 - p.x) * 0.05;
  if (abs(p.y - ${CANAL.z.toFixed(1)}) < ${CANAL.half.toFixed(1)}) {
    float cut = mix(${CANAL.bed.toFixed(2)}, h, clamp((${CANAL.x0.toFixed(1)} - p.x) / 12.0, 0.0, 1.0));
    h = min(h, cut);
  }
  return h;
}
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.0) n = -n;
  vec3 v = normalize(cameraPosition - vWorld);
  float depth = ${WATER_LEVEL.toFixed(2)} - beachH(vWorld.xz);
  float shallow = 1.0 - smoothstep(0.0, 2.2, depth);
  vec3 base = mix(uDeep, uShallow, shallow);
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 col = mix(base, uSky, clamp(fres * 0.85 + 0.12, 0.0, 1.0));
  float diff = max(dot(n, uSunDir), 0.0);
  col *= 0.75 + 0.35 * diff;
  vec3 h = normalize(uSunDir + v);
  float spec = pow(max(dot(n, h), 0.0), 90.0) * step(-0.05, uSunDir.y);
  col += uSunColor * spec * 1.6;
  float foamLine = 1.0 - smoothstep(0.0, 0.16 + 0.06 * sin(uTime * 1.7 + vWorld.z * 0.2), depth);
  float crest = smoothstep(0.24, 0.32, vWorld.y - ${WATER_LEVEL.toFixed(2)}) * vFade;
  col = mix(col, vec3(0.95, 0.97, 1.0) * (1.0 - uNight * 0.6), clamp(foamLine * 0.85 + crest * 0.35, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Faceted ocean with vertex waves, fresnel sky reflection, sun glint and shoreline foam. */
export class Ocean {
  constructor(scene) {
    const xs = [];
    for (let x = -100; x > -2200; ) {
      xs.push(x);
      x -= x > -260 ? 3 : x > -600 ? 8 : 40;
    }
    const zs = [];
    for (let z = -1400; z <= 1400; ) {
      zs.push(z);
      const a = Math.abs(z);
      z += a < 260 ? 4 : a < 600 ? 12 : 60;
    }
    const pos = [];
    const idx = [];
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < zs.length; j++) pos.push(xs[i], 0, zs[j]);
    const nz = zs.length;
    for (let i = 0; i < xs.length - 1; i++) {
      for (let j = 0; j < nz - 1; j++) {
        const a = i * nz + j;
        const b = (i + 1) * nz + j;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uNight: { value: 0 },
        uDeep: { value: new THREE.Color('#0b4d6e') },
        uShallow: { value: new THREE.Color('#25b8c2') },
        uSky: { value: new THREE.Color('#a8d6f4') },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color('#ffffff') },
      },
    ]);
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.position.y = WATER_LEVEL;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = false;
    scene.add(this.mesh);
    // The Neon Canal, from where the ocean mesh ends to the canal basin.
    const cpos = [];
    const cidx = [];
    const cx = [];
    for (let x = -100; x < CANAL.x1; x += 3) cx.push(x);
    cx.push(CANAL.x1);
    const cz = [CANAL.z - CANAL.half, CANAL.z - CANAL.half / 2, CANAL.z, CANAL.z + CANAL.half / 2, CANAL.z + CANAL.half];
    for (const x of cx) for (const z of cz) cpos.push(x, 0, z);
    for (let i = 0; i < cx.length - 1; i++) {
      for (let j = 0; j < cz.length - 1; j++) {
        const a = i * cz.length + j;
        const b = (i + 1) * cz.length + j;
        // x runs east here (the ocean's runs west), so flip the winding to face up.
        cidx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
    cg.setIndex(cidx);
    cg.computeBoundingSphere();
    this.canal = new THREE.Mesh(cg, this.material);
    this.canal.position.y = WATER_LEVEL;
    scene.add(this.canal);
    this.deepDay = new THREE.Color('#0b4d6e');
    this.deepNight = new THREE.Color('#06142a');
    this.shallowDay = new THREE.Color('#25b8c2');
    this.shallowNight = new THREE.Color('#0d3a4a');
  }

  update(dt, time, sky) {
    const U = this.uniforms;
    U.uTime.value = time;
    U.uNight.value = sky.night;
    U.uSky.value.copy(sky.uniforms.uHorizon.value).lerp(sky.uniforms.uTop.value, 0.25);
    U.uSunDir.value.copy(sky.sunDir);
    U.uSunColor.value.copy(sky.uniforms.uSunColor.value);
    U.uDeep.value.copy(this.deepDay).lerp(this.deepNight, sky.night);
    U.uShallow.value.copy(this.shallowDay).lerp(this.shallowNight, sky.night);
  }
}
