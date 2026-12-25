// The kinds of street: width between the kerbs, where the lanes run (metres right of the middle) and
// how fast the traffic goes. Pure data, also used by scripts/bake-map.mjs.
export const ROAD_TYPES = {
  highway: { width: 23, lanes: [3.2, 7.6], speed: 17 },
  main: { width: 20, lanes: [2.5, 6.5], speed: 14.5 },
  minor: { width: 15, lanes: [3.7], speed: 12 },
};
