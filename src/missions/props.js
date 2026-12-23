import * as THREE from 'three';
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
    this.group.position.set(0, 1.08, -0.8);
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
    this.group.position.set(0, 1.01, -0.76);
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

export const PROPS = { foodbox: FoodBox, crates: Crates };
