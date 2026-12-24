import { LOOK } from '../config/tuning.js';
import * as THREE from 'three';
import { MeshBuilder, col } from './MeshBuilder.js';
import { makeOBB, makeCircle } from '../physics/Collision.js';
import {
  V_ROADS,
  H_ROADS,
  CANAL,
  BRIDGES,
  JETTIES,
  JETTY_TOP,
  BRIDGE_RISE,
  ISLAND_TOP,
  PROMENADE,
  CURB,
  WATER_LEVEL,
  bridgeArch,
  roadHalf,
} from './CityLayout.js';

// The two landmarks that break up the street grid: the Neon Circle roundabout with its spire,
// and the Neon Canal with its arched bridges, quays, jetties and moored boats.
// Both add to the CityBuilder's merged meshes, colliders and props.

const TAU = Math.PI * 2;

/** Quad whose front faces roughly along (nx, ny, nz), whatever order the corners come in. */
function face(B, a, b, c, d, color, nx, ny, nz) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  if (cx * nx + cy * ny + cz * nz >= 0) B.quad(a, b, c, d, color);
  else B.quad(d, c, b, a, color);
}

/** Thin box from p to q (any direction), for neon edges and rails. */
function beam(B, p, q, w, color) {
  const dir = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  const len = dir.length();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()),
    new THREE.Vector3(1, 1, 1),
  );
  const g = new THREE.BoxGeometry(w, len, w);
  B.addGeometry(g, m, color);
  g.dispose();
}

// ---------------------------------------------------------------------------- roundabout

export function buildRoundabout(city, o) {
  const C = city.chunk(o.x, o.z);
  const D = C.details;
  const N = C.neon;
  const M = city.markings;
  const white = col('#f2f2ee');
  const vRoad = V_ROADS.find((r) => r.x === o.x);
  const hRoad = H_ROADS.find((r) => r.z === o.z);
  // Angles (atan2(dz, dx)) of the four approaches and half the angle each opening spans.
  const openings = [
    [0, hRoad],
    [Math.PI, hRoad],
    [Math.PI / 2, vRoad],
    [-Math.PI / 2, vRoad],
  ].map(([a, r]) => [a, Math.asin(Math.min(1, (roadHalf(r) + 0.6) / (o.r - 0.5)))]);
  const inOpening = (a) => openings.some(([c, h]) => Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) < h);

  // Ring markings: outer edge (broken at the entries), dashed lane divider, inner edge.
  const segs = 72;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    if (!inOpening((a0 + a1) / 2)) M.ring(o.x, o.z, o.r - 0.6, o.r - 0.45, 0.012, white, 1, a0, a1);
  }
  const mid = (o.island + o.r) / 2 + 0.3;
  for (let i = 0; i < 44; i += 2) M.ring(o.x, o.z, mid - 0.07, mid + 0.07, 0.012, white, 2, (i / 44) * TAU, ((i + 1) / 44) * TAU);
  M.ring(o.x, o.z, o.island + 0.35, o.island + 0.5, 0.012, white, 48);
  // Red and white kerb stones round the island.
  for (let i = 0; i < 32; i++) M.ring(o.x, o.z, o.island, o.island + 0.3, 0.011, col(i % 2 ? '#e8e3da' : '#d9413b'), 1, (i / 32) * TAU, ((i + 1) / 32) * TAU);

  // Island: kerb, lawn, flower ring.
  D.cylinder(o.x, 0, o.z, o.island, o.island, ISLAND_TOP, 40, col('#cfc8ba'));
  city.ground.ring(o.x, o.z, 0, o.island - 0.3, ISLAND_TOP + 0.003, col('#549040'), 40);
  const flowers = ['#ff5d8f', '#ffd23f', '#b44dff', '#ffffff'];
  for (let i = 0; i < 40; i++) M.ring(o.x, o.z, o.island - 1.6, o.island - 0.6, ISLAND_TOP + 0.008, col(flowers[i % flowers.length]), 1, (i / 40) * TAU, ((i + 1) / 40) * TAU);

  // Fountain basin round the spire.
  const y0 = ISLAND_TOP;
  D.cylinder(o.x, y0, o.z, 5.2, 5.4, 0.55, 24, col('#e9e2d6'));
  D.cylinder(o.x, y0 + 0.56, o.z, 4.7, 4.7, 0.02, 24, col('#2fb6c9'));
  N.cylinder(o.x, y0 + 0.56, o.z, 5.25, 5.25, 0.06, 24, col('#25f4ee'), { open: true });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    D.cylinder(o.x + Math.cos(a) * 3.9, y0 + 0.5, o.z + Math.sin(a) * 3.9, 0.12, 0.18, 0.9, 6, col('#bfe9ef'));
  }
  // Stepped plinth and the Neon Spire.
  D.cylinder(o.x, y0, o.z, 2.6, 2.9, 1.3, 8, col('#ece6da'));
  D.cylinder(o.x, y0 + 1.3, o.z, 1.9, 2.2, 0.8, 8, col('#f4efe6'));
  const base = y0 + 2.1;
  const H = 17;
  const r0 = 1.25;
  const r1 = 0.22;
  D.cylinder(o.x, base, o.z, r1, r0, H, 4, col('#f6f3ee'), { rotY: Math.PI / 4 });
  const neons = ['#ff3c8e', '#25f4ee', '#b44dff', '#ffd23f'];
  for (let k = 0; k < 4; k++) {
    // Neon edges up the four corners of the obelisk.
    const a = (k / 4) * TAU;
    const p = [o.x + Math.cos(a) * (r0 + 0.04), base + 0.2, o.z + Math.sin(a) * (r0 + 0.04)];
    const q = [o.x + Math.cos(a) * (r1 + 0.04), base + H - 0.2, o.z + Math.sin(a) * (r1 + 0.04)];
    beam(N, p, q, 0.09, col(neons[k]));
    // Bands round it.
    const h = 3 + k * 3.8;
    const rr = r0 + (r1 - r0) * (h / H) + 0.05;
    N.cylinder(o.x, base + h, o.z, rr, rr, 0.16, 4, col(neons[(k + 1) % 4]), { open: true, rotY: Math.PI / 4 });
  }
  N.cylinder(o.x, base + H, o.z, 0, 0.32, 1.1, 4, col('#ff3c8e'), { rotY: Math.PI / 4 });
  city.physics.addStatic(makeCircle(o.x, o.z, o.island, -0.5, ISLAND_TOP + 0.08, 'island'));
  city.physics.addStatic(makeCircle(o.x, o.z, 5.3, ISLAND_TOP, ISLAND_TOP + 0.6, 'fountain'));
  city.physics.addStatic(makeCircle(o.x, o.z, 2.9, ISLAND_TOP, base + H, 'building'));
  city.landmarks.push({ x: o.x, y: base + H, z: o.z, kind: 'spire' });

  // Palms on the island and round the corners of the four blocks.
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * TAU) / 4;
    city.props.add('palm', o.x + Math.cos(a) * 6.9, o.z + Math.sin(a) * 6.9, a, { force: true, scale: 1.15 });
    for (const da of [-0.17, 0.17]) {
      const b = a + da;
      city.props.add('palm', o.x + Math.cos(b) * (o.r + 2.8), o.z + Math.sin(b) * (o.r + 2.8), b, { scale: 1.05 });
    }
    // Lamp at the kerb, arm over the ring; a bench facing the spire.
    const lx = o.x + Math.cos(a) * (o.r + 0.7);
    const lz = o.z + Math.sin(a) * (o.r + 0.7);
    city.props.add('lamp', lx, lz, Math.atan2(o.x - lx, o.z - lz));
    const bx = o.x + Math.cos(a) * (o.r + 3.0);
    const bz = o.z + Math.sin(a) * (o.r + 3.0);
    city.props.add('bench', bx, bz, Math.atan2(o.x - bx, o.z - bz) + Math.PI);
  }
}

// ---------------------------------------------------------------------------- canal

export function buildCanal(city) {
  const zN = CANAL.z - CANAL.half;
  const zS = CANAL.z + CANAL.half;
  const x0 = PROMENADE.x0;
  const x1 = CANAL.x1;
  const G = city.ground;
  const stone = col('#958d80');
  const algae = col('#4d5a4b');
  const coping = col('#ddd5c6');
  const iron = col('#2d3138');
  const D = (x, z) => city.chunk(x, z).details;

  // Quay walls down into the water, with a dark band at the waterline.
  for (let x = x0; x < x1; x += 20) {
    const xb = Math.min(x1, x + 20);
    face(G, [x, -1.4, zN], [xb, -1.4, zN], [xb, CURB, zN], [x, CURB, zN], stone, 0, 0, 1);
    face(G, [x, -1.4, zS], [xb, -1.4, zS], [xb, CURB, zS], [x, CURB, zS], stone, 0, 0, -1);
    face(G, [x, WATER_LEVEL - 0.25, zN + 0.01], [xb, WATER_LEVEL - 0.25, zN + 0.01], [xb, WATER_LEVEL + 0.12, zN + 0.01], [x, WATER_LEVEL + 0.12, zN + 0.01], algae, 0, 0, 1);
    face(G, [x, WATER_LEVEL - 0.25, zS - 0.01], [xb, WATER_LEVEL - 0.25, zS - 0.01], [xb, WATER_LEVEL + 0.12, zS - 0.01], [x, WATER_LEVEL + 0.12, zS - 0.01], algae, 0, 0, -1);
  }
  face(G, [x1, -1.4, zN], [x1, -1.4, zS], [x1, CURB, zS], [x1, CURB, zN], stone, -1, 0, 0);

  // Railings, coping and bollards along the quays between the bridges.
  const bridges = [...BRIDGES].sort((a, b) => a.x0 - b.x0);
  const spans = [];
  for (let i = 0; i < bridges.length; i++) spans.push([bridges[i].x1, i + 1 < bridges.length ? bridges[i + 1].x0 : x1]);
  for (const [xa, xb] of spans) {
    for (const [zq, side] of [
      [zN, -1],
      [zS, 1],
    ]) {
      city.markings.flat(xa, side < 0 ? zq - 0.6 : zq, xb, side < 0 ? zq : zq + 0.6, CURB + 0.004, coping);
      const zr = zq + side * 0.28;
      for (let x = xa + 0.3; x <= xb - 0.2; x += 2.4) D(x, zr).box(x, CURB + 0.5, zr, 0.09, 1.0, 0.09, iron);
      for (let x = xa; x < xb; x += 16) {
        const xe = Math.min(xb, x + 16);
        D(x, zr).box((x + xe) / 2, CURB + 0.98, zr, xe - x, 0.07, 0.09, iron);
        D(x, zr).box((x + xe) / 2, CURB + 0.52, zr, xe - x, 0.05, 0.06, iron);
      }
      city.physics.addStatic(makeOBB((xa + xb) / 2, zr, (xb - xa) / 2, 0.1, 0, CURB, CURB + 1.05, 'rail')).noRay = true;
    }
  }
  // Across the end of the canal.
  for (let z = zN + 0.4; z <= zS - 0.3; z += 2.4) D(x1 + 0.28, z).box(x1 + 0.28, CURB + 0.5, z, 0.09, 1.0, 0.09, iron);
  D(x1, CANAL.z).box(x1 + 0.28, CURB + 0.98, CANAL.z, 0.09, 0.07, zS - zN, iron);
  city.physics.addStatic(makeOBB(x1 + 0.28, CANAL.z, 0.1, CANAL.half, 0, CURB, CURB + 1.05, 'rail')).noRay = true;

  // Bridges.
  const neons = ['#25f4ee', '#ff3c8e', '#b44dff', '#ffd23f', '#3dff8a'];
  bridges.forEach((b, i) => buildBridge(city, b, neons[i % neons.length]));

  // Stone jetties and harbour lights at the canal mouth.
  JETTIES.forEach((j, i) => {
    const Dj = D((j.x0 + j.x1) / 2, (j.z0 + j.z1) / 2);
    Dj.boxMinMax(j.x0, -1.8, j.z0, j.x1, JETTY_TOP, j.z1, stone, { topColor: coping });
    for (let x = j.x1 - 6; x > j.x0 + 4; x -= 9) Dj.cylinder(x, JETTY_TOP, (j.z0 + j.z1) / 2 + (i ? 0.8 : -0.8), 0.18, 0.22, 0.5, 6, iron);
    const bx = j.x0 + 1.4;
    const bz = (j.z0 + j.z1) / 2;
    const light = i === 0 ? '#ff3b3b' : '#3dff8a';
    D(bx, bz).cylinder(bx, JETTY_TOP, bz, 0.55, 0.65, 1.2, 8, col('#f2f2f2'));
    D(bx, bz).cylinder(bx, JETTY_TOP + 1.2, bz, 0.45, 0.55, 1.2, 8, col(light === '#ff3b3b' ? '#d93a3a' : '#2f9e5c'));
    D(bx, bz).cylinder(bx, JETTY_TOP + 2.4, bz, 0.35, 0.45, 0.5, 8, col('#f2f2f2'));
    city.chunk(bx, bz).neon.box(bx, JETTY_TOP + 3.15, bz, 0.5, 0.5, 0.5, col(light));
    city.physics.addStatic(makeCircle(bx, bz, 0.65, 0, JETTY_TOP + 3.4, 'building'));
  });

  buildBoats(city, zN, zS);
}

/** Arched bridge carrying one north-south road (and its footpaths) over the canal. */
function buildBridge(city, b, neonColor) {
  const zN = CANAL.z - CANAL.half;
  const zS = CANAL.z + CANAL.half;
  const n = 12;
  const zs = [];
  for (let i = 0; i <= n; i++) zs.push(zN + ((zS - zN) * i) / n);
  const ys = zs.map((z) => bridgeArch(z));
  const G = city.ground;
  const P = city.paver;
  const M = city.markings;
  const C = city.chunk(b.road.x, CANAL.z);
  const D = C.details;
  const asphalt = col(LOOK.asphalt);
  const pave = col('#e4ddd2');
  const kerb = col('#9d988e');
  const stoneC = col('#e9e2d6');
  const white = col('#f2f2ee');
  const yellow = col('#f5c33b');
  const main = b.road.type === 'main';
  const top = (y) => y + CURB + 1.0; // balustrade top
  for (let i = 0; i < n; i++) {
    const za = zs[i];
    const zb = zs[i + 1];
    const ya = ys[i];
    const yb = ys[i + 1];
    // Road deck and the two raised footpaths.
    face(G, [b.roadX0, ya, za], [b.roadX1, ya, za], [b.roadX1, yb, zb], [b.roadX0, yb, zb], asphalt, 0, 1, 0);
    for (const [xa, xb] of [
      [b.x0, b.roadX0],
      [b.roadX1, b.x1],
    ]) {
      face(P, [xa, ya + CURB, za], [xb, ya + CURB, za], [xb, yb + CURB, zb], [xa, yb + CURB, zb], pave, 0, 1, 0);
    }
    // Kerbs between road and footpaths.
    face(G, [b.roadX0, ya, za], [b.roadX0, yb, zb], [b.roadX0, yb + CURB, zb], [b.roadX0, ya + CURB, za], kerb, 1, 0, 0);
    face(G, [b.roadX1, ya, za], [b.roadX1, yb, zb], [b.roadX1, yb + CURB, zb], [b.roadX1, ya + CURB, za], kerb, -1, 0, 0);
    // Outer faces (deck edge + balustrade), inner faces and tops of the balustrades.
    for (const [x, s] of [
      [b.x0, -1],
      [b.x1, 1],
    ]) {
      face(D, [x, ya - 0.8, za], [x, yb - 0.8, zb], [x, top(yb), zb], [x, top(ya), za], stoneC, s, 0, 0);
      const xi = x - s * 0.36;
      face(D, [xi, ya + CURB, za], [xi, yb + CURB, zb], [xi, top(yb), zb], [xi, top(ya), za], stoneC, -s, 0, 0);
      face(D, [x, top(ya), za], [x, top(yb), zb], [xi, top(yb), zb], [xi, top(ya), za], col('#f6f1e8'), 0, 1, 0);
      // Neon strip just under the coping, outside.
      const xo = x + s * 0.02;
      face(C.neon, [xo, top(ya) - 0.22, za], [xo, top(yb) - 0.22, zb], [xo, top(yb) - 0.1, zb], [xo, top(ya) - 0.1, za], col(neonColor), s, 0, 0);
      // A darker arch line along the fascia reads as the arch ring.
      face(D, [x + s * 0.01, ya - 0.75, za], [x + s * 0.01, yb - 0.75, zb], [x + s * 0.01, yb - 0.45, zb], [x + s * 0.01, ya - 0.45, za], col('#cfc4b2'), s, 0, 0);
      // Balustrade: a dark recessed band with stone balusters in front of it.
      face(D, [x + s * 0.01, ya + CURB + 0.2, za], [x + s * 0.01, yb + CURB + 0.2, zb], [x + s * 0.01, top(yb) - 0.26, zb], [x + s * 0.01, top(ya) - 0.26, za], col('#5b6170'), s, 0, 0);
      for (let k = 0; k < 2; k++) {
        const zz = za + ((zb - za) * (k + 0.5)) / 2;
        const yy = bridgeArch(zz) + CURB;
        D.box(x + s * 0.05, yy + 0.47, zz, 0.08, 0.56, 0.2, col('#f3ede2'));
      }
    }
    // Lane markings following the arch.
    const stripe = (off, w, color) => face(M, [b.road.x + off - w / 2, ya + 0.012, za], [b.road.x + off + w / 2, ya + 0.012, za], [b.road.x + off + w / 2, yb + 0.012, zb], [b.road.x + off - w / 2, yb + 0.012, zb], color, 0, 1, 0);
    const hw = roadHalf(b.road);
    stripe(hw - 0.45, 0.13, white);
    stripe(-(hw - 0.45), 0.13, white);
    if (main) {
      stripe(0.18, 0.13, yellow);
      stripe(-0.18, 0.13, yellow);
    } else if (i % 2 === 0) stripe(0, 0.14, yellow);
  }
  // Piers in the water under each end, and corner pillars with neon caps.
  for (const z of [zN + 0.5, zS - 0.5]) D.boxMinMax(b.x0 + 0.2, -1.6, z - 0.5, b.x1 - 0.2, -0.1, z + 0.5, col('#8f887c'));
  for (const x of [b.x0 + 0.36, b.x1 - 0.36]) {
    for (const z of [zN - 0.4, zS + 0.4]) {
      D.box(x, CURB + 0.95, z, 0.72, 1.9, 0.72, stoneC, { topColor: col('#f6f1e8') });
      C.neon.box(x, CURB + 2.0, z, 0.42, 0.22, 0.42, col(neonColor));
      city.physics.addStatic(makeOBB(x, z, 0.36, 0.36, 0, CURB, CURB + 2.1, 'building'));
    }
    const parapet = city.physics.addStatic(makeOBB(x + (x < b.road.x ? -0.18 : 0.18), CANAL.z, 0.2, CANAL.half + 0.2, 0, -1.5, CURB + BRIDGE_RISE + 1.05, 'wall'));
    parapet.noRay = parapet.stops = true;
  }
  // Lamps on both footpaths at mid-span.
  city.props.add('lamp', b.x0 + 0.9, CANAL.z, Math.PI / 2, { force: true });
  city.props.add('lamp', b.x1 - 0.9, CANAL.z, -Math.PI / 2, { force: true });
}

/** A few boats moored along the quays, bobbing together as one mesh. */
function buildBoats(city, zN, zS) {
  const B = new MeshBuilder();
  const spots = [
    [-70, zN + 2.0, 0],
    [-8, zS - 2.0, 1],
    [61, zN + 2.0, 2],
    [124, zS - 2.0, 3],
    [181, zN + 2.0, 4],
  ];
  const hulls = ['#f4f4f0', '#2e6fd8', '#f4f4f0', '#e2504c', '#f2c14e'];
  const trims = ['#25f4ee', '#ffffff', '#ff3c8e', '#ffffff', '#3a3a3a'];
  for (const [x, z, k] of spots) {
    const y = WATER_LEVEL;
    const L = k % 2 ? 6.2 : 7.4;
    B.box(x, y + 0.15, z, L, 0.9, 2.3, col(hulls[k]));
    B.box(x, y + 0.62, z, L + 0.05, 0.14, 2.35, col(trims[k]));
    // Bow wedge.
    // Bow: a triangular prism with its point forward (+x) and its back edge on the hull.
    const bow = new THREE.CylinderGeometry(1.25, 1.25, 0.9, 3, 1).rotateY(Math.PI / 2);
    B.addGeometry(bow, new THREE.Matrix4().makeTranslation(x + L / 2 + 0.62, y + 0.15, z), col(hulls[k]));
    bow.dispose();
    B.box(x - L * 0.12, y + 1.05, z, L * 0.36, 0.9, 1.7, col('#f7f5ef'));
    B.box(x - L * 0.12 + L * 0.18 + 0.05, y + 1.15, z, 0.06, 0.5, 1.5, col('#5fb4d6'));
    B.box(x - L * 0.12, y + 1.55, z, L * 0.4, 0.08, 1.9, col(trims[k]));
    // Mooring line to a bollard on the quay.
    const qz = z < CANAL.z ? zN - 0.5 : zS + 0.5;
    city.chunk(x, qz).details.cylinder(x + L * 0.3, CURB, qz, 0.16, 0.2, 0.5, 6, col('#2d3138'));
  }
  const mesh = new THREE.Mesh(B.build(), city.mats.props);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  city.group.add(mesh);
  city.animated.push({
    object: mesh,
    update(dt, t) {
      mesh.position.y = Math.sin(t * 1.1) * 0.05;
    },
  });
}
