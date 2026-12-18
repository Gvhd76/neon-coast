import { BLOCKS, COLS, ROWS, H_ROADS, PROMENADE, POI, CANAL, JETTIES, getBlock, districtAt } from '../world/CityLayout.js';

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
};

export class PedGraph {
  constructor() {
    this.nodes = [];
    this.edges = [];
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
      if (!o) {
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
    for (let i = 0; i < ring.length; i++) this.link(ring[i], ring[(i + 1) % ring.length]);
    return { anchors, mids };
  }

  build() {
    const nV = H_ROADS.length;
    const roadNode = (vi, hj) => vi * nV + hj; // RoadNetwork node id
    const canalRow = CANAL.row; // H_ROADS index of the canal
    // Sidewalk rings: corners + midpoints of every block.
    this.corners = new Map();
    this.mids = new Map();
    for (const b of BLOCKS) {
      const { anchors, mids } = this.blockRing(b);
      this.corners.set(b.id, anchors);
      this.mids.set(b.id, mids);
    }
    // Zebra crossings between neighbouring blocks (NW=0, NE=1, SE=2, SW=3).
    for (let i = 0; i < COLS.length; i++) {
      for (let j = 0; j < ROWS.length; j++) {
        const c = this.corners.get(getBlock(i, j).id);
        if (i + 1 < COLS.length) {
          // East across V road i+1 (north-south traffic: axis 0). None at the bridge ends.
          const e = this.corners.get(getBlock(i + 1, j).id);
          if (j !== canalRow) this.link(c[1].v, e[0].v, { node: roadNode(i + 1, j), axis: 0 });
          if (j + 1 !== canalRow) this.link(c[2].v, e[3].v, { node: roadNode(i + 1, j + 1), axis: 0 });
        }
        if (j + 1 < ROWS.length) {
          const s = this.corners.get(getBlock(i, j + 1).id);
          if (j + 1 === canalRow) {
            // Over the canal on the bridge footpaths.
            this.link(c[3].v, s[0].v);
            this.link(c[2].v, s[1].v);
          } else {
            // South across H road j+1 (east-west traffic: axis 1).
            this.link(c[3].h, s[0].h, { node: roadNode(i, j + 1), axis: 1 });
            this.link(c[2].h, s[1].h, { node: roadNode(i + 1, j + 1), axis: 1 });
          }
        }
      }
    }
    // Promenade along the beach, joined to the beachfront blocks across Ocean Drive.
    const prom = [];
    const addProm = (z) => {
      const n = this.addNode(PROM_X, z, 'promenade');
      prom.push(n);
      return n;
    };
    for (let j = 0; j < ROWS.length; j++) {
      const c = this.corners.get(getBlock(0, j).id);
      if (j !== canalRow) this.link(c[0].v, addProm(c[0].v.z), { node: roadNode(0, j), axis: 0 });
      if (j + 1 !== canalRow) this.link(c[3].v, addProm(c[3].v.z), { node: roadNode(0, j + 1), axis: 0 });
    }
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
    const promAt = (z) => prom.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
    this.link(beachN[0], promN);
    this.link(beachN[3], promA);
    this.link(beachS[0], promB);
    this.link(beachS[3], promAt(70));
    this.link(beachC[0], promAt(118));
    this.link(beachC[2], promS);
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
    const park = BLOCKS.find((b) => b.type === 'park');
    if (park) {
      const c = this.addNode(park.cx, park.cz, 'park');
      for (const m of this.mids.get(park.id)) this.link(m, c);
    }
    this.totalWeight = this.edges.reduce((s, e) => s + e.weight, 0);
  }

  /** Random point on a (non-crossing) edge, weighted by length and district density. */
  randomPoint(rng = Math.random) {
    let x = rng() * this.totalWeight;
    let e = this.edges[0];
    for (const ed of this.edges) {
      x -= ed.weight;
      if (x <= 0 && ed.weight > 0) {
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
