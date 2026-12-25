import { inForest, forestWay, wayOut } from './Wilds.js';
import { ROAD_TYPES, CROSSINGS, STREET_PIECES } from './CityLayout.js';
import { SQUARE, SQUARE_ARMS, sqPoint, sqTangent, sqAngle, sqRate, sqQ } from './SquareLayout.js';

// Lane graph for AI drivers (traffic, police, racers) and GPS routing. Right-hand traffic.
//
// Every piece of street is two edges, one each way, and meets its crossings at any angle. At a
// crossing an arm goes by the number of its piece (`e.dir`, the keys of `node.out`, `node.inc` and
// `node.phase`); the ring of the Azadi square is arm 'R'.

export const CROSSWALK_GAP = 0.6; // from intersection box edge to crosswalk
export const CROSSWALK_W = 3.2;
export const STOP_LINE = CROSSWALK_GAP + CROSSWALK_W + 0.5;
export const LANE_START = STOP_LINE + 0.6;

export const SIGNAL = { green: 11, yellow: 3, red: 1.5 };
const CYCLE = 2 * (SIGNAL.green + SIGNAL.yellow + SIGNAL.red);

export const rightVec = (dx, dz) => [-dz, dx];

/** Clear distance (metres along the ring) between the middle of a mouth and a ring lane's end. */
const RING_GAP = 18;
/** The corners of the blocks are round: the crossing reaches a little further than where the kerbs would meet. */
const ROUND = 2.4;
const LANE_MIN = 4; // the shortest lane between two crossings
const STEP = 4; // metres between the points of a bent lane
const CELL = 40; // squares of the map by which lanes are filed

/** A bent line one can walk along: at(s) = [x, z, dx, dz] at s metres from its start. */
export class Line {
  constructor(pts) {
    this.pts = pts;
    this.S = [0];
    for (let i = 1; i < pts.length; i++) this.S.push(this.S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = this.S[this.S.length - 1];
  }
  point(s) {
    const { S, pts } = this;
    let i = 1;
    while (i < S.length - 1 && S[i] < s) i++;
    const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
  }
  at(s, soft = 3) {
    const [x, z] = this.point(s);
    const a = this.point(s - soft);
    const b = this.point(s + soft);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x, z, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
}

export class RoadNetwork {
  constructor() {
    this.edges = [];
    this.nodes = CROSSINGS.map(({ id, x, z, arm }) => {
      const ring = arm < 0 ? null : { ...SQUARE_ARMS[arm], key: null };
      const [nx, nz] = ring ? sqPoint(ring.t, SQUARE.w / 2) : [x, z]; // the mouths lie on the ring road
      return { id, x: nx, z: nz, hx: SQUARE.w / 2, hz: SQUARE.w / 2, ring, arms: [], out: {}, inc: {}, phase: {}, signal: false, offset: ring ? 0 : (id % 5) * 4.3 };
    });
    this.pieces = STREET_PIECES.map((p) => ({ ...p, line: new Line(p.pts) }));
    for (const p of this.pieces) {
      const L = p.line;
      for (const [node, s, sign] of [[p.from, 0, 1], [p.to, L.len, -1]]) {
        const a = L.point(s);
        const b = L.point(s + sign * Math.min(14, L.len / 2));
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        // An arm of a crossing: which piece, the way out along it, how far the crossing reaches.
        this.nodes[node].arms.push({ key: p.id, piece: p, road: p.road, half: p.road.half, dx, dz, a: Math.atan2(dz, dx), set: 0, tight: false, x0: a[0], z0: a[1] });
      }
    }
    for (const n of this.nodes) this.layCrossing(n);
    for (const p of this.pieces) this.layPiece(p);
    for (const n of this.nodes) if (!n.ring) n.hx = n.hz = Math.min(22, Math.max(...n.arms.map((a) => a.set)));
    // The ring itself: one-way, from mouth to mouth.
    const mouths = this.nodes.filter((n) => n.ring).sort((a, b) => a.ring.t - b.ring.t);
    mouths.forEach((A, i) => {
      const B = mouths[(i + 1) % mouths.length];
      const mid = SQUARE.w / 2;
      const t0 = A.ring.t + RING_GAP / sqRate(A.ring.t, mid);
      const t1 = A.ring.t + Math.PI / 2 - RING_GAP / sqRate(B.ring.t, mid);
      const lanes = SQUARE.lanes.map((inset, k) => this.curve(k, inset, inset, t0, t1));
      const [dx, dz] = sqTangent(t1, mid);
      const [sdx, sdz] = sqTangent(t0, mid);
      this.addEdge({ from: A.id, to: B.id, dir: 'R', dx, dz, sdx, sdz, road: SQUARE, ring: true, t0, t1, speed: SQUARE.speed, lanes, length: lanes[1].len + RING_GAP * 2 });
    });
    this.fileLanes();
    this.nearCache = { x: 1e9, z: 1e9, r: 0, list: [] };
  }

  /** How far a crossing reaches into its arms, and which of them have green together. */
  layCrossing(n) {
    const A = n.arms.sort((p, q) => p.a - q.a);
    if (n.ring) {
      n.ring.key = A[0].key;
      n.phase[A[0].key] = 0;
      return;
    }
    if (A.length > 1) {
      A.forEach((p, i) => {
        // Where the kerbs of two neighbouring arms would meet.
        for (const [q, turn] of [[A[(i + 1) % A.length], 1], [A[(i + A.length - 1) % A.length], -1]]) {
          let f = (q.a - p.a) * turn;
          while (f <= 0) f += Math.PI * 2;
          if (f > Math.PI - 0.06) continue;
          p.set = Math.max(p.set, Math.min(50, (q.half + p.half * Math.cos(f)) / Math.sin(f)));
        }
        p.set += A.length > 2 ? ROUND : 0;
      });
    }
    // The two arms most nearly in line go first, the others second.
    let best = null;
    for (const p of A) for (const q of A) {
      const c = p.dx * q.dx + p.dz * q.dz;
      if (p !== q && (!best || c < best.c)) best = { c, p, q };
    }
    for (const p of A) n.phase[p.key] = best && (p === best.p || p === best.q) ? 0 : 1;
    n.signal = A.length >= 3;
  }

  /** The two edges of a piece of street, with their lanes. */
  layPiece(p) {
    const L = p.line;
    const arm = (id) => this.nodes[id].arms.find((a) => a.key === p.id);
    const [A, B] = [arm(p.from), arm(p.to)];
    // Between two crossings close together both give way a little.
    const need = A.set + B.set + 2 * LANE_START;
    const room = L.len - LANE_MIN;
    const k = Math.min(1, room / need);
    if (k < 1) for (const a of [A, B]) (a.tight = true), (a.set = (a.set + LANE_START) * k - LANE_START);
    const s0 = A.set + LANE_START;
    const s1 = L.len - B.set - LANE_START;
    const type = ROAD_TYPES[p.road.type];
    const n = Math.max(1, Math.round((s1 - s0) / STEP));
    const mid = Array.from({ length: n + 1 }, (_, i) => L.at(s0 + ((s1 - s0) * i) / n));
    for (const back of [false, true]) {
      const way = back ? mid.map(([x, z, dx, dz]) => [x, z, -dx, -dz]).reverse() : mid;
      const lanes = type.lanes.map((off, i) => {
        const pts = way.map(([x, z, dx, dz]) => [x - dz * off, z + dx * off]);
        const [a, b] = [pts[0], pts[n]];
        const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const bend = Math.max(...pts.map((q) => Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / chord));
        let len = 0;
        for (let j = 1; j <= n; j++) len += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
        return { k: i, off, sx: a[0], sz: a[1], ex: b[0], ez: b[1], len: bend < 0.05 ? chord : len, pts: bend < 0.05 ? null : pts };
      });
      const [, , sdx, sdz] = way[0];
      const [, , dx, dz] = way[n];
      this.addEdge({ from: back ? p.to : p.from, to: back ? p.from : p.to, dir: p.id, dx, dz, sdx, sdz, road: p.road, ring: false, speed: type.speed, lanes, length: L.len });
    }
  }

  /** Lanes by squares of the map, for nearestLane. */
  fileLanes() {
    this.cells = new Map();
    for (const e of this.edges) {
      const box = (e.box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
      for (const l of e.lanes) {
        const pts = l.pts || [[l.sx, l.sz], [l.ex, l.ez]];
        for (let i = 0; i < pts.length - 1; i++) {
          const s = { e, l, i, n: pts.length - 1, ax: pts[i][0], az: pts[i][1], vx: pts[i + 1][0] - pts[i][0], vz: pts[i + 1][1] - pts[i][1] };
          s.len = Math.hypot(s.vx, s.vz);
          const m = Math.ceil(s.len / 10);
          let last = null;
          for (let j = 0; j <= m; j++) {
            const x = s.ax + (s.vx * j) / m;
            const z = s.az + (s.vz * j) / m;
            box.x0 = Math.min(box.x0, x);
            box.x1 = Math.max(box.x1, x);
            box.z0 = Math.min(box.z0, z);
            box.z1 = Math.max(box.z1, z);
            const key = Math.floor(x / CELL) * 1000 + Math.floor(z / CELL);
            if (key === last) continue;
            last = key;
            if (!this.cells.has(key)) this.cells.set(key, []);
            this.cells.get(key).push(s);
          }
        }
      }
    }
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

  /** 'green' | 'yellow' | 'red' for traffic coming into the node by arm `dir`. */
  signalFor(node, dir, t) {
    if (!node.signal) return 'green';
    const axis = node.phase[dir];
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
   * Seconds left in which pedestrians may start crossing an arm whose traffic goes in phase `axis`
   * (node.phase) of a signalised node; 0 = don't walk. -1 for unsignalled nodes.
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
      return [{ edge: round, turn: 'straight' }, { edge: this.edges[B.out[B.ring.key]], turn: 'right' }];
    }
    // The other arms, by how far one has to turn (to the right counts positive).
    const ways = [];
    for (const k in B.out) {
      const e = this.edges[B.out[k]];
      if (e.dir === edge.dir) continue;
      ways.push({ edge: e, a: Math.atan2(edge.dx * e.sdz - edge.dz * e.sdx, edge.dx * e.sdx + edge.dz * e.sdz) });
    }
    if (!ways.length) return [{ edge: this.edges[B.out[edge.dir]], turn: 'uturn' }];
    const ahead = ways.reduce((p, q) => (Math.abs(q.a) < Math.abs(p.a) ? q : p));
    const straight = Math.abs(ahead.a) < 0.75 ? ahead : null;
    if (straight) opts.push({ edge: straight.edge, turn: 'straight' });
    for (const w of ways) if (w !== straight && w.a > 0) opts.push({ edge: w.edge, turn: 'right' });
    // Left turns only where there is no oncoming traffic (T-junction stems and corners).
    if (!straight) for (const w of ways) if (w.a <= 0) opts.push({ edge: w.edge, turn: 'left' });
    return opts.length ? opts : [{ edge: ahead.edge, turn: 'left' }];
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
    // Where the two directions of travel meet: once round that corner. Where they do not (straight on
    // over a crossing, or turning right back) an S or a U that starts and ends in the right direction.
    const u = this.laneAt(la, 1);
    const w = this.laneAt(lb, 0);
    const [vx, vz] = [p2x - p0x, p2z - p0z];
    const chord = Math.hypot(vx, vz);
    const det = u.dx * w.dz - u.dz * w.dx;
    const k = (vx * w.dz - vz * w.dx) / det;
    const m = (vx * u.dz - vz * u.dx) / -det;
    const pts = [];
    const bend = (h0, h1) => {
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const q = 1 - t;
        const [a, b, c, d] = [q * q * q, 3 * q * q * t, 3 * q * t * t, t * t * t];
        pts.push([a * p0x + b * (p0x + u.dx * h0) + c * (p2x - w.dx * h1) + d * p2x, a * p0z + b * (p0z + u.dz * h0) + c * (p2z - w.dz * h1) + d * p2z]);
      }
    };
    if (Math.abs(det) > 0.1 && k > 0 && m > 0 && k < chord * 2 && m < chord * 2) {
      bend((k * 2) / 3, (m * 2) / 3);
      return pts;
    }
    const reach = chord * (u.dx * w.dx + u.dz * w.dz < 0 ? 0.75 : 0.4);
    bend(reach, reach);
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
    const look = (i, j) => {
      const list = this.cells.get(i * 1000 + j);
      if (!list) return;
      for (const s of list) {
        const t = Math.max(0, Math.min(1, ((x - s.ax) * s.vx + (z - s.az) * s.vz) / (s.len * s.len)));
        const px = s.ax + s.vx * t;
        const pz = s.az + s.vz * t;
        const d = Math.hypot(px - x, pz - z);
        if (best && d >= best.dist) continue;
        if (filter && !filter(s.e, s.l, s.vx / s.len, s.vz / s.len)) continue;
        best = { edge: s.e, lane: s.l.k, t: (s.i + t) / s.n, x: px, z: pz, dx: s.vx / s.len, dz: s.vz / s.len, dist: d };
      }
    };
    const ci = Math.floor(x / CELL);
    const cj = Math.floor(z / CELL);
    // Squares round (x, z), ring by ring, until nothing further out can be nearer.
    for (let r = 0; r < 90; r++) {
      if (best && (r - 1) * CELL - 10 > best.dist) break;
      if (!r) look(ci, cj);
      for (let k = -r; r && k <= r; k++) {
        look(ci + k, cj - r);
        look(ci + k, cj + r);
        if (Math.abs(k) === r) continue;
        look(ci - r, cj + k);
        look(ci + r, cj + k);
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
    const h = (a) => Math.hypot(N[a].x - N[toNode].x, N[a].z - N[toNode].z) * 0.98;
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
    let best = null;
    for (const dir in A.out) {
      const e = this.edges[A.out[dir]];
      if (e.to === b && (!best || e.length < best.length)) best = e;
    }
    return best;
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
      c.list = this.edges.filter(({ box }) => Math.hypot(Math.max(box.x0 - x, 0, x - box.x1), Math.max(box.z0 - z, 0, z - box.z1)) < R);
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

let one = null;
/** The streets of the city (made once; signs, houses and drivers all read the same ones). */
export const theRoads = () => (one ??= new RoadNetwork());
