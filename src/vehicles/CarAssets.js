import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// The modelled cars (built by tools/cars from photographs and measurements of the real ones).
// assets/cars/cars.glb holds all of them as they look from some way off and from afar, with their
// wheels, and is there before the first car; assets/cars/<name>.glb holds one in full detail and is
// fetched when the player comes close (FineCars.js). A car without a file here keeps the body that
// VehicleModels.js builds.

/** Which car (file) each model is. */
export const CAR_FILES = { rakhsh: 'soren', dena: 'dena', taxi: 'samand-taxi', interceptor: 'samand-police', kohan: 'paykan', cab: 'paykan-taxi', arya: 'p405', pars: 'pars', vanet: 'nissan', nasim: 'nasim', c131: 'pride131', c206: 'p206', c207: 'p207', pico: 'renault5', tidal: 'patrol', hauler: 'hilux', parcel: 'sprinter', sable: 'hyundai', brawler: 'mustang', vortex: 'p911' };
/** The same for the motorcycles, whose far bodies are in assets/cars/bikes.glb (built by tools/cars/export_bike.py). */
export const BIKE_FILES = { peyk: 'cg125', parvaneh: 'ch80', sahra: 'xr250', tondbad: 'r6', gasht: 'xr250-police' };

let PACK = null; // { cars: name -> { wheels, info }, parts: 'name/lod/part' -> geometry }
let loading = null;

/** The file's bytes: inline in the one-file build, else from the server. */
async function bytes(name) {
  const inline = globalThis.__NC_CARS?.[name];
  if (inline) return Uint8Array.from(atob(inline), (c) => c.charCodeAt(0)).buffer;
  const res = await fetch(`assets/cars/${name}.glb`);
  if (!res.ok) throw new Error(`${name}.glb ${res.status}`);
  return res.arrayBuffer();
}

/** Parses a file of tools/cars/pack.mjs: { extras, parts: name -> geometry }. */
export async function readCars(buf) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buf, '');
  const parts = new Map();
  for (const node of gltf.scene.children) {
    const g = node.geometry;
    // (GLTFLoader takes the slashes out of node names: the mesh keeps its own in the file.)
    const at = gltf.parser.associations.get(node)?.meshes;
    parts.set(gltf.parser.json.meshes[at].name, geometry(g, node.scale.x));
  }
  return { extras: gltf.parser.json.extras, parts };
}

/** As the car shader wants it: the paint marked by a negative red, the kind of surface in aSurf. */
function geometry(src, scale) {
  const n = src.attributes.position.count;
  const P = new Float32Array(n * 3);
  const C = new Float32Array(n * 3);
  const S = new Float32Array(n);
  const N = new Int16Array(n * 4);
  const p = src.attributes.position;
  const q = src.attributes.normal;
  const t = src.attributes._tint;
  for (let i = 0; i < n; i++) {
    P[i * 3] = p.getX(i) * scale;
    P[i * 3 + 1] = p.getY(i) * scale;
    P[i * 3 + 2] = p.getZ(i) * scale;
    N[i * 4] = Math.round(q.getX(i) * 32767);
    N[i * 4 + 1] = Math.round(q.getY(i) * 32767);
    N[i * 4 + 2] = Math.round(q.getZ(i) * 32767);
    const k = t.getW(i);
    const paint = k >= 16;
    S[i] = k & 15;
    for (let j = 0; j < 3; j++) {
      const v = t.getComponent(i, j) / 255;
      C[i * 3 + j] = paint ? -v * v : v * v;
    }
  }
  return build(P, N, C, S, src.index.array);
}

function build(P, N, C, S, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', N instanceof Int16Array ? new THREE.BufferAttribute(N, 4, true) : new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aSurf', new THREE.BufferAttribute(S, 1));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}

/** Several geometries in one, each { geo, move, flip } (flip: its mirror image in the middle of the car, then moved). */
function join(list) {
  let nv = 0;
  let ni = 0;
  for (const { geo } of list) {
    nv += geo.attributes.position.count;
    ni += geo.index ? geo.index.count : geo.attributes.position.count;
  }
  const P = new Float32Array(nv * 3);
  const N = new Int16Array(nv * 4);
  const C = new Float32Array(nv * 3);
  const S = new Float32Array(nv);
  const I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni);
  let v = 0;
  let k = 0;
  const ends = [];
  for (const { geo, move = [0, 0, 0], flip = false } of list) {
    const { position: p, normal: n, color: c, aSurf: s } = geo.attributes;
    const f = flip ? -1 : 1;
    for (let i = 0; i < p.count; i++) {
      const o = v + i;
      P[o * 3] = p.getX(i) * f + move[0];
      P[o * 3 + 1] = p.getY(i) + move[1];
      P[o * 3 + 2] = p.getZ(i) + move[2];
      N[o * 4] = Math.round(n.getX(i) * f * 32767);
      N[o * 4 + 1] = Math.round(n.getY(i) * 32767);
      N[o * 4 + 2] = Math.round(n.getZ(i) * 32767);
      C[o * 3] = c.getX(i);
      C[o * 3 + 1] = c.getY(i);
      C[o * 3 + 2] = c.getZ(i);
      S[o] = s.getX(i);
    }
    const m = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < m; i += 3) for (let j = 0; j < 3; j++) I[k + i + j] = v + (geo.index ? geo.index.array[i + (flip ? 2 - j : j)] : i + (flip ? 2 - j : j));
    v += p.count;
    k += m;
    ends.push(k);
  }
  return { geo: build(P, N, C, S, I), ends };
}

export function loadCarPack() {
  return (loading ||= (async () => {
    try {
      setCarPack(...(await Promise.all(['cars', 'bikes'].map(async (n) => readCars(await bytes(n))))));
    } catch (e) {
      console.warn('[cars] modelled bodies unavailable, building plain ones:', e);
    }
    return PACK;
  })());
}

/** For the tests: a pack read elsewhere. */
export const setCarPack = (...packs) => (PACK = packs[0] && { cars: Object.assign({}, ...packs.map((p) => p.extras.cars)), parts: new Map(packs.flatMap((p) => [...p.parts])) });

/** What the pack knows of a model: { name, wheels, info }, or null. */
export function packed(model) {
  const name = CAR_FILES[model] || BIKE_FILES[model];
  const car = name && PACK?.cars[name];
  return car ? { name, ...car } : null;
}

/** The outer skin of a modelled car, sounded along an axis: from the left (0) at (z, y), from above (1) at (z, x). */
function sound(car, axis, parts, keep) {
  const o = axis ? 0 : 1; // the other coordinate, besides z
  const tris = [];
  const m = car.info.mirror; // (the door mirrors do not count: x, y, z from … to)
  for (const k of parts) {
    const g = PACK.parts.get(`${car.name}/1/${k}`);
    const p = g.attributes.position.array;
    const I = g.index.array;
    for (let i = 0; i < I.length; i += 3) {
      const t = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3];
      if (m && t.every((v) => m.every(([a, b], j) => p[v + j] > a && p[v + j] < b))) continue;
      if (axis && t.every((v) => p[v + 1] > car.info.H + 0.004)) continue; // (nor what is carried over the roof)
      if (t.every((v) => p[v + axis] > keep)) tris.push(t.flatMap((v) => [p[v + axis], p[v + o], p[v + 2]]));
    }
  }
  return (z, y) => {
    let best = null;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of tris) {
      const d = (by - cy) * (az - cz) + (cz - bz) * (ay - cy);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((by - cy) * (z - cz) + (cz - bz) * (y - cy)) / d;
      const v = ((cy - ay) * (z - cz) + (az - cz) * (y - cy)) / d;
      if (u < -1e-3 || v < -1e-3 || u + v > 1.002) continue;
      const x = u * ax + v * bx + (1 - u - v) * cx;
      if (best === null || x > best) best = x;
    }
    return best;
  };
}

/** How far out its side stands at (z, y), and how high its roof is over (z, x). */
export const sideOf = (car) => sound(car, 0, ['door', 'body', 'pane', 'glass'], 0.4);
export const roofOf = (car) => sound(car, 1, ['body', 'door', 'glass'], 1.05);
/** The same, bonnet and window sills too. */
export const topOf = (car) => sound(car, 1, ['body', 'door', 'glass', 'pane'], 0.75);

const SHARED = ['lights', 'brake', 'reverse', 'blink', 'glare'];

/**
 * A skin as VehicleModels.skinOf gives it, from modelled parts. inside.room: the inside of the car (floor,
 * walls, bulkheads), which is a part of the body; card: the inner face of the door.
 */
function skinFrom(get, { info }, inside) {
  const [hx, hz] = info.hinge;
  const door = inside ? join([{ geo: get('door') }, { geo: inside.card }]).geo : get('door');
  const pane = get('pane');
  const solid = [{ geo: get('body') }, ...(inside ? [{ geo: inside.room }] : []), { geo: door, flip: true }];
  const { geo: body, ends } = join(solid);
  const out = {
    body,
    shut: ends[ends.length - 2],
    glass: join([{ geo: get('glass') }, { geo: pane }, { geo: pane, flip: true }]).geo,
    glassOpen: join([{ geo: get('glass') }, { geo: pane }]).geo,
    pane: join([{ geo: pane, flip: true, move: [hx, 0, -hz] }]).geo,
    door: join([{ geo: door, move: [-hx, 0, -hz] }]).geo,
    hingeX: hx,
  };
  for (const k of SHARED) out[k] = get(k);
  return out;
}

export const packSkin1 = (car, inside) => skinFrom((k) => PACK.parts.get(`${car.name}/1/${k}`), car, inside);
export const packFar = (car) => PACK.parts.get(`${car.name}/2/far`);
/** The two halves of the light bar of a patrol car: [red, blue], or null. */
export const packBar = (car) => (PACK.parts.has(`${car.name}/1/barred`) ? ['barred', 'barblue'].map((k) => PACK.parts.get(`${car.name}/1/${k}`)) : null);
/** [near, far, close by] wheels of a car. */
export const packWheels = (name, part = 'wheel') => [1, 2, 0].map((l) => PACK.parts.get(`${name}/${l}/${part}`));
export const packedNames = () => Object.keys(PACK?.cars || {});
/** Whether its rear wheel is another than its front one (the motorcycles'). */
export const twoWheels = (name) => PACK.parts.has(`${name}/1/wheelr`);

/** The car in full detail (a promise of a skin). */
export async function loadFineCar(model, inside) {
  const car = packed(model);
  const { parts } = await readCars(await bytes(car.name));
  return skinFrom((k) => parts.get(`${car.name}/0/${k}`), car, inside);
}

const BIKE_PARTS = ['body', 'fork', 'lens', 'glass', 'forkglass', 'brake', 'blink', 'stand', 'barred', 'barblue'];
const bikeSkin = (get) => ({ bike: true, ...Object.fromEntries(BIKE_PARTS.map((k) => [k, get(k) || null])) });

/** A modelled motorcycle from some way off: its parts (see tools/cars/bikekit.py), null for those it has not. */
export const packBike = (car) => bikeSkin((k) => PACK.parts.get(`${car.name}/1/${k}`));

/** The motorcycle in full detail (a promise of the same). */
export async function loadFineBike(model) {
  const { name } = packed(model);
  const { parts } = await readCars(await bytes(name));
  return bikeSkin((k) => parts.get(`${name}/0/${k}`));
}
