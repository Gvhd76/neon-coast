import * as THREE from 'three';
import { applyLook, createCharacterMesh, policeAppearance, randomAppearance } from '../entities/CharacterModel.js';
import { CharacterAnimator } from '../entities/CharacterAnimator.js';
import { rideFeet } from '../entities/RidePose.js';
import { RNG } from '../core/math.js';

// Riders of the traffic's motorcycles and drivers of its cars: real characters put in their pose
// once and frozen into plain meshes, so nobody has to be moved bone by bone.

const LOOKS_PER_BIKE = 3;
const HELMETS = ['#f2f2f2', '#1a1b1e', '#b3122e', '#1d3557', '#ffb703', '#2b6e5e'];
const looks = new Map(); // model -> looks
const baked = new Map();
let doll = null;

function makeLooks(model) {
  const rng = new RNG(311 + model.length * 17 + model.charCodeAt(0));
  const r = () => rng.next();
  const p = (a) => a[Math.floor(r() * a.length)];
  return Array.from({ length: LOOKS_PER_BIKE }, (_, i) => {
    if (model === 'gasht') return { ...policeAppearance(r), hat: 'helmet', hatColor: '#f4f6f7', glasses: null, hairStyle: 'buzz', fem: false, height: 1 };
    const l = randomAppearance(r, {}, 'casual');
    l.height = Math.min(1.02, Math.max(0.95, l.height));
    l.heavy = Math.min(l.heavy, 0.3);
    l.acc = [];
    l.bottom = 'jeans';
    l.bottomColor = p(['#23272e', '#1f3657', '#2b4c7e', '#3b3f46']);
    l.glasses = null;
    l.hairColor = p(['#17130f', '#2a1d14', '#3a2a1c']);
    l.hatColor = HELMETS[(i * 2 + model.length) % HELMETS.length];
    l.hat = 'helmet';
    if (model === 'peyk') {
      // The city's couriers and commuters: some with a carrier's box jacket, one bare-headed.
      l.fem = false;
      if (i === 1) l.hat = null;
      if (['long', 'ponytail', 'bun', 'bob'].includes(l.hairStyle)) l.hairStyle = 'short';
      l.jacket = p(['#4b5320', '#3b2a1e', '#2b2d42']);
    } else if (model === 'tondbad') {
      l.jacket = p(['#17181b', '#7d1d2b', '#1d3557']);
      l.shoes = 'boots';
      l.shoeColor = '#141414';
    } else if (model === 'sahra') {
      l.top = 'hoodie';
      l.topColor = p(['#d9480f', '#1d3557', '#2b6e5e']);
      l.shoes = 'boots';
      l.shoeColor = '#e8e8e4';
    }
    if (l.jacket) l.top = 'tee';
    l.sleeves = 'long';
    return l;
  });
}

export function riderLook(model, idx) {
  if (!looks.has(model)) looks.set(model, makeLooks(model));
  const l = looks.get(model);
  return l[idx % l.length];
}

/** Rider mesh in the bike's frame. stop: one foot on the ground; far: the light model. */
export function riderGeometry(model, info, idx, stop, far) {
  const i = idx % LOOKS_PER_BIKE;
  const key = `${model}|${i}|${stop ? 1 : 0}|${far ? 1 : 0}`;
  let g = baked.get(key);
  if (!g) baked.set(key, (g = bake(riderLook(model, i), info, stop, far ? 1 : 0)));
  return g;
}

/** Build every rider while the game loads. */
export function warmRiders(models, infoOf) {
  for (const m of models) for (let i = 0; i < LOOKS_PER_BIKE; i++) for (const [stop, far] of [[false, false], [true, false], [false, true]]) riderGeometry(m, infoOf(m), i, stop, far);
}

// ------------------------------------------------------------------ drivers of cars

const DRIVERS = 3; // different ones per model
const drivers = new Map(); // model -> looks
const seated = new Map();

function makeDrivers(model, police) {
  const rng = new RNG(97 + model.length * 31 + model.charCodeAt(1) * 7);
  const r = () => rng.next();
  return Array.from({ length: DRIVERS }, (_, i) => {
    const l = police ? policeAppearance(r) : randomAppearance(r, { fem: i === 1 }, 'casual');
    // (They fit the seat: it is made for the hero.)
    l.height = Math.min(0.99, Math.max(0.93, l.height));
    l.heavy = Math.min(l.heavy, 0.35);
    l.acc = [];
    if (['sunhat', 'hardhat', 'straw', 'bucket'].includes(l.hat)) l.hat = null;
    return l;
  });
}

export function driverLook(model, idx, police) {
  if (!drivers.has(model)) drivers.set(model, makeDrivers(model, police));
  return drivers.get(model)[idx % DRIVERS];
}

/** Someone at the wheel, in the car's frame. wheel: { at: centre, tilt, r } of the steering wheel. */
export function driverGeometry(model, info, wheel, idx, police) {
  const i = idx % DRIVERS;
  const key = `${model}|${i}`;
  let g = seated.get(key);
  if (!g) {
    const [sx, sy, sz] = info.seat;
    const rim = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), wheel.tilt);
    const grip = (sd) => {
      const a = sd > 0 ? 0.22 : Math.PI - 0.22;
      return new THREE.Vector3(Math.cos(a) * wheel.r, Math.sin(a) * wheel.r, 0).applyQuaternion(rim).add(new THREE.Vector3(wheel.at[0] - sx, wheel.at[1] - sy, wheel.at[2] - sz));
    };
    const s = { mode: 'sit', low: info.sitLow || 0, rim, gripL: grip(1), gripR: grip(-1) };
    seated.set(key, (g = freeze(driverLook(model, i, police), s, info.seat, 1)));
  }
  return g;
}

function bake(look, info, stop, lod) {
  const [, sy, sz] = info.seat;
  const [gx, gy, gz] = info.ride.grip;
  const footL = new THREE.Vector3();
  const footR = new THREE.Vector3();
  rideFeet(info, 1, 1, stop ? 1 : 0, footL, footR);
  for (const f of [footL, footR]) {
    f.y -= sy;
    f.z -= sz;
  }
  return freeze(look, {
    mode: 'ride',
    ride: info.ride,
    footL,
    footR,
    gripL: new THREE.Vector3(gx, gy + 0.02 - sy, gz - sz),
    gripR: new THREE.Vector3(-gx, gy + 0.02 - sy, gz - sz),
  }, [0, sy, sz], lod);
}

/** A person in a pose, as a plain mesh with the seat at `at`. */
function freeze(look, s, [ax, ay, az], lod) {
  if (!doll) {
    const mesh = createCharacterMesh(look, lod);
    doll = { mesh, group: new THREE.Group() };
    doll.group.add(mesh);
  }
  const { mesh, group } = doll;
  applyLook(mesh, look, lod);
  const anim = new CharacterAnimator(mesh);
  group.updateMatrixWorld(true);
  for (let i = 0; i < 14; i++) {
    anim.update(0.06, s);
    group.updateMatrixWorld(true);
  }
  mesh.skeleton.update();
  const src = mesh.geometry;
  const P = src.attributes.position;
  const Nn = src.attributes.normal;
  const SI = src.attributes.skinIndex;
  const SW = src.attributes.skinWeight;
  const n = P.count;
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const M = mesh.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix));
  const v = new THREE.Vector3();
  const t = new THREE.Vector3();
  const o = new THREE.Vector3();
  const m3 = M.map((m) => new THREE.Matrix3().setFromMatrix4(m));
  for (let i = 0; i < n; i++) {
    o.set(0, 0, 0);
    v.fromBufferAttribute(P, i);
    for (let k = 0; k < 4; k++) {
      const w = SW.getComponent(i, k);
      if (w) o.addScaledVector(t.copy(v).applyMatrix4(M[SI.getComponent(i, k)]), w);
    }
    pos[i * 3] = o.x + ax;
    pos[i * 3 + 1] = o.y + ay;
    pos[i * 3 + 2] = o.z + az;
    o.set(0, 0, 0);
    v.fromBufferAttribute(Nn, i);
    for (let k = 0; k < 4; k++) {
      const w = SW.getComponent(i, k);
      if (w) o.addScaledVector(t.copy(v).applyMatrix3(m3[SI.getComponent(i, k)]), w);
    }
    o.normalize().toArray(nrm, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  for (const a of ['color', 'uv', 'stuff', 'tint']) if (src.attributes[a]) g.setAttribute(a, src.attributes[a].clone());
  if (src.index) g.setIndex(src.index.clone());
  g.computeBoundingSphere();
  g.userData.real = src.userData.real;
  return g;
}
