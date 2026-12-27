import * as THREE from 'three';
import { HOUSES, show } from '../fx/Mirror.js';
import { MeshBuilder } from './MeshBuilder.js';
import { WORLD } from './CityLayout.js';

// Loads the city's geometry in pieces. The builder functions run once for everything at start-up in
// "data" mode (colliders, props and lights only: cheap), and again for one chunk at a time, as the
// camera comes near, to make its meshes. Far chunks are thrown away.

export const CHUNK = 120;
const FACADE = { atlas: 4, seed: 1 };

/** The kinds of mesh in a chunk: material, vertex layout, shadows; near: only close by (a number: that part of the distance); fog: not drawn beyond the fog; mirror: seen in wet streets. */
const LAYERS = [
  { key: 'ground', mat: 'ground', make: () => new MeshBuilder({ uv: true }), receive: true },
  { key: 'paver', mat: 'paver', make: () => new MeshBuilder({ uv: true }), receive: true, fog: true },
  { key: 'markings', mat: 'markings', make: () => new MeshBuilder(), receive: true, near: true },
  { key: 'sand', mat: 'ground', make: () => new MeshBuilder({ uv: true }), receive: true },
  { key: 'buildings', mat: 'buildings', mirror: true, make: () => new MeshBuilder({ uv: true, extra: FACADE }), receive: true, cast: true },
  { key: 'marble', mat: 'marble', mirror: true, make: () => new MeshBuilder({ uv: true, extra: { glow: 1 } }), receive: true, cast: true },
  { key: 'details', mat: 'props', make: () => new MeshBuilder(), receive: true, cast: true, near: true },
  // Small things by the shops and on the roofs: many triangles, so no shadows and only close by.
  { key: 'goods', mat: 'props', make: () => new MeshBuilder(), receive: true, near: 0.6 },
  { key: 'neon', mat: 'neon', mirror: true, make: () => new MeshBuilder(), fog: true },
  { key: 'signs', mat: 'signs', mirror: true, make: () => new MeshBuilder({ uv: true }), near: true },
];

export function newBuilders() {
  const out = {};
  for (const l of LAYERS) out[l.key] = l.make();
  return out;
}

/** Takes the place of a MeshBuilder while only data is collected. */
class NoMesh {
  get vertexCount() {
    return 0;
  }
}
for (const k of ['_vert', 'tri', 'triN', 'quad', 'flat', 'poly', 'ring', 'box', 'boxMinMax', 'addGeometry', 'cylinder']) NoMesh.prototype[k] = () => {};
const NONE = new NoMesh();
export const noBuilders = Object.fromEntries(LAYERS.map((l) => [l.key, NONE]));

function disposeArray() {
  this.array = null; // the copy on the graphics card is enough
}

/** Turns finished builders into meshes. Returns [{ m, near, cast }]. */
export function makeMeshes(builders, mats, group, shadows, keys = null) {
  const out = [];
  for (const l of LAYERS) {
    if (keys && !keys.includes(l.key)) continue;
    const b = builders[l.key];
    if (!b || !b.vertexCount) continue;
    const g = b.build();
    for (const k in g.attributes) g.attributes[k].onUpload(disposeArray);
    const m = new THREE.Mesh(g, mats[l.mat]);
    m.receiveShadow = !!l.receive;
    m.castShadow = !!l.cast && shadows;
    if (l.mirror) show(m, HOUSES);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    group.add(m);
    out.push({ m, near: l.near === true ? 1 : l.near || 0, fog: !!l.fog, cast: !!l.cast });
  }
  return out;
}

const EMPTY = 0;
const BUILDING = 1;
const READY = 2;

export class ChunkStream {
  constructor(city, group, mats) {
    this.city = city;
    this.group = group;
    this.mats = mats;
    this.shadows = false;
    this.nx = Math.ceil((WORLD.x1 - WORLD.x0) / CHUNK);
    this.nz = Math.ceil((WORLD.z1 - WORLD.z0) / CHUNK);
    this.chunks = [];
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        this.chunks.push({ i, j, jobs: [], x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, state: EMPTY, next: 0, layer: 0, builders: null, meshes: [], d: 1e9 });
      }
    }
    this.built = 0; // chunks made so far (for tests)
    this.worst = 0; // longest single step (ms)
  }

  /** The rectangle of the chunk that owns (x, z). */
  static cell(x, z) {
    const i = Math.max(0, Math.min(Math.ceil((WORLD.x1 - WORLD.x0) / CHUNK) - 1, Math.floor((x - WORLD.x0) / CHUNK)));
    const j = Math.max(0, Math.min(Math.ceil((WORLD.z1 - WORLD.z0) / CHUNK) - 1, Math.floor((z - WORLD.z0) / CHUNK)));
    return { i, j };
  }

  /** job = { fn, s, box: [x0, z0, x1, z1] }: filed under the chunk that holds its middle. */
  add(job) {
    const [x0, z0, x1, z1] = job.box;
    const { i, j } = ChunkStream.cell((x0 + x1) / 2, (z0 + z1) / 2);
    const c = this.chunks[i + j * this.nx];
    c.jobs.push(job);
    c.x0 = Math.min(c.x0, x0);
    c.x1 = Math.max(c.x1, x1);
    c.z0 = Math.min(c.z0, z0);
    c.z1 = Math.max(c.z1, z1);
  }

  /** One small piece of work on a chunk. Returns true when the chunk is complete. */
  step(c) {
    const t = performance.now();
    if (c.state === EMPTY) {
      c.state = BUILDING;
      c.next = 0;
      c.layer = 0;
      c.builders = newBuilders();
    }
    if (c.next < c.jobs.length) {
      this.city.replay(c.jobs[c.next++], c.builders);
    } else if (c.layer < LAYERS.length) {
      const key = LAYERS[c.layer++].key;
      for (const e of makeMeshes(c.builders, this.mats, this.group, this.shadows, [key])) {
        e.m.visible = false;
        c.meshes.push(e);
      }
      c.builders[key] = null;
    } else {
      c.state = READY;
      c.builders = null;
      this.built++;
      for (const e of c.meshes) e.m.visible = true;
    }
    this.worst = Math.max(this.worst, performance.now() - t);
    return c.state === READY;
  }

  drop(c) {
    for (const e of c.meshes) {
      this.group.remove(e.m);
      e.m.geometry.dispose();
    }
    c.meshes = [];
    c.builders = null;
    c.state = EMPTY;
  }

  /** Load what is within `radius` of the camera, a little every frame; drop what is far behind. */
  update(x, z, radius, detail, fog = radius) {
    let next = null;
    for (const c of this.chunks) {
      if (!c.jobs.length) continue;
      c.d = Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));
      if (c.d > radius + 45) {
        if (c.state !== EMPTY) this.drop(c);
        continue;
      }
      if (c.state === READY) {
        for (const e of c.meshes) {
          if (e.near) e.m.visible = c.d < detail * e.near;
          else if (e.fog) e.m.visible = c.d < fog;
        }
        continue;
      }
      // Right here and still missing (a jump across town): finish it now.
      if (c.d < 45) while (!this.step(c));
      else if ((c.state === BUILDING || c.d < radius) && (!next || c.d < next.d)) next = c;
    }
    if (!next) return;
    const budget = next.d < radius * 0.6 ? 7 : 2.5;
    const t = performance.now();
    do {
      if (this.step(next)) break;
    } while (performance.now() - t < budget);
  }

  /** Load everything in range at once (behind the loading screen). */
  *loadAll(x, z, radius) {
    for (const c of this.chunks) {
      if (!c.jobs.length || c.state === READY) continue;
      if (Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1)) > radius) continue;
      while (!this.step(c));
      yield;
    }
  }

  setShadows(on) {
    this.shadows = on;
    for (const c of this.chunks) for (const e of c.meshes) e.m.castShadow = e.cast && on;
  }
}
