import * as THREE from 'three';
import { segmentVsSolid } from '../physics/Collision.js';
import { LENS_SURF } from './CarDetails.js';

// What a car is to a bullet. The bodywork stops it; a window only breaks, and the bullet flies on
// through the cabin. The shape comes from the car's own model: along its length, slice by slice,
// how high the body reaches and between which heights there is glass.
//
// (Car frame: +z forward, +y up, +x to the left; heights from the ground under the wheels.)

export const PANES = { front: 0, rear: 1, left: 2, right: 3, all: 15 };

const SLICES = 18;
const SILL = 0.15; // bullets pass under a car below this
const ROOF = 0.06; // thickness of the roof
const STEP = 0.05;
const SHELLS = new WeakMap(); // glass (or body) geometry -> shell

/** Calls fn with the corners (as offsets into the positions) of each triangle; `panes`: only of windows, not of lamps. */
function triangles(geo, fn, panes = false) {
  const I = geo.index?.array;
  const S = panes && geo.attributes.aSurf;
  const all = I ? I.length : geo.attributes.position.count;
  const end = Math.min(all, geo.drawRange.start + geo.drawRange.count);
  for (let i = geo.drawRange.start; i + 2 < end; i += 3) {
    const a = I ? I[i] : i;
    if (S && S.getX(a) >= LENS_SURF) continue;
    fn(a, I ? I[i + 1] : i + 1, I ? I[i + 2] : i + 2);
  }
}

/** Highest (and lowest) points of a mesh in each slice between z0 and z1. */
function profile(geo, z0, z1, fn, panes) {
  const P = geo.attributes.position.array;
  const w = (z1 - z0) / SLICES;
  triangles(geo, (...T) => {
    const [z, y] = [T.map((i) => P[i * 3 + 2]), T.map((i) => P[i * 3 + 1])];
    const i0 = Math.max(0, Math.floor((Math.min(...z) - z0) / w));
    const i1 = Math.min(SLICES - 1, Math.floor((Math.max(...z) - z0) / w));
    for (let i = i0; i <= i1; i++) {
      // (The edges of the triangle, cut to the slice.)
      const lo = z0 + i * w;
      const hi = lo + w;
      for (let p = 0; p < 3; p++) {
        const q = (p + 1) % 3;
        const dz = z[q] - z[p];
        let t0 = 0;
        let t1 = 1;
        if (Math.abs(dz) > 1e-6) {
          const u = (lo - z[p]) / dz;
          const x = (hi - z[p]) / dz;
          t0 = Math.max(0, Math.min(u, x));
          t1 = Math.min(1, Math.max(u, x));
        } else if (z[p] < lo || z[p] > hi) continue;
        if (t0 > t1) continue;
        for (const t of [t0, t1]) fn(i, y[p] + (y[q] - y[p]) * t);
      }
    }
  }, panes);
}

/** { z0, w, top[], sill[] }: `sill` is where the windows of a slice begin (Infinity: no glass). */
export function shellOf(v) {
  const key = v.geo.glass || v.geo.body;
  let S = SHELLS.get(key);
  if (S) return S;
  const z0 = -v.halfLength;
  const z1 = v.halfLength;
  S = { z0, w: (z1 - z0) / SLICES, top: new Float32Array(SLICES).fill(0.4), sill: new Float32Array(SLICES).fill(Infinity), mid: 0 };
  // (Light bars, taxi signs and aerials do not count.)
  const most = v.height + 0.02;
  profile(v.geo.body, z0, z1, (i, y) => {
    if (y > S.top[i] && y <= most) S.top[i] = y;
  });
  const g = v.geo.glass;
  if (g && g.attributes.position.count) {
    let a = Infinity;
    let b = -Infinity;
    profile(g, z0, z1, (i, y) => {
      if (y < S.sill[i]) S.sill[i] = y;
      if (y + ROOF > S.top[i]) S.top[i] = Math.min(most, y + ROOF);
      a = Math.min(a, i);
      b = Math.max(b, i);
    }, true);
    S.mid = z0 + ((a + b + 1) / 2) * S.w;
  }
  SHELLS.set(key, S);
  return S;
}

/** How high the car is at z along its length (m above the ground). */
export function heightAt(v, z) {
  if (v.bike) return v.height;
  const S = shellOf(v);
  return S.top[Math.max(0, Math.min(SLICES - 1, Math.floor((z - S.z0) / S.w)))];
}

const HIT = { t: Infinity, panes: [] };

/**
 * A bullet from o along s (the whole way), up to the share `most` of it. Returns { t, panes }: t is
 * the share at which the bodywork stops it (Infinity: it does not), panes the windows it passes,
 * [share, pane] each. `full`: somebody sits inside, nothing gets out of the cabin again.
 * `over`: the shooter is behind it and holds the gun over its roof, which is not in the way.
 */
export function shellCast(v, ox, oy, oz, sx, sy, sz, most = 1, full = false, over = false) {
  HIT.t = Infinity;
  HIT.panes.length = 0;
  if (v.bike) {
    HIT.t = segmentVsSolid(ox, oy, oz, sx, sy, sz, v.box, v.y + SILL, v.y + v.height);
    return HIT;
  }
  const c = Math.cos(v.h);
  const n = Math.sin(v.h);
  const rx = ox - v.x;
  const rz = oz - v.z;
  const lx = rx * c - rz * n;
  const lz = rx * n + rz * c;
  const dx = sx * c - sz * n;
  const dz = sx * n + sz * c;
  let t0 = 0;
  let t1 = most;
  for (const [p, d, h] of [[lx, dx, v.halfWidth], [lz, dz, v.halfLength]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return HIT;
      continue;
    }
    const a = (-h - p) / d;
    const b = (h - p) / d;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 >= t1) return HIT;
  const S = shellOf(v);
  const y0 = oy - v.y;
  // Nothing to look at when it passes over the car or under it.
  if (Math.min(y0 + sy * t0, y0 + sy * t1) > v.height + 0.02 || Math.max(y0 + sy * t0, y0 + sy * t1) < SILL) return HIT;
  const len = Math.hypot(sx, sy, sz) * (t1 - t0);
  const k = Math.min(160, Math.max(2, Math.ceil(len / STEP)));
  let was = 0; // 0 outside, 1 in the cabin
  let pane = true;
  for (let i = 0; i <= k; i++) {
    const t = t0 + ((t1 - t0) * i) / k;
    const y = y0 + sy * t;
    const z = lz + dz * t;
    const j = Math.max(0, Math.min(SLICES - 1, Math.floor((z - S.z0) / S.w)));
    let now = 0;
    if (y > SILL && y < S.top[j]) now = y > S.sill[j] && (over || y < S.top[j] - ROOF) ? 1 : 2;
    if (now === 1) pane = y < S.top[j] - ROOF;
    if (now === 2) {
      HIT.t = t;
      return HIT;
    }
    if (now !== was) {
      if (pane) HIT.panes.push([t, paneAt(v, S, lx + dx * t, z)]);
      if (now && full) {
        HIT.t = Math.min(t1, t + 0.35 / Math.hypot(sx, sy, sz));
        return HIT;
      }
    }
    was = now;
  }
  // Out through the window on the far side.
  if (was && pane) HIT.panes.push([t1, paneAt(v, S, lx + dx * t1, lz + dz * t1)]);
  return HIT;
}

function paneAt(v, S, x, z) {
  if (Math.abs(x) > v.halfWidth * 0.7) return x > 0 ? PANES.left : PANES.right;
  return z > S.mid ? PANES.front : PANES.rear;
}

const CUT = new WeakMap(); // glass geometry -> { mask: geometry }

/** The windows of a car without those whose bit is set in `gone` (shared by all cars of a model). */
export function glassWithout(glass, gone) {
  if (!gone || !glass) return glass;
  let C = CUT.get(glass);
  if (!C) CUT.set(glass, (C = {}));
  if (C[gone]) return C[gone];
  const N = glass.attributes.normal;
  const L = glass.attributes.aSurf;
  const idx = [];
  triangles(glass, (a, b, c) => {
    const nx = N.getX(a) + N.getX(b) + N.getX(c);
    const nz = N.getZ(a) + N.getZ(b) + N.getZ(c);
    const pane = Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? PANES.left : PANES.right) : nz > 0 ? PANES.front : PANES.rear;
    if (!(gone & (1 << pane)) || L?.getX(a) >= LENS_SURF) idx.push(a, b, c);
  });
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(glass.attributes)) g.setAttribute(k, a);
  g.setIndex(idx);
  g.boundingSphere = glass.boundingSphere;
  return (C[gone] = g);
}
