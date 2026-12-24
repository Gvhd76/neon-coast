import { SHOPS, STREETS, PLACES, GAME } from '../config/names.js';

// Every sign in town, painted once into a single texture. The words come from config/names.js; here
// are only the colours, what kind of shop hangs under each sign, and the packing. Canvas text joins
// and orders Persian letters correctly by itself (which TextGeometry does not).

/** id: [lettering, board]. Without a board the letters are a neon tube on black. */
const STYLES = {
  coral: ['#ff6f91'],
  flamingo: ['#ff4fa3'],
  palmmotel: ['#3ff2c8'],
  starlite: ['#ffd166'],
  tides: ['#55c8ff'],
  ocean: ['#7cf7ff'],
  home: ['#ffffff', '#23873f'],
  mart: ['#ffde3b', '#c3262e'],
  fuel: ['#ffffff', '#0f7d74'],
  customs: ['#ffb23f', '#20242c'],
  police: ['#ffffff', '#1b3d8f'],
  hospital: ['#ffffff', '#d63c3c'],
  arms: ['#ffd9a0', '#2a2118'],
  threads: ['#c9a2ff', '#1a1226'],
  motors: ['#22e0ff', '#0e1622'],
  deliver: ['#ffffff', '#e05a1a'],
  parking: ['#ffffff', '#2257c5'],
  nan2: ['#fff0cf', '#7c4a1a'],
  super2: ['#ffffff', '#1f5fa8'],
  diner: ['#ff8a3d'],
  pizza: ['#ffffff', '#b3332c'],
  tacos: ['#ffe066', '#23583a'],
  bar: ['#ffb36b'],
  cafe: ['#ffe3b0', '#3a2418'],
  mive1: ['#ffffff', '#a81f3c'],
  mive2: ['#143d1d', '#a9dc6a'],
  tamir2: ['#ffffff', '#1d3f73'],
  surf: ['#3ff2c8', '#0d3140'],
  arcade: ['#4dffb8'],
  gym: ['#ff5a4a', '#17181c'],
  laundry: ['#ffffff', '#3c8fc4'],
  books: ['#f3e6c8', '#4a3322'],
  records: ['#ff77e9'],
  bank: ['#f4f1e0', '#244233'],
  cinema: ['#ffe066', '#401018'],
  fa_kabab: ['#ffe08a', '#8c1f1a'],
  fa_nan: ['#5a3410', '#f0cf8a'],
  fa_shirini: ['#ffffff', '#c2417c'],
  fa_super: ['#ffffff', '#1d7a3e'],
  fa_daru: ['#0f7d5a', '#f2f7f4'],
  fa_ketab: ['#f3e6c8', '#3a2c5a'],
  fa_mobile: ['#ffffff', '#1c5fd0'],
  fa_pushak: ['#ffd9ec', '#2b1a33'],
  fa_farsh: ['#ffd27a', '#7a1631'],
  fa_chai: ['#ffe9c4', '#1f4a3c'],
  fa_bastani: ['#0d5a86', '#bfeaf7'],
  fa_ajil: ['#fff3d6', '#7a4a1c'],
  fa_gol: ['#ffffff', '#d1365a'],
  fa_eynak: ['#22303c', '#e8edf2'],
  fa_khoshk: ['#ffffff', '#2b86b8'],
  fa_tamir: ['#ffd23f', '#23272e'],
  fa_bank: ['#ffffff', '#0f4f6b'],
  fa_cinema: ['#ff6fae'],
  fa_hotel: ['#7cf7ff'],
  fa_tala: ['#ffdf70', '#1b1b20'],
  fa_abzar: ['#ffffff', '#d8641a'],
  fa_amlak: ['#1d2b45', '#f7d64a'],
  fa_resto: ['#fff1cf', '#5a1b22'],
  fa_piraye: ['#e9f4ff', '#40356b'],
  fa_kebab2: ['#ff9d5c'],
  dakke: ['#ffffff', '#1f6f8f'],
  cola: ['#ffffff', '#d8213b'],
  fm: ['#ffd166', '#18162a'],
  vortex: ['#22e0ff', '#101820'],
  pier: ['#ff9a3d'],
  lifeguard: ['#ffffff', '#e23b3b'],
  fa_bus: ['#ffffff', '#1f62c9'],
  fa_taxi: ['#1a1a1a', '#ffcf1f'],
  fa_azadi: ['#ffffff', '#16613a'],
};

/** What stands in front of the shop under a sign (see StreetLife.js). */
export const SHOP_KIND = {
  fa_nan: 'bakery',
  nan2: 'bakery',
  mart: 'kebab',
  fa_super: 'market',
  super2: 'market',
  diner: 'kebab',
  fa_kabab: 'kebab',
  fa_kebab2: 'kebab',
  bar: 'teahouse',
  fa_chai: 'teahouse',
  mive1: 'fruit',
  mive2: 'fruit',
  fa_tamir: 'repair',
  tamir2: 'repair',
  fa_gol: 'flowers',
  fa_farsh: 'rugs',
};

/** Ordinary shops, by part of town. A sign listed twice turns up twice as often. */
export const CITY_SHOPS = ['nan2', 'super2', 'mive1', 'diner', 'bar', 'tamir2', 'mive2', 'nan2', 'fa_kabab', 'surf', 'pizza', 'arcade', 'laundry', 'cafe', 'books', 'records', 'gym', 'tacos', 'bank', 'cinema', 'fa_super', 'fa_chai', 'fa_gol', 'fa_tamir'];
export const TEHRAN_SHOPS = [
  'fa_nan', 'fa_nan', 'nan2', 'fa_super', 'super2', 'fa_kabab', 'fa_kebab2', 'fa_chai', 'fa_chai', 'mive1', 'mive2', 'mive2', 'fa_tamir', 'tamir2',
  'fa_shirini', 'fa_daru', 'fa_ketab', 'fa_mobile', 'fa_pushak', 'fa_farsh', 'fa_bastani', 'fa_ajil', 'fa_gol', 'fa_eynak', 'fa_khoshk', 'fa_tala', 'fa_abzar', 'fa_amlak', 'fa_resto', 'fa_piraye',
];

/** Overhead direction signs: rows of [arrow, place]. Where each one stands is in StreetLife.js. */
export const GUIDES = {
  enqelabEast: [['up', 'circle'], ['up', 'square'], ['left', 'downtown']],
  circleEast: [['up', 'square'], ['left', 'police'], ['right', 'hospital']],
  squareEast: [['up', 'square'], ['left', 'north'], ['right', 'south']],
  enqelabWest: [['up', 'circle'], ['up', 'beach'], ['left', 'hospital']],
  circleWest: [['up', 'beach'], ['right', 'downtown'], ['left', 'apartments']],
  valiasrSouth: [['up', 'circle'], ['up', 'park'], ['right', 'pier']],
  valiasrNorth: [['up', 'circle'], ['up', 'north'], ['right', 'square']],
  baharNorth: [['up', 'tehran'], ['right', 'square'], ['left', 'circle']],
  baharSouth: [['up', 'south'], ['left', 'square'], ['right', 'circle']],
  saheliSouth: [['up', 'pier'], ['left', 'circle'], ['up', 'beach']],
  forestEast: [['up', 'forest'], ['up', 'lookout']],
  forestSouth: [['up', 'forest'], ['up', 'mountains']],
};

/** Places the signposts in the forest point to. */
export const WAYS = ['camp', 'hut', 'graves', 'cave', 'spring', 'plane'];

const FONT = 'Vazirmatn, Tahoma, sans-serif';
const HEAVY = '"Vazirmatn Heavy", Vazirmatn, Tahoma, sans-serif';
const WIDTH = 2048;
const RECTS = new Map(); // id -> { x, y, w, h } in the texture
let height = 1;

function arrow(g, x, y, s, dir) {
  g.save();
  g.translate(x, y);
  g.rotate(dir === 'left' ? -Math.PI / 2 : dir === 'right' ? Math.PI / 2 : 0);
  g.beginPath();
  g.moveTo(0, -s);
  g.lineTo(s * 0.72, -s * 0.18);
  g.lineTo(s * 0.24, -s * 0.18);
  g.lineTo(s * 0.24, s * 0.9);
  g.lineTo(-s * 0.24, s * 0.9);
  g.lineTo(-s * 0.24, -s * 0.18);
  g.lineTo(-s * 0.72, -s * 0.18);
  g.closePath();
  g.fill();
  g.restore();
}

/** Everything to paint: { id, w, h, draw(g) } with the origin at its own top left corner. */
function items(measure) {
  const out = [];
  const add = (id, w, h, draw) => out.push({ id, w: Math.ceil(w), h, draw });
  const board = (id, text, fg, bg) => {
    const font = bg ? `700 38px ${FONT}` : `40px ${HEAVY}`;
    const w = Math.min(500, measure(text, font) + 34);
    add(id, w, 64, (g) => {
      g.fillStyle = bg || '#0d0d14';
      g.fillRect(0, 0, w, 64);
      if (bg) {
        g.strokeStyle = fg;
        g.globalAlpha = 0.35;
        g.lineWidth = 2;
        g.strokeRect(4, 4, w - 8, 56);
        g.globalAlpha = 1;
      }
      g.font = font;
      g.fillStyle = fg;
      g.shadowColor = fg;
      g.shadowBlur = bg ? 3 : 16;
      g.fillText(text, w / 2, 33, w - 20);
      g.shadowBlur = 0;
      if (!bg) {
        g.fillStyle = 'rgba(255,255,255,0.42)';
        g.fillText(text, w / 2, 33, w - 20);
      }
    });
  };
  for (const id in STYLES) board(id, SHOPS[id], ...STYLES[id]);
  board('neoncoast', GAME.title, '#ff4f81');
  // Street name plates: white on blue.
  for (const id in STREETS) {
    const font = `700 30px ${FONT}`;
    const w = measure(STREETS[id], font) + 34;
    add(`st_${id}`, w, 48, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, 48);
      g.fillStyle = '#1450a0';
      g.fillRect(3, 3, w - 6, 42);
      g.font = font;
      g.fillStyle = '#ffffff';
      g.fillText(STREETS[id], w / 2, 25);
    });
  }
  // Over the gates of the forest: carved, cream on wood.
  add('gate_forest', 420, 72, (g) => {
    g.fillStyle = '#6b4a30';
    g.fillRect(0, 0, 420, 72);
    g.strokeStyle = 'rgba(243, 230, 200, 0.55)';
    g.lineWidth = 2;
    g.strokeRect(5, 5, 410, 62);
    g.font = `40px ${HEAVY}`;
    g.fillStyle = '#f3e6c8';
    g.fillText(PLACES.forest, 210, 38, 380);
  });
  // On the signposts at the tracks: cream on planks.
  for (const id of WAYS) {
    const font = `700 34px ${FONT}`;
    const w = measure(PLACES[id], font) + 36;
    add(`way_${id}`, w, 56, (g) => {
      g.fillStyle = '#6b4a30';
      g.fillRect(0, 0, w, 56);
      g.fillStyle = 'rgba(40, 24, 12, 0.35)';
      for (let k = 0; k < 4; k++) g.fillRect(0, 9 + k * 13, w, 1.5);
      g.font = font;
      g.fillStyle = '#f3e6c8';
      g.fillText(PLACES[id], w / 2, 30, w - 14);
    });
  }
  // Direction signs: white on green.
  for (const id in GUIDES) {
    const rows = GUIDES[id];
    const h = rows.length * 58 + 12;
    add(`to_${id}`, 380, h, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 380, h);
      g.fillStyle = '#0b6b3f';
      g.fillRect(4, 4, 372, h - 8);
      g.fillStyle = '#ffffff';
      rows.forEach(([dir, place], i) => {
        const y = 6 + 58 * i + 29;
        if (i) g.fillRect(14, y - 30, 352, 1.5);
        // The arrow sits on the side it points to; straight on goes to the right, where reading starts.
        const ax = dir === 'left' ? 38 : 342;
        arrow(g, ax, y, 19, dir);
        g.font = `700 32px ${FONT}`;
        g.fillText(PLACES[place], dir === 'left' ? 214 : 166, y + 2, 270);
      });
    });
  }
  return out;
}

/** Paint all signs into one canvas. Call it once the fonts are loaded, before the city is built. */
export function paintSigns() {
  const c = document.createElement('canvas');
  let g = c.getContext('2d');
  const list = items((text, font) => {
    g.font = font;
    return g.measureText(text).width;
  });
  // Shelves, tallest first.
  list.sort((a, b) => b.h - a.h);
  let x = 0;
  let y = 0;
  let row = 0;
  for (const it of list) {
    if (x + it.w + 4 > WIDTH) {
      x = 0;
      y += row;
      row = 0;
    }
    RECTS.set(it.id, { x: x + 2, y: y + 2, w: it.w, h: it.h });
    x += it.w + 4;
    row = Math.max(row, it.h + 4);
  }
  height = Math.ceil((y + row) / 64) * 64;
  c.width = WIDTH;
  c.height = height;
  g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, WIDTH, height);
  for (const it of list) {
    const r = RECTS.get(it.id);
    g.save();
    g.translate(r.x, r.y);
    g.beginPath();
    g.rect(0, 0, it.w, it.h);
    g.clip();
    g.direction = 'rtl';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    it.draw(g);
    g.restore();
  }
  return c;
}

/** Where a sign lies in the texture: { u0, u1, v0, v1, aspect }. */
export function signUV(id) {
  const r = RECTS.get(id) || { x: 0, y: 0, w: 6, h: 1 };
  return { u0: (r.x + 0.5) / WIDTH, u1: (r.x + r.w - 0.5) / WIDTH, v0: 1 - (r.y + r.h - 0.5) / height, v1: 1 - (r.y + 0.5) / height, aspect: r.w / r.h };
}

/** Every text on the signs (for the tests). */
export const signTexts = () => [['gate_forest', PLACES.forest], ...WAYS.map((id) => [`way_${id}`, PLACES[id]]), ...Object.keys(STYLES).map((id) => [id, SHOPS[id]]), ...Object.entries(STREETS), ...Object.values(GUIDES).flatMap((rows) => rows.map(([, p]) => [p, PLACES[p]]))];
