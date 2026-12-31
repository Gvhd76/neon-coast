// The shape of every four-wheeler, measured from the real car it is named after. Metres: +z forward,
// +x to the left, y up from the road; the car is mirrored about its middle.
//
// L W: length, width   wheelR wheelW axles track: the wheels   seat door rearDoor: the inside
// top: the line of bonnet, belt and boot [z, y]…   cabin: foot of the rear window, edges of the roof,
// foot of the windscreen   dlo: outline of the side windows, see sideWindows() in RealCar.js
// lamp / tlamp: outlines of the lamps (wrap: measured along the body round its corner)
// mouths: openings in the nose   bar / barR: bumpers (prof: their section from the top down)
// hood / lid: gaps round the bonnet and the boot   words: lettering

export const TRIM = '#18191c';
export const CHROME = '#c9ced4';
export const PLASTIC = '#2b2d31';

const S = '#1b1c20';

export const DEFS = {
  // پژو ۴۰۵: long and low, a sloping bonnet over slim lamps that reach round the corners, a glass
  // house on slender pillars, black bumpers with a painted band, a flat, square-cut boot.
  arya: {
    L: 4.41, W: 1.7, wheelR: 0.295, wheelW: 0.185, axles: [1.404, -1.265], track: 0.735,
    top: [[-2.204, 0.86], [-2.17, 0.965], [-1.5, 0.975], [-0.9, 0.935], [0.95, 0.93], [1.5, 0.88], [2.06, 0.775], [2.204, 0.62]], round: 0.07,
    sill: 0.24, archGap: 0.045, tumble: 0.05, tuck: 0.05, crown: 0.035, flare: 0.02, crease: 0.006, rs: 0.034, noseTuck: 0.02, tailTuck: 0.02, square: 3.4, squareR: 4.5, cornerF: 0.34, cornerR: 0.2, lipF: 0.0, lipR: 0.02,
    cabin: [[-1.52, 0.97], [-0.72, 1.385], [0.24, 1.395], [1.0, 0.93]], cabinW: 0.808, cabinTaper: 0.145, cpillar: -1.1, bow: 0.05, arch: 0.02, rwIn: 0.05,
    dlo: { front: [0.86, 0.31], rear: [-1.2, -0.77], posts: [[-0.205, -0.205, 0.09], [-0.92, -0.92, 0.026]] },
    door: [-0.25, 0.88, 0.34, 0.92], seat: [0.36, -0.12, -0.05], rearDoor: -1.12,
    head: [[0.6, 0.64, 2.12]], tail: [[0.68, 0.69, -2.19]],
    lamp: { wrap: true, rx: 0.2, ry: 0.06, n: 9, soft: 0.012, tone: '#aeb8c3', shape: [[0.43, 0.7], [0.94, 0.695], [0.94, 0.58], [0.37, 0.58]], bulbs: [[0.6, 0.637, 0.043]], blink: [[0.79, 0.69], [0.93, 0.688], [0.93, 0.587], [0.79, 0.587]] },
    tlamp: { wrap: true, rx: 0.2, ry: 0.08, n: 9, soft: 0.01, shape: [[0.55, 0.785], [0.93, 0.785], [0.95, 0.615], [0.49, 0.615]], zones: [[[[0.63, 0.695], [0.935, 0.695], [0.945, 0.62], [0.62, 0.62]], 'smoke']], at: [0.74, 0.74] },
    grille: null, badgeF: 0.635, mouths: [{ shape: [[-0.405, 0.69], [0.405, 0.69], [0.345, 0.585], [-0.345, 0.585]], round: 0.01, bars: 3, bar: '#878d94', thick: 0.009, frame: 'paint', edge: 0.006 }],
    plateF: null, plateR: null, mirror: S, hood: [0.66, 2.075, 0.05], lid: [[0.475, 0.59], [0.535, 0.798], [0.7, 0.798], [0.7, 0.945]],
    bar: { y: 0.42, h: 0.28, out: 0.066, wrap: 0.445, color: '#23262c', plate: 0.455, prof: [[-0.03, 0.562], [0.045, 0.558], [0.062, 0.542], [0.066, 0.46], [0.054, 0.452, 'paint'], [0.052, 0.335, 'paint'], [0.047, 0.328], [0.036, 0.245], [0.0, 0.215], [-0.08, 0.215]] },
    barR: { y: 0.42, h: 0.28, out: 0.062, wrap: 0.58, color: '#23262c', plate: 0.4, prof: [[-0.03, 0.572], [0.045, 0.568], [0.06, 0.552], [0.062, 0.462], [0.05, 0.454, 'paint'], [0.048, 0.33, 'paint'], [0.044, 0.322], [0.036, 0.25], [0.0, 0.225], [-0.08, 0.225]] },
    words: [{ t: 'PEUGEOT', x: 0.52, y: 0.832, h: 0.034, wide: 1.25, color: S }, { t: '405 GLX', x: -0.52, y: 0.832, h: 0.034, wide: 1.25, color: S }],
    rocker: { rows: 0.17, color: TRIM }, strip: { y: 0.495, h: 0.05, color: '#17181b' },
    exhaust: [[-0.5, 0.05]], wheels: 'cover',
    handle: '#1a1b1e', extras: null,
  },
  // سمند سورن: the 405's rounder heir: a tall boot, a deep nose with broad painted bars across the
  // grille, wide slabs of headlamps, everything in the colour of the body.
  rakhsh: {
    L: 4.527, W: 1.72, wheelR: 0.303, wheelW: 0.19, axles: [1.331, -1.34], track: 0.735,
    top: [[-2.25, 0.88], [-2.2, 1.0], [-1.62, 1.02], [-0.95, 0.965], [1.0, 0.95], [1.6, 0.915], [2.12, 0.84], [2.25, 0.66]], round: 0.1,
    sill: 0.23, archGap: 0.045, tumble: 0.07, tuck: 0.06, crown: 0.045, flare: 0.035, crease: 0.006, rs: 0.05, noseTuck: 0.05, tailTuck: 0.04, square: 3, squareR: 3.4, cornerF: 0.42, cornerR: 0.3, lipF: 0.0, lipR: 0.02,
    cabin: [[-1.6, 1.0], [-0.98, 1.43], [0.2, 1.445], [1.05, 0.95]], cabinW: 0.808, cabinTaper: 0.15, cpillar: -1.1, bow: 0.05, arch: 0.025, rwIn: 0.05,
    dlo: { front: [0.91, 0.325], rear: [-1.27, -0.9], posts: [[-0.2, -0.24, 0.09], [-0.89, -0.9, 0.03]] },
    door: [-0.194, 0.922, 0.31, 0.94], seat: [0.36, -0.1, -0.06], rearDoor: -1.14,
    head: [[0.62, 0.75, 2.16]], tail: [[0.7, 0.83, -2.22]],
    lamp: { wrap: true, rx: 0.2, ry: 0.06, n: 9, soft: 0.02, tone: '#8d98a4', shape: [[0.33, 0.795], [0.62, 0.812], [0.97, 0.815], [0.95, 0.72], [0.6, 0.69], [0.39, 0.69]], bulbs: [[0.49, 0.748, 0.042], [0.64, 0.752, 0.042]], blink: [[0.78, 0.8], [0.94, 0.803], [0.925, 0.73], [0.78, 0.715]], blinkTone: 'clear' },
    tlamp: { wrap: true, rx: 0.17, ry: 0.13, n: 5, soft: 0.03, shape: [[0.53, 0.94], [0.9, 0.965], [0.98, 0.8], [0.96, 0.7], [0.6, 0.69]], zones: [[[[0.578, 0.815], [0.95, 0.825], [0.968, 0.775], [0.592, 0.765]], 'clear']], at: [0.75, 0.89] },
    grille: null, badgeF: 0.71, mouths: [
      { shape: [[-0.285, 0.805], [0.285, 0.805], [0.2, 0.6], [-0.2, 0.6]], round: 0.02, bars: 4, bar: 'paint', thick: 0.014, frame: 'paint', edge: 0.008 },
      { shape: [[-0.36, 0.42], [0.36, 0.42], [0.3, 0.33], [-0.3, 0.33]], round: 0.02, bars: 3 },
      { shape: [[0.5, 0.445], [0.66, 0.455], [0.66, 0.385], [0.48, 0.375]], round: 0.012, twin: true },
    ],
    plateF: 0.515, plateR: 0.76, cutF: 0.665, cutX: 0.24, cutR: 0.62, hood: [0.6, 2.13, 0.05], lid: [[0.55, 0.63], [0.5, 0.94], [0.68, 0.955], [0.68, 0.985]],
    words: [{ t: 'SAMAND', x: 0.33, y: 0.905, h: 0.028, wide: 1.2, color: '#6d737b' }, { t: 'SOREN', x: -0.35, y: 0.905, h: 0.028, wide: 1.2, color: '#6d737b' }],
    rocker: { rows: 0.08, color: 'paint' }, strip: { y: 0.5, h: 0.055, color: 'paint' },
    exhaust: [[-0.5, 0.05]], wheels: 'spokes',
    extras: 'samand',
  },
  // پیکان: narrow, upright and three-box: rectangular lamps with amber corners on either side of a black
  // grille in one thin chrome frame, chrome bumpers with black overriders.
  kohan: {
    L: 4.3, W: 1.61, wheelR: 0.3, wheelW: 0.17, axles: [1.27, -1.23], track: 0.67,
    top: [[-2.15, 0.84], [-2.1, 0.925], [-1.3, 0.935], [0.95, 0.91], [1.95, 0.87], [2.1, 0.84], [2.15, 0.7]], round: 0.06,
    sill: 0.25, archGap: 0.045, tumble: 0.05, tuck: 0.06, crown: 0.02, flare: 0.012, crease: 0.01, rs: 0.04, noseTuck: 0.02, tailTuck: 0.02, square: 5, cornerF: 0.12, cornerR: 0.12, lipF: 0.02, lipR: 0.02,
    cabin: [[-1.36, 0.93], [-0.9, 1.4], [0.2, 1.42], [0.86, 0.91]], cabinW: 0.75, cabinTaper: 0.1, cpillar: -1.04, bow: 0.055, arch: 0.012, rwIn: 0.1,
    dlo: { front: [0.77, 0.315], rear: [-1.06, -0.86], posts: [[-0.22, -0.22, 0.075, 1], [0.47, 0.32, 0.018]], seal: 0.017, frame: CHROME },
    door: [-0.28, 0.84, 0.34, 0.89], seat: [0.33, -0.05, -0.05], rearDoor: -1.08,
    head: [[0.54, 0.72, 2.13]], tail: [[0.7, 0.72, -2.14]],
    lamp: { wrap: true, rx: 0.14, ry: 0.085, n: 9, soft: 0.012, tone: '#aeb8c3', shape: [[0.415, 0.8], [0.79, 0.8], [0.79, 0.63], [0.415, 0.63]], bulbs: [[0.55, 0.715, 0.058]], blink: [[0.685, 0.794], [0.785, 0.794], [0.785, 0.636], [0.685, 0.636]] }, tlamp: { rx: 0.05, ry: 0.13, n: 4 },
    grille: null, badgeF: false, mouths: [{ shape: [[-0.395, 0.805], [0.395, 0.805], [0.395, 0.625], [-0.395, 0.625]], round: 0.01, bars: 8, bar: '#2c2f35', thick: 0.005 }],
    words: [{ t: 'PAYKAN', ax: 'f', x: 0.24, y: 0.665, h: 0.028, wide: 1.2, lift: 0.014 }],
    hood: [0.66, 2.1, 0.01], mirror: S, plateF: null, plateR: 0.6,
    bar: { y: 0.46, h: 0.085, out: 0.075, wrap: 0.3, color: CHROME, over: 0.42, plate: true }, barR: { y: 0.46, h: 0.085, out: 0.075, wrap: 0.3, color: CHROME, over: 0.42 },
    rocker: { rows: 0.1, color: CHROME }, strip: { y: 0.63, h: 0.022, color: CHROME },
    exhaust: [[-0.45, 0.04]], wheels: 'steel',
    extras: 'classic',
  },
  // وانت نیسان: the blue load carrier: a tall, square cab right over the front wheels, lamps in a black
  // full-width grille, a plain steel bumper, and a high bed with drop sides and a ladder rack.
  vanet: {
    L: 4.76, W: 1.66, wheelR: 0.385, wheelW: 0.185, axles: [1.565, -1.3], track: 0.712,
    top: [[-2.4, 1.1], [-0.06, 1.08], [1.1, 1.1], [2.2, 0.98], [2.33, 0.88]], round: 0.06,
    sill: 0.42, floor: 0.4, tumble: 0.03, tuck: 0.03, crown: 0.015, flare: 0.02, crease: 0.01, rs: 0.04, noseTuck: 0.01, tailTuck: 0.01, square: 6, cornerF: 0.12, cornerR: 0.08, archGap: 0.06, bed: -0.06,
    cabin: [[-0.06, 1.07], [-0.03, 1.65], [0.66, 1.65], [1.12, 1.1]], cabinW: 0.78, cabinTaper: 0.12, cpillar: 0.04, rearNarrow: true, rwIn: 0.14,
    dlo: { front: [1.02, 0.7], rear: [0.17, 0.19], posts: [[0.84, 0.72, 0.02]] },
    door: [-0.02, 1.07, 0.425, 1.09], seat: [0.36, 0.13, 0.34],
    box: { kind: 'steel', x: 0.83, y0: 0.87, y1: 1.4, z0: 0.0 },
    head: [[0.73, 0.86, 2.35], [0.73, 0.715, 2.35]], tail: [[0.72, 0.665, -2.36]],
    lamp: { rx: 0.066, ry: 0.066, n: 2, round: true }, tlamp: { rx: 0.07, ry: 0.115, n: 9 },
    grille: null, mouths: [{ shape: [[-0.62, 0.925], [0.62, 0.925], [0.62, 0.65], [-0.62, 0.65]], round: 0.015, bars: 3, posts: 9, bar: '#c4c8cd', thick: 0.01, frame: CHROME, edge: 0.012 }], plateF: null, plateR: 0.6,
    bar: { y: 0.54, h: 0.13, out: 0.09, wrap: 0.24, color: '#d3d7dc', plate: true }, barR: { y: 0.45, h: 0.12, out: 0.08, wrap: 0.05, color: '#3a3d42' },
    words: [{ t: 'NISSAN', ax: 'f', x: 0, y: 0.945, h: 0.03, wide: 1.4, color: '#e8e8ea' }], badgeF: false,
    rocker: { rows: 0.1, color: TRIM }, mirror: S,
    exhaust: [[-0.6, 0.02]], wheels: 'steel',
    handle: '#1a1b1e', extras: 'vanet',
  },
  // هیوندای کوپه: a low two-door: a long, pinched nose with slanting twin lamps, gills behind the front
  // wheels, a fast roof and a short, high tail with a lip.
  sable: {
    L: 4.395, W: 1.76, wheelR: 0.316, wheelW: 0.205, axles: [1.265, -1.265], track: 0.77,
    top: [[-2.197, 0.76], [-2.12, 0.93], [-1.75, 0.95], [-0.9, 0.915], [0.95, 0.88], [1.55, 0.8], [2.05, 0.67], [2.197, 0.5]], round: 0.12,
    sill: 0.2, archGap: 0.04, tumble: 0.09, tuck: 0.09, crown: 0.04, flare: 0.05, rs: 0.06, noseTuck: 0.09, tailTuck: 0.06, square: 2.6, squareR: 3, cornerF: 0.6, cornerR: 0.42, lipF: 0.0, lipR: 0.05,
    cabin: [[-1.8, 0.94], [-0.72, 1.29], [0.14, 1.315], [1.0, 0.88]], cabinW: 0.8, cabinTaper: 0.2, cpillar: -1.26, bow: 0.05, arch: 0.02, rwIn: 0.05, rw: [0.2, 0.84],
    dlo: { front: [0.83, 0.235], rear: [-1.28, -0.95], posts: [[-0.62, -0.58, 0.06]] },
    door: [-0.55, 0.81, 0.28, 0.92], seat: [0.36, -0.16, -0.22],
    head: [[0.6, 0.63, 2.05]], tail: [[0.6, 0.77, -2.18]],
    lamp: { wrap: true, rx: 0.21, ry: 0.055, n: 3, soft: 0.03, tone: '#3b4149', shape: [[0.4, 0.6], [0.6, 0.59], [0.9, 0.665], [1.02, 0.745], [0.86, 0.745], [0.58, 0.69]], bulbs: [[0.57, 0.634, 0.04], [0.72, 0.672, 0.042]], blink: [[0.88, 0.69], [0.97, 0.72], [0.97, 0.735], [0.86, 0.73]], blinkTone: 'clear' },
    tlamp: { wrap: true, rx: 0.23, ry: 0.058, n: 4, soft: 0.03, shape: [[0.42, 0.83], [0.86, 0.85], [1.02, 0.8], [0.92, 0.71], [0.45, 0.71]], zones: [[[[0.46, 0.8], [0.6, 0.8], [0.6, 0.74], [0.46, 0.74]], 'clear']], at: [0.76, 0.78] },
    grille: null, badgeF: 0.655, mouths: [
      { shape: [[-0.4, 0.4], [0.4, 0.4], [0.33, 0.29], [-0.33, 0.29]], round: 0.03, bars: 3, posts: 9, thick: 0.003 },
      { shape: [[-0.26, 0.592], [0.26, 0.592], [0.22, 0.545], [-0.22, 0.545]], round: 0.012, bars: 2, thick: 0.003 },
    ],
    plateF: 0.47, plateR: 0.52, cutF: 0.555, cutX: 0.3, cutR: 0.68, fog: [0.62, 0.34], hood: [0.5, 2.04, 0.08], lid: [[0.44, 0.69], [0.41, 0.85], [0.6, 0.885], [0.6, 0.92]],
    words: [{ t: 'COUPE', x: 0, y: 0.7, h: 0.03, wide: 1.4 }], gills: [0.93, 0.6],
    rocker: { rows: 0.08, color: 'paint' },
    exhaust: [[-0.55, 0.05], [-0.43, 0.05]], wheels: 'spokes',
    extras: 'coupe',
  },
  // پورشه ۹۱۱ کاررا: round lamps on tall wings with the bonnet sunk between them, one unbroken line from
  // the windscreen over the roof down to the tail, broad hips, a slim band of lamps.
  vortex: {
    L: 4.43, W: 1.81, wheelR: 0.325, wheelW: 0.25, axles: [1.25, -1.1], track: 0.775,
    top: [[-2.215, 0.66], [-2.12, 0.8], [-1.75, 0.89], [-1.1, 0.9], [0.8, 0.865], [1.35, 0.815], [1.85, 0.72], [2.215, 0.48]], round: 0.2,
    sill: 0.19, archGap: 0.035, tumble: 0.1, tuck: 0.1, crown: 0.045, dip: [0.85, 1.6, 0.085], flare: 0.05, hips: 0.045, rs: 0.05, noseTuck: 0.06, tailTuck: 0.08, square: 2.2, squareR: 2.4, cornerF: 0.85, cornerR: 0.7, lipF: 0.0, lipR: 0.05,
    cabin: [[-2.0, 0.86], [-0.55, 1.27], [0.14, 1.3], [0.88, 0.865]], cabinW: 0.79, cabinTaper: 0.24, cpillar: -0.95, bow: 0.06, arch: 0.03, rwIn: 0.12, rw: [0.36, 0.84],
    dlo: { front: [0.72, 0.21], rear: [-1.18, -0.84], posts: [[-0.56, -0.52, 0.045]] },
    door: [-0.6, 0.75, 0.34, 0.89], seat: [0.36, -0.23, -0.1], headRoom: 0.045,
    head: [[0.66, 0.66, 1.85]], tail: [[0.6, 0.73, -2.15]],
    lamp: { rx: 0.105, ry: 0.105, n: 2, pod: { at: [0.645, 0.685, 1.87], r: 0.108, tilt: 0.62, turn: 0.3, back: 0.32 } },
    tlamp: { wrap: true, rx: 0.24, ry: 0.05, n: 4, soft: 0.03, shape: [[0.44, 0.755], [0.8, 0.785], [1.02, 0.76], [0.96, 0.7], [0.72, 0.665], [0.46, 0.68]], zones: [[[[0.7, 0.71], [0.93, 0.725], [0.86, 0.695], [0.72, 0.68]], 'clear']], at: [0.66, 0.735] },
    grille: null, badgeF: 0.6, mouths: [
      { shape: [[-0.38, 0.35], [0.38, 0.35], [0.36, 0.25], [-0.36, 0.25]], round: 0.03, bars: 2 },
      { shape: [[0.46, 0.375], [0.78, 0.39], [0.72, 0.27], [0.45, 0.255]], round: 0.03, bars: 2, twin: true },
    ],
    plateF: 0.42, plateR: 0.53, cutF: 0.49, cutX: 0, cutR: 0.6, hood: [0.36, 2.0, 0.42],
    words: [{ t: '911', x: 0, y: 0.73, h: 0.045, wide: 1.4 }], vents: [-1.9, -1.62, 0.36], badgeR: false,
    rocker: { rows: 0.08, color: 'paint' },
    exhaust: [[-0.46, 0.05], [-0.55, 0.05], [0.46, 0.05], [0.55, 0.05]], wheels: 'alloy',
    extras: null,
  },
  // فورد موستانگ ۱۹۶۹: a long, flat bonnet with a scoop, a shark's mouth of a grille with lamps inside and
  // beside it, a fast roof, and three upright lamps on either side of the tail.
  brawler: {
    L: 4.76, W: 1.81, wheelR: 0.328, wheelW: 0.205, axles: [1.44, -1.303], track: 0.785,
    top: [[-2.38, 0.8], [-2.32, 0.93], [-1.5, 0.965], [-1.05, 0.965], [-0.6, 0.92], [0.9, 0.915], [1.6, 0.905], [2.3, 0.86], [2.38, 0.74]], round: 0.1,
    sill: 0.24, archGap: 0.045, tumble: 0.07, tuck: 0.08, crown: 0.035, flare: 0.03, crease: 0.012, rs: 0.05, noseTuck: 0.09, tailTuck: 0.07, square: 4, squareR: 5, cornerF: 0.22, cornerR: 0.16, lipF: 0.02, lipR: 0.03,
    cabin: [[-2.0, 0.945], [-0.52, 1.26], [0.12, 1.285], [0.86, 0.915]], cabinW: 0.8, cabinTaper: 0.18, cpillar: -0.95, bow: 0.05, arch: 0.02, rwIn: 0.14, rw: [0.2, 0.8],
    dlo: { front: [0.75, 0.255], rear: [-1.06, -0.72], posts: [[-0.66, -0.6, 0.03]], frame: CHROME },
    door: [-0.665, 0.655, 0.345, 0.915], seat: [0.36, -0.14, -0.22],
    head: [[0.755, 0.71, 2.36], [0.54, 0.71, 2.37]], tail: [[0.63, 0.73, -2.37]],
    lamp: { rx: 0.078, ry: 0.078, n: 2, round: true }, tlamp: { rx: 0.036, ry: 0.092, n: 8, soft: 0.01, frame: CHROME, shapes: [0.735, 0.63, 0.525].map((x) => [[x - 0.036, 0.825], [x + 0.036, 0.825], [x + 0.036, 0.64], [x - 0.036, 0.64]]) },
    grille: { w: 0.655, y0: 0.6, y1: 0.825, n: 7, frame: CHROME, slats: 'h', count: 6 }, badgeF: false, plateF: null, plateR: 0.4,
    bar: { y: 0.515, h: 0.1, out: 0.075, wrap: 0.3, color: CHROME }, barR: { y: 0.55, h: 0.1, out: 0.07, wrap: 0.34, color: CHROME },
    words: [{ t: 'MUSTANG', x: -0.02, y: 0.86, h: 0.036, wide: 1.7 }],
    rocker: { rows: 0.1, color: TRIM },
    exhaust: [[0.48, 0.06], [-0.48, 0.06]], wheels: 'alloy',
    handle: CHROME, extras: 'muscle',
  },
  // نیسان پاترول: a box on wheels: flat sides, an upright windscreen, round lamps on either side of a
  // broad grille, a steel girder for a bumper, the spare wheel on the tail.
  tidal: {
    L: 4.72, W: 1.72, wheelR: 0.372, wheelW: 0.2, axles: [1.53, -1.44], track: 0.698,
    top: [[-2.35, 1.0], [-2.33, 1.12], [1.0, 1.13], [2.27, 1.075], [2.35, 0.95]], round: 0.05,
    sill: 0.42, floor: 0.405, tumble: 0.02, tuck: 0.03, crown: 0.02, flare: 0.03, crease: 0.012, rs: 0.04, noseTuck: 0.01, tailTuck: 0.01, square: 7, cornerF: 0.12, cornerR: 0.08, archGap: 0.06,
    cabin: [[-2.33, 1.12], [-2.27, 1.79], [0.4, 1.8], [0.88, 1.13]], cabinW: 0.82, cabinTaper: 0.07, cpillar: -2.02, bow: 0.02, arch: 0.01, rwIn: 0.14,
    dlo: { front: [0.79, 0.475], rear: [-2.1, -2.08], posts: [[-0.2, -0.2, 0.1, 1], [-1.03, -1.03, 0.1, 1], [-1.58, -1.58, 0.022]] },
    door: [-0.17, 0.9, 0.46, 1.14], seat: [0.37, 0.2, 0.02], recline: 0.5, rearDoor: -1.03,
    head: [[0.63, 0.89, 2.34]], tail: [[0.73, 0.86, -2.35]],
    lamp: { rx: 0.098, ry: 0.083, n: 9, square: true }, tlamp: { rx: 0.052, ry: 0.15, n: 8 },
    grille: { w: 0.76, y0: 0.785, y1: 0.995, n: 14, frame: CHROME, slats: 'h', count: 2 }, plateF: null, plateR: 0.72, roof: '#efefec',
    mouths: [{ shape: [[-0.42, 0.72], [0.42, 0.72], [0.42, 0.68], [-0.42, 0.68]], round: 0.01, posts: 5, bar: 'paint', thick: 0.02 }],
    bar: { y: 0.57, h: 0.14, out: 0.11, wrap: 0.2, color: '#d3d7dc', plate: true }, barR: { y: 0.54, h: 0.12, out: 0.08, wrap: 0.1, color: '#3a3d42' },
    words: [{ t: 'NISSAN', ax: 'f', x: 0, y: 0.87, h: 0.045, wide: 1.5, lift: 0.026 }], badgeF: false,
    rocker: { rows: 0.08, color: TRIM }, mirror: S,
    exhaust: [[-0.6, 0.06]], wheels: 'steel',
    handle: '#1a1b1e', extras: 'suv',
  },
  // رنو ۵: a tiny two-door with a short, sloping nose, two rectangular lamps, great grey plastic bumpers
  // and a slanting tailgate between upright lamps.
  pico: {
    L: 3.52, W: 1.53, wheelR: 0.27, wheelW: 0.145, axles: [1.2095, -1.2095], track: 0.628,
    top: [[-1.76, 0.8], [-1.72, 0.895], [0.85, 0.89], [1.25, 0.84], [1.66, 0.735], [1.76, 0.58]], round: 0.07,
    sill: 0.22, archGap: 0.035, tumble: 0.09, tuck: 0.06, crown: 0.03, flare: 0.03, crease: 0.004, rs: 0.05, noseTuck: 0.02, tailTuck: 0.02, square: 3.2, squareR: 3.4, cornerF: 0.26, cornerR: 0.24, lipF: 0.0, lipR: 0.0,
    cabin: [[-1.71, 0.89], [-1.14, 1.375], [0.02, 1.39], [0.86, 0.89]], cabinW: 0.715, cabinTaper: 0.16, cpillar: -1.4, bow: 0.04, arch: 0.02, rwIn: 0.06, rw: [0.12, 0.86],
    dlo: { front: [0.72, 0.165], rear: [-1.36, -1.04], posts: [[-0.48, -0.48, 0.07]], dark: [[-1.6, -1.2], [-1.5, -1.12]] },
    door: [-0.47, 0.735, 0.375, 0.915], seat: [0.3, -0.08, -0.13],
    head: [[0.56, 0.64, 1.72]], tail: [[0.64, 0.76, -1.74]],
    lamp: { rx: 0.14, ry: 0.075, n: 9, soft: 0.02, tone: '#b7c0c9', shape: [[0.375, 0.71], [0.65, 0.71], [0.65, 0.565], [0.375, 0.565]], bulbs: [[0.52, 0.637, 0.05]] },
    tlamp: { wrap: true, rx: 0.07, ry: 0.15, n: 8, soft: 0.015, shape: [[0.6, 0.905], [0.745, 0.905], [0.755, 0.61], [0.6, 0.61]], zones: [[[[0.605, 0.9], [0.74, 0.9], [0.742, 0.825], [0.605, 0.825]], 'amber'], [[[0.605, 0.7], [0.748, 0.7], [0.75, 0.64], [0.605, 0.64]], 'clear']], at: [0.67, 0.77] },
    grille: null, badgeF: 0.64, mouths: [{ shape: [[-0.34, 0.665], [0.34, 0.665], [0.34, 0.59], [-0.34, 0.59]], round: 0.008, bars: 3, bar: '#3a3d42', thick: 0.008 }],
    plateF: null, plateR: 0.74, mirror: S, hood: [0.56, 1.64, 0.03], lid: [[0.52, 0.6], [0.56, 0.7], [0.56, 0.88]],
    bar: { y: 0.41, h: 0.27, out: 0.07, wrap: 0.3, color: '#7d8185', plate: 0.42, prof: [[-0.03, 0.535], [0.04, 0.535], [0.066, 0.51], [0.074, 0.42], [0.062, 0.33], [0.03, 0.265], [-0.06, 0.265]] },
    barR: { y: 0.43, h: 0.24, out: 0.06, wrap: 0.28, color: '#7d8185', prof: [[-0.03, 0.555], [0.036, 0.555], [0.058, 0.525], [0.064, 0.43], [0.05, 0.35], [0.02, 0.305], [-0.06, 0.305]] },
    words: [{ t: 'RENAULT 5', x: 0.36, y: 0.61, h: 0.028, wide: 1.1, color: S }],
    rocker: { rows: 0.12, color: '#73777b' },
    exhaust: [[-0.45, 0.03]], wheels: 'steel',
    handle: '#1a1b1e', extras: 'hot',
  },
  // پراید هاچ‌بک: small and tall: a short bonnet, square lamps with amber corners, plain black bumpers,
  // three windows on a side and an upright tailgate.
  nasim: {
    L: 3.565, W: 1.605, wheelR: 0.272, wheelW: 0.165, axles: [1.1475, -1.1475], track: 0.69,
    top: [[-1.782, 0.84], [-1.75, 0.925], [-0.9, 0.915], [0.95, 0.9], [1.3, 0.875], [1.68, 0.8], [1.782, 0.64]], round: 0.07,
    sill: 0.22, archGap: 0.055, tumble: 0.05, tuck: 0.05, crown: 0.03, flare: 0.02, crease: 0.006, rs: 0.04, noseTuck: 0.02, tailTuck: 0.02, square: 3.6, squareR: 4, cornerF: 0.25, cornerR: 0.2, lipF: 0.0, lipR: 0.0,
    cabin: [[-1.57, 0.945], [-1.24, 1.38], [0.175, 1.4], [0.925, 0.94]], cabinW: 0.765, cabinTaper: 0.12, cpillar: -1.17, bow: 0.04, arch: 0.015, rwIn: 0.06,
    dlo: { front: [0.695, 0.125], rear: [-1.38, -1.06], posts: [[-0.295, -0.345, 0.085], [-1.15, -0.95, 0.07]] },
    door: [-0.28, 0.741, 0.305, 0.92], seat: [0.305, -0.08, -0.06], rearDoor: -1.09,
    head: [[0.555, 0.7, 1.74]], tail: [[0.7, 0.76, -1.76]],
    lamp: { wrap: true, rx: 0.145, ry: 0.065, n: 8, soft: 0.012, tone: '#aeb8c3', shape: [[0.39, 0.765], [0.86, 0.765], [0.86, 0.64], [0.39, 0.64]], bulbs: [[0.53, 0.702, 0.05]], blink: [[0.7, 0.759], [0.852, 0.759], [0.852, 0.646], [0.7, 0.646]] },
    tlamp: { wrap: true, rx: 0.075, ry: 0.125, n: 8, soft: 0.012, shape: [[0.62, 0.868], [0.86, 0.868], [0.87, 0.638], [0.62, 0.638]], zones: [[[[0.627, 0.86], [0.69, 0.86], [0.69, 0.735], [0.627, 0.735]], 'amber'], [[[0.627, 0.725], [0.69, 0.725], [0.69, 0.648], [0.627, 0.648]], 'clear']], at: [0.78, 0.755] }, tailPanel: [0.62, 0.64, 0.865],
    grille: null, badgeF: 0.705, mouths: [{ shape: [[-0.37, 0.748], [0.37, 0.748], [0.37, 0.655], [-0.37, 0.655]], round: 0.008, bars: 3, bar: '#33363c', thick: 0.007 }],
    plateF: null, plateR: 0.745, mirror: S, hood: [0.6, 1.66, 0.035], lid: [[0.59, 0.61], [0.59, 0.89]],
    bar: { y: 0.42, h: 0.34, out: 0.056, wrap: 0.32, color: 'paint', plate: 0.42, prof: [[-0.03, 0.59, 'paint'], [0.034, 0.586, 'paint'], [0.05, 0.562, 'paint'], [0.052, 0.525, '#26282c'], [0.056, 0.52, '#26282c'], [0.056, 0.485, '#26282c'], [0.05, 0.48, 'paint'], [0.044, 0.38, 'paint'], [0.026, 0.3, 'paint'], [-0.06, 0.295, 'paint']] },
    barR: { y: 0.42, h: 0.32, out: 0.054, wrap: 0.3, color: 'paint', prof: [[-0.03, 0.59, 'paint'], [0.034, 0.586, 'paint'], [0.048, 0.562, 'paint'], [0.05, 0.525, '#26282c'], [0.054, 0.52, '#26282c'], [0.054, 0.485, '#26282c'], [0.048, 0.48, 'paint'], [0.042, 0.39, 'paint'], [0.02, 0.32, 'paint'], [-0.06, 0.315, 'paint']] },
    words: [{ t: 'PRIDE', x: 0.42, y: 0.882, h: 0.03, wide: 1.2, color: S }],
    rocker: { rows: 0.08, color: TRIM }, strip: { y: 0.53, h: 0.05, color: '#1c1d20' },
    exhaust: [[-0.45, 0.03]], wheels: 'cover',
    handle: '#1a1b1e', extras: 'hatch',
  },
  // تویوتا هایلوکس: a tall single cab with a deep, upright nose: a three-bar grille between lamps that
  // rise towards the wings, and a smooth-sided load bed.
  hauler: {
    L: 5.08, W: 1.72, wheelR: 0.36, wheelW: 0.205, axles: [1.66, -1.425], track: 0.755,
    top: [[-2.55, 1.08], [-0.55, 1.08], [1.4, 1.075], [2.0, 1.04], [2.42, 0.96], [2.55, 0.74]], round: 0.12,
    sill: 0.52, tumble: 0.05, tuck: 0.05, crown: 0.045, flare: 0.05, rs: 0.06, noseTuck: 0.06, tailTuck: 0.02, square: 3.2, squareR: 5, cornerF: 0.36, cornerR: 0.16, archGap: 0.06, bed: -0.05, lipF: -0.02,
    cabin: [[-0.1, 1.07], [-0.02, 1.72], [0.66, 1.73], [1.4, 1.2]], cabinW: 0.84, cabinTaper: 0.13, cpillar: 0.04, rearNarrow: true, bow: 0.05, arch: 0.02, rwIn: 0.14,
    dlo: { front: [1.3, 0.74], rear: [0.12, 0.14], posts: [] },
    door: [0.04, 1.19, 0.51, 1.17], floor: 0.49, seat: [0.36, 0.26, 0.36],
    box: { kind: 'smooth', x: 0.87, y0: 0.9, y1: 1.29, z0: 0, gate: 0.75 },
    head: [[0.66, 0.9, 2.48]], tail: [[0.79, 1.09, -2.55]],
    lamp: { wrap: true, rx: 0.16, ry: 0.085, n: 5, soft: 0.03, tone: '#98a3ae', shape: [[0.43, 0.945], [0.72, 0.985], [1.0, 1.0], [0.99, 0.9], [0.82, 0.83], [0.46, 0.8]], bulbs: [[0.58, 0.885, 0.055], [0.73, 0.905, 0.045]], blink: [[0.86, 0.975], [0.975, 0.982], [0.965, 0.9], [0.85, 0.87]], blinkTone: 'clear' }, tlamp: { rx: 0.058, ry: 0.2, n: 6 },
    grille: null, badgeF: 0.875, mouths: [
      { shape: [[-0.41, 0.955], [0.41, 0.955], [0.36, 0.785], [-0.36, 0.785]], round: 0.03, bars: 2, bar: CHROME, thick: 0.012, frame: CHROME, edge: 0.018 },
      { shape: [[-0.42, 0.61], [0.42, 0.61], [0.38, 0.5], [-0.38, 0.5]], round: 0.03, bars: 2 },
    ],
    plateF: 0.68, plateR: 0.63, cutF: 0.765, cutX: 0, fog: [0.64, 0.56], hood: [0.62, 2.36, 0.07],
    barR: { y: 0.5, h: 0.12, out: 0.08, wrap: 0.12, color: CHROME },
    rocker: { rows: 0.1, color: PLASTIC }, words: [{ t: 'TOYOTA', gate: true, x: 0, y: 0.95, h: 0.07, wide: 1.6, color: '#d3d7dc' }],
    exhaust: [[-0.7, 0.06]], wheels: 'alloy',
    handle: '#1a1b1e', mirror: S, extras: 'pickup',
  },
  // بنز اسپرینتر: the tall van: a short, steep nose with big lamps that climb the wings, a black slotted
  // grille, plain sides, twin doors at the back.
  parcel: {
    L: 5.25, W: 1.99, wheelR: 0.345, wheelW: 0.22, axles: [1.62, -1.63], track: 0.845,
    top: [[-2.625, 1.2], [1.3, 1.19], [1.75, 1.15], [2.25, 1.02], [2.5, 0.88], [2.625, 0.62]], round: 0.16,
    sill: 0.42, floor: 0.4, tumble: 0.03, tuck: 0.04, crown: 0.05, flare: 0.03, noseTuck: 0.05, tailTuck: 0.01, square: 3, squareR: 6, cornerF: 0.5, cornerR: 0.08, rs: 0.05, archGap: 0.055, lipF: -0.08,
    cabin: [[-2.61, 1.3], [-2.5, 2.26], [0.92, 2.07], [1.58, 1.4]], cabinW: 0.92, cabinTaper: 0.09, cpillar: 0.24, rearGlass: false, bulk: -0.1, bow: 0.07, arch: 0.02,
    dlo: { front: [1.34, 0.86], rear: [0.16, 0.16], posts: [], top: 0.24 },
    door: [0.26, 1.19, 0.42, 1.32], seat: [0.46, 0.62, 0.36],
    head: [[0.72, 0.85, 2.5]], tail: [[0.87, 0.95, -2.625]],
    lamp: { wrap: true, rx: 0.16, ry: 0.1, n: 4, soft: 0.04, tone: '#8b96a2', shape: [[0.5, 0.79], [0.56, 0.93], [0.86, 1.03], [1.0, 1.03], [0.96, 0.83], [0.78, 0.74]], bulbs: [[0.66, 0.845, 0.058], [0.8, 0.9, 0.05]], blink: [[0.9, 1.005], [0.975, 1.01], [0.955, 0.88], [0.88, 0.86]], blinkTone: 'clear' }, tlamp: { rx: 0.055, ry: 0.19, n: 6 },
    grille: null, badgeF: 0.865, mouths: [
      { shape: [[-0.5, 0.955], [0.5, 0.955], [0.43, 0.755], [-0.43, 0.755]], round: 0.03, bars: 3, bar: '#4a4d52', thick: 0.012, frame: '#4a4d52', edge: 0.012 },
      { shape: [[-0.5, 0.42], [0.5, 0.42], [0.46, 0.33], [-0.46, 0.33]], round: 0.02, bars: 2 },
    ],
    plateF: 0.53, plateR: 0.56, hood: [0.62, 2.4, 0.09],
    bumper: { f: 0.36, r: 0.17, color: PLASTIC }, rocker: { rows: 0.1, color: PLASTIC }, strip: { y: 0.66, h: 0.056, color: PLASTIC },
    exhaust: [[-0.7, 0.05]], wheels: 'steel', mirror: S,
    handle: '#1a1b1e', extras: 'van',
  },
};

// سمند ال‌ایکس: the same body as the Soren with its first face: oval-cornered lamps round a slim chrome
// grille, guards let into the bumpers. The city's yellow cabs and the patrol cars are built on it.
const SAMAND = {
  ...DEFS.rakhsh,
  lamp: { wrap: true, rx: 0.2, ry: 0.08, n: 5, soft: 0.045, tone: '#a3aeb9', shape: [[0.34, 0.745], [0.42, 0.8], [0.7, 0.825], [0.96, 0.81], [0.95, 0.72], [0.8, 0.665], [0.46, 0.65]], bulbs: [[0.52, 0.727, 0.055], [0.67, 0.735, 0.045]], blink: [[0.8, 0.8], [0.93, 0.795], [0.925, 0.73], [0.8, 0.69]] },
  tlamp: { wrap: true, rx: 0.2, ry: 0.09, n: 5, soft: 0.03, shape: [[0.5, 0.86], [0.8, 0.885], [1.02, 0.84], [1.0, 0.71], [0.46, 0.7]], zones: [[[[0.485, 0.76], [0.7, 0.76], [0.98, 0.745], [0.985, 0.72], [0.48, 0.712]], 'clear'], [[[0.6, 0.775], [0.67, 0.86], [0.76, 0.865], [0.72, 0.775]], 'amber']], at: [0.78, 0.81] },
  plateR: 0.785, lid: [[0.6, 0.63], [0.6, 0.69], [0.64, 0.9], [0.68, 0.93], [0.68, 0.985]],
  badgeF: 0.735,
  mouths: [
    { shape: [[-0.275, 0.785], [0.275, 0.785], [0.23, 0.68], [-0.23, 0.68]], round: 0.03, bars: 3, bar: CHROME, frame: CHROME, edge: 0.012 },
    { shape: [[-0.42, 0.4], [0.42, 0.4], [0.38, 0.31], [-0.38, 0.31]], round: 0.02, bars: 2 },
  ],
  cutF: 0.63, cutX: 0, guards: [0.34, 0.74, 0.515, 0.045], strip: { y: 0.5, h: 0.055, color: '#1c1d20' }, wheels: 'cover',
  words: [{ t: 'SAMAND', x: 0.42, y: 0.91, h: 0.028, wide: 1.2, color: S }, { t: 'LX', x: -0.48, y: 0.91, h: 0.028, wide: 1.2, color: S }],
};
// دنا پلاس: on the Samand's floor with a skin and a glasshouse of its own (this body stands in only until the model is there).
DEFS.dena = {
  ...DEFS.rakhsh,
  L: 4.558, axles: [1.335, -1.336],
  top: [[-2.296, 0.9], [-2.21, 1.04], [-1.62, 1.07], [-0.95, 1.03], [1.0, 0.97], [1.6, 0.92], [2.12, 0.83], [2.262, 0.66]],
  door: [-0.195, 0.912, 0.33, 0.985], strip: null, plateF: 0.484, plateR: 0.826,
  words: [{ t: 'IKCO', x: 0.44, y: 0.985, h: 0.024, wide: 1.3, color: S }, { t: 'DENA', x: -0.44, y: 0.985, h: 0.024, wide: 1.3, color: S }],
};
DEFS.taxi = { ...SAMAND, extras: ['samand', 'taxi'] };
DEFS.interceptor = { ...SAMAND, strip: null, guards: [0.34, 0.74, 0.515, 0.045], words: [{ t: 'POLICE', x: 0.42, y: 0.91, h: 0.032, wide: 1.2, color: '#14603a' }, { t: 'LX', x: -0.48, y: 0.91, h: 0.028, wide: 1.2, color: S }], extras: ['samand', 'police'] };

// تاکسی پیکان: the orange cab of the old days, with the first face of the Paykan: four round lamps in a
// chrome grille.
DEFS.cab = {
  ...DEFS.kohan, words: [], mouths: null, mirror: null, badgeF: null,
  head: [[0.645, 0.715, 2.13], [0.46, 0.715, 2.13]], lamp: { rx: 0.082, ry: 0.082, n: 2, round: true },
  grille: { w: 0.75, y0: 0.61, y1: 0.82, n: 9, frame: CHROME, slats: 'h', count: 5 },
  extras: ['classic', 'taxi'],
};

// ۲۰۶: a small five-door hatchback of the 1380s: a round, sloping nose with long cat's-eye lamps that
// climb onto the wings, a narrow slot of a grille, strong wheel arches and lamps high on the tail.
DEFS.c206 = {
  L: 3.835, W: 1.652, wheelR: 0.285, wheelW: 0.172, axles: [1.221, -1.221], track: 0.702,
  top: [[-1.917, 0.84], [-1.86, 0.96], [-0.9, 0.955], [0.95, 0.925], [1.3, 0.875], [1.72, 0.74], [1.917, 0.52]], round: 0.16,
  sill: 0.2, archGap: 0.035, tumble: 0.055, tuck: 0.09, crown: 0.05, flare: 0.045, crease: 0.006, rs: 0.055, noseTuck: 0.05, tailTuck: 0.05, square: 2.5, squareR: 2.8, cornerF: 0.55, cornerR: 0.36, lipF: 0.0, lipR: 0.03,
  cabin: [[-1.82, 0.955], [-1.34, 1.375], [0.06, 1.41], [1.02, 0.925]], cabinW: 0.8, cabinTaper: 0.17, cpillar: -1.2, fall: 0.06, bow: 0.05, arch: 0.025, rwIn: 0.05,
  dlo: { front: [0.91, 0.205], rear: [-1.3, -1.04], posts: [[-0.29, -0.29, 0.085], [-0.99, -0.95, 0.028]] },
  door: [-0.24, 0.785, 0.35, 0.94], seat: [0.33, -0.02, -0.1], rearDoor: -1.02,
  head: [[0.58, 0.69, 1.82]], tail: [[0.665, 0.78, -1.88]],
  lamp: { wrap: true, rx: 0.2, ry: 0.1, n: 3, soft: 0.05, tone: '#a3aeb9', shape: [[0.36, 0.585], [0.52, 0.58], [0.72, 0.625], [0.9, 0.725], [0.965, 0.815], [0.88, 0.815], [0.68, 0.745], [0.48, 0.67]], bulbs: [[0.55, 0.635, 0.044], [0.69, 0.685, 0.048]], blink: [[0.79, 0.7], [0.87, 0.735], [0.93, 0.802], [0.88, 0.8], [0.79, 0.765]] },
  tlamp: { wrap: true, rx: 0.1, ry: 0.13, n: 3, soft: 0.045, shape: [[0.62, 0.905], [0.84, 0.92], [0.93, 0.83], [0.9, 0.7], [0.8, 0.64], [0.66, 0.7]], zones: [[[[0.66, 0.81], [0.9, 0.815], [0.895, 0.755], [0.67, 0.75]], 'amber'], [[[0.69, 0.74], [0.885, 0.745], [0.85, 0.69], [0.79, 0.665]], 'clear']], at: [0.76, 0.86] },
  grille: null, badgeF: 0.655,
  mouths: [
    { shape: [[-0.31, 0.572], [-0.26, 0.535], [0.26, 0.535], [0.31, 0.572], [0.25, 0.595], [-0.25, 0.595]], round: 0.018 },
    { shape: [[-0.44, 0.345], [-0.5, 0.29], [-0.42, 0.24], [0.42, 0.24], [0.5, 0.29], [0.44, 0.345]], bars: 2 },
  ],
  plateF: 0.44, plateR: 0.45, cutF: 0.56, cutX: 0.32, cutR: 0.6, guards: [0.36, 0.74, 0.47, 0.036], hood: [0.5, 1.78, 0.1], lid: [[0.58, 0.62], [0.6, 0.92]],
  words: [{ t: 'PEUGEOT', x: 0.36, y: 0.665, h: 0.03, wide: 1.25 }, { t: '206', x: -0.42, y: 0.665, h: 0.036, wide: 1.25 }],
  strip: { y: 0.475, h: 0.05, color: '#1c1d20' }, rocker: { rows: 0.08, color: TRIM }, mirror: S,
  exhaust: [[-0.42, 0.04]], wheels: 'cover', extras: 'hatch',
};

// ۲۰۷: the same body with the face of the next model: one great mouth, lamps drawn far back over the
// wings, everything in the colour of the body, dark tail lamps and a lip over the rear window.
DEFS.c207 = {
  ...DEFS.c206,
  L: 3.872, W: 1.655, wheelR: 0.292, wheelW: 0.18, track: 0.704, archGap: 0.03,
  top: [[-1.917, 0.84], [-1.86, 0.96], [-0.9, 0.955], [0.95, 0.925], [1.35, 0.88], [1.78, 0.75], [1.955, 0.52]],
  cornerF: 0.6,
  head: [[0.58, 0.72, 1.86]],
  lamp: { wrap: true, rx: 0.2, ry: 0.11, n: 3, soft: 0.03, tone: '#6d7883', shape: [[0.42, 0.6], [0.6, 0.585], [0.78, 0.645], [0.93, 0.76], [1.02, 0.865], [0.93, 0.855], [0.7, 0.765], [0.52, 0.685]], bulbs: [[0.6, 0.645, 0.042], [0.74, 0.7, 0.05]], blinkTone: 'clear', blink: [[0.83, 0.735], [0.92, 0.79], [0.975, 0.85], [0.92, 0.835], [0.82, 0.785]] },
  tlamp: { ...DEFS.c206.tlamp, zones: [[[[0.66, 0.81], [0.9, 0.815], [0.898, 0.785], [0.665, 0.78]], 'clear'], [[[0.68, 0.765], [0.89, 0.77], [0.85, 0.69], [0.79, 0.665]], 'smoke']] },
  badgeF: 0.665,
  mouths: [
    { shape: [[-0.42, 0.5], [0.42, 0.5], [0.56, 0.37], [0.5, 0.245], [-0.5, 0.245], [-0.56, 0.37]], round: 0.05, bars: 5, frame: '#17191c', edge: 0.013 },
    { shape: [[-0.2, 0.585], [0.2, 0.585], [0.17, 0.565], [-0.17, 0.565]], round: 0.008 },
  ],
  plateF: 0.43, cutF: 0.545, cutX: 0, guards: null, fog: [0.68, 0.32],
  words: [{ t: 'PEUGEOT', x: 0.36, y: 0.665, h: 0.03, wide: 1.25 }, { t: '207I', x: -0.42, y: 0.665, h: 0.036, wide: 1.25 }],
  strip: null, rocker: { rows: 0.08, color: 'paint' }, wheels: 'spokes', mirror: null, extras: ['hot', 'lip'],
};

// پژو پارس: the 405 with a nose, a boot and painted bumpers of its own (this body stands in only until the model is there).
DEFS.pars = {
  ...DEFS.arya,
  L: 4.5, wheelR: 0.29, axles: [1.334, -1.335], track: 0.722,
  top: [[-2.24, 0.86], [-2.13, 0.96], [-1.5, 0.99], [-0.9, 0.935], [0.95, 0.93], [1.5, 0.87], [2.1, 0.73], [2.26, 0.6]],
  bar: { ...DEFS.arya.bar, color: 'paint', plate: 0.466 }, barR: { ...DEFS.arya.barR, color: 'paint', plate: 0.74 },
  words: [{ t: 'PEUGEOT', x: 0.49, y: 0.875, h: 0.026, wide: 1.35 }, { t: 'PARS', x: -0.5, y: 0.875, h: 0.026, wide: 1.35 }],
  handle: null, mirror: null,
};

// پراید ۱۳۱: the little saloon everyone has driven: short bonnet, short boot, narrow and upright, with
// larger lamps than the old hatchback, bumpers in its own colour and a chromed slot of a grille.
DEFS.c131 = {
  L: 3.935, W: 1.605, wheelR: 0.272, wheelW: 0.168, axles: [1.1725, -1.1725], track: 0.695,
  top: [[-1.967, 0.86], [-1.92, 0.965], [-1.3, 0.985], [-0.9, 0.925], [0.96, 0.905], [1.4, 0.875], [1.83, 0.8], [1.967, 0.62]], round: 0.08,
  sill: 0.25, archGap: 0.055, tumble: 0.055, tuck: 0.05, crown: 0.035, flare: 0.022, crease: 0.006, rs: 0.045, noseTuck: 0.04, tailTuck: 0.03, square: 3, squareR: 3.6, cornerF: 0.34, cornerR: 0.24, lipF: 0.0, lipR: 0.02,
  cabin: [[-1.48, 0.99], [-0.98, 1.4], [0.2, 1.4], [0.95, 0.94]], cabinW: 0.765, cabinTaper: 0.12, cpillar: -1.13, bow: 0.04, arch: 0.015, rwIn: 0.06,
  dlo: { front: [0.72, 0.15], rear: [-1.13, -0.89], posts: [[-0.27, -0.32, 0.085], [-0.75, -0.86, 0.026]] },
  door: [-0.255, 0.766, 0.305, 0.92], seat: [0.33, -0.08, -0.06], rearDoor: -1.09,
  head: [[0.57, 0.69, 1.9]], tail: [[0.68, 0.79, -1.95]],
  lamp: { wrap: true, rx: 0.19, ry: 0.085, n: 5, soft: 0.04, tone: '#a3aeb9', shape: [[0.37, 0.645], [0.375, 0.76], [0.56, 0.785], [0.84, 0.79], [0.87, 0.73], [0.82, 0.645], [0.6, 0.62]], bulbs: [[0.48, 0.702, 0.046], [0.61, 0.705, 0.05]], blink: [[0.73, 0.65], [0.81, 0.66], [0.845, 0.73], [0.825, 0.775], [0.73, 0.775]] },
  tlamp: { wrap: true, rx: 0.125, ry: 0.115, n: 5, soft: 0.03, shape: [[0.5, 0.88], [0.84, 0.895], [0.88, 0.76], [0.86, 0.655], [0.53, 0.655]], zones: [[[[0.515, 0.872], [0.835, 0.885], [0.855, 0.825], [0.52, 0.815]], 'amber'], [[[0.535, 0.735], [0.865, 0.735], [0.855, 0.675], [0.54, 0.672]], 'clear']], at: [0.69, 0.775] },
  grille: null, badgeF: 0.71,
  mouths: [
    { shape: [[-0.32, 0.755], [0.32, 0.755], [0.325, 0.705], [0.29, 0.665], [-0.29, 0.665], [-0.325, 0.705]], round: 0.02, bars: 2, bar: CHROME, frame: CHROME, edge: 0.009 },
    { shape: [[-0.42, 0.36], [0.42, 0.36], [0.38, 0.265], [-0.38, 0.265]], bars: 2 },
  ],
  plateF: 0.47, plateR: 0.76, cutF: 0.6, cutX: 0, cutR: 0.61, fog: [0.58, 0.315], guards: [0.36, 0.72, 0.5, 0.034], hood: [0.58, 1.84, 0.05], lid: [[0.475, 0.625], [0.47, 0.892], [0.62, 0.905], [0.62, 0.95]],
  words: [{ t: 'SAIPA', x: 0.33, y: 0.885, h: 0.03, wide: 1.2 }, { t: '131', x: -0.36, y: 0.885, h: 0.032, wide: 1.2 }],
  strip: { y: 0.5, h: 0.045, color: '#1c1d20' }, rocker: { rows: 0.08, color: TRIM }, mirror: S,
  exhaust: [[-0.45, 0.03]], wheels: 'cover', extras: null,
};
