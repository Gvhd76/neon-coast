// Hands (hero or procedural) as skinned points in the rest pose, and distance fields of the guns.
import * as THREE from 'three';
import fs from 'fs';
import { B, BONES } from '../src/entities/HeroRig.js';
import { gunModel } from '../src/combat/guns/models.js';
export { THREE, B, gunModel };
const V = THREE.Vector3, Q = THREE.Quaternion;
export function heroHand(side) {
  const b = fs.readFileSync(new URL('../public/assets/hero.glb', import.meta.url)); const n = b.readUInt32LE(12); const j = JSON.parse(b.subarray(20, 20 + n)); const o = 28 + n;
  const acc = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], c = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType]; const s = o + (v.byteOffset || 0) + (a.byteOffset || 0); return new T(b.buffer.slice(b.byteOffset + s, b.byteOffset + s + a.count * c * T.BYTES_PER_ELEMENT)); };
  const M = j.meshes[0], P = M.primitives[M.extras.parts.indexOf('body')];
  return pick(acc(P.attributes.POSITION), acc(P.attributes.NORMAL), acc(P.attributes.JOINTS_0), acc(P.attributes.WEIGHTS_0), acc(P.indices), M.extras.joints, side, true);
}
export function pick(pos, nrm, si, sw, idx, J, side, hero) {
  const s = side; const ids = Object.fromEntries(['hand', 'index', 'index2', 'fingers', 'fingers2', 'thumb', 'thumb2'].map((k) => [k, B[k + s]]));
  const list = Object.values(ids); const map = new Map(); const verts = [];
  for (let v = 0; v < pos.length / 3; v++) { let w = 0; for (let k = 0; k < 4; k++) if (list.includes(si[4 * v + k])) w += sw[4 * v + k]; if (w > 0.5) { map.set(v, verts.length); const W = {}; for (const k in ids) W[k] = 0; for (let k = 0; k < 4; k++) { const e = Object.entries(ids).find(([, i]) => i === si[4 * v + k]); if (e) W[e[0]] += sw[4 * v + k]; } const t = Object.values(W).reduce((a, c) => a + c, 0); for (const k in W) W[k] /= t; verts.push({ p: new V(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]), n: new V(nrm[3 * v], nrm[3 * v + 1], nrm[3 * v + 2]), W }); } }
  const tris = []; for (let t = 0; t < idx.length; t += 3) { const a = map.get(idx[t]), b = map.get(idx[t + 1]), c = map.get(idx[t + 2]); if (a !== undefined && b !== undefined && c !== undefined) tris.push(a, b, c); }
  const joints = {}; for (const k in ids) joints[k] = new V(...J[ids[k]]);
  return { side: s, sd: s === 'L' ? 1 : -1, verts, tris, J: joints, hero };
}
const PAR = { index: 'hand', fingers: 'hand', thumb: 'hand', index2: 'index', fingers2: 'fingers', thumb2: 'thumb' };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The same as in the hero's shader (HeroModel.js): how far each finger moves over to the next. */
function fingerShift(y, z) {
  const d = y - 0.725; const mix = (a, b, t) => a + (b - a) * t;
  const s = mix(mix(mix(0.0075, 0.0045, ss(-0.003, 0.003, z + 0.0195 - 0.36 * d)), -0.0055, ss(-0.004, 0.004, z - 0.0105 - 0.2 * d)), -0.0165, ss(-0.004, 0.004, z - 0.04));
  return s * (1 - ss(0.73, 0.79, y)) * (1 - ss(0.066, 0.08, z));
}
/** Shader part: spread fingers close, the last joint bends. */
function tipBend(p, sd, close, tip) {
  const q = p.clone(); q.z += close * fingerShift(q.y, q.z); if (!tip || q.y > 0.74) return q;
  const z = Math.max(p.z, 0); const c = [0.209 - 0.42 * z, 0.697]; const x = (q.y - c[1] + 0.007) / 0.014; const st = x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x); const k = -tip * (1 - st); const X = q.x * sd - c[0], Y = q.y - c[1]; q.x = (X * Math.cos(k) - Y * Math.sin(k) + c[0]) * sd; q.y = X * Math.sin(k) + Y * Math.cos(k) + c[1]; return q;
}
const E = new THREE.Euler();
/** Local rotations of the finger bones from a grip description (the same as in the game). */
export function fingerQuats(g, sd) {
  const e = (x, y, z) => new Q().setFromEuler(E.set(x, y, z));
  return {
    fingers: e(g.f[2] || 0, 0, -sd * g.f[0]), fingers2: e(0, 0, -sd * g.f[1]),
    index: e(g.i[2] || 0, 0, -sd * g.i[0]), index2: e(0, 0, -sd * g.i[1]),
    thumb: e(g.t[0], sd * g.t[1], -sd * g.t[2]), thumb2: thumbBend(g.t[3], sd),
  };
}
const TB = new V(-0.028, -0.01, 0.016).normalize(), TW = new V(-0.2, -0.6, -1);
export const thumbBend = (a, sd) => { const ax = TB.clone().cross(TW).normalize(); /* mirror */ if (sd < 0) { ax.y *= -1; ax.z *= -1; } return new Q().setFromAxisAngle(ax, a); };
/** Hand vertices in the gun frame. H: {q: hand rotation (gun frame), k: middle knuckle place}. */
export function pose(H, hand, g) {
  const L = fingerQuats(g, hand.sd); const J = hand.J; const fr = {};
  const wrist = H.k.clone().sub(J.fingers.clone().sub(J.hand).applyQuaternion(H.q));
  fr.hand = { q: H.q.clone(), p: wrist };
  for (const k of ['index', 'fingers', 'thumb', 'index2', 'fingers2', 'thumb2']) { const P = fr[PAR[k]]; fr[k] = { q: P.q.clone().multiply(L[k]), p: J[k].clone().sub(J[PAR[k]]).applyQuaternion(P.q).add(P.p) }; }
  const out = new Float32Array(hand.verts.length * 3); const t = new V();
  hand.verts.forEach((v, i) => { const fw = v.W.fingers + v.W.fingers2; const p = hand.hero && fw + v.W.index + v.W.index2 + v.W.hand > 0.5 ? tipBend(v.p, hand.sd, g.close ?? 1, fw > 0.5 ? g.tip ?? g.f[1] * 0.55 : 0) : v.p; let x = 0, y = 0, z = 0; for (const k in v.W) { const w = v.W[k]; if (w < 1e-4) continue; t.copy(p).sub(J[k]).applyQuaternion(fr[k].q).add(fr[k].p); x += t.x * w; y += t.y * w; z += t.z * w; } out[3 * i] = x; out[3 * i + 1] = y; out[3 * i + 2] = z; });
  return { out, fr };
}
/** Hand rotation from: f fingers' direction, n palm's direction (made square). */
export function handQuat(f, n, sd) {
  const F = f.clone().normalize(); const N = n.clone().addScaledVector(F, -n.dot(F)).normalize(); // rest: f = -y, n = -sd x
  const X = N.clone().multiplyScalar(-sd), Y = F.clone().negate(), Z = X.clone().cross(Y); return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}
export function gunTris(id, skip = ['trigger', 'round', 'rounds'], lite = false) {
  const m = gunModel(id, lite); const T = []; if (m.loader) skip = [...skip, 'mag'];
  for (const [n, P] of Object.entries(m.parts)) { if (skip.includes(n)) continue; const g = P.geo, a = g.attributes.position.array, ix = g.index?.array; const pv = P.pivot || [0, 0, 0]; const c = ix ? ix.length : a.length / 3; for (let i = 0; i < c; i++) { const v = ix ? ix[i] : i; T.push(a[3 * v] + (n === 'body' ? 0 : pv[0]), a[3 * v + 1] + (n === 'body' ? 0 : pv[1]), a[3 * v + 2] + (n === 'body' ? 0 : pv[2])); } }
  return { T: new Float64Array(T), model: m };
}
const tri = new THREE.Triangle(), cp = new V(), pp = new V();
/** Signed distance grid over a box (metres). */
export function sdf(T, min, max, h = 0.003) {
  const n = [0, 1, 2].map((k) => Math.ceil((max[k] - min[k]) / h) + 1); const D = new Float32Array(n[0] * n[1] * n[2]).fill(0.03); const W = new Int16Array(D.length); const at = (i, j, k) => (i * n[1] + j) * n[2] + k; const R = 0.024;
  for (let t = 0; t < T.length; t += 9) {
    const lo = [0, 1, 2].map((k) => Math.min(T[t + k], T[t + 3 + k], T[t + 6 + k])), hi = [0, 1, 2].map((k) => Math.max(T[t + k], T[t + 3 + k], T[t + 6 + k]));
    if ([1, 2].some((k) => hi[k] < min[k] - R || lo[k] > max[k] + R)) continue;
    // winding along +x from far left: crossing of the ray at (y,z)
    const y1 = T[t + 1], z1 = T[t + 2], y2 = T[t + 4], z2 = T[t + 5], y3 = T[t + 7], z3 = T[t + 8]; const ar = (y2 - y1) * (z3 - z1) - (y3 - y1) * (z2 - z1);
    if (Math.abs(ar) > 1e-14) for (let j = Math.max(0, Math.ceil((lo[1] - min[1]) / h)); j < n[1] && min[1] + j * h <= hi[1]; j++) for (let k = Math.max(0, Math.ceil((lo[2] - min[2]) / h)); k < n[2] && min[2] + k * h <= hi[2]; k++) { const y = min[1] + j * h + 1.3e-7, z = min[2] + k * h + 2.1e-7; const u = ((y - y1) * (z3 - z1) - (y3 - y1) * (z - z1)) / ar, v = ((y2 - y1) * (z - z1) - (y - y1) * (z2 - z1)) / ar; if (u < 0 || v < 0 || u + v > 1) continue; const x = T[t] + u * (T[t + 3] - T[t]) + v * (T[t + 6] - T[t]); const s = ar > 0 ? 1 : -1; for (let i = Math.max(0, Math.ceil((x - min[0]) / h)); i < n[0]; i++) W[at(i, j, k)] += s; }
    if (hi[0] < min[0] - R || lo[0] > max[0] + R) continue;
    tri.a.fromArray(T, t); tri.b.fromArray(T, t + 3); tri.c.fromArray(T, t + 6);
    const r = [0, 1, 2].map((k) => [Math.max(0, Math.floor((lo[k] - R - min[k]) / h)), Math.min(n[k] - 1, Math.ceil((hi[k] + R - min[k]) / h))]);
    for (let i = r[0][0]; i <= r[0][1]; i++) for (let j = r[1][0]; j <= r[1][1]; j++) for (let k = r[2][0]; k <= r[2][1]; k++) { pp.set(min[0] + i * h, min[1] + j * h, min[2] + k * h); tri.closestPointToPoint(pp, cp); const d = cp.distanceTo(pp); const a = at(i, j, k); if (d < D[a]) D[a] = d; }
  }
  // (sign of the winding of a point known to be inside something: whichever sign is commoner)
  let pos = 0, neg = 0; for (const w of W) w > 0 ? pos++ : w < 0 && neg++; const s = pos > neg ? 1 : -1; for (let i = 0; i < D.length; i++) if (W[i] * s > 0) D[i] = -D[i];
  return (x, y, z) => { const a = (x - min[0]) / h, b = (y - min[1]) / h, c = (z - min[2]) / h; const i = Math.floor(a), j = Math.floor(b), k = Math.floor(c); if (i < 0 || j < 0 || k < 0 || i >= n[0] - 1 || j >= n[1] - 1 || k >= n[2] - 1) return 0.03; const u = a - i, v = b - j, w = c - k; const g = (I, J, K) => D[at(I, J, K)]; const L = (p, q, t) => p + (q - p) * t; return L(L(L(g(i, j, k), g(i, j, k + 1), w), L(g(i, j + 1, k), g(i, j + 1, k + 1), w), v), L(L(g(i + 1, j, k), g(i + 1, j, k + 1), w), L(g(i + 1, j + 1, k), g(i + 1, j + 1, k + 1), w), v), u); };
}
