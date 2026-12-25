import { BLOCKS, plotPoint } from './CityLayout.js';

// Where the well-known buildings of Tehran stand. A site is a turned rectangle inside a block with
// coordinates of its own: x from -w/2 to w/2, z from -d/2 to d/2, its front (towards the street) at
// +z. Houses, trees and lamps keep out of it. Landmarks.js draws what is on it. Pure data.

/** paved: the ground of the site is drawn by its builder; over: may stick out over the street. */
const site = (id, block, x, z, w, d, h, opts = {}) => ({
  id, block, x, z, w, d, h, c: Math.cos(h), s: Math.sin(h), cx: 0, cz: 0, x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2, r: Math.hypot(w, d) / 2, paved: true, blocks: [block], ...opts,
});

export const SITES = [
  site('milad', 90, -528.6, -143.6, 28, 28, 0.0912),
  site('bazaar', 35, -274.9, 237.1, 56, 46, 0),
  site('saleh', 139, -366, -493.3, 34, 26, 1.1189),
  site('station', 24, -465.5, 308.5, 50, 24, -1.4821),
  site('theatre', 47, -374.8, 131.7, 32, 32, -3.1036),
  site('university', 59, -431.8, 68.7, 24, 38, 0.0311),
  site('rey', 155, -281.6, 679.1, 64, 48, -2.7611),
  site('telecabin', 139, -432, -449.8, 24, 16, 0.6264),
  site('darband', 140, -268.9, -503.8, 40, 22, 0.3488),
  site('majles', 49, -181.5, 153.1, 30, 24, -0.0043),
  site('melli', 48, -256.5, 120.4, 34, 14, -3.0995),
  site('stadium', 85, -979, -151.3, 84, 58, -0.2145),
  site('ekbatan1', 54, -749.2, -23, 84, 13, -2.963),
  site('ekbatan2', 54, -773.2, 37, 76, 13, 0.5942),
  site('ekbatan3', 54, -824.2, 85, 40, 13, 0.0066),
  site('terminal', 32, -889.4, 130.8, 84, 18, -3.1358),
  // The runway with its apron: along the southern side of the airport.
  site('runway', 32, -907, 200.6, 352, 56, -0.1962, { paved: false }),
  site('wheel', 88, -1191.2, -182.8, 34, 12, -1.0479),
  site('lakeside', 88, -1207.7, -128.8, 34, 9, -2.9727),
  site('narmak', 82, 98.4, -131.5, 36, 36, -1.6584),
  site('hafthoz', 62, -80.2, 4.4, 34, 34, 2.7925),
  // The footbridge over the Modarres highway: x runs along it.
  site('tabiat', 68, -301.5, -66.7, 74, 5.4, 0.2424, { paved: false, over: true, blocks: [68, 75] }),
  site('mosque1', 39, -482.6, 206.4, 23, 19, -1.5675),
  site('mosque2', 28, -99.3, 294.2, 24, 20, 3.0809),
  site('mosque3', 84, 18.1, -111.9, 24, 20, -0.1835),
  site('mosque4', 14, -584, 389.4, 26, 22, 3.0349),
  site('depot', 21, -1005.6, 296.4, 58, 42, 1.358),
  site('mosque5', 122, -1497.1, 34.7, 22, 18, -0.3805),
];

export const siteOf = (id) => SITES.find((s) => s.id === id);
/** A point of a site on the map. */
export const sitePoint = (s, x, z) => plotPoint(s, x, z);

/** The site at (x, z), grown by `pad` metres, or null. */
export function siteAt(x, z, pad = 0) {
  for (const s of SITES) {
    const dx = x - s.x;
    const dz = z - s.z;
    if (Math.abs(dx) > s.r + pad || Math.abs(dz) > s.r + pad) continue;
    if (Math.abs(dx * s.c - dz * s.s) < s.w / 2 + pad && Math.abs(dx * s.s + dz * s.c) < s.d / 2 + pad) return s;
  }
  return null;
}

/** The ones with a name on the map: id of the name in PLACES -> site. */
export const LANDMARKS = [
  ['milad', 1], ['bazaar', 1], ['saleh', 1], ['station', 1], ['theatre', 2], ['university', 2], ['rey', 1], ['telecabin', 2], ['darband', 2], ['majles', 2],
  ['melli', 2], ['stadium', 1], ['wheel', 2], ['tabiat', 1], ['terminal', 2],
].map(([id, rank]) => ({ id, rank, name: `lm_${id}`, ...pick(siteOf(id)) }));

/** Name (of a sign, in SHOPS) of the well-known building one stands at, or null. */
export function landmarkAt(x, z) {
  const s = siteAt(x, z, 5);
  if (!s) return null;
  const id = s.id === 'runway' ? 'terminal' : s.id;
  return id === 'lakeside' || LANDMARKS.some((l) => l.id === id) ? `lm_${id}` : null;
}

function pick({ x, z, block }) {
  return { x, z, block, quarter: BLOCKS[block].quarter };
}

/** Pylons of the cable car on the slopes of Tochal: [x, z, height]. */
export const ROPE = [[-452, -676, 17], [-474, -800, 15], [-498, -930, 13], [-520, -1060, 11]];
/** Distance from (x, z) to the rope between the station and the first pylon. */
export function ropeDistance(x, z) {
  const s = siteOf('telecabin');
  const [ax, az] = [s.x, s.z];
  const [bx, bz] = ROPE[0];
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
  return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
}
