import * as THREE from 'three';

// The light of a shot or an explosion on everything around it. A THREE.PointLight would cost every
// pixel of the picture all the time (or a new shader each time it is switched on), so this is a small
// addition to three's own lighting instead: two slots that every lit material reads, skipped with one
// comparison while they are dark.

const vec3 = () => ({ x: 0, y: 0, z: 0 });
const vec4 = () => ({ x: 0, y: 0, z: 0, w: 0 });

// (Plain objects on purpose: three copies its own vectors for each material, but shares these.)
const U = [
  { at: vec4(), color: vec3() },
  { at: vec4(), color: vec3() },
];

const C = THREE.ShaderChunk;
C.lights_pars_begin += /* glsl */ `
uniform highp vec4 ncFlashAt0;
uniform highp vec4 ncFlashAt1;
uniform vec3 ncFlashColor0;
uniform vec3 ncFlashColor1;
vec3 ncFlash(highp vec4 at, vec3 color, vec3 pos, vec3 n) {
  if (at.w <= 0.0) return vec3(0.0);
  vec3 d = at.xyz - pos;
  float r2 = dot(d, d);
  float f = max(0.0, 1.0 - r2 / (at.w * at.w));
  return color * (f * f / (0.9 + r2) * (0.25 + 0.75 * max(0.0, dot(n, d) * inversesqrt(r2 + 0.0001))));
}`;
C.lights_fragment_end += /* glsl */ `
reflectedLight.directDiffuse += material.diffuseColor * (ncFlash(ncFlashAt0, ncFlashColor0, geometryPosition, geometryNormal) + ncFlash(ncFlashAt1, ncFlashColor1, geometryPosition, geometryNormal));`;
for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon'])
  U.forEach((u, i) => {
    THREE.ShaderLib[k].uniforms[`ncFlashAt${i}`] = { value: u.at };
    THREE.ShaderLib[k].uniforms[`ncFlashColor${i}`] = { value: u.color };
  });

// Shadows end where the sun's shadow map ends: let them fade out there instead of being cut off.
const PCF_END = 'return mix( 1.0, shadow, shadowIntensity );';
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(
  PCF_END, // (the first of them is the filtered one, which is used here)
  `vec2 ncEdge = abs(shadowCoord.xy * 2.0 - 1.0);
			shadow = mix(shadow, 1.0, smoothstep(0.82, 0.99, max(ncEdge.x, ncEdge.y)));
			${PCF_END}`,
);

const _v = new THREE.Vector3();

export class FlashLight {
  constructor() {
    this.slots = U.map(() => ({ x: 0, y: 0, z: 0, r: 0, power: 0, t: 0, len: 1, color: [1, 1, 1] }));
  }

  /** A light at (x, y, z) that reaches r metres and is gone after `len` seconds. */
  flash(x, y, z, r, power, color, len) {
    // The one that is dark, or the weaker of the two.
    const [a, b] = this.slots;
    const s = a.power * a.t <= b.power * b.t ? a : b;
    s.x = x;
    s.y = y;
    s.z = z;
    s.r = r;
    s.power = power;
    s.color = color;
    s.t = s.len = len;
  }

  update(dt) {
    for (const s of this.slots) s.t = Math.max(0, s.t - dt);
  }

  /** Hands the lights to the shaders, as this camera sees them (just before drawing). */
  apply(camera) {
    this.slots.forEach((s, i) => {
      const u = U[i];
      if (s.t <= 0) {
        u.at.w = 0;
        return;
      }
      camera.updateMatrixWorld();
      _v.set(s.x, s.y, s.z).applyMatrix4(camera.matrixWorldInverse);
      u.at.x = _v.x;
      u.at.y = _v.y;
      u.at.z = _v.z;
      u.at.w = s.r;
      const k = s.power * (0.35 + (0.65 * s.t) / s.len);
      u.color.x = s.color[0] * k;
      u.color.y = s.color[1] * k;
      u.color.z = s.color[2] * k;
    });
  }

  clear() {
    for (const s of this.slots) s.t = 0;
  }
}
