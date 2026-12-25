// The places that do something in the game (petrol station, police, hospital, shops ...). Each is a
// piece of ground drawn in its own coordinates (x0..x1, z0..z1); scripts/bake-map.mjs finds it a spot
// along a street near `near` and turns it so that its `front` faces that street. Pure data.
//
// Inside a plot everything is written in the plot's own coordinates; `plotPoint` and `plotLocal` in
// CityLayout.js go from one to the other.

export const PLOT_WALK = 4; // pavement along all four sides

const plot = (id, type, x0, x1, z0, z1, front, near) => ({ id, type, x0, x1, z0, z1, front, near });

export const PLOT_TYPES = [
  plot('plaza', 'plaza', -28.5, 18, -22, 24.5, 'x1', 'valiasr'),
  plot('market', 'shops', -28.5, 18, 39.5, 87, 'z0', 'behjat'),
  plot('home', 'apartments', -28.5, 18, 105, 152.5, 'x1', 'enghelab'),
  plot('parking', 'parking', 38, 84.5, -88.5, -42, 'x1', 'haftetir'),
  plot('gas', 'gas', -90, -43.5, -88.5, -42, 'x0', 'navvab'),
  plot('garage', 'garage', 99.5, 152.5, -22, 24.5, 'x0', 'moniriyeh'),
  plot('police', 'police', 99.5, 152.5, -152.5, -103.5, 'x0', 'lalehzar'),
  plot('arms', 'shops', 99.5, 152.5, 39.5, 87, 'z1', 'baharestan'),
  plot('hospital', 'hospital', 99.5, 152.5, 105, 152.5, 'x0', 'abbasabad'),
  plot('park', 'park', 38, 84.5, 39.5, 87, 'z0', 'amirabad'),
];

/** Direction out of a plot through one of its sides, in its own coordinates. */
export const SIDE_OUT = { x0: [-1, 0], x1: [1, 0], z0: [0, -1], z1: [0, 1] };
