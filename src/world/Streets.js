import { SITES } from './Sites.js';
import { styleOf } from './Quarters.js';
import * as THREE from 'three';
import { LOOK } from '../config/tuning.js';
import { col } from './MeshBuilder.js';
import { makeOBB } from '../physics/Collision.js';
import { RNG } from '../core/math.js';
import { BLOCKS, PLOTS, EDGE, SHORE, LAKE_BOX, WATER_LEVEL, CURB, WORLD, GATES, plotPoint, inLake, inPoly, lakeHeight, onRoad, groundHeightAt } from './CityLayout.js';
import { GATE_HALF } from './Wilds.js';
import { CHUNK } from './ChunkStream.js';
import { STOP_LINE, CROSSWALK_GAP, CROSSWALK_W } from './RoadNetwork.js';
import { JOOY, KERBS, Outline, jooys } from './TownPlan.js';
import { outskirts } from './Outskirts.js';

// The ground of the city: asphalt, kerbs, pavements, lawns, the lines on the road, the bed of the
// lake and the wall round it all. Each function files its work with the CityBuilder in small jobs.

// ---- Polygons ---------------------------------------------------------------------------------------

/** What of a polygon lies on the inner side of the line a*x + b*z = c. */
function half(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const u = a * p[0] + b * p[1] - c;
    const v = a * q[0] + b * q[1] - c;
    if (u <= 0) out.push(p);
    if ((u < 0 && v > 0) || (u > 0 && v < 0)) {
      const t = u / (u - v);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}
const clipBox = (poly, x0, z0, x1, z1) => half(half(half(half(poly, 1, 0, x1), -1, 0, -x0), 0, 1, z1), 0, -1, -z0);

/** The parts of a convex polygon outside a plot. */
function outsidePlot(poly, p) {
  const out = [];
  let rest = poly;
  for (const [x, z, nx, nz] of [[p.x1, p.cz, 1, 0], [p.x0, p.cz, -1, 0], [p.cx, p.z1, 0, 1], [p.cx, p.z0, 0, -1]]) {
    const [px, pz] = plotPoint(p, x, z);
    const a = nx * p.c + nz * p.s;
    const b = -nx * p.s + nz * p.c;
    const c = a * px + b * pz;
    const cut = half(rest, -a, -b, -c);
    if (cut.length > 2) out.push(cut);
    rest = half(rest, a, b, c);
    if (rest.length < 3) break;
  }
  return out;
}

/** Triangles of a polygon with holes, less the plots in it. */
function pieces(contour, holes, plots) {
  const v = (p) => p.map(([x, z]) => new THREE.Vector2(x, z));
  const c = v(contour);
  const h = holes.map(v);
  if (THREE.ShapeUtils.isClockWise(c)) c.reverse();
  for (const k of h) if (!THREE.ShapeUtils.isClockWise(k)) k.reverse();
  const all = [...c, ...h.flat()];
  let out = THREE.ShapeUtils.triangulateShape(c, h).map((t) => t.map((i) => [all[i].x, all[i].y]));
  for (const p of plots) out = out.flatMap((q) => outsidePlot(q, p));
  return out;
}

// ---- Ground --------------------------------------------------------------------------------------------

/** No asphalt under the lake (its block covers the rest of this rectangle). */
const LAKE_HOLE = { ...LAKE_BOX, cx: (LAKE_BOX.x0 + LAKE_BOX.x1) / 2, cz: (LAKE_BOX.z0 + LAKE_BOX.z1) / 2, c: 1, s: 0 };
LAKE_HOLE.x = LAKE_HOLE.cx;
LAKE_HOLE.z = LAKE_HOLE.cz;

export function buildAsphalt(city) {
  const r = new RNG(404);
  for (let x = WORLD.x0; x < WORLD.x1; x += CHUNK) {
    for (let z = WORLD.z0; z < WORLD.z1; z += CHUNK) {
      const poly = clipBox(EDGE, x, z, x + CHUNK, z + CHUNK);
      if (poly.length < 3) continue;
      const parts = x < LAKE_BOX.x1 && x + CHUNK > LAKE_BOX.x0 && z < LAKE_BOX.z1 && z + CHUNK > LAKE_BOX.z0 ? outsidePlot(poly, LAKE_HOLE) : [poly];
      // Darker patches and manholes for texture.
      const mended = [];
      for (let i = 0; i < 12; i++) {
        const px = x + r.next() * CHUNK;
        const pz = z + r.next() * CHUNK;
        const s = r.chance(0.5) ? r.range(1.2, 3.5) : 0;
        const w = s * r.range(0.6, 1.4);
        if ([[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].every(([u, v]) => onRoad(px + u, pz + v))) mended.push([px, pz, s, w]);
      }
      const xs = poly.map((p) => p[0]);
      const zs = poly.map((p) => p[1]);
      city.geoJob([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], () => {
        const c = col(LOOK.asphalt);
        for (const p of parts) city.ground.poly(p, 0, c, 9);
        const dark = c.clone().multiplyScalar(LOOK.asphaltPatch);
        for (const [px, pz, s, w] of mended) {
          if (s) city.markings.box(px, 0.004, pz, s, 0.006, w, dark, { sides: false });
          else city.markings.cylinder(px, 0.005, pz, 0.45, 0.45, 0.01, 8, col('#35383d'));
        }
      });
    }
  }
}

/** Ground of the blocks without houses; elsewhere it is a matter of the neighbourhood. */
const LOT = { park: '#578f43', lake: '#6b9a4c', airport: '#8a9a6a' };

export function buildBlockGround(city) {
  for (const b of BLOCKS) {
    const plots = [...PLOTS.filter((p) => p.block === b.id), ...SITES.filter((s) => s.paved && s.block === b.id)];
    const lot = col(['park', 'lake', 'airport'].includes(b.zone) ? LOT[b.zone] : styleOf(b.quarter, b.zone).lot);
    const O = KERBS[b.id];
    city.geoJob([b.x0, b.z0, b.x1, b.z1], () => {
      const lake = b.zone === 'lake' && b.lots.some((l) => SHORE.every(([x, z]) => inPoly(l, x, z)));
      for (const p of pieces(b.pts, b.lots, plots)) city.paver.poly(p, CURB, col('#c6bfb4'), 4);
      for (const l of b.lots) for (const p of pieces(l, lake ? [SHORE] : [], plots)) city.ground.poly(p, CURB, lot, 6);
      kerb(city, O);
      if (!['lake', 'airport'].includes(b.zone)) tactile(city, O);
    });
  }
}

/** Every corner of an outline moved inwards (or, below 0, outwards) by `d` metres. */
function moved({ pts, turn }, d) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n];
    const b = pts[(i + 1) % n];
    const u = [p[0] - a[0], p[1] - a[1]];
    const v = [b[0] - p[0], b[1] - p[1]];
    const lu = Math.hypot(...u) || 1;
    const lv = Math.hypot(...v) || 1;
    const nx = (u[1] / lu + v[1] / lv) * turn;
    const nz = -(u[0] / lu + v[0] / lv) * turn;
    const l = Math.hypot(nx, nz) || 1;
    return [p[0] - (nx / l) * d, p[1] - (nz / l) * d];
  });
}

const STONE = 0.24; // width of a kerb stone
const LIP = 0.02; // it stands a little higher than the pavement
const GUTTER = 0.38;

/**
 * The kerb round a block: stones with a bevelled edge (their joints are in the shader, which reads the
 * metres along the kerb from uv.x), the concrete gutter in front of them.
 */
function kerb(city, O) {
  const { pts, turn } = O;
  const n = pts.length;
  const c = col(LOOK.kerb);
  const top = CURB + LIP;
  const rows = [
    [pts, 0],
    [pts, top - 0.035],
    [moved(O, 0.035), top],
    [moved(O, STONE), top],
  ];
  const out = moved(O, -GUTTER);
  const cement = col('#827e75');
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const l = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]);
    const [a, b, sa, sb] = turn > 0 ? [j, i, s + l, s] : [i, j, s, s + l];
    for (let k = 0; k < 3; k++) {
      const [lo, y0] = rows[k];
      const [hi, y1] = rows[k + 1];
      city.ground.quad([lo[a][0], y0, lo[a][1]], [lo[b][0], y0, lo[b][1]], [hi[b][0], y1, hi[b][1]], [hi[a][0], y1, hi[a][1]], c, [[sa, k], [sb, k], [sb, k + 1], [sa, k + 1]]);
    }
    city.markings.quad([out[a][0], 0.008, out[a][1]], [out[b][0], 0.008, out[b][1]], [pts[b][0], 0.014, pts[b][1]], [pts[a][0], 0.014, pts[a][1]], cement);
    s += l;
  }
}

/** The ribbed yellow strip that leads the blind along the pavement of the larger streets. */
function tactile(city, O, from = 2.05, w = 0.4) {
  const c = col(LOOK.tactile);
  const y = CURB + 0.012;
  const [a, b] = [moved(O, from), moved(O, from + w)];
  const n = a.length;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const l = Math.hypot(O.pts[j][0] - O.pts[i][0], O.pts[j][1] - O.pts[i][1]);
    const q = [[a[j], s + l, 0], [a[i], s, 0], [b[i], s, 1], [b[j], s + l, 1]];
    if (O.turn < 0) q.reverse();
    city.paver.quad(...q.map(([p]) => [p[0], y, p[1]]), c, q.map(([, u, v]) => [u, v]));
    s += l;
  }
}

const PLOT_LOT = { park: '#578f43', parking: '#4a4d53', gas: '#c8c2b8' };

/** Pavement and floor of a plot, in its own coordinates. */
export function buildPlotGround(city, p) {
  const L = p.lot;
  const P = city.paver;
  const sw = col('#c6bfb4');
  P.flat(p.x0, p.z0, p.x1, L.z0, CURB, sw, 4);
  P.flat(p.x0, L.z1, p.x1, p.z1, CURB, sw, 4);
  P.flat(p.x0, L.z0, L.x0, L.z1, CURB, sw, 4);
  P.flat(L.x1, L.z0, p.x1, L.z1, CURB, sw, 4);
  if (p.type === 'plaza') P.flat(L.x0, L.z0, L.x1, L.z1, CURB, col('#cfc3b3'), 4);
  else city.ground.flat(L.x0, L.z0, L.x1, L.z1, CURB, col(PLOT_LOT[p.type] || '#d6d0c5'), 6);
}

export function buildLakeBed(city) {
  const S = 4;
  const { x0, z0 } = LAKE_BOX;
  const nx = Math.ceil((LAKE_BOX.x1 - x0) / S);
  const nz = Math.ceil((LAKE_BOX.z1 - z0) / S);
  const y = (i, j) => (inLake(x0 + i * S, z0 + j * S) ? lakeHeight(x0 + i * S, z0 + j * S) : CURB - 0.03);
  const dry = col('#dcc794');
  const wet = col('#b0966a');
  const under = col('#6f6a50');
  for (let k = 0; k < nx; k += 24) {
    city.geoJob([x0 + k * S, z0, x0 + Math.min(nx, k + 24) * S, LAKE_BOX.z1], () => {
      for (let i = k; i < Math.min(nx, k + 24); i++) {
        for (let j = 0; j < nz; j++) {
          const X = x0 + i * S;
          const Z = z0 + j * S;
          const h = [y(i, j), y(i + 1, j), y(i + 1, j + 1), y(i, j + 1)];
          if (Math.min(...h) > CURB - 0.031) continue;
          const m = (h[0] + h[1] + h[2] + h[3]) / 4;
          city.sand.quad([X, h[3], Z + S], [X + S, h[2], Z + S], [X + S, h[1], Z], [X, h[0], Z], m < WATER_LEVEL - 0.1 ? under : m < WATER_LEVEL + 0.12 ? wet : dry, [[X / 5, (Z + S) / 5], [(X + S) / 5, (Z + S) / 5], [(X + S) / 5, Z / 5], [X / 5, Z / 5]]);
        }
      }
    });
  }
}

// ---- Lines on the road -----------------------------------------------------------------------------------

const white = col('#f2f2ee');
const yellow = col('#f5c33b');

export function buildMarkings(city, roads, zebras) {
  const crossed = new Set(zebras.map((k) => `${k.node}|${k.key}`));
  for (const p of roads.pieces) {
    const L = p.line;
    const hw = p.road.half;
    const straight = p.pts.length === 2;
    const ends = [p.from, p.to].map((id) => {
      const n = roads.nodes[id];
      const a = n.arms.find((k) => k.key === p.id);
      const has = crossed.has(`${id}|${p.id}`);
      const base = n.ring ? 1.5 : a.set;
      return { n, a, has, base, line: n.arms.length < 2 && !n.ring ? 0 : base + (has ? STOP_LINE : n.signal ? 1.4 : 0) };
    });
    const s0 = ends[0].line;
    const s1 = L.len - ends[1].line;
    const strip = (a, b, off, w, c) => {
      const n = straight ? 1 : Math.max(1, Math.round((b - a) / 5));
      let prev = L.at(a);
      for (let i = 1; i <= n; i++) {
        const cur = L.at(a + ((b - a) * i) / n);
        const at = ([x, z, dx, dz], o) => [x - dz * o, 0.012, z + dx * o];
        city.markings.quad(at(prev, off + w / 2), at(cur, off + w / 2), at(cur, off - w / 2), at(prev, off - w / 2), c);
        prev = cur;
      }
    };
    const box = (a, b) => {
      const q = [0, 0.25, 0.5, 0.75, 1].map((t) => L.point(a + (b - a) * t));
      const xs = q.map((k) => k[0]);
      const zs = q.map((k) => k[1]);
      return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
    };
    const cuts = Math.max(1, Math.round((s1 - s0) / 60));
    if (s1 - s0 > 2) {
      for (let k = 0; k < cuts; k++) {
        const a = s0 + ((s1 - s0) * k) / cuts;
        const b = s0 + ((s1 - s0) * (k + 1)) / cuts;
        city.geoJob(box(a, b), () => {
          const dashed = (off, w, c, dash, gap) => {
            for (let s = a + gap / 2; s + dash <= b; s += dash + gap) strip(s, s + dash, off, w, c);
          };
          if (p.road.type === 'minor') dashed(0, 0.14, yellow, 4, 3);
          else {
            const o = p.road.type === 'highway' ? 0.55 : 0.18;
            strip(a, b, o, 0.13, yellow);
            strip(a, b, -o, 0.13, yellow);
            const lane = p.road.type === 'highway' ? 5.4 : 4.5;
            dashed(lane, 0.13, white, 3, 4);
            dashed(-lane, 0.13, white, 3, 4);
          }
          strip(a, b, hw - 0.45, 0.13, white);
          strip(a, b, -(hw - 0.45), 0.13, white);
        });
      }
    }
    // Stop lines (the right half of each approach) and zebra crossings.
    ends.forEach(({ n, has, base }, e) => {
      if (!n.signal && !n.ring) return;
      const at = (back) => {
        const [x, z, dx, dz] = L.at(e ? L.len - back : back);
        return e ? [x, z, dx, dz] : [x, z, -dx, -dz]; // the way the traffic comes
      };
      const mid = at(base + 2);
      city.geoJob([mid[0] - 2, mid[1] - 2, mid[0] + 2, mid[1] + 2], () => {
        const [x, z, dx, dz] = at(base + (has ? STOP_LINE - 0.2 : 1.2));
        const q = (o, f) => [x - dz * o + dx * f, 0.013, z + dx * o + dz * f];
        if (n.ring) {
          // Give-way line: a row of triangles pointing at the approaching traffic.
          for (let o = 0.6; o < hw - 0.4; o += 1.1) {
            const [u, , v] = q(o, 0);
            city.markings.poly([[u + dz * 0.4, v - dx * 0.4], [u - dz * 0.4, v + dx * 0.4], [u - dx * 0.75, v - dz * 0.75]], 0.013, white);
          }
        } else city.markings.quad(q(hw - 0.3, 0), q(0.1, 0), q(0.1, 0.45), q(hw - 0.3, 0.45), white);
        if (!has) return;
        const [zx, zz, ux, uz] = at(base + CROSSWALK_GAP + CROSSWALK_W / 2);
        const w = CROSSWALK_W / 2;
        for (let o = -hw + 0.8; o < hw - 0.5; o += 1.25) {
          const c = (u, f) => [zx - uz * u + ux * f, 0.012, zz + ux * u + uz * f];
          city.markings.quad(c(o + 0.3, -w), c(o + 0.3, w), c(o - 0.3, w), c(o - 0.3, -w), white);
        }
      });
    });
  }
}

// ---- The border --------------------------------------------------------------------------------------------

/** A low wall round the city with cypresses behind it, open where the forest road goes through. */
export function buildBorder(city) {
  const O = new Outline(EDGE);
  const stone = col('#b9ad98');
  const cap = col('#d8cfbd');
  const soil = col('#9a8c6c');
  const jobs = new Map();
  for (let i = 0; i < EDGE.length; i++) {
    let parts = [[EDGE[i], EDGE[(i + 1) % EDGE.length]]];
    for (const g of GATES) {
      parts = parts.flatMap(([p, q]) => {
        if (Math.min(p[0], q[0]) < 515) return [[p, q]];
        const [a, b] = p[1] < q[1] ? [p, q] : [q, p];
        const lo = g.z - GATE_HALF - 0.4;
        const hi = g.z + GATE_HALF + 0.4;
        if (b[1] < lo || a[1] > hi) return [[p, q]];
        return [a[1] < lo ? [a, [a[0], lo]] : null, b[1] > hi ? [[b[0], hi], b] : null].filter(Boolean);
      });
    }
    for (const [p, q] of parts) {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.05) continue;
      const x = (p[0] + q[0]) / 2;
      const z = (p[1] + q[1]) / 2;
      const rot = Math.atan2(-(q[1] - p[1]) / l, (q[0] - p[0]) / l);
      city.physics.addStatic(makeOBB(x, z, l / 2 + 0.3, 0.4, rot, -2, 5, 'wall')).noRay = true;
      const c = city.physics.addStatic(makeOBB(x, z, l / 2 + 0.2, 0.3, rot, -2, 1.5, 'wall'));
      c.stops = true;
      const key = `${Math.floor(x / 60)}|${Math.floor(z / 60)}`;
      if (!jobs.has(key)) jobs.set(key, []);
      jobs.get(key).push([x, z, l, rot]);
    }
  }
  for (const list of jobs.values()) {
    const xs = list.map((k) => k[0]);
    const zs = list.map((k) => k[1]);
    city.geoJob([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], () => {
      for (const [x, z, l, rot] of list) {
        // Bare ground behind it, up to where the hills begin (to the local +z, which is outwards or not).
        if (x < 515 || Math.abs(z) > 385) {
          const s = O.turn > 0 ? -1 : 1;
          const at = (u, v) => [x + u * Math.cos(rot) + v * s * Math.sin(rot), v > 5 ? -0.1 : 0, z - u * Math.sin(rot) + v * s * Math.cos(rot)];
          const q = [at(-l / 2 - 1, 0), at(l / 2 + 1, 0), at(l / 2 + 4, 26), at(-l / 2 - 4, 26)];
          if (s < 0) q.reverse();
          city.ground.quad(...q, soil);
        }
        city.out.details.box(x, 0.7, z, l + 0.3, 1.4, 0.5, stone, { rotY: rot });
        city.out.details.box(x, 1.46, z, l + 0.4, 0.14, 0.7, cap, { rotY: rot });
      }
    });
  }
  for (let s = 0, k = 0; s < O.len; s += 14, k++) {
    const [x, z] = O.at(s, -4 - (k % 3));
    if (GATES.some((g) => Math.hypot(x - 520, z - g.z) < 16)) continue;
    if (x > 520 && Math.abs(z) < 345) continue; // (the forest begins here)
    city.props.add(k % 4 ? 'cypress' : 'tree', x, z, s, { scale: 0.9 + (k % 5) * 0.08, y: Math.max(groundHeightAt(x, z), outskirts(x, z)) - 0.1, noCollider: true });
  }
}

/**
 * The water channels along the old streets: a slot in the pavement between two rows of stones. The
 * shader looks into it (uv: metres along, metres from its middle).
 */
export function buildJooys(city, roads, zebras) {
  const c = col(LOOK.jooy);
  const groups = new Map();
  for (const line of jooys(roads, zebras)) {
    const key = `${Math.floor(line[2][0] / 60)}|${Math.floor(line[2][1] / 60)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }
  const y = CURB + 0.016;
  const e = JOOY.half + 0.13;
  for (const list of groups.values()) {
    const xs = list.flat().map((p) => p[0]);
    const zs = list.flat().map((p) => p[1]);
    city.geoJob([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], () => {
      for (const line of list) {
        let s = 0;
        for (let i = 0; i + 1 < line.length; i++) {
          const [p, q] = [line[i], line[i + 1]];
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          const P = (k, v, u) => [[k[0] - k[2] * v, y, k[1] - k[3] * v], [u, v]];
          const v = [P(p, -e, s), P(q, -e, s + l), P(q, e, s + l), P(p, e, s)];
          // (Whichever way round the block is written, the strip looks up.)
          const [a, b, d] = [v[0][0], v[1][0], v[3][0]];
          if ((b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]) <= 0) v.reverse();
          city.ground.quad(...v.map((k) => k[0]), c, v.map((k) => k[1]));
          s += l;
        }
      }
    });
  }
}
