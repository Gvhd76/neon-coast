import * as THREE from 'three';
import { groundHeightAt } from '../world/CityLayout.js';
import { symbolCanvas } from '../ui/Symbols.js';

// What the mission vehicles carry. Each is a child of the vehicle's body, so it leans and bounces
// with it, and is taken off again when the mission ends.

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();

/** The red food box on the rack of the courier's motorcycle, with the mission's symbol on it. */
export class FoodBox {
  constructor(v) {
    this.group = new THREE.Group();
    const tex = new THREE.CanvasTexture(symbolCanvas('courier', 'ready', 128));
    tex.colorSpace = THREE.SRGBColorSpace;
    const red = new THREE.MeshStandardMaterial({ color: '#c8202c', roughness: 0.55 });
    const dark = new THREE.MeshStandardMaterial({ color: '#5d0f15', roughness: 0.6 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.42), red);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.44), dark);
    lid.position.y = 0.21;
    box.castShadow = true;
    this.group.add(box, lid);
    const face = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    for (const [x, z, ry] of [[0, -0.213, Math.PI], [0.233, 0, Math.PI / 2], [-0.233, 0, -Math.PI / 2]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), face);
      m.position.set(x, -0.02, z);
      m.rotation.y = ry;
      this.group.add(m);
    }
    const [y, z] = v.info.carry || [1.05, -0.87]; // (room for the backpack of whoever rides)
    this.group.position.set(0, y, z);
    v.bodyGroup.add(this.group);
  }

  set() {}

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
  }
}

function crateTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#b98a52';
  x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#8c6234';
  for (const y of [15, 31, 47]) x.fillRect(0, y, 64, 2);
  x.fillStyle = '#a3763f';
  x.fillRect(0, 0, 8, 64);
  x.fillRect(56, 0, 8, 64);
  x.fillStyle = '#5b3c1c';
  for (const px of [4, 60]) for (const y of [7, 23, 39, 55]) x.fillRect(px - 1, y, 2, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const COLS = 3;
const W = 0.43;
const D = 0.41;

/** Wooden crates of turquoise pottery in the bed of the blue pickup: 0 not there, 1 whole, 2 broken. */
export class Crates {
  constructor(v, n) {
    this.n = n;
    this.group = new THREE.Group();
    this.box = new THREE.InstancedMesh(new THREE.BoxGeometry(W - 0.03, 0.3, D - 0.03), new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85 }), n);
    const pot = new THREE.LatheGeometry([[0, 0], [0.07, 0], [0.13, 0.07], [0.12, 0.14], [0.06, 0.19], [0.085, 0.23]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
    this.pots = new THREE.InstancedMesh(pot, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, side: THREE.DoubleSide }), n);
    this.box.castShadow = this.pots.castShadow = true;
    const tint = new THREE.Color();
    for (let i = 0; i < n; i++) this.pots.setColorAt(i, tint.set(['#1f9e9a', '#2b63b8', '#c9793a', '#2aa7a0'][i % 4]));
    this.group.add(this.box, this.pots);
    this.group.position.set(0, (v.info?.bed ?? 1) + 0.012, -0.76);
    v.bodyGroup.add(this.group);
    this.set(new Array(n).fill(0));
  }

  set(state) {
    for (let i = 0; i < this.n; i++) {
      const x = ((i % COLS) - 1) * W;
      const z = -Math.floor(i / COLS) * D;
      const s = state[i];
      const k = s ? 1 : 0;
      // A broken one: the crate has burst flat and the pot is gone.
      E.set(s === 2 ? 0.1 : 0, s === 2 ? 0.3 * (i % 2 ? 1 : -1) : 0, s === 2 ? 0.12 : 0);
      M.compose(P.set(x, s === 2 ? 0.05 : 0.15, z), Q.setFromEuler(E), S.set(k, s === 2 ? 0.32 : k, k));
      this.box.setMatrixAt(i, M);
      M.compose(P.set(x, 0.27, z), Q.identity(), S.setScalar(s === 1 ? 1 : 0));
      this.pots.setMatrixAt(i, M);
    }
    this.box.instanceMatrix.needsUpdate = this.pots.instanceMatrix.needsUpdate = true;
    this.box.computeBoundingSphere();
    this.pots.computeBoundingSphere();
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of [this.box, this.pots]) {
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
      m.dispose();
    }
  }
}

/** Flowers and ribbons on the bonnet, the roof and the door handles of the bride's car. */
export class Flowers {
  constructor(v) {
    const { halfLength: L, halfWidth: W, height: H } = v;
    const at = []; // [x, y, z, size]
    for (let i = 0; i < 26; i++) {
      // A heart on the bonnet, a garland across the back of it.
      const a = (i / 16) * Math.PI * 2;
      if (i < 16) at.push([Math.sin(a) ** 3 * 0.42, H * 0.665, L * 0.66 + (0.36 * Math.cos(a) - 0.13 * Math.cos(2 * a) - 0.06 * Math.cos(3 * a)), 0.085]);
      else at.push([((i - 20.5) / 5) * W * 0.72, H + 0.01, -0.12 + Math.abs(i - 20.5) * 0.03, 0.09]);
    }
    for (const x of [-1, 1]) for (const z of [0.05, -0.85]) at.push([x * (W + 0.02), H * 0.56, z, 0.07]);
    this.group = new THREE.Group();
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, flatShading: true }), at.length);
    const tint = new THREE.Color();
    at.forEach(([x, y, z, s], i) => {
      this.mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q.identity(), S.set(s, s * 0.8, s)));
      this.mesh.setColorAt(i, tint.set(['#e8568f', '#ffffff', '#d92f4b', '#ffd0e0'][i % 4]));
    });
    const ribbon = new THREE.MeshStandardMaterial({ color: '#fff4f8', roughness: 0.6 });
    for (const x of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, L * 0.62), ribbon);
      r.position.set(x * W * 0.42, H * 0.65, L * 0.64);
      r.rotation.y = x * -0.3;
      this.group.add(r);
    }
    this.group.add(this.mesh);
    v.bodyGroup.add(this.group);
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    this.mesh.dispose();
  }
}

/** The snatched handbag: on the thief's shoulder, then lying in the street. */
export class BagProp {
  constructor(scene, v) {
    this.scene = scene;
    this.group = new THREE.Group();
    const leather = new THREE.MeshStandardMaterial({ color: '#a2572b', roughness: 0.55 });
    const brass = new THREE.MeshStandardMaterial({ color: '#e0b04a', roughness: 0.35, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.14), leather);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.12, 0.155), new THREE.MeshStandardMaterial({ color: '#7f3f1c', roughness: 0.6 }));
    flap.position.y = 0.08;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.17), brass);
    lock.position.y = 0.02;
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.014, 6, 16, Math.PI), leather);
    strap.position.y = 0.13;
    body.castShadow = true;
    this.group.add(body, flap, lock, strap);
    if (v) {
      this.group.position.set(0.24, 1.0, -0.42);
      this.group.rotation.y = Math.PI / 2;
      v.bodyGroup.add(this.group);
    }
  }

  lay(x, z) {
    this.group.removeFromParent();
    this.group.position.set(x, groundHeightAt(x, z) + 0.09, z);
    this.group.rotation.set(-1.35, 0.6, 0);
    this.group.scale.setScalar(1.35);
    this.scene.add(this.group);
  }

  take() {
    this.group.removeFromParent();
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
  }
}

/** Planks nailed over a shop front; they fly off as it is smashed up. shop: { x, z, nx, nz, w }. */
export class Boards {
  constructor(scene, { x, z, nx, nz, w }) {
    const cols = Math.max(2, Math.round(w / 2.4));
    this.n = cols * 3;
    const wide = w / cols;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(wide * 1.04, 0.24, 0.05), new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.9 }), this.n);
    const g = groundHeightAt(x + nx, z + nz);
    this.at = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < cols; c++) this.at.push([(c + 0.5) * wide - w / 2, g + 0.7 + r * 0.62 + (((c * 7 + r * 3) % 5) - 2) * 0.03, (((c * 5 + r * 11) % 7) - 3) * 0.022]);
    // (They do not come off one after the other: some here, some there.)
    this.order = this.at.map((_, i) => (i * 7 + 3) % this.n);
    if (new Set(this.order).size < this.n) this.order = this.at.map((_, i) => i);
    this.mesh.position.set(x + nx * 0.16, 0, z + nz * 0.16);
    this.mesh.rotation.y = Math.atan2(nx, nz);
    scene.add(this.mesh);
    this.set(1);
  }

  set(k) {
    const on = Math.ceil(k * this.n - 1e-6);
    if (on === this.on) return;
    this.on = on;
    this.order.forEach((i, rank) => {
      const [x, y, tilt] = this.at[i];
      this.mesh.setMatrixAt(i, M.compose(P.set(x, y, 0), Q.setFromEuler(E.set(0, 0, tilt)), S.setScalar(rank < on ? 1 : 0)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}

export const PROPS = { foodbox: FoodBox, crates: Crates, flowers: Flowers };
