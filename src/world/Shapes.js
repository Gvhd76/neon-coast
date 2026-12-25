import { col } from './MeshBuilder.js';
import { atlasRect } from './Textures.js';

// Curved and slanted pieces for the well-known buildings (Landmarks.js): domes, minarets, arches,
// slabs. `M` is a mesh builder; on those of stone (`marble`, `tall`) `glow` is how strongly the
// floodlights of the night reach a piece.

const colour = (c) => (typeof c === 'string' ? col(c) : c);

/** Everything `fn` adds to the builder M gets the floodlight g. */
export function glowing(M, g, fn) {
  const n = M.vertexCount;
  fn();
  const d = M.extra?.glow?.data;
  if (d) for (let i = n; i < d.length; i++) d[i] = g;
}

/**
 * A turned body round an upright axis: prof = [[radius, height], ...] from the bottom up.
 * color: a colour or (i, j) -> colour. opts: sx, sz (stretch: an oval), a0, a1 (part of the turn),
 * inside (seen from within), flat (hard edges between the rows).
 */
export function lathe(M, x, z, prof, n, color, { sx = 1, sz = 1, a0 = 0, a1 = Math.PI * 2, inside = false, flat = false, glow = 0.7 } = {}) {
  const out = inside ? -1 : 1;
  const slope = prof.map((_, j) => {
    const p = prof[Math.max(0, j - 1)];
    const q = prof[Math.min(prof.length - 1, j + 1)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[1] - p[1]) / l, (p[0] - q[0]) / l]; // [outwards, up]
  });
  const pick = typeof color === 'function' ? (i, j) => colour(color(i, j)) : () => colour(color);
  for (let j = 0; j < prof.length - 1; j++) {
    const [r0, y0] = prof[j];
    const [r1, y1] = prof[j + 1];
    const l = Math.hypot(r1 - r0, y1 - y0) || 1;
    const face = [(y1 - y0) / l, (r0 - r1) / l];
    const [s0, s1] = flat ? [face, face] : [slope[j], slope[j + 1]];
    for (let i = 0; i < n; i++) {
      const c = pick(i, j);
      const t = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
      const P = (r, y, a) => [x + Math.cos(a) * r * sx, y, z + Math.sin(a) * r * sz];
      const N = (s, a) => {
        const v = [(Math.cos(a) * s[0]) / sx, s[1], (Math.sin(a) * s[0]) / sz];
        const k = (Math.hypot(...v) || 1) * out;
        return v.map((q) => q / k);
      };
      const v = [
        [P(r0, y0, t[1]), N(s0, t[1])],
        [P(r0, y0, t[0]), N(s0, t[0])],
        [P(r1, y1, t[0]), N(s1, t[0])],
        [P(r1, y1, t[1]), N(s1, t[1])],
      ];
      const e = { glow };
      const order = inside ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      // (No triangle where the body comes to a point.)
      for (let k = 0; k < 6; k += 3) {
        if (r0 < 1e-4 && k === (inside ? 0 : 0) && r1 > 0) continue;
        if (r1 < 1e-4 && k === 3) continue;
        for (const q of order.slice(k, k + 3)) M._vert(v[q][0], v[q][1], c, [0, 0], e);
      }
    }
  }
}

/** The outline of a Persian dome, R wide and H high, from height y. */
export const domeLine = (R, H, y) => [[1, 0], [1.05, 0.1], [1.07, 0.22], [1.02, 0.38], [0.9, 0.54], [0.7, 0.69], [0.47, 0.82], [0.24, 0.92], [0.08, 0.98], [0, 1]].map(([r, h]) => [r * R, y + h * H]);

/** A dome on its drum with a golden point. band: the colours of the drum; cap: of the dome, (i, j) allowed. */
export function dome(M, x, z, y, R, { drum = 2, H = R * 1.35, cap = '#2b9fa6', band = ['#f2f0e4', '#1c6f8c'], n = 24, glow = 0.9, tip = '#e6b93c' } = {}) {
  if (drum) {
    lathe(M, x, z, [[R, y], [R, y + drum * 0.3], [R, y + drum * 0.7], [R, y + drum]], n, (i, j) => (j === 1 ? band[i % 2] : band[0]), { glow, flat: true });
    lathe(M, x, z, [[R + 0.18, y + drum - 0.12], [R + 0.18, y + drum + 0.12]], n, band[1], { glow });
  }
  const top = y + drum;
  lathe(M, x, z, domeLine(R, H, top), n, cap, { glow });
  lathe(M, x, z, [[0.05, top + H - 0.1], [0.24, top + H + 0.25], [0.05, top + H + 0.55], [0.18, top + H + 0.8], [0.04, top + H + 1.05], [0.02, top + H + 1.9]], 6, tip, { glow });
}

/** A minaret with bands of tiles, a gallery and a pointed cap. */
export function minaret(M, x, z, y, h, r, { body = '#dcc49a', band = ['#2b9fa6', '#f2f0e4'], cap = '#2b9fa6', glow = 0.8 } = {}) {
  const n = 10;
  const rows = 11;
  const shaft = Array.from({ length: rows + 1 }, (_, j) => [r * (1 - 0.18 * (j / rows)), y + (h * 0.8 * j) / rows]);
  lathe(M, x, z, shaft, n, (i, j) => (j % 3 === 2 ? band[(i + j) % 2] : (i + j) % 4 === 0 ? band[0] : body), { glow });
  const g = y + h * 0.8;
  lathe(M, x, z, [[r * 0.82, g], [r * 1.5, g + 0.7], [r * 1.5, g + 1.5]], n, (i, j) => (j ? band[i % 2] : body), { glow, flat: true });
  M.cylinder(x, g + 1.49, z, r * 1.45, r * 1.45, 0.04, n, colour(body));
  lathe(M, x, z, [[r * 0.6, g + 0.7], [r * 0.6, g + 3.1]], 8, body, { glow });
  lathe(M, x, z, [[r * 1.15, g + 3], [r * 1.15, g + 3.2]], n, band[1], { glow });
  lathe(M, x, z, domeLine(r * 0.9, h * 0.1, g + 3.2), n, cap, { glow });
}

/** Height of an arch over u = -1..1: round, or pointed as in Iran. */
const bow = (u, pointed) => (pointed ? Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 1.35)), 0.62) : Math.sqrt(Math.max(0, 1 - u * u)));

/**
 * A wall with an arch through it. The middle of its front is (x, z), looking along (nx, nz).
 * o: w (width), y0, y1, a (half the opening), spring, top (of the arch), pointed, depth (behind the
 * front), tile (of the facade atlas, else the plain colour), color, inner (colour within the arch),
 * back (draw the rear face), closed (a panel this far behind the front fills the arch).
 */
export function archWall(M, x, z, nx, nz, o) {
  const { w, y0, y1, a, spring, top, pointed = true, depth = 0.8, tile = null, color, inner = color, back = true, closed = 0, panel = inner, panelTile = tile, glow = 0.7, unit = 3.2 } = o;
  const P = (u, y, v) => [x + nz * u + nx * v, y, z - nx * u + nz * v];
  const c = colour(color);
  const ci = colour(inner);
  const extra = (t) => (t === null ? { glow } : { atlas: atlasRect(t), seed: 0.31, glow });
  const uv = (u, y) => [(u + w / 2) / unit, (y - y0) / unit];
  /** A quad in the plane v, given by u and y, seen from the front (or from behind). */
  const face = (u0, u1, yl0, yl1, yh0, yh1, v, front, colr, t) => {
    const q = [[u0, yl0], [u1, yl1], [u1, yh1], [u0, yh0]];
    if (!front) q.reverse();
    M.quad(...q.map(([u, y]) => P(u, y, v)), colr, q.map(([u, y]) => uv(u, y)), extra(t));
  };
  const N = 10;
  const us = Array.from({ length: N + 1 }, (_, i) => -a * Math.cos((i / N) * Math.PI));
  const ys = us.map((u) => spring + (top - spring) * bow(u / a, pointed));
  for (const front of back ? [true, false] : [true]) {
    const v = front ? 0 : -depth;
    face(-w / 2, -a, y0, y0, y1, y1, v, front, c, tile);
    face(a, w / 2, y0, y0, y1, y1, v, front, c, tile);
    for (let i = 0; i < N; i++) face(us[i], us[i + 1], ys[i], ys[i + 1], y1, y1, v, front, c, tile);
  }
  const plain = { ...extra(tile === null ? null : tile) };
  const q4 = (p, col4) => M.quad(...p, col4, [[0, 0], [0.4, 0], [0.4, 0.4], [0, 0.4]], plain);
  // Within the arch, the two ends and the top of the wall.
  const deep = closed || depth;
  q4([P(-a, y0, 0), P(-a, y0, -deep), P(-a, spring, -deep), P(-a, spring, 0)], ci);
  q4([P(a, y0, -deep), P(a, y0, 0), P(a, spring, 0), P(a, spring, -deep)], ci);
  for (let i = 0; i < N; i++) q4([P(us[i], ys[i], 0), P(us[i], ys[i], -deep), P(us[i + 1], ys[i + 1], -deep), P(us[i + 1], ys[i + 1], 0)], ci);
  q4([P(-w / 2, y0, -depth), P(-w / 2, y0, 0), P(-w / 2, y1, 0), P(-w / 2, y1, -depth)], c);
  q4([P(w / 2, y0, 0), P(w / 2, y0, -depth), P(w / 2, y1, -depth), P(w / 2, y1, 0)], c);
  q4([P(-w / 2, y1, 0), P(w / 2, y1, 0), P(w / 2, y1, -depth), P(-w / 2, y1, -depth)], c);
  if (closed) for (let i = 0; i < N; i++) face(us[i], us[i + 1], y0, y0, ys[i], ys[i + 1], -closed, true, colour(panel), panelTile);
}

/** A flat plate cut out along pts = [[u, y], ...] (going round to the left, seen from the front), t thick. */
export function plate(M, x, z, nx, nz, pts, t, color, glow = 0.8) {
  const P = (u, y, v) => [x + nz * u + nx * v, y, z - nx * u + nz * v];
  const c = colour(color);
  glowing(M, glow, () => {
    // (All plates here are fans from their first corners: strips between the left and the right side.)
    const n = pts.length;
    for (let i = 0; i < n / 2 - 1; i++) {
      const [a, b, d, e] = [pts[n - 1 - i], pts[i], pts[i + 1], pts[n - 2 - i]];
      M.quad(P(...a, t / 2), P(...b, t / 2), P(...d, t / 2), P(...e, t / 2), c);
      M.quad(P(...b, -t / 2), P(...a, -t / 2), P(...e, -t / 2), P(...d, -t / 2), c);
    }
    for (let i = 0; i < n; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % n]];
      M.quad(P(...p, t / 2), P(...p, -t / 2), P(...q, -t / 2), P(...q, t / 2), c);
    }
  });
}

/** A round beam from a to b ([x, y, z]), radii r0 and r1. */
export function beam(M, a, b, r0, r1, color, n = 6, glow = 0.6) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l = Math.hypot(...d) || 1;
  const k = d.map((v) => v / l);
  const h = Math.abs(k[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const unit = (v) => v.map((q) => q / (Math.hypot(...v) || 1));
  const u = unit(cross(h, k));
  const w = cross(k, u);
  const c = colour(color);
  const at = (p, r, t) => p.map((v, i) => v + (u[i] * Math.cos(t) + w[i] * Math.sin(t)) * r);
  const nor = (t) => u.map((v, i) => v * Math.cos(t) + w[i] * Math.sin(t));
  for (let i = 0; i < n; i++) {
    const [t0, t1] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    const v = [[at(a, r0, t0), nor(t0)], [at(a, r0, t1), nor(t1)], [at(b, r1, t1), nor(t1)], [at(b, r1, t0), nor(t0)]];
    for (const q of [0, 1, 2, 0, 2, 3]) M._vert(v[q][0], v[q][1], c, [0, 0], { glow });
  }
}

/** Rings along a level axis: the body of an aeroplane or a train. T(along, up, side) -> [x, y, z]. */
export function hull(M, T, rings, n, color, glow = 0.4) {
  const c = typeof color === 'function' ? (i, j) => colour(color(i, j)) : () => colour(color);
  const p = rings.map(([t, r, up = 0]) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return T(t, up + Math.sin(a) * r, Math.cos(a) * r);
  }));
  const mid = rings.map(([t, , up = 0]) => T(t, up, 0));
  const nor = (j, i) => {
    const v = p[j][i % n].map((q, k) => q - mid[j][k]);
    const l = Math.hypot(...v) || 1;
    return v.map((q) => q / l);
  };
  // Which way round the corners go depends on T.
  const e1 = p[1][0].map((v, k) => v - p[0][0][k]);
  const e2 = p[0][1].map((v, k) => v - p[0][0][k]);
  const x = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const n0 = nor(1, 0);
  const flip = x[0] * n0[0] + x[1] * n0[1] + x[2] * n0[2] < 0;
  for (let j = 0; j < rings.length - 1; j++) {
    for (let i = 0; i < n; i++) {
      const v = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i + 1]].map(([a, b]) => [p[a][b % n], nor(a, b)]);
      for (const q of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) M._vert(v[q][0], v[q][1], c(i, j), [0, 0], { glow });
    }
  }
}
