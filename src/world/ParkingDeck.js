import { makeOBB } from '../physics/Collision.js';
import { DECK, DECK_STALLS, deckAt } from './ParkingLayout.js';
import { col } from './MeshBuilder.js';

const PARAPET = 0.95;
const T = 0.24; // thickness of the walls

/** Walls, floors and ramps of the multi-storey car park (heights: ParkingLayout.js). */
export function buildParkingDeck(city, C) {
  const D = C.details;
  const M = city.markings;
  const { x0, x1, z0, z1, ramp1: a, ramp2: b, storey: H, base, split } = DECK;
  const concrete = col('#b4b0a6');
  const wall = col('#dcd6c8');
  const dark = col('#23262b');
  const stripe = col('#1f8f8a');
  const white = col('#f0f0ea');
  const y1 = base + H;
  const y2 = base + 2 * H;

  // Floors.
  D.flat(x0, z0, x1, b.z0, y1, concrete);
  D.flat(b.x1, b.z0, x1, split, y1, concrete);
  D.flat(x0, b.z1, x1, z1, y2, concrete);
  D.flat(b.x1, split, x1, b.z1, y2, concrete);
  // Ramps, with grooves across them.
  D.quad([a.x0, y1, a.z1], [a.x1, base, a.z1], [a.x1, base, a.z0], [a.x0, y1, a.z0], col('#a29e95'));
  D.quad([b.x0, y2, b.z1], [b.x1, y2, b.z1], [b.x1, y1, b.z0], [b.x0, y1, b.z0], col('#a29e95'));
  for (let k = 1; k < 9; k++) {
    const x = a.x0 + ((a.x1 - a.x0) * k) / 9;
    const y = deckAt(x + 0.001, a.z0 + 1) + 0.012;
    M.flat(x - 0.06, a.z0 + 0.5, x + 0.06, a.z1 - 0.5, y, col('#7d7a72'));
    const z = b.z0 + ((b.z1 - b.z0) * k) / 9;
    M.flat(b.x0 + 0.5, z - 0.06, b.x1 - 0.5, z + 0.06, deckAt(b.x0 + 1, z) + 0.012, col('#7d7a72'));
  }

  // Walls: from the pavement up to a parapet above the floor beside them, in short pieces along the
  // ramps. `inside` is a point just within, for the height of that floor.
  const pieces = (ax, az, bx, bz, inx, inz, sloped = false, face = null) => {
    const n = sloped ? 7 : 1;
    const X = (u) => ax + (bx - ax) * u;
    const Z = (u) => az + (bz - az) * u;
    const alongX = az === bz;
    const top = (u) => (deckAt(X(u) + inx, Z(u) + inz) ?? base) + PARAPET;
    for (let i = 0; i < n; i++) {
      const u0 = i / n;
      const u1 = (i + 1) / n;
      const e = 0.002;
      const h = Math.max(top(u0 + e), top(u1 - e));
      const cx = (X(u0) + X(u1)) / 2;
      const cz = (Z(u0) + Z(u1)) / 2;
      const len = Math.hypot(X(u1) - X(u0), Z(u1) - Z(u0));
      city.physics.addStatic(makeOBB(cx, cz, alongX ? len / 2 : T / 2, alongX ? T / 2 : len / 2, 0, base, h, 'building'));
      D.box(cx, (base + h) / 2, cz, alongX ? len : T, h - base, alongX ? T : len, wall);
      D.box(cx, h + 0.03, cz, alongX ? len : T + 0.1, 0.08, alongX ? T + 0.1 : len, stripe);
    }
    if (!face) return;
    // Openings of the storeys below, between columns.
    const [nx, nz] = face;
    const long = Math.hypot(bx - ax, bz - az);
    const cols = Math.max(1, Math.round(long / 3.8));
    const floors = Math.round((top(0.5) - PARAPET - base) / H);
    for (let f = 0; f < floors; f++) {
      for (let k = 0; k < cols; k++) {
        const u = (k + 0.5) / cols;
        const w = long / cols - 0.7;
        D.box(X(u) + nx * (T / 2), base + f * H + 1.65, Z(u) + nz * (T / 2), alongX ? w : 0.05, 1.35, alongX ? 0.05 : w, dark);
      }
    }
  };
  pieces(x0, z0, x1, z0, 0, 0.5, false, [0, -1]); // north
  pieces(a.x0, a.z0, a.x1, a.z0, 0, 0.5, true);
  pieces(a.x0, a.z1, a.x1, a.z1, 0, -0.5, true);
  pieces(x0, z0, x0, b.z0, 0.5, 0, false, [-1, 0]); // west
  pieces(x0, b.z0, x0, b.z1, 0.5, 0, true);
  pieces(x0, b.z1, x0, z1, 0.5, 0, false, [-1, 0]);
  pieces(x0, z1, x1, z1, 0, -0.5, false, [0, 1]); // south
  pieces(x1, a.z1, x1, split, -0.5, 0, false, [1, 0]); // east
  pieces(x1, split, x1, z1, -0.5, 0, false, [1, 0]);
  pieces(b.x1, b.z0, b.x1, b.z1, 0.5, 0); // beside the inner ramp
  pieces(b.x1, split, x1, split, 0, 0.5); // between the decks

  // Stalls.
  for (const list of [DECK_STALLS.lower, DECK_STALLS.upper]) {
    const y = deckAt(list[0].x, list[0].z) + 0.012;
    const [za, zb] = list === DECK_STALLS.lower ? [split - 5.2, split - 0.2] : [split + 0.2, split + 5.2];
    for (let i = 0; i <= list.length; i++) {
      const x = list[0].x - 1.5 + i * 3;
      M.flat(x - 0.06, za, x + 0.06, zb, y, white);
    }
  }
  // The way in: hazard paint, lights along the edges, the name over it.
  for (let i = 0; i < 6; i++) M.flat(a.x1 + 0.2, a.z0 + 0.4 + i, a.x1 + 0.7, a.z0 + 0.9 + i, base + 0.008, col('#f2b91d'));
  C.neon.box((x0 + x1) / 2, y1 + PARAPET + 0.1, z0 - 0.14, x1 - x0, 0.06, 0.05, col('#25f4ee'));
  C.neon.box((x0 + x1) / 2, y2 + PARAPET + 0.1, z1 + 0.14, x1 - x0, 0.06, 0.05, col('#25f4ee'));
  city.sign((x0 + x1) / 2, base + H * 0.96, z0 - T / 2 - 0.05, 0, -1, 'parking', 0.95, 12);
  city.sign((x0 + x1) / 2, base + H * 1.98, z1 + T / 2 + 0.05, 0, 1, 'parking', 0.95, 12);
  city.sign(x1 + T / 2 + 0.05, base + H * 1.95, (split + z1) / 2, 1, 0, 'parking', 0.8, 10);
  for (const x of [52, 62]) city.props.add('lamp', x, z1 - 0.6, Math.PI);
}
