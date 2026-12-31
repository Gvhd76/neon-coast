import * as THREE from 'three';
import { seatExtent, seatPose } from '../entities/SeatPose.js';

// The inside of a car: a room with floor, walls and bulkheads (built into the body, always there),
// and its furniture: upholstered seats, dashboard, instruments, console with gear lever and
// handbrake, pedals, door cards, belts, mirror (a mesh of its own, drawn from close by).
//
// Everything hangs on the driver: seat, pedals and wheel are where the seated body has its back,
// thighs, feet and hands (measured on the skinned hero, see SeatPose.js).
// (Car frame: +z forward, +y up, +x to the left; the driver sits at +x.)

/** Surface classes of the car shader for the inside: no paint, dust or rain on these. */
export const SURF = { cloth: 6, soft: 7, glow: 8, metal: 9 };

const T = (seat, insert, dash, lower, card, carpet, more = {}) => ({ seat, insert, dash, lower, card, carpet, face: '#1b1c1f', accent: '#c9ccd1', ribs: 0.005, bolster: 0.022, style: 'plain', dial: '#101214', lamp: '#d8f0ff', ...more });

/** Upholstery and dashboard of each model. */
export const TRIMS = {
  kohan: T('#7d4f2d', '#9a6a40', '#2d2420', '#5b432f', '#8a6746', '#43362c', { style: 'classic', face: '#7a4a26', ribs: 0.009, bolster: 0.01, lamp: '#ffe2ad' }),
  arya: T('#4c535d', '#77808c', '#2b2e34', '#454a52', '#5a616b', '#33363b', { ribs: 0.004 }),
  pars: T('#6b665d', '#8f897d', '#2c2d30', '#5f5b53', '#736e64', '#3f3c37', { face: '#5b4028' }),
  rakhsh: T('#8d7f6b', '#b3a58e', '#38342f', '#8b7d69', '#9c8e78', '#57503f', { face: '#6b4a2c' }),
  dena: T('#9a8b74', '#c3b59c', '#26272a', '#8d7f6b', '#a89a83', '#57503f', { face: '#5a3a22' }),
  vanet: T('#3f4247', '#5d6167', '#2c2e31', '#44474c', '#54585e', '#2e3033', { style: 'work', ribs: 0.008, bolster: 0.008 }),
  sable: T('#54585f', '#7f848c', '#26282c', '#3d4046', '#50545b', '#2c2e32'),
  vortex: T('#26272b', '#a3262c', '#1e1f22', '#2b2c30', '#3a3b40', '#232427', { style: 'sport', bolster: 0.045, ribs: 0.007, accent: '#d23a3f', lamp: '#ffd9d0' }),
  brawler: T('#2b2724', '#8f5a2f', '#211e1c', '#37302b', '#4b3d32', '#2a2623', { style: 'sport', bolster: 0.035, ribs: 0.008, face: '#5a3a22', lamp: '#ffe2ad' }),
  tidal: T('#6d6455', '#948974', '#2f2d2a', '#6a6152', '#7b7263', '#454036'),
  pico: T('#4e6474', '#86a3b5', '#2c3339', '#50616e', '#6b7f8d', '#363d43', { ribs: 0.003 }),
  nasim: T('#565a60', '#838991', '#2a2c30', '#4b4f55', '#5f646b', '#33353a', { ribs: 0.004, style: 'work' }),
  c206: T('#4b4e54', '#6d7f97', '#26282c', '#3f4248', '#4f535a', '#2d2f33', { ribs: 0.004 }),
  c207: T('#33353a', '#5b6068', '#1f2125', '#33363b', '#43464c', '#27292d', { ribs: 0.004, bolster: 0.03, accent: '#d6d9dd' }),
  c131: T('#5a5d62', '#8c8f95', '#2c2e32', '#505358', '#63676d', '#35373b', { ribs: 0.005, style: 'work' }),
  hauler: T('#51483d', '#7a6c5a', '#2b2926', '#4d463c', '#5e564a', '#35312b', { style: 'work', ribs: 0.007 }),
  cab: T('#5a4632', '#8a6d4c', '#2b2723', '#54442f', '#6d583f', '#3a3128', { face: '#7a4a26' }),
  taxi: T('#6e3b34', '#b98a4e', '#2c2b2a', '#4f4b45', '#6a645b', '#3a3732', { style: 'classic', face: '#26282b', ribs: 0.006, bolster: 0.01, beads: true }),
  interceptor: T('#24262b', '#3b4049', '#1f2125', '#2f3238', '#3c4048', '#25272b', { radio: true }),
  parcel: T('#45484e', '#686d75', '#2b2d31', '#44474d', '#54585f', '#2f3135', { style: 'work', ribs: 0.007 }),
};

const C = new Map();
const col = (h) => C.get(h) || (C.set(h, new THREE.Color(h)), C.get(h));
const tone = (h, k) => {
  const key = h + k;
  return C.get(key) || (C.set(key, new THREE.Color(h).multiplyScalar(k)), C.get(key));
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------------------------
// Cutting holes into the finished bodywork.

/** Splits a convex polygon by the plane q (inside: q.p + d > 0). Points carry their normals. */
function split(poly, [a, b, c, d]) {
  const s = poly.map((v) => a * v[0] + b * v[1] + c * v[2] + d);
  if (s.every((x) => x <= 1e-7)) return [poly, null];
  if (s.every((x) => x >= -1e-7)) return [null, poly];
  const out = [];
  const inn = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    (s[i] > 0 ? inn : out).push(poly[i]);
    if (s[i] > 0 !== s[j] > 0) {
      const t = s[i] / (s[i] - s[j]);
      const m = poly[i].map((x, k) => x + (poly[j][k] - x) * t);
      inn.push(m);
      out.push(m);
    }
  }
  return [out, inn];
}

/**
 * Removes from `geo` whatever lies inside a region. planesOf(triangle) gives the half-spaces whose
 * common part goes (or null: leave this triangle alone). into: gets what was removed.
 */
export function cutOut(geo, planesOf, into = null) {
  const P = geo.pos;
  const N = geo.nrm;
  const K = geo.col;
  const F = geo.srf;
  geo.pos = [];
  geo.nrm = [];
  geo.col = [];
  geo.srf = [];
  for (let v = 0; v < P.length; v += 9) {
    const tri = [0, 3, 6].map((o) => [P[v + o], P[v + o + 1], P[v + o + 2], N[v + o], N[v + o + 1], N[v + o + 2]]);
    const planes = planesOf(tri, v);
    const keep = [];
    let gone = null;
    if (!planes) keep.push(tri);
    else {
      let rest = tri;
      for (const q of planes) {
        const [out, inn] = split(rest, q);
        if (out && out.length > 2) keep.push(out);
        rest = inn;
        if (!rest || rest.length < 3) break;
      }
      gone = into && rest?.length > 2 ? rest : null;
    }
    for (const poly of gone ? [...keep, gone] : keep) {
      const to = poly === gone ? into : geo;
      for (let i = 1; i < poly.length - 1; i++) {
        for (const p of [poly[0], poly[i], poly[i + 1]]) {
          to.pos.push(p[0], p[1], p[2]);
          to.nrm.push(p[3], p[4], p[5]);
          to.col.push(K[v], K[v + 1], K[v + 2]);
          to.srf.push(F[v / 3]);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Smooth surfaces.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * A surface through a grid of points, with smooth normals. look: the way it faces (a direction),
 * or null for a closed body (outwards). paint(i, k) -> [colour, surface class]. wrap: the rows are
 * rings. flat: one normal per square. both: seen from behind as well.
 */
function sheet(out, grid, paint, { look = null, wrap = false, flat = false, both = false } = {}) {
  const S = grid.length;
  const K = grid[0].length;
  const kn = wrap ? K : K - 1;
  let mid = [0, 0, 0];
  if (!look) {
    for (const r of grid) for (const p of r) mid = [mid[0] + p[0], mid[1] + p[1], mid[2] + p[2]];
    mid = mid.map((x) => x / (S * K));
  }
  const acc = grid.map((r) => r.map(() => [0, 0, 0]));
  const face = [];
  let side = 0;
  for (let i = 0; i < S - 1; i++) {
    for (let k = 0; k < kn; k++) {
      const k1 = (k + 1) % K;
      const a = grid[i][k];
      const b = grid[i][k1];
      const c = grid[i + 1][k1];
      const d = grid[i + 1][k];
      const n = cross(sub(c, a), sub(d, b));
      face.push(n);
      const w = look || sub([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], mid);
      side += n[0] * w[0] + n[1] * w[1] + n[2] * w[2];
      for (const [q, r] of [[i, k], [i, k1], [i + 1, k1], [i + 1, k]]) for (let m = 0; m < 3; m++) acc[q][r][m] += n[m];
    }
  }
  const s = side < 0 ? -1 : 1;
  const nrm = acc.map((r) => r.map((v) => unit([v[0] * s, v[1] * s, v[2] * s])));
  const was = out.cls;
  for (let i = 0, f = 0; i < S - 1; i++) {
    for (let k = 0; k < kn; k++, f++) {
      const p = paint(i, k);
      if (!p) continue;
      out.cls = p[1];
      const k1 = (k + 1) % K;
      const at = [[i, k], [i, k1], [i + 1, k1], [i + 1, k]];
      const fn = flat ? unit([face[f][0] * s, face[f][1] * s, face[f][2] * s]) : null;
      const q = s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (let t = 0; t < 6; t += 3) {
        const [A, B, D] = [at[q[t]], at[q[t + 1]], at[q[t + 2]]];
        const [a, b, d] = [grid[A[0]][A[1]], grid[B[0]][B[1]], grid[D[0]][D[1]]];
        if (Math.hypot(...cross(sub(b, a), sub(d, a))) < 1e-9) continue;
        const [na, nb, nd] = fn ? [fn, fn, fn] : [nrm[A[0]][A[1]], nrm[B[0]][B[1]], nrm[D[0]][D[1]]];
        out.tri(a, b, d, p[0], na, nb, nd);
        if (both) out.tri(a, d, b, p[0], na.map((x) => -x), nd.map((x) => -x), nb.map((x) => -x));
      }
    }
  }
  out.cls = was;
}

const FRONT = [-1, -0.9, -0.68, -0.55, -0.5, 0, 0.5, 0.55, 0.68, 0.9, 1];
const BACK = [0.8, 0, -0.8];

/**
 * An upholstered cushion: w wide (x), l long (y from 0), t thick, its face to +z, placed by the
 * matrix M. ribs: depth of the stitched channels across the middle; bolster: how far the sides
 * stand proud; waist(v): width along its length.
 */
function pad(out, M, w, l, t, seat, insert, { ribs = 0, bolster = 0, n = 9, waist = null, cls = SURF.cloth } = {}) {
  const v3 = new THREE.Vector3();
  const grid = [];
  for (let i = 0; i <= n; i++) {
    const v = 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
    const e = Math.pow(1 - Math.pow(Math.abs(2 * v - 1), 5), 0.45); // rounded ends
    const hw = (w / 2) * (0.86 + 0.14 * e) * (waist ? waist(v) : 1);
    const ht = (t / 2) * e;
    const row = [];
    for (const u of FRONT) {
      const a = Math.abs(u);
      const round = Math.pow(1 - Math.pow(a, 7), 0.5);
      let z = ht * (0.25 + 0.75 * round) + bolster * e * Math.exp(-(((a - 0.76) / 0.15) ** 2));
      if (a < 0.52) z -= i % 2 ? 0 : ribs * e;
      else if (a < 0.6) z -= 0.006 * e; // the seam between the panels
      row.push(v3.set(u * hw, v * l, z).applyMatrix4(M).toArray());
    }
    for (const u of BACK) row.push(v3.set(u * hw, v * l, -ht).applyMatrix4(M).toArray());
    grid.push(row);
  }
  sheet(out, grid, (i, k) => [k >= 3 && k < 7 ? insert : seat, cls], { wrap: true });
}

/** Matrix of a frame: origin o, its y axis up along `along`, its z axis facing `face`. */
function frame(o, along, face) {
  const y = new THREE.Vector3(...along).normalize();
  const z = new THREE.Vector3(...face);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(...o);
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const TUBE = new Map();
const tube = (n, top = 1) => {
  const key = n + '|' + top;
  if (!TUBE.has(key)) TUBE.set(key, new THREE.CylinderGeometry(top, 1, 1, n, 1));
  return TUBE.get(key);
};
const BALL = new THREE.SphereGeometry(1, 10, 7);
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();

/** Small parts, placed in the frame M (or the car's own). */
function parts(out) {
  const at = (M, c, s, e) => {
    _q.setFromEuler(new THREE.Euler(...(e || [0, 0, 0])));
    _m.compose(_p.set(...c), _q, _s.set(...s));
    return M ? new THREE.Matrix4().multiplyMatrices(M, _m) : _m.clone();
  };
  const put = (g, m, color, cls) => {
    const was = out.cls;
    out.cls = cls;
    out.add(g, m, color);
    out.cls = was;
  };
  return {
    box: (c, s, color, cls = SURF.soft, e = null, M = null) => put(BOX, at(M, c, s, e), color, cls),
    ball: (c, s, color, cls = SURF.soft, M = null) => put(BALL, at(M, c, s), color, cls),
    /** A rod (or cone: top = share of the radius at b) from a to b. */
    rod: (a, b, r, color, cls = SURF.soft, n = 8, top = 1) => {
      const A = new THREE.Vector3(...a);
      const d = new THREE.Vector3(...b).sub(A);
      const len = d.length();
      _q.setFromUnitVectors(_p.set(0, 1, 0), d.normalize());
      put(tube(n, top), new THREE.Matrix4().compose(A.addScaledVector(d, len / 2), _q, new THREE.Vector3(r, len, r)), color, cls);
    },
    /** A flat disc facing the frame's +z. */
    disc: (c, r, h, color, cls, M, n = 20) => put(tube(n), at(M, c, [r, h, r], [Math.PI / 2, 0, 0]), color, cls),
  };
}

// ---------------------------------------------------------------------------------------------

/** Where things are in the cabin of this car. */
export function planCabin(model, D, S, cab, seatPos, low, wheelAt, pan, roofAt) {
  const [sx, sy, sz] = seatPos;
  const belt = (z) => S.topLine(z);
  const [dz0, dz1, dy0] = D.door;
  const E = seatExtent(low);
  const Ra = S.Ra;
  const wall = (z) => cab.wbIn(clamp(z, cab.zRB + 0.02, cab.zFB - 0.02)) - 0.034;
  const foot = Math.min(D.track - D.wheelW / 2 - 0.06, D.W / 2 - 0.15); // between the wheels
  // Full width between the wheel arches; the footwell goes on between the front wheels.
  // (D.bulk: a van's cab ends at a partition.)
  const zA = D.bulk ?? Math.max(D.axles[1] + Ra + 0.03, cab.zRB + 0.05);
  const zB = Math.max(D.axles[0] - Ra - 0.02, Math.min(dz1 + 0.02, D.axles[0] - Ra + 0.02));
  const zF = Math.max(zB + 0.02, pan ? pan.z1 : zB + 0.02);
  const under = pan ? pan.y0 : D.sill;
  const floor = clamp(sy + E.low - 0.018, under + 0.014, D.sill + 0.06);
  const ledge = Math.max(D.sill + 0.045, floor + 0.01);
  // The seat, along the driver's back and thighs.
  const slope = 0.12 + 0.25 * low;
  const backZ = (y) => sz - 0.1 - (y - 0.5) * slope; // y above the seat's origin
  const w = Math.min(0.5, 2 * sx - 0.13, 2 * (wall(sz) - sx) - 0.02);
  // Wheel, instruments and dashboard.
  const [, wy, wz] = wheelAt;
  const lip = wz + 0.1;
  const zH1 = Math.min(lip + 0.27, cab.zFB - 0.06);
  let top = Math.max(wy + 0.045, belt(zH1) + 0.03, belt(lip + 0.1) + 0.012);
  top = Math.min(top, roofAt(0, Math.min(lip + 0.1, cab.zFR)) - 0.22);
  const knee = sy + 0.68 + 0.09 * low;
  const dashLow = Math.min(top - 0.17, Math.max(knee, top - 0.3));
  // The back seat where there is room for one.
  const seatRear = backZ(0.5) - 0.16;
  const legroom = seatRear - zA;
  const rear = D.bulk !== undefined ? null : legroom > 0.44 ? 'bench' : legroom > 0.14 ? 'shelf' : null;
  const benchTop = rear === 'bench' ? Math.max(belt(zA) + 0.02, Math.min(sy + 0.98, roofAt(sx, zA - 0.05) - 0.2)) : 0;
  const zH0 = rear === 'bench' ? Math.max(cab.zRB + 0.05, zA + 0.02 - (belt(zA) - sy - 0.4) * 0.22) : Math.max(cab.zRB + 0.03, zA + 0.005);
  return { model, trim: TRIMS[model] || TRIMS.arya, D, S, sx, sy, sz, low, belt, wall, foot, zA, zB, zF, under, floor, ledge, slope, backZ, w, wy, wz, lip, zH0, zH1, top, dashLow, rear, seatRear, benchTop, roofAt, dz0, dz1: Math.min(dz1, zB), dy0, cab, E };
}

/** The hole in the bodywork under the windows, and those of the two front doors. */
export function openBody(body, L, doorTop) {
  const { S, zH0, zH1, wall, belt, dz0, dz1, dy0 } = L;
  const wide = S.halfW + 0.03;
  const m = 0.004;
  cutOut(body, (t) => {
    const za = Math.min(t[0][2], t[1][2], t[2][2]);
    const zb = Math.max(t[0][2], t[1][2], t[2][2]);
    const y = (t[0][1] + t[1][1] + t[2][1]) / 3;
    const n = [0, 1, 2].map((k) => t[0][3 + k] + t[1][3 + k] + t[2][3 + k]);
    const z = (za + zb) / 2;
    if (n[1] > 1.6 && n[1] > Math.abs(n[0]) && zb > zH0 && za < zH1 && Math.abs(y - belt(z)) < 0.09) {
      const a = Math.max(za, zH0);
      const b = Math.max(a + 1e-4, Math.min(zb, zH1));
      const x0 = wall(a) + 0.004;
      const k = (wall(b) + 0.004 - x0) / (b - a);
      return [[0, 0, 1, -zH0], [0, 0, -1, zH1], [-1, 0, k, x0 - k * a], [1, 0, k, x0 - k * a]];
    }
    const s = Math.sign(n[0]);
    if (n[0] * s > 0.9 && zb > dz0 && za < dz1 && Math.min(t[0][0] * s, t[1][0] * s, t[2][0] * s) > 0.4 * S.halfW && Math.max(t[0][0] * s, t[1][0] * s, t[2][0] * s) < wide * 1.04) {
      const a = Math.max(za, dz0);
      const b = Math.max(a + 1e-4, Math.min(zb, dz1));
      const y0 = doorTop(a) - m;
      const k = (doorTop(b) - m - y0) / (b - a);
      return [[0, 0, 1, -dz0 - m], [0, 0, -1, dz1 - m], [0, 1, 0, -dy0 - m], [0, -1, k, y0 - k * a]];
    }
    return null;
  });
}

/** Where the strip under a front window ends at the back (the foot of the pillar stays). */
const POST = 0.1;

/**
 * The window over a front door, on the side s (1 the driver's, -1 the passenger's). Its glass goes
 * (to `pane`, if given: it swings with the door; the driver's is down), and so does the strip of
 * bodywork below it (to `sill`), so that nothing bars the way when the door opens.
 */
export function openWindow(body, L, doorTop, isGlass, s, sill, pane) {
  const { S, wall, belt, dz0, dz1 } = L;
  const a = dz0 + POST;
  const mean = (t, k) => (t[0][k] + t[1][k] + t[2][k]) / 3;
  const near = (t) => mean(t, 0) * s > 0.5 * S.halfW && Math.max(t[0][2], t[1][2], t[2][2]) > a;
  cutOut(body, (t, v) => (near(t) && isGlass(v) && mean(t, 3) * s > 0.6 ? [[0, 0, 1, -a + 0.006]] : null), pane);
  const cuts = range(a, dz1, 0.16);
  for (let i = 1; i < cuts.length; i++) {
    const [z0, z1] = [cuts[i - 1], cuts[i]];
    const line = (f) => {
      const k = (f(z1) - f(z0)) / (z1 - z0);
      return [k, f(z0) - k * z0];
    };
    const [kl, cl] = line((z) => doorTop(z) - 0.012);
    const [kh, ch] = line((z) => belt(z) + 0.036);
    const [kw, cw] = line((z) => wall(z) - 0.004);
    cutOut(body, (t) => (near(t) && Math.min(t[0][2], t[1][2], t[2][2]) < z1 && Math.max(t[0][2], t[1][2], t[2][2]) > z0 ? [[0, 0, 1, -z0], [0, 0, -1, z1], [0, 1, -kl, -cl], [0, -1, kh, ch], [s, 0, -kw, -cw]] : null), sill);
  }
}

const range = (a, b, step) => {
  const n = Math.max(1, Math.ceil((b - a) / step));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};

/** The room itself: floor, sills, walls, bulkheads, jambs of the front doors. Plain, always there. */
export function buildRoom(out, L, doorTop, outerX, sill) {
  const { trim: K, belt, wall, foot, zA, zB, zF, floor, ledge, under, zH0, zH1, dz0, dz1, dy0, sx, sy, sz } = L;
  const P = parts(out);
  const carpet = [col(K.carpet), SURF.cloth];
  const card = [col(K.card), SURF.cloth];
  const lower = [col(K.lower), SURF.soft];
  const dark = [col('#17181a'), SURF.soft];
  const seal = [col('#202226'), SURF.soft];
  const shade = out.shade;
  const lit = belt(sz) + 0.05;
  out.shade = (p) => 0.4 + 0.6 * smooth(floor - 0.1, lit, p[1]);
  const plane = (a, b, c, d, q, look, opt = {}) => sheet(out, [[a, b], [d, c]], () => q, { look, flat: true, ...opt });
  const hw = Math.min(foot, wall(sz) - 0.03);
  const up = [0, 1, 0];
  // Floor, the steps up to the sills, and the sills.
  plane([-hw, floor, zA], [hw, floor, zA], [hw, floor, zF], [-hw, floor, zF], carpet, up);
  for (const s of [1, -1]) {
    plane([s * hw, floor, zA], [s * hw, ledge, zA], [s * hw, ledge, zB], [s * hw, floor, zB], carpet, [-s, 0, 0]);
    // (Between the front wheels the footwell is seen from outside too.)
    plane([s * hw, under, zB], [s * hw, belt(zB) - 0.08, zB], [s * hw, belt(zF) - 0.1, zF], [s * hw, under, zF], dark, [-s, 0, 0], { both: true });
    sheet(out, range(zA, zB, 0.4).map((z) => [[s * hw, ledge, z], [s * wall(z), ledge, z]]), () => lower, { look: up, flat: true });
    plane([s * hw, ledge, zB], [s * wall(zB), ledge, zB], [s * wall(zB), belt(zB), zB], [s * hw, belt(zB), zB], dark, [0, 0, -1]);
    // Outer sides of the floor below the sill, seen from the street.
    // (As far out as the seat, which would show under the sill.)
    const o = Math.max(hw, Math.min(sx + L.w / 2 + 0.012, L.S.halfW - 0.09));
    plane([s * o, under, zA], [s * o, ledge, zA], [s * o, ledge, zB], [s * o, under, zB], dark, [s, 0, 0]);
  }
  // Firewall and the roof of the footwell; the wall behind the back seat.
  plane([-hw, under, zF], [hw, under, zF], [hw, belt(zF) - 0.08, zF - 0.06], [-hw, belt(zF) - 0.08, zF - 0.06], dark, [0, 0, -1], { both: true });
  const lid = Math.min(belt(zF), belt(zH1)) - 0.03;
  const edge = L.capY ? L.capY(wall(zH1), zH1, belt(zH1)) : belt(zH1);
  sheet(out, [[[-wall(zH1), edge, zH1], [wall(zH1), edge, zH1]], [[-wall(zB), lid, Math.max(zB, zH1)], [wall(zB), lid, Math.max(zB, zH1)]], [[-hw, lid - 0.02, zF], [hw, lid - 0.02, zF]]], () => dark, { look: [0, -1, -0.3], flat: true });
  plane([-hw, floor, zA], [hw, floor, zA], [hw, ledge, zA], [-hw, ledge, zA], carpet, [0, 0, 1]);
  const mid = Math.min(belt(zA) - 0.06, L.D.wheelR * 2 + 0.05);
  plane([-wall(zA), ledge, zA], [wall(zA), ledge, zA], [wall(zA), mid, zA], [-wall(zA), mid, zA], carpet, [0, 0, 1]);
  plane([-wall(zA), mid, zA], [wall(zA), mid, zA], [wall(zH0), belt(zH0) + 0.004, zH0], [-wall(zH0), belt(zH0) + 0.004, zH0], carpet, [0, 0.4, 1]);
  if (L.D.bulk !== undefined) {
    const r = L.roofAt(0, zH0) + 0.04;
    const k = 1 - L.D.cabinTaper;
    const [w0, w1, y1] = [wall(zH0), wall(zH0) * k - 0.02, r - 0.17]; // (narrower on top: the roof's shoulders are round)
    plane([-w0, belt(zH0), zH0], [w0, belt(zH0), zH0], [w1, y1, zH0], [-w1, y1, zH0], carpet, [0, 0, 1]);
    plane([-w1, y1, zH0], [w1, y1, zH0], [w1 * 0.7, r - 0.08, zH0], [-w1 * 0.7, r - 0.08, zH0], carpet, [0, 0, 1]);
  }
  // Side walls, round the front doors.
  const rows = [0, 0.45, 0.8, 1];
  const side = (s, z0, z1, y0, y1, to = out) => {
    if (z1 - z0 < 0.004) return;
    sheet(to, range(z0, z1, 0.22).map((z) => rows.map((t) => [s * wall(z), y0(z) + ((L.capY ? L.capY(wall(z), z, y1(z)) : y1(z)) - y0(z)) * t, z])), () => card, { look: [-s, 0, 0] });
  };
  const low = () => ledge;
  const high = (z) => belt(z) + 0.022;
  for (const s of [1, -1]) {
    side(s, Math.max(zA, zH0), dz0, low, high);
    side(s, dz1, zB, low, high);
    side(s, dz0, dz1, low, () => Math.max(ledge, dy0));
    side(s, dz0, dz0 + POST, doorTop, high);
  }
  side(1, dz0 + POST, dz1, doorTop, high, sill); // (a part of the door)
  // (Over the wheel arches, from the seat back to the window sill.)
  if (zH0 < zA) for (const s of [1, -1]) plane([s * wall(zA), mid, zA], [s * wall(zA), high(zA), zA], [s * wall(zH0), high(zH0), zH0], [s * wall(zH0), belt(zH0), zH0], card, [-s, 0, 0]);
  // Jambs: from the outer skin in to the room.
  const X = (z, y) => (outerX(z, y) ?? L.S.halfW) - 0.003;
  const bottom = Math.max(ledge, dy0);
  for (const s of [1, -1]) {
    sheet(out, range(dz0, dz1, 0.2).map((z) => [[s * X(z, dy0), dy0, z], [s * wall(z), bottom, z]]), () => lower, { look: up, flat: true });
    sheet(out, range(dz0, dz0 + POST, 0.2).map((z) => [[s * X(z, doorTop(z)), doorTop(z), z], [s * wall(z), doorTop(z), z]]), () => seal, { look: [0, -1, 0], flat: true });
    for (const [z, d] of [[dz0, 1], [dz1, -1]]) {
      sheet(out, range(dy0, doorTop(z), 0.12).map((y) => [[s * X(z, y), y, z], [s * wall(z), Math.max(bottom, y), z]]), () => seal, { look: [0, 0, d], flat: true });
    }
  }
  // Plain seats and dashboard inside the real ones: all there is to see from further away.
  const seat = col(K.seat);
  for (const s of [1, -1]) {
    const h = Math.min(0.55, L.roofAt(sx, L.backZ(1)) - 0.24 - sy - 0.42);
    P.box([s * sx, (floor + sy + 0.36) / 2, sz + 0.1], [L.w * 0.9, sy + 0.36 - floor, 0.4], seat, SURF.cloth);
    if (h > 0.1) P.box([s * sx, sy + 0.44 + h / 2, L.backZ(0.44 + h / 2) - 0.07], [L.w * 0.84, h, 0.07], seat, SURF.cloth, [-Math.atan(L.slope), 0, 0]);
  }
  const zd = (L.lip + 0.09 + zH1 + 0.05) / 2;
  P.box([0, (L.top + L.dashLow) / 2 - 0.03, zd], [wall(zd) * 2 - 0.02, L.top - L.dashLow - 0.05, Math.max(0.04, zH1 + 0.05 - L.lip - 0.09)], col(K.dash));
  out.shade = shade;
}

/** Everything worth a closer look. Returns what the driver's own car needs to bring it to life. */
export function buildFurniture(out, L) {
  const { trim: K, sx, sy, sz, wall, floor, ledge, belt, lip, top, dashLow, zH1, zA, zF, w, backZ, slope, low, roofAt, foot } = L;
  const P = parts(out);
  const lit = belt(sz) + 0.12;
  out.shade = (p) => 0.42 + 0.58 * smooth(floor - 0.05, lit, p[1]);
  const seat = col(K.seat);
  const insert = col(K.insert);
  const dash = col(K.dash);
  const lower = col(K.lower);
  const black = col('#1c1d20');
  const face = col(K.face);
  const chrome = col('#a9aeb5');
  const accent = col(K.accent);
  const glow = col(K.lamp);
  const cloth = K.style === 'sport' ? SURF.soft : SURF.cloth; // (leather)

  // --- Front seats.
  const hinge = 0.41;
  const long = 0.47;
  const lift = Math.atan((0.02 + 0.045 * low) / 0.45);
  const tc = clamp(sy + hinge - floor - 0.03, 0.07, 0.15);
  const back = (y) => [sy + y, backZ(y) - 0.012];
  const tb = 0.13;
  const dir = unit([0, 1, -slope]);
  let len = 0.62;
  while (len > 0.3 && sy + 0.38 + len * dir[1] > roofAt(sx, backZ(0.38 + len)) - 0.17) len -= 0.02;
  const waist = (v) => 1 - 0.2 * smooth(0.7, 1, v) - 0.05 * smooth(0.35, 0, v);
  for (const s of [1, -1]) {
    const x = s * sx;
    pad(out, frame([x, sy + hinge - tc / 2 - 0.004, sz - 0.15], [0, Math.sin(lift), Math.cos(lift)], [0, 1, 0]), w, long, tc, seat, insert, { ribs: K.ribs, bolster: K.bolster, n: 9, cls: cloth });
    const [by, bz] = back(0.38);
    pad(out, frame([x, by, bz - tb / 2], dir, [0, 0, 1]), w * 0.98, len, tb, seat, insert, { ribs: K.ribs, bolster: K.bolster * 1.4, n: 11, waist, cls: cloth });
    // Head restraint on its posts.
    const e = [x, by + dir[1] * len, bz - tb / 2 + dir[2] * len];
    const room = roofAt(x, e[2]) - 0.03 - e[1];
    if (room > 0.12) {
      const h = Math.min(0.17, room - 0.05);
      const up = Math.min(0.055, room - h);
      for (const o of [1, -1]) P.rod([x + o * 0.055, e[1] - 0.03, e[2]], [x + o * 0.055, e[1] + dir[1] * (up + h * 0.4), e[2] + dir[2] * (up + h * 0.4)], 0.006, chrome, SURF.metal, 6);
      pad(out, frame([x, e[1] + dir[1] * up, e[2] + dir[2] * up + 0.012], [0, 1, -slope * 0.4], [0, 0, 1]), 0.26, h, 0.085, seat, insert, { n: 5, cls: cloth });
    }
    // Frame, rails and the recliner knob.
    P.box([x, (floor + sy + hinge - tc) / 2, sz + 0.08], [w * 0.8, Math.max(0.02, sy + hinge - tc - floor), 0.4], black);
    for (const o of [1, -1]) P.box([x + o * w * 0.36, floor + 0.012, sz + 0.09], [0.035, 0.024, 0.56], chrome, SURF.metal);
    P.box([x + s * (w / 2 + 0.004), sy + hinge - 0.045, sz - 0.02], [0.022, 0.07, 0.36], black);
    P.disc([0, 0, 0], 0.03, 0.02, black, SURF.soft, new THREE.Matrix4().makeRotationY((s * Math.PI) / 2).setPosition(x + s * (w / 2 + 0.018), sy + hinge - 0.03, sz - 0.12), 12);
    // Belt: from the pillar down to the seat, the buckle by the console.
    const bz0 = L.D.door[0] + 0.05;
    const by1 = Math.min(belt(bz0) + 0.36, roofAt(s * (wall(bz0) - 0.1), bz0) - 0.05);
    const wx0 = wall(bz0) - 0.03 - (by1 - belt(bz0)) * 0.12 * (1 + (L.D.cabinTaper || 0.1) * 3);
    const wx = L.side ? Math.min(wx0, L.side(bz0, by1) - 0.075) : wx0; // (inside the pillar of a modelled body)
    P.box([s * wx, by1, bz0], [0.02, 0.05, 0.04], black);
    const lo = [s * (wall(bz0) - 0.035), ledge + 0.12, bz0 - 0.02];
    const mid = [s * (wx - 0.012), by1, bz0];
    const v = sub(lo, mid);
    const bl = Math.hypot(...v);
    P.box([0, bl / 2, 0], [0.046, bl, 0.004], col('#3b3d42'), SURF.cloth, null, frame(mid, v, [-s, 0, 0]));
    P.box([x - s * (w / 2 + 0.012), sy + hinge + 0.03, sz - 0.1], [0.02, 0.09, 0.035], black, SURF.soft, [-0.2, 0, 0]);
    P.box([x - s * (w / 2 + 0.012), sy + hinge + 0.077, sz - 0.109], [0.022, 0.012, 0.028], col('#c2262b'), SURF.soft, [-0.2, 0, 0]);
  }

  // --- Behind them.
  const W = Math.min(wall(zA) - 0.012, L.arch ?? 9); // (between the wheel housings where they reach into the cabin)
  if (L.rear === 'bench') {
    const z0 = zA + 0.05;
    const cl = Math.min(0.5, L.seatRear - z0 - 0.1);
    const cy = sy + 0.38;
    const bh = L.benchTop - cy;
    const bd = unit([0, 1, -0.24]);
    for (const s of [1, -1]) {
      const x = (s * W) / 2;
      pad(out, frame([x, cy - 0.07, z0], [0, 0.07, 1], [0, 1, 0]), W, cl, 0.16, seat, insert, { ribs: K.ribs, bolster: K.bolster * 0.4, n: 7, cls: cloth });
      pad(out, frame([x, cy - 0.02, z0 + 0.02], bd, [0, 0, 1]), W, bh / bd[1], 0.13, seat, insert, { ribs: K.ribs, bolster: K.bolster * 0.5, n: 9, cls: cloth });
      const hz = z0 + 0.02 + bd[2] * (bh / bd[1]);
      if (roofAt(s * sx, hz) - L.benchTop > 0.16) pad(out, frame([s * sx, L.benchTop + 0.005, hz], [0, 1, -0.1], [0, 0, 1]), 0.24, Math.min(0.13, roofAt(s * sx, hz) - L.benchTop - 0.04), 0.075, seat, insert, { n: 5, cls: cloth });
    }
    P.box([0, (floor + cy - 0.13) / 2, z0 + cl / 2 - 0.03], [2 * Math.min(W, foot), Math.max(0.02, cy - 0.13 - floor), cl - 0.08], col(K.carpet), SURF.cloth);
  } else if (L.rear === 'shelf') {
    const y = Math.min(belt(zA) - 0.1, sy + 0.5);
    P.box([0, (ledge + y) / 2, (zA + L.seatRear) / 2], [2 * W, y - ledge, L.seatRear - zA], col(K.carpet), SURF.cloth);
  }

  // --- Dashboard: one moulding across the car, with a hood over the instruments.
  const cy = top - 0.03; // middle of the instruments
  const hood = (x) => smooth(0.235, 0.165, Math.abs(x - sx));
  const xs = [];
  const XW = wall(lip + 0.05) - 0.004;
  for (const x of [-XW, -XW + 0.02, -0.42, -0.2, -0.115, -0.1, 0, 0.1, sx - 0.24, sx - 0.205, sx - 0.17, sx - 0.1, sx, sx + 0.1, sx + 0.17, sx + 0.205, sx + 0.24, XW - 0.02, XW]) if (x >= -XW && x <= XW && !xs.some((q) => Math.abs(q - x) < 0.012)) xs.push(x);
  xs.sort((a, b) => a - b);
  const deck = belt(zH1) + 0.014;
  const deep = (x) => 0.018 + 0.04 * hood(x);
  const grid = xs.map((x) => {
    const h = 0.05 * hood(x);
    const fit = (z) => clamp(x, -wall(z) + 0.004, wall(z) - 0.004);
    const rows = [
      [zH1 + 0.07, L.S.topAt(Math.min(zH1 + 0.07, L.cab.zFB), fit(zH1 + 0.07)) + 0.009],
      [zH1 - 0.02, Math.max(deck + L.S.crown, top - 0.02) + h * 0.3],
      [lip + 0.13, top + h * 0.9],
      [lip + 0.035, top + h],
      [lip + 0.006, top + h - 0.008],
      [lip, top + h - 0.022],
      [lip + deep(x), top + h - 0.028],
      [lip + deep(x) * 0.8, cy - 0.062],
      [lip - 0.002, cy - 0.075],
      [lip + 0.004, dashLow + 0.02],
      [lip + 0.03, dashLow],
      [lip + 0.2, dashLow + 0.015],
    ];
    // (Up to the foot of the windscreen of a modelled body.)
    if (L.cowl) {
      const [middle, bow] = Array.isArray(L.cowl) ? L.cowl : [L.cowl, 0.05];
      const end = middle - bow * (x / 0.72) ** 2;
      rows[0] = [end, 9];
      if (bow > 0.05) for (const [i, d] of [[1, 0.03], [2, 0.06], [3, 0.08]]) rows[i][0] = Math.min(rows[i][0], end - d); // (a glass that bends far back at its ends)
    }
    return rows.map(([z, y]) => [fit(z), L.capY ? L.capY(fit(z), z, y) : y, z]);
  });
  sheet(out, grid, (i, k) => [k === 6 ? face : k > 7 ? lower : dash, SURF.soft], { look: [0, 0.5, -1] });
  // Trim line under the instruments panel, a grab edge on the passenger's side.
  P.box([0, cy - 0.069, lip + 0.001], [XW * 2 - 0.02, 0.006, 0.012], accent, SURF.metal);

  // Instruments: a tilted panel under the hood.
  const tilt = 0.18;
  const DM = frame([sx, cy, lip + deep(sx) - 0.012], [0, Math.cos(tilt), Math.sin(tilt)], [0, Math.sin(tilt), -Math.cos(tilt)]);
  const dial = (x, y, r, turn) => {
    P.disc([x, y, 0.002], r, 0.006, col(K.dial), SURF.soft, DM);
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (1.25 - (1.5 * i) / 8);
      P.box([x + Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84, 0.006], [r * 0.2, 0.0024, 0.002], i > 6 ? col('#ff5a48') : glow, SURF.glow, [0, 0, a], DM);
    }
    const a = Math.PI * (1.25 - 1.5 * turn);
    P.box([x + Math.cos(a) * r * 0.36, y + Math.sin(a) * r * 0.36, 0.0075], [r * 0.8, 0.003, 0.002], col('#ff6a3c'), SURF.glow, [0, 0, a], DM);
    P.disc([x, y, 0.008], r * 0.13, 0.004, black, SURF.soft, DM, 8);
  };
  P.box([0, 0, -0.004], [0.3, 0.112, 0.006], col('#0c0d0f'), SURF.soft, null, DM);
  dial(-0.078, 0, 0.049, 0.02);
  dial(0.078, 0, 0.049, 0.1);
  for (const [y, t] of [[0.024, 0.6], [-0.026, 0.45]]) dial(0, y, 0.021, t);

  // Centre stack: vents, radio, heater knobs; it runs down into the console.
  const cw = Math.max(0.1, 2 * sx - w - 0.03);
  const stack = Math.min(0.23, 2 * (sx - 0.18) + 0.02);
  const yc = sy + 0.4;
  const SM = frame([0, cy, lip - 0.004], [0, 1, -0.12], [0, 0.12, -1]);
  const tall = cy - yc - 0.02;
  P.box([0, 0.052 - (tall + 0.052) / 2, -0.055], [stack, tall + 0.052, 0.13], K.style === 'classic' ? lower : dash, SURF.soft, null, SM);
  const vent = (M, x, y, vw, vh) => {
    P.box([x, y, 0.011], [vw, vh, 0.006], col('#0b0c0d'), SURF.soft, null, M);
    for (let i = 1; i < 4; i++) P.box([x, y - vh / 2 + (vh * i) / 4, 0.0155], [vw * 0.94, 0.0045, 0.005], col('#3a3c41'), SURF.soft, [0.5, 0, 0], M);
  };
  const half = stack * 0.23;
  for (const s of [1, -1]) vent(SM, s * half, 0.022, stack * 0.42, 0.048);
  const ry = -0.045;
  P.box([0, ry, 0.012], [stack * 0.86, 0.046, 0.006], black, SURF.soft, null, SM);
  P.box([0, ry + 0.004, 0.0155], [stack * 0.46, 0.022, 0.003], K.style === 'classic' ? col('#ffb050') : col('#4fc3ff'), SURF.glow, null, SM);
  for (const s of [1, -1]) P.disc([s * stack * 0.34, ry, 0.018], 0.011, 0.014, chrome, SURF.metal, SM, 10);
  for (let i = -1; i < 2; i++) {
    P.disc([i * stack * 0.29, ry - 0.062, 0.016], 0.017, 0.016, black, SURF.soft, SM, 12);
    P.box([i * stack * 0.29, ry - 0.055, 0.025], [0.003, 0.012, 0.003], glow, SURF.glow, null, SM);
  }
  if (tall > 0.2) P.box([0, -tall + 0.03, 0.012], [stack * 0.8, 0.05, 0.005], col('#0d0e10'), SURF.soft, null, SM);
  for (const s of [1, -1]) {
    // Vents at the ends, and on the passenger's side the glove box.
    const M = frame([s * (XW - 0.075), cy, lip + 0.006], [0, 1, 0], [0, 0, -1]);
    vent(M, 0, 0.0, 0.085, 0.055);
  }
  const gx = -(stack / 2 + XW) / 2 - 0.01;
  const gw = Math.min(0.42, XW - stack / 2 - 0.07);
  const gh = Math.max(0.05, cy - 0.095 - dashLow - 0.015);
  const gy = (cy - 0.09 + dashLow + 0.015) / 2;
  P.box([gx, gy, lip + 0.001], [gw + 0.012, gh + 0.012, 0.008], col('#111214'));
  P.box([gx, gy, lip - 0.003], [gw, gh, 0.01], lower);
  P.box([gx, gy + gh * 0.28, lip - 0.011], [0.06, 0.014, 0.01], chrome, SURF.metal);

  // --- Console: tunnel, gear lever, handbrake.
  const z0 = L.rear === 'bench' ? L.seatRear - 0.06 : Math.max(zA, sz - 0.3);
  const z1 = lip + 0.02;
  const ct = Math.min(yc, sy + 0.37);
  P.box([0, (floor + ct) / 2 - 0.004, (z0 + z1) / 2], [cw, ct - floor - 0.008, z1 - z0], col(K.carpet), SURF.cloth);
  P.box([0, ct, (sz + 0.1 + z1) / 2], [cw * 0.94, 0.02, z1 - sz - 0.1], K.style === 'classic' ? lower : dash);
  P.box([0, ct + 0.012, sz + 0.115], [cw * 0.7, 0.006, 0.08], col('#0d0e10'));
  // (Armrest box between the seats where it is wide enough.)
  if (cw > 0.15 && K.style !== 'work') P.box([0, ct + 0.045, sz - 0.17], [cw * 0.8, 0.09, 0.2], seat, cloth);
  const gear = [0, ct + 0.008, Math.min(sz + 0.3, z1 - 0.12)];
  P.rod([gear[0], gear[1], gear[2]], [gear[0], gear[1] + 0.055, gear[2] - 0.006], 0.044, black, SURF.cloth, 10, 0.3);
  P.box([0, ct + 0.011, gear[2]], [Math.min(cw * 0.8, 0.12), 0.006, 0.12], col('#565a60'), SURF.metal);
  const hb = [cw * 0.2, ct + 0.02, sz - 0.02];
  P.rod([hb[0], hb[1], hb[2]], [hb[0], hb[1] + 0.055, hb[2] + 0.17], 0.011, black, SURF.soft, 8);
  P.rod([hb[0], hb[1] + 0.053, hb[2] + 0.165], [hb[0], hb[1] + 0.062, hb[2] + 0.192], 0.008, chrome, SURF.metal, 8);

  // --- Pedals, mats.
  const pz = Math.min(sz + 0.95 + 0.06 * low, zF - 0.05);
  const py = sy + L.E.low + 0.15;
  for (const [dx, pw, ph] of [[-0.13, 0.05, 0.13], [-0.03, 0.075, 0.06], [0.085, 0.075, 0.06]]) {
    P.box([sx + dx, py, pz], [pw, ph, 0.014], black, SURF.soft, [0.6, 0, 0]);
    P.rod([sx + dx, py, pz + 0.01], [sx + dx, Math.min(py + 0.22, dashLow + 0.05), Math.min(pz + 0.05, zF)], 0.008, col('#4a4d52'), SURF.metal, 6);
  }
  for (const s of [1, -1]) P.box([s * (foot / 2 + cw / 4), floor + 0.006, sz + 0.62], [Math.max(0.1, foot - cw / 2 - 0.06), 0.008, 0.42], col('#1b1c1e'), SURF.cloth);

  // --- Steering column with its stalks.
  const [wx, wy, wz] = [sx, L.wy, L.wz];
  const ax = [0, -Math.sin(0.42), Math.cos(0.42)];
  const on = (t, dx = 0, dy = 0) => [wx + dx, wy + ax[1] * t + dy, wz + ax[2] * t];
  P.rod(on(0.045), on(0.2), 0.038, dash, SURF.soft, 10);
  for (const s of [1, -1]) P.rod(on(0.075, s * 0.03), on(0.06, s * 0.15, 0.025), 0.0065, black, SURF.soft, 6);
  P.disc([0, 0, 0], 0.01, 0.02, chrome, SURF.metal, frame(on(0.12, -0.045), [0, 1, 0], [-1, 0, -0.4]), 8);

  // --- Up at the windscreen: mirror, visors; a lamp in the roof.
  let mz = L.cab.zFR + 0.1;
  while (mz > L.cab.zFR - 0.02 && roofAt(0, mz) < roofAt(0, L.cab.zFR - 0.05) - 0.075) mz -= 0.01; // (closer to the edge of a steep one)
  const my = roofAt(0, mz) - 0.05;
  P.box([0, my, mz], [0.235, 0.068, 0.02], black, SURF.soft, [0.14, 0, 0]);
  P.box([0, my - 0.0015, mz - 0.0115], [0.22, 0.054, 0.003], col('#d8e2ec'), SURF.metal, [0.14, 0, 0]);
  P.rod([0, my + 0.02, mz + 0.01], [0, my + 0.075, mz + 0.03], 0.008, black, SURF.soft, 6);
  for (const s of [1, -1]) {
    // As far forward as it still lies flat under the roof: not through the edge of the glass, not in the driver's view.
    let vz = L.cab.zFR - 0.09;
    const under = (z) => Math.min(roofAt(sx, z) + 0.026, roofAt(sx + 0.15, z) + 0.036, roofAt(sx, z + 0.055) + 0.03, roofAt(sx + 0.15, z + 0.055) + 0.034);
    while (vz > L.cab.zFR - 0.27 && under(vz) < roofAt(sx, L.cab.zFR - 0.4) - 0.006) vz -= 0.02;
    const vy = under(vz);
    P.box([s * sx, vy, vz], [0.3, 0.012, 0.11], col('#5d5852'), SURF.soft, [0.1, 0, 0]);
  }
  const lz = sz + 0.02;
  P.box([0, roofAt(0, lz) + 0.03, lz], [0.09, 0.012, 0.055], col('#e9e4d6'), SURF.soft);
  if (K.beads) {
    // A string of prayer beads swings from a taxi driver's mirror.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      P.ball([Math.sin(a) * 0.022, my - 0.095 + Math.cos(a) * 0.055, mz - 0.018], [0.0062, 0.0062, 0.0062], col(i ? '#1f7a56' : '#d9b25a'));
    }
    P.rod([0, my - 0.15, mz - 0.018], [0, my - 0.185, mz - 0.018], 0.004, col('#1f7a56'), SURF.cloth, 5, 1.8);
  }
  if (K.radio) {
    // Police radio with its handset and a small screen.
    P.box([-0.01, ct + 0.05, sz + 0.13], [cw * 0.8, 0.07, 0.13], black, SURF.soft, [-0.25, 0, 0]);
    P.box([-0.01, ct + 0.088, sz + 0.12], [cw * 0.5, 0.002, 0.06], col('#5fe08a'), SURF.glow, [-0.25, 0, 0]);
    P.box([-0.09, cy + 0.02, lip - 0.05], [0.16, 0.1, 0.014], black, SURF.soft, [0.15, 0.25, 0]);
    P.box([-0.087, cy + 0.021, lip - 0.0585], [0.145, 0.085, 0.003], col('#3f8fd6'), SURF.glow, [0.15, 0.25, 0]);
  }

  // Last of all the gear stick: the driver's own car has one that moves.
  const fixed = out.count;
  const shade = out.shade;
  const st = gearStick(K);
  out.shade = null;
  out.append(st, gear);
  out.shade = shade;
  out.cls = null;
  return { gear, fixed, dials: DM.toArray(), knob: [gear[0], gear[1] + STICK, gear[2]], lamp: K.lamp, dial: K.dial, classic: K.style === 'classic' || K.style === 'work' };
}

/** Length of the gear stick (m), from its joint to the knob. */
export const STICK = 0.2;

let NewGeo = null;
/** (Geo lives with the car models, which import this file.) */
export const useGeo = (G) => (NewGeo = G);

function gearStick(K) {
  const g = new NewGeo();
  const P = parts(g);
  P.rod([0, 0.03, 0], [0, STICK - 0.02, 0], 0.0075, col('#a9aeb5'), SURF.metal, 8);
  P.ball([0, STICK, 0], [0.024, 0.029, 0.024], K.style === 'sport' ? col(K.insert) : K.style === 'classic' ? col('#5a3318') : col('#1c1d20'));
  return g;
}

/**
 * The inner side of a front door: armrest with its pull, handle, window winder, speaker, pocket.
 * s: +1 left, -1 right; xAt(z): how far out the panel is.
 */
export function doorCard(out, L, s, z0, z1, xAt) {
  const { trim: K, belt, dy0 } = L;
  const P = parts(out);
  const len = z1 - z0;
  const y1 = Math.min(belt(z0), belt(z1)) - 0.03;
  const h = y1 - dy0;
  const x = (z, d) => s * (xAt(z) - d);
  const soft = col(K.insert);
  const black = col('#1c1d20');
  const chrome = col('#a9aeb5');
  const zm = z0 + len * 0.47;
  // Upholstered panel, armrest and pull.
  sheet(out, [0.06, 0.12, 0.35, 0.65, 0.88, 0.94].map((t, i) => {
    const z = z0 + len * t;
    const d = i === 0 || i === 5 ? 0 : 0.012;
    return [[x(z, 0), dy0 + h * 0.52, z], [x(z, d), dy0 + h * 0.57, z], [x(z, d), dy0 + h * 0.88, z], [x(z, 0), dy0 + h * 0.93, z]];
  }), () => [soft, SURF.cloth], { look: [-s, 0, 0] });
  const ay = dy0 + h * 0.5;
  P.box([x(zm, 0.028), ay, zm], [0.056, 0.05, len * 0.46], col(K.seat), SURF.cloth);
  P.box([x(zm, 0.05), ay + 0.004, zm + len * 0.12], [0.02, 0.03, 0.13], black);
  P.box([x(z1 - 0.2, 0.012), dy0 + h * 0.76, z1 - 0.2], [0.012, 0.045, 0.12], black);
  P.box([x(z1 - 0.2, 0.02), dy0 + h * 0.77, z1 - 0.19], [0.012, 0.018, 0.085], chrome, SURF.metal);
  // Winder.
  const wz = z1 - 0.3;
  const wy = dy0 + h * 0.36;
  P.rod([x(wz, 0), wy, wz], [x(wz, 0.03), wy, wz], 0.018, black, SURF.soft, 10);
  P.box([x(wz, 0.03), wy + 0.032, wz - 0.03], [0.01, 0.016, 0.1], chrome, SURF.metal, [0.8, 0, 0]);
  P.ball([x(wz, 0.042), wy + 0.066, wz - 0.064], [0.014, 0.012, 0.012], black);
  // Speaker and pocket.
  P.rod([x(z1 - 0.13, -0.002), dy0 + h * 0.2, z1 - 0.13], [x(z1 - 0.13, 0.012), dy0 + h * 0.2, z1 - 0.13], 0.065, black, SURF.cloth, 14);
  P.box([x(zm - 0.06, 0.018), dy0 + h * 0.16, zm - 0.06], [0.036, h * 0.17, len * 0.48], col(K.lower));
}

/** The dial faces with their figures, for the car the player drives (one texture per lamp colour). */
const FACES = new Map();
export function dialFace(info, topSpeed, redline) {
  const key = [info.lamp, info.dial, Math.round(topSpeed / 20), Math.round(redline / 1000)].join('|');
  if (FACES.has(key)) return FACES.get(key);
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const x = c.getContext('2d');
  const px = 512 / 0.3;
  x.fillStyle = '#0b0c0e';
  x.fillRect(0, 0, 512, 192);
  const dial = (cx, cy, r, marks, label, red) => {
    const X = 256 + cx * px;
    const Y = 96 - cy * px;
    const R = r * px;
    x.fillStyle = info.dial;
    x.beginPath();
    x.arc(X, Y, R, 0, 7);
    x.fill();
    x.lineWidth = 2;
    x.strokeStyle = '#8c939c';
    x.stroke();
    const n = marks.length - 1;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (let i = 0; i <= n * 5; i++) {
      const a = Math.PI * (0.75 + (1.5 * i) / (n * 5));
      const big = i % 5 === 0;
      const hot = red && i / (n * 5) > red;
      x.strokeStyle = hot ? '#ff5a48' : info.lamp;
      x.lineWidth = big ? 3 : 1.2;
      x.beginPath();
      x.moveTo(X + Math.cos(a) * R * 0.93, Y + Math.sin(a) * R * 0.93);
      x.lineTo(X + Math.cos(a) * R * (big ? 0.8 : 0.86), Y + Math.sin(a) * R * (big ? 0.8 : 0.86));
      x.stroke();
      if (big && marks[i / 5] !== '') {
        x.fillStyle = hot ? '#ff5a48' : info.lamp;
        x.font = `600 ${Math.round(R * (n > 4 ? 0.19 : 0.3))}px sans-serif`;
        x.fillText(marks[i / 5], X + Math.cos(a) * R * 0.63, Y + Math.sin(a) * R * 0.63);
      }
    }
    x.fillStyle = info.lamp;
    x.font = `${Math.round(R * 0.15)}px sans-serif`;
    x.fillText(label, X, Y + R * 0.42);
  };
  const most = Math.ceil((topSpeed * 1.1) / 20) * 20;
  const step = most > 200 ? 40 : 20;
  const n = Math.ceil(most / step);
  const speeds = Array.from({ length: n + 1 }, (_, i) => String(i * step));
  const revs = Math.ceil(redline / 1000 + 0.5);
  // (The panel faces the driver: its x runs to their right.)
  dial(-0.078, 0, 0.049, speeds, 'km/h');
  dial(0.078, 0, 0.049, Array.from({ length: revs + 1 }, (_, i) => String(i)), 'x1000', redline / 1000 / revs);
  dial(0, 0.024, 0.021, ['E', '', 'F'], '');
  dial(0, -0.026, 0.021, ['C', '', 'H'], '');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const F = { tex, most: n * step, revs: revs * 1000 };
  FACES.set(key, F);
  return F;
}

const STICKS = new Map();
/** The gear stick of a model on its own (its joint at the origin). */
export function stickOf(model) {
  const K = TRIMS[model] || TRIMS.arya;
  if (!STICKS.has(K)) {
    const s = gearStick(K);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(s.srf, 1));
    STICKS.set(K, g);
  }
  return STICKS.get(K);
}
