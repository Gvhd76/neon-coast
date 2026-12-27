import * as THREE from 'three';
import { FLAME_GLSL } from '../fx/flame.glsl.js';
import { col } from './MeshBuilder.js';
import { boulder } from './Relief.js';
import { signUV } from './Signs.js';
import { makeCircle, makeOBB } from '../physics/Collision.js';
import { CLEARINGS, HAUNTS, ROAD_HALF, TRACK_HALF, forestHeight, forestRoadDistance, trackDistance } from './Wilds.js';

// What stands in the lonely places of the forest (HAUNTS in Wilds.js), the wooden signposts where
// the tracks begin, and the fires that burn at night in the two clearings with a shelter.

const R = (i, j) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Builds in the frame of a place: x to the right, z ahead, y from its ground. */
class Frame {
  constructor(b, physics, x, z, h, rocks = b) {
    Object.assign(this, { b, physics, rocks, x, z, h, y: forestHeight(x, z) });
    this.m = new THREE.Matrix4().makeRotationY(h).setPosition(x, this.y, z);
  }
  at(dx, dz) {
    const c = Math.cos(this.h);
    const s = Math.sin(this.h);
    return [this.x + dx * c + dz * s, this.z - dx * s + dz * c];
  }
  /** The ground under a point, seen from the ground of the place. */
  ground(dx, dz) {
    return forestHeight(...this.at(dx, dz)) - this.y;
  }
  add(geo, p, r, color, fn = null, into = this.b) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(r || [0, 0, 0]))).setPosition(...p);
    into.addGeometry(geo, this.m.clone().multiply(m), color, fn);
  }
  box(p, s, color, r) {
    this.add(new THREE.BoxGeometry(...s), p, r, color);
  }
  wall(dx, dz, hx, hz, h, mat = 'wood') {
    const [x, z] = this.at(dx, dz);
    this.physics.addStatic(makeOBB(x, z, hx, hz, this.h, this.y - 1, this.y + h, 'prop')).mat = mat;
  }
  post(dx, dz, r, h, mat = 'wood') {
    const [x, z] = this.at(dx, dz);
    this.physics.addStatic(makeCircle(x, z, r, this.y - 1, this.y + h, 'prop')).mat = mat;
  }
}

const WOOD = ['#7d7062', '#6b5f53', '#8b7d6c', '#746757'].map((h) => col(h));
const DARK = col('#15120f');

/** A hut nobody has lived in for years: gaping door, half its roof gone. */
function hut(f) {
  const W = 2.3;
  const D = 1.9;
  const H = 2.35;
  f.box([0, 0.08, 0], [W * 2, 0.16, D * 2], WOOD[1]);
  // Upright planks, some of them missing or slipped.
  const plank = (x, z, turn, i) => {
    if (R(i, 3) < 0.07) return;
    const h = H - (R(i, 4) < 0.18 ? 0.5 + R(i, 5) : R(i, 6) * 0.1);
    f.box([x, h / 2, z], turn ? [0.07, h, 0.27] : [0.27, h, 0.07], WOOD[i % 4], [turn ? 0 : (R(i, 7) - 0.5) * 0.03, 0, (R(i, 8) - 0.5) * (R(i, 9) < 0.15 ? 0.2 : 0.03)]);
  };
  let i = 0;
  for (let x = -W; x <= W + 0.01; x += 0.287) {
    plank(x, -D, false, i++);
    if (Math.abs(x - 0.5) > 0.52) plank(x, D, false, i++);
  }
  for (let z = -D + 0.28; z < D; z += 0.287) {
    plank(-W, z, true, i++);
    // A window without a pane.
    if (Math.abs(z) > 0.45) plank(W, z, true, i++);
    else f.box([W, 0.45, z], [0.07, 0.9, 0.27], WOOD[i++ % 4]);
  }
  for (const x of [-W, W]) for (const z of [-D, D]) f.box([x, H / 2, z], [0.18, H + 0.1, 0.18], WOOD[1]);
  // The door hangs from one hinge.
  f.box([1.35, 1.0, D + 0.55], [0.06, 1.95, 0.9], WOOD[2], [0.09, 0.5, 0.05]);
  // Rafters all the way, boards on the back half and here and there in front.
  for (let k = 0; k <= 5; k++) {
    const x = -W - 0.2 + (k * (W * 2 + 0.4)) / 5;
    for (const s of [-1, 1]) f.box([x, H + 0.55, (s * D) / 2], [0.1, 0.12, D + 0.65], WOOD[1], [s * 0.5, 0, 0]);
  }
  for (let k = 0; k < 11; k++) {
    const x = -W - 0.1 + k * 0.48;
    f.box([x, H + 0.66, -D / 2 - 0.05], [0.44, 0.05, D + 0.75], WOOD[k % 4], [-0.5, 0, (R(k, 1) - 0.5) * 0.04]);
    if (R(k, 2) < 0.45) f.box([x, H + 0.66, D / 2 + 0.05], [0.44, 0.05, D + 0.75], WOOD[(k + 1) % 4], [0.5, 0, (R(k, 3) - 0.5) * 0.1]);
  }
  // A broken bed and a stool inside; a well-worn axe in a block outside.
  f.box([-1.4, 0.42, -0.9], [1.1, 0.1, 1.7], WOOD[2], [0.12, 0, 0.1]);
  f.box([-1.4, 0.24, -1.6], [1.1, 0.5, 0.1], WOOD[1]);
  f.add(new THREE.CylinderGeometry(0.3, 0.34, 0.5, 9), [3.4, f.ground(3.4, 1.4) + 0.2, 1.4], null, col('#6b5640'));
  f.box([3.4, 0.75, 1.4], [0.05, 0.75, 0.05], col('#7a6248'), [0, 0, 0.5]);
  f.box([3.22, 0.46, 1.4], [0.24, 0.12, 0.04], col('#70747a'), [0, 0, 0.5]);
  f.wall(0, -D, W, 0.08, H);
  f.wall(-W, 0, 0.08, D, H);
  f.wall(W, 0, 0.08, D, H);
  f.wall((-W - 0.05) / 2 + 0, D, (W - 0.05) / 2, 0.08, H);
  f.wall((W + 1.05) / 2, D, (W - 1.05) / 2, 0.08, H);
}

/** A dead tree with bare, crooked branches. */
function deadTree(f, x, z, s) {
  const y = f.ground(x, z);
  const bark = col('#4b443c');
  f.add(new THREE.CylinderGeometry(0.12 * s, 0.3 * s, 4 * s, 7), [x, y + 1.9 * s, z], [0.05, 0, 0.07], bark);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.3;
    const up = 1.7 + (i % 5) * 0.55;
    const len = (1.7 - (i % 5) * 0.2) * s;
    const tilt = 0.75 + R(i, 20) * 0.5;
    const m = new THREE.Matrix4().makeTranslation(x, y + up * s, z);
    m.multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeRotationZ(tilt));
    const put = (g, k) => f.b.addGeometry(g, f.m.clone().multiply(m).multiply(k), bark);
    put(new THREE.CylinderGeometry(0.025 * s, 0.075 * s, len, 5), new THREE.Matrix4().makeTranslation(0, len / 2, 0));
    // Each one forks.
    for (const q of [-0.7, 0.5]) put(new THREE.CylinderGeometry(0.008 * s, 0.03 * s, len * 0.6, 4), new THREE.Matrix4().makeTranslation(0, len * 0.82, 0).multiply(new THREE.Matrix4().makeRotationZ(q)).multiply(new THREE.Matrix4().makeTranslation(0, len * 0.3, 0)));
  }
  f.post(x, z, 0.3 * s, 4);
}

/** Old graves: leaning stones without names behind a low wall that has fallen down. */
function graves(f) {
  const stone = ['#8b887d', '#7a776d', '#97938a'].map((h) => col(h));
  let i = 0;
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 4; k++, i++) {
      if (i === 5) continue;
      const x = -3.6 + k * 2.4 + (R(i, 30) - 0.5) * 0.5;
      const z = -3.4 + r * 3 + (R(i, 31) - 0.5) * 0.6;
      const y = f.ground(x, z);
      const h = 0.7 + R(i, 32) * 0.5;
      const lean = [(R(i, 33) - 0.5) * 0.5, (R(i, 34) - 0.5) * 0.4, (R(i, 35) - 0.5) * 0.45];
      f.box([x, y + h / 2 - 0.1, z], [0.58, h, 0.13], stone[i % 3], lean);
      f.add(new THREE.CylinderGeometry(0.29, 0.29, 0.13, 10, 1, false, 0, Math.PI), [x + Math.sin(-lean[2]) * h * 0.9, y + h * 0.88, z + Math.sin(lean[0]) * h * 0.9], [Math.PI / 2, -Math.PI / 2 - lean[2], 0, 'ZYX'], stone[i % 3]);
      // The mound in front.
      f.add(new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), [x, y - 0.22, z + 1.05], null, col('#5a5138'), null);
      f.wall(x, z, 0.3, 0.1, h, 'concrete');
    }
  }
  for (let a = 0; a < 26; a++) {
    if (a > 5 && a < 9) continue; // the way in
    const t = (a / 26) * Math.PI * 2;
    const x = Math.sin(t) * 7.4;
    const z = Math.cos(t) * 7;
    const s = 0.3 + R(a, 40) * 0.25;
    f.add(new THREE.DodecahedronGeometry(s, 0), [x, f.ground(x, z) + s * 0.45, z], [a, a * 2, 0], stone[a % 3]);
    if (a % 3) f.add(new THREE.DodecahedronGeometry(s * 0.7, 0), [x * 0.99, f.ground(x, z) + s * 1.35, z * 0.99], [a * 3, a, 0], stone[(a + 1) % 3]);
  }
  deadTree(f, 4.6, -5.2, 1.25);
}

/** A cave: a black mouth between boulders, bones before it. */
function cave(f) {
  const rock = ['#6f6a62', '#5d5952', '#7d776d', '#4f4b45'].map((h) => col(h));
  const mouth = (a, r) => [Math.cos(a) * r * 1.25, Math.sin(a) * r];
  const shapes = [11, 12, 13].map((n) => boulder(n, '#ffffff', 4));
  const put = (x, y, z, s, i) => f.add(shapes[i % 3].clone().scale(s, s, s), [x, y - 0.3 * s, z], [(R(i, 60) - 0.5) * 0.7, i * 0.7, (R(i, 61) - 0.5) * 0.7], rock[i % 4], null, f.rocks);
  let i = 0;
  // The arch, in three rows from front to back, and what lies round it.
  for (let d = 0; d < 3; d++) {
    for (let k = 0; k <= 8; k++, i++) {
      const [x, y] = mouth((k / 8) * Math.PI, 2.9 + d * 0.25 + R(i, 50) * 0.3);
      put(x, y - 0.3, -d * 1.7 - R(i, 51) * 0.4, 1.05 + R(i, 52) * 0.5, i);
    }
  }
  for (let k = 0; k < 16; k++, i++) {
    const a = (k / 16) * Math.PI;
    const r = 4.8 + R(k, 53) * 1.6;
    put(Math.cos(a) * r * 1.15, Math.sin(a) * r * 0.62 - 0.4, -2.6 - R(k, 54) * 2.6, 1.5 + R(k, 55), i);
  }
  // Darkness inside.
  f.box([0, 1.6, -4.4], [6.4, 4.4, 0.2], DARK);
  for (const s of [-1, 1]) f.box([s * 2.7, 1.5, -2.7], [0.2, 4.2, 3.6], DARK, [0, s * 0.12, 0]);
  f.box([0, 3.1, -2.8], [5.6, 0.2, 3.6], DARK);
  f.box([0, 0.03, -3.0], [5.2, 0.08, 3.2], col('#1d1915'));
  // Ribs, a skull and long bones.
  const bone = col('#cfc6ae');
  for (let k = 0; k < 5; k++) f.add(new THREE.TorusGeometry(0.34 - k * 0.025, 0.022, 4, 8, Math.PI), [1.9 + k * 0.17, 0.02, 2.3], [0, Math.PI / 2, 0], bone);
  f.box([2.25, 0.05, 2.3], [0.9, 0.05, 0.05], bone);
  f.add(new THREE.DodecahedronGeometry(0.17, 0), [1.45, 0.13, 2.35], null, bone);
  f.box([1.24, 0.09, 2.38], [0.24, 0.09, 0.12], bone);
  for (const [x, z, r] of [[-1.6, 1.8, 0.7], [-1.2, 2.2, 2.0], [0.6, 3.1, 1.2]]) f.add(new THREE.CylinderGeometry(0.035, 0.045, 0.55, 5), [x, f.ground(x, z) + 0.05, z], [Math.PI / 2, 0, r], bone);
  f.wall(-3.6, -2.4, 1.1, 2.6, 4, 'concrete');
  f.wall(3.6, -2.4, 1.1, 2.6, 4, 'concrete');
  f.wall(0, -5.2, 5.4, 0.9, 5, 'concrete');
}

/** The charcoal burners' camp: earth-covered kilns gone cold, stacked wood, a cart without its horse. */
function camp(f) {
  const ash = ['#2f2b28', '#3a3531', '#262321'].map((h) => col(h));
  for (const [x, z, s] of [[-3.4, -2.6, 1.5], [1.6, -4.4, 1.25]]) {
    const y = f.ground(x, z);
    f.add(new THREE.ConeGeometry(s * 1.35, s * 1.5, 11, 3), [x, y + s * 0.7, z], null, null, (p, q, r, n) => ash[n % 3]);
    f.post(x, z, s * 1.05, s * 1.3, 'soil');
  }
  for (let k = 0; k < 18; k++) {
    const row = k < 7 ? 0 : k < 13 ? 1 : 2;
    const n = k - [0, 7, 13][row];
    f.add(new THREE.CylinderGeometry(0.15, 0.16, 2.0, 7), [4.1, f.ground(4.1, 0) + 0.12 + row * 0.27, -0.95 + n * 0.32 + row * 0.16], [0, 0, Math.PI / 2], k % 3 ? col('#6d5744') : col('#59483a'));
  }
  f.wall(4.1, 0, 1, 1.15, 0.9);
  // The cart.
  const wood = col('#6e5b46');
  f.box([-2.4, 0.85, 3.0], [2.6, 0.1, 1.3], wood, [0, 0.35, 0.16]);
  for (const s of [-1, 1]) f.box([-2.4 + s * 0.22, 1.05, 3.0 + s * 0.62], [2.6, 0.32, 0.06], wood, [0, 0.35, 0.16]);
  for (const s of [-1, 1]) f.add(new THREE.TorusGeometry(0.55, 0.06, 5, 12), [-2.5 + s * 0.27, 0.55, 3.0 + s * 0.78], [0, 0.35, 0], col('#4a3d30'));
  f.wall(-2.4, 3, 1.3, 0.75, 1.2);
}

/** How each is built and turned; hut and camp stand at the back, so that a car can turn round in front. */
const BUILD = { hut: [hut, 2.4, -2, 3.2], graves: [graves, 2.7], cave: [cave, -0.75], camp: [camp, 1.2, -4, 0.8] };

/** Signposts: [x, z, [place, x, z to point to], ...]. */
export const POSTS = [
  [597, -58, ['camp', 574, -98]],
  [676, -127, ['spring', 664, -168], ['cave', 690, -206]],
  [743, -157, ['cave', 774, -186]],
  [629, -97, ['hut', 654, -52]],
  [654, 189, ['hut', 638, 122], ['graves', 632, 236]],
  [545, 211, ['graves', 554, 240]],
  [753, 226, ['plane', 742, 256]],
  [809, 175, ['plane', 834, 214]],
  [694, 21, ['hut', 698, 62]],
];

/** The spot nearest to a point that is clear of road and tracks, with the board. */
export function roadside(x0, z0) {
  for (let r = 0; r < 14; r += 0.5) {
    for (let k = 0; k < 24; k++) {
      const x = x0 + Math.sin((k / 24) * Math.PI * 2) * r;
      const z = z0 + Math.cos((k / 24) * Math.PI * 2) * r;
      if (forestRoadDistance(x, z) > ROAD_HALF + 1.3 && trackDistance(x, z) > TRACK_HALF + 1.3) return [x, z];
    }
  }
  return [x0, z0];
}

/** Boards that point the way, their names on both sides (S: a builder with the texture of the signs). */
function signposts(b, S, physics) {
  const wood = col('#6b4a30');
  const white = col('#ffffff');
  for (const [px, pz, ...boards] of POSTS) {
    const [x, z] = roadside(px, pz);
    const y = forestHeight(x, z);
    b.box(x, y + 1.15, z, 0.13, 2.5, 0.13, wood);
    physics.addStatic(makeCircle(x, z, 0.12, y, y + 2.4, 'prop')).mat = 'wood';
    boards.forEach(([place, tx, tz], i) => {
      const uv = signUV(`way_${place}`);
      const h = 0.3;
      const w = h * uv.aspect;
      const l = Math.hypot(tx - x, tz - z);
      const d = [(tx - x) / l, (tz - z) / l];
      const n = [-d[1], d[0]];
      const yb = y + 2.05 - i * 0.38;
      const p = (k, s, dy) => [x + d[0] * k + n[0] * s * 0.045, yb + dy, z + d[1] * k + n[1] * s * 0.045];
      b.box(x + d[0] * (0.1 + w / 2), yb + h / 2, z + d[1] * (0.1 + w / 2), 0.07, h, w, wood, { rotY: Math.atan2(d[0], d[1]) });
      // (The tip.)
      const tip = p(0.1 + w + 0.17, 0, h / 2);
      for (const s of [-1, 1]) {
        const a = p(0.1 + w, s, 0);
        const c = p(0.1 + w, s, h);
        if (s > 0) b.tri(c, tip, a, wood);
        else b.tri(a, tip, c, wood);
        const [q, r] = s > 0 ? [0.1 + w, 0.1] : [0.1, 0.1 + w];
        S.quad(p(q, s, 0), p(r, s, 0), p(r, s, h), p(q, s, h), white, [[uv.u0, uv.v0], [uv.u1, uv.v0], [uv.u1, uv.v1], [uv.u0, uv.v1]]);
      }
    });
  }
}

/** Everything that does not move, into the forest's own mesh (b), that of its signs (S) and that of its rocks. */
export function buildHaunts(b, S, physics, rocks) {
  for (const { id, x, z } of HAUNTS) {
    const [make, h, dx = 0, dz = 0] = BUILD[id];
    make(new Frame(b, physics, x + dx, z + dz, h, rocks));
  }
  signposts(b, S, physics);
}

/** Where the fires burn at night: nothing that lives in the forest comes near them. */
export const FIRES = CLEARINGS.map((c) => ({ x: c.x + 2, z: c.z }));

/** The flames and the light they throw on the ground. */
export class Fires {
  constructor(group, glowMap, poolFrom) {
    // Three tongues one behind the other, always turned to the viewer.
    const g = new THREE.BufferGeometry();
    const card = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 0], [0.5, 1], [-0.5, 1]];
    const cards = [[-0.2, 0.95, 0.75, 0.13, 0.17], [0.2, 0.9, 0.95, -0.03, 0.61], [0, 1.15, 1.35, 0.06, 0.37]]; // x, width, height, depth, seed
    g.setAttribute('position', new THREE.Float32BufferAttribute(cards.flatMap(([x, w, h, z]) => card.flatMap(([u, v]) => [x + u * w, v * h, z])), 3));
    g.setAttribute('aFlame', new THREE.Float32BufferAttribute(cards.flatMap((c) => card.flatMap(([u, v]) => [u * 2.2, v, c[4]])), 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.2);
    this.t = { value: 0 };
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: this.t },
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 aFlame;
varying vec3 vF;
void main() {
  vF = aFlame;
  vec4 mv = modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0);
  mv.x += position.x;
  mv.z -= position.z;
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: `uniform float uT;
varying vec3 vF;
${FLAME_GLSL}
void main() {
  vec4 f = fmTongue(vF.xy, vF.z, uT * 0.8, 0.0);
  if (f.a < 0.01) discard;
  gl_FragColor = vec4(f.rgb * f.a, f.a * 0.6);
}`,
    });
    this.poolFrom = poolFrom;
    const pool = new THREE.PlaneGeometry(13, 13);
    pool.rotateX(-Math.PI / 2);
    this.light = new THREE.MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xff7a26, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.all = FIRES.map((f) => {
      const y = forestHeight(f.x, f.z);
      const flame = new THREE.Mesh(g, this.mat);
      flame.position.set(f.x, y + 0.08, f.z);
      const p = pool.clone();
      // The light lies on the slope.
      const P = p.attributes.position;
      for (let i = 0; i < P.count; i++) P.setY(i, forestHeight(f.x + P.getX(i), f.z + P.getZ(i)) - y + 0.06);
      const spot = new THREE.Mesh(p, this.light);
      spot.position.set(f.x, y, f.z);
      for (const m of [flame, spot]) {
        m.visible = false;
        group.add(m);
      }
      return { ...f, flame, spot };
    });
  }

  update(time, night, cam) {
    this.t.value = time;
    this.lit = night > 0.35;
    this.light.opacity = 0.5 + 0.06 * Math.sin(time * 9) + 0.05 * Math.sin(time * 13.7);
    for (const f of this.all) {
      const d = Math.hypot(cam.x - f.x, cam.z - f.z);
      f.flame.visible = this.lit && d < 110;
      f.spot.visible = f.flame.visible && d > this.poolFrom.value; // (nearer, the light map has it)
    }
  }
}

