// The country east of the city: a forest one can drive and walk in, closed off by the Alborz
// mountains. Pure data and height maths (no Three.js), so it can be unit tested; Forest.js draws it.
//
// The playable part is FOREST. Its ground is a height map with 4 m cells: the mesh, the cars and
// the people all read the same triangles, so nothing floats or sinks.

/** The forest one can enter. Past LIMITS the ground rises too steeply to climb. */
export const FOREST = { x0: 520, x1: 860, z0: -350, z1: 350 };
export const LIMITS = { x1: FOREST.x1 - 6, z0: FOREST.z0 + 6, z1: FOREST.z1 - 6 };
/** Openings in the city's eastern wall: where the forest road leaves Azadi and Niloofar streets. */
export const GATES = [{ z: -32 }, { z: 208 }];
export const GATE_HALF = 6;
/** Half the width of the paved road, of a dirt track. */
export const ROAD_HALF = 4.2;
export const TRACK_HALF = 1.7;

const CURB = 0.15;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ---- Noise ------------------------------------------------------------------------------------

function hash(i, j) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise, 0..1, one bump per unit. */
export function noise(x, z) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const a = u * u * u * (u * (u * 6 - 15) + 10);
  const b = v * v * v * (v * (v * 6 - 15) + 10);
  const p = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a;
  const q = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return p + (q - p) * b;
}
/** Sharp crests: several layers of noise folded at the middle, each turned against the last. */
function ridges(x, z) {
  // Bend the ridges, or they would follow the lattice of the noise.
  let u = x + (noise(x * 0.9 + 5.2, z * 0.9 + 1.3) - 0.5) * 1.1;
  let v = z + (noise(x * 0.9 + 9.7, z * 0.9 + 8.4) - 0.5) * 1.1;
  let s = 0;
  let amp = 0.55;
  let w = 1;
  for (let k = 0; k < 5; k++) {
    const n = 1 - Math.abs(noise(u, v) * 2 - 1);
    s += n * n * amp * w;
    w = clamp01(n * 1.4);
    amp *= 0.5;
    const t = u * 1.62 - v * 1.26 + 17.3;
    v = u * 1.26 + v * 1.62 - 9.1;
    u = t;
  }
  return s;
}

// ---- Land without its road ----------------------------------------------------------------------

/** The land before the road is cut into it: rolling hills in the forest, then the mountains. */
export function landHeight(x, z) {
  const t = clamp01((x - FOREST.x0) / (FOREST.x1 - FOREST.x0));
  // Hills that begin a little way from the city and climb to the foot of the mountains.
  const roll = noise(x / 95 + 3.1, z / 95) * 0.65 + noise(x / 41, z / 41 + 7.7) * 0.35;
  let h = CURB + 40 * t ** 1.35 + smooth(0.04, 0.3, t) * (roll - 0.42) * 17 + smooth(0.02, 0.1, t) * (noise(x / 13, z / 13) - 0.5) * 0.7;
  // The rim: steep at once, then the range itself.
  const dz = Math.abs(z) - 344;
  const o = Math.hypot(Math.max(0, x - 854), Math.max(0, dz));
  if (o > 0) {
    const east = smooth(505, 560, x);
    h = h * (x < FOREST.x0 ? 0 : 1) + (13 * (1 - Math.exp(-o / 9)) + noise(x / 19, z / 19) * Math.min(6, o * 0.4)) * east;
    // The Alborz stand in the east; north and south of the city there are only foothills.
    const range = 0.1 + 0.9 * smooth(330, 900, x);
    const far = o < 360 ? smooth(4, 360, o) : 1 - 0.45 * smooth(360, 720, o);
    const crest = 0.5 + 0.75 * noise(z / 330 + 11.2, x / 520);
    h += range * far * crest * (120 + 330 * ridges(x / 265 + 4.2, z / 265));
  }
  return h;
}

// ---- Road, tracks and clearings ------------------------------------------------------------------

/** Points the forest road passes through: from Azadi Street up to the lookout, round, and back. */
const ROAD = [[500, -32], [522, -32], [550, -34], [592, -52], [634, -102], [690, -142], [752, -152], [798, -116], [796, -58], [748, -18], [700, 26], [724, 84], [786, 112], [804, 170], [762, 220], [702, 226], [648, 184], [596, 186], [550, 206], [522, 208], [500, 208]];
const TRACKS = [
  [[671, -131], [664, -168], [690, -206], [668, -250], [628, -276]],
  [[748, 222], [742, 256], [704, 276], [668, 300]],
];
export const LOOKOUT = { x: 811, z: -106, r: 13 };
/** Clearings at the ends of the tracks, each with a shelter. */
export const CLEARINGS = [{ x: 620, z: -282, r: 13 }, { x: 660, z: 304, r: 12 }];

/** A smooth curve through the points, one sample per metre: [[x, z], ...]. */
function curve(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const c = [0, 1].map((a) => {
        const m1 = (p2[a] - p0[a]) / 2;
        const m2 = (p3[a] - p1[a]) / 2;
        const t2 = t * t;
        const t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * p1[a] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[a] + (t3 - t2) * m2;
      });
      out.push(c);
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

export const FOREST_ROAD = curve(ROAD);
export const FOREST_TRACKS = TRACKS.map(curve);

/** Height along a path: the land under it, evened out, `ends` pinned where given. */
function profile(path, half, ends) {
  let y = path.map(([x, z]) => landHeight(Math.max(x, FOREST.x0), z));
  for (let pass = 0; pass < 3; pass++) {
    const sum = [0];
    for (const v of y) sum.push(sum[sum.length - 1] + v);
    y = y.map((_, i) => {
      const a = Math.max(0, i - half);
      const b = Math.min(y.length - 1, i + half);
      return (sum[b + 1] - sum[a]) / (b - a + 1);
    });
  }
  const n = y.length - 1;
  return y.map((v, i) => {
    if (ends[0] !== null) v = ends[0] + (v - ends[0]) * smooth(22, 70, i);
    if (ends[1] !== null) v = ends[1] + (v - ends[1]) * smooth(22, 70, n - i);
    return v;
  });
}

// ---- The height map --------------------------------------------------------------------------------

/** The map covers more than one can reach, so that its edge hides in the mountainside. */
export const GRID = { x0: 520, z0: -392, cell: 4, nx: 96, nz: 196 };
/** Distances to the road and the tracks, one value per square metre (metres * 16, at most 255). */
export const MASK = { w: GRID.nx * GRID.cell, h: GRID.nz * GRID.cell, scale: 16 };

let land = null;
/** Heights and distances, worked out the first time somebody asks. */
export function wilds() {
  if (land) return land;
  const { nx, nz, cell, x0, z0 } = GRID;
  const H = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[i + j * (nx + 1)] = landHeight(x0 + i * cell, z0 + j * cell);

  // Flatten a band along each path, and clearings, into the land.
  const near = new Float32Array(H.length);
  const at = new Float32Array(H.length);
  const flatten = (path, y, r0, r1) => {
    near.fill(1e9);
    path.forEach(([px, pz], k) => {
      const i0 = Math.max(0, Math.ceil((px - r1 - x0) / cell));
      const i1 = Math.min(nx, Math.floor((px + r1 - x0) / cell));
      const j0 = Math.max(0, Math.ceil((pz - r1 - z0) / cell));
      const j1 = Math.min(nz, Math.floor((pz + r1 - z0) / cell));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(x0 + i * cell - px, z0 + j * cell - pz);
          const n = i + j * (nx + 1);
          if (d < near[n]) (near[n] = d), (at[n] = y[k]);
        }
      }
    });
    for (let n = 0; n < H.length; n++) if (near[n] < r1) H[n] = at[n] + (H[n] - at[n]) * smooth(r0, r1, near[n]);
  };
  const roadY = profile(FOREST_ROAD, 40, [0, 0]);
  const heightAt = (px, pz) => sample(H, px, pz);
  const trackYs = FOREST_TRACKS.map((t) => profile(t, 14, [null, null]));
  FOREST_TRACKS.forEach((t, k) => flatten(t, trackYs[k], 4, 14));
  for (const c of CLEARINGS) flatten([[c.x, c.z]], [heightAt(c.x, c.z)], c.r + 1, c.r + 16);
  // The lookout is level with the road beside it.
  let best = 0;
  FOREST_ROAD.forEach(([x, z], k) => {
    const b = FOREST_ROAD[best];
    if (Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < Math.hypot(b[0] - LOOKOUT.x, b[1] - LOOKOUT.z)) best = k;
  });
  flatten([[LOOKOUT.x, LOOKOUT.z]], [roadY[best]], LOOKOUT.r + 3, LOOKOUT.r + 18);
  flatten(FOREST_ROAD, roadY, 10.5, 27);

  // Distances for the ground's shader and for what the tyres are on.
  const { w, h, scale } = MASK;
  const mask = new Uint8Array(w * h * 4).fill(255);
  for (let n = 0; n < w * h; n++) mask[n * 4 + 2] = 128;
  const R = 255 / scale;
  const dist = new Float32Array(w * h);
  const stamp = (path, ch, extra) => {
    dist.fill(1e9);
    const put = (px, pz, r, side) => {
      const reach = R + r;
      for (let j = Math.max(0, Math.floor(pz - reach - z0)); j <= Math.min(h - 1, pz + reach - z0); j++) {
        for (let i = Math.max(0, Math.floor(px - reach - x0)); i <= Math.min(w - 1, px + reach - x0); i++) {
          const ex = x0 + i + 0.5 - px;
          const ez = z0 + j + 0.5 - pz;
          const d = Math.max(0, Math.hypot(ex, ez) - r);
          const n = i + j * w;
          if (d >= dist[n]) continue;
          dist[n] = d;
          mask[n * 4 + ch] = Math.min(255, Math.round(d * scale));
          // Which side of the road, and how far: for the lines down its middle.
          if (side) mask[n * 4 + 2] = Math.max(0, Math.min(255, Math.round(128 + (side[0] * ez - side[1] * ex) * 42)));
        }
      }
    };
    path.forEach(([px, pz], k) => {
      const a = path[Math.max(0, k - 1)];
      const b = path[Math.min(path.length - 1, k + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      put(px, pz, 0, ch === 0 ? [(b[0] - a[0]) / l, (b[1] - a[1]) / l] : null);
    });
    return put;
  };
  const put = stamp(FOREST_ROAD, 0);
  put(LOOKOUT.x, LOOKOUT.z, LOOKOUT.r - ROAD_HALF, null);
  // Every track starts at the road and ends in its clearing.
  const all = FOREST_TRACKS.flat();
  const putT = stamp(all, 1);
  for (const c of CLEARINGS) putT(c.x, c.z, c.r - 5, null);
  land = { H, mask, roadY };
  return land;
}

/** Height on the triangles of the map (each cell is cut from its x1/z0 to its x0/z1 corner). */
function sample(H, x, z) {
  const { nx, nz, cell, x0, z0 } = GRID;
  const u = Math.max(0, Math.min(nx - 1e-4, (x - x0) / cell));
  const v = Math.max(0, Math.min(nz - 1e-4, (z - z0) / cell));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = u - i;
  const b = v - j;
  const n = i + j * (nx + 1);
  const h10 = H[n + 1];
  const h01 = H[n + nx + 1];
  if (a + b <= 1) return H[n] + (h10 - H[n]) * a + (h01 - H[n]) * b;
  const h11 = H[n + nx + 2];
  return h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
}

export const inForest = (x) => x >= FOREST.x0;
export const forestHeight = (x, z) => sample(wilds().H, x, z);

const maskAt = (x, z, ch) => {
  const i = Math.floor(x - GRID.x0);
  const j = Math.floor(z - GRID.z0);
  if (i < 0 || j < 0 || i >= MASK.w || j >= MASK.h) return 255;
  return wilds().mask[(i + j * MASK.w) * 4 + ch];
};
/** Metres to the middle of the forest road / of a track (at most 16). */
export const forestRoadDistance = (x, z) => maskAt(x, z, 0) / MASK.scale;
export const trackDistance = (x, z) => maskAt(x, z, 1) / MASK.scale;

/** What the tyres are on, east of the city. */
export function forestSurface(x, z) {
  if (forestRoadDistance(x, z) <= ROAD_HALF) return 'asphalt';
  return trackDistance(x, z) <= TRACK_HALF ? 'dirt' : 'grass';
}

/** In one of the two gaps in the eastern wall (or on the bit of road through it)? */
export const inGate = (z, half = GATE_HALF) => GATES.some((g) => Math.abs(z - g.z) < half);

export const atLookout = (x, z) => Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) < LOOKOUT.r + 8;

// ---- Trees ------------------------------------------------------------------------------------------

/**
 * Every tree of the forest: [{ x, z, kind: 0 oak-like | 1 fir, s: size, r: turn, solid }].
 * Always the same ones, so that what stops a car is also what one sees.
 */
export function forestTrees() {
  const out = [];
  const step = 7.6;
  const x1 = GRID.x0 + GRID.nx * GRID.cell - 6;
  const z1 = GRID.z0 + GRID.nz * GRID.cell - 6;
  for (let j = 0, z = GRID.z0 + 6; z < z1; z += step, j++) {
    for (let i = 0, x = GRID.x0 + 5; x < x1; x += step, i++) {
      const px = x + (hash(i + 900, j) - 0.5) * step * 0.85;
      const pz = z + (hash(i, j + 700) - 0.5) * step * 0.85;
      // Dense and open stretches; beside the city wall the wood begins loosely.
      const wood = noise(px / 47 + 20, pz / 47) * 0.75 + noise(px / 17, pz / 17 + 31) * 0.25;
      const edge = smooth(520, 560, px);
      if (hash(i + 31, j + 57) > 0.12 + (0.35 + 0.65 * smooth(0.25, 0.55, wood)) * (0.45 + 0.55 * edge)) continue;
      if (forestRoadDistance(px, pz) < 8.5 || trackDistance(px, pz) < 3.6) continue;
      if (Math.hypot(px - LOOKOUT.x, pz - LOOKOUT.z) < LOOKOUT.r + 4) continue;
      if (CLEARINGS.some((c) => Math.hypot(px - c.x, pz - c.z) < c.r + 1)) continue;
      const high = smooth(14, 46, landHeight(px, pz));
      const kind = hash(i + 7, j + 3) < 0.22 + 0.62 * high ? 1 : 0;
      out.push({ x: px, z: pz, kind, s: (kind ? 0.8 : 0.85) + hash(i, j) * 0.65, r: hash(i + 5, j + 11) * 6.283, solid: px < LIMITS.x1 + 3 && pz > LIMITS.z0 - 3 && pz < LIMITS.z1 + 3 });
    }
  }
  return out;
}

/** A random spot on the forest road, in the right-hand lane of the way it leads: { x, z, h }. */
export function forestLane(rnd, near) {
  const all = [];
  FOREST_ROAD.forEach(([x, z], k) => k > 30 && k < FOREST_ROAD.length - 30 && Math.hypot(x - near.x, z - near.z) < near.r && all.push(k));
  if (!all.length) return null;
  const k = all[Math.floor(rnd() * all.length)];
  const [x, z] = FOREST_ROAD[k];
  const [ax, az] = FOREST_ROAD[k - 2];
  const [bx, bz] = FOREST_ROAD[k + 2];
  // Facing the one they are after.
  let h = Math.atan2(bx - ax, bz - az);
  if ((bx - ax) * (near.x - x) + (bz - az) * (near.z - z) < 0) h += Math.PI;
  return { x: x - Math.cos(h) * 2.1, z: z + Math.sin(h) * 2.1, h };
}

// ---- Finding the way -----------------------------------------------------------------------------------

/** Nearest sample of the forest road. */
function nearestOnRoad(x, z) {
  let k = 0;
  let bd = 1e9;
  FOREST_ROAD.forEach(([a, b], i) => {
    const d = (a - x) ** 2 + (b - z) ** 2;
    if (d < bd) (bd = d), (k = i);
  });
  return k;
}
const between = (a, b) => {
  const out = [];
  const s = a < b ? 6 : -6;
  for (let k = a; s > 0 ? k < b : k > b; k += s) out.push(FOREST_ROAD[k].slice());
  out.push(FOREST_ROAD[b].slice());
  return out;
};
/** Way along the forest road between two points in the forest. */
export const forestWay = (x0, z0, x1, z1) => [...between(nearestOnRoad(x0, z0), nearestOnRoad(x1, z1)), [x1, z1]];
/**
 * Way from a point in the forest to the city, by the gate that is the shorter way to (tx, tz):
 * the points up to the end of the road in Alborz Street.
 */
export function wayOut(x, z, tx, tz) {
  const k = nearestOnRoad(x, z);
  const n = FOREST_ROAD.length - 1;
  const cost = (end) => Math.abs(end - k) + Math.abs(FOREST_ROAD[end][0] - tx) + Math.abs(FOREST_ROAD[end][1] - tz);
  return between(k, cost(0) <= cost(n) ? 0 : n);
}
