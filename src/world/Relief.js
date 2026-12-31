import * as THREE from 'three';
import { RNG } from '../core/math.js';

// The relief of asphalt, earth and rock, worked out once at the start from the patterns themselves:
// each texture holds a normal map (red, green: the slope along x and z), a roughness map (blue) and
// the height (alpha; also how deep a crack is).

/** height (0..1, N x N, tiling) and roughness(i) -> texture. `steep`: how strong the slopes are. */
function reliefTexture(N, height, rough, steep, anisotropy = 2) {
  const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    const up = ((y + N - 1) % N) * N;
    const dn = ((y + 1) % N) * N;
    for (let x = 0; x < N; x++) {
      const l = (x + N - 1) % N;
      const r = (x + 1) % N;
      const i = x + y * N;
      const dx = (height[l + y * N] - height[r + y * N]) * steep;
      const dy = (height[x + up] - height[x + dn]) * steep;
      const k = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      px[i * 4] = 127.5 + dx * k * 127;
      px[i * 4 + 1] = 127.5 + dy * k * 127;
      px[i * 4 + 2] = 255 * Math.min(1, Math.max(0, rough(i)));
      px[i * 4 + 3] = 255 * Math.min(1, Math.max(0, height[i]));
    }
  }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Asphalt, from createRoadTexture's stones (r), patches (g) and cracks (b). */
export function asphaltRelief(road) {
  const { data, width: N } = road.image;
  const h = new Float32Array(N * N);
  for (let i = 0; i < h.length; i++) h[i] = Math.max(0, (data[i * 4] / 255) * 0.85 + (data[i * 4 + 1] / 255) * 0.15 - (data[i * 4 + 2] / 255) * 0.6);
  // Worn stones are smoother than the tar between them, the tar in a crack smoother still.
  return reliefTexture(N, h, (i) => 0.97 - (data[i * 4] / 255) * 0.3 - (data[i * 4 + 2] / 255) * 0.35, 3.2, 4);
}

/** Paving stones, from createPaverTexture's heights. */
export const paveRelief = ({ N, h }) => reliefTexture(N, h, () => 0.9, 2.6, 4);

/** Rock: broken faces with ledges, split by cracks large and small. */
export function rockRelief(N = 256) {
  const rng = new RNG(311);
  // Distance to the nearest and the second nearest of scattered points: a crack is where they meet.
  const cells = (M) => {
    const px = Float32Array.from({ length: M * M }, () => rng.next());
    const py = Float32Array.from({ length: M * M }, () => rng.next());
    const tone = Float32Array.from({ length: M * M }, () => rng.next());
    return (u, v) => {
      const x = u * M;
      const y = v * M;
      const ci = Math.floor(x);
      const cj = Math.floor(y);
      let d1 = 9;
      let d2 = 9;
      let t = 0;
      let ex = 0;
      let ey = 0;
      for (let b = -2; b <= 2; b++) {
        for (let a = -2; a <= 2; a++) {
          const k = ((ci + a + M * 2) % M) + ((cj + b + M * 2) % M) * M;
          const dx = ci + a + px[k] - x;
          const dy = cj + b + py[k] - y;
          const d = Math.hypot(dx, dy);
          if (d < d1) (d2 = d1), (d1 = d), (t = tone[k]), (ex = dx), (ey = dy);
          else if (d < d2) d2 = d;
        }
      }
      return { gap: d2 - d1, tone: t, ex, ey };
    };
  };
  const big = cells(5);
  const mid = cells(13);
  const lattice = (M) => {
    const v = Float32Array.from({ length: M * M }, () => rng.next());
    return (u, w) => {
      const x = u * M;
      const y = w * M;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const f = (x - i) ** 2 * (3 - 2 * (x - i));
      const g = (y - j) ** 2 * (3 - 2 * (y - j));
      const p = (a, b) => v[(((a % M) + M) % M) + (((b % M) + M) % M) * M];
      return (p(i, j) * (1 - f) + p(i + 1, j) * f) * (1 - g) + (p(i, j + 1) * (1 - f) + p(i + 1, j + 1) * f) * g;
    };
  };
  const bend = [lattice(7), lattice(7)];
  const fine = [lattice(32), lattice(64)];
  const h = new Float32Array(N * N);
  const crack = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u0 = x / N;
      const v0 = y / N;
      const u = u0 + (bend[0](u0, v0) - 0.5) * 0.09 + (fine[0](u0, v0) - 0.5) * 0.012;
      const v = v0 + (bend[1](u0, v0) - 0.5) * 0.09 + (fine[0](v0, u0) - 0.5) * 0.012;
      const a = big(u, v);
      const b = mid(u, v);
      const grain = fine[0](u0, v0) * 0.6 + fine[1](u0, v0) * 0.4;
      // Each block has its own height and leans its own way.
      const face = 0.5 + (a.tone - 0.5) * 0.42 + (a.ex * (a.tone - 0.5) + a.ey * (0.5 - a.tone)) * 0.6 + (b.tone - 0.5) * 0.1 + (grain - 0.5) * 0.2;
      const deep = Math.max(1 - a.gap / 0.075, 0) * 0.55 * (0.35 + 0.65 * Math.min(1, grain * 1.7)) + Math.max(1 - b.gap / 0.1, 0) * 0.16 * (b.tone > 0.55 ? 1 : 0.1);
      const i = x + y * N;
      crack[i] = Math.min(1, deep * 1.7);
      h[i] = Math.max(0, face - deep);
    }
  }
  return reliefTexture(N, h, (i) => 1 - crack[i], 7, 2);
}

/**
 * GLSL for a surface of rock at `p` with the normal `n` (both in the world): what the relief adds to
 * the normal (xyz) and how much light gets into the cracks (w). Laid on from three sides, or, where
 * `one` is set (weak devices), only from the one it faces most.
 */
export const ROCK_GLSL = (one = false) => /* glsl */ `
uniform sampler2D uRock;
vec4 ncRock(vec3 p, vec3 n) {
  vec3 w = abs(n);
${one
    ? `  vec4 t;
  if (w.y > max(w.x, w.z)) { t = texture2D(uRock, p.xz); t.xy = t.xy * 2.0 - 1.0; return vec4(t.x, 0.0, t.y, t.b); }
  if (w.x > w.z) { t = texture2D(uRock, p.zy); t.xy = t.xy * 2.0 - 1.0; return vec4(0.0, t.y, t.x, t.b); }
  t = texture2D(uRock, p.xy); t.xy = t.xy * 2.0 - 1.0; return vec4(t.x, t.y, 0.0, t.b);`
    : `  w = pow(w, vec3(4.0));
  w /= w.x + w.y + w.z;
  vec4 a = texture2D(uRock, p.zy);
  vec4 b = texture2D(uRock, p.xz);
  vec4 c = texture2D(uRock, p.xy);
  a.xy = a.xy * 2.0 - 1.0;
  b.xy = b.xy * 2.0 - 1.0;
  c.xy = c.xy * 2.0 - 1.0;
  return vec4(0.0, a.y, a.x, a.b) * w.x + vec4(b.x, 0.0, b.y, b.b) * w.y + vec4(c.x, c.y, 0.0, c.b) * w.z;`}
}`;

/** The material of single rocks and boulders: vertex colours, cracks, lichen on top, damp below. */
export function rockMaterial(relief, { one = false, wet = null } = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRock = { value: relief };
    sh.uniforms.uWetRock = wet ? wet.uWet : { value: 0 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRock;\nvarying vec3 vRockN;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  mat4 rm = modelMatrix;
  #ifdef USE_INSTANCING
  rm = modelMatrix * instanceMatrix;
  #endif
  vRock = (rm * vec4(transformed, 1.0)).xyz;
  vRockN = mat3(rm) * objectNormal;
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRock;\nvarying vec3 vRockN;\nuniform float uWetRock;\n${ROCK_GLSL(one)}\nvec4 rockAt;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 rn = normalize(vRockN);
  vec4 r1 = ncRock(vRock * 0.42, rn);
  vec4 r2 = ncRock(vRock * 1.37 + 0.31, rn);
  rockAt = vec4(r1.xyz + r2.xyz * 0.45, r1.w * mix(1.0, r2.w, 0.4));
  float tone = texture2D(uRock, vRock.xz * 0.11 + vRock.y * 0.07).a;
  diffuseColor.rgb *= (0.62 + 0.75 * tone) * mix(0.22, 1.0, rockAt.w);
  // Lichen and dust lie on top.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.17, 0.075), smoothstep(0.55, 0.95, rn.y) * smoothstep(0.5, 0.75, tone) * 0.55);
  diffuseColor.rgb *= 1.0 - 0.4 * uWetRock;
}`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + mat3(viewMatrix) * rockAt.xyz * 0.95);');
  };
  m.customProgramCacheKey = () => `nc-rock-${one ? 1 : 0}`;
  return m;
}

/** A boulder with broken faces: a ball cut by planes. About 1 m in radius, standing at y = 0. */
export function boulder(seed, color, detail = 4) {
  const rng = new RNG(seed);
  const planes = [];
  for (let i = 0; i < 15; i++) {
    const y = rng.next() * 1.7 - 0.7;
    const a = rng.next() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    planes.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.74 + rng.next() * 0.24]);
  }
  const g = new THREE.IcosahedronGeometry(1, detail);
  const P = g.attributes.position;
  const v = new THREE.Vector3();
  const at = (x, y, z) => {
    let d = 1.06;
    for (const p of planes) {
      const c = p[0] * x + p[1] * y + p[2] * z;
      if (c > 0.05) d = Math.min(d, p[3] / c);
    }
    return d;
  };
  const place = (q) => {
    q.normalize();
    const d = at(q.x, q.y, q.z);
    return q.set(q.x * d * 1.15, q.y * d * 0.82 + 0.34, q.z * d);
  };
  // Normals from the shape itself: flat faces with just slightly rounded edges.
  const nor = new Float32Array(P.count * 3);
  const col = new Float32Array(P.count * 3);
  const c = new THREE.Color(color);
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const up = new THREE.Vector3();
  const q0 = new THREE.Vector3();
  const q1 = new THREE.Vector3();
  const q2 = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).normalize();
    up.set(Math.abs(v.y) < 0.9 ? 0 : 1, Math.abs(v.y) < 0.9 ? 1 : 0, 0);
    t1.crossVectors(up, v).normalize().multiplyScalar(0.05);
    t2.crossVectors(v, t1);
    place(q0.copy(v).add(t1));
    place(q1.copy(v).sub(t1).add(t2));
    place(q2.copy(v).sub(t2));
    q1.sub(q0);
    q2.sub(q0);
    q1.cross(q2).normalize();
    if (q1.dot(v) < 0) q1.negate();
    q1.toArray(nor, i * 3);
    place(v);
    P.setXYZ(i, v.x, v.y, v.z);
    // Darker, damper towards the ground.
    const k = 0.62 + 0.38 * Math.min(1, Math.max(0, v.y / 0.5));
    col.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
