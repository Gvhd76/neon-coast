import * as THREE from 'three';
import { groundHeightAt, surfaceAt } from '../world/CityLayout.js';

const CAP = 1000; // segments (ring buffer)
const HALF_W = 0.115;
const LIFE = 45; // seconds until a mark has worn away...
const FADE = 15; // ...fading over the last few of them
const STEP = 0.4; // metres per segment

/** One wheel's trail: where the last segment ended, and its edge so segments join up. */
const trail = () => ({ on: false, x: 0, z: 0, nx: 0, nz: 0, a: 0 });

/**
 * Tyre marks: one dynamic mesh with a ring buffer of quads. The rear wheels lay rubber while
 * sliding or spinning up and all four under hard braking; marks wear off with time and only the
 * changed part of the buffers is sent to the GPU.
 */
export class SkidMarks {
  constructor(scene) {
    this.pos = new Float32Array(CAP * 4 * 3);
    this.col = new Float32Array(CAP * 4 * 4);
    this.alpha = new Float32Array(CAP * 2); // strength at the start and end of each segment
    this.born = new Float32Array(CAP).fill(-1e9);
    const idx = [];
    for (let i = 0; i < CAP; i++) {
      const b = i * 4;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    for (let i = 0; i < CAP * 4; i++) this.col.set([0.012, 0.012, 0.014, 0], i * 4);
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('color', this.colAttr);
    g.setIndex(idx);
    this.whole = false;
    this.colAttr.onUpload(() => (this.whole = false));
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
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.next = 0;
    this.time = 0;
    this.ageT = 0;
    this.live = 0; // segments still visible at the last ageing pass
    this.dirty = 0; // segments written since the last upload
    this.tracks = new Map(); // vehicle id -> a trail for each wheel
  }

  /**
   * Call once per frame for each vehicle near the camera. Returns how hard the rear tyres are
   * smoking (0..1).
   */
  track(v) {
    const surf = surfaceAt(v.x, v.z);
    const hard = surf === 'asphalt' || surf === 'concrete';
    const slide = v.speed > 3 ? Math.min(1, Math.max(0, (v.slip - 0.14) * 2.4)) : 0;
    const locked = v.speed > 3 ? v.lock * Math.min(1, v.speed / 9) : 0;
    const rear = hard ? Math.max(slide, locked * 0.8, v.spin) : 0;
    const front = hard && v.speed > 9 && v.brk > 0.9 ? 0.45 : hard && v.drift > 0.3 ? slide * 0.35 : 0;
    let t = this.tracks.get(v.id);
    if (rear < 0.06 && front < 0.06) {
      if (t) for (const w of t) w.on = false;
      return 0;
    }
    if (!t) this.tracks.set(v.id, (t = [trail(), trail(), trail(), trail()]));
    const c = Math.cos(v.rh);
    const s = Math.sin(v.rh);
    const wheels = v.info.wheels;
    for (let k = 0; k < wheels.length; k++) {
      const w = wheels[k];
      const a = w.front ? front : Math.max(rear, front);
      const p = t[k];
      if (a < 0.06) {
        p.on = false;
        continue;
      }
      const x = v.rx + w.x * c + w.z * s;
      const z = v.rz - w.x * s + w.z * c;
      if (!p.on) {
        p.on = true;
        p.x = x;
        p.z = z;
        p.nx = p.nz = 0;
        p.a = 0; // marks start soft
        continue;
      }
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < STEP) continue;
      if (d > 4) {
        p.on = false;
        continue;
      }
      this.add(p, x, z, 0.2 + a * 0.55);
    }
    return rear;
  }

  add(p, x, z, a) {
    const dx = x - p.x;
    const dz = z - p.z;
    const l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * HALF_W;
    const nz = (dx / l) * HALF_W;
    if (!p.nx && !p.nz) {
      p.nx = nx;
      p.nz = nz;
    }
    const y0 = groundHeightAt(p.x, p.z) + 0.015;
    const y1 = groundHeightAt(x, z) + 0.015;
    const i = this.next;
    this.next = (this.next + 1) % CAP;
    const P = this.pos;
    let b = i * 12;
    P[b++] = p.x + p.nx; P[b++] = y0; P[b++] = p.z + p.nz;
    P[b++] = p.x - p.nx; P[b++] = y0; P[b++] = p.z - p.nz;
    P[b++] = x + nx; P[b++] = y1; P[b++] = z + nz;
    P[b++] = x - nx; P[b++] = y1; P[b] = z - nz;
    this.alpha[i * 2] = p.a;
    this.alpha[i * 2 + 1] = a;
    this.born[i] = this.time;
    this.shade(i, 1);
    p.x = x;
    p.z = z;
    p.nx = nx;
    p.nz = nz;
    p.a = a;
    this.dirty++;
    this.live++;
  }

  shade(i, k) {
    const C = this.col;
    const b = i * 16;
    C[b + 3] = C[b + 7] = this.alpha[i * 2] * k;
    C[b + 11] = C[b + 15] = this.alpha[i * 2 + 1] * k;
  }

  update(dt = 0) {
    this.time += dt;
    this.ageT += dt;
    if (this.dirty) {
      this.upload(this.posAttr, 12);
      this.upload(this.colAttr, 16);
      this.dirty = 0;
    }
    // Wear: twice a second is plenty for a slow fade.
    if (this.ageT > 0.5) {
      this.ageT = 0;
      let live = 0;
      let changed = false;
      for (let i = 0; i < CAP; i++) {
        const age = this.time - this.born[i];
        if (age > LIFE + 1) continue;
        live++;
        if (age < LIFE - FADE) continue;
        this.shade(i, Math.max(0, (LIFE - age) / FADE));
        changed = true;
      }
      this.live = live;
      if (changed) this.sendAll();
    }
    this.mesh.visible = this.live > 0;
  }

  /** Send only the new segments; `whole` (reset once uploaded) asks for the entire buffer. */
  upload(attr, stride) {
    const n = this.dirty;
    if (n > CAP / 2 || attr.updateRanges.length > 40) this.whole = true;
    if (this.whole) attr.clearUpdateRanges();
    else {
      const from = (this.next - n + CAP) % CAP;
      const first = Math.min(n, CAP - from);
      attr.addUpdateRange(from * stride, first * stride);
      if (n > first) attr.addUpdateRange(0, (n - first) * stride);
    }
    attr.needsUpdate = true;
  }

  sendAll() {
    this.whole = true;
    for (const a of [this.posAttr, this.colAttr]) {
      a.clearUpdateRanges();
      a.needsUpdate = true;
    }
  }

  forget(v) {
    this.tracks.delete(v.id);
  }

  clear() {
    this.alpha.fill(0);
    this.born.fill(-1e9);
    for (let i = 0; i < CAP; i++) this.shade(i, 0);
    this.live = 0;
    this.sendAll();
    this.tracks.clear();
  }
}
