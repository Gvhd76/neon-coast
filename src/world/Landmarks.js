import { Color } from 'three';
import { col } from './MeshBuilder.js';
import { TILE, atlasRect } from './Textures.js';
import { makeCircle, makeOBB } from '../physics/Collision.js';
import { CURB } from './CityLayout.js';
import { SITES } from './Sites.js';
import { archWall, beam, dome, glowing, lathe, minaret, plate } from './Shapes.js';
import { dressShop, vendor } from './StreetLife.js';
import { rectPoly } from './CityBuilder.js';
import { buildTerminal, buildRunway } from './Airport.js';
import { buildMilad, buildWheel, buildTelecabin } from './SkyMarks.js';

// The buildings everybody knows Tehran by. Each is drawn in the coordinates of its site (Sites.js):
// its middle at (0, 0), its front looking along +z. A builder gets { city, s (the site), C (the mesh
// builders), M (stone, floodlit at night), D (small painted things), N (what glows) }.

const Y = CURB;
const STONE = '#efe8da';
const BRICK = '#cf9f6c';
const TURQ = '#2b9fa6';
const BLUE = '#1c6f8c';
const WHITE = '#f4f1e8';
const GOLD = '#e0ad2f';
const WATER = '#2f9fb8';
const FLOOD = 0.45; // floodlight on these buildings, compared with the Azadi tower

export function buildLandmarks(city) {
  SITES.forEach((s, i) => {
    const make = BUILD[s.id.replace(/\d$/, '')];
    const { r } = s;
    city.job([s.x - r, s.z - r, s.x + r, s.z + r], () => city.framed(s, () => {
      const C = city.chunk(0, 0);
      const n = C.marble.vertexCount;
      make({ city, s, C, M: C.marble, D: C.details, N: C.neon });
      const glow = C.marble.extra?.glow.data;
      if (glow) for (let k = n; k < glow.length; k++) glow[k] *= FLOOD;
    }), 31013 + i * 53);
  });
}

// ---- Common parts ----------------------------------------------------------------------------------

/** The ground of a site, and a rectangle on it in another colour. */
const floor = (city, s, color) => city.ground.flat(s.x0, s.z0, s.x1, s.z1, Y, col(color), 6);
const paint = (city, x0, z0, x1, z1, color, y = 0.012) => city.markings.flat(x0, z0, x1, z1, Y + y, col(color));
const solid = (city, x0, z0, x1, z1, h, y0 = Y, tag = 'building') => city.collideRect(x0, z0, x1, z1, h, y0, tag);
const post = (city, x, z, r, h, tag = 'building') => city.physics.addStatic(makeCircle(x, z, r, Y, Y + h, tag));

/** A plain house of one facade tile, with its collider and a parapet. */
function hall(city, x0, z0, x1, z1, h, tile, { tint = '#ffffff', floorH = 3.4, bayW = 4, ground = null, groundH = 4.2, y0 = Y, roof = '#cfc8ba', rim = 0.8 } = {}) {
  const poly = rectPoly(x0, z0, x1, z1);
  const C = city.facade(poly, y0, y0 + h, { tint, upperTile: tile, floorH, bayW, roofTint: roof, ...(ground === null ? {} : { groundH, groundTile: ground }) });
  if (rim) city.parapet(C, poly, y0 + h, tint, rim);
  solid(city, x0, z0, x1, z1, h + rim, y0);
  return C;
}

/** Round pool with a kerb and a jet. */
function pool(city, D, x, z, r, jet = true) {
  D.cylinder(x, Y, z, r, r + 0.12, 0.5, 16, col('#ddd5c5'));
  D.cylinder(x, Y + 0.5, z, r - 0.35, r - 0.35, 0.02, 16, col(WATER));
  if (jet) {
    D.cylinder(x, Y + 0.5, z, 0.12, 0.2, 0.7, 6, col('#ddd5c5'));
    D.cylinder(x, Y + 1.1, z, 0.03, 0.09, 1.3, 5, col('#dff3f7'));
  }
  post(city, x, z, r, 0.52, 'fountain');
}

/** A gateway of tiles: a tall frame with a pointed niche or passage. */
function portal(C, x, z, nx, nz, { w, h, a, top, depth = 1.4, closed = 0, y = Y }) {
  archWall(C.buildings, x, z, nx, nz, { w, y0: y, y1: y + h, a, spring: y + top * 0.58, top: y + top, depth, tile: TILE.KASHI, color: '#ffffff', inner: '#dfe9ea', closed, panel: '#e9dcc0', panelTile: closed ? TILE.PLASTER : null, unit: 3 });
  // A white frame round it.
  const P = (u, v) => [x + nz * u + nx * v, z - nx * u + nz * v];
  const rot = Math.atan2(nx, nz);
  for (const u of [-w / 2 + 0.2, w / 2 - 0.2]) {
    const [px, pz] = P(u, 0.08);
    C.marble.box(px, y + h / 2, pz, 0.4, h, 0.22, col(WHITE), { rotY: rot });
  }
  const [tx, tz] = P(0, 0.08);
  C.marble.box(tx, y + h - 0.2, tz, w, 0.4, 0.3, col(WHITE), { rotY: rot });
}

/** Floodlights on the ground: they give the wet street its reflections and the night its colour. */
function floods(city, N, D, spots) {
  for (const [x, z] of spots) {
    D.box(x, Y + 0.16, z, 0.6, 0.32, 0.6, col('#33383f'));
    N.box(x, Y + 0.33, z, 0.42, 0.03, 0.42, col('#fff0cf'));
    city.lightSpots.push([x, Y + 0.6, z, 1.4, 1.2, 1.05, 0.8]);
  }
}

/** A wooden bed with a rug and cushions, as in the tea gardens. Its back to -z. */
function takht(city, D, x, z, y, rot = 0) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const box = (u, v, h, su, sh, sv, colr) => D.box(x + u * c + v * s, y + h, z - u * s + v * c, su, sh, sv, col(colr), { rotY: rot });
  box(0, 0, 0.2, 2.1, 0.4, 1.7, '#6b4526');
  box(0, 0, 0.42, 2.0, 0.05, 1.6, '#9c1f2b');
  box(0, 0.1, 0.455, 1.3, 0.02, 0.9, '#1f3d63');
  box(0, -0.8, 0.7, 2.1, 0.6, 0.08, '#8a5a32');
  for (const u of [-1, 1]) box(u * 1.02, 0, 0.6, 0.07, 0.4, 1.7, '#8a5a32');
  for (const u of [-0.55, 0.55]) box(u, -0.62, 0.62, 0.7, 0.34, 0.22, '#7a1631');
  box(0, 0.1, 0.52, 0.34, 0.09, 0.34, '#d6a640');
  city.physics.addStatic(makeOBB(x, z, 1.05, 0.85, rot, y, y + 0.46, 'prop'));
}

// ---- The bazaar ------------------------------------------------------------------------------------------

/** Two covered streets that cross under a dome, shops on both sides. One can walk and ride through. */
function bazaar({ city, s, C, M, D, N }) {
  const W = 3.6; // half the width of the streets
  const H = 5.6;
  const [X, Z] = [27.2, 22.2];
  floor(city, s, '#bfa98a');
  paint(city, -W, -Z, W, Z, '#cbb596');
  paint(city, -X, -W, X, W, '#cbb596');
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const q = [x < 0 ? -X : W, z < 0 ? -Z : W, x < 0 ? -W : X, z < 0 ? -W : Z];
    hall(city, ...q, H, TILE.BAZAAR, { tint: '#fff2da', floorH: H, bayW: 3.9, roof: '#d9b98a', rim: 0.6 });
    // Little domes over the shops, as one sees them from above.
    for (let u = q[0] + 3; u < q[2] - 2; u += 5.6) for (let v = q[1] + 3; v < q[3] - 2; v += 5.6) lathe(M, u, v, [[2.1, Y + H], [1.9, Y + H + 0.7], [1.2, Y + H + 1.25], [0, Y + H + 1.5]], 10, '#dcbc8c', { glow: 0.25 });
  }
  // The vaults, brick outside and in, with a round hole for the light every few metres.
  const vault = (axis, from, to) => {
    const n = 8;
    const R = W + 0.15;
    const P = (t, a) => {
      const [u, y] = [-Math.cos(a) * R, Y + H + Math.sin(a) * R * 0.92];
      return axis === 'z' ? [u, y, t] : [t, y, -u];
    };
    const bays = Math.round((to - from) / 4.6);
    for (let b = 0; b < bays; b++) {
      const [t0, t1] = [from + ((to - from) * b) / bays, from + ((to - from) * (b + 1)) / bays];
      for (let i = 0; i < n; i++) {
        const [a0, a1] = [(i / n) * Math.PI, ((i + 1) / n) * Math.PI];
        const c = col((i + b) % 2 ? '#ecc998' : '#f7dcb0');
        const q = [P(t1, a0), P(t0, a0), P(t0, a1), P(t1, a1)];
        glowing(M, 0.5, () => {
          M.quad(q[0], q[1], q[2], q[3], c);
          M.quad(q[3], q[2], q[1], q[0], c);
        });
      }
      const m = (t0 + t1) / 2;
      const [lx, lz] = axis === 'z' ? [0, m] : [m, 0];
      N.cylinder(lx, Y + H + R * 0.88, lz, 0.62, 0.62, 0.06, 8, col('#fff1cc'));
      // A rib between two bays.
      const [rx, rz] = axis === 'z' ? [0, t0] : [t0, 0];
      D.box(rx, Y + H - 0.12, rz, axis === 'z' ? W * 2 : 0.22, 0.24, axis === 'z' ? 0.22 : W * 2, col('#8a6238'), { bottom: true });
      // A lantern on it.
      D.box(rx, Y + H - 0.55, rz, 0.03, 0.7, 0.03, col('#4a3a22'));
      N.box(rx, Y + H - 1.05, rz, 0.3, 0.38, 0.3, col('#ffcf7a'));
      city.lightSpots.push([rx, Y + 3, rz, 0.9, 0.7, 0.5, 0.26]);
    }
    const mid = (from + to) / 2;
    const half = (to - from) / 2;
    const [cx, cz, hx, hz] = axis === 'z' ? [0, mid, R, half] : [mid, 0, half, R];
    solid(city, cx - hx, cz - hz, cx + hx, cz + hz, R, Y + H + 0.4);
  };
  vault('z', -Z, -W);
  vault('z', W, Z);
  vault('x', -X, -W);
  vault('x', W, X);
  // The crossing: four arches, a drum, a dome one can look up into.
  const k = W + 0.35;
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) archWall(M, nx * k, nz * k, nx, nz, { w: k * 2, y0: Y + H - 0.2, y1: Y + 10.4, a: W - 0.1, spring: Y + H, top: Y + 9.2, pointed: false, depth: 0.7, color: BRICK, glow: 0.6 });
  lathe(M, 0, 0, [[4.2, Y + 10.4], [5.6, Y + 10.4]], 16, '#dcbc8c', { glow: 0.3 });
  lathe(M, 0, 0, [[5.6, Y + 10.38], [4.2, Y + 10.38]], 16, '#c99a66', { glow: 0.5 });
  dome(M, 0, 0, Y + 10.4, 4.3, { drum: 1.4, H: 4.2, cap: (i, j) => (i % 4 === 0 || (j === 3 && i % 2) ? WHITE : TURQ), n: 24 });
  lathe(M, 0, 0, [[4.2, Y + 10.4], [4.2, Y + 11.8], [3.7, Y + 13.4], [2.2, Y + 14.9], [0, Y + 15.4]], 24, (i, j) => ((i + j) % 2 ? '#e6cfa2' : (i % 4 ? BLUE : TURQ)), { inside: true, glow: 0.9 });
  solid(city, -k, -k, k, k, 6, Y + 9.4);
  // Gates at the four ends.
  for (const [x, z, nx, nz, main] of [[0, Z + 0.6, 0, 1, 1], [0, -Z - 0.6, 0, -1, 1], [X + 0.6, 0, 1, 0, 0], [-X - 0.6, 0, -1, 0, 0]]) {
    const h = main ? 11.4 : 9.8;
    portal(C, x, z, nx, nz, { w: main ? 13 : 11, h, a: W, top: main ? 8.4 : 7.6, depth: 1.4 });
    city.sign(x + nx * 0.2, Y + h - 1.85, z + nz * 0.2, nx, nz, 'lm_bazaar', 1.2, main ? 8 : 7);
  }
  // The shops inside: rugs, gold, spices, copper ... each with its goods and its board.
  const trades = ['fa_farsh', 'fa_tala', 'fa_ajil', 'fa_pushak', 'fa_farsh', 'mive2', 'fa_bolur', 'fa_chai', 'fa_piraye', 'fa_gol'];
  let t = 0;
  const shop = (x, z, nx, nz) => {
    const id = trades[t++ % trades.length];
    dressShop(city, id, x, z, nx, nz, 4.4);
    city.sign(x + nx * 0.05, Y + 3.9, z + nz * 0.05, nx, nz, id, 0.62, 3.4);
  };
  for (const v of [7.2, 13.2, 18.4]) for (const a of [-1, 1]) for (const b of [-1, 1]) shop(a * W, b * v, -a, 0);
  for (const v of [8.4, 14.6, 21.4]) for (const a of [-1, 1]) for (const b of [-1, 1]) shop(b * v, a * W, 0, -a);
  vendor(city, 9.5, Z + 0.9, 0, 1);
  vendor(city, -10.5, Z + 0.9, 0, 1);
}

// ---- Shrines and mosques ------------------------------------------------------------------------------------

/** The shrine of Saleh in Tajrish: a turquoise dome between two minarets behind a small court. */
function saleh({ city, s, C, M, D, N }) {
  floor(city, s, '#d9d2c2');
  hall(city, -10, -12, 10, 0, 7.5, TILE.KASHI, { ground: TILE.ROMAN, groundH: 4.6, floorH: 2.9, bayW: 3.3, roof: '#cfc4ae' });
  portal(C, 0, 1.4, 0, 1, { w: 8.4, h: 10, a: 2.5, top: 7.4, depth: 1.4, closed: 1.2 });
  solid(city, -4.2, 0, 4.2, 1.4, 10);
  dome(M, 0, -6.2, Y + 7.5, 5, { drum: 3, cap: (i, j) => (i % 6 === 0 ? WHITE : j % 3 === 1 ? '#23868f' : TURQ), n: 30 });
  for (const x of [-8.6, 8.6]) {
    minaret(M, x, 0.9, Y, 23, 1.15, { band: [TURQ, WHITE], body: '#e6d5b0' });
    post(city, x, 0.9, 1.2, 23);
  }
  court(city, C, -16.4, 12.4, 16.4, 12.4, 6);
  for (const x of [-16.4, 16.4]) wallRun(city, C, x, -12.6, x, 12.4);
  pool(city, D, 0, 7.4, 2.1);
  for (const x of [-12.5, 12.5]) for (const z of [6.5, -7]) city.props.add('chenar', x, z, x, { scale: 0.9 });
  for (const x of [-6.5, 6.5]) city.props.add('bench', x, 9.8, Math.PI);
  city.sign(0, Y + 5.15, 12.75, 0, 1, 'lm_saleh', 0.95, 5.6);
  floods(city, N, D, [[-5, 4], [5, 4], [-11, 2], [11, 2]]);
}

/** A wall round a court, from (x0, z0) to (x1, z1). */
function wallRun(city, C, x0, z0, x1, z1, h = 2.6) {
  const l = Math.hypot(x1 - x0, z1 - z0);
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  C.details.box(mx, Y + h / 2, mz, alongX ? l : 0.4, h, alongX ? 0.4 : l, col(BRICK));
  C.details.box(mx, Y + h + 0.08, mz, alongX ? l : 0.6, 0.16, alongX ? 0.6 : l, col(TURQ));
  solid(city, mx - (alongX ? l / 2 : 0.2), mz - (alongX ? 0.2 : l / 2), mx + (alongX ? l / 2 : 0.2), mz + (alongX ? 0.2 : l / 2), h, Y, 'wall');
}

/** The front wall of a court along z with a gate `g` metres wide in the middle. */
function court(city, C, x0, z, x1, _z, g) {
  wallRun(city, C, x0, z, -g / 2 - 0.4, z);
  wallRun(city, C, g / 2 + 0.4, z, x1, z);
  portal(C, 0, z + 0.3, 0, 1, { w: g + 1.6, h: 6.4, a: g / 2 - 0.7, top: 4.7, depth: 0.8 });
  for (const k of [-1, 1]) solid(city, k * (g / 2 + 0.05) - 0.75, z - 0.5, k * (g / 2 + 0.05) + 0.75, z + 0.35, 6.4);
}

/** The shrine of Shah Abdol-Azim in Rey: a golden dome, a wide court with arcades. */
function rey({ city, s, C, M, D, N }) {
  floor(city, s, '#ddd6c6');
  const [X, Z] = [31, 23];
  hall(city, -17, -Z, 17, -8, 9.5, TILE.KASHI, { ground: TILE.ROMAN, groundH: 5.2, floorH: 4.3, bayW: 3.6, roof: '#cfc4ae' });
  portal(C, 0, -6.4, 0, 1, { w: 10.5, h: 13, a: 3.2, top: 9.6, depth: 1.6, closed: 1.4 });
  solid(city, -5.2, -8, 5.2, -6.4, 13);
  dome(M, 0, -15.4, Y + 9.5, 6.2, { drum: 3.4, band: ['#e8c252', BLUE], cap: (i, j) => ((i + j) % 2 ? GOLD : '#f0c550'), n: 32, glow: 1.1 });
  dome(M, -11.6, -16, Y + 9.5, 3.4, { drum: 2, n: 24, cap: (i) => (i % 6 ? TURQ : WHITE) });
  dome(M, 11.6, -16, Y + 9.5, 3.4, { drum: 2, n: 24, cap: (i) => (i % 6 ? TURQ : WHITE) });
  for (const x of [-7.4, 7.4]) {
    minaret(M, x, -6.7, Y, 29, 1.35, { body: '#e8cd86', band: [GOLD, BLUE], cap: GOLD });
    post(city, x, -6.7, 1.4, 29);
  }
  // Arcades round the court: low rooms behind pointed arches.
  for (const x of [-1, 1]) {
    const [a, b] = x < 0 ? [-X, -X + 4.4] : [X - 4.4, X];
    hall(city, a, -Z, b, Z, 5.2, TILE.SIDE, { tint: '#ecd3a6', floorH: 5.2, bayW: 4, roof: '#cdb48a', rim: 0.5 });
    for (let z = -4; z <= 20; z += 4) archWall(C.buildings, x * (X - 4.3), z, -x, 0, { w: 4, y0: Y, y1: Y + 5.4, a: 1.45, spring: Y + 2.3, top: Y + 4.2, depth: 0.12, tile: TILE.KASHI, color: '#ffffff', closed: 0.08, panel: '#d9b888', panelTile: TILE.PLASTER, back: false });
  }
  for (const x of [-1, 1]) {
    const [a, b] = x < 0 ? [-X + 4.4, -7] : [7, X - 4.4];
    hall(city, a, Z - 4.2, b, Z, 5.2, TILE.SIDE, { tint: '#ecd3a6', floorH: 5.2, bayW: 4, roof: '#cdb48a', rim: 0.5 });
    for (let u = 9.2; u <= 24.5; u += 3.9) archWall(C.buildings, x * u, Z - 4.3, 0, -1, { w: 3.9, y0: Y, y1: Y + 5.4, a: 1.4, spring: Y + 2.3, top: Y + 4.2, depth: 0.12, tile: TILE.KASHI, color: '#ffffff', closed: 0.08, panel: '#d9b888', panelTile: TILE.PLASTER, back: false });
  }
  portal(C, 0, Z + 0.6, 0, 1, { w: 14, h: 11, a: 3.4, top: 8.4, depth: 2.6 });
  for (const x of [-1, 1]) {
    solid(city, x * 5.2 - 1.8, Z - 2, x * 5.2 + 1.8, Z + 0.6, 11);
    minaret(M, x * 6.4, Z - 0.8, Y + 10.6, 9, 0.8);
  }
  city.sign(0, Y + 8.95, Z + 0.75, 0, 1, 'lm_rey', 1.25, 10);
  pool(city, D, 0, 6, 4.2);
  paint(city, -3.2, -6, 3.2, Z, '#c9bda4');
  for (const x of [-13, 13]) for (const z of [0, 11]) city.props.add('cypress', x, z, x, { scale: 1 });
  for (const x of [-8, 8]) for (const z of [3, 9]) city.props.add('bench', x, z, x > 0 ? -Math.PI / 2 : Math.PI / 2);
  floods(city, N, D, [[-6, -2], [6, -2], [-13, -5], [13, -5], [-9.5, Z + 0.4], [9.5, Z + 0.4]]);
}

/** A mosque of the neighbourhood. */
function mosque({ city, s, C, M, D, N }) {
  const [X, Z] = [s.w / 2 - 0.6, s.d / 2 - 0.6];
  floor(city, s, '#d3cab8');
  hall(city, -X, -Z, X, Z - 6.5, 6.4, TILE.OLDBRICK, { tint: '#f6e6c8', ground: TILE.ROMAN, groundH: 3.4, floorH: 3, bayW: 3.4, roof: '#cdb48a' });
  portal(C, 0, Z - 5.5, 0, 1, { w: 7, h: 8.4, a: 2, top: 6, depth: 1, closed: 0.8 });
  solid(city, -3.5, Z - 6.5, 3.5, Z - 5.5, 8.4);
  const green = s.x > -300;
  dome(M, 0, (-Z + Z - 6.5) / 2, Y + 6.4, Math.min(4.3, Z * 0.44), { drum: 2, cap: (i, j) => (i % 5 === 0 ? WHITE : j % 2 ? (green ? '#2f8a62' : '#23868f') : green ? '#37a072' : TURQ), n: 25 });
  const side = s.x + s.z > 0 ? 1 : -1;
  minaret(M, side * (X - 1.3), Z - 5.2, Y, 19, 0.95, { cap: green ? '#37a072' : TURQ, band: [green ? '#37a072' : TURQ, WHITE] });
  post(city, side * (X - 1.3), Z - 5.2, 1, 19);
  court(city, C, -X, Z - 0.1, X, Z, 5);
  pool(city, D, -side * (X - 3), Z - 3, 1.3, false);
  city.props.add('tree', side * (X - 4.5), Z - 2.6, 1, { scale: 0.8 });
  floods(city, N, D, [[-4.6, Z - 3.4], [4.6, Z - 3.4]]);
}

/**
 * The iron merchants' yard in Shadabad (Shapour's, in the story): a long store at the back, containers,
 * stacked beams and coils to take cover behind, a wall with a wide gate towards the street.
 */
function depot({ city, s, C, D, N }) {
  floor(city, s, '#8f8d86');
  const { x0, x1, z0, z1 } = s;
  hall(city, x0 + 4, z0 + 0.5, x1 - 4, z0 + 12, 7.6, TILE.SIDE, { tint: '#b9c2c4', floorH: 7.6, bayW: 6, roof: '#7f8c90', rim: 0.7 });
  // Rolling doors, one of them half open.
  for (const [x, up] of [[-15, 0], [0, 2.2], [15, 0]]) {
    D.box(x, Y + 2.5, z0 + 12.04, 7, 5, 0.1, col('#23272a'));
    for (let y = up; y < 5; y += 0.5) D.box(x, Y + y + 0.25, z0 + 12.12, 6.8, 0.44, 0.08, col(x < 0 ? '#5b7f8c' : x > 0 ? '#8c6a4a' : '#6f7a7e'));
  }
  city.sign(0, Y + 5.6, z0 + 12.2, 0, 1, 'lm_depot', 1.4, 12);
  // The wall and its gate.
  const wall = (ax, az, bx, bz) => {
    D.box((ax + bx) / 2, Y + 1.2, (az + bz) / 2, bx - ax, 2.4, bz - az, col('#b59a78'));
    D.box((ax + bx) / 2, Y + 2.46, (az + bz) / 2, bx - ax + 0.12, 0.14, bz - az + 0.12, col('#8d7657'));
    solid(city, ax, az, bx, bz, 2.4);
  };
  wall(x0, z1 - 0.4, -8, z1);
  wall(8, z1 - 0.4, x1, z1);
  wall(x0, z0, x0 + 0.4, z1 - 0.4);
  wall(x1 - 0.4, z0, x1, z1 - 0.4);
  for (const x of [-8, 8]) {
    D.box(x, Y + 1.7, z1 - 0.2, 0.9, 3.4, 0.9, col('#d8c7a4'));
    solid(city, x - 0.45, z1 - 0.65, x + 0.45, z1 + 0.25, 3.4);
  }
  // Containers: ribbed boxes.
  const box = (x, z, w, d, color, y = Y) => {
    D.box(x, y + 1.3, z, w, 2.6, d, col(color));
    const rib = new Color(color).multiplyScalar(0.7);
    const long = w > d;
    for (let u = -Math.max(w, d) / 2 + 0.4; u < Math.max(w, d) / 2; u += 0.8) {
      if (long) D.box(x + u, y + 1.3, z, 0.14, 2.4, d + 0.1, rib);
      else D.box(x, y + 1.3, z + u, w + 0.1, 2.4, 0.14, rib);
    }
    solid(city, x - w / 2, z - d / 2, x + w / 2, z + d / 2, 2.6, y);
  };
  box(-20, 5, 2.5, 8, '#a8452f');
  box(-22.8, 5.6, 2.5, 8, '#2f6f86');
  box(-21.4, 5.2, 2.5, 7, '#c79a3a', Y + 2.6);
  box(20, 9, 8, 2.5, '#3c7a57');
  box(21, 1, 2.5, 6, '#7a4a3a');
  // Beams on sleepers, coils of sheet steel: low cover in the middle.
  for (const [x, z, w] of [[-9, 6, 6.4], [9.5, 2.5, 6.4], [-3, -3.5, 5.2]]) {
    for (const k of [-1, 1]) D.box(x + (k * w) / 3, Y + 0.1, z, 0.2, 0.2, 1.3, col('#6d5238'));
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - (r % 2); i++) D.box(x, Y + 0.34 + r * 0.28, z - 0.45 + i * 0.3 + (r % 2) * 0.15, w, 0.24, 0.24, col(i % 2 ? '#8a4f35' : '#74594c'));
    solid(city, x - w / 2, z - 0.65, x + w / 2, z + 0.65, 1.05, Y, 'prop');
  }
  for (const [x, z] of [[4.4, 10], [5.8, 10.3], [-13.5, 12.5]]) {
    D.cylinder(x, Y, z, 0.62, 0.62, 1.05, 12, col('#98a0a4'));
    D.cylinder(x, Y + 1.05, z, 0.2, 0.2, 0.02, 8, col('#33383b'));
    post(city, x, z, 0.65, 1.05, 'prop');
  }
  floods(city, N, D, [[-14, z0 + 14], [14, z0 + 14], [-26, 14], [26, 14]]);
}

// ---- Public buildings -------------------------------------------------------------------------------------------

/** The railway station: white stone, a tall hall with columns and a clock, a train at the platform. */
function station({ city, s, C, M, D, N }) {
  floor(city, s, '#cfc9bc');
  hall(city, -24, -2.5, 24, 8.4, 9.4, TILE.COLUMNS, { floorH: 4.7, bayW: 3.8, roof: '#bdb6a6', tint: '#fffaf0' });
  hall(city, -9, -3, 9, 9.4, 14, TILE.COLUMNS, { floorH: 7, bayW: 3.6, roof: '#bdb6a6', tint: '#ffffff', rim: 1.4 });
  for (let i = 0; i < 6; i++) {
    const x = -7.5 + i * 3;
    lathe(M, x, 10.6, [[0.62, Y], [0.62, Y + 0.4], [0.5, Y + 0.6], [0.44, Y + 10], [0.62, Y + 10.5]], 10, WHITE, { glow: 1 });
    post(city, x, 10.6, 0.55, 10.5);
  }
  glowing(M, 0.9, () => {
    M.box(0, Y + 11, 10.2, 18.6, 1, 2.6, col(WHITE), { bottom: true });
    M.box(0, Y + 0.1, 10.4, 19, 0.2, 2.8, col('#ddd5c5'));
    M.box(0, Y + 13.4, 9.6, 5, 2.6, 0.5, col(WHITE));
  });
  // The clock.
  D.cylinder(0, Y + 13.4, 9.86, 1.05, 1.05, 0.12, 20, col('#2a2d31'), { rotX: Math.PI / 2 });
  N.cylinder(0, Y + 13.4, 9.94, 0.92, 0.92, 0.08, 20, col('#fff6dc'), { rotX: Math.PI / 2 });
  D.box(0.02, Y + 13.7, 10.06, 0.09, 0.62, 0.03, col('#20232a'));
  D.box(0.26, Y + 13.4, 10.06, 0.52, 0.09, 0.03, col('#20232a'));
  city.sign(0, Y + 10.52, 11.52, 0, 1, 'lm_station', 0.95, 9);
  city.sign(-16.5, Y + 9.5, 8.7, 0, 1, 'lm_station', 0.8, 8);
  // Behind it the platform and two tracks.
  D.box(0, Y + 0.3, -4.7, 48, 0.6, 3.2, col('#bdb8ac'));
  solid(city, -24, -6.3, 24, -3.1, 0.6, Y, 'static');
  for (let x = -21; x <= 21; x += 7) {
    D.box(x, Y + 2.4, -4.6, 0.22, 3.8, 0.22, col('#4a5a52'));
    post(city, x, -4.6, 0.15, 4);
    N.box(x + 3.5, Y + 4.1, -4.6, 1.4, 0.06, 0.2, col('#fff0cf'));
  }
  D.box(0, Y + 4.3, -4.9, 46, 0.18, 4.6, col('#5f7a6c'), { bottom: true });
  for (const z of [-8.2, -10.8]) {
    for (let x = -24; x < 24; x += 1.1) D.box(x + 0.4, Y + 0.04, z, 0.28, 0.08, 2.1, col('#6b5a48'));
    for (const k of [-0.72, 0.72]) D.box(0, Y + 0.13, z + k, 49, 0.13, 0.08, col('#8d8f92'));
  }
  // The train: an engine and three carriages, white with green.
  for (let i = 0; i < 4; i++) {
    const x = -17.2 + i * 11.2;
    const eng = i === 0;
    D.box(x, Y + 0.55, -8.2, 9.8, 0.5, 2.1, col('#2c2f33'));
    for (const k of [-3.4, -2.2, 2.2, 3.4]) for (const v of [-0.72, 0.72]) D.cylinder(x + k, Y + 0.42, -8.2 + v - 0.06, 0.38, 0.38, 0.12, 10, col('#1c1e21'), { rotX: Math.PI / 2 });
    D.box(x, Y + 2, -8.2, 10.4, 2.5, 2.5, col(eng ? '#c8452f' : '#f1efe8'));
    D.box(x, Y + 1.35, -8.2, 10.44, 0.5, 2.54, col(eng ? '#f1c43a' : '#2f8a62'));
    D.box(x, Y + 3.35, -8.2, 10.2, 0.22, 2.1, col('#b9bdb8'));
    if (eng) D.box(x - 4.6, Y + 2.6, -8.2, 1.3, 0.8, 2.54, col('#22303a'));
    else for (let k = -4; k <= 4; k += 1.6) D.box(x + k, Y + 2.45, -8.2, 1.05, 0.75, 2.54, col('#29404c'));
    solid(city, x - 5.2, -9.5, x + 5.2, -6.95, 3.4);
  }
  floods(city, N, D, [[-10.5, 11], [10.5, 11], [-20, 9.6], [20, 9.6]]);
}

/** The City Theatre: a round house inside a ring of slender columns. */
function theatre({ city, s, M, D, N }) {
  floor(city, s, '#c9bfae');
  lathe(M, 0, 0, [[15.6, Y], [15.6, Y + 0.3], [15, Y + 0.3], [15, Y + 0.6]], 40, '#d9cfbc', { flat: true, glow: 0.4 });
  M.cylinder(0, Y + 0.58, 0, 15, 15, 0.03, 40, col('#cfc4ae'));
  city.physics.addStatic(makeCircle(0, 0, 15.6, Y, Y + 0.3, 'static'));
  city.physics.addStatic(makeCircle(0, 0, 15, Y, Y + 0.6, 'static'));
  // The wall: brick set in a net of lozenges with turquoise eyes.
  const rows = 9;
  const wall = Array.from({ length: rows + 1 }, (_, j) => [10.4, Y + 0.6 + j * 1.05]);
  lathe(M, 0, 0, wall, 60, (i, j) => ((i + j) % 6 === 0 || (i - j + 60) % 6 === 0 ? '#e6c698' : (i % 6 === 3 && j % 6 === 3) || (i % 6 === 0 && j % 6 === 0) ? TURQ : '#b98a5c'), { glow: 0.7, flat: true });
  city.physics.addStatic(makeCircle(0, 0, 10.4, Y, Y + 14, 'building'));
  const n = 30;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.05;
    const [x, z] = [Math.cos(a) * 13.4, Math.sin(a) * 13.4];
    lathe(M, x, z, [[0.3, Y + 0.6], [0.2, Y + 2.5], [0.2, Y + 6.8], [0.62, Y + 9]], 7, WHITE, { glow: 1 });
    city.physics.addStatic(makeCircle(x, z, 0.28, Y, Y + 9, 'building'));
    // Each fans out into the roof like the head of a palm.
    const b = a + Math.PI / n;
    beam(M, [Math.cos(a) * 13.4, Y + 7.6, Math.sin(a) * 13.4], [Math.cos(b) * 14, Y + 9.2, Math.sin(b) * 14], 0.16, 0.2, WHITE, 5, 0.9);
    beam(M, [Math.cos(a) * 13.4, Y + 7.6, Math.sin(a) * 13.4], [Math.cos(b - (2 * Math.PI) / n) * 14, Y + 9.2, Math.sin(b - (2 * Math.PI) / n) * 14], 0.16, 0.2, WHITE, 5, 0.9);
  }
  lathe(M, 0, 0, [[10.4, Y + 9.1], [15.1, Y + 9.1]].reverse(), 40, '#e6dcc6', { glow: 1 });
  lathe(M, 0, 0, [[15.1, Y + 9.1], [15.4, Y + 9.9], [15.4, Y + 10.3], [9.2, Y + 11]], 60, (i, j) => (j === 0 && i % 2 ? TURQ : WHITE), { glow: 0.8, flat: true });
  lathe(M, 0, 0, [[9.2, Y + 11], [9.2, Y + 13.4], [8.6, Y + 13.8], [0, Y + 14.4]], 40, (i, j) => (j ? '#d8cdb8' : i % 2 ? '#c9a878' : '#b98a5c'), { glow: 0.6, flat: true });
  D.box(0, Y + 1.9, 10.5, 4.4, 2.7, 0.5, col('#3a2a1c'));
  N.box(0, Y + 1.8, 10.78, 3.8, 2.3, 0.05, col('#ffdf9e'));
  for (const x of [-1, 0, 1]) D.box(x, Y + 1.8, 10.82, 0.09, 2.3, 0.05, col('#3a2a1c'));
  city.sign(0, Y + 9.12, 15.36, 0, 1, 'lm_theatre', 1.05, 6);
  floods(city, N, D, [[-8, 13.5], [8, 13.5], [-13.5, 8], [13.5, 8]].map(([x, z]) => [x * 1.02, z * 1.02]));
}

/** The University of Tehran: its concrete gate like an open book, plane trees, a faculty behind. */
function university({ city, s, C, M, D, N }) {
  floor(city, s, '#8aa565');
  paint(city, -2.6, -9, 2.6, 19, '#c9bfae');
  const z = 15.4;
  const conc = '#e9e5da';
  const blade = (k, pts) => plate(M, 0, z, 0, 1, k > 0 ? pts : pts.map(([u, y]) => [-u, y]).reverse(), 0.9, conc, 1);
  for (const k of [-1, 1]) {
    // (Outer edge up, inner edge down: two pages that open towards the sky.)
    blade(k, [[1.9, Y], [3.1, Y], [3.3, Y + 4], [4.1, Y + 7], [6.2, Y + 9.6], [4.7, Y + 9.9], [2.8, Y + 7.6], [2, Y + 4]]);
    blade(k, [[7, Y], [8.1, Y], [8.3, Y + 2.8], [9.1, Y + 5], [11.4, Y + 6.8], [9.9, Y + 7.1], [7.9, Y + 5.4], [7.1, Y + 2.8]]);
    solid(city, Math.min(k * 1.9, k * 3.3), z - 0.5, Math.max(k * 1.9, k * 3.3), z + 0.5, 9);
    solid(city, Math.min(k * 7, k * 8.3), z - 0.5, Math.max(k * 7, k * 8.3), z + 0.5, 6);
    // Railings between and beside them.
    for (const [a, b] of [[3.3, 7], [8.3, 11.8]]) {
      const [x0, x1] = k > 0 ? [a, b] : [-b, -a];
      for (let x = x0 + 0.2; x < x1; x += 0.3) D.box(x, Y + 1.2, z, 0.05, 2.3, 0.05, col('#2f5a48'));
      D.box((x0 + x1) / 2, Y + 2.3, z, x1 - x0, 0.08, 0.09, col('#2f5a48'));
      solid(city, x0, z - 0.1, x1, z + 0.1, 2.4, Y, 'fence');
    }
  }
  glowing(M, 1, () => M.box(0, Y + 5.2, z, 5.2, 0.9, 0.7, col(conc), { bottom: true }));
  city.sign(0, Y + 4.82, z + 0.4, 0, 1, 'lm_university', 0.8, 4.6);
  hall(city, -11.4, -18.4, 11.4, -9.6, 12.6, TILE.RIB, { ground: TILE.COLUMNS, groundH: 4.2, floorH: 4.2, bayW: 3.6, tint: '#f6efe0' });
  D.box(0, Y + 3.9, -8.6, 8, 0.3, 2.2, col('#e9e5da'), { bottom: true });
  for (const x of [-3.4, 3.4]) {
    D.box(x, Y + 1.9, -7.9, 0.35, 3.8, 0.35, col('#e9e5da'));
    post(city, x, -7.9, 0.25, 3.8);
  }
  for (const x of [-5.6, 5.6]) for (const v of [-4, 3, 10]) city.props.add('chenar', x, v, x + v, { scale: 0.95 });
  for (const x of [-3.4, 3.4]) city.props.add('bench', x, 0, x > 0 ? -Math.PI / 2 : Math.PI / 2);
  floods(city, N, D, [[-2.5, 16.8], [2.5, 16.8], [-7.6, 16.8], [7.6, 16.8]]);
}

/** Baharestan: the house of parliament, a great wedge of stone and glass. */
function majles({ city, s, C, M, D, N }) {
  floor(city, s, '#8aa565');
  paint(city, -5, -11, 5, 12, '#d3cab8');
  const [X, Z, H] = [12.5, 9.5, 24];
  const base = Y + 1.2;
  glowing(M, 0.6, () => M.box(0, Y + 0.6, 0, X * 2 + 2, 1.2, Z * 2 + 2, col('#cbbfa9')));
  solid(city, -X - 1, -Z - 1, X + 1, Z + 1, 1.2);
  // Two slopes in steps of ribs and stone, the glass ends upright.
  const rows = 8;
  const w = (j) => Z * (1 - j / rows) + 0.35;
  for (const k of [-1, 1]) {
    for (let j = 0; j < rows; j++) {
      const [y0, y1] = [base + (H * j) / rows, base + (H * (j + 1)) / rows];
      const [z0, z1] = [k * w(j), k * w(j + 1)];
      const q = [[-X, y0, z0], [X, y0, z0], [X, y1, z1], [-X, y1, z1]];
      C.buildings.quad(...(k > 0 ? q : [q[1], q[0], q[3], q[2]]), col('#efe2cc'), [[0, j], [7, j], [7, j + 1], [0, j + 1]], { atlas: atlasRect(TILE.RIB), seed: 0.4 });
    }
    const e = [[k * X, base, k * w(0)], [k * X, base, -k * w(0)], [k * X, base + H, -k * w(rows)], [k * X, base + H, k * w(rows)]];
    C.buildings.quad(...e, col('#ffffff'), [[0, 0], [5, 0], [2.6, 7], [2.4, 7]], { atlas: atlasRect(TILE.CURTAIN), seed: 0.4 });
  }
  M.box(0, base + H + 0.05, 0, X * 2, 0.2, 0.8, col(WHITE));
  for (let j = 0; j < 6; j++) solid(city, -X, -w(j * 1.3), X, w(j * 1.3), H / 6, base + (H * j) / 6);
  // The gate before it, with water on both sides.
  portal(C, 0, Z + 1.7, 0, 1, { w: 7, h: 6.6, a: 1.9, top: 4.8, depth: 0.8, closed: 0.6 });
  city.sign(0, Y + 5.2, Z + 1.9, 0, 1, 'lm_majles', 0.9, 5);
  N.box(0, base + H + 0.5, 0, 0.3, 0.3, 0.3, col('#ff2a2a'));
  for (const x of [-9, 9]) city.props.add('cypress', x, 11.2, 0, { scale: 0.8 });
  floods(city, N, D, [[-6, 11.3], [6, 11.3], [-13.9, 0], [13.9, 0]]);
}

/** The gate of the National Garden: three brick arches, a pavilion of tiles over the middle one. */
function melli({ city, s, C, M, D, N }) {
  floor(city, s, '#bdb09a');
  const z = 3;
  const deep = 5.5;
  const brick = '#d3a06a';
  archWall(M, 0, z, 0, 1, { w: 11, y0: Y, y1: Y + 9.4, a: 3.1, spring: Y + 4.4, top: Y + 7.6, pointed: false, depth: deep, color: brick, inner: '#e6cba0', glow: 0.8 });
  for (const k of [-1, 1]) {
    archWall(M, k * 8.8, z - 0.3, 0, 1, { w: 6.6, y0: Y, y1: Y + 6.8, a: 1.6, spring: Y + 3.2, top: Y + 4.9, pointed: false, depth: deep - 0.6, color: brick, inner: '#e6cba0', glow: 0.7 });
    solid(city, k * 4.3 - 1.2, z - deep, k * 4.3 + 1.2, z, 9.4);
    solid(city, k * 6.35 - 0.85, z - deep + 0.3, k * 6.35 + 0.85, z - 0.3, 6.8);
    solid(city, k * 11.25 - 0.85, z - deep + 0.3, k * 11.25 + 0.85, z - 0.3, 6.8);
    // Panels of tiles beside and over the arches.
    for (const f of [0, 1]) {
      const zz = f ? z - deep - 0.02 : z + 0.02;
      const tile = (x0, x1, y0, y1) => {
        const q = [[x0, y0, zz], [x1, y0, zz], [x1, y1, zz], [x0, y1, zz]];
        C.buildings.quad(...(f ? [q[1], q[0], q[3], q[2]] : q), col('#ffffff'), [[0, 0], [(x1 - x0) / 2.4, 0], [(x1 - x0) / 2.4, (y1 - y0) / 2.4], [0, (y1 - y0) / 2.4]], { atlas: atlasRect(TILE.KASHI), seed: 0.2 });
      };
      tile(Math.min(k * 3.5, k * 5.1), Math.max(k * 3.5, k * 5.1), Y + 1.4, Y + 7.4);
    }
    lathe(M, k * 5.2, z + 0.1, [[0.42, Y], [0.36, Y + 0.6], [0.34, Y + 9], [0.5, Y + 9.4]], 8, WHITE, { glow: 1 });
    // The leaves of the iron gate, open.
    D.box(k * 2.95, Y + 2.2, z - 3.4, 0.08, 4.2, 2.8, col('#23302a'));
    for (let i = 0; i < 6; i++) D.box(k * 2.88, Y + 2.2, z - 2.2 - i * 0.48, 0.05, 3.9, 0.08, col('#c9a24a'));
    // The low wings.
    hall(city, k > 0 ? 12.4 : -16.6, z - deep + 0.4, k > 0 ? 16.6 : -12.4, z - 0.4, 5.2, TILE.OLDBRICK, { tint: '#f6e0bc', floorH: 5.2, bayW: 4 });
  }
  solid(city, -3.1, z - deep, 3.1, z, 1.8, Y + 7.6);
  glowing(M, 0.9, () => M.box(0, Y + 9.55, z - deep / 2, 11.6, 0.35, deep + 0.7, col(WHITE), { bottom: true }));
  hall(city, -4.6, z - deep + 0.5, 4.6, z - 0.5, 4, TILE.KASHI, { y0: Y + 9.7, floorH: 2, bayW: 2.3, rim: 0 });
  for (const x of [-3, 0, 3]) archWall(M, x, z - 0.4, 0, 1, { w: 2.5, y0: Y + 9.8, y1: Y + 13.4, a: 0.85, spring: Y + 11.6, top: Y + 12.7, depth: 0.2, closed: 0.12, color: WHITE, panel: '#31566a', back: false, glow: 1 });
  // Its roof: painted tin with four slopes.
  const [a, b, c, d, y] = [-5.3, z - deep, 5.3, z, Y + 13.7];
  const r = '#4f7a6c';
  M.quad([a, y, d], [c, y, d], [c - 2.6, y + 1.9, (b + d) / 2], [a + 2.6, y + 1.9, (b + d) / 2], col(r));
  M.quad([c, y, b], [a, y, b], [a + 2.6, y + 1.9, (b + d) / 2], [c - 2.6, y + 1.9, (b + d) / 2], col('#3f6a5c'));
  M.tri([c, y, d], [c, y, b], [c - 2.6, y + 1.9, (b + d) / 2], col('#47705f'));
  M.tri([a, y, b], [a, y, d], [a + 2.6, y + 1.9, (b + d) / 2], col('#47705f'));
  city.sign(0, Y + 7.95, z + 0.05, 0, 1, 'lm_melli', 1.0, 6);
  floods(city, N, D, [[-3.6, 5], [3.6, 5], [-9, 4.8], [9, 4.8]]);
}

/** The Azadi stadium: a bowl of terraces round a pitch. One gets in at both ends and up the steps. */
function stadium({ city, s, M, D, N }) {
  floor(city, s, '#a9a89c');
  const [A, B] = [41.4, 28.4]; // the outer wall
  const gap = 0.17;
  const parts = [[gap, Math.PI - gap], [Math.PI + gap, Math.PI * 2 - gap]];
  // An oval as a circle of radius 1, stretched; rows given in metres from the outer wall.
  const steps = 6;
  const run = 2.0;
  const rise = 1.75;
  const H = steps * rise + 1;
  const at = (inset, a) => [Math.cos(a) * (A - inset), Math.sin(a) * (B - inset)];
  /** A strip of the bowl between two angles; `face`: the side one sees it from ('out', 'in', 'up'). */
  const strip = (i0, y0, i1, y1, a0, a1, c, glow, face) => {
    const [p, q] = [at(i0, a0), at(i0, a1)];
    const [t, u] = [at(i1, a1), at(i1, a0)];
    const v = [[p[0], y0, p[1]], [q[0], y0, q[1]], [t[0], y1, t[1]], [u[0], y1, u[1]]];
    const [e, f] = [1, 3].map((k) => v[k].map((w, j) => w - v[0][j]));
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const side = face === 'up' ? n[1] : (n[0] * p[0] + n[2] * p[1]) * (face === 'out' ? 1 : -1);
    glowing(M, glow, () => M.quad(...(side > 0 ? v : v.reverse()), col(c)));
  };
  const seats = ['#2f6fb5', '#2f6fb5', '#f1efe8', '#c8322b', '#2f6fb5', '#2f6fb5'];
  for (const [from, to] of parts) {
    const n = 24;
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n];
      const m = (a0 + a1) / 2;
      // Outside: leaning ribs of concrete.
      strip(-0.0, Y, 1.4, Y + H, a0, a1, i % 2 ? '#dcd6c8' : '#bfb8a8', 0.8, 'out');
      strip(1.4, Y + H, 2.2, Y + H, a0, a1, WHITE, 0.6, 'up');
      const stair = i % 6 === 5; // (a stair instead of seats, made below)
      for (let k = 0; k < steps && !stair; k++) {
        const y = Y + (steps - k) * rise;
        const inset = 2.2 + k * run;
        const h = k ? rise : 1;
        // Two rows of seats on every step, and a grey way behind them.
        strip(inset, y + h, inset, y + h * 0.45, a0, a1, seats[Math.max(0, k - 1)], 0.6, 'in');
        strip(inset, y + h * 0.45, inset, y, a0, a1, '#c9c3b4', 0.6, 'in');
        strip(inset, y, inset + run * 0.45, y, a0, a1, '#d6d0c2', 0.7, 'up');
        strip(inset + run * 0.45, y, inset + run, y, a0, a1, seats[k], 0.7, 'up');
      }
      const last = 2.2 + steps * run;
      strip(last, Y + rise, last, Y, a0, a1, '#e8e2d4', 0.7, 'in');
      // What one bumps into: one low step after the other. (A stair every sixth part is finer.)
      const half = Math.hypot(...at(6, a0).map((v, j) => v - at(6, a1)[j])) / 2 + 0.25;
      const ang = -Math.atan2(at(6, a1)[1] - at(6, a0)[1], at(6, a1)[0] - at(6, a0)[0]);
      const fine = stair ? 5 : 1;
      for (let k = 0; k < steps * fine; k++) {
        const y = (steps - k / fine) * rise;
        const inset = 2.2 + (k * run) / fine;
        const [x, z] = at(inset + run / fine / 2, m);
        city.physics.addStatic(makeOBB(x, z, half, run / fine / 2 + 0.12, ang, Y, Y + y, 'static'));
        if (fine > 1) D.box(x, Y + y - 0.17, z, half * 2 + 0.3, 0.36, run / fine + 0.1, col(k % 2 ? '#e8e2d4' : '#d6d0c2'), { rotY: ang });
      }
      const [x, z] = at(1.1, m);
      city.physics.addStatic(makeOBB(x, z, half, 1.1, ang, Y, Y + H + 0.9, 'building'));
    }
    // The cut faces beside the entrances.
    for (const a of [from, to]) {
      for (let k = 0; k < steps; k++) {
        const inset = 2.2 + k * run;
        const y = Y + (steps - k) * rise;
        const [p, q] = [at(inset, a), at(inset + run, a)];
        const v = [[p[0], Y, p[1]], [q[0], Y, q[1]], [q[0], y, q[1]], [p[0], y, p[1]]];
        glowing(M, 0.7, () => {
          M.quad(...v, col('#cbc4b4'));
          M.quad(...v.slice().reverse(), col('#cbc4b4'));
        });
      }
    }
  }
  // The pitch.
  const [px, pz] = [22, 11.4];
  for (let i = 0; i < 11; i++) paint(city, -px + i * 4, -pz, -px + (i + 1) * 4, pz, i % 2 ? '#4f8f3c' : '#5da047', 0.006);
  const line = (x0, z0, x1, z1) => paint(city, x0, z0, x1, z1, '#f2f2ea', 0.016);
  const box = (x0, z0, x1, z1) => {
    line(x0, z0, x1, z0 + 0.12);
    line(x0, z1 - 0.12, x1, z1);
    line(x0, z0, x0 + 0.12, z1);
    line(x1 - 0.12, z0, x1, z1);
  };
  box(-px, -pz, px, pz);
  line(-0.06, -pz, 0.06, pz);
  city.markings.ring(0, 0, 3.2, 3.32, Y + 0.016, col('#f2f2ea'), 28);
  for (const k of [-1, 1]) {
    box(Math.min(k * px, k * (px - 6)), -6, Math.max(k * px, k * (px - 6)), 6);
    for (const z of [-1.9, 1.9]) {
      D.cylinder(k * px, Y, z, 0.06, 0.06, 1.9, 6, col('#ffffff'));
      post(city, k * px, z, 0.08, 1.9, 'prop');
    }
    D.box(k * px, Y + 1.9, 0, 0.12, 0.12, 3.9, col('#ffffff'));
    D.box(k * (px + 0.8), Y + 0.95, 0, 0.03, 1.8, 3.8, col('#c9d3d6'));
    // Boards over the entrances.
    glowing(M, 1, () => M.box(k * (A - 2), Y + H + 1.1, 0, 0.8, 2.4, 10, col('#2b3a48')));
    city.sign(k * (A - 1.5), Y + H + 0.35, 0, k, 0, 'lm_stadium', 1.5, 9);
    city.sign(k * (A - 2.5), Y + H + 0.35, 0, -k, 0, 'lm_stadium', 1.5, 9);
    for (const z of [-4.9, 4.9]) {
      D.box(k * (A - 2), Y + H / 2, z, 0.6, H, 0.6, col('#dcd6c8'));
      post(city, k * (A - 2), z, 0.4, H);
    }
    // Floodlights on four masts.
    for (const z of [-1, 1]) {
      const [x, zz] = [k * 34, z * 24.5];
      beam(D, [x, Y, zz], [x, Y + 25, zz], 0.45, 0.22, '#c5ccd1');
      const rot = Math.atan2(-x, -zz);
      D.box(x, Y + 25.6, zz, 5, 3, 0.35, col('#8a9298'), { rotY: rot });
      for (let i = 0; i < 8; i++) {
        const u = -1.8 + (i % 4) * 1.2;
        N.box(x + Math.cos(rot) * u + Math.sin(rot) * 0.22, Y + 25 + Math.floor(i / 4) * 1.2, zz - Math.sin(rot) * u + Math.cos(rot) * 0.22, 0.85, 0.85, 0.08, col('#fdfbe8'), { rotY: rot });
      }
      post(city, x, zz, 0.45, 25);
    }
  }
}

/** Ekbatan: long slabs of raw concrete that rise in steps towards the middle. */
function ekbatan({ city, s, C, D, N }) {
  const r = city.rng;
  const list = s.w > 80 ? [5, 8, 12, 12, 8, 5] : s.w > 60 ? [5, 9, 12, 9, 5] : [6, 10, 6];
  const w = (s.w - 0.4) / list.length;
  floor(city, s, '#7f9f62');
  list.forEach((n, i) => {
    const x0 = s.x0 + 0.2 + i * w;
    const x1 = x0 + w;
    const top = Y + 3.6 + n * 3;
    const poly = rectPoly(x0, s.z0 + 0.3, x1, s.z1 - 0.3);
    city.facade(poly, Y, top, { tint: '#efe9dc', groundH: 3.6, groundTile: TILE.COLUMNS, upperTile: TILE.SLAB, sideTile: TILE.SIDE, sideGround: TILE.SIDE, floorH: 3, bayW: 4.6, front: (k) => k === 0 || k === 2, roofTint: '#aaa598' });
    city.parapet(C, poly, top, '#e2dccf', 1.1);
    solid(city, x0, s.z0 + 0.3, x1, s.z1 - 0.3, top - Y);
    // The lift towers stand out between the sections.
    if (i) {
      const h = Math.max(n, list[i - 1]) * 3 + 6.2;
      D.box(x0, Y + h / 2, 0, 2.6, h, s.d - 0.2, col('#cfc8b8'));
      for (const z of [s.z0 - 0.02, s.z1 + 0.02]) for (let y = 4; y < h - 2; y += 3) N.box(x0, Y + y, z * 0.99, 0.5, 0.9, 0.04, col(r.chance(0.5) ? '#ffe2a8' : '#6d7a80'));
    }
    D.box((x0 + x1) / 2, top + 0.9, 0, 3, 1.8, 2.4, col('#c5ccd1'));
  });
}

// ---- Where one goes for a walk ---------------------------------------------------------------------------------------

/** Sarband in Darband: terraces with rugs beside a stream, a tea house, the statue of the climber. */
function darband({ city, s, C, M, D, N }) {
  floor(city, s, '#9b978a');
  // Three terraces, each a step higher.
  for (const [x0, z0, x1, z1, h] of [[-12, -1, 10, 4.6, 0.34], [-12, -5.6, 10, -1, 0.68], [-12, -10.4, 10, -5.6, 1.02]]) {
    D.box((x0 + x1) / 2, Y + h / 2, (z0 + z1) / 2, x1 - x0, h, z1 - z0, col('#8a5a32'), { topColor: col('#a8743f') });
    solid(city, x0, z0, x1, z1, h, Y, 'static');
    for (let x = x0 + 0.7; x < x1; x += 1.4) D.box(x, Y + h + 0.006, (z0 + z1) / 2, 0.04, 0.012, z1 - z0, col('#6b4526'));
  }
  for (const [x, z, h] of [[-9.5, 2.6, 0.34], [-5.5, 2.6, 0.34], [3, 2.6, 0.34], [7.6, 2.6, 0.34], [-2, -3.6, 0.68], [2.6, -3.6, 0.68], [7.2, -3.6, 0.68], [-1, -8.4, 1.02], [3.6, -8.4, 1.02], [8, -8.4, 1.02]]) takht(city, D, x, z, Y + h);
  // The tea house.
  const poly = rectPoly(-19.4, -10.4, -12.4, 1.6);
  city.facade(poly, Y, Y + 7, { tint: '#f7ecd6', groundH: 3.7, groundTile: TILE.PLASTER, upperTile: TILE.PLASTER, floorH: 3.3, bayW: 3.4 });
  solid(city, -19.4, -10.4, -12.4, 1.6, 7);
  const [rx0, rz0, rx1, rz1, y] = [-20, -11, -11.8, 2.2, Y + 7];
  const m = (rx0 + rx1) / 2;
  M.quad([rx1, y, rz1], [rx1, y, rz0], [m, y + 2.6, rz0], [m, y + 2.6, rz1], col('#9c4030'));
  M.quad([rx0, y, rz0], [rx0, y, rz1], [m, y + 2.6, rz1], [m, y + 2.6, rz0], col('#8a3628'));
  M.tri([rx0, y, rz1], [rx1, y, rz1], [m, y + 2.6, rz1], col('#e9dcc0'));
  M.tri([rx1, y, rz0], [rx0, y, rz0], [m, y + 2.6, rz0], col('#e9dcc0'));
  dressShop(city, 'fa_chai', -12.4, -4, 1, 0, 6);
  city.sign(-15.9, Y + 3.5, 1.66, 0, 1, 'fa_chai', 0.8, 5);
  dressShop(city, 'fa_kabab', -15.9, 1.6, 0, 1, 6.4);
  // The stream comes down over rocks.
  const r = city.rng;
  const rocks = ['#8b8880', '#777469', '#9c988c'];
  for (let k = 0; k < 6; k++) {
    const z = -9.6 + k * 3.4;
    const h = Math.max(0.05, 2.4 - k * 0.5);
    D.box(13.4, Y + h / 2, z, 2.6, h, 3.4, col('#6e7f86'), { topColor: col('#7fc4d4') });
    D.box(13.4, Y + h / 2, z + 1.72, 1.8, h, 0.08, col('#d8f0f5'));
    for (const x of [11.6, 15.2]) {
      const c = col(rocks[r.int(0, 2)]);
      const q = r.range(0.8, 1.5);
      D.cylinder(x, Y - 0.1, z + r.range(-0.6, 0.6), q * 0.5, q, h + r.range(0.5, 1.1), 6, c, { rotY: r.range(0, 3) });
      post(city, x, z, q * 0.8, h + 0.6, 'rock');
    }
    solid(city, 12.1, z - 1.7, 14.7, z + 1.7, h, Y, 'rock');
  }
  // The climber on a rock.
  const [cx, cz] = [17.8, 7.4];
  lathe(M, cx, cz, [[1.9, Y], [1.6, Y + 0.9], [1.1, Y + 1.7], [0.7, Y + 2.2], [0, Y + 2.3]], 7, (i, j) => rocks[(i + j) % 3], { flat: true, glow: 0.8 });
  post(city, cx, cz, 1.6, 2.2, 'rock');
  glowing(M, 1, () => {
    const br = '#6e5236';
    const p = (x, yy, z) => [cx + x, Y + 2.2 + yy, cz + z];
    beam(M, p(-0.2, 0, 0.1), p(-0.12, 0.95, 0), 0.13, 0.15, br);
    beam(M, p(0.42, 0.25, 0.35), p(0.3, 0.75, 0.42), 0.12, 0.14, br);
    beam(M, p(0.3, 0.75, 0.42), p(0.1, 0.98, 0), 0.14, 0.16, br);
    beam(M, p(0, 0.92, 0), p(0.06, 1.62, 0.1), 0.22, 0.27, br, 8);
    beam(M, p(0.06, 1.62, 0.1), p(0.08, 2.0, 0.14), 0.13, 0.16, br, 8);
    M.box(...p(-0.05, 1.3, -0.26), 0.44, 0.7, 0.3, col('#5a4229'));
    beam(M, p(0.3, 1.5, 0.12), p(0.72, 1.85, 0.4), 0.1, 0.08, br);
    beam(M, p(0.72, 0.2, 0.4), p(0.72, 2.5, 0.4), 0.035, 0.035, br);
    beam(M, p(-0.22, 1.5, 0.08), p(-0.42, 1.0, 0.25), 0.1, 0.08, br);
  });
  // Strings of lamps over the beds, plane trees.
  for (const z of [-7.6, -2.8, 3.6]) for (let x = -11; x <= 9.5; x += 1.6) N.box(x, Y + 4 - Math.sin(((x + 11) / 20.5) * Math.PI) * 0.5, z, 0.14, 0.18, 0.14, col(['#ffcf7a', '#ff9a5a', '#fff0cf'][Math.abs(Math.round(x * 2)) % 3]));
  for (const x of [-11.6, 9.8]) for (const z of [-7.6, -2.8, 3.6]) {
    D.cylinder(x, Y, z, 0.07, 0.09, 4.1, 6, col('#4a3a22'));
    post(city, x, z, 0.1, 4, 'pole');
  }
  for (const [x, z] of [[-4, 7.4], [6, 7.6], [17.4, -6.5], [17.6, 1]]) city.props.add('chenar', x, z, x, { scale: 1 });
  D.box(-1, Y + 3.2, 6.2, 6.4, 1.2, 0.2, col('#6b4526'));
  for (const x of [-3.9, 1.9]) {
    D.box(x, Y + 1.9, 6.2, 0.28, 3.8, 0.28, col('#6b4526'));
    post(city, x, 6.2, 0.2, 3.8, 'pole');
  }
  city.sign(-1, Y + 2.75, 6.32, 0, 1, 'lm_darband', 0.9, 5.6);
  for (const [x, z] of [[-6, -3], [4, 2], [3, -7]]) city.lightSpots.push([x, Y + 2.6, z, 1.8, 1.3, 0.9, 0.5]);
}

/** By the lake: a glass café under white sails, a deck with sunshades, a short jetty with swan boats. */
function lakeside({ city, s, C, M, D, N }) {
  floor(city, s, '#cbbd9e');
  hall(city, -16.4, -3.6, -4.6, 3.6, 4.2, TILE.CURTAIN, { floorH: 4.2, bayW: 4, rim: 0.3, tint: '#ffffff' });
  for (let i = 0; i < 3; i++) {
    const x = -14.4 + i * 3.9;
    const y = Y + 4.4;
    // A sail: two bent triangles.
    for (const k of [-1, 1]) glowing(M, 1, () => {
      M.tri([x - 2, y + 0.3, k * 4.6], [x + 2.2, y + 0.3, k * 4.6], [x, y + 4.2, 0], col(WHITE));
      M.tri([x + 2.2, y + 0.3, k * 4.6], [x - 2, y + 0.3, k * 4.6], [x, y + 4.2, 0], col('#dfe8ea'));
    });
  }
  D.box(6.4, Y + 0.09, 0, 20.4, 0.18, 8.4, col('#8a5a32'), { topColor: col('#b08050') });
  solid(city, -3.8, -4.2, 16.6, 4.2, 0.18, Y, 'static');
  for (const x of [0, 5, 10, 14.6]) {
    city.props.add('umbrella', x, x % 2 ? -1.6 : 1.4, 0, { color: ['#ff5d73', '#ffd23f', '#3fc1c9', '#ff9f1c'][Math.round(x / 5)] });
    for (const k of [-1, 1]) D.box(x + k * 0.95, Y + 0.45, x % 2 ? -1.6 : 1.4, 0.5, 0.5, 0.5, col('#e8e2d4'));
  }
  city.sign(-10.5, Y + 3.1, 3.7, 0, 1, 'lm_lakeside', 0.85, 7);
  city.sign(-10.5, Y + 3.1, -3.7, 0, -1, 'lm_lakeside', 0.85, 7);
  // The jetty: over the walk and the beach, out to where the water gets deep.
  const [z0, z1] = [25, 43];
  D.box(13, 0.36, (z0 + z1) / 2, 3, 0.14, z1 - z0, col('#a8743f'), { bottom: true });
  solid(city, 11.5, z0, 14.5, z1, 3.43, -3, 'static');
  for (let z = z0 + 0.6; z < z1; z += 3) for (const x of [11.6, 14.4]) D.cylinder(x, -2.6, z, 0.12, 0.12, 3.7, 6, col('#6b4526'));
  for (const [x, z, h] of [[9.6, 41, 0.3], [16.6, 40, -0.4], [9.4, 37, 0.1], [16.7, 36, 0.2]]) swan(D, x, z, h, x > 13 ? '#ffffff' : '#f7d9e4');
  floods(city, N, D, [[-3.6, 5.2], [16, 5.2]]);
}

/** A pedal boat like a swan, at the water line. */
function swan(D, x, z, rot, color) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  const box = (u, y, v, a, b, d, k) => D.box(at(u, v)[0], y, at(u, v)[1], a, b, d, col(k), { rotY: rot });
  box(0, -0.12, 0, 1.5, 0.55, 2.4, color);
  box(0, 0.2, -1.15, 1.1, 0.5, 0.35, color);
  for (const u of [-0.78, 0.78]) box(u, 0.28, -0.1, 0.14, 0.6, 1.7, color);
  box(0, 0.18, -0.2, 1.1, 0.12, 0.6, '#3f7fae');
  const [nx, nz] = at(0, 1.05);
  D.cylinder(nx, 0, nz, 0.13, 0.22, 1.5, 7, col(color));
  box(0, 1.55, 1.2, 0.3, 0.3, 0.5, color);
  box(0, 1.5, 1.55, 0.14, 0.12, 0.3, '#f0912a');
}

/** One of the hundred squares of Narmak: lawns, a pool, benches under the trees, swings. */
function narmak({ city, s, D }) {
  floor(city, s, '#6f9a4c');
  const p = '#d3cab8';
  paint(city, -18, -1.8, 18, 1.8, p);
  paint(city, -1.8, -18, 1.8, 18, p);
  city.markings.ring(0, 0, 0.1, 6.6, Y + 0.013, col('#dcd3c0'), 28);
  pool(city, D, 0, 0, 3.4);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    for (const [u, v, k] of [[7, 13, 'tree'], [13, 7, 'chenar'], [14.4, 14.4, 'cypress'], [8.6, 8.6, 'bush']]) city.props.add(k, x * u, z * v, u + v, { scale: 0.95 });
    city.props.add('bench', x * 4.2, z * 4.2, Math.atan2(-x, -z));
    city.props.add('lamp', x * 6.2, z * 2.6, Math.atan2(-x, 0));
  }
  // The playground: a slide and two swings.
  D.box(9.8, Y + 0.01, 12.4, 7, 0.02, 6, col('#c9803f'));
  D.box(8, Y + 0.9, 11, 1.2, 1.8, 1.2, col('#d8322b'));
  D.box(8, Y + 2.2, 11, 1.4, 0.1, 1.4, col('#f2c230'));
  const sl = [[7.6, Y + 1.8, 11.6], [8.4, Y + 1.8, 11.6], [8.4, Y + 0.15, 14.4], [7.6, Y + 0.15, 14.4]];
  D.quad(sl[3], sl[2], sl[1], sl[0], col('#3f8fd0'));
  solid(city, 7.4, 10.4, 8.6, 11.6, 1.8, Y, 'prop');
  for (const x of [10.4, 13]) for (const z of [11.4, 13]) beam(D, [x, Y, z], [x, Y + 2.4, 12.2], 0.05, 0.05, '#2f8a62', 5);
  D.box(11.7, Y + 2.4, 12.2, 2.7, 0.09, 0.09, col('#2f8a62'));
  for (const x of [11.2, 12.2]) {
    for (const k of [-0.2, 0.2]) D.box(x + k, Y + 1.5, 12.2, 0.02, 1.8, 0.02, col('#55595e'));
    D.box(x, Y + 0.6, 12.2, 0.5, 0.05, 0.26, col('#d8322b'));
  }
}

/** Haft-Hoz: the square of the seven pools. */
function hafthoz({ city, s, D, N }) {
  floor(city, s, '#cfc5b2');
  for (let i = 0; i < 6; i++) city.markings.ring(0, 0, 3 + i * 2.6, 3.4 + i * 2.6, Y + 0.013, col(i % 2 ? '#b98a5c' : '#8fb0b4'), 40);
  pool(city, D, 0, 0, 3);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const [x, z] = [Math.cos(a) * 9, Math.sin(a) * 9];
    pool(city, D, x, z, 1.9);
    N.cylinder(x, Y + 0.5, z, 1.92, 1.92, 0.05, 16, col('#25c4d4'), { open: true });
    const b = a + Math.PI / 6;
    city.props.add('bench', Math.cos(b) * 12.4, Math.sin(b) * 12.4, Math.atan2(-Math.cos(b), -Math.sin(b)));
    city.props.add(i % 2 ? 'cypress' : 'tree', Math.cos(b) * 15.4, Math.sin(b) * 15.4, b, { scale: 0.9 });
  }
  for (const [x, z] of [[-14.6, -14.6], [14.6, -14.6], [-14.6, 14.6], [14.6, 14.6]]) city.props.add('planter', x, z, 0);
}

/** The Tabiat bridge over the Modarres highway: steel branches carry a deck for people on foot. */
function tabiat({ city, M, D, N }) {
  const top = Y + 5.8; // of the deck
  const L = 18.6; // half its length
  const w = 2.2; // half its width
  const deck = '#a97a4c';
  const steel = '#dfe6e2';
  D.box(0, top - 0.2, 0, L * 2, 0.4, w * 2, col('#c9d0cb'), { bottom: true, topColor: col(deck) });
  for (let x = -L + 0.6; x < L; x += 1.2) D.box(x, top + 0.006, 0, 0.05, 0.012, w * 2, col('#7a5532'));
  solid(city, -L, -w, L, w, 0.5, top - 0.5, 'static');
  // Stairs down to the pavement on both sides.
  const n = 18;
  const run = 0.85;
  for (const k of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const y = top - ((i + 1) * (top - Y)) / (n + 1);
      const x = k * (L + run * (i + 0.5));
      D.box(x, y - 0.1, 0, run, 0.2, w * 2 - 0.5, col(deck), { bottom: true });
      solid(city, x - run / 2, -w + 0.2, x + run / 2, w - 0.2, y - Math.max(Y, y - 0.7), Math.max(Y, y - 0.7), 'static');
    }
    const end = k * (L + n * run);
    for (const z of [-w + 0.12, w - 0.12]) {
      beam(M, [k * L, top - 0.35, z], [end, Y + 0.1, z], 0.2, 0.2, steel, 6);
      beam(M, [k * L, top + 1.05, z], [end, Y + 1.35, z], 0.06, 0.06, '#5f7a6c', 5);
      for (let i = 1; i < n; i += 3) {
        const y = top - ((i + 1) * (top - Y)) / (n + 1);
        beam(D, [k * (L + run * (i + 0.5)), y, z], [k * (L + run * (i + 0.5)), y + 1.1, z], 0.035, 0.035, '#5f7a6c', 5);
      }
    }
    // A tree of steel under each end.
    for (const z of [-1, 1]) {
      const px = k > 0 ? 17 : 15.4; // (beside the way people walk)
      const foot = [k * px, Y, z * 0.9];
      const fork = [k * (px - 0.2), Y + 2.7, z * 1.1];
      beam(M, foot, fork, 0.42, 0.32, steel, 8, 0.9);
      for (const dx of [k > 0 ? -1.4 : -3, -0.6, 1.8, 4.2]) beam(M, fork, [k * (px - 0.2 - dx), top - 0.35, z * 1.9], 0.26, 0.15, steel, 6, 0.9);
      post(city, foot[0], foot[2], 0.45, 5.2);
    }
  }
  // The arched girders at both sides, which are the railing too.
  for (const z of [-w - 0.05, w + 0.05]) {
    const N2 = 14;
    const P = (i) => {
      const x = -L + (2 * L * i) / N2;
      return [x, top + 1.15 + Math.pow(Math.sin((i / N2) * Math.PI), 2) * 1.7, z];
    };
    for (let i = 0; i < N2; i++) {
      const [a, b] = [P(i), P(i + 1)];
      beam(M, a, b, 0.13, 0.13, steel, 6, 1);
      beam(M, [a[0], top - 0.2, z], b, 0.06, 0.06, steel, 5, 0.9);
      beam(M, [b[0], top - 0.2, z], a, 0.06, 0.06, steel, 5, 0.9);
    }
    for (const y of [0.45, 1.05]) D.box(0, top + y, z * 0.985, L * 2, 0.05, 0.05, col('#5f7a6c'));
    solid(city, -L, z - 0.1, L, z + 0.1, 1.2, top, 'fence');
    N.box(0, top - 0.44, z, L * 2, 0.06, 0.08, col('#8ff0c0'));
  }
  for (const x of [-9, 0, 9]) {
    D.box(x, top + 0.4, -w + 0.5, 2.2, 0.1, 0.5, col('#8a5a32'));
    for (const k of [-0.8, 0.8]) D.box(x + k, top + 0.18, -w + 0.5, 0.1, 0.36, 0.4, col('#4a5a52'));
    solid(city, x - 1.1, -w + 0.25, x + 1.1, -w + 0.75, 0.45, top, 'prop');
  }
  // Its name faces the traffic from both ways.
  for (const k of [-1, 1]) {
    D.box(0, top - 0.95, k * (w + 0.2), 8, 1.3, 0.12, col('#2f7a4a'));
    city.sign(0, top - 1.5, k * (w + 0.26), 0, k, 'lm_tabiat', 1.1, 7.4);
  }
}

const BUILD = {
  bazaar, saleh, station, theatre, university, rey, darband, majles, melli, stadium, ekbatan, lakeside, narmak, hafthoz, tabiat, mosque, depot,
  milad: buildMilad,
  wheel: buildWheel,
  telecabin: buildTelecabin,
  terminal: buildTerminal,
  runway: buildRunway,
};
