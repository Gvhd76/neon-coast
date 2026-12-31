import * as THREE from 'three';
import { paintSigns } from './Signs.js';
import { RNG } from '../core/math.js';
import { packedTexture } from '../core/TexPack.js';
import { TEHRAN_TILES, TEHRAN_PANES } from './TehranTiles.js';

// All textures are drawn procedurally on canvases: no external image assets, tiny download.

export const TILE = {
  GLASS: 0,
  DECO: 1,
  APART: 2,
  OFFICE: 3,
  STORE: 4,
  LOBBY: 5,
  WAREHOUSE: 6,
  ROLLUP: 7,
  SIDE: 8,
  PARKADE: 9,
  HOSPITAL: 10,
  ROOF: 11,
  BRICK: 12,
  SHUTTER: 13,
  GLASS2: 14,
  BAY: 15,
  // The faces of Tehran's neighbourhoods (TehranTiles.js).
  STONE: 16,
  ROMAN: 17,
  CEMENT: 18,
  OLDBRICK: 19,
  WOOD: 20,
  SLAB: 21,
  RES: 22,
  PILOT: 23,
  BAZAAR: 24,
  KASHI: 25,
  COLUMNS: 26,
  CURTAIN: 27,
  SOUTH: 28,
  PLASTER: 29,
  SHOP2: 30,
  RIB: 31,
};

const COLS = 4;
const ROWS = 8;
const S = 256;

export function atlasRect(tile) {
  const cx = tile % COLS;
  const cy = Math.floor(tile / COLS);
  const u = 3 / (COLS * S);
  const v = 3 / (ROWS * S);
  return [cx / COLS + u, 1 - (cy + 1) / ROWS + v, 1 / COLS - 2 * u, 1 / ROWS - 2 * v];
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, { repeat = false, srgb = true, mips = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// ---- Facade atlas ---------------------------------------------------------------------------

/**
 * A pane: seen by day it is dark, with a curtain at either side and a paler ceiling. (The sky mirrored
 * in it comes from the shader, on the better levels the room behind it as well: walls.glsl.js.)
 */
function glassGradient(g, x, y, w, h) {
  if (g.pane) return g.pane(x, y, w, h); // (only the shape is wanted, see Stencil)
  const gr = g.createLinearGradient(x, y, x, y + h);
  gr.addColorStop(0, '#5b5f60');
  gr.addColorStop(0.16, '#3b4145');
  gr.addColorStop(0.7, '#23292e');
  gr.addColorStop(1, '#1b1f22');
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
  if (w < 40) return;
  for (const [a, b] of [[0, 0.17], [0.84, 1]]) {
    for (let k = 0; k < 6; k++) {
      g.fillStyle = k % 2 ? 'rgba(196,188,172,0.55)' : 'rgba(150,143,130,0.6)';
      g.fillRect(x + w * (a + ((b - a) * k) / 6), y, (w * (b - a)) / 6 + 0.5, h);
    }
  }
}

/**
 * Takes the place of a canvas while a tile is drawn once more for the shape of its windows only.
 * `glass`: white where a pane is seen, black where a frame, a rail or a wall covers it. Otherwise
 * the whole opening in the wall, with whatever is painted in front of the pane.
 */
class Stencil {
  constructor(g, glass) {
    this.g = g;
    this.glass = glass;
    this.fillStyle = this.strokeStyle = '#000';
    this.lineWidth = 1;
    this.globalAlpha = 1;
    this.found = false;
  }
  pane(x, y, w, h) {
    this.found = true;
    this.g.fillStyle = '#fff';
    this.g.fillRect(x, y, w, h);
  }
  covers(style) {
    if (!this.glass || this.globalAlpha < 0.6) return false;
    const a = typeof style === 'string' && /^rgba\(.*,\s*([\d.]+)\)$/.exec(style);
    if (a && +a[1] < 0.6) return false;
    this.g.fillStyle = this.g.strokeStyle = '#000';
    this.g.lineWidth = this.lineWidth;
    return true;
  }
  fillRect(...a) {
    if (this.covers(this.fillStyle)) this.g.fillRect(...a);
  }
  strokeRect(...a) {
    if (this.covers(this.strokeStyle)) this.g.strokeRect(...a);
  }
  fill() {
    if (this.covers(this.fillStyle)) this.g.fill();
  }
  stroke() {
    if (this.covers(this.strokeStyle)) this.g.stroke();
  }
  createLinearGradient() {
    return { addColorStop() {} };
  }
}
for (const k of ['save', 'restore', 'translate', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'arc', 'ellipse', 'rect', 'clip']) {
  Stencil.prototype[k] = function (...a) {
    this.g[k](...a);
  };
}

function noiseFill(g, x, y, w, h, rng, alpha = 0.05, count = 900) {
  for (let i = 0; i < count; i++) {
    const v = rng.next() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * rng.next()})`;
    g.fillRect(x + rng.next() * w, y + rng.next() * h, 2, 2);
  }
}

const TILE_DRAW = {
  [TILE.GLASS](g, m) {
    glassGradient(g, 0, 0, S, S);
    g.fillStyle = '#d8e4ea';
    for (let i = 0; i <= 2; i++) g.fillRect(i * 127 - 3, 0, 6, S);
    g.fillRect(0, 0, S, 10);
    g.fillRect(0, S - 22, S, 22);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#c9c0a8';
    m.fillRect(6, 12, 118, S - 36);
    m.fillRect(132, 12, 118, S - 36);
  },
  [TILE.GLASS2](g, m) {
    glassGradient(g, 0, 0, S, S, '#a6f0e8', '#1f5a5c');
    g.strokeStyle = '#c4e8e4';
    g.lineWidth = 4;
    for (let i = 0; i <= 4; i++) {
      g.beginPath();
      g.moveTo(i * 64, 0);
      g.lineTo(i * 64, S);
      g.stroke();
    }
    g.fillStyle = '#e7f3f1';
    g.fillRect(0, S - 16, S, 16);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#b4c8d8';
    m.fillRect(4, 4, S - 8, S - 24);
  },
  [TILE.DECO](g, m, rng) {
    g.fillStyle = '#fbf7f0';
    g.fillRect(0, 0, S, S);
    noiseFill(g, 0, 0, S, S, rng, 0.06);
    // eyebrow ledge shadow + ribbed pilasters
    g.fillStyle = '#d9d2c4';
    g.fillRect(0, 52, S, 14);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, 66, S, 10);
    g.fillStyle = '#ebe4d6';
    for (const x of [8, 236]) {
      g.fillRect(x, 0, 12, S);
    }
    glassGradient(g, 52, 84, 152, 118, '#8cd8e0', '#1e4f63');
    g.strokeStyle = '#f6f2ea';
    g.lineWidth = 6;
    g.strokeRect(52, 84, 152, 118);
    g.beginPath();
    g.moveTo(128, 84);
    g.lineTo(128, 202);
    g.stroke();
    g.fillStyle = '#e6dfd0';
    g.fillRect(44, 202, 168, 10);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#e8c890';
    m.fillRect(55, 87, 146, 112);
  },
  [TILE.APART](g, m, rng) {
    g.fillStyle = '#f4efe8';
    g.fillRect(0, 0, S, S);
    noiseFill(g, 0, 0, S, S, rng, 0.07);
    glassGradient(g, 40, 50, 176, 150, '#a8dcef', '#2a4f66');
    g.strokeStyle = '#fafafa';
    g.lineWidth = 5;
    g.strokeRect(40, 50, 176, 150);
    g.beginPath();
    g.moveTo(128, 50);
    g.lineTo(128, 200);
    g.stroke();
    // balcony railing
    g.fillStyle = 'rgba(40,40,40,0.85)';
    g.fillRect(28, 160, 200, 5);
    for (let x = 32; x < 228; x += 12) g.fillRect(x, 160, 3, 46);
    g.fillStyle = '#d6cfc4';
    g.fillRect(24, 204, 208, 12);
    g.fillStyle = 'rgba(0,0,0,0.15)';
    g.fillRect(24, 216, 208, 10);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#f0c27a';
    m.fillRect(44, 54, 168, 104);
  },
  [TILE.OFFICE](g, m, rng) {
    g.fillStyle = '#e9ebee';
    g.fillRect(0, 0, S, S);
    noiseFill(g, 0, 0, S, S, rng, 0.05);
    glassGradient(g, 0, 70, S, 120, '#b7d7ea', '#2b4357');
    g.fillStyle = '#c9ced4';
    for (let i = 0; i <= 4; i++) g.fillRect(i * 64 - 3, 70, 6, 120);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.fillRect(0, 190, S, 8);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#dfe8f0';
    m.fillRect(0, 74, S, 112);
  },
  [TILE.STORE](g, m) {
    g.fillStyle = '#efe8dc';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#2b2f36';
    g.fillRect(0, 0, S, 46);
    glassGradient(g, 16, 64, 224, 176, '#c6e6f2', '#30586c');
    // shelves silhouettes inside
    g.fillStyle = 'rgba(255,220,160,0.25)';
    for (let y = 120; y < 230; y += 34) g.fillRect(28, y, 200, 8);
    g.strokeStyle = '#3a3f48';
    g.lineWidth = 8;
    g.strokeRect(16, 64, 224, 188);
    g.beginPath();
    g.moveTo(128, 64);
    g.lineTo(128, 252);
    g.stroke();
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#fff2cc';
    m.fillRect(20, 68, 216, 182);
  },
  [TILE.LOBBY](g, m) {
    g.fillStyle = '#f7f3ec';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#c8b89a';
    g.fillRect(0, 0, S, 30);
    glassGradient(g, 30, 60, 196, 196, '#e4d0b0', '#5a4430');
    g.strokeStyle = '#a08860';
    g.lineWidth = 6;
    g.strokeRect(30, 60, 196, 196);
    g.beginPath();
    g.moveTo(128, 60);
    g.lineTo(128, 256);
    g.moveTo(30, 120);
    g.lineTo(226, 120);
    g.stroke();
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#ffe0a0';
    m.fillRect(34, 64, 188, 190);
  },
  [TILE.WAREHOUSE](g, m, rng) {
    g.fillStyle = '#b9bdbf';
    g.fillRect(0, 0, S, S);
    for (let x = 0; x < S; x += 16) {
      g.fillStyle = x % 32 ? '#a9adb0' : '#c7cbcd';
      g.fillRect(x, 0, 10, S);
    }
    noiseFill(g, 0, 0, S, S, rng, 0.12, 1400);
    g.fillStyle = 'rgba(90,60,40,0.25)';
    g.fillRect(0, S - 40, S, 40);
    glassGradient(g, 40, 30, 176, 40, '#cfe2e8', '#45616c');
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#9aa';
    m.fillRect(42, 32, 172, 36);
  },
  [TILE.ROLLUP](g, m) {
    g.fillStyle = '#8f969c';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#c8ccd0';
    g.fillRect(24, 40, 208, 216);
    g.fillStyle = '#a4aab0';
    for (let y = 44; y < 256; y += 12) g.fillRect(24, y, 208, 5);
    g.fillStyle = '#f2c230';
    g.fillRect(14, 30, 10, 226);
    g.fillRect(232, 30, 10, 226);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
  },
  [TILE.SIDE](g, m, rng) {
    g.fillStyle = '#f1ece4';
    g.fillRect(0, 0, S, S);
    noiseFill(g, 0, 0, S, S, rng, 0.08);
    glassGradient(g, 96, 90, 64, 70, '#b5dbe8', '#335266');
    g.strokeStyle = '#fff';
    g.lineWidth = 4;
    g.strokeRect(96, 90, 64, 70);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#d0a870';
    m.fillRect(98, 92, 60, 66);
  },
  [TILE.PARKADE](g, m) {
    g.fillStyle = '#d4d1cb';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#26292e';
    g.fillRect(0, 60, S, 150);
    g.fillStyle = '#bdb9b1';
    g.fillRect(0, 200, S, 10);
    g.fillStyle = '#c9c5bd';
    g.fillRect(120, 60, 16, 150);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, 60, S, 20);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#5a5a40';
    m.fillRect(0, 64, S, 30);
  },
  [TILE.HOSPITAL](g, m, rng) {
    g.fillStyle = '#f9fbfc';
    g.fillRect(0, 0, S, S);
    noiseFill(g, 0, 0, S, S, rng, 0.04);
    g.fillStyle = '#2bb3a6';
    g.fillRect(0, 214, S, 16);
    glassGradient(g, 28, 60, 90, 120, '#bfe8f0', '#3c6478');
    glassGradient(g, 138, 60, 90, 120, '#bfe8f0', '#3c6478');
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#e0f0ff';
    m.fillRect(30, 62, 86, 116);
    m.fillRect(140, 62, 86, 116);
  },
  [TILE.ROOF](g, m, rng) {
    g.fillStyle = '#8f8c88';
    g.fillRect(0, 0, S, S);
    noiseFill(g, 0, 0, S, S, rng, 0.25, 3500);
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 2;
    for (let i = 0; i < S; i += 64) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, S);
      g.moveTo(0, i);
      g.lineTo(S, i);
      g.stroke();
    }
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
  },
  [TILE.BRICK](g, m, rng) {
    g.fillStyle = '#9c4b3c';
    g.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 16) {
      const off = (y / 16) % 2 ? 16 : 0;
      for (let x = -32; x < S; x += 32) {
        const v = 0.85 + rng.next() * 0.3;
        g.fillStyle = `rgb(${Math.floor(170 * v)},${Math.floor(82 * v)},${Math.floor(64 * v)})`;
        g.fillRect(x + off + 1, y + 1, 30, 14);
      }
    }
    g.fillStyle = '#e8dfd0';
    g.fillRect(58, 60, 140, 140);
    glassGradient(g, 66, 68, 124, 124, '#b0d0dc', '#2c4552');
    g.fillStyle = '#e8dfd0';
    g.fillRect(126, 68, 4, 124);
    g.fillRect(66, 128, 124, 4);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#f0b060';
    m.fillRect(68, 70, 120, 120);
  },
  [TILE.SHUTTER](g, m) {
    g.fillStyle = '#e6dccd';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#353a42';
    g.fillRect(0, 0, S, 40);
    glassGradient(g, 20, 60, 216, 196, '#d0e8f0', '#3a5868');
    g.fillStyle = '#9aa0a6';
    g.fillRect(20, 60, 216, 70);
    g.fillStyle = '#80868c';
    for (let y = 62; y < 130; y += 8) g.fillRect(20, y, 216, 3);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#ffe8b0';
    m.fillRect(22, 132, 212, 122);
  },
  [TILE.BAY](g, m) {
    g.fillStyle = '#16181c';
    g.fillRect(0, 0, S, S);
    const gr = g.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, '#2a2e36');
    gr.addColorStop(1, '#0c0d10');
    g.fillStyle = gr;
    g.fillRect(8, 8, S - 16, S - 8);
    m.fillStyle = '#000';
    m.fillRect(0, 0, S, S);
    m.fillStyle = '#304060';
    m.fillRect(8, 8, S - 16, 40);
  },
  ...TEHRAN_TILES(TILE, { S, glassGradient, noiseFill }),
};

/** The panes painted on each tile, in its own pixels: [x, y, width, height]. */
const PANES = {
  [TILE.GLASS]: [[6, 12, 118, 220], [132, 12, 118, 220]],
  [TILE.GLASS2]: [[4, 4, 248, 232]],
  [TILE.DECO]: [[55, 87, 146, 112]],
  [TILE.APART]: [[44, 54, 168, 104]],
  [TILE.OFFICE]: [[0, 74, 256, 112]],
  [TILE.STORE]: [[20, 68, 216, 182]],
  [TILE.LOBBY]: [[34, 64, 188, 190]],
  [TILE.WAREHOUSE]: [[42, 32, 172, 36]],
  [TILE.SIDE]: [[98, 92, 60, 66]],
  [TILE.HOSPITAL]: [[30, 62, 86, 116], [140, 62, 86, 116]],
  [TILE.BRICK]: [[68, 70, 120, 120]],
  [TILE.SHUTTER]: [[22, 132, 212, 122]],
  ...TEHRAN_PANES(TILE),
};

/** Is there glass at (u, v) of a facade tile (0..1, v from the bottom up)? */
export function windowAt(tile, u, v) {
  const x = u * S;
  const y = (1 - v) * S;
  return !!PANES[tile]?.some((p) => x >= p[0] && x <= p[0] + p[2] && y >= p[1] && y <= p[1] + p[3]);
}

/** Runs `draw(tile, column, row)` for every tile, clipped to its square in each of the canvases. */
function eachTile(list, draw) {
  for (let t = 0; t < COLS * ROWS; t++) {
    for (const [g, k] of list) {
      g.save();
      g.setTransform(k, 0, 0, k, (t % COLS) * S * k, Math.floor(t / COLS) * S * k);
      g.beginPath();
      g.rect(0, 0, S, S);
      g.clip();
    }
    draw(t, t % COLS, Math.floor(t / COLS));
    for (const [g] of list) g.restore();
  }
}

/**
 * The faces of the houses. map: their colours, `fine` times as sharp, packed the way this graphics
 * chip likes it (`pack`, see core/TexPack.js). wall: at half that size the relief (red, green: the
 * slope along u and v), how much light comes out at night (blue; above 0.75 there is a pane) and
 * the openings in the wall (alpha).
 */
export function createFacadeAtlas({ fine = 1, pack = null } = {}) {
  const color = canvas(COLS * S * fine, ROWS * S * fine);
  const N = (S * fine) / 2; // points of the relief for each tile
  const k = N / S;
  const small = () => canvas(COLS * N, ROWS * N).getContext('2d', { willReadFrequently: true });
  const g = color.getContext('2d', { willReadFrequently: true });
  const [m, hole, pane, half] = [small(), small(), small(), small()];
  const rng = new RNG(42);
  const seen = [];
  eachTile([[g, fine], [m, k], [hole, k], [pane, k]], (t) => {
    TILE_DRAW[t](g, m, rng);
    const st = new Stencil(hole, false);
    TILE_DRAW[t](st, new Stencil(hole, false), new RNG(1));
    TILE_DRAW[t](new Stencil(pane, true), new Stencil(pane, false), new RNG(1));
    seen.push(st.found);
  });
  half.drawImage(color, 0, 0, COLS * N, ROWS * N);
  const W = COLS * N;
  const [cp, mp, hp, pp] = [half, m, hole, pane].map((c) => c.getImageData(0, 0, W, ROWS * N).data);
  const out = new Uint8Array(W * ROWS * N * 4);
  const H = new Float32Array(N * N);
  for (let t = 0; t < COLS * ROWS; t++) {
    const x0 = (t % COLS) * N;
    const y0 = Math.floor(t / COLS) * N;
    const at = (x, y) => (x0 + x + (y0 + y) * W) * 4;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = at(x, y);
        const lum = (cp[i] * 0.3 + cp[i + 1] * 0.59 + cp[i + 2] * 0.11) / 255;
        // What is painted dark (joints, shadows, gaps) lies deep; panes are flat and lie in a hole.
        H[x + y * N] = lum * (1 - pp[i] / 255) * 0.8 - (hp[i] / 255) * 0.35;
      }
    }
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = at(x, y);
        const o = (x0 + x + (ROWS * N - 1 - y0 - y) * W) * 4; // (rows from the bottom up)
        const r = H[((x + 1) % N) + y * N] - H[((x + N - 1) % N) + y * N];
        const u = H[x + ((y + N - 1) % N) * N] - H[x + ((y + 1) % N) * N];
        const s = 1.5 * fine;
        const l = 1 / Math.sqrt((r * r + u * u) * s * s + 1);
        out[o] = 127.5 - r * s * l * 127;
        out[o + 1] = 127.5 - u * s * l * 127;
        out[o + 2] = seen[t] ? pp[i] : mp[i] * 0.62;
        out[o + 3] = hp[i];
      }
    }
  }
  const wall = new THREE.DataTexture(out, W, ROWS * N);
  wall.magFilter = THREE.LinearFilter;
  wall.minFilter = THREE.LinearMipmapLinearFilter;
  wall.generateMipmaps = true;
  wall.anisotropy = 4;
  wall.needsUpdate = true;
  return { map: pack ? packedTexture(color, pack) : toTexture(color), wall };
}

/** All the signs of the town in one texture (Signs.js). */
export const createSignAtlas = () => toTexture(paintSigns());

// ---- Ground textures ------------------------------------------------------------------------

/**
 * Leaves, one over the other: how bright each one is (red) and how high it lies (green: where a
 * crown thins out towards its edge the low ones go first).
 */
export function createLeafTexture() {
  const N = 256;
  const c = canvas(N, N);
  const g = c.getContext('2d');
  const rng = new RNG(19);
  g.fillStyle = 'rgb(70,0,0)';
  g.fillRect(0, 0, N, N);
  const count = 620;
  for (let i = 0; i < count; i++) {
    const h = (i + 1) / count;
    const x = rng.next() * N;
    const y = rng.next() * N;
    const a = rng.next() * Math.PI * 2;
    const l = 9 + rng.next() * 6;
    const tone = Math.round(85 + 60 * h + rng.next() * 95);
    g.fillStyle = `rgb(${Math.min(255, tone)},${Math.round(40 + 215 * h)},0)`;
    for (const ox of [-N, 0, N]) {
      for (const oy of [-N, 0, N]) {
        if (x + ox < -20 || x + ox > N + 20 || y + oy < -20 || y + oy > N + 20) continue;
        g.beginPath();
        g.ellipse(x + ox, y + oy, l, l * 0.46, a, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return toTexture(c, { repeat: true });
}

export function createDetailTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const img = g.createImageData(256, 256);
  const rng = new RNG(7);
  for (let i = 0; i < 256 * 256; i++) {
    const v = 215 + rng.next() * 40;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  // soft blotches (drawn on all sides, so that the texture tiles) and cracks
  for (let i = 0; i < 46; i++) {
    const r = 14 + rng.next() * 40;
    const [x, y, k] = [rng.next() * 256, rng.next() * 256, 0.03 + rng.next() * 0.05];
    const tone = rng.next() < 0.65 ? '0,0,0' : '255,255,255';
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        const q = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        q.addColorStop(0, `rgba(${tone},${k})`);
        q.addColorStop(1, `rgba(${tone},0)`);
        g.fillStyle = q;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  g.strokeStyle = 'rgba(0,0,0,0.12)';
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    let x = rng.next() * 256;
    let y = rng.next() * 256;
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (rng.next() - 0.5) * 30;
      y += (rng.next() - 0.5) * 30;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return toTexture(c, { repeat: true, srgb: true });
}

/**
 * Road surface, tiling. Red: the stones in the asphalt (one tile = 1.7 m); green: patches and stains,
 * blue: cracks sealed with tar (these two are looked up a dozen times as large).
 */
export function createRoadTexture() {
  const N = 512;
  const data = new Uint8Array(N * N * 4);
  const rng = new RNG(77);
  // Stones: the distance to the nearest of many scattered points, each with its own brightness.
  const M = 100;
  const cell = N / M;
  const px = new Float32Array(M * M);
  const py = new Float32Array(M * M);
  const tone = new Float32Array(M * M);
  for (let i = 0; i < M * M; i++) {
    px[i] = ((i % M) + rng.next()) * cell;
    py[i] = (Math.floor(i / M) + rng.next()) * cell;
    tone[i] = rng.next() ** 1.6;
  }
  const wrap = (d) => (d > N / 2 ? d - N : d < -N / 2 ? d + N : d);
  // Smooth noise that tiles.
  const layer = (n) => ({ n, v: Float32Array.from({ length: n * n }, () => rng.next()) });
  const at = ({ n, v }, x, y) => {
    const X = (x / N) * n;
    const Y = (y / N) * n;
    const i = Math.floor(X);
    const j = Math.floor(Y);
    const f = X - i;
    const g = Y - j;
    const u = f * f * (3 - 2 * f);
    const w = g * g * (3 - 2 * g);
    const p = (a, b) => v[(a % n) + (b % n) * n];
    return (p(i, j) * (1 - u) + p(i + 1, j) * u) * (1 - w) + (p(i, j + 1) * (1 - u) + p(i + 1, j + 1) * u) * w;
  };
  const L = [4, 9, 21, 48].map(layer);
  const K = [5, 11, 34].map(layer);
  const where = layer(3);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const ci = Math.floor(x / cell);
      const cj = Math.floor(y / cell);
      let d1 = 1e9;
      let t = 0;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const k = ((ci + a + M) % M) + ((cj + b + M) % M) * M;
          const dx = wrap(px[k] - x);
          const dy = wrap(py[k] - y);
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d1 = d;
            t = tone[k];
          }
        }
      }
      const r = Math.sqrt(d1) / cell;
      const stone = r < 0.55 ? 0.34 + 0.6 * t * (1 - r * 0.7) : 0.22;
      const patch = at(L[0], x, y) * 0.42 + at(L[1], x, y) * 0.28 + at(L[2], x, y) * 0.18 + at(L[3], x, y) * 0.12;
      // A crack runs where a noise crosses its middle; only in some places.
      const c = Math.abs(at(K[0], x, y) * 0.62 + at(K[1], x, y) * 0.28 + at(K[2], x, y) * 0.1 - 0.5);
      const some = Math.min(1, Math.max(0, (at(where, x, y) - 0.5) * 6));
      const i = (x + y * N) * 4;
      data[i] = 255 * stone;
      data[i + 1] = 255 * Math.min(1, Math.max(0, (patch - 0.5) * 1.9 + 0.5));
      data[i + 2] = 255 * Math.max(0, 1 - c / 0.0065) * some;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cement tiles of the pavements, 40 cm a side, ten to a picture of 4 m: most with sixteen little
 * squares pressed into them, a few smooth. Returns the picture and its heights for the relief.
 */
export function createPaverTexture() {
  const N = 512;
  const c = canvas(N, N);
  const g = c.getContext('2d');
  const img = g.createImageData(N, N);
  const h = new Float32Array(N * N);
  const rng = new RNG(9);
  const M = 10;
  const kind = Array.from({ length: M * M }, () => [rng.next(), 0.93 + rng.next() * 0.1, (rng.next() - 0.5) * 0.1, (rng.next() - 0.5) * 0.1]);
  const speck = Float32Array.from({ length: N * N }, () => rng.next());
  const groove = (t, w) => Math.max(0, 1 - Math.min(t, 1 - t) / w);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x / N) * M;
      const v = (y / N) * M;
      const [k, tone, lx, ly] = kind[Math.floor(u) + Math.floor(v) * M];
      const [a, b] = [u % 1, v % 1];
      const joint = Math.min(1, Math.max(groove(a, 0.035), groove(b, 0.035)) * 1.6);
      const cut = k < 0.86 ? Math.max(groove((a * 4) % 1, 0.13), groove((b * 4) % 1, 0.13)) : 0;
      const i = x + y * N;
      const s = speck[i];
      h[i] = 0.75 + (a - 0.5) * lx + (b - 0.5) * ly - joint * 0.6 - cut * 0.26 + (s - 0.5) * 0.06;
      const l = 236 * tone * (1 - joint * 0.5) * (1 - cut * 0.17) * (0.94 + s * 0.1);
      img.data.set([l, l * 0.985, l * 0.95, 255], i * 4);
    }
  }
  g.putImageData(img, 0, 0);
  // (The rows of the relief run from the bottom up, as those of the picture will.)
  const up = new Float32Array(N * N);
  for (let y = 0; y < N; y++) up.set(h.subarray(y * N, (y + 1) * N), (N - 1 - y) * N);
  return { map: toTexture(c, { repeat: true }), height: { N, h: up } };
}

/** White marble cladding: big slabs with fine joints and faint veins (one tile = 4 m). */
export function createMarbleTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const rng = new RNG(45);
  for (let y = 0; y < 4; y++) {
    for (let x = -1; x < 2; x++) {
      const v = 232 + rng.next() * 20;
      g.fillStyle = `rgb(${v | 0},${(v - 1) | 0},${(v - 5) | 0})`;
      g.fillRect(x * 128 + (y % 2) * 64, y * 64, 128, 64);
    }
  }
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(120,124,130,${0.05 + rng.next() * 0.09})`;
    g.lineWidth = 0.6 + rng.next();
    let x = rng.next() * 256;
    let y = rng.next() * 256;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) g.lineTo((x += 6 + rng.next() * 22), (y += (rng.next() - 0.4) * 26));
    g.stroke();
  }
  g.fillStyle = 'rgba(96,92,84,0.42)';
  for (let y = 0; y < 4; y++) {
    g.fillRect(0, y * 64, 256, 1.6);
    for (let x = 0; x < 2; x++) g.fillRect(x * 128 + (y % 2) * 64, y * 64, 1.4, 64);
  }
  return toTexture(c, { repeat: true });
}

export function createGlowTexture() {
  const c = canvas(128, 128);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return toTexture(c, { srgb: false });
}

/** One puff of smoke: a heap of soft lumps with ragged edges. */
export function createSmokeTexture() {
  const N = 128;
  const c = canvas(N, N);
  const g = c.getContext('2d');
  const rng = new RNG(23);
  const lump = (x, y, r, a) => {
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(255,255,255,${a})`);
    q.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
    q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  lump(N / 2, N / 2, N * 0.44, 0.42);
  for (let i = 0; i < 26; i++) {
    const a = rng.next() * Math.PI * 2;
    const d = Math.sqrt(rng.next()) * N * 0.27;
    const r = N * (0.08 + rng.next() * 0.13);
    lump(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, r, 0.16 + rng.next() * 0.2);
  }
  // A few holes, so that it is not one even disc.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) {
    const a = rng.next() * Math.PI * 2;
    const d = (0.1 + rng.next() * 0.28) * N;
    lump(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, N * (0.06 + rng.next() * 0.09), 0.4);
  }
  return toTexture(c, { srgb: false });
}
