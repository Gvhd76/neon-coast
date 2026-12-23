import * as THREE from 'three';
import { MeshBuilder, col } from './MeshBuilder.js';
import { atlasRect, TILE } from './Textures.js';
import { signUV, CITY_SHOPS } from './Signs.js';
import { JOOY, hasJooy, hasPlanes, roadAlong, jooyBand, bandEnd, dressShop, kiosk, vendor, coolers, streetPlates, guideSigns } from './StreetLife.js';
import { makeOBB, makeCircle } from '../physics/Collision.js';
import { RNG } from '../core/math.js';
import {
  V_ROADS,
  H_ROADS,
  V_EXTENT,
  H_EXTENT,
  BLOCKS,
  STRIPS,
  PROMENADE,
  PIER,
  CURB,
  SIDEWALK,
  WORLD,
  WORLD_CENTER,
  JUNCTIONS,
  CITY_BLOCKS,
  roadHalf,
  beachHeight,
  pierDeckHeight,
  WATER_LEVEL,
  POI,
  CANAL,
  ROUNDABOUTS,
  isStreet,
  fitFootprint,
  onRoad,
} from './CityLayout.js';
import { CROSSWALK_GAP, CROSSWALK_W, STOP_LINE } from './RoadNetwork.js';
import { buildRoundabout, buildCanal } from './Landmarks.js';
import { ChunkStream, CHUNK, newBuilders, noBuilders, makeMeshes } from './ChunkStream.js';
import { SQUARE, rectMinusSquare, clipOutsideSquare, sqPoint } from './SquareLayout.js';
import { buildQuarterBlock, buildVerges } from './Quarters.js';
import { buildSquareRoad, buildIsland, buildTower } from './Azadi.js';

const PASTELS = ['#ffc9d6', '#b8f2e6', '#ffe1b8', '#d9c9ff', '#fff1bd', '#c3e3ff', '#ffd6a5', '#cdeac0', '#fcd5ce'];
// One family of colours for every neon in town: pink, aqua and violet, with a little blue.
export const NEONS = ['#ff3c8e', '#25f4ee', '#b44dff', '#ff3c8e', '#25f4ee', '#4d7dff'];

export const rectPoly = (x0, z0, x1, z1) => [
  [x0, z1],
  [x1, z1],
  [x1, z0],
  [x0, z0],
];

/** Parts of an axis-aligned segment that lie outside a circle. */
function clipOutside(x0, z0, x1, z1, o, R) {
  const horiz = z0 === z1;
  const d = horiz ? z0 - o.z : x0 - o.x;
  if (Math.abs(d) >= R) return [[x0, z0, x1, z1]];
  const h = Math.sqrt(R * R - d * d);
  const c = horiz ? o.x : o.z;
  const a = horiz ? Math.min(x0, x1) : Math.min(z0, z1);
  const b = horiz ? Math.max(x0, x1) : Math.max(z0, z1);
  const out = [];
  if (c - h > a) out.push([a, Math.min(b, c - h)]);
  if (c + h < b) out.push([Math.max(a, c + h), b]);
  return out.filter(([p, q]) => q - p > 0.05).map(([p, q]) => (horiz ? [p, z0, q, z0] : [x0, p, x0, q]));
}

/** A rectangle with one corner bitten off by a circle, as a polygon [[x, z], ...]. */
export function rectMinusDisk(x0, z0, x1, z1, o, R, steps = 12) {
  const P = [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];
  const k = P.findIndex(([x, z]) => Math.hypot(x - o.x, z - o.z) < R);
  if (k < 0) return P;
  const prev = P[(k + 3) % 4];
  const corner = P[k];
  const next = P[(k + 1) % 4];
  // Where the two edges at the corner leave the circle.
  const hit = (a, b) => {
    const seg = clipOutside(a[0], a[1], b[0], b[1], o, R)[0];
    if (!seg) return null;
    const p = [seg[0], seg[1]];
    const q = [seg[2], seg[3]];
    return Math.hypot(p[0] - corner[0], p[1] - corner[1]) < Math.hypot(q[0] - corner[0], q[1] - corner[1]) ? p : q;
  };
  const A = hit(prev, corner);
  const B = hit(corner, next);
  if (!A || !B) return P;
  const a0 = Math.atan2(A[1] - o.z, A[0] - o.x);
  let a1 = Math.atan2(B[1] - o.z, B[0] - o.x);
  while (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
  while (a0 - a1 > Math.PI) a1 += Math.PI * 2;
  const arc = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    arc.push([o.x + Math.cos(a) * R, o.z + Math.sin(a) * R]);
  }
  const out = [];
  for (let i = 0; i < 4; i++) {
    if (i === k) out.push(...arc);
    else out.push(P[i]);
  }
  return out;
}

const NO_PHYSICS = { addStatic: (c) => c };
const NO_PROPS = { add: () => null };

/**
 * Builds all static city geometry, colliders and prop placements.
 *
 * The work is cut into jobs (a block, a stretch of road ...). Every job runs once at start-up only
 * for its data (colliders, props, lights, parking spots); its geometry is made later, by the same
 * code with the same random numbers, when the ChunkStream loads the chunk it belongs to. The
 * landmarks at the sea (pier, canal, Neon Circle) are small and always loaded.
 */
export class CityBuilder {
  constructor(materials, physics, props) {
    this.mats = materials;
    this.physics = this.realPhysics = physics;
    this.props = this.realProps = props;
    this.rng = new RNG(1985);
    // Lights near street level that show up as reflections on wet asphalt: [x, y, z, size, r, g, b].
    this.lightSpots = this.realSpots = [];
    this.out = noBuilders; // where geometry goes
    this.cells = null; // while the landmarks are built: one set of builders per chunk
    this.resident = []; // meshes of the landmarks
    this.animated = []; // { object, update(dt, t) }
    this.group = new THREE.Group();
    this.stream = new ChunkStream(this, this.group, materials);
    this.taxiSpots = []; // taxi ranks round the Azadi square
    this.shopDoors = []; // { x, z, nx, nz } of every shop front
    this.scenes = []; // { kind, x, z, nx, nz, w }: places where street life goes on (StreetScenes.js)
    this.landmarks = []; // tall features (e.g. the Neon Circle spire)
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

  roundabout(x, z) {
    return ROUNDABOUTS.some((o) => o.x === x && o.z === z);
  }

  /** Run a job again, this time for its geometry only. */
  replay(job, builders) {
    const rng = this.rng;
    this.rng = new RNG(0);
    this.rng.s = job.s;
    this.out = builders;
    this.physics = NO_PHYSICS;
    this.props = NO_PROPS;
    const { taxiSpots } = this;
    this.lightSpots = [];
    this.taxiSpots = [];
    job.fn();
    this.taxiSpots = taxiSpots;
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

  buildGround() {
    const cn = CANAL.z - CANAL.half;
    const cs = CANAL.z + CANAL.half;
    // Darker patches and manholes for texture.
    const patches = [];
    const patch = (r, vs, hs, z0, z1, x0, x1) => {
      const v = r.next() < 0.5 ? vs[r.int(0, vs.length - 1)] : null;
      let x;
      let z;
      if (v) {
        x = v.x + r.range(-roadHalf(v) + 1, roadHalf(v) - 1);
        z = r.range(z0, z1);
      } else {
        const h = hs[r.int(0, hs.length - 1)];
        x = r.range(x0, x1);
        z = h.z + r.range(-roadHalf(h) + 1, roadHalf(h) - 1);
      }
      if (Math.abs(z - CANAL.z) < CANAL.half + 3 || ROUNDABOUTS.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 4)) return;
      if (r.next() < 0.5) {
        const s = r.range(1.2, 3.5);
        patches.push([x, z, s, s * r.range(0.6, 1.4)]);
      } else patches.push([x, z, 0, 0]);
    };
    // (The old city's come from its own streets, so that it looks the way it always did.)
    const cityV = V_ROADS.slice(0, 5);
    const cityH = H_ROADS.filter((r) => ['north', 'coral', 'sunset', 'marina', 'canal', 'south'].includes(r.id));
    for (let i = 0; i < 70; i++) patch(this.rng, cityV, cityH, -167.5, 167.5, -110, 167.5);
    const r2 = new RNG(404);
    for (let i = 0; i < 260; i++) patch(r2, V_ROADS, H_ROADS, V_EXTENT.z0, V_EXTENT.z1, H_EXTENT.x0, H_EXTENT.x1);
    const good = patches.filter(([x, z]) => onRoad(x, z));

    // Asphalt base under every road, chunk by chunk (the canal cuts through it; bridges carry the
    // roads over).
    for (let cx = WORLD.x0; cx < WORLD.x1; cx += CHUNK) {
      for (let cz = WORLD.z0; cz < WORLD.z1; cz += CHUNK) {
        const x0 = Math.max(cx, H_EXTENT.x0);
        const x1 = Math.min(cx + CHUNK, H_EXTENT.x1);
        const z0 = Math.max(cz, V_EXTENT.z0);
        const z1 = Math.min(cz + CHUNK, V_EXTENT.z1);
        if (x1 <= x0 || z1 <= z0) continue;
        const mine = good.filter(([x, z]) => x >= cx && x < cx + CHUNK && z >= cz && z < cz + CHUNK);
        this.geoJob([x0, z0, x1, z1], () => {
          const c = col('#3d4046');
          const flat = (a, b, d, e) => a < d && b < e && this.ground.flat(a, b, d, e, 0, c, 9);
          const xc = Math.max(x0, Math.min(x1, CANAL.x1)); // the canal ends here
          flat(x0, z0, xc, Math.min(z1, Math.max(z0, cn)));
          flat(x0, Math.max(z0, Math.min(z1, cs)), xc, z1);
          flat(xc, z0, x1, z1);
          for (const [x, z, sx, sz] of mine) {
            if (sx) this.markings.box(x, 0.004, z, sx, 0.006, sz, col('#34373c'), { sides: false });
            else this.markings.cylinder(x, 0.005, z, 0.45, 0.45, 0.01, 8, col('#2a2c30'));
          }
        });
      }
    }
    // Promenade along the beach (it crosses the canal on the Ocean Drive bridge).
    for (const [za, zb] of [[WORLD.z0 - 40, cn], [cs, WORLD.z1 + 40]]) {
      for (let z = za; z < zb; z += 60) {
        const e = Math.min(zb, z + 60);
        this.geoJob([PROMENADE.x0, z, PROMENADE.x1, e], () => {
          const a = Math.max(z, V_EXTENT.z0);
          const b = Math.min(e, V_EXTENT.z1);
          if (b > a) this.curbSide(PROMENADE.x1, a, PROMENADE.x1, b, 'x1');
          this.paver.flat(PROMENADE.x0, z, PROMENADE.x1, e, CURB, col('#cdc2b4'), 4);
          // A stripe of coloured tiles makes the promenade read from far away.
          this.paver.flat(PROMENADE.x0 + 3.2, z, PROMENADE.x0 + 4.8, e, CURB + 0.004, col('#d99a8c'), 4);
        });
      }
    }
    const basin = STRIPS.find((s) => s.id === 'basin');
    this.geoJob([basin.x0, basin.z0, basin.x1, basin.z1], () => {
      const sides = { x0: false, x1: true, z0: false, z1: false };
      this.slab(basin.x0, basin.z0, basin.x1, basin.z1, sides, { type: 'strip', lot: this.innerLot(basin.x0, basin.z0, basin.x1, basin.z1, sides) });
    });
    this.buildMarkings();
  }

  innerLot(x0, z0, x1, z1, sides) {
    return {
      x0: x0 + (sides.x0 ? SIDEWALK : 0),
      x1: x1 - (sides.x1 ? SIDEWALK : 0),
      z0: z0 + (sides.z0 ? SIDEWALK : 0),
      z1: z1 - (sides.z1 ? SIDEWALK : 0),
    };
  }

  curbSide(x0, z0, x1, z1, side) {
    const c = col('#9d988e');
    const G = this.ground;
    if (side === 'x1') G.quad([x0, 0, z1], [x0, 0, z0], [x0, CURB, z0], [x0, CURB, z1], c);
    if (side === 'x0') G.quad([x0, 0, z0], [x0, 0, z1], [x0, CURB, z1], [x0, CURB, z0], c);
    if (side === 'z1') G.quad([x0, 0, z1], [x1, 0, z1], [x1, CURB, z1], [x0, CURB, z1], c);
    if (side === 'z0') G.quad([x1, 0, z0], [x0, 0, z0], [x0, CURB, z0], [x1, CURB, z0], c);
  }

  slab(x0, z0, x1, z1, sides, block) {
    if (block.square) return this.squareSlab(x0, z0, x1, z1, block);
    if (block.cuts && block.cuts.length) return this.cutSlab(x0, z0, x1, z1, block, block.cuts[0]);
    if (block.quay) sides = { ...sides, [block.quay]: 'quay' };
    if (sides.x0) this.curbSide(x0, z0, x0, z1, 'x0');
    if (sides.x1) this.curbSide(x1, z0, x1, z1, 'x1');
    if (sides.z0 && sides.z0 !== 'quay') this.curbSide(x0, z0, x1, z0, 'z0');
    if (sides.z1 && sides.z1 !== 'quay') this.curbSide(x0, z1, x1, z1, 'z1');
    const L = block.lot;
    const sw = col('#c6bfb4');
    const P = this.paver;
    // Sidewalk ring (only on sides that face a road; elsewhere the lot reaches the edge).
    const j = {};
    for (const s of ['z0', 'z1', 'x0', 'x1']) j[s] = sides[s] && hasJooy(block, s) ? JOOY.band : 0;
    if (sides.z0) P.flat(x0, z0 + j.z0, x1, L.z0, CURB, sw, 4);
    if (sides.z1) P.flat(x0, L.z1, x1, z1 - j.z1, CURB, sw, 4);
    if (sides.x0) P.flat(x0 + j.x0, L.z0, L.x0, L.z1, CURB, sw, 4);
    if (sides.x1) P.flat(L.x1, L.z0, x1 - j.x1, L.z1, CURB, sw, 4);
    if (j.z0) jooyBand(this, block, 'z0', x0, x1, sw);
    if (j.z1) jooyBand(this, block, 'z1', x0, x1, sw);
    if (j.x0) jooyBand(this, block, 'x0', L.z0, L.z1, sw);
    if (j.x1) jooyBand(this, block, 'x1', L.z0, L.z1, sw);
    // Curb edge highlight.
    const edge = col('#c9c3b8');
    const e = 0.35;
    if (sides.z0) this.markings.flat(x0, z0, x1, z0 + e, CURB + 0.003, edge);
    if (sides.z1) this.markings.flat(x0, z1 - e, x1, z1, CURB + 0.003, edge);
    if (sides.x0) this.markings.flat(x0, z0, x0 + e, z1, CURB + 0.003, edge);
    if (sides.x1) this.markings.flat(x1 - e, z0, x1, z1, CURB + 0.003, edge);
    const lotColors = {
      park: '#62b04f',
      parking: '#4a4d53',
      gas: '#c8c2b8',
      strip: '#c2bbaf',
      plaza: null,
      garden: '#62b04f',
      tgarden: '#5da24c',
      pitch: '#58a548',
      industry: '#a9a59b',
      tehran: '#cbc3b6',
      bazaar: '#cfc4b2',
    };
    const t = block.type;
    if (t === 'plaza' || t === 'hotels') {
      P.flat(L.x0, L.z0, L.x1, L.z1, CURB, col(t === 'plaza' ? '#cfc3b3' : '#cdc4b7'), 4);
    } else {
      this.ground.flat(L.x0, L.z0, L.x1, L.z1, CURB, col(lotColors[t] || '#d6d0c5'), 6);
    }
  }

  /** Block slab with a corner bitten off by a roundabout: sidewalk and lot follow the curve. */
  cutSlab(x0, z0, x1, z1, block, o) {
    const G = this.ground;
    const c = col('#9d988e');
    const R = o.r;
    // Straight curbs, clipped where the ring takes over.
    const edges = [
      [x0, z0, x1, z0, 'z0'],
      [x0, z1, x1, z1, 'z1'],
      [x0, z0, x0, z1, 'x0'],
      [x1, z0, x1, z1, 'x1'],
    ];
    const edge = col('#c9c3b8');
    const e = 0.35;
    for (const [ax, az, bx, bz, side] of edges) {
      for (const [px, pz, qx, qz] of clipOutside(ax, az, bx, bz, o, R)) {
        this.curbSide(px, pz, qx, qz, side);
        if (side === 'z0') this.markings.flat(px, pz, qx, pz + e, CURB + 0.003, edge);
        if (side === 'z1') this.markings.flat(px, pz - e, qx, pz, CURB + 0.003, edge);
        if (side === 'x0') this.markings.flat(px, pz, px + e, qz, CURB + 0.003, edge);
        if (side === 'x1') this.markings.flat(px - e, pz, px, qz, CURB + 0.003, edge);
      }
    }
    // Curved curb and sidewalk round the ring.
    const poly = rectMinusDisk(x0, z0, x1, z1, o, R, 16);
    const arc = poly.filter(([x, z]) => Math.abs(Math.hypot(x - o.x, z - o.z) - R) < 0.01);
    for (let i = 0; i < arc.length - 1; i++) {
      const [ax, az] = arc[i];
      const [bx, bz] = arc[i + 1];
      // Face the centre of the roundabout.
      const q = [[ax, 0, az], [bx, 0, bz], [bx, CURB, bz], [ax, CURB, az]];
      const nx = (az - bz) * 1;
      const nz = (bx - ax) * 1;
      const toward = nx * (o.x - ax) + nz * (o.z - az) > 0;
      if (toward) G.quad(q[0], q[1], q[2], q[3], c);
      else G.quad(q[1], q[0], q[3], q[2], c);
    }
    const a0 = Math.atan2(arc[0][1] - o.z, arc[0][0] - o.x);
    let a1 = Math.atan2(arc[arc.length - 1][1] - o.z, arc[arc.length - 1][0] - o.x);
    while (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
    while (a0 - a1 > Math.PI) a1 += Math.PI * 2;
    this.markings.ring(o.x, o.z, R, R + e, CURB + 0.003, edge, 16, Math.min(a0, a1), Math.max(a0, a1));
    // The pavement, less the bands along the kerb that hold a water channel.
    const sw = col('#c6bfb4');
    const j = {};
    for (const s of ['z0', 'z1', 'x0', 'x1']) j[s] = hasJooy(block, s) ? JOOY.band : 0;
    this.paver.poly(rectMinusDisk(x0 + j.x0, z0 + j.z0, x1 - j.x1, z1 - j.z1, o, R, 16), CURB, sw, 4);
    for (const s in j) {
      if (!j[s]) continue;
      const horiz = s[0] === 'z';
      const [a, b] = horiz ? [x0, x1] : [z0, z1];
      const c = horiz ? o.x : o.z;
      const d = Math.abs(block[s] - (horiz ? o.z : o.x));
      if (d >= R) {
        jooyBand(this, block, s, a, b, sw);
        continue;
      }
      // Up to the ring, then whatever the curve leaves.
      const reach = Math.sqrt(R * R - d * d) + 1;
      const from = (a + b) / 2 < c ? c - reach : c + reach;
      if (from < c) jooyBand(this, block, s, a, from, sw);
      else jooyBand(this, block, s, from, b, sw);
      bandEnd(this, block, s, from, o, sw);
    }
    // The lot keeps a sidewalk's width from the ring.
    const L = block.lot;
    const lot = rectMinusDisk(L.x0, L.z0, L.x1, L.z1, o, R + SIDEWALK, 16);
    const lotColors = { park: '#62b04f', parking: '#4a4d53', gas: '#c8c2b8' };
    if (block.type === 'plaza' || block.type === 'hotels') this.paver.poly(lot, CURB + 0.004, col(block.type === 'plaza' ? '#cfc3b3' : '#cdc4b7'), 4);
    else this.ground.poly(lot, CURB + 0.004, col(lotColors[block.type] || '#d6d0c5'), 6);
  }

  /** Block slab with a corner on the Azadi ring. */
  squareSlab(x0, z0, x1, z1, block) {
    const c = col('#9d988e');
    const edge = col('#c9c3b8');
    const e = 0.35;
    for (const [ax, az, bx, bz, side] of [[x0, z0, x1, z0, 'z0'], [x0, z1, x1, z1, 'z1'], [x0, z0, x0, z1, 'x0'], [x1, z0, x1, z1, 'x1']]) {
      for (const [px, pz, qx, qz] of clipOutsideSquare(ax, az, bx, bz)) {
        this.curbSide(px, pz, qx, qz, side);
        if (side === 'z0') this.markings.flat(px, pz, qx, pz + e, CURB + 0.003, edge);
        if (side === 'z1') this.markings.flat(px, pz - e, qx, pz, CURB + 0.003, edge);
        if (side === 'x0') this.markings.flat(px, pz, px + e, qz, CURB + 0.003, edge);
        if (side === 'x1') this.markings.flat(px - e, pz, px, qz, CURB + 0.003, edge);
      }
    }
    const S = rectMinusSquare(x0, z0, x1, z1, 0, 24);
    this.ovalCurb(S.t0, S.t1, 0, 24, true, c);
    this.paver.poly(S.poly, CURB, col('#c6bfb4'), 4);
    const L = block.lot;
    this.paver.poly(rectMinusSquare(L.x0, L.z0, L.x1, L.z1, 6.5, 24).poly, CURB + 0.004, col('#d3cabb'), 4);
  }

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

  buildMarkings() {
    const white = col('#f2f2ee');
    const yellow = col('#f5c33b');
    const segs = [];
    // How far a junction reaches along a road, and what kind it is.
    const junction = (v, h, along) => {
      const o = ROUNDABOUTS.find((k) => k.x === v.x && k.z === h.z);
      if (o) return { kind: 'round', ext: o.r };
      if (!isStreet(h)) return { kind: 'pass', ext: CANAL.half };
      return { kind: 'x', ext: roadHalf(along === 'v' ? h : v) };
    };
    // Collect segments between adjacent intersections for every road.
    for (const r of [...V_ROADS, ...H_ROADS]) {
      if (!isStreet(r)) continue;
      const vert = V_ROADS.includes(r);
      const at = JUNCTIONS.filter((j) => (vert ? j.v : j.h) === r).map((j) => ({ c: vert ? j.h.z : j.v.x, ...junction(j.v, j.h, vert ? 'v' : 'h') }));
      if (r.from === 'square') at.push({ c: r.c0, kind: 'round', ext: 2 });
      if (r.to === 'square') at.push({ c: r.c1, kind: 'round', ext: 2 });
      at.sort((a, b) => a.c - b.c);
      for (let i = 0; i < at.length - 1; i++) {
        const u0 = at[i].c + at[i].ext;
        const u1 = at[i + 1].c - at[i + 1].ext;
        const ends = [at[i].kind, at[i + 1].kind];
        segs.push(vert ? { road: r, x0: r.x, z0: u0, x1: r.x, z1: u1, ends } : { road: r, x0: u0, z0: r.z, x1: u1, z1: r.z, ends });
      }
    }
    for (const s of segs) this.geoJob([Math.min(s.x0, s.x1), Math.min(s.z0, s.z1), Math.max(s.x0, s.x1), Math.max(s.z0, s.z1)], () => {
      const hw = roadHalf(s.road);
      const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
      const ux = (s.x1 - s.x0) / L;
      const uz = (s.z1 - s.z0) / L;
      // Lines run on to the bridges; elsewhere they stop at the stop line.
      const s0 = s.ends[0] === 'pass' ? 0 : STOP_LINE;
      const s1 = s.ends[1] === 'pass' ? 0 : STOP_LINE;
      const sx = s.x0 + ux * s0;
      const sz = s.z0 + uz * s0;
      const ex = s.x1 - ux * s1;
      const ez = s.z1 - uz * s1;
      if (s.road.type === 'main') {
        this.stripe(sx, sz, ex, ez, 0.18, 0.13, yellow);
        this.stripe(sx, sz, ex, ez, -0.18, 0.13, yellow);
        this.dashed(sx, sz, ex, ez, 4.5, 0.13, white);
        this.dashed(sx, sz, ex, ez, -4.5, 0.13, white);
      } else {
        this.dashed(sx, sz, ex, ez, 0, 0.14, yellow, 4, 3);
      }
      this.stripe(sx, sz, ex, ez, hw - 0.45, 0.13, white);
      this.stripe(sx, sz, ex, ez, -(hw - 0.45), 0.13, white);
      // Stop lines (right half of each approach) and zebra crosswalks at both ends.
      for (const end of [0, 1]) {
        if (s.ends[end] === 'pass') continue;
        const bx = end ? s.x1 : s.x0;
        const bz = end ? s.z1 : s.z0;
        const dir = end ? 1 : -1; // direction of travel towards this end
        const tx = ux * dir;
        const tz = uz * dir;
        const rx = -tz;
        const rz = tx;
        const slx = bx - tx * (STOP_LINE - 0.2);
        const slz = bz - tz * (STOP_LINE - 0.2);
        if (s.ends[end] === 'round') {
          // Give-way line: a row of triangles pointing at the approaching traffic.
          for (let o = 0.6; o < hw - 0.4; o += 1.1) {
            const px = slx + rx * o;
            const pz = slz + rz * o;
            this.markings.poly([[px - rx * 0.4, pz - rz * 0.4], [px + rx * 0.4, pz + rz * 0.4], [px - tx * 0.75, pz - tz * 0.75]], 0.013, white);
          }
        } else this.markings.quad(
          [slx + rx * (hw - 0.3), 0.013, slz + rz * (hw - 0.3)],
          [slx + rx * 0.1, 0.013, slz + rz * 0.1],
          [slx + rx * 0.1 + tx * 0.45, 0.013, slz + rz * 0.1 + tz * 0.45],
          [slx + rx * (hw - 0.3) + tx * 0.45, 0.013, slz + rz * (hw - 0.3) + tz * 0.45],
          white,
        );
        const c0 = CROSSWALK_GAP;
        for (let o = -hw + 0.8; o < hw - 0.5; o += 1.25) {
          const ax = bx - tx * (c0 + CROSSWALK_W);
          const az = bz - tz * (c0 + CROSSWALK_W);
          const cx = bx - tx * c0;
          const cz = bz - tz * c0;
          this.stripe(ax, az, cx, cz, o, 0.6, white);
        }
      }
    });
  }

  // ---- beach, ocean edge, pier --------------------------------------------------------------

  buildBeach() {
    const x0 = PROMENADE.x0;
    const xs = [];
    for (let x = x0; x > -260; x -= x > -175 ? 3 : 10) xs.push(x);
    const zs = [];
    for (let z = WORLD.z0 - 60; z <= WORLD.z1 + 60; z += 4) zs.push(z);
    // Extra rows so the canal's channel has steep banks.
    for (const e of [CANAL.z - CANAL.half, CANAL.z + CANAL.half]) zs.push(e - 0.05, e + 0.05);
    zs.sort((a, b) => a - b);
    const dry = new THREE.Color('#ecd6a4');
    const wet = new THREE.Color('#c7a874');
    const under = new THREE.Color('#9c8a62');
    const cAt = (x, z, h) => {
      if (h < WATER_LEVEL - 0.05) return under;
      if (h < WATER_LEVEL + 0.12) return wet;
      const n = (Math.sin(x * 0.7 + z * 0.31) + Math.sin(z * 1.3)) * 0.02;
      return dry.clone().offsetHSL(0, 0, n);
    };
    const band = (j0, j1) => {
      const S = this.sand;
      for (let i = 0; i < xs.length - 1; i++) for (let j = j0; j < j1; j++) {
        const xa = xs[i];
        const xb = xs[i + 1];
        const za = zs[j];
        const zb = zs[j + 1];
        const ha = beachHeight(xa, za);
        const hb = beachHeight(xb, za);
        const hc = beachHeight(xb, zb);
        const hd = beachHeight(xa, zb);
        const c = cAt((xa + xb) / 2, (za + zb) / 2, (ha + hb + hc + hd) / 4);
        // Ordered so the quad faces up.
        S.quad([xb, hc, zb], [xa, hd, zb], [xa, ha, za], [xb, hb, za], c, [
          [xb / 5, zb / 5],
          [xa / 5, zb / 5],
          [xa / 5, za / 5],
          [xb / 5, za / 5],
        ]);
      }
    };
    for (let j = 0; j < zs.length - 1; j += 15) {
      const k = Math.min(zs.length - 1, j + 15);
      this.geoJob([-200, zs[j], x0, zs[k]], () => band(j, k));
    }
    // Beach furniture.
    const r = this.rng;
    const umbrellaColors = ['#ff5d73', '#ffd23f', '#3fc1c9', '#ff9f1c', '#6a4cff', '#2ec4b6'];
    const canalGap = (z, m) => Math.abs(z - CANAL.z) < CANAL.half + m;
    for (let z = -185; z < 190; z += r.range(9, 15)) {
      if (z > -72 && z < -48) continue; // pier
      if (canalGap(z, 6)) continue;
      const x = r.range(-138, -124);
      const color = r.pick(umbrellaColors);
      this.props.add('umbrella', x, z, r.range(0, 6), { color });
      if (r.chance(0.8)) this.props.add('lounger', x + r.range(-1.8, -1.2), z + r.range(-1, 1), Math.PI / 2 + r.range(-0.3, 0.3));
      if (r.chance(0.5)) this.props.add('lounger', x + r.range(1.2, 1.8), z + r.range(-1, 1), Math.PI / 2 + r.range(-0.3, 0.3));
    }
    for (const z of [-140, -10, 130, 175]) this.props.add('lifeguard', -142, z, -Math.PI / 2);
    for (let i = 0; i < 18; i++) {
      const z = r.range(-195, 195);
      if (z > -80 && z < -40) continue;
      if (canalGap(z, 5)) continue;
      this.props.add('rock', r.range(-162, -150), z, r.range(0, 6), { scale: r.range(0.6, 1.6) });
    }
    // Promenade palms, lamps and benches.
    for (let z = -196; z <= 196; z += 9) {
      if (z > -66 && z < -54) continue;
      if (canalGap(z, 2)) continue;
      this.props.add('palm', PROMENADE.x0 + 1.2, z + r.range(-1, 1), r.range(0, 6), { scale: r.range(0.9, 1.15) });
    }
    for (let z = -190; z <= 190; z += 24) {
      if (z > -70 && z < -50) continue;
      if (canalGap(z, 3)) continue;
      this.props.add('lamp', PROMENADE.x1 - 0.6, z, Math.PI / 2);
      this.props.add('bench', PROMENADE.x0 + 3.0, z + 4.5, -Math.PI / 2);
      if (r.chance(0.6)) this.props.add('bin', PROMENADE.x0 + 2.6, z + 7.5, 0);
    }
    // The new stretches north and south.
    const n = new RNG(4021);
    for (const [za, zb] of [[-340, -200], [200, 340]]) {
      for (let z = za; z < zb; z += n.range(10, 17)) {
        const x = n.range(-138, -124);
        this.props.add('umbrella', x, z, n.range(0, 6), { color: n.pick(umbrellaColors) });
        if (n.chance(0.8)) this.props.add('lounger', x + n.range(-1.8, -1.2), z + n.range(-1, 1), Math.PI / 2 + n.range(-0.3, 0.3));
      }
      this.props.add('lifeguard', -142, (za + zb) / 2, -Math.PI / 2);
      for (let i = 0; i < 10; i++) this.props.add('rock', n.range(-162, -150), n.range(za, zb), n.range(0, 6), { scale: n.range(0.6, 1.6) });
      for (let z = za; z <= zb; z += 9) this.props.add('palm', PROMENADE.x0 + 1.2, z + n.range(-1, 1), n.range(0, 6), { scale: n.range(0.9, 1.15) });
      for (let z = za + 8; z <= zb; z += 24) {
        this.props.add('lamp', PROMENADE.x1 - 0.6, z, Math.PI / 2);
        this.props.add('bench', PROMENADE.x0 + 3.0, z + 4.5, -Math.PI / 2);
      }
    }
    // Volleyball net.
    this.geoJob([-133, 35, -131, 47], () => {
      const C = this.chunk(-132, 40);
      for (const z of [36, 46]) C.details.box(-132, 1.2, z, 0.1, 2.4, 0.1, col('#f2f2f2'));
      C.details.box(-132, 2.1, 41, 0.04, 0.8, 10, col('#222831'));
    });
  }

  buildPier() {
    const W = PIER.walk;
    const P = PIER.platform;
    const C = this.chunk(-170, -60);
    const D = C.details;
    const plankA = col('#a27b52');
    const plankB = col('#8f6a45');
    const deck = PIER.deck;
    // Walkway deck with the ramp section.
    for (let x = W.x1; x > W.x0; x -= 0.8) {
      const xa = x;
      const xb = Math.max(W.x0, x - 0.8);
      const ya = pierDeckHeight(xa);
      const yb = pierDeckHeight(xb);
      const c = Math.round(x / 0.8) % 2 ? plankA : plankB;
      D.quad([xa, ya, W.z1], [xa, ya, W.z0], [xb, yb, W.z0], [xb, yb, W.z1], c);
    }
    D.boxMinMax(W.x0, deck - 0.35, W.z0, W.x1 - 8, deck - 0.02, W.z1, col('#6d5036'), { top: false });
    // Platform.
    for (let x = P.x1; x > P.x0; x -= 0.8) {
      const c = Math.round(x / 0.8) % 2 ? plankA : plankB;
      D.flat(x - 0.8, P.z0, x, P.z1, deck, c);
    }
    D.boxMinMax(P.x0, deck - 0.4, P.z0, P.x1, deck - 0.02, P.z1, col('#6d5036'), { top: false });
    // Pilings.
    for (let x = W.x1 - 10; x > W.x0; x -= 6) for (const z of [W.z0 + 0.4, W.z1 - 0.4]) D.cylinder(x, -3, z, 0.22, 0.25, deck + 2.6, 6, col('#5b4330'));
    for (let x = P.x1 - 2; x > P.x0; x -= 6) for (let z = P.z0 + 1; z < P.z1; z += 7) D.cylinder(x, -3, z, 0.25, 0.28, deck + 2.6, 6, col('#5b4330'));
    // Railings + colliders.
    const rail = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(L / 2.4));
      for (let k = 0; k <= n; k++) {
        const x = x0 + ((x1 - x0) * k) / n;
        const z = z0 + ((z1 - z0) * k) / n;
        D.box(x, pierDeckHeight(x) + 0.55, z, 0.12, 1.1, 0.12, col('#f4efe6'));
      }
      for (let k = 0; k < n; k++) {
        const xa = x0 + ((x1 - x0) * k) / n;
        const xb = x0 + ((x1 - x0) * (k + 1)) / n;
        const za = z0 + ((z1 - z0) * k) / n;
        const zb = z0 + ((z1 - z0) * (k + 1)) / n;
        const ya = pierDeckHeight(xa) + 1.05;
        const yb = pierDeckHeight(xb) + 1.05;
        const dx = xb - xa;
        const dz = zb - za;
        const len = Math.hypot(dx, dz);
        const nx = (-dz / len) * 0.04;
        const nz = (dx / len) * 0.04;
        D.quad([xa + nx, ya, za + nz], [xb + nx, yb, zb + nz], [xb + nx, yb - 0.1, zb + nz], [xa + nx, ya - 0.1, za + nz], col('#f4efe6'));
        D.quad([xb - nx, yb, zb - nz], [xa - nx, ya, za - nz], [xa - nx, ya - 0.1, za - nz], [xb - nx, yb - 0.1, zb - nz], col('#f4efe6'));
      }
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const ang = Math.atan2(x1 - x0, z1 - z0);
      this.physics.addStatic(makeOBB(cx, cz, 0.15, L / 2 + 0.1, ang, -5, deck + 1.1, 'rail'));
    };
    rail(W.x1 - 1, W.z0, W.x0, W.z0);
    rail(W.x1 - 1, W.z1, W.x0, W.z1);
    rail(P.x1, P.z0, P.x1, W.z0);
    rail(P.x1, W.z1, P.x1, P.z1);
    rail(P.x1, P.z0, P.x0, P.z0);
    rail(P.x1, P.z1, P.x0, P.z1);
    rail(P.x0, P.z0, P.x0, P.z1);
    // Lamps and kiosks on the pier.
    for (let x = W.x1 - 12; x > W.x0; x -= 18) {
      this.props.add('lamp', x, W.z0 + 0.5, 0, { y: pierDeckHeight(x) });
      this.props.add('lamp', x - 9, W.z1 - 0.5, Math.PI, { y: pierDeckHeight(x - 9) });
    }
    this.kiosk(-176, -47.5, 0, 'tacos', '#ffd23f');
    this.kiosk(-188, -47.5, 0, 'pizza', '#ff5d5d');
    for (const x of [-172, -192]) this.props.add('bench', x, -73.5, 0, { y: deck });
    this.sign(-131, deck + 3.2, -60, 1, 0, 'pier', 1.4, 9);
    // Entrance arch.
    for (const z of [W.z0 + 0.3, W.z1 - 0.3]) D.box(-121, pierDeckHeight(-121) + 2.2, z, 0.4, 4.4, 0.4, col('#f4efe6'));
    D.box(-121, pierDeckHeight(-121) + 4.4, -60, 0.5, 0.6, 8.6, col('#f4efe6'));
    C.signs && this.sign(-120.7, pierDeckHeight(-121) + 4.1, -60, 1, 0, 'pier', 0.9, 7);
    this.neonOutline(C, [[-121.3, -64], [-121.3, -56]], pierDeckHeight(-121) + 4.75, '#ff7a2f', [0]);
    this.buildFerrisWheel(-185, -60, deck);
  }

  kiosk(x, z, rot, signId, color) {
    const C = this.chunk(x, z);
    const D = C.details;
    D.box(x, PIER.deck + 1.2, z, 5, 2.4, 3, col('#f4efe6'));
    // Striped awning.
    for (let i = 0; i < 6; i++) {
      const c = i % 2 ? col('#ffffff') : col(color);
      D.quad([x - 2.5 + i * 0.833, PIER.deck + 2.7, z - 1.5], [x - 2.5 + (i + 1) * 0.833, PIER.deck + 2.7, z - 1.5], [x - 2.5 + (i + 1) * 0.833, PIER.deck + 2.3, z - 2.8], [x - 2.5 + i * 0.833, PIER.deck + 2.3, z - 2.8], c);
    }
    this.sign(x, PIER.deck + 2.75, z - 1.5, 0, -1, signId, 0.7, 4.6);
    this.physics.addStatic(makeOBB(x, z, 2.5, 1.5, 0, PIER.deck, PIER.deck + 2.6, 'building'));
  }

  buildFerrisWheel(x, z, base) {
    const C = this.chunk(x, z);
    const D = C.details;
    const R = 11;
    const hub = base + R + 2.5;
    // A-frame supports (static).
    for (const dz of [-1.6, 1.6]) {
      for (const dx of [-5, 5]) {
        const len = Math.hypot(dx, hub - base);
        const m = new THREE.Matrix4().makeTranslation(x + dx / 2, base + (hub - base) / 2, z + dz);
        m.multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(dx, hub - base)));
        D.addGeometry(new THREE.BoxGeometry(0.35, len, 0.35), m, col('#f4efe6'));
      }
    }
    D.box(x, hub, z, 0.6, 0.6, 3.6, col('#c9c3b8'));
    this.physics.addStatic(makeOBB(x, z, 5.5, 2.2, 0, base, base + 3, 'building'));
    // Rotating wheel (separate object).
    const wheel = new MeshBuilder();
    const neonB = new MeshBuilder();
    const spokes = 16;
    for (const dz of [-1.2, 1.2]) {
      for (let i = 0; i < spokes; i++) {
        const a0 = (i / spokes) * Math.PI * 2;
        const a1 = ((i + 1) / spokes) * Math.PI * 2;
        const p0 = [Math.cos(a0) * R, Math.sin(a0) * R];
        const p1 = [Math.cos(a1) * R, Math.sin(a1) * R];
        const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
        const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const m = new THREE.Matrix4().makeTranslation(mid[0], mid[1], dz);
        m.multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(p1[1] - p0[1], p1[0] - p0[0])));
        wheel.addGeometry(new THREE.BoxGeometry(L + 0.2, 0.25, 0.25), m, col('#f4efe6'));
        neonB.addGeometry(new THREE.BoxGeometry(L * 0.9, 0.12, 0.12), m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.2, 0)), col(i % 2 ? '#ff3c8e' : '#25f4ee'));
        const sm = new THREE.Matrix4().makeRotationZ(a0).multiply(new THREE.Matrix4().makeTranslation(R / 2, 0, dz));
        wheel.addGeometry(new THREE.BoxGeometry(R, 0.14, 0.14), sm, col('#dcd6cc'));
      }
    }
    const wheelMesh = new THREE.Mesh(wheel.build(), this.mats.props);
    const neonMesh = new THREE.Mesh(neonB.build(), this.mats.neon);
    const rotor = new THREE.Group();
    rotor.add(wheelMesh, neonMesh);
    rotor.position.set(x, hub, z);
    // Gondolas hang from the rim and stay upright.
    const gondolas = [];
    const gb = new MeshBuilder();
    gb.box(0, -1.0, 0, 1.6, 1.3, 2.0, col('#ffffff'));
    gb.box(0, -0.3, 0, 1.8, 0.15, 2.2, col('#ff5d73'));
    gb.box(0, 0, 0, 0.1, 0.6, 0.1, col('#888888'));
    const gGeo = gb.build();
    const colors = ['#ff5d73', '#3fc1c9', '#ffd23f', '#6a4cff'];
    for (let i = 0; i < 12; i++) {
      const mat = this.mats.props;
      const g = new THREE.Mesh(gGeo, mat);
      g.userData.angle = (i / 12) * Math.PI * 2;
      g.userData.color = colors[i % 4];
      gondolas.push(g);
      this.group.add(g);
    }
    this.group.add(rotor);
    this.animated.push({
      update: (dt, t) => {
        const a = t * 0.06;
        rotor.rotation.z = a;
        for (const g of gondolas) {
          const ang = g.userData.angle + a;
          g.position.set(x + Math.cos(ang) * R, hub + Math.sin(ang) * R, z);
        }
      },
    });
    this.ferris = rotor;
  }

  // ---- buildings ---------------------------------------------------------------------------

  decoHotel(block, x0, z0, x1, z1, floors, tint, signId, neonColor) {
    const ch = 2.2;
    const poly = [
      [x0 + ch, z1],
      [x1, z1],
      [x1, z0],
      [x0 + ch, z0],
      [x0, z0 + ch],
      [x0, z1 - ch],
    ];
    const gh = 4.2;
    const fh = 3.3;
    const top = CURB + gh + floors * fh;
    const isFront = (i) => i === 3 || i === 4 || i === 5;
    const C = this.facade(poly, CURB, top, {
      tint,
      groundH: gh,
      groundTile: TILE.LOBBY,
      upperTile: TILE.DECO,
      sideTile: TILE.SIDE,
      sideGround: TILE.SIDE,
      floorH: fh,
      bayW: 3.4,
      front: (i) => isFront(i),
    });
    this.collideRect(x0, z0, x1, z1, top - CURB);
    this.parapet(C, poly, top, tint, 1.0);
    const accent = col(tint).clone().offsetHSL(0, 0.15, -0.12);
    const lighter = col(tint).clone().offsetHSL(0, -0.05, 0.08);
    // Eyebrow ledges across the front.
    for (let f = 0; f < floors; f++) {
      const y = CURB + gh + f * fh + fh - 0.55;
      this.edgeBox(C.details, poly[4], poly[5], y, 0.16, 0.8, 0.4, lighter, 0);
      this.edgeBox(C.details, poly[3], poly[4], y, 0.16, 0.8, 0.4, lighter, 0);
      this.edgeBox(C.details, poly[5], poly[0], y, 0.16, 0.8, 0.4, lighter, 0);
    }
    // Central fin rising above the roof with a neon edge.
    const zc = (z0 + z1) / 2;
    const finTop = top + 4.5;
    C.details.box(x0 - 0.5, (CURB + gh + finTop) / 2, zc, 1.0, finTop - CURB - gh, 1.0, accent);
    C.neon.box(x0 - 1.05, (CURB + gh + 0.5 + finTop) / 2, zc, 0.12, finTop - CURB - gh - 0.6, 0.14, col(neonColor));
    // Crown above the roof with the hotel name.
    C.details.box(x0 + 0.6, top + 1.6, zc, 1.2, 3.2, Math.min(12, z1 - z0 - 3), lighter);
    this.sign(x0, top + 0.6, zc, -1, 0, signId, 1.8, Math.min(11, z1 - z0 - 4));
    this.neonOutline(C, [[x0 + 0.02, zc - Math.min(6, (z1 - z0 - 3) / 2)], [x0 + 0.02, zc + Math.min(6, (z1 - z0 - 3) / 2)]], top + 3.2, neonColor, [0], -0.1);
    this.neonOutline(C, poly, top + 1.0, neonColor, [3, 4, 5], 0.1);
    // Entrance canopy.
    C.details.box(x0 - 1.4, CURB + 3.6, zc, 2.8, 0.25, 6, accent);
    C.neon.box(x0 - 2.8, CURB + 3.6, zc, 0.12, 0.12, 6, col(neonColor));
    // Rooftop extras.
    if (this.rng.chance(0.5)) {
      C.details.box((x0 + x1) / 2 + 2, top + 0.05, zc, 5, 0.1, 3.5, col('#3ec7d8'));
    }
    C.details.box(x1 - 2.5, top + 0.7, z0 + 2.5, 1.6, 1.4, 1.6, col('#c9c9c9'));
  }

  tower(block, x0, z0, x1, z1, height, style) {
    const fit = fitFootprint(x0, z0, x1, z1);
    if (!fit) return CURB;
    [x0, z0, x1, z1] = fit;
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
    const tile = style === 0 ? TILE.GLASS : style === 1 ? TILE.GLASS2 : TILE.OFFICE;
    const h1 = CURB + podH + (height - podH) * (style === 2 ? 1 : 0.72);
    const body = rectPoly(tx0, tz0, tx1, tz1);
    this.facade(body, CURB + podH, h1, { tint: style === 2 ? tint : '#ffffff', upperTile: tile, floorH: 3.6, bayW: 4.2 });
    let top = h1;
    if (style !== 2) {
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
    const fit = fitFootprint(x0, z0, x1, z1);
    if (!fit) return CURB;
    [x0, z0, x1, z1] = fit;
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
      if (this.physics !== NO_PHYSICS) this.shopDoors.push({ x: (p0[0] + p1[0]) / 2, z: (p0[1] + p1[1]) / 2, nx, nz });
      dressShop(this, id, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, nx, nz, L);
      this.sign((p0[0] + p1[0]) / 2, y0 + 3.45, (p0[1] + p1[1]) / 2, nx, nz, id, 0.75, Math.min(L - 1, 9));
      if (named) signId = null;
    }
  }

  shopRow(block, x0, z0, x1, z1, signId, floors = 1, signFace = null) {
    const fit = fitFootprint(x0, z0, x1, z1);
    if (!fit) return CURB;
    [x0, z0, x1, z1] = fit;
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

  warehouse(x0, z0, x1, z1, frontEdge) {
    const r = this.rng;
    const tint = r.pick(['#d9d4cc', '#cfd8dc', '#e3d5c2', '#c9d6c4']);
    const poly = rectPoly(x0, z0, x1, z1);
    const h = r.range(7, 11);
    const C = this.facade(poly, CURB, CURB + h, {
      tint,
      groundH: 5,
      groundTile: TILE.ROLLUP,
      upperTile: TILE.WAREHOUSE,
      sideTile: TILE.WAREHOUSE,
      sideGround: TILE.WAREHOUSE,
      floorH: 3,
      bayW: 6,
      front: (i) => i === frontEdge,
    });
    this.collideRect(x0, z0, x1, z1, h);
    this.parapet(C, poly, CURB + h, tint, 0.5);
    // Skylights.
    for (let x = x0 + 4; x < x1 - 4; x += 7) C.details.box(x, CURB + h + 0.4, (z0 + z1) / 2, 3, 0.8, (z1 - z0) * 0.5, col('#9fc2cc'));
  }

  // ---- districts ---------------------------------------------------------------------------

  streetProps(block, opts = {}) {
    const r = this.rng;
    const sides = [
      { side: 'z0', x0: block.x0, z0: block.z0, x1: block.x1, z1: block.z0, nx: 0, nz: -1 },
      { side: 'z1', x0: block.x0, z0: block.z1, x1: block.x1, z1: block.z1, nx: 0, nz: 1 },
      { side: 'x0', x0: block.x0, z0: block.z0, x1: block.x0, z1: block.z1, nx: -1, nz: 0 },
      { side: 'x1', x0: block.x1, z0: block.z0, x1: block.x1, z1: block.z1, nx: 1, nz: 0 },
    ];
    for (const s of sides) {
      if (opts.skip && opts.skip.includes(s.side)) continue;
      const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
      const ux = (s.x1 - s.x0) / L;
      const uz = (s.z1 - s.z0) / L;
      const rot = Math.atan2(s.nx, s.nz);
      const at = (d, inset) => [s.x0 + ux * d - s.nx * inset, s.z0 + uz * d - s.nz * inset];
      // Lamps (arm over the road), spaced out so the kerb is mostly clear.
      for (let d = 11; d < L - 8; d += 30) {
        const [x, z] = at(d, 0.7);
        this.props.add('lamp', x, z, rot);
      }
      // Trees/palms in between, set back from the kerb.
      const tree = opts.tree || 'palm';
      const planes = hasPlanes(block, s.side);
      for (let d = 26; d < L - 12; d += 30) {
        const [x, z] = at(d + r.range(-1, 1), 1.7);
        if (opts.noTrees) break;
        this.props.add(planes ? 'chenar' : tree, x, z, r.range(0, 6), { scale: r.range(0.85, 1.1) });
      }
      // Valiasr Street is known for its planes: two more between each pair of lamps.
      if (planes && !opts.noTrees && roadAlong(block, s.side)?.id === 'central') {
        for (let d = 18.5; d < L - 12; d += 15) {
          if (opts.busStop === s.side && Math.abs(d - L / 2) < 4) continue;
          const [x, z] = at(d, 1.7);
          this.props.add('chenar', x, z, d, { scale: 0.85 + ((d * 7) % 5) * 0.05 });
        }
      }
      // A little street furniture, against the building side of the footpath.
      const furniture = ['bench', 'bin', 'news', 'planter', 'bin', 'hydrant'];
      for (let d = 16; d < L - 12; d += r.range(16, 24)) {
        if (r.chance(0.65)) continue;
        const kind = r.pick(furniture);
        const inset = kind === 'bench' ? 3.3 : kind === 'hydrant' && !hasJooy(block, s.side) ? 1.3 : 3.1;
        const [x, z] = at(d, inset);
        this.props.add(kind, x, z, rot); // benches face the street
      }
      if (opts.busStop === s.side) {
        const [x, z] = at(L / 2, 2.0);
        this.props.add('busstop', x, z, rot + Math.PI);
      }
    }
  }

  buildBlock(b) {
    const r = this.rng;
    const L = b.lot;
    switch (b.type) {
      case 'hotels': {
        const signs = ['coral', 'flamingo', 'palmmotel', 'starlite', 'tides', 'ocean'];
        let z = L.z0;
        const depth = 18;
        while (L.z1 - z > 10) {
          const w = Math.min(L.z1 - z, r.range(13, 17));
          if (L.z1 - z - w < 10) {
            this.decoHotel(b, L.x0, z, L.x0 + depth, L.z1, r.int(3, 6), r.pick(PASTELS), r.pick(signs), r.pick(NEONS));
            break;
          }
          this.decoHotel(b, L.x0, z, L.x0 + depth, z + w, r.int(3, 6), r.pick(PASTELS), r.pick(signs), r.pick(NEONS));
          z += w + 2.5;
        }
        // Alley then low apartments at the back.
        const ax = L.x0 + depth + 5;
        const mid = (L.z0 + L.z1) / 2;
        this.apartment(b, ax, L.z0, L.x1, mid - 3, r.int(2, 4), { shops: false });
        this.apartment(b, ax, mid + 3, L.x1, L.z1, r.int(2, 4), { shops: false });
        this.props.add('dumpster', L.x0 + depth + 2.4, mid - 8, Math.PI / 2);
        this.props.add('dumpster', L.x0 + depth + 2.4, mid + 9, Math.PI / 2);
        this.streetProps(b, { busStop: 'x0' });
        break;
      }
      case 'downtown': {
        const mx = (L.x0 + L.x1) / 2;
        const mz = (L.z0 + L.z1) / 2;
        const a = 2.5; // half alley
        const quads = [
          [L.x0, L.z0, mx - a, mz - a],
          [mx + a, L.z0, L.x1, mz - a],
          [L.x0, mz + a, mx - a, L.z1],
          [mx + a, mz + a, L.x1, L.z1],
        ];
        quads.forEach((q, i) => {
          const kind = r.next();
          if (kind < 0.6) this.tower(b, q[0], q[1], q[2], q[3], r.range(26, 58), r.int(0, 2));
          else this.apartment(b, q[0], q[1], q[2], q[3], r.int(5, 9), { shops: true, tint: r.pick(['#f1ece4', '#e9e4f0', '#e4eef0']) });
          if (i === 0) this.props.add('dumpster', mx, mz - 6, 0);
        });
        this.streetProps(b, { tree: 'tree', busStop: b.col === 1 ? 'x1' : null });
        break;
      }
      case 'towers': {
        this.tower(b, L.x0, L.z0, L.x0 + 24, L.z0 + 22, 72, 1);
        this.tower(b, L.x1 - 18, L.z1 - 20, L.x1, L.z1, 44, 0);
        this.shopRow(b, L.x0, L.z1 - 12, L.x0 + 18, L.z1, 'cinema');
        // Small plaza with planters between towers.
        for (let i = 0; i < 4; i++) this.props.add('planter', L.x0 + 30 + (i % 2) * 6, L.z0 + 6 + Math.floor(i / 2) * 8, 0);
        this.streetProps(b, { tree: 'tree' });
        this.billboard(L.x1 - 9, 49 + CURB, L.z1 - 10, 'vortex', -Math.PI / 2);
        break;
      }
      case 'apartments': {
        const mz = (L.z0 + L.z1) / 2;
        const cols = r.int(2, 3);
        const w = (L.x1 - L.x0 - (cols - 1) * 3) / cols;
        for (let i = 0; i < cols; i++) {
          const ax = L.x0 + i * (w + 3);
          this.apartment(b, ax, L.z0, ax + w, mz - 2.5, r.int(3, 7));
          this.apartment(b, ax, mz + 2.5, ax + w, L.z1, r.int(3, 7));
        }
        if (b.id === 'b14') this.homeDoor(fitFootprint(L.x1 - w, mz + 2.5, L.x1, L.z1)[2], POI.home.z);
        this.props.add('dumpster', L.x0 + w + 1.5, mz, Math.PI / 2);
        this.streetProps(b, { tree: r.chance(0.5) ? 'tree' : 'palm' });
        break;
      }
      case 'shops':
        this.buildShops(b);
        break;
      case 'plaza':
        this.buildPlaza(b);
        break;
      case 'park':
        this.buildPark(b);
        break;
      case 'parking':
        this.buildParking(b);
        break;
      case 'gas':
        this.buildGas(b);
        break;
      case 'garage':
        this.buildGarage(b);
        break;
      case 'police':
        this.buildPolice(b);
        break;
      case 'hospital':
        this.buildHospital(b);
        break;
      default:
        buildQuarterBlock(this, b);
        break;
    }
  }

  buildShops(b) {
    const L = b.lot;
    const d = 12;
    const isMart = b.col === 1;
    // Ring of shops around a service court; the court is reached by an alley from the south.
    if (isMart) {
      this.shopRow(b, L.x0, L.z0, L.x0 + 18, L.z0 + d, 'mart');
      this.shopRow(b, L.x0 + 20, L.z0, L.x1 - 8, L.z0 + d, 'deliver');
    } else {
      this.shopRow(b, L.x0, L.z0, L.x0 + 20, L.z0 + d, 'diner');
      this.shopRow(b, L.x0 + 22, L.z0, L.x1, L.z0 + d, 'surf', 2);
    }
    this.shopRow(b, L.x0, L.z0 + d + 4, L.x0 + d, L.z1 - 12, null, 2);
    this.shopRow(b, L.x1 - d, L.z0 + d + 4, L.x1, L.z1, isMart ? 'threads' : 'gym', 2, isMart ? [1, 0] : null);
    this.shopRow(b, L.x0, L.z1 - 10, L.x1 - d - 8, L.z1, isMart ? 'cafe' : 'arms');
    this.props.add('dumpster', L.x0 + d + 3, L.z0 + d + 8, 0);
    this.props.add('dumpster', L.x1 - d - 3, L.z0 + d + 14, Math.PI / 2);
    if (isMart) {
      // Delivery depot loading bay marker colour on the ground.
      this.markings.flat(L.x0 + 22, L.z0 - 3.6, L.x0 + 30, L.z0 - 0.4, CURB + 0.004, col('#e8a21a'));
    }
    this.streetProps(b, { tree: 'palm', busStop: 'z0' });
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
    const fx = POI.plaza.x - 1;
    const fz = POI.plaza.z;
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
    // Palm ring and benches facing the fountain.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      this.props.add('palm', fx + Math.cos(a) * 11, fz + Math.sin(a) * 11, a);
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
    this.streetProps(b, { tree: 'palm', busStop: 'z1', noTrees: true });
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
    this.streetProps(b, { tree: 'tree' });
  }

  buildParking(b) {
    const L = b.lot;
    const C = this.chunk(b.cx, b.cz);
    const white = col('#f0f0ea');
    // Stall rows along z with an aisle in the middle.
    const rows = [L.z0 + 3, L.z0 + 20, L.z0 + 26, L.z1 - 3];
    const spots = [];
    // Stalls keep clear of a roundabout's sidewalk and of the car dealer's forecourt (east end).
    const dealX = POI.dealer.x - 7.5;
    const clear = (x, z) => x < dealX && ROUNDABOUTS.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + SIDEWALK + 3);
    for (let x = L.x0 + 1.5; x < L.x1 - 2; x += 3) {
      for (const [zs, ze] of [[L.z0 + 0.5, L.z0 + 6.5], [L.z0 + 18, L.z0 + 24], [L.z0 + 24.5, L.z0 + 30.5], [L.z1 - 6.5, L.z1 - 0.5]]) {
        if (clear(x, zs) && clear(x, ze)) this.markings.flat(x - 0.07, zs, x + 0.07, ze, CURB + 0.006, white);
      }
    }
    for (let x = L.x0 + 3; x < L.x1 - 2; x += 3) {
      for (const sp of [{ x, z: L.z0 + 3.5, heading: 0 }, { x, z: L.z0 + 21, heading: Math.PI }, { x, z: L.z0 + 27.5, heading: 0 }, { x, z: L.z1 - 3.5, heading: Math.PI }]) {
        if (clear(sp.x - 1.5, sp.z) && clear(sp.x + 1.5, sp.z)) spots.push(sp);
      }
    }
    this.parkingSpots = spots;
    void rows;
    // Booth + barrier.
    C.details.box(L.x0 + 2, CURB + 1.3, b.cz, 2.2, 2.6, 2.2, col('#f4efe6'));
    C.details.box(L.x0 + 2, CURB + 2.75, b.cz, 2.8, 0.3, 2.8, col('#2257c5'));
    this.physics.addStatic(makeOBB(L.x0 + 2, b.cz, 1.1, 1.1, 0, CURB, CURB + 2.9, 'building'));
    this.sign(b.cx, CURB + 5.2, b.z0 + 0.6, 0, -1, 'parking', 1.0, 8);
    C.details.box(b.cx - 4, CURB + 2.6, b.z0 + 0.6, 0.25, 5.2, 0.25, col('#4b5058'));
    C.details.box(b.cx + 4, CURB + 2.6, b.z0 + 0.6, 0.25, 5.2, 0.25, col('#4b5058'));
    for (let x = L.x0 + 8; x < L.x1; x += 14) this.props.add('lamp', x, L.z0 + 12, 0);
    this.buildDealer(b, C);
    this.streetProps(b, { tree: 'tree', noTrees: false });
  }

  /** The car showroom: a turntable pad ringed in neon, a sales kiosk and a pylon sign. */
  buildDealer(b, C) {
    const L = b.lot;
    const D = C.details;
    const px = POI.dealer.x;
    const pz = POI.dealer.z;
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
    const cx = POI.gas.x;
    const cz = POI.gas.z;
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
    this.streetProps(b, { tree: 'palm', skip: [] });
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
    this.streetProps(b, { tree: 'palm', skip: [] });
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
    this.policeSpots = [];
    for (let x = x0 + 3; x < x1 - 2; x += 3.5) {
      this.markings.flat(x - 0.07, L.z1 - 7, x + 0.07, L.z1 - 1, CURB + 0.006, col('#f0f0ea'));
      if (this.policeSpots.length < 3 && x > x0 + 10) this.policeSpots.push({ x: x + 1.75, z: L.z1 - 4, heading: Math.PI });
    }
    this.streetProps(b, { tree: 'tree' });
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
    this.streetProps(b, { tree: 'tree' });
  }

  buildBackdrop() {
    // Low-poly hills around the north, east and south horizon.
    const b = new MeshBuilder();
    const r = new RNG(77);
    const ring = (radius, height, count, a0, a1) => {
      for (let i = 0; i < count; i++) {
        const a = a0 + ((a1 - a0) * (i + r.next() * 0.5)) / count;
        const x = WORLD_CENTER.x + Math.cos(a) * radius;
        const z = WORLD_CENTER.z + Math.sin(a) * radius;
        const h = height * r.range(0.5, 1.2);
        const w = r.range(60, 120);
        const geo = new THREE.ConeGeometry(w, h, 5, 1);
        const m = new THREE.Matrix4().makeTranslation(x, h / 2 - 2, z).multiply(new THREE.Matrix4().makeRotationY(r.next() * 6));
        b.addGeometry(geo, m, null, (p0, p1, p2) => {
          const y = (p0[1] + p1[1] + p2[1]) / 3;
          return y > 32 ? col('#c6c9cc') : y > 12 ? col('#6f8f6a') : col('#7da36f');
        });
      }
    };
    ring(620, 95, 22, -Math.PI * 0.42, Math.PI * 0.42);
    ring(780, 160, 18, -Math.PI * 0.5, Math.PI * 0.5);
    ring(620, 70, 7, Math.PI * 0.42, Math.PI * 0.62);
    ring(620, 70, 7, -Math.PI * 0.62, -Math.PI * 0.42);
    return b.build();
  }

  // ---- assembly -----------------------------------------------------------------------------

  async build(scene, onProgress = () => {}, focus = POI.plaza, radius = 250) {
    const tick = () => new Promise((res) => setTimeout(res, 0));
    this.buildGround();
    this.permanent(() => {
      for (const o of ROUNDABOUTS) buildRoundabout(this, o);
      buildCanal(this);
    });
    onProgress(0.08);
    await tick();
    this.buildBeach();
    this.permanent(() => this.buildPier());
    onProgress(0.12);
    await tick();
    const block = (b, seed) =>
      this.job(
        [b.x0, b.z0, b.x1, b.z1],
        () => {
          this.slab(b.x0, b.z0, b.x1, b.z1, { x0: true, x1: true, z0: true, z1: true }, b);
          this.buildBlock(b);
        },
        seed,
      );
    for (const b of CITY_BLOCKS) block(b, null);
    onProgress(0.2);
    await tick();
    BLOCKS.slice(CITY_BLOCKS.length).forEach((b, i) => block(b, 7001 + i * 97));
    buildSquareRoad(this);
    buildIsland(this);
    buildTower(this);
    buildVerges(this);
    streetPlates(this);
    guideSigns(this);
    onProgress(0.3);
    await tick();

    this.mapColliders = this.realPhysics.grid.all.length;
    const hills = new THREE.Mesh(this.buildBackdrop(), new THREE.MeshLambertMaterial({ vertexColors: true }));
    hills.matrixAutoUpdate = false;
    this.backdrop = hills;
    scene.add(hills);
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
    for (const a of this.animated) a.update(dt, t);
  }

  setShadows(quality) {
    this.stream.setShadows(quality.shadows);
    for (const e of this.resident) e.m.castShadow = e.cast && quality.shadows;
  }
}
