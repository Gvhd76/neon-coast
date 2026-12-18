import * as THREE from 'three';
import { groundHeightAt, surfaceAt } from '../world/CityLayout.js';

const CAP = 900; // segments (ring buffer)
const HALF_W = 0.13;

/**
 * Tyre marks: one dynamic mesh with a ring buffer of quads. Rear wheels lay rubber while
 * sliding, braking hard or spinning up; the oldest marks are recycled.
 */
export class SkidMarks {
  constructor(scene) {
    this.pos = new Float32Array(CAP * 4 * 3);
    this.col = new Float32Array(CAP * 4 * 4);
    const idx = [];
    for (let i = 0; i < CAP; i++) {
      const b = i * 4;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('color', this.colAttr);
    g.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.next = 0;
    this.dirty = false;
    this.tracks = new Map(); // vehicle id -> [left, right] last points
  }

  /** Call once per frame for each vehicle near the camera. */
  track(v) {
    let t = this.tracks.get(v.id);
    if (!t) {
      t = [null, null];
      this.tracks.set(v.id, t);
    }
    const sliding = v.speed > 3 && (v.slip > 0.22 || (v.handbrake && v.speed > 4) || (v.brake > 0.5 && v.forward > 9) || (v.throttle > 0.9 && v.forward > 0 && v.forward < 6 && v.spec.accel > 11));
    const surf = surfaceAt(v.x, v.z);
    const on = sliding && (surf === 'asphalt' || surf === 'concrete');
    const intensity = Math.min(0.55, 0.22 + v.slip * 0.5);
    const c = Math.cos(v.h);
    const s = Math.sin(v.h);
    const rear = v.info.wheels.filter((w) => !w.front);
    for (let k = 0; k < 2; k++) {
      const w = rear[k];
      if (!w || !on) {
        t[k] = null;
        continue;
      }
      const x = v.x + w.x * c + w.z * s;
      const z = v.z - w.x * s + w.z * c;
      const p = t[k];
      if (!p) {
        t[k] = { x, z };
        continue;
      }
      const dx = x - p.x;
      const dz = z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.35) continue;
      if (d > 3) {
        t[k] = { x, z };
        continue;
      }
      this.add(p.x, p.z, x, z, intensity);
      t[k] = { x, z };
    }
    return on;
  }

  add(x0, z0, x1, z1, a) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * HALF_W;
    const nz = (dx / l) * HALF_W;
    const y0 = groundHeightAt(x0, z0) + 0.015;
    const y1 = groundHeightAt(x1, z1) + 0.015;
    const i = this.next;
    this.next = (this.next + 1) % CAP;
    const P = this.pos;
    const b = i * 12;
    P.set([x0 + nx, y0, z0 + nz, x0 - nx, y0, z0 - nz, x1 + nx, y1, z1 + nz, x1 - nx, y1, z1 - nz], b);
    const C = this.col;
    const cb = i * 16;
    for (let k = 0; k < 4; k++) C.set([0.05, 0.05, 0.06, a], cb + k * 4);
    this.dirty = true;
  }

  update() {
    if (!this.dirty) return;
    this.dirty = false;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  forget(v) {
    this.tracks.delete(v.id);
  }

  clear() {
    this.pos.fill(0);
    this.col.fill(0);
    this.dirty = true;
    this.tracks.clear();
  }
}
