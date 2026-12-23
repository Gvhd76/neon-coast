import { inForest, forestWay, wayOut } from './Wilds.js';
import { V_ROADS, H_ROADS, ROAD_TYPES, ROUNDABOUTS, CANAL, JUNCTIONS, SQUARE_JUNCTIONS, roadHalf, isStreet } from './CityLayout.js';
import { SQUARE, sqPoint, sqTangent, sqAngle, sqRate, sqQ } from './SquareLayout.js';

// Lane graph for AI drivers (traffic, police, racers) and GPS routing. Right-hand traffic.

export const CROSSWALK_GAP = 0.6; // from intersection box edge to crosswalk
export const CROSSWALK_W = 3.2;
export const STOP_LINE = CROSSWALK_GAP + CROSSWALK_W + 0.5;
export const LANE_START = STOP_LINE + 0.6;

export const SIGNAL = { green: 11, yellow: 3, red: 1.5 };
const CYCLE = 2 * (SIGNAL.green + SIGNAL.yellow + SIGNAL.red);

const DIRS = {
  N: [0, -1],
  S: [0, 1],
  E: [1, 0],
  W: [-1, 0],
};
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const RIGHT_OF = { N: 'E', E: 'S', S: 'W', W: 'N' };
const LEFT_OF = { N: 'W', W: 'S', S: 'E', E: 'N' };

export const rightVec = (dx, dz) => [-dz, dx];

/** Clear distance (metres along the ring) between the middle of a mouth and a ring lane's end. */
const RING_GAP = 18;

export class RoadNetwork {
  constructor() {
    this.nodes = [];
    this.edges = [];
    for (const { id, v, h } of JUNCTIONS) {
      const round = ROUNDABOUTS.find((o) => o.x === v.x && o.z === h.z) || null;
      // Where a road crosses the canal there is no junction: the node only joins the two
      // halves of the road (on the bridge).
      const pass = !isStreet(h);
      this.nodes.push({
        id,
        x: v.x,
        z: h.z,
        hx: round ? round.r : roadHalf(v),
        hz: round ? round.r : pass ? CANAL.half : roadHalf(h),
        vRoad: v,
        hRoad: h,
        round,
        pass,
        ring: null,
        out: {},
        inc: {},
        signal: false,
        offset: (id % 5) * 4.3,
      });
    }
    // The four mouths of the Azadi square: nodes on the ring road.
    for (const { id, arm, road } of SQUARE_JUNCTIONS) {
      const [x, z] = sqPoint(arm.t, SQUARE.w / 2);
      this.nodes.push({ id, x, z, hx: SQUARE.w / 2, hz: SQUARE.w / 2, vRoad: road, hRoad: road, round: null, pass: false, ring: arm, out: {}, inc: {}, signal: false, offset: 0 });
    }
    const link = (A, B, dir, road) => {
      const [dx, dz] = DIRS[dir];
      const [rx, rz] = rightVec(dx, dz);
      // Lanes run on through canal nodes (bridges); elsewhere they stop short of the junction.
      const extA = A.pass ? -LANE_START : dx !== 0 ? A.hx : A.hz;
      const extB = B.pass ? -LANE_START : dx !== 0 ? B.hx : B.hz;
      const type = ROAD_TYPES[road.type];
      const lanes = type.lanes.map((off, k) => {
        const sx = A.x + dx * (extA + LANE_START) + rx * off;
        const sz = A.z + dz * (extA + LANE_START) + rz * off;
        const ex = B.x - dx * (extB + LANE_START) + rx * off;
        const ez = B.z - dz * (extB + LANE_START) + rz * off;
        return { k, off, sx, sz, ex, ez, len: Math.hypot(ex - sx, ez - sz), pts: null };
      });
      this.addEdge({ from: A.id, to: B.id, dir, dx, dz, road, ring: false, speed: type.speed, lanes, length: Math.hypot(B.x - A.x, B.z - A.z) });
    };
    // Each road joins the junctions along it, in order.
    const chain = (list, along, road, fwd, back) => {
      list.sort((a, b) => a[along] - b[along]);
      for (let i = 0; i < list.length - 1; i++) {
        link(list[i], list[i + 1], fwd, road);
        link(list[i + 1], list[i], back, road);
      }
    };
    const ringNode = (r) => this.nodes.filter((n) => n.ring && n.vRoad === r);
    for (const r of V_ROADS) chain([...this.nodes.filter((n) => !n.ring && n.vRoad === r), ...ringNode(r)], 'z', r, 'S', 'N');
    for (const r of H_ROADS) if (isStreet(r)) chain([...this.nodes.filter((n) => !n.ring && n.hRoad === r), ...ringNode(r)], 'x', r, 'E', 'W');
    // The ring itself: one-way, from mouth to mouth.
    const mouths = this.nodes.filter((n) => n.ring);
    mouths.forEach((A, i) => {
      const B = mouths[(i + 1) % mouths.length];
      const mid = SQUARE.w / 2;
      const t0 = A.ring.t + RING_GAP / sqRate(A.ring.t, mid);
      const t1 = A.ring.t + Math.PI / 2 - RING_GAP / sqRate(B.ring.t, mid);
      const lanes = SQUARE.lanes.map((inset, k) => this.curve(k, inset, inset, t0, t1));
      const [dx, dz] = sqTangent((t0 + t1) / 2, mid);
      this.addEdge({ from: A.id, to: B.id, dir: 'R', dx, dz, road: SQUARE, ring: true, t0, t1, speed: SQUARE.speed, lanes, length: lanes[1].len + RING_GAP * 2 });
    });
    for (const n of this.nodes) n.signal = !n.round && !n.pass && !n.ring && Object.keys(n.inc).length >= 3;
    this.nearCache = { x: 1e9, z: 1e9, r: 0, list: [] };
  }

  addEdge(e) {
    e.id = this.edges.length;
    this.edges.push(e);
    this.nodes[e.from].out[e.dir] = e.id;
    this.nodes[e.to].inc[e.dir] = e.id;
  }

  /** A ring lane from angle t0 to t1, drifting from one inset to another (a gentle lane change). */
  curve(k, inset0, inset1, t0, t1) {
    const n = 18;
    const pts = [];
    let len = 0;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const s = Math.max(0, Math.min(1, (f - 0.12) / 0.7));
      const p = sqPoint(t0 + (t1 - t0) * f, inset0 + (inset1 - inset0) * s * s * (3 - 2 * s));
      if (i) len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      pts.push(p);
    }
    return { k, off: inset1, sx: pts[0][0], sz: pts[0][1], ex: pts[n][0], ez: pts[n][1], len, pts };
  }

  /** Points of a lane after fraction t (the end point included). */
  laneRest(l, t = 0) {
    if (!l.pts) return [[l.ex, l.ez]];
    return l.pts.filter((_, i) => i > 0 && i / (l.pts.length - 1) > t + 0.01);
  }

  /** Point and direction at fraction t of a lane: { x, z, dx, dz }. */
  laneAt(l, t) {
    let ax = l.sx;
    let az = l.sz;
    let bx = l.ex;
    let bz = l.ez;
    let f = t;
    if (l.pts) {
      const n = l.pts.length - 1;
      const i = Math.min(n - 1, Math.floor(t * n));
      [ax, az] = l.pts[i];
      [bx, bz] = l.pts[i + 1];
      f = t * n - i;
    }
    const d = Math.hypot(bx - ax, bz - az) || 1;
    return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, dx: (bx - ax) / d, dz: (bz - az) / d };
  }

  /** 'green' | 'yellow' | 'red' for traffic travelling in `dir` into the node. */
  signalFor(node, dir, t) {
    if (!node.signal) return 'green';
    const axis = dir === 'N' || dir === 'S' ? 0 : 1;
    let tt = (t + node.offset) % CYCLE;
    if (tt < 0) tt += CYCLE;
    const half = CYCLE / 2;
    const phase = tt < half ? 0 : 1;
    const local = tt - phase * half;
    if (phase !== axis) return 'red';
    if (local < SIGNAL.green) return 'green';
    if (local < SIGNAL.green + SIGNAL.yellow) return 'yellow';
    return 'red';
  }

  /**
   * Seconds left in which pedestrians may start crossing the road of `axis` (0 = north-south road,
   * 1 = east-west road) at a signalised node; 0 = don't walk. -1 for unsignalled nodes.
   */
  pedWindow(node, axis, t) {
    if (!node || !node.signal) return -1;
    let tt = (t + node.offset) % CYCLE;
    if (tt < 0) tt += CYCLE;
    const half = CYCLE / 2;
    const phase = tt < half ? 0 : 1;
    if (phase === axis) return 0; // that road's traffic is moving
    const local = tt - phase * half;
    // Cross traffic has red for the whole other phase; leave a short clearance at the end.
    return Math.max(0, half - local - 2);
  }

  /** Possible next edges when arriving at the end of `edge`, with turn kind. */
  nextOptions(edge) {
    const B = this.nodes[edge.to];
    const opts = [];
    if (B.ring) {
      // Traffic joins the ring to the right; on the ring it goes on round or leaves to the right.
      const round = this.edges[B.out.R];
      if (!edge.ring) return [{ edge: round, turn: 'right' }];
      return [{ edge: round, turn: 'straight' }, { edge: this.edges[B.out[B.ring.dir]], turn: 'right' }];
    }
    const straight = B.out[edge.dir];
    if (straight !== undefined) opts.push({ edge: this.edges[straight], turn: 'straight' });
    if (B.pass) return opts.length ? opts : [{ edge: this.edges[B.out[OPP[edge.dir]]], turn: 'uturn' }];
    const right = B.out[RIGHT_OF[edge.dir]];
    if (right !== undefined) opts.push({ edge: this.edges[right], turn: 'right' });
    const left = B.out[LEFT_OF[edge.dir]];
    // Left turns only where there is no oncoming traffic (T-junction stems and corners);
    // a roundabout takes every exit.
    if (left !== undefined && (straight === undefined || B.round)) opts.push({ edge: this.edges[left], turn: 'left' });
    if (!opts.length) opts.push({ edge: this.edges[B.out[OPP[edge.dir]]], turn: 'uturn' });
    return opts;
  }

  /** Lane index to use on the next edge for a given turn. */
  laneFor(nextEdge, turn, currentLane) {
    const n = nextEdge.lanes.length;
    if (turn === 'right') return n - 1;
    if (turn === 'left') return 0;
    return Math.min(currentLane, n - 1);
  }

  /** Points (polyline) of the turn from the end of lane `a` into lane `b`. */
  turnPath(edgeA, laneA, edgeB, laneB, steps = 8) {
    const la = edgeA.lanes[laneA];
    const lb = edgeB.lanes[laneB];
    const node = this.nodes[edgeA.to];
    if (node.round) return this.ringPath(node.round, edgeA, la, edgeB, lb);
    if (edgeA.ring && edgeB.ring) {
      // Straight on past a mouth of the square: follow the curve.
      const pts = [];
      const t0 = edgeA.t1;
      const span = edgeB.t0 - t0 + (edgeB.t0 < t0 ? Math.PI * 2 : 0);
      for (let s = 1; s <= steps; s++) pts.push(sqPoint(t0 + (span * s) / steps, la.off + ((lb.off - la.off) * s) / steps));
      return pts;
    }
    const p0x = la.ex;
    const p0z = la.ez;
    const p2x = lb.sx;
    const p2z = lb.sz;
    let p1x;
    let p1z;
    if (edgeA.ring || edgeB.ring) {
      // Joining or leaving the ring: where the two directions of travel meet.
      const u = this.laneAt(la, 1);
      const w = this.laneAt(lb, 0);
      const det = u.dx * w.dz - u.dz * w.dx;
      const k = Math.abs(det) < 0.1 ? 8 : ((p2x - p0x) * w.dz - (p2z - p0z) * w.dx) / det;
      p1x = p0x + u.dx * Math.max(2, Math.min(26, k));
      p1z = p0z + u.dz * Math.max(2, Math.min(26, k));
    } else if (edgeA.dir === edgeB.dir) {
      p1x = (p0x + p2x) / 2;
      p1z = (p0z + p2z) / 2;
    } else if (edgeA.dx !== 0) {
      p1x = p2x;
      p1z = p0z;
    } else {
      p1x = p0x;
      p1z = p2z;
    }
    const pts = [];
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const c = t * t;
      pts.push([a * p0x + b * p1x + c * p2x, a * p0z + b * p1z + c * p2z]);
    }
    return pts;
  }

  /**
   * Through a roundabout: straight in along the lane, counter-clockwise round the ring (seen
   * from above, right-hand traffic) and out along the exit lane.
   */
  ringPath(o, edgeA, la, edgeB, lb) {
    const rc = o.lane;
    // Where the entry and exit lanes meet the circulating lane.
    const inOff = Math.min(Math.abs(la.off), rc - 1);
    const outOff = Math.min(Math.abs(lb.off), rc - 1);
    const ra = Math.sqrt(rc * rc - inOff * inOff);
    const rb = Math.sqrt(rc * rc - outOff * outOff);
    const [arx, arz] = rightVec(edgeA.dx, edgeA.dz);
    const [brx, brz] = rightVec(edgeB.dx, edgeB.dz);
    const ex = o.x - edgeA.dx * ra + arx * inOff;
    const ez = o.z - edgeA.dz * ra + arz * inOff;
    const xx = o.x + edgeB.dx * rb + brx * outOff;
    const xz = o.z + edgeB.dz * rb + brz * outOff;
    // Angles measured with north (-z) as +90°: counter-clockwise on the map is increasing.
    const a0 = Math.atan2(-(ez - o.z), ex - o.x);
    const a1 = Math.atan2(-(xz - o.z), xx - o.x);
    let span = a1 - a0;
    while (span <= 0.25) span += Math.PI * 2;
    const pts = [[(la.ex + ex) / 2, (la.ez + ez) / 2], [ex, ez]];
    const n = Math.max(2, Math.ceil((span * rc) / 3.2));
    for (let k = 1; k < n; k++) {
      const a = a0 + (span * k) / n;
      pts.push([o.x + Math.cos(a) * rc, o.z - Math.sin(a) * rc]);
    }
    pts.push([xx, xz]);
    pts.push([(xx + lb.sx) / 2, (xz + lb.sz) / 2]);
    pts.push([lb.sx, lb.sz]);
    return pts;
  }

  nearestNode(x, z) {
    let best = null;
    let bd = Infinity;
    for (const n of this.nodes) {
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) (bd = d), (best = n);
    }
    return best;
  }

  /** Closest point on any lane: { edge, lane, t, x, z, dx, dz, dist }. filter(edge, lane, dx, dz). */
  nearestLane(x, z, filter = null) {
    let best = null;
    const seg = (e, l, ax, az, bx, bz, i, n) => {
      const vx = bx - ax;
      const vz = bz - az;
      const len2 = vx * vx + vz * vz;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / len2));
      const px = ax + vx * t;
      const pz = az + vz * t;
      const d = Math.hypot(px - x, pz - z);
      if (best && d >= best.dist) return;
      const len = Math.sqrt(len2);
      if (filter && !filter(e, l, vx / len, vz / len)) return;
      best = { edge: e, lane: l.k, t: (i + t) / n, x: px, z: pz, dx: vx / len, dz: vz / len, dist: d };
    };
    for (const e of this.edges) {
      for (const l of e.lanes) {
        if (!l.pts) seg(e, l, l.sx, l.sz, l.ex, l.ez, 0, 1);
        else for (let i = 0; i < l.pts.length - 1; i++) seg(e, l, l.pts[i][0], l.pts[i][1], l.pts[i + 1][0], l.pts[i + 1][1], i, l.pts.length - 1);
      }
    }
    return best;
  }

  /** A* over intersections. Returns array of node ids (inclusive). */
  findPath(fromNode, toNode) {
    if (fromNode === toNode) return [fromNode];
    const N = this.nodes;
    const open = new Set([fromNode]);
    const came = new Map();
    const g = new Map([[fromNode, 0]]);
    const f = new Map([[fromNode, 0]]);
    const h = (a) => Math.abs(N[a].x - N[toNode].x) + Math.abs(N[a].z - N[toNode].z);
    while (open.size) {
      let cur = -1;
      let bf = Infinity;
      for (const o of open) if (f.get(o) < bf) (bf = f.get(o)), (cur = o);
      if (cur === toNode) {
        const path = [cur];
        while (came.has(cur)) path.unshift((cur = came.get(cur)));
        return path;
      }
      open.delete(cur);
      for (const dir in N[cur].out) {
        const e = this.edges[N[cur].out[dir]];
        const tg = g.get(cur) + e.length;
        if (tg < (g.get(e.to) ?? Infinity)) {
          came.set(e.to, cur);
          g.set(e.to, tg);
          f.set(e.to, tg + h(e.to));
          open.add(e.to);
        }
      }
    }
    return null;
  }

  edgeBetween(a, b) {
    const A = this.nodes[a];
    for (const dir in A.out) {
      const e = this.edges[A.out[dir]];
      if (e.to === b) return e;
    }
    return null;
  }

  /**
   * Driving route between two world points as a polyline of lane points
   * (used by police pursuit and the GPS line). Points are [x, z] pairs.
   */
  route(x0, z0, x1, z1, heading = null) {
    const wild = this.throughForest(x0, z0, x1, z1, (...a) => this.route(...a), heading);
    if (wild) return wild;
    // When a heading is known, start on a lane that goes roughly the same way.
    const fx = heading === null ? 0 : Math.sin(heading);
    const fz = heading === null ? 0 : Math.cos(heading);
    const a = (heading !== null && this.nearestLane(x0, z0, (e, l, dx, dz) => dx * fx + dz * fz > -0.2)) || this.nearestLane(x0, z0);
    const b = this.nearestLane(x1, z1);
    return this.connect(a, b, x1, z1);
  }

  /** Into, out of or about in the forest: along its road and, for the city, through one of its gates. */
  throughForest(x0, z0, x1, z1, city, heading) {
    if (inForest(x0) && inForest(x1)) return Math.hypot(x1 - x0, z1 - z0) < 25 ? [[x1, z1]] : forestWay(x0, z0, x1, z1);
    if (inForest(x0)) {
      const out = wayOut(x0, z0, x1, z1);
      return [...out, ...city(...out[out.length - 1], x1, z1)];
    }
    if (inForest(x1)) {
      const inn = wayOut(x1, z1, x0, z0).reverse();
      return [...city(x0, z0, ...inn[0], heading), ...inn, [x1, z1]];
    }
    return null;
  }

  /** The way on foot: either side of the street will do at both ends, so take the shortest. */
  walk(x0, z0, x1, z1) {
    const wild = this.throughForest(x0, z0, x1, z1, (...a) => this.walk(...a.slice(0, 4)));
    if (wild) return wild;
    const sides = (x, z) => {
      const a = this.nearestLane(x, z);
      if (!a) return [];
      const l = a.edge.lanes[a.lane];
      const back = this.nearestLane(x, z, (e, k, dx, dz) => dx * (l.ex - l.sx) + dz * (l.ez - l.sz) < 0);
      return back ? [a, back] : [a];
    };
    let best = [[x1, z1]];
    let len = Infinity;
    const ends = sides(x1, z1);
    for (const a of sides(x0, z0)) {
      for (const b of ends) {
        const pts = this.connect(a, b, x1, z1);
        let d = Math.hypot(pts[0][0] - x0, pts[0][1] - z0);
        for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (d < len) (len = d), (best = pts);
      }
    }
    return best;
  }

  /** From one lane point to another, then on to (x1, z1). */
  connect(a, b, x1, z1) {
    if (!a || !b) return [[x1, z1]];
    const pts = [[a.x, a.z]];
    const la = a.edge.lanes[a.lane];
    if (a.edge === b.edge && b.t >= a.t) {
      // Further along the same street.
      if (la.pts) for (const p of la.pts.filter((_, i) => i / (la.pts.length - 1) > a.t && i / (la.pts.length - 1) < b.t)) pts.push(p);
      pts.push([b.x, b.z], [x1, z1]);
      return pts;
    }
    if (la.pts) pts.push(...this.laneRest(la, a.t));
    const nodes = this.findPath(a.edge.to, b.edge.from);
    if (nodes) {
      let prevEdge = a.edge;
      let lane = 0;
      for (let k = 0; k < nodes.length - 1; k++) {
        const e = this.edgeBetween(nodes[k], nodes[k + 1]);
        if (!e) break;
        const turnLane = e.ring ? 1 : Math.min(lane, e.lanes.length - 1);
        for (const p of this.turnPath(prevEdge, Math.min(lane, prevEdge.lanes.length - 1), e, turnLane, 5)) pts.push(p);
        pts.push(...this.laneRest(e.lanes[turnLane]));
        prevEdge = e;
        lane = turnLane;
      }
      if (prevEdge.to === b.edge.from) {
        const lb = b.edge.lanes[b.lane];
        for (const p of this.turnPath(prevEdge, Math.min(lane, prevEdge.lanes.length - 1), b.edge, b.lane, 5)) pts.push(p);
        if (lb.pts) for (const p of lb.pts.filter((_, i) => i / (lb.pts.length - 1) < b.t)) pts.push(p);
      }
    }
    pts.push([b.x, b.z]);
    pts.push([x1, z1]);
    return pts;
  }

  /** The edges that come within r metres of (x, z) (cached while the point barely moves). */
  edgesNear(x, z, r) {
    const c = this.nearCache;
    if (Math.abs(c.x - x) > 12 || Math.abs(c.z - z) > 12 || c.r !== r) {
      c.x = x;
      c.z = z;
      c.r = r;
      const R = r + 17;
      c.list = this.edges.filter((e) => {
        const l = e.lanes[0];
        const x0 = Math.min(l.sx, l.ex) - (e.ring ? 30 : 0);
        const x1 = Math.max(l.sx, l.ex) + (e.ring ? 30 : 0);
        const z0 = Math.min(l.sz, l.ez) - (e.ring ? 30 : 0);
        const z1 = Math.max(l.sz, l.ez) + (e.ring ? 30 : 0);
        return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) < R;
      });
      c.total = c.list.reduce((s, e) => s + e.lanes[0].len * e.lanes.length, 0);
    }
    return c;
  }

  /**
   * A random spot on a lane, everywhere equally likely: { edge, lane, t, x, z, h }.
   * With `near` = { x, z, r } only streets within r metres are considered.
   */
  randomLanePoint(rng = Math.random, near = null) {
    let e;
    const c = near && this.edgesNear(near.x, near.z, near.r);
    if (c && c.list.length) {
      let u = rng() * c.total;
      e = c.list[c.list.length - 1];
      for (const k of c.list) {
        u -= k.lanes[0].len * k.lanes.length;
        if (u <= 0) {
          e = k;
          break;
        }
      }
    } else e = this.edges[Math.floor(rng() * this.edges.length)];
    const k = Math.floor(rng() * e.lanes.length);
    const t = 0.1 + rng() * 0.8;
    const p = this.laneAt(e.lanes[k], t);
    return { edge: e, lane: k, t, x: p.x, z: p.z, h: Math.atan2(p.dx, p.dz) };
  }

  /** Is someone on the ring about to pass the mouth `node`, seen by a driver `self` waiting to join? */
  mergeBusy(node, self, vehicles) {
    const inset = 5;
    const rate = sqRate(node.ring.t, inset);
    for (const v of vehicles) {
      if (v === self || !v.active || v.speed < 1) continue;
      if (Math.abs(v.x - node.x) > 45 || Math.abs(v.z - node.z) > 45) continue;
      const q = sqQ(v.x, v.z);
      if (q > 1.005 || sqQ(v.x, v.z, 9.8) < 1) continue; // off the ring, or on its inner lane
      let d = node.ring.t - sqAngle(v.x, v.z, inset);
      d = Math.atan2(Math.sin(d), Math.cos(d)) * rate; // metres still to go to the mouth
      if (d > -7 && d < 9 + v.speed * 1.7) return true;
    }
    return false;
  }
}

export { DIRS, OPP, RIGHT_OF, LEFT_OF };
