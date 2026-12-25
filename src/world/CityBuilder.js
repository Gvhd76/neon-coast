import { LIGHTS, LOOK } from '../config/tuning.js';
import * as THREE from 'three';
import { col } from './MeshBuilder.js';
import { atlasRect, TILE } from './Textures.js';
import { signUV, CITY_SHOPS } from './Signs.js';
import { dressShop, kiosk, vendor, coolers, streetPlates, guideSigns } from './StreetLife.js';
import { makeOBB, makeCircle, setOBB } from '../physics/Collision.js';
import { RNG } from '../core/math.js';
import { PLOTS, CURB, POI, LOCAL, SQUARE, plotPoint } from './CityLayout.js';
import { Facades } from './Facades.js';
import { ChunkStream, newBuilders, noBuilders, makeMeshes } from './ChunkStream.js';
import { sqPoint } from './SquareLayout.js';
import { theRoads } from './RoadNetwork.js';
import { zebrasOf, streetFurniture, parkGreen } from './TownPlan.js';
import { buildAsphalt, buildBlockGround, buildPlotGround, buildMarkings, buildJooys, buildBorder, buildLakeBed } from './Streets.js';
import { buildHouses } from './Houses.js';
import { buildParkingDeck } from './ParkingDeck.js';
import { DECK, DECK_STALLS } from './ParkingLayout.js';
import { buildSquareRoad, buildIsland, buildTower } from './Azadi.js';
import { buildLandmarks } from './Landmarks.js';
import { buildSky } from './SkyMarks.js';
import { buildFlight } from './Airport.js';

// Stone, brick and plaster of Tehran.
const PASTELS = ['#f3ead8', '#e6c79a', '#ffe1b8', '#efdcbc', '#fff1d6', '#e2dccf', '#f0cfa0', '#ead8c2', '#f7e6d6'];
// One family of colours for every neon in town: pink, aqua and violet, with a little blue.
export const NEONS = ['#ff3c8e', '#25f4ee', '#b44dff', '#ff3c8e', '#25f4ee', '#4d7dff'];

export const rectPoly = (x0, z0, x1, z1) => [
  [x0, z1],
  [x1, z1],
  [x1, z0],
  [x0, z0],
];

const NO_PHYSICS = { addStatic: (c) => c };
const NO_PROPS = { add: () => null };

/**
 * Builds all static city geometry, colliders and prop placements.
 *
 * The work is cut into jobs (a few houses, a stretch of road ...). Every job runs once at start-up only
 * for its data (colliders, props, lights, parking spots); its geometry is made later, by the same
 * code with the same random numbers, when the ChunkStream loads the chunk it belongs to.
 *
 * Nothing in Tehran is square to the map. A house or a place (petrol station, police ...) is drawn
 * straight, in coordinates of its own, inside `framed`, which then turns it into its position.
 */
export class CityBuilder {
  constructor(materials, physics, props) {
    this.mats = materials;
    this.physics = this.realPhysics = physics;
    this.facades = new Facades(); // where the walls are (for bullets)
    this.props = this.realProps = props;
    this.rng = new RNG(1985);
    // Lights near street level that show up as reflections on wet asphalt: [x, y, z, size, r, g, b].
    this.lightSpots = this.realSpots = [];
    this.shopLights = []; // where the light of the shop windows falls on the pavement
    this.out = noBuilders; // where geometry goes
    this.cells = null; // while the landmarks are built: one set of builders per chunk
    this.resident = []; // meshes of the landmarks
    this.animated = []; // { object, update(dt, t) }
    this.group = new THREE.Group();
    this.stream = new ChunkStream(this, this.group, materials);
    this.taxiSpots = []; // where parked taxis, cars and police cars stand: { x, z, heading }
    this.parkingSpots = [];
    this.policeSpots = [];
    this.frame = null; // see framed()
    this.shopDoors = []; // { x, z, nx, nz, id (its sign), w } of every shop front
    this.scenes = []; // { kind, x, z, nx, nz, w }: places where street life goes on (StreetScenes.js)
    this.landmarks = []; // tall features (the tower of the Azadi square)
  }

  get ground() {
    return this.out.ground;
  }
  get paver() {
    return this.out.paver;
  }
  get markings() {
    return this.out.markings;
  }
  get sand() {
    return this.out.sand;
  }

  /** The mesh builders for something at (x, z). */
  chunk(x, z) {
    if (!this.cells) return this.out;
    const { i, j } = ChunkStream.cell(x, z);
    const key = i + j * 100;
    if (!this.cells.has(key)) this.cells.set(key, newBuilders());
    return this.cells.get(key);
  }

  /** Register (and run for its data) a piece of the city inside box = [x0, z0, x1, z1]. */
  job(box, fn, seed = null) {
    const old = this.rng;
    if (seed !== null) this.rng = new RNG(seed);
    const job = { fn, s: this.rng.s, box };
    fn();
    this.rng = old;
    this.stream.add(job);
  }

  /** A job that is nothing but geometry (no data to collect at start-up). */
  geoJob(box, fn) {
    this.stream.add({ fn, s: 0, box });
  }

  /** Note a place for street life (only while data is collected, not when geometry is replayed). */
  scene(kind, x, z, nx, nz, w = 0) {
    if (this.physics !== NO_PHYSICS) this.scenes.push({ kind, x, z, nx, nz, w });
  }

  /**
   * Run `fn`, which works in the coordinates of a frame { cx, cz, x, z, h, c, s }: everything it makes
   * is turned by h and moved from (cx, cz) to (x, z).
   */
  framed(f, fn) {
    const { physics, props, out } = this;
    const at = (x, z) => plotPoint(f, x, z);
    const turn = (nx, nz) => [nx * f.c + nz * f.s, -nx * f.s + nz * f.c];
    if (physics !== NO_PHYSICS) {
      this.physics = {
        addStatic: (c) => {
          const [x, z] = at(c.x, c.z);
          if (c.kind) Object.assign(c, { x, z, minX: x - c.r, maxX: x + c.r, minZ: z - c.r, maxZ: z + c.r });
          else setOBB(c, x, z, c.angle + f.h);
          return physics.addStatic(c);
        },
      };
      this.props = { add: (type, x, z, rot = 0, opts) => props.add(type, ...at(x, z), rot + f.h, opts) };
    }
    const lists = ['lightSpots', 'shopLights', 'shopDoors', 'scenes', 'taxiSpots', 'parkingSpots', 'policeSpots'];
    const from = lists.map((k) => this[k].length);
    const verts = Object.values(out).map((b) => [b, b.vertexCount]);
    this.frame = f;
    fn();
    this.frame = null;
    this.physics = physics;
    this.props = props;
    lists.forEach((k, i) => {
      for (let n = from[i]; n < this[k].length; n++) {
        const e = this[k][n];
        if (Array.isArray(e)) [e[0], e[2]] = at(e[0], e[2]);
        else {
          [e.x, e.z] = at(e.x, e.z);
          if (e.nx !== undefined) [e.nx, e.nz] = turn(e.nx, e.nz);
          if (e.heading !== undefined) e.heading += f.h;
        }
      }
    });
    for (const [b, n] of verts) {
      for (let k = n * 3; k < b.vertexCount * 3; k += 3) {
        [b.pos[k], b.pos[k + 2]] = at(b.pos[k], b.pos[k + 2]);
        [b.nrm[k], b.nrm[k + 2]] = turn(b.nrm[k], b.nrm[k + 2]);
      }
    }
  }

  /** Run a job again, this time for its geometry only. */
  replay(job, builders) {
    const rng = this.rng;
    this.rng = new RNG(0);
    this.rng.s = job.s;
    this.out = builders;
    this.physics = NO_PHYSICS;
    this.props = NO_PROPS;
    const { taxiSpots, parkingSpots, policeSpots } = this;
    this.lightSpots = [];
    this.taxiSpots = [];
    this.parkingSpots = [];
    this.policeSpots = [];
    job.fn();
    Object.assign(this, { taxiSpots, parkingSpots, policeSpots });
    this.lightSpots = this.realSpots;
    this.props = this.realProps;
    this.physics = this.realPhysics;
    this.out = noBuilders;
    this.rng = rng;
  }

  /** Build something that stays loaded for good. */
  permanent(fn) {
    this.cells = new Map();
    this.out = newBuilders();
    fn();
    for (const b of [this.out, ...this.cells.values()]) this.resident.push(...makeMeshes(b, this.mats, this.group, false));
    this.cells = null;
    this.out = noBuilders;
  }

  // ---- low-level helpers -------------------------------------------------------------------

  wall(B, p0, p1, y0, y1, tile, tint, seed, bayW = 3.6, floorH = 3.4) {
    const w = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (w < 0.05 || y1 - y0 < 0.05) return;
    const bays = Math.max(1, Math.round(w / bayW));
    const floors = Math.max(1, Math.round((y1 - y0) / floorH));
    if (this.physics !== NO_PHYSICS) {
      const at = (p) => (this.frame ? plotPoint(this.frame, p[0], p[1]) : p);
      this.facades.add(at(p0), at(p1), y0, y1, tile, bays, floors);
    }
    B.quad(
      [p0[0], y0, p0[1]],
      [p1[0], y0, p1[1]],
      [p1[0], y1, p1[1]],
      [p0[0], y1, p0[1]],
      tint,
      [
        [0, 0],
        [bays, 0],
        [bays, floors],
        [0, floors],
      ],
      { atlas: atlasRect(tile), seed },
    );
  }

  roof(B, poly, y, tint, seed) {
    const at = { atlas: atlasRect(TILE.ROOF), seed };
    for (let i = 1; i < poly.length - 1; i++) {
      const a = poly[0];
      const b = poly[i];
      const c = poly[i + 1];
      B.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], tint, [
        [a[0] / 7, a[1] / 7],
        [b[0] / 7, b[1] / 7],
        [c[0] / 7, c[1] / 7],
      ], at);
    }
  }

  /** Facade on a polygon footprint. opts: groundH, groundTile, upperTile, sideTile, sideGround, front(edgeIndex)->bool */
  facade(poly, y0, y1, opts) {
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    const C = this.chunk(cx, cz);
    const B = C.buildings;
    const tint = col(opts.tint);
    const seed = opts.seed ?? this.rng.next();
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i];
      const p1 = poly[(i + 1) % poly.length];
      const front = opts.front ? opts.front(i, p0, p1) : true;
      const upper = front ? opts.upperTile : opts.sideTile ?? opts.upperTile;
      if (opts.groundH) {
        const gt = front ? opts.groundTile : opts.sideGround ?? opts.sideTile ?? opts.upperTile;
        this.wall(B, p0, p1, y0, y0 + opts.groundH, gt, tint, seed, opts.bayW, opts.groundH);
        this.wall(B, p0, p1, y0 + opts.groundH, y1, upper, tint, seed, opts.bayW, opts.floorH);
      } else {
        this.wall(B, p0, p1, y0, y1, upper, tint, seed, opts.bayW, opts.floorH);
      }
    }
    this.roof(B, poly, y1, col(opts.roofTint || '#d8d4cc'), seed);
    return C;
  }

  /** Box aligned with an edge (for parapets, ledges, neon strips). */
  edgeBox(B, p0, p1, y, h, thick, out, color, extend = 0) {
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const L = Math.hypot(dx, dz);
    if (L < 0.01) return;
    const ex = dx / L;
    const ez = dz / L;
    const nx = -ez;
    const nz = ex;
    const mx = (p0[0] + p1[0]) / 2 + nx * out;
    const mz = (p0[1] + p1[1]) / 2 + nz * out;
    B.box(mx, y + h / 2, mz, L + extend, h, thick, color, { rotY: Math.atan2(-ez, ex) });
  }

  parapet(C, poly, y, tint, h = 0.9) {
    const c = col(tint).clone().multiplyScalar(0.92);
    for (let i = 0; i < poly.length; i++) this.edgeBox(C.details, poly[i], poly[(i + 1) % poly.length], y, h, 0.3, -0.15, c, 0.3);
  }

  /** Neon outline along polygon edges at height y. */
  neonOutline(C, poly, y, color, edges = null, out = 0.05) {
    const c = col(color);
    for (let i = 0; i < poly.length; i++) {
      if (edges && !edges.includes(i)) continue;
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      this.edgeBox(C.neon, a, b, y, 0.14, 0.14, out, c);
      if (y < 13) this.lightSpots.push([(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.min(3, Math.hypot(b[0] - a[0], b[1] - a[1]) / 4), c.r * 1.3, c.g * 1.3, c.b * 1.3]);
    }
  }

  /**
   * Neon on the street faces of an ordinary building: a line over the ground floor and one along
   * the roof edge in a second colour, some with tubes up the corners.
   */
  neonFront(block, C, poly, y0, top, ground) {
    const front = this.frontFn(block);
    const k = Math.abs(Math.round(poly[0][0] * 7 + poly[0][1] * 13));
    const a = NEONS[k % NEONS.length];
    const b = NEONS[(k + 1 + (k % 2)) % NEONS.length];
    const edges = poly.map((_, i) => i).filter((i) => front(i, poly[i], poly[(i + 1) % poly.length]));
    if (!edges.length) return;
    this.neonOutline(C, poly, y0 + ground, a, edges, 0.05);
    this.neonOutline(C, poly, top + 0.35, b, edges, 0.05);
    if (k % 3) return;
    const c = col(a);
    for (const i of edges) {
      const p0 = poly[i];
      const p1 = poly[(i + 1) % poly.length];
      const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      const nx = -(p1[1] - p0[1]) / L;
      const nz = (p1[0] - p0[0]) / L;
      for (const t of [0.03, 0.97]) C.neon.box(p0[0] + (p1[0] - p0[0]) * t + nx * 0.08, (y0 + ground + top) / 2, p0[1] + (p1[1] - p0[1]) * t + nz * 0.08, 0.12, top - y0 - ground - 0.6, 0.12, c);
    }
  }

  /** Sign quad on a wall facing outward normal (nx,nz). */
  sign(x, y, z, nx, nz, id, height, maxWidth = 20, lit = true) {
    const C = this.chunk(x, z);
    const uv = signUV(id);
    let w = height * uv.aspect;
    let h = height;
    if (w > maxWidth) {
      h *= maxWidth / w;
      w = maxWidth;
    }
    // Right vector for a viewer in front of the sign (on the +n side), so the face points along n.
    const rx = nz;
    const rz = -nx;
    const ox = x + nx * 0.06;
    const oz = z + nz * 0.06;
    const hw = w / 2;
    const white = col('#ffffff');
    if (lit && y < 12) {
      let hsh = 0;
      for (let i = 0; i < id.length; i++) hsh = (hsh * 31 + id.charCodeAt(i)) | 0;
      const nc = col(NEONS[Math.abs(hsh) % NEONS.length]);
      this.lightSpots.push([ox + nx * 0.3, y + h / 2, oz + nz * 0.3, Math.min(3, w / 3), nc.r * 0.9, nc.g * 0.9, nc.b * 0.9]);
    }
    C.signs.quad(
      [ox - rx * hw, y, oz - rz * hw],
      [ox + rx * hw, y, oz + rz * hw],
      [ox + rx * hw, y + h, oz + rz * hw],
      [ox - rx * hw, y + h, oz - rz * hw],
      white,
      [
        [uv.u0, uv.v0],
        [uv.u1, uv.v0],
        [uv.u1, uv.v1],
        [uv.u0, uv.v1],
      ],
    );
    return w;
  }

  collideRect(x0, z0, x1, z1, h, y0 = CURB, tag = 'building') {
    return this.physics.addStatic(makeOBB((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, 0, y0, y0 + h, tag));
  }

  /** Which edges of a rect footprint face a street (within `reach` of the block lot edge). */
  frontFn(block, reach = 7) {
    if (typeof block.front === 'function') return block.front;
    const L = block.lot;
    return (i, p0, p1) => {
      const mx = (p0[0] + p1[0]) / 2;
      const mz = (p0[1] + p1[1]) / 2;
      const dx = p1[0] - p0[0];
      const dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      if (nx > 0.7) return L.x1 - mx < reach;
      if (nx < -0.7) return mx - L.x0 < reach;
      if (nz > 0.7) return L.z1 - mz < reach;
      if (nz < -0.7) return mz - L.z0 < reach;
      return true;
    };
  }

  // ---- ground ------------------------------------------------------------------------------

  /** Kerb along the oval at `inset` from angle t0 to t1, facing the ring road. */
  ovalCurb(t0, t1, inset, n, facesIn, c) {
    for (let i = 0; i < n; i++) {
      const [ax, az] = sqPoint(t0 + ((t1 - t0) * i) / n, inset);
      const [bx, bz] = sqPoint(t0 + ((t1 - t0) * (i + 1)) / n, inset);
      const q = [[ax, 0, az], [bx, 0, bz], [bx, CURB, bz], [ax, CURB, az]];
      const toward = (az - bz) * (SQUARE.x - ax) + (bx - ax) * (SQUARE.z - az) > 0;
      if (toward === facesIn) this.ground.quad(q[0], q[1], q[2], q[3], c);
      else this.ground.quad(q[1], q[0], q[3], q[2], c);
    }
  }

  stripe(x0, z0, x1, z1, off, w, color, y = 0.012) {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const L = Math.hypot(dx, dz);
    const rx = -dz / L;
    const rz = dx / L;
    const a = off - w / 2;
    const b = off + w / 2;
    this.markings.quad(
      [x0 + rx * b, y, z0 + rz * b],
      [x1 + rx * b, y, z1 + rz * b],
      [x1 + rx * a, y, z1 + rz * a],
      [x0 + rx * a, y, z0 + rz * a],
      color,
    );
  }

  dashed(x0, z0, x1, z1, off, w, color, dash = 3, gap = 4) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / L;
    const uz = (z1 - z0) / L;
    for (let s = gap / 2; s + dash <= L; s += dash + gap) {
      this.stripe(x0 + ux * s, z0 + uz * s, x0 + ux * (s + dash), z0 + uz * (s + dash), off, w, color);
    }
  }

  tower(block, x0, z0, x1, z1, height, style) {
    const r = this.rng;
    const podH = 7.6;
    const tint = r.pick(['#f2f6fa', '#e6f0f4', '#f7f1ea', '#eaf2ee']);
    const front = this.frontFn(block);
    const pod = rectPoly(x0, z0, x1, z1);
    const C = this.facade(pod, CURB, CURB + podH, { tint, groundH: 4.4, groundTile: TILE.STORE, upperTile: TILE.OFFICE, sideTile: TILE.SIDE, sideGround: TILE.SIDE, floorH: 3.2, front });
    this.parapet(C, pod, CURB + podH, tint, 0.6);
    this.neonFront(block, C, pod, CURB, CURB + podH, 4.4);
    const inset = 2;
    const tx0 = x0 + inset;
    const tz0 = z0 + inset;
    const tx1 = x1 - inset;
    const tz1 = z1 - inset;
    const tile = [TILE.GLASS, TILE.GLASS2, TILE.OFFICE, TILE.RIB][style];
    const h1 = CURB + podH + (height - podH) * (style > 1 ? 1 : 0.72);
    const body = rectPoly(tx0, tz0, tx1, tz1);
    this.facade(body, CURB + podH, h1, { tint: style > 1 ? tint : '#ffffff', upperTile: tile, floorH: 3.6, bayW: 4.2 });
    let top = h1;
    if (style < 2) {
      const s = Math.min(tx1 - tx0, tz1 - tz0) * 0.18;
      const crown = rectPoly(tx0 + s, tz0 + s, tx1 - s, tz1 - s);
      top = CURB + height;
      this.facade(crown, h1, top, { tint: '#ffffff', upperTile: tile, floorH: 3.6, bayW: 4.2 });
      this.parapet(C, body, h1, '#dfe6ea', 0.8);
      this.neonOutline(C, crown, top + 0.1, r.pick(NEONS));
      this.parapet(C, crown, top, '#dfe6ea', 0.8);
    } else {
      this.parapet(C, body, top, tint, 1.0);
    }
    this.collideRect(x0, z0, x1, z1, height);
    // Roof details: antenna or helipad + AC units.
    const cx = (tx0 + tx1) / 2;
    const cz = (tz0 + tz1) / 2;
    if (r.chance(0.5)) {
      C.details.box(cx, top + 5, cz, 0.3, 10, 0.3, col('#d0d0d0'));
      C.neon.box(cx, top + 10.1, cz, 0.4, 0.4, 0.4, col('#ff2a2a'));
    } else {
      C.details.cylinder(cx, top, cz, 4, 4, 0.2, 10, col('#5b5f66'));
      C.details.box(cx, top + 0.22, cz, 0.6, 0.03, 3, col('#f2f2f2'));
      C.details.box(cx - 0.9, top + 0.22, cz, 0.4, 0.03, 3, col('#f2f2f2'));
    }
    for (let i = 0; i < 3; i++) C.details.box(cx + r.range(-4, 4), top + 0.6, cz + r.range(-4, 4), 2, 1.2, 1.4, col('#b9bcc0'));
    return top;
  }

  apartment(block, x0, z0, x1, z1, floors, opts = {}) {
    const r = this.rng;
    const tint = opts.tint || r.pick(PASTELS);
    const poly = rectPoly(x0, z0, x1, z1);
    const shopGround = opts.shops ?? r.chance(0.4);
    const top = CURB + 4 + (floors - 1) * 3.2;
    const C = this.facade(poly, CURB, top, {
      tint,
      groundH: 4,
      groundTile: shopGround ? r.pick([TILE.STORE, TILE.SHUTTER]) : TILE.APART,
      upperTile: opts.brick ? TILE.BRICK : TILE.APART,
      sideTile: TILE.SIDE,
      sideGround: TILE.SIDE,
      floorH: 3.2,
      bayW: 4,
      front: this.frontFn(block),
    });
    this.collideRect(x0, z0, x1, z1, top - CURB);
    this.parapet(C, poly, top, tint, 0.8);
    this.neonFront(block, C, poly, CURB, top, shopGround ? 4.35 : 4);
    // Water tank on legs.
    const wx = x0 + (x1 - x0) * r.range(0.25, 0.75);
    const wz = z0 + (z1 - z0) * r.range(0.25, 0.75);
    for (const dx of [-0.8, 0.8]) for (const dz of [-0.8, 0.8]) C.details.box(wx + dx, top + 1, wz + dz, 0.15, 2, 0.15, col('#5d4a3a'));
    C.details.cylinder(wx, top + 2, wz, 1.3, 1.3, 2.2, 8, col('#8a6a4c'));
    C.details.cylinder(wx, top + 4.2, wz, 0.1, 1.4, 0.8, 8, col('#6b4f38'));
    coolers(this, C.goods, x0, z0, x1, z1, top);
    if (shopGround && opts.signId !== false) this.storeFront(block, poly, CURB, opts.signId);
    return top;
  }

  /** The player's front door on a wall that faces +x: frame, green door, step, roof and a sign. */
  homeDoor(x, z) {
    const D = this.chunk(x, z).details;
    const y = CURB;
    D.box(x + 0.1, y + 1.45, z, 0.2, 2.9, 2.3, col('#d9cfba'));
    D.box(x + 0.16, y + 1.25, z, 0.2, 2.5, 1.7, col('#1f6b3a'));
    for (const dz of [-0.42, 0.42]) {
      D.box(x + 0.27, y + 1.75, z + dz, 0.03, 1.1, 0.6, col('#2f8a50'));
      D.box(x + 0.27, y + 0.6, z + dz, 0.03, 0.75, 0.6, col('#2f8a50'));
    }
    D.box(x + 0.3, y + 1.15, z + 0.08, 0.06, 0.28, 0.05, col('#e0b84a'));
    D.box(x + 0.4, y + 0.07, z, 0.8, 0.14, 2.2, col('#a7a197'));
    D.box(x + 0.55, y + 3.02, z, 1.1, 0.12, 2.7, col('#1f6b3a'));
    this.sign(x + 0.02, y + 3.2, z, 1, 0, 'home', 0.62, 2.6);
  }

  /** Awnings and a sign on every street-facing ground floor edge. */
  storeFront(block, poly, y0, signId, signFace = null) {
    const front = this.frontFn(block);
    const r = this.rng;
    const shopSigns = this.shopSigns || CITY_SHOPS;
    for (let i = 0; i < poly.length; i++) {
      const p0 = poly[i];
      const p1 = poly[(i + 1) % poly.length];
      if (!front(i, p0, p1)) continue;
      const dx = p1[0] - p0[0];
      const dz = p1[1] - p0[1];
      const L = Math.hypot(dx, dz);
      if (L < 6) continue;
      const nx = -dz / L;
      const nz = dx / L;
      const C = this.chunk((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
      const awn = col(r.pick(['#e63946', '#2a9d8f', '#f4a261', '#264653', '#e76f51', '#6a4c93']));
      const awn2 = col('#ffffff');
      const n = Math.max(2, Math.round(L / 1.2));
      for (let k = 0; k < n; k++) {
        const a = k / n;
        const b = (k + 1) / n;
        const ax = p0[0] + dx * a;
        const az = p0[1] + dz * a;
        const bx = p0[0] + dx * b;
        const bz = p0[1] + dz * b;
        const c = k % 2 ? awn : awn2;
        C.details.quad([ax, y0 + 3.3, az], [bx, y0 + 3.3, bz], [bx + nx * 1.6, y0 + 2.7, bz + nz * 1.6], [ax + nx * 1.6, y0 + 2.7, az + nz * 1.6], c);
        C.details.quad([ax + nx * 1.6, y0 + 2.7, az + nz * 1.6], [bx + nx * 1.6, y0 + 2.7, bz + nz * 1.6], [bx, y0 + 3.3, bz], [ax, y0 + 3.3, az], c);
      }
      // A named sign goes on the first street edge, or on the edge facing signFace when given.
      const named = signId && (!signFace || nx * signFace[0] + nz * signFace[1] > 0.7);
      const id = named ? signId : r.pick(shopSigns);
      if (this.physics !== NO_PHYSICS) {
        const lit = Math.max(1, Math.round(L / LIGHTS.shop.every));
        for (let k = 0; k < lit; k++) {
          const t = (k + 0.5) / lit;
          this.shopLights.push([p0[0] + dx * t + nx * 0.9, y0 + 2.2, p0[1] + dz * t + nz * 0.9]);
        }
      }
      if (this.physics !== NO_PHYSICS) this.shopDoors.push({ x: (p0[0] + p1[0]) / 2, z: (p0[1] + p1[1]) / 2, nx, nz, id, w: L });
      dressShop(this, id, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, nx, nz, L);
      this.sign((p0[0] + p1[0]) / 2, y0 + 3.45, (p0[1] + p1[1]) / 2, nx, nz, id, 0.75, Math.min(L - 1, 9));
      if (named) signId = null;
    }
  }

  shopRow(block, x0, z0, x1, z1, signId, floors = 1, signFace = null) {
    const r = this.rng;
    const tint = r.pick(['#f3e9dc', '#fde2c8', '#e8f1f2', '#f9dcc4', '#e0f2e9']);
    const poly = rectPoly(x0, z0, x1, z1);
    const top = CURB + 4.6 + (floors - 1) * 3.2;
    const C = this.facade(poly, CURB, top, {
      tint,
      groundH: 4.6,
      groundTile: r.pick([TILE.STORE, TILE.SHUTTER]),
      upperTile: r.chance(0.4) ? TILE.BRICK : TILE.SIDE,
      sideTile: TILE.SIDE,
      sideGround: TILE.SIDE,
      floorH: 3.2,
      bayW: 4.5,
      front: this.frontFn(block, 5),
    });
    this.collideRect(x0, z0, x1, z1, top - CURB);
    this.parapet(C, poly, top, tint, 1.1);
    this.neonFront(block, C, poly, CURB, top, floors > 1 ? 4.5 : 4.35);
    this.storeFront(block, poly, CURB, signId, signFace);
    coolers(this, C.goods, x0, z0, x1, z1, top);
    return top;
  }

  buildShops(b) {
    const L = b.lot;
    const d = 12;
    const isMart = b.id === 'market';
    // Ring of shops around a service court; the court is reached by an alley from the south.
    if (isMart) {
      this.shopRow(b, L.x0, L.z0, L.x0 + 18, L.z0 + d, 'mart');
      this.shopRow(b, L.x0 + 20, L.z0, L.x1 - 8, L.z0 + d, 'deliver');
    } else {
      this.shopRow(b, L.x0, L.z0, L.x0 + 20, L.z0 + d, 'diner');
      this.shopRow(b, L.x0 + 22, L.z0, L.x1, L.z0 + d, 'surf', 2);
    }
    this.shopRow(b, L.x0, L.z0 + d + 4, L.x0 + d, L.z1 - 12, null, 2);
    this.shopRow(b, L.x1 - d, L.z0 + d + 4, L.x1, L.z1, isMart ? 'threads' : 'super2', 2, isMart ? [1, 0] : [0, 1]);
    this.shopRow(b, L.x0, L.z1 - 10, L.x1 - d - 8, L.z1, isMart ? 'cafe' : 'arms');
    this.props.add('dumpster', L.x0 + d + 3, L.z0 + d + 8, 0);
    this.props.add('dumpster', L.x1 - d - 3, L.z0 + d + 14, Math.PI / 2);
    if (isMart) {
      // Delivery depot loading bay marker colour on the ground.
      this.markings.flat(L.x0 + 22, L.z0 - 3.6, L.x0 + 30, L.z0 - 0.4, CURB + 0.004, col('#e8a21a'));
    }
  }

  billboard(x, y, z, signId, rot) {
    const C = this.chunk(x, z);
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    C.details.box(x, y - 2.5, z, 0.4, 5, 0.4, col('#4b5058'));
    C.details.box(x, y + 1.6, z, 0.3, 4, 13, col('#2b2f35'), { rotY: rot + Math.PI / 2 });
    this.sign(x + s * 0.2, y, z + c * 0.2, s, c, signId, 3.2, 12.4);
  }

  buildPlaza(b) {
    const L = b.lot;
    const C = this.chunk(b.cx, b.cz);
    const D = C.details;
    const fx = LOCAL.plaza.x - 1;
    const fz = LOCAL.plaza.z;
    // Fountain: octagonal basin, two tiers.
    D.cylinder(fx, CURB, fz, 5.2, 5.4, 0.65, 8, col('#e9e2d6'));
    D.cylinder(fx, CURB + 0.66, fz, 4.6, 4.6, 0.02, 8, col('#2fb6c9'));
    D.cylinder(fx, CURB, fz, 0.9, 1.1, 2.4, 8, col('#e9e2d6'));
    D.cylinder(fx, CURB + 2.4, fz, 2.0, 1.2, 0.35, 8, col('#e9e2d6'));
    D.cylinder(fx, CURB + 2.75, fz, 1.75, 1.75, 0.02, 8, col('#36c1d3'));
    D.cylinder(fx, CURB + 2.75, fz, 0.25, 0.4, 1.4, 6, col('#e9e2d6'));
    this.physics.addStatic(makeCircle(fx, fz, 5.3, CURB, CURB + 0.65, 'fountain'));
    this.physics.addStatic(makeCircle(fx, fz, 1.2, CURB, CURB + 3.0, 'fountain'));
    this.fountain = { x: fx, y: CURB + 4.1, z: fz };
    C.neon.cylinder(fx, CURB + 0.66, fz, 5.25, 5.25, 0.06, 8, col('#25f4ee'), { open: true });
    // A ring of plane trees and benches facing the fountain.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      this.props.add('chenar', fx + Math.cos(a) * 11, fz + Math.sin(a) * 11, a * 1.7, { scale: 0.88 + (i % 3) * 0.07 });
      const ba = a + Math.PI / 8;
      this.props.add('bench', fx + Math.cos(ba) * 8, fz + Math.sin(ba) * 8, Math.atan2(-Math.cos(ba), -Math.sin(ba))); // facing the fountain
    }
    // Paving pattern rings.
    for (let i = 0; i < 32; i++) {
      const a0 = (i / 32) * Math.PI * 2;
      const a1 = ((i + 1) / 32) * Math.PI * 2;
      const r0 = 13;
      const r1 = 14.2;
      const c = i % 2 ? col('#e06a8e') : col('#f0b9a8');
      this.markings.quad(
        [fx + Math.cos(a0) * r1, CURB + 0.004, fz + Math.sin(a0) * r1],
        [fx + Math.cos(a1) * r1, CURB + 0.004, fz + Math.sin(a1) * r1],
        [fx + Math.cos(a1) * r0, CURB + 0.004, fz + Math.sin(a1) * r0],
        [fx + Math.cos(a0) * r0, CURB + 0.004, fz + Math.sin(a0) * r0],
        c,
      );
    }
    // The gateway with the town's name, on the north side.
    const gz = L.z0 + 3;
    for (const x of [fx - 8, fx + 8]) {
      D.box(x, CURB + 3.5, gz, 0.9, 7, 0.9, col('#f4efe6'));
      C.neon.box(x, CURB + 3.5, gz + 0.48, 0.12, 6.6, 0.06, col('#ff3c8e'));
      this.physics.addStatic(makeOBB(x, gz, 0.45, 0.45, 0, CURB, CURB + 7));
    }
    D.box(fx, CURB + 7.4, gz, 17.5, 1.6, 0.8, col('#1b1f2a'));
    this.sign(fx, CURB + 6.75, gz + 0.42, 0, 1, 'neoncoast', 1.35, 15);
    this.sign(fx, CURB + 6.75, gz - 0.42, 0, -1, 'neoncoast', 1.35, 15);
    this.neonOutline(C, [[fx - 8.75, gz + 0.42], [fx + 8.75, gz + 0.42]], CURB + 8.2, '#25f4ee', [0], 0);
    // Kiosks and planters (keep the south-east valet bay clear for the starter car).
    kiosk(this, L.x0 + 5, L.z1 - 6, 1, 0);
    this.kioskPlaza(L.x0 + 5, L.z0 + 8, 'cola');
    vendor(this, L.x0 + 14, L.z0 + 1.2, 0, -1);
    vendor(this, L.x1 - 12, L.z1 - 1.2, 0, 1);
    for (const [x, z] of [[L.x1 - 4, L.z0 + 4], [L.x0 + 4, fz], [L.x1 - 4, fz - 8]]) this.props.add('planter', x, z, 0);
  }

  kioskPlaza(x, z, signId) {
    const C = this.chunk(x, z);
    C.details.box(x, CURB + 1.3, z, 3, 2.6, 3, col('#f7f3ea'));
    C.details.box(x, CURB + 2.75, z, 3.6, 0.3, 3.6, col('#ff5d73'));
    this.sign(x + 1.55, CURB + 1.8, z, 1, 0, signId, 0.5, 2.8);
    this.physics.addStatic(makeOBB(x, z, 1.5, 1.5, 0, CURB, CURB + 2.9, 'building'));
  }

  buildPark(b) {
    const L = b.lot;
    const C = this.chunk(b.cx, b.cz);
    const D = C.details;
    const r = this.rng;
    // Paths in an X and a ring.
    const path = col('#e2d7c3');
    this.markings.flat(L.x0, b.cz - 1.6, L.x1, b.cz + 1.6, CURB + 0.004, path);
    this.markings.flat(b.cx - 1.6, L.z0, b.cx + 1.6, L.z1, CURB + 0.004, path);
    // Pond.
    const px = b.cx + 10;
    const pz = b.cz + 11;
    D.cylinder(px, CURB - 0.1, pz, 7, 7, 0.14, 12, col('#cbbf9e'));
    D.cylinder(px, CURB + 0.03, pz, 6.3, 6.3, 0.02, 12, col('#2f9fb6'));
    this.physics.addStatic(makeCircle(px, pz, 6.5, CURB, CURB + 0.2, 'pond')).noCharacter = true;
    // Gazebo.
    const gx = b.cx - 11;
    const gz = b.cz - 11;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      D.box(gx + Math.cos(a) * 3.2, CURB + 1.6, gz + Math.sin(a) * 3.2, 0.25, 3.2, 0.25, col('#f4efe6'));
      this.physics.addStatic(makeCircle(gx + Math.cos(a) * 3.2, gz + Math.sin(a) * 3.2, 0.2, CURB, CURB + 3.2));
    }
    D.cylinder(gx, CURB, gz, 3.8, 3.8, 0.3, 6, col('#ddd5c6'));
    D.cylinder(gx, CURB + 3.2, gz, 0.2, 4.4, 1.6, 6, col('#3f7f8c'));
    // Playground.
    const sx = b.cx - 12;
    const sz = b.cz + 12;
    D.box(sx, CURB + 1.0, sz, 1.5, 2, 1.5, col('#ffb703'));
    const slide = new THREE.Matrix4().makeTranslation(sx + 2.2, CURB + 1.0, sz).multiply(new THREE.Matrix4().makeRotationZ(-0.6));
    D.addGeometry(new THREE.BoxGeometry(3.2, 0.12, 0.8), slide, col('#e63946'));
    for (const dz of [-1, 1]) D.box(sx - 4, CURB + 1.2, sz + dz * 1.6, 0.12, 2.4, 0.12, col('#457b9d'));
    D.box(sx - 4, CURB + 2.4, sz, 0.12, 0.12, 3.3, col('#457b9d'));
    this.physics.addStatic(makeOBB(sx, sz, 0.75, 0.75, 0, CURB, CURB + 2));
    // Trees & bushes scattered away from paths.
    for (let i = 0; i < 26; i++) {
      const x = r.range(L.x0 + 2, L.x1 - 2);
      const z = r.range(L.z0 + 2, L.z1 - 2);
      if (Math.abs(x - b.cx) < 4 || Math.abs(z - b.cz) < 4) continue;
      if (z < L.z0 + 4.5 && Math.abs(x - b.cx) < 12) continue;
      if (Math.hypot(x - px, z - pz) < 9 || Math.hypot(x - gx, z - gz) < 6 || Math.hypot(x - sx, z - sz) < 7) continue;
      this.props.add(r.chance(0.7) ? 'tree' : 'bush', x, z, r.range(0, 6), { scale: r.range(0.8, 1.25) });
    }
    kiosk(this, b.cx + 9, L.z0 + 1.4, 0, -1);
    vendor(this, b.cx - 9, L.z0 + 0.4, 0, -1);
    for (const [x, z, rot] of [[b.cx - 6, b.cz - 3, 0], [b.cx + 6, b.cz + 3, Math.PI], [b.cx + 3, b.cz - 6, Math.PI / 2], [b.cx - 3, b.cz + 6, -Math.PI / 2]]) this.props.add('bench', x, z, rot);
  }

  buildParking(b) {
    const L = b.lot;
    const C = this.chunk(b.cx, b.cz);
    buildParkingDeck(this, C);
    // Some of the stalls have cars in them; the ones at street level are south of the building.
    for (const p of [...DECK_STALLS.lower, ...DECK_STALLS.upper]) this.parkingSpots.push({ ...p });
    for (let x = 54.5; x < DECK.x1; x += 3) this.parkingSpots.push({ x, z: L.z1 - 3.5, heading: Math.PI });
    for (let x = 53; x < DECK.x1 + 1; x += 3) this.markings.flat(x - 0.07, L.z1 - 6.5, x + 0.07, L.z1 - 0.5, CURB + 0.006, col('#f0f0ea'));
    for (const x of [70, 78]) this.props.add('lamp', x, L.z0 + 12, 0);
    this.buildDealer(b, C);
  }

  /** The car showroom: a turntable pad ringed in neon, a sales kiosk and a pylon sign. */
  buildDealer(b, C) {
    const L = b.lot;
    const D = C.details;
    const px = LOCAL.dealer.x;
    const pz = LOCAL.dealer.z;
    D.cylinder(px, CURB, pz, 3.9, 4.0, 0.1, 28, col('#2b2f36'));
    D.cylinder(px, CURB + 0.1, pz, 3.3, 3.3, 0.012, 28, col('#3b4049'));
    C.neon.cylinder(px, CURB + 0.1, pz, 3.95, 3.95, 0.05, 28, col('#22e0ff'), { open: true });
    // Forecourt paint: a pale apron around the pad.
    this.markings.flat(px - 6.5, pz - 10, L.x1 - 0.5, pz + 10, CURB + 0.004, col('#9aa3ad'));
    // Sales kiosk (glass box with a blue roof) beside the counter.
    const kx = px + 3.4;
    const kz = pz + 8.6;
    D.box(kx, CURB + 1.35, kz, 3.2, 2.7, 2.4, col('#c9d6e2'), { backColor: col('#5f7f99') });
    D.box(kx, CURB + 2.85, kz, 3.6, 0.3, 2.8, col('#0e1622'));
    C.neon.box(kx, CURB + 3.02, kz - 1.42, 3.6, 0.06, 0.04, col('#22e0ff'));
    this.physics.addStatic(makeOBB(kx, kz, 1.6, 1.2, 0, CURB, CURB + 3));
    // Pylon sign facing Sunset Boulevard.
    const sz = b.z1 - 0.8;
    for (const dx of [-3.2, 3.2]) {
      D.box(px + dx, CURB + 2.6, sz, 0.25, 5.2, 0.25, col('#4b5058'));
      this.physics.addStatic(makeCircle(px + dx, sz, 0.18, CURB, CURB + 5.2));
    }
    this.sign(px, CURB + 4.4, sz, 0, 1, 'motors', 1.0, 7.5);
    this.sign(px, CURB + 4.4, sz - 0.12, 0, -1, 'motors', 1.0, 7.5);
  }

  buildGas(b) {
    const L = b.lot;
    const C = this.chunk(b.cx, b.cz);
    const D = C.details;
    const cx = LOCAL.gas.x;
    const cz = LOCAL.gas.z;
    // Canopy.
    D.box(cx, CURB + 5.4, cz, 20, 0.9, 13, col('#f4f4f2'), { sideColor: col('#0f7d74') });
    for (const dx of [-8, 8]) for (const dz of [-4.5, 4.5]) {
      D.box(cx + dx, CURB + 2.5, cz + dz, 0.5, 5, 0.5, col('#e8e8e8'));
      this.physics.addStatic(makeOBB(cx + dx, cz + dz, 0.3, 0.3, 0, CURB, CURB + 5));
    }
    this.neonOutline(C, rectPoly(cx - 10, cz - 6.5, cx + 10, cz + 6.5), CURB + 4.95, '#25f4ee');
    this.sign(cx - 10, CURB + 5.1, cz, -1, 0, 'fuel', 0.7, 8);
    // Pumps on islands.
    for (const dx of [-4, 4]) {
      D.box(cx + dx, CURB + 0.1, cz, 1.4, 0.2, 7, col('#cfcac2'));
      for (const dz of [-2, 2]) {
        D.box(cx + dx, CURB + 1.0, cz + dz, 0.8, 1.8, 0.6, col('#f4f4f2'), { frontColor: col('#0f7d74') });
        D.box(cx + dx, CURB + 1.6, cz + dz + 0.31, 0.5, 0.35, 0.02, col('#1a1a1a'));
      }
      this.physics.addStatic(makeOBB(cx + dx, cz, 0.7, 3.5, 0, CURB, CURB + 2));
    }
    // Shop at the back.
    const sx0 = L.x1 - 12;
    const poly = rectPoly(sx0, L.z0 + 6, L.x1, L.z1 - 6);
    const S = this.facade(poly, CURB, CURB + 4.6, { tint: '#f6f3ee', groundH: 4.6, groundTile: TILE.STORE, sideGround: TILE.SIDE, front: (i) => i === 3 });
    this.parapet(S, poly, CURB + 4.6, '#0f7d74', 0.8);
    this.collideRect(sx0, L.z0 + 6, L.x1, L.z1 - 6, 4.6);
    this.sign(sx0, CURB + 3.6, b.cz, -1, 0, 'fuel', 0.8, 9);
    // Price pylon at the corner.
    D.box(L.x0 + 1.5, CURB + 3, L.z0 + 1.5, 0.5, 6, 0.5, col('#4b5058'));
    D.box(L.x0 + 1.5, CURB + 6.2, L.z0 + 1.5, 0.4, 2.2, 3, col('#0f7d74'));
    this.sign(L.x0 + 1.25, CURB + 6.4, L.z0 + 1.5, -1, 0, 'fuel', 0.6, 2.8);
    this.physics.addStatic(makeCircle(L.x0 + 1.5, L.z0 + 1.5, 0.3, CURB, CURB + 7));
    this.gasPumps = { x: cx, z: cz };
  }

  buildGarage(b) {
    const L = b.lot;
    const C = this.chunk(b.cx, b.cz);
    const D = C.details;
    const x0 = L.x0 + 4;
    const x1 = L.x0 + 30;
    const z0 = b.cz - 11;
    const z1 = b.cz + 11;
    const h = 7.5;
    const op0 = b.cz - 5;
    const op1 = b.cz + 5;
    const tint = '#e8e4dc';
    const B = C.buildings;
    const seed = 0.37;
    const T = col(tint);
    // Hollow workshop: walls around an open bay facing west.
    this.wall(B, [x0, z1], [x1, z1], CURB, CURB + h, TILE.WAREHOUSE, T, seed, 4);
    this.wall(B, [x1, z1], [x1, z0], CURB, CURB + h, TILE.WAREHOUSE, T, seed, 4);
    this.wall(B, [x1, z0], [x0, z0], CURB, CURB + h, TILE.WAREHOUSE, T, seed, 4);
    this.wall(B, [x0, z0], [x0, op0], CURB, CURB + h, TILE.ROLLUP, T, seed, 6);
    this.wall(B, [x0, op1], [x0, z1], CURB, CURB + h, TILE.ROLLUP, T, seed, 6);
    this.wall(B, [x0, op0], [x0, op1], CURB + 5, CURB + h, TILE.WAREHOUSE, T, seed, 10);
    // Interior faces of the bay so it reads as a room.
    const dark = col('#3a3e46');
    D.quad([x0 + 0.05, CURB, op0], [x1 - 0.3, CURB, op0], [x1 - 0.3, CURB + 5, op0], [x0 + 0.05, CURB + 5, op0], dark);
    D.quad([x1 - 0.3, CURB, op1], [x0 + 0.05, CURB, op1], [x0 + 0.05, CURB + 5, op1], [x1 - 0.3, CURB + 5, op1], dark);
    D.quad([x1 - 0.3, CURB, op0], [x1 - 0.3, CURB, op1], [x1 - 0.3, CURB + 5, op1], [x1 - 0.3, CURB + 5, op0], col('#2b2f36'));
    D.quad([x0, CURB + 5, op0], [x1 - 0.3, CURB + 5, op0], [x1 - 0.3, CURB + 5, op1], [x0, CURB + 5, op1], col('#1c1f24'));
    D.flat(x0, op0, x1, op1, CURB + 0.01, col('#5b6068'));
    this.roof(B, rectPoly(x0, z0, x1, z1), CURB + h, col('#cfcac2'), seed);
    this.parapet(C, rectPoly(x0, z0, x1, z1), CURB + h, '#20242c', 0.8);
    // Spray booth lights inside.
    for (const z of [op0 + 0.3, op1 - 0.3]) C.neon.box(x0 + 13, CURB + 3.5, z, 18, 0.15, 0.1, col('#ffb23f'));
    C.neon.box(x0 + 0.1, CURB + 5.2, b.cz, 0.12, 0.15, 10, col('#ffb23f'));
    this.sign(x0 - 0.05, CURB + 5.6, b.cz, -1, 0, 'customs', 1.3, 12);
    this.physics.addStatic(makeOBB((x0 + x1) / 2, (z0 + op0) / 2, (x1 - x0) / 2, (op0 - z0) / 2, 0, CURB, CURB + h, 'building'));
    this.physics.addStatic(makeOBB((x0 + x1) / 2, (op1 + z1) / 2, (x1 - x0) / 2, (z1 - op1) / 2, 0, CURB, CURB + h, 'building'));
    this.physics.addStatic(makeOBB(x1 - 0.5, b.cz, 0.5, 5, 0, CURB, CURB + h, 'building'));
    // Tyres and a cone line.
    for (let i = 0; i < 4; i++) this.props.add('cone', x0 - 3, op0 + 1 + i * 2.7, 0);
    // Apartment block behind.
    this.apartment(b, x1 + 4, L.z0, L.x1, L.z1, 4, { shops: false });
  }

  buildPolice(b) {
    const L = b.lot;
    const x0 = L.x0 + 6;
    const x1 = L.x1;
    const z0 = L.z0;
    const z1 = L.z0 + 18;
    const poly = rectPoly(x0, z0, x1, z1);
    const C = this.facade(poly, CURB, CURB + 4.2 + 2 * 3.4, { tint: '#e9eef5', groundH: 4.2, groundTile: TILE.LOBBY, upperTile: TILE.OFFICE, sideTile: TILE.SIDE, sideGround: TILE.SIDE, front: this.frontFn(b), floorH: 3.4 });
    const top = CURB + 4.2 + 6.8;
    this.collideRect(x0, z0, x1, z1, top - CURB);
    this.parapet(C, poly, top, '#1b3d8f', 0.9);
    this.sign(x0, top - 2.4, (z0 + z1) / 2, -1, 0, 'police', 1.5, 10);
    this.neonOutline(C, poly, top + 0.95, '#3c7bff', [3]);
    // Flag pole.
    C.details.box(L.x0 + 2.5, CURB + 5, L.z0 + 2, 0.15, 10, 0.15, col('#d0d0d0'));
    C.details.box(L.x0 + 2.5, CURB + 9.3, L.z0 + 3.0, 0.04, 1.2, 1.9, col('#2a5bd7'));
    this.physics.addStatic(makeCircle(L.x0 + 2.5, L.z0 + 2, 0.15, CURB, CURB + 10));
    // Police parking.
    for (let x = x0 + 3; x < x1 - 2; x += 3.5) {
      this.markings.flat(x - 0.07, L.z1 - 7, x + 0.07, L.z1 - 1, CURB + 0.006, col('#f0f0ea'));
      if (x > x0 + 10 && x < x0 + 21) this.policeSpots.push({ x: x + 1.75, z: L.z1 - 4, heading: Math.PI });
    }
  }

  buildHospital(b) {
    const L = b.lot;
    const x0 = L.x0 + 8;
    const poly = rectPoly(x0, L.z0 + 6, L.x1, L.z1);
    const top = CURB + 4.4 + 4 * 3.4;
    const C = this.facade(poly, CURB, top, { tint: '#f8fbfc', groundH: 4.4, groundTile: TILE.LOBBY, upperTile: TILE.HOSPITAL, sideTile: TILE.HOSPITAL, sideGround: TILE.SIDE, front: this.frontFn(b, 10), floorH: 3.4 });
    this.collideRect(x0, L.z0 + 6, L.x1, L.z1, top - CURB);
    this.parapet(C, poly, top, '#d63c3c', 0.9);
    const cz = (L.z0 + 6 + L.z1) / 2;
    this.sign(x0, top - 2.2, cz, -1, 0, 'hospital', 1.5, 14);
    // Red cross.
    C.neon.box(x0 - 0.1, top - 6, cz, 0.12, 3.6, 1.1, col('#ff2a2a'));
    C.neon.box(x0 - 0.1, top - 6, cz, 0.12, 1.1, 3.6, col('#ff2a2a'));
    // Entrance canopy.
    C.details.box(x0 - 3, CURB + 3.8, cz - 8, 6, 0.3, 7, col('#f4f4f2'));
    for (const dz of [-3, 3]) {
      C.details.box(x0 - 5.6, CURB + 1.9, cz - 8 + dz, 0.3, 3.8, 0.3, col('#cfcfcf'));
      this.physics.addStatic(makeCircle(x0 - 5.6, cz - 8 + dz, 0.2, CURB, CURB + 3.8));
    }
  }

  // ---- assembly -----------------------------------------------------------------------------

  /** The block of flats with the player's home. */
  buildHome(b) {
    const r = this.rng;
    const L = b.lot;
    const mz = (L.z0 + L.z1) / 2;
    const w = (L.x1 - L.x0 - 3) / 2;
    for (let i = 0; i < 2; i++) {
      const ax = L.x0 + i * (w + 3);
      this.apartment(b, ax, L.z0, ax + w, mz - 2.5, r.int(3, 6));
      this.apartment(b, ax, mz + 2.5, ax + w, L.z1, r.int(4, 6));
    }
    this.homeDoor(L.x1, LOCAL.home.z);
    this.props.add('dumpster', L.x0 + w + 1.5, mz, Math.PI / 2);
  }

  /** One of the places of the game, in its own coordinates. */
  buildPlot(p) {
    const make = { plaza: 'buildPlaza', shops: 'buildShops', apartments: 'buildHome', park: 'buildPark', parking: 'buildParking', gas: 'buildGas', garage: 'buildGarage', police: 'buildPolice', hospital: 'buildHospital' }[p.type];
    this.framed(p, () => {
      buildPlotGround(this, p);
      this[make](p);
    });
  }

  async build(scene, onProgress = () => {}, focus = POI.plaza, radius = 250) {
    const tick = () => new Promise((res) => setTimeout(res, 0));
    const roads = theRoads();
    this.zebras = zebrasOf(roads);
    buildAsphalt(this);
    buildBlockGround(this);
    buildLakeBed(this);
    onProgress(0.08);
    await tick();
    buildMarkings(this, roads, this.zebras);
    buildJooys(this, roads, this.zebras);
    PLOTS.forEach((p, i) => this.job([p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r], () => this.buildPlot(p), 7001 + i * 97));
    onProgress(0.12);
    await tick();
    buildHouses(this);
    onProgress(0.2);
    await tick();
    for (const p of [...streetFurniture(roads, this.zebras), ...parkGreen()]) this.props.add(p.type, p.x, p.z, p.rot, { scale: p.scale });
    buildSquareRoad(this);
    buildIsland(this);
    buildTower(this);
    buildLandmarks(this);
    buildSky(this);
    buildFlight(this);
    buildBorder(this);
    streetPlates(this, roads);
    guideSigns(this);
    onProgress(0.3);
    await tick();

    this.mapColliders = this.realPhysics.grid.all.length;
    scene.add(this.group);
    // The chunks round the start of the game.
    let k = 0;
    for (const _ of this.stream.loadAll(focus.x, focus.z, radius)) {
      void _;
      onProgress(Math.min(0.88, 0.3 + ++k * 0.05));
      await tick();
    }
    onProgress(0.9);
  }

  /** Streams chunks in and out round the camera; small details and signs only show nearby. */
  update(dt, t, camX, camZ, quality) {
    this.stream.update(camX, camZ, quality.drawDistance * 1.1, quality.detailDistance, quality.drawDistance);
    for (const a of this.animated) a.update(dt, t, camX, camZ);
  }

  setShadows(quality) {
    this.stream.setShadows(quality.shadows);
    for (const e of this.resident) e.m.castShadow = e.cast && quality.shadows;
  }
}
