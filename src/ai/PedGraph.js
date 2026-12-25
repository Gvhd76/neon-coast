import { BLOCKS, EDGE, PLOTS, SHORE, SQUARE_PATHS, LOCAL, blockAt, onRoad, plotAt, plotPoint } from '../world/CityLayout.js';
import { SQUARE, SQUARE_ZEBRAS, sqRay } from '../world/SquareLayout.js';
import { KERBS, Outline, townHouses, zebrasOf } from '../world/TownPlan.js';
import { theRoads } from '../world/RoadNetwork.js';

// Walkable network for pedestrians: sidewalk rings around every block, zebra crossings at the
// intersections, the island of the Azadi square, the walk round the lake and paths through the
// plaza and the parks. Pure data (no Three.js) so it can be unit tested.

export const WALK_INSET = 2.0; // sidewalk centre line, metres from the block edge
const STEP = 24; // metres between two nodes of a ring
/** How far a walk keeps from the wall at the edge of the town, metres. */
const WALL = 1;
const STEPS = Array.from({ length: 19 }, (_, i) => (i + 1) / 20);

/** How busy each kind of block, and each place in it, is (relative pedestrian density). */
const ZONES = { city: 1, tall: 1, bazaar: 2, industry: 0.35, airport: 0.4, park: 1.1, lake: 1.3 };
const PLACES = { plaza: 1.8, shops: 1.5, park: 1.4, gas: 0.6, parking: 0.6, garage: 0.6, police: 0.7 };

/** Does the step p -> q pass the wall round the town, or come closer to it than WALL? */
function throughEdge(p, q) {
  for (let i = 0; i < EDGE.length; i++) {
    const [ax, az] = EDGE[i];
    const [bx, bz] = EDGE[(i + 1) % EDGE.length];
    if (Math.max(ax, bx) + WALL < Math.min(p.x, q.x) || Math.min(ax, bx) - WALL > Math.max(p.x, q.x) || Math.max(az, bz) + WALL < Math.min(p.z, q.z) || Math.min(az, bz) - WALL > Math.max(p.z, q.z)) continue;
    const side = (x, z, x0, z0, x1, z1) => (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0);
    if (side(p.x, p.z, ax, az, bx, bz) * side(q.x, q.z, ax, az, bx, bz) < 0 && side(ax, az, p.x, p.z, q.x, q.z) * side(bx, bz, p.x, p.z, q.x, q.z) < 0) return true;
    const near = (x, z, x0, z0, x1, z1) => {
      const l = (x1 - x0) ** 2 + (z1 - z0) ** 2 || 1;
      const t = Math.min(1, Math.max(0, ((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / l));
      return Math.hypot(x0 + (x1 - x0) * t - x, z0 + (z1 - z0) * t - z) < WALL;
    };
    if (near(p.x, p.z, ax, az, bx, bz) || near(q.x, q.z, ax, az, bx, bz) || near(ax, az, p.x, p.z, q.x, q.z)) return true;
  }
  return false;
}

export class PedGraph {
  constructor() {
    this.roads = theRoads();
    const houses = townHouses();
    const grid = new Map();
    for (const h of houses) {
      const r = Math.hypot(h.w, h.d) / 2 + 1;
      for (let i = Math.floor((h.x - r) / 40); i <= (h.x + r) / 40; i++) for (let j = Math.floor((h.z - r) / 40); j <= (h.z + r) / 40; j++) {
        const k = i * 1000 + j;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(h);
      }
    }
    this.inHouse = (x, z, pad = 0.4) => (grid.get(Math.floor(x / 40) * 1000 + Math.floor(z / 40)) || []).some((h) => Math.abs((x - h.x) * Math.cos(h.h) - (z - h.z) * Math.sin(h.h)) < h.w / 2 + pad && Math.abs((x - h.x) * Math.sin(h.h) + (z - h.z) * Math.cos(h.h)) < h.d / 2 + pad);
    this.nodes = [];
    this.edges = [];
    this.nearCache = { x: 1e9, z: 1e9, list: [], total: 0 };
    this.build();
  }

  addNode(x, z, kind = 'walk') {
    const n = { id: this.nodes.length, x, z, kind, links: [] };
    this.nodes.push(n);
    return n;
  }

  /** Undirected link. `cross` = { node: roadNodeId, axis } for zebra crossings. */
  link(a, b, cross = null) {
    if (a === b || a.links.some((l) => l.to === b.id)) return;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const e = { id: this.edges.length, a: a.id, b: b.id, len, cross };
    this.edges.push(e);
    a.links.push({ to: b.id, edge: e, cross });
    b.links.push({ to: a.id, edge: e, cross });
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    e.weight = cross ? 0 : len * (a.kind === 'square' ? 1.6 : (PLACES[plotAt(mx, mz)?.type] ?? ZONES[blockAt(mx, mz)?.zone] ?? 1));
  }

  chain(list) {
    for (let i = 0; i < list.length - 1; i++) this.link(list[i], list[i + 1]);
  }

  /**
   * Sidewalk ring of one block: along its kerb, a node wherever a zebra begins, at the corners and
   * every so often between. `stops` = [{ s, take(node) }], places along the kerb that need a node.
   */
  blockRing(b, stops) {
    const K = KERBS[b.id];
    const at = [...stops.map((k) => ({ ...k, keep: true })), ...K.sides().map(([s]) => ({ s: s % K.len }))].sort((p, q) => p.s - q.s);
    const list = [];
    for (const k of at) {
      const last = list[list.length - 1];
      if (last && k.s - last.s < 2.5) {
        last.takes.push(k.take);
        if (k.keep && !last.keep) (last.s = k.s), (last.keep = true);
      } else list.push({ s: k.s, keep: k.keep, takes: [k.take] });
    }
    if (!list.length) list.push({ s: 0, takes: [] });
    const pts = [];
    list.forEach((k, i) => {
      const next = i + 1 < list.length ? list[i + 1].s : list[0].s + K.len;
      // More of them where the kerb bends: a straight line between two must stay on the pavement.
      const n0 = Math.max(1, Math.round((next - k.s) / STEP));
      let n = n0;
      while (n < n0 + 6 && !this.straight(K, k.s, (next - k.s) / n, n)) n++;
      if (n === n0 + 6) n = n0;
      for (let j = 0; j < n; j++) {
        const [x, z] = this.clear(b, K.at(k.s + ((next - k.s) * j) / n, WALK_INSET));
        const takes = j ? [] : k.takes.filter(Boolean);
        if (takes.length || !onRoad(x, z)) pts.push({ x, z, takes });
      }
    });
    // Where a step still cuts a corner (a few very sharp ones) or a wall, nobody goes that way.
    const open = (p, q) => p !== q && !throughEdge(p, q) && !STEPS.some((f) => onRoad(p.x + (q.x - p.x) * f, p.z + (q.z - p.z) * f) || this.inHouse(p.x + (q.x - p.x) * f, p.z + (q.z - p.z) * f, 0.1));
    for (let i = pts.length - 1; i >= 0; i--) {
      if (!pts[i].takes.length && !open(pts[i], pts[(i + 1) % pts.length]) && !open(pts[i], pts.at(i - 1))) pts.splice(i, 1);
    }
    const ring = pts.map((p) => {
      const node = this.addNode(p.x, p.z);
      for (const take of p.takes) take(node);
      return node;
    });
    ring.forEach((p, i) => open(p, ring[(i + 1) % ring.length]) && this.link(p, ring[(i + 1) % ring.length]));
    return ring;
  }

  /** In a sharp corner the point beside one kerb lies on the road behind the other: move it inside. */
  clear(b, [x, z]) {
    const open = (r) => [0, 1, 2, 3, 4, 5, 6, 7].every((k) => !onRoad(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r));
    const d = Math.hypot(b.cx - x, b.cz - z) || 1;
    for (let i = 0; i < 12 && !open(1.2); i++) (x += (b.cx - x) / d), (z += (b.cz - z) / d);
    return [x, z];
  }

  /** Do `n` straight steps of `len` metres from `s` on stay off the road and near the kerb line `K`? */
  straight(K, s, len, n) {
    for (let j = 0; j < n; j++) {
      const a = K.at(s + j * len, WALK_INSET);
      const b = K.at(s + (j + 1) * len, WALK_INSET);
      const m = K.at(s + (j + 0.5) * len, WALK_INSET);
      if (len > 6 && Math.hypot((a[0] + b[0]) / 2 - m[0], (a[1] + b[1]) / 2 - m[1]) > 1.8) return false;
      for (const f of [0.2, 0.5, 0.8]) {
        const x = a[0] + (b[0] - a[0]) * f;
        const z = a[1] + (b[1] - a[1]) * f;
        if (onRoad(x, z) || this.inHouse(x, z, 0.1)) return false;
      }
    }
    return true;
  }

  near(list, x, z) {
    return list.reduce((p, q) => (Math.hypot(q.x - x, q.z - z) < Math.hypot(p.x - x, p.z - z) ? q : p));
  }

  /** The four walks along the edges of a plot. */
  plotRing(p, inset) {
    const [x0, x1, z0, z1] = [p.x0 + inset, p.x1 - inset, p.z0 + inset, p.z1 - inset];
    const ring = [[p.cx, z0], [x1, z0], [x1, p.cz], [x1, z1], [p.cx, z1], [x0, z1], [x0, p.cz], [x0, z0]].map(([x, z]) => this.addNode(...plotPoint(p, x, z), p.type));
    this.chain([...ring, ring[0]]);
    return ring;
  }

  build() {
    const stops = BLOCKS.map(() => []);
    for (const k of zebrasOf(this.roads)) {
      const ends = [];
      const node = this.roads.nodes[k.node];
      k.ends.forEach((e, i) => {
        stops[e.block].push({
          s: e.s,
          take: (n) => {
            ends[i] = n;
            if (ends[0] && ends[1]) this.link(ends[0], ends[1], { node: k.node, axis: node.phase[k.key] });
          },
        });
      });
    }
    for (const t of SQUARE_ZEBRAS) {
      const [x, z] = sqRay(t, -3);
      const b = blockAt(x, z);
      stops[b.id].push({ s: KERBS[b.id].nearest(x, z).s });
    }
    this.rings = new Map();
    for (const b of BLOCKS) this.rings.set(b.id, this.blockRing(b, stops[b.id]));
    this.buildSquare();

    const free = (a, b) => [0.25, 0.5, 0.75].every((f) => !this.inHouse(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f));
    for (const p of PLOTS) {
      if (p.type !== 'plaza' && p.type !== 'park') continue;
      const edge = this.plotRing(p, WALK_INSET);
      const street = this.rings.get(p.block);
      // Out to the pavement wherever that is at hand.
      let out = 0;
      for (const n of edge) {
        const k = this.near(street, n.x, n.z);
        if (Math.hypot(k.x - n.x, k.z - n.z) < 14 && free(n, k)) this.link(n, k), out++;
      }
      if (!out) this.link(edge[0], this.near(street, edge[0].x, edge[0].z));
      if (p.type === 'plaza') {
        // A ring around the fountain linked to three sides (the west side has planters).
        const ring = Array.from({ length: 8 }, (_, k) => {
          const a = (k / 8) * Math.PI * 2;
          return this.addNode(...plotPoint(p, LOCAL.plaza.x - 1 + Math.cos(a) * 13.6, LOCAL.plaza.z + Math.sin(a) * 13.6), 'plaza');
        });
        this.chain([...ring, ring[0]]);
        this.link(edge[0], ring[6]);
        this.link(edge[4], ring[2]);
        this.link(edge[2], ring[0]);
      } else {
        const c = this.addNode(...plotPoint(p, p.cx, p.cz), 'park');
        for (const k of [0, 2, 4, 6]) this.link(edge[k], c);
      }
    }
    // Round the lake, with ways out to the pavements of its block.
    const S = new Outline(SHORE);
    const walk = [];
    for (let s = 0; s < S.len; s += 14) walk.push(this.addNode(...S.at(s, -4.4).slice(0, 2), 'lake'));
    this.chain([...walk, walk[0]]);
    const street = this.rings.get(blockAt(walk[0].x, walk[0].z).id);
    for (const f of [0, 0.25, 0.5, 0.75]) {
      const n = walk[Math.floor(walk.length * f)];
      const k = this.near(street, n.x, n.z);
      const steps = Math.max(1, Math.round(Math.hypot(k.x - n.x, k.z - n.z) / STEP));
      this.chain([n, ...Array.from({ length: steps - 1 }, (_, i) => this.addNode(n.x + ((k.x - n.x) * (i + 1)) / steps, n.z + ((k.z - n.z) * (i + 1)) / steps, 'lake')), k]);
    }
    this.totalWeight = this.edges.reduce((s, e) => s + e.weight, 0);
  }

  /** Walks on the island: the rim, the oval loop, the plaza round the tower, under its arches. */
  buildSquare() {
    const W = SQUARE.w;
    const oval = (inset, n) => {
      const list = [];
      for (let i = 0; i < n; i++) list.push(this.addNode(...sqRay((i / n) * Math.PI * 2, inset), 'square'));
      this.chain([...list, list[0]]);
      return list;
    };
    const rim = oval(W + SQUARE_PATHS.rim / 2, 24);
    const loop = oval(W + SQUARE_PATHS.loop, 24);
    const plaza = [];
    const R = SQUARE_PATHS.plaza - 4;
    for (let i = 0; i < 24; i++) {
      const [x, z] = sqRay((i / 24) * Math.PI * 2, W);
      const d = Math.hypot(x - SQUARE.x, z - SQUARE.z);
      plaza.push(this.addNode(SQUARE.x + ((x - SQUARE.x) / d) * R, SQUARE.z + ((z - SQUARE.z) / d) * R, 'square'));
    }
    this.chain([...plaza, plaza[0]]);
    // Diagonals and the north-south axis (long pools lie on the east-west one).
    for (const i of [3, 6, 9, 15, 18, 21]) {
      this.link(rim[i], loop[i]);
      this.link(loop[i], plaza[i]);
    }
    for (const i of [6, 18]) this.link(rim[i], loop[i]);
    const c = this.addNode(SQUARE.x, SQUARE.z, 'square');
    for (const i of [0, 6, 12, 18]) this.link(plaza[i], c);
    // Zebra crossings over the ring.
    const mouths = this.roads.nodes.filter((n) => n.ring).sort((a, b) => a.ring.t - b.ring.t);
    for (const t of SQUARE_ZEBRAS) {
      const [x, z] = sqRay(t, -3);
      const b = blockAt(x, z);
      const node = this.near(this.rings.get(b.id), x, z);
      const i = Math.round((t / (Math.PI * 2)) * 24) % 24;
      this.link(node, rim[i], { node: mouths[Math.floor(t / (Math.PI / 2)) % 4].id, axis: 0, ring: true });
    }
  }

  /**
   * Random point on a (non-crossing) edge, weighted by length and district density; with (x, z)
   * given, only walks within 100 m of it count.
   */
  randomPoint(rng = Math.random, x = null, z = null) {
    let list = this.edges;
    let total = this.totalWeight;
    if (x !== null) {
      const c = this.nearCache;
      if (Math.abs(c.x - x) > 10 || Math.abs(c.z - z) > 10) {
        c.x = x;
        c.z = z;
        c.list = this.edges.filter((e) => {
          const A = this.nodes[e.a];
          const B = this.nodes[e.b];
          return e.weight > 0 && Math.hypot((A.x + B.x) / 2 - x, (A.z + B.z) / 2 - z) < 100 + e.len / 2;
        });
        c.total = c.list.reduce((s, e) => s + e.weight, 0);
      }
      if (c.list.length) ({ list, total } = c);
    }
    let u = rng() * total;
    let e = list[0];
    for (const ed of list) {
      u -= ed.weight;
      if (u <= 0 && ed.weight > 0) {
        e = ed;
        break;
      }
    }
    const t = rng();
    const A = this.nodes[e.a];
    const B = this.nodes[e.b];
    return { x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, edge: e };
  }

  nearestNode(x, z) {
    let best = this.nodes[0];
    let bd = Infinity;
    for (const n of this.nodes) {
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }
}
