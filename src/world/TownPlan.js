// Where the houses, lamps, trees and zebra crossings of the city stand. Pure data (no Three.js), all
// worked out from the blocks and streets of CityLayout.js; CityBuilder draws it, the people walk by it.

import { BLOCKS, PLOTS, SHORE, blockAt, inPoly, onRoad, polyDistance, streetAt, squareAt } from './CityLayout.js';
import { CROSSWALK_GAP, CROSSWALK_W } from './RoadNetwork.js';
import { SITES, siteAt, ropeDistance } from './Sites.js';
import { styleOf } from './Quarters.js';
import { RNG } from '../core/math.js';

// ---- Outlines ------------------------------------------------------------------------------------

/** Walks round an outline: s metres from its first corner to a point on it, and the way out. */
export class Outline {
  constructor(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
      a += p[0] * q[1] - q[0] * p[1];
    }
    this.pts = pts;
    this.turn = Math.sign(a) || 1; // which way round it is written
    this.S = [0];
    for (let i = 0; i < pts.length; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
      this.S.push(this.S[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
    this.len = this.S[pts.length];
  }
  point(s) {
    const { S, pts, len } = this;
    s = ((s % len) + len) % len;
    let lo = 0;
    let hi = pts.length;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (S[m] <= s) lo = m;
      else hi = m;
    }
    const t = (s - S[lo]) / (S[lo + 1] - S[lo] || 1);
    const [p, q] = [pts[lo], pts[(lo + 1) % pts.length]];
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  }
  /** [x, z, nx, nz] with n pointing out of the outline; `inset` metres inside it. */
  at(s, inset = 0, soft = 1.5) {
    const [x, z] = this.point(s);
    const a = this.point(s - soft);
    const b = this.point(s + soft);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = ((b[1] - a[1]) / l) * this.turn;
    const nz = (-(b[0] - a[0]) / l) * this.turn;
    return [x - nx * inset, z - nz * inset, nx, nz];
  }
  /** Where on the outline (x, z) is nearest: { s, d }. */
  nearest(x, z) {
    let best = { s: 0, d: Infinity };
    for (let i = 0; i < this.pts.length; i++) {
      const [ax, az] = this.pts[i];
      const [bx, bz] = this.pts[(i + 1) % this.pts.length];
      const vx = bx - ax;
      const vz = bz - az;
      const l2 = vx * vx + vz * vz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
      const d = Math.hypot(ax + vx * t - x, az + vz * t - z);
      if (d < best.d) best = { s: this.S[i] + t * (this.S[i + 1] - this.S[i]), d };
    }
    return best;
  }
  /** The stretches between its corners: [[s0, s1], ...] (s1 may lie past the end: it goes round). */
  sides() {
    if (this._sides) return this._sides;
    const n = Math.max(6, Math.round(this.len / 2));
    const step = this.len / n;
    const turn = [];
    for (let k = 0; k < n; k++) {
      const p = this.point(k * step);
      const a = this.point(k * step - 6);
      const b = this.point(k * step + 6);
      const c = ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (Math.hypot(p[0] - a[0], p[1] - a[1]) * Math.hypot(b[0] - p[0], b[1] - p[1]) || 1);
      turn.push(Math.acos(Math.max(-1, Math.min(1, c))));
    }
    const at = [];
    for (let k = 0; k < n; k++) {
      if (turn[k] < 0.45) continue;
      let top = true;
      for (let j = -4; j <= 4; j++) if (j && (turn[(k + j + n) % n] > turn[k] || (turn[(k + j + n) % n] === turn[k] && j < 0))) top = false;
      if (top) at.push(k * step);
    }
    this._sides = at.length ? at.map((s, i) => [s, i + 1 < at.length ? at[i + 1] : at[0] + this.len]) : [[0, this.len]];
    return this._sides;
  }
}

export const KERBS = BLOCKS.map((b) => new Outline(b.pts));

// ---- Crossings on foot ------------------------------------------------------------------------------

/**
 * Zebra crossings over the arms of the junctions: { node, key, x, z, dx, dz, half, ends }, (dx, dz)
 * the way out along the street and ends the pavements it joins: { x, z, block, s (on its kerb) }.
 */
export function zebrasOf(roads) {
  const out = [];
  for (const n of roads.nodes) {
    if (!n.signal && !n.ring) continue;
    for (const a of n.arms) {
      if (a.tight || a.piece.line.len < 30) continue;
      const L = a.piece.line;
      const back = (n.ring ? 1.5 : a.set) + CROSSWALK_GAP + CROSSWALK_W / 2;
      const from = a.piece.from === n.id;
      let [x, z, dx, dz] = L.at(from ? back : L.len - back);
      if (!from) (dx = -dx), (dz = -dz);
      const ends = [-1, 1].map((s) => {
        for (const o of [2, 4]) {
          const ex = x - dz * s * (a.half + o);
          const ez = z + dx * s * (a.half + o);
          const block = blockAt(ex, ez);
          if (block) return { x: ex, z: ez, block: block.id, s: KERBS[block.id].nearest(ex, ez).s };
        }
        return null;
      });
      if (ends[0] && ends[1]) out.push({ node: n.id, key: a.key, x, z, dx, dz, half: a.half, ends });
    }
  }
  return out;
}

// ---- Houses ----------------------------------------------------------------------------------------------

/** Two turned rectangles { x, z, w, d, h }: do they overlap (or come nearer than `gap`)? */
function clash(a, b, gap) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const ra = Math.hypot(a.w, a.d) / 2;
  const rb = Math.hypot(b.w, b.d) / 2;
  if (dx * dx + dz * dz > (ra + rb + gap) ** 2) return false;
  for (const [p, q] of [[a, b], [b, a]]) {
    const c = Math.cos(p.h);
    const s = Math.sin(p.h);
    // q in the coordinates of p.
    const u = Math.abs(dx * c - dz * s);
    const v = Math.abs(dx * s + dz * c);
    const t = p.h - q.h;
    const ct = Math.abs(Math.cos(t));
    const st = Math.abs(Math.sin(t));
    if (u > p.w / 2 + (q.w * ct + q.d * st) / 2 + gap) return false;
    if (v > p.d / 2 + (q.w * st + q.d * ct) / 2 + gap) return false;
  }
  return true;
}

/** The corners of a turned rectangle, `cut` metres in from its edges. */
export function corners(r, cut = 0) {
  const c = Math.cos(r.h);
  const s = Math.sin(r.h);
  const u = r.w / 2 - cut;
  const v = r.d / 2 - cut;
  return [[-u, v], [u, v], [u, -v], [-u, -v]].map(([x, z]) => [r.x + x * c + z * s, r.z - x * s + z * c]);
}

function fits(lot, r, cut) {
  const q = corners(r, cut);
  for (let i = 0; i < 4; i++) {
    const [a, b] = [q[i], q[(i + 1) % 4]];
    if (!inPoly(lot, a[0], a[1]) || !inPoly(lot, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) return false;
  }
  const c = Math.cos(r.h);
  const s = Math.sin(r.h);
  return !lot.some(([x, z]) => {
    const dx = x - r.x;
    const dz = z - r.z;
    return Math.abs(dx * c - dz * s) < r.w / 2 - cut && Math.abs(dx * s + dz * c) < r.d / 2 - cut;
  });
}

/** Kinds of block without houses of their own. */
const BARE = new Set(['park', 'lake', 'airport']);
const FLOORS_MAX = 0.62; // chance that a house is no higher than the middle of its range

/** Storeys: mostly in the lower half of the range, now and then one that stands out. */
const storeys = (r, [a, b]) => (r.chance(FLOORS_MAX) ? r.int(a, Math.floor((a + b) / 2)) : r.int(a, b));

/**
 * The houses of a block: { x, z, w, d, h (its front looks along (sin h, cos h)), floors, kind, ends
 * [left, right side open to a street], shops, road, alley (-1, 1: the side where one begins), gap (its
 * width) }. They stand along the pavement; what is left in the middle of a big block gets a few more,
 * with footways between. How big and how close they are is a matter of the neighbourhood (Quarters.js).
 */
function housesOf(b) {
  if (BARE.has(b.zone)) return [];
  const S = styleOf(b.quarter, b.zone);
  const gap = S.gap || 4.5;
  const r = new RNG(9001 + b.id * 131);
  const out = [];
  const plots = [...PLOTS.filter((p) => p.block === b.id), ...SITES.filter((p) => p.blocks.includes(b.id))].map((p) => ({ x: p.x, z: p.z, w: p.x1 - p.x0, d: p.z1 - p.z0, h: p.h }));
  // (Nor under the rope of the cable car.)
  const free = (h, gap) => ropeDistance(h.x, h.z) > h.w / 2 + 3 && !plots.some((p) => clash(h, p, 0.6)) && !out.some((p) => clash(h, p, gap));
  for (const lot of b.lots) {
    const L = new Outline(lot);
    if (L.len < 40) continue;
    const mine = out.length;
    for (const [s0, s1] of L.sides()) {
      let s = s0 + 0.2;
      let run = r.int(...S.lane);
      while (s1 - s > 8) {
        const rest = s1 - s - 0.2;
        let w = r.range(...S.w);
        if (rest - w < S.w[0] * 0.8) w = Math.min(rest, S.w[1] * 1.2);
        const [a, e] = [L.point(s), L.point(s + w)];
        const l = Math.hypot(e[0] - a[0], e[1] - a[1]);
        let house = null;
        if (l > 7) {
          const nx = ((e[1] - a[1]) / l) * L.turn;
          const nz = (-(e[0] - a[0]) / l) * L.turn;
          for (const d of S.d) {
            const h = { x: (a[0] + e[0]) / 2 - (nx * d) / 2, z: (a[1] + e[1]) / 2 - (nz * d) / 2, w: l, d, h: Math.atan2(nx, nz) };
            if (fits(lot, h, 0.7) && free(h, -0.05)) {
              house = h;
              break;
            }
          }
        }
        if (!house) {
          s += 1.5;
          continue;
        }
        const street = streetAt(house.x + Math.sin(house.h) * house.d * 0.5, house.z + Math.cos(house.h) * house.d * 0.5, 60, true);
        const type = street?.piece.road.type || 'minor';
        // (Its ends: what is within 9 m of where the side of the block stops looks at another street.)
        const near = [s - s0 < 3, s1 - s - w < 3];
        out.push({ ...house, block: b.id, zone: b.zone, kind: 'street', road: type, ends: L.turn > 0 ? [near[1], near[0]] : near, floors: storeys(r, S.floors), shops: !!street && type !== 'highway' && r.chance(S.shops[type === 'main' ? 0 : 1]), alley: 0, gap });
        s += w;
        if (--run <= 0) {
          if (s1 - s > gap + 8) out.at(-1).alley = L.turn > 0 ? -1 : 1;
          s += gap;
          run = r.int(...S.lane);
        }
      }
    }
    if (!S.inner) continue;
    // The middle.
    const xs = lot.map((p) => p[0]);
    const zs = lot.map((p) => p[1]);
    const turn = out.length > mine ? out[mine].h : 0;
    const [w, d, room] = S.inner;
    for (let x = Math.min(...xs) + 12; x < Math.max(...xs) - 10; x += 7) {
      for (let z = Math.min(...zs) + 12; z < Math.max(...zs) - 10; z += 7) {
        const h = { x, z, w, d, h: turn };
        if (!fits(lot, h, -4) || !free(h, room)) continue;
        out.push({ ...h, block: b.id, zone: b.zone, kind: 'inner', road: null, ends: [false, false], floors: storeys(r, S.floors), shops: false, alley: 0, gap });
      }
    }
  }
  return out;
}

let houses = null;
/** Every house in town. */
export function townHouses() {
  if (!houses) houses = BLOCKS.flatMap(housesOf);
  return houses;
}

// ---- Along the pavements -----------------------------------------------------------------------------------

/** Streets with plane trees: the avenues everybody knows them from. */
export const PLANES = new Set(['valiasr', 'shariati', 'enghelab', 'kargar', 'keshavarz', 'niavaran', 'velenjak', 'saadat', 'azadi', 'karimkhan', 'mirdamad']);
/** Places cars drive in and out of. */
const DRIVE_IN = new Set(['gas', 'garage', 'parking', 'police', 'hospital']);
const FURNITURE = ['bench', 'bin', 'news', 'planter', 'bin', 'hydrant'];

/** (x, z) -> is the pavement free there: no pole of a traffic light, no end of a zebra crossing? */
function pavementFree(roads, zebras) {
  const keep = [];
  for (const k of zebras) for (const e of k.ends) keep.push([e.x, e.z, 3.4]);
  for (const n of roads.nodes) {
    if (!n.signal) continue;
    for (const a of n.arms) {
      const at = a.piece.from === n.id ? a.set + 2.2 : a.piece.line.len - a.set - 2.2;
      const [x, z, dx, dz] = a.piece.line.at(at);
      for (const s of [-1, 1]) keep.push([x - dz * s * (a.half + 0.9), z + dx * s * (a.half + 0.9), 2.6]);
    }
  }
  const grid = new Map();
  const cell = (x, z) => Math.floor(x / 12) * 1000 + Math.floor(z / 12);
  for (const k of keep) {
    const c = cell(k[0], k[1]);
    if (!grid.has(c)) grid.set(c, []);
    grid.get(c).push(k);
  }
  return (x, z) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of grid.get(cell(x + i * 12, z + j * 12)) || []) if (Math.hypot(k[0] - x, k[1] - z) < k[2]) return false;
    return true;
  };
}

const driveIns = () => PLOTS.filter((p) => DRIVE_IN.has(p.type)).map((p) => ({ x: p.x, z: p.z, w: p.x1 - p.x0, d: p.z1 - p.z0, h: p.h }));

/**
 * Lamps, trees, benches, bus stops: { type, x, z, rot, scale, block }. `clear` = [x, z, r] circles to
 * keep free (signal poles, the ends of the zebras).
 */
export function streetFurniture(roads, zebras) {
  const out = [];
  const free = pavementFree(roads, zebras);
  const drives = driveIns();
  for (const b of BLOCKS) {
    const K = KERBS[b.id];
    if (K.len < 30) continue;
    const r = new RNG(5003 + b.id * 77);
    for (const [s0, s1] of K.sides()) {
      const L = s1 - s0;
      const put = (type, s, inset, turn = 0, scale = 1, soft = false) => {
        const [x, z, nx, nz] = K.at(s0 + s, inset);
        if (!free(x, z)) return false;
        if (soft && drives.some((p) => clash({ x, z, w: 2, d: 2, h: 0 }, p, 0.5))) return false;
        if (squareAt(x, z, 0.4) || siteAt(x, z, type === 'lamp' ? 0.6 : 1.6)) return false;
        out.push({ type, x, z, rot: Math.atan2(nx, nz) + turn, scale, block: b.id });
        return true;
      };
      const mid = K.at(s0 + L / 2, -2);
      const road = streetAt(mid[0], mid[1], 60, true)?.piece.road;
      if (!onRoad(K.at(s0 + L / 2, -3)[0], K.at(s0 + L / 2, -3)[1])) continue; // (the border of the city)
      const tree = road && PLANES.has(road.id) ? 'chenar' : b.zone === 'airport' ? null : r.pick(b.zone === 'park' || b.zone === 'lake' ? ['tree', 'tree', 'chenar', 'cypress'] : styleOf(b.quarter, b.zone).trees);
      for (let d = 10; d < L - 6; d += 32) put('lamp', d, 0.7);
      if (tree) for (let d = 18; d < L - 8; d += tree === 'chenar' ? 10.7 : 16) put(tree, d + r.range(-0.8, 0.8), 1.6, r.range(0, 6), r.range(0.82, 1.08), true);
      if (road?.type === 'highway' || L < 40) continue;
      for (let d = 14; d < L - 10; d += r.range(16, 26)) {
        if (r.chance(0.6)) continue;
        const kind = r.pick(FURNITURE);
        put(kind, d, kind === 'bench' ? 3.3 : kind === 'hydrant' ? 1.3 : 3.1, 0, 1, true);
      }
      if (L > 90 && r.chance(0.35)) put('busstop', L / 2 + 4, 2.2, Math.PI, 1, true);
    }
  }
  return out;
}

/** Trees, benches and lamps inside the parks and round the lake: like streetFurniture's. */
export function parkGreen() {
  const out = [];
  for (const b of BLOCKS) {
    if (b.zone !== 'park' && b.zone !== 'lake') continue;
    const r = new RNG(7717 + b.id * 31);
    const plots = PLOTS.filter((p) => p.block === b.id);
    for (const lot of b.lots) {
      const xs = lot.map((p) => p[0]);
      const zs = lot.map((p) => p[1]);
      const n = Math.round(b.area / (b.zone === 'lake' ? 210 : 95));
      for (let i = 0; i < n; i++) {
        const x = r.range(Math.min(...xs), Math.max(...xs));
        const z = r.range(Math.min(...zs), Math.max(...zs));
        if (!inPoly(lot, x, z) || polyDistance(lot, x, z) < 1.5) continue;
        if (plots.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 2) || siteAt(x, z, 2.5)) continue;
        if (b.zone === 'lake' && (inPoly(SHORE, x, z) || polyDistance(SHORE, x, z) < 7)) continue;
        out.push({ type: r.pick(b.zone === 'lake' ? ['tree', 'tree', 'bush', 'cypress'] : ['tree', 'tree', 'tree', 'cypress', 'bush']), x, z, rot: r.range(0, 6), scale: r.range(0.8, 1.25), block: b.id });
      }
    }
  }
  // Round the lake: a walk with lamps and benches that look at the water.
  const S = new Outline(SHORE);
  for (let s = 0, k = 0; s < S.len; s += 13, k++) {
    const [x, z, nx, nz] = S.at(s, k % 2 ? -3.6 : -5.2);
    const b = blockAt(x, z);
    if (!b || siteAt(x, z, 0.5)) continue;
    out.push({ type: k % 2 ? 'bench' : 'lamp', x, z, rot: Math.atan2(-nx, -nz), scale: 1, block: b.id });
  }
  return out;
}


/** Streets with a jooy, the open channel in which the water from the mountains runs along the kerb. */
const JOOYS = new Set(['valiasr', 'shariati', 'enghelab', 'kargar', 'niavaran', 'velenjak', 'saadat', 'keshavarz']);
export const JOOY = { inset: 1.12, half: 0.24, piece: 9, bridge: 1.7 };

/** Their pieces, a slab to step over between every two: lists of [x, z, nx, nz] along the middle. */
export function jooys(roads, zebras) {
  const free = pavementFree(roads, zebras);
  const drives = driveIns();
  const out = [];
  for (const b of BLOCKS) {
    const K = KERBS[b.id];
    if (K.len < 30) continue;
    for (const [s0, s1] of K.sides()) {
      const mid = K.at((s0 + s1) / 2, -2);
      if (!JOOYS.has(streetAt(mid[0], mid[1], 60, true)?.piece.road.id)) continue;
      const n = Math.floor((s1 - s0 - 16) / (JOOY.piece + JOOY.bridge));
      for (let i = 0; i < n; i++) {
        const from = s0 + 8 + i * (JOOY.piece + JOOY.bridge);
        const line = [];
        for (let k = 0; k <= 4; k++) line.push(K.at(from + (JOOY.piece * k) / 4, JOOY.inset));
        if (line.some(([x, z]) => !free(x, z) || squareAt(x, z, 1) || drives.some((p) => clash({ x, z, w: 2, d: 2, h: 0 }, p, 1.5)))) continue;
        out.push(line);
      }
    }
  }
  return out;
}
