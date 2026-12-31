import * as THREE from 'three';

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/**
 * Accumulates flat-shaded, vertex-coloured triangles into one BufferGeometry.
 * Merging the whole city into a handful of these keeps draw calls low on mobile.
 */
export class MeshBuilder {
  constructor({ uv = false, extra = null } = {}) {
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.uv = uv ? [] : null;
    this.extra = {};
    if (extra) for (const [k, size] of Object.entries(extra)) this.extra[k] = { size, data: [] };
  }

  get vertexCount() {
    return this.pos.length / 3;
  }

  _vert(p, n, color, uv, extras) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(color.r, color.g, color.b);
    if (this.uv) this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
    for (const k in this.extra) {
      const e = this.extra[k];
      const v = extras && extras[k];
      if (e.size === 1) e.data.push(v ?? 0);
      else for (let i = 0; i < e.size; i++) e.data.push(v ? v[i] : 0);
    }
  }

  /** Triangle a,b,c (counter-clockwise seen from the front). */
  tri(a, b, c, color, uvs = null, extras = null) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _a.cross(_b).normalize();
    const n = [_a.x, _a.y, _a.z];
    this._vert(a, n, color, uvs && uvs[0], extras);
    this._vert(b, n, color, uvs && uvs[1], extras);
    this._vert(c, n, color, uvs && uvs[2], extras);
  }

  /** Triangle with its own normal and colour at each corner (soft shading). */
  triN(a, b, c, na, nb, nc, ca, cb, cc) {
    this._vert(a, na, ca, null, null);
    this._vert(b, nb, cb, null, null);
    this._vert(c, nc, cc, null, null);
  }

  /** Quad a,b,c,d counter-clockwise seen from the front. */
  quad(a, b, c, d, color, uvs = null, extras = null) {
    this.tri(a, b, c, color, uvs && [uvs[0], uvs[1], uvs[2]], extras);
    this.tri(a, c, d, color, uvs && [uvs[0], uvs[2], uvs[3]], extras);
  }

  /** Horizontal quad (facing up) from x0,z0 to x1,z1 at height y. */
  flat(x0, z0, x1, z1, y, color, uvScale = 0) {
    const uvs = uvScale ? [[x0 / uvScale, z1 / uvScale], [x1 / uvScale, z1 / uvScale], [x1 / uvScale, z0 / uvScale], [x0 / uvScale, z0 / uvScale]] : null;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], color, uvs);
  }

  /** Horizontal polygon (points [[x, z], ...], any winding, may be concave) facing up. */
  poly(points, y, color, uvScale = 0) {
    const contour = points.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [i, j, k] of tris) {
      let a = points[i];
      let b = points[j];
      const c = points[k];
      // Wind so the face points up (+y).
      if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) [a, b] = [b, a];
      const uv = uvScale ? [[a[0] / uvScale, a[1] / uvScale], [b[0] / uvScale, b[1] / uvScale], [c[0] / uvScale, c[1] / uvScale]] : null;
      this.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], color, uv);
    }
  }

  /** Flat ring (annulus) facing up, between radii r0 < r1, optionally an arc a0..a1 (radians, x/z plane). */
  ring(cx, cz, r0, r1, y, color, segs = 32, a0 = 0, a1 = Math.PI * 2) {
    for (let i = 0; i < segs; i++) {
      const t0 = a0 + ((a1 - a0) * i) / segs;
      const t1 = a0 + ((a1 - a0) * (i + 1)) / segs;
      const p = (r, t) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r];
      const q = [p(r1, t0), p(r1, t1), p(r0, t1), p(r0, t0)];
      // cos/sin in x/z turns clockwise seen from above: flip so the quad faces up.
      this.quad(q[3], q[2], q[1], q[0], color);
    }
  }

  /**
   * Axis-aligned (optionally Y-rotated) box. Centre (cx, cy, cz) is the box centre.
   * opts.top / opts.bottom / opts.sides to skip faces; opts.topColor / opts.sideColor override.
   */
  box(cx, cy, cz, sx, sy, sz, color, opts = {}) {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const rot = opts.rotY || 0;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const p000 = P(-hx, -hy, -hz);
    const p100 = P(hx, -hy, -hz);
    const p110 = P(hx, hy, -hz);
    const p010 = P(-hx, hy, -hz);
    const p001 = P(-hx, -hy, hz);
    const p101 = P(hx, -hy, hz);
    const p111 = P(hx, hy, hz);
    const p011 = P(-hx, hy, hz);
    const side = opts.sideColor || color;
    const top = opts.topColor || color;
    if (opts.sides !== false) {
      this.quad(p001, p101, p111, p011, opts.frontColor || side); // +z
      this.quad(p100, p000, p010, p110, opts.backColor || side); // -z
      this.quad(p101, p100, p110, p111, side); // +x
      this.quad(p000, p001, p011, p010, side); // -x
    }
    if (opts.top !== false) this.quad(p011, p111, p110, p010, top);
    if (opts.bottom) this.quad(p000, p100, p101, p001, opts.bottomColor || side);
  }

  /** Box given by min/max corners. */
  boxMinMax(x0, y0, z0, x1, y1, z1, color, opts) {
    this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, color, opts);
  }

  /** Append a Three.js geometry transformed by a matrix, flat shaded with a single colour. */
  addGeometry(geometry, matrix, color, colorFn = null) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.attributes.position;
    const pts = [];
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      pts.push([_v.x, _v.y, _v.z]);
    }
    for (let i = 0; i < pts.length; i += 3) {
      const col = colorFn ? colorFn(pts[i], pts[i + 1], pts[i + 2], i / 3) : color;
      this.tri(pts[i], pts[i + 1], pts[i + 2], col);
    }
    if (g !== geometry) g.dispose();
  }

  /** Cylinder/cone along Y with base centre at (x, y, z). */
  cylinder(x, y, z, rTop, rBottom, h, segs, color, opts = {}) {
    const key = `${segs}|${opts.open ? 1 : 0}`;
    let base = CYL_CACHE.get(key);
    if (!base) {
      base = new THREE.CylinderGeometry(1, 1, 1, segs, 1, !!opts.open);
      base.translate(0, 0.5, 0);
      CYL_CACHE.set(key, base);
    }
    // Build manually to support different top/bottom radii from the unit cylinder.
    const g = base.index ? base.toNonIndexed() : base.clone();
    const pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const yy = pa.getY(i);
      const r = rBottom + (rTop - rBottom) * yy;
      pa.setXYZ(i, pa.getX(i) * r, yy * h, pa.getZ(i) * r);
    }
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    if (opts.rotX || opts.rotZ || opts.rotY) {
      m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(opts.rotX || 0, opts.rotY || 0, opts.rotZ || 0)));
    }
    this.addGeometry(g, m, color, opts.colorFn || null);
    g.dispose();
  }

  /**
   * A round pipe along a path [[x, y, z, radius], ...] with soft shading. color: one colour, or
   * (t 0..1 along it, k of the side, segs) => colour.
   */
  tube(path, segs, color, { cap = false, flutes = 0 } = {}) {
    const rings = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)];
      const b = path[Math.min(path.length - 1, i + 1)];
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize();
      const v = new THREE.Vector3().crossVectors(d, u);
      const lean = (a[3] - b[3]) / (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1);
      return Array.from({ length: segs + 1 }, (_, k) => {
        const t = (k / segs) * Math.PI * 2;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        const r = p[3] * (flutes && k % 2 ? 1 - flutes : 1);
        const n = new THREE.Vector3(u.x * c + v.x * s + d.x * lean, u.y * c + v.y * s + d.y * lean, u.z * c + v.z * s + d.z * lean).normalize();
        const at = i / (path.length - 1);
        return { p: [p[0] + (u.x * c + v.x * s) * r, p[1] + (u.y * c + v.y * s) * r, p[2] + (u.z * c + v.z * s) * r], n: [n.x, n.y, n.z], c: typeof color === 'function' ? color(at, k % segs, segs) : color };
      });
    });
    const tri = (a, b, c) => this.triN(a.p, b.p, c.p, a.n, b.n, c.n, a.c, b.c, c.c);
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < segs; k++) {
        const [a, b, c, d] = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
        tri(a, b, c);
        tri(a, c, d);
      }
    }
    if (cap) {
      const e = rings.at(-1);
      for (let k = 1; k + 1 < segs; k++) this.tri(e[0].p, e[k].p, e[k + 1].p, e[0].c);
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const k in this.extra) {
      const e = this.extra[k];
      g.setAttribute(k, new THREE.Float32BufferAttribute(e.data, e.size));
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const CYL_CACHE = new Map();

/** Colour helper with a small cache so builders can pass hex numbers or strings. */
const COLOR_CACHE = new Map();
export function col(hex) {
  let c = COLOR_CACHE.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    COLOR_CACHE.set(hex, c);
  }
  return c;
}

/** Slightly vary a colour (deterministic factor 0..1). */
export function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c;
}

export function mixColor(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

