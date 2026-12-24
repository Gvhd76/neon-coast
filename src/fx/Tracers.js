import * as THREE from 'three';
import { TRACER } from '../config/weapons.js';

// Streaks of light where bullets fly: a fixed set of quads that turn to the camera, one draw call.

export class Tracers {
  constructor(scene) {
    const n = TRACER.max;
    this.items = Array.from({ length: n }, () => ({ on: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, far: 0, age: 0, hostile: false }));
    this.next = 0;
    this.live = 0;
    this.pos = new Float32Array(n * 12);
    this.col = new Float32Array(n * 12);
    const geo = new THREE.BufferGeometry();
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    geo.setIndex(idx);
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  add(x0, y0, z0, x1, y1, z1, hostile = false) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % TRACER.max;
    const l = Math.hypot(x1 - x0, y1 - y0, z1 - z0) || 1e-3;
    it.on = true;
    it.x = x0;
    it.y = y0;
    it.z = z0;
    it.dx = (x1 - x0) / l;
    it.dy = (y1 - y0) / l;
    it.dz = (z1 - z0) / l;
    it.far = l;
    it.age = 0;
    it.hostile = hostile;
  }

  update(dt, cam) {
    const { pos: P, col: C } = this;
    let n = 0;
    for (const it of this.items) {
      if (!it.on) continue;
      // From the first picture on part of the streak is out of the barrel.
      const head = Math.min(it.far, 3 + it.age * TRACER.speed);
      const tail = Math.max(0, 3 + it.age * TRACER.speed - TRACER.length);
      it.age += dt;
      if (tail >= it.far - 0.01 && it.age > TRACER.least + dt) {
        it.on = false;
        continue;
      }
      const a = Math.min(tail, it.far * 0.6);
      const x0 = it.x + it.dx * a;
      const y0 = it.y + it.dy * a;
      const z0 = it.z + it.dz * a;
      const x1 = it.x + it.dx * head;
      const y1 = it.y + it.dy * head;
      const z1 = it.z + it.dz * head;
      // Sideways as the camera sees it, and never thinner than about a pixel.
      const mx = (x0 + x1) / 2 - cam.x;
      const my = (y0 + y1) / 2 - cam.y;
      const mz = (z0 + z1) / 2 - cam.z;
      let sx = it.dy * mz - it.dz * my;
      let sy = it.dz * mx - it.dx * mz;
      let sz = it.dx * my - it.dy * mx;
      const w = Math.max(TRACER.width, Math.hypot(mx, my, mz) * 0.0012) / (Math.hypot(sx, sy, sz) || 1);
      sx *= w;
      sy *= w;
      sz *= w;
      const o = n * 12;
      P[o] = x0 - sx;
      P[o + 1] = y0 - sy;
      P[o + 2] = z0 - sz;
      P[o + 3] = x0 + sx;
      P[o + 4] = y0 + sy;
      P[o + 5] = z0 + sz;
      P[o + 6] = x1 + sx;
      P[o + 7] = y1 + sy;
      P[o + 8] = z1 + sz;
      P[o + 9] = x1 - sx;
      P[o + 10] = y1 - sy;
      P[o + 11] = z1 - sz;
      const g = it.hostile ? 0.45 : 0.8;
      const b = it.hostile ? 0.28 : 0.42;
      for (let i = 0; i < 4; i++) {
        const k = i < 2 ? 0.03 : 1.1;
        C[o + i * 3] = k;
        C[o + i * 3 + 1] = g * k;
        C[o + i * 3 + 2] = b * k;
      }
      n++;
    }
    this.live = n;
    this.mesh.geometry.setDrawRange(0, n * 6);
    this.mesh.visible = n > 0;
    if (n) this.posAttr.needsUpdate = this.colAttr.needsUpdate = true;
  }

  clear() {
    for (const it of this.items) it.on = false;
  }
}
