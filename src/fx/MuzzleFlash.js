import * as THREE from 'three';
import { FLASH } from '../config/weapons.js';

// The flame at the muzzle: a few pooled instances of three crossed blades along the barrel and a star
// across it, for a couple of frames. Drawn brighter than white, so it glows.

const MAX = 10;

function geometry() {
  const pos = [];
  const uv = [];
  const quad = (a, b, c, d, u0, u1) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
  };
  // (Along +z from the muzzle; the left half of the picture is the flame from the side.)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const x = Math.cos(a) / 2;
    const y = Math.sin(a) / 2;
    quad([-x, -y, -0.08], [-x, -y, 1], [x, y, 1], [x, y, -0.08], 0, 0.5);
  }
  quad([-0.5, -0.5, 0.1], [0.5, -0.5, 0.1], [0.5, 0.5, 0.1], [-0.5, 0.5, 0.1], 0.5, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Left: a tongue of fire, from the left edge to the right. Right: a star of uneven spikes. */
function picture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S * 2;
  c.height = S;
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  const blob = (x, y, rx, ry, a) => {
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    q.addColorStop(0, `rgba(255,255,255,${a})`);
    q.addColorStop(0.45, `rgba(255,255,255,${a * 0.42})`);
    q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  blob(S * 0.3, S / 2, S * 0.29, S * 0.2, 1);
  blob(S * 0.5, S / 2, S * 0.46, S * 0.11, 0.9);
  blob(S * 0.42, S * 0.4, S * 0.26, S * 0.07, 0.5);
  blob(S * 0.4, S * 0.61, S * 0.24, S * 0.06, 0.5);
  blob(S * 1.5, S / 2, S * 0.2, S * 0.2, 1);
  for (const [a, l] of [[0.1, 0.49], [1.25, 0.36], [2.3, 0.46], [3.5, 0.34], [4.35, 0.48], [5.4, 0.38]]) {
    g.save();
    g.translate(S * 1.5, S / 2);
    g.rotate(a);
    g.translate(S * l * 0.5, 0);
    blob(0, 0, S * l * 0.5, S * 0.055, 0.85);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

export class MuzzleFlash {
  constructor(scene) {
    const mat = new THREE.MeshBasicMaterial({ map: picture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    mat.color.setRGB(...FLASH.color).multiplyScalar(4);
    this.mesh = new THREE.InstancedMesh(geometry(), mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.items = Array.from({ length: MAX }, () => ({ t: 0, x: 0, y: 0, z: 0, q: new THREE.Quaternion(), long: 1, wide: 1 }));
    this.next = 0;
  }

  /** One shot of gun `id` from the muzzle at (x, y, z) towards (dx, dy, dz). */
  add(id, x, y, z, dx, dy, dz) {
    const F = FLASH[id] || FLASH.pistol;
    const it = this.items[this.next];
    this.next = (this.next + 1) % MAX;
    const r = 0.8 + Math.random() * 0.4;
    it.t = FLASH.time;
    it.x = x;
    it.y = y;
    it.z = z;
    it.long = F.long * r;
    it.wide = F.wide * (1.7 - r * 0.7);
    it.q.setFromUnitVectors(Z, _d.set(dx, dy, dz).normalize()).multiply(_r.setFromAxisAngle(Z, Math.random() * Math.PI));
  }

  update(dt) {
    let n = 0;
    for (const it of this.items) {
      if (it.t <= 0) continue;
      const k = 0.6 + 0.4 * (it.t / FLASH.time);
      _m.compose(_p.set(it.x, it.y, it.z), _q.copy(it.q), _s.set(it.wide * k, it.wide * k, it.long * k));
      this.mesh.setMatrixAt(n++, _m);
      it.t -= dt;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const it of this.items) it.t = 0;
  }
}
