import { SQUARE, sqPoint } from '../world/SquareLayout.js';
import { wrapAngle } from '../core/math.js';
import { theRoads } from '../world/RoadNetwork.js';

// The way the drivers of a mission go: a smooth line through the city, written in the data files as
// a list of
//   [x, z]            a crossing (or a point on the middle of a street): driven on the right-hand side
//   { via: [[x, z]] } along the streets like the traffic, past all of these points
//   { raw: [[x, z]] } points driven through exactly (alleys, parks)
//   { ring: [a, b] }  round Azadi square, from angle a to b (0 = east, 0.25 = north, 0.5 = west, 0.75 = south;
//                     the traffic goes round with growing numbers)

const STEP = 2.5;

const TURN_BACK = 2000; // (metres; what turning round on the spot counts for)

/** Length of the way from one lane point to another, with turning back made very long. */
function reach(roads, a, b) {
  if (a.edge === b.edge && b.t > a.t) return (b.t - a.t) * a.edge.length;
  const nodes = roads.findPath(a.edge.to, b.edge.from);
  if (!nodes) return Infinity;
  const way = [a.edge, ...nodes.slice(1).map((n, i) => roads.edgeBetween(nodes[i], n)), b.edge];
  let len = (1 - a.t) * a.edge.length + b.t * b.edge.length;
  way.forEach((e, i) => {
    if (i && i < way.length - 1) len += e.length;
    if (i && !e.ring && e.dir === way[i - 1].dir) len += TURN_BACK;
  });
  return len;
}

/** The way of the traffic, in the lane next to the middle of the street, past every one of `points`. */
function along(points) {
  const roads = theRoads();
  // Both directions of the street at every point; the shortest way through all of them.
  const ways = points.map(([x, z]) => {
    const a = roads.nearestLane(x, z);
    const b = a.edge.ring ? null : roads.nearestLane(x, z, (e, _, dx, dz) => dx * a.dx + dz * a.dz < -0.5);
    return [a, b && b.edge.dir === a.edge.dir ? b : null].filter(Boolean).map((p) => ({ ...p, lane: 0, ...roads.laneAt(p.edge.lanes[0], p.t), len: 0, from: null }));
  });
  for (let i = 1; i < ways.length; i++) {
    for (const p of ways[i]) {
      p.len = Infinity;
      for (const q of ways[i - 1]) {
        const len = q.len + reach(roads, q, p);
        if (len < p.len) (p.len = len), (p.from = q);
      }
    }
  }
  const on = [ways.at(-1).reduce((p, q) => (q.len < p.len ? q : p))];
  while (on[0].from) on.unshift(on[0].from);
  const out = [[on[0].x, on[0].z]];
  for (let i = 1; i < on.length; i++) {
    for (const [x, z] of roads.connect(on[i - 1], on[i], on[i].x, on[i].z).slice(1)) {
      const [px, pz] = out[out.length - 1];
      if (Math.hypot(x - px, z - pz) > 0.4) out.push([x, z]);
    }
  }
  return out;
}

/** Moves the crossings to the right-hand lane and puts everything in one list of [x, z, raw]. */
function lay(spec, off) {
  const all = [];
  for (const p of spec) {
    if (p.raw) for (const [x, z] of p.raw) all.push([x, z, true]);
    else if (p.via) for (const [x, z] of along(p.via)) all.push([x, z, true]);
    else if (p.ring) {
      const [a, b] = p.ring;
      const n = Math.max(2, Math.ceil(Math.abs(b - a) * 40));
      for (let i = 0; i <= n; i++) all.push([...sqPoint((a + ((b - a) * i) / n) * Math.PI * 2, SQUARE.lanes[1]), true]);
    } else all.push([p[0], p[1], false]);
  }
  return all.map(([x, z, raw], i) => {
    if (raw) return [x, z];
    const dir = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; // to the right of the way
    };
    const a = i > 0 ? dir(all[i - 1], all[i]) : dir(all[i], all[i + 1]);
    const b = i < all.length - 1 ? dir(all[i], all[i + 1]) : a;
    const k = off / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
    return [x + (a[0] + b[0]) * k, z + (a[1] + b[1]) * k];
  });
}

/** Rounds the corners (as far as the streets between them allow). */
function smooth(P, round) {
  const out = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const [px, pz] = P[i - 1];
    const [cx, cz] = P[i];
    const [nx, nz] = P[i + 1];
    const li = Math.hypot(cx - px, cz - pz) || 1;
    const lo = Math.hypot(nx - cx, nz - cz) || 1;
    const cos = ((cx - px) * (nx - cx) + (cz - pz) * (nz - cz)) / (li * lo);
    if (cos > 0.97) {
      out.push(P[i]);
      continue;
    }
    const k = Math.min(round, li * 0.48, lo * 0.48);
    const ax = cx - ((cx - px) / li) * k;
    const az = cz - ((cz - pz) / li) * k;
    const bx = cx + ((nx - cx) / lo) * k;
    const bz = cz + ((nz - cz) / lo) * k;
    for (let s = 0; s <= 8; s++) {
      const u = s / 8;
      out.push([(1 - u) * (1 - u) * ax + 2 * (1 - u) * u * cx + u * u * bx, (1 - u) * (1 - u) * az + 2 * (1 - u) * u * cz + u * u * bz]);
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

export class Track {
  /** off: metres right of the middle of the street; round: how early a corner begins. */
  constructor(spec, { off = 4, round = 9 } = {}) {
    const line = smooth(lay(spec, off), round);
    // Evenly spaced points, so that a place on the way is a number: the metres from its start.
    const X = (this.X = [line[0][0]]);
    const Z = (this.Z = [line[0][1]]);
    let left = STEP;
    for (let i = 1; i < line.length; i++) {
      let [x, z] = line[i - 1];
      const [tx, tz] = line[i];
      let l = Math.hypot(tx - x, tz - z);
      while (l >= left) {
        x += ((tx - x) / l) * left;
        z += ((tz - z) / l) * left;
        l -= left;
        left = STEP;
        X.push(x);
        Z.push(z);
      }
      left -= l;
    }
    this.n = X.length;
    this.length = (this.n - 1) * STEP;
    // How tight the way is at each point (1 / radius).
    this.bend = X.map((_, i) => {
      const a = Math.max(0, i - 2);
      const b = Math.min(this.n - 1, i + 2);
      if (i <= a || b <= i) return 0;
      const h0 = Math.atan2(X[i] - X[a], Z[i] - Z[a]);
      const h1 = Math.atan2(X[b] - X[i], Z[b] - Z[i]);
      return Math.abs(wrapAngle(h1 - h0)) / (((b - a) / 2) * STEP);
    });
  }

  /** The place s metres along the way: { x, z, h }. */
  at(s, out = {}) {
    const k = Math.max(0, Math.min(this.n - 1.001, s / STEP));
    const i = Math.floor(k);
    const u = k - i;
    const { X, Z } = this;
    out.x = X[i] + (X[i + 1] - X[i]) * u;
    out.z = Z[i] + (Z[i + 1] - Z[i]) * u;
    out.h = Math.atan2(X[i + 1] - X[i], Z[i + 1] - Z[i]);
    return out;
  }

  /** How far along the way (x, z) is, looking from `s` a little back and `ahead` metres on. */
  find(x, z, s = 0, ahead = 40, back = 12) {
    const { X, Z } = this;
    const i0 = Math.max(0, Math.floor((s - back) / STEP));
    const i1 = Math.min(this.n - 2, Math.ceil((s + ahead) / STEP));
    let best = s;
    let bd = Infinity;
    for (let i = i0; i <= i1; i++) {
      const vx = X[i + 1] - X[i];
      const vz = Z[i + 1] - Z[i];
      const u = Math.max(0, Math.min(1, ((x - X[i]) * vx + (z - Z[i]) * vz) / (vx * vx + vz * vz)));
      const d = (X[i] + vx * u - x) ** 2 + (Z[i] + vz * u - z) ** 2;
      if (d < bd) (bd = d), (best = (i + u) * STEP);
    }
    this.off = Math.sqrt(bd); // metres beside the way
    return best;
  }

  /** The speed to have at each point, for tyres that hold `lat` and brakes of `brake` m/s². */
  speeds(lat, brake, top) {
    const v = this.bend.map((b) => Math.min(top, Math.sqrt(lat / Math.max(b, 1e-3))));
    for (let i = this.n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * STEP));
    return v;
  }
}

export const atSpeed = (list, s) => list[Math.max(0, Math.min(list.length - 1, Math.round(s / STEP)))];
