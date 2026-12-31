import { col } from './MeshBuilder.js';
import { makeOBB, makeCircle } from '../physics/Collision.js';
import { CURB, SQUARE_PATHS } from './CityLayout.js';
import { SQUARE, SQUARE_ZEBRAS, SQUARE_ARMS, sqPoint, sqRay, sqTangent, sqRate } from './SquareLayout.js';

// The heart of «تهران»: the ring road and the green island of the square, and the white tower on
// its four curved legs. Everything is computed from the outlines below; there is no model file.

const TAU = Math.PI * 2;
const X0 = SQUARE.x;
const Z0 = SQUARE.z;

// ------------------------------------------------------------------ the ring road

export function buildSquareRoad(city) {
  const white = col('#f2f2ee');
  const S = SQUARE;
  const mouth = 11.5; // half-width of an opening in the outer kerb (metres)
  const nearArm = (t, pad = 0) =>
    SQUARE_ARMS.some((a) => {
      const [x, z] = sqPoint(t);
      const [ax, az] = sqPoint(a.t);
      return Math.hypot(x - ax, z - az) < mouth + pad;
    });
  const zebra = (t, pad) => SQUARE_ZEBRAS.some((k) => Math.abs(Math.atan2(Math.sin(t - k), Math.cos(t - k))) * sqRate(k, 8) < pad);
  // A band of paint along the oval between insets i0 < i1.
  const band = (M, t0, t1, i0, i1, c, y = 0.012) => {
    const [a, b, d, e] = [sqPoint(t0, i0), sqPoint(t1, i0), sqPoint(t1, i1), sqPoint(t0, i1)];
    M.quad([a[0], y, a[1]], [b[0], y, b[1]], [d[0], y, d[1]], [e[0], y, e[1]], c);
  };
  for (let q = 0; q < 4; q++) {
    const tA = (q * TAU) / 4;
    const pts = [sqPoint(tA), sqPoint(tA + TAU / 4)];
    const box = [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.max(pts[0][0], pts[1][0]), Math.max(pts[0][1], pts[1][1])];
    city.geoJob(box, () => {
      const M = city.markings;
      const n = 56;
      for (let i = 0; i < n; i++) {
        const t0 = tA + (TAU / 4) * (i / n);
        const t1 = tA + (TAU / 4) * ((i + 1) / n);
        const tm = (t0 + t1) / 2;
        if (zebra(tm, 4.2)) continue;
        if (!nearArm(tm)) band(M, t0, t1, 0.5, 0.65, white);
        band(M, t0, t1, S.w - 0.65, S.w - 0.5, col('#f0b93a'));
        if (i % 2 === 0) for (const k of [5.2, 9.6]) band(M, t0, t1, k - 0.07, k + 0.07, white);
      }
      // Zebra crossing in the middle of the quarter, and a stop bar before it.
      const tz = SQUARE_ZEBRAS[q];
      const [dx, dz] = sqTangent(tz, 8);
      for (let k = 0.7; k < S.w - 0.6; k += 1.15) {
        const [x, z] = sqPoint(tz, k + 0.3);
        M.box(x, 0.006, z, 0.6, 0.014, 3.2, white, { sides: false, rotY: Math.atan2(dx, dz) });
      }
      const tb = tz - 3.4 / sqRate(tz, 8);
      band(M, tb - 0.4 / sqRate(tz, 8), tb, 0.6, S.w - 0.6, white);
      // Arrows in the lanes, half-way between the crossing and each mouth.
      for (const t of [tA + 0.42, tA + TAU / 4 - 0.42]) {
        for (const k of S.lanes) {
          const [x, z] = sqPoint(t, k);
          const [ax, az] = sqTangent(t, k);
          const a = Math.atan2(ax, az);
          M.box(x, 0.006, z, 0.16, 0.014, 2.2, white, { sides: false, rotY: a });
          const tip = [x + ax * 2.1, 0.013, z + az * 2.1];
          const l = [x + ax * 1.0 + az * 0.42, 0.013, z + az * 1.0 - ax * 0.42];
          const r = [x + ax * 1.0 - az * 0.42, 0.013, z + az * 1.0 + ax * 0.42];
          M.tri(l, tip, r, white);
          M.tri(r, tip, l, white);
        }
      }
    });
  }
}

// ------------------------------------------------------------------ the island

/** Distance from the centre to the island's kerb in direction a (radians, x/z plane). */
const reach = (a) => 1 / Math.hypot(Math.cos(a) / (SQUARE.a - SQUARE.w), Math.sin(a) / (SQUARE.b - SQUARE.w));
const DIAG = Math.atan2(SQUARE.b, SQUARE.a);
const GRASS = CURB + 0.03;

export function buildIsland(city) {
  const P = SQUARE_PATHS;
  const box = [X0 - SQUARE.a + SQUARE.w, Z0 - SQUARE.b + SQUARE.w, X0 + SQUARE.a - SQUARE.w, Z0 + SQUARE.b - SQUARE.w];
  city.geoJob(box, () => {
    const n = 96;
    city.ovalCurb(0, TAU, SQUARE.w, n, false, col('#cfc8ba'));
    const rim = [];
    for (let i = 0; i < n; i++) rim.push(sqPoint((i / n) * TAU, SQUARE.w));
    city.paver.poly(rim, CURB, col('#d3cabb'), 4);
    // Two-tone kerb stones.
    for (let i = 0; i < n; i++) {
      const [a, b] = [sqPoint((i / n) * TAU, SQUARE.w), sqPoint(((i + 1) / n) * TAU, SQUARE.w)];
      const [d, e] = [sqPoint(((i + 1) / n) * TAU, SQUARE.w + 0.35), sqPoint((i / n) * TAU, SQUARE.w + 0.35)];
      const y = CURB + 0.004;
      city.markings.quad([a[0], y, a[1]], [b[0], y, b[1]], [d[0], y, d[1]], [e[0], y, e[1]], col(i % 2 ? '#f2f0ea' : '#3f7d5a'));
    }
    // Paler stone round the tower, with rays and rings of darker slabs.
    city.markings.ring(X0, Z0, 0, P.plaza, CURB + 0.005, col('#e4ddd0'), 64);
    for (const r of [33.5, 40.2]) city.markings.ring(X0, Z0, r, r + 0.6, CURB + 0.009, col('#8fa9a6'), 64);
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * TAU;
      city.markings.box(X0 + Math.cos(a) * 37.2, CURB + 0.004, Z0 + Math.sin(a) * 37.2, 6.2, 0.01, 0.35, col('#b9c4bd'), { sides: false, rotY: -a });
    }
    lawns(city, P);
  });
  city.job(box, () => furnishIsland(city, P), 45045);
}

/** Lawns between the walks: the same shapes as `squareLawn` in CityLayout. */
function lawns(city, P) {
  const G = city.ground;
  const c = col('#528c3e');
  const edge = col('#d9d2c3');
  const steps = 26;
  const lines = [[0, P.axisHalf], [DIAG, P.diagHalf], [Math.PI / 2, P.axisHalf]];
  for (let q = 0; q < 4; q++) {
    for (let s = 0; s < 2; s++) {
      const [a0, h0] = lines[s];
      const [a1, h1] = lines[s + 1];
      for (const [near, far] of [[() => P.plaza, (a) => reach(a) - P.loop - P.loopHalf], [(a) => reach(a) - P.loop + P.loopHalf, (a) => reach(a) - P.rim]]) {
        let prev = null;
        for (let i = 0; i <= steps; i++) {
          const a = a0 + ((a1 - a0) * i) / steps;
          const r1 = far(a);
          const r0 = Math.min(r1, Math.max(near(a), h0 / Math.max(1e-4, Math.sin(a - a0)), h1 / Math.max(1e-4, Math.sin(a1 - a))));
          // Mirror the first quarter into the others.
          const sx = q === 0 || q === 3 ? 1 : -1;
          const sz = q < 2 ? 1 : -1;
          const at = (r) => [X0 + sx * Math.cos(a) * r, Z0 + sz * Math.sin(a) * r];
          const cur = { p: at(r0), q: at(r1), open: r1 - r0 > 0.05 };
          if (prev && (prev.open || cur.open)) {
            G.poly([prev.p, prev.q, cur.q, cur.p], GRASS, c, 6);
            for (const [u, v] of [[prev.p, cur.p], [prev.q, cur.q]]) {
              // A low stone edging round the grass.
              const m = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2];
              const l = Math.hypot(v[0] - u[0], v[1] - u[1]);
              if (l > 0.05) city.markings.box(m[0], CURB + 0.04, m[1], l + 0.05, 0.08, 0.14, edge, { rotY: -Math.atan2(v[1] - u[1], v[0] - u[0]) });
            }
          }
          prev = cur;
        }
      }
    }
  }
}

function furnishIsland(city, P) {
  const C = city.chunk(X0, Z0);
  const D = C.details;
  const r = city.rng;
  const stone = col('#e9e2d6');
  // Two long pools on the axis, with a row of jets in each.
  for (const s of [-1, 1]) {
    const x0 = 46;
    const x1 = 74;
    const cx = X0 + (s * (x0 + x1)) / 2;
    const len = x1 - x0;
    D.box(cx, CURB + 0.24, Z0, len, 0.48, 5.4, stone);
    D.box(cx, CURB + 0.485, Z0, len - 0.9, 0.02, 4.5, col('#2aa7b8'));
    for (let i = 0; i < 7; i++) {
      const x = cx + ((i - 3) * (len - 4)) / 6;
      const h = 1.5 + (3 - Math.abs(i - 3)) * 0.55;
      D.cylinder(x, CURB + 0.48, Z0, 0.03, 0.14, h, 6, col('#d9f3f6'));
      for (const dz of [-1.5, 1.5]) D.cylinder(x + 1.6, CURB + 0.48, Z0 + dz, 0.02, 0.09, 0.8, 5, col('#d9f3f6'));
      C.neon.box(x, CURB + 0.5, Z0, 0.7, 0.03, 0.7, col('#58e6ff'));
    }
    city.lightSpots.push([cx, CURB + 0.6, Z0, 2.2, 0.35, 1.0, 1.2]);
    city.physics.addStatic(makeOBB(cx, Z0, len / 2, 2.7, 0, CURB, CURB + 0.5, 'fountain'));
    for (const dz of [-4.4, 4.4]) {
      for (const dx of [-9, 0, 9]) city.props.add('bench', cx + dx, Z0 + dz, dz < 0 ? 0 : Math.PI);
    }
    for (let i = 0; i < 6; i++) for (const dz of [-8.3, 8.3]) city.props.add('cypress', X0 + s * (47 + i * 5.6), Z0 + dz, i, { scale: 0.95 + (i % 3) * 0.05 });
  }
  // Flower beds: rings of colour in the lawns beside the diagonals.
  const petals = ['#ff5d8f', '#ffd23f', '#ffffff', '#e2452f'];
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (const [a, d] of [[DIAG - 0.3, 8.8], [DIAG + 0.42, 8.8], [DIAG + 0.24, 27], [DIAG - 0.2, 27]]) {
      const R = reach(a) - d;
      if (R < P.plaza + 3) continue;
      const x = X0 + sx * Math.cos(a) * R;
      const z = Z0 + sz * Math.sin(a) * R;
      for (let i = 0; i < 18; i++) {
        const b = (i / 18) * TAU;
        const rr = i % 2 ? 1.5 : 2.1;
        const [u, w] = [x + Math.cos(b) * rr, z + Math.sin(b) * rr];
        // (From afar a low patch of colour, close up plants with their blossoms.)
        D.box(u, GRASS + 0.06, w, 0.34, 0.14, 0.34, col('#2f6b34'), { rotY: b, topColor: col(petals[i % petals.length]).clone().lerp(col('#2f6b34'), 0.4) });
        city.props.add('flowers', u, w, b, { y: GRASS, noCollider: true, scale: 1.15, color: petals[i % petals.length] });
      }
      city.props.add('bush', x, z, a, { scale: 0.8 });
    }
  }
  // Trees scattered on the grass, thicker towards the road.
  const lawn = (x, z, pad) => {
    const dx = x - X0;
    const dz = z - Z0;
    const a = Math.atan2(Math.abs(dz), Math.abs(dx));
    const R = Math.hypot(dx, dz);
    const d = reach(a) - R;
    if (d < P.rim + pad || R < P.plaza + pad || Math.abs(d - P.loop) < P.loopHalf + pad) return false;
    if (Math.abs(dx) < P.axisHalf + pad || Math.abs(dz) < P.axisHalf + 3) return false;
    return R * Math.abs(Math.sin(a - DIAG)) > P.diagHalf + pad;
  };
  const placed = [];
  for (let i = 0; i < 420 && placed.length < 74; i++) {
    const a = r.range(0, TAU);
    const [ex, ez] = sqRay(a, SQUARE.w + P.rim);
    const k = Math.sqrt(r.range(0.2, 1));
    const x = X0 + (ex - X0) * k;
    const z = Z0 + (ez - Z0) * k;
    if (!lawn(x, z, 1.2) || placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5.4)) continue;
    placed.push([x, z]);
    const u = r.next();
    city.props.add(u < 0.62 ? 'tree' : u < 0.82 ? 'cypress' : 'bush', x, z, a, { scale: r.range(0.85, 1.2) });
  }
  // Lamps along the oval walk and round the plaza, benches facing the tower.
  for (let i = 0; i < 20; i++) {
    const t = ((i + 0.5) / 20) * TAU;
    const [x, z] = sqRay(t, SQUARE.w + P.loop + (i % 2 ? 2.4 : -2.4));
    const a = Math.atan2(X0 - x, Z0 - z) + (i % 2 ? Math.PI : 0);
    if (Math.abs(z - Z0) > P.axisHalf + 1) city.props.add('lamp', x, z, a);
    const b = ((i + 0.5) / 20) * TAU;
    const bx = X0 + Math.cos(b) * 39.3;
    const bz = Z0 + Math.sin(b) * 39.3;
    if (Math.abs(bz - Z0) > 9 && Math.abs(bx - X0) > 6) city.props.add('bench', bx, bz, Math.atan2(X0 - bx, Z0 - bz));
  }
  for (let i = 0; i < 8; i++) {
    const [x, z] = sqRay(((i + 0.5) / 8) * TAU + 0.12, SQUARE.w + 1);
    city.props.add('bin', x, z, 0);
  }
  // The name of the square, on a low wall at the east and west ends.
  for (const s of [-1, 1]) {
    const x = X0 + s * 88;
    D.box(x, CURB + 0.8, Z0, 0.8, 1.6, 8.4, col('#f1ece1'));
    D.box(x, CURB + 0.12, Z0, 1.4, 0.24, 9, col('#c9c0b0'));
    for (const k of [-1, 1]) city.sign(x + k * 0.43, CURB + 0.85, Z0, k, 0, 'fa_azadi', 1.1, 7.6);
    city.physics.addStatic(makeOBB(x, Z0, 0.4, 4.2, 0, CURB, CURB + 1.6, 'static'));
  }
}

// ------------------------------------------------------------------ the tower

export const TOWER = { h: 45, main: { half: 11.5, top: 23 }, side: { half: 7.5, top: 13.5 }, frame: { half: 13.6, top: 37 } };

const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** Piecewise smooth curve through [h, value] pairs. */
function curve(keys) {
  return (h) => {
    let i = 0;
    while (i < keys.length - 2 && h > keys[i + 1][0]) i++;
    const [h0, v0] = keys[i];
    const [h1, v1] = keys[i + 1];
    const m = (k) => {
      const a = keys[Math.max(0, k - 1)];
      const b = keys[Math.min(keys.length - 1, k + 1)];
      return (b[1] - a[1]) / (b[0] - a[0]);
    };
    const d = h1 - h0;
    const u = Math.min(1, Math.max(0, (h - h0) / d));
    const u2 = u * u;
    const u3 = u2 * u;
    return v0 * (2 * u3 - 3 * u2 + 1) + m(i) * d * (u3 - 2 * u2 + u) + v1 * (3 * u2 - 2 * u3) + m(i + 1) * d * (u3 - u2);
  };
}

// Half-widths of the outline at height h: across the great arch (long side), and along it.
const outW = curve([[0, 29.5], [5, 23.6], [10, 19.2], [15, 16], [20, 13.6], [25, 12], [30, 11], [36, 10.5], [41, 10.6], [45, 11.2]]);
const outD = curve([[0, 20.5], [5, 16.2], [10, 13.2], [15, 11], [20, 9.6], [25, 8.8], [30, 8.3], [36, 8], [41, 8.05], [45, 8.5]]);
const arch = (h) => (h >= TOWER.main.top ? 0 : TOWER.main.half * Math.sqrt(1 - h / TOWER.main.top));
const sideArch = (h) => (h >= TOWER.side.top ? 0 : TOWER.side.half * Math.pow(1 - h / TOWER.side.top, 0.55));
const frame = (h) => (h >= TOWER.frame.top ? 0 : TOWER.frame.half * (1 - Math.pow(h / TOWER.frame.top, 1.75)));
const RECESS = 1.1;

const LEVELS = [0, 0.8, 2, 3.4, 5, 6.7, 8.4, 10, 11.4, 12.5, 13.2, 13.5, 15, 16.7, 18.4, 20, 21.3, 22.2, 22.75, 23, 24.6, 26.4, 28.2, 30, 31.8, 33.4, 34.8, 36, 37, 38.6, 40.4];
const TOP = 45;

const WHITE = '#f3f0e8';
const CREAM = '#ddd6c7';
const TURQ = '#2fa3a8';
const DEEP = '#1b6f86';

export function buildTower(city) {
  const reachR = 30;
  // In six pieces, so that no single step of the streaming takes long.
  for (let k = 0; k < 6; k++) city.job([X0 - reachR, Z0 - reachR, X0 + reachR, Z0 + reachR], () => tower(city, k));
  city.landmarks.push({ x: X0, y: TOWER.h, z: Z0, kind: 'azadi' });
}

function tower(city, part) {
  const M = city.chunk(X0, Z0).marble;
  const y0 = CURB;
  // Local (x across the great arch, z along it) to the world: the arch looks east and west.
  const W = (x, y, z) => [X0 + z, y0 + y, Z0 - x];
  /**
   * A curved sheet: P(i, j) -> local [x, y, z], i = 0..nu across, j = 0..nv up. `out` is a local
   * direction on its visible side; col(i, j) its colour; `lit` how strongly the floodlights reach it.
   */
  const sheet = (nu, nv, P, out, color, lit = 1, uvOf = null) => {
    const p = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(P(i, j));
    const at = (i, j) => p[i + j * (nu + 1)];
    const wrap = (x) => [x[2], x[1], -x[0]]; // local direction to world
    const o = wrap(out);
    for (let i = 0; i < nu; i++) {
      // Normals of the strip between columns i and i + 1, smooth going up.
      const N = [];
      for (let j = 0; j <= nv; j++) {
        const a = W(...at(i, Math.max(0, j - 1)));
        const b = W(...at(i, Math.min(nv, j + 1)));
        const l = W(...at(i, j));
        const rr = W(...at(i + 1, j));
        let u = [rr[0] - l[0], rr[1] - l[1], rr[2] - l[2]];
        if (Math.hypot(...u) < 1e-4) {
          const jj = j === nv ? j - 1 : j + 1;
          const l2 = W(...at(i, jj));
          const r2 = W(...at(i + 1, jj));
          u = [r2[0] - l2[0], r2[1] - l2[1], r2[2] - l2[2]];
        }
        const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const l3 = Math.hypot(...n) || 1;
        n = n.map((k) => k / l3);
        if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = n.map((k) => -k);
        N.push(n);
      }
      for (let j = 0; j < nv; j++) {
        const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        const w = q.map((k) => W(...k));
        const nn = [N[j], N[j], N[j + 1], N[j + 1]];
        const e1 = [w[1][0] - w[0][0], w[1][1] - w[0][1], w[1][2] - w[0][2]];
        const e2 = [w[3][0] - w[0][0], w[3][1] - w[0][1], w[3][2] - w[0][2]];
        const e3 = [w[2][0] - w[0][0], w[2][1] - w[0][1], w[2][2] - w[0][2]];
        const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const c1 = cr(e1, e3);
        const c2 = cr(e3, e2);
        const ccw = (c1[0] + c2[0]) * o[0] + (c1[1] + c2[1]) * o[1] + (c1[2] + c2[2]) * o[2] > 0;
        const cc = color(i, j);
        const uv = q.map((k) => (uvOf ? uvOf(k) : Math.abs(out[2]) > Math.abs(out[0]) ? [k[0] / 4, k[1] / 4] : [k[2] / 4, k[1] / 4]));
        const li = typeof lit === 'function' ? lit(i, j) : lit;
        const glow = q.map((k) => ({ glow: li * (0.2 + 0.85 * Math.exp(-k[1] / 13) + 0.22 * smooth(33, 42, k[1])) }));
        for (const t of ccw ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) M._vert(w[t], nn[t], cc, uv[t], glow[t]);
      }
    }
  };
  const white = col(WHITE);
  const cream = col(CREAM);
  const turq = col(TURQ);
  const deep = col(DEEP);

  // Fluted front and back: ribs that rise from the feet and close in towards the top.
  const RIBS = 6;
  const cols = []; // [share of the width, depth of the groove]
  for (let k = 0; k < RIBS; k++) {
    cols.push([(k + 0.0) / RIBS, 0], [(k + 0.62) / RIBS, 0], [(k + 0.7) / RIBS, 0.34], [(k + 0.92) / RIBS, 0.34]);
  }
  cols.push([1, 0]);
  const H = [...LEVELS];
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      if (part !== (sx > 0 ? 1 : 0) + (sz > 0 ? 2 : 0)) continue;
      const x = (u, h) => {
        const f = frame(h);
        return f + (outW(h) - f) * u;
      };
      sheet(
        cols.length - 1,
        H.length - 1,
        (i, j) => [sx * x(cols[i][0], H[j]), H[j], sz * (outD(H[j]) - cols[i][1])],
        [0, 0.15, sz],
        (i) => (i % 4 === 2 ? cream : white),
        (i) => [1, 0.62, 0.4, 0.62][i % 4],
      );
      // The step back to the panel round the arch, and the panel itself: turquoise lattice.
      const HF = [];
      for (let h = 0; h < TOWER.frame.top; h += 0.92) HF.push(h);
      HF.push(TOWER.frame.top);
      sheet(1, HF.length - 1, (i, j) => [sx * frame(HF[j]), HF[j], sz * (outD(HF[j]) - i * RECESS)], [-sx, 0, 0], () => cream, 0.9);
      const nu = 4;
      sheet(
        nu,
        HF.length - 1,
        (i, j) => {
          const a = Math.min(arch(HF[j]), frame(HF[j]));
          return [sx * (a + (frame(HF[j]) - a) * (i / nu)), HF[j], sz * (outD(HF[j]) - RECESS)];
        },
        [0, 0, sz],
        (i, j) => (HF[j] < 1.8 ? white : (i + j) % 2 ? turq : (i * 3 + j) % 4 === 0 ? deep : white),
        1.15,
      );
    }
  }
  // Raised white ribs on the panel above the arch, fanning up to its point.
  for (const sz of part === 4 ? [-1, 1] : []) {
    for (const u of [-0.66, -0.33, 0, 0.33, 0.66]) {
      const hs = [];
      for (let h = TOWER.main.top + 0.4; h < TOWER.frame.top - 0.5; h += 1.6) hs.push(h);
      const cx = (h) => u * frame(h);
      sheet(1, hs.length - 1, (i, j) => [cx(hs[j]) + (i - 0.5) * 0.34, hs[j], sz * (outD(hs[j]) - RECESS + 0.32)], [0, 0, sz], () => white, 1.1);
      for (const s of [-1, 1]) sheet(1, hs.length - 1, (i, j) => [cx(hs[j]) + s * 0.17, hs[j], sz * (outD(hs[j]) - RECESS + 0.32 * i)], [s, 0, 0], () => cream, 0.9);
    }
  }
  // The two ends, over the lower arches.
  const endCols = [];
  for (let k = 0; k < 4; k++) endCols.push([k / 4, 0], [(k + 0.6) / 4, 0], [(k + 0.7) / 4, 0.3], [(k + 0.9) / 4, 0.3]);
  endCols.push([1, 0]);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      if (part !== (sx > 0 ? 1 : 0) + (sz > 0 ? 2 : 0)) continue;
      const rim = (h) => sideArch(h);
      sheet(
        endCols.length - 1,
        H.length - 1,
        (i, j) => {
          const b = rim(H[j]);
          return [sx * (outW(H[j]) - endCols[i][1]), H[j], sz * (b + (outD(H[j]) - b) * endCols[i][0])];
        },
        [sx, 0.15, 0],
        (i) => (i % 4 === 2 ? cream : white),
        (i) => [0.72, 0.45, 0.28, 0.45][i % 4],
      );
      // Inside the lower arch.
      const hs = H.filter((h) => h <= TOWER.side.top);
      sheet(
        4,
        hs.length - 1,
        (i, j) => {
          const a = arch(hs[j]);
          return [sx * (a + (outW(hs[j]) - a) * (i / 4)), hs[j], sz * sideArch(hs[j])];
        },
        [0, 0, -sz],
        (i) => (i === 1 || i === 2 ? cream : white),
        1.2,
      );
    }
  }
  // Inside the great arch: ribs of stone and turquoise right through.
  const N = 12;
  for (const sx of part === 4 ? [-1, 1] : []) {
    for (const [from, to] of [[0, TOWER.side.top], [TOWER.side.top, TOWER.main.top]]) {
      const hs = H.filter((h) => h >= from && h <= to);
      for (const sz of [-1, 1]) {
        sheet(
          N / 2,
          hs.length - 1,
          (i, j) => {
            const b = sideArch(hs[j]);
            return [sx * arch(hs[j]), hs[j], sz * (b + (outD(hs[j]) - RECESS - b) * (i / (N / 2)))];
          },
          [-sx, -0.35, 0],
          (i, j) => (from > 0 && i % 2 === 0 && j % 2 ? turq : i % 2 ? cream : white),
          1.35,
        );
      }
    }
  }
  if (part !== 5) return;
  // The head of the tower: a cornice, a band of windows, the flat roof.
  const top = LEVELS[LEVELS.length - 1];
  const rows = [top, top + 0.35, top + 0.36, 43.4, 43.41, TOP];
  const swell = [0.35, 0.35, 0, 0, 0.45, 0.45];
  for (const [axis, half, other] of [['z', outD, outW], ['x', outW, outD]]) {
    const n = 14;
    for (const s of [-1, 1]) {
      sheet(
        n,
        rows.length - 1,
        (i, j) => {
          const u = -1 + (2 * i) / n;
          const o = (other(rows[j]) + swell[j]) * u;
          const f = s * (half(rows[j]) + swell[j]);
          return axis === 'z' ? [o, rows[j], f] : [f, rows[j], o];
        },
        axis === 'z' ? [0, 0, s] : [s, 0, 0],
        (i, j) => (j === 2 && i % 2 ? col('#27424c') : white),
        0.9,
      );
    }
  }
  const rw = outW(TOP) + 0.45;
  const rd = outD(TOP) + 0.45;
  sheet(1, 1, (i, j) => [i ? rw : -rw, TOP, j ? rd : -rd], [0, 1, 0], () => cream, 0.2, (k) => [k[0] / 4, k[2] / 4]);
  // Ledge under the cornice.
  for (const s of [-1, 1]) {
    sheet(1, 1, (i, j) => [i ? outW(top) + 0.35 : -outW(top) - 0.35, top, s * (outD(top) + j * 0.35)], [0, -1, 0], () => cream, 0.8, (k) => [k[0] / 4, k[2] / 4]);
    sheet(1, 1, (i, j) => [s * (outW(top) + j * 0.35), top, i ? outD(top) : -outD(top)], [0, -1, 0], () => cream, 0.8, (k) => [k[0] / 4, k[2] / 4]);
  }
  const D = city.chunk(X0, Z0).details;
  const N2 = city.chunk(X0, Z0).neon;
  D.cylinder(X0, y0 + TOP, Z0, 1.4, 2.2, 1.2, 12, col('#cfd8d6'));
  D.cylinder(X0, y0 + TOP + 1.2, Z0, 0.05, 0.08, 4, 5, col('#8a9298'));
  N2.box(X0, y0 + TOP + 5.2, Z0, 0.22, 0.22, 0.22, col('#ff4030'));

  // Floodlights at the feet, aimed up the walls.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (const [lx, lz] of [[21, 23.2], [31.6, 13]]) {
        const [x, , z] = W(sx * lx, 0, sz * lz);
        D.box(x, y0 + 0.22, z, 0.9, 0.44, 0.9, col('#33383f'));
        N2.box(x, y0 + 0.45, z, 0.66, 0.04, 0.66, col('#fff0cf'));
        city.physics.addStatic(makeCircle(x, z, 0.5, CURB, CURB + 0.45, 'prop'));
        city.lightSpots.push([x, y0 + 0.6, z, 1.6, 1.3, 1.15, 0.85]);
      }
    }
  }
  // Colliders: the four legs, slice by slice; one block above both arches.
  const slices = [0, 1.6, 3.4, 5.6, 8.2, 11, 13.5, 17, 20.5, 23];
  for (let k = 0; k < slices.length - 1; k++) {
    const h0 = slices[k];
    const h1 = slices[k + 1];
    const w = outW(h0 + (h1 - h0) * 0.35);
    const d = outD(h0 + (h1 - h0) * 0.35);
    const a = arch(h0 + (h1 - h0) * 0.6);
    const b = sideArch(h0 + (h1 - h0) * 0.6);
    for (const sx of [-1, 1]) {
      const add = (z0, z1) => {
        const [x, , z] = W((sx * (a + w)) / 2, 0, (z0 + z1) / 2);
        city.physics.addStatic(makeOBB(x, z, (z1 - z0) / 2, (w - a) / 2, 0, h0 ? CURB + h0 : -0.5, CURB + h1, 'building'));
      };
      if (b > 0.4) {
        add(b, d);
        add(-d, -b);
      } else add(-d, d);
    }
  }
  city.physics.addStatic(makeOBB(X0, Z0, outD(26), outW(26), 0, CURB + 23, CURB + TOP, 'building'));
}
