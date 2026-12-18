import * as THREE from 'three';

// Painted faces. One canvas atlas holds a face for every skin tone (rows) and face type
// (columns): eyes with irises and lids, lips, nose shading, cheekbones, wrinkles, freckles and
// make-up, all drawn with soft gradients. The front half of every head is planar-projected onto
// its cell, so features keep their place whatever the head's proportions. The cell background is
// exactly the skin tone, so the painted half meets the plain vertex-coloured back of the head
// without a seam. The last row is white: everything that is not a face samples it.

// The deepest tones are a little lifted: the filmic tone curve crushes very dark values to black.
export const SKIN_TONES = ['#f6d5bd', '#efc3a1', '#e0a982', '#c98d64', '#a8704b', '#8d593a', '#76462d', '#5e3722'];

/**
 * Face types (atlas columns). ew/eh eye width/height, tilt of the outer corner, deep-set eyes,
 * hooded lids, lw/lf lip width/fullness, corner = mouth corners up (+) or down (-), age 0..2.
 */
export const FACE_TYPES = [
  { fem: false, age: 0, ew: 1.0, eh: 1.0, tilt: 0.04, deep: 0.02, hooded: 0, lw: 1.0, lf: 1.0, corner: 0.0006 },
  { fem: false, age: 0, ew: 0.95, eh: 0.8, tilt: 0.12, deep: 0.06, hooded: 1, lw: 0.94, lf: 1.28, corner: 0, freckles: true, mole: [0.05, -0.064] },
  { fem: false, age: 1, ew: 1.02, eh: 0.94, tilt: 0.0, deep: 0.06, hooded: 0.5, lw: 1.07, lf: 0.9, corner: -0.0004, fold: 1 },
  { fem: false, age: 1, ew: 1.06, eh: 0.9, tilt: -0.07, deep: 0.13, hooded: 0.3, lw: 1.0, lf: 0.74, corner: -0.0008, fold: 0.8, mole: [-0.058, -0.022] },
  { fem: false, age: 2, ew: 0.95, eh: 0.8, tilt: -0.09, deep: 0.1, hooded: 1, lw: 1.03, lf: 0.68, corner: -0.0013, fold: 1.4 },
  { fem: true, age: 0, ew: 1.07, eh: 1.08, tilt: 0.07, deep: 0.0, hooded: 0, lw: 0.97, lf: 1.18, corner: 0.0008, blush: 0.16, freckles: true },
  { fem: true, age: 0, ew: 1.09, eh: 1.04, tilt: 0.13, deep: 0.02, hooded: 0, lw: 1.02, lf: 1.1, corner: 0.0005, blush: 0.2, wing: true, shadow: [122, 74, 128], lipstick: true },
  { fem: true, age: 1.5, ew: 1.0, eh: 0.95, tilt: 0.02, deep: 0.06, hooded: 0.6, lw: 1.0, lf: 0.92, corner: -0.0004, blush: 0.1, fold: 0.8, shadow: [150, 104, 72] },
];

// The main character's face: deep-set, slightly hooded light eyes under a heavy brow.
const HERO_FACE = { fem: false, age: 0.8, ew: 0.92, eh: 0.62, tilt: 0.0, deep: 0.3, hooded: 1, lw: 1.0, lf: 0.74, corner: -0.0007, fold: 0.7 };

const S = 128; // cell size (px)
const COLS = FACE_TYPES.length;
const ROWS = SKIN_TONES.length;
const W = S * COLS;
// Rows: one per skin tone, a white row, then two rows of large cells for the main character
// (face, chest and back at twice the resolution).
const H = S * (ROWS + 3);
const SPAN_X = 0.42; // the head's half-width covers this much of a cell
const SPAN_Y = 0.44;
// Reference head (metres): painting is done in metres on this head, then stretched to each head.
const REF_RX = 0.114;
const REF_RY = 0.13;

export const WHITE_UV = [0.5, 1 - ((ROWS + 0.5) * S) / H];
/** Atlas v above which a texel belongs to a painted face of the skin-tone rows. */
export const FACE_V0 = 1 - (ROWS * S) / H;

// The main character: a tanned, bearded man with light blue-grey eyes.
export const HERO_SKIN = '#bf8462';
export const HERO_HAIR = '#2b1d15';
const HERO_Y = (ROWS + 1) * S;
/** Large cells of the main character: [x0, y0, size] in atlas pixels. */
export const HERO_CELLS = { face: [0, HERO_Y, 2 * S], chest: [2 * S, HERO_Y, 2 * S], back: [4 * S, HERO_Y, 2 * S], arm: [6 * S, HERO_Y, 2 * S] };
/** Atlas u right of which (in the hero rows) texels are body, not face. */
export const HERO_FACE_U1 = (2 * S) / W;
export const HERO_V1 = 1 - HERO_Y / H;
// Torso painting frame: half-width (m, at build 1) and vertical range of the painted cells.
export const TORSO = { hx: 0.25, y0: 0.94, y1: 1.54 };

function cellUV(x0, y0, size, nx, ny, out) {
  const px = x0 + (0.5 + SPAN_X * Math.max(-1, Math.min(1, nx))) * size;
  const py = y0 + (0.5 - SPAN_Y * Math.max(-1, Math.min(1, ny))) * size;
  out[0] = px / W;
  out[1] = 1 - py / H;
  return out;
}

/** UV of a face point: nx, ny = offsets in units of the head's half-width / half-height (-1..1). */
export function faceUV(row, col, nx, ny, out) {
  if (row < 0) return cellUV(HERO_CELLS.face[0], HERO_CELLS.face[1], HERO_CELLS.face[2], nx, ny, out);
  return cellUV(col * S, row * S, S, nx, ny, out);
}

/** Painted arm of the hero: from the top of the shoulder (y ARM.y1) to the wrist (ARM.y0). */
export const ARM = { y0: 0.872, y1: 1.492 };
/**
 * UV of a point on the hero's arm: u = angle round the arm / 2 pi (0 front, 0.25 the outside),
 * y = height in the bind pose. Both arms share the cell.
 */
export function armUV(u, y, out) {
  const [x0, y0, size] = HERO_CELLS.arm;
  const v = (ARM.y1 - y) / (ARM.y1 - ARM.y0);
  out[0] = (x0 + (0.002 + 0.996 * Math.max(0, Math.min(1, u))) * size) / W;
  out[1] = 1 - (y0 + Math.max(0.002, Math.min(0.998, v)) * size) / H;
  return out;
}

/** UV of a torso point (metres at build 1, character frame): front or back cell of the hero. */
export function torsoUV(x, y, back, out) {
  const [x0, y0, size] = back ? HERO_CELLS.back : HERO_CELLS.chest;
  const u = 0.5 + (back ? -x : x) / (2 * TORSO.hx);
  const v = (TORSO.y1 - y) / (TORSO.y1 - TORSO.y0);
  out[0] = (x0 + Math.max(0.002, Math.min(0.998, u)) * size) / W;
  out[1] = 1 - (y0 + Math.max(0.002, Math.min(0.998, v)) * size) / H;
  return out;
}

const rgbOf = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Atlas row of the skin tone nearest to `hex`. */
export function skinRow(hex) {
  const c = rgbOf(hex || SKIN_TONES[3]);
  let best = 0;
  let bd = Infinity;
  SKIN_TONES.forEach((s, i) => {
    const t = rgbOf(s);
    const d = (t[0] - c[0]) ** 2 + (t[1] - c[1]) ** 2 + (t[2] - c[2]) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

// ------------------------------------------------------------------ painting
const mixRGB = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const IRIS = {
  brown: [104, 66, 36],
  dark: [52, 32, 20],
  hazel: [128, 98, 48],
  blue: [74, 122, 170],
  green: [80, 128, 84],
  grey: [112, 126, 138],
};
function irisFor(row, col) {
  const light = ['brown', 'blue', 'hazel', 'green', 'grey', 'blue', 'green', 'brown'];
  const mid = ['brown', 'dark', 'hazel', 'brown', 'dark', 'hazel', 'brown', 'dark'];
  const deep = ['dark', 'brown', 'dark', 'dark', 'brown', 'dark', 'brown', 'dark'];
  return IRIS[(row <= 2 ? light : row <= 4 ? mid : deep)[col % 8]];
}
const LIPSTICK = [
  [200, 50, 74],
  [184, 44, 84],
  [176, 66, 50],
  [164, 44, 78],
  [150, 42, 60],
  [128, 36, 66],
  [112, 34, 56],
  [96, 30, 48],
];

function paintFace(g, row, col, o = {}) {
  const T = o.T || FACE_TYPES[col];
  const skin = o.skin || rgbOf(SKIN_TONES[row]);
  const x0 = o.x0 ?? col * S;
  const y0 = o.y0 ?? row * S;
  const Z = o.size || S;
  const rnd = mulberry(row * 97 + col * 13 + 7);
  const shadowTone = [skin[0] * 0.56 + 8, skin[1] * 0.5, skin[2] * 0.47];
  const deepTone = [skin[0] * 0.22 + 6, skin[1] * 0.17, skin[2] * 0.16];
  const lightTone = mixRGB(skin, [255, 242, 232], 0.55);
  // Darker skin: shadows a touch stronger, and a sheen on the high points so the face still reads.
  const sh = row >= 5 ? 0.85 : 1 + row * 0.03;
  const lk = 1 + row * 0.14;
  const dark = (a) => css(shadowTone, a);
  const deep = (a) => css(deepTone, a);
  const light = (a) => css(lightTone, Math.min(1, a * lk));

  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.beginPath();
  g.rect(x0, y0, Z, Z);
  g.clip();
  g.fillStyle = css(skin);
  g.fillRect(x0, y0, Z, Z);
  // From here on: metres on the reference head, y up, origin at the head centre.
  g.setTransform((Z * SPAN_X) / REF_RX, 0, 0, (-Z * SPAN_Y) / REF_RY, x0 + Z / 2, y0 + Z / 2);

  const soft = (x, y, rx, ry, col, a) => {
    if (a <= 0) return;
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, col(a));
    gr.addColorStop(1, col(0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  const stroke = (pts, w, style) => {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    if (pts.length === 4) g.lineTo(pts[2], pts[3]);
    else if (pts.length === 6) g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    else g.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
    g.lineWidth = w;
    g.strokeStyle = style;
    g.lineCap = 'round';
    g.stroke();
  };
  // A soft line: a wide faint pass under a thin darker one.
  const crease = (pts, a) => {
    stroke(pts, 0.0034, dark(a * 0.35 * sh));
    stroke(pts, 0.0013, dark(a * sh));
  };

  // ---- broad modelling: forehead and cheekbones catch light, temples and cheeks fall away
  soft(0, 0.052, 0.05, 0.028, light, 0.12);
  for (const sd of [1, -1]) {
    soft(sd * 0.08, 0.018, 0.02, 0.045, dark, 0.1 * sh);
    soft(sd * 0.056, -0.03, 0.024, 0.016, light, 0.12);
    soft(sd * 0.05, -0.066, 0.02, 0.024, dark, (0.05 + 0.04 * T.age) * sh);
  }
  // Brow ridge shadow over the eyes.
  for (const sd of [1, -1]) soft(sd * 0.044, 0.006, 0.026, 0.01, dark, (0.12 + T.deep) * sh);

  // ---- nose: side shadows, bridge and tip highlights, wings and nostrils
  for (const sd of [1, -1]) soft(sd * 0.0125, -0.022, 0.0065, 0.026, dark, 0.17 * sh);
  soft(0, -0.016, 0.0045, 0.024, light, 0.07);
  soft(0.001, -0.043, 0.008, 0.0065, light, 0.07);
  for (const sd of [1, -1]) {
    soft(sd * 0.0165, -0.049, 0.0065, 0.0065, dark, 0.26 * sh);
    g.save();
    g.translate(sd * 0.0078, -0.0565);
    g.rotate(sd * 0.3);
    g.scale(1, 0.48);
    g.beginPath();
    g.arc(0, 0, 0.0036, 0, Math.PI * 2);
    g.fillStyle = deep(0.55);
    g.fill();
    g.restore();
  }
  soft(0, -0.0595, 0.015, 0.0042, dark, 0.24 * sh);

  // ---- cheeks: blush, freckles, a mole
  if (T.blush) for (const sd of [1, -1]) soft(sd * 0.054, -0.04, 0.024, 0.015, (a) => css(mixRGB(skin, [232, 92, 108], 0.55), a), T.blush);
  if (T.freckles && row <= 3) {
    const fc = mixRGB(skin, [150, 76, 40], 0.4);
    for (let i = 0; i < 46; i++) {
      const x = (rnd() * 2 - 1) * 0.07;
      const y = -0.012 - rnd() * 0.04 - Math.abs(x) * 0.15;
      if (Math.abs(x) < 0.006 && y < -0.045) continue;
      g.beginPath();
      g.arc(x, y, 0.0007 + rnd() * 0.0007, 0, Math.PI * 2);
      g.fillStyle = css(fc, 0.35 + rnd() * 0.3);
      g.fill();
    }
  }
  if (T.mole) {
    g.beginPath();
    g.arc(T.mole[0], T.mole[1], 0.0017, 0, Math.PI * 2);
    g.fillStyle = deep(0.55);
    g.fill();
  }

  // ---- age: nasolabial folds, under-eye bags, forehead lines, crow's feet, marionette lines
  const fold = T.fold || 0;
  for (const sd of [1, -1]) {
    if (fold > 0) crease([sd * 0.019, -0.046, sd * 0.032, -0.058, sd * 0.034, -0.074, sd * 0.031, -0.088], 0.2 * fold);
    else crease([sd * 0.02, -0.05, sd * 0.03, -0.062, sd * 0.03, -0.072, sd * 0.028, -0.078], 0.08);
    if (T.age >= 1) crease([sd * 0.03, -0.019, sd * 0.042, -0.027, sd * 0.054, -0.019], 0.12 * T.age);
    if (T.age >= 2) {
      for (let i = 0; i < 3; i++) {
        const y = -0.006 + (i - 1) * 0.0055;
        crease([sd * 0.062, y, sd * 0.072, y + (i - 1) * 0.004], 0.22);
      }
      crease([sd * 0.027, -0.083, sd * 0.03, -0.092, sd * 0.031, -0.104], 0.2);
    }
  }
  if (T.age >= 1.5)
    for (let i = 0; i < 3; i++) {
      const y = 0.05 + i * 0.011;
      crease([-0.038, y, 0, y + 0.004, 0.038, y], 0.07 + 0.04 * (T.age - 1));
    }

  // Beard shadow: stubble under the grown beard so its edge fades into the skin.
  if (o.beard) {
    const bc = o.beard;
    const inBeard = (x, y) => {
      const ax = Math.abs(x);
      const top = -0.071 + 0.075 * Math.min(1, Math.max(0, (ax - 0.028) / 0.085));
      return y < top && !((x / 0.024) ** 2 + ((y + 0.079) / 0.009) ** 2 < 1);
    };
    for (let i = 0; i < 2600; i++) {
      const x = (rnd() * 2 - 1) * 0.12;
      const y = -0.13 + rnd() * 0.13;
      if (!inBeard(x, y)) continue;
      const a = rnd() * Math.PI;
      const l = 0.0012 + rnd() * 0.0016;
      stroke([x, y, x + Math.cos(a) * l, y - Math.abs(Math.sin(a)) * l], 0.0006, css(bc, 0.35 + rnd() * 0.3));
    }
    for (const sd of [1, -1]) soft(sd * 0.065, -0.07, 0.05, 0.05, (a) => css(bc, a), 0.35);
  }

  // ---- eyes
  const iris = o.iris || irisFor(row, col);
  const sclera = mixRGB([238, 233, 224], skin, (o.sclera ?? 0.14) + row * 0.015);
  for (const sd of [1, -1]) {
    const cx = sd * 0.042;
    const cy = -0.008;
    const hw = 0.0176 * T.ew;
    const hu = 0.0094 * T.eh;
    const hl = 0.0066 * T.eh;
    const ix0 = cx - sd * hw;
    const iy0 = cy - 0.0008;
    const ox = cx + sd * hw;
    const oy = cy + T.tilt * hw;
    // Socket shading, eye shadow make-up and the lower lid.
    soft(cx + sd * 0.002, cy + 0.005, 0.027, 0.018, dark, (0.16 + T.deep) * sh);
    if (T.shadow) soft(cx + sd * 0.003, cy + 0.008, 0.021, 0.0095, (a) => css(T.shadow, a), 0.4);
    soft(cx + sd * 0.001, cy - 0.011, 0.016, 0.0055, dark, (0.08 + 0.07 * T.age) * sh);
    const almond = () => {
      g.beginPath();
      g.moveTo(ix0, iy0);
      g.quadraticCurveTo(cx - sd * hw * 0.12, cy + hu * 2, ox, oy);
      g.quadraticCurveTo(cx + sd * hw * 0.1, cy - hl * 2, ix0, iy0);
      g.closePath();
    };
    g.save();
    almond();
    g.fillStyle = css(sclera);
    g.fill();
    g.clip();
    // Iris with a darker rim, the pupil, the shadow of the upper lid and a catch-light.
    const ix = cx + sd * 0.0004;
    const iy = cy + 0.0005;
    const ir = 0.0074 * Math.min(1.05, T.ew);
    const gr = g.createRadialGradient(ix, iy, ir * 0.25, ix, iy, ir);
    gr.addColorStop(0, css(mixRGB(iris, [255, 230, 190], 0.25)));
    gr.addColorStop(0.7, css(iris));
    gr.addColorStop(1, css(mixRGB(iris, [10, 6, 4], 0.6)));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(ix, iy, ir, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0b0807';
    g.beginPath();
    g.arc(ix, iy, ir * 0.42, 0, Math.PI * 2);
    g.fill();
    const lid = g.createLinearGradient(0, cy + hu, 0, cy + hu * 0.15);
    lid.addColorStop(0, 'rgba(24,12,8,0.42)');
    lid.addColorStop(1, 'rgba(24,12,8,0)');
    g.fillStyle = lid;
    g.fillRect(cx - hw - 0.003, cy - hl, 2 * hw + 0.006, hu + hl + 0.003);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath();
    g.arc(ix - 0.0021, iy + 0.0023, 0.00105, 0, Math.PI * 2);
    g.fill();
    g.restore();
    // Tear duct, lid lines, lashes, crease.
    soft(ix0 + sd * 0.0013, iy0, 0.0022, 0.0015, (a) => css([214, 120, 116], a), 0.7);
    stroke([ix0, iy0, cx - sd * hw * 0.12, cy + hu * 2, ox, oy], T.fem ? 0.0032 : 0.002, 'rgba(22,13,9,0.94)');
    stroke([ox, oy, cx + sd * hw * 0.1, cy - hl * 2, ix0, iy0], 0.0008, dark(0.5));
    if (T.fem) {
      // Lashes flicking out at the outer half.
      for (let i = 0; i < 4; i++) {
        const t = 0.5 + i * 0.15;
        const px = ix0 + (ox - ix0) * t;
        const py = cy + hu * (1 - Math.abs(t - 0.45) * 1.5) + (oy - cy) * t;
        stroke([px, py, px + sd * (0.0018 + i * 0.0006), py + 0.003], 0.0011, 'rgba(14,8,6,0.85)');
      }
    }
    if (T.wing) stroke([ox - sd * 0.004, oy + 0.0012, ox + sd * 0.005, oy + 0.0034], 0.0017, 'rgba(14,8,6,0.95)');
    const ch = 0.0058 - T.hooded * 0.0025;
    crease([ix0 + sd * 0.002, iy0 + 0.004, cx, cy + hu * 2 + ch, ox + sd * 0.0012, oy + 0.0035 - T.hooded * 0.001], 0.32 + T.hooded * 0.12);
  }

  if (o.brows) paintBrows(g, o.brows, rnd, dark);

  // ---- mouth
  {
    const my = -0.078;
    const w = 0.0235 * T.lw;
    const up = 0.0062 * T.lf;
    const lo = 0.0084 * T.lf;
    const cy = my + T.corner;
    const nat = mixRGB(skin, row < 5 ? [184, 80, 86] : [132, 56, 70], T.fem ? 0.5 : 0.3);
    let lip = T.lipstick ? mixRGB(LIPSTICK[row], skin, 0.2) : T.age >= 2 ? mixRGB(nat, skin, 0.35) : nat;
    if (o.lipDark) lip = mixRGB(lip, [92, 52, 40], o.lipDark);
    // Philtrum, shadow under the lower lip and the chin highlight.
    soft(0, my + up + 0.009, 0.006, 0.01, light, 0.1);
    for (const sd of [1, -1]) stroke([sd * 0.0042, my + up + 0.016, sd * 0.0046, my + up + 0.0015], 0.0013, dark(0.12 * sh));
    soft(0, my - lo - 0.0055, 0.019, 0.0055, dark, 0.26 * sh);
    soft(0, my - lo - 0.021, 0.017, 0.011, light, 0.12);
    // Upper lip with a cupid's bow.
    g.beginPath();
    g.moveTo(-w, cy);
    g.bezierCurveTo(-w * 0.6, my + up * 0.55, -0.0095, my + up * 1.12, -0.0042, my + up * 1.08);
    g.quadraticCurveTo(-0.0014, my + up * 0.86, 0, my + up * 0.82);
    g.quadraticCurveTo(0.0014, my + up * 0.86, 0.0042, my + up * 1.08);
    g.bezierCurveTo(0.0095, my + up * 1.12, w * 0.6, my + up * 0.55, w, cy);
    g.quadraticCurveTo(0, my - 0.0012, -w, cy);
    g.fillStyle = css(mixRGB(lip, [20, 8, 8], 0.16));
    g.fill();
    // Lower lip, fuller, with a sheen.
    g.beginPath();
    g.moveTo(-w, cy);
    g.quadraticCurveTo(0, my - 0.0012, w, cy);
    g.bezierCurveTo(w * 0.7, my - lo * 0.85, w * 0.35, my - lo * 1.08, 0, my - lo);
    g.bezierCurveTo(-w * 0.35, my - lo * 1.08, -w * 0.7, my - lo * 0.85, -w, cy);
    g.fillStyle = css(lip);
    g.fill();
    soft(0.002, my - lo * 0.45, w * 0.42, lo * 0.3, (a) => css(mixRGB(lip, [255, 236, 226], 0.6), a), T.lipstick ? 0.5 : 0.3);
    // The line between the lips, darker at the corners.
    stroke([-w, cy, 0, my - 0.0014, w, cy], 0.0015, deep(0.75));
    for (const sd of [1, -1]) soft(sd * w, cy, 0.0026, 0.0018, deep, 0.5);
  }
  g.restore();
}

/**
 * Thick, natural brows hair by hair (in the face's metre frame): a soft base, then short hairs
 * rising at the head of the brow, combed outwards along it and down at the tail.
 */
function paintBrows(g, col, rnd, dark) {
  const at = (t) => {
    // Centre line from the head (t 0, near the nose) to the tail (t 1): low and straight at the
    // head, a gentle arch two thirds out, the tail dropping. Thick at the head, thin at the tail.
    const x = 0.0165 + 0.05 * t;
    const y = 0.0185 + 0.0085 * Math.sin(Math.PI * Math.min(1, t * 0.82)) - 0.004 * t * t;
    const h = 0.0105 * (1 - 0.62 * t) + 0.002;
    return [x, y, h];
  };
  for (const sd of [1, -1]) {
    // Shadow of the brow ridge under it, and a soft base of colour.
    for (let i = 0; i <= 10; i++) {
      const [x, y, h] = at(i / 10);
      g.save();
      g.translate(sd * x, y);
      g.scale(1, 0.55);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, h * 1.3);
      gr.addColorStop(0, css(col, 0.2));
      gr.addColorStop(1, css(col, 0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, h * 1.3, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    for (let i = 0; i < 420; i++) {
      const t = Math.pow(rnd(), 0.85);
      const [x, y, h] = at(t);
      const v = (rnd() - 0.5) * 2; // across the brow
      const px = x + (rnd() - 0.5) * 0.002;
      const py = y + v * h * 0.5;
      // Hair direction: up and a little out at the head, along the brow further out, down at the tail.
      const up = 1.35 * (1 - sstep01(0, 0.3, t)) + 0.25 - 0.55 * sstep01(0.6, 1, t) - v * 0.25;
      const ang = Math.atan2(up, 1);
      const l = 0.0032 + rnd() * 0.0035 * (1 - 0.4 * t);
      const shadeK = 0.6 + rnd() * 0.5;
      g.strokeStyle = css([col[0] * shadeK, col[1] * shadeK, col[2] * shadeK], 0.45 + rnd() * 0.45);
      g.lineWidth = 0.00055 + rnd() * 0.0004;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(sd * px, py);
      g.quadraticCurveTo(sd * (px + Math.cos(ang) * l * 0.6), py + Math.sin(ang) * l * 0.6, sd * (px + Math.cos(ang - 0.25) * l), py + Math.sin(ang - 0.25) * l);
      g.stroke();
    }
  }
}
const sstep01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Muscle and hair painting of the main character's bare torso (front or back cell). */
function paintTorso(g, back) {
  const [x0, y0, Z] = back ? HERO_CELLS.back : HERO_CELLS.chest;
  const skin = rgbOf(HERO_SKIN);
  const hair = rgbOf(HERO_HAIR);
  const rnd = mulberry(back ? 41 : 17);
  const shadow = [skin[0] * 0.55 + 6, skin[1] * 0.46, skin[2] * 0.42];
  const lightT = mixRGB(skin, [255, 236, 214], 0.5);
  const dark = (a) => css(shadow, a);
  const light = (a) => css(lightT, a);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.beginPath();
  g.rect(x0, y0, Z, Z);
  g.clip();
  g.fillStyle = css(skin);
  g.fillRect(x0, y0, Z, Z);
  // Metres on the build-1 torso: x to the character's left (+x, drawn on the right of the
  // front cell), y up.
  const sx = Z / (2 * TORSO.hx);
  const sy = Z / (TORSO.y1 - TORSO.y0);
  g.setTransform(back ? -sx : sx, 0, 0, -sy, x0 + Z / 2, y0 + TORSO.y1 * sy);
  const soft = (x, y, rx, ry, col, a, rot = 0) => {
    if (a <= 0) return;
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    gr.addColorStop(0, col(a));
    gr.addColorStop(1, col(0));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, rx, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  const line = (pts, w, style) => {
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    if (pts.length === 4) g.lineTo(pts[2], pts[3]);
    else if (pts.length === 6) g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
    else g.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
    g.lineWidth = w;
    g.strokeStyle = style;
    g.lineCap = 'round';
    g.stroke();
  };
  const groove = (pts, a, w = 0.008) => {
    line(pts, w * 2.2, dark(a * 0.25));
    line(pts, w, dark(a * 0.55));
  };
  if (!back) {
    // The painting follows the sculpted torso (heroFront in CharacterModel): pectoral edge,
    // ab rows, groin lines and serratus fingers sit where the geometry has them.
    const pecEdge = (x) => 1.284 + 3.4 * (Math.abs(x) - 0.09) ** 2;
    for (const sd of [1, -1]) {
      // Pectorals: lit upper slope, a deep shadow tucked under the lower edge.
      soft(sd * 0.09, 1.37, 0.08, 0.045, light, 0.22);
      const edge = [];
      for (let x = 0.012; x <= 0.2; x += 0.012) edge.push(sd * x, pecEdge(x) - 0.002);
      g.beginPath();
      g.moveTo(edge[0], edge[1]);
      for (let k = 2; k < edge.length; k += 2) g.lineTo(edge[k], edge[k + 1]);
      g.lineWidth = 0.016;
      g.strokeStyle = dark(0.16);
      g.lineCap = 'round';
      g.stroke();
      g.lineWidth = 0.007;
      g.strokeStyle = dark(0.42);
      g.stroke();
      soft(sd * 0.1, 1.272, 0.075, 0.016, dark, 0.22);
      // Armpit and the side of the chest, serratus fingers below it.
      soft(sd * 0.205, 1.35, 0.028, 0.07, dark, 0.3);
      for (const c of [1.188, 1.222, 1.257, 1.292]) {
        const y0 = c + 0.5 * (0.15 - 0.165);
        const y1 = c + 0.5 * (0.19 - 0.165);
        groove([sd * 0.15, y0, sd * 0.19, y1], 0.26, 0.005);
      }
      // Nipples.
      soft(sd * 0.1, 1.305, 0.0105, 0.009, (a) => css(mixRGB(skin, [118, 62, 48], 0.6), a), 0.8);
      // Obliques, the groin line (the "V") and the shadow at the flank.
      groove([sd * 0.133, 1.095, sd * 0.1, 1.05, sd * 0.065, 1.006, sd * 0.042, 0.977], 0.5, 0.0075);
      soft(sd * 0.128, 1.075, 0.022, 0.04, light, 0.18);
      soft(sd * 0.165, 1.1, 0.03, 0.1, dark, 0.2);
    }
    // Sternum between the pecs.
    groove([0, 1.44, 0, 1.38, 0, 1.33, 0, 1.29], 0.36, 0.008);
    // Eight-pack: the centre line, the rows between the blocks and the lit blocks themselves.
    groove([0, 1.275, 0.002, 1.17, -0.002, 1.08, 0, 1.0], 0.55, 0.0065);
    for (const [y, a] of [[1.222, 0.5], [1.16, 0.48], [1.089, 0.42]])
      for (const sd of [1, -1]) groove([sd * 0.008, y, sd * 0.035, y - 0.007, sd * 0.066, y + 0.003], a, 0.0065);
    for (const sd of [1, -1]) groove([sd * 0.07, 1.27, sd * 0.074, 1.17, sd * 0.07, 1.06, sd * 0.058, 1.0], 0.3, 0.007);
    for (const [y, a] of [[1.253, 0.2], [1.192, 0.22], [1.126, 0.2], [1.045, 0.14]])
      for (const sd of [1, -1]) soft(sd * 0.035, y + 0.006, 0.024, 0.016, light, a);
    // Navel.
    soft(0, 1.03, 0.009, 0.012, dark, 0.85);
    soft(0, 1.037, 0.01, 0.005, light, 0.25);
    // Chest hair: over both pecs and the sternum, thinning to the outside, a line down the abs
    // that thickens again below the navel, a light dusting between the blocks.
    const hairAt = (x, y) => {
      const ax = Math.abs(x);
      const chest = 0.8 * Math.exp(-((ax / 0.115) ** 2) - (((y - 1.345) / 0.07) ** 2));
      const stern = 0.45 * Math.exp(-((ax / 0.03) ** 2)) * (y > 1.27 && y < 1.44 ? 1 : 0);
      const trail = 0.5 * Math.exp(-((ax / 0.016) ** 2)) * (y < 1.28 && y > 0.95 ? 1 : 0);
      const low = 0.45 * Math.exp(-((ax / 0.035) ** 2)) * (y < 1.03 ? 1 : 0);
      const dust = 0.1 * Math.exp(-((ax / 0.07) ** 2)) * (y > 1.04 && y < 1.27 ? 1 : 0);
      return Math.min(0.95, chest + stern + trail + low + dust);
    };
    for (let i = 0; i < 9000; i++) {
      const x = (rnd() * 2 - 1) * 0.21;
      const y = 0.95 + rnd() * 0.52;
      const d = hairAt(x, y);
      if (rnd() > d) continue;
      // Hair grows down and out from the sternum, curling.
      const a = -Math.PI / 2 + (x > 0 ? 0.7 : -0.7) * Math.min(1, Math.abs(x) / 0.06) + (rnd() - 0.5) * 1.6;
      const l = 0.007 + rnd() * 0.01;
      const bend = (rnd() - 0.5) * 0.9;
      line([x, y, x + Math.cos(a) * l * 0.55, y + Math.sin(a) * l * 0.55, x + Math.cos(a + bend) * l, y + Math.sin(a + bend) * l], 0.0012, css(hair, 0.16 + rnd() * 0.28));
    }
    // Collarbones.
    for (const sd of [1, -1]) {
      line([sd * 0.03, 1.476, sd * 0.09, 1.464, sd * 0.155, 1.472], 0.02, light(0.07));
      groove([sd * 0.03, 1.458, sd * 0.09, 1.448, sd * 0.155, 1.455], 0.13, 0.01);
    }
  } else {
    // Back: spine groove between the long back muscles, shoulder blades, lats and traps.
    groove([0, 1.5, 0, 1.3, 0, 1.15, 0, 0.97], 0.34, 0.011);
    for (const sd of [1, -1]) {
      soft(sd * 0.035, 1.06, 0.024, 0.1, light, 0.24);
      groove([sd * 0.062, 1.17, sd * 0.06, 1.06, sd * 0.052, 0.98], 0.16, 0.012);
      soft(sd * 0.095, 1.36, 0.05, 0.05, light, 0.24);
      groove([sd * 0.055, 1.42, sd * 0.06, 1.35, sd * 0.085, 1.305, sd * 0.125, 1.295], 0.2, 0.012);
      soft(sd * 0.155, 1.31, 0.03, 0.035, light, 0.18);
      groove([sd * 0.13, 1.33, sd * 0.155, 1.285, sd * 0.175, 1.26], 0.16, 0.011);
      soft(sd * 0.16, 1.2, 0.045, 0.09, dark, 0.16);
      soft(sd * 0.06, 1.44, 0.06, 0.04, light, 0.18);
    }
  }
  // Fine skin texture.
  for (let i = 0; i < 1800; i++) {
    const x = (rnd() * 2 - 1) * TORSO.hx;
    const y = TORSO.y0 + rnd() * (TORSO.y1 - TORSO.y0);
    g.fillStyle = rnd() < 0.5 ? dark(0.06) : light(0.06);
    g.fillRect(x, y, 0.003, 0.003);
  }
  g.restore();
}

/** The hero's arm cell: tan skin with the muscle seams, veins and dark arm hair. */
function paintArm(g) {
  const [x0, y0, Z] = HERO_CELLS.arm;
  const skin = rgbOf(HERO_SKIN);
  const hair = rgbOf(HERO_HAIR);
  const rnd = mulberry(77);
  const shadow = [skin[0] * 0.55 + 6, skin[1] * 0.46, skin[2] * 0.42];
  const lightT = mixRGB(skin, [255, 236, 214], 0.5);
  const vein = mixRGB(skin, [96, 92, 110], 0.38);
  const dark = (a) => css(shadow, a);
  const light = (a) => css(lightT, a);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.beginPath();
  g.rect(x0, y0, Z, Z);
  g.clip();
  g.fillStyle = css(skin);
  g.fillRect(x0, y0, Z, Z);
  // u (0..1 round the arm) across, height (m) down: the cell spans ARM.y1 at the top to ARM.y0.
  const sy = Z / (ARM.y1 - ARM.y0);
  g.setTransform(Z, 0, 0, -sy, x0, y0 + ARM.y1 * sy);
  // Everything is drawn three times, shifted a whole turn, so it wraps round the seam at u = 0.
  const wrap = (fn) => {
    for (const k of [-1, 0, 1]) {
      g.save();
      g.translate(k, 0);
      fn();
      g.restore();
    }
  };
  // Lengths across are in turns (1 = round the arm), so a round spot needs a matching aspect.
  const soft = (u, y, ru, ry, col, a) => {
    if (a <= 0) return;
    wrap(() => {
      g.save();
      g.translate(u, y);
      g.scale(1, ry / ru);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, ru);
      gr.addColorStop(0, col(a));
      gr.addColorStop(1, col(0));
      g.fillStyle = gr;
      g.beginPath();
      g.arc(0, 0, ru, 0, Math.PI * 2);
      g.fill();
      g.restore();
    });
  };
  // Strokes: points (u, y); width in metres (converted to turns for the horizontal scale).
  const stroke = (pts, w, style) => {
    wrap(() => {
      g.save();
      g.scale(1, 1);
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
      g.lineWidth = w;
      g.strokeStyle = style;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.stroke();
      g.restore();
    });
  };
  // A width in metres becomes this many turns (about 0.33 m round the upper arm); lines use the
  // vertical scale (metres), so they are drawn with a compromise width.
  const groove = (pts, a, w = 0.01) => {
    stroke(pts, w * 2.2, dark(a * 0.22));
    stroke(pts, w, dark(a * 0.5));
  };
  // Deltoid: lit cap, its border running down to a point on the outside of the upper arm.
  soft(0.25, 1.42, 0.16, 0.06, light, 0.3);
  groove([[0.06, 1.41], [0.13, 1.36], [0.21, 1.3], [0.25, 1.285], [0.29, 1.3], [0.37, 1.36], [0.44, 1.41]], 0.18, 0.022);
  // Biceps: a lit peak in front with shadowed sides; the groove between biceps and triceps.
  soft(0.0, 1.27, 0.07, 0.07, light, 0.32);
  soft(0.13, 1.24, 0.035, 0.08, dark, 0.28);
  soft(0.87, 1.24, 0.035, 0.08, dark, 0.32);
  // Triceps: the horseshoe on the back of the arm.
  soft(0.5, 1.3, 0.08, 0.06, light, 0.22);
  groove([[0.42, 1.31], [0.45, 1.24], [0.5, 1.215], [0.55, 1.24], [0.58, 1.31]], 0.22, 0.016);
  // Elbow: a crease in front, wrinkled point behind.
  groove([[0.92, 1.145], [0.97, 1.138], [1.03, 1.138], [1.08, 1.145]], 0.4, 0.008);
  soft(0.5, 1.14, 0.06, 0.03, dark, 0.28);
  for (let i = 0; i < 3; i++) stroke([[0.46, 1.13 + i * 0.012], [0.5, 1.127 + i * 0.012], [0.54, 1.13 + i * 0.012]], 0.003, dark(0.25));
  // Forearm: the brachioradialis bulge lit on the outer front, shadow down the middle.
  soft(0.12, 1.09, 0.07, 0.06, light, 0.28);
  soft(0.9, 1.08, 0.06, 0.06, light, 0.18);
  groove([[0.02, 1.1], [0.03, 1.02], [0.04, 0.95]], 0.3, 0.012);
  // Veins: over the biceps and down the inner forearm to the wrist.
  const veinLine = (pts, w) => {
    stroke(pts, w * 1.9, css(vein, 0.22));
    stroke(pts, w, css(vein, 0.55));
    stroke(pts.map(([u, y]) => [u - 0.006, y + 0.002]), w * 0.45, light(0.35));
  };
  veinLine([[0.93, 1.33], [0.95, 1.27], [0.94, 1.21], [0.97, 1.16], [0.99, 1.12]], 0.006);
  veinLine([[0.99, 1.12], [0.96, 1.07], [0.93, 1.01], [0.95, 0.95], [0.93, 0.89]], 0.006);
  veinLine([[0.99, 1.12], [1.04, 1.06], [1.06, 0.99], [1.05, 0.93], [1.08, 0.885]], 0.0055);
  veinLine([[1.04, 1.06], [1.1, 1.03], [1.15, 0.98]], 0.0045);
  veinLine([[0.93, 1.01], [0.88, 0.97], [0.84, 0.92]], 0.004);
  // Wrist: tendons in front, the bone knob outside.
  for (const u of [0.97, 1.02]) stroke([[u, 0.95], [u + 0.004, 0.89]], 0.004, light(0.25));
  soft(0.3, 0.895, 0.04, 0.015, light, 0.3);
  // Arm hair: dense on the forearms (thickest on the outside), sparse above the elbow.
  for (let i = 0; i < 4200; i++) {
    const u = rnd();
    const y = ARM.y0 + 0.01 + rnd() * (ARM.y1 - ARM.y0 - 0.05);
    const outside = 0.5 + 0.5 * Math.cos((u - 0.3) * Math.PI * 2);
    const fore = y < 1.15 ? 1 : 0.25 * Math.max(0, 1 - (y - 1.15) / 0.15);
    const d = fore * (0.35 + 0.65 * outside) * (y < 0.895 ? (y - ARM.y0) / 0.03 : 1);
    if (rnd() > d * 0.9) continue;
    const l = 0.007 + rnd() * 0.007;
    const du = (rnd() - 0.5) * 0.012;
    stroke([[u, y], [u + du * 0.5, y - l * 0.6], [u + du, y - l]], 0.0016, css(hair, 0.22 + rnd() * 0.3));
  }
  // Fine skin texture.
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = rnd() < 0.5 ? dark(0.06) : light(0.05);
    g.fillRect(rnd(), ARM.y0 + rnd() * (ARM.y1 - ARM.y0), 0.006, 0.002);
  }
  g.restore();
}

let ATLAS = null;
/** The shared face atlas texture (null without a DOM, e.g. in unit tests). */
export function faceAtlas() {
  if (ATLAS !== null) return ATLAS || null;
  if (typeof document === 'undefined') {
    ATLAS = false;
    return null;
  }
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) paintFace(g, r, k);
  // The main character's face at double resolution, and his torso.
  const [hx, hy, hs] = HERO_CELLS.face;
  paintFace(g, 3, 2, { x0: hx, y0: hy, size: hs, T: HERO_FACE, skin: rgbOf(HERO_SKIN), iris: [116, 138, 128], beard: rgbOf(HERO_HAIR), brows: [52, 36, 26], sclera: 0.3, lipDark: 0.45 });
  paintTorso(g, false);
  paintTorso(g, true);
  paintArm(g);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.name = 'faces';
  ATLAS = tex;
  return tex;
}
