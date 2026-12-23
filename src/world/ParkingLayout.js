// The multi-storey car park in the central parking block: where its two decks and ramps are and how
// high the ground is there. Pure data, no Three.js. The upper deck stands back from the lower one
// (it is a terrace), so that every place has just one drivable height.
//
//        z -84.5  +-------------------------+=============  ramp 1, up from Hafez street (east)
//                 |  deck 1 (lane)          |
//          -75    +------+  stalls   -------+
//                 | ramp |------------------+ -70
//                 |  2   |  stalls  deck 2  |
//          -63    +------+                  |
//                 |  deck 2 (lane)          |
//          -55    +-------------------------+
//                 42    48.5               65              79

export const DECK = {
  x0: 42,
  x1: 65,
  z0: -84.5,
  z1: -55,
  storey: 2.8,
  base: 0.15, // the pavement round it
  ramp1: { x0: 65, x1: 79, z0: -84.5, z1: -78 }, // up towards the west
  ramp2: { x0: 42, x1: 48.5, z0: -75, z1: -63 }, // up towards the south
  split: -70, // between the stalls of the two decks
};

/** Height of the car park's floor at (x, z), or null beside it. */
export function deckAt(x, z) {
  if (x < DECK.x0 || x > DECK.ramp1.x1 || z < DECK.z0 || z > DECK.z1) return null;
  const { ramp1: a, ramp2: b, storey: H, base } = DECK;
  if (x > DECK.x1) return z <= a.z1 ? base + (H * (a.x1 - x)) / (a.x1 - a.x0) : null;
  if (z >= b.z1) return base + 2 * H;
  if (x < b.x1) return z <= b.z0 ? base + H : base + H + (H * (z - b.z0)) / (b.z1 - b.z0);
  return base + (z < DECK.split ? 1 : 2) * H;
}

const row = (n, z, h) => Array.from({ length: n }, (_, i) => ({ x: 51 + i * 3, z, heading: h }));
/** Stalls: noses towards the lane. */
export const DECK_STALLS = { lower: row(5, -72.8, Math.PI), upper: row(5, -67.2, 0) };
