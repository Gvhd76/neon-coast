import * as THREE from 'three';
import { col } from '../world/MeshBuilder.js';
import { packBike, packed, packFar } from './CarAssets.js';
import { Geo, finalize, painted, mergeFlat, strut, PAINT, paintF, GEO_CACHE, CHROME } from './VehicleModels.js';

// Procedural motorcycles: a 125 commuter, a step-through scooter, a faired sport
// bike and a motocross bike. Each is built from tubes, lofts and curved fenders in its own frame:
// origin on the ground between the axles, +z forwards, +x to the rider's left.
//
// The front end (fork, bars, headlamp) is a separate mesh that turns about the steering axis; the
// wheels are instanced like the cars' (see Vehicle.js). `ride` says how the rider sits: torso
// lean, where hands and feet go (metres, bike frame).

const BLACK = '#1b1c1f';
const DARK = '#26282c';
const ENGINE = '#7d8288';
const STEEL = '#9aa0a7';
const SEAT = '#17181a';
const GOLD = '#b58a3c';
const AMBER = '#ff9a1a';
const RED = '#5a0d0d';

export const BIKE_DEFS = {
  // City 125: round headlamp, teardrop tank, long flat seat, chrome fenders, luggage rack.
  peyk: {
    wheelR: 0.295, wheelW: 0.076, rearW: 0.088, zf: 0.64, zr: -0.62, kind: 'wire', W: 0.7, H: 1.1, plate: [0.585, -0.948, 0.43],
    head: [0.9, 0.31], rake: 0.46, seatTop: 0.79, seatZ: -0.2, lamps: [[0.845, 0.48], [0.76, -0.95]],
    ride: { lean: 0.16, grip: [0.31, 1.045, 0.27], peg: [0.2, 0.31, 0.02], knee: 0.16 },
    build: buildPeyk,
  },
  // Scooter: small wheels, flat floor behind a leg shield, bodywork over the engine.
  parvaneh: {
    wheelR: 0.225, wheelW: 0.1, rearW: 0.105, zf: 0.62, zr: -0.58, kind: 'disc', W: 0.68, H: 1.1,
    head: [0.86, 0.42], rake: 0.42, seatTop: 0.77, seatZ: -0.3, lamps: [[0.98, 0.47], [0.67, -0.92]],
    ride: { lean: 0.08, grip: [0.3, 1.0, 0.26], peg: [0.11, 0.275, 0.2], knee: 0.05 },
    build: buildScooter,
  },
  // Sport: full fairing, clip-on bars, rear-set pegs, fat rear tyre, seat hump.
  tondbad: {
    wheelR: 0.31, wheelW: 0.125, rearW: 0.185, zf: 0.72, zr: -0.68, kind: 'cast', W: 0.7, H: 1.1,
    head: [0.88, 0.42], rake: 0.4, seatTop: 0.83, seatZ: -0.24, lamps: [[0.86, 0.82], [0.925, -0.9]],
    ride: { lean: 0.74, grip: [0.29, 0.905, 0.4], peg: [0.17, 0.4, -0.26], knee: 0.2 },
    build: buildSport,
  },
  // Police: the sport bike with an upright bar, white with a green flank, and lamps by the screen.
  gasht: {
    wheelR: 0.31, wheelW: 0.125, rearW: 0.17, zf: 0.72, zr: -0.68, kind: 'cast', W: 0.72, H: 1.15, police: true,
    head: [0.88, 0.42], rake: 0.4, seatTop: 0.83, seatZ: -0.24, lamps: [[0.86, 0.82], [0.925, -0.9]],
    ride: { lean: 0.36, grip: [0.33, 1.05, 0.3], peg: [0.18, 0.36, -0.12], knee: 0.2 },
    build: buildSport,
  },
  // Motocross: tall suspension, knobbly tyres, beak fenders, number board, wide braced bars.
  sahra: {
    wheelR: 0.345, wheelW: 0.095, rearW: 0.125, zf: 0.75, zr: -0.7, kind: 'knob', W: 0.8, H: 1.2,
    head: [1.0, 0.36], rake: 0.45, seatTop: 0.91, seatZ: -0.14, lamps: [[0.95, 0.52], [0.93, -0.97]],
    ride: { lean: 0.26, grip: [0.36, 1.19, 0.27], peg: [0.2, 0.41, -0.05], knee: 0.24 },
    build: buildCross,
  },
};

// --------------------------------------------------------------------------- shapes

const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Smooth skin over a list of closed rings (each the same number of points). colour: a colour or
 * (i, k) => colour for the face between ring i, i+1 and points k, k+1. Ends are capped.
 */
function skin(g, rings, colour, caps = true) {
  const R = rings.length;
  const K = rings[0].length;
  const acc = rings.map((r) => r.map(() => [0, 0, 0]));
  const add = (i, k, n) => {
    const t = acc[i][k % K];
    t[0] += n[0];
    t[1] += n[1];
    t[2] += n[2];
  };
  const faceN = (a, b, c) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  // Outward or inward? Compare with the direction from the ring's centre.
  let sign = 0;
  const quads = [];
  for (let i = 0; i < R - 1; i++) {
    const cen = [0, 0, 0];
    for (const p of rings[i]) for (let a = 0; a < 3; a++) cen[a] += p[a] / K;
    for (let k = 0; k < K; k++) {
      const a = rings[i][k];
      const b = rings[i][(k + 1) % K];
      const c = rings[i + 1][(k + 1) % K];
      const d = rings[i + 1][k];
      const n1 = faceN(a, b, c);
      const n2 = faceN(a, c, d);
      const n = [n1[0] + n2[0], n1[1] + n2[1], n1[2] + n2[2]];
      sign += n[0] * (a[0] - cen[0]) + n[1] * (a[1] - cen[1]) + n[2] * (a[2] - cen[2]);
      quads.push([i, k, n]);
    }
  }
  const s = sign < 0 ? -1 : 1;
  for (const [i, k, n] of quads) {
    const m = [n[0] * s, n[1] * s, n[2] * s];
    add(i, k, m);
    add(i, k + 1, m);
    add(i + 1, k, m);
    add(i + 1, k + 1, m);
  }
  const N = acc.map((r) =>
    r.map((n) => {
      const l = Math.hypot(...n) || 1;
      return [n[0] / l, n[1] / l, n[2] / l];
    }),
  );
  const colAt = typeof colour === 'function' ? colour : () => colour;
  for (const [i, k, n] of quads) {
    const k1 = (k + 1) % K;
    const c = colAt(i, k);
    const dir = [n[0] * s, n[1] * s, n[2] * s];
    if (Math.hypot(...dir) < 1e-10) continue;
    g.triFacing(rings[i][k], rings[i][k1], rings[i + 1][k1], c, dir, N[i][k], N[i][k1], N[i + 1][k1]);
    g.triFacing(rings[i][k], rings[i + 1][k1], rings[i + 1][k], c, dir, N[i][k], N[i + 1][k1], N[i + 1][k]);
  }
  if (caps) {
    for (const [i, j] of [[0, 1], [R - 1, R - 2]]) {
      const cen = [0, 0, 0];
      const from = [0, 0, 0];
      for (let k = 0; k < K; k++) for (let a = 0; a < 3; a++) (cen[a] += rings[i][k][a] / K), (from[a] += rings[j][k][a] / K);
      const dir = [cen[0] - from[0], cen[1] - from[1], cen[2] - from[2]];
      for (let k = 0; k < K; k++) g.triFacing(cen, rings[i][k], rings[i][(k + 1) % K], colAt(Math.min(i, R - 2), k), dir);
    }
  }
}

/** Superellipse section in the x-y plane at z: half width w, half height up / down. */
function sec(z, y, w, up, down = up, n = 2.4, K = 14, x = 0, tilt = 0) {
  const out = [];
  for (let k = 0; k < K; k++) {
    const a = (k / K) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n);
    const dy = s * r * (s > 0 ? up : down);
    out.push([x + c * r * w, y + dy * Math.cos(tilt), z - dy * Math.sin(tilt)]);
  }
  return out;
}

/** Superellipse section in the x-z plane at height y (for upright panels). */
function secY(y, z, w, front, back = front, n = 2.6, K = 14, x = 0) {
  return sec(0, 0, w, front, back, n, K).map(([px, pz]) => [x + px, y, z + pz]);
}

/** Catmull-Rom through points, `sub` steps a span. */
function smoothLine(pts, sub) {
  if (sub <= 1 || pts.length < 3) return pts;
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let j = 0; j < sub; j++) {
      const t = j / sub;
      out.push([0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Tube through points; r is a radius or one per input point. */
function tube(L, g, pts, r, colour, sub = 3) {
  const n = L.tube;
  const line = smoothLine(pts, L.near ? sub : 1);
  const per = (line.length - 1) / (pts.length - 1);
  const rAt = (i) => {
    if (!Array.isArray(r)) return r;
    const t = i / per;
    const k = Math.min(r.length - 2, Math.floor(t));
    return r[k] + (r[k + 1] - r[k]) * (t - k);
  };
  let u = null;
  const rings = line.map((p, i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    if (!u) u = Math.abs(t.x) > 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    u.addScaledVector(t, -u.dot(t)).normalize();
    const v = new THREE.Vector3().crossVectors(t, u);
    const R = rAt(i);
    return Array.from({ length: n }, (_, k) => {
      const q = (k / n) * Math.PI * 2;
      const c = Math.cos(q) * R;
      const s = Math.sin(q) * R;
      return [p[0] + u.x * c + v.x * s, p[1] + u.y * c + v.y * s, p[2] + u.z * c + v.z * s];
    });
  });
  skin(g, rings, colour);
}

const both = (fn) => {
  fn(1);
  fn(-1);
};

/** Curved mudguard round an axle (y, z): angles from the top, + towards the front. */
function fender(L, g, y, z, rad, a0, a1, w, colour, drop = 0.03) {
  const n = L.near ? 12 : 5;
  const K = L.near ? 6 : 2;
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const top = [];
    const bot = [];
    for (let k = 0; k <= K; k++) {
      const u = (k / K) * 2 - 1;
      const r = rad - drop * u * u;
      const p = (rr) => [u * w, y + rr * Math.cos(a), z + rr * Math.sin(a)];
      top.push(p(r));
      bot.unshift(p(r - 0.008));
    }
    rings.push([...top, ...bot]);
  }
  skin(g, rings, colour);
}

const SPH = new THREE.SphereGeometry(1, 14, 9);
const SPH_FAR = new THREE.SphereGeometry(1, 7, 5);
function ball(L, g, c, s, colour, rot = null) {
  const q = new THREE.Quaternion();
  if (rot) q.setFromEuler(new THREE.Euler(...rot));
  g.add(L.near ? SPH : SPH_FAR, new THREE.Matrix4().compose(new THREE.Vector3(...c), q, new THREE.Vector3(...s)), colour);
}

/** Air-cooled single: crankcase, finned barrel leaning forward by `tilt`, head. */
function single(L, g, y, z, k = 1, tilt = 0.3) {
  const e = col(ENGINE);
  const s = col(STEEL);
  g.cyl([0, y, z], 0.115 * k, 0.21 * k, 'x', e, L.seg);
  g.cyl([0, y + 0.01, z - 0.16 * k], 0.09 * k, 0.17 * k, 'x', e, L.seg);
  g.box([0, y - 0.03, z - 0.07 * k], [0.17 * k, 0.15 * k, 0.24 * k], e);
  if (L.near) {
    both((sd) => {
      g.cyl([sd * 0.115 * k, y, z], 0.085 * k, 0.025, 'x', s, 16);
      g.cyl([sd * 0.112 * k, y + 0.01, z - 0.16 * k], 0.06 * k, 0.02, 'x', col(DARK), 14);
    });
  }
  const up = [0, Math.cos(tilt), Math.sin(tilt)];
  const at = (t) => [0, y + up[1] * t, z + up[2] * t];
  const n = L.near ? 8 : 1;
  if (L.near) g.box(at(0.2 * k), [0.11 * k, 0.24 * k, 0.11 * k], col(DARK), [tilt, 0, 0]);
  for (let i = 0; i < n; i++) g.box(at((0.12 + (0.17 * (i + 0.5)) / n) * k), [0.18 * k, L.near ? 0.01 : 0.18 * k, 0.17 * k], s, [tilt, 0, 0]);
  g.box(at(0.33 * k), [0.13 * k, 0.06 * k, 0.14 * k], e, [tilt, 0, 0]);
}

/** Coil-over shock absorber from a to b. */
function shock(L, g, a, b, colour, r = 0.026) {
  tube(L, g, [a, b], r * 0.45, col(CHROME), 1);
  if (!L.near) return;
  const n = 9;
  for (let i = 0; i < n; i++) {
    const p = lerp3(a, b, 0.2 + (0.62 * i) / (n - 1));
    const q = lerp3(a, b, 0.2 + (0.62 * i) / (n - 1) + 0.025);
    tube(L, g, [p, q], r, i % 2 ? colour : col(BLACK), 1);
  }
}

/** Telescopic fork legs from the axle up along the steering axis. */
function forkLegs(L, g, D, x, r, lower, upper, top) {
  const [hy, hz] = D.head;
  const s = Math.sin(D.rake);
  const c = Math.cos(D.rake);
  // The legs run parallel to the steering axis, a little ahead of it (the clamps' offset).
  const R = D.wheelR;
  const len = (top - R) / c;
  const at = (t) => [R + c * t, D.zf - s * t];
  both((sd) => {
    const p = (t) => [sd * x, ...at(t)];
    tube(L, g, [p(-0.02), p(len * 0.5)], r * 1.35, lower, 1);
    tube(L, g, [p(len * 0.48), p(len)], r, upper, 1);
    g.cyl([sd * x * 0.7, R, D.zf], 0.018, x * 0.8, 'x', col(STEEL), 8);
  });
  for (const t of [len * 0.62, len * 0.96]) {
    const [y, z] = at(t);
    g.box([0, y, (z + hz + (hy - y) * Math.tan(D.rake)) / 2], [x * 2 + 0.05, 0.035, 0.09], col(BLACK), [-D.rake, 0, 0]);
  }
  return at;
}

function bars(L, g, pts, grip, r = 0.0125, colour = col(CHROME)) {
  const full = [...pts.map((p) => [...p]), ...pts.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])];
  tube(L, g, full, r, colour, 4);
  both((sd) => {
    const a = pts[0];
    const b = pts[1];
    const p = (t) => {
      const q = lerp3(a, b, t);
      return [sd * q[0], q[1], q[2]];
    };
    tube(L, g, [p(0), p(0.95)], 0.0185, col(SEAT), 1);
    if (!L.near) return;
    // Lever and switchgear.
    const root = p(1.05);
    const tip = p(0.12);
    tube(L, g, [[root[0], root[1] + 0.005, root[2] + 0.03], [tip[0], tip[1] - 0.012, tip[2] + 0.062]], 0.006, col(STEEL), 1);
    g.box([root[0], root[1], root[2] + 0.01], [0.04, 0.035, 0.05], col(BLACK));
  });
  void grip;
}

function mirrorsOn(L, g, x, y, z, h = 0.17, out = 0.05) {
  both((sd) => {
    tube(L, g, [[sd * x, y, z], [sd * (x + out * 0.4), y + h * 0.7, z + 0.02], [sd * (x + out), y + h, z]], 0.0055, col(BLACK), 2);
    ball(L, g, [sd * (x + out), y + h + 0.03, z], [0.058, 0.038, 0.014], col(BLACK));
    if (L.near) ball(L, g, [sd * (x + out), y + h + 0.03, z - 0.004], [0.05, 0.031, 0.012], col('#8496a8'));
  });
}

function indicators(L, g, x, y, z) {
  both((sd) => {
    tube(L, g, [[sd * x * 0.5, y, z], [sd * x, y, z]], 0.006, col(BLACK), 1);
    ball(L, g, [sd * x, y, z], [0.026, 0.022, 0.03], col(AMBER));
  });
}

function roundLamp(L, P, y, z, r, shell) {
  // Bowl, chrome rim, lens.
  P.fork.cyl([0, y, z - r * 0.1], r * 0.96, r * 0.7, 'z', shell, L.seg);
  ball(L, P.fork, [0, y, z - r * 0.35], [r * 0.95, r * 0.95, r * 0.75], shell);
  P.fork.cyl([0, y, z + r * 0.27], r * 1.07, 0.016, 'z', col(CHROME), L.seg);
  ball(L, P.lens, [0, y, z + r * 0.27], [r * 0.94, r * 0.94, r * 0.28], col('#cfd6de'));
  if (L.near) ball(L, P.lens, [0, y, z + r * 0.36], [r * 0.36, r * 0.36, r * 0.23], col('#fff6dc'));
}

function tailLamp(L, P, c, s) {
  P.body.box([c[0], c[1], c[2] + 0.012], [s[0] + 0.02, s[1] + 0.02, s[2]], col(BLACK));
  P.body.box(c, s, col(RED));
  P.brake.box([c[0], c[1], c[2] - 0.006], s, col('#ff1a1a'));
}

function plateOn(L, P, y, z, tilt = -0.25) {
  P.body.box([0, y, z], [0.2, 0.15, 0.008], col('#f2f2f2'), [tilt, 0, 0]);
  (P.body.plates ||= []).push({ y, z: z - 0.0065, f: -1, tilt, w: 0.2, h: 0.15 }); // the numbers: Plates.js
}

function pegs(L, g, [x, y, z], c = col(BLACK)) {
  tube(L, g, [[x + 0.05, y - 0.022, z], [-x - 0.05, y - 0.022, z]], 0.011, col(STEEL), 1);
  both((sd) => g.box([sd * (x + 0.01), y - 0.012, z], [0.09, 0.022, 0.034], c));
}

// --------------------------------------------------------------------------- the four

function buildPeyk(L, P, D) {
  const { body: b, fork: f } = P;
  const black = col(BLACK);
  const chrome = col(CHROME);
  const R = D.wheelR;
  // Frame.
  tube(L, b, [[0, 0.88, 0.33], [0, 0.6, 0.29], [0, 0.3, 0.2], [0, 0.24, 0.02], [0, 0.26, -0.16]], 0.019, black);
  both((sd) => {
    tube(L, b, [[sd * 0.03, 0.8, 0.28], [sd * 0.075, 0.72, -0.1], [sd * 0.1, 0.7, -0.4], [sd * 0.095, 0.73, -0.74]], 0.015, black);
    tube(L, b, [[sd * 0.09, 0.32, -0.12], [sd * 0.09, 0.3, D.zr - 0.05]], 0.018, black, 1); // swing arm
    shock(L, b, [sd * 0.125, 0.32, D.zr + 0.03], [sd * 0.125, 0.69, D.zr + 0.2], chrome);
  });
  single(L, b, 0.36, 0.06, 1, 0.35);
  // Tank: teardrop with chrome cap, knee pads and a two-tone flash.
  const K = L.near ? 16 : 8;
  const white = col('#f1f1ec');
  skin(b, [sec(0.315, 0.82, 0.035, 0.03, 0.03, 2, K), sec(0.29, 0.835, 0.075, 0.06, 0.06, 2.2, K), sec(0.2, 0.86, 0.118, 0.085, 0.09, 2.3, K), sec(0.08, 0.862, 0.13, 0.085, 0.105, 2.4, K), sec(-0.04, 0.84, 0.105, 0.072, 0.09, 2.4, K), sec(-0.11, 0.815, 0.07, 0.05, 0.06, 2.2, K), sec(-0.135, 0.8, 0.03, 0.025, 0.03, 2, K)], (i, k) => {
    const a = ((k + 0.5) / K) * 360;
    const side = a < 38 || a > 322 || (a > 142 && a < 218);
    return L.near && side && i >= 1 && i <= 3 ? white : PAINT;
  });
  b.cyl([0, 0.945, 0.1], 0.03, 0.02, 'y', chrome, L.seg);
  // Seat: long and flat, stepping up a little for the pillion; piped edge.
  skin(b, [sec(-0.09, 0.79, 0.06, 0.02, 0.03, 3, K), sec(-0.14, 0.785, 0.1, 0.028, 0.045, 3, K), sec(-0.3, 0.775, 0.125, 0.03, 0.045, 3, K), sec(-0.42, 0.785, 0.128, 0.034, 0.05, 3, K), sec(-0.62, 0.805, 0.118, 0.036, 0.05, 3, K), sec(-0.72, 0.808, 0.075, 0.024, 0.036, 3, K)], col(SEAT));
  // Side covers in the paint colour.
  both((sd) => {
    skin(b, [sec(-0.04, 0.6, 0.012, 0.055, 0.06, 3, 8, sd * 0.09), sec(-0.12, 0.61, 0.024, 0.085, 0.1, 3, 8, sd * 0.1), sec(-0.28, 0.63, 0.022, 0.06, 0.08, 3, 8, sd * 0.105), sec(-0.36, 0.64, 0.01, 0.03, 0.03, 3, 8, sd * 0.1)], PAINT);
  });
  b.box([0, 0.6, -0.17], [0.15, 0.2, 0.2], black);
  // Rear: chrome fender, rack, lamp, plate.
  fender(L, b, R, D.zr, R + 0.06, -1.95, 0.55, 0.062, chrome);
  both((sd) => {
    tube(L, b, [[sd * 0.09, 0.79, -0.58], [sd * 0.095, 0.86, -0.64], [sd * 0.09, 0.865, -0.92]], 0.009, chrome);
  });
  for (const z of L.near ? [-0.67, -0.76, -0.84, -0.92] : [-0.92]) tube(L, b, [[0.09, 0.865, z], [-0.09, 0.865, z]], 0.008, chrome, 1);
  tailLamp(L, P, [0, 0.68, D.zr - 0.33], [0.11, 0.07, 0.04]);
  plateOn(L, P, 0.53, D.zr - 0.37);
  indicators(L, b, 0.14, 0.68, D.zr - 0.27);
  // Exhaust on the right: header sweeping under the engine into a long chrome silencer.
  tube(L, b, [[-0.03, 0.56, 0.23], [-0.07, 0.45, 0.31], [-0.1, 0.27, 0.22], [-0.12, 0.22, 0.02], [-0.135, 0.24, -0.25]], 0.017, chrome);
  tube(L, b, [[-0.135, 0.24, -0.22], [-0.14, 0.25, -0.32], [-0.15, 0.28, -0.78], [-0.15, 0.282, -0.82]], [0.02, 0.038, 0.042, 0.026], chrome, 1);
  // Chain guard, stand, pegs.
  b.box([0.105, 0.38, -0.36], [0.012, 0.07, 0.5], black, [-0.03, 0, 0]);
  strut(P.stand, [0.1, 0.26, -0.05], [0.2, 0.03, -0.12], 0.016, 0.016, black);
  pegs(L, b, D.ride.peg);
  // Front end.
  const at = forkLegs(L, f, D, 0.085, 0.0155, col(STEEL), chrome, 0.93);
  fender(L, f, R, D.zf, R + 0.05, -1.35, 0.85, 0.055, chrome);
  roundLamp(L, P, 0.86, D.head[1] + 0.13, 0.088, black);
  both((sd) => f.cyl([sd * 0.055, 0.975, 0.365], 0.042, 0.05, 'y', black, L.seg));
  if (L.near) both((sd) => f.cyl([sd * 0.055, 1.002, 0.365], 0.035, 0.004, 'y', col('#e8e8e4'), 14));
  indicators(L, f, 0.155, 0.83, 0.4);
  bars(L, f, [[0.375, 1.045, 0.25], [0.24, 1.055, 0.3], [0.13, 1.035, 0.33], [0.07, 0.96, 0.335], [0, 0.955, 0.335]]);
  mirrorsOn(L, f, 0.22, 1.06, 0.31, 0.15, 0.09);
  void at;
}

function buildScooter(L, P, D) {
  const { body: b, fork: f } = P;
  const black = col(BLACK);
  const chrome = col(CHROME);
  const R = D.wheelR;
  const K = L.near ? 18 : 8;
  const grey = col('#3a3d42');
  // Rear bodywork: swells over the engine, tapers to the tail.
  skin(b, [sec(-0.04, 0.42, 0.13, 0.12, 0.1, 3.2, K), sec(-0.09, 0.47, 0.165, 0.2, 0.17, 3, K), sec(-0.22, 0.51, 0.18, 0.2, 0.2, 2.8, K), sec(-0.42, 0.56, 0.178, 0.17, 0.19, 2.6, K), sec(-0.62, 0.62, 0.15, 0.13, 0.14, 2.5, K), sec(-0.78, 0.67, 0.1, 0.085, 0.08, 2.4, K), sec(-0.86, 0.69, 0.05, 0.04, 0.035, 2.2, K)], (i, k) => {
    const a = ((k + 0.5) / K) * 360;
    return a > 225 && a < 315 ? grey : L.near && i > 0 && ((a > 325 && a < 350) || (a > 190 && a < 215)) ? paintF(0.72) : PAINT;
  });
  // Seat.
  skin(b, [sec(-0.06, 0.7, 0.08, 0.03, 0.04, 3, K), sec(-0.12, 0.72, 0.135, 0.045, 0.05, 3, K), sec(-0.3, 0.725, 0.155, 0.045, 0.05, 3, K), sec(-0.44, 0.745, 0.155, 0.055, 0.05, 3, K), sec(-0.66, 0.765, 0.125, 0.055, 0.05, 3, K), sec(-0.76, 0.765, 0.07, 0.03, 0.035, 3, K)], col(SEAT));
  // Floor and the tunnel under it.
  skin(b, [sec(-0.08, 0.235, 0.17, 0.025, 0.05, 5, K), sec(0.1, 0.23, 0.18, 0.025, 0.05, 5, K), sec(0.33, 0.24, 0.175, 0.025, 0.05, 5, K), sec(0.4, 0.28, 0.15, 0.03, 0.05, 5, K)], grey);
  if (L.near) for (let i = 0; i < 5; i++) b.box([0, 0.262, 0.0 + i * 0.075], [0.28, 0.006, 0.02], black);
  // Leg shield: a tall curved panel, its back (towards the rider) dark.
  const shield = [[0.24, 0.41, 0.15], [0.36, 0.435, 0.19], [0.55, 0.45, 0.215], [0.72, 0.435, 0.205], [0.85, 0.41, 0.15], [0.9, 0.4, 0.08]].map(([y, z, w]) => secY(y, z, w, 0.055, 0.02, 2.2, K));
  skin(b, shield, (i, k) => ((k + 0.5) / K < 0.5 ? PAINT : grey));
  // Front apron grille and side marker lamps.
  if (L.near) {
    b.box([0, 0.5, 0.505], [0.12, 0.05, 0.012], black, [-0.1, 0, 0]);
    both((sd) => ball(L, b, [sd * 0.13, 0.66, 0.475], [0.045, 0.022, 0.014], col(AMBER), [0, sd * 0.35, sd * -0.25]));
  }
  // Swing-arm engine and exhaust.
  b.box([0.1, 0.25, -0.42], [0.09, 0.13, 0.4], col(ENGINE));
  b.cyl([0.1, 0.25, -0.58], 0.09, 0.09, 'x', col(ENGINE), L.seg);
  tube(L, b, [[-0.12, 0.24, -0.25], [-0.15, 0.24, -0.35], [-0.155, 0.27, -0.72], [-0.155, 0.272, -0.76]], [0.02, 0.045, 0.048, 0.025], col(DARK), 1);
  if (L.near) b.box([-0.2, 0.28, -0.54], [0.008, 0.05, 0.24], chrome);
  fender(L, b, R, D.zr, R + 0.05, -1.8, -0.3, 0.07, black);
  tailLamp(L, P, [0, 0.67, -0.88], [0.15, 0.055, 0.035]);
  both((sd) => ball(L, b, [sd * 0.105, 0.665, -0.85], [0.03, 0.026, 0.03], col(AMBER)));
  plateOn(L, P, 0.5, -0.9);
  tube(L, b, [[0.09, 0.76, -0.68], [0.09, 0.81, -0.8], [0.06, 0.815, -0.9], [-0.06, 0.815, -0.9], [-0.09, 0.81, -0.8], [-0.09, 0.76, -0.68]], 0.01, chrome);
  strut(P.stand, [0.1, 0.2, -0.2], [0.18, 0.02, -0.26], 0.018, 0.018, black);
  // Front end: short fork, big fender, headset with the lamp.
  forkLegs(L, f, D, 0.075, 0.018, black, black, 0.62);
  tube(L, f, [[0, 0.55, 0.5], [0, 0.98, 0.31]], 0.03, black, 1);
  const fk = L.near ? 14 : 8;
  skin(f, [sec(D.zf + R + 0.05, R + 0.04, 0.03, 0.02, 0.03, 2.2, fk), sec(D.zf + 0.2, R + 0.16, 0.075, 0.035, 0.09, 2.6, fk), sec(D.zf + 0.02, R + 0.24, 0.09, 0.035, 0.12, 2.8, fk), sec(D.zf - 0.16, R + 0.17, 0.085, 0.035, 0.1, 2.8, fk), sec(D.zf - 0.24, R + 0.06, 0.05, 0.03, 0.05, 2.4, fk)], PAINT);
  skin(f, [sec(0.42, 0.98, 0.045, 0.035, 0.035, 2.2, fk), sec(0.4, 0.985, 0.1, 0.06, 0.07, 2.4, fk), sec(0.33, 0.99, 0.125, 0.055, 0.075, 2.6, fk), sec(0.25, 0.99, 0.1, 0.04, 0.05, 2.6, fk), sec(0.22, 0.99, 0.05, 0.02, 0.03, 2.4, fk)], (i, k) => (i >= 2 ? grey : PAINT));
  P.fork.cyl([0, 0.98, 0.425], 0.072, 0.03, 'z', chrome, L.seg);
  ball(L, P.lens, [0, 0.98, 0.438], [0.064, 0.064, 0.022], col('#cfd6de'));
  if (L.near) ball(L, P.lens, [0, 0.98, 0.446], [0.026, 0.026, 0.02], col('#fff6dc'));
  if (L.near) f.box([0, 1.045, 0.31], [0.12, 0.012, 0.06], col('#e8e8e4'), [-0.5, 0, 0]);
  bars(L, f, [[0.36, 0.995, 0.24], [0.24, 1.0, 0.275], [0.1, 0.99, 0.3], [0, 0.99, 0.3]], null, 0.0125, black);
  mirrorsOn(L, f, 0.18, 1.0, 0.29, 0.2, 0.11);
}

function buildSport(L, P, D) {
  const { body: b, fork: f } = P;
  const black = col(D.police ? '#1f7a4d' : BLACK); // (the flash on the flanks)
  const R = D.wheelR;
  const K = L.near ? 20 : 8;
  const dark = col(DARK);
  // Main fairing: nose to the rider's knees, dark below and round the belly, open for the wheel.
  const accent = (i, k, n) => {
    const a = ((k + 0.5) / n) * 360;
    return a;
  };
  skin(b, [sec(0.86, 0.86, 0.02, 0.015, 0.02, 2, K), sec(0.82, 0.865, 0.075, 0.035, 0.04, 2.2, K), sec(0.72, 0.88, 0.145, 0.07, 0.07, 2.4, K), sec(0.58, 0.9, 0.19, 0.1, 0.1, 2.5, K), sec(0.44, 0.88, 0.215, 0.1, 0.15, 2.6, K), sec(0.3, 0.84, 0.215, 0.08, 0.17, 2.7, K), sec(0.2, 0.8, 0.19, 0.06, 0.15, 2.6, K)], (i, k) => {
    const a = accent(i, k, K);
    return a > 235 && a < 305 ? black : PAINT;
  });
  // Side panels sweeping down to the belly pan.
  both((sd) => {
    skin(b, [sec(0.5, 0.72, 0.012, 0.08, 0.06, 2.6, 10, sd * 0.19), sec(0.42, 0.66, 0.026, 0.15, 0.2, 2.8, 10, sd * 0.195), sec(0.26, 0.56, 0.032, 0.24, 0.28, 3, 10, sd * 0.19), sec(0.08, 0.47, 0.032, 0.26, 0.26, 3, 10, sd * 0.17), sec(-0.08, 0.38, 0.026, 0.2, 0.18, 3, 10, sd * 0.145), sec(-0.2, 0.3, 0.012, 0.1, 0.09, 2.6, 10, sd * 0.12)], (i, k) => (i === 2 && L.near && (k < 2 || k > 7) ? black : i >= 3 ? paintF(0.8) : PAINT));
  });
  skin(b, [sec(0.36, 0.3, 0.05, 0.05, 0.03, 2.4, 10), sec(0.25, 0.25, 0.13, 0.05, 0.05, 2.6, 10), sec(0.02, 0.22, 0.135, 0.05, 0.05, 2.6, 10), sec(-0.2, 0.23, 0.08, 0.04, 0.04, 2.4, 10)], dark);
  // Smoked screen.
  const gl = col('#1a2836');
  skin(b, [sec(0.72, 0.945, 0.05, 0.008, 0.02, 2, 12), sec(0.62, 0.995, 0.105, 0.03, 0.04, 2.2, 12), sec(0.5, 1.045, 0.135, 0.035, 0.08, 2.2, 12), sec(0.42, 1.07, 0.13, 0.03, 0.06, 2.2, 12), sec(0.4, 1.07, 0.11, 0.015, 0.03, 2.2, 12)], gl);
  // Engine block and frame spar.
  b.box([0, 0.46, 0.04], [0.25, 0.3, 0.36], col(ENGINE));
  both((sd) => tube(L, b, [[sd * 0.07, 0.86, 0.34], [sd * 0.145, 0.76, 0.12], [sd * 0.13, 0.52, -0.16]], 0.03, col(STEEL)));
  // Tank and seat; the tail kicks up to a point.
  skin(b, [sec(0.34, 0.88, 0.07, 0.05, 0.06, 2.4, K), sec(0.26, 0.915, 0.14, 0.075, 0.1, 2.5, K), sec(0.12, 0.93, 0.165, 0.08, 0.13, 2.6, K), sec(-0.02, 0.9, 0.14, 0.07, 0.11, 2.6, K), sec(-0.12, 0.855, 0.09, 0.045, 0.07, 2.4, K), sec(-0.15, 0.84, 0.05, 0.02, 0.04, 2.2, K)], PAINT);
  if (L.near) b.cyl([0, 1.006, 0.15], 0.035, 0.014, 'y', dark, 16);
  skin(b, [sec(-0.1, 0.8, 0.09, 0.03, 0.04, 3, K), sec(-0.2, 0.8, 0.135, 0.032, 0.05, 3, K), sec(-0.34, 0.815, 0.135, 0.035, 0.05, 3, K), sec(-0.43, 0.85, 0.11, 0.03, 0.05, 3, K)], col(SEAT));
  skin(b, [sec(-0.12, 0.72, 0.11, 0.06, 0.05, 2.6, K), sec(-0.4, 0.8, 0.125, 0.09, 0.07, 2.6, K), sec(-0.5, 0.86, 0.11, 0.075, 0.06, 2.6, K), sec(-0.72, 0.93, 0.07, 0.04, 0.045, 2.4, K), sec(-0.86, 0.955, 0.03, 0.015, 0.02, 2.2, K)], PAINT);
  tailLamp(L, P, [0, 0.925, -0.85], [0.1, 0.032, 0.05]);
  tube(L, b, [[0, 0.86, -0.7], [0, 0.72, -0.92]], 0.014, black, 1);
  plateOn(L, P, 0.7, -0.94, -0.35);
  indicators(L, b, 0.11, 0.76, -0.88);
  // Swing arm, shock, chain, short exhaust.
  both((sd) => tube(L, b, [[sd * 0.1, 0.42, -0.14], [sd * 0.125, 0.4, -0.4], [sd * 0.125, R, D.zr]], [0.045, 0.038, 0.03], col(STEEL), 2));
  shock(L, b, [0, 0.38, -0.26], [0, 0.68, -0.2], col('#c1121f'), 0.035);
  fender(L, b, R, D.zr, R + 0.045, -0.35, 0.75, 0.085, black);
  tube(L, b, [[-0.08, 0.26, 0.0], [-0.13, 0.25, -0.2], [-0.16, 0.36, -0.36], [-0.175, 0.47, -0.62], [-0.175, 0.475, -0.65]], [0.028, 0.032, 0.05, 0.054, 0.034], col(STEEL), 1);
  strut(P.stand, [0.12, 0.24, -0.08], [0.22, 0.03, -0.16], 0.016, 0.016, black);
  pegs(L, b, D.ride.peg);
  both((sd) => b.box([sd * 0.135, D.ride.peg[1] + 0.03, D.ride.peg[2] + 0.02], [0.012, 0.13, 0.12], col(STEEL)));
  // Fork: gold upside-down legs, clip-ons, twin slanted lamps in the nose.
  forkLegs(L, f, D, 0.105, 0.024, col(STEEL), col(GOLD), 0.87);
  fender(L, f, R, D.zf, R + 0.045, -1.0, 0.75, 0.078, PAINT, 0.05);
  both((sd) => {
    P.lens.add(L.near ? SPH : SPH_FAR, new THREE.Matrix4().compose(new THREE.Vector3(sd * 0.082, 0.862, 0.772), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, sd * 0.62, sd * 0.32)), new THREE.Vector3(0.058, 0.021, 0.02)), col('#cfd6de'));
    if (L.near) P.lens.add(SPH, new THREE.Matrix4().compose(new THREE.Vector3(sd * 0.075, 0.862, 0.785), new THREE.Quaternion(), new THREE.Vector3(0.018, 0.014, 0.014)), col('#fff6dc'));
  });
  if (D.police) {
    // A higher bar, panniers, and a red and a blue lamp on stalks beside the screen.
    bars(L, f, [[0.385, 1.05, 0.27], [0.25, 1.05, 0.34], [0.12, 1.0, 0.4], [0.07, 0.92, 0.42], [0, 0.915, 0.42]], null, 0.014, col(BLACK));
    both((sd) => {
      b.box([sd * 0.24, 0.66, -0.68], [0.17, 0.3, 0.4], PAINT);
      b.box([sd * 0.327, 0.68, -0.68], [0.006, 0.09, 0.4], black);
      strut(b, [sd * 0.17, 0.95, 0.5], [sd * 0.225, 1.0, 0.52], 0.016, 0.016, col(BLACK));
      const lamp = sd > 0 ? P.barRed : P.barBlue;
      lamp.cyl([sd * 0.225, 1.03, 0.52], 0.042, 0.07, 'y', col('#ffffff'), L.seg);
    });
    strut(b, [0, 0.86, -0.66], [0, 1.24, -0.82], 0.016, 0.016, col(BLACK));
    P.barBlue.cyl([0, 1.27, -0.83], 0.045, 0.08, 'y', col('#ffffff'), L.seg);
  } else bars(L, f, [[0.345, 0.9, 0.37], [0.22, 0.91, 0.42], [0.11, 0.9, 0.44], [0, 0.9, 0.43]], null, 0.014, black);
  both((sd) => {
    tube(L, b, [[sd * 0.16, 0.99, 0.56], [sd * 0.27, 1.05, 0.54]], 0.008, black, 1);
    ball(L, b, [sd * 0.31, 1.06, 0.53], [0.06, 0.034, 0.02], black);
    if (L.near) ball(L, b, [sd * 0.31, 1.06, 0.522], [0.052, 0.028, 0.016], col('#8496a8'));
  });
}

function buildCross(L, P, D) {
  const { body: b, fork: f } = P;
  const black = col(BLACK);
  const white = col('#f2f2ee');
  const R = D.wheelR;
  const K = L.near ? 16 : 8;
  // Frame and engine.
  both((sd) => {
    tube(L, b, [[sd * 0.02, 0.98, 0.33], [sd * 0.075, 0.8, 0.2], [sd * 0.1, 0.6, -0.1], [sd * 0.1, 0.42, -0.16]], 0.022, black);
    tube(L, b, [[sd * 0.03, 0.9, 0.35], [sd * 0.07, 0.5, 0.26], [sd * 0.08, 0.3, 0.14], [sd * 0.08, 0.28, -0.1]], 0.017, black);
    tube(L, b, [[sd * 0.08, 0.72, -0.12], [sd * 0.07, 0.85, -0.6]], 0.014, black, 1);
    tube(L, b, [[sd * 0.1, 0.42, -0.14], [sd * 0.1, 0.4, -0.42], [sd * 0.095, R, D.zr]], [0.034, 0.03, 0.024], col(STEEL), 2);
  });
  single(L, b, 0.41, 0.05, 1.02, 0.12);
  shock(L, b, [0, 0.42, -0.2], [0, 0.78, -0.12], col('#e8b923'), 0.036);
  // Tank with radiator shrouds that taper forwards.
  skin(b, [sec(0.24, 0.92, 0.055, 0.05, 0.05, 2.4, K), sec(0.16, 0.93, 0.095, 0.055, 0.1, 2.5, K), sec(0.04, 0.905, 0.1, 0.05, 0.1, 2.5, K), sec(-0.06, 0.89, 0.075, 0.035, 0.06, 2.4, K)], PAINT);
  both((sd) => {
    skin(b, [sec(0.42, 0.72, 0.008, 0.05, 0.03, 2.4, 10, sd * 0.17), sec(0.3, 0.75, 0.02, 0.13, 0.12, 2.6, 10, sd * 0.155), sec(0.14, 0.8, 0.022, 0.13, 0.13, 2.6, 10, sd * 0.125), sec(-0.02, 0.83, 0.012, 0.07, 0.07, 2.4, 10, sd * 0.1)], (i) => (i === 1 && L.near ? white : PAINT));
    // Number panels at the back.
    skin(b, [sec(-0.14, 0.7, 0.008, 0.07, 0.06, 3, 10, sd * 0.105), sec(-0.26, 0.72, 0.014, 0.1, 0.11, 3, 10, sd * 0.115), sec(-0.44, 0.78, 0.008, 0.05, 0.05, 3, 10, sd * 0.11)], white);
  });
  b.box([0, 0.68, -0.22], [0.14, 0.18, 0.2], black);
  // Long, slim, flat seat running up the tank.
  skin(b, [sec(0.12, 0.965, 0.045, 0.018, 0.03, 3, K), sec(0.04, 0.95, 0.07, 0.025, 0.05, 3, K), sec(-0.12, 0.905, 0.092, 0.025, 0.055, 3, K), sec(-0.35, 0.905, 0.095, 0.025, 0.055, 3, K), sec(-0.55, 0.925, 0.075, 0.022, 0.04, 3, K)], col(SEAT));
  // Beak at the back.
  skin(b, [sec(-0.36, 0.84, 0.085, 0.02, 0.025, 3, 10), sec(-0.6, 0.89, 0.095, 0.02, 0.03, 3, 10), sec(-0.85, 0.96, 0.075, 0.014, 0.02, 3, 10), sec(-0.98, 0.99, 0.04, 0.008, 0.01, 2.6, 10)], PAINT);
  tailLamp(L, P, [0, 0.93, -0.93], [0.07, 0.03, 0.03]);
  // High exhaust on the right with a fat silencer.
  tube(L, b, [[-0.03, 0.72, 0.14], [-0.09, 0.62, 0.24], [-0.135, 0.56, 0.1], [-0.13, 0.64, -0.14], [-0.14, 0.72, -0.3]], 0.02, col(STEEL));
  tube(L, b, [[-0.14, 0.71, -0.27], [-0.145, 0.735, -0.34], [-0.15, 0.83, -0.72], [-0.15, 0.837, -0.76]], [0.024, 0.046, 0.046, 0.02], col(STEEL), 1);
  strut(P.stand, [0.11, 0.38, -0.08], [0.2, 0.03, -0.16], 0.016, 0.016, black);
  pegs(L, b, D.ride.peg, col(STEEL));
  // Tall fork with gaiters, high beak fender, number board with a small lamp, braced bars.
  forkLegs(L, f, D, 0.1, 0.022, black, col(GOLD), 1.02);
  skin(f, [sec(1.12, 0.79, 0.03, 0.008, 0.01, 2.6, 10), sec(1.0, 0.815, 0.07, 0.016, 0.02, 3, 10), sec(0.75, 0.84, 0.085, 0.022, 0.03, 3, 10), sec(0.5, 0.82, 0.075, 0.02, 0.03, 3, 10), sec(0.42, 0.79, 0.05, 0.015, 0.02, 3, 10)], PAINT);
  skin(f, [secY(0.88, 0.47, 0.055, 0.012, 0.012, 2.4, 10), secY(0.95, 0.47, 0.095, 0.014, 0.012, 2.8, 10), secY(1.08, 0.43, 0.1, 0.014, 0.012, 2.8, 10), secY(1.14, 0.41, 0.07, 0.012, 0.012, 2.4, 10)], white);
  f.cyl([0, 0.95, 0.485], 0.05, 0.03, 'z', black, L.seg);
  ball(L, P.lens, [0, 0.95, 0.5], [0.043, 0.043, 0.016], col('#cfd6de'));
  bars(L, f, [[0.425, 1.19, 0.25], [0.3, 1.2, 0.285], [0.17, 1.17, 0.31], [0.08, 1.07, 0.32], [0, 1.065, 0.32]], null, 0.0135, col(DARK));
  tube(L, f, [[0.17, 1.165, 0.31], [-0.17, 1.165, 0.31]], 0.009, col(DARK), 1);
  tube(L, f, [[0.08, 1.168, 0.312], [-0.08, 1.168, 0.312]], 0.026, PAINT, 1);
  // Hand guards.
  both((sd) => tube(L, f, [[sd * 0.43, 1.19, 0.28], [sd * 0.4, 1.17, 0.345], [sd * 0.27, 1.165, 0.36]], [0.012, 0.024, 0.014], PAINT));
}

// --------------------------------------------------------------------------- assembly

const T_CACHE = new Map();

/** What the rest of the game needs to know of a bike (metres, its own frame). */
function infoOf(D) {
  const [hy, hz] = D.head;
  const L = D.zf - D.zr + D.wheelR * 2;
  const seatY = D.seatTop - 0.42; // (the seated hips are 0.53 above the seat origin)
  return {
    L,
    W: D.W,
    H: D.H,
    wheelR: D.wheelR,
    wheelW: D.wheelW,
    wheelKind: D.kind,
    wheels: [
      { x: 0, z: D.zf, front: true, w: D.wheelW, r: D.wheelR },
      { x: 0, z: D.zr, front: false, w: D.rearW, r: D.wheelR * (D.kind === 'knob' ? 0.965 : 1) },
    ],
    hinge: [0, 0],
    seat: [0, seatY, D.seatZ],
    sitLow: 0,
    doorStand: [0.72, D.seatZ + 0.1],
    doorFoot: [0.56, D.seatZ + 0.1],
    doorLen: 0,
    front: D.zf + D.wheelR,
    rear: D.zr - D.wheelR,
    yBase: 0.2,
    head: [hy, hz],
    lamps: D.lamps,
    carry: D.carry,
    axis: [0, Math.cos(D.rake), -Math.sin(D.rake)],
    ride: { ...D.ride, seatTop: D.seatTop },
  };
}

/**
 * Where things are on the modelled bikes, if not where the simple ones have them. (Wheels, steering head and rake
 * come from the model's own file.) plate: [y, z, tilt]; carry: middle of a box on the tail, [y, z].
 */
const REAL = {
  parvaneh: { seatTop: 0.77, lamps: [[0.955, 0.47], [0.67, -0.87]], plate: [0.352, -0.943, 0.24], carry: [0.985, -0.87], ride: { grip: [0.3, 0.99, 0.19], peg: [0.11, 0.275, 0.2] } },
  sahra: { seatTop: 0.885, lamps: [[0.99, 0.5], [0.93, -1.06]], plate: [0.745, -1.06, 0.44], carry: [1.13, -0.88], ride: { grip: [0.345, 1.12, 0.165], peg: [0.2, 0.345, -0.085] } },
  gasht: { seatTop: 0.885, seatZ: -0.14, lamps: [[0.99, 0.5], [0.93, -1.06]], plate: [0.745, -1.06, 0.44], ride: { lean: 0.26, grip: [0.345, 1.12, 0.165], peg: [0.2, 0.345, -0.085], knee: 0.24 } },
  tondbad: { seatTop: 0.85, seatZ: -0.27, lamps: [[0.86, 0.78], [0.95, -0.72]], plate: [0.735, -0.88, 0.42], carry: [1.23, -0.76], ride: { grip: [0.285, 0.94, 0.385], peg: [0.185, 0.41, -0.262] } },
};

/** A definition with what the model's file and the list above say. */
function realOf(model, pack) {
  const D = BIKE_DEFS[model];
  const M = REAL[model] || {};
  const { front, rear } = pack.wheels;
  return { ...D, ...M, ride: { ...D.ride, ...M.ride }, zf: front.z, zr: rear.z, wheelR: front.r, wheelW: front.w, rearW: rear.w, head: pack.info.head, rake: pack.info.rake };
}

/** The number plate's place on a modelled bike: [y, z, tilt]. */
const platesOf = (D) => D.plate && [{ y: D.plate[0], z: D.plate[1], f: -1, tilt: D.plate[2], w: 0.2, h: 0.15 }];

function template(model) {
  let T = T_CACHE.get(model);
  if (T) return T;
  const D = BIKE_DEFS[model];
  const pack = packed(model);
  if (pack) {
    // (Its far body has the bars straight, as one mesh with the rest.)
    const R = realOf(model, pack);
    T = { ...packBike(pack), far: packFar(pack), info: { ...infoOf(R), wheelKind: pack.name, modelled: true, fixedLamp: !!pack.info.fixed, plates: platesOf(R) } };
    ['front', 'rear'].forEach((k, i) => Object.assign(T.info.wheels[i], { z: pack.wheels[k].z, w: pack.wheels[k].w, r: pack.wheels[k].r, kind: i ? `${pack.name}~r` : pack.name }));
    T_CACHE.set(model, T);
    return T;
  }
  const make = (near) => {
    const L = { near, tube: near ? 9 : 4, seg: near ? 18 : 7 };
    const P = { body: new Geo(), fork: new Geo(), lens: new Geo(), brake: new Geo(), stand: new Geo(), barRed: new Geo(), barBlue: new Geo() };
    D.build(L, P, D);
    return P;
  };
  const N = make(true);
  const F = make(false);
  const [hy, hz] = D.head;
  // The front end turns about the head: its meshes are stored relative to it.
  const local = (g) => {
    for (let i = 0; i < g.pos.length; i += 3) {
      g.pos[i + 1] -= hy;
      g.pos[i + 2] -= hz;
    }
    return finalize(g);
  };
  const info = { ...infoOf(D), plates: N.body.plates };
  T = {
    body: finalize(N.body),
    fork: local(N.fork),
    lens: local(N.lens),
    brake: finalize(N.brake),
    stand: finalize(N.stand),
    barred: D.police ? finalize(N.barRed) : null,
    barblue: D.police ? finalize(N.barBlue) : null,
    far: mergeFlat([finalize(F.body), finalize(F.fork), finalize(F.lens)]),
    info,
  };
  T_CACHE.set(model, T);
  return T;
}

/** A motorcycle's parts in a colour: the paint is on the body and on what turns with the bars. */
export const paintBike = (skin, c) => ({ ...skin, body: painted(skin.body, c), fork: painted(skin.fork, c) });

/** Geometries for a motorcycle in a paint colour (cached with the cars'). */
export function getBikeGeometry(model, paint) {
  const key = `${model}|${paint}`;
  if (GEO_CACHE.has(key)) return GEO_CACHE.get(key);
  const T = template(model);
  const c = col(paint);
  const out = { ...paintBike(T, c), far: painted(T.far, c) };
  GEO_CACHE.set(key, out);
  return out;
}

export const bikeInfo = (model) => template(model).info;

export function warmBikeModels() {
  for (const m of Object.keys(BIKE_DEFS)) template(m);
}
