import { BLOCKS, JUNCTIONS, SQUARE_JUNCTIONS, SQUARE_PATHS, WORLD, PROMENADE, POI, JETTIES, blockAt, districtAt, isStreet, roadHalf } from '../world/CityLayout.js';
import { SQUARE, SQUARE_ZEBRAS, sqPoint, sqAngle, sqRay } from '../world/SquareLayout.js';

// Walkable network for pedestrians: sidewalk rings around every block, zebra crossings at the
// intersections, the beach promenade, a stroll along the sand, the pier and paths through the
// plaza and the park. Pure data (no Three.js) so it can be unit tested.

export const WALK_INSET = 2.0; // sidewalk centre line, metres from the block edge
const PROM_X = PROMENADE.x0 + 5.5; // between the benches and the lamps
const BEACH_X = -146;

/** How busy each district is (relative pedestrian density). */
const DENSITY = {
  'Neon Plaza': 1.8,
  Downtown: 1.3,
  'Marina Shops': 1.5,
  'Deco Strip': 1.3,
  'Neon Beach': 1.2,
  'Sunset Pier': 1.6,
  'Palm Park': 1.4,
  'Palm Heights': 0.9,
  'Coast Fuel': 0.6,
  'Central Parking': 0.6,
  'Coast Customs': 0.6,
  'Police HQ': 0.7,
  'Mercy General': 0.9,
  'North Hills': 0.9,
  'South Bay': 0.9,
  'Industrial Mile': 0.4,
  'Eastline Yards': 0.4,
  Dockside: 0.4,
  تهران: 1.3,
  'میدان آزادی': 1.6,
};

export class PedGraph {
  constructor() {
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
    e.weight = cross ? 0 : len * (DENSITY[districtAt(mx, mz)] ?? 1);
  }

  chain(list) {
    for (let i = 0; i < list.length - 1; i++) this.link(list[i], list[i + 1]);
  }

  /**
   * Sidewalk ring of one block. A corner cut by a roundabout becomes an arc, and the
   * crossings there move out past the ring: `anchors[k]` = { v, h } are the nodes that cross
   * the north-south (v) and east-west (h) road at corner k (NW=0, NE=1, SE=2, SW=3).
   */
  blockRing(b) {
    const I = WALK_INSET;
    const pts = [
      [b.x0 + I, b.z0 + I],
      [b.x1 - I, b.z0 + I],
      [b.x1 - I, b.z1 - I],
      [b.x0 + I, b.z1 - I],
    ];
    const ring = [];
    const anchors = [];
    const mids = [];
    for (let k = 0; k < 4; k++) {
      const [cx, cz] = pts[k];
      const o = b.cuts.find((c) => Math.hypot(cx - c.x, cz - c.z) < c.r + I + 0.5);
      if (b.square && Math.abs(cx - SQUARE.x) < 20 && Math.abs(cz - SQUARE.z) < 20) {
        const { seq, v, h } = this.squareCorner(cx, cz, k === 0 || k === 2);
        ring.push(...seq);
        anchors.push({ v, h });
      } else if (!o) {
        const n = this.addNode(cx, cz);
        ring.push(n);
        anchors.push({ v: n, h: n });
      } else {
        // Arc of the sidewalk centre line round the roundabout.
        const R = o.r + I;
        const sx = Math.sign(cx - o.x); // which way the block lies from the circle
        const sz = Math.sign(cz - o.z);
        const dxv = Math.abs(cx - o.x); // vertical edge's distance from the centre
        const dzh = Math.abs(cz - o.z);
        const onV = [cx, o.z + sz * Math.sqrt(Math.max(0, R * R - dxv * dxv))]; // where the arc meets the x = cx edge
        const onH = [o.x + sx * Math.sqrt(Math.max(0, R * R - dzh * dzh)), cz];
        const back = o.r + 2.2; // crossings sit on the zebras, this far from the centre
        const crossV = this.addNode(cx, o.z + sz * Math.max(back, Math.abs(onV[1] - o.z) + 1.5));
        const crossH = this.addNode(o.x + sx * Math.max(back, Math.abs(onH[0] - o.x) + 1.5), cz);
        const a0 = Math.atan2(onV[1] - o.z, onV[0] - o.x);
        let a1 = Math.atan2(onH[1] - o.z, onH[0] - o.x);
        if (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
        if (a0 - a1 > Math.PI) a1 += Math.PI * 2;
        const arc = [];
        for (let i = 0; i <= 3; i++) {
          const a = a0 + ((a1 - a0) * i) / 3;
          arc.push(this.addNode(o.x + Math.cos(a) * R, o.z + Math.sin(a) * R));
        }
        // Order along the ring (NW -> NE -> SE -> SW): the walk reaches corners 0 and 2 along a
        // vertical edge, corners 1 and 3 along a horizontal one.
        const vFirst = k === 0 || k === 2;
        const seq = vFirst ? [crossV, ...arc, crossH] : [crossH, ...arc.reverse(), crossV];
        for (const n of seq) ring.push(n);
        anchors.push({ v: crossV, h: crossH });
      }
      // Midpoint of the edge from corner k to k+1.
      const [nx, nz] = pts[(k + 1) % 4];
      ring.push((mids[k] = this.addNode((cx + nx) / 2, (cz + nz) / 2)));
    }
    // On the Azadi ring an edge is shorter: its middle lies between the nodes at its ends.
    if (b.square) {
      for (let k = 0; k < 4; k++) {
        const s = k % 2 ? 'v' : 'h';
        mids[k].x = (anchors[k][s].x + anchors[(k + 1) % 4][s].x) / 2;
        mids[k].z = (anchors[k][s].z + anchors[(k + 1) % 4][s].z) / 2;
      }
    }
    for (let i = 0; i < ring.length; i++) this.link(ring[i], ring[(i + 1) % ring.length]);
    return { anchors, mids };
  }

  /** The corner of a block on the Azadi ring: the walk follows the curve, with a zebra half-way. */
  squareCorner(cx, cz, vFirst) {
    const G = -3; // the walk's centre line, metres outside the ring's kerb
    const sx = Math.sign(cx - SQUARE.x);
    const sz = Math.sign(cz - SQUARE.z);
    const A = SQUARE.a - G;
    const B = SQUARE.b - G;
    const onV = [cx, SQUARE.z + sz * B * Math.sqrt(1 - ((cx - SQUARE.x) / A) ** 2)];
    const onH = [SQUARE.x + sx * A * Math.sqrt(1 - ((cz - SQUARE.z) / B) ** 2), cz];
    const v = this.addNode(cx, onV[1] + sz * 1.5);
    const h = this.addNode(onH[0] + sx * 1.5, cz);
    const zebra = SQUARE_ZEBRAS.find((t) => Math.sign(Math.cos(t)) === sx && Math.sign(-Math.sin(t)) === sz);
    const mid = this.addNode(...sqRay(zebra, G), 'square');
    this.zebras.push({ t: zebra, node: mid });
    const tm = sqAngle(mid.x, mid.z, G);
    const part = (t0, t1) => {
      const d = Math.atan2(Math.sin(t1 - t0), Math.cos(t1 - t0));
      const out = [];
      for (let i = 1; i < 6; i++) out.push(this.addNode(...sqPoint(t0 + (d * i) / 6, G), 'square'));
      return out;
    };
    const seq = [v, ...part(sqAngle(onV[0], onV[1], G), tm), mid, ...part(tm, sqAngle(onH[0], onH[1], G)), h];
    return { seq: vFirst ? seq : seq.reverse(), v, h };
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
    for (const i of [0, 12]) this.link(rim[i], loop[i]);
    const c = this.addNode(SQUARE.x, SQUARE.z, 'square');
    for (const i of [0, 6, 12, 18]) this.link(plaza[i], c);
    // Zebra crossings over the ring.
    const mouths = SQUARE_JUNCTIONS;
    for (const { t, node } of this.zebras) {
      const i = Math.round((t / (Math.PI * 2)) * 24) % 24;
      this.link(node, rim[i], { node: mouths[Math.floor(t / (Math.PI / 2)) % 4].id, axis: 0, ring: true });
    }
  }

  build() {
    // Sidewalk rings: corners + midpoints of every block.
    this.corners = new Map();
    this.mids = new Map();
    this.zebras = [];
    for (const b of BLOCKS) {
      const { anchors, mids } = this.blockRing(b);
      this.corners.set(b.id, anchors);
      this.mids.set(b.id, mids);
    }
    // Zebra crossings between neighbouring blocks (corners NW=0, NE=1, SE=2, SW=3).
    const cornerAt = (x, z, k) => {
      const b = blockAt(x, z);
      if (!b) return null;
      // At a T-junction the far side is the middle of a block, not a corner.
      const near = Math.hypot((k === 0 || k === 3 ? b.x0 : b.x1) - x, (k < 2 ? b.z0 : b.z1) - z) < 3;
      return near ? this.corners.get(b.id)[k] : null;
    };
    const promAt = [];
    for (const { id, v, h } of JUNCTIONS) {
      const dx = roadHalf(v) + 1;
      const dz = roadHalf(h) + 1;
      // The corner of each neighbouring block that touches this junction.
      const nw = cornerAt(v.x - dx, h.z - dz, 2);
      const ne = cornerAt(v.x + dx, h.z - dz, 3);
      const sw = cornerAt(v.x - dx, h.z + dz, 1);
      const se = cornerAt(v.x + dx, h.z + dz, 0);
      if (!isStreet(h)) {
        // Over the canal on the bridge footpaths.
        if (nw && sw) this.link(nw.v, sw.v);
        if (ne && se) this.link(ne.v, se.v);
        continue;
      }
      // Across the north-south road (axis 0), on the north and on the south side.
      if (nw && ne) this.link(nw.v, ne.v, { node: id, axis: 0 });
      if (sw && se) this.link(sw.v, se.v, { node: id, axis: 0 });
      // Across the east-west road (axis 1), on the west and on the east side.
      if (nw && sw) this.link(nw.h, sw.h, { node: id, axis: 1 });
      if (ne && se) this.link(ne.h, se.h, { node: id, axis: 1 });
      if (v.id === 'ocean') for (const c of [ne, se]) if (c) promAt.push([c.v, id]);
    }
    // Across the mouths of the Azadi square.
    for (const { id, arm } of SQUARE_JUNCTIONS) {
      const side = arm.dir === 'N' || arm.dir === 'S' ? 'v' : 'h';
      const [x, z] = sqPoint(arm.t, -20);
      const [px, pz] = side === 'v' ? [12, 0] : [0, 12];
      const near = (b) => this.corners.get(b.id)[b.cx < SQUARE.x ? (b.cz < SQUARE.z ? 2 : 1) : b.cz < SQUARE.z ? 3 : 0];
      this.link(near(blockAt(x - px, z - pz))[side], near(blockAt(x + px, z + pz))[side], { node: id, axis: side === 'v' ? 0 : 1 });
    }
    this.buildSquare();
    // Past the end of the canal, along Bahar Street.
    this.link(cornerAt(199.5, 86, 2).v, cornerAt(199.5, 106, 1).v);
    // Promenade along the beach, joined to the beachfront blocks across Ocean Drive.
    const prom = [];
    const addProm = (z) => {
      const n = this.addNode(PROM_X, z, 'promenade');
      prom.push(n);
      return n;
    };
    for (const [n, node] of promAt) this.link(n, addProm(n.z), { node, axis: 0 });
    // Out along the canal jetties.
    for (const j of JETTIES) {
      const z = (j.z0 + j.z1) / 2;
      this.chain([addProm(z), this.addNode((j.x0 + j.x1) / 2, z, 'pier'), this.addNode(j.x0 + 3, z, 'pier')]);
    }
    const promPier = addProm(-60);
    const promN = addProm(-188);
    const promS = addProm(188);
    const promA = addProm(-76);
    const promB = addProm(-44);
    prom.sort((a, b) => a.z - b.z);
    this.chain(prom);
    // Beach stroll near the waterline (split by the pier).
    const beachN = [-186, -150, -112, -76].map((z) => this.addNode(BEACH_X, z, 'beach'));
    // South of the pier the canal mouth splits the beach in two.
    const beachS = [-44, -6, 32, 70].map((z) => this.addNode(BEACH_X, z, 'beach'));
    const beachC = [118, 150, 186].map((z) => this.addNode(BEACH_X, z, 'beach'));
    this.chain(beachN);
    this.chain(beachS);
    this.chain(beachC);
    // The new stretches of beach, north and south.
    const beachA = [WORLD.z0 + 12, -300, -262, -224, -186].map((z) => this.addNode(BEACH_X, z, 'beach'));
    const beachD = [186, 224, 262, 300, WORLD.z1 - 12].map((z) => this.addNode(BEACH_X, z, 'beach'));
    this.chain([...beachA, beachN[0]]);
    this.chain([beachC[2], ...beachD]);
    const promNear = (z) => prom.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
    this.link(beachN[0], promN);
    this.link(beachN[3], promA);
    this.link(beachS[0], promB);
    this.link(beachS[3], promNear(70));
    this.link(beachC[0], promNear(118));
    this.link(beachC[2], promS);
    this.link(beachA[0], promNear(WORLD.z0 + 12));
    this.link(beachD[4], promNear(WORLD.z1 - 12));
    // Pier: walkway and a loop around the Ferris wheel.
    const p1 = this.addNode(-130, -60, 'pier');
    const p2 = this.addNode(-166, -60, 'pier');
    const loop = [this.addNode(-172, -53, 'pier'), this.addNode(-196, -53, 'pier'), this.addNode(-196, -67, 'pier'), this.addNode(-172, -67, 'pier')];
    this.chain([promPier, p1, p2]);
    this.link(p2, loop[0]);
    this.link(p2, loop[3]);
    this.chain([...loop, loop[0]]);
    // Plaza: a ring around the fountain linked to three sides (the west side has planters).
    const plaza = BLOCKS.find((b) => b.type === 'plaza');
    if (plaza) {
      const fx = POI.plaza.x - 1;
      const fz = POI.plaza.z;
      const ring = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        ring.push(this.addNode(fx + Math.cos(a) * 13.6, fz + Math.sin(a) * 13.6, 'plaza'));
      }
      this.chain([...ring, ring[0]]);
      const m = this.mids.get(plaza.id);
      this.link(m[0], ring[6]); // north (angle -90°)
      this.link(m[2], ring[2]); // south
      this.link(m[1], ring[0]); // east
    }
    // Park: the cross-shaped paths.
    for (const park of BLOCKS.filter((b) => b.type === 'park' || b.type === 'garden' || b.type === 'tgarden')) {
      const c = this.addNode(park.cx, park.cz, 'park');
      for (const m of this.mids.get(park.id)) this.link(m, c);
    }
    this.totalWeight = this.edges.reduce((s, e) => s + e.weight, 0);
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
