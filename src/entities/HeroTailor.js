import { B, NB } from './HeroRig.js';
import { MAT, MeshBuilder, circle, clamp, cross3, flags, lerp, loft, makeChunk, norm3, rectProfile, rgb, scale3, sheet, sstep } from './HeroMesh.js';

// The hero's tailor: trousers, shirts, hoodies and jackets as cloth of their own.
//
// A garment is cut like a real one, from tubes that hang off the body instead of following its
// muscles: every cross-section starts as the (mostly) convex outline of the body at that height
// plus the cut's ease, and falls from the widest point above it. The tubes are knitted into one
// continuous surface: trousers split into two legs at the crotch, tops into the trunk and two
// sleeves at the armpits. Then come folds, straight clipped openings, folded hems with
// real thickness, and sewn-on parts (waistband, pockets, plackets) cut from the garment itself.
// Skin weights come from the nearest body surface, smoothed, so cloth bends softly at the joints.
//
// Angles go around the vertical: 0 = front (+z), +90 degrees = his left (+x).

const TAU = Math.PI * 2;
const NA = 96;
const CZ = 0.02; // the trunk's axis
const SPLIT = 1.235; // armpits
const CROTCH = 0.885; // where trousers become two legs
const gauss = (x, s) => Math.exp(-((x / s) ** 2));

// ------------------------------------------------------------------ cross-sections of the body
const KINDS = { core: 0, legL: 1, legR: 2, armL: 3, armR: 4 };

export function measure(body, rg) {
  if (body.tailor) return body.tailor;
  const { idx, wid, wp, nw } = body;
  const bins = Array.from({ length: 5 }, () => new Map());
  const armW = new Float32Array(nw);
  const footW = new Float32Array(nw);
  for (let v = 0; v < nw; v++) {
    armW[v] = rg.arm(v);
    footW[v] = rg.foot(v);
  }
  const put = (k, y0, y1, t) => {
    for (let b = Math.floor(y0 * 50); b <= Math.floor(y1 * 50); b++) {
      let l = bins[k].get(b);
      if (!l) bins[k].set(b, (l = []));
      l.push(t);
    }
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = wid[idx[t]];
    const b = wid[idx[t + 1]];
    const c = wid[idx[t + 2]];
    const y0 = Math.min(wp[3 * a + 1], wp[3 * b + 1], wp[3 * c + 1]);
    const y1 = Math.max(wp[3 * a + 1], wp[3 * b + 1], wp[3 * c + 1]);
    if (y0 > 1.56) continue;
    const x = wp[3 * a] + wp[3 * b] + wp[3 * c];
    if (armW[a] + armW[b] + armW[c] >= 1.5) put(x > 0 ? KINDS.armL : KINDS.armR, y0, y1, t);
    else if (footW[a] + footW[b] + footW[c] < 1.2) {
      put(KINDS.core, y0, y1, t);
      put(x > 0 ? KINDS.legL : KINDS.legR, y0, y1, t);
    }
  }
  /** Line segments [x0, z0, x1, z1, ...] where the plane y cuts part k of the body. */
  const slice = (k, y) => {
    const out = [];
    for (const t of bins[k].get(Math.floor(y * 50)) || []) {
      const hit = [];
      for (let e = 0; e < 3; e++) {
        const a = wid[idx[t + e]];
        const b = wid[idx[t + ((e + 1) % 3)]];
        const da = wp[3 * a + 1] - y;
        const db = wp[3 * b + 1] - y;
        if (da > 0 === db > 0) continue;
        const u = da / (da - db);
        hit.push(lerp(wp[3 * a], wp[3 * b], u), lerp(wp[3 * a + 2], wp[3 * b + 2], u));
      }
      if (hit.length === 4) out.push(...hit);
    }
    return out;
  };
  return (body.tailor = { slice, armW, footW, yoke: null, grid: null });
}

/** Convex hull of the slice's points as segments. */
function hullOf(seg) {
  const pts = [];
  for (let i = 0; i < seg.length; i += 2) pts.push([seg[i], seg[i + 1]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  const h = half(pts).concat(half(pts.reverse()));
  const out = [];
  for (let i = 0; i < h.length; i++) out.push(...h[i], ...h[(i + 1) % h.length]);
  return out;
}

/** Largest radius of the segments around (cx, cz) per angle bin (0 where nothing is hit). */
function radii(seg, cx, cz) {
  const R = new Float32Array(NA);
  for (let i = 0; i < seg.length; i += 4) {
    const ax = seg[i] - cx;
    const az = seg[i + 1] - cz;
    const bx = seg[i + 2] - cx;
    const bz = seg[i + 3] - cz;
    const a0 = Math.atan2(ax, az);
    let da = Math.atan2(bx, bz) - a0;
    if (da > Math.PI) da -= TAU;
    if (da < -Math.PI) da += TAU;
    const lo = Math.ceil((Math.min(a0, a0 + da) / TAU) * NA);
    const hi = Math.floor((Math.max(a0, a0 + da) / TAU) * NA);
    for (let k = lo; k <= hi; k++) {
      const a = (k / NA) * TAU;
      const s = Math.sin(a);
      const c = Math.cos(a);
      // Ray (s, c) * r against the segment.
      const ex = bx - ax;
      const ez = bz - az;
      const den = s * ez - c * ex;
      if (Math.abs(den) < 1e-9) continue;
      const r = (ax * ez - az * ex) / den;
      const j = ((k % NA) + NA) % NA;
      if (r > R[j]) R[j] = r;
    }
  }
  // Holes (a part cut off by its neighbour) take the radius of the nearest filled bins.
  if (R.some((r) => r > 0))
    for (let k = 0; k < NA; k++)
      if (!R[k]) {
        let a = 1;
        while (!R[(k + a) % NA] || R[(k + a) % NA] < 0) a++;
        let b = 1;
        while (!R[(k - b + NA) % NA] || R[(k - b + NA) % NA] < 0) b++;
        R[k] = -lerp(Math.abs(R[(k - b + NA) % NA]), Math.abs(R[(k + a) % NA]), b / (a + b));
      }
  for (let k = 0; k < NA; k++) R[k] = Math.abs(R[k]);
  return R;
}

/**
 * How far a hanging tube of cloth stands off its axis, by height and angle.
 * o: y0 (top), y1 (bottom), ease(y, a), bridge(y, a) 0..1 (how much hollows are spanned),
 * fall (how fast cloth may come back in below a wide point, metres per metre), least(y, a),
 * most(y, a), over: another field it must stay clear of, by gap.
 */
class Tube {
  constructor(M, kind, o) {
    const step = 0.0125;
    const n = Math.max(2, Math.ceil((o.y0 - o.y1) / step) + 1);
    this.y0 = o.y0;
    this.step = (o.y0 - o.y1) / (n - 1);
    this.n = n;
    this.cx = new Float32Array(n);
    this.cz = new Float32Array(n);
    this.R = [];
    const segs = [];
    for (let i = 0; i < n; i++) segs.push(M.slice(KINDS[kind], this.y0 - i * this.step));
    // The axis: the middle of each slice, smoothed (the trunk has a fixed one).
    for (let i = 0; i < n; i++) {
      if (kind === 'core') {
        this.cz[i] = CZ;
        continue;
      }
      let s = segs[i];
      for (let k = 1; !s.length && k < n; k++) s = segs[i + k] || [];
      for (let k = 1; !s.length && k < n; k++) s = segs[i - k] || [];
      let x0 = 9;
      let x1 = -9;
      let z0 = 9;
      let z1 = -9;
      for (let k = 0; k < s.length; k += 2) {
        x0 = Math.min(x0, s[k]);
        x1 = Math.max(x1, s[k]);
        z0 = Math.min(z0, s[k + 1]);
        z1 = Math.max(z1, s[k + 1]);
      }
      this.cx[i] = (x0 + x1) / 2;
      this.cz[i] = (z0 + z1) / 2;
      if (o.axisTop && this.y0 - i * this.step > o.axisTop) this.cx[i] = this.cz[i] = NaN;
    }
    for (let i = n - 2; i >= 0; i--)
      if (Number.isNaN(this.cx[i])) {
        this.cx[i] = this.cx[i + 1];
        this.cz[i] = this.cz[i + 1];
      }
    for (let it = 0; it < 6; it++)
      for (const c of [this.cx, this.cz]) {
        const t = c.slice();
        for (let i = 0; i < n; i++) c[i] = (t[Math.max(0, i - 1)] + t[i] * 2 + t[Math.min(n - 1, i + 1)]) / 4;
      }
    for (let i = 0; i < n; i++) {
      const y = this.y0 - i * this.step;
      let R = new Float32Array(NA);
      if (segs[i].length) {
        const raw = radii(segs[i], this.cx[i], this.cz[i]);
        const hul = radii(hullOf(segs[i]), this.cx[i], this.cz[i]);
        for (let k = 0; k < NA; k++) {
          const a = (k / NA) * TAU;
          R[k] = lerp(raw[k], Math.max(raw[k], hul[k]), o.bridge ? o.bridge(y, a) : 0.9) + o.ease(y, a);
        }
      } else if (i) R = this.R[i - 1].slice();
      if (o.least) for (let k = 0; k < NA; k++) R[k] = Math.max(R[k], o.least(y, (k / NA) * TAU));
      this.R.push(R);
    }
    this.blur(2);
    const fall = typeof o.fall === 'function' ? o.fall : () => o.fall;
    for (let i = 1; i < n; i++) {
      const y = this.y0 - i * this.step;
      for (let k = 0; k < NA; k++) this.R[i][k] = Math.max(this.R[i][k], this.R[i - 1][k] - fall(y, (k / NA) * TAU) * this.step);
    }
    if (o.gather) for (let i = 0; i < n; i++) for (let k = 0; k < NA; k++) this.R[i][k] = o.gather(this.R[i][k], this.y0 - i * this.step, (k / NA) * TAU);
    this.blur(2);
    if (o.most)
      for (let i = 0; i < n; i++)
        for (let k = 0; k < NA; k++) {
          const a = (k / NA) * TAU;
          const m = o.most(this.y0 - i * this.step, a, this.cx[i], this.cz[i]);
          if (this.R[i][k] > m) this.R[i][k] = m;
        }
    if (o.over)
      for (let i = 0; i < n; i++) {
        const y = this.y0 - i * this.step;
        for (const { tube, gap } of o.over) {
          if (y > tube.y0 + 0.004 || y < tube.y0 - (tube.n - 1) * tube.step) continue;
          for (let k = 0; k < NA; k++) this.R[i][k] = Math.max(this.R[i][k], tube.at(y, (k / NA) * TAU) + gap);
        }
      }
  }

  blur(times) {
    const { n } = this;
    for (let t = 0; t < times; t++) {
      const S = this.R.map((r) => r.slice());
      for (let i = 0; i < n; i++)
        for (let k = 0; k < NA; k++)
          this.R[i][k] = (S[i][k] * 4 + S[i][(k + 1) % NA] + S[i][(k + NA - 1) % NA] + S[Math.max(0, i - 1)][k] + S[Math.min(n - 1, i + 1)][k]) / 8;
    }
  }

  row(y) {
    const f = clamp((this.y0 - y) / this.step, 0, this.n - 1.001);
    const i = Math.floor(f);
    return [i, f - i];
  }

  axis(y) {
    const [i, u] = this.row(y);
    return [lerp(this.cx[i], this.cx[i + 1], u), lerp(this.cz[i], this.cz[i + 1], u)];
  }

  at(y, a) {
    const [i, u] = this.row(y);
    let f = ((a / TAU) * NA) % NA;
    if (f < 0) f += NA;
    const k = Math.floor(f) % NA;
    const v = f - Math.floor(f);
    const k1 = (k + 1) % NA;
    return lerp(lerp(this.R[i][k], this.R[i][k1], v), lerp(this.R[i + 1][k], this.R[i + 1][k1], v), u);
  }

  point(y, a) {
    const r = this.at(y, a);
    const c = this.axis(y);
    return [c[0] + Math.sin(a) * r, y, c[1] + Math.cos(a) * r];
  }
}

// ------------------------------------------------------------------ the shoulders
const YT = 144;
const YP = 60;
const YP1 = 1.5;
/** Distance of the upper body's skin from the point between the armpits, by direction. */
function shoulderMap(body, M) {
  if (M.yoke) return M.yoke;
  const { idx, wid, wp } = body;
  const r = new Float32Array(YT * YP);
  const C = [0, SPLIT, CZ];
  const v = [new Float32Array(3), new Float32Array(3), new Float32Array(3)];
  for (let t = 0; t < idx.length; t += 3) {
    let top = 0;
    for (let e = 0; e < 3; e++) {
      const w = wid[idx[t + e]];
      for (let k = 0; k < 3; k++) v[e][k] = wp[3 * w + k] - C[k];
      top = Math.max(top, v[e][1]);
    }
    if (top < -0.02 || top > 0.34) continue;
    // Not the throat and the chin above the neck hole.
    const my = (v[0][1] + v[1][1] + v[2][1]) / 3;
    const mz = (v[0][2] + v[1][2] + v[2][2]) / 3;
    if (my > 0.265 || (mz > 0.035 && my > 0.222)) continue;
    const th = v.map((q) => Math.atan2(q[0], q[2]));
    const ph = v.map((q) => Math.atan2(q[1], Math.hypot(q[0], q[2])));
    for (let e = 1; e < 3; e++) {
      if (th[e] - th[0] > Math.PI) th[e] -= TAU;
      if (th[e] - th[0] < -Math.PI) th[e] += TAU;
    }
    const t0 = Math.floor((Math.min(...th) / TAU) * YT);
    const t1 = Math.ceil((Math.max(...th) / TAU) * YT);
    if (t1 - t0 > YT / 3) continue;
    const p0 = Math.max(0, Math.floor((Math.min(...ph) / YP1) * (YP - 1)));
    const p1 = Math.min(YP - 1, Math.ceil((Math.max(...ph) / YP1) * (YP - 1)));
    const e1 = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]];
    const e2 = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
    for (let j = p0; j <= p1; j++) {
      const p = (j / (YP - 1)) * YP1;
      for (let i = t0; i <= t1; i++) {
        const a = (i / YT) * TAU;
        const d = [Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)];
        // Moller-Trumbore from the origin.
        const h = cross3(d, e2);
        const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
        if (Math.abs(det) < 1e-12) continue;
        const s = [-v[0][0], -v[0][1], -v[0][2]];
        const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
        if (u < -0.01 || u > 1.01) continue;
        const q = cross3(s, e1);
        const w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
        if (w < -0.01 || u + w > 1.01) continue;
        const R = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
        const k = j * YT + (((i % YT) + YT) % YT);
        if (R > r[k]) r[k] = R;
      }
    }
  }
  for (let k = 0; k < r.length; k++) if (!r[k]) r[k] = k >= YT ? r[k - YT] : 0.15;
  return (M.yoke = r);
}

/** The shoulder map with its hollows (between chest and arm, along the spine) spanned by cloth. */
function yokeSurface(body, M, rounds) {
  const raw = shoulderMap(body, M);
  let r = raw.slice();
  for (let it = 0; it < rounds; it++) {
    const s = r.slice();
    for (let j = 0; j < YP; j++)
      for (let i = 0; i < YT; i++) {
        const k = j * YT + i;
        const a = s[j * YT + ((i + 2) % YT)] + s[j * YT + ((i + YT - 2) % YT)];
        const b = j > 0 && j < YP - 1 ? s[k - YT] + s[k + YT] : 2 * s[k];
        r[k] = Math.max(raw[k], lerp(s[k], (a + b) / 4, 0.6));
      }
  }
  return (th, p) => {
    let f = ((th / TAU) * YT) % YT;
    if (f < 0) f += YT;
    const i = Math.floor(f) % YT;
    const u = f - Math.floor(f);
    const g = clamp((p / YP1) * (YP - 1), 0, YP - 1.001);
    const j = Math.floor(g);
    const w = g - j;
    const i1 = (i + 1) % YT;
    return lerp(lerp(r[j * YT + i], r[j * YT + i1], u), lerp(r[(j + 1) * YT + i], r[(j + 1) * YT + i1], u), w);
  };
}

// ------------------------------------------------------------------ cloth
/** Smooth value noise, for folds. */
function noise(x, y, seed = 0) {
  const h = (i, j) => {
    const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = x - xi;
  const v = y - yi;
  const uu = u * u * (3 - 2 * u);
  const vv = v * v * (3 - 2 * v);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), uu), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), uu), vv) * 2 - 1;
}
/** Folds: rounded crests with narrow valleys, -1..1. */
const ridge = (x, y, seed) => 1 - 2 * Math.abs(noise(x, y, seed)) ** 0.8;

const PART = { trunk: 0, armL: 1, armR: 2, legL: 3, legR: 4, yoke: 5 };

/** A knitted surface: welded points, render vertices (pattern coordinates), triangles. */
class Cloth {
  constructor() {
    this.p = [];
    this.part = [];
    this.e = []; // distance to the nearest hem
    this.sm = []; // how much smoothing the point takes
    this.rw = [];
    this.ru = [];
    this.rv = [];
    this.tri = [];
    this.keys = new Map();
  }

  get n() {
    return this.part.length;
  }

  add(q, part, e = 1, sm = 0.35) {
    this.p.push(q[0], q[1], q[2]);
    this.part.push(part);
    this.e.push(e);
    this.sm.push(sm);
    return this.part.length - 1;
  }

  /** Render vertex of point w with pattern coordinates (u, v). */
  vert(c) {
    const k = c[0] * 131072 + Math.round(c[1] * 2000) + 65536;
    let i = this.keys.get(k);
    if (i === undefined) {
      i = this.rw.length;
      this.keys.set(k, i);
      this.rw.push(c[0]);
      this.ru.push(c[1]);
      this.rv.push(c[2]);
    }
    return i;
  }

  /** Upper row u0-u1, lower row d0-d1 (going around in the direction of growing angle). */
  quad(u0, u1, d0, d1) {
    const a = this.vert(u0);
    const b = this.vert(u1);
    const c = this.vert(d0);
    const d = this.vert(d1);
    if (d0[0] !== d1[0]) this.tri.push(c, d, b);
    if (u0[0] !== u1[0]) this.tri.push(c, b, a);
  }

  neighbours() {
    const { tri, rw, n } = this;
    const l = Array.from({ length: n }, () => []);
    const add = (a, b) => {
      if (!l[a].includes(b)) l[a].push(b);
    };
    for (let t = 0; t < tri.length; t += 3) {
      const a = rw[tri[t]];
      const b = rw[tri[t + 1]];
      const c = rw[tri[t + 2]];
      add(a, b);
      add(b, a);
      add(b, c);
      add(c, b);
      add(c, a);
      add(a, c);
    }
    return l;
  }

  smooth(times, nb) {
    const { p, sm } = this;
    for (let it = 0; it < times; it++) {
      const s = p.slice();
      for (let i = 0; i < this.n; i++) {
        if (!sm[i]) continue;
        const l = nb[i];
        for (let k = 0; k < 3; k++) {
          let a = 0;
          for (const j of l) a += s[3 * j + k];
          p[3 * i + k] = lerp(s[3 * i + k], a / l.length, sm[i]);
        }
      }
    }
  }

  normals() {
    const { p, tri, rw } = this;
    const n = new Float32Array(3 * this.n);
    for (let t = 0; t < tri.length; t += 3) {
      const a = 3 * rw[tri[t]];
      const b = 3 * rw[tri[t + 1]];
      const c = 3 * rw[tri[t + 2]];
      const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const f = cross3(u, v);
      for (const i of [a, b, c]) for (let k = 0; k < 3; k++) n[i + k] += f[k];
    }
    for (let i = 0; i < this.n; i++) {
      const l = Math.hypot(n[3 * i], n[3 * i + 1], n[3 * i + 2]) || 1;
      for (let k = 0; k < 3; k++) n[3 * i + k] /= l;
    }
    this.nrm = n;
    return n;
  }
}

/** Body points near a place, for skin weights and for keeping cloth off the skin. */
function bodyGrid(body, M) {
  if (M.grid) return M.grid;
  const cell = 0.04;
  const map = new Map();
  const { wp, nw } = body;
  const key = (i, j, k) => (i + 50) * 40000 + (j + 50) * 200 + k + 50;
  for (let v = 0; v < nw; v++) {
    if (wp[3 * v + 1] > 1.6) continue;
    const k = key(Math.floor(wp[3 * v] / cell), Math.floor(wp[3 * v + 1] / cell), Math.floor(wp[3 * v + 2] / cell));
    let l = map.get(k);
    if (!l) map.set(k, (l = []));
    l.push(v);
  }
  const bd = new Float32Array(5);
  const bv = new Int32Array(5);
  const near = (x, y, z, ok) => {
    const ci = Math.floor(x / cell);
    const cj = Math.floor(y / cell);
    const ck = Math.floor(z / cell);
    let n = 0;
    for (let rad = 1; rad <= 3; rad++) {
      n = 0;
      for (let i = -rad; i <= rad; i++)
        for (let j = -rad; j <= rad; j++)
          for (let k = -rad; k <= rad; k++) {
            const l = map.get(key(ci + i, cj + j, ck + k));
            if (!l) continue;
            for (let c = 0; c < l.length; c++) {
              const v = l[c];
              const d = (wp[3 * v] - x) ** 2 + (wp[3 * v + 1] - y) ** 2 + (wp[3 * v + 2] - z) ** 2;
              if ((n === 5 && d >= bd[4]) || !ok(v)) continue;
              let h = n < 5 ? n++ : 4;
              while (h > 0 && bd[h - 1] > d) {
                bd[h] = bd[h - 1];
                bv[h] = bv[h - 1];
                h--;
              }
              bd[h] = d;
              bv[h] = v;
            }
          }
      if (n === 5) break;
    }
    const out = [];
    for (let i = 0; i < n; i++) out.push([bd[i], bv[i]]);
    return out;
  };
  return (M.grid = near);
}

/** Smooths the cloth, keeps it off the skin, gives it folds, and weights it to the skeleton. */
function finish(G, C, o) {
  const { fit, M } = C;
  const { wp, wn, W: BW } = fit;
  const nb = G.neighbours();
  G.smooth(o.smooth ?? 3, nb);
  const near = bodyGrid(fit, M);
  const { p, part } = G;
  const ok = [
    (v) => M.armW[v] < 0.5,
    (v) => M.armW[v] >= 0.5 && wp[3 * v] > 0,
    (v) => M.armW[v] >= 0.5 && wp[3 * v] < 0,
    (v) => M.armW[v] < 0.5 && wp[3 * v] > -0.002,
    (v) => M.armW[v] < 0.5 && wp[3 * v] < 0.002,
    () => true,
  ];
  const n = G.n;
  const least = o.least ?? 0.007;
  const D = new Float32Array(n * NB);
  const off = (b, i) => (p[3 * i] - wp[3 * b]) * wn[3 * b] + (p[3 * i + 1] - wp[3 * b + 1]) * wn[3 * b + 1] + (p[3 * i + 2] - wp[3 * b + 2]) * wn[3 * b + 2];
  for (let i = 0; i < n; i++) {
    const l = near(p[3 * i], p[3 * i + 1], p[3 * i + 2], ok[part[i]]);
    if (!l.length) continue;
    const b = l[0][1];
    const d = off(b, i);
    if (d < least) for (let k = 0; k < 3; k++) p[3 * i + k] += wn[3 * b + k] * (least - d);
    let sum = 0;
    for (const [d2, v] of l) {
      const w = 1 / (d2 + 1e-4);
      sum += w;
      for (let k = 0; k < NB; k++) D[i * NB + k] += BW[v * NB + k] * w;
    }
    for (let k = 0; k < NB; k++) D[i * NB + k] /= sum;
  }
  // The rows around the neck run evenly: no bunched columns at the sides.
  if (G.rings)
    G.rings.forEach((row, r) => {
      const R = rim(G, row, row.length);
      row.forEach((w, j) => {
        for (let k = 0; k < 3; k++) p[3 * w + k] = lerp(R[j].q[k], p[3 * w + k], r / G.rings.length);
      });
    });
  // Only the bones this garment follows are kept from here on.
  const bones = [];
  for (let b = 0; b < NB; b++) {
    let on = b === B.hips;
    for (let i = b; !on && i < D.length; i += NB) on = D[i] > 0.004;
    if (on) bones.push(b);
  }
  const m = bones.length;
  const at = {};
  bones.forEach((b, i) => (at[b] = i));
  const W = new Float32Array(n * m);
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) W[i * m + k] = D[i * NB + bones[k]];
  for (let it = 0; it < (o.soft ?? 5); it++) {
    const S = W.slice();
    for (let i = 0; i < n; i++) {
      const l = nb[i];
      const f = 0.5 / l.length;
      const o0 = i * m;
      for (let k = 0; k < m; k++) W[o0 + k] *= 0.5;
      for (const j of l) for (let k = 0, s = j * m; k < m; k++, s++) W[o0 + k] += S[s] * f;
    }
  }
  if (o.weights) for (let i = 0; i < n; i++) o.weights(W, i * m, i, at, m);
  G.W = W;
  G.bones = bones;
  // Folds push the cloth in and out along its normal; the valleys are darker.
  G.normals();
  G.shade = new Float32Array(n).fill(1);
  G.crs = new Float32Array(4 * n);
  if (o.fold) {
    const u = new Float32Array(n);
    const v = new Float32Array(n);
    for (let r = 0; r < G.rw.length; r++) {
      u[G.rw[r]] = G.ru[r];
      v[G.rw[r]] = G.rv[r];
    }
    for (let i = 0; i < n; i++) {
      const f = o.fold(p[3 * i], p[3 * i + 1], p[3 * i + 2], part[i], u[i], v[i]);
      for (let k = 0; k < 3; k++) p[3 * i + k] += G.nrm[3 * i + k] * f;
      G.shade[i] = clamp(1 + f * (o.foldShade ?? 42), 0.62, 1.16);
    }
    G.normals();
  }
  if (o.crease) for (let i = 0; i < n; i++) o.crease(G.crs, 4 * i, p[3 * i], p[3 * i + 1], p[3 * i + 2], part[i]);
  if (o.tint) for (let i = 0; i < n; i++) G.shade[i] *= o.tint(p[3 * i], p[3 * i + 1], p[3 * i + 2], part[i]);
  return G;
}

/**
 * Cuts the cloth along f = 0 and keeps f > 0 (metres from the cut, which becomes a hem).
 * f(x, y, z, part, u) is evaluated per point.
 */
function clip(G, f, fresh = false) {
  const n = G.n;
  const NW = G.bones.length;
  const val = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    val[i] = f(G.p[3 * i], G.p[3 * i + 1], G.p[3 * i + 2], G.part[i]);
    if (Math.abs(val[i]) < 2e-4) val[i] = 2e-4;
  }
  const R = new Cloth();
  for (const k of ['p', 'part', 'sm', 'nrm', 'shade', 'crs', 'rw', 'ru', 'rv']) R[k] = Array.from(G[k]);
  R.e = fresh ? new Array(n).fill(1) : G.e.slice();
  R.bones = G.bones;
  const extraW = [];
  for (let i = 0; i < n; i++) R.e[i] = Math.min(R.e[i], val[i]);
  const wm = new Map();
  const rm = new Map();
  const cutPoint = (ra, rb) => {
    const k = ra < rb ? `${ra},${rb}` : `${rb},${ra}`;
    if (rm.has(k)) return rm.get(k);
    const a = G.rw[ra];
    const b = G.rw[rb];
    const t = val[a] / (val[a] - val[b]);
    const wk = a < b ? `${a},${b}` : `${b},${a}`;
    let w = wm.get(wk);
    if (w === undefined) {
      w = R.part.length;
      wm.set(wk, w);
      const nn = [0, 1, 2].map((c) => lerp(G.nrm[3 * a + c], G.nrm[3 * b + c], t));
      const l = Math.hypot(...nn) || 1;
      for (let c = 0; c < 3; c++) {
        R.p.push(lerp(G.p[3 * a + c], G.p[3 * b + c], t));
        R.nrm.push(nn[c] / l);
      }
      for (let c = 0; c < 4; c++) R.crs.push(lerp(G.crs[4 * a + c], G.crs[4 * b + c], t));
      R.part.push(val[a] > 0 ? G.part[a] : G.part[b]);
      R.shade.push(lerp(G.shade[a], G.shade[b], t));
      R.e.push(0);
      R.sm.push(0);
      const ww = new Float32Array(NW);
      for (let c = 0; c < NW; c++) ww[c] = lerp(G.W[a * NW + c], G.W[b * NW + c], t);
      extraW.push(ww);
    }
    const r = R.rw.length;
    R.rw.push(w);
    R.ru.push(lerp(G.ru[ra], G.ru[rb], t));
    R.rv.push(lerp(G.rv[ra], G.rv[rb], t));
    rm.set(k, r);
    return r;
  };
  for (let t = 0; t < G.tri.length; t += 3) {
    const poly = [];
    for (let e = 0; e < 3; e++) {
      const a = G.tri[t + e];
      const b = G.tri[t + ((e + 1) % 3)];
      const ia = val[G.rw[a]] > 0;
      const ib = val[G.rw[b]] > 0;
      if (ia) poly.push(a);
      if (ia !== ib) poly.push(cutPoint(a, b));
    }
    for (let k = 2; k < poly.length; k++) R.tri.push(poly[0], poly[k - 1], poly[k]);
  }
  R.W = new Float32Array(R.part.length * NW);
  R.W.set(G.W);
  extraW.forEach((w, i) => R.W.set(w, (n + i) * NW));
  return R;
}
const cuts = (G, fs, fresh) => fs.reduce((g, f, i) => clip(g, f, fresh && i === 0), fresh ? only(G, fs) : G);

/** A copy of the triangles that reach inside every one of the cuts. */
function only(G, fs) {
  const n = G.n;
  const inside = new Uint32Array(n);
  const all = 2 ** fs.length - 1;
  for (let i = 0; i < n; i++) fs.forEach((f, k) => f(G.p[3 * i], G.p[3 * i + 1], G.p[3 * i + 2], G.part[i]) > 0 && (inside[i] |= 1 << k));
  const R = new Cloth();
  R.nrm = [];
  R.shade = [];
  R.crs = [];
  R.bones = G.bones;
  const NW = G.bones.length;
  const W = [];
  const wm = new Map();
  const rm = new Map();
  for (let t = 0; t < G.tri.length; t += 3) {
    if ((inside[G.rw[G.tri[t]]] | inside[G.rw[G.tri[t + 1]]] | inside[G.rw[G.tri[t + 2]]]) !== all) continue;
    for (let e = 0; e < 3; e++) {
      const r = G.tri[t + e];
      if (!rm.has(r)) {
        const w = G.rw[r];
        if (!wm.has(w)) {
          wm.set(w, R.part.length);
          for (let c = 0; c < 3; c++) {
            R.p.push(G.p[3 * w + c]);
            R.nrm.push(G.nrm[3 * w + c]);
          }
          for (let c = 0; c < 4; c++) R.crs.push(G.crs[4 * w + c]);
          R.part.push(G.part[w]);
          R.shade.push(G.shade[w]);
          R.e.push(1);
          R.sm.push(0);
          for (let c = 0; c < NW; c++) W.push(G.W[w * NW + c]);
        }
        rm.set(r, R.rw.length);
        R.rw.push(wm.get(w));
        R.ru.push(G.ru[r]);
        R.rv.push(G.rv[r]);
      }
      R.tri.push(rm.get(r));
    }
  }
  R.W = new Float32Array(W);
  return R;
}

/** Leaves out the triangles whose centre fails `keep` (cloth hidden under another garment). */
function without(G, drop) {
  const out = [];
  const { p, rw, tri } = G;
  for (let t = 0; t < tri.length; t += 3) {
    const a = 3 * rw[tri[t]];
    const b = 3 * rw[tri[t + 1]];
    const c = 3 * rw[tri[t + 2]];
    if (!drop((p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3, G.part[rw[tri[t]]])) out.push(tri[t], tri[t + 1], tri[t + 2]);
  }
  G.tri = out;
  return G;
}

/**
 * Packs the cloth for the GPU: surface, folded hems (edge, thickness, and a turned-in band).
 * o: color [r, g, b] (or fn(x, y, z)), rough, fold (fine crumple), pat, flag, lift (raises a sewn-on part off its
 * garment), wall (hem thickness), turn (width of the band turned in; 0 for sewn-on parts).
 */
function pack(G, o) {
  const { p, rw, ru, rv, tri, W } = G;
  const NW = G.bones.length;
  const best = [-1, -1, -1, -1];
  const nrm = G.nrm;
  const lift = o.lift || 0;
  const wall = o.wall ?? 0.0028;
  const turn = o.turn ?? 0.014;
  // Hem edges: used by one triangle only.
  const ec = new Map();
  for (let t = 0; t < tri.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = tri[t + e];
      const b = tri[t + ((e + 1) % 3)];
      const wa = rw[a];
      const wb = rw[b];
      const k = wa < wb ? wa * 1048576 + wb : wb * 1048576 + wa;
      const q = ec.get(k);
      if (q) q.n++;
      else ec.set(k, { n: 1, a, b, c: rw[tri[t + ((e + 2) % 3)]] });
    }
  const hems = [];
  const inwards = new Map();
  for (const q of ec.values()) {
    if (q.n !== 1 || rw[q.a] === rw[q.b]) continue;
    hems.push(q);
    const a = rw[q.a];
    const b = rw[q.b];
    const E = [p[3 * b] - p[3 * a], p[3 * b + 1] - p[3 * a + 1], p[3 * b + 2] - p[3 * a + 2]];
    const l = Math.hypot(...E) || 1;
    for (const i of [a, b]) {
      const d = norm3(cross3([nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]], E));
      const s = inwards.get(i) || [0, 0, 0];
      for (let k = 0; k < 3; k++) s[k] += d[k] * l;
      inwards.set(i, s);
    }
  }
  const used = new Map();
  for (const v of tri) if (!used.has(v)) used.set(v, used.size);
  const strips = wall > 0 ? (turn > 0 ? 2 : 1) : 0;
  // No turned-in band around the neck: the collar or the ribbing sits there.
  for (const h of hems) h.turn = turn > 0 && !(p[3 * rw[h.a] + 1] > 1.42 && p[3 * rw[h.b] + 1] > 1.42);
  const ns = strips ? hems.length + hems.filter((h) => h.turn).length : 0;
  const nv = used.size + ns * 4;
  const ch = makeChunk(nv, tri.length + ns * 6, MAT.cloth);
  ch.crs = new Float32Array(4 * nv);
  const colOf = typeof o.color === 'function' ? o.color : () => o.color;
  const put = (k, v, q, nn, e, dark = 1) => {
    const w = rw[v];
    for (let c = 0; c < 3; c++) {
      ch.pos[3 * k + c] = q[c];
      ch.nrm[3 * k + c] = nn[c];
    }
    // The four strongest bones.
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      let x = 0.004;
      let bi = -1;
      for (let b = 0; b < NW; b++) {
        const y = W[w * NW + b];
        if (y > x && !(j > 0 && b === best[0]) && !(j > 1 && b === best[1]) && !(j > 2 && b === best[2])) {
          x = y;
          bi = b;
        }
      }
      best[j] = bi;
      ch.si[4 * k + j] = bi < 0 ? 0 : G.bones[bi];
      ch.sw[4 * k + j] = bi < 0 ? 0 : x;
      sum += ch.sw[4 * k + j];
    }
    for (let j = 0; j < 4; j++) ch.sw[4 * k + j] /= sum || 1;
    const c = colOf(q[0], q[1], q[2], G.part[w]);
    const s = lerp(1, G.shade[w], o.shade ?? 1) * dark;
    for (let j = 0; j < 3; j++) ch.col[3 * k + j] = c[j] * s;
    ch.gar.set([o.rough, 0, o.fold ?? 0.5, 0], 4 * k);
    ch.pat.set([ru[v], rv[v], (o.pat || 0) + 10, o.flag || 0], 4 * k);
    ch.edge[k] = e;
    ch.crs.set([G.crs[4 * w], G.crs[4 * w + 1], G.crs[4 * w + 2], G.crs[4 * w + 3]], 4 * k);
  };
  const at = (w, up, inn = null, d = 0) => [0, 1, 2].map((c) => p[3 * w + c] + nrm[3 * w + c] * up + (inn ? inn[c] * d : 0));
  const N = (w, s = 1) => [nrm[3 * w] * s, nrm[3 * w + 1] * s, nrm[3 * w + 2] * s];
  for (const [v, k] of used) put(k, v, at(rw[v], lift), N(rw[v]), G.e[rw[v]]);
  for (const v of tri) ch.idx[ch.ni++] = used.get(v);
  if (strips) {
    let k = used.size;
    const strip = (va, vb, pa, pb, qa, qb, na, nb, dark) => {
      const k0 = k;
      put(k++, va, pa, na, 0, dark);
      put(k++, vb, pb, nb, 0, dark);
      put(k++, vb, qb, nb, 0, dark);
      put(k++, va, qa, na, 0, dark);
      const f = cross3([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], [qa[0] - pa[0], qa[1] - pa[1], qa[2] - pa[2]]);
      const s = f[0] * na[0] + f[1] * na[1] + f[2] * na[2] >= 0;
      for (const j of s ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) ch.idx[ch.ni++] = k0 + j;
    };
    for (const h of hems) {
      const a = rw[h.a];
      const b = rw[h.b];
      const ia = norm3(inwards.get(a));
      const ib = norm3(inwards.get(b));
      const lo = lift - wall;
      const out = (v) => [-v[0], -v[1], -v[2]];
      strip(h.a, h.b, at(a, lift), at(b, lift), at(a, lo), at(b, lo), out(ia), out(ib), 0.92);
      if (h.turn) strip(h.a, h.b, at(a, lo), at(b, lo), at(a, lo, ia, turn), at(b, lo, ib, turn), N(a, -1), N(b, -1), 0.6);
    }
  }
  return ch;
}

/** Skin (four strongest bones) of the cloth point nearest to q. */
function clothSkin(G) {
  return (q) => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < G.n; i++) {
      const d = (G.p[3 * i] - q[0]) ** 2 + (G.p[3 * i + 1] - q[1]) ** 2 + (G.p[3 * i + 2] - q[2]) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return weightOf(G, best);
  };
}

/** Marks hard-edged modelled parts as tailored cloth for the shader (no baked detail). */
function asCloth(ch, pat = 0, fold = 0) {
  if (!ch) return null;
  for (let k = 0; k < ch.n; k++) {
    ch.pat[4 * k] = ch.pos[3 * k];
    ch.pat[4 * k + 1] = ch.pos[3 * k + 1];
    ch.pat[4 * k + 2] = 10 + pat;
    ch.gar[4 * k + 2] = fold;
  }
  return ch;
}

// ------------------------------------------------------------------ trousers
// ease: [seat, thigh, shin]; hem: opening radius; fall: how straight the leg hangs.
const BOTTOMS = {
  jeans: { ease: [0.014, 0.015, 0.016], hem: 0.0655, fall: 0.19, rough: 0.92, fold: 0.75, pat: 4, seam: 1, amp: 1 },
  chinos: { ease: [0.015, 0.016, 0.018], hem: 0.066, fall: 0.15, rough: 0.82, fold: 0.6, pat: 6, seam: 2, amp: 0.9 },
  pants: { ease: [0.016, 0.018, 0.02], hem: 0.07, fall: 0.12, rough: 0.6, fold: 0.35, pat: 0, seam: 0, amp: 0.65 },
  shorts: { ease: [0.018, 0.026, 0.03], hem: 0.115, fall: 0.06, rough: 0.88, fold: 0.6, pat: 6, seam: 2, amp: 0.9, short: true },
  joggers: { ease: [0.02, 0.024, 0.028], hem: 0.058, fall: 0.14, rough: 0.96, fold: 0.55, pat: 3, seam: 2, amp: 1.35, cuff: true },
};
const WAIST = 1.05;
/** The waist sits above the seat and dips a little at the front. */
const waistY = (a) => WAIST - 0.01 * (1 + Math.cos(a));

/** How much of the skin around the waistband moves with the pelvis. */
const waistFirm = (y) => 0.9 * sstep(0.95, 1.01, y) * sstep(1.12, 1.06, y);

export function cutTrousers(C, hiddenAbove) {
  const { body, M, look, q } = C;
  const F = BOTTOMS[look.bottom];
  if (!F) return null;
  const J = body.J;
  const knee = J[B.lowerLegL][1];
  const hem = F.short ? knee + 0.055 : F.cuff ? 0.095 : 0.05;
  const [e0, e1, e2] = F.ease;
  const pelvis = new Tube(M, 'core', {
    y0: WAIST,
    y1: CROTCH - 0.02,
    ease: (y) => lerp(0.0095, e0, sstep(WAIST - 0.02, 0.96, y)),
    // Cloth spans the cleft of the seat and most of the hollow under the belly.
    bridge: (y, a) => 0.94 - 0.1 * gauss(Math.abs(a - Math.PI), 0.35) * sstep(0.99, 0.93, y),
    fall: F.fall * 0.7,
  });
  const leg = (kind) =>
    new Tube(M, kind, {
      y0: CROTCH + 0.05,
      y1: hem - 0.03,
      axisTop: 0.8,
      ease: (y) => (y > knee ? lerp(e1, e0, sstep(0.72, 0.86, y)) : lerp(e2, e1, sstep(knee - 0.2, knee, y))),
      bridge: () => 0.95,
      fall: F.fall,
      least: (y) => (F.short ? lerp(F.hem, 0.09, sstep(hem, 0.8, y)) : lerp(F.hem, 0.074, sstep(0.1, knee, y))),
      gather: F.cuff ? (r, y) => lerp(r, 0.054, sstep(0.155, 0.118, y)) : null,
    });
  const legs = [leg('legL'), leg('legR')];
  const G = new Cloth();
  const Mh = Math.round(46 * q);
  const N = 2 * Mh;
  const ring = (j) => (j / N) * TAU;
  const uOf = (a) => (a > Math.PI + 1e-6 ? a - TAU : a) * 0.15;
  // The pelvis, from the waist to the crotch.
  const nP = Math.round(15 * q) + 1;
  let prev = null;
  for (let r = 0; r <= nP; r++) {
    const row = [];
    for (let j = 0; j < N; j++) {
      const a = ring(j);
      const y = lerp(waistY(a), CROTCH, r / nP);
      row.push([G.add(pelvis.point(y, a), PART.trunk, waistY(a) - y, r === 0 ? 0 : lerp(0.15, 0.5, r / nP)), y]);
    }
    if (prev)
      for (let j = 0; j < N; j++) {
        const j1 = (j + 1) % N;
        const u0 = j < Mh ? ring(j) * 0.15 : (ring(j) - TAU) * 0.15;
        const u1 = j < Mh ? ring(j + 1) * 0.15 : (ring(j + 1) - TAU) * 0.15;
        G.quad([prev[j][0], u0, prev[j][1]], [prev[j1][0], u1, prev[j1][1]], [row[j][0], u0, row[j][1]], [row[j1][0], u1, row[j1][1]]);
      }
    prev = row;
  }
  // The gusset: a line of points under the crotch, from the front to the back.
  const K = Math.round(9 * q) + 1;
  const front = G.p.slice(3 * prev[0][0], 3 * prev[0][0] + 3);
  const back = G.p.slice(3 * prev[Mh][0], 3 * prev[Mh][0] + 3);
  const gus = [];
  for (let k = 1; k <= K; k++) {
    const t = k / (K + 1);
    gus.push([G.add([0, CROTCH - 0.034 * Math.sin(Math.PI * t) ** 0.7, lerp(front[2], back[2], t)], PART.trunk, 1, 0.5), CROTCH]);
  }
  // The legs.
  const nL = Math.round((F.short ? 26 : 66) * q);
  for (let s = 0; s < 2; s++) {
    const T = legs[s];
    const part = s ? PART.legR : PART.legL;
    const loop = s ? [...prev.slice(Mh), prev[0], ...gus] : [...prev.slice(0, Mh + 1), ...gus.slice().reverse()];
    const n = loop.length;
    const start = loop.map(([w]) => G.p.slice(3 * w, 3 * w + 3));
    const ax0 = T.axis(CROTCH);
    // Angles around the leg, unwrapped to grow along the loop.
    const b0 = [];
    for (let c = 0; c < n; c++) {
      let b = Math.atan2(start[c][0] - ax0[0], start[c][2] - ax0[1]);
      if (c) while (b < b0[c - 1]) b += TAU;
      b0.push(b);
    }
    let shift = 0;
    for (let c = 0; c < n; c++) shift += (b0[c] - (c / n) * TAU) / n;
    // Pattern coordinates: metres around the leg from its front crease line, mirrored left/right.
    const uLeg = (b) => {
      const m = s ? -b : b;
      return (s ? -1 : 1) * (20 + m * 0.07);
    };
    let up = loop.map(([w], c) => [w, uLeg(b0[c]), CROTCH]);
    let upEnd = uLeg(b0[0] + TAU);
    const nb = Math.max(3, Math.round(9 * q));
    for (let r = 1; r <= nL; r++) {
      const row = [];
      const yc = lerp(CROTCH, hem, r / nL);
      const yb = lerp(CROTCH, hem, Math.min(1, nb / nL));
      const t = sstep(0, 12 * q, r);
      for (let c = 0; c < n; c++) {
        const b = lerp(b0[c], shift + (c / n) * TAU, t);
        let y = r < nb ? lerp(start[c][1], yb, r / nb) : yc;
        // The hem dips over the heel and breaks on the instep.
        if (!F.short && !F.cuff) y += (0.012 * Math.max(0, Math.cos(b)) - 0.02 * Math.max(0, -Math.cos(b))) * (r / nL) ** 6;
        const Q = T.point(y, b);
        const k = sstep(0, 7 * q, r);
        Q[0] = lerp(start[c][0], Q[0], k);
        Q[2] = lerp(start[c][2], Q[2], k);
        const sd = s ? -1 : 1;
        if (Q[0] * sd < 0.004) Q[0] = 0.004 * sd;
        row.push([G.add(Q, part, Math.max(0, y - hem + (F.short || F.cuff ? 0 : 0.014)) + (r === nL ? 0 : 1e-3), r >= nL - 1 ? 0 : lerp(0.5, 0.12, sstep(0, 10 * q, r))), uLeg(b), y]);
        if (r === nL) G.e[G.n - 1] = 0;
      }
      const rowEnd = uLeg(lerp(b0[0], shift, t) + TAU);
      for (let c = 0; c < n; c++) {
        const c1 = (c + 1) % n;
        const u1 = c1 ? up[c1] : [up[0][0], upEnd, up[0][2]];
        const d1 = c1 ? row[c1] : [row[0][0], rowEnd, row[0][2]];
        G.quad(up[c], u1, row[c], d1);
      }
      up = row;
      upEnd = rowEnd;
    }
  }
  const A = F.amp;
  finish(G, C, {
    smooth: 4,
    least: 0.0075,
    soft: 6,
    weights: (W, i, k, at, m) => {
      const t = waistFirm(G.p[3 * k + 1]);
      if (t <= 0 || G.part[k] !== PART.trunk) return;
      for (let b = 0; b < m; b++) W[i + b] *= 1 - t;
      W[i + at[B.hips]] += t;
    },
    fold: (x, y, z, part, u) => {
      if (part === PART.trunk) {
        // Whiskers fanning out from the crotch, and a soft drag across the seat.
        const w = sstep(1.0, 0.94, y);
        return A * w * (z > CZ ? 0.0022 * ridge(y * 42 - Math.abs(x) * 26, x * 6, 3) : 0.0024 * ridge(y * 30 + Math.abs(x) * 12, x * 5, 5));
      }
      const m = (Math.abs(u) - 20) / 0.07;
      const fr = Math.cos(m);
      const sd = part === PART.legL ? 11 : 17;
      let f = 0.0028 * sstep(0.89, 0.86, y) * sstep(0.7, 0.82, y) * ridge(y * 30 - fr * 1.2, m * 0.8, sd);
      if (!F.short) {
        // Behind the knee: sharp stacked creases; in front of it a few broad ones.
        f += gauss(y - (knee - 0.015), 0.075) * (0.0048 * sstep(0.1, -0.7, fr) * ridge(y * 46 + Math.sin(m) * 0.8, m * 0.7, sd + 1) + 0.0026 * sstep(-0.1, 0.8, fr) * ridge(y * 26 + Math.sin(m) * 1.4, m * 0.6, sd + 2));
        // Cloth stacking up on the shoe, and long soft folds down the shin.
        f += 0.0052 * sstep(0.27, 0.1, y) * sstep(hem, hem + 0.03, y) * ridge(y * 36 + Math.sin(m + 0.6) * 0.9, m * 0.5, sd + 3);
        f += 0.0024 * sstep(knee, knee - 0.12, y) * noise(m * 1.1, y * 5, sd + 4);
      } else f += 0.006 * sstep(hem + 0.2, hem, y) * noise(m * 1.5, y * 4, sd);
      return f * A;
    },
    crease: (o, i, x, y, z, part) => {
      if (part >= PART.legL) o[i + 1] = gauss(y - knee, 0.1) * (z < 0.02 ? 1 : 0.45);
      o[i + 2] = gauss(y - 0.89, 0.07) * (z > 0.02 ? 1 : 0.3);
    },
    // Denim is washed out on the thighs, knees and seat.
    tint: F.pat === 4 ? (x, y, z, part) => 1 + 0.55 * (part >= PART.legL && z > 0.03 ? gauss(y - 0.7, 0.13) * sstep(0.04, 0.11, z) + 0.6 * gauss(y - knee, 0.06) : 0) + 0.25 * (z < -0.05 ? gauss(y - 0.9, 0.07) : 0) : null,
  });
  const col = rgb(look.bottomColor);
  if (hiddenAbove) without(G, hiddenAbove);
  const o = { color: col, rough: F.rough, fold: F.fold, pat: F.pat, flag: flags(F.seam) };
  // (No turned-in band on a long leg: over the instep it stood out in front of the hem.)
  C.put('trousers', pack(G, { ...o, wall: 0.003, turn: F.short ? 0.022 : 0 }));
  const sew = (fs, x) => {
    const P = cuts(G, fs, true);
    if (P.tri.length) C.put('trousers', pack(P, { ...o, turn: 0, wall: 0.004, lift: 0.0016, flag: flags(3), ...x }));
  };
  const top = (x, y, z) => waistY(Math.atan2(x, z - CZ)) - y;
  // Waistband.
  const band = F.cuff ? 0.045 : 0.038;
  sew([(x, y, z) => band - top(x, y, z)], F.cuff ? { lift: 0.0035, wall: 0.006, flag: flags(0, 0, 1), rib: 1 } : { lift: 0.0022, wall: 0.0045 });
  // Back pockets: patches of the same cloth with a pointed bottom.
  if (F.pat === 4 || F.short || F.pat === 6)
    for (const s of [1, -1]) {
      const px = 0.077;
      const yT = 0.985;
      sew(
        [
          (x, y, z) => (z < -0.01 ? 0.062 - Math.abs(x * s - px) - (yT - y) * 0.05 : -1),
          (x, y) => yT - y + (x * s - px) * 0.08,
          (x, y) => y - (0.852 + 0.22 * Math.abs(x * s - px)),
        ],
        { lift: 0.0022, wall: 0.0036 },
      );
    }
  // Belt loops.
  if (!F.cuff && q > 0.7 && !hiddenAbove)
    for (const a of [0.42, 1.25, 2.2, Math.PI, TAU - 2.2, TAU - 1.25, TAU - 0.42]) {
      const c = [Math.sin(a), Math.cos(a)];
      sew([(x, y, z) => (x * c[0] + (z - CZ) * c[1] > 0 ? 0.0062 - Math.abs(x * c[1] - (z - CZ) * c[0]) : -1), (x, y, z) => 0.043 - top(x, y, z), (x, y, z) => top(x, y, z) + 0.0015], { lift: look.belt ? 0.0095 : 0.005, wall: 0.006 });
    }
  if (look.belt && !F.cuff && !hiddenAbove) {
    const bc = rgb(look.belt);
    const P = cuts(G, [(x, y, z) => 0.034 - top(x, y, z), (x, y, z) => top(x, y, z) - 0.003], true);
    if (P.tri.length) C.put('belt', pack(P, { color: bc, rough: 0.46, fold: 0.12, pat: 7, flag: flags(3), lift: 0.0068, wall: 0.0045, turn: 0, shade: 0.4 }));
    buckle(C, pelvis, P);
  }
  if (F.cuff) {
    // The draw cord at the front of the elastic waist.
    const mb = new MeshBuilder();
    const sk = clothSkin(G);
    for (const s of [1, -1]) {
      const path = [];
      for (let k = 0; k <= 8; k++) {
        const y = 1.012 - k * 0.0145;
        const a = s * (0.06 + 0.02 * Math.sin(k * 0.7));
        const c = pelvis.point(Math.max(y, CROTCH), a);
        path.push([c[0], y, c[2] + 0.006 + (k === 0 ? -0.004 : 0)]);
      }
      loft(mb, path, false, circle(0.0026, 5), [0.75, 0.74, 0.7], [0.9, 0, 0, 0], (i) => sk(path[i]));
    }
    if (!hiddenAbove) C.put('trousers', asCloth(mb.chunk()));
  }
  // The skin the trousers hide.
  const { wp, nw } = body;
  for (let v = 0; v < nw; v++) {
    const y = wp[3 * v + 1];
    if (C.skin.armW[v] > 0.4) continue;
    if (y > hem + 0.06 && y < WAIST - 0.035 && C.skin.footW[v] < 0.5) C.cover[v] = 1;
    C.firm[v] = Math.max(C.firm[v], waistFirm(y));
  }
  return { pelvis, legs, G };
}

function buckle(C, pelvis, P) {
  const { look } = C;
  const mb = new MeshBuilder();
  const metal = rgb(look.buckle || '#c2c7cc');
  const g = [0.32, 1, 0, 0];
  const y = waistY(0) - 0.0185;
  const c = [0, y, pelvis.point(y, 0)[2] + 0.0095];
  let zmax = -1;
  if (P) for (let i = 0; i < P.n; i++) if (Math.abs(P.p[3 * i]) < 0.03 && Math.abs(P.p[3 * i + 1] - y) < 0.02) zmax = Math.max(zmax, P.p[3 * i + 2] + 0.0085);
  if (zmax > 0) c[2] = zmax;
  const skin = { si: [B.hips, 0, 0, 0], sw: [1, 0, 0, 0] };
  const hw = 0.027;
  const hh = 0.0205;
  const r = 0.006;
  const path = [];
  for (let k = 0; k < 4; k++) {
    const cx = k === 0 || k === 3 ? hw - r : -hw + r;
    const cy = k < 2 ? hh - r : -hh + r;
    for (let j = 0; j <= 4; j++) {
      const a = (k * Math.PI) / 2 + (j / 4) * (Math.PI / 2);
      path.push([c[0] + cx + Math.cos(a) * r, c[1] + cy + Math.sin(a) * r, c[2]]);
    }
  }
  loft(mb, path, true, rectProfile(0.0025, 0.0035), metal, g, () => skin, () => [0, 0, 1]);
  loft(mb, [[c[0] - hw + 0.004, c[1], c[2] + 0.002], [c[0] + 0.004, c[1], c[2] + 0.0035]], false, circle(0.0016, 5), metal, g, () => skin);
  C.put('belt', mb.chunk());
}

// ------------------------------------------------------------------ tops
// hem: height of the lower edge; ease: [shoulders, chest, hem]; fall: how straight it hangs;
// sl: sleeve ease [upper, lower]; neck: size of the neck hole; vee: bottom of a V opening.
export const TOPS = {
  tee: { hem: 0.9, sleeve: 'short', ease: [0.01, 0.022, 0.03], fall: 0.12, sl: [0.018, 0.027], neck: 1, band: 1, rough: 0.94, fold: 0.55, pat: 3, seam: 2, amp: 1 },
  tank: { hem: 0.905, sleeve: 'none', ease: [0.007, 0.012, 0.022], fall: 0.16, sl: [0.01, 0.01], neck: 1.04, scoop: 1.375, rough: 0.94, fold: 0.45, pat: 3, seam: 0, amp: 0.8 },
  polo: { hem: 0.905, sleeve: 'short', ease: [0.01, 0.02, 0.028], fall: 0.12, sl: [0.017, 0.024], neck: 1, vee: [1.375, 0.35], collar: 'polo', rough: 0.88, fold: 0.5, pat: 3, seam: 2, placket: 1, amp: 0.9 },
  hawaiian: { hem: 0.89, sleeve: 'short', ease: [0.011, 0.026, 0.038], fall: 0.05, sl: [0.022, 0.03], neck: 1.05, vee: [1.31, 0.62], collar: 'camp', rough: 0.72, fold: 0.6, pat: 2, seam: 2, placket: 2, amp: 1.2 },
  flannel: { hem: 0.875, tail: 0.035, sleeve: 'long', ease: [0.011, 0.024, 0.034], fall: 0.08, sl: [0.018, 0.018], cuff: 0.055, neck: 1, vee: [1.385, 0.42], collar: 'shirt', rough: 0.95, fold: 0.7, pat: 1, seam: 2, placket: 2, amp: 1.1 },
  hoodie: { hem: 0.895, sleeve: 'long', ease: [0.018, 0.032, 0.042], fall: 0.03, sl: [0.026, 0.028], cuff: 0.06, neck: 1.14, hood: true, rough: 0.97, fold: 0.6, pat: 3, seam: 2, rib: 1, amp: 1.45 },
  shirt: { hem: 0.88, tail: 0.035, sleeve: 'long', ease: [0.01, 0.021, 0.03], fall: 0.1, sl: [0.016, 0.016], cuff: 0.055, neck: 1, vee: [1.385, 0.42], collar: 'shirt', rough: 0.72, fold: 0.6, pat: 0, seam: 2, placket: 2, amp: 1 },
  // Worn open over a tank top, sleeves turned up.
  openshirt: { hem: 0.87, tail: 0.04, sleeve: 'long', cut: 1.03, ease: [0.012, 0.03, 0.042], fall: 0.04, sl: [0.02, 0.02], neck: 1.04, open: [0.045, 0.085], collar: 'shirt', rough: 0.8, fold: 0.7, pat: 0, seam: 2, amp: 1.3, under: { top: 'tank', topColor: '#eeeae0' } },
};
// Jackets by colour (the shop sells them by colour); a suit is a jacket over a white shirt and tie.
export const JACKETS = {
  '#1d1d1f': { kind: 'leather', hem: 0.925, ease: [0.021, 0.034, 0.036], fall: 0.1, sl: [0.026, 0.024], cuff: 0.058, open: [0.034, 0.05], collar: 'band', zip: 1, rough: 0.4, fold: 0.55, pat: 7, seam: 3, amp: 1.2, wall: 0.0045 },
  '#5a3a22': { kind: 'suede', hem: 0.915, ease: [0.021, 0.034, 0.036], fall: 0.08, sl: [0.026, 0.024], cuff: 0.06, open: [0.034, 0.05], collar: 'shirtBig', zip: 1, rough: 1, fold: 0.5, pat: 6, seam: 3, amp: 1, wall: 0.0045 },
  '#2b4c7e': { kind: 'denim', hem: 0.935, ease: [0.019, 0.031, 0.03], fall: 0.12, sl: [0.024, 0.022], cuff: 0.058, open: [0.034, 0.05], collar: 'shirtBig', rough: 0.92, fold: 0.75, pat: 4, seam: 2, amp: 1.1, wall: 0.004 },
  '#4b5320': { kind: 'bomber', hem: 0.925, ease: [0.021, 0.036, 0.04], fall: 0.03, sl: [0.03, 0.03], cuff: 0.058, open: [0.032, 0.045], collar: 'rib', zip: 1, rough: 0.55, fold: 0.6, pat: 0, seam: 3, rib: 1, amp: 1.4, wall: 0.0045 },
  suit: { kind: 'suit', hem: 0.845, ease: [0.019, 0.027, 0.034], fall: 0.1, sl: [0.022, 0.02], cuff: 0.062, lapel: true, collar: 'suit', rough: 0.62, fold: 0.25, pat: 0, seam: 0, amp: 0.45, wall: 0.004 },
};

// A plate carrier, worn over everything: stiff, short, open at the sides of the neck and the arms.
export const VEST_CUT = { kind: 'vest', color: '#4a4f45', hem: 1.02, sleeve: 'none', ease: [0.021, 0.031, 0.031], fall: 0.35, sl: [0.01, 0.01], neck: 1.32, scoop: 1.372, rough: 0.96, fold: 0.06, pat: 3, seam: 2, amp: 0.12, wall: 0.014 };

/** The neck hole: an ellipse around the neck; size 1 is a crew neck. */
const NECK = { z: 0.032, x: 0.088, front: 0.064, back: 0.062 };
const neckIn = (x, z, k) => Math.hypot(x / (NECK.x * k), (z - NECK.z) / ((z > NECK.z ? NECK.front : NECK.back) * k));

/** One top layer. T as in TOPS/JACKETS; o: color, name, over (tubes it must clear), drop. */
export function cutTop(C, T, o) {
  const { body, M, q } = C;
  const J = body.J;
  const color = o.color;
  const long = T.sleeve !== 'short' && T.sleeve !== 'none';
  const wrist = J[B.handL][1];
  const hemY = T.hem - (T.tail ? T.tail * 0.3 : 0);
  // The inner side of the arms at each height: the trunk's cloth may not reach into them.
  const armIn = (y) => {
    M.armIn ??= new Map();
    const k = Math.round(clamp(y, 0.88, SPLIT) * 50);
    if (!M.armIn.has(k)) {
      const s = M.slice(KINDS.armL, k / 50);
      let m = 9;
      for (let i = 0; i < s.length; i += 2) m = Math.min(m, s[i]);
      M.armIn.set(k, m);
    }
    return M.armIn.get(k);
  };
  const trunk = new Tube(M, 'core', {
    y0: SPLIT + 0.03,
    y1: hemY - 0.05,
    ease: (y) => lerp(T.ease[2], T.ease[1], sstep(1.0, 1.2, y)),
    bridge: () => 0.96,
    fall: T.fall,
    gather: T.rib ? (r, y, a) => lerp(r, Math.min(r, (o.over?.[0]?.tube.at(y, a) ?? r) + 0.012), sstep(T.hem + 0.06, T.hem + 0.03, y)) : null,
    most: (y, a) => {
      const s = Math.abs(Math.sin(a));
      return y > 0.9 && s > 0.5 ? (Math.max(armIn(y) - (long ? 0.011 : 0.007), 0.158) + 0.03 * sstep(1.0, 0.9, y)) / s : 9;
    },
    over: o.over,
  });
  const yk = yokeSurface(C.fit, M, T.hood || T.kind ? 14 : 9);
  const G = new Cloth();
  const Nh = Math.round(44 * q);
  const N = 2 * Nh;
  const ang = (j) => (j / N) * TAU;
  const uA = (j) => (j <= Nh ? ang(j) : ang(j) - TAU) * 0.15;
  // The yoke: from the neck hole over the shoulders to the armpits.
  const nY = Math.round(19 * q) + 1;
  const cols = [];
  const S = 44;
  for (let j = 0; j < N; j++) {
    const th = ang(j);
    const st = Math.sin(th);
    const ct = Math.cos(th);
    const pts = [];
    for (let i = 0; i <= S; i++) {
      const ph = (i / S) * (YP1 - 0.04);
      const r0 = yk(th, ph);
      const x = st * Math.cos(ph) * r0;
      const z = CZ + ct * Math.cos(ph) * r0;
      if (ph > 0.6 && neckIn(x, z, T.neck) < 1) {
        // Stop exactly on the rim.
        if (pts.length) {
          const l = pts[pts.length - 1];
          const a = l.k - 1;
          const b = 1 - neckIn(x, z, T.neck);
          const u = a / (a + b);
          const e = T.ease[0];
          const r = r0 + e;
          pts.push({ q: [lerp(l.q[0], st * Math.cos(ph) * r, u), lerp(l.q[1], SPLIT + Math.sin(ph) * r, u), lerp(l.q[2], CZ + ct * Math.cos(ph) * r, u)] });
        }
        break;
      }
      const e = lerp(T.ease[1], T.ease[0], sstep(0.25, 0.85, ph)) * (1 - 0.2 * Math.abs(st));
      const r = r0 + e;
      pts.push({ k: neckIn(x, z, T.neck), q: [st * Math.cos(ph) * r, SPLIT + Math.sin(ph) * r, CZ + ct * Math.cos(ph) * r] });
    }
    // Equal steps along the column.
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i].q[0] - pts[i - 1].q[0], pts[i].q[1] - pts[i - 1].q[1], pts[i].q[2] - pts[i - 1].q[2]));
    const len = L[L.length - 1];
    const col = [];
    let i = 0;
    for (let r = 0; r <= nY; r++) {
      const d = len * (1 - r / nY);
      while (i < L.length - 2 && L[i + 1] < d) i++;
      while (i > 0 && L[i] > d) i--;
      const u = clamp((d - L[i]) / (L[i + 1] - L[i] || 1), 0, 1);
      col.push({ q: [0, 1, 2].map((c) => lerp(pts[i].q[c], pts[i + 1].q[c], u)), d });
    }
    cols.push({ col, len });
  }
  let prev = null;
  const neck = [];
  for (let r = 0; r <= nY; r++) {
    const row = [];
    for (let j = 0; j < N; j++) {
      const c = cols[j].col[r];
      const w = G.add(c.q, PART.yoke, 1, r === 0 ? 0 : 0.4);
      if (r === 0) neck.push(w);
      row.push([w, SPLIT + c.d]);
    }
    if (prev)
      for (let j = 0; j < N; j++) {
        const j1 = (j + 1) % N;
        const u0 = j < Nh ? uA(j) : ang(j) * 0.15 - TAU * 0.15;
        const u1 = u0 + (TAU / N) * 0.15;
        G.quad([prev[j][0], u0, prev[j][1]], [prev[j1][0], u1, prev[j1][1]], [row[j][0], u0, row[j][1]], [row[j1][0], u1, row[j1][1]]);
      }
    prev = row;
    if (r < 7 * q) (G.rings ||= []).push(row.map(([w]) => w));
  }
  // Where the sleeves begin: the columns whose skin belongs to the arm.
  const near = bodyGrid(C.fit, M);
  let ja = 0;
  let jb = Nh;
  for (let j = 1; j < Nh; j++) {
    const c = cols[j].col[nY].q;
    const b = near(c[0], c[1] + 0.02, c[2], () => true)[0];
    const arm = b && M.armW[b[1]] >= 0.5;
    if (arm && !ja) ja = j;
    if (arm) jb = j;
  }
  ja = Math.max(2, ja - 1);
  jb = Math.min(Nh - 2, jb + 1);
  // The underarm gusset, front to back, on each side.
  const K = Math.round(6 * q) + 1;
  const gusset = (s) => {
    const a = G.p.slice(3 * prev[s > 0 ? ja : N - ja][0], 3 * prev[s > 0 ? ja : N - ja][0] + 3);
    const b = G.p.slice(3 * prev[s > 0 ? jb : N - jb][0], 3 * prev[s > 0 ? jb : N - jb][0] + 3);
    const out = [];
    for (let k = 1; k <= K; k++) {
      const t = k / (K + 1);
      out.push([G.add([lerp(a[0], b[0], t) * 1.0 - s * 0.004 * Math.sin(Math.PI * t), SPLIT + 0.004 * Math.sin(Math.PI * t), lerp(a[2], b[2], t)], PART.yoke, 1, 0.5), SPLIT]);
    }
    return out;
  };
  const gL = gusset(1);
  const gR = gusset(-1);
  // The trunk.
  const loop = [...prev.slice(0, ja + 1), ...gL, ...prev.slice(jb, N - jb + 1), ...gR.slice().reverse(), ...prev.slice(N - ja)];
  const n = loop.length;
  const start = loop.map(([w]) => G.p.slice(3 * w, 3 * w + 3));
  const a0 = [];
  for (let c = 0; c < n; c++) {
    let a = Math.atan2(start[c][0], start[c][2] - CZ);
    if (c) while (a < a0[c - 1] - 0.3) a += TAU;
    if (c && a < a0[c - 1] + 1e-3) a = a0[c - 1] + 1e-3;
    a0.push(c ? a : 0);
  }
  const hemAt = (a) => T.hem - (T.tail ? T.tail * 0.3 : 0) + (T.tail ? T.tail * Math.sin(a) ** 2 : 0);
  const nT = Math.round(((SPLIT - T.hem) / 0.0125) * q);
  const back = loop.findIndex((_, c) => a0[c] >= Math.PI - 1e-4);
  const uT = (a, c) => (c < back ? a : a - TAU) * 0.15;
  let up = loop.map(([w]) => [w, SPLIT]);
  let aUp = a0;
  for (let r = 1; r <= nT; r++) {
    const t = sstep(0, 12 * q, r);
    const row = [];
    const aR = [];
    for (let c = 0; c < n; c++) {
      const a = lerp(a0[c], (c / n) * TAU, t);
      const y = lerp(SPLIT, hemAt(a), r / nT);
      const Q = trunk.point(y, a);
      const k = sstep(0, 6 * q, r);
      Q[0] = lerp(start[c][0], Q[0], k);
      Q[2] = lerp(start[c][2], Q[2], k);
      aR.push(a);
      row.push([G.add(Q, PART.trunk, y - hemAt(a), r >= nT ? 0 : lerp(0.5, 0.12, sstep(0, 8 * q, r))), y]);
    }
    for (let c = 0; c < n; c++) {
      const c1 = (c + 1) % n;
      const e0 = c < back ? 0 : -TAU;
      const f = (arr, i) => (i === 0 && c1 === 0 ? arr[0] + TAU : arr[i]) + e0;
      G.quad([up[c][0], (aUp[c] + e0) * 0.15, up[c][1]], [up[c1][0], f(aUp, c1) * 0.15, up[c1][1]], [row[c][0], (aR[c] + e0) * 0.15, row[c][1]], [row[c1][0], f(aR, c1) * 0.15, row[c1][1]]);
    }
    up = row;
    aUp = aR;
  }
  // The sleeves.
  const elbow = J[B.lowerArmL][1];
  const sEnd = T.sleeve === 'none' ? SPLIT - 0.03 : T.sleeve === 'short' ? 1.178 : T.cut || wrist + 0.012;
  const nS = Math.max(2, Math.round(((SPLIT - sEnd) / 0.0115) * q));
  const cuffH = T.cut ? 0.05 : 0.045;
  const arms = [];
  for (let s = 0; s < 2; s++) {
    const sd = s ? -1 : 1;
    const tube = new Tube(M, s ? 'armR' : 'armL', {
      y0: SPLIT + 0.02,
      y1: sEnd - 0.03,
      ease: (y) => lerp(T.sl[1], T.sl[0], sstep(elbow - 0.06, elbow + 0.06, y)),
      bridge: () => 0.95,
      fall: T.sleeve === 'short' ? 0.08 : 0.16,
      gather: long && !T.cut && T.cuff ? (r, y) => lerp(r, Math.min(r, T.cuff * 0.78), sstep(sEnd + cuffH + 0.018, sEnd + cuffH - 0.004, y)) : null,
      // Not into the trunk.
      most: (y, a, cx) => {
        const inn = -Math.sin(a) * sd;
        const lim = Math.max(armIn(y) - 0.0085, 0.13);
        return inn > 0.4 ? (Math.abs(cx) - lim) / inn : 9;
      },
    });
    arms.push(tube);
    const part = s ? PART.armR : PART.armL;
    const lp = s ? [...prev.slice(N - jb, N - ja + 1), ...gR] : [...prev.slice(ja, jb + 1), ...gL.slice().reverse()];
    const m = lp.length;
    const st = lp.map(([w]) => G.p.slice(3 * w, 3 * w + 3));
    const ax = tube.axis(SPLIT);
    const b0 = [];
    for (let c = 0; c < m; c++) {
      let b = Math.atan2(st[c][0] - ax[0], st[c][2] - ax[1]);
      if (c) while (b < b0[c - 1] - 0.4) b += TAU;
      if (c && b < b0[c - 1] + 1e-3) b = b0[c - 1] + 1e-3;
      b0.push(b);
    }
    let shift = 0;
    for (let c = 0; c < m; c++) shift += (b0[c] - (c / m) * TAU) / m;
    const uS = (b) => sd * (10 + sd * b * 0.05);
    let pr = lp.map(([w], c) => [w, uS(b0[c]), SPLIT]);
    let prE = uS(b0[0] + TAU);
    for (let r = 1; r <= nS; r++) {
      const t = sstep(0, 8 * q, r);
      const y = lerp(SPLIT, sEnd, r / nS);
      const row = [];
      for (let c = 0; c < m; c++) {
        const b = lerp(b0[c], shift + (c / m) * TAU, t);
        const Q = tube.point(y, b);
        const k = sstep(0, 5 * q, r);
        Q[0] = lerp(st[c][0], Q[0], k);
        Q[2] = lerp(st[c][2], Q[2], k);
        row.push([G.add(Q, part, r === nS ? 0 : y - sEnd, r === nS ? 0 : lerp(0.45, 0.12, sstep(0, 6 * q, r))), uS(b), y]);
      }
      const rE = uS(lerp(b0[0], shift, t) + TAU);
      for (let c = 0; c < m; c++) {
        const c1 = (c + 1) % m;
        G.quad(pr[c], c1 ? pr[c1] : [pr[0][0], prE, pr[0][2]], row[c], c1 ? row[c1] : [row[0][0], rE, row[0][2]]);
      }
      pr = row;
      prE = rE;
    }
  }
  // An even rim around the neck.
  for (let it = 0; it < 14; it++) {
    const s = neck.map((w) => pointOf(G, w));
    neck.forEach((w, j) => {
      for (let k = 0; k < 3; k++) G.p[3 * w + k] = lerp(s[j][k], (s[(j + 1) % N][k] + s[(j + N - 1) % N][k]) / 2, 0.5);
    });
  }
  const A = T.amp ?? 1;
  finish(G, C, {
    smooth: 5,
    least: Math.max(0.006, T.ease[0] * 0.75),
    soft: 5,
    weights: (W, i, k, at) => {
      // A loose hem hangs from the hips: it only half follows the thighs. Cuffs ignore the hand.
      if (G.part[k] === PART.trunk) {
        for (const [b, up2] of [[B.upperLegL, B.hips], [B.upperLegR, B.hips]]) {
          if (at[b] === undefined) continue;
          const m = W[i + at[b]] * 0.55;
          W[i + at[b]] -= m;
          W[i + at[up2]] += m;
        }
      }
      for (const [h, l] of [[B.handL, B.lowerArmL], [B.handR, B.lowerArmR]]) {
        if (at[h] === undefined) continue;
        W[i + at[l]] += W[i + at[h]];
        W[i + at[h]] = 0;
      }
      // A cloth without sleeves hangs from the shoulders: a raised arm pulls it along only a little.
      if (T.sleeve === 'none')
        for (const [u, c] of [[B.upperArmL, B.chest], [B.upperArmR, B.chest]]) {
          if (at[u] === undefined || at[c] === undefined) continue;
          const m = W[i + at[u]] * lerp(0.92, 0.05, sstep(1.2, 1.28, G.p[3 * k + 1]));
          W[i + at[u]] -= m;
          W[i + at[c]] += m;
        }
      // A short sleeve stays on the upper arm when the elbow bends.
      if (T.sleeve === 'short')
        for (const [l, u] of [[B.lowerArmL, B.upperArmL], [B.lowerArmR, B.upperArmR]]) {
          if (at[l] === undefined || at[u] === undefined) continue;
          W[i + at[u]] += W[i + at[l]];
          W[i + at[l]] = 0;
        }
    },
    fold: (x, y, z, part, u) => {
      const a = Math.atan2(x, z - CZ);
      if (part === PART.yoke) {
        // Pulls from the armpits towards the chest and the shoulder blades.
        const k = gauss(Math.abs(x) - 0.17, 0.06) * gauss(y - 1.29, 0.06);
        return A * 0.0034 * k * ridge((y - Math.abs(x) * 0.8) * 34, a * 2, 21);
      }
      if (part === PART.trunk) {
        let f = 0.0032 * sstep(1.24, 1.16, y) * noise(a * 2.6 + 9, y * 3.2, 23);
        // Flutes towards the hem, and cloth settling at the small of the back and the waist.
        f += 0.0085 * sstep(1.14, T.hem, y) * noise(a * 3.4, y * 1.6, 25) * (T.rib ? sstep(T.hem + 0.02, T.hem + 0.07, y) : 1);
        f += 0.0036 * gauss(y - 1.03, 0.07) * ridge(y * 24 + Math.sin(a * 2) * 1.6, a * 1.6, 27) * (z < CZ ? 1 : 0.3);
        return f * A;
      }
      const m = (Math.abs(u) - 10) / 0.05;
      const sd = part === PART.armL ? 31 : 37;
      let f = 0.0028 * noise(m * 0.9, y * 9, sd);
      if (long) {
        f += 0.0046 * gauss(y - elbow, 0.055) * ridge(y * 44 + Math.sin(m) * 0.9, m * 0.6, sd + 1);
        if (!T.cut) f += 0.0044 * sstep(1.03, 0.94, y) * sstep(sEnd + cuffH - 0.005, sEnd + cuffH + 0.012, y) * ridge(y * 40 + Math.sin(m + 1) * 0.9, m * 0.5, sd + 2);
      }
      return f * A;
    },
    crease: (c, i, x, y, z, part) => {
      if (part === PART.armL || part === PART.armR) c[i] = gauss(y - elbow, 0.08);
      else c[i + 3] = gauss(y - 1.06, 0.1);
      if (part === PART.yoke) c[i] = 0.6 * gauss(Math.abs(x) - 0.17, 0.05) * gauss(y - 1.27, 0.05);
    },
  });
  // Openings.
  const gap = T.open ? (y) => lerp(T.open[1], T.open[0], sstep(T.hem, 1.38, y)) + (y > 1.38 ? (y - 1.38) * 0.12 : 0) : T.lapel ? (y) => (y > 1.12 ? 0.004 + (y - 1.12) * 0.34 : 0.004 + (1.12 - y) * 0.16) : null;
  const fs = [];
  if (gap) fs.push((x, y, z) => (z < 0.03 ? 1 : Math.abs(x) - gap(y)));
  if (T.vee) fs.push((x, y, z) => (z < 0.03 ? 1 : Math.max((T.vee[0] - y) * 0.8, Math.abs(x) - Math.max(0, y - T.vee[0]) * T.vee[1])));
  if (T.sleeve === 'none') {
    if (T.kind === 'vest') fs.push((x, y) => lerp(0.2, 0.12, sstep(1.09, 1.24, y)) - Math.abs(x));
    // The armhole: an even curve from the strap down under the arm. Nothing is left of the sleeve.
    else
      fs.push((x, y, z, part) => {
        if (part === PART.armL || part === PART.armR) return -0.012;
        // By the height of the strap over the shoulder, by the direction round the ribs at the side.
        const strap = 0.137 - Math.abs(x);
        const u = clamp((1.31 - y) / 0.13, 0, 1);
        const half = 0.64 * Math.sqrt(1 - u * u);
        const side = (Math.abs(Math.atan2(Math.abs(x), z - CZ) - Math.PI / 2) - half) * 0.17 + Math.max(0, 1.18 - y);
        return lerp(side, strap, sstep(1.25, 1.33, y));
      });
    fs.push((x, y, z) => {
      const low = z > CZ ? T.scoop : 1.42;
      if (T.kind === 'vest') return Math.max(low - y, Math.abs(x) - 0.068 * Math.sqrt(clamp((y - low) / 0.05, 0, 1)));
      return Math.max(low - y, Math.abs(x) - 0.094 * Math.sqrt(clamp((y - low) / 0.1, 0, 1)));
    });
  }
  let R = cuts(G, fs, false);
  if (o.drop) R = without(R, o.drop);
  const fl = flags(T.seam, T.placket || 0, 0);
  const mat = { color, rough: T.rough, fold: T.fold, pat: T.pat };
  C.put(o.name, pack(R, { ...mat, flag: fl, wall: T.wall ?? 0.0028, turn: T.kind ? 0.03 : 0.016 }));
  const sew = (list, x) => {
    const P = cuts(R, list, true);
    if (P.tri.length) C.put(o.name, pack(P, { ...mat, flag: flags(3), turn: 0, wall: 0.004, lift: 0.0015, ...x }));
  };
  if (!o.drop) {
    const sleeve = (s) => (x, y, z, part) => (part === (s > 0 ? PART.armL : PART.armR) ? sEnd + cuffH - y : -1);
    if (T.rib) {
      sew([(x, y, z, part) => (part === PART.trunk ? T.hem + 0.055 - y : -1)], { lift: 0.002, wall: 0.005, flag: flags(0, 0, 1) });
      for (const s of [1, -1]) sew([sleeve(s)], { lift: 0.002, wall: 0.005, flag: flags(0, 0, 1) });
    } else if (long && T.kind !== 'suit') for (const s of [1, -1]) sew([sleeve(s)], { lift: T.cut ? 0.004 : 0.002, wall: T.cut ? 0.008 : 0.0045 });
    // The button strip of a shirt, or the facing and zip along a jacket's front edges.
    if (T.placket) {
      const y0 = T.placket === 1 ? 1.29 : 0;
      const w = 0.0165;
      sew([(x, y, z) => (z > 0.03 ? w - Math.abs(x) : -1), (x, y) => y - y0, (x, y) => (T.vee ? T.vee[0] + 0.004 - y : 1)], { flag: flags(3, T.placket), lift: 0.0018 });
    }
    if (gap && T.kind !== 'suit') sew([(x, y, z) => (z > 0.03 ? gap(y) + 0.026 - Math.abs(x) : -1)], { lift: 0.0018 });
    if (T.zip) for (const s of [1, -1]) sew([(x, y, z) => (z > 0.03 && x * s > 0 ? gap(y) + 0.0055 - Math.abs(x) : -1)], { color: rgb('#a9adb3'), rough: 0.35, pat: 8, lift: 0.0028, wall: 0.005 });
    if (T.kind === 'leather' || T.kind === 'denim' || T.kind === 'suede') {
      // Chest pockets (slanted welts on leather, flaps on denim and suede).
      for (const s of [1, -1])
        sew(
          T.kind === 'leather'
            ? [(x, y, z) => (z > 0.03 ? 0.0055 - Math.abs((y - 1.05) * 0.5 - (x * s - 0.118) * 0.86) : -1), (x, y) => 0.062 - Math.hypot(x * s - 0.118, y - 1.05)]
            : [(x, y, z) => (z > 0.03 ? 0.047 - Math.abs(x * s - 0.098) : -1), (x, y) => 1.275 - y, (x, y) => y - 1.225 - 0.2 * Math.abs(Math.abs(x * s - 0.098) - 0.02)],
          { lift: 0.0026, wall: 0.0045 },
        );
    }
    if (T.kind === 'vest') {
      const panel = (cx, w, y0, y1, front = 1) => [(x, y, z) => (z * front > (front > 0 ? 0.03 : 0) ? w - Math.abs(x - cx) : -1), (x, y) => y1 - y, (x, y) => y - y0];
      const dark = scale3(color, 0.62);
      // The plates, front and back, the webbing across them, and three pouches in a row.
      for (const s of [1, -1]) {
        sew(panel(0, 0.118, 1.075, 1.345, s), { lift: 0.011, wall: 0.014, color: scale3(color, 0.9) });
        for (const y of [1.285, 1.24, 1.195]) sew(panel(0, 0.11, y - 0.0115, y + 0.0115, s), { lift: 0.0155, wall: 0.005, color: scale3(color, 1.35) });
      }
      for (const x of [-0.078, 0, 0.078]) {
        sew(panel(x, 0.034, 1.055, 1.168), { lift: 0.034, wall: 0.028, color: dark });
        sew(panel(x, 0.035, 1.14, 1.172), { lift: 0.0385, wall: 0.034, color: scale3(color, 0.8) });
      }
      // The cummerbund round the waist.
      sew([(x, y, z, part) => (part === PART.trunk ? 1.15 - y : -1), (x, y) => y - 1.045, (x) => Math.abs(x) - 0.112], { lift: 0.007, wall: 0.01, color: dark });
    }
    if (T.kind === 'suit') lapels(C, G, R, gap, color, T);
    if (T.hood) hood(C, G, cols, nY, color, T, sew);
  }
  if (T.collar) collar(C, G, neck, T.collar, scale3(color, T.kind === 'suit' ? 0.94 : 1), T, gap, o.name);
  if (T.band) neckBand(C, G, neck, color, T, o.name);
  // The skin under the garment. (Not under a vest: it comes off again.)
  const { wp, nw } = body;
  for (let v = T.kind === 'vest' ? nw : 0; v < nw; v++) {
    const x = wp[3 * v];
    const y = wp[3 * v + 1];
    const z = wp[3 * v + 2];
    if (y > 1.52) continue;
    const front = z > 0.03;
    if (C.skin.armW[v] > 0.5) {
      if (T.sleeve === 'none') continue;
      if (y > sEnd + (long && !T.cut ? 0.045 : 0.026) && y < 1.5) C.cover[v] = 1;
      continue;
    }
    if (y < T.hem + 0.05) continue;
    if (neckIn(x, z, T.neck) < 1.3 && y > 1.36) continue;
    if (front && gap && Math.abs(x) < gap(y) + 0.045) continue;
    if (front && T.vee && y > T.vee[0] - 0.045 && Math.abs(x) < (y - T.vee[0] + 0.045) * T.vee[1] + 0.03) continue;
    if (T.sleeve === 'none' && (y > (front ? T.scoop : 1.42) - 0.05 || Math.abs(x) > 0.115) && y > 1.17) continue;
    C.cover[v] = 1;
  }
  return { trunk, arms, G };
}

/** Outward direction (horizontal) at a point of the neck hole. */
const neckDir = (q) => {
  const d = [q[0] / NECK.x, 0, (q[2] - NECK.z) / 0.063];
  return norm3([d[0] * 0.063, 0, d[2] * NECK.x]);
};
const pointOf = (G, w) => G.p.slice(3 * w, 3 * w + 3);
function weightOf(G, w) {
  const NW = G.bones.length;
  const top = G.bones
    .map((b, i) => [G.W[w * NW + i], b])
    .sort((a, b) => b[0] - a[0])
    .slice(0, 4);
  while (top.length < 4) top.push([0, 0]);
  const s = top.reduce((a, t) => a + t[0], 0) || 1;
  return { si: top.map((t) => t[1]), sw: top.map((t) => t[0] / s) };
}

/** The knitted band around the neck of a T-shirt. */
function neckBand(C, G, neck, color, T, name) {
  const mb = new MeshBuilder();
  const n = neck.length;
  const P = neck.map((w) => pointOf(G, w));
  const K = neck.map((w) => weightOf(G, w));
  sheet(
    mb,
    n,
    2,
    (s, t) => {
      const i = Math.round(s * n) % n;
      const d = neckDir(P[i]);
      const k = lerp(0.004, -0.0085, t);
      return [P[i][0] + d[0] * k, P[i][1] + lerp(-0.003, 0.0115, t), P[i][2] + d[2] * k];
    },
    0.0042,
    () => scale3(color, 0.95),
    [T.rough, 0, 0, 0],
    (s) => K[Math.round(s * n) % n],
    null,
  );
  C.put(name, asCloth(mb.chunk(), 3));
}

/** The rim of the neck hole as n evenly spaced, smooth points, each with the vertex nearest to it. */
function rim(G, neck, n) {
  const R = neck.map((w) => pointOf(G, w));
  const L = [0];
  for (let j = 0; j < R.length; j++) {
    const a = R[j];
    const b = R[(j + 1) % R.length];
    L.push(L[j] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  let out = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (i / n) * L[R.length];
    while (L[j + 1] < d) j++;
    const u = (d - L[j]) / (L[j + 1] - L[j] || 1);
    const b = (j + 1) % R.length;
    out.push({ q: R[j].map((x, c) => lerp(x, R[b][c], u)), w: neck[u < 0.5 ? j : b] });
  }
  for (let it = 0; it < 3; it++) out = out.map((o, i) => ({ w: o.w, q: o.q.map((x, c) => x * 0.5 + (out[(i + 1) % n].q[c] + out[(i + n - 1) % n].q[c]) * 0.25) }));
  return out;
}

/** Shirt, polo, camp, band, ribbed and suit collars, standing on the neck hole. */
function collar(C, G, neck, kind, color, T, gap, name) {
  const spec = {
    polo: { h: 0.025, flap: 0.036, out: 0.016, point: 0.012, open: 0.17 },
    shirt: { h: 0.03, flap: 0.043, out: 0.017, point: 0.03, open: 0.2 },
    shirtBig: { h: 0.032, flap: 0.056, out: 0.026, point: 0.034, open: 0.3 },
    camp: { h: 0.013, flap: 0.052, out: 0.036, point: 0.034, open: 0.42 },
    band: { h: 0.036, flap: 0, out: 0, point: 0, open: 0.36 },
    rib: { h: 0.038, flap: 0, out: 0, point: 0, open: 0.34 },
    suit: { h: 0.026, flap: 0.044, out: 0.02, point: 0.004, open: 0.95 },
  }[kind];
  const P = [];
  const K = [];
  for (const { q, w } of rim(G, neck, Math.max(20, Math.round(46 * C.q)))) {
    const a = Math.atan2(q[0], q[2] - NECK.z);
    const aa = a < 0 ? a + TAU : a;
    if (aa < spec.open || aa > TAU - spec.open) continue;
    if (gap && q[2] > 0.03 && Math.abs(q[0]) < gap(q[1])) continue;
    P.push({ q, a: Math.min(aa, TAU - aa) });
    K.push(weightOf(G, w));
  }
  if (P.length < 4) return;
  const m = P.length - 1;
  const mb = new MeshBuilder();
  const th = T.kind ? 0.004 : 0.0028;
  const gar = [T.rough, 0, 0, 0];
  const skin = (s) => K[Math.round(s * m)];
  const tip = (s) => sstep(P[0].a + 0.55, P[0].a, P[Math.round(s * m)].a);
  sheet(
    mb,
    m,
    2,
    (s, t) => {
      const { q } = P[Math.round(s * m)];
      const d = neckDir(q);
      const k = lerp(0.002, -0.006, t);
      return [q[0] + d[0] * k, q[1] - 0.008 + (spec.h + 0.008) * t, q[2] + d[2] * k];
    },
    th,
    () => color,
    gar,
    skin,
    null,
  );
  if (spec.flap)
    sheet(
      mb,
      m,
      4,
      (s, t) => {
        const { q } = P[Math.round(s * m)];
        const d = neckDir(q);
        const f = spec.flap + spec.point * tip(s);
        const o = lerp(-0.004, spec.out + 0.016 * tip(s), t) + Math.sin(Math.min(1, t * 1.6) * Math.PI) * 0.007;
        // The points swing towards the front opening.
        const fwd = 0.02 * tip(s) * t;
        return [q[0] + d[0] * o - Math.sign(q[0]) * fwd * 0.4, q[1] + spec.h + 0.004 - f * t, q[2] + d[2] * o + fwd];
      },
      th,
      () => color,
      gar,
      skin,
      null,
    );
  C.put(name, asCloth(mb.chunk(), kind === 'rib' || kind === 'polo' ? 3 : T.pat === 4 || T.pat === 7 || T.pat === 1 ? T.pat : 0));
}

/** Suit lapels: the front edges folded back over the chest. */
function lapels(C, G, R, gap, color, T) {
  for (const s of [1, -1]) {
    const P = cuts(
      R,
      [
        (x, y, z) => (z > 0.02 && x * s > 0 ? y - 1.12 : -1),
        (x, y) => {
          const w = 0.012 + 0.072 * sstep(1.12, 1.33, y);
          return gap(y) + (y < 1.36 ? w : 0.084 - (y - 1.36) * 0.5) - Math.abs(x);
        },
        // The notch.
        (x, y) => (Math.abs(x) > gap(y) + 0.04 ? Math.abs(y - 1.385 + (Math.abs(x) - gap(y)) * 0.25) - 0.004 : 1),
      ],
      true,
    );
    if (P.tri.length) C.put('jacket', pack(P, { color: scale3(color, 1.12), rough: T.rough * 0.9, fold: 0.1, pat: 0, flag: 0, lift: 0.0045, wall: 0.006, turn: 0, shade: 0.4 }));
  }
}

/** A hood lying on the back, the pouch pocket and the draw cords of a hoodie. */
function hood(C, G, cols, nY, color, T, sew) {
  const N = cols.length;
  const mb = new MeshBuilder();
  const ctl = [];
  for (let j = 0; j <= N; j++) {
    const { col, len } = cols[j % N];
    const N0 = col[0].q;
    const d = neckDir(N0);
    const b = sstep(-0.25, 1, -d[2]); // 1 at the back
    const drop = clamp((0.016 + 0.1 * b) / len, 0, 1) * nY;
    const i = Math.min(nY - 1, Math.floor(drop));
    const A = [0, 1, 2].map((k) => lerp(col[i].q[k], col[i + 1].q[k], drop - i));
    const o = (k, y) => [N0[0] + d[0] * k, N0[1] + y, N0[2] + d[2] * k];
    const bag = [A[0] + d[0] * (0.016 + 0.034 * b), A[1] + 0.004 + 0.006 * b, A[2] + d[2] * (0.016 + 0.034 * b)];
    ctl.push([[A[0], A[1] - 0.004, A[2]], bag, o(0.018 + 0.036 * b, 0.028 + 0.012 * b), o(0.004 + 0.008 * b, 0.05 + 0.012 * b), o(-0.01, 0.036), o(-0.004, -0.006)]);
  }
  const spline = (c, t) => {
    const f = t * (c.length - 1);
    const i = Math.min(c.length - 2, Math.floor(f));
    const u = f - i;
    const p0 = c[Math.max(0, i - 1)];
    const p1 = c[i];
    const p2 = c[i + 1];
    const p3 = c[Math.min(c.length - 1, i + 2)];
    return [0, 1, 2].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u));
  };
  const sk = [];
  const near = clothSkin(G);
  for (let j = 0; j <= N; j++) sk.push(near(cols[j % N].col[0].q));
  sheet(
    mb,
    N,
    Math.round(12 * C.q) + 2,
    (s, t) => {
      const j = Math.round(s * N);
      const q = spline(ctl[j], t);
      const d = neckDir(q);
      const f = 0.003 * noise(s * 26, t * 3, 41) * Math.sin(Math.PI * t);
      return [q[0] + d[0] * f, q[1] + f * 0.5, q[2] + d[2] * f];
    },
    0.005,
    (s, t) => scale3(color, 1 - 0.35 * sstep(0.72, 1, t)),
    [T.rough, 0, 0.4, 0],
    (s) => sk[Math.round(s * N)],
    null,
  );
  // Draw cords.
  for (const s of [1, -1]) {
    const path = [];
    for (let k = 0; k <= 9; k++) {
      const y = 1.418 - k * 0.0165;
      const x = s * (0.026 + 0.0012 * k);
      let z = 0;
      for (let i = 0; i < G.n; i++) if (G.part[i] !== PART.armL && Math.abs(G.p[3 * i] - x) < 0.016 && Math.abs(G.p[3 * i + 1] - y) < 0.014) z = Math.max(z, G.p[3 * i + 2]);
      if (z > 0) path.push([x, y, z + 0.004]);
    }
    if (path.length < 3) continue;
    for (let it = 0; it < 3; it++) for (let i = 1; i < path.length - 1; i++) path[i][2] = Math.max(path[i][2], (path[i - 1][2] + path[i + 1][2]) / 2);
    loft(mb, path, false, circle(0.0027, 5), [0.72, 0.71, 0.68], [0.9, 0, 0, 0], (i) => near(path[i]));
  }
  C.put('top', asCloth(mb.chunk(), 3, 0.4));
  sew(
    [(x, y, z) => (z > 0.03 ? 0.128 - Math.abs(x) - Math.max(0, y - 1.0) * 0.55 : -1), (x, y) => 1.095 - y, (x, y) => y - (T.hem + 0.058)],
    { lift: 0.0045, wall: 0.006 },
  );
}

/** A tie down the front of the shirt G. */
export function cutTie(C, G, name) {
  const pts = [];
  for (let y = 1.418; y >= 1.08; y -= 0.0135) {
    let z = -1;
    for (let i = 0; i < G.n; i++) if (Math.abs(G.p[3 * i + 1] - y) < 0.012 && Math.abs(G.p[3 * i]) < 0.035) z = Math.max(z, G.p[3 * i + 2]);
    if (z > 0) pts.push([0, y, z]);
  }
  if (pts.length < 4) return;
  for (let it = 0; it < 4; it++) for (let i = 1; i < pts.length - 1; i++) pts[i][2] = Math.max(pts[i][2], (pts[i - 1][2] + pts[i + 1][2]) / 2);
  const near = clothSkin(G);
  const sk = pts.map(near);
  const n = pts.length - 1;
  const mb = new MeshBuilder();
  const col = rgb('#3a1520');
  const g = [0.42, 0, 0, 0];
  sheet(
    mb,
    4,
    n,
    (s, t) => {
      const q = pts[Math.round(t * n)];
      const w = t < 0.08 ? lerp(0.018, 0.012, t / 0.08) : lerp(0.012, 0.037, (t - 0.08) / 0.92);
      const k = Math.abs(s * 2 - 1);
      return [(s * 2 - 1) * w, q[1] - (t === 1 ? (1 - k) * 0.026 : 0), q[2] + 0.008 + 0.004 * (1 - k)];
    },
    0.003,
    () => col,
    g,
    (s, t) => sk[Math.round(t * n)],
    [0, 0, 1],
  );
  sheet(
    mb,
    4,
    4,
    (s, t) => [(s * 2 - 1) * lerp(0.021, 0.0135, t), pts[0][1] + 0.006 - t * 0.026, pts[0][2] + 0.014 - 0.005 * Math.abs(s * 2 - 1)],
    0.009,
    () => col,
    g,
    () => sk[0],
    [0, 0, 1],
  );
  C.put(name, asCloth(mb.chunk()));
}
