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
      z += a < 420 ? 4 : a < 600 ? 12 : 60;
    }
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
    // Cut into tiles, so that only the water in view is drawn, in a fine version and one with a
    // quarter of the triangles for when the camera is well inland.
    this.fine = this.tiles(scene, xs, zs, 1);
    this.coarse = this.tiles(scene, xs, zs, 2);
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

  tiles(scene, xs, zs, step) {
    const group = new THREE.Group();
    // Every step-th line of the grid; the outermost line always stays.
    const thin = (list) => list.filter((_, i) => i % step === 0 || i === list.length - 1);
    const X = thin(xs);
    const Z = thin(zs);
    const cuts = (list, marks) => [0, ...marks.map((m) => list.findIndex((v) => (list[0] > list.at(-1) ? v <= m : v >= m))), list.length - 1];
    const cx = cuts(X, [-260]);
    const cz = cuts(Z, [-420, -280, -140, 0, 140, 280, 420]);
    for (let u = 0; u < cx.length - 1; u++) {
      for (let v = 0; v < cz.length - 1; v++) {
        const pos = [];
        const idx = [];
        const n = cz[v + 1] - cz[v] + 1;
        for (let i = cx[u]; i <= cx[u + 1]; i++) for (let j = cz[v]; j <= cz[v + 1]; j++) pos.push(X[i], 0, Z[j]);
        for (let i = 0; i < cx[u + 1] - cx[u]; i++) {
          for (let j = 0; j < n - 1; j++) {
            const p = i * n + j;
            const q = p + n;
            idx.push(p, q, p + 1, q, q + 1, p + 1);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, this.material);
        m.position.y = WATER_LEVEL;
        group.add(m);
      }
    }
    scene.add(group);
    return group;
  }

  update(dt, time, sky, camX = -100) {
    const near = camX < (this.fine.visible ? 14 : 6);
    this.fine.visible = near;
    this.coarse.visible = !near;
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
