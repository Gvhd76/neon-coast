import * as THREE from 'three';
import { RNG } from '../core/math.js';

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
};

const ATLAS = 1024;
const S = 256;

export function atlasRect(tile) {
  const cx = tile % 4;
  const cy = Math.floor(tile / 4);
  const m = 3 / ATLAS;
  return [cx / 4 + m, 1 - (cy + 1) / 4 + m, 1 / 4 - 2 * m, 1 / 4 - 2 * m];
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

function glassGradient(g, x, y, w, h, top = '#9fd3ea', bottom = '#24506a') {
  const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h);
  gr.addColorStop(0, top);
  gr.addColorStop(0.55, bottom);
  gr.addColorStop(1, '#1a3346');
  g.fillStyle = gr;
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.moveTo(x + w * 0.15, y);
  g.lineTo(x + w * 0.35, y);
  g.lineTo(x + w * 0.05, y + h);
  g.lineTo(x - w * 0.15, y + h);
  g.closePath();
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fill();
  g.restore();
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
};

export function createFacadeAtlas() {
  const color = canvas(ATLAS, ATLAS);
  const mask = canvas(ATLAS, ATLAS);
  const g = color.getContext('2d');
  const m = mask.getContext('2d');
  const rng = new RNG(42);
  for (let t = 0; t < 16; t++) {
    const x = (t % 4) * S;
    const y = Math.floor(t / 4) * S;
    g.save();
    m.save();
    g.translate(x, y);
    m.translate(x, y);
    g.beginPath();
    g.rect(0, 0, S, S);
    g.clip();
    m.beginPath();
    m.rect(0, 0, S, S);
    m.clip();
    TILE_DRAW[t](g, m, rng);
    g.restore();
    m.restore();
  }
  return { map: toTexture(color), emissive: toTexture(mask, { srgb: false }) };
}

// ---- Sign atlas -----------------------------------------------------------------------------

export const SIGNS = [
  { id: 'coral', text: 'CORAL HOTEL', fg: '#ff6f91', style: 'script' },
  { id: 'flamingo', text: 'FLAMINGO', fg: '#ff4fa3', style: 'script' },
  { id: 'palmmotel', text: 'PALM MOTEL', fg: '#3ff2c8', style: 'block' },
  { id: 'starlite', text: 'STARLITE', fg: '#ffd166', style: 'script' },
  { id: 'tides', text: 'TIDES INN', fg: '#55c8ff', style: 'block' },
  { id: 'mart', text: '24/7 MART', fg: '#ffde3b', style: 'block', bg: '#c3262e' },
  { id: 'fuel', text: 'COAST FUEL', fg: '#ffffff', style: 'block', bg: '#0f7d74' },
  { id: 'customs', text: 'COAST CUSTOMS', fg: '#ffb23f', style: 'block', bg: '#20242c' },
  { id: 'police', text: 'POLICE', fg: '#ffffff', style: 'block', bg: '#1b3d8f' },
  { id: 'hospital', text: 'MERCY GENERAL', fg: '#ffffff', style: 'block', bg: '#d63c3c' },
  { id: 'diner', text: 'SUNSET DINER', fg: '#ff8a3d', style: 'script' },
  { id: 'bar', text: 'NEON BAR', fg: '#b16cff', style: 'script' },
  { id: 'surf', text: 'SURF SHOP', fg: '#3ff2c8', style: 'block' },
  { id: 'pizza', text: 'PIZZA', fg: '#ff5d5d', style: 'script' },
  { id: 'arcade', text: 'ARCADE', fg: '#4dffb8', style: 'block' },
  { id: 'neoncoast', text: 'NEON COAST', fg: '#ff4f81', style: 'script' },
  { id: 'parking', text: 'P  PARKING', fg: '#ffffff', style: 'block', bg: '#2257c5' },
  { id: 'fm', text: 'NEON FM 101.5', fg: '#ffd166', style: 'block', bg: '#18162a' },
  { id: 'cola', text: 'CORAL COLA', fg: '#ffffff', style: 'script', bg: '#d8213b' },
  { id: 'vortex', text: 'VORTEX MOTORS', fg: '#22e0ff', style: 'block', bg: '#101820' },
  { id: 'pier', text: 'SUNSET PIER', fg: '#ff9a3d', style: 'script' },
  { id: 'tacos', text: 'TACOS', fg: '#ffd23f', style: 'script' },
  { id: 'gym', text: 'IRON GYM', fg: '#ff3d3d', style: 'block' },
  { id: 'laundry', text: 'LAUNDRY', fg: '#7fd4ff', style: 'block' },
  { id: 'ocean', text: 'OCEAN VIEW', fg: '#7cf7ff', style: 'script' },
  { id: 'cafe', text: 'CAFE LUNA', fg: '#ffcf8a', style: 'script' },
  { id: 'books', text: 'BOOKS', fg: '#e8e0ff', style: 'block' },
  { id: 'records', text: 'RECORDS', fg: '#ff77e9', style: 'script' },
  { id: 'bank', text: 'COAST BANK', fg: '#f4f1e0', style: 'block', bg: '#244233' },
  { id: 'cinema', text: 'CINEMA', fg: '#ffe066', style: 'block', bg: '#401018' },
  { id: 'deliver', text: 'PARCEL DEPOT', fg: '#ffffff', style: 'block', bg: '#e05a1a' },
  { id: 'lifeguard', text: 'LIFEGUARD', fg: '#ffffff', style: 'block', bg: '#e23b3b' },
  { id: 'arms', text: 'NEON ARMS', fg: '#ff3d8b', style: 'block', bg: '#14101c' },
  { id: 'threads', text: 'COAST THREADS', fg: '#c9a2ff', style: 'script', bg: '#1a1226' },
  { id: 'motors', text: 'COAST MOTORS', fg: '#22e0ff', style: 'block', bg: '#0e1622' },
  // Made-up shops of the district «تهران».
  { id: 'fa_kabab', text: 'کبابی آفتاب', fg: '#ffe08a', style: 'fa', bg: '#8c1f1a' },
  { id: 'fa_nan', text: 'نان سنگک گندم', fg: '#5a3410', style: 'fa', bg: '#f0cf8a' },
  { id: 'fa_shirini', text: 'قنادی شیرین‌کام', fg: '#ffffff', style: 'fa', bg: '#c2417c' },
  { id: 'fa_super', text: 'سوپرمارکت ارکیده', fg: '#ffffff', style: 'fa', bg: '#1d7a3e' },
  { id: 'fa_daru', text: 'داروخانهٔ نسیم', fg: '#0f7d5a', style: 'fa', bg: '#f2f7f4' },
  { id: 'fa_ketab', text: 'کتاب‌فروشی برگ', fg: '#f3e6c8', style: 'fa', bg: '#3a2c5a' },
  { id: 'fa_mobile', text: 'موبایل ستاره', fg: '#ffffff', style: 'fa', bg: '#1c5fd0' },
  { id: 'fa_pushak', text: 'پوشاک پرنیان', fg: '#ffd9ec', style: 'fa', bg: '#2b1a33' },
  { id: 'fa_farsh', text: 'فرش ترنج', fg: '#ffd27a', style: 'fa', bg: '#7a1631' },
  { id: 'fa_chai', text: 'چای‌خانهٔ سرو', fg: '#ffe9c4', style: 'fa', bg: '#1f4a3c' },
  { id: 'fa_bastani', text: 'بستنی برفک', fg: '#0d5a86', style: 'fa', bg: '#bfeaf7' },
  { id: 'fa_ajil', text: 'آجیل باران', fg: '#fff3d6', style: 'fa', bg: '#7a4a1c' },
  { id: 'fa_gol', text: 'گل‌فروشی لاله', fg: '#ffffff', style: 'fa', bg: '#d1365a' },
  { id: 'fa_eynak', text: 'عینک دیدار', fg: '#22303c', style: 'fa', bg: '#e8edf2' },
  { id: 'fa_khoshk', text: 'خشک‌شویی پاکیزه', fg: '#ffffff', style: 'fa', bg: '#2b86b8' },
  { id: 'fa_tamir', text: 'تعمیرگاه چرخ', fg: '#ffd23f', style: 'fa', bg: '#23272e' },
  { id: 'fa_bank', text: 'بانک سپیدار', fg: '#ffffff', style: 'fa', bg: '#0f4f6b' },
  { id: 'fa_cinema', text: 'سینما رؤیا', fg: '#ff6fae', style: 'fa' },
  { id: 'fa_hotel', text: 'هتل شب‌بو', fg: '#7cf7ff', style: 'fa' },
  { id: 'fa_tala', text: 'طلای نگین', fg: '#ffdf70', style: 'fa', bg: '#1b1b20' },
  { id: 'fa_abzar', text: 'ابزار آهنگر', fg: '#ffffff', style: 'fa', bg: '#d8641a' },
  { id: 'fa_amlak', text: 'املاک آشیانه', fg: '#1d2b45', style: 'fa', bg: '#f7d64a' },
  { id: 'fa_resto', text: 'رستوران هفت‌سین', fg: '#fff1cf', style: 'fa', bg: '#5a1b22' },
  { id: 'fa_piraye', text: 'آرایشگاه آینه', fg: '#e9f4ff', style: 'fa', bg: '#40356b' },
  { id: 'fa_bus', text: 'ایستگاه اتوبوس', fg: '#ffffff', style: 'fa', bg: '#1f62c9' },
  { id: 'fa_taxi', text: 'ایستگاه تاکسی', fg: '#1a1a1a', style: 'fa', bg: '#ffcf1f' },
  { id: 'fa_azadi', text: 'میدان آزادی', fg: '#ffffff', style: 'fa', bg: '#16613a' },
  { id: 'fa_kebab2', text: 'جگرکی شب', fg: '#ff9d5c', style: 'fa' },
];

/** Signs for ordinary shop fronts in Tehran. */
export const FA_SHOPS = SIGNS.filter((s) => s.style === 'fa' && !['fa_bus', 'fa_taxi', 'fa_azadi', 'fa_cinema', 'fa_hotel', 'fa_bank'].includes(s.id)).map((s) => s.id);

const SIGN_W = 512;
const SIGN_H = 64;
const ATLAS_H = 2048; // 2 columns x 32 rows of signs
const SIGN_INDEX = new Map(SIGNS.map((s, i) => [s.id, i]));

export function signRect(id) {
  const i = SIGN_INDEX.get(id) ?? 0;
  const cx = i % 2;
  const cy = Math.floor(i / 2);
  const m = 1 / 1024;
  const mv = 1 / ATLAS_H;
  return { u0: (cx * SIGN_W) / 1024 + m, v0: 1 - ((cy + 1) * SIGN_H) / ATLAS_H + mv, u1: ((cx + 1) * SIGN_W) / 1024 - m, v1: 1 - (cy * SIGN_H) / ATLAS_H - mv, aspect: textAspect(SIGNS[i]) };
}

const ASPECTS = new Map();
function textAspect(s) {
  return ASPECTS.get(s.id) || 6;
}

export function createSignAtlas(displayFont) {
  const c = canvas(1024, ATLAS_H);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 1024, ATLAS_H);
  SIGNS.forEach((s, i) => {
    const x = (i % 2) * SIGN_W;
    const y = Math.floor(i / 2) * SIGN_H;
    g.save();
    g.translate(x, y);
    g.fillStyle = s.bg || '#0d0d14';
    g.fillRect(2, 2, SIGN_W - 4, SIGN_H - 4);
    if (s.style === 'fa') g.direction = 'rtl';
    const font = s.style === 'fa' ? '700 38px Vazirmatn, Tahoma, sans-serif' : s.style === 'script' ? `italic 700 44px ${displayFont}` : `700 40px ${displayFont}`;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = Math.min(SIGN_W - 24, g.measureText(s.text).width);
    ASPECTS.set(s.id, Math.max(2.2, (w + 30) / SIGN_H));
    g.shadowColor = s.fg;
    g.shadowBlur = s.bg ? 4 : 16;
    g.fillStyle = s.fg;
    g.fillText(s.text, SIGN_W / 2, SIGN_H / 2 + 2, SIGN_W - 24);
    g.shadowBlur = 0;
    if (!s.bg) {
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.globalAlpha = 0.5;
      g.fillText(s.text, SIGN_W / 2, SIGN_H / 2 + 2, SIGN_W - 24);
      g.globalAlpha = 1;
    }
    g.restore();
  });
  return toTexture(c);
}

/** UV rect that crops a sign to its text width. */
export function signUV(id) {
  const r = signRect(id);
  const aspect = textAspect(SIGNS[SIGN_INDEX.get(id) ?? 0]);
  const fullAspect = SIGN_W / SIGN_H;
  const frac = Math.min(1, aspect / fullAspect);
  const du = (r.u1 - r.u0) * (1 - frac) * 0.5;
  return { u0: r.u0 + du, u1: r.u1 - du, v0: r.v0, v1: r.v1, aspect };
}

// ---- Ground textures ------------------------------------------------------------------------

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
  // blotches and cracks
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(0,0,0,${0.03 + rng.next() * 0.05})`;
    g.beginPath();
    g.arc(rng.next() * 256, rng.next() * 256, 6 + rng.next() * 22, 0, Math.PI * 2);
    g.fill();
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

export function createPaverTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  const rng = new RNG(9);
  g.fillStyle = '#b9b2a8';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      const v = 0.9 + rng.next() * 0.12;
      g.fillStyle = `rgb(${Math.floor(240 * v)},${Math.floor(236 * v)},${Math.floor(228 * v)})`;
      g.fillRect(x + 1.5, y + 1.5, 29, 29);
    }
  }
  return toTexture(c, { repeat: true });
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

export function createSmokeTexture() {
  const c = canvas(64, 64);
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.4)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return toTexture(c, { srgb: false });
}
