import * as THREE from 'three';
import { MeshBuilder, col } from './MeshBuilder.js';
import { foliage, crownLumps } from './Props.js';
import { signUV } from './Signs.js';
import { makeCircle, makeOBB } from '../physics/Collision.js';
import { outskirts } from './Outskirts.js';
import { ROCK_GLSL } from './Relief.js';
import { FOREST, GRID, MASK, GATES, GATE_HALF, ROAD_HALF, TRACK_HALF, LOOKOUT, CLEARINGS, FOREST_ROAD, wilds, forestHeight, forestRoadDistance, trackDistance, forestTrees } from './Wilds.js';
import { buildHaunts, Fires } from './ForestPlaces.js';
import { FOREST_LOOK as F, LOOK } from '../config/tuning.js';

const TAR = new THREE.Color(LOOK.asphalt).toArray(); // the road up is of the same asphalt as the city's

/**
 * Draws the country east of the city: the ground of the forest in tiles, the mountains as one mesh,
 * and trees and undergrowth as instances of which only those in view are sent to the GPU.
 */
export class Forest {
  constructor(mats, physics, props) {
    this.mats = mats;
    this.physics = physics;
    this.props = props;
    this.group = new THREE.Group();
    this.group.name = 'forest';
    this.haze = { value: 0.45 };
  }

  build(scene) {
    const land = wilds();
    const mat = landMaterial(land.mask, this.haze, this.mats.wet, this.mats.rock);
    this.buildGround(land.H, mat);
    this.buildMountains(mat);
    this.buildTrees();
    this.buildUndergrowth();
    this.buildPlaces();
    scene.add(this.group);
  }

  // ---- ground ---------------------------------------------------------------------------------

  buildGround(H, mat) {
    const { nx, nz, cell, x0, z0 } = GRID;
    const at = (i, j) => H[Math.min(nx, Math.max(0, i)) + Math.min(nz, Math.max(0, j)) * (nx + 1)];
    const T = 24; // cells per tile
    this.tiles = [];
    for (let tj = 0; tj < nz; tj += T) {
      for (let ti = 0; ti < nx; ti += T) {
        const w = Math.min(T, nx - ti);
        const h = Math.min(T, nz - tj);
        const pos = new Float32Array((w + 1) * (h + 1) * 3);
        const nor = new Float32Array(pos.length);
        let k = 0;
        for (let j = tj; j <= tj + h; j++) {
          for (let i = ti; i <= ti + w; i++, k += 3) {
            pos[k] = x0 + i * cell;
            pos[k + 1] = at(i, j);
            pos[k + 2] = z0 + j * cell;
            const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell);
            const gz = (at(i, j + 1) - at(i, j - 1)) / (2 * cell);
            const l = Math.hypot(gx, 1, gz);
            nor[k] = -gx / l;
            nor[k + 1] = 1 / l;
            nor[k + 2] = -gz / l;
          }
        }
        const idx = [];
        for (let j = 0; j < h; j++) {
          for (let i = 0; i < w; i++) {
            const a = i + j * (w + 1);
            // The same diagonal as the height map's (see Wilds.js).
            idx.push(a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2);
          }
        }
        const m = this.mesh(pos, nor, idx, mat);
        m.receiveShadow = true;
        this.tiles.push(m);
      }
    }
  }

  mesh(pos, nor, idx, mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.matrixAutoUpdate = false;
    this.group.add(m);
    return m;
  }

  /** One coarse mesh round the city and the forest, in tiles; its inner edge hides under the finer ground. */
  buildMountains(mat) {
    const S = 24;
    const x0 = -2424;
    const z0 = -1416;
    const nx = 160;
    const nz = 114;
    const w = nx + 1;
    const H = new Float32Array(w * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[i + j * w] = outskirts(x0 + i * S, z0 + j * S);
    // In the forest itself the finer ground is what one sees: stay below it.
    const gx1 = GRID.x0 + GRID.nx * GRID.cell;
    const y = (i, j) => {
      const x = x0 + i * S;
      return x > GRID.x0 - 4 && x < gx1 && Math.abs(z0 + j * S) < 392 ? H[i + j * w] - 5 : H[i + j * w];
    };
    this.mountains = [];
    const T = 20;
    for (let tj = 0; tj < nz; tj += T) {
      for (let ti = 0; ti < nx; ti += T) {
        const a = Math.min(T, nx - ti);
        const b = Math.min(T, nz - tj);
        const pos = [];
        const nor = [];
        for (let j = tj; j <= tj + b; j++) {
          for (let i = ti; i <= ti + a; i++) {
            pos.push(x0 + i * S, y(i, j), z0 + j * S);
            const g = (p, q) => Math.max(-2, H[Math.min(nx, Math.max(0, p)) + Math.min(nz, Math.max(0, q)) * w]);
            const gx = (g(i + 1, j) - g(i - 1, j)) / (2 * S);
            const gz = (g(i, j + 1) - g(i, j - 1)) / (2 * S);
            const l = Math.hypot(gx, 1, gz);
            nor.push(-gx / l, 1 / l, -gz / l);
          }
        }
        const idx = [];
        for (let j = 0; j < b; j++) {
          for (let i = 0; i < a; i++) {
            const xa = x0 + (ti + i) * S;
            const za = z0 + (tj + j) * S;
            // Nothing under the forest or the city.
            if (xa > GRID.x0 && xa + S < gx1 - S && za > -392 + S && za + S < 392 - S) continue;
            const c = i + j * (a + 1);
            const q = [c, c + 1, c + a + 1, c + a + 2];
            if (q.every((k) => pos[k * 3 + 1] < -0.3)) continue;
            idx.push(c, c + a + 1, c + 1, c + 1, c + a + 1, c + a + 2);
          }
        }
        if (!idx.length) continue;
        const m = this.mesh(new Float32Array(pos), new Float32Array(nor), idx, mat);
        m.name = 'mountains';
        this.mountains.push(m);
      }
    }
  }

  // ---- trees ------------------------------------------------------------------------------------

  buildTrees() {
    const trees = forestTrees();
    const S = 32; // cell size
    const n = Math.ceil((GRID.nx * GRID.cell) / S);
    const cells = new Map();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const tint = new THREE.Color();
    for (const t of trees) {
      const y = forestHeight(t.x, t.z) - 0.12;
      const i = Math.floor((t.x - GRID.x0) / S);
      const j = Math.floor((t.z - GRID.z0) / S);
      let c = cells.get(i + j * n);
      if (!c) cells.set(i + j * n, (c = { x: GRID.x0 + (i + 0.5) * S, z: GRID.z0 + (j + 0.5) * S, y, list: [[], []] }));
      m.compose(p.set(t.x, y, t.z), q.setFromAxisAngle(up, t.r), s.set(t.s, t.s * (0.92 + (t.r % 1) * 0.2), t.s));
      // No two trees quite the same green; here and there one that turns.
      const v = (t.r * 7.3) % 1;
      if (t.kind) tint.setRGB(0.82 + v * 0.3, 0.86 + v * 0.24, 0.84 + v * 0.2);
      else if (v > 0.93) tint.setRGB(1.75, 1.05, 0.5);
      else tint.setRGB(0.8 + v * 0.45, 0.86 + v * 0.26, 0.72 + v * 0.3);
      c.list[t.kind].push([...m.elements, tint.r, tint.g, tint.b, t.x, t.z]);
      if (t.solid) this.physics.addStatic(makeCircle(t.x, t.z, (t.kind ? 0.26 : 0.3) * t.s, y, y + 7 * t.s, 'prop')).mat = 'wood';
    }
    this.cells = [...cells.values()];
    for (const c of this.cells) c.list = c.list.map((l) => new Float32Array(l.flat()));
    const count = [0, 1].map((k) => trees.filter((t) => t.kind === k).length);
    const make = (geo, k, shadow) => {
      const mesh = new THREE.InstancedMesh(geo, this.mats.leaves, count[k]);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count[k] * 3), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.userData.shadow = shadow;
      this.group.add(mesh);
      return mesh;
    };
    this.near = [make(oakGeo(true), 0, true), make(firGeo(true), 1, true)];
    this.far = [make(oakGeo(false), 0), make(firGeo(false), 1)];
  }

  /** Sends the trees one can see: detailed ones close by, simple ones up to the fog. */
  placeTrees(cam, dx, dz, quality) {
    const reach = quality.drawDistance + 20;
    const nearD = (quality.propDistance * F.nearTrees) ** 2;
    const cone = this.cone(quality);
    const nN = [0, 0];
    const nF = [0, 0];
    for (const c of this.cells) {
      const x = c.x - cam.x;
      const z = c.z - cam.z;
      const d = Math.hypot(x, z);
      if (d > reach) continue;
      // Outside the picture (with room for a tree's width, and for the shadows of those close by).
      if (d > 52 && x * dx + z * dz < d * cone - 26) continue;
      for (let k = 0; k < 2; k++) {
        const L = c.list[k];
        for (let o = 0; o < L.length; o += 21) {
          const e = (L[o + 19] - cam.x) ** 2 + (L[o + 20] - cam.z) ** 2;
          const close = e < nearD;
          const mesh = (close ? this.near : this.far)[k];
          const i = close ? nN[k]++ : nF[k]++;
          const M = mesh.instanceMatrix.array;
          const C = mesh.instanceColor.array;
          for (let q = 0; q < 16; q++) M[i * 16 + q] = L[o + q];
          C[i * 3] = L[o + 16];
          C[i * 3 + 1] = L[o + 17];
          C[i * 3 + 2] = L[o + 18];
        }
      }
    }
    for (const [set, n] of [[this.near, nN], [this.far, nF]]) {
      set.forEach((mesh, k) => {
        mesh.count = n[k];
        mesh.visible = n[k] > 0;
        if (n[k]) for (const a of [mesh.instanceMatrix, mesh.instanceColor]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, n[k] * a.itemSize);
          a.needsUpdate = true;
        }
      });
    }
  }

  cone() {
    const c = this.camera;
    const half = Math.atan(Math.tan((c.fov * Math.PI) / 360) * Math.max(1, c.aspect)) * 1.12;
    return Math.cos(Math.min(1.5, half));
  }

  // ---- undergrowth --------------------------------------------------------------------------------

  buildUndergrowth() {
    this.plants = [grassGeo(), fernGeo(), stoneGeo(), shrubGeo()].map((geo) => {
      const m = new THREE.InstancedMesh(geo, this.mats.props, F.plants);
      m.frustumCulled = false;
      m.count = 0;
      m.receiveShadow = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
      return m;
    });
  }

  /** Grass, ferns and stones round the camera, always the same ones in the same place. */
  placePlants(cam, quality) {
    const R = F.plantRange * (quality.propDistance < 80 ? 0.6 : quality.propDistance < 140 ? 0.85 : 1);
    const S = 1.7;
    const n = [0, 0, 0, 0];
    const i0 = Math.floor((cam.x - R) / S);
    const i1 = Math.floor((cam.x + R) / S);
    const j0 = Math.floor((cam.z - R) / S);
    const j1 = Math.floor((cam.z + R) / S);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const a = rand(i, j);
        if (a > 0.8) continue;
        const b = rand(i + 517, j + 91);
        const x = (i + b) * S;
        const z = (j + rand(i + 33, j + 271)) * S;
        if (x < FOREST.x0 + 1.5 || (x - cam.x) ** 2 + (z - cam.z) ** 2 > R * R) continue;
        const road = forestRoadDistance(x, z);
        if (road < ROAD_HALF + 1.6 || trackDistance(x, z) < TRACK_HALF + 0.3) continue;
        const k = a < 0.52 ? 0 : a < 0.7 ? 1 : a < 0.735 ? 2 : 3;
        if (k === 3 && road < 8) continue;
        if (n[k] >= F.plants) continue;
        const s = (0.6 + b * 0.8) * (road < 9 && k === 1 ? 0.6 : 1);
        const t = rand(i + 7, j + 7) * 6.283;
        const M = this.plants[k].instanceMatrix.array;
        const o = n[k]++ * 16;
        M[o] = Math.cos(t) * s;
        M[o + 2] = -Math.sin(t) * s;
        M[o + 5] = s;
        M[o + 8] = Math.sin(t) * s;
        M[o + 10] = Math.cos(t) * s;
        M[o + 1] = M[o + 3] = M[o + 4] = M[o + 6] = M[o + 7] = M[o + 9] = M[o + 11] = 0;
        M[o + 12] = x;
        M[o + 13] = forestHeight(x, z) - 0.03;
        M[o + 14] = z;
        M[o + 15] = 1;
      }
    }
    this.plants.forEach((m, k) => {
      m.count = n[k];
      m.visible = n[k] > 0;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, n[k] * 16);
      m.instanceMatrix.needsUpdate = true;
    });
  }

  // ---- shelters, fence, lamps -----------------------------------------------------------------------

  buildPlaces() {
    const b = new MeshBuilder();
    const solid = (...a) => Object.assign(this.physics.addStatic(makeOBB(...a, 'prop')), { mat: 'wood' });
    for (const [x, z, h] of [[LOOKOUT.x + 7, LOOKOUT.z - 6, 0.7], [CLEARINGS[0].x - 4, CLEARINGS[0].z - 5, 0.3], [CLEARINGS[1].x - 3, CLEARINGS[1].z + 5, -0.4]]) {
      const y = forestHeight(x, z);
      shelter(b, x, y, z, h);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const c = Math.cos(h);
        const s = Math.sin(h);
        this.physics.addStatic(makeCircle(x + sx * 1.7 * c + sz * 1.7 * s, z - sx * 1.7 * s + sz * 1.7 * c, 0.14, y, y + 2.6, 'prop')).mat = 'wood';
      }
      solid(x, z, 1.55, 1.55, h, y, y + 0.46);
    }
    // A ring of stones with burnt wood in each clearing.
    for (const c of CLEARINGS) {
      const y = forestHeight(c.x + 2, c.z);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.addGeometry(new THREE.DodecahedronGeometry(0.2, 0), new THREE.Matrix4().makeTranslation(c.x + 2 + Math.cos(a) * 0.7, y + 0.08, c.z + Math.sin(a) * 0.7), col(i % 2 ? '#8b8578' : '#757065'));
      }
      for (let i = 0; i < 3; i++) b.addGeometry(new THREE.CylinderGeometry(0.06, 0.07, 0.9, 5), new THREE.Matrix4().makeTranslation(c.x + 2, y + 0.12, c.z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(1.4, i * 1.05, 0))), col('#2b2420'));
      for (const s of [-1, 1]) {
        const lx = c.x + 2 + s * 2;
        const ly = forestHeight(lx, c.z);
        b.addGeometry(new THREE.CylinderGeometry(0.24, 0.26, 2.2, 8), new THREE.Matrix4().makeTranslation(lx, ly + 0.22, c.z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), col('#6a4f38'));
        solid(lx, c.z, 0.25, 1.1, 0, ly, ly + 0.45);
      }
    }
    // A wooden rail round the outer side of the lookout.
    const wood = col('#7a5a3c');
    const post = (a) => [LOOKOUT.x + Math.cos(a) * (LOOKOUT.r - 0.6), LOOKOUT.z + Math.sin(a) * (LOOKOUT.r - 0.6)];
    let last = null;
    for (let i = 0; i <= 14; i++) {
      const a = -1.5 + (i / 14) * 2.9;
      const [x, z] = post(a);
      const y = forestHeight(x, z);
      b.box(x, y + 0.5, z, 0.14, 1.05, 0.14, wood);
      if (last) {
        const l = Math.hypot(x - last[0], z - last[2]);
        const r = Math.atan2(x - last[0], z - last[2]);
        for (const h of [0.55, 0.95]) b.box((x + last[0]) / 2, (y + last[1]) / 2 + h, (z + last[2]) / 2, 0.06, 0.1, l, wood, { rotY: r });
        const c = solid((x + last[0]) / 2, (z + last[2]) / 2, 0.08, l / 2, r, y - 0.5, y + 1.05);
        c.noRay = true;
      }
      last = [x, y, z];
    }
    // Two stone pillars and a beam at each gate.
    for (const g of GATES) {
      const x = FOREST.x0 + 2.5;
      for (const s of [-1, 1]) {
        const z = g.z + s * (GATE_HALF + 0.6);
        const y = forestHeight(x, z) - 0.4;
        b.box(x, y + 2.9, z, 1.3, 5.8, 1.3, col('#9a9182'));
        b.box(x, y + 5.95, z, 1.6, 0.3, 1.6, col('#c9c0ae'));
        this.physics.addStatic(makeOBB(x, z, 0.65, 0.65, 0, y, y + 6, 'building'));
      }
      b.box(x, 5.6, g.z, 0.4, 0.5, GATE_HALF * 2, col('#6b4a30'));
      b.box(x, 6.75, g.z, 0.3, 0.3, GATE_HALF * 2, col('#6b4a30'));
    }
    // The forest's name over each gate, on both sides.
    const S = new MeshBuilder({ uv: true });
    const uv = signUV('gate_forest');
    const white = col('#ffffff');
    for (const g of GATES) {
      for (const s of [-1, 1]) {
        const x = FOREST.x0 + 2.5 + s * 0.22;
        const w = 2.92 * s;
        S.quad([x, 5.7, g.z + w], [x, 5.7, g.z - w], [x, 6.7, g.z - w], [x, 6.7, g.z + w], white, [[uv.u0, uv.v0], [uv.u1, uv.v0], [uv.u1, uv.v1], [uv.u0, uv.v1]]);
      }
    }
    const stones = new MeshBuilder();
    buildHaunts(b, S, this.physics, stones);
    this.stones = new THREE.Mesh(stones.build(), this.mats.rocks);
    this.stones.matrixAutoUpdate = false;
    this.group.add(this.stones);
    this.fires = new Fires(this.group, this.mats.tex.glow, this.mats.poolFrom);
    this.signs = new THREE.Mesh(S.build(), this.mats.signs);
    this.signs.matrixAutoUpdate = false;
    this.group.add(this.signs);
    const m = new THREE.Mesh(b.build(), this.mats.props);
    m.matrixAutoUpdate = false;
    m.castShadow = true;
    this.places = m;
    this.group.add(m);

    // Lamps along the road, on its outer side; rocks at the foot of the mountains.
    for (let k = 24; k < FOREST_ROAD.length - 20; k += F.lampEvery) {
      const [x, z] = FOREST_ROAD[k];
      const [x2, z2] = FOREST_ROAD[k + 1];
      const s = Math.floor(k / F.lampEvery) % 2 ? 1 : -1;
      const l = Math.hypot(x2 - x, z2 - z);
      const nx = (-(z2 - z) / l) * s;
      const nz = ((x2 - x) / l) * s;
      const lx = x + nx * (ROAD_HALF + 2);
      const lz = z + nz * (ROAD_HALF + 2);
      if (Math.hypot(lx - LOOKOUT.x, lz - LOOKOUT.z) < LOOKOUT.r - 1) continue;
      if (trackDistance(lx, lz) < TRACK_HALF + 1.5) continue; // (not in the mouth of a track)
      this.props.add('lamp', lx, lz, Math.atan2(-nx, -nz));
    }
    for (const [dx, dz, r] of [[-3, 9, 2.6], [4, 9.5, 3.4]]) this.props.add('bench', LOOKOUT.x + dx, LOOKOUT.z + dz, r);
    this.props.add('bin', LOOKOUT.x + 0.5, LOOKOUT.z + 10.4, 0);
    for (let i = 0; i < 90; i++) {
      const u = rand(i, 401);
      const side = i % 3;
      const x = side ? FOREST.x0 + 20 + u * 320 : FOREST.x1 - 4 + rand(i, 9) * 8;
      const z = side ? (side === 1 ? -1 : 1) * (344 + rand(i, 9) * 8) : -330 + u * 660;
      this.props.add('rock', x, z, rand(i, 77) * 6, { scale: 0.8 + rand(i, 5) * 1.6 });
    }
  }

  // ---- every frame ------------------------------------------------------------------------------------

  setShadows(on) {
    for (const m of this.near) m.castShadow = on;
    this.places.castShadow = this.stones.castShadow = on;
  }

  update(camera, quality, sky, time) {
    this.camera = camera;
    this.haze.value = Math.min(0.97, F.haze + sky.night * 0.12 + (sky.overcast || 0) * 0.42);
    const p = camera.position;
    // From the old city the wood is behind the fog: only the mountains stand out of it.
    const here = p.x > FOREST.x0 - quality.drawDistance;
    for (const t of this.tiles) t.visible = here;
    this.places.visible = p.x > FOREST.x0 - 150;
    this.fires.update(time, sky.night, p);
    if (!here) {
      for (const m of [...this.near, ...this.far, ...this.plants]) m.visible = false;
      this.at = null;
      return;
    }
    const e = camera.matrixWorld.elements;
    const l = Math.hypot(e[8], e[10]) || 1;
    const dx = -e[8] / l;
    const dz = -e[10] / l;
    const a = this.at;
    if (!a || (a.x - p.x) ** 2 + (a.z - p.z) ** 2 > 9 || a.dx * dx + a.dz * dz < 0.996 || a.q !== quality.drawDistance || a.f !== camera.fov) {
      this.at = { x: p.x, z: p.z, dx, dz, q: quality.drawDistance, f: camera.fov };
      this.placeTrees(p, dx, dz, quality);
    }
    const g = this.gx;
    if (g === undefined || (this.gx - p.x) ** 2 + (this.gz - p.z) ** 2 > 16 || this.gq !== quality.propDistance) {
      this.gx = p.x;
      this.gz = p.z;
      this.gq = quality.propDistance;
      this.placePlants(p, quality);
    } else for (const m of this.plants) m.visible = m.count > 0;
  }
}

function rand(i, j) {
  let h = Math.imul(i, 1597334677) ^ Math.imul(j, 812433253);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  h = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---- geometry -------------------------------------------------------------------------------------------

/** Sprays of leaves that stick out of a crown, so that its outline is ragged and not a ball. */
function sprays(b, lumps, c, n, size, pal) {
  const [dark, mid, light] = pal.map((h) => col(h));
  for (let i = 0; i < n; i++) {
    const [lx, ly, lz, r] = lumps[i % lumps.length];
    // Spread evenly over the lump, more of them on top.
    const y = 1 - ((i * 0.618) % 1) * 1.7;
    const a = i * 2.39996;
    const k = Math.sqrt(Math.max(0, 1 - y * y));
    const d = [Math.cos(a) * k, y, Math.sin(a) * k];
    const p = [lx + d[0] * r * 0.86, ly + d[1] * r * 0.8, lz + d[2] * r * 0.86];
    const s = size * (0.7 + rand(i, 61) * 0.6);
    // A leaf shape lying across the surface, its tip bent outwards and down.
    const t = [-Math.sin(a), 0, Math.cos(a)];
    const w = (rand(i, 62) - 0.5) * 2;
    const out = [d[0] * s * 0.75 + t[0] * w * s * 0.6, d[1] * s * 0.6 - s * 0.18, d[2] * s * 0.75 + t[2] * w * s * 0.6];
    const l = [p[0] - t[0] * s * 0.5, p[1] + s * 0.12, p[2] - t[2] * s * 0.5];
    const q = [p[0] + t[0] * s * 0.5, p[1] - s * 0.05, p[2] + t[2] * s * 0.5];
    const e = [p[0] + out[0], p[1] + out[1], p[2] + out[2]];
    const nn = [(p[0] - c[0]) * 0.35, 0.45 + (p[1] - c[1]) * 0.25, (p[2] - c[2]) * 0.35];
    const h = Math.min(1, Math.max(0, 0.5 + (p[1] - c[1]) * 0.17 + (rand(i, 63) - 0.5) * 0.5));
    const base = h < 0.5 ? dark.clone().lerp(mid, h * 2) : mid.clone().lerp(light, h * 2 - 1);
    const tip = base.clone().lerp(light, 0.35);
    b.triN(l, q, e, nn, nn, nn, base, base, tip);
    b.triN(q, l, e, nn, nn, nn, base, base, tip);
  }
}

/** A tall forest tree with a long bare trunk and a deep, ragged crown. */
function oakGeo(detail) {
  const b = new MeshBuilder();
  const bark = col('#6a5846');
  const c = [0, 6.6, 0];
  const pal = ['#2c4f24', '#477530', '#86a84a'];
  if (!detail) {
    b.cylinder(0, 0, 0, 0.14, 0.3, 4.6, 3, bark, { open: true });
    const lumps = [[-0.3, 6.0, 0.2, 2.1], [0.9, 7.4, -0.5, 1.8]];
    foliage(b, lumps, c, 2.6, 2.8, pal, 5, true);
    sprays(b, lumps, c, 11, 1.7, pal);
    return b.build();
  }
  b.cylinder(0, 0, 0, 0.17, 0.34, 5.2, 7, bark);
  for (const [a, tilt, len] of [[0.7, 0.75, 2.1], [3.4, 0.65, 1.9], [5.1, 0.95, 1.7]]) {
    const m = new THREE.Matrix4().makeTranslation(0, 3.7, 0);
    m.multiply(new THREE.Matrix4().makeRotationY(a));
    m.multiply(new THREE.Matrix4().makeRotationZ(tilt));
    m.multiply(new THREE.Matrix4().makeTranslation(0, len / 2, 0));
    b.addGeometry(new THREE.CylinderGeometry(0.06, 0.12, len, 4, 1), m, bark);
  }
  const lumps = crownLumps(c, 2.7, 2.6, 7, 1.0, 1.6, 21);
  foliage(b, lumps, c, 2.7, 2.7, pal, 21, true);
  sprays(b, lumps, c, 200, 0.85, pal);
  return b.build();
}

/** A fir: tiers of drooping boughs with ragged edges. */
function firGeo(detail) {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.1, 0.24, 1.9, detail ? 6 : 3, col('#4a382b'));
  const tiers = detail ? 6 : 3;
  const sides = detail ? 9 : 5;
  const dark = col('#1d3f27');
  const mid = col('#2c5c35');
  const light = col('#568548');
  const H = 9.6;
  for (let t = 0; t < tiers; t++) {
    const u = t / tiers;
    const y0 = 1.3 + u * (H - 2.4);
    const h = ((H - 1.3) / tiers) * 1.55;
    const R = 2.35 * (1 - u) ** 0.82 + 0.25;
    const turn = t * 1.7;
    const rim = [];
    for (let i = 0; i < sides * (detail ? 2 : 1); i++) {
      const n = sides * (detail ? 2 : 1);
      const a = (i / n) * Math.PI * 2 + turn;
      const out = detail && i % 2 ? 0.66 : 1 + (rand(i, t) - 0.5) * 0.22;
      rim.push([Math.cos(a) * R * out, y0 + (detail && i % 2 ? 0.34 : 0) - (rand(t, i) * 0.22), Math.sin(a) * R * out]);
    }
    const top = [0, y0 + h, 0];
    for (let i = 0; i < rim.length; i++) {
      const p = rim[i];
      const q = rim[(i + 1) % rim.length];
      const nr = (v) => {
        const l = Math.hypot(v[0], v[2]) || 1;
        return [(v[0] / l) * 0.8, 0.6, (v[2] / l) * 0.8];
      };
      b.triN(p, top, q, nr(p), [0, 1, 0], nr(q), i % 2 ? mid : light, mid, i % 2 ? light : mid);
      // The shaded side underneath.
      if (detail) b.triN(p, q, [0, y0 + 0.55, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0], dark, dark, dark);
    }
  }
  return b.build();
}

/** A tuft of long grass: bent blades, seen from both sides. */
function grassGeo() {
  const b = new MeshBuilder();
  const low = col('#2c451c');
  const tip = col('#8ea552');
  const up = [0, 1, 0];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.04 + rand(i, 3) * 0.24;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 0.28 + rand(i, 8) * 0.3;
    const lean = 0.1 + rand(i, 5) * 0.16;
    const wx = -Math.sin(a + 0.6) * 0.035;
    const wz = Math.cos(a + 0.6) * 0.035;
    const t = [x + Math.cos(a) * lean, h, z + Math.sin(a) * lean];
    b.triN([x - wx, 0, z - wz], [x + wx, 0, z + wz], t, up, up, up, low, low, tip);
    b.triN([x + wx, 0, z + wz], [x - wx, 0, z - wz], t, up, up, up, low, low, tip);
  }
  return b.build();
}

/** A fern: arched fronds all round. */
function fernGeo() {
  const b = new MeshBuilder();
  const low = col('#24411c');
  const mid = col('#4a7a2e');
  const tip = col('#7ba046');
  const up = [0, 1, 0];
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + rand(i, 1) * 0.3;
    const L = 0.55 + rand(i, 2) * 0.25;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    const w = 0.13;
    const p0 = [cx * 0.03, 0.02, cz * 0.03];
    const l = [cx * L * 0.5 - cz * w, 0.36, cz * L * 0.5 + cx * w];
    const r = [cx * L * 0.5 + cz * w, 0.36, cz * L * 0.5 - cx * w];
    const p1 = [cx * L, 0.24, cz * L];
    for (const [x, y, z, cc] of [[p0, l, r, [low, mid, mid]], [r, l, p1, [mid, mid, tip]]]) {
      b.triN(x, y, z, up, up, up, ...cc);
      b.triN(x, z, y, up, up, up, cc[0], cc[2], cc[1]);
    }
  }
  return b.build();
}

/** A low bush of leafy sprays. */
function shrubGeo() {
  const b = new MeshBuilder();
  const c = [0, 0.35, 0];
  sprays(b, [[0, 0.32, 0, 0.42], [0.28, 0.24, 0.12, 0.32], [-0.22, 0.26, -0.18, 0.34]], c, 34, 0.34, ['#26431d', '#41692b', '#799a45']);
  return b.build();
}

function stoneGeo() {
  const b = new MeshBuilder();
  b.addGeometry(new THREE.DodecahedronGeometry(0.3, 0), new THREE.Matrix4().compose(new THREE.Vector3(0, 0.08, 0), new THREE.Quaternion(), new THREE.Vector3(1.2, 0.7, 0.9)), null, (p, q, r) => col((p[1] + q[1] + r[1]) / 3 > 0.12 ? '#8d8a7c' : '#6b685c'));
  return b.build();
}

/** An open wooden shelter with a platform to sit on (an alachigh). */
function shelter(b, x, y, z, h) {
  const c = Math.cos(h);
  const s = Math.sin(h);
  const put = (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
  const wood = col('#8a6240');
  const dark = col('#5c4029');
  b.box(x, y + 0.22, z, 3.1, 0.46, 3.1, wood, { rotY: h, topColor: col('#8f2f33') });
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const [px, pz] = put(i * 1.7, j * 1.7);
    b.box(px, y + 1.2, pz, 0.18, 2.7, 0.18, dark, { rotY: h });
  }
  for (const [dx, dz] of [[0, 1.5], [1.5, 0], [-1.5, 0]]) {
    const [px, pz] = put(dx, dz);
    b.box(px, y + 0.72, pz, dx ? 0.08 : 3.0, 0.5, dx ? 3.0 : 0.08, wood, { rotY: h });
  }
  // Four-sided roof.
  const e = [[-2.3, -2.3], [2.3, -2.3], [2.3, 2.3], [-2.3, 2.3]].map(([a, d]) => {
    const [px, pz] = put(a, d);
    return [px, y + 2.45, pz];
  });
  const top = [x, y + 3.6, z];
  for (let i = 0; i < 4; i++) {
    b.tri(e[(i + 1) % 4], e[i], top, col(i % 2 ? '#7d4a33' : '#8b543a'));
    b.tri(e[i], e[(i + 1) % 4], [x, y + 2.9, z], dark);
  }
}

// ---- the ground's material ---------------------------------------------------------------------------------

/** A tiling texture of soft noise: two patterns, and the slope of the first (for bumps). */
function noiseTexture() {
  const N = 256;
  const layer = (seed, base) => {
    const out = new Float32Array(N * N);
    let amp = 0.5;
    for (let f = base; f <= 64; f *= 2, amp *= 0.55) {
      const v = (i, j) => rand((((i % f) + f) % f) + seed * 131, (((j % f) + f) % f) + f * 17);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const u = (x / N) * f;
          const w = (y / N) * f;
          const i = Math.floor(u);
          const j = Math.floor(w);
          const a = (u - i) ** 2 * (3 - 2 * (u - i));
          const c = (w - j) ** 2 * (3 - 2 * (w - j));
          const p = v(i, j) + (v(i + 1, j) - v(i, j)) * a;
          const q = v(i, j + 1) + (v(i + 1, j + 1) - v(i, j + 1)) * a;
          out[x + y * N] += (p + (q - p) * c) * amp;
        }
      }
    }
    let lo = 1e9;
    let hi = -1e9;
    for (const v of out) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
    return out.map((v) => (v - lo) / (hi - lo));
  };
  const a = layer(1, 4);
  const b = layer(2, 8);
  const px = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const n = x + y * N;
      const dx = a[((x + 1) % N) + y * N] - a[((x + N - 1) % N) + y * N];
      const dy = a[x + ((y + 1) % N) * N] - a[x + ((y + N - 1) % N) * N];
      px.set([a[n] * 255, b[n] * 255, Math.max(0, Math.min(255, 128 + dx * 1100)), Math.max(0, Math.min(255, 128 + dy * 1100))], n * 4);
    }
  }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function landMaterial(mask, haze, wet, relief) {
  const map = new THREE.DataTexture(mask, MASK.w, MASK.h);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const U = { uMask: { value: map }, uNoise: { value: noiseTexture() }, uHaze: haze, uRock: { value: relief }, uGrain: { value: wet ? wet.uRelief.value : null }, uWetLand: wet ? wet.uWet : { value: 0 } };
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLand;\nvarying vec3 vUp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLand = position;\nvUp = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uMask;
uniform sampler2D uNoise;
uniform float uHaze;
uniform float uWetLand;
varying vec3 vLand;
varying vec3 vUp;
vec3 landBump;
${wet ? 'uniform sampler2D uGrain;' : ''}
${ROCK_GLSL(!wet)}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec2 q = vLand.xz + vLand.y * vec2(0.55, 0.35);
  vec4 big = texture2D(uNoise, q / 610.0);
  vec4 mid = texture2D(uNoise, q / 83.0);
  vec4 fine = texture2D(uNoise, q / 7.3);
  float steep = 1.0 - normalize(vUp).y;
  // How far past the part one can walk in: there the wood is painted on as one canopy.
  vec2 rim = max(vec2(vLand.x - ${(GRID.x0 + GRID.nx * GRID.cell - 34).toFixed(1)}, abs(vLand.z) - 358.0), 0.0);
  float far = smoothstep(4.0, 46.0, length(rim));
  // Leaf litter and moss under the trees.
  vec3 litter = mix(vec3(0.165, 0.112, 0.062), vec3(0.265, 0.188, 0.096), fine.g);
  vec3 moss = mix(vec3(0.088, 0.140, 0.034), vec3(0.205, 0.262, 0.080), fine.r);
  vec3 c = mix(litter, moss, smoothstep(0.36, 0.62, mid.r * 0.7 + big.g * 0.3 + (fine.r - 0.5) * 0.22));
  c *= 0.72 + 0.56 * fine.g;
  float bump = 0.35;
  // Trees seen from afar, then bare slopes, rock and snow.
  vec4 crowns = texture2D(uNoise, q / 38.0);
  vec3 wood = mix(vec3(0.018, 0.040, 0.014), vec3(0.085, 0.135, 0.040), smoothstep(0.3, 0.72, crowns.g)) * (0.75 + 0.5 * big.r);
  c = mix(c, wood, far);
  bump = mix(bump, 0.9, far);
  // Round the city: dry hills with a little green in the hollows.
  float dry = 1.0 - smoothstep(500.0, 620.0, vLand.x);
  vec3 steppe = mix(vec3(0.215, 0.175, 0.105), vec3(0.345, 0.290, 0.190), mid.g * 0.6 + fine.g * 0.4);
  steppe = mix(steppe, vec3(0.135, 0.165, 0.062), smoothstep(0.58, 0.74, big.r * 0.6 + crowns.g * 0.4) * 0.8);
  c = mix(c, steppe, dry);
  far = max(far, dry);
  float line = vLand.y + (big.g - 0.5) * 90.0 + (mid.r - 0.5) * 46.0;
  float bare = smoothstep(104.0, 150.0, line);
  vec3 alp = mix(vec3(0.125, 0.125, 0.060), vec3(0.205, 0.180, 0.105), mid.g);
  c = mix(c, alp, bare);
  float rocky = smoothstep(0.27, 0.44, steep + (mid.g - 0.5) * 0.16) * smoothstep(30.0, 120.0, line + far * 20.0);
  vec3 rock = mix(vec3(0.120, 0.110, 0.100), vec3(0.300, 0.275, 0.240), mid.r * 0.6 + crowns.r * 0.4);
  c = mix(c, rock, max(rocky, smoothstep(170.0, 230.0, line) * 0.75));
  float snow = smoothstep(196.0, 250.0, line) * (1.0 - smoothstep(0.42, 0.62, steep + (crowns.r - 0.5) * 0.2));
  c = mix(c, vec3(0.80, 0.85, 0.93), snow);
  bump = mix(bump, 1.5, max(rocky, bare * 0.6) * (1.0 - snow * 0.7));
  // Cracks, ledges and gullies in the bare rock, large ones for afar and small ones for close by.
  float craggy = max(rocky, bare * 0.75) * (1.0 - snow * 0.55);
  vec3 crag = vec3(0.0);
  if (craggy > 0.02) {
    vec3 un = normalize(vUp);
    vec4 r1 = ncRock(vLand * ${wet ? '0.0125' : '0.02'} + big.r * 0.12, un);
    float open = r1.w;
    crag = r1.xyz * 1.15;
${wet ? `    vec4 r2 = ncRock(vLand * 0.043 + 0.37, un);
    crag += r2.xyz * 0.7 * smoothstep(900.0, 250.0, length(vViewPosition));
    open *= mix(1.0, r2.w, 0.55);` : ''}
    c *= mix(1.0, 0.42 + 0.7 * open, craggy);
    crag *= craggy;
  }
  landBump = vec3(crowns.b - 0.502, 0.0, crowns.a - 0.502) * bump * far * 1.5 + vec3(fine.b - 0.502, 0.0, fine.a - 0.502) * 0.5 * (1.0 - far) + vec3(mid.b - 0.502, 0.0, mid.a - 0.502) * bump * far * 1.2;
  landBump -= crag * 0.5;
${wet ? `  // Earth, needles and pebbles close up.
  float nearby = smoothstep(38.0, 4.0, length(vViewPosition)) * (1.0 - far);
  vec4 grit = vec4(0.5, 0.5, 0.0, 0.5);
  if (nearby > 0.0) {
    grit = texture2D(uGrain, vLand.xz * 0.31);
    vec4 clod = texture2D(uGrain, vLand.zx * 0.071 + 0.3);
    grit = mix(grit, clod, 0.4);
    c *= mix(1.0, 0.45 + 1.25 * grit.a, nearby * 0.8);
    landBump -= vec3(grit.r - 0.5, 0.0, grit.g - 0.5) * nearby * 0.9;
  }` : ''}

  // The road, its lines and shoulders, and the dirt tracks.
  vec2 mu = (vLand.xz - vec2(${GRID.x0.toFixed(1)}, ${GRID.z0.toFixed(1)})) / vec2(${MASK.w.toFixed(1)}, ${MASK.h.toFixed(1)});
  if (mu.x > 0.0 && mu.x < 1.0 && mu.y > 0.0 && mu.y < 1.0 && far < 1.0) {
    vec4 way = texture2D(uMask, mu);
    float d = way.r * ${(255 / MASK.scale).toFixed(4)};
    float t = way.g * ${(255 / MASK.scale).toFixed(4)};
    float side = (way.b * 255.0 - 128.0) / 42.0;
    float aa = max(fwidth(vLand.x) + fwidth(vLand.z), 0.03) * 0.6;
    vec3 dirt = mix(vec3(0.155, 0.108, 0.064), vec3(0.270, 0.205, 0.130), fine.r * 0.6 + fine.g * 0.4);
    // Two ruts, darker and damper, and what is left of the grass between them.
    dirt *= 1.0 - 0.30 * (1.0 - smoothstep(0.16, 0.42, abs(t - 0.95 + (mid.b - 0.5) * 0.5))) * (0.6 + 0.8 * fine.r) * way.a;
${wet ? `    // Pale pebbles trodden into it, and dried mud broken into plates.
    vec4 mud = texture2D(uRock, vLand.xz * 0.21 + mid.rg * 0.05);
    dirt *= mix(1.0, (0.5 + 0.55 * mud.b) * (0.6 + 0.95 * grit.a), nearby);
    dirt = mix(dirt, vec3(0.36, 0.31, 0.24), smoothstep(0.72, 0.9, grit.a) * nearby * 0.6);` : ''}
    dirt = mix(dirt, moss * 1.15, smoothstep(0.03, 0.16, t) * (1.0 - smoothstep(0.30, 0.62, t + (fine.g - 0.5) * 0.7)) * 0.75 * way.a);
    c = mix(c, dirt, 1.0 - smoothstep(${(TRACK_HALF - 0.4).toFixed(2)}, ${(TRACK_HALF + 0.6).toFixed(2)}, t + (fine.g - 0.5) * 1.3));
    c = mix(c, dirt * 1.05, 1.0 - smoothstep(${(ROAD_HALF + 0.9).toFixed(2)}, ${(ROAD_HALF + 2.0).toFixed(2)}, d + (fine.r - 0.5) * 1.6));
    float road = 1.0 - smoothstep(${ROAD_HALF.toFixed(2)} - aa, ${ROAD_HALF.toFixed(2)} + aa, d);
    vec3 tar = vec3(${TAR.map((v) => (v * 0.95).toFixed(3)).join(', ')}) * (0.82 + 0.36 * fine.g) * (0.9 + 0.2 * mid.r);
    float open = smoothstep(0.02, 0.3, d); // the lookout's floor has no lines
    float edge = (1.0 - smoothstep(0.07 - 0.0, 0.07 + aa, abs(d - ${(ROAD_HALF - 0.34).toFixed(2)}))) * min(1.0, 0.16 / aa);
    float twin = abs(abs(side) - 0.14);
    float line2 = d < 1.2 ? (1.0 - smoothstep(0.05, 0.05 + aa, twin)) * min(1.0, 0.12 / aa) * step(abs(side), 1.5) : 0.0;
    tar = mix(tar, vec3(0.62), edge * 0.85 * open);
    tar = mix(tar, vec3(0.62, 0.40, 0.05), line2 * 0.9);
    c = mix(c, tar, road);
    landBump *= 1.0 - road * 0.85;
  }
  c *= 1.0 - 0.36 * uWetLand;
  diffuseColor.rgb = c;
}`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - mat3(viewMatrix) * landBump * 2.0);')
      .replace(
        '#include <fog_fragment>',
        // Haze lies in the valleys: the higher, the less of it, so that the peaks stand out of the fog.
        `#ifdef USE_FOG
  float veil = min(smoothstep(fogNear, fogFar, vFogDepth), mix(1.0, uHaze, smoothstep(6.0, 175.0, vLand.y)));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, ncFogColor(), veil);
#endif`,
      );
  };
  m.customProgramCacheKey = () => `nc-land-${wet ? 1 : 0}`;
  return m;
}
