import { V_ROADS, H_ROADS, ROAD_TYPES, ROUNDABOUTS, CANAL, roadHalf, isStreet } from './CityLayout.js';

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

export class RoadNetwork {
  constructor() {
    this.nodes = [];
    this.edges = [];
    const ni = (i, j) => i * H_ROADS.length + j;
    V_ROADS.forEach((vr, i) => {
      H_ROADS.forEach((hr, j) => {
        const round = ROUNDABOUTS.find((o) => o.x === vr.x && o.z === hr.z) || null;
        // Where a road crosses the canal there is no junction: the node only joins the two
        // halves of the road (on the bridge).
        const pass = !isStreet(hr);
        this.nodes.push({
          id: ni(i, j),
          i,
          j,
          x: vr.x,
          z: hr.z,
          hx: round ? round.r : roadHalf(vr),
          hz: round ? round.r : pass ? CANAL.half : roadHalf(hr),
          vRoad: vr,
          hRoad: hr,
          round,
          pass,
          out: {},
          inc: {},
          signal: false,
          offset: ((i * 7 + j * 13) % 5) * 4.3,
        });
      });
    });
    const link = (a, b, dir, road) => {
      const A = this.nodes[a];
      const B = this.nodes[b];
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
        return { k, off, sx, sz, ex, ez, len: Math.hypot(ex - sx, ez - sz) };
      });
      const e = { id: this.edges.length, from: a, to: b, dir, dx, dz, road, speed: type.speed, lanes, length: Math.hypot(B.x - A.x, B.z - A.z) };
      this.edges.push(e);
      A.out[dir] = e.id;
      B.inc[dir] = e.id;
    };
    for (let i = 0; i < V_ROADS.length; i++) {
      for (let j = 0; j < H_ROADS.length; j++) {
        if (i + 1 < V_ROADS.length && isStreet(H_ROADS[j])) {
          link(ni(i, j), ni(i + 1, j), 'E', H_ROADS[j]);
          link(ni(i + 1, j), ni(i, j), 'W', H_ROADS[j]);
        }
        if (j + 1 < H_ROADS.length) {
          link(ni(i, j), ni(i, j + 1), 'S', V_ROADS[i]);
          link(ni(i, j + 1), ni(i, j), 'N', V_ROADS[i]);
        }
      }
    }
    for (const n of this.nodes) n.signal = !n.round && !n.pass && Object.keys(n.inc).length >= 3;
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
    const p0x = la.ex;
    const p0z = la.ez;
    const p2x = lb.sx;
    const p2z = lb.sz;
    let p1x;
    let p1z;
    if (edgeA.dir === edgeB.dir) {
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

  /** Closest point on any lane: { edge, lane, t, x, z, dist }. */
  nearestLane(x, z, filter = null) {
    let best = null;
    for (const e of this.edges) {
      for (const l of e.lanes) {
        const vx = l.ex - l.sx;
        const vz = l.ez - l.sz;
        let t = ((x - l.sx) * vx + (z - l.sz) * vz) / (vx * vx + vz * vz);
        t = Math.max(0, Math.min(1, t));
        const px = l.sx + vx * t;
        const pz = l.sz + vz * t;
        const d = Math.hypot(px - x, pz - z);
        if ((!best || d < best.dist) && (!filter || filter(e, l))) best = { edge: e, lane: l.k, t, x: px, z: pz, dist: d };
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
    // When a heading is known, start on a lane that goes roughly the same way.
    const fx = heading === null ? 0 : Math.sin(heading);
    const fz = heading === null ? 0 : Math.cos(heading);
    const a = (heading !== null && this.nearestLane(x0, z0, (e) => e.dx * fx + e.dz * fz > -0.2)) || this.nearestLane(x0, z0);
    const b = this.nearestLane(x1, z1);
    if (!a || !b) return [[x1, z1]];
    const nodes = this.findPath(a.edge.to, b.edge.from);
    const pts = [[a.x, a.z]];
    if (nodes) {
      let prevEdge = a.edge;
      let lane = 0;
      for (let k = 0; k < nodes.length - 1; k++) {
        const e = this.edgeBetween(nodes[k], nodes[k + 1]);
        if (!e) break;
        const turnLane = Math.min(lane, e.lanes.length - 1);
        for (const p of this.turnPath(prevEdge, Math.min(lane, prevEdge.lanes.length - 1), e, turnLane, 5)) pts.push(p);
        const l = e.lanes[turnLane];
        pts.push([l.ex, l.ez]);
        prevEdge = e;
        lane = turnLane;
      }
      if (prevEdge !== b.edge && prevEdge.to === b.edge.from) {
        for (const p of this.turnPath(prevEdge, 0, b.edge, 0, 5)) pts.push(p);
      }
    }
    pts.push([b.x, b.z]);
    pts.push([x1, z1]);
    return pts;
  }

  randomLanePoint(rng = Math.random) {
    const e = this.edges[Math.floor(rng() * this.edges.length)];
    const k = Math.floor(rng() * e.lanes.length);
    const l = e.lanes[k];
    const t = 0.1 + rng() * 0.8;
    return { edge: e, lane: k, t, x: l.sx + (l.ex - l.sx) * t, z: l.sz + (l.ez - l.sz) * t };
  }
}

export { DIRS, OPP, RIGHT_OF, LEFT_OF };
