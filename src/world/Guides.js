import { QUARTERS, CROSSINGS } from './CityLayout.js';
import { theRoads } from './RoadNetwork.js';

// The green boards over the highways: which way to which part of town. Pure data, no Three.js.

const APART = 165; // metres between two boards
const REACH = [90, 520]; // how far away the place may be that a board points to

/** The best known neighbourhood one comes to by going from (x, z) along (dx, dz). */
function towards(x, z, dx, dz, taken) {
  let best = null;
  for (const q of QUARTERS) {
    if (q.rank > 2 || taken.has(q.id)) continue;
    const d = Math.hypot(q.x - x, q.z - z);
    if (d < REACH[0] || d > REACH[1]) continue;
    const c = ((q.x - x) * dx + (q.z - z) * dz) / d;
    if (c < 0.72) continue;
    const s = d * (1 + (1 - c) * 5) * (q.rank === 1 ? 0.75 : 1);
    if (!best || s < best.s) best = { s, q };
  }
  return best?.q ?? null;
}

let boards = null;
/** [{ id, x, z (middle of the street), dx, dz (the way the traffic goes), half, rows: [[arrow, name]] }] */
export function guideBoards() {
  if (boards) return boards;
  boards = [];
  const { nodes } = theRoads();
  const try_ = (n, a) => {
    if (a.road.type !== 'highway' || a.tight || a.piece.line.len - a.set < 70) return;
    const L = a.piece.line;
    const from = a.piece.from === n.id;
    const back = a.set + 34;
    let [x, z, dx, dz] = L.at(from ? back : L.len - back);
    if (from) (dx = -dx), (dz = -dz);
    if (boards.some((b) => Math.hypot(b.x - x, b.z - z) < APART)) return;
    const c = CROSSINGS[n.id];
    const taken = new Set();
    const rows = [];
    for (const k of n.arms) {
      if (k === a) continue;
      const turn = Math.atan2(-a.dx * k.dz + a.dz * k.dx, -a.dx * k.dx - a.dz * k.dz);
      const q = towards(c.x, c.z, k.dx, k.dz, taken);
      if (!q) continue;
      taken.add(q.id);
      rows.push([Math.abs(turn) < 0.75 ? 'up' : turn > 0 ? 'right' : 'left', q.name]);
    }
    if (rows.length < 2) return;
    const order = { up: 0, left: 1, right: 2 };
    rows.sort((p, q) => order[p[0]] - order[q[0]]);
    boards.push({ id: `${n.id}_${a.key}`, x, z, dx, dz, half: a.half, rows: rows.slice(0, 3) });
  };
  // Where two big roads meet first, then the others.
  for (const big of [true, false]) {
    for (const n of nodes) {
      if (!n.signal || (big && n.arms.filter((a) => a.road.type !== 'minor').length < 3)) continue;
      for (const a of n.arms) try_(n, a);
    }
  }
  return boards;
}
