import * as THREE from 'three';
import { groundHeightAt } from '../world/CityLayout.js';

// Spent brass, shotgun hulls and dropped magazines: small instanced objects thrown out of the
// guns that tumble, bounce on the street with a tinkle and lie there for a while before they
// fade away. A few dozen at most, all in three instanced meshes.

const KINDS = {
  // radius / length (m) per size class; 'case' is drawn as a cylinder along its local y.
  case: { max: 64, geo: () => new THREE.CylinderGeometry(1, 1, 1, 7, 1), color: '#c9a04a', metal: 0.9, rough: 0.3, bounce: 0.38, life: 9 },
  hull: { max: 16, geo: () => hullGeometry(), color: '#b3262b', metal: 0.15, rough: 0.55, bounce: 0.3, life: 9 },
  mag: { max: 6, geo: () => new THREE.BoxGeometry(1, 1, 1), color: '#1c1d21', metal: 0.6, rough: 0.45, bounce: 0.18, life: 14 },
};

/** Shotgun hull: red plastic tube on a brass head. */
function hullGeometry() {
  const tube = new THREE.CylinderGeometry(1, 1, 0.78, 8, 1).translate(0, 0.11, 0);
  const head = new THREE.CylinderGeometry(1.06, 1.06, 0.22, 8, 1).translate(0, -0.39, 0);
  const geo = mergeTwo(tube, head, [0.7, 0.15, 0.17], [0.79, 0.63, 0.29]);
  return geo;
}

function mergeTwo(a, b, ca, cb) {
  const pa = a.index ? a.toNonIndexed() : a;
  const pb = b.index ? b.toNonIndexed() : b;
  const n = pa.attributes.position.count + pb.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const colr = new Float32Array(n * 3);
  let o = 0;
  for (const [g, c] of [[pa, ca], [pb, cb]]) {
    const P = g.attributes.position;
    const N = g.attributes.normal;
    for (let i = 0; i < P.count; i++, o++) {
      pos.set([P.getX(i), P.getY(i), P.getZ(i)], o * 3);
      nrm.set([N.getX(i), N.getY(i), N.getZ(i)], o * 3);
      colr.set(c, o * 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  return geo;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Ejecta {
  constructor(scene, preset, getAudio) {
    this.getAudio = getAudio;
    this.meshes = {};
    this.mats = [];
    // Made once, used again and again: nothing is thrown away while shooting.
    this.items = [];
    this.pool = {};
    this.lastTink = 0;
    this.time = 0;
    this.counts = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 0]));
    // Delayed ones (when the pump or the bolt is worked).
    this.queue = Array.from({ length: 6 }, () => ({ t: -1, args: new Array(10) }));
    const lambert = preset && preset.post === false;
    for (const [kind, K] of Object.entries(KINDS)) {
      const geo = K.geo();
      const vc = !!geo.attributes.color;
      const mat = lambert
        ? new THREE.MeshLambertMaterial({ color: vc ? '#ffffff' : K.color, vertexColors: vc })
        : new THREE.MeshStandardMaterial({ color: vc ? '#ffffff' : K.color, vertexColors: vc, metalness: K.metal * 0.6, roughness: K.rough });
      this.mats.push(mat);
      const mesh = new THREE.InstancedMesh(geo, mat, K.max);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      this.meshes[kind] = mesh;
      const list = Array.from({ length: K.max }, () => ({ kind, live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0, wx: 0, wy: 0, wz: 0, age: 0, life: 0, rest: false, hits: 0, roll: 0, size: null }));
      this.pool[kind] = { list, next: 0 };
      this.items.push(...list);
    }
  }

  /** Reflections from the sky (makes brass read as metal). */
  setEnvMap(tex) {
    for (const m of this.mats) {
      if (!m.isMeshStandardMaterial) continue;
      const first = !m.envMap;
      m.envMap = tex;
      if (first) {
        // Full metal only once there is something to reflect.
        m.metalness = Math.min(0.95, m.metalness / 0.6);
        m.needsUpdate = true;
      }
    }
  }

  /**
   * Throw one out. size: [radius, length] for cases and hulls, [w, h, d] for magazines.
   * (rx, rz) is the direction it flies (to the gun's right), heading the gun's yaw.
   */
  spawn(kind, x, y, z, vx, vy, vz, size, heading = 0, delay = 0) {
    if (delay > 0) {
      const q = this.queue.find((e) => e.t < 0) || this.queue[0];
      q.t = this.time + delay;
      [kind, x, y, z, vx, vy, vz, size, heading, 0].forEach((v, i) => (q.args[i] = v));
      return;
    }
    // The oldest one of its kind makes room.
    const P = this.pool[kind];
    const it = P.list[P.next];
    P.next = (P.next + 1) % P.list.length;
    const r = Math.random;
    it.live = true;
    it.x = x;
    it.y = y;
    it.z = z;
    it.vx = vx;
    it.vy = vy;
    it.vz = vz;
    // Euler angles with spin rates; cases start across the line of fire.
    it.ax = Math.PI / 2;
    it.ay = heading + Math.PI / 2;
    it.az = 0;
    it.wx = (r() - 0.5) * 34;
    it.wy = (r() - 0.5) * 10;
    it.wz = (r() - 0.5) * 34;
    it.size = size;
    it.age = 0;
    it.life = KINDS[kind].life + r() * 3;
    it.rest = false;
    it.hits = 0;
    it.roll = 0;
  }

  /** How many lie or fly about. */
  get live() {
    return this.items.reduce((n, it) => n + it.live, 0);
  }

  update(dt, camX, camZ) {
    this.time += dt;
    for (const q of this.queue) {
      if (q.t < 0 || q.t > this.time) continue;
      q.t = -1;
      this.spawn(...q.args);
    }
    const counts = this.counts;
    for (const kind in counts) counts[kind] = 0;
    for (const it of this.items) {
      if (!it.live) continue;
      it.age += dt;
      if (it.age > it.life) {
        it.live = false;
        continue;
      }
      const K = KINDS[it.kind];
      const flat = it.kind === 'mag';
      // Height of its centre above the street: a magazine lies on its side once it settles.
      const half = flat ? (it.rest ? it.size[0] * 0.5 : it.size[1] * 0.4) : it.size[0];
      if (!it.rest) {
        it.vy -= 9.8 * dt;
        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.z += it.vz * dt;
        it.ax += it.wx * dt;
        it.ay += it.wy * dt;
        it.az += it.wz * dt;
        const gy = groundHeightAt(it.x, it.z);
        if (it.y - half <= gy) {
          it.y = gy + half;
          if (it.vy < 0) {
            const impact = -it.vy;
            it.vy = impact * K.bounce;
            it.vx *= 0.55;
            it.vz *= 0.55;
            it.wx *= 0.5;
            it.wz *= 0.5;
            it.hits++;
            if (it.hits <= 2 && impact > 1.2) this.tink(it, camX, camZ, impact);
            if (it.vy < 0.5) {
              // Settle: cases and hulls roll onto their side, magazines lie flat.
              it.rest = true;
              it.vy = 0;
              it.ax = flat ? 0 : Math.PI / 2;
              it.az = flat ? Math.PI / 2 : 0;
              if (flat) it.y = gy + it.size[0] * 0.5;
              it.roll = (Math.random() - 0.5) * 1.5;
            }
          }
        }
      } else if (it.roll) {
        // A case rolls a little across the street after it lands.
        const step = it.roll * dt;
        it.x += Math.cos(it.ay) * step * 0.5;
        it.z -= Math.sin(it.ay) * step * 0.5;
        it.roll *= Math.exp(-3 * dt);
        if (Math.abs(it.roll) < 0.02) it.roll = 0;
        it.y = groundHeightAt(it.x, it.z) + half;
      }
      // Shrink away at the end of its life.
      const fade = Math.min(1, (it.life - it.age) / 0.6);
      _e.set(it.ax, it.ay, it.az, 'YXZ');
      _q.setFromEuler(_e);
      if (flat) _s.set(it.size[0], it.size[1], it.size[2]).multiplyScalar(fade);
      else _s.set(it.size[0] * fade, it.size[1] * fade, it.size[0] * fade);
      _p.set(it.x, it.y, it.z);
      _m.compose(_p, _q, _s);
      const mesh = this.meshes[it.kind];
      mesh.setMatrixAt(counts[it.kind]++, _m);
    }
    for (const [kind, mesh] of Object.entries(this.meshes)) {
      if (mesh.count !== counts[kind] || counts[kind] > 0) {
        mesh.count = counts[kind];
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  tink(it, camX, camZ, impact) {
    const audio = this.getAudio?.();
    if (!audio) return;
    if (Math.abs(it.x - camX) > 30 || Math.abs(it.z - camZ) > 30) return;
    if (this.time - this.lastTink < 0.045) return;
    this.lastTink = this.time;
    audio.play(it.kind === 'mag' ? 'magdrop' : it.kind === 'hull' ? 'hulldrop' : 'tink', it.x, it.z, Math.min(1, impact / 4));
  }

  clear() {
    for (const it of this.items) it.live = false;
    for (const q of this.queue) q.t = -1;
  }
}
