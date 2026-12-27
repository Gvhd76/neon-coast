import * as THREE from 'three';
import { col } from '../world/MeshBuilder.js';
import { LENS_SURF } from './CarDetails.js';

// The finely modelled parts of the classic saloon: mouldings, grille, lamps, handles and bumpers as
// real rounded metal instead of drawings on the body. Only its near mesh has them.

const CHROME = '#c9ced4';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};

/**
 * A half-round moulding along a path on the bodywork.
 * path: points in the plane of the axis `ax` (as for decals); w: half its width, h: its height (m).
 */
export function bead(out, caster, ax, path, w, h, color, { closed = false, only = 'lower', segs = 6, move = null, taper = true } = {}) {
  if (taper && !closed && w > 0.012 && path.length > 2) {
    // A broad moulding keeps its width right up to a short rounded end.
    const by = (p, q) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return d > 0.03 ? [[p[0] + ((q[0] - p[0]) * 0.012) / d, p[1] + ((q[1] - p[1]) * 0.012) / d]] : [];
    };
    const n = path.length;
    path = [path[0], ...by(path[0], path[1]), ...path.slice(1, n - 1), ...by(path[n - 1], path[n - 2]), path[n - 1]];
  }
  let a0 = Infinity;
  let a1 = -Infinity;
  let b0 = Infinity;
  let b1 = -Infinity;
  for (const [a, b] of path) {
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    b0 = Math.min(b0, b);
    b1 = Math.max(b1, b);
  }
  const cands = caster.candidates(ax, a0 - 0.01, a1 + 0.01, b0 - 0.01, b1 + 0.01, only);
  const pts = path.map(([a, b]) => caster.cast(cands, ax, a, b));
  const n = pts.length;
  const rings = pts.map((q, i) => {
    if (!q) return null;
    const p = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)] || q;
    const r = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)] || q;
    const t = unit([r.p[0] - p.p[0], r.p[1] - p.p[1], r.p[2] - p.p[2]]);
    const s = unit(cross(t, q.n));
    const k = taper && !closed && (i === 0 || i === n - 1) ? (w > 0.012 ? 0.75 : 0.35) : 1;
    const ring = [];
    for (let j = 0; j <= segs; j++) {
      const a = (Math.PI * j) / segs;
      const c = Math.cos(a);
      const d = Math.sin(a);
      const pos = [0, 1, 2].map((m) => q.p[m] + s[m] * c * w * k + q.n[m] * (d * h * k - 0.002) + (move ? move[m] : 0));
      const nor = unit([0, 1, 2].map((m) => (s[m] * c) / w + (q.n[m] * d) / h));
      ring.push({ pos, nor });
    }
    return { ring, n: q.n };
  });
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const A = rings[i];
    const B = rings[(i + 1) % n];
    if (!A || !B) continue;
    for (let j = 0; j < segs; j++) {
      const [p, q, r, s] = [A.ring[j], B.ring[j], B.ring[j + 1], A.ring[j + 1]];
      const d = [0, 1, 2].map((m) => p.nor[m] + r.nor[m]);
      out.triFacing(p.pos, q.pos, r.pos, color, d, p.nor, q.nor, r.nor);
      out.triFacing(p.pos, r.pos, s.pos, color, d, p.nor, r.nor, s.nor);
    }
  }
}

/** Points of a straight line, of a rounded rectangle, of a superellipse. */
export const line = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
export const oval = (ca, cb, ra, rb, e, n) => Array.from({ length: n }, (_, i) => {
  // (Even steps along the outline, corners included, or the long sides would be all chords.)
  const t = (i / n) * Math.PI * 2;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const f = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e);
  return [ca + f(c) * ra, cb + f(s) * rb];
});

const PODS = new Map();
/** A box with every edge rounded: e = 2 is an egg, 8 nearly a brick. */
export function pod(out, c, s, color, e = 5, rot = null, fine = true) {
  const key = `${e}|${fine}`;
  let g = PODS.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(1, fine ? 16 : 10, fine ? 10 : 6);
    const P = g.attributes.position;
    const N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      const v = [P.getX(i), P.getY(i), P.getZ(i)];
      const k = Math.pow(v.reduce((a, x) => a + Math.pow(Math.abs(x), e), 0), -1 / e);
      P.setXYZ(i, v[0] * k * 0.5, v[1] * k * 0.5, v[2] * k * 0.5);
      N.setXYZ(i, ...unit(v.map((x) => Math.sign(x) * Math.pow(Math.abs(x * k), e - 1))));
    }
    PODS.set(key, g);
  }
  const q = new THREE.Quaternion();
  if (rot) q.setFromEuler(new THREE.Euler(...rot));
  out.add(g, new THREE.Matrix4().compose(new THREE.Vector3(...c), q, new THREE.Vector3(...s)), color);
}

const RINGS = {};
/** A turned part (profile [radius, height]) standing on c and facing along z. */
function turned(out, key, profile, c, scale, color, f = 1, segs = 40) {
  const g = (RINGS[key] ||= new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs));
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((f * Math.PI) / 2, 0, 0));
  out.add(g, new THREE.Matrix4().compose(new THREE.Vector3(...c), q, new THREE.Vector3(scale, scale, scale)), color);
}

const LENS = new THREE.SphereGeometry(1, 28, 14);

/** Round headlamp: polished bezel, dark ring, domed fluted glass. z: the panel behind it. */
export function roundLamp(body, lights, x, y, z, r) {
  turned(body, 'bezel', [[1.22, 0], [1.25, 0.12], [1.24, 0.3], [1.19, 0.44], [1.1, 0.5], [1.03, 0.47], [0.99, 0.36]], [x, y, z - 0.01], r, col(CHROME));
  turned(body, 'gasket', [[1.0, 0.36], [0.95, 0.33], [0.9, 0.3]], [x, y, z - 0.008], r, col('#17191c'));
  const at = (d, sx, sz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z + d), new THREE.Quaternion(), new THREE.Vector3(r * sx, r * sx, sz));
  body.cls = LENS_SURF;
  body.add(LENS, at(0.019, 0.965, 0.03), col('#aeb7c1'));
  // Flutes of the glass.
  for (let k = -4; k <= 4; k++) {
    const u = k / 4.8;
    const h = Math.sqrt(1 - u * u) * 0.93;
    body.box([x + u * r * 0.95, y, z + 0.0175 + 0.03 * Math.sqrt(Math.max(0, 1 - u * u)) * 0.97], [0.0035, h * r * 1.5, 0.004], col('#8b959f'));
  }
  body.cls = null;
  lights.add(LENS, at(0.032, 0.34, 0.0195), col('#fff6dc'));
}

/** The outline of a screen between za and zb, with rounded corners (points for `bead`, from above). */
export function screenEdge(C, za, zb, k = 1) {
  const out = [];
  const nx = 18;
  const nz = 8;
  const at = (u, v) => {
    const z = za + (zb - za) * v;
    const x = u * C.glassX(z) * k;
    return [x, C.bow(z, x)];
  };
  const r = 0.07;
  for (let i = 0; i <= nx; i++) out.push(at((1 - r) * (2 * (i / nx) - 1), 0));
  out.push(at(1 - r * 0.3, r * 0.3));
  for (let i = 0; i <= nz; i++) out.push(at(1, r + (1 - 2 * r) * (i / nz)));
  out.push(at(1 - r * 0.3, 1 - r * 0.3));
  for (let i = 0; i <= nx; i++) out.push(at((1 - r) * (1 - 2 * (i / nx)), 1));
  out.push(at(-1 + r * 0.3, 1 - r * 0.3));
  for (let i = 0; i <= nz; i++) out.push(at(-1, 1 - r - (1 - 2 * r) * (i / nz)));
  out.push(at(-1 + r * 0.3, r * 0.3));
  return out;
}

/** Wipers at rest: blades along the foot of the windscreen, and their arms. */
export function wipers(C, body, caster, arm) {
  const only = 'cabin';
  const zw = C.ws1 - 0.04 - 0.09 * (C.ws1 - C.ws0);
  const w = C.glassX(zw) / 0.62;
  for (const [x0, x1] of [[0.6 * w, 0.08], [-0.02, -0.55 * w]]) {
    const p = (u, d) => {
      const x = x0 + (x1 - x0) * u;
      return [x, C.bow(zw, x) + d];
    };
    bead(body, caster, 't', Array.from({ length: 13 }, (_, i) => p(i / 12, 0.012 * Math.sin((Math.PI * i) / 12))), 0.005, 0.014, col('#0b0c0e'), { only, segs: 5 });
    bead(body, caster, 't', [p(0.02, 0.05), p(0.2, 0.03), p(0.42, 0.012), p(0.52, 0.006)], 0.005, 0.02, arm, { only, segs: 5 });
  }
}

/** Everything else. */
export function classicParts(D, S, C, body, lights, caster) {
  const chrome = col(CHROME);
  const G = D.grille;
  const sides = [['l', 1], ['x', -1]];
  const only = 'cabin';

  // Grille: a deep black opening, polished frame, bars and a pair of uprights.
  if (G) {
    const gy = (G.y0 + G.y1) / 2;
    const gh = (G.y1 - G.y0) / 2;
    for (let k = 1; k <= 7; k++) {
      const y = G.y0 + (2 * gh * k) / 8;
      bead(body, caster, 'f', line([-0.355, y], [0.355, y], 26), 0.0052, 0.013, chrome, { segs: 5 });
    }
    for (const sd of [1, -1]) {
      bead(body, caster, 'f', line([sd * 0.355, G.y0 + 0.004], [sd * 0.355, G.y1 - 0.004], 6), 0.005, 0.02, chrome);
      for (const x of [0.12, 0.24]) bead(body, caster, 'f', line([sd * x, G.y0 + 0.006], [sd * x, G.y1 - 0.006], 6), 0.003, 0.0145, chrome);
    }
    bead(body, caster, 'f', oval(0, gy, G.w + 0.012, gh + 0.012, 14, 96), 0.011, 0.024, chrome, { closed: true, segs: 8 });
  } else {
    // (One thin bright frame round lamps and grille.)
    const [a, b, y0, y1] = [-0.795, 0.795, 0.618, 0.812];
    for (const y of [y0, y1]) bead(body, caster, 'F', line([a, y], [b, y], 60), 0.007, 0.022, chrome, { segs: 6 });
    for (const x of [a, b]) bead(body, caster, 'F', line([x, y0], [x, y1], 6), 0.007, 0.022, chrome, { segs: 6 });
  }

  // Chrome moulding along each side (the front doors carry their own length of it).
  const st = D.strip;
  const zF = S.zf - 0.15;
  const zR = S.zr + 0.16;
  const mould = (ax, a, b) => bead(body, caster, ax, line([a, st.y], [b, st.y], Math.ceil(Math.abs(b - a) / 0.09)), st.h / 2, 0.009, chrome, { segs: 6 });
  for (const [ax] of sides) {
    mould(ax, zR, D.door[0] - 0.006);
    mould(ax, D.door[1] + 0.006, zF);
  }
  // Drip rails: up the windscreen pillar, along the roof and down behind the rear window.
  for (const [ax] of sides) {
    const rail = [];
    for (let i = 0; i <= 46; i++) {
      const z = C.zRB + 0.09 + ((C.zFB - C.zRB - 0.17) * i) / 46;
      rail.push([z, C.eave(z) + 0.012]);
    }
    bead(body, caster, ax, rail, 0.0075, 0.013, chrome, { only, segs: 5 });
  }
  // Bright frames in the rubber of the windscreen and the rear window.
  bead(body, caster, 't', screenEdge(C, C.wsA, C.wsB), 0.006, 0.007, chrome, { closed: true, only, segs: 5 });
  bead(body, caster, 't', screenEdge(C, C.rwA, C.rwB, C.rwK), 0.006, 0.007, chrome, { closed: true, only, segs: 5 });
  wipers(C, body, caster, chrome);

  // A crease with a bright line down the middle of the bonnet.
  bead(body, caster, 't', line([0, C.zFB + 0.15], [0, S.zf - 0.15], 16), 0.008, 0.008, chrome, { segs: 6 });

  // Amber lamps under the headlamps, and on the front wings.
  if (G) for (const sd of [1, -1]) {
    pod(body, [sd * 0.62, 0.558, S.zf - 0.002], [0.172, 0.058, 0.03], chrome, 6);
    body.cls = LENS_SURF;
    pod(body, [sd * 0.62, 0.558, S.zf + 0.007], [0.156, 0.044, 0.03], col('#d9690c'), 6);
    body.cls = null;
  }
  for (const [ax, sd] of sides) {
    const h = caster.cast(caster.candidates(ax, 1.75, 1.85, 0.68, 0.78, 'lower'), ax, 1.8, 0.735);
    if (!h) continue;
    pod(body, [h.p[0], 0.735, 1.8], [0.018, 0.034, 0.078], chrome, 4);
    body.cls = LENS_SURF;
    pod(body, [h.p[0] + sd * 0.006, 0.735, 1.8], [0.02, 0.024, 0.064], col('#d9690c'), 4);
    body.cls = null;
  }

  // Tail: bright rims round the lamps, a boot handle, a filler cap on the right wing.
  for (const [x, y] of D.tail) {
    for (const sd of [1, -1]) bead(body, caster, 'r', oval(sd * x, y, D.tlamp.rx + 0.009, D.tlamp.ry + 0.009, 5, 48), 0.0075, 0.017, chrome, { closed: true });
  }
  pod(body, [0, 0.805, S.zr - 0.008], [0.27, 0.026, 0.03], chrome, 5);
  pod(body, [0, 0.786, S.zr - 0.012], [0.09, 0.05, 0.026], chrome, 3);
  const fz = D.axles[1] - S.Ra - 0.17;
  const cap = caster.cast(caster.candidates('x', fz - 0.05, fz + 0.05, 0.72, 0.82, 'lower'), 'x', fz, 0.77);
  if (cap) {
    pod(body, [cap.p[0], 0.77, fz], [0.03, 0.094, 0.094], chrome, 2.4);
    pod(body, [cap.p[0] - 0.013, 0.77, fz], [0.014, 0.018, 0.07], chrome, 4);
  }
}

/** Door handle: a lever over its cup. p: on the panel; sd: which way is out. */
export function lever(out, p, sd, chrome = col(CHROME)) {
  pod(out, [p[0] - sd * 0.001, p[1], p[2]], [0.008, 0.05, 0.2], col('#1d1f23'), 5);
  for (const d of [-0.072, 0.072]) pod(out, [p[0] + sd * 0.012, p[1], p[2] + d], [0.034, 0.03, 0.036], chrome, 3.4);
  pod(out, [p[0] + sd * 0.026, p[1], p[2]], [0.016, 0.026, 0.176], chrome, 4);
  pod(out, [p[0] + sd * 0.004, p[1] - 0.048, p[2] - 0.07], [0.01, 0.02, 0.02], chrome, 2.4, null, false);
}
