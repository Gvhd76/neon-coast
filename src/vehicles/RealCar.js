import * as THREE from 'three';
import { col } from '../world/MeshBuilder.js';

// What gives a car its own face: windows of the true outline between slanted pillars, lamps that go
// round the corners of the body, bumpers in several colours that wrap the whole nose, and the name in
// raised letters on the boot. (The body itself is lofted in VehicleModels.js.)

// ---------------------------------------------------------------------------------------------
// Side windows.

/** Parts of a convex polygon (corners { p, n, z, t }) on either side of a line through a and b. */
function splitBy(poly, a, b) {
  const side = (v) => (b[0] - a[0]) * (v.t - a[1]) - (b[1] - a[1]) * (v.z - a[0]);
  const s = poly.map(side);
  if (s.every((x) => x >= -1e-9)) return [poly, null];
  if (s.every((x) => x <= 1e-9)) return [null, poly];
  const inn = [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    (s[i] > 0 ? inn : out).push(poly[i]);
    if (s[i] > 0 !== s[j] > 0) {
      const k = s[i] / (s[i] - s[j]);
      const mix = (u, v) => u + (v - u) * k;
      const A = poly[i];
      const B = poly[j];
      const m = { p: A.p.map((x, c) => mix(x, B.p[c])), n: A.n.map((x, c) => mix(x, B.n[c])), z: mix(A.z, B.z), t: mix(A.t, B.t) };
      inn.push(m);
      out.push(m);
    }
  }
  return [inn.length > 2 ? inn : null, out.length > 2 ? out : null];
}

/**
 * Draws the windows on the sides of a cabin whose triangles start at `from` in `out`: each one is cut
 * along the outline of the glass. Heights are shares t of the opening, 0 at the belt and 1 under the
 * roof, so that the edges of the windows follow the lines of the body.
 * W: { front: [zBelt, zRoof], rear: [zBelt, zRoof], posts: [[zBelt, zRoof, width, colour]…], seal, bot, top, frame }.
 */
export function sideWindows(out, from, W, belt, eave, colors, near) {
  const bot = W.bot ?? 0.03;
  const top = W.top ?? 0.004;
  const seal = near ? W.seal ?? 0.014 : 0;
  const lo = (z) => belt(z) + bot;
  const hi = (z) => eave(z) - top;
  const wide = (e, d) => [e[0] + d, e[1] + d];
  const st = seal / 0.36;
  // What lies before the lines `behind` and behind the lines `before`, between the heights t0 and t1.
  const area = (behind, before, t0, t1) => {
    let P = [[-9, t0], [9, t0], [9, t1], [-9, t1]].map(([z, t]) => ({ p: [], n: [], z, t }));
    for (const e of behind) if (P) P = splitBy(P, [e[1], 1], [e[0], 0])[0];
    for (const e of before) if (P) P = splitBy(P, [e[0], 0], [e[1], 1])[0];
    return P?.map((v) => [v.z, v.t]);
  };
  const layers = [];
  // The frame first, then painted posts, then the glass between one post and the next.
  if (seal) layers.push([area([wide(W.rear, -seal)], [wide(W.front, seal)], -st, 1 + st), colors.frame]);
  const posts = (W.posts || []).filter((q) => near || q[2] > 0.04).sort((a, b) => a[0] - b[0]);
  const edge = (q, k) => [q[0] + q[2] * k, q[1] + q[2] * k];
  for (const q of posts) if (q[3]) layers.push([area([wide(edge(q, -0.5), seal)], [wide(edge(q, 0.5), -seal)], -st * 1.01, 1 + st * 1.01), colors.paint]);
  for (let i = 0; i <= posts.length; i++) {
    const behind = [W.rear];
    const before = [W.front];
    if (i) behind.push(edge(posts[i - 1], 0.5));
    if (i < posts.length) before.push(edge(posts[i], -0.5));
    layers.push([area(behind, before, 0, 1), colors.glass]);
  }
  // (dark: a black louvre behind the glass, between two slanted lines.)
  if (W.dark) layers.push([area([W.dark[0]], [W.dark[1]], 0.06, 0.9), colors.frame]);
  const L = layers.filter(([P]) => P).map(([P, c]) => ({ P, c, z0: Math.min(...P.map((q) => q[0])), z1: Math.max(...P.map((q) => q[0])) }));

  const P = out.pos.splice(from);
  const N = out.nrm.splice(from);
  const K = out.col.splice(from);
  const F = out.srf.splice(from / 3);
  const cls = out.cls;
  for (let v = 0; v < P.length; v += 9) {
    const tri = [0, 3, 6].map((o) => {
      const p = [P[v + o], P[v + o + 1], P[v + o + 2]];
      return { p, n: [N[v + o], N[v + o + 1], N[v + o + 2]], z: p[2], t: (p[1] - lo(p[2])) / Math.max(0.05, hi(p[2]) - lo(p[2])) };
    });
    const flank = Math.abs(tri[0].n[0] + tri[1].n[0] + tri[2].n[0]) > 1.35;
    let pieces = [{ poly: tri, c: null }];
    if (K[v] < 0 && flank) {
      const z0 = Math.min(tri[0].z, tri[1].z, tri[2].z);
      const z1 = Math.max(tri[0].z, tri[1].z, tri[2].z);
      for (const l of L) {
        if (l.z1 <= z0 || l.z0 >= z1) continue;
        const next = [];
        for (const q of pieces) {
          let cur = q.poly;
          for (let i = 0; i < l.P.length && cur; i++) {
            const [inn, rest] = splitBy(cur, l.P[i], l.P[(i + 1) % l.P.length]);
            if (rest) next.push({ poly: rest, c: q.c });
            cur = inn;
          }
          if (cur) next.push({ poly: cur, c: l.c });
        }
        pieces = next;
      }
    }
    for (const { poly, c } of pieces) {
      for (let i = 1; i < poly.length - 1; i++) {
        for (const q of [poly[0], poly[i], poly[i + 1]]) {
          const l = Math.hypot(...q.n) || 1;
          if (c) out.vert(q.p, q.n.map((x) => x / l), c);
          else {
            out.pos.push(...q.p);
            out.nrm.push(...q.n.map((x) => x / l));
            out.col.push(K[v], K[v + 1], K[v + 2]);
            out.srf.push(F[v / 3]);
          }
        }
      }
    }
  }
  out.cls = cls;
}

// ---------------------------------------------------------------------------------------------
// Round the corners.

/**
 * The outline of the nose (end 'f') or the tail ('r') seen from above at height y, from the middle to a
 * metre along the flank: s -> { x, z, nx, nz }, s the way along it (m). Lamps drawn along it keep their
 * outline where the body turns.
 */
export function planOf(S, end, y = 0.7) {
  const f = end === 'f';
  const zEnd = f ? S.zf : S.zr;
  const r = f ? S.crF : S.crR;
  const at = (d) => {
    const z = zEnd + (f ? -d : d);
    const t = S.topLine(z);
    const ua = Math.min(1, Math.max(0, (y - S.bot(z)) / Math.max(0.05, t - S.rsAt(z) - S.bot(z))));
    return [S.halfW * S.plan(z) * S.fOf(ua), z];
  };
  const pts = [];
  const first = at(r * 0.0025);
  for (let i = 0; i < 8; i++) pts.push([(first[0] * i) / 8, first[1]]);
  const n = 60;
  for (let i = 0; i <= n; i++) pts.push(at(r * (0.0025 + 0.9975 * (i / n) ** 2.6)));
  for (let i = 1; i <= 10; i++) pts.push(at(r + i * 0.08));
  // (Smoothed: the corner of a square body would fan its lamp out.)
  for (let k = 0; k < 3; k++) for (let i = 1; i < pts.length - 1; i++) pts[i] = [0, 1].map((c) => (pts[i - 1][c] + 2 * pts[i][c] + pts[i + 1][c]) / 4);
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const nor = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const q = [Math.abs(b[1] - a[1]) / l, (f ? 1 : -1) * Math.abs(b[0] - a[0]) / l];
    return i === 0 ? [0, f ? 1 : -1] : q;
  });
  return (u) => {
    const a = Math.min(s[s.length - 1] - 1e-6, Math.abs(u));
    let i = 0;
    while (i < s.length - 2 && s[i + 1] < a) i++;
    const k = (a - s[i]) / Math.max(1e-9, s[i + 1] - s[i]);
    const m = (A, c) => A[i][c] + (A[i + 1][c] - A[i][c]) * k;
    const sd = u < 0 ? -1 : 1;
    return { x: sd * m(pts, 0), z: m(pts, 1), nx: sd * m(nor, 0), nz: m(nor, 1) };
  };
}

// ---------------------------------------------------------------------------------------------
// Names.

// Strokes of plain capitals on a field 0.62 wide and 1 high (a corner of the way is a pair).
const GLYPHS = {
  0: [[0, 0.15, 0, 0.85, 0.15, 1, 0.47, 1, 0.62, 0.85, 0.62, 0.15, 0.47, 0, 0.15, 0, 0, 0.15]],
  1: [[0.12, 0.8, 0.34, 1, 0.34, 0]],
  2: [[0, 0.9, 0.15, 1, 0.47, 1, 0.62, 0.85, 0.62, 0.62, 0, 0, 0.62, 0]],
  3: [[0, 1, 0.62, 1, 0.3, 0.56, 0.5, 0.56, 0.62, 0.42, 0.62, 0.14, 0.47, 0, 0, 0]],
  4: [[0.46, 0, 0.46, 1, 0, 0.3, 0.62, 0.3]],
  5: [[0.6, 1, 0.04, 1, 0, 0.56, 0.47, 0.56, 0.62, 0.42, 0.62, 0.14, 0.47, 0, 0, 0]],
  6: [[0.56, 1, 0.15, 1, 0, 0.85, 0, 0.15, 0.15, 0, 0.47, 0, 0.62, 0.15, 0.62, 0.42, 0.47, 0.55, 0, 0.55]],
  7: [[0, 1, 0.62, 1, 0.2, 0]],
  8: [[0.12, 0.54, 0, 0.66, 0, 0.88, 0.14, 1, 0.48, 1, 0.62, 0.88, 0.62, 0.66, 0.5, 0.54, 0.12, 0.54, 0, 0.42, 0, 0.13, 0.14, 0, 0.48, 0, 0.62, 0.13, 0.62, 0.42, 0.5, 0.54]],
  9: [[0.06, 0, 0.47, 0, 0.62, 0.15, 0.62, 0.85, 0.47, 1, 0.15, 1, 0, 0.85, 0, 0.58, 0.15, 0.45, 0.62, 0.45]],
  A: [[0, 0, 0.31, 1, 0.62, 0], [0.12, 0.34, 0.5, 0.34]],
  C: [[0.62, 0.86, 0.47, 1, 0.15, 1, 0, 0.85, 0, 0.15, 0.15, 0, 0.47, 0, 0.62, 0.14]],
  D: [[0, 0, 0, 1, 0.42, 1, 0.62, 0.8, 0.62, 0.2, 0.42, 0, 0, 0]],
  E: [[0.6, 1, 0, 1, 0, 0, 0.6, 0], [0, 0.52, 0.5, 0.52]],
  F: [[0.6, 1, 0, 1, 0, 0], [0, 0.52, 0.5, 0.52]],
  G: [[0.62, 0.86, 0.47, 1, 0.15, 1, 0, 0.85, 0, 0.15, 0.15, 0, 0.62, 0, 0.62, 0.48, 0.36, 0.48]],
  H: [[0, 0, 0, 1], [0.62, 0, 0.62, 1], [0, 0.52, 0.62, 0.52]],
  I: [[0.31, 0, 0.31, 1]],
  K: [[0, 0, 0, 1], [0.62, 1, 0, 0.42], [0.2, 0.6, 0.62, 0]],
  L: [[0, 1, 0, 0, 0.58, 0]],
  M: [[0, 0, 0, 1, 0.31, 0.4, 0.62, 1, 0.62, 0]],
  N: [[0, 0, 0, 1, 0.62, 0, 0.62, 1]],
  O: [[0, 0.15, 0, 0.85, 0.15, 1, 0.47, 1, 0.62, 0.85, 0.62, 0.15, 0.47, 0, 0.15, 0, 0, 0.15]],
  P: [[0, 0, 0, 1, 0.47, 1, 0.62, 0.86, 0.62, 0.6, 0.47, 0.46, 0, 0.46]],
  R: [[0, 0, 0, 1, 0.47, 1, 0.62, 0.86, 0.62, 0.62, 0.47, 0.48, 0, 0.48], [0.34, 0.48, 0.62, 0]],
  S: [[0.6, 0.88, 0.47, 1, 0.15, 1, 0, 0.87, 0, 0.66, 0.62, 0.38, 0.62, 0.14, 0.47, 0, 0.13, 0, 0, 0.13]],
  T: [[0, 1, 0.62, 1], [0.31, 1, 0.31, 0]],
  U: [[0, 1, 0, 0.15, 0.15, 0, 0.47, 0, 0.62, 0.15, 0.62, 1]],
  V: [[0, 1, 0.31, 0, 0.62, 1]],
  X: [[0, 0, 0.62, 1], [0, 1, 0.62, 0]],
  Y: [[0, 1, 0.31, 0.5, 0.62, 1], [0.31, 0.5, 0.31, 0]],
  Z: [[0, 1, 0.62, 1, 0, 0, 0.62, 0]],
};

const BAR = new THREE.BoxGeometry(1, 1, 1);

/**
 * Raised letters on the nose or the tail: { t: text, x: its middle, y: its foot, h: height, wide, color }.
 * (Read from outside: from behind the car its left side is on the left, from the front the other way round.)
 */
export function lettering(body, caster, ax, { t, x, y, h, wide = 1, color = '#838a92', bold = 0.15, lift = 0.003 }) {
  const w = h * wide;
  const pitch = 0.86 * w;
  const f = ax === 'f' || ax === 'x' ? 1 : -1;
  const c = col(color);
  const from = x - f * (t.length * pitch - (pitch - 0.62 * w)) / 2;
  // (On the flat gate of a load bed there is nothing to cast at.)
  const flat = caster.flat;
  const cands = flat === undefined && caster.candidates(ax, x - t.length * pitch, x + t.length * pitch, y - 0.02, y + h + 0.02, 'lower');
  const at = (a, b) => (cands ? caster.cast(cands, ax, a, b) : { p: [a, b, flat], n: [0, 0, f] });
  [...t].forEach((ch, i) => {
    for (const way of GLYPHS[ch] || []) {
      const P = [];
      for (let k = 0; k < way.length; k += 2) P.push(at(from + f * (i * pitch + way[k] * w), y + way[k + 1] * h));
      for (let k = 0; k + 1 < P.length; k++) {
        const A = P[k];
        const B = P[k + 1];
        if (!A || !B) continue;
        const a = new THREE.Vector3(...A.p).addScaledVector(new THREE.Vector3(...A.n), lift);
        const b = new THREE.Vector3(...B.p).addScaledVector(new THREE.Vector3(...B.n), lift);
        const dir = b.clone().sub(a);
        const len = dir.length();
        if (len < 1e-4) continue;
        dir.divideScalar(len);
        const out = new THREE.Vector3(...A.n);
        const side = new THREE.Vector3().crossVectors(out, dir).normalize();
        out.crossVectors(dir, side).normalize();
        const m = new THREE.Matrix4().makeBasis(side.multiplyScalar(h * bold), dir.multiplyScalar(len + h * bold * 0.7), out.multiplyScalar(0.006));
        m.setPosition(a.add(b).multiplyScalar(0.5));
        body.add(BAR, m, c);
      }
    }
  });
}
