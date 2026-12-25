// Makes src/world/tehranMap.js (the street graph and the blocks between the streets) from the plan
// in scripts/map/plan.mjs. Run `npm run map` after changing the plan.
//
//   roads  -> smooth curves, cut at every crossing            -> nodes and edges
//   border -> minus the roads, grown to their width           -> blocks with rounded corners
//   big blocks -> cut by small streets until they are walkable -> more roads (and once more)

import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { at, WORLD, EDGE, ROADS, QUARTERS, ZONES, LAKE } from './map/plan.mjs';
import { SQUARE, SQUARE_ARMS, sqPoint, sqQ } from '../src/world/SquareLayout.js';
import { GATES, GATE_HALF } from '../src/world/Wilds.js';
import { ROAD_TYPES } from '../src/world/roadTypes.js';
import { PLOT_TYPES, PLOT_WALK, SIDE_OUT } from '../src/world/plotTypes.js';

const C = createRequire(import.meta.url)('clipper-lib');
const U = 100; // clipper works on whole numbers: centimetres
const toC = (p) => p.map(([x, z]) => ({ X: Math.round(x * U), Y: Math.round(z * U) }));
const fromC = (p) => p.map(({ X, Y }) => [X / U, Y / U]);
const half = (r) => ROAD_TYPES[r.type].width / 2;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const round = (v, k = 100) => Math.round(v * k) / k;

const MERGE = 36; // crossings nearer than this become one
const SNAP = 19; // the end of a road this near to another one joins it
const FILLET = 6; // radius of the corners of the blocks
const BIG = 11500; // blocks larger than this get a street through them (m²)

// ---- Curves -------------------------------------------------------------------------------------

/** A smooth line (centripetal enough for our even points) with a point about every 3 m. */
function curve(pts) {
  if (pts.length === 2) return [pts[0], pts[1]];
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    const L = dist(p1, p2);
    const n = Math.max(2, Math.ceil(L / 3));
    // Tangents scaled to the length of this piece, so that uneven points do not make loops.
    const tan = (a, b, c) => {
      const d = dist(a, c) || 1;
      return [((c[0] - a[0]) / d) * L, ((c[1] - a[1]) / d) * L];
    };
    const m1 = tan(p0, p1, p2);
    const m2 = tan(p1, p2, p3);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([0, 1].map((a) => (2 * t3 - 3 * t2 + 1) * p1[a] + (t3 - 2 * t2 + t) * m1[a] + (-2 * t3 + 3 * t2) * p2[a] + (t3 - t2) * m2[a]));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** Drops the points that make no difference of `tol` metres. */
function simplify(p, tol = 0.06) {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p[p.length - 1]];
  const L = dist(a, b);
  let far = 0;
  let fd = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = L < 1e-6 ? dist(a, p[i]) : Math.abs((b[0] - a[0]) * (p[i][1] - a[1]) - (b[1] - a[1]) * (p[i][0] - a[0])) / L;
    if (d > fd) (fd = d), (far = i);
  }
  if (fd <= tol) return [a, b];
  return [...simplify(p.slice(0, far + 1), tol).slice(0, -1), ...simplify(p.slice(far), tol)];
}

const lengths = (p) => {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + dist(p[i - 1], p[i]));
  return s;
};
/** The point of a line at length s. */
function along(p, S, s) {
  let i = 1;
  while (i < p.length - 1 && S[i] < s) i++;
  const f = Math.max(0, Math.min(1, (s - S[i - 1]) / (S[i] - S[i - 1] || 1)));
  return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f];
}
function nearest(p, S, q) {
  let best = { d: Infinity, s: 0 };
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [p[i - 1], p[i]];
    const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
    const f = Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l2));
    const d = dist(q, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    if (d < best.d) best = { d, s: S[i - 1] + (S[i] - S[i - 1]) * f };
  }
  return best;
}
const slice = (p, S, a, b) => [along(p, S, a), ...p.filter((_, i) => S[i] > a + 0.05 && S[i] < b - 0.05), along(p, S, b)];

function cross(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]];
  const s = [d[0] - c[0], d[1] - c[1]];
  const k = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / k;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

// ---- The graph ----------------------------------------------------------------------------------

const mouth = SQUARE_ARMS.map((a) => sqPoint(a.t, 0));

/** Cuts the roads at their crossings: { nodes: [{ x, z, sq }], edges: [{ r, a, b, pts }] }. */
function graph(roads) {
  const L = roads.map((r) => ({ r, p: r.line, S: lengths(r.line), cuts: [] }));
  const nodes = [];
  const node = (q, pinned = false) => {
    let best = null;
    for (const n of nodes) if (dist([n.x, n.z], q) < MERGE && (!best || dist([n.x, n.z], q) < dist([best.x, best.z], q))) best = n;
    if (best) return best;
    const n = { id: nodes.length, x: q[0], z: q[1], sq: -1, pinned };
    nodes.push(n);
    return n;
  };
  mouth.forEach((m, i) => (node(m, true).sq = i));
  // Ends first: they are where the plan says two roads meet.
  for (const l of L) {
    for (const [s, q] of [[0, l.p[0]], [l.S.at(-1), l.p.at(-1)]]) {
      let to = null;
      for (const o of L) {
        if (o === l) continue;
        const n = nearest(o.p, o.S, q);
        if (n.d < SNAP && (!to || n.d < to.d)) to = { ...n, o };
      }
      const at = to ? along(to.o.p, to.o.S, to.s) : q;
      const n = mouth.some((m) => dist(m, q) < 3) ? node(q) : node(at);
      l.cuts.push({ s, n });
      if (to && n.sq < 0) to.o.cuts.push({ s: to.s, n });
    }
  }
  for (let i = 0; i < L.length; i++) {
    for (let j = i + 1; j < L.length; j++) {
      const [A, B] = [L[i], L[j]];
      for (let a = 1; a < A.p.length; a++) {
        for (let b = 1; b < B.p.length; b++) {
          const [p, q, u, v] = [A.p[a - 1], A.p[a], B.p[b - 1], B.p[b]];
          if (Math.max(p[0], q[0]) < Math.min(u[0], v[0]) || Math.max(u[0], v[0]) < Math.min(p[0], q[0])) continue;
          if (Math.max(p[1], q[1]) < Math.min(u[1], v[1]) || Math.max(u[1], v[1]) < Math.min(p[1], q[1])) continue;
          const k = cross(p, q, u, v);
          if (!k) continue;
          const sa = A.S[a - 1] + (A.S[a] - A.S[a - 1]) * k.t;
          const sb = B.S[b - 1] + (B.S[b] - B.S[b - 1]) * k.u;
          const n = node(along(A.p, A.S, sa));
          A.cuts.push({ s: sa, n });
          B.cuts.push({ s: sb, n });
        }
      }
    }
  }
  const edges = [];
  for (const l of L) {
    l.cuts.sort((a, b) => a.s - b.s);
    const cuts = l.cuts.filter((c, i) => i === 0 || c.n !== l.cuts[i - 1].n);
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1], cuts[i]];
      if (a.n === b.n || b.s - a.s < 1) continue;
      let pts = slice(l.p, l.S, a.s, b.s);
      // Bend the ends onto the crossing over the first few metres.
      const T = lengths(pts);
      const [da, db] = [[a.n.x - pts[0][0], a.n.z - pts[0][1]], [b.n.x - pts.at(-1)[0], b.n.z - pts.at(-1)[1]]];
      const len = T.at(-1);
      if (pts.length === 2 && (Math.hypot(...da) > 0.5 || Math.hypot(...db) > 0.5)) pts = [pts[0], pts[1]];
      const reach = Math.min(45, len);
      const w = (d) => (d >= reach ? 0 : (1 - d / reach) ** 2 * (1 + (2 * d) / reach));
      pts = pts.map((q, k) => [q[0] + da[0] * w(T[k]) + db[0] * w(len - T[k]), q[1] + da[1] * w(T[k]) + db[1] * w(len - T[k])]);
      if (edges.some((e) => (e.a === a.n.id && e.b === b.n.id) || (e.a === b.n.id && e.b === a.n.id))) continue;
      edges.push({ r: l.r, a: a.n.id, b: b.n.id, pts: simplify(pts) });
    }
  }
  return { nodes, edges };
}

// ---- Blocks ---------------------------------------------------------------------------------------

function offset(paths, d, open = false) {
  const o = new C.ClipperOffset(2, 0.02 * U);
  o.AddPaths(paths, C.JoinType.jtRound, open ? C.EndType.etOpenRound : C.EndType.etClosedPolygon);
  const out = new C.Paths();
  o.Execute(out, d * U);
  return out;
}
function clip(op, A, B) {
  const c = new C.Clipper();
  c.AddPaths(A, C.PolyType.ptSubject, true);
  c.AddPaths(B, C.PolyType.ptClip, true);
  const out = new C.Paths();
  c.Execute(op, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return out;
}
/** The part of the sheet nearer to each quarter than to any other. */
const seeds = QUARTERS.map(([, p]) => at(p));
const cells = seeds.map((s) => {
  let p = [[WORLD.x0 - 50, WORLD.z0 - 50], [WORLD.x1 + 50, WORLD.z0 - 50], [WORLD.x1 + 50, WORLD.z1 + 50], [WORLD.x0 - 50, WORLD.z1 + 50]];
  for (const o of seeds) {
    if (o === s) continue;
    const n = [o[0] - s[0], o[1] - s[1]];
    const f = ([x, z]) => (x - (s[0] + o[0]) / 2) * n[0] + (z - (s[1] + o[1]) / 2) * n[1];
    p = p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length];
      const [u, v] = [f(a), f(b)];
      const t = u / (u - v);
      const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return [...(u <= 0 ? [a] : []), ...(u < 0 !== v < 0 ? [m] : [])];
    });
  }
  return p;
});
const { ctUnion, ctDifference, ctIntersection } = C.ClipType;
const ellipse = (grow) => Array.from({ length: 72 }, (_, i) => sqPoint((-i / 72) * Math.PI * 2, -grow));

function blocksOf(g) {
  let roads = [toC(ellipse(0))];
  let near = [];
  for (const e of g.edges) {
    const line = toC(e.pts);
    roads = clip(ctUnion, roads, offset([line], half(e.r), true));
    near = clip(ctUnion, near, offset([line], half(e.r) + 70, true));
  }
  const sheet = [[WORLD.x0, WORLD.z0], [WORLD.x1, WORLD.z0], [WORLD.x1, WORLD.z1], [WORLD.x0, WORLD.z1]];
  // The border of the plan, but nowhere far from a road, and always round one.
  let edge = clip(ctIntersection, [toC(EDGE.map(at))], near);
  edge = clip(ctUnion, edge, offset(g.edges.map((e) => toC(e.pts)), 31, true));
  edge = offset(offset(edge, -9), 9);
  edge = clip(ctIntersection, edge, [toC(sheet)]).filter((p) => C.Clipper.Area(p) > 0); // (no gaps inside the city)
  for (const { z } of GATES) roads = clip(ctUnion, roads, [toC([[500, z - GATE_HALF], [530, z - GATE_HALF], [530, z + GATE_HALF], [500, z + GATE_HALF]])]);
  let land = clip(ctDifference, edge, roads);
  land = offset(offset(land, -FILLET), FILLET);
  // The strip outside the outermost streets goes all round the city: cut it where the quarters meet.
  const isRing = (p) => Math.max(...p.map((k) => k.X)) - Math.min(...p.map((k) => k.X)) > 900 * U;
  const ring = land.filter(isRing);
  land = [...land.filter((p) => !isRing(p)), ...cells.flatMap((c) => clip(ctIntersection, ring, [toC(c)]))];
  return { land: land.filter((p) => C.Clipper.Area(p) / U / U > 90), edge, roads };
}

const area = (p) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2;
function centre(p) {
  const A = area(p);
  let [x, z] = [0, 0];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    const k = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * k;
    z += (a[1] + b[1]) * k;
  });
  return [x / 6 / A, z / 6 / A];
}
const inside = (p, x, z) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = [p[i], p[j]];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

const quarters = QUARTERS.map(([id, p, rank]) => ({ id, x: at(p)[0], z: at(p)[1], rank }));
const quarterAt = (x, z) => quarters.reduce((b, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(b.x - x, b.z - z) ? q : b));
const zoneOf = (id) => Object.keys(ZONES).find((k) => ZONES[k].includes(id)) || 'city';

/** The best small street through a big block: from road to road, square to both, about in the middle. */
function streetThrough(poly, g) {
  const [cx, cz] = centre(poly);
  let best = null;
  const total = Math.abs(area(poly));
  for (let k = 0; k < 36; k++) {
    const a = (k / 36) * Math.PI;
    const d = [Math.cos(a), Math.sin(a)];
    for (let o = -90; o <= 90; o += 6) {
      const c = [cx - d[1] * o, cz + d[0] * o];
      if (!inside(poly, ...c)) continue;
      const ends = [];
      let square = 1;
      for (const s of [1, -1]) {
        // To the first road that way.
        const far = [c[0] + d[0] * s * 420, c[1] + d[1] * s * 420];
        let hit = null;
        for (const e of g.edges) {
          for (let i = 1; i < e.pts.length; i++) {
            const x = cross(c, far, e.pts[i - 1], e.pts[i]);
            if (x && (!hit || x.t < hit.t)) hit = { t: x.t, e, i };
          }
        }
        if (!hit) break;
        const q = [c[0] + (far[0] - c[0]) * hit.t, c[1] + (far[1] - c[1]) * hit.t];
        const [u, v] = [hit.e.pts[hit.i - 1], hit.e.pts[hit.i]];
        const l = dist(u, v);
        const sin = Math.abs((d[0] * (v[1] - u[1]) - d[1] * (v[0] - u[0])) / l);
        if (sin < 0.8) break;
        square = Math.min(square, sin);
        const m = g.nodes.reduce((b, n) => Math.min(b, dist([n.x, n.z], q)), 1e9);
        if (m < (total > 2 * BIG ? 34 : 44) || sqQ(...q, -14) < 1) break;
        // Nothing but this block on the way.
        const inBlock = nearestOut(poly, c, q, half(hit.e.r));
        if (!inBlock) break;
        ends.push(q);
      }
      if (ends.length < 2) continue;
      const len = dist(...ends);
      if (len < 62) continue;
      const side = poly.reduce((s, p, i) => {
        const b = poly[(i + 1) % poly.length];
        const f = (q) => Math.max(0, (q[0] - c[0]) * -d[1] + (q[1] - c[1]) * d[0]);
        return s + (f(p) + f(b)) * 0.5 * ((b[0] - p[0]) * d[0] + (b[1] - p[1]) * d[1]);
      }, 0);
      const share = Math.min(Math.abs(side) / total, 1 - Math.abs(side) / total);
      if (share < 0.2) continue;
      const score = share * 2 + square * 1.6 - len / 260;
      if (!best || score > best.score) best = { score, ends };
    }
  }
  return best?.ends || null;
}
/** Is the way from c to the road at q inside the block until just before the road? */
function nearestOut(poly, c, q, w) {
  const L = dist(c, q);
  for (let s = 4; s < L - w - 4; s += 4) if (!inside(poly, c[0] + ((q[0] - c[0]) * s) / L, c[1] + ((q[1] - c[1]) * s) / L)) return false;
  return true;
}

// ---- Put it together ---------------------------------------------------------------------------------

// (The openings in the wall to the forest are roads too: see blocksOf.)
const roads = ROADS.map(([id, type, pts]) => ({ id, type, line: curve(pts.map(at)) }));
let g = graph(roads);
let names = 0;
for (let turn = 0; turn < 12; turn++) {
  const big = blocksOf(g)
    .land.map(fromC)
    .filter((p) => {
      if (area(p) < BIG) return false;
      const z = zoneOf(quarterAt(...centre(p)).id);
      return z === 'city' || z === 'tall' || z === 'bazaar' || (z === 'industry' && area(p) > 2 * BIG);
    });
  let added = 0;
  for (const p of big) {
    const ends = streetThrough(p, g);
    if (!ends) continue;
    // (Not two in one go that end at the same place.)
    if (roads.slice(ROADS.length).some((r) => r.turn === turn && r.line.some((q) => ends.some((e) => dist(e, q) < 44)))) continue;
    roads.push({ id: `s${names}`, type: 'minor', line: ends, turn });
    names++;
    added++;
  }
  if (!added) break;
  g = graph(roads);
}

const { land, edge } = blocksOf(g);
// Nodes on the way of a single road are no crossings; drop them by joining their two edges.
for (;;) {
  const n = g.nodes.find((k) => {
    if (k.gone || k.sq >= 0) return false;
    const es = g.edges.filter((e) => e.a === k.id || e.b === k.id);
    return es.length === 2 && es[0].r === es[1].r;
  });
  if (!n) break;
  const [e, f] = g.edges.filter((k) => k.a === n.id || k.b === n.id);
  const p = e.b === n.id ? e.pts : e.pts.slice().reverse();
  const q = f.a === n.id ? f.pts : f.pts.slice().reverse();
  const j = { r: e.r, a: e.b === n.id ? e.a : e.b, b: f.a === n.id ? f.b : f.a, pts: [...p, ...q.slice(1)] };
  g.edges = g.edges.filter((k) => k !== e && k !== f);
  g.edges.push(j);
  n.gone = true;
}
const used = g.nodes.filter((n) => g.edges.some((e) => e.a === n.id || e.b === n.id));
const newId = new Map(used.map((n, i) => [n.id, i]));
const shore = LAKE.map(at);
const edgePaths = edge.map(fromC).map((p) => {
  const q = [...p, p[0]];
  return { p: q, S: lengths(q) };
});
const blocks = land.map(fromC).map((raw) => {
  let p = simplify([...raw, raw[0]], 0.05).slice(0, -1);
  if (area(p) < 0) p = p.reverse(); // counter-clockwise in (x, z): the outside is on the right of (dz, -dx)
  const [cx, cz] = centre(p);
  const lake = shore.some(([x, z]) => inside(p, x, z));
  const q = lake ? quarters.find((k) => k.id === 'chitgar') : quarterAt(cx, cz);
  // Sides on the city's border have no street in front of them.
  const rim = p.map((a, i) => {
    const b = p[(i + 1) % p.length];
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (edgePaths.some((e) => nearest(e.p, e.S, m).d < 0.6)) return '1';
    // (2: where two pieces of the same strip meet.)
    const d = g.edges.reduce((k, e) => Math.min(k, nearest(e.pts, lengths(e.pts), m).d - half(e.r)), 1e9);
    return d > 3.2 && sqQ(...m, -3) > 1 ? '2' : '0';
  });
  return { quarter: q.id, zone: lake ? 'lake' : zoneOf(q.id), area: Math.round(area(p)), cx: round(cx, 10), cz: round(cz, 10), rim: rim.join(''), pts: p.flat().map((v) => round(v)), lot: lotOf(p) };
});
/** What a block has inside its pavement. */
function lotOf(p) {
  return offset([toC(p)], -PLOT_WALK)
    .filter((q) => C.Clipper.Area(q) / U / U > 25)
    .map((q) => simplify([...fromC(q), fromC(q)[0]], 0.12).slice(0, -1).flat().map((v) => round(v, 10)));
}

// ---- The places of the game: a spot along a street for each ------------------------------------------

const plots = [];
for (const t of PLOT_TYPES) {
  const want = quarters.find((q) => q.id === t.near);
  const [hw, hd] = [(t.x1 - t.x0) / 2, (t.z1 - t.z0) / 2];
  const [fx, fz] = SIDE_OUT[t.front];
  const [deep, wide] = fx ? [hw, hd] : [hd, hw];
  let best = null;
  blocks.forEach((b, bi) => {
    if (!['city', 'tall', 'bazaar'].includes(b.zone) || Math.hypot(b.cx - want.x, b.cz - want.z) > 420) return;
    const p = [];
    for (let i = 0; i < b.pts.length; i += 2) p.push([b.pts[i], b.pts[i + 1]]);
    const ring = [...p, p[0]];
    const S = lengths(ring);
    for (let s = 0; s < S.at(-1); s += 3) {
      const i = S.findIndex((v) => v > s) - 1;
      if (b.rim[i] !== '0') continue;
      const m = along(ring, S, s);
      // The line of the kerb over the width of the plot, and the way out to the street.
      const [u, v] = [along(ring, S, Math.max(0, s - 15)), along(ring, S, Math.min(S.at(-1), s + 15))];
      const l = dist(u, v);
      if (l < 28) continue;
      let out = [(v[1] - u[1]) / l, -(v[0] - u[0]) / l];
      if (inside(p, m[0] + out[0] * 2, m[1] + out[1] * 2)) out = [-out[0], -out[1]];
      const c = [m[0] - out[0] * (deep + 0.4), m[1] - out[1] * (deep + 0.4)];
      const h = Math.atan2(out[0], out[1]) - Math.atan2(fx, fz);
      const at2 = (x, z) => [c[0] + x * Math.cos(h) + z * Math.sin(h), c[1] - x * Math.sin(h) + z * Math.cos(h)];
      let ok = true;
      for (let a = -1; a <= 1.001 && ok; a += 0.2) {
        for (const q of [at2(a * hw, -hd), at2(a * hw, hd), at2(-hw, a * hd), at2(hw, a * hd)]) {
          if (!inside(p, ...q)) ok = false;
          for (const o of plots) {
            const [dx, dz] = [q[0] - o.x, q[1] - o.z];
            const [lx, lz] = [dx * Math.cos(o.h) - dz * Math.sin(o.h), dx * Math.sin(o.h) + dz * Math.cos(o.h)];
            if (Math.abs(lx) < o.hw + 4 && Math.abs(lz) < o.hd + 4) ok = false;
          }
        }
      }
      // The front is all along the kerb (or nearly).
      const front = [-0.85, 0, 0.85].map((a) => nearest(ring, S, at2(fx ? fx * hw : a * hw, fx ? a * hd : fz * hd)).d);
      if (!ok || Math.max(...front) > 3) continue;
      const score = Math.hypot(c[0] - want.x, c[1] - want.z) + Math.max(...front) * 8;
      if (!best || score < best.score) best = { score, id: t.id, block: bi, x: c[0], z: c[1], h: Math.atan2(Math.sin(h), Math.cos(h)), hw, hd };
      void wide;
    }
  });
  if (!best) throw new Error(`no room for ${t.id}`);
  plots.push(best);
}
console.log(plots.map((p) => `${p.id}: ${quarterAt(p.x, p.z).id} ${Math.round(p.x)},${Math.round(p.z)} ${Math.round(p.score)}`).join(' | '));

const usedRoads = roads.filter((r) => g.edges.some((e) => e.r === r));
const out = {
  roads: usedRoads.map(({ id, type }) => ({ id, type })),
  nodes: used.map((n) => (n.sq >= 0 ? [round(n.x), round(n.z), n.sq] : [round(n.x), round(n.z)])),
  edges: g.edges.map((e) => [usedRoads.indexOf(e.r), newId.get(e.a), newId.get(e.b), e.pts.flat().map((v) => round(v))]),
  blocks,
  edge: edge.map(fromC).filter((p) => Math.abs(area(p)) > 5000).map((p) => simplify([...p, p[0]], 0.3).slice(0, -1).flat().map((v) => round(v, 10))),
  lake: shore.flat().map((v) => round(v, 10)),
  plots: plots.map(({ id, block, x, z, h }) => ({ id, block, x: round(x), z: round(z), h: round(h, 10000) })),
  quarters: quarters.map((q) => ({ ...q, x: round(q.x, 1), z: round(q.z, 1) })),
};
const list = (a) => `[\n${a.map((v) => `  ${JSON.stringify(v)},`).join('\n')}\n]`;
writeFileSync(
  new URL('../src/world/tehranMap.js', import.meta.url),
  `// Made by scripts/bake-map.mjs from scripts/map/plan.mjs. Do not change it by hand: npm run map\n\nexport const MAP_WORLD = ${JSON.stringify(WORLD)};\n${Object.entries(out)
    .map(([k, v]) => `/** ${{ roads: 'the streets', nodes: 'crossings: [x, z, (arm of the Azadi square)]', edges: 'pieces of street: [road, from, to, [x, z, ...]]', blocks: 'what lies between the streets: outline (x, z, ...), rim = sides on the border, lot = inside the pavement', plots: 'where the places of plotTypes.js are: middle and turn', edge: 'the border of the city', lake: 'shore of the lake', quarters: 'neighbourhoods: where the name stands; rank 1 = always shown' }[k]} */\nexport const MAP_${k.toUpperCase()} = ${k === 'lake' ? JSON.stringify(v) : list(v)};\n`)
    .join('')}`,
);
let len = 0;
for (const e of g.edges) len += lengths(e.pts).at(-1);
console.log({ roads: out.roads.length, nodes: out.nodes.length, edges: out.edges.length, blocks: blocks.length, km: round(len / 1000, 10), built: blocks.reduce((s, b) => s + b.area, 0), side: names });
const empty = quarters.filter((q) => !blocks.some((b) => b.quarter === q.id)).map((q) => q.id);
if (empty.length) console.log('no block of their own:', empty.join(', '));
