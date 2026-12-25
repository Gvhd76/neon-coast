import * as THREE from 'three';
import { WATER_LEVEL, LAKE_BOX, lakeHeight, inLake, CURB } from './CityLayout.js';

const VERT = /* glsl */ `
uniform float uTime;
attribute float aDepth;
varying vec3 vWorld;
varying float vDepth;
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  float a = clamp(aDepth, 0.0, 1.0) * 0.32;
  p.y += (sin(p.x * 0.31 + uTime * 1.3) * 0.22 + sin(p.z * 0.27 + p.x * 0.12 - uTime * 1.05) * 0.18 + sin((p.x + p.z) * 0.53 + uTime * 2.1) * 0.09) * a;
  vDepth = aDepth;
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
varying float vDepth;
#include <fog_pars_fragment>
void main() {
  // The ripples are finer than the mesh.
  vec2 r = vec2(cos(vWorld.x * 1.9 + uTime * 1.6 + sin(vWorld.z * 0.9) * 1.3), cos(vWorld.z * 2.3 - uTime * 1.3 + sin(vWorld.x * 0.7) * 1.7));
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.0) n = -n;
  n = normalize(n + vec3(r.x, 0.0, r.y) * 0.045);
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 base = mix(uShallow, uDeep, smoothstep(0.0, 1.9, vDepth));
  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  vec3 col = mix(base, uSky, clamp(fres * 0.85 + 0.12, 0.0, 1.0));
  col *= 0.75 + 0.35 * max(dot(n, uSunDir), 0.0);
  float spec = pow(max(dot(n, normalize(uSunDir + v)), 0.0), 90.0) * step(-0.05, uSunDir.y);
  col += uSunColor * spec * 1.4;
  float foam = 1.0 - smoothstep(0.0, 0.10 + 0.04 * sin(uTime * 1.7 + vWorld.z * 0.4 + vWorld.x * 0.3), vDepth);
  col = mix(col, vec3(0.95, 0.97, 1.0) * (1.0 - uNight * 0.6), clamp(foam * 0.55, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** The water of the lake of Chitgar: small waves, the sky and the sun in it, a line of foam at the shore. */
export class Lake {
  constructor(scene) {
    const S = 4;
    const nx = Math.ceil((LAKE_BOX.x1 - LAKE_BOX.x0) / S);
    const nz = Math.ceil((LAKE_BOX.z1 - LAKE_BOX.z0) / S);
    const pos = [];
    const depth = [];
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= nz; j++) {
        const x = LAKE_BOX.x0 + i * S;
        const z = LAKE_BOX.z0 + j * S;
        pos.push(x, 0, z);
        depth.push(WATER_LEVEL - (inLake(x, z) ? lakeHeight(x, z) : CURB));
      }
    }
    const idx = [];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const a = i * (nz + 1) + j;
        const q = [a, a + 1, a + nz + 1, a + nz + 2];
        if (q.every((k) => depth[k] < -0.3)) continue; // (dry land)
        idx.push(q[0], q[1], q[2], q[2], q[1], q[3]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uNight: { value: 0 },
        uDeep: { value: new THREE.Color() },
        uShallow: { value: new THREE.Color() },
        uSky: { value: new THREE.Color('#a8d6f4') },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color('#ffffff') },
      },
    ]);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, fog: true }));
    this.mesh.position.y = WATER_LEVEL;
    this.mesh.name = 'lake';
    scene.add(this.mesh);
    this.deep = [new THREE.Color('#0b4d5e'), new THREE.Color('#06142a')]; // by day, at night
    this.shallow = [new THREE.Color('#3f9a92'), new THREE.Color('#0d3a4a')];
  }

  /** `far`: how far one can see. */
  update(time, sky, cam, far) {
    const b = this.mesh.geometry.boundingSphere;
    this.mesh.visible = Math.hypot(cam.x - b.center.x, cam.z - b.center.z) < far + b.radius;
    if (!this.mesh.visible) return;
    const U = this.uniforms;
    U.uTime.value = time;
    U.uNight.value = sky.night;
    U.uSky.value.copy(sky.uniforms.uHorizon.value).lerp(sky.uniforms.uTop.value, 0.25);
    U.uSunDir.value.copy(sky.sunDir);
    U.uSunColor.value.copy(sky.uniforms.uSunColor.value);
    U.uDeep.value.copy(this.deep[0]).lerp(this.deep[1], sky.night);
    U.uShallow.value.copy(this.shallow[0]).lerp(this.shallow[1], sky.night);
  }
}
