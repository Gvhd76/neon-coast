import { col } from '../world/MeshBuilder.js';
import { LENS_SURF } from './CarDetails.js';
import { bead } from './Classic.js';

// The faces of cars: lamps and openings of any outline. An outline is a list of corners [x, y] seen
// from the front (or from behind), for the left side of the car; the right one is its mirror image.
// It has to be open to its own middle (no hooks), for it is drawn as a fan from there.

const DARK = '#0b0c0e';
const HOUSING = '#17191c';
const TONES = { amber: '#e07a12', clear: '#ccd2d8', red: '#8a0e12', smoke: '#2a0608', dark: '#17191c' };

/** The outline with its corners rounded by up to r (m): n points, evenly spaced along it. */
export function outline(pts, n, r = 0.02) {
  const path = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    const a = pts[(i + N - 1) % N];
    const b = pts[i];
    const c = pts[(i + 1) % N];
    const to = (q) => {
      const l = Math.hypot(q[0] - b[0], q[1] - b[1]);
      const k = Math.min(r, l * 0.48) / l;
      return [b[0] + (q[0] - b[0]) * k, b[1] + (q[1] - b[1]) * k];
    };
    const p = to(a);
    const q = to(c);
    for (let j = 0; j <= 5; j++) {
      const t = j / 5;
      const s = 1 - t;
      path.push([s * s * p[0] + 2 * s * t * b[0] + t * t * q[0], s * s * p[1] + 2 * s * t * b[1] + t * t * q[1]]);
    }
  }
  const at = [0];
  for (let i = 0; i < path.length; i++) {
    const a = path[i];
    const b = path[(i + 1) % path.length];
    at.push(at[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const all = at[path.length];
  const out = [];
  for (let k = 0, i = 0; k < n; k++) {
    const d = (all * k) / n;
    while (at[i + 1] < d) i++;
    const f = (d - at[i]) / Math.max(1e-9, at[i + 1] - at[i]);
    const a = path[i];
    const b = path[(i + 1) % path.length];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

const middle = (pts) => {
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p[0] / pts.length;
    y += p[1] / pts.length;
  }
  return [x, y];
};

/** The drawing map (u round, v from the middle to the edge) of an outline, grown by `grow` metres. */
function fan(pts, sd, r, grow = 0) {
  const n = 96;
  const O = outline(pts, n, r);
  const [cx, cy] = middle(O);
  const P = O.map(([x, y]) => {
    const l = Math.hypot(x - cx, y - cy) || 1;
    return [x + ((x - cx) / l) * grow, y + ((y - cy) / l) * grow];
  });
  return (u, v) => {
    const f = u * n;
    const i = Math.floor(f) % n;
    const a = P[i];
    const b = P[(i + 1) % n];
    const t = f - Math.floor(f);
    return [sd * (cx + (a[0] + (b[0] - a[0]) * t - cx) * v), cy + (a[1] + (b[1] - a[1]) * t - cy) * v];
  };
}

/** Where a level line at height y crosses an outline: [from, to], or null. */
function across(O, y) {
  const xs = [];
  for (let i = 0; i < O.length; i++) {
    const a = O[i];
    const b = O[(i + 1) % O.length];
    if ((a[1] - y) * (b[1] - y) < 0) xs.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
  }
  return xs.length > 1 ? [Math.min(...xs), Math.max(...xs)] : null;
}

const rim = (body, caster, ax, pts, sd, r, w, h, color) => {
  const O = outline(pts, 60, r).map(([x, y]) => [sd * x, y]);
  bead(body, caster, ax, sd > 0 ? O : O.reverse(), w, h, color, { closed: true, segs: 5 });
};

/** Headlamps: P.shape, P.bulbs [[x, y, r]...], P.blink (outline of the indicator). */
export function shapedHead(K, D, body, lights, caster, near) {
  const { decal, blob } = K;
  const P = D.lamp;
  const ax = P.wrap ? 'F' : 'f'; // (wrap: x is the way along the outline of the nose, round its corner)
  const r = P.soft ?? 0.03;
  for (const sd of [1, -1]) {
    if (!near) {
      decal(lights, caster, ax, fan(P.shape, sd, r), 12, 2, col('#dfe5ec'), 0.009);
      continue;
    }
    decal(body, caster, ax, fan(P.shape, sd, r, 0.014), 26, 3, col(HOUSING), 0.005);
    body.cls = LENS_SURF;
    decal(body, caster, ax, fan(P.shape, sd, r), 26, 4, col(P.tone || '#737d88'), 0.009);
    if (P.blink) decal(body, caster, ax, fan(P.blink, sd, 0.012), 16, 2, col(TONES[P.blinkTone || 'amber']), 0.0108);
    body.cls = null;
    for (const [x, y, q] of P.bulbs) {
      // A bright bowl with a dark ring round it, and the lamp in its middle.
      decal(body, caster, ax, blob(sd * x, y, q * 1.14, q * 1.14, 2), 16, 2, col('#2a2e34'), 0.0106);
      body.cls = 3;
      decal(body, caster, ax, blob(sd * x, y, q, q, 2), 16, 2, col('#c4c9cf'), 0.0114);
      body.cls = null;
      decal(lights, caster, ax, blob(sd * x, y, q * 0.72, q * 0.72, 2), 14, 2, col('#fff6dc'), 0.0126);
    }
    if (D.fine) rim(body, caster, ax, P.shape, sd, r, 0.0045, 0.014, col('#24262a'));
  }
}

/** Tail lamps: P.shape and P.zones [[outline, tone]...]. */
export function shapedTail(K, D, body, lights, brake, caster, near) {
  const { decal, blob } = K;
  const P = D.tlamp;
  const ax = P.wrap ? 'R' : 'r';
  const r = P.soft ?? 0.025;
  // (shapes: several lamps on either side, all red.)
  const many = P.shapes?.length > 1;
  const all = P.shapes || [P.shape];
  const [nu, nv] = many ? [16, 2] : [26, 4];
  for (const sd of [1, -1]) {
    for (const shape of all) {
      if (!near) {
        decal(lights, caster, ax, fan(shape, sd, r), many ? 6 : 10, many ? 1 : 2, col('#5a0d0d'), 0.009);
        decal(brake, caster, ax, fan(shape, sd, r), many ? 6 : 10, many ? 1 : 2, col('#ff1a1a'), 0.013);
        continue;
      }
      decal(body, caster, ax, fan(shape, sd, r, 0.012), nu, 3, col(HOUSING), 0.005);
      body.cls = LENS_SURF;
      decal(body, caster, ax, fan(shape, sd, r), nu, nv, col(TONES.red), 0.009);
      body.cls = null;
    }
    if (!near) continue;
    for (const [pts, tone] of P.zones || []) {
      body.cls = null;
      decal(body, caster, ax, fan(pts, sd, 0.014, 0.004), 14, 2, col('#17070a'), 0.0104);
      body.cls = LENS_SURF;
      decal(body, caster, ax, fan(pts, sd, 0.012), 14, 2, col(TONES[tone]), 0.0114);
    }
    body.cls = null;
    const [x, y] = D.tail[0];
    decal(lights, caster, ax, blob(sd * (P.at?.[0] ?? x), P.at?.[1] ?? y, many ? 0.024 : 0.045, 0.026, 4), 12, 2, col('#a81518'), 0.0124);
    for (const shape of all) {
      decal(brake, caster, ax, fan(shape, sd, r, -0.003), nu, nv, col('#ff1a1a'), 0.0142);
      if (D.fine) rim(body, caster, ax, shape, sd, r, 0.0045, 0.015, col(P.frame || '#24262a'));
    }
  }
}

/** Openings in the nose: { shape (both halves), bars, posts, frame, bar, back }. */
export function mouths(K, D, body, caster, near) {
  const { decal, rect, tint } = K;
  // (twin: an opening on the left with its mirror image on the right.)
  const all = (D.mouths || []).flatMap((M) => (M.twin ? [M, { ...M, shape: M.shape.map(([x, y]) => [-x, y]).reverse() }] : [M]));
  for (const M of all) {
    const r = M.round ?? 0.025;
    decal(body, caster, 'f', fan(M.shape, 1, r), near ? 30 : 12, near ? 4 : 2, col(M.back || DARK), near ? 0.007 : 0.008);
    if (!near) continue;
    const O = outline(M.shape, 80, r);
    const y0 = Math.min(...O.map((p) => p[1]));
    const y1 = Math.max(...O.map((p) => p[1]));
    const c = tint(M.bar || '#33363c');
    for (let k = 1; k <= (M.bars || 0); k++) {
      const y = y0 + ((y1 - y0) * k) / (M.bars + 1);
      const s = across(O, y);
      if (!s) continue;
      const [a, b] = [s[0] + 0.006, s[1] - 0.006];
      if (D.fine) bead(body, caster, 'f', Array.from({ length: 23 }, (_, i) => [a + ((b - a) * i) / 22, y]), M.thick || 0.006, 0.017, c, { segs: 4 });
      else decal(body, caster, 'f', rect(a, b, y - (M.thick || 0.006), y + (M.thick || 0.006)), 10, 1, c, 0.011);
    }
    if (M.posts && D.fine) {
      const T = O.map(([x, y]) => [y, x]);
      const x0 = Math.min(...O.map((p) => p[0]));
      const x1 = Math.max(...O.map((p) => p[0]));
      for (let k = 1; k <= M.posts; k++) {
        const x = x0 + ((x1 - x0) * k) / (M.posts + 1);
        const s = across(T, x);
        if (s) bead(body, caster, 'f', [0, 0.25, 0.5, 0.75, 1].map((i) => [x, s[0] + 0.006 + (s[1] - s[0] - 0.012) * i]), M.thick || 0.006, 0.014, c, { segs: 4 });
      }
    }
    if (M.frame && D.fine) {
      bead(body, caster, 'f', O, M.edge || 0.011, 0.024, tint(M.frame), { closed: true, segs: 6 });
    } else if (M.frame) {
      const n = 40;
      const Q = outline(M.shape, n, r);
      const [cx, cy] = middle(Q);
      const at = (u) => Q[Math.round(u * n) % n];
      decal(body, caster, 'f', (u, v) => {
        const [x, y] = at(u);
        const l = Math.hypot(x - cx, y - cy) || 1;
        const g = (v - 0.5) * 2 * (M.edge || 0.011);
        return [x + ((x - cx) / l) * g, y + ((y - cy) / l) * g];
      }, 30, 1, tint(M.frame), 0.012);
    }
  }
}
